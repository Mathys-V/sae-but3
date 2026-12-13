import { useEffect, useMemo, useRef, useState } from "react";
import { Outlet, Link, useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useAuthStore } from "../store/authStore";
import evilJVLogo from "../assets/icons/evilJVLogo.png";
import { useEconomyStore } from "../game/casino/economyStore";
import { useKeybindingsStore } from "../store/keybindingsStore";
import { useIhmStore } from "../game/ihm/store/ihmStore";
import { resetStatsToDefaults } from "../game/plongee/entities/stats";
import {
  clearLegacyGlobalGameKeys,
  syncAllProgressFromServer,
} from "../utils/accountStorage";
import { useAudioSettingsStore } from "../store/audioSettingsStore";
import { confirmDialog, getAccountPersistenceNote } from "../store/dialogStore";
import PixelDialogModal from "../components/PixelDialogModal";
import { loadDiplomaData } from "../game/boss/bossPersistence";
import { scrollAppToTop } from "../utils/scrollToTop";
import { useSiteAudio } from "../utils/siteAudio";
import { resolveAvatarSrc } from "../utils/avatar";
import {
  fetchCurrentMultiplayerSession,
  leaveMultiplayerSession,
  logoutUser,
} from "../services/api";
import {
  clearActiveMultiplayerContext,
  clearAllMultiplayerStorage,
  loadRoomSnapshot,
  MULTIPLAYER_ROOM_CHANGED_EVENT,
  saveActiveMultiplayerContext,
  saveRoomSnapshot,
} from "../services/multiplayerSession";
import { connectSocket, disconnectSocket, getSocket } from "../services/socket";
import rouletteBackground from "../assets/backgrounds/roulettebg.png";
import tableBackground from "../assets/backgrounds/tablebg.webp";

function getPageBackground(pathname) {
  if (pathname === "/blackjack") return tableBackground;
  if (pathname === "/machine") return rouletteBackground;
}

const PIXEL_SPRITES = {
  home: [
    "...XX...",
    "..XXXX..",
    ".XXXXXX.",
    "XXXXXXXX",
    ".XXXXXX.",
    ".XX..XX.",
    ".XX..XX.",
    "........",
  ],
  menu: [
    "........",
    "XXXXXXXX",
    "........",
    "XXXXXXXX",
    "........",
    "XXXXXXXX",
    "........",
    "........",
  ],
  sound: [
    "...X....",
    "..XX..X.",
    "XXXX...X",
    "XXXX...X",
    "XXXX...X",
    "..XX..X.",
    "...X....",
    "........",
  ],
  mute: [
    "...X....",
    "..XX.X.X",
    "XXXX..X.",
    "XXXX.X.X",
    "XXXX....",
    "..XX....",
    "...X....",
    "........",
  ],
  power: [
    "...XX...",
    "X..XX..X",
    "X..XX..X",
    "X......X",
    "X......X",
    ".X....X.",
    "..XXXX..",
    "........",
  ],
};

function PixelIcon({ name, size = 18 }) {
  const rows = PIXEL_SPRITES[name];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 8 8"
      fill="currentColor"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className="evh__sprite"
    >
      {rows.flatMap((row, y) =>
        [...row].map((c, x) =>
          c === "X" ? (
            <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" />
          ) : null,
        ),
      )}
    </svg>
  );
}

function UserProfileBadge({ user, isGuest, role, avatar, graduated }) {
  if (!user) return null;
  const fallbackSrc = resolveAvatarSrc(null, role);
  return (
    <Link
      to="/evil/profil"
      className="evh__profile"
      aria-label={`Ouvrir le profil de ${user}`}
      title={
        isGuest ? "Ouvrir mon profil (session invité)" : "Ouvrir mon profil"
      }
    >
      <img
        src={resolveAvatarSrc(avatar, role)}
        alt="Avatar du joueur"
        onError={(e) => {
          if (e.currentTarget.dataset.fallbackApplied) return;
          e.currentTarget.dataset.fallbackApplied = "1";
          e.currentTarget.src = fallbackSrc;
        }}
        className="evh__avatar pixelated"
      />
      <span className="evh__username">{user}</span>
      {graduated && (
        <span
          className="evh__tag hidden md:inline"
          title="Diplômé du B.U.T. Informatique"
        >
          🎓 Diplômé
        </span>
      )}
      {role === "admin" && (
        <span className="evh__tag evh__tag--admin hidden sm:inline">Admin</span>
      )}
    </Link>
  );
}

const BACKGROUND_BY_ROUTE = {
  "/evil": "/assets/ui/fonds_site/bg_accueil.png",
  "/evil/jeux": "/assets/ui/fonds_site/bg_catalogue_jeux.png",
  "/evil/admin": "/assets/ui/fonds_site/bg_admin_moderation.png",
  "/evil/parametres": "/assets/ui/fonds_site/bg_parametres_options.png",
  "/evil/profil": "/assets/ui/fonds_site/bg_parametres_options.png",
  "/evil/jeux/ihm-clash": "/assets/ui/fonds_site/bg_jeu_oeil_critique.png",
  "/evil/jeux/plongee": "/assets/ui/fonds_site/bg_jeu_odyssee.png",
  "/evil/jeux/boss-final": "/assets/boss/bg_amphi_boss.png",
  "/evil/jeux/tutoriel": "/assets/tuto/bg_salle_tuto.png",
  "/multijoueur": "/assets/ui/fonds_site/bg_salon_multijoueur.png",
};

function getCastleBackgroundStyle(pathname) {
  const bgImage = BACKGROUND_BY_ROUTE[pathname];
  if (!bgImage) return undefined;
  return {
    backgroundImage: `linear-gradient(rgba(10, 10, 16, 0.30), rgba(5, 5, 8, 0.40)), url("${bgImage}")`,
    backgroundPosition: pathname === "/salon" ? "top center" : "center",
    backgroundRepeat: "no-repeat",
    backgroundSize: "cover",
    backgroundAttachment: pathname === "/salon" ? "scroll" : "fixed",
  };
}

function getLayoutContentClass(isDiving, isSalon, isCasino, isBossRoute) {
  if (isDiving)
    return "flex-1 w-full p-0 overflow-hidden flex flex-col min-h-0";
  if (isSalon) return "flex-1 w-full salon-layout-stage";
  if (isCasino) return "flex-1 w-full casino-page-stage";
  if (isBossRoute) return "flex-1 w-full max-w-7xl mx-auto px-3 sm:px-5 py-1";
  return "flex-1 w-full max-w-7xl mx-auto p-6";
}

const MULTIPLAYER_GAME_ROUTES = new Set([
  "/evil/jeux/plongee",
  "/evil/jeux/ihm-clash",
  "/evil/jeux/boss-final",
  "/blackjack",
]);

function LayoutContent({
  isCasino,
  isBlackjack,
  isProfileQuestionnaireRoute,
  contentClassName,
  contentStyle,
  location,
  shouldReduceMotion,
}) {
  let content = <Outlet />;
  if (isCasino) {
    content = (
      <div className={isBlackjack ? "w-full" : "max-w-7xl mx-auto p-6"}>
        <Outlet />
      </div>
    );
  } else if (isProfileQuestionnaireRoute) {
    content = (
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={location.pathname}
          className="profile-questionnaire-motion"
          initial={
            shouldReduceMotion
              ? { opacity: 1 }
              : { opacity: 0, filter: "blur(14px)" }
          }
          animate={{ opacity: 1, filter: "blur(0px)" }}
          exit={
            shouldReduceMotion
              ? { opacity: 0 }
              : { opacity: 0, filter: "blur(10px)" }
          }
          transition={{
            duration: shouldReduceMotion ? 0.01 : 0.62,
            ease: [0.22, 1, 0.36, 1],
          }}
        >
          <Outlet />
        </motion.div>
      </AnimatePresence>
    );
  }

  return (
    <div className={contentClassName} style={contentStyle}>
      {content}
    </div>
  );
}

function EvilHeader({
  location,
  role,
  coins,
  user,
  isGuest,
  avatar,
  graduated,
  activeRoom,
  muted,
  toggleMute,
  handleLogout,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onPointerDown = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  const isHome = location.pathname === "/evil";
  const isGames = location.pathname.startsWith("/evil/jeux");
  const isMulti =
    location.pathname.startsWith("/multijoueur") ||
    location.pathname === "/salon";
  const isAdminRoute = location.pathname === "/evil/admin";
  const isOptions = location.pathname === "/evil/parametres";

  return (
    <header className="evh font-vcr">
      <div className="evh__left">
        <nav className="evh__nav" aria-label="Navigation principale">
          <Link
            to="/evil"
            className="flex items-center transition-transform active:scale-95 shrink-0"
            title="Accueil Evil MesCours"
          >
            <img
              src={evilJVLogo}
              alt="Logo EvilJV"
              className="evh__logo pixelated"
            />
          </Link>

          <Link
            to="/evil/jeux"
            className={`evh__link ${isGames ? "is-active" : ""}`}
            aria-current={isGames ? "page" : undefined}
          >
            <img
              src="/assets/ui/Barre-de-Navigation/sprites/gamepad-32.png"
              alt=""
              className="evh__sprite pixelated"
            />
            <span className="hidden sm:inline">Mes jeux</span>
          </Link>

          <Link
            to="/multijoueur"
            className={`evh__link ${isMulti ? "is-active" : ""}`}
            aria-current={isMulti ? "page" : undefined}
            title="Ouvrir les salons multijoueurs"
          >
            <img
              src="/assets/ui/Barre-de-Navigation/sprites/multiplayer-32.png"
              alt=""
              className="evh__sprite pixelated"
            />
            <span className="hidden lg:inline">Multijoueur</span>
          </Link>

          {activeRoom?.session_id && location.pathname !== "/salon" && (
            <Link
              to="/salon"
              state={{ room: activeRoom }}
              className="evh__cta"
              title={`Retourner dans le salon ${activeRoom.invite_code || activeRoom.code || ""}`}
            >
              <span>↩</span>
              <span className="hidden md:inline">
                Salon {activeRoom.invite_code || activeRoom.code}
              </span>
              <span className="md:hidden">Salon</span>
            </Link>
          )}

          {/* Onglet d'Administration & Modération si l'utilisateur est admin */}
          {role === "admin" && (
            <Link
              to="/evil/admin"
              className={`evh__link evh__link--admin ${isAdminRoute ? "is-active" : ""}`}
              aria-current={isAdminRoute ? "page" : undefined}
              title="Panneau de modération et statistiques"
            >
              <img
                src="/assets/ui/Barre-de-Navigation/sprites/shield-32.png"
                alt=""
                className="evh__sprite pixelated"
              />
              <span className="hidden sm:inline">Modération</span>
            </Link>
          )}
        </nav>
      </div>

      <div className="evh__right">
        {/* Solde de Coins dynamique */}
        <div
          className="evh__coins"
          title="Pièces démoniaques récoltées"
          aria-label={`${coins} coins`}
        >
          <img
            src="/assets/ui/Barre-de-Navigation/sprites/coin-32.png"
            alt=""
            className="evh__coin pixelated"
          />
          <span>{coins}</span>
        </div>

        <UserProfileBadge
          user={user}
          isGuest={isGuest}
          role={role}
          avatar={avatar}
          graduated={graduated}
        />

        {!user && (
          <Link to="/connexionMCJV" className="evh__cta">
            <span>Connexion</span>
          </Link>
        )}

        {/* Menu : son, options, quitter */}
        <div className="evh__menuwrap" ref={menuRef}>
          <button
            type="button"
            className="evh__iconbtn"
            onClick={() => setMenuOpen((o) => !o)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-label="Menu : son, options, quitter"
            title="Menu"
          >
            <PixelIcon name="menu" size={20} />
          </button>

          {menuOpen && (
            <div className="evh__menu" role="menu">
              <button
                type="button"
                role="menuitem"
                className="evh__row"
                onClick={toggleMute}
                title={
                  muted ? "Réactiver le son du site" : "Couper le son du site"
                }
              >
                <PixelIcon name={muted ? "mute" : "sound"} />
                <span>{muted ? "Son : coupé" : "Son : activé"}</span>
              </button>

              <Link
                to="/evil/parametres"
                role="menuitem"
                className={`evh__row ${isOptions ? "is-active" : ""}`}
                onClick={() => setMenuOpen(false)}
                title="Paramètres & Profil"
              >
                <img
                  src="/assets/ui/Barre-de-Navigation/sprites/gear-32.png"
                  alt=""
                  className="evh__sprite pixelated"
                />
                <span>Options</span>
              </Link>

              {user && (
                <>
                  <div className="evh__sep" role="separator" />
                  <button
                    type="button"
                    role="menuitem"
                    className="evh__row evh__row--danger"
                    onClick={() => {
                      setMenuOpen(false);
                      handleLogout();
                    }}
                    title="Se déconnecter"
                  >
                    <PixelIcon name="power" />
                    <span>Quitter</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

function EvilLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const shouldReduceMotion = useReducedMotion();
  const isDiving = location.pathname.includes("/plongee");
  const isBossRoute = location.pathname === "/evil/jeux/boss-final";
  const isCompactArenaRoute =
    location.pathname === "/evil/jeux/boss-final" ||
    location.pathname === "/evil/jeux/tutoriel";
  const isSalon = location.pathname === "/salon";
  const { muted, toggleMute } = useAudioSettingsStore();
  useSiteAudio(location.pathname);
  const {
    user,
    userId,
    token,
    role,
    isGuest,
    guestSessionId,
    avatar,
    logout,
    setSessionNotice,
  } = useAuthStore();
  const { coins, reloadForCurrentAccount } = useEconomyStore();
  const syncKeybindingsFromServer = useKeybindingsStore(
    (s) => s.syncFromServer,
  );
  const [diplomaTick, setDiplomaTick] = useState(0);
  const [activeRoom, setActiveRoom] = useState(() => loadRoomSnapshot());
  const pathnameRef = useRef(location.pathname);

  useEffect(() => {
    pathnameRef.current = location.pathname;
  }, [location.pathname]);

  useEffect(() => {
    scrollAppToTop();
  }, [location.pathname]);

  useEffect(() => {
    const onRoomChanged = (event) => {
      setActiveRoom(event?.detail || loadRoomSnapshot());
    };
    window.addEventListener(MULTIPLAYER_ROOM_CHANGED_EVENT, onRoomChanged);
    return () => {
      window.removeEventListener(MULTIPLAYER_ROOM_CHANGED_EVENT, onRoomChanged);
    };
  }, []);

  useEffect(() => {
    if (!token || isGuest) {
      clearActiveMultiplayerContext();
      return undefined;
    }
    let active = true;
    void fetchCurrentMultiplayerSession(token).then((res) => {
      if (!active || !res?.success) return;
      const srvSession = res.data?.session || null;
      if (srvSession) {
        setActiveRoom(saveRoomSnapshot(srvSession));
      } else {
        clearAllMultiplayerStorage();
        setActiveRoom(null);
      }
    });
    return () => {
      active = false;
    };
  }, [token, isGuest, userId]);

  const displayedActiveRoom = token && !isGuest ? activeRoom : null;
  const activeRoomSessionId = displayedActiveRoom?.session_id || null;

  useEffect(() => {
    if (!token || isGuest || !activeRoomSessionId) return undefined;
    let socket = null;
    try {
      socket = connectSocket();
    } catch {
      return undefined;
    }

    const joinRoom = () => {
      socket.emit("join_room", { session_id: activeRoomSessionId });
    };
    const onRoomState = (snapshot) => {
      if (
        !snapshot ||
        Number(snapshot.session_id) !== Number(activeRoomSessionId)
      ) {
        return;
      }
      const stillMember =
        userId == null ||
        !Array.isArray(snapshot.players) ||
        snapshot.players.some((p) => Number(p.user_id) === Number(userId));
      if (snapshot.status === "finished" || !stillMember) {
        clearAllMultiplayerStorage();
        if (pathnameRef.current === "/salon") {
          navigate("/multijoueur", { replace: true });
        }
        return;
      }
      saveRoomSnapshot(snapshot);
    };
    const onGameStarted = (payload) => {
      if (
        !payload ||
        Number(payload.session_id) !== Number(activeRoomSessionId)
      ) {
        return;
      }
      if (!payload.route) return;
      saveActiveMultiplayerContext(payload);
      if (pathnameRef.current !== payload.route) {
        navigate(payload.route, { state: { multiplayer: payload } });
      }
    };
    const onReturnedSalon = (payload) => {
      if (
        payload?.session_id &&
        Number(payload.session_id) !== Number(activeRoomSessionId)
      ) {
        return;
      }
      clearActiveMultiplayerContext();
      if (MULTIPLAYER_GAME_ROUTES.has(pathnameRef.current)) {
        navigate("/salon", { state: { room: loadRoomSnapshot() } });
      }
    };

    socket.on("room_state", onRoomState);
    socket.on("game_started", onGameStarted);
    socket.on("room_returned_salon", onReturnedSalon);
    socket.on("connect", joinRoom);
    if (socket.connected) joinRoom();

    return () => {
      socket.off("room_state", onRoomState);
      socket.off("game_started", onGameStarted);
      socket.off("room_returned_salon", onReturnedSalon);
      socket.off("connect", joinRoom);
    };
  }, [token, isGuest, activeRoomSessionId, userId, navigate]);

  // Déconnexion immédiate si ce compte est ouvert sur une autre machine
  useEffect(() => {
    if (!token || isGuest) return undefined;

    const triggerForcedLogout = (reason) => {
      disconnectSocket();
      clearAllMultiplayerStorage();
      resetStatsToDefaults();
      setSessionNotice(
        reason || "Votre compte vient d'être connecté sur une autre machine.",
      );
      logout();
      reloadForCurrentAccount();
      navigate("/connexionMCJV", { replace: true });
    };

    const onForceLogoutSocket = (payload) => {
      triggerForcedLogout(payload?.reason);
    };
    const onSessionReplacedEvent = (event) => {
      triggerForcedLogout(event?.detail?.reason);
    };

    let socket = null;
    try {
      socket = connectSocket();
      socket.on("force_logout", onForceLogoutSocket);
    } catch {
      socket = null;
    }
    window.addEventListener("evil-session-replaced", onSessionReplacedEvent);

    return () => {
      socket?.off("force_logout", onForceLogoutSocket);
      window.removeEventListener(
        "evil-session-replaced",
        onSessionReplacedEvent,
      );
    };
  }, [
    token,
    isGuest,
    logout,
    setSessionNotice,
    reloadForCurrentAccount,
    navigate,
  ]);

  const diplomaData = useMemo(
    () => loadDiplomaData(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [userId, isGuest, guestSessionId, diplomaTick],
  );

  useEffect(() => {
    const refreshDiploma = () => setDiplomaTick((t) => t + 1);
    window.addEventListener("evil-boss-diploma-updated", refreshDiploma);
    window.addEventListener("evil-account-progress-synced", refreshDiploma);
    window.addEventListener("evil-account-changed", refreshDiploma);
    return () => {
      window.removeEventListener("evil-boss-diploma-updated", refreshDiploma);
      window.removeEventListener(
        "evil-account-progress-synced",
        refreshDiploma,
      );
      window.removeEventListener("evil-account-changed", refreshDiploma);
    };
  }, []);

  // Isolation complète par compte : reset des états en mémoire + hydratation BDD si connecté
  useEffect(() => {
    clearLegacyGlobalGameKeys();
    resetStatsToDefaults();
    reloadForCurrentAccount();
    useIhmStore.getState().resetGame();

    if (token && !isGuest) {
      void syncKeybindingsFromServer(token);
      void syncAllProgressFromServer().then((synced) => {
        if (synced) {
          reloadForCurrentAccount();
        }
      });
    }
  }, [
    userId,
    token,
    isGuest,
    guestSessionId,
    syncKeybindingsFromServer,
    reloadForCurrentAccount,
  ]);

  const handleLogout = async () => {
    const confirmed = await confirmDialog({
      title: "Se déconnecter d'EvilJV ?",
      message: isGuest
        ? "Vous êtes en session Invité : quitter maintenant fermera cette session."
        : "Voulez-vous fermer votre session et revenir à l'écran de connexion ?",
      consequences: [getAccountPersistenceNote(isGuest)],
      confirmLabel: "Se déconnecter",
      cancelLabel: "Rester",
      danger: isGuest,
    });
    if (!confirmed) return;

    const currentSid = activeRoom?.session_id || loadRoomSnapshot()?.session_id;
    if (currentSid && token) {
      getSocket()?.emit("leave_room", { session_id: currentSid });
      await leaveMultiplayerSession(token, currentSid).catch(() => {});
    }
    if (token && !isGuest) {
      void logoutUser(token);
    }
    disconnectSocket();
    clearAllMultiplayerStorage();
    resetStatsToDefaults();
    logout();
    reloadForCurrentAccount();
    navigate("/connexionMCJV");
  };

  const isCasino = ["/casino", "/machine", "/blackjack"].includes(
    location.pathname,
  );
  const isBlackjack = location.pathname === "/blackjack";
  const isProfileQuestionnaireRoute = [
    "/evil/profil",
    "/evil/profil/questionnaire",
  ].includes(location.pathname);
  const castleBgStyle = getCastleBackgroundStyle(location.pathname);
  const hasCustomBg = isCasino || isSalon || Boolean(castleBgStyle);
  const pageBackground = getPageBackground(location.pathname);
  const casinoIntroBackground = location.pathname === "/casino";
  const contentClassName = isProfileQuestionnaireRoute
    ? "flex-1 w-full p-0"
    : isBlackjack
      ? "flex-1 w-full casino-page-stage blackjack-page-stage"
      : getLayoutContentClass(isDiving, isSalon, isCasino, isBossRoute);

  let casinoBackgroundImage = `url("${pageBackground}")`;
  if (casinoIntroBackground) {
    casinoBackgroundImage = `linear-gradient(rgb(0 0 0 / 42%), rgb(0 0 0 / 42%)), url("${pageBackground}")`;
  }
  const contentStyle = isCasino
    ? {
        backgroundImage: casinoBackgroundImage,
        backgroundPosition: "center top",
        backgroundRepeat: "no-repeat",
        backgroundSize: "cover",
      }
    : undefined;
  const footerClassName = casinoIntroBackground
    ? "casino-intro-footer footer-rpg text-center p-3 text-xs text-amber-100/80 shrink-0 font-vcr tracking-wide"
    : "footer-rpg text-center p-3 text-xs text-amber-100/80 shrink-0 font-vcr tracking-wide";

  return (
    <div
      className={`min-h-screen ${hasCustomBg ? "" : "bg-gray-950"} casino-layout text-gray-100 font-sans flex flex-col`}
      style={isSalon ? undefined : castleBgStyle}
    >
      {/* Barre de navigation Pixel RPG sobre & lumineuse */}
      <EvilHeader
        location={location}
        role={role}
        coins={coins}
        user={user}
        isGuest={isGuest}
        avatar={avatar}
        graduated={Boolean(diplomaData)}
        activeRoom={displayedActiveRoom}
        muted={muted}
        toggleMute={toggleMute}
        handleLogout={handleLogout}
      />

      {/* Contenu dynamique des pages */}
      <LayoutContent
        isCasino={isCasino}
        isBlackjack={isBlackjack}
        isProfileQuestionnaireRoute={isProfileQuestionnaireRoute}
        contentClassName={contentClassName}
        contentStyle={contentStyle}
        location={location}
        shouldReduceMotion={shouldReduceMotion}
      />

      {/* Footer fixe visible sur toutes les pages (masqué dans les arènes 2D) */}
      {!isDiving && !isCompactArenaRoute && (
        <footer className={footerClassName}>
          Projet étudiant SAE — Evil MesCoursJV
        </footer>
      )}

      <PixelDialogModal />
    </div>
  );
}

export default EvilLayout;
