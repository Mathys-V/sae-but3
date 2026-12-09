import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_CHAT_MESSAGE_LENGTH,
  formatChatTimestamp,
  isOwnChatMessage,
  mergeChatMessages,
  normalizeChatMessage,
  shouldIncrementUnread,
  validateChatDraft,
} from "./salonChat.js";

test("validateChatDraft rejette un message vide ou trop long et nettoie les espaces", () => {
  assert.deepEqual(validateChatDraft("   "), {
    valid: false,
    text: "",
    error: "",
  });

  const valid = validateChatDraft("  Salut l'équipe !  ");
  assert.equal(valid.valid, true);
  assert.equal(valid.text, "Salut l'équipe !");

  const tooLong = "a".repeat(MAX_CHAT_MESSAGE_LENGTH + 1);
  const invalid = validateChatDraft(tooLong);
  assert.equal(invalid.valid, false);
  assert.match(invalid.error, /400/);
});

test("mergeChatMessages déduplique par id et conserve l'ordre d'arrivée", () => {
  const first = normalizeChatMessage({
    id: "m1",
    user_id: 1,
    author: "Alice",
    text: "Bonjour",
    created_at: "2026-12-09T14:00:00Z",
  });
  const second = {
    id: "m2",
    user_id: 2,
    author: "Bob",
    text: "Salut !",
    created_at: "2026-12-09T14:01:00Z",
  };

  const step1 = mergeChatMessages([], [first]);
  const step2 = mergeChatMessages(step1, [first, second]);

  assert.equal(step2.length, 2);
  assert.equal(step2[0].id, "m1");
  assert.equal(step2[1].id, "m2");
  assert.equal(step2[1].author, "Bob");
});

test("normalizeChatMessage génère un UUID cryptographique quand l'id manque", () => {
  const message = normalizeChatMessage({ text: "Bonjour" });

  assert.match(
    message.id,
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
  );
});

test("shouldIncrementUnread ignore ses propres messages, les messages système et le panneau ouvert", () => {
  const otherMsg = { id: "1", user_id: 2, type: "user", text: "Yo" };
  const ownMsg = { id: "2", user_id: 1, type: "user", text: "Hey" };
  const sysMsg = { id: "3", user_id: null, type: "system", text: "Bob a rejoint" };

  assert.equal(shouldIncrementUnread(otherMsg, false, 1), true);
  assert.equal(shouldIncrementUnread(otherMsg, true, 1), false);
  assert.equal(shouldIncrementUnread(ownMsg, false, 1), false);
  assert.equal(shouldIncrementUnread(sysMsg, false, 1), false);
  assert.equal(isOwnChatMessage(ownMsg, 1), true);
  assert.equal(isOwnChatMessage(sysMsg, 1), false);
});

test("formatChatTimestamp formate une date ISO valide et gère une valeur invalide", () => {
  const formatted = formatChatTimestamp("2026-12-09T14:05:00Z");
  assert.match(formatted, /^\d{2}:\d{2}$/);
  assert.equal(formatChatTimestamp("not-a-date"), "");
});
