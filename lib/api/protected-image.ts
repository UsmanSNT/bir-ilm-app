/**
 * Himoyalangan rasm (masalan do'kon chatidagi rasm va to'lov cheki).
 *
 * Web: brauzer cookie'ni o'zi yuboradi — manzil to'g'ridan-to'g'ri `<img>` ga beriladi.
 * Ilova: `<img>` token yubora olmaydi, shuning uchun rasm `fetch` (mobile/api-bridge.ts Bearer qo'shadi)
 * bilan olinib, vaqtinchalik `blob:` manzilga aylantiriladi.
 */
"use client";

import { useEffect, useState } from "react";
import { detectPlatform } from "./config";

export type ProtectedImage = { src: string | null; failed: boolean };

/** `path` — serverdagi nisbiy manzil (`/media/...`). `src` tayyor bo'lguncha `null`. */
export function useProtectedImage(path: string): ProtectedImage {
  const direct = detectPlatform() === "web";
  const [loaded, setLoaded] = useState<ProtectedImage & { path: string }>({ path, src: null, failed: false });

  useEffect(() => {
    if (direct) return;
    const controller = new AbortController();
    let objectUrl: string | null = null;
    fetch(path, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Rasm olinmadi: ${response.status}`);
        const blob = await response.blob();
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setLoaded({ path, src: objectUrl, failed: false });
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoaded({ path, src: null, failed: true });
      });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [direct, path]);

  if (direct) return { src: path, failed: false };
  return loaded.path === path ? loaded : { src: null, failed: false };
}
