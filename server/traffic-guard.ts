/**
 * Sayt serveriga (scripts/preview-node.mjs) ulanadigan kuzatuvchi: har so'rov tugagach hujum belgilarini tekshiradi.
 * So'rovga aralashmaydi va uni sekinlashtirmaydi: javob ketgandan keyin ishlaydi, xatosi saytni to'xtatmaydi.
 */
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "@/db/schema";
import { createDetector, type Signal } from "@/server/services/attack-detector";
import { recordSignal } from "@/server/services/security";

const LOOPBACK = /^(::ffff:)?127\.|^::1$/;

/** Caddy haqiqiy IP ni X-Forwarded-For ga yozadi (faqat ichki ulanishda ishonamiz). Server ichidagi tekshiruvlar — null. */
function sourceIp(req: IncomingMessage): string | null {
  const remote = req.socket.remoteAddress ?? "";
  if (!LOOPBACK.test(remote)) return remote || null;
  const forwarded = req.headers["x-forwarded-for"];
  return String(forwarded ?? "").split(",")[0].trim() || null;
}

export function attachTrafficGuard(server: Server, binding: D1Database): void {
  const db = drizzle(binding, { schema });
  const detector = createDetector();
  const fail = (error: unknown) => console.error("[xavfsizlik] hodisa saqlanmadi:", error);
  // Ketma-ket yoziladi: bir manbaning parallel signallari ikkita hodisa ochmasin.
  let queue = Promise.resolve();
  const save = (signal: Signal) => {
    console.warn(`[xavfsizlik] ${signal.severity} ${signal.kind} ${signal.ip} x${signal.hits} ${signal.detail}`);
    queue = queue
      .then(async () => {
        const send = await recordSignal(db, signal);
        if (send) void send().catch(fail);
      })
      .catch(fail);
  };

  server.prependListener("request", (req: IncomingMessage, res: ServerResponse) => {
    const ip = sourceIp(req);
    if (!ip) return;
    const url = req.url ?? "/";
    res.once("close", () => {
      try {
        const signals = detector.record({ ip, method: req.method ?? "GET", url, status: res.statusCode, origin: req.headers.origin ?? null, host: req.headers.host ?? "" });
        for (const signal of signals) save(signal);
      } catch (error) {
        fail(error);
      }
    });
  });
}
