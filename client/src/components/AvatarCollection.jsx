import { useState } from "react";
import { alertDialog } from "../store/dialogStore";
import { useAuthStore } from "../store/authStore";
import { useEconomyStore } from "../game/casino/economyStore";
import { updateUserAvatar } from "../services/api";

const AVATAR_COST = 50;
const ALL_AVATARS = Array.from({ length: 48 }, (_, index) => `Icon${index + 1}`);

function AvatarActionButton({
  isCurrent,
  isUnlocked,
  isSaving,
  iconId,
  onSelect,
  onBuy,
}) {
  if (isCurrent) {
    return (
      <span className="mt-1.5 border border-amber-300 bg-amber-700 px-2 py-0.5 text-[9px] font-bold text-amber-50">
        ACTIF
      </span>
    );
  }
  if (isUnlocked) {
    return (
      <button
        type="button"
        disabled={isSaving}
        onClick={() => onSelect(iconId)}
        className="pixel-btn-rpg mt-1.5 w-full !px-1.5 !py-0.5 !text-[9px]"
      >
        {isSaving ? "..." : "ÉQUIPER"}
      </button>
    );
  }
  return (
    <button
      type="button"
      disabled={isSaving}
      onClick={() => onBuy(iconId)}
      className="pixel-btn-rpg-gold mt-1.5 w-full !px-1 !py-0.5 !text-[9px]"
      title={`Acheter pour ${AVATAR_COST} Coins`}
    >
      🔒 {AVATAR_COST}
    </button>
  );
}

function AvatarCollection() {
  const {
    role,
    avatar,
    token,
    isGuest,
    setAvatar,
    unlockedAvatars,
    unlockAvatar,
  } = useAuthStore();
  const { coins, spendCoins } = useEconomyStore();
  const [feedback, setFeedback] = useState("");
  const [avatarError, setAvatarError] = useState("");
  const [savingAvatar, setSavingAvatar] = useState(false);

  const showFeedback = (message) => {
    setFeedback(message);
    window.setTimeout(() => setFeedback(""), 2500);
  };

  const equipAvatar = async (iconId) => {
    setAvatarError("");
    if (!isGuest) {
      if (!token) {
        setAvatarError("Reconnectez-vous pour enregistrer votre avatar.");
        return false;
      }

      setSavingAvatar(true);
      try {
        const result = await updateUserAvatar(token, iconId);
        if (!result.success) {
          setAvatarError(result.error);
          return false;
        }
      } catch (error) {
        setAvatarError(error.message || "Impossible d'enregistrer l'avatar.");
        return false;
      } finally {
        setSavingAvatar(false);
      }
    }

    setAvatar(iconId);
    return true;
  };

  const handleSelectAvatar = async (iconId) => {
    if (await equipAvatar(iconId)) {
      showFeedback(`Avatar ${iconId} équipé avec succès !`);
    }
  };

  const handleBuyAvatar = async (iconId) => {
    if (coins < AVATAR_COST) {
      void alertDialog({
        title: "Fonds insuffisants",
        message: `Vous avez ${coins} Coins sur les ${AVATAR_COST} requis pour débloquer cet avatar.`,
        consequences: ["Gagnez des EvilCoins dans les mini-jeux ou en battant Le Doyen 404."],
      });
      return;
    }
    if (!(await equipAvatar(iconId))) return;
    spendCoins(AVATAR_COST);
    unlockAvatar(iconId);
    showFeedback(`Avatar ${iconId} acheté et équipé pour ${AVATAR_COST} Coins !`);
  };

  return (
    <section id="avatar-catalogue" className="pixel-rpg-panel scroll-mt-24 space-y-4 p-5 sm:p-6">
      <div className="flex flex-col justify-between gap-2 border-b border-[#b58c3c]/45 pb-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-alagard text-2xl tracking-wide text-amber-200">Catalogue des avatars</h2>
          <p className="mt-0.5 font-sans text-xs text-slate-300">
            Choisissez un avatar débloqué ou achetez-en un nouveau avec vos Coins.
          </p>
        </div>
      </div>

      {feedback && (
        <output className="block border-2 border-emerald-500 bg-emerald-950/95 p-3 text-center text-sm font-bold text-emerald-200">
          {feedback}
        </output>
      )}
      {avatarError && (
        <p role="alert" className="border-2 border-rose-500 bg-rose-950/95 p-3 text-center text-sm font-bold text-rose-200">
          {avatarError}
        </p>
      )}

      <div className="grid max-h-96 grid-cols-4 gap-3 overflow-y-auto border-2 border-[#9e7b36] bg-[#182034]/95 p-3 sm:grid-cols-6 md:grid-cols-8">
        {ALL_AVATARS.map((iconId) => {
          const isUnlocked = (unlockedAvatars || []).includes(iconId) || role === "admin";
          const isCurrent = (avatar || "Icon1") === iconId;
          return (
            <div key={iconId} className={`pixel-slot-rpg ${isCurrent ? "active" : ""}`}>
              <img
                src={`/assets/ui/Barre-de-Navigation/Icones_profil/${iconId}.png`}
                alt={iconId}
                className={`h-10 w-10 pixelated ${!isUnlocked ? "filter grayscale brightness-50" : ""}`}
              />
              <span className="mt-1 font-mono text-[10px] text-slate-300">{iconId.replace("Icon", "#")}</span>
              <AvatarActionButton
                isCurrent={isCurrent}
                isUnlocked={isUnlocked}
                isSaving={savingAvatar}
                iconId={iconId}
                onSelect={handleSelectAvatar}
                onBuy={handleBuyAvatar}
              />
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default AvatarCollection;
