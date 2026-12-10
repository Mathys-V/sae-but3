import { stats } from "../entities/stats.js";
import { spawnFloatingText, triggerScreenShake } from "./effects.js";
import { notifyLocalEnemyHit } from "./enemySyncRegistry.js";

/**
 * Affiche une traînée lumineuse d'estoc devant le harpon pour rendre la portée lisible et nerveuse.
 *
 * @param {import("kaplay").KaplayCtx} k
 * @param {import("kaplay").Vec2} playerPos
 * @param {number} dirX - -1 (gauche) ou +1 (droite)
 */
export function spawnHarpoonSlashFX(k, playerPos, dirX) {
  if (!playerPos) return;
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
    if (tip.exists()) {
      tip.pos.x = slash.pos.x + dirX * 14;
      tip.opacity = 0.95 * (1 - t);
    }
    slash.opacity = 0.9 * (1 - t);
    if (t >= 1) {
      if (slash.exists()) k.destroy(slash);
      if (tip.exists()) k.destroy(tip);
    }
  });
}

/**
 * Attache une mini barre de vie contextuelle (30×4 px) au-dessus d'un monstre blessé.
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
      if (bg.exists()) k.destroy(bg);
      if (fill.exists()) k.destroy(fill);
      return;
    }
    const ratio = Math.max(0, Math.min(1, target.hp() / target._maxHpSnapshot));
    const yOffset = target.is("requin-marteau") || target.is("requin-tigre") ? 42 : 28;
    bg.pos.x = target.pos.x;
    bg.pos.y = target.pos.y - yOffset;
    if (fill.exists()) {
      fill.pos.x = target.pos.x - BAR_W / 2;
      fill.pos.y = target.pos.y - yOffset;
      fill.width = Math.max(1, Math.round(BAR_W * ratio));
      fill.color = ratio > 0.5 ? k.rgb(248, 113, 113) : k.rgb(239, 68, 68);
    }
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

function spawnImpactRing(k, pos, colorRgb) {
  const ring = k.add([
    k.circle(10),
    k.pos(pos.x, pos.y),
    k.anchor("center"),
    k.color(colorRgb[0], colorRgb[1], colorRgb[2]),
    k.opacity(0.65),
    k.z(62),
  ]);
  ring.onUpdate(() => {
    ring.radius += 125 * k.dt();
    ring.opacity -= 4.4 * k.dt();
    if (ring.opacity <= 0 && ring.exists()) {
      k.destroy(ring);
    }
  });
}

function applyHitFlashAndKnockback(k, target, dirX, isCrit) {
  if (!target.exists()) return;

  target.color = isCrit ? k.rgb(254, 240, 138) : k.rgb(255, 120, 120);
  k.wait(0.095, () => {
    if (target?.exists?.()) {
      target.color = k.rgb(255, 255, 255);
    }
  });

  if (target.state !== "death") {
    const pushDist = target.is("boss") ? 6 : 16;
    target.pos.x = k.clamp(target.pos.x + dirX * pushDist, -7850, 7850);
  }
}

function handleEnemyKillCombo(k, hitPos) {
  stats.huntCombo = Math.min(5, (stats.huntCombo || 0) + 1);
  spawnImpactRing(k, hitPos, [103, 232, 249]);
  if (stats.huntCombo >= 2) {
    const bonusPct = Math.min(25, (stats.huntCombo - 1) * 6 + 4);
    spawnFloatingText(
      k,
      hitPos.add(0, -24),
      `COMBO x${stats.huntCombo} (+${bonusPct}% OR)`,
      [103, 232, 249],
    );
  }
}

/**
 * Applique un retour sensoriel fluide et non-bloquant lorsqu'un ennemi est touché au harpon :
 * flash du sprite, recul directionnel, onde d'impact, secousse calibrée, barre de PV et combo.
 */
export function applyEnemyImpactFeedback(k, target, dirX, dmg, isCrit) {
  if (!target?.exists?.() || !target.pos || target.state === "death") return;

  const hitPos = k.vec2(target.pos.x, target.pos.y);

  // Snapshot du maxHp avant réduction pour la mini barre de PV
  if (!target._maxHpSnapshot && typeof target.hp === "function") {
    target._maxHpSnapshot = Math.max(1, target.hp());
  }

  target.hurt(dmg);
  notifyLocalEnemyHit(target, dmg);
  applyHitFlashAndKnockback(k, target, dirX, isCrit);

  // Texte de dégâts flottant + onde + secousse calibrée (zéro pause moteur)
  if (isCrit) {
    spawnFloatingText(k, hitPos.add(0, -10), `CRIT -${dmg}!`, [253, 224, 71]);
    spawnImpactRing(k, hitPos, [254, 240, 138]);
    triggerScreenShake(k, 4.2);
  } else {
    spawnFloatingText(k, hitPos, `-${dmg}`, [255, 224, 102]);
    triggerScreenShake(k, target.is?.("boss") ? 3 : 1.6);
  }

  const diedFromHit = !target.exists() || (typeof target.hp === "function" && target.hp() <= 0);
  if (diedFromHit) {
    handleEnemyKillCombo(k, hitPos);
  } else {
    ensureEnemyHealthBar(k, target);
  }
}
