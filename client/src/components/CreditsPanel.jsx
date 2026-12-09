import { useState } from "react";
import { CREDITS_SECTIONS } from "../data/creditsData.js";

function getLicenseBadgeClass(license) {
  if (license.startsWith("CC0") || license.startsWith("SIL")) {
    return "bg-emerald-950/90 text-emerald-200 border-emerald-500";
  }
  if (license.startsWith("CC-BY") || license.startsWith("CraftPix") || license.startsWith("itch.io")) {
    return "bg-sky-950/90 text-sky-200 border-sky-400";
  }
  return "bg-amber-950/90 text-amber-200 border-amber-400";
}

function CreditItemRow({ item }) {
  return (
    <li className="bg-[#141a2b] border border-[#9e7b36]/60 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
      <div className="space-y-1 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold text-xs sm:text-sm text-amber-100 font-sans">
            {item.author}
          </span>
          <span
            className={`text-[10px] font-vcr px-1.5 py-0.5 border ${getLicenseBadgeClass(item.license)}`}
          >
            {item.license}
          </span>
        </div>
        <p className="text-xs text-slate-200 font-sans">{item.work}</p>
        <p className="text-[11px] text-slate-400 font-mono break-all">
          {item.asset}
        </p>
      </div>

      {item.url && (
        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          className="pixel-btn-rpg !px-3 !py-1.5 text-[11px] shrink-0 self-start sm:self-center"
        >
          Source ↗
        </a>
      )}
    </li>
  );
}

/**
 * Onglet Crédits des Options : affiche les auteurs et licences des assets par jeu et page.
 */
export default function CreditsPanel() {
  const [selectedSectionId, setSelectedSectionId] = useState("all");

  const visibleSections =
    selectedSectionId === "all"
      ? CREDITS_SECTIONS
      : CREDITS_SECTIONS.filter((section) => section.id === selectedSectionId);

  return (
    <div className="space-y-5">
      <div className="pixel-rpg-panel p-5 space-y-3">
        <div className="border-b border-[#b58c3c]/45 pb-3">
          <h2 className="font-alagard text-2xl text-amber-200 tracking-wide">
            Crédits &amp; Licences des Assets
          </h2>
          <p className="text-xs text-slate-300 mt-0.5 font-sans leading-relaxed">
            Liste complète des créateurs humains (CC0 / CC-BY / SIL OFL) et des assets originaux produits par l&apos;équipe SAE-BUT3, classée par jeu et par page du site.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSelectedSectionId("all")}
            className={`pixel-btn-rpg !px-3 !py-1.5 text-xs ${
              selectedSectionId === "all" ? "active !border-amber-300 !text-amber-100" : ""
            }`}
          >
            Tout afficher ({CREDITS_SECTIONS.length})
          </button>
          {CREDITS_SECTIONS.map((section) => (
            <button
              key={section.id}
              type="button"
              onClick={() => setSelectedSectionId(section.id)}
              className={`pixel-btn-rpg !px-3 !py-1.5 text-xs ${
                selectedSectionId === section.id ? "active !border-amber-300 !text-amber-100" : ""
              }`}
            >
              <span>{section.icon}</span>
              <span>{section.title.split("—")[0].trim()}</span>
            </button>
          ))}
        </div>
      </div>

      {visibleSections.map((section) => (
        <section key={section.id} className="pixel-rpg-panel p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#b58c3c]/40 pb-2.5">
            <div>
              <h3 className="font-alagard text-xl sm:text-2xl text-amber-200">
                {section.icon} {section.title}
              </h3>
              <p className="text-xs text-slate-300 font-sans mt-0.5">
                {section.description}
              </p>
            </div>
            <span className="font-vcr text-[10px] text-amber-200 bg-[#121829] border border-[#9e7b36]/80 px-2 py-1">
              {section.routeLabel}
            </span>
          </div>

          <ul className="space-y-2">
            {section.items.map((item) => (
              <CreditItemRow key={item.id} item={item} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
