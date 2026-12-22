/**
 * Market tepasidagi aylanuvchi bannerlar. Do'kon egasi yoki menejeri o'z rasmi, matni va kitoblarini qo'yadi;
 * xaridor faqat faol do'konlarning yoqilgan bannerlarini ko'radi.
 * Rasmlar diskda: BIR_ILM_MEDIA_DIR/banners/<tasodifiy>.<ext>; fayl nomi har safar yangi (immutable kesh).
 */
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { and, asc, eq, inArray, type SQL } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { schema } from "@/server/db/client";
import { ApiException, badRequest, notFound } from "@/server/http/errors";
import { mediaRoot } from "./books";
import { hasImageSignature, IMAGE_EXT } from "./store-chat";
import { BANNER_LIMITS, type BannerInput, type ShopBanner } from "@/shared/contract";

const { books, shopBanners, shops } = schema;

export const BANNER_FILE = /^[a-z0-9]{16,32}\.(jpg|png|webp)$/;
export const bannerDir = () => path.join(mediaRoot(), "banners");

/** Bozorda bir vaqtda aylanadigan bannerlar soni. */
const PUBLIC_LIMIT = 10;

function parseIds(raw: string): string[] {
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

async function select(db: Database, where: SQL | undefined): Promise<ShopBanner[]> {
  const rows = await db
    .select({
      id: shopBanners.id,
      shopId: shopBanners.shopId,
      shopSlug: shops.slug,
      shopName: shops.name,
      color: shops.color,
      title: shopBanners.title,
      text: shopBanners.text,
      layout: shopBanners.layout,
      bookIds: shopBanners.bookIds,
      imageFile: shopBanners.imageFile,
      active: shopBanners.active,
    })
    .from(shopBanners)
    .innerJoin(shops, eq(shops.id, shopBanners.shopId))
    .where(where)
    .orderBy(asc(shopBanners.id));
  return rows.map(({ imageFile, bookIds, ...row }) => ({ ...row, bookIds: parseIds(bookIds), imageUrl: imageFile ? `/media/banners/${imageFile}` : null }));
}

/** Xaridorga: do'konlar navbatma-navbat — bitta do'kon hamma o'rinni egallab olmaydi. */
export async function listPublicBanners(db: Database): Promise<ShopBanner[]> {
  const byShop = new Map<string, ShopBanner[]>();
  for (const banner of await select(db, and(eq(shopBanners.active, true), eq(shops.status, "active")))) {
    byShop.set(banner.shopId, [...(byShop.get(banner.shopId) ?? []), banner]);
  }
  const out: ShopBanner[] = [];
  for (let turn = 0; turn < BANNER_LIMITS.perShop; turn += 1) {
    for (const own of byShop.values()) if (own[turn]) out.push(own[turn]);
  }
  return out.slice(0, PUBLIC_LIMIT);
}

export const listShopBanners = (db: Database, shopId: string) => select(db, eq(shopBanners.shopId, shopId));

/** Bannerga faqat shu do'konning o'z kitoblari qo'yiladi. */
async function assertOwnBooks(db: Database, shopId: string, ids: string[]): Promise<void> {
  if (!ids.length) return;
  const rows = await db.select({ id: books.id }).from(books).where(and(inArray(books.id, ids), eq(books.shopId, shopId), eq(books.kind, "store")));
  if (rows.length !== new Set(ids).size) throw new ApiException("validation_failed", "Kitob topilmadi.", 422, { bookIds: ["Faqat o‘z do‘koningiz kitoblarini tanlang."] });
}

const own = (shopId: string, id: number) => and(eq(shopBanners.id, id), eq(shopBanners.shopId, shopId));

async function ownRow(db: Database, shopId: string, id: number) {
  const row = await db.query.shopBanners.findFirst({ where: own(shopId, id), columns: { imageFile: true } });
  if (!row) throw notFound("Banner topilmadi.");
  return row;
}

const removeFile = async (file: string | null) => {
  if (file && BANNER_FILE.test(file)) await rm(path.join(bannerDir(), file), { force: true });
};

export async function createBanner(db: Database, shopId: string, input: BannerInput): Promise<{ id: number; items: ShopBanner[] }> {
  if ((await listShopBanners(db, shopId)).length >= BANNER_LIMITS.perShop) throw badRequest(`Bitta do‘kon ${BANNER_LIMITS.perShop} tagacha banner qo‘yadi.`);
  await assertOwnBooks(db, shopId, input.bookIds);
  const [row] = await db.insert(shopBanners).values({ ...input, shopId, bookIds: JSON.stringify(input.bookIds) }).returning({ id: shopBanners.id });
  return { id: row.id, items: await listShopBanners(db, shopId) };
}

export async function updateBanner(db: Database, shopId: string, id: number, input: BannerInput): Promise<ShopBanner[]> {
  await ownRow(db, shopId, id);
  await assertOwnBooks(db, shopId, input.bookIds);
  await db.update(shopBanners).set({ ...input, bookIds: JSON.stringify(input.bookIds) }).where(own(shopId, id));
  return listShopBanners(db, shopId);
}

export async function deleteBanner(db: Database, shopId: string, id: number): Promise<ShopBanner[]> {
  const row = await ownRow(db, shopId, id);
  await db.delete(shopBanners).where(own(shopId, id));
  await removeFile(row.imageFile);
  return listShopBanners(db, shopId);
}

export async function setBannerImage(db: Database, shopId: string, id: number, mime: string, bytes: Uint8Array): Promise<ShopBanner[]> {
  const row = await ownRow(db, shopId, id);
  if (!(mime in IMAGE_EXT)) throw badRequest("Faqat JPG, PNG yoki WebP rasm yuklang.");
  if (bytes.length > BANNER_LIMITS.imageBytes) throw new ApiException("bad_request", `Rasm ${BANNER_LIMITS.imageBytes / 1024 / 1024} MB dan oshmasin.`, 413);
  if (!hasImageSignature(mime, bytes.subarray(0, 16))) throw badRequest("Fayl rasm emas.");
  const file = `${crypto.randomUUID().replace(/-/g, "").slice(0, 24)}.${IMAGE_EXT[mime]}`;
  await mkdir(bannerDir(), { recursive: true });
  await writeFile(path.join(bannerDir(), file), bytes);
  await db.update(shopBanners).set({ imageFile: file }).where(own(shopId, id));
  await removeFile(row.imageFile);
  return listShopBanners(db, shopId);
}
