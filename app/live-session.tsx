"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { toast } from "sonner";
import {
  Flag,
  ArrowLeft,
  Camera,
  CameraOff,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  EllipsisVertical,
  Hand,
  MessageCircle,
  MessageCircleOff,
  Mic,
  MicOff,
  MonitorUp,
  MonitorX,
  Pause,
  Play,
  Square,
  SwitchCamera,
  Trash2,
  UserMinus,
  UserPlus,
  Ban,
  Users,
  X,
  Volume2,
  VolumeX,
} from "lucide-react";
import ReportDialog, { type Reported } from "./report-dialog";
import { useBlockedIds } from "@/lib/api/safety-client";
import { announceDarkScreen } from "@/lib/native-events";
import { APP_LINK_EVENT } from "@/lib/app-link";
import { useLiveMedia } from "@/lib/api/live-media";
import { nativeTalk } from "@/lib/api/native-talk";
import {
  LiveClient,
  fetchLiveSessionState,
  type LiveConnectionState,
} from "@/lib/api/live-client";
import { notifyViewerChanged, useViewer } from "@/lib/api/roles-client";
import { RoomRecorder, recordingSupported, saveRecordingFile } from "@/lib/api/live-recorder";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LoginDialog } from "./login-dialog";
import { Avatar } from "./live-avatar";
import LiveComposer from "./live-composer";
import SharedScreen from "./live-shared-screen";
import { VideoTrackView } from "./live-video";
import TalkComments from "./talk-comments";
import TalkGate from "./talk-gate";
import TalksBoard from "./talks-board";
import { OPEN_TALK_EVENT, forgetRequestedTalk, inviteToTalk, requestTalk, requestedTalk } from "./talk-invite";
import { COPIED, SHARE_FAILED } from "./share-link";
import { dropTalk, putTalk, refreshTalks, useTalks } from "./use-talks";
import {
  LIMITS_LIVE,
  type LiveSession as LiveSessionType,
  type LiveParticipant,
  type LiveMessage,
  type LiveMedia,
  canHostLiveSession,
} from "@/shared/contract/live";
import { canModerate, type UserRole } from "@/shared/contract/roles";

/** Efirda bir vaqtda ko'rinadigan izohlar: eskilari tepada yo'qoladi, xona to'lib ketmaydi. */
const FLOAT_MAX = 6;

/** Suhbatdan chiqarilganda ro'yxat ustida ko'rinadigan izoh. */
const KICK_NOTICE = {
  removed: "Moderator sizni suhbatdan chiqardi. Xohlasangiz, qayta qo‘shilishingiz mumkin.",
  blocked: "Moderator sizni bu suhbatdan bloklagan — qayta qo‘shilib bo‘lmaydi.",
  replaced: "Hisobingiz boshqa qurilmadan kirdi — bu qurilmada suhbat yopildi.",
} as const;

/**
 * Efirdagi izohlar (Instagram/TikTok live kabi): pastdan chiqadi, eskilari tepaga suriladi. Izohlar uchun
 * ko'rinmas, balandligi belgilangan joy ajratilgan: unga sig'magan eng eski izoh chegaradan chiqishi bilan
 * yo'qoladi (yarim kesilgan izoh ko'rinmaydi). Har izohning umri ham cheklangan — CSS animatsiyasi tugaganda
 * ro'yxatdan olinadi. Moderator izoh ustiga borsa oqim to'xtab turadi va izohni o'chira oladi.
 */
function FloatingComments({ items, myId, canDelete, onGone, onDelete }: {
  items: LiveMessage[];
  myId: string | null;
  canDelete: boolean;
  onGone: (id: number) => void;
  onDelete: (id: number) => void;
}) {
  const areaRef = useRef<HTMLDivElement>(null);
  const stackRef = useRef<HTMLOListElement>(null);
  const onGoneRef = useRef(onGone);
  useLayoutEffect(() => {
    onGoneRef.current = onGone;
  });

  useEffect(() => {
    const area = areaRef.current;
    const stack = stackRef.current;
    if (!area || !stack) return;
    // ResizeObserver chizishdan oldin chaqiriladi: chegaradan chiqqan izoh shu kadrning o'zida yashiriladi.
    const trim = () => {
      const edge = area.getBoundingClientRect().top;
      for (const item of stack.children) {
        if (!(item instanceof HTMLElement)) continue;
        if (item.getBoundingClientRect().top >= edge - 0.5) break;
        if (item.dataset.gone) continue;
        item.dataset.gone = "1";
        onGoneRef.current(Number(item.dataset.id));
      }
    };
    const observer = new ResizeObserver(trim);
    observer.observe(area);
    observer.observe(stack);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={areaRef} className={`live-float${canDelete ? " can-moderate" : ""}`}>
      <ol ref={stackRef} className="live-float-stack" role="log" aria-live="polite" aria-label="Jonli izohlar">
        {items.map((msg) => (
          <li
            key={msg.id}
            data-id={msg.id}
            className={`live-float-item${msg.userId === myId ? " is-mine" : ""}`}
            onAnimationEnd={(e) => { if (e.animationName.startsWith("live-float-life")) onGone(msg.id); }}
          >
            <div className="live-float-bubble">
              <Avatar name={msg.userName} />
              <p><strong>{msg.userName}</strong> {msg.body}</p>
              {canDelete && (
                <button type="button" aria-label={`${msg.userName} izohini o‘chirish`} title="Izohni o‘chirish" onClick={() => onDelete(msg.id)}>
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Klaviatura yopgan joy shundan katta bo'lsa hisobga olinadi (kichik farq — navigatsiya paneli). */
const COVERED_MIN_PX = 90;

type Me = { userId: string; role: UserRole };

// Qaysi suhbatda ekanimiz: sahifa yangilansa yoki yopilib qayta ochilsa, o'sha suhbatga qaytamiz.
const ACTIVE_KEY = "bir-live-active";
function rememberActive(id: string | null) {
  try { if (id) localStorage.setItem(ACTIVE_KEY, id); else localStorage.removeItem(ACTIVE_KEY); } catch { /* shaxsiy rejim */ }
}
function readActive(): string | null {
  try { return localStorage.getItem(ACTIVE_KEY); } catch { return null; }
}

// ── Main Component ──────────────────────────────────────────────────

export default function LiveSession({
  name,
}: {
  name: string;
  date: number;
}) {
  const viewer = useViewer();
  const isAdmin = viewer?.role === "admin";
  /** Admin har qanday, moderator esa o'zi ochgan suhbatni boshlaydi va tugatadi (server ham shunday tekshiradi). */
  const canHost = (talk: LiveSessionType) => Boolean(viewer && canHostLiveSession(viewer.role, talk, viewer.userId));

  const { sessions, state: listState } = useTalks();
  /** Ochilishi so'ralgan suhbat: hisob holati ma'lum bo'lguncha yoki mehmon kirguncha kutadi. */
  const [wanted, setWanted] = useState<string | null>(null);
  /** Server hisobni tanimadi (sessiya bekor qilingan) — kirish oynasi. */
  const [loginAsked, setLoginAsked] = useState(false);
  const loginOpen = loginAsked || (wanted !== null && viewer !== null && !viewer.signedIn);
  /** Boshlanmagan suhbat oynasi (vaqt hisoblagichi). */
  const [gateId, setGateId] = useState<string | null>(null);
  const gateSession = gateId ? sessions.find((s) => s.id === gateId) ?? null : null;
  const [listNotice, setListNotice] = useState("");

  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [connState, setConnState] = useState<LiveConnectionState>("idle");
  const [sessionData, setSessionData] = useState<LiveSessionType | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [participants, setParticipants] = useState<LiveParticipant[]>([]);
  /** Hozir efirda suzib turgan izohlar (tarix saqlanmaydi). */
  const [floating, setFloating] = useState<LiveMessage[]>([]);
  const [participantCount, setParticipantCount] = useState(0);
  const [handRaised, setHandRaised] = useState(false);
  /** Qo'l ko'targanlar navbati — ko'tarilgan tartibda (shu qurilma ko'rgan tartib; kirishdan oldingilar boshida). */
  const [handOrder, setHandOrder] = useState<string[]>([]);
  /** Efirdagi izohlar oqimi ko'rinadimi (⋮ menyusidan yashiriladi). */
  const [commentsOn, setCommentsOn] = useState(true);
  /** Izoh yozish maydoni ochiq: faqat klaviatura bilan birga. */
  const [composing, setComposing] = useState(false);
  /** Bir nechta kamerada bosilgan video kattalashadi, qolganlari ostida qatorda turadi. */
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [reported, setReported] = useState<Reported | null>(null);
  const blocked = useBlockedIds(activeSessionId !== null);
  /** Admin/moderator: tugagan suhbat izohlari oynasi. */
  const [archiveOpen, setArchiveOpen] = useState(false);
  /** Taqdimot paytida qatnashchilar yon panelda. Kimning taqdimotida ochilgani saqlanadi: yangi taqdimot yopiq paneldan boshlanadi. */
  const [peopleFor, setPeopleFor] = useState<string | null>(null);
  /** O'zim yuborgan izohlar vaqti — server chegarasiga yetmasdan oldin yozilgan matn yo'qolmasin. */
  const sentAtRef = useRef<number[]>([]);
  const [draft, setDraft] = useState("");
  const overlayRef = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<LiveParticipant | null>(null);
  const [notice, setNotice] = useState("");
  const [media, setMedia] = useState<LiveMedia | null>(null);
  const [minimized, setMinimized] = useState(false);
  const rejoinTried = useRef(false);
  // Yozib olish adminning brauzerida ishlaydi va suhbatdan mustaqil: o'z tugmasi bilan boshlanadi/tugaydi.
  const recorderRef = useRef<RoomRecorder | null>(null);
  // Suhbat tugagan, lekin yozuv hali ketyapti: yozuv tugagach ovoz ulanishi yopiladi.
  const endedRef = useRef(false);
  const [recBusy, setRecBusy] = useState(false);
  const [recPaused, setRecPaused] = useState(false);
  /** Yozuv aynan shu brauzerda ketyaptimi (pauza va vaqt faqat yozayotgan adminda). */
  const [ownRecording, setOwnRecording] = useState(false);
  const [recElapsed, setRecElapsed] = useState(0);
  /** To'xtatilgan yozuvning mahalliy nusxasi — admin uni faylga saqlaydi. */
  const [recFile, setRecFile] = useState<{ blob: Blob; extension: string; name: string } | null>(null);

  const clientRef = useRef<LiveClient | null>(null);
  const requestScreen = () => clientRef.current?.requestScreen() ?? Promise.resolve(null);
  const av = useLiveMedia(activeSessionId ? media : null, setNotice, requestScreen);
  const sharerId = av.screenSharer?.userId ?? null;
  // Yon panel: taqdimotda hamma, kameralar yoqilganda esa faqat videosizlar shu yerda turadi.
  const camerasOn = !sharerId && participants.some((p) => av.byUser(p.userId).camera);
  const dockKey = sharerId ?? (camerasOn && participants.some((p) => !av.byUser(p.userId).camera) ? "cameras" : null);
  const peopleOpen = dockKey !== null && peopleFor === dockKey;
  // Panel yo'qoldi — keyin o'z-o'zidan ochilib chiqmasin.
  if (dockKey === null && peopleFor !== null) setPeopleFor(null);
  /** Kichraytirilgan suhbat tugmasining oynachasi ochiq. */
  const [bubbleOpen, setBubbleOpen] = useState(false);

  const meRef = useRef<Me | null>(null);

  // Suhbatni ochish so'rovi: ro'yxatdan, bosh sahifadan yoki taklif havolasidan (kirishdan oldingi so'rov ham).
  useEffect(() => {
    queueMicrotask(() => setWanted((prev) => prev ?? requestedTalk()));
    const onOpen = (event: Event) => setWanted((event as CustomEvent<string>).detail);
    window.addEventListener(OPEN_TALK_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_TALK_EVENT, onOpen);
  }, []);

  useEffect(() => {
    if (!wanted || !viewer?.signedIn) return;
    const id = wanted;
    queueMicrotask(() => {
      setWanted(null);
      forgetRequestedTalk();
      void enterTalk(id);
    });
    // enterTalk har renderda yangi; so'rov esa bir marta bajariladi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, viewer]);

  useEffect(() => {
    if (listState !== "ready" || !viewer || rejoinTried.current || activeSessionId) return;
    rejoinTried.current = true;
    // Odam aniq bir suhbatni so'ragan — oldingisiga qaytarilmaydi.
    if (wanted || requestedTalk()) return;
    const saved = readActive();
    const session = saved ? sessions.find((s) => s.id === saved) : null;
    if (session && session.status === "live" && viewer.signedIn) joinSession(session.id);
    else if (saved) rememberActive(null);
    // joinSession barqaror emas, lekin bu effekt faqat bir marta ishlaydi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listState, viewer, sessions, activeSessionId]);

  useEffect(() => {
    return () => {
      void recorderRef.current?.stop();
      clientRef.current?.dispose();
    };
  }, []);

  // Ulashilgan havola ilovada ochilsa, suhbat uzilmaydi — oynasi kichrayadi, post ustida ko'rinmaydi.
  useEffect(() => {
    const minimize = () => setMinimized(true);
    window.addEventListener(APP_LINK_EVENT, minimize);
    return () => window.removeEventListener(APP_LINK_EVENT, minimize);
  }, []);

  // Yon panel Escape bilan yopiladi.
  useEffect(() => {
    if (!peopleOpen) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setPeopleFor(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [peopleOpen]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 3500);
    return () => clearTimeout(timer);
  }, [notice]);

  /** Jonli suhbatga kiritadi, boshlanmaganida kutish oynasini ochadi, qolganida sababini aytadi. */
  async function enterTalk(id: string) {
    setListNotice("");
    if (activeSessionId === id) {
      setMinimized(false);
      return;
    }
    let talk: LiveSessionType | null;
    try {
      talk = await fetchLiveSessionState(id);
    } catch {
      setListNotice("Suhbatni ochib bo‘lmadi. Internetni tekshirib, qayta bosing.");
      return;
    }
    if (!talk || talk.status === "ended") {
      setListNotice(talk ? "Bu suhbat tugagan." : "Bu suhbat topilmadi yoki tugagan.");
      void refreshTalks();
      return;
    }
    putTalk(talk);
    if (talk.status === "planned") {
      setGateId(talk.id);
      return;
    }
    if (activeSessionId) leaveSession();
    joinSession(talk.id);
  }

  function closeLogin() {
    setLoginAsked(false);
    setWanted(null);
    forgetRequestedTalk();
  }

  /** Taklif natijasi xona ichida `setNotice`, ro'yxatda toast bilan ko'rsatiladi. */
  async function invite(talk: LiveSessionType, say: (message: string) => void) {
    const result = await inviteToTalk(talk);
    if (talk.audience === "team" && (result === "copied" || result === "shared")) {
      say("Bu jamoa suhbati: havola faqat admin va moderatorlarga ochiladi.");
      return;
    }
    if (result === "copied") say(COPIED);
    if (result === "failed") say(SHARE_FAILED);
  }

  function joinSession(sessionId: string) {
    clientRef.current?.dispose();
    const client = new LiveClient();
    clientRef.current = client;

    setActiveSessionId(sessionId);
    rememberActive(sessionId);
    setMinimized(false);
    setListNotice("");
    setFloating([]);
    setArchiveOpen(false);
    setPeopleFor(null);
    setComposing(false);
    setFocusedId(null);
    setParticipants([]);
    setHandOrder([]);
    endedRef.current = false;
    setSelected(null);
    setHandRaised(false);
    setMedia(null);

    client.on("state", setConnState);

    client.on("joined", (data) => {
      // Aloqa yo'q paytda suhbat tugagan bo'lsa ham, yozayotgan adminning ovoz ulanishi yozuv tugaguncha saqlanadi.
      const ended = data.session.status === "ended";
      endedRef.current = ended;
      if (!ended || !recorderRef.current) setMedia(data.media);
      if (ended && !recorderRef.current) rememberActive(null);
      setSessionData(data.session);
      setParticipants(data.participants);
      setHandOrder(data.participants.filter((p) => p.handRaised).map((p) => p.userId));
      setHandRaised(data.participants.some((p) => p.userId === data.you.userId && p.handRaised));
      setParticipantCount(data.session.participantCount);
      meRef.current = data.you;
      setMe(data.you);
    });

    client.on("chat", (msg) => {
      setFloating((prev) => [...prev, msg].slice(-FLOAT_MAX));
    });

    client.on("message_deleted", ({ messageId }) => {
      setFloating((prev) => prev.filter((m) => m.id !== messageId));
    });

    client.on("participant_joined", ({ participant, count }) => {
      setParticipants((prev) => {
        const exists = prev.some((p) => p.userId === participant.userId);
        return exists ? prev : [...prev, participant];
      });
      setParticipantCount(count);
    });

    client.on("participant_left", ({ userId, count }) => {
      setParticipants((prev) => prev.filter((p) => p.userId !== userId));
      setHandOrder((prev) => prev.filter((id) => id !== userId));
      setSelected((prev) => (prev?.userId === userId ? null : prev));
      setParticipantCount(count);
    });

    client.on("hand_update", ({ userId, raised }) => {
      setHandOrder((prev) => {
        const rest = prev.filter((id) => id !== userId);
        return raised ? [...rest, userId] : rest;
      });
      setParticipants((prev) =>
        prev.map((p) =>
          p.userId === userId ? { ...p, handRaised: raised } : p,
        ),
      );
    });

    client.on("role_update", ({ userId, role }) => {
      setHandOrder((prev) => prev.filter((id) => id !== userId));
      setParticipants((prev) =>
        prev.map((p) =>
          p.userId === userId
            ? { ...p, role: role as LiveParticipant["role"], handRaised: false }
            : p,
        ),
      );
      if (meRef.current?.userId === userId) {
        setHandRaised(false);
        setNotice(role === "speaker" ? "Sizga so'z berildi" : "So'z navbatingiz tugadi");
      }
    });

    client.on("session_started", ({ startedAt }) => {
      setSessionData((prev) =>
        prev ? { ...prev, status: "live", startedAt } : prev,
      );
      setNotice("Suhbat boshlandi");
    });

    client.on("recording", ({ active, paused }) => {
      setSessionData((prev) => (prev ? { ...prev, recording: active } : prev));
      setRecPaused(active && paused);
      // Boshqa admin to'xtatgan bo'lsa, shu brauzerdagi yozuvni ham yakunlaymiz.
      if (!active && recorderRef.current) void finishRecording(false);
      setNotice(active ? (paused ? "Yozuv pauzada" : "Suhbat yozib olinmoqda") : "Yozib olish to'xtatildi");
    });

    client.on("session_ended", ({ endedAt }) => {
      setSessionData((prev) =>
        prev ? { ...prev, status: "ended", endedAt } : prev,
      );
      // Yozayotgan adminning ovoz ulanishi yozuv tugaguncha saqlanadi.
      endedRef.current = true;
      if (!recorderRef.current) {
        setMedia(null);
        rememberActive(null);
      }
    });

    client.on("kicked", (reason) => {
      if (recorderRef.current) void finishRecording(false);
      rememberActive(null);
      setMinimized(false);
      setActiveSessionId(null);
      setSessionData(null);
      setMedia(null);
      setListNotice(KICK_NOTICE[reason ?? "removed"]);
      void refreshTalks();
    });

    client.on("login_required", () => {
      leaveSession();
      // Kirgach shu suhbat o'zi ochiladi.
      requestTalk(sessionId, false);
      setLoginAsked(true);
      notifyViewerChanged();
    });

    client.on("error", (msg) => {
      // Server qo'shilishni (yoki qayta ulanishni) rad etdi: xona ochiq qotib qolmasin.
      if (client.state !== "joined") {
        leaveSession();
        setListNotice(msg);
        return;
      }
      setNotice(msg);
    });

    client.join(sessionId);
  }

  async function startRecording() {
    if (recorderRef.current || recBusy || !activeSessionId) return;
    if (!av.room || av.status !== "connected") {
      setNotice("Ovoz serveriga ulanilmagan — yozib bo'lmaydi.");
      return;
    }
    if (!recordingSupported()) {
      setNotice("Bu brauzer yozib olishni qo'llab-quvvatlamaydi.");
      return;
    }
    setRecBusy(true);
    const recorder = new RoomRecorder(av.room, activeSessionId, setNotice);
    try {
      await recorder.start();
      recorderRef.current = recorder;
      setOwnRecording(true);
      setRecElapsed(0);
      clientRef.current?.setRecording(true);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Yozib olishni boshlab bo'lmadi.");
    } finally {
      setRecBusy(false);
    }
  }

  /** Pauza: yozuv to'xtaydi, lekin fayl yopilmaydi — «Davom ettirish» o'sha faylga qo'shadi. */
  function toggleRecordingPause() {
    const recorder = recorderRef.current;
    if (!recorder) return;
    if (recorder.paused) recorder.resume();
    else recorder.pause();
    setRecPaused(recorder.paused);
    clientRef.current?.setRecording(true, recorder.paused);
  }

  /** `announce` — boshqalarga «yozuv to'xtadi» deb xabar berish (server orqali). */
  async function finishRecording(announce = true) {
    const recorder = recorderRef.current;
    if (announce) clientRef.current?.setRecording(false);
    if (!recorder) return;
    recorderRef.current = null;
    setOwnRecording(false);
    setRecBusy(true);
    await recorder.stop();
    setRecBusy(false);
    setRecPaused(false);
    if (endedRef.current) { setMedia(null); rememberActive(null); }
    setNotice("Yozuv serverda saqlandi. Nusxasini kompyuteringizga ham saqlashingiz mumkin.");
    const file = recorder.file();
    if (file.blob.size) {
      const day = new Date().toISOString().slice(0, 10);
      const title = (sessionData?.bookTitle ?? "suhbat").replace(/\s+/g, "-");
      setRecFile({ ...file, name: `Bir-Ilm-${title}-${day}` });
    }
  }

  /** Suhbatni tugatish. Yozuv ketayotgan bo'lsa, u ham to'xtashi kerak (xona yopiladi) — avval so'raymiz. */
  async function endTalk() {
    // Yozuv suhbatdan mustaqil: suhbat tugaydi, yozuv esa «Yozuvni to'xtatish» bosilguncha davom etadi.
    // Menyuda faqat ikonka turadi: adashib bosilsa, suhbat hamma uchun yopilib qolmasin.
    const question = recorderRef.current
      ? "Suhbat tugaydi, lekin yozuv davom etadi. Yozuvni alohida «Yozuvni to'xtatish» tugmasi bilan to'xtatasiz. Davom etasizmi?"
      : "Suhbat hamma uchun tugatilsinmi?";
    if (!window.confirm(question)) return;
    clientRef.current?.endSession();
  }

  function leaveSession() {
    if (recorderRef.current) void finishRecording();
    rememberActive(null);
    setMinimized(false);
    setBubbleOpen(false);
    clientRef.current?.leave();
    setActiveSessionId(null);
    setSessionData(null);
    setMe(null);
    setMedia(null);
    setConnState("idle");
    void refreshTalks();
  }

  function sendComment() {
    const body = draft.trim();
    if (!body) return;
    // Server ham tekshiradi; bu yerda — rad etiladigan izoh matni yo'qolib ketmasligi uchun.
    const now = Date.now();
    const recent = sentAtRef.current.filter((at) => now - at < LIMITS_LIVE.messageWindowMs);
    if (recent.length >= LIMITS_LIVE.messageBurst) {
      setNotice("Juda tez yozyapsiz — bir oz kuting.");
      return;
    }
    sentAtRef.current = [...recent, now];
    if (clientRef.current?.sendChat(body) === false) setNotice("Izoh aloqa tiklangach yuboriladi.");
    setDraft("");
  }

  /** Fokus bosishning o'zida qo'yiladi — aks holda telefon klaviaturani ochmaydi (`LiveComposer` ulanishi bilan fokuslanadi). */
  function toggleComposer() {
    flushSync(() => {
      setCommentsOn(true);
      setComposing(!composing);
    });
  }

  function toggleHand() {
    const next = !handRaised;
    setHandRaised(next);
    clientRef.current?.toggleHand(next);
  }

  function modAction(action: "grant" | "revoke" | "kick" | "block", target: LiveParticipant) {
    const client = clientRef.current;
    if (!client) return;
    if (action === "grant") client.grantSpeaker(target.userId);
    if (action === "revoke") client.revokeSpeaker(target.userId);
    if (action === "kick") client.kick(target.userId);
    if (action === "block") client.kick(target.userId, true);
    setSelected(null);
  }

  // Ovoz serveri uzilib, o'zi tiklanmasa: yangi ruxsat so'raladi va qayta ulanadi (useLiveMedia).
  const mediaDown = connState === "joined" && media !== null && sessionData?.status === "live" && (av.status === "off" || av.status === "error");
  const mediaRetries = useRef(0);
  useEffect(() => {
    if (av.status === "connected") mediaRetries.current = 0;
    if (!mediaDown) return;
    const timer = setTimeout(() => {
      mediaRetries.current += 1;
      clientRef.current?.refresh();
    }, Math.min(30_000, 2_000 * 2 ** mediaRetries.current));
    return () => clearTimeout(timer);
  }, [mediaDown, av.status, media]);

  // Ilovada: suhbat davomida Android ilovani fonda ham ishlatib turadi. Mikrofon yoqilgach qayta aytiladi —
  // ruxsat berilgandan keyingina xizmat fonda ham mikrofonni ushlab tura oladi.
  const talkTitle = activeSessionId && media ? sessionData?.bookTitle ?? "" : null;
  useEffect(() => {
    if (talkTitle !== null) nativeTalk()?.startTalk(talkTitle).catch(() => {});
  }, [talkTitle, av.micOn]);
  // Bildirishnomadagi «Tark etish»: ilova yopiq bo'lsa ham suhbatdan chiqadi.
  const leaveRef = useRef(leaveSession);
  useEffect(() => { leaveRef.current = leaveSession; });
  useEffect(() => nativeTalk()?.onLeave(() => leaveRef.current()), []);
  const talkActive = talkTitle !== null;
  useEffect(() => {
    if (!talkActive) return;
    return () => void nativeTalk()?.stopTalk().catch(() => {});
  }, [talkActive]);

  const canMod = canModerate(me?.role);
  const roomAdmin = me?.role === "admin";
  const roomHost = Boolean(me && sessionData && canHostLiveSession(me.role, sessionData, me.userId));
  const canInvite = sessionData?.status === "live";
  const status = sessionData?.status ?? "planned";
  const sharerName = sharerId ? participants.find((p) => p.userId === sharerId)?.name ?? "Qatnashchi" : null;

  // Boshqa qatnashchini bosganda amallar ochiladi: hammaga shikoyat va bloklash, moderatorga boshqaruv ham.
  const selectable = (p: LiveParticipant) => p.userId !== me?.userId;
  const pick = (p: LiveParticipant) => selectable(p) && setSelected(p);

  const allParticipants = participants;
  // Sahna o'zi paydo bo'ladi: taqdimot bo'lsa ekran, kamera yoqilgan bo'lsa videolar, aks holda faqat ovozli ro'yxat.
  const cameraPeople = participants.filter((p) => av.byUser(p.userId).camera);
  const stage: "screen" | "cameras" | null = sharerId ? "screen" : cameraPeople.length > 0 ? "cameras" : null;
  const cameraTile = (p: LiveParticipant) => {
    const m = av.byUser(p.userId);
    const mine = p.userId === me?.userId;
    const alone = stage === "cameras" && cameraPeople.length === 1;
    const canFocus = stage === "cameras" && cameraPeople.length > 1;
    const focused = canFocus && focusedId === p.userId;
    return (
      <div
        key={p.userId}
        className={`live-video-tile${m.speaking ? " speaking" : ""}${focused ? " is-focused" : ""}${canFocus ? " selectable" : ""}`}
        onClick={canFocus ? () => setFocusedId(focused ? null : p.userId) : undefined}
      >
        <Avatar name={p.name} />
        {m.camera && alone && <VideoTrackView track={m.camera} className="live-video-fill" />}
        {m.camera && <VideoTrackView track={m.camera} mirror={mine && !av.rearCamera} fit={alone ? "contain" : "cover"} />}
        <div className="live-video-label">
          {m.micOn ? <Mic size={14} aria-label="Mikrofon yoqiq" /> : <MicOff size={14} aria-label="Mikrofon o‘chiq" />}
          <strong>{mine ? "Siz" : p.name}</strong>
          {p.handRaised && <Hand size={14} aria-label="Qo‘l ko‘targan" />}
        </div>
        {selectable(p) && (
          <button type="button" className="live-tile-more" aria-label={`${p.name} bilan amallar`} onClick={(e) => { e.stopPropagation(); pick(p); }}>
            <EllipsisVertical size={16} />
          </button>
        )}
      </div>
    );
  };
  // Ro'yxat tartibi: boshlovchilar, so'zlovchilar, qo'l ko'targanlar (navbat bo'yicha), keyin tinglovchilar.
  const speakers = [
    ...allParticipants.filter((p) => p.role === "moderator"),
    ...allParticipants.filter((p) => p.role === "speaker"),
  ];
  const listenersList = allParticipants.filter((p) => p.role === "listener");
  const handRank = new Map(handOrder.map((id, index) => [id, index]));
  const handQueue = listenersList
    .filter((p) => p.handRaised)
    .sort((a, b) => (handRank.get(a.userId) ?? -1) - (handRank.get(b.userId) ?? -1));
  const quietListeners = listenersList.filter((p) => !p.handRaised);
  // Mikrofoni yoqiqlar birinchi (tartib barqaror: qolganlari o'z o'rnida).
  const micFirst = [...speakers].sort((a, b) => Number(av.byUser(b.userId).micOn) - Number(av.byUser(a.userId).micOn));
  const myRole = participants.find((p) => p.userId === me?.userId)?.role;
  const myQueuePlace = handQueue.findIndex((p) => p.userId === me?.userId) + 1;

  /** Qatnashchi qatori: rasm, ism, holat va mikrofon. `place` — qo'l ko'targanning navbatdagi o'rni. */
  const row = (p: LiveParticipant, place = 0) => {
    const m = av.byUser(p.userId);
    const speaker = p.role !== "listener";
    const state = m.speaking ? "gapiryapti"
      : place ? `qo‘l ko‘targan · ${place}-navbat`
      : p.role === "moderator" ? "boshlovchi"
      : speaker ? "so‘zlovchi"
      : "tinglayapti";
    return (
      <div
        key={p.userId}
        role="listitem"
        onClick={() => pick(p)}
        className={`live-row${speaker ? " is-speaker" : ""}${m.speaking ? " speaking" : ""}${place ? " has-hand" : ""}${selectable(p) ? " selectable" : ""}`}
      >
        <Avatar name={p.name} />
        <div>
          <strong>{p.name}</strong>
          <small>{p.userId === me?.userId ? `bu sizsiz · ${state}` : state}</small>
        </div>
        {m.camera && <Camera className="live-row-cam" size={17} aria-label="Kamera yoqiq" />}
        {place > 0 && canMod ? (
          <button type="button" className="live-row-grant" aria-label={`${p.name}ga so‘z berish`} onClick={(e) => { e.stopPropagation(); modAction("grant", p); }}>So‘z berish</button>
        ) : place > 0 ? <Hand size={18} aria-hidden="true" />
          : m.micOn ? <Mic size={18} aria-label="Mikrofon yoqiq" />
          : speaker ? <MicOff size={18} aria-label="Mikrofon o‘chiq" />
          : null}
      </div>
    );
  };

  /** Hamma qatnashchilar bitta ro'yxatda: xonada ham, taqdimot paytidagi yon panelda ham. */
  // Kamerasi yoqilganlar tepada videosi bilan turibdi — ro'yxatda takrorlanmaydi (taqdimot panelida hamma ko'rinadi).
  const listed = (p: LiveParticipant) => stage !== "cameras" || !av.byUser(p.userId).camera;
  const rows = [
    ...micFirst.filter(listed).map((p) => row(p)),
    ...handQueue.map((p, index) => (listed(p) ? row(p, index + 1) : null)).filter(Boolean),
    ...quietListeners.filter(listed).map((p) => row(p)),
  ];
  const dockSpeaking = participants.some((p) => listed(p) && av.byUser(p.userId).speaking);
  const focusOn = stage === "cameras" && cameraPeople.length > 1 && cameraPeople.some((p) => p.userId === focusedId);
  const people = (
    <>
      {canInvite && sessionData && !stage && (
        <button type="button" className="live-invite" onClick={() => void invite(sessionData, setNotice)}>
          <span><UserPlus size={19} aria-hidden="true" /></span>Odam taklif qilish
        </button>
      )}
      {rows.length > 0 && <div className="live-list" role="list" aria-label="Qatnashchilar">{rows}</div>}
    </>
  );

  // Tinglovchi so'z berilmaguncha mikrofon, kamera va ekranni yoqa olmaydi (ruxsat LiveKit serverida).
  const publishLocked = av.status !== "connected" || !av.canPublish;
  const lockedHint = av.status !== "connected" ? "Ovoz/video serveriga ulanilmagan" : "So'z berilganda yoqiladi";
  const recording = Boolean(sessionData?.recording);
  const listening = myRole === "listener";
  const mainControl = listening
    ? { label: handRaised ? "Qo‘lni tushirish" : "Qo‘l ko‘tarish", icon: Hand, state: handRaised ? "raised" : "muted", disabled: status !== "live", pending: false, action: toggleHand }
    : { label: av.micOn ? "Siz efirdasiz" : "Sukutdan chiqish", icon: av.micOn ? Mic : MicOff, state: av.micOn ? "live" : "muted", disabled: publishLocked, pending: av.busy === "mic", action: av.toggleMic };
  const MainIcon = mainControl.icon;

  // Yozib olish (admin yoki suhbatni ochgan moderator) — sarlavha qatorida, «Tugatish» yonida.
  // Yozuvni boshlagan odam boshqaradi; admin boshqaning yozuvini ham to'xtata oladi.
  const recControls = roomAdmin || ownRecording;
  const soundLabel = av.soundOn ? "Suhbat ovozini o‘chirish" : "Suhbat ovozini yoqish";
  const commentsLabel = commentsOn ? "Izohlarni yashirish" : "Izohlarni ko‘rsatish";
  const recLocked = status === "planned" || av.status !== "connected";
  const recHint = status === "planned" ? "Suhbat boshlangach yozib olinadi" : "Ovoz serveriga ulanilmagan";

  const screenLabel = av.screenOn ? "Ulashishni to‘xtatish" : "Ekranni ulashish";
  // Ulanish holati faqat e'tibor talab qilganda ko'rinadi: hammasi joyida bo'lsa qator joy olmaydi.
  const mediaState = status !== "live" ? null
    : !media ? "Faqat izohlar — ovoz serveri sozlanmagan"
    : av.status === "connected" ? null
    : av.status === "error" ? "Ovoz uzildi — qayta ulanmoqda…"
    : "Ovoz ulanmoqda…";

  // Admin ekranida yozuv vaqti (pauzalarsiz).
  useEffect(() => {
    if (!recording || !ownRecording) return;
    const timer = setInterval(() => setRecElapsed(recorderRef.current?.elapsed() ?? 0), 500);
    return () => clearInterval(timer);
  }, [recording, ownRecording]);

  // ── Active session overlay ─────────────────────────────────────────

  const roomOpen = Boolean(activeSessionId && connState !== "idle");
  // Suhbatga kamida bir marta kirilgan: aloqa uzilganda ham xona va yozilayotgan izoh ekranda qoladi.
  const inRoom = connState === "joined" || (sessionData !== null && sessionData.id === activeSessionId);
  // Xona ochiq turganda orqadagi sahifa aylanmaydi: aks holda g'ildirak/barmoq harakati xona ostidagi
  // sahifaga o'tadi va o'ng chetda uning aylantirish chizig'i bir lahza ko'rinib qoladi.
  const overlayShown = roomOpen && !minimized;
  useEffect(() => {
    if (!overlayShown) return;
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = "hidden";
    announceDarkScreen(true);
    return () => {
      root.style.overflow = previous;
      announceDarkScreen(false);
    };
  }, [overlayShown]);
  // Klaviatura ochilganda brauzer ekrani qisqarmasa ham xona ko'rinadigan qism bilan birga siljiydi.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv || !overlayShown) return;
    let full = vv.height;
    let width = window.innerWidth;
    let keyboard = 0;
    const sync = () => {
      const el = overlayRef.current;
      if (!el) return;
      if (Math.abs(window.innerWidth - width) > 40) { width = window.innerWidth; full = vv.height; }
      full = Math.max(full, vv.height);
      // Ayrim telefonlarda klaviatura ekranni qisqartirmay, ustidan yopadi: balandligini ilova aytadi, xona o'zi qisqaradi.
      const uncovered = full - keyboard;
      el.style.height = `${vv.height - uncovered > COVERED_MIN_PX ? uncovered : vv.height}px`;
      el.style.top = `${vv.offsetTop}px`;
    };
    const onKeyboard = (event: Event) => {
      keyboard = (event as Event & { keyboardHeight?: number }).keyboardHeight ?? 0;
      sync();
    };
    sync();
    window.addEventListener("keyboardDidShow", onKeyboard);
    window.addEventListener("keyboardDidHide", onKeyboard);
    vv.addEventListener("resize", sync);
    vv.addEventListener("scroll", sync);
    return () => {
      vv.removeEventListener("resize", sync);
      vv.removeEventListener("scroll", sync);
      window.removeEventListener("keyboardDidShow", onKeyboard);
      window.removeEventListener("keyboardDidHide", onKeyboard);
    };
  }, [overlayShown]);
  let overlay: React.ReactNode = null;
  if (overlayShown) {
    const bookTitle = sessionData?.bookTitle ?? "Yuklanmoqda...";
    const sessionTitle = sessionData?.title ?? "";

    overlay = createPortal(
      <div ref={overlayRef} className={`live-overlay${composing ? " is-composing" : ""}`} role="dialog" aria-modal="true" aria-label={`${bookTitle} jonli suhbat`}>
        <div className="live-window">
          <header className="live-topbar">
            <div className="live-topbar-main">
              <button className="live-plain-btn" aria-label="Suhbat oynasini kichraytirish" title="Kichraytirish — suhbatda qolasiz" onClick={() => { setComposing(false); setMinimized(true); }}>
                <ArrowLeft size={22} />
              </button>
              <div className="live-room-title">
                <strong title={sessionTitle}>{bookTitle}</strong>
                <span>
                  {status === "live" && <b className="live-indicator"><i /> LIVE</b>}
                  {status === "ended" && <b className="live-ended-chip">Tugagan</b>}
                  {participantCount} ta ishtirokchi
                </span>
              </div>
              {status === "live" && (
                <>
                  {canInvite && sessionData && (
                    <button type="button" className="live-plain-btn" aria-label="Odam taklif qilish" title="Suhbat havolasini yuborish" onClick={() => void invite(sessionData, setNotice)}>
                      <UserPlus size={19} />
                    </button>
                  )}
                  <button
                    type="button"
                    className={`live-plain-btn live-screen-btn${av.screenOn ? " on" : ""}`}
                    disabled={publishLocked || av.busy === "screen"}
                    aria-label={screenLabel}
                    title={publishLocked ? lockedHint : screenLabel}
                    onClick={av.toggleScreen}
                  >
                    {av.screenOn ? <MonitorX size={19} /> : <MonitorUp size={19} />}
                  </button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button type="button" className="live-plain-btn" aria-label="Suhbat menyusi"><EllipsisVertical size={20} /></button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent className="live-menu" align="end" sideOffset={8}>
                      {/* Faqat ikonkalar: nomi ekran o'quvchi va sichqoncha uchun `aria-label`/`title` da. */}
                      <DropdownMenuItem disabled={publishLocked || av.busy === "screen"} aria-label={screenLabel} title={publishLocked ? lockedHint : screenLabel} onSelect={() => void av.toggleScreen()}>
                        {av.screenOn ? <MonitorX /> : <MonitorUp />}
                      </DropdownMenuItem>
                      <DropdownMenuItem aria-label={soundLabel} title={soundLabel} onSelect={av.toggleSound}>
                        {av.soundOn ? <VolumeX /> : <Volume2 />}
                      </DropdownMenuItem>
                      <DropdownMenuItem aria-label={commentsLabel} title={commentsLabel} onSelect={() => setCommentsOn(!commentsOn)}>
                        {commentsOn ? <MessageCircleOff /> : <MessageCircle />}
                      </DropdownMenuItem>
                      {roomHost && !recording && (
                        <DropdownMenuItem disabled={recLocked || recBusy} aria-label="Yozib olishni boshlash" title={recLocked ? recHint : "Yozib olishni boshlash"} onSelect={() => void startRecording()}>
                          <CircleDot />
                        </DropdownMenuItem>
                      )}
                      {roomHost && (
                        <>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem variant="destructive" aria-label="Suhbatni tugatish" title="Suhbatni tugatish" onSelect={() => void endTalk()}>
                            <Square />
                          </DropdownMenuItem>
                        </>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </>
              )}
            </div>
            {(recording || mediaState) && (
              <div className="live-status-row">
                {mediaState && <span className={`live-media-pill media-${media ? av.status : "none"}`} role="status"><i />{mediaState}</span>}
                {recording && !recControls && (
                  <span className={`live-rec${recPaused ? " paused" : ""}`}>
                    <i /> {recPaused ? "Yozuv pauzada" : "Suhbat yozib olinmoqda"}
                  </span>
                )}
                {recording && recControls && (
                  <span className={`live-rec-ctl on${recPaused ? " paused" : ""}`} role="group" aria-label="Yozib olish">
                    <span className="live-rec-time" title={recPaused ? "Yozuv pauzada" : "Suhbat yozib olinmoqda"}>
                      <i /> {ownRecording ? clockOf(recElapsed) : "REC"}
                    </span>
                    {ownRecording && (
                      <button type="button" disabled={recBusy} onClick={toggleRecordingPause} aria-label={recPaused ? "Yozuvni davom ettirish" : "Yozuvni pauza qilish"} title={recPaused ? "Davom ettirish" : "Pauza"}>
                        {recPaused ? <Play size={13} /> : <Pause size={13} />}
                      </button>
                    )}
                    <button type="button" disabled={recBusy} onClick={() => void finishRecording()} aria-label="Yozuvni to‘xtatish" title="Yozuvni to‘xtatish">
                      <Square size={11} />
                    </button>
                  </span>
                )}
              </div>
            )}
          </header>

          {inRoom && status === "ended" && (
            <div className="live-status-banner ended">
              {canMod ? "Suhbat tugadi." : "Suhbat tugadi. Qatnashganingiz uchun rahmat!"}
              {canMod && (
                <button type="button" className="live-banner-btn" onClick={() => setArchiveOpen(true)}>
                  <MessageCircle size={14} /> Suhbat izohlari
                </button>
              )}
            </div>
          )}
          <div className="live-main">
            {/* Birinchi ulanish: xona hali noma'lum. Keyingi uzilishlarda xona joyida qoladi, tepada holat yozuvi chiqadi. */}
            {!inRoom && (
              <p className="live-connecting" role="status">
                {connState === "error" ? "Ulanib bo‘lmayapti — qayta urinilmoqda…" : "Ulanmoqda…"}
              </p>
            )}
            {inRoom && connState !== "joined" && (
              <p className="live-reconnect" role="status">Aloqa uzildi — qayta ulanmoqda…</p>
            )}

            {/* ── Yagona xona: ovozli asos + kerak bo'lsa video/taqdimot sahnasi ── */}
            {inRoom && (
              <div className={`live-room${stage ? " has-stage" : ""}`}>
                {stage === "screen" && av.screenSharer && (
                  <section className="live-stage live-stage-screen">
                    {av.screenSharer.track ? (
                      <SharedScreen key={av.screenSharer.userId} track={av.screenSharer.track} sharerName={sharerName} />
                    ) : (
                      <div className="live-own-screen">
                        <MonitorUp size={34} aria-hidden="true" />
                        <strong>Ekraningizni ulashmoqdasiz</strong>
                        <p>Boshqa ilovaga o‘ting — suhbatdagilar uni ko‘radi, ovozingiz ham eshitiladi.</p>
                        <button type="button" disabled={av.busy === "screen"} onClick={av.toggleScreen}>To‘xtatish</button>
                      </div>
                    )}
                    {cameraPeople.length > 0 && (
                      <div className="live-camera-strip">
                        {cameraPeople.map(cameraTile)}
                      </div>
                    )}
                  </section>
                )}

                {stage === "cameras" && (
                  <section
                    className={`live-stage live-cams n${Math.min(cameraPeople.length, 3)}${focusOn ? " has-focus" : ""}`}
                    style={focusOn ? { gridTemplateColumns: `repeat(${Math.max(3, cameraPeople.length - 1)}, minmax(0, 1fr))` } : undefined}
                    aria-label="Video yoqqanlar"
                  >
                    {cameraPeople.map(cameraTile)}
                  </section>
                )}

                {!stage && people}
              </div>
            )}

            {/* ── Taqdimot yoki video paytida qatnashchilar: o'ng chetdagi tugma bilan ochiladigan, ustidan yopuvchi panel ── */}
            {inRoom && dockKey && (
              <>
                {peopleOpen && <div className="live-people-scrim" aria-hidden="true" onClick={() => setPeopleFor(null)} />}
                <div className={`live-people-dock${peopleOpen ? " is-open" : ""}`}>
                  <button
                    type="button"
                    className={`live-people-tab${dockSpeaking ? " is-speaking" : ""}`}
                    aria-expanded={peopleOpen}
                    aria-controls="live-people"
                    aria-label={peopleOpen ? "Qatnashchilar ro‘yxatini yopish" : `Qatnashchilar ro‘yxatini ochish: ${rows.length} kishi${handQueue.length ? `, ${handQueue.length} kishi qo‘l ko‘targan` : ""}`}
                    onClick={() => setPeopleFor(peopleOpen ? null : dockKey)}
                  >
                    {peopleOpen ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
                    <Users size={15} />
                    <span>{rows.length}</span>
                    {handQueue.length > 0 && <b><Hand size={11} />{handQueue.length}</b>}
                  </button>
                  <aside id="live-people" className="live-people" aria-label="Qatnashchilar" inert={!peopleOpen}>
                    {people}
                  </aside>
                </div>
              </>
            )}

            {/* ── Efirdagi izohlar: xona ustida suzib o'tadi, alohida panel yo'q ── */}
            {inRoom && status === "live" && commentsOn && (
              <>
                <FloatingComments
                  items={floating.filter((m) => !blocked.has(m.userId))}
                  myId={me?.userId ?? null}
                  canDelete={canMod}
                  onGone={(id) => setFloating((prev) => prev.filter((m) => m.id !== id))}
                  onDelete={(id) => clientRef.current?.deleteMessage(id)}
                />
              </>
            )}

            {/* ── Moderator: qatnashchi bilan amallar ── */}
            {selected && (
              <div className="live-sheet-backdrop" onClick={() => setSelected(null)}>
                <div className="live-sheet" role="dialog" aria-label={`${selected.name} bilan amallar`} onClick={(e) => e.stopPropagation()}>
                  <div className="live-sheet-head">
                    <Avatar name={selected.name} />
                    <div>
                      <strong>{selected.name}</strong>
                      <small>
                        {selected.role === "moderator" ? "Boshlovchi" : selected.role === "speaker" ? "So'zlovchi" : "Tinglovchi"}
                        {selected.handRaised ? " · qo'l ko'targan" : ""}
                      </small>
                    </div>
                  </div>
                  {canMod && selected.role === "listener" && (
                    <button onClick={() => modAction("grant", selected)}><Mic size={17} /> So&apos;z berish</button>
                  )}
                  {canMod && selected.role === "speaker" && (
                    <button onClick={() => modAction("revoke", selected)}><MicOff size={17} /> So&apos;zni olish</button>
                  )}
                  {canMod && selected.role !== "moderator" && (
                    <>
                      <button className="danger" onClick={() => modAction("kick", selected)}><UserMinus size={17} /> Suhbatdan chiqarish</button>
                      <button className="danger" onClick={() => modAction("block", selected)}><Ban size={17} /> Bloklash (qayta kira olmaydi)</button>
                    </>
                  )}
                  <button onClick={() => { setReported({ target: "talk", id: selected.userId, name: selected.name }); setSelected(null); }}><Flag size={17} /> Shikoyat qilish</button>
                  <button className="ghost" onClick={() => setSelected(null)}>Bekor qilish</button>
                </div>
              </div>
            )}

            <ReportDialog item={reported} onClose={() => setReported(null)} />

            {av.audioBlocked && (
              <button className="live-audio-unlock" onClick={av.startAudio}>
                <Volume2 size={16} /> Ovozni eshitish uchun bosing
              </button>
            )}
            {notice && <div className="live-toast" role="status">{notice}</div>}
          </div>

          {/* ── Boshqaruv paneli ── */}
          <footer className="live-controls">
            {composing && inRoom && status === "live" && (
              <LiveComposer draft={draft} onDraft={setDraft} onSend={sendComment} onClose={() => setComposing(false)} />
            )}
            {inRoom && listening && handRaised && (
              <p className="live-queue-note" role="status">Navbatdasiz{myQueuePlace ? `: ${myQueuePlace}-o‘rin` : ""} — boshlovchi so‘z beradi.</p>
            )}
            <div className="live-control-actions">
              {av.cameraOn ? (
                <button type="button" onClick={av.flipCamera} disabled={av.busy === "camera"}>
                  <span><SwitchCamera size={22} /></span>
                  <small>Almashtirish</small>
                </button>
              ) : (
                <button type="button" className={av.soundOn ? "" : "is-off"} onClick={av.toggleSound} aria-pressed={av.soundOn}>
                  <span>{av.soundOn ? <Volume2 size={22} /> : <VolumeX size={22} />}</span>
                  <small>Ovoz</small>
                </button>
              )}
              <button
                type="button"
                className={`${av.cameraOn ? "active" : ""}${av.busy === "camera" ? " pending" : ""}`}
                onClick={av.toggleCamera}
                disabled={publishLocked || av.busy === "camera"}
                aria-pressed={av.cameraOn}
                title={publishLocked ? lockedHint : "Kamera"}
              >
                <span>{av.cameraOn ? <Camera size={22} /> : <CameraOff size={22} />}</span>
                <small>Kamera</small>
              </button>
              <button
                type="button"
                className={`live-main-btn is-${mainControl.state}${mainControl.pending ? " pending" : ""}`}
                onClick={mainControl.action}
                disabled={mainControl.disabled || mainControl.pending}
                title={mainControl.disabled ? lockedHint : mainControl.label}
              >
                <span><MainIcon size={34} /></span>
                <small>{mainControl.label}</small>
              </button>
              {/* Tugagan suhbatda izohlar oqimi yopiladi; admin/moderator bu tugma bilan izohlar oynasini ochadi. */}
              <button
                type="button"
                className={composing ? "active" : ""}
                // Maydon fokusni yo'qotib yopilmasin: aks holda shu bosish uni qayta ochib yuboradi.
                onMouseDown={(e) => { if (composing) e.preventDefault(); }}
                onClick={() => (status === "ended" ? setArchiveOpen(true) : toggleComposer())}
                disabled={!inRoom || (status === "ended" ? !canMod : status !== "live")}
                aria-expanded={status === "ended" ? undefined : composing}
              >
                <span><MessageCircle size={22} /></span>
                <small>Izohlar</small>
              </button>
              <button type="button" className="live-hangup" onClick={leaveSession} aria-label="Suhbatdan chiqish">
                <span><X size={24} /></span>
                <small>Tark etish</small>
              </button>
            </div>
          </footer>
        </div>
      </div>
      , document.body);
  }

  const reopen = () => { setBubbleOpen(false); setMinimized(false); };
  const miniBar = roomOpen && minimized ? createPortal(
    <div className={`live-bubble${av.micOn ? " is-live" : ""}`}>
      {bubbleOpen && (
        <>
          <div className="live-bubble-scrim" aria-hidden="true" onClick={() => setBubbleOpen(false)} />
          <div className="live-bubble-card" role="dialog" aria-label="Jonli suhbat">
            <button type="button" className="live-bubble-title" onClick={reopen}>
              <strong>{sessionData?.bookTitle ?? "Jonli suhbat"}</strong>
              <small>{participantCount} ta ishtirokchi · qaytish</small>
            </button>
            <div>
              <button type="button" onClick={av.toggleSound} aria-pressed={av.soundOn}>
                <span>{av.soundOn ? <Volume2 size={20} /> : <VolumeX size={20} />}</span>Ovoz
              </button>
              <button type="button" className={av.micOn ? "on" : ""} disabled={publishLocked || av.busy === "mic"} onClick={av.toggleMic} aria-pressed={av.micOn}>
                <span>{av.micOn ? <Mic size={20} /> : <MicOff size={20} />}</span>{av.micOn ? "Efirdasiz" : "Ovozsiz"}
              </button>
              <button type="button" className="danger" onClick={leaveSession}>
                <span><X size={20} /></span>Tark etish
              </button>
            </div>
          </div>
        </>
      )}
      <button type="button" className="live-bubble-btn" aria-label="Jonli suhbat davom etmoqda" aria-expanded={bubbleOpen} onClick={() => setBubbleOpen(!bubbleOpen)}>
        {av.micOn ? <Mic size={24} /> : <MicOff size={24} />}
      </button>
    </div>,
    document.body,
  ) : null;

  // ── Suhbatlar ro'yxati ─────────────────────────────────────────────

  return (
    <>
      <TalksBoard
        sessions={sessions}
        state={listState}
        isAdmin={isAdmin}
        canHost={canHost}
        userId={viewer?.userId ?? null}
        notice={wanted && !viewer ? "Hisobingiz tekshirilmoqda…" : listNotice}
        staff={canModerate(viewer?.role)}
        onOpen={requestTalk}
        onJoin={joinSession}
        onInvite={(talk) => void invite(talk, toast)}
        onChange={putTalk}
        onRemove={dropTalk}
      />
      {gateSession && (
        <TalkGate
          session={gateSession}
          canStart={canHost(gateSession)}
          onBack={() => setGateId(null)}
          onChange={putTalk}
          onInvite={() => void invite(gateSession, toast)}
          onEnter={(id) => { setGateId(null); joinSession(id); }}
        />
      )}
      {viewer && (
        <LoginDialog
          viewer={viewer}
          open={loginOpen}
          onOpenChange={(open) => { if (!open) closeLogin(); }}
          notice="Suhbatga kirish uchun hisobingizga kiring. Kirgach, suhbat o‘zi ochiladi."
        />
      )}

      {overlay}
      {miniBar}
      {recFile && <SaveRecordingDialog file={recFile} onClose={() => setRecFile(null)} />}
      {archiveOpen && sessionData && canMod && <TalkComments talk={sessionData} onClose={() => setArchiveOpen(false)} />}
    </>
  );
}

const clockOf = (ms: number) => {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = String(Math.floor((total % 3600) / 60)).padStart(2, "0");
  const sec = String(total % 60).padStart(2, "0");
  return h ? `${h}:${m}:${sec}` : `${m}:${sec}`;
};

/** To'xtatilgan yozuvni faylga saqlash: nomini admin yozadi, papkani tizim oynasida tanlaydi. */
function SaveRecordingDialog({ file, onClose }: { file: { blob: Blob; extension: string; name: string }; onClose: () => void }) {
  const [name, setName] = useState(file.name);
  const [busy, setBusy] = useState(false);
  const mb = (file.blob.size / (1024 * 1024)).toFixed(1);

  async function save() {
    setBusy(true);
    const saved = await saveRecordingFile(file.blob, name, file.extension);
    setBusy(false);
    if (saved) onClose();
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent className="app-dialog live-save">
        <DialogTitle>Yozuvni faylga saqlash</DialogTitle>
        <DialogDescription>Yozuv serverda ham saqlandi ({mb} MB). Kompyuteringizga nusxa olish uchun fayl nomini yozing — keyin qaysi papkaga saqlashni tanlaysiz.</DialogDescription>
        <label className="pw-field" htmlFor="rec-name">
          <span>Fayl nomi</span>
          <input id="rec-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
        </label>
        <small className="pw-hint">Fayl turi: .{file.extension} (Opus audio)</small>
        <div className="live-save-actions">
          <button type="button" className="button secondary" disabled={busy} onClick={onClose}>Keyinroq</button>
          <button type="button" className="button" disabled={busy || !name.trim()} onClick={() => void save()}>{busy ? "Saqlanmoqda…" : "Saqlash"}</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
