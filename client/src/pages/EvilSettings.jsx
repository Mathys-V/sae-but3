import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuthStore } from "../store/authStore";
import { alertDialog } from "../store/dialogStore";
import { useEconomyStore } from "../game/casino/economyStore";
import { useAudioSettingsStore, getEffectiveSfxVolume } from "../store/audioSettingsStore";
import KeybindingsEditor from "../components/KeybindingsEditor";
import CreditsPanel from "../components/CreditsPanel";

const AVATAR_COST = 50;

function AvatarActionButton({ isCurrent, isUnlocked, iconId, onSelect, onBuy, cost }) {
  if (isCurrent) {
    return (
      <span className="mt-1.5 text-[9px] bg-amber-700 text-amber-50 border border-amber-300 px-2 py-0.5 font-bold">
        ACTIF
      </span>
    );
  }
  if (isUnlocked) {
    return (
      <button
        type="button"
        onClick={() => onSelect(iconId)}
        className="pixel-btn-rpg !px-1.5 !py-0.5 !text-[9px] mt-1.5 w-full"
      >
        ÉQUIPER
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={() => onBuy(iconId)}
      className="pixel-btn-rpg-gold !px-1 !py-0.5 !text-[9px] mt-1.5 w-full"
      title={`Acheter pour ${cost} Coins`}
    >
      🔒 {cost}
    </button>
  );
}
const ALL_AVATARS = Array.from({ length: 48 }, (_, i) => `Icon${i + 1}`);

function EvilSettings() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, role, isGuest, avatar, setAvatar, unlockedAvatars, unlockAvatar } = useAuthStore();
  const { coins, spendCoins } = useEconomyStore();

  useEffect(() => {
    document.title = "EvilJV | Paramètres & Profil";
  }, []);

  const initialTab = ["profil", "controles", "sons", "credits"].includes(searchParams.get("tab"))
    ? searchParams.get("tab")
    : "profil";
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

  const handleSelectAvatar = (iconId) => {
    setAvatar(iconId);
    setFeedbackMsg(`Avatar ${iconId} équipé avec succès !`);
    setTimeout(() => setFeedbackMsg(""), 2500);
  };

  const handleBuyAvatar = (iconId) => {
    if (coins < AVATAR_COST) {
      void alertDialog({
        title: "Fonds insuffisants",
        message: `Vous avez ${coins} Coins sur les ${AVATAR_COST} requis pour débloquer cet avatar.`,
        consequences: ["Gagnez des EvilCoins dans les mini-jeux ou en battant Le Doyen 404."],
      });
      return;
    }
    spendCoins(AVATAR_COST);
    unlockAvatar(iconId);
    setAvatar(iconId);
    setFeedbackMsg(`Avatar ${iconId} acheté et équipé pour ${AVATAR_COST} Coins !`);
    setTimeout(() => setFeedbackMsg(""), 2500);
  };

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

          {/* Solde Coins en pixel art */}
          <div className="pixel-pill-rpg" title="Pièces démoniaques récoltées">
            <img
              src="/assets/ui/Barre-de-Navigation/sprites/coin-32.png"
              alt="Coins"
              className="w-5 h-5 pixelated animate-pulse"
            />
            <span>{coins} COINS</span>
          </div>
        </div>

        {/* Bannière de Titre Pixel RPG */}
        <div className="pixel-rpg-banner p-6 text-center">
          <h1 className="font-alagard text-3xl sm:text-4xl text-amber-200 tracking-wider">
            Paramètres & Profil
          </h1>
          <p className="text-xs sm:text-sm text-amber-100/85 mt-1 font-vcr">
            Personnalisez votre apparence, vos touches, votre audio et consultez les crédits des assets
          </p>
        </div>

        {feedbackMsg && (
          <div className="p-3 bg-emerald-950/95 text-emerald-200 border-2 border-emerald-500 text-sm font-bold text-center shadow-[0_3px_0_#062016] animate-fade-in">
            {feedbackMsg}
          </div>
        )}

        {/* Onglets Pixel Art Style RPG */}
        <div className="flex gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setActiveTab("profil")}
            className={`pixel-tab-rpg ${activeTab === "profil" ? "active" : ""}`}
          >
            <span>👤</span>
            <span>PROFIL & AVATARS</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("controles")}
            className={`pixel-tab-rpg ${activeTab === "controles" ? "active" : ""}`}
          >
            <span>🎮</span>
            <span>TOUCHES CLAVIER</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("sons")}
            className={`pixel-tab-rpg ${activeTab === "sons" ? "active" : ""}`}
          >
            <span>🔊</span>
            <span>SONS & VOLUME</span>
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
            ONGLET 1 : PROFIL & CATALOGUE D'AVATARS
            ======================================================== */}
        {activeTab === "profil" && (
          <div className="space-y-6">
            {/* Carte de prévisualisation du joueur */}
            <div className="pixel-rpg-panel p-5 flex flex-col sm:flex-row items-center justify-between gap-5">
              <div className="flex items-center gap-4">
                <div className="p-1.5 bg-[#161d2f] border-2 border-[#e2b857] shadow-[0_3px_0_#0f1420] shrink-0">
                  <img
                    src={`/assets/ui/Barre-de-Navigation/Icones_profil/${avatar || "Icon1"}.png`}
                    alt="Avatar actuel"
                    className="w-16 h-16 pixelated bg-[#1e2740]"
                  />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xl font-bold text-amber-100 tracking-wider">
                      {user || "Invité"}
                    </span>
                    {role === "admin" && (
                      <span className="text-xs bg-rose-950/90 text-rose-200 border border-rose-400 px-2 py-0.5 font-bold">
                        ADMIN
                      </span>
                    )}
                    {isGuest && (
                      <span className="text-xs bg-[#24304c] text-slate-200 border border-[#64748b] px-2 py-0.5 font-bold">
                        INVITÉ
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-slate-300 mt-1">
                    Avatar actuellement équipé : <span className="text-amber-300 font-bold">{avatar || "Icon1"}</span>
                  </p>
                </div>
              </div>

              <div className="text-center sm:text-right shrink-0">
                <p className="text-xs text-slate-300 uppercase tracking-wider">Collection débloquée</p>
                <p className="text-2xl font-bold text-amber-200 mt-0.5">
                  {(unlockedAvatars || []).length} / {ALL_AVATARS.length}
                </p>
              </div>
            </div>

            {/* Grille du Catalogue des 48 Avatars */}
            <div className="pixel-rpg-panel p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#b58c3c]/45 pb-3">
                <div>
                  <h2 className="font-alagard text-2xl text-amber-200 tracking-wide">
                    Catalogue des Avatars
                  </h2>
                  <p className="text-xs text-slate-300 mt-0.5 font-sans">
                    Sélectionnez votre avatar ou débloquez-en de nouveaux avec vos gains
                  </p>
                </div>
                <span className="text-xs text-amber-200 font-bold bg-[#2b2214] border border-[#d4a74a] px-2.5 py-1 self-start sm:self-auto">
                  Prix : {AVATAR_COST} Coins / avatar
                </span>
              </div>

              <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-3 max-h-96 overflow-y-auto p-3 bg-[#182034]/95 border-2 border-[#9e7b36]">
                {ALL_AVATARS.map((iconId) => {
                  const isUnlocked = (unlockedAvatars || []).includes(iconId) || role === "admin";
                  const isCurrent = (avatar || "Icon1") === iconId;

                  return (
                    <div
                      key={iconId}
                      className={`pixel-slot-rpg ${isCurrent ? "active" : ""}`}
                    >
                      <img
                        src={`/assets/ui/Barre-de-Navigation/Icones_profil/${iconId}.png`}
                        alt={iconId}
                        className={`w-10 h-10 pixelated ${!isUnlocked ? "filter grayscale brightness-50" : ""}`}
                      />
                      <span className="text-[10px] text-slate-300 mt-1 font-mono">
                        {iconId.replace("Icon", "#")}
                      </span>

                      <AvatarActionButton
                        isCurrent={isCurrent}
                        isUnlocked={isUnlocked}
                        iconId={iconId}
                        onSelect={handleSelectAvatar}
                        onBuy={handleBuyAvatar}
                        cost={AVATAR_COST}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ========================================================
            ONGLET 2 : TOUCHES & CONTRÔLES DU CLAVIER (2 COLONNES)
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
            ONGLET 3 : SONS & ENVIRONNEMENT AUDIO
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
