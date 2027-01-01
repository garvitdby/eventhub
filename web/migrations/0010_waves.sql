CREATE TABLE `chat_messages` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`chat_id` text NOT NULL,
	`user_id` text NOT NULL,
	`text` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`chat_id`) REFERENCES `chats`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `chat_messages_chat` ON `chat_messages` (`chat_id`,`id`);--> statement-breakpoint
CREATE INDEX `chat_messages_user` ON `chat_messages` (`user_id`);--> statement-breakpoint
CREATE TABLE `chats` (
	`id` text PRIMARY KEY NOT NULL,
	`event_id` text NOT NULL,
	`a_id` text NOT NULL,
	`b_id` text NOT NULL,
	`a_key` text NOT NULL,
	`b_key` text NOT NULL,
	`a_name` text NOT NULL,
	`b_name` text NOT NULL,
	`created_at` integer NOT NULL,
	`last_at` integer NOT NULL,
	FOREIGN KEY (`a_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`b_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `chats_pair` ON `chats` (`a_id`,`b_id`);--> statement-breakpoint
CREATE INDEX `chats_b` ON `chats` (`b_id`);--> statement-breakpoint
CREATE INDEX `chats_last` ON `chats` (`last_at`);--> statement-breakpoint
CREATE TABLE `waves` (
	`from_member` text NOT NULL,
	`to_member` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`from_member`, `to_member`),
	FOREIGN KEY (`from_member`) REFERENCES `pod_members`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`to_member`) REFERENCES `pod_members`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `waves_to` ON `waves` (`to_member`);