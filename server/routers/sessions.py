
import re
import secrets
import string
from datetime import datetime, timezone

from fastapi import APIRouter, Body, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from database import get_db
from models.games import Game
from models.sessions import SessionGame, SessionUser
from models.user import User, UserProfile
from schemas.sessions import (
    CreateSessionRequest,
    JoinSessionRequest,
    SelectSessionGameRequest,
    StartSessionRequest,
)
from security import get_current_user

router = APIRouter(prefix="/api/sessions", tags=["Multiplayer Sessions"])
SESSION_NOT_FOUND = "Salon introuvable."

_GAME_ROUTE_RULES: list[tuple[tuple[str, ...], str, str]] = [
    (("oeil", "ihm", "clash", "critique", "duel"), "ihm-clash", "/evil/jeux/ihm-clash"),
    (("odyss", "plong"), "plongee", "/evil/jeux/plongee"),
    (("boss", "doyen", "soutenance"), "boss-final", "/evil/jeux/boss-final"),
    (("blackjack", "vingt-et-un"), "blackjack", "/blackjack"),
    (("casino", "manchot"), "casino", "/casino"),
    (("tuto",), "tutoriel", "/evil/jeux/tutoriel"),
]


def resolve_game_slug(game: Game | None) -> tuple[str | None, str | None]:
    """Déduit le slug et la route frontend d'un jeu enregistré en base."""
    if not game:
        return None, None
    lowered = (game.name or "").lower()
    for keywords, slug, route in _GAME_ROUTE_RULES:
        if any(word in lowered for word in keywords):
            return slug, route
    return str(game.game_id), "/evil/jeux"


_VALID_AVATAR_RE = re.compile(r"^Icon([1-9]|[1-3]\d|4[0-8])$")


def normalize_avatar_id(raw_avatar: str | None, user_role: str | None = None) -> str:
    """Garantit un identifiant d'avatar Icon1..Icon48 valide (fallback admin -> Icon48)."""
    default_icon = "Icon48" if user_role == "admin" else "Icon1"
    if not isinstance(raw_avatar, str):
        return default_icon
    base_name = raw_avatar.strip().rsplit("/", 1)[-1]
    if base_name.lower().endswith(".png"):
        base_name = base_name[:-4]
    return base_name if _VALID_AVATAR_RE.match(base_name) else default_icon


def _get_players(db: Session, session_id: int):
    rows = (
        db.query(SessionUser, User, UserProfile)
        .join(User, User.user_id == SessionUser.user_id)
        .outerjoin(UserProfile, UserProfile.user_id == User.user_id)
        .filter(
            SessionUser.session_id == session_id,
            SessionUser.left_at.is_(None),
        )
        .order_by(SessionUser.joined_at.asc())
        .all()
    )

    return [
        {
            "id": str(user.user_id),
            "user_id": user.user_id,
            "pseudo": user.pseudo,
            "avatar": normalize_avatar_id(
                profile.avatar_url if profile else None,
                user.role,
            ),
            "role": member.role,
            "ready_flag": member.ready_flag,
            "connected_flag": member.connected_flag,
            "joined_at": member.joined_at,
        }
        for member, user, profile in rows
    ]


def _session_response(db: Session, session: SessionGame):
    game = None
    if session.current_game_id:
        game = (
            db.query(Game)
            .filter(Game.game_id == session.current_game_id)
            .first()
        )
    game_slug, game_route = resolve_game_slug(game)
    settings_data = session.settings if isinstance(session.settings, dict) else {}

    return {
        "session_id": session.session_id,
        "host_id": session.host_id,
        "status": session.status,
        "game_id": session.current_game_id,
        "game_name": game.name if game else None,
        "game_slug": game_slug,
        "game_route": game_route,
        "world_seed": settings_data.get("world_seed"),
        "invite_code": session.invite_code,
        "max_players": session.max_players,
        "players": _get_players(db, session.session_id),
    }


def _socket_snapshot(payload: dict) -> dict:
    return {
        **payload,
        "players": [
            {
                **player,
                "joined_at": (
                    player["joined_at"].isoformat()
                    if hasattr(player.get("joined_at"), "isoformat")
                    else player.get("joined_at")
                ),
            }
            for player in payload.get("players", [])
        ],
    }


def _notify_session_from_rest(
    session_id: int,
    snapshot: dict | None,
    system_messages: list[str] | None = None,
    *,
    session_finished: bool = False,
) -> None:
    """Import différé pour éviter toute dépendance circulaire avec socket_handlers."""
    from socket_handlers import notify_session_from_rest

    notify_session_from_rest(
        session_id,
        snapshot,
        system_messages,
        session_finished=session_finished,
    )


def _leave_other_active_sessions(
    db: Session,
    user_id: int,
    keep_session_id: int | None = None,
) -> list[int]:
    """Quitte automatiquement tout autre salon actif de l'utilisateur."""
    query = (
        db.query(SessionUser, SessionGame)
        .join(SessionGame, SessionGame.session_id == SessionUser.session_id)
        .filter(
            SessionUser.user_id == user_id,
            SessionUser.left_at.is_(None),
            SessionGame.status != "finished",
        )
    )
    if keep_session_id is not None:
        query = query.filter(SessionGame.session_id != keep_session_id)

    old_rows = query.all()
    if not old_rows:
        return []

    now = datetime.now(timezone.utc)
    modified_ids: list[int] = []
    for member, old_session in old_rows:
        member.left_at = now
        member.connected_flag = False
        member.ready_flag = False
        db.flush()

        remaining = (
            db.query(SessionUser)
            .filter(
                SessionUser.session_id == old_session.session_id,
                SessionUser.left_at.is_(None),
            )
            .order_by(SessionUser.joined_at.asc(), SessionUser.session_user_id.asc())
            .all()
        )
        if not remaining:
            old_session.status = "finished"
            old_session.ended_at = now
        elif old_session.host_id == user_id:
            member.role = "player"
            remaining[0].role = "host"
            old_session.host_id = remaining[0].user_id
        modified_ids.append(old_session.session_id)

    return modified_ids


def _generate_invite_code(db: Session) -> str:
    alphabet = string.ascii_uppercase + string.digits

    for _ in range(20):
        code = "".join(secrets.choice(alphabet) for _ in range(8))

        existing = (
            db.query(SessionGame)
            .filter(SessionGame.invite_code == code)
            .first()
        )

        if not existing:
            return code

    raise HTTPException(
        status_code=500,
        detail="Impossible de générer un code de salon."
    )


@router.post("")
def create_session(
    req: CreateSessionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Crée un salon multijoueur sans jeu sélectionné."""

    _leave_other_active_sessions(db, current_user.user_id)
    code = _generate_invite_code(db)

    session = SessionGame(
        host_id=current_user.user_id,
        status="waiting",
        current_game_id=None,
        invite_code=code,
        max_players=req.max_players,
    )

    db.add(session)
    db.flush()

    host = SessionUser(
        session_id=session.session_id,
        user_id=current_user.user_id,
        role="host",
        ready_flag=False,
        connected_flag=False,
    )

    db.add(host)
    db.commit()
    db.refresh(session)

    return _session_response(db, session)


@router.post(
    "/join",
    responses={404: {"description": "Code de salon invalide."},
            409: {"description": "Salon complet ou n'acceptant plus de joueurs."},
            },
)
def join_session(
    req: JoinSessionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Rejoint un salon à partir de son code d'invitation."""

    code = req.invite_code.strip().upper()

    session = (
        db.query(SessionGame)
        .filter(func.upper(SessionGame.invite_code) == code)
        .first()
    )

    if not session:
        raise HTTPException(
            status_code=404,
            detail="Code de salon invalide."
        )

    member = (
        db.query(SessionUser)
        .filter(
            SessionUser.session_id == session.session_id,
            SessionUser.user_id == current_user.user_id,
        )
        .first()
    )

    # si le joueur est déjà membre de ce salon
    if member and member.left_at is None:
        if _leave_other_active_sessions(db, current_user.user_id, keep_session_id=session.session_id):
            db.commit()
        return _session_response(db, session)

    if session.status != "waiting":
        raise HTTPException(
            status_code=409,
            detail="Ce salon n'accepte plus de nouveaux joueurs."
        )

    active_count = (
        db.query(func.count(SessionUser.session_user_id))
        .filter(
            SessionUser.session_id == session.session_id,
            SessionUser.left_at.is_(None),
        )
        .scalar()
        or 0
    )

    if active_count >= session.max_players:
        raise HTTPException(
            status_code=409,
            detail="Ce salon est complet."
        )

    _leave_other_active_sessions(db, current_user.user_id, keep_session_id=session.session_id)
    now = datetime.now(timezone.utc)

    if member:
        # Réactivation d'une ancienne participation
        member.left_at = None
        member.joined_at = now
        member.ready_flag = False
        member.connected_flag = False
        member.role = (
            "host"
            if session.host_id == current_user.user_id
            else "player"
        )
    else:
        member = SessionUser(
            session_id=session.session_id,
            user_id=current_user.user_id,
            role=(
                "host"
                if session.host_id == current_user.user_id
                else "player"
            ),
            ready_flag=False,
            connected_flag=False,
        )
        db.add(member)

    db.commit()
    db.refresh(session)

    response_payload = _session_response(db, session)
    _notify_session_from_rest(
        session.session_id,
        _socket_snapshot(response_payload),
        [f"{current_user.pseudo} a rejoint le salon."],
    )
    return response_payload

@router.get("/games")
def get_multiplayer_games(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Liste les jeux actifs compatibles avec le multijoueur."""

    games = (
        db.query(Game)
        .filter(
            Game.active_flag.is_(True),
            Game.multiplayer_flag.is_(True),
        )
        .order_by(Game.name.asc())
        .all()
    )

    items = []
    for game in games:
        slug, route = resolve_game_slug(game)
        items.append({
            "game_id": game.game_id,
            "slug": slug,
            "route": route,
            "name": game.name,
            "description": game.description,
            "min_players": game.min_players,
            "max_players": game.max_players,
        })
    return items


@router.get("/current")
def get_current_session(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Retourne le salon multijoueur actif de l'utilisateur courant, s'il existe."""
    row = (
        db.query(SessionGame)
        .join(SessionUser, SessionUser.session_id == SessionGame.session_id)
        .filter(
            SessionUser.user_id == current_user.user_id,
            SessionUser.left_at.is_(None),
            SessionGame.status != "finished",
        )
        .order_by(SessionUser.joined_at.desc(), SessionUser.session_user_id.desc())
        .first()
    )
    if not row:
        return {"session": None}
    return {"session": _session_response(db, row)}


@router.get( "/{session_id}",
    responses={404: {"description": SESSION_NOT_FOUND}}
    )
def get_session(
    session_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Récupère les informations d'un salon."""

    session = (
        db.query(SessionGame)
        .filter(SessionGame.session_id == session_id)
        .first()
    )

    if not session:
        raise HTTPException(status_code=404, detail=SESSION_NOT_FOUND)

    member = (
        db.query(SessionUser)
        .filter(
            SessionUser.session_id == session_id,
            SessionUser.user_id == current_user.user_id,
            SessionUser.left_at.is_(None),
        )
        .first()
    )

    if not member:
        raise HTTPException(
            status_code=403,
            detail="Tu ne fais pas partie de ce salon."
        )

    return _session_response(db, session)


@router.post( "/{session_id}/leave",
    responses={404: {"description": SESSION_NOT_FOUND}}
    )
def leave_session(
    session_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Quitte un salon et transfère l'hôte si nécessaire."""

    session = (
        db.query(SessionGame)
        .filter(SessionGame.session_id == session_id)
        .first()
    )

    if not session:
        raise HTTPException(status_code=404, detail=SESSION_NOT_FOUND)

    member = (
        db.query(SessionUser)
        .filter(
            SessionUser.session_id == session_id,
            SessionUser.user_id == current_user.user_id,
            SessionUser.left_at.is_(None),
        )
        .first()
    )

    if not member:
        raise HTTPException(
            status_code=403,
            detail="Tu ne fais pas partie de ce salon."
        )

    now = datetime.now(timezone.utc)

    member.left_at = now
    member.connected_flag = False
    member.ready_flag = False

    db.flush()

    remaining_members = (
        db.query(SessionUser)
        .filter(
            SessionUser.session_id == session_id,
            SessionUser.left_at.is_(None),
        )
        .order_by(SessionUser.joined_at.asc())
        .all()
    )

    new_host_pseudo = None
    # Transfert de l'hôte au joueur présent depuis le plus de temps dans le salon
    if session.host_id == current_user.user_id:
        member.role = "player"

        if remaining_members:
            new_host = remaining_members[0]
            new_host.role = "host"
            session.host_id = new_host.user_id
            new_host_user = db.query(User).filter(User.user_id == new_host.user_id).first()
            new_host_pseudo = new_host_user.pseudo if new_host_user else None

    # Fermeture automatique si le salon est vide
    if not remaining_members:
        session.status = "finished"
        session.ended_at = now

    db.commit()

    response_payload = _session_response(db, session)
    system_messages = [f"{current_user.pseudo} a quitté le salon."]
    if new_host_pseudo:
        system_messages.append(f"{new_host_pseudo} est maintenant l'hôte du salon.")

    _notify_session_from_rest(
        session.session_id,
        _socket_snapshot(response_payload) if session.status != "finished" else None,
        system_messages,
        session_finished=(session.status == "finished"),
    )

    return {
        "success": True,
        "session_id": session.session_id,
        "status": session.status,
        "new_host_id": session.host_id,
        "players": response_payload["players"],
    }


@router.patch("/{session_id}/game",
    responses={404: {"description": "Salon ou jeu introuvable."},
                409: {"description": "Salon déjà démarré ou capacité incompatible."},
                },
    )
def select_session_game(
    session_id: int,
    req: SelectSessionGameRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Permet à l'hôte de sélectionner le jeu du salon."""

    session = (
        db.query(SessionGame)
        .filter(SessionGame.session_id == session_id)
        .first()
    )

    if not session:
        raise HTTPException(status_code=404, detail=SESSION_NOT_FOUND)

    if session.host_id != current_user.user_id:
        raise HTTPException(
            status_code=403,
            detail="Seul l'hôte peut choisir le jeu."
        )

    if session.status != "waiting":
        raise HTTPException(
            status_code=409,
            detail="Le jeu ne peut plus être modifié."
        )

    game = (
        db.query(Game)
        .filter(Game.game_id == req.game_id)
        .first()
    )

    if not game or not game.active_flag:
        raise HTTPException(
            status_code=404,
            detail="Jeu introuvable ou désactivé."
        )

    if not game.multiplayer_flag:
        raise HTTPException(
            status_code=400,
            detail="Ce jeu ne permet pas le multijoueur."
        )

    active_count = (
        db.query(func.count(SessionUser.session_user_id))
        .filter(
            SessionUser.session_id == session_id,
            SessionUser.left_at.is_(None),
        )
        .scalar()
        or 0
    )

    # Adapter la capacité du salon aux limites du jeu
    new_max_players = min(session.max_players, game.max_players)

    if new_max_players < game.min_players:
        raise HTTPException(
            status_code=400,
            detail="Ce salon ne peut pas accueillir le nombre minimum de joueurs."
        )

    if active_count > new_max_players:
        raise HTTPException(
            status_code=409,
            detail="Il y a trop de joueurs pour ce jeu."
        )

    session.current_game_id = game.game_id
    session.max_players = new_max_players

    db.commit()
    db.refresh(session)

    response_payload = _session_response(db, session)
    _notify_session_from_rest(
        session.session_id,
        _socket_snapshot(response_payload),
        [f"{current_user.pseudo} a choisi le jeu : {game.name}."],
    )
    return response_payload


def _count_active_members(db: Session, session_id: int) -> int:
    return (
        db.query(func.count(SessionUser.session_user_id))
        .filter(
            SessionUser.session_id == session_id,
            SessionUser.left_at.is_(None),
        )
        .scalar()
        or 0
    )


def start_session_in_db(
    db: Session,
    session_id: int,
    user_id: int,
    demo_solo: bool = False,
) -> dict:
    """Valide et passe un salon en statut 'in_progress' avec un world_seed."""
    session = (
        db.query(SessionGame)
        .filter(SessionGame.session_id == session_id)
        .first()
    )
    if not session:
        raise HTTPException(status_code=404, detail=SESSION_NOT_FOUND)
    if session.host_id != user_id:
        raise HTTPException(
            status_code=403,
            detail="Seul l'hôte peut lancer la partie.",
        )
    if session.status == "finished":
        raise HTTPException(status_code=409, detail="Ce salon est terminé.")
    if not session.current_game_id:
        raise HTTPException(
            status_code=400,
            detail="Sélectionne d'abord un jeu dans les paramètres.",
        )

    game = (
        db.query(Game)
        .filter(Game.game_id == session.current_game_id)
        .first()
    )
    if not game or not game.active_flag or not game.multiplayer_flag:
        raise HTTPException(
            status_code=400,
            detail="Jeu sélectionné indisponible pour le multijoueur.",
        )

    active_count = _count_active_members(db, session_id)
    min_required = 1 if demo_solo else max(2, game.min_players)
    if active_count < min_required:
        raise HTTPException(
            status_code=409,
            detail=f"Il faut au moins {min_required} joueurs dans le salon pour lancer.",
        )
    if active_count > session.max_players:
        raise HTTPException(
            status_code=409,
            detail="Le salon dépasse la capacité maximale.",
        )

    existing_settings = dict(session.settings) if isinstance(session.settings, dict) else {}
    world_seed = secrets.randbelow(2**31 - 1) + 1
    existing_settings["world_seed"] = world_seed
    session.settings = existing_settings
    session.status = "in_progress"
    session.ended_at = None

    db.commit()
    db.refresh(session)
    return _session_response(db, session)


def reset_session_in_db(db: Session, session_id: int, user_id: int) -> dict:
    """Repasse un salon actif en statut 'waiting' et réinitialise ready_flag."""
    session = (
        db.query(SessionGame)
        .filter(SessionGame.session_id == session_id)
        .first()
    )
    if not session:
        raise HTTPException(status_code=404, detail=SESSION_NOT_FOUND)
    if session.host_id != user_id:
        raise HTTPException(
            status_code=403,
            detail="Seul l'hôte peut réinitialiser le salon.",
        )
    if session.status == "finished":
        raise HTTPException(status_code=409, detail="Ce salon est déjà fermé.")

    session.status = "waiting"
    session.ended_at = None
    settings_copy = dict(session.settings) if isinstance(session.settings, dict) else {}
    settings_copy.pop("world_seed", None)
    session.settings = settings_copy or None

    (
        db.query(SessionUser)
        .filter(
            SessionUser.session_id == session_id,
            SessionUser.left_at.is_(None),
        )
        .update({"ready_flag": False}, synchronize_session=False)
    )

    db.commit()
    db.refresh(session)
    return _session_response(db, session)


@router.post(
    "/{session_id}/start",
    responses={
        400: {"description": "Aucun jeu sélectionné ou capacité insuffisante."},
        403: {"description": "Seul l'hôte peut démarrer la partie."},
        404: {"description": SESSION_NOT_FOUND},
        409: {"description": "Salon déjà démarré ou nombre de joueurs insuffisant."},
    },
)
def start_session(
    session_id: int,
    req: StartSessionRequest | None = Body(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Démarre la partie multijoueur d'un salon."""
    demo_solo = bool(req.demo_solo) if req else False
    return start_session_in_db(db, session_id, current_user.user_id, demo_solo=demo_solo)


@router.post(
    "/{session_id}/reset",
    responses={
        403: {"description": "Seul l'hôte peut réinitialiser le salon."},
        404: {"description": SESSION_NOT_FOUND},
        409: {"description": "Ce salon est terminé."},
    },
)
def reset_session(
    session_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Ramène le salon en attente après une partie."""
    return reset_session_in_db(db, session_id, current_user.user_id)
