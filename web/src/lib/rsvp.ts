import { and, count, desc, eq, ne } from 'drizzle-orm';
import { db, schema } from '../db';
import { nowSec } from './time';

const { rsvps, events } = schema;
export const RSVPS = { going: 'Going', interested: 'Interested', saved: 'Saved' } as const;
export type Rsvp = keyof typeof RSVPS;
export const isRsvp = (s: unknown): s is Rsvp => typeof s === 'string' && Object.hasOwn(RSVPS, s);

const mine = (userId: string, eventId: string) => and(eq(rsvps.userId, userId), eq(rsvps.eventId, eventId));
/** Smaller counts could point to one person. */
const MIN_SHOWN = 3;

export async function getRsvp(userId: string, eventId: string): Promise<Rsvp | undefined> {
	const [row] = await db().select({ status: rsvps.status }).from(rsvps).where(mine(userId, eventId)).limit(1);
	return row?.status;
}

export async function setRsvp(userId: string, eventId: string, status: Rsvp) {
	const now = nowSec();
	await db()
		.insert(rsvps)
		.values({ userId, eventId, status, createdAt: now, updatedAt: now })
		.onConflictDoUpdate({ target: [rsvps.userId, rsvps.eventId], set: { status, updatedAt: now } });
}

export const removeRsvp = (userId: string, eventId: string) => db().delete(rsvps).where(mine(userId, eventId));

/** Like "5 going, 3 interested". Saves are private and never counted. */
export async function rsvpSummary(eventId: string) {
	const rows = await db().select({ status: rsvps.status, n: count() }).from(rsvps).where(and(eq(rsvps.eventId, eventId), ne(rsvps.status, 'saved'))).groupBy(rsvps.status);
	return (['going', 'interested'] as const)
		.map((s) => [rows.find((r) => r.status === s)?.n ?? 0, s] as const)
		.filter(([n]) => n >= MIN_SHOWN)
		.map(([n, s]) => `${n} ${s}`)
		.join(', ');
}

/** The user's events, latest first. Events a moderator hid are left out. */
export const myEvents = (userId: string) =>
	db()
		.select({ status: rsvps.status, event: events })
		.from(rsvps)
		.innerJoin(events, eq(events.id, rsvps.eventId))
		.where(and(eq(rsvps.userId, userId), ne(events.status, 'hidden')))
		.orderBy(desc(events.startsAt))
		.limit(200);

/** Every RSVP, for the data download. */
export const allRsvps = (userId: string) =>
	db()
		.select({ eventId: rsvps.eventId, title: events.title, status: rsvps.status, createdAt: rsvps.createdAt, updatedAt: rsvps.updatedAt })
		.from(rsvps)
		.leftJoin(events, eq(events.id, rsvps.eventId))
		.where(eq(rsvps.userId, userId));
