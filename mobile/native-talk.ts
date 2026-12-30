/** Jonli suhbat: ekran ulashish va fonda ishlash (`android/app/src/main/java/uz/birilm/app/LiveTalkPlugin.kt`). */
import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { registerNativeTalk } from "@/lib/api/native-talk";

type LiveTalkPlugin = {
  startTalk(options: { title: string }): Promise<void>;
  stopTalk(): Promise<void>;
  startScreen(options: { url: string; token: string }): Promise<void>;
  stopScreen(): Promise<void>;
  addListener(event: "screenStopped" | "leaveTalk", listener: () => void): Promise<PluginListenerHandle>;
};

export function setupNativeTalk(): void {
  if (Capacitor.getPlatform() !== "android") return;
  const plugin = registerPlugin<LiveTalkPlugin>("LiveTalk");

  const listen = (event: "screenStopped" | "leaveTalk", listener: () => void) => {
    const handle = plugin.addListener(event, listener);
    return () => void handle.then((h) => h.remove());
  };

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
    onScreenStopped: (listener) => listen("screenStopped", listener),
    onLeave: (listener) => listen("leaveTalk", listener),
  });
}
