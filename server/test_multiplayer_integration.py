"""Suite de tests d'intégration multijoueur (FastAPI REST + Socket.IO temps réel).

Lance un véritable serveur Uvicorn (`main.socket_app`) sur un port éphémère local
avec une base SQLite isolée, puis exécute de vrais clients HTTP + WebSocket pour
valider l'authentification, les salons et les 3 jeux multijoueurs.
"""

from __future__ import annotations

import asyncio
import os
import socket
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path

_TMP_DIR = tempfile.TemporaryDirectory(prefix="sae_multi_int_", ignore_cleanup_errors=True)
_DB_FILE = Path(_TMP_DIR.name) / "multi_integration.db"

os.environ["DATABASE_URL"] = f"sqlite:///{_DB_FILE.as_posix()}"
os.environ["JWT_SECRET_KEY"] = "integration-secret-key-at-least-32-chars-sae-but3!"

_SERVER_DIR = Path(__file__).parent
if str(_SERVER_DIR) not in sys.path:
    sys.path.insert(0, str(_SERVER_DIR))

from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.dialects.postgresql import JSONB  # noqa: E402
from sqlalchemy.ext.compiler import compiles  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402


@compiles(JSONB, "sqlite")
def _compile_jsonb_sqlite(_type, _compiler, **_kw):
    return "JSON"


import uvicorn  # noqa: E402

import database  # noqa: E402
import main  # noqa: E402
import models  # noqa: F401, E402
import socket_handlers  # noqa: E402
from scripts.smoke_multiplayer import (  # noqa: E402
    SioConnectError,
    SioWsClient,
    SmokeAccount,
    http_json,
    register_and_login,
)


def _find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


class _ThreadedUvicornServer(uvicorn.Server):
    """Serveur Uvicorn exécutable hors thread principal (sans handlers de signaux)."""

    def install_signal_handlers(self) -> None:
        return


def _wait_for_port(
    host: str,
    port: int,
    thread_errors: list[BaseException],
    timeout: float = 8.0,
) -> None:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if thread_errors:
            raise RuntimeError(f"Erreur Uvicorn au démarrage: {thread_errors[0]!r}") from thread_errors[0]
        try:
            with socket.create_connection((host, port), timeout=0.25):
                return
        except OSError:
            time.sleep(0.05)
    raise RuntimeError(f"Le serveur Uvicorn n'a pas démarré sur {host}:{port} dans les temps.")


class TestMultiplayerIntegration(unittest.IsolatedAsyncioTestCase):
    """Tests d'intégration end-to-end multi-clients HTTP + WebSocket."""

    _server: _ThreadedUvicornServer
    _thread: threading.Thread
    base_url: str
    games_by_slug: dict[str, int]
    host_acc: SmokeAccount
    guest_acc: SmokeAccount

    @classmethod
    def setUpClass(cls) -> None:
        cls._prev_db_engine = database.engine
        cls._prev_db_session = database.SessionLocal
        cls._prev_main_engine = main.engine
        cls._prev_main_session = main.SessionLocal
        cls._prev_sio_session = socket_handlers.SessionLocal

        cls._engine = create_engine(
            f"sqlite:///{_DB_FILE.as_posix()}",
            connect_args={"check_same_thread": False},
        )
        cls._session_factory = sessionmaker(autocommit=False, autoflush=False, bind=cls._engine)
        database.engine = cls._engine
        database.SessionLocal = cls._session_factory
        main.engine = cls._engine
        main.SessionLocal = cls._session_factory
        socket_handlers.SessionLocal = cls._session_factory

        database.Base.metadata.create_all(bind=cls._engine)
        main._ensure_core_games_seeded({"modules", "games"})

        port = _find_free_port()
        cls.base_url = f"http://127.0.0.1:{port}"
        config = uvicorn.Config(
            main.socket_app,
            host="127.0.0.1",
            port=port,
            log_level="error",
            lifespan="on",
        )
        cls._server = _ThreadedUvicornServer(config)
        thread_errors: list[BaseException] = []

        def _run_server() -> None:
            try:
                cls._server.run()
            except BaseException as exc:
                thread_errors.append(exc)

        cls._thread = threading.Thread(target=_run_server, daemon=True)
        cls._thread.start()
        _wait_for_port("127.0.0.1", port, thread_errors)

        cls.host_acc = register_and_login(cls.base_url, "int_host")
        cls.guest_acc = register_and_login(cls.base_url, "int_guest")
        status, catalog = http_json(cls.base_url, "GET", "/api/sessions/games", token=cls.host_acc.token)
        if status != 200 or not isinstance(catalog, list):
            raise RuntimeError(f"Catalogue jeux indisponible: {status} {catalog}")
        cls.games_by_slug = {g["slug"]: int(g["game_id"]) for g in catalog if g.get("slug")}

    @classmethod
    def tearDownClass(cls) -> None:
        cls._server.should_exit = True
        cls._thread.join(timeout=5.0)
        cls._engine.dispose()
        database.engine = cls._prev_db_engine
        database.SessionLocal = cls._prev_db_session
        main.engine = cls._prev_main_engine
        main.SessionLocal = cls._prev_main_session
        socket_handlers.SessionLocal = cls._prev_sio_session
        _TMP_DIR.cleanup()

    async def _open_two_player_room(self) -> tuple[int, str, SioWsClient, SioWsClient]:
        st, sess = http_json(
            self.base_url,
            "POST",
            "/api/sessions",
            {"max_players": 4},
            token=self.host_acc.token,
        )
        self.assertIn(st, (200, 201))
        sid = int(sess["session_id"])
        code = str(sess["invite_code"])

        st_join, _ = http_json(
            self.base_url,
            "POST",
            "/api/sessions/join",
            {"invite_code": code},
            token=self.guest_acc.token,
        )
        self.assertEqual(st_join, 200)

        c_host = SioWsClient(self.base_url)
        c_guest = SioWsClient(self.base_url)
        await c_host.connect(self.host_acc.token)
        await c_guest.connect(self.guest_acc.token)
        await c_host.call("join_room", {"session_id": sid})
        await c_guest.call("join_room", {"session_id": sid})
        return sid, code, c_host, c_guest

    async def _cleanup_room(self, sid: int, c_host: SioWsClient, c_guest: SioWsClient) -> None:
        await c_guest.close()
        await c_host.close()
        http_json(self.base_url, "POST", f"/api/sessions/{sid}/leave", {}, token=self.guest_acc.token)
        http_json(self.base_url, "POST", f"/api/sessions/{sid}/leave", {}, token=self.host_acc.token)

    async def _select_and_launch(
        self,
        sid: int,
        slug: str,
        c_host: SioWsClient,
        c_guest: SioWsClient,
    ) -> dict:
        gid = self.games_by_slug[slug]
        st, _ = http_json(
            self.base_url,
            "PATCH",
            f"/api/sessions/{sid}/game",
            {"game_id": gid},
            token=self.host_acc.token,
        )
        self.assertEqual(st, 200)
        await c_host.emit("room_launch_game", {"session_id": sid})
        return await c_guest.wait_event("game_started", predicate=lambda d: d.get("slug") == slug)

    async def test_socket_rejects_missing_or_invalid_jwt(self) -> None:
        no_tok = SioWsClient(self.base_url)
        try:
            with self.assertRaises(SioConnectError):
                await no_tok.connect(token=None)
        finally:
            await no_tok.close()

        bad_tok = SioWsClient(self.base_url)
        try:
            with self.assertRaises(SioConnectError):
                await bad_tok.connect(token="not-a-valid-jwt")
        finally:
            await bad_tok.close()

    async def test_salon_lifecycle_chat_ready_and_return(self) -> None:
        sid, _code, c_host, c_guest = await self._open_two_player_room()
        try:
            await c_host.emit("room_chat_send", {"session_id": sid, "text": "Salut l'équipe"})
            chat_evt = await c_guest.wait_event("room_chat_message")
            self.assertEqual(chat_evt["text"], "Salut l'équipe")
            self.assertEqual(chat_evt["user_id"], self.host_acc.user_id)

            await c_guest.emit("room_ready_toggle", {"session_id": sid, "ready": True})
            state_evt = await c_host.wait_event(
                "room_state",
                predicate=lambda d: any(
                    p.get("user_id") == self.guest_acc.user_id and p.get("ready_flag")
                    for p in d.get("players", [])
                ),
            )
            self.assertEqual(len(state_evt["players"]), 2)

            started = await self._select_and_launch(sid, "plongee", c_host, c_guest)
            self.assertEqual(started["playerCount"], 2)
            self.assertTrue(bool(started.get("world_seed")))

            await c_host.emit("room_return_salon", {"session_id": sid})
            returned = await c_guest.wait_event("room_returned_salon")
            self.assertEqual(returned["session_id"], sid)

            st_get, detail = http_json(
                self.base_url,
                "GET",
                f"/api/sessions/{sid}",
                token=self.host_acc.token,
            )
            self.assertEqual(st_get, 200)
            self.assertEqual(detail["status"], "waiting")
        finally:
            await self._cleanup_room(sid, c_host, c_guest)

    async def test_ihm_clash_audit_pressure_and_reveal(self) -> None:
        sid, _code, c_host, c_guest = await self._open_two_player_room()
        try:
            started = await self._select_and_launch(sid, "ihm-clash", c_host, c_guest)
            self.assertEqual(started["slug"], "ihm-clash")

            await c_host.emit("ihm_start_round", {"session_id": sid, "roundIndex": 0, "deadlineMs": 12000})
            round_evt = await c_guest.wait_event("ihm_round_started")
            self.assertEqual(round_evt["roundIndex"], 0)

            await c_host.emit(
                "ihm_submit_answer",
                {
                    "session_id": sid,
                    "roundIndex": 0,
                    "choice": "A",
                    "isCorrect": True,
                    "elapsedMs": 900,
                    "scoreDelta": 250,
                },
            )
            voted = await c_guest.wait_event("ihm_player_voted")
            self.assertEqual(voted["user_id"], self.host_acc.user_id)

            pressure = await c_guest.wait_event("ihm_audit_pressure")
            self.assertEqual(pressure["remainingMs"], 6000)

            await c_guest.emit(
                "ihm_submit_answer",
                {
                    "session_id": sid,
                    "roundIndex": 0,
                    "choice": "C",
                    "isCorrect": False,
                    "elapsedMs": 1400,
                    "scoreDelta": 0,
                },
            )
            reveal = await c_host.wait_event("ihm_round_reveal")
            self.assertEqual(reveal["roundIndex"], 0)
            self.assertEqual(len(reveal["answers"]), 2)
        finally:
            await self._cleanup_room(sid, c_host, c_guest)

    async def test_plongee_movement_enemy_and_revive_relays(self) -> None:
        sid, _code, c_host, c_guest = await self._open_two_player_room()
        try:
            await self._select_and_launch(sid, "plongee", c_host, c_guest)

            await c_host.emit("player_move", {"session_id": sid, "x": 120, "y": 480, "vx": 5, "vy": -2})
            moved = await c_guest.wait_event(
                "player_moved",
                predicate=lambda d: d.get("user_id") == self.host_acc.user_id,
            )
            self.assertEqual(moved["pseudo"], self.host_acc.pseudo)
            self.assertEqual(moved["y"], 480)

            await c_host.emit("plongee_enemy_hit", {"session_id": sid, "enemyId": "m_1", "damage": 25})
            hit_evt = await c_guest.wait_event("plongee_enemy_hit")
            self.assertEqual(hit_evt["enemyId"], "m_1")

            await c_host.emit(
                "sync_enemies",
                {"session_id": sid, "enemies": [{"id": "z1_g0_0", "x": 310, "y": 420, "flipX": True, "hp": 28}]},
            )
            enemies_evt = await c_guest.wait_event("sync_enemies")
            self.assertEqual(enemies_evt["enemies"][0]["id"], "z1_g0_0")

            await c_host.emit(
                "plongee_enemy_respawn",
                {"session_id": sid, "enemyId": "z1_g0_0", "x": -1450, "y": 900},
            )
            respawn_evt = await c_guest.wait_event("plongee_enemy_respawn")
            self.assertEqual(respawn_evt["x"], -1450)

            await c_host.emit(
                "sync_barrel",
                {"session_id": sid, "barrelId": "b_1", "collectedBy": self.host_acc.user_id},
            )
            barrel_evt = await c_guest.wait_event("sync_barrel")
            self.assertEqual(barrel_evt["barrelId"], "b_1")

            await c_host.emit("plongee_player_revive", {"session_id": sid, "targetId": self.guest_acc.user_id})
            revive_evt = await c_guest.wait_event("plongee_player_revive")
            self.assertEqual(revive_evt["targetId"], self.guest_acc.user_id)
        finally:
            await self._cleanup_room(sid, c_host, c_guest)

    async def test_blackjack_betting_visible_hands_turns_and_next_round(self) -> None:
        sid, _code, c_host, c_guest = await self._open_two_player_room()
        try:
            started = await self._select_and_launch(sid, "blackjack", c_host, c_guest)
            self.assertEqual(started["slug"], "blackjack")
            self.assertEqual(started["route"], "/blackjack")

            requested = await c_host.call("blackjack_request_state", {"session_id": sid})
            self.assertTrue(requested["success"], requested)
            table = requested["state"]
            self.assertEqual(table["phase"], "betting")
            self.assertEqual(
                [player["user_id"] for player in table["players"]],
                [self.host_acc.user_id, self.guest_acc.user_id],
            )
            self.assertTrue(
                all(int(player.get("balance", 0)) == 0 for player in table["players"]),
                table["players"],
            )

            # Les comptes démarrent à 0 pièce : on crédite via l'API économie réelle.
            for account in (self.host_acc, self.guest_acc):
                status, payload = await asyncio.to_thread(
                    http_json,
                    self.base_url,
                    "POST",
                    "/api/games/economy/movements",
                    {"amount": 500, "reason": "game_reward"},
                    account.token,
                )
                self.assertEqual(status, 200, payload)

            requested = await c_host.call("blackjack_request_state", {"session_id": sid})
            self.assertTrue(requested["success"], requested)
            table = requested["state"]
            self.assertTrue(
                all(int(player.get("balance", 0)) == 500 for player in table["players"]),
                table["players"],
            )

            # La distribution attend la mise de chaque joueur connecté.
            host_bet = await c_host.call("blackjack_place_bet", {"session_id": sid, "amount": 10})
            self.assertTrue(host_bet["success"], host_bet)
            self.assertEqual(host_bet["state"]["phase"], "betting")
            host_view = next(
                player
                for player in host_bet["state"]["players"]
                if player["user_id"] == self.host_acc.user_id
            )
            self.assertEqual(host_view["bet"], 10)
            self.assertEqual(host_view["balance"], 490)

            seen_by_guest = await c_guest.wait_event(
                "blackjack_state",
                predicate=lambda d: any(
                    player.get("user_id") == self.host_acc.user_id
                    and player.get("bet") == 10
                    for player in d.get("players", [])
                ),
            )
            self.assertEqual(seen_by_guest["phase"], "betting")

            guest_bet = await c_guest.call("blackjack_place_bet", {"session_id": sid, "amount": 10})
            self.assertTrue(guest_bet["success"], guest_bet)
            table = guest_bet["state"]
            self.assertEqual(table["round"], 1)
            self.assertIn(table["phase"], ("playing", "finished"))

            # Toutes les mains sont publiques ; seule la carte cachée du croupier est masquée.
            if table["phase"] == "playing":
                self.assertTrue(table["dealer"]["hidden"])
                self.assertTrue(table["dealer"]["cards"][1].get("hidden"))
                for player in table["players"]:
                    self.assertGreaterEqual(len(player["cards"]), 2)
                    self.assertFalse(any(card.get("hidden") for card in player["cards"]))
                self.assertIn(
                    table["current_player_id"],
                    (self.host_acc.user_id, self.guest_acc.user_id),
                )
                if all(
                    player["status"] == "playing" for player in table["players"]
                ):
                    # Aucun blackjack naturel : le premier siège (l'hôte) commence.
                    self.assertEqual(table["current_player_id"], self.host_acc.user_id)

            # Les joueurs agissent chacun leur tour (si la manche n'est pas déjà réglée).
            guard = 0
            while table["phase"] == "playing" and guard < 10:
                guard += 1
                current = table["current_player_id"]
                self.assertIsNotNone(current)
                actor = c_host if current == self.host_acc.user_id else c_guest
                acted = await actor.call("blackjack_action", {"session_id": sid, "action": "stand"})
                self.assertTrue(acted["success"], acted)
                table = acted["state"]

            self.assertEqual(table["phase"], "finished")
            self.assertFalse(table["dealer"]["hidden"])
            self.assertGreaterEqual(len(table["dealer"]["cards"]), 2)
            for player in table["players"]:
                self.assertIn(
                    player["result"],
                    ("win", "loss", "push", "bust", "blackjack", "dealer-blackjack"),
                )
                self.assertEqual(player["delta"], player["payout"] - player["bet"])

            # Seul l'hôte peut relancer une manche, qui remet les mises à zéro.
            refused = await c_guest.call("blackjack_next_round", {"session_id": sid})
            self.assertFalse(refused["success"])
            self.assertIn("hôte", refused["error"])

            next_round = await c_host.call("blackjack_next_round", {"session_id": sid})
            self.assertTrue(next_round["success"], next_round)
            table = next_round["state"]
            self.assertEqual(table["phase"], "betting")
            self.assertEqual(table["round"], 1)
            for player in table["players"]:
                self.assertEqual(player["bet"], 0)
                self.assertEqual(player["cards"], [])
        finally:
            await self._cleanup_room(sid, c_host, c_guest)

    async def test_boss_final_sync_spectator_adware_and_squad_defeat(self) -> None:
        sid, _code, c_host, c_guest = await self._open_two_player_room()
        try:
            await self._select_and_launch(sid, "boss-final", c_host, c_guest)

            # Phase 1 : résultat + mise K.O. / spectateur + transition Phase 2
            await c_host.emit("boss_p1_result", {"session_id": sid, "seals": 1, "damage": 200, "scoreDelta": 150})
            p1_evt = await c_guest.wait_event("boss_p1_result")
            self.assertEqual(p1_evt["seals"], 1)

            await c_guest.emit("boss_player_status", {"session_id": sid, "status": "down", "phase": 1})
            status_evt = await c_host.wait_event("boss_player_status")
            self.assertEqual(status_evt["user_id"], self.guest_acc.user_id)
            self.assertEqual(status_evt["status"], "down")

            await c_host.emit("boss_phase_sync", {"session_id": sid, "phase": 2, "hp": 3000})
            phase_evt = await c_guest.wait_event("boss_phase_sync")
            self.assertEqual(phase_evt["phase"], 2)

            # Phase 2 : validation audit + piège adware ciblant obligatoirement un coéquipier
            await c_host.emit("boss_p2_result", {"session_id": sid, "success": True, "scoreDelta": 200})
            p2_evt = await c_guest.wait_event("boss_p2_result")
            self.assertTrue(p2_evt["success"])

            await c_host.emit("boss_adware_prank", {"session_id": sid, "durationMs": 5000})
            prank_evt = await c_guest.wait_event("boss_adware_prank")
            self.assertEqual(prank_evt["targetId"], str(self.guest_acc.user_id))

            # Phases 3-4 : balise, HP boss, défaite collective & restart synchronisé
            await c_host.emit("boss_beacon_hit", {"session_id": sid, "beaconId": "beacon_0", "damage": 400})
            beacon_evt = await c_guest.wait_event("boss_beacon_hit")
            self.assertEqual(beacon_evt["beaconId"], "beacon_0")

            await c_host.emit("sync_boss_state", {"session_id": sid, "phase": 4, "bossHp": 1200, "x": 450, "y": 260})
            boss_evt = await c_guest.wait_event("sync_boss_state")
            self.assertEqual(boss_evt["bossHp"], 1200)

            await c_host.emit("boss_squad_defeat", {"session_id": sid, "phase": 4, "score": 1100})
            defeat_evt = await c_guest.wait_event("boss_squad_defeat")
            self.assertEqual(defeat_evt["phase"], 4)

            await c_host.emit("boss_restart_sync", {"session_id": sid})
            restart_evt = await c_guest.wait_event("boss_restart_sync")
            self.assertEqual(restart_evt["user_id"], self.host_acc.user_id)
        finally:
            await self._cleanup_room(sid, c_host, c_guest)

    async def test_ihm_clash_reveals_when_other_player_disconnects(self) -> None:
        sid, _code, c_host, c_guest = await self._open_two_player_room()
        try:
            await self._select_and_launch(sid, "ihm-clash", c_host, c_guest)
            await c_host.emit("ihm_start_round", {"session_id": sid, "roundIndex": 0, "deadlineMs": 12000})
            await c_host.wait_event("ihm_round_started")

            await c_guest.close()
            left_evt = await c_host.wait_event(
                "player_left",
                predicate=lambda d: d.get("user_id") == self.guest_acc.user_id,
            )
            self.assertEqual(left_evt["user_id"], self.guest_acc.user_id)

            await c_host.emit(
                "ihm_submit_answer",
                {
                    "session_id": sid,
                    "roundIndex": 0,
                    "choice": "A",
                    "isCorrect": True,
                    "elapsedMs": 1100,
                    "scoreDelta": 200,
                },
            )
            reveal = await c_host.wait_event("ihm_round_reveal")
            self.assertEqual(reveal["roundIndex"], 0)
            self.assertEqual(len(reveal["answers"]), 1)
        finally:
            await self._cleanup_room(sid, c_host, c_guest)


if __name__ == "__main__":
    unittest.main()
