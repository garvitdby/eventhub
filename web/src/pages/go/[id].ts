import type { APIRoute } from 'astro';
import { db, schema } from '../../db';
import { getEvent } from '../../lib/events';
import { nowSec } from '../../lib/time';

const BOT = /bot|crawl|spider|slurp|preview|fetch|curl|wget|python|headless|lighthouse/i;

/** Outbound link to the original listing. Each human click is logged for organizer stats. */
export const GET: APIRoute = async ({ params, request }) => {
	const id = params.id ?? '';
	const ev = /^[a-f0-9]{8,32}$/.test(id) ? await getEvent(id) : undefined;
	if (!ev || !/^https?:\/\//.test(ev.sourceUrl)) return new Response('Event not found', { status: 404 });

	if (!BOT.test(request.headers.get('user-agent') ?? '')) {
		try {
			await db().insert(schema.clicks).values({ eventId: ev.id, source: ev.source, createdAt: nowSec() });
		} catch (e) {
			console.error('click log failed', e); // never block the redirect
		}
	}

	const target = new URL(ev.sourceUrl);
	if (!target.searchParams.has('utm_source')) target.searchParams.set('utm_source', 'eventhub');
	return new Response(null, {
		status: 302,
		headers: { Location: target.href, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
	});
};
