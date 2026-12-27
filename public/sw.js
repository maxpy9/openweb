importScripts("/uv/uv.bundle.js", "/uv/uv.config.js", "/uv/uv.sw.js");

const uv = new UVServiceWorker();

// Il trasporto invia i dati senza dichiararne la lunghezza e alcuni server li rifiutano (errore 411).
uv.on("request", ({ data }) => {
  if (!["GET", "HEAD"].includes(data.method)) {
    data.headers["content-length"] = String(data.body?.size ?? 0);
  }
});

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => {
  if (uv.route(event)) event.respondWith(proxy(event));
});

async function proxy(event) {
  const response = await uv.fetch(event);
  if (response.status !== 500 || !["document", "iframe"].includes(event.request.destination)) {
    return response;
  }
  // Ultraviolet mostra una pagina tecnica in inglese quando un sito non risponde.
  const html = await response.clone().text();
  return html.includes("uvVersion") ? errorPage(event.request.url) : response;
}

function errorPage(url) {
  let host = "questo sito";
  try {
    host = new URL(__uv$config.decodeUrl(url.split(__uv$config.prefix)[1])).host;
  } catch {}
  const safeHost = host.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  return new Response(
    `<!doctype html><html lang="it"><meta charset="utf-8">
<meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light dark">
<title>Pagina non raggiungibile</title>
<style>body{font:17px/1.5 system-ui,sans-serif;max-width:32rem;margin:18vh auto;padding:0 1.5rem}
h1{font-size:1.6rem;line-height:1.2}</style>
<h1>Non riesco ad aprire ${safeHost}</h1>
<p>Il sito non ha risposto o l'indirizzo non esiste. Controlla come è scritto e riprova con il pulsante Ricarica.</p></html>`,
    { status: 502, headers: { "content-type": "text/html; charset=utf-8" } },
  );
}
