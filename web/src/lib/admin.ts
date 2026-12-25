import { env } from 'cloudflare:workers';
import type { User } from './session';
import { nowSec } from './time';

export const COOKIE = 'eh_admin';
export const SESSION = 7 * 86400;
const enc = new TextEncoder();

// A missing or short key disables admin entirely instead of leaving it guessable.
const adminKey = () => (env.ADMIN_KEY?.length >= 24 ? env.ADMIN_KEY : null);

const hmacKey = (secret: string) => crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);

/** The one Google account that may moderate. An unset ADMIN_SUB matches nobody. */
export const isAdmin = (user: User | undefined) => !!env.ADMIN_SUB && user?.googleSub === env.ADMIN_SUB;

/** Compare via HMAC verify, which is constant-time. */
export async function keyMatches(input: string) {
	const key = adminKey();
	if (!key || !input) return false;
	const k = await hmacKey(key);
	const mac = await crypto.subtle.sign('HMAC', k, enc.encode(input));
	return crypto.subtle.verify('HMAC', k, mac, enc.encode(key));
}

export async function newSession() {
	const exp = String(nowSec() + SESSION);
	const mac = await crypto.subtle.sign('HMAC', await hmacKey(adminKey()!), enc.encode(`session:${exp}`));
	return `${exp}.${[...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
}

export async function validSession(cookie: string | undefined) {
	const key = adminKey();
	const m = /^(\d{10})\.([0-9a-f]{64})$/.exec(cookie ?? '');
	if (!key || !m || Number(m[1]) < nowSec()) return false;
	const mac = Uint8Array.from(m[2].match(/../g)!, (h) => Number.parseInt(h, 16));
	return crypto.subtle.verify('HMAC', await hmacKey(key), mac, enc.encode(`session:${m[1]}`));
}
