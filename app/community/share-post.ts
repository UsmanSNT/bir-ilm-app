/**
 * Postni ulashish: rasmli postda rasmning o'zi yuboriladi, matn va qisqa havola uning izohida turadi.
 */
import { absoluteUrl, detectPlatform, siteOrigin } from "@/lib/api/config";
import { shortPostId } from "@/shared/contract/community";
import type { ReadingPost } from "../social-types";

const EXCERPT = 240;

export function shareUrl(postId: string): string {
  return `${siteOrigin()}/p/${shortPostId(postId)}`;
}

/** Telefonda tizim ulashish oynasi bor (kompyuterda — Telegram va nusxalash menyusi). */
export function hasShareSheet(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches;
}

const clip = (text: string) => (text.length > EXCERPT ? `${text.slice(0, EXCERPT - 1).trimEnd()}…` : text);

/** Sarlavha, matn boshi va muallif; havola alohida, oxirida (`https://` siz). */
export function shareText(post: ReadingPost): string {
  const body = clip((post.design?.text || post.body).trim());
  const author = [post.name, post.book && `«${post.book}»`].filter(Boolean).join(" · ");
  return [post.title, body !== post.title && body, `— ${author}`].filter(Boolean).join("\n\n");
}

/** Telegram WebP faylni stiker qilib yuboradi, ayrim ilovalar esa umuman ochmaydi — JPEG'ga o'tkazamiz. */
async function toJpeg(blob: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Rasm tayyorlanmadi.");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  return new Promise((resolve, reject) => canvas.toBlob((out) => (out ? resolve(out) : reject(new Error("Rasm tayyorlanmadi."))), "image/jpeg", 0.92));
}

/** Postning birinchi rasmi (albomdagi tartib bilan); rasm bo'lmasa — `null`. */
async function postImage(post: ReadingPost): Promise<File | null> {
  const album = post.attachments.flatMap((id) => post.media.filter((item) => item.id === id));
  const image = [...album, ...post.media].find((item) => item.kind === "image");
  if (!image) return null;
  // Ilovada rasm lentadan CORS sarlavhasisiz keshlangan bo'lishi mumkin — serverdan qayta olinadi.
  const response = await fetch(absoluteUrl(image.url), { cache: detectPlatform() === "web" ? "default" : "reload" });
  if (!response.ok) throw new Error(`Rasm olinmadi: ${response.status}`);
  const original = await response.blob();
  const blob = original.type === "image/webp" ? await toJpeg(original) : original;
  const extension = { "image/png": "png", "image/gif": "gif" }[blob.type] ?? "jpg";
  return new File([blob], `bir-ilm-${shortPostId(post.id)}.${extension}`, { type: blob.type });
}

/** Tizim ulashish oynasini ochadi. `false` — ulashib bo'lmadi; foydalanuvchi bekor qilsa — xato emas. */
export async function sharePost(post: ReadingPost): Promise<boolean> {
  const url = shareUrl(post.id);
  const text = `${shareText(post)}\n\n${url.replace(/^https?:\/\//, "")}`;
  try {
    // Rasm olinmasa ham matn va havola yuboriladi.
    const image = await postImage(post).catch(() => null);
    const files = image ? [image] : undefined;
    await navigator.share(files && navigator.canShare?.({ files }) ? { files, text } : { text });
    return true;
  } catch (error) {
    return error instanceof DOMException && error.name === "AbortError";
  }
}
