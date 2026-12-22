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
git pull
bash scripts/deploy.sh
```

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
