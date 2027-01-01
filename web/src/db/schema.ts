import { sql } from 'drizzle-orm';
import { sqliteTable, text, integer, real, index, primaryKey, uniqueIndex } from 'drizzle-orm/sqlite-core';
import type { Answers } from '../lib/quiz';

export const events = sqliteTable(
	'events',
	{
		id: text('id').primaryKey(), // stable hash of source + source_url
		source: text('source').notNull(),
		sourceUrl: text('source_url').notNull(),
		title: text('title').notNull(),
		description: text('description'),
		startsAt: integer('starts_at').notNull(), // unix seconds, UTC
		endsAt: integer('ends_at'),
		hasTime: integer('has_time', { mode: 'boolean' }).notNull().default(true), // false = date-only listing
		city: text('city').notNull(), // a CITIES key from lib/site.ts
		locality: text('locality'),
		venue: text('venue'),
		lat: real('lat'),
		lng: real('lng'),
		priceMin: integer('price_min'), // INR
		isFree: integer('is_free', { mode: 'boolean' }).notNull().default(false),
		category: text('category').notNull().default('other'),
		tags: text('tags'), // comma-separated
		imageUrl: text('image_url'),
		dedupeKey: text('dedupe_key').notNull(), // normalized title+date+venue
		status: text('status').notNull().default('active'), // active | archived | hidden
		updatedAt: integer('updated_at').notNull(),
		locked: integer('locked', { mode: 'boolean' }).notNull().default(false), // hand-edited: scrapers must not overwrite
		claimedAt: integer('claimed_at'), // organizer verified
	},
	(t) => [
		index('events_city_start').on(t.city, t.status, t.startsAt),
		index('events_category').on(t.city, t.category, t.startsAt),
		uniqueIndex('events_dedupe').on(t.dedupeKey),
	],
);

export const clicks = sqliteTable(
	'clicks',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		eventId: text('event_id').notNull(),
		source: text('source').notNull(),
		createdAt: integer('created_at').notNull(),
	},
	(t) => [index('clicks_event').on(t.eventId), index('clicks_created').on(t.createdAt)],
);

// Moderation queue. status: pending | approved | rejected
export const submissions = sqliteTable(
	'submissions',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		payload: text('payload').notNull(), // JSON of the validated form fields
		status: text('status').notNull().default('pending'),
		eventId: text('event_id'), // set on approval
		createdAt: integer('created_at').notNull(),
		decidedAt: integer('decided_at'),
	},
	(t) => [index('submissions_status').on(t.status, t.createdAt)],
);

export const reports = sqliteTable(
	'reports',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		eventId: text('event_id').notNull(),
		reason: text('reason').notNull(),
		note: text('note'),
		status: text('status').notNull().default('pending'),
		createdAt: integer('created_at').notNull(),
		decidedAt: integer('decided_at'),
	},
	(t) => [index('reports_status').on(t.status, t.createdAt)],
);

export const claims = sqliteTable(
	'claims',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		eventId: text('event_id').notNull(),
		name: text('name'), // name, email and note are erased on rejection
		email: text('email'),
		request: text('request').notNull(), // verify | correct | remove
		note: text('note'),
		code: text('code').notNull(), // organizer puts this in the original listing
		status: text('status').notNull().default('pending'),
		createdAt: integer('created_at').notNull(),
		decidedAt: integer('decided_at'),
	},
	(t) => [index('claims_status').on(t.status, t.createdAt)],
);

export const users = sqliteTable('users', {
	id: text('id').primaryKey(),
	googleSub: text('google_sub').notNull().unique(), // the stable key; a Google email can change
	email: text('email').notNull(),
	name: text('name').notNull(),
	consentedAt: integer('consented_at').notNull(), // last time they confirmed 18+ and the privacy page
	createdAt: integer('created_at').notNull(),
});

export const sessions = sqliteTable(
	'sessions',
	{
		tokenHash: text('token_hash').primaryKey(), // SHA-256 of the cookie; the cookie itself is never stored
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		createdAt: integer('created_at').notNull(),
		expiresAt: integer('expires_at').notNull(),
	},
	(t) => [index('sessions_user').on(t.userId), index('sessions_expires').on(t.expiresAt)],
);

// Devices that get circle notifications. Tied to a sign-in, so logging out ends them.
export const pushSubscriptions = sqliteTable(
	'push_subscriptions',
	{
		endpoint: text('endpoint').primaryKey(), // address at the browser's push service; whoever has it can reach the device
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		tokenHash: text('token_hash')
			.notNull()
			.references(() => sessions.tokenHash, { onDelete: 'cascade' }),
		createdAt: integer('created_at').notNull(),
	},
	(t) => [index('push_user').on(t.userId), index('push_session').on(t.tokenHash)],
);

// Quiz answers as option ids from lib/quiz.ts. Read by the recommender.
export const profiles = sqliteTable('profiles', {
	userId: text('user_id')
		.primaryKey()
		.references(() => users.id, { onDelete: 'cascade' }),
	city: text('city').notNull(),
	ageBand: text('age_band').notNull(),
	intent: text('intent').notNull(), // friends | networking
	interests: text('interests', { mode: 'json' }).$type<string[]>().notNull(), // event categories
	answers: text('answers', { mode: 'json' }).$type<Answers>().notNull(), // the optional questions
	quizVersion: integer('quiz_version').notNull(),
	updatedAt: integer('updated_at').notNull(),
});

export const rsvps = sqliteTable(
	'rsvps',
	{
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		eventId: text('event_id').notNull(),
		status: text('status', { enum: ['going', 'interested', 'saved'] }).notNull(),
		createdAt: integer('created_at').notNull(),
		updatedAt: integer('updated_at').notNull(),
	},
	(t) => [primaryKey({ columns: [t.userId, t.eventId] }), index('rsvps_event').on(t.eventId, t.status)],
);

// Groups of people going to the same event. Called "groups" on the site.
export const pods = sqliteTable(
	'pods',
	{
		id: text('id').primaryKey(),
		eventId: text('event_id').notNull(),
		intent: text('intent').notNull(), // friends | networking
		createdAt: integer('created_at').notNull(),
	},
	(t) => [index('pods_event').on(t.eventId, t.intent)],
);

export const podMembers = sqliteTable(
	'pod_members',
	{
		id: text('id').primaryKey(), // names a member in forms, so user ids stay private
		podId: text('pod_id')
			.notNull()
			.references(() => pods.id, { onDelete: 'cascade' }),
		eventId: text('event_id').notNull(),
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		personKey: text('person_key').notNull(), // see personKey() in lib/safety.ts
		name: text('name').notNull(), // chosen by the member
		joinedAt: integer('joined_at').notNull(),
		seenAt: integer('seen_at'), // last had the circle open, to the minute
		joinAlertAt: integer('join_alert_at'), // last told that someone joined
		messageAlertAt: integer('message_alert_at'), // last told about a message
		chatAlertAt: integer('chat_alert_at'), // told that the chat opened, once
	},
	(t) => [uniqueIndex('pod_members_once').on(t.userId, t.eventId), index('pod_members_pod').on(t.podId), index('pod_members_event').on(t.eventId), index('pod_members_person').on(t.personKey)],
);

export const messages = sqliteTable(
	'messages',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		podId: text('pod_id')
			.notNull()
			.references(() => pods.id, { onDelete: 'cascade' }),
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		personKey: text('person_key').notNull(),
		name: text('name').notNull(), // the sender's name in the group, kept if they leave
		text: text('text').notNull(),
		createdAt: integer('created_at').notNull(),
	},
	(t) => [index('messages_pod').on(t.podId, t.id), index('messages_user').on(t.userId), index('messages_person').on(t.personKey)],
);

// Waves nobody has answered yet. Tied to both memberships, so they go when either person leaves or the circle is erased.
export const waves = sqliteTable(
	'waves',
	{
		fromMember: text('from_member')
			.notNull()
			.references(() => podMembers.id, { onDelete: 'cascade' }),
		toMember: text('to_member')
			.notNull()
			.references(() => podMembers.id, { onDelete: 'cascade' }),
		createdAt: integer('created_at').notNull(),
	},
	(t) => [primaryKey({ columns: [t.fromMember, t.toMember] }), index('waves_to').on(t.toMember)],
);

// 1:1 chats, one open chat for each pair of people. aId sorts before bId.
export const chats = sqliteTable(
	'chats',
	{
		id: text('id').primaryKey(),
		eventId: text('event_id').notNull(), // where they waved
		aId: text('a_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		bId: text('b_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		aKey: text('a_key').notNull(),
		bKey: text('b_key').notNull(),
		aName: text('a_name').notNull(), // their names in the circle when they waved
		bName: text('b_name').notNull(),
		createdAt: integer('created_at').notNull(),
		lastAt: integer('last_at').notNull(), // last message; the scraper job erases the chat 90 days later
		aSeenAt: integer('a_seen_at'), // last had the chat open, to the minute
		bSeenAt: integer('b_seen_at'),
		aAlertAt: integer('a_alert_at'), // last told about the chat
		bAlertAt: integer('b_alert_at'),
		endedAt: integer('ended_at'), // the other person can still report it for a week, then the scraper job erases it
		endedBy: text('ended_by', { enum: ['a', 'b'] }),
	},
	(t) => [uniqueIndex('chats_pair').on(t.aId, t.bId).where(sql`ended_at is null`), index('chats_b').on(t.bId), index('chats_last').on(t.lastAt)],
);

export const chatMessages = sqliteTable(
	'chat_messages',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		chatId: text('chat_id')
			.notNull()
			.references(() => chats.id, { onDelete: 'cascade' }),
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		text: text('text').notNull(),
		createdAt: integer('created_at').notNull(),
	},
	(t) => [index('chat_messages_chat').on(t.chatId, t.id), index('chat_messages_user').on(t.userId)],
);

// Blocks, reports and suspensions use the person key, so a new account doesn't escape them.
export const blocks = sqliteTable(
	'blocks',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		blockerId: text('blocker_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		blockedKey: text('blocked_key').notNull(),
		name: text('name').notNull(), // as the blocker saw it, for their unblock list
		createdAt: integer('created_at').notNull(),
	},
	(t) => [uniqueIndex('blocks_once').on(t.blockerId, t.blockedKey), index('blocks_blocked').on(t.blockedKey)],
);

export const userReports = sqliteTable(
	'user_reports',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		reporterId: text('reporter_id').references(() => users.id, { onDelete: 'set null' }),
		reportedKey: text('reported_key'), // key, name, note and quote are erased once decided
		name: text('name'),
		eventId: text('event_id').notNull(),
		reason: text('reason').notNull(),
		note: text('note'),
		quote: text('quote'), // copies of the reported messages
		status: text('status').notNull().default('pending'),
		createdAt: integer('created_at').notNull(),
		decidedAt: integer('decided_at'),
	},
	(t) => [index('user_reports_status').on(t.status, t.createdAt), uniqueIndex('user_reports_once').on(t.reporterId, t.reportedKey, t.eventId)],
);

export const suspensions = sqliteTable('suspensions', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	personKey: text('person_key').notNull().unique(),
	name: text('name').notNull(),
	reason: text('reason').notNull(),
	createdAt: integer('created_at').notNull(),
});
