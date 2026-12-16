import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { getEffectiveSfxVolume } from "../store/audioSettingsStore";
import { useAuthStore } from "../store/authStore";
import { saveUserProfile } from "../services/api";
import { writeAccountJson } from "../utils/accountStorage";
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
const PROFILE_TRAIT_KEYS = [
  "totem_animal",
  "totem_object",
  "totem_city",
  "totem_dish",
  "totem_monument",
];

function extractProfileTraits(answers) {
  return Object.fromEntries(
    PROFILE_TRAIT_KEYS.map((key) => {
      const value = typeof answers[key] === "string" ? answers[key].trim() : "";
      return [key, value || null];
    }),
  );
}

function getQuestionnaireProgress(questionIndex) {
  if (questionIndex === QUESTIONS.length - 1) return 100;

  const gradualProgress = 4 + 80 * (1 - Math.exp(-questionIndex / 8));
  const setback = PROGRESS_SETBACKS.has(questionIndex) ? 9 : 0;
  return Math.round(Math.max(3, gradualProgress - setback));
}

function playQuestionnaireClick(event, audio) {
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

  const volume = getEffectiveSfxVolume(0.35);
  if (!audio || volume <= 0) return;

  audio.currentTime = 0;
  audio.volume = volume;
  const playback = audio.play();
  if (playback) playback.catch(() => {});
}

function QuestionnaireCompletion({ onRestart, isGuest, saveError }) {
  return (
    <div className="stellar-complete">
      <span className="stellar-complete-icon" aria-hidden="true">
        ✦
      </span>
      <h2 className="font-alagard">La galaxie vous remercie.</h2>
      <p>
        Votre patience est à toute épreuve ! Certaines réponses sont affichées
        dans votre profil.
      </p>
      {isGuest && (
        <p className="stellar-special-message" role="status">
          Mode invité : ces réponses sont temporaires sur cet appareil et ne
          seront pas enregistrées sur un compte.
        </p>
      )}
      {saveError && (
        <p className="stellar-special-message" role="alert">
          {saveError}
        </p>
      )}
      <div className="stellar-actions">
        <Link to="/evil/profil" className="pixel-btn-rpg-gold">
          VOIR MON PROFIL
        </Link>
        <button type="button" className="pixel-btn-rpg" onClick={onRestart}>
          RECOMMENCER (VRAIMENT ?)
        </button>
      </div>
    </div>
  );
}

function MysteryScene({ prompt, onContinue }) {
  return (
    <div className="stellar-mystery-scene">
      <p className="stellar-mystery-label">???</p>
      <h2 className="font-alagard">{prompt}</h2>
      <div className="stellar-actions">
        <Link to="/evil/profil" className="pixel-btn-rpg">
          ABANDONNER
        </Link>
        <button
          type="button"
          className="pixel-btn-rpg-gold"
          onClick={onContinue}
        >
          SUITE →
        </button>
      </div>
    </div>
  );
}

function QuestionnaireQuestion({
  question,
  questionIndex,
  currentAnswer,
  progress,
  specialMessage,
  saving,
  onSubmit,
  onAnswerChange,
  onPrevious,
}) {
  const isNumberQuestion = question.key === "q24";

  return (
    <>
      <div className="stellar-progress-row">
        <span>QUESTION {questionIndex + 1} / ???</span>
        <span>{progress}%</span>
      </div>
      <progress
        className="stellar-progress-track"
        aria-label="Progression du questionnaire"
        aria-valuetext={`${progress}% — nombre de questions inconnu`}
        max={100}
        value={progress}
      />
      <form
        key={question.key}
        onSubmit={onSubmit}
        className="stellar-question-form"
        autoComplete="off"
      >
        <h2 className="font-alagard">{question.prompt}</h2>
        {specialMessage && (
          <output className="stellar-special-message block">
            {specialMessage}
          </output>
        )}
        {question.options ? (
          <fieldset className="stellar-choice-group">
            <legend className="stellar-choice-legend">Votre réponse</legend>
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
                    onChange={(event) => onAnswerChange(event.target.value)}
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
              autoComplete="off"
              type={isNumberQuestion ? "number" : "text"}
              min={isNumberQuestion ? 1 : undefined}
              max={isNumberQuestion ? 100 : undefined}
              step={isNumberQuestion ? 1 : undefined}
              maxLength={isNumberQuestion ? undefined : 50}
              required
              value={currentAnswer}
              onChange={(event) => onAnswerChange(event.target.value)}
              placeholder="Votre réponse..."
            />
          </label>
        )}

        <div className="stellar-actions">
          {questionIndex > 0 && (
            <button
              type="button"
              className="pixel-btn-rpg"
              onClick={onPrevious}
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
              disabled={!currentAnswer.trim() || saving}
            >
              {saving ? "ENREGISTREMENT..." : "CONTINUER →"}
            </button>
          </div>
        </div>
      </form>
    </>
  );
}

function QuestionnaireCardContent({
  complete,
  mysteryPromptIndex,
  question,
  questionIndex,
  currentAnswer,
  progress,
  specialMessage,
  isGuest,
  saveError,
  saving,
  onRestart,
  onMysteryContinue,
  onSubmit,
  onAnswerChange,
  onPrevious,
}) {
  if (complete)
    return (
      <QuestionnaireCompletion
        onRestart={onRestart}
        isGuest={isGuest}
        saveError={saveError}
      />
    );

  if (mysteryPromptIndex !== null) {
    return (
      <MysteryScene
        prompt={MYSTERY_PROMPTS[mysteryPromptIndex]}
        onContinue={onMysteryContinue}
      />
    );
  }

  return (
    <QuestionnaireQuestion
      question={question}
      questionIndex={questionIndex}
      currentAnswer={currentAnswer}
      progress={progress}
      specialMessage={specialMessage}
      saving={saving}
      onSubmit={onSubmit}
      onAnswerChange={onAnswerChange}
      onPrevious={onPrevious}
    />
  );
}

function QuestionnairePage() {
  const { token, isGuest } = useAuthStore();
  const backgroundAudioRef = useRef(null);
  const clickAudioRef = useRef(null);
  const [answers, setAnswers] = useState(EMPTY_ANSWERS);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [mysteryPromptIndex, setMysteryPromptIndex] = useState(null);
  const [specialMessage, setSpecialMessage] = useState("");
  const [complete, setComplete] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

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

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!currentAnswer.trim() || saving) return;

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

    const profileTraits = extractProfileTraits(answers);
    writeAccountJson("profileTraits", profileTraits);
    setSaveError("");

    if (token && !isGuest) {
      setSaving(true);
      try {
        const result = await saveUserProfile(token, profileTraits);
        if (!result.success) {
          setSaveError(
            result.error ||
              "Réponses affichées localement, mais l'enregistrement du compte a échoué.",
          );
        }
      } catch {
        setSaveError(
          "Réponses affichées localement, mais l'enregistrement du compte a échoué.",
        );
      } finally {
        setSaving(false);
      }
    }

    setComplete(true);
  };

  const handleRestart = () => {
    setAnswers(EMPTY_ANSWERS);
    setQuestionIndex(0);
    setMysteryPromptIndex(null);
    setSpecialMessage("");
    setSaveError("");
    setComplete(false);
  };

  const handleAnswerChange = (answer) => {
    setAnswers((current) => ({ ...current, [question.key]: answer }));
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
      onClickCapture={(event) =>
        playQuestionnaireClick(event, clickAudioRef.current)
      }
    >
      <audio
        ref={backgroundAudioRef}
        src="/assets/persoQuiz/space.mp3"
        loop
        preload="auto"
        hidden
      >
        <track
          kind="captions"
          src="/assets/persoQuiz/space-captions.vtt"
          srcLang="fr"
          label="Français"
        />
      </audio>
      <div className="stellar-questionnaire-shell">
        <header className="stellar-heading">
          <h1 className="font-alagard">Le grand questionnaire stellaire</h1>
          <p>Les astres veulent tout savoir de vous. Absolument tout.</p>
          {isGuest && !complete && (
            <p className="stellar-special-message" role="status">
              Mode invité : tes réponses seront affichées, mais pas enregistrées
              sur un compte (temporaires sur cet appareil).
            </p>
          )}
        </header>

        <section className="stellar-card" aria-live="polite">
          <QuestionnaireCardContent
            complete={complete}
            mysteryPromptIndex={mysteryPromptIndex}
            question={question}
            questionIndex={questionIndex}
            currentAnswer={currentAnswer}
            progress={progress}
            specialMessage={specialMessage}
            isGuest={isGuest}
            saveError={saveError}
            saving={saving}
            onRestart={handleRestart}
            onMysteryContinue={handleMysteryContinue}
            onSubmit={handleSubmit}
            onAnswerChange={handleAnswerChange}
            onPrevious={() => setQuestionIndex((current) => current - 1)}
          />
        </section>
        <p className="stellar-footer-note">
          Votre réponses se perdront dans le vide intersidéral. Ou pas.
        </p>
      </div>
    </main>
  );
}

export default QuestionnairePage;
