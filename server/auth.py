from argon2 import PasswordHasher
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session
from database import User, get_session

router = APIRouter(prefix = "/auth", tags = ["auth"])
hasher = PasswordHasher()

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