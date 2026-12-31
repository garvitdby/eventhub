import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const file = (p: string) => new URL(`../${p}`, import.meta.url);
const read = (p: string) => readFileSync(file(p), 'utf8');
const pngSize = (p: string) => {
	const png = readFileSync(file(p));
	assert.equal(png.toString('latin1', 1, 4), 'PNG', p);
	return `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`;
};
const manifest = JSON.parse(read('public/manifest.webmanifest'));

test('manifest has what phones need to install the site', () => {
	assert.ok(manifest.name && manifest.short_name);
	assert.equal(manifest.start_url, '/');
	assert.equal(manifest.display, 'standalone');
	const plain = manifest.icons.filter((i: { purpose?: string }) => !i.purpose).map((i: { sizes: string }) => i.sizes);
	assert.deepEqual(plain, ['192x192', '512x512']);
	assert.ok(manifest.icons.some((i: { purpose?: string }) => i.purpose === 'maskable'));
});

test('icons exist at the sizes given', () => {
	for (const { src, sizes } of [...manifest.icons, ...manifest.shortcuts.flatMap((s: { icons: object[] }) => s.icons)]) assert.equal(pngSize(`public${src}`), sizes, src);
	assert.equal(pngSize('public/icons/apple-touch-icon.png'), '180x180');
});

test('shortcuts open pages that exist', () => {
	for (const { url } of manifest.shortcuts) assert.ok(existsSync(file(`src/pages${url}.astro`)), url);
});

test('colours match the theme', () => {
	const paper = read('src/styles/global.css').match(/--paper: (#\w+)/)?.[1];
	assert.equal(manifest.theme_color, paper);
	assert.equal(manifest.background_color, paper);
	assert.ok(read('src/layouts/Base.astro').includes(`name="theme-color" content="${paper}"`));
});
