/** Telefonda tizim ulashish oynasi, u yo'q brauzerda — matn va havola nusxalanadi. */
export type ShareResult = "shared" | "copied" | "cancelled" | "failed";

export const COPIED = "Nusxalandi — xohlagan joyingizga yuboring.";
export const SHARE_FAILED = "Ulashib bo‘lmadi.";

export async function shareLink({ title, text, url }: { title: string; text: string; url: string }): Promise<ShareResult> {
  try {
    if (navigator.share) {
      await navigator.share({ title, text, url });
      return "shared";
    }
    await navigator.clipboard.writeText(`${text}\n${url}`);
    return "copied";
  } catch (error) {
    return error instanceof DOMException && error.name === "AbortError" ? "cancelled" : "failed";
  }
}
