/**
 * `birilm.uz/p/…`, `birilm.uz/q/…`, `birilm.uz/s/…` va `birilm.uz/biz` havolalari brauzerda emas, ilovaning o'zida ochiladi
 * (AndroidManifest.xml dagi App Links filtri + serverdagi `/.well-known/assetlinks.json`).
 */
import { App } from "@capacitor/app";
import { resolveBaseUrl } from "@/lib/api/config";
import { APP_LINK_EVENT, appLinkPath, parseAppLink } from "@/lib/app-link";

/** Ilovani ochgan havola qayta yuklashda (masalan, kirishdan keyin) ikkinchi marta ochilmasin. */
const HANDLED_KEY = "birilm:launch-link";

const toAppLink = (url: string) => parseAppLink(url, new URL(resolveBaseUrl()).host);

/** Render'dan oldin chaqiriladi: ilova havola bilan ochilgan bo'lsa, sahifa manzilini unga moslaydi. */
export async function openLaunchLink(): Promise<void> {
  const launch = await App.getLaunchUrl().catch(() => undefined);
  const link = launch?.url ? toAppLink(launch.url) : null;
  if (!link || sessionStorage.getItem(HANDLED_KEY) === launch!.url) return;
  sessionStorage.setItem(HANDLED_KEY, launch!.url);
  window.history.replaceState(null, "", appLinkPath(link));
}

/** Ilova ochiq (yoki fonda) turganda kelgan havolalar. */
export function listenAppLinks(): void {
  void App.addListener("appUrlOpen", ({ url }) => {
    const link = toAppLink(url);
    if (link) window.dispatchEvent(new CustomEvent(APP_LINK_EVENT, { detail: link }));
  });
}
