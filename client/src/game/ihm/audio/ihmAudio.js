import {
  useAudioSettingsStore,
  getEffectiveMusicVolume,
  getEffectiveSfxVolume,
} from "../../../store/audioSettingsStore";
import { stopHubMusic } from "../../../utils/siteAudio.js";

const BGM_SRC = "/assets/ihm/sounds/bgm_ihm_arcade.ogg";
const IHM_AUDIO_GLOBAL_KEY = "__evilIhmBgmAudio";

const SFX_MAP = {
  click: "/assets/ihm/sounds/sfx_click.wav",
  correct: "/assets/ihm/sounds/sfx_correct.wav",
  wrong: "/assets/ihm/sounds/sfx_wrong.wav",
  streak: "/assets/ihm/sounds/sfx_streak.wav",
  tick: "/assets/ihm/sounds/sfx_tick.wav",
  victory: "/assets/ihm/sounds/sfx_victory.wav",
};

let unsubscribeSettings = null;
let bgmWanted = false;

function getIhmBgmAudio() {
  return globalThis[IHM_AUDIO_GLOBAL_KEY] || null;
}

function syncBgmVolume() {
  const bgmAudio = getIhmBgmAudio();
  if (!bgmAudio) return;
  const vol = getEffectiveMusicVolume(0.2);
  bgmAudio.volume = vol;
  if (vol <= 0 && !bgmAudio.paused) {
    bgmAudio.pause();
  } else if (vol > 0 && bgmWanted && bgmAudio.paused) {
    bgmAudio
      .play()
      .then(() => {
        if (!bgmWanted) bgmAudio.pause();
      })
      .catch(() => {
        /* Autoplay bloqué avant interaction utilisateur */
      });
  }
}

function ensureSettingsSubscription() {
  if (unsubscribeSettings) return;
  unsubscribeSettings = useAudioSettingsStore.subscribe(syncBgmVolume);
}

/**
 * Démarre la musique de fond en boucle pour L'Œil Critique.
 */
export function startIhmBgm() {
  if (typeof Audio === "undefined") return;
  stopHubMusic();
  ensureSettingsSubscription();
  bgmWanted = true;

  let bgmAudio = getIhmBgmAudio();
  if (!bgmAudio) {
    bgmAudio = new Audio(BGM_SRC);
    bgmAudio.loop = true;
    globalThis[IHM_AUDIO_GLOBAL_KEY] = bgmAudio;
  }

  const vol = getEffectiveMusicVolume(0.2);
  bgmAudio.volume = vol;
  if (vol > 0) {
    bgmAudio
      .play()
      .then(() => {
        if (!bgmWanted) bgmAudio.pause();
      })
      .catch(() => {
        /* Autoplay ignoré tant que l'utilisateur n'a pas cliqué */
      });
  }
}

/**
 * Arrête proprement la musique de fond de L'Œil Critique.
 */
export function stopIhmBgm() {
  bgmWanted = false;
  const bgmAudio = getIhmBgmAudio();
  if (bgmAudio) {
    try {
      bgmAudio.pause();
      bgmAudio.currentTime = 0;
    } catch {
      /* ignore */
    }
  }
}

/**
 * Joue un effet sonore court (SFX) pour L'Œil Critique.
 * @param {"click"|"correct"|"wrong"|"streak"|"tick"|"victory"} name - Nom du son.
 */
export function playIhmSfx(name) {
  if (typeof Audio === "undefined") return;
  const src = SFX_MAP[name];
  if (!src) return;

  const vol = getEffectiveSfxVolume(0.4);
  if (vol <= 0) return;

  try {
    const sfx = new Audio(src);
    sfx.volume = vol;
    sfx.play().catch(() => {
      /* ignore */
    });
  } catch {
    /* ignore */
  }
}
