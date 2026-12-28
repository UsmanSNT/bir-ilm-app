"use client";

/**
 * Qo'ng'iroqcha oynasi: faqat o'qilmaganlar — postlaringizga reaksiya va izohlar, murojaat javoblari, e'lonlar.
 * Do'kon xabarlari bu yerda emas: ular faqat Book Store ichida (do'kon Bir Ilm'dan alohida).
 * Ochilgan bildirishnoma ro'yxatdan chiqadi va foydalanuvchi o'sha post yoki izohga olib boriladi.
 */
import { BookOpen, CheckCheck, ChevronRight, CornerDownRight, Flag, Heart, Megaphone, MessageCircle } from "lucide-react";
import type { AppNotification, NotificationType } from "@/shared/contract";
import { absoluteUrl } from "@/lib/api/config";
import { formatDate } from "./community/post-card";
import type { Announcement } from "./mobile-screens";

const ACTION_TEXT: Record<NotificationType, (emoji: string) => string> = {
  reaction: (emoji) => (emoji ? `postingizga ${emoji} reaksiya bildirdi` : "postingizga reaksiya bildirdi"),
  reply: () => "postingizga izoh qoldirdi",
  reply_to_reply: () => "izohingizga javob yozdi",
  week_book: () => "yangi hafta kitobini e’lon qildi",
  appeal: () => "murojaatingizga javob berdi",
};

const TYPE_ICON: Record<NotificationType, typeof Heart> = {
  reaction: Heart,
  reply: MessageCircle,
  reply_to_reply: CornerDownRight,
  week_book: BookOpen,
  appeal: Flag,
};

export type NotificationCenterProps = {
  notifications: AppNotification[];
  /** Faqat o'qilmagan e'lonlar. */
  announcements: Announcement[];
  onOpenNotification: (notification: AppNotification) => void;
  onOpenAnnouncement: (announcement: Announcement) => void;
  onReadAll: () => void;
};

export default function NotificationCenter({
  notifications, announcements,
  onOpenNotification, onOpenAnnouncement, onReadAll,
}: NotificationCenterProps) {
  const empty = !notifications.length && !announcements.length;

  return (
    <div className="notification-center">
      {(notifications.length > 0 || announcements.length > 0) && (
        <button type="button" className="notification-read-all" onClick={onReadAll}>
          <CheckCheck size={16} aria-hidden="true" /> Hammasini o‘qilgan deb belgilash
        </button>
      )}

      {empty && (
        <div className="notification-empty">
          <span className="notification-icon"><CheckCheck size={20} /></span>
          <strong>Yangi bildirishnoma yo‘q</strong>
          <small>Postlaringizga reaksiya yoki izoh qoldirilsa va yangi hafta kitobi chiqsa, shu yerda ko‘rinadi.</small>
        </div>
      )}

      {notifications.length > 0 && (
        <>
          <p className="notification-group">Faollik</p>
          {notifications.map((item) => {
            const Icon = TYPE_ICON[item.type];
            return (
              <button type="button" className="notification-item" key={item.id} onClick={() => onOpenNotification(item)}>
                <span className="notification-avatar" aria-hidden="true">
                  {item.actor.avatarUrl
                    ? <img src={absoluteUrl(item.actor.avatarUrl)} alt="" referrerPolicy="no-referrer" />
                    : item.actor.name.slice(0, 1).toUpperCase()}
                  <i className={`notification-badge is-${item.type}`}><Icon size={11} strokeWidth={2.6} /></i>
                </span>
                <span className="notification-copy">
                  <strong><b>{item.actor.name}</b> {ACTION_TEXT[item.type](item.emoji)}</strong>
                  {item.replyExcerpt && <small className="notification-quote">“{item.replyExcerpt}”</small>}
                  {item.postExcerpt && <small>{item.postExcerpt}</small>}
                  <time dateTime={item.createdAt}>{formatDate(item.createdAt)}</time>
                </span>
                <ChevronRight size={18} aria-hidden="true" />
              </button>
            );
          })}
        </>
      )}

      {announcements.length > 0 && (
        <>
          <p className="notification-group">E‘lonlar</p>
          {announcements.map((item) => (
            <button type="button" className="notification-item" key={item.id} onClick={() => onOpenAnnouncement(item)}>
              <span className="notification-icon notification-icon-gold"><Megaphone size={19} /></span>
              <span className="notification-copy">
                <strong>{item.title}</strong>
                <small>{item.body.slice(0, 90)}{item.body.length > 90 ? "…" : ""}</small>
                <time>{item.time}</time>
              </span>
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          ))}
        </>
      )}
    </div>
  );
}
