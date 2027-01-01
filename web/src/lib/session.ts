import type { AstroCookies } from 'astro';
import { and, eq, gt, lte } from 'drizzle-orm';
import { db, schema } from '../db';
import { randomToken, type Flow, type GoogleUser } from './google';
import { allGroups, dropEmptyPods } from './groups';
import { claimsBy, eraseClaimsBy } from './moderation';
import { messagesBy } from './messages';
import { getProfile, toAnswers } from './profile';
import { devicesOf } from './push';
import { allRsvps } from './rsvp';
import { blocksBy, personKey, reportsBy, sha256Hex as hash, suspension } from './safety';
import { DAY, nowSec } from './time';
import { directData } from './waves';

const { users, sessions } = schema;
export type User = typeof users.$inferSelect;

// __Host- cookies must be Secure, on path / and without a domain, so no other subdomain can set them.
const SESSION = '__Host-eh_session';
const FLOW = '__Host-eh_oauth';
const LIFETIME = 30 * DAY;
const base = { httpOnly: true, secure: true, sameSite: 'lax', path: '/' } as const;

export const setFlow = (cookies: AstroCookies, flow: Flow) => cookies.set(FLOW, flow, { ...base, maxAge: 600 });

/** Read the pending sign-in once; it can't be replayed. */
export function takeFlow(cookies: AstroCookies): Flow | undefined {
	let flow: Partial<Flow> | undefined;
	try {
		flow = cookies.get(FLOW)?.json();
	} catch {}
	cookies.delete(FLOW, base);
	return flow?.state && flow.nonce && flow.verifier ? (flow as Flow) : undefined;
}

export async function signIn(cookies: AstroCookies, g: GoogleUser) {
	const d = db();
	const now = nowSec();
	const [{ id }] = await d
		.insert(users)
		.values({ id: crypto.randomUUID(), googleSub: g.sub, email: g.email, name: g.name, consentedAt: now, createdAt: now })
		.onConflictDoUpdate({ target: users.googleSub, set: { email: g.email, name: g.name, consentedAt: now } })
		.returning({ id: users.id });
	await signOut(cookies);
	const token = randomToken();
	await d.batch([
		d.delete(sessions).where(lte(sessions.expiresAt, now)),
		d.insert(sessions).values({ tokenHash: await hash(token), userId: id, createdAt: now, expiresAt: now + LIFETIME }),
	]);
	cookies.set(SESSION, token, { ...base, maxAge: LIFETIME });
}

/** Names this sign-in in the database. */
export async function sessionHash(cookies: AstroCookies) {
	const token = cookies.get(SESSION)?.value;
	return token ? hash(token) : undefined;
}

export async function currentUser(cookies: AstroCookies): Promise<User | undefined> {
	const token = cookies.get(SESSION)?.value;
	if (!token) return undefined;
	const [row] = await db()
		.select({ user: users })
		.from(sessions)
		.innerJoin(users, eq(users.id, sessions.userId))
		.where(and(eq(sessions.tokenHash, await hash(token)), gt(sessions.expiresAt, nowSec())))
		.limit(1);
	return row?.user;
}

export async function signOut(cookies: AstroCookies) {
	const token = cookies.get(SESSION)?.value;
	if (token) await db().delete(sessions).where(eq(sessions.tokenHash, await hash(token)));
	cookies.delete(SESSION, base);
}

/** Everything stored about a user, for the download. */
export async function exportUser(user: User) {
	const iso = (t: number) => new Date(t * 1000).toISOString();
	const [profile, rsvps, claims, groups, messages, blocked, reports, suspended, devices, direct] = await Promise.all([
		getProfile(user.id), allRsvps(user.id), claimsBy(user.email), allGroups(user.id), messagesBy(user.id), blocksBy(user.id), reportsBy(user.id), personKey(user).then(suspension), devicesOf(user.id), directData(user.id),
	]);
	const rows = await db().select({ createdAt: sessions.createdAt, expiresAt: sessions.expiresAt }).from(sessions).where(eq(sessions.userId, user.id));
	return {
		account: { id: user.id, googleId: user.googleSub, email: user.email, name: user.name, createdAt: iso(user.createdAt), consentedAt: iso(user.consentedAt) },
		profile: profile ? { answers: toAnswers(profile), quizVersion: profile.quizVersion, updatedAt: iso(profile.updatedAt) } : null,
		events: rsvps.map((r) => ({ ...r, createdAt: iso(r.createdAt), updatedAt: iso(r.updatedAt) })),
		groups: groups.map((g) => ({ ...g, joinedAt: iso(g.joinedAt), lastOpenedAt: g.lastOpenedAt && iso(g.lastOpenedAt) })),
		notifications: devices.map((n) => ({ ...n, createdAt: iso(n.createdAt) })),
		messages: messages.map((m) => ({ ...m, createdAt: iso(m.createdAt) })),
		chats: direct.chats.map((c) => ({ ...c, createdAt: iso(c.createdAt), lastOpenedAt: c.lastOpenedAt && iso(c.lastOpenedAt), endedAt: c.endedAt && iso(c.endedAt), messages: c.messages.map((m) => ({ ...m, createdAt: iso(m.createdAt) })) })),
		waves: direct.waves.map((w) => ({ ...w, createdAt: iso(w.createdAt) })),
		blocked: blocked.map((b) => ({ name: b.name, createdAt: iso(b.createdAt) })),
		reportsMade: reports.map((r) => ({ ...r, createdAt: iso(r.createdAt) })),
		suspension: suspended ? { reason: suspended.reason, createdAt: iso(suspended.createdAt) } : null,
		claims: claims.map(({ claim: c, event }) => ({
			eventId: c.eventId, title: event?.title ?? null, name: c.name, email: c.email, request: c.request, note: c.note, status: c.status,
			createdAt: iso(c.createdAt), decidedAt: c.decidedAt && iso(c.decidedAt),
		})),
		sessions: rows.map((s) => ({ signedInAt: iso(s.createdAt), expiresAt: iso(s.expiresAt) })),
	};
}

/** Delete the account and any claims made with its email. Sessions, notifications, the profile, RSVPs, groups, waves, chats, messages and blocks go with it through their foreign keys. */
export async function deleteUser(cookies: AstroCookies, user: User) {
	const d = db();
	await d.batch([...eraseClaimsBy(user.email), d.delete(users).where(eq(users.id, user.id)), dropEmptyPods()]);
	cookies.delete(SESSION, base);
}
