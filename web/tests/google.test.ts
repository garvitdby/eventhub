import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { authUrl, newFlow, readIdToken, safeNext } from '../src/lib/google.ts';

const expect = { clientId: 'client', nonce: 'n1', now: 1000 };
const good = { iss: 'https://accounts.google.com', aud: 'client', exp: 2000, nonce: 'n1', sub: '42', email: 'a@example.com', email_verified: true, name: 'Zoë अ' };
const jwt = (claims: object) => `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`;

test('a valid ID token gives the user', () => {
	assert.deepEqual(readIdToken(jwt(good), expect), { sub: '42', email: 'a@example.com', name: 'Zoë अ' });
	assert.equal(readIdToken(jwt({ ...good, name: undefined }), expect).name, 'a');
});

test('bad ID tokens are refused', () => {
	const bad = [
		{ iss: 'https://evil.com' }, { aud: 'other' }, { aud: ['client'] }, { exp: 1000 }, { exp: undefined }, { nonce: 'n2' }, { nonce: undefined },
		{ sub: '' }, { email: undefined }, { email_verified: false }, { email_verified: 'false' }, { email_verified: undefined },
	];
	for (const change of bad) assert.throws(() => readIdToken(jwt({ ...good, ...change }), expect), /id token/, JSON.stringify(change));
	assert.throws(() => readIdToken('garbage', expect));
	assert.throws(() => readIdToken(jwt({ ...good, nonce: undefined }), { ...expect, nonce: undefined as unknown as string }));
});

test('the return path stays on this site', () => {
	for (const ok of ['/account', '/e/abc-x?y=1', '/loginhelp']) assert.equal(safeNext(ok), ok);
	for (const bad of [
		null, 5, '', 'account', 'https://evil.com', '//evil.com', '/\\evil.com', '/\t/evil.com', '/.//evil.com', '/x/..//evil.com',
		'javascript:alert(1)', '/login', '/logout', '/auth/callback?code=1', '/' + 'x'.repeat(600),
	])
		assert.equal(safeNext(bad), '/account', String(bad));
});

test('the Google URL uses S256 PKCE and never leaks the verifier', async () => {
	const flow = { ...newFlow('/account'), verifier: 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk' };
	const raw = await authUrl(flow, 'client', 'https://x.test/auth/callback');
	const q = new URL(raw).searchParams;
	assert.equal(q.get('code_challenge'), createHash('sha256').update(flow.verifier).digest('base64url'));
	assert.equal(q.get('state'), flow.state);
	assert.ok(!raw.includes(flow.verifier));
});
