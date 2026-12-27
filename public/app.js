import { blockedSearch, toUrl } from "/address.js";

const $ = (id) => document.getElementById(id);
const { prefix, encodeUrl, decodeUrl } = self.__uv$config;
const tabs = [];
let current;

// ---------- Motore: service worker + trasporto cifrato verso il server ----------

const engine = startEngine();
engine.catch((error) => {
  console.error(error);
  $("status").textContent = error.userMessage ?? "Non riesco ad avviare la navigazione. Ricarica la pagina.";
});

async function startEngine() {
  if (!navigator.serviceWorker) {
    throw Object.assign(new Error("service worker non disponibile"), {
      userMessage: window.isSecureContext
        ? "Questo browser non permette la navigazione qui, forse perché sei in una finestra privata."
        : "Per navigare, OpenWeb va aperto con un indirizzo https (oppure da localhost).",
    });
  }
  const { BareMuxConnection } = await import("/mux/index.mjs");
  const mux = new BareMuxConnection("/mux/worker.js");
  const wisp = `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/wisp/`;
  await mux.setTransport("/mux/transport.mjs", [{ wisp }]);
  await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;
}

// ---------- Schede ----------

function addTab(url) {
  const tab = { url: null, title: "Nuova scheda", past: [], future: [], frame: null, loading: false };
  tab.element = document.createElement("div");
  tab.element.className = "tab";
  tab.button = document.createElement("button");
  tab.button.setAttribute("role", "tab");
  tab.button.onclick = () => select(tab);
  const close = document.createElement("button");
  close.className = "close";
  close.textContent = "×";
  close.setAttribute("aria-label", "Chiudi scheda");
  close.onclick = () => closeTab(tab);
  tab.element.append(tab.button, close);
  $("tabs").append(tab.element);
  tabs.push(tab);
  select(tab);
  if (url) navigate(tab, url);
  return tab;
}

function closeTab(tab) {
  const index = tabs.indexOf(tab);
  tabs.splice(index, 1);
  tab.frame?.remove();
  tab.element.remove();
  if (!tabs.length) addTab();
  else if (tab === current) select(tabs[Math.min(index, tabs.length - 1)]);
}

function select(tab) {
  current = tab;
  document.activeElement?.blur();
  render();
  tab.element.scrollIntoView({ inline: "nearest", block: "nearest" });
  if (!tab.url) $("search").focus();
}

/** Apre un indirizzo nella scheda; null torna alla pagina iniziale. */
function navigate(tab, url) {
  if (tab.url === url) return load(tab, url);
  tab.past.push(tab.url);
  tab.future = [];
  load(tab, url);
}

function travel(from, to) {
  if (!from.length) return;
  to.push(current.url);
  load(current, from.pop());
}

async function load(tab, url) {
  const ticket = (tab.ticket = Symbol());
  tab.url = url;
  tab.title = url ? new URL(url).host : "Nuova scheda";
  tab.loading = Boolean(url);
  render();
  if (!url) {
    tab.frame?.remove();
    tab.frame = null;
    return;
  }
  try {
    await engine;
  } catch {
    if (tab.ticket === ticket) load(tab, null);
    return;
  }
  if (tab.ticket !== ticket || !tabs.includes(tab)) return;
  tab.frame?.remove();
  tab.frame = document.createElement("iframe");
  // Senza allow-top-navigation un sito non può sostituire l'interfaccia di OpenWeb.
  tab.frame.setAttribute(
    "sandbox",
    "allow-scripts allow-same-origin allow-forms allow-modals allow-downloads allow-pointer-lock allow-presentation",
  );
  tab.frame.allow = "fullscreen; autoplay; clipboard-write; encrypted-media; picture-in-picture";
  tab.frame.onload = () => {
    tab.loading = false;
    sync(tab);
    render();
  };
  tab.frame.src = prefix + encodeUrl(url);
  $("views").append(tab.frame);
  render();
}

// ---------- Allineamento con la pagina visitata ----------

const prepared = new WeakSet();

/** Il sito naviga da solo dentro il riquadro: qui ne leggiamo indirizzo e titolo. */
function sync(tab) {
  const view = tab.frame?.contentWindow;
  let path;
  try {
    path = view.location.pathname + view.location.search + view.location.hash;
  } catch {
    return;
  }
  if (!path.startsWith(prefix)) return;
  if (!prepared.has(view.document)) {
    prepared.add(view.document);
    view.document.addEventListener("click", (event) => onLinkClick(tab, event), true);
    view.open = (url) => {
      if (url) openFromPage(tab, String(url));
      return null;
    };
  }
  const [encoded, ...hash] = path.slice(prefix.length).split("#");
  let url;
  try {
    url = new URL(decodeUrl(encoded) + (hash.length ? `#${hash.join("#")}` : "")).href;
  } catch {
    return;
  }
  const title = view.document.title || new URL(url).host;
  if (url === tab.url && title === tab.title) return;
  if (url !== tab.url) {
    // Un reindirizzamento durante il caricamento non è una nuova tappa.
    if (!tab.loading) {
      tab.past.push(tab.url);
      tab.future = [];
    }
    tab.url = url;
  }
  tab.title = title;
  render();
}

function onLinkClick(tab, event) {
  const link = event.target.closest?.("a[href], area[href]");
  if (!link || event.button !== 0) return;
  const target = link.getAttribute("target")?.toLowerCase();
  const newTab = target === "_blank" || event.ctrlKey || event.metaKey;
  if (!newTab && target !== "_top" && target !== "_parent") return;
  const url = realUrl(link.href);
  if (!url) return;
  event.preventDefault();
  if (newTab) addTab(url);
  else navigate(tab, url);
}

function openFromPage(tab, address) {
  const base = tab.frame.contentDocument.baseURI;
  const url = realUrl(address) ?? realUrl(new URL(address, realUrl(base) ?? tab.url).href);
  if (url) addTab(url);
}

/** Accetta sia indirizzi veri sia quelli già riscritti da Ultraviolet. */
function realUrl(address) {
  try {
    const url = new URL(address);
    if (url.origin === location.origin) {
      if (!url.pathname.startsWith(prefix)) return null;
      return new URL(decodeUrl(url.pathname.slice(prefix.length) + url.search) + url.hash).href;
    }
    return /^https?:$/.test(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

setInterval(() => tabs.forEach(sync), 300);

// ---------- Interfaccia ----------

function render() {
  for (const tab of tabs) {
    const active = tab === current;
    tab.element.classList.toggle("active", active);
    tab.button.setAttribute("aria-selected", active);
    if (tab.button.textContent !== tab.title) tab.button.textContent = tab.button.title = tab.title;
    if (tab.frame) tab.frame.hidden = !active;
  }
  $("start").hidden = Boolean(current.url);
  $("back").disabled = !current.past.length;
  $("forward").disabled = !current.future.length;
  $("reload").disabled = !current.url;
  $("progress").hidden = !current.loading;
  $("blocked").hidden = !current.url || blockedSearch(current.url) === null;
  if (document.activeElement !== $("address")) $("address").value = current.url ?? "";
  document.title = current.url ? `${current.title} - OpenWeb` : "OpenWeb";
}

function submit(input) {
  return (event) => {
    event.preventDefault();
    const url = toUrl(input.value);
    if (!url) return;
    input.blur();
    navigate(current, url);
    $("search").value = "";
  };
}

$("address-form").onsubmit = submit($("address"));
$("search-form").onsubmit = submit($("search"));
$("address").onfocus = (event) => event.target.select();
$("address").onblur = render;
$("use-wikipedia").onclick = () => {
  const text = blockedSearch(current.url);
  if (text !== null) navigate(current, `https://it.wikipedia.org/w/index.php?search=${encodeURIComponent(text)}`);
};
$("new-tab").onclick = () => addTab();
$("home").onclick = () => current.url && navigate(current, null);
$("reload").onclick = () => load(current, current.url);
$("back").onclick = () => travel(current.past, current.future);
$("forward").onclick = () => travel(current.future, current.past);
document.querySelector("nav").onclick = (event) => {
  const link = event.target.closest("a");
  if (!link) return;
  event.preventDefault();
  if (event.ctrlKey || event.metaKey) addTab(link.href);
  else navigate(current, link.href);
};

addTab();
fetch("/session")
  .then((response) => response.json())
  .then(({ password }) => ($("logout").hidden = !password));
