/**
 * Crédits complets des assets graphiques, sonores et typographiques d'Evil MesCoursJV,
 * classés par jeu et par page pour l'onglet Crédits des Options et CREDITS.md.
 *
 * Format compact (manifeste parsé au chargement) :
 * - Section : "@ id | icône | titre | routes | description"
 * - Élément : "id | asset | oeuvre | auteur | licence | url (ou -)"
 */
const RAW_CREDITS_MANIFEST = `
@ portail | 🏰 | Portail, Navigation, Salon & Typographies | /evil • /multijoueur • /salon • /evil/parametres | Musique d'ambiance du portail, bruitages d'interface, avatars, icônes RPG, polices et décors généraux.
portail-bgm | Musique du portail (bgm_hub_rpg.mp3) | Town Theme RPG (TownTheme.mp3) | cynicmusic (The Cynic Project) | CC0 1.0 | https://opengameart.org/content/town-theme-rpg
portail-ui-click | Sons de clic & onglets (sfx_ui_click.wav, sfx_ui_tab.wav) | 51 UI Sound Effects (click3.wav & dérivés) | Kenney (Kenney Vleugels) | CC0 1.0 | https://opengameart.org/content/51-ui-sound-effects-buttons-switches-and-clicks
portail-ui-hover | Son de survol (sfx_ui_hover.wav) | 512 Sound Effects 8-bit (Blip1.wav atténué) | Juhani Junkala (SubspaceAudio) | CC0 1.0 | https://opengameart.org/content/512-sound-effects-8-bit-style
portail-font-silkscreen | Police pixel interface (Silkscreen-Regular.ttf) | Silkscreen Pixel Font | Jason Kottke | SIL OFL 1.1 | https://fonts.google.com/specimen/Silkscreen
portail-avatars-craftpix | Catalogue des 48 avatars profil (Icon1.png → Icon48.png) | Free Fairy Avatar Icons 32×32 Pixel Art | CraftPix.net | CraftPix Free License | https://craftpix.net/freebies/free-fairy-avatar-icons-32x32-pixel-art/
portail-nav-craftpix | Icônes barre de navigation (gamepad-32.png, shield-32.png) | Gamepads and Controllers Free Pixel Art & Free Shield and Amulet RPG Icons | CraftPix.net | CraftPix Free License | https://craftpix.net/freebies/
portail-pills-toffeecraft | Pilules / badges barre RPG (pill-long.png, pill-med.png) | UI User Interface Pack (UIBundleFree) | ToffeeCraft (itch.io) | itch.io Free License | https://toffeecraft.itch.io/
portail-icons-clockwork | Planches d'icônes RPG (Full Spritesheet 16x16, 32x32, 64x64) | Free - Raven Fantasy Icons | Clockwork Raven (itch.io) | itch.io Free License | https://clockworkraven.itch.io/
portail-ui-original | Fonds de pages (ui/fonds_site/bg_*.png), emblèmes des jeux (ui/games/icon_*.png), multiplayer-32.png | Décors RPG et icônes sur mesure Evil MesCoursJV | Équipe SAE-BUT3 | Original SAE | -

@ tutoriel | 📖 | Tutoriel — Salle d'Intégration | /evil/jeux/tutoriel | Personnage animé CraftPix, Doyen 404 version accueil, décor d'intégration, cibles, portail et bruitages.
tuto-player-craftpix | tuto/player/woodcutter_idle.png, woodcutter_run.png, woodcutter_jump.png, woodcutter_attack.png | Free 3 Character Sprite Sheets Pixel Art (Woodcutter) | CraftPix.net | CraftPix Free License | https://craftpix.net/freebies/free-3-character-sprite-sheets-pixel-art/
tuto-sprites-sae | doyen_404_tuto_sheet.png, bg_salle_tuto.png, tuto_target_bug.png, tuto_portal_gold.png, ui/games/icon_tutoriel.png | Pixel art 16-bit original du Tutoriel EvilJV | Équipe SAE-BUT3 | Original SAE | -
tuto-audio | Musique d'entraînement & bruitages d'interaction | 4 Chiptunes (Adventure), 512 Sound Effects 8-bit & 51 UI Sound Effects | Juhani Junkala (SubspaceAudio) & Kenney | CC0 1.0 | https://opengameart.org/content/4-chiptunes-adventure

@ casino | 🎰 | Casino des Probas & Blackjack (R1.06) | /casino • /machine • /blackjack | Fonds de tables, machine à sous, enseigne Vegas et musiques d'ambiance du casino mathématique.
casino-visuals | slot.png, vegasPanel.png, casinobg.jpg, roulettebg.png, flamingobg.png, tablebg.webp | Décors, machine à sous et tables du Casino Las Probas | Équipe SAE-BUT3 & ressources web libres | Projet SAE | -
casino-audio | Accueil casino.mp3, Casino Chill.mp3, casino machine.mp3 | Bandes-son d'ambiance Casino Las Probas | Ressources audio Casino SAE-BUT3 | Projet SAE | -

@ ihm | 👁️ | L'Œil Critique — Audit IHM (R3.01) | /evil/jeux/ihm-clash | Musique chiptune arcade, effets sonores de validation/erreur et 80 scènes d'audit ergonomique.
ihm-bgm | Musique de fond (bgm_ihm_arcade.ogg) | 4 Chiptunes (Adventure) — 4. Stage Select (2016) | Juhani Junkala (SubspaceAudio) | CC0 1.0 | https://opengameart.org/content/4-chiptunes-adventure
ihm-click | Clic d'interface (sfx_click.wav) | 51 UI Sound Effects (click3.wav) | Kenney (Kenney Vleugels) | CC0 1.0 | https://opengameart.org/content/51-ui-sound-effects-buttons-switches-and-clicks
ihm-sfx | sfx_correct.wav, sfx_streak.wav, sfx_wrong.wav, sfx_tick.wav, sfx_victory.wav | 512 Sound Effects (8-bit Style) | Juhani Junkala (SubspaceAudio) | CC0 1.0 | https://opengameart.org/content/512-sound-effects-8-bit-style
ihm-scenes-sae | 80 scènes interactives d'audit ergonomique, mode X-Ray & HUD | Conception visuelle & pédagogique L'Œil Critique | Équipe SAE-BUT3 | Original SAE | -

@ plongee | 🌊 | L'Odyssée Sous-Marine (R5.A.06) | /evil/jeux/plongee | Plongeur, décors marins, créatures abyssales, requins animés, HUD pixel, musiques et effets sonores.
plongee-ansimuz-diving | player/*.png, obstacles/bubbles.png, enemies/monsters/mine.png | Underwater Diving Pack | Ansimuz (Luis Zuno) | CC0 1.0 | https://opengameart.org/content/underwater-diving-pack
plongee-ansimuz-env | zone1_far_soft.png, zone1_sand.png, zone1_reef.png | Underwater Fantasy Pixel Art Environment | Ansimuz (Luis Zuno) | CC-BY 3.0 | https://opengameart.org/content/underwater-fantasy
plongee-craftpix-bg | surface_ocean_jour.png, background_profondeur2.png, midground_profondeur2.png, rocher-fond*.png | Ocean and Clouds Free & Free Underwater World Pixel Art Backgrounds | CraftPix.net | CraftPix Free License | https://craftpix.net/freebies/
plongee-craftpix-fishing | Boat.png, Fishbarrel3.png, Fishbarrel4.png, Fisherman_idle.png, Fisherman_hurt.png | Free Fishing Game Assets Pixel Art Pack | CraftPix.net | CraftPix Free License | https://craftpix.net/freebies/free-fishing-game-assets-pixel-art-pack/
plongee-craftpix-sea-life | enemies/fishes/ (pieuvre, meduse, tortue, anguille, poisson-lanterne) & bosses/requin/ | Octopus, Jellyfish, Shark and Turtle Free Sprite Pixel Art | CraftPix.net | CraftPix Free License | https://craftpix.net/freebies/octopus-jellyfish-shark-and-turtle-free-sprite-pixel-art/
plongee-craftpix-monsters | sirene-*, monstre-arc, monstre-lance, monstre-pierre, poisson-explosif | Free Underwater Enemies Pixel Art Character Pack | CraftPix.net | CraftPix Free License | https://craftpix.net/freebies/free-underwater-enemies-pixel-art-character-pack/
plongee-mutterpixel-sharks | requin-boss/, requin-marteau/, requin-tigre/ (spr_*_strip9.png) | Free Shark Enemy Pack – Animated Pixel Art | MutterPixel Studio (itch.io) | itch.io Free License | https://mutterpixelstudio.itch.io/
plongee-bars-heyheythere | ui/bar_fill_health.png, ui/bar_fill_mana.png | Pixel Bars Free | heyheythere (itch.io) | itch.io Free License | https://heyheythere.itch.io/pixel-bars-free
plongee-crusenho-ui | ui/UI_Flat_IconArrow01a.png | Complete UI Essential Pack Free | Crusenho (itch.io) | itch.io Free License | https://crusenho.itch.io/complete-ui-essential-pack
plongee-bgm-zone1 | sounds/bgm_zone1_reef.ogg | Underwater Ambient Pad | isaiah658 | CC0 1.0 | https://opengameart.org/content/underwater-ambient-pad
plongee-abyss | sounds/bgm_zone3_abyss.ogg & env/backgrounds/zone3_cave_seamless.png | Dark Cavern Ambient & Blue Cave Background | Contributeurs OpenGameArt | CC0 1.0 | https://opengameart.org/content/dark-cavern-ambient
plongee-boss-bgm | sounds/bgm_boss.ogg & sfx_* (dash, chest, zone_change, air_bubble, air_low, crate_hit, victory, bestiary) | 4 Chiptunes — Boss Fight & 512 Sound Effects 8-bit | Juhani Junkala (SubspaceAudio) | CC0 1.0 | https://opengameart.org/content/4-chiptunes-adventure
plongee-ui-click | sounds/sfx_ui_click.wav | 51 UI Sound Effects (click3.wav) | Kenney (Kenney Vleugels) | CC0 1.0 | https://opengameart.org/content/51-ui-sound-effects-buttons-switches-and-clicks
plongee-sae-original | obstacles/ (air_vent, amphora, debris_*, hazard_*, treasure_chest), items/loots/loot_*.png, bouee_de_mer.png, chain_heavy.png | Obstacles abyssaux, butins du bestiaire, bouée et chaîne | Équipe SAE-BUT3 | Original SAE | -

@ boss | 🎓 | Boss Final — La Soutenance du Doyen 404 | /evil/jeux/boss-final | Sprites 16-bit de l'amphithéâtre final, projectiles, tampons, plongeur en arène et pistes de combat.
boss-sprites | doyen_404_sheet.png, bg_amphi_boss.png, doyen_hand.png, stamp_ajourne.png, ects_coin.png, proj_player_bolt.png, proj_super_ects.png, orb_sonar.png, orb_glitch_404.png, orb_parry_gold.png, wave_shock.png, platform_desk.png, coffee_mug.png, icon_boss_final.png | Pixel art 16-bit original Boss Final Evil MesCoursJV | Équipe SAE-BUT3 | Original SAE | -
boss-player-sprite | Sprite joueur en arène (plongee/player/*) | Underwater Diving Pack | Ansimuz (Luis Zuno) | CC0 1.0 | https://opengameart.org/content/underwater-diving-pack
boss-audio | Musiques Phases 1–4 & SFX de combat | Réutilisation des pistes CC0 (4 Chiptunes, 512 Sound Effects & 51 UI Sound Effects) | Juhani Junkala & Kenney | CC0 1.0 | https://opengameart.org/content/4-chiptunes-adventure
`;

function parseCreditsManifest(rawManifest) {
  const sections = [];
  let current = null;

  for (const rawLine of rawManifest.split("\n")) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith("@")) {
      const [id, icon, title, routeLabel, description] = line
        .slice(1)
        .split("|")
        .map((part) => part.trim());
      current = { id, icon, title, routeLabel, description, items: [] };
      sections.push(current);
      continue;
    }

    if (current) {
      const [id, asset, work, author, license, url] = line
        .split("|")
        .map((part) => part.trim());
      current.items.push({
        id,
        asset,
        work,
        author,
        license,
        url: url && url !== "-" ? url : null,
      });
    }
  }

  return sections;
}

export const CREDITS_SECTIONS = parseCreditsManifest(RAW_CREDITS_MANIFEST);
