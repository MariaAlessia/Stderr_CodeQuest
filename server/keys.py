from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, func, select

from auth import get_current_user
from database import KeyPackage, User, get_session

router = APIRouter(prefix="/keys", tags=["keys"])


class KeyPackageItem(BaseModel):
    key_package: str = Field(min_length=1)
    hash_ref: str = Field(min_length=1)
    ciphersuite: str = Field(min_length=1)


class UploadKeyPackagesRequest(BaseModel):
    packages: list[KeyPackageItem] = Field(min_length=1, max_length=50)


class KeyPackageCountResponse(BaseModel):
    uploaded: int | None = None
    available: int


class KeyPackageClaimResponse(BaseModel):
    user_id: int
    key_package: str
    hash_ref: str
    ciphersuite: str


def _available_count(session: Session, user_id: int) -> int:
    return session.exec(
        select(func.count(KeyPackage.id)).where(KeyPackage.user_id == user_id)
    ).one()


@router.post("/packages", response_model=KeyPackageCountResponse, status_code=201)
def upload_key_packages(
    data: UploadKeyPackagesRequest,
    current: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    uploaded = 0
    for item in data.packages:
        existing = session.exec(
            select(KeyPackage).where(KeyPackage.hash_ref == item.hash_ref)
        ).first()
        if existing is not None:
            continue
        session.add(
            KeyPackage(
                user_id=current.id,
                hash_ref=item.hash_ref,
                key_package=item.key_package,
                ciphersuite=item.ciphersuite,
            )
        )
        uploaded += 1

    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(status_code=409, detail="Duplicate KeyPackage hash_ref")

    return KeyPackageCountResponse(
        uploaded=uploaded, available=_available_count(session, current.id)
    )


@router.get("/packages/count", response_model=KeyPackageCountResponse)
def get_key_package_count(
    current: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    return KeyPackageCountResponse(available=_available_count(session, current.id))


@router.get("/packages/{user_id}", response_model=KeyPackageClaimResponse)
def claim_key_package(
    user_id: int,
    current: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    if session.get(User, user_id) is None:
        raise HTTPException(status_code=404, detail="User not found")

    pkg = session.exec(
        select(KeyPackage)
        .where(KeyPackage.user_id == user_id)
        .order_by(KeyPackage.id)
    ).first()
    if pkg is None:
        raise HTTPException(status_code=404, detail="No KeyPackages available for user")

    response = KeyPackageClaimResponse(
        user_id=user_id,
        key_package=pkg.key_package,
        hash_ref=pkg.hash_ref,
        ciphersuite=pkg.ciphersuite,
    )
    session.delete(pkg)
    session.commit()
    return response
