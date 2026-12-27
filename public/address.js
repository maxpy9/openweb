export const searchUrl = (text) => `https://www.google.com/search?q=${encodeURIComponent(text)}`;

/** Trasforma ciò che si scrive nella barra in un indirizzo, oppure in una ricerca Google. */
export function toUrl(input) {
  const text = input.trim();
  if (!text) return null;
  if (/^https?:\/\//i.test(text)) return parse(text) ?? searchUrl(text);
  const looksLikeHost = /^([a-z0-9-]+\.)+[a-z][a-z0-9-]+(:\d+)?([/?#]\S*)?$/i;
  if (looksLikeHost.test(text)) return parse(`https://${text}`) ?? searchUrl(text);
  return searchUrl(text);
}

function parse(text) {
  try {
    return new URL(text).href;
  } catch {
    return null;
  }
}

/** Se Google ha risposto con la verifica anti-robot, restituisce il testo che si stava cercando. */
export function blockedSearch(address) {
  const url = parse(address);
  if (!url) return null;
  const { hostname, pathname, searchParams } = new URL(url);
  if (!/^www\.google\.[a-z.]+$/.test(hostname) || !pathname.startsWith("/sorry/")) return null;
  const original = parse(searchParams.get("continue") ?? "");
  return original ? new URL(original).searchParams.get("q") : null;
}
