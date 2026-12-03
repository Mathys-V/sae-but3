import { useEffect, useRef } from "react";
import {
  getEffectiveMusicVolume,
  getEffectiveSfxVolume,
  useAudioSettingsStore,
} from "../../store/audioSettingsStore.js";
import { stopHubMusic } from "../../utils/siteAudio.js";

const BOSS_AUDIO_GLOBAL_KEY = "__evilBossBgmAudio";

const BOSS_SFX_MAP = {
  click: "/assets/ihm/sounds/sfx_click.wav",
  correct: "/assets/ihm/sounds/sfx_correct.wav",
  wrong: "/assets/ihm/sounds/sfx_wrong.wav",
  hit: "/assets/plongee/sounds/sfx_hit.wav",
  hurt: "/assets/plongee/sounds/sfx_hurt.wav",
  dash: "/assets/plongee/sounds/sfx_dash.wav",
  special: "/assets/plongee/sounds/sfx_bestiary.wav",
  phaseChange: "/assets/plongee/sounds/sfx_zone_change.wav",
  victory: "/assets/plongee/sounds/sfx_victory.wav",
};

const BOSS_BGM_TRACKS = {
  phases12: {
    url: "/assets/ihm/sounds/bgm_ihm_arcade.ogg",
    scale: 0.34,
  },
  phases34: {
    url: "/assets/plongee/sounds/bgm_boss.ogg",
    scale: 0.3,
  },
};

function stopActiveBossMusic() {
  const prev = globalThis[BOSS_AUDIO_GLOBAL_KEY];
  if (!prev) return;
  globalThis[BOSS_AUDIO_GLOBAL_KEY] = null;
  try {
    prev.volume = 0;
    prev.pause();
  } catch {
    /* ignore pause error */
  }
}

export function playBossSfx(sfxKey, baseScale = 0.72) {
  const url = BOSS_SFX_MAP[sfxKey];
  const volume = getEffectiveSfxVolume(baseScale);
  if (!url || volume <= 0 || typeof Audio === "undefined") return;
  try {
    const audio = new Audio(url);
    audio.volume = volume;
    audio.play().catch(() => {});
  } catch {
    /* ignore audio playback error */
  }
}

export function useBossMusic(trackKey, enabled) {
  const audioRef = useRef(null);
  const trackCfg = BOSS_BGM_TRACKS[trackKey] || null;
  const targetUrl = enabled && trackCfg ? trackCfg.url : null;
  const targetScale = trackCfg ? trackCfg.scale : 0.3;

  const musicEnabled = useAudioSettingsStore((s) => s.musicEnabled);
  const muted = useAudioSettingsStore((s) => s.muted);
  const volumeMaster = useAudioSettingsStore((s) => s.volumeMaster);

  useEffect(() => {
    stopHubMusic();
    stopActiveBossMusic();
    if (!targetUrl || typeof Audio === "undefined") {
      audioRef.current = null;
      return undefined;
    }

    const audio = new Audio(targetUrl);
    audio.loop = true;
    audio.volume = getEffectiveMusicVolume(targetScale);
    audioRef.current = audio;
    globalThis[BOSS_AUDIO_GLOBAL_KEY] = audio;

    if (audio.volume > 0) {
      audio
        .play()
        .then(() => {
          if (globalThis[BOSS_AUDIO_GLOBAL_KEY] !== audio) {
            audio.pause();
          }
        })
        .catch(() => {});
    }

    return () => {
      audio.pause();
      if (globalThis[BOSS_AUDIO_GLOBAL_KEY] === audio) {
        globalThis[BOSS_AUDIO_GLOBAL_KEY] = null;
      }
      if (audioRef.current === audio) {
        audioRef.current = null;
      }
    };
  }, [targetUrl, targetScale]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const vol = getEffectiveMusicVolume(targetScale);
    audio.volume = vol;
    if (vol <= 0 && !audio.paused) {
      audio.pause();
    } else if (vol > 0 && audio.paused && targetUrl) {
      audio
        .play()
        .then(() => {
          if (globalThis[BOSS_AUDIO_GLOBAL_KEY] !== audio) {
            audio.pause();
          }
        })
        .catch(() => {});
    }
  }, [musicEnabled, muted, volumeMaster, targetScale, targetUrl]);
}
