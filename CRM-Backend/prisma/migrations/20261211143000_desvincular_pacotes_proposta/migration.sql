-- Remove vínculo entre pacotes de negócio e registros de Proposta
ALTER TABLE "proposta_pacote" DROP CONSTRAINT IF EXISTS "proposta_pacote_proposta_id_fkey";
DROP INDEX IF EXISTS "proposta_pacote_proposta_id_idx";
ALTER TABLE "proposta_pacote" DROP COLUMN IF EXISTS "proposta_id";

