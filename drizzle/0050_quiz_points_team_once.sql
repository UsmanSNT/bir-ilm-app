-- Viktorina ballari: jamoaviy o'rin bonusi (bonus) va bir sessiyada bir foydalanuvchi uchun bitta jamoaviy natija.
-- Oldingi kodda «Yangi o'yin» qayta yozuvga olib kelgan bo'lishi mumkin: takroriy jamoaviy qatorlardan eng birinchisi qoladi
-- (reytingda ham shu qoida: birinchi natija hisoblanadi). Yakka natijalarga tegilmaydi.

ALTER TABLE `quiz_results` ADD `bonus` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
DELETE FROM `quiz_results` WHERE `session_id` IS NOT NULL AND `rowid` NOT IN (SELECT MIN(`rowid`) FROM `quiz_results` WHERE `session_id` IS NOT NULL GROUP BY `session_id`, `user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `uniq_quiz_results_team` ON `quiz_results` (`session_id`,`user_id`) WHERE "quiz_results"."session_id" IS NOT NULL;
