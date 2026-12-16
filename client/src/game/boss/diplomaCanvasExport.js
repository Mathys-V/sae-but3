import { formatSpeedrunTime } from "../../utils/personalRecords.js";

/**
 * Génère et télécharge un certificat de diplôme Pixel RPG officiel au format PNG.
 */
export function downloadDiplomaPng({
  pseudo = "Étudiant",
  mention = "Bien",
  score = 0,
  timeSeconds = 0,
  dateStr = new Date().toLocaleDateString("fr-FR"),
}) {
  if (typeof document === "undefined") return;
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 840;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  // Fond parchemin ardoise-indigo lumineux + bordures dorées
  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  grad.addColorStop(0, "#232c47");
  grad.addColorStop(1, "#161c2f");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = "#e2b857";
  ctx.lineWidth = 10;
  ctx.strokeRect(24, 24, canvas.width - 48, canvas.height - 48);

  ctx.strokeStyle = "#9e7b36";
  ctx.lineWidth = 3;
  ctx.strokeRect(42, 42, canvas.width - 84, canvas.height - 84);

  // En-tête solennel
  ctx.textAlign = "center";
  ctx.fillStyle = "#fcd34d";
  ctx.font = "bold 24px monospace";
  ctx.fillText("RÉPUBLIQUE DES ÉTUDIANTS • EVIL MESCOURSJV", 600, 115);

  ctx.fillStyle = "#fef9c3";
  ctx.font = "bold 52px serif";
  ctx.fillText("DIPLÔME DU B.U.T. INFORMATIQUE", 600, 190);

  ctx.fillStyle = "#cbd5e1";
  ctx.font = "26px sans-serif";
  ctx.fillText("Le Jury d'Examen certifie que l'étudiant(e) :", 600, 275);

  ctx.fillStyle = "#fde047";
  ctx.font = "bold 56px monospace";
  ctx.fillText(String(pseudo).toUpperCase(), 600, 355);

  ctx.fillStyle = "#e2e8f0";
  ctx.font = "22px sans-serif";
  ctx.fillText(
    "a brillamment triomphé des 3 ressources du cursus et vaincu Le Doyen 404",
    600,
    425,
  );
  ctx.fillText(
    "lors de la Soutenance Ultime du Grand Amphithéâtre.",
    600,
    460,
  );

  // Encadré statistiques
  ctx.fillStyle = "rgba(18, 24, 40, 0.9)";
  ctx.fillRect(150, 515, 900, 130);
  ctx.strokeStyle = "#d4a74a";
  ctx.lineWidth = 3;
  ctx.strokeRect(150, 515, 900, 130);

  ctx.fillStyle = "#94a3b8";
  ctx.font = "bold 18px monospace";
  ctx.fillText("MENTION OBTENUE", 320, 558);
  ctx.fillText("SCORE DE SOUTENANCE", 600, 558);
  ctx.fillText("CHRONO", 880, 558);

  ctx.fillStyle = "#fde047";
  ctx.font = "bold 26px monospace";
  ctx.fillText(mention, 320, 608);

  ctx.fillStyle = "#6ee7b7";
  ctx.fillText(`${score} PTS`, 600, 608);

  ctx.fillStyle = "#7dd3fc";
  ctx.fillText(formatSpeedrunTime(timeSeconds), 880, 608);

  // Bas de page & sceau officiel
  ctx.textAlign = "left";
  ctx.fillStyle = "#cbd5e1";
  ctx.font = "18px monospace";
  ctx.fillText(`Délivré le ${dateStr}`, 95, 750);
  ctx.fillText("Sceaux validés : R1.06 • R3.01 • R5.A.06 • BOSS FINAL", 95, 780);

  // Sceau circulaire doré
  ctx.save();
  ctx.translate(975, 735);
  ctx.rotate(-0.18);
  ctx.beginPath();
  ctx.arc(0, 0, 62, 0, Math.PI * 2);
  ctx.fillStyle = "#881337";
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = "#facc15";
  ctx.stroke();
  ctx.fillStyle = "#fef9c3";
  ctx.textAlign = "center";
  ctx.font = "bold 17px monospace";
  ctx.fillText("CERTIFIÉ", 0, -6);
  ctx.fillText("DIPLÔMÉ", 0, 18);
  ctx.restore();

  const safePseudo = String(pseudo || "etudiant")
    .toLowerCase()
    .replaceAll(/[^a-z0-9_-]/g, "_");
  const link = document.createElement("a");
  link.download = `diplome-but-info-${safePseudo}.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
}
