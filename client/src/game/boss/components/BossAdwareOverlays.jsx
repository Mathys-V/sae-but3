function BlackoutShieldOverlay({ side, onRestore }) {
  if (!side) return null;
  const posClass =
    side === "A"
      ? "top-0 bottom-0 left-0 w-full md:w-1/2"
      : "top-0 bottom-0 right-0 w-full md:w-1/2";

  return (
    <div
      className={`absolute ${posClass} z-20 bg-[#050811]/95 border-2 border-amber-400 flex flex-col items-center justify-center p-5 text-center gap-3`}
    >
      <span className="font-vcr text-xs text-rose-400 uppercase tracking-widest animate-pulse">
        ⚠️ SABOTAGE VIDÉO — INTERFACE {side} COUPÉE
      </span>
      <p className="text-xs text-slate-300 max-w-xs">
        Le Doyen 404 a débranché le vidéoprojecteur de cette maquette.
      </p>
      <button
        type="button"
        onClick={onRestore}
        className="pixel-btn-rpg-gold text-xs py-1.5 px-3"
      >
        ⚡ Rétablir le signal vidéo
      </button>
    </div>
  );
}

function CookieWallOverlay({ visible, onAcceptTrap, onRefuse }) {
  if (!visible) return null;
  return (
    <div className="absolute inset-x-2 bottom-2 z-25 bg-[#121728]/95 border-2 border-amber-400 p-4 shadow-2xl space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <span className="font-vcr text-xs text-amber-300 font-bold">
          🍪 CONSENTEMENT OBLIGATOIRE DU DOYEN (942 PARTENAIRES)
        </span>
      </div>
      <p className="text-xs text-slate-200 leading-snug">
        Pour inspecter les boutons de validation A/B, acceptez le suivi complet de votre navigateur ou trouvez le petit refus discret.
      </p>
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <button
          type="button"
          onClick={onAcceptTrap}
          className="pixel-btn-rpg-gold text-xs sm:text-sm py-2 px-4"
        >
          ✓ TOUT ACCEPTER (RECOMMANDÉ)
        </button>
        <button
          type="button"
          onClick={onRefuse}
          className="text-[11px] font-vcr text-slate-300 underline hover:text-white cursor-pointer px-2 py-1"
        >
          Continuer sans accepter
        </button>
      </div>
    </div>
  );
}

function AdwarePopupWindow({ popup, onClose, onTrap }) {
  return (
    <div
      style={{ top: `${popup.topPct}%`, left: `${popup.leftPct}%` }}
      className={`absolute z-30 w-[260px] sm:w-[295px] bg-[#161c2e] border-2 ${popup.accentBorder} shadow-[6px_6px_0_rgba(0,0,0,0.92)] ${
        popup.moving ? "animate-adware-drift" : ""
      }`}
    >
      <div className={`${popup.headerBg} px-2.5 py-1.5 flex items-center justify-between gap-2 border-b border-black`}>
        <span className="font-vcr text-[11px] text-white font-bold truncate">
          {popup.title}
        </span>
        <button
          type="button"
          onClick={() => onClose(popup.id)}
          aria-label="Fermer le pop-up adware"
          title="Fermer cette fenêtre malveillante"
          className="w-6 h-5 bg-[#0f1422] hover:bg-rose-700 text-white border border-white/70 font-vcr text-xs flex items-center justify-center cursor-pointer shrink-0"
        >
          ✕
        </button>
      </div>

      <div className="p-3 space-y-2 text-center">
        <span className="inline-block font-vcr text-[10px] px-1.5 py-0.5 bg-rose-950 text-rose-200 border border-rose-500">
          {popup.badge}
        </span>
        <p className="font-bold text-xs text-amber-200 leading-tight">
          {popup.headline}
        </p>
        <p className="text-[11px] text-slate-300 leading-snug">{popup.body}</p>
        <button
          type="button"
          onClick={() => onTrap(popup.id)}
          className={`w-full py-1.5 px-2 border-2 font-vcr text-[11px] font-bold cursor-pointer shadow ${popup.ctaClass}`}
        >
          {popup.cta}
        </button>
      </div>
    </div>
  );
}

export default function BossAdwareOverlays({
  popups,
  cookieWall,
  blackoutSide,
  trapWarning,
  onClosePopup,
  onTriggerTrap,
  onDismissCookieWall,
  onRestoreBlackout,
}) {
  return (
    <>
      {trapWarning && (
        <div className="mb-2 px-3 py-1.5 bg-rose-950 border-2 border-rose-400 font-vcr text-xs text-rose-100 text-center animate-pulse">
          {trapWarning}
        </div>
      )}

      <BlackoutShieldOverlay side={blackoutSide} onRestore={onRestoreBlackout} />

      <CookieWallOverlay
        visible={cookieWall}
        onAcceptTrap={() => onTriggerTrap("cookie_wall")}
        onRefuse={onDismissCookieWall}
      />

      {popups.map((popup) => (
        <AdwarePopupWindow
          key={popup.id}
          popup={popup}
          onClose={onClosePopup}
          onTrap={onTriggerTrap}
        />
      ))}
    </>
  );
}
