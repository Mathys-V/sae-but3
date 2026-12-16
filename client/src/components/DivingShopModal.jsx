import { useState, useEffect, useRef } from "react";
import { stats } from "../game/plongee/entities/stats.js";
import { saveProgression } from "../game/plongee/core/statsStorage.js";
import { getBestiaryMastery } from "../game/plongee/core/bestiary.js";
import { broadcastBarrelSync } from "../game/plongee/core/multiplayer.js";

/**
 * Définition et comportement des améliorations disponibles dans la boutique du Pêcheur.
 */
const UPGRADE_CATALOG = [
  {
    type: "damage",
    icon: "⚔️",
    title: "Harpon d'estoc",
    levelKey: "damageLevel",
    costMultiplier: 26,
    ctaLabel: "Améliorer",
    statLabel: (s) => `Dégâts : ${s.damage} (+7)`,
    ariaTitle: "le harpon",
    apply: (upgrades) => {
      stats.damage = (stats.damage || 15) + 7;
      stats.upgrades = { ...upgrades, damageLevel: upgrades.damageLevel + 1 };
      return `Harpon niveau ${upgrades.damageLevel + 1} (${stats.damage} dégâts).`;
    },
  },
  {
    type: "speed",
    icon: "🏊",
    title: "Palmes de Nage",
    levelKey: "speedLevel",
    costMultiplier: 25,
    ctaLabel: "Améliorer",
    statLabel: (s) => `Vitesse : ${s.speed} (+35)`,
    ariaTitle: "les palmes",
    apply: (upgrades) => {
      stats.speed = (stats.speed || 250) + 35;
      stats.upgrades = { ...upgrades, speedLevel: upgrades.speedLevel + 1 };
      return `Palmes niveau ${upgrades.speedLevel + 1} (vitesse ${stats.speed}).`;
    },
  },
  {
    type: "o2",
    icon: "🫧",
    title: "Bouteilles d'Air",
    levelKey: "o2Level",
    costMultiplier: 20,
    ctaLabel: "Améliorer",
    statLabel: (s) => `Air max : ${s.maxO2}s (+15s)`,
    ariaTitle: "les bouteilles d'air",
    apply: (upgrades) => {
      stats.maxO2 = (stats.maxO2 || 60) + 15;
      stats.o2 = stats.maxO2;
      stats.upgrades = { ...upgrades, o2Level: upgrades.o2Level + 1 };
      return `Bouteilles d'Air niveau ${upgrades.o2Level + 1} (${stats.maxO2}s d'air).`;
    },
  },
  {
    type: "hp",
    icon: "❤️",
    title: "Combinaison / PV",
    levelKey: "hpLevel",
    costMultiplier: 20,
    ctaLabel: "Améliorer & Soigner",
    statLabel: (s) => `PV max : ${s.maxHp} (+20 & soin)`,
    ariaTitle: "la combinaison",
    apply: (upgrades) => {
      stats.maxHp = (stats.maxHp || 100) + 20;
      stats.hp = stats.maxHp;
      stats.upgrades = { ...upgrades, hpLevel: upgrades.hpLevel + 1 };
      return `Combinaison niveau ${upgrades.hpLevel + 1} (${stats.maxHp} PV max).`;
    },
  },
  {
    type: "dash",
    icon: "💨",
    title: "Propulseur Hydro-Dash",
    levelKey: "dashLevel",
    maxLevel: 4,
    costMultiplier: 35,
    ctaLabel: "Améliorer",
    statLabel: (s) => {
      const cur = s.dashCooldownMax || 10;
      const lvl = s.upgrades?.dashLevel || 1;
      return lvl >= 4
        ? `Recharge Dash : ${cur.toFixed(1)}s (MAX)`
        : `Recharge Dash : ${cur.toFixed(1)}s (-1.5s)`;
    },
    ariaTitle: "le propulseur dash",
    apply: (upgrades) => {
      const nextLvl = Math.min(4, (upgrades.dashLevel || 1) + 1);
      const nextCd = Math.max(5.5, 10 - (nextLvl - 1) * 1.5);
      stats.dashCooldownMax = nextCd;
      stats.dashCooldownRemaining = Math.min(stats.dashCooldownRemaining || 0, nextCd);
      stats.upgrades = { ...upgrades, dashLevel: nextLvl };
      return `Propulseur Hydro-Dash niveau ${nextLvl} (recharge ${nextCd.toFixed(1)}s).`;
    },
  },
];

/**
 * Applique l'achat d'une amélioration sur l'état partagé du jeu (hors cycle de rendu React).
 */
function executeUpgradePurchase(itemDef, currentUpgrades) {
  const currentLevel = currentUpgrades[itemDef.levelKey] || 1;
  if (currentLevel >= (itemDef.maxLevel || 99)) return null;
  const cost = currentLevel * itemDef.costMultiplier;
  if ((stats.coins || 0) < cost) return null;

  stats.coins -= cost;
  const feedback = itemDef.apply(currentUpgrades);
  saveProgression(stats);
  return feedback;
}

/**
 * Vend le contenu du tonneau sur l'état partagé du jeu.
 */
function executeSellBarrel(totalBarrelValue) {
  stats.coins = (stats.coins || 0) + totalBarrelValue;
  stats.barrelInventory = [];
  saveProgression(stats);
  return stats.coins;
}

/**
 * Modale de commerce avec le Pêcheur Marchand (WCAG 2.1 AA).
 * Permet la vente du contenu du tonneau commun et l'achat d'améliorations d'équipement.
 *
 * @param {object} props - Propriétés du composant.
 * @param {boolean} props.isOpen - État d'ouverture de la modale.
 * @param {() => void} props.onClose - Fonction de rappel pour la fermeture.
 * @returns {JSX.Element | null} Modale de la boutique ou null si fermée.
 */
function DivingShopModal({ isOpen, onClose }) {
  const [tick, setTick] = useState(0);
  const [srMessage, setSrMessage] = useState("");
  const closeButtonRef = useRef(null);

  const refresh = () => setTick((t) => t + 1);

  useEffect(() => {
    const handleUpdate = () => refresh();
    window.addEventListener("plongee-inventory-updated", handleUpdate);
    return () => {
      window.removeEventListener("plongee-inventory-updated", handleUpdate);
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return undefined;
    const timer = setTimeout(() => {
      closeButtonRef.current?.focus();
    }, 50);
    return () => clearTimeout(timer);
  }, [isOpen]);

  if (!isOpen) return null;

  const currentUpgrades = stats.upgrades || {
    damageLevel: 1,
    speedLevel: 1,
    o2Level: 1,
    hpLevel: 1,
    dashLevel: 1,
  };

  const barrelItems = stats.barrelInventory || [];
  const baseBarrelValue = barrelItems.reduce(
    (acc, item) => acc + (item.value || 10) * (item.qty || 1),
    0,
  );
  const mastery = getBestiaryMastery();
  const totalBarrelValue = Math.round(baseBarrelValue * mastery.multiplier);
  const personalBagCount = (stats.inventory || []).reduce(
    (acc, i) => acc + (i.qty || 1),
    0,
  );
  const isOnBoat = stats.isPlayerOnBoat !== false;

  const handleSellBarrel = () => {
    if (!isOnBoat || totalBarrelValue <= 0 || !stats.barrelInventory?.length) return;
    const gained = totalBarrelValue;
    const newCoins = executeSellBarrel(gained);
    broadcastBarrelSync([]);
    refresh();
    setSrMessage(`Vente réussie : +${gained} pièces d'or. Solde : ${newCoins} or.`);
    window.dispatchEvent(new CustomEvent("plongee-play-sound", { detail: "sfx-gold" }));
    window.dispatchEvent(new CustomEvent("plongee-inventory-updated"));
  };

  const buyUpgrade = (itemDef) => {
    if (!isOnBoat) return;
    const feedback = executeUpgradePurchase(itemDef, currentUpgrades);
    if (!feedback) return;

    refresh();
    setSrMessage(feedback);
    window.dispatchEvent(new CustomEvent("plongee-play-sound", { detail: "sfx-gold" }));
    window.dispatchEvent(new CustomEvent("plongee-inventory-updated"));
  };

  return (
    <dialog
      open
      data-render-tick={tick}
      aria-labelledby="shop-modal-title"
      aria-describedby="shop-modal-desc"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-3 sm:p-5 animate-fade-in w-full h-full max-w-none max-h-none border-none m-0"
    >
      <div role="status" aria-live="polite" className="sr-only">
        {srMessage}
      </div>

      <div className="pixel-modal-frame w-full max-w-2xl text-white flex flex-col max-h-[88vh] overflow-hidden">
        {/* En-tête */}
        <div className="flex justify-between items-center bg-[#0c2234] px-5 py-3.5 border-b-2 border-black shrink-0">
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="text-3xl">
              🎣
            </span>
            <div>
              <h2
                id="shop-modal-title"
                className="text-lg sm:text-xl font-bold text-cyan-300 pixel-font tracking-wide leading-tight uppercase"
              >
                Boutique du Pêcheur
              </h2>
              <p id="shop-modal-desc" className="text-xs sm:text-sm text-slate-200 font-sans mt-0.5">
                Vends ton tonneau et améliore ton équipement de plongée
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div
              aria-label={`Solde d'or : ${stats.coins || 0} pièces`}
              className="pixel-card-gold text-amber-200 font-bold px-3.5 py-1.5 text-sm sm:text-base flex items-center gap-1.5 pixel-font"
            >
              <span aria-hidden="true">🪙</span>
              <span>{stats.coins || 0} Or</span>
            </div>
            <button
              ref={closeButtonRef}
              onClick={onClose}
              aria-label="Fermer la boutique (Échap)"
              className="stone-plaque-btn px-3 py-1.5 text-sm"
              title="Fermer (Échap)"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Corps */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1 font-sans">
          {!isOnBoat && (
            <div
              role="alert"
              className="pixel-card-amber p-3 text-sm text-amber-100 flex items-center gap-2.5"
            >
              <span aria-hidden="true" className="text-lg shrink-0">
                ⚓
              </span>
              <span>
                <strong>Mode aperçu :</strong> remonte sur la barque pour vendre ton butin ou acheter des améliorations.
              </span>
            </div>
          )}

          {/* Section 1 : Tonneau */}
          <div className="pixel-card p-3.5">
            <div className="flex flex-wrap justify-between items-center gap-2 mb-3">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm sm:text-base font-bold text-emerald-300 pixel-font flex items-center gap-2 uppercase">
                  <span aria-hidden="true">🛢️</span> Tonneau ({barrelItems.length} type{barrelItems.length > 1 ? "s" : ""})
                </h3>
                {mastery.bonusPct > 0 && (
                  <span
                    className="text-xs px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-700 font-semibold"
                    title={`Maîtrise du Bestiaire (${mastery.title})`}
                  >
                    📖 Bestiaire +{mastery.bonusPct}%
                  </span>
                )}
              </div>
              <button
                onClick={handleSellBarrel}
                disabled={!isOnBoat || totalBarrelValue <= 0}
                aria-label={`Vendre tout le tonneau pour ${totalBarrelValue} pièces d'or`}
                className={`stone-plaque-btn text-xs sm:text-sm py-1.5 px-3.5 ${
                  isOnBoat && totalBarrelValue > 0
                    ? "btn-gold cursor-pointer"
                    : "opacity-50 cursor-not-allowed"
                }`}
              >
                <span>Tout vendre (+{totalBarrelValue} 🪙)</span>
              </button>
            </div>

            {barrelItems.length === 0 ? (
              <p className="text-sm text-slate-200">
                Tonneau vide. Dépose ton sac sur la barque avec <strong className="text-cyan-300">[E]</strong> pour sécuriser et vendre tes prises.
              </p>
            ) : (
              <ul
                aria-label="Contenu du tonneau"
                className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-36 overflow-y-auto pr-1 list-none p-0 m-0"
              >
                {barrelItems.map((item) => (
                  <li
                    key={item.id || item.name}
                    className="pixel-card p-2 flex items-center justify-between text-sm"
                  >
                    <div className="truncate pr-2">
                      <div className="font-semibold text-white truncate">{item.name}</div>
                      <div className="text-xs text-amber-300">{item.value || 10} 🪙 / unité</div>
                    </div>
                    <span className="bg-slate-800 text-cyan-300 font-bold px-2 py-0.5 text-xs shrink-0 border border-slate-700 pixel-font">
                      x{item.qty || 1}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            {personalBagCount > 0 && (
              <div className="mt-3 pt-2.5 border-t border-cyan-900/50 text-sm text-cyan-100 flex items-center gap-2">
                <span aria-hidden="true">🎒</span>
                <span>
                  <strong>{personalBagCount} prise(s)</strong> encore dans ton sac — appuie sur <strong>[E]</strong> près du tonneau pour les déposer.
                </span>
              </div>
            )}
          </div>

          {/* Section 2 : Améliorations */}
          <div>
            <h3 className="text-sm sm:text-base font-bold text-cyan-300 pixel-font mb-2.5 flex items-center gap-2 uppercase">
              <span aria-hidden="true">⚡</span> Équipement & Améliorations
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {UPGRADE_CATALOG.map((item) => {
                const level = currentUpgrades[item.levelKey] || 1;
                const isMaxed = level >= (item.maxLevel || 99);
                const cost = level * item.costMultiplier;
                const canBuy = !isMaxed && isOnBoat && (stats.coins || 0) >= cost;

                return (
                  <div
                    key={item.type}
                    className="pixel-card p-3 flex flex-col justify-between gap-2.5"
                  >
                    <div>
                      <div className="flex justify-between items-center gap-2 mb-1">
                        <span className="font-bold text-white text-sm pixel-font">
                          {item.icon} {item.title}
                        </span>
                        <span className="text-xs font-semibold bg-cyan-950 text-cyan-200 px-2 py-0.5 border border-cyan-700 pixel-font">
                          Niv. {level}
                        </span>
                      </div>
                      <p className="text-sm text-slate-200 font-medium">
                        {item.statLabel(stats)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => buyUpgrade(item)}
                      disabled={!canBuy}
                      aria-label={
                        isMaxed
                          ? `${item.title} déjà au niveau maximum`
                          : `Améliorer ${item.ariaTitle} au niveau ${level + 1} pour ${cost} pièces d'or`
                      }
                      className={`stone-plaque-btn text-xs sm:text-sm py-2 px-3 flex justify-between items-center ${
                        canBuy ? "btn-gold cursor-pointer" : "opacity-50 cursor-not-allowed"
                      }`}
                    >
                      <span>{isMaxed ? "Niveau maximal" : item.ctaLabel}</span>
                      <span className="font-bold">{isMaxed ? "MAX" : `${cost} 🪙`}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Pied de page */}
        <div className="bg-[#0c2234] px-5 py-3 border-t-2 border-black flex flex-wrap justify-between items-center gap-2 text-sm text-slate-200 shrink-0 font-sans">
          <span>
            Raccourcis : <strong className="text-cyan-300">[E]</strong> interagir • <strong className="text-cyan-300">[B]</strong> ou <strong className="text-cyan-300">[Échap]</strong> fermer
          </span>
          <button
            onClick={onClose}
            aria-label="Fermer le menu et retourner au jeu"
            className="stone-plaque-btn py-1.5 px-4 text-sm"
          >
            Retour au jeu
          </button>
        </div>
      </div>
    </dialog>
  );
}

export default DivingShopModal;
