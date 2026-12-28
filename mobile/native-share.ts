/**
 * Tizim ulashish oynasi (Telegram, WhatsApp, Instagram…).
 *
 * Android WebView'da `navigator.share` yo'q, shuning uchun UI faqat havola yubora olardi. Bu yerda u
 * brauzerdagidek shaklda qo'shiladi — UI'dagi mavjud `navigator.share` chaqiruvlari ilovada ham ishlaydi.
 * Fayl avval ilova keshiga yoziladi, so'ng boshqa ilovaga o'qish ruxsati bilan beriladi.
 */
import { Directory, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";

const FOLDER = "ulashish";

function toBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",", 2)[1] ?? "");
    reader.onerror = () => reject(reader.error ?? new Error("Fayl o'qilmadi."));
    reader.readAsDataURL(file);
  });
}

async function cacheFiles(files: readonly File[]): Promise<string[]> {
  // Oldingi ulashishdan qolgan fayllar keshni to'ldirmasin (papka hali yo'q bo'lsa — xato emas).
  await Filesystem.rmdir({ path: FOLDER, directory: Directory.Cache, recursive: true }).catch(() => {});
  const uris: string[] = [];
  for (const file of files) {
    const name = file.name.replace(/[^\w.-]+/g, "-");
    const { uri } = await Filesystem.writeFile({ path: `${FOLDER}/${name}`, directory: Directory.Cache, data: await toBase64(file), recursive: true });
    uris.push(uri);
  }
  return uris;
}

export function installNativeShare(): void {
  if (typeof navigator.share === "function") return;

  const share = async (data: ShareData = {}): Promise<void> => {
    const text = [data.text, data.url].filter(Boolean).join("\n");
    const files = data.files?.length ? await cacheFiles(data.files) : undefined;
    try {
      await Share.share({ title: data.title, ...(text ? { text } : {}), ...(files ? { files } : {}), dialogTitle: "Ulashish" });
    } catch (error) {
      // Brauzerdagi bilan bir xil: foydalanuvchi oynani yopdi — AbortError.
      if (error instanceof Error && /cancel/i.test(error.message)) throw new DOMException(error.message, "AbortError");
      throw error;
    }
  };
  Object.defineProperty(navigator, "share", { configurable: true, value: share });
  Object.defineProperty(navigator, "canShare", { configurable: true, value: () => true });
}
