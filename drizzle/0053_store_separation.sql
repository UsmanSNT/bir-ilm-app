-- Book Store Bir Ilm’dan alohida: xodimlar va rollar, do‘kon sozlamalari, manzillar, «Javonim», kitob chegirmasi/ombor/teglar,
-- chat: rekvizitlar, chek holati, operator biriktirish, hal qilingan, o‘qildi belgilari, avtojavob.
CREATE TABLE `store_addresses` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` text NOT NULL,
	`label` text DEFAULT '' NOT NULL,
	`address` text NOT NULL,
	`is_default` integer DEFAULT false NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_store_addresses_user` ON `store_addresses` (`user_id`);--> statement-breakpoint
CREATE TABLE `store_quick_replies` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`sort` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE `store_settings` (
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
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE `store_staff` (
	`user_id` text PRIMARY KEY NOT NULL,
	`role` text NOT NULL,
	`added_by` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `store_wishlist` (
	`user_id` text NOT NULL,
	`book_id` text NOT NULL,
	`price_at_save` integer DEFAULT 0 NOT NULL,
	`notify` integer DEFAULT false NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`book_id`) REFERENCES `books`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_store_wishlist_user_book` ON `store_wishlist` (`user_id`,`book_id`);--> statement-breakpoint
ALTER TABLE `books` ADD `sale_price` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `books` ADD `sale_until` text;--> statement-breakpoint
ALTER TABLE `books` ADD `stock` integer;--> statement-breakpoint
ALTER TABLE `books` ADD `tags` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `books` ADD `featured` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `store_messages` ADD `meta` text;--> statement-breakpoint
ALTER TABLE `store_messages` ADD `receipt_status` text;--> statement-breakpoint
CREATE INDEX `idx_store_messages_order` ON `store_messages` (`order_id`,`id`);--> statement-breakpoint
ALTER TABLE `store_orders` ADD `delivery` text DEFAULT 'post' NOT NULL;--> statement-breakpoint
ALTER TABLE `store_orders` ADD `delivery_fee` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `store_orders` ADD `assignee_id` text;--> statement-breakpoint
ALTER TABLE `store_orders` ADD `resolved` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `store_orders` ADD `user_read_id` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `store_orders` ADD `admin_read_id` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `store_orders` ADD `auto_replied_at` text;--> statement-breakpoint
ALTER TABLE `store_profiles` ADD `notify_orders` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `store_profiles` ADD `notify_replies` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `store_profiles` ADD `notify_promos` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `store_profiles` ADD `notify_restock` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `store_threads` ADD `assignee_id` text;--> statement-breakpoint
ALTER TABLE `store_threads` ADD `resolved` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `store_threads` ADD `user_read_id` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `store_threads` ADD `admin_read_id` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `store_threads` ADD `auto_replied_at` text;--> statement-breakpoint
-- Ma'lumotlar: do'kon sozlamalari (bitta qator), xodimlar, manzillar, shablonlar va o'qildi belgilari.
INSERT OR IGNORE INTO `store_settings` (`id`) VALUES ('main');--> statement-breakpoint
-- Bir martalik: hozirgi Bir Ilm adminlari do'kon egasi bo'ladi. Keyin do'kon rollari Bir Ilm rollaridan mustaqil.
INSERT OR IGNORE INTO `store_staff` (`user_id`, `role`) SELECT `id`, 'owner' FROM `users` WHERE `role` = 'admin';--> statement-breakpoint
INSERT INTO `store_addresses` (`user_id`, `label`, `address`, `is_default`) SELECT `user_id`, 'Uy', `address`, 1 FROM `store_profiles` WHERE trim(`address`) != '';--> statement-breakpoint
INSERT INTO `store_quick_replies` (`title`, `body`, `sort`) VALUES
	('To‘lov qabul qilindi', 'To‘lovingiz qabul qilindi. Buyurtmangizni tayyorlashni boshladik.', 1),
	('Yo‘lga chiqdi', 'Buyurtmangiz yo‘lga chiqdi. Kuzatuv raqamini shu yerda yuboramiz.', 2),
	('Rahmat!', 'Xaridingiz uchun rahmat! Yoqimli mutolaa tilaymiz.', 3);--> statement-breakpoint
-- O'qilgan yozishmalarda eski xabarlar «o'qildi» bo'lib ko'rinsin.
UPDATE `store_threads` SET `user_read_id` = (SELECT coalesce(max(`id`), 0) FROM `store_messages` m WHERE m.`user_id` = `store_threads`.`user_id` AND m.`order_id` IS NULL) WHERE `user_unread` = 0;--> statement-breakpoint
UPDATE `store_threads` SET `admin_read_id` = (SELECT coalesce(max(`id`), 0) FROM `store_messages` m WHERE m.`user_id` = `store_threads`.`user_id` AND m.`order_id` IS NULL) WHERE `admin_unread` = 0;--> statement-breakpoint
UPDATE `store_orders` SET `user_read_id` = (SELECT coalesce(max(`id`), 0) FROM `store_messages` m WHERE m.`order_id` = `store_orders`.`id`) WHERE `user_unread` = 0;--> statement-breakpoint
UPDATE `store_orders` SET `admin_read_id` = (SELECT coalesce(max(`id`), 0) FROM `store_messages` m WHERE m.`order_id` = `store_orders`.`id`) WHERE `admin_unread` = 0;
