from sqlmodel import Session

from database import AuditLog


def log(session: Session, actor_id: int | None, action: str, task_id: int | None = None, group_id: int | None = None): 
    session.add(AuditLog(actor_id = actor_id, action = action, task_id = task_id, group_id = group_id))