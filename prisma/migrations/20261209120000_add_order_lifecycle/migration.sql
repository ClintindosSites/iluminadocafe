BEGIN;

-- Novos status do pedido
ALTER TYPE "OrderStatus" ADD VALUE 'ACCEPTED';
ALTER TYPE "OrderStatus" ADD VALUE 'OUT_FOR_DELIVERY';
ALTER TYPE "OrderStatus" ADD VALUE 'READY_FOR_PICKUP';
ALTER TYPE "OrderStatus" ADD VALUE 'CANCELED';

-- Registro das etapas do pedido
ALTER TABLE "Order"
ADD COLUMN "acceptedAt" TIMESTAMP(3),
ADD COLUMN "preparationAt" TIMESTAMP(3),
ADD COLUMN "outForDeliveryAt" TIMESTAMP(3),
ADD COLUMN "readyForPickupAt" TIMESTAMP(3),
ADD COLUMN "finishedAt" TIMESTAMP(3),
ADD COLUMN "canceledAt" TIMESTAMP(3),
ADD COLUMN "cancelReason" TEXT,
ADD COLUMN "customerWhatsappOptIn" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "customerWhatsappOptInAt" TIMESTAMP(3);

COMMIT;
