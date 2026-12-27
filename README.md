# OpenWeb

Un browser dentro una pagina web: cerchi su Google, apri i siti e navighi a schede,
e tutto il traffico passa dal server su cui gira OpenWeb.

I siti restano sempre dentro OpenWeb: l'indirizzo del browser non cambia e i link che aprirebbero
un'altra finestra si aprono nello stesso riquadro. Una scheda interna nasce solo con il pulsante +.

## Avvio sul tuo computer

Serve Node.js 20 o successivo.

```sh
npm install
npm start
```

Poi apri <http://localhost:8080>. Senza password il sito è raggiungibile solo da quel computer.

## Pubblicazione

Serve un servizio che tenga acceso un processo Node e accetti i WebSocket. Gli hosting solo statici,
come GitHub Pages, non bastano. Il `Dockerfile` è pronto.

OpenWeb è un proxy: Cloudflare, Vercel e Railway li vietano nelle loro regole. Prima di pubblicarlo
controlla che il servizio scelto li ammetta.

| Variabile | A cosa serve |
| --- | --- |
| `OPENWEB_PASSWORD` | Password di accesso. Obbligatoria per esporre il sito in rete. |
| `PORT` | Porta di ascolto, `8080` se non indicata. |
| `HOST` | Indirizzo di ascolto. Con la password è `0.0.0.0`, senza è `127.0.0.1`. |

Il sito pubblicato deve usare **https**: i browser non attivano i service worker su http.

## Come funziona

- [Ultraviolet](https://github.com/titaniumnetwork-dev/Ultraviolet), in un service worker, riscrive
  le pagine perché restino dentro OpenWeb.
- [epoxy](https://github.com/MercuryWorkshop/epoxy-tls) cifra l'HTTPS nel tuo browser. Il server
  inoltra i dati cifrati: vede quali siti contatti, non il contenuto delle pagine HTTPS.
- [wisp-js](https://github.com/MercuryWorkshop/wisp-js) è il tunnel sul server. Blocca gli
  indirizzi di rete interna e ogni porta diversa da 80, 443, 8080 e 8443.

## Limiti

- Google può chiedere una verifica anti-robot se il server ha un IP da data center. In quel caso
  compare un collegamento per ripetere la ricerca su Wikipedia. Da una connessione di casa è meno
  probabile che succeda.
- Tutti i siti visitati condividono l'origine di OpenWeb, quindi mancano le barriere che un
  browser mette fra un sito e l'altro. Non usarlo per banca, email o altri account importanti.
- YouTube si apre senza la sua grafica e Bing non mostra i risultati. Accessi, video protetti e
  altri siti molto complessi possono non funzionare.

## Test

```sh
npm test
```

`epoxy-transport` è distribuito con licenza AGPL-3.0: tienine conto se ridistribuisci il progetto.
