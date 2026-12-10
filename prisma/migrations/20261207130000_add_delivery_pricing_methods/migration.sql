BEGIN;

-- Criar os métodos de cobrança de entrega
CREATE TYPE "DeliveryPricingMethod" AS ENUM (
    'BY_NEIGHBORHOOD',
    'FIXED',
    'BY_DISTANCE'
);

-- Registrar o método utilizado no pedido
ALTER TABLE "Order"
ADD COLUMN "deliveryPricingMethod" "DeliveryPricingMethod";

-- Adicionar configurações de cobrança ao restaurante
ALTER TABLE "Restaurant"
ADD COLUMN "deliveryFixedFee" DOUBLE PRECISION NOT NULL DEFAULT 5,
ADD COLUMN "deliveryPricingMethod" "DeliveryPricingMethod" NOT NULL DEFAULT 'BY_NEIGHBORHOOD';

-- Criar tabela de regiões de entrega
CREATE TABLE "DeliveryArea" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "neighborhood" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'MG',
    "neighborhoodKey" TEXT NOT NULL,
    "cityKey" TEXT NOT NULL,
    "estimatedDistanceKm" DOUBLE PRECISION NOT NULL,
    "fee" DOUBLE PRECISION NOT NULL DEFAULT 5,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DeliveryArea_pkey" PRIMARY KEY ("id")
);

-- Criar índice para consulta de regiões ativas
CREATE INDEX "DeliveryArea_restaurantId_isActive_idx"
ON "DeliveryArea"("restaurantId", "isActive");

-- Impedir o cadastro duplicado de regiões
CREATE UNIQUE INDEX "DeliveryArea_restaurantId_neighborhoodKey_cityKey_state_key"
ON "DeliveryArea"(
    "restaurantId",
    "neighborhoodKey",
    "cityKey",
    "state"
);

-- Relacionar as regiões ao restaurante
ALTER TABLE "DeliveryArea"
ADD CONSTRAINT "DeliveryArea_restaurantId_fkey"
FOREIGN KEY ("restaurantId")
REFERENCES "Restaurant"("id")
ON DELETE CASCADE
ON UPDATE CASCADE;

COMMIT;