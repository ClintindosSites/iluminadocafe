import { OrderStatus, Prisma } from "@prisma/client";
import { NextResponse } from "next/server";

import { authorizeAdmin, validateRequestOrigin } from "@/lib/admin-api";
import { db } from "@/lib/prisma";
import {
  enqueueWhatsappNotification,
  processWhatsappNotification,
} from "@/lib/whatsapp-notifications";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  const unauthorized = await authorizeAdmin();

  if (unauthorized) return unauthorized;

  if (!validateRequestOrigin(request)) {
    return NextResponse.json(
      { error: "Origem da requisição inválida." },
      { status: 403 },
    );
  }

  try {
    const { id } = await context.params;

    const orderId = Number(id);

    if (!Number.isSafeInteger(orderId) || orderId <= 0) {
      return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
    }

    const body = await request.json().catch(() => null);

    const status = body?.status;

    const cancelReason =
      typeof body?.cancelReason === "string" ? body.cancelReason.trim() : "";

    const restaurant = await db.restaurant.findFirst({
      select: {
        id: true,
      },
    });

    if (!restaurant) {
      return NextResponse.json(
        { error: "Restaurante não encontrado." },
        { status: 404 },
      );
    }

    const where: Prisma.OrderWhereInput = {
      id: orderId,
      restaurantId: restaurant.id,
    };

    const now = new Date();

    let data: Prisma.OrderUpdateManyMutationInput;

    switch (status) {
      case OrderStatus.ACCEPTED:
        where.OR = [
          {
            status: OrderStatus.PAYMENT_CONFIRMED,
          },
          {
            status: OrderStatus.PENDING,
            paymentMethod: "CASH_ON_DELIVERY",
          },
        ];

        data = {
          status: OrderStatus.ACCEPTED,
          acceptedAt: now,
        };

        break;

      case OrderStatus.IN_PREPARATION:
        where.status = OrderStatus.ACCEPTED;

        data = {
          status: OrderStatus.IN_PREPARATION,
          preparationAt: now,
        };

        break;

      case OrderStatus.OUT_FOR_DELIVERY:
        where.status = OrderStatus.IN_PREPARATION;
        where.consumptionMethod = "DELIVERY";

        data = {
          status: OrderStatus.OUT_FOR_DELIVERY,
          outForDeliveryAt: now,
        };

        break;

      case OrderStatus.READY_FOR_PICKUP:
        where.status = OrderStatus.IN_PREPARATION;
        where.consumptionMethod = "TAKEAWAY";

        data = {
          status: OrderStatus.READY_FOR_PICKUP,
          readyForPickupAt: now,
        };

        break;

      case OrderStatus.FINISHED:
        where.OR = [
          {
            status: OrderStatus.OUT_FOR_DELIVERY,
            consumptionMethod: "DELIVERY",
          },
          {
            status: OrderStatus.READY_FOR_PICKUP,
            consumptionMethod: "TAKEAWAY",
          },
          {
            status: OrderStatus.IN_PREPARATION,
            consumptionMethod: {
              in: ["DINE_IN", "SCHEDULE_ORDER"],
            },
          },
        ];

        data = {
          status: OrderStatus.FINISHED,
          finishedAt: now,
        };

        break;

      case OrderStatus.CANCELED:
        if (cancelReason.length < 3 || cancelReason.length > 500) {
          return NextResponse.json(
            {
              error:
                "Informe um motivo de cancelamento entre 3 e 500 caracteres.",
            },
            { status: 400 },
          );
        }

        where.paymentMethod = "CASH_ON_DELIVERY";

        where.status = {
          in: [
            OrderStatus.PENDING,
            OrderStatus.ACCEPTED,
            OrderStatus.IN_PREPARATION,
          ],
        };

        data = {
          status: OrderStatus.CANCELED,
          canceledAt: now,
          cancelReason,
        };

        break;

      default:
        return NextResponse.json(
          { error: "Status inválido." },
          { status: 400 },
        );
    }

    const result = await db.$transaction(async (tx) => {
      const updated = await tx.order.updateMany({
        where,
        data,
      });

      if (updated.count === 0) {
        return null;
      }

      const order = await tx.order.findFirst({
        where: {
          id: orderId,
          restaurantId: restaurant.id,
        },

        select: {
          id: true,
          status: true,
          updatedAt: true,

          acceptedAt: true,
          preparationAt: true,
          outForDeliveryAt: true,
          readyForPickupAt: true,
          finishedAt: true,
          canceledAt: true,
          cancelReason: true,
        },
      });

      if (!order) {
        throw new Error("Pedido não encontrado após atualização.");
      }

      const notificationId = await enqueueWhatsappNotification(
        tx,
        order.id,
        order.status,
      );

      return {
        order,
        notificationId,
      };
    });

    if (!result) {
      return NextResponse.json(
        {
          error: "Pedido não encontrado ou alteração de status não permitida.",
        },
        { status: 409 },
      );
    }

    let whatsappStatus = "NOT_REQUIRED";

    if (result.notificationId) {
      whatsappStatus = "PENDING";

      try {
        const notification = await processWhatsappNotification(
          result.notificationId,
        );

        whatsappStatus = notification.status;
      } catch {
        whatsappStatus = "PROCESSING_ERROR";

        console.error(`Falha ao processar WhatsApp do pedido ${orderId}.`);
      }
    }

    return NextResponse.json({
      message: "Pedido atualizado com sucesso!",

      order: result.order,

      whatsappStatus,
    });
  } catch (error) {
    console.error("Erro ao atualizar pedido:", error);

    return NextResponse.json(
      { error: "Não foi possível atualizar o pedido." },
      { status: 500 },
    );
  }
}
