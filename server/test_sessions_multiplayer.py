import os
import sys
import unittest
from pathlib import Path

os.environ["DATABASE_URL"] = "sqlite:///:memory:"
os.environ["JWT_SECRET_KEY"] = "super-secret-key-at-least-32-characters-for-testing-sae-but3!"

sys.path.insert(0, str(Path(__file__).parent))

from fastapi import HTTPException  # noqa: E402
from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.dialects.postgresql import JSONB  # noqa: E402
from sqlalchemy.ext.compiler import compiles  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402

import database  # noqa: E402
from database import Base  # noqa: E402
from models.games import Game  # noqa: E402
from models.progression import Module  # noqa: E402
from models.sessions import SessionGame  # noqa: E402
from models.user import User, UserProfile  # noqa: E402
from routers.sessions import (  # noqa: E402
    create_session,
    get_current_session,
    get_multiplayer_games,
    get_session,
    join_session,
    leave_session,
    normalize_avatar_id,
    reset_session_in_db,
    resolve_game_slug,
    select_session_game,
    start_session_in_db,
)
from schemas.sessions import (  # noqa: E402
    CreateSessionRequest,
    JoinSessionRequest,
    SelectSessionGameRequest,
)
from socket_game_handlers import (  # noqa: E402
    append_chat_message,
    build_ihm_reveal,
    init_ihm_round,
    pick_random_teammate_id,
    record_ihm_answer,
)


@compiles(JSONB, "sqlite")
def _compile_jsonb_for_sqlite(_type, _compiler, **_kw):
    return "JSON"

test_engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)
database.engine = test_engine
database.SessionLocal = TestingSessionLocal
Base.metadata.create_all(bind=test_engine)


class TestSessionsAndMultiplayer(unittest.TestCase):
    def setUp(self):
        Base.metadata.drop_all(bind=test_engine)
        Base.metadata.create_all(bind=test_engine)
        self.db = TestingSessionLocal()

        self.host = User(pseudo="AliceHost", email="alice@etu.fr", password_hash="hash")
        self.guest = User(pseudo="BobAlly", email="bob@etu.fr", password_hash="hash")
        self.db.add_all([self.host, self.guest])
        self.db.flush()

        self.db.add(UserProfile(user_id=self.host.user_id, avatar_url="Icon4"))
        self.db.add(UserProfile(user_id=self.guest.user_id, avatar_url="Icon9"))

        mod = Module(name="R5.A.06 : Prog", description="desc", cursus_year=3)
        self.db.add(mod)
        self.db.flush()

        self.g_plongee = Game(
            module_id=mod.module_id,
            name="L'Odyssée (R5.A.06)",
            data={},
            difficulty="hard",
            multiplayer_flag=True,
            min_players=2,
            max_players=4,
            active_flag=True,
        )
        self.g_ihm = Game(
            module_id=mod.module_id,
            name="L'Oeil Critique (R3.01)",
            data={},
            difficulty="medium",
            multiplayer_flag=True,
            min_players=2,
            max_players=4,
            active_flag=True,
        )
        self.g_boss = Game(
            module_id=mod.module_id,
            name="Boss Final — Le Doyen 404",
            data={},
            difficulty="hard",
            multiplayer_flag=True,
            min_players=2,
            max_players=4,
            active_flag=True,
        )
        self.db.add_all([self.g_plongee, self.g_ihm, self.g_boss])
        self.db.commit()

    def tearDown(self):
        self.db.close()

    def test_resolve_game_slugs(self):
        self.assertEqual(resolve_game_slug(self.g_plongee), ("plongee", "/evil/jeux/plongee"))
        self.assertEqual(resolve_game_slug(self.g_ihm), ("ihm-clash", "/evil/jeux/ihm-clash"))
        self.assertEqual(resolve_game_slug(self.g_boss), ("boss-final", "/evil/jeux/boss-final"))

    def test_games_endpoint_includes_slug_and_route(self):
        games = get_multiplayer_games(db=self.db, current_user=self.host)
        self.assertEqual(len(games), 3)
        slugs = {g["slug"] for g in games}
        self.assertIn("plongee", slugs)
        self.assertIn("ihm-clash", slugs)
        self.assertIn("boss-final", slugs)

    def test_session_lifecycle_start_and_reset(self):
        created = create_session(CreateSessionRequest(max_players=4), self.db, self.host)
        sid = created["session_id"]
        code = created["invite_code"]
        self.assertEqual(created["players"][0]["avatar"], "Icon4")

        select_session_game(sid, SelectSessionGameRequest(game_id=self.g_boss.game_id), self.db, self.host)

        # Un seul joueur -> refus si demo_solo=False
        with self.assertRaises(HTTPException) as ctx:
            start_session_in_db(self.db, sid, self.host.user_id, demo_solo=False)
        self.assertEqual(ctx.exception.status_code, 409)

        # Deuxième joueur rejoint
        joined = join_session(JoinSessionRequest(invite_code=code), self.db, self.guest)
        self.assertEqual(len(joined["players"]), 2)

        started = start_session_in_db(self.db, sid, self.host.user_id)
        self.assertEqual(started["status"], "in_progress")
        self.assertEqual(started["game_slug"], "boss-final")
        self.assertTrue(isinstance(started["world_seed"], int))

        db_session = self.db.query(SessionGame).filter(SessionGame.session_id == sid).first()
        self.assertEqual(db_session.status, "in_progress")

        reset_res = reset_session_in_db(self.db, sid, self.host.user_id)
        self.assertEqual(reset_res["status"], "waiting")
        self.assertIsNone(reset_res["world_seed"])

    def test_socket_chat_and_adware_target(self):
        rt = {}
        ident = {"user_id": 10, "pseudo": "Alice", "avatar": "Icon2", "rooms": [5]}
        msg = append_chat_message(rt, 5, ident, "  Salut l'équipe !  ")
        self.assertIsNotNone(msg)
        self.assertEqual(msg["text"], "Salut l'équipe !")

        target = pick_random_teammate_id([{"user_id": 10}, {"user_id": 22}], 10)
        self.assertEqual(target, "22")
        self.assertIsNone(pick_random_teammate_id([{"user_id": 10}], 10))

    def test_ihm_audit_pressure_and_reveal(self):
        rt = {}
        init_ihm_round(rt, 7, 12, 12000)  # Manche 13 (sprint x1.5)
        alice = {"user_id": 1, "pseudo": "Alice", "avatar": "Icon1"}
        bob = {"user_id": 2, "pseudo": "Bob", "avatar": "Icon2"}

        # Bob clique trop vite et se trompe -> -40, pas de Pression d'Audit
        res_bob = record_ihm_answer(
            rt,
            7,
            bob,
            {"roundIndex": 12, "choice": "B", "isCorrect": False, "scoreDelta": -40, "elapsedMs": 1200},
            ["1", "2"],
        )
        self.assertFalse(res_bob["ignored"])
        self.assertIsNone(res_bob["pressure_event"])
        self.assertIsNone(res_bob["reveal_payload"])

        # Vote en double refusé
        dup_bob = record_ihm_answer(
            rt,
            7,
            bob,
            {"roundIndex": 12, "choice": "A", "isCorrect": True, "scoreDelta": 150, "elapsedMs": 1500},
            ["1", "2"],
        )
        self.assertTrue(dup_bob["ignored"])

        # Alice répond juste -> Premier Œil (+35 * 1.5 = +53 en Sprint), Pression 6000ms + Révélation auto
        res_alice = record_ihm_answer(
            rt,
            7,
            alice,
            {"roundIndex": 12, "choice": "A", "isCorrect": True, "scoreDelta": 200, "elapsedMs": 3200},
            ["1", "2"],
        )
        self.assertIsNotNone(res_alice["pressure_event"])
        self.assertEqual(res_alice["pressure_event"]["remainingMs"], 6000)
        self.assertIsNotNone(res_alice["reveal_payload"])
        self.assertEqual(res_alice["reveal_payload"]["standings"][0]["pseudo"], "Alice")
        self.assertIsNone(build_ihm_reveal(rt[7]["ihm_match"]))

    def test_normalize_avatar_id_handles_legacy_paths(self):
        self.assertEqual(normalize_avatar_id("/assets/avatars/prof.png", "admin"), "Icon48")
        self.assertEqual(normalize_avatar_id("/assets/avatars/alice.png", "player"), "Icon1")
        self.assertEqual(normalize_avatar_id("Icon12.png", "player"), "Icon12")
        self.assertEqual(normalize_avatar_id("Icon48", "player"), "Icon48")
        self.assertEqual(normalize_avatar_id(None, "admin"), "Icon48")

    def test_get_current_session_and_auto_leave_previous(self):
        empty_curr = get_current_session(db=self.db, current_user=self.host)
        self.assertIsNone(empty_curr["session"])

        s1 = create_session(CreateSessionRequest(max_players=4), self.db, self.host)
        sid1 = s1["session_id"]
        join_session(JoinSessionRequest(invite_code=s1["invite_code"]), self.db, self.guest)

        host_curr = get_current_session(db=self.db, current_user=self.host)
        self.assertEqual(host_curr["session"]["session_id"], sid1)

        s2 = create_session(CreateSessionRequest(max_players=4), self.db, self.host)
        sid2 = s2["session_id"]
        self.assertNotEqual(sid1, sid2)

        host_curr_after = get_current_session(db=self.db, current_user=self.host)
        self.assertEqual(host_curr_after["session"]["session_id"], sid2)

        s1_after_host_switch = get_session(sid1, db=self.db, current_user=self.guest)
        self.assertEqual(s1_after_host_switch["host_id"], self.guest.user_id)
        self.assertEqual(len(s1_after_host_switch["players"]), 1)

        s3 = create_session(CreateSessionRequest(max_players=4), self.db, self.guest)
        sid3 = s3["session_id"]
        s1_db = self.db.query(SessionGame).filter(SessionGame.session_id == sid1).first()
        self.assertEqual(s1_db.status, "finished")

        leave_session(sid3, db=self.db, current_user=self.guest)
        guest_after_leave = get_current_session(db=self.db, current_user=self.guest)
        self.assertIsNone(guest_after_leave["session"])

        leave_session(sid2, db=self.db, current_user=self.host)


if __name__ == "__main__":
    unittest.main()
