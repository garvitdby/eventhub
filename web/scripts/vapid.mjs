// Adds VAPID_KEY, the key that signs notifications, to .dev.vars and .env.release. Prints no secret.
// Never replace a key in use: every device would have to turn notifications on again.
import { appendFileSync, readFileSync } from 'node:fs';

for (const name of ['.dev.vars', '.env.release']) {
	const file = new URL(`../${name}`, import.meta.url);
	const text = readFileSync(file, 'utf8');
	if (/^VAPID_KEY=/m.test(text)) {
		console.log(`${name}: already has a key, left alone`);
		continue;
	}
	const { privateKey } = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']);
	const { x, y, d } = await crypto.subtle.exportKey('jwk', privateKey);
	appendFileSync(file, `${text.endsWith('\n') ? '' : '\n'}VAPID_KEY=${x}.${y}.${d}\n`);
	console.log(`${name}: key added`);
}
