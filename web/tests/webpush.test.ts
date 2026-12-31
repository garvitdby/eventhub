import assert from 'node:assert/strict';
import { test } from 'node:test';
import { authorization, fromB64, isPushService, publicKey } from '../src/lib/webpush.ts';

test('signature can be checked with the public key and names the push service', async () => {
	const { privateKey } = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
	const { x, y, d } = await crypto.subtle.exportKey('jwk', privateKey);
	const vapid = `${x}.${y}.${d}`;
	const [, token, k] = (await authorization('https://fcm.googleapis.com', vapid, 'https://example.com', 1000)).match(/^vapid t=(\S+), k=(\S+)$/)!;
	assert.equal(k, publicKey(vapid));
	assert.ok(!token.includes(d!));
	const [head, claims, sig] = token.split('.');
	assert.deepEqual(JSON.parse(atob(claims)), { aud: 'https://fcm.googleapis.com', exp: 1000 + 43200, sub: 'https://example.com' });
	const key = await crypto.subtle.importKey('raw', fromB64(k), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
	assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, fromB64(sig), new TextEncoder().encode(`${head}.${claims}`)));
});

test('only the known push services are allowed', () => {
	for (const ok of ['https://fcm.googleapis.com/fcm/send/abc', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://web.push.apple.com/Qx', 'https://wns2-sg2p.notify.windows.com/w/?token=x']) assert.ok(isPushService(ok), ok);
	for (const bad of ['http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.com/x', 'https://evil.com/fcm.googleapis.com', 'https://fcm.googleapis.com:8443/x', 'https://a@fcm.googleapis.com/x', 'https://xpush.apple.com/x', 'https://localhost/x', 'http://localhost:9799/x', '', `https://fcm.googleapis.com/${'a'.repeat(1000)}`]) assert.ok(!isPushService(bad), bad);
});
