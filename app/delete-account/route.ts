/** birilm.uz/delete-account — hisobni o'chirish yo'riqnomasi. Google Play «Data safety» shaklida shu havola so'raladi. */
import { legalPage, type Section } from "../legal-page";

const UZ: Section[] = [
  { title: "Qanday o‘chiriladi", items: [
    "Pastdagi tugmani bosing va hisobingizga kiring.",
    "<b>Profil → Menyu → Hisobni o‘chirish</b> bo‘limini oching (ilovada ham shu yo‘l).",
    "Katakni belgilab, <b>Hisobni o‘chirish</b> tugmasini bosing. Parolingiz bo‘lsa, u ham so‘raladi.",
    "Hisob darhol o‘chadi. Uni tiklab bo‘lmaydi.",
  ] },
  { title: "Nima o‘chadi", items: [
    "Ism, tahallus, email, rasm va profil ma’lumotlari, Google va Telegram bog‘lanishi.",
    "Postlar, izohlar, sharhlar, reaksiyalar, yuklangan rasm va videolar, obunalar.",
    "Mutolaa jarayoni, eslatmalar, viktorina natijalari, suhbatdagi izohlar, murojaatlar.",
    "Do‘kon profili, manzillar, savat va do‘kon bilan yozishma.",
  ] },
  { title: "Nima qoladi", items: [
    "Buyurtmaning kitobi, narxi va holati — do‘kon hisob-kitobi uchun, ismingiz va manzilingizsiz.",
    "Yakunlanmagan buyurtma bo‘lsa, uning ismi, telefoni, manzili va yozishmasi buyurtma yakunlangach o‘chadi.",
    "Siz qatnashgan ochiq suhbatlarning yozuvi suhbatniki bo‘lib qoladi. Undan ovozingizni olib tashlashni so‘rasangiz, hisobni o‘chirishdan oldin <b>Murojaat va shikoyat</b> orqali yozing.",
    "Zaxira nusxalarda ma’lumot biroz uzoqroq qolishi mumkin.",
  ] },
];

const EN: Section[] = [
  { title: "How to delete your Bir Ilm account", items: [
    "Press the button below and sign in to your account.",
    "Open <b>Profil → Menyu → Hisobni o‘chirish</b> (Profile → Menu → Delete account). The path is the same in the app.",
    "Tick the box and press <b>Hisobni o‘chirish</b>. If your account has a password, you will be asked for it.",
    "The account is deleted immediately and cannot be restored.",
  ] },
  { title: "What is deleted", items: [
    "Name, username, email, photo and profile details, linked Google and Telegram accounts.",
    "Posts, comments, reviews, reactions, uploaded images and videos, follows.",
    "Reading progress, notes, quiz results, live talk comments, support requests.",
    "Store profile, addresses, cart and messages with stores.",
  ] },
  { title: "What is kept", items: [
    "The books, price and status of past orders, without your name or address, for store accounting.",
    "If an order is still open, its name, phone, address and messages are deleted once the order is completed.",
    "Recordings of public talks you took part in remain part of the talk. To ask for your voice to be removed, write through <b>Murojaat va shikoyat</b> (Requests and complaints) before deleting the account.",
    "Data may remain in backups somewhat longer.",
  ] },
];

export const GET = legalPage({
  title: "Hisobni o‘chirish",
  titleEn: "Delete your account",
  description: "Bir Ilm hisobini va ma’lumotlarini butunlay o‘chirish. Delete your Bir Ilm account and data.",
  updated: "2026-12-30",
  intro: "Bir Ilm (birilm.uz) sayti va ilovasidagi hisobingizni istalgan vaqtda o‘zingiz o‘chirishingiz mumkin.",
  introEn: "You can delete your account on the Bir Ilm (birilm.uz) website and app yourself at any time.",
  uz: UZ,
  en: EN,
  action: { href: "/?delete-account", label: "Hisobni o‘chirishga o‘tish", labelEn: "Go to account deletion" },
});
