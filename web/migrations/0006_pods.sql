CREATE TABLE `blocks` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`blocker_id` text NOT NULL,
	`blocked_key` text NOT NULL,
	`name` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`blocker_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `blocks_once` ON `blocks` (`blocker_id`,`blocked_key`);--> statement-breakpoint
CREATE INDEX `blocks_blocked` ON `blocks` (`blocked_key`);--> statement-breakpoint
CREATE TABLE `pod_members` (
	`id` text PRIMARY KEY NOT NULL,
	`pod_id` text NOT NULL,
	`event_id` text NOT NULL,
	`user_id` text NOT NULL,
	`person_key` text NOT NULL,
	`name` text NOT NULL,
	`joined_at` integer NOT NULL,
	FOREIGN KEY (`pod_id`) REFERENCES `pods`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pod_members_once` ON `pod_members` (`user_id`,`event_id`);--> statement-breakpoint
CREATE INDEX `pod_members_pod` ON `pod_members` (`pod_id`);--> statement-breakpoint
CREATE INDEX `pod_members_event` ON `pod_members` (`event_id`);--> statement-breakpoint
CREATE INDEX `pod_members_person` ON `pod_members` (`person_key`);--> statement-breakpoint
CREATE TABLE `pods` (
	`id` text PRIMARY KEY NOT NULL,
	`event_id` text NOT NULL,
	`intent` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `pods_event` ON `pods` (`event_id`,`intent`);--> statement-breakpoint
CREATE TABLE `suspensions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`person_key` text NOT NULL,
	`name` text NOT NULL,
	`reason` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `suspensions_person_key_unique` ON `suspensions` (`person_key`);--> statement-breakpoint
CREATE TABLE `user_reports` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`reporter_id` text,
	`reported_key` text,
	`name` text,
	`event_id` text NOT NULL,
	`reason` text NOT NULL,
	`note` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`created_at` integer NOT NULL,
	`decided_at` integer,
	FOREIGN KEY (`reporter_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `user_reports_status` ON `user_reports` (`status`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `user_reports_once` ON `user_reports` (`reporter_id`,`reported_key`,`event_id`);