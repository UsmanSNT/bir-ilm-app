/**
 * Hujum belgilarini aniqlash: har HTTP so'rovning usuli, manzili, javob kodi va IP si bo'yicha hisoblagichlar.
 * Toza modul (baza va tarmoqsiz): `record` chegara oshganda signal qaytaradi, saqlash va xabar — security.ts da.
 *
 * So'rov tanasi (POST ichidagi matn) o'qilmaydi — u yerda zod validatsiyasi va parametrli SQL himoya qiladi.
 */
import type { SecurityKind, SecuritySeverity } from "@/shared/contract/security";

export type RequestRecord = {
  ip: string;
  method: string;
  /** Xom manzil (yo'l va so'rov qatori), dekodlanmagan. */
  url: string;
  status: number;
  origin: string | null;
  host: string;
};

export type Signal = { kind: SecurityKind; severity: SecuritySeverity; ip: string; detail: string; hits: number };

const MINUTE = 60_000;
/** Barcha manbalarga tegishli signal. */
export const ANY_SOURCE = "*";

type Rule = { severity: SecuritySeverity; threshold: number; windowMs: number };
/**
 * `medium` — faqat panelda ko'rinadi, `high`/`critical` — adminlarga darhol xabar.
 * flood chegarasi umumiy Wi-Fi (jamoaviy viktorina: bitta IP ortida ko'p odam) uchun zaxira bilan olingan.
 */
export const RULES: Record<SecurityKind, Rule> = {
  brute_force: { severity: "high", threshold: 8, windowMs: 10 * MINUTE },
  login_wave: { severity: "critical", threshold: 60, windowMs: 10 * MINUTE },
  injection: { severity: "high", threshold: 1, windowMs: 10 * MINUTE },
  scan: { severity: "medium", threshold: 3, windowMs: 10 * MINUTE },
  flood: { severity: "high", threshold: 1200, windowMs: MINUTE },
  traffic_spike: { severity: "critical", threshold: 6000, windowMs: MINUTE },
  admin_probe: { severity: "medium", threshold: 5, windowMs: 10 * MINUTE },
  csrf: { severity: "medium", threshold: 5, windowMs: 10 * MINUTE },
  server_errors: { severity: "high", threshold: 20, windowMs: 5 * MINUTE },
};
/** Oddiy skanerlar internetda uzluksiz; bitta manbadan shuncha urinish esa maqsadli qidiruv. */
const SCAN_HIGH = 30;
/** Ommaviy kirish urinishi kamida shuncha manbadan bo'lsin (bittasi — brute_force). */
const WAVE_SOURCES = 10;

const LOGIN_PATH = /^\/api\/v1\/auth\/(login|password|password\/reset|two-factor\/verify|link-code\/redeem|app-login\/redeem)\/?$/;
const STATIC_PATH = /^\/(_next|assets|media)\//;
const SCAN_PATH = /(^|\/)\.(env|git|aws|ssh|svn|htaccess|htpasswd|ds_store)([./]|$)|\/wp-(admin|login|content|includes|config)|\/xmlrpc\.php|\/phpmyadmin|\.(php\d?|aspx?|jsp|cgi|sql|bak)$|\/(actuator|cgi-bin|boaform|hnap1|solr|owa)(\/|$)|\/vendor\/phpunit/i;
const INJECTIONS: [RegExp, string][] = [
  [/\.\.[/\\]/, "fayl yo‘li (../)"],
  [/\/etc\/passwd|cmd\.exe/i, "tizim fayli"],
  [/<\s*script\b|\bjavascript:|\bon(error|load)\s*=/i, "XSS"],
  [/\bunion\b.{1,40}\bselect\b|\binformation_schema\b|\b(sleep|benchmark|pg_sleep)\s*\(\s*\d|['"]\s*(or|and)\s+['"]?\d+['"]?\s*=/i, "SQL"],
  [/\$\{\s*jndi:/i, "Log4Shell"],
];
const NATIVE_ORIGIN = /^(capacitor|ionic):\/\/localhost$|^https?:\/\/localhost$/;

function decode(value: string): string {
  let text = value.replace(/\+/g, " ");
  // Ikki marta kodlangan hujumlar (%252e) ham ko'rinsin.
  for (let i = 0; i < 2; i++) {
    try {
      text = decodeURIComponent(text);
    } catch {
      break;
    }
  }
  return text;
}

/** IPv6 da bitta foydalanuvchi butun /64 tarmoqqa ega — manzilni almashtirib yashirinmasin. */
export function sourceOf(ip: string): string {
  const plain = ip.replace(/^::ffff:(?=\d+\.)/i, "");
  if (!plain.includes(":")) return plain;
  const [head, tail] = plain.toLowerCase().split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const full = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return `${full.slice(0, 4).join(":")}::/64`;
}

type Counter = { until: number; hits: number; reported: number; next: number };
/** Xotira chegarasi: ko'p manbali hujumda hisoblagichlar cheksiz ko'paymasin. */
const MAX_COUNTERS = 20_000;

export function createDetector() {
  const counters = new Map<string, Counter>();
  let wave = { until: 0, sources: new Set<string>() };

  /** Hisoblaydi; chegarada va keyin har ikki baravar ko'payganda signal beradi (baza ortiqcha yozilmasin). */
  function hit(kind: SecurityKind, ip: string, detail: string, now: number): Signal[] {
    const rule = RULES[kind];
    const key = `${kind}|${ip}`;
    let counter = counters.get(key);
    if (!counter || counter.until <= now) {
      counters.delete(key);
      if (counters.size >= MAX_COUNTERS) {
        for (const [k, c] of counters) if (c.until <= now) counters.delete(k);
        for (const k of counters.keys()) {
          if (counters.size < MAX_COUNTERS) break;
          counters.delete(k);
        }
      }
      counter = { until: now + rule.windowMs, hits: 0, reported: 0, next: rule.threshold };
      counters.set(key, counter);
    }
    counter.hits += 1;
    if (counter.hits < counter.next) return [];
    if (kind === "login_wave" && wave.sources.size < WAVE_SOURCES) return [];
    const hits = counter.hits - counter.reported;
    counter.reported = counter.hits;
    counter.next = counter.hits * 2;
    const severity = kind === "scan" && counter.hits >= SCAN_HIGH ? "high" : rule.severity;
    return [{ kind, severity, ip, detail, hits }];
  }

  return {
    record(request: RequestRecord, now = Date.now()): Signal[] {
      const ip = sourceOf(request.ip);
      const signals: Signal[] = [];
      const path = decode(request.url.split("?")[0]).slice(0, 200);
      const text = decode(request.url.slice(0, 4000));
      const line = `${request.method} ${path}`;

      const injection = INJECTIONS.find(([pattern]) => pattern.test(text));
      // So'rov qatori yozilmaydi: unda parol tiklash kaliti kabi maxfiy qiymat bo'lishi mumkin.
      if (injection) signals.push(...hit("injection", ip, `${injection[1]}: ${line}`, now));
      if (SCAN_PATH.test(path)) signals.push(...hit("scan", ip, line, now));

      if (LOGIN_PATH.test(path) && [400, 401, 429].includes(request.status)) {
        signals.push(...hit("brute_force", ip, line, now));
        if (wave.until <= now) wave = { until: now + RULES.login_wave.windowMs, sources: new Set() };
        if (wave.sources.size < MAX_COUNTERS) wave.sources.add(ip);
        signals.push(...hit("login_wave", ANY_SOURCE, `${wave.sources.size} ta manbadan kirish urinishlari`, now));
      }
      if (request.status === 403 && path.startsWith("/api/v1/admin/")) signals.push(...hit("admin_probe", ip, line, now));
      if (request.status === 403 && request.origin && request.method !== "GET" && !NATIVE_ORIGIN.test(request.origin) && !sameHost(request.origin, request.host)) {
        signals.push(...hit("csrf", ip, `${line} (${request.origin.slice(0, 80)})`, now));
      }
      if (request.status >= 500) signals.push(...hit("server_errors", ANY_SOURCE, `${request.status}: ${line}`, now));
      if (!STATIC_PATH.test(path)) {
        signals.push(...hit("flood", ip, line, now));
        signals.push(...hit("traffic_spike", ANY_SOURCE, `Daqiqasiga ${RULES.traffic_spike.threshold} dan ortiq so‘rov`, now));
      }
      return signals;
    },
  };
}

function sameHost(origin: string, host: string): boolean {
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
