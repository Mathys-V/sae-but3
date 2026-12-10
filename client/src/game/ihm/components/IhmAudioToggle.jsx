import { useAudioSettingsStore } from "../../../store/audioSettingsStore";
import { playIhmSfx } from "../audio/ihmAudio";

/**
 * Contrôles rapides Musique / Effets sonores pour la barre supérieure de L'Œil Critique.
 * Synchronisé avec le store global EvilSettings.
 */
export default function IhmAudioToggle() {
  const { musicEnabled, sfxEnabled, muted, toggleMusic, toggleSfx } = useAudioSettingsStore();

  const isMusicOn = !muted && musicEnabled;
  const isSfxOn = !muted && sfxEnabled;

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => {
          toggleMusic();
          playIhmSfx("click");
        }}
        className={`pixel-btn !px-2.5 !py-1.5 text-xs !font-sans font-semibold !bg-slate-900/90 !border-slate-700/80 hover:!border-slate-500 ${
          isMusicOn ? "!text-slate-200" : "!text-slate-500 opacity-75"
        }`}
        title={isMusicOn ? "Couper la musique" : "Activer la musique"}
        aria-label={isMusicOn ? "Couper la musique" : "Activer la musique"}
      >
        <span aria-hidden="true">{isMusicOn ? "🎵" : "🔇"}</span>
        <span className="hidden sm:inline">{isMusicOn ? "Musique" : "Muet"}</span>
      </button>

      <button
        type="button"
        onClick={() => {
          toggleSfx();
          if (!isSfxOn) playIhmSfx("click");
        }}
        className={`pixel-btn !px-2.5 !py-1.5 text-xs !font-sans font-semibold !bg-slate-900/90 !border-slate-700/80 hover:!border-slate-500 ${
          isSfxOn ? "!text-slate-200" : "!text-slate-500 opacity-75"
        }`}
        title={isSfxOn ? "Couper les effets sonores" : "Activer les effets sonores"}
        aria-label={isSfxOn ? "Couper les effets sonores" : "Activer les effets sonores"}
      >
        <span aria-hidden="true">{isSfxOn ? "🔊" : "🔈"}</span>
        <span className="hidden sm:inline">SFX</span>
      </button>
    </div>
  );
}
