import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { fetchUserProfile, saveUserProfile } from "../services/api";
import { useAuthStore } from "../store/authStore";
import "./QuestionnairePage.css";

const TOTEM_KEYS = [
  "totem_animal",
  "totem_object",
  "totem_city",
  "totem_dish",
  "totem_monument",
];

const QUESTIONS = [
  {
    key: "q6",
    prompt: "Combien de lunes faut-il pour éclairer correctement une tartine ?",
  },
  {
    key: "totem_city",
    prompt:
      "Dans quelle ville accepteriez-vous de vous perdre, même avec une carte à l'envers ?",
  },
  {
    key: "q7",
    prompt: "Quel son ferait une étoile qui se cogne le petit orteil ?",
  },
  {
    key: "q8",
    prompt:
      "Quel moyen de transport conviendrait à une limace particulièrement pressée ?",
  },
  {
    key: "totem_animal",
    prompt:
      "Quelle créature vous accompagnerait volontiers dans une aventure inattendue ?",
  },
  {
    key: "q9",
    prompt: "Dans quelle poche rangeriez-vous un trou noir de poche ?",
  },
  {
    key: "q10",
    prompt: "Quel prénom donneriez-vous à votre chaussette préférée ?",
  },
  {
    key: "totem_object",
    prompt:
      "Quel objet du quotidien vous semblerait utile si une journée durait 37 heures ?",
  },
  {
    key: "q11",
    prompt: "Combien de temps faudrait-il cuire un caillou al dente ?",
  },
  {
    key: "q12",
    prompt: "Quel métier exercerait une fourchette pendant ses vacances ?",
  },
  {
    key: "q13",
    prompt:
      "À quel étage habite le dernier étage d'un ascenseur qui n'existe pas ?",
  },
  {
    key: "totem_dish",
    prompt:
      "Quel plat pourrait vous réconcilier avec une journée particulièrement bancale ?",
  },
  {
    key: "q14",
    prompt: "Quel chapeau conviendrait à une pensée qui a froid ?",
  },
  {
    key: "q15",
    prompt: "Si votre ombre démissionnait, quel préavis lui demanderiez-vous ?",
  },
  {
    key: "q16",
    prompt: "Quel fromage choisiriez-vous pour représenter la gravité ?",
  },
  {
    key: "totem_monument",
    prompt:
      "Quel édifice vous ferait lever les yeux, même si vous étiez en retard ?",
  },
  {
    key: "q17",
    prompt: "Combien de canards faudrait-il pour remplacer un petit nuage ?",
  },
  {
    key: "q18",
    prompt: "Quel mot de passe protégerait le royaume secret des miettes ?",
  },
  {
    key: "q19",
    prompt: "Dans quelle direction souffle le vent quand il est en retard ?",
  },
  {
    key: "q20",
    prompt: "Quelle unité mesurerait la distance entre deux bâillements ?",
  },
  {
    key: "q21",
    prompt: "Un ravioli peut-il avoir le vertige au-dessus d'une assiette ?",
  },
  {
    key: "q22",
    prompt: "Quel serait le bruit d'applaudissement préféré d'un poulpe ?",
  },
  {
    key: "q23",
    prompt: "Si le temps était une soupe, quel ustensile utiliseriez-vous ?",
  },
  {
    key: "q24",
    prompt:
      "Combien de chapeaux faudrait-il à un escargot pour avoir l'air pressé ?",
  },
  {
    key: "q25",
    prompt: "Où cacheriez-vous la notice d'utilisation de Saturne ?",
  },
];

const EMPTY_ANSWERS = Object.fromEntries(TOTEM_KEYS.map((key) => [key, ""]));
const PROGRESS_SETBACKS = new Set([5, 11, 18]);

function getQuestionnaireProgress(questionIndex) {
  if (questionIndex === QUESTIONS.length - 1) return 100;

  const gradualProgress = 4 + 80 * (1 - Math.exp(-questionIndex / 8));
  const setback = PROGRESS_SETBACKS.has(questionIndex) ? 9 : 0;
  return Math.round(Math.max(3, gradualProgress - setback));
}

function QuestionnairePage() {
  const { token, isGuest } = useAuthStore();
  const [answers, setAnswers] = useState(EMPTY_ANSWERS);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [profileLoadedFor, setProfileLoadedFor] = useState(null);
  const [profileLoadError, setProfileLoadError] = useState("");
  const [profileError, setProfileError] = useState("");
  const [profileSaving, setProfileSaving] = useState(false);
  const [complete, setComplete] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const profileLoading = Boolean(
    token && !isGuest && profileLoadedFor !== token,
  );

  useEffect(() => {
    document.title = "Questionnaire stellaire - Evil MesCoursJV";
    if (!token || isGuest) return undefined;

    let active = true;
    fetchUserProfile(token)
      .then((profile) => {
        if (active) {
          setAnswers((current) => ({ ...current, ...profile }));
          setProfileLoadError("");
        }
      })
      .catch((error) => {
        if (active)
          setProfileLoadError(
            error.message || "Impossible de charger votre profil.",
          );
      })
      .finally(() => {
        if (active) setProfileLoadedFor(token);
      });

    return () => {
      active = false;
    };
  }, [token, isGuest, retryCount]);

  const question = QUESTIONS[questionIndex];
  const currentAnswer = answers[question.key] || "";
  const isLastQuestion = questionIndex === QUESTIONS.length - 1;
  const progress = getQuestionnaireProgress(questionIndex);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!currentAnswer.trim() || profileSaving) return;

    if (!isLastQuestion) {
      setQuestionIndex((current) => current + 1);
      return;
    }

    if (token && !isGuest) {
      setProfileSaving(true);
      setProfileError("");
      try {
        const totemAnswers = Object.fromEntries(
          TOTEM_KEYS.map((key) => [key, answers[key] || ""]),
        );
        const result = await saveUserProfile(token, totemAnswers);
        if (!result.success) {
          setProfileError(result.error);
          return;
        }
        setAnswers((current) => ({ ...current, ...result.data }));
      } catch (error) {
        setProfileError(
          error.message || "Impossible d'enregistrer votre profil.",
        );
        return;
      } finally {
        setProfileSaving(false);
      }
    }

    setComplete(true);
  };

  return (
    <main className="stellar-questionnaire min-h-[calc(100vh-64px)] p-4 font-vcr sm:p-8">
      <div className="stellar-questionnaire-shell">
        <header className="stellar-heading">
          <h1 className="font-alagard">Le grand questionnaire stellaire</h1>
          <p>
            Répondez spontanément. Les astres aiment les personnes qui ne posent
            pas trop de questions.
          </p>
        </header>

        <section className="stellar-card" aria-live="polite">
          {profileLoading ? (
            <p className="stellar-status" role="status">
              Récupération des données de votre constellation...
            </p>
          ) : complete ? (
            <div className="stellar-complete">
              <span className="stellar-complete-icon" aria-hidden="true">
                ✦
              </span>
              <h2 className="font-alagard">La galaxie vous remercie.</h2>
              <p>
                Votre patience a été mesurée. Votre sérieux, beaucoup moins.
                {token && !isGuest
                  ? " Certaines réponses ont rejoint votre profil."
                  : " Connectez-vous pour conserver certaines réponses dans votre profil."}
              </p>
              <div className="stellar-actions">
                <Link to="/evil/profil" className="pixel-btn-rpg-gold">
                  VOIR MON PROFIL
                </Link>
                <button
                  type="button"
                  className="pixel-btn-rpg"
                  onClick={() => {
                    setQuestionIndex(0);
                    setComplete(false);
                  }}
                >
                  RECOMMENCER (VRAIMENT ?)
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="stellar-progress-row">
                <span>QUESTION {questionIndex + 1} / ???</span>
                <span>{progress}%</span>
              </div>
              <div
                className="stellar-progress-track"
                role="progressbar"
                aria-label="Progression du questionnaire"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progress}
                aria-valuetext={`${progress}% — nombre de questions inconnu`}
              >
                <span
                  className="stellar-progress-fill"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <form
                key={question.key}
                onSubmit={handleSubmit}
                className="stellar-question-form"
              >
                <h2 className="font-alagard">{question.prompt}</h2>
                <label className="stellar-text-label">
                  <span>Votre réponse</span>
                  <input
                    autoFocus
                    type="text"
                    maxLength={50}
                    required
                    value={currentAnswer}
                    onChange={(event) =>
                      setAnswers((current) => ({
                        ...current,
                        [question.key]: event.target.value,
                      }))
                    }
                    placeholder="Votre réponse..."
                  />
                </label>

                {profileLoadError && (
                  <div className="stellar-error" role="alert">
                    <p>{profileLoadError}</p>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileLoadError("");
                        setProfileLoadedFor(null);
                        setRetryCount((current) => current + 1);
                      }}
                    >
                      Réessayer de charger le profil
                    </button>
                  </div>
                )}
                {profileError && (
                  <p className="stellar-error" role="alert">
                    {profileError}
                  </p>
                )}

                <div className="stellar-actions">
                  {questionIndex > 0 && (
                    <button
                      type="button"
                      className="pixel-btn-rpg"
                      disabled={profileSaving}
                      onClick={() => setQuestionIndex((current) => current - 1)}
                    >
                      &larr; PRÉCÉDENTE
                    </button>
                  )}
                  <div className="stellar-actions-next">
                    <Link to="/evil/profil" className="pixel-btn-rpg">
                      ABANDONNER
                    </Link>
                    <button
                      type="submit"
                      className="pixel-btn-rpg-gold"
                      disabled={!currentAnswer.trim() || profileSaving}
                    >
                      {profileSaving ? "ENREGISTREMENT..." : "CONTINUER →"}
                    </button>
                  </div>
                </div>
              </form>
            </>
          )}
        </section>
        <p className="stellar-footer-note">
          Votre progression cosmique ne sera évaluée par aucun astronaute.
        </p>
      </div>
    </main>
  );
}

export default QuestionnairePage;
