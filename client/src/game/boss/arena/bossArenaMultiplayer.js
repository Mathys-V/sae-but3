import { getActionKaplayKeys, useKeybindingsStore } from "../../../store/keybindingsStore.js";
import { ARENA_W, FLOOR_Y } from "./bossArenaConfig.js";
import { sanitizeKaplayText, spawnFloatingText } from "./arenaEffects.js";
import { playBossSfx } from "../bossAudio.js";

const ALLY_COLORS = [
  [100, 230, 255],
  [255, 200, 80],
  [130, 255, 140],
  [215, 140, 255],
];

function normalizePlayerId(data) {
  const raw = data?.id ?? data?.user_id;
  return raw != null ? String(raw) : "";
}

function resolveAllySpritePair(mode) {
  if (mode === "swim") return { sprite: "diver-swim", anim: "swim" };
  if (mode === "walk") return { sprite: "diver-walk", anim: "walk" };
  return { sprite: "diver-idle", anim: "idle" };
}

function spawnBossArenaAlly(k, id, pseudo, startX, startY, paletteIndex = 0) {
  const rgb = ALLY_COLORS[paletteIndex % ALLY_COLORS.length];
  const label = pseudo || `Allié-${id}`;

  const ally = k.add([
    k.sprite("diver-idle"),
    k.pos(startX, startY),
    k.scale(2),
    k.anchor("center"),
    k.color(rgb[0], rgb[1], rgb[2]),
    k.opacity(1),
    k.z(45),
    "boss-arena-ally",
    {
      targetPos: k.vec2(startX, startY),
      currentMode: "idle",
    },
  ]);
  ally.play("idle");

  const badgeW = Math.max(54, label.length * 8 + 12);
  const nameBg = k.add([
    k.rect(badgeW, 16),
    k.pos(startX, startY - 28),
    k.anchor("center"),
    k.color(10, 18, 30),
    k.outline(1, k.rgb(rgb[0], rgb[1], rgb[2])),
    k.opacity(0.85),
    k.z(46),
  ]);
  const nameText = k.add([
    k.text(sanitizeKaplayText(label), { size: 9, font: "Silkscreen" }),
    k.pos(startX, startY - 28),
    k.anchor("center"),
    k.color(rgb[0], rgb[1], rgb[2]),
    k.z(47),
  ]);

  ally.onUpdate(() => {
    if (!ally.exists()) return;
    ally.pos = ally.pos.lerp(ally.targetPos, 0.28);
    if (nameBg.exists()) {
      nameBg.pos.x = ally.pos.x;
      nameBg.pos.y = ally.pos.y - 28;
    }
    if (nameText.exists()) {
      nameText.pos.x = ally.pos.x;
      nameText.pos.y = ally.pos.y - 28;
    }
  });

  ally.syncState = (payload) => {
    if (!ally.exists() || !payload) return;
    if (Number.isFinite(payload.x) && Number.isFinite(payload.y)) {
      ally.targetPos = k.vec2(payload.x, payload.y);
    }
    ally.flipX = Boolean(payload.flipX);

    const requestedMode = payload.mode || payload.anim || "idle";
    const normalizedMode =
      requestedMode === "swim" || requestedMode === "walk" ? requestedMode : "idle";
    if (ally.currentMode !== normalizedMode) {
      ally.currentMode = normalizedMode;
      const pair = resolveAllySpritePair(normalizedMode);
      try {
        ally.use(k.sprite(pair.sprite));
        ally.play(pair.anim);
      } catch {
        /* ignore sprite swap edge case */
      }
    }
  };

  ally.cleanup = () => {
    if (nameBg.exists()) k.destroy(nameBg);
    if (nameText.exists()) k.destroy(nameText);
    if (ally.exists()) k.destroy(ally);
  };

  return ally;
}

/**
 * Contrôleur multijoueur Co-op pour les Phases 3 et 4 dans Kaplay.
 */
export function setupBossMultiplayer(k, localPlayer, state, onHudSync, options = {}) {
  const socket = options.socket || null;
  const sessionId = options.sessionId || null;
  const localId = String(options.myId ?? "local");
  const remoteMap = new Map();
  const boundListeners = [];
  let beaconRemoteHandler = null;
  let bossStateRemoteHandler = null;
  let lastBroadcast = 0;

  const listen = (event, handler) => {
    socket.on(event, handler);
    boundListeners.push([event, handler]);
  };

  const ensureTeammateRecord = (id, pseudo) => {
    const existing = state.teammates.find((m) => String(m.id) === String(id));
    if (existing) return existing;
    const rec = { id: String(id), pseudo, hp: 100, downed: false };
    state.teammates.push(rec);
    return rec;
  };

  if (Array.isArray(options.initialPlayers)) {
    let idx = 0;
    for (const p of options.initialPlayers) {
      const pId = normalizePlayerId(p);
      if (!pId || pId === localId || p.isMe) continue;
      const spawnX = ARENA_W * 0.35 + idx * 80;
      const ally = spawnBossArenaAlly(k, pId, p.pseudo, spawnX, FLOOR_Y - 34, idx++);
      remoteMap.set(pId, { entity: ally, pseudo: p.pseudo, hp: 100, downed: false });
      ensureTeammateRecord(pId, p.pseudo);
    }
  }

  if (socket) {
    listen("player_moved", (data) => {
      const pid = normalizePlayerId(data);
      if (!pid || pid === localId) return;
      const entry = remoteMap.get(pid);
      if (entry?.entity?.syncState) {
        entry.entity.syncState({
          ...data,
          mode: state.phase === 3 ? "swim" : "walk",
        });
        entry.hp = typeof data.hp === "number" ? data.hp : entry.hp;
        entry.downed = Boolean(data.downed);
        const rec = ensureTeammateRecord(pid, entry.pseudo);
        rec.hp = entry.hp;
        rec.downed = entry.downed;
      }
    });

    listen("player_revive", (data) => {
      const targetId = String(data?.targetId ?? "");
      if (targetId === localId && state.playerDowned) {
        state.playerDowned = false;
        state.playerHp = 45;
        localPlayer.setDownedState(false);
        spawnFloatingText(k, localPlayer.pos.add(0, -30), "RÉANIMÉ (+45 PV) !", [110, 231, 183], 18);
        onHudSync?.();
      } else {
        const entry = remoteMap.get(targetId);
        if (entry) {
          entry.downed = false;
          entry.hp = 45;
          const rec = ensureTeammateRecord(targetId, entry.pseudo);
          rec.downed = false;
          rec.hp = 45;
        }
      }
    });

    listen("boss_beacon_hit", (data) => {
      const pid = normalizePlayerId(data);
      if (pid === localId) return;
      beaconRemoteHandler?.(data);
    });

    listen("sync_boss_state", (data) => {
      const pid = normalizePlayerId(data);
      if (!data || pid === localId) return;
      if (typeof data.hp === "number") {
        state.bossHp = Math.min(state.bossHp, Math.max(0, data.hp));
        bossStateRemoteHandler?.(data);
        onHudSync?.();
      }
    });

    listen("player_left", (data) => {
      const pid = normalizePlayerId(data);
      if (!pid || pid === localId) return;
      const entry = remoteMap.get(pid);
      if (entry) {
        entry.entity?.cleanup?.();
        remoteMap.delete(pid);
      }
      state.teammates = state.teammates.filter((m) => String(m.id) !== pid);
      onHudSync?.();
    });
  }

  const checkLocalReviveTeammate = () => {
    if (state.playerDowned) return;
    const bindings = useKeybindingsStore.getState().bindings;
    const specialKeys = getActionKaplayKeys(bindings, "boss", "special");
    if (!specialKeys.some((key) => k.isKeyDown(key))) return;

    for (const [id, entry] of remoteMap) {
      if (!entry.downed || !entry.entity?.pos) continue;
      if (localPlayer.pos.dist(entry.entity.pos) <= 75) {
        entry.downed = false;
        entry.hp = 45;
        socket?.emit?.("player_revive", {
          session_id: sessionId,
          targetId: id,
          by: localId,
        });
        playBossSfx("correct", 0.7);
        spawnFloatingText(k, entry.entity.pos.add(0, -26), "ALLIÉ RÉANIMÉ !", [110, 231, 183], 15);
        onHudSync?.();
      }
    }
  };

  const unreg = k.onUpdate(() => {
    if (state.paused) return;
    checkLocalReviveTeammate();

    if (k.time() - lastBroadcast >= 0.05) {
      lastBroadcast = k.time();
      socket?.emit?.("player_move", {
        session_id: sessionId,
        id: localId,
        x: Math.round(localPlayer.pos.x),
        y: Math.round(localPlayer.pos.y),
        flipX: Boolean(localPlayer.flipX),
        hp: state.playerHp,
        downed: state.playerDowned,
      });
    }
  });

  return {
    emitShoot: (payload) =>
      socket?.emit?.("player_action", {
        session_id: sessionId,
        id: localId,
        type: "shoot",
        ...payload,
      }),
    emitBossHp: (hp, extra = {}) =>
      socket?.emit?.("sync_boss_state", { session_id: sessionId, hp, ...extra }),
    emitBeaconHit: (beaconId, damage, newHp, destroyed) =>
      socket?.emit?.("boss_beacon_hit", {
        session_id: sessionId,
        beaconId,
        damage,
        newHp,
        destroyed,
      }),
    registerRemoteBeaconHandler: (fn) => {
      beaconRemoteHandler = fn;
    },
    registerRemoteBossStateHandler: (fn) => {
      bossStateRemoteHandler = fn;
    },
    getAliveTargets: () => {
      const list = [];
      if (!state.playerDowned && localPlayer?.exists?.()) list.push(localPlayer);
      for (const [, entry] of remoteMap) {
        if (!entry.downed && entry.entity?.exists?.()) {
          list.push(entry.entity);
        }
      }
      return list.length > 0 ? list : [localPlayer];
    },
    hasAliveAlly: () => Array.from(remoteMap.values()).some((m) => !m.downed && m.hp > 0),
    cleanup: () => {
      if (typeof unreg === "function") unreg();
      else unreg?.cancel?.();
      if (socket) {
        for (const [ev, fn] of boundListeners) {
          socket.off?.(ev, fn);
        }
      }
      boundListeners.length = 0;
      for (const [, entry] of remoteMap) {
        entry.entity?.cleanup?.();
      }
      remoteMap.clear();
    },
  };
}
