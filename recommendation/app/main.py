"""
main.py - LearnForge AI Recommendation Microservice (FastAPI).

Endpoints:
    GET /health                 -> liveness probe
    GET /recommend?userId=...   -> personalised course recommendations
"""

from contextlib import asynccontextmanager

import pandas as pd
from fastapi import FastAPI, Query, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from .recommender import recommend_for_user

# Cache course metadata between requests (tiny dataset - in-process is fine)
_courses_cache: pd.DataFrame | None = None


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Warm up the DB pool / imports on boot so first request is fast.
    global _courses_cache
    try:
        from .recommender import load_courses
        _courses_cache = load_courses()
        print(f"✅ Recommender warmed up with {len(_courses_cache)} courses")
    except Exception as exc:  # noqa: BLE001 - stay alive even if PG is still starting
        print(f"⚠️  Warm-up skipped (DB not ready yet): {exc}")
    yield


app = FastAPI(
    title="LearnForge Recommendation Engine",
    description="AI-powered course recommendations (cosine similarity + quiz mastery guidance)",
    version="1.0.0",
    lifespan=lifespan,
)

# CORS: the React dev servers talk to this service directly and via backend proxy
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://localhost:5173",
        "http://localhost:5000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
async def health():
    return {"status": "ok", "service": "recommendation-engine"}


@app.get("/recommend")
async def recommend(userId: str = Query(..., description="LearnForge user id")):
    """Top 3-4 personalised courses for a learner."""
    try:
        recs = recommend_for_user(userId)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=500, detail=f"Recommendation failed: {exc}") from exc

    return {
        "userId": userId,
        "count": len(recs),
        "recommendations": [
            {
                "courseId": r["courseId"],
                "title": r["title"],
                "description": r["description"],
                "category": r["category"],
                "difficulty": r["difficulty"],
                "rating": r["rating"],
                "students": r["students"],
                "matchScore": r["matchScore"],
                "reason": r["reason"],
            }
            for r in recs
        ],
    }
