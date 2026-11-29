import { stats } from "../entities/stats.js";
import { playDiveSfx, sanitizeKaplayText } from "./audio.js";

const ZONE_META = [
  {
    id: 1,
    minY: 120,
    maxY: 3000,
    title: "ZONE 1 — RÉCIFS ENSOLEILLÉS",
    subtitle: "Faune paisible • Coraux & épaves peu profondes",
    color: [56, 189, 248],
  },
  {
    id: 2,
    minY: 3000,
    maxY: 7000,
    title: "ZONE 2 — CAVERNES ENGLOUTIES",
    subtitle: "Sirènes, geysers brûlants & poches d'air naturelles",
    color: [129, 140, 248],
  },
  {
    id: 3,
    minY: 7000,
    maxY: 13000,
    title: "ZONE 3 — ABYSSES DU LÉVIATHAN",
    subtitle: "Danger extrême • Suivez le sonar pour trouver le Boss",
    color: [248, 113, 113],
  },
];

/**
 * Affiche un chiffre ou texte flottant (dégâts, soin d'air, or bonus) qui monte et disparaît.
 * @param {import("kaplay").KaplayCtx} k - Contexte Kaplay.
 * @param {import("kaplay").Vec2} pos - Position mondiale.
 * @param {string} label - Texte à afficher (ex: "-15", "+12s AIR").
 * @param {number[]} [rgb=[255, 220, 80]] - Couleur RGB.
 */
export function spawnFloatingText(k, pos, label, rgb = [255, 220, 80]) {
  if (!pos) return;
  const txt = k.add([
    k.text(sanitizeKaplayText(label), { size: 17, font: "Silkscreen" }),
    k.pos(pos.x + k.rand(-10, 10), pos.y - 16),
    k.anchor("center"),
    k.color(rgb[0], rgb[1], rgb[2]),
    k.opacity(1),
    k.z(90),
  ]);

  let elapsed = 0;
  txt.onUpdate(() => {
    const dt = k.dt();
    elapsed += dt;
    txt.pos.y -= 48 * dt;
    txt.opacity = Math.max(0, 1 - elapsed / 0.9);
    if (elapsed >= 0.9) k.destroy(txt);
  });
}

/**
 * Déclenche une légère secousse de caméra si disponible dans Kaplay.
 * @param {import("kaplay").KaplayCtx} k - Contexte Kaplay.
 * @param {number} [intensity=4] - Intensité de la secousse.
 */
export function triggerScreenShake(k, intensity = 4) {
  try {
    if (typeof k.shake === "function") {
      k.shake(intensity);
    }
  } catch {
    /* ignore */
  }
}

/**
 * Construit le voile de lampe frontale (halo lumineux en Zone 3) composé de 4 bandes périphériques.
 */
function createAbyssHeadlampOverlay(k) {
  const w = k.width();
  const h = k.height();
  const holeW = 460;
  const holeH = 380;
  const sideW = Math.max(0, (w - holeW) / 2);
  const sideH = Math.max(0, (h - holeH) / 2);

  const bands = [
    k.add([k.rect(w, sideH), k.pos(0, 0), k.color(2, 6, 18), k.opacity(0), k.fixed(), k.z(84)]),
    k.add([k.rect(w, sideH), k.pos(0, h - sideH), k.color(2, 6, 18), k.opacity(0), k.fixed(), k.z(84)]),
    k.add([k.rect(sideW, holeH), k.pos(0, sideH), k.color(2, 6, 18), k.opacity(0), k.fixed(), k.z(84)]),
    k.add([k.rect(sideW, holeH), k.pos(w - sideW, sideH), k.color(2, 6, 18), k.opacity(0), k.fixed(), k.z(84)]),
  ];

  // Halo doux cyan autour du plongeur en Zone 3
  const glow = k.add([
    k.circle(230),
    k.pos(w / 2, h / 2),
    k.anchor("center"),
    k.color(56, 189, 248),
    k.opacity(0),
    k.fixed(),
    k.z(83),
  ]);

  return {
    update(playerY) {
      const ratio = k.clamp((playerY - 6800) / 1400, 0, 1);
      const darkAlpha = ratio * 0.52;
      for (const b of bands) {
        b.opacity = darkAlpha;
      }
      glow.opacity = ratio * 0.09;
    },
  };
}

/**
 * Construit la vignette d'alerte Air critique (< 25 %) sur les bords de l'écran.
 */
function createLowAirAlertOverlay(k) {
  const w = k.width();
  const h = k.height();
  const border = 14;
  const edges = [
    k.add([k.rect(w, border), k.pos(0, 0), k.color(239, 68, 68), k.opacity(0), k.fixed(), k.z(140)]),
    k.add([k.rect(w, border), k.pos(0, h - border), k.color(239, 68, 68), k.opacity(0), k.fixed(), k.z(140)]),
    k.add([k.rect(border, h), k.pos(0, 0), k.color(239, 68, 68), k.opacity(0), k.fixed(), k.z(140)]),
    k.add([k.rect(border, h), k.pos(w - border, 0), k.color(239, 68, 68), k.opacity(0), k.fixed(), k.z(140)]),
  ];

  const warningTxt = k.add([
    k.text("AIR CRITIQUE ! REMONTEZ !", { size: 17, font: "Silkscreen" }),
    k.pos(w / 2, 74),
    k.anchor("center"),
    k.color(252, 165, 165),
    k.opacity(0),
    k.fixed(),
    k.z(141),
  ]);

  let beepCooldown = 0;

  return {
    update(playerY) {
      const airRatio = stats.maxO2 > 0 ? stats.o2 / stats.maxO2 : 1;
      const isCritical = playerY > 20 && airRatio < 0.25 && stats.hp > 0;
      if (!isCritical) {
        beepCooldown = 0;
        if (warningTxt.opacity !== 0) {
          for (const e of edges) e.opacity = 0;
          warningTxt.opacity = 0;
        }
        return;
      }
      const pulse = 0.45 + 0.45 * Math.sin(k.time() * 9);
      for (const e of edges) e.opacity = 0.65 * pulse;
      warningTxt.opacity = pulse;

      beepCooldown -= k.dt();
      if (beepCooldown <= 0) {
        beepCooldown = 1.8;
        playDiveSfx(k, "sfx-air-low", 0.35);
      }
    },
  };
}

/**
 * Initialise les effets d'atmosphère : bannières cinématiques de transition de zone,
 * lampe frontale abyssale en Zone 3 et alerte visuelle Air critique.
 *
 * @param {import("kaplay").KaplayCtx} k - Contexte Kaplay.
 * @param {import("kaplay").GameObj} player - Entité joueur.
 */
export function setupAtmosphereFX(k, player) {
  const bannerBg = k.add([
    k.rect(580, 74, { radius: 4 }),
    k.pos(k.width() / 2, 112),
    k.anchor("center"),
    k.color(8, 16, 30),
    k.outline(3, k.rgb(56, 189, 248)),
    k.fixed(),
    k.z(145),
    k.opacity(0),
  ]);

  const bannerTitle = k.add([
    k.text("", { size: 20, font: "Silkscreen" }),
    k.pos(k.width() / 2, 99),
    k.anchor("center"),
    k.color(56, 189, 248),
    k.fixed(),
    k.z(146),
    k.opacity(0),
  ]);

  const bannerSub = k.add([
    k.text("", { size: 13, font: "Silkscreen" }),
    k.pos(k.width() / 2, 127),
    k.anchor("center"),
    k.color(226, 232, 240),
    k.fixed(),
    k.z(146),
    k.opacity(0),
  ]);

  const headlamp = createAbyssHeadlampOverlay(k);
  const lowAirAlert = createLowAirAlertOverlay(k);

  let currentZoneId = 0;
  let bannerTimer = 0;

  k.onUpdate(() => {
    if (!player?.pos) return;
    const py = player.pos.y;

    // Détection changement de zone
    const detected = ZONE_META.find((z) => py >= z.minY && py < z.maxY);
    if (detected && detected.id !== currentZoneId) {
      currentZoneId = detected.id;
      bannerTitle.text = detected.title;
      bannerSub.text = detected.subtitle;
      bannerBg.outline.color = k.rgb(...detected.color);
      bannerTitle.color = k.rgb(...detected.color);
      bannerTimer = 3.2;
      playDiveSfx(k, "sfx-zone-change", 0.55);
    } else if (py <= 10) {
      currentZoneId = 0;
    }

    if (bannerTimer > 0) {
      bannerTimer -= k.dt();
      const alpha = Math.min(1, bannerTimer * 1.4);
      bannerBg.opacity = 0.88 * alpha;
      bannerTitle.opacity = alpha;
      bannerSub.opacity = alpha;
    } else if (bannerBg.opacity !== 0) {
      bannerBg.opacity = 0;
      bannerTitle.opacity = 0;
      bannerSub.opacity = 0;
    }

    headlamp.update(py);
    lowAirAlert.update(py);
  });
}
