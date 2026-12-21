import os
from typing import Any
from fastapi import HTTPException
from .schemas import LeaderboardSubmitRequest, LeaderboardSubmitResponse

MIN_SOLVED_FOR_TIER: dict[int, int] = {
    1: 3,
    2: 6,
    3: 15,
    4: 25,
}

_supabase_client: Any = None


def _get_supabase_service_client() -> Any:
    global _supabase_client
    if _supabase_client is not None:
        return _supabase_client

    url = os.getenv("SUPABASE_URL", "").strip()
    service_key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not url or not service_key:
        return None

    from supabase import create_client

    _supabase_client = create_client(url, service_key)
    return _supabase_client


def validate_submission_sanity(payload: LeaderboardSubmitRequest) -> None:
    min_solved = MIN_SOLVED_FOR_TIER.get(payload.tier, 3)
    if payload.solved_count < min_solved:
        raise HTTPException(
            status_code=422,
            detail=f"Sanity check failed: tier {payload.tier} requires solved_count >= {min_solved}.",
        )

    if payload.play_time_sec < payload.solved_count * 3:
        raise HTTPException(
            status_code=422,
            detail="Sanity check failed: play_time_sec is impossibly short for solved_count.",
        )

    if not (4000 <= payload.boss_clear_ms <= 65000):
        raise HTTPException(
            status_code=422,
            detail="Sanity check failed: boss_clear_ms must be between 4000 and 65000.",
        )


def upsert_leaderboard_entry(payload: LeaderboardSubmitRequest) -> LeaderboardSubmitResponse:
    validate_submission_sanity(payload)

    client = _get_supabase_service_client()
    if client is None:
        return LeaderboardSubmitResponse(
            accepted=True,
            updated=False,
            message="Sanity check passed (Supabase service_role not configured on server).",
        )

    existing_res = (
        client.table("leaderboard")
        .select("tier, solved_count, boss_clear_ms, play_time_sec, accuracy")
        .eq("user_key", payload.user_key)
        .limit(1)
        .execute()
    )
    existing_rows = existing_res.data or []

    if existing_rows:
        prev = existing_rows[0]
        best_tier = max(int(prev["tier"]), payload.tier)
        best_solved = max(int(prev["solved_count"]), payload.solved_count)
        best_boss_ms = min(int(prev["boss_clear_ms"]), payload.boss_clear_ms)
        best_play_time = max(int(prev["play_time_sec"]), payload.play_time_sec)
        row = {
            "user_key": payload.user_key,
            "nickname": payload.nickname.strip(),
            "tier": best_tier,
            "solved_count": best_solved,
            "accuracy": round(payload.accuracy, 2),
            "boss_clear_ms": best_boss_ms,
            "play_time_sec": best_play_time,
        }
    else:
        row = {
            "user_key": payload.user_key,
            "nickname": payload.nickname.strip(),
            "tier": payload.tier,
            "solved_count": payload.solved_count,
            "accuracy": round(payload.accuracy, 2),
            "boss_clear_ms": payload.boss_clear_ms,
            "play_time_sec": payload.play_time_sec,
        }

    client.table("leaderboard").upsert(row, on_conflict="user_key").execute()
    return LeaderboardSubmitResponse(
        accepted=True,
        updated=True,
        message="Leaderboard record synced.",
    )
