/**
 * birilm.uz/privacy — ommaviy maxfiylik siyosati (Google OAuth sozlamasi ham shu havolani so'raydi).
 * Ilova yuklanmasdan, JavaScript'siz ochiladi. Yangi turdagi ma'lumot yig'ila boshlasa yoki yangi tashqi
 * xizmat ulansa, ikkala til matnini va `UPDATED`ni ham yangilang.
 */
import { legalPage, type Section } from "../legal-page";

const UPDATED = "2026-12-30";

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
    "Hisobingizni o‘zingiz butunlay o‘chirasiz: <b>Profil → Menyu → Hisobni o‘chirish</b> yoki <a href=\"/delete-account\">birilm.uz/delete-account</a>. Nima o‘chishi va nima qolishi shu sahifada yozilgan.",
    "Ma’lumotlaringiz nusxasini olish yoki tuzatishni so‘rashingiz mumkin. Buyurtma yozuvlari hisob-kitob uchun zarur muddatga qolishi mumkin.",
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
    "You can permanently delete your account yourself: <b>Profil → Menyu → Hisobni o‘chirish</b> (Delete account) or <a href=\"/delete-account#en\">birilm.uz/delete-account</a>, which lists what is deleted and what is kept.",
    "You can ask for a copy or correction of your data. Order records may be kept as long as needed for accounting.",
    "You can revoke Google access in your <a href=\"https://myaccount.google.com/connections\">Google account settings</a>.",
  ] },
  { title: "Contact", items: [
    "For questions or requests, sign in and open <b>Profil → Murojaat va shikoyat</b> (Profile → Requests and complaints).",
    "If this policy changes, this page and the date above will be updated.",
  ] },
];

const page = legalPage({
  title: "Maxfiylik siyosati",
  titleEn: "Privacy policy",
  description: "Bir Ilm qanday ma’lumot oladi, nima uchun ishlatadi va uni qanday o‘chirish mumkin. Privacy policy.",
  updated: UPDATED,
  intro: "Bir Ilm (birilm.uz) — kitobxonlar jamoasining sayti va ilovasi. Bu yerda qanday ma’lumot olishimiz va uni qanday ishlatishimiz yozilgan.",
  introEn: "Bir Ilm (birilm.uz) is a website and app for a community of readers. This page explains what data we collect and how we use it.",
  uz: UZ,
  en: EN,
});

export const GET = page;
