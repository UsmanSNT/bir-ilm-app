/**
 * Jonli suhbat WebSocket klienti.
 *
 * Brauzerdan ws://server:8788 ga ulanadi va tipli xabar almashinuvini
 * boshqaradi. Token — POST /auth/session (wantToken:true) orqali olinadi.
 */
import type {
  LiveSession,
  LiveParticipant,
  LiveMessage,
  LiveMedia,
  WsClientMessage,
  WsServerMessage,
} from "@/shared/contract/live";
import type { Page } from "@/shared/contract/common";
import type { UserRole } from "@/shared/contract/roles";
import { API_PREFIX, absoluteUrl, detectPlatform, resolveBaseUrl } from "./config";

/** `error` — ulanish uzilgan, o'zi qayta ulanmoqda. `idle` — faqat suhbatdan chiqilganda. */
export type LiveConnectionState = "idle" | "connecting" | "joined" | "error";

export type LiveEventMap = {
  state: LiveConnectionState;
  joined: {
    session: LiveSession;
    participants: LiveParticipant[];
    recentMessages: LiveMessage[];
    you: { userId: string; role: UserRole };
    media: LiveMedia | null;
  };
  chat: LiveMessage;
  message_deleted: { messageId: number };
  kicked: "replaced" | "blocked" | undefined;
  participant_joined: { participant: LiveParticipant; count: number };
  participant_left: { userId: string; count: number };
  hand_update: { userId: string; raised: boolean };
  role_update: { userId: string; role: string };
  session_started: { startedAt: string };
  session_ended: { endedAt: string };
  recording: { active: boolean; paused: boolean };
  screen_token: LiveMedia | null;
  error: string;
  /** Server bu hisobni mehmon deb biladi: suhbatdan oldin kirish kerak. */
  login_required: undefined;
};

type Listener<K extends keyof LiveEventMap> = (data: LiveEventMap[K]) => void;

/** Suhbat va viktorina o'yini bir xil WebSocket serveriga ulanadi. */
export function resolveWsUrl(): string {
  const configured = (
    globalThis as { process?: { env?: Record<string, string | undefined> } }
  ).process?.env?.NEXT_PUBLIC_WS_URL;
  if (configured) return configured.replace(/\/+$/, "");

  // Ilovada sahifa `https://localhost` dan ochiladi — chat serverning o'zida.
  if (detectPlatform() !== "web") {
    return `${resolveBaseUrl().replace(/^http/, "ws")}/live-ws`;
  }

  if (typeof globalThis.location !== "undefined") {
    const loc = globalThis.location;
    const proto = loc.protocol === "https:" ? "wss:" : "ws:";
    // Domen orqali (80/443) chat ham shu manzildan, teskari proksi yo'li bilan o'tadi.
    if (!loc.port) return `${proto}//${loc.host}/live-ws`;
    return `${proto}//${loc.hostname}:8788`;
  }

  return "ws://localhost:8788";
}

/** Shu vaqtda `joined` kelmasa ulanish o'lik hisoblanadi (telefon fondan qaytganda soket «ochiq» ko'rinib tursa ham). */
const JOIN_TIMEOUT_MS = 8_000;
/** Yuborilgan izoh serverdan shu vaqtda qaytmasa — ulanish tekshiriladi. */
const ECHO_TIMEOUT_MS = 6_000;
const RETRY_MIN_MS = 1_000;
const RETRY_MAX_MS = 15_000;

/** Kirishni server rad etdi (4xx) — qayta urinish foydasiz. */
class JoinRejected extends Error {}

/**
 * Suhbatga ulanish. `leave()` gacha yoki server chiqarib yubormaguncha uzilishdan keyin o'zi qayta ulanadi:
 * kutish vaqti oshib boradi, ilova ekranga qaytganda va internet tiklanganda esa darhol tekshiriladi.
 */
export class LiveClient {
  private ws: WebSocket | null = null;
  private token: string | null = null;
  private listeners = new Map<string, Set<(data: unknown) => void>>();
  private _state: LiveConnectionState = "idle";
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private replyTimer: ReturnType<typeof setTimeout> | null = null;
  private echoTimer: ReturnType<typeof setTimeout> | null = null;
  private attempt = 0;
  private sessionId: string | null = null;
  private userId: string | null = null;
  /** Yuborilgan, lekin serverdan hali qaytmagan izohlar: uzilishda yo'qolmaydi, qayta ulangach yuboriladi. */
  private outbox: string[] = [];
  /** Yangi soket: `joined` kelgach navbatdagi izohlar bir marta yuboriladi. */
  private resend = false;

  get state() {
    return this._state;
  }

  on<K extends keyof LiveEventMap>(event: K, fn: Listener<K>): () => void {
    const set = this.listeners.get(event) ?? new Set();
    // Hodisa nomi va ma'lumot tipi `LiveEventMap` orqali `emit` bilan bog'langan.
    const handler = fn as (data: unknown) => void;
    set.add(handler);
    this.listeners.set(event, set);
    return () => set.delete(handler);
  }

  private emit<K extends keyof LiveEventMap>(event: K, data: LiveEventMap[K]) {
    this.listeners.get(event)?.forEach((fn) => fn(data));
  }

  private setState(s: LiveConnectionState) {
    if (this._state === s) return;
    this._state = s;
    this.emit("state", s);
  }

  private async getToken(): Promise<string> {
    if (this.token) return this.token;

    const res = await fetch(`${API_PREFIX}/auth/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ platform: "web", wantToken: true }),
      signal: AbortSignal.timeout(JOIN_TIMEOUT_MS),
    });
    if (res.status >= 400 && res.status < 500 && res.status !== 429) throw new JoinRejected("Suhbatga qo'shilish uchun qaytadan kiring.");
    if (!res.ok) throw new Error("Token olib bo'lmadi.");
    const data: { data: { token: string } } = await res.json();
    this.token = data.data.token;
    return this.token;
  }

  join(sessionId: string) {
    this.sessionId = sessionId;
    this.attempt = 0;
    this.outbox = [];
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", this.wake);
      window.addEventListener("pageshow", this.wake);
      window.addEventListener("online", this.wake);
    }
    this.setState("connecting");
    void this.connect();
  }

  /** Ekranga qaytildi yoki internet tiklandi: ulanish tirikligi tekshiriladi, uzilgan bo'lsa kutmasdan ulanadi. */
  private wake = () => {
    if (document.visibilityState === "hidden") return;
    this.attempt = 0;
    this.refresh();
  };

  /** Xona holatini va media ruxsatini serverdan yangilaydi; javob kelmasa — qayta ulanadi. */
  refresh() {
    if (!this.sessionId) return;
    if (this.ws?.readyState === WebSocket.OPEN && this.token) {
      if (this.replyTimer) return;
      this.requestJoin(this.ws, this.token);
    } else if (this.reconnectTimer || !this.ws) {
      void this.connect();
    }
  }

  private requestJoin(ws: WebSocket, token: string) {
    if (!this.sessionId) return;
    this.awaitJoined(ws);
    ws.send(JSON.stringify({ type: "join", sessionId: this.sessionId, token } satisfies WsClientMessage));
  }

  private awaitJoined(ws: WebSocket) {
    this.clearTimer("replyTimer");
    this.replyTimer = setTimeout(() => {
      if (this.ws === ws) this.lost();
    }, JOIN_TIMEOUT_MS);
  }

  private async connect() {
    this.clearTimer("reconnectTimer");
    this.dropSocket();
    const { sessionId } = this;
    const { attempt } = this;
    try {
      const token = await this.getToken();
      // Token kutilayotganda suhbatdan chiqilgan yoki boshqa urinish boshlangan bo'lishi mumkin.
      if (!sessionId || this.sessionId !== sessionId || this.ws) return;
      const ws = new WebSocket(resolveWsUrl());
      this.ws = ws;
      this.resend = true;
      this.awaitJoined(ws);
      // Eski soketning kechikkan hodisalari yangisiga ta'sir qilmasin.
      ws.onopen = () => {
        if (this.ws === ws) this.requestJoin(ws, token);
      };
      ws.onmessage = (event) => {
        if (this.ws === ws) this.handleMessage(JSON.parse(event.data) as WsServerMessage);
      };
      ws.onclose = () => {
        if (this.ws === ws) this.lost();
      };
    } catch (error) {
      if (this.sessionId !== sessionId || this.attempt !== attempt || this.ws) return;
      if (error instanceof JoinRejected) this.emit("error", error.message);
      else this.lost();
    }
  }

  private lost() {
    this.dropSocket();
    if (!this.sessionId) return;
    this.setState("error");
    const wait = Math.min(RETRY_MAX_MS, RETRY_MIN_MS * 2 ** this.attempt);
    this.attempt += 1;
    this.clearTimer("reconnectTimer");
    // Tasodifiy ulush: server qayta ishga tushganda hamma bir lahzada ulanmasin.
    this.reconnectTimer = setTimeout(() => void this.connect(), wait * (0.75 + Math.random() * 0.5));
  }

  private dropSocket() {
    this.clearTimer("replyTimer");
    this.clearTimer("echoTimer");
    const ws = this.ws;
    this.ws = null;
    ws?.close();
  }

  private handleMessage(msg: WsServerMessage) {
    switch (msg.type) {
      case "joined":
        this.clearTimer("replyTimer");
        this.attempt = 0;
        this.userId = msg.you.userId;
        this.setState("joined");
        this.emit("joined", {
          session: msg.session,
          participants: msg.participants,
          recentMessages: msg.recentMessages,
          you: msg.you,
          media: msg.media,
        });
        if (msg.session.status !== "live") this.outbox = [];
        else if (this.resend) this.flushOutbox();
        this.resend = false;
        break;
      case "message_deleted":
        this.emit("message_deleted", { messageId: msg.messageId });
        break;
      case "kicked":
        this.stop();
        this.emit("kicked", msg.reason);
        break;
      case "error":
        if (msg.code === "login_required") {
          this.stop();
          this.emit("login_required", undefined);
          break;
        }
        // Rad etilgan izoh (masalan, juda tez yozilganda) qayta yuborilmaydi.
        this.outbox.shift();
        this.awaitEcho();
        this.emit("error", msg.message);
        break;
      case "chat":
        if (msg.message.userId === this.userId) this.confirm(msg.message.body);
        this.emit("chat", msg.message);
        break;
      case "participant_joined":
        this.emit("participant_joined", {
          participant: msg.participant,
          count: msg.count,
        });
        break;
      case "participant_left":
        this.emit("participant_left", {
          userId: msg.userId,
          count: msg.count,
        });
        break;
      case "hand_update":
        this.emit("hand_update", {
          userId: msg.userId,
          raised: msg.raised,
        });
        break;
      case "role_update":
        this.emit("role_update", {
          userId: msg.userId,
          role: msg.role,
        });
        break;
      case "session_started":
        this.emit("session_started", { startedAt: msg.startedAt });
        break;
      case "session_ended":
        this.emit("session_ended", { endedAt: msg.endedAt });
        break;
      case "screen_token":
        this.emit("screen_token", msg.media);
        break;
      case "recording":
        this.emit("recording", { active: msg.active, paused: msg.paused === true });
        break;
    }
  }

  private send(msg: WsClientMessage) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  /** Izoh yo'qolmaydi: ulanish uzilgan bo'lsa, tiklangach yuboriladi. `false` — hozir yuborilmadi, navbatda. */
  sendChat(body: string): boolean {
    this.outbox.push(body);
    if (this._state !== "joined" || this.ws?.readyState !== WebSocket.OPEN) return false;
    this.send({ type: "chat", body });
    this.awaitEcho();
    return true;
  }

  private flushOutbox() {
    for (const body of this.outbox) this.send({ type: "chat", body });
    this.awaitEcho();
  }

  private awaitEcho() {
    this.clearTimer("echoTimer");
    if (this.outbox.length) this.echoTimer = setTimeout(() => this.lost(), ECHO_TIMEOUT_MS);
  }

  private confirm(body: string) {
    const index = this.outbox.indexOf(body);
    if (index < 0) return;
    this.outbox.splice(index, 1);
    this.awaitEcho();
  }

  toggleHand(raised: boolean) {
    this.send({ type: "hand", raised });
  }

  /** Ilovadan ekran ulashish ruxsati. `null` — server ruxsat bermadi; javob kelmasa — xato. */
  requestScreen(): Promise<LiveMedia | null> {
    return new Promise((resolve, reject) => {
      const off = this.on("screen_token", (media) => {
        clearTimeout(timer);
        off();
        resolve(media);
      });
      const timer = setTimeout(() => {
        off();
        reject(new Error("Server ekran ulashish ruxsatini bermadi. Internetni tekshirib, qayta urinib ko'ring."));
      }, JOIN_TIMEOUT_MS);
      this.send({ type: "screen" });
    });
  }

  grantSpeaker(targetUserId: string) {
    this.send({ type: "mod:grant_speaker", targetUserId });
  }

  revokeSpeaker(targetUserId: string) {
    this.send({ type: "mod:revoke_speaker", targetUserId });
  }

  /** Suhbatdan chiqarish; `block` — shu suhbatga qayta ham kira olmaydi. */
  kick(targetUserId: string, block = false) {
    this.send({ type: "mod:kick", targetUserId, block });
  }

  deleteMessage(messageId: number) {
    this.send({ type: "mod:delete_message", messageId });
  }

  startSession() {
    this.send({ type: "mod:start" });
  }

  endSession() {
    this.send({ type: "mod:end" });
  }

  /** Faqat admin: yozib olish holatini (pauza bilan) hammaga e'lon qiladi. */
  setRecording(on: boolean, paused = false) {
    this.send({ type: "mod:recording", on, paused });
  }

  leave() {
    this.send({ type: "leave" });
    this.stop();
  }

  private stop() {
    this.clearTimer("reconnectTimer");
    this.sessionId = null;
    this.outbox = [];
    this.dropSocket();
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this.wake);
      window.removeEventListener("pageshow", this.wake);
      window.removeEventListener("online", this.wake);
    }
    this.setState("idle");
  }

  private clearTimer(name: "reconnectTimer" | "replyTimer" | "echoTimer") {
    const timer = this[name];
    if (timer) clearTimeout(timer);
    this[name] = null;
  }

  dispose() {
    this.leave();
    this.listeners.clear();
  }
}

// ── REST API ───────────────────────────────────────────────────────────

/** Ilovada sahifa https://localhost dan ochiladi — audio manzillari serverga ko'rsatilsin. */
export function withMediaUrls(session: LiveSession): LiveSession {
  return {
    ...session,
    archive: session.archive ? { ...session.archive, url: absoluteUrl(session.archive.url) } : null,
    recordings: session.recordings.map((r) => ({ ...r, url: absoluteUrl(r.url) })),
  };
}

/** Javob kelmasa yoki server xato qaytarsa — xato: chaqiruvchi eski ro'yxatni «bo'sh» deb o'ylamasin. */
export async function fetchLiveSessions(): Promise<LiveSession[]> {
  const res = await fetch(`${API_PREFIX}/live`, { credentials: "include" });
  if (!res.ok) throw new Error("Suhbatlar ro'yxatini yuklab bo'lmadi.");
  const data: { data: LiveSession[] } = await res.json();
  return (data.data ?? []).map(withMediaUrls);
}

const OFFLINE = "Serverga ulanib bo'lmadi. Internetni tekshirib, qayta urinib ko'ring.";

/** O'zgartiruvchi so'rov. Tarmoq xatosida `null`: tugma «kutilmoqda» holatida qotib qolmaydi. */
const send = (path: string, init: RequestInit): Promise<Response | null> =>
  fetch(`${API_PREFIX}${path}`, { ...init, credentials: "include" }).catch(() => null);

export async function createLiveSession(input: {
  bookTitle: string;
  title: string;
  scheduledAt: string;
  announcement?: { title: string; body: string };
}): Promise<LiveSession | null> {
  const res = await send("/live", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res?.ok) return null;
  const data: { data: LiveSession } = await res.json();
  return data.data ?? null;
}

/** Suhbat vaqti/sarlavhasini o'zgartirish (admin). Xato bo'lsa — xabar matni. */
export async function updateLiveSession(
  id: string,
  patch: { bookTitle?: string; title?: string; scheduledAt?: string; announcement?: { title: string; body: string } },
): Promise<LiveSession | string> {
  const res = await send(`/live/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  if (!res) return OFFLINE;
  const body = (await res.json().catch(() => ({}))) as { data?: LiveSession; error?: { message?: string } };
  if (!res.ok || !body.data) return body.error?.message ?? "Saqlab bo'lmadi.";
  return withMediaUrls(body.data);
}

/** Suhbatni boshlash (admin). Xato bo'lsa — xabar matni. */
export async function startLiveSessionRest(id: string): Promise<LiveSession | string> {
  const res = await send(`/live/${encodeURIComponent(id)}/start`, { method: "POST" });
  if (!res) return OFFLINE;
  const body = (await res.json().catch(() => ({}))) as { data?: LiveSession; error?: { message?: string } };
  if (!res.ok || !body.data) return body.error?.message ?? "Suhbatni boshlab bo'lmadi.";
  return withMediaUrls(body.data);
}

/** Bitta suhbatning joriy holati (modal kutayotganda yangilab turadi). */
export async function fetchLiveSessionState(id: string): Promise<LiveSession | null> {
  const res = await fetch(`${API_PREFIX}/live/${encodeURIComponent(id)}`, { credentials: "include" });
  if (!res.ok) return null;
  const body: { data?: { session: LiveSession } } = await res.json();
  return body.data?.session ? withMediaUrls(body.data.session) : null;
}

/** Suhbat izohlari (admin/moderator), eskidan yangiga, sahifalab. Xato bo'lsa — xabar matni. */
export async function fetchLiveMessages(id: string, cursor: string | null): Promise<Page<LiveMessage> | string> {
  const query = new URLSearchParams({ limit: "100" });
  if (cursor) query.set("cursor", cursor);
  const res = await fetch(`${API_PREFIX}/live/${encodeURIComponent(id)}/messages?${query}`, { credentials: "include" });
  const body = (await res.json().catch(() => ({}))) as { data?: Page<LiveMessage>; error?: { message?: string } };
  if (!res.ok || !body.data) return body.error?.message ?? "Izohlarni yuklab bo'lmadi.";
  return body.data;
}

/** Suhbatni o'chirish (admin). */
export async function deleteLiveSession(id: string): Promise<boolean> {
  const res = await fetch(`${API_PREFIX}/live/${encodeURIComponent(id)}`, { method: "DELETE", credentials: "include" });
  return res.ok;
}

/** Ishlov berilgan audioni olib tashlash (suhbat yana faqat adminlarga ko'rinadi). */
export async function removeLiveArchive(id: string): Promise<LiveSession | null> {
  const res = await fetch(`${API_PREFIX}/live/${encodeURIComponent(id)}/archive`, { method: "DELETE", credentials: "include" });
  if (!res.ok) return null;
  const data: { data: LiveSession } = await res.json();
  return data.data ? withMediaUrls(data.data) : null;
}

/** Xom yozuvni o'chirish (admin). */
export async function deleteLiveRecording(sessionId: string, recordingId: string): Promise<boolean> {
  const res = await fetch(`${API_PREFIX}/live/${encodeURIComponent(sessionId)}/recordings/${encodeURIComponent(recordingId)}`, {
    method: "DELETE",
    credentials: "include",
  });
  return res.ok;
}
