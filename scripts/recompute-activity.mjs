// Faollik ballarini bazadagi haqiqiy ma'lumotdan qayta hisoblaydi (klient yuborgan, max() bilan shishirilgan qiymatlarni tuzatadi).
//
//   Quruq rejim (hech narsa yozmaydi):  node scripts/recompute-activity.mjs
//   Yozish:                              node scripts/recompute-activity.mjs --apply
//
// Formula server/services/library.ts → computeScore bilan bir xil:
//   score = sahifalar + tugatilgan kitoblar·100 + izohlar·10 + streak·25 + viktorina ulushi
// Sahifalar — reading_progress, tugatilgan kitob — page >= total, izohlar — comments.
// Viktorina ulushi: har (viktorina, rejim) birinchi natijasining (score + bonus) yig'indisi / 10 (quiz-activity).
// Streak bazada faqat so'nggi qiymat sifatida saqlanadi; u o'zgarmaydi (qayta hisoblab bo'lmaydi).
//
// Yozishdan oldin zaxira nusxa oling (deploy paytidagi backup-db.mjs). Yozish bitta tranzaksiyada bajariladi.
import { sqlite } from "./local-d1.mjs";

const apply = process.argv.includes("--apply");
const WEIGHT_BOOK = 100;
const WEIGHT_COMMENT = 10;
const WEIGHT_STREAK = 25;
const QUIZ_DIVISOR = 10;

const rows = sqlite
  .prepare(`
    WITH ids AS (
      SELECT user_id FROM user_activity
      UNION SELECT user_id FROM reading_progress
      UNION SELECT user_id FROM comments
      UNION SELECT user_id FROM quiz_results
    ),
    progress AS (
      SELECT user_id,
             COALESCE(SUM(page), 0) AS pages,
             SUM(CASE WHEN page >= total THEN 1 ELSE 0 END) AS books
      FROM reading_progress GROUP BY user_id
    ),
    notes AS (
      SELECT user_id, COUNT(*) AS comments FROM comments GROUP BY user_id
    ),
    quiz AS (
      SELECT user_id, COALESCE(SUM(score + bonus), 0) AS points
      FROM quiz_results
      WHERE rowid IN (SELECT MIN(rowid) FROM quiz_results GROUP BY user_id, quiz_id, session_id IS NULL)
      GROUP BY user_id
    )
    SELECT ids.user_id AS id,
           a.display_name AS displayName,
           COALESCE(a.streak, 0) AS streak,
           COALESCE(a.score, 0) AS oldScore,
           COALESCE(a.pages_read, 0) AS oldPages,
           COALESCE(a.comments_count, 0) AS oldComments,
           COALESCE(p.pages, 0) AS pages,
           COALESCE(p.books, 0) AS books,
           COALESCE(n.comments, 0) AS comments,
           COALESCE(q.points, 0) AS quizPoints
    FROM ids
    LEFT JOIN user_activity a ON a.user_id = ids.user_id
    LEFT JOIN progress p ON p.user_id = ids.user_id
    LEFT JOIN notes n ON n.user_id = ids.user_id
    LEFT JOIN quiz q ON q.user_id = ids.user_id
  `)
  .all();

const accountNames = new Map(sqlite.prepare("SELECT id, name FROM users").all().map((u) => [u.id, u.name]));

const plan = rows.map((row) => ({
  id: row.id,
  name: row.displayName || accountNames.get(row.id) || "Kitobxon",
  streak: row.streak,
  oldScore: row.oldScore,
  newScore:
    row.pages + row.books * WEIGHT_BOOK + row.comments * WEIGHT_COMMENT + row.streak * WEIGHT_STREAK +
    Math.max(0, Math.floor(Number(row.quizPoints) / QUIZ_DIVISOR)),
  oldPages: row.oldPages,
  pages: row.pages,
  oldComments: row.oldComments,
  comments: row.comments,
  books: row.books,
}));

const changed = plan.filter((p) => p.oldScore !== p.newScore || p.oldPages !== p.pages || p.oldComments !== p.comments);
console.log(`Jami foydalanuvchi: ${plan.length}, o'zgaradigan: ${changed.length}`);
console.table(
  [...changed]
    .sort((a, b) => Math.abs(b.newScore - b.oldScore) - Math.abs(a.newScore - a.oldScore))
    .slice(0, 30)
    .map(({ name, oldScore, newScore, oldPages, pages, oldComments, comments }) => ({ name, oldScore, newScore, oldPages, pages, oldComments, comments })),
);

const duplicateNames = sqlite
  .prepare("SELECT display_name AS name, COUNT(*) AS n FROM user_activity GROUP BY display_name HAVING n > 1")
  .all();
if (duplicateNames.length) {
  console.log("Bir xil ismli bir nechta hisob (alohida id'lar bo'lishi mumkin — qo'lda tekshiring):");
  console.table(duplicateNames);
}

if (!apply) {
  console.log("Quruq rejim: hech narsa yozilmadi. Yozish uchun --apply qo'shing.");
  process.exit(0);
}

const upsert = sqlite.prepare(`
  INSERT INTO user_activity (user_id, display_name, score, streak, active_days, comments_count, books_finished, pages_read, last_active_date, updated_at)
  VALUES (?, ?, ?, ?, 0, ?, ?, ?, NULL, CURRENT_TIMESTAMP)
  ON CONFLICT(user_id) DO UPDATE SET
    score = excluded.score,
    comments_count = excluded.comments_count,
    books_finished = excluded.books_finished,
    pages_read = excluded.pages_read,
    updated_at = CURRENT_TIMESTAMP
`);

sqlite.exec("BEGIN");
try {
  for (const p of plan) {
    upsert.run(p.id, p.name, p.newScore, p.streak, p.comments, p.books, p.pages);
  }
  sqlite.exec("COMMIT");
  console.log(`Yozildi: ${plan.length} qator qayta hisoblandi.`);
} catch (error) {
  sqlite.exec("ROLLBACK");
  throw error;
}
