const MAX_TEXT_LEN = 2000;
const memoryCache = new Map();

function normalize(text) {
  return text.trim().toLowerCase().replace(/\s+/g, " ");
}

async function readCache(key) {
  if (memoryCache.has(key)) return memoryCache.get(key);
  const stored = await chrome.storage.local.get(key);
  const value = stored[key] ?? null;
  if (value) memoryCache.set(key, value);
  return value;
}

async function writeCache(key, value) {
  memoryCache.set(key, value);
  await chrome.storage.local.set({ [key]: value });
}

async function fetchFromDictionaryApi(word) {
  try {
    const res = await fetch(
      `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`
    );
    if (!res.ok) return null;
    const data = await res.json();
    const entry = data?.[0];
    const meaning = entry?.meanings?.[0];
    const definitionEntry = meaning?.definitions?.[0];
    const def = definitionEntry?.definition;
    if (!def) return null;
    const synonyms = [
      ...(definitionEntry?.synonyms || []),
      ...(meaning?.synonyms || []),
    ];
    return {
      definition: meaning?.partOfSpeech ? `(${meaning.partOfSpeech}) ${def}` : def,
      synonyms: [...new Set(synonyms)].slice(0, 8),
    };
  } catch {
    return null;
  }
}

async function fetchFromWiktionary(word) {
  try {
    const res = await fetch(
      `https://en.wiktionary.org/api/rest_v1/page/definition/${encodeURIComponent(word)}`
    );
    if (!res.ok) return null;
    const data = await res.json();
    const entry = data?.en?.[0];
    const def = entry?.definitions?.[0]?.definition;
    if (!def) return null;
    const clean = def.replace(/<[^>]+>/g, "").trim();
    if (!clean) return null;
    return {
      definition: entry.partOfSpeech ? `(${entry.partOfSpeech.toLowerCase()}) ${clean}` : clean,
      synonyms: [],
    };
  } catch {
    return null;
  }
}

async function fetchSynonyms(word) {
  try {
    const res = await fetch(
      `https://api.datamuse.com/words?rel_syn=${encodeURIComponent(word)}&max=8`
    );
    if (!res.ok) return [];
    const data = await res.json();
    return data.map((item) => item.word).filter(Boolean);
  } catch {
    return [];
  }
}

async function fetchDefinition(word) {
  const result = (await fetchFromDictionaryApi(word)) || (await fetchFromWiktionary(word));
  if (!result) return null;
  if (result.synonyms.length === 0) {
    result.synonyms = await fetchSynonyms(word);
  }
  return result;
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
  const cached = await readCache(key);
  if (cached) return cached;

  const [definitionResult, vietnamese] = await Promise.all([
    translateOnly ? Promise.resolve(null) : fetchDefinition(trimmed),
    fetchTranslation(trimmed),
  ]);

  const definition = definitionResult?.definition ?? null;
  const synonyms = definitionResult?.synonyms ?? [];

  if (!definition && !vietnamese) {
    throw new Error(`Couldn't find a definition or translation for "${trimmed}".`);
  }

  const result = { definition, synonyms, vietnamese, generatedAt: new Date().toISOString() };
  await writeCache(key, result);
  return result;
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "DEFINE") return false;
  getDefinition(message.text, !!message.translateOnly)
    .then((result) => sendResponse({ ok: true, result }))
    .catch((err) => sendResponse({ ok: false, error: err.message }));
  return true;
});
