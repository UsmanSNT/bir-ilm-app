/**
 * Hisob holati: active | blocked | deleted. Bitta manba — HTTP identifikatsiya, kirish (sessiya ochish) va
 * WebSocket shu yerdan so'raydi. Bu modul boshqa xizmatlarga bog'liq emas (identity.ts ham import qiladi).
 */
import { eq } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { schema } from "@/server/db/client";
import { forbidden } from "@/server/http/errors";

const { users } = schema;

/** Bazada yo'q foydalanuvchi — hali hech narsa yozmagan mehmon, ya'ni faol. */
export async function isActiveUser(db: Database, userId: string): Promise<boolean> {
  const row = await db.query.users.findFirst({ where: eq(users.id, userId), columns: { status: true } });
  return !row || row.status === "active";
}

/** Bloklangan yoki o'chirilgan hisobga sessiya ochilmaydi. */
export async function assertCanSignIn(db: Database, userId: string): Promise<void> {
  const row = await db.query.users.findFirst({ where: eq(users.id, userId), columns: { status: true, statusReason: true } });
  if (!row || row.status === "active") return;
  if (row.status === "deleted") throw forbidden("Bu hisob o‘chirilgan. Savol bo‘lsa, Bir Ilm jamoasiga yozing.");
  throw forbidden(`Hisobingiz bloklangan.${row.statusReason ? ` Sabab: ${row.statusReason}.` : ""} Savol bo‘lsa, Bir Ilm jamoasiga yozing.`);
}

/** Hisobini egasi o'zi o'chirgan (server/services/account-delete.ts): qator faqat eski buyurtma va suhbatlar uchun qolgan. */
export async function isSelfDeleted(db: Database, userId: string): Promise<boolean> {
  const row = await db.query.users.findFirst({ where: eq(users.id, userId), columns: { status: true, statusBy: true } });
  return row?.status === "deleted" && row.statusBy === userId;
}
