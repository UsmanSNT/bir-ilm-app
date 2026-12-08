#!/usr/bin/env bash
# Bir Ilm (Linux, systemd): sayt (bir-ilm) va chatni (bir-ilm-ws) berilgan branchga yangilash.
# deploy.cmd ning Linux varianti.
#
#   bash scripts/deploy.sh <branch> --check   # faqat tekshiruv: zaxira + migratsiyani nusxada sinash
#   bash scripts/deploy.sh <branch>           # yangilash
#
# Ilova egasi (xizmat qaysi foydalanuvchida ishlasa) nomidan yurgiziladi; systemctl uchun sudo so'raladi.
# Ilova papkasi, baza yo'li va portlar ishlab turgan xizmat jarayonidan olinadi. Kerak bo'lsa qo'lda:
#   APP_DIR, BIR_ILM_DB_PATH, PREVIEW_PORT, WS_PORT, BACKUP_DIR, SITE_UNIT, CHAT_UNIT.
#
# Xato bo'lsa: kod va dist/ oldingi holatga qaytadi, xizmatlar qayta yoqiladi.
# Baza avtomatik tiklanmaydi (yangi yozuvlar yo'qolmasin): migratsiyalar faqat qo'shadi, eski kod
# yangi ustun/jadvallar bilan ishlayveradi. Zaxira yo'li oxirida chiqariladi.
set -Eeuo pipefail

# git checkout ish paytida shu faylni almashtirmasin: vaqtinchalik nusxadan yurgizamiz (deploy.cmd kabi).
if [[ "${BIR_ILM_DEPLOY_COPY:-}" != "1" ]]; then
  copy="$(mktemp "${TMPDIR:-/tmp}/bir-ilm-deploy.XXXXXX")"
  cp "${BASH_SOURCE[0]}" "$copy"
  BIR_ILM_DEPLOY_COPY=1 exec bash "$copy" "$@"
fi
rm -f -- "${BASH_SOURCE[0]}" # vaqtinchalik nusxa: bash uni ochiq ushlab turadi, o'chirish xavfsiz

SITE_UNIT="${SITE_UNIT:-bir-ilm}"
CHAT_UNIT="${CHAT_UNIT:-bir-ilm-ws}"
BRANCH="${1:-}"
MODE="${2:-}"

log() { printf '\n[%s] %s\n' "$(date +%H:%M:%S)" "$*"; }
die() { printf '\n[XATO] %s\n' "$*" >&2; exit 1; }

[[ -n "$BRANCH" && "$BRANCH" != -* ]] || die "Foydalanish: bash scripts/deploy.sh <branch> [--check]"
[[ -z "$MODE" || "$MODE" == "--check" ]] || die "Noma'lum parametr: $MODE"
for cmd in git node pnpm curl systemctl; do
  command -v "$cmd" >/dev/null || die "$cmd topilmadi (PATH: $PATH)"
done
SUDO=""
if [[ $EUID -ne 0 ]]; then SUDO="sudo"; fi

# --- Ishlab turgan xizmatdan sozlamalar -------------------------------------------------------
# MainPID o'rash jarayoni (pnpm, bash) bo'lishi mumkin: o'zi va avlodlari ichidan qidiramiz.
service_pids() {
  local pid queue=()
  pid="$(systemctl show -p MainPID --value "$1" 2>/dev/null || true)"
  [[ "$pid" =~ ^[1-9][0-9]*$ ]] || return 0
  queue=("$pid")
  while ((${#queue[@]})); do
    pid="${queue[0]}"; queue=("${queue[@]:1}")
    echo "$pid"
    mapfile -t -O "${#queue[@]}" queue < <(pgrep -P "$pid" || true)
  done
}

service_env() { # <unit> <NOMI> — jarayon muhitidan, bo'lmasa unit faylidagi Environment= dan
  local pid value
  for pid in $(service_pids "$1"); do
    value="$($SUDO cat "/proc/$pid/environ" 2>/dev/null | tr '\0' '\n' | sed -n "s/^$2=//p" | head -n1 || true)"
    if [[ -n "$value" ]]; then printf '%s' "$value"; return; fi
  done
  systemctl show -p Environment --value "$1" | tr ' ' '\n' | sed -n "s/^$2=//p" | head -n1
}

service_dir() { # node jarayoni ilova ildiziga chdir qiladi (preview-node.mjs)
  local pid dir
  dir="$(systemctl show -p WorkingDirectory --value "$1" 2>/dev/null || true)"
  if [[ -n "$dir" && "$dir" != "!"* && -d "$dir" ]]; then printf '%s' "$dir"; return; fi
  for pid in $(service_pids "$1"); do
    dir="$($SUDO readlink "/proc/$pid/cwd" 2>/dev/null || true)"
    if [[ -n "$dir" && -d "$dir/.git" ]]; then printf '%s' "$dir"; return; fi
  done
}

APP_DIR="${APP_DIR:-$(service_dir "$SITE_UNIT")}"
[[ -n "$APP_DIR" ]] || die "Ilova papkasi aniqlanmadi. APP_DIR=/yo'l bilan bering."
APP_DIR="$(git -C "$APP_DIR" rev-parse --show-toplevel)" || die "$APP_DIR git repozitoriy emas."
export BIR_ILM_DB_PATH="${BIR_ILM_DB_PATH:-$(service_env "$SITE_UNIT" BIR_ILM_DB_PATH)}"
[[ -n "$BIR_ILM_DB_PATH" && -f "$BIR_ILM_DB_PATH" ]] || die "Baza topilmadi ('$BIR_ILM_DB_PATH'). BIR_ILM_DB_PATH=/yo'l bilan bering."
PREVIEW_PORT="${PREVIEW_PORT:-$(service_env "$SITE_UNIT" PREVIEW_PORT)}"; PREVIEW_PORT="${PREVIEW_PORT:-8787}"
WS_PORT="${WS_PORT:-$(service_env "$CHAT_UNIT" WS_PORT)}"; WS_PORT="${WS_PORT:-8788}"
BACKUP_DIR="${BACKUP_DIR:-$(dirname "$BIR_ILM_DB_PATH")/backups}"

owner="$(stat -c %U "$APP_DIR")"
[[ "$owner" == "$(id -un)" ]] || die "Ilova papkasi '$owner' foydalanuvchisiniki. Shu foydalanuvchi nomidan yurgizing: sudo -iu $owner"

cd "$APP_DIR"
log "Ilova: $APP_DIR | baza: $BIR_ILM_DB_PATH | portlar: $PREVIEW_PORT, $WS_PORT"

# --- 1. Kod holati -----------------------------------------------------------------------------
[[ -z "$(git status --porcelain --untracked-files=no)" ]] || {
  git status --short --untracked-files=no
  die "Serverdagi kodda saqlanmagan o'zgarishlar bor. Avval ularni hal qiling."
}
OLD_COMMIT="$(git rev-parse HEAD)"
OLD_REF="$(git symbolic-ref --short -q HEAD || echo "$OLD_COMMIT")"
log "1/7 Yangi kodni olish: $BRANCH"
git fetch origin "$BRANCH"
NEW_COMMIT="$(git rev-parse FETCH_HEAD)"
git log --oneline -1 "$NEW_COMMIT"
if [[ "$NEW_COMMIT" == "$OLD_COMMIT" ]]; then
  log "Server allaqachon shu commitda ($OLD_REF @ ${OLD_COMMIT:0:7}). Yangilash shart emas."
  exit 0
fi
git merge-base --is-ancestor "$OLD_COMMIT" "$NEW_COMMIT" ||
  die "Hozirgi commit ${OLD_COMMIT:0:7} '$BRANCH' tarixida yo'q — yangilash serverdagi o'zgarishlarni yo'qotadi."
log "O'tadigan commitlar (${OLD_COMMIT:0:7} → ${NEW_COMMIT:0:7}):"
git log --oneline "$OLD_COMMIT..$NEW_COMMIT"
echo "Yangi migratsiyalar:"
git diff --name-only --diff-filter=A "$OLD_COMMIT" "$NEW_COMMIT" -- 'drizzle/*.sql' | sed 's/^/  /' || true

# --- 2. Zaxira ---------------------------------------------------------------------------------
STAMP="$(date +%Y-%m-%d_%H%M%S)"
BACKUP="$BACKUP_DIR/before-deploy-$STAMP.sqlite"
log "2/7 Zaxira nusxa: $BACKUP"
mkdir -p "$BACKUP_DIR"
node scripts/backup-db.mjs "$BACKUP"

# --- 3. Migratsiyani nusxada sinash (xizmatlar hali ishlayapti) ---------------------------------
log "3/7 Yangi migratsiyalarni bazaning nusxasida sinash"
TRIAL_DIR="$(mktemp -d)"
cleanup_trial() { git worktree remove --force "$TRIAL_DIR/code" >/dev/null 2>&1 || true; rm -rf "$TRIAL_DIR"; }
trap cleanup_trial EXIT
cp "$BACKUP" "$TRIAL_DIR/trial.sqlite"
git worktree add --quiet --detach "$TRIAL_DIR/code" "$NEW_COMMIT"
BIR_ILM_DB_PATH="$TRIAL_DIR/trial.sqlite" TRIAL_CODE="$TRIAL_DIR/code" node --input-type=module -e '
  const { sqlite } = await import(`${process.env.TRIAL_CODE}/scripts/local-d1.mjs`);
  const last = sqlite.prepare("SELECT max(name) AS name FROM _preview_migrations").get().name;
  const integrity = Object.values(sqlite.prepare("PRAGMA integrity_check").get())[0];
  const fk = sqlite.prepare("PRAGMA foreign_key_check").all().length;
  console.log(`Oxirgi migratsiya: ${last} | integrity: ${integrity} | FK xatolari: ${fk}`);
  if (integrity !== "ok" || fk) process.exit(1);
' || die "Migratsiya nusxada o'tmadi — server o'zgartirilmadi."
cleanup_trial
trap - EXIT

if [[ "$MODE" == "--check" ]]; then
  log "TEKSHIRUV O'TDI. Hech narsa o'zgartirilmadi. Yangilash: bash scripts/deploy.sh $BRANCH"
  exit 0
fi

# --- 4-7. Yangilash (xato bo'lsa — orqaga qaytarish) --------------------------------------------
wait_site() {
  local i
  for i in $(seq 1 45); do
    if curl -fsS --max-time 3 "http://127.0.0.1:$PREVIEW_PORT/api/v1/health" 2>/dev/null | grep -q '"database":"connected"'; then
      return 0
    fi
    sleep 2
  done
  return 1
}
wait_chat() {
  local i
  for i in $(seq 1 15); do
    if systemctl is-active --quiet "$CHAT_UNIT" && (exec 3<>"/dev/tcp/127.0.0.1/$WS_PORT") 2>/dev/null; then
      return 0
    fi
    sleep 2
  done
  return 1
}
# Ikkala jarayon ham ishga tushishda migratsiya qiladi: bir vaqtda emas, sayt birinchi.
start_services() {
  $SUDO systemctl start "$SITE_UNIT"
  wait_site || return 1
  $SUDO systemctl start "$CHAT_UNIT"
  wait_chat || return 1
}

rollback() {
  trap - ERR
  printf '\n[XATO] Yangilash to‘xtadi. Oldingi holatga qaytarilmoqda (%s @ %s)...\n' "$OLD_REF" "${OLD_COMMIT:0:7}" >&2
  $SUDO systemctl stop "$CHAT_UNIT" "$SITE_UNIT" || true
  # -B: branch nomi target bilan bir xil bo'lsa ham eski commitga qaytadi.
  if [[ "$OLD_REF" != "$OLD_COMMIT" ]]; then git checkout --force --quiet -B "$OLD_REF" "$OLD_COMMIT" || true
  else git checkout --force --quiet --detach "$OLD_COMMIT" || true; fi
  if [[ -d dist.prev ]]; then rm -rf dist && mv dist.prev dist; fi
  pnpm install --frozen-lockfile || true
  if start_services; then
    printf '\n[QAYTARILDI] Eski kod ishlayapti (%s). Baza zaxirasi: %s\n' "${OLD_COMMIT:0:7}" "$BACKUP" >&2
  else
    printf '\n[DIQQAT] Eski kod ham javob bermadi. Tekshiring: journalctl -u %s -n 100\n' "$SITE_UNIT" >&2
    printf 'Bazani zaxiradan tiklash (xizmatlar to‘xtatilgan holda): cp %s %s\n' "$BACKUP" "$BIR_ILM_DB_PATH" >&2
  fi
  exit 1
}

log "4/7 Xizmatlarni to'xtatish (chat, keyin sayt)"
trap rollback ERR
$SUDO systemctl stop "$CHAT_UNIT"
$SUDO systemctl stop "$SITE_UNIT"
rm -rf dist.prev
if [[ -d dist ]]; then cp -a dist dist.prev; fi

log "5/7 Kod: $BRANCH @ ${NEW_COMMIT:0:7}; kutubxonalar"
git checkout --quiet -B "$BRANCH" "$NEW_COMMIT"
pnpm install --frozen-lockfile

log "6/7 Yig'ish (pnpm build) — bir necha daqiqa"
pnpm build

log "7/7 Ishga tushirish: sayt (migratsiyalar shu yerda qo'llanadi), keyin chat"
start_services || rollback
trap - ERR
rm -rf dist.prev

curl -fsS "http://127.0.0.1:$PREVIEW_PORT/api/v1/health"; echo
log "TAYYOR: $BRANCH @ ${NEW_COMMIT:0:7}. Brauzerda Ctrl+F5 qiling."
echo "Zaxira: $BACKUP"
echo "Orqaga qaytarish kerak bo'lsa: git checkout --detach $OLD_COMMIT && pnpm install --frozen-lockfile && pnpm build, keyin xizmatlarni qayta ishga tushiring."
