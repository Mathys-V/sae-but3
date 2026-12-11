import { useEffect, useState } from "react";
import "./MobileBlocker.css";

const MOBILE_UA_RE =
  /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobi/i;

function detectMobileDevice() {
  if (typeof window === "undefined") return false;
  const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
  if (typeof navigator !== "undefined" && navigator.userAgentData?.mobile) {
    return true;
  }
  if (MOBILE_UA_RE.test(ua)) {
    return true;
  }
  const isCoarsePointer = Boolean(
    window.matchMedia?.("(pointer: coarse)")?.matches,
  );
  if (isCoarsePointer && window.innerWidth < 1024) {
    return true;
  }
  return window.innerWidth < 768;
}

function MobileBlocker({ children }) {
  const [isMobile, setIsMobile] = useState(() => detectMobileDevice());

  useEffect(() => {
    const check = () => setIsMobile(detectMobileDevice());
    window.addEventListener("resize", check);
    window.addEventListener("orientationchange", check);
    return () => {
      window.removeEventListener("resize", check);
      window.removeEventListener("orientationchange", check);
    };
  }, []);

  if (isMobile) {
    return (
      <main className="mobile-blocker-screen" aria-live="polite">
        <section className="mobile-blocker-card">
          <div className="mobile-blocker-badge">ACCÈS ORDINATEUR REQUIS</div>
          <h1 className="mobile-blocker-title">EVIL MESCOURSJV</h1>
          <p className="mobile-blocker-lead">
            Cette plateforme et ses mini-jeux ne sont pas disponibles sur
            smartphone ou tablette.
          </p>
          <p className="mobile-blocker-detail">
            Pour profiter de l&apos;expérience complète et des contrôles adaptés
            au clavier (et pavé numérique), connecte-toi depuis un{" "}
            <strong>ordinateur</strong>.
          </p>
        </section>
      </main>
    );
  }

  return children;
}

export default MobileBlocker;
