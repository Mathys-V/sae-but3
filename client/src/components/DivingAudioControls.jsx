import { useAudioSettingsStore } from "../store/audioSettingsStore.js";

/**
 * Boutons compacts Musique & SFX intégrés dans la barre supérieure épurée de L'Odyssée.
 * Synchronisés avec EvilSettings et L'Œil Critique, et restituent le focus au canvas après clic.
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
        className={`diving-icon-btn ${isMusicOn ? "" : "is-muted"}`}
        title={isMusicOn ? "Couper la musique" : "Activer la musique"}
        aria-label={isMusicOn ? "Couper la musique" : "Activer la musique"}
      >
        <span aria-hidden="true">{isMusicOn ? "🎵" : "🔇"}</span>
      </button>

      <button
        type="button"
        onClick={handleToggleSfx}
        className={`diving-icon-btn ${isSfxOn ? "" : "is-muted"}`}
        title={isSfxOn ? "Couper les effets sonores (SFX)" : "Activer les effets sonores (SFX)"}
        aria-label={isSfxOn ? "Couper les effets sonores" : "Activer les effets sonores"}
      >
        <span aria-hidden="true">{isSfxOn ? "🔊" : "🔈"}</span>
      </button>
    </>
  );
}
