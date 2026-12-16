import { sanitizeKaplayText } from "../core/audio.js";

/**
 * Palette de couleurs distinctives attribuées aux joueurs distants
 * pour les différencier visuellement du joueur local sur l'écran.
 */
export const REMOTE_PLAYER_PALETTES = [
  { name: "Cyan", color: [255, 255, 255], badge: [56, 189, 248], hex: "#38bdf8" },
  { name: "Ambre", color: [255, 195, 60], badge: [251, 191, 36], hex: "#fbbf24" },
  { name: "Emeraude", color: [100, 255, 130], badge: [74, 222, 128], hex: "#4ade80" },
  { name: "Corail", color: [255, 115, 195], badge: [244, 114, 182], hex: "#f472b6" },
];

export function resolvePlayerPaletteIndex(playerId, allPlayers = []) {
  const pid = String(playerId ?? "");
  const sortedIds = Array.from(
    new Set(
      (allPlayers || [])
        .map((p) => String(p?.user_id ?? p?.id ?? ""))
        .filter(Boolean),
    ),
  ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  const foundIdx = sortedIds.indexOf(pid);
  if (foundIdx >= 0) {
    return foundIdx % REMOTE_PLAYER_PALETTES.length;
  }
  const numeric = Number.parseInt(pid, 10);
  if (Number.isFinite(numeric)) {
    return Math.abs(numeric) % REMOTE_PLAYER_PALETTES.length;
  }
  return 0;
}

export function attachDiverNameTag(k, targetEntity, pseudo, palette) {
  const label = sanitizeKaplayText(pseudo || "Plongeur") || "Plongeur";
  const badgeRgb = palette?.badge || palette?.color || [56, 189, 248];
  const boxW = Math.max(96, label.length * 12 + 34);
  let active = true;

  const drawEvt = k.onDraw?.(() => {
    if (!active || !targetEntity?.exists?.() || !targetEntity.pos) return;
    if (typeof k.toScreen !== "function") return;

    const scaleY = Math.abs(targetEntity.scale?.y ?? 2);
    const headTopWorld = ((targetEntity.height || 48) * scaleY) / 2;
    const sp = k.toScreen(k.vec2(targetEntity.pos.x, targetEntity.pos.y - headTopWorld));
    if (
      !sp ||
      sp.x < -80 ||
      sp.x > k.width() + 80 ||
      sp.y < -40 ||
      sp.y > k.height() + 40
    ) {
      return;
    }

    const badgeX = Math.round(sp.x);
    const badgeY = Math.round(sp.y - 26);
    const badgeColor = k.rgb(badgeRgb[0], badgeRgb[1], badgeRgb[2]);

    k.drawRect({
      width: boxW,
      height: 28,
      pos: k.vec2(badgeX, badgeY),
      anchor: "center",
      color: k.rgb(6, 12, 24),
      opacity: 0.94,
      outline: { color: badgeColor, width: 2.5 },
      fixed: true,
    });
    k.drawRect({
      width: 10,
      height: 10,
      pos: k.vec2(badgeX - boxW / 2 + 13, badgeY),
      anchor: "center",
      color: badgeColor,
      fixed: true,
    });
    k.drawText({
      text: label,
      size: 16,
      font: "Silkscreen",
      pos: k.vec2(badgeX + 8, badgeY),
      anchor: "center",
      color: k.rgb(255, 255, 255),
      fixed: true,
    });
  });

  const destroyTag = () => {
    active = false;
    drawEvt?.cancel?.();
  };
  targetEntity.onDestroy?.(destroyTag);
  return destroyTag;
}

/**
 * Crée et configure l'entité visuelle d'un joueur distant (coéquipier) dans Kaplay.
 * Cette entité n'écoute aucune commande clavier : ses déplacements et animations
 * sont pilotés par les paquets réseau reçus via WebSockets.
 *
 * @param {import("kaplay").KaplayCtx} k - Instance du contexte Kaplay.
 * @param {string|number} id - Identifiant unique du joueur distant.
 * @param {string} pseudo - Nom d'utilisateur affiché au-dessus du plongeur.
 * @param {number} startX - Position X initiale.
 * @param {number} startY - Position Y initiale.
 * @param {number} [paletteIndex=0] - Index de la couleur d'identification du joueur.
 * @returns {import("kaplay").GameObj} Entité du joueur distant initialisée.
 */
export function spawnRemotePlayer(k, id, pseudo, startX, startY, paletteIndex = 0) {
  const WATER_LEVEL = 0;
  const palette = REMOTE_PLAYER_PALETTES[paletteIndex % REMOTE_PLAYER_PALETTES.length];
  const initialUnderwater = startY > WATER_LEVEL;
  const initialSprite = initialUnderwater ? "diver-idle" : "diver-idle-boat";

  const remotePlayer = k.add([
    k.sprite(initialSprite),
    k.pos(startX, startY),
    k.scale(2),
    k.anchor("center"),
    k.color(palette.color[0], palette.color[1], palette.color[2]),
    k.z(8), // Derrière le rebord de la barque (z=10) et le joueur local (z=9)
    "remote-player",
    `remote-${id}`,
    {
      playerId: id,
      pseudo: pseudo || `Plongeur-${id}`,
      palette,
      targetPos: k.vec2(startX, startY),
      currentAnim: initialUnderwater ? "idle" : "idle-boat",
      isUnderwater: initialUnderwater,
      hp: 100,
      maxHp: 100,
      o2: 60,
      maxO2: 60,
    },
  ]);

  if (initialUnderwater) {
    remotePlayer.play("idle");
  }

  // --- ÉTIQUETTE DU PSEUDO LISIBLE AU-DESSUS DU PLONGEUR ---
  const destroyNameTag = attachDiverNameTag(k, remotePlayer, remotePlayer.pseudo, palette);

  // Synchronisation continue de la position et interpolation fluide (Dead Reckoning doux)
  remotePlayer.onUpdate(() => {
    if (!remotePlayer.exists()) return;
    remotePlayer.pos = remotePlayer.pos.lerp(remotePlayer.targetPos, 0.35);
  });

  /**
   * Met à jour l'état, la position cible et l'animation du joueur distant depuis le réseau.
   *
   * @param {object} payload - Données reçues du serveur.
   * @param {number} payload.x - Nouvelle position X.
   * @param {number} payload.y - Nouvelle position Y.
   * @param {boolean} payload.flipX - Orientation horizontale.
   * @param {string} payload.anim - Animation à jouer ("idle" | "swim" | "walk" | "attack").
   * @param {number} [payload.hp] - Points de vie actuels.
   * @param {number} [payload.o2] - Niveau d'oxygène actuel.
   */
  remotePlayer.syncState = (payload) => {
    if (!remotePlayer.exists() || !payload) return;

    if (Number.isFinite(payload.x) && Number.isFinite(payload.y)) {
      remotePlayer.targetPos = k.vec2(payload.x, payload.y);
    }

    remotePlayer.flipX = Boolean(payload.flipX);

    const isUnderwater = remotePlayer.targetPos.y > WATER_LEVEL;
    const wasUnderwater = remotePlayer.isUnderwater;
    remotePlayer.isUnderwater = isUnderwater;

    if (remotePlayer.attackAnimUntil && k.time() < remotePlayer.attackAnimUntil) {
      if (payload.hp !== undefined) remotePlayer.hp = payload.hp;
      if (payload.o2 !== undefined) remotePlayer.o2 = payload.o2;
      return;
    }

    const targetAnim = payload.anim || (isUnderwater ? "idle" : "idle-boat");

    if (remotePlayer.currentAnim !== targetAnim || wasUnderwater !== isUnderwater) {
      remotePlayer.currentAnim = targetAnim;
      const spriteCfg = determineSpriteConfig(targetAnim, isUnderwater);
      remotePlayer.use(k.sprite(spriteCfg.sprite));
      if (spriteCfg.anim) {
        remotePlayer.play(spriteCfg.anim);
      }
    }

    if (payload.hp !== undefined) remotePlayer.hp = payload.hp;
    if (payload.o2 !== undefined) remotePlayer.o2 = payload.o2;
  };

  /**
   * Déclenche l'animation d'attaque au harpon du joueur distant.
   *
   * @param {number} dir - Direction du coup (-1 pour gauche, 1 pour droite).
   */
  remotePlayer.playAttack = (dir) => {
    if (!remotePlayer.exists()) return;
    const isUnderwater = remotePlayer.pos.y > WATER_LEVEL;
    const attackSprite = isUnderwater ? "diver-attack-underwater" : "diver-attack";
    remotePlayer.attackAnimUntil = k.time() + 0.34;
    remotePlayer.currentAnim = "attack";
    remotePlayer.use(k.sprite(attackSprite));
    remotePlayer.play("attack");
    remotePlayer.flipX = dir < 0;

    // Visualisation brève de la portée du harpon
    const hitCenter = k.vec2(remotePlayer.pos.x + dir * 35, remotePlayer.pos.y);
    const harpoonFx = k.add([
      k.rect(32, 10),
      k.pos(hitCenter),
      k.anchor("center"),
      k.color(palette.color[0], palette.color[1], palette.color[2]),
      k.opacity(0.65),
      k.z(44),
    ]);
    k.wait(0.12, () => {
      if (harpoonFx.exists()) k.destroy(harpoonFx);
    });

    k.wait(0.35, () => {
      if (remotePlayer.exists()) {
        const resetSprite = isUnderwater ? "diver-idle" : "diver-idle-boat";
        remotePlayer.use(k.sprite(resetSprite));
        if (isUnderwater) remotePlayer.play("idle");
        remotePlayer.currentAnim = isUnderwater ? "idle" : "idle-boat";
      }
    });
  };

  /**
   * Déclenche l'animation visuelle de dégâts reçus (flash rouge).
   */
  remotePlayer.playHurt = () => {
    if (!remotePlayer.exists()) return;
    remotePlayer.color = k.rgb(255, 60, 60);
    k.wait(0.18, () => {
      if (remotePlayer.exists()) {
        remotePlayer.color = k.rgb(
          palette.color[0],
          palette.color[1],
          palette.color[2],
        );
      }
    });
  };

  /**
   * Supprime proprement le joueur distant et ses éléments d'interface associés.
   */
  remotePlayer.cleanup = () => {
    destroyNameTag();
    if (remotePlayer.exists()) k.destroy(remotePlayer);
  };

  return remotePlayer;
}

/**
 * Associe une animation logique au nom de sprite Kaplay correspondant selon l'environnement.
 *
 * @param {string} anim - Identifiant de l'animation.
 * @param {boolean} isUnderwater - Indique si l'entité est sous la surface de l'eau.
 * @returns {string} Nom du sprite Kaplay chargé en mémoire.
 */
function determineSpriteConfig(anim, isUnderwater) {
  if (anim === "swim" || (anim === "walk" && isUnderwater)) {
    return { sprite: "diver-swim", anim: "swim" };
  }
  if (anim === "walk") {
    return { sprite: "diver-walk", anim: "walk" };
  }
  if (anim === "attack") {
    return {
      sprite: isUnderwater ? "diver-attack-underwater" : "diver-attack",
      anim: "attack",
    };
  }
  return isUnderwater
    ? { sprite: "diver-idle", anim: "idle" }
    : { sprite: "diver-idle-boat", anim: null };
}
