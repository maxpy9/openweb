import { describe, searchWeb } from "./search.js";

const PAGE = 10;
const $ = (id) => document.getElementById(id);
let controller;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function show(query) {
  controller?.abort();
  controller = new AbortController();
  document.body.classList.toggle("searching", Boolean(query));
  document.title = query ? `${query} - OpenWeb` : "OpenWeb";
  $("query").value = query;
  $("answer").replaceChildren();
  $("results").replaceChildren();
  $("more").hidden = true;
  $("status").textContent = "";
  scrollTo(0, 0);
  if (query) run(query, controller.signal);
  else $("query").focus();
}

async function run(query, signal) {
  $("status").textContent = "Cerco…";
  $("content").setAttribute("aria-busy", "true");
  // La descrizione è un extra: se DuckDuckGo non risponde, i risultati restano.
  const description = describe(query, signal)
    .catch(() => null)
    .then((answer) => {
      if (!signal.aborted && answer) $("answer").replaceChildren(answerBox(answer));
      return answer;
    });
  try {
    const results = await searchWeb(query, signal);
    if (signal.aborted) return;
    listResults(results);
    if (results.length) $("status").textContent = results.length === 1 ? "1 risultato" : `${results.length} risultati`;
    else {
      const answer = await description;
      if (signal.aborted) return;
      $("status").textContent = answer
        ? "Nessun altro risultato."
        : `Nessun risultato per “${query}”. Prova con altre parole.`;
    }
  } catch (error) {
    if (signal.aborted) return;
    console.error(error);
    $("status").replaceChildren("La ricerca non ha risposto. ", retryButton(query));
  } finally {
    if (!signal.aborted) $("content").removeAttribute("aria-busy");
  }
}

function retryButton(query) {
  const button = element("button", "link", "Riprova");
  button.onclick = () => show(query);
  return button;
}

function listResults(results) {
  const showNext = () => {
    const shown = $("results").children.length;
    $("results").append(...results.slice(shown, shown + PAGE).map(resultItem));
    $("more").hidden = $("results").children.length >= results.length;
    if (shown) $("results").children[shown].querySelector("button").focus();
  };
  $("more").onclick = showNext;
  showNext();
}

/** Un risultato si apre qui sotto, nella pagina. Il sito esterno è una scelta separata. */
function resultItem(result) {
  const item = element("li");
  const { hostname, pathname } = new URL(result.url);
  const toggle = element("button", "result");
  toggle.setAttribute("aria-expanded", "false");
  toggle.append(element("span", "host", hostname.replace(/^www\./, "")), element("span", "title", result.title));
  const text = element("p", "text", result.text);
  const details = element("div", "details");
  details.hidden = true;
  if (!result.text) details.append(element("p", "", "Per questa pagina non c'è una descrizione."));
  details.append(element("p", "address", hostname + (pathname === "/" ? "" : pathname)), actions(result.url));
  toggle.onclick = () => {
    details.hidden = !details.hidden;
    item.classList.toggle("open", !details.hidden);
    toggle.setAttribute("aria-expanded", String(!details.hidden));
  };
  item.append(toggle, text, details);
  return item;
}

function actions(url) {
  const row = element("div", "actions");
  const copy = element("button", "secondary", "Copia indirizzo");
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(url);
      copy.textContent = "Copiato";
    } catch {
      copy.textContent = "Copia non riuscita";
    }
    setTimeout(() => (copy.textContent = "Copia indirizzo"), 2000);
  };
  row.append(copy, externalLink(url, "Esci e apri il sito ↗"));
  return row;
}

function externalLink(url, text) {
  const link = element("a", "", text);
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

function answerBox({ title, text, image, source, url }) {
  const box = element("section", "answer");
  if (image) {
    const picture = element("img");
    picture.src = image;
    picture.alt = "";
    picture.onerror = () => picture.remove();
    box.append(picture);
  }
  if (title) box.append(element("h2", "", title));
  box.append(element("p", "", text));
  const credit = element("p", "credit", "Da ");
  credit.append(url ? externalLink(url, source) : source, ", tramite DuckDuckGo");
  box.append(credit);
  return box;
}

// La cronologia usa lo stato e non l'indirizzo: Indietro funziona, l'URL resta sempre lo stesso.
function search(query) {
  if (query !== (history.state?.query ?? "")) history.pushState({ query }, "");
  show(query);
}

$("form").onsubmit = (event) => {
  event.preventDefault();
  const query = $("query").value.trim();
  if (!query) return;
  $("query").blur();
  search(query);
};
$("home").onclick = () => search("");
addEventListener("popstate", (event) => show(event.state?.query ?? ""));

show(history.state?.query ?? "");
