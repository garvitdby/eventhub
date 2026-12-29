import { env } from 'cloudflare:workers';
import { buildDigest } from './digest';
import { upcomingIn } from './events';
import { CITIES, CITY_SLUGS } from './site';
import { nowSec } from './time';

// Local dev posts only to TELEGRAM_CHAT, so it can never reach the public channels.
const DEV = import.meta.env.DEV;
const API = (DEV && import.meta.env.TELEGRAM_API) || 'https://api.telegram.org';

/** Post today's events to each city's channel. Never retries: an unclear failure could mean a double post. */
export async function sendDigests() {
	const token = env.TELEGRAM_BOT_TOKEN;
	if (!token) return console.warn('digest: no bot token, nothing sent');
	const now = nowSec();
	const failed: string[] = [];
	for (const city of CITY_SLUGS) {
		const chat: string | undefined = DEV ? import.meta.env.TELEGRAM_CHAT : CITIES[city].telegram && `@${CITIES[city].telegram}`;
		if (!chat) continue;
		try {
			const text = buildDigest(city, await upcomingIn(city, now), now, import.meta.env.SITE);
			if (!text) {
				console.log(`digest: ${city} has nothing today`);
				continue;
			}
			const r = await fetch(`${API}/bot${token}/sendMessage`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ chat_id: chat, text, parse_mode: 'HTML', link_preview_options: { is_disabled: true } }),
				signal: AbortSignal.timeout(10_000),
			});
			if (!r.ok) throw new Error(`HTTP ${r.status}`);
			console.log(`digest: ${city} sent`);
		} catch (e) {
			failed.push(city);
			// The token is part of the URL, so keep it out of the logs.
			console.error(`digest: ${city} failed: ${String(e).replaceAll(token, '***')}`);
		}
	}
	// Marks the cron run as failed in the Cloudflare dashboard.
	if (failed.length) throw new Error(`digest failed for ${failed.join(', ')}`);
}
