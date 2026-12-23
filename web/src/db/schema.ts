import { sqliteTable, text, integer, real, index, uniqueIndex } from 'drizzle-orm/sqlite-core';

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
		city: text('city').notNull(), // 'delhi-ncr' | 'bengaluru'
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
