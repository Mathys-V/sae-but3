import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuthStore } from "../store/authStore";
import {
  fetchCurrentUser,
  fetchUserProfile,
  saveUserProfile,
  updateUserPseudo,
} from "../services/api";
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

const TOTEM_QUESTIONS = [
  {
    key: "totem_animal",
    label: "Animal totem",
    prompt: "Quel animal vous représente ?",
  },
  {
    key: "totem_object",
    label: "Objet totem",
    prompt: "Quel objet vous accompagne partout ?",
  },
  {
    key: "totem_city",
    label: "Ville totem",
    prompt: "Quelle ville vous ressemble ?",
  },
  {
    key: "totem_dish",
    label: "Plat totem",
    prompt: "Quel plat vous met toujours de bonne humeur ?",
  },
  {
    key: "totem_monument",
    label: "Monument totem",
    prompt: "Quel monument vous inspire ?",
  },
];

const EMPTY_TOTEM_ANSWERS = Object.fromEntries(
  TOTEM_QUESTIONS.map(({ key }) => [key, ""]),
);

function WaitingCat() {
  return (
    <div
      className="player-profile-cat-sprite"
      role="img"
      aria-label="Un chat gris pixelisé attend votre réponse"
    />
  );
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : new Intl.DateTimeFormat("fr-FR", { dateStyle: "long" }).format(date);
}

function PlayerProfilePage() {
  const { user, userId, token, role, isGuest, avatar, updatePseudo } =
    useAuthStore();
  const [activeSection, setActiveSection] = useState("profil");
  const [isEditingPseudo, setIsEditingPseudo] = useState(false);
  const [pseudoDraft, setPseudoDraft] = useState(user || "");
  const [pseudoSaving, setPseudoSaving] = useState(false);
  const [pseudoMessage, setPseudoMessage] = useState("");
  const [pseudoError, setPseudoError] = useState("");
  const [account, setAccount] = useState(null);
  const [totemAnswers, setTotemAnswers] = useState(EMPTY_TOTEM_ANSWERS);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMessage, setProfileMessage] = useState("");
  const [profileError, setProfileError] = useState("");
  const [playedGames, setPlayedGames] = useState(loadPlayedGames);
  const diploma = useMemo(() => loadDiplomaData(), [userId, isGuest]);

  useEffect(() => {
    setPseudoDraft(user || "");
  }, [user]);

  useEffect(() => {
    document.title = "Mon profil - Evil MesCoursJV";
    if (!token || isGuest) {
      setAccount(null);
      setTotemAnswers(EMPTY_TOTEM_ANSWERS);
      setProfileLoading(false);
      return undefined;
    }

    let active = true;
    setProfileLoading(true);
    Promise.allSettled([fetchCurrentUser(token), fetchUserProfile(token)]).then(
      ([accountResult, profileResult]) => {
        if (!active) return;
        if (accountResult.status === "fulfilled")
          setAccount(accountResult.value);
        if (profileResult.status === "fulfilled") {
          setTotemAnswers({ ...EMPTY_TOTEM_ANSWERS, ...profileResult.value });
          setProfileError("");
        } else {
          setProfileError(
            profileResult.reason?.message || "Impossible de charger le profil.",
          );
        }
        setProfileLoading(false);
      },
    );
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

  const recentGames = Object.entries(playedGames)
    .filter(([, game]) => Number(game?.count) > 0)
    .sort(
      ([, first], [, second]) =>
        (second.lastPlayedAt || 0) - (first.lastPlayedAt || 0),
    )
    .slice(0, 4);

  const handleProfileSubmit = async (event) => {
    event.preventDefault();
    if (!token || isGuest) return;
    setProfileSaving(true);
    setProfileMessage("");
    setProfileError("");
    try {
      const result = await saveUserProfile(token, totemAnswers);
      if (!result.success) {
        setProfileError(result.error);
      } else {
        setTotemAnswers({ ...EMPTY_TOTEM_ANSWERS, ...result.data });
        setProfileMessage(
          "Vos réponses ont été enregistrées dans votre profil.",
        );
      }
    } catch (error) {
      setProfileError(
        error.message || "Impossible d'enregistrer votre profil.",
      );
    } finally {
      setProfileSaving(false);
    }
  };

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
    <main className="player-profile-page -m-6 min-h-[calc(100vh-64px)] p-4 font-vcr sm:p-6">
      <div className="player-profile-layout">
        <aside className="player-profile-sidebar">
          <Link
            to="/evil"
            className="pixel-btn-rpg inline-flex"
            aria-label={"Retour \u00e0 l'accueil"}
          >
            &larr; RETOUR
          </Link>
          <section className="player-profile-surface player-profile-identity p-4 text-center shadow-[0_5px_0_rgba(35,25,70,0.55)] sm:p-5">
            <button
              type="button"
              onClick={() => setActiveSection("avatars")}
              className="mx-auto block w-fit cursor-pointer border-2 border-amber-300 bg-[#1b2236] p-1.5 shadow-[0_3px_0_#211b45] transition duration-200 ease-out hover:scale-105 hover:border-amber-100 focus-visible:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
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
                onSubmit={handlePseudoSubmit}
                className="mt-4 flex min-w-0 items-center justify-center gap-2"
              >
                <input
                  autoFocus
                  aria-label="Modifier le pseudo"
                  value={pseudoDraft}
                  maxLength={50}
                  onChange={(event) => setPseudoDraft(event.target.value)}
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
                  onClick={() => {
                    setPseudoDraft(user || "");
                    setPseudoError("");
                    setIsEditingPseudo(false);
                  }}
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
                {(token || isGuest) && (
                  <button
                    type="button"
                    onClick={() => {
                      setPseudoDraft(user || "");
                      setPseudoMessage("");
                      setPseudoError("");
                      setIsEditingPseudo(true);
                    }}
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
              <p role="status" className="mt-2 text-xs text-emerald-300">
                {pseudoMessage}
              </p>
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
        </aside>

        <section className="player-profile-main-column">
          <header className="player-profile-surface player-profile-hero p-5 shadow-[0_5px_0_rgba(35,25,70,0.55)] sm:p-6">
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
            <section className="player-profile-surface player-profile-cat-card p-5 shadow-[0_5px_0_rgba(35,25,70,0.55)] sm:p-7">
              <div className="player-profile-cat-message">
                <WaitingCat />
                <h2 className="font-alagard text-3xl text-amber-200">
                  Psst... toi !
                </h2>
                <p className="max-w-[48ch] text-sm leading-6 text-slate-200 sm:text-base">
                  Et si l'on apprenait à se connaître ?
                </p>
                <button
                  type="button"
                  disabled
                  className="pixel-btn-rpg cursor-not-allowed opacity-70"
                >
                  QUESTIONNAIRE
                </button>
              </div>
            </section>
          )}

          {activeSection === "questionnaire" && (
            <section className="player-profile-surface p-5 shadow-[0_5px_0_rgba(35,25,70,0.55)] sm:p-6">
              <div className="mb-5 border-b border-amber-700/50 pb-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-alagard text-2xl text-amber-200">
                      Questionnaire personnel
                    </h2>
                    <p className="mt-1 text-sm text-slate-300">
                      Quelques réponses pour compléter votre profil.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveSection("profil")}
                    className="pixel-btn-rpg"
                  >
                    RETOUR AU CHAT
                  </button>
                </div>
              </div>

              {isGuest || !token ? (
                <p className="border border-amber-500/60 bg-amber-950/50 p-4 text-sm text-amber-100">
                  Connectez-vous avec un compte joueur pour enregistrer vos
                  réponses dans votre profil.
                </p>
              ) : profileLoading ? (
                <p className="text-sm text-slate-300" role="status">
                  Chargement de vos réponses...
                </p>
              ) : (
                <form onSubmit={handleProfileSubmit} className="space-y-5">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {TOTEM_QUESTIONS.map(({ key, label, prompt }) => (
                      <label key={key} htmlFor={key} className="block min-w-0">
                        <span className="block text-sm font-bold text-amber-100">
                          {label}
                        </span>
                        <span className="mt-1 block text-xs text-slate-300">
                          {prompt}
                        </span>
                        <input
                          id={key}
                          name={key}
                          type="text"
                          maxLength={50}
                          value={totemAnswers[key] || ""}
                          onChange={(event) => {
                            setTotemAnswers((current) => ({
                              ...current,
                              [key]: event.target.value,
                            }));
                            setProfileMessage("");
                            setProfileError("");
                          }}
                          className="mt-2 w-full border-2 border-[#b58c3c] bg-[#1b2236] px-3 py-2 text-sm text-white placeholder:text-slate-400 focus:border-amber-300 focus:outline-none focus:ring-2 focus:ring-amber-300/50"
                          placeholder="Votre réponse"
                        />
                      </label>
                    ))}
                  </div>

                  {profileMessage && (
                    <p
                      role="status"
                      className="border border-emerald-500 bg-emerald-950/70 p-3 text-sm text-emerald-100"
                    >
                      {profileMessage}
                    </p>
                  )}
                  {profileError && (
                    <p
                      role="alert"
                      className="border border-rose-500 bg-rose-950/70 p-3 text-sm text-rose-100"
                    >
                      {profileError}
                    </p>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={profileSaving}
                      className="pixel-btn-rpg-gold disabled:cursor-wait disabled:opacity-60"
                    >
                      {profileSaving
                        ? "ENREGISTREMENT..."
                        : "ENREGISTRER MES RÉPONSES"}
                    </button>
                  </div>
                </form>
              )}
            </section>
          )}

          {activeSection === "avatars" && <AvatarCollection />}

          {activeSection === "activite" && (
            <section className="player-profile-surface player-profile-activity p-5 shadow-[0_5px_0_rgba(35,25,70,0.55)] sm:p-6">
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
          )}
        </section>
      </div>
    </main>
  );
}

export default PlayerProfilePage;
