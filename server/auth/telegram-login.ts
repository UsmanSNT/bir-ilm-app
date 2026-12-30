/**
 * Bot orqali Telegram bilan kirish — telefon raqami so'ralmaydi.
 *
 * 1. Sayt yoki ilova so'rov ochadi (`verifier` faqat o'sha qurilmada qoladi) va ekranda ikki xonali raqam ko'rsatadi.
 * 2. Foydalanuvchi `t.me/<bot>?start=<kod>` ni ochadi; bot uchta raqamdan ekrandagisini tanlashni so'raydi.
 *    Raqam begona havolani tasodifan tasdiqlab yuborishdan saqlaydi: uni faqat kirayotgan qurilma ekrani ko'rsatadi.
 * 3. Tanlangach so'rovga Telegram'ning o'zi bergan profil yoziladi, qurilma esa kod va `verifier` bilan sessiyani oladi.
 *
 * So'rov `login_codes` da (kind `bot`): kod faqat xesh ko'rinishida, 10 daqiqa, bir martalik.
 */
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/server/db/client";
import { schema } from "@/server/db/client";
import { telegramCall } from "@/server/services/telegram-bot";
import { TELEGRAM_LOGIN_CODE, type AuthIntent, type ClientPlatform } from "@/shared/contract";
import { generateToken } from "./identity";
import { dropExpiredCodes } from "./link-codes";
import type { ProviderProfile } from "./providers";
import { hashToken } from "./sessions";

const { loginCodes } = schema;
const TTL_MS = 10 * 60_000;

type Payload = { number: number; options: number[]; platform: ClientPlatform; intent: AuthIntent; profile?: ProviderProfile };

const hashOf = (code: string) => hashToken(`bot:${code}`);

/** 10–99 oralig'idan uchta har xil raqam; birinchisi — to'g'risi. */
function pickNumbers(): number[] {
  const picked = new Set<number>();
  while (picked.size < 3) {
    const [byte] = crypto.getRandomValues(new Uint8Array(1));
    // 0–179 olinadi: 90 ga qoldiqsiz bo'linadi, ya'ni taqsimot tekis.
    if (byte < 180) picked.add(10 + (byte % 90));
  }
  return [...picked];
}

export async function createTelegramLogin(db: Database, userId: string, challenge: string, platform: ClientPlatform, intent: AuthIntent) {
  await dropExpiredCodes(db);
  const code = generateToken().slice(0, 48);
  const [number, ...others] = pickNumbers();
  const expiresAt = new Date(Date.now() + TTL_MS).toISOString();
  // Raqamlar o'sish tartibida: to'g'risining o'rni tasodifiy bo'ladi.
  const payload: Payload = { number, options: [number, ...others].sort((a, b) => a - b), platform, intent };
  await db.insert(loginCodes).values({ codeHash: await hashOf(code), userId, challenge, payload: JSON.stringify(payload), kind: "bot", expiresAt });
  return { code, number, expiresAt };
}

async function find(db: Database, code: string) {
  if (!TELEGRAM_LOGIN_CODE.test(code)) return null;
  const row = await db.query.loginCodes.findFirst({ where: and(eq(loginCodes.codeHash, await hashOf(code)), eq(loginCodes.kind, "bot")) });
  return row?.payload && row.expiresAt > new Date().toISOString() ? { ...row, payload: row.payload } : null;
}

export type TelegramLoginResult = { state: "waiting" | "gone" | "foreign" } | { state: "approved"; profile: ProviderProfile; intent: AuthIntent };

/** Qurilma natijani so'raydi. `foreign` — kod boshqa qurilmaniki; `gone` — bekor qilingan yoki muddati o'tgan. */
export async function takeTelegramLogin(db: Database, userId: string, code: string, verifier: string): Promise<TelegramLoginResult> {
  const row = await find(db, code);
  if (!row) return { state: "gone" };
  if (row.userId !== userId || row.challenge !== (await hashToken(verifier))) return { state: "foreign" };
  const { profile, intent } = JSON.parse(row.payload) as Payload;
  if (!profile) return { state: "waiting" };
  // Bir vaqtda kelgan ikki so'rovdan faqat bittasi oladi.
  const taken = await db.delete(loginCodes).where(eq(loginCodes.codeHash, row.codeHash)).returning({ codeHash: loginCodes.codeHash });
  return taken.length ? { state: "approved", profile, intent } : { state: "gone" };
}

// ── Botga kelgan xabarlar ───────────────────────────────────────────

const personSchema = z.object({
  id: z.number().int().positive(),
  first_name: z.string().default(""),
  last_name: z.string().optional(),
  username: z.string().optional(),
});
const chatSchema = z.object({ id: z.number().int(), type: z.string() });

export const telegramUpdateSchema = z.object({
  message: z.object({ chat: chatSchema, text: z.string().optional() }).optional(),
  callback_query: z.object({
    id: z.string(),
    from: personSchema,
    data: z.string().optional(),
    message: z.object({ message_id: z.number().int(), chat: chatSchema }).optional(),
  }).optional(),
});
export type TelegramUpdate = z.infer<typeof telegramUpdateSchema>;

const CANCEL = "x";
const TEXT = {
  hello: "Assalomu alaykum! Bu — Bir Ilm boti.\n\nHisobingizga kirish uchun saytda yoki ilovada «Telegram bilan kirish» tugmasini bosing.",
  gone: "Bu kirish so‘rovi eskirgan yoki allaqachon ishlatilgan. Bir Ilm’ga qaytib, «Telegram bilan kirish»ni qayta bosing.",
  done: "✅ Tasdiqlandi. Bir Ilm’ga qayting — hisobingiz ochiladi.",
  wrong: "Raqam mos kelmadi, kirish bekor qilindi. Bir Ilm’ga qaytib, qayta urinib ko‘ring.",
  cancelled: "Kirish bekor qilindi.",
};

const WHERE: Record<ClientPlatform, string> = { web: "birilm.uz saytida", android: "Bir Ilm ilovasida (Android)", ios: "Bir Ilm ilovasida (iPhone)" };

async function onStart(db: Database, token: string, chatId: number, code: string) {
  const row = code ? await find(db, code) : null;
  const payload = row ? (JSON.parse(row.payload) as Payload) : null;
  if (!payload || payload.profile) {
    await telegramCall(token, "sendMessage", { chat_id: chatId, text: code ? TEXT.gone : TEXT.hello });
    return;
  }
  await telegramCall(token, "sendMessage", {
    chat_id: chatId,
    text: `Hisobingizga ${WHERE[payload.platform]} kirilmoqda.\n\nEkranda ko‘rinib turgan raqamni tanlang.\n\nAgar hozir o‘zingiz kirmayotgan bo‘lsangiz yoki havolani sizga kimdir yuborgan bo‘lsa — «Bekor qilish»ni bosing.`,
    reply_markup: {
      inline_keyboard: [
        payload.options.map((n) => ({ text: String(n), callback_data: `l:${code}:${n}` })),
        [{ text: "Bekor qilish", callback_data: `l:${code}:${CANCEL}` }],
      ],
    },
  });
}

async function answer(db: Database, person: z.infer<typeof personSchema>, code: string, choice: string): Promise<string> {
  const row = await find(db, code);
  const payload = row ? (JSON.parse(row.payload) as Payload) : null;
  if (!row || !payload || payload.profile) return TEXT.gone;
  if (choice !== String(payload.number)) {
    await db.delete(loginCodes).where(eq(loginCodes.codeHash, row.codeHash));
    return choice === CANCEL ? TEXT.cancelled : TEXT.wrong;
  }
  const profile: ProviderProfile = {
    provider: "telegram",
    subject: String(person.id),
    email: null,
    name: [person.first_name, person.last_name].filter(Boolean).join(" ").trim() || person.username || "Kitobxon",
    avatarUrl: null,
  };
  // Shart: shu orada boshqa javob yozilmagan bo'lsin.
  const saved = await db
    .update(loginCodes)
    .set({ payload: JSON.stringify({ ...payload, profile } satisfies Payload) })
    .where(and(eq(loginCodes.codeHash, row.codeHash), eq(loginCodes.payload, row.payload)))
    .returning({ codeHash: loginCodes.codeHash });
  return saved.length ? TEXT.done : TEXT.gone;
}

/** Faqat shaxsiy suhbatdagi `/start` va tasdiq tugmalari; qolgani e'tiborsiz. */
export async function handleTelegramUpdate(db: Database, token: string, update: TelegramUpdate): Promise<void> {
  const { message, callback_query: query } = update;
  if (message?.chat.type === "private") {
    const start = /^\/start(?:@\w+)?(?:\s+(\S+))?\s*$/.exec(message.text ?? "");
    if (start) await onStart(db, token, message.chat.id, start[1] ?? "");
    return;
  }
  const choice = /^l:([a-f0-9]{48}):(\d{2}|x)$/.exec(query?.data ?? "");
  if (!query || !choice) return;
  const text = await answer(db, query.from, choice[1], choice[2]);
  await telegramCall(token, "answerCallbackQuery", { callback_query_id: query.id });
  if (query.message) await telegramCall(token, "editMessageText", { chat_id: query.message.chat.id, message_id: query.message.message_id, text });
}
