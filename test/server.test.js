import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { WebSocket } from "ws";
import { blockedSearch, toUrl } from "../public/address.js";
import { createApp } from "../src/server.js";

let server, base;
const options = { redirect: "manual" };

before(async () => {
  server = createApp({ password: "segreta" });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server.closeAllConnections();
  server.close();
});

const login = (password, origin = base) =>
  fetch(`${base}/login`, {
    ...options,
    method: "POST",
    headers: { origin },
    body: new URLSearchParams({ password }),
  });

const upgradeStatus = (headers, path = "/wisp/") =>
  new Promise((resolve) => {
    const socket = new WebSocket(base.replace("http", "ws") + path, { headers });
    socket.on("open", () => (socket.terminate(), resolve(101)));
    socket.on("unexpected-response", (_, response) => resolve(response.statusCode));
    socket.on("error", () => {});
  });

test("la barra distingue indirizzi e ricerche", () => {
  assert.equal(toUrl("wikipedia.org/wiki/Roma"), "https://wikipedia.org/wiki/Roma");
  assert.equal(toUrl("http://example.com"), "http://example.com/");
  assert.equal(toUrl("meteo roma"), "https://www.google.com/search?q=meteo%20roma");
  assert.equal(toUrl("quanto fa 3.5"), "https://www.google.com/search?q=quanto%20fa%203.5");
  assert.equal(toUrl("3.5"), "https://www.google.com/search?q=3.5");
  assert.match(toUrl("javascript:alert(1)"), /^https:\/\/www\.google\.com\/search/);
  assert.equal(toUrl("  "), null);
});

test("riconosce la verifica di Google e recupera la ricerca", () => {
  const original = encodeURIComponent("https://www.google.com/search?q=meteo%20roma");
  assert.equal(blockedSearch(`https://www.google.com/sorry/index?continue=${original}`), "meteo roma");
  assert.equal(blockedSearch("https://www.google.com/search?q=roma"), null);
  assert.equal(blockedSearch(`https://example.com/sorry/index?continue=${original}`), null);
});

test("senza accesso non si entra", async () => {
  const home = await fetch(base, options);
  assert.equal(home.status, 303);
  assert.equal(home.headers.get("location"), "/login");
  assert.equal((await fetch(`${base}/app.js`)).status, 401);
  assert.equal((await fetch(`${base}/login`)).status, 200);
  assert.equal(await upgradeStatus({ origin: base }), 403);
});

test("la password giusta apre sito e tunnel, da questa origine soltanto", async () => {
  assert.equal((await login("sbagliata")).headers.get("location"), "/login?errore=password");
  assert.equal((await login("segreta", "https://altro.example")).status, 403);
  const cookie = (await login("segreta")).headers.get("set-cookie").split(";")[0];
  for (const path of ["/", "/sw.js", "/uv/uv.bundle.js", "/mux/worker.js", "/mux/transport.mjs"]) {
    assert.equal((await fetch(base + path, { headers: { cookie } })).status, 200, path);
  }
  assert.equal(await upgradeStatus({ cookie, origin: base }), 101);
  assert.equal(await upgradeStatus({ cookie, origin: "https://altro.example" }), 403);
  const forwarded = { cookie, "x-forwarded-host": "openweb.example" };
  assert.equal(await upgradeStatus({ ...forwarded, origin: "https://openweb.example" }), 101);
  assert.equal(await upgradeStatus({ ...forwarded, origin: "https://altro.example" }), 403);
  assert.equal(await upgradeStatus({ cookie, origin: base }, "/wisp/127.0.0.1:80"), 403);
  assert.equal(await upgradeStatus({ cookie: `${cookie}x`, origin: base }), 403);
});

test("troppi tentativi vengono fermati", async () => {
  for (let i = 0; i < 10; i++) await login("sbagliata");
  assert.equal((await login("segreta")).headers.get("location"), "/login?errore=attesa");
});

test("il tunnel non raggiunge la rete interna", async () => {
  const open = createApp();
  await new Promise((resolve) => open.listen(0, "127.0.0.1", resolve));
  const { port } = open.address();
  const socket = new WebSocket(`ws://127.0.0.1:${port}/wisp/`, { origin: `http://127.0.0.1:${port}` });
  await new Promise((resolve) => socket.on("open", resolve));

  // Pacchetti Wisp: CONNECT = 1, CLOSE = 4, motivo 0x48 = destinazione bloccata.
  const connect = (id, host, destination) =>
    new Promise((resolve) => {
      const head = Buffer.alloc(8);
      head.writeUInt8(1, 0);
      head.writeUInt32LE(id, 1);
      head.writeUInt8(1, 5);
      head.writeUInt16LE(destination, 6);
      socket.on("message", (data) => {
        if (data[0] === 4 && data.readUInt32LE(1) === id) resolve(data[5]);
      });
      socket.send(Buffer.concat([head, Buffer.from(host)]));
    });
  const blocked = [
    ["127.0.0.1", 443],
    ["localhost", 443],
    ["169.254.169.254", 80],
    ["10.0.0.1", 80],
    ["1.1.1.1", 25],
  ];
  for (const [index, [host, destination]] of blocked.entries()) {
    assert.equal(await connect(index + 1, host, destination), 0x48, `${host}:${destination}`);
  }
  socket.terminate();
  open.closeAllConnections();
  open.close();
});
