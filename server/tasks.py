from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from auth import get_current_user
from database import (
    Assignment,
    Group,
    GroupMember,
    Notification,
    Task,
    TaskKey,
    TaskParticipant,
    User,
    get_session,
)

router = APIRouter(prefix="/tasks", tags=["tasks"])


class TaskRequest(BaseModel):
    ciphertext: str = Field(min_length=1)
    nonce: str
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


@router.post("", status_code=201)
def create_task(
    data: TaskRequest,
    current: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    recipients = recipient_ids(data.to_user_id, data.to_group_id, session)

    if current.id in recipients:
        raise HTTPException(409, "You cannot assign a task to yourself or your group")

    if set(data.wrapped_keys) != recipients | {current.id}:
        raise HTTPException(422, "wrapped_keys must match creator and recipients")

    task = Task(
        creator_id=current.id,
        ciphertext=data.ciphertext,
        nonce=data.nonce,
    )
    session.add(task)
    session.flush()

    session.add(
        Assignment(
            task_id=task.id,
            from_user_id=current.id,
            to_user_id=data.to_user_id,
            to_group_id=data.to_group_id,
            signature=data.signature,
        )
    )

    session.add(TaskParticipant(task_id=task.id, user_id=current.id))
    for user_id in recipients:
        session.add(TaskParticipant(task_id=task.id, user_id=user_id))

    for user_id, key in data.wrapped_keys.items():
        session.add(TaskKey(task_id=task.id, user_id=user_id, wrapped_key=key))

    session.commit()
    return {"id": task.id}


def task_response(task: Task, user: User, session: Session) -> dict:
    key = session.get(TaskKey, (task.id, user.id))
    chain = session.exec(
        select(Assignment).where(Assignment.task_id == task.id).order_by(Assignment.id)
    ).all()

    return {
        "id": task.id,
        "creator_id": task.creator_id,
        "ciphertext": task.ciphertext,
        "nonce": task.nonce,
        "wrapped_key": key.wrapped_key,
        "chain": [
            {
                "from_user_id": a.from_user_id,
                "from_group_id": a.from_group_id,
                "to_user_id": a.to_user_id,
                "to_group_id": a.to_group_id,
                "signature": a.signature,
            }
            for a in chain
        ],
    }


@router.get("")
def list_tasks(
    current: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    query = (
        select(Task)
        .join(TaskParticipant, TaskParticipant.task_id == Task.id)
        .where(TaskParticipant.user_id == current.id)
        .order_by(Task.id)
    )
    return [task_response(task, current, session) for task in session.exec(query).all()]


@router.get("/{task_id}")
def get_task(
    task_id: int,
    current: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    if session.get(TaskParticipant, (task_id, current.id)) is None:
        raise HTTPException(404, "Task not found")

    return task_response(session.get(Task, task_id), current, session)


class DelegateRequest(BaseModel):
    to_user_id: int | None = None
    to_group_id: int | None = None
    signature: str
    wrapped_keys: dict[int, str]
    ciphertext: str | None = None
    nonce: str | None = None


@router.post("/{task_id}/delegate")
def delegate_task(
    task_id: int,
    data: DelegateRequest,
    current: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    me = session.get(TaskParticipant, (task_id, current.id))
    if me is None:
        raise HTTPException(404, "Task not found")

    task = session.get(Task, task_id)
    previous = session.exec(
        select(Assignment)
        .where(Assignment.task_id == task_id)
        .order_by(Assignment.id.desc())
    ).first()
    from_group_id = previous.to_group_id if previous else None

    if from_group_id and session.get(Group, from_group_id).owner_id != current.id:
        raise HTTPException(403, "Only the team lead can delegate")

    recipients = recipient_ids(data.to_user_id, data.to_group_id, session)
    for user_id in recipients:
        if session.get(TaskParticipant, (task_id, user_id)):
            raise HTTPException(409, "Recipient already received this task")

    if set(data.wrapped_keys) != recipients:
        raise HTTPException(422, "wrapped_keys must match recipients")

    session.add(
        Assignment(
            task_id=task_id,
            from_user_id=current.id,
            from_group_id=from_group_id,
            to_user_id=data.to_user_id,
            to_group_id=data.to_group_id,
            signature=data.signature,
        )
    )
    for user_id, key in data.wrapped_keys.items():
        session.add(TaskParticipant(task_id=task_id, user_id=user_id))
        session.add(TaskKey(task_id=task_id, user_id=user_id, wrapped_key=key))

    if data.ciphertext is not None and data.nonce is not None:
        task.ciphertext = data.ciphertext
        task.nonce = data.nonce
        session.add(task)

    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(409, "Task was changed, reload and try again")

    return {"id": task_id}


class CompleteTaskRequest(BaseModel):
    ciphertext: str | None = None
    nonce: str | None = None


@router.post("/{task_id}/complete")
def complete_task(
    task_id: int,
    data: CompleteTaskRequest | None = None,
    current: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    me = session.get(TaskParticipant, (task_id, current.id))
    if me is None:
        raise HTTPException(404, "Task not found")

    task = session.get(Task, task_id)
    if data and data.ciphertext is not None and data.nonce is not None:
        task.ciphertext = data.ciphertext
        task.nonce = data.nonce
        session.add(task)

    participants = session.exec(
        select(TaskParticipant.user_id).where(TaskParticipant.task_id == task_id)
    ).all()

    for user_id in participants:
        session.add(Notification(user_id=user_id, task_id=task_id, type="task_completed"))

    session.commit()
    return {"id": task_id}
