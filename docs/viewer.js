// Siti che vietano di essere mostrati dentro altre pagine (X-Frame-Options o frame-ancestors).
const BLOCKED = [
  "google.com", "google.it", "youtube.com", "instagram.com", "facebook.com", "x.com", "twitter.com", "tiktok.com",
  "github.com", "reddit.com", "netflix.com", "wikipedia.org", "twitch.tv", "whatsapp.com", "spotify.com",
  "nike.com", "ansa.it",
];

/** Se la ricerca è in realtà un sito da aprire ("TikTok", "tiktok @nome", un indirizzo) ne restituisce l'URL. */
export function siteFromQuery(query) {
  const text = query.trim();
  const tiktok = text.match(/^tik ?tok(?:\s+@([\w.]+))?$/i);
  if (tiktok) return `https://www.tiktok.com/${tiktok[1] ? `@${tiktok[1]}` : ""}`;
  if (/^https?:\/\/\S+$/i.test(text)) return parse(text)?.href ?? null;
  if (/^([a-z0-9-]+\.)+[a-z]{2,}([/?#]\S*)?$/i.test(text)) return parse(`https://${text}`)?.href ?? null;
  return null;
}

/** Indirizzo da mettere nel riquadro: la versione incorporabile se esiste, null se il sito lo vieta. */
export function frameUrl(address) {
  const url = parse(address);
  if (!url) return null;
  url.protocol = "https:"; // una pagina https non può contenere riquadri http
  const host = url.hostname.replace(/^(www|m|it|en)\./, "");

  if (host === "tiktok.com") {
    const video = url.pathname.match(/^\/@[\w.]+\/video\/(\d+)/);
    if (video) return `https://www.tiktok.com/embed/v2/${video[1]}`;
    const profile = url.pathname.match(/^\/@([\w.]+)\/?$/);
    if (profile) return `https://www.tiktok.com/embed/@${profile[1]}`;
    return url.pathname === "/" ? "https://www.tiktok.com/embed/@tiktok" : null;
  }
  const youtube =
    host === "youtu.be" ? url.pathname.slice(1)
    : host === "youtube.com" ? url.searchParams.get("v") ?? url.pathname.match(/^\/shorts\/([\w-]+)/)?.[1]
    : null;
  if (youtube && /^[\w-]{11}$/.test(youtube)) return `https://www.youtube-nocookie.com/embed/${youtube}`;

  return BLOCKED.some((name) => host === name || host.endsWith(`.${name}`)) ? null : url.href;
}

function parse(text) {
  try {
    const url = new URL(text);
    return ["http:", "https:"].includes(url.protocol) ? url : null;
  } catch {
    return null;
  }
}
