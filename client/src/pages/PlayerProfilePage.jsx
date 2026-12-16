import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuthStore } from "../store/authStore";
import {
  fetchCurrentUser,
  fetchUserProfile,
  updateUserPseudo,
} from "../services/api";
import { loadDiplomaData } from "../game/boss/bossPersistence";
import { readAccountJson } from "../utils/accountStorage";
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

const PLAYER_TRAITS = [
  { key: "totem_animal", label: "Animal totem" },
  { key: "totem_object", label: "Objet préféré" },
  { key: "totem_city", label: "Ville de cœur" },
  { key: "totem_dish", label: "Plat préféré" },
  { key: "totem_monument", label: "Monument totem" },
];

function WaitingCat() {
  return (
    <>
      <div className="player-profile-cat-sprite" aria-hidden="true" />
      <img
        className="sr-only"
        src="/assets/persoQuiz/chat_gris.png"
        alt="Un chat gris pixelisé attend votre réponse"
      />
    </>
  );
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : new Intl.DateTimeFormat("fr-FR", { dateStyle: "long" }).format(date);
}

function PlayerIdentity({
  user,
  avatar,
  role,
  isGuest,
  diploma,
  account,
  isEditingPseudo,
  pseudoDraft,
  pseudoSaving,
  pseudoMessage,
  pseudoError,
  canEditPseudo,
  onOpenAvatars,
  onPseudoSubmit,
  onPseudoDraftChange,
  onPseudoCancel,
  onPseudoEdit,
}) {
  return (
    <section className="player-profile-surface player-profile-identity p-4 text-center shadow-[0_5px_0_rgba(8,12,22,0.72)] sm:p-5">
      <button
        type="button"
        onClick={onOpenAvatars}
        className="mx-auto block w-fit cursor-pointer border-2 border-amber-300 bg-[#1b2236] p-1.5 shadow-[0_3px_0_#0b0f19] transition duration-200 ease-out hover:scale-105 hover:border-amber-100 focus-visible:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
        aria-label="Ouvrir le choix des avatars"
        title="Choisir un avatar"
      >
        <img
          src={`/assets/ui/Barre-de-Navigation/Icones_profil/${avatar || "Icon1"}.png`}
          alt={`Avatar de ${user || "Invite"}`}
          className="h-40 w-40 bg-[#26314a] pixelated sm:h-48 sm:w-48"
        />
      </button>
      {isEditingPseudo ? (
        <form
          onSubmit={onPseudoSubmit}
          className="mt-4 flex min-w-0 items-center justify-center gap-2"
        >
          <input
            aria-label="Modifier le pseudo"
            value={pseudoDraft}
            maxLength={50}
            onChange={(event) => onPseudoDraftChange(event.target.value)}
            className="min-w-0 w-full border-2 border-amber-400 bg-[#1b2236] px-2 py-1 text-center text-lg font-bold text-amber-100 focus:outline-none focus:ring-2 focus:ring-amber-300/60"
          />
          <button
            type="submit"
            disabled={pseudoSaving}
            className="pixel-btn-rpg-gold px-2 py-1"
            aria-label="Enregistrer le pseudo"
          >
            {pseudoSaving ? "…" : "✓"}
          </button>
          <button
            type="button"
            onClick={onPseudoCancel}
            className="pixel-btn-rpg px-2 py-1"
            aria-label="Annuler la modification"
          >
            ×
          </button>
        </form>
      ) : (
        <div className="mt-4 flex items-center justify-center gap-2">
          <h2 className="player-profile-value break-all text-xl font-bold tracking-wide">
            {user || "Aventurier"}
          </h2>
          {canEditPseudo && (
            <button
              type="button"
              onClick={onPseudoEdit}
              className="rounded p-1 text-amber-200 transition hover:bg-amber-400/20 hover:text-amber-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300"
              aria-label="Modifier le pseudo"
              title="Modifier le pseudo"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                className="h-4 w-4 fill-current"
              >
                <path d="M14.7 2.3a1 1 0 0 1 1.4 0l1.6 1.6a1 1 0 0 1 0 1.4L7 16H3v-4L14.7 2.3ZM4.5 12.6v1.9h1.9L14 6.9 12.1 5l-7.6 7.6Z" />
              </svg>
            </button>
          )}
        </div>
      )}
      {pseudoMessage && (
        <output className="mt-2 block text-xs text-emerald-300">
          {pseudoMessage}
        </output>
      )}
      {pseudoError && (
        <p role="alert" className="mt-2 text-xs text-rose-300">
          {pseudoError}
        </p>
      )}
      <div className="mt-2 flex flex-wrap justify-center gap-1.5">
        {role === "admin" && (
          <span className="border border-rose-400 bg-rose-950 px-2 py-1 text-[10px] text-rose-200">
            ADMIN
          </span>
        )}
        {isGuest && (
          <span className="border border-slate-500 bg-slate-800 px-2 py-1 text-[10px] text-slate-200">
            INVITÉ
          </span>
        )}
        {diploma && (
          <span className="border border-amber-400 bg-amber-900 px-2 py-1 text-[10px] text-amber-100">
            🎓 Diplômé
          </span>
        )}
      </div>
      <p className="player-profile-detail mt-2 break-all text-xs">
        {isGuest
          ? "Session invité · progression sur cet appareil"
          : account?.email || "Compte joueur"}
      </p>
      <p className="player-profile-detail mt-1 text-[11px]">
        {isGuest
          ? "Les données de cette session ne sont pas liées à un compte."
          : `Membre depuis le ${formatDate(account?.created_at)}`}
      </p>
    </section>
  );
}

function PlayerTraitsSection({ profileLoading, savedTraits, profileError }) {
  let content;
  if (profileLoading) {
    content = (
      <output className="player-profile-traits-status block">
        Chargement de vos traits...
      </output>
    );
  } else if (savedTraits.length > 0) {
    content = (
      <div className="player-profile-traits-content">
        <header className="player-profile-traits-heading">
          <div>
            <h2 className="font-alagard">Ton profil</h2>
            <p>Les réponses que les astres ont gardées en mémoire.</p>
          </div>
        </header>
        <ol className="player-profile-traits">
          {savedTraits.map(({ key, label, value }) => (
            <li className="player-profile-trait" key={key}>
              <span className="player-profile-trait-label">{label}</span>
              <span>{value}</span>
            </li>
          ))}
        </ol>
        <Link
          to="/evil/profil/questionnaire"
          className="pixel-btn-rpg player-profile-traits-retry"
        >
          REFAIRE LE QUESTIONNAIRE
        </Link>
      </div>
    );
  } else {
    content = (
      <div className="player-profile-cat-message">
        <WaitingCat />
        <h2 className="font-alagard text-3xl text-amber-200">Psst... toi !</h2>
        <p className="max-w-[48ch] text-sm leading-6 text-slate-200 sm:text-base">
          Et si l'on apprenait à se connaître ?
        </p>
        {profileError && (
          <p className="text-sm text-rose-200" role="alert">
            {profileError}
          </p>
        )}
        <Link to="/evil/profil/questionnaire" className="pixel-btn-rpg">
          QUESTIONNAIRE
        </Link>
      </div>
    );
  }

  return (
    <section className="player-profile-surface player-profile-cat-card p-5 shadow-[0_5px_0_rgba(8,12,22,0.72)] sm:p-7">
      {content}
    </section>
  );
}

function PlayerActivitySection({ recentGames }) {
  return (
    <section className="player-profile-surface player-profile-activity p-5 shadow-[0_5px_0_rgba(8,12,22,0.72)] sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-2 border-b border-amber-700/50 pb-3">
        <div>
          <h2 className="player-profile-value font-alagard text-2xl">
            Activite recente
          </h2>
          <p className="player-profile-detail mt-1 text-xs">
            Vos dernieres parties sur cet appareil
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
                {game.count} partie{game.count > 1 ? "s" : ""} -{" "}
                {formatDate(game.lastPlayedAt)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="player-profile-detail py-5 text-center text-sm font-medium">
          Aucune partie enregistree pour le moment.
        </p>
      )}
    </section>
  );
}

function PlayerProfilePage() {
  const {
    user,
    userId,
    token,
    role,
    isGuest,
    avatar,
    setAvatar,
    updatePseudo,
  } = useAuthStore();
  const [activeSection, setActiveSection] = useState("profil");
  const [isEditingPseudo, setIsEditingPseudo] = useState(false);
  const [pseudoDraft, setPseudoDraft] = useState(user || "");
  const [pseudoSaving, setPseudoSaving] = useState(false);
  const [pseudoMessage, setPseudoMessage] = useState("");
  const [pseudoError, setPseudoError] = useState("");
  const [accountLoad, setAccountLoad] = useState(null);
  const [profileLoad, setProfileLoad] = useState(null);
  const [playedGames, setPlayedGames] = useState(loadPlayedGames);
  const diploma = useMemo(() => loadDiplomaData(), [userId, isGuest]);
  const account =
    token && !isGuest && accountLoad?.token === token ? accountLoad.data : null;
  const currentProfileLoad =
    token && profileLoad?.token === token ? profileLoad : null;
  const profileLoading = Boolean(token && !isGuest && !currentProfileLoad);
  const localProfileTraits = readAccountJson("profileTraits", null);
  const hasTraitValues = (source) =>
    PLAYER_TRAITS.some(
      ({ key }) => typeof source?.[key] === "string" && source[key].trim(),
    );
  const serverProfile = currentProfileLoad?.data || null;
  const profileSource =
    token && !isGuest
      ? hasTraitValues(serverProfile)
        ? serverProfile
        : localProfileTraits
      : localProfileTraits;
  const savedTraits = PLAYER_TRAITS.map(({ key, label }) => ({
    label,
    key,
    value:
      typeof profileSource?.[key] === "string" ? profileSource[key].trim() : "",
  })).filter(({ value }) => value);

  useEffect(() => {
    document.title = "Mon profil - Evil MesCoursJV";
    if (!token || isGuest) return undefined;

    let active = true;
    void Promise.allSettled([
      fetchCurrentUser(token),
      fetchUserProfile(token),
    ]).then(([accountResult, profileResult]) => {
      if (!active) return;
      if (accountResult.status === "fulfilled") {
        setAccountLoad({ token, data: accountResult.value });
        if (accountResult.value?.avatar) setAvatar(accountResult.value.avatar);
      }
      const profileData =
        profileResult.status === "fulfilled" ? profileResult.value : null;
      const profileError =
        profileResult.status === "rejected"
          ? profileResult.reason?.message ||
            "Impossible de charger les traits du joueur."
          : "";
      setProfileLoad({
        token,
        data: profileData,
        error: profileError,
      });
    });
    return () => {
      active = false;
    };
  }, [token, isGuest, setAvatar]);

  useEffect(() => {
    const refresh = () => setPlayedGames(loadPlayedGames());
    window.addEventListener("evil-played-games-updated", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener("evil-played-games-updated", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  const recentGames = Object.entries(playedGames)
    .filter(([, game]) => Number(game?.count) > 0)
    .sort(
      ([, first], [, second]) =>
        (second.lastPlayedAt || 0) - (first.lastPlayedAt || 0),
    )
    .slice(0, 4);

  const handlePseudoSubmit = async (event) => {
    event.preventDefault();
    const cleanPseudo = pseudoDraft.trim();
    setPseudoError("");
    setPseudoMessage("");

    if (!/^[a-zA-Z0-9_.-]{3,50}$/.test(cleanPseudo)) {
      setPseudoError(
        "3 à 50 caractères : lettres, chiffres, points, tirets ou underscores.",
      );
      return;
    }

    setPseudoSaving(true);
    try {
      if (isGuest) {
        updatePseudo(cleanPseudo);
        setPseudoMessage("Pseudo de la session modifié.");
      } else {
        const result = await updateUserPseudo(token, cleanPseudo);
        if (!result.success) {
          setPseudoError(result.error);
          return;
        }
        updatePseudo(result.data.pseudo);
        setPseudoMessage("Votre pseudo a été modifié.");
      }
      setIsEditingPseudo(false);
    } catch (error) {
      setPseudoError(error.message || "Impossible de modifier le pseudo.");
    } finally {
      setPseudoSaving(false);
    }
  };

  const tabs = [
    { id: "profil", label: "PROFIL" },
    { id: "avatars", label: "AVATARS" },
    { id: "activite", label: "ACTIVIT\u00c9" },
  ];

  return (
    <main className="player-profile-page -m-6 min-h-[calc(100vh-64px)] p-4 pt-8 font-vcr sm:p-6 sm:pt-10">
      <div className="player-profile-layout">
        <aside className="player-profile-sidebar">
          <Link
            to="/evil"
            className="pixel-btn-rpg inline-flex"
            aria-label={"Retour \u00e0 l'accueil"}
          >
            &larr; RETOUR
          </Link>
          <PlayerIdentity
            user={user}
            avatar={avatar}
            role={role}
            isGuest={isGuest}
            diploma={diploma}
            account={account}
            isEditingPseudo={isEditingPseudo}
            pseudoDraft={pseudoDraft}
            pseudoSaving={pseudoSaving}
            pseudoMessage={pseudoMessage}
            pseudoError={pseudoError}
            canEditPseudo={Boolean(token || isGuest)}
            onOpenAvatars={() => setActiveSection("avatars")}
            onPseudoSubmit={handlePseudoSubmit}
            onPseudoDraftChange={setPseudoDraft}
            onPseudoCancel={() => {
              setPseudoDraft(user || "");
              setPseudoError("");
              setIsEditingPseudo(false);
            }}
            onPseudoEdit={() => {
              setPseudoDraft(user || "");
              setPseudoMessage("");
              setPseudoError("");
              setIsEditingPseudo(true);
            }}
          />
        </aside>

        <section className="player-profile-main-column">
          <header className="player-profile-surface player-profile-hero p-5 shadow-[0_5px_0_rgba(8,12,22,0.72)] sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="player-profile-value font-alagard text-3xl sm:text-4xl">
                Mon profil
              </h1>
            </div>
          </header>

          <nav className="player-profile-tabs" aria-label="Sections du profil">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSection(tab.id)}
                className={`pixel-tab-rpg ${activeSection === tab.id ? "active" : ""}`}
                aria-pressed={activeSection === tab.id}
              >
                {tab.label}
              </button>
            ))}
          </nav>

          {activeSection === "profil" && (
            <PlayerTraitsSection
              profileLoading={profileLoading}
              savedTraits={savedTraits}
              profileError={currentProfileLoad?.error}
            />
          )}

          {activeSection === "avatars" && <AvatarCollection />}

          {activeSection === "activite" && (
            <PlayerActivitySection recentGames={recentGames} />
          )}
        </section>
      </div>
    </main>
  );
}

export default PlayerProfilePage;
