CREATE TABLE `profiles` (
	`user_id` text PRIMARY KEY NOT NULL,
	`city` text NOT NULL,
	`age_band` text NOT NULL,
	`intent` text NOT NULL,
	`interests` text NOT NULL,
	`answers` text NOT NULL,
	`quiz_version` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
