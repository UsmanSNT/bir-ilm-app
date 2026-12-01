-- Kitob izohlari: moderatsiya (tahrir vaqti), kitob bilan FK (cascade), bo'sh/uzun matn uchun CHECK.
-- Eslatma: drizzle-kit yaratgan INSERT ... SELECT yangi `edited_at` ustunini eski jadvaldan
-- o'qishga urinardi (u yo'q), shuning uchun migratsiya qo'lda to'g'rilandi.

-- Kitobi o'chirilgan yetim izohlar olib tashlanadi: FK ularni qabul qilmaydi va ular baribir ko'rinmaydi.
DELETE FROM `comments` WHERE `book_id` NOT IN (SELECT `id` FROM `books`);--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_comments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`book_id` text NOT NULL,
	`user_id` text NOT NULL,
	`user_name` text NOT NULL,
	`body` text NOT NULL,
	`demo` integer DEFAULT false NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`edited_at` text,
	FOREIGN KEY (`book_id`) REFERENCES `books`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "comments_body_length" CHECK(length("__new_comments"."body") BETWEEN 1 AND 2000)
);--> statement-breakpoint
INSERT INTO `__new_comments`("id", "book_id", "user_id", "user_name", "body", "demo", "created_at") SELECT "id", "book_id", "user_id", "user_name", "body", "demo", "created_at" FROM `comments`;--> statement-breakpoint
DROP TABLE `comments`;--> statement-breakpoint
ALTER TABLE `__new_comments` RENAME TO `comments`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `idx_comments_book_id` ON `comments` (`book_id`,`id`);--> statement-breakpoint
CREATE INDEX `idx_comments_user_created` ON `comments` (`user_id`,`created_at`);
