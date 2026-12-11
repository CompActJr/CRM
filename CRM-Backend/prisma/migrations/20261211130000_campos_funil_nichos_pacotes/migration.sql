-- Enums
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'LeadCanalTipo') THEN
    CREATE TYPE "LeadCanalTipo" AS ENUM ('Telefone', 'WhatsApp', 'Ambos');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'LeadLinkTipo') THEN
    CREATE TYPE "LeadLinkTipo" AS ENUM ('Site', 'Instagram', 'Outro');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ModalidadeProjeto') THEN
    CREATE TYPE "ModalidadeProjeto" AS ENUM ('Presencial', 'Online', 'Hibrido');
  END IF;
END $$;

-- CreateTable: nicho
CREATE TABLE IF NOT EXISTS "nicho" (
  "id" SERIAL NOT NULL,
  "nome" VARCHAR(120) NOT NULL,
  "nome_normalizado" VARCHAR(120) NOT NULL,
  "sinonimos" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "ativo" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "nicho_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "nicho_nome_key" ON "nicho"("nome");
CREATE UNIQUE INDEX IF NOT EXISTS "nicho_nome_normalizado_key" ON "nicho"("nome_normalizado");

-- AlterTable: lead
ALTER TABLE "lead"
  ALTER COLUMN "telefone" TYPE VARCHAR(40),
  ALTER COLUMN "nicho" TYPE VARCHAR(120),
  ADD COLUMN IF NOT EXISTS "estado" VARCHAR(2),
  ADD COLUMN IF NOT EXISTS "origem_mapeamento" VARCHAR(80),
  ADD COLUMN IF NOT EXISTS "nicho_id" INTEGER,
  ADD COLUMN IF NOT EXISTS "google_maps_url" TEXT,
  ADD COLUMN IF NOT EXISTS "anos_mercado" INTEGER,
  ADD COLUMN IF NOT EXISTS "avaliacao_google_nota" DECIMAL(2,1),
  ADD COLUMN IF NOT EXISTS "avaliacao_google_destaque" TEXT,
  ADD COLUMN IF NOT EXISTS "horario_funcionamento" TEXT,
  ADD COLUMN IF NOT EXISTS "horario_nao_encontrado" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "forma_contato_entrada" VARCHAR(40),
  ADD COLUMN IF NOT EXISTS "canal_mensagem_entrada" VARCHAR(60),
  ADD COLUMN IF NOT EXISTS "sem_retorno_contato" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "sem_retorno_marcado_em" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "sem_retorno_por_id" INTEGER,
  ADD COLUMN IF NOT EXISTS "diagnostico_contatos_ids" INTEGER[] NOT NULL DEFAULT ARRAY[]::INTEGER[],
  ADD COLUMN IF NOT EXISTS "diagnostico_forma_prospeccao" VARCHAR(40),
  ADD COLUMN IF NOT EXISTS "diagnostico_canal_mensagem" VARCHAR(60),
  ADD COLUMN IF NOT EXISTS "diagnostico_contato_confirmacao" VARCHAR(120),
  ADD COLUMN IF NOT EXISTS "diagnostico_formato_confirmacao" VARCHAR(30),
  ADD COLUMN IF NOT EXISTS "diagnostico_cenario_empresa" TEXT;

CREATE INDEX IF NOT EXISTS "lead_nicho_id_idx" ON "lead"("nicho_id");
CREATE INDEX IF NOT EXISTS "lead_sem_retorno_contato_idx" ON "lead"("sem_retorno_contato");

-- CreateTable: lead_contato
CREATE TABLE IF NOT EXISTS "lead_contato" (
  "id" SERIAL NOT NULL,
  "lead_id" INTEGER NOT NULL,
  "nome" VARCHAR(120) NOT NULL,
  "cargo" VARCHAR(100),
  "email" VARCHAR(180),
  "principal" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "lead_contato_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "lead_contato_lead_id_idx" ON "lead_contato"("lead_id");

-- CreateTable: lead_contato_canal
CREATE TABLE IF NOT EXISTS "lead_contato_canal" (
  "id" SERIAL NOT NULL,
  "lead_contato_id" INTEGER NOT NULL,
  "tipo" "LeadCanalTipo" NOT NULL DEFAULT 'WhatsApp',
  "valor" VARCHAR(40) NOT NULL,
  "principal" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "lead_contato_canal_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "lead_contato_canal_lead_contato_id_idx" ON "lead_contato_canal"("lead_contato_id");

-- CreateTable: lead_link
CREATE TABLE IF NOT EXISTS "lead_link" (
  "id" SERIAL NOT NULL,
  "lead_id" INTEGER NOT NULL,
  "tipo" "LeadLinkTipo" NOT NULL DEFAULT 'Site',
  "valor" VARCHAR(500) NOT NULL,
  "descricao" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "lead_link_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "lead_link_lead_id_idx" ON "lead_link"("lead_id");

-- AlterTable: lead_etapa_historico
ALTER TABLE "lead_etapa_historico"
  ADD COLUMN IF NOT EXISTS "motivo_retorno" TEXT,
  ADD COLUMN IF NOT EXISTS "forma_contato" VARCHAR(40),
  ADD COLUMN IF NOT EXISTS "canal_mensagem" VARCHAR(60),
  ADD COLUMN IF NOT EXISTS "usuario_id" INTEGER;

-- AlterTable: negocio
ALTER TABLE "negocio"
  ADD COLUMN IF NOT EXISTS "possivel_data_inicio" DATE,
  ADD COLUMN IF NOT EXISTS "faixa_investimento" VARCHAR(120),
  ADD COLUMN IF NOT EXISTS "comentarios_negociacao" TEXT,
  ADD COLUMN IF NOT EXISTS "valor_acordado" DECIMAL(12,2),
  ADD COLUMN IF NOT EXISTS "macroarea" VARCHAR(120),
  ADD COLUMN IF NOT EXISTS "escopo_projeto" TEXT,
  ADD COLUMN IF NOT EXISTS "modalidade_projeto" "ModalidadeProjeto",
  ADD COLUMN IF NOT EXISTS "perfil_lead" TEXT;

-- CreateTable: proposta_pacote
CREATE TABLE IF NOT EXISTS "proposta_pacote" (
  "id" SERIAL NOT NULL,
  "negocio_id" INTEGER NOT NULL,
  "proposta_id" INTEGER,
  "nome_pacote" VARCHAR(120) NOT NULL,
  "valor_a_vista" DECIMAL(12,2) NOT NULL,
  "valor_parcelado" DECIMAL(12,2) NOT NULL,
  "numero_parcelas" INTEGER NOT NULL DEFAULT 1,
  "ordem" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "proposta_pacote_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "proposta_pacote_negocio_id_idx" ON "proposta_pacote"("negocio_id");
CREATE INDEX IF NOT EXISTS "proposta_pacote_proposta_id_idx" ON "proposta_pacote"("proposta_id");

-- ForeignKeys
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lead_nicho_id_fkey') THEN
    ALTER TABLE "lead" ADD CONSTRAINT "lead_nicho_id_fkey"
      FOREIGN KEY ("nicho_id") REFERENCES "nicho"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lead_sem_retorno_por_id_fkey') THEN
    ALTER TABLE "lead" ADD CONSTRAINT "lead_sem_retorno_por_id_fkey"
      FOREIGN KEY ("sem_retorno_por_id") REFERENCES "usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lead_contato_lead_id_fkey') THEN
    ALTER TABLE "lead_contato" ADD CONSTRAINT "lead_contato_lead_id_fkey"
      FOREIGN KEY ("lead_id") REFERENCES "lead"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lead_contato_canal_lead_contato_id_fkey') THEN
    ALTER TABLE "lead_contato_canal" ADD CONSTRAINT "lead_contato_canal_lead_contato_id_fkey"
      FOREIGN KEY ("lead_contato_id") REFERENCES "lead_contato"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lead_link_lead_id_fkey') THEN
    ALTER TABLE "lead_link" ADD CONSTRAINT "lead_link_lead_id_fkey"
      FOREIGN KEY ("lead_id") REFERENCES "lead"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lead_etapa_historico_usuario_id_fkey') THEN
    ALTER TABLE "lead_etapa_historico" ADD CONSTRAINT "lead_etapa_historico_usuario_id_fkey"
      FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'proposta_pacote_negocio_id_fkey') THEN
    ALTER TABLE "proposta_pacote" ADD CONSTRAINT "proposta_pacote_negocio_id_fkey"
      FOREIGN KEY ("negocio_id") REFERENCES "negocio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'proposta_pacote_proposta_id_fkey') THEN
    ALTER TABLE "proposta_pacote" ADD CONSTRAINT "proposta_pacote_proposta_id_fkey"
      FOREIGN KEY ("proposta_id") REFERENCES "proposta"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- Backfill: migra valores legados de lead.nicho para tabela nicho
INSERT INTO "nicho" ("nome", "nome_normalizado", "updated_at")
SELECT DISTINCT ON (norm)
  btrim("nicho") AS nome,
  norm AS nome_normalizado,
  CURRENT_TIMESTAMP
FROM (
  SELECT
    "nicho",
    btrim(
      regexp_replace(
        regexp_replace(
          translate(
            lower(btrim("nicho")),
            'áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ',
            'aaaaaeeeeiiiiooooouuuucnaaaaaeeeeiiiiooooouuuucn'
          ),
          '[^a-z0-9\s]',
          ' ',
          'g'
        ),
        '\s+',
        ' ',
        'g'
      )
    ) AS norm
  FROM "lead"
  WHERE "nicho" IS NOT NULL AND btrim("nicho") <> ''
) sub
WHERE norm <> ''
ORDER BY norm, length(btrim("nicho")) ASC
ON CONFLICT DO NOTHING;

UPDATE "lead" l
SET "nicho_id" = n."id",
    "nicho" = n."nome"
FROM "nicho" n
WHERE l."nicho_id" IS NULL
  AND l."nicho" IS NOT NULL
  AND btrim(l."nicho") <> ''
  AND n."nome_normalizado" = btrim(
    regexp_replace(
      regexp_replace(
        translate(
          lower(btrim(l."nicho")),
          'áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ',
          'aaaaaeeeeiiiiooooouuuucnaaaaaeeeeiiiiooooouuuucn'
        ),
        '[^a-z0-9\s]',
        ' ',
        'g'
      ),
      '\s+',
      ' ',
      'g'
    )
  );

-- Backfill: cria contato principal para leads legados sem registros em lead_contato
INSERT INTO "lead_contato" ("lead_id", "nome", "email", "principal", "updated_at")
SELECT l."id", l."nome", l."email", true, CURRENT_TIMESTAMP
FROM "lead" l
WHERE NOT EXISTS (
  SELECT 1 FROM "lead_contato" lc WHERE lc."lead_id" = l."id"
);

INSERT INTO "lead_contato_canal" ("lead_contato_id", "tipo", "valor", "principal")
SELECT lc."id", 'WhatsApp'::"LeadCanalTipo", btrim(l."telefone"), true
FROM "lead_contato" lc
JOIN "lead" l ON l."id" = lc."lead_id"
WHERE lc."principal" = true
  AND l."telefone" IS NOT NULL
  AND btrim(l."telefone") <> ''
  AND NOT EXISTS (
    SELECT 1 FROM "lead_contato_canal" lcc WHERE lcc."lead_contato_id" = lc."id"
  );
