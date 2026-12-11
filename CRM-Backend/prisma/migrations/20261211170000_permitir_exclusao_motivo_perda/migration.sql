-- AlterTable: lead
ALTER TABLE "lead"
  ADD COLUMN IF NOT EXISTS "motivo_perda_nome" VARCHAR(120);

-- AlterTable: negocio
ALTER TABLE "negocio"
  ADD COLUMN IF NOT EXISTS "perdida" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "motivo_perda_nome" VARCHAR(120);

CREATE INDEX IF NOT EXISTS "negocio_perdida_idx" ON "negocio"("perdida");

-- Backfill: preserva estado de perda e nome do motivo nos registros existentes
UPDATE "negocio" n
SET "perdida" = true,
    "motivo_perda_nome" = COALESCE(n."motivo_perda_nome", mp."nome")
FROM "motivo_perda" mp
WHERE n."motivo_perda_id" = mp."id";

UPDATE "negocio"
SET "perdida" = true
WHERE "motivo_perda_id" IS NOT NULL
  AND "perdida" = false;

UPDATE "lead" l
SET "motivo_perda_nome" = COALESCE(l."motivo_perda_nome", mp."nome")
FROM "motivo_perda" mp
WHERE l."motivo_perda_id" = mp."id";

