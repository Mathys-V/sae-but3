import kaplay from "kaplay";
import { setupPlayer } from "../entities/player.js";
import { setupOceanBoundaries } from "../world/map.js";
import { setupUI } from "./ui.js";
import { setupAtmosphereFX } from "./effects.js";
import { setupSolids } from "../obstacles/solids.js";
import { setupInteractiveObstacles } from "../obstacles/interactiveObstacles.js";
import { populateOcean } from "../world/levelManager.js";
import { stats } from "../entities/stats.js";
import { setupMultiplayer } from "./multiplayer.js";
import {
  saveProgression,
  loadProgression,
  saveActiveRun,
  loadActiveRun,
  clearActiveRun,
} from "./statsStorage.js";
import { createDiveMusicController, playDiveSfx } from "./audio.js";

/**
 * Initialise l'instance du moteur Kaplay, charge l'ensemble des spritesheets, sons et polices,
 * puis instancie la scène principale de plongée ("dive") avec la physique, la caméra et les écouteurs.
 *
 * @param {HTMLCanvasElement} canvasElement - Élément canvas HTML cible pour le rendu Kaplay.
 * @param {object} [multiplayerOptions={}] - Configuration multijoueur (socket, session, joueurs, simulation).
 * @returns {() => void} Fonction de destruction et de nettoyage complet du moteur de jeu.
 */
export function initDivingGame(canvasElement, multiplayerOptions = {}) {
  // Purge préventive du cache d'atlas de police WebGL pour éviter l'affichage de rectangles noirs
  if (
    typeof window !== "undefined" &&
    typeof window.__kaplayClearFontCache === "function"
  ) {
    try {
      window.__kaplayClearFontCache();
    } catch {
      /* ignore */
    }
  }

  let multiController = null;
  const k = kaplay({
    canvas: canvasElement,
    width: 1024,
    height: 768,
    background: [25, 116, 186],
    global: false,
    debug: false,
    font: "Silkscreen",
  });

  k.setGravity(1400);

  // ==========================================
  // 1. CHARGEMENT CONFIGURÉ DES ASSETS (Anti-Duplication SonarQube)
  // ==========================================

  // Police pixel art embarquée localement (fonctionne même hors-ligne, zéro crash "Font not found")
  k.loadFont("Silkscreen", "/assets/plongee/fonts/Silkscreen-Regular.ttf");

  // Environnements (3 zones distinctes + transitions fluides + assets legacy de secours)
  k.loadSprite("bg-surface", "/assets/plongee/env/backgrounds/surface_ocean_jour.png");
  k.loadSprite("surface-waterline", "/assets/plongee/env/transitions/surface_waterline.png");
  k.loadSprite("zone1-parallax-far", "/assets/plongee/env/backgrounds/zone1_parallax_far.png");
  k.loadSprite("zone1-parallax-mid", "/assets/plongee/env/backgrounds/zone1_parallax_mid.png");
  k.loadSprite("bg-zone1-far-soft", "/assets/plongee/env/backgrounds/zone1_far_soft.png");
  k.loadSprite("bg-zone1-sand", "/assets/plongee/env/backgrounds/zone1_sand.png");
  k.loadSprite("bg-zone1-reef", "/assets/plongee/env/backgrounds/zone1_reef.png");
  k.loadSprite("bg-zone2", "/assets/plongee/env/backgrounds/background_profondeur2.png");
  k.loadSprite("midground-zone2", "/assets/plongee/env/backgrounds/midground_profondeur2.png");
  k.loadSprite("bg-zone3-cave-seamless", "/assets/plongee/env/backgrounds/zone3_cave_seamless.png");
  k.loadSprite("zone1-water-grad", "/assets/plongee/env/transitions/zone1_water_gradient.png");
  k.loadSprite("zone1-sunrays", "/assets/plongee/env/transitions/zone1_sunrays.png");
  k.loadSprite("zone3-abyss-grad", "/assets/plongee/env/transitions/zone3_abyss_gradient.png");
  k.loadSprite("trans-z1-z2", "/assets/plongee/env/transitions/trans_z1_z2.png");
  k.loadSprite("trans-z2-z3", "/assets/plongee/env/transitions/trans_z2_z3.png");
  k.loadSprite("seabed-subsoil", "/assets/plongee/env/transitions/seabed_subsoil.png");
  k.loadSprite("abyss-light-mask", "/assets/plongee/ui/abyss_light_mask.png");

  // Musiques adaptatives & Effets sonores (100 % libres de droit CC0)
  const SOUND_EFFECTS = [
    ["bgm-zone1", "/assets/plongee/sounds/bgm_zone1_reef.ogg"],
    ["bgm-dive", "/assets/plongee/sounds/watery_cave_loop.ogg"],
    ["bgm-zone3", "/assets/plongee/sounds/bgm_zone3_abyss.ogg"],
    ["bgm-boss", "/assets/plongee/sounds/bgm_boss.ogg"],
    ["sfx-attack", "/assets/plongee/sounds/sfx_attack.wav"],
    ["sfx-hit", "/assets/plongee/sounds/sfx_hit.wav"],
    ["sfx-hurt", "/assets/plongee/sounds/sfx_hurt.wav"],
    ["sfx-death", "/assets/plongee/sounds/sfx_death.wav"],
    ["sfx-loot", "/assets/plongee/sounds/sfx_loot.wav"],
    ["sfx-deposit", "/assets/plongee/sounds/sfx_deposit.wav"],
    ["sfx-gold", "/assets/plongee/sounds/sfx_gold.wav"],
    ["sfx-dash", "/assets/plongee/sounds/sfx_dash.wav"],
    ["sfx-chest", "/assets/plongee/sounds/sfx_chest.wav"],
    ["sfx-zone-change", "/assets/plongee/sounds/sfx_zone_change.wav"],
    ["sfx-air-bubble", "/assets/plongee/sounds/sfx_air_bubble.wav"],
    ["sfx-air-low", "/assets/plongee/sounds/sfx_air_low.wav"],
    ["sfx-crate-hit", "/assets/plongee/sounds/sfx_crate_hit.wav"],
    ["sfx-victory", "/assets/plongee/sounds/sfx_victory.wav"],
    ["sfx-bestiary", "/assets/plongee/sounds/sfx_bestiary.wav"],
    ["sfx-ui-click", "/assets/plongee/sounds/sfx_ui_click.wav"],
  ];
  for (const [name, path] of SOUND_EFFECTS) {
    k.loadSound(name, path);
  }

  // Items & Décors statiques
  const STATIC_SPRITES = [
    ["boat", "/assets/plongee/items/Boat.png"],
    ["barrel-empty", "/assets/plongee/items/Fishbarrel3.png"],
    ["barrel-full", "/assets/plongee/items/Fishbarrel4.png"],
    ["diver-idle-boat", "/assets/plongee/player/player-idle-boat.png"],
    ["mine", "/assets/plongee/enemies/monsters/mine.png"],
    ["mine-big", "/assets/plongee/enemies/monsters/mine-big.png"],
    ["bouee", "/assets/plongee/items/bouee_de_mer.png"],
    ["chain-heavy", "/assets/plongee/items/chain_heavy.png"],
    ["rock-fond1", "/assets/plongee/items/rocher-fond1.png"],
    ["rock-fond2", "/assets/plongee/items/rocher-fond2.png"],
    ["rock-fond3", "/assets/plongee/items/rocher-fond3.png"],
    ["obs-debris-planks", "/assets/plongee/obstacles/debris_planks.png"],
    ["obs-debris-pillar", "/assets/plongee/obstacles/debris_pillar.png"],
    ["obs-debris-anchor", "/assets/plongee/obstacles/debris_anchor.png"],
    ["obs-debris-wheel", "/assets/plongee/obstacles/debris_wheel.png"],
    ["obs-crate-wood", "/assets/plongee/obstacles/crate_wood.png"],
    ["obs-amphora", "/assets/plongee/obstacles/amphora.png"],
    ["obs-treasure-chest", "/assets/plongee/obstacles/treasure_chest.png"],
    ["obs-air-vent", "/assets/plongee/obstacles/air_vent.png"],
    ["obs-hazard-urchin", "/assets/plongee/obstacles/hazard_urchin.png"],
    ["obs-hazard-coral", "/assets/plongee/obstacles/hazard_coral.png"],
    ["obs-hazard-crystal", "/assets/plongee/obstacles/hazard_crystal.png"],
    ["obs-hazard-spikes", "/assets/plongee/obstacles/hazard_spikes.png"],
    ["depth-cursor", "/assets/plongee/ui/UI_Flat_IconArrow01a.png"],
    ["sirene-mage-projectile", "/assets/plongee/enemies/monsters/sirene-baton-magique/Projectile.png"],
  ];
  for (const [name, path] of STATIC_SPRITES) {
    k.loadSprite(name, path);
  }

  // Sprites des butins pixel art 16x16
  const LOOT_ITEMS = [
    "anguille-meat", "jelly-filament", "turtle-shell", "pieuvre-tentacle",
    "lantern", "siren-scale", "magic-pearl", "explosive-dust",
    "trident-tip", "shark-tooth", "shark-king-tooth",
  ];
  for (const itemKey of LOOT_ITEMS) {
    k.loadSprite(`loot-${itemKey}`, `/assets/plongee/items/loots/loot_${itemKey.replaceAll("-", "_")}.png`);
  }

  // Barres d'interface multi-états & FX bulles animées (CC0 Ansimuz)
  k.loadSprite("hp-bar", "/assets/plongee/ui/bar_fill_health.png", { sliceX: 17, sliceY: 1 });
  k.loadSprite("o2-bar", "/assets/plongee/ui/bar_fill_mana.png", { sliceX: 17, sliceY: 1 });
  k.loadSprite("obs-bubbles", "/assets/plongee/obstacles/bubbles.png", {
    sliceX: 4,
    sliceY: 1,
    anims: { rise: { from: 0, to: 3, loop: true, speed: 6 } },
  });

  // Table déclarative des spritesheets animées pour éviter la duplication de code
  const ANIMATED_SPRITES = [
    // Joueur
    ["diver-swim", "/assets/plongee/player/player-swiming.png", 7, "swim", 6, 8, true],
    ["diver-idle", "/assets/plongee/player/player-idle.png", 6, "idle", 5, 4, true],
    ["diver-walk", "/assets/plongee/player/player-walk.png", 8, "walk", 7, 10, true],
    ["diver-attack", "/assets/plongee/player/player-attack.png", 8, "attack", 7, 12, false],
    ["diver-attack-underwater", "/assets/plongee/player/player-attack-underwater.png", 8, "attack", 7, 12, false],
    // PNJ Marchand
    ["fisherman-idle", "/assets/plongee/npc/Fisherman_idle.png", 4, "idle", 3, 4, true],
    ["fisherman-hurt", "/assets/plongee/npc/Fisherman_hurt.png", 2, "hurt", 1, 6, false],
    // Faune Zone 1
    ["anguille-idle", "/assets/plongee/enemies/fishes/anguille/Idle.png", 4, "idle", 3, 6, true],
    ["anguille-walk", "/assets/plongee/enemies/fishes/anguille/Walk.png", 6, "walk", 5, 8, true],
    ["anguille-attack", "/assets/plongee/enemies/fishes/anguille/Attack.png", 6, "attack", 5, 12, false],
    ["anguille-hurt", "/assets/plongee/enemies/fishes/anguille/Hurt.png", 2, "hurt", 1, 10, false],
    ["anguille-death", "/assets/plongee/enemies/fishes/anguille/Death.png", 6, "death", 5, 8, false],
    ["meduse-idle", "/assets/plongee/enemies/fishes/meduse/Idle.png", 4, "idle", 3, 5, true],
    ["meduse-walk", "/assets/plongee/enemies/fishes/meduse/Walk.png", 4, "walk", 3, 6, true],
    ["meduse-attack", "/assets/plongee/enemies/fishes/meduse/Attack.png", 4, "attack", 3, 8, false],
    ["meduse-hurt", "/assets/plongee/enemies/fishes/meduse/Hurt.png", 2, "hurt", 1, 10, false],
    ["meduse-death", "/assets/plongee/enemies/fishes/meduse/Death.png", 6, "death", 5, 6, false],
    ["tortue-idle", "/assets/plongee/enemies/fishes/tortue/Idle.png", 4, "idle", 3, 3, true],
    ["tortue-walk", "/assets/plongee/enemies/fishes/tortue/Walk.png", 6, "walk", 5, 4, true],
    ["tortue-attack", "/assets/plongee/enemies/fishes/tortue/Attack.png", 6, "attack", 5, 6, false],
    ["tortue-hurt", "/assets/plongee/enemies/fishes/tortue/Hurt.png", 2, "hurt", 1, 10, false],
    ["tortue-death", "/assets/plongee/enemies/fishes/tortue/Death.png", 6, "death", 5, 5, false],
    // Requins Zone 3
    ["requin-boss-move", "/assets/plongee/enemies/monsters/requin-boss/spr_shark_move_strip9.png", 9, "move", 8, 8, true],
    ["requin-boss-attack", "/assets/plongee/enemies/monsters/requin-boss/spr_shark_attack_strip9.png", 9, "attack", 8, 10, false],
    ["requin-marteau-move", "/assets/plongee/enemies/monsters/requin-marteau/spr_hammerhead_shark_move_strip9.png", 9, "move", 8, 8, true],
    ["requin-marteau-attack", "/assets/plongee/enemies/monsters/requin-marteau/spr_hammerhead_shark_attack_strip9.png", 9, "attack", 8, 10, false],
    ["requin-tigre-move", "/assets/plongee/enemies/monsters/requin-tigre/spr_tiger_shark_move_strip9.png", 9, "move", 8, 8, true],
    ["requin-tigre-attack", "/assets/plongee/enemies/monsters/requin-tigre/spr_tiger_shark_attack_strip9.png", 9, "attack", 8, 10, false],
    // Monstres Zone 2
    ["pieuvre-idle", "/assets/plongee/enemies/fishes/pieuvre/Idle.png", 6, "idle", 5, 5, true],
    ["pieuvre-walk", "/assets/plongee/enemies/fishes/pieuvre/Walk.png", 6, "walk", 5, 6, true],
    ["pieuvre-attack", "/assets/plongee/enemies/fishes/pieuvre/Attack.png", 6, "attack", 5, 8, false],
    ["pieuvre-hurt", "/assets/plongee/enemies/fishes/pieuvre/Hurt.png", 2, "hurt", 1, 8, false],
    ["pieuvre-death", "/assets/plongee/enemies/fishes/pieuvre/Death.png", 6, "death", 5, 6, false],
    ["lanterne-idle", "/assets/plongee/enemies/fishes/poisson-lanterne/Idle.png", 4, "idle", 3, 4, true],
    ["lanterne-walk", "/assets/plongee/enemies/fishes/poisson-lanterne/Walk.png", 4, "walk", 3, 5, true],
    ["lanterne-attack", "/assets/plongee/enemies/fishes/poisson-lanterne/Attack.png", 6, "attack", 5, 8, false],
    ["lanterne-hurt", "/assets/plongee/enemies/fishes/poisson-lanterne/Hurt.png", 2, "hurt", 1, 8, false],
    ["lanterne-death", "/assets/plongee/enemies/fishes/poisson-lanterne/Death.png", 6, "death", 5, 6, false],
    ["sirene-epee-idle", "/assets/plongee/enemies/monsters/sirene-epee-bouclier/Idle.png", 4, "idle", 3, 4, true],
    ["sirene-epee-walk", "/assets/plongee/enemies/monsters/sirene-epee-bouclier/Walk.png", 6, "walk", 5, 6, true],
    ["sirene-epee-attack", "/assets/plongee/enemies/monsters/sirene-epee-bouclier/Attack.png", 6, "attack", 5, 8, false],
    ["sirene-epee-hurt", "/assets/plongee/enemies/monsters/sirene-epee-bouclier/Hurt.png", 2, "hurt", 1, 8, false],
    ["sirene-epee-death", "/assets/plongee/enemies/monsters/sirene-epee-bouclier/Death.png", 6, "death", 5, 6, false],
    ["sirene-mage-idle", "/assets/plongee/enemies/monsters/sirene-baton-magique/Idle.png", 4, "idle", 3, 4, true],
    ["sirene-mage-walk", "/assets/plongee/enemies/monsters/sirene-baton-magique/Walk.png", 6, "walk", 5, 5, true],
    ["sirene-mage-attack", "/assets/plongee/enemies/monsters/sirene-baton-magique/Attack.png", 6, "attack", 5, 8, false],
    ["sirene-mage-hurt", "/assets/plongee/enemies/monsters/sirene-baton-magique/Hurt.png", 2, "hurt", 1, 8, false],
    ["sirene-mage-death", "/assets/plongee/enemies/monsters/sirene-baton-magique/Death.png", 6, "death", 5, 6, false],
    ["poisson-explosif-idle", "/assets/plongee/enemies/monsters/poisson-explosif/Idle.png", 4, "idle", 3, 5, true],
    ["poisson-explosif-walk", "/assets/plongee/enemies/monsters/poisson-explosif/Walk.png", 4, "walk", 3, 7, true],
    ["poisson-explosif-attack", "/assets/plongee/enemies/monsters/poisson-explosif/Attack.png", 6, "attack", 5, 10, false],
    ["poisson-explosif-hurt", "/assets/plongee/enemies/monsters/poisson-explosif/Hurt.png", 2, "hurt", 1, 8, false],
    ["poisson-explosif-death", "/assets/plongee/enemies/monsters/poisson-explosif/Death.png", 6, "death", 5, 8, false],
    ["monstre-lance-idle", "/assets/plongee/enemies/monsters/monstre-lance/Idle.png", 4, "idle", 3, 4, true],
    ["monstre-lance-walk", "/assets/plongee/enemies/monsters/monstre-lance/Walk.png", 6, "walk", 5, 6, true],
    ["monstre-lance-attack", "/assets/plongee/enemies/monsters/monstre-lance/Attack.png", 6, "attack", 5, 8, false],
    ["monstre-lance-hurt", "/assets/plongee/enemies/monsters/monstre-lance/Hurt.png", 2, "hurt", 1, 8, false],
    ["monstre-lance-death", "/assets/plongee/enemies/monsters/monstre-lance/Death.png", 6, "death", 5, 6, false],
  ];

  for (const [name, path, sliceX, animName, to, speed, loop] of ANIMATED_SPRITES) {
    k.loadSprite(name, path, {
      sliceX,
      sliceY: 1,
      anims: { [animName]: { from: 0, to, loop, speed } },
    });
  }

  const musicController = createDiveMusicController(k);
  let localPlayerRef = null;
  k.scene("dive", () => {
    loadProgression(stats);
    const activeRun = loadActiveRun();
    let startX = 0;
    let startY = -58;
    if (activeRun && activeRun.pos) {
      startX = activeRun.pos.x;
      startY = activeRun.pos.y;
      if (typeof activeRun.hp === "number") stats.hp = activeRun.hp;
      if (typeof activeRun.o2 === "number") stats.o2 = activeRun.o2;
      if (Array.isArray(activeRun.inventory)) stats.inventory = activeRun.inventory;
      if (typeof activeRun.gameTimer === "number") stats.gameTimer = activeRun.gameTimer;
    }
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("plongee-hud-sync"));
    }

    setupOceanBoundaries(k);

    // Spawn centré sur le bateau ou restauré depuis la session active
    const localPlayer = setupPlayer(k, startX, startY);
    localPlayerRef = localPlayer;
    musicController.startInitial(startY);

    // Fait apparaître les obstacles interactifs & toute la faune de l'océan (Zones 1, 2, 3)
    stats.isMultiplayer = Boolean(multiplayerOptions?.isMultiplayer);
    stats.isHost = stats.isMultiplayer ? Boolean(multiplayerOptions?.isHost) : true;
    stats.playerCount = stats.isMultiplayer
      ? Math.max(2, multiplayerOptions?.playerList?.length || 2)
      : 1;
    setupInteractiveObstacles(k, localPlayer);
    populateOcean(k, localPlayer, multiplayerOptions);
    setupUI(k, localPlayer);
    setupAtmosphereFX(k, localPlayer);
    setupSolids(k, localPlayer); // doit être appelé APRÈS les obstacles solides et AVANT la caméra
    multiController = setupMultiplayer(k, localPlayer, multiplayerOptions);

    // Filet de sécurité : le joueur ne peut jamais sortir de la zone
    const PLAYABLE_WIDTH = 16000; // même valeur que terrain.js
    const OCEAN_DEPTH = 12000;
    const FLOOR_RAISE = 90; // même valeur que terrain.js
    const MARGIN = 20;

    const MIN_X = -PLAYABLE_WIDTH / 2 + MARGIN;
    const MAX_X = PLAYABLE_WIDTH / 2 - MARGIN;
    const MAX_Y = OCEAN_DEPTH - FLOOR_RAISE - MARGIN; // au-dessus du sol invisible
    let lastBorderNoticeAt = -10;

    k.onUpdate(() => {
      musicController.update(localPlayer.pos.y);
      if (localPlayer.pos.y > 40 && (localPlayer.pos.x <= MIN_X + 2 || localPlayer.pos.x >= MAX_X - 2)) {
        const now = k.time();
        if (now - lastBorderNoticeAt > 3.5) {
          lastBorderNoticeAt = now;
          const bubble = k.add([
            k.circle(5),
            k.pos(localPlayer.pos.add(k.rand(-12, 12), k.rand(-12, 12))),
            k.color(165, 243, 252),
            k.opacity(0.8),
            k.z(35),
          ]);
          bubble.onUpdate(() => {
            bubble.pos.y -= 42 * k.dt();
            bubble.opacity -= 2.0 * k.dt();
            if (bubble.opacity <= 0) k.destroy(bubble);
          });
        }
      }
      localPlayer.pos.x = k.clamp(localPlayer.pos.x, MIN_X, MAX_X);
      if (localPlayer.pos.y > MAX_Y) {
        localPlayer.pos.y = MAX_Y;
        if (localPlayer.vel) localPlayer.vel.y = 0;
      }
    });

    // --- LOGIQUE DE LA CAMÉRA DYNAMIQUE ---
    const SKY_TOP = -1296;
    const WATER_LEVEL = 0;
    const TRANSITION = 500;
    const SKY_MARGIN = 150;

    k.onUpdate(() => {
      if (!localPlayer?.pos) return;
      const t = k.clamp(
        1 - (localPlayer.pos.y - WATER_LEVEL) / TRANSITION,
        0,
        1,
      );
      const viewH = Math.abs(SKY_TOP) + SKY_MARGIN;
      const zoomSurface = k.height() / viewH;
      k.camScale(k.lerp(1, zoomSurface, t));

      const surfaceCenterY = (SKY_TOP + SKY_MARGIN) / 2;
      const camY = k.lerp(localPlayer.pos.y, surfaceCenterY, t);

      if (Number.isFinite(localPlayer.pos.x) && Number.isFinite(camY)) {
        k.camPos(Math.round(localPlayer.pos.x), Math.round(camY));
      }
    });
  });

  // Synchronisation de la Pause propre via l'arbre de scène (sans bloquer l'AudioContext)
  stats.isUserPaused = false;
  const handleSetPaused = (e) => {
    const paused = Boolean(e.detail);
    stats.isUserPaused = paused;
    try {
      const root = k.getTreeRoot?.();
      if (root) root.paused = paused;
    } catch {
      /* ignore */
    }
  };
  window.addEventListener("plongee-set-paused", handleSetPaused);

  // Garde-fou WebGL : évite un gel silencieux si le navigateur perd brièvement le contexte GPU
  const handleWebglContextLost = (e) => {
    e.preventDefault();
  };
  canvasElement?.addEventListener("webglcontextlost", handleWebglContextLost, false);

  // Écouteur global pour déclencher des effets sonores depuis l'UI React (ex: boutique, victoire)
  const handleGlobalSound = (e) => {
    if (e.detail) playDiveSfx(k, e.detail, 0.8);
  };
  window.addEventListener("plongee-play-sound", handleGlobalSound);

  // Synchronisation visuelle du sprite du Tonneau (plein vs vide) lors des ventes ou dépôts
  const handleInventoryUpdated = () => {
    saveProgression(stats);
    const barrels = k.get("inventory-barrel");
    if (barrels.length > 0) {
      const isFull = stats.barrelInventory && stats.barrelInventory.length > 0;
      barrels[0].use(k.sprite(isFull ? "barrel-full" : "barrel-empty"));
      barrels[0].use(k.scale(2.8));
    }
  };
  window.addEventListener("plongee-inventory-updated", handleInventoryUpdated);

  k.go("dive");
  return () => {
    try {
      if (stats.bossDefeated || stats.skipSaveOnExit) {
        clearActiveRun();
      } else {
        saveProgression(stats);
        if (localPlayerRef?.pos) {
          saveActiveRun(stats, localPlayerRef.pos);
        }
      }
    } catch {
      /* ignore */
    }
    try {
      musicController.cleanup();
    } catch {
      /* ignore audio error */
    }
    try {
      multiController?.cleanup?.();
    } catch (err) {
      console.warn("multiController cleanup error:", err);
    }
    try {
      window.removeEventListener("plongee-set-paused", handleSetPaused);
      window.removeEventListener("plongee-play-sound", handleGlobalSound);
      window.removeEventListener(
        "plongee-inventory-updated",
        handleInventoryUpdated,
      );
      canvasElement?.removeEventListener("webglcontextlost", handleWebglContextLost, false);
      stats.isUserPaused = false;
    } catch (err) {
      console.warn("event listener removal error:", err);
    }
    try {
      k.quit();
    } catch (err) {
      console.warn("k.quit error:", err);
    }
    if (
      typeof window !== "undefined" &&
      typeof window.__kaplayClearFontCache === "function"
    ) {
      try {
        window.__kaplayClearFontCache();
      } catch {
        /* ignore */
      }
    }
  };
}
