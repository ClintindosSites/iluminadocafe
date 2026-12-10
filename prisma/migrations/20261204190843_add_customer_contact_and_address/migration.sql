BEGIN;

-- Adicionar os novos campos
ALTER TABLE "Order"
ADD COLUMN "accessToken" TEXT,
ADD COLUMN "customerPhone" TEXT,
ADD COLUMN "deliveryCity" TEXT,
ADD COLUMN "deliveryComplement" TEXT,
ADD COLUMN "deliveryNeighborhood" TEXT,
ADD COLUMN "deliveryNumber" TEXT,
ADD COLUMN "deliveryReference" TEXT,
ADD COLUMN "deliveryState" TEXT,
ADD COLUMN "deliveryStreet" TEXT,
ADD COLUMN "deliveryZipCode" TEXT,
ADD COLUMN "observations" TEXT,
ADD COLUMN "scheduledAt" TIMESTAMP(3),
ALTER COLUMN "customerCpf" DROP NOT NULL;

-- Gerar tokens para os pedidos existentes
UPDATE "Order"
SET "accessToken" = gen_random_uuid()::TEXT
WHERE "accessToken" IS NULL;

-- Tornar o token obrigatório
ALTER TABLE "Order"
ALTER COLUMN "accessToken" SET NOT NULL;

-- Criar índice único
CREATE UNIQUE INDEX "Order_accessToken_key"
ON "Order"("accessToken");

COMMIT;