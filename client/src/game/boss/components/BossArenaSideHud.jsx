import { useAudioSettingsStore } from "../../../store/audioSettingsStore.js";
import { formatKeyLabel, useKeybindingsStore } from "../../../store/keybindingsStore.js";
import { formatSpeedrunTime } from "../../../utils/personalRecords.js";
import { getBossMultiScaling } from "../bossMultiConfig.js";

const PHASE_META = {
  1: { frame: 0, label: "Phase 1/4 • Blackjack" },
  2: { frame: 1, label: "Phase 2/4 • Audit IHM" },
  3: { frame: 2, label: "Phase 3/4 • Amphi Inondé" },
  4: { frame: 3, label: "Phase 4/4 • Ultime" },
};

function getPlayerHpColor(hp) {
  if (hp > 55) return "bg-emerald-500";
  if (hp > 25) return "bg-amber-400";
  return "bg-rose-500";
}

function getPauseButtonText(isMultiplayer, isPaused) {
  if (isMultiplayer) return "⚙️ Co-op";
  return isPaused ? "▶ Reprendre" : "⏸ Pause";
}

function BossResourceGauge({ phase, o2Ratio, ectsCount, scaling }) {
  if (phase === 1 || phase === 2) {
    const objectiveText =
      phase === 1
        ? `🃏 Brisez ${scaling.phase1RequiredSeals} Sceaux Statistiques`
        : `👁️ Validez ${scaling.phase2RequiredValidations} Audits sous Adware`;
    return (
      <div className="bg-[#182136] border border-[#9e7b36] px-2 py-1.5 font-vcr text-[10px] text-amber-200 text-center">
        {objectiveText}
      </div>
    );
  }

  if (phase === 3) {
    return (
      <div className="bg-[#112438] border border-cyan-500/80 px-2 py-1.5 space-y-1">
        <div className="flex items-center justify-between font-vcr text-[10px] text-cyan-200">
          <span>🫧 OXYGÈNE</span>
          <span>{Math.round(o2Ratio)}%</span>
        </div>
        <div className="w-full h-2 bg-[#07131f] border border-cyan-700 overflow-hidden">
          <div
            className="h-full bg-cyan-400 transition-all duration-150"
            style={{ width: `${o2Ratio}%` }}
          />
        </div>
      </div>
    );
  }

  return (
    <div
      className={`px-2 py-1.5 border font-vcr text-[11px] flex items-center justify-between ${
        ectsCount >= 3
          ? "bg-amber-800 border-amber-300 text-amber-100 animate-pulse"
          : "bg-[#1a2236] border-[#9e7b36] text-amber-200"
      }`}
    >
      <span>★ ECTS</span>
      <span>{ectsCount} / 3 {ectsCount >= 3 ? "[PRÊT]" : ""}</span>
    </div>
  );
}

function PhaseControlsLegend({ phase, moveSummary, jumpSummary, dashSummary, shootSummary, specialSummary }) {
  if (phase === 1) {
    return (
      <div className="bg-[#151c2e] border border-[#475569] p-2 space-y-1 font-vcr text-[10px] text-slate-200">
        <div className="text-amber-300 uppercase tracking-wider pb-0.5 border-b border-[#33415c]">
          Règles Phase 1
        </div>
        <p className="leading-snug text-slate-300">Tirez ou restez ≤ 21. Double ou Blackjack = 2 Sceaux !</p>
      </div>
    );
  }

  if (phase === 2) {
    return (
      <div className="bg-[#151c2e] border border-[#475569] p-2 space-y-1 font-vcr text-[10px] text-slate-200">
        <div className="text-amber-300 uppercase tracking-wider pb-0.5 border-b border-[#33415c]">
          Anti-Adware
        </div>
        <p className="leading-snug text-slate-300">Fermez uniquement via [✕] ! Évitez les faux boutons pièges.</p>
      </div>
    );
  }

  return (
    <div className="bg-[#151c2e] border border-[#475569] p-2 space-y-1 font-vcr text-[10px] text-slate-200">
      <div className="text-amber-300 uppercase tracking-wider pb-0.5 border-b border-[#33415c]">
        Commandes
      </div>
      <div className="flex justify-between"><span>🏃 Bouger</span><span className="text-amber-200">{moveSummary}</span></div>
      <div className="flex justify-between"><span>🦘 Sauter (x2)</span><span className="text-amber-200">{jumpSummary}</span></div>
      <div className="flex justify-between"><span>💨 Dash</span><span className="text-amber-200">{dashSummary}</span></div>
      <div className="flex justify-between"><span>⚡ Tir / Parer</span><span className="text-amber-200">{shootSummary}</span></div>
      <div className="flex justify-between"><span>★ Super ECTS</span><span className="text-amber-200">{specialSummary}</span></div>
    </div>
  );
}

/**
 * Panneau HUD latéral droit unifié pour les 4 Phases du Boss Final (tout visible sur un écran).
 */
export default function BossArenaSideHud({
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
  const bossBindings = useKeybindingsStore((s) => s.bindings.boss);
  const generalBindings = useKeybindingsStore((s) => s.bindings.general);

  const bossRatio = Math.max(0, Math.min(100, (bossHp / Math.max(1, bossMaxHp)) * 100));
  const playerRatio = Math.max(0, Math.min(100, (playerHp / Math.max(1, playerMaxHp)) * 100));
  const o2Ratio = Math.max(0, Math.min(100, (o2 / Math.max(1, maxO2)) * 100));
  const meta = PHASE_META[phase] || PHASE_META[1];
  const playerCount = isMultiplayer ? Math.max(2, 1 + teammates.length) : 1;
  const scaling = getBossMultiScaling(playerCount);

  const moveSummary = `${formatKeyLabel(generalBindings?.moveLeft?.primary)}/${formatKeyLabel(generalBindings?.moveRight?.primary)}`;
  const jumpSummary = formatKeyLabel(bossBindings?.jump?.primary);
  const dashSummary = formatKeyLabel(bossBindings?.dash?.primary);
  const shootSummary = formatKeyLabel(bossBindings?.shoot?.primary);
  const specialSummary = formatKeyLabel(bossBindings?.special?.primary);

  return (
    <aside className="boss-arena-side-hud pixel-rpg-panel p-3 text-slate-100">
      {/* 1. BOSS STATUS */}
      <div className="space-y-2">
        <div className="flex items-center gap-2 border-b border-[#b58c3c]/40 pb-2">
          <div
            aria-hidden="true"
            className="w-10 h-10 shrink-0 pixelated border border-[#d4a74a] bg-[#141a2b]"
            style={{
              backgroundImage: 'url("/assets/boss/doyen_404_sheet.png")',
              backgroundRepeat: "no-repeat",
              backgroundSize: "500% 100%",
              backgroundPosition: `${meta.frame * 25}% 0%`,
            }}
          />
          <div className="min-w-0">
            <h2 className="font-alagard text-lg text-amber-200 leading-none truncate">
              LE DOYEN 404
            </h2>
            <span className="font-vcr text-[10px] text-amber-300/90 block mt-0.5">
              {meta.label}
            </span>
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between font-vcr text-[10px]">
            <span className="text-slate-300">PV BOSS</span>
            <span className="text-rose-300 font-bold">
              {Math.max(0, Math.round(bossHp))} / {bossMaxHp}
            </span>
          </div>
          <div className="relative h-3.5 bg-[#0f1422] border-2 border-[#d4a74a] overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-rose-700 via-red-600 to-amber-500 transition-all duration-300"
              style={{ width: `${bossRatio}%` }}
            />
            <div className="absolute inset-y-0 left-1/4 w-0.5 bg-amber-200/75" />
            <div className="absolute inset-y-0 left-2/4 w-0.5 bg-amber-200/75" />
            <div className="absolute inset-y-0 left-3/4 w-0.5 bg-amber-200/75" />
          </div>
        </div>
      </div>

      {/* 2. STUDENT & CO-OP */}
      <div className="space-y-2 border-t border-[#b58c3c]/35 pt-2">
        <div className="space-y-1">
          <div className="flex items-center justify-between font-vcr text-[10px]">
            <span className="text-slate-200">❤️ ÉTUDIANT</span>
            <span className="font-bold">
              {Math.max(0, Math.round(playerHp))}/{playerMaxHp}
            </span>
          </div>
          <div className="w-full h-3 bg-[#0f1422] border border-[#64748b] overflow-hidden">
            <div
              className={`h-full transition-all duration-200 ${getPlayerHpColor(playerRatio)}`}
              style={{ width: `${playerRatio}%` }}
            />
          </div>
        </div>

        <BossResourceGauge
          phase={phase}
          o2Ratio={o2Ratio}
          ectsCount={ectsCount}
          scaling={scaling}
        />

        {isMultiplayer && teammates.length > 0 && (
          <div className="space-y-1">
            {teammates.map((mate) => (
              <div
                key={mate.id || mate.pseudo}
                className={`font-vcr text-[10px] px-2 py-0.5 border flex justify-between ${
                  mate.downed
                    ? "bg-rose-950 border-rose-500 text-rose-200"
                    : "bg-[#1a243d] border-[#64748b] text-slate-100"
                }`}
              >
                <span className="truncate">{mate.downed ? "💀" : "🧑‍🎓"} {mate.pseudo}</span>
                <span>{Math.max(0, Math.round(mate.hp ?? 100))}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. CHRONO & SCORE */}
      <div className="bg-[#141a2b] border border-[#9e7b36] px-2.5 py-1.5 flex items-center justify-between font-vcr text-[11px]">
        <span className="text-amber-200">⏱️ {formatSpeedrunTime(elapsedSeconds)}</span>
        <span className="text-emerald-300 font-bold">🏆 {score}</span>
      </div>

      {usedCheckpoint && (
        <div className="text-center font-vcr text-[10px] py-0.5 bg-[#2b2214] border border-amber-500 text-amber-200">
          🏁 Checkpoint P4 (+30s)
        </div>
      )}

      {/* 4. COMMANDES CONTEXTUELLES */}
      <PhaseControlsLegend
        phase={phase}
        moveSummary={moveSummary}
        jumpSummary={jumpSummary}
        dashSummary={dashSummary}
        shootSummary={shootSummary}
        specialSummary={specialSummary}
      />

      {/* 5. ACTIONS RAPIDES */}
      <div className="space-y-1.5 pt-1 border-t border-[#b58c3c]/35">
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onTogglePause}
            className="pixel-btn-rpg text-[11px] py-1 px-2"
          >
            {getPauseButtonText(isMultiplayer, isPaused)}
          </button>
          <button
            type="button"
            onClick={onOpenKeys}
            className="pixel-btn-rpg text-[11px] py-1 px-2"
          >
            ⌨️ Touches
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggleMusic}
            title="Musique"
            className={`pixel-btn-rpg text-[11px] py-1 px-2 ${musicEnabled && !muted ? "" : "opacity-55"}`}
          >
            🎵
          </button>
          <button
            type="button"
            onClick={toggleSfx}
            title="Effets sonores"
            className={`pixel-btn-rpg text-[11px] py-1 px-2 ${sfxEnabled && !muted ? "" : "opacity-55"}`}
          >
            🔊
          </button>
          <button
            type="button"
            onClick={onQuit}
            className="pixel-btn-rpg-crimson flex-1 text-[11px] py-1 px-2"
          >
            ← Quitter
          </button>
        </div>
      </div>
    </aside>
  );
}
