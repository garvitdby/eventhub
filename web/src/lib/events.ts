import { and, asc, count, eq, gte, isNotNull, lt, lte, ne, or, sql, type SQL } from 'drizzle-orm';
import { db, schema } from '../db';
import type { CitySlug } from './site';
import { CLICK_DAYS, type StatsData } from './stats';
import { DAY, istDayStart, nowSec, whenWindow, type When } from './time';

const e = schema.events;
export type Event = typeof e.$inferSelect;
/** What a poster tile shows. Descriptions are long, so lists leave them out. */
const tile = {
	id: e.id, title: e.title, category: e.category, city: e.city, startsAt: e.startsAt, endsAt: e.endsAt, hasTime: e.hasTime,
	venue: e.venue, locality: e.locality, imageUrl: e.imageUrl, priceMin: e.priceMin, isFree: e.isFree,
};
export type TileEvent = Pick<Event, keyof typeof tile>;
export type Price = 'free' | '500' | '1000';
export const PRICES: Record<Price, string> = { free: 'Free', '500': 'Under ₹500', '1000': 'Under ₹1,000' };
export const PAGE_SIZE = 40;

export type Filters = { when?: When; category?: string; area?: string; price?: Price; page: number };

/** Not over yet. Timed events without an end are assumed to run 3 hours; date-only ones last the day. */
function upcoming(now: number): SQL {
	return or(
		and(eq(e.hasTime, true), gte(sql`coalesce(${e.endsAt}, ${e.startsAt} + 10800)`, now)),
		and(eq(e.hasTime, false), gte(sql`coalesce(${e.endsAt}, ${e.startsAt})`, istDayStart(now))),
	)!;
}

/** Same rule as upcoming(), for one loaded event. */
export const isOver = (ev: Event, now: number) =>
	ev.status === 'archived' || (ev.hasTime ? (ev.endsAt ?? ev.startsAt + 10800) : istDayStart(ev.endsAt ?? ev.startsAt) + DAY) < now;

function where(city: CitySlug, f: Filters, now: number) {
	const c: SQL[] = [eq(e.city, city), eq(e.status, 'active'), upcoming(now)];
	if (f.category) c.push(eq(e.category, f.category));
	if (f.area) c.push(eq(e.locality, f.area));
	if (f.when) {
		const [from, to] = whenWindow(f.when, now);
		c.push(lt(e.startsAt, to));
		// Ongoing multi-day events count for any window they overlap; tonight needs a real start time.
		c.push(f.when === 'tonight' ? and(eq(e.hasTime, true), gte(e.startsAt, from))! : gte(sql`coalesce(${e.endsAt}, ${e.startsAt})`, from));
	}
	if (f.price) {
		const free = or(eq(e.isFree, true), eq(e.priceMin, 0))!;
		c.push(f.price === 'free' ? free : or(free, and(isNotNull(e.priceMin), lte(e.priceMin, Number(f.price))))!);
	}
	return and(...c);
}

/** Started events sort as if they start today. */
const sortKey = (now: number) => sql`max(${e.startsAt}, ${istDayStart(now)})`;

export async function listEvents(city: CitySlug, f: Filters) {
	const now = nowSec();
	const w = where(city, f, now);
	const [rows, [{ total }]] = await Promise.all([
		db().select(tile).from(e).where(w).orderBy(sortKey(now), asc(e.startsAt), asc(e.title)).limit(PAGE_SIZE).offset((f.page - 1) * PAGE_SIZE),
		db().select({ total: count() }).from(e).where(w),
	]);
	return { rows, total, now };
}

/** The next events in a city that have a poster. */
export const posterEvents = (city: CitySlug, f: Omit<Filters, 'page'>, now: number, limit: number) =>
	db()
		.select(tile)
		.from(e)
		.where(and(where(city, { ...f, page: 1 }, now), ne(e.imageUrl, ''))) // also drops null
		.orderBy(sortKey(now), asc(e.startsAt), asc(e.title))
		.limit(limit);

/** Upcoming events in each city. A city without any is missing. */
export async function cityTotals(now: number) {
	const rows = await db().select({ city: e.city, n: count() }).from(e).where(and(eq(e.status, 'active'), upcoming(now))).groupBy(e.city);
	return Object.fromEntries(rows.map((r) => [r.city, r.n])) as Record<string, number>;
}

/** Events with a location, for the map. The total counts the ones without, too. */
export async function mapEvents(city: CitySlug, f: Filters) {
	const now = nowSec();
	const w = where(city, f, now);
	const [rows, [{ total }]] = await Promise.all([
		db()
			.select({ id: e.id, title: e.title, startsAt: e.startsAt, endsAt: e.endsAt, hasTime: e.hasTime, city: e.city, venue: e.venue, locality: e.locality, lat: sql<number>`${e.lat}`, lng: sql<number>`${e.lng}`, priceMin: e.priceMin, isFree: e.isFree })
			.from(e)
			.where(and(w, isNotNull(e.lat), isNotNull(e.lng)))
			.orderBy(sortKey(now), asc(e.startsAt), asc(e.title))
			.limit(500),
		db().select({ total: count() }).from(e).where(w),
	]);
	return { rows, total, now };
}
export type MapEvent = Awaited<ReturnType<typeof mapEvents>>['rows'][number];

export async function categoryCounts(city: CitySlug) {
	const rows = await db()
		.select({ category: e.category, n: count() })
		.from(e)
		.where(and(eq(e.city, city), eq(e.status, 'active'), upcoming(nowSec())))
		.groupBy(e.category);
	return Object.fromEntries(rows.map((r) => [r.category, r.n])) as Record<string, number>;
}

export async function getEvent(id: string) {
	const [row] = await db().select().from(e).where(and(eq(e.id, id), ne(e.status, 'hidden'))).limit(1);
	return row;
}

export async function related(ev: Event, limit = 4) {
	const now = nowSec();
	return db()
		.select(tile)
		.from(e)
		.where(and(eq(e.city, ev.city), eq(e.category, ev.category), eq(e.status, 'active'), ne(e.id, ev.id), upcoming(now)))
		.orderBy(sortKey(now), asc(e.startsAt))
		.limit(limit);
}

/** Everything coming up in a city, soonest first. */
export const upcomingIn = (city: CitySlug, now: number) =>
	db()
		.select(tile)
		.from(e)
		.where(and(eq(e.city, city), eq(e.status, 'active'), upcoming(now)))
		.orderBy(sortKey(now), asc(e.startsAt), asc(e.title))
		.limit(300);

/** Everything on today in a city, with only the fields the Telegram post needs: a cron run gets 10 ms of CPU. */
export const onToday = (city: CitySlug, now: number) =>
	db()
		.select({ id: e.id, title: e.title, startsAt: e.startsAt, hasTime: e.hasTime, city: e.city, venue: e.venue, locality: e.locality, priceMin: e.priceMin, isFree: e.isFree })
		.from(e)
		.where(and(eq(e.city, city), eq(e.status, 'active'), upcoming(now), lt(e.startsAt, istDayStart(now) + DAY)));

export async function sitemapEvents() {
	return db()
		.select({ id: e.id, title: e.title, updatedAt: e.updatedAt })
		.from(e)
		.where(and(eq(e.status, 'active'), upcoming(nowSec())))
		.orderBy(asc(e.startsAt))
		.limit(5000);
}

/** Rows for /stats. Hidden events are left out, along with their clicks. */
export async function statsData(): Promise<StatsData> {
	const now = nowSec();
	const c = schema.clicks;
	const [events, clicks] = await Promise.all([
		db()
			.select({ city: e.city, source: e.source, category: e.category, n: count(), seen: sql<number | null>`max(case when ${e.locked} = 0 then ${e.updatedAt} end)` })
			.from(e)
			.where(and(eq(e.status, 'active'), upcoming(now)))
			.groupBy(e.city, e.source, e.category),
		db()
			.select({ id: e.id, title: e.title, city: e.city, source: e.source, n: count(), open: sql<number>`${e.status} = 'active' and ${upcoming(now)}` })
			.from(c)
			.innerJoin(e, eq(e.id, c.eventId))
			.where(and(gte(c.createdAt, now - CLICK_DAYS * DAY), ne(e.status, 'hidden')))
			.groupBy(e.id),
	]);
	return { events, clicks: clicks.map((r) => ({ ...r, open: !!r.open })), at: now };
}
