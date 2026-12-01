#!/bin/sh
set -e

UPLOAD_ROOT="${UPLOAD_DIR:-/app/uploads}"
mkdir -p "$UPLOAD_ROOT/avatars" "$UPLOAD_ROOT/arquivos"
chmod 755 "$UPLOAD_ROOT" "$UPLOAD_ROOT/avatars"
chmod 750 "$UPLOAD_ROOT/arquivos"

if [ -n "$DIRECT_URL" ] && [ "$DATABASE_URL" != "$DIRECT_URL" ]; then
  export DATABASE_URL="$DIRECT_URL"
fi

echo "Aplicando migrations do banco de dados..."
npx prisma migrate deploy

echo "Verificando seed inicial..."
node prisma/ensureSeed.js

echo "Iniciando API..."
exec npm start
