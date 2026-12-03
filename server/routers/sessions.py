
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
from schemas.sessions import CreateSessionRequest, JoinSessionRequest
from security import get_current_user


router = APIRouter(prefix="/api/sessions", tags=["Multiplayer Sessions"])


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
    """Crée un salon multijoueur."""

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

    min_players = max(2, int(game.min_players))
    max_allowed = min(4, int(game.max_players))

    max_players = (
        req.max_players
        if req.max_players is not None
        else max_allowed
    )

    if max_players < min_players or max_players > max_allowed:
        raise HTTPException(
            status_code=400,
            detail="Nombre de joueurs incompatible avec ce jeu."
        )

    code = _generate_invite_code(db)

    session = SessionGame(
        host_id=current_user.user_id,
        status="waiting",
        current_game_id=game.game_id,
        invite_code=code,
        max_players=max_players,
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


@router.post("/join")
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

    return _session_response(db, session)


@router.get("/{session_id}")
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
        raise HTTPException(status_code=404, detail="Salon introuvable.")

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


@router.post("/{session_id}/leave")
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
        raise HTTPException(status_code=404, detail="Salon introuvable.")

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

    # Transfert de l'hôte au joueur présent depuis le plus de temps dans le salon
    if session.host_id == current_user.user_id:
        member.role = "player"

        if remaining_members:
            new_host = remaining_members[0]
            new_host.role = "host"
            session.host_id = new_host.user_id

    # Fermeture automatique si le salon est vide
    if not remaining_members:
        session.status = "finished"
        session.ended_at = now

    db.commit()

    return {
        "success": True,
        "session_id": session.session_id,
        "status": session.status,
        "new_host_id": session.host_id,
        "players": _get_players(db, session_id),
    }
