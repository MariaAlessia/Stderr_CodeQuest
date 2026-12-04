from fastapi import FastAPI
from contextlib import asynccontextmanager
from database import create_tables

@asynccontextmanager
async def lifespan(app: FastAPI):
    create_tables()
    yield

app = FastAPI(title="Stderr")

@app.get("/health")
def health():
    return {"status": "ok"}