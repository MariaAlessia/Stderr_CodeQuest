from fastapi import FastAPI
from contextlib import asynccontextmanager
from database import create_tables
from auth import router as auth_router

@asynccontextmanager
async def lifespan(app: FastAPI):
    create_tables()
    yield

app = FastAPI(title="Stderr", lifespan=lifespan)
app.include_router(auth_router) 

@app.get("/health")
def health():
    return {"status": "ok"}