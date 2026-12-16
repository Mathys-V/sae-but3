// client/src/game/ihm/components/IhmMultiArenaBar.jsx
import { isSprintRound } from "../utils/ihmMultiRules.js";
import { resolveAvatarSrc } from "../../../utils/avatar.js";

/**
 * Bandeau multijoueur discret pour L'Œil Critique :
 * - Affiche les participants, leur score et un indicateur discret de vote (✓ / …)
 * - Alerte Pression d'Audit (6s restantes) et Final Sprint (×1.5)
 * - Bilan comparatif post-manche après révélation serveur
 */
export default function IhmMultiArenaBar({
  players = [],
  votedIds = [],
  scoresMap = {},
  pressureAlert = null,
  revealedRound = null,
  currentRoundIndex = 0,
  myId = "",
}) {
  const isSprint = isSprintRound(currentRoundIndex);

  return (
    <div className="space-y-2 font-sans">
      <div className="rounded-lg border border-slate-800 bg-slate-900/85 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {players.map((p) => {
            const uid = String(p.user_id ?? p.id ?? "");
            const isMe = uid === String(myId);
            const hasVoted = votedIds.includes(uid);
            const score = scoresMap[uid] ?? 0;
            const avatarSrc = resolveAvatarSrc(p.avatar, p.role);
            const fallbackSrc = resolveAvatarSrc(null, p.role);

            return (
              <div
                key={uid}
                className={`flex items-center gap-2 px-2.5 py-1 rounded border text-xs ${
                  isMe
                    ? "bg-slate-800/90 border-amber-500/50 text-slate-100"
                    : "bg-slate-950/60 border-slate-800 text-slate-300"
                }`}
              >
                <img
                  src={avatarSrc}
                  alt=""
                  onError={(e) => {
                    if (e.currentTarget.dataset.fallbackApplied) return;
                    e.currentTarget.dataset.fallbackApplied = "1";
                    e.currentTarget.src = fallbackSrc;
                  }}
                  className="w-5 h-5 pixelated rounded border border-slate-700 bg-slate-900"
                />
                <span className="font-semibold">
                  {p.pseudo}
                  {isMe ? " (Vous)" : ""}
                </span>
                <span className="font-mono text-slate-300 font-semibold">{score} pts</span>
                <span
                  title={hasVoted ? "Réponse verrouillée" : "Réfléchit..."}
                  aria-label={hasVoted ? "Réponse verrouillée" : "Réfléchit"}
                  className={`font-mono text-[11px] font-bold ${
                    hasVoted ? "text-emerald-400" : "text-slate-500"
                  }`}
                >
                  {hasVoted ? "✓" : "…"}
                </span>
              </div>
            );
          })}
        </div>

        {isSprint && (
          <span className="text-[11px] font-mono font-bold px-2.5 py-0.5 rounded bg-purple-950/80 border border-purple-700/80 text-purple-200">
            🏁 FINAL SPRINT ×1.5
          </span>
        )}
      </div>

      {pressureAlert && (
        <div className="p-2.5 rounded border-2 border-amber-500 bg-amber-950/85 text-amber-100 text-xs font-mono flex items-center justify-between gap-2 animate-pulse">
          <span>
            ⚡ <strong>PRESSION D&apos;AUDIT</strong> déclenchée par{" "}
            <strong className="text-white">{pressureAlert.triggeredBy}</strong> (+
            {pressureAlert.firstEyeBonus} pts Premier Œil) — chrono réduit à 6s !
          </span>
        </div>
      )}

      {revealedRound && (
        <div className="p-2.5 rounded border border-cyan-600/70 bg-cyan-950/40 text-xs font-mono space-y-1.5">
          <div className="text-cyan-300 font-bold uppercase">
            📊 Bilan de la manche {revealedRound.roundIndex + 1} :
          </div>
          <div className="flex flex-wrap gap-2">
            {(revealedRound.answers || []).map((ans) => (
              <span
                key={ans.id}
                className={`px-2 py-0.5 rounded border ${
                  ans.isCorrect
                    ? "bg-emerald-950/80 border-emerald-600 text-emerald-200"
                    : "bg-rose-950/80 border-rose-600 text-rose-200"
                }`}
              >
                {ans.pseudo} : {ans.isTimeout ? "⏱️" : ans.choice}{" "}
                {ans.scoreDelta >= 0 ? `+${ans.scoreDelta}` : ans.scoreDelta} pts
                {ans.firstEyeBonus > 0 ? " ⚡1er" : ""}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
