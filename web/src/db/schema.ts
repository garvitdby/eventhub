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
