import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAudioSettingsStore, getEffectiveSfxVolume } from "../store/audioSettingsStore";
import KeybindingsEditor from "../components/KeybindingsEditor";
import CreditsPanel from "../components/CreditsPanel";

function EvilSettings() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  useEffect(() => {
    document.title = "EvilJV | Param\u00e8tres";
  }, []);

  const initialTab = ["controles", "sons"].includes(searchParams.get("tab"))
    ? searchParams.get("tab")
    : "controles";
  const [activeTab, setActiveTab] = useState(initialTab);
  const {
    volumeMaster,
    volumeSFX,
    setVolumeMaster,
    setVolumeSFX,
    musicEnabled,
    sfxEnabled,
    toggleMusic,
    toggleSfx,
  } = useAudioSettingsStore();

  const [feedbackMsg, setFeedbackMsg] = useState("");

  return (
    <div className="-m-6 p-6 min-h-[calc(100vh-64px)] font-vcr">
      <main className="max-w-4xl mx-auto space-y-6">
        {/* Barre d'action supérieure */}
        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="pixel-btn-rpg"
            title="Revenir à la page précédente"
          >
            <span>← RETOUR</span>
          </button>

        </div>

        {/* Bannière de Titre Pixel RPG */}
        <div className="pixel-rpg-banner p-6 text-center">
          <h1 className="font-alagard text-3xl sm:text-4xl text-amber-200 tracking-wider">
            {"Param\u00e8tres"}
          </h1>
          <p className="text-xs sm:text-sm text-amber-100/85 mt-1 font-vcr">
            Configurez vos touches de jeu et votre environnement audio
          </p>
        </div>

        {feedbackMsg && (
          <div className="p-3 bg-emerald-950/95 text-emerald-200 border-2 border-emerald-500 text-sm font-bold text-center shadow-[0_3px_0_#062016] animate-fade-in">
            {feedbackMsg}
          </div>
        )}

        {/* Onglets des param?tres */}
        <div className="flex gap-2 overflow-x-auto pb-1">
          <button type="button" onClick={() => setActiveTab("controles")} className={`pixel-tab-rpg ${activeTab === "controles" ? "active" : ""}`}>
            <span>{"\u{1F3AE}"}</span><span>TOUCHES CLAVIER</span>
          </button>
          <button type="button" onClick={() => setActiveTab("sons")} className={`pixel-tab-rpg ${activeTab === "sons" ? "active" : ""}`}>
            <span>{"\u{1F50A}"}</span><span>SONS & VOLUME</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("credits")}
            className={`pixel-tab-rpg ${activeTab === "credits" ? "active" : ""}`}
          >
            <span>📜</span>
            <span>CRÉDITS</span>
          </button>
        </div>
        
        {/* ========================================================
            ONGLET : TOUCHES & CONTRÔLES DU CLAVIER (2 COLONNES)
            ======================================================== */}
        {activeTab === "controles" && (
          <div className="pixel-rpg-panel p-6 space-y-5">
            <div className="border-b border-[#b58c3c]/45 pb-3">
              <h2 className="font-alagard text-2xl text-amber-200 tracking-wide">
                Configuration des Touches
              </h2>
              <p className="text-xs text-slate-300 mt-0.5 font-sans">
                Configurez vos touches générales et spécifiques à chaque mini-jeu sur 2 colonnes
                (Principal + Alternatif / 100 % Clavier sans souris). Chaque modification est enregistrée automatiquement.
              </p>
            </div>

            <KeybindingsEditor />
          </div>
        )}

        {/* ========================================================
            ONGLET 2 : SONS & ENVIRONNEMENT AUDIO
            ======================================================== */}
        {activeTab === "sons" && (
          <div className="pixel-rpg-panel p-6 space-y-6">
            <div className="border-b border-[#b58c3c]/45 pb-3">
              <h2 className="font-alagard text-2xl text-amber-200 tracking-wide">
                Réglages Audio & Musiques
              </h2>
              <p className="text-xs text-slate-300 mt-0.5 font-sans">
                Ajustez les volumes sonores pour les mini-jeux et l'ambiance du portail
              </p>
            </div>

            <div className="space-y-6">
              <div className="bg-[#1b2236] p-4 border-2 border-[#9e7b36]/80 space-y-2.5">
                <div className="flex justify-between items-center">
                  <label htmlFor="master-volume-input" className="text-sm font-bold text-amber-100">
                    VOLUME GÉNÉRAL
                  </label>
                  <span className="text-sm font-bold text-amber-300 font-mono">
                    {volumeMaster}%
                  </span>
                </div>
                <input
                  id="master-volume-input"
                  type="range"
                  min="0"
                  max="100"
                  value={volumeMaster}
                  onChange={(e) => setVolumeMaster(Number(e.target.value))}
                  className="w-full accent-amber-500 cursor-pointer h-3 bg-[#0f1524] border border-[#475569]"
                />
              </div>

              <div className="bg-[#1b2236] p-4 border-2 border-[#9e7b36]/80 space-y-2.5">
                <div className="flex justify-between items-center">
                  <label htmlFor="sfx-volume-input" className="text-sm font-bold text-amber-100">
                    EFFETS SONORES (SFX)
                  </label>
                  <span className="text-sm font-bold text-amber-300 font-mono">
                    {volumeSFX}%
                  </span>
                </div>
                <input
                  id="sfx-volume-input"
                  type="range"
                  min="0"
                  max="100"
                  value={volumeSFX}
                  onChange={(e) => setVolumeSFX(Number(e.target.value))}
                  className="w-full accent-amber-500 cursor-pointer h-3 bg-[#0f1524] border border-[#475569]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={toggleMusic}
                  className={`pixel-btn-rpg text-xs font-bold ${musicEnabled ? "!bg-emerald-800 hover:!bg-emerald-700 !text-emerald-100" : "opacity-80 text-slate-300"}`}
                >
                  {musicEnabled ? "MUSIQUES : ACTIVÉES" : "MUSIQUES : COUPÉES"}
                </button>
                <button
                  type="button"
                  onClick={toggleSfx}
                  className={`pixel-btn-rpg text-xs font-bold ${sfxEnabled ? "!bg-emerald-800 hover:!bg-emerald-700 !text-emerald-100" : "opacity-80 text-slate-300"}`}
                >
                  {sfxEnabled ? "EFFETS SONORES : ACTIVÉS" : "EFFETS SONORES : COUPÉS"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const vol = getEffectiveSfxVolume(0.75);
                    if (vol <= 0) {
                      setFeedbackMsg("Le son ou les effets sonores sont actuellement coupés.");
                      setTimeout(() => setFeedbackMsg(""), 2200);
                      return;
                    }
                    const audio = new Audio("/assets/plongee/sounds/sfx_gold.wav");
                    audio.volume = vol;
                    audio.play().catch(() => {});
                  }}
                  className="pixel-btn-rpg-gold text-xs font-bold"
                >
                  🔔 TESTER LE SON
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================
            ONGLET 4 : CRÉDITS & LICENCES DES ASSETS PAR JEU / PAGE
            ======================================================== */}
        {activeTab === "credits" && <CreditsPanel />}
      </main>
    </div>
  );
}

export default EvilSettings;
