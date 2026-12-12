// client/src/services/api.js

const API_URL = import.meta.env?.VITE_API_URL || "/api";

export const fetchAchievements = async (token) => {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  const response = await fetch(`${API_URL}/games/achievements`, { headers });
  if (!response.ok) {
    throw new Error(`Impossible de charger les succès (HTTP ${response.status}).`);
  }
  return response.json();
};

// Récupération des scores d'un mini-jeu (avec record personnel si connecté)
export const fetchLeaderboard = async (gameId, token = null) => {
  try {
    const headers = {};
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }
    const response = await fetch(`${API_URL}/leaderboard/${encodeURIComponent(gameId)}`, {
      headers,
    });
    if (!response.ok) {
      throw new Error("Erreur lors de la récupération des scores");
    }
    return await response.json();
  } catch (error) {
    console.error("Erreur API Leaderboard :", error);
    return null;
  }
};

// Résumé des records personnels du joueur connecté pour tous les jeux
export const fetchMyRecordsSummary = async (token) => {
  if (!token) return null;
  try {
    const response = await fetch(`${API_URL}/leaderboard/me/summary`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) return null;
    return await response.json();
  } catch (error) {
    console.warn("Erreur fetchMyRecordsSummary :", error);
    return null;
  }
};

// Connexion utilisateur (renvoie success + data ou success + error)
export const loginUser = async (pseudo, password) => {
  try {
    const response = await fetch(`${API_URL}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pseudo, password }),
    });

    const data = await response.json();
    if (!response.ok) {
      return { success: false, error: data.detail || "Identifiants incorrects" };
    }

    return { success: true, data };
  } catch (error) {
    console.error("Erreur de connexion :", error);
    return {
      success: false,
      error: "Impossible de joindre le serveur. Vérifiez que le backend FastAPI est démarré.",
    };
  }
};

// Inscription d'un nouvel utilisateur
export const registerUser = async (pseudo, email, password) => {
  try {
    const response = await fetch(`${API_URL}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pseudo, email, password }),
    });

    const data = await response.json();
    if (!response.ok) {
      const errMsg = Array.isArray(data.detail)
        ? data.detail.map((d) => d.msg).join(", ")
        : data.detail || "Erreur lors de l'inscription";
      return { success: false, error: errMsg };
    }

    return { success: true, data };
  } catch (error) {
    console.error("Erreur d'inscription :", error);
    return {
      success: false,
      error: "Impossible de joindre le serveur. Vérifiez que le backend FastAPI est démarré.",
    };
  }
};

// Récupération du profil actuel via token JWT
export const fetchCurrentUser = async (token) => {
  try {
    const response = await fetch(`${API_URL}/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) return null;
    return await response.json();
  } catch (error) {
    console.error("Erreur fetchCurrentUser :", error);
    return null;
  }
};

export const fetchUserProfile = async (token) => {
  const response = await fetch(`${API_URL}/auth/profile`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) {
    throw new Error("Impossible de charger votre questionnaire de profil.");
  }
  return response.json();
};

export const saveUserProfile = async (token, answers) => {
  const response = await fetch(`${API_URL}/auth/profile`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(answers),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    return {
      success: false,
      error: data.detail || "Impossible d'enregistrer votre profil.",
    };
  }
  return { success: true, data };
};

export const updateUserPseudo = async (token, pseudo) => {
  const response = await fetch(`${API_URL}/auth/me/pseudo`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ pseudo }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    return {
      success: false,
      error: data.detail || "Impossible de modifier le pseudo.",
    };
  }
  return { success: true, data };
};

export const updateUserAvatar = async (token, avatar) => {
  const response = await fetch(`${API_URL}/auth/me/avatar`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ avatar }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    return {
      success: false,
      error: data.detail || "Impossible d'enregistrer l'avatar.",
    };
  }
  return { success: true, data };
};


export const fetchShopAvatars = async (token) => {
  try {
    const response = await fetch(`${API_URL}/games/shop/avatars`, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      return {
        success: false,
        error: data.detail || "Impossible de récupérer la boutique.",
      };
    }

    return { success: true, data };
  } catch (error) {
    console.warn("Erreur fetchShopAvatars :", error);
    return {
      success: false,
      error: "Impossible de contacter le serveur.",
    };
  }
};

export const purchaseShopAvatar = async (token, itemId) => {
  try {
    const response = await fetch(
      `${API_URL}/games/shop/avatars/${itemId}/purchase`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
    );

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      return {
        success: false,
        error: data.detail || "Impossible d'acheter cet avatar.",
      };
    }

    return { success: true, data };
  } catch (error) {
    console.warn("Erreur purchaseShopAvatar :", error);
    return {
      success: false,
      error: "Impossible de contacter le serveur.",
    };
  }
};


// Administration : liste des utilisateurs (avec recherche et pagination)
export const fetchAdminUsers = async (
  token,
  { skip = 0, limit = 50, search = "" } = {},
) => {
  try {
    const params = new URLSearchParams({ skip, limit });
    if (search.trim()) params.append("search", search.trim());

    const response = await fetch(`${API_URL}/admin/users?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    const data = await response.json();
    if (!response.ok) {
      return {
        success: false,
        error: data.detail || "Erreur lors de la récupération des utilisateurs",
      };
    }
    return { success: true, data };
  } catch (error) {
    console.error("Erreur fetchAdminUsers :", error);
    return { success: false, error: "Impossible de joindre le serveur." };
  }
};

// Administration : bannir ou débannir un joueur
export const toggleUserBan = async (token, userId, banned, reason = "") => {
  try {
    const response = await fetch(`${API_URL}/admin/users/${userId}/ban`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ banned, reason }),
    });

    const data = await response.json();
    if (!response.ok) {
      return {
        success: false,
        error: data.detail || "Erreur lors de la mise à jour du bannissement",
      };
    }
    return { success: true, data };
  } catch (error) {
    console.error("Erreur toggleUserBan :", error);
    return { success: false, error: "Impossible de joindre le serveur." };
  }
};

// Administration : promouvoir ou rétrograder un rôle
export const changeUserRole = async (token, userId, role) => {
  try {
    const response = await fetch(`${API_URL}/admin/users/${userId}/role`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ role }),
    });

    const data = await response.json();
    if (!response.ok) {
      return {
        success: false,
        error: data.detail || "Erreur lors du changement de rôle",
      };
    }
    return { success: true, data };
  } catch (error) {
    console.error("Erreur changeUserRole :", error);
    return { success: false, error: "Impossible de joindre le serveur." };
  }
};

// Administration : vue d'ensemble des statistiques & KPIs de rétention
export const fetchAdminOverviewStats = async (token) => {
  try {
    const response = await fetch(`${API_URL}/admin/stats/overview`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await response.json();
    if (!response.ok) {
      return { success: false, error: data.detail || "Erreur stats overview" };
    }
    return { success: true, data };
  } catch (error) {
    console.error("Erreur fetchAdminOverviewStats :", error);
    return { success: false, error: "Impossible de joindre le serveur." };
  }
};

// Administration : analyse de la rétention et des abandons par jeu
export const fetchAdminGameStats = async (token) => {
  try {
    const response = await fetch(`${API_URL}/admin/stats/games`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await response.json();
    if (!response.ok) {
      return { success: false, error: data.detail || "Erreur stats games" };
    }
    return { success: true, data };
  } catch (error) {
    console.error("Erreur fetchAdminGameStats :", error);
    return { success: false, error: "Impossible de joindre le serveur." };
  }
};

// Administration : activité horaire et répartition des abandons
export const fetchAdminRetentionStats = async (token) => {
  try {
    const response = await fetch(`${API_URL}/admin/stats/retention`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await response.json();
    if (!response.ok) {
      return { success: false, error: data.detail || "Erreur stats retention" };
    }
    return { success: true, data };
  } catch (error) {
    console.error("Erreur fetchAdminRetentionStats :", error);
    return { success: false, error: "Impossible de joindre le serveur." };
  }
};

// Préférences utilisateur (touches clavier) : lecture depuis la BDD
export const fetchUserSettings = async (token) => {
  if (!token) return null;
  try {
    const response = await fetch(`${API_URL}/auth/settings`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) return null;
    return await response.json();
  } catch (error) {
    console.warn("Erreur fetchUserSettings :", error);
    return null;
  }
};

// Préférences utilisateur (touches clavier) : sauvegarde persistante en BDD
export const saveUserSettings = async (token, settingsPayload) => {
  if (!token) return { success: false, offline: true };
  try {
    const response = await fetch(`${API_URL}/auth/settings`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(settingsPayload),
    });
    if (!response.ok) {
      return { success: false, error: "Erreur sauvegarde paramètres serveur" };
    }
    const data = await response.json();
    return { success: true, data };
  } catch (error) {
    console.warn("Erreur saveUserSettings :", error);
    return { success: false, offline: true };
  }
};

// Gameplay : enregistre une session et un score réels en base de données
export const recordGameSession = async (
  token,
  { game, score = 0, timeSeconds = 0, completed = true, status = "finished" } = {},
) => {
  try {
    const headers = { "Content-Type": "application/json" };
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }
    const response = await fetch(`${API_URL}/games/record-session`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        game_name: game,
        score,
        time_seconds: timeSeconds,
        completed,
        status,
      }),
    });
    const data = await response.json();
    if (!response.ok) {
      return { success: false, error: data.detail || "Erreur enregistrement partie" };
    }
    return { success: true, data };
  } catch (error) {
    console.warn("Erreur réseau enregistrement session jeu :", error);
    return { success: false, error: "Impossible de joindre le serveur." };
  }
};

// Sauvegarde de progression liée au compte : lecture globale
export const fetchAllGameProgress = async (token) => {
  if (!token) return null;
  try {
    const response = await fetch(`${API_URL}/games/progress`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) return null;
    return await response.json();
  } catch (error) {
    console.warn("Erreur fetchAllGameProgress :", error);
    return null;
  }
};

// Sauvegarde de progression liée au compte : écriture par clé de jeu
export const saveGameProgress = async (token, gameKey, data) => {
  if (!token || !gameKey) return { success: false, offline: true };
  try {
    const response = await fetch(
      `${API_URL}/games/progress/${encodeURIComponent(gameKey)}`,
      {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ data }),
      },
    );
    if (!response.ok) {
      return { success: false, error: "Erreur sauvegarde progression serveur" };
    }
    return { success: true, data: await response.json() };
  } catch (error) {
    console.warn("Erreur saveGameProgress :", error);
    return { success: false, offline: true };
  }
};

// Sauvegarde de progression liée au compte : suppression (ex: reset après victoire)
export const deleteGameProgress = async (token, gameKey) => {
  if (!token || !gameKey) return { success: false, offline: true };
  try {
    const response = await fetch(
      `${API_URL}/games/progress/${encodeURIComponent(gameKey)}`,
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      },
    );
    return { success: response.ok };
  } catch (error) {
    console.warn("Erreur deleteGameProgress :", error);
    return { success: false, offline: true };
  }
};

//multijoueur gestion des salons

const ALLOWED_SESSION_PATH_RE =
  /^(\/(join|current|games|\d+(\/(leave|game|start|reset))?))?$/;

const parsePositiveSessionId = (sessionId) => {
  const numericId = Number(sessionId);
  if (!Number.isInteger(numericId) || numericId <= 0) {
    return null;
  }
  return String(numericId);
};

const sessionRequest = async (path, token, options = {}) => {
  if (!token) {
    return {
      success: false,
      error: "Tu dois être connecté avec un compte pour jouer en multijoueur.",
    };
  }
  if (typeof path !== "string" || !ALLOWED_SESSION_PATH_RE.test(path)) {
    return {
      success: false,
      error: "Chemin de session multijoueur invalide.",
    };
  }

  try {
    const response = await fetch(`${API_URL}/sessions${path}`, {
      ...options,
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        Authorization: `Bearer ${token}`,
        ...options.headers,
      },
    });

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      if (
        response.status === 401 &&
        typeof data?.detail === "string" &&
        data.detail.includes("autre machine")
      ) {
        window.dispatchEvent(
          new CustomEvent("evil-session-replaced", {
            detail: { reason: data.detail },
          }),
        );
      }
      return {
        success: false,
        error: data?.detail || `Erreur serveur (HTTP ${response.status}).`,
      };
    }

    return { success: true, data };
  } catch (error) {
    console.error("Erreur API multijoueur :", error);
    return {
      success: false,
      error: "Impossible de joindre le serveur.",
    };
  }
};

const sessionByIdRequest = (sessionId, suffix, token, options = {}) => {
  const safeId = parsePositiveSessionId(sessionId);
  if (!safeId) {
    return Promise.resolve({
      success: false,
      error: "Identifiant de salon invalide.",
    });
  }
  return sessionRequest(`/${safeId}${suffix}`, token, options);
};

// Créer un salon
export const createMultiplayerSession = (token, maxPlayers = 4) =>
  sessionRequest("", token, {
    method: "POST",
    body: JSON.stringify({
      max_players: maxPlayers,
    }),
  });

// Rejoindre un salon avec son code
export const joinMultiplayerSession = (token, inviteCode) =>
  sessionRequest("/join", token, {
    method: "POST",
    body: JSON.stringify({ invite_code: inviteCode }),
  });

// Récupérer le salon multijoueur actif du joueur connecté (s'il existe)
export const fetchCurrentMultiplayerSession = (token) =>
  sessionRequest("/current", token);

// Récupérer les informations d'un salon
export const fetchMultiplayerSession = (token, sessionId) =>
  sessionByIdRequest(sessionId, "", token);

// Quitter un salon
export const leaveMultiplayerSession = (token, sessionId) =>
  sessionByIdRequest(sessionId, "/leave", token, {
    method: "POST",
  });

// Récupérer les jeux disponibles en multijoueur
export const fetchMultiplayerGames = (token) =>
  sessionRequest("/games", token);

// Choisir le jeu du salon
export const selectMultiplayerGame = (token, sessionId, gameId) =>
  sessionByIdRequest(sessionId, "/game", token, {
    method: "PATCH",
    body: JSON.stringify({ game_id: gameId }),
  });

// Démarrer la partie d'un salon
export const startMultiplayerSession = (token, sessionId, demoSolo = false) =>
  sessionByIdRequest(sessionId, "/start", token, {
    method: "POST",
    body: JSON.stringify({ demo_solo: demoSolo }),
  });

// Déconnexion serveur (invalide le jeton de session unique)
export const logoutUser = async (token) => {
  if (!token) return { success: true };
  try {
    await fetch(`${API_URL}/auth/logout`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    return { success: true };
  } catch {
    return { success: false };
  }
};

// Ramener un salon en attente après une partie
export const resetMultiplayerSession = (token, sessionId) =>
  sessionByIdRequest(sessionId, "/reset", token, {
    method: "POST",
  });

/**
 * description : envoie un mouvement de Coins au serveur
 * entrée : token, amount (variation), reason
 * sortie : { coins } = le nouveau solde
 */
export async function sendCoinMovement(token, amount, reason) {
  const response = await fetch(`${API_URL}/games/economy/movements`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ amount, reason }),
  });
  if (!response.ok) throw new Error(`Mouvement refusé (${response.status})`);
  return response.json();
}
