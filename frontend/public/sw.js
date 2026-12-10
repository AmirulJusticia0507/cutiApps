/* Service worker PWA Aplikasi Pengajuan Cuti Pegawai */
/* eslint-disable no-restricted-globals */

const CACHE_NAME = 'cutiapps-pwa-v2';
const OFFLINE_URL = '/offline';
const PRECACHE_URLS = [
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-192.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await cache.addAll(PRECACHE_URLS);
      await precacheOfflinePage(cache);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Data cuti/pegawai bersifat pribadi: jangan pernah disimpan di cache.
  if (url.pathname.startsWith('/api/')) return;

  // Abaikan prefetch payload RSC Next.js.
  if (url.searchParams.has('_rsc')) return;

  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request));
    return;
  }

  if (
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname === '/manifest.webmanifest'
  ) {
    event.respondWith(cacheFirst(request));
  }
});

async function precacheOfflinePage(cache) {
  try {
    const response = await fetch(OFFLINE_URL, { cache: 'reload' });
    if (!response.ok) return;

    const html = await response.clone().text();
    await cache.put(OFFLINE_URL, response);

    // Simpan juga chunk JS/CSS yang dirujuk halaman offline agar bisa dibuka tanpa jaringan.
    const assetUrls = [...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)]
      .map((match) => match[1])
      .filter((value, index, list) => list.indexOf(value) === index);

    await Promise.all(
      assetUrls.map(async (assetUrl) => {
        try {
          const asset = await fetch(assetUrl);
          if (asset.ok) await cache.put(assetUrl, asset);
        } catch {
          /* abaikan aset yang gagal */
        }
      }),
    );
  } catch {
    /* halaman offline tidak wajib tersedia saat instalasi */
  }
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    if (response.ok) await cache.put(request, response.clone());
    return response;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;
    return (await cache.match(OFFLINE_URL)) || Response.error();
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}
