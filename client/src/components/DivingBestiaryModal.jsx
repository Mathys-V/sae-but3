import { useEffect, useRef, useState } from "react";
import {
  BESTIARY_CATALOG,
  loadBestiaryProgress,
} from "../game/plongee/core/bestiary.js";

const ZONE_FILTERS = [
  { id: "all", label: "Toutes" },
  { id: 1, label: "Zone 1" },
  { id: 2, label: "Zone 2" },
  { id: 3, label: "Zone 3" },
];

/**
 * Modale Carnet du Plongeur / Bestiaire (WCAG 2.1 AA).
 * Affiche les créatures découvertes avec leur sprite pixel art, zone, PV et valeur de butin.
 */
export default function DivingBestiaryModal({ isOpen, onClose }) {
  const [progress, setProgress] = useState(() => loadBestiaryProgress());
  const [zoneFilter, setZoneFilter] = useState("all");
  const closeRef = useRef(null);

  useEffect(() => {
    const sync = () => setProgress(loadBestiaryProgress());
    sync();
    window.addEventListener("plongee-bestiary-updated", sync);
    window.addEventListener("evil-account-changed", sync);
    window.addEventListener("evil-account-progress-synced", sync);
    return () => {
      window.removeEventListener("plongee-bestiary-updated", sync);
      window.removeEventListener("evil-account-changed", sync);
      window.removeEventListener("evil-account-progress-synced", sync);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const timer = setTimeout(() => closeRef.current?.focus(), 50);
    return () => clearTimeout(timer);
  }, [isOpen]);

  if (!isOpen) return null;

  const discoveredCount = BESTIARY_CATALOG.filter((c) => (progress[c.id] || 0) > 0).length;
  const visibleEntries =
    zoneFilter === "all"
      ? BESTIARY_CATALOG
      : BESTIARY_CATALOG.filter((c) => c.zone === zoneFilter);

  return (
    <dialog
      open
      aria-labelledby="bestiary-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-3 sm:p-5 animate-fade-in w-full h-full max-w-none max-h-none border-none m-0"
    >
      <div className="pixel-modal-frame w-full max-w-3xl text-white flex flex-col max-h-[88vh] overflow-hidden">
        {/* En-tête */}
        <div className="flex justify-between items-center bg-[#0c2234] px-5 py-3.5 border-b-2 border-black shrink-0">
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="text-3xl">
              📖
            </span>
            <div>
              <h2
                id="bestiary-title"
                className="text-lg sm:text-xl font-bold text-cyan-300 pixel-font uppercase"
              >
                Carnet du Plongeur — Bestiaire
              </h2>
              <p className="text-xs sm:text-sm text-slate-200 font-sans">
                {discoveredCount} / {BESTIARY_CATALOG.length} espèces découvertes dans les abysses
              </p>
            </div>
          </div>

          <button
            ref={closeRef}
            onClick={onClose}
            aria-label="Fermer le bestiaire"
            className="stone-plaque-btn px-3 py-1.5 text-sm"
          >
            ✕
          </button>
        </div>

        {/* Filtres par zone */}
        <div className="px-5 py-3 bg-[#091926] border-b border-cyan-900/60 flex flex-wrap items-center gap-2 shrink-0">
          {ZONE_FILTERS.map((f) => (
            <button
              key={String(f.id)}
              type="button"
              onClick={() => setZoneFilter(f.id)}
              className={`stone-plaque-btn text-xs py-1 px-3 ${
                zoneFilter === f.id ? "btn-gold" : "opacity-80"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* Grille des créatures */}
        <div className="p-4 sm:p-5 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-3 font-sans flex-1">
          {visibleEntries.map((creature) => {
            const kills = progress[creature.id] || 0;
            const discovered = kills > 0;

            return (
              <div
                key={creature.id}
                className={`pixel-card p-3 flex items-start gap-3 ${
                  discovered ? "" : "opacity-75"
                }`}
              >
                <div className="w-16 h-16 bg-slate-950 border-2 border-cyan-900/70 flex items-center justify-center shrink-0 p-1">
                  <img
                    src={creature.sprite}
                    alt={discovered ? creature.name : "Espèce inconnue"}
                    className={`w-14 h-14 object-contain pixelated ${
                      discovered ? "" : "brightness-0 opacity-60"
                    }`}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-bold text-sm text-cyan-200 pixel-font truncate">
                      {discovered ? creature.name : "??? Espèce inconnue"}
                    </h3>
                    <span className="text-xs px-2 py-0.5 bg-slate-900 border border-slate-700 text-amber-300 font-semibold shrink-0">
                      {creature.zoneLabel}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-200 mt-1 leading-snug">
                    {discovered
                      ? creature.description
                      : "Explorez cette zone et récoltez son butin pour débloquer sa fiche."}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-300">
                    <span>❤️ {discovered ? `${creature.hp} PV` : "?? PV"}</span>
                    <span>•</span>
                    <span className="inline-flex items-center gap-1">
                      {discovered && creature.lootSprite ? (
                        <img
                          src={creature.lootSprite}
                          alt=""
                          aria-hidden="true"
                          className="w-4 h-4 object-contain pixelated"
                        />
                      ) : (
                        <span>🪙</span>
                      )}
                      {discovered ? `${creature.lootName} (${creature.lootValue} Or)` : "???"}
                    </span>
                    {discovered && (
                      <>
                        <span>•</span>
                        <span className="text-emerald-300 font-semibold">
                          Captures : {kills}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Pied de page */}
        <div className="bg-[#0c2234] px-5 py-3 border-t-2 border-black flex justify-end shrink-0">
          <button onClick={onClose} className="stone-plaque-btn py-1.5 px-4 text-sm">
            Retour au jeu
          </button>
        </div>
      </div>
    </dialog>
  );
}
