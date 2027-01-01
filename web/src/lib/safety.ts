import { and, asc, count, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { db, schema } from '../db';
import { dropEmptyPods } from './groups';
import type { User } from './session';
import { nowSec } from './time';

const { blocks, chats, events, messages, podMembers, suspensions, userReports, waves } = schema;

export const PERSON_REASONS: Record<string, string> = {
	harassment: 'Harassment or threats',
	name: 'Offensive name',
	fake: 'Pretending to be someone else',
	underage: 'May be under 18',
	spam: 'Spam or selling',
	other: 'Something else',
};

export const sha256Hex = async (s: string) =>
	[...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');

/** Stays the same if someone deletes their account and signs up again. Never send it to a browser. */
export const personKey = (user: User) => sha256Hex(`person:${user.googleSub}`);

export async function suspension(key: string) {
	const [row] = await db().select().from(suspensions).where(eq(suspensions.personKey, key)).limit(1);
	return row;
}

export interface Target {
	personKey: string;
	name: string;
}

/** Blocking hides their chat from both people and takes back any wave between them. */
export const block = (userId: string, t: Target) => {
	const d = db();
	const me = d.select({ id: podMembers.id }).from(podMembers).where(eq(podMembers.userId, userId));
	const them = d.select({ id: podMembers.id }).from(podMembers).where(eq(podMembers.personKey, t.personKey));
	return d.batch([
		d.insert(blocks).values({ blockerId: userId, blockedKey: t.personKey, name: t.name, createdAt: nowSec() }).onConflictDoNothing(),
		d.delete(waves).where(or(and(inArray(waves.fromMember, me), inArray(waves.toMember, them)), and(inArray(waves.fromMember, them), inArray(waves.toMember, me)))),
	]);
};

export const unblock = (userId: string, id: number) => db().delete(blocks).where(and(eq(blocks.id, id), eq(blocks.blockerId, userId)));

export const blocksBy = (userId: string) =>
	db().select({ id: blocks.id, name: blocks.name, createdAt: blocks.createdAt }).from(blocks).where(eq(blocks.blockerId, userId)).orderBy(desc(blocks.createdAt));

/** Keys of everyone this person blocked, or who blocked them. */
export async function blockedEitherWay(userId: string, key: string): Promise<Set<string>> {
	const rows = await db()
		.select({ blockerId: blocks.blockerId, blockedKey: blocks.blockedKey, googleSub: schema.users.googleSub })
		.from(blocks)
		.innerJoin(schema.users, eq(schema.users.id, blocks.blockerId))
		.where(or(eq(blocks.blockerId, userId), eq(blocks.blockedKey, key)));
	return new Set(await Promise.all(rows.map((r) => (r.blockerId === userId ? r.blockedKey : sha256Hex(`person:${r.googleSub}`)))));
}

/** One open report per person and event from each reporter. Reporting more messages adds them to it. Returns whether it is a new report. */
export async function report(userId: string, t: Target, eventId: string, reason: string, note: string, quote?: string) {
	const now = nowSec();
	const [row] = await db()
		.insert(userReports)
		.values({ reporterId: userId, reportedKey: t.personKey, name: t.name, eventId, reason, note: note || null, quote, createdAt: now })
		.onConflictDoUpdate({
			target: [userReports.reporterId, userReports.reportedKey, userReports.eventId],
			set: {
				note: sql`coalesce(${userReports.note}, excluded.note)`,
				quote: sql`case when excluded.quote is null or instr(coalesce(${userReports.quote}, ''), excluded.quote) then ${userReports.quote}
					else substr(coalesce(${userReports.quote} || char(10), '') || excluded.quote, 1, 5000) end`,
			},
		})
		.returning({ createdAt: userReports.createdAt });
	return row.createdAt === now; // an existing report keeps its older time
}

export const reportsBy = (userId: string) =>
	db()
		.select({ eventId: userReports.eventId, name: userReports.name, reason: userReports.reason, note: userReports.note, status: userReports.status, createdAt: userReports.createdAt })
		.from(userReports)
		.where(eq(userReports.reporterId, userId));

export async function peopleQueue(limit: number) {
	const d = db();
	const pending = eq(userReports.status, 'pending');
	const [reports, [{ n }], suspended] = await Promise.all([
		d.select({ report: userReports, event: events }).from(userReports).leftJoin(events, eq(events.id, userReports.eventId)).where(pending).orderBy(asc(userReports.createdAt)).limit(limit),
		d.select({ n: count() }).from(userReports).where(pending),
		d.select({ id: suspensions.id, name: suspensions.name, reason: suspensions.reason, createdAt: suspensions.createdAt }).from(suspensions).orderBy(desc(suspensions.createdAt)).limit(200),
	]);
	return { reports, total: n, suspended };
}

/** Suspend the person, or dismiss the report. Suspending also settles every other open report about them. */
export async function decidePerson(id: number, suspend: boolean) {
	const d = db();
	const [row] = await d.select().from(userReports).where(and(eq(userReports.id, id), eq(userReports.status, 'pending'))).limit(1);
	if (!row?.reportedKey) return { error: 'That report was already handled.' };
	const now = nowSec();
	const settled = { decidedAt: now, reportedKey: null, name: null, note: null, quote: null };
	if (!suspend) {
		await d.update(userReports).set({ status: 'rejected', ...settled }).where(eq(userReports.id, id));
		return { ok: 'Report dismissed.' };
	}
	await d.batch([
		d.insert(suspensions).values({ personKey: row.reportedKey, name: row.name ?? 'Unknown', reason: row.reason, createdAt: now }).onConflictDoNothing(),
		d.delete(podMembers).where(eq(podMembers.personKey, row.reportedKey)),
		d.delete(messages).where(eq(messages.personKey, row.reportedKey)),
		d.delete(chats).where(or(eq(chats.aKey, row.reportedKey), eq(chats.bKey, row.reportedKey))),
		dropEmptyPods(),
		d.update(userReports).set({ status: 'approved', ...settled }).where(and(eq(userReports.reportedKey, row.reportedKey), eq(userReports.status, 'pending'))),
	]);
	return { ok: `Suspended: ${row.name}. They were removed from all groups, and their messages and 1:1 chats were deleted.` };
}

export async function liftSuspension(id: number) {
	await db().delete(suspensions).where(eq(suspensions.id, id));
	return { ok: 'Suspension lifted.' };
}
