from datetime import datetime, timezone
from sqlmodel import Field, Session, SQLModel, create_engine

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
    created_at: datetime = Field(default_factory = now)

class Group(SQLModel, table = True):
    __tablename__ = "groups"

    id: int | None = Field(default = None, primary_key = True)
    name: str
    owner_id: int = Field(foreign_key = "users.id")

class GroupMembers(SQLModel, table = True):
    __tablename__ = "group_members"

    group_id: int = Field(foreign_key = "groups.id", primary_key = True)
    user_id: int = Field(foreign_key = "users.id", primary_key = True)
    

def create_tables():
    SQLModel.metadata.create_all(engine)

def get_session():
    with Session(engine) as session:
        yield session