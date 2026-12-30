// Pure form logic, shared by the submit page and the admin editor. The .ts imports let `node --test` run it.
// buildEvent must produce the same id and dedupe_key as scrapers/eventhub_scrapers/normalize.py.
import { CITIES, isCategory, isCity } from './site.ts';
import { DAY, isoIST } from './time.ts';

export const FIELDS = [
	'title', 'link', 'date', 'endDate', 'start', 'end', 'city', 'locality', 'venue', 'category', 'priceType', 'price', 'description',
] as const;
export type Field = (typeof FIELDS)[number];
export type Fields = Record<Field, string>;
export type Errors = Partial<Record<Field, string>>;

const LIMITS: Partial<Record<Field, number>> = { title: 200, link: 500, locality: 80, venue: 150, description: 2000 };
const LOCALITY_CANON: Record<string, string> = { bangalore: 'Bengaluru', bombay: 'Mumbai', gurgaon: 'Gurugram', 'new delhi': 'Delhi' };

export function readFields(get: (k: string) => unknown): Fields {
	const out = {} as Fields;
	for (const k of FIELDS) {
		const v = get(k);
		const s = typeof v === 'string' ? v.replace(/\0/g, '').trim() : '';
		out[k] = k === 'description' ? s.replace(/\r\n/g, '\n') : s.replace(/\s+/g, ' ');
	}
	return out;
}

/** Midnight IST for a YYYY-MM-DD string, or null if it is not a real date. */
export function parseDate(s: string): number | null {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
	const ms = Date.parse(`${s}T00:00:00+05:30`);
	if (Number.isNaN(ms)) return null;
	return isoIST(ms / 1000, false) === s ? ms / 1000 : null;
}

const parseTime = (s: string) => {
	const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(s);
	return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 : null;
};

/** Known platforms get the scraper's canonical URL so a later scrape finds the same event. */
export function parseLink(link: string): { source: string; sourceUrl: string } | null {
	let u: URL;
	try {
		u = new URL(link);
	} catch {
		return null;
	}
	if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.') || u.username || u.password) return null;
	const host = u.host.replace(/^www\./, '');
	const known: Record<string, [string, string]> = {
		'luma.com': ['luma', 'luma.com'],
		'lu.ma': ['luma', 'luma.com'],
		'meetup.com': ['meetup', 'www.meetup.com'],
		'allevents.in': ['allevents', 'allevents.in'],
	};
	if (Object.hasOwn(known, host)) {
		const [source, h] = known[host];
		return { source, sourceUrl: `https://${h}${u.pathname.replace(/\/+$/, '')}` };
	}
	u.hash = '';
	return { source: 'community', sourceUrl: u.href };
}

export function dedupeKey(title: string, startsAt: number, city: string) {
	const t = title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
	return `${city}|${isoIST(startsAt, false)}|${t}`;
}

export async function eventId(source: string, sourceUrl: string) {
	const buf = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(`${source}|${sourceUrl}`));
	return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
}

function times(f: Fields) {
	const date = parseDate(f.date);
	if (date == null) return null;
	const lastDay = f.endDate ? parseDate(f.endDate) : null;
	const start = f.start ? parseTime(f.start) : null;
	const end = f.end ? parseTime(f.end) : null;
	if (start == null) return { startsAt: date, endsAt: lastDay != null && lastDay > date ? lastDay : null, hasTime: false };
	const startsAt = date + start;
	let endsAt: number | null = null;
	if (end != null) {
		endsAt = (lastDay ?? date) + end;
		if (lastDay == null && endsAt <= startsAt) endsAt += DAY; // runs past midnight
	} else if (lastDay != null && lastDay > date) {
		endsAt = lastDay + DAY - 60;
	}
	return { startsAt, endsAt, hasTime: true };
}

/** `now` rejects past dates; leave it out when a moderator edits an existing event. */
export function validate(f: Fields, now?: number): Errors {
	const e: Errors = {};
	for (const [k, max] of Object.entries(LIMITS) as [Field, number][]) {
		if (f[k].length > max) e[k] = `Keep this under ${max} characters.`;
	}
	if (f.title.length < 4) e.title = 'Enter the event name.';
	else if (!/[a-z0-9]/i.test(f.title)) e.title = 'Include at least some English letters or numbers in the name.';
	if (!parseLink(f.link)) e.link = 'Enter the full link to the event page, starting with https://.';
	if (!isCity(f.city)) e.city = 'Choose a city.';
	if (!f.venue) e.venue = 'Enter the venue.';
	if (!isCategory(f.category)) e.category = 'Choose a category.';
	if (f.start && parseTime(f.start) == null) e.start = 'Enter a time like 18:30.';
	if (f.end && parseTime(f.end) == null) e.end = 'Enter a time like 21:00.';
	else if (f.end && !f.start) e.start = 'Add a start time too.';
	if (f.endDate && parseDate(f.endDate) == null) e.endDate = 'Enter a valid date.';

	const t = times(f);
	if (!t) e.date = 'Enter the date of the event.';
	else {
		if (f.endDate && !e.endDate && parseDate(f.endDate)! < parseDate(f.date)!) e.endDate = 'The last day is before the first day.';
		else if (t.endsAt != null && t.endsAt < t.startsAt) e.end = 'The event ends before it starts.';
		if (now != null) {
			const over = t.hasTime ? (t.endsAt ?? t.startsAt) : (t.endsAt ?? t.startsAt) + DAY;
			if (over < now) e.date = 'This date has passed.';
			else if (t.startsAt > now + 366 * DAY) e.date = 'Choose a date within the next year.';
		}
	}
	if (!['free', 'paid', 'unknown'].includes(f.priceType)) e.priceType = 'Choose a price option.';
	else if (f.priceType === 'paid' && !(/^\d{1,6}$/.test(f.price) && Number(f.price) > 0)) e.price = 'Enter the lowest ticket price in whole rupees.';
	return e;
}

/** Event columns from fields that passed validate(). */
export async function buildEvent(f: Fields) {
	const t = times(f)!;
	const { source, sourceUrl } = parseLink(f.link)!;
	const areas: readonly string[] = isCity(f.city) ? CITIES[f.city].areas : [];
	const low = f.locality.toLowerCase();
	return {
		id: await eventId(source, sourceUrl),
		source,
		sourceUrl,
		title: f.title,
		description: f.description || null,
		...t,
		city: f.city,
		locality: LOCALITY_CANON[low] ?? areas.find((a) => a.toLowerCase() === low) ?? (f.locality || null),
		venue: f.venue,
		priceMin: f.priceType === 'free' ? 0 : f.priceType === 'paid' ? Number(f.price) : null,
		isFree: f.priceType === 'free',
		category: f.category,
		dedupeKey: dedupeKey(f.title, t.startsAt, f.city),
	};
}

/** Prefill the editor from a stored event. */
export function toFields(e: {
	title: string; sourceUrl: string; startsAt: number; endsAt: number | null; hasTime: boolean; city: string; locality: string | null;
	venue: string | null; category: string; isFree: boolean; priceMin: number | null; description: string | null;
}): Fields {
	const date = isoIST(e.startsAt, false);
	const last = e.endsAt != null ? isoIST(e.endsAt, false) : '';
	const hhmm = (t: number) => isoIST(t, true).slice(11, 16);
	const free = e.isFree || e.priceMin === 0;
	return {
		title: e.title,
		link: e.sourceUrl,
		date,
		endDate: last !== date ? last : '',
		start: e.hasTime ? hhmm(e.startsAt) : '',
		end: e.hasTime && e.endsAt != null ? hhmm(e.endsAt) : '',
		city: e.city,
		locality: e.locality ?? '',
		venue: e.venue ?? '',
		category: e.category,
		priceType: free ? 'free' : e.priceMin != null ? 'paid' : 'unknown',
		price: !free && e.priceMin != null ? String(e.priceMin) : '',
		description: e.description ?? '',
	};
}

/** An organizer's edit. The name, link and city stay as they are, so a claimed listing can't become another event. */
export function organizerEdit(ev: Parameters<typeof toFields>[0], get: (k: string) => unknown, now: number) {
	const old = toFields(ev);
	const values: Fields = { ...readFields(get), title: old.title, link: old.link, city: old.city };
	// They can't fix these, so an odd scraped name must not block the form.
	const { title: _t, link: _l, city: _c, ...errors } = validate(values, now);
	const before = readFields((k) => old[k as Field]);
	const changed = FIELDS.some((k) => !['title', 'link', 'city'].includes(k) && values[k] !== before[k]);
	return { values, errors: errors as Errors, changed };
}
