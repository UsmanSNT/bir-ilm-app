import { registerHooks } from "node:module";
import { statSync } from "node:fs";
import { fileURLToPath } from "node:url";

const rootUrl = new URL("../", import.meta.url);
const bindingUrl = new URL("./local-d1.mjs", import.meta.url).href;

/** Kuzatuvchi (server/traffic-guard.ts) manba kodidan yuklanadi: kengaytmasiz importlarni topamiz. */
function resolveTs(url) {
  for (const candidate of [url, `${url}.ts`, `${url}/index.ts`]) {
    try { if (statSync(fileURLToPath(candidate)).isFile()) return candidate; } catch { /* keyingisi */ }
  }
  return url;
}

registerHooks({ resolve(specifier, context, next) {
  if (specifier === "cloudflare:workers") return { url: bindingUrl, shortCircuit: true };
  if (specifier.startsWith("@/")) return next(resolveTs(new URL(specifier.slice(2), rootUrl).href), context);
  if (specifier.startsWith(".") && context.parentURL?.endsWith(".ts")) return next(resolveTs(new URL(specifier, context.parentURL).href), context);
  return next(specifier, context);
} });
process.chdir(fileURLToPath(rootUrl));
const { startProdServer } = await import("../node_modules/vinext/dist/server/prod-server.js");
const { server } = await startProdServer({
  port: Number(process.env.PREVIEW_PORT ?? 8787),
  host: (process.env.PREVIEW_HOST ?? "127.0.0.1").trim(),
});

// Hujumlarni aniqlash. Yuklanmasa ham sayt ishlayveradi — xato logda qoladi.
try {
  const [{ attachTrafficGuard }, { env }] = await Promise.all([import("../server/traffic-guard.ts"), import("./local-d1.mjs")]);
  attachTrafficGuard(server, env.DB);
  console.log("[xavfsizlik] Hujumlarni kuzatish yoqildi");
} catch (error) {
  console.error("[xavfsizlik] Kuzatuvchi ishga tushmadi:", error);
}
