// Avval yuklangan katta rasmlarni kichraytiradi. Fayl nomi va turi o'zgarmaydi, bazaga tegilmaydi.
//
//   BIR_ILM_MEDIA_DIR=/var/lib/bir-ilm/media node scripts/shrink-media.mjs           # faqat ko'rsatadi
//   BIR_ILM_MEDIA_DIR=/var/lib/bir-ilm/media node scripts/shrink-media.mjs --apply   # kichraytiradi
//
// Asl nusxalar media papkasi yonidagi `media-originals-<sana>` ga ko'chiriladi. Do'kon (muqova, banner, chat
// va cheklar) ham kiradi. Sifat o'lchanadi: ko'zga tashlanadigan farq bo'lsa, rasm yo'qotishsiz saqlanadi yoki o'zgarmaydi.
import { chown, cp, mkdir, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

const FOLDERS = { books: 1200, quiz: 1600, banners: 2000, team: 900, profile: 1600, posts: 2560, "store-chat": 2000 };
const MIN_BYTES = 500 * 1024;

const root = process.env.BIR_ILM_MEDIA_DIR?.trim();
const apply = process.argv.includes("--apply");
if (!root) {
  console.error("BIR_ILM_MEDIA_DIR ko'rsatilmagan (media papkasi yo'li).");
  process.exit(1);
}

/** sharp loyihaning o'z kutubxonalari orqali o'rnatilgan; pnpm uni ildizga chiqarmaydi. */
function loadSharp() {
  const from = createRequire(import.meta.url);
  const attempts = [
    () => createRequire(createRequire(from.resolve("wrangler/package.json")).resolve("miniflare"))("sharp"),
    () => createRequire(from.resolve("next/package.json"))("sharp"),
    () => from("sharp"),
  ];
  for (const attempt of attempts) {
    try { return attempt(); } catch { /* keyingi yo'l */ }
  }
  console.error("sharp kutubxonasi topilmadi. Avval: pnpm install --frozen-lockfile");
  process.exit(1);
}
const sharp = loadSharp();

/** Har tur uchun usullar: yengilidan boshlab, sifati yetarli birinchisi olinadi. */
const encoders = {
  ".jpg": [(image) => image.jpeg({ quality: 86, mozjpeg: true }), (image) => image.jpeg({ quality: 93, mozjpeg: true })],
  ".png": [(image) => image.png({ palette: true, quality: 95, compressionLevel: 9 }), (image) => image.png({ compressionLevel: 9 })],
  ".webp": [(image) => image.webp({ quality: 86 }), (image) => image.webp({ quality: 94 })],
};

/** PSNR (dB): shundan yuqorisida farq oddiy ko'z bilan bilinmaydi. */
const MIN_PSNR = 38;

function psnr(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += (a[i] - b[i]) ** 2;
  return sum === 0 ? Infinity : 10 * Math.log10((255 * 255 * a.length) / sum);
}

const pixels = (input, options) => sharp(input, options).ensureAlpha().raw().toBuffer();

/** Kichraytirilgan rasm; sifatni saqlab yengillashtirib bo'lmasa — null. */
async function shrink(file, side, extension) {
  const { data, info } = await sharp(file)
    .rotate()
    .resize({ width: side, height: side, fit: "inside", withoutEnlargement: true })
    .toColourspace("srgb")
    .raw()
    .toBuffer({ resolveWithObject: true });
  const raw = { raw: { width: info.width, height: info.height, channels: info.channels } };
  const wanted = await pixels(data, raw);
  for (const encode of encoders[extension]) {
    const bytes = await encode(sharp(data, raw)).toBuffer();
    const quality = psnr(wanted, await pixels(bytes));
    if (quality >= MIN_PSNR) return { bytes, quality };
  }
  return null;
}

const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(2)} MB`;

const mediaRoot = path.resolve(root);
const originals = `${mediaRoot}-originals-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}`;
let before = 0;
let after = 0;
let count = 0;

for (const [folder, side] of Object.entries(FOLDERS)) {
  const dir = path.join(mediaRoot, folder);
  const entries = await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    const extension = path.extname(entry.name);
    if (!entry.isFile() || !encoders[extension]) continue;
    const file = path.join(entry.parentPath, entry.name);
    const relative = path.relative(mediaRoot, file);
    const info = await stat(file);
    if (info.size < MIN_BYTES) continue;
    try {
      const result = await shrink(file, side, extension);
      if (!result) {
        console.log(`${relative}: sifat pasayadi, o'zgartirilmadi`);
        continue;
      }
      const small = result.bytes;
      // Yutuq sezilarli bo'lmasa — sifat bekorga yo'qolmasin.
      if (small.length > info.size * 0.8) continue;
      console.log(`${relative}: ${mb(info.size)} → ${mb(small.length)} (sifat ${Math.min(99, Math.round(result.quality))} dB)`);
      before += info.size;
      after += small.length;
      count += 1;
      if (!apply) continue;
      const copy = path.join(originals, relative);
      // Cheklar shaxsiy: asl nusxalarni faqat skriptni yurgizgan foydalanuvchi o'qiydi.
      await mkdir(originals, { recursive: true, mode: 0o700 });
      await mkdir(path.dirname(copy), { recursive: true });
      await cp(file, copy, { preserveTimestamps: true });
      // Yonida yozib, keyin almashtiramiz: uzilib qolsa ham chala fayl qolmaydi. Egasi va ruxsati saqlanadi.
      const temporary = `${file}.shrink`;
      try {
        await writeFile(temporary, small, { mode: info.mode });
        await chown(temporary, info.uid, info.gid);
        await rename(temporary, file);
      } finally {
        await rm(temporary, { force: true });
      }
    } catch (error) {
      console.error(`${relative}: o'tkazib yuborildi (${error.message})`);
    }
  }
}

if (!count) console.log("Kichraytiriladigan rasm topilmadi.");
else if (apply) console.log(`\nTayyor: ${count} ta rasm, ${mb(before)} → ${mb(after)}. Asl nusxalar: ${originals}`);
else console.log(`\n${count} ta rasm, ${mb(before)} → ${mb(after)}. Hech narsa o'zgarmadi; bajarish uchun --apply qo'shing.`);
