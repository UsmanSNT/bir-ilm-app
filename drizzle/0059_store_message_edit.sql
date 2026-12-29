ALTER TABLE `store_messages` ADD `changed_at` text;--> statement-breakpoint
ALTER TABLE `store_messages` ADD `deleted` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX `idx_store_messages_changed` ON `store_messages` (`changed_at`);