const BOSS_FRAME_LABELS = {
  0: { badge: "ÉCRAN 777 — PROBAS", borderColor: "border-emerald-400" },
  1: { badge: "ÉCRAN AUDIT — SABOTAGE", borderColor: "border-rose-400" },
  2: { badge: "ÉCRAN SONAR — ABYSSES", borderColor: "border-cyan-400" },
  3: { badge: "ÉCRAN 404 — FURIE", borderColor: "border-amber-400" },
  4: { badge: "BSOD X_X — ÉTOURDI", borderColor: "border-sky-300" },
};

/**
 * Affiche la frame exacte du Doyen 404 depuis le spritesheet 5 frames 96x96
 * accompagnée d'une bulle de dialogue RPG.
 */
export default function BossSpriteAvatar({
  frameIndex = 0,
  quote = "",
  shaking = false,
  compact = false,
}) {
  const meta = BOSS_FRAME_LABELS[frameIndex] || BOSS_FRAME_LABELS[3];
  const sizeClass = compact ? "w-20 h-20" : "w-24 h-24 sm:w-28 sm:h-28";

  return (
    <div className="flex flex-col sm:flex-row items-center gap-3 sm:gap-4">
      <div
        className={`relative shrink-0 p-1.5 bg-[#161c2e] border-2 ${meta.borderColor} shadow-[0_4px_0_#0b0f19] ${
          shaking ? "animate-pulse" : ""
        }`}
      >
        <div
          role="img"
          aria-label={`Le Doyen 404 — ${meta.badge}`}
          className={`${sizeClass} pixelated mx-auto`}
          style={{
            backgroundImage: 'url("/assets/boss/doyen_404_sheet.png")',
            backgroundSize: "500% 100%",
            backgroundPosition: `${frameIndex * 25}% 0%`,
            backgroundRepeat: "no-repeat",
          }}
        />
        <span className="block text-center font-vcr text-[10px] text-amber-200 bg-[#0e1320] px-1.5 py-0.5 mt-1 border border-[#9e7b36]/70">
          {meta.badge}
        </span>
      </div>

      {quote && (
        <div className="flex-1 bg-[#192136] border-2 border-[#d4a74a] p-3 relative shadow-[0_3px_0_#0d121f]">
          <span className="block font-vcr text-[11px] text-amber-300 uppercase tracking-wider mb-1">
            🎓 Le Doyen 404 déclare :
          </span>
          <p className="text-xs sm:text-sm text-slate-100 leading-relaxed font-sans">
            « {quote} »
          </p>
        </div>
      )}
    </div>
  );
}
