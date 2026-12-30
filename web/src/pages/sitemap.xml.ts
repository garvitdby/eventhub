import type { APIRoute } from 'astro';
import { categoryCounts, sitemapEvents } from '../lib/events';
import { CITY_SLUGS, eventPath } from '../lib/site';

export const GET: APIRoute = async ({ site }) => {
	const base = site!.href.replace(/\/$/, '');
	const [events, ...counts] = await Promise.all([sitemapEvents(), ...CITY_SLUGS.map(categoryCounts)]);
	const urls: { loc: string; lastmod?: number }[] = [{ loc: '/' }, { loc: '/events' }, { loc: '/circle' }, { loc: '/submit' }];
	CITY_SLUGS.forEach((c, i) => {
		urls.push({ loc: `/${c}` });
		for (const cat of Object.keys(counts[i])) urls.push({ loc: `/${c}/${cat}` });
	});
	for (const e of events) urls.push({ loc: eventPath(e), lastmod: e.updatedAt });

	const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
	const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
	.map((u) => `<url><loc>${esc(base + u.loc)}</loc>${u.lastmod ? `<lastmod>${new Date(u.lastmod * 1000).toISOString().slice(0, 10)}</lastmod>` : ''}</url>`)
	.join('\n')}
</urlset>`;
	return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
};
