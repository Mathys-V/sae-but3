import {
  REMOTE_PLAYER_PALETTES,
  attachDiverNameTag,
  resolvePlayerPaletteIndex,
  spawnRemotePlayer,
} from "../entities/remotePlayer.js";
import { stats, triggerNotification } from "../entities/stats.js";
import { sanitizeKaplayText } from "./audio.js";
import {
  formatKeyLabel,
  getActionKaplayKeys,
  useKeybindingsStore,
} from "../../../store/keybindingsStore.js";
import {
  REVIVE_HOLD_DURATION_SEC,
  REVIVE_INTERACT_RADIUS,
} from "./difficultyScaling.js";
import {
  applyHostEnemiesSnapshot,
  applyRemoteEnemyHit,
  applyRemoteEnemyRespawn,
  collectNearbyEnemiesSnapshot,
  setEnemyHitBroadcaster,
  setEnemyRespawnBroadcaster,
  setEnemySyncRole,
  stepRemoteEnemyInterpolation,
} from "./enemySyncRegistry.js";

const remotePlayers = new Map();
let activeSocket = null;
let activeSessionId = null;
let localPlayerId = null;
let lastBroadcastTime = 0;
let lastBossBroadcastTime = 0;
let lastEnemiesBroadcastTime = 0;
let boundSocketListeners = [];

function normalizePlayerId(data) {
  const raw = data?.id ?? data?.user_id;
  return raw != null ? String(raw) : "";
}

function unbindSocketEvents() {
  if (!activeSocket || boundSocketListeners.length === 0) return;
  for (const [event, fn] of boundSocketListeners) {
    activeSocket.off?.(event, fn);
  }
  boundSocketListeners = [];
}

function registerSocketListener(socket, event, handler) {
  socket.on(event, handler);
  boundSocketListeners.push([event, handler]);
}

export function setupMultiplayer(k, localPlayer, options = {}) {
  unbindSocketEvents();
  cleanupMultiplayer();

  activeSocket = options.socket || null;
  activeSessionId = options.sessionId || null;
  localPlayerId = String(options.myId ?? "local_player");
  lastBroadcastTime = 0;
  lastBossBroadcastTime = 0;
  lastEnemiesBroadcastTime = 0;
  let isHost = Boolean(options.isHost);
  const allRoster = Array.isArray(options.initialPlayers) ? options.initialPlayers : [];

  const applyHostRoleFromSnapshot = (snapshot) => {
    if (!snapshot || snapshot.host_id == null) return;
    const nextIsHost = String(snapshot.host_id) === localPlayerId;
    if (nextIsHost === isHost) return;
    isHost = nextIsHost;
    stats.isHost = nextIsHost;
    setEnemySyncRole({ isMultiplayer: Boolean(options.isMultiplayer), isHost: nextIsHost });
    console.info("[Plongee Multi] Changement d'hôte détecté -> isHost =", isHost);
  };

  let destroyLocalTag = null;
  if (options.isMultiplayer && localPlayer?.exists?.()) {
    const myPaletteIdx = resolvePlayerPaletteIndex(localPlayerId, allRoster);
    const myPalette = REMOTE_PLAYER_PALETTES[myPaletteIdx];
    localPlayer.baseTint = myPalette.color;
    localPlayer.color = k.rgb(myPalette.color[0], myPalette.color[1], myPalette.color[2]);
    const meEntry = allRoster.find((p) => normalizePlayerId(p) === localPlayerId);
    destroyLocalTag = attachDiverNameTag(k, localPlayer, meEntry?.pseudo || "Vous", myPalette);
  }

  // Création des coéquipiers déjà connectés au salon
  if (Array.isArray(options.initialPlayers)) {
    for (const p of options.initialPlayers) {
      const pid = normalizePlayerId(p);
      if (pid && pid !== localPlayerId) {
        const pIdx = resolvePlayerPaletteIndex(pid, allRoster);
        addRemotePlayer(
          k,
          pid,
          p.pseudo || `Plongeur-${pid}`,
          p.x || 0,
          p.y || -58,
          pIdx,
        );
      }
    }
  }

  if (activeSocket) {
    bindSocketEvents(k, activeSocket, () => isHost, allRoster, applyHostRoleFromSnapshot);
    setEnemyHitBroadcaster((hitPayload) => {
      activeSocket?.emit?.("plongee_enemy_hit", {
        session_id: activeSessionId,
        ...hitPayload,
      });
    });
    setEnemyRespawnBroadcaster((respawnPayload) => {
      activeSocket?.emit?.("plongee_enemy_respawn", {
        session_id: activeSessionId,
        ...respawnPayload,
      });
    });
    const syncRoomMembership = () => {
      if (!activeSessionId || !activeSocket?.connected) return;
      activeSocket.emit("join_room", { session_id: activeSessionId }, (ack) => {
        if (ack?.success && ack?.session) {
          applyHostRoleFromSnapshot(ack.session);
          if (Array.isArray(ack.session.players)) {
            reconcileRemoteRoster(k, ack.session.players, allRoster);
          }
        }
      });
    };
    registerSocketListener(activeSocket, "connect", syncRoomMembership);
    syncRoomMembership();
  }

  if (options.isMultiplayer) {
    console.info("[Plongee Multi] Init", {
      isHost,
      sessionId: activeSessionId,
      localPlayerId,
      remoteCount: remotePlayers.size,
      socketConnected: Boolean(activeSocket?.connected),
    });
  }

  const handleExtPlayerJoin = (e) => {
    const detail = e.detail;
    const pid = normalizePlayerId(detail);
    if (pid && pid !== localPlayerId && !remotePlayers.has(pid)) {
      const pIdx = resolvePlayerPaletteIndex(pid, allRoster);
      addRemotePlayer(k, pid, detail.pseudo, detail.x || 0, detail.y || -58, pIdx);
      triggerNotification(`( + ) ${detail.pseudo || "Un joueur"} a rejoint la plongee !`, [56, 189, 248], 2.5);
    }
  };

  const handleExtPlayerLeave = (e) => {
    const pid = normalizePlayerId(e?.detail);
    if (pid) {
      removeRemotePlayer(pid);
      triggerNotification("( - ) Un coequipier s est deconnecte", [248, 113, 113], 2.5);
    }
  };

  const handleSyncRoster = (e) => {
    const playersList = e?.detail?.players;
    if (Array.isArray(playersList)) {
      reconcileRemoteRoster(k, playersList, allRoster);
    }
  };

  window.addEventListener("plongee-multi-player-joined", handleExtPlayerJoin);
  window.addEventListener("plongee-multi-player-left", handleExtPlayerLeave);
  window.addEventListener("plongee-sync-roster", handleSyncRoster);

  const handleLocalBossKilled = (e) => {
    activeSocket?.emit?.("sync_boss", {
      session_id: activeSessionId,
      hp: 0,
      killed: true,
      time: e?.detail?.time || stats.gameTimer,
    });
  };
  window.addEventListener("plongee-boss-killed-local", handleLocalBossKilled);

  if (options.mock) {
    setupMockTeammate(k);
  }

  let reviveHoldSec = 0;
  let reviveTargetId = null;
  let lastRevivePingSentAt = -10;
  let rescueUiState = { nearTarget: null, holdSec: 0, isHolding: false };

  const handleLocalHurt = () => {
    if (reviveHoldSec > 0) {
      reviveHoldSec = 0;
      rescueUiState = { ...rescueUiState, holdSec: 0, isHolding: false };
    }
  };
  window.addEventListener("plongee-local-hurt", handleLocalHurt);

  const drawController = setupTeammateEdgeIndicators(k, localPlayer);
  const sosDrawController = setupSosVisualsOverlay(k, localPlayer, () => rescueUiState);

  const _anchorBuf = [];

  const syncHostEnemies = () => {
    _anchorBuf.length = 0;
    if (localPlayer?.pos) _anchorBuf.push(localPlayer.pos);
    for (const r of remotePlayers.values()) {
      if (r?.pos) _anchorBuf.push(r.pos);
    }
    const enemies = collectNearbyEnemiesSnapshot(_anchorBuf, 1650);
    if (enemies.length > 0) {
      activeSocket.emit("sync_enemies", {
        session_id: activeSessionId,
        enemies,
      });
    }
  };

  const unregisterLoop = k.onUpdate(() => {
    if (stats.isUserPaused) return;
    const now = k.time();

    if (now - lastBroadcastTime >= 0.05) {
      lastBroadcastTime = now;
      broadcastLocalState(localPlayer);
    }

    if (isHost && activeSocket && now - lastBossBroadcastTime >= 0.05) {
      lastBossBroadcastTime = now;
      broadcastHostBossState(k);
    }

    if (isHost && activeSocket && now - lastEnemiesBroadcastTime >= 0.05) {
      lastEnemiesBroadcastTime = now;
      syncHostEnemies();
    }

    if (!isHost && options.isMultiplayer) {
      stepRemoteEnemyInterpolation(k, localPlayer?.pos || null);
    }

    const res = updateCoopSosRescue(
      k,
      localPlayer,
      reviveTargetId,
      reviveHoldSec,
      lastRevivePingSentAt,
    );
    reviveTargetId = res.targetId;
    reviveHoldSec = res.holdSec;
    lastRevivePingSentAt = res.lastPingSentAt;
    rescueUiState = {
      nearTarget: res.nearTarget,
      holdSec: res.holdSec,
      isHolding: res.isHolding,
    };
    checkAllTeamSosWipe();
  });

  return {
    broadcastAction: (actionType, payload) => broadcastLocalAction(actionType, payload),
    syncBarrel: (barrelInventory) => broadcastBarrelSync(barrelInventory),
    cleanup: () => {
      if (typeof unregisterLoop === "function") {
        unregisterLoop();
      } else if (unregisterLoop && typeof unregisterLoop.cancel === "function") {
        unregisterLoop.cancel();
      }
      drawController?.cancel?.();
      sosDrawController?.cancel?.();
      destroyLocalTag?.();
      window.removeEventListener("plongee-local-hurt", handleLocalHurt);
      window.removeEventListener("plongee-multi-player-joined", handleExtPlayerJoin);
      window.removeEventListener("plongee-multi-player-left", handleExtPlayerLeave);
      window.removeEventListener("plongee-sync-roster", handleSyncRoster);
      window.removeEventListener("plongee-boss-killed-local", handleLocalBossKilled);
      unbindSocketEvents();
      setEnemyHitBroadcaster(null);
      setEnemyRespawnBroadcaster(null);
      cleanupMultiplayer();
    },
  };
}

function setupTeammateEdgeIndicators(k, localPlayer) {
  if (typeof k.onDraw !== "function") return null;
  return k.onDraw(() => {
    if (!localPlayer?.pos || remotePlayers.size === 0) return;
    const screenW = k.width();
    const screenH = k.height();

    for (const [, remote] of remotePlayers.entries()) {
      if (!remote?.pos) continue;
      const screenPos =
        typeof k.toScreen === "function"
          ? k.toScreen(remote.pos)
          : k.vec2(screenW / 2 + (remote.pos.x - localPlayer.pos.x), screenH / 2 + (remote.pos.y - localPlayer.pos.y));

      // Ne pas afficher d'indicateur si le coéquipier est déjà visible à l'écran
      if (
        screenPos.x >= 28 &&
        screenPos.x <= screenW - 28 &&
        screenPos.y >= 28 &&
        screenPos.y <= screenH - 28
      ) {
        continue;
      }

      const cx = screenW / 2;
      const cy = screenH / 2;
      const dx = screenPos.x - cx;
      const dy = screenPos.y - cy;
      const dist = Math.hypot(dx, dy) || 1;
      const ux = dx / dist;
      const uy = dy / dist;

      const edgeX = k.clamp(screenPos.x, 86, screenW - 86);
      const edgeY = k.clamp(screenPos.y, 70, screenH - 54);
      const depthM = Math.max(0, Math.round(remote.pos.y / 10));
      const cleanPseudo = String(remote.playerPseudo || "ALLIE").slice(0, 12);
      const rawLabel = remote.sosDowned
        ? `SOS ${cleanPseudo} ${depthM}M`
        : `${cleanPseudo} ${depthM}M`;
      const label = sanitizeKaplayText(rawLabel) || "ALLIE";

      const badgeRgb = remote.sosDowned
        ? [248, 113, 113]
        : remote.palette?.badge || [56, 189, 248];
      const boxW = Math.max(108, label.length * 8 + 20);

      k.drawRect({
        width: boxW,
        height: 24,
        pos: k.vec2(edgeX, edgeY),
        anchor: "center",
        color: remote.sosDowned ? k.rgb(127, 29, 29) : k.rgb(10, 18, 32),
        outline: { color: k.rgb(badgeRgb[0], badgeRgb[1], badgeRgb[2]), width: 2 },
        fixed: true,
      });
      k.drawText({
        text: label,
        size: 11,
        font: "Silkscreen",
        pos: k.vec2(edgeX, edgeY),
        anchor: "center",
        color: k.rgb(badgeRgb[0], badgeRgb[1], badgeRgb[2]),
        fixed: true,
      });

      // Flèche polygonale propre orientée vers le coéquipier hors champ
      const tipX = edgeX + ux * (boxW / 2 + 12);
      const tipY = edgeY + uy * 20;
      const perpX = -uy * 6;
      const perpY = ux * 6;
      const baseX = tipX - ux * 10;
      const baseY = tipY - uy * 10;
      k.drawPolygon({
        pts: [
          k.vec2(tipX, tipY),
          k.vec2(baseX + perpX, baseY + perpY),
          k.vec2(baseX - perpX, baseY - perpY),
        ],
        color: k.rgb(badgeRgb[0], badgeRgb[1], badgeRgb[2]),
        fixed: true,
      });
    }
  });
}

function checkAllTeamSosWipe() {
  if (!stats.isMultiplayer || !stats.isSosDowned) return;
  const anyRemoteAlive = Array.from(remotePlayers.values()).some((r) => !r.sosDowned);
  if (!anyRemoteAlive) {
    stats.sosRemainingSec = 0;
  }
}

function drawDiverSosBubble(k, entityPos, remainingSec) {
  if (!entityPos || typeof k.toScreen !== "function") return;
  const sp = k.toScreen(entityPos);
  if (
    !sp ||
    sp.x < -80 ||
    sp.x > k.width() + 80 ||
    sp.y < -80 ||
    sp.y > k.height() + 80
  ) {
    return;
  }

  const t = k.time();
  const radius = Math.round(40 + Math.sin(t * 5) * 4);
  const cx = Math.round(sp.x);
  const cy = Math.round(sp.y);

  // Bulle protectrice cyan translucide + anneau lumineux
  k.drawCircle({
    pos: k.vec2(cx, cy),
    radius,
    color: k.rgb(56, 189, 248),
    opacity: 0.22 + 0.08 * Math.sin(t * 6),
    outline: { color: k.rgb(186, 230, 253), width: 3, join: "none" },
    fixed: true,
  });
  k.drawCircle({
    pos: k.vec2(cx - Math.round(radius * 0.32), cy - Math.round(radius * 0.34)),
    radius: 7,
    color: k.rgb(255, 255, 255),
    opacity: 0.55,
    fixed: true,
  });

  // Mini bulles ascendantes autour de la bulle SOS
  for (let i = 0; i < 3; i += 1) {
    const phase = (t * 0.9 + i * 0.33) % 1;
    const bx = cx + Math.sin(t * 3 + i * 2.1) * (radius * 0.72);
    const by = cy + radius * 0.65 - phase * (radius * 1.65);
    k.drawCircle({
      pos: k.vec2(bx, by),
      radius: 3.5,
      color: k.rgb(186, 230, 253),
      opacity: (1 - phase) * 0.75,
      fixed: true,
    });
  }

  // Badge SOS XXs en bas de la bulle
  const secVal = Math.max(0, Math.ceil(Number(remainingSec) || 0));
  const tagText = secVal > 0 ? `SOS ${secVal}S` : "BULLE SOS";
  k.drawRect({
    width: 96,
    height: 22,
    pos: k.vec2(cx, cy + radius + 12),
    anchor: "center",
    color: k.rgb(127, 29, 29),
    opacity: 0.95,
    outline: { color: k.rgb(248, 113, 113), width: 2 },
    fixed: true,
  });
  k.drawText({
    text: tagText,
    size: 13,
    font: "Silkscreen",
    pos: k.vec2(cx, cy + radius + 12),
    anchor: "center",
    color: k.rgb(254, 226, 226),
    fixed: true,
  });
}

function getInteractKeyLabel() {
  return formatKeyLabel(
    useKeybindingsStore.getState().bindings?.plongee?.interact?.primary || "e",
  );
}

function getSosRespawnKeyLabel() {
  return formatKeyLabel(
    useKeybindingsStore.getState().bindings?.plongee?.sosRespawn?.primary || "r",
  );
}

function drawProgressBar(k, cx, cy, barW, progress) {
  const clamped = Math.max(0, Math.min(1, Number(progress) || 0));
  const fillW = Math.max(4, Math.round(barW * clamped));
  k.drawRect({
    width: barW,
    height: 10,
    pos: k.vec2(cx, cy),
    anchor: "center",
    color: k.rgb(18, 32, 48),
    outline: { color: k.rgb(74, 222, 128), width: 1.5 },
    fixed: true,
  });
  k.drawRect({
    width: fillW,
    height: 8,
    pos: k.vec2(cx - barW / 2, cy),
    anchor: "left",
    color: k.rgb(74, 222, 128),
    fixed: true,
  });
}

function drawDownedHudBanner(k) {
  const cx = Math.round(k.width() / 2);
  const cy = 96;
  const interactKey = getInteractKeyLabel();
  const respawnKey = getSosRespawnKeyLabel();
  const beingRevived = Boolean(stats.sosBeingRevived);
  const pct = Math.round(Math.max(0, Math.min(1, stats.sosReviveProgress || 0)) * 100);
  const secLeft = Math.max(0, Math.ceil(stats.sosRemainingSec || 0));

  const rawTitle = beingRevived
    ? `REANIMATION PAR ${String(stats.sosReviverPseudo || "ALLIE").slice(0, 12).toUpperCase()} : ${pct}%`
    : `BULLE SOS - ${secLeft}S | TOUCHE ${respawnKey} : REAPPARAITRE | ALLIE : ${interactKey} (${REVIVE_HOLD_DURATION_SEC}S)`;
  const title = sanitizeKaplayText(rawTitle) || "BULLE SOS";
  const boxW = Math.min(k.width() - 32, Math.max(460, title.length * 10 + 36));
  const borderColor = beingRevived ? k.rgb(74, 222, 128) : k.rgb(56, 189, 248);

  k.drawRect({
    width: boxW,
    height: beingRevived ? 54 : 38,
    pos: k.vec2(cx, cy),
    anchor: "center",
    color: k.rgb(6, 14, 28),
    opacity: 0.94,
    outline: { color: borderColor, width: 2.5 },
    fixed: true,
  });
  k.drawText({
    text: title,
    size: 14,
    font: "Silkscreen",
    pos: k.vec2(cx, beingRevived ? cy - 10 : cy),
    anchor: "center",
    color: k.rgb(255, 255, 255),
    fixed: true,
  });

  if (beingRevived) {
    drawProgressBar(k, cx, cy + 14, boxW - 44, stats.sosReviveProgress);
  }
}

function drawRescuerPrompt(k, rescueState) {
  const target = rescueState?.nearTarget?.remote;
  if (!target?.pos || typeof k.toScreen !== "function") return;
  const sp = k.toScreen(target.pos);
  if (!sp) return;

  const interactKey = getInteractKeyLabel();
  const holding = Boolean(rescueState.isHolding);
  const progress = Math.max(0, Math.min(1, (rescueState.holdSec || 0) / REVIVE_HOLD_DURATION_SEC));
  const label = holding
    ? `REANIMATION ${(rescueState.holdSec || 0).toFixed(1)}S / ${REVIVE_HOLD_DURATION_SEC}.0S`
    : `MAINTENIR TOUCHE ${interactKey} POUR REANIMER (${REVIVE_HOLD_DURATION_SEC}S)`;
  const boxW = Math.max(290, label.length * 10 + 30);
  const px = k.clamp(Math.round(sp.x), boxW / 2 + 12, k.width() - boxW / 2 - 12);
  const py = k.clamp(Math.round(sp.y + 82), 56, k.height() - 48);

  k.drawRect({
    width: boxW,
    height: holding ? 50 : 32,
    pos: k.vec2(px, py),
    anchor: "center",
    color: k.rgb(6, 16, 30),
    opacity: 0.95,
    outline: { color: holding ? k.rgb(74, 222, 128) : k.rgb(250, 204, 21), width: 2.5 },
    fixed: true,
  });
  k.drawText({
    text: label,
    size: 13,
    font: "Silkscreen",
    pos: k.vec2(px, holding ? py - 9 : py),
    anchor: "center",
    color: k.rgb(255, 255, 255),
    fixed: true,
  });

  if (holding) {
    drawProgressBar(k, px, py + 12, boxW - 28, progress);
  }
}

function setupSosVisualsOverlay(k, localPlayer, getRescueState) {
  if (typeof k.onDraw !== "function") return null;
  return k.onDraw(() => {
    if (stats.isSosDowned && localPlayer?.pos) {
      drawDiverSosBubble(k, localPlayer.pos, stats.sosRemainingSec);
      drawDownedHudBanner(k);
    }

    for (const [, remote] of remotePlayers.entries()) {
      if (remote?.sosDowned && remote?.pos) {
        drawDiverSosBubble(k, remote.pos, remote.sosRemainingSec);
      }
    }

    if (!stats.isSosDowned) {
      drawRescuerPrompt(k, getRescueState());
    }
  });
}

function updateCoopSosRescue(k, localPlayer, currentTargetId, holdSec, lastPingSentAt) {
  if (stats.isSosDowned || !localPlayer?.pos || remotePlayers.size === 0) {
    return { nearTarget: null, targetId: null, holdSec: 0, isHolding: false, lastPingSentAt };
  }

  let nearest = null;
  let minDist = REVIVE_INTERACT_RADIUS;
  for (const [id, remote] of remotePlayers.entries()) {
    if (!remote.sosDowned || !remote.pos) continue;
    const d = Math.hypot(localPlayer.pos.x - remote.pos.x, localPlayer.pos.y - remote.pos.y);
    if (d <= minDist) {
      minDist = d;
      nearest = { id, remote };
    }
  }

  if (!nearest) {
    return { nearTarget: null, targetId: null, holdSec: 0, isHolding: false, lastPingSentAt };
  }

  const interactKeys = getActionKaplayKeys(useKeybindingsStore.getState().bindings, "plongee", "interact");
  const isHolding = interactKeys.some((key) => k.isKeyDown(key));
  if (!isHolding) {
    return { nearTarget: nearest, targetId: nearest.id, holdSec: 0, isHolding: false, lastPingSentAt };
  }

  const nextHold = currentTargetId === nearest.id ? holdSec + k.dt() : k.dt();
  const now = k.time();
  let nextPing = lastPingSentAt;
  if (now - lastPingSentAt >= 0.18) {
    nextPing = now;
    broadcastLocalAction("revive_progress", {
      targetId: nearest.id,
      progress: Math.min(1, nextHold / REVIVE_HOLD_DURATION_SEC),
    });
  }

  if (nextHold >= REVIVE_HOLD_DURATION_SEC) {
    nearest.remote.sosDowned = false;
    activeSocket?.emit?.("plongee_player_revive", {
      session_id: activeSessionId,
      targetId: nearest.id,
      by: localPlayerId,
    });
    triggerNotification(
      `🩺 ${nearest.remote.playerPseudo || "Coéquipier"} réanimé (35% PV / 40% AIR) !`,
      [110, 231, 183],
      3,
    );
    return { nearTarget: null, targetId: null, holdSec: 0, isHolding: false, lastPingSentAt: now };
  }

  return {
    nearTarget: nearest,
    targetId: nearest.id,
    holdSec: nextHold,
    isHolding: true,
    lastPingSentAt: nextPing,
  };
}

function broadcastHostBossState(k) {
  if (stats.bossDefeated) return;
  const bosses = k.get("requin-boss");
  const boss = bosses[0];
  if (!boss?.exists?.()) return;
  activeSocket.emit("sync_boss", {
    session_id: activeSessionId,
    hp: Math.round(boss.hp()),
    x: Math.round(boss.pos.x),
    y: Math.round(boss.pos.y),
    flipX: Boolean(boss.flipX),
    state: boss.state,
  });
}

function reconcileRemoteRoster(k, playersList = [], allRoster = []) {
  const validIds = new Set(
    (playersList || []).map((p) => normalizePlayerId(p)).filter(Boolean),
  );
  for (const existingId of Array.from(remotePlayers.keys())) {
    if (!validIds.has(existingId)) {
      removeRemotePlayer(existingId);
      checkAllTeamSosWipe();
    }
  }
  const mergedRoster = (allRoster && allRoster.length > 0) ? allRoster : playersList;
  for (const p of playersList || []) {
    const pid = normalizePlayerId(p);
    if (pid && pid !== localPlayerId && !remotePlayers.has(pid)) {
      const pIdx = resolvePlayerPaletteIndex(pid, mergedRoster);
      addRemotePlayer(k, pid, p.pseudo, p.x ?? 0, p.y ?? -58, pIdx);
    }
  }
}

function bindSocketEvents(
  k,
  socket,
  getIsHost = () => false,
  allRoster = [],
  onRoomSnapshot = null,
) {
  registerSocketListener(socket, "room_state", (snapshot) => {
    if (!snapshot || Number(snapshot.session_id) !== Number(activeSessionId)) return;
    onRoomSnapshot?.(snapshot);
    if (Array.isArray(snapshot.players)) {
      reconcileRemoteRoster(k, snapshot.players, allRoster);
    }
  });

  registerSocketListener(socket, "player_joined", (data) => {
    const pid = normalizePlayerId(data);
    if (pid && pid !== localPlayerId && !remotePlayers.has(pid)) {
      const pIdx = resolvePlayerPaletteIndex(pid, allRoster);
      addRemotePlayer(k, pid, data.pseudo, data.x, data.y, pIdx);
    }
  });

  registerSocketListener(socket, "player_moved", (data) => {
    const pid = normalizePlayerId(data);
    if (!pid || pid === localPlayerId) return;
    const remote = remotePlayers.get(pid);
    if (remote?.syncState) {
      remote.syncState(data);
      remote.sosDowned = Boolean(data.sosDowned);
      remote.sosRemainingSec = Number(data.sosRemainingSec || 0);
    }
  });

  registerSocketListener(socket, "player_action", (data) => {
    const pid = normalizePlayerId(data);
    if (!pid || pid === localPlayerId) return;
    const remote = remotePlayers.get(pid);
    if (data.type === "revive_progress" && String(data.targetId ?? "") === localPlayerId) {
      window.dispatchEvent(
        new CustomEvent("plongee-local-revive-progress", {
          detail: {
            progress: Number(data.progress || 0),
            byPseudo: data.pseudo || remote?.playerPseudo || "Allie",
          },
        }),
      );
      return;
    }
    if (!remote) return;
    if (data.type === "attack" && remote.playAttack) {
      remote.playAttack(data.dir || 1);
    } else if (data.type === "npc_hit") {
      for (const npc of k.get("fisherman")) {
        npc.hurt?.(0);
      }
    } else if (data.type === "hurt" && remote.playHurt) {
      remote.playHurt();
    } else if (data.type === "sos_downed") {
      remote.sosDowned = true;
      remote.sosRemainingSec = Number(data.sosRemainingSec || 30);
      triggerNotification(`🆘 ${remote.playerPseudo || "Un plongeur"} est en bulle SOS !`, [56, 189, 248], 3);
    }
  });

  registerSocketListener(socket, "plongee_player_revive", (data) => {
    const targetId = String(data?.targetId ?? "");
    if (targetId === localPlayerId) {
      window.dispatchEvent(new CustomEvent("plongee-local-revived"));
    } else {
      const remote = remotePlayers.get(targetId);
      if (remote) remote.sosDowned = false;
    }
  });

  registerSocketListener(socket, "plongee_enemy_hit", (data) => {
    const pid = normalizePlayerId(data);
    if (pid === localPlayerId) return;
    applyRemoteEnemyHit(k, data);
  });

  registerSocketListener(socket, "sync_enemies", (data) => {
    if (getIsHost()) return;
    applyHostEnemiesSnapshot(k, data?.enemies);
  });

  registerSocketListener(socket, "plongee_enemy_respawn", (data) => {
    if (getIsHost()) return;
    applyRemoteEnemyRespawn(data?.enemyId, data?.x, data?.y);
  });

  registerSocketListener(socket, "player_left", (data) => {
    const pid = normalizePlayerId(data);
    if (pid) {
      removeRemotePlayer(pid);
      checkAllTeamSosWipe();
    }
  });

  registerSocketListener(socket, "sync_barrel", (data) => {
    if (Array.isArray(data?.barrelInventory)) {
      stats.barrelInventory = data.barrelInventory;
      window.dispatchEvent(new CustomEvent("plongee-inventory-updated"));
    }
  });

  const applyRemoteBossKilled = (bosses, time) => {
    stats.bossDefeated = true;
    stats.bossActive = false;
    stats.isTimerRunning = false;
    for (const b of bosses) {
      if (b.exists?.()) k.destroy(b);
    }
    window.dispatchEvent(
      new CustomEvent("plongee-victory", {
        detail: { time: time || stats.gameTimer },
      }),
    );
  };

  const applyRemoteBossState = (b, data) => {
    b.setHP?.(data.hp);
    if (Number.isFinite(data.x) && Number.isFinite(data.y)) {
      const target = k.vec2(data.x, data.y);
      if (!b.netTargetPos || b.pos.dist(target) > 900) {
        b.pos = target;
      }
      b.netTargetPos = target;
    }
    if (data.state && b.state !== data.state && typeof b.enterState === "function") {
      b.enterState(data.state);
    }
    if (typeof data.flipX === "boolean") {
      b.flipX = data.flipX;
    }
  };

  registerSocketListener(socket, "sync_boss", (data) => {
    if (!data || typeof data.hp !== "number" || stats.bossDefeated) return;
    if (getIsHost() && !data.killed) return;
    stats.bossHp = data.hp;
    const bosses = k.get("requin-boss");
    if (data.killed || data.hp <= 0) {
      applyRemoteBossKilled(bosses, data.time);
      return;
    }
    for (const b of bosses) {
      applyRemoteBossState(b, data);
    }
  });
}

export function addRemotePlayer(k, id, pseudo, x = 0, y = -58, paletteIndex = undefined) {
  const key = String(id);
  if (remotePlayers.has(key)) {
    removeRemotePlayer(key);
  }
  const colorIdx = paletteIndex !== undefined ? paletteIndex : remotePlayers.size;
  const remote = spawnRemotePlayer(k, key, pseudo, x, y, colorIdx);
  remote.playerPseudo = pseudo || `Plongeur-${key}`;
  remote.sosDowned = false;
  remotePlayers.set(key, remote);
  return remote;
}

export function removeRemotePlayer(id) {
  const key = String(id);
  const player = remotePlayers.get(key);
  player?.cleanup?.();
  remotePlayers.delete(key);
}

function broadcastLocalState(player) {
  if (!player?.pos) return;
  const fallbackAnim = player.pos.y > 0 ? "idle" : "idle-boat";
  const payload = {
    session_id: activeSessionId,
    id: localPlayerId,
    x: Math.round(player.pos.x),
    y: Math.round(player.pos.y),
    flipX: Boolean(player.flipX),
    anim: player.curAnim?.() || fallbackAnim,
    hp: Math.round(stats.hp),
    o2: Math.round(stats.o2),
    sosDowned: Boolean(stats.isSosDowned),
    sosRemainingSec: Math.ceil(stats.sosRemainingSec || 0),
  };

  activeSocket?.emit?.("player_move", payload);
  window.dispatchEvent(new CustomEvent("plongee-local-player-moved", { detail: payload }));
}

export function broadcastLocalAction(type, data = {}) {
  const payload = {
    session_id: activeSessionId,
    id: localPlayerId,
    type,
    ...data,
  };
  activeSocket?.emit?.("player_action", payload);
}

export function broadcastBarrelSync(barrelInventory) {
  activeSocket?.emit?.("sync_barrel", {
    session_id: activeSessionId,
    barrelInventory,
  });
}

function setupMockTeammate(k) {
  const mockId = "mock_coop_player";
  const bot = addRemotePlayer(k, mockId, "Coéquipier (Démo)", 45, -58, 0);
  let botTimer = 0;
  k.onUpdate(() => {
    if (!bot.exists()) return;
    botTimer += k.dt();
    const mockX = 45 + Math.sin(botTimer * 1.5) * 60;
    const mockY = -58 + Math.max(0, Math.sin(botTimer * 0.8) * 220);
    bot.syncState({
      x: mockX,
      y: mockY,
      flipX: Math.cos(botTimer * 1.5) < 0,
      anim: mockY > 0 ? "swim" : "walk",
      hp: 100,
      o2: 55,
    });
  });
}

export function cleanupMultiplayer() {
  for (const [, player] of remotePlayers) {
    player?.cleanup?.();
  }
  remotePlayers.clear();
}
