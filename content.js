(() => {
  const MAX_LEN = 2000;
  const DEFINE_WORD_LIMIT = 6;
  const EXCLUDE_SELECTOR = "input, textarea, [contenteditable='true']";

  let host, shadow, triggerEl, popupEl;
  let currentSelection = null;
  let debounceTimer = null;
  let enabled = true;

  chrome.storage.local.get({ enabled: true }, (res) => {
    enabled = res.enabled;
    if (!enabled) hideAll();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !("enabled" in changes)) return;
    enabled = changes.enabled.newValue;
    if (!enabled) hideAll();
  });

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
        box-sizing: border-box;
        background: #fff;
        color: #1a1a1a;
        border: 1px solid rgba(0,0,0,0.12);
        border-radius: 10px;
        padding: 14px 16px;
        font-size: 13px;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        box-shadow: 0 8px 24px rgba(0,0,0,0.3);
        line-height: 1.5;
        max-height: 60vh;
        overflow-y: auto;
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
      .ee-popup .ee-synonyms {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin-top: 4px;
      }
      .ee-popup .ee-synonym {
        background: rgba(0,0,0,0.06);
        border-radius: 999px;
        padding: 2px 10px;
        font-size: 12px;
      }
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
    if (!/[a-zA-Z]/.test(raw)) return false;
    return true;
  }

  function wordCount(text) {
    return text.split(/\s+/).filter(Boolean).length;
  }

  function showTrigger(rect, text) {
    ensureUI();
    hideTrigger();
    hidePopup();

    triggerEl = document.createElement("button");
    triggerEl.className = "ee-trigger";
    triggerEl.textContent =
      wordCount(text) <= DEFINE_WORD_LIMIT ? "Define" : "Translate";
    Object.assign(triggerEl.style, {
      top: `${Math.max(rect.top - 36, 4)}px`,
      left: `${Math.min(rect.left, window.innerWidth - 90)}px`,
    });
    triggerEl.addEventListener("mousedown", (e) => e.preventDefault());
    triggerEl.addEventListener("click", () => handleDefine(text, rect));
    shadow.appendChild(triggerEl);
  }

  function showPopup(rect, content, width = 320) {
    hideTrigger();
    hidePopup();

    const w = Math.min(width, window.innerWidth - 16);
    popupEl = document.createElement("div");
    popupEl.className = "ee-popup";
    const top = Math.min(rect.bottom + 8, window.innerHeight - 160);
    const left = Math.min(Math.max(rect.left, 8), window.innerWidth - w - 8);
    Object.assign(popupEl.style, { top: `${top}px`, left: `${left}px`, width: `${w}px` });

    const closeBtn = document.createElement("button");
    closeBtn.className = "ee-close";
    closeBtn.textContent = "✕";
    closeBtn.addEventListener("click", hideAll);
    popupEl.appendChild(closeBtn);

    popupEl.appendChild(content);
    shadow.appendChild(popupEl);
  }

  function buildLoadingContent(text, translateOnly) {
    const wrap = document.createElement("div");
    if (!translateOnly) {
      const term = document.createElement("div");
      term.className = "ee-term";
      term.textContent = text;
      wrap.appendChild(term);
    }
    const loading = document.createElement("div");
    loading.textContent = translateOnly ? "Translating…" : "Looking up…";
    wrap.appendChild(loading);
    return wrap;
  }

  function buildResultContent(text, result, translateOnly) {
    const wrap = document.createElement("div");
    if (!translateOnly) {
      const term = document.createElement("div");
      term.className = "ee-term";
      term.textContent = text;
      wrap.appendChild(term);
    }

    if (result.definition) {
      const label = document.createElement("div");
      label.className = "ee-label";
      label.textContent = "Definition";
      wrap.appendChild(label);
      const def = document.createElement("div");
      def.textContent = result.definition;
      wrap.appendChild(def);
    }

    if (result.synonyms && result.synonyms.length > 0) {
      const label = document.createElement("div");
      label.className = "ee-label";
      label.textContent = "Synonyms";
      wrap.appendChild(label);
      const list = document.createElement("div");
      list.className = "ee-synonyms";
      for (const synonym of result.synonyms) {
        const chip = document.createElement("span");
        chip.className = "ee-synonym";
        chip.textContent = synonym;
        list.appendChild(chip);
      }
      wrap.appendChild(list);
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
    const translateOnly = wordCount(text) > DEFINE_WORD_LIMIT;
    const width = translateOnly ? 640 : 320;

    showPopup(rect, buildLoadingContent(text, translateOnly), width);

    if (!chrome.runtime?.id) {
      showPopup(
        rect,
        buildErrorContent("Extension was updated — please refresh the page."),
        width
      );
      return;
    }

    try {
      chrome.runtime.sendMessage(
        { type: "DEFINE", text, translateOnly },
        (response) => {
          if (chrome.runtime.lastError) {
            showPopup(
              rect,
              buildErrorContent("Extension was updated — please refresh the page."),
              width
            );
            return;
          }
          if (response?.ok) {
            showPopup(
              rect,
              buildResultContent(text, response.result, translateOnly),
              width
            );
          } else {
            showPopup(
              rect,
              buildErrorContent(response?.error || "Lookup failed."),
              width
            );
          }
        }
      );
    } catch {
      showPopup(
        rect,
        buildErrorContent("Extension was updated — please refresh the page."),
        width
      );
    }
  }

  function evaluateSelection() {
    if (!enabled) {
      hideAll();
      return;
    }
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
