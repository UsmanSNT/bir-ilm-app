/**
 * Ulashiladigan post havolasi: /p/<qisqa kod> (eski havolalardagi to'liq id ham ishlaydi).
 * Oldindan ko'rinish va ilovaga o'tish — server/share-page.ts.
 */
import { and, asc, eq, gte, lt } from "drizzle-orm";
import { schema, tryGetDb } from "@/server/db/client";
import { loadPostExtras } from "@/server/services/community";
import { clip, publicBase, sharePage } from "@/server/share-page";
import { shortPostId, shortPostRange } from "@/shared/contract/community";

type Segment = { params: Promise<Record<string, string | string[]>> };

export async function GET(request: Request, segment: Segment) {
  const id = String((await segment.params).id).toLowerCase();
  const base = publicBase(request);
  const range = shortPostRange(id);

  const db = range || /^[0-9a-f-]{36}$/.test(id) ? await tryGetDb() : null;
  const post = db
    ? await db
        .select({
          id: schema.readingPosts.id,
          title: schema.readingPosts.title,
          book: schema.readingPosts.book,
          body: schema.readingPosts.body,
          format: schema.readingPosts.format,
          createdAt: schema.readingPosts.createdAt,
          name: schema.users.name,
        })
        .from(schema.readingPosts)
        .innerJoin(schema.users, eq(schema.users.id, schema.readingPosts.userId))
        .where(range ? and(gte(schema.readingPosts.id, range[0]), lt(schema.readingPosts.id, range[1])) : eq(schema.readingPosts.id, id))
        .orderBy(asc(schema.readingPosts.id))
        .limit(1)
        .then((rows) => rows[0])
    : undefined;
  if (!post || !db) return Response.redirect(`${base}/`, 302);

  const extras = await loadPostExtras(db, [post.id], "");
  const image = extras.media.get(post.id)?.find((item) => item.kind === "image");
  const article = post.format === "article";
  return sharePage({
    title: clip(post.title || (post.book ? `${post.name} · ${post.book}` : `${post.name} — Bir Ilm`), 120),
    description: clip(post.body, 200),
    url: `${base}/p/${shortPostId(post.id)}`,
    target: `/?post=${encodeURIComponent(post.id)}`,
    image: image && { url: `${base}${image.url}`, width: image.width, height: image.height },
    type: article ? "article" : "website",
    extra: article ? [["article:published_time", `${post.createdAt.replace(" ", "T")}Z`], ["article:author", post.name]] : [],
  });
}
