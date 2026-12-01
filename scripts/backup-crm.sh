#!/usr/bin/env bash
set -euo pipefail

# Exemplo de cron diário (03:00):
# 0 3 * * * /caminho/para/CRM/scripts/backup-crm.sh >> /var/log/crm-backup.log 2>&1

export PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_DIR"

if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

POSTGRES_DB="${POSTGRES_DB:-crm}"
POSTGRES_USER="${POSTGRES_USER:-postgres}"
BACKUP_DIR="${BACKUP_DIR:-$PROJECT_DIR/backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
STAMP="$(date +%Y-%m-%d_%H%M%S)"
DB_DUMP_FILE="$BACKUP_DIR/crm_db_${STAMP}.dump"
UPLOADS_ARCHIVE_FILE="$BACKUP_DIR/crm_uploads_${STAMP}.tar.gz"

mkdir -p "$BACKUP_DIR"

cleanup_partial() {
  rm -f "$DB_DUMP_FILE" "$UPLOADS_ARCHIVE_FILE"
}
trap cleanup_partial ERR

echo "[$STAMP] Gerando backup do PostgreSQL..."
docker compose exec -T postgres pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc > "$DB_DUMP_FILE"
if [ ! -s "$DB_DUMP_FILE" ]; then
  echo "[$STAMP] ERRO: dump do PostgreSQL ficou vazio." >&2
  exit 1
fi

echo "[$STAMP] Gerando backup dos uploads (fotos e arquivos)..."
docker compose run --rm --no-deps -T \
  -v "$BACKUP_DIR:/backup" \
  --entrypoint sh api \
  -c "tar -czf /backup/crm_uploads_${STAMP}.tar.gz -C /app/uploads ."

trap - ERR

echo "[$STAMP] Removendo backups locais com mais de ${RETENTION_DAYS} dias..."
find "$BACKUP_DIR" -maxdepth 1 -type f \( -name 'crm_db_*.dump' -o -name 'crm_uploads_*.tar.gz' \) -mtime +"$RETENTION_DAYS" -delete

if [ -n "${RCLONE_REMOTE:-}" ]; then
  if ! command -v rclone >/dev/null 2>&1; then
    echo "[$STAMP] ERRO: RCLONE_REMOTE definido (${RCLONE_REMOTE}), mas 'rclone' não está instalado." >&2
    exit 1
  fi

  if [ -n "${RCLONE_CONFIG:-}" ]; then
    export RCLONE_CONFIG
  fi

  echo "[$STAMP] Sincronizando backups para ${RCLONE_REMOTE}..."
  rclone sync "$BACKUP_DIR" "$RCLONE_REMOTE" --fast-list --stats-one-line
fi

echo "[$STAMP] Backup concluído."
