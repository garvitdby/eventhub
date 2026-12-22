// Load a scraper SQL dump into the local D1: node scripts/seed-local.mjs [file]
// Sent in chunks because Windows caps a command line at ~32 KB.
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const CF_BIN = fileURLToPath(new URL('../node_modules/cf/bin/cf', import.meta.url));

const D1_ID = '7c08e72c-94bf-45f8-bb1a-e19f65550a65';
const MAX_CHARS = 20_000;
const file = process.argv[2] ?? '.cloudflare/seed.sql';
const statements = readFileSync(file, 'utf8').split('\n').filter((l) => l.trim());

const chunks = [];
let current = [];
let size = 0;
for (const s of statements) {
	if (size + s.length > MAX_CHARS && current.length) {
		chunks.push(current.join('\n'));
		current = [];
		size = 0;
	}
	current.push(s);
	size += s.length + 1;
}
if (current.length) chunks.push(current.join('\n'));

for (const [i, sql] of chunks.entries()) {
	// Run cf's JS entry with node directly: no shell, so SQL quotes are passed through untouched.
	const r = spawnSync(process.execPath, [CF_BIN, 'd1', 'raw', D1_ID, '--local', '--sql', sql], {
		encoding: 'utf8',
	});
	if (r.status !== 0) {
		console.error(`chunk ${i + 1} failed:\n${r.stderr || r.stdout}`);
		process.exit(1);
	}
	console.log(`chunk ${i + 1}/${chunks.length} ok`);
}
console.log(`Loaded ${statements.length} statements into local D1.`);
