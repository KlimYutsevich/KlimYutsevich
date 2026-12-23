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
  start|stop|status|logs|bot|stars|price|audit|refund) ;;
  *) fail "Команды — start, stop, status, logs, bot, stars, price <число>, audit, refund <номер>." ;;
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
if ! grep -Eq '^TELEGRAM_BOT_TOKEN=.+' .env.local && [[ -z ${TELEGRAM_BOT_TOKEN:-} ]]; then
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
  local files=(--env-file .env.local)
  if [[ -f "$config" ]]; then files+=(--env-file "$config"); fi
  docker compose "${files[@]}" -f compose.yaml -f compose.app.yaml "$@"
}
case "$mode" in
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
      compose run --rm --no-deps -T app node scripts/stars.mjs --apply
    fi
    mv "$temp" .env.stars
    config=.env.stars
    compose up -d --wait
    ;;
esac
printf 'FinLad готов. Локальный адрес http://%s/\n' "$(compose port app 3100)"
