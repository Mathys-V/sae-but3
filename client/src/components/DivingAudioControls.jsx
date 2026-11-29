import { useAudioSettingsStore } from "../store/audioSettingsStore.js";

/**
 * Boutons rapides Musique & SFX intégrés au fronton de la borne d'arcade de L'Odyssée.
 * Synchronisés avec EvilSettings et L'Œil Critique, et restituent le focus au canvas après clic.
 *
 * @param {object} props
 * @param {() => void} [props.onAfterToggle] - Callback appelé après clic (ex: refocusCanvas).
 */
export default function DivingAudioControls({ onAfterToggle }) {
  const { musicEnabled, sfxEnabled, muted, toggleMusic, toggleSfx } = useAudioSettingsStore();

  const isMusicOn = !muted && musicEnabled;
  const isSfxOn = !muted && sfxEnabled;

  const handleToggleMusic = () => {
    toggleMusic();
    window.dispatchEvent(new CustomEvent("plongee-play-sound", { detail: "sfx-ui-click" }));
    onAfterToggle?.();
  };

  const handleToggleSfx = () => {
    const turningOn = !isSfxOn;
    toggleSfx();
    if (turningOn) {
      window.dispatchEvent(new CustomEvent("plongee-play-sound", { detail: "sfx-ui-click" }));
    }
    onAfterToggle?.();
  };

  return (
    <>
      <button
        type="button"
        onClick={handleToggleMusic}
        className={`stone-plaque-btn ${isMusicOn ? "" : "opacity-65"}`}
        title={isMusicOn ? "Couper la musique" : "Activer la musique"}
        aria-label={isMusicOn ? "Couper la musique" : "Activer la musique"}
      >
        <span aria-hidden="true">{isMusicOn ? "🎵" : "🔇"}</span>
        <span className="hidden lg:inline">{isMusicOn ? "Musique" : "Muet"}</span>
      </button>

      <button
        type="button"
        onClick={handleToggleSfx}
        className={`stone-plaque-btn ${isSfxOn ? "" : "opacity-65"}`}
        title={isSfxOn ? "Couper les effets sonores (SFX)" : "Activer les effets sonores (SFX)"}
        aria-label={isSfxOn ? "Couper les effets sonores" : "Activer les effets sonores"}
      >
        <span aria-hidden="true">{isSfxOn ? "🔊" : "🔈"}</span>
        <span className="hidden lg:inline">{isSfxOn ? "SFX" : "SFX Off"}</span>
      </button>
    </>
  );
}
