import { env, waitUntil } from 'cloudflare:workers';
import { and, asc, desc, eq, gt, isNull, lt, or } from 'drizzle-orm';
import { db, schema } from '../db';
import { personKey } from './safety';
import type { User } from './session';
import { DAY, nowSec } from './time';

const { blocks, chatMessages, chats, events, podMembers, waves } = schema;
const SHOWN = 200;
const REPORTABLE = 7 * DAY; // how long someone can still read and report a chat the other person closed

/** Wave at someone in the same circle. If they already waved, this opens the chat and uses up both waves. The caller checks blocks. Returns whether it opened one. */
export async function wave(me: string, them: string) {
	// One transaction, so two people waving at once still get exactly one chat. Drizzle can't batch raw statements with parameters.
	const run = (query: string, ...more: (string | number)[]) => env.DB.prepare(query).bind(me, them, ...more);
	const now = nowSec();
	const [, opened] = await env.DB.batch([
		run(
			`insert into waves (from_member, to_member, created_at)
			select m.id, t.id, ?3 from pod_members m join pod_members t on t.pod_id = m.pod_id
			where m.id = ?1 and t.id = ?2 and m.id <> t.id
			on conflict do nothing`,
			now,
		),
		run(
			`insert into chats (id, event_id, a_id, b_id, a_key, b_key, a_name, b_name, created_at, last_at)
			select ?4, a.event_id, a.user_id, b.user_id, a.person_key, b.person_key, a.name, b.name, ?3, ?3
			from pod_members a join pod_members b on b.pod_id = a.pod_id and a.user_id < b.user_id
			where a.id in (?1, ?2) and b.id in (?1, ?2)
				and exists (select 1 from waves where from_member = a.id and to_member = b.id)
				and exists (select 1 from waves where from_member = b.id and to_member = a.id)
			on conflict do nothing`,
			now,
			crypto.randomUUID(),
		),
		run(
			`delete from waves where from_member in (?1, ?2) and to_member in (?1, ?2)
			and exists (select 1 from chats c join pod_members a on a.user_id = c.a_id join pod_members b on b.user_id = c.b_id
				where a.id in (?1, ?2) and b.id in (?1, ?2) and c.ended_at is null)`,
		),
	]);
	return opened.meta.changes > 0;
}

export const unwave = (me: string, them: string) => db().delete(waves).where(and(eq(waves.fromMember, me), eq(waves.toMember, them)));

/** Members this one has waved at. Never show anyone the waves sent to them. */
export async function wavesFrom(memberId: string) {
	const rows = await db().select({ to: waves.toMember }).from(waves).where(eq(waves.fromMember, memberId));
	return new Set(rows.map((r) => r.to));
}

const mine = (userId: string) => or(eq(chats.aId, userId), eq(chats.bId, userId));

/** A chat as one of its two people sees it. */
function side(c: typeof chats.$inferSelect, userId: string) {
	const a = { side: 'a' as const, userId: c.aId, personKey: c.aKey, name: c.aName, seenAt: c.aSeenAt };
	const b = { side: 'b' as const, userId: c.bId, personKey: c.bKey, name: c.bName, seenAt: c.bSeenAt };
	return { id: c.id, eventId: c.eventId, createdAt: c.createdAt, lastAt: c.lastAt, ...(c.aId === userId ? { me: a, them: b } : { me: b, them: a }) };
}
/** reportUntil is set once the other person ended the chat or blocked this one: it can be read and reported until then, not written in. Never say which of the two it was. */
export type Chat = ReturnType<typeof side> & { reportUntil?: number };

/** The user's chats, latest first. Leaves out those they ended themselves or with someone they blocked, and those the other person closed over a week ago. */
export async function chatsOf(user: User, id?: string): Promise<Chat[]> {
	const d = db();
	const key = await personKey(user);
	const [rows, blocked] = await Promise.all([
		d.select().from(chats).where(and(mine(user.id), id === undefined ? undefined : eq(chats.id, id))).orderBy(desc(chats.lastAt)),
		d.select().from(blocks).where(or(eq(blocks.blockerId, user.id), eq(blocks.blockedKey, key))),
	]);
	const now = nowSec();
	return rows.flatMap((row) => {
		const chat = side(row, user.id);
		if (row.endedBy === chat.me.side || blocked.some((b) => b.blockerId === user.id && b.blockedKey === chat.them.personKey)) return [];
		const closed = [row.endedAt, blocked.find((b) => b.blockerId === chat.them.userId)?.createdAt].filter((t) => t != null);
		if (!closed.length) return [chat];
		const reportUntil = Math.min(...closed) + REPORTABLE;
		return reportUntil > now ? [{ ...chat, reportUntil }] : [];
	});
}

export const chatFor = async (user: User, id: string): Promise<Chat | undefined> => (await chatsOf(user, id))[0];

/** Remember that the user has this chat open. Written at most once a minute, though the page checks every 10 seconds. */
export const seenChat = ({ id, me }: Chat) => {
	const now = nowSec();
	const [at, set] = me.side === 'a' ? [chats.aSeenAt, { aSeenAt: now }] : [chats.bSeenAt, { bSeenAt: now }];
	waitUntil(db().update(chats).set(set).where(and(eq(chats.id, id), or(isNull(at), lt(at, now - 60)))));
};

/** Latest messages after an id, oldest first. */
export async function linesIn(chat: Chat, after = 0) {
	const rows = await db().select().from(chatMessages).where(and(eq(chatMessages.chatId, chat.id), gt(chatMessages.id, after))).orderBy(desc(chatMessages.id)).limit(SHOWN);
	return rows.reverse().map((m) => ({ ...m, ...(m.userId === chat.me.userId ? chat.me : chat.them) }));
}

/** What the other person wrote in one message. */
export async function theirLine(chat: Chat, id: number) {
	const [row] = await db()
		.select({ text: chatMessages.text })
		.from(chatMessages)
		.where(and(eq(chatMessages.chatId, chat.id), eq(chatMessages.userId, chat.them.userId), eq(chatMessages.id, id)))
		.limit(1);
	return row?.text;
}

export async function sendLine(chat: Chat, text: string) {
	const d = db();
	const now = nowSec();
	await d.batch([
		d.insert(chatMessages).values({ chatId: chat.id, userId: chat.me.userId, text, createdAt: now }),
		d.update(chats).set({ lastAt: now }).where(eq(chats.id, chat.id)),
	]);
}

/** Ends the chat for both people. The other one can still report it for a week. */
export const endChat = ({ id, me }: Chat) => db().update(chats).set({ endedAt: nowSec(), endedBy: me.side }).where(and(eq(chats.id, id), isNull(chats.endedAt)));

/** Chats, the user's own messages and their unanswered waves, for the data download. */
export async function directData(userId: string) {
	const d = db();
	const [rows, lines, sent] = await Promise.all([
		d.select({ chat: chats, title: events.title }).from(chats).leftJoin(events, eq(events.id, chats.eventId)).where(mine(userId)),
		d.select({ chatId: chatMessages.chatId, text: chatMessages.text, createdAt: chatMessages.createdAt }).from(chatMessages).where(eq(chatMessages.userId, userId)).orderBy(asc(chatMessages.id)),
		d.select({ eventId: podMembers.eventId, createdAt: waves.createdAt }).from(waves).innerJoin(podMembers, eq(podMembers.id, waves.fromMember)).where(eq(podMembers.userId, userId)),
	]);
	return {
		chats: rows.map(({ chat, title }) => {
			const c = side(chat, userId);
			return { eventId: c.eventId, title, yourName: c.me.name, with: c.them.name, createdAt: c.createdAt, lastOpenedAt: c.me.seenAt, endedAt: chat.endedBy === c.me.side ? chat.endedAt : undefined, messages: lines.filter((l) => l.chatId === c.id).map(({ text, createdAt }) => ({ text, createdAt })) };
		}),
		waves: sent,
	};
}
