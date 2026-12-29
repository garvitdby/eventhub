// Pure text builder for the daily Telegram post. The .ts imports let `node --test` run it.
import type { Event } from './events';
import { CITIES, eventPath, placeName, priceLabel, type CitySlug } from './site.ts';
import { clock, DAY, istDayStart, longDate } from './time.ts';

export const MAX_EVENTS = 10;
type DigestEvent = Pick<Event, 'id' | 'title' | 'startsAt' | 'hasTime' | 'city' | 'venue' | 'locality' | 'priceMin' | 'isFree'>;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Shortened so ten events always fit Telegram's 4,096 characters. */
const cut = (s: string, max: number) => {
	const c = [...s];
	return c.length > max ? `${c.slice(0, max - 1).join('').trimEnd()}…` : s;
};

/** HTML for one city's post, or null when nothing is on today. `events` must not include any that are over. */
export function buildDigest(city: CitySlug, events: DigestEvent[], now: number, site: string): string | null {
	const today = istDayStart(now);
	const on = events.filter((e) => e.startsAt < today + DAY);
	if (!on.length) return null;

	// Starting today with a known time, then today without one, then events already running.
	const rank = (e: DigestEvent) => (e.startsAt < today ? 2 : e.hasTime ? 0 : 1);
	const picks = on.toSorted((a, b) => rank(a) - rank(b) || a.startsAt - b.startsAt || a.title.localeCompare(b.title)).slice(0, MAX_EVENTS);

	const base = site.replace(/\/$/, '');
	const name = CITIES[city].name;
	const items = picks.map((e) => {
		const time = e.startsAt < today ? 'Already running' : e.hasTime ? clock(e.startsAt) : null;
		const facts = [time, cut(placeName(e), 80), priceLabel(e)].filter((x): x is string => !!x);
		return `<a href="${esc(base + eventPath(e))}">${esc(cut(e.title, 100))}</a>\n${esc(facts.join(' · '))}`;
	});
	const all = on.length > picks.length ? `See all ${on.length} events today` : `See today's events on the site`;
	return [`<b>${esc(name)}: ${esc(longDate(now))}</b>`, ...items, `<a href="${base}/${city}?when=today">${all}</a>`].join('\n\n');
}
