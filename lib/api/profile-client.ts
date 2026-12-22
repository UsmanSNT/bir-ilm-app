/** Profil: ism/bio va rasmlar (avatar, orqa fon). */
import type { UpdateProfileInput } from "@/shared/contract";
import { API_PREFIX } from "./config";

type Envelope<T> = { data?: T; error?: { message?: string; fields?: Record<string, string[]> } };

async function send<T>(path: string, init: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_PREFIX}${path}`, { credentials: "include", ...init });
  } catch {
    throw new Error("Internet aloqasini tekshiring.");
  }
  const body = (await res.json().catch(() => ({}))) as Envelope<T>;
  if (!res.ok || body.data === undefined) {
    const field = body.error?.fields && Object.values(body.error.fields)[0]?.[0];
    throw new Error(field ?? body.error?.message ?? "So'rov bajarilmadi.");
  }
  return body.data;
}

/** Faqat yuborilgan maydonlar o'zgaradi; `null` — tahallus/sana/jinsni olib tashlash. */
export const saveProfile = (input: UpdateProfileInput) =>
  send<unknown>("/profile", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) });

export type ProfileImageKind = "avatar" | "cover";

export const uploadProfileImage = (kind: ProfileImageKind, file: Blob) =>
  send<{ url: string }>(`/profile/image?kind=${kind}`, { method: "POST", headers: { "Content-Type": file.type }, body: file }).then((d) => d.url);

export const removeProfileImage = (kind: ProfileImageKind) => send<{ removed: true }>(`/profile/image?kind=${kind}`, { method: "DELETE" });
