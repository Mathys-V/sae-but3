import asyncio

import socketio
from fastapi import HTTPException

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

ROOM_RUNTIME: dict[int, dict] = {}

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


def _serialize_snapshot_dates(snapshot: dict) -> dict:
    for player in snapshot.get("players", []):
        joined_at = player.get("joined_at")
        if hasattr(joined_at, "isoformat"):
            player["joined_at"] = joined_at.isoformat()
    return snapshot


def _get_room_snapshot(session_id: int, user_id: int) -> dict | None:
    """Vérifie l'appartenance au salon et récupère son snapshot complet."""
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

        return _serialize_snapshot_dates(_session_response(db, session))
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

        session = (
            db.query(SessionGame)
            .filter(SessionGame.session_id == session_id)
            .first()
        )
        if not session or session.status == "finished":
            return None
        return _serialize_snapshot_dates(_session_response(db, session))
    finally:
        db.close()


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


def _db_disconnect_member(session_id: int, user_id: int) -> dict | None:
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
        if membership:
            membership.connected_flag = False
            membership.ready_flag = False
            db.commit()

        session = (
            db.query(SessionGame)
            .filter(SessionGame.session_id == session_id)
            .first()
        )
        if not session or session.status == "finished":
            return None
        return _serialize_snapshot_dates(_session_response(db, session))
    finally:
        db.close()


async def _leave_single_room(
    sio: socketio.AsyncServer,
    sid: str,
    session_id: int,
    identity: dict,
) -> None:
    room_name = f"session:{session_id}"
    await sio.leave_room(sid, room_name)
    snapshot = await asyncio.to_thread(
        _db_disconnect_member,
        session_id,
        identity["user_id"],
    )
    await sio.emit(
        "player_left",
        {
            "id": str(identity["user_id"]),
            "user_id": identity["user_id"],
            "pseudo": identity["pseudo"],
        },
        room=room_name,
    )
    if not snapshot:
        ROOM_RUNTIME.pop(session_id, None)
        return
    await sio.emit("room_state", snapshot, room=room_name)
    await _maybe_reveal_ihm_on_leave(sio, session_id, room_name, snapshot)


def _register_room_events(sio: socketio.AsyncServer) -> None:
    @sio.event
    async def join_room(sid, data):
        """Autorise uniquement un membre du salon à rejoindre sa room."""
        try:
            session_id = int(data.get("session_id"))
        except (AttributeError, TypeError, ValueError):
            return {"success": False, "error": "Identifiant de salon invalide."}
        if session_id <= 0:
            return {"success": False, "error": "Identifiant de salon invalide."}

        identity = await _get_auth_identity(sio, sid)
        if not identity:
            return {"success": False, "error": "Connexion non authentifiée."}

        snapshot = await asyncio.to_thread(
            _db_update_member_flags,
            session_id,
            identity["user_id"],
            True,
            None,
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
            await sio.save_session(sid, {**identity, "rooms": rooms})
            player = next(
                (p for p in snapshot["players"] if p["user_id"] == identity["user_id"]),
                None,
            )
            await sio.emit("player_joined", player, room=room_name, skip_sid=sid)

        rt = get_or_create_runtime(ROOM_RUNTIME, session_id)
        await sio.emit("room_chat_history", {"messages": rt["chat"]}, to=sid)
        await sio.emit("room_state", snapshot, room=room_name)
        return {"success": True, "session": snapshot}

    @sio.event
    async def leave_room(sid, data):
        """Quitte une room Socket.IO."""
        identity = await _get_auth_identity(sio, sid)
        try:
            session_id = int(data.get("session_id"))
        except (AttributeError, TypeError, ValueError):
            return {"success": False, "error": "Demande invalide."}
        if not identity:
            return {"success": False, "error": "Connexion non authentifiée."}

        rooms = list(identity.get("rooms", []))
        if session_id not in rooms:
            return {"success": True, "already_left": True}

        rooms.remove(session_id)
        await sio.save_session(sid, {**identity, "rooms": rooms})
        await _leave_single_room(sio, sid, session_id, identity)
        return {"success": True}

    @sio.event
    async def room_chat_send(sid, data):
        identity = await _get_auth_identity(sio, sid)
        session_id = resolve_target_session(identity or {}, data)
        if not identity or not session_id:
            return {"success": False, "error": "Salon non rejoint."}

        msg = append_chat_message(
            ROOM_RUNTIME,
            session_id,
            identity,
            data.get("text", "") if isinstance(data, dict) else "",
        )
        if not msg:
            return {"success": False, "error": "Message vide."}

        await sio.emit("room_chat_message", msg, room=f"session:{session_id}")
        return {"success": True, "message": msg}

    @sio.event
    async def room_ready_toggle(sid, data):
        identity = await _get_auth_identity(sio, sid)
        session_id = resolve_target_session(identity or {}, data)
        if not identity or not session_id:
            return {"success": False, "error": "Salon non rejoint."}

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

        await sio.emit("room_state", snapshot, room=f"session:{session_id}")
        return {"success": True, "session": snapshot}

    @sio.event
    async def room_game_updated(sid, data):
        identity = await _get_auth_identity(sio, sid)
        session_id = resolve_target_session(identity or {}, data)
        if not identity or not session_id:
            return {"success": False}

        snapshot = await asyncio.to_thread(
            _get_room_snapshot,
            session_id,
            identity["user_id"],
        )
        if not snapshot:
            return {"success": False}

        await sio.emit("room_state", snapshot, room=f"session:{session_id}")
        return {"success": True}

    @sio.event
    async def room_launch_game(sid, data):
        identity = await _get_auth_identity(sio, sid)
        session_id = resolve_target_session(identity or {}, data)
        if not identity or not session_id:
            return {"success": False, "error": "Salon non rejoint."}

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
        room_name = f"session:{session_id}"
        await sio.emit("room_state", snapshot, room=room_name)
        await sio.emit("game_started", launch_payload, room=room_name)
        return {"success": True, "launch": launch_payload}

    @sio.event
    async def room_return_salon(sid, data):
        identity = await _get_auth_identity(sio, sid)
        session_id = resolve_target_session(identity or {}, data)
        if not identity or not session_id:
            return {"success": False, "error": "Salon non rejoint."}

        result = await asyncio.to_thread(
            _db_return_salon,
            session_id,
            identity["user_id"],
        )
        if not result.get("success"):
            return result

        reset_match_runtime(ROOM_RUNTIME, session_id)
        room_name = f"session:{session_id}"
        await sio.emit("room_state", result["snapshot"], room=room_name)
        await sio.emit("room_returned_salon", {"session_id": session_id}, room=room_name)
        return {"success": True}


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
            room=f"session:{session_id}",
            skip_sid=sid,
        )

    return _relay


def _register_game_events(sio: socketio.AsyncServer) -> None:
    for incoming_event, outgoing_event in _RELAY_EVENTS:
        sio.on(incoming_event, _make_relay_handler(sio, outgoing_event))

    @sio.event
    async def boss_adware_prank(sid, data):
        identity = await _get_auth_identity(sio, sid)
        session_id = resolve_target_session(identity or {}, data)
        if not identity or not session_id:
            return
        snapshot = await asyncio.to_thread(
            _get_room_snapshot,
            session_id,
            identity["user_id"],
        )
        if not snapshot:
            return
        target_id = pick_random_teammate_id(
            snapshot["players"],
            identity["user_id"],
        )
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
            room=f"session:{session_id}",
            skip_sid=sid,
        )

    @sio.event
    async def ihm_start_round(sid, data):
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
            room=f"session:{session_id}",
        )

    @sio.event
    async def ihm_submit_answer(sid, data):
        identity = await _get_auth_identity(sio, sid)
        session_id = resolve_target_session(identity or {}, data)
        if not identity or not session_id or not isinstance(data, dict):
            return
        snapshot = await asyncio.to_thread(
            _get_room_snapshot,
            session_id,
            identity["user_id"],
        )
        if not snapshot:
            return
        connected_ids = [
            str(p["user_id"])
            for p in snapshot["players"]
            if p.get("connected_flag")
        ]
        active_ids = connected_ids or [str(p["user_id"]) for p in snapshot["players"]]
        outcome = record_ihm_answer(
            ROOM_RUNTIME,
            session_id,
            identity,
            data,
            active_ids,
        )
        if outcome.get("ignored"):
            return

        room_name = f"session:{session_id}"
        await sio.emit("ihm_player_voted", outcome["voted_event"], room=room_name)
        if outcome.get("pressure_event"):
            await sio.emit("ihm_audit_pressure", outcome["pressure_event"], room=room_name)
        if outcome.get("reveal_payload"):
            await sio.emit("ihm_round_reveal", outcome["reveal_payload"], room=room_name)

    @sio.event
    async def ihm_round_timeout(sid, data):
        identity = await _get_auth_identity(sio, sid)
        session_id = resolve_target_session(identity or {}, data)
        if not identity or not session_id:
            return
        rt = get_or_create_runtime(ROOM_RUNTIME, session_id)
        match_state = rt.get("ihm_match")
        reveal_payload = build_ihm_reveal(match_state) if match_state else None
        if reveal_payload:
            await sio.emit(
                "ihm_round_reveal",
                reveal_payload,
                room=f"session:{session_id}",
            )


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
            row = (
                db.query(User, UserProfile)
                .outerjoin(UserProfile, UserProfile.user_id == User.user_id)
                .filter(User.user_id == user_id)
                .first()
            )
            if not row or row[0].banned_flag:
                return False
            user, profile = row
            identity = {
                "user_id": user.user_id,
                "pseudo": user.pseudo,
                "avatar": normalize_avatar_id(
                    profile.avatar_url if profile else None,
                    user.role,
                ),
                "role": user.role,
                "rooms": [],
            }
        finally:
            db.close()

        await sio.save_session(sid, identity)
        await sio.emit(
            "server_message",
            {"data": "Connexion authentifiée au serveur Evil MesCours."},
            to=sid,
        )
        return True

    @sio.event
    async def disconnect(sid, *args):
        """Signale une déconnexion et met à jour les rooms actives."""
        identity = await _get_auth_identity(sio, sid)
        if not identity:
            return
        for session_id in list(identity.get("rooms", [])):
            await _leave_single_room(sio, sid, session_id, identity)
        print(f"[Socket.IO] Déconnexion : {identity.get('pseudo', 'joueur inconnu')}")

    _register_room_events(sio)
    _register_game_events(sio)
