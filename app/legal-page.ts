/** Ommaviy huquqiy sahifalar (maxfiylik, shartlar, hisobni o'chirish): bitta qolip, JavaScript'siz, o'zbek va ingliz tilida. */
export type Section = { title: string; items: string[] };

type LegalPage = {
  title: string;
  titleEn: string;
  description: string;
  updated: string;
  intro: string;
  introEn: string;
  uz: Section[];
  en: Section[];
  /** Matn ostidagi tugma. */
  action?: { href: string; label: string; labelEn: string };
};

const render = (sections: Section[]) =>
  sections.map(({ title, items }) => `<h2>${title}</h2><ul>${items.map((item) => `<li>${item}</li>`).join("")}</ul>`).join("");

/** Matnlar kodda yozilgan (foydalanuvchi kiritmaydi), shuning uchun HTML belgilari ataylab ruxsat etilgan. */
export function legalPage(p: LegalPage): () => Response {
  const button = (label: string) => (p.action ? `<a class="cta" href="${p.action.href}">${label}</a>` : "");
  const html = `<!doctype html>
<html lang="uz">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${p.title} — Bir Ilm</title>
<meta name="description" content="${p.description}">
<link rel="icon" href="/assets/bir-ilm-logo.jpg">
<style>
*{box-sizing:border-box}
body{margin:0;background:#f4f4f6;color:#3a3d47;font:16px/1.65 "Plus Jakarta Sans Variable","Segoe UI",system-ui,-apple-system,sans-serif}
main{max-width:760px;margin:0 auto;padding:24px 16px 56px}
nav{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:20px}
a{color:#4334d6;font-weight:600}
.home{display:inline-flex;align-items:center;gap:10px;color:#0b0b12;font-weight:800;text-decoration:none}
.home img{border-radius:50%}
article{padding:28px 24px;margin-bottom:20px;border-radius:24px;background:#fff}
h1{margin:0;color:#0b0b12;font-size:28px;line-height:1.2;letter-spacing:-.025em}
h2{margin:28px 0 8px;color:#0b0b12;font-size:18px;line-height:1.3}
.date{margin:8px 0 0;color:#62666f;font-size:14px}
ul{margin:0;padding-left:20px}
li{margin:6px 0;overflow-wrap:anywhere}
b{color:#0b0b12}
.cta{display:inline-flex;align-items:center;min-height:48px;margin-top:20px;padding:0 24px;border-radius:14px;background:#0b0b12;color:#fff;text-decoration:none}
</style>
</head>
<body>
<main>
<nav><a class="home" href="/"><img src="/assets/bir-ilm-mark.webp" alt="" width="40" height="40">Bir Ilm</a><a href="#en">English</a></nav>
<article>
<h1>${p.title}</h1>
<p class="date">Yangilangan: ${p.updated}</p>
<p>${p.intro}</p>
${render(p.uz)}
${button(p.action?.label ?? "")}
</article>
<article id="en" lang="en">
<h1>${p.titleEn}</h1>
<p class="date">Last updated: ${p.updated}</p>
<p>${p.introEn}</p>
${render(p.en)}
${button(p.action?.labelEn ?? "")}
</article>
</main>
</body>
</html>`;
  return () => new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
}
