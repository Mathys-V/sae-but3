import { useEffect, useMemo, useState } from "react";
import { fetchLeaderboard } from "../services/api";
import { useAuthStore } from "../store/authStore";
import {
  formatSpeedrunTime,
  getPersonalRecord,
} from "../utils/personalRecords";

function getCanonicalKey(gameId) {
  const lowered = String(gameId || "").toLowerCase();
  if (lowered.includes("plong") || lowered.includes("odyss")) return "plongee";
  if (
    lowered.includes("ihm") ||
    lowered.includes("oeil") ||
    lowered.includes("critique")
  ) {
    return "ihm-clash";
  }
  if (lowered.includes("casino")) return "casino";
  if (lowered.includes("tuto")) return "tutoriel";
  if (lowered.includes("blackjack")) return "blackjack";
  return lowered;
}

function getRankMedal(rank) {
  if (rank === 1) return "🥇";
  if (rank === 2) return "🥈";
  if (rank === 3) return "🥉";
  return `#${rank}`;
}

function formatPrimaryMetric(rankingMode, score, timeSeconds) {
  if (rankingMode === "time_asc") {
    return `⏱️ ${formatSpeedrunTime(timeSeconds)}`;
  }
  return `${score} pts`;
}

function PersonalBestCard({
  personalBest,
  localRecord,
  rankingMode,
  totalPlayers,
  isGuest,
  pseudo,
}) {
  const hasServerBest = Boolean(personalBest);
  const hasLocalBest = Boolean(
    localRecord &&
      (rankingMode === "time_asc"
        ? typeof localRecord.bestTimeSeconds === "number"
        : typeof localRecord.bestScore === "number"),
  );

  if (!hasServerBest && !hasLocalBest) {
    return (
      <div className="mt-3 rounded-lg border border-slate-700/80 bg-slate-950/80 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
        <span className="text-slate-300 font-semibold">
          ⭐ Mon record personnel
        </span>
        <span className="text-slate-400 italic">
          Aucune partie terminée pour le moment
        </span>
      </div>
    );
  }

  const metricText = hasServerBest
    ? formatPrimaryMetric(
        rankingMode,
        personalBest.score,
        personalBest.time_seconds,
      )
    : formatPrimaryMetric(
        rankingMode,
        localRecord.bestScore ?? 0,
        localRecord.bestTimeSeconds ?? null,
      );

  const secondaryText =
    rankingMode === "time_asc"
      ? `${hasServerBest ? personalBest.score : localRecord.bestScore || 0} pts`
      : null;

  return (
    <div className="mt-3 rounded-lg border border-amber-500/50 bg-amber-950/35 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="text-amber-300 font-bold text-xs uppercase tracking-wide shrink-0">
          ⭐ Mon record
        </span>
        {hasServerBest && personalBest.rank ? (
          <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-amber-900/70 text-amber-200 border border-amber-600/60">
            Rang #{personalBest.rank}
            {totalPlayers > 0 ? ` / ${totalPlayers}` : ""}
          </span>
        ) : (
          <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-600">
            {isGuest ? `${pseudo || "Invité"} (local)` : "Hors classement"}
          </span>
        )}
      </div>

      <div className="flex items-center gap-2 font-mono">
        <span className="text-sm font-bold text-amber-300">{metricText}</span>
        {secondaryText && (
          <span className="text-[11px] text-slate-300">({secondaryText})</span>
        )}
      </div>

      {isGuest && (
        <p className="w-full text-[11px] text-slate-400">
          Connectez-vous avec un compte pour enregistrer votre record dans le classement mondial.
        </p>
      )}
    </div>
  );
}

export default function Leaderboard({
  gameId,
  title = null,
  compact = false,
  refreshKey = 0,
}) {
  const { token, user, isGuest, userId, guestSessionId } = useAuthStore();
  const canonicalKey = getCanonicalKey(gameId);
  const requestKey = `${gameId}|${isGuest ? "guest" : token || "anon"}|${refreshKey}`;

  const [fetched, setFetched] = useState({ key: null, data: null });
  const [recordTick, setRecordTick] = useState(0);

  const localRecord = useMemo(
    () => getPersonalRecord(canonicalKey),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canonicalKey, userId, isGuest, guestSessionId, refreshKey, recordTick],
  );

  useEffect(() => {
    const bump = () => setRecordTick((t) => t + 1);
    window.addEventListener("evil-personal-record-updated", bump);
    window.addEventListener("evil-account-progress-synced", bump);
    window.addEventListener("evil-account-changed", bump);
    return () => {
      window.removeEventListener("evil-personal-record-updated", bump);
      window.removeEventListener("evil-account-progress-synced", bump);
      window.removeEventListener("evil-account-changed", bump);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadScores() {
      let res = null;
      try {
        res = await fetchLeaderboard(gameId, isGuest ? null : token);
      } catch (error) {
        console.error("Erreur lors du chargement des scores :", error);
      }
      if (!cancelled) {
        setFetched({ key: requestKey, data: res });
      }
    }

    void loadScores();
    return () => {
      cancelled = true;
    };
  }, [gameId, token, isGuest, requestKey]);

  const loading = fetched.key !== requestKey;
  const data = loading ? null : fetched.data;

  const rankingMode =
    data?.ranking_mode || (canonicalKey === "plongee" ? "time_asc" : "score_desc");
  const maxRows = compact ? 5 : 10;
  const rows = (data?.scores || []).slice(0, maxRows);
  const displayName = title || data?.game_name || gameId;

  return (
    <div className="bg-slate-900/95 border border-slate-700/90 rounded-xl p-4 shadow-lg">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3 pb-2 border-b border-slate-800">
        <div className="flex items-center gap-2">
          <span className="text-base" aria-hidden="true">🏆</span>
          <h3 className="text-sm sm:text-base font-bold text-slate-100">
            {displayName}
          </h3>
        </div>
        <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-800 text-cyan-300 border border-slate-700">
          {rankingMode === "time_asc" ? "⏱️ Plus rapide" : "🎯 Meilleur score"}
        </span>
      </div>

      {loading ? (
        <p className="text-slate-400 text-xs py-4 text-center">
          Chargement du classement...
        </p>
      ) : rows.length === 0 ? (
        <p className="text-slate-400 text-xs py-4 text-center">
          Aucun score enregistré dans le classement mondial pour ce jeu.
        </p>
      ) : (
        <ul className="space-y-1.5">
          {rows.map((entry) => (
            <li
              key={`${entry.rank}-${entry.pseudo}`}
              className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs sm:text-sm border transition ${
                entry.is_current_user
                  ? "bg-cyan-950/60 border-cyan-500/70 text-white"
                  : "bg-slate-950/75 border-slate-800 text-slate-200"
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-7 text-center font-mono font-bold text-amber-400 shrink-0">
                  {getRankMedal(entry.rank)}
                </span>
                <span className="font-semibold truncate">{entry.pseudo}</span>
                {entry.is_current_user && (
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-cyan-800 text-cyan-100 shrink-0">
                    Vous
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 font-mono shrink-0">
                <span className="font-bold text-emerald-400">
                  {formatPrimaryMetric(
                    rankingMode,
                    entry.score,
                    entry.time_seconds,
                  )}
                </span>
                {rankingMode === "time_asc" && (
                  <span className="text-[11px] text-slate-400 hidden sm:inline">
                    {entry.score} pts
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <PersonalBestCard
        personalBest={data?.personal_best || null}
        localRecord={localRecord}
        rankingMode={rankingMode}
        totalPlayers={data?.total_players || 0}
        isGuest={isGuest}
        pseudo={user}
      />
    </div>
  );
}
