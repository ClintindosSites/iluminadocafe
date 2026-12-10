BEGIN;

-- CreateEnum
CREATE TYPE "WhatsappNotificationEvent" AS ENUM (
    'ORDER_ACCEPTED',
    'ORDER_OUT_FOR_DELIVERY',
    'ORDER_READY_FOR_PICKUP'
);

-- CreateEnum
CREATE TYPE "WhatsappNotificationStatus" AS ENUM (
    'PENDING',
    'PROCESSING',
    'SENT',
    'DELIVERED',
    'FAILED',
    'UNKNOWN'
);

-- CreateTable
CREATE TABLE "WhatsappNotification" (
    "id" TEXT NOT NULL,
    "orderId" INTEGER NOT NULL,
    "event" "WhatsappNotificationEvent" NOT NULL,
    "status" "WhatsappNotificationStatus" NOT NULL DEFAULT 'PENDING',
    "recipientPhone" TEXT NOT NULL,
    "providerMessageId" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "lastAttemptAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WhatsappNotification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WhatsappNotification_providerMessageId_key"
ON "WhatsappNotification"("providerMessageId");

-- CreateIndex
CREATE INDEX "WhatsappNotification_status_createdAt_idx"
ON "WhatsappNotification"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "WhatsappNotification_orderId_event_key"
ON "WhatsappNotification"("orderId", "event");

-- AddForeignKey
ALTER TABLE "WhatsappNotification"
ADD CONSTRAINT "WhatsappNotification_orderId_fkey"
FOREIGN KEY ("orderId")
REFERENCES "Order"("id")
ON DELETE CASCADE
ON UPDATE CASCADE;

COMMIT;
