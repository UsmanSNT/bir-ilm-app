CREATE TABLE `security_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`kind` text NOT NULL,
	`severity` text NOT NULL,
	`ip` text NOT NULL,
	`detail` text DEFAULT '' NOT NULL,
	`hits` integer NOT NULL,
	`first_at` text NOT NULL,
	`last_at` text NOT NULL,
	`alerted_at` text,
	`resolved_at` text,
	`resolved_by` text
);
--> statement-breakpoint
CREATE INDEX `idx_security_events_last` ON `security_events` (`last_at`);--> statement-breakpoint
CREATE INDEX `idx_security_events_source` ON `security_events` (`kind`,`ip`,`last_at`);--> statement-breakpoint
CREATE TABLE `site_views` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`visit_id` integer NOT NULL,
	`section` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`visit_id`) REFERENCES `site_visits`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_site_views_created` ON `site_views` (`created_at`);--> statement-breakpoint
CREATE INDEX `idx_site_views_visit` ON `site_views` (`visit_id`);--> statement-breakpoint
CREATE TABLE `site_visits` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`visitor_id` text NOT NULL,
	`user_id` text,
	`started_at` text NOT NULL,
	`last_at` text NOT NULL,
	`views` integer DEFAULT 1 NOT NULL,
	`platform` text NOT NULL,
	`device` text NOT NULL,
	`browser` text DEFAULT '' NOT NULL,
	`os` text DEFAULT '' NOT NULL,
	`source` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_site_visits_started` ON `site_visits` (`started_at`);--> statement-breakpoint
CREATE INDEX `idx_site_visits_visitor` ON `site_visits` (`visitor_id`,`last_at`);--> statement-breakpoint
CREATE INDEX `idx_site_visits_user` ON `site_visits` (`user_id`,`last_at`);--> statement-breakpoint
ALTER TABLE `users` ADD `status` text DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `status_reason` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `status_at` text;--> statement-breakpoint
ALTER TABLE `users` ADD `status_by` text;--> statement-breakpoint
CREATE INDEX `idx_users_status` ON `users` (`status`);