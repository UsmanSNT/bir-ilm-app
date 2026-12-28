/** Xavfsizlik hodisalari (hujum belgilari) shartnomasi. */
import { z } from "zod";

export const SECURITY_KIND_LABELS = {
  brute_force: "Parol yoki kod tanlash",
  login_wave: "Ko‘p manbadan ommaviy kirish urinishi",
  injection: "Zararli so‘rov (SQL/XSS/fayl yo‘li)",
  scan: "Zaiflik qidirish (skaner)",
  flood: "Haddan tashqari ko‘p so‘rov",
  traffic_spike: "Umumiy yuklama keskin oshdi (DDoS belgisi)",
  admin_probe: "Admin bo‘limiga ruxsatsiz urinish",
  csrf: "Begona saytdan yozish urinishi",
  server_errors: "Server xatolari ko‘paydi",
} as const;
export type SecurityKind = keyof typeof SECURITY_KIND_LABELS;

export const SECURITY_SEVERITIES = ["medium", "high", "critical"] as const;
export type SecuritySeverity = (typeof SECURITY_SEVERITIES)[number];
export const SECURITY_SEVERITY_LABELS: Record<SecuritySeverity, string> = { medium: "O‘rta", high: "Yuqori", critical: "Juda xavfli" };

export type SecurityEvent = {
  id: number;
  kind: SecurityKind;
  severity: SecuritySeverity;
  ip: string;
  detail: string;
  hits: number;
  firstAt: string;
  lastAt: string;
  alertedAt: string | null;
  resolvedAt: string | null;
};

export type SecurityOverview = {
  /** Ko'rib chiqilmagan hodisalar soni. */
  open: number;
  events: SecurityEvent[];
  /** Xabar yo'llari: server sozlangan va kamida bitta adminning manzili bor bo'lsa true. */
  channels: { telegram: boolean; email: boolean };
};

/** `id` berilmasa — hammasi ko'rib chiqilgan deb belgilanadi. */
export const resolveSecuritySchema = z.object({ id: z.number().int().positive().optional() });
export type ResolveSecurityInput = z.infer<typeof resolveSecuritySchema>;
