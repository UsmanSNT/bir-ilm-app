import { sql } from "drizzle-orm";
import { check, index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const readingPosts = sqliteTable("reading_posts", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  book: text("book").notNull(),
  body: text("body").notNull(),
  /** post — oddiy post; announcement — admin/moderator e'loni (bosh sahifadagi yangiliklarda). */
  kind: text("kind", { enum: ["post", "announcement"] }).notNull().default("post"),
  /** post — lentadagi qisqa post; article — sarlavhali uzun maqola; card — rangli karta (stikerlar bilan). */
  format: text("format", { enum: ["post", "article", "card"] }).notNull().default("post"),
  /** Maqola yoki e'lon sarlavhasi (oddiy postda bo'sh bo'lishi mumkin). */
  title: text("title").notNull().default(""),
  /**
   * Formatlangan matn — `shared/contract/community.ts` dagi bloklar (JSON).
   * null — eski post: `body` oddiy matn sifatida ko'rsatiladi.
   * `body` doim to'ldiriladi (matnli nusxa: qidiruv, e'lonlar, eski mijozlar uchun).
   */
  content: text("content"),
  /** Karta dizayni (JSON, `cardDesignSchema`); faqat format = card. */
  design: text("design"),
  editedAt: text("edited_at"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [
  index("idx_posts_kind").on(t.kind, t.createdAt),
  index("idx_posts_created").on(t.createdAt),
  index("idx_posts_user").on(t.userId),
  // Lenta (created_at, id) juftligi bo'yicha tartiblanadi va shu juftlik
  // kursor sifatida ishlatiladi, shuning uchun indeks ham kompozit.
  index("idx_posts_feed").on(t.createdAt, t.id),
  index("idx_posts_user_feed").on(t.userId, t.createdAt, t.id),
]);

export const postReplies = sqliteTable("post_replies", {
  id: text("id").primaryKey(),
  postId: text("post_id").notNull().references(() => readingPosts.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  /** Qaysi izohga javob (shu postdagi izoh); null — postning o'ziga izoh. */
  parentId: text("parent_id"),
  body: text("body").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [index("idx_replies_post").on(t.postId, t.createdAt)]);

/**
 * Shaxsiy bildirishnomalar (qo'ng'iroqcha): postingizga reaksiya, izoh yoki izohingizga javob.
 * Faqat o'qilmaganlari saqlanadi — foydalanuvchi ochgan bildirishnoma o'chiriladi.
 * ID deterministik (`r:<post>:<actor>`, `c:<izoh>`, `p:<izoh>`), shuning uchun bir hodisa ikki marta yozilmaydi.
 */
export const notifications = sqliteTable("notifications", {
  id: text("id").primaryKey(),
  /** Kimga (post yoki izoh egasi). */
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  /** Kim (reaksiya bildirgan yoki izoh yozgan). */
  actorId: text("actor_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  /** reaction — postga reaksiya; reply — postga izoh; reply_to_reply — izohga javob. */
  type: text("type", { enum: ["reaction", "reply", "reply_to_reply"] }).notNull(),
  postId: text("post_id").notNull().references(() => readingPosts.id, { onDelete: "cascade" }),
  /** Yangi izoh (izoh turlarida); reaksiyada null. */
  replyId: text("reply_id").references(() => postReplies.id, { onDelete: "cascade" }),
  emoji: text("emoji").notNull().default(""),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [
  index("idx_notifications_user").on(t.userId, t.createdAt),
  index("idx_notifications_post").on(t.postId),
  index("idx_notifications_reply").on(t.replyId),
]);

/**
 * O'qilgan umumiy bildirishnomalar (hammaga bitta: «yangi hafta kitobi»). Har foydalanuvchiga alohida qator
 * tarqatilmaydi — faqat ochganlari shu yerga yoziladi.
 */
export const notificationReads = sqliteTable("notification_reads", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  notificationId: text("notification_id").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [primaryKey({ columns: [t.userId, t.notificationId] })]);

/** Postga shikoyat: bir foydalanuvchi bir postga bir marta. */
export const postReports = sqliteTable("post_reports", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  postId: text("post_id").notNull().references(() => readingPosts.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  reason: text("reason").notNull().default(""),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [uniqueIndex("idx_reports_post_user").on(t.postId, t.userId)]);

/**
 * Post rasmlari va videolari. Avval yuklanadi (post_id = null), post joylanganda
 * unga bog'lanadi. Fayl: BIR_ILM_MEDIA_DIR/posts/<id>.<kengaytma>.
 */
export const postMedia = sqliteTable("post_media", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  postId: text("post_id").references(() => readingPosts.id, { onDelete: "set null" }),
  kind: text("kind", { enum: ["image", "video"] }).notNull(),
  mime: text("mime").notNull(),
  /** Fayl nomi; yuklash tugamaguncha null. */
  file: text("file"),
  bytes: integer("bytes").notNull(),
  width: integer("width").notNull().default(0),
  height: integer("height").notNull().default(0),
  seconds: integer("seconds").notNull().default(0),
  /** attachment — post tepasidagi albom; inline — matn ichidagi rasm/video. */
  role: text("role", { enum: ["attachment", "inline"] }).notNull().default("attachment"),
  position: integer("position").notNull().default(0),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [
  index("idx_post_media_post").on(t.postId, t.position),
  index("idx_post_media_user").on(t.userId, t.createdAt),
]);

/** Reaksiya: bir foydalanuvchi bir postga bitta (Telegram kabi — bosilsa almashadi). */
export const postReactions = sqliteTable("post_reactions", {
  postId: text("post_id").notNull().references(() => readingPosts.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  emoji: text("emoji").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [
  uniqueIndex("idx_reactions_post_user").on(t.postId, t.userId),
  index("idx_reactions_post").on(t.postId, t.emoji),
]);

/**
 * Post ko'rishlari: har bir ko'ruvchi postni bir marta hisoblanadi (lentada saralash uchun).
 * viewer_id mehmon bo'lishi ham mumkin, shuning uchun users'ga bog'lanmaydi.
 */
export const postViews = sqliteTable("post_views", {
  postId: text("post_id").notNull().references(() => readingPosts.id, { onDelete: "cascade" }),
  viewerId: text("viewer_id").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [primaryKey({ columns: [t.postId, t.viewerId] })]);

export const readerFollows = sqliteTable("reader_follows", {
  followerId: text("follower_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  followedId: text("followed_id").notNull().references(() => users.id, { onDelete: "cascade" }),
}, (t) => [uniqueIndex("idx_follow_pair").on(t.followerId, t.followedId), index("idx_follow_target").on(t.followedId)]);

/** Bloklangan kitobxonlar: `userId` ularning post va izohlarini ko'rmaydi, ular esa unga yoza olmaydi. */
export const userBlocks = sqliteTable("user_blocks", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  blockedId: text("blocked_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [primaryKey({ columns: [t.userId, t.blockedId] }), index("idx_user_blocks_blocked").on(t.blockedId)]);

export const focusSessions = sqliteTable("focus_sessions", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  minutes: integer("minutes").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [index("idx_focus_user").on(t.userId)]);

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull().default("Kitobxon"),
  email: text("email"),
  bio: text("bio").notNull().default(""),
  /** user | moderator | admin */
  role: text("role", { enum: ["user", "moderator", "admin"] }).notNull().default("user"),
  avatarUrl: text("avatar_url"),
  /** Shaxsiy sahifa orqa foni: /media/profile/<fayl>. */
  coverUrl: text("cover_url"),
  /** Tahallus (@...): kichik harf, yagona; null — tanlanmagan. */
  username: text("username"),
  /** Tug'ilgan sana (YYYY-MM-DD) — faqat egasiga ko'rinadi. */
  birthDate: text("birth_date"),
  /** Jins — faqat egasiga ko'rinadi. */
  gender: text("gender", { enum: ["male", "female"] }),
  /** Kasb / soha: profilda ko'rinadi. */
  profession: text("profession").notNull().default(""),
  /** active — oddiy; blocked — admin blokladi; deleted — admin o'chirdi (yumshoq: tiklash mumkin). */
  status: text("status", { enum: ["active", "blocked", "deleted"] }).notNull().default("active"),
  /** Bloklash/o'chirish sababi (blokda foydalanuvchiga kirishda ko'rsatiladi). */
  statusReason: text("status_reason").notNull().default(""),
  statusAt: text("status_at"),
  /** Holatni o'zgartirgan admin. */
  statusBy: text("status_by"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [uniqueIndex("idx_users_username").on(t.username), index("idx_users_status").on(t.status)]);

/**
 * Kirish (login) sessiyalari: token xeshi → foydalanuvchi.
 * Bu yerda bo'lmagan token eski mehmon tartibida `reader_<xesh>` bo'lib qoladi.
 */
export const userSessions = sqliteTable("user_sessions", {
  tokenHash: text("token_hash").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [index("idx_sessions_user").on(t.userId)]);

/**
 * Bir martalik kirish kodlari (faqat xeshi saqlanadi):
 *   link    — boshqa qurilmani ulash, 6 xonali, 10 daqiqa;
 *   flow    — ilova brauzerda Google/Telegram oqimini boshladi (qaysi ilova foydalanuvchisi uchun);
 *   handoff — brauzer kirishni tugatdi, ilova tokenni `challenge` tasdig'i bilan oladi.
 */
export const loginCodes = sqliteTable("login_codes", {
  codeHash: text("code_hash").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: text("expires_at").notNull(),
  kind: text("kind", { enum: ["link", "flow", "handoff", "bot"] }).notNull().default("link"),
  /** Ilova oqimi: SHA-256(verifier) — kodni ushlab olgan boshqa ilova uni ishlata olmaydi. */
  challenge: text("challenge"),
  /** bot: ekrandagi raqam va (tasdiqlangach) profil — server/auth/telegram-login.ts. handoff: tasdiqlangan Google/Telegram profili (JSON) — akkaunt ilova kodni qaytarganda bog'lanadi. */
  payload: text("payload"),
},(t) => [index("idx_login_codes_user").on(t.userId)]);

/** Google / Telegram hisoblari — bitta foydalanuvchiga bir nechtasi bog'lanishi mumkin. */
export const authAccounts = sqliteTable("auth_accounts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  provider: text("provider", { enum: ["google", "telegram", "email"] }).notNull(),
  /** Provayderdagi doimiy ID (Google `sub`, Telegram `id`, email — kichik harfdagi manzil). */
  subject: text("subject").notNull(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  email: text("email"),
  displayName: text("display_name").notNull().default(""),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [
  uniqueIndex("idx_auth_provider_subject").on(t.provider, t.subject),
  index("idx_auth_user").on(t.userId),
]);

export const books = sqliteTable("books", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  author: text("author").notNull(),
  summary: text("summary").notNull().default(""),
  color: text("color").notNull().default("#0f4f45"),
  // Ilova har doim aniq qiymat yozadi: 0 — sahifalar soni kiritilmagan (ko'rsatilmaydi).
  pages: integer("pages").notNull().default(320),
  /** Haftaning kitobi (bosh sahifa va profilda ko'rinadi). Bir vaqtda bittasi. */
  active: integer("active", { mode: "boolean" }).notNull().default(false),
  /** Hafta kitobi qilingan vaqt (ISO). Hafta tugagach qayta tanlangan kitob yangi suhbat vaqtigacha e'londa turadi. */
  activeSince: text("active_since"),
  /** Media fayllar nomi (BIR_ILM_MEDIA_DIR/books/<id>/ ichida); null — yuklanmagan. */
  coverFile: text("cover_file"),
  audioFile: text("audio_file"),
  audioMime: text("audio_mime"),
  audioBytes: integer("audio_bytes").notNull().default(0),
  audioSeconds: integer("audio_seconds").notNull().default(0),
  /** Tashqi audio havolasi (YouTube, Telegram...); "" — yo'q. */
  audioLink: text("audio_link").notNull().default(""),
  /**
   * library — suhbat/kutubxona kitobi (audio, haftaning kitobi); store — sotuv uchun alohida mahsulot
   * (o'z muqovasi, tavsifi, narxi). Ikkalasi aralashmaydi.
   */
  kind: text("kind", { enum: ["library", "store"] }).notNull().default("library"),
  /** Do'kondagi narx (Koreya woni, ₩). 0 — sotuvda emas. Faqat kind=store uchun. */
  price: integer("price").notNull().default(0),
  /** Do'kon janri (filtr uchun). */
  category: text("category").notNull().default(""),
  /** Chegirma narxi (₩); 0 — chegirma yo'q. `price` dan kichik bo'lsagina amal qiladi. */
  salePrice: integer("sale_price").notNull().default(0),
  /** Chegirma oxirgi kuni (YYYY-MM-DD, Seul vaqti) shu kun oxirigacha; null — muddatsiz. */
  saleUntil: text("sale_until"),
  /** Omborda nechta nusxa; null — hisob yuritilmaydi (cheksiz). 0 — tugagan. */
  stock: integer("stock"),
  /** Kayfiyat teglari (JSON massiv: «Kechki mutolaa», …). */
  tags: text("tags").notNull().default("[]"),
  /** «Haftaning tanlovi» to'plamida. */
  featured: integer("featured", { mode: "boolean" }).notNull().default(false),
  /** Sotuvchi do'kon (faqat kind=store). Kutubxona kitoblarida null. Do'kon o'chsa kitob ham o'chadi. */
  shopId: text("shop_id").references(() => shops.id, { onDelete: "cascade" }),
  createdBy: text("created_by"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [index("idx_books_shop").on(t.shopId, t.kind)]);

/**
 * Elektron kitob matni (`shared/ebook-markup.ts` belgilashida). Katalog so'rovlari og'ir matnni
 * o'qimasligi uchun alohida jadvalda; kitob o'chsa birga o'chadi.
 */
export const bookEbooks = sqliteTable("book_ebooks", {
  bookId: text("book_id").primaryKey().references(() => books.id, { onDelete: "cascade" }),
  body: text("body").notNull(),
  /** Belgilarsiz matn uzunligi — katalogda va tanishuv qismida. */
  chars: integer("chars").notNull().default(0),
  /** Matn qayerdan olingani: manba nomi va https havolasi. Bo'sh — ko'rsatilmaydi. */
  sourceName: text("source_name").notNull().default(""),
  sourceUrl: text("source_url").notNull().default(""),
  updatedBy: text("updated_by"),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

/**
 * Foydalanuvchining xatcho‘plari va matn belgilari (elektron kitob). Joy `block` (xatboshi/she'r bandi) va
 * belgi oralig'i bilan saqlanadi; `quote` — belgilangan matn, kitob tahrirlansa joyni qayta topish uchun.
 */
export const bookMarks = sqliteTable("book_marks", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  bookId: text("book_id").notNull().references(() => books.id, { onDelete: "cascade" }),
  kind: text("kind", { enum: ["bookmark", "highlight"] }).notNull(),
  block: integer("block").notNull(),
  start: integer("start").notNull(),
  end: integer("end").notNull(),
  quote: text("quote").notNull().default(""),
  /** Belgi rangi (`HIGHLIGHT_COLORS` kalitlaridan biri). Xatcho'pda ahamiyatsiz. */
  color: text("color", { enum: ["tilla", "firuza", "anor", "binafsha", "yashil"] }).notNull().default("tilla"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [index("idx_book_marks_user_book").on(t.userId, t.bookId, t.block, t.start)]);

/**
 * Audiokitob qismlari (boblar) — tartib bilan ketma-ket ijro etiladi.
 * Fayl: BIR_ILM_MEDIA_DIR/books/<kitob-id>/<file>. Jami hajm va soni BOOK_LIMITS'da.
 */
export const bookTracks = sqliteTable("book_tracks", {
  id: text("id").primaryKey(),
  bookId: text("book_id").notNull().references(() => books.id, { onDelete: "cascade" }),
  position: integer("position").notNull().default(0),
  title: text("title").notNull().default(""),
  file: text("file").notNull(),
  mime: text("mime").notNull(),
  bytes: integer("bytes").notNull().default(0),
  seconds: integer("seconds").notNull().default(0),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [index("idx_book_tracks_book").on(t.bookId, t.position)]);

export const readingProgress = sqliteTable(
  "reading_progress",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    bookId: text("book_id").notNull(),
    page: integer("page").notNull().default(0),
    total: integer("total").notNull().default(320),
    updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    uniqueIndex("idx_reading_progress_user_book").on(table.userId, table.bookId),
    index("idx_reading_progress_book").on(table.bookId),
  ],
);

export const comments = sqliteTable(
  "comments",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    /** Kitob o'chirilsa, uning izohlari ham o'chadi (yetim izoh qolmaydi). */
    bookId: text("book_id")
      .notNull()
      .references(() => books.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Yozilgan paytdagi ko'rsatiladigan ism (users.name dan olinadi, mijozdan emas). */
    userName: text("user_name").notNull(),
    body: text("body").notNull(),
    demo: integer("demo", { mode: "boolean" }).notNull().default(false),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    /** Tahrirlangan vaqt; null — izoh o'zgartirilmagan. */
    editedAt: text("edited_at"),
  },
  (table) => [
    // Sahifalash: kitob bo'yicha id (ketma-ket) tartibi.
    index("idx_comments_book_id").on(table.bookId, table.id),
    // Spam chegarasi: foydalanuvchining so'nggi izohlari.
    index("idx_comments_user_created").on(table.userId, table.createdAt),
    check("comments_body_length", sql`length(${table.body}) BETWEEN 1 AND 2000`),
  ],
);

// ── Jonli suhbat ────────────────────────────────────────────────────

export const liveSessions = sqliteTable("live_sessions", {
  id: text("id").primaryKey(),
  /** Kitob nomi — suhbat mavzusi. */
  bookTitle: text("book_title").notNull(),
  /** Suhbat sarlavhasi. */
  title: text("title").notNull(),
  /** planned → live → ended */
  status: text("status", { enum: ["planned", "live", "ended"] }).notNull().default("planned"),
  /** Rejalashtirilgan vaqt (ISO 8601). */
  scheduledAt: text("scheduled_at").notNull(),
  /** Boshlangan vaqt (moderator "boshlash" bosganda). */
  startedAt: text("started_at"),
  /** Tugagan vaqt. */
  endedAt: text("ended_at"),
  /** Moderator userId. */
  moderatorId: text("moderator_id").notNull().references(() => users.id),
  /**
   * Kimlar uchun: `public` — hamma ko'radi va qo'shiladi; `team` — faqat admin va moderatorlar (boshqalarga
   * ro'yxatda ham, e'londa ham ko'rinmaydi, qo'shila olmaydi). Jamoaning o'zaro suhbatlari uchun.
   */
  audience: text("audience", { enum: ["public", "team"] }).notNull().default("public"),
  /** Hozir yozib olayotgan admin (null — yozilmayapti). */
  recordingBy: text("recording_by"),
  /**
   * Ishlov berilgan, hammaga ochiq audio («O'tgan suhbatlar»). Fayl:
   * BIR_ILM_MEDIA_DIR/live/<id>/archive.<kengaytma>. Yo'q bo'lsa — tugagan suhbat faqat adminlarga ko'rinadi.
   */
  archiveFile: text("archive_file"),
  archiveMime: text("archive_mime"),
  archiveBytes: integer("archive_bytes").notNull().default(0),
  archiveSeconds: integer("archive_seconds").notNull().default(0),
  archivedAt: text("archived_at"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [
  index("idx_live_sessions_status").on(t.status, t.scheduledAt),
]);

/** Suhbatning xom yozuvlari (faqat admin/moderator ko'radi va yuklab oladi). */
export const liveRecordings = sqliteTable("live_recordings", {
  id: text("id").primaryKey(),
  sessionId: text("session_id").notNull().references(() => liveSessions.id, { onDelete: "cascade" }),
  /** rec-<id>.<kengaytma>, suhbat papkasida. */
  file: text("file").notNull(),
  mime: text("mime").notNull(),
  bytes: integer("bytes").notNull().default(0),
  seconds: integer("seconds").notNull().default(0),
  createdBy: text("created_by").notNull().references(() => users.id, { onDelete: "cascade" }),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [
  index("idx_live_recordings_session").on(t.sessionId, t.createdAt),
]);

export const liveParticipants = sqliteTable("live_participants", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  sessionId: text("session_id").notNull().references(() => liveSessions.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull().default("Kitobxon"),
  /** listener | speaker | moderator */
  role: text("role", { enum: ["listener", "speaker", "moderator"] }).notNull().default("listener"),
  /** Qo'l ko'tarilganmi? */
  handRaised: integer("hand_raised", { mode: "boolean" }).notNull().default(false),
  joinedAt: text("joined_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [
  uniqueIndex("idx_live_part_session_user").on(t.sessionId, t.userId),
  index("idx_live_part_session").on(t.sessionId),
]);

export const liveMessages = sqliteTable("live_messages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  sessionId: text("session_id").notNull().references(() => liveSessions.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  userName: text("user_name").notNull(),
  body: text("body").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [
  index("idx_live_msg_session").on(t.sessionId, t.createdAt),
]);

// ── Foydalanuvchi faolligi ──────────────────────────────────────────

export const userActivity = sqliteTable(
  "user_activity",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    displayName: text("display_name").notNull(),
    score: integer("score").notNull().default(0),
    streak: integer("streak").notNull().default(0),
    activeDays: integer("active_days").notNull().default(0),
    commentsCount: integer("comments_count").notNull().default(0),
    booksFinished: integer("books_finished").notNull().default(0),
    pagesRead: integer("pages_read").notNull().default(0),
    lastActiveDate: text("last_active_date"),
    updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    index("idx_user_activity_score").on(table.score, table.streak, table.pagesRead),
  ],
);

/** «Muhim fikr»: foydalanuvchining shaxsiy eslatmasi. Reytingga kirmasligi uchun alohida jadval. */
export const userNotes = sqliteTable("user_notes", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  note: text("note").notNull().default(""),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

// ── Book Store ──────────────────────────────────────────────────────

/** Savat: har foydalanuvchi uchun bitta; narx bu yerda saqlanmaydi — har doim kitobdan olinadi. */
/**
 * Do'kon hisobining yetkazib berish ma'lumotlari (do'kon sozlamalari). Bir Ilm profilidan alohida.
 * Buyurtma berishda oldindan to'ldiriladi; buyurtma o'zining nusxasini saqlaydi.
 */
export const storeProfiles = sqliteTable("store_profiles", {
  userId: text("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull().default(""),
  phone: text("phone").notNull().default(""),
  telegram: text("telegram").notNull().default(""),
  /** Eski ustun: manzillar endi `store_addresses` da (migratsiyada ko'chirilgan). */
  address: text("address").notNull().default(""),
  /** Do'kon bildirishnomalari (faqat do'kon ichida ko'rinadi). */
  notifyOrders: integer("notify_orders", { mode: "boolean" }).notNull().default(true),
  notifyReplies: integer("notify_replies", { mode: "boolean" }).notNull().default(true),
  notifyPromos: integer("notify_promos", { mode: "boolean" }).notNull().default(false),
  notifyRestock: integer("notify_restock", { mode: "boolean" }).notNull().default(true),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

/** Xaridorning yetkazish manzillari (bir nechta; bittasi asosiy). */
export const storeAddresses = sqliteTable("store_addresses", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  label: text("label").notNull().default(""),
  address: text("address").notNull(),
  isDefault: integer("is_default", { mode: "boolean" }).notNull().default(false),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [index("idx_store_addresses_user").on(t.userId)]);

// ── Kitob bozori: do'konlar ─────────────────────────────────────────

/** Asosiy (platforma) do'koni: eski yagona do'kondan ko'chirilgan barcha ma'lumot shu do'konga tegishli. */
export const MAIN_SHOP_ID = "main";

/**
 * Bozordagi do'konlar (sotuvchilar). Har sotuvchining o'z vitrinasi, kitoblari, buyurtmalari, chati va sozlamalari bor.
 * pending — ariza (Bir Ilm admini tasdiqlaydi), active — vitrinada ko'rinadi, suspended — bloklangan, deleted — o'chirilgan (tiklash mumkin).
 */
export const shops = sqliteTable("shops", {
  id: text("id").primaryKey(),
  /** URL uchun qisqa nom (kichik lotin harf, raqam, chiziqcha); yagona. */
  slug: text("slug").notNull(),
  name: text("name").notNull(),
  /** Bir qatorli shior (vitrina kartasida). */
  tagline: text("tagline").notNull().default(""),
  description: text("description").notNull().default(""),
  color: text("color").notNull().default("#123e32"),
  /** Logotip fayli (BIR_ILM_MEDIA_DIR/shops/<id>/); null — bosh harf ko'rsatiladi. */
  logoFile: text("logo_file"),
  status: text("status", { enum: ["pending", "active", "suspended", "deleted"] }).notNull().default("pending"),
  /** Do'konni ochgan foydalanuvchi (egasi ham shop_members da owner sifatida yoziladi). */
  ownerId: text("owner_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [uniqueIndex("idx_shops_slug").on(t.slug), index("idx_shops_status").on(t.status)]);

/**
 * Do'kon xodimlari va rollari — har do'konda alohida, Bir Ilm rollaridan (users.role) mustaqil.
 * owner — hammasi, xodimlar ham; manager — buyurtma, chat, kitoblar, sozlamalar; operator — buyurtma va chat.
 */
export const shopMembers = sqliteTable("shop_members", {
  shopId: text("shop_id").notNull().references(() => shops.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: text("role", { enum: ["owner", "manager", "operator"] }).notNull(),
  addedBy: text("added_by"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [primaryKey({ columns: [t.shopId, t.userId] }), index("idx_shop_members_user").on(t.userId)]);

/**
 * Market tepasidagi aylanuvchi bannerlar: har do'kon o'z rasmi, matni va kitoblarini qo'yadi.
 * layout: books — rasm ustida kitoblar yelpig'ichi, spotlight — bitta kitob narxi bilan, image — faqat rasm va matn.
 */
export const shopBanners = sqliteTable("shop_banners", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  shopId: text("shop_id").notNull().references(() => shops.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  text: text("text").notNull().default(""),
  layout: text("layout", { enum: ["books", "spotlight", "image"] }).notNull().default("books"),
  /** Bannerda ko'rinadigan kitoblar (JSON massiv, books.id). */
  bookIds: text("book_ids").notNull().default("[]"),
  /** Fon rasmi (BIR_ILM_MEDIA_DIR/banners/); null — do'kon rangidagi fon. */
  imageFile: text("image_file"),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  /** Market admini yashirgan: do'kon o'zi yoqib qo'ya olmaydi. */
  hidden: integer("hidden", { mode: "boolean" }).notNull().default(false),
  /** Market admini belgilagan o'rin (market_slides bilan umumiy); null — tartiblanmagan, oxirida navbat bilan. */
  position: integer("position"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [index("idx_shop_banners_shop").on(t.shopId)]);

/**
 * Marketning o'z slaydlari (market admini boshqaradi): istalgan do'kon kitoblari, o'z rasmi va matni bilan.
 * kind: new, sale, open — har doim mavjud tayyor slaydlar (migratsiya yozadi; rasm bo'lmasa public/assets/market/,
 * kitob tanlanmasa — yangi yoki chegirmadagilar); custom — admin qo'shgani.
 */
export const marketSlides = sqliteTable("market_slides", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  kind: text("kind", { enum: ["new", "sale", "open", "custom"] }).notNull().default("custom"),
  /** Tugma shu do'konga olib boradi; null — marketning o'ziga. */
  shopId: text("shop_id").references(() => shops.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  text: text("text").notNull().default(""),
  layout: text("layout", { enum: ["books", "spotlight", "image"] }).notNull().default("books"),
  bookIds: text("book_ids").notNull().default("[]"),
  imageFile: text("image_file"),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  position: integer("position"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

/**
 * Murojaat va shikoyatlar: Bir Ilm sayti (scope = site) yoki bozordagi do'kon (scope = shop) haqida.
 * Faqat Bir Ilm admini ko'radi va javob beradi; do'kon bilan oddiy savol-javob esa store_threads da.
 */
export const appeals = sqliteTable("appeals", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  scope: text("scope", { enum: ["site", "shop"] }).notNull(),
  shopId: text("shop_id").references(() => shops.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind", { enum: ["complaint", "request"] }).notNull(),
  body: text("body").notNull(),
  status: text("status", { enum: ["new", "closed"] }).notNull().default("new"),
  reply: text("reply").notNull().default(""),
  /** Javob bergan yoki yopgan admin. */
  handledBy: text("handled_by"),
  handledAt: text("handled_at"),
  /** Yuboruvchi javobni ko'rgan (qo'ng'iroqchada chiqmaydi). */
  replySeen: integer("reply_seen", { mode: "boolean" }).notNull().default(false),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [index("idx_appeals_scope").on(t.scope, t.status, t.id), index("idx_appeals_user").on(t.userId, t.id), index("idx_appeals_shop").on(t.shopId)]);

/** Do'kon sozlamalari: har do'konga bitta qator (id = shops.id). Bir Ilm sayt sozlamalari va donat rekvizitlaridan alohida. */
export const storeSettings = sqliteTable("store_settings", {
  id: text("id").primaryKey().references(() => shops.id, { onDelete: "cascade" }),
  bankName: text("bank_name").notNull().default(""),
  accountNumber: text("account_number").notNull().default(""),
  accountHolder: text("account_holder").notNull().default(""),
  paymentNote: text("payment_note").notNull().default(""),
  /** Pochta orqali yetkazish narxi (₩). */
  deliveryFee: integer("delivery_fee").notNull().default(0),
  /** Shu summadan boshlab yetkazish bepul (₩); 0 — chegarasiz (har doim narx bo'yicha). */
  freeDeliveryFrom: integer("free_delivery_from").notNull().default(0),
  /** Yetkazish muddati matni, masalan «2–3». */
  deliveryDays: text("delivery_days").notNull().default(""),
  pickupEnabled: integer("pickup_enabled", { mode: "boolean" }).notNull().default(false),
  pickupAddress: text("pickup_address").notNull().default(""),
  /** Ish vaqti (HH:MM, Seul vaqti). */
  workStart: text("work_start").notNull().default("09:00"),
  workEnd: text("work_end").notNull().default("21:00"),
  autoReply: integer("auto_reply", { mode: "boolean" }).notNull().default(false),
  autoReplyText: text("auto_reply_text").notNull().default(""),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

/** Admin chatidagi tezkor javob shablonlari. */
export const storeQuickReplies = sqliteTable("store_quick_replies", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  /** shops.id (mantiqiy bog'lanish: ALTER bilan qo'shilgan, FK servisda tekshiriladi). */
  shopId: text("shop_id").notNull().default(MAIN_SHOP_ID),
  title: text("title").notNull(),
  body: text("body").notNull(),
  sort: integer("sort").notNull().default(0),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

/** «Javonim»: do'kondagi saqlangan kitoblar (Bir Ilm javonidan alohida). Saqlangandagi narx — narx tushganini bilish uchun. */
export const storeWishlist = sqliteTable("store_wishlist", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  bookId: text("book_id").notNull().references(() => books.id, { onDelete: "cascade" }),
  priceAtSave: integer("price_at_save").notNull().default(0),
  /** Kitob tugagan bo'lsa — kelganda xabar berish. */
  notify: integer("notify", { mode: "boolean" }).notNull().default(false),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [uniqueIndex("idx_store_wishlist_user_book").on(t.userId, t.bookId)]);

export const storeCartItems = sqliteTable("store_cart_items", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  bookId: text("book_id").notNull().references(() => books.id, { onDelete: "cascade" }),
  qty: integer("qty").notNull(),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [uniqueIndex("idx_store_cart_user_book").on(t.userId, t.bookId)]);

/**
 * Buyurtmalar. `id` mijozda yaratiladi (takroriy yuborish xavfsiz — idempotent).
 * Summalar serverda, bazadagi narxlardan hisoblanadi. To'lov hozircha yetkazishda / admin bog'lanadi.
 */
export const storeOrders = sqliteTable("store_orders", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  /** Sotuvchi do'kon: bitta buyurtma — bitta do'kon (savat do'konlar bo'yicha alohida rasmiylashtiriladi). */
  /** shops.id (mantiqiy bog'lanish: ALTER bilan qo'shilgan, FK servisda tekshiriladi). */
  shopId: text("shop_id").notNull().default(MAIN_SHOP_ID),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  telegram: text("telegram").notNull().default(""),
  address: text("address").notNull(),
  note: text("note").notNull().default(""),
  payment: text("payment", { enum: ["cash", "click", "payme", "uzum", "card", "chat"] }).notNull(),
  status: text("status", { enum: ["new", "confirmed", "preparing", "shipped", "delivered", "cancelled"] }).notNull().default("new"),
  /** Yetkazish usuli: pochta yoki o'zi olib ketadi. */
  delivery: text("delivery", { enum: ["post", "pickup"] }).notNull().default("post"),
  /** Yetkazish narxi (₩), buyurtma paytida muzlatiladi; `total` ichida. */
  deliveryFee: integer("delivery_fee").notNull().default(0),
  /** Jami: kitoblar (chegirma bilan) + yetkazish. */
  total: integer("total").notNull(),
  /** Buyurtma yozishmasi: admin hali o'qimagan xaridor xabarlari. */
  adminUnread: integer("admin_unread").notNull().default(0),
  /** Buyurtma yozishmasi: xaridor hali o'qimagan admin xabarlari va holat o'zgarishlari. */
  userUnread: integer("user_unread").notNull().default(0),
  /** Yozishmaga biriktirilgan xodim (operator). */
  assigneeId: text("assignee_id"),
  /** Yozishma «hal qilingan» (xaridor yangi xabar yozsa — qayta ochiladi). */
  resolved: integer("resolved", { mode: "boolean" }).notNull().default(false),
  /** O'qildi belgisi: har tomon o'qigan oxirgi xabar id si. */
  userReadId: integer("user_read_id").notNull().default(0),
  adminReadId: integer("admin_read_id").notNull().default(0),
  /** Ish vaqtidan tashqari avtojavob oxirgi marta qachon ketgan. */
  autoRepliedAt: text("auto_replied_at"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [
  index("idx_store_orders_user").on(t.userId, t.createdAt),
  index("idx_store_orders_status").on(t.status, t.createdAt),
  index("idx_store_orders_shop").on(t.shopId, t.createdAt),
]);

/** Buyurtma qatorlari: nom va narx buyurtma paytidagi holatda muzlatiladi (kitob o'chsa ham qoladi). */
export const storeOrderItems = sqliteTable("store_order_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  orderId: text("order_id").notNull().references(() => storeOrders.id, { onDelete: "cascade" }),
  bookId: text("book_id").notNull(),
  title: text("title").notNull(),
  qty: integer("qty").notNull(),
  price: integer("price").notNull(),
}, (t) => [index("idx_store_order_items_order").on(t.orderId)]);

/** Kitob sharhlari: har kitobxon har kitobga bitta (qayta yozsa yangilanadi). */
export const bookReviews = sqliteTable("book_reviews", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  bookId: text("book_id").notNull().references(() => books.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  rating: integer("rating").notNull(),
  body: text("body").notNull().default(""),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [
  uniqueIndex("idx_book_reviews_book_user").on(t.bookId, t.userId),
  index("idx_book_reviews_book").on(t.bookId, t.updatedAt),
]);

/** «Foydali» ovozlari: har kitobxon har sharhga bitta. */
export const bookReviewVotes = sqliteTable("book_review_votes", {
  reviewId: integer("review_id").notNull().references(() => bookReviews.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [primaryKey({ columns: [t.reviewId, t.userId] })]);

// ── Email va parol ──────────────────────────────────────────────────

/** Parol xeshi (PBKDF2-SHA256, tuz va iteratsiya soni xesh ichida). Hisob — `auth_accounts` (provider = email). */
export const userPasswords = sqliteTable("user_passwords", {
  userId: text("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  hash: text("hash").notNull(),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

/** Ikki bosqichli himoya: foydalanuvchi o'zi qo'ygan xavfsizlik kodi (faqat xeshi). */
export const userSecurityCodes = sqliteTable("user_security_codes", {
  userId: text("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  hash: text("hash").notNull(),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

/** Birinchi bosqichdan o'tgan, kodi kutilayotgan kirishlar: token xeshi, qisqa muddat, urinishlar cheklangan. */
export const loginChallenges = sqliteTable("login_challenges", {
  tokenHash: text("token_hash").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: text("expires_at").notNull(),
  attempts: integer("attempts").notNull().default(0),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [index("idx_login_challenges_user").on(t.userId)]);

/** Parolni tiklash havolalari: faqat token xeshi, bir martalik, qisqa muddatli. */
export const passwordResets = sqliteTable("password_resets", {
  tokenHash: text("token_hash").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: text("expires_at").notNull(),
  usedAt: text("used_at"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [index("idx_password_resets_user").on(t.userId)]);

/**
 * Do'kon chati: har xaridorga bitta yozishma (savollar va buyurtmalar bir joyda).
 * To'lov ilovada emas: admin shu chatda hisob raqam yuboradi, xaridor chek rasmini shu yerga tashlaydi.
 */
export const storeThreads = sqliteTable("store_threads", {
  /** Har (do'kon, xaridor) juftligiga bitta umumiy yozishma. */
  shopId: text("shop_id").notNull().references(() => shops.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  lastMessageAt: text("last_message_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  lastPreview: text("last_preview").notNull().default(""),
  /** Admin hali o'qimagan xaridor xabarlari soni. */
  adminUnread: integer("admin_unread").notNull().default(0),
  /** Xaridor hali o'qimagan admin xabarlari soni. */
  userUnread: integer("user_unread").notNull().default(0),
  assigneeId: text("assignee_id"),
  resolved: integer("resolved", { mode: "boolean" }).notNull().default(false),
  userReadId: integer("user_read_id").notNull().default(0),
  adminReadId: integer("admin_read_id").notNull().default(0),
  autoRepliedAt: text("auto_replied_at"),
}, (t) => [primaryKey({ columns: [t.shopId, t.userId] }), index("idx_store_threads_last").on(t.shopId, t.lastMessageAt)]);

export const storeMessages = sqliteTable("store_messages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  /** Qaysi do'kon bilan yozishma (buyurtma xabarlarida — buyurtma do'koni); shops.id, mantiqiy bog'lanish. */
  shopId: text("shop_id").notNull().default(MAIN_SHOP_ID),
  /** Yozishma egasi (xaridor). */
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  sender: text("sender", { enum: ["user", "admin"] }).notNull(),
  /** Xabarni yozgan hisob (admin javobida — qaysi admin). */
  senderId: text("sender_id").notNull(),
  /**
   * text, image; order — buyurtma kartasi; status — holat o'zgarishi; requisites — to'lov rekvizitlari kartasi;
   * receipt — to'lov cheki (receipt_status bilan); system — tizim xabari (chek tasdig'i, avtojavob).
   */
  kind: text("kind", { enum: ["text", "order", "image", "status", "requisites", "receipt", "system"] }).notNull().default("text"),
  body: text("body").notNull().default(""),
  /** Qo'shimcha ma'lumot (JSON): rekvizitlar, AI'dan o'tgan savol, avtojavob belgisi. */
  meta: text("meta"),
  /** Faqat kind=receipt: pending → approved | rejected. */
  receiptStatus: text("receipt_status", { enum: ["pending", "approved", "rejected"] }),
  orderId: text("order_id"),
  /** Savol qaysi kitob haqida (ixtiyoriy). */
  bookId: text("book_id"),
  bookTitle: text("book_title"),
  imageFile: text("image_file"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  /** Muallif xabarni oxirgi marta tahrirlagan yoki o'chirgan vaqt (jonli yangilanish ham shundan biladi). */
  changedAt: text("changed_at"),
  /** O'chirilgan: matn, rasm va qo'shimchalar tozalanadi, o'rnida «Xabar o‘chirildi» qoladi. */
  deleted: integer("deleted", { mode: "boolean" }).notNull().default(false),
}, (t) => [
  index("idx_store_messages_user").on(t.shopId, t.userId, t.id),
  index("idx_store_messages_order").on(t.orderId, t.id),
  index("idx_store_messages_changed").on(t.changedAt),
]);

/** Bir Ilm'ning ijtimoiy tarmoq havolalari (telegram, youtube, instagram, facebook) — admin kiritadi. */
/** Donat rekvizitlari: bitta qator (id = "main"); faqat admin o'zgartiradi. */
export const siteDonation = sqliteTable("site_donation", {
  id: text("id").primaryKey(),
  cardNumber: text("card_number"),
  cardHolder: text("card_holder"),
  clickUrl: text("click_url"),
  paymeUrl: text("payme_url"),
  /** Koreya bank hisobi (bank nomi, raqam, egasi). */
  krBank: text("kr_bank"),
  krAccount: text("kr_account"),
  krHolder: text("kr_holder"),
  note: text("note"),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const siteLinks = sqliteTable("site_links", {
  key: text("key", { enum: ["telegram", "youtube", "instagram", "facebook"] }).primaryKey(),
  url: text("url").notNull(),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

/**
 * Qisqa videolar: faqat havola saqlanadi (video serverga yuklanmaydi). Ilovada tashqi pleyer (iframe) bilan ijro etiladi.
 * `externalId` — platformadagi identifikator (YouTube: 11 belgi, Instagram: post kodi; Facebook'da bo'sh).
 */
export const videoLinks = sqliteTable("video_links", {
  id: text("id").primaryKey(),
  platform: text("platform", { enum: ["youtube", "instagram", "facebook"] }).notNull(),
  url: text("url").notNull(),
  externalId: text("external_id").notNull().default(""),
  title: text("title").notNull().default(""),
  createdBy: text("created_by"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [index("idx_video_links_created").on(t.createdAt)]);

/**
 * Kun hikmati: admin qo'shadi va tahrirlaydi. Har kuni ro'yxatdagi navbatdagisi ko'rsatiladi (`featured_on` bilan
 * belgilangan kuni — o'sha hikmat). `id` — qisqa ulashish havolasining kodi: birilm.uz/h/<id>.
 */
export const wisdoms = sqliteTable("wisdoms", {
  id: text("id").primaryKey(),
  text: text("text").notNull(),
  author: text("author").notNull().default("Bir Ilm"),
  /** UTC sana (YYYY-MM-DD): shu kuni navbatsiz ko'rsatiladi. */
  featuredOn: text("featured_on"),
  createdBy: text("created_by"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [index("idx_wisdoms_created").on(t.createdAt), index("idx_wisdoms_featured").on(t.featuredOn)]);

/**
 * Viktorinalar: admin/moderator yaratadi, har biri bitta kitobga bog'lanishi mumkin.
 * Kitob o'chirilsa viktorina o'chmaydi, faqat kitobga bog'lanishi uzilib qoladi.
 */
export const quizzes = sqliteTable("quizzes", {
  id: text("id").primaryKey(),
  bookId: text("book_id").references(() => books.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  /** Muqova rasmi: `/media/quiz/<fayl>` (ixtiyoriy). */
  image: text("image"),
  /** Har bir savolga javob berish vaqti (soniya), butun viktorina uchun bir xil: 5…60. */
  timeSeconds: integer("time_seconds").notNull().default(20),
  /** `group` — faqat jamoaviy (xona kodi); `group_solo` — jamoaviy va yakka (havola). */
  playMode: text("play_mode", { enum: ["group", "group_solo"] }).notNull().default("group"),
  /** Yakka yechish ochiladigan vaqt (ISO) — eski tur uchun; yangi viktorinalarda ishlatilmaydi. */
  soloOpensAt: text("solo_opens_at"),
  /** Ommaga ochiqmi. Yaratuvchi «Hammaga ochish» qilmaguncha oddiy foydalanuvchiga ko'rinmaydi. */
  isPublic: integer("is_public", { mode: "boolean" }).notNull().default(false),
  /** Yangi tartib: avval jamoaviy o'yin o'tkaziladi, yakka yechish undan keyin ochiladi. Eski viktorinalarda 0. */
  teamRequired: integer("team_required", { mode: "boolean" }).notNull().default(true),
  createdBy: text("created_by").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [index("idx_quizzes_book").on(t.bookId)]);

export const quizQuestions = sqliteTable("quiz_questions", {
  id: text("id").primaryKey(),
  quizId: text("quiz_id").notNull().references(() => quizzes.id, { onDelete: "cascade" }),
  position: integer("position").notNull(),
  prompt: text("prompt").notNull(),
  /** Variantlar: JSON massiv (matnlar). */
  choices: text("choices").notNull(),
  /** To'g'ri variantning tartib raqami (0 dan). */
  answer: integer("answer").notNull(),
}, (t) => [index("idx_quiz_questions_quiz").on(t.quizId, t.position)]);

/**
 * Viktorina vaqtlari: bir viktorina turli vaqtlarda o'tkazilishi mumkin, har bir vaqtning o'z kirish kodi bor.
 * Kod 6 xonali, noyob; admin/moderatorga ko'rinadi.
 */
export const quizSessions = sqliteTable("quiz_sessions", {
  id: text("id").primaryKey(),
  quizId: text("quiz_id").notNull().references(() => quizzes.id, { onDelete: "cascade" }),
  startsAt: text("starts_at").notNull(),
  /** Admin/moderator jonli sessiyani to'xtatgan vaqt (ISO). Bo'lsa — sessiya yopiq hisoblanadi. */
  endedAt: text("ended_at"),
  /** Boshlovchi o'yinni haqiqatan boshlagan vaqt (ISO). Faqat shu vaqtdan «jonli» hisoblanadi. */
  startedAt: text("started_at"),
  /** O'yin yakuniga yetgan vaqt (ISO): natijalar saqlangan. «Yangi o'yin» ikkalasini tozalaydi. */
  finishedAt: text("finished_at"),
  /** Nechinchi marta boshlangani (o'tkazish raqami). Har «Boshlash» bittaga oshadi; natijalar shu raqam bilan yoziladi. */
  runCount: integer("run_count").notNull().default(0),
  code: text("code").notNull(),
  createdBy: text("created_by").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [uniqueIndex("uniq_quiz_sessions_code").on(t.code), index("idx_quiz_sessions_quiz").on(t.quizId, t.startsAt)]);

/** Yechilgan viktorinalar natijasi (kirgan foydalanuvchilar uchun). */
export const quizResults = sqliteTable("quiz_results", {
  id: text("id").primaryKey(),
  quizId: text("quiz_id").notNull().references(() => quizzes.id, { onDelete: "cascade" }),
  sessionId: text("session_id").references(() => quizSessions.id, { onDelete: "set null" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  correct: integer("correct").notNull(),
  total: integer("total").notNull(),
  /** O'yin ballari (savollar bo'yicha yig'indi). */
  score: integer("score").notNull(),
  /** Jamoaviy o'rin bonusi (1–3-o'rin); yakka natijada 0. Reytingda `score + bonus` hisoblanadi. */
  bonus: integer("bonus").notNull().default(0),
  /** Jamoaviy natija qaysi o'tkazishda (sessiyaning `run_count`i); yakka natijada 1. */
  run: integer("run").notNull().default(1),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [
  index("idx_quiz_results_session").on(t.sessionId),
  index("idx_quiz_results_user").on(t.userId),
  // Bir sessiyaning har bir o'tkazishida bir foydalanuvchi bir marta (jamoaviy). Yakka natijalar cheklanmaydi.
  uniqueIndex("uniq_quiz_results_team_run").on(t.sessionId, t.run, t.userId).where(sql`${t.sessionId} IS NOT NULL`),
]);

/** Loyiha jamoasi («Biz haqimizda» sahifasidagi kartalar). `sort_order` — saytdagi tartib, admin o'zgartiradi. */
export const teamMembers = sqliteTable("team_members", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  role: text("role").notNull().default(""),
  bio: text("bio").notNull().default(""),
  /** `/media/team/<fayl>` yoki null. */
  photoUrl: text("photo_url"),
  telegram: text("telegram").notNull().default(""),
  instagram: text("instagram").notNull().default(""),
  /** To'liq https havolalar (YouTube/Facebook sahifasi, shaxsiy veb-sayt). Bo'sh — ko'rsatilmaydi. */
  youtube: text("youtube").notNull().default(""),
  facebook: text("facebook").notNull().default(""),
  website: text("website").notNull().default(""),
  /** Rasm o'rniga tanlangan avatar (`TEAM_AVATARS` kalitlari bilan bir xil); null — bosh harflar. Rasm bo'lsa ahamiyatsiz. */
  avatar: text("avatar", { enum: ["woman", "man"] }),
  /** Hozir jamoada emas, avval loyihada bo'lgan. Alohida bo'limda ko'rinadi. */
  former: integer("former", { mode: "boolean" }).notNull().default(false),
  /** Loyihadagi davri, erkin matn (masalan, «2022–2024»). */
  period: text("period").notNull().default(""),
  sortOrder: integer("sort_order").notNull().default(0),
  visible: integer("visible", { mode: "boolean" }).notNull().default(true),
  createdBy: text("created_by"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [index("idx_team_members_order").on(t.sortOrder)]);

/** Kalit-qiymat sozlamalar (masalan, `about` — «Biz haqimizda» JSON). */
export const siteSettings = sqliteTable("site_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

/**
 * «Bir Ilm yo'li» kitoblar ro'yxati: har shanba (tartib raqami bo'yicha) muhokama qilingan yoki qilinadigan kitob.
 * Hafta kitobiga suhbat vaqti belgilanganda yoziladi; kitob o'chirilsa nomi saqlanib qoladi.
 */
/** Dam olish kunlari: suhbat bo'lmagan shanbalar. Javonda raqamsiz, o'sha sanada «Dam olish» ko'rinadi. */
export const journeyHolidays = sqliteTable("journey_holidays", {
  discussedOn: text("discussed_on").primaryKey(),
  note: text("note").notNull().default(""),
});

export const journeyBooks = sqliteTable("journey_books", {
  number: integer("number").primaryKey(),
  discussedOn: text("discussed_on").notNull(),
  title: text("title").notNull().default(""),
  author: text("author").notNull().default(""),
  /** Kitob haqida qisqacha matn; bo'sh bo'lishi mumkin. */
  summary: text("summary").notNull().default(""),
  /** Moderator nomi (ixtiyoriy). */
  moderator: text("moderator").notNull().default(""),
  /** Muqova fayli nomi (media/journey papkasida); yo'q bo'lsa — oq sahifa ikonkasi. */
  coverFile: text("cover_file"),
  bookId: text("book_id").references(() => books.id, { onDelete: "set null" }),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [index("idx_journey_books_book").on(t.bookId)]);

/**
 * Saytga tashriflar. Bitta tashrif — 30 daqiqadan uzoq tanaffussiz faollik; shu qurilma keyinroq qaytsa, yangi qator.
 * visitor_id — brauzerdagi tasodifiy ID (hisobga bog'liq emas). IP manzil saqlanmaydi.
 */
export const siteVisits = sqliteTable("site_visits", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  visitorId: text("visitor_id").notNull(),
  /** Tashrif davomida hisobga kirgan foydalanuvchi; null — mehmon. */
  userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
  startedAt: text("started_at").notNull(),
  lastAt: text("last_at").notNull(),
  views: integer("views").notNull().default(1),
  platform: text("platform", { enum: ["web", "android", "ios"] }).notNull(),
  device: text("device", { enum: ["mobile", "tablet", "desktop"] }).notNull(),
  browser: text("browser").notNull().default(""),
  os: text("os").notNull().default(""),
  /** Qaysi saytdan kelgan (faqat domen); bo'sh — to'g'ridan-to'g'ri. */
  source: text("source").notNull().default(""),
}, (t) => [
  index("idx_site_visits_started").on(t.startedAt),
  index("idx_site_visits_visitor").on(t.visitorId, t.lastAt),
  index("idx_site_visits_user").on(t.userId, t.lastAt),
]);

/** Tashrif ichida ochilgan bo'limlar. */
export const siteViews = sqliteTable("site_views", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  visitId: integer("visit_id").notNull().references(() => siteVisits.id, { onDelete: "cascade" }),
  section: text("section").notNull(),
  createdAt: text("created_at").notNull(),
}, (t) => [index("idx_site_views_created").on(t.createdAt), index("idx_site_views_visit").on(t.visitId)]);

/** Shubhali harakatlar (hujum belgilari). Bir manbaning bir soat ichidagi takrorlari bitta qatorga yig'iladi. */
export const securityEvents = sqliteTable("security_events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  kind: text("kind").notNull(),
  severity: text("severity", { enum: ["medium", "high", "critical"] }).notNull(),
  /** Manba IP (IPv6 — /64 tarmoq); "*" — ko'p manbali. */
  ip: text("ip").notNull(),
  detail: text("detail").notNull().default(""),
  hits: integer("hits").notNull(),
  firstAt: text("first_at").notNull(),
  lastAt: text("last_at").notNull(),
  /** Adminlarga xabar yetkazilgan vaqt; null — yuborilmagan. */
  alertedAt: text("alerted_at"),
  /** Admin ko'rib chiqdi. */
  resolvedAt: text("resolved_at"),
  resolvedBy: text("resolved_by"),
}, (t) => [index("idx_security_events_last").on(t.lastAt), index("idx_security_events_source").on(t.kind, t.ip, t.lastAt)]);
