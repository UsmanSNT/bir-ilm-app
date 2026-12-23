# Kanvert sahifasi (`/kanvert`)

Bir Ilm ilovasiga bog'lanmagan, mustaqil statik sahifa: 3D kanvert → qo'lyozma xat → zarralardan yig'iladigan rasm.
Mobil ilova paketiga kirmaydi (`vite.mobile.config.ts`).

- **Matn:** `public/kanvert/index.html` dagi `<article id="letter">`; `data-to` — kanvert ustidagi ism.
  Matn uzun bo'lsa, harflar o'zi kichrayadi.
- **Manzil:** `app/kanvert/route.ts` `index.html` ni `/kanvert` da beradi, qolgan fayllar `public/kanvert` dan yuklanadi.

## Shaxsiy rasm

`public/kanvert/shaxsiy/` git'ga kirmaydi (repo ochiq). Fayllar serverga qo'lda qo'yiladi va `pnpm build` ularni
`dist/client` ga ko'chiradi, ya'ni avval fayl, keyin deploy:

| Fayl | Vazifasi |
| --- | --- |
| `rasm.jpg` | Rasmning o'zi. Bo'lmasa, zarralar atirgulga yig'iladi. |
| `relyef.png` | Ixtiyoriy. R — chuqurlik (0 orqada, 255 oldinda), G — zich zarra (yuz, qo'l), B — orqasidan fon ko'rinadigan joy. |
| `fon.jpg` | Ixtiyoriy. Odamlarsiz fon, aylantirganda ortidagi bo'shliqni to'ldiradi. |

## three.js nusxasi

`public/kanvert/vendor/three.js` — three.js 0.188.0 (MIT) dan faqat kerakli eksportlar. Qayta yig'ish, alohida bo'sh papkada:

    npm i three@0.188.0 esbuild
    # entry.js: export { WebGLRenderer, ... } from "three";  — ro'yxat three.js oxiridagi export{} da
    npx esbuild entry.js --bundle --minify --format=esm --target=es2020 --legal-comments=none --outfile=three.js

Shrift: La Belle Aurore (SIL OFL, `fonts/OFL.txt`).
