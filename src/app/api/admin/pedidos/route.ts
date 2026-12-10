import { NextResponse } from "next/server";

import { authorizeAdmin } from "@/lib/admin-api";
import { db } from "@/lib/prisma";

export const runtime = "nodejs";

export async function GET() {
  const unauthorized = await authorizeAdmin();

  if (unauthorized) return unauthorized;

  try {
    const restaurant = await db.restaurant.findFirst({
      select: { id: true },
    });

    if (!restaurant) {
      return NextResponse.json(
        { error: "Restaurante não encontrado." },
        { status: 404 },
      );
    }

    const orders = await db.order.findMany({
      where: {
        restaurantId: restaurant.id,
      },

      select: {
        id: true,
        total: true,
        status: true,

        customerName: true,
        customerCpf: true,
        customerPhone: true,

        consumptionMethod: true,
        paymentMethod: true,

        deliveryAddress: true,
        deliveryZipCode: true,
        deliveryStreet: true,
        deliveryNumber: true,
        deliveryNeighborhood: true,
        deliveryCity: true,
        deliveryState: true,
        deliveryComplement: true,
        deliveryReference: true,

        deliveryDistanceKm: true,
        deliveryFee: true,
        deliveryPricingMethod: true,

        observations: true,
        scheduledAt: true,

        createdAt: true,
        updatedAt: true,

        acceptedAt: true,
        preparationAt: true,
        outForDeliveryAt: true,
        readyForPickupAt: true,
        finishedAt: true,
        canceledAt: true,
        cancelReason: true,

        customerWhatsappOptIn: true,
        customerWhatsappOptInAt: true,

        whatsappNotifications: {
          select: {
            id: true,
            event: true,
            status: true,
            attempts: true,
            lastError: true,
            lastAttemptAt: true,
            sentAt: true,
            deliveredAt: true,
            createdAt: true,
            updatedAt: true,
          },

          orderBy: {
            createdAt: "asc",
          },
        },

        orderProducts: {
          select: {
            id: true,
            quantity: true,
            price: true,

            product: {
              select: {
                name: true,
                imageUrl: true,
              },
            },
          },
        },
      },

      orderBy: {
        createdAt: "desc",
      },
    });

    return NextResponse.json(
      {
        orders,
        whatsappEnabled: process.env.WHATSAPP_ENABLED === "true",
      },
      {
        headers: {
          "Cache-Control": "private, no-store",
        },
      },
    );
  } catch (error) {
    console.error("Erro ao listar pedidos:", error);

    return NextResponse.json(
      { error: "Não foi possível carregar os pedidos." },
      { status: 500 },
    );
  }
}
