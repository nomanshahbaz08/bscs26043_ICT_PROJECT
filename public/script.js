(() => {
  "use strict";

  const STORAGE_KEYS = {
    SESSIONS: "pdf_study_assistant_sessions_v1",
    ACTIVE_ID: "pdf_study_assistant_active_id_v1",
    THEME: "pdf_study_assistant_theme_v1",
  };

  const API_ENDPOINT = "/chat";
  const MAX_SAVED_SESSIONS = 25;

  // DOM References
  const el = {
    sidebar: document.getElementById("sidebar"),
    sidebarBackdrop: document.getElementById("sidebar-backdrop"),
    openSidebarBtn: document.getElementById("open-sidebar-btn"),
    closeSidebarBtn: document.getElementById("close-sidebar-btn"),
    newChatBtn: document.getElementById("new-chat-btn"),
    topbarNewChatBtn: document.getElementById("topbar-new-chat-btn"),
    clearAllBtn: document.getElementById("clear-all-btn"),
    sessionList: document.getElementById("session-list"),
    sessionIdDisplay: document.getElementById("session-id-display"),
    copySessionBtn: document.getElementById("copy-session-btn"),
    themeToggleBtn: document.getElementById("theme-toggle-btn"),
    themeLabel: document.getElementById("theme-label"),
    chatTitle: document.getElementById("chat-title"),
    chatMeta: document.getElementById("chat-meta"),
    statusBadge: document.getElementById("status-badge"),
    statusBadgeText: document.getElementById("status-badge-text"),
    chatViewport: document.getElementById("chat-viewport"),
    welcomeScreen: document.getElementById("welcome-screen"),
    messagesList: document.getElementById("messages-list"),
    scrollBottomBtn: document.getElementById("scroll-bottom-btn"),
    chatForm: document.getElementById("chat-form"),
    messageInput: document.getElementById("message-input"),
    sendBtn: document.getElementById("send-btn"),
    toast: document.getElementById("toast"),
  };

  // App State
  let sessions = [];
  let activeSessionId = "";
  let isSending = false;
  let toastTimer = null;

  // =========================================================================
  // Initialization
  // =========================================================================
  function init() {
    initTheme();
    loadSessions();
    bindEvents();
    renderAll();
    updateSendButtonState();
  }

  function generateSessionId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    return "sess-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
  }

  // =========================================================================
  // Theme Management
  // =========================================================================
  function initTheme() {
    const saved = localStorage.getItem(STORAGE_KEYS.THEME);
    const prefersDark =
      window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    const theme = saved === "dark" || saved === "light" ? saved : prefersDark ? "dark" : "light";
    applyTheme(theme);
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem(STORAGE_KEYS.THEME, theme);
    el.themeLabel.textContent = theme === "dark" ? "Light Mode" : "Dark Mode";
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
    applyTheme(current === "dark" ? "light" : "dark");
  }

  // =========================================================================
  // Session Persistence
  // =========================================================================
  function createEmptySession() {
    return {
      id: generateSessionId(),
      title: "New Study Session",
      updatedAt: Date.now(),
      messages: [],
    };
  }

  function loadSessions() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.SESSIONS);
      const parsed = raw ? JSON.parse(raw) : [];
      sessions = Array.isArray(parsed)
        ? parsed.filter((s) => s && typeof s.id === "string" && Array.isArray(s.messages))
        : [];
    } catch {
      sessions = [];
    }

    const savedActiveId = localStorage.getItem(STORAGE_KEYS.ACTIVE_ID);
    if (savedActiveId && sessions.some((s) => s.id === savedActiveId)) {
      activeSessionId = savedActiveId;
    } else if (sessions.length > 0) {
      activeSessionId = sessions[0].id;
    } else {
      const fresh = createEmptySession();
      sessions.unshift(fresh);
      activeSessionId = fresh.id;
      saveSessions();
    }
  }

  function saveSessions() {
    try {
      const trimmed = sessions.slice(0, MAX_SAVED_SESSIONS);
      localStorage.setItem(STORAGE_KEYS.SESSIONS, JSON.stringify(trimmed));
      localStorage.setItem(STORAGE_KEYS.ACTIVE_ID, activeSessionId);
    } catch {
      // Ignore storage quota errors gracefully
    }
  }

  function getActiveSession() {
    let found = sessions.find((s) => s.id === activeSessionId);
    if (!found) {
      found = createEmptySession();
      sessions.unshift(found);
      activeSessionId = found.id;
      saveSessions();
    }
    return found;
  }

  function startNewChat() {
    if (isSending) return;

    const current = getActiveSession();
    // Reuse current session if it's already empty; just issue a fresh session ID
    if (current.messages.length === 0) {
      current.id = generateSessionId();
      current.updatedAt = Date.now();
      activeSessionId = current.id;
      saveSessions();
      renderAll();
      closeSidebar();
      el.messageInput.focus();
      showToast("Started a fresh session");
      return;
    }

    const fresh = createEmptySession();
    sessions.unshift(fresh);
    activeSessionId = fresh.id;
    saveSessions();
    renderAll();
    closeSidebar();
    el.messageInput.focus();
  }

  function selectSession(sessionId) {
    if (isSending || sessionId === activeSessionId) {
      closeSidebar();
      return;
    }
    if (!sessions.some((s) => s.id === sessionId)) return;
    activeSessionId = sessionId;
    saveSessions();
    renderAll();
    closeSidebar();
  }

  function deleteSession(sessionId) {
    if (isSending) return;
    sessions = sessions.filter((s) => s.id !== sessionId);
    if (sessions.length === 0) {
      const fresh = createEmptySession();
      sessions.push(fresh);
      activeSessionId = fresh.id;
    } else if (activeSessionId === sessionId) {
      activeSessionId = sessions[0].id;
    }
    saveSessions();
    renderAll();
  }

  function clearAllSessions() {
    if (isSending) return;
    const fresh = createEmptySession();
    sessions = [fresh];
    activeSessionId = fresh.id;
    saveSessions();
    renderAll();
    closeSidebar();
    showToast("Cleared saved chats");
  }

  // =========================================================================
  // Rendering
  // =========================================================================
  function renderAll() {
    const active = getActiveSession();
    renderSidebar(active);
    renderHeader(active);
    renderMessages(active);
  }

  function renderSidebar(active) {
    el.sessionIdDisplay.textContent = active.id.slice(0, 8);
    el.sessionList.innerHTML = "";

    const nonEmptyOrActive = sessions.filter(
      (s) => s.messages.length > 0 || s.id === active.id
    );

    if (nonEmptyOrActive.length === 0) {
      const empty = document.createElement("div");
      empty.className = "session-empty";
      empty.textContent = "Your recent conversations will appear here.";
      el.sessionList.appendChild(empty);
      return;
    }

    for (const session of nonEmptyOrActive) {
      const item = document.createElement("div");
      item.className = "session-item" + (session.id === active.id ? " active" : "");

      const selectBtn = document.createElement("button");
      selectBtn.type = "button";
      selectBtn.className = "session-select-btn";
      selectBtn.addEventListener("click", () => selectSession(session.id));

      const title = document.createElement("span");
      title.className = "session-item-title";
      title.textContent = session.title || "New Study Session";

      const meta = document.createElement("span");
      meta.className = "session-item-meta";
      const count = session.messages.filter((m) => !m.isError).length;
      meta.textContent =
        count === 0 ? "Empty session" : `${count} message${count === 1 ? "" : "s"} · ${formatRelativeTime(session.updatedAt)}`;

      selectBtn.append(title, meta);

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "session-delete-btn";
      delBtn.title = "Delete conversation";
      delBtn.setAttribute("aria-label", `Delete ${session.title || "conversation"}`);
      delBtn.innerHTML = `
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M3 6h18"/>
          <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/>
          <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>
        </svg>
      `;
      delBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        deleteSession(session.id);
      });

      item.append(selectBtn, delBtn);
      el.sessionList.appendChild(item);
    }
  }

  function renderHeader(active) {
    el.chatTitle.textContent = active.title || "New Study Session";
    const validCount = active.messages.filter((m) => !m.isError).length;
    el.chatMeta.textContent =
      validCount === 0
        ? "Answers strictly from your indexed PDF"
        : `${validCount} message${validCount === 1 ? "" : "s"} in this session`;
  }

  function renderMessages(active) {
    el.messagesList.innerHTML = "";
    const hasMessages = active.messages.length > 0;
    el.welcomeScreen.hidden = hasMessages;

    if (!hasMessages) {
      el.scrollBottomBtn.hidden = true;
      return;
    }

    for (const msg of active.messages) {
      if (msg.isError) {
        appendErrorRow(msg.content, msg.retryPrompt, msg.timestamp);
      } else {
        appendMessageRow(msg.role, msg.content, msg.timestamp);
      }
    }

    scrollToBottom(false);
  }

  function appendMessageRow(role, content, timestamp = Date.now()) {
    const row = document.createElement("article");
    row.className = `message-row ${role === "user" ? "user" : "assistant"}`;

    const avatar = document.createElement("div");
    avatar.className = "avatar";
    avatar.setAttribute("aria-hidden", "true");
    avatar.textContent = role === "user" ? "You" : "AI";

    const wrap = document.createElement("div");
    wrap.className = "message-content-wrap";

    const bubble = document.createElement("div");
    if (role === "user") {
      bubble.className = "message-bubble";
      bubble.textContent = content;
    } else {
      bubble.className = "message-bubble markdown-body";
      bubble.innerHTML = renderSafeMarkdown(content);
    }

    const metaBar = document.createElement("div");
    metaBar.className = "message-meta-bar";

    const timeSpan = document.createElement("span");
    timeSpan.textContent = formatClockTime(timestamp);
    metaBar.appendChild(timeSpan);

    if (role === "assistant") {
      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "copy-msg-btn";
      copyBtn.setAttribute("aria-label", "Copy answer");
      copyBtn.innerHTML = `
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect width="14" height="14" x="8" y="8" rx="2" ry="2"/>
          <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>
        </svg>
        <span>Copy</span>
      `;
      copyBtn.addEventListener("click", () => copyText(content, copyBtn));
      metaBar.appendChild(copyBtn);
    }

    wrap.append(bubble, metaBar);
    row.append(avatar, wrap);
    el.messagesList.appendChild(row);
    return row;
  }

  function appendThinkingRow() {
    const row = document.createElement("div");
    row.className = "message-row assistant";
    row.id = "thinking-row";

    const avatar = document.createElement("div");
    avatar.className = "avatar";
    avatar.setAttribute("aria-hidden", "true");
    avatar.textContent = "AI";

    const wrap = document.createElement("div");
    wrap.className = "message-content-wrap";

    const bubble = document.createElement("div");
    bubble.className = "message-bubble thinking-bubble";
    bubble.innerHTML = `
      <span class="typing-dots" aria-hidden="true"><span></span><span></span><span></span></span>
      <span>Searching notes &amp; drafting reply...</span>
    `;

    wrap.appendChild(bubble);
    row.append(avatar, wrap);
    el.messagesList.appendChild(row);
    return row;
  }

  function appendErrorRow(errorMessage, retryPrompt, timestamp = Date.now()) {
    const row = document.createElement("div");
    row.className = "message-row assistant";

    const avatar = document.createElement("div");
    avatar.className = "avatar";
    avatar.setAttribute("aria-hidden", "true");
    avatar.textContent = "!";

    const wrap = document.createElement("div");
    wrap.className = "message-content-wrap";

    const bubble = document.createElement("div");
    bubble.className = "message-bubble error-bubble";

    const header = document.createElement("div");
    header.className = "error-header";
    header.innerHTML = `
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="10"/>
        <line x1="12" y1="8" x2="12" y2="12"/>
        <line x1="12" y1="16" x2="12.01" y2="16"/>
      </svg>
      <span>Could not get a response</span>
    `;

    const detail = document.createElement("p");
    detail.className = "error-detail";
    detail.textContent = errorMessage;

    bubble.append(header, detail);

    if (retryPrompt) {
      const retryBtn = document.createElement("button");
      retryBtn.type = "button";
      retryBtn.className = "retry-btn";
      retryBtn.innerHTML = `
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/>
          <path d="M3 3v5h5"/>
        </svg>
        <span>Retry</span>
      `;
      retryBtn.addEventListener("click", () => retryLastMessage(retryPrompt, row));
      bubble.appendChild(retryBtn);
    }

    const metaBar = document.createElement("div");
    metaBar.className = "message-meta-bar";
    const timeSpan = document.createElement("span");
    timeSpan.textContent = formatClockTime(timestamp);
    metaBar.appendChild(timeSpan);

    wrap.append(bubble, metaBar);
    row.append(avatar, wrap);
    el.messagesList.appendChild(row);
    return row;
  }

  // =========================================================================
  // Chat Request Lifecycle
  // =========================================================================
  async function handleSend(rawText, options = { skipUserAppend: false }) {
    const message = rawText.trim();
    if (!message || isSending) return;

    const session = getActiveSession();
    el.welcomeScreen.hidden = true;

    if (!options.skipUserAppend) {
      const userMsg = {
        role: "user",
        content: message,
        timestamp: Date.now(),
      };
      session.messages.push(userMsg);

      if (session.title === "New Study Session") {
        session.title = deriveTitle(message);
      }
      session.updatedAt = Date.now();
      saveSessions();

      appendMessageRow("user", message, userMsg.timestamp);
      el.messageInput.value = "";
      autoResizeTextarea();
      renderSidebar(session);
      renderHeader(session);
    }

    setLoadingState(true);
    const thinkingRow = appendThinkingRow();
    scrollToBottom(true);

    try {
      const response = await fetch(API_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message,
          session_id: session.id,
        }),
      });

      if (!response.ok) {
        let serverDetail = `Server returned status ${response.status}`;
        try {
          const errBody = await response.json();
          if (errBody && typeof errBody.detail === "string") {
            serverDetail = errBody.detail;
          }
        } catch {
          // Keep status text fallback
        }
        throw new Error(serverDetail);
      }

      const data = await response.json();
      if (!data || typeof data.answer !== "string") {
        throw new Error("Received an unexpected response format from the server.");
      }

      thinkingRow.remove();

      const botMsg = {
        role: "assistant",
        content: data.answer.trim() || "No answer was returned.",
        timestamp: Date.now(),
      };
      session.messages.push(botMsg);
      session.updatedAt = Date.now();
      saveSessions();

      appendMessageRow("assistant", botMsg.content, botMsg.timestamp);
      setStatusBadge("ready", "Ready");
      renderSidebar(session);
      renderHeader(session);
    } catch (err) {
      thinkingRow.remove();
      const errText =
        err instanceof TypeError
          ? "Unable to reach the backend server. Make sure FastAPI is running."
          : err.message || "An unexpected error occurred.";

      const errMsg = {
        role: "assistant",
        content: errText,
        isError: true,
        retryPrompt: message,
        timestamp: Date.now(),
      };
      session.messages.push(errMsg);
      session.updatedAt = Date.now();
      saveSessions();

      appendErrorRow(errText, message, errMsg.timestamp);
      setStatusBadge("error", "Error");
    } finally {
      setLoadingState(false);
      scrollToBottom(true);
      el.messageInput.focus();
    }
  }

  function retryLastMessage(prompt, errorRowEl) {
    if (isSending) return;
    const session = getActiveSession();
    // Remove trailing error entries from stored messages before retrying
    while (session.messages.length > 0 && session.messages[session.messages.length - 1].isError) {
      session.messages.pop();
    }
    saveSessions();
    if (errorRowEl && errorRowEl.parentNode) {
      errorRowEl.remove();
    }
    handleSend(prompt, { skipUserAppend: true });
  }

  function setLoadingState(loading) {
    isSending = loading;
    el.sendBtn.classList.toggle("is-sending", loading);
    el.messageInput.disabled = loading;
    updateSendButtonState();

    if (loading) {
      setStatusBadge("loading", "Thinking...");
    }
  }

  function setStatusBadge(state, text) {
    el.statusBadge.classList.remove("is-loading", "is-error");
    if (state === "loading") el.statusBadge.classList.add("is-loading");
    if (state === "error") el.statusBadge.classList.add("is-error");
    el.statusBadgeText.textContent = text;
  }

  // =========================================================================
  // Safe Lightweight Markdown Renderer
  // =========================================================================
  function escapeHtml(str) {
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatInline(text) {
    // Inline code first so formatting inside backticks isn't altered
    const codeTokens = [];
    let tokenized = text.replace(/`([^`]+)`/g, (_, code) => {
      const idx = codeTokens.length;
      codeTokens.push(`<code>${code}</code>`);
      return `@@CODE_${idx}@@`;
    });

    tokenized = tokenized
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, "$1<em>$2</em>");

    return tokenized.replace(/@@CODE_(\d+)@@/g, (_, idx) => codeTokens[Number(idx)]);
  }

  function renderSafeMarkdown(raw) {
    const escaped = escapeHtml(raw.replace(/\r\n/g, "\n"));

    // Extract fenced code blocks
    const blocks = [];
    const withPlaceholders = escaped.replace(/```(?:\w+)?\n?([\s\S]*?)```/g, (_, code) => {
      const idx = blocks.length;
      blocks.push(`<pre><code>${code.trimEnd()}</code></pre>`);
      return `\n@@BLOCK_${idx}@@\n`;
    });

    const lines = withPlaceholders.split("\n");
    const htmlParts = [];
    let listType = null; // "ul" | "ol" | null
    let paragraphLines = [];

    const flushParagraph = () => {
      if (paragraphLines.length === 0) return;
      const joined = paragraphLines.map((l) => formatInline(l)).join("<br>");
      htmlParts.push(`<p>${joined}</p>`);
      paragraphLines = [];
    };

    const closeList = () => {
      if (!listType) return;
      htmlParts.push(listType === "ul" ? "</ul>" : "</ol>");
      listType = null;
    };

    for (const line of lines) {
      const trimmed = line.trim();

      const blockMatch = trimmed.match(/^@@BLOCK_(\d+)@@$/);
      if (blockMatch) {
        flushParagraph();
        closeList();
        htmlParts.push(blocks[Number(blockMatch[1])]);
        continue;
      }

      if (trimmed === "") {
        flushParagraph();
        closeList();
        continue;
      }

      const ulMatch = trimmed.match(/^[-*•]\s+(.+)$/);
      if (ulMatch) {
        flushParagraph();
        if (listType !== "ul") {
          closeList();
          listType = "ul";
          htmlParts.push("<ul>");
        }
        htmlParts.push(`<li>${formatInline(ulMatch[1])}</li>`);
        continue;
      }

      const olMatch = trimmed.match(/^\d+[.)]\s+(.+)$/);
      if (olMatch) {
        flushParagraph();
        if (listType !== "ol") {
          closeList();
          listType = "ol";
          htmlParts.push("<ol>");
        }
        htmlParts.push(`<li>${formatInline(olMatch[1])}</li>`);
        continue;
      }

      closeList();
      paragraphLines.push(trimmed);
    }

    flushParagraph();
    closeList();

    return htmlParts.join("");
  }

  // =========================================================================
  // UI Helpers
  // =========================================================================
  function deriveTitle(text) {
    const clean = text.replace(/\s+/g, " ").trim();
    return clean.length > 42 ? clean.slice(0, 42) + "..." : clean;
  }

  function formatClockTime(ts) {
    try {
      return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    } catch {
      return "";
    }
  }

  function formatRelativeTime(ts) {
    const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (diffSec < 60) return "just now";
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    return new Date(ts).toLocaleDateString([], { month: "short", day: "numeric" });
  }

  function autoResizeTextarea() {
    el.messageInput.style.height = "auto";
    const nextHeight = Math.min(el.messageInput.scrollHeight, 170);
    el.messageInput.style.height = nextHeight + "px";
  }

  function updateSendButtonState() {
    const hasText = el.messageInput.value.trim().length > 0;
    el.sendBtn.disabled = isSending || !hasText;
  }

  function scrollToBottom(smooth = true) {
    el.chatViewport.scrollTo({
      top: el.chatViewport.scrollHeight,
      behavior: smooth ? "smooth" : "auto",
    });
  }

  function handleViewportScroll() {
    const distanceFromBottom =
      el.chatViewport.scrollHeight - el.chatViewport.scrollTop - el.chatViewport.clientHeight;
    el.scrollBottomBtn.hidden = distanceFromBottom < 140;
  }

  async function copyText(text, triggerBtn = null) {
    try {
      await navigator.clipboard.writeText(text);
      if (triggerBtn) {
        const label = triggerBtn.querySelector("span");
        const original = label ? label.textContent : "";
        triggerBtn.classList.add("copied");
        if (label) label.textContent = "Copied";
        setTimeout(() => {
          triggerBtn.classList.remove("copied");
          if (label) label.textContent = original;
        }, 1600);
      } else {
        showToast("Copied to clipboard");
      }
    } catch {
      showToast("Could not copy to clipboard");
    }
  }

  function showToast(message) {
    el.toast.textContent = message;
    el.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.hidden = true;
    }, 2200);
  }

  function openSidebar() {
    el.sidebar.classList.add("open");
    el.sidebarBackdrop.hidden = false;
  }

  function closeSidebar() {
    el.sidebar.classList.remove("open");
    el.sidebarBackdrop.hidden = true;
  }

  // =========================================================================
  // Event Listeners
  // =========================================================================
  function bindEvents() {
    el.chatForm.addEventListener("submit", (e) => {
      e.preventDefault();
      handleSend(el.messageInput.value);
    });

    el.messageInput.addEventListener("input", () => {
      autoResizeTextarea();
      updateSendButtonState();
    });

    el.messageInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        if (!el.sendBtn.disabled) {
          handleSend(el.messageInput.value);
        }
      }
    });

    el.newChatBtn.addEventListener("click", startNewChat);
    el.topbarNewChatBtn.addEventListener("click", startNewChat);
    el.clearAllBtn.addEventListener("click", clearAllSessions);
    el.themeToggleBtn.addEventListener("click", toggleTheme);

    el.copySessionBtn.addEventListener("click", () => {
      const active = getActiveSession();
      copyText(active.id);
    });

    el.openSidebarBtn.addEventListener("click", openSidebar);
    el.closeSidebarBtn.addEventListener("click", closeSidebar);
    el.sidebarBackdrop.addEventListener("click", closeSidebar);

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeSidebar();
    });

    el.chatViewport.addEventListener("scroll", handleViewportScroll);
    el.scrollBottomBtn.addEventListener("click", () => scrollToBottom(true));

    document.querySelectorAll(".suggestion-card").forEach((card) => {
      card.addEventListener("click", () => {
        const prompt = card.getAttribute("data-prompt");
        if (prompt) handleSend(prompt);
      });
    });
  }

  init();
})();
