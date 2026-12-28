/** Jonli suhbat: ekran ulashish va fonda ishlash (`android/app/src/main/java/uz/birilm/app/LiveTalkPlugin.kt`). */
import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { registerNativeTalk } from "@/lib/api/native-talk";

type LiveTalkPlugin = {
  startTalk(options: { title: string }): Promise<void>;
  stopTalk(): Promise<void>;
  startScreen(options: { url: string; token: string }): Promise<void>;
  stopScreen(): Promise<void>;
  addListener(event: "screenStopped", listener: () => void): Promise<PluginListenerHandle>;
};

export function setupNativeTalk(): void {
  if (Capacitor.getPlatform() !== "android") return;
  const plugin = registerPlugin<LiveTalkPlugin>("LiveTalk");

  registerNativeTalk({
    startTalk: (title) => plugin.startTalk({ title }),
    stopTalk: () => plugin.stopTalk(),
    stopScreen: () => plugin.stopScreen(),
    async startScreen({ url, token }) {
      try {
        await plugin.startScreen({ url, token });
      } catch (error) {
        const { code, message } = error as { code?: string; message?: string };
        if (code === "CANCELLED") throw new DOMException(message, "NotAllowedError");
        throw error;
      }
    },
    onScreenStopped(listener) {
      const handle = plugin.addListener("screenStopped", listener);
      return () => void handle.then((h) => h.remove());
    },
  });
}
