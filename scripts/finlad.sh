#!/usr/bin/env bash
# macOS Bash 3 compatible. Secrets are never passed as command arguments.
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
fail() { printf '%s\n' "$1" >&2; exit 1; }
command -v docker >/dev/null || fail "Установи и запусти Docker Desktop."
docker info >/dev/null 2>&1 || fail "Запусти Docker Desktop и дождись готовности."
docker compose version >/dev/null || fail "Нужен Docker Compose v2."
mode=${1:-start}
case "$mode" in
  start|stop|status|logs|bot|port|ai|stars|price|audit|refund|admin|backup|verify-backup|check) ;;
  *) fail "Команды — start, stop, status, logs, check, bot, port <номер>, ai [off], stars, admin <ID>, backup, verify-backup <файл>, price <число>, audit, refund <номер>." ;;
esac
if [[ "$mode" = price ]]; then
  [[ ${2:-} =~ ^([1-9][0-9]{0,3}|10000)$ ]] || fail "Цена должна быть целым числом от 1 до 10 000."
fi
if [[ ! -f .env.local ]]; then
  [[ "$mode" = start ]] || fail "Сначала запусти bash scripts/finlad.sh"
  password=$(openssl rand -hex 24)
  (set -C; printf 'POSTGRES_PASSWORD=%s\nDATABASE_URL=postgresql://finlad:%s@127.0.0.1:55432/finlad\n' "$password" "$password" > .env.local)
fi
grep -Eq '^POSTGRES_PASSWORD=.+' .env.local || fail "Восстанови POSTGRES_PASSWORD в .env.local для существующей базы."
if [[ "$mode" != backup && "$mode" != verify-backup ]] && ! grep -Eq '^TELEGRAM_BOT_TOKEN=.+' .env.local && [[ -z ${TELEGRAM_BOT_TOKEN:-} ]]; then
  [[ "$mode" = start ]] || fail "Нужен токен бота в .env.local или окружении."
  read -rs -p "Токен бота из BotFather (ввод скрыт, сохранится в .env.local): " bot
  printf '\n'
  [[ "$bot" =~ ^[0-9]+:[A-Za-z0-9_-]+$ ]] || fail "Проверь формат токена."
  chmod 600 .env.local
  printf '\nTELEGRAM_BOT_TOKEN=%s\n' "$bot" >>.env.local
  unset bot
fi
config=.env.stars
compose() {
  if [[ "$mode" = backup || "$mode" = verify-backup ]]; then
    docker compose --env-file .env.local -f compose.yaml "$@"
    return
  fi
  local files=(--env-file .env.local)
  if [[ -f "$config" ]]; then files+=(--env-file "$config"); fi
  docker compose "${files[@]}" -f compose.yaml -f compose.app.yaml "$@"
}
case "$mode" in
  check)
    [[ -z ${2:-} || ${2:-} = --sales ]] || fail "Используй check или check --sales."
    compose exec -T app node --input-type=module - "${2:-}" < scripts/check.mjs
    exit ;;
  port)
    port=${2:-}
    [[ "$port" =~ ^[1-9][0-9]{3,4}$ ]] && (( port >= 1024 && port <= 65535 )) || fail "Укажи свободный порт от 1024 до 65535."
    temp=$(mktemp .env.local.XXXXXX)
    trap 'if [[ -f "$temp" ]]; then unlink "$temp"; fi' EXIT
    sed '/^FINLAD_PORT=/d' .env.local > "$temp"
    printf '\nFINLAD_PORT=%s\n' "$port" >> "$temp"
    mv "$temp" .env.local
    printf 'Порт %s сохранён. Выполни unset FINLAD_PORT и bash scripts/finlad.sh. Проверь адрес туннеля.\n' "$port"
    exit ;;
  ai)
    [[ -z ${2:-} || ${2:-} = off ]] || fail "Используй ai или ai off. Ключ вводится только в скрытое поле."
    temp=$(mktemp .env.local.XXXXXX)
    trap 'if [[ -f "$temp" ]]; then unlink "$temp"; fi' EXIT
    sed -e '/^FINLAD_AI_ENABLED=/d' -e '/^FINLAD_OPENAI_KEY=/d' .env.local > "$temp"
    if [[ ${2:-} = off ]]; then
      printf '\nFINLAD_AI_ENABLED=0\n' >> "$temp"
    else
      printf '%s\n' 'Распознавание и категории используют платный API OpenAI. При подключённых Stars для ИИ нужен Plus.'
      read -rs -p "Ключ OpenAI (сохранится в .env.local): " ai_key
      printf '\n'
      [[ "$ai_key" =~ ^[A-Za-z0-9_-]{20,}$ ]] || fail "Проверь формат ключа."
      printf '\nFINLAD_AI_ENABLED=1\nFINLAD_OPENAI_KEY=%s\n' "$ai_key" >> "$temp"
      unset ai_key
    fi
    mv "$temp" .env.local
    compose up -d --wait
    ;;
  admin)
    ids=${2:-}
    [[ "$ids" = off || "$ids" =~ ^[1-9][0-9]{0,15}(,[1-9][0-9]{0,15})*$ ]] || fail "Укажи свой числовой Telegram ID из /id или off для отключения доступа."
    if [[ "$ids" = off ]]; then ids=""; fi
    temp=$(mktemp .env.local.XXXXXX)
    trap 'if [[ -f "$temp" ]]; then unlink "$temp"; fi' EXIT
    sed '/^FINLAD_ADMIN_IDS=/d' .env.local > "$temp"
    printf '\nFINLAD_ADMIN_IDS=%s\n' "$ids" >> "$temp"
    mv "$temp" .env.local
    compose up -d --wait
    printf '%s\n' 'Список администраторов заменён. Открой настройки в Mini App заново.'
    ;;
  backup)
    compose up --wait -d db >&2
    mkdir -p .backups
    temp=$(mktemp .backups/pending.XXXXXX)
    trap 'if [[ -f "$temp" ]]; then unlink "$temp"; fi' EXIT
    compose exec -T db pg_dump -U finlad -Fc --no-owner --no-acl finlad > "$temp"
    compose exec -T db pg_restore -l < "$temp" > /dev/null
    dest=".backups/finlad-$(date -u +%Y%m%d-%H%M%S)-${temp##*.}.dump"
    mv "$temp" "$dest"
    printf '%s\n' "$dest"
    exit ;;
  verify-backup)
    [[ -s ${2:-} ]] || fail "Укажи путь к доверенному архиву из команды backup."
    trial="restore_$(openssl rand -hex 8)"
    compose exec -T db createdb -U finlad "$trial"
    trap 'compose exec -T db dropdb -U finlad "$trial"' EXIT
    compose exec -T db pg_restore -U finlad --exit-on-error --no-owner --no-acl -d "$trial" < "$2"
    compose exec -T db psql -U finlad -d "$trial" -v ON_ERROR_STOP=1 -c 'SELECT 1 FROM "Person" LIMIT 1' > /dev/null
    printf '%s\n' 'Архив восстановлен в отдельной временной базе и проверен.'
    exit ;;
  audit|refund) compose exec -T -w /app/apps/api app node --import tsx src/operator.ts "$@"; exit ;;
  stop) compose stop; exit ;;
  status) compose ps; exit ;;
  logs) compose logs --tail 60 app; exit ;;
  start)
    compose up -d --wait --build
    ;;
  price|stars|bot)
    temp=$(mktemp .env.stars.XXXXXX)
    trap 'if [[ -f "$temp" ]]; then unlink "$temp"; fi' EXIT
    if [[ "$mode" = price ]]; then
      if [[ -f .env.stars ]]; then sed '/^FINLAD_STARS_PRICE=/d' .env.stars > "$temp"; fi
      printf '\nFINLAD_STARS_PRICE=%s\n' "$2" >> "$temp"
    else
      if [[ "$mode" = bot && -f .env.stars ]] && grep -q '^FINLAD_STARS_ENABLED=1$' .env.stars; then
        fail "Чат уже входит в Stars. Для перенастройки используй команду stars."
      fi
      enabled=0
      if [[ "$mode" = stars ]]; then
        enabled=1
        printf '%s\n' 'Команда подключит оплату с автопродлением и текстовые команды.'
      fi
      printf '%s\n' 'Для отдельного бота будет зарегистрирован webhook и меню команд. Нужен работающий HTTPS-адрес.'
      read -r -p "Адрес приложения (https://…): " url
      url=${url%/}
      [[ "$url" =~ ^https://[a-zA-Z0-9.-]+$ ]] || fail "Укажи HTTPS-адрес без пути."
      terms="$url/terms"
      if [[ "$mode" = stars ]]; then
        read -r -p "Публичная ссылка на проверенные условия (https://…): " terms
      fi
      read -r -p "Имя поддержки в Telegram без @: " support
      [[ "$terms" =~ ^https://[a-zA-Z0-9._~/%?=\&+-]+$ ]] || fail "Нужна публичная HTTPS-ссылка на условия."
      [[ "$support" =~ ^[a-zA-Z0-9_]{5,32}$ ]] || fail "Проверь имя поддержки."
      if [[ -f .env.stars ]]; then sed -n '/^FINLAD_STARS_PRICE=/p' .env.stars > "$temp"; fi
      printf 'FINLAD_PUBLIC_URL=%s\nFINLAD_TERMS_URL=%s\nFINLAD_SUPPORT=%s\nTELEGRAM_WEBHOOK_SECRET=%s\nFINLAD_STARS_ENABLED=%s\nFINLAD_BOT_ENABLED=1\n' \
        "$url" "$terms" "$support" "$(openssl rand -hex 32)" "$enabled" >> "$temp"
      config=$temp
      username=$(compose run --rm --no-deps -T app node scripts/stars.mjs --apply)
      [[ "$username" =~ ^[a-zA-Z0-9_]{5,32}$ ]] || fail "Проверь имя бота."
      printf 'FINLAD_BOT_USERNAME=%s\n' "$username" >> "$temp"
    fi
    mv "$temp" .env.stars
    config=.env.stars
    compose up -d --wait
    ;;
esac
printf 'FinLad готов. Локальный адрес http://%s/\n' "$(compose port app 3100)"
