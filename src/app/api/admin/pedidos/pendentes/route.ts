import { NextResponse } from "next/server";

import { authorizeAdmin } from "@/lib/admin-api";
import { db } from "@/lib/prisma";

export const runtime = "nodejs";

export const dynamic = "force-dynamic";

const headers = {
  "Cache-Control": "private, no-store, max-age=0",
};

export async function GET() {
  try {
    const unauthorized = await authorizeAdmin();

    if (unauthorized) {
      return unauthorized;
    }

    const restaurant = await db.restaurant.findFirst({
      select: {
        id: true,
      },
    });

    if (!restaurant) {
      return NextResponse.json(
        { error: "Restaurante não encontrado." },
        { status: 404, headers },
      );
    }

    const count = await db.order.count({
      where: {
        restaurantId: restaurant.id,

        OR: [
          {
            status: "PAYMENT_CONFIRMED",
          },

          {
            status: "PENDING",
            paymentMethod: "CASH_ON_DELIVERY",
          },
        ],
      },
    });

    return NextResponse.json({ count }, { headers });
  } catch {
    console.error("Erro ao consultar pedidos pendentes.");

    return NextResponse.json(
      { error: "Não foi possível consultar os novos pedidos." },
      { status: 500, headers },
    );
  }
}
