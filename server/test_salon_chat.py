import asyncio
import os
import sys
from pathlib import Path

os.environ["DATABASE_URL"] = "sqlite:///:memory:"
os.environ["JWT_SECRET_KEY"] = "super-secret-key-at-least-32-characters-for-testing-sae-but3!"

sys.path.insert(0, str(Path(__file__).parent))

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import database
import models  # noqa: F401
import socket_handlers
from database import Base
from models.sessions import SessionGame, SessionUser
from models.user import User
from security import create_access_token, hash_password


class FakeSioServer:
    def __init__(self):
        self.events = {}
        self.sessions = {}
        self.emitted = []
        self.rooms = {}

    def event(self, fn):
        self.events[fn.__name__] = fn
        return fn

    async def save_session(self, sid, data):
        self.sessions[sid] = data

    async def get_session(self, sid):
        if sid not in self.sessions:
            raise KeyError(sid)
        return self.sessions[sid]

    async def enter_room(self, sid, room):
        self.rooms.setdefault(room, set()).add(sid)

    async def leave_room(self, sid, room):
        if room in self.rooms:
            self.rooms[room].discard(sid)

    async def emit(self, event_name, payload, room=None, to=None, skip_sid=None):
        self.emitted.append(
            {
                "event": event_name,
                "payload": payload,
                "room": room,
                "to": to,
                "skip_sid": skip_sid,
            }
        )


def setup_test_db():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    database.engine = engine
    database.SessionLocal = TestingSessionLocal
    socket_handlers.SessionLocal = TestingSessionLocal
    Base.metadata.create_all(bind=engine)
    return TestingSessionLocal


async def _run_chat_tests():
    socket_handlers.reset_socket_runtime_state()
    SessionLocal = setup_test_db()
    db = SessionLocal()

    alice = User(
        pseudo="alice",
        email="alice@test.fr",
        password_hash=hash_password("secret123"),
        role="player",
        banned_flag=False,
    )
    bob = User(
        pseudo="bob",
        email="bob@test.fr",
        password_hash=hash_password("secret123"),
        role="player",
        banned_flag=False,
    )
    outsider = User(
        pseudo="intrus",
        email="intrus@test.fr",
        password_hash=hash_password("secret123"),
        role="player",
        banned_flag=False,
    )
    db.add_all([alice, bob, outsider])
    db.flush()

    session = SessionGame(
        host_id=alice.user_id,
        status="waiting",
        invite_code="CHAT1234",
        max_players=4,
    )
    db.add(session)
    db.flush()

    db.add_all(
        [
            SessionUser(session_id=session.session_id, user_id=alice.user_id, role="host", connected_flag=False),
            SessionUser(session_id=session.session_id, user_id=bob.user_id, role="player", connected_flag=False),
        ]
    )
    db.commit()

    alice_id = alice.user_id
    bob_id = bob.user_id
    outsider_id = outsider.user_id
    session_id = session.session_id
    db.close()

    fake_sio = FakeSioServer()
    socket_handlers.register_socket_handlers(fake_sio)

    connect = fake_sio.events["connect"]
    join_room = fake_sio.events["join_room"]
    send_chat_message = fake_sio.events["send_chat_message"]
    leave_room = fake_sio.events["leave_room"]
    disconnect = fake_sio.events["disconnect"]

    token_alice = create_access_token({"sub": str(alice_id), "pseudo": "alice", "role": "player"})
    token_bob = create_access_token({"sub": str(bob_id), "pseudo": "bob", "role": "player"})
    token_outsider = create_access_token({"sub": str(outsider_id), "pseudo": "intrus", "role": "player"})

    # 1. Authentification
    assert await connect("sid-bad", {}, {}) is False
    assert await connect("sid-alice", {}, {"token": token_alice}) is True
    assert await connect("sid-bob", {}, {"token": token_bob}) is True
    assert await connect("sid-outsider", {}, {"token": token_outsider}) is True

    # 2. Intrus refusé sur join_room et send_chat_message
    outsider_join = await join_room("sid-outsider", {"session_id": session_id})
    assert outsider_join["success"] is False
    outsider_chat = await send_chat_message("sid-outsider", {"session_id": session_id, "text": "Coucou"})
    assert outsider_chat["success"] is False

    # 3. Alice et Bob rejoignent le salon
    alice_join = await join_room("sid-alice", {"session_id": session_id})
    assert alice_join["success"] is True
    assert alice_join["chat_history"] == []

    # 4. Alice envoie un message valide (le pseudo vient du serveur même si le client tente autre chose)
    empty_res = await send_chat_message("sid-alice", {"session_id": session_id, "text": "   "})
    assert empty_res["success"] is False

    too_long_res = await send_chat_message("sid-alice", {"session_id": session_id, "text": "x" * 401})
    assert too_long_res["success"] is False

    msg_res = await send_chat_message(
        "sid-alice",
        {"session_id": session_id, "text": "  Salut tout le monde !  ", "author": "Usurpateur"},
    )
    assert msg_res["success"] is True
    assert msg_res["message"]["author"] == "alice"
    assert msg_res["message"]["role"] == "host"
    assert msg_res["message"]["text"] == "Salut tout le monde !"

    chat_events = [e for e in fake_sio.emitted if e["event"] == "chat_message"]
    assert len(chat_events) == 1
    assert chat_events[0]["room"] == f"session:{session_id}"

    # 5. Bob rejoint ensuite et reçoit l'historique
    bob_join = await join_room("sid-bob", {"session_id": session_id})
    assert bob_join["success"] is True
    assert len(bob_join["chat_history"]) == 1
    assert bob_join["chat_history"][0]["text"] == "Salut tout le monde !"

    # 6. Anti-spam (5 messages max par fenêtre de 5s)
    for i in range(4):
        ok_res = await send_chat_message("sid-alice", {"session_id": session_id, "text": f"msg {i}"})
        assert ok_res["success"] is True
    spam_res = await send_chat_message("sid-alice", {"session_id": session_id, "text": "flood"})
    assert spam_res["success"] is False

    # 7. Multi-onglets : si Alice a un 2e onglet et ferme le 1er, elle reste connectée
    assert await connect("sid-alice-2", {}, {"token": token_alice}) is True
    await join_room("sid-alice-2", {"session_id": session_id})
    await disconnect("sid-alice")
    left_events_after_tab1 = [
        e for e in fake_sio.emitted
        if e["event"] == "player_left" and e["payload"]["user_id"] == alice_id
    ]
    assert len(left_events_after_tab1) == 0

    # Fermeture du 2e onglet -> player_left émis
    await leave_room("sid-alice-2", {"session_id": session_id})
    left_events_after_tab2 = [
        e for e in fake_sio.emitted
        if e["event"] == "player_left" and e["payload"]["user_id"] == alice_id
    ]
    assert len(left_events_after_tab2) == 1
    print("Tous les tests Socket.IO du chat multijoueur sont PASSES !")


if __name__ == "__main__":
    asyncio.run(_run_chat_tests())
