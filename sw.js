/* RADAR PRO 2.0 - SERVICE WORKER */

const CACHE_NAME = 'radar-pro-v2.0.1';

const FILES = [

  '/',

  '/index.html',

  '/manifest.json',

  '/icon.svg',

  '/studio/video-engine.js'

];

/* INSTALACAO */

self.addEventListener('install', event => {

  event.waitUntil(

    (async () => {

      const cache = await caches.open(CACHE_NAME);

      await cache.addAll(

        FILES.map(file =>

          new Request(file, {
            cache: 'reload'
          })

        )

      );

      await self.skipWaiting();

    })()

  );

});

/* ATIVACAO E LIMPEZA */

self.addEventListener('activate', event => {

  event.waitUntil(

    (async () => {

      const keys = await caches.keys();

      await Promise.all(

        keys

          .filter(key =>

            key.startsWith('radar-pro-') &&

            key !== CACHE_NAME

          )

          .map(key => caches.delete(key))

      );

      await self.clients.claim();

    })()

  );

});

/* CONTROLE DE REQUISICOES */

self.addEventListener('fetch', event => {

  const request = event.request;

  const url = new URL(request.url);

  /* NAO ARMAZENAR CONSULTAS DAS APIS */

  if (

    request.method !== 'GET' ||

    url.origin !== self.location.origin ||

    url.pathname.startsWith('/api/')

  ) {

    return;

  }

  const isAppFile =

    request.mode === 'navigate' ||

    FILES.includes(url.pathname);

  if (!isAppFile) return;

  /* PRIORIZAR A VERSAO ATUALIZADA */

  event.respondWith(

    (async () => {

      const cache = await caches.open(CACHE_NAME);

      try {

        const response = await fetch(request, {

          cache: 'no-store'

        });

        if (response.ok && !response.redirected) {

          try {

            await cache.put(

              request,

              response.clone()

            );

          } catch (error) {

            console.warn('Cache Radar Pro:', error);

          }

        }

        return response;

      } catch (error) {

        const cached = await cache.match(request);

        if (cached) return cached;

        if (request.mode === 'navigate') {

          const fallback = await cache.match('/index.html');

          if (fallback) return fallback;

        }

        return Response.error();

      }

    })()

  );

});