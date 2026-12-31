// The sender's signature for browser push (RFC 8292). No Worker imports, so `node --test` can run it.
type Bytes = Uint8Array<ArrayBuffer>;
export const toB64 = (b: Bytes) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const fromB64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)) as Bytes;

const HOSTS = /^(?:fcm\.googleapis\.com|(?:[a-z0-9-]+\.)+(?:push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com))$/;

/** Only the browser makers' push services, so nobody can point our requests at another server. */
export function isPushService(endpoint: string) {
	try {
		const u = new URL(endpoint);
		return endpoint.length <= 1000 && u.protocol === 'https:' && !u.port && !u.username && HOSTS.test(u.hostname);
	} catch {
		return false;
	}
}

/** VAPID_KEY is "x.y.d", the parts of a P-256 key made by scripts/vapid.mjs. */
const parts = (vapidKey: string) => {
	const [x, y, d] = vapidKey.split('.');
	return { x, y, d };
};

/** What a browser needs to subscribe. Not a secret. */
export function publicKey(vapidKey: string) {
	const { x, y } = parts(vapidKey);
	return toB64(new Uint8Array([4, ...fromB64(x), ...fromB64(y)]));
}

/** The Authorization header that proves to one push service that we sent the push. */
export async function authorization(origin: string, vapidKey: string, site: string, now: number) {
	const key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', ...parts(vapidKey) }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
	const encode = (s: string) => new TextEncoder().encode(s) as Bytes;
	const claim = [{ typ: 'JWT', alg: 'ES256' }, { aud: origin, exp: now + 12 * 3600, sub: site }].map((o) => toB64(encode(JSON.stringify(o)))).join('.');
	const signature = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, encode(claim)));
	return `vapid t=${claim}.${toB64(signature)}, k=${publicKey(vapidKey)}`;
}
