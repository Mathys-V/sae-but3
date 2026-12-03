import asyncio

import socketio

from database import SessionLocal
from models.sessions import SessionGame, SessionUser
from models.user import User
from security import decode_access_token


def _get_room_snapshot(session_id: int, user_id: int):
    """Vérifie l'appartenance au salon et récupère ses participants."""

    db = SessionLocal()

    try:
        session = (
            db.query(SessionGame)
            .filter(SessionGame.session_id == session_id)
            .first()
        )

        if not session or session.status == "finished":
            return None

        membership = (
            db.query(SessionUser)
            .filter(
                SessionUser.session_id == session_id,
                SessionUser.user_id == user_id,
                SessionUser.left_at.is_(None),
            )
            .first()
        )

        if not membership:
            return None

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

        players = [
            {
                "user_id": user.user_id,
                "pseudo": user.pseudo,
                "role": member.role,
                "ready_flag": member.ready_flag,
                "connected_flag": member.connected_flag,
                "joined_at": (
                    member.joined_at.isoformat()
                    if member.joined_at else None
                ),
            }
            for member, user in rows
        ]

        return {
            "session_id": session.session_id,
            "host_id": session.host_id,
            "status": session.status,
            "game_id": session.current_game_id,
            "max_players": session.max_players,
            "players": players,
        }

    finally:
        db.close()


def register_socket_handlers(sio: socketio.AsyncServer) -> None:

    @sio.event
    async def connect(sid, environ, auth=None):
        """Authentifie le joueur lors de sa connexion."""

        token = auth.get("token") if isinstance(auth, dict) else None

        if not isinstance(token, str) or not token:
            print("[Socket.IO] Connexion refusée : token manquant.")
            return False

        payload = decode_access_token(token)

        if not payload:
            print("[Socket.IO] Connexion refusée : token invalide.")
            return False

        try:
            user_id = int(payload.get("sub"))
        except (ValueError, TypeError):
            return False

        db = SessionLocal()

        try:
            user = (
                db.query(User)
                .filter(User.user_id == user_id)
                .first()
            )

            if not user or user.banned_flag:
                return False

            identity = {
                "user_id": user.user_id,
                "pseudo": user.pseudo,
                "role": user.role,
                "rooms": [],
            }

        finally:
            db.close()

        await sio.save_session(sid, identity)

        print(
            f"[Socket.IO] Joueur authentifié : "
            f"{identity['pseudo']} (ID : {identity['user_id']})"
        )

        await sio.emit(
            "server_message",
            {"data": "Connexion authentifiée au serveur Evil MesCours."},
            to=sid,
        )

        return True

    @sio.event
    async def join_room(sid, data):
        """Autorise uniquement un membre du salon à rejoindre sa room."""

        try:
            session_id = int(data.get("session_id"))
        except (AttributeError, TypeError, ValueError):
            return {"success": False, "error": "Identifiant de salon invalide."}

        if session_id <= 0:
            return {"success": False, "error": "Identifiant de salon invalide."}

        try:
            identity = await sio.get_session(sid)
        except KeyError:
            return {"success": False, "error": "Connexion non authentifiée."}

        snapshot = await asyncio.to_thread(
            _get_room_snapshot,
            session_id,
            identity["user_id"],
        )

        if not snapshot:
            return {
                "success": False,
                "error": "Tu n'es pas autorisé à rejoindre ce salon.",
            }

        room_name = f"session:{session_id}"
        rooms = list(identity.get("rooms", []))
        already_joined = session_id in rooms

        await sio.enter_room(sid, room_name)

        if not already_joined:
            rooms.append(session_id)

            await sio.save_session(
                sid,
                {**identity, "rooms": rooms},
            )

            player = next(
                (
                    p for p in snapshot["players"]
                    if p["user_id"] == identity["user_id"]
                ),
                None,
            )

            await sio.emit(
                "player_joined",
                player,
                room=room_name,
                skip_sid=sid,
            )

        await sio.emit(
            "room_state",
            snapshot,
            to=sid,
        )

        print(
            f"[Socket.IO] {identity['pseudo']} a rejoint "
            f"la room {room_name}"
        )

        return {
            "success": True,
            "session": snapshot,
        }

    @sio.event
    async def leave_room(sid, data):
        """Quitte une room Socket.IO."""

        try:
            session_id = int(data.get("session_id"))
            identity = await sio.get_session(sid)
        except (AttributeError, TypeError, ValueError, KeyError):
            return {"success": False, "error": "Demande invalide."}

        room_name = f"session:{session_id}"
        rooms = list(identity.get("rooms", []))

        if session_id not in rooms:
            return {"success": True, "already_left": True}

        await sio.leave_room(sid, room_name)

        rooms.remove(session_id)

        await sio.save_session(
            sid,
            {**identity, "rooms": rooms},
        )

        await sio.emit(
            "player_left",
            {
                "user_id": identity["user_id"],
                "pseudo": identity["pseudo"],
            },
            room=room_name,
        )

        print(
            f"[Socket.IO] {identity['pseudo']} a quitté "
            f"la room {room_name}"
        )

        return {"success": True}

    @sio.event
    async def disconnect(sid, *args):
        """Signale une déconnexion."""

        try:
            identity = await sio.get_session(sid)
        except KeyError:
            identity = {}

        print(
            f"[Socket.IO] Déconnexion : "
            f"{identity.get('pseudo', 'joueur inconnu')}"
        )