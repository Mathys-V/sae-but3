from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from database import get_db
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


def _canonical_game_key(game: Game) -> str:
    lowered = (game.name or "").lower()
    if "odyss" in lowered or "plong" in lowered:
        return "plongee"
    if any(word in lowered for word in ("critique", "oeil", "duel", "ihm", "clash")):
        return "ihm-clash"
    if "casino" in lowered or "manchot" in lowered:
        return "casino"
    if "tuto" in lowered:
        return "tutoriel"
    if "blackjack" in lowered:
        return "blackjack"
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


@router.get("/me/summary", response_model=PersonalSummaryResponse)
def get_my_records_summary(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    """Renvoie le record personnel et le rang mondial du joueur connecté pour tous les jeux."""
    games = db.query(Game).filter(Game.active_flag.is_(True)).all()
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

        records[game_key] = PersonalGameSummaryItem(
            game_key=game_key,
            game_id=game.game_id,
            game_name=game.name,
            ranking_mode=ranking_mode,
            rank=found_rank,
            total_players=len(ranked_items),
            best_score=found_score.score if found_score else None,
            best_time_seconds=found_score.time if found_score else None,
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
