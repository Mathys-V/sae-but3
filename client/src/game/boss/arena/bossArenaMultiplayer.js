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
 * Contrôleur multijoueur Co-op pour les Phases 3 et 4 dans Kaplay :
 * - Branchement Socket.IO natif (player_moved, player_revive, player_move, player_action, sync_boss_state)
 * - Réanimation Co-op avec [E] quand un coéquipier est au sol
 */
export function setupBossMultiplayer(k, localPlayer, state, options = {}, onHudSync) {
  const socket = options.socket || null;
  const localId = options.myId || "local";
  const remoteMap = new Map();
  let lastBroadcast = 0;

  const ensureTeammateRecord = (id, pseudo) => {
    const existing = state.teammates.find((m) => m.id === id);
    if (existing) return existing;
    const rec = { id, pseudo, hp: 100, downed: false };
    state.teammates.push(rec);
    return rec;
  };

  if (Array.isArray(options.initialPlayers)) {
    let idx = 0;
    for (const p of options.initialPlayers) {
      const pId = p.id || p.pseudo;
      if (pId === localId || p.isMe) continue;
      const spawnX = ARENA_W * 0.35 + idx * 80;
      const ally = spawnBossArenaAlly(k, pId, p.pseudo, spawnX, FLOOR_Y - 34, idx++);
      remoteMap.set(pId, { entity: ally, pseudo: p.pseudo, hp: 100, downed: false });
      ensureTeammateRecord(pId, p.pseudo);
    }
  }

  if (socket) {
    socket.on("player_moved", (data) => {
      if (!data?.id || data.id === localId) return;
      const entry = remoteMap.get(data.id);
      if (entry?.entity?.syncState) {
        entry.entity.syncState({
          ...data,
          mode: state.phase === 3 ? "swim" : "walk",
        });
        entry.hp = typeof data.hp === "number" ? data.hp : entry.hp;
        entry.downed = Boolean(data.downed);
        const rec = ensureTeammateRecord(data.id, entry.pseudo);
        rec.hp = entry.hp;
        rec.downed = entry.downed;
      }
    });

    socket.on("player_revive", (data) => {
      if (data?.targetId === localId && state.playerDowned) {
        state.playerDowned = false;
        state.playerHp = 45;
        localPlayer.setDownedState(false);
        spawnFloatingText(k, localPlayer.pos.add(0, -30), "RÉANIMÉ (+45 PV) !", [110, 231, 183], 18);
        onHudSync?.();
      }
    });
  }

  const checkLocalReviveTeammate = () => {
    const bindings = useKeybindingsStore.getState().bindings;
    const specialKeys = getActionKaplayKeys(bindings, "boss", "special");
    if (!specialKeys.some((key) => k.isKeyDown(key))) return;

    for (const [id, entry] of remoteMap) {
      if (!entry.downed || !entry.entity?.pos) continue;
      if (localPlayer.pos.dist(entry.entity.pos) <= 70) {
        entry.downed = false;
        entry.hp = 45;
        socket?.emit?.("player_revive", { targetId: id, by: localId });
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
    emitShoot: (payload) => socket?.emit?.("player_action", { id: localId, type: "shoot", ...payload }),
    emitBossHp: (hp) => socket?.emit?.("sync_boss_state", { hp }),
    hasAliveAlly: () => Array.from(remoteMap.values()).some((m) => !m.downed && m.hp > 0),
    cleanup: () => {
      if (typeof unreg === "function") unreg();
      else unreg?.cancel?.();
      for (const [, entry] of remoteMap) {
        entry.entity?.cleanup?.();
      }
      remoteMap.clear();
    },
  };
}
