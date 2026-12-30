/**
 * `/api/v1` uchun integratsion testlar.
 *
 * Route funksiyalari TO'G'RIDAN-TO'G'RI chaqiriladi, shuning uchun test ishga
 * tushirilgan server, port yoki build talab qilmaydi va lokal D1 nusxasida
 * (`.sites-runtime/node-preview.sqlite`) barcha migratsiyalar bilan ishlaydi.
 *
 * Eng muhim tekshiruv: AYNAN bir token web cookie orqali ham, mobil
 * `Authorization: Bearer` orqali ham BIR XIL foydalanuvchini beradi. Bu —
 * "bitta backend, bitta baza, uchta platforma" va'dasining isboti.
 *
 * Ishga tushirish: `node tests/api-v1.mjs`
 */
import assert from "node:assert/strict";
import { statSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

const projectRoot = new URL("../", import.meta.url);
const d1Module = new URL("scripts/local-d1.mjs", projectRoot).href;

/** Bundler kengaytmasiz import qiladi; Node uchun uni o'zimiz topamiz. */
function isFile(url) {
  try {
    return statSync(fileURLToPath(url)).isFile();
  } catch {
    return false;
  }
}

function withExtension(url) {
  if (isFile(url)) return url;

  for (const candidate of [".ts", ".tsx", "/index.ts", "/index.tsx"]) {
    const attempt = `${url}${candidate}`;
    if (isFile(attempt)) return attempt;
  }

  return url;
}

// Loyihada `@/*` aliasi va Worker moduli ishlatiladi; Node uchun ularni
// preview serveri qiladigan tarzda xaritalaymiz.
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "cloudflare:workers") return { url: d1Module, shortCircuit: true };

    if (specifier.startsWith("@/")) {
      return next(withExtension(new URL(specifier.slice(2), projectRoot).href), context);
    }

    if (specifier.startsWith(".") && context.parentURL?.startsWith("file:")) {
      return next(withExtension(new URL(specifier, context.parentURL).href), context);
    }

    return next(specifier, context);
  },
});

const { sqlite } = await import(d1Module);

const load = (path) => import(new URL(path, projectRoot).href);

const session = await load("app/api/v1/auth/session/route.ts");
const feed = await load("app/api/v1/feed/route.ts");
const posts = await load("app/api/v1/posts/route.ts");
const post = await load("app/api/v1/posts/[id]/route.ts");
const replies = await load("app/api/v1/posts/[id]/replies/route.ts");
const profile = await load("app/api/v1/profile/route.ts");
const follows = await load("app/api/v1/follows/route.ts");
const focus = await load("app/api/v1/focus/route.ts");
const books = await load("app/api/v1/books/route.ts");
const progress = await load("app/api/v1/progress/route.ts");
const leaderboard = await load("app/api/v1/leaderboard/route.ts");
const health = await load("app/api/v1/health/route.ts");
const live = await load("app/api/v1/live/route.ts");
const adminUsers = await load("app/api/v1/admin/users/route.ts");
const adminUser = await load("app/api/v1/admin/users/[id]/route.ts");
const adminSummary = await load("app/api/v1/admin/user-summary/route.ts");

// Eski (v1 dan oldingi) route'lar — mobil qobiq ular bilan ham ishlashi kerak.
const legacySocial = await load("app/api/social/route.ts");
const legacyAppState = await load("app/api/app-state/route.ts");
const mediaStart = await load("app/api/v1/media/route.ts");
const mediaChunk = await load("app/api/v1/media/[id]/route.ts");
const mediaFile = await load("app/media/posts/[file]/route.ts");
const communityPosts = await load("app/api/v1/community/posts/route.ts");
const communityPost = await load("app/api/v1/community/posts/[id]/route.ts");
const reactions = await load("app/api/v1/community/reactions/route.ts");
const sharePage = await load("app/p/[id]/route.ts");
const aboutShare = await load("app/biz/route.ts");

const ORIGIN = "http://127.0.0.1:8787";
const createdUsers = [];
const createdBooks = [];

function request(path, { method = "GET", body, headers = {} } = {}) {
  return new Request(`${ORIGIN}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

/** Route'ni chaqiradi, konvertni ochadi va kutilgan kodni tekshiradi. */
async function call(handler, path, { params, expect = 200, ...options } = {}) {
  const response = await handler(
    request(path, options),
    params ? { params: Promise.resolve(params) } : undefined,
  );

  const payload = await response.json();
  assert.equal(
    response.status,
    expect,
    `${options.method ?? "GET"} ${path} → ${response.status}: ${JSON.stringify(payload)}`,
  );

  return { response, payload };
}

/** Bir xil so'rovni parallel yuboradigan funksiya (har chaqiruvda javob kodi qaytadi). */
async function signedBurstClient(handler, path, bookId) {
  const { cookie, userId } = await webClient();
  signIn(userId);
  return () =>
    handler(request(path, { method: "POST", body: { body: "parallel" }, headers: { Cookie: cookie, Origin: ORIGIN } }), {
      params: Promise.resolve({ id: bookId }),
    }).then((response) => response.status);
}

/** Rol beradi. Akkaunt hali yo'q bo'lsa yaratadi (haqiqiy adminlar ham mavjud akkaunt). */
function promote(userId, role) {
  sqlite
    .prepare("INSERT INTO users (id, role) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET role = excluded.role")
    .run(userId, role);
}

/** Google hisobini bog'laydi — Community'da yozish faqat ro'yxatdan o'tganlarga. */
function signIn(userId) {
  // Haqiqiy login ham akkaunt yozuvini shu paytda yaratadi (sessiya ochilishi yaratmaydi).
  sqlite.prepare("INSERT OR IGNORE INTO users (id) VALUES (?)").run(userId);
  sqlite
    .prepare("INSERT OR IGNORE INTO auth_accounts (provider, subject, user_id, display_name) VALUES ('google', ?, ?, 'Test')")
    .run(`test-${userId}`, userId);
}

/** Web mijoz: cookie bilan, xuddi brauzerdek. */
async function webClient() {
  const { response, payload } = await call(session.POST, "/api/v1/auth/session", {
    method: "POST",
    body: { platform: "web", wantToken: false },
    headers: { Origin: ORIGIN },
    expect: 201,
  });

  const setCookie = response.headers.get("set-cookie");
  assert.ok(setCookie, "Web sessiyasi cookie o'rnatishi kerak");
  assert.match(setCookie, /HttpOnly/, "Cookie HttpOnly bo'lishi kerak");
  assert.equal(payload.data.token, null, "Web tokenni javob tanasida olmasligi kerak");

  const cookie = setCookie.split(";")[0];
  createdUsers.push(payload.data.userId);

  return {
    userId: payload.data.userId,
    cookie,
    call: (handler, path, options = {}) =>
      call(handler, path, {
        ...options,
        headers: { Cookie: cookie, Origin: ORIGIN, ...options.headers },
      }),
  };
}

/** Native mijoz: token bilan, xuddi Android/iOS ilovasidek. */
async function nativeClient(platform) {
  const { response, payload } = await call(session.POST, "/api/v1/auth/session", {
    method: "POST",
    body: { platform, wantToken: true },
    headers: { Origin: "capacitor://localhost", "X-Client-Platform": platform },
    expect: 201,
  });

  assert.ok(payload.data.token, "Native mijoz tokenni javobda olishi kerak");
  assert.match(payload.data.token, /^[a-f0-9]{64}$/);
  assert.equal(
    response.headers.get("set-cookie"),
    null,
    "Native mijozga cookie yuborilmasligi kerak",
  );

  createdUsers.push(payload.data.userId);

  return {
    userId: payload.data.userId,
    token: payload.data.token,
    call: (handler, path, options = {}) =>
      call(handler, path, {
        ...options,
        headers: {
          Authorization: `Bearer ${payload.data.token}`,
          Origin: "capacitor://localhost",
          "X-Client-Platform": platform,
          ...options.headers,
        },
      }),
  };
}

try {
  // --- 1. Sog'liq ---------------------------------------------------------
  {
    const { payload } = await call(health.GET, "/api/v1/health");
    assert.equal(payload.ok, true);
    assert.equal(payload.data.version, "v1");
    assert.equal(payload.data.database, "connected");
    console.log("PASS: sog'liq tekshiruvi.");
  }

  // --- 2. Platformalar aro bir xil shaxs ----------------------------------
  {
    const android = await nativeClient("android");
    signIn(android.userId);

    // AYNAN o'sha tokenni cookie sifatida yuboramiz — web tashuvchisi.
    const { payload: viaCookie } = await call(session.GET, "/api/v1/auth/session", {
      headers: { Cookie: `bir_reader=${android.token}` },
    });

    assert.equal(
      viaCookie.data.userId,
      android.userId,
      "Bir token ikki tashuvchida ham bir xil foydalanuvchi berishi kerak",
    );

    await android.call(posts.POST, "/api/v1/posts", {
      method: "POST",
      body: { book: "Sinov kitobi", body: "Telefonda yozilgan fikr." },
      expect: 201,
    });

    const { payload: webFeed } = await call(feed.GET, "/api/v1/feed?scope=mine", {
      headers: { Cookie: `bir_reader=${android.token}` },
    });

    assert.equal(webFeed.data.items.length, 1);
    assert.equal(webFeed.data.items[0].body, "Telefonda yozilgan fikr.");
    console.log("PASS: bir token — web va mobil uchun bir xil foydalanuvchi va bir xil ma'lumot.");
  }

  // --- 3. Postlar, izohlar, egalik ----------------------------------------
  const alisher = await webClient();
  const zuhra = await webClient();
  {
    // Mehmon post yoza olmaydi.
    const { payload: denied } = await alisher.call(posts.POST, "/api/v1/posts", {
      method: "POST",
      body: { book: "O'tkan kunlar", body: "Mehmon fikri." },
      expect: 401,
    });
    assert.equal(denied.error.code, "unauthorized");
    signIn(alisher.userId);
    signIn(zuhra.userId);

    await alisher.call(profile.PATCH, "/api/v1/profile", {
      method: "PATCH",
      body: { name: "Alisher", bio: "Tarixiy romanlar." },
    });

    const { payload: me } = await alisher.call(profile.GET, "/api/v1/profile");
    assert.equal(me.data.name, "Alisher");
    assert.equal(me.data.bio, "Tarixiy romanlar.");
    assert.equal(me.data.isSelf, true);

    const { payload: created } = await alisher.call(posts.POST, "/api/v1/posts", {
      method: "POST",
      body: { book: "O'tkan kunlar", body: "Birinchi taassurot." },
      expect: 201,
    });

    const postId = created.data.id;
    assert.equal(created.data.userId, alisher.userId);

    await zuhra.call(replies.POST, `/api/v1/posts/${postId}/replies`, {
      method: "POST",
      body: { body: "Men ham o'qiganman." },
      params: { id: postId },
      expect: 201,
    });

    const { payload: list } = await zuhra.call(feed.GET, "/api/v1/feed");
    const target = list.data.items.find((item) => item.id === postId);
    assert.ok(target, "Post umumiy lentada ko'rinishi kerak");
    assert.equal(target.replies.length, 1);
    assert.equal(target.replies[0].body, "Men ham o'qiganman.");

    // Boshqa odamning postini o'chirib bo'lmaydi.
    await zuhra.call(post.DELETE, `/api/v1/posts/${postId}`, {
      method: "DELETE",
      params: { id: postId },
      expect: 403,
    });
    await alisher.call(post.DELETE, `/api/v1/posts/${postId}`, {
      method: "DELETE",
      params: { id: postId },
    });
    console.log("PASS: post, izoh va egalik nazorati.");
  }

  // --- 4. Obuna -----------------------------------------------------------
  {
    await zuhra.call(follows.POST, "/api/v1/follows", {
      method: "POST",
      body: { target: alisher.userId, follow: true },
    });

    const { payload: seen } = await zuhra.call(
      profile.GET,
      `/api/v1/profile?userId=${alisher.userId}`,
    );
    assert.equal(seen.data.isFollowing, true);
    assert.equal(seen.data.isSelf, false);
    assert.equal(seen.data.followers, 1);

    // O'ziga obuna bo'lish taqiqlangan.
    await zuhra.call(follows.POST, "/api/v1/follows", {
      method: "POST",
      body: { target: zuhra.userId, follow: true },
      expect: 403,
    });

    await zuhra.call(follows.POST, "/api/v1/follows", {
      method: "POST",
      body: { target: alisher.userId, follow: false },
    });
    const { payload: after } = await zuhra.call(
      profile.GET,
      `/api/v1/profile?userId=${alisher.userId}`,
    );
    assert.equal(after.data.followers, 0);
    console.log("PASS: obuna va profil ko'rinishi.");
  }

  // --- 5. Validatsiya -----------------------------------------------------
  {
    const { payload: invalid } = await alisher.call(posts.POST, "/api/v1/posts", {
      method: "POST",
      body: { book: "", body: "" },
      expect: 422,
    });
    assert.equal(invalid.ok, false);
    assert.equal(invalid.error.code, "validation_failed");
    assert.ok(invalid.error.fields.book, "Xato maydon nomi bilan qaytishi kerak");

    const { payload: longBio } = await alisher.call(profile.PATCH, "/api/v1/profile", {
      method: "PATCH",
      body: { bio: "x".repeat(301) },
      expect: 422,
    });
    assert.ok(longBio.error.fields.bio);
    console.log("PASS: validatsiya maydon nomlari bilan qaytadi.");
  }

  // --- 6. Fokus seansi takrorlanmaydi -------------------------------------
  {
    const focusSession = { sessionId: crypto.randomUUID(), minutes: 25 };
    await alisher.call(focus.POST, "/api/v1/focus", {
      method: "POST",
      body: focusSession,
      expect: 201,
    });
    await alisher.call(focus.POST, "/api/v1/focus", {
      method: "POST",
      body: focusSession,
      expect: 201,
    });

    const { payload: summary } = await alisher.call(focus.GET, "/api/v1/focus");
    assert.equal(summary.data.sessions, 1, "Bir xil sessionId ikki marta hisoblanmasligi kerak");
    assert.equal(summary.data.minutes, 25);

    // Ruxsat etilmagan davomiylik rad etiladi.
    await alisher.call(focus.POST, "/api/v1/focus", {
      method: "POST",
      body: { sessionId: crypto.randomUUID(), minutes: 7 },
      expect: 422,
    });
    console.log("PASS: fokus seansi idempotent va tekshiriladi.");
  }

  // --- 7. Katalog va reyting serverda hisoblanadi --------------------------
  {
    // Namuna katalog yo'q — kitobni admin qo'shadi.
    const librarian = await webClient();
    promote(librarian.userId, "admin");
    const { payload: created } = await librarian.call(books.POST, "/api/v1/books", { method: "POST", body: { title: "Test kitob", author: "Muallif" }, expect: 201 });
    const bookId = created.data.id;
    createdBooks.push(bookId);

    await alisher.call(progress.PUT, "/api/v1/progress", {
      method: "PUT",
      body: { bookId, page: 120, total: 320 },
    });

    const { payload: saved } = await alisher.call(progress.GET, "/api/v1/progress");
    assert.equal(saved.data.items.find((item) => item.bookId === bookId).page, 120);

    const { payload: board } = await alisher.call(leaderboard.GET, "/api/v1/leaderboard?limit=100");
    const entry = board.data.items.find((item) => item.id === alisher.userId);
    assert.ok(entry, "Faol foydalanuvchi reytingda bo'lishi kerak");
    assert.equal(entry.pages, 120, "Sahifalar bazadagi haqiqiy jarayondan olinadi");
    assert.ok(entry.score > 0);

    // Mijoz o'z ballini yozib yubora olmaydi — bunday maydon qabul qilinmaydi.
    await alisher.call(progress.PUT, "/api/v1/progress", {
      method: "PUT",
      body: { bookId, page: 120, total: 320, score: 999999, streak: 500 },
    });
    const { payload: recheck } = await alisher.call(
      leaderboard.GET,
      "/api/v1/leaderboard?limit=100",
    );
    const unchanged = recheck.data.items.find((item) => item.id === alisher.userId);
    assert.equal(unchanged.score, entry.score, "Mijoz ballni o'zgartira olmasligi kerak");
    assert.equal(unchanged.streak, entry.streak);

    // Sahifa jami sahifadan oshmasligi kerak.
    await alisher.call(progress.PUT, "/api/v1/progress", {
      method: "PUT",
      body: { bookId, page: 9999, total: 320 },
    });
    const { payload: capped } = await alisher.call(progress.GET, "/api/v1/progress");
    assert.equal(capped.data.items.find((item) => item.bookId === bookId).page, 320);
    console.log("PASS: reyting serverda hisoblanadi, mijoz uni buza olmaydi.");
  }

  // --- 8. Kursorli sahifalash ---------------------------------------------
  {
    for (let index = 0; index < 5; index += 1) {
      await zuhra.call(posts.POST, "/api/v1/posts", {
        method: "POST",
        body: { book: `Kitob ${index}`, body: `Fikr ${index}` },
        expect: 201,
      });
    }

    const { payload: first } = await zuhra.call(feed.GET, "/api/v1/feed?scope=mine&limit=2");
    assert.equal(first.data.items.length, 2);
    assert.ok(first.data.nextCursor, "Keyingi sahifa kursori bo'lishi kerak");

    const seen = new Set(first.data.items.map((item) => item.id));
    let cursor = first.data.nextCursor;
    let guard = 0;

    while (cursor && guard < 10) {
      const { payload: page } = await zuhra.call(
        feed.GET,
        `/api/v1/feed?scope=mine&limit=2&cursor=${encodeURIComponent(cursor)}`,
      );
      for (const item of page.data.items) {
        assert.ok(!seen.has(item.id), "Sahifalar orasida takror bo'lmasligi kerak");
        seen.add(item.id);
      }
      cursor = page.data.nextCursor;
      guard += 1;
    }

    assert.equal(seen.size, 5, "Varaqlashda hamma post bir marta ko'rinishi kerak");
    console.log("PASS: kursorli sahifalash takrorlamaydi va hech narsani tushirmaydi.");
  }

  // --- 9. CORS va CSRF -----------------------------------------------------
  {
    const preflight = await feed.OPTIONS(
      request("/api/v1/feed", {
        method: "OPTIONS",
        headers: { Origin: "capacitor://localhost" },
      }),
    );
    assert.equal(preflight.status, 204);
    assert.equal(
      preflight.headers.get("access-control-allow-origin"),
      "capacitor://localhost",
      "Native origin uchun CORS ruxsat berilishi kerak",
    );
    assert.match(preflight.headers.get("access-control-allow-headers"), /Authorization/);

    const { payload: evil } = await call(posts.POST, "/api/v1/posts", {
      method: "POST",
      body: { book: "x", body: "y" },
      headers: { Origin: "https://yovuz-sayt.example" },
      expect: 403,
    });
    assert.equal(evil.error.code, "forbidden");
    console.log("PASS: native originlarga CORS ochiq, begona originlarga yopiq.");
  }

  // --- 10. Mijoz yuborgan userId e'tiborga olinmaydi -----------------------
  {
    const { payload } = await alisher.call(posts.POST, "/api/v1/posts", {
      method: "POST",
      body: { book: "Soxta", body: "Boshqa nom ostida.", userId: zuhra.userId },
      expect: 201,
    });
    assert.equal(
      payload.data.userId,
      alisher.userId,
      "Muallif faqat sessiyadan olinishi kerak",
    );
    console.log("PASS: mijoz boshqa foydalanuvchi nomidan yoza olmaydi.");
  }

  // --- 11. Eski API ham native qobiqdan ishlaydi ---------------------------
  // Mobil ilova hozircha UI bilan birga eski `/api/social` ni chaqiradi.
  // Cookie cross-site yuborilmaydi, shuning uchun u Bearer tokenni ham
  // qabul qilishi va CORS ochishi SHART — aks holda ilovada ma'lumot
  // ko'rinmaydi.
  {
    const android = await nativeClient("android");

    const legacyResponse = await legacySocial.GET(
      request("/api/social", {
        headers: {
          Authorization: `Bearer ${android.token}`,
          Origin: "capacitor://localhost",
          "X-Client-Platform": "android",
        },
      }),
    );
    const legacy = await legacyResponse.json();

    assert.equal(legacyResponse.status, 200, JSON.stringify(legacy));
    assert.equal(
      legacy.userId,
      android.userId,
      "Eski API va /api/v1 bir xil foydalanuvchini ko'rsatishi kerak",
    );
    assert.equal(
      legacyResponse.headers.get("access-control-allow-origin"),
      "capacitor://localhost",
    );
    assert.equal(
      legacyResponse.headers.get("set-cookie"),
      null,
      "Native mijozga cookie yuborilmasligi kerak",
    );

    // Yozuv ham native origindan o'tishi kerak (ilgari 403 bo'lardi).
    signIn(android.userId);
    const writeResponse = await legacySocial.POST(
      request("/api/social", {
        method: "POST",
        body: { type: "post", book: "Native kitob", body: "Ilovadan yozilgan." },
        headers: {
          Authorization: `Bearer ${android.token}`,
          Origin: "capacitor://localhost",
          "X-Client-Platform": "android",
        },
      }),
    );
    assert.equal(writeResponse.status, 200, await writeResponse.text());

    // Begona sayt esa hamon rad etilishi kerak.
    const evilResponse = await legacySocial.POST(
      request("/api/social", {
        method: "POST",
        body: { type: "post", book: "x", body: "y" },
        headers: { Origin: "https://yovuz-sayt.example" },
      }),
    );
    assert.equal(evilResponse.status, 403, "Begona origin yozuv qila olmasligi kerak");

    // `/api/app-state` preflight'i ham native uchun ochiq bo'lsin.
    const appStatePreflight = legacyAppState.OPTIONS(
      request("/api/app-state", {
        method: "OPTIONS",
        headers: { Origin: "capacitor://localhost" },
      }),
    );
    assert.equal(appStatePreflight.status, 204);
    assert.equal(
      appStatePreflight.headers.get("access-control-allow-origin"),
      "capacitor://localhost",
    );

    console.log("PASS: eski API native qobiqdan ham ishlaydi (Bearer + CORS).");
  }

  // --- Rollar: admin va moderator suhbat ochadi, faqat admin rol beradi -------
  {
    const admin = await webClient();
    const member = await webClient();
    // Admin faqat mavjud (kirgan) foydalanuvchiga rol beradi; bo'sh mehmon bazada yo'q.
    signIn(member.userId);
    const newSession = {
      bookTitle: "Atom odatlar",
      title: "Rol testi",
      scheduledAt: new Date().toISOString(),
    };

    const { payload: me } = await member.call(session.GET, "/api/v1/auth/session");
    assert.equal(me.data.role, "user", "Yangi foydalanuvchi oddiy user bo'lishi kerak");

    await member.call(live.POST, "/api/v1/live", { method: "POST", body: newSession, expect: 403 });
    await member.call(adminUsers.GET, "/api/v1/admin/users", { expect: 403 });
    await member.call(adminUser.PATCH, `/api/v1/admin/users/${member.userId}`, {
      method: "PATCH",
      body: { role: "admin" },
      params: { id: member.userId },
      expect: 403,
    });

    promote(admin.userId, "admin");

    await admin.call(live.POST, "/api/v1/live", { method: "POST", body: newSession, expect: 201 });

    const { payload: promoted } = await admin.call(adminUser.PATCH, `/api/v1/admin/users/${member.userId}`, {
      method: "PATCH",
      body: { role: "moderator" },
      params: { id: member.userId },
    });
    assert.equal(promoted.data.role, "moderator");

    // Moderator ham suhbat ocha oladi (rol berish esa faqat admin ishi: yuqoridagi 403 shuni ko'rsatadi).
    await member.call(live.POST, "/api/v1/live", { method: "POST", body: newSession, expect: 201 });

    await admin.call(adminUser.PATCH, `/api/v1/admin/users/${admin.userId}`, {
      method: "PATCH",
      body: { role: "user" },
      params: { id: admin.userId },
      expect: 400,
    });

    const { payload: found } = await admin.call(adminUsers.GET, `/api/v1/admin/users?q=${member.userId.slice(0, 20)}`);
    assert.ok(found.data.some((u) => u.id === member.userId && u.role === "moderator"));

    // Ro'yxatdan o'tganlar va mehmonlar alohida; rol faqat ro'yxatdan o'tganga beriladi.
    const guest = await webClient();
    sqlite.prepare("INSERT OR IGNORE INTO users (id) VALUES (?)").run(guest.userId);
    const listOf = async (kind, q) => (await admin.call(adminUsers.GET, `/api/v1/admin/users?kind=${kind}&q=${q}`)).payload.data;
    assert.ok((await listOf("guests", guest.userId.slice(0, 20))).some((u) => u.id === guest.userId && !u.registered && u.accounts.length === 0));
    assert.ok(!(await listOf("registered", guest.userId.slice(0, 20))).some((u) => u.id === guest.userId), "Mehmon ro'yxatdan o'tganlar ro'yxatida chiqmasin");
    const registeredRow = (await listOf("registered", member.userId.slice(0, 20))).find((u) => u.id === member.userId);
    assert.ok(registeredRow?.registered && registeredRow.accounts[0].provider === "google", "Hisob provayderi ko'rinsin");
    assert.ok(!(await listOf("guests", member.userId.slice(0, 20))).some((u) => u.id === member.userId), "Ro'yxatdan o'tgan mehmonlar ro'yxatida chiqmasin");
    await admin.call(adminUser.PATCH, `/api/v1/admin/users/${guest.userId}`, { method: "PATCH", body: { role: "moderator" }, params: { id: guest.userId }, expect: 400 });
    assert.equal(sqlite.prepare("SELECT role FROM users WHERE id=?").get(guest.userId).role, "user", "Mehmonga rol berilmasin");
    // Hisob bo'yicha qidiruv: email/ism.
    sqlite.prepare("UPDATE auth_accounts SET email='rol.testi@example.com' WHERE user_id=?").run(member.userId);
    assert.ok((await listOf("registered", "rol.testi@example")).some((u) => u.id === member.userId), "Email bo'yicha topilsin");
    // Mehmon kirgach (hisob bog'langach) rol olishi mumkin.
    signIn(guest.userId);
    await admin.call(adminUser.PATCH, `/api/v1/admin/users/${guest.userId}`, { method: "PATCH", body: { role: "moderator" }, params: { id: guest.userId } });
    const { payload: sum } = await admin.call(adminSummary.GET, "/api/v1/admin/user-summary");
    assert.ok(sum.data.registered >= 3 && sum.data.moderators >= 2 && sum.data.admins >= 1 && Number.isInteger(sum.data.guests));
    await member.call(adminSummary.GET, "/api/v1/admin/user-summary", { expect: 403 });

    console.log("PASS: faqat admin suhbat yaratadi va rol beradi; admin o'zini tushira olmaydi.");
  }

  // --- Kitoblar: faqat admin/moderator, bo'laklab yuklash, Range bilan tinglash --
  {
    const { mkdtemp, rm: rmDir, readdir: listDir } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const pathMod = await import("node:path");
    process.env.BIR_ILM_MEDIA_DIR = await mkdtemp(pathMod.join(tmpdir(), "bir-ilm-media-"));
    const bookItem = await load("app/api/v1/books/[id]/route.ts");
    const bookMedia = await load("app/api/v1/books/[id]/media/route.ts");
    const mediaFile = await load("app/media/books/[id]/[file]/route.ts");

    const reader = await webClient();
    const editor = await webClient();
    promote(editor.userId, "moderator");
    await reader.call(books.POST, "/api/v1/books", { method: "POST", body: { title: "X", author: "Y" }, expect: 403 });
    const { payload: made } = await editor.call(books.POST, "/api/v1/books", {
      method: "POST",
      body: { title: "Alkimyogar", author: "Paulo Coelho", summary: "Orzular haqida" },
      expect: 201,
    });
    const id = made.data.id;
    createdBooks.push(id);
    // Sahifalar soni kiritilmasa 0, havola bo'sh; havola xavfsiz https manzilga keltiriladi.
    assert.equal(made.data.pages, 0, "Sahifalar soni kiritilmasa 0 bo'lsin");
    assert.equal(made.data.audioLink, "");
    const patchBook = (client, body, expect) => client.call(bookItem.PATCH, `/api/v1/books/${id}`, { method: "PATCH", params: { id }, body, expect });
    const linked = await patchBook(editor, { audioLink: "youtu.be/abc123", pages: 0 }, 200);
    assert.equal(linked.payload.data.audioLink, "https://youtu.be/abc123");
    assert.equal(linked.payload.data.audioUrl, null, "Havola yuklangan audio emas");
    await patchBook(editor, { audioLink: "javascript:alert(1)" }, 422);
    await patchBook(editor, { pages: -1 }, 422);
    assert.equal((await patchBook(editor, { pages: 214 }, 200)).payload.data.pages, 214);
    assert.equal((await patchBook(editor, { audioLink: "" }, 200)).payload.data.audioLink, "", "Havolani bo'shatish mumkin");

    const put = (client, bytes, offset, total, type, extra = {}) =>
      bookMedia.PUT(new Request(`${ORIGIN}/api/v1/books/${id}/media?kind=audio`, {
        method: "PUT",
        body: bytes,
        headers: { Cookie: client.cookie, Origin: ORIGIN, "X-Upload-Offset": String(offset), "X-Upload-Total": String(total), "X-Upload-Type": type, ...extra },
      }), { params: Promise.resolve({ id }) });
    const audio = new Uint8Array(15).map((_, i) => i + 1);

    assert.equal((await put(reader, audio.slice(0, 10), 0, 15, "audio/mpeg")).status, 403, "Oddiy foydalanuvchi yuklay olmaydi");
    assert.equal((await put(editor, audio, 0, 15, "video/mp4")).status, 415, "Audio bo'lmagan fayl rad etiladi");
    assert.equal((await put(editor, audio, 0, 2 * 1024 * 1024 * 1024, "audio/mpeg")).status, 413, "1 GB dan katta fayl rad etiladi");

    const first = await (await put(editor, audio.slice(0, 10), 0, 15, "audio/mpeg")).json();
    assert.deepEqual(first.data, { done: false, received: 10 });
    const wrong = await put(editor, audio.slice(10), 7, 15, "audio/mpeg");
    assert.equal(wrong.status, 409);
    assert.equal((await wrong.json()).error.received, 10, "Server qayerdan davom etishni aytadi");
    const status = await (await bookMedia.GET(new Request(`${ORIGIN}/api/v1/books/${id}/media?kind=audio`, { headers: { Cookie: editor.cookie } }), { params: Promise.resolve({ id }) })).json();
    assert.equal(status.data.received, 10);
    const done = await (await put(editor, audio.slice(10), 10, 15, "audio/mpeg", { "X-Audio-Seconds": "3725" })).json();
    assert.equal(done.data.done, true);
    assert.equal(done.data.book.audioSeconds, 3725);
    assert.equal(done.data.book.tracks.length, 1, "Har yuklash — yangi qism");
    const firstFile = done.data.book.tracks[0].url.split("/").pop().split("?")[0];
    assert.match(firstFile, /^track-[a-z0-9]+\.mp3$/);
    assert.equal(done.data.book.audioUrl, done.data.book.tracks[0].url);

    // Ikkinchi qism oxiriga qo'shiladi; tartib va nom o'zgartiriladi; qism o'chiriladi.
    const second = await (await put(editor, audio.slice(0, 5), 0, 5, "audio/mpeg", { "X-Audio-Seconds": "60", "X-Track-Title": encodeURIComponent("2-bob") })).json();
    assert.equal(second.data.book.tracks.length, 2);
    assert.equal(second.data.book.audioSeconds, 3785, "Uzunlik — qismlar yig'indisi");
    assert.equal(second.data.book.tracks[1].title, "2-bob");
    const tracksRoute = await load("app/api/v1/books/[id]/tracks/route.ts");
    const trackItem = await load("app/api/v1/books/[id]/tracks/[tid]/route.ts");
    const [a, b] = second.data.book.tracks;
    await reader.call(tracksRoute.PUT, `/api/v1/books/${id}/tracks`, { method: "PUT", body: { tracks: [] }, params: { id }, expect: 403 });
    const { payload: reordered } = await editor.call(tracksRoute.PUT, `/api/v1/books/${id}/tracks`, {
      method: "PUT",
      body: { tracks: [{ id: b.id, title: "Muqaddima" }, { id: a.id, title: "1-bob" }] },
      params: { id },
    });
    assert.deepEqual(reordered.data.tracks.map((t) => t.title), ["Muqaddima", "1-bob"]);
    const { payload: trimmed } = await editor.call(trackItem.DELETE, `/api/v1/books/${id}/tracks/${b.id}`, { method: "DELETE", params: { id, tid: b.id } });
    assert.deepEqual(trimmed.data.tracks.map((t) => t.id), [a.id]);

    // Tinglash: Range so'rovi faylning bir qismini beradi.
    const media = (range) => mediaFile.GET(new Request(`${ORIGIN}/media/books/${id}/${firstFile}`, { headers: range ? { Range: range } : {} }), { params: Promise.resolve({ id, file: firstFile }) });
    const partial = await media("bytes=5-9");
    assert.equal(partial.status, 206);
    assert.equal(partial.headers.get("content-range"), "bytes 5-9/15");
    assert.deepEqual([...new Uint8Array(await partial.arrayBuffer())], [6, 7, 8, 9, 10]);
    assert.equal((await media()).status, 200);
    assert.equal((await mediaFile.GET(new Request(`${ORIGIN}/media/books/${id}/..%2F..%2Fsecret`), { params: Promise.resolve({ id, file: "../../secret" }) })).status, 404, "Papkadan chiqib ketish bloklanadi");

    // Haftaning kitobi bitta; o'chirilganda fayllar ham ketadi.
    await editor.call(bookItem.PATCH, `/api/v1/books/${id}`, { method: "PATCH", body: { active: true }, params: { id } });
    const { payload: list } = await reader.call(books.GET, "/api/v1/books");
    assert.equal(list.data.activeBookId, id);
    assert.equal(list.data.items.filter((b) => b.active).length, 1);
    await reader.call(bookItem.DELETE, `/api/v1/books/${id}`, { method: "DELETE", params: { id }, expect: 403 });
    await editor.call(bookItem.DELETE, `/api/v1/books/${id}`, { method: "DELETE", params: { id } });
    assert.deepEqual(await listDir(pathMod.join(process.env.BIR_ILM_MEDIA_DIR, "books")), [], "Kitob papkasi o'chishi kerak");

    await rmDir(process.env.BIR_ILM_MEDIA_DIR, { recursive: true, force: true });
    console.log("PASS: kitobni admin/moderator qo'shadi, audio bo'laklab yuklanadi va davom ettiriladi, Range bilan tinglanadi.");
  }

  // --- Kitob izohlari: yozish, sahifalash, tahrir, o'chirish, tezlik va DB qoidalari ---
  {
    const bookComments = await load("app/api/v1/books/[id]/comments/route.ts");
    const bookComment = await load("app/api/v1/books/[id]/comments/[commentId]/route.ts");
    const curator = await webClient();
    promote(curator.userId, "admin");
    const { payload: madeBook } = await curator.call(books.POST, "/api/v1/books", {
      method: "POST",
      body: { title: "Izoh kitobi", author: "Muallif" },
      expect: 201,
    });
    const bookId = madeBook.data.id;
    createdBooks.push(bookId);
    const path = `/api/v1/books/${bookId}/comments`;
    const params = { id: bookId };
    const itemPath = (commentId) => `${path}/${commentId}`;
    const itemParams = (commentId) => ({ id: bookId, commentId: String(commentId) });

    // Mehmon yoza olmaydi, o'qiy oladi; javobda muallif identifikatori bo'lmaydi.
    const guest = await webClient();
    await guest.call(bookComments.POST, path, { method: "POST", body: { body: "mehmon izohi" }, params, expect: 401 });
    const { payload: empty } = await guest.call(bookComments.GET, path, { params });
    assert.deepEqual(empty.data, { items: [], total: 0, nextBefore: null });

    // Ism mijozdan olinmaydi: `name` e'tiborsiz qoldiriladi, profil ismi ishlatiladi.
    signIn(guest.userId);
    sqlite.prepare("UPDATE users SET name = 'Haqiqiy Ism' WHERE id = ?").run(guest.userId);
    await guest.call(bookComments.POST, "/api/v1/books/yoq-kitob/comments", { method: "POST", body: { body: "x" }, params: { id: "yoq-kitob" }, expect: 404 });
    const { payload: created } = await guest.call(bookComments.POST, path, {
      method: "POST",
      body: { body: "  Juda\u0007 foydali\r\n\r\n\r\n\r\nkitob  ", name: "Soxta Admin" },
      params,
      expect: 201,
    });
    assert.equal(created.data.bookId, bookId);
    assert.equal(created.data.name, "Haqiqiy Ism", "Ism profildan olinishi kerak");
    assert.equal(created.data.body, "Juda foydali\n\nkitob", "Boshqaruv belgilari olinib, bo'sh qatorlar ixchamlanishi kerak");
    assert.equal(created.data.role, "user");
    assert.equal(created.data.mine, true);
    assert.equal(created.data.canDelete, true);
    assert.equal(created.data.editedAt, null);
    assert.equal("userId" in created.data, false, "Muallif identifikatori ochiq berilmasligi kerak");

    // Mehmon ko'radi, lekin o'zgartira olmaydi; boshqa foydalanuvchi uchun mine/canDelete = false.
    const { payload: asGuest } = await guest.call(bookComments.GET, path, { params });
    assert.equal(asGuest.data.total, 1);
    const viewer = await webClient();
    const { payload: asViewer } = await viewer.call(bookComments.GET, path, { params });
    assert.equal(asViewer.data.items[0].mine, false);
    sqlite.prepare("UPDATE users SET role = 'moderator' WHERE id = ?").run(guest.userId);
    assert.equal((await viewer.call(bookComments.GET, path, { params })).payload.data.items[0].role, "moderator", "Kitob izohida ham hozirgi rol keladi");
    sqlite.prepare("UPDATE users SET role = 'user' WHERE id = ?").run(guest.userId);
    assert.equal(asViewer.data.items[0].canDelete, false);
    await viewer.call(bookComment.PATCH, itemPath(created.data.id), { method: "PATCH", body: { body: "o'zgartirish" }, params: itemParams(created.data.id), expect: 401 });

    // Tahrir: faqat muallif; editedAt qo'yiladi.
    const edited = await guest.call(bookComment.PATCH, itemPath(created.data.id), { method: "PATCH", body: { body: "Tahrirlangan izoh" }, params: itemParams(created.data.id) });
    assert.equal(edited.payload.data.body, "Tahrirlangan izoh");
    assert.notEqual(edited.payload.data.editedAt, null);
    signIn(viewer.userId);
    await viewer.call(bookComment.PATCH, itemPath(created.data.id), { method: "PATCH", body: { body: "begona" }, params: itemParams(created.data.id), expect: 403 });
    const moderator = await webClient();
    promote(moderator.userId, "moderator");
    await moderator.call(bookComment.PATCH, itemPath(created.data.id), { method: "PATCH", body: { body: "moderator" }, params: itemParams(created.data.id), expect: 403 });
    await guest.call(bookComment.PATCH, itemPath(created.data.id), { method: "PATCH", body: { body: "   " }, params: itemParams(created.data.id), expect: 422 });

    // Tezlik chegarasi: 19 ta qo'shimcha (jami 20), keyingisi 429; parallel so'rovlar ham chegarani buzmaydi.
    for (let i = 1; i < 20; i++) {
      await guest.call(bookComments.POST, path, { method: "POST", body: { body: `izoh ${i}` }, params, expect: 201 });
    }
    const { payload: limited } = await guest.call(bookComments.POST, path, { method: "POST", body: { body: "ortiqcha" }, params, expect: 429 });
    assert.equal(limited.error.code, "rate_limited");

    const burst = await signedBurstClient(bookComments.POST, path, bookId);
    const burstStatuses = await Promise.all(Array.from({ length: 25 }, () => burst()));
    assert.equal(burstStatuses.filter((code) => code === 201).length, 20, "Parallel so'rovlar 20 tadan ko'p izoh yozmasligi kerak");
    assert.equal(burstStatuses.filter((code) => code === 429).length, 5);

    // Sahifalash: kitobga ko'p izoh qo'shamiz (to'g'ridan-to'g'ri baza), so'ng barchasini kursor bilan yig'amiz.
    for (let i = 0; i < 45; i++) {
      sqlite.prepare("INSERT INTO comments (book_id, user_id, user_name, body) VALUES (?, ?, 'Bulk', ?)").run(bookId, moderator.userId, `bulk ${i}`);
    }
    const totalExpected = sqlite.prepare("SELECT COUNT(*) n FROM comments WHERE book_id = ?").get(bookId).n;
    const seen = [];
    let before = null;
    let pages = 0;
    do {
      const query = before === null ? "?limit=20" : `?limit=20&before=${before}`;
      const { payload: page } = await guest.call(bookComments.GET, `${path}${query}`, { params });
      assert.equal(page.data.total, totalExpected, "total — kitobdagi umumiy soni bo'lishi kerak");
      assert.ok(page.data.items.length <= 20);
      if (seen.length && page.data.items.length) {
        assert.ok(page.data.items.at(-1).id < seen[0], "Eskiroq sahifa yangilarini takrorlamasligi kerak");
      }
      seen.unshift(...page.data.items.map((item) => item.id));
      before = page.data.nextBefore;
      pages++;
    } while (before !== null);
    assert.equal(seen.length, totalExpected, "Kursor orqali barcha izohlar chiqishi kerak");
    assert.equal(new Set(seen).size, seen.length, "Sahifalar takrorlanmasligi kerak");
    assert.deepEqual(seen, [...seen].sort((a, b) => a - b), "Tartib eskidan yangiga bo'lishi kerak");
    assert.ok(pages >= 3);
    await guest.call(bookComments.GET, `${path}?before=0`, { params, expect: 422 });
    await guest.call(bookComments.GET, `${path}?limit=101`, { params, expect: 422 });
    await guest.call(bookComments.GET, "/api/v1/books/yoq-kitob/comments", { params: { id: "yoq-kitob" }, expect: 404 });

    // O'chirish: begona oddiy foydalanuvchi — yo'q; muallif — ha; moderator — boshqa birovnikini o'chiradi.
    await viewer.call(bookComment.DELETE, itemPath(created.data.id), { method: "DELETE", params: itemParams(created.data.id), expect: 403 });
    const { payload: removed } = await guest.call(bookComment.DELETE, itemPath(created.data.id), { method: "DELETE", params: itemParams(created.data.id) });
    assert.equal(removed.data.id, created.data.id);
    await guest.call(bookComment.DELETE, itemPath(created.data.id), { method: "DELETE", params: itemParams(created.data.id), expect: 404 });
    const someoneElses = sqlite.prepare("SELECT id FROM comments WHERE book_id = ? AND user_id = ? LIMIT 1").get(bookId, guest.userId);
    await moderator.call(bookComment.DELETE, itemPath(someoneElses.id), { method: "DELETE", params: itemParams(someoneElses.id) });
    assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM comments WHERE id = ?").get(someoneElses.id).n, 0);

    // Yomon yo'l: noto'g'ri izoh identifikatori va boshqa kitobning izohi.
    await guest.call(bookComment.DELETE, `${path}/abc`, { method: "DELETE", params: { id: bookId, commentId: "abc" }, expect: 404 });
    const otherBookId = "izoh-boshqa";
    sqlite.prepare("INSERT INTO books (id,title,author,summary,color,pages,active,audio_bytes,audio_seconds,updated_at,price,category,kind,audio_link) VALUES (?,'B','A','','#000000',0,0,0,0,CURRENT_TIMESTAMP,0,'','library','')").run(otherBookId);
    createdBooks.push(otherBookId);
    const foreign = sqlite.prepare("INSERT INTO comments (book_id, user_id, user_name, body) VALUES (?, ?, 'X', 'boshqa')").run(otherBookId, guest.userId);
    await moderator.call(bookComment.DELETE, itemPath(foreign.lastInsertRowid), { method: "DELETE", params: itemParams(foreign.lastInsertRowid), expect: 404 });

    // Baza qoidalari: bo'sh matn rad etiladi; kitob o'chsa izohlari ham (cascade) o'chadi.
    assert.throws(() => sqlite.prepare("INSERT INTO comments (book_id, user_id, user_name, body) VALUES (?, ?, 'X', '')").run(otherBookId, guest.userId), /CHECK constraint/);
    sqlite.prepare("DELETE FROM books WHERE id = ?").run(otherBookId);
    assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM comments WHERE book_id = ?").get(otherBookId).n, 0, "Kitob o'chsa izohlar ham o'chishi kerak");

    console.log("PASS: kitob izohlari — ism profildan, muallif yashirin, sahifalash, tahrir/o'chirish huquqlari, tezlik parallelda ham chegaralanadi.");
  }

  // --- Suhbat yozuvi: faqat admin yozadi, tugagan suhbat audio joylanguncha yashirin --
  {
    const { mkdtemp, rm: rmDir, readdir: listDir } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const pathMod = await import("node:path");
    process.env.BIR_ILM_MEDIA_DIR = await mkdtemp(pathMod.join(tmpdir(), "bir-ilm-live-"));
    const recordings = await load("app/api/v1/live/[id]/recordings/route.ts");
    const recordingItem = await load("app/api/v1/live/[id]/recordings/[rid]/route.ts");
    const archive = await load("app/api/v1/live/[id]/archive/route.ts");
    const liveItem = await load("app/api/v1/live/[id]/route.ts");
    const liveFile = await load("app/media/live/[id]/[file]/route.ts");
    const liveStart = await load("app/api/v1/live/[id]/start/route.ts");

    const admin = await webClient();
    const reader = await webClient();
    promote(admin.userId, "admin");
    const { payload: made } = await admin.call(live.POST, "/api/v1/live", {
      method: "POST",
      body: { bookTitle: "Yozuv testi", title: "Yozib olish", scheduledAt: new Date().toISOString() },
      expect: 201,
    });
    const id = made.data.id;
    const params = { id };

    // Suhbat boshlanmagan — yozib bo'lmaydi; oddiy foydalanuvchi umuman yoza olmaydi.
    await admin.call(recordings.POST, `/api/v1/live/${id}/recordings`, { method: "POST", body: { mime: "audio/webm;codecs=opus" }, params, expect: 400 });
    // Boshlash: faqat admin; takror bosish zarar qilmaydi.
    await reader.call(liveStart.POST, `/api/v1/live/${id}/start`, { method: "POST", params, expect: 403 });
    assert.equal(made.data.status, "planned");
    const { payload: started } = await admin.call(liveStart.POST, `/api/v1/live/${id}/start`, { method: "POST", params });
    assert.equal(started.data.status, "live");
    assert.ok(started.data.startedAt);
    const { payload: again } = await admin.call(liveStart.POST, `/api/v1/live/${id}/start`, { method: "POST", params });
    assert.equal(again.data.startedAt, started.data.startedAt, "Qayta boshlash vaqtni o'zgartirmaydi");
    await reader.call(recordings.POST, `/api/v1/live/${id}/recordings`, { method: "POST", body: { mime: "audio/webm" }, params, expect: 403 });
    const { payload: rec } = await admin.call(recordings.POST, `/api/v1/live/${id}/recordings`, { method: "POST", body: { mime: "audio/webm;codecs=opus" }, params, expect: 201 });
    const rid = rec.data.id;

    const chunk = (bytes, offset) =>
      recordingItem.PUT(new Request(`${ORIGIN}/api/v1/live/${id}/recordings/${rid}`, {
        method: "PUT",
        body: bytes,
        headers: { Cookie: admin.cookie, Origin: ORIGIN, "X-Upload-Offset": String(offset), "X-Recording-Seconds": "20" },
      }), { params: Promise.resolve({ id, rid }) });
    assert.equal((await (await chunk(new Uint8Array([1, 2, 3]), 0)).json()).data.received, 3);
    assert.equal((await (await chunk(new Uint8Array([1, 2, 3]), 0)).json()).data.received, 3, "Qayta yuborilgan bo'lak ikki marta yozilmaydi");
    assert.equal((await chunk(new Uint8Array([9]), 7)).status, 409, "Tartib buzilsa rad etiladi");
    assert.equal((await (await chunk(new Uint8Array([4, 5]), 3)).json()).data.received, 5);

    // Tugagan suhbat oddiy foydalanuvchiga ko'rinmaydi; admin xom yozuvni ko'radi.
    sqlite.prepare("UPDATE live_sessions SET status = 'ended', ended_at = ? WHERE id = ?").run(new Date().toISOString(), id);
    const { payload: hidden } = await reader.call(live.GET, "/api/v1/live");
    assert.ok(!hidden.data.some((s) => s.id === id), "Audiosiz tugagan suhbat yashirin");
    await reader.call(liveItem.GET, `/api/v1/live/${id}`, { params, expect: 404 });
    const { payload: staffList } = await admin.call(live.GET, "/api/v1/live");
    const staffView = staffList.data.find((s) => s.id === id);
    assert.equal(staffView.recordings.length, 1);
    assert.equal(staffView.recordings[0].bytes, 5);
    const recFile = staffView.recordings[0].url.split("/").pop();
    const getFile = (client, file) => liveFile.GET(new Request(`${ORIGIN}/media/live/${id}/${file}`, { headers: { Cookie: client.cookie } }), { params: Promise.resolve({ id, file }) });
    assert.equal((await getFile(reader, recFile)).status, 404, "Xom yozuv faqat adminlarga");
    assert.deepEqual([...new Uint8Array(await (await getFile(admin, recFile)).arrayBuffer())], [1, 2, 3, 4, 5]);

    // Ishlov berilgan audio joylangach hammaga ko'rinadi.
    const done = await (await archive.PUT(new Request(`${ORIGIN}/api/v1/live/${id}/archive`, {
      method: "PUT",
      body: new Uint8Array([7, 7, 7]),
      headers: { Cookie: admin.cookie, Origin: ORIGIN, "X-Upload-Offset": "0", "X-Upload-Total": "3", "X-Upload-Type": "audio/mpeg", "X-Audio-Seconds": "90" },
    }), { params: Promise.resolve(params) })).json();
    assert.equal(done.data.done, true);
    const { payload: visible } = await reader.call(live.GET, "/api/v1/live");
    const shown = visible.data.find((s) => s.id === id);
    assert.equal(shown.archive.seconds, 90);
    assert.deepEqual(shown.recordings, [], "Oddiy foydalanuvchi xom yozuvlarni ko'rmaydi");
    const archiveFile = shown.archive.url.split("/").pop().split("?")[0];
    assert.equal((await getFile(reader, archiveFile)).status, 200);

    // Suhbat e'lon bilan belgilansa, bosh sahifa yangiliklarida ham chiqadi.
    const { payload: announced } = await admin.call(live.POST, "/api/v1/live", {
      method: "POST",
      body: {
        bookTitle: "E'lon testi",
        title: "Birga tahlil qilamiz",
        scheduledAt: new Date(Date.now() + 86_400_000).toISOString(),
        announcement: { title: "Yangi suhbat: «E'lon testi»", body: "Ertaga soat 20:00 da." },
      },
      expect: 201,
    });
    const news = await (await legacySocial.GET(request("/api/social?scope=announcements", { headers: { Cookie: reader.cookie } }))).json();
    assert.ok(news.posts.some((p) => p.title === "Yangi suhbat: «E'lon testi»" && p.body.includes("20:00")), "E'lon yangiliklarda ko'rinadi");
    // Vaqtni faqat admin o'zgartiradi; xohlasa «vaqt o'zgardi» e'loni ham chiqadi.
    const moved = new Date(Date.now() + 3 * 86_400_000).toISOString();
    const annParams = { id: announced.data.id };
    await reader.call(liveItem.PATCH, `/api/v1/live/${announced.data.id}`, { method: "PATCH", body: { scheduledAt: moved }, params: annParams, expect: 403 });
    await admin.call(liveItem.PATCH, `/api/v1/live/${announced.data.id}`, { method: "PATCH", body: {}, params: annParams, expect: 422 });
    const { payload: rescheduled } = await admin.call(liveItem.PATCH, `/api/v1/live/${announced.data.id}`, {
      method: "PATCH",
      body: { scheduledAt: moved, title: "Yangi vaqtda", announcement: { title: "Suhbat vaqti o‘zgardi: «E'lon testi»", body: "Yangi vaqt." } },
      params: annParams,
    });
    assert.equal(rescheduled.data.scheduledAt, moved);
    assert.equal(rescheduled.data.title, "Yangi vaqtda");
    const news2 = await (await legacySocial.GET(request("/api/social?scope=announcements", { headers: { Cookie: reader.cookie } }))).json();
    assert.ok(news2.posts.some((p) => p.title === "Suhbat vaqti o‘zgardi: «E'lon testi»"), "Vaqt o'zgargani e'lon qilinadi");
    // Tugagan suhbatni o'zgartirib bo'lmaydi.
    await admin.call(liveItem.PATCH, `/api/v1/live/${id}`, { method: "PATCH", body: { title: "X" }, params, expect: 400 });
    await admin.call(liveItem.DELETE, `/api/v1/live/${announced.data.id}`, { method: "DELETE", params: { id: announced.data.id } });

    // O'chirish faqat admin; fayllar ham ketadi.
    await reader.call(liveItem.DELETE, `/api/v1/live/${id}`, { method: "DELETE", params, expect: 403 });
    await admin.call(liveItem.DELETE, `/api/v1/live/${id}`, { method: "DELETE", params });
    assert.deepEqual(await listDir(pathMod.join(process.env.BIR_ILM_MEDIA_DIR, "live")), [], "Suhbat papkasi o'chishi kerak");
    await rmDir(process.env.BIR_ILM_MEDIA_DIR, { recursive: true, force: true });
    console.log("PASS: yozuv faqat admin, bo'laklar takrorlanmaydi, tugagan suhbat audio joylanguncha yashirin, o'chirish fayllarni ham oladi.");
  }

  // --- Postlar: e'lon, shikoyat, moderator o'chirishi, ism saqlanishi ----------
  {
    const author = await webClient();
    const reporter = await webClient();
    const mod = await webClient();
    promote(mod.userId, "moderator");
    signIn(author.userId);
    const social = (client, method, body, query = "") =>
      legacySocial[method](request(`/api/social${query}`, {
        method,
        body,
        headers: { Cookie: client.cookie, Origin: ORIGIN },
      }));
    const json = async (res) => ({ status: res.status, body: await res.json() });

    // Oddiy foydalanuvchi e'lon joylay olmaydi, moderator joylaydi.
    assert.equal((await json(await social(author, "POST", { type: "post", kind: "announcement", book: "E'lon", body: "Soxta" }))).status, 403);
    assert.equal((await social(mod, "POST", { type: "post", kind: "announcement", book: "Yakshanba suhbati", body: "18:00 da" })).status, 200);
    const news = (await json(await social(author, "GET", undefined, "?scope=announcements"))).body;
    assert.ok(news.posts.some((p) => p.kind === "announcement" && p.title === "Yakshanba suhbati" && p.body === "18:00 da"));

    // Rol hammaga ko'rinadi (belgi uchun) va rol olinsa darhol yo'qoladi; so'rov tanasidagi rol inobatga olinmaydi.
    const newsId = news.posts.find((p) => p.title === "Yakshanba suhbati").id;
    assert.equal(news.posts.find((p) => p.id === newsId).role, "moderator");
    await social(author, "POST", { type: "reply", postId: newsId, body: "Boraman", role: "admin" });
    await social(mod, "POST", { type: "reply", postId: newsId, body: "Kutamiz" });
    const thread = (await json(await social(reporter, "GET", undefined, `?post=${newsId}`))).body.posts[0].replies;
    assert.deepEqual(thread.map((r) => r.role), ["user", "moderator"]);
    const profileRole = async () => (await json(await social(reporter, "GET", undefined, `?author=${mod.userId}`))).body.authorProfile.role;
    assert.equal(await profileRole(), "moderator");
    sqlite.prepare("UPDATE users SET role = 'user' WHERE id = ?").run(mod.userId);
    assert.equal(await profileRole(), "user", "Rol olinsa belgi ham yo'qolishi kerak");
    sqlite.prepare("UPDATE users SET role = 'moderator' WHERE id = ?").run(mod.userId);

    // Oddiy post → shikoyat → faqat moderator ko'radi → moderator o'chiradi.
    await social(author, "POST", { type: "post", book: "Test kitob", body: "Nomaqbul matn" });
    const mine = (await json(await social(author, "GET", undefined, "?scope=mine"))).body.posts[0];
    assert.equal((await social(reporter, "POST", { type: "report", postId: mine.id, reason: "spam" })).status, 200);
    assert.equal((await social(author, "GET", undefined, "?scope=reported")).status, 403);
    const reported = (await json(await social(mod, "GET", undefined, "?scope=reported"))).body;
    assert.equal(reported.reportedPosts >= 1, true);
    assert.equal(reported.posts.find((p) => p.id === mine.id)?.reports, 1);
    await social(reporter, "POST", { type: "delete", postId: mine.id });
    assert.ok((await json(await social(author, "GET", undefined, "?scope=mine"))).body.posts.some((p) => p.id === mine.id), "Begona odam postni o'chira olmasligi kerak");
    await social(mod, "POST", { type: "delete", postId: mine.id });
    assert.ok(!(await json(await social(author, "GET", undefined, "?scope=mine"))).body.posts.some((p) => p.id === mine.id), "Moderator postni o'chira olishi kerak");

    // Haqiqiy ism brauzerdagi standart "Kitobxon" bilan bosib ketilmaydi.
    sqlite.prepare("UPDATE users SET name = 'Haqiqiy Ism' WHERE id = ?").run(author.userId);
    await social(author, "POST", { type: "profile", name: "Kitobxon", bio: "salom" });
    assert.equal(sqlite.prepare("SELECT name FROM users WHERE id = ?").get(author.userId).name, "Haqiqiy Ism");

    sqlite.prepare("DELETE FROM reading_posts WHERE user_id IN (?, ?, ?)").run(author.userId, reporter.userId, mod.userId);
    console.log("PASS: e'lon faqat moderatorda, shikoyat moderatorga boradi, moderator o'chiradi, ism saqlanadi.");
  }

  // --- app-state: foydalanuvchi so'rovdagi userId'dan emas, tokendan aniqlanadi ---
  {
    const victim = await webClient();
    const attacker = await webClient();
    // Eski ilova hard-code qilingan kitobga yozadi: u katalogda bo'lishi kerak.
    sqlite.prepare("INSERT OR IGNORE INTO books (id,title,author,summary,color,pages,active,audio_bytes,audio_seconds,updated_at,price,category,kind,audio_link) VALUES ('atomic-habits','Atomic Habits','James Clear','','#0f4f45',0,0,0,0,CURRENT_TIMESTAMP,0,'','library','')").run();
    createdBooks.push("atomic-habits");
    const res = await legacyAppState.POST(request("/api/app-state", {
      method: "POST",
      body: { type: "comment", userId: victim.userId, name: "Buzg'unchi", text: "soxta izoh" },
      headers: { Cookie: attacker.cookie, Origin: ORIGIN },
    }));
    assert.equal(res.status, 201);
    const row = sqlite.prepare("SELECT user_id FROM comments WHERE body = 'soxta izoh'").get();
    assert.equal(row.user_id, attacker.userId, "Izoh hujumchining o'z akkauntiga yozilishi kerak");
    sqlite.prepare("DELETE FROM comments WHERE body = 'soxta izoh'").run();
    console.log("PASS: app-state boshqa foydalanuvchi nomidan yozishga yo'l qo'ymaydi.");
  }

  // --- app-state: klient ball yubora olmaydi; ball va sahifalar serverda qayta hisoblanadi ---
  {
    const player = await webClient();
    sqlite.prepare("INSERT OR IGNORE INTO books (id,title,author,summary,color,pages,active,audio_bytes,audio_seconds,updated_at,price,category,kind,audio_link) VALUES ('atomic-habits','Atomic Habits','James Clear','','#0f4f45',0,0,0,0,CURRENT_TIMESTAMP,0,'','library','')").run();
    const posted = await legacyAppState.POST(request("/api/app-state", {
      method: "POST",
      body: { type: "progress", page: 10, total: 320, activity: { score: 999999, pages: 999999, books: 500, comments: 9999, streak: 999 } },
      headers: { Cookie: player.cookie, Origin: ORIGIN },
    }));
    assert.equal(posted.status, 200);
    const row = sqlite.prepare("SELECT score, pages_read, books_finished, comments_count, streak FROM user_activity WHERE user_id = ?").get(player.userId);
    assert.equal(row.pages_read, 10, "Sahifalar reading_progress'dan hisoblanishi kerak");
    assert.equal(row.books_finished, 0);
    assert.equal(row.comments_count, 0);
    assert.equal(row.streak, 1);
    assert.equal(row.score, 10 + 25, "Ball: sahifa + streak·25; klient yuborgan 999999 e'tiborga olinmaydi");
    const got = await legacyAppState.GET(request("/api/app-state", { headers: { Cookie: player.cookie, Origin: ORIGIN } }));
    const state = await got.json();
    assert.equal(state.me.id, player.userId, "Javobda foydalanuvchining o'z qatori bo'lishi kerak");
    assert.equal(state.me.score, 35);
    console.log("PASS: app-state — klient ball yubora olmaydi, ball serverda qayta hisoblanadi.");
  }

  // --- Muhim fikr: faqat egasiga qaytadi, reytingga kirmaydi, 5000 belgida kesiladi ---
  {
    const owner = await webClient();
    const other = await webClient();
    const saveNote = (client, note) =>
      legacyAppState.POST(request("/api/app-state", {
        method: "POST",
        body: { type: "note", note },
        headers: { Cookie: client.cookie, Origin: ORIGIN },
      }));
    const readState = async (client) =>
      (await legacyAppState.GET(request("/api/app-state", { headers: { Cookie: client.cookie } }))).json();

    assert.equal((await saveNote(owner, "  Bugun\n  o'qidim  ")).status, 200);
    assert.equal((await readState(owner)).note, "Bugun\n  o'qidim", "Eslatma satr uzilishlari bilan saqlanishi kerak");
    assert.equal((await readState(other)).note, "", "Eslatma boshqa foydalanuvchiga ko'rinmasligi kerak");
    assert.equal(sqlite.prepare("SELECT 1 FROM user_activity WHERE user_id = ?").get(owner.userId), undefined, "Faqat eslatma reytingga qo'shilmasligi kerak");

    await saveNote(owner, "x".repeat(6000));
    assert.equal((await readState(owner)).note.length, 5000, "Eslatma 5000 belgida kesilishi kerak");

    await saveNote(owner, "");
    assert.equal((await readState(owner)).note, "", "Bo'sh eslatma eskisini o'chirishi kerak");
    sqlite.prepare("DELETE FROM user_notes WHERE user_id IN (?, ?)").run(owner.userId, other.userId);
    console.log("PASS: muhim fikr faqat egasiga qaytadi, reytingga kirmaydi, uzunligi chegaralanadi.");
  }

  // --- Login: Telegram imzosi, mehmonni bog'lash, ikkinchi qurilma, chiqish -----
  {
    process.env.TELEGRAM_BOT_TOKEN = "123456:TEST-TOKEN";
    process.env.TELEGRAM_BOT_USERNAME = "birilm_test_bot";
    process.env.PUBLIC_URL = ORIGIN;
    const { createHash, createHmac } = await import("node:crypto");
    const tgCallback = await load("app/api/auth/telegram/callback/route.ts");
    const logout = await load("app/api/auth/logout/route.ts");

    const signed = (fields) => {
      const check = Object.keys(fields).sort().map((k) => `${k}=${fields[k]}`).join("\n");
      const secret = createHash("sha256").update(process.env.TELEGRAM_BOT_TOKEN).digest();
      return new URLSearchParams({ ...fields, hash: createHmac("sha256", secret).update(check).digest("hex") });
    };
    const tgUser = { id: "777000111", first_name: "Test", last_name: "Kitobxon", auth_date: String(Math.floor(Date.now() / 1000)) };
    const loginAs = async (cookie, params) => {
      const res = await tgCallback.GET(request(`/api/auth/telegram/callback?${params}`, { headers: cookie ? { Cookie: cookie } : {} }));
      assert.equal(res.status, 302);
      const location = new URL(res.headers.get("location"));
      const session = res.headers.getSetCookie().find((c) => c.startsWith("bir_reader=") && !c.startsWith("bir_reader=;"));
      return { result: location.searchParams.get("login"), cookie: session?.split(";")[0] };
    };
    const viewerFor = async (cookie) =>
      (await (await session.GET(request("/api/v1/auth/session", { headers: { Cookie: cookie } }))).json()).data;

    // Mehmon post yozgan, keyin Telegram bilan kiradi — post va akkaunt saqlanib qoladi.
    const guest = await webClient();
    const registering = (params) => { params.set("intent", "register"); return params; };

    // «Kirish» notanish Telegram hisobiga akkaunt ochmaydi.
    const stranger = await loginAs(guest.cookie, signed(tgUser));
    assert.equal(stranger.result, "unregistered");
    assert.equal(stranger.cookie, undefined, "Sessiya ochilmasin");
    assert.equal(sqlite.prepare("SELECT count(*) AS n FROM auth_accounts WHERE subject = ?").get(tgUser.id).n, 0, "Hisob yozilmasin");

    const first = await loginAs(guest.cookie, registering(signed(tgUser)));
    assert.equal(first.result, "ok");
    const me = await viewerFor(first.cookie);
    assert.equal(me.userId, guest.userId, "Birinchi kirishda mehmon akkaunt saqlanishi kerak");
    assert.deepEqual(me.accounts, [{ provider: "telegram", label: "Test Kitobxon" }]);
    assert.equal(me.name, "Test Kitobxon");

    // Ikkinchi qurilma (cookie'siz) o'sha Telegram bilan kirsa — o'sha akkaunt va o'sha rol.
    promote(guest.userId, "moderator");
    const second = await loginAs(null, signed({ ...tgUser, auth_date: String(Math.floor(Date.now() / 1000)) }));
    const other = await viewerFor(second.cookie);
    assert.equal(other.userId, guest.userId);
    assert.equal(other.role, "moderator");

    // Soxta imzo va eskirgan ma'lumot rad etiladi.
    const forged = signed(tgUser);
    forged.set("id", "999");
    assert.equal((await loginAs(null, forged)).result, "error");
    assert.equal((await loginAs(null, signed({ ...tgUser, auth_date: "1000" }))).result, "error");

    // Chiqish: sessiya o'chadi, eski token endi o'sha akkauntni ochmaydi.
    const out = await logout.POST(request("/api/auth/logout", { method: "POST", headers: { Cookie: second.cookie, Origin: ORIGIN } }));
    assert.equal(out.status, 200);
    const afterLogout = await viewerFor(second.cookie);
    assert.notEqual(afterLogout.userId, guest.userId);
    createdUsers.push(afterLogout.userId);
    console.log("PASS: Telegram login mehmonni saqlaydi, boshqa qurilmada rol bilan kiradi, soxta imzo rad etiladi.");
  }

  // --- Boshqa qurilmani kod bilan ulash ---------------------------------------
  {
    const linkCode = await load("app/api/v1/auth/link-code/route.ts");
    const redeem = await load("app/api/v1/auth/link-code/redeem/route.ts");
    const viewerOf = async (cookie) =>
      (await (await session.GET(request("/api/v1/auth/session", { headers: { Cookie: cookie } }))).json()).data;
    const tryCode = (code, headers) =>
      redeem.POST(request("/api/v1/auth/link-code/redeem", { method: "POST", body: { code }, headers: { Origin: ORIGIN, ...headers } }));

    // Mehmon kod ololmaydi — aks holda login talabini chetlab o'tardi.
    const guest = await webClient();
    await guest.call(linkCode.POST, "/api/v1/auth/link-code", { method: "POST", expect: 403 });
    assert.equal((await viewerOf(guest.cookie)).signedIn, false);

    // Admin (Google/Telegram'siz ham) kod oladi; ikkinchi qurilma o'sha akkauntga admin bo'lib kiradi.
    const admin = await webClient();
    promote(admin.userId, "admin");
    const { payload } = await admin.call(linkCode.POST, "/api/v1/auth/link-code", { method: "POST", expect: 201 });
    assert.match(payload.data.code, /^\d{6}$/);

    const device = await webClient();
    const ok = await tryCode(payload.data.code, { Cookie: device.cookie, "X-Forwarded-For": "203.0.113.7" });
    assert.equal(ok.status, 200);
    const cookies = ok.headers.getSetCookie();
    assert.equal(cookies.length, 1, "Faqat yangi sessiya cookie'si");
    const linked = await viewerOf(cookies[0].split(";")[0]);
    assert.equal(linked.userId, admin.userId);
    assert.equal(linked.role, "admin");
    assert.equal(linked.signedIn, true);

    // Kod bir marta ishlaydi; begona Origin rad etiladi; ko'p xato urinish bloklanadi.
    assert.equal((await tryCode(payload.data.code, { "X-Forwarded-For": "203.0.113.8" })).status, 400);
    assert.equal((await tryCode("123456", { Origin: "https://evil.example" })).status, 403);
    let last;
    for (let i = 0; i < 9; i++) last = await tryCode(String(100000 + i), { "X-Forwarded-For": "203.0.113.9" });
    assert.equal(last.status, 429);
    console.log("PASS: Kod bilan ulash: admin rolini boshqa qurilmaga beradi, bir martalik, mehmonga berilmaydi, taxmin cheklanadi.");
  }

  // --- Ilovada Telegram bilan kirish (brauzer → uz.birilm.app://auth → token) ----
  {
    const { createHash, createHmac, randomBytes } = await import("node:crypto");
    const appLogin = await load("app/api/v1/auth/app-login/route.ts");
    const appRedeem = await load("app/api/v1/auth/app-login/redeem/route.ts");
    const tgStart = await load("app/api/auth/telegram/route.ts");
    const tgCallback = await load("app/api/auth/telegram/callback/route.ts");
    const sha = (text) => createHash("sha256").update(text).digest("hex");
    const signed = (fields) => {
      const check = Object.keys(fields).sort().map((k) => `${k}=${fields[k]}`).join("\n");
      const secret = createHash("sha256").update(process.env.TELEGRAM_BOT_TOKEN).digest();
      return new URLSearchParams({ ...fields, hash: createHmac("sha256", secret).update(check).digest("hex") });
    };
    const tgUser = { id: "777000222", first_name: "Ilova", auth_date: String(Math.floor(Date.now() / 1000)) };

    // Ilova mehmoni kirishni boshlaydi: serverga faqat verifier xeshi ketadi.
    const app = await nativeClient("android");
    const verifier = randomBytes(32).toString("hex");
    const { payload: started } = await app.call(appLogin.POST, "/api/v1/auth/app-login", {
      method: "POST", body: { provider: "telegram", intent: "register", challenge: sha(verifier) }, expect: 201,
    });
    const startUrl = new URL(started.data.url);
    assert.equal(startUrl.pathname, "/api/auth/telegram");

    // Telefon brauzeri: widget sahifasi oqimni cookie'ga yozadi.
    const page = await tgStart.GET(request(startUrl.pathname + startUrl.search));
    assert.equal(page.status, 200);
    assert.match(await page.text(), /telegram-widget\.js/);
    const flowCookie = page.headers.getSetCookie().find((c) => c.startsWith("bir_app_flow="))?.split(";")[0];
    assert.ok(flowCookie, "Oqim cookie'si o'rnatilishi kerak");

    // «Kirish» bilan kelgan notanish hisob ilovaga kod emas, sabab bilan qaytadi.
    {
      const { payload } = await app.call(appLogin.POST, "/api/v1/auth/app-login", {
        method: "POST", body: { provider: "telegram", intent: "login", challenge: sha(verifier) }, expect: 201,
      });
      const url = new URL(payload.data.url);
      const start = await tgStart.GET(request(url.pathname + url.search));
      assert.match(await start.text(), /callback\?intent=login"/);
      const cookie = start.headers.getSetCookie().find((c) => c.startsWith("bir_app_flow="))?.split(";")[0];
      const text = await (await tgCallback.GET(request(`/api/auth/telegram/callback?${signed(tgUser)}&intent=login`, { headers: { Cookie: cookie } }))).text();
      assert.match(text, /reason=unregistered/);
      assert.doesNotMatch(text, /code=[a-f0-9]{64}/);
    }

    // Telegram tasdiqlaydi → sahifa ilovaga kod bilan qaytaradi, brauzerga sessiya yozilmaydi.
    const back = await tgCallback.GET(request(`/api/auth/telegram/callback?${signed(tgUser)}&intent=register`, { headers: { Cookie: flowCookie } }));
    const html = await back.text();
    const code = /uz\.birilm\.app:\/\/auth\?code=([a-f0-9]{64})/.exec(html)?.[1];
    assert.ok(code, "Ilovaga qaytish havolasi bo'lishi kerak");
    assert.ok(!back.headers.getSetCookie().some((c) => c.startsWith("bir_reader=")), "Brauzerga sessiya yozilmasin");

    // Boshqa ilova (verifiersiz yoki boshqa token bilan) kodni ishlata olmaydi.
    const thief = await nativeClient("android");
    await thief.call(appRedeem.POST, "/api/v1/auth/app-login/redeem", {
      method: "POST", body: { code, verifier }, headers: { "X-Forwarded-For": "198.51.100.1" }, expect: 400,
    });

    // Kod bir martalik bo'lgani uchun o'g'ri urinishidan keyin u yaroqsiz — yangi oqim bilan to'g'ri yo'l.
    const verifier2 = randomBytes(32).toString("hex");
    const { payload: again } = await app.call(appLogin.POST, "/api/v1/auth/app-login", {
      method: "POST", body: { provider: "telegram", challenge: sha(verifier2) }, expect: 201,
    });
    const again2 = new URL(again.data.url);
    const page2 = await tgStart.GET(request(again2.pathname + again2.search));
    const flow2 = page2.headers.getSetCookie().find((c) => c.startsWith("bir_app_flow="))?.split(";")[0];
    const back2 = await tgCallback.GET(request(`/api/auth/telegram/callback?${signed(tgUser)}&intent=register`, { headers: { Cookie: flow2 } }));
    const code2 = /code=([a-f0-9]{64})/.exec(await back2.text())?.[1];
    await app.call(appRedeem.POST, "/api/v1/auth/app-login/redeem", {
      method: "POST", body: { code: code2, verifier: randomBytes(32).toString("hex") }, headers: { "X-Forwarded-For": "198.51.100.2" }, expect: 400,
    });

    const verifier3 = randomBytes(32).toString("hex");
    const { payload: third } = await app.call(appLogin.POST, "/api/v1/auth/app-login", {
      method: "POST", body: { provider: "telegram", challenge: sha(verifier3) }, expect: 201,
    });
    const u3 = new URL(third.data.url);
    const flow3 = (await tgStart.GET(request(u3.pathname + u3.search))).headers.getSetCookie().find((c) => c.startsWith("bir_app_flow="))?.split(";")[0];
    const code3 = /code=([a-f0-9]{64})/.exec(await (await tgCallback.GET(request(`/api/auth/telegram/callback?${signed(tgUser)}&intent=register`, { headers: { Cookie: flow3 } }))).text())?.[1];
    const { payload: redeemed } = await app.call(appRedeem.POST, "/api/v1/auth/app-login/redeem", {
      method: "POST", body: { code: code3, verifier: verifier3 }, headers: { "X-Forwarded-For": "198.51.100.3" },
    });
    assert.equal(redeemed.data.userId, app.userId, "Ilovadagi mehmon akkaunti saqlanishi kerak");
    assert.match(redeemed.data.token, /^[a-f0-9]{64}$/);

    const viewer = (await (await session.GET(request("/api/v1/auth/session", {
      headers: { Authorization: `Bearer ${redeemed.data.token}`, "X-Client-Platform": "android" },
    }))).json()).data;
    assert.equal(viewer.userId, app.userId);
    assert.deepEqual(viewer.accounts, [{ provider: "telegram", label: "Ilova" }]);
    assert.equal(viewer.signedIn, true);

    // Eskirgan/soxta oqim bilan ochilgan sahifa xato ko'rsatadi.
    const stale = await tgStart.GET(request(`/api/auth/telegram?flow=${"0".repeat(64)}`));
    assert.match(await stale.text(), /eskirgan/);
    console.log("PASS: Ilovada Telegram bilan kirish: PKCE bilan himoyalangan, mehmon akkaunti saqlanadi, kodni boshqa ilova ishlata olmaydi.");
  }

  // --- Community: faqat ro'yxatdan o'tganlar, rasm/video, maqola, reaksiya, ulashish ---
  {
    const guest = await webClient();
    const writer = await webClient();
    const other = await webClient();
    signIn(writer.userId);
    signIn(other.userId);

    const raw = (handler, path, { method = "GET", body, headers = {}, params } = {}) =>
      handler(new Request(`${ORIGIN}${path}`, { method, body, headers: { Origin: ORIGIN, ...headers } }), params ? { params: Promise.resolve(params) } : undefined);
    const upload = async (client, bytes, type, expectChunk = 200) => {
      const { payload } = await client.call(mediaStart.POST, "/api/v1/media", { method: "POST", body: { type, bytes: bytes.length, width: 1, height: 1 }, expect: 201 });
      const res = await raw(mediaChunk.PUT, `/api/v1/media/${payload.data.id}`, {
        method: "PUT", body: bytes, headers: { Cookie: client.cookie, "X-Upload-Offset": "0" }, params: { id: payload.data.id },
      });
      const body = await res.json();
      assert.equal(res.status, expectChunk, JSON.stringify(body));
      return { id: payload.data.id, body };
    };
    const PNG = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64"));
    const social = (client, method, body, query = "") =>
      legacySocial[method](request(`/api/social${query}`, { method, body, headers: { Cookie: client.cookie, Origin: ORIGIN } }));

    // Mehmon faqat o'qiydi.
    await guest.call(communityPosts.POST, "/api/v1/community/posts", { method: "POST", body: { content: [{ type: "p", c: [{ t: "salom" }] }] }, expect: 401 });
    await guest.call(mediaStart.POST, "/api/v1/media", { method: "POST", body: { type: "image/png", bytes: 10 }, expect: 401 });
    assert.equal((await social(guest, "POST", { type: "post", book: "x", body: "y" })).status, 401);
    const guestView = await (await social(guest, "GET")).json();
    assert.equal(guestView.signedIn, false);

    // Yuklash: sehrli baytlar tekshiriladi, fayl Range bilan beriladi.
    await upload(writer, Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8]), "image/png", 415);
    const image = await upload(writer, PNG, "image/png");
    assert.equal(image.body.data.done, true);
    const file = image.body.data.media.url.split("/").pop();
    const served = await mediaFile.GET(request(`/media/posts/${file}`), { params: Promise.resolve({ file }) });
    assert.equal(served.status, 200);
    assert.equal(served.headers.get("content-type"), "image/png");
    assert.equal(served.headers.get("x-content-type-options"), "nosniff");
    assert.equal((await served.arrayBuffer()).byteLength, PNG.length);
    const inline = await upload(writer, PNG, "image/png");

    // Maqola: sarlavha majburiy, xavfli havola rad etiladi.
    const content = [
      { type: "h", level: 2, c: [{ t: "Kirish" }] },
      { type: "p", c: [{ t: "Qalin ", m: ["b"] }, { t: "va " }, { t: "yashirin", m: ["spoiler"] }, { t: " havola", href: "https://birilm.uz" }] },
      { type: "media", id: inline.id, caption: "Rasm izohi" },
      { type: "list", ordered: false, items: [[{ t: "bir" }], [{ t: "ikki" }]] },
      { type: "p", c: [{ t: "   " }] },
    ];
    await writer.call(communityPosts.POST, "/api/v1/community/posts", { method: "POST", body: { format: "article", content, attachments: [image.id] }, expect: 422 });
    const { payload: evil } = await writer.call(communityPosts.POST, "/api/v1/community/posts", {
      method: "POST", body: { format: "article", title: "T", content: [{ type: "p", c: [{ t: "x", href: "javascript:alert(1)" }] }] }, expect: 422,
    });
    assert.equal(evil.error.code, "validation_failed");
    await writer.call(communityPosts.POST, "/api/v1/community/posts", { method: "POST", body: { content: [{ type: "p", c: [{ t: "<script>", m: ["x"] }] }] }, expect: 422 });
    // Boshqa odamning faylini o'z postiga qo'sha olmaydi.
    await other.call(communityPosts.POST, "/api/v1/community/posts", { method: "POST", body: { content: [{ type: "p", c: [{ t: "o'g'irlik" }] }], attachments: [image.id] }, expect: 400 });

    const { payload: created } = await writer.call(communityPosts.POST, "/api/v1/community/posts", {
      method: "POST", body: { format: "article", title: "Kitob & <maqola>", book: "O'tkan kunlar", content, attachments: [image.id] }, expect: 201,
    });
    const postId = created.data.id;

    // Lentada maqolaning faqat boshi, `?post=` bilan to'liq matn.
    const listed = (await (await social(guest, "GET", undefined, `?author=${writer.userId}`)).json()).posts.find((p) => p.id === postId);
    assert.equal(listed.format, "article");
    assert.equal(listed.truncated, true);
    assert.equal(listed.content, null);
    assert.deepEqual(listed.attachments, [image.id]);
    assert.equal(listed.media.length, 2);
    const full = (await (await social(guest, "GET", undefined, `?post=${postId}`)).json()).posts[0];
    assert.equal(full.truncated, false);
    assert.equal(full.content.length, 4, "Bo'sh paragraf olib tashlanishi kerak");
    assert.equal(full.content[1].c[2].m[0], "spoiler");
    assert.match(full.body, /Kirish[\s\S]*• bir/);
    assert.ok(!full.body.includes("yashirin") && full.body.includes("▒▒▒"), "Spoiler matnli nusxada yashirilishi kerak");

    // Reaksiya: bitta foydalanuvchi — bitta reaksiya, almashtirish va olib tashlash.
    await guest.call(reactions.POST, "/api/v1/community/reactions", { method: "POST", body: { postId, emoji: "🔥" }, expect: 401 });
    await other.call(reactions.POST, "/api/v1/community/reactions", { method: "POST", body: { postId, emoji: "💩" }, expect: 422 });
    await writer.call(reactions.POST, "/api/v1/community/reactions", { method: "POST", body: { postId, emoji: "🔥" } });
    await other.call(reactions.POST, "/api/v1/community/reactions", { method: "POST", body: { postId, emoji: "🔥" } });
    const { payload: switched } = await other.call(reactions.POST, "/api/v1/community/reactions", { method: "POST", body: { postId, emoji: "❤️" } });
    assert.deepEqual(switched.data.reactions.map((r) => [r.emoji, r.count]).sort(), [["❤️", 1], ["🔥", 1]]);
    assert.equal(switched.data.mine, "❤️");
    const { payload: cleared } = await other.call(reactions.POST, "/api/v1/community/reactions", { method: "POST", body: { postId, emoji: null } });
    assert.deepEqual(cleared.data.reactions, [{ emoji: "🔥", count: 1 }]);
    assert.equal((await (await social(writer, "GET", undefined, `?post=${postId}`)).json()).posts[0].myReaction, "🔥");

    // Izoh: mehmon yoza olmaydi, ro'yxatdan o'tgan yozadi.
    assert.equal((await social(guest, "POST", { type: "reply", postId, body: "mehmon" })).status, 401);
    assert.equal((await social(other, "POST", { type: "reply", postId, body: "Ajoyib maqola" })).status, 200);

    // Ulashish sahifasi: Open Graph, matn escape qilingan.
    const share = await sharePage.GET(request(`/p/${postId}`), { params: Promise.resolve({ id: postId }) });
    const html = await share.text();
    assert.match(html, /property="og:title" content="Kitob &amp; &lt;maqola&gt;"/);
    assert.match(html, new RegExp(`og:image" content="[^"]+/media/posts/${file}`));
    assert.doesNotMatch(html, /<maqola>/);
    const about = await (await aboutShare.GET(request("/biz"))).text();
    assert.match(about, /og:url" content="[^"]+\/biz"/);
    assert.match(about, /og:image" content="[^"]+\/assets\/bir-ilm-intro-poster\.jpg"/);
    assert.match(about, /url=\/\?sahifa=biz"/);
    // Qisqa havola: sahifa ham, ilova so'raydigan API ham o'sha postni topadi; boshqa kod — topilmaydi.
    const code = postId.replaceAll("-", "").slice(0, 10);
    assert.match(html, new RegExp(`og:url" content="[^"]+/p/${code}"`));
    const short = await sharePage.GET(request(`/p/${code}`), { params: Promise.resolve({ id: code }) });
    assert.ok((await short.text()).includes(`/?post=${postId}`), "qisqa havola to'liq postga olib boradi");
    const missing = `${code.slice(0, 9)}${code[9] === "0" ? "1" : "0"}`;
    assert.equal((await sharePage.GET(request(`/p/${missing}`), { params: Promise.resolve({ id: missing }) })).status, 302);
    assert.equal((await sharePage.GET(request("/p/yoq"), { params: Promise.resolve({ id: "yoq" }) })).status, 302);

    // Tahrirlash: faqat muallif; olib tashlangan fayl diskdan ham o'chadi.
    await other.call(communityPost.PUT, `/api/v1/community/posts/${postId}`, { method: "PUT", params: { id: postId }, body: { format: "post", content: [{ type: "p", c: [{ t: "buzildi" }] }] }, expect: 403 });
    await writer.call(communityPost.PUT, `/api/v1/community/posts/${postId}`, {
      method: "PUT", params: { id: postId }, body: { format: "post", content: [{ type: "p", c: [{ t: "Qisqa post" }] }, { type: "media", id: inline.id }] },
    });
    const edited = (await (await social(guest, "GET", undefined, `?post=${postId}`)).json()).posts[0];
    assert.ok(edited.editedAt);
    assert.equal(edited.format, "post");
    assert.deepEqual(edited.attachments, []);
    assert.equal((await mediaFile.GET(request(`/media/posts/${file}`), { params: Promise.resolve({ file }) })).status, 404, "Olib tashlangan rasm diskdan o'chishi kerak");

    // O'chirish: post bilan birga fayllar va reaksiyalar ham ketadi.
    assert.equal((await social(writer, "POST", { type: "delete", postId })).status, 200);
    assert.equal(sqlite.prepare("SELECT count(*) AS n FROM post_media WHERE id = ?").get(inline.id).n, 0);
    assert.equal(sqlite.prepare("SELECT count(*) AS n FROM post_reactions WHERE post_id = ?").get(postId).n, 0);
    console.log("PASS: Community: mehmon faqat o'qiydi; rasm/video tekshirib yuklanadi; maqola, format, reaksiya, tahrir, ulashish va o'chirish ishlaydi.");
  }

  console.log("\nHAMMASI O'TDI: /api/v1 va eski API web va mobil uchun bir xil ishlaydi.");
} finally {
  if (createdUsers.length) {
    const unique = [...new Set(createdUsers)];
    assert.ok(unique.every((id) => /^reader_[a-f0-9]{64}$/.test(id)));
    const placeholders = unique.map(() => "?").join(",");

    // Ba'zi jadvallarda cascade ishlamasligi mumkin — tartib bilan tozalaymiz.
    sqlite
      .prepare(
        `DELETE FROM post_replies WHERE user_id IN (${placeholders}) OR post_id IN (SELECT id FROM reading_posts WHERE user_id IN (${placeholders}))`,
      )
      .run(...unique, ...unique);
    sqlite.prepare(`DELETE FROM post_reactions WHERE user_id IN (${placeholders}) OR post_id IN (SELECT id FROM reading_posts WHERE user_id IN (${placeholders}))`).run(...unique, ...unique);
    sqlite.prepare(`DELETE FROM post_reports WHERE user_id IN (${placeholders}) OR post_id IN (SELECT id FROM reading_posts WHERE user_id IN (${placeholders}))`).run(...unique, ...unique);
    sqlite.prepare(`DELETE FROM post_media WHERE user_id IN (${placeholders})`).run(...unique);
    sqlite.prepare(`DELETE FROM reading_posts WHERE user_id IN (${placeholders})`).run(...unique);
    sqlite.prepare(`DELETE FROM auth_accounts WHERE user_id IN (${placeholders})`).run(...unique);
    sqlite.prepare(`DELETE FROM login_codes WHERE user_id IN (${placeholders})`).run(...unique);
    sqlite
      .prepare(
        `DELETE FROM reader_follows WHERE follower_id IN (${placeholders}) OR followed_id IN (${placeholders})`,
      )
      .run(...unique, ...unique);
    sqlite.prepare(`DELETE FROM focus_sessions WHERE user_id IN (${placeholders})`).run(...unique);
    sqlite.prepare(`DELETE FROM reading_progress WHERE user_id IN (${placeholders})`).run(...unique);
    sqlite.prepare(`DELETE FROM comments WHERE user_id IN (${placeholders})`).run(...unique);
    sqlite.prepare(`DELETE FROM user_activity WHERE user_id IN (${placeholders})`).run(...unique);
    sqlite.prepare(`DELETE FROM live_sessions WHERE moderator_id IN (${placeholders})`).run(...unique);
    for (const id of createdBooks) sqlite.prepare("DELETE FROM books WHERE id = ?").run(id);
    sqlite.prepare(`DELETE FROM users WHERE id IN (${placeholders})`).run(...unique);

    console.log(`Tozalandi: ${unique.length} ta test foydalanuvchisi.`);
  }
}
