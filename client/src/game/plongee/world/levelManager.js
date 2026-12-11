import { createSeededRng } from "../../../utils/seededRandom.js";
import { getPlongeeMultiScaling } from "../core/difficultyScaling.js";
import { clearEnemySyncRegistry, setEnemySyncRole } from "../core/enemySyncRegistry.js";
import { populateZone1 } from "./zone1.js";
import { populateZone2 } from "./zone2.js";
import { populateZone3 } from "./zone3.js";

/**
 * Coordonne la génération procédurale et la répartition des créatures marines, monstres
 * et dangers sur l'intégralité des trois strates de profondeur de l'océan.
 */
export function populateOcean(k, player, options = {}) {
  const BORDER_LEFT = -7800;
  const BORDER_RIGHT = 7800;

  clearEnemySyncRegistry();
  const isMulti = Boolean(options?.isMultiplayer);
  const isHost = isMulti ? Boolean(options?.isHost) : true;
  setEnemySyncRole({ isMultiplayer: isMulti, isHost });

  const playerCount = isMulti ? Math.max(2, options?.playerList?.length || 2) : 1;
  const scaling = getPlongeeMultiScaling(playerCount);
  const seedSource =
    options?.worldSeed || (isMulti && options?.sessionId ? String(options.sessionId) : null);
  const rng = seedSource ? createSeededRng(seedSource) : null;
  const genContext = { rng, scaling, isMultiplayer: isMulti, isHost };

  populateZone1(k, BORDER_LEFT, BORDER_RIGHT, player, genContext);
  populateZone2(k, BORDER_LEFT, BORDER_RIGHT, player, genContext);
  populateZone3(k, BORDER_LEFT, BORDER_RIGHT, player, genContext);
}
