from argon2 import PasswordHasher
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session
from database import User, get_session
import os
from datetime import timedelta
import jwt
from argon2.exceptions import VerifyMismatchError
from dotenv import load_dotenv
from sqlmodel import select
from database import now
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

router = APIRouter(prefix = "/auth", tags = ["auth"])
hasher = PasswordHasher()
load_dotenv()
JWT_SECRET = os.environ["JWT_SECRET"]
DUMMY_HASH = hasher.hash("parola-inexistenta")

class RegisterRequest(BaseModel):
    username: str = Field(min_length = 3, max_length = 32)
    password: str = Field(min_length = 12, max_length = 128)
    public_key: str
    signing_key: str

class UserResponse(BaseModel):
    id: int
    username: str

@router.post("/register", response_model = UserResponse, status_code = 201)
def register(data: RegisterRequest, session: Session = Depends(get_session)):
    user = User(
        username = data.username.lower(),
        password_hash = hasher.hash(data.password),
        public_key = data.public_key,
        signing_key = data.signing_key,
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


@router.post("/login", response_model = TokenResponse)
def login(data: LoginRequest, session: Session = Depends(get_session)):
    query = select(User).where(User.username == data.username.lower())
    user = session.exec(query).first()
    
    try:
        hasher.verify(user.password_hash if user else DUMMY_HASH, data.password)
        valid = user is not None

    except VerifyMismatchError:
        valid = False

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