/**
 * Quest Jurídico — Service Worker (PWA Offline)
 * -------------------------------------------------------------
 * Cacheia os arquivos estáticos principais para uso offline em
 * tablets e smartphones (ex.: Galaxy Tab S9 FE), com fallback
 * seguro para nunca interferir no funcionamento normal do app.
 */

"use strict";

const CACHE_NAME = "quest-juridico-v1";

const ASSETS_PARA_CACHE = [
  "./",
  "./index.html",
  "./style.css",
  "./perguntas.js",
  "./sorteio.js",
  "./app.js",
  "./manifest.json",
  "./icon.svg",
  "./icon-192.png",
  "./icon-512.png"
];

// Instalação: pré-cache dos arquivos essenciais
self.addEventListener("install", function (event) {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then(function (cache) {
        return cache.addAll(ASSETS_PARA_CACHE);
      })
      .then(function () {
        return self.skipWaiting();
      })
  );
});

// Ativação: remove caches antigos de versões anteriores
self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches
      .keys()
      .then(function (nomesCaches) {
        return Promise.all(
          nomesCaches.map(function (nome) {
            if (nome !== CACHE_NAME) {
              return caches.delete(nome);
            }
            return Promise.resolve();
          })
        );
      })
      .then(function () {
        return self.clients.claim();
      })
  );
});

// Interceptação de requisições: Cache-First com fallback para rede e index.html offline
self.addEventListener("fetch", function (event) {
  const req = event.request;

  // Ignora métodos diferentes de GET e requisições de outras origens
  if (req.method !== "GET") {
    return;
  }

  let url;
  try {
    url = new URL(req.url);
  } catch (e) {
    return;
  }

  if (url.origin !== self.location.origin) {
    return;
  }

  event.respondWith(
    caches.match(req).then(function (respostaCache) {
      if (respostaCache) {
        return respostaCache;
      }

      return fetch(req)
        .then(function (respostaRede) {
          // Salva no cache apenas respostas válidas da mesma origem
          if (
            respostaRede &&
            respostaRede.status === 200 &&
            respostaRede.type === "basic"
          ) {
            const copiaParaCache = respostaRede.clone();
            caches.open(CACHE_NAME).then(function (cache) {
              cache.put(req, copiaParaCache);
            });
          }
          return respostaRede;
        })
        .catch(function () {
          // Fallback seguro para navegações offline
          if (req.mode === "navigate") {
            return caches.match("./index.html");
          }
          return new Response("Recurso indisponível offline.", {
            status: 503,
            statusText: "Offline",
            headers: { "Content-Type": "text/plain; charset=utf-8" }
          });
        });
    })
  );
});
