CREATE TABLE `push_subscriptions` (
	`endpoint` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`token_hash`) REFERENCES `sessions`(`token_hash`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `push_user` ON `push_subscriptions` (`user_id`);--> statement-breakpoint
CREATE INDEX `push_session` ON `push_subscriptions` (`token_hash`);--> statement-breakpoint
ALTER TABLE `pod_members` ADD `seen_at` integer;--> statement-breakpoint
ALTER TABLE `pod_members` ADD `join_alert_at` integer;--> statement-breakpoint
ALTER TABLE `pod_members` ADD `message_alert_at` integer;