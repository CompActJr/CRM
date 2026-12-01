-- Sincroniza o histórico de migrations com o schema atual e adiciona a tabela "arquivo"

-- AlterTable: usuario (campos de metas que existiam apenas via db push)
ALTER TABLE "usuario"
  ADD COLUMN IF NOT EXISTS "ativar_meta_leads" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "quantidade_leads" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "meta_periodo_inicio" DATE,
  ADD COLUMN IF NOT EXISTS "meta_periodo_fim" DATE;

-- AlterTable: lead (etapa_funil_id e motivo_perda_id)
ALTER TABLE "lead"
  ADD COLUMN IF NOT EXISTS "etapa_funil_id" INTEGER,
  ADD COLUMN IF NOT EXISTS "motivo_perda_id" INTEGER;

DO $$
DECLARE
  primeira_etapa_id INTEGER;
BEGIN
  SELECT "id" INTO primeira_etapa_id FROM "etapa_funil" ORDER BY "ordem" ASC LIMIT 1;
  IF primeira_etapa_id IS NOT NULL THEN
    UPDATE "lead" SET "etapa_funil_id" = primeira_etapa_id WHERE "etapa_funil_id" IS NULL;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM "lead" WHERE "etapa_funil_id" IS NULL) THEN
    ALTER TABLE "lead" ALTER COLUMN "etapa_funil_id" SET NOT NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "lead_etapa_funil_id_idx" ON "lead"("etapa_funil_id");
CREATE INDEX IF NOT EXISTS "lead_motivo_perda_id_idx" ON "lead"("motivo_perda_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lead_etapa_funil_id_fkey') THEN
    ALTER TABLE "lead" ADD CONSTRAINT "lead_etapa_funil_id_fkey"
      FOREIGN KEY ("etapa_funil_id") REFERENCES "etapa_funil"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lead_motivo_perda_id_fkey') THEN
    ALTER TABLE "lead" ADD CONSTRAINT "lead_motivo_perda_id_fkey"
      FOREIGN KEY ("motivo_perda_id") REFERENCES "motivo_perda"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- CreateTable: lead_etapa_historico
CREATE TABLE IF NOT EXISTS "lead_etapa_historico" (
  "id" SERIAL NOT NULL,
  "lead_id" INTEGER NOT NULL,
  "etapa_funil_id" INTEGER NOT NULL,
  "entrada_em" TIMESTAMP(3) NOT NULL,
  "saida_em" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "lead_etapa_historico_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "lead_etapa_historico_lead_id_idx" ON "lead_etapa_historico"("lead_id");
CREATE INDEX IF NOT EXISTS "lead_etapa_historico_etapa_funil_id_idx" ON "lead_etapa_historico"("etapa_funil_id");
CREATE INDEX IF NOT EXISTS "lead_etapa_historico_entrada_em_idx" ON "lead_etapa_historico"("entrada_em");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lead_etapa_historico_lead_id_fkey') THEN
    ALTER TABLE "lead_etapa_historico" ADD CONSTRAINT "lead_etapa_historico_lead_id_fkey"
      FOREIGN KEY ("lead_id") REFERENCES "lead"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lead_etapa_historico_etapa_funil_id_fkey') THEN
    ALTER TABLE "lead_etapa_historico" ADD CONSTRAINT "lead_etapa_historico_etapa_funil_id_fkey"
      FOREIGN KEY ("etapa_funil_id") REFERENCES "etapa_funil"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

-- AlterTable: negocio (remove coluna legada prioridade)
ALTER TABLE "negocio" DROP COLUMN IF EXISTS "prioridade";
DROP TYPE IF EXISTS "Prioridade";

-- AlterTable: proposta (campos legados/anexos)
ALTER TABLE "proposta"
  ADD COLUMN IF NOT EXISTS "anexo_path" TEXT,
  ADD COLUMN IF NOT EXISTS "anexos" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- CreateTable: termometro_mej
CREATE TABLE IF NOT EXISTS "termometro_mej" (
  "id" SERIAL NOT NULL,
  "ano" INTEGER NOT NULL,
  "alcancado" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "meta" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "gap" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "percentual" DECIMAL(6,2) NOT NULL DEFAULT 0,
  "coletado_em" TIMESTAMP(3),
  "ultimo_status_coleta" VARCHAR(20) NOT NULL DEFAULT 'PENDENTE',
  "ultimo_erro" TEXT,
  "ultima_tentativa_em" TIMESTAMP(3),
  "sincronizacoes_manuais_dia" INTEGER NOT NULL DEFAULT 0,
  "ultima_sincronizacao_manual_data" VARCHAR(10),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "termometro_mej_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "termometro_mej_ano_key" ON "termometro_mej"("ano");

-- CreateEnum + CreateTable: arquivo
DO $$
BEGIN
  CREATE TYPE "ArquivoEntidade" AS ENUM ('Lead', 'Negocio', 'Proposta', 'Interacao', 'Geral');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "arquivo" (
  "id" SERIAL NOT NULL,
  "nome_original" VARCHAR(255) NOT NULL,
  "chave_storage" VARCHAR(255) NOT NULL,
  "mime_type" VARCHAR(150) NOT NULL,
  "tamanho_bytes" INTEGER NOT NULL,
  "extensao" VARCHAR(20) NOT NULL,
  "entidade_tipo" "ArquivoEntidade" NOT NULL DEFAULT 'Geral',
  "lead_id" INTEGER,
  "negocio_id" INTEGER,
  "proposta_id" INTEGER,
  "interacao_id" INTEGER,
  "usuario_id" INTEGER NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "arquivo_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "arquivo_chave_storage_key" ON "arquivo"("chave_storage");
CREATE INDEX IF NOT EXISTS "arquivo_entidade_tipo_idx" ON "arquivo"("entidade_tipo");
CREATE INDEX IF NOT EXISTS "arquivo_lead_id_idx" ON "arquivo"("lead_id");
CREATE INDEX IF NOT EXISTS "arquivo_negocio_id_idx" ON "arquivo"("negocio_id");
CREATE INDEX IF NOT EXISTS "arquivo_proposta_id_idx" ON "arquivo"("proposta_id");
CREATE INDEX IF NOT EXISTS "arquivo_interacao_id_idx" ON "arquivo"("interacao_id");
CREATE INDEX IF NOT EXISTS "arquivo_usuario_id_idx" ON "arquivo"("usuario_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'arquivo_lead_id_fkey') THEN
    ALTER TABLE "arquivo" ADD CONSTRAINT "arquivo_lead_id_fkey"
      FOREIGN KEY ("lead_id") REFERENCES "lead"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'arquivo_negocio_id_fkey') THEN
    ALTER TABLE "arquivo" ADD CONSTRAINT "arquivo_negocio_id_fkey"
      FOREIGN KEY ("negocio_id") REFERENCES "negocio"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'arquivo_proposta_id_fkey') THEN
    ALTER TABLE "arquivo" ADD CONSTRAINT "arquivo_proposta_id_fkey"
      FOREIGN KEY ("proposta_id") REFERENCES "proposta"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'arquivo_interacao_id_fkey') THEN
    ALTER TABLE "arquivo" ADD CONSTRAINT "arquivo_interacao_id_fkey"
      FOREIGN KEY ("interacao_id") REFERENCES "interacao"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'arquivo_usuario_id_fkey') THEN
    ALTER TABLE "arquivo" ADD CONSTRAINT "arquivo_usuario_id_fkey"
      FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

