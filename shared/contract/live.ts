/** Jonli suhbat shartnomasi — web, Android va iOS uchun. */
import { z } from "zod";
import { CURSOR_MAX_LENGTH } from "./common";
import type { UserRole } from "./roles";

export const LIVE_SESSION_STATUSES = ["planned", "live", "ended"] as const;
export type LiveSessionStatus = (typeof LIVE_SESSION_STATUSES)[number];

/** `public` — hamma; `team` — faqat admin va moderatorlar. */
export const LIVE_AUDIENCES = ["public", "team"] as const;
export type LiveAudience = (typeof LIVE_AUDIENCES)[number];

export const LIVE_ROLES = ["listener", "speaker", "moderator"] as const;
export type LiveRole = (typeof LIVE_ROLES)[number];

export const LIMITS_LIVE = {
  title: 200,
  messageBody: 500,
  /**
   * Izohlar suzib o'tadi: bitta qatnashchi `messageWindowMs` ichida `messageBurst` tadan ko'p yozsa,
   * qolganlari rad etiladi — oqim bir kishining xabarlari bilan to'lib ketmasin.
   */
  messageBurst: 5,
  messageWindowMs: 10_000,
  /** Yozuvning bitta bo'lagi (brauzer har 10 soniyada yuboradi). */
  recordingChunkBytes: 8 * 1024 * 1024,
  /** Bitta xom yozuv: 2 GB. */
  recordingBytes: 2 * 1024 * 1024 * 1024,
  /** Ishlov berilgan audio: 1 GB. */
  archiveBytes: 1024 * 1024 * 1024,
} as const;

const trimmed = (max: number) => z.string().trim().max(max);

export const createLiveSessionSchema = z
  .object({
    bookTitle: trimmed(160).min(1, "Mavzu yoki kitob nomini yozing."),
    title: trimmed(LIMITS_LIVE.title).min(1, "Sarlavhani yozing."),
    scheduledAt: z.string().datetime({ message: "ISO 8601 format kerak." }),
    /** Kimlar uchun. `team` — faqat admin va moderatorlar ko'radi va qo'shiladi. */
    audience: z.enum(LIVE_AUDIENCES).default("public"),
    /** Bo'lsa — bosh sahifa yangiliklarida (va qo'ng'iroqchada) e'lon ham joylanadi. Jamoa suhbati e'lon qilinmaydi. */
    announcement: z
      .object({ title: trimmed(160).min(1), body: trimmed(2000).min(1) })
      .optional(),
  })
  .refine((value) => !(value.audience === "team" && value.announcement), {
    message: "Jamoa suhbati e'lon qilinmaydi.",
    path: ["announcement"],
  });

export const liveMessageSchema = z.object({
  body: trimmed(LIMITS_LIVE.messageBody).min(1, "Xabarni yozing."),
});

/** Suhbat izohlari oynasi (admin/moderator): eskidan yangiga, sahifalab. */
export const liveMessagesQuerySchema = z.object({
  cursor: z.string().max(CURSOR_MAX_LENGTH).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});
export type LiveMessagesQuery = z.infer<typeof liveMessagesQuerySchema>;

export type CreateLiveSessionInput = z.infer<typeof createLiveSessionSchema>;

/** Rejalashtirilgan suhbatni o'zgartirish (admin): vaqt, sarlavha, kitob. */
export const updateLiveSessionSchema = z
  .object({
    bookTitle: trimmed(160).min(1, "Kitob nomini yozing.").optional(),
    title: trimmed(LIMITS_LIVE.title).min(1, "Sarlavhani yozing.").optional(),
    scheduledAt: z.string().datetime({ message: "ISO 8601 format kerak." }).optional(),
    /** Bo'lsa — «vaqt o'zgardi» e'loni bosh sahifaga joylanadi. */
    announcement: z.object({ title: trimmed(160).min(1), body: trimmed(2000).min(1) }).optional(),
  })
  .refine((v) => v.bookTitle !== undefined || v.title !== undefined || v.scheduledAt !== undefined, {
    message: "O'zgartiriladigan maydon yo'q.",
  });
export type UpdateLiveSessionInput = z.infer<typeof updateLiveSessionSchema>;
export type LiveMessageInput = z.infer<typeof liveMessageSchema>;

export type LiveSession = {
  id: string;
  bookTitle: string;
  title: string;
  status: LiveSessionStatus;
  scheduledAt: string;
  startedAt: string | null;
  endedAt: string | null;
  moderatorId: string;
  /** Kimlar uchun; `team` suhbatni faqat admin va moderatorlar ko'radi. */
  audience: LiveAudience;
  participantCount: number;
  /**
   * Izohlar soni — faqat admin/moderatorga; boshqalarga doim 0. Izohlar efirda suzib o'tadi,
   * suhbatdan keyin ularni faqat admin va moderator «Suhbat izohlari» oynasida ko'radi.
   */
  messageCount: number;
  /** Hozir yozib olinmoqda (hamma ko'radi — qatnashchilar bilishi kerak). */
  recording: boolean;
  /** Ishlov berilgan, hammaga ochiq audio. null — hali joylanmagan (tugagan suhbat faqat adminlarga ko'rinadi). */
  archive: { url: string; seconds: number; bytes: number } | null;
  /** Xom yozuvlar — faqat admin/moderatorga; boshqalarga doim bo'sh. */
  recordings: LiveRecording[];
};

export type LiveRecording = {
  id: string;
  /** Yuklab olish manzili (faqat admin/moderator ochadi). */
  url: string;
  mime: string;
  bytes: number;
  seconds: number;
  createdAt: string;
};

export type LiveParticipant = {
  userId: string;
  name: string;
  role: LiveRole;
  handRaised: boolean;
};

export type LiveMessage = {
  id: number;
  userId: string;
  userName: string;
  body: string;
  createdAt: string;
};

export type LiveMedia = {
  /** LiveKit serveri manzili (ws:// yoki wss://). */
  url: string;
  /** Shu xona va shu foydalanuvchi uchun qisqa muddatli ruxsat. */
  token: string;
};

/**
 * Telefon ilovasi ekranni alohida media-ulanish orqali uzatadi (WebView'da ekran olish yo'q). Bu ulanishning
 * nomi — foydalanuvchi id'si va shu qo'shimcha; qatnashchilar ro'yxatida u alohida odam bo'lib ko'rinmaydi.
 */
const SCREEN_SUFFIX = "::screen";

export const screenIdentity = (userId: string): string => userId + SCREEN_SUFFIX;

/** Media-ulanish nomidan foydalanuvchi id'si. */
export const mediaOwner = (identity: string): string =>
  identity.endsWith(SCREEN_SUFFIX) ? identity.slice(0, -SCREEN_SUFFIX.length) : identity;

// ── WebSocket xabar tiplari ─────────────────────────────────────────

/** Mijozdan serverga. */
export type WsClientMessage =
  | { type: "join"; sessionId: string; token: string }
  | { type: "leave" }
  | { type: "chat"; body: string }
  | { type: "hand"; raised: boolean }
  /** Ilovadan ekran ulashish uchun alohida ruxsat; javobi — `screen_token`. */
  | { type: "screen" }
  | { type: "mod:grant_speaker"; targetUserId: string }
  | { type: "mod:revoke_speaker"; targetUserId: string }
  | { type: "mod:kick"; targetUserId: string; /** Shu suhbatga qayta kira olmasin. */ block?: boolean }
  | { type: "mod:delete_message"; messageId: number }
  | { type: "mod:start" }
  | { type: "mod:end" }
  /** Faqat admin: yozib olishni yoqish/o'chirish; `paused` — yozuv pauzada (davom ettirish mumkin). */
  | { type: "mod:recording"; on: boolean; paused?: boolean };

/** Serverdan mijozga. */
export type WsServerMessage =
  | {
      type: "joined";
      session: LiveSession;
      participants: LiveParticipant[];
      /** Oxirgi izohlar — faqat admin/moderatorga; boshqalarga doim bo'sh (izoh tarixi ko'rsatilmaydi). */
      recentMessages: LiveMessage[];
      /** Ulangan foydalanuvchining o'zi. */
      you: { userId: string; role: UserRole };
      /** Ovoz/video serveriga ulanish. `null` — media server sozlanmagan yoki suhbat tugagan. */
      media: LiveMedia | null;
    }
  /** `login_required` — mehmon qo'shilmoqchi bo'ldi: UI kirish oynasini ochadi. */
  | { type: "error"; message: string; code?: "login_required" }
  /** `null` — so'z berilmagan, suhbat tugagan yoki media server sozlanmagan. */
  | { type: "screen_token"; media: LiveMedia | null }
  | { type: "participant_joined"; participant: LiveParticipant; count: number }
  | { type: "participant_left"; userId: string; count: number }
  | { type: "chat"; message: LiveMessage }
  | { type: "hand_update"; userId: string; raised: boolean }
  | { type: "role_update"; userId: string; role: LiveRole }
  | { type: "message_deleted"; messageId: number }
  /** `replaced` — shu hisob boshqa qurilmadan kirdi: yangisi qoladi, eskisi chiqariladi. `blocked` — shu suhbatga kira olmaydi. */
  | { type: "kicked"; reason?: "replaced" | "blocked" }
  | { type: "session_started"; startedAt: string }
  | { type: "session_ended"; endedAt: string }
  | { type: "recording"; active: boolean; paused?: boolean };

/** Suhbatni kim boshlaydi, yozib oladi va tugatadi (server va ekran uchun bitta qoida): admin — har qanday; moderator — o'zi ochgan suhbatni. */
export function canHostLiveSession(role: UserRole, session: { moderatorId: string }, userId: string): boolean {
  return role === "admin" || (role === "moderator" && session.moderatorId === userId);
}
