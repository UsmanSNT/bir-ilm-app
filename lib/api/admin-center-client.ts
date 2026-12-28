/** «Admin boshqaruvi» so'rovlari (faqat Bir Ilm admini) va foydalanuvchining o'z murojaatlari. */
import type {
  AdminAppeals, AdminMarketSlide, AdminOverview, Appeal, AppealScope, AppealStatus, CreateAppealInput, HandleAppealInput, MarketSlideInput, StatsPeriod,
} from "@/shared/contract";
import { absoluteUrl } from "./config";
import { call, json, withImages } from "./store-client";

// ── Murojaatlar ──────────────────────────────────────────────────────

export const fetchMyAppeals = () => call<{ items: Appeal[] }>("/appeals").then((d) => d.items);
export const sendAppeal = (input: CreateAppealInput) => call<{ items: Appeal[] }>("/appeals", json("POST", input)).then((d) => d.items);
export const fetchAdminAppeals = (scope: AppealScope, status: AppealStatus) => call<AdminAppeals>(`/admin/appeals?scope=${scope}&status=${status}`);
export const handleAppeal = (id: number, input: HandleAppealInput) => call<{ ok: true }>(`/admin/appeals/${id}`, json("PATCH", input));

// ── Umumiy ko'rinish ─────────────────────────────────────────────────

export const fetchAdminOverview = (period: StatsPeriod) =>
  call<AdminOverview>(`/admin/overview?period=${period}`).then((d) => ({ ...d, shops: d.shops.map((s) => ({ ...s, logoUrl: absoluteUrl(s.logoUrl) })) }));

// ── Market slaydlari ─────────────────────────────────────────────────

type Items = { items: AdminMarketSlide[] };
const SLIDES = "/admin/market/slides";

export const fetchSlides = () => call<Items>(SLIDES).then(withImages);
/** `key` null — yangi slayd. */
export const saveSlide = (key: string | null, input: MarketSlideInput): Promise<{ key: string; items: AdminMarketSlide[] }> =>
  call<Items & { key?: string }>(key ? `${SLIDES}/${key}` : SLIDES, json(key ? "PUT" : "POST", input)).then((d) => ({ key: key ?? d.key!, items: withImages(d) }));
export const showSlide = (key: string, visible: boolean) => call<Items>(`${SLIDES}/${key}`, json("PATCH", { visible })).then(withImages);
export const deleteSlide = (key: string) => call<Items>(`${SLIDES}/${key}`, { method: "DELETE" }).then(withImages);
export const orderSlides = (keys: string[]) => call<Items>("/admin/market/order", json("PUT", { keys })).then(withImages);
export const uploadSlideImage = (key: string, file: Blob) =>
  call<Items>(`${SLIDES}/${key}/image`, { method: "POST", headers: { "Content-Type": file.type }, body: file }).then(withImages);
export const resetSlideImage = (key: string) => call<Items>(`${SLIDES}/${key}/image`, { method: "DELETE" }).then(withImages);
