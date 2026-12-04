import base64
from datetime import timedelta, timezone
import hmac
import json
import os
from pathlib import Path
import secrets
import time
from argon2 import PasswordHasher, Type
from argon2.exceptions import VerifyMismatchError
from dotenv import load_dotenv, set_key
from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
import jwt
from audit import log
from nacl.bindings import (
    crypto_aead_xchacha20poly1305_ietf_KEYBYTES,
    crypto_aead_xchacha20poly1305_ietf_NPUBBYTES,
    crypto_aead_xchacha20poly1305_ietf_decrypt,
    crypto_aead_xchacha20poly1305_ietf_encrypt,
)
from nacl.exceptions import CryptoError
import pyotp
from pydantic import BaseModel, Field
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select
import webauthn
from webauthn.helpers import base64url_to_bytes, bytes_to_base64url
from webauthn.helpers.exceptions import WebAuthnException
from webauthn.helpers.structs import (
    AuthenticatorSelectionCriteria,
    PublicKeyCredentialDescriptor,
    ResidentKeyRequirement,
    UserVerificationRequirement,
)

from database import (
    PasskeyCredential,
    RecoveryCode,
    User,
    WebAuthnChallenge,
    get_session,
    now,
)

ENV_PATH = Path(__file__).with_name(".env")
MAX_2FA_ATTEMPTS = 5
RECOVERY_CODE_COUNT = 10
_RECOVERY_WORDS = (
    "acorn", "amber", "anchor", "anvil", "apple", "apron", "arrow", "aspen",
    "atlas", "badge", "baker", "bamboo", "banjo", "barley", "barrel", "basil",
    "beacon", "beaver", "bison", "blade", "blazer", "bloom", "boulder", "branch",
    "breeze", "brick", "bridge", "brook", "bucket", "button", "cabin", "cactus",
    "camel", "candle", "canyon", "carbon", "carpet", "castle", "cedar", "chalk",
    "cherry", "chisel", "cider", "clover", "cobalt", "coffee", "copper", "coral",
    "coyote", "crane", "crater", "creek", "cricket", "crown", "crystal", "cypress",
    "dagger", "daisy", "delta", "desert", "diamond", "dolphin", "dragon", "drizzle",
    "eagle", "ember", "emerald", "engine", "falcon", "feather", "fennel", "ferry",
    "flannel", "flint", "forest", "fossil", "frost", "galaxy", "garden", "garnet",
    "geyser", "glacier", "granite", "gravel", "griffin", "harbor", "harvest", "hazel",
    "helmet", "heron", "hickory", "hollow", "horizon", "island", "ivory", "jacket",
    "jaguar", "jasper", "juniper", "kayak", "kettle", "kingdom", "kitten", "lantern",
    "laurel", "lemon", "leopard", "lichen", "linden", "lizard", "lobster", "lotus",
    "lumber", "magnet", "mango", "maple", "marble", "meadow", "melon", "meteor",
    "mint", "mirror", "muffin", "mulberry", "nebula", "nectar", "needle", "nickel",
)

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

TOTP_KEY = bytes.fromhex(os.environ["TOTP_KEY"])
if len(TOTP_KEY) != crypto_aead_xchacha20poly1305_ietf_KEYBYTES:
    raise ValueError(
        f"TOTP_KEY must be {crypto_aead_xchacha20poly1305_ietf_KEYBYTES} bytes "
        f"({crypto_aead_xchacha20poly1305_ietf_KEYBYTES * 2} hex chars)"
    )

DUMMY_HASH = hasher.hash("parola-inexistenta")


def _encrypt_value(plaintext: bytes, aad: str, key: bytes) -> str:
    nonce = os.urandom(crypto_aead_xchacha20poly1305_ietf_NPUBBYTES)
    ciphertext = crypto_aead_xchacha20poly1305_ietf_encrypt(
        plaintext, aad.encode("utf-8"), nonce, key
    )
    return base64.b64encode(nonce + ciphertext).decode("ascii")


def _decrypt_value(stored: str, aad: str, key: bytes) -> bytes:
    raw = base64.b64decode(stored, validate=True)
    if len(raw) <= crypto_aead_xchacha20poly1305_ietf_NPUBBYTES:
        raise ValueError("Stored ciphertext is too short")
    nonce = raw[:crypto_aead_xchacha20poly1305_ietf_NPUBBYTES]
    ciphertext = raw[crypto_aead_xchacha20poly1305_ietf_NPUBBYTES:]
    return crypto_aead_xchacha20poly1305_ietf_decrypt(
        ciphertext, aad.encode("utf-8"), nonce, key
    )


def hash_password(password: str, username: str) -> str:
    """Hash a password with Argon2id, then encrypt the hash with XChaCha20-Poly1305."""
    argon_hash = hasher.hash(password).encode("utf-8")
    return _encrypt_value(argon_hash, username, PASSWORD_PEPPER)


def verify_password(stored_hash: str, password: str, username: str) -> bool:
    """Decrypt the stored Argon2id hash with XChaCha20-Poly1305 and verify the password."""
    try:
        argon_hash = _decrypt_value(stored_hash, username, PASSWORD_PEPPER).decode("utf-8")
        return hasher.verify(argon_hash, password)
    except (ValueError, UnicodeDecodeError, CryptoError, VerifyMismatchError):
        return False


def _encrypt_totp_secret(secret: str, username: str, key: bytes = TOTP_KEY) -> str:
    return _encrypt_value(secret.encode("utf-8"), f"totp:{username}", key)


def _decrypt_totp_secret(stored: str, username: str, key: bytes = TOTP_KEY) -> str:
    return _decrypt_value(stored, f"totp:{username}", key).decode("utf-8")


def _verify_totp_code(user: User, code: str) -> bool:
    """Verify a 6-digit TOTP code with +-1 step drift and replay protection."""
    normalized = code.strip()
    if len(normalized) != 6 or not normalized.isdigit() or not user.totp_secret:
        return False

    try:
        secret = _decrypt_totp_secret(user.totp_secret, user.username, TOTP_KEY)
    except (ValueError, UnicodeDecodeError, CryptoError):
        return False

    totp = pyotp.TOTP(secret)
    current_step = int(time.time()) // 30
    for step in (current_step - 1, current_step, current_step + 1):
        if user.last_totp_step is not None and step <= user.last_totp_step:
            continue
        if hmac.compare_digest(totp.at(step * 30), normalized):
            user.last_totp_step = step
            return True
    return False


def _create_token(
    user_id: int, scope: str, expires_delta: timedelta, jti: str | None = None
) -> str:
    payload: dict[str, object] = {
        "sub": str(user_id),
        "scope": scope,
        "exp": now() + expires_delta,
    }
    if jti is not None:
        payload["jti"] = jti
    return jwt.encode(payload, JWT_SECRET, algorithm="HS256")


def _decode_token_payload(token: str, expected_scope: str) -> dict:
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=["HS256"])
        if payload.get("scope") != expected_scope:
            raise HTTPException(status_code=401, detail="Invalid token scope")
        int(payload["sub"])
        return payload
    except (jwt.PyJWTError, KeyError, ValueError):
        raise HTTPException(status_code=401, detail="Invalid or expired token")


def _decode_challenge_user(challenge_token: str, session: Session) -> User:
    payload = _decode_token_payload(challenge_token, expected_scope="2fa_pending")
    jti = payload.get("jti")
    user = session.get(User, int(payload["sub"]))
    if (
        user is None
        or not user.totp_enabled
        or not jti
        or user.pending_challenge_jti is None
        or not hmac.compare_digest(user.pending_challenge_jti, str(jti))
    ):
        raise HTTPException(status_code=401, detail="Invalid or already used 2FA challenge")
    return user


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
        argon_hash = _decrypt_value(user.password_hash, user.username, old_pepper)
        user.password_hash = _encrypt_value(argon_hash, user.username, new_pepper)
        session.add(user)

    try:
        session.commit()
    except Exception:
        session.rollback()
        raise

    PASSWORD_PEPPER = new_pepper
    os.environ["PASSWORD_PEPPER"] = new_pepper_hex
    if env_path is not None and Path(env_path).exists():
        set_key(str(env_path), "PASSWORD_PEPPER", new_pepper_hex, quote_mode="never")
    del old_pepper

    return new_pepper_hex


def _generate_recovery_codes() -> list[str]:
    return [
        "-".join(secrets.choice(_RECOVERY_WORDS) for _ in range(4))
        for _ in range(RECOVERY_CODE_COUNT)
    ]


def _clear_recovery_codes(session: Session, user_id: int) -> None:
    existing = session.exec(
        select(RecoveryCode).where(RecoveryCode.user_id == user_id)
    ).all()
    for row in existing:
        session.delete(row)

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
    access_token: str | None = None
    token_type: str = "bearer"
    requires_2fa: bool = False
    requires_2fa_setup: bool = False
    challenge_token: str | None = None


def _issue_session_response(user: User, session: Session) -> TokenResponse:
    if user.totp_enabled:
        jti = secrets.token_hex(16)
        user.pending_challenge_jti = jti
        session.add(user)
        session.commit()
        challenge_token = _create_token(
            user.id, scope="2fa_pending", expires_delta=timedelta(minutes=5), jti=jti
        )
        return TokenResponse(requires_2fa=True, challenge_token=challenge_token)

    setup_token = _create_token(
        user.id, scope="totp_setup", expires_delta=timedelta(minutes=15)
    )
    return TokenResponse(access_token=setup_token, requires_2fa_setup=True)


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
        raise HTTPException(status_code=401, detail="Invalid username or password")

    log(session, user.id, "login_password_ok")
    session.commit()

    return _issue_session_response(user, session)


bearer = HTTPBearer()


def get_totp_setup_user(
    credentials: HTTPAuthorizationCredentials = Depends(bearer),
    session: Session = Depends(get_session),
) -> User:
    payload = _decode_token_payload(credentials.credentials, expected_scope="totp_setup")
    user = session.get(User, int(payload["sub"]))
    if user is None:
        raise HTTPException(status_code=401, detail="User not found")
    return user


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(bearer),
    session: Session = Depends(get_session),
) -> User:
    payload = _decode_token_payload(credentials.credentials, expected_scope="access")
    user = session.get(User, int(payload["sub"]))
    if user is None:
        raise HTTPException(status_code=401, detail="User not found")
    if not user.totp_enabled:
        raise HTTPException(
            status_code=403, detail="TOTP must be enabled before accessing this resource"
        )
    return user


class TOTPSetupResponse(BaseModel):
    secret: str
    otpauth_uri: str


class TOTPCodeRequest(BaseModel):
    code: str = Field(min_length=6, max_length=6)


class TOTPVerifyLoginRequest(BaseModel):
    challenge_token: str
    code: str = Field(min_length=6, max_length=6)


class TOTPDisableRequest(BaseModel):
    password: str = Field(max_length=128)
    code: str = Field(min_length=6, max_length=6)


class TOTPConfirmResponse(BaseModel):
    totp_enabled: bool
    recovery_codes: list[str]
    access_token: str
    token_type: str = "bearer"


class TOTPRecoverRequest(BaseModel):
    challenge_token: str
    recovery_code: str = Field(min_length=8, max_length=128)


class TOTPStatusResponse(BaseModel):
    totp_enabled: bool


@router.post("/2fa/setup", response_model=TOTPSetupResponse)
def setup_2fa(
    user: User = Depends(get_totp_setup_user), session: Session = Depends(get_session)
):
    if user.totp_enabled:
        raise HTTPException(status_code=400, detail="2FA is already enabled")

    secret = pyotp.random_base32()
    user.totp_secret = _encrypt_totp_secret(secret, user.username)
    user.totp_enabled = False
    user.last_totp_step = None
    user.totp_failed_attempts = 0
    session.add(user)
    session.commit()

    otpauth_uri = pyotp.TOTP(secret).provisioning_uri(
        name=user.username, issuer_name="Stderr"
    )
    return TOTPSetupResponse(secret=secret, otpauth_uri=otpauth_uri)


@router.post("/2fa/confirm", response_model=TOTPConfirmResponse)
def confirm_2fa(
    data: TOTPCodeRequest,
    user: User = Depends(get_totp_setup_user),
    session: Session = Depends(get_session),
):
    if user.totp_enabled:
        raise HTTPException(status_code=400, detail="2FA is already enabled")
    if not user.totp_secret:
        raise HTTPException(status_code=400, detail="2FA setup has not been started")
    if not _verify_totp_code(user, data.code):
        raise HTTPException(status_code=401, detail="Invalid 2FA code")

    _clear_recovery_codes(session, user.id)
    recovery_codes = _generate_recovery_codes()
    for code in recovery_codes:
        session.add(RecoveryCode(user_id=user.id, code_hash=hasher.hash(code)))

    user.totp_enabled = True
    user.totp_failed_attempts = 0
    user.recovery_failed_attempts = 0
    session.add(user)
    session.commit()

    access_token = _create_token(
        user.id, scope="access", expires_delta=timedelta(hours=1)
    )
    return TOTPConfirmResponse(
        totp_enabled=True, recovery_codes=recovery_codes, access_token=access_token
    )


@router.post("/2fa/verify", response_model=TokenResponse)
def verify_2fa_login(
    data: TOTPVerifyLoginRequest, session: Session = Depends(get_session)
):
    user = _decode_challenge_user(data.challenge_token, session)
    if user.totp_failed_attempts >= MAX_2FA_ATTEMPTS:
        raise HTTPException(
            status_code=429,
            detail="Too many failed 2FA attempts; reset 2FA using a recovery code",
        )
    if not _verify_totp_code(user, data.code):
        user.totp_failed_attempts += 1
        session.add(user)
        session.commit()
        if user.totp_failed_attempts >= MAX_2FA_ATTEMPTS:
            raise HTTPException(
                status_code=429,
                detail="Too many failed 2FA attempts; reset 2FA using a recovery code",
            )
        raise HTTPException(status_code=401, detail="Invalid 2FA code")

    user.totp_failed_attempts = 0
    user.pending_challenge_jti = None
    session.add(user)
    session.commit()
    token = _create_token(user.id, scope="access", expires_delta=timedelta(hours=1))
    return TokenResponse(access_token=token)


@router.post("/2fa/recover", response_model=TokenResponse)
def recover_2fa_login(
    data: TOTPRecoverRequest, session: Session = Depends(get_session)
):
    user = _decode_challenge_user(data.challenge_token, session)
    if user.recovery_failed_attempts >= MAX_2FA_ATTEMPTS:
        raise HTTPException(
            status_code=429,
            detail="Too many failed recovery attempts; account locked",
        )

    candidate = data.recovery_code.strip().lower()
    unused_codes = session.exec(
        select(RecoveryCode).where(
            RecoveryCode.user_id == user.id, RecoveryCode.used == False  # noqa: E712
        )
    ).all()

    matched = False
    for row in unused_codes:
        try:
            if hasher.verify(row.code_hash, candidate):
                matched = True
                break
        except VerifyMismatchError:
            continue

    if not matched:
        user.recovery_failed_attempts += 1
        session.add(user)
        session.commit()
        if user.recovery_failed_attempts >= MAX_2FA_ATTEMPTS:
            raise HTTPException(
                status_code=429,
                detail="Too many failed recovery attempts; account locked",
            )
        raise HTTPException(status_code=401, detail="Invalid recovery code")

    _clear_recovery_codes(session, user.id)
    user.totp_secret = None
    user.totp_enabled = False
    user.last_totp_step = None
    user.totp_failed_attempts = 0
    user.recovery_failed_attempts = 0
    user.pending_challenge_jti = None
    session.add(user)
    session.commit()

    setup_token = _create_token(
        user.id, scope="totp_setup", expires_delta=timedelta(minutes=15)
    )
    return TokenResponse(access_token=setup_token, requires_2fa_setup=True)


@router.post("/2fa/disable", response_model=TOTPStatusResponse)
def disable_2fa(
    data: TOTPDisableRequest,
    user: User = Depends(get_current_user),
):
    raise HTTPException(
        status_code=403, detail="TOTP is mandatory and cannot be disabled"
    )


WEBAUTHN_RP_ID = os.environ.get("WEBAUTHN_RP_ID", "localhost")
WEBAUTHN_RP_NAME = os.environ.get("WEBAUTHN_RP_NAME", "Stderr")
WEBAUTHN_ORIGINS = [
    o.strip()
    for o in os.environ.get("WEBAUTHN_ORIGIN", "http://localhost:8081").split(",")
    if o.strip()
]


def _consume_webauthn_challenge(
    credential: dict, purpose: str, session: Session, user_id: int | None = None
) -> bytes:
    try:
        client_data_b64 = credential["response"]["clientDataJSON"]
        client_data = json.loads(base64url_to_bytes(client_data_b64).decode("utf-8"))
        challenge_b64 = client_data["challenge"]
    except (KeyError, ValueError, TypeError, UnicodeDecodeError):
        raise HTTPException(status_code=400, detail="Malformed WebAuthn credential")

    query = select(WebAuthnChallenge).where(
        WebAuthnChallenge.challenge == challenge_b64,
        WebAuthnChallenge.purpose == purpose,
    )
    if user_id is not None:
        query = query.where(WebAuthnChallenge.user_id == user_id)

    row = session.exec(query).first()
    if row is None:
        raise HTTPException(status_code=401, detail="Invalid or already used challenge")

    expires_at = (
        row.expires_at.replace(tzinfo=timezone.utc)
        if row.expires_at.tzinfo is None
        else row.expires_at
    )
    session.delete(row)
    session.commit()

    if expires_at < now():
        raise HTTPException(status_code=401, detail="WebAuthn challenge expired")

    return base64url_to_bytes(challenge_b64)


class PasskeyRegisterFinishRequest(BaseModel):
    credential: dict
    name: str | None = Field(default=None, max_length=64)


class PasskeyRegisterResponse(BaseModel):
    credential_id: str
    name: str | None = None


class PasskeyLoginBeginRequest(BaseModel):
    username: str | None = None


class PasskeyLoginFinishRequest(BaseModel):
    credential: dict


@router.post("/passkey/register/begin")
def passkey_register_begin(
    user: User = Depends(get_current_user), session: Session = Depends(get_session)
):
    existing = session.exec(
        select(PasskeyCredential).where(PasskeyCredential.user_id == user.id)
    ).all()
    exclude = [
        PublicKeyCredentialDescriptor(id=base64url_to_bytes(c.credential_id))
        for c in existing
    ]

    options = webauthn.generate_registration_options(
        rp_id=WEBAUTHN_RP_ID,
        rp_name=WEBAUTHN_RP_NAME,
        user_id=str(user.id).encode("utf-8"),
        user_name=user.username,
        user_display_name=user.username,
        exclude_credentials=exclude,
        authenticator_selection=AuthenticatorSelectionCriteria(
            resident_key=ResidentKeyRequirement.PREFERRED,
            user_verification=UserVerificationRequirement.REQUIRED,
        ),
    )

    session.add(
        WebAuthnChallenge(
            challenge=bytes_to_base64url(options.challenge),
            user_id=user.id,
            purpose="register",
            expires_at=now() + timedelta(minutes=5),
        )
    )
    session.commit()
    return json.loads(webauthn.options_to_json(options))


@router.post("/passkey/register/finish", response_model=PasskeyRegisterResponse)
def passkey_register_finish(
    data: PasskeyRegisterFinishRequest,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    expected_challenge = _consume_webauthn_challenge(
        data.credential, purpose="register", session=session, user_id=user.id
    )

    try:
        verified = webauthn.verify_registration_response(
            credential=data.credential,
            expected_challenge=expected_challenge,
            expected_rp_id=WEBAUTHN_RP_ID,
            expected_origin=WEBAUTHN_ORIGINS,
            require_user_verification=True,
        )
    except WebAuthnException as exc:
        raise HTTPException(status_code=400, detail=f"Passkey registration failed: {exc}")

    cred_id_b64 = bytes_to_base64url(verified.credential_id)
    pub_key_b64 = bytes_to_base64url(verified.credential_public_key)

    session.add(
        PasskeyCredential(
            user_id=user.id,
            credential_id=cred_id_b64,
            public_key=pub_key_b64,
            sign_count=verified.sign_count,
            name=data.name,
        )
    )
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(status_code=409, detail="Passkey already registered")

    return PasskeyRegisterResponse(credential_id=cred_id_b64, name=data.name)


@router.post("/passkey/login/begin")
def passkey_login_begin(
    data: PasskeyLoginBeginRequest | None = None, session: Session = Depends(get_session)
):
    allow_credentials: list[PublicKeyCredentialDescriptor] | None = None
    user_id: int | None = None

    if data and data.username:
        user = session.exec(
            select(User).where(User.username == data.username.lower())
        ).first()
        if user is not None:
            user_id = user.id
            creds = session.exec(
                select(PasskeyCredential).where(PasskeyCredential.user_id == user.id)
            ).all()
            allow_credentials = [
                PublicKeyCredentialDescriptor(id=base64url_to_bytes(c.credential_id))
                for c in creds
            ]

    options = webauthn.generate_authentication_options(
        rp_id=WEBAUTHN_RP_ID,
        allow_credentials=allow_credentials,
        user_verification=UserVerificationRequirement.REQUIRED,
    )

    session.add(
        WebAuthnChallenge(
            challenge=bytes_to_base64url(options.challenge),
            user_id=user_id,
            purpose="authenticate",
            expires_at=now() + timedelta(minutes=5),
        )
    )
    session.commit()
    return json.loads(webauthn.options_to_json(options))


@router.post("/passkey/login/finish", response_model=TokenResponse)
def passkey_login_finish(
    data: PasskeyLoginFinishRequest, session: Session = Depends(get_session)
):
    expected_challenge = _consume_webauthn_challenge(
        data.credential, purpose="authenticate", session=session
    )

    cred_id = data.credential.get("id") or data.credential.get("rawId")
    if not cred_id:
        raise HTTPException(status_code=400, detail="Missing credential id")

    cred = session.exec(
        select(PasskeyCredential).where(PasskeyCredential.credential_id == cred_id)
    ).first()
    if cred is None:
        raise HTTPException(status_code=401, detail="Unknown passkey")

    user = session.get(User, cred.user_id)
    if user is None:
        raise HTTPException(status_code=401, detail="User not found")

    try:
        verified = webauthn.verify_authentication_response(
            credential=data.credential,
            expected_challenge=expected_challenge,
            expected_rp_id=WEBAUTHN_RP_ID,
            expected_origin=WEBAUTHN_ORIGINS,
            credential_public_key=base64url_to_bytes(cred.public_key),
            credential_current_sign_count=cred.sign_count,
            require_user_verification=True,
        )
    except WebAuthnException as exc:
        raise HTTPException(status_code=401, detail=f"Passkey verification failed: {exc}")

    cred.sign_count = verified.new_sign_count
    session.add(cred)
    session.commit()

    if not user.totp_enabled:
        setup_token = _create_token(
            user.id, scope="totp_setup", expires_delta=timedelta(minutes=15)
        )
        return TokenResponse(access_token=setup_token, requires_2fa_setup=True)

    access_token = _create_token(
        user.id, scope="access", expires_delta=timedelta(hours=1)
    )
    return TokenResponse(access_token=access_token)