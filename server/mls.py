from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlmodel import Session, select

from auth import get_current_user
from database import MlsGroupEpoch, MlsMessage, User, get_session

router = APIRouter(prefix="/mls", tags=["mls"])


class MlsDeliveryItem(BaseModel):
    recipient_id: int
    payload: str = Field(min_length=1)


class SendMlsMessagesRequest(BaseModel):
    group_id: str = Field(min_length=1)
    kind: Literal["welcome", "commit", "application"]
    epoch: int | None = Field(default=None, ge=0)
    deliveries: list[MlsDeliveryItem] = Field(min_length=1, max_length=100)


class SendMlsMessagesResponse(BaseModel):
    sent: int
    epoch: int | None = None


class MlsMessageItem(BaseModel):
    id: int
    group_id: str
    sender_id: int
    kind: str
    epoch: int | None = None
    payload: str


class MlsInboxResponse(BaseModel):
    messages: list[MlsMessageItem]


class AckMlsMessagesRequest(BaseModel):
    message_ids: list[int] = Field(min_length=1, max_length=200)


class AckMlsMessagesResponse(BaseModel):
    acked: int


@router.post("/messages", response_model=SendMlsMessagesResponse, status_code=201)
def send_mls_messages(
    data: SendMlsMessagesRequest,
    current: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    for item in data.deliveries:
        if session.get(User, item.recipient_id) is None:
            raise HTTPException(
                status_code=404, detail=f"Recipient {item.recipient_id} not found"
            )

    resulting_epoch = data.epoch
    group_state = session.get(MlsGroupEpoch, data.group_id)

    if data.kind == "welcome":
        if group_state is None:
            initial_epoch = data.epoch if data.epoch is not None else 1
            group_state = MlsGroupEpoch(
                group_id=data.group_id, epoch=initial_epoch, creator_id=current.id
            )
            session.add(group_state)
            resulting_epoch = initial_epoch
        else:
            resulting_epoch = group_state.epoch
    elif data.kind == "commit":
        if data.epoch is None:
            raise HTTPException(status_code=422, detail="epoch is required for commits")
        if group_state is None:
            group_state = MlsGroupEpoch(
                group_id=data.group_id, epoch=data.epoch + 1, creator_id=current.id
            )
            session.add(group_state)
        elif group_state.epoch != data.epoch:
            raise HTTPException(
                status_code=409,
                detail=f"Epoch conflict: expected {group_state.epoch}, got {data.epoch}",
            )
        else:
            group_state.epoch = data.epoch + 1
            session.add(group_state)
        resulting_epoch = group_state.epoch

    for item in data.deliveries:
        session.add(
            MlsMessage(
                group_id=data.group_id,
                sender_id=current.id,
                recipient_id=item.recipient_id,
                kind=data.kind,
                epoch=data.epoch,
                payload=item.payload,
            )
        )

    session.commit()
    return SendMlsMessagesResponse(sent=len(data.deliveries), epoch=resulting_epoch)


@router.get("/messages", response_model=MlsInboxResponse)
def list_mls_messages(
    group_id: str | None = None,
    current: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    query = select(MlsMessage).where(MlsMessage.recipient_id == current.id)
    if group_id is not None:
        query = query.where(MlsMessage.group_id == group_id)
    query = query.order_by(MlsMessage.id)

    rows = session.exec(query).all()
    return MlsInboxResponse(
        messages=[
            MlsMessageItem(
                id=row.id,
                group_id=row.group_id,
                sender_id=row.sender_id,
                kind=row.kind,
                epoch=row.epoch,
                payload=row.payload,
            )
            for row in rows
        ]
    )


@router.post("/messages/ack", response_model=AckMlsMessagesResponse)
def ack_mls_messages(
    data: AckMlsMessagesRequest,
    current: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    acked = 0
    for msg_id in data.message_ids:
        row = session.get(MlsMessage, msg_id)
        if row is not None and row.recipient_id == current.id:
            session.delete(row)
            acked += 1
    session.commit()
    return AckMlsMessagesResponse(acked=acked)
