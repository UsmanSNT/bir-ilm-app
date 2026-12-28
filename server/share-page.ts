/**
 * Ulashiladigan havola sahifasi (`/p/…`, `/q/…`, `/biz`): Telegram, WhatsApp va boshqalar oldindan ko'rinish
 * (sarlavha, matn, rasm) chizishi uchun Open Graph teglari; brauzer esa darhol ilovaning o'ziga (`target`) o'tadi.
 */
export type SharePage = {
  title: string;
  description: string;
  /** To'liq kanonik manzil. */
  url: string;
  /** Ilova ichidagi manzil, masalan `/?post=…`. */
  target: string;
  image?: { url: string; width?: number | null; height?: number | null } | null;
  type?: "website" | "article";
  extra?: readonly (readonly [property: string, content: string])[];
};

const escape = (text: string) =>
  text.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);

/** Bo'shliqlarni yig'ib, matnni `max` belgigacha qisqartiradi. */
export const clip = (text: string, max: number) => {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
};

/** Saytning tashqi manzili, oxirida `/` siz. */
export const publicBase = (request: Request) => (process.env.PUBLIC_URL?.trim() || new URL(request.url).origin).replace(/\/+$/, "");

export function sharePage({ title, description, url, target, image, type = "website", extra = [] }: SharePage): Response {
  const meta = [
    ["og:site_name", "Bir Ilm"],
    ["og:type", type],
    ["og:title", title],
    ["og:description", description],
    ["og:url", url],
    ["og:image", image?.url ?? ""],
    ["og:image:width", String(image?.width || "")],
    ["og:image:height", String(image?.height || "")],
    ...extra,
  ].filter(([, value]) => value);

  const html = `<!doctype html>
<html lang="uz">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<meta name="description" content="${escape(description)}">
${meta.map(([key, value]) => `<meta property="${key}" content="${escape(value)}">`).join("\n")}
<meta name="twitter:card" content="${image ? "summary_large_image" : "summary"}">
<link rel="canonical" href="${escape(url)}">
<meta http-equiv="refresh" content="0; url=${escape(target)}">
</head>
<body>
<p><a href="${escape(target)}">${escape(title)}</a></p>
<script>location.replace(${JSON.stringify(target)})</script>
</body>
</html>`;

  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300" },
  });
}
