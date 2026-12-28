/**
 * Market tepasidagi aylanuvchi joy (karusel): do'konlar bannerlari (`shop_banners`) va marketning o'z slaydlari
 * (`market_slides`) bitta ro'yxatda. Bir Ilm admini hammasini tartiblaydi, yashiradi, rasm va matnini almashtiradi.
 */
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { schema } from "@/server/db/client";
import { ApiException, badRequest, notFound } from "@/server/http/errors";
import { deleteBanner, parseIds, removeBannerFile, setBannerImage, updateBanner, writeBannerFile } from "./shop-banners";
import { MARKET_CUSTOM_LIMIT, MARKET_SLIDE_KEY, type AdminMarketSlide, type MarketSlide, type MarketSlideInput } from "@/shared/contract";

const { books, marketSlides, shopBanners, shops } = schema;

/** Bir vaqtda aylanadigan slaydlar soni. */
const PUBLIC_LIMIT = 12;
/** Do'kon rangi bo'lmagan slaydlar foni (rasm yuklanmasa ko'rinadi). */
const SLIDE_COLORS = { new: "#143737", sale: "#1b2450", open: "#7a3b22", custom: "#143737" } as const;

type Row = AdminMarketSlide & { position: number | null; turn: number };

/** Hamma slaydlar xaridorga chiqadigan tartibda: admin tartiblaganlari, keyin yangi bannerlar navbatma-navbat, oxirida market slaydlari. */
async function allSlides(db: Database): Promise<AdminMarketSlide[]> {
  const shopColumns = { shopSlug: shops.slug, shopName: shops.name, shopStatus: shops.status, color: shops.color };
  const [banners, own] = await Promise.all([
    db
      .select({
        id: shopBanners.id, shopId: shopBanners.shopId, title: shopBanners.title, text: shopBanners.text, layout: shopBanners.layout,
        bookIds: shopBanners.bookIds, imageFile: shopBanners.imageFile, active: shopBanners.active, hidden: shopBanners.hidden, position: shopBanners.position,
        ...shopColumns,
      })
      .from(shopBanners)
      .innerJoin(shops, eq(shops.id, shopBanners.shopId))
      .orderBy(shopBanners.id),
    db
      .select({
        id: marketSlides.id, kind: marketSlides.kind, shopId: marketSlides.shopId, title: marketSlides.title, text: marketSlides.text, layout: marketSlides.layout,
        bookIds: marketSlides.bookIds, imageFile: marketSlides.imageFile, active: marketSlides.active, position: marketSlides.position,
        ...shopColumns,
      })
      .from(marketSlides)
      .leftJoin(shops, eq(shops.id, marketSlides.shopId))
      .orderBy(marketSlides.id),
  ]);

  const imageUrl = (file: string | null) => (file ? `/media/banners/${file}` : null);
  const turns = new Map<string, number>();
  const rows: Row[] = [
    ...banners.map(({ shopStatus, imageFile, bookIds, ...row }): Row => {
      // Do'konlar navbatma-navbat chiqadi — bitta do'kon hamma o'rinni egallab olmaydi.
      const turn = turns.get(row.shopId) ?? 0;
      const shown = row.active && !row.hidden && shopStatus === "active";
      if (shown && row.position === null) turns.set(row.shopId, turn + 1);
      return { ...row, key: `b${row.id}`, source: "shop", bookIds: parseIds(bookIds), imageUrl: imageUrl(imageFile), shown, turn };
    }),
    ...own.map(({ kind, shopStatus, imageFile, bookIds, color, ...row }): Row => {
      const linked = shopStatus === "active";
      return {
        ...row,
        key: `m${row.id}`,
        source: kind,
        shopId: linked ? row.shopId : null,
        shopSlug: linked ? row.shopSlug : null,
        shopName: linked ? row.shopName : null,
        color: linked && color ? color : SLIDE_COLORS[kind],
        bookIds: parseIds(bookIds),
        imageUrl: imageUrl(imageFile),
        hidden: false,
        shown: row.active,
        turn: Number.MAX_SAFE_INTEGER,
      };
    }),
  ];
  rows.sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity) || a.turn - b.turn || a.id - b.id);

  let free = PUBLIC_LIMIT;
  return rows.map(({ position: _position, turn: _turn, ...slide }) => ({ ...slide, shown: slide.shown && free-- > 0 }));
}

export const listAdminSlides = allSlides;

/** Xaridorga ko'rinadiganlari. */
export async function listPublicSlides(db: Database): Promise<MarketSlide[]> {
  return (await allSlides(db)).filter((slide) => slide.shown).map(({ shown: _shown, ...slide }) => slide);
}

type Ref = { own: boolean; id: number };
function parseKey(key: string | undefined): Ref {
  if (!key || !MARKET_SLIDE_KEY.test(key)) throw badRequest("Slayd ko‘rsatilmagan.");
  return { own: key[0] === "m", id: Number(key.slice(1)) };
}

async function bannerShop(db: Database, id: number): Promise<string> {
  const row = await db.query.shopBanners.findFirst({ where: eq(shopBanners.id, id), columns: { shopId: true } });
  if (!row) throw notFound("Banner topilmadi.");
  return row.shopId;
}

async function slideRow(db: Database, id: number) {
  const row = await db.query.marketSlides.findFirst({ where: eq(marketSlides.id, id), columns: { kind: true, imageFile: true } });
  if (!row) throw notFound("Slayd topilmadi.");
  return row;
}

/** Market slaydiga sotuvdagi istalgan do'kon kitobi va faqat faol do'kon havolasi qo'yiladi. */
async function slideValues(db: Database, input: MarketSlideInput) {
  if (input.shopId) {
    const shop = await db.query.shops.findFirst({ where: and(eq(shops.id, input.shopId), eq(shops.status, "active")), columns: { id: true } });
    if (!shop) throw new ApiException("validation_failed", "Do‘kon topilmadi.", 422, { shopId: ["Faol do‘konni tanlang."] });
  }
  if (input.bookIds.length) {
    const rows = await db.select({ id: books.id }).from(books).where(and(inArray(books.id, input.bookIds), eq(books.kind, "store")));
    if (rows.length !== new Set(input.bookIds).size) throw new ApiException("validation_failed", "Kitob topilmadi.", 422, { bookIds: ["Tanlangan kitob endi do‘konda yo‘q."] });
  }
  return { ...input, bookIds: JSON.stringify(input.bookIds) };
}

export async function createSlide(db: Database, input: MarketSlideInput): Promise<string> {
  const values = await slideValues(db, input);
  const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(marketSlides).where(eq(marketSlides.kind, "custom"));
  if (Number(n) >= MARKET_CUSTOM_LIMIT) throw badRequest(`Ko‘pi bilan ${MARKET_CUSTOM_LIMIT} ta slayd qo‘shiladi.`);
  const [row] = await db.insert(marketSlides).values({ ...values, kind: "custom" }).returning({ id: marketSlides.id });
  return `m${row.id}`;
}

export async function updateSlide(db: Database, key: string | undefined, input: MarketSlideInput): Promise<void> {
  const ref = parseKey(key);
  if (!ref.own) {
    // Do'kon banneri: kitoblar o'sha do'konniki bo'lib qoladi, «yoqilgan» holatini do'kon o'zi boshqaradi.
    const banner = await db.query.shopBanners.findFirst({ where: eq(shopBanners.id, ref.id), columns: { shopId: true, active: true } });
    if (!banner) throw notFound("Banner topilmadi.");
    const { title, text, layout, bookIds } = input;
    await updateBanner(db, banner.shopId, ref.id, { title, text, layout, bookIds, active: banner.active });
    return;
  }
  await slideRow(db, ref.id);
  await db.update(marketSlides).set(await slideValues(db, input)).where(eq(marketSlides.id, ref.id));
}

export async function setSlideVisible(db: Database, key: string | undefined, visible: boolean): Promise<void> {
  const ref = parseKey(key);
  if (ref.own) {
    await slideRow(db, ref.id);
    await db.update(marketSlides).set({ active: visible }).where(eq(marketSlides.id, ref.id));
  } else {
    await bannerShop(db, ref.id);
    await db.update(shopBanners).set({ hidden: !visible }).where(eq(shopBanners.id, ref.id));
  }
}

export async function deleteSlide(db: Database, key: string | undefined): Promise<void> {
  const ref = parseKey(key);
  if (!ref.own) {
    await deleteBanner(db, await bannerShop(db, ref.id), ref.id);
    return;
  }
  const row = await slideRow(db, ref.id);
  if (row.kind !== "custom") throw badRequest("Tayyor slayd o‘chirilmaydi — uni yashirib qo‘ying.");
  await db.delete(marketSlides).where(eq(marketSlides.id, ref.id));
  await removeBannerFile(row.imageFile);
}

export async function setSlideImage(db: Database, key: string | undefined, mime: string, bytes: Uint8Array): Promise<void> {
  const ref = parseKey(key);
  if (!ref.own) {
    await setBannerImage(db, await bannerShop(db, ref.id), ref.id, mime, bytes);
    return;
  }
  const row = await slideRow(db, ref.id);
  const file = await writeBannerFile(mime, bytes);
  await db.update(marketSlides).set({ imageFile: file }).where(eq(marketSlides.id, ref.id));
  await removeBannerFile(row.imageFile);
}

/** Yuklangan rasmni olib tashlaydi: tayyor slayd asl rasmiga, qolganlari rangli fonga qaytadi. */
export async function clearSlideImage(db: Database, key: string | undefined): Promise<void> {
  const ref = parseKey(key);
  const table = ref.own ? marketSlides : shopBanners;
  const [row] = await db.select({ imageFile: table.imageFile }).from(table).where(eq(table.id, ref.id));
  if (!row) throw notFound("Slayd topilmadi.");
  await db.update(table).set({ imageFile: null }).where(eq(table.id, ref.id));
  await removeBannerFile(row.imageFile);
}

/** To'liq tartib. Ro'yxatda yo'q slayd (shu orada qo'shilgan) tartiblanmagan bo'lib oxiriga tushadi. */
export async function orderSlides(db: Database, keys: string[]): Promise<void> {
  const refs = [...new Set(keys)].map(parseKey);
  await db.batch([
    db.update(shopBanners).set({ position: null }).where(isNotNull(shopBanners.position)),
    db.update(marketSlides).set({ position: null }).where(isNotNull(marketSlides.position)),
    ...refs.map((ref, index) => (ref.own
      ? db.update(marketSlides).set({ position: index }).where(eq(marketSlides.id, ref.id))
      : db.update(shopBanners).set({ position: index }).where(eq(shopBanners.id, ref.id)))),
  ]);
}
