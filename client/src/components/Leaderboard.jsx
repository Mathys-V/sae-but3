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
  if (
    lowered.includes("boss") ||
    lowered.includes("doyen") ||
    lowered.includes("soutenance")
  ) {
    return "boss-final";
  }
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
      <div className="mt-3 border border-[#8e6f33]/70 bg-[#1a2234] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
        <span className="text-amber-100 font-semibold">
          ⭐ Mon record personnel
        </span>
        <span className="text-slate-300 italic">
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

  let secondaryText = null;
  if (rankingMode === "time_asc") {
    const scoreVal = hasServerBest ? personalBest.score : localRecord.bestScore || 0;
    secondaryText = `${scoreVal} pts`;
  }

  return (
    <div className="mt-3 border-2 border-[#c4973f] bg-[#362814]/85 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="text-amber-200 font-bold text-xs uppercase tracking-wide shrink-0">
          ⭐ Mon record
        </span>
        {hasServerBest && personalBest.rank ? (
          <span className="text-[11px] font-mono font-bold px-2 py-0.5 bg-amber-900/80 text-amber-100 border border-amber-500">
            Rang #{personalBest.rank}
            {totalPlayers > 0 ? ` / ${totalPlayers}` : ""}
          </span>
        ) : (
          <span className="text-[11px] font-mono px-2 py-0.5 bg-[#1e273d] text-slate-200 border border-slate-500">
            {isGuest ? `${pseudo || "Invité"} (local)` : "Hors classement"}
          </span>
        )}
      </div>

      <div className="flex items-center gap-2 font-mono">
        <span className="text-sm font-bold text-amber-200">{metricText}</span>
        {secondaryText && (
          <span className="text-[11px] text-amber-100/80">({secondaryText})</span>
        )}
      </div>

      {isGuest && (
        <p className="w-full text-[11px] text-amber-100/75">
          Connectez-vous avec un compte pour enregistrer votre record dans le classement mondial.
        </p>
      )}
    </div>
  );
}

function LeaderboardContent({ loading, rows, rankingMode }) {
  if (loading) {
    return (
      <p className="text-slate-300 text-xs py-4 text-center">
        Chargement du classement...
      </p>
    );
  }
  if (rows.length === 0) {
    return (
      <p className="text-slate-300 text-xs py-4 text-center">
        Aucun score enregistré dans le classement mondial pour ce jeu.
      </p>
    );
  }
  return (
    <ul className="space-y-1.5">
      {rows.map((entry) => (
        <li
          key={`${entry.rank}-${entry.pseudo}`}
          className={`flex items-center justify-between gap-2 px-3 py-2 text-xs sm:text-sm border transition ${
            entry.is_current_user
              ? "bg-amber-950/60 border-amber-400 text-white"
              : "bg-[#1a2235] border-[#435174] text-slate-100"
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-7 text-center font-mono font-bold text-amber-300 shrink-0">
              {getRankMedal(entry.rank)}
            </span>
            <span className="font-semibold truncate">{entry.pseudo}</span>
            {entry.is_current_user && (
              <span className="text-[10px] font-bold px-1.5 py-0.5 bg-amber-700 text-amber-50 shrink-0">
                Vous
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 font-mono shrink-0">
            <span className="font-bold text-emerald-300">
              {formatPrimaryMetric(
                rankingMode,
                entry.score,
                entry.time_seconds,
              )}
            </span>
            {rankingMode === "time_asc" && (
              <span className="text-[11px] text-slate-300 hidden sm:inline">
                {entry.score} pts
              </span>
            )}
          </div>
        </li>
      ))}
    </ul>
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
    <div className="bg-[#21293e]/95 border-2 border-[#b58c3c] p-4 shadow-md">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3 pb-2 border-b border-[#b58c3c]/40">
        <div className="flex items-center gap-2">
          <span className="text-base" aria-hidden="true">🏆</span>
          <h3 className="text-sm sm:text-base font-bold text-amber-100">
            {displayName}
          </h3>
        </div>
        <span className="text-[11px] font-mono px-2 py-0.5 bg-[#192032] text-amber-200 border border-[#9e7b36]">
          {rankingMode === "time_asc" ? "⏱️ Plus rapide" : "🎯 Meilleur score"}
        </span>
      </div>

      <LeaderboardContent
        loading={loading}
        rows={rows}
        rankingMode={rankingMode}
      />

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
