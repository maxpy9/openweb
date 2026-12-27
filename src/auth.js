import { createHmac, scryptSync, timingSafeEqual } from "node:crypto";

const COOKIE = "openweb_session";
const SESSION_SECONDS = 30 * 24 * 60 * 60;
const MAX_FAILURES = 10;
const WINDOW_MS = 60_000;

/** Accesso con password unica. La sessione è un cookie firmato, senza stato sul server. */
export function createAuth(password) {
  if (!password) {
    return { enabled: false, isLoggedIn: () => true };
  }

  const key = scryptSync(password, "openweb-session-v1", 32);
  const hmac = (text) => createHmac("sha256", key).update(text).digest();
  const expected = hmac(`password:${password}`);
  const failures = new Map();

  return {
    enabled: true,

    isLoggedIn(req) {
      const token = readCookie(req, COOKIE);
      const [expires, signature] = (token ?? "").split(".");
      if (!signature || !(Number(expires) > Date.now())) return false;
      const given = Buffer.from(signature, "base64url");
      const valid = hmac(`session:${expires}`);
      return given.length === valid.length && timingSafeEqual(given, valid);
    },

    /** Restituisce "ok", "wrong" oppure "throttled". */
    checkPassword(given, address) {
      const now = Date.now();
      for (const [key, entry] of failures) if (entry.until <= now) failures.delete(key);
      const entry = failures.get(address) ?? { count: 0, until: now + WINDOW_MS };
      if (entry.count >= MAX_FAILURES) return "throttled";
      if (timingSafeEqual(hmac(`password:${given}`), expected)) {
        failures.delete(address);
        return "ok";
      }
      entry.count += 1;
      failures.set(address, entry);
      return "wrong";
    },

    sessionCookie(secure) {
      const expires = String(Date.now() + SESSION_SECONDS * 1000);
      const token = `${expires}.${hmac(`session:${expires}`).toString("base64url")}`;
      return cookie(token, SESSION_SECONDS, secure);
    },

    clearCookie: (secure) => cookie("", 0, secure),
  };
}

function cookie(value, maxAge, secure) {
  return `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}

function readCookie(req, name) {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const index = part.indexOf("=");
    if (index > 0 && part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return null;
}
