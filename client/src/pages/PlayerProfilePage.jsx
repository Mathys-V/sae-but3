import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuthStore } from "../store/authStore";
import { useEconomyStore } from "../game/casino/economyStore";
import { fetchAchievements, fetchCurrentUser } from "../services/api";
import { loadDiplomaData } from "../game/boss/bossPersistence";
import { loadPlayedGames } from "../utils/personalRecords";
import AvatarCollection from "../components/AvatarCollection";
import "./PlayerProfilePage.css";

const GAME_LABELS = {
  tutoriel: "Tutoriel EvilJV",
  casino: "Casino mathématique",
  blackjack: "Blackjack",
  "ihm-clash": "L’Œil critique",
  plongee: "L’Odyssée",
  "boss-final": "Boss final",
};

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : new Intl.DateTimeFormat("fr-FR", { dateStyle: "long" }).format(date);
}

function ProfileStat({ label, value, detail }) {
  return (
    <div className="player-profile-surface player-profile-stat p-4 shadow-[0_4px_0_rgba(35,25,70,0.45)] sm:p-5">
      <p className="player-profile-label text-[11px] font-bold uppercase tracking-widest">
        {label}
      </p>
      <p className="player-profile-value mt-2 text-2xl font-bold">{value}</p>
      {detail && <p className="player-profile-detail mt-1 text-xs">{detail}</p>}
    </div>
  );
}

function PlayerProfilePage() {
  const { user, userId, token, role, isGuest, avatar, unlockedAvatars } =
    useAuthStore();
  const coins = useEconomyStore((state) => state.coins);
  const [account, setAccount] = useState(null);
  const [unlockedAchievements, setUnlockedAchievements] = useState(null);
  const [playedGames, setPlayedGames] = useState(loadPlayedGames);
  const diploma = useMemo(() => loadDiplomaData(), [userId, isGuest]);

  useEffect(() => {
    document.title = "Mon profil - Evil MesCoursJV";
    if (!token || isGuest) {
      setAccount(null);
      setUnlockedAchievements(null);
      return undefined;
    }

    let active = true;
    Promise.allSettled([
      fetchCurrentUser(token),
      fetchAchievements(token),
    ]).then(([accountResult, achievementsResult]) => {
      if (!active) return;
      if (accountResult.status === "fulfilled") setAccount(accountResult.value);
      if (achievementsResult.status === "fulfilled") {
        setUnlockedAchievements(
          achievementsResult.value.filter((achievement) => achievement.unlocked)
            .length,
        );
      }
    });
    return () => {
      active = false;
    };
  }, [token, isGuest]);

  useEffect(() => {
    const refresh = () => setPlayedGames(loadPlayedGames());
    window.addEventListener("evil-played-games-updated", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener("evil-played-games-updated", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  const playCount = Object.values(playedGames).reduce(
    (total, game) => total + (Number(game?.count) || 0),
    0,
  );
  const recentGames = Object.entries(playedGames)
    .filter(([, game]) => Number(game?.count) > 0)
    .sort(
      ([, first], [, second]) =>
        (second.lastPlayedAt || 0) - (first.lastPlayedAt || 0),
    )
    .slice(0, 4);

  return (
    <main className="player-profile-page -m-6 min-h-[calc(100vh-64px)] p-4 font-vcr sm:p-6">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex items-center justify-between gap-3">
          <Link
            to="/evil"
            className="pixel-btn-rpg"
            aria-label="Retour à l’accueil"
          >
            ← RETOUR
          </Link>
        </div>

        <header className="player-profile-surface player-profile-hero p-6 text-center shadow-[0_5px_0_rgba(35,25,70,0.55)] sm:p-8">
          <h1 className="player-profile-value mt-2 font-alagard text-4xl sm:text-5xl">
            Mon profil
          </h1>
        </header>

        <section className="player-profile-surface player-profile-identity flex flex-col items-center gap-5 p-5 shadow-[0_5px_0_rgba(35,25,70,0.55)] sm:flex-row sm:p-7">
          <div className="shrink-0 border-2 border-amber-300 bg-gradient-to-br from-black-600 to-black-800 p-1.5 shadow-[0_3px_0_#211b45]">
            <img
              src={`/assets/ui/Barre-de-Navigation/Icones_profil/${avatar || "Icon1"}.png`}
              alt={`Avatar de ${user || "Invité"}`}
              className="h-24 w-24 pixelated bg-black-700 sm:h-28 sm:w-28"
            />
          </div>
          <div className="min-w-0 flex-1 text-center sm:text-left">
            <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
              <h2 className="player-profile-value break-all text-2xl font-bold tracking-wide sm:text-3xl">
                {user || "Aventurier"}
              </h2>
              {role === "admin" && (
                <span className="border border-rose-400 bg-rose-950 px-2 py-1 text-xs text-rose-200">
                  ADMIN
                </span>
              )}
              {isGuest && (
                <span className="border border-slate-500 bg-slate-800 px-2 py-1 text-xs text-slate-200">
                  INVITÉ
                </span>
              )}
              {diploma && (
                <span className="border border-amber-400 bg-amber-900 px-2 py-1 text-xs text-amber-100">
                  🎓 Diplômé
                </span>
              )}
            </div>
            <p className="player-profile-detail mt-2 text-sm font-medium">
              {isGuest
                ? "Session invité · progression conservée sur cet appareil"
                : account?.email || "Compte joueur"}
            </p>
            <p className="player-profile-detail mt-1 text-xs">
              {isGuest
                ? "Les données de cette session ne sont pas liées à un compte."
                : `Membre depuis le ${formatDate(account?.created_at)}`}
            </p>
          </div>
        </section>

        <AvatarCollection />

        <section className="player-profile-surface player-profile-activity p-5 shadow-[0_5px_0_rgba(35,25,70,0.55)] sm:p-6">
          <div className="flex flex-wrap items-end justify-between gap-2 border-b border-amber-700/50 pb-3">
            <div>
              <h2 className="player-profile-value font-alagard text-2xl">
                Activité récente
              </h2>
              <p className="player-profile-detail mt-1 text-xs">
                Vos dernières parties sur cet appareil
              </p>
            </div>
            <Link
              to="/evil/jeux"
              className="text-xs text-amber-300 underline underline-offset-4"
            >
              Explorer les jeux
            </Link>
          </div>
          {recentGames.length ? (
            <ul className="player-profile-list mt-3 divide-y">
              {recentGames.map(([gameKey, game]) => (
                <li
                  key={gameKey}
                  className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
                >
                  <span className="player-profile-value font-semibold">
                    {GAME_LABELS[gameKey] || gameKey}
                  </span>
                  <span className="player-profile-detail text-xs font-medium">
                    {game.count} partie{game.count > 1 ? "s" : ""} ·{" "}
                    {formatDate(game.lastPlayedAt)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="player-profile-detail py-5 text-center text-sm font-medium">
              Aucune partie enregistrée pour le moment.
            </p>
          )}
        </section>
      </div>
    </main>
  );
}

export default PlayerProfilePage;
