export const MAX_CHAT_MESSAGE_LENGTH = 400;
export const MAX_CHAT_MESSAGES_STORED = 100;

export function formatChatTimestamp(isoString) {
  if (!isoString) {
    return new Date().toLocaleTimeString("fr-FR", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) {
    return "";
  }

  return parsed.toLocaleTimeString("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function normalizeChatMessage(raw) {
  if (!raw || typeof raw !== "object") return null;

  const text = typeof raw.text === "string" ? raw.text.trim() : "";
  if (!text) return null;

  return {
    id: String(raw.id || `${Date.now()}-${Math.random()}`),
    session_id: raw.session_id ?? null,
    user_id: raw.user_id ?? null,
    author: raw.author || (raw.type === "system" ? "Système" : "Joueur"),
    role: raw.role || "player",
    type: raw.type === "system" ? "system" : "user",
    text,
    created_at: raw.created_at || new Date().toISOString(),
    time: raw.time || formatChatTimestamp(raw.created_at),
  };
}

export function mergeChatMessages(existingMessages, incoming) {
  const incomingList = Array.isArray(incoming) ? incoming : [incoming];
  if (incomingList.length === 0) return existingMessages;

  const seenIds = new Set(existingMessages.map((msg) => msg.id));
  const merged = [...existingMessages];
  let changed = false;

  for (const raw of incomingList) {
    const normalized = normalizeChatMessage(raw);
    if (!normalized || seenIds.has(normalized.id)) continue;
    seenIds.add(normalized.id);
    merged.push(normalized);
    changed = true;
  }

  if (!changed) return existingMessages;
  if (merged.length > MAX_CHAT_MESSAGES_STORED) {
    return merged.slice(-MAX_CHAT_MESSAGES_STORED);
  }
  return merged;
}

export function isOwnChatMessage(message, currentUserId) {
  if (!message || message.type === "system") return false;
  if (currentUserId == null || message.user_id == null) return false;
  return Number(message.user_id) === Number(currentUserId);
}

export function shouldIncrementUnread(message, isChatOpen, currentUserId) {
  if (isChatOpen || !message) return false;
  if (message.type === "system") return false;
  return !isOwnChatMessage(message, currentUserId);
}

export function validateChatDraft(draft) {
  if (typeof draft !== "string") {
    return { valid: false, text: "", error: "Message invalide." };
  }
  const text = draft.trim();
  if (!text) {
    return { valid: false, text: "", error: "" };
  }
  if (text.length > MAX_CHAT_MESSAGE_LENGTH) {
    return {
      valid: false,
      text,
      error: `Le message ne peut pas dépasser ${MAX_CHAT_MESSAGE_LENGTH} caractères.`,
    };
  }
  return { valid: true, text, error: "" };
}
