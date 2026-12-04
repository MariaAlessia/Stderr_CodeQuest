from datetime import datetime, timezone, date
from sqlmodel import Field, Session, SQLModel, create_engine
from sqlalchemy import CheckConstraint, UniqueConstraint

engine = create_engine("sqlite:///app.db", connect_args = {"check_same_thread": False})

def now() -> datetime:
    return datetime.now(timezone.utc)

class User(SQLModel, table = True):
    __tablename__ = "users"

    id: int | None = Field(default = None, primary_key = True)
    username: str = Field(unique = True, index = True)
    password_hash: str
    public_key: str
    signing_key: str
    totp_secret: str | None = Field(default = None)
    totp_enabled: bool = Field(default = False)
    last_totp_step: int | None = Field(default = None)
    totp_failed_attempts: int = Field(default = 0)
    recovery_failed_attempts: int = Field(default = 0)
    pending_challenge_jti: str | None = Field(default = None)
    created_at: datetime = Field(default_factory = now)
    is_agent: bool = False


class RecoveryCode(SQLModel, table = True):
    __tablename__ = "recovery_codes"

    id: int | None = Field(default = None, primary_key = True)
    user_id: int = Field(foreign_key = "users.id", index = True)
    code_hash: str
    used: bool = Field(default = False)
    created_at: datetime = Field(default_factory = now)


class PasskeyCredential(SQLModel, table = True):
    __tablename__ = "passkey_credentials"

    id: int | None = Field(default = None, primary_key = True)
    user_id: int = Field(foreign_key = "users.id", index = True)
    credential_id: str = Field(unique = True, index = True)
    public_key: str
    sign_count: int = Field(default = 0)
    name: str | None = Field(default = None)
    created_at: datetime = Field(default_factory = now)


class WebAuthnChallenge(SQLModel, table = True):
    __tablename__ = "webauthn_challenges"

    id: int | None = Field(default = None, primary_key = True)
    challenge: str = Field(unique = True, index = True)
    user_id: int | None = Field(default = None, foreign_key = "users.id", index = True)
    purpose: str
    expires_at: datetime
    created_at: datetime = Field(default_factory = now)

class Group(SQLModel, table = True):
    __tablename__ = "groups"

    id: int | None = Field(default = None, primary_key = True)
    name: str
    owner_id: int = Field(foreign_key = "users.id")

class GroupMember(SQLModel, table = True):
    __tablename__ = "group_members"

    group_id: int = Field(foreign_key = "groups.id", primary_key = True)
    user_id: int = Field(foreign_key = "users.id", primary_key = True)

class Task(SQLModel, table = True):
    __tablename__ = "tasks"

    id: int | None = Field(default = None, primary_key = True)
    creator_id: int = Field(foreign_key = "users.id")
    ciphertext: str
    nonce: str


class Assignment(SQLModel, table = True):
    __tablename__ = "assignments"
    __table_args__ = (
        CheckConstraint("(to_user_id IS NULL) != (to_group_id IS NULL)"),
    )

    id: int | None = Field(default = None, primary_key = True)
    task_id: int = Field(foreign_key = "tasks.id", index = True)
    from_user_id: int = Field(foreign_key = "users.id")
    from_group_id: int | None = Field(default = None, foreign_key = "groups.id")
    to_user_id: int | None = Field(default = None, foreign_key = "users.id")
    to_group_id: int | None = Field(default = None, foreign_key = "groups.id")
    signature: str


class TaskParticipant(SQLModel, table = True):
    __tablename__ = "task_participants"

    task_id: int = Field(foreign_key = "tasks.id", primary_key = True)
    user_id: int = Field(foreign_key = "users.id", primary_key = True)


class TaskKey(SQLModel, table = True):
    __tablename__ = "task_keys"

    task_id: int = Field(foreign_key = "tasks.id", primary_key = True)
    user_id: int = Field(foreign_key = "users.id", primary_key = True)
    wrapped_key: str


class KeyPackage(SQLModel, table = True):
    __tablename__ = "key_packages"

    id: int | None = Field(default = None, primary_key = True)
    user_id: int = Field(foreign_key = "users.id", index = True)
    hash_ref: str = Field(unique = True, index = True)
    key_package: str
    ciphersuite: str
    created_at: datetime = Field(default_factory = now)


class MlsGroupEpoch(SQLModel, table = True):
    __tablename__ = "mls_group_epochs"

    group_id: str = Field(primary_key = True)
    epoch: int = Field(default = 1)
    creator_id: int = Field(foreign_key = "users.id")


class MlsMessage(SQLModel, table = True):
    __tablename__ = "mls_messages"

    id: int | None = Field(default = None, primary_key = True)
    group_id: str = Field(index = True)
    sender_id: int = Field(foreign_key = "users.id")
    recipient_id: int = Field(foreign_key = "users.id", index = True)
    kind: str
    epoch: int | None = Field(default = None)
    payload: str
    created_at: datetime = Field(default_factory = now)


class Notification(SQLModel, table = True):
    __tablename__ = "notifications"

    id: int | None = Field(default = None, primary_key = True)
    user_id: int = Field(foreign_key = "users.id", index = True)
    task_id: int = Field(foreign_key = "tasks.id")
    type: str
    read_at: datetime | None = None
    created_at: datetime = Field(default_factory = now)

class AuditLog(SQLModel, table = True):
    __tablename__ = "audit_log"

    id: int | None = Field(default = None, primary_key = True)
    actor_id: int | None = Field(default = None, foreign_key = "users.id")
    group_id: int | None = Field(default = None, foreign_key = "groups.id")
    task_id: int | None = Field(default = None, foreign_key = "tasks.id")
    action: str
    created_at: datetime = Field(default_factory = now)


def create_tables():
    SQLModel.metadata.create_all(engine)

def get_session():
    with Session(engine) as session:
        yield session