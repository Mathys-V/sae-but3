#!/usr/bin/env python3
"""Smoke test multijoueur temps réel (REST + Socket.IO WebSocket).

Peut être exécuté en local sur Docker (`http://localhost:8000`) ou contre une VM
configurée (`SMOKE_ALLOWED_HOSTS` + `--ca-bundle`), et expose `SioWsClient` / `http_json`
pour la suite de tests d'intégration CI.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import secrets
import ssl
import sys
import urllib.error
import urllib.request
from collections import deque
from dataclasses import dataclass
from typing import Any, Callable
from urllib.parse import urlparse, urlunparse

import websockets

_DEFAULT_ASYNC_TIMEOUT_SEC = 5.0
_DEFAULT_ALLOWED_HOSTS = frozenset({"localhost", "127.0.0.1", "::1", "evil-mescours.test"})


def _get_allowed_hosts() -> set[str]:
    extra = {
        h.strip().lower()
        for h in os.getenv("SMOKE_ALLOWED_HOSTS", "").split(",")
        if h.strip()
    }
    return set(_DEFAULT_ALLOWED_HOSTS) | extra


def _validate_target_url(base_url: str, path: str) -> str:
    """Valide le schéma, l'hôte autorisé et le chemin d'API pour prévenir tout SSRF."""
    parsed = urlparse(base_url.strip())
    if parsed.scheme not in ("http", "https"):
        raise ValueError(f"Schéma URL non autorisé: {parsed.scheme!r}")
    host = (parsed.hostname or "").lower()
    if host not in _get_allowed_hosts():
        raise ValueError(
            f"Hôte non autorisé pour le smoke test: {host!r} "
            "(ajoute-le via SMOKE_ALLOWED_HOSTS si nécessaire)."
        )
    if not path.startswith("/") or "://" in path or ".." in path:
        raise ValueError(f"Chemin API invalide: {path!r}")
    base_path = parsed.path.rstrip("/")
    return urlunparse((parsed.scheme, parsed.netloc, f"{base_path}{path}", "", "", ""))


def build_ssl_context(ca_bundle: str | None = None) -> ssl.SSLContext | None:
    """Construit un contexte SSL vérifié (optionnellement avec un fichier CA dédié)."""
    if not ca_bundle:
        return None
    return ssl.create_default_context(cafile=ca_bundle)


def http_to_ws_url(base_url: str, socketio_path: str = "/socket.io/") -> str:
    """Convertit une URL HTTP(S) de base en URL WebSocket Engine.IO v4."""
    validated = _validate_target_url(base_url, "/" + socketio_path.strip("/") + "/")
    parsed = urlparse(validated)
    ws_scheme = "wss" if parsed.scheme == "https" else "ws"
    return urlunparse((ws_scheme, parsed.netloc, parsed.path, "", "EIO=4&transport=websocket", ""))


def http_json(
    base_url: str,
    method: str,
    path: str,
    body: dict[str, Any] | None = None,
    token: str | None = None,
    ssl_ctx: ssl.SSLContext | None = None,
    timeout: float = 10.0,
) -> tuple[int, Any]:
    """Exécute une requête HTTP JSON avec la bibliothèque standard."""
    url = _validate_target_url(base_url, path)
    headers = {"Accept": "application/json"}
    data_bytes: bytes | None = None
    if body is not None:
        headers["Content-Type"] = "application/json"
        data_bytes = json.dumps(body).encode("utf-8")
    if token:
        headers["Authorization"] = f"Bearer {token}"

    req = urllib.request.Request(url, data=data_bytes, headers=headers, method=method.upper())
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=ssl_ctx) as resp:
            raw = resp.read().decode("utf-8")
            return resp.status, (json.loads(raw) if raw else None)
    except urllib.error.HTTPError as err:
        try:
            raw = err.read().decode("utf-8", errors="replace")
            try:
                parsed = json.loads(raw) if raw else None
            except json.JSONDecodeError:
                parsed = raw
            return err.code, parsed
        finally:
            err.close()


class SioConnectError(RuntimeError):
    """Erreur levée lors du refus de connexion Socket.IO (paquet 44)."""


class SioWsClient:
    """Client minimal Socket.IO v5 / Engine.IO v4 sur WebSocket pur (`websockets`)."""

    def __init__(self, base_url: str, ssl_ctx: ssl.SSLContext | None = None):
        self.ws_url = http_to_ws_url(base_url)
        self.ssl_ctx = ssl_ctx
        self._ws: Any = None
        self._reader_task: asyncio.Task[None] | None = None
        self._events: deque[tuple[str, Any]] = deque()
        self._event_notify = asyncio.Condition()
        self._ack_counter = 1
        self._pending_acks: dict[int, asyncio.Future[Any]] = {}
        self._connect_future: asyncio.Future[dict[str, Any]] | None = None
        self._closed = False

    async def connect(self, token: str | None = None) -> dict[str, Any]:
        """Ouvre le WebSocket, effectue le handshake Engine.IO puis Socket.IO."""
        connect_kwargs: dict[str, Any] = {
            "open_timeout": _DEFAULT_ASYNC_TIMEOUT_SEC,
            "ping_interval": None,
        }
        if self.ws_url.startswith("wss://") and self.ssl_ctx is not None:
            connect_kwargs["ssl"] = self.ssl_ctx

        self._ws = await websockets.connect(self.ws_url, **connect_kwargs)
        async with asyncio.timeout(_DEFAULT_ASYNC_TIMEOUT_SEC):
            raw_open = await self._ws.recv()
        if not isinstance(raw_open, str) or not raw_open.startswith("0"):
            raise RuntimeError(f"Handshake Engine.IO inattendu: {raw_open!r}")

        loop = asyncio.get_running_loop()
        self._connect_future = loop.create_future()
        self._closed = False
        self._reader_task = asyncio.create_task(self._read_loop())

        auth_payload = {"token": token} if token else {}
        await self._ws.send(f"40{json.dumps(auth_payload)}")
        async with asyncio.timeout(_DEFAULT_ASYNC_TIMEOUT_SEC):
            return await self._connect_future

    async def _read_loop(self) -> None:
        try:
            async for raw in self._ws:
                if not isinstance(raw, str):
                    continue
                await self._dispatch_packet(raw)
        except websockets.ConnectionClosed:
            pass
        finally:
            self._closed = True
            if self._connect_future and not self._connect_future.done():
                self._connect_future.set_exception(SioConnectError("Connexion fermée avant handshake."))
            async with self._event_notify:
                self._event_notify.notify_all()

    async def _dispatch_packet(self, raw: str) -> None:
        if raw == "2":
            await self._ws.send("3")
            return
        if raw.startswith("40"):
            payload = json.loads(raw[2:]) if len(raw) > 2 else {}
            if self._connect_future and not self._connect_future.done():
                self._connect_future.set_result(payload)
            return
        if raw.startswith("44"):
            detail = raw[2:] or "Connexion Socket.IO refusée"
            if self._connect_future and not self._connect_future.done():
                self._connect_future.set_exception(SioConnectError(detail))
            return
        if raw.startswith("42"):
            await self._handle_event_packet(raw[2:])
            return
        if raw.startswith("43"):
            self._handle_ack_packet(raw[2:])

    async def _handle_event_packet(self, body: str) -> None:
        parsed = json.loads(body)
        if not isinstance(parsed, list) or not parsed:
            return
        event_name = str(parsed[0])
        payload = parsed[1] if len(parsed) > 1 else None
        async with self._event_notify:
            self._events.append((event_name, payload))
            self._event_notify.notify_all()

    def _handle_ack_packet(self, body: str) -> None:
        idx = 0
        while idx < len(body) and body[idx].isdigit():
            idx += 1
        if idx == 0:
            return
        ack_id = int(body[:idx])
        args = json.loads(body[idx:]) if idx < len(body) else []
        fut = self._pending_acks.pop(ack_id, None)
        if fut and not fut.done():
            fut.set_result(args[0] if isinstance(args, list) and len(args) == 1 else args)

    async def emit(self, event: str, data: Any = None) -> None:
        """Émet un événement Socket.IO sans accusé de réception."""
        frame = json.dumps([event] if data is None else [event, data])
        await self._ws.send(f"42{frame}")

    async def call(self, event: str, data: Any = None) -> Any:
        """Émet un événement Socket.IO avec accusé de réception (`42<id>...`)."""
        ack_id = self._ack_counter
        self._ack_counter += 1
        loop = asyncio.get_running_loop()
        fut: asyncio.Future[Any] = loop.create_future()
        self._pending_acks[ack_id] = fut
        frame = json.dumps([event] if data is None else [event, data])
        await self._ws.send(f"42{ack_id}{frame}")
        async with asyncio.timeout(_DEFAULT_ASYNC_TIMEOUT_SEC):
            return await fut

    def _pop_matching_event(
        self,
        event: str,
        predicate: Callable[[Any], bool] | None,
    ) -> tuple[bool, Any]:
        for idx, (ev_name, payload) in enumerate(self._events):
            if ev_name != event:
                continue
            if predicate is None or predicate(payload):
                del self._events[idx]
                return True, payload
        return False, None

    async def wait_event(
        self,
        event: str,
        predicate: Callable[[Any], bool] | None = None,
    ) -> Any:
        """Attend un événement Socket.IO correspondant (sans perdre les autres messages)."""
        try:
            async with asyncio.timeout(_DEFAULT_ASYNC_TIMEOUT_SEC):
                async with self._event_notify:
                    while True:
                        found, payload = self._pop_matching_event(event, predicate)
                        if found:
                            return payload
                        if self._closed:
                            raise TimeoutError(f"Socket fermé en attendant l'événement {event!r}")
                        await self._event_notify.wait()
        except TimeoutError as exc:
            raise TimeoutError(f"Timeout en attendant l'événement {event!r}") from exc

    async def close(self) -> None:
        """Ferme proprement la connexion WebSocket."""
        self._closed = True
        if self._ws is not None:
            try:
                await self._ws.send("41")
            except Exception:
                pass
            await self._ws.close()
        if self._reader_task is not None:
            self._reader_task.cancel()
            await asyncio.gather(self._reader_task, return_exceptions=True)


@dataclass
class SmokeAccount:
    """Compte temporaire authentifié pour le smoke test."""

    user_id: int
    pseudo: str
    token: str


def register_and_login(
    base_url: str,
    prefix: str,
    ssl_ctx: ssl.SSLContext | None = None,
) -> SmokeAccount:
    """Crée un compte de test unique et récupère son jeton JWT."""
    suffix = secrets.token_hex(4)
    pseudo = f"{prefix}_{suffix}"
    email = f"{pseudo}@smoke.evil.local"
    password = f"SmokePass!{suffix}"

    status, reg = http_json(
        base_url,
        "POST",
        "/api/auth/register",
        {"pseudo": pseudo, "email": email, "password": password},
        ssl_ctx=ssl_ctx,
    )
    if status != 201:
        raise RuntimeError(f"Échec register ({status}): {reg}")

    status, tok = http_json(
        base_url,
        "POST",
        "/api/auth/login",
        {"pseudo": pseudo, "password": password},
        ssl_ctx=ssl_ctx,
    )
    if status != 200 or not isinstance(tok, dict) or not tok.get("access_token"):
        raise RuntimeError(f"Échec login ({status}): {tok}")

    return SmokeAccount(user_id=int(tok["user_id"]), pseudo=pseudo, token=tok["access_token"])


def _find_game_id(games: list[dict[str, Any]], slug: str) -> int:
    for g in games:
        if g.get("slug") == slug:
            return int(g["game_id"])
    raise RuntimeError(f"Jeu multijoueur introuvable pour le slug {slug!r}: {games}")


async def _verify_ihm_smoke(
    base_url: str,
    sid: int,
    ihm_id: int,
    host_acc: SmokeAccount,
    c_host: SioWsClient,
    c_guest: SioWsClient,
    ssl_ctx: ssl.SSLContext | None,
) -> None:
    http_json(
        base_url,
        "PATCH",
        f"/api/sessions/{sid}/game",
        {"game_id": ihm_id},
        token=host_acc.token,
        ssl_ctx=ssl_ctx,
    )
    await c_host.emit("room_launch_game", {"session_id": sid})
    started_ihm = await c_guest.wait_event("game_started", predicate=lambda d: d.get("slug") == "ihm-clash")
    if not started_ihm.get("world_seed"):
        raise RuntimeError(f"world_seed manquant sur IHM: {started_ihm}")
    await c_host.emit("ihm_start_round", {"session_id": sid, "roundIndex": 0, "deadlineMs": 12000})
    await c_guest.wait_event("ihm_round_started")
    await c_host.emit(
        "ihm_submit_answer",
        {"session_id": sid, "roundIndex": 0, "choice": "A", "isCorrect": True, "elapsedMs": 1000, "scoreDelta": 200},
    )
    await c_guest.wait_event("ihm_audit_pressure")
    await c_guest.emit(
        "ihm_submit_answer",
        {"session_id": sid, "roundIndex": 0, "choice": "B", "isCorrect": False, "elapsedMs": 1500, "scoreDelta": 0},
    )
    await c_host.wait_event("ihm_round_reveal")
    await c_host.emit("room_return_salon", {"session_id": sid})
    await c_guest.wait_event("room_returned_salon")
    print("[SMOKE] 5/7 Relais IHM Clash (manche + Audit Pressure + reveal) OK")


async def _verify_plongee_smoke(
    base_url: str,
    sid: int,
    plongee_id: int,
    host_acc: SmokeAccount,
    c_host: SioWsClient,
    c_guest: SioWsClient,
    ssl_ctx: ssl.SSLContext | None,
) -> None:
    http_json(
        base_url,
        "PATCH",
        f"/api/sessions/{sid}/game",
        {"game_id": plongee_id},
        token=host_acc.token,
        ssl_ctx=ssl_ctx,
    )
    await c_host.emit("room_launch_game", {"session_id": sid})
    await c_guest.wait_event("game_started", predicate=lambda d: d.get("slug") == "plongee")
    await c_host.emit("player_move", {"session_id": sid, "x": 140, "y": 320, "vx": 10, "vy": 0})
    moved = await c_guest.wait_event("player_moved", predicate=lambda d: d.get("user_id") == host_acc.user_id)
    if moved.get("x") != 140:
        raise RuntimeError(f"player_move inattendu: {moved}")
    await c_host.emit("plongee_enemy_hit", {"session_id": sid, "enemyId": "smk_shark_1", "damage": 20})
    await c_guest.wait_event("plongee_enemy_hit")
    await c_host.emit("room_return_salon", {"session_id": sid})
    await c_guest.wait_event("room_returned_salon")
    print("[SMOKE] 6/7 Relais L'Odyssée (positions + combat) OK")


async def _verify_boss_smoke(
    base_url: str,
    sid: int,
    boss_id: int,
    host_acc: SmokeAccount,
    guest_acc: SmokeAccount,
    c_host: SioWsClient,
    c_guest: SioWsClient,
    ssl_ctx: ssl.SSLContext | None,
) -> None:
    http_json(
        base_url,
        "PATCH",
        f"/api/sessions/{sid}/game",
        {"game_id": boss_id},
        token=host_acc.token,
        ssl_ctx=ssl_ctx,
    )
    await c_host.emit("room_launch_game", {"session_id": sid})
    await c_guest.wait_event("game_started", predicate=lambda d: d.get("slug") == "boss-final")
    await c_host.emit("boss_player_status", {"session_id": sid, "status": "down", "phase": 1})
    await c_guest.wait_event("boss_player_status", predicate=lambda d: d.get("status") == "down")
    await c_host.emit("boss_adware_prank", {"session_id": sid, "durationMs": 4000})
    prank = await c_guest.wait_event("boss_adware_prank")
    if prank.get("targetId") != str(guest_acc.user_id):
        raise RuntimeError(f"targetId adware incorrect: {prank}")
    await c_host.emit("boss_squad_defeat", {"session_id": sid, "phase": 1, "score": 500})
    await c_guest.wait_event("boss_squad_defeat")
    await c_host.emit("room_return_salon", {"session_id": sid})
    await c_guest.wait_event("room_returned_salon")
    print("[SMOKE] 7/7 Relais Boss Final (spec, adware, échec collectif) OK")


async def _run_smoke_async(base_url: str, ca_bundle: str | None) -> None:
    ssl_ctx = build_ssl_context(ca_bundle)
    print(f"[SMOKE] Cible : {base_url}")

    host_acc = register_and_login(base_url, "smk_host", ssl_ctx)
    guest_acc = register_and_login(base_url, "smk_guest", ssl_ctx)
    print(f"[SMOKE] 1/7 Comptes prêts : {host_acc.pseudo} & {guest_acc.pseudo}")

    unauth = SioWsClient(base_url, ssl_ctx)
    try:
        await unauth.connect(token=None)
        raise RuntimeError("Une connexion sans JWT aurait dû être refusée !")
    except SioConnectError:
        print("[SMOKE] 2/7 Rejet WebSocket sans JWT confirmé")
    finally:
        await unauth.close()

    st, sess = http_json(
        base_url,
        "POST",
        "/api/sessions",
        {"max_players": 4},
        token=host_acc.token,
        ssl_ctx=ssl_ctx,
    )
    if st not in (200, 201):
        raise RuntimeError(f"Échec POST /api/sessions ({st}): {sess}")
    sid = int(sess["session_id"])
    invite_code = sess["invite_code"]

    st, _ = http_json(
        base_url,
        "POST",
        "/api/sessions/join",
        {"invite_code": invite_code},
        token=guest_acc.token,
        ssl_ctx=ssl_ctx,
    )
    if st != 200:
        raise RuntimeError(f"Échec POST /api/sessions/join ({st})")

    st, games = http_json(base_url, "GET", "/api/sessions/games", token=host_acc.token, ssl_ctx=ssl_ctx)
    if st != 200 or not isinstance(games, list):
        raise RuntimeError(f"Échec GET /api/sessions/games ({st}): {games}")
    ihm_id = _find_game_id(games, "ihm-clash")
    plongee_id = _find_game_id(games, "plongee")
    boss_id = _find_game_id(games, "boss-final")
    print(f"[SMOKE] 3/7 Salon #{sid} ({invite_code}) rejoint par 2 joueurs")

    c_host = SioWsClient(base_url, ssl_ctx)
    c_guest = SioWsClient(base_url, ssl_ctx)
    try:
        await c_host.connect(host_acc.token)
        await c_guest.connect(guest_acc.token)
        await c_host.call("join_room", {"session_id": sid})
        await c_guest.call("join_room", {"session_id": sid})

        await c_host.emit("room_chat_send", {"session_id": sid, "text": "Smoke test multi!"})
        msg = await c_guest.wait_event("room_chat_message")
        if msg.get("text") != "Smoke test multi!":
            raise RuntimeError(f"Chat inattendu: {msg}")
        await c_guest.emit("room_ready_toggle", {"session_id": sid, "ready": True})
        await c_host.wait_event(
            "room_state",
            predicate=lambda d: any(
                p.get("user_id") == guest_acc.user_id and p.get("ready_flag") for p in d.get("players", [])
            ),
        )
        print("[SMOKE] 4/7 WebSockets connectés, chat & statut prêt synchronisés")

        await _verify_ihm_smoke(base_url, sid, ihm_id, host_acc, c_host, c_guest, ssl_ctx)
        await _verify_plongee_smoke(base_url, sid, plongee_id, host_acc, c_host, c_guest, ssl_ctx)
        await _verify_boss_smoke(base_url, sid, boss_id, host_acc, guest_acc, c_host, c_guest, ssl_ctx)
    finally:
        await c_host.close()
        await c_guest.close()
        http_json(base_url, "POST", f"/api/sessions/{sid}/leave", {}, token=guest_acc.token, ssl_ctx=ssl_ctx)
        http_json(base_url, "POST", f"/api/sessions/{sid}/leave", {}, token=host_acc.token, ssl_ctx=ssl_ctx)

    print("[SMOKE] SUCCÈS TOTAL — Tous les flux multijoueurs sont opérationnels.")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Smoke test multijoueur REST + Socket.IO")
    parser.add_argument("--url", default="http://localhost:8000", help="URL de base du backend/reverse-proxy")
    parser.add_argument("--ca-bundle", default=None, help="Chemin vers un certificat CA de confiance pour HTTPS")
    args = parser.parse_args(argv)

    try:
        asyncio.run(_run_smoke_async(args.url, args.ca_bundle))
        return 0
    except Exception as exc:
        print(f"[SMOKE] ÉCHEC : {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
