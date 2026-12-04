from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from pydantic import AwareDatetime, BaseModel, Field
from sqlmodel import Session, select
from auth import get_current_user
from database import (Assignment, Group, GroupMember, Task, TaskKey, TaskParticipant, User, get_session)
router = APIRouter(prefix = "/tasks", tags = ["tasks"])


class TaskRequest(BaseModel):
    ciphertext: str = Field(min_length = 1)
    nonce: str
    deadline: AwareDatetime
    to_user_id: int | None = None
    to_group_id: int | None = None
    signature: str
    wrapped_keys: dict[int, str]


def recipient_ids(user_id: int | None, group_id: int | None, session: Session) -> set[int]:
    if (user_id is None) == (group_id is None):
        raise HTTPException(422, "Provide exactly one of to_user_id or to_group_id")
    
    if user_id is not None:
        if session.get(User, user_id) is None:
            raise HTTPException(404, "User not found")
        
        return {user_id}
    
    if session.get(Group, group_id) is None:
        raise HTTPException(404, "Group not found")
    
    query = select(GroupMember.user_id).where(GroupMember.group_id == group_id)

    return set(session.exec(query).all())


@router.post("", status_code = 201)
def create_task(
    data: TaskRequest,
    current: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    if data.deadline <= datetime.now(timezone.utc):
        raise HTTPException(422, "Deadline must be in the future")

    recipients = recipient_ids(data.to_user_id, data.to_group_id, session)

    if current.id in recipients:
        raise HTTPException(409, "You cannot assign a task to yourself or your group")
    
    if set(data.wrapped_keys) != recipients | {current.id}:
        raise HTTPException(422, "wrapped_keys must match creator and recipients")

    task = Task(
        creator_id = current.id,
        ciphertext = data.ciphertext,
        nonce = data.nonce,
        deadline = data.deadline.astimezone(timezone.utc),
    )

    session.add(task)
    session.flush()

    session.add(Assignment(
        task_id = task.id,
        position = 1,
        from_user_id = current.id,
        to_user_id = data.to_user_id,
        to_group_id = data.to_group_id,
        signature = data.signature,
    ))

    session.add(TaskParticipant(task_id = task.id, user_id = current.id, position = 0))

    for user_id in recipients:
        session.add(TaskParticipant(task_id = task.id, user_id = user_id, position = 1))

    for user_id, key in data.wrapped_keys.items():
        session.add(TaskKey(task_id = task.id, user_id = user_id, wrapped_key = key))

    session.commit()

    return {"id": task.id}