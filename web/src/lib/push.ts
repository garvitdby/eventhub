import { env, waitUntil } from 'cloudflare:workers';
import { and, desc, eq, exists, gt, inArray, isNull, lt, lte, ne, notInArray, or } from 'drizzle-orm';
import { db, schema } from '../db';
import { blockedEitherWay, personKey } from './safety';
import type { User } from './session';
import { DAY, nowSec } from './time';
import { authorization, isPushService, publicKey } from './webpush';

const { events, podMembers, pushSubscriptions: subs, sessions } = schema;
const MAX_DEVICES = 3;
const LOOKING = 90; // seconds since the circle was last open on their screen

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

const KINDS = {
	join: { title: 'Someone joined your circle', at: podMembers.joinAlertAt, set: (now: number) => ({ joinAlertAt: now }) },
	message: { title: 'New message in your circle', at: podMembers.messageAlertAt, set: (now: number) => ({ messageAlertAt: now }) },
} as const;

/** What a device shows after a push: the newest alert, and any from the same two minutes. Never add names or message text: this can show on a locked screen. */
export async function latestAlerts(userId: string) {
	const rows = await db()
		.select({ id: events.id, body: events.title, join: podMembers.joinAlertAt, message: podMembers.messageAlertAt })
		.from(podMembers)
		.innerJoin(events, eq(events.id, podMembers.eventId))
		.where(and(eq(podMembers.userId, userId), ne(events.status, 'hidden')));
	const all = rows.flatMap((r) => (['join', 'message'] as const).map((kind) => ({ at: r[kind] ?? 0, title: KINDS[kind].title, body: r.body, path: `/group/${r.id}`, tag: `${kind}-${r.id}` })));
	const newest = Math.max(0, ...all.map((a) => a.at));
	return all.filter((a) => a.at && a.at > newest - 120).map(({ at, ...alert }) => alert);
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
	// The push is empty and the device asks us what's new (GET /push). Encrypting a text takes about 1 ms of CPU a device, and a full circle
	// would go over the free plan's 10 ms.
	const signed = new Map<string, Promise<string>>();
	const gone: string[] = [];
	await Promise.all(
		devices.map(async ({ endpoint }) => {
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
	if (gone.length) await d.delete(subs).where(inArray(subs.endpoint, gone));
}

/** Tell the rest of the circle. Runs after the response and never fails the request. */
export const alertCircle = (kind: keyof typeof KINDS, from: User, eventId: string) => {
	if (env.VAPID_KEY) waitUntil(deliver(kind, from, eventId).catch((e) => console.error(`push: ${kind} alert failed`, e)));
};
