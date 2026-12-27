// Alcuni browser per Android non hanno SharedWorker, che serve a bare-mux.
// Lì usiamo un solo Worker normale, tenuto dalla pagina principale di OpenWeb.
(() => {
  if (typeof window === "undefined" || window.SharedWorker) return;
  const main = window.top;
  window.SharedWorker = class SharedWorker {
    constructor() {
      main.__openwebWorker ??= new main.Worker("/mux/fallback-worker.js");
      const channel = new MessageChannel();
      main.__openwebWorker.postMessage("connect", [channel.port2]);
      this.port = channel.port1;
    }
  };
})();
