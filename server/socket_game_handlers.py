"""Helpers d'état temps réel pour les salons Socket.IO et les mini-jeux."""

import secrets
from datetime import datetime, timezone

MAX_CHAT_HISTORY = 50
MAX_CHAT_LEN = 400
IHM_PRESSURE_REMAINING_MS = 6000
IHM_FIRST_EYE_BONUS = 35


def get_or_create_runtime(runtime_map: dict[int, dict], session_id: int) -> dict:
    """Retourne l'état runtime en mémoire pour un salon donné."""
    if session_id not in runtime_map:
        runtime_map[session_id] = {
            "chat": [],
            "ihm_match": None,
            "boss_state": None,
            "blackjack_table": None,
        }
    return runtime_map[session_id]


def resolve_target_session(identity: dict, data: dict | None) -> int | None:
    """Résout le session_id cible vérifié parmi les rooms rejointes par ce socket."""
    rooms = identity.get("rooms") or []
    raw_sid = data.get("session_id") if isinstance(data, dict) else None
    if raw_sid is not None:
        try:
            parsed = int(raw_sid)
            return parsed if parsed in rooms else None
        except (TypeError, ValueError):
            return None
    return rooms[0] if len(rooms) == 1 else None


def append_chat_message(
    runtime_map: dict[int, dict],
    session_id: int,
    identity: dict,
    raw_text: str,
) -> dict | None:
    """Valide, formate et stocke un message dans l'historique du salon."""
    if not isinstance(raw_text, str):
        return None
    cleaned = raw_text.strip()[:MAX_CHAT_LEN]
    if not cleaned:
        return None

    rt = get_or_create_runtime(runtime_map, session_id)
    now = datetime.now(timezone.utc)
    msg = {
        "id": f"{int(now.timestamp() * 1000)}-{secrets.token_hex(3)}",
        "user_id": identity["user_id"],
        "author": identity["pseudo"],
        "avatar": identity.get("avatar") or "Icon1",
        "text": cleaned,
        "time": now.strftime("%H:%M"),
    }
    rt["chat"].append(msg)
    if len(rt["chat"]) > MAX_CHAT_HISTORY:
        rt["chat"] = rt["chat"][-MAX_CHAT_HISTORY:]
    return msg


def reset_match_runtime(runtime_map: dict[int, dict], session_id: int) -> None:
    """Réinitialise l'état temporaire des parties en cours dans la room."""
    rt = get_or_create_runtime(runtime_map, session_id)
    rt["ihm_match"] = None
    rt["boss_state"] = None
    rt["blackjack_table"] = None


def pick_random_teammate_id(
    players: list[dict],
    sender_user_id: int,
    rng: secrets.SystemRandom | None = None,
) -> str | None:
    """Sélectionne aléatoirement 1 coéquipier distinct de l'émetteur."""
    candidates = [
        str(p["user_id"])
        for p in players
        if int(p["user_id"]) != int(sender_user_id)
    ]
    if not candidates:
        return None
    chooser = rng or secrets.SystemRandom()
    return chooser.choice(candidates)


def init_ihm_round(
    runtime_map: dict[int, dict],
    session_id: int,
    round_index: int,
    deadline_ms: int = 12000,
) -> dict:
    """Initialise ou conserve la manche IHM active sans écraser une manche identique."""
    rt = get_or_create_runtime(runtime_map, session_id)
    existing = rt.get("ihm_match")
    scores = dict(existing.get("scores", {})) if isinstance(existing, dict) else {}
    stats = dict(existing.get("stats", {})) if isinstance(existing, dict) else {}

    if (
        isinstance(existing, dict)
        and existing.get("round_index") == round_index
        and not existing.get("revealed")
    ):
        return existing

    match_state = {
        "round_index": round_index,
        "deadline_ms": deadline_ms,
        "pressure_triggered": False,
        "first_solver_id": None,
        "revealed": False,
        "answers": {},
        "scores": scores,
        "stats": stats,
    }
    rt["ihm_match"] = match_state
    return match_state


def _update_player_stat(
    stats: dict[str, dict],
    uid: str,
    pseudo: str,
    avatar: str,
    elapsed_ms: int,
) -> None:
    prev = stats.get(uid, {"pseudo": pseudo, "avatar": avatar, "totalMs": 0, "count": 0})
    stats[uid] = {
        "pseudo": pseudo,
        "avatar": avatar,
        "totalMs": prev["totalMs"] + max(0, int(elapsed_ms or 0)),
        "count": prev["count"] + 1,
    }


def record_ihm_answer(
    runtime_map: dict[int, dict],
    session_id: int,
    identity: dict,
    payload: dict,
    active_player_ids: list[str],
) -> dict:
    """Enregistre la réponse secrète d'un joueur et gère Pression d'Audit + Révélation."""
    rt = get_or_create_runtime(runtime_map, session_id)
    round_index = int(payload.get("roundIndex", 0))
    match_state = rt.get("ihm_match")
    if not match_state or match_state.get("round_index") != round_index:
        match_state = init_ihm_round(runtime_map, session_id, round_index)

    if match_state["revealed"]:
        return {"ignored": True}

    uid = str(identity["user_id"])
    if uid in match_state["answers"]:
        return {"ignored": True}

    is_correct = bool(payload.get("isCorrect"))
    is_timeout = bool(payload.get("isTimeout"))
    elapsed_ms = int(payload.get("elapsedMs", 12000))
    used_hint = bool(payload.get("usedHint"))
    base_delta = int(payload.get("scoreDelta", 0))
    streak = int(payload.get("newStreak", 0))

    pressure_event = None
    first_bonus = 0
    if is_correct and not match_state["pressure_triggered"]:
        match_state["pressure_triggered"] = True
        match_state["first_solver_id"] = uid
        first_bonus = round(IHM_FIRST_EYE_BONUS * (1.5 if round_index >= 12 else 1))
        pressure_event = {
            "roundIndex": round_index,
            "triggeredBy": identity["pseudo"],
            "triggeredById": uid,
            "firstEyeBonus": first_bonus,
            "remainingMs": IHM_PRESSURE_REMAINING_MS,
        }

    final_delta = base_delta + first_bonus
    prev_score = int(match_state["scores"].get(uid, 0))
    new_score = max(0, prev_score + final_delta)
    match_state["scores"][uid] = new_score
    _update_player_stat(
        match_state["stats"],
        uid,
        identity["pseudo"],
        identity.get("avatar") or "Icon1",
        elapsed_ms,
    )

    match_state["answers"][uid] = {
        "user_id": identity["user_id"],
        "id": uid,
        "pseudo": identity["pseudo"],
        "avatar": identity.get("avatar") or "Icon1",
        "choice": payload.get("choice"),
        "isCorrect": is_correct,
        "isTimeout": is_timeout,
        "usedHint": used_hint,
        "elapsedMs": elapsed_ms,
        "scoreDelta": final_delta,
        "firstEyeBonus": first_bonus,
        "newScore": new_score,
        "newStreak": streak,
    }

    expected = set(active_player_ids) | set(match_state["answers"].keys())
    should_reveal = len(match_state["answers"]) >= max(1, len(expected))
    reveal_payload = build_ihm_reveal(match_state) if should_reveal else None

    return {
        "ignored": False,
        "voted_event": {
            "user_id": identity["user_id"],
            "id": uid,
            "pseudo": identity["pseudo"],
            "roundIndex": round_index,
            "hasVoted": True,
        },
        "pressure_event": pressure_event,
        "reveal_payload": reveal_payload,
    }


def build_ihm_reveal(match_state: dict) -> dict | None:
    """Produit le bilan complet de la manche IHM lorsqu'elle se clôture."""
    if not match_state or match_state.get("revealed"):
        return None
    match_state["revealed"] = True

    standings = []
    for uid, stat in match_state.get("stats", {}).items():
        count = max(1, stat.get("count", 1))
        standings.append({
            "id": uid,
            "user_id": int(uid) if uid.isdigit() else uid,
            "pseudo": stat["pseudo"],
            "avatar": stat["avatar"],
            "score": int(match_state["scores"].get(uid, 0)),
            "avgTimeMs": round(stat.get("totalMs", 0) / count),
        })
    standings.sort(key=lambda item: (-item["score"], item["avgTimeMs"]))

    return {
        "roundIndex": match_state["round_index"],
        "firstSolverId": match_state.get("first_solver_id"),
        "answers": list(match_state["answers"].values()),
        "standings": standings,
    }
