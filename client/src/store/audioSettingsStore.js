import { create } from "zustand";

const STORAGE_KEY = "evil_mescours_audio_settings";

const DEFAULT_SETTINGS = {
  volumeMaster: 80,
  volumeSFX: 100,
  musicEnabled: true,
  sfxEnabled: true,
  muted: false,
};

function loadAudioSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw);
    return {
      volumeMaster:
        typeof parsed.volumeMaster === "number" ? parsed.volumeMaster : DEFAULT_SETTINGS.volumeMaster,
      volumeSFX:
        typeof parsed.volumeSFX === "number" ? parsed.volumeSFX : DEFAULT_SETTINGS.volumeSFX,
      musicEnabled:
        typeof parsed.musicEnabled === "boolean" ? parsed.musicEnabled : DEFAULT_SETTINGS.musicEnabled,
      sfxEnabled:
        typeof parsed.sfxEnabled === "boolean" ? parsed.sfxEnabled : DEFAULT_SETTINGS.sfxEnabled,
      muted: typeof parsed.muted === "boolean" ? parsed.muted : DEFAULT_SETTINGS.muted,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function persistAudioSettings(state) {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        volumeMaster: state.volumeMaster,
        volumeSFX: state.volumeSFX,
        musicEnabled: state.musicEnabled,
        sfxEnabled: state.sfxEnabled,
        muted: state.muted,
      }),
    );
  } catch {
    /* ignore storage errors */
  }
}

const initial = loadAudioSettings();

export const useAudioSettingsStore = create((set) => ({
  ...initial,

  setVolumeMaster: (value) => {
    const clamped = Math.max(0, Math.min(100, Number(value) || 0));
    set((state) => {
      const next = { ...state, volumeMaster: clamped };
      persistAudioSettings(next);
      return { volumeMaster: clamped };
    });
  },

  setVolumeSFX: (value) => {
    const clamped = Math.max(0, Math.min(100, Number(value) || 0));
    set((state) => {
      const next = { ...state, volumeSFX: clamped };
      persistAudioSettings(next);
      return { volumeSFX: clamped };
    });
  },

  toggleMute: () => {
    set((state) => {
      const muted = !state.muted;
      const next = { ...state, muted };
      persistAudioSettings(next);
      return { muted };
    });
  },

  toggleMusic: () => {
    set((state) => {
      const musicEnabled = !state.musicEnabled;
      const next = { ...state, musicEnabled };
      persistAudioSettings(next);
      return { musicEnabled };
    });
  },

  toggleSfx: () => {
    set((state) => {
      const sfxEnabled = !state.sfxEnabled;
      const next = { ...state, sfxEnabled };
      persistAudioSettings(next);
      return { sfxEnabled };
    });
  },
}));

/**
 * Calcule le volume effectif de la musique de fond entre 0 et 1.
 * @param {number} [baseScale=0.35] - Facteur d'atténuation de base pour ne pas saturer.
 * @returns {number}
 */
export function getEffectiveMusicVolume(baseScale = 0.35) {
  const s = useAudioSettingsStore.getState();
  if (s.muted || !s.musicEnabled) return 0;
  return Math.max(0, Math.min(1, (s.volumeMaster / 100) * baseScale));
}

/**
 * Calcule le volume effectif des effets sonores (SFX) entre 0 et 1.
 * @param {number} [baseScale=0.65] - Facteur de base des bruitages.
 * @returns {number}
 */
export function getEffectiveSfxVolume(baseScale = 0.65) {
  const s = useAudioSettingsStore.getState();
  if (s.muted || !s.sfxEnabled) return 0;
  return Math.max(0, Math.min(1, (s.volumeMaster / 100) * (s.volumeSFX / 100) * baseScale));
}
