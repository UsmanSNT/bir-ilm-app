"use client";

import { useEffect, useRef } from "react";

const WIDGET_SRC = "https://telegram.org/js/telegram-widget.js?22";

export function TelegramLoginButton({ botUsername, authUrl }: { botUsername: string; authUrl: string }) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const script = document.createElement("script");
    script.src = WIDGET_SRC;
    script.async = true;
    script.setAttribute("data-telegram-login", botUsername);
    script.setAttribute("data-size", "large");
    script.setAttribute("data-radius", "12");
    script.setAttribute("data-auth-url", authUrl);
    container.replaceChildren(script);
    return () => container.replaceChildren();
  }, [botUsername, authUrl]);

  return <div ref={containerRef} className="auth-telegram" />;
}
