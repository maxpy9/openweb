import { createApp } from "./server.js";

const port = Number(process.env.PORT ?? 8080);
const password = process.env.OPENWEB_PASSWORD ?? "";
// Senza password il sito resta raggiungibile solo da questo computer:
// un proxy aperto a tutti verrebbe abusato nel giro di poche ore.
const host = process.env.HOST ?? (password ? "0.0.0.0" : "127.0.0.1");
const loopback = ["127.0.0.1", "::1", "localhost"].includes(host);

if (!password && !loopback) {
  console.error("Imposta OPENWEB_PASSWORD prima di esporre OpenWeb in rete.");
  process.exit(1);
}

createApp({ password }).listen(port, host, () => {
  console.log(`OpenWeb è attivo su http://${loopback ? "localhost" : host}:${port}`);
  if (!password) console.log("Nessuna password impostata: accessibile solo da questo computer.");
});
