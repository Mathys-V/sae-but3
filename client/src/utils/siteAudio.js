import { useEffect } from "react";
import {
  getEffectiveMusicVolume,
  getEffectiveSfxVolume,
  useAudioSettingsStore,
} from "../store/audioSettingsStore.js";

const HUB_BGM_SRC = "/assets/ui/sounds/bgm_hub_rpg.mp3";
const SFX_CLICK_SRC = "/assets/ui/sounds/sfx_ui_click.wav";
const SFX_TAB_SRC = "/assets/ui/sounds/sfx_ui_tab.wav";
const SFX_HOVER_SRC = "/assets/ui/sounds/sfx_ui_hover.wav";

const HUB_AUDIO_GLOBAL_KEY = "__evilHubBgmAudio";

const MINI_GAME_PREFIXES = [
  "/casino",
  "/machine",
  "/blackjack",
  "/evil/jeux/plongee",
  "/evil/jeux/ihm-clash",
  "/evil/jeux/tutoriel",
  "/evil/jeux/boss-final",
  "/evil/profil/questionnaire",
];

let hubWanted = false;
let sfxCache = null;
let lastHoverAt = 0;
let lastHoveredEl = null;

function ensureHubAudio() {
  if (typeof Audio === "undefined") return null;
  if (!globalThis[HUB_AUDIO_GLOBAL_KEY]) {
    const audio = new Audio(HUB_BGM_SRC);
    audio.loop = true;
    audio.preload = "auto";
    globalThis[HUB_AUDIO_GLOBAL_KEY] = audio;
  }
  return globalThis[HUB_AUDIO_GLOBAL_KEY];
}

/**
 * Coupe immédiatement la musique d'ambiance RPG du portail (sans attendre un re-render React).
 */
export function stopHubMusic() {
  hubWanted = false;
  const audio = globalThis[HUB_AUDIO_GLOBAL_KEY];
  if (!audio) return;
  try {
    audio.volume = 0;
    audio.pause();
  } catch {
    /* ignore pause restriction */
  }
}

function getSfxAudio(key) {
  if (!sfxCache) {
    sfxCache = {
      click: SFX_CLICK_SRC,
      tab: SFX_TAB_SRC,
      hover: SFX_HOVER_SRC,
    };
  }
  const src = sfxCache[key] || SFX_CLICK_SRC;
  return new Audio(src);
}

/**
 * Détermine si la musique d'ambiance RPG du portail doit jouer selon la route courante.
 */
export function shouldPlayHubMusic(pathname) {
  if (!pathname) return false;
  if (MINI_GAME_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    return false;
  }
  return (
    pathname.startsWith("/evil") ||
    pathname.startsWith("/multijoueur") ||
    pathname.startsWith("/salon")
  );
}

function playUiSound(kind, scale) {
  const vol = getEffectiveSfxVolume(scale);
  if (vol <= 0 || typeof Audio === "undefined") return;
  try {
    const audio = getSfxAudio(kind);
    audio.volume = vol;
    Promise.resolve(audio.play()).catch(() => {});
  } catch {
    /* ignore playback restriction */
  }
}

function findInteractiveTarget(node) {
  if (!node || typeof node.closest !== "function") return null;
  if (node.tagName === "CANVAS") return null;
  const el = node.closest("button, a, [role='button'], summary, .pixel-tab-rpg");
  if (!el || el.disabled || el.getAttribute("aria-disabled") === "true") return null;
  if (el.classList?.contains("cursor-not-allowed")) return null;
  return el;
}

function syncAudioElementWithSettings(audio, baseScale) {
  if (!audio) return;
  const vol = getEffectiveMusicVolume(baseScale);
  audio.muted = vol <= 0;
  audio.volume = vol;
  if (vol <= 0) {
    if (!audio.paused) audio.pause();
    return;
  }
  if (audio.paused) {
    Promise.resolve(audio.play()).catch(() => {});
  }
}

/**
 * Synchronise une balise `<audio>` React avec les réglages globaux de volume/mute
 * et coupe la musique d'ambiance du portail tant que le composant est monté.
 */
export function useSyncedAudioElement(audioRef, baseScale = 0.35) {
  const volumeMaster = useAudioSettingsStore((s) => s.volumeMaster);
  const musicEnabled = useAudioSettingsStore((s) => s.musicEnabled);
  const muted = useAudioSettingsStore((s) => s.muted);

  useEffect(() => {
    stopHubMusic();
    const audio = audioRef.current;
    const resumeOnInteraction = () =>
      syncAudioElementWithSettings(audioRef.current, baseScale);
    window.addEventListener("pointerdown", resumeOnInteraction, { once: true });
    window.addEventListener("keydown", resumeOnInteraction, { once: true });
    return () => {
      window.removeEventListener("pointerdown", resumeOnInteraction);
      window.removeEventListener("keydown", resumeOnInteraction);
      if (audio) {
        try {
          audio.pause();
        } catch {
          /* ignore */
        }
      }
    };
  }, [audioRef, baseScale]);

  useEffect(() => {
    syncAudioElementWithSettings(audioRef.current, baseScale);
  }, [audioRef, baseScale, volumeMaster, musicEnabled, muted]);
}

/**
 * Hook global pour EvilLayout :
 * - Musique RPG d'ambiance uniquement hors mini-jeux
 * - Sons de clic / onglet / survol sur les boutons et liens du portail
 */
export function useSiteAudio(pathname) {
  const volumeMaster = useAudioSettingsStore((s) => s.volumeMaster);
  const musicEnabled = useAudioSettingsStore((s) => s.musicEnabled);
  const muted = useAudioSettingsStore((s) => s.muted);

  useEffect(() => () => stopHubMusic(), []);

  useEffect(() => {
    const active = shouldPlayHubMusic(pathname);
    const vol = active ? getEffectiveMusicVolume(0.22) : 0;
    hubWanted = active && vol > 0;

    if (!hubWanted) {
      stopHubMusic();
      return undefined;
    }

    const audio = ensureHubAudio();
    if (!audio) return undefined;
    audio.volume = vol;

    const tryPlay = () => {
      if (!hubWanted) return;
      Promise.resolve(audio.play())
        .then(() => {
          if (!hubWanted) audio.pause();
        })
        .catch(() => {});
    };
    tryPlay();

    window.addEventListener("pointerdown", tryPlay, { once: true });
    window.addEventListener("keydown", tryPlay, { once: true });
    return () => {
      window.removeEventListener("pointerdown", tryPlay);
      window.removeEventListener("keydown", tryPlay);
    };
  }, [pathname, volumeMaster, musicEnabled, muted]);

  useEffect(() => {
    if (!shouldPlayHubMusic(pathname)) {
      return undefined;
    }

    const handleClick = (e) => {
      const el = findInteractiveTarget(e.target);
      if (!el) return;
      const isTab = el.classList?.contains("pixel-tab-rpg") || el.classList?.contains("pixel-tab");
      playUiSound(isTab ? "tab" : "click", 0.35);
    };

    const handleHover = (e) => {
      const el = findInteractiveTarget(e.target);
      if (!el || el === lastHoveredEl) return;
      lastHoveredEl = el;
      const now = performance.now();
      if (now - lastHoverAt < 95) return;
      lastHoverAt = now;
      playUiSound("hover", 0.16);
    };

    const handlePointerOut = (e) => {
      if (lastHoveredEl && e.target === lastHoveredEl) {
        lastHoveredEl = null;
      }
    };

    document.addEventListener("click", handleClick, true);
    document.addEventListener("pointerover", handleHover, true);
    document.addEventListener("pointerout", handlePointerOut, true);
    return () => {
      document.removeEventListener("click", handleClick, true);
      document.removeEventListener("pointerover", handleHover, true);
      document.removeEventListener("pointerout", handlePointerOut, true);
    };
  }, [pathname]);
}
