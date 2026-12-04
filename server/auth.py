import base64
from datetime import timedelta
import os
from pathlib import Path
import secrets
from argon2 import PasswordHasher, Type
from argon2.exceptions import VerifyMismatchError
from dotenv import load_dotenv, set_key
from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
import jwt
from nacl.bindings import (
    crypto_aead_xchacha20poly1305_ietf_KEYBYTES,
    crypto_aead_xchacha20poly1305_ietf_NPUBBYTES,
    crypto_aead_xchacha20poly1305_ietf_decrypt,
    crypto_aead_xchacha20poly1305_ietf_encrypt,
)
from nacl.exceptions import CryptoError
from pydantic import BaseModel, Field
from sqlalchemy.exc import IntegrityError


from sqlmodel import Session, select
from database import User, get_session, now

ENV_PATH = Path(__file__).with_name(".env")

router = APIRouter(prefix="/auth", tags=["auth"])
hasher = PasswordHasher(type=Type.ID)
load_dotenv(ENV_PATH)

JWT_SECRET = os.environ["JWT_SECRET"]
PASSWORD_PEPPER = bytes.fromhex(os.environ["PASSWORD_PEPPER"])
if len(PASSWORD_PEPPER) != crypto_aead_xchacha20poly1305_ietf_KEYBYTES:
    raise ValueError(
        f"PASSWORD_PEPPER must be {crypto_aead_xchacha20poly1305_ietf_KEYBYTES} bytes "
        f"({crypto_aead_xchacha20poly1305_ietf_KEYBYTES * 2} hex chars)"
    )

DUMMY_HASH = hasher.hash("parola-inexistenta")


def _encrypt_hash(argon_hash: bytes, username: str, pepper: bytes) -> str:
    nonce = os.urandom(crypto_aead_xchacha20poly1305_ietf_NPUBBYTES)
    aad = username.encode("utf-8")
    ciphertext = crypto_aead_xchacha20poly1305_ietf_encrypt(
        argon_hash, aad, nonce, pepper
    )
    return base64.b64encode(nonce + ciphertext).decode("ascii")


def _decrypt_hash(stored_hash: str, username: str, pepper: bytes) -> bytes:
    raw = base64.b64decode(stored_hash, validate=True)
    if len(raw) <= crypto_aead_xchacha20poly1305_ietf_NPUBBYTES:
        raise ValueError("Stored password hash is too short")
    nonce = raw[:crypto_aead_xchacha20poly1305_ietf_NPUBBYTES]
    ciphertext = raw[crypto_aead_xchacha20poly1305_ietf_NPUBBYTES:]
    aad = username.encode("utf-8")
    return crypto_aead_xchacha20poly1305_ietf_decrypt(ciphertext, aad, nonce, pepper)


def hash_password(password: str, username: str) -> str:
    """Hash a password with Argon2id, then encrypt the hash with XChaCha20-Poly1305."""
    argon_hash = hasher.hash(password).encode("utf-8")
    return _encrypt_hash(argon_hash, username, PASSWORD_PEPPER)


def verify_password(stored_hash: str, password: str, username: str) -> bool:
    """Decrypt the stored Argon2id hash with XChaCha20-Poly1305 and verify the password."""
    try:
        argon_hash = _decrypt_hash(stored_hash, username, PASSWORD_PEPPER).decode("utf-8")
        return hasher.verify(argon_hash, password)
    except (ValueError, UnicodeDecodeError, CryptoError, VerifyMismatchError):
        return False


def rotate_pepper(
    session: Session, env_path: str | os.PathLike | None = ENV_PATH
) -> str:
    """Generate a new pepper, re-encrypt all user hashes with it, and discard the old pepper."""
    global PASSWORD_PEPPER

    old_pepper = PASSWORD_PEPPER
    new_pepper = secrets.token_bytes(crypto_aead_xchacha20poly1305_ietf_KEYBYTES)
    new_pepper_hex = new_pepper.hex()

    users = session.exec(select(User)).all()
    for user in users:
        argon_hash = _decrypt_hash(user.password_hash, user.username, old_pepper)
        user.password_hash = _encrypt_hash(argon_hash, user.username, new_pepper)
        session.add(user)

    try:
        session.commit()
    except Exception:
        session.rollback()
        raise

    PASSWORD_PEPPER = new_pepper
    os.environ["PASSWORD_PEPPER"] = new_pepper_hex
    if env_path is not None and Path(env_path).exists():
        set_key(str(env_path), "PASSWORD_PEPPER", new_pepper_hex)
    del old_pepper

    return new_pepper_hex

class RegisterRequest(BaseModel):
    username: str = Field(min_length = 3, max_length = 32)
    password: str = Field(min_length = 12, max_length = 128)
    public_key: str
    signing_key: str

class UserResponse(BaseModel):
    id: int
    username: str

@router.post("/register", response_model=UserResponse, status_code=201)
def register(data: RegisterRequest, session: Session = Depends(get_session)):
    username = data.username.lower()
    user = User(
        username=username,
        password_hash=hash_password(data.password, username),
        public_key=data.public_key,
        signing_key=data.signing_key,
    )
    session.add(user)

    try:
        session.commit()

    except IntegrityError:
        session.rollback()
        raise HTTPException(status_code = 409, detail = "Username already taken")
    
    session.refresh(user)

    return user

class LoginRequest(BaseModel):
    username: str
    password: str = Field(max_length = 128)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


@router.post("/login", response_model=TokenResponse)
def login(data: LoginRequest, session: Session = Depends(get_session)):
    username = data.username.lower()
    query = select(User).where(User.username == username)
    user = session.exec(query).first()

    if user is None:
        try:
            hasher.verify(DUMMY_HASH, data.password)
        except VerifyMismatchError:
            pass
        valid = False
    else:
        valid = verify_password(user.password_hash, data.password, username)

    if not valid:
        raise HTTPException(status_code = 401, detail = "Invalid username or password")
    
    payload = {"sub": str(user.id), "exp": now() + timedelta(hours = 1)}
    token = jwt.encode(payload, JWT_SECRET, algorithm = "HS256")

    return TokenResponse(access_token = token)

bearer = HTTPBearer()


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(bearer),
    session: Session = Depends(get_session),
) -> User:
    try:
        payload = jwt.decode(credentials.credentials, JWT_SECRET, algorithms = ["HS256"])

    except jwt.InvalidTokenError:
        raise HTTPException(status_code = 401, detail = "Invalid or expired token")

    user = session.get(User, int(payload["sub"]))

    if user is None:
        raise HTTPException(status_code = 401, detail = "User not found")
    
    return user