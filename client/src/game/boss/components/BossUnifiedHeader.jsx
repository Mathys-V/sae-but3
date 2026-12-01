import { useAudioSettingsStore } from "../../../store/audioSettingsStore.js";
import { formatSpeedrunTime } from "../../../utils/personalRecords.js";

const PHASE_TITLES = {
  1: "Phase 1/4 — Blackjack Truqué (R1.06)",
  2: "Phase 2/4 — Audit sous Sabotage (R3.01)",
  3: "Phase 3/4 — Amphithéâtre Inondé (R5.A.06)",
  4: "Phase 4/4 — Soutenance Ultime (Combat 2D)",
};

function getPlayerHpColor(hp) {
  if (hp > 55) return "bg-emerald-500";
  if (hp > 25) return "bg-amber-400";
  return "bg-rose-500";
}

function getPauseButtonLabel(isMultiplayer, isPaused) {
  if (isMultiplayer) return "⚙️ Menu Co-op";
  return isPaused ? "▶ Reprendre" : "⏸ Pause";
}

export default function BossUnifiedHeader({
  phase,
  bossHp,
  bossMaxHp,
  playerHp,
  playerMaxHp = 100,
  o2 = 100,
  maxO2 = 100,
  ectsCount = 0,
  score = 0,
  elapsedSeconds = 0,
  isMultiplayer = false,
  teammates = [],
  isPaused = false,
  usedCheckpoint = false,
  onQuit,
  onTogglePause,
  onOpenKeys,
}) {
  const { musicEnabled, sfxEnabled, muted, toggleMusic, toggleSfx } =
    useAudioSettingsStore();

  const bossRatio = Math.max(0, Math.min(100, (bossHp / Math.max(1, bossMaxHp)) * 100));
  const playerRatio = Math.max(0, Math.min(100, (playerHp / Math.max(1, playerMaxHp)) * 100));
  const o2Ratio = Math.max(0, Math.min(100, (o2 / Math.max(1, maxO2)) * 100));
  const phaseLabel = PHASE_TITLES[phase] || PHASE_TITLES[1];

  return (
    <div className="space-y-3">
      {/* Barre de contrôles */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onQuit}
            className="pixel-btn-rpg text-xs py-1.5 px-3"
          >
            ← Quitter
          </button>
          <button
            type="button"
            onClick={onTogglePause}
            className="pixel-btn-rpg text-xs py-1.5 px-3"
          >
            {getPauseButtonLabel(isMultiplayer, isPaused)}
          </button>
          <button
            type="button"
            onClick={onOpenKeys}
            className="pixel-btn-rpg text-xs py-1.5 px-3"
          >
            ⌨️ Touches
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {usedCheckpoint && (
            <span className="font-vcr text-[11px] px-2 py-1 bg-[#2b2214] border border-amber-500 text-amber-200">
              🏁 Checkpoint P4
            </span>
          )}
          <span className="font-vcr text-[11px] px-2.5 py-1 bg-[#1e2740] border border-[#64748b] text-slate-100">
            {isMultiplayer ? `👥 Co-op (${teammates.length + 1}j)` : "👤 Solo"}
          </span>
          <button
            type="button"
            onClick={toggleMusic}
            title="Activer / couper la musique"
            className={`pixel-btn-rpg text-xs py-1.5 px-2.5 ${musicEnabled && !muted ? "" : "opacity-55"}`}
          >
            🎵
          </button>
          <button
            type="button"
            onClick={toggleSfx}
            title="Activer / couper les effets sonores"
            className={`pixel-btn-rpg text-xs py-1.5 px-2.5 ${sfxEnabled && !muted ? "" : "opacity-55"}`}
          >
            🔊
          </button>
          <div className="pixel-pill-rpg text-xs py-1 px-2.5">
            <span>⏱️ {formatSpeedrunTime(elapsedSeconds)}</span>
            <span className="text-amber-300/60">|</span>
            <span>🏆 {score} pts</span>
          </div>
        </div>
      </div>

      {/* HUD Unifié : Jauge du Boss + PV Joueur */}
      <div className="pixel-rpg-panel p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-alagard text-xl sm:text-2xl text-amber-200 tracking-wide">
              👑 LE DOYEN 404
            </span>
            <span className="font-vcr text-[11px] px-2 py-0.5 bg-[#2d2240] border border-[#d4a74a] text-amber-100">
              {phaseLabel}
            </span>
          </div>
          <span className="font-vcr text-xs sm:text-sm text-rose-300 font-bold">
            {Math.max(0, Math.round(bossHp))} / {bossMaxHp} PV
          </span>
        </div>

        {/* Barre PV Boss segmentée en 4 phases (25 / 50 / 75 %) */}
        <div className="relative h-5 bg-[#0f1422] border-2 border-[#d4a74a] overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-rose-700 via-red-600 to-amber-500 transition-all duration-300"
            style={{ width: `${bossRatio}%` }}
          />
          <div className="absolute inset-y-0 left-1/4 w-0.5 bg-amber-200/75" />
          <div className="absolute inset-y-0 left-2/4 w-0.5 bg-amber-200/75" />
          <div className="absolute inset-y-0 left-3/4 w-0.5 bg-amber-200/75" />
        </div>

        {/* Ligne État Étudiant (+ Air Phase 3 & ECTS Phase 4) */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2.5 flex-1 min-w-[210px]">
            <span className="font-vcr text-xs text-slate-200 shrink-0">
              ❤️ PV Étudiant :
            </span>
            <div className="flex-1 max-w-xs h-3.5 bg-[#0f1422] border border-[#64748b] overflow-hidden">
              <div
                className={`h-full transition-all duration-200 ${getPlayerHpColor(playerRatio)}`}
                style={{ width: `${playerRatio}%` }}
              />
            </div>
            <span className="font-vcr text-xs font-bold text-slate-100">
              {Math.max(0, Math.round(playerHp))}/{playerMaxHp}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {phase === 3 && (
              <div className="flex items-center gap-2 bg-[#112438] border border-cyan-500/80 px-2.5 py-0.5">
                <span className="font-vcr text-[11px] text-cyan-200">O₂</span>
                <div className="w-20 h-2.5 bg-[#07131f] border border-cyan-700 overflow-hidden">
                  <div
                    className="h-full bg-cyan-400 transition-all duration-150"
                    style={{ width: `${o2Ratio}%` }}
                  />
                </div>
              </div>
            )}

            {phase === 4 && (
              <span
                className={`font-vcr text-xs px-2.5 py-0.5 border ${
                  ectsCount >= 3
                    ? "bg-amber-800 border-amber-300 text-amber-100 animate-pulse"
                    : "bg-[#1a2236] border-[#9e7b36] text-amber-200"
                }`}
              >
                ★ ECTS : {ectsCount} / 3 {ectsCount >= 3 ? "(Super-Tir [E] PRÊT !)" : ""}
              </span>
            )}

            {isMultiplayer &&
              teammates.map((mate) => (
                <span
                  key={mate.id || mate.pseudo}
                  className={`font-vcr text-[11px] px-2 py-0.5 border ${
                    mate.downed
                      ? "bg-rose-950 border-rose-500 text-rose-200"
                      : "bg-[#1a243d] border-[#64748b] text-slate-100"
                  }`}
                >
                  {mate.downed ? "💀" : "🧑‍🎓"} {mate.pseudo} ({Math.max(0, Math.round(mate.hp ?? 100))} PV)
                </span>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
}
