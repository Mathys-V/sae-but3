import test from "node:test";
import assert from "node:assert/strict";
import {
  clearAllMultiplayerStorage,
  loadActiveMultiplayerContext,
  loadRoomSnapshot,
  resolveGameMultiplayerContext,
  saveActiveMultiplayerContext,
  saveRoomSnapshot,
} from "./multiplayerSession.js";

function installMockSessionStorage() {
  const store = new Map();
  globalThis.sessionStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, val) => {
      store.set(key, String(val));
    },
    removeItem: (key) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  };
  return store;
}

test("saveRoomSnapshot et clearAllMultiplayerStorage gèrent correctement le stockage salon/partie", () => {
  installMockSessionStorage();

  const saved = saveRoomSnapshot({
    session_id: 42,
    invite_code: "ABCD1234",
    host_id: 7,
    status: "waiting",
    max_players: 4,
    players: [{ user_id: 7, pseudo: "Alice", role: "host" }],
  });

  assert.equal(saved.session_id, 42);
  assert.equal(loadRoomSnapshot().invite_code, "ABCD1234");

  saveActiveMultiplayerContext({
    session_id: 42,
    host_id: 7,
    slug: "plongee",
    route: "/evil/jeux/plongee",
    players: [{ user_id: 7, pseudo: "Alice" }],
  });
  assert.equal(loadActiveMultiplayerContext("plongee").session_id, 42);

  clearAllMultiplayerStorage();
  assert.equal(loadRoomSnapshot(), null);
  assert.equal(loadActiveMultiplayerContext(), null);
});

test("resolveGameMultiplayerContext ignore un vieux salon en sessionStorage quand solo=true", () => {
  installMockSessionStorage();

  saveActiveMultiplayerContext({
    session_id: 99,
    host_id: 5,
    slug: "plongee",
    route: "/evil/jeux/plongee",
    players: [{ user_id: 5, pseudo: "Bob" }, { user_id: 6, pseudo: "Eve" }],
  });

  const fromStorage = resolveGameMultiplayerContext(null, {}, "plongee");
  assert.equal(fromStorage.isMultiplayer, true);
  assert.equal(fromStorage.sessionId, 99);

  const forcedSolo = resolveGameMultiplayerContext({ solo: true }, {}, "plongee");
  assert.equal(forcedSolo.isMultiplayer, false);
  assert.equal(forcedSolo.fromSalon, false);
  assert.equal(forcedSolo.sessionId, null);
  assert.equal(loadActiveMultiplayerContext("plongee"), null);
});
