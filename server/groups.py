from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlmodel import Session, select
from auth import get_current_user
from database import Group, GroupMember, User, get_session

router = APIRouter(prefix = "/groups", tags = ["groups"])


class GroupRequest(BaseModel):
    name: str = Field(min_length = 1, max_length = 512)
    member_ids: list[int]


class GroupResponse(BaseModel):
    id: int
    name: str
    owner_id: int
    member_ids: list[int]


def to_response(group: Group, session: Session) -> GroupResponse:
    query = select(GroupMember.user_id).where(GroupMember.group_id == group.id)

    return GroupResponse(id = group.id,name = group.name,owner_id = group.owner_id,member_ids = session.exec(query).all(),)


@router.post("", response_model  = GroupResponse, status_code = 201)
def create_group(
    data: GroupRequest,
    current: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    member_ids = set(data.member_ids) | {current.id}

    for user_id in member_ids:
        if session.get(User, user_id) is None:
            raise HTTPException(status_code = 404, detail = f"User {user_id} not found")

    group = Group(name = data.name, owner_id = current.id)
    session.add(group)
    session.flush()

    for user_id in member_ids:
        session.add(GroupMember(group_id = group.id, user_id = user_id))

    session.commit()
    session.refresh(group)

    return to_response(group, session)


@router.get("", response_model = list[GroupResponse])
def list_groups(
    current: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    query = (
        select(Group)
        .join(GroupMember, GroupMember.group_id == Group.id)
        .where(GroupMember.user_id == current.id)
    )
    groups = session.exec(query).all()
    return [to_response(group, session) for group in groups]