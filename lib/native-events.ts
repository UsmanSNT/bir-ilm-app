/** Telefon ilovasining qobig'i (mobile/native-shell.ts) tinglaydigan hodisalar. Saytda hech kim tinglamaydi. */

/** To'q fonli to'liq ekran ochildi (`detail: true`) yoki yopildi: soat va batareya belgilari shunga qarab oqaradi. */
export const DARK_SCREEN_EVENT = "bir-ilm:dark-screen";

export function announceDarkScreen(open: boolean): void {
  window.dispatchEvent(new CustomEvent(DARK_SCREEN_EVENT, { detail: open }));
}
