import { env, waitUntil } from 'cloudflare:workers';
import { and, asc, desc, eq, exists, gt, inArray, isNull, lt, lte, ne, notInArray, or, sql } from 'drizzle-orm';
import { db, schema } from '../db';
import { CHAT_MIN, OPENS_BEFORE } from './chat';
import { blockedEitherWay, personKey } from './safety';
import type { User } from './session';
import { DAY, nowSec } from './time';
import type { Chat } from './waves';
import { authorization, isPushService, publicKey } from './webpush';

const { chats, events, podMembers, pushSubscriptions: subs, sessions } = schema;
const MAX_DEVICES = 3;
const LOOKING = 90; // seconds since the circle was last open on their screen
const RUN_DEVICES = 15; // for each timer run, to stay within the free plan's 10 ms of CPU

// Tests run a stand-in push service on localhost.
const DEV = import.meta.env.DEV;
const allowed = (endpoint: string) => isPushService(endpoint) || (DEV && /^http:\/\/localhost:9799\//.test(endpoint));

/** For the browser. Undefined = notifications are not set up, so the buttons stay hidden. */
export const pushKey = () => (env.VAPID_KEY ? publicKey(env.VAPID_KEY) : undefined);

/** Whether this sign-in, so this device, gets notifications. */
export async function pushOn(tokenHash: string | undefined) {
	if (!tokenHash) return false;
	const [row] = await db().select({ endpoint: subs.endpoint }).from(subs).where(eq(subs.tokenHash, tokenHash)).limit(1);
	return !!row;
}

/** Turn notifications on for one device. They end with the sign-in. */
export async function addDevice(userId: string, tokenHash: string, endpoint: string) {
	if (!allowed(endpoint)) return false;
	const d = db();
	const row = { endpoint, userId, tokenHash, createdAt: nowSec() };
	const newest = d.select({ endpoint: subs.endpoint }).from(subs).where(eq(subs.userId, userId)).orderBy(desc(subs.createdAt)).limit(MAX_DEVICES);
	await d.batch([
		d.delete(subs).where(and(eq(subs.tokenHash, tokenHash), ne(subs.endpoint, endpoint))),
		d.insert(subs).values(row).onConflictDoUpdate({ target: subs.endpoint, set: row }),
		d.delete(subs).where(and(eq(subs.userId, userId), notInArray(subs.endpoint, newest))),
	]);
	return true;
}

export const removeDevice = (tokenHash: string) => db().delete(subs).where(eq(subs.tokenHash, tokenHash));

/** For the data download. The rest of the address would let someone send to the device. */
export async function devicesOf(userId: string) {
	const rows = await db().select({ endpoint: subs.endpoint, createdAt: subs.createdAt }).from(subs).where(eq(subs.userId, userId));
	return rows.map((r) => ({ service: new URL(r.endpoint).hostname, createdAt: r.createdAt }));
}

/** Remember that a member has their circle open. Written at most once a minute, though the chat checks every 10 seconds. */
export const seen = (memberId: string) => {
	const now = nowSec();
	waitUntil(
		db()
			.update(podMembers)
			.set({ seenAt: now })
			.where(and(eq(podMembers.id, memberId), or(isNull(podMembers.seenAt), lt(podMembers.seenAt, now - 60)))),
	);
};

const TITLES = { join: 'Someone joined your circle', chat: "Your circle's chat is open", message: 'New message in your circle' } as const;
const KINDS = {
	join: { at: podMembers.joinAlertAt, set: (now: number) => ({ joinAlertAt: now }) },
	message: { at: podMembers.messageAlertAt, set: (now: number) => ({ messageAlertAt: now }) },
} as const;

/** What a device shows after a push: the newest alert, and any from the same two minutes. Never add names or message text: this can show on a locked screen. */
export async function latestAlerts(userId: string) {
	const d = db();
	const [circles, direct] = await Promise.all([
		d
			.select({ id: events.id, body: events.title, join: podMembers.joinAlertAt, chat: podMembers.chatAlertAt, message: podMembers.messageAlertAt })
			.from(podMembers)
			.innerJoin(events, eq(events.id, podMembers.eventId))
			.where(and(eq(podMembers.userId, userId), ne(events.status, 'hidden'))),
		d
			.select({ chat: chats, body: events.title })
			.from(chats)
			.leftJoin(events, and(eq(events.id, chats.eventId), ne(events.status, 'hidden')))
			.where(and(or(eq(chats.aId, userId), eq(chats.bId, userId)), isNull(chats.endedAt))),
	]);
	const all = [
		...circles.flatMap((r) => (['join', 'chat', 'message'] as const).map((kind) => ({ at: r[kind] ?? 0, title: TITLES[kind], body: r.body, path: `/group/${r.id}`, tag: `${kind}-${r.id}` }))),
		...direct.map(({ chat: c, body }) => ({
			at: (c.aId === userId ? c.aAlertAt : c.bAlertAt) ?? 0,
			title: c.lastAt > c.createdAt ? 'New message in your private chat' : 'You both waved. Your chat is open',
			body: body ?? undefined,
			path: `/chat/${c.id}`,
			tag: `direct-${c.id}`,
		})),
	];
	const newest = Math.max(0, ...all.map((a) => a.at));
	return all.filter((a) => a.at && a.at > newest - 120).map(({ at, ...alert }) => alert);
}

/** Send a push to each device, and forget the ones that are gone. */
async function send(endpoints: string[], now: number) {
	// The push is empty and the device asks us what's new (GET /push). Encrypting a text takes about 1 ms of CPU a device, and a full circle
	// would go over the free plan's 10 ms.
	const signed = new Map<string, Promise<string>>();
	const gone: string[] = [];
	await Promise.all(
		endpoints.map(async (endpoint) => {
			const { origin, hostname } = new URL(endpoint);
			try {
				if (!signed.has(origin)) signed.set(origin, authorization(origin, env.VAPID_KEY, import.meta.env.SITE, now));
				const r = await fetch(endpoint, {
					method: 'POST',
					headers: { Authorization: await signed.get(origin)!, TTL: String(DAY), Urgency: 'high' },
					redirect: 'manual',
					signal: AbortSignal.timeout(10_000),
				});
				if (r.status === 404 || r.status === 410) gone.push(endpoint);
				else if (!r.ok) console.error(`push: ${hostname} answered ${r.status}`);
			} catch (e) {
				console.error(`push: ${hostname} failed: ${(e as Error).name}`);
			}
		}),
	);
	if (gone.length) await db().delete(subs).where(inArray(subs.endpoint, gone));
}

async function deliver(kind: keyof typeof KINDS, from: User, eventId: string) {
	const d = db();
	const now = nowSec();
	const { at, set } = KINDS[kind];
	const [me] = await d.select({ podId: podMembers.podId, key: podMembers.personKey }).from(podMembers).where(and(eq(podMembers.userId, from.id), eq(podMembers.eventId, eventId))).limit(1);
	if (!me) return;
	const avoid = await blockedEitherWay(from.id, await personKey(from));
	const device = d
		.select({ endpoint: subs.endpoint })
		.from(subs)
		.innerJoin(sessions, eq(sessions.tokenHash, subs.tokenHash))
		.where(and(eq(subs.userId, podMembers.userId), gt(sessions.expiresAt, now)));
	// One alert of each kind until they open the circle. Marking and choosing in one statement means two messages at once can't both alert.
	const people = await d
		.update(podMembers)
		.set(set(now))
		.where(
			and(
				eq(podMembers.podId, me.podId),
				ne(podMembers.userId, from.id),
				avoid.size ? notInArray(podMembers.personKey, [...avoid]) : undefined,
				or(isNull(podMembers.seenAt), lt(podMembers.seenAt, now - LOOKING)),
				or(isNull(at), lte(at, podMembers.seenAt)),
				exists(device),
			),
		)
		.returning({ userId: podMembers.userId });
	if (!people.length) return;
	const devices = await d
		.select({ endpoint: subs.endpoint })
		.from(subs)
		.innerJoin(sessions, eq(sessions.tokenHash, subs.tokenHash))
		.where(and(inArray(subs.userId, people.map((p) => p.userId)), gt(sessions.expiresAt, now)));
	await send(devices.map((r) => r.endpoint), now);
}

/** Tell the rest of the circle. Runs after the response and never fails the request. */
export const alertCircle = (kind: keyof typeof KINDS, from: User, eventId: string) => {
	if (env.VAPID_KEY) waitUntil(deliver(kind, from, eventId).catch((e) => console.error(`push: ${kind} alert failed`, e)));
};

async function deliverDirect({ id, them }: Chat) {
	const d = db();
	const now = nowSec();
	const [seenAt, alertAt, set] = them.side === 'a' ? [chats.aSeenAt, chats.aAlertAt, { aAlertAt: now }] : [chats.bSeenAt, chats.bAlertAt, { bAlertAt: now }];
	const devices = await d
		.select({ endpoint: subs.endpoint })
		.from(subs)
		.innerJoin(sessions, eq(sessions.tokenHash, subs.tokenHash))
		.where(and(eq(subs.userId, them.userId), gt(sessions.expiresAt, now)));
	if (!devices.length) return;
	// One alert until they open the chat, marked and chosen in one statement as in deliver().
	const marked = await d
		.update(chats)
		.set(set)
		.where(and(eq(chats.id, id), isNull(chats.endedAt), or(isNull(seenAt), lt(seenAt, now - LOOKING)), or(isNull(alertAt), lte(alertAt, seenAt))))
		.returning({ id: chats.id });
	if (marked.length) await send(devices.map((r) => r.endpoint), now);
}

/** Tell the other person that a 1:1 chat opened or has a new message. Runs after the response and never fails the request. */
export const alertChat = (chat: Chat) => {
	if (env.VAPID_KEY) waitUntil(deliverDirect(chat).catch((e) => console.error('push: 1:1 chat alert failed', e)));
};

/**
 * Tell members that their chat opened: 72 hours before the event, or when the third person joins after that. Called by a timer each hour in the
 * daytime. Never retries: a lost alert is better than two.
 */
export async function alertOpenChats() {
	if (!env.VAPID_KEY) return console.warn('chat alert: no VAPID_KEY, nothing sent');
	const d = db();
	const now = nowSec();
	// Null in a circle that is too small.
	const lastNeeded = sql`(select m.joined_at from pod_members m where m.pod_id = ${podMembers.podId} order by m.joined_at limit 1 offset ${CHAT_MIN - 1})`;
	const rows = await d
		.select({ memberId: podMembers.id, endpoint: subs.endpoint })
		.from(podMembers)
		.innerJoin(events, eq(events.id, podMembers.eventId))
		.innerJoin(subs, eq(subs.userId, podMembers.userId))
		.innerJoin(sessions, eq(sessions.tokenHash, subs.tokenHash))
		.where(
			and(
				eq(events.status, 'active'),
				gt(events.startsAt, now),
				lte(events.startsAt, now + OPENS_BEFORE),
				gt(sessions.expiresAt, now),
				isNull(podMembers.chatAlertAt),
				isNull(podMembers.messageAlertAt), // a message alert says as much
				// Skip anyone who has had the circle open since the chat opened.
				sql`coalesce(${podMembers.seenAt}, 0) < max(${events.startsAt} - ${OPENS_BEFORE}, ${lastNeeded})`,
			),
		)
		.orderBy(asc(events.startsAt), asc(podMembers.id))
		.limit(RUN_DEVICES + 1);
	// Over the cap, the last member may be missing a device, so they wait for the next run.
	const wait = rows.length > RUN_DEVICES ? rows[RUN_DEVICES].memberId : undefined;
	const batch = rows.filter((r) => r.memberId !== wait);
	if (!batch.length) return;
	// Marked before sending, so a run that fails halfway can't tell anyone twice.
	await d.update(podMembers).set({ chatAlertAt: now }).where(inArray(podMembers.id, [...new Set(batch.map((r) => r.memberId))]));
	await send(batch.map((r) => r.endpoint), now);
	console.log(`chat alert: ${batch.length} devices${wait ? ', more next hour' : ''}`);
}
