# Google Play'ga chiqarish

Play Console'ga ko'chirib qo'yiladigan matnlar va savollarga javoblar. Ilovada yangi ma'lumot yig'ila boshlasa yoki
yangi ruxsat qo'shilsa, shu fayl, `/privacy` va Play Console'dagi javoblar birga yangilanadi.

## 1. Tartib

1. [play.google.com/console](https://play.google.com/console) da hisob oching: bir martalik 25 $, shaxsni tasdiqlash.
   **Personal** hisobda ommaga chiqarishdan oldin yopiq sinov shart: kamida 12 kishi 14 kun uzluksiz sinovda turadi.
   **Organization** hisobga D-U-N-S raqami kerak.
2. **Create app**: nomi `Bir Ilm`, App, Free.
3. **Test and release → Testing → Internal testing**: `BirIlm-1.10.aab` ni yuklang, Play App Signing'ga rozi bo'ling.
4. **App signing** sahifasidan *App signing key certificate* ning **SHA-256** izini oling va
   `app/.well-known/assetlinks.json/route.ts` ro'yxatiga qo'shing (izni yashirish shart emas). Aks holda Play'dan
   o'rnatilgan ilovada `birilm.uz` havolalari brauzerda ochiladi.
5. Quyidagi matn va javoblarni kiriting, so'ng **Closed testing**, keyin **Apply for production**.

Eski usulda (APK bilan) o'rnatilgan ilova boshqa kalitda: Play versiyasini o'rnatishdan oldin uni o'chirish kerak.
Hisobdagi ma'lumotlar serverda, qayta kirganda qaytadi.

Donat (karta, Click, Payme) Android ilovada ko'rsatilmaydi (`donationHidden`, `app/donation.tsx`), saytda qoladi.

## 2. Do'kon sahifasi

- **App name:** Bir Ilm
- **Category:** Books & Reference
- **Icon:** `public/assets/icon-512.png` · **Feature graphic:** `docs/play-market/muqova-1024x500.png`
- **Phone screenshots:** kamida 2 ta, yaxshisi 4–8 ta, haqiqiy ilovadan (Bosh sahifa, Gurung, Suhbat, Javon, Do'kon,
  Viktorina). Begona odamlarning ismi, rasmi va yozishmasi ko'rinmasin.
- **Privacy policy:** https://birilm.uz/privacy

Tillar ro'yxatida o'zbekcha bo'lmasa, asosiy til English bo'ladi va matn boshida o'zbekcha qisqacha turadi.

**Short description (uz):** Haftada bir kitob: mutolaa, jonli suhbatlar, viktorina va kitob do‘koni

**Full description (uz):**

> Bir Ilm — o‘zbek kitobxonlari jamoasi. Har hafta bitta kitob tanlaymiz, birga o‘qiymiz va jonli suhbatda muhokama qilamiz.
>
> Ilovada nima bor:
> • Hafta kitobi va shaxsiy javon: o‘qigan sahifangizni belgilang, kunlik odatni saqlang
> • Elektron va audio kitoblar
> • Jonli suhbatlar: tinglang, qo‘l ko‘taring, fikringizni ovozda ayting
> • Gurung: post, iqtibos kartasi va rasmlar ulashing
> • Viktorinalar: yakka yoki jamoa bo‘lib bilimingizni sinang
> • Kitob do‘koni: bosma kitoblarga buyurtma bering, do‘kon bilan yozishing
>
> Bir hafta. Bir kitob. Bir qadam oldinga.

**Short description (en):** Read one book a week: live talks, quizzes and a community of Uzbek readers

**Full description (en):**

> Bir Ilm is a community of Uzbek readers. Every week we choose one book, read it together and discuss it in a live talk. The app is in Uzbek.
>
> What you can do:
> • Follow the book of the week, keep a shelf and track your pages and reading streak
> • Read e-books and listen to audiobooks
> • Join live audio talks: listen, raise your hand and speak
> • Share posts, quote cards and photos with other readers
> • Play book quizzes alone or as a team
> • Order printed books from stores and chat with them
>
> One week. One book. One step forward.

## 3. App content

| Bo'lim | Javob |
|---|---|
| Ads | Yo'q |
| App access | Ba'zi bo'limlar hisob talab qiladi. Tekshiruvchi uchun alohida sinov hisobi oching (oddiy foydalanuvchi, ikki bosqichli himoyasiz) va ism/parolini shu yerga kiriting |
| Target audience | 13 yoshdan katta. Bolalarga mo'ljallanmagan |
| Content rating | Kategoriya: Social / Communication. Foydalanuvchilar o'zaro yozishadi va ovozda gaplashadi — **ha**; kontent ulashadi — **ha**; shikoyat, bloklash va moderatsiya bor — **ha**; joylashuv ulashiladi — **yo'q**; raqamli xarid — **yo'q** (faqat bosma kitob) |
| News, Government, Financial, Health | Yo'q |
| Account deletion URL | https://birilm.uz/delete-account |

### Data safety

Ma'lumot yig'iladi — **ha**. Uzatishda shifrlanadi — **ha** (HTTPS). O'chirishni so'rash mumkin — **ha**. Boshqalarga
sotilmaydi va reklama uchun berilmaydi. Texnik xizmatlar (Resend, Telegram, Google) bizning topshirig'imiz bilan ishlaydi.

| Turi | Majburiymi | Maqsad |
|---|---|---|
| Name, Email address, User IDs | Hisob uchun | App functionality, Account management |
| Phone number, Address | Ixtiyoriy (faqat buyurtmada) | App functionality |
| Other personal info (tug'ilgan sana, jins, kasb) | Ixtiyoriy | App functionality |
| Purchase history (kitob buyurtmalari) | Ixtiyoriy | App functionality |
| Photos, Videos | Ixtiyoriy (post, avatar, to'lov cheki) | App functionality |
| Voice or sound recordings | Ixtiyoriy (jonli suhbat, yozib olinishi mumkin) | App functionality |
| Other in-app messages (do'kon chati) | Ixtiyoriy | App functionality |
| Other user-generated content (post, izoh, sharh) | Ixtiyoriy | App functionality |
| App interactions (ochilgan bo'limlar) | Majburiy | Analytics |

### Foreground service

Har turi uchun izoh va qisqa video havolasi (YouTube, unlisted) kerak. Bitta video uchalasini ko'rsatsa bo'ladi: suhbatga
kirish → mikrofonni yoqish → ilovani yopib, ovoz davom etayotganini ko'rsatish → qaytib, ekranni ulashish.

- **Microphone** — *The user joins a live talk and turns on the microphone. The service keeps their voice in the talk while the app is in the background. If interrupted, other participants stop hearing the speaker.*
- **Media playback** — *The user joins a live talk to listen. The service keeps the talk audio playing in the background with a visible notification. If interrupted, the user misses the live conversation.*
- **Media projection** — *The user taps "share screen" in a live talk and confirms the system dialog. The service streams the screen to participants until the user stops it.*

## 4. Yangi versiya yig'ish

Yuklash kaliti (`bir-ilm-upload.jks` va `key.properties`) repoda yo'q. Ikkalasini `android/` papkasiga qo'ying,
`android/app/build.gradle` da `versionCode` ni oshiring (Play har safar kattarog'ini talab qiladi), so'ng:

```bash
NEXT_PUBLIC_API_BASE_URL=https://birilm.uz npm run build:mobile
npx cap sync android
cd android && ./gradlew bundleRelease
```

Natija: `android/app/build/outputs/bundle/release/app-release.aab`. Kalit yo'qolsa, Play Console → App signing →
**Request upload key reset** orqali yangisi qo'yiladi: ilovaning asosiy kaliti Google'da saqlanadi.
