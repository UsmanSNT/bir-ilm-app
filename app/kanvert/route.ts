/**
 * birilm.uz/kanvert — mustaqil statik sahifa (`public/kanvert`). Server papka uchun index.html ni o'zi bermaydi,
 * shuning uchun qisqa manzil shu yerda beriladi; qolgan fayllari odatdagidek `public/` dan yuklanadi.
 */
import page from "../../public/kanvert/index.html?raw";

export const GET = () =>
  new Response(page, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache", "x-robots-tag": "noindex, nofollow" },
  });
