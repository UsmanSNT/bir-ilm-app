/**
 * Murojaat va shikoyatlar: Bir Ilm sayti yoki bozordagi do'kon haqida. Bir Ilm admini ko'radi va javob beradi,
 * yuboruvchi javobni «Murojaatlarim» va qo'ng'iroqchada oladi.
 */
import { z } from "zod";

export const APPEAL_SCOPES = ["site", "shop"] as const;
export type AppealScope = (typeof APPEAL_SCOPES)[number];
export const APPEAL_KINDS = ["complaint", "request"] as const;
export type AppealKind = (typeof APPEAL_KINDS)[number];
export const APPEAL_KIND_LABELS: Record<AppealKind, string> = { complaint: "Shikoyat", request: "Murojaat" };
export const APPEAL_STATUSES = ["new", "closed"] as const;
export type AppealStatus = (typeof APPEAL_STATUSES)[number];
export const APPEAL_LIMITS = { body: 1500, reply: 1500, perDay: 5 } as const;

export type Appeal = {
  id: number;
  scope: AppealScope;
  /** Do'kon haqida bo'lsa — qaysi do'kon. */
  shopId: string | null;
  shopName: string | null;
  kind: AppealKind;
  body: string;
  status: AppealStatus;
  reply: string;
  handledAt: string | null;
  createdAt: string;
};
export type AdminAppeal = Appeal & { userId: string; userName: string; username: string | null; handledByName: string | null };
export type AdminAppeals = { items: AdminAppeal[]; counts: Record<AppealStatus, number> };

export const createAppealSchema = z
  .object({
    scope: z.enum(APPEAL_SCOPES),
    shopId: z.string().trim().min(1).max(64).nullable().default(null),
    kind: z.enum(APPEAL_KINDS),
    body: z.string().trim().min(10, "Batafsilroq yozing (kamida 10 belgi).").max(APPEAL_LIMITS.body),
  })
  .refine((v) => (v.scope === "shop") === (v.shopId !== null), { message: "Do‘kon ko‘rsatilmagan.", path: ["shopId"] });
export type CreateAppealInput = z.infer<typeof createAppealSchema>;

export const appealsQuerySchema = z.object({ scope: z.enum(APPEAL_SCOPES), status: z.enum(APPEAL_STATUSES).default("new") });
export type AppealsQuery = z.infer<typeof appealsQuerySchema>;

/** Admin: javob yozib yopish, javobsiz yopish (`reply` bo'sh) yoki qayta ochish. */
export const handleAppealSchema = z.object({ status: z.enum(APPEAL_STATUSES), reply: z.string().trim().max(APPEAL_LIMITS.reply).default("") });
export type HandleAppealInput = z.infer<typeof handleAppealSchema>;
