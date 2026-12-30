/**
 * Jonli suhbatning telefon ilovasidagi qismi.
 *
 * WebView ekranni ola olmaydi va ilova fonga o'tganda Android mikrofonni o'chiradi. Bularni ilovaning native
 * qismi bajaradi (`android/…/LiveTalkPlugin.kt`); `mobile/native-talk.ts` uni shu yerga ro'yxatdan o'tkazadi.
 * Webda bu `null`.
 */
import type { LiveMedia } from "@/shared/contract/live";

export type NativeTalk = {
  /** Suhbat davomida ilova fonda ham ishlab turadi. Mikrofonga ruxsat berilgach qayta chaqiriladi. */
  startTalk(title: string): Promise<void>;
  stopTalk(): Promise<void>;
  /** Tizim ruxsat oynasini ochadi va ekranni uzata boshlaydi. Rad etilsa — `NotAllowedError` (brauzerdagidek). */
  startScreen(media: LiveMedia): Promise<void>;
  stopScreen(): Promise<void>;
  /** Ulashish ilovadan tashqarida (bildirishnoma, tizim tugmasi) to'xtatildi. */
  onScreenStopped(listener: () => void): () => void;
  /** Bildirishnomada «Tark etish» bosildi. */
  onLeave(listener: () => void): () => void;
};

let current: NativeTalk | null = null;

export function registerNativeTalk(talk: NativeTalk): void {
  current = talk;
}

export function nativeTalk(): NativeTalk | null {
  return current;
}
