/**
 * Native qobiq bilan bog'lanish.
 *
 * Bu yerda UI o'zgartirilmaydi — faqat telefonning o'ziga xos xatti-harakati
 * to'g'rilanadi: status bar, splash ekran, Android "orqaga" tugmasi va
 * klaviatura. Webda ishga tushirilganda hamma narsa jim o'tkazib yuboriladi.
 */
import { Capacitor, SystemBars, SystemBarsStyle } from "@capacitor/core";
import { App } from "@capacitor/app";
import { Keyboard, KeyboardResize } from "@capacitor/keyboard";
import { SplashScreen } from "@capacitor/splash-screen";
import { StatusBar, Style } from "@capacitor/status-bar";
import { toast } from "sonner";
import { DARK_SCREEN_EVENT } from "@/lib/native-events";

/**
 * Android "orqaga" tugmasi bosilganda tarqatiladi.
 *
 * UI shu hodisani tinglab, o'z ichki navigatsiyasini orqaga qaytarishi va
 * `event.preventDefault()` chaqirib, ilovadan chiqishni to'xtatishi mumkin:
 *
 *   window.addEventListener("bir-ilm:back", (event) => {
 *     if (screen !== "home") { event.preventDefault(); setScreen("home"); }
 *   });
 */
export const BACK_EVENT = "bir-ilm:back";

/** Ikkinchi bosishgacha beriladigan vaqt (ms). */
const EXIT_CONFIRM_WINDOW = 2000;

export function isNative(): boolean {
  return Capacitor.isNativePlatform();
}

export async function setupNativeShell(): Promise<void> {
  if (!isNative()) return;

  await Promise.all([setupStatusBar(), setupKeyboard()]);
  setupBackButton();
  followDarkScreens();

  // Splash'ni UI tayyor bo'lgandan keyin yopamiz, aks holda foydalanuvchi
  // bir lahza bo'sh ekranni ko'radi.
  await SplashScreen.hide();
}

async function setupStatusBar(): Promise<void> {
  try {
    // Status bar ilova foni bilan qo'shilib ketsin.
    await StatusBar.setStyle({ style: Style.Light });
    if (Capacitor.getPlatform() === "android") {
      await StatusBar.setBackgroundColor({ color: "#f4f7f5" });
    }
  } catch {
    // Ba'zi qurilmalarda status bar boshqarilmaydi — bu jiddiy emas.
  }
}

/** To'q fonli xona ochiq turganda tizim belgilari oq, yopilgach yana to'q bo'ladi. */
function followDarkScreens(): void {
  window.addEventListener(DARK_SCREEN_EVENT, (event) => {
    const style = (event as CustomEvent<boolean>).detail ? SystemBarsStyle.Dark : SystemBarsStyle.Light;
    // Ba'zi qurilmalarda tizim paneli boshqarilmaydi — belgilar o'z holicha qoladi.
    SystemBars.setStyle({ style }).catch(() => {});
  });
}

async function setupKeyboard(): Promise<void> {
  try {
    // Klaviatura ochilganda sahifani siljitmasin: UI o'zi joylashadi.
    await Keyboard.setResizeMode({ mode: KeyboardResize.Native });
  } catch {
    // iOS'da yoki plagin mavjud bo'lmaganda e'tiborsiz qoldiramiz.
  }
}

/** Ochiq oyna, menyu yoki kattalashtirilgan rasmlar. Hammasi webda ham Escape bilan yopiladi. */
const LAYER_SELECTOR = [
  '[role="dialog"][data-state="open"]',
  '[role="alertdialog"][data-state="open"]',
  '[role="menu"][data-state="open"]',
  '[role="listbox"][data-state="open"]',
  '[role="dialog"][aria-modal="true"]:not(.live-overlay)',
].join(",");

/** Ekranning o'z «Orqaga» tugmasi; jonli suhbatda — oynani kichraytirish (suhbat uzilmaydi). */
const BACK_BUTTON_SELECTOR = 'button[aria-label="Orqaga"], button[aria-label="Suhbat oynasini kichraytirish"]';

function isShown(element: Element): boolean {
  return element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden";
}

/** Eng ustki oynani yopadi. `true` — yopiladigan oyna bor edi. */
function closeTopLayer(): boolean {
  const layer = [...document.querySelectorAll(LAYER_SELECTOR)].filter(isShown).at(-1);
  if (!layer) return false;
  const target = layer.contains(document.activeElement) ? document.activeElement : layer;
  target?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
  return true;
}

/** Ichki ekranda — ekranning o'z «Orqaga» tugmasini bosadi: telefon tugmasi va UI bir xil ishlaydi. */
function clickVisibleBack(): boolean {
  const button = [...document.querySelectorAll<HTMLButtonElement>(BACK_BUTTON_SELECTOR)]
    .filter((item) => !item.disabled && isShown(item))
    .at(-1);
  button?.click();
  return Boolean(button);
}

function setupBackButton(): void {
  let exitArmed = false;
  let exitTimer: ReturnType<typeof setTimeout> | undefined;

  void App.addListener("backButton", ({ canGoBack }) => {
    // Avval UI ga o'z navigatsiyasini orqaga qaytarish imkonini beramiz.
    const event = new CustomEvent(BACK_EVENT, { cancelable: true });
    const handled = !window.dispatchEvent(event);
    if (handled) {
      exitArmed = false;
      return;
    }

    if (closeTopLayer() || clickVisibleBack()) {
      exitArmed = false;
      return;
    }

    if (canGoBack) {
      window.history.back();
      return;
    }

    // Bosh ekranda: tasodifan chiqib ketmasligi uchun ikki marta bosish kerak.
    if (exitArmed) {
      void App.exitApp();
      return;
    }

    exitArmed = true;
    toast("Chiqish uchun yana bir marta bosing", { duration: EXIT_CONFIRM_WINDOW });
    clearTimeout(exitTimer);
    exitTimer = setTimeout(() => {
      exitArmed = false;
    }, EXIT_CONFIRM_WINDOW);
  });
}
