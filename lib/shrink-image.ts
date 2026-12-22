/**
 * Rasmni yuklashdan oldin brauzerda kichraytirish. Telefon surati 5–10 MB bo'ladi, ekranga esa bir necha yuz KB
 * yetadi; ish foydalanuvchi qurilmasida bajariladi, serverga yuk tushmaydi.
 */

/** Joyiga qarab eng uzun tomon (px): ko'rsatiladigan o'lchamdan 2–3 baravar katta — zich ekranda ham tiniq. */
export const IMAGE_SIDES = { bookCover: 1200, quiz: 1600, banner: 2000, team: 900, chat: 2000 } as const;

/** Shundan yengil va o'lchami mos rasm qayta siqilmaydi (sifat bekorga yo'qolmasin). */
const LIGHT_BYTES = 300 * 1024;
const JPEG_QUALITY = 0.86;

type Decoded = { source: CanvasImageSource; width: number; height: number; close: () => void };

/** Telefon suratining burilishi (EXIF) hisobga olinadi. O'qib bo'lmasa — xato. */
export async function decodeImage(file: Blob): Promise<Decoded> {
  if ("createImageBitmap" in window) {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
    } catch {
      // Eski Safari — pastdagi <img> usuliga o'tamiz.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    throw new Error("Bu rasmni o'qib bo'lmadi. JPG yoki PNG formatida yuboring.");
  }
}

/** JPEG ga chizadi; shaffof joylar oq bo'ladi (aks holda qora chiqardi). */
export async function drawJpeg(image: Decoded, scale: number): Promise<{ blob: Blob; width: number; height: number }> {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Rasmni tayyorlab bo'lmadi.");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image.source, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
  if (!blob) throw new Error("Rasmni tayyorlab bo'lmadi.");
  return { blob, width: canvas.width, height: canvas.height };
}

/** Eng uzun tomonni `maxSide` gacha kichraytiradi. Kichraytirib bo'lmasa — asl fayl (hajmni server tekshiradi). */
export async function shrinkImage(file: File, maxSide: number): Promise<File> {
  let image: Decoded;
  try {
    image = await decodeImage(file);
  } catch {
    return file;
  }
  try {
    const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
    if (scale === 1 && file.size <= LIGHT_BYTES) return file;
    const { blob } = await drawJpeg(image, scale);
    if (blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]*$/, "") + ".jpg", { type: "image/jpeg", lastModified: file.lastModified });
  } catch {
    return file;
  } finally {
    image.close();
  }
}
