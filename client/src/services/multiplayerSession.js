/**
 * Contexte de session multijoueur transmis du Salon (/salon) vers les pages de jeux.
 */
import { useAuthStore } from "../store/authStore.js";

const ACTIVE_MULTI_KEY = "evil_active_multiplayer_game";
const ROOM_STORAGE_KEY = "evil_multiplayer_room";
export const MULTIPLAYER_ROOM_CHANGED_EVENT = "evil-multiplayer-room-changed";

function dispatchRoomChanged(detail) {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent(MULTIPLAYER_ROOM_CHANGED_EVENT, { detail }));
  } catch {
    /* ignore */
  }
}

export function buildRoomSnapshotFromSession(session, extra = {}) {
  if (!session?.session_id) return null;
  const players = Array.isArray(session.players) ? session.players : [];
  const hostPlayer = players.find((player) => player.role === "host");
  const code = session.invite_code || session.code || "";
  return {
    code,
    invite_code: code,
    mode: extra.mode || session.mode || "join",
    host: extra.host || hostPlayer?.pseudo || session.host || "Hôte",
    session_id: session.session_id,
    host_id: session.host_id,
    game_id: session.game_id ?? null,
    game_name: session.game_name ?? null,
    game_slug: session.game_slug ?? null,
    game_route: session.game_route ?? null,
    world_seed: session.world_seed ?? null,
    max_players: session.max_players || 4,
    status: session.status || "waiting",
    players,
  };
}

export function buildLaunchPayloadFromSession(session) {
  if (!session?.session_id || !session?.game_route) return null;
  const players = Array.isArray(session.players) ? session.players : [];
  return {
    session_id: session.session_id,
    host_id: session.host_id,
    game_id: session.game_id,
    slug: session.game_slug,
    route: session.game_route,
    world_seed: session.world_seed ?? null,
    players,
    playerCount: players.length,
  };
}

export function saveRoomSnapshot(session, extra = {}) {
  const normalized = buildRoomSnapshotFromSession(session, extra);
  if (!normalized) return null;
  try {
    sessionStorage.setItem(ROOM_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    /* stockage indisponible */
  }
  dispatchRoomChanged(normalized);
  return normalized;
}

export function loadRoomSnapshot() {
  try {
    const raw = sessionStorage.getItem(ROOM_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.session_id) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearRoomSnapshot() {
  try {
    sessionStorage.removeItem(ROOM_STORAGE_KEY);
  } catch {
    /* ignore */
  }
  dispatchRoomChanged(null);
}

export function saveActiveMultiplayerContext(payload) {
  if (!payload?.session_id) return;
  try {
    sessionStorage.setItem(ACTIVE_MULTI_KEY, JSON.stringify(payload));
  } catch {
    /* stockage indisponible */
  }
}

export function loadActiveMultiplayerContext(expectedSlug = null) {
  try {
    const raw = sessionStorage.getItem(ACTIVE_MULTI_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.session_id) return null;
    if (expectedSlug && parsed.slug && parsed.slug !== expectedSlug) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearActiveMultiplayerContext() {
  try {
    sessionStorage.removeItem(ACTIVE_MULTI_KEY);
  } catch {
    /* ignore */
  }
}

export function clearAllMultiplayerStorage() {
  clearActiveMultiplayerContext();
  clearRoomSnapshot();
}

export function normalizePlayerEntry(player, currentUserId) {
  const uid = String(player?.user_id ?? player?.id ?? "");
  return {
    ...player,
    id: uid,
    user_id: player?.user_id ?? (uid ? Number(uid) : undefined),
    pseudo: player?.pseudo || `Joueur-${uid}`,
    avatar: player?.avatar || "Icon1",
    isMe: currentUserId != null && uid === String(currentUserId),
  };
}

/**
 * Résout de manière uniforme le contexte multijoueur d'un jeu lancé depuis le salon ou via props.
 */
export function resolveGameMultiplayerContext(
  locationState,
  props = {},
  expectedSlug = null,
) {
  const { userId } = useAuthStore.getState();
  const isExplicitSolo = Boolean(locationState?.solo);
  if (isExplicitSolo) {
    clearActiveMultiplayerContext();
  }
  const stateCtx = isExplicitSolo ? null : (locationState?.multiplayer || null);
  const storedCtx = !isExplicitSolo && !stateCtx
    ? loadActiveMultiplayerContext(expectedSlug)
    : null;
  const routeCtx = stateCtx || storedCtx;

  const hasRouteMulti = Boolean(routeCtx?.session_id);
  const hasPropMulti = Boolean(props?.isMultiplayer);
  const isMultiplayer = hasRouteMulti || hasPropMulti;

  if (!isMultiplayer) {
    return {
      isMultiplayer: false,
      fromSalon: false,
      sessionId: null,
      hostId: null,
      isHost: false,
      myId: userId != null ? String(userId) : "local",
      worldSeed: null,
      players: [],
      playerCount: 1,
    };
  }

  const rawPlayers = routeCtx?.players || props?.playerList || [];
  const players = rawPlayers.map((p) => normalizePlayerEntry(p, userId));
  const sessionId = Number(routeCtx?.session_id ?? props?.sessionId ?? 0) || null;
  const hostId = routeCtx?.host_id != null ? Number(routeCtx.host_id) : null;
  const myId = userId != null ? String(userId) : "local";

  return {
    isMultiplayer: true,
    fromSalon: hasRouteMulti,
    sessionId,
    hostId,
    isHost: hostId != null && userId != null && hostId === Number(userId),
    myId,
    worldSeed: routeCtx?.world_seed ? Number(routeCtx.world_seed) : null,
    players,
    playerCount: Math.max(1, players.length),
  };
}
