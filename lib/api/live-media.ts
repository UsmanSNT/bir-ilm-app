/**
 * Jonli suhbatda ovoz, video va ekran ulashish (LiveKit).
 *
 * WebSocket `joined` xabari bilan kelgan token orqali ulanadi. Ruxsatlar
 * serverda: tinglovchi faqat eshitadi, so'z berilganda mikrofon ochiladi.
 */
"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import {
  ConnectionState,
  Room,
  RoomEvent,
  Track,
  ScreenSharePresets,
  VideoPresets,
  type LocalVideoTrack,
  type Participant,
  type RemoteParticipant,
  type RemoteTrack,
  type RemoteTrackPublication,
} from "livekit-client";
import { mediaOwner, screenIdentity, type LiveMedia } from "@/shared/contract/live";
import { nativeTalk } from "./native-talk";

export type MediaStatus = "off" | "connecting" | "connected" | "error";
type Busy = "mic" | "camera" | "screen" | "audio" | null;

export type ParticipantMedia = {
  camera?: Track;
  screen?: Track;
  micOn: boolean;
  speaking: boolean;
};

export type LiveMediaApi = {
  /** LiveKit xonasi (yozib olish uchun). Ulanmagan bo'lsa null. */
  room: Room | null;
  status: MediaStatus;
  canPublish: boolean;
  micOn: boolean;
  cameraOn: boolean;
  /** O'zim ekran ulashyapman (brauzerdan yoki telefon ilovasidan). */
  screenOn: boolean;
  /** Suhbat ovozi shu qurilmada eshitilyaptimi («Ovoz» tugmasi). */
  soundOn: boolean;
  /** Orqa kamera yoqilgan: o'z tasvirim oynadagidek teskari ko'rsatilmaydi. */
  rearCamera: boolean;
  /** Brauzer ovozni avtomatik ijro etishni blokladi — foydalanuvchi bosishi kerak. */
  audioBlocked: boolean;
  /** Hozir yoqilayotgan/o'chirilayotgan qurilma — tugma qulflanadi. */
  busy: Busy;
  byUser: (userId: string) => ParticipantMedia;
  /** Hozir ekran ulashayotgan qatnashchi. `track` yo'q — o'zim telefondan ulashyapman (o'z ekranim yuklab olinmaydi). */
  screenSharer: { userId: string; track: Track | null } | null;
  toggleMic: () => Promise<void>;
  toggleCamera: () => Promise<void>;
  toggleScreen: () => Promise<void>;
  toggleSound: () => void;
  /** Old/orqa (kompyuterda — navbatdagi) kameraga o'tadi. */
  flipCamera: () => Promise<void>;
  startAudio: () => Promise<void>;
  devices: LocalDevices;
  activeCameraId: string | undefined;
  activeMicId: string | undefined;
  loadDevices: () => Promise<void>;
  selectCamera: (deviceId: string) => Promise<void>;
  selectMic: (deviceId: string) => Promise<void>;
};

export type LocalDevices = { cameras: MediaDeviceInfo[]; mics: MediaDeviceInfo[] };

const EMPTY: ParticipantMedia = { micOn: false, speaking: false };

export const CAMERA_KEY = "bir-live-camera";
export const MIC_KEY = "bir-live-mic";
// Windows ko'pincha Phone Link / OBS kabi virtual kamerani birinchi qo'yadi — ular faqat logotip ko'rsatadi.
const VIRTUAL_CAMERA = /virtual|phone link|link to windows|obs|snap camera|manycam|droidcam|epoccam|iriun|xsplit/i;

/** Sozlamalarda tanlangan qurilma (yo'q bo'lsa — brauzer standarti). */
export function savedDevice(key: string): string | undefined {
  try { return localStorage.getItem(key) ?? undefined; } catch { return undefined; }
}

export function rememberDevice(key: string, id: string) {
  try { localStorage.setItem(key, id); } catch { /* shaxsiy rejimda saqlanmasa ham ishlaydi */ }
}

/** Kamera: avval foydalanuvchi tanlagani, bo'lmasa virtual bo'lmagan birinchi kamera. */
async function pickCamera(): Promise<string | undefined> {
  const cameras = await Room.getLocalDevices("videoinput", false).catch(() => [] as MediaDeviceInfo[]);
  let saved: string | null = null;
  try { saved = localStorage.getItem(CAMERA_KEY); } catch { /* yo'q */ }
  if (saved && cameras.some((c) => c.deviceId === saved)) return saved;
  const labelled = cameras.filter((c) => c.label);
  if (!labelled.length) return undefined;
  const real = labelled.find((c) => !VIRTUAL_CAMERA.test(c.label));
  return real?.deviceId;
}

// Tez-tez bosilganda bir manbadan ikki trek paydo bo'lishi mumkin — eng oxirgi faolini olamiz.
function trackOf(p: Participant, source: Track.Source): Track | undefined {
  let found: Track | undefined;
  for (const pub of p.trackPublications.values()) {
    if (pub.source === source && !pub.isMuted && pub.track) found = pub.track;
  }
  return found;
}

/**
 * Ekran ulashish: matn va interfeys uchun aniqlik muhim, shuning uchun 1080p/30 kadr tasvirga olinadi (ramka tezligi
 * tarmoq yetmasa avtomatik kamayadi, aniqlik emas — `contentHint: "detail"`). Uch qatlam yuboriladi: 360p (tor oyna,
 * sust internet), 720p va 1080p (kattalashtirilganda/to'liq ekranda). Tomoshabin faqat kerakli qatlamni oladi,
 * hech kim olmaydigan qatlamni `dynacast` yubormaydi — ulashuvchi uchun qo'shimcha yuk deyarli yo'q.
 */
const SCREEN_CAPTURE = ScreenSharePresets.h1080fps30;
const SCREEN_PUBLISH = {
  screenShareEncoding: SCREEN_CAPTURE.encoding,
  screenShareSimulcastLayers: [ScreenSharePresets.h360fps15, ScreenSharePresets.h720fps15],
};

/** Ilovaga qaytgach kamera shuncha vaqtda o'zi tiklanmasa, qayta ochiladi. */
const CAMERA_CHECK_MS = 1500;

/** O'zim yuborayotgan kamera treki. */
const cameraTrack = (room: Room | null): LocalVideoTrack | undefined =>
  room?.localParticipant.getTrackPublication(Track.Source.Camera)?.videoTrack as LocalVideoTrack | undefined;

class TimeoutError extends Error {
  constructor() {
    super("Ekran ulashish ulanmadi: media serveri javob bermadi. Qayta urinib ko'ring (LiveKit serveri yangi versiyada bo'lishi kerak).");
    this.name = "TimeoutError";
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new TimeoutError()), ms);
    promise.then((v) => { clearTimeout(timer); resolve(v); }, (e) => { clearTimeout(timer); reject(e); });
  });
}

function explain(error: unknown): string {
  if (typeof navigator !== "undefined" && !navigator.mediaDevices) {
    return "Kamera, mikrofon va ekran ulashish faqat HTTPS saytda ishlaydi.";
  }
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError") return "Brauzer ruxsat bermadi. Manzil satridagi qulf belgisidan ruxsatni yoqing.";
  if (name === "NotFoundError") return "Qurilma topilmadi: kamera yoki mikrofon ulanmagan.";
  if (name === "NotReadableError") return "Qurilma band: boshqa dastur kamera yoki mikrofonni ishlatmoqda.";
  return error instanceof Error ? error.message : "Media xatosi.";
}

/** `requestScreen` — ilovadan ekran ulashish ruxsatini serverdan so'raydi (`null` — ruxsat yo'q). */
export function useLiveMedia(
  media: LiveMedia | null,
  onError: (message: string) => void,
  requestScreen: () => Promise<LiveMedia | null>,
): LiveMediaApi {
  const hostRef = useRef<HTMLElement | null>(null);
  const [soundOn, setSoundOn] = useState(true);
  const soundRef = useRef(true);
  const roomRef = useRef<Room | null>(null);
  const usedTokenRef = useRef<string | undefined>(undefined);
  const [room, setRoom] = useState<Room | null>(null);
  const [status, setStatus] = useState<MediaStatus>("off");
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const onErrorRef = useRef(onError);
  const busyRef = useRef<Busy>(null);
  useEffect(() => {
    onErrorRef.current = onError;
  });

  const connected = media !== null;
  const url = media?.url;
  const token = media?.token;

  useEffect(() => {
    if (!connected || !url || !token) return;
    // Qayta ulanishda yangi token keladi, lekin mavjud media ulanish saqlanadi.
    if (roomRef.current) return;

    const host = document.createElement("div");
    host.hidden = true;
    document.body.appendChild(host);
    hostRef.current = host;

    const room = new Room({
      // Qatlam tanlashda ekranning piksel zichligi hisobga olinadi: ulashilgan ekrandagi mayda matn xira chiqmaydi.
      adaptiveStream: { pixelDensity: "screen" },
      dynacast: true,
      audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1, sampleRate: 48_000 },
      // Standart nutq sifati (~24 kbit/s) kitob muhokamasi uchun past: ovoz "g'ijirlab" eshitiladi.
      publishDefaults: { audioPreset: { maxBitrate: 64_000 }, dtx: true, red: true },
      // Mobil internetda 720p yuklash qiyin; suhbat uchun 540p yetarli.
      videoCaptureDefaults: { resolution: VideoPresets.h540.resolution },
    });
    roomRef.current = room;
    setRoom(room);

    const onTrack = (track: RemoteTrack) => {
      if (track.kind === Track.Kind.Audio) {
        const element = track.attach();
        element.muted = !soundRef.current;
        host.appendChild(element);
      }
      refresh();
    };
    const offTrack = (track: RemoteTrack) => {
      track.detach().forEach((el) => el.remove());
      refresh();
    };

    // O'z telefonimdan ulashilgan ekranni qaytarib yuklab olmaymiz: trafik ham, cheksiz «oyna ichida oyna» ham kerak emas.
    const onPublished = (publication: RemoteTrackPublication, participant: RemoteParticipant) => {
      if (participant.identity === screenIdentity(room.localParticipant.identity)) publication.setSubscribed(false);
      refresh();
    };

    room
      .on(RoomEvent.TrackPublished, onPublished)
      .on(RoomEvent.TrackUnpublished, refresh)
      .on(RoomEvent.TrackSubscribed, onTrack)
      .on(RoomEvent.TrackUnsubscribed, offTrack)
      .on(RoomEvent.TrackMuted, refresh)
      .on(RoomEvent.TrackUnmuted, refresh)
      .on(RoomEvent.LocalTrackPublished, refresh)
      .on(RoomEvent.LocalTrackUnpublished, refresh)
      .on(RoomEvent.ParticipantConnected, refresh)
      .on(RoomEvent.ParticipantDisconnected, refresh)
      .on(RoomEvent.ActiveSpeakersChanged, refresh)
      .on(RoomEvent.ParticipantPermissionsChanged, refresh)
      .on(RoomEvent.AudioPlaybackStatusChanged, refresh)
      .on(RoomEvent.MediaDevicesError, (e: Error) => onErrorRef.current(explain(e)))
      .on(RoomEvent.ConnectionStateChanged, (state: ConnectionState) => {
        setStatus(
          state === ConnectionState.Connected ? "connected"
            : state === ConnectionState.Disconnected ? "off"
            : "connecting",
        );
      });

    usedTokenRef.current = token;
    setStatus("connecting");
    room.connect(url, token).catch((e: unknown) => {
      setStatus("error");
      onErrorRef.current(`Ovoz/video serveriga ulanib bo'lmadi: ${e instanceof Error ? e.message : e}`);
    });

    const offStopped = nativeTalk()?.onScreenStopped(refresh);

    return () => {
      offStopped?.();
      room.removeAllListeners();
      room.disconnect();
      host.remove();
      hostRef.current = null;
      roomRef.current = null;
      setRoom(null);
      setStatus("off");
      usedTokenRef.current = undefined;
    };
    // Token har qayta ulanishda yangilanadi; media faqat suhbatga kirib-chiqqanda qayta ulanadi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected, url]);

  // LiveKit o'zi tiklay olmagan uzilish (telefon uzoq fonda turgan): yangi token kelishi bilan o'sha xonaga qayta ulanadi.
  useEffect(() => {
    const current = roomRef.current;
    if (!current || !url || !token || usedTokenRef.current === token) return;
    if (current.state !== ConnectionState.Disconnected) return;
    usedTokenRef.current = token;
    current.connect(url, token).catch(() => setStatus("error"));
  }, [token, url]);

  // Ilova fonda turganda Android kamerani olib qo'yadi. LiveKit uni o'zi qayta ochadi; ulgurmasa — shu yerda.
  useEffect(() => {
    if (!room) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onVisible = () => {
      clearTimeout(timer);
      if (document.visibilityState !== "visible") return;
      timer = setTimeout(() => {
        const track = cameraTrack(room);
        if (!track || track.isMuted || busyRef.current) return;
        const { readyState, muted } = track.mediaStreamTrack;
        if (readyState === "ended" || muted) track.restartTrack().catch((e: unknown) => onErrorRef.current(explain(e)));
      }, CAMERA_CHECK_MS);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [room]);

  const local = room?.localParticipant;
  const speakingIds = new Set(room?.activeSpeakers.map((p) => p.identity) ?? []);

  const participantFor = (userId: string): Participant | undefined => {
    if (!room) return undefined;
    if (room.localParticipant.identity === userId) return room.localParticipant;
    return room.remoteParticipants.get(userId);
  };

  const byUser = (userId: string): ParticipantMedia => {
    const p = participantFor(userId);
    if (!p) return EMPTY;
    return {
      camera: trackOf(p, Track.Source.Camera),
      screen: trackOf(p, Track.Source.ScreenShare),
      micOn: p.isMicrophoneEnabled,
      speaking: speakingIds.has(userId),
    };
  };

  const ownPhoneScreen = room?.remoteParticipants.get(screenIdentity(room.localParticipant.identity));
  const sharingPhone = Boolean(ownPhoneScreen?.getTrackPublication(Track.Source.ScreenShare));
  let screenSharer: LiveMediaApi["screenSharer"] = null;
  if (room && sharingPhone) {
    screenSharer = { userId: room.localParticipant.identity, track: null };
  } else if (room) {
    for (const p of [room.localParticipant, ...room.remoteParticipants.values()]) {
      const track = trackOf(p, Track.Source.ScreenShare);
      if (track) {
        screenSharer = { userId: mediaOwner(p.identity), track };
        break;
      }
    }
  }

  // Brauzer ruxsatidan oldin qurilma nomlari bo'sh keladi, shuning uchun ro'yxat menyu ochilganda yangilanadi.
  const [devices, setDevices] = useState<LocalDevices>({ cameras: [], mics: [] });
  const loadDevices = useCallback(async () => {
    try {
      const [cameras, mics] = await Promise.all([
        Room.getLocalDevices("videoinput", false),
        Room.getLocalDevices("audioinput", false),
      ]);
      setDevices({ cameras, mics });
    } catch {
      setDevices({ cameras: [], mics: [] });
    }
  }, []);

  // Kamera yoqilishi bir necha soniya olishi mumkin; shu vaqtda qayta bosish ikkinchi trek ochib yuborardi.
  const [busy, setBusy] = useState<Busy>(null);
  const run = useCallback(async (kind: NonNullable<Busy>, action: (r: Room) => Promise<unknown>, silentDenied = false) => {
    if (busyRef.current) return;
    const r = roomRef.current;
    if (!r || r.state !== ConnectionState.Connected) {
      onErrorRef.current("Ovoz/video serveriga hali ulanilmagan.");
      return;
    }
    busyRef.current = kind;
    setBusy(kind);
    try {
      await action(r);
    } catch (e) {
      // Ekran tanlash oynasini yopish ham NotAllowedError beradi — bu xato emas.
      if (!(silentDenied && e instanceof Error && e.name === "NotAllowedError")) onErrorRef.current(explain(e));
    } finally {
      busyRef.current = null;
      setBusy(null);
      refresh();
    }
  }, []);

  return {
    room,
    status,
    canPublish: Boolean(local?.permissions?.canPublish),
    micOn: Boolean(local?.isMicrophoneEnabled),
    cameraOn: Boolean(local?.isCameraEnabled),
    screenOn: Boolean(local?.isScreenShareEnabled) || sharingPhone,
    soundOn,
    rearCamera: cameraTrack(room)?.mediaStreamTrack.getSettings().facingMode === "environment",
    audioBlocked: Boolean(room && status === "connected" && !room.canPlaybackAudio),
    busy,
    byUser,
    screenSharer,
    toggleMic: () => run("mic", async (r) => {
      if (r.localParticipant.isMicrophoneEnabled) return r.localParticipant.setMicrophoneEnabled(false);
      const deviceId = savedDevice(MIC_KEY);
      try {
        await r.localParticipant.setMicrophoneEnabled(true, deviceId ? { deviceId } : undefined);
      } catch (error) {
        // Saqlangan mikrofon endi ulanmagan bo'lsa, standart mikrofon bilan qayta urinamiz.
        if (!deviceId || !(error instanceof Error) || error.name === "NotAllowedError") throw error;
        await r.localParticipant.setMicrophoneEnabled(true);
      }
    }),
    toggleCamera: () => run("camera", async (r) => {
      if (r.localParticipant.isCameraEnabled) return r.localParticipant.setCameraEnabled(false);
      const deviceId = await pickCamera();
      await r.localParticipant.setCameraEnabled(true, deviceId ? { deviceId } : undefined);
      // Ruxsatdan keyin nomlar ko'rinadi: virtual kameraga tushgan bo'lsa, haqiqiysiga o'tamiz.
      if (!deviceId) {
        const better = await pickCamera();
        if (better && better !== r.getActiveDevice("videoinput")) await r.switchActiveDevice("videoinput", better);
      }
    }),
    toggleScreen: () => run("screen", async (r) => {
      const phone = nativeTalk();
      if (phone) {
        if (r.remoteParticipants.has(screenIdentity(r.localParticipant.identity))) return phone.stopScreen();
        const ticket = await requestScreen();
        if (!ticket) throw new Error("Ekran ulashish uchun avval so'z berilishi kerak.");
        return phone.startScreen(ticket);
      }
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getDisplayMedia) {
        throw new Error("Telefon brauzerida ekran ulashib bo'lmaydi — Bir Ilm ilovasidan yoki kompyuterdan foydalaning.");
      }
      const lp = r.localParticipant;
      if (lp.isScreenShareEnabled) return lp.setScreenShareEnabled(false);
      const options = { audio: true, contentHint: "detail" as const, resolution: SCREEN_CAPTURE.resolution };
      try {
        await withTimeout(lp.setScreenShareEnabled(true, options, SCREEN_PUBLISH), 25_000);
      } catch (error) {
        const name = error instanceof Error ? error.name : "";
        if (name === "NotAllowedError" || name === "AbortError" || error instanceof TimeoutError) throw error;
        // Ba'zi brauzerlar ekran bilan birga ovoz so'ralsa rad etadi — faqat tasvir bilan qayta urinamiz.
        await withTimeout(lp.setScreenShareEnabled(true, { ...options, audio: false }, SCREEN_PUBLISH), 25_000);
      }
    }, true),
    toggleSound: () => {
      const next = !soundOn;
      soundRef.current = next;
      setSoundOn(next);
      for (const element of hostRef.current?.querySelectorAll("audio") ?? []) element.muted = !next;
    },
    flipCamera: () => run("camera", async (r) => {
      const track = cameraTrack(r);
      if (!track) return;
      const { facingMode, deviceId } = track.mediaStreamTrack.getSettings();
      if (facingMode) {
        await track.restartTrack({ facingMode: facingMode === "environment" ? "user" : "environment", resolution: VideoPresets.h540.resolution });
        return;
      }
      const cameras = await Room.getLocalDevices("videoinput", false);
      if (cameras.length < 2) throw new Error("Bu qurilmada boshqa kamera yo'q.");
      const next = cameras[(cameras.findIndex((c) => c.deviceId === deviceId) + 1) % cameras.length];
      await r.switchActiveDevice("videoinput", next.deviceId);
    }),
    startAudio: () => run("audio", (r) => r.startAudio()),
    devices,
    activeCameraId: room?.getActiveDevice("videoinput"),
    activeMicId: room?.getActiveDevice("audioinput"),
    loadDevices,
    selectCamera: (id: string) => run("camera", (r) => { rememberDevice(CAMERA_KEY, id); return r.switchActiveDevice("videoinput", id); }),
    selectMic: (id: string) => run("mic", (r) => { rememberDevice(MIC_KEY, id); return r.switchActiveDevice("audioinput", id); }),
  };
}
