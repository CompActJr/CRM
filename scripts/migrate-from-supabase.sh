#!/usr/bin/env bash
set -euo pipefail

# Uso:
#   SUPABASE_DIRECT_URL="postgresql://postgres.<ref>:<senha>@aws-0-sa-east-1.pooler.supabase.com:5432/postgres" \
#   ./scripts/migrate-from-supabase.sh

if [ -z "${SUPABASE_DIRECT_URL:-}" ]; then
  echo "Erro: defina SUPABASE_DIRECT_URL (porta 5432 do Supabase, sem pgbouncer)."
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_DIR"

if [ ! -f .env ]; then
  echo "Erro: arquivo .env não encontrado em $PROJECT_DIR."
  exit 1
fi

set -a
# shellcheck disable=SC1091
source .env
set +a

POSTGRES_DB="${POSTGRES_DB:-crm}"
POSTGRES_USER="${POSTGRES_USER:-postgres}"
BACKUP_DIR="$PROJECT_DIR/backups"
mkdir -p "$BACKUP_DIR"
DUMP_FILE="$BACKUP_DIR/supabase_migracao_$(date +%Y%m%d_%H%M%S).dump"

echo "1/5 Subindo PostgreSQL local..."
docker compose up -d postgres

echo "Aguardando PostgreSQL ficar saudável..."
until docker compose exec -T postgres pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB" >/dev/null 2>&1; do
  sleep 2
done

echo "2/5 Exportando schema 'public' do Supabase..."
docker compose exec -T postgres pg_dump \
  --schema=public \
  --no-owner \
  --no-acl \
  -Fc \
  "$SUPABASE_DIRECT_URL" > "$DUMP_FILE"

echo "Dump salvo em: $DUMP_FILE"

echo "3/5 Restaurando dados no PostgreSQL local..."
docker compose exec -T postgres pg_restore \
  -U "$POSTGRES_USER" \
  -d "$POSTGRES_DB" \
  --clean \
  --if-exists \
  --no-owner \
  --no-acl < "$DUMP_FILE" || true

echo "4/5 Sincronizando histórico de migrations do Prisma e subindo API..."
docker compose build api
BASE_MIGRATIONS=(
  "20261023232707_init"
  "20261026193000_historico_responsaveis"
  "20261026195000_ajuste_entrada_responsavel_lead"
  "20261116213700_lead_multiplos_responsaveis"
  "20261118202800_novas_metas_comerciais"
)

for mig in "${BASE_MIGRATIONS[@]}"; do
  docker compose run --rm --no-deps --entrypoint npx api prisma migrate resolve --applied "$mig" >/dev/null 2>&1 || true
done

docker compose up -d api

echo "5/5 Migrando avatares existentes do Supabase Storage para o volume local..."
docker compose exec -T api node prisma/migrateSupabaseAvatars.js

echo "Migração concluída! Suba o restante da stack com: docker compose --profile https up -d --build"

