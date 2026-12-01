import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ressourcesBUT } from "../data/ressources.js";
import { fetchMyRecordsSummary } from "../services/api.js";
import { useAuthStore } from "../store/authStore.js";
import {
  formatSpeedrunTime,
  loadPersonalRecords,
} from "../utils/personalRecords.js";

const COURSE_TO_GAME_KEY = {
  "R1.06": "casino",
  "R3.01": "ihm-clash",
  "R5.A.06": "plongee",
};

function formatCourseRecordBadge(courseId, serverSummary, localRecords) {
  const gameKey = COURSE_TO_GAME_KEY[courseId];
  if (!gameKey) return "Aucun record";

  const srv = serverSummary?.[gameKey] || null;
  const loc = localRecords?.[gameKey] || null;

  if (gameKey === "plongee") {
    const bestTime =
      typeof srv?.best_time_seconds === "number"
        ? srv.best_time_seconds
        : typeof loc?.bestTimeSeconds === "number"
          ? loc.bestTimeSeconds
          : null;
    if (bestTime === null) return "Aucun record";
    const rankSuffix = srv?.rank ? ` (#${srv.rank})` : "";
    return `⏱️ Record : ${formatSpeedrunTime(bestTime)}${rankSuffix}`;
  }

  const bestScore =
    typeof srv?.best_score === "number"
      ? srv.best_score
      : typeof loc?.bestScore === "number"
        ? loc.bestScore
        : null;
  if (bestScore === null) return "Aucun record";
  const rankSuffix = srv?.rank ? ` (#${srv.rank})` : "";
  return `🏆 Record : ${bestScore} pts${rankSuffix}`;
}

/**
 * Carte RPG pixel-art d'un jeu jouable dans le catalogue Mes jeux.
 */
function CourseCard({ cours, recordLabel }) {
  return (
    <div
      className="pixel-rpg-card relative overflow-hidden p-4 flex flex-col justify-between min-h-[10.5rem] group"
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
            className="w-16 h-16 object-contain pixelated filter drop-shadow-[0_4px_10px_rgba(0,0,0,0.85)]"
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
        <h3 className="font-bold text-base text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)] group-hover:text-amber-200 transition-colors">
          {cours.nom}
        </h3>
      </div>

      <div className="flex justify-between items-center gap-3 mt-4 pt-3 border-t border-[#b58c3c]/60 -mx-4 -mb-4 px-4 pb-3 bg-[#1d253a]/90 relative z-10">
        <span className="text-xs text-amber-200 font-semibold font-vcr">
          {recordLabel}
        </span>
        <Link to={cours.path} className="pixel-btn-rpg-gold text-xs sm:text-sm py-1.5 px-3.5">
          <span>▶</span>
          <span>Lancer</span>
        </Link>
      </div>
    </div>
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
    return () => {
      window.removeEventListener("evil-account-progress-synced", handleSync);
      window.removeEventListener("evil-personal-record-updated", handleSync);
      window.removeEventListener("evil-account-changed", handleSync);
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
          BUT 1 : Ressources jouables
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

      {/* BUT 2 - Badge Déverrouillé (Dev) conservé */}
      <section className="pixel-rpg-panel p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-alagard text-2xl sm:text-3xl text-amber-200 tracking-wide">
            BUT 2 : Ressources jouables
          </h2>
          <span className="font-vcr text-xs px-2.5 py-1 bg-amber-900/75 text-amber-200 border border-amber-400 font-bold">
            🔓 Déverrouillé (Dev)
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {jeuxBUT2.map((cours) => (
            <CourseCard
              key={cours.id}
              cours={cours}
              recordLabel={formatCourseRecordBadge(cours.id, serverSummary, localRecords)}
            />
          ))}
        </div>
      </section>

      {/* BUT 3 - Badge Déverrouillé (Dev) conservé */}
      <section className="pixel-rpg-panel p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-alagard text-2xl sm:text-3xl text-amber-200 tracking-wide">
            BUT 3 : Ressources jouables
          </h2>
          <span className="font-vcr text-xs px-2.5 py-1 bg-emerald-900/75 text-emerald-200 border border-emerald-400 font-bold">
            🔓 Déverrouillé (Dev)
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {jeuxBUT3.map((cours) => (
            <CourseCard
              key={cours.id}
              cours={cours}
              recordLabel={formatCourseRecordBadge(cours.id, serverSummary, localRecords)}
            />
          ))}
        </div>
      </section>
    </main>
  );
}

export default EvilGames;
