CREATE TABLE `clicks` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`event_id` text NOT NULL,
	`source` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `clicks_event` ON `clicks` (`event_id`);--> statement-breakpoint
CREATE INDEX `clicks_created` ON `clicks` (`created_at`);--> statement-breakpoint
CREATE TABLE `events` (
	`id` text PRIMARY KEY NOT NULL,
	`source` text NOT NULL,
	`source_url` text NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`starts_at` integer NOT NULL,
	`ends_at` integer,
	`city` text NOT NULL,
	`locality` text,
	`venue` text,
	`lat` real,
	`lng` real,
	`price_min` integer,
	`is_free` integer DEFAULT false NOT NULL,
	`category` text DEFAULT 'other' NOT NULL,
	`tags` text,
	`image_url` text,
	`dedupe_key` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `events_city_start` ON `events` (`city`,`status`,`starts_at`);--> statement-breakpoint
CREATE INDEX `events_category` ON `events` (`city`,`category`,`starts_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `events_dedupe` ON `events` (`dedupe_key`);