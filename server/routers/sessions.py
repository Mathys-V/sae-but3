
import secrets
import string
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from database import get_db
from models.games import Game
from models.sessions import SessionGame, SessionUser
from models.user import User
from schemas.sessions import CreateSessionRequest, JoinSessionRequest, SelectSessionGameRequest
from security import get_current_user
from socket_handlers import notify_session_from_rest

router = APIRouter(prefix="/api/sessions", tags=["Multiplayer Sessions"])
SESSION_NOT_FOUND = "Salon introuvable."


def _get_players(db: Session, session_id: int):
    rows = (
        db.query(SessionUser, User)
        .join(User, User.user_id == SessionUser.user_id)
        .filter(
            SessionUser.session_id == session_id,
            SessionUser.left_at.is_(None),
        )
        .order_by(SessionUser.joined_at.asc())
        .all()
    )

    return [
        {
            "user_id": user.user_id,
            "pseudo": user.pseudo,
            "role": member.role,
            "ready_flag": member.ready_flag,
            "connected_flag": member.connected_flag,
            "joined_at": member.joined_at,
        }
        for member, user in rows
    ]


def _session_response(db: Session, session: SessionGame):
    return {
        "session_id": session.session_id,
        "host_id": session.host_id,
        "status": session.status,
        "game_id": session.current_game_id,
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
    notify_session_from_rest(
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

    return [
        {
            "game_id": game.game_id,
            "name": game.name,
            "description": game.description,
            "min_players": game.min_players,
            "max_players": game.max_players,
        }
        for game in games
    ]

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

    notify_session_from_rest(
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
    notify_session_from_rest(
        session.session_id,
        _socket_snapshot(response_payload),
        [f"{current_user.pseudo} a choisi le jeu : {game.name}."],
    )
    return response_payload
