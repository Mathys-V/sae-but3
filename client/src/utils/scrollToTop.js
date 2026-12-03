/**
 * Remet le défilement tout en haut sur l'ensemble des conteneurs possibles
 * (window, documentElement, body, #root et le wrapper .casino-layout qui gère le scroll vertical).
 */
export function scrollAppToTop() {
  if (typeof window === "undefined") return;

  const applyReset = () => {
    window.scrollTo(0, 0);
    if (document.documentElement) document.documentElement.scrollTop = 0;
    if (document.body) document.body.scrollTop = 0;
    const rootEl = document.getElementById("root");
    if (rootEl) rootEl.scrollTop = 0;
    const layoutEls = document.querySelectorAll(".casino-layout");
    for (const el of layoutEls) {
      el.scrollTop = 0;
    }
  };

  applyReset();
  if (typeof window.requestAnimationFrame === "function") {
    window.requestAnimationFrame(applyReset);
  }
}
