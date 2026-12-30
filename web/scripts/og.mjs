// Draws the link preview images in public/og. Run it with the dev server up, after adding a city or changing the look.
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SITE = 'http://localhost:4321';
const BROWSER = process.env.BROWSER_PATH ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const html = await (await fetch(`${SITE}/events`)).text();
const cities = [...html.matchAll(/<h2><a href="\/([a-z-]+)">([^<]+)<\/a><\/h2>/g)].map((m) => [m[1], `Find your people in ${m[2]}`]);
if (!cities.length) throw new Error('No cities found on /events');

const browser = spawn(BROWSER, ['--headless=new', '--disable-extensions', '--remote-debugging-port=9377', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'og-'))}`, 'about:blank'], { stdio: 'ignore' });
try {
	let page;
	for (let i = 0; i < 40 && !page; i++) {
		await sleep(250);
		page = await fetch('http://127.0.0.1:9377/json').then(async (r) => (await r.json()).find((t) => t.type === 'page')).catch(() => undefined);
	}
	const ws = new WebSocket(page.webSocketDebuggerUrl);
	await new Promise((r) => (ws.onopen = r));
	let id = 0;
	const waiting = new Map();
	ws.onmessage = (m) => {
		const d = JSON.parse(m.data);
		waiting.get(d.id)?.(d.result);
	};
	const send = (method, params = {}) => new Promise((r) => (waiting.set(++id, r), ws.send(JSON.stringify({ id, method, params }))));
	await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 630, deviceScaleFactor: 1, mobile: false });
	await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
	await send('Page.navigate', { url: `${SITE}/` });
	await sleep(3000);
	for (const [name, title] of [['site', 'Find your people, then pick the plan'], ...cities]) {
		await send('Runtime.evaluate', {
			awaitPromise: true,
			expression: `(async () => {
				window.art ??= document.querySelector('.stage').outerHTML;
				document.body.innerHTML = '<div style="display:grid;grid-template-columns:1fr 500px;gap:24px;align-items:center;height:630px;padding:0 56px 0 72px"><div><p style="display:flex;align-items:center;gap:16px;margin:0 0 36px;font-size:34px;font-weight:700;letter-spacing:-.02em"><img src="/favicon.svg" width="52" height="52">EventHub</p><h1 style="margin:0;font-size:80px;line-height:1;letter-spacing:-.045em"></h1></div>' + window.art + '</div>';
				document.querySelector('h1').textContent = ${JSON.stringify(title)};
				await document.fonts.ready;
				await document.querySelector('img').decode();
			})()`,
		});
		const { data } = await send('Page.captureScreenshot');
		writeFileSync(new URL(`../public/og/${name}.png`, import.meta.url), Buffer.from(data, 'base64'));
		console.log(`public/og/${name}.png`);
	}
} finally {
	browser.kill();
}
process.exit();
