"""Logique serveur autoritaire du blackjack multijoueur.

Chaque joueur mise avant la distribution, joue son propre tour (dans l'ordre
des sièges, de la gauche vers la droite du croupier) puis règle sa main
individuellement contre la même main de banque. Toutes les mains restent
visibles dans l'état public diffusé aux clients.

Le module ne dépend d'aucun framework temps réel : il manipule un dictionnaire
d'état afin d'être facilement testable. Les soldes utilisent l'économie
globale du compte (coins) et sont persistés de façon atomique.
"""

from __future__ import annotations

import json
import random
import threading
from typing import Callable

# Les événements Socket.IO sont exécutés dans des threads (`asyncio.to_thread`)
# et peuvent se chevaucher (deux joueurs qui rejoignent la table en même temps).
# Ce verrou sérialise toutes les mutations d'une table pour éviter les doublons
# de sièges et les courses sur les mises/manches.
TABLE_LOCK = threading.RLock()

MIN_BET = 2
MAX_PLAYERS = 4
SHOE_DECKS = 6
SHOE_MIN_CARDS = 20

SUITS = ("♠", "♥", "♦", "♣")
RANKS = ("A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K")

PHASE_BETTING = "betting"
PHASE_PLAYING = "playing"
PHASE_FINISHED = "finished"

STATUS_BETTING = "betting"
STATUS_READY = "ready"
STATUS_PLAYING = "playing"
STATUS_STOOD = "stood"
STATUS_BUST = "bust"
STATUS_BLACKJACK = "blackjack"
STATUS_WAITING = "waiting"
STATUS_OUT = "out"

BalanceLoader = Callable[[int], int]
BalanceApplier = Callable[[int, int, str], int]


def build_shoe(decks: int = SHOE_DECKS, rng: random.Random | None = None) -> list[dict]:
    """Construit et mélange un sabot de plusieurs jeux de 52 cartes."""
    chooser = rng or random.SystemRandom()
    shoe = [
        {"rank": rank, "suit": suit}
        for _ in range(max(1, decks))
        for suit in SUITS
        for rank in RANKS
    ]
    chooser.shuffle(shoe)
    return shoe


def score_hand(cards: list[dict]) -> dict:
    total = 0
    aces = 0
    for card in cards or ():
        rank = card.get("rank")
        if rank == "A":
            total += 11
            aces += 1
        else:
            total += 10 if rank in ("J", "Q", "K") else int(rank or 0)
    while total > 21 and aces > 0:
        total -= 10
        aces -= 1
    return {"total": total, "soft": aces > 0}


def is_natural_blackjack(cards: list[dict]) -> bool:
    return len(cards or ()) == 2 and score_hand(cards)["total"] == 21


def settle_hand(player_cards: list[dict], dealer_cards: list[dict], wager: int) -> dict:
    """Règle une main. `payout` inclut la mise initiale retournée au joueur."""
    player_score = score_hand(player_cards)["total"]
    dealer_score = score_hand(dealer_cards)["total"]
    player_natural = is_natural_blackjack(player_cards)
    dealer_natural = is_natural_blackjack(dealer_cards)

    if player_natural and dealer_natural:
        return {"result": "push", "payout": wager}
    if player_natural:
        return {"result": "blackjack", "payout": round(wager * 2.5)}
    if dealer_natural:
        return {"result": "dealer-blackjack", "payout": 0}
    if player_score > 21:
        return {"result": "bust", "payout": 0}
    if dealer_score > 21 or player_score > dealer_score:
        return {"result": "win", "payout": wager * 2}
    if player_score == dealer_score:
        return {"result": "push", "payout": wager}
    return {"result": "loss", "payout": 0}


# ---------------------------------------------------------------------------
# Persistance des soldes (économie globale du compte)
# ---------------------------------------------------------------------------


def _economy_payload(row) -> dict:
    try:
        payload = json.loads(row.data_json or "{}")
    except (TypeError, ValueError):
        payload = {}
    if not isinstance(payload, dict):
        payload = {}
    payload.setdefault("coins", 0)
    payload.setdefault("freeSpins", 10)
    payload.setdefault("paidSpins", 0)
    return payload


def load_player_coins(user_id: int) -> int:
    """Lit le solde global de pièces du compte (économie)."""
    from database import SessionLocal
    from models.progression import UserGameProgress

    db = SessionLocal()
    try:
        row = (
            db.query(UserGameProgress)
            .filter(
                UserGameProgress.user_id == int(user_id),
                UserGameProgress.game_key == "economy",
            )
            .first()
        )
        if not row:
            return 0
        economy = _economy_payload(row)
        try:
            coins = int(economy.get("coins", 0))
        except (TypeError, ValueError):
            return 0
        return max(0, coins)
    finally:
        db.close()


def apply_coin_delta(user_id: int, delta: int, reason: str) -> int:
    """Applique un delta de pièces à l'économie globale et retourne le nouveau solde."""
    from database import SessionLocal
    from models.progression import UserGameProgress
    from models.shop import CoinTransaction

    amount = int(delta)
    if amount == 0:
        return load_player_coins(user_id)

    db = SessionLocal()
    try:
        row = (
            db.query(UserGameProgress)
            .filter(
                UserGameProgress.user_id == int(user_id),
                UserGameProgress.game_key == "economy",
            )
            .with_for_update()
            .first()
        )
        if row is None:
            row = UserGameProgress(
                user_id=int(user_id),
                game_key="economy",
                data_json=json.dumps({"coins": 0, "freeSpins": 10, "paidSpins": 0}),
            )
            db.add(row)
            db.flush()

        economy = _economy_payload(row)
        current = int(economy.get("coins", 0))
        new_coins = current + amount
        if new_coins < 0:
            db.rollback()
            raise ValueError("insufficient_coins")

        economy["coins"] = new_coins
        row.data_json = json.dumps(economy, ensure_ascii=False)
        db.add(
            CoinTransaction(
                user_id=int(user_id),
                amount=amount,
                source="game_reward",
                description=reason,
            )
        )
        db.commit()
        return new_coins
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def flush_balance_writes(table: dict) -> None:
    """Compatibilité : les soldes sont désormais persistés à chaque action."""
    table.pop("balance_writes", None)


# ---------------------------------------------------------------------------
# État de table
# ---------------------------------------------------------------------------


def create_blackjack_table(session_id: int) -> dict:
    return {
        "session_id": int(session_id),
        "phase": PHASE_BETTING,
        "round": 0,
        "shoe": [],
        "dealer": [],
        "dealer_hidden": True,
        "players": [],
        "current_player_id": None,
        "balance_writes": {},
    }


def get_or_create_blackjack_table(runtime_map: dict, session_id: int) -> dict:
    runtime = runtime_map.setdefault(int(session_id), {})
    table = runtime.get("blackjack_table")
    if not isinstance(table, dict):
        table = create_blackjack_table(session_id)
        runtime["blackjack_table"] = table
    return table


def reset_blackjack_table(runtime_map: dict, session_id: int) -> None:
    runtime = runtime_map.setdefault(int(session_id), {})
    runtime["blackjack_table"] = create_blackjack_table(session_id)


def _locked(func):
    """Exécute une opération de table en excluant les autres threads."""

    def wrapper(*args, **kwargs):
        with TABLE_LOCK:
            return func(*args, **kwargs)

    wrapper.__name__ = getattr(func, "__name__", "locked")
    wrapper.__doc__ = getattr(func, "__doc__", None)
    return wrapper


def _find_player(table: dict, user_id: int) -> dict | None:
    uid = int(user_id)
    return next(
        (player for player in table["players"] if int(player["user_id"]) == uid),
        None,
    )


def _coin_applier(table: dict) -> BalanceApplier:
    applier = table.get("coin_applier")
    return applier if callable(applier) else apply_coin_delta


def _apply_delta(table: dict, player: dict, delta: int, reason: str) -> None:
    amount = int(delta)
    if amount == 0:
        return
    new_balance = _coin_applier(table)(int(player["user_id"]), amount, reason)
    player["balance"] = max(0, int(new_balance))


def _connected_players(table: dict) -> list[dict]:
    return [player for player in table["players"] if player.get("connected")]


def _bettors(table: dict) -> list[dict]:
    return [player for player in table["players"] if player.get("bet")]


def _waiting_bettors(table: dict) -> list[dict]:
    return [
        player
        for player in _connected_players(table)
        if not player.get("bet") and int(player.get("balance", 0)) >= MIN_BET
    ]


def _all_bets_in(table: dict) -> bool:
    return bool(_bettors(table)) and not _waiting_bettors(table)


def _unique_entries(entries: list[dict]) -> list[tuple[int, dict]]:
    """Ne conserve qu'une entrée par joueur, même si le snapshot en contient deux."""
    unique: dict[int, dict] = {}
    for entry in entries or ():
        try:
            uid = int(entry["user_id"])
        except (KeyError, TypeError, ValueError):
            continue
        unique.setdefault(uid, entry)
    return list(unique.items())


def _collapse_duplicate_players(table: dict) -> None:
    """Nettoie d'éventuels sièges dupliqués hérités d'une ancienne course.

    On conserve le premier siège rencontré (celui qui porte généralement la mise
    déjà validée) et on ignore les doublons suivants.
    """
    by_uid: dict[int, dict] = {}
    collapsed: list[dict] = []
    for player in table["players"]:
        uid = int(player["user_id"])
        if uid in by_uid:
            continue
        by_uid[uid] = player
        collapsed.append(player)
    table["players"] = collapsed


def _new_synced_player(
    user_id: int,
    entry: dict,
    phase: str,
    balance_loader: BalanceLoader,
) -> dict:
    return {
        "user_id": user_id,
        "pseudo": str(entry.get("pseudo") or f"Joueur-{user_id}"),
        "avatar": entry.get("avatar") or "Icon1",
        "connected": bool(entry.get("connected", True)),
        "balance": max(0, int(balance_loader(user_id))),
        "bet": None,
        "cards": [],
        "status": STATUS_WAITING if phase == PHASE_PLAYING else STATUS_BETTING,
        "result": None,
        "payout": 0,
        "delta": 0,
    }


def _update_synced_player(player: dict, entry: dict) -> None:
    player["pseudo"] = str(entry.get("pseudo") or player["pseudo"])
    player["avatar"] = entry.get("avatar") or player["avatar"]
    player["connected"] = bool(entry.get("connected", True))


def _remove_departed_players(table: dict, seen: set[int]) -> None:
    table["players"] = [
        player
        for player in table["players"]
        if int(player["user_id"]) in seen
        or player.get("bet")
        or player.get("cards")
    ]
    for player in table["players"]:
        if int(player["user_id"]) not in seen:
            player["connected"] = False


def _sync_betting_status(table: dict) -> None:
    for player in table["players"]:
        if not player["connected"] or player.get("bet"):
            continue
        player["status"] = (
            STATUS_OUT if int(player["balance"]) < MIN_BET else STATUS_BETTING
        )
    if _all_bets_in(table):
        _start_round(table)


def sync_blackjack_players(
    table: dict,
    entries: list[dict],
    balance_loader: BalanceLoader | None = None,
    coin_applier: BalanceApplier | None = None,
) -> None:
    """Aligne les sièges sur les membres du salon sans casser une manche en cours."""
    loader = balance_loader or load_player_coins
    with TABLE_LOCK:
        if coin_applier is not None:
            table["coin_applier"] = coin_applier
        _collapse_duplicate_players(table)
        existing = {int(player["user_id"]): player for player in table["players"]}
        seen: set[int] = set()

        for uid, entry in _unique_entries(entries):
            seen.add(uid)
            player = existing.get(uid)
            if player is None:
                player = _new_synced_player(uid, entry, table["phase"], loader)
                table["players"].append(player)
                existing[uid] = player
            else:
                _update_synced_player(player, entry)

        _remove_departed_players(table, seen)

        # Hors manche en cours, on resynchronise le solde avec l'économie globale.
        if table["phase"] == PHASE_BETTING:
            for player in table["players"]:
                if not player.get("bet"):
                    player["balance"] = max(0, int(loader(int(player["user_id"]))))
            _sync_betting_status(table)
        elif table["phase"] == PHASE_PLAYING:
            _skip_disconnected_current(table)


def _ensure_shoe(table: dict) -> None:
    if len(table.get("shoe") or []) < SHOE_MIN_CARDS:
        table["shoe"] = build_shoe()


def _draw(table: dict) -> dict:
    if not table.get("shoe"):
        table["shoe"] = build_shoe()
    return table["shoe"].pop()


def _prepare_round(table: dict) -> None:
    _ensure_shoe(table)
    table["round"] = int(table.get("round", 0)) + 1
    table["dealer"] = []
    table["dealer_hidden"] = True
    table["current_player_id"] = None
    table["phase"] = PHASE_PLAYING

    for player in table["players"]:
        player["cards"] = []
        player["result"] = None
        player["payout"] = 0
        player["delta"] = 0
        player["status"] = (
            STATUS_PLAYING if player.get("bet") else STATUS_WAITING
        )


def _deal_initial_cards(table: dict, bettors: list[dict]) -> None:
    for _ in range(2):
        for player in bettors:
            player["cards"].append(_draw(table))
        table["dealer"].append(_draw(table))


def _set_initial_player_statuses(bettors: list[dict]) -> None:
    for player in bettors:
        if is_natural_blackjack(player["cards"]):
            player["status"] = STATUS_BLACKJACK
        elif not player.get("connected"):
            player["status"] = STATUS_STOOD
        else:
            player["status"] = STATUS_PLAYING


def _should_finish_initial_deal(table: dict, bettors: list[dict]) -> bool:
    return is_natural_blackjack(table["dealer"]) or not any(
        player["status"] == STATUS_PLAYING for player in bettors
    )


def _start_round(table: dict) -> bool:
    bettors = _bettors(table)
    if not bettors:
        return False

    _prepare_round(table)
    _deal_initial_cards(table, bettors)
    _set_initial_player_statuses(bettors)

    if _should_finish_initial_deal(table, bettors):
        _finish_round(table)
        return True

    _move_to_next_turn(table)
    return True


def _move_to_next_turn(table: dict) -> None:
    for player in table["players"]:
        if player.get("bet") and player.get("connected") and player["status"] == STATUS_PLAYING:
            table["current_player_id"] = int(player["user_id"])
            return
    table["current_player_id"] = None
    _finish_round(table)


def _skip_disconnected_current(table: dict) -> None:
    if table["phase"] != PHASE_PLAYING:
        return
    current = table.get("current_player_id")
    if current is None:
        return
    player = _find_player(table, int(current))
    if player and not player.get("connected") and player["status"] == STATUS_PLAYING:
        player["status"] = STATUS_STOOD
        _move_to_next_turn(table)


def _finish_round(table: dict) -> None:
    dealer = list(table.get("dealer") or [])
    shoe = table.get("shoe") or []
    while score_hand(dealer)["total"] < 17 and shoe:
        dealer.append(shoe.pop())
    table["dealer"] = dealer
    table["shoe"] = shoe
    table["dealer_hidden"] = False
    table["current_player_id"] = None

    for player in table["players"]:
        wager = int(player.get("bet") or 0)
        if wager <= 0:
            continue
        outcome = settle_hand(player["cards"], dealer, wager)
        payout = int(outcome["payout"])
        player["result"] = outcome["result"]
        player["payout"] = payout
        player["delta"] = payout - wager
        if payout > 0:
            try:
                _apply_delta(table, player, payout, "Gain blackjack")
            except Exception as exc:  # pragma: no cover - dépend de la base
                print(f"[Blackjack] Crédit gain impossible ({player['user_id']}) : {exc}")
                player["balance"] = max(0, int(player["balance"]) + payout)

    table["phase"] = PHASE_FINISHED


@_locked
def place_bet(table: dict, user_id: int, amount) -> tuple[bool, str | None]:
    if table["phase"] != PHASE_BETTING:
        return False, "Les mises sont closes pour cette manche."
    player = _find_player(table, user_id)
    if not player:
        return False, "Joueur absent de la table."
    if not player.get("connected"):
        return False, "Reconnecte-toi au salon pour miser."
    if player.get("bet"):
        return False, "Tu as déjà placé ta mise."
    try:
        bet = int(amount)
    except (TypeError, ValueError):
        return False, "Mise invalide."
    if bet < MIN_BET:
        return False, f"La mise minimale est de {MIN_BET} pièces."
    if bet % 2 != 0:
        return False, "La mise doit être un nombre pair de pièces."
    balance = int(player["balance"])
    if bet > balance:
        return False, "Solde insuffisant pour cette mise."

    try:
        _apply_delta(table, player, -bet, "Mise blackjack")
    except ValueError as exc:
        if str(exc) == "insufficient_coins":
            player["balance"] = max(0, int(load_player_coins(int(player["user_id"]))))
            return False, "Solde insuffisant pour cette mise."
        return False, "Impossible de débiter ta mise."
    except Exception:
        return False, "Impossible de débiter ta mise."

    player["bet"] = bet
    player["status"] = STATUS_READY

    if _all_bets_in(table):
        _start_round(table)
    return True, None


def _validate_player_turn(table: dict, user_id: int) -> tuple[dict | None, str | None]:
    if table["phase"] != PHASE_PLAYING:
        return None, "Aucune manche en cours."
    if str(table.get("current_player_id")) != str(user_id):
        return None, "Ce n'est pas ton tour."
    player = _find_player(table, user_id)
    if not player or player["status"] != STATUS_PLAYING:
        return None, "Tu ne peux plus jouer cette main."
    return player, None


def _play_hit(table: dict, player: dict) -> None:
    player["cards"].append(_draw(table))
    total = score_hand(player["cards"])["total"]
    if total > 21:
        player["status"] = STATUS_BUST
    elif total == 21:
        player["status"] = STATUS_STOOD
    _move_to_next_turn(table)


def _play_stand(table: dict, player: dict) -> None:
    player["status"] = STATUS_STOOD
    _move_to_next_turn(table)


def _play_double(table: dict, player: dict) -> str | None:
    if len(player["cards"]) != 2:
        return "Tu ne peux doubler qu'avec deux cartes."
    wager = int(player.get("bet") or 0)
    balance = int(player["balance"])
    if balance < wager:
        return "Solde insuffisant pour doubler."
    try:
        _apply_delta(table, player, -wager, "Double blackjack")
    except ValueError as exc:
        if str(exc) == "insufficient_coins":
            player["balance"] = max(0, int(load_player_coins(int(player["user_id"]))))
            return "Solde insuffisant pour doubler."
        return "Impossible de débiter le double."
    except Exception:
        return "Impossible de débiter le double."
    player["bet"] = wager * 2
    player["cards"].append(_draw(table))
    total = score_hand(player["cards"])["total"]
    player["status"] = STATUS_BUST if total > 21 else STATUS_STOOD
    _move_to_next_turn(table)
    return None


@_locked
def play_action(table: dict, user_id: int, action: str) -> tuple[bool, str | None]:
    player, error = _validate_player_turn(table, user_id)
    if error:
        return False, error
    normalized = str(action or "").lower()
    if normalized == "hit":
        _play_hit(table, player)
        return True, None
    if normalized == "stand":
        _play_stand(table, player)
        return True, None
    if normalized == "double":
        error = _play_double(table, player)
        return (False, error) if error else (True, None)
    return False, "Action inconnue."


@_locked
def recharge_player(table: dict, user_id: int) -> tuple[bool, str | None]:
    player = _find_player(table, user_id)
    if not player:
        return False, "Joueur absent de la table."
    return False, "La recharge gratuite n'est plus disponible : utilise tes pièces du jeu."


@_locked
def start_next_round(table: dict) -> tuple[bool, str | None]:
    if table["phase"] != PHASE_FINISHED:
        return False, "La manche en cours n'est pas terminée."
    table["players"] = [
        player for player in table["players"] if player.get("connected")
    ]
    if not table["players"]:
        return False, "Aucun joueur connecté à la table."
    for player in table["players"]:
        player["bet"] = None
        player["cards"] = []
        player["status"] = (
            STATUS_BETTING
            if int(player["balance"]) >= MIN_BET
            else STATUS_OUT
        )
        player["result"] = None
        player["payout"] = 0
        player["delta"] = 0
    table["dealer"] = []
    table["dealer_hidden"] = True
    table["current_player_id"] = None
    table["phase"] = PHASE_BETTING
    return True, None


@_locked
def handle_player_disconnect(table: dict, user_id: int) -> None:
    player = _find_player(table, user_id)
    if not player:
        return
    player["connected"] = False
    if (
        table["phase"] == PHASE_PLAYING
        and str(table.get("current_player_id")) == str(user_id)
        and player["status"] == STATUS_PLAYING
    ):
        player["status"] = STATUS_STOOD
        _move_to_next_turn(table)
    elif table["phase"] == PHASE_BETTING and _all_bets_in(table):
        _start_round(table)


@_locked
def build_state_payload(table: dict) -> dict:
    """État public : toutes les mains des joueurs restent visibles."""
    dealer = list(table.get("dealer") or [])
    phase = table["phase"]
    if phase == PHASE_PLAYING and dealer:
        visible_dealer = [dict(dealer[0])]
        if len(dealer) > 1:
            visible_dealer.append({"hidden": True})
        dealer_score = score_hand(visible_dealer[:1])["total"]
    else:
        visible_dealer = [dict(card) for card in dealer]
        dealer_score = score_hand(dealer)["total"]

    players = []
    for player in table["players"]:
        cards = [dict(card) for card in player.get("cards") or []]
        players.append(
            {
                "user_id": int(player["user_id"]),
                "pseudo": player["pseudo"],
                "avatar": player["avatar"],
                "connected": bool(player.get("connected")),
                "balance": int(player.get("balance", 0)),
                "bet": int(player["bet"]) if player.get("bet") else 0,
                "cards": cards,
                "score": score_hand(cards)["total"],
                "status": player["status"],
                "result": player.get("result"),
                "payout": int(player.get("payout", 0)),
                "delta": int(player.get("delta", 0)),
                "is_current": str(player["user_id"]) == str(table.get("current_player_id")),
            }
        )

    return {
        "session_id": int(table["session_id"]),
        "phase": phase,
        "round": int(table.get("round", 0)),
        "dealer": {
            "cards": visible_dealer,
            "score": dealer_score,
            "hidden": phase == PHASE_PLAYING and len(dealer) > 1,
        },
        "players": players,
        "current_player_id": (
            int(table["current_player_id"])
            if table.get("current_player_id") is not None
            else None
        ),
        "min_bet": MIN_BET,
        "max_players": MAX_PLAYERS,
        "starting_bankroll": 0,
    }
