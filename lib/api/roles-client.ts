/** Rol va admin boshqaruvi uchun REST yordamchilari. */
import { useEffect, useState } from "react";
import type { AdminUser, AdminUserKind, AdminUsersSummary, LinkCode, SecurityOverview, Session, SetUserStatusInput, UserRole, Viewer, VisitPeriod, VisitStats } from "@/shared/contract";
import { API_PREFIX } from "./config";
import { shareRequest } from "./share-request";

type Envelope<T> = { data?: T; error?: { message?: string } };

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_PREFIX}${path}`, {
    credentials: "include",
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  const body = (await res.json().catch(() => ({}))) as Envelope<T>;
  if (!res.ok || body.data === undefined) {
    throw new Error(body.error?.message ?? "So'rov bajarilmadi.");
  }
  return body.data;
}

export const VIEWER_CHANGED_EVENT = "bir-viewer-changed";
const viewerRequest = shareRequest(() => call<Viewer>("/auth/session"));
export const notifyViewerChanged = () => {
  viewerRequest.reset();
  window.dispatchEvent(new Event(VIEWER_CHANGED_EVENT));
};

export function fetchViewer(): Promise<Viewer> {
  return call<Viewer>("/auth/session");
}

export function fetchAdminUsers(q = "", kind: AdminUserKind = "all"): Promise<AdminUser[]> {
  const params = new URLSearchParams({ kind });
  if (q.trim()) params.set("q", q.trim());
  return call<AdminUser[]>(`/admin/users?${params}`);
}

export function fetchAdminSummary(): Promise<AdminUsersSummary> {
  return call<AdminUsersSummary>("/admin/user-summary");
}

export function updateUserRole(userId: string, role: UserRole): Promise<AdminUser> {
  return call<AdminUser>(`/admin/users/${encodeURIComponent(userId)}`, {
    method: "PATCH",
    body: JSON.stringify({ role }),
  });
}

export function updateUserStatus(userId: string, input: SetUserStatusInput): Promise<AdminUser> {
  return call<AdminUser>(`/admin/users/${encodeURIComponent(userId)}/status`, { method: "PATCH", body: JSON.stringify(input) });
}

export const fetchVisitStats = (period: VisitPeriod) => call<VisitStats>(`/admin/visits?period=${period}`);

export const fetchSecurity = () => call<SecurityOverview>("/admin/security");
/** `id` berilmasa — barcha hodisalar ko'rib chiqilgan bo'ladi. */
export const resolveSecurity = (id?: number) => call<SecurityOverview>("/admin/security", { method: "PATCH", body: JSON.stringify({ id }) });
export const sendSecurityTest = () => call<{ sent: number }>("/admin/security/test", { method: "POST" });

const VIEWER_RETRY_MS = [2_000, 5_000, 15_000, 30_000];

/** Joriy foydalanuvchi va uning roli. Yuklanguncha `null`; javob kelmasa (aloqa yo'q) — o'zi qayta so'raydi. */
export function useViewer(): Viewer | null {
  const [viewer, setViewer] = useState<Viewer | null>(null);
  useEffect(() => {
    let alive = true;
    let failures = 0;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const load = () => {
      clearTimeout(retry);
      return viewerRequest.load().then(
        (v) => {
          failures = 0;
          if (alive) setViewer(v);
        },
        () => {
          if (alive) retry = setTimeout(load, VIEWER_RETRY_MS[Math.min(failures++, VIEWER_RETRY_MS.length - 1)]);
        },
      );
    };
    void load();
    // Profil rasmi/ma'lumoti o'zgarganda boshqa ekranlar ham yangilansin.
    window.addEventListener(VIEWER_CHANGED_EVENT, load);
    return () => {
      alive = false;
      clearTimeout(retry);
      window.removeEventListener(VIEWER_CHANGED_EVENT, load);
    };
  }, []);
  return viewer;
}

/** Boshqa qurilmani ulash uchun 6 xonali kod (faqat kirgan foydalanuvchiga). */
export function createLinkCode(): Promise<LinkCode> {
  return call<LinkCode>("/auth/link-code", { method: "POST" });
}

/**
 * Kod bilan kirish. Web: server yangi sessiya cookie'sini qo'yadi.
 * Ilova (`wantToken`): token javobda keladi va telefon xotirasiga yoziladi.
 */
export function redeemLinkCode(code: string, wantToken = false): Promise<Session> {
  return call<Session>("/auth/link-code/redeem", { method: "POST", body: JSON.stringify({ code, wantToken }) });
}
