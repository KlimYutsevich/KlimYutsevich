#!/usr/bin/env bash
# Run only against an isolated, automatically removed PostgreSQL container.
set -euo pipefail
cd "$(dirname "$0")/.."
export POSTGRES_PASSWORD
POSTGRES_PASSWORD=$(openssl rand -hex 24)
image=$(docker compose --env-file /dev/null config --images | grep '^postgres:' | head -1)
container=$(docker run --rm -d -e POSTGRES_PASSWORD -e POSTGRES_USER=finlad -p 127.0.0.1::5432 "$image")
trap 'docker stop --time 2 "$container" >/dev/null' EXIT
port=$(docker port "$container" 5432/tcp | cut -d: -f2)
export DATABASE_URL="postgresql://finlad:$POSTGRES_PASSWORD@127.0.0.1:$port/finlad"
for attempt in {1..30}; do
  if docker exec "$container" pg_isready -h 127.0.0.1 -U finlad -d finlad >/dev/null; then break; fi
  sleep 1
done
pnpm db:generate
pnpm db:migrate
pnpm integration
pnpm --filter @finlad/web build
FINLAD_DISPOSABLE_DB=1 python3 scripts/test-remote.py
docker exec "$container" createdb -U finlad restored
docker exec "$container" pg_dump -U finlad -Fc finlad | docker exec -i "$container" pg_restore -U finlad -d restored --exit-on-error
compare_dump(){
  docker exec "$container" pg_dump -U finlad --data-only --inserts --no-owner --exclude-table=public._prisma_migrations "$1" | grep '^INSERT INTO ' | LC_ALL=C sort | sha256sum
}
source_hash=$(compare_dump finlad)
restored_hash=$(compare_dump restored)
test "$source_hash" = "$restored_hash"
echo "Isolated PostgreSQL restore verified"
