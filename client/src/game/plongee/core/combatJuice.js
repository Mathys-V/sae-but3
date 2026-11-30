import { stats } from "../entities/stats.js";
import { spawnFloatingText, triggerScreenShake } from "./effects.js";

let hitstopTimerId = null;

/**
 * Déclenche un micro-gel d'impact (hitstop) de quelques millisecondes pour donner du poids
 * aux coups critiques et éliminations, sans jamais interférer avec la Pause utilisateur.
 *
 * @param {import("kaplay").KaplayCtx} k
 * @param {number} [durationMs=36]
 */
export function triggerHitstop(k, durationMs = 36) {
  if (!k?.debug || stats.isUserPaused) return;
  k.debug.paused = true;
  if (hitstopTimerId) clearTimeout(hitstopTimerId);
  hitstopTimerId = setTimeout(() => {
    hitstopTimerId = null;
    if (!stats.isUserPaused && k?.debug) {
      k.debug.paused = false;
    }
  }, durationMs);
}

/**
 * Affiche une traînée lumineuse d'estoc devant le harpon pour rendre la portée lisible et nerveuse.
 *
 * @param {import("kaplay").KaplayCtx} k
 * @param {import("kaplay").Vec2} playerPos
 * @param {number} dirX - -1 (gauche) ou +1 (droite)
 */
export function spawnHarpoonSlashFX(k, playerPos, dirX) {
  const slashCenter = k.vec2(playerPos.x + dirX * 34, playerPos.y);
  const slash = k.add([
    k.rect(34, 6),
    k.pos(slashCenter),
    k.anchor("center"),
    k.color(186, 230, 253),
    k.opacity(0.9),
    k.z(60),
  ]);
  const tip = k.add([
    k.rect(12, 12),
    k.pos(playerPos.x + dirX * 48, playerPos.y),
    k.anchor("center"),
    k.rotate(45),
    k.color(240, 249, 255),
    k.opacity(0.95),
    k.z(61),
  ]);

  let age = 0;
  slash.onUpdate(() => {
    age += k.dt();
    const t = Math.min(1, age / 0.12);
    slash.pos.x += dirX * 65 * k.dt();
    tip.pos.x = slash.pos.x + dirX * 14;
    slash.opacity = 0.9 * (1 - t);
    tip.opacity = 0.95 * (1 - t);
    if (t >= 1) {
      k.destroy(slash);
      k.destroy(tip);
    }
  });
}

/**
 * Attache une mini barre de vie contextuelle (28×4 px) au-dessus d'un monstre blessé.
 * Le Boss possède déjà sa grande barre dédiée dans le HUD.
 */
export function ensureEnemyHealthBar(k, target) {
  if (!target?.exists?.() || target.is("boss") || target._hpBarAttached) return;
  if (typeof target.hp !== "function") return;

  target._hpBarAttached = true;
  if (!target._maxHpSnapshot) {
    target._maxHpSnapshot = Math.max(1, target.hp());
  }

  const BAR_W = 30;
  const BAR_H = 4;

  const bg = k.add([
    k.rect(BAR_W + 2, BAR_H + 2),
    k.pos(target.pos.x, target.pos.y - 28),
    k.anchor("center"),
    k.color(8, 15, 26),
    k.opacity(0.9),
    k.z(64),
  ]);

  const fill = k.add([
    k.rect(BAR_W, BAR_H),
    k.pos(target.pos.x - BAR_W / 2, target.pos.y - 28),
    k.anchor("left"),
    k.color(239, 68, 68),
    k.opacity(0.95),
    k.z(65),
  ]);

  bg.onUpdate(() => {
    if (!target.exists() || target.state === "death" || target.hp() <= 0) {
      k.destroy(bg);
      k.destroy(fill);
      return;
    }
    const ratio = Math.max(0, Math.min(1, target.hp() / target._maxHpSnapshot));
    const yOffset = target.is("requin-marteau") || target.is("requin-tigre") ? 42 : 28;
    bg.pos.x = target.pos.x;
    bg.pos.y = target.pos.y - yOffset;
    fill.pos.x = target.pos.x - BAR_W / 2;
    fill.pos.y = target.pos.y - yOffset;
    fill.width = Math.max(1, Math.round(BAR_W * ratio));
    fill.color = ratio > 0.5 ? k.rgb(248, 113, 113) : k.rgb(239, 68, 68);
  });
}

/**
 * Calcule les dégâts avec 15 % de chance de coup critique (×1.5).
 * @param {number} baseDamage
 * @returns {{ dmg: number, isCrit: boolean }}
 */
export function rollHarpoonDamage(baseDamage) {
  const isCrit = Math.random() < 0.15;
  return {
    dmg: isCrit ? Math.round(baseDamage * 1.5) : baseDamage,
    isCrit,
  };
}

/**
 * Applique un retour sensoriel riche lorsqu'un ennemi est touché au harpon :
 * flash du sprite, recul directionnel, particules, barre de PV, combo et hitstop.
 */
export function applyEnemyImpactFeedback(k, target, dirX, dmg, isCrit) {
  if (!target?.exists?.()) return;

  // Snapshot du maxHp avant réduction pour la mini barre de PV
  if (!target._maxHpSnapshot && typeof target.hp === "function") {
    target._maxHpSnapshot = Math.max(1, target.hp());
  }

  target.hurt(dmg);

  // Flash rouge/clair sur le sprite du monstre
  target.color = isCrit ? k.rgb(254, 240, 138) : k.rgb(255, 120, 120);
  k.wait(0.095, () => {
    if (target?.exists?.()) {
      target.color = k.rgb(255, 255, 255);
    }
  });

  // Recul directionnel calibré selon le gabarit
  if (target.pos && target.state !== "death") {
    const pushDist = target.is("boss") ? 6 : 16;
    target.pos.x += dirX * pushDist;
  }

  // Texte de dégâts flottant
  if (isCrit) {
    spawnFloatingText(k, target.pos.add(0, -10), `CRIT -${dmg}!`, [253, 224, 71]);
    triggerScreenShake(k, 4.5);
    triggerHitstop(k, 38);
  } else {
    spawnFloatingText(k, target.pos, `-${dmg}`, [255, 224, 102]);
    if (target.is("boss")) {
      triggerScreenShake(k, 3);
    } else {
      triggerScreenShake(k, 1.8);
    }
  }

  // Onde d'impact circulaire rapide sur coup critique
  if (isCrit) {
    const ring = k.add([
      k.circle(10),
      k.pos(target.pos),
      k.anchor("center"),
      k.color(254, 240, 138),
      k.opacity(0.65),
      k.z(62),
    ]);
    ring.onUpdate(() => {
      ring.radius += 120 * k.dt();
      ring.opacity -= 4.2 * k.dt();
      if (ring.opacity <= 0) k.destroy(ring);
    });
  }

  const diedFromHit = typeof target.hp === "function" && target.hp() <= 0;
  if (diedFromHit) {
    stats.huntCombo = Math.min(5, (stats.huntCombo || 0) + 1);
    triggerHitstop(k, 42);
    if (stats.huntCombo >= 2) {
      const bonusPct = Math.min(25, (stats.huntCombo - 1) * 6 + 4);
      spawnFloatingText(
        k,
        target.pos.add(0, -24),
        `COMBO x${stats.huntCombo} (+${bonusPct}% OR)`,
        [103, 232, 249],
      );
    }
  } else {
    ensureEnemyHealthBar(k, target);
  }
}
