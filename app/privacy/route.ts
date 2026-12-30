/**
 * birilm.uz/privacy — ommaviy maxfiylik siyosati (Google OAuth sozlamasi ham shu havolani so'raydi).
 * Ilova yuklanmasdan, JavaScript'siz ochiladi. Yangi turdagi ma'lumot yig'ila boshlasa yoki yangi tashqi
 * xizmat ulansa, ikkala til matnini va `UPDATED`ni ham yangilang.
 */
const UPDATED = "2026-12-30";

type Section = { title: string; items: string[] };

const UZ: Section[] = [
  { title: "Qanday ma’lumot olamiz", items: [
    "<b>Hisob:</b> ism, tahallus, email. Parol faqat xeshlangan (qayta o‘qib bo‘lmaydigan) ko‘rinishda saqlanadi.",
    "<b>Profil (ixtiyoriy):</b> rasm, o‘zingiz haqingizda matn, kasb, tug‘ilgan sana, jins. Tug‘ilgan sana va jins boshqa foydalanuvchilarga ko‘rsatilmaydi.",
    "<b>Faoliyat:</b> mutolaa jarayoni, eslatmalar, viktorina natijalari, postlar, izohlar, reaksiyalar, yuklangan rasm va videolar, murojaatlar.",
    "<b>Do‘kon:</b> ism, telefon, manzil, Telegram nomi (ixtiyoriy), buyurtmalar, do‘kon bilan yozishma va siz yuborgan to‘lov cheki rasmi. Bank kartasi raqamini so‘ramaymiz.",
    "<b>Jonli suhbat:</b> ovoz, video va ekran suhbat paytida ishtirokchilarga uzatiladi. Suhbat yozib olinishi mumkin; yozuv ketayotgani ekranda ko‘rinib turadi.",
    "<b>Tashrif statistikasi:</b> ochilgan bo‘limlar, qurilma turi, brauzer, operatsion tizim va qaysi saytdan kelganingiz. Bu statistikada IP manzil saqlanmaydi.",
    "<b>Xavfsizlik:</b> hujum aniqlansa, uning manba IP manzili 180 kungacha saqlanadi.",
  ] },
  { title: "Google va Telegram orqali kirish", items: [
    "Google’dan faqat hisob identifikatori, ism, email va profil rasmini olamiz. Gmail, Drive, kontaktlar va boshqa ma’lumotlaringizga kirmaymiz.",
    "Telegram’dan identifikator, ism va profil rasmini olamiz. Telefon raqamingiz va yozishmalaringiz bizga berilmaydi.",
    "Bu ma’lumotlar faqat hisob ochish, sizni tanish, profilingizni to‘ldirish va xizmat xabarlarini yuborish uchun ishlatiladi. Ularni sotmaymiz, reklama uchun ishlatmaymiz va sun’iy intellektni o‘rgatishga bermaymiz.",
  ] },
  { title: "Nima uchun ishlatamiz", items: [
    "Xizmatni ko‘rsatish: hisob, mutolaa, hamjamiyat, suhbatlar va buyurtmalar.",
    "Xabar yuborish: parolni tiklash, buyurtma va bildirishnomalar.",
    "Xavfsizlikni ta’minlash va ilovani yaxshilash.",
  ] },
  { title: "Kimlar ko‘radi", items: [
    "<b>Boshqa foydalanuvchilar:</b> ismingiz, tahallusingiz, rasmingiz, ochiq postlaringiz, izohlaringiz va reytingdagi natijangiz.",
    "<b>Do‘kon:</b> siz buyurtma bergan do‘kon xodimlari buyurtma va yetkazish ma’lumotlarini ko‘radi.",
    "<b>Bir Ilm administratorlari:</b> xizmatni boshqarish va yordam berish uchun zarur ma’lumotlarni.",
    "<b>Texnik xizmatlar:</b> Google va Telegram (kirish, xabarlar), Resend (email yuborish), Google Gemini (faqat AI yordamchiga yozgan savolingiz). Sahifadagi YouTube, Instagram va Facebook videolari o‘z qoidalari bo‘yicha ishlaydi.",
    "Ma’lumotlaringizni sotmaymiz. Qonun talab qilgan holatdagina vakolatli organlarga berishimiz mumkin.",
  ] },
  { title: "Saqlash va cookie", items: [
    "Hisob ma’lumotlari hisobingiz mavjud bo‘lguncha saqlanadi. Zaxira nusxalarda biroz uzoqroq qolishi mumkin.",
    "Cookie faqat sizni tizimda ushlab turish va kirishni himoyalash uchun ishlatiladi. Reklama cookie’lari yo‘q. Sozlamalar va mutolaa jarayonining bir qismi brauzeringizda saqlanadi.",
  ] },
  { title: "Sizning huquqlaringiz", items: [
    "Profilingizni istalgan vaqtda tahrirlashingiz, postlaringizni o‘chirishingiz mumkin.",
    "Hisobingiz va ma’lumotlaringiz nusxasini olish, tuzatish yoki o‘chirishni so‘rashingiz mumkin. Buyurtma yozuvlari hisob-kitob uchun zarur muddatga qolishi mumkin.",
    "Google ruxsatini <a href=\"https://myaccount.google.com/connections\">Google hisobingiz sozlamalarida</a> bekor qilishingiz mumkin.",
  ] },
  { title: "Bog‘lanish", items: [
    "Savol yoki so‘rov uchun: hisobingizga kiring → <b>Profil → Murojaat va shikoyat</b>.",
    "Siyosat o‘zgarsa, shu sahifa va yuqoridagi sana yangilanadi.",
  ] },
];

const EN: Section[] = [
  { title: "What we collect", items: [
    "<b>Account:</b> name, username, email. Passwords are stored only as a salted hash.",
    "<b>Profile (optional):</b> photo, bio, profession, date of birth, gender. Date of birth and gender are not shown to other users.",
    "<b>Activity:</b> reading progress, notes, quiz results, posts, comments, reactions, uploaded images and videos, support requests.",
    "<b>Store:</b> name, phone, address, optional Telegram name, orders, messages with the store and payment receipt images you send. We do not ask for bank card numbers.",
    "<b>Live talks:</b> audio, video and screen are streamed to participants. A talk may be recorded; an on-screen indicator shows when it is.",
    "<b>Visit statistics:</b> sections opened, device type, browser, operating system and referring site. IP addresses are not stored in these statistics.",
    "<b>Security:</b> if an attack is detected, its source IP address is kept for up to 180 days.",
  ] },
  { title: "Google and Telegram sign-in", items: [
    "From Google we receive only your account identifier, name, email address and profile picture. We do not access Gmail, Drive, contacts or any other Google data.",
    "From Telegram we receive your identifier, name and profile picture, not your phone number or messages.",
    "We use this data only to create your account, recognise you, fill in your profile and send service messages. We do not sell it, use it for advertising or use it to train AI models.",
  ] },
  { title: "How we use data", items: [
    "To provide the service: accounts, reading, community, live talks and orders.",
    "To send password resets, order updates and notifications.",
    "To keep the service secure and improve it.",
  ] },
  { title: "Who can see it", items: [
    "<b>Other users:</b> your name, username, photo, public posts, comments and ranking.",
    "<b>Stores:</b> staff of a store you order from see the order and delivery details.",
    "<b>Bir Ilm administrators:</b> what is needed to run the service and help you.",
    "<b>Service providers:</b> Google and Telegram (sign-in, messages), Resend (email), Google Gemini (only the questions you type to the AI assistant). Embedded YouTube, Instagram and Facebook videos follow their own policies.",
    "We do not sell your data. We may disclose it to authorities only where the law requires.",
  ] },
  { title: "Retention and cookies", items: [
    "Account data is kept while your account exists and may remain in backups somewhat longer.",
    "Cookies are used only to keep you signed in and protect sign-in. There are no advertising cookies. Settings and some reading progress are stored in your browser.",
  ] },
  { title: "Your rights", items: [
    "You can edit your profile and delete your posts at any time.",
    "You can ask for a copy, correction or deletion of your account and data. Order records may be kept as long as needed for accounting.",
    "You can revoke Google access in your <a href=\"https://myaccount.google.com/connections\">Google account settings</a>.",
  ] },
  { title: "Contact", items: [
    "For questions or requests, sign in and open <b>Profil → Murojaat va shikoyat</b> (Profile → Requests and complaints).",
    "If this policy changes, this page and the date above will be updated.",
  ] },
];

const render = (sections: Section[]) =>
  sections.map(({ title, items }) => `<h2>${title}</h2><ul>${items.map((item) => `<li>${item}</li>`).join("")}</ul>`).join("");

const page = `<!doctype html>
<html lang="uz">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Maxfiylik siyosati — Bir Ilm</title>
<meta name="description" content="Bir Ilm qanday ma’lumot oladi, nima uchun ishlatadi va uni qanday o‘chirish mumkin. Privacy policy.">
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
</style>
</head>
<body>
<main>
<nav><a class="home" href="/"><img src="/assets/bir-ilm-mark.webp" alt="" width="40" height="40">Bir Ilm</a><a href="#en">English</a></nav>
<article>
<h1>Maxfiylik siyosati</h1>
<p class="date">Yangilangan: ${UPDATED}</p>
<p>Bir Ilm (birilm.uz) — kitobxonlar jamoasining sayti va ilovasi. Bu yerda qanday ma’lumot olishimiz va uni qanday ishlatishimiz yozilgan.</p>
${render(UZ)}
</article>
<article id="en" lang="en">
<h1>Privacy policy</h1>
<p class="date">Last updated: ${UPDATED}</p>
<p>Bir Ilm (birilm.uz) is a website and app for a community of readers. This page explains what data we collect and how we use it.</p>
${render(EN)}
</article>
</main>
</body>
</html>`;

export const GET = () =>
  new Response(page, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
