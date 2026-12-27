import http from "node:http";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import { logging, server as wisp } from "@mercuryworkshop/wisp-js/server";
import { createAuth } from "./auth.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const uv = "node_modules/@titaniumnetwork-dev/ultraviolet/dist";
const mercury = "node_modules/@mercuryworkshop";

// Elenco chiuso dei file pubblici: nessun percorso arriva dal client al disco.
const PUBLIC_FILES = {
  "/login": ["public/login.html"],
  "/style.css": ["public/style.css"],
  "/favicon.svg": ["public/favicon.svg"],
};
const PRIVATE_FILES = {
  "/": ["public/index.html"],
  "/app.js": ["public/app.js"],
  "/address.js": ["public/address.js"],
  "/sw.js": ["public/sw.js"],
  "/uv/uv.config.js": ["public/uv.config.js"],
  // Le pagine visitate caricano questo bundle: il ripiego per i browser
  // senza SharedWorker deve quindi essere già lì dentro.
  "/uv/uv.bundle.js": ["public/shared-worker-shim.js", `${uv}/uv.bundle.js`],
  "/uv/uv.client.js": [`${uv}/uv.client.js`],
  "/uv/uv.handler.js": [`${uv}/uv.handler.js`],
  "/uv/uv.sw.js": [`${uv}/uv.sw.js`],
  "/mux/fallback-worker.js": ["public/fallback-worker.js"],
  "/mux/index.mjs": [`${mercury}/bare-mux/dist/index.mjs`],
  "/mux/worker.js": [`${mercury}/bare-mux/dist/worker.js`],
  "/mux/transport.mjs": [`${mercury}/epoxy-transport/dist/index.mjs`],
};
const TYPES = {
  html: "text/html; charset=utf-8",
  css: "text/css; charset=utf-8",
  svg: "image/svg+xml",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
};

logging.set_level(logging.ERROR); // niente registro dei siti visitati
Object.assign(wisp.options, {
  // Il server non deve diventare una porta verso la rete interna di chi lo ospita.
  allow_private_ips: false,
  allow_loopback_ips: false,
  allow_udp_streams: false,
  port_whitelist: [80, 443, 8080, 8443],
  dns_result_order: "ipv4first",
  stream_limit_total: 256,
});

export function createApp({ password = "" } = {}) {
  const auth = createAuth(password);

  const server = http.createServer((req, res) => {
    handle(req, res, auth).catch((error) => {
      console.error(error);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  });

  server.on("upgrade", (req, socket, head) => {
    socket.on("error", () => socket.destroy());
    if (req.url !== "/wisp/" || !sameOrigin(req) || !auth.isLoggedIn(req)) {
      socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
      return;
    }
    wisp.routeRequest(req, socket, head);
  });

  return server;
}

async function handle(req, res, auth) {
  const path = req.url.split("?")[0];
  const secure = req.headers["x-forwarded-proto"] === "https";

  if (path === "/healthz") return send(res, 200, "ok");

  if (req.method === "POST" && path === "/login" && auth.enabled) {
    if (!sameOrigin(req)) return send(res, 403, "Richiesta non valida");
    const form = new URLSearchParams(await readBody(req));
    const result = auth.checkPassword(form.get("password") ?? "", req.socket.remoteAddress);
    if (result === "ok") return redirect(res, "/", { "set-cookie": auth.sessionCookie(secure) });
    return redirect(res, result === "wrong" ? "/login?errore=password" : "/login?errore=attesa");
  }
  if (req.method === "POST" && path === "/logout" && auth.enabled) {
    return redirect(res, "/login", { "set-cookie": auth.clearCookie(secure) });
  }
  if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, "Metodo non ammesso");

  if (path === "/login" && auth.isLoggedIn(req)) return redirect(res, "/");
  if (Object.hasOwn(PUBLIC_FILES, path)) return sendFiles(req, res, PUBLIC_FILES[path]);

  if (!auth.isLoggedIn(req)) {
    return path === "/" || path.startsWith("/service/")
      ? redirect(res, "/login")
      : send(res, 401, "Accesso richiesto");
  }
  if (path === "/session") {
    res.setHeader("content-type", "application/json");
    return res.end(JSON.stringify({ password: auth.enabled }));
  }
  if (Object.hasOwn(PRIVATE_FILES, path)) return sendFiles(req, res, PRIVATE_FILES[path]);

  // /service/... è gestito dal service worker: se arriva qui non è ancora attivo.
  if (path.startsWith("/service/")) return redirect(res, "/");
  return send(res, 404, "Pagina non trovata");
}

const compress = promisify(gzip);
const cache = new Map();

function loadFiles(files) {
  const id = files.join();
  if (!cache.has(id)) {
    const loading = Promise.all(files.map((file) => readFile(root + file))).then(async (parts) => {
      const body = Buffer.concat(parts.flatMap((part) => [part, Buffer.from("\n")]));
      const etag = `"${createHash("sha256").update(body).digest("base64url").slice(0, 22)}"`;
      return { body, etag, zipped: await compress(body) };
    });
    loading.catch(() => cache.delete(id));
    cache.set(id, loading);
  }
  return cache.get(id);
}

async function sendFiles(req, res, files) {
  const { body, etag, zipped } = await loadFiles(files);
  const headers = {
    "content-type": TYPES[files[0].split(".").pop()],
    "cache-control": "no-cache",
    vary: "accept-encoding",
    "x-content-type-options": "nosniff",
    "x-frame-options": "SAMEORIGIN",
    "referrer-policy": "same-origin",
    etag,
  };
  if (req.headers["if-none-match"]?.includes(etag)) {
    res.writeHead(304, headers);
    return res.end();
  }
  const useGzip = /\bgzip\b/.test(req.headers["accept-encoding"] ?? "");
  if (useGzip) headers["content-encoding"] = "gzip";
  res.writeHead(200, headers);
  res.end(useGzip ? zipped : body);
}

function send(res, status, text) {
  res.writeHead(status, { "content-type": "text/plain; charset=utf-8" });
  res.end(text);
}

function redirect(res, location, headers = {}) {
  res.writeHead(303, { location, "cache-control": "no-store", ...headers });
  res.end();
}

function sameOrigin(req) {
  try {
    // Dietro un inoltro (es. Codespaces) l'host pubblico è in X-Forwarded-Host.
    // Una pagina ostile nel browser non può impostare questa intestazione.
    const { host } = new URL(req.headers.origin);
    return host === req.headers.host || host === req.headers["x-forwarded-host"];
  } catch {
    return false;
  }
}

async function readBody(req) {
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 4096) throw new Error("Richiesta troppo grande");
  }
  return body;
}
