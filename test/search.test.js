import assert from "node:assert/strict";
import { test } from "node:test";
import { keywords, parseDuckDuckGo, parseMwmbl } from "../docs/search.js";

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
