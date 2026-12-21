-- Kitob bozori: bitta do'kondan ko'p do'konli bozorga o'tish.
--   shops            — do'konlar (sotuvchilar); eski yagona do'kon `main` bo'lib qoladi;
--   shop_members     — har do'konning xodimlari (eski `store_staff` → `main` do'koni xodimlari);
--   books.shop_id    — do'kon kitobining sotuvchisi; store_orders/store_messages/store_quick_replies.shop_id;
--   store_threads    — umumiy yozishma endi (do'kon, xaridor) juftligi bo'yicha;
--   store_settings   — har do'konga bitta qator (id = shops.id);
--   book_review_votes — sharhga «foydali» ovozi.
-- Eslatma: drizzle-kit yaratgan matn qo'lda to'g'rilandi: avval `main` do'koni yoziladi, eski ma'lumot unga
-- ko'chiriladi; ALTER ... ADD COLUMN bilan nolsiz standart qiymatli ustunga SQLite FK qo'ya olmaydi, shuning
-- uchun store_orders/store_messages/store_quick_replies.shop_id bog'lanishi servis qatlamida kafolatlanadi.

CREATE TABLE `shops` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`tagline` text DEFAULT '' NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`color` text DEFAULT '#123e32' NOT NULL,
	`logo_file` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`owner_id` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_shops_slug` ON `shops` (`slug`);--> statement-breakpoint
CREATE INDEX `idx_shops_status` ON `shops` (`status`);--> statement-breakpoint
INSERT INTO `shops` (`id`, `slug`, `name`, `tagline`, `color`, `status`, `owner_id`)
SELECT 'main', 'bir-ilm', 'Bir Ilm do‘koni', 'Klub tanlagan kitoblar', '#123e32', 'active',
	(SELECT `user_id` FROM `store_staff` WHERE `role` = 'owner' ORDER BY `created_at` LIMIT 1);--> statement-breakpoint

CREATE TABLE `shop_members` (
	`shop_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role` text NOT NULL,
	`added_by` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	PRIMARY KEY(`shop_id`, `user_id`),
	FOREIGN KEY (`shop_id`) REFERENCES `shops`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_shop_members_user` ON `shop_members` (`user_id`);--> statement-breakpoint
INSERT INTO `shop_members` (`shop_id`, `user_id`, `role`, `added_by`, `created_at`)
SELECT 'main', `user_id`, `role`, `added_by`, `created_at` FROM `store_staff`;--> statement-breakpoint
DROP TABLE `store_staff`;--> statement-breakpoint

CREATE TABLE `book_review_votes` (
	`review_id` integer NOT NULL,
	`user_id` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	PRIMARY KEY(`review_id`, `user_id`),
	FOREIGN KEY (`review_id`) REFERENCES `book_reviews`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint

ALTER TABLE `books` ADD `shop_id` text REFERENCES shops(id) ON DELETE cascade;--> statement-breakpoint
UPDATE `books` SET `shop_id` = 'main' WHERE `kind` = 'store';--> statement-breakpoint
CREATE INDEX `idx_books_shop` ON `books` (`shop_id`,`kind`);--> statement-breakpoint

ALTER TABLE `store_orders` ADD `shop_id` text DEFAULT 'main' NOT NULL;--> statement-breakpoint
CREATE INDEX `idx_store_orders_shop` ON `store_orders` (`shop_id`,`created_at`);--> statement-breakpoint
ALTER TABLE `store_quick_replies` ADD `shop_id` text DEFAULT 'main' NOT NULL;--> statement-breakpoint

DROP INDEX `idx_store_messages_user`;--> statement-breakpoint
ALTER TABLE `store_messages` ADD `shop_id` text DEFAULT 'main' NOT NULL;--> statement-breakpoint
CREATE INDEX `idx_store_messages_user` ON `store_messages` (`shop_id`,`user_id`,`id`);--> statement-breakpoint

CREATE TABLE `__new_store_threads` (
	`shop_id` text NOT NULL,
	`user_id` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`last_message_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`last_preview` text DEFAULT '' NOT NULL,
	`admin_unread` integer DEFAULT 0 NOT NULL,
	`user_unread` integer DEFAULT 0 NOT NULL,
	`assignee_id` text,
	`resolved` integer DEFAULT false NOT NULL,
	`user_read_id` integer DEFAULT 0 NOT NULL,
	`admin_read_id` integer DEFAULT 0 NOT NULL,
	`auto_replied_at` text,
	PRIMARY KEY(`shop_id`, `user_id`),
	FOREIGN KEY (`shop_id`) REFERENCES `shops`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_store_threads`("shop_id", "user_id", "created_at", "last_message_at", "last_preview", "admin_unread", "user_unread", "assignee_id", "resolved", "user_read_id", "admin_read_id", "auto_replied_at")
SELECT 'main', "user_id", "created_at", "last_message_at", "last_preview", "admin_unread", "user_unread", "assignee_id", "resolved", "user_read_id", "admin_read_id", "auto_replied_at" FROM `store_threads`;--> statement-breakpoint
DROP TABLE `store_threads`;--> statement-breakpoint
ALTER TABLE `__new_store_threads` RENAME TO `store_threads`;--> statement-breakpoint
CREATE INDEX `idx_store_threads_last` ON `store_threads` (`shop_id`,`last_message_at`);--> statement-breakpoint

CREATE TABLE `__new_store_settings` (
	`id` text PRIMARY KEY NOT NULL,
	`bank_name` text DEFAULT '' NOT NULL,
	`account_number` text DEFAULT '' NOT NULL,
	`account_holder` text DEFAULT '' NOT NULL,
	`payment_note` text DEFAULT '' NOT NULL,
	`delivery_fee` integer DEFAULT 0 NOT NULL,
	`free_delivery_from` integer DEFAULT 0 NOT NULL,
	`delivery_days` text DEFAULT '' NOT NULL,
	`pickup_enabled` integer DEFAULT false NOT NULL,
	`pickup_address` text DEFAULT '' NOT NULL,
	`work_start` text DEFAULT '09:00' NOT NULL,
	`work_end` text DEFAULT '21:00' NOT NULL,
	`auto_reply` integer DEFAULT false NOT NULL,
	`auto_reply_text` text DEFAULT '' NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`id`) REFERENCES `shops`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_store_settings`("id", "bank_name", "account_number", "account_holder", "payment_note", "delivery_fee", "free_delivery_from", "delivery_days", "pickup_enabled", "pickup_address", "work_start", "work_end", "auto_reply", "auto_reply_text", "updated_at")
SELECT 'main', "bank_name", "account_number", "account_holder", "payment_note", "delivery_fee", "free_delivery_from", "delivery_days", "pickup_enabled", "pickup_address", "work_start", "work_end", "auto_reply", "auto_reply_text", "updated_at" FROM `store_settings` WHERE "id" = 'main';--> statement-breakpoint
DROP TABLE `store_settings`;--> statement-breakpoint
ALTER TABLE `__new_store_settings` RENAME TO `store_settings`;
