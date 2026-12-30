import { and, asc, count, desc, eq, gte, inArray, isNotNull, lt, ne, notExists, or, sql } from 'drizzle-orm';
import { db, schema } from '../db';
import type { Event } from './events';
import { peopleQueue } from './safety';
import { buildEvent, validate, type Fields } from './submission';
import { DAY, istDayStart, nowSec } from './time';

const { events, submissions, reports, claims } = schema;
const QUEUE = 50;

export const REPORT_REASONS: Record<string, string> = {
	date: 'Wrong date or time',
	venue: 'Wrong venue',
	price: 'Wrong price',
	cancelled: 'Cancelled',
	duplicate: 'Listed twice',
	other: 'Something else',
};
export const CLAIM_REQUESTS: Record<string, string> = {
	verify: 'Mark it as claimed by the organizer',
	correct: 'Correct the details',
	remove: 'Remove it from EventHub',
};

export async function anyEvent(id: string): Promise<Event | undefined> {
	const [row] = await db().select().from(events).where(eq(events.id, id)).limit(1);
	return row;
}

/** An event that would collide with this one: same id, or same title, day and city. */
async function clash(id: string, dedupeKey: string, except?: string) {
	const same = or(eq(events.id, id), eq(events.dedupeKey, dedupeKey))!;
	const [row] = await db().select().from(events).where(except ? and(same, ne(events.id, except)) : same).limit(1);
	return row as Event | undefined;
}

export async function queue() {
	const d = db();
	const [subs, reps, cls, [s], [r], [c], people] = await Promise.all([
		d.select().from(submissions).where(eq(submissions.status, 'pending')).orderBy(asc(submissions.createdAt)).limit(QUEUE),
		d.select().from(reports).where(eq(reports.status, 'pending')).orderBy(asc(reports.createdAt)).limit(QUEUE),
		d.select().from(claims).where(eq(claims.status, 'pending')).orderBy(asc(claims.createdAt)).limit(QUEUE),
		d.select({ n: count() }).from(submissions).where(eq(submissions.status, 'pending')),
		d.select({ n: count() }).from(reports).where(eq(reports.status, 'pending')),
		d.select({ n: count() }).from(claims).where(eq(claims.status, 'pending')),
		peopleQueue(QUEUE),
	]);
	const ids = [...new Set([...reps, ...cls].map((x) => x.eventId))];
	// D1 allows 100 bound parameters; two full queues can reach exactly that.
	const evs = ids.length ? await d.select().from(events).where(inArray(events.id, ids)) : [];
	const byId = new Map<string, Event>(evs.map((e) => [e.id, e]));
	return {
		people,
		totals: { submissions: s.n, reports: r.n, claims: c.n },
		submissions: await Promise.all(
			subs.map(async (row) => {
				const fields = JSON.parse(row.payload) as Fields;
				const draft = await buildEvent(fields);
				const day = istDayStart(draft.startsAt);
				const sameDay = await d
					.select()
					.from(events)
					.where(and(eq(events.city, draft.city), gte(events.startsAt, day), lt(events.startsAt, day + DAY)))
					.orderBy(asc(events.title))
					.limit(60);
				return { ...row, draft, sameDay };
			}),
		),
		reports: reps.map((x) => ({ ...x, event: byId.get(x.eventId) })),
		claims: cls.map((x) => ({ ...x, event: byId.get(x.eventId) })),
	};
}

type Result = { ok: string; goto?: string } | { error: string; existing?: Event };

export async function decideSubmission(id: number, approve: boolean): Promise<Result> {
	const d = db();
	const pending = and(eq(submissions.id, id), eq(submissions.status, 'pending'));
	const [row] = await d.select().from(submissions).where(pending).limit(1);
	if (!row) return { error: 'That submission was already handled.' };
	const now = nowSec();
	if (!approve) {
		await d.update(submissions).set({ status: 'rejected', decidedAt: now }).where(pending);
		return { ok: 'Submission rejected.' };
	}
	const fields = JSON.parse(row.payload) as Fields;
	if (Object.keys(validate(fields, now)).length) return { error: 'This event has passed or is no longer valid. Reject it instead.' };
	const ev = await buildEvent(fields);
	const existing = await clash(ev.id, ev.dedupeKey);
	if (existing) return { error: 'Not approved: this event is already listed.', existing };
	// One transaction: a double click fails on the primary key instead of approving twice.
	await d.batch([
		d.insert(events).values({ ...ev, status: 'active', locked: true, updatedAt: now }),
		d.update(submissions).set({ status: 'approved', decidedAt: now, eventId: ev.id }).where(pending),
	]);
	return { ok: `Approved: ${ev.title}` };
}

export async function decideReport(id: number, approve: boolean): Promise<Result> {
	await db()
		.update(reports)
		.set({ status: approve ? 'approved' : 'rejected', decidedAt: nowSec() })
		.where(and(eq(reports.id, id), eq(reports.status, 'pending')));
	return { ok: approve ? 'Report marked as fixed.' : 'Report dismissed.' };
}

export async function decideClaim(id: number, approve: boolean): Promise<Result> {
	const d = db();
	const pending = and(eq(claims.id, id), eq(claims.status, 'pending'));
	const [row] = await d.select().from(claims).where(pending).limit(1);
	if (!row) return { error: 'That claim was already handled.' };
	const now = nowSec();
	// Contact details are kept only while the organizer still has a claimed listing.
	const erase = { name: null, email: null, note: null };
	if (!approve) {
		await d.update(claims).set({ status: 'rejected', decidedAt: now, ...erase }).where(pending);
		return { ok: 'Claim rejected and contact details erased.' };
	}
	const remove = row.request === 'remove';
	await d.batch([
		d.update(events).set(remove ? { status: 'hidden', updatedAt: now } : { claimedAt: now, updatedAt: now }).where(eq(events.id, row.eventId)),
		d.update(claims).set({ status: 'approved', decidedAt: now, ...(remove && erase) }).where(pending),
	]);
	if (remove) return { ok: 'Claim approved. The event is hidden and contact details are erased.' };
	return { ok: 'Claim approved.', goto: row.request === 'correct' ? `/admin/event/${row.eventId}` : undefined };
}

/** Delete a claim at the organizer's request. The code is public once posted, so the email must match too. */
export async function eraseClaim(email: string, code: string): Promise<boolean> {
	const d = db();
	const [row] = await d
		.select({ id: claims.id, eventId: claims.eventId })
		.from(claims)
		.where(and(eq(claims.code, code), claimEmail(email)))
		.limit(1);
	if (!row) return false;
	const stillClaimed = d
		.select({ id: claims.id })
		.from(claims)
		.where(and(eq(claims.eventId, row.eventId), eq(claims.status, 'approved'), isNotNull(claims.email)));
	await d.batch([
		d.delete(claims).where(eq(claims.id, row.id)),
		d.update(events).set({ claimedAt: null }).where(and(eq(events.id, row.eventId), notExists(stillClaimed))),
	]);
	return true;
}

const claimEmail = (email: string) => eq(sql`lower(${claims.email})`, email.toLowerCase());

/** Claims made with this email, newest first. Only pass an email Google has verified. */
export const claimsBy = (email: string) =>
	db()
		.select({ claim: claims, event: events })
		.from(claims)
		.leftJoin(events, eq(events.id, claims.eventId))
		.where(claimEmail(email))
		.orderBy(desc(claims.createdAt));

/** A listed event this person may edit: they hold an approved claim on it. Only pass an email Google has verified. */
export async function organizedEvent(id: string, email: string): Promise<Event | undefined> {
	const [row] = await db()
		.select({ event: events })
		.from(events)
		.innerJoin(claims, eq(claims.eventId, events.id))
		.where(and(eq(events.id, id), eq(events.status, 'active'), eq(claims.status, 'approved'), claimEmail(email)))
		.limit(1);
	return row?.event;
}

/** Statements that erase every claim made with this email. An event stays claimed if someone else also holds it. */
export function eraseClaimsBy(email: string) {
	const d = db();
	const theirs = d.select({ id: claims.eventId }).from(claims).where(claimEmail(email));
	const otherHolder = d
		.select({ id: claims.id })
		.from(claims)
		.where(and(eq(claims.eventId, events.id), eq(claims.status, 'approved'), ne(sql`lower(${claims.email})`, email.toLowerCase())));
	return [
		d.update(events).set({ claimedAt: null }).where(and(inArray(events.id, theirs), notExists(otherHolder))),
		d.delete(claims).where(claimEmail(email)),
	] as const;
}

export async function setHidden(ev: Event, hidden: boolean) {
	// Unhiding an event that is over is harmless: listings filter by time and the scraper archives it.
	await db().update(events).set({ status: hidden ? 'hidden' : 'active', updatedAt: nowSec() }).where(eq(events.id, ev.id));
}

/** Save a moderator's edit and lock the event against re-scrapes. The id never changes. */
export async function saveEdit(ev: Event, fields: Fields): Promise<Result> {
	// Scraped events keep their link, because it is what ties them to the next scrape.
	const { id: _id, source, sourceUrl, ...next } = await buildEvent(fields);
	const link = ev.source === 'community' ? { source, sourceUrl } : {};
	const existing = await clash(ev.id, next.dedupeKey, ev.id);
	if (existing) return { error: 'Not saved: another event has the same name, day and city.', existing };
	const moved = next.venue !== ev.venue;
	await db()
		.update(events)
		.set({ ...next, ...link, ...(moved && { lat: null, lng: null }), locked: true, updatedAt: nowSec() })
		.where(eq(events.id, ev.id));
	return { ok: 'Saved. Scrapers will no longer change this event.' };
}
