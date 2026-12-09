import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { getEffectiveSfxVolume } from "../store/audioSettingsStore";
import { useSyncedAudioElement } from "../utils/siteAudio";
import "./QuestionnairePage.css";

const QUESTIONS = [
  {
    key: "q6",
    prompt: "Quel âge avez vous ?",
  },
  {
    key: "totem_city",
    prompt: "Quelle est votre ville totem ?",
  },
  {
    key: "q7",
    prompt: "Êtes vous gaucher ou droitier ?",
  },
  {
    key: "q8",
    prompt: "Si vous deviez choisir un super pouvoir, lequel serait-il ?",
  },
  {
    key: "totem_animal",
    prompt: "Si vous étiez un animal, lequel seriez-vous ?",
  },
  {
    key: "q9",
    prompt: "Si vous étiez une poutre, quel type seriez-vous ?",
    options: [
      {
        value: "Une poutre en chêne robuste",
        image: "/assets/persoQuiz/poutrechene.jpg",
      },
      {
        value: "Une poutre en sapin ancienne",
        image: "/assets/persoQuiz/poutresapin.jpg",
      },
      {
        value: "Une poutre en épicéa lamellé-collé",
        image: "/assets/persoQuiz/poutreepicea.jpg",
      },
    ],
  },
  {
    key: "q10",
    prompt: "Si vous étiez une saison, lequel seriez-vous ?",
  },
  {
    key: "totem_object",
    prompt: "Quel objet du quotidien vous représente le plus ?",
  },
  {
    key: "q11",
    prompt: "Combien de temps faudrait-il cuire un caillou al dente ?",
  },
  {
    key: "q12",
    prompt: "Quel est votre film préféré ?",
  },
  {
    key: "q13",
    prompt: "Si un ascenseur avait une adresse, quel serait son n° d'étage ?",
  },
  {
    key: "totem_dish",
    prompt: "Quel plat pourriez vous manger jusqu'à la fin de vos jours ?",
  },
  {
    key: "q14",
    prompt: "Pensez vous que ce jeu a un avenir ?",
  },
  {
    key: "q15",
    prompt:
      "Je ne suis pas une question, je suis juste là pour te faire perdre ton temps.",
  },
  {
    key: "q16",
    prompt: "Quel est votre fromage totem ?",
  },
  {
    key: "totem_monument",
    prompt: "Quel monument ou bâtiment vous représente le mieux ?",
  },
  {
    key: "q17",
    prompt:
      "Selon vous , quel est le nouveau mot de passe du musée du Louvre ?",
  },
  {
    key: "q18",
    prompt:
      "Cher jury, quelle note nous donneriez vous pour ce projet incroyable ?",
  },
  {
    key: "q19",
    prompt: "Quel est votre mot favori ?",
  },
  {
    key: "q20",
    prompt:
      "Quel est votre programme de four préféré ? (moi c'est le 'bake', mais vous n'en avez sûrement rien à faire.)",
  },
  {
    key: "q21",
    prompt: "Où est caché le One Piece ?",
  },
  {
    key: "q22",
    prompt:
      "Êtes vous plutôt introverti ou extraverti ? (ou les deux, ou aucun des deux, bref, écrivez ce que vous voulez)",
  },
  {
    key: "q23",
    prompt: "Encore une question inutile.",
  },
  {
    key: "q24",
    prompt: "Choisissez un numéro entre 1 et 100.",
  },
  {
    key: "q25",
    prompt: "Dernière question, promis....Tu reviendras me voir ?",
    options: [{ value: "Oui" }, { value: "Non", disabled: true }],
  },
];

const MYSTERY_PROMPTS = [
  "A vrai dire, c'est qu'on s'ennuie dans cet univers...",
  "Tant de questions sans réponses... Et pourtant, vous êtes là, à perdre votre temps...",
  "Vous pensez vraiment que vous avez quelque chose à y gagner ?",
];
const MYSTERY_DIALOGUE_AFTER_INDEX = 10;
const EMPTY_ANSWERS = Object.fromEntries(QUESTIONS.map(({ key }) => [key, ""]));
const PROGRESS_SETBACKS = new Set([5, 11, 18]);

function getQuestionnaireProgress(questionIndex) {
  if (questionIndex === QUESTIONS.length - 1) return 100;

  const gradualProgress = 4 + 80 * (1 - Math.exp(-questionIndex / 8));
  const setback = PROGRESS_SETBACKS.has(questionIndex) ? 9 : 0;
  return Math.round(Math.max(3, gradualProgress - setback));
}

function QuestionnairePage() {
  const backgroundAudioRef = useRef(null);
  const clickAudioRef = useRef(null);
  const [answers, setAnswers] = useState(EMPTY_ANSWERS);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [mysteryPromptIndex, setMysteryPromptIndex] = useState(null);
  const [specialMessage, setSpecialMessage] = useState("");
  const [complete, setComplete] = useState(false);

  useSyncedAudioElement(backgroundAudioRef, 0.25);

  useEffect(() => {
    const audio = new Audio("/assets/persoQuiz/boopclick.mp3");
    audio.preload = "auto";
    clickAudioRef.current = audio;
    return () => {
      audio.pause();
      clickAudioRef.current = null;
    };
  }, []);

  useEffect(() => {
    document.title = "Questionnaire stellaire - Evil MesCoursJV";
  }, []);

  const question = QUESTIONS[questionIndex];
  const currentAnswer = answers[question.key] || "";
  const isLastQuestion = questionIndex === QUESTIONS.length - 1;
  const progress = getQuestionnaireProgress(questionIndex);

  const handleButtonClick = (event) => {
    const target =
      event.target instanceof Element
        ? event.target.closest("button, a.pixel-btn-rpg, a.pixel-btn-rpg-gold")
        : null;
    if (
      !target ||
      target.disabled ||
      target.getAttribute("aria-disabled") === "true"
    )
      return;

    const audio = clickAudioRef.current;
    const volume = getEffectiveSfxVolume(0.35);
    if (!audio || volume <= 0) return;

    audio.currentTime = 0;
    audio.volume = volume;
    const playback = audio.play();
    if (playback) playback.catch(() => {});
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!currentAnswer.trim()) return;

    if (question.key === "q24" && Number(currentAnswer) === 67) {
      setAnswers(EMPTY_ANSWERS);
      setQuestionIndex(0);
      setMysteryPromptIndex(null);
      setSpecialMessage("67 ? Sérieusement ? Tu mérites ce qui t'arrive.");
      return;
    }

    setSpecialMessage("");

    if (!isLastQuestion) {
      if (questionIndex === MYSTERY_DIALOGUE_AFTER_INDEX) {
        setMysteryPromptIndex(0);
        return;
      }
      setQuestionIndex((current) => current + 1);
      return;
    }

    setComplete(true);
  };

  const handleMysteryContinue = () => {
    if (mysteryPromptIndex < MYSTERY_PROMPTS.length - 1) {
      setMysteryPromptIndex((current) => current + 1);
      return;
    }

    setMysteryPromptIndex(null);
    setQuestionIndex((current) => current + 1);
  };

  return (
    <main
      className="stellar-questionnaire min-h-[calc(100vh-64px)] p-4 font-vcr sm:p-8"
      onClickCapture={handleButtonClick}
    >
      <audio
        ref={backgroundAudioRef}
        src="/assets/persoQuiz/space.mp3"
        loop
        preload="auto"
        hidden
      />
      <div className="stellar-questionnaire-shell">
        <header className="stellar-heading">
          <h1 className="font-alagard">Le grand questionnaire stellaire</h1>
          <p>Les astres veulent tout savoir de vous. Absolument tout.</p>
        </header>

        <section className="stellar-card" aria-live="polite">
          {complete ? (
            <div className="stellar-complete">
              <span className="stellar-complete-icon" aria-hidden="true">
                ✦
              </span>
              <h2 className="font-alagard">La galaxie vous remercie.</h2>
              <p>
                Votre patience est à toute épreuve ! Certaines réponses sont
                enregistrées dans votre profil.
              </p>
              <div className="stellar-actions">
                <Link to="/evil/profil" className="pixel-btn-rpg-gold">
                  VOIR MON PROFIL
                </Link>
                <button
                  type="button"
                  className="pixel-btn-rpg"
                  onClick={() => {
                    setAnswers(EMPTY_ANSWERS);
                    setQuestionIndex(0);
                    setMysteryPromptIndex(null);
                    setSpecialMessage("");
                    setComplete(false);
                  }}
                >
                  RECOMMENCER (VRAIMENT ?)
                </button>
              </div>
            </div>
          ) : mysteryPromptIndex !== null ? (
            <>
              <div className="stellar-mystery-scene">
                <p className="stellar-mystery-label">VOIX INCONNUE</p>
                <h2 className="font-alagard">
                  {MYSTERY_PROMPTS[mysteryPromptIndex]}
                </h2>
                <div className="stellar-actions">
                  <Link to="/evil/profil" className="pixel-btn-rpg">
                    ABANDONNER
                  </Link>
                  <button
                    type="button"
                    className="pixel-btn-rpg-gold"
                    onClick={handleMysteryContinue}
                  >
                    SUITE →
                  </button>
                </div>
              </div>
            </>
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
                autoComplete="off"
              >
                <h2 className="font-alagard">{question.prompt}</h2>
                {specialMessage && (
                  <p className="stellar-special-message" role="status">
                    {specialMessage}
                  </p>
                )}
                {question.options ? (
                  <fieldset className="stellar-choice-group">
                    <legend className="stellar-choice-legend">
                      Votre réponse
                    </legend>
                    <div className="stellar-choice-options">
                      {question.options.map((option) => (
                        <label
                          className={`stellar-option ${
                            currentAnswer === option.value ? "is-selected" : ""
                          }`}
                          key={option.value}
                        >
                          <input
                            type="radio"
                            name={question.key}
                            value={option.value}
                            checked={currentAnswer === option.value}
                            disabled={option.disabled}
                            required={!option.disabled}
                            onChange={(event) =>
                              setAnswers((current) => ({
                                ...current,
                                [question.key]: event.target.value,
                              }))
                            }
                          />
                          {option.image && (
                            <img
                              className="stellar-option-image"
                              src={option.image}
                              alt=""
                            />
                          )}
                          <span>{option.value}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ) : (
                  <label className="stellar-text-label">
                    <span>Votre réponse</span>
                    <input
                      autoFocus
                      autoComplete="off"
                      type={question.key === "q24" ? "number" : "text"}
                      min={question.key === "q24" ? 1 : undefined}
                      max={question.key === "q24" ? 100 : undefined}
                      step={question.key === "q24" ? 1 : undefined}
                      maxLength={question.key === "q24" ? undefined : 50}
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
                )}

                <div className="stellar-actions">
                  {questionIndex > 0 && (
                    <button
                      type="button"
                      className="pixel-btn-rpg"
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
                      disabled={!currentAnswer.trim()}
                    >
                      CONTINUER →
                    </button>
                  </div>
                </div>
              </form>
            </>
          )}
        </section>
        <p className="stellar-footer-note">
          Votre réponses se perdront dans le vide intersidéral. Ou pas.
        </p>
      </div>
    </main>
  );
}

export default QuestionnairePage;
