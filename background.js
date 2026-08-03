const MAX_TEXT_LEN = 2000;
const cache = new Map();

function normalize(text) {
  return text.trim().toLowerCase().replace(/\s+/g, " ");
}

async function fetchDefinition(word) {
  try {
    const res = await fetch(
      `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`
    );
    if (!res.ok) return null;
    const data = await res.json();
    const entry = data?.[0];
    const meaning = entry?.meanings?.[0];
    const def = meaning?.definitions?.[0]?.definition;
    if (!def) return null;
    return meaning?.partOfSpeech ? `(${meaning.partOfSpeech}) ${def}` : def;
  } catch {
    return null;
  }
}

async function fetchTranslation(text) {
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=vi&dt=t&q=${encodeURIComponent(
      text
    )}`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    const translated = data?.[0]?.map((chunk) => chunk[0]).join("");
    return translated || null;
  } catch {
    return null;
  }
}

async function getDefinition(rawText, translateOnly) {
  const trimmed = (rawText || "").trim();
  if (!trimmed) throw new Error("No text was selected");
  if (trimmed.length > MAX_TEXT_LEN) {
    throw new Error(`Select a shorter text (under ${MAX_TEXT_LEN} characters)`);
  }

  const key = `${translateOnly ? "t:" : "d:"}${normalize(trimmed)}`;
  if (cache.has(key)) return cache.get(key);

  const [definition, vietnamese] = await Promise.all([
    translateOnly ? Promise.resolve(null) : fetchDefinition(trimmed),
    fetchTranslation(trimmed),
  ]);

  if (!definition && !vietnamese) {
    throw new Error(`Couldn't find a definition or translation for "${trimmed}".`);
  }

  const result = { definition, vietnamese, generatedAt: new Date().toISOString() };
  cache.set(key, result);
  return result;
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "DEFINE") return false;
  getDefinition(message.text, !!message.translateOnly)
    .then((result) => sendResponse({ ok: true, result }))
    .catch((err) => sendResponse({ ok: false, error: err.message }));
  return true;
});
