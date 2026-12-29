import { env } from 'cloudflare:workers';

const API = (import.meta.env.DEV && import.meta.env.GITHUB_API) || 'https://api.github.com';

/** Start the scrape job on GitHub. Its own schedule runs hours late and skips runs. */
export async function startScrape() {
	const token = env.GITHUB_DISPATCH_TOKEN;
	if (!token) return console.warn('scrape: no GitHub token, not started');
	// Local dev must not start the real job, which writes to the live database.
	if (import.meta.env.DEV && !import.meta.env.GITHUB_API) return console.warn('scrape: skipped in dev');
	try {
		const r = await fetch(`${API}/repos/garvitdby/eventhub/actions/workflows/scrape.yml/dispatches`, {
			method: 'POST',
			headers: {
				Authorization: `Bearer ${token}`,
				Accept: 'application/vnd.github+json',
				'Content-Type': 'application/json',
				'User-Agent': 'eventhub-worker',
			},
			body: JSON.stringify({ ref: 'main' }),
			signal: AbortSignal.timeout(10_000),
		});
		if (!r.ok) throw new Error(`HTTP ${r.status}`);
	} catch (e) {
		// Rethrown so the cron run shows as failed in the Cloudflare dashboard.
		throw new Error(`scrape: not started: ${String(e).replaceAll(token, '***')}`);
	}
	console.log('scrape: started');
}
