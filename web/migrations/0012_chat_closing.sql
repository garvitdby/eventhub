DROP INDEX `chats_pair`;--> statement-breakpoint
ALTER TABLE `chats` ADD `ended_at` integer;--> statement-breakpoint
ALTER TABLE `chats` ADD `ended_by` text;--> statement-breakpoint
CREATE UNIQUE INDEX `chats_pair` ON `chats` (`a_id`,`b_id`) WHERE ended_at is null;