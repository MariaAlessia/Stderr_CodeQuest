from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session, select
from auth import get_current_user
from database import Notification, User, get_session, now

router = APIRouter(prefix = "/notifications", tags = ["notifications"])


@router.get("")
def list_notifications(
    current: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    query = (
        select(Notification)
        .where(Notification.user_id == current.id)
        .order_by(Notification.id.desc())
    )

    return session.exec(query).all()


@router.post("/{notification_id}/read")
def mark_read(
    notification_id: int,
    current: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    notification = session.get(Notification, notification_id)

    if notification is None or notification.user_id != current.id:
        raise HTTPException(404, "Notification not found")
    
    notification.read_at = notification.read_at or now()
    session.add(notification)
    session.commit()
    
    return {"ok": True}