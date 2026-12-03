import {
  useAudioSettingsStore,
  getEffectiveMusicVolume,
  getEffectiveSfxVolume,
} from "../../../store/audioSettingsStore.js";
import { stopHubMusic } from "../../../utils/siteAudio.js";
import { stats } from "../entities/stats.js";

/**
 * Échappe les crochets ouvrants afin que Kaplay n'interprète jamais une chaîne
 * comme du markup stylé ([tag]...[/tag]), prévenant toute erreur "unclosed tags".
 * @param {string|number|null|undefined} text - Texte brut à afficher dans Kaplay.
 * @returns {string} Texte sécurisé.
 */
export function sanitizeKaplayText(text) {
  if (typeof text === "string") return text.replaceAll("[", String.raw`\[`);
  if (typeof text === "number") return String(text);
  return "";
}

/**
 * Joue un effet sonore Kaplay en respectant systématiquement les réglages globaux (SFX / Muet).
 * @param {import("kaplay").KaplayCtx} k - Contexte Kaplay.
 * @param {string} soundName - Clé du son chargé dans Kaplay.
 * @param {number} [baseScale=0.75] - Volume nominal (0..1) avant application des réglages utilisateur.
 */
export function playDiveSfx(k, soundName, baseScale = 0.55) {
  const vol = getEffectiveSfxVolume(baseScale * 0.72);
  if (!soundName || vol <= 0) return;
  try {
    k.play(soundName, { volume: vol });
  } catch {
    /* ignore audio playback error */
  }
}

const TRACK_CONFIG = {
  "bgm-zone1": { baseScale: 0.28 },
  "bgm-dive": { baseScale: 0.34 },
  "bgm-zone3": { baseScale: 0.35 },
  "bgm-boss": { baseScale: 0.24 },
};

function resolveDesiredTrack(playerY) {
  if (stats.bossActive && !stats.bossDefeated) return "bgm-boss";
  if (playerY >= 7000) return "bgm-zone3";
  if (playerY >= 3000) return "bgm-dive";
  return "bgm-zone1";
}

/**
 * Crée un contrôleur de musique adaptative par zone et combat de Boss pour L'Odyssée,
 * synchronisé en temps réel avec useAudioSettingsStore.
 * @param {import("kaplay").KaplayCtx} k - Contexte Kaplay.
 */
export function createDiveMusicController(k) {
  stopHubMusic();
  let activeKey = null;
  let activeHandle = null;

  const stopActive = () => {
    try {
      activeHandle?.stop?.();
    } catch {
      /* ignore */
    }
    activeHandle = null;
  };

  const applyVolume = () => {
    if (!activeKey) return;
    const cfg = TRACK_CONFIG[activeKey] || { baseScale: 0.45 };
    const vol = getEffectiveMusicVolume(cfg.baseScale);
    if (vol <= 0) {
      if (activeHandle) {
        try {
          activeHandle.volume = 0;
        } catch {
          /* ignore */
        }
      }
      return;
    }

    if (!activeHandle) {
      try {
        activeHandle = k.play(activeKey, { loop: true, volume: vol });
      } catch {
        /* ignore */
      }
      return;
    }

    try {
      activeHandle.volume = vol;
    } catch {
      /* ignore */
    }
  };

  const switchTrack = (nextKey) => {
    if (nextKey === activeKey && activeHandle) return;
    stopActive();
    activeKey = nextKey;
    const cfg = TRACK_CONFIG[nextKey] || { baseScale: 0.45 };
    const vol = getEffectiveMusicVolume(cfg.baseScale);
    if (vol <= 0) return;
    try {
      activeHandle = k.play(nextKey, { loop: true, volume: vol });
    } catch {
      /* ignore */
    }
  };

  const unsubscribe = useAudioSettingsStore.subscribe(applyVolume);

  return {
    update(playerY) {
      const desired = resolveDesiredTrack(playerY);
      if (desired !== activeKey) {
        switchTrack(desired);
      }
    },
    startInitial(playerY = 0) {
      switchTrack(resolveDesiredTrack(playerY));
    },
    cleanup() {
      unsubscribe();
      stopActive();
      activeKey = null;
    },
  };
}
