// Pure sums for /stats. The .ts imports let `node --test` run it.
import { CATEGORIES, CITIES, CITY_SLUGS, eventPath, SOURCES } from './site.ts';

export const CLICK_DAYS = 30;
export const LATE = 12 * 3600; // two missed scrapes
const TOP = 10;
const SCRAPED = ['luma', 'meetup', 'allevents']; // listed even with no events, so a broken scraper stands out

/** One city, source and category. `seen` is when a scraper last confirmed one of these events. */
export type EventCount = { city: string; source: string; category: string; n: number; seen: number | null };
export type ClickCount = { id: string; title: string; city: string; source: string; n: number; open: boolean };
export type StatsData = { events: EventCount[]; clicks: ClickCount[]; at: number };

const sum = (rows: { n: number }[]) => rows.reduce((t, r) => t + r.n, 0);
const label = (source: string) => (source === 'community' ? 'Submitted by people' : (SOURCES[source] ?? source));

export function buildStats({ events, clicks, at }: StatsData) {
	const extra = [...events, ...clicks].map((r) => r.source).filter((s) => !SCRAPED.includes(s));
	return {
		events: sum(events),
		clicks: sum(clicks),
		cities: CITY_SLUGS.map((c) => ({
			slug: c,
			name: CITIES[c].name,
			events: sum(events.filter((r) => r.city === c)),
			clicks: sum(clicks.filter((r) => r.city === c)),
		})),
		sources: [...SCRAPED, ...new Set(extra)].map((s) => {
			const mine = events.filter((r) => r.source === s);
			const scraped = SCRAPED.includes(s);
			const seen = scraped ? Math.max(0, ...mine.map((r) => r.seen ?? 0)) || null : null;
			return { name: label(s), events: sum(mine), clicks: sum(clicks.filter((r) => r.source === s)), scraped, seen, late: scraped && (!seen || at - seen > LATE) };
		}),
		categories: Object.entries(CATEGORIES)
			.map(([key, name]) => ({ name, events: sum(events.filter((r) => r.category === key)) }))
			.filter((c) => c.events)
			.sort((a, b) => b.events - a.events),
		top: clicks
			.filter((r) => r.open)
			.sort((a, b) => b.n - a.n || a.title.localeCompare(b.title))
			.slice(0, TOP)
			.map((r) => ({ title: r.title, path: eventPath(r), city: CITIES[r.city as keyof typeof CITIES]?.name ?? r.city, clicks: r.n })),
	};
}
