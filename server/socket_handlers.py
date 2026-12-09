import asyncio
import time
import uuid
from collections import defaultdict, deque
from datetime import datetime, timezone

import anyio
import socketio

from database import SessionLocal
from models.sessions import SessionGame, SessionUser
from models.user import User
from security import decode_access_token

MAX_CHAT_HISTORY = 50
MAX_CHAT_MESSAGE_LENGTH = 400
CHAT_RATE_LIMIT_WINDOW_SEC = 5.0
CHAT_RATE_LIMIT_MAX_MESSAGES = 5

_sio_server: socketio.AsyncServer | None = None
_room_user_sids: dict[int, dict[int, set[str]]] = defaultdict(lambda: defaultdict(set))
_room_chat_history: dict[int, deque[dict]] = defaultdict(lambda: deque(maxlen=MAX_CHAT_HISTORY))
_chat_rate_windows: dict[tuple[int, int], deque[float]] = defaultdict(deque)


def reset_socket_runtime_state() -> None:
    """Réinitialise les structures mémoire Socket.IO (utile pour les tests)."""
    _room_user_sids.clear()
    _room_chat_history.clear()
    _chat_rate_windows.clear()


def _room_name(session_id: int) -> str:
    return f"session:{session_id}"


def get_room_chat_history(session_id: int) -> list[dict]:
    """Retourne la liste des derniers messages du salon."""
    return list(_room_chat_history.get(session_id, ()))


def clear_room_chat_state(session_id: int) -> None:
    """Purge l'historique et le rate limit d'un salon terminé."""
    _room_chat_history.pop(session_id, None)
    _room_user_sids.pop(session_id, None)
    for key in [k for k in _chat_rate_windows if k[0] == session_id]:
        _chat_rate_windows.pop(key, None)


def _check_chat_rate_limit(session_id: int, user_id: int, now: float | None = None) -> bool:
    """Retourne True si le message est autorisé, False en cas de spam."""
    current = time.monotonic() if now is None else now
    window = _chat_rate_windows[(session_id, user_id)]
    while window and (current - window[0]) > CHAT_RATE_LIMIT_WINDOW_SEC:
        window.popleft()
    if len(window) >= CHAT_RATE_LIMIT_MAX_MESSAGES:
        return False
    window.append(current)
    return True


def _build_system_message(session_id: int, text: str) -> dict:
    return {
        "id": str(uuid.uuid4()),
        "session_id": session_id,
        "user_id": None,
        "author": "Système",
        "role": "system",
        "type": "system",
        "text": text,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }


def _append_system_message(session_id: int, text: str) -> dict:
    message = _build_system_message(session_id, text)
    _room_chat_history[session_id].append(message)
    return message


def _serialize_players(rows) -> list[dict]:
    return [
        {
            "user_id": user.user_id,
            "pseudo": user.pseudo,
            "role": member.role,
            "ready_flag": member.ready_flag,
            "connected_flag": member.connected_flag,
            "joined_at": member.joined_at.isoformat() if member.joined_at else None,
        }
        for member, user in rows
    ]


def _query_room_snapshot(db, session_id: int) -> dict | None:
    session = (
        db.query(SessionGame)
        .filter(SessionGame.session_id == session_id)
        .first()
    )
    if not session or session.status == "finished":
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

    return {
        "session_id": session.session_id,
        "host_id": session.host_id,
        "status": session.status,
        "game_id": session.current_game_id,
        "invite_code": session.invite_code,
        "max_players": session.max_players,
        "players": _serialize_players(rows),
    }


def _get_room_snapshot(session_id: int, user_id: int, mark_connected: bool = False):
    """Vérifie l'appartenance au salon et récupère ses participants."""
    db = SessionLocal()
    try:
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

        if mark_connected and not membership.connected_flag:
            membership.connected_flag = True
            db.commit()

        return _query_room_snapshot(db, session_id)
    finally:
        db.close()


def _get_member_chat_context(session_id: int, user_id: int) -> dict | None:
    """Vérifie que le joueur peut parler dans le salon et renvoie son pseudo/rôle."""
    db = SessionLocal()
    try:
        session = (
            db.query(SessionGame)
            .filter(SessionGame.session_id == session_id)
            .first()
        )
        if not session or session.status == "finished":
            return None

        row = (
            db.query(SessionUser, User)
            .join(User, User.user_id == SessionUser.user_id)
            .filter(
                SessionUser.session_id == session_id,
                SessionUser.user_id == user_id,
                SessionUser.left_at.is_(None),
            )
            .first()
        )
        if not row:
            return None

        member, user = row
        return {
            "user_id": user.user_id,
            "pseudo": user.pseudo,
            "role": member.role,
        }
    finally:
        db.close()


def _mark_user_disconnected(session_id: int, user_id: int) -> dict | None:
    """Passe connected_flag à False si le joueur est encore dans le salon et renvoie le snapshot."""
    db = SessionLocal()
    try:
        membership = (
            db.query(SessionUser)
            .filter(
                SessionUser.session_id == session_id,
                SessionUser.user_id == user_id,
                SessionUser.left_at.is_(None),
            )
            .first()
        )
        if membership and membership.connected_flag:
            membership.connected_flag = False
            db.commit()

        return _query_room_snapshot(db, session_id)
    finally:
        db.close()


async def _broadcast_session_state(session_id: int, snapshot: dict | None, system_text: str | None = None) -> None:
    if _sio_server is None:
        return
    room = _room_name(session_id)
    if system_text:
        sys_msg = _append_system_message(session_id, system_text)
        await _sio_server.emit("chat_message", sys_msg, room=room)
    if snapshot is not None:
        await _sio_server.emit("room_state", snapshot, room=room)


def notify_session_from_rest(
    session_id: int,
    snapshot: dict | None,
    system_messages: list[str] | None = None,
    *,
    session_finished: bool = False,
) -> None:
    """Relaye une mise à jour REST (join/leave/game) aux clients connectés via Socket.IO."""
    if _sio_server is None:
        return

    async def _dispatch():
        room = _room_name(session_id)
        for text in system_messages or []:
            sys_msg = _append_system_message(session_id, text)
            await _sio_server.emit("chat_message", sys_msg, room=room)
        if snapshot is not None:
            await _sio_server.emit("room_state", snapshot, room=room)
        if session_finished:
            clear_room_chat_state(session_id)

    try:
        anyio.from_thread.run(_dispatch)
    except RuntimeError:
        # Appel direct hors contexte serveur ASGI (ex: tests unitaires synchrones)
        pass


def _parse_session_id(data) -> int | None:
    if not isinstance(data, dict):
        return None
    try:
        session_id = int(data.get("session_id"))
    except (TypeError, ValueError):
        return None
    return session_id if session_id > 0 else None


async def _detach_sid_from_room(
    sio: socketio.AsyncServer,
    sid: str,
    session_id: int,
    identity: dict,
    *,
    leave_sio_room: bool,
) -> bool:
    """Retire un sid d'une room et notifie les autres joueurs si c'était son dernier onglet."""
    room = _room_name(session_id)
    if leave_sio_room:
        await sio.leave_room(sid, room)

    user_id = identity["user_id"]
    user_sids = _room_user_sids[session_id].get(user_id)
    if user_sids is not None:
        user_sids.discard(sid)
        if not user_sids:
            _room_user_sids[session_id].pop(user_id, None)
    if not _room_user_sids[session_id]:
        _room_user_sids.pop(session_id, None)

    still_connected_elsewhere = bool(_room_user_sids.get(session_id, {}).get(user_id))
    if still_connected_elsewhere:
        return False

    snapshot = await asyncio.to_thread(_mark_user_disconnected, session_id, user_id)
    await sio.emit(
        "player_left",
        {"user_id": user_id, "pseudo": identity["pseudo"]},
        room=room,
    )
    if snapshot is not None:
        await sio.emit("room_state", snapshot, room=room)
    return True


def register_socket_handlers(sio: socketio.AsyncServer) -> None:
    global _sio_server
    _sio_server = sio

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
            user = db.query(User).filter(User.user_id == user_id).first()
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
        print(f"[Socket.IO] Joueur authentifié : {identity['pseudo']} (ID : {identity['user_id']})")

        await sio.emit(
            "server_message",
            {"data": "Connexion authentifiée au serveur Evil MesCours."},
            to=sid,
        )
        return True

    @sio.event
    async def join_room(sid, data):
        """Autorise uniquement un membre du salon à rejoindre sa room."""
        session_id = _parse_session_id(data)
        if session_id is None:
            return {"success": False, "error": "Identifiant de salon invalide."}

        try:
            identity = await sio.get_session(sid)
        except KeyError:
            return {"success": False, "error": "Connexion non authentifiée."}

        snapshot = await asyncio.to_thread(
            _get_room_snapshot,
            session_id,
            identity["user_id"],
            True,
        )
        if not snapshot:
            return {
                "success": False,
                "error": "Tu n'es pas autorisé à rejoindre ce salon.",
            }

        room_name = _room_name(session_id)
        rooms = list(identity.get("rooms", []))
        already_joined_this_sid = session_id in rooms
        was_active_in_room = bool(_room_user_sids[session_id].get(identity["user_id"]))

        await sio.enter_room(sid, room_name)
        _room_user_sids[session_id][identity["user_id"]].add(sid)

        if not already_joined_this_sid:
            rooms.append(session_id)
            await sio.save_session(sid, {**identity, "rooms": rooms})

        if not was_active_in_room:
            player = next(
                (p for p in snapshot["players"] if p["user_id"] == identity["user_id"]),
                None,
            )
            await sio.emit("player_joined", player, room=room_name, skip_sid=sid)
            await sio.emit("room_state", snapshot, room=room_name, skip_sid=sid)

        history = get_room_chat_history(session_id)
        await sio.emit("room_state", snapshot, to=sid)
        await sio.emit("chat_history", {"session_id": session_id, "messages": history}, to=sid)

        print(f"[Socket.IO] {identity['pseudo']} a rejoint la room {room_name}")
        return {
            "success": True,
            "session": snapshot,
            "chat_history": history,
        }

    @sio.event
    async def send_chat_message(sid, data):
        """Valide et diffuse un message de chat dans la room du salon."""
        session_id = _parse_session_id(data)
        if session_id is None:
            return {"success": False, "error": "Identifiant de salon invalide."}

        try:
            identity = await sio.get_session(sid)
        except KeyError:
            return {"success": False, "error": "Connexion non authentifiée."}

        if session_id not in identity.get("rooms", []):
            return {"success": False, "error": "Rejoins le salon avant d'envoyer un message."}

        raw_text = data.get("text") if isinstance(data, dict) else None
        if not isinstance(raw_text, str):
            return {"success": False, "error": "Format de message invalide."}

        cleaned_text = raw_text.strip()
        if not cleaned_text:
            return {"success": False, "error": "Le message ne peut pas être vide."}

        if len(cleaned_text) > MAX_CHAT_MESSAGE_LENGTH:
            return {
                "success": False,
                "error": f"Le message dépasse la limite de {MAX_CHAT_MESSAGE_LENGTH} caractères.",
            }

        member_ctx = await asyncio.to_thread(
            _get_member_chat_context,
            session_id,
            identity["user_id"],
        )
        if not member_ctx:
            return {
                "success": False,
                "error": "Tu ne peux plus envoyer de message dans ce salon.",
            }

        if not _check_chat_rate_limit(session_id, identity["user_id"]):
            return {
                "success": False,
                "error": "Tu envoies des messages trop rapidement. Patiente quelques secondes.",
            }

        message = {
            "id": str(uuid.uuid4()),
            "session_id": session_id,
            "user_id": member_ctx["user_id"],
            "author": member_ctx["pseudo"],
            "role": member_ctx["role"],
            "type": "user",
            "text": cleaned_text,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        _room_chat_history[session_id].append(message)

        await sio.emit("chat_message", message, room=_room_name(session_id))
        return {"success": True, "message": message}

    @sio.event
    async def leave_room(sid, data):
        """Quitte une room Socket.IO."""
        session_id = _parse_session_id(data)
        if session_id is None:
            return {"success": False, "error": "Demande invalide."}

        try:
            identity = await sio.get_session(sid)
        except KeyError:
            return {"success": False, "error": "Demande invalide."}

        rooms = list(identity.get("rooms", []))
        if session_id not in rooms:
            return {"success": True, "already_left": True}

        rooms.remove(session_id)
        await sio.save_session(sid, {**identity, "rooms": rooms})
        await _detach_sid_from_room(sio, sid, session_id, identity, leave_sio_room=True)

        print(f"[Socket.IO] {identity['pseudo']} a quitté la room {_room_name(session_id)}")
        return {"success": True}

    @sio.event
    async def disconnect(sid, *args):
        """Nettoie les rooms actives lors d'une déconnexion."""
        try:
            identity = await sio.get_session(sid)
        except KeyError:
            print("[Socket.IO] Déconnexion : joueur inconnu")
            return

        for session_id in list(identity.get("rooms", [])):
            await _detach_sid_from_room(sio, sid, session_id, identity, leave_sio_room=False)

        print(f"[Socket.IO] Déconnexion : {identity.get('pseudo', 'joueur inconnu')}")
