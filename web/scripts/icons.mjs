// Draws the app icons in public/icons from public/favicon.svg. Run it after changing the logo.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const BROWSER = process.env.BROWSER_PATH ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const svg = readFileSync(new URL('../public/favicon.svg', import.meta.url)).toString('base64');
// Phones cut their own shape out of maskable and iPhone icons, so those fill the whole square.
const icons = [
	{ name: 'icon-192', size: 192, fill: false },
	{ name: 'icon-512', size: 512, fill: false },
	{ name: 'maskable-512', size: 512, fill: true },
	{ name: 'apple-touch-icon', size: 180, fill: true },
];

const dir = mkdtempSync(join(tmpdir(), 'icons-'));
const page = join(dir, 'icons.html');
writeFileSync(
	page,
	`<img src="data:image/svg+xml;base64,${svg}"><script>
	onload = () => {
		const img = document.querySelector('img');
		for (const { name, size, fill } of ${JSON.stringify(icons)}) {
			const c = Object.assign(document.createElement('canvas'), { width: size, height: size });
			const g = c.getContext('2d');
			g.fillStyle = '#ffd9cd';
			if (fill) g.fillRect(0, 0, size, size);
			g.drawImage(img, 0, 0, size, size);
			document.body.append(Object.assign(document.createElement('pre'), { id: name, textContent: c.toDataURL() }));
		}
	};
	</script>`,
);
const html = execFileSync(
	BROWSER,
	['--headless=new', '--disable-extensions', `--user-data-dir=${join(dir, 'profile')}`, '--dump-dom', pathToFileURL(page).href],
	{ encoding: 'utf8', maxBuffer: 1e7, timeout: 60_000, stdio: ['ignore', 'pipe', 'ignore'] },
);
for (const { name } of icons) {
	const data = html.match(new RegExp(`id="${name}">data:image/png;base64,([^<]+)`))?.[1];
	if (!data) throw new Error(`${name} was not drawn`);
	writeFileSync(new URL(`../public/icons/${name}.png`, import.meta.url), Buffer.from(data, 'base64'));
	console.log(`public/icons/${name}.png`);
}
