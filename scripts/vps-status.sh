#!/usr/bin/env bash
# Server nega sekin: FAQAT O'QIYDI, hech narsani o'zgartirmaydi. Parol, kalit va foydalanuvchi ma'lumoti chiqmaydi.
#
#   sudo bash scripts/vps-status.sh
SITE_UNIT="${SITE_UNIT:-bir-ilm}"
CHAT_UNIT="${CHAT_UNIT:-bir-ilm-ws}"
section() { printf '\n== %s\n' "$*"; }
unit_env() { systemctl show -p Environment --value "$SITE_UNIT" 2>/dev/null | tr ' ' '\n' | sed -n "s/^$1=//p" | head -n1; }

section "Protsessor va yuklama"
echo "Yadrolar: $(nproc)"; uptime
# "st" ustuni yuqori bo'lsa — VPS provayderi protsessorni bermayapti; "wa" yuqori bo'lsa — disk sekin.
command -v vmstat >/dev/null && vmstat 1 3

section "Xotira"
free -h

section "Disk"
df -h / /var 2>/dev/null | sort -u

section "Eng ko'p yuklayotgan jarayonlar"
ps -eo pid,pcpu,pmem,rss,etime,comm --sort=-pcpu | head -n 8
echo "--- xotira bo'yicha"
ps -eo pid,pcpu,pmem,rss,etime,comm --sort=-rss | head -n 6

section "Xizmatlar"
for unit in "$SITE_UNIT" "$CHAT_UNIT"; do
  echo "$unit: $(systemctl show -p ActiveState,NRestarts,MemoryCurrent,ActiveEnterTimestamp "$unit" 2>/dev/null | tr '\n' ' ')"
done
echo "Xotira yetmay o'chirilgan jarayonlar (7 kun): $(journalctl -k --since '-7 days' --no-pager 2>/dev/null | grep -ci 'out of memory')"

section "Baza va fayllar"
DB="${BIR_ILM_DB_PATH:-$(unit_env BIR_ILM_DB_PATH)}"
MEDIA="${BIR_ILM_MEDIA_DIR:-$(unit_env BIR_ILM_MEDIA_DIR)}"
if [[ -n "$DB" ]]; then
  ls -lh "$DB" "$DB-wal" 2>/dev/null | awk '{print $5, $9}'
  du -sh "$(dirname "$DB")/backups" 2>/dev/null
fi
if [[ -n "$MEDIA" && -d "$MEDIA" ]]; then
  du -sh "$MEDIA"
  echo "1 MB dan katta rasmlar: $(find "$MEDIA" -type f \( -name '*.jpg' -o -name '*.jpeg' -o -name '*.png' -o -name '*.webp' \) -size +1M | wc -l)"
fi

section "Sayt tezligi (server ichida)"
PORT="${PREVIEW_PORT:-$(unit_env PREVIEW_PORT)}"; PORT="${PORT:-8787}"
for path in / /api/v1/health /api/v1/books "/api/social?scope=all&sort=hot"; do
  curl -s -o /dev/null --max-time 30 -w "%{time_total}s  %{size_download} bayt  $path\n" "http://127.0.0.1:$PORT$path"
done
script="$(curl -s --max-time 30 "http://127.0.0.1:$PORT/" | grep -oE '/_next/static/chunks/page-[^"]+\.js' | head -n1)"
if [[ -n "$script" ]]; then
  curl -s -o /dev/null -H 'Accept-Encoding: br, gzip' -w "Asosiy skript: %{size_download} bayt (siqilgan bo'lsa ~0.5 MB dan kam)\n" "http://127.0.0.1:$PORT$script"
fi
