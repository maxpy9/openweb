import assert from "node:assert/strict";
import { test } from "node:test";
import { keywords, parseDuckDuckGo, parseMwmbl } from "../docs/search.js";
import { frameUrl, siteFromQuery } from "../docs/viewer.js";

const item = (url, title, extract = "") => ({
  url,
  title: [{ value: title, is_bold: false }],
  extract: extract ? [{ value: extract, is_bold: true }] : [],
});

test("tiene solo le parole utili", () => {
  assert.deepEqual(keywords("Come fare la pizza"), ["pizza"]);
  assert.deepEqual(keywords("perché città"), ["perche", "citta"]);
  assert.deepEqual(keywords("la"), ["la"]);
});

test("mette in alto i risultati pertinenti", () => {
  const items = [item("https://a.it/", "Come fare la sangria"), item("https://b.it/", "Pizza fatta in casa")];
  assert.equal(parseMwmbl(items, "come fare la pizza")[0].url, "https://b.it/");
});

test("scarta doppioni e indirizzi pericolosi", () => {
  const items = [
    item("https://www.a.it/x/", "Uno"),
    item("http://a.it/x", "Doppione"),
    item("javascript:alert(1)", "Male"),
    { url: "https://c.it/" },
  ];
  assert.deepEqual(parseMwmbl(items, "uno"), [
    { url: "https://www.a.it/x/", title: "Uno", text: "" },
    { url: "https://c.it/", title: "c.it", text: "" },
  ]);
  assert.deepEqual(parseMwmbl(null, "uno"), []);
});

test("legge la descrizione solo quando c'è", () => {
  assert.equal(parseDuckDuckGo({ AbstractText: "", Answer: {} }), null);
  const box = parseDuckDuckGo({
    AbstractText: "Capitale d'Italia", Heading: "Roma", Image: "/i/roma.png",
    AbstractSource: "Wikipedia", AbstractURL: "https://it.wikipedia.org/wiki/Roma",
  });
  assert.equal(box.image, "https://duckduckgo.com/i/roma.png");
  assert.equal(box.source, "Wikipedia");
});

test("riconosce i siti da aprire", () => {
  assert.equal(siteFromQuery("TikTok"), "https://www.tiktok.com/");
  assert.equal(siteFromQuery("tiktok @khaby.lame"), "https://www.tiktok.com/@khaby.lame");
  assert.equal(siteFromQuery("ilmeteo.it/meteo/Roma"), "https://ilmeteo.it/meteo/Roma");
  assert.equal(siteFromQuery("video tiktok divertenti"), null);
  assert.equal(siteFromQuery("javascript:alert(1)"), null);
});

test("usa le versioni incorporabili e rispetta i divieti", () => {
  assert.equal(frameUrl("https://www.tiktok.com/"), "https://www.tiktok.com/embed/@tiktok");
  assert.equal(frameUrl("https://www.tiktok.com/@a/video/123"), "https://www.tiktok.com/embed/v2/123");
  assert.equal(frameUrl("https://youtu.be/jNQXAC9IVRw"), "https://www.youtube-nocookie.com/embed/jNQXAC9IVRw");
  assert.equal(frameUrl("https://www.youtube.com/"), null);
  assert.equal(frameUrl("https://it.wikipedia.org/wiki/Roma"), null);
  assert.equal(frameUrl("http://www.ilmeteo.it/"), "https://www.ilmeteo.it/");
});
