import kaplay from "kaplay";
import {
  ARENA_H,
  ARENA_PLATFORMS,
  ARENA_W,
  FLOOR_Y,
} from "./bossArenaConfig.js";
import { setupArenaPlayer } from "./arenaPlayer.js";
import { startPhase3Flood } from "./phase3Flood.js";
import { startPhase4DoyenBoss } from "./doyenBoss2D.js";
import { setupBossMultiplayer } from "./bossArenaMultiplayer.js";
import { playBossSfx } from "../bossAudio.js";

function loadBossArenaAssets(k) {
  k.loadFont("Silkscreen", "/assets/plongee/fonts/Silkscreen-Regular.ttf");

  const sprites = [
    ["bg-amphi-boss", "/assets/boss/bg_amphi_boss.png"],
    ["doyen-hand", "/assets/boss/doyen_hand.png"],
    ["stamp-ajourne", "/assets/boss/stamp_ajourne.png"],
    ["ects-coin", "/assets/boss/ects_coin.png"],
    ["diver-idle-boat", "/assets/plongee/player/player-idle-boat.png"],
    ["obs-air-vent", "/assets/plongee/obstacles/air_vent.png"],
    ["obs-hazard-crystal", "/assets/plongee/obstacles/hazard_crystal.png"],
    ["mine", "/assets/plongee/enemies/monsters/mine.png"],
    ["proj-player-bolt", "/assets/boss/proj_player_bolt.png"],
    ["proj-super-ects", "/assets/boss/proj_super_ects.png"],
    ["orb-sonar", "/assets/boss/orb_sonar.png"],
    ["orb-glitch-404", "/assets/boss/orb_glitch_404.png"],
    ["orb-parry-gold", "/assets/boss/orb_parry_gold.png"],
    ["wave-shock", "/assets/boss/wave_shock.png"],
    ["platform-desk", "/assets/boss/platform_desk.png"],
    ["coffee-mug", "/assets/boss/coffee_mug.png"],
  ];
  for (const [key, path] of sprites) {
    k.loadSprite(key, path);
  }

  k.loadSprite("doyen-sheet", "/assets/boss/doyen_404_sheet.png", {
    sliceX: 5,
    sliceY: 1,
  });

  k.loadSprite("obs-bubbles", "/assets/plongee/obstacles/bubbles.png", {
    sliceX: 4,
    sliceY: 1,
    anims: { rise: { from: 0, to: 3, loop: true, speed: 6 } },
  });

  const animSprites = [
    ["diver-idle", "/assets/plongee/player/player-idle.png", 6, "idle", 5, 4],
    ["diver-swim", "/assets/plongee/player/player-swiming.png", 7, "swim", 6, 8],
    ["diver-walk", "/assets/plongee/player/player-walk.png", 8, "walk", 7, 10],
    ["diver-attack", "/assets/plongee/player/player-attack.png", 8, "attack", 7, 12],
    ["diver-attack-underwater", "/assets/plongee/player/player-attack-underwater.png", 8, "attack", 7, 12],
    ["meduse-walk", "/assets/plongee/enemies/fishes/meduse/Walk.png", 4, "walk", 3, 6],
  ];
  for (const [key, path, frames, anim, to, speed] of animSprites) {
    k.loadSprite(key, path, {
      sliceX: frames,
      sliceY: 1,
      anims: { [anim]: { from: 0, to, loop: anim !== "attack", speed } },
    });
  }
}

function buildArenaGeometry(k, state) {
  k.add([k.sprite("bg-amphi-boss"), k.pos(0, 0), k.z(0)]);

  // Estrade principale (sol)
  k.add([
    k.rect(ARENA_W, ARENA_H - FLOOR_Y),
    k.pos(0, FLOOR_Y),
    k.opacity(0),
    k.area(),
    k.body({ isStatic: true }),
    k.z(10),
    "arena-floor",
  ]);

  // 3 pupitres-plateformes traversables par le bas (et désactivées pendant l'inondation)
  for (const plat of ARENA_PLATFORMS) {
    const platObj = k.add([
      k.sprite("platform-desk"),
      k.pos(plat.x, plat.y),
      k.area({ shape: new k.Rect(k.vec2(0, 0), plat.w, plat.h) }),
      k.body({ isStatic: true }),
      k.z(20),
      "arena-platform",
    ]);
    platObj.onBeforePhysicsResolve((col) => {
      const target = col.target;
      if (!target) return;
      if (state.phase !== 4 || (target._dropThroughTimer || 0) > 0) {
        col.preventResolution();
        return;
      }
      const velY = target.vel ? target.vel.y : 0;
      const prevBottomY = target.pos.y + 16 - velY * k.dt();
      if (velY < -5 || prevBottomY > plat.y + 12) {
        col.preventResolution();
      }
    });
  }
}

/**
 * Initialise l'arène Kaplay 2D (Phase 3 Amphi Inondé + Phase 4 Combat Classique 2D).
 * Supporte `startPhase: 3` (normal) ou `startPhase: 4` (Checkpoint Retry).
 */
export function initBossArena(canvasElement, options = {}) {
  if (typeof window !== "undefined" && typeof window.__kaplayClearFontCache === "function") {
    try {
      window.__kaplayClearFontCache();
    } catch {
      /* ignore */
    }
  }

  const k = kaplay({
    canvas: canvasElement,
    width: ARENA_W,
    height: ARENA_H,
    background: [20, 24, 42],
    global: false,
    debug: false,
    font: "Silkscreen",
  });

  loadBossArenaAssets(k);

  const state = {
    phase: options.startPhase === 4 ? 4 : 3,
    bossHp: options.initialBossHp ?? 500,
    bossMaxHp: options.bossMaxHp ?? 1000,
    playerHp: options.initialPlayerHp ?? 100,
    playerMaxHp: 100,
    o2: 100,
    maxO2: 100,
    ects: 0,
    score: options.initialScore ?? 0,
    paused: false,
    playerDowned: false,
    teammates: [],
  };

  let lastHudSyncAt = 0;
  const syncHud = () => {
    options.onHudUpdate?.({
      phase: state.phase,
      bossHp: state.bossHp,
      bossMaxHp: state.bossMaxHp,
      playerHp: state.playerHp,
      o2: state.o2,
      ects: state.ects,
      score: state.score,
      teammates: [...state.teammates],
    });
  };
  const syncHudThrottled = () => {
    if (k.time() - lastHudSyncAt >= 0.12) {
      lastHudSyncAt = k.time();
      syncHud();
    }
  };

  let multiController = null;

  k.scene("boss-arena", () => {
    k.setGravity(1550);
    buildArenaGeometry(k, state);

    const player = setupArenaPlayer(k, state, {
      syncHud,
      onShootNetwork: (payload) => multiController?.emitShoot(payload),
      onPlayerHurt: (dmg) => {
        state.playerHp = Math.max(0, state.playerHp - dmg);
        syncHud();
        if (state.playerHp > 0) return;

        if (options.isMultiplayer && multiController?.hasAliveAlly()) {
          state.playerDowned = true;
          player.setDownedState(true);
          syncHud();
          return;
        }
        options.onDefeat?.({
          phase: state.phase,
          score: state.score,
        });
      },
    });

    multiController = setupBossMultiplayer(
      k,
      player,
      state,
      syncHud,
      {
        socket: options.socket || null,
        myId: options.myId || "local",
        initialPlayers: options.players || [],
      },
    );

    const beginPhase4 = () => {
      state.phase = 4;
      player.setPhysicsMode("platform");
      syncHud();
      startPhase4DoyenBoss(k, state, player, {
        syncHud,
        onBossHpNetworkSync: (hp) => multiController?.emitBossHp(hp),
        onVictory: () => {
          options.onVictory?.({
            score: state.score,
            remainingHp: state.playerHp,
          });
        },
      });
    };

    if (state.phase === 3) {
      startPhase3Flood(k, state, player, {
        syncHud,
        syncHudThrottled,
        onPhase3Complete: beginPhase4,
      });
    } else {
      playBossSfx("phaseChange", 0.7);
      beginPhase4();
    }

    syncHud();
  });

  const handlePauseEvent = (e) => {
    if (options.isMultiplayer) return;
    const paused = Boolean(e.detail);
    state.paused = paused;
    try {
      const root = k.getTreeRoot?.();
      if (root) root.paused = paused;
    } catch {
      /* ignore */
    }
  };
  window.addEventListener("boss-arena-set-paused", handlePauseEvent);

  const handleWebglLost = (e) => e.preventDefault();
  canvasElement?.addEventListener("webglcontextlost", handleWebglLost, false);

  k.go("boss-arena");

  return () => {
    window.removeEventListener("boss-arena-set-paused", handlePauseEvent);
    canvasElement?.removeEventListener("webglcontextlost", handleWebglLost, false);
    multiController?.cleanup?.();
    try {
      k.quit();
    } catch {
      /* ignore */
    }
    if (typeof window !== "undefined" && typeof window.__kaplayClearFontCache === "function") {
      try {
        window.__kaplayClearFontCache();
      } catch {
        /* ignore */
      }
    }
  };
}
