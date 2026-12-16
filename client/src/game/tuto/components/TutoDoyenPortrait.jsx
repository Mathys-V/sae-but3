import { DOYEN_TUTO_FRAMES } from "../tutoStages.js";

/**
 * Affiche une frame accueillante du Doyen 404 depuis doyen_404_tuto_sheet.png (4 frames 96x96).
 */
export default function TutoDoyenPortrait({ frameIndex = 0, compact = false }) {
  const safeIndex = Math.max(0, Math.min(3, Number(frameIndex) || 0));
  const meta = DOYEN_TUTO_FRAMES[safeIndex] || DOYEN_TUTO_FRAMES[0];
  const sizeClass = compact ? "w-16 h-16" : "w-20 h-20 sm:w-24 sm:h-24";
  const posXPercent = (safeIndex / 3) * 100;

  return (
    <div
      className={`shrink-0 p-1.5 bg-[#13192b] border-2 ${meta.borderColor} shadow-[0_4px_0_#0b0f19]`}
    >
      <div
        role="img"
        aria-label={`Le Doyen 404 — ${meta.badge}`}
        className={`${sizeClass} pixelated mx-auto`}
        style={{
          backgroundImage: 'url("/assets/tuto/doyen_404_tuto_sheet.png")',
          backgroundSize: "400% 100%",
          backgroundPosition: `${posXPercent}% 0%`,
          backgroundRepeat: "no-repeat",
        }}
      />
      <span className="block text-center font-vcr text-[10px] text-amber-200 bg-[#0d121f] px-1.5 py-0.5 mt-1 border border-[#9e7b36]/70">
        {meta.badge}
      </span>
    </div>
  );
}
