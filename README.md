# Englify — Instant Define & Translate

Select any short English word/phrase on any webpage → a "Define" button appears →
click it to see the English definition and Vietnamese translation.

Ported from the stock-dashboard app's "define" feature — same free, keyless APIs
(dictionaryapi.dev + Google Translate's public endpoint), no backend server needed.

## Load it in Chrome

1. Go to `chrome://extensions`
2. Enable "Developer mode" (top right)
3. Click "Load unpacked"
4. Select this folder (`easy-eng extension`)
5. Select text on any page (max 6 words / 60 characters) and click "Define"

## Files

- `manifest.json` — MV3 config, permissions for the two API hosts
- `background.js` — service worker: fetches definition + translation, caches results in memory
- `content.js` — runs on every page: detects text selection, shows the floating button/popup UI via Shadow DOM
