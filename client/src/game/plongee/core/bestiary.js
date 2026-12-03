import {
  pushProgressToServer,
  readAccountJson,
  writeAccountJson,
} from "../../../utils/accountStorage.js";

const BESTIARY_STORAGE_KEY = "plongee_bestiary";

/**
 * Catalogue complet des créatures marines de L'Odyssée par zone d'habitat.
 */
export const BESTIARY_CATALOG = [
  {
    id: "anguille",
    name: "Anguille Électrique",
    zone: 1,
    zoneLabel: "Zone 1 — Récifs",
    sprite: "/assets/plongee/ui/bestiary/anguille.png",
    lootSprite: "/assets/plongee/items/loots/loot_anguille_meat.png",
    lootName: "Chair d'anguille",
    lootValue: 12,
    hp: 28,
    description: "Rapide et nerveuse dès qu'on la provoque dans les eaux peu profondes.",
  },
  {
    id: "meduse",
    name: "Méduse Dérivante",
    zone: 1,
    zoneLabel: "Zone 1 — Récifs",
    sprite: "/assets/plongee/ui/bestiary/meduse.png",
    lootSprite: "/assets/plongee/items/loots/loot_jelly_filament.png",
    lootName: "Filament lumineux",
    lootValue: 15,
    hp: 20,
    description: "Flotte paisiblement près de la surface mais inflige une piqûre urticante.",
  },
  {
    id: "tortue",
    name: "Tortue Cuirassée",
    zone: 1,
    zoneLabel: "Zone 1 — Récifs",
    sprite: "/assets/plongee/ui/bestiary/tortue.png",
    lootSprite: "/assets/plongee/items/loots/loot_turtle_shell.png",
    lootName: "Écaille de carapace",
    lootValue: 28,
    hp: 130,
    description: "Très résistante, sa carapace offre une excellente récompense en or.",
  },
  {
    id: "pieuvre",
    name: "Pieuvre Géante",
    zone: 2,
    zoneLabel: "Zone 2 — Cavernes",
    sprite: "/assets/plongee/ui/bestiary/pieuvre.png",
    lootSprite: "/assets/plongee/items/loots/loot_pieuvre_tentacle.png",
    lootName: "Tentacule géant",
    lootValue: 30,
    hp: 70,
    description: "Prédateur agile des cavernes qui surgit dès que le plongeur approche.",
  },
  {
    id: "lanterne",
    name: "Poisson-Lanterne",
    zone: 2,
    zoneLabel: "Zones 2 & 3",
    sprite: "/assets/plongee/ui/bestiary/lanterne.png",
    lootSprite: "/assets/plongee/items/loots/loot_lantern.png",
    lootName: "Lanterne abyssale",
    lootValue: 35,
    hp: 65,
    description: "Attire ses proies dans la pénombre grâce à son leurre bioluminescent.",
  },
  {
    id: "sirene-epee",
    name: "Sirène Guerrière",
    zone: 2,
    zoneLabel: "Zone 2 — Cavernes",
    sprite: "/assets/plongee/ui/bestiary/sirene-epee.png",
    lootSprite: "/assets/plongee/items/loots/loot_siren_scale.png",
    lootName: "Écaille de sirène",
    lootValue: 40,
    hp: 85,
    description: "Gardienne des ruines englouties, armée d'une lame et d'un bouclier.",
  },
  {
    id: "sirene-mage",
    name: "Sirène Mage",
    zone: 2,
    zoneLabel: "Zones 2 & 3",
    sprite: "/assets/plongee/ui/bestiary/sirene-mage.png",
    lootSprite: "/assets/plongee/items/loots/loot_magic_pearl.png",
    lootName: "Perle magique",
    lootValue: 45,
    hp: 60,
    description: "Lance des orbes d'énergie à distance. Ses projectiles peuvent être détruits au harpon !",
  },
  {
    id: "poisson-explosif",
    name: "Poisson Explosif",
    zone: 2,
    zoneLabel: "Zones 2 & 3",
    sprite: "/assets/plongee/ui/bestiary/poisson-explosif.png",
    lootSprite: "/assets/plongee/items/loots/loot_explosive_dust.png",
    lootName: "Poudre volatile",
    lootValue: 38,
    hp: 45,
    description: "Fonce sur le plongeur pour exploser. Le Dash permet de l'esquiver facilement !",
  },
  {
    id: "monstre-lance",
    name: "Lancier des Abysses",
    zone: 3,
    zoneLabel: "Zone 3 — Abysses",
    sprite: "/assets/plongee/ui/bestiary/monstre-lance.png",
    lootSprite: "/assets/plongee/items/loots/loot_trident_tip.png",
    lootName: "Pointe de trident",
    lootValue: 55,
    hp: 110,
    description: "Combattant d'élite patrouillant dans les fosses obscures.",
  },
  {
    id: "requin-marteau",
    name: "Requin Marteau",
    zone: 3,
    zoneLabel: "Zone 3 — Abysses",
    sprite: "/assets/plongee/ui/bestiary/requin-marteau.png",
    lootSprite: "/assets/plongee/items/loots/loot_shark_tooth.png",
    lootName: "Dent de requin",
    lootValue: 70,
    hp: 160,
    description: "Chasseur redoutable capable de pointes de vitesse fulgurantes.",
  },
  {
    id: "requin-tigre",
    name: "Requin Tigre",
    zone: 3,
    zoneLabel: "Zone 3 — Abysses",
    sprite: "/assets/plongee/ui/bestiary/requin-tigre.png",
    lootSprite: "/assets/plongee/items/loots/loot_shark_tooth.png",
    lootName: "Dent de requin",
    lootValue: 85,
    hp: 200,
    description: "Rôdeur solitaire des grandes profondeurs, juste au-dessus de l'antre du Boss.",
  },
  {
    id: "requin-boss",
    name: "Boss Requin — Léviathan",
    zone: 3,
    zoneLabel: "Zone 3 — 10 500 m",
    sprite: "/assets/plongee/ui/bestiary/requin-boss.png",
    lootSprite: "/assets/plongee/items/loots/loot_shark_king_tooth.png",
    lootName: "Dent du Roi Requin",
    lootValue: 250,
    hp: 600,
    description: "Seigneur ultime des abysses. Enchaîne poursuites et charges dévastatrices !",
  },
];

const LOOT_TO_CREATURE = {
  anguille_meat: "anguille",
  jelly_filament: "meduse",
  turtle_shell: "tortue",
  pieuvre_tentacle: "pieuvre",
  lantern: "lanterne",
  siren_scale: "sirene-epee",
  magic_pearl: "sirene-mage",
  explosive_dust: "poisson-explosif",
  trident_tip: "monstre-lance",
  shark_tooth: "requin-marteau",
  shark_king_tooth: "requin-boss",
};

/**
 * Lit l'état persisté du bestiaire ({ [creatureId]: killCount }) pour le compte actif.
 * @returns {Record<string, number>}
 */
export function loadBestiaryProgress() {
  const data = readAccountJson(BESTIARY_STORAGE_KEY, {});
  return data && typeof data === "object" ? data : {};
}

/**
 * Enregistre la découverte / capture d'une créature dans le bestiaire du compte actif.
 * @param {string} creatureId - Identifiant de créature ou de loot.
 * @returns {boolean} true s'il s'agit de la toute première découverte de l'espèce.
 */
export function recordBestiaryDiscovery(creatureId) {
  const resolvedId = LOOT_TO_CREATURE[creatureId] || creatureId;
  const known = BESTIARY_CATALOG.some((entry) => entry.id === resolvedId);
  if (!known) return false;

  const progress = loadBestiaryProgress();
  const isFirstDiscovery = !progress[resolvedId];
  progress[resolvedId] = (progress[resolvedId] || 0) + 1;
  writeAccountJson(BESTIARY_STORAGE_KEY, progress);
  pushProgressToServer(BESTIARY_STORAGE_KEY, progress);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("plongee-bestiary-updated"));
  }
  return isFirstDiscovery;
}

const MASTERY_TIERS = [
  { min: 12, tier: 3, title: "Maître des Abysses", bonusPct: 30, multiplier: 1.3, nextAt: null },
  { min: 8, tier: 2, title: "Chasseur Pélagique", bonusPct: 20, multiplier: 1.2, nextAt: 12 },
  { min: 4, tier: 1, title: "Éclaireur Récifal", bonusPct: 10, multiplier: 1.1, nextAt: 8 },
  { min: 0, tier: 0, title: "Plongeur Novice", bonusPct: 0, multiplier: 1.0, nextAt: 4 },
];

/**
 * Calcule le palier de maîtrise du Bestiaire et le bonus de revente du tonneau associé.
 * @param {Record<string, number>} [progress]
 */
export function getBestiaryMastery(progress = loadBestiaryProgress()) {
  const safeProgress = progress || {};
  const discoveredCount = BESTIARY_CATALOG.filter((c) => (safeProgress[c.id] || 0) > 0).length;
  const total = BESTIARY_CATALOG.length;
  const matched = MASTERY_TIERS.find((t) => discoveredCount >= t.min) || MASTERY_TIERS.at(-1);
  return {
    discoveredCount,
    total,
    tier: matched.tier,
    title: matched.title,
    bonusPct: matched.bonusPct,
    multiplier: matched.multiplier,
    nextAt: matched.nextAt,
  };
}
