from datetime import datetime, timezone
from sqlmodel import Field, Session, SQLModel, create_engine

engine = create_engine("sqlite:///app.db", connect_args = {"check_same_thread": False})

def now() -> datetime:
    return datetime.now(timezone.utc)

class User(SQLModel, TABLE = True):
    __tablename__ = "users"

    id: int | None = Field(default = None, primary_key = True)
    username: str = Field(unique = True, index = True)
    password_hash: str
    public_key: str
    signing_key: str
    created_at: datetime = Field(default_factory = now)

def create_tables():
    SQLModel.metadata.create_all(engine)

def get_session():
    with Session(engine) as session:
        yield session