import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ressourcesBUT } from "../data/ressources.js";
import { fetchMyRecordsSummary } from "../services/api.js";
import { useAuthStore } from "../store/authStore.js";
import { clearActiveMultiplayerContext } from "../services/multiplayerSession.js";
import {
  formatSpeedrunTime,
  loadPersonalRecords,
} from "../utils/personalRecords.js";
import {
  computeCursusUnlockStatus,
  loadBossDevUnlock,
  loadDiplomaData,
  loadTierDemoUnlocks,
  setBossDevUnlock,
  setTierDemoUnlock,
} from "../game/boss/bossPersistence.js";

const COURSE_TO_GAME_KEY = {
  "R1.06": "casino",
  "R3.01": "ihm-clash",
  "R5.A.06": "plongee",
};

function resolveNumericMetric(serverVal, localVal) {
  if (typeof serverVal === "number") return serverVal;
  if (typeof localVal === "number") return localVal;
  return null;
}

function formatCourseRecordBadge(courseId, serverSummary, localRecords) {
  const gameKey = COURSE_TO_GAME_KEY[courseId];
  if (!gameKey) return "Aucun record";

  const srv = serverSummary?.[gameKey] || null;
  const loc = localRecords?.[gameKey] || null;
  const rankSuffix = srv?.rank ? ` (#${srv.rank})` : "";

  if (gameKey === "plongee") {
    const bestTime = resolveNumericMetric(srv?.best_time_seconds, loc?.bestTimeSeconds);
    if (bestTime === null) return "Aucun record";
    return `⏱️ Record : ${formatSpeedrunTime(bestTime)}${rankSuffix}`;
  }

  const bestScore = resolveNumericMetric(srv?.best_score, loc?.bestScore);
  if (bestScore === null) return "Aucun record";
  return `🏆 Record : ${bestScore} pts${rankSuffix}`;
}

function DemoUnlockToggleButton({ active, onToggle, title }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className={`font-vcr text-xs px-2.5 py-1 border font-bold cursor-pointer transition ${
        active
          ? "bg-emerald-950/80 text-emerald-200 border-emerald-400 hover:border-emerald-300"
          : "bg-[#1a2236] text-amber-200 border-[#9e7b36] hover:border-amber-400"
      }`}
      title={title}
    >
      {active ? "🔓 Déverrouillé (Démo)" : "🔓 Déverrouiller (Démo)"}
    </button>
  );
}

/**
 * Carte RPG pixel-art d'un jeu jouable dans le catalogue Mes jeux.
 */
function CourseCard({ cours, recordLabel, locked = false, lockReason = "" }) {
  return (
    <div
      className={`pixel-rpg-card relative overflow-hidden p-4 flex flex-col justify-between min-h-[10.5rem] group ${
        locked ? "opacity-80" : ""
      }`}
      style={
        cours.bgImage
          ? {
              backgroundImage: `linear-gradient(to right, rgba(28, 36, 56, 0.86) 0%, rgba(34, 44, 68, 0.62) 60%, rgba(28, 36, 56, 0.38) 100%), url("${cours.bgImage}")`,
              backgroundSize: "cover",
              backgroundPosition: "center",
            }
          : undefined
      }
    >
      {cours.spriteIcon && (
        <div className="absolute top-3 right-3 pointer-events-none transition-transform duration-200 group-hover:scale-110">
          <img
            src={cours.spriteIcon}
            alt={cours.nom}
            className={`w-16 h-16 object-contain pixelated filter drop-shadow-[0_4px_10px_rgba(0,0,0,0.85)] ${
              locked ? "grayscale opacity-70" : ""
            }`}
          />
        </div>
      )}

      <div className="relative z-10 pr-20 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-vcr text-xs font-bold px-2 py-0.5 bg-[#1b2236]/95 text-amber-200 border border-[#b58c3c]">
            {cours.id}
          </span>
          {cours.tag && (
            <span className="font-vcr text-[11px] font-bold tracking-wide uppercase px-2 py-0.5 bg-[#2d2240]/90 text-amber-100 border border-[#cfa349]">
              {cours.tag}
            </span>
          )}
        </div>
        <h3 className="font-alagard text-lg text-amber-100 drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)] group-hover:text-amber-200 transition-colors">
          {cours.nom}
        </h3>
      </div>

      <div className="flex justify-between items-center gap-3 mt-4 pt-3 border-t border-[#b58c3c]/60 -mx-4 -mb-4 px-4 pb-3 bg-[#1d253a]/90 relative z-10">
        <span className="text-xs text-amber-200 font-semibold font-vcr">
          {recordLabel}
        </span>
        {locked ? (
          <span className="pixel-btn-rpg opacity-65 cursor-not-allowed text-xs py-1.5 px-3">
            🔒 {lockReason}
          </span>
        ) : (
          <Link
            to={cours.path}
            state={{ solo: true }}
            onClick={() => clearActiveMultiplayerContext()}
            className="pixel-btn-rpg-gold text-xs sm:text-sm py-1.5 px-3.5"
          >
            <span>▶</span>
            <span>Lancer</span>
          </Link>
        )}
      </div>
    </div>
  );
}

function FinalExamBossSection({
  unlockStatus,
  diplomaData,
  bossRecordLabel,
  onToggleDevUnlock,
}) {
  return (
    <section className="pixel-rpg-panel p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-alagard text-2xl sm:text-3xl text-amber-200 tracking-wide">
            🎓 EXAMEN FINAL — SOUTENANCE DU DIPLÔME
          </h2>
          <p className="text-xs text-slate-300 font-sans mt-0.5">
            Complétez les 3 ressources du cursus ({unlockStatus.completedCount} / {unlockStatus.totalCount}) pour affronter Le Doyen 404 et décrocher le diplôme.
          </p>
        </div>

        <DemoUnlockToggleButton
          active={unlockStatus.devUnlocked}
          onToggle={() => onToggleDevUnlock(!unlockStatus.devUnlocked)}
          title="Déverrouiller ou reverrouiller le Boss Final pour la démonstration"
        />
      </div>

      {/* Les 3 Sceaux de Validation (sans le tutoriel) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {unlockStatus.seals.map((seal) => (
          <div
            key={seal.gameKey}
            className={`px-3 py-2 border flex items-center justify-between gap-2 ${
              seal.completed
                ? "bg-emerald-950/55 border-emerald-500 text-emerald-100"
                : "bg-[#182034] border-[#475569] text-slate-300"
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <img src={seal.icon} alt={seal.name} className="w-7 h-7 object-contain pixelated shrink-0" />
              <div className="truncate">
                <span className="font-vcr text-[11px] text-amber-200 block">{seal.butLabel} • {seal.code}</span>
                <span className="text-xs font-semibold truncate block">{seal.name}</span>
              </div>
            </div>
            <span className="font-vcr text-[11px] shrink-0 font-bold">
              {seal.completed ? "✓ VALIDÉ" : "🔒"}
            </span>
          </div>
        ))}
      </div>

      {/* Carte Principale du Boss Final */}
      <div
        className="pixel-rpg-card relative overflow-hidden p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(24, 30, 48, 0.90) 0%, rgba(30, 36, 58, 0.72) 60%, rgba(24, 30, 48, 0.50) 100%), url("/assets/boss/bg_amphi_boss.png")',
          backgroundSize: "cover",
          backgroundPosition: "center",
        }}
      >
        <div className="flex items-center gap-4">
          <img
            src="/assets/ui/games/icon_boss_final.png"
            alt="Le Doyen 404"
            className="w-16 h-16 object-contain pixelated shrink-0 drop-shadow-[0_4px_10px_rgba(0,0,0,0.85)]"
          />
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-vcr text-xs font-bold px-2 py-0.5 bg-[#241c38] text-amber-200 border border-[#d4a74a]">
                BOSS FINAL
              </span>
              {diplomaData && (
                <span className="font-vcr text-[11px] px-2 py-0.5 bg-amber-800/90 text-amber-100 border border-amber-400">
                  🎓 Diplômé ({diplomaData.mention})
                </span>
              )}
            </div>
            <h3 className="font-alagard text-2xl text-amber-200">
              Le Doyen 404 — Grand Amphithéâtre
            </h3>
            <p className="font-vcr text-xs text-amber-100/90">{bossRecordLabel}</p>
          </div>
        </div>

        <div className="shrink-0">
          {unlockStatus.unlocked ? (
            <Link
              to="/evil/jeux/boss-final"
              state={{ solo: true }}
              onClick={() => clearActiveMultiplayerContext()}
              className="pixel-btn-rpg-gold px-5 py-2.5 text-sm"
            >
              <span>⚔️</span>
              <span>Affronter le Boss</span>
            </Link>
          ) : (
            <span className="pixel-btn-rpg opacity-60 cursor-not-allowed text-xs px-4 py-2.5">
              🔒 Complétez les 3 jeux ({unlockStatus.completedCount}/3)
            </span>
          )}
        </div>
      </div>
    </section>
  );
}

function EvilGames() {
  const { token, isGuest, userId, guestSessionId } = useAuthStore();
  const [serverSummaryState, setServerSummaryState] = useState({
    token: null,
    records: null,
  });
  const [recordTick, setRecordTick] = useState(0);

  const localRecords = useMemo(
    () => loadPersonalRecords(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [userId, isGuest, guestSessionId, recordTick],
  );
  const devUnlocked = useMemo(
    () => loadBossDevUnlock(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [userId, isGuest, guestSessionId, recordTick],
  );
  const tierDemoUnlocks = useMemo(
    () => loadTierDemoUnlocks(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [userId, isGuest, guestSessionId, recordTick],
  );
  const diplomaData = useMemo(
    () => loadDiplomaData(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [userId, isGuest, guestSessionId, recordTick],
  );

  // Uniquement les ressources qui possèdent un vrai jeu jouable
  const jeuxBUT1 = ressourcesBUT.BUT1.filter((c) => Boolean(c.path));
  const jeuxBUT2 = ressourcesBUT.BUT2.filter((c) => Boolean(c.path));
  const jeuxBUT3 = ressourcesBUT.BUT3.filter((c) => Boolean(c.path));

  useEffect(() => {
    document.title = "EvilJV | Mes Jeux";
  }, []);

  useEffect(() => {
    const handleSync = () => setRecordTick((t) => t + 1);
    window.addEventListener("evil-account-progress-synced", handleSync);
    window.addEventListener("evil-personal-record-updated", handleSync);
    window.addEventListener("evil-account-changed", handleSync);
    window.addEventListener("evil-boss-unlock-changed", handleSync);
    window.addEventListener("evil-boss-diploma-updated", handleSync);
    return () => {
      window.removeEventListener("evil-account-progress-synced", handleSync);
      window.removeEventListener("evil-personal-record-updated", handleSync);
      window.removeEventListener("evil-account-changed", handleSync);
      window.removeEventListener("evil-boss-unlock-changed", handleSync);
      window.removeEventListener("evil-boss-diploma-updated", handleSync);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!token || isGuest) return undefined;

    async function loadSummary() {
      const res = await fetchMyRecordsSummary(token);
      if (!cancelled) {
        setServerSummaryState({
          token,
          records: res?.records || null,
        });
      }
    }

    void loadSummary();
    return () => {
      cancelled = true;
    };
  }, [token, isGuest, userId]);

  const serverSummary =
    !isGuest && token && serverSummaryState.token === token
      ? serverSummaryState.records
      : null;

  const cursusStatus = useMemo(
    () =>
      computeCursusUnlockStatus(
        serverSummary,
        localRecords,
        tierDemoUnlocks,
        devUnlocked,
      ),
    [serverSummary, localRecords, tierDemoUnlocks, devUnlocked],
  );
  const bossUnlockStatus = cursusStatus.boss;

  const bossBestScore = resolveNumericMetric(
    serverSummary?.["boss-final"]?.best_score,
    localRecords?.["boss-final"]?.bestScore,
  );
  const bossRecordLabel =
    bossBestScore !== null
      ? `Record : ${bossBestScore} pts`
      : "Aucun record";

  return (
    <main className="space-y-6 pb-8 animate-fade-in">
      {/* Bannière Pixel RPG claire */}
      <div className="pixel-rpg-banner p-6 text-center">
        <h1 className="font-alagard text-4xl sm:text-5xl text-amber-200 tracking-wider">
          Mes jeux
        </h1>
        <p className="text-xs sm:text-sm text-amber-100/85 mt-1 font-vcr">
          Lancez les mini-jeux disponibles du cursus BUT Informatique
        </p>
      </div>

      {/* BUT 1 */}
      <section className="pixel-rpg-panel p-5 space-y-4">
        <h2 className="font-alagard text-2xl sm:text-3xl text-amber-200 tracking-wide">
          BUT 1
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {jeuxBUT1.map((cours) => (
            <CourseCard
              key={cours.id}
              cours={cours}
              recordLabel={formatCourseRecordBadge(cours.id, serverSummary, localRecords)}
            />
          ))}
        </div>
      </section>

      {/* BUT 2 */}
      <section className="pixel-rpg-panel p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-alagard text-2xl sm:text-3xl text-amber-200 tracking-wide">
              BUT 2
            </h2>
            <p className="text-xs text-slate-300 font-sans mt-0.5">
              {cursusStatus.but2NaturallyUnlocked
                ? "✓ Débloqué après validation complète du BUT 1."
                : "Terminez tous les jeux du BUT 1 pour débloquer le BUT 2."}
            </p>
          </div>
          <DemoUnlockToggleButton
            active={cursusStatus.but2Demo}
            onToggle={() => {
              setTierDemoUnlock("but2", !cursusStatus.but2Demo);
              setRecordTick((t) => t + 1);
            }}
            title="Déverrouiller ou reverrouiller le BUT 2 pour la démonstration"
          />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {jeuxBUT2.map((cours) => (
            <CourseCard
              key={cours.id}
              cours={cours}
              recordLabel={formatCourseRecordBadge(cours.id, serverSummary, localRecords)}
              locked={!cursusStatus.but2Unlocked}
              lockReason="Validez le BUT 1"
            />
          ))}
        </div>
      </section>

      {/* BUT 3 */}
      <section className="pixel-rpg-panel p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-alagard text-2xl sm:text-3xl text-amber-200 tracking-wide">
              BUT 3
            </h2>
            <p className="text-xs text-slate-300 font-sans mt-0.5">
              {cursusStatus.but3NaturallyUnlocked
                ? "✓ Débloqué après validation complète des BUT 1 & 2."
                : "Terminez tous les jeux du BUT 2 pour débloquer le BUT 3."}
            </p>
          </div>
          <DemoUnlockToggleButton
            active={cursusStatus.but3Demo}
            onToggle={() => {
              setTierDemoUnlock("but3", !cursusStatus.but3Demo);
              setRecordTick((t) => t + 1);
            }}
            title="Déverrouiller ou reverrouiller le BUT 3 pour la démonstration"
          />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {jeuxBUT3.map((cours) => (
            <CourseCard
              key={cours.id}
              cours={cours}
              recordLabel={formatCourseRecordBadge(cours.id, serverSummary, localRecords)}
              locked={!cursusStatus.but3Unlocked}
              lockReason="Validez le BUT 2"
            />
          ))}
        </div>
      </section>

      <FinalExamBossSection
        unlockStatus={bossUnlockStatus}
        diplomaData={diplomaData}
        bossRecordLabel={bossRecordLabel}
        onToggleDevUnlock={(nextVal) => {
          setBossDevUnlock(nextVal);
          setRecordTick((t) => t + 1);
        }}
      />
    </main>
  );
}

export default EvilGames;
