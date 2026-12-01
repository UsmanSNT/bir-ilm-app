/** Ijtimoiy tarmoq havolalari va qisqa videolar (faqat havola saqlanadi). */
import { desc, eq } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { schema } from "@/server/db/client";
import { badRequest, notFound, validationFailed } from "@/server/http/errors";
import {
  DONATION_LIMITS,
  EMPTY_DONATION,
  normalizeCardNumber,
  normalizeKrAccount,
  normalizePaymentUrl,
  type DonationInput,
  type DonationSettings,
  normalizeSocialUrl,
  parseVideoUrl,
  SOCIAL_KEYS,
  SOCIAL_LABELS,
  type AddVideoInput,
  type SiteLinks,
  type SiteLinksInput,
  type SiteVideo,
} from "@/shared/contract";

const { siteLinks, videoLinks, siteDonation } = schema;
const MAX_VIDEOS = 60;

export async function getSiteLinks(db: Database): Promise<SiteLinks> {
  const rows = await db.select().from(siteLinks);
  return Object.fromEntries(rows.map((r) => [r.key, r.url]));
}

/** Yuborilgan har bir tarmoq tekshiriladi; bo'sh qator havolani o'chiradi, yuborilmaganiga tegilmaydi. */
export async function saveSiteLinks(db: Database, input: SiteLinksInput): Promise<SiteLinks> {
  const stamp = new Date().toISOString();
  const errors: Record<string, string[]> = {};
  const ops: Array<{ key: (typeof SOCIAL_KEYS)[number]; url: string }> = [];
  for (const key of SOCIAL_KEYS) {
    const value = input[key];
    if (value === undefined) continue;
    const url = normalizeSocialUrl(key, value);
    if (url === null) errors[key] = [`${SOCIAL_LABELS[key]} havolasi noto'g'ri: shu tarmoqning o'z manzilini yozing.`];
    else ops.push({ key, url });
  }
  if (Object.keys(errors).length) throw validationFailed(errors);
  for (const { key, url } of ops) {
    if (!url) await db.delete(siteLinks).where(eq(siteLinks.key, key));
    else await db.insert(siteLinks).values({ key, url, updatedAt: stamp }).onConflictDoUpdate({ target: siteLinks.key, set: { url, updatedAt: stamp } });
  }
  return getSiteLinks(db);
}

const toVideo = (row: typeof videoLinks.$inferSelect): SiteVideo => ({
  id: row.id,
  platform: row.platform,
  url: row.url,
  externalId: row.externalId,
  title: row.title,
  createdAt: row.createdAt,
});

export async function listVideos(db: Database): Promise<SiteVideo[]> {
  const rows = await db.select().from(videoLinks).orderBy(desc(videoLinks.createdAt)).limit(MAX_VIDEOS);
  return rows.map(toVideo);
}

export async function addVideo(db: Database, userId: string, input: AddVideoInput): Promise<SiteVideo> {
  const parsed = parseVideoUrl(input.url);
  if (!parsed) throw badRequest("Faqat YouTube, Instagram yoki Facebook video havolasini qo'shing.");
  const existing = (await db.select().from(videoLinks).where(eq(videoLinks.url, parsed.url)))[0];
  if (existing) return toVideo(existing);
  const count = (await db.select({ id: videoLinks.id }).from(videoLinks)).length;
  if (count >= MAX_VIDEOS) throw badRequest(`Videolar ${MAX_VIDEOS} tadan oshmasin: eskisini o'chiring.`);
  const id = `vid_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
  const [row] = await db.insert(videoLinks).values({ id, ...parsed, title: input.title, createdBy: userId, createdAt: new Date().toISOString() }).returning();
  return toVideo(row);
}

export async function deleteVideo(db: Database, id: string): Promise<void> {
  const row = await db.query.videoLinks.findFirst({ where: eq(videoLinks.id, id), columns: { id: true } });
  if (!row) throw notFound("Video topilmadi.");
  await db.delete(videoLinks).where(eq(videoLinks.id, id));
}

// ── Donat ─────────────────────────────────────────────────────────

const DONATION_ROW = "main";

export async function getDonation(db: Database): Promise<DonationSettings> {
  const row = await db.query.siteDonation.findFirst({ where: eq(siteDonation.id, DONATION_ROW) });
  if (!row) return EMPTY_DONATION;
  return {
    cardNumber: row.cardNumber,
    cardHolder: row.cardHolder,
    clickUrl: row.clickUrl,
    paymeUrl: row.paymeUrl,
    krBank: row.krBank,
    krAccount: row.krAccount,
    krHolder: row.krHolder,
    note: row.note,
  };
}

/** Butun forma bir vaqtda saqlanadi: bo'sh maydon — o'sha usul o'chadi. Noto'g'ri qiymat bo'lsa hech narsa yozilmaydi. */
export async function saveDonation(db: Database, input: DonationInput): Promise<DonationSettings> {
  const errors: Record<string, string[]> = {};
  const cardNumber = normalizeCardNumber(input.cardNumber);
  if (cardNumber === null) errors.cardNumber = ["Karta raqami 16 ta raqamdan iborat bo'lsin."];
  const clickUrl = normalizePaymentUrl("click", input.clickUrl);
  if (clickUrl === null) errors.clickUrl = ["Click havolasi https://… va click.uz manzilida bo'lsin."];
  const paymeUrl = normalizePaymentUrl("payme", input.paymeUrl);
  if (paymeUrl === null) errors.paymeUrl = ["Payme havolasi https://… va payme.uz (yoki paycom.uz) manzilida bo'lsin."];
  const cardHolder = input.cardHolder.trim().replace(/\s+/g, " ").slice(0, DONATION_LIMITS.holder);
  const note = input.note.trim().slice(0, DONATION_LIMITS.note);
  if (cardHolder && !cardNumber) errors.cardNumber = ["Karta egasi yozilgan bo'lsa, karta raqamini ham kiriting."];
  const krAccount = normalizeKrAccount(input.krAccount);
  if (krAccount === null) errors.krAccount = ["Koreya hisob raqami 10–16 ta raqamdan iborat bo'lsin (chiziqcha mumkin)."];
  const krBank = input.krBank.trim().replace(/\s+/g, " ").slice(0, DONATION_LIMITS.bank);
  const krHolder = input.krHolder.trim().replace(/\s+/g, " ").slice(0, DONATION_LIMITS.holder);
  if (krAccount && !krBank) errors.krBank = ["Koreya hisob raqami uchun bank nomini yozing."];
  if ((krBank || krHolder) && !krAccount && krAccount !== null) errors.krAccount = ["Bank yoki egasi yozilgan bo'lsa, hisob raqamini ham kiriting."];
  if (Object.keys(errors).length) throw validationFailed(errors);

  const values = {
    cardNumber: cardNumber || null,
    cardHolder: cardHolder || null,
    clickUrl: clickUrl || null,
    paymeUrl: paymeUrl || null,
    krBank: krBank || null,
    krAccount: krAccount || null,
    krHolder: krHolder || null,
    note: note || null,
    updatedAt: new Date().toISOString(),
  };
  await db.insert(siteDonation).values({ id: DONATION_ROW, ...values }).onConflictDoUpdate({ target: siteDonation.id, set: values });
  return getDonation(db);
}
