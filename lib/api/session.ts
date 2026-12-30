"use client";

import { forgetLocalProfile } from "@/lib/local-profile";
import { nativeAuth } from "./native-auth";

/** Hisobdan chiqadi: sessiya o'chadi, qurilmadagi shaxsiy ism tozalanadi va bosh sahifaga qaytadi. Profil va Hisobim bir xil amaldan foydalanadi. */
export async function signOutViewer(): Promise<void> {
  if (!window.confirm("Hisobdan chiqasizmi? Qayta kirish uchun email va parol, Google yoki Telegram kerak bo‘ladi.")) return;
  await closeLocalSession();
}

/** Shu qurilmadagi kirishni yopib, bosh sahifani ochadi (chiqish va hisob o'chirilgandan keyin). */
export async function closeLocalSession(): Promise<void> {
  await fetch("/api/auth/logout", { method: "POST", credentials: "include" }).catch(() => {});
  await nativeAuth()?.logout();
  // Shaxsiy ism va «Muhim fikr» qurilmada qolmasin (hisobda saqlangan, qayta kirganda tiklanadi).
  forgetLocalProfile();
  window.location.assign("/");
}
