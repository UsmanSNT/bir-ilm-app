# Bir Ilm — Linux VPS ga chiqarish

Server: Linux VPS, `systemd` xizmati `bir-ilm`. Chiqarish skripti: `scripts/deploy.sh` (root sifatida ishlaydi).

Manzil va kalit hujjatda yozilmaydi. Ular faqat egasining kompyuterida saqlanadi.

## 1. Serverga ulanish

Kalit egasining Windows kompyuterida (`%USERPROFILE%\.ssh\`). Xususiy kalit hech qachon repoga yoki chatga qo'yilmaydi.

```bash
ssh -i ~/.ssh/birilm_ed25519 root@SERVER_IP
```

Windows PowerShell:

```powershell
ssh -i $env:USERPROFILE\.ssh\birilm_ed25519 root@SERVER_IP
```

## 2. Chiqarishdan oldin

1. DB zaxira nusxasini oling. Yangi migratsiyalar (masalan `drizzle/0054_marketplace.sql`) eski ma'lumotni o'zgartiradi.
2. Mavjud zaxiralar ro'yxatini tekshiring. Yangi zaxira o'chirilmasin.

## 3. Chiqarish

Serverda loyiha papkasida:

```bash
bash scripts/deploy.sh main
```

Skript kodni o'zi yuklaydi va zaxira oladi. Oldin `git pull` qilmang: aks holda skript «allaqachon shu commitda» deb, saytni yig'masdan to'xtaydi.

Skript `bir-ilm` xizmatini qayta ishga tushiradi. Sozlamalar (`APP_DIR`, `BIR_ILM_DB_PATH`, `PREVIEW_PORT`) xizmat muhitidan olinadi. Kerak bo'lsa `scripts/deploy.sh` boshidagi izohlarga qarang.

## 4. Chiqarishdan keyin tekshirish

```bash
systemctl status bir-ilm --no-pager
curl -s https://birilm.uz/api/v1/health
```

Brauzerda bosh sahifa, do'konlar ro'yxati (`/store`) va bitta do'kon sahifasi ochilishini tekshiring. Yangi do'kon ochish arizasi `pending` holatda chiqishi kerak.

## 5. Muammo bo'lsa

- Server sekin bo'lsa (faqat o'qiydi): `sudo bash scripts/vps-status.sh`
- Eski katta rasmlarni kichraytirish: avval `scripts/shrink-media.mjs` ni parametrsiz (faqat ko'rsatadi), keyin `--apply` bilan ishga tushiring. Asl nusxalar `media-originals-<sana>` papkasida qoladi.
- Oldingi zaxira nusxasidan DB ni qaytarish: `scripts/` papkasidagi tegishli skriptga qarang yoki zaxirani qo'lda qaytaring.
- Xizmat loglari: `journalctl -u bir-ilm -n 200 --no-pager`

## 6. Google bilan kirish

Tugma faqat serverda `GOOGLE_CLIENT_ID` va `GOOGLE_CLIENT_SECRET` bo'lsa ko'rinadi. Sayt ham, ilova ham bitta kalitdan foydalanadi.

1. [Google Cloud Console → Credentials](https://console.cloud.google.com/apis/credentials) → *Create credentials → OAuth client ID* → turi **Web application** (Android emas: ilova kirishni telefon brauzerida, sayt orqali bajaradi).
2. *Authorized redirect URIs*: `https://birilm.uz/api/auth/google/callback`.
3. *OAuth consent screen* → **Publish app**. «Testing» holatida faqat sinovchilar kira oladi.
   Branding'da *Privacy policy* havolasi: `https://birilm.uz/privacy` (`app/privacy/route.ts`).
4. Kalitlarni serverda yozing (repoga va chatga qo'yilmaydi):

```bash
read -rp 'Client ID: ' GID; read -rsp 'Client secret: ' GSEC; echo
install -m 600 /dev/null /etc/bir-ilm-google.env
printf 'GOOGLE_CLIENT_ID=%s\nGOOGLE_CLIENT_SECRET=%s\n' "$GID" "$GSEC" > /etc/bir-ilm-google.env; unset GSEC
mkdir -p /etc/systemd/system/bir-ilm.service.d
printf '[Service]\nEnvironmentFile=/etc/bir-ilm-google.env\n' > /etc/systemd/system/bir-ilm.service.d/google.conf
systemctl daemon-reload && systemctl restart bir-ilm
```

Tekshirish — `"google":true` chiqishi kerak:

```bash
curl -s https://birilm.uz/api/v1/auth/session | grep -o '"google":[a-z]*'
```
