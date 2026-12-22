const scope = self.registration.scope;
const cachePrefix = `task-matrix-shell:${scope}:`;
const cacheName = `${cachePrefix}v2`;
const indexUrl = new URL('index.html', scope).href;
const staticUrls = new Set(['css/style.css?v=2', 'js/app.js?v=2'].map(path => new URL(path, scope).href));

self.addEventListener('install', event => {
    const shell = [indexUrl, ...staticUrls].map(url => new Request(url, { cache: 'reload' }));
    event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(shell)));
});

self.addEventListener('activate', event => {
    event.waitUntil(caches.keys().then(keys => Promise.all(
        keys.filter(key => key.startsWith(cachePrefix) && key !== cacheName)
            .map(key => caches.delete(key))
    )));
});

self.addEventListener('fetch', event => {
    const { request } = event;
    if (request.method !== 'GET') return;

    if (request.mode === 'navigate' && (request.url === scope || request.url === indexUrl)) {
        const fresh = fetch(request);
        event.waitUntil(fresh.then(async response => {
            if (!response.ok || response.redirected) return;

            const copy = response.clone();
            // 云托管入口可能返回访问提示页，只保存应用自己的页面。
            const html = await response.clone().text();
            if (!html.includes('<link rel="manifest" href="manifest.webmanifest">')) return;

            const cache = await caches.open(cacheName);
            await cache.put(indexUrl, copy);
        }).catch(() => {}));
        event.respondWith(fresh.catch(async error => {
            const cached = await caches.match(indexUrl, { cacheName });
            if (cached) return cached;
            throw error;
        }));
        return;
    }

    if (!staticUrls.has(request.url)) return;

    const cache = caches.open(cacheName);
    const fresh = fetch(request);
    event.waitUntil(fresh.then(response => {
        const contentType = response.headers.get('Content-Type') || '';
        const expected = new URL(request.url).pathname.endsWith('.css') ? 'text/css' : 'javascript';
        if (!response.ok || response.redirected || !contentType.includes(expected)) return;

        const copy = response.clone();
        return cache.then(openCache => openCache.put(request, copy));
    }).catch(() => {}));

    event.respondWith(cache.then(openCache => openCache.match(request))
        .catch(() => undefined)
        .then(cached => cached || fresh));
});
