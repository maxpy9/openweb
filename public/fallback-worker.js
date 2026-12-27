importScripts("/mux/worker.js");
self.onmessage = (event) => self.onconnect({ ports: event.ports });
