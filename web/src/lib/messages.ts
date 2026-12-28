import { and, asc, desc, eq, gt } from 'drizzle-orm';
import { db, schema } from '../db';
import { personKey } from './safety';
import type { User } from './session';
import { nowSec } from './time';

const { events, messages, pods } = schema;
const SHOWN = 200;

/** Latest messages after an id, oldest first, without anyone in `avoid`. */
export async function messagesIn(podId: string, avoid: Set<string>, after = 0) {
	const rows = await db().select().from(messages).where(and(eq(messages.podId, podId), gt(messages.id, after))).orderBy(desc(messages.id)).limit(SHOWN);
	return rows.filter((m) => !avoid.has(m.personKey)).reverse();
}
export type Message = Awaited<ReturnType<typeof messagesIn>>[number];

export async function hasMessages(podId: string) {
	const [row] = await db().select({ id: messages.id }).from(messages).where(eq(messages.podId, podId)).limit(1);
	return !!row;
}

export async function messageIn(podId: string, id: number): Promise<Message | undefined> {
	const [row] = await db().select().from(messages).where(and(eq(messages.podId, podId), eq(messages.id, id))).limit(1);
	return row;
}

export const send = async (user: User, podId: string, name: string, text: string) =>
	db().insert(messages).values({ podId, userId: user.id, personKey: await personKey(user), name, text, createdAt: nowSec() });

/** Everything the user wrote, for the data download. */
export const messagesBy = (userId: string) =>
	db()
		.select({ eventId: pods.eventId, title: events.title, text: messages.text, createdAt: messages.createdAt })
		.from(messages)
		.innerJoin(pods, eq(pods.id, messages.podId))
		.leftJoin(events, eq(events.id, pods.eventId))
		.where(eq(messages.userId, userId))
		.orderBy(asc(messages.id));
