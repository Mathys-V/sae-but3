import {
  pushProgressToServer,
  readAccountJson,
  writeAccountJson,
} from "../../utils/accountStorage.js";
import { recordPersonalBest } from "../../utils/personalRecords.js";

const DIPLOMA_KEY = "boss_diploma";
const DEV_UNLOCK_KEY = "boss_dev_unlock";
const TIER_DEMO_UNLOCK_KEY = "cursus_demo_unlocks";

/**
 * Les 3 mini-jeux requis pour débloquer l'Examen Final (sans le tutoriel).
 */
export const REQUIRED_BOSS_GAMES = [
  {
    gameKey: "casino",
    extraKeys: ["blackjack"],
    butLabel: "BUT 1",
    code: "R1.06",
    name: "Casino des probas",
    path: "/casino",
    icon: "/assets/ui/games/icon_casino.png",
  },
  {
    gameKey: "ihm-clash",
    extraKeys: [],
    butLabel: "BUT 2",
    code: "R3.01",
    name: "L'Œil Critique",
    path: "/evil/jeux/ihm-clash",
    icon: "/assets/ui/games/icon_oeil_critique.png",
  },
  {
    gameKey: "plongee",
    extraKeys: [],
    butLabel: "BUT 3",
    code: "R5.A.06",
    name: "L'Odyssée",
    path: "/evil/jeux/plongee",
    icon: "/assets/ui/games/icon_odyssee.png",
  },
];

function hasCompletedSingleGame(req, serverSummary, localRecords) {
  const keys = [req.gameKey, ...(req.extraKeys || [])];
  for (const key of keys) {
    const srv = serverSummary?.[key];
    if (
      srv &&
      (typeof srv.best_score === "number" || typeof srv.best_time_seconds === "number")
    ) {
      return true;
    }
    const loc = localRecords?.[key];
    if (
      loc &&
      (typeof loc.bestScore === "number" || typeof loc.bestTimeSeconds === "number")
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Calcule les 3 sceaux BUT validés et si le Boss Final est accessible.
 * Note : le tutoriel n'est jamais exigé.
 */
export function computeBossUnlockStatus(serverSummary, localRecords, devUnlocked = false) {
  const seals = REQUIRED_BOSS_GAMES.map((req) => ({
    ...req,
    completed: hasCompletedSingleGame(req, serverSummary, localRecords),
  }));
  const completedCount = seals.filter((s) => s.completed).length;
  const allCompleted = completedCount === REQUIRED_BOSS_GAMES.length;

  return {
    seals,
    completedCount,
    totalCount: REQUIRED_BOSS_GAMES.length,
    allCompleted,
    devUnlocked: Boolean(devUnlocked),
    unlocked: allCompleted || Boolean(devUnlocked),
  };
}

/**
 * Calcule l'état complet de progression du cursus :
 * BUT 1 -> BUT 2 -> BUT 3 -> Boss Final, avec bascules Démo indépendantes par palier.
 */
export function computeCursusUnlockStatus(
  serverSummary,
  localRecords,
  demoUnlocks = {},
  bossDevUnlocked = false,
) {
  const boss = computeBossUnlockStatus(serverSummary, localRecords, bossDevUnlocked);
  const sealByKey = Object.fromEntries(boss.seals.map((s) => [s.gameKey, s.completed]));
  const but1Completed = Boolean(sealByKey.casino);
  const but2Completed = Boolean(sealByKey["ihm-clash"]);
  const but3Completed = Boolean(sealByKey.plongee);

  const but2Demo = Boolean(demoUnlocks?.but2);
  const but3Demo = Boolean(demoUnlocks?.but3);
  const but2NaturallyUnlocked = but1Completed;
  const but3NaturallyUnlocked = but1Completed && but2Completed;

  return {
    but1Completed,
    but2Completed,
    but3Completed,
    but2Demo,
    but3Demo,
    but2NaturallyUnlocked,
    but2Unlocked: but2NaturallyUnlocked || but2Demo,
    but3NaturallyUnlocked,
    but3Unlocked: but3NaturallyUnlocked || but3Demo,
    boss,
  };
}

export function loadTierDemoUnlocks() {
  const data = readAccountJson(TIER_DEMO_UNLOCK_KEY, null);
  return {
    but2: Boolean(data?.but2),
    but3: Boolean(data?.but3),
  };
}

export function setTierDemoUnlock(tierKey, enabled) {
  const current = loadTierDemoUnlocks();
  const payload = {
    ...current,
    [tierKey]: Boolean(enabled),
    updatedAt: Date.now(),
  };
  writeAccountJson(TIER_DEMO_UNLOCK_KEY, payload);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("evil-boss-unlock-changed", { detail: payload }));
  }
  return payload;
}

export function loadBossDevUnlock() {
  const data = readAccountJson(DEV_UNLOCK_KEY, { unlocked: false });
  return Boolean(data?.unlocked);
}

export function setBossDevUnlock(enabled) {
  const payload = { unlocked: Boolean(enabled), updatedAt: Date.now() };
  writeAccountJson(DEV_UNLOCK_KEY, payload);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("evil-boss-unlock-changed", { detail: payload }));
  }
  return payload.unlocked;
}

export function loadDiplomaData() {
  const data = readAccountJson(DIPLOMA_KEY, null);
  return data?.graduated ? data : null;
}

/**
 * Détermine la mention universitaire selon les PV restants, l'usage du checkpoint et le score.
 */
export function computeAcademicMention(score, remainingHp, usedCheckpoint = false) {
  if (!usedCheckpoint && remainingHp >= 80 && score >= 2000) {
    return {
      label: "Félicitations du Jury 👑",
      tier: "legend",
      color: "#fde047",
    };
  }
  if (!usedCheckpoint && remainingHp >= 50 && score >= 1400) {
    return {
      label: "Très Bien",
      tier: "gold",
      color: "#fcd34d",
    };
  }
  if (score >= 1000) {
    return {
      label: "Bien",
      tier: "silver",
      color: "#6ee7b7",
    };
  }
  if (remainingHp >= 40) {
    return {
      label: "Assez Bien",
      tier: "bronze",
      color: "#93c5fd",
    };
  }
  return {
    label: "Passable",
    tier: "standard",
    color: "#cbd5e1",
  };
}

/**
 * Enregistre le diplôme permanent du compte et retourne la récompense en Evil Coins.
 */
export function recordDiplomaVictory({
  pseudo,
  score,
  timeSeconds,
  remainingHp,
  usedCheckpoint = false,
}) {
  const existing = loadDiplomaData();
  const isFirstGraduation = !existing;
  const evilCoinsReward = isFirstGraduation ? 500 : 100;
  const mention = computeAcademicMention(score, remainingHp, usedCheckpoint);

  const diplomaPayload = {
    graduated: true,
    pseudo: pseudo || existing?.pseudo || "Étudiant",
    mention: mention.label,
    mentionTier: mention.tier,
    bestScore: Math.max(score || 0, existing?.bestScore || 0),
    bestTimeSeconds:
      typeof existing?.bestTimeSeconds === "number"
        ? Math.min(existing.bestTimeSeconds, timeSeconds)
        : timeSeconds,
    obtainedAt: existing?.obtainedAt || new Date().toISOString(),
    victoriesCount: (existing?.victoriesCount || 0) + 1,
    usedCheckpoint: Boolean(usedCheckpoint),
  };

  writeAccountJson(DIPLOMA_KEY, diplomaPayload);
  pushProgressToServer(DIPLOMA_KEY, diplomaPayload);

  const bestResult = recordPersonalBest("boss-final", {
    score,
    timeSeconds,
    mode: "score_desc",
  });

  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("evil-boss-diploma-updated", { detail: diplomaPayload }),
    );
  }

  return {
    diploma: diplomaPayload,
    mention,
    isFirstGraduation,
    evilCoinsReward,
    isNewRecord: bestResult.isNewRecord,
  };
}
