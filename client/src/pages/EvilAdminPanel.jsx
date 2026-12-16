import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuthStore } from "../store/authStore";
import { confirmDialog } from "../store/dialogStore";
import {
  changeUserRole,
  fetchAdminGameStats,
  fetchAdminOverviewStats,
  fetchAdminRetentionStats,
  fetchAdminUsers,
  toggleUserBan,
} from "../services/api";

function getAbandonRateColor(rate) {
  if (rate < 25) return "text-emerald-400";
  if (rate < 40) return "text-amber-400";
  return "text-rose-400";
}

function getHourlyBarClass(isPeak, sessionCount) {
  if (isPeak) return "bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.55)]";
  if (sessionCount > 0) return "bg-cyan-500 group-hover:bg-cyan-400";
  return "bg-slate-800";
}

function getGameHealthBadge(totalPlayed, healthStatus) {
  if (totalPlayed === 0) {
    return {
      text: "En attente",
      className: "bg-slate-800 text-slate-300 border border-slate-700",
    };
  }
  if (healthStatus === "healthy") {
    return {
      text: "Rétention optimale",
      className: "bg-emerald-950 text-emerald-300 border border-emerald-700",
    };
  }
  if (healthStatus === "warning") {
    return {
      text: "Frustration modérée",
      className: "bg-amber-950 text-amber-300 border border-amber-700",
    };
  }
  return {
    text: "Friction critique",
    className: "bg-rose-950 text-rose-300 border border-rose-700",
  };
}

function getGameRateColor(totalPlayed, rate) {
  if (totalPlayed === 0) return "text-slate-400";
  return getAbandonRateColor(rate);
}

function KpiCard({ label, value, subtitle, accentBorder, valueColor = "text-white" }) {
  return (
    <div
      className={`bg-slate-900 border border-slate-800 border-l-4 ${accentBorder} rounded-xl p-4 flex flex-col justify-between`}
    >
      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
        {label}
      </span>
      <span className={`text-2xl sm:text-3xl font-black mt-1.5 ${valueColor}`}>
        {value}
      </span>
      {subtitle && <span className="text-xs text-slate-400 mt-1">{subtitle}</span>}
    </div>
  );
}

function GameStatCard({ game }) {
  const badge = getGameHealthBadge(game.total_played, game.health_status);
  const rateColor = getGameRateColor(game.total_played, game.abandon_rate);
  const completionPercent =
    game.total_played > 0
      ? Math.round((game.completed / game.total_played) * 100)
      : 0;

  return (
    <div className="bg-slate-900 border border-slate-700/80 rounded-xl p-4 flex flex-col justify-between gap-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-bold text-white text-sm">{game.game_name}</h3>
          <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
            <span className="text-[11px] bg-slate-800 text-slate-200 border border-slate-700 px-2 py-0.5 rounded font-semibold uppercase">
              {game.difficulty}
            </span>
            <span className={`text-[11px] px-2 py-0.5 rounded font-semibold ${badge.className}`}>
              {badge.text}
            </span>
          </div>
        </div>
        <div className="text-right shrink-0">
          <div className="text-[11px] text-slate-400">Abandon</div>
          <div className={`text-xl font-black ${rateColor}`}>
            {game.total_played > 0 ? `${game.abandon_rate}%` : "--"}
          </div>
        </div>
      </div>

      <div>
        <div className="flex justify-between text-xs text-slate-300 mb-1.5">
          <span>Terminées : <strong className="text-emerald-300">{game.completed}</strong></span>
          <span>Abandons : <strong className="text-rose-300">{game.abandoned}</strong></span>
        </div>
        <div className="h-2.5 w-full bg-slate-800 rounded-full overflow-hidden">
          {game.total_played > 0 && (
            <div
              className="bg-emerald-500 h-full transition-all"
              style={{ width: `${completionPercent}%` }}
              title={`Complétion : ${completionPercent}%`}
            />
          )}
        </div>
      </div>

      <div className="pt-2.5 border-t border-slate-800 grid grid-cols-3 gap-2 text-center text-xs">
        <div>
          <div className="text-slate-400 text-[11px]">Parties</div>
          <div className="font-bold text-white mt-0.5">{game.total_played}</div>
        </div>
        <div>
          <div className="text-slate-400 text-[11px]">Durée moy.</div>
          <div className="font-bold text-cyan-300 mt-0.5">
            {game.avg_time_seconds > 0 ? `${game.avg_time_seconds}s` : "--"}
          </div>
        </div>
        <div>
          <div className="text-slate-400 text-[11px]">Record</div>
          <div className="font-bold text-amber-300 mt-0.5">
            {game.high_score > 0 ? game.high_score : "--"}
          </div>
        </div>
      </div>
    </div>
  );
}

function UsersTableBody({
  loadingUsers,
  usersCount,
  filteredUsers,
  currentUser,
  actionLoadingId,
  onToggleBan,
  onChangeRole,
}) {
  if (loadingUsers && usersCount === 0) {
    return (
      <tr>
        <td colSpan="6" className="py-10 text-center text-slate-300">
          Chargement des comptes...
        </td>
      </tr>
    );
  }

  if (filteredUsers.length === 0) {
    return (
      <tr>
        <td colSpan="6" className="py-10 text-center text-slate-400">
          Aucun compte ne correspond à ces filtres.
        </td>
      </tr>
    );
  }

  return filteredUsers.map((u) => {
    const isCurrentAdmin = u.pseudo === currentUser;
    const isBusy = actionLoadingId === u.user_id;

    return (
      <tr
        key={u.user_id}
        className={`odd:bg-slate-900/80 even:bg-slate-950/75 hover:bg-slate-800/75 transition ${
          u.banned_flag ? "!bg-rose-950/35" : ""
        }`}
      >
        <td className="py-3 px-4">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs text-slate-400">#{u.user_id}</span>
            <span className="font-bold text-white">{u.pseudo}</span>
            {isCurrentAdmin && (
              <span className="text-[10px] font-bold bg-cyan-900 text-cyan-100 border border-cyan-600 px-1.5 py-0.5 rounded">
                Vous
              </span>
            )}
          </div>
          <div className="text-xs text-slate-400 mt-0.5">{u.email}</div>
        </td>

        <td className="py-3 px-4">
          {u.role === "admin" ? (
            <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-md bg-amber-950 text-amber-200 border border-amber-700">
              ⭐ Admin
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-md bg-slate-800 text-slate-200 border border-slate-700">
              🎮 Joueur
            </span>
          )}
        </td>

        <td className="py-3 px-4">
          {u.banned_flag ? (
            <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-md bg-rose-950 text-rose-200 border border-rose-700">
              🔴 Banni
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-md bg-emerald-950 text-emerald-200 border border-emerald-700">
              🟢 Actif
            </span>
          )}
        </td>

        <td className="py-3 px-4 text-xs text-slate-300 whitespace-nowrap">
          {u.last_login
            ? new Date(u.last_login).toLocaleString("fr-FR", {
                dateStyle: "short",
                timeStyle: "short",
              })
            : "Jamais connecté"}
        </td>

        <td className="py-3 px-4 text-right whitespace-nowrap">
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={isCurrentAdmin || isBusy}
              onClick={() => onToggleBan(u)}
              className={`px-3 py-1.5 text-xs font-bold rounded-md transition disabled:opacity-35 disabled:cursor-not-allowed ${
                u.banned_flag
                  ? "bg-emerald-700 hover:bg-emerald-600 text-white"
                  : "bg-rose-700 hover:bg-rose-600 text-white"
              }`}
            >
              {u.banned_flag ? "Débannir" : "Bannir"}
            </button>
            <button
              type="button"
              disabled={isCurrentAdmin || isBusy}
              onClick={() => onChangeRole(u)}
              className="px-3 py-1.5 text-xs font-semibold rounded-md bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-600 transition disabled:opacity-35 disabled:cursor-not-allowed"
            >
              {u.role === "admin" ? "Rétrograder" : "Promouvoir"}
            </button>
          </div>
        </td>
      </tr>
    );
  });
}

function AdminModerationTab({
  modStats,
  errorUsers,
  setErrorUsers,
  searchQuery,
  setSearchQuery,
  filterRole,
  setFilterRole,
  filterStatus,
  setFilterStatus,
  users,
  loadingUsers,
  filteredUsers,
  user,
  actionLoadingId,
  handleToggleBan,
  handleChangeRole,
}) {
  return (
    <section className="space-y-5">
      {/* 4 KPIs compacts & lisibles */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard
          label="Total joueurs"
          value={modStats.total}
          accentBorder="border-l-slate-400"
        />
        <KpiCard
          label="Comptes actifs"
          value={modStats.active}
          accentBorder="border-l-emerald-500"
          valueColor="text-emerald-400"
        />
        <KpiCard
          label="Comptes bannis"
          value={modStats.banned}
          accentBorder="border-l-rose-500"
          valueColor="text-rose-400"
        />
        <KpiCard
          label="Administrateurs"
          value={modStats.admins}
          accentBorder="border-l-amber-400"
          valueColor="text-amber-300"
        />
      </div>

      {errorUsers && (
        <div className="bg-rose-950 border border-rose-600 text-rose-100 px-4 py-3 rounded-xl text-sm flex items-center justify-between">
          <span>⚠️ {errorUsers}</span>
          <button
            type="button"
            onClick={() => setErrorUsers("")}
            className="text-rose-200 hover:text-white font-bold px-2"
          >
            ✕
          </button>
        </div>
      )}

      {/* Carte unifiée : Filtres + Tableau des utilisateurs */}
      <div className="bg-slate-900 border border-slate-700/90 rounded-xl overflow-hidden shadow-lg">
        <div className="p-4 border-b border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-slate-950/60">
          <div className="flex items-center gap-2.5">
            <h2 className="text-base font-bold text-white">
              🛡️ Comptes & Modération
            </h2>
            <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
              {filteredUsers.length} / {users.length}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <input
              type="text"
              placeholder="🔍 Pseudo ou email..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full sm:w-60 bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-cyan-500"
            />
            <select
              aria-label="Filtrer par rôle"
              value={filterRole}
              onChange={(e) => setFilterRole(e.target.value)}
              className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-100 focus:outline-none focus:border-cyan-500"
            >
              <option value="all">Tous les rôles</option>
              <option value="player">Joueurs</option>
              <option value="admin">Admins</option>
            </select>
            <select
              aria-label="Filtrer par statut"
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-100 focus:outline-none focus:border-cyan-500"
            >
              <option value="all">Tous les statuts</option>
              <option value="active">Actifs</option>
              <option value="banned">Bannis</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-200">
            <thead className="bg-slate-950 text-xs uppercase text-slate-300 border-b border-slate-800">
              <tr>
                <th className="py-3 px-4">Compte</th>
                <th className="py-3 px-4">Rôle</th>
                <th className="py-3 px-4">Statut</th>
                <th className="py-3 px-4">Dernière connexion</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              <UsersTableBody
                loadingUsers={loadingUsers}
                usersCount={users.length}
                filteredUsers={filteredUsers}
                currentUser={user}
                actionLoadingId={actionLoadingId}
                onToggleBan={handleToggleBan}
                onChangeRole={handleChangeRole}
              />
            </tbody>
          </table>
        </div>
      </div>

      {/* Note discrète pour le futur module chat */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
        <span>💬 Modération du chat en direct : module réseau prêt à être connecté.</span>
        <span className="px-2 py-0.5 rounded bg-amber-950 text-amber-300 border border-amber-800 font-semibold">
          En attente Socket.IO
        </span>
      </div>
    </section>
  );
}

function AdminStatsTab({
  errorStats,
  setErrorStats,
  overviewStats,
  retentionStats,
  gameStats,
}) {
  const hourlyBars = retentionStats?.hourly_activity || [];
  const maxHourlyCount = Math.max(
    1,
    ...hourlyBars.map((h) => h.session_count || 0),
  );

  const totalHoursLabel = retentionStats
    ? `${retentionStats.total_time_played_hours} h`
    : "--";

  return (
    <section className="space-y-5">
      {errorStats && (
        <div className="bg-rose-950 border border-rose-600 text-rose-100 px-4 py-3 rounded-xl text-sm flex items-center justify-between">
          <span>⚠️ {errorStats}</span>
          <button
            type="button"
            onClick={() => setErrorStats("")}
            className="text-rose-200 hover:text-white font-bold px-2"
          >
            ✕
          </button>
        </div>
      )}

      {/* 4 KPIs Rétention */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard
          label="Durée moy. / session"
          value={overviewStats ? `${overviewStats.avg_session_duration_minutes} min` : "--"}
          subtitle={`Total : ${totalHoursLabel}`}
          accentBorder="border-l-cyan-400"
          valueColor="text-cyan-300"
        />
        <KpiCard
          label="Taux d'abandon"
          value={overviewStats ? `${overviewStats.global_abandon_rate} %` : "--"}
          subtitle={
            overviewStats && overviewStats.global_abandon_rate < 25
              ? "Engagement sain"
              : "Friction détectée"
          }
          accentBorder="border-l-rose-500"
          valueColor={getAbandonRateColor(overviewStats?.global_abandon_rate || 0)}
        />
        <KpiCard
          label="Parties aujourd'hui"
          value={overviewStats ? overviewStats.sessions_today : "--"}
          subtitle={`Sur ${overviewStats ? overviewStats.total_sessions : 0} parties au total`}
          accentBorder="border-l-violet-400"
          valueColor="text-violet-300"
        />
        <KpiCard
          label="Taux de rétention"
          value={overviewStats ? `${overviewStats.retention_rate} %` : "--"}
          subtitle="Comptes revenus jouer"
          accentBorder="border-l-emerald-400"
          valueColor="text-emerald-400"
        />
      </div>

      {/* Statistiques par mini-jeu */}
      <div className="bg-slate-950/75 border border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-white">
              🎯 Rétention & complétion par mini-jeu
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Suivi des parties terminées, abandons et records par jeu.
            </p>
          </div>
          <span className="text-xs font-mono px-2.5 py-1 rounded bg-slate-900 text-slate-300 border border-slate-700">
            {gameStats.length} jeux suivis
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {gameStats.map((game) => (
            <GameStatCard key={game.game_id} game={game} />
          ))}
        </div>
      </div>

      {/* Affluence horaire + Typologie abandons */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-slate-950/75 border border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-white">
                🕒 Affluence horaire (24h)
              </h3>
              <p className="text-xs text-slate-400">
                Nombre de parties lancées par heure de la journée.
              </p>
            </div>
            {retentionStats && (
              <span className="text-xs bg-rose-950 text-rose-200 border border-rose-700 px-2.5 py-1 rounded font-bold">
                Pic : {retentionStats.peak_hour}h
              </span>
            )}
          </div>

          <div className="h-44 flex items-end gap-1 sm:gap-1.5 pt-6 pb-2 px-3 bg-slate-900 border border-slate-800 rounded-lg">
            {hourlyBars.map((h) => {
              const heightPercent =
                maxHourlyCount > 0
                  ? Math.max(8, Math.round((h.session_count / maxHourlyCount) * 100))
                  : 8;
              const isPeak = h.session_count === maxHourlyCount && maxHourlyCount > 0;

              return (
                <div
                  key={h.hour}
                  className="flex-1 flex flex-col items-center justify-end h-full group relative"
                >
                  <div className="absolute -top-7 hidden group-hover:flex bg-slate-950 border border-slate-600 text-white text-[11px] px-2 py-0.5 rounded shadow z-10 whitespace-nowrap">
                    {h.hour}h : {h.session_count}
                  </div>
                  <div
                    style={{ height: `${heightPercent}%` }}
                    className={`w-full rounded-t transition-all ${getHourlyBarClass(isPeak, h.session_count)}`}
                  />
                  <span className="text-[10px] text-slate-400 mt-1 select-none font-mono">
                    {h.hour % 3 === 0 ? `${h.hour}h` : ""}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-slate-950/75 border border-slate-800 rounded-xl p-5 space-y-3">
          <div>
            <h3 className="text-base font-bold text-white">⚡ Moment des abandons</h3>
            <p className="text-xs text-slate-400">Répartition selon la durée jouée.</p>
          </div>

          <div className="space-y-2.5 pt-1">
            <div className="bg-slate-900 border border-slate-800 border-l-4 border-l-rose-500 rounded-lg p-3">
              <div className="flex justify-between items-center text-xs">
                <span className="font-bold text-rose-300">Précoce (&lt; 1 min)</span>
                <span className="font-mono font-bold text-white text-sm">
                  {retentionStats?.abandon_breakdown?.early_drop || 0}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                Départ rapide ou blocage initial.
              </p>
            </div>

            <div className="bg-slate-900 border border-slate-800 border-l-4 border-l-amber-400 rounded-lg p-3">
              <div className="flex justify-between items-center text-xs">
                <span className="font-bold text-amber-300">En cours (1 - 5 min)</span>
                <span className="font-mono font-bold text-white text-sm">
                  {retentionStats?.abandon_breakdown?.mid_game || 0}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                Abandon en milieu de partie.
              </p>
            </div>

            <div className="bg-slate-900 border border-slate-800 border-l-4 border-l-emerald-400 rounded-lg p-3">
              <div className="flex justify-between items-center text-xs">
                <span className="font-bold text-emerald-300">Prolongée (&gt; 5 min)</span>
                <span className="font-mono font-bold text-white text-sm">
                  {retentionStats?.abandon_breakdown?.late_game || 0}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                Bonne immersion avant pause ou sortie.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function EvilAdminPanel() {
  const { user, role, token } = useAuthStore();
  const [activeTab, setActiveTab] = useState("moderation");

  const [users, setUsers] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(
    () => role === "admin" && Boolean(token),
  );
  const [errorUsers, setErrorUsers] = useState("");
  const [successToast, setSuccessToast] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [filterRole, setFilterRole] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");
  const [actionLoadingId, setActionLoadingId] = useState(null);

  const [loadingStats, setLoadingStats] = useState(false);
  const [errorStats, setErrorStats] = useState("");
  const [overviewStats, setOverviewStats] = useState(null);
  const [gameStats, setGameStats] = useState([]);
  const [retentionStats, setRetentionStats] = useState(null);

  useEffect(() => {
    document.title = "EvilJV | Panel Administrateur";
  }, []);

  const showToast = (message) => {
    setSuccessToast(message);
    setTimeout(() => {
      setSuccessToast("");
    }, 4000);
  };

  const handleRefreshUsers = async () => {
    if (!token) return;
    setLoadingUsers(true);
    setErrorUsers("");
    const result = await fetchAdminUsers(token, { limit: 100 });
    if (result.success) {
      setUsers(result.data.users || []);
    } else {
      setErrorUsers(result.error || "Impossible de charger la liste des utilisateurs");
    }
    setLoadingUsers(false);
  };

  const handleRefreshStats = async () => {
    if (!token) return;
    setLoadingStats(true);
    setErrorStats("");

    const [resOverview, resGames, resRetention] = await Promise.all([
      fetchAdminOverviewStats(token),
      fetchAdminGameStats(token),
      fetchAdminRetentionStats(token),
    ]);

    if (resOverview.success) setOverviewStats(resOverview.data);
    if (resGames.success) setGameStats(resGames.data);
    if (resRetention.success) setRetentionStats(resRetention.data);

    if (!resOverview.success || !resGames.success || !resRetention.success) {
      setErrorStats("Certaines statistiques n'ont pas pu être actualisées.");
    }
    setLoadingStats(false);
  };

  useEffect(() => {
    let isCancelled = false;
    if (role !== "admin" || !token) return undefined;

    async function fetchInitialData() {
      const [resUsers, resOverview, resGames, resRetention] = await Promise.all([
        fetchAdminUsers(token, { limit: 100 }),
        fetchAdminOverviewStats(token),
        fetchAdminGameStats(token),
        fetchAdminRetentionStats(token),
      ]);

      if (!isCancelled) {
        if (resUsers.success) setUsers(resUsers.data.users || []);
        if (resOverview.success) setOverviewStats(resOverview.data);
        if (resGames.success) setGameStats(resGames.data);
        if (resRetention.success) setRetentionStats(resRetention.data);
        setLoadingUsers(false);
      }
    }

    void fetchInitialData();
    return () => {
      isCancelled = true;
    };
  }, [role, token]);

  const handleToggleBan = async (targetUser) => {
    const newBannedState = !targetUser.banned_flag;
    const confirmMsg = newBannedState
      ? `Êtes-vous sûr de vouloir bannir ${targetUser.pseudo} ? L'accès lui sera immédiatement bloqué.`
      : `Voulez-vous débannir ${targetUser.pseudo} ?`;

    const ok = await confirmDialog({
      title: newBannedState ? "Bannir ce compte ?" : "Débannir ce compte ?",
      message: confirmMsg,
      consequences: [
        newBannedState
          ? "Le joueur ne pourra plus se connecter tant qu'il reste banni."
          : "Le joueur retrouvera immédiatement l'accès à son compte.",
      ],
      confirmLabel: newBannedState ? "Bannir" : "Débannir",
      danger: newBannedState,
    });
    if (!ok) return;

    setActionLoadingId(targetUser.user_id);
    const res = await toggleUserBan(token, targetUser.user_id, newBannedState);
    if (res.success) {
      setUsers((prev) =>
        prev.map((u) =>
          u.user_id === targetUser.user_id ? { ...u, banned_flag: newBannedState } : u,
        ),
      );
      showToast(
        newBannedState
          ? `L'utilisateur ${targetUser.pseudo} a été banni.`
          : `L'utilisateur ${targetUser.pseudo} a été débanni.`,
      );
    } else {
      setErrorUsers(res.error || "Erreur lors du bannissement.");
    }
    setActionLoadingId(null);
  };

  const handleChangeRole = async (targetUser) => {
    const newRole = targetUser.role === "admin" ? "player" : "admin";
    const confirmMsg =
      newRole === "admin"
        ? `Promouvoir ${targetUser.pseudo} au rang d'Administrateur ?`
        : `Rétrograder ${targetUser.pseudo} au rang de Joueur ?`;

    const ok = await confirmDialog({
      title: "Modifier le rôle",
      message: confirmMsg,
      consequences: [
        newRole === "admin"
          ? "Le compte aura accès au panneau d'administration et de modération."
          : "Le compte n'aura plus accès aux outils de modération.",
      ],
      confirmLabel: "Valider",
      danger: newRole === "player",
    });
    if (!ok) return;

    setActionLoadingId(targetUser.user_id);
    const res = await changeUserRole(token, targetUser.user_id, newRole);
    if (res.success) {
      setUsers((prev) =>
        prev.map((u) =>
          u.user_id === targetUser.user_id ? { ...u, role: newRole } : u,
        ),
      );
      showToast(
        newRole === "admin"
          ? `${targetUser.pseudo} est maintenant Administrateur.`
          : `${targetUser.pseudo} a été rétrogradé au rang de Joueur.`,
      );
    } else {
      setErrorUsers(res.error || "Erreur lors du changement de rôle.");
    }
    setActionLoadingId(null);
  };

  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      const matchSearch =
        u.pseudo.toLowerCase().includes(searchQuery.toLowerCase()) ||
        u.email.toLowerCase().includes(searchQuery.toLowerCase());
      const matchRole = filterRole === "all" || u.role === filterRole;
      const matchStatus =
        filterStatus === "all" ||
        (filterStatus === "banned" ? u.banned_flag : !u.banned_flag);
      return matchSearch && matchRole && matchStatus;
    });
  }, [users, searchQuery, filterRole, filterStatus]);

  const modStats = useMemo(() => {
    const total = users.length;
    const banned = users.filter((u) => u.banned_flag).length;
    const admins = users.filter((u) => u.role === "admin").length;
    const active = total - banned;
    return { total, banned, admins, active };
  }, [users]);

  if (role !== "admin") {
    return (
      <main className="max-w-3xl mx-auto py-16 px-4 text-center">
        <div className="bg-slate-950/95 border border-rose-700 rounded-2xl p-8 shadow-2xl">
          <div className="text-5xl mb-3">⛔</div>
          <h1 className="text-2xl font-extrabold text-rose-400 mb-2">Accès refusé</h1>
          <p className="text-slate-300 text-sm mb-6">
            Cette section est strictement réservée aux administrateurs d'EvilJV.
          </p>
          <Link
            to="/evil"
            className="inline-block px-6 py-2.5 bg-red-700 hover:bg-red-600 text-white font-bold rounded-lg transition"
          >
            Retourner au Dashboard
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="pb-12 animate-fade-in">
      {successToast && (
        <div className="fixed bottom-6 right-6 z-50 bg-emerald-900 border border-emerald-400 text-emerald-50 px-5 py-3 rounded-xl shadow-2xl flex items-center gap-3">
          <span>✅</span>
          <p className="text-sm font-semibold">{successToast}</p>
        </div>
      )}

      {/* Surface principale sombre très lisible sur le fond pixel-art */}
      <div className="bg-[#0a101d]/95 backdrop-blur-md border border-slate-700/90 rounded-2xl shadow-2xl p-5 sm:p-7 space-y-6">
        {/* En-tête clair */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-5">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white flex items-center gap-2.5">
              <span>🛡️</span>
              <span>Panel d'Administration</span>
            </h1>
            <p className="text-slate-300 mt-1 text-sm">
              Modération des comptes joueurs et suivi de rétention des mini-jeux.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={activeTab === "moderation" ? handleRefreshUsers : handleRefreshStats}
              disabled={loadingUsers || loadingStats}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white text-xs sm:text-sm font-bold rounded-lg border border-slate-600 flex items-center gap-2 transition disabled:opacity-50"
            >
              <span>🔄</span>
              <span>{loadingUsers || loadingStats ? "Chargement..." : "Actualiser"}</span>
            </button>
            <Link
              to="/evil"
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-slate-200 text-xs sm:text-sm font-bold rounded-lg border border-slate-700 transition"
            >
              ← Dashboard
            </Link>
          </div>
        </div>

        {/* Onglets solides à fort contraste */}
        <div className="inline-flex flex-wrap gap-1.5 bg-slate-900 p-1.5 rounded-xl border border-slate-700">
          <button
            type="button"
            onClick={() => setActiveTab("moderation")}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg font-bold text-sm transition ${
              activeTab === "moderation"
                ? "bg-red-700 text-white shadow"
                : "text-slate-300 hover:bg-slate-800 hover:text-white"
            }`}
          >
            <span>🛡️</span>
            <span>Modération & Comptes</span>
            <span className="text-xs px-2 py-0.5 rounded-full bg-black/30 text-white font-mono">
              {users.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("stats")}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg font-bold text-sm transition ${
              activeTab === "stats"
                ? "bg-red-700 text-white shadow"
                : "text-slate-300 hover:bg-slate-800 hover:text-white"
            }`}
          >
            <span>📊</span>
            <span>Statistiques & Rétention</span>
            {overviewStats && (
              <span
                className={`text-xs px-2 py-0.5 rounded-full font-mono font-bold ${
                  overviewStats.global_abandon_rate < 25
                    ? "bg-emerald-950 text-emerald-200 border border-emerald-700"
                    : "bg-rose-950 text-rose-200 border border-rose-700"
                }`}
              >
                {overviewStats.global_abandon_rate}% abandon
              </span>
            )}
          </button>
        </div>

        {activeTab === "moderation" ? (
          <AdminModerationTab
            modStats={modStats}
            errorUsers={errorUsers}
            setErrorUsers={setErrorUsers}
            searchQuery={searchQuery}
            setSearchQuery={setSearchQuery}
            filterRole={filterRole}
            setFilterRole={setFilterRole}
            filterStatus={filterStatus}
            setFilterStatus={setFilterStatus}
            users={users}
            loadingUsers={loadingUsers}
            filteredUsers={filteredUsers}
            user={user}
            actionLoadingId={actionLoadingId}
            handleToggleBan={handleToggleBan}
            handleChangeRole={handleChangeRole}
          />
        ) : (
          <AdminStatsTab
            errorStats={errorStats}
            setErrorStats={setErrorStats}
            overviewStats={overviewStats}
            retentionStats={retentionStats}
            gameStats={gameStats}
          />
        )}
      </div>
    </main>
  );
}

export default EvilAdminPanel;
