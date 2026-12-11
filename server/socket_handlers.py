import asyncio
import time
import uuid
from collections import defaultdict, deque
from datetime import datetime, timezone

import anyio
import socketio
from fastapi import HTTPException

import blackjack_multiplayer
from database import SessionLocal
from models.sessions import SessionGame, SessionUser
from models.user import User, UserProfile
from routers.sessions import (
    _session_response,
    normalize_avatar_id,
    reset_session_in_db,
    start_session_in_db,
)
from security import decode_access_token
from socket_game_handlers import (
    append_chat_message,
    build_ihm_reveal,
    get_or_create_runtime,
    init_ihm_round,
    pick_random_teammate_id,
    record_ihm_answer,
    reset_match_runtime,
    resolve_target_session,
)

MAX_CHAT_HISTORY = 50
MAX_CHAT_MESSAGE_LENGTH = 400
CHAT_RATE_LIMIT_WINDOW_SEC = 5.0
CHAT_RATE_LIMIT_MAX_MESSAGES = 5
SALON_NOT_JOINED = "Salon non rejoint."

ROOM_RUNTIME: dict[int, dict] = {}
_sio_server: socketio.AsyncServer | None = None
_room_user_sids: dict[int, dict[int, set[str]]] = defaultdict(lambda: defaultdict(set))
_room_chat_history: dict[int, deque[dict]] = defaultdict(lambda: deque(maxlen=MAX_CHAT_HISTORY))
_chat_rate_windows: dict[tuple[int, int], deque[float]] = defaultdict(deque)
_pending_disconnect_tasks: dict[tuple[int, int], asyncio.Task] = {}
_user_sids: dict[int, set[str]] = defaultdict(set)
DISCONNECT_GRACE_SEC = 5.0

_RELAY_EVENTS: tuple[tuple[str, str], ...] = (
    ("player_move", "player_moved"),
    ("player_action", "player_action"),
    ("sync_barrel", "sync_barrel"),
    ("sync_boss", "sync_boss"),
    ("plongee_enemy_hit", "plongee_enemy_hit"),
    ("sync_enemies", "sync_enemies"),
    ("plongee_enemy_respawn", "plongee_enemy_respawn"),
    ("plongee_loot_pickup", "plongee_loot_pickup"),
    ("plongee_player_downed", "plongee_player_downed"),
    ("plongee_player_revive", "plongee_player_revive"),
    ("player_revive", "player_revive"),
    ("sync_boss_state", "sync_boss_state"),
    ("boss_beacon_hit", "boss_beacon_hit"),
    ("boss_bubble_sync", "boss_bubble_sync"),
    ("boss_phase_sync", "boss_phase_sync"),
    ("boss_p1_action", "boss_p1_action"),
    ("boss_p1_result", "boss_p1_result"),
    ("boss_p2_result", "boss_p2_result"),
    ("boss_player_status", "boss_player_status"),
    ("boss_squad_defeat", "boss_squad_defeat"),
    ("boss_restart_sync", "boss_restart_sync"),
)


def reset_socket_runtime_state() -> None:
    """Réinitialise les structures mémoire Socket.IO (utile pour les tests)."""
    ROOM_RUNTIME.clear()
    _room_user_sids.clear()
    _room_chat_history.clear()
    _chat_rate_windows.clear()


def _room_name(session_id: int) -> str:
    return f"session:{session_id}"


def get_room_chat_history(session_id: int) -> list[dict]:
    """Retourne la liste des derniers messages du salon."""
    return list(_room_chat_history.get(session_id, ()))


def clear_room_chat_state(session_id: int) -> None:
    """Purge l'historique, le rate limit et l'état de jeu d'un salon terminé."""
    ROOM_RUNTIME.pop(session_id, None)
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


def _serialize_snapshot_dates(snapshot: dict) -> dict:
    for player in snapshot.get("players", []):
        joined_at = player.get("joined_at")
        if hasattr(joined_at, "isoformat"):
            player["joined_at"] = joined_at.isoformat()
    return snapshot


def _query_room_snapshot(db, session_id: int) -> dict | None:
    session = (
        db.query(SessionGame)
        .filter(SessionGame.session_id == session_id)
        .first()
    )
    if not session or session.status == "finished":
        return None
    return _serialize_snapshot_dates(_session_response(db, session))


def _get_room_snapshot(session_id: int, user_id: int, mark_connected: bool = False) -> dict | None:
    """Vérifie l'appartenance au salon et récupère son snapshot complet."""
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


def _db_update_member_flags(
    session_id: int,
    user_id: int,
    connected_flag: bool | None = None,
    ready_flag: bool | None = None,
) -> dict | None:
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
        if connected_flag is not None:
            membership.connected_flag = connected_flag
        if ready_flag is not None:
            membership.ready_flag = ready_flag
        db.commit()
        return _query_room_snapshot(db, session_id)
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
        if membership and (membership.connected_flag or membership.ready_flag):
            membership.connected_flag = False
            membership.ready_flag = False
            db.commit()
        return _query_room_snapshot(db, session_id)
    finally:
        db.close()


def _evict_disconnected_user(session_id: int, user_id: int, pseudo: str) -> dict | None:
    """Expulse un joueur déconnecté après le délai de grâce et transfère l'hôte si besoin."""
    db = SessionLocal()
    try:
        session = db.query(SessionGame).filter(SessionGame.session_id == session_id).first()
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
        if not membership or membership.connected_flag:
            return None

        now = datetime.now(timezone.utc)
        membership.left_at = now
        membership.connected_flag = False
        membership.ready_flag = False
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

        system_messages = [f"{pseudo} a quitté le salon (déconnexion)."]
        if session.host_id == user_id:
            membership.role = "player"
            if remaining_members:
                new_host = remaining_members[0]
                new_host.role = "host"
                session.host_id = new_host.user_id
                new_host_user = db.query(User).filter(User.user_id == new_host.user_id).first()
                if new_host_user:
                    system_messages.append(
                        f"{new_host_user.pseudo} est maintenant l'hôte du salon."
                    )

        if not remaining_members:
            session.status = "finished"
            session.ended_at = now

        db.commit()
        return {
            "session_finished": session.status == "finished",
            "snapshot": None if session.status == "finished" else _query_room_snapshot(db, session_id),
            "system_messages": system_messages,
        }
    finally:
        db.close()


def _cancel_pending_disconnect(session_id: int, user_id: int) -> None:
    task = _pending_disconnect_tasks.pop((session_id, user_id), None)
    if task and not task.done():
        task.cancel()


def _schedule_disconnect_eviction(
    sio: socketio.AsyncServer,
    session_id: int,
    user_id: int,
    pseudo: str,
) -> None:
    _cancel_pending_disconnect(session_id, user_id)

    async def _evict_after_grace():
        try:
            await asyncio.sleep(DISCONNECT_GRACE_SEC)
            if _room_user_sids.get(session_id, {}).get(user_id):
                return
            result = await asyncio.to_thread(_evict_disconnected_user, session_id, user_id, pseudo)
            if not result:
                return
            room = _room_name(session_id)
            for text in result.get("system_messages", []):
                sys_msg = _append_system_message(session_id, text)
                await sio.emit("chat_message", sys_msg, room=room)
            if result.get("session_finished"):
                ROOM_RUNTIME.pop(session_id, None)
                clear_room_chat_state(session_id)
            elif result.get("snapshot") is not None:
                await sio.emit("room_state", result["snapshot"], room=room)
        finally:
            _pending_disconnect_tasks.pop((session_id, user_id), None)

    _pending_disconnect_tasks[(session_id, user_id)] = asyncio.create_task(_evict_after_grace())


def _db_launch_session_game(session_id: int, user_id: int, demo_solo: bool = False) -> dict:
    db = SessionLocal()
    try:
        snapshot = start_session_in_db(db, session_id, user_id, demo_solo=demo_solo)
        return {"success": True, "snapshot": _serialize_snapshot_dates(snapshot)}
    except HTTPException as exc:
        return {"success": False, "error": exc.detail}
    finally:
        db.close()


def _db_return_salon(session_id: int, user_id: int) -> dict:
    db = SessionLocal()
    try:
        snapshot = reset_session_in_db(db, session_id, user_id)
        return {"success": True, "snapshot": _serialize_snapshot_dates(snapshot)}
    except HTTPException as exc:
        return {"success": False, "error": exc.detail}
    finally:
        db.close()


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
            if _has_blackjack_table(session_id):
                blackjack_state = await asyncio.to_thread(
                    _sync_blackjack_table, session_id, snapshot
                )
                await _sio_server.emit("blackjack_state", blackjack_state, room=room)
        if session_finished:
            clear_room_chat_state(session_id)

    try:
        anyio.from_thread.run(_dispatch)
    except RuntimeError:
        # Appel direct hors contexte serveur ASGI (ex: tests unitaires synchrones)
        pass


def notify_force_logout_from_rest(user_id: int, new_jti: str) -> None:
    """Déconnecte immédiatement les anciens sockets ouverts pour ce compte."""
    if _sio_server is None:
        return

    async def _kick_old_sessions():
        for sid in list(_user_sids.get(user_id, set())):
            identity = await _get_auth_identity(_sio_server, sid)
            if identity and identity.get("jti") == new_jti:
                continue
            await _sio_server.emit(
                "force_logout",
                {"reason": "Votre compte vient d'être connecté sur une autre machine."},
                to=sid,
            )
            await _sio_server.disconnect(sid)

    try:
        anyio.from_thread.run(_kick_old_sessions)
    except RuntimeError:
        pass


def _parse_session_id(data) -> int | None:
    if not isinstance(data, dict):
        return None
    try:
        session_id = int(data.get("session_id"))
    except (TypeError, ValueError):
        return None
    return session_id if session_id > 0 else None


# ---------------------------------------------------------------------------
# Blackjack multijoueur : synchronisation de l'état serveur autoritaire
# ---------------------------------------------------------------------------


def _blackjack_entries_from_snapshot(snapshot: dict) -> list[dict]:
    """Transforme les membres du salon en entrées de table blackjack."""
    return [
        {
            "user_id": player.get("user_id"),
            "pseudo": player.get("pseudo"),
            "avatar": player.get("avatar"),
            "connected": bool(player.get("connected_flag")),
        }
        for player in snapshot.get("players", [])
    ]


def _has_blackjack_table(session_id: int) -> bool:
    runtime = ROOM_RUNTIME.get(session_id)
    return bool(runtime and isinstance(runtime.get("blackjack_table"), dict))


def _sync_blackjack_table(session_id: int, snapshot: dict) -> dict:
    """Aligne la table sur le salon puis renvoie l'état public à diffuser."""
    with blackjack_multiplayer.TABLE_LOCK:
        table = blackjack_multiplayer.get_or_create_blackjack_table(
            ROOM_RUNTIME, session_id
        )
        blackjack_multiplayer.sync_blackjack_players(
            table, _blackjack_entries_from_snapshot(snapshot)
        )
        payload = blackjack_multiplayer.build_state_payload(table)
    blackjack_multiplayer.flush_balance_writes(table)
    return payload


def _apply_blackjack_action(
    session_id: int,
    snapshot: dict,
    action: str,
    user_id: int,
    amount=None,
) -> tuple[bool, str | None, dict]:
    """Synchronise, applique une action puis persiste les bankrolls modifiées."""
    with blackjack_multiplayer.TABLE_LOCK:
        table = blackjack_multiplayer.get_or_create_blackjack_table(
            ROOM_RUNTIME, session_id
        )
        blackjack_multiplayer.sync_blackjack_players(
            table, _blackjack_entries_from_snapshot(snapshot)
        )

        if action == "bet":
            ok, error = blackjack_multiplayer.place_bet(table, user_id, amount)
        elif action == "play":
            ok, error = blackjack_multiplayer.play_action(
                table, int(user_id), str(amount or "")
            )
        elif action == "recharge":
            ok, error = blackjack_multiplayer.recharge_player(table, int(user_id))
        elif action == "next":
            ok, error = blackjack_multiplayer.start_next_round(table)
        else:
            ok, error = False, "Action inconnue."

        payload = blackjack_multiplayer.build_state_payload(table)
    blackjack_multiplayer.flush_balance_writes(table)
    return ok, error, payload


async def _emit_blackjack_error(
    sio: socketio.AsyncServer,
    sid: str,
    session_id: int | None,
    error: str | None,
) -> None:
    await sio.emit(
        "blackjack_error",
        {"session_id": session_id, "error": error or "Action impossible."},
        to=sid,
    )


async def _get_blackjack_context(
    sio: socketio.AsyncServer,
    sid: str,
    data,
) -> tuple[dict | None, int | None, dict | None, str | None]:
    """Valide l'authentification, l'appartenance au salon et le jeu blackjack."""
    identity = await _get_auth_identity(sio, sid)
    session_id = resolve_target_session(identity or {}, data)
    if not identity or not session_id:
        return None, session_id, None, SALON_NOT_JOINED

    snapshot = await asyncio.to_thread(
        _get_room_snapshot,
        session_id,
        identity["user_id"],
    )
    if not snapshot:
        return identity, session_id, None, "Tu ne peux plus jouer dans ce salon."
    if snapshot.get("game_slug") != "blackjack":
        return identity, session_id, None, "Ce salon ne joue pas au blackjack."
    return identity, session_id, snapshot, None


async def _get_auth_identity(sio: socketio.AsyncServer, sid: str) -> dict | None:
    try:
        return await sio.get_session(sid)
    except KeyError:
        return None


async def _maybe_reveal_ihm_on_leave(
    sio: socketio.AsyncServer,
    session_id: int,
    room_name: str,
    snapshot: dict,
) -> None:
    rt = ROOM_RUNTIME.get(session_id)
    match_state = rt.get("ihm_match") if rt else None
    if not match_state or match_state.get("revealed"):
        return
    connected_ids = [
        str(p["user_id"])
        for p in snapshot.get("players", [])
        if p.get("connected_flag")
    ]
    if not connected_ids:
        return
    votes = match_state.get("votes", {})
    if all(pid in votes for pid in connected_ids):
        reveal_payload = build_ihm_reveal(match_state)
        if reveal_payload:
            await sio.emit("ihm_round_reveal", reveal_payload, room=room_name)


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
        {"id": str(user_id), "user_id": user_id, "pseudo": identity["pseudo"]},
        room=room,
    )
    if snapshot is None:
        _cancel_pending_disconnect(session_id, user_id)
        ROOM_RUNTIME.pop(session_id, None)
        return True
    await sio.emit("room_state", snapshot, room=room)
    if _has_blackjack_table(session_id):
        blackjack_state = await asyncio.to_thread(
            _sync_blackjack_table,
            session_id,
            snapshot,
        )
        await sio.emit("blackjack_state", blackjack_state, room=room)
    await _maybe_reveal_ihm_on_leave(sio, session_id, room, snapshot)
    if leave_sio_room:
        _cancel_pending_disconnect(session_id, user_id)
    else:
        _schedule_disconnect_eviction(sio, session_id, user_id, identity["pseudo"])
    return True


async def _handle_join_room(sio: socketio.AsyncServer, sid: str, data):
    """Autorise uniquement un membre du salon à rejoindre sa room."""
    session_id = _parse_session_id(data)
    if session_id is None:
        return {"success": False, "error": "Identifiant de salon invalide."}

    identity = await _get_auth_identity(sio, sid)
    if not identity:
        return {"success": False, "error": "Connexion non authentifiée."}

    _cancel_pending_disconnect(session_id, identity["user_id"])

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
    was_active_in_room = bool(_room_user_sids[session_id].get(identity["user_id"]))

    await sio.enter_room(sid, room_name)
    _room_user_sids[session_id][identity["user_id"]].add(sid)

    if session_id not in rooms:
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

    if _has_blackjack_table(session_id):
        blackjack_state = await asyncio.to_thread(
            _sync_blackjack_table,
            session_id,
            snapshot,
        )
        await sio.emit("blackjack_state", blackjack_state, room=room_name)

    return {"success": True, "session": snapshot, "chat_history": history}


def _validate_chat_text(data) -> tuple[str | None, str | None]:
    raw_text = data.get("text") if isinstance(data, dict) else None
    if not isinstance(raw_text, str):
        return None, "Format de message invalide."
    cleaned_text = raw_text.strip()
    if not cleaned_text:
        return None, "Le message ne peut pas être vide."
    if len(cleaned_text) > MAX_CHAT_MESSAGE_LENGTH:
        return None, f"Le message dépasse la limite de {MAX_CHAT_MESSAGE_LENGTH} caractères."
    return cleaned_text, None


async def _handle_send_chat_message(sio: socketio.AsyncServer, sid: str, data):
    """Valide et diffuse un message de chat dans la room du salon."""
    session_id = _parse_session_id(data)
    if session_id is None:
        return {"success": False, "error": "Identifiant de salon invalide."}

    identity = await _get_auth_identity(sio, sid)
    if not identity:
        return {"success": False, "error": "Connexion non authentifiée."}
    if session_id not in identity.get("rooms", []):
        return {"success": False, "error": "Rejoins le salon avant d'envoyer un message."}

    cleaned_text, err = _validate_chat_text(data)
    if err:
        return {"success": False, "error": err}

    member_ctx = await asyncio.to_thread(_get_member_chat_context, session_id, identity["user_id"])
    if not member_ctx:
        return {"success": False, "error": "Tu ne peux plus envoyer de message dans ce salon."}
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


async def _handle_leave_room(sio: socketio.AsyncServer, sid: str, data):
    """Quitte une room Socket.IO."""
    session_id = _parse_session_id(data)
    if session_id is None:
        return {"success": False, "error": "Demande invalide."}

    identity = await _get_auth_identity(sio, sid)
    if not identity:
        return {"success": False, "error": "Demande invalide."}

    rooms = list(identity.get("rooms", []))
    if session_id not in rooms:
        return {"success": True, "already_left": True}

    rooms.remove(session_id)
    await sio.save_session(sid, {**identity, "rooms": rooms})
    await _detach_sid_from_room(sio, sid, session_id, identity, leave_sio_room=True)
    return {"success": True}


async def _handle_room_chat_send(sio: socketio.AsyncServer, sid: str, data):
    identity = await _get_auth_identity(sio, sid)
    session_id = resolve_target_session(identity or {}, data)
    if not identity or not session_id:
        return {"success": False, "error": SALON_NOT_JOINED}

    text = data.get("text", "") if isinstance(data, dict) else ""
    msg = append_chat_message(ROOM_RUNTIME, session_id, identity, text)
    if not msg:
        return {"success": False, "error": "Message vide."}

    await sio.emit("room_chat_message", msg, room=_room_name(session_id))
    return {"success": True, "message": msg}


async def _handle_room_ready_toggle(sio: socketio.AsyncServer, sid: str, data):
    identity = await _get_auth_identity(sio, sid)
    session_id = resolve_target_session(identity or {}, data)
    if not identity or not session_id:
        return {"success": False, "error": SALON_NOT_JOINED}

    ready = bool(data.get("ready")) if isinstance(data, dict) else False
    snapshot = await asyncio.to_thread(
        _db_update_member_flags,
        session_id,
        identity["user_id"],
        True,
        ready,
    )
    if not snapshot:
        return {"success": False, "error": "Impossible de mettre à jour le statut."}

    await sio.emit("room_state", snapshot, room=_room_name(session_id))
    return {"success": True, "session": snapshot}


async def _handle_room_game_updated(sio: socketio.AsyncServer, sid: str, data):
    identity = await _get_auth_identity(sio, sid)
    session_id = resolve_target_session(identity or {}, data)
    if not identity or not session_id:
        return {"success": False}

    snapshot = await asyncio.to_thread(_get_room_snapshot, session_id, identity["user_id"])
    if not snapshot:
        return {"success": False}

    await sio.emit("room_state", snapshot, room=_room_name(session_id))
    return {"success": True}


async def _handle_room_launch_game(sio: socketio.AsyncServer, sid: str, data):
    identity = await _get_auth_identity(sio, sid)
    session_id = resolve_target_session(identity or {}, data)
    if not identity or not session_id:
        return {"success": False, "error": SALON_NOT_JOINED}

    demo_solo = bool(data.get("demo_solo")) if isinstance(data, dict) else False
    result = await asyncio.to_thread(
        _db_launch_session_game,
        session_id,
        identity["user_id"],
        demo_solo,
    )
    if not result.get("success"):
        return result

    snapshot = result["snapshot"]
    reset_match_runtime(ROOM_RUNTIME, session_id)
    launch_payload = {
        "session_id": snapshot["session_id"],
        "host_id": snapshot["host_id"],
        "game_id": snapshot["game_id"],
        "slug": snapshot.get("game_slug"),
        "route": snapshot.get("game_route"),
        "world_seed": snapshot.get("world_seed"),
        "players": snapshot["players"],
        "playerCount": len(snapshot["players"]),
    }
    room_name = _room_name(session_id)
    await sio.emit("room_state", snapshot, room=room_name)
    await sio.emit("game_started", launch_payload, room=room_name)
    return {"success": True, "launch": launch_payload}


async def _handle_room_return_salon(sio: socketio.AsyncServer, sid: str, data):
    identity = await _get_auth_identity(sio, sid)
    session_id = resolve_target_session(identity or {}, data)
    if not identity or not session_id:
        return {"success": False, "error": SALON_NOT_JOINED}

    result = await asyncio.to_thread(_db_return_salon, session_id, identity["user_id"])
    if not result.get("success"):
        return result

    reset_match_runtime(ROOM_RUNTIME, session_id)
    room_name = _room_name(session_id)
    await sio.emit("room_state", result["snapshot"], room=room_name)
    await sio.emit("room_returned_salon", {"session_id": session_id}, room=room_name)
    return {"success": True}


def _register_room_events(sio: socketio.AsyncServer) -> None:
    @sio.event
    async def join_room(sid, data):
        return await _handle_join_room(sio, sid, data)

    @sio.event
    async def send_chat_message(sid, data):
        return await _handle_send_chat_message(sio, sid, data)

    @sio.event
    async def leave_room(sid, data):
        return await _handle_leave_room(sio, sid, data)

    @sio.event
    async def room_chat_send(sid, data):
        return await _handle_room_chat_send(sio, sid, data)

    @sio.event
    async def room_ready_toggle(sid, data):
        return await _handle_room_ready_toggle(sio, sid, data)

    @sio.event
    async def room_game_updated(sid, data):
        return await _handle_room_game_updated(sio, sid, data)

    @sio.event
    async def room_launch_game(sid, data):
        return await _handle_room_launch_game(sio, sid, data)

    @sio.event
    async def room_return_salon(sid, data):
        return await _handle_room_return_salon(sio, sid, data)


def _make_relay_handler(
    sio: socketio.AsyncServer,
    target_event: str,
):
    async def _relay(sid, data):
        identity = await _get_auth_identity(sio, sid)
        session_id = resolve_target_session(identity or {}, data)
        if not identity or not session_id:
            return
        payload = dict(data) if isinstance(data, dict) else {}
        payload["id"] = str(identity["user_id"])
        payload["user_id"] = identity["user_id"]
        payload["pseudo"] = identity["pseudo"]
        await sio.emit(
            target_event,
            payload,
            room=_room_name(session_id),
            skip_sid=sid,
        )

    return _relay


async def _handle_boss_adware_prank(sio: socketio.AsyncServer, sid: str, data):
    identity = await _get_auth_identity(sio, sid)
    session_id = resolve_target_session(identity or {}, data)
    if not identity or not session_id:
        return
    snapshot = await asyncio.to_thread(_get_room_snapshot, session_id, identity["user_id"])
    if not snapshot:
        return
    target_id = pick_random_teammate_id(snapshot["players"], identity["user_id"])
    if not target_id:
        return
    await sio.emit(
        "boss_adware_prank",
        {
            "session_id": session_id,
            "targetId": target_id,
            "fromId": str(identity["user_id"]),
            "fromPseudo": identity["pseudo"],
        },
        room=_room_name(session_id),
        skip_sid=sid,
    )


async def _handle_ihm_start_round(sio: socketio.AsyncServer, sid: str, data):
    identity = await _get_auth_identity(sio, sid)
    session_id = resolve_target_session(identity or {}, data)
    if not identity or not session_id:
        return
    round_index = int(data.get("roundIndex", 0)) if isinstance(data, dict) else 0
    deadline_ms = int(data.get("deadlineMs", 12000)) if isinstance(data, dict) else 12000
    init_ihm_round(ROOM_RUNTIME, session_id, round_index, deadline_ms)
    await sio.emit(
        "ihm_round_started",
        {
            "session_id": session_id,
            "roundIndex": round_index,
            "deadlineMs": deadline_ms,
        },
        room=_room_name(session_id),
    )


async def _handle_ihm_submit_answer(sio: socketio.AsyncServer, sid: str, data):
    identity = await _get_auth_identity(sio, sid)
    session_id = resolve_target_session(identity or {}, data)
    if not identity or not session_id or not isinstance(data, dict):
        return
    snapshot = await asyncio.to_thread(_get_room_snapshot, session_id, identity["user_id"])
    if not snapshot:
        return
    connected_ids = [
        str(p["user_id"])
        for p in snapshot["players"]
        if p.get("connected_flag")
    ]
    active_ids = connected_ids or [str(p["user_id"]) for p in snapshot["players"]]
    outcome = record_ihm_answer(ROOM_RUNTIME, session_id, identity, data, active_ids)
    if outcome.get("ignored"):
        return

    room_name = _room_name(session_id)
    await sio.emit("ihm_player_voted", outcome["voted_event"], room=room_name)
    if outcome.get("pressure_event"):
        await sio.emit("ihm_audit_pressure", outcome["pressure_event"], room=room_name)
    if outcome.get("reveal_payload"):
        await sio.emit("ihm_round_reveal", outcome["reveal_payload"], room=room_name)


async def _handle_ihm_round_timeout(sio: socketio.AsyncServer, sid: str, data):
    identity = await _get_auth_identity(sio, sid)
    session_id = resolve_target_session(identity or {}, data)
    if not identity or not session_id:
        return
    rt = get_or_create_runtime(ROOM_RUNTIME, session_id)
    match_state = rt.get("ihm_match")
    reveal_payload = build_ihm_reveal(match_state) if match_state else None
    if reveal_payload:
        await sio.emit("ihm_round_reveal", reveal_payload, room=_room_name(session_id))


async def _handle_blackjack_request_state(sio: socketio.AsyncServer, sid: str, data):
    identity, session_id, snapshot, error = await _get_blackjack_context(sio, sid, data)
    if error:
        await _emit_blackjack_error(sio, sid, session_id, error)
        return {"success": False, "error": error}

    payload = await asyncio.to_thread(_sync_blackjack_table, session_id, snapshot)
    await sio.emit("blackjack_state", payload, room=_room_name(session_id))
    return {"success": True, "state": payload}


async def _handle_blackjack_place_bet(sio: socketio.AsyncServer, sid: str, data):
    identity, session_id, snapshot, error = await _get_blackjack_context(sio, sid, data)
    if error:
        await _emit_blackjack_error(sio, sid, session_id, error)
        return {"success": False, "error": error}

    amount = data.get("amount") if isinstance(data, dict) else None
    ok, action_error, payload = await asyncio.to_thread(
        _apply_blackjack_action,
        session_id,
        snapshot,
        "bet",
        identity["user_id"],
        amount,
    )
    if not ok:
        await _emit_blackjack_error(sio, sid, session_id, action_error)
        return {"success": False, "error": action_error}

    await sio.emit("blackjack_state", payload, room=_room_name(session_id))
    return {"success": True, "state": payload}


async def _handle_blackjack_action(sio: socketio.AsyncServer, sid: str, data):
    identity, session_id, snapshot, error = await _get_blackjack_context(sio, sid, data)
    if error:
        await _emit_blackjack_error(sio, sid, session_id, error)
        return {"success": False, "error": error}

    action = str(data.get("action") or "") if isinstance(data, dict) else ""
    ok, action_error, payload = await asyncio.to_thread(
        _apply_blackjack_action,
        session_id,
        snapshot,
        "play",
        identity["user_id"],
        action,
    )
    if not ok:
        await _emit_blackjack_error(sio, sid, session_id, action_error)
        return {"success": False, "error": action_error}

    await sio.emit("blackjack_state", payload, room=_room_name(session_id))
    return {"success": True, "state": payload}


async def _handle_blackjack_next_round(sio: socketio.AsyncServer, sid: str, data):
    identity, session_id, snapshot, error = await _get_blackjack_context(sio, sid, data)
    if error:
        await _emit_blackjack_error(sio, sid, session_id, error)
        return {"success": False, "error": error}

    if int(snapshot.get("host_id") or 0) != int(identity["user_id"]):
        message = "Seul l'hôte peut lancer la manche suivante."
        await _emit_blackjack_error(sio, sid, session_id, message)
        return {"success": False, "error": message}

    ok, action_error, payload = await asyncio.to_thread(
        _apply_blackjack_action,
        session_id,
        snapshot,
        "next",
        identity["user_id"],
    )
    if not ok:
        await _emit_blackjack_error(sio, sid, session_id, action_error)
        return {"success": False, "error": action_error}

    await sio.emit("blackjack_state", payload, room=_room_name(session_id))
    return {"success": True, "state": payload}


async def _handle_blackjack_recharge(sio: socketio.AsyncServer, sid: str, data):
    identity, session_id, snapshot, error = await _get_blackjack_context(sio, sid, data)
    if error:
        await _emit_blackjack_error(sio, sid, session_id, error)
        return {"success": False, "error": error}

    ok, action_error, payload = await asyncio.to_thread(
        _apply_blackjack_action,
        session_id,
        snapshot,
        "recharge",
        identity["user_id"],
    )
    if not ok:
        await _emit_blackjack_error(sio, sid, session_id, action_error)
        return {"success": False, "error": action_error}

    await sio.emit("blackjack_state", payload, room=_room_name(session_id))
    return {"success": True, "state": payload}


def _register_game_events(sio: socketio.AsyncServer) -> None:
    if hasattr(sio, "on"):
        for incoming_event, outgoing_event in _RELAY_EVENTS:
            sio.on(incoming_event, _make_relay_handler(sio, outgoing_event))

    @sio.event
    async def boss_adware_prank(sid, data):
        await _handle_boss_adware_prank(sio, sid, data)

    @sio.event
    async def ihm_start_round(sid, data):
        await _handle_ihm_start_round(sio, sid, data)

    @sio.event
    async def ihm_submit_answer(sid, data):
        await _handle_ihm_submit_answer(sio, sid, data)

    @sio.event
    async def ihm_round_timeout(sid, data):
        await _handle_ihm_round_timeout(sio, sid, data)

    @sio.event
    async def blackjack_request_state(sid, data):
        return await _handle_blackjack_request_state(sio, sid, data)

    @sio.event
    async def blackjack_place_bet(sid, data):
        return await _handle_blackjack_place_bet(sio, sid, data)

    @sio.event
    async def blackjack_action(sid, data):
        return await _handle_blackjack_action(sio, sid, data)

    @sio.event
    async def blackjack_next_round(sid, data):
        return await _handle_blackjack_next_round(sio, sid, data)

    @sio.event
    async def blackjack_recharge(sid, data):
        return await _handle_blackjack_recharge(sio, sid, data)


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
            row = (
                db.query(User, UserProfile)
                .outerjoin(UserProfile, UserProfile.user_id == User.user_id)
                .filter(User.user_id == user_id)
                .first()
            )
            if not row or row[0].banned_flag:
                return False
            user, profile = row
            token_jti = payload.get("jti")
            if user.active_session_token and token_jti != user.active_session_token:
                print("[Socket.IO] Connexion refusée : session remplacée.")
                return False
            identity = {
                "user_id": user.user_id,
                "pseudo": user.pseudo,
                "avatar": normalize_avatar_id(
                    profile.avatar_url if profile else None,
                    user.role,
                ),
                "role": user.role,
                "jti": token_jti,
                "rooms": [],
            }
        finally:
            db.close()

        _user_sids[identity["user_id"]].add(sid)
        await sio.save_session(sid, identity)
        await sio.emit(
            "server_message",
            {"data": "Connexion authentifiée au serveur Evil MesCours."},
            to=sid,
        )
        return True

    @sio.event
    async def disconnect(sid, *args):
        """Nettoie les rooms actives lors d'une déconnexion."""
        identity = await _get_auth_identity(sio, sid)
        if not identity:
            return
        uid = identity.get("user_id")
        if uid in _user_sids:
            _user_sids[uid].discard(sid)
            if not _user_sids[uid]:
                _user_sids.pop(uid, None)
        for session_id in identity.get("rooms", []):
            await _detach_sid_from_room(sio, sid, session_id, identity, leave_sio_room=False)
        print(f"[Socket.IO] Déconnexion : {identity.get('pseudo', 'joueur inconnu')}")

    _register_room_events(sio)
    _register_game_events(sio)
