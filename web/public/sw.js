// Shows circle notifications, and /offline.html when a page can't load. Pages are never stored: they can hold account and chat data.
// Change the number when offline.html or the logo changes.
const CACHE = 'offline-1';
const PAGE = '/offline.html';
const LOGO = '/favicon.svg';

self.addEventListener('install', (e) => {
	e.waitUntil(
		(async () => {
			const cache = await caches.open(CACHE);
			for (const path of [PAGE, LOGO]) {
				const res = await fetch(path, { cache: 'reload' });
				if (!res.ok) throw new Error(`${path}: ${res.status}`);
				// Cloudflare redirects /offline.html to /offline, and browsers refuse a redirected response for a page. A copy drops the mark.
				await cache.put(path, new Response(await res.blob(), { headers: { 'Content-Type': res.headers.get('Content-Type') } }));
			}
			await self.skipWaiting();
		})(),
	);
});

self.addEventListener('activate', (e) => {
	e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
});

self.addEventListener('fetch', (e) => {
	const { request } = e;
	// Forms are left alone, so "Try again" can never send one twice.
	if (request.method !== 'GET') return;
	const path = request.mode === 'navigate' ? PAGE : new URL(request.url).pathname === LOGO ? LOGO : null;
	if (path) e.respondWith(fetch(request).catch(async () => (await caches.match(path)) ?? Response.error()));
});

// A push from src/lib/push.ts is empty, so ask the site what's new. Browsers want every push to show something, even if that fails.
self.addEventListener('push', (e) => {
	e.waitUntil(
		(async () => {
			let alerts = [];
			try {
				const res = await fetch('/push');
				if (res.ok) alerts = await res.json();
			} catch {}
			if (!alerts.length) alerts = [{ title: 'Something new in your circles', path: '/circle', tag: 'circles' }];
			await Promise.all(alerts.map(({ title, body, path, tag }) => self.registration.showNotification(title, { body, tag, data: path, icon: '/icons/icon-192.png' })));
		})(),
	);
});

self.addEventListener('notificationclick', (e) => {
	e.notification.close();
	const url = new URL(e.notification.data ?? '/circle', self.location.origin).href;
	e.waitUntil(
		(async () => {
			const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
			const here = open.find((c) => c.url.split('#')[0] === url);
			// If a circle's tab is open, its chat catches up by itself once it is in front.
			await (here ? here.focus() : self.clients.openWindow(url));
		})(),
	);
});
