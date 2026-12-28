CREATE TABLE `appeals` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`scope` text NOT NULL,
	`shop_id` text,
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`body` text NOT NULL,
	`status` text DEFAULT 'new' NOT NULL,
	`reply` text DEFAULT '' NOT NULL,
	`handled_by` text,
	`handled_at` text,
	`reply_seen` integer DEFAULT false NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`shop_id`) REFERENCES `shops`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_appeals_scope` ON `appeals` (`scope`,`status`,`id`);--> statement-breakpoint
CREATE INDEX `idx_appeals_user` ON `appeals` (`user_id`,`id`);--> statement-breakpoint
CREATE INDEX `idx_appeals_shop` ON `appeals` (`shop_id`);--> statement-breakpoint
CREATE TABLE `market_slides` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`kind` text DEFAULT 'custom' NOT NULL,
	`shop_id` text,
	`title` text NOT NULL,
	`text` text DEFAULT '' NOT NULL,
	`layout` text DEFAULT 'books' NOT NULL,
	`book_ids` text DEFAULT '[]' NOT NULL,
	`image_file` text,
	`active` integer DEFAULT true NOT NULL,
	`position` integer,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`shop_id`) REFERENCES `shops`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
ALTER TABLE `shop_banners` ADD `hidden` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `shop_banners` ADD `position` integer;--> statement-breakpoint
INSERT INTO `market_slides` (`kind`, `title`, `text`, `layout`) VALUES
	('new', 'Javonlarga yangi kitoblar keldi', 'Eng so‘nggi qo‘shilgan asarlarni birinchi bo‘lib ko‘ring.', 'books'),
	('sale', 'Kechki mutolaa uchun chegirmalar', 'Arzonlashgan kitoblar tugamasidan tanlab oling.', 'spotlight'),
	('open', 'O‘z kitob do‘koningizni oching', 'Vitrina, buyurtma va xaridorlar bilan chat bitta joyda.', 'image');
