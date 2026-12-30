/**
 * Suhbatga taklif havolasi: /s/<suhbat kodi>.
 * Oldindan ko'rinish va ilovaga o'tish — server/share-page.ts. Kirish talabi va suhbat holati ilovaning o'zida tekshiriladi.
 */
import { sql } from "drizzle-orm";
import { schema, tryGetDb } from "@/server/db/client";
import { getLiveSession, LIVE_ID_PATTERN } from "@/server/services/live";
import { publicBase, sharePage } from "@/server/share-page";
import { talkPath } from "@/lib/app-link";

type Segment = { params: Promise<Record<string, string | string[]>> };

const WHEN = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Seoul", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

function whenText(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const part = Object.fromEntries(WHEN.formatToParts(date).map((p) => [p.type, p.value]));
  return `${part.day}.${part.month}.${part.year}, soat ${part.hour}:${part.minute} (Koreya vaqti)`;
}

export async function GET(request: Request, segment: Segment) {
  const id = `live_${String((await segment.params).id).toLowerCase()}`;
  const base = publicBase(request);
  const db = LIVE_ID_PATTERN.test(id) ? await tryGetDb() : null;
  const talk = db ? await getLiveSession(db, id) : null;
  // Jamoa suhbatining nomi havola orqali ham begonaga ko'rinmaydi: ilova hisobni tekshirib, moderatorga ochadi, boshqaga «topilmadi» deydi.
  // Noma'lum kod ham xuddi shunday javob oladi — suhbat borligi bilinmaydi.
  if (!db || !talk || talk.audience !== "public") {
    return Response.redirect(LIVE_ID_PATTERN.test(id) ? `${base}/?suhbat=${encodeURIComponent(id)}` : `${base}/`, 302);
  }

  const [book] = await db
    .select({ id: schema.books.id, cover: schema.books.coverFile })
    .from(schema.books)
    .where(sql`trim(${schema.books.title}) = ${talk.bookTitle.trim()}`)
    .limit(1);
  return sharePage({
    title: `«${talk.bookTitle}» — jonli suhbat`,
    description: talk.status === "live"
      ? "Suhbat hozir ketyapti. Bosing va qo‘shiling."
      : talk.status === "planned"
        ? `${talk.title}. ${whenText(talk.scheduledAt)}.`
        : "Suhbat tugagan. Bir Ilm’da keyingi suhbatlarni ko‘ring.",
    url: `${base}${talkPath(talk.id)}`,
    target: `/?suhbat=${encodeURIComponent(talk.id)}`,
    image: book?.cover ? { url: `${base}/media/books/${book.id}/${book.cover}` } : null,
  });
}
