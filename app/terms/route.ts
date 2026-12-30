/** birilm.uz/terms — foydalanish shartlari (hamjamiyat qoidalari). Ro'yxatdan o'tish oynasi shu sahifaga havola beradi. */
import { legalPage, type Section } from "../legal-page";

const UZ: Section[] = [
  { title: "Hisob", items: [
    "Hisobingiz va parolingiz xavfsizligi uchun o‘zingiz javob berasiz. Boshqa odam nomidan hisob ochmang.",
    "Hisobni istalgan vaqtda <a href=\"/delete-account\">o‘chirishingiz</a> mumkin.",
  ] },
  { title: "Nima mumkin emas", items: [
    "Haqorat, tahdid, kamsitish, nafrat uyg‘otish va boshqalarni ta’qib qilish.",
    "Behayo yoki zo‘ravonlik tasvirlangan kontent, bolalarga zarar yetkazadigan har qanday narsa.",
    "Spam, firibgarlik, yolg‘on ma’lumot va qonunga zid harakatlarga chaqirish.",
    "Boshqalarning shaxsiy ma’lumotini yoki mualliflik huquqi bilan himoyalangan asarini ruxsatsiz joylash.",
    "Xizmat ishiga xalaqit berish yoki himoyani chetlab o‘tishga urinish.",
  ] },
  { title: "Nazorat", items: [
    "Post, izoh, sharh va suhbat qatnashchisi ustidan <b>Shikoyat</b> tugmasi orqali xabar bering, kitobxonni bloklashingiz ham mumkin.",
    "Moderatorlar qoidani buzgan kontentni o‘chiradi, suhbatdan chiqaradi. Adminlar hisobni bloklashi mumkin.",
  ] },
  { title: "Siz joylagan kontent", items: [
    "Yozganlaringiz va yuklaganlaringiz sizniki. Ularni Bir Ilm’da ko‘rsatishimizga ruxsat berasiz.",
    "Jonli suhbat yozib olinishi va keyin Bir Ilm’da joylanishi mumkin; yozuv ketayotgani ekranda ko‘rinadi.",
  ] },
  { title: "Do‘kon", items: [
    "Kitobni do‘konlar sotadi. Narx, yetkazish va qaytarish shartlari uchun buyurtma olgan do‘kon javob beradi.",
  ] },
  { title: "Boshqa", items: [
    "Shartlar o‘zgarsa, shu sahifa va yuqoridagi sana yangilanadi.",
    "Savollar uchun: <b>Profil → Menyu → Murojaat va shikoyat</b>. Ma’lumotlaringiz haqida: <a href=\"/privacy\">maxfiylik siyosati</a>.",
  ] },
];

const EN: Section[] = [
  { title: "Your account", items: [
    "You are responsible for keeping your account and password safe. Do not open an account in someone else’s name.",
    "You can <a href=\"/delete-account#en\">delete your account</a> at any time.",
  ] },
  { title: "What is not allowed", items: [
    "Insults, threats, discrimination, hate speech and harassment.",
    "Sexually explicit or violent content, and anything that harms children.",
    "Spam, fraud, false information and calls for illegal activity.",
    "Posting other people’s personal data or copyrighted work without permission.",
    "Disrupting the service or trying to bypass its security.",
  ] },
  { title: "Moderation", items: [
    "Report a post, comment, review or talk participant with the <b>Shikoyat</b> (Report) button. You can also block a reader.",
    "Moderators remove content that breaks these rules and can remove people from talks. Administrators can block accounts.",
  ] },
  { title: "Your content", items: [
    "What you write and upload remains yours. You allow us to show it on Bir Ilm.",
    "Live talks may be recorded and later published on Bir Ilm; an on-screen indicator shows when recording is on.",
  ] },
  { title: "Store", items: [
    "Books are sold by stores. The store that accepts your order is responsible for its price, delivery and returns.",
  ] },
  { title: "Other", items: [
    "If these terms change, this page and the date above will be updated.",
    "Questions: <b>Profil → Menyu → Murojaat va shikoyat</b>. About your data: <a href=\"/privacy#en\">privacy policy</a>.",
  ] },
];

export const GET = legalPage({
  title: "Foydalanish shartlari",
  titleEn: "Terms of use",
  description: "Bir Ilm sayti va ilovasidan foydalanish shartlari. Terms of use.",
  updated: "2026-12-30",
  intro: "Bir Ilm (birilm.uz) sayti yoki ilovasidan foydalansangiz, quyidagi shartlarga rozi bo‘lasiz.",
  introEn: "By using the Bir Ilm (birilm.uz) website or app you agree to these terms.",
  uz: UZ,
  en: EN,
});
