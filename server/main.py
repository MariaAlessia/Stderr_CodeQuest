from contextlib import asynccontextmanager
from fastapi import Depends, FastAPI
from auth import UserResponse, get_current_user
from auth import router as auth_router
from database import User, create_tables
from groups import router as groups_router
from keys import router as keys_router
from mls import router as mls_router
from users import router as users_router
from tasks import router as tasks_router
from notifications import router as notifications_router

@asynccontextmanager
async def lifespan(app: FastAPI):
    create_tables()
    yield

app = FastAPI(title = "Stderr", lifespan = lifespan)
app.include_router(auth_router) 
app.include_router(users_router)
app.include_router(groups_router)
app.include_router(keys_router)
app.include_router(mls_router)
app.include_router(tasks_router)
app.include_router(notifications_router)

@app.get("/health")
def health():
    return {"status": "ok"}

@app.get("/me", response_model = UserResponse)
def me(user: User = Depends(get_current_user)):
    return user