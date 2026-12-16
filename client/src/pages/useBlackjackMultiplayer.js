import { useEffect, useRef, useState } from "react";
import { clearActiveMultiplayerContext } from "../services/multiplayerSession.js";
import { connectSocket } from "../services/socket.js";
import { useEconomyStore } from "../game/casino/economyStore.js";
import {
  pushProgressToServer,
  writeAccountJson,
} from "../utils/accountStorage.js";

function joinBlackjackRoom(
  socket,
  sessionId,
  setMultiError,
  setMultiConnected,
) {
  socket.emit("join_room", { session_id: sessionId }, (response) => {
    if (!response?.success) {
      setMultiError(
        response?.error || "Impossible de rejoindre la table multijoueur.",
      );
      return;
    }
    setMultiConnected(true);
    socket.emit("blackjack_request_state", { session_id: sessionId });
  });
}

function handleBlackjackState(
  payload,
  sessionId,
  myId,
  multiStatsRoundRef,
  setMultiError,
  setMultiState,
  setRoundStats,
) {
  if (Number(payload?.session_id) !== sessionId) return;
  setMultiError(null);
  setMultiState(payload);
  if (
    payload?.phase !== "finished" ||
    !(Number(payload.round) > multiStatsRoundRef.current)
  ) {
    return;
  }
  multiStatsRoundRef.current = Number(payload.round);
  const me = (payload.players || []).find(
    (entry) => String(entry.user_id) === myId,
  );
  if (!me?.result) return;
  const key =
    me.result === "win" || me.result === "blackjack"
      ? "wins"
      : me.result === "push"
        ? "pushes"
        : "losses";
  setRoundStats((previous) => {
    const next = { ...previous, [key]: previous[key] + 1 };
    writeAccountJson("blackjackStats", next);
    pushProgressToServer("blackjackStats", next);
    return next;
  });
}

function handleBlackjackError(payload, sessionId, setMultiError) {
  if (payload?.session_id != null && Number(payload.session_id) !== sessionId) {
    return;
  }
  setMultiError(payload?.error || "Action impossible.");
}

function handleSalonReturn(payload, sessionId, navigate) {
  if (payload?.session_id != null && Number(payload.session_id) !== sessionId) {
    return;
  }
  clearActiveMultiplayerContext();
  navigate("/salon");
}

export default function useBlackjackMultiplayer({
  isMultiplayer,
  sessionId: rawSessionId,
  myId,
  propSocket,
  navigate,
  setRoundStats,
}) {
  const [multiState, setMultiState] = useState(null);
  const [multiError, setMultiError] = useState(null);
  const [multiConnected, setMultiConnected] = useState(false);
  const socketRef = useRef(null);
  const multiStatsRoundRef = useRef(0);
  const lastMultiBalanceRef = useRef(null);
  const sessionId = Number(rawSessionId);

  function emitBlackjack(eventName, payload = {}) {
    const socket = socketRef.current;
    if (!socket || !rawSessionId) return;
    socket.emit(eventName, {
      session_id: sessionId,
      ...payload,
    });
  }

  useEffect(() => {
    if (!isMultiplayer || !rawSessionId) return undefined;

    let socket = propSocket;
    if (!socket) {
      try {
        socket = connectSocket();
      } catch {
        queueMicrotask(() => {
          setMultiError(
            "Une connexion authentifiée est nécessaire pour jouer en multijoueur.",
          );
        });
        return undefined;
      }
    }
    socketRef.current = socket;

    const joinRoom = () =>
      joinBlackjackRoom(socket, sessionId, setMultiError, setMultiConnected);
    const onState = (payload) =>
      handleBlackjackState(
        payload,
        sessionId,
        myId,
        multiStatsRoundRef,
        setMultiError,
        setMultiState,
        setRoundStats,
      );
    const onError = (payload) =>
      handleBlackjackError(payload, sessionId, setMultiError);
    const onReturnedSalon = (payload) =>
      handleSalonReturn(payload, sessionId, navigate);
    const onConnect = () => {
      setMultiConnected(true);
      joinRoom();
    };
    const onDisconnect = () => setMultiConnected(false);

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("blackjack_state", onState);
    socket.on("blackjack_error", onError);
    socket.on("room_returned_salon", onReturnedSalon);

    if (socket.connected) {
      joinRoom();
    } else if (typeof socket.connect === "function") {
      socket.connect();
    }

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("blackjack_state", onState);
      socket.off("blackjack_error", onError);
      socket.off("room_returned_salon", onReturnedSalon);
      socketRef.current = null;
    };
  }, [
    isMultiplayer,
    rawSessionId,
    sessionId,
    myId,
    propSocket,
    navigate,
    setRoundStats,
  ]);

  useEffect(() => {
    if (!isMultiplayer || !multiState) return;
    const me = (multiState.players || []).find(
      (entry) => String(entry.user_id) === myId,
    );
    if (!me) return;
    const nextBalance = Number(me.balance) || 0;
    if (lastMultiBalanceRef.current === nextBalance) return;
    lastMultiBalanceRef.current = nextBalance;
    useEconomyStore.getState().setCoinsFromServer(nextBalance);
  }, [isMultiplayer, multiState, myId]);

  return {
    multiState,
    multiError,
    multiConnected,
    setMultiError,
    emitBlackjack,
  };
}
