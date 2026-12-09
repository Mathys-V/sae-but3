import { io } from "socket.io-client";
import { useAuthStore } from "../store/authStore.js";

let socket = null;

// Établit une connexion Socket.IO authentifiée avec le JWT
export function connectSocket() {
  const { token, isGuest } = useAuthStore.getState();

  if (!token || isGuest) {
    throw new Error(
      "Une authentification avec un compte utilisateur est nécessaire."
    );
  }

  if (!socket) {
    socket = io("/", {
      path: "/socket.io/",
      auth: {
        token,
      },
      autoConnect: false,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      timeout: 10000,
    });
  } else if (socket.auth?.token !== token) {
    socket.disconnect();
    socket.auth = { token };
  }

  if (!socket.connected && !socket.active) {
    socket.connect();
  }

  return socket;
}

// Retourne la connexion Socket.IO existante
export function getSocket() {
  return socket;
}

// Ferme la connexion Socket.IO.
export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("evil-account-changed", () => {
    const { token, isGuest } = useAuthStore.getState();
    if (!token || isGuest) {
      disconnectSocket();
    } else if (socket && socket.auth?.token !== token) {
      disconnectSocket();
    }
  });
}
