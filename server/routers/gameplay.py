import json
import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field, StrictInt
from sqlalchemy import text
from sqlalchemy.orm import Session

from database import get_db
from models.progression import UserGameProgress
from models.shop import CoinTransaction, ShopItem, UserItem
from models.stats import Game, Score, SessionGame, SessionUser, UserModule
from models.user import User
from schemas.gameplay import (
    AllGameProgressResponse,
    GameProgressResponse,
    GameProgressUpdate,
    RecordGameSessionRequest,
    RecordGameSessionResponse,
)
from security import get_current_user, get_optional_current_user

router = APIRouter(prefix="/api/games", tags=["Gameplay & Sessions"])

_GAME_KEY_PATTERN = re.compile(r"^[a-zA-Z0-9_-]{1,50}$")
_MAX_PROGRESS_JSON_BYTES = 65536

# Débloque en une fois tous les succès que le joueur a mérités
_UNLOCK_SQL = text("""
    INSERT INTO users_achievements (user_id, achievement_id, unlocked_at)
    SELECT :user_id, a.achievement_id, NOW()
    FROM achievements a
    WHERE CASE a.unlock_condition->>'type'
        WHEN 'score' THEN EXISTS (
            SELECT 1 FROM scores s
            WHERE s.user_id = :user_id AND s.game_id = a.game_id
              AND s.score >= (a.unlock_condition->>'min_score')::int)
        WHEN 'tutorial_completed' THEN EXISTS (
            SELECT 1 FROM scores s
            WHERE s.user_id = :user_id AND s.game_id = a.game_id AND s.winner_flag)
        WHEN 'stat' THEN (CASE a.unlock_condition->>'stat_key'
            WHEN 'victories' THEN (
                SELECT COUNT(*) FROM scores s
                WHERE s.user_id = :user_id AND s.winner_flag)
            WHEN 'multi_games' THEN (
                SELECT COUNT(*) FROM sessions_users su
                JOIN sessions se ON se.session_id = su.session_id
                WHERE su.user_id = :user_id AND se.max_players > 1
                  AND se.status = 'finished')
            ELSE 0 END) >= (a.unlock_condition->>'value')::int
        ELSE FALSE
    END
    ON CONFLICT (user_id, achievement_id) DO NOTHING
""")


def _unlock_achievements(db: Session, user_id: int) -> None:
    """
    description : inscrit les succès mérités par le joueur (jamais deux fois)
    entrée : db (session SQL), user_id (id du joueur)
    sortie : aucune
    """
    db.execute(_UNLOCK_SQL, {"user_id": user_id})
    db.commit()

@router.get("/achievements")
def get_achievements(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User | None, Depends(get_optional_current_user)] = None,
):
        # Rattrape aussi les parties jouées avant (ou en multijoueur)
    if current_user:
        _unlock_achievements(db, current_user.user_id)

    """Retourne le catalogue des badges et ceux débloqués par le joueur connecté."""
    rows = db.execute(
        text("""
            SELECT a.achievement_id, a.name, a.description, a.icon_url,
                   a.game_id, g.name AS game_name,
                   m.cursus_year,
                   COALESCE((a.unlock_condition->>'hidden')::boolean, FALSE) AS hidden,
                   (ua.user_achievement_id IS NOT NULL) AS unlocked,
                   ua.unlocked_at
            FROM achievements a
            LEFT JOIN games g ON g.game_id = a.game_id
            LEFT JOIN modules m ON m.module_id = g.module_id
            LEFT JOIN users_achievements ua
              ON ua.achievement_id = a.achievement_id AND ua.user_id = :user_id
            ORDER BY a.achievement_id
        """),
        {"user_id": current_user.user_id if current_user else None},
    ).mappings().all()
    return [dict(row) for row in rows]


_GAME_KEYWORD_PATTERNS: list[tuple[tuple[str, ...], tuple[str, ...]]] = [
    (("plong", "odyss"), ("%Odyssée%", "%Plongée%")),
    (("casino", "manchot"), ("%Casino%",)),
    (("tuto",), ("%Tutoriel%",)),
    (("duel", "ihm", "clash", "critique", "oeil"), ("%Critique%", "%Duel%")),
    (("boss", "doyen", "soutenance", "diplom"), ("%Boss%", "%Doyen%")),
]


def _match_game_by_keywords(db: Session, lowered: str) -> Game | None:
    for triggers, sql_patterns in _GAME_KEYWORD_PATTERNS:
        if any(word in lowered for word in triggers):
            for pattern in sql_patterns:
                found = db.query(Game).filter(Game.name.ilike(pattern)).first()
                if found:
                    return found
    return None


def find_game_by_identifier(db: Session, target: str) -> Game | None:
    cleaned = target.strip()
    if not cleaned:
        return None
    if cleaned.isdigit():
        return db.query(Game).filter(Game.game_id == int(cleaned)).first()

    game = db.query(Game).filter(Game.name.ilike(f"%{cleaned}%")).first()
    if game:
        return game

    return _match_game_by_keywords(db, cleaned.lower())


def _validate_game_key(game_key: str) -> str:
    cleaned = game_key.strip()
    if not _GAME_KEY_PATTERN.match(cleaned):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Identifiant de sauvegarde invalide.",
        )
    return cleaned


def _safe_parse_json(raw: str | None) -> dict:
    if not raw:
        return {}
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, dict) else {}
    except json.JSONDecodeError:
        return {}


def _resolve_player_account(db: Session, current_user: User | None) -> User:
    if current_user:
        return current_user
    guest_user = db.query(User).filter(User.pseudo == "invite_guest").first()
    if not guest_user:
        salt = uuid.uuid4().hex
        guest_user = User(
            pseudo="invite_guest",
            email="invite@evil.local",
            password_hash=f"$2b$12${salt}",
            role="player",
            banned_flag=False,
        )
        db.add(guest_user)
        db.commit()
        db.refresh(guest_user)
    return guest_user


def _create_initial_module_progress(
    user_id: int,
    module_id: int,
    req: RecordGameSessionRequest,
    duration_sec: int,
    now: datetime,
) -> UserModule:
    status_str = "completed" if req.completed else "in_progress"
    best_time = duration_sec if req.completed else None
    date_comp = now if req.completed else None
    return UserModule(
        user_id=user_id,
        module_id=module_id,
        status=status_str,
        attempts=1,
        best_score=req.score,
        best_time=best_time,
        date_completion=date_comp,
    )


def _update_existing_module_progress(
    progress: UserModule,
    req: RecordGameSessionRequest,
    duration_sec: int,
    now: datetime,
) -> None:
    progress.attempts += 1
    if req.score > (progress.best_score or 0):
        progress.best_score = req.score
    if not req.completed:
        return
    if progress.best_time is None or duration_sec < progress.best_time:
        progress.best_time = duration_sec
    progress.status = "completed"
    if not progress.date_completion:
        progress.date_completion = now


def _sync_user_module_progress(
    db: Session,
    player: User,
    game: Game,
    req: RecordGameSessionRequest,
    duration_sec: int,
    now: datetime,
) -> None:
    if player.pseudo == "invite_guest":
        return
    progress = (
        db.query(UserModule)
        .filter(
            UserModule.user_id == player.user_id,
            UserModule.module_id == game.module_id,
        )
        .first()
    )
    if not progress:
        db.add(
            _create_initial_module_progress(
                player.user_id, game.module_id, req, duration_sec, now
            )
        )
        return

    _update_existing_module_progress(progress, req, duration_sec, now)


@router.post("/record-session", response_model=RecordGameSessionResponse, status_code=status.HTTP_201_CREATED)
def record_game_session(
    req: RecordGameSessionRequest,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User | None, Depends(get_optional_current_user)] = None,
):
    """
    Enregistre une session et un score réels lors d'une partie jouée sur le site.
    Fonctionne aussi bien pour un utilisateur connecté que pour un joueur invité.
    """
    # 1. Résolution du jeu en base
    target = req.game_name.strip()
    game = find_game_by_identifier(db, target)
    if not game:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Jeu '{req.game_name}' introuvable dans le catalogue.",
        )

    # 2. Résolution du joueur
    player = _resolve_player_account(db, current_user)

    # 3. Création de la session réelle
    now = datetime.now(timezone.utc)
    duration_sec = max(1, req.time_seconds)
    session_start = now - timedelta(seconds=duration_sec)
    code = f"RUN{uuid.uuid4().hex[:6].upper()}"

    session_status = "finished" if req.completed and req.status == "finished" else "in_progress"
    ended_at = now if req.completed else None

    session_game = SessionGame(
        host_id=player.user_id,
        status=session_status,
        current_game_id=game.game_id,
        invite_code=code,
        max_players=1,
        created_at=session_start,
        ended_at=ended_at,
    )
    db.add(session_game)
    db.flush()

    # 4. Enregistrement de la présence du joueur dans la session
    session_user = SessionUser(
        session_id=session_game.session_id,
        user_id=player.user_id,
        role="host",
        ready_flag=True,
        connected_flag=not req.completed,
        joined_at=session_start,
        left_at=now,
    )
    db.add(session_user)

    # 5. Enregistrement du score réel
    score_entry = Score(
        user_id=player.user_id,
        game_id=game.game_id,
        session_id=session_game.session_id,
        score=max(0, req.score),
        time=duration_sec,
        winner_flag=req.completed,
        created_at=now,
    )
    db.add(score_entry)

    # 6. Progression module
    _sync_user_module_progress(db, player, game, req, duration_sec, now)

    db.commit()
    # La partie est enregistrée : on regarde si elle débloque un succès
    if player.pseudo != "invite_guest":
        _unlock_achievements(db, player.user_id)
    db.refresh(session_game)
    db.refresh(score_entry)

    state_desc = "victoire" if req.completed else "abandon / défaite"
    return RecordGameSessionResponse(
        success=True,
        session_id=session_game.session_id,
        game_id=game.game_id,
        game_name=game.name,
        score=score_entry.score,
        time_seconds=score_entry.time,
        winner_flag=score_entry.winner_flag,
        user_pseudo=player.pseudo,
        message=f"Partie enregistrée avec succès ({state_desc}).",
    )


@router.get("/shop/avatars")
def get_shop_avatars(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    """Retourne les avatars disponibles et indique ceux déjà achetés."""

    rows = (
        db.query(ShopItem, UserItem.user_item_id)
        .outerjoin(
            UserItem,
            (UserItem.item_id == ShopItem.item_id)
            & (UserItem.user_id == current_user.user_id),
        )
        .filter(
            ShopItem.type == "avatar",
            ShopItem.active_flag.is_(True),
        )
        .order_by(ShopItem.item_id)
        .all()
    )

    return [
        {
            "item_id": item.item_id,
            "name": item.name,
            "type": item.type,
            "price": item.price,
            "image_url": item.image_url,
            "description": item.description,
            "owned": user_item_id is not None,
        }
        for item, user_item_id in rows
    ]


@router.post("/shop/avatars/{item_id}/purchase")
def purchase_shop_avatar(
    item_id: int,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    """Achète un avatar avec les Coins du joueur."""

    # Vérification de l'article
    item = (
        db.query(ShopItem)
        .filter(
            ShopItem.item_id == item_id,
            ShopItem.type == "avatar",
            ShopItem.active_flag.is_(True),
        )
        .first()
    )

    if item is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Avatar introuvable ou indisponible.",
        )

    # Vérification de la possession
    already_owned = (
        db.query(UserItem)
        .filter(
            UserItem.user_id == current_user.user_id,
            UserItem.item_id == item.item_id,
        )
        .first()
    )

    if already_owned:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Tu possèdes déjà cet avatar.",
        )

    # Récupération et verrouillage de la sauvegarde économique
    progress = (
        db.query(UserGameProgress)
        .filter(
            UserGameProgress.user_id == current_user.user_id,
            UserGameProgress.game_key == "economy",
        )
        .with_for_update()
        .first()
    )

    if progress is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Aucune sauvegarde économique trouvée.",
        )

    economy = _safe_parse_json(progress.data_json)
    coins = economy.get("coins", 0)

    if (
        isinstance(coins, bool)
        or not isinstance(coins, (int, float))
        or not float(coins).is_integer()
        or coins < item.price
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Tu ne possèdes pas assez de Coins.",
        )

    # Mise à jour du solde
    economy["coins"] = int(coins) - item.price
    progress.data_json = json.dumps(economy, ensure_ascii=False)

    # Enregistrement de la possession
    db.add(
        UserItem(
            user_id=current_user.user_id,
            item_id=item.item_id,
        )
    )

    # Historique de la dépense
    db.add(
        CoinTransaction(
            user_id=current_user.user_id,
            amount=-item.price,
            source="shop_purchase",
            reference_id=item.item_id,
            description=f"Achat avatar {item.name}",
        )
    )

    # Une seule validation pour l'ensemble de l'achat
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise

    return {
        "success": True,
        "message": f"Avatar {item.name} acheté avec succès.",
        "item_id": item.item_id,
        "name": item.name,
        "coins": economy["coins"],
    }


class CoinMovement(BaseModel):
    # On reçoit une variation (+20, -10), jamais un solde
    amount: StrictInt = Field(ge=-100000, le=100000)
    reason: Literal["bet", "casino_win", "game_reward"]


_MOVEMENT_LABELS = {
    "bet": "Mise au casino",
    "casino_win": "Gain au casino",
    "game_reward": "Récompense de jeu",
}


def _lock_economy(db: Session, user_id: int) -> UserGameProgress:
    """
    description : récupère la sauvegarde économique et la verrouille (créée si absente)
    entrée : db (session SQL), user_id (id du joueur)
    sortie : la ligne UserGameProgress "economy"
    """
    row = (
        db.query(UserGameProgress)
        .filter(
            UserGameProgress.user_id == user_id,
            UserGameProgress.game_key == "economy",
        )
        .with_for_update()  # les autres requêtes attendent leur tour
        .first()
    )
    if row is None:
        # Nouveau joueur : mêmes valeurs de départ que le front
        row = UserGameProgress(
            user_id=user_id,
            game_key="economy",
            data_json=json.dumps({"coins": 0, "freeSpins": 10, "paidSpins": 0}),
        )
        db.add(row)
        db.flush()
    return row


@router.post(
    "/economy/movements",
    responses={400: {"description": "Montant nul ou Coins insuffisants."}},
)
def add_coin_movement(
    movement: CoinMovement,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    """
    description : applique un gain ou une dépense et l'inscrit dans l'historique
    entrée : movement (montant et raison), db, current_user
    sortie : le nouveau solde {"coins": ...}
    """
    if movement.amount == 0:
        raise HTTPException(status_code=400, detail="Montant nul.")

    row = _lock_economy(db, current_user.user_id)
    economy = _safe_parse_json(row.data_json)
    new_coins = int(economy.get("coins", 0)) + movement.amount

    # Pas de solde négatif
    if new_coins < 0:
        db.rollback()
        raise HTTPException(status_code=400, detail="Pas assez de Coins.")

    economy["coins"] = new_coins
    row.data_json = json.dumps(economy, ensure_ascii=False)
    db.add(
        CoinTransaction(
            user_id=current_user.user_id,
            amount=movement.amount,
            source="game_reward",
            description=_MOVEMENT_LABELS[movement.reason],
        )
    )
    db.commit()  # solde + historique validés ensemble
    return {"coins": new_coins}


def _save_economy_without_coins(db: Session, user_id: int, data: dict) -> GameProgressResponse:
    """
    description : sauvegarde le casino sans toucher au solde ni redonner de tours gratuits
    entrée : db, user_id, data (sauvegarde envoyée par le front)
    sortie : la sauvegarde réellement enregistrée
    """
    row = _lock_economy(db, user_id)
    current = _safe_parse_json(row.data_json)
    current_free = int(current.get("freeSpins", 10))
    received_free = data.get("freeSpins", current_free)
    if not isinstance(received_free, int):
        received_free = current_free

    saved = {
        **data,
        "coins": current.get("coins", 0),  # le solde du serveur gagne toujours
        "freeSpins": max(0, min(current_free, received_free)),  # ne peut que baisser
    }
    row.data_json = json.dumps(saved, ensure_ascii=False)
    db.commit()
    db.refresh(row)
    return GameProgressResponse(game_key="economy", data=saved, updated_at=row.updated_at)


@router.get("/progress", response_model=AllGameProgressResponse)
def get_all_game_progress(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    """Renvoie l'ensemble des sauvegardes de progression liées au compte connecté."""
    rows = (
        db.query(UserGameProgress)
        .filter(UserGameProgress.user_id == current_user.user_id)
        .all()
    )
    progress_map = {row.game_key: _safe_parse_json(row.data_json) for row in rows}
    return AllGameProgressResponse(progress=progress_map)


@router.get("/progress/{game_key}", response_model=GameProgressResponse)
def get_game_progress(
    game_key: str,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    """Renvoie la sauvegarde de progression d'un jeu pour le compte connecté."""
    clean_key = _validate_game_key(game_key)
    row = (
        db.query(UserGameProgress)
        .filter(
            UserGameProgress.user_id == current_user.user_id,
            UserGameProgress.game_key == clean_key,
        )
        .first()
    )
    if not row:
        return GameProgressResponse(game_key=clean_key, data={}, updated_at=None)
    return GameProgressResponse(
        game_key=clean_key,
        data=_safe_parse_json(row.data_json),
        updated_at=row.updated_at,
    )


@router.put("/progress/{game_key}", response_model=GameProgressResponse)
def save_game_progress(
    game_key: str,
    payload: GameProgressUpdate,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    """Enregistre ou met à jour la progression d'un jeu pour le compte connecté."""
    clean_key = _validate_game_key(game_key)
    serialized = json.dumps(payload.data, ensure_ascii=False)
    if len(serialized.encode("utf-8")) > _MAX_PROGRESS_JSON_BYTES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Sauvegarde de progression trop volumineuse.",
        )

    if clean_key == "economy":
        return _save_economy_without_coins(db, current_user.user_id, payload.data)

    row = (
        db.query(UserGameProgress)
        .filter(
            UserGameProgress.user_id == current_user.user_id,
            UserGameProgress.game_key == clean_key,
        )
        .first()
    )
    if row is None:
        row = UserGameProgress(
            user_id=current_user.user_id,
            game_key=clean_key,
            data_json=serialized,
        )
        db.add(row)
    else:
        row.data_json = serialized

    db.commit()
    db.refresh(row)
    return GameProgressResponse(
        game_key=clean_key,
        data=payload.data,
        updated_at=row.updated_at,
    )


@router.delete(
    "/progress/{game_key}",
    responses={403: {"description": "Le solde ne peut pas être supprimé."}},
)
def delete_game_progress(
    game_key: str,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    """Supprime une sauvegarde de progression (ex: après victoire ou réinitialisation)."""
    clean_key = _validate_game_key(game_key)
    if clean_key == "economy":
        raise HTTPException(status_code=403, detail="Le solde ne peut pas être supprimé.")
    deleted_count = (
        db.query(UserGameProgress)
        .filter(
            UserGameProgress.user_id == current_user.user_id,
            UserGameProgress.game_key == clean_key,
        )
        .delete()
    )
    db.commit()
    return {"deleted": deleted_count > 0, "game_key": clean_key}
