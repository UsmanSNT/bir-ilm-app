/**
 * Android / iOS qobig'ining kirish nuqtasi.
 *
 * MUHIM: bu yerda UI qayta yozilmaydi. `app/page.tsx` — webdagi AYNAN o'sha
 * sahifa — to'g'ridan-to'g'ri render qilinadi. Shu sababli mobil ko'rinish
 * ilovaga hech qanday o'zgarishsiz chiqadi, va UI'ga kiritilgan har qanday
 * tuzatish ikkala platformaga birdan tegadi.
 *
 * Bu fayl faqat uchta narsani qiladi:
 *   1. `app/layout.tsx` qiladigan ishni takrorlaydi (CSS va ildiz element).
 *   2. Tarmoq so'rovlarini serverga yo'naltiradi va token bilan imzolaydi.
 *   3. Native qobiqni sozlaydi (status bar, orqaga tugmasi, splash).
 */
import { createRoot } from "react-dom/client";

// `app/layout.tsx` dagi shriftlar, o'sha tartibda.
import "@fontsource-variable/fraunces";
import "@fontsource-variable/fraunces/wght-italic.css";
import "@fontsource-variable/caveat";
import "@fontsource-variable/manrope";
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource/instrument-serif";
import "./entry.css";

import KeyboardWatch from "@/app/keyboard-watch";
import Page from "@/app/page";
import { configureApiClient } from "@/lib/api";
import { installApiBridge } from "./api-bridge";
import { listenAppLinks, openLaunchLink } from "./app-links";
import { installNativeShare } from "./native-share";
import { capacitorStorage } from "./native-storage";
import { setupNativeAuth } from "./native-auth";
import { isNative, setupNativeShell } from "./native-shell";
import { setupNativeTalk } from "./native-talk";
import { playIntro } from "./intro";

const container = document.getElementById("root");
if (!container) throw new Error("#root elementi topilmadi.");

if (isNative()) {
  // Umumiy API klientini tokenni xavfsiz saqlovga yozadigan qilib sozlaymiz.
  // Bu birinchi bo'lishi kerak: ko'prik ham, UI ham shu nusxadan foydalanadi.
  configureApiClient({ storage: capacitorStorage() });

  // Ko'prikni render'dan OLDIN o'rnatamiz, aks holda komponentlar
  // ulanishida yuboriladigan birinchi so'rovlar ushlanmay qoladi.
  installApiBridge();

  // Google/Telegram telefon brauzerida ochiladi va `uz.birilm.app://auth` orqali qaytadi.
  setupNativeAuth(capacitorStorage());

  installNativeShare();
  setupNativeTalk();
  listenAppLinks();
  // Ilova ulashilgan havola bilan ochilgan bo'lsa, sahifa birinchi renderdayoq o'sha postni ochadi.
  await openLaunchLink();
}

createRoot(container).render(
  <>
    <Page />
    {/* `app/layout.tsx` dagi kabi: klaviatura ochilganda pastki menyu yashirinadi. */}
    <KeyboardWatch />
  </>,
);

// Render boshlangandan keyin qobiqni sozlaymiz, shunda splash ekran
// bo'sh sahifa ustida emas, tayyor UI ustida yopiladi. Ochilish animatsiyasi
// native splash yopilgach boshlanadi (bir xil fon — o'tish sezilmaydi).
void setupNativeShell().finally(playIntro);
