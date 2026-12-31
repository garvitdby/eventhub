interface City {
	name: string;
	region: string;
	areas: readonly string[];
	/** Public Telegram channel without the @. None = no daily post and no link. */
	telegram?: string;
}

const cities = {
	'delhi-ncr': { name: 'Delhi NCR', region: 'Delhi', areas: ['Delhi', 'Gurugram', 'Noida'], telegram: 'delhincr_events_daily' },
	bengaluru: { name: 'Bengaluru', region: 'Karnataka', areas: [], telegram: 'bengaluru_events_daily' },
	mumbai: { name: 'Mumbai', region: 'Maharashtra', areas: [], telegram: 'mumbai_events_daily' },
	hyderabad: { name: 'Hyderabad', region: 'Telangana', areas: [], telegram: 'hyderabad_events_daily' },
} satisfies Record<string, City>;

export type CitySlug = keyof typeof cities;
export const CITIES: Record<CitySlug, City> = cities;
export const CITY_SLUGS = Object.keys(CITIES) as CitySlug[];
/** City names for a sentence: "A, B and C", or "A, B or C". */
export const cityList = (word: 'and' | 'or' = 'and') => {
	const names = CITY_SLUGS.map((c) => CITIES[c].name);
	return `${names.slice(0, -1).join(', ')} ${word} ${names.at(-1)}`;
};
export const isCity = (s: string | undefined): s is CitySlug => !!s && Object.hasOwn(CITIES, s);

// Order here is display order. Keys match the scraper's categorize.py.
export const CATEGORIES: Record<string, string> = {
	tech: 'Tech',
	business: 'Business and careers',
	social: 'Social',
	music: 'Music',
	nightlife: 'Nightlife',
	comedy: 'Comedy',
	theatre: 'Theatre and poetry',
	film: 'Film',
	art: 'Art and design',
	workshop: 'Workshops',
	food: 'Food and drink',
	sports: 'Sports',
	fitness: 'Fitness and outdoors',
	spiritual: 'Spiritual',
	kids: 'Kids and family',
	other: 'Other',
};
export const isCategory = (s: string | undefined): s is string => !!s && Object.hasOwn(CATEGORIES, s);

export const SOURCES: Record<string, string> = {
	luma: 'Luma',
	meetup: 'Meetup',
	allevents: 'AllEvents',
	eventbrite: 'Eventbrite',
};

/** Platform name, or the link's hostname for community submissions. */
export const sourceName = (e: { source: string; sourceUrl: string }) => {
	if (SOURCES[e.source]) return SOURCES[e.source];
	try {
		return new URL(e.sourceUrl).hostname.replace(/^www\./, '');
	} catch {
		return e.source;
	}
};

export const slugify = (s: string) =>
	s
		.toLowerCase()
		.normalize('NFKD')
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 60)
		.replace(/-+$/, '');

export const eventPath = (e: { id: string; title: string }) => {
	const slug = slugify(e.title);
	return slug ? `/e/${e.id}-${slug}` : `/e/${e.id}`;
};

/** Venue and area, or the city when the source gave neither. */
export const placeName = (e: { venue: string | null; locality: string | null; city: string }) =>
	[e.venue, e.locality].filter((x, i, a) => x && a.indexOf(x) === i).join(', ') || (isCity(e.city) ? CITIES[e.city].name : e.city);

/** 125000 as 1,25,000. Not toLocaleString, for the reason in time.ts. */
export const groupIN = (n: number) => String(n).replace(/(\d)(?=(\d\d)+\d$)/g, '$1,');

/** null price means the source did not say: never show it as paid. */
export const priceLabel = (e: { isFree: boolean; priceMin: number | null }) => {
	if (e.isFree || e.priceMin === 0) return 'Free';
	if (e.priceMin != null) return `From ₹${groupIN(e.priceMin)}`;
	return null;
};
