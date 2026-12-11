import { useEffect, useRef } from "react";
import {
  MAX_CHAT_MESSAGE_LENGTH,
  isOwnChatMessage,
} from "../utils/salonChat.js";

function getToggleAriaLabel(chatOpen, unreadCount) {
  if (chatOpen) return "Fermer le chat";
  if (unreadCount > 0) {
    return `Ouvrir le chat (${unreadCount} nouveau${unreadCount > 1 ? "x" : ""} message${unreadCount > 1 ? "s" : ""})`;
  }
  return "Ouvrir le chat";
}

function ChatMessageItem({ message, currentUserId }) {
  if (message.type === "system") {
    return (
      <article className="salon-chat-message is-system">
        <p>{message.text}</p>
        {message.time && <time>{message.time}</time>}
      </article>
    );
  }

  const isOwn = isOwnChatMessage(message, currentUserId);
  const isAuthorHost = message.role === "host";

  return (
    <article className={`salon-chat-message${isOwn ? " is-own" : ""}`}>
      <div>
        <span className="salon-chat-author-group">
          <strong>{message.author}</strong>
          {isAuthorHost && <span className="salon-chat-role-badge">Hôte</span>}
          {isOwn && <span className="salon-chat-own-badge">Toi</span>}
        </span>
        <time>{message.time}</time>
      </div>

      <p>{message.text}</p>
    </article>
  );
}

function SalonChatPanel({
  chatOpen,
  onToggleChat,
  onCloseChat,
  chatMessages,
  chatDraft,
  onDraftChange,
  onSendMessage,
  chatConnected,
  chatStatusMessage,
  chatError,
  sendingMessage,
  unreadCount,
  currentUserId,
}) {
  const messagesContainerRef = useRef(null);
  const inputRef = useRef(null);
  const isNearBottomRef = useRef(true);

  const handleScroll = () => {
    const container = messagesContainerRef.current;
    if (!container) return;
    const distanceFromBottom =
      container.scrollHeight - container.scrollTop - container.clientHeight;
    isNearBottomRef.current = distanceFromBottom < 48;
  };

  useEffect(() => {
    const container = messagesContainerRef.current;
    if (!container) return;
    const lastMessage = chatMessages[chatMessages.length - 1];
    const lastIsOwn = isOwnChatMessage(lastMessage, currentUserId);

    if (chatOpen && (isNearBottomRef.current || lastIsOwn)) {
      container.scrollTop = container.scrollHeight;
    }
  }, [chatMessages, chatOpen, currentUserId]);

  useEffect(() => {
    if (!chatOpen) return undefined;

    isNearBottomRef.current = true;
    const container = messagesContainerRef.current;
    if (container) {
      container.scrollTop = container.scrollHeight;
    }

    const focusTimer = window.setTimeout(() => {
      const classroom = inputRef.current?.closest(".salon-classroom");
      if (classroom) {
        classroom.scrollLeft = 0;
      }
      inputRef.current?.focus({ preventScroll: true });
    }, 60);

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        onCloseChat();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [chatOpen, onCloseChat]);

  const displayedBadge = unreadCount > 9 ? "9+" : String(unreadCount);
  const toggleLabel = getToggleAriaLabel(chatOpen, unreadCount);
  const canSend =
    chatConnected && !sendingMessage && Boolean(chatDraft.trim());

  return (
    <>
      <button
        className="salon-chat-toggle"
        type="button"
        onClick={onToggleChat}
        aria-label={toggleLabel}
        aria-expanded={chatOpen}
        aria-controls="salon-chat-panel"
        title={toggleLabel}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2v-5.5A7.5 7.5 0 1 1 20 11.5Z" />
          <path d="M8 11h.01M12 11h.01M16 11h.01" />
        </svg>

        {unreadCount > 0 && !chatOpen && (
          <span className="salon-chat-unread-badge" aria-hidden="true">
            {displayedBadge}
          </span>
        )}
      </button>

      <aside
        id="salon-chat-panel"
        className={`salon-chat-panel ${chatOpen ? "is-open" : ""}`}
        aria-hidden={!chatOpen}
      >
        <header className="salon-chat-header">
          <div>
            <h2>Chat du salon</h2>
            <p
              className={`salon-chat-status ${chatConnected ? "is-online" : "is-offline"}`}
            >
              <span className="salon-chat-status-dot" aria-hidden="true" />
              {chatConnected ? "En ligne" : "Connexion…"}
            </p>
          </div>

          <button
            type="button"
            onClick={onCloseChat}
            aria-label="Fermer le chat"
          >
            ×
          </button>
        </header>

        {(chatStatusMessage || chatError) && (
          <p className="salon-chat-feedback" role="alert">
            {chatError || chatStatusMessage}
          </p>
        )}

        <div
          ref={messagesContainerRef}
          className="salon-chat-messages"
          aria-live="polite"
          onScroll={handleScroll}
        >
          {chatMessages.length === 0 ? (
            <p className="salon-chat-empty">
              La conversation commence ici.
            </p>
          ) : (
            chatMessages.map((message) => (
              <ChatMessageItem
                key={message.id}
                message={message}
                currentUserId={currentUserId}
              />
            ))
          )}
        </div>

        <form className="salon-chat-form" onSubmit={onSendMessage}>
          <label className="sr-only" htmlFor="salon-chat-input">
            Ton message
          </label>

          <div className="salon-chat-input-wrap">
            <input
              ref={inputRef}
              id="salon-chat-input"
              value={chatDraft}
              onChange={(event) => onDraftChange(event.target.value)}
              maxLength={MAX_CHAT_MESSAGE_LENGTH}
              disabled={!chatConnected}
              placeholder={
                chatConnected
                  ? "Écrire un message…"
                  : "En attente de connexion…"
              }
            />
            {chatDraft.length >= 320 && (
              <span className="salon-chat-char-count" aria-live="off">
                {chatDraft.length}/{MAX_CHAT_MESSAGE_LENGTH}
              </span>
            )}
          </div>

          <button
            type="submit"
            disabled={!canSend}
            aria-label="Envoyer le message"
            title="Envoyer"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="m22 2-7 20-4-9-9-4Z" />
              <path d="M22 2 11 13" />
            </svg>
          </button>
        </form>
      </aside>
    </>
  );
}

export default SalonChatPanel;
