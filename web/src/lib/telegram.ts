import { env, waitUntil } from 'cloudflare:workers';
import { count, gte } from 'drizzle-orm';
import { db, schema } from '../db';
import { alertText, changeText, HOUR, type AlertKind, type ChangeKind } from './alert';
import { buildDigest } from './digest';
import { onToday } from './events';
import { CITIES, CITY_SLUGS } from './site';
import { nowSec } from './time';

// Local dev posts only to TELEGRAM_CHAT, so it can never reach the public channels or the admin.
const DEV = import.meta.env.DEV;
const API = (DEV && import.meta.env.TELEGRAM_API) || 'https://api.telegram.org';

async function post(token: string, chat: string, text: string, html = false) {
	const r = await fetch(`${API}/bot${token}/sendMessage`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ chat_id: chat, text, ...(html && { parse_mode: 'HTML' }), link_preview_options: { is_disabled: true } }),
		signal: AbortSignal.timeout(10_000),
	});
	if (!r.ok) throw new Error(`HTTP ${r.status}`);
}

/** The token is part of the URL, so keep it out of the logs. */
const redact = (e: unknown, token: string) => String(e).replaceAll(token, '***');

const TABLES = { submission: schema.submissions, report: schema.reports, claim: schema.claims, person: schema.userReports };

async function queueText(kind: AlertKind) {
	const now = nowSec();
	const table = TABLES[kind];
	const [{ n }] = await db().select({ n: count() }).from(table).where(gte(table.createdAt, Math.floor(now / HOUR) * HOUR));
	return alertText(kind, n, now, import.meta.env.SITE);
}

async function sendAlert(kind: string, build: () => string | null | Promise<string | null>) {
	const token = env.TELEGRAM_BOT_TOKEN;
	const chat: string | undefined = DEV ? import.meta.env.TELEGRAM_CHAT : env.TELEGRAM_ADMIN_CHAT;
	if (!token || !chat) return console.warn('alert: no bot token or chat, nothing sent');
	try {
		const text = await build();
		if (text) await post(token, chat, text);
	} catch (e) {
		console.error(`alert: ${kind} failed: ${redact(e, token)}`);
	}
}

/** Tell the admin about a new item in the queue. Call after saving it: runs after the response and never fails the request. */
export const alertAdmin = (kind: AlertKind) => waitUntil(sendAlert(kind, () => queueText(kind)));

/** Tell the admin that an organizer changed their event. Same rules as alertAdmin. */
export const alertChange = (kind: ChangeKind, eventId: string) => waitUntil(sendAlert(kind, () => changeText(kind, eventId, import.meta.env.SITE)));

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
			const text = buildDigest(city, await onToday(city, now), now, import.meta.env.SITE);
			if (!text) {
				console.log(`digest: ${city} has nothing today`);
				continue;
			}
			await post(token, chat, text, true);
			console.log(`digest: ${city} sent`);
		} catch (e) {
			failed.push(city);
			console.error(`digest: ${city} failed: ${redact(e, token)}`);
		}
	}
	// Marks the cron run as failed in the Cloudflare dashboard.
	if (failed.length) throw new Error(`digest failed for ${failed.join(', ')}`);
}
