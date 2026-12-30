# Android va iOS ilovasi (Capacitor)

Bitta kod bazasi, bitta UI, bitta backend. Android va iOS ilovasi **aynan
o'sha** `app/page.tsx` ni ko'rsatadi — mobil ko'rinish ilovaga hech qanday
o'zgarishsiz chiqadi.

## 1. Qanday ishlaydi

```
app/page.tsx  ──┬── vinext build ──→ Cloudflare Worker ──→ web (birilm.uz)
   (bitta UI)   │
                └── vite.mobile.config.ts ──→ mobile/dist ──┬─→ android/  (APK / AAB)
                                              (statik)      └─→ ios/      (IPA)
                                                              │
                                                              └─→ HTTPS ──→ o'sha backend
                                                                            /api/v1
```

Native ilova ichida server yo'q: u `mobile/dist` dagi statik fayllarni
telefon xotirasidan ko'taradi va ma'lumotni internetdagi serverdan oladi.
Shu sababli web, Android va iOS **bitta ma'lumotlar bazasi** bilan ishlaydi.

## 2. Papkalar

| Yo'l | Nima |
| --- | --- |
| `mobile/index.html` | Native qobiqning HTML sahifasi (`app/layout.tsx` o'rnida) |
| `mobile/main.tsx` | Kirish nuqtasi: `app/page.tsx` ni render qiladi |
| `mobile/entry.css` | `app/layout.tsx` dagi AYNAN o'sha CSS ro'yxati (`tests/mobile-shell.mjs` tekshiradi) |
| `mobile/native.css` | Faqat telefon uchun tuzatishlar (safe-area, tap highlight) |
| `mobile/native-shell.ts` | Status bar, splash, Android "orqaga" tugmasi |
| `mobile/native-storage.ts` | Tokenni qurilmada saqlash |
| `mobile/native-talk.ts` | Jonli suhbat: ekran ulashish va fonda ishlash (`LiveTalkPlugin.kt`) |
| `mobile/api-bridge.ts` | Nisbiy `/api/...` so'rovlarini serverga yo'naltiradi |
| `mobile/shims/next-image.tsx` | `next/image` o'rnini bosuvchi |
| `vite.mobile.config.ts` | Mobil build sozlamasi |
| `capacitor.config.ts` | Ilova nomi, ID, plaginlar |
| `android/`, `ios/` | Native loyihalar (Capacitor yaratgan) |

`vite.config.ts` va `next.config.ts` ga TEGILMAGAN — web build avvalgidek.

## 3. Ishga tushirish

### Build va sinxronlash

```bash
NEXT_PUBLIC_API_BASE_URL=https://birilm.uz npm run build:mobile
npm run cap:sync
```

`build:mobile` — `mobile/dist` ni yasaydi, `cap:sync` — uni `android/` va
`ios/` ichiga ko'chiradi va plaginlarni yangilaydi.

> `NEXT_PUBLIC_API_BASE_URL` **majburiy**. U bo'lmasa build to'xtaydi, chunki
> ilova qaysi serverga murojaat qilishini bilmaydi.

### Android

```bash
npm run cap:android
```

Android Studio ochiladi. U yerdan qurilmaga o'rnatish yoki AAB yig'ish mumkin.
Kerak: Android Studio va JDK 21. Ilova ID: `uz.birilm.app`, minSdk 24.

### APK'ni buyruq satridan yig'ish

Android SDK (platform 36) va JDK 21 o'rnatilgan, `ANDROID_HOME` ko'rsatilgan bo'lsin. `cap:sync` dan keyin:

```bash
cd android && ./gradlew assembleDebug
```

Natija: `android/app/build/outputs/apk/debug/app-debug.apk` — telefonga to'g'ridan-to'g'ri o'rnatiladi (sinov uchun).
Bu APK shu kompyuterning sinov kaliti bilan imzolanadi: boshqa kompyuterda yig'ilgan yangisini o'rnatishdan oldin
eskisini o'chirish kerak. Play Market uchun alohida yuklash kaliti ishlatiladi: docs/play-market/README.md.

### iOS

```bash
npm run cap:ios
```

Xcode ochiladi. **iOS ilovasini yig'ish faqat macOS'da mumkin** — loyiha
papkasi Windows'da ham yaratildi, lekin qurish uchun Mac kerak bo'ladi.

### Brauzerda tekshirish

```bash
npm run dev:mobile
```

Native plaginlarsiz, lekin qobiq bilan bir xil bundle — tez tekshirish uchun.

## 4. Server tomonida nima qilish kerak

Serverga joylashtirgandan keyin ilova domenini CORS ro'yxatiga qo'shish
shart emas: `capacitor://localhost`, `https://localhost` va `http://localhost`
allaqachon ruxsat etilgan (`server/http/cors.ts`). Boshqa domen kerak bo'lsa:

```
ALLOWED_ORIGINS=https://app.bir-ilm.uz,https://admin.bir-ilm.uz
```

CORS faqat `/api` ga emas, token talab qiladigan media'ga ham kerak (`/media/store-chat/...`). `<img>` token
yubormaydi, shuning uchun himoyalangan rasm `useProtectedImage` (`lib/api/protected-image.ts`) orqali ko'rsatiladi.
`defineRoute` siz yozilgan yoki yangi yo'lda `OPTIONS` ham eksport qilinsin — aks holda ilovada so'rov bloklanadi.

Chat va jonli suhbat `wss://<domen>/live-ws` ga ulanadi (nginx uni `bir-ilm-ws` ga uzatadi).

### Android ruxsatlari

`RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS`, `CAMERA` — jonli suhbatda so'z olgan qatnashchi uchun; birinchi
foydalanishda so'raladi. `FOREGROUND_SERVICE_*` — suhbat fonda davom etishi va ekran ulashish; `POST_NOTIFICATIONS` —
shu paytdagi bildirishnoma (rad etilsa ham ulashish ishlaydi). Push-bildirishnoma ulanmagan: ilova yopiq turganda yangi xabar haqida xabar kelmaydi.

### Ekran ulashish

Android WebView'da `getDisplayMedia` yo'q, shuning uchun ekranni native plagin uzatadi:

1. UI (`lib/api/live-media.ts`) `bir-ilm-ws` dan `screen` xabari bilan ruxsat so'raydi. Server uni faqat so'z berilgan
   qatnashchiga beradi: 2 daqiqalik, faqat ekran uzatadigan token, nomi — `<userId>::screen`.
2. `LiveTalkPlugin.kt` tizim ruxsat oynasini ochadi, `ScreenShare.kt` LiveKit xonasiga shu token bilan alohida ulanadi. Ovoz, kamera
   va qolgan hammasi WebView'da qoladi.
3. So'z olinsa, qatnashchi chiqarilsa yoki suhbat tugasa server `::screen` ulanishini ham yopadi.

`LiveTalkService.kt` — suhbat davomida ishlaydigan foreground xizmat: usiz ilova fonga o'tsa mikrofon o'chadi.
LiveKit kutubxonasi har protsessor turi uchun native fayl qo'shadi, APK faqat ARM uchun yig'iladi; x86 emulyator uchun:

```bash
cd android && ./gradlew assembleDebug -PbirIlmAbis=x86_64
```

## 5. Identifikatsiya

Webda cookie ishlaydi, lekin native ilovada cookie **cross-site yuborilmaydi**.
Shuning uchun ilova tokenni o'zi saqlaydi va har so'rovga qo'shadi:

```
POST /api/v1/auth/session   { platform: "android", wantToken: true }
   → { token: "…" }   → Capacitor Preferences da saqlanadi
GET  /api/social            Authorization: Bearer <token>
```

Ikkala usul ham bir xil `reader_<sha256(token)>` beradi — ya'ni foydalanuvchi
telefonda yozgan postini webda ham ko'radi. Buni `tests/api-v1.mjs` tekshiradi.

### Eski API bilan moslik

Mavjud UI hali `/api/social` va `/api/app-state` ni chaqiradi. Ular ham endi
Bearer tokenni va native originlarni qabul qiladi, shuning uchun **UI kodini
o'zgartirmasdan** ilova ishlaydi. `mobile/api-bridge.ts` nisbiy manzillarni
serverga yo'naltiradi va tokenni qo'shadi.

UI `lib/api` klientiga o'tkazilgandan keyin bu ko'prik keraksiz bo'ladi —
klient to'liq manzilni o'zi quradi.

## 6. Telefon ekraniga moslashish

`mobile/native.css` quyidagilarni hal qiladi:

- **Safe area** — "tirqish" (notch) va pastki chiziq ostida kontent qolmaydi
  (`env(safe-area-inset-*)`).
- **Tap highlight** — bosganda ko'k quti chiqmaydi.
- **Matn tanlash** — tugma va navigatsiyada uzoq bosish menyu ochmaydi.
- **Kirish maydonlari** — `font-size: max(16px, 1em)`, aks holda iOS fokusda
  sahifani kattalashtirib yuboradi.

UI dizayni bu yerda o'zgartirilmaydi. Mobil ko'rinish `app/*.css` da qanday
bo'lsa, ilovada ham shunday.

## 7. Android "orqaga" tugmasi

Qobiq `bir-ilm:back` hodisasini tarqatadi. UI uni tinglab, o'z ichki
navigatsiyasini orqaga qaytarishi mumkin:

```ts
useEffect(() => {
  const onBack = (event: Event) => {
    if (screen !== "home") {
      event.preventDefault();   // ilovadan chiqishni to'xtatadi
      setScreen("home");
    }
  };
  window.addEventListener("bir-ilm:back", onBack);
  return () => window.removeEventListener("bir-ilm:back", onBack);
}, [screen]);
```

Hech kim ushlamasa qobiq navbat bilan: ochiq oyna yoki menyuni yopadi → ekrandagi «Orqaga» tugmasini bosadi
(jonli suhbatda — kichraytiradi) → bosh ekranda ikki marta bosilganda ilovadan chiqadi. Shuning uchun yangi
ichki ekranda `aria-label="Orqaga"` li tugma bo'lishi kifoya.

## 8. Ikonka va splash ekran

`@capacitor/assets` o'rnatilgan. Manba rasmlarni tayyorlab:

```
assets/icon.png          1024×1024
assets/splash.png        2732×2732
```

so'ng:

```bash
npx capacitor-assets generate
```

## 9. Havolalar ilovada ochilishi va ulashish

`birilm.uz/p/…` (post), `birilm.uz/q/…` (viktorina), `birilm.uz/s/…` (suhbatga taklif) va `birilm.uz/biz` («Biz haqimizda») havolalari brauzer o'rniga ilovada ochiladi (Android App Links):

- `AndroidManifest.xml` — `autoVerify` filtri; `mobile/app-links.ts` havolani qabul qiladi, `lib/app-link.ts` o'qiydi.
- `app/.well-known/assetlinks.json/route.ts` — server APK imzosining SHA-256 izini e'lon qiladi. Android uni ilova
  **o'rnatilayotganda** tekshiradi: avval server chiqariladi, keyin APK o'rnatiladi. Imzo kaliti almashsa, yangi izni qo'shing:

```bash
apksigner verify --print-certs app.apk
```

Tasdiqlanganini telefonda ko'rish: Sozlamalar → Ilovalar → Bir Ilm → «Birlamchi ochish» (Open by default).

Android WebView'da `navigator.share` yo'q — uni `mobile/native-share.ts` tizim oynasi orqali qo'shadi. UI'da oddiy
`navigator.share({ files, text })` yoziladi, u saytda ham, ilovada ham bir xil ishlaydi.

## 10. Qolgan ishlar

- [ ] iOS'da ekran ulashish (Broadcast Upload Extension kerak)
- [ ] Push-bildirishnomalar (FCM): ilova yopiq turganda yangi xabar
- [ ] Play Console hisobi va birinchi yuklash (docs/play-market/README.md)
- [ ] Apple Developer hisobi va iOS'da yig'ish (macOS kerak)
- [ ] UI'ni `lib/api` klientiga ko'chirish (keyin `api-bridge.ts` olib tashlanadi)
- [ ] Tokenni Keychain / EncryptedSharedPreferences ga o'tkazish
