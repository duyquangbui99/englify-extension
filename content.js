(() => {
  const MAX_LEN = 60;
  const MAX_WORDS = 6;
  const EXCLUDE_SELECTOR = "input, textarea, [contenteditable='true']";

  let host, shadow, triggerEl, popupEl;
  let currentSelection = null;
  let debounceTimer = null;

  function ensureUI() {
    if (host) return;
    host = document.createElement("div");
    host.id = "easy-eng-host";
    Object.assign(host.style, {
      position: "fixed",
      top: "0",
      left: "0",
      zIndex: "2147483647",
      pointerEvents: "none",
    });
    document.documentElement.appendChild(host);
    shadow = host.attachShadow({ mode: "open" });

    const style = document.createElement("style");
    style.textContent = `
      .ee-trigger {
        position: fixed;
        pointer-events: auto;
        background: #1a1a1a;
        color: #fff;
        border: none;
        border-radius: 6px;
        padding: 6px 12px;
        font-size: 13px;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        cursor: pointer;
        box-shadow: 0 4px 12px rgba(0,0,0,0.25);
      }
      .ee-trigger:hover { background: #333; }
      .ee-popup {
        position: fixed;
        pointer-events: auto;
        background: #fff;
        color: #1a1a1a;
        border-radius: 10px;
        padding: 14px 16px;
        max-width: 320px;
        font-size: 13px;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        box-shadow: 0 8px 24px rgba(0,0,0,0.3);
        line-height: 1.5;
      }
      .ee-popup .ee-term {
        font-weight: 600;
        margin-bottom: 6px;
        font-size: 14px;
      }
      .ee-popup .ee-label {
        font-size: 11px;
        text-transform: uppercase;
        letter-spacing: 0.03em;
        color: #888;
        margin-top: 8px;
      }
      .ee-popup .ee-error { color: #c0392b; }
      .ee-popup .ee-close {
        position: absolute;
        top: 6px;
        right: 8px;
        border: none;
        background: none;
        cursor: pointer;
        font-size: 14px;
        color: #999;
      }
    `;
    shadow.appendChild(style);
  }

  function hideTrigger() {
    if (triggerEl) {
      triggerEl.remove();
      triggerEl = null;
    }
  }

  function hidePopup() {
    if (popupEl) {
      popupEl.remove();
      popupEl = null;
    }
  }

  function hideAll() {
    hideTrigger();
    hidePopup();
    currentSelection = null;
  }

  function isExcluded(node) {
    const el = node && (node.nodeType === 1 ? node : node.parentElement);
    return !!(el && el.closest && el.closest(EXCLUDE_SELECTOR));
  }

  function isValidSelection(raw) {
    if (!raw) return false;
    if (raw.length > MAX_LEN) return false;
    if (raw.split(/\s+/).length > MAX_WORDS) return false;
    if (!/[a-zA-Z]/.test(raw)) return false;
    return true;
  }

  function showTrigger(rect, text) {
    ensureUI();
    hideTrigger();
    hidePopup();

    triggerEl = document.createElement("button");
    triggerEl.className = "ee-trigger";
    triggerEl.textContent = "Define";
    Object.assign(triggerEl.style, {
      top: `${Math.max(rect.top - 36, 4)}px`,
      left: `${Math.min(rect.left, window.innerWidth - 90)}px`,
    });
    triggerEl.addEventListener("mousedown", (e) => e.preventDefault());
    triggerEl.addEventListener("click", () => handleDefine(text, rect));
    shadow.appendChild(triggerEl);
  }

  function showPopup(rect, content) {
    hideTrigger();
    hidePopup();

    popupEl = document.createElement("div");
    popupEl.className = "ee-popup";
    const top = Math.min(rect.bottom + 8, window.innerHeight - 160);
    const left = Math.min(Math.max(rect.left, 8), window.innerWidth - 336);
    Object.assign(popupEl.style, { top: `${top}px`, left: `${left}px` });

    const closeBtn = document.createElement("button");
    closeBtn.className = "ee-close";
    closeBtn.textContent = "✕";
    closeBtn.addEventListener("click", hideAll);
    popupEl.appendChild(closeBtn);

    popupEl.appendChild(content);
    shadow.appendChild(popupEl);
  }

  function buildLoadingContent(text) {
    const wrap = document.createElement("div");
    const term = document.createElement("div");
    term.className = "ee-term";
    term.textContent = text;
    wrap.appendChild(term);
    const loading = document.createElement("div");
    loading.textContent = "Looking up…";
    wrap.appendChild(loading);
    return wrap;
  }

  function buildResultContent(text, result) {
    const wrap = document.createElement("div");
    const term = document.createElement("div");
    term.className = "ee-term";
    term.textContent = text;
    wrap.appendChild(term);

    if (result.definition) {
      const label = document.createElement("div");
      label.className = "ee-label";
      label.textContent = "Definition";
      wrap.appendChild(label);
      const def = document.createElement("div");
      def.textContent = result.definition;
      wrap.appendChild(def);
    }

    if (result.vietnamese) {
      const label = document.createElement("div");
      label.className = "ee-label";
      label.textContent = "Vietnamese";
      wrap.appendChild(label);
      const vi = document.createElement("div");
      vi.textContent = result.vietnamese;
      wrap.appendChild(vi);
    }

    return wrap;
  }

  function buildErrorContent(message) {
    const wrap = document.createElement("div");
    const err = document.createElement("div");
    err.className = "ee-error";
    err.textContent = message;
    wrap.appendChild(err);
    return wrap;
  }

  function handleDefine(text, rect) {
    showPopup(rect, buildLoadingContent(text));

    if (!chrome.runtime?.id) {
      showPopup(
        rect,
        buildErrorContent("Extension was updated — please refresh the page.")
      );
      return;
    }

    try {
      chrome.runtime.sendMessage({ type: "DEFINE", text }, (response) => {
        if (chrome.runtime.lastError) {
          showPopup(
            rect,
            buildErrorContent("Extension was updated — please refresh the page.")
          );
          return;
        }
        if (response?.ok) {
          showPopup(rect, buildResultContent(text, response.result));
        } else {
          showPopup(rect, buildErrorContent(response?.error || "Lookup failed."));
        }
      });
    } catch {
      showPopup(
        rect,
        buildErrorContent("Extension was updated — please refresh the page.")
      );
    }
  }

  function evaluateSelection() {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      hideAll();
      return;
    }
    const raw = sel.toString().trim();
    if (
      !isValidSelection(raw) ||
      isExcluded(sel.anchorNode) ||
      isExcluded(sel.focusNode)
    ) {
      hideAll();
      return;
    }
    const rect = sel.getRangeAt(0).getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) {
      hideAll();
      return;
    }
    currentSelection = { text: raw, rect };
    showTrigger(rect, raw);
  }

  function debouncedEvaluate() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(evaluateSelection, 180);
  }

  function debouncedEvaluateFromEvent(e) {
    if (host && e.target === host) return;
    debouncedEvaluate();
  }

  document.addEventListener("mouseup", debouncedEvaluateFromEvent);
  document.addEventListener("touchend", debouncedEvaluateFromEvent);
  document.addEventListener("selectionchange", debouncedEvaluate);
  window.addEventListener("scroll", hideAll, true);
  window.addEventListener("resize", hideAll);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") hideAll();
  });
})();
