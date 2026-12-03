export function sanitizeKaplayText(text) {
  if (typeof text === "string") return text.replaceAll("[", String.raw`\[`);
  if (typeof text === "number") return String(text);
  return "";
}

export function spawnFloatingText(k, pos, label, rgb = [253, 224, 71], size = 18) {
  const entity = k.add([
    k.text(sanitizeKaplayText(label), { font: "Silkscreen", size }),
    k.pos(pos.x, pos.y),
    k.anchor("center"),
    k.color(rgb[0], rgb[1], rgb[2]),
    k.opacity(1),
    k.z(90),
  ]);
  entity.onUpdate(() => {
    entity.pos.y -= 44 * k.dt();
    entity.opacity -= 1.3 * k.dt();
    if (entity.opacity <= 0 && entity.exists()) {
      k.destroy(entity);
    }
  });
  return entity;
}

export function spawnImpactRing(k, pos, rgb = [250, 204, 21]) {
  const ring = k.add([
    k.circle(10),
    k.pos(pos.x, pos.y),
    k.anchor("center"),
    k.color(rgb[0], rgb[1], rgb[2]),
    k.opacity(0.65),
    k.z(80),
  ]);
  ring.onUpdate(() => {
    ring.radius += 140 * k.dt();
    ring.opacity -= 3.8 * k.dt();
    if (ring.opacity <= 0 && ring.exists()) {
      k.destroy(ring);
    }
  });
  return ring;
}

export function spawnConfettiBurst(k, pos, count = 36) {
  const palette = [
    [253, 224, 71],
    [52, 211, 153],
    [103, 232, 249],
    [251, 113, 133],
    [255, 255, 255],
  ];
  for (let i = 0; i < count; i += 1) {
    const col = palette[i % palette.length];
    const angle = k.rand(0, Math.PI * 2);
    const speed = k.rand(120, 380);
    let vx = Math.cos(angle) * speed;
    let vy = Math.sin(angle) * speed - 180;
    const piece = k.add([
      k.rect(k.rand(6, 11), k.rand(6, 11)),
      k.pos(pos.x, pos.y),
      k.anchor("center"),
      k.color(col[0], col[1], col[2]),
      k.opacity(1),
      k.z(95),
    ]);
    piece.onUpdate(() => {
      const dt = k.dt();
      vy += 520 * dt;
      piece.pos.x += vx * dt;
      piece.pos.y += vy * dt;
      vx *= 0.99;
      piece.opacity -= 0.42 * dt;
      if (piece.opacity <= 0 && piece.exists()) {
        k.destroy(piece);
      }
    });
  }
}

export function triggerArenaShake(k, intensity = 6) {
  try {
    k.shake(intensity);
  } catch {
    /* ignore shake errors */
  }
}
