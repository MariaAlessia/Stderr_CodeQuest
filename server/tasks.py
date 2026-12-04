from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from pydantic import AwareDatetime, BaseModel, Field
from sqlmodel import Session, select
from auth import get_current_user
from database import (Assignment, Group, GroupMember, Task, TaskKey, TaskParticipant, User, get_session)
from sqlalchemy.exc import IntegrityError
from sqlmodel import update
from database import Notification, now
from audit import log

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

    log(session, current.id, "task_created", task.id)

    session.commit()

    return {"id": task.id}

def utc(value: datetime | None):
    return value.replace(tzinfo = timezone.utc) if value else None

def task_response(task: Task, user: User, session: Session) -> dict:
    me = session.get(TaskParticipant, (task.id, user.id))
    key = session.get(TaskKey, (task.id, user.id))
    chain = session.exec(select(Assignment).where(Assignment.task_id == task.id).order_by(Assignment.position)).all()

    current = chain[task.current_position - 1]
    is_my_turn = task.status == "in_progress" and me.position == task.current_position
    can_delegate = is_my_turn and task.current_position < 3

    if can_delegate and current.to_group_id is not None:
        can_delegate = session.get(Group, current.to_group_id).owner_id == user.id

    return {
        "id": task.id,
        "creator_id": task.creator_id,
        "ciphertext": task.ciphertext,
        "nonce": task.nonce,
        "wrapped_key": key.wrapped_key,
        "deadline": utc(task.deadline),
        "status": task.status,
        "current_position": task.current_position,
        "my_position": me.position,
        "can_delegate": can_delegate,
        "can_complete": is_my_turn,
        "created_at": utc(task.created_at),
        "completed_at": utc(task.completed_at),
        "completed_by": task.completed_by,
        "chain": [
            {
                "position": a.position,
                "from_user_id": a.from_user_id,
                "from_group_id": a.from_group_id,
                "to_user_id": a.to_user_id,
                "to_group_id": a.to_group_id,
                "signature": a.signature,
                "created_at": utc(a.created_at),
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
        .order_by(Task.deadline)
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

    if task.status != "in_progress":
        raise HTTPException(409, "Task is already completed")
    
    if me.position != task.current_position:
        raise HTTPException(403, "Only the current assignee can delegate")
    
    if task.current_position >= 3:
        raise HTTPException(409, "Delegation limit reached")

    previous = session.exec(
        select(Assignment).where(
            Assignment.task_id == task_id,
            Assignment.position == task.current_position,
        )
    ).one()
    from_group_id = previous.to_group_id

    if from_group_id and session.get(Group, from_group_id).owner_id != current.id:
        raise HTTPException(403, "Only the team lead can delegate")

    recipients = recipient_ids(data.to_user_id, data.to_group_id, session)

    for user_id in recipients:
        if session.get(TaskParticipant, (task_id, user_id)):
            raise HTTPException(409, "Recipient already received this task")
        
    if set(data.wrapped_keys) != recipients:
        raise HTTPException(422, "wrapped_keys must match recipients")

    position = task.current_position + 1
    session.add(Assignment(
        task_id=task_id,
        position=position,
        from_user_id=current.id,
        from_group_id=from_group_id,
        to_user_id=data.to_user_id,
        to_group_id=data.to_group_id,
        signature=data.signature,
    ))
    for user_id, key in data.wrapped_keys.items():
        session.add(TaskParticipant(task_id=task_id, user_id=user_id, position=position))
        session.add(TaskKey(task_id=task_id, user_id=user_id, wrapped_key=key))

    task.current_position = position
    session.add(task)

    try:
        log(session, current.id, "task_delegated", task_id, from_group_id)
        session.commit()
        
    except IntegrityError:
        session.rollback()
        raise HTTPException(409, "Task was changed, reload and try again")

    return {"id": task_id, "current_position": position}

@router.post("/{task_id}/complete")
def complete_task(
    task_id: int,
    current: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    me = session.get(TaskParticipant, (task_id, current.id))

    if me is None:
        raise HTTPException(404, "Task not found")

    result = session.exec(
        update(Task)
        .where(
            Task.id == task_id,
            Task.status == "in_progress",
            Task.current_position == me.position,
        )
        .values(status = "completed", completed_at = now(), completed_by = current.id)
    )

    if result.rowcount != 1:
        raise HTTPException(409, "You cannot complete this task")

    participants = session.exec(
        select(TaskParticipant.user_id).where(TaskParticipant.task_id == task_id)
    ).all()

    for user_id in participants:
        session.add(Notification(user_id = user_id, task_id = task_id, type = "task_completed"))

    log(session, current.id, "task_completed", task_id)

    session.commit()

    return {"id": task_id, "status": "completed"}