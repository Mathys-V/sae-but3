import test from "node:test";
import assert from "node:assert/strict";

import { normalizeAvatarId, resolveAvatarSrc } from "./avatar.js";

test("normalizeAvatarId valide Icon1..Icon48 et applique un fallback sûr sur les anciens chemins", () => {
  assert.equal(normalizeAvatarId("Icon1", "player"), "Icon1");
  assert.equal(normalizeAvatarId("Icon48", "player"), "Icon48");
  assert.equal(normalizeAvatarId("Icon12.png", "player"), "Icon12");
  assert.equal(normalizeAvatarId("/assets/avatars/prof.png", "admin"), "Icon48");
  assert.equal(normalizeAvatarId("/assets/avatars/alice.png", "player"), "Icon1");
  assert.equal(normalizeAvatarId(null, "admin"), "Icon48");
  assert.equal(normalizeAvatarId("", "player"), "Icon1");
  assert.equal(normalizeAvatarId("Icon99", "player"), "Icon1");
});

test("resolveAvatarSrc génère toujours un chemin valide vers Icones_profil", () => {
  assert.equal(
    resolveAvatarSrc("/assets/avatars/prof.png", "admin"),
    "/assets/ui/Barre-de-Navigation/Icones_profil/Icon48.png",
  );
  assert.equal(
    resolveAvatarSrc("Icon7", "player"),
    "/assets/ui/Barre-de-Navigation/Icones_profil/Icon7.png",
  );
});
