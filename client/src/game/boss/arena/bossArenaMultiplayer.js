import { spawnRemotePlayer } from "../../plongee/entities/remotePlayer.js";
import { getActionKaplayKeys, useKeybindingsStore } from "../../../store/keybindingsStore.js";
import { ARENA_W, FLOOR_Y } from "./bossArenaConfig.js";
import { spawnFloatingText } from "./arenaEffects.js";
import { playBossSfx } from "../bossAudio.js";

/**
 * Contrôleur multijoueur Co-op pour les Phases 3 et 4 dans Kaplay :
 * - Branchement Socket.IO natif (player_moved, boss_state, player_revive)
 * - Coéquipier IA de démonstration si activé (mockTeammate)
 * - Réanimation Co-op avec [E] quand un allié est au sol
 */
export function setupBossMultiplayer(k, localPlayer, state, options = {}, onHudSync) {
  const socket = options.socket || null;
  const localId = options.myId || "local";
  const remoteMap = new Map();
  let lastBroadcast = 0;
  let aiTimer = 0;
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
      const remote = spawnRemotePlayer(k, pId, p.pseudo, spawnX, FLOOR_Y - 36, idx++);
      remoteMap.set(pId, { entity: remote, pseudo: p.pseudo, hp: 100, downed: false });
      ensureTeammateRecord(pId, p.pseudo);
    }
  }

  if (socket) {
    socket.on("player_moved", (data) => {
      if (!data?.id || data.id === localId) return;
      const entry = remoteMap.get(data.id);
      if (entry?.entity?.syncState) {
        entry.entity.syncState(data);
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
    let index = 0;
    for (const [id, entry] of remoteMap) {
      if (!entry.entity?.exists?.()) continue;
      const phaseOffset = index * 1.4;
      index += 1;
      const targetX = ARENA_W * 0.5 + Math.sin(aiTimer * 1.2 + phaseOffset) * 260;
      const targetY =
        state.phase === 3
          ? 290 + Math.cos(aiTimer * 1.5 + phaseOffset) * 140
          : FLOOR_Y - 36 - Math.abs(Math.sin(aiTimer * 2.1 + phaseOffset)) * 120;
      entry.entity.syncState({
        x: targetX,
        y: targetY,
        flipX: Math.cos(aiTimer * 1.2 + phaseOffset) < 0,
        anim: state.phase === 3 ? "swim" : "walk",
        hp: entry.hp,
        o2: 80,
      });

      const rec = state.teammates.find((m) => m.id === id);
      if (rec) {
        rec.hp = entry.hp;
        rec.downed = entry.downed;
      }
    }

    // Assistance Co-op : si le joueur local tombe en multi avec allié vivant, le coéquipier IA réanime
    if (state.playerDowned && remoteMap.size > 0) {
      aiReviveProgress += dt;
      if (aiReviveProgress >= 3.2) {
        aiReviveProgress = 0;
        state.playerDowned = false;
        state.playerHp = 45;
        localPlayer.setDownedState(false);
        playBossSfx("correct", 0.75);
        spawnFloatingText(
          k,
          localPlayer.pos.add(0, -32),
          "COÉQUIPIER : RÉANIMATION !",
          [110, 231, 183],
          17,
        );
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
