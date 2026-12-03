import { useEffect, useState } from "react";
import {
  getEffectiveMusicVolume,
  getEffectiveSfxVolume,
  useAudioSettingsStore,
} from "../store/audioSettingsStore.js";

const HUB_BGM_SRC = "/assets/ui/sounds/bgm_hub_rpg.mp3";
const SFX_CLICK_SRC = "/assets/ui/sounds/sfx_ui_click.wav";
const SFX_TAB_SRC = "/assets/ui/sounds/sfx_ui_tab.wav";
const SFX_HOVER_SRC = "/assets/ui/sounds/sfx_ui_hover.wav";

const MINI_GAME_PREFIXES = [
  "/casino",
  "/machine",
  "/blackjack",
  "/evil/jeux/plongee",
  "/evil/jeux/ihm-clash",
  "/evil/jeux/tutoriel",
];

let hubAudio = null;
let sfxCache = null;
let lastHoverAt = 0;
let lastHoveredEl = null;

function ensureHubAudio() {
  if (!hubAudio) {
    hubAudio = new Audio(HUB_BGM_SRC);
    hubAudio.loop = true;
    hubAudio.preload = "auto";
  }
  return hubAudio;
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
export function shouldPlayHubMusic(pathname, bossCombatActive) {
  if (!pathname) return false;
  if (MINI_GAME_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    return false;
  }
  if (pathname.startsWith("/evil/jeux/boss-final") && bossCombatActive) {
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
  if (vol <= 0) return;
  try {
    const audio = getSfxAudio(kind);
    audio.volume = vol;
    const p = audio.play();
    if (p && typeof p.catch === "function") p.catch(() => {});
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

/**
 * Hook global pour EvilLayout :
 * - Musique RPG d'ambiance uniquement hors mini-jeux (+ pause auto durant le combat Boss Final)
 * - Sons de clic / onglet / survol sur les boutons et liens du portail
 */
export function useSiteAudio(pathname) {
  const volumeMaster = useAudioSettingsStore((s) => s.volumeMaster);
  const musicEnabled = useAudioSettingsStore((s) => s.musicEnabled);
  const muted = useAudioSettingsStore((s) => s.muted);
  const [bossCombatActive, setBossCombatActive] = useState(false);

  useEffect(() => {
    const handleBossState = (e) => {
      setBossCombatActive(Boolean(e.detail));
    };
    window.addEventListener("evil-boss-combat-state", handleBossState);
    return () => {
      window.removeEventListener("evil-boss-combat-state", handleBossState);
    };
  }, []);

  useEffect(() => {
    const active = shouldPlayHubMusic(pathname, bossCombatActive);
    const vol = active ? getEffectiveMusicVolume(0.22) : 0;
    const audio = ensureHubAudio();
    audio.volume = vol;

    if (!active || vol <= 0) {
      audio.pause();
      return undefined;
    }

    const tryPlay = () => {
      const p = audio.play();
      if (p && typeof p.catch === "function") p.catch(() => {});
    };
    tryPlay();

    window.addEventListener("pointerdown", tryPlay, { once: true });
    window.addEventListener("keydown", tryPlay, { once: true });
    return () => {
      window.removeEventListener("pointerdown", tryPlay);
      window.removeEventListener("keydown", tryPlay);
    };
  }, [pathname, bossCombatActive, volumeMaster, musicEnabled, muted]);

  useEffect(() => {
    if (shouldPlayHubMusic(pathname, bossCombatActive) === false) {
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
  }, [pathname, bossCombatActive]);
}
