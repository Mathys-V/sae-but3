// client/src/store/authStore.js
import { create } from 'zustand';

const STORAGE_KEY = 'evil_mescours_auth';

function loadStoredAuth() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

const DEFAULT_UNLOCKED = ['Icon1', 'Icon2', 'Icon3', 'Icon4', 'Icon5', 'Icon6'];

function notifyAccountChanged(detail) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('evil-account-changed', { detail }));
  }
}

function generateGuestSessionId() {
  try {
    const buf = new Uint32Array(2);
    crypto.getRandomValues(buf);
    return `g_${buf[0].toString(36)}_${buf[1].toString(36)}`;
  } catch {
    return `g_${Date.now().toString(36)}`;
  }
}

const initial = loadStoredAuth() || {
  user: null,
  token: null,
  role: null,
  userId: null,
  email: null,
  isGuest: false,
  guestSessionId: null,
  avatar: 'Icon1',
  unlockedAvatars: DEFAULT_UNLOCKED,
};

export const useAuthStore = create((set) => ({
  user: initial.user,
  token: initial.token,
  role: initial.role,
  userId: initial.userId,
  email: initial.email,
  isGuest: Boolean(initial.isGuest),
  guestSessionId: initial.isGuest ? (initial.guestSessionId || generateGuestSessionId()) : null,
  avatar: initial.avatar || (initial.role === 'admin' ? 'Icon48' : 'Icon1'),
  unlockedAvatars: initial.unlockedAvatars || DEFAULT_UNLOCKED,
  sessionNotice: null,

  setSessionNotice: (message) => set({ sessionNotice: message || null }),
  clearSessionNotice: () => set({ sessionNotice: null }),

  updatePseudo: (pseudo) => {
    set((state) => {
      const updated = { ...state, user: pseudo };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      } catch (e) {
        console.warn("Erreur lors de la sauvegarde locale du pseudo :", e);
      }
      return { user: pseudo };
    });
  },

  // Changement d'avatar actif
  setAvatar: (avatarName) => {
    set((state) => {
      const updated = { ...state, avatar: avatarName };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      } catch (e) {
        console.warn("Erreur sauvegarde avatar :", e);
      }
      return { avatar: avatarName };
    });
  },

  // Déblocage d'un nouvel avatar (ex: achat boutique)
  unlockAvatar: (avatarName) => {
    set((state) => {
      const list = state.unlockedAvatars || DEFAULT_UNLOCKED;
      if (list.includes(avatarName)) return {};
      const updatedList = [...list, avatarName];
      const updated = { ...state, unlockedAvatars: updatedList };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      } catch (e) {
        console.warn("Erreur sauvegarde nouvel avatar :", e);
      }
      return { unlockedAvatars: updatedList };
    });
  },

  // Connexion avec compte réel
  login: (arg1, maybeToken, maybeRole, maybeUserId, maybeEmail) => {
    let newState;
    if (typeof arg1 === 'object' && arg1 !== null) {
      const role = arg1.role || 'player';
      newState = {
        user: arg1.pseudo || arg1.user,
        token: arg1.access_token || arg1.token,
        role,
        userId: arg1.user_id || arg1.userId || null,
        email: arg1.email || null,
        isGuest: false,
        guestSessionId: null,
        avatar: arg1.avatar || (role === 'admin' ? 'Icon48' : 'Icon1'),
        unlockedAvatars: arg1.unlockedAvatars || DEFAULT_UNLOCKED,
      };
    } else {
      const role = maybeRole || 'player';
      newState = {
        user: arg1,
        token: maybeToken || null,
        role,
        userId: maybeUserId || null,
        email: maybeEmail || null,
        isGuest: false,
        guestSessionId: null,
        avatar: role === 'admin' ? 'Icon48' : 'Icon1',
        unlockedAvatars: DEFAULT_UNLOCKED,
      };
    }

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(newState));
    } catch (e) {
      console.warn("Erreur lors de la sauvegarde locale de session :", e);
    }

    set(newState);
    notifyAccountChanged({ userId: newState.userId, isGuest: false, guestSessionId: null });
  },

  // Connexion en tant qu'invité (sans compte en base, session entièrement isolée)
  loginAsGuest: (customPseudo = null) => {
    let guestId;
    try {
      const randomBuf = new Uint32Array(1);
      crypto.getRandomValues(randomBuf);
      guestId = 1000 + (randomBuf[0] % 9000);
    } catch {
      guestId = 1000 + (Date.now() % 9000);
    }
    const guestPseudo = customPseudo?.trim() || `Invité_${guestId}`;
    const guestSessionId = generateGuestSessionId();
    const newState = {
      user: guestPseudo,
      token: null,
      role: 'player',
      userId: null,
      email: null,
      isGuest: true,
      guestSessionId,
      avatar: 'Icon1',
      unlockedAvatars: DEFAULT_UNLOCKED,
    };

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(newState));
    } catch (e) {
      console.warn("Erreur lors de la sauvegarde du mode invité :", e);
    }

    set(newState);
    notifyAccountChanged({ userId: null, isGuest: true, guestSessionId });
  },

  // Déconnexion
  logout: () => {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (e) {
      console.warn("Erreur de suppression de la session locale :", e);
    }

    set({
      user: null,
      token: null,
      role: null,
      userId: null,
      email: null,
      isGuest: false,
      guestSessionId: null,
      avatar: 'Icon1',
      unlockedAvatars: DEFAULT_UNLOCKED,
    });
    notifyAccountChanged({ userId: null, isGuest: false, guestSessionId: null });
  },
}));
