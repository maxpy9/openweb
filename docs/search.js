const MWMBL = "https://mwmbl.org/api/v1/search/";
const DUCKDUCKGO = "https://api.duckduckgo.com/";
const TIMEOUT_MS = 15_000;

const STOPWORDS = new Set(
  ("a ad al alla alle ai agli allo che chi come con cosa da dal dalla dei del della delle di e ed è fare fa gli ha i il in " +
    "la le lo ma nel nella non o per più quale quando quanto si sono su sul sulla tra fra un una uno the of and to in is for").split(" "),
);

const normalize = (text) => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

/** Parole che contano davvero nella ricerca; se restano solo articoli, le tiene tutte. */
export function keywords(query) {
  const words = normalize(query).match(/[\p{L}\p{N}]+/gu) ?? [];
  const useful = words.filter((word) => !STOPWORDS.has(word));
  return [...new Set(useful.length ? useful : words)];
}

/** Unisce i pezzi di testo di Mwmbl, ripulisce gli indirizzi e mette in alto i risultati più pertinenti. */
export function parseMwmbl(items, query) {
  const words = keywords(query);
  const seen = new Set();
  const results = [];
  for (const item of Array.isArray(items) ? items : []) {
    const url = safeUrl(item.url);
    const key = url && url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
    if (!url || seen.has(key)) continue;
    seen.add(key);
    const text = join(item.extract);
    const title = join(item.title) || new URL(url).hostname;
    results.push({ url, title, text, score: score(words, title, url, text) });
  }
  // sort è stabile: a parità di punteggio resta l'ordine di Mwmbl.
  return results.sort((a, b) => b.score - a.score).map(({ score, ...result }) => result);
}

function score(words, title, url, text) {
  const split = (value) => new Set(normalize(value).match(/[\p{L}\p{N}]+/gu));
  const inTitle = split(title);
  const elsewhere = split(`${safeDecode(url)} ${text}`);
  return words.reduce((sum, word) => sum + (inTitle.has(word) ? 2 : elsewhere.has(word) ? 1 : 0), 0);
}

/** Restituisce la descrizione in alto, oppure null se DuckDuckGo non ne ha una. */
export function parseDuckDuckGo(data) {
  const text = data?.AbstractText || (typeof data?.Answer === "string" ? data.Answer : "");
  if (!text) return null;
  const image = data.Image ? safeUrl(new URL(data.Image, "https://duckduckgo.com").href) : null;
  return {
    title: data.Heading || "",
    text,
    image,
    source: data.AbstractSource || "DuckDuckGo",
    url: safeUrl(data.AbstractURL),
  };
}

export async function searchWeb(query, signal) {
  return parseMwmbl(await getJson(MWMBL, { s: query }, signal), query);
}

export async function describe(query, signal) {
  const params = { q: query, format: "json", no_html: "1", skip_disambig: "1", kl: "it-it" };
  return parseDuckDuckGo(await getJson(DUCKDUCKGO, params, signal));
}

async function getJson(base, params, signal) {
  const response = await fetch(`${base}?${new URLSearchParams(params)}`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
    credentials: "omit",
    referrerPolicy: "no-referrer",
  });
  if (!response.ok) throw new Error(`${base} ha risposto ${response.status}`);
  return response.json();
}

function join(parts) {
  return (Array.isArray(parts) ? parts : []).map((part) => part?.value ?? "").join("").trim();
}

function safeUrl(address) {
  try {
    const url = new URL(address);
    return ["http:", "https:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

function safeDecode(text) {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}
