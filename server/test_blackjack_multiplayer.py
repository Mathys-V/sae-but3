"""Tests unitaires de la logique serveur du blackjack multijoueur."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

_SERVER_DIR = Path(__file__).parent
if str(_SERVER_DIR) not in sys.path:
    sys.path.insert(0, str(_SERVER_DIR))

from blackjack_multiplayer import (  # noqa: E402
    PHASE_BETTING,
    PHASE_FINISHED,
    PHASE_PLAYING,
    STATUS_BETTING,
    STATUS_BLACKJACK,
    STATUS_BUST,
    STATUS_OUT,
    STATUS_READY,
    STATUS_STOOD,
    build_state_payload,
    create_blackjack_table,
    handle_player_disconnect,
    place_bet,
    play_action,
    recharge_player,
    settle_hand,
    start_next_round,
    sync_blackjack_players,
)


def _card(rank: str, suit: str = "♠") -> dict:
    return {"rank": rank, "suit": suit}


def _rigged_shoe(draw_order: list[dict], filler: int = 30) -> list[dict]:
    """Sabot dont les cartes sont piochées dans l'ordre fourni (pop en fin de liste)."""
    filler_cards = [_card("2", "♣") for _ in range(filler)]
    return filler_cards + list(reversed(draw_order))


def _entries(*user_ids: int) -> list[dict]:
    return [
        {"user_id": uid, "pseudo": f"Joueur{uid}", "avatar": "Icon1", "connected": True}
        for uid in user_ids
    ]


def _fake_coin_applier(wallets: dict[int, int]):
    def _apply(user_id: int, delta: int, reason: str) -> int:
        uid = int(user_id)
        current = int(wallets.get(uid, 0))
        new_balance = current + int(delta)
        if new_balance < 0:
            raise ValueError("insufficient_coins")
        wallets[uid] = new_balance
        return new_balance

    return _apply


def _setup_table(session_id: int, *user_ids: int, balance: int = 500) -> dict:
    table = create_blackjack_table(session_id)
    wallets = {uid: balance for uid in user_ids}
    table["coin_applier"] = _fake_coin_applier(wallets)
    sync_blackjack_players(
        table,
        _entries(*user_ids),
        balance_loader=lambda uid: wallets.get(int(uid), balance),
        coin_applier=table["coin_applier"],
    )
    return table


def _seed_started_table(
    draws: list[dict],
    user_ids: tuple[int, int] = (1, 2),
) -> dict:
    table = _setup_table(11, *user_ids, balance=500)
    table["shoe"] = _rigged_shoe(draws)
    for uid in user_ids:
        ok, error = place_bet(table, uid, 10)
        assert ok, error
    return table


class TestBlackjackMultiplayer(unittest.TestCase):
    def test_bets_are_required_before_dealing(self) -> None:
        table = _setup_table(7, 1, 2, balance=500)
        # Distribution : J1 19, J2 18, banque 17 (aucun blackjack naturel).
        table["shoe"] = _rigged_shoe(
            [_card("10"), _card("10"), _card("10"), _card("9"), _card("8"), _card("7")]
        )
        self.assertEqual(table["phase"], PHASE_BETTING)

        ok, error = place_bet(table, 1, 9)
        self.assertFalse(ok)
        self.assertIn("pair", error or "")
        self.assertEqual(table["phase"], PHASE_BETTING)

        ok, error = place_bet(table, 1, 10)
        self.assertTrue(ok, error)
        self.assertEqual(table["phase"], PHASE_BETTING)
        first = next(p for p in table["players"] if p["user_id"] == 1)
        self.assertEqual(first["status"], STATUS_READY)
        self.assertEqual(first["bet"], 10)
        self.assertEqual(first["balance"], 490)

        ok, error = place_bet(table, 2, 10)
        self.assertTrue(ok, error)
        self.assertEqual(table["phase"], PHASE_PLAYING)
        self.assertEqual(table["current_player_id"], 1)

    def test_hands_are_visible_and_hole_card_hidden_while_playing(self) -> None:
        # Distribution : J1 19, J2 18, banque 17.
        table = _seed_started_table(
            [_card("10"), _card("10"), _card("10"), _card("9"), _card("8"), _card("7")]
        )
        state = build_state_payload(table)

        self.assertEqual(state["phase"], PHASE_PLAYING)
        self.assertTrue(state["dealer"]["hidden"])
        self.assertEqual(len(state["dealer"]["cards"]), 2)
        self.assertTrue(state["dealer"]["cards"][1].get("hidden"))
        self.assertEqual(state["dealer"]["score"], 10)

        hands = {player["user_id"]: player["cards"] for player in state["players"]}
        self.assertEqual(len(hands[1]), 2)
        self.assertEqual(len(hands[2]), 2)
        self.assertFalse(any(card.get("hidden") for card in hands[1]))
        self.assertFalse(any(card.get("hidden") for card in hands[2]))
        self.assertEqual([p["user_id"] for p in state["players"]], [1, 2])

    def test_turn_order_is_left_to_right_and_each_hand_settles_against_dealer(self) -> None:
        table = _seed_started_table(
            [_card("10"), _card("10"), _card("10"), _card("9"), _card("8"), _card("7")]
        )
        self.assertEqual(table["current_player_id"], 1)

        ok, error = play_action(table, 1, "stand")
        self.assertTrue(ok, error)
        self.assertEqual(table["current_player_id"], 2)
        self.assertEqual(table["phase"], PHASE_PLAYING)

        ok, error = play_action(table, 2, "stand")
        self.assertTrue(ok, error)
        self.assertEqual(table["phase"], PHASE_FINISHED)

        state = build_state_payload(table)
        self.assertFalse(state["dealer"]["hidden"])
        self.assertEqual(state["dealer"]["score"], 17)

        by_id = {player["user_id"]: player for player in state["players"]}
        self.assertEqual(by_id[1]["result"], "win")
        self.assertEqual(by_id[1]["payout"], 20)
        self.assertEqual(by_id[1]["balance"], 510)
        self.assertEqual(by_id[1]["delta"], 10)
        self.assertEqual(by_id[2]["result"], "win")
        self.assertEqual(by_id[2]["balance"], 510)

    def test_blackjack_natural_is_settled_individually(self) -> None:
        self.assertEqual(settle_hand([_card("A"), _card("K")], [_card("9"), _card("9")], 10), {
            "result": "blackjack",
            "payout": 25,
        })
        self.assertEqual(
            settle_hand([_card("10"), _card("9")], [_card("A"), _card("K")], 10),
            {"result": "dealer-blackjack", "payout": 0},
        )
        self.assertEqual(
            settle_hand([_card("A"), _card("K")], [_card("A"), _card("Q")], 10),
            {"result": "push", "payout": 10},
        )

        table = _seed_started_table([_card("A"), _card("9"), _card("9"), _card("K"), _card("8"), _card("7")])
        state = build_state_payload(table)
        first = next(player for player in state["players"] if player["user_id"] == 1)
        self.assertEqual(first["status"], STATUS_BLACKJACK)
        self.assertEqual(table["current_player_id"], 2)

    def test_double_doubles_wager_and_draws_exactly_one_card(self) -> None:
        table = _seed_started_table(
            [_card("10"), _card("10"), _card("10"), _card("9"), _card("8"), _card("7"), _card("2")]
        )
        ok, error = play_action(table, 1, "double")
        self.assertTrue(ok, error)

        player = next(p for p in table["players"] if p["user_id"] == 1)
        self.assertEqual(player["bet"], 20)
        self.assertEqual(player["balance"], 480)
        self.assertEqual(len(player["cards"]), 3)
        self.assertEqual(player["status"], STATUS_STOOD)
        self.assertEqual(table["current_player_id"], 2)

        # Impossible de doubler une seconde fois ou avec plus de deux cartes.
        ok, error = play_action(table, 1, "double")
        self.assertFalse(ok)
        self.assertIn("tour", error or "")

    def test_bust_ends_turn_and_loses_wager(self) -> None:
        table = _seed_started_table(
            [_card("10"), _card("10"), _card("10"), _card("8"), _card("8"), _card("7"), _card("5")]
        )
        ok, error = play_action(table, 1, "hit")
        self.assertTrue(ok, error)
        player = next(p for p in table["players"] if p["user_id"] == 1)
        self.assertEqual(player["status"], STATUS_BUST)
        self.assertEqual(table["current_player_id"], 2)

    def test_current_player_disconnect_auto_stands_and_advances(self) -> None:
        table = _seed_started_table(
            [_card("10"), _card("10"), _card("10"), _card("9"), _card("8"), _card("7")]
        )
        self.assertEqual(table["current_player_id"], 1)

        handle_player_disconnect(table, 1)
        first = next(p for p in table["players"] if p["user_id"] == 1)
        self.assertFalse(first["connected"])
        self.assertEqual(first["status"], STATUS_STOOD)
        self.assertEqual(table["current_player_id"], 2)

    def test_recharge_is_disabled(self) -> None:
        table = _setup_table(12, 1, balance=0)
        player = table["players"][0]
        self.assertEqual(player["status"], STATUS_OUT)

        ok, error = recharge_player(table, 1)
        self.assertFalse(ok)
        self.assertIn("recharge", (error or "").lower())
        self.assertEqual(player["balance"], 0)

    def test_next_round_resets_bets_and_keeps_connected_players(self) -> None:
        table = _seed_started_table(
            [_card("10"), _card("10"), _card("10"), _card("9"), _card("8"), _card("7")]
        )
        play_action(table, 1, "stand")
        play_action(table, 2, "stand")
        self.assertEqual(table["phase"], PHASE_FINISHED)

        table["players"][1]["connected"] = False
        ok, error = start_next_round(table)
        self.assertTrue(ok, error)
        self.assertEqual(table["phase"], PHASE_BETTING)
        self.assertEqual(len(table["players"]), 1)
        self.assertIsNone(table["players"][0]["bet"])
        self.assertEqual(table["players"][0]["status"], STATUS_BETTING)
        self.assertEqual(table["players"][0]["cards"], [])

    def test_sync_ignores_duplicate_entries_for_the_same_player(self) -> None:
        table = _setup_table(13, 1, 2, balance=500)
        # Simuler un snapshot dupliqué.
        table["players"] = []
        sync_blackjack_players(
            table,
            _entries(1, 2) + _entries(1, 2),
            balance_loader=lambda _uid: 500,
            coin_applier=table["coin_applier"],
        )

        self.assertEqual([p["user_id"] for p in table["players"]], [1, 2])
        state = build_state_payload(table)
        self.assertEqual([p["user_id"] for p in state["players"]], [1, 2])

    def test_sync_removes_players_who_left_before_betting(self) -> None:
        table = _setup_table(14, 1, 2, 3, balance=500)
        self.assertEqual(len(table["players"]), 3)

        # Seul le joueur 1 est encore dans le salon.
        sync_blackjack_players(
            table,
            _entries(1),
            balance_loader=lambda _uid: 500,
            coin_applier=table["coin_applier"],
        )
        self.assertEqual([p["user_id"] for p in table["players"]], [1])

    def test_sync_keeps_a_player_who_left_after_betting(self) -> None:
        table = _setup_table(15, 1, 2, balance=500)
        ok, error = place_bet(table, 1, 10)
        self.assertTrue(ok, error)

        # Le joueur 1 quitte le salon : sa mise doit encore être réglée.
        sync_blackjack_players(
            table,
            _entries(2),
            balance_loader=lambda _uid: 500,
            coin_applier=table["coin_applier"],
        )
        by_id = {p["user_id"]: p for p in table["players"]}
        self.assertIn(1, by_id)
        self.assertFalse(by_id[1]["connected"])
        self.assertEqual(by_id[1]["bet"], 10)

    def test_sync_is_safe_when_called_concurrently(self) -> None:
        import threading

        table = _setup_table(16, 1, 2, balance=500)
        barrier = threading.Barrier(4)
        errors: list[BaseException] = []

        def worker() -> None:
            try:
                barrier.wait(timeout=5)
                for _ in range(25):
                    sync_blackjack_players(
                        table,
                        _entries(1, 2),
                        balance_loader=lambda _uid: 500,
                        coin_applier=table["coin_applier"],
                    )
            except BaseException as exc:  # pragma: no cover - remonté ci-dessous
                errors.append(exc)

        workers = [threading.Thread(target=worker) for _ in range(4)]
        for thread in workers:
            thread.start()
        for thread in workers:
            thread.join(timeout=10)

        self.assertFalse(errors)
        self.assertEqual([p["user_id"] for p in table["players"]], [1, 2])


if __name__ == "__main__":
    unittest.main()
