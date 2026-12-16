import { useEffect, useRef } from "react";
import { formatBindingPair, useKeybindingsStore } from "../store/keybindingsStore.js";

const GAME_STEPS = [
  {
    step: "1",
    icon: "🤿",
    title: "Plonge & Chasse",
    text: "Explore les 3 zones et harponne les créatures pour remplir ton sac. Surveille ton Air et tes PV !",
    cardClass: "pixel-card",
    titleClass: "text-cyan-300",
  },
  {
    step: "2",
    icon: "🛢️",
    title: "Sécurise au Tonneau",
    text: "Si tu manques d'air ou perds tes PV, ton sac est perdu. Remonte sur la barque et appuie sur [E] au Tonneau pour mettre tes prises à l'abri.",
    cardClass: "pixel-card-amber",
    titleClass: "text-amber-300",
  },
  {
    step: "3",
    icon: "🦈",
    title: "Améliore & Bats le Boss",
    text: "Vends le tonneau au Pêcheur [E] pour booster ton Harpon, tes Palmes, tes Bouteilles d'Air et ta Combinaison, puis défie le Boss Requin dans les abysses !",
    cardClass: "pixel-card-gold",
    titleClass: "text-yellow-300",
  },
];

function DivingIntroModal({ isOpen, onClose }) {
  const okButtonRef = useRef(null);
  const bindings = useKeybindingsStore((s) => s.bindings);

  const controls = [
    { key: "ZQSD / Flèches", label: "Nager / Bouger", color: "text-cyan-300" },
    {
      key: formatBindingPair(bindings.plongee.attack),
      label: "Harpon (Sans souris OK)",
      color: "text-amber-300",
    },
    {
      key: formatBindingPair(bindings.plongee.dash),
      label: "Dash (10s)",
      color: "text-sky-300",
    },
    {
      key: formatBindingPair(bindings.plongee.interact),
      label: "Tonneau / Marchand",
      color: "text-emerald-300",
    },
  ];

  useEffect(() => {
    if (!isOpen) return undefined;
    const timer = setTimeout(() => {
      okButtonRef.current?.focus();
    }, 60);
    return () => clearTimeout(timer);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;

    const handleKeyDown = (e) => {
      if (e.key === "Escape" || e.key === "Enter") {
        e.preventDefault();
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <dialog
      open
      aria-labelledby="intro-dialog-title"
      aria-describedby="intro-dialog-desc"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-fade-in w-full h-full max-w-none max-h-none border-none m-0"
    >
      <div className="pixel-modal-frame max-w-2xl w-full p-5 sm:p-6 text-white flex flex-col max-h-[90vh] overflow-y-auto">
        {/* En-tête */}
        <div className="text-center pb-4 border-b-2 border-black">
          <div className="text-3xl sm:text-4xl mb-1.5" aria-hidden="true">
            🤿 🌊
          </div>
          <h2
            id="intro-dialog-title"
            className="text-xl sm:text-2xl font-bold text-cyan-300 pixel-font tracking-wider uppercase leading-tight"
          >
            L&apos;Odyssée — Guide Rapide
          </h2>
          <p id="intro-dialog-desc" className="text-sm sm:text-base text-cyan-100 mt-1.5 font-sans">
            Explore 3 zones océaniques, améliore ton équipement et terrasse le Boss Requin.
          </p>
        </div>

        {/* 3 étapes clés très lisibles */}
        <div className="py-4 space-y-3 font-sans">
          <div className="grid grid-cols-1 gap-3">
            {GAME_STEPS.map((item) => (
              <div key={item.step} className={`${item.cardClass} p-3.5 flex items-start gap-3`}>
                <div
                  className="text-2xl leading-none shrink-0 mt-0.5"
                  aria-hidden="true"
                >
                  {item.icon}
                </div>
                <div>
                  <h3 className={`font-bold ${item.titleClass} text-sm sm:text-base pixel-font uppercase mb-1`}>
                    {item.step}. {item.title}
                  </h3>
                  <p className="text-sm sm:text-[15px] text-slate-100 leading-snug">
                    {item.text}
                  </p>
                </div>
              </div>
            ))}
          </div>

          {/* Commandes */}
          <div className="pixel-card p-3.5">
            <h3 className="font-bold text-cyan-300 flex items-center justify-between gap-2 mb-2.5 text-sm pixel-font uppercase tracking-wider">
              <span>
                <span aria-hidden="true">🎮</span> Commandes
              </span>
              <span className="text-[11px] font-sans font-normal normal-case text-slate-300">
                Personnalisables via ⌨️ Touches
              </span>
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
              {controls.map((ctrl) => (
                <div key={ctrl.label} className="pixel-card p-2.5">
                  <div className={`font-bold ${ctrl.color} text-sm pixel-font`}>
                    {ctrl.key}
                  </div>
                  <div className="text-slate-200 text-xs sm:text-sm mt-1">
                    {ctrl.label}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Bouton de validation */}
        <div className="pt-3 border-t-2 border-black flex justify-center">
          <button
            ref={okButtonRef}
            onClick={onClose}
            className="stone-plaque-btn btn-gold w-full sm:w-auto min-w-[260px] justify-center py-3 px-6 text-sm sm:text-base font-bold cursor-pointer"
            aria-label="Compris, fermer le guide et commencer à jouer"
          >
            <span>C&apos;est compris, à l&apos;eau ! 🌊</span>
            <span className="hidden sm:inline-block text-xs ml-2 opacity-85">
              [Entrée]
            </span>
          </button>
        </div>
      </div>
    </dialog>
  );
}

export default DivingIntroModal;
