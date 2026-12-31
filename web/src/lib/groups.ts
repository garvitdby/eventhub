import { and, asc, desc, eq, inArray, lt, ne, notExists, sql } from 'drizzle-orm';
import { db, schema } from '../db';
import { POD_MAX, rankPods, shared, type Pod } from './match';
import type { Profile } from './profile';
import { blockedEitherWay, personKey, suspension } from './safety';
import type { User } from './session';
import { DAY, nowSec } from './time';

const { events, podMembers, pods, profiles } = schema;
const KEEP = 30 * DAY;

export const dropEmptyPods = () => {
	const d = db();
	return d.delete(pods).where(notExists(d.select({ id: podMembers.id }).from(podMembers).where(eq(podMembers.podId, pods.id))));
};

/** Groups are erased 30 days after their event, the next time anyone joins a group. */
const dropOldPods = () => {
	const d = db();
	const old = d.select({ id: events.id }).from(events).where(lt(sql`coalesce(${events.endsAt}, ${events.startsAt})`, nowSec() - KEEP));
	return d.delete(pods).where(inArray(pods.eventId, old));
};

const membership = (userId: string, eventId: string) => and(eq(podMembers.userId, userId), eq(podMembers.eventId, eventId));

/** The user's group for an event, without anyone blocked either way. */
export async function myGroup(user: User, eventId: string) {
	const d = db();
	const [me] = await d.select().from(podMembers).where(membership(user.id, eventId)).limit(1);
	if (!me) return undefined;
	const [rows, avoid] = await Promise.all([
		d
			.select({ member: podMembers, interests: profiles.interests })
			.from(podMembers)
			.leftJoin(profiles, eq(profiles.userId, podMembers.userId))
			.where(eq(podMembers.podId, me.podId))
			.orderBy(asc(podMembers.joinedAt)),
		blockedEitherWay(user.id, me.personKey),
	]);
	const mine = rows.find((r) => r.member.id === me.id)?.interests ?? [];
	const others = rows
		.filter((r) => r.member.id !== me.id && !avoid.has(r.member.personKey))
		.map((r) => ({ id: r.member.id, name: r.member.name, personKey: r.member.personKey, shared: shared(mine, r.interests ?? []) }));
	return { podId: me.podId, memberId: me.id, name: me.name, others, people: rows.length, avoid };
}

/** Put the user in the best group for an event, or start one. The caller checks the event, the RSVP and the name. */
export async function joinGroup(user: User, profile: Profile, eventId: string, name: string): Promise<'joined' | 'suspended'> {
	const d = db();
	const key = await personKey(user);
	if (await suspension(key)) return 'suspended';
	await d.batch([dropOldPods(), dropEmptyPods()]);
	const [rows, avoid] = await Promise.all([
		d
			.select({ podId: pods.id, createdAt: pods.createdAt, personKey: podMembers.personKey, ageBand: profiles.ageBand, interests: profiles.interests, answers: profiles.answers })
			.from(pods)
			.innerJoin(podMembers, eq(podMembers.podId, pods.id))
			.leftJoin(profiles, eq(profiles.userId, podMembers.userId))
			.where(and(eq(pods.eventId, eventId), eq(pods.intent, profile.intent))),
		blockedEitherWay(user.id, key),
	]);
	const byId = new Map<string, Pod>();
	for (const r of rows) {
		const pod = byId.get(r.podId) ?? { id: r.podId, createdAt: r.createdAt, members: [] };
		pod.members.push({ personKey: r.personKey, ageBand: r.ageBand ?? '', interests: r.interests ?? [], answers: r.answers ?? {} });
		byId.set(r.podId, pod);
	}
	const row = { id: crypto.randomUUID(), eventId, userId: user.id, personKey: key, name, joinedAt: nowSec() };
	for (const pod of rankPods(profile, [...byId.values()], avoid)) {
		// Count and insert in one statement, so two people can't both take the last place.
		await d.run(sql`insert into pod_members (id, pod_id, event_id, user_id, person_key, name, joined_at)
			select ${row.id}, id, ${eventId}, ${user.id}, ${key}, ${name}, ${row.joinedAt} from pods
			where id = ${pod.id} and (select count(*) from pod_members where pod_id = ${pod.id}) < ${POD_MAX}
			on conflict do nothing`);
		const [placed] = await d.select({ id: podMembers.id }).from(podMembers).where(membership(user.id, eventId)).limit(1);
		if (placed) return 'joined';
	}
	const podId = crypto.randomUUID();
	await d.batch([
		d.insert(pods).values({ id: podId, eventId, intent: profile.intent, createdAt: row.joinedAt }),
		d.insert(podMembers).values({ ...row, podId }).onConflictDoNothing(),
		dropEmptyPods(), // a double click leaves the second group empty
	]);
	return 'joined';
}

export const leaveGroup = (userId: string, eventId: string) => db().batch([db().delete(podMembers).where(membership(userId, eventId)), dropEmptyPods()]);
export const leaveAllGroups = (userId: string) => db().batch([db().delete(podMembers).where(eq(podMembers.userId, userId)), dropEmptyPods()]);

export const groupsOf = (userId: string) =>
	db()
		.select({ event: events, name: podMembers.name, joinedAt: podMembers.joinedAt })
		.from(podMembers)
		.innerJoin(events, eq(events.id, podMembers.eventId))
		.where(and(eq(podMembers.userId, userId), ne(events.status, 'hidden')))
		.orderBy(desc(events.startsAt));

/** Every group, for the data download. */
export const allGroups = (userId: string) =>
	db()
		.select({ eventId: podMembers.eventId, title: events.title, name: podMembers.name, joinedAt: podMembers.joinedAt, lastOpenedAt: podMembers.seenAt })
		.from(podMembers)
		.leftJoin(events, eq(events.id, podMembers.eventId))
		.where(eq(podMembers.userId, userId));
