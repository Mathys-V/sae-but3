import json
from datetime import datetime, timezone
from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session

from database import get_db
from models.progression import UserGameProgress
from models.stats import Game, Score
from models.user import User
from routers.gameplay import find_game_by_identifier
from schemas.score import (
    LeaderboardResponse,
    PersonalBestEntry,
    PersonalGameSummaryItem,
    PersonalSummaryResponse,
    ScoreEntry,
)
from security import get_current_user, get_optional_current_user

router = APIRouter(prefix="/api/leaderboard", tags=["Scores"])

TOP_LIMIT = 10


def _is_speedrun_game(game: Game) -> bool:
    lowered = (game.name or "").lower()
    return "odyss" in lowered or "plong" in lowered


_CANONICAL_GAME_KEYWORDS: list[tuple[tuple[str, ...], str]] = [
    (("odyss", "plong"), "plongee"),
    (("critique", "oeil", "duel", "ihm", "clash"), "ihm-clash"),
    (("casino", "manchot"), "casino"),
    (("tuto",), "tutoriel"),
    (("blackjack",), "blackjack"),
    (("boss", "doyen", "soutenance", "diplom"), "boss-final"),
]


def _canonical_game_key(game: Game) -> str:
    lowered = (game.name or "").lower()
    for triggers, canonical in _CANONICAL_GAME_KEYWORDS:
        if any(word in lowered for word in triggers):
            return canonical
    return str(game.game_id)


def _is_better_entry(candidate: Score, current: Score, is_speedrun: bool) -> bool:
    if is_speedrun:
        if candidate.time != current.time:
            return candidate.time < current.time
        return candidate.score > current.score
    if candidate.score != current.score:
        return candidate.score > current.score
    return candidate.time < current.time


def _compute_ranked_players(
    db: Session, game: Game
) -> tuple[str, list[tuple[int, str, Score]]]:
    """Calcule le classement complet dédupliqué (1 meilleure performance par compte)."""
    is_speedrun = _is_speedrun_game(game)
    ranking_mode = "time_asc" if is_speedrun else "score_desc"

    query = (
        db.query(Score, User.user_id, User.pseudo)
        .join(User, Score.user_id == User.user_id)
        .filter(
            Score.game_id == game.game_id,
            Score.winner_flag.is_(True),
            User.pseudo != "invite_guest",
            User.banned_flag.is_(False),
        )
    )
    if is_speedrun:
        query = query.filter(Score.time > 0)

    best_by_user: dict[int, tuple[str, Score]] = {}
    for score_obj, user_id, pseudo in query.all():
        existing = best_by_user.get(user_id)
        if existing is None or _is_better_entry(score_obj, existing[1], is_speedrun):
            best_by_user[user_id] = (pseudo, score_obj)

    ranked_items = [(uid, pseudo, sc) for uid, (pseudo, sc) in best_by_user.items()]
    if is_speedrun:
        ranked_items.sort(key=lambda item: (item[2].time, -item[2].score, item[2].score_id))
    else:
        ranked_items.sort(key=lambda item: (-item[2].score, item[2].time, item[2].score_id))

    return ranking_mode, ranked_items


def _to_unix_ts(dt_val: datetime | str | None) -> float | None:
    if dt_val is None:
        return None
    if isinstance(dt_val, str):
        try:
            dt_val = datetime.fromisoformat(dt_val)
        except ValueError:
            return None
    if dt_val.tzinfo is None:
        dt_val = dt_val.replace(tzinfo=timezone.utc)
    return dt_val.timestamp()


_PROGRESS_KEY_TO_GAME = {
    "plongee_meta": "plongee",
    "plongee_run": "plongee",
    "plongee_bestiary": "plongee",
    "blackjack": "casino",
    "boss_diploma": "boss-final",
}


def _parse_played_games_json(raw: str) -> dict:
    try:
        parsed = json.loads(raw)
    except json.JSONDecodeError:
        return {}
    return parsed if isinstance(parsed, dict) else {}


def _merge_played_games_entries(
    activity: dict[str, float],
    parsed: dict,
    fallback_ts: float,
) -> None:
    for game_key, meta in parsed.items():
        last_ms = meta.get("lastPlayedAt") if isinstance(meta, dict) else None
        item_ts = float(last_ms) / 1000.0 if isinstance(last_ms, (int, float)) else fallback_ts
        normalized = "casino" if game_key == "blackjack" else game_key
        activity[normalized] = max(activity.get(normalized, 0.0), item_ts)


def _load_progress_activity(db: Session, user_id: int) -> dict[str, float]:
    """Récupère les jeux ayant une trace de progression ou de lancement dans user_game_progress."""
    activity: dict[str, float] = {}
    rows = db.query(UserGameProgress).filter(UserGameProgress.user_id == user_id).all()
    for row in rows:
        ts = _to_unix_ts(row.updated_at) or 0.0
        mapped = _PROGRESS_KEY_TO_GAME.get(row.game_key)
        if mapped:
            activity[mapped] = max(activity.get(mapped, 0.0), ts)
        if row.game_key == "played_games" and row.data_json:
            parsed = _parse_played_games_json(row.data_json)
            _merge_played_games_entries(activity, parsed, ts)
    return activity


@router.get("/me/summary", response_model=PersonalSummaryResponse)
def get_my_records_summary(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    """Renvoie le record personnel, le rang mondial et l'activité de jeu du joueur connecté."""
    games = db.query(Game).filter(Game.active_flag.is_(True)).all()
    score_dates = dict(
        db.query(Score.game_id, func.max(Score.created_at))
        .filter(Score.user_id == current_user.user_id)
        .group_by(Score.game_id)
        .all()
    )
    progress_activity = _load_progress_activity(db, current_user.user_id)
    records: dict[str, PersonalGameSummaryItem] = {}

    for game in games:
        ranking_mode, ranked_items = _compute_ranked_players(db, game)
        game_key = _canonical_game_key(game)

        found_rank = None
        found_score = None
        for idx, (uid, _pseudo, sc) in enumerate(ranked_items, start=1):
            if uid == current_user.user_id:
                found_rank = idx
                found_score = sc
                break

        score_ts = _to_unix_ts(score_dates.get(game.game_id))
        prog_ts = progress_activity.get(game_key)
        played = score_ts is not None or prog_ts is not None
        candidates = [t for t in (score_ts, prog_ts) if t is not None]
        last_played_ts = max(candidates) if candidates else None

        records[game_key] = PersonalGameSummaryItem(
            game_key=game_key,
            game_id=game.game_id,
            game_name=game.name,
            ranking_mode=ranking_mode,
            rank=found_rank,
            total_players=len(ranked_items),
            best_score=found_score.score if found_score else None,
            best_time_seconds=found_score.time if found_score else None,
            played=played,
            last_played_ts=last_played_ts,
        )

    return PersonalSummaryResponse(records=records)


@router.get("/{game_id}", response_model=LeaderboardResponse)
def get_leaderboard(
    game_id: str,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User | None, Depends(get_optional_current_user)] = None,
):
    """Renvoie le Top 10 mondial dédupliqué + le record personnel du joueur (même hors Top 10)."""
    game = find_game_by_identifier(db, game_id)
    if not game:
        return LeaderboardResponse(game_id=game_id, scores=[])

    ranking_mode, ranked_items = _compute_ranked_players(db, game)
    current_uid = current_user.user_id if current_user else None

    score_entries = [
        ScoreEntry(
            rank=idx,
            pseudo=pseudo,
            score=score_obj.score,
            time_seconds=score_obj.time,
            is_current_user=(uid == current_uid),
        )
        for idx, (uid, pseudo, score_obj) in enumerate(ranked_items[:TOP_LIMIT], start=1)
    ]

    personal_best: PersonalBestEntry | None = None
    if current_uid is not None:
        for idx, (uid, pseudo, score_obj) in enumerate(ranked_items, start=1):
            if uid == current_uid:
                personal_best = PersonalBestEntry(
                    rank=idx,
                    pseudo=pseudo,
                    score=score_obj.score,
                    time_seconds=score_obj.time,
                    in_top=(idx <= TOP_LIMIT),
                )
                break

    return LeaderboardResponse(
        game_id=game_id,
        game_name=game.name,
        ranking_mode=ranking_mode,
        total_players=len(ranked_items),
        scores=score_entries,
        personal_best=personal_best,
    )
