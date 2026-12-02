import { getActionKaplayKeys, useKeybindingsStore } from "../../../store/keybindingsStore.js";
import { ARENA_W, FLOOR_Y } from "./bossArenaConfig.js";
import { sanitizeKaplayText, spawnFloatingText, spawnImpactRing } from "./arenaEffects.js";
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

function fireAllySupportBolt(k, origin, target, isPhase3) {
  if (!target?.exists?.()) return;
  const dir = target.pos.sub(origin);
  if (dir.len() < 4) return;
  const unitDir = dir.unit();
  const angleDeg = (Math.atan2(unitDir.y, unitDir.x) * 180) / Math.PI;

  const bolt = k.add([
    k.sprite("proj-player-bolt"),
    k.pos(origin.x, origin.y),
    k.anchor("center"),
    k.rotate(angleDeg),
    k.scale(0.95),
    k.area({ shape: new k.Rect(k.vec2(0, 0), 14, 9) }),
    k.z(60),
    "ally-support-bolt",
  ]);

  let alive = true;
  const killBolt = () => {
    alive = false;
    if (bolt.exists()) k.destroy(bolt);
  };

  bolt.onUpdate(() => {
    if (!alive) return;
    bolt.pos.x += unitDir.x * 540 * k.dt();
    bolt.pos.y += unitDir.y * 540 * k.dt();
    if (bolt.pos.x < 0 || bolt.pos.x > ARENA_W || bolt.pos.y < 0 || bolt.pos.y > FLOOR_Y + 40) {
      killBolt();
    }
  });

  if (isPhase3) {
    bolt.onCollide("phase3-beacon", (beacon) => {
      if (!alive) return;
      spawnImpactRing(k, bolt.pos, [125, 211, 252]);
      beacon.hitBeacon?.(6);
      killBolt();
    });
    return;
  }

  bolt.onCollide("doyen-boss", (boss) => {
    if (!alive) return;
    spawnImpactRing(k, bolt.pos, [125, 211, 252]);
    boss.takeBossDamage?.(5, false);
    killBolt();
  });
}

function findAiSupportTarget(k, phase) {
  const list = phase === 3 ? k.get("phase3-beacon") : k.get("doyen-boss");
  return list.find((item) => item.exists()) || null;
}

/**
 * Contrôleur multijoueur Co-op pour les Phases 3 et 4 dans Kaplay :
 * - Branchement Socket.IO natif (player_moved, player_revive)
 * - Coéquipier IA de démonstration si activé (mockTeammate) avec entité dédiée à l'arène
 * - Réanimation Co-op avec [E] quand un allié est au sol
 */
export function setupBossMultiplayer(k, localPlayer, state, options = {}, onHudSync) {
  const socket = options.socket || null;
  const localId = options.myId || "local";
  const remoteMap = new Map();
  let lastBroadcast = 0;
  let aiTimer = 0;
  let aiShootTimer = 0.9;
  let aiReviveProgress = 0;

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

  const updateMockAllies = (dt) => {
    if (!options.mockTeammate) return;
    aiTimer += dt;
    aiShootTimer -= dt;
    const isPhase3 = state.phase === 3;
    const shouldShoot = aiShootTimer <= 0;
    if (shouldShoot) aiShootTimer = 1.25;

    let index = 0;
    for (const [id, entry] of remoteMap) {
      if (!entry.entity?.exists?.()) continue;
      const phaseOffset = index * 1.4;
      index += 1;
      const targetX = ARENA_W * 0.5 + Math.sin(aiTimer * 1.2 + phaseOffset) * 260;
      const targetY = isPhase3 ? 330 + Math.cos(aiTimer * 1.5 + phaseOffset) * 120 : FLOOR_Y - 34;

      entry.entity.syncState({
        x: targetX,
        y: targetY,
        flipX: Math.cos(aiTimer * 1.2 + phaseOffset) < 0,
        mode: isPhase3 ? "swim" : "walk",
        hp: entry.hp,
      });

      if (shouldShoot) {
        const target = findAiSupportTarget(k, state.phase);
        if (target) {
          fireAllySupportBolt(k, entry.entity.pos, target, isPhase3);
        }
      }

      const rec = state.teammates.find((m) => m.id === id);
      if (rec) {
        rec.hp = entry.hp;
        rec.downed = entry.downed;
      }
    }

    if (state.playerDowned && remoteMap.size > 0) {
      aiReviveProgress += dt;
      if (aiReviveProgress >= 3.2) {
        aiReviveProgress = 0;
        state.playerDowned = false;
        state.playerHp = 45;
        localPlayer.setDownedState(false);
        playBossSfx("correct", 0.75);
        spawnFloatingText(k, localPlayer.pos.add(0, -32), "COÉQUIPIER : RÉANIMATION !", [110, 231, 183], 17);
        onHudSync?.();
      }
    } else {
      aiReviveProgress = 0;
    }
  };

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
    const dt = k.dt();
    updateMockAllies(dt);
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
