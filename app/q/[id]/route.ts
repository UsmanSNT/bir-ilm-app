/**
 * Ulashiladigan viktorina havolasi: /q/<16 hex>.
 * Oldindan ko'rinish va ilovaga o'tish — server/share-page.ts.
 * Kirish talabi va viktorinani ochish ilovaning o'zida.
 */
import { eq } from "drizzle-orm";
import { schema, tryGetDb } from "@/server/db/client";
import { publicBase, sharePage } from "@/server/share-page";

type Segment = { params: Promise<Record<string, string | string[]>> };

const ID_PATTERN = /^[0-9a-f]{8,32}$/;

export async function GET(request: Request, segment: Segment) {
  const short = String((await segment.params).id).toLowerCase();
  const base = publicBase(request);
  if (!ID_PATTERN.test(short)) return Response.redirect(`${base}/`, 302);

  const quizId = `qz_${short}`;
  const db = await tryGetDb();
  const quiz = db
    ? await db
        .select({ title: schema.quizzes.title, image: schema.quizzes.image })
        .from(schema.quizzes)
        .where(eq(schema.quizzes.id, quizId))
        .limit(1)
        .then((rows) => rows[0])
    : undefined;
  if (!quiz) return Response.redirect(`${base}/`, 302);

  return sharePage({
    title: `${quiz.title} — viktorina`,
    description: "Bir Ilm viktorinasi: savollarga javob bering va bilimingizni sinang.",
    url: `${base}/q/${short}`,
    target: `/?viktorina=${encodeURIComponent(quizId)}`,
    image: quiz.image ? { url: `${base}${quiz.image}` } : null,
  });
}
