-- Adiciona tabelas de canais, inscrições e log de notificações para o resumo diário

-- CreateTable: canal_notificacao
CREATE TABLE IF NOT EXISTS "canal_notificacao" (
  "id" SERIAL NOT NULL,
  "nome" VARCHAR(80) NOT NULL,
  "provider" VARCHAR(20) NOT NULL,
  "config" JSONB NOT NULL,
  "ativo" BOOLEAN NOT NULL DEFAULT true,

  CONSTRAINT "canal_notificacao_pkey" PRIMARY KEY ("id")
);

-- CreateTable: inscricao_notificacao
CREATE TABLE IF NOT EXISTS "inscricao_notificacao" (
  "id" SERIAL NOT NULL,
  "evento" VARCHAR(40) NOT NULL,
  "canal_id" INTEGER NOT NULL,

  CONSTRAINT "inscricao_notificacao_pkey" PRIMARY KEY ("id")
);

-- CreateTable: log_notificacao
CREATE TABLE IF NOT EXISTS "log_notificacao" (
  "id" SERIAL NOT NULL,
  "evento" VARCHAR(40) NOT NULL,
  "canal_id" INTEGER NOT NULL,
  "data_referencia" DATE NOT NULL,
  "status" VARCHAR(15) NOT NULL,
  "tentativas" INTEGER NOT NULL DEFAULT 0,
  "erro" TEXT,
  "enviado_em" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "log_notificacao_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "inscricao_notificacao_evento_canal_id_key" ON "inscricao_notificacao"("evento", "canal_id");
CREATE UNIQUE INDEX IF NOT EXISTS "log_notificacao_evento_canal_id_data_referencia_key" ON "log_notificacao"("evento", "canal_id", "data_referencia");

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'inscricao_notificacao_canal_id_fkey') THEN
    ALTER TABLE "inscricao_notificacao" ADD CONSTRAINT "inscricao_notificacao_canal_id_fkey"
      FOREIGN KEY ("canal_id") REFERENCES "canal_notificacao"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'log_notificacao_canal_id_fkey') THEN
    ALTER TABLE "log_notificacao" ADD CONSTRAINT "log_notificacao_canal_id_fkey"
      FOREIGN KEY ("canal_id") REFERENCES "canal_notificacao"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

