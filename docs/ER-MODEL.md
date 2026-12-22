# Bir Ilm — ER model (ma'lumotlar bazasi)

Baza: Cloudflare D1 (SQLite). Sxema — `db/schema.ts` (Drizzle ORM), migratsiyalar — `drizzle/*.sql`.
Kitob bozori (ko'p do'konli) `drizzle/0054_marketplace.sql` migratsiyasi bilan qo'shilgan.

Belgilar: `PK` — birlamchi kalit, `FK` — tashqi kalit, `UK` — yagona (unique).
`FK*` — mantiqiy bog'lanish: SQLite'da `ALTER TABLE ADD COLUMN` standart qiymatli ustunga FK qo'ya olmaydi,
shuning uchun bog'liqlikni servis qatlami (`server/services/*`) kuzatadi.

## 1. Kitob bozori (marketplace)

Har bir **do'kon** (`shops`) — alohida sotuvchi: o'z kitoblari, buyurtmalari, chati, sozlamalari va xodimlari bor.
Bitta do'konli davrdagi barcha ma'lumot `main` do'koniga ko'chirilgan. Narxlar hamma do'konda Koreya wonida (₩, butun son).

```mermaid
erDiagram
    users ||--o{ shops : "egasi (owner_id)"
    shops ||--o{ shop_members : "xodimlar"
    users ||--o{ shop_members : "a'zo"
    shops ||--|| store_settings : "sozlamalar (id = shop_id)"
    shops ||--o{ store_quick_replies : "tezkor javoblar"
    shops ||--o{ shop_banners : "Market bannerlari"
    shops ||--o{ books : "sotadi (kind = store)"
    shops ||--o{ store_orders : "qabul qiladi"
    shops ||--o{ store_threads : "umumiy yozishmalar"
    shops ||--o{ store_messages : "xabarlar"

    users ||--o{ store_orders : "xaridor"
    store_orders ||--|{ store_order_items : "qatorlar"
    books ||--o{ store_order_items : "kitob (nusxa)"
    store_orders ||--o{ store_messages : "buyurtma chati"
    users ||--o{ store_threads : "xaridor"
    users ||--o{ store_messages : "yozishma egasi"

    users ||--o{ store_cart_items : "savat"
    books ||--o{ store_cart_items : ""
    users ||--o{ store_wishlist : "javon"
    books ||--o{ store_wishlist : ""
    users ||--o| store_profiles : "aloqa, bildirishnomalar"
    users ||--o{ store_addresses : "manzillar"

    books ||--o{ book_reviews : "sharhlar"
    users ||--o{ book_reviews : "muallif"
    book_reviews ||--o{ book_review_votes : "«Foydali» ovozlari"
    users ||--o{ book_review_votes : "ovoz beruvchi"
    books ||--o| book_ebooks : "e-kitob matni"
    books ||--o{ book_tracks : "audio qismlar"

    shops {
        text id PK "main, hilol, ..."
        text slug UK "URL manzili"
        text name
        text tagline
        text description
        text color "#RRGGBB"
        text logo_file
        text status "pending | active | suspended"
        text owner_id FK
        text created_at
        text updated_at
    }
    shop_members {
        text shop_id PK,FK
        text user_id PK,FK
        text role "owner | manager | operator"
        text added_by
        text created_at
    }
    store_settings {
        text id PK,FK "= shops.id"
        text bank_name
        text account_number
        text account_holder
        integer delivery_fee "₩"
        integer free_delivery_from "₩"
        text delivery_days
        boolean pickup_enabled
        text pickup_address
        text work_start
        text work_end
        boolean auto_reply
        text auto_reply_text
    }
    shop_banners {
        integer id PK
        text shop_id FK
        text title
        text text
        text layout "books | spotlight | image"
        text book_ids "JSON, ko'pi bilan 3 ta books.id"
        text image_file "null = do'kon rangi"
        boolean active
        text created_at
    }
    store_quick_replies {
        integer id PK
        text shop_id "FK* -> shops"
        text title
        text body
        integer sort
    }
    books {
        text id PK
        text kind "library | store"
        text shop_id FK "faqat kind = store"
        text title
        text author
        text category
        text tags "JSON"
        integer price "₩"
        integer sale_price "₩, 0 = chegirma yo'q"
        text sale_until
        integer stock "null = cheklanmagan"
        boolean featured
        boolean active
        text active_since
        text cover_file
    }
    store_orders {
        text id PK
        text shop_id "FK* -> shops"
        text user_id FK
        text name
        text phone
        text telegram
        text address
        text delivery "post | pickup"
        integer delivery_fee "₩"
        integer total "₩"
        text payment
        text status "new | confirmed | preparing | shipped | delivered | cancelled"
        text assignee_id
        boolean resolved
        integer admin_unread
        integer user_unread
    }
    store_order_items {
        integer id PK
        text order_id FK
        text book_id
        text title "buyurtma paytidagi nom"
        integer qty
        integer price "₩, buyurtma paytidagi narx"
    }
    store_threads {
        text shop_id PK,FK
        text user_id PK,FK
        text last_message_at
        text last_preview
        integer admin_unread
        integer user_unread
        text assignee_id
        boolean resolved
    }
    store_messages {
        integer id PK
        text shop_id "FK* -> shops"
        text user_id FK "xaridor"
        text order_id "null = umumiy savol"
        text sender "user | admin | system"
        text kind "text | image | receipt | ..."
        text body
        text book_id
        text image_file
        text receipt_status
    }
    store_cart_items {
        text user_id FK
        text book_id FK
        integer qty
    }
    store_wishlist {
        text user_id FK
        text book_id FK
        integer price_at_save "₩"
        boolean notify
    }
    store_profiles {
        text user_id PK,FK
        text name
        text phone
        text telegram
        boolean notify_orders
        boolean notify_replies
    }
    store_addresses {
        integer id PK
        text user_id FK
        text label
        text address
        boolean is_default
    }
    book_reviews {
        integer id PK
        text book_id FK
        text user_id FK
        integer rating "1..5"
        text body
        text updated_at
    }
    book_review_votes {
        integer review_id PK,FK
        text user_id PK,FK
        text created_at
    }
    book_ebooks {
        text book_id PK,FK
        text body
        integer chars
    }
    book_tracks {
        integer id PK
        text book_id FK
        integer position
        text file
    }
    users {
        text id PK
        text name
        text email
        text username
        text role "user | moderator | admin"
    }
```

### Biznes qoidalari

| Qoida | Qayerda |
| --- | --- |
| Do'kon ochish — kirgan foydalanuvchi, egasiga ko'pi bilan 3 ta; yangi do'kon `pending` | `server/services/shops.ts` → `createShop` |
| Do'konni tasdiqlash/to'xtatish — faqat Bir Ilm admini; `main` to'xtatilmaydi | `setShopStatus` |
| Vitrinada faqat `active` do'kon kitoblari (`books.active` va sotuv sanasi ham hisobga olinadi) | `server/services/store.ts` → `onSale` |
| Xodim huquqlari do'kon bo'yicha: `owner` > `manager` > `operator` | `server/services/store-staff.ts` → `requireStore` |
| Buyurtma bitta do'kon uchun: savatda bir nechta do'kon bo'lsa — har biri alohida rasmiylashtiriladi | `placeOrder` (`shopId`) |
| Yetkazish narxi va rekvizitlar — buyurtma qilingan do'kon sozlamasidan | `store_settings` |
| Umumiy yozishma har (do'kon, xaridor) juftligi uchun bitta | `store_threads` PK |
| Yangi hafta kitobi — tanlanishi bilan «Bir Ilm yo'li» haftasiga yoziladi; bildirishnoma hammaga bitta, o'qiganlar `notification_reads` da | `server/services/journey.ts`, `server/services/notifications.ts` |
| Market banneri — har do'konga ko'pi bilan 5 ta, faqat o'z kitoblari; vitrinada faol do'konlarniki navbatma-navbat | `server/services/shop-banners.ts` |
| Sharhga «Foydali» ovozi — bir kishi bir marta, o'z sharhiga emas | `voteReview` |

## 2. Bir Ilm (klub) — umumiy ko'rinish

```mermaid
erDiagram
    users ||--o{ auth_accounts : "Google / Telegram"
    users ||--o{ user_sessions : ""
    users ||--o| user_passwords : ""
    users ||--o| user_security_codes : ""
    users ||--o{ login_codes : ""
    users ||--o{ login_challenges : ""
    users ||--o{ password_resets : ""
    users ||--o| user_activity : "reyting, streak"
    users ||--o| user_notes : ""
    users ||--o{ reader_follows : "obunachi / obuna"

    users ||--o{ reading_posts : "postlar"
    reading_posts ||--o{ post_media : ""
    reading_posts ||--o{ post_reactions : ""
    reading_posts ||--o{ post_replies : ""
    reading_posts ||--o{ post_reports : ""
    reading_posts ||--o{ post_views : ""
    users ||--o{ notifications : "qabul qiluvchi"

    books ||--o{ comments : ""
    books ||--o{ reading_progress : ""
    books ||--o{ book_marks : "belgilar, iqtiboslar"
    books ||--o{ journey_books : "klub safari"
    users ||--o{ focus_sessions : ""

    books ||--o{ quizzes : ""
    quizzes ||--o{ quiz_questions : ""
    quizzes ||--o{ quiz_sessions : ""
    quiz_sessions ||--o{ quiz_results : ""
    users ||--o{ quiz_results : ""

    users ||--o{ live_sessions : "moderator"
    live_sessions ||--o{ live_participants : ""
    live_sessions ||--o{ live_messages : ""
    live_sessions ||--o{ live_recordings : ""
```

Mustaqil (bog'lanmagan) jadvallar: `site_settings`, `site_links`, `site_donation`, `team_members`, `wisdoms`,
`video_links`, `journey_holidays`.
