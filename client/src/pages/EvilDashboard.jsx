import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ressourcesBUT } from "../data/ressources.js";
import { fetchMyRecordsSummary } from "../services/api.js";
import { useAuthStore } from "../store/authStore.js";
import LoginForm from "../components/LoginForm.jsx";
import Leaderboard from "../components/Leaderboard.jsx";
import {
  formatSpeedrunTime,
  loadPersonalRecords,
  loadPlayedGames,
} from "../utils/personalRecords.js";

// Import des icônes et fonds
import bookIcon from "../assets/icons/book.png";
import portalIcon from "../assets/icons/portal.png";
import medalIcon from "../assets/icons/medal.png";
import libraryBg from "../assets/librarybg.jpg";
import spaceBg from "../assets/spacebg.jpg";
import treasureBg from "../assets/treasurebg.jpg";

const LEADERBOARD_GAMES = [
  {
    id: "plongee",
    label: "L'Odyssée",
    title: "L'Odyssée — Temps le plus rapide",
  },
  {
    id: "ihm-clash",
    label: "L'Œil Critique",
    title: "L'Œil Critique — Meilleur score",
  },
  {
    id: "casino",
    label: "Casino",
    title: "Casino Mathématique — Meilleur score",
  },
  {
    id: "boss-final",
    label: "Boss Final",
    title: "Le Doyen 404 — Meilleur score",
  },
  {
    id: "tutoriel",
    label: "Tutoriel",
    title: "Tutoriel EvilJV — Meilleur score",
  },
];

function GameSelect({ games, value, onChange }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const current = games.find((g) => g.id === value) ?? games[0];

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    const onKeyDown = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative w-full sm:w-64 font-vcr">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-3 bg-[#1a2134] border-2 border-[#9e7b36] px-3 py-2 text-sm font-bold text-amber-100 hover:bg-[#232c45] cursor-pointer"
      >
        <span className="flex items-center gap-2 truncate">
          {current?.label}
        </span>
        <span
          aria-hidden="true"
          className={`text-amber-300 transition-transform ${open ? "rotate-180" : ""}`}
        >
          ▾
        </span>
      </button>

      {open && (
        <ul
          role="listbox"
          className="absolute left-0 right-0 top-full z-30 mt-1 bg-[#1a2134] border-2 border-[#9e7b36] shadow-[4px_4px_0_rgba(0,0,0,0.5)]"
        >
          {games.map((g) => (
            <li key={g.id} role="presentation">
              <button
                type="button"
                role="option"
                aria-selected={g.id === value}
                onClick={() => {
                  onChange(g.id);
                  setOpen(false);
                }}
                className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-bold cursor-pointer ${
                  g.id === value
                    ? "bg-amber-700 text-amber-50"
                    : "text-slate-200 hover:bg-[#2a3450] hover:text-white"
                }`}
              >
                {g.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const R106 = ressourcesBUT.BUT1.find((c) => c.id === "R1.06");
const R301 = ressourcesBUT.BUT2.find((c) => c.id === "R3.01");
const R5A06 = ressourcesBUT.BUT3.find((c) => c.id === "R5.A.06");

const PLAYABLE_GAME_CATALOG = [
  R5A06 && {
    gameKey: "plongee",
    id: R5A06.id,
    nom: R5A06.tag || R5A06.nom,
    path: R5A06.path,
    bgImage: R5A06.bgImage,
    spriteIcon: R5A06.spriteIcon,
    rankingMode: "time_asc",
  },
  R301 && {
    gameKey: "ihm-clash",
    id: R301.id,
    nom: R301.tag || R301.nom,
    path: R301.path,
    bgImage: R301.bgImage,
    spriteIcon: R301.spriteIcon,
    rankingMode: "score_desc",
  },
  R106 && {
    gameKey: "casino",
    id: R106.id,
    nom: R106.tag || R106.nom,
    path: R106.path,
    bgImage: R106.bgImage,
    spriteIcon: R106.spriteIcon,
    rankingMode: "score_desc",
  },
  {
    gameKey: "boss-final",
    id: "BOSS",
    nom: "Le Doyen 404",
    path: "/evil/jeux/boss-final",
    bgImage: "/assets/boss/bg_amphi_boss.png",
    spriteIcon: "/assets/ui/games/icon_boss_final.png",
    rankingMode: "score_desc",
  },
  {
    gameKey: "tutoriel",
    id: "TUTO",
    nom: "Tutoriel EvilJV",
    path: "/evil/jeux/tutoriel",
    bgImage: "/assets/tuto/bg_salle_tuto.png",
    spriteIcon: "/assets/ui/games/icon_tutoriel.png",
    rankingMode: "score_desc",
  },
].filter(Boolean);

function resolveNumericMetric(serverVal, localVal) {
  if (typeof serverVal === "number") return serverVal;
  if (typeof localVal === "number") return localVal;
  return null;
}

function formatResumeBadge(game, srv, locRec) {
  if (game.rankingMode === "time_asc") {
    const t = resolveNumericMetric(
      srv?.best_time_seconds,
      locRec?.bestTimeSeconds,
    );
    return t !== null
      ? `⏱️ Record : ${formatSpeedrunTime(t)}`
      : "Partie en cours";
  }

  const sc = resolveNumericMetric(srv?.best_score, locRec?.bestScore);
  return sc !== null ? `🏆 Record : ${sc} pts` : "Déjà essayé";
}

function DashboardHeroCard({ to, bgImage, icon, alt, title }) {
  const imageContent = (
    <>
      <div className="absolute inset-0 bg-slate-900/25 group-hover:bg-slate-900/10 transition-colors duration-300" />
      <img
        src={icon}
        alt={alt}
        className="relative z-10 w-32 h-32 md:w-36 md:h-36 object-contain pixelated filter drop-shadow-[0_8px_14px_rgba(0,0,0,0.65)] transition-transform duration-300 ease-out group-hover:scale-110"
      />
    </>
  );

  return (
    <div className="pixel-rpg-card overflow-hidden flex flex-col group">
      {to ? (
        <Link
          to={to}
          className="relative w-full h-52 bg-cover bg-center flex items-center justify-center overflow-hidden border-b-2 border-[#b58c3c] cursor-pointer block"
          style={{ backgroundImage: `url(${bgImage})` }}
        >
          {imageContent}
        </Link>
      ) : (
        <div
          className="relative w-full h-52 bg-cover bg-center flex items-center justify-center overflow-hidden border-b-2 border-[#b58c3c]"
          style={{ backgroundImage: `url(${bgImage})` }}
        >
          {imageContent}
        </div>
      )}

      <div className="p-4 flex flex-col items-center flex-1 justify-between gap-4">
        <h2 className="font-alagard text-2xl tracking-wide text-amber-200 w-full border-b border-amber-500/35 pb-2 text-center">
          {title}
        </h2>
        {to ? (
          <Link to={to} className="pixel-btn-rpg-gold w-full text-center">
            Accéder
          </Link>
        ) : (
          <button type="button" className="pixel-btn-rpg-gold w-full">
            Accéder
          </button>
        )}
      </div>
    </div>
  );
}

function EvilDashboard() {
  // 1. TOUS LES HOOKS EN PREMIER (Règle d'or de React)
  const { user, token, isGuest, userId, guestSessionId } = useAuthStore();
  const [selectedLeaderboard, setSelectedLeaderboard] = useState("plongee");
  const [serverSummaryState, setServerSummaryState] = useState({
    token: null,
    records: null,
  });
  const [activityTick, setActivityTick] = useState(0);

  useEffect(() => {
    document.title = "EvilJV - Dashboard";
  }, []);

  useEffect(() => {
    const bump = () => setActivityTick((t) => t + 1);
    window.addEventListener("evil-played-games-updated", bump);
    window.addEventListener("evil-personal-record-updated", bump);
    window.addEventListener("evil-account-progress-synced", bump);
    window.addEventListener("evil-account-changed", bump);
    return () => {
      window.removeEventListener("evil-played-games-updated", bump);
      window.removeEventListener("evil-personal-record-updated", bump);
      window.removeEventListener("evil-account-progress-synced", bump);
      window.removeEventListener("evil-account-changed", bump);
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
  }, [token, isGuest, userId, activityTick]);

  const activeServerSummary =
    !isGuest && token && serverSummaryState.token === token
      ? serverSummaryState.records
      : null;

  const recentGames = useMemo(() => {
    const localPlayed = loadPlayedGames();
    const localRecords = loadPersonalRecords();

    return PLAYABLE_GAME_CATALOG.map((game) => {
      const srv = activeServerSummary?.[game.gameKey] || null;
      const locPlayed = localPlayed?.[game.gameKey] || null;
      const locRec =
        localRecords?.[game.gameKey] ||
        (game.gameKey === "casino" ? localRecords?.blackjack : null) ||
        null;

      const isPlayed =
        Boolean(srv?.played) || Boolean(locPlayed) || Boolean(locRec);
      const lastPlayedAt = Math.max(
        srv?.last_played_ts ? srv.last_played_ts * 1000 : 0,
        locPlayed?.lastPlayedAt || 0,
        locRec?.updatedAt || 0,
      );

      return {
        ...game,
        isPlayed,
        lastPlayedAt,
        badgeLabel: formatResumeBadge(game, srv, locRec),
      };
    })
      .filter((g) => g.isPlayed)
      .sort((a, b) => b.lastPlayedAt - a.lastPlayedAt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeServerSummary, userId, isGuest, guestSessionId, activityTick]);

  // 2. LES CONDITIONS (return anticipés) ENSUITE
  if (!user) {
    return (
      <div className="flex justify-center items-center min-h-[80vh]">
        <LoginForm />
      </div>
    );
  }

  const activeLeaderboardGame =
    LEADERBOARD_GAMES.find((g) => g.id === selectedLeaderboard) ||
    LEADERBOARD_GAMES[0];

  return (
    <main className="space-y-8 animate-fade-in">
      {/* Titre EvilJV centré et imposant */}
      <div className="w-full text-center mb-10 flex justify-center items-center">
        <h1 className="text-8xl sm:text-9xl md:text-[12rem] lg:text-[15rem] font-redden tracking-widest leading-none drop-shadow-[0_6px_20px_rgba(0,0,0,0.9)] select-none">
          EvilJV
        </h1>
      </div>

      {/* Les 3 cartes principales en style Pixel RPG sobre */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <DashboardHeroCard
          to="/evil/jeux/tutoriel"
          bgImage={libraryBg}
          icon={bookIcon}
          alt="Tutoriel"
          title="Tutoriel"
        />
        <DashboardHeroCard
          to="/evil/jeux"
          bgImage={spaceBg}
          icon={portalIcon}
          alt="Monde de jeux"
          title="Monde de jeux"
        />
        <DashboardHeroCard
          to="/evil/succes"
          bgImage={treasureBg}
          icon={medalIcon}
          alt="Succès"
          title="Succès"
        />
      </div>

      {/* Section Reprendre : uniquement les vrais jeux déjà lancés sur ce compte */}
      <section className="pixel-rpg-panel p-6 space-y-5">
        <div className="text-center space-y-1">
          <h2 className="font-alagard text-3xl text-amber-200 tracking-wider">
            REPRENDRE
          </h2>
          <p className="text-xs text-slate-200/85 font-vcr">
            Tes jeux commencés récemment sur ce compte
          </p>
        </div>

        {recentGames.length === 0 ? (
          <div className="bg-[#1b2236] border border-[#9e7b36]/70 p-6 text-center space-y-3">
            <p className="text-sm text-slate-200">
              Aucune partie lancée sur ce compte pour le moment.
            </p>
            <Link to="/evil/jeux" className="pixel-btn-rpg-gold">
              ▶ Découvrir Mes jeux
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {recentGames.map((game) => (
              <Link
                to={game.path}
                key={game.gameKey}
                className="pixel-rpg-card overflow-hidden flex flex-col justify-between group"
              >
                <div
                  className="h-28 relative flex items-center justify-center bg-cover bg-center border-b-2 border-[#b58c3c]"
                  style={{
                    backgroundImage: `linear-gradient(rgba(26, 33, 52, 0.45), rgba(22, 28, 45, 0.72)), url("${game.bgImage}")`,
                  }}
                >
                  <img
                    src={game.spriteIcon}
                    alt={game.nom}
                    className="w-16 h-16 object-contain pixelated filter drop-shadow-[0_4px_8px_rgba(0,0,0,0.8)] transition-transform duration-200 group-hover:scale-110"
                  />
                </div>
                <div className="p-3 space-y-1.5 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-vcr text-[11px] font-bold px-1.5 py-0.5 bg-[#1b2236] text-amber-200 border border-[#9e7b36]">
                        {game.id}
                      </span>
                      <span className="text-[11px] text-amber-200 font-semibold truncate">
                        {game.badgeLabel}
                      </span>
                    </div>
                    <div className="mt-1.5 font-bold text-sm text-white group-hover:text-amber-200 transition-colors truncate">
                      {game.nom}
                    </div>
                  </div>
                  <div className="pt-1 text-right">
                    <span className="text-xs font-vcr text-amber-300 group-hover:text-amber-200">
                      ▶ Reprendre
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Section Leaderboard Multi-Jeux + High Score Personnel */}
      <section className="pixel-rpg-panel p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-alagard text-2xl sm:text-3xl text-amber-200 tracking-wide">
              Classement Mondial & Records
            </h2>
            <p className="text-xs text-slate-200/80 mt-0.5">
              Comparez vos meilleurs temps et scores sur tous les jeux du
              portail.
            </p>
          </div>
          <GameSelect
            games={LEADERBOARD_GAMES}
            value={selectedLeaderboard}
            onChange={setSelectedLeaderboard}
          />
        </div>

        <Leaderboard
          gameId={activeLeaderboardGame.id}
          title={activeLeaderboardGame.title}
        />
      </section>
    </main>
  );
}

export default EvilDashboard;
