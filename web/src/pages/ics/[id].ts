import type { APIRoute } from 'astro';
import { getEvent } from '../../lib/events';
import { ics } from '../../lib/ics';
import { eventPath, placeName, slugify, sourceName } from '../../lib/site';

/** Calendar file for one event. Public: it holds nothing about the visitor. */
export const GET: APIRoute = async ({ params, site }) => {
	const id = params.id ?? '';
	const ev = /^[a-f0-9]{8,32}$/.test(id) ? await getEvent(id) : undefined;
	if (!ev) return new Response('Event not found', { status: 404 });
	return new Response(ics(ev, { url: new URL(eventPath(ev), site).href, where: placeName(ev), source: sourceName(ev) }), {
		headers: {
			'Content-Type': 'text/calendar; charset=utf-8',
			'Content-Disposition': `attachment; filename="${slugify(ev.title) || 'event'}.ics"`,
			'Cache-Control': 'public, max-age=600',
			'X-Robots-Tag': 'noindex',
		},
	});
};
