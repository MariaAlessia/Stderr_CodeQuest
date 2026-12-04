from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlmodel import Session, select
from auth import get_current_user
from database import User, get_session

router = APIRouter(prefix = "/users", tags = ["users"])


class PublicUser(BaseModel):
    id: int
    username: str
    public_key: str
    signing_key: str
    is_agent: bool


@router.get("", response_model = list[PublicUser])
def list_users(
    current: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    return session.exec(select(User).where(User.id != current.id)).all()