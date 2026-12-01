import { stats } from "../entities/stats.js";
import { sanitizeKaplayText } from "./audio.js";
import { formatKeyLabel, useKeybindingsStore } from "../../../store/keybindingsStore.js";

const MAX_DEPTH = 12000;
const DIVISEUR_PROFONDEUR = 35;
const ZONE3_GUIDANCE_MIN_Y = 6800;
const BOSS_RADAR_RANGE = 3800;
const DEPTH_GAUGE_TOP = 96;
const DEPTH_GAUGE_SPAN = 292;

function setupDepthMarkers(k) {
  const markers = [
    { yWorld: 3000, label: "85m", color: [56, 189, 248], textColor: [186, 230, 253], opacity: 0.72, h: 2 },
    { yWorld: 7000, label: "200m", color: [129, 140, 248], textColor: [199, 210, 254], opacity: 0.75, h: 2 },
    { yWorld: 10500, label: "BOSS", color: [248, 113, 113], textColor: [254, 202, 202], opacity: 0.88, h: 3 },
  ];

  for (const m of markers) {
    const yScreen = DEPTH_GAUGE_TOP + (m.yWorld / MAX_DEPTH) * DEPTH_GAUGE_SPAN;
    k.add([
      k.rect(18, m.h),
      k.pos(17, yScreen),
      k.color(...m.color),
      k.opacity(m.opacity),
      k.fixed(),
      k.z(101),
    ]);
    k.add([
      k.text(m.label, { size: 11, font: "Silkscreen" }),
      k.pos(39, yScreen - 5),
      k.color(...m.textColor),
      k.opacity(m.opacity),
      k.fixed(),
      k.z(100),
    ]);
  }
}

function createHypoxiaOverlay(k) {
  const w = k.width();
  const h = k.height();
  const thickness = 10;
  const strips = [
    k.add([k.rect(w, thickness), k.pos(0, 0), k.color(239, 68, 68), k.opacity(0), k.fixed(), k.z(95)]),
    k.add([k.rect(w, thickness), k.pos(0, h - thickness), k.color(239, 68, 68), k.opacity(0), k.fixed(), k.z(95)]),
    k.add([k.rect(thickness, h), k.pos(0, 0), k.color(239, 68, 68), k.opacity(0), k.fixed(), k.z(95)]),
    k.add([k.rect(thickness, h), k.pos(w - thickness, 0), k.color(239, 68, 68), k.opacity(0), k.fixed(), k.z(95)]),
  ];

  const warningText = k.add([
    k.text("AIR CRITIQUE !", { size: 15, font: "Silkscreen" }),
    k.pos(w / 2, 68),
    k.anchor("center"),
    k.color(254, 202, 202),
    k.opacity(0),
    k.fixed(),
    k.z(125),
  ]);

  let wasActive = false;

  const update = (player, o2Bar) => {
    const isCritical =
      Boolean(player?.pos) &&
      player.pos.y > 0 &&
      !stats.bossDefeated &&
      (stats.maxO2 || 0) > 0 &&
      stats.o2 / stats.maxO2 <= 0.2;

    if (isCritical) {
      wasActive = true;
      const borderAlpha = 0.23 + 0.13 * Math.sin(k.time() * 7);
      for (const strip of strips) {
        strip.opacity = borderAlpha;
      }
      warningText.opacity = 0.65 + 0.35 * Math.sin(k.time() * 9);
      o2Bar.opacity = 0.55 + 0.45 * Math.sin(k.time() * 9);
    } else if (wasActive) {
      wasActive = false;
      for (const strip of strips) {
        strip.opacity = 0;
      }
      warningText.opacity = 0;
      o2Bar.opacity = 1;
    }
  };

  return { update };
}

/**
 * Formate un nombre de secondes sous la forme textuelle "MM:SS".
 * @param {number} seconds - Durée en secondes.
 * @returns {string} Durée formatée.
 */
function formatTime(seconds) {
  if (typeof seconds !== "number" || Number.isNaN(seconds) || seconds < 0) {
    return "00:00";
  }
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = Math.floor(seconds % 60);
  return `${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
}

/**
 * Crée un panneau de fond discret derrière les indicateurs HUD pour garantir la lisibilité.
 */
function addHudPanel(k, x, y, w, h, anchor = "topleft") {
  return k.add([
    k.rect(w, h, { radius: 4 }),
    k.pos(x, y),
    k.anchor(anchor),
    k.color(8, 16, 28),
    k.opacity(0.72),
    k.outline(2, k.rgb(56, 108, 150)),
    k.fixed(),
    k.z(99),
  ]);
}

/**
 * Construit le sonar / flèche directionnelle qui guide le joueur vers le Boss en Zone 3
 * lorsqu'il se trouve à distance moyenne mais hors écran.
 */
function createBossRadarHUD(k) {
  const badgeBg = k.add([
    k.rect(148, 36, { radius: 4 }),
    k.pos(k.width() / 2, k.height() / 2),
    k.anchor("center"),
    k.color(35, 8, 14),
    k.outline(2, k.rgb(248, 113, 113)),
    k.fixed(),
    k.z(130),
    k.opacity(0),
  ]);

  const arrow = k.add([
    k.sprite("depth-cursor"),
    k.pos(k.width() / 2, k.height() / 2),
    k.anchor("center"),
    k.scale(2.2),
    k.rotate(0),
    k.color(255, 95, 95),
    k.fixed(),
    k.z(132),
    k.opacity(0),
  ]);

  const label = k.add([
    k.text("BOSS", { size: 15, font: "Silkscreen" }),
    k.pos(k.width() / 2, k.height() / 2),
    k.anchor("center"),
    k.color(254, 202, 202),
    k.fixed(),
    k.z(131),
    k.opacity(0),
  ]);

  const hide = () => {
    if (badgeBg.opacity !== 0) {
      badgeBg.opacity = 0;
      arrow.opacity = 0;
      label.opacity = 0;
    }
  };

  let cachedDistM = -1;

  const update = (player) => {
    if (!player?.pos || stats.bossDefeated || stats.bossActive) {
      hide();
      return;
    }
    if (player.pos.y < ZONE3_GUIDANCE_MIN_Y || !stats.bossPos) {
      hide();
      return;
    }

    const dx = stats.bossPos.x - player.pos.x;
    const dy = stats.bossPos.y - player.pos.y;
    const dist = Math.hypot(dx, dy);

    if (dist > BOSS_RADAR_RANGE || dist < 10) {
      hide();
      return;
    }

    const cx = k.width() / 2;
    const cy = k.height() / 2;
    const halfW = cx - 96;
    const halfH = cy - 78;
    const edgeScale = Math.min(
      Math.abs(dx) > 0.001 ? halfW / Math.abs(dx) : Infinity,
      Math.abs(dy) > 0.001 ? halfH / Math.abs(dy) : Infinity,
    );

    const targetX = cx + dx * edgeScale;
    const targetY = cy + dy * edgeScale;
    const angleRad = Math.atan2(dy, dx);

    const proximity = 1 - dist / BOSS_RADAR_RANGE;
    const pulse = 0.72 + 0.28 * Math.sin(k.time() * (4 + proximity * 8));

    badgeBg.pos = k.vec2(targetX, targetY);
    badgeBg.opacity = 0.9 * pulse;
    label.pos = k.vec2(targetX, targetY);
    label.opacity = pulse;

    // Place la flèche légèrement en avant du badge dans la direction du boss
    arrow.pos = k.vec2(
      targetX + Math.cos(angleRad) * 62,
      targetY + Math.sin(angleRad) * 28,
    );
    arrow.angle = (angleRad * 180) / Math.PI;
    arrow.opacity = pulse;

    const distM = Math.max(1, Math.round(dist / DIVISEUR_PROFONDEUR));
    if (distM !== cachedDistM) {
      cachedDistM = distM;
      label.text = `BOSS ${distM}m`;
    }
  };

  return { update };
}

/**
 * Initialise l'ensemble des éléments de l'affichage tête haute (HUD) en jeu :
 * jauge de profondeur, barres d'Air et de PV, chronomètre speedrun, inventaire,
 * sonar Boss en Zone 3, bannières d'interaction et barre de vie du Boss final.
 *
 * @param {import("kaplay").KaplayCtx} k - Instance du contexte Kaplay.
 * @param {import("kaplay").GameObj} player - Référence de l'entité joueur.
 */
export function setupUI(k, player) {
  // --- 1. JAUGE DE PROFONDEUR ---
  k.add([
    k.rect(16, 300, { radius: 3 }),
    k.pos(18, DEPTH_GAUGE_TOP),
    k.color(8, 16, 28),
    k.opacity(0.75),
    k.outline(2, k.rgb(56, 108, 150)),
    k.fixed(),
    k.z(100),
  ]);

  setupDepthMarkers(k);

  const maxDepthMarker = k.add([
    k.rect(20, 2),
    k.pos(16, DEPTH_GAUGE_TOP),
    k.color(250, 204, 21),
    k.opacity(0),
    k.fixed(),
    k.z(101),
  ]);

  const cursor = k.add([
    k.sprite("depth-cursor"),
    k.pos(15, DEPTH_GAUGE_TOP),
    k.anchor("right"),
    k.scale(1.6),
    k.fixed(),
    k.z(103),
  ]);

  const depthBg = k.add([
    k.rect(86, 28, { radius: 4 }),
    k.pos(42, 86),
    k.color(8, 16, 28),
    k.outline(1, k.rgb(56, 189, 248)),
    k.opacity(0.88),
    k.fixed(),
    k.z(103),
  ]);

  const depthText = k.add([
    k.text("0m", { size: 18, font: "Silkscreen" }),
    k.pos(48, 91),
    k.color(255, 255, 255),
    k.fixed(),
    k.z(104),
  ]);

  const hypoxiaOverlay = createHypoxiaOverlay(k);

  // --- 2. BARRES DE SURVIE (AIR & PV) ---
  addHudPanel(k, 14, 10, 316, 74);

  k.add([
    k.text("AIR", { size: 17, font: "Silkscreen" }),
    k.pos(24, 18),
    k.color(115, 220, 255),
    k.fixed(),
    k.z(100),
  ]);

  const o2Bar = k.add([
    k.sprite("o2-bar", { frame: 16 }),
    k.pos(92, 16),
    k.scale(2.8),
    k.fixed(),
    k.z(100),
  ]);

  k.add([
    k.text("PV", { size: 17, font: "Silkscreen" }),
    k.pos(24, 52),
    k.color(255, 115, 115),
    k.fixed(),
    k.z(100),
  ]);

  const hpBar = k.add([
    k.sprite("hp-bar", { frame: 16 }),
    k.pos(92, 50),
    k.scale(2.8),
    k.fixed(),
    k.z(100),
  ]);

  // --- 3. CHRONOMÈTRE SPEEDRUN ---
  addHudPanel(k, k.width() / 2, 10, 240, 42, "top");

  const timerText = k.add([
    k.text("CHRONO 00:00", { size: 18, font: "Silkscreen" }),
    k.pos(k.width() / 2, 31),
    k.anchor("center"),
    k.color(255, 232, 110),
    k.fixed(),
    k.z(100),
  ]);

  // --- 4. AFFICHAGE OR ET INVENTAIRE (Sac vs Tonneau) ---
  addHudPanel(k, k.width() - 14, 10, 290, 74, "topright");

  const goldText = k.add([
    k.text("OR : 0", { size: 19, font: "Silkscreen" }),
    k.pos(k.width() - 286, 18),
    k.color(255, 215, 0),
    k.fixed(),
    k.z(100),
  ]);

  const inventoryText = k.add([
    k.text("SAC: 0 | TONNEAU: 0", { size: 15, font: "Silkscreen" }),
    k.pos(k.width() - 286, 52),
    k.color(226, 240, 255),
    k.fixed(),
    k.z(100),
  ]);

  // --- 5. BANNIÈRE D'INTERACTION CONTEXTUELLE ---
  const actionPromptBg = k.add([
    k.rect(580, 56, { radius: 4 }),
    k.pos(k.width() / 2, k.height() / 2 - 48),
    k.anchor("center"),
    k.color(10, 18, 30),
    k.outline(3, k.rgb(250, 204, 21)),
    k.fixed(),
    k.z(150),
    k.opacity(0),
  ]);

  const actionPromptText = k.add([
    k.text("", { size: 20, font: "Silkscreen" }),
    k.pos(k.width() / 2, k.height() / 2 - 48),
    k.anchor("center"),
    k.color(255, 255, 255),
    k.fixed(),
    k.z(151),
    k.opacity(0),
  ]);

  // Bannière de notification HUD
  const notifBannerBg = k.add([
    k.rect(680, 54, { radius: 4 }),
    k.pos(k.width() / 2, k.height() / 2 - 118),
    k.anchor("center"),
    k.color(10, 18, 30),
    k.outline(3, k.rgb(251, 191, 36)),
    k.fixed(),
    k.z(150),
    k.opacity(0),
  ]);

  const notifBannerText = k.add([
    k.text("", { size: 19, font: "Silkscreen" }),
    k.pos(k.width() / 2, k.height() / 2 - 118),
    k.anchor("center"),
    k.color(255, 255, 255),
    k.fixed(),
    k.z(151),
    k.opacity(0),
  ]);

  // --- 6. BARRE DE VIE DU BOSS FINAL ---
  const BOSS_BAR_W = 460;
  const BOSS_BAR_H = 22;

  const bossTitle = k.add([
    k.text("BOSS REQUIN - ABYSSES", { size: 19, font: "Silkscreen" }),
    k.pos(k.width() / 2, k.height() - 74),
    k.anchor("center"),
    k.color(255, 95, 95),
    k.fixed(),
    k.z(120),
    k.opacity(0),
  ]);

  const bossBarBg = k.add([
    k.rect(BOSS_BAR_W + 6, BOSS_BAR_H + 6, { radius: 2 }),
    k.pos(k.width() / 2, k.height() - 38),
    k.anchor("center"),
    k.color(10, 15, 25),
    k.outline(2, k.rgb(220, 38, 38)),
    k.fixed(),
    k.z(120),
    k.opacity(0),
  ]);

  const bossBarFill = k.add([
    k.rect(BOSS_BAR_W, BOSS_BAR_H, { radius: 0 }),
    k.pos(k.width() / 2 - BOSS_BAR_W / 2, k.height() - 38),
    k.anchor("left"),
    k.color(220, 38, 38),
    k.fixed(),
    k.z(121),
    k.opacity(0),
  ]);

  const bossHpText = k.add([
    k.text("600 / 600 PV", { size: 16, font: "Silkscreen" }),
    k.pos(k.width() / 2, k.height() - 38),
    k.anchor("center"),
    k.color(255, 255, 255),
    k.fixed(),
    k.z(122),
    k.opacity(0),
  ]);

  // --- 7. SONAR / FLÈCHE VERS LE BOSS EN ZONE 3 ---
  const bossRadar = createBossRadarHUD(k);

  // --- 8. INDICATEUR DE DASH SOUS-MARIN (Cooldown 5s) ---
  const dashPanel = addHudPanel(k, 14, k.height() - 48, 250, 34);
  const dashText = k.add([
    k.text("DASH (ESPACE) PRÊT", { size: 14, font: "Silkscreen" }),
    k.pos(24, k.height() - 38),
    k.color(103, 232, 249),
    k.fixed(),
    k.z(100),
  ]);

  let cachedDashLabel = "";
  const updateDashHUD = () => {
    const cd = stats.dashCooldownRemaining || 0;
    const dashKey = formatKeyLabel(useKeybindingsStore.getState().bindings.plongee.dash?.primary).toUpperCase();
    const nextLabel = sanitizeKaplayText(
      cd > 0.05 ? `DASH : ${cd.toFixed(1)}s` : `DASH (${dashKey}) PRÊT`,
    );
    if (nextLabel !== cachedDashLabel) {
      cachedDashLabel = nextLabel;
      dashText.text = nextLabel;
      dashText.color = cd > 0.05 ? k.rgb(148, 163, 184) : k.rgb(103, 232, 249);
      dashPanel.outline.color = cd > 0.05 ? k.rgb(71, 85, 105) : k.rgb(34, 211, 238);
    }
  };

  // Variables de cache pour éviter les recréations de textures texte inutiles
  let cachedTimerSec = -1;
  let cachedDepth = -1;
  let cachedCoins = -1;
  let cachedItems = "";
  let cachedBossHp = -1;
  let cachedBossEnraged = null;

  const updateChrono = () => {
    if (!stats.isTimerRunning || stats.bossDefeated) return;
    stats.gameTimer += k.dt();
    const currentSec = Math.floor(stats.gameTimer);
    if (currentSec !== cachedTimerSec) {
      cachedTimerSec = currentSec;
      timerText.text = `CHRONO ${formatTime(stats.gameTimer)}`;
    }
  };

  const updateDepthGauge = () => {
    if (!player?.pos) return;
    const depthRatio = Math.max(0, Math.min(player.pos.y / MAX_DEPTH, 1));
    const currentY = DEPTH_GAUGE_TOP + depthRatio * DEPTH_GAUGE_SPAN;
    cursor.pos.y = currentY;
    depthBg.pos.y = currentY - 12;
    depthText.pos.y = currentY - 7;

    if (player.pos.y > 100) {
      stats.maxDepthReached = Math.max(stats.maxDepthReached || 0, player.pos.y);
    }
    if ((stats.maxDepthReached || 0) > 100) {
      const maxRatio = Math.max(0, Math.min(stats.maxDepthReached / MAX_DEPTH, 1));
      maxDepthMarker.pos.y = DEPTH_GAUGE_TOP + maxRatio * DEPTH_GAUGE_SPAN;
      maxDepthMarker.opacity = 0.85;
    } else if (maxDepthMarker.opacity !== 0) {
      maxDepthMarker.opacity = 0;
    }

    const displayDepth = Math.max(0, Math.floor(player.pos.y / DIVISEUR_PROFONDEUR));
    if (displayDepth !== cachedDepth) {
      cachedDepth = displayDepth;
      depthText.text = `${displayDepth}m`;
    }
  };

  const updateVitalsBars = () => {
    const o2Frame = Math.round((stats.o2 / stats.maxO2) * 16);
    const hpFrame = Math.round((stats.hp / stats.maxHp) * 16);
    o2Bar.frame = Math.max(0, Math.min(16, o2Frame));
    hpBar.frame = Math.max(0, Math.min(16, hpFrame));
    hypoxiaOverlay.update(player, o2Bar);
  };

  const updateInventoryHUD = () => {
    const curCoins = stats.coins || 0;
    if (curCoins !== cachedCoins) {
      cachedCoins = curCoins;
      goldText.text = `OR : ${curCoins}`;
    }

    const curBag = (stats.inventory || []).reduce((acc, i) => acc + (i.qty || 1), 0);
    const curBarrel = (stats.barrelInventory || []).reduce((acc, i) => acc + (i.qty || 1), 0);
    const invKey = `${curBag}-${curBarrel}`;
    if (invKey !== cachedItems) {
      cachedItems = invKey;
      inventoryText.text = `SAC: ${curBag} | TONNEAU: ${curBarrel}`;
    }
  };

  const updateInteractionPrompt = () => {
    const interactKey = formatKeyLabel(
      useKeybindingsStore.getState().bindings.plongee.interact?.primary,
    ).toUpperCase();
    if (stats.currentInteraction === "barrel") {
      actionPromptBg.opacity = 0.95;
      actionPromptBg.outline.color = k.rgb(56, 189, 248);
      actionPromptText.opacity = 1;
      actionPromptText.text = sanitizeKaplayText(`(${interactKey}) Déposer au Tonneau`);
    } else if (stats.currentInteraction === "fisherman") {
      actionPromptBg.opacity = 0.95;
      actionPromptBg.outline.color = k.rgb(250, 204, 21);
      actionPromptText.opacity = 1;
      actionPromptText.text = sanitizeKaplayText(`(${interactKey}) Boutique du Pêcheur`);
    } else if (actionPromptBg.opacity !== 0) {
      actionPromptBg.opacity = 0;
      actionPromptText.opacity = 0;
    }
  };

  const updateNotificationBanner = () => {
    if (stats.notification?.timer > 0) {
      stats.notification.timer -= k.dt();
      const alpha = Math.min(1, stats.notification.timer * 1.5);
      notifBannerBg.opacity = 0.95 * alpha;
      notifBannerText.opacity = alpha;
      notifBannerText.text = sanitizeKaplayText(stats.notification.text || "");
      const col = stats.notification.color || [255, 255, 255];
      notifBannerBg.outline.color = k.rgb(col[0], col[1], col[2]);
      notifBannerText.color = k.rgb(col[0], col[1], col[2]);
    } else if (notifBannerBg.opacity !== 0) {
      notifBannerBg.opacity = 0;
      notifBannerText.opacity = 0;
    }
  };

  const setBossBarVisible = (visible) => {
    bossTitle.opacity = visible ? 1 : 0;
    bossBarBg.opacity = visible ? 0.92 : 0;
    bossBarFill.opacity = visible ? 1 : 0;
    bossHpText.opacity = visible ? 1 : 0;
  };

  const updateBossBar = () => {
    if (!stats.bossActive || stats.bossDefeated) {
      if (bossTitle.opacity !== 0) setBossBarVisible(false);
      return;
    }

    setBossBarVisible(true);

    const enraged = Boolean(stats.bossEnraged);
    if (enraged !== cachedBossEnraged) {
      cachedBossEnraged = enraged;
      const bossStyle = enraged
        ? { title: "LEVIATHAN ENRAGE - PHASE 2", titleColor: [253, 186, 116], fillColor: [249, 115, 22] }
        : { title: "BOSS REQUIN - ABYSSES", titleColor: [255, 95, 95], fillColor: [220, 38, 38] };
      bossTitle.text = bossStyle.title;
      bossTitle.color = k.rgb(...bossStyle.titleColor);
      bossBarFill.color = k.rgb(...bossStyle.fillColor);
    }

    const curBossHp = Math.max(0, Math.round(stats.bossHp));
    if (curBossHp !== cachedBossHp) {
      cachedBossHp = curBossHp;
      const hpRatio = Math.max(0, Math.min(curBossHp / (stats.bossMaxHp || 600), 1));
      bossBarFill.width = Math.max(1, BOSS_BAR_W * hpRatio);
      bossHpText.text = `${curBossHp} / ${stats.bossMaxHp} PV`;
    }
  };

  k.onUpdate(() => {
    updateChrono();
    updateDepthGauge();
    updateVitalsBars();
    updateInventoryHUD();
    updateInteractionPrompt();
    updateNotificationBanner();
    updateBossBar();
    bossRadar.update(player);
    updateDashHUD();
  });
}
