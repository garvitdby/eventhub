import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('every configured timer has a job in the worker', () => {
	const config = [...read('cloudflare.config.ts').matchAll(/schedule: '([^']+)'/g)].map((m) => m[1]);
	const worker = [...read('src/worker.ts').matchAll(/_CRON = '([^']+)'/g)].map((m) => m[1]);
	assert.equal(config.length, 2);
	assert.deepEqual(config.sort(), worker.sort());
});
