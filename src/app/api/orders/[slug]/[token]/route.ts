import { NextResponse } from "next/server";

import { isValidOrderToken } from "@/lib/order-history";
import { db } from "@/lib/prisma";

export const runtime = "nodejs";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{
    slug: string;
    token: string;
  }>;
}

const headers = {
  "Cache-Control": "private, no-store, max-age=0",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { slug, token } = await context.params;

    if (!isValidOrderToken(token)) {
      return NextResponse.json(
        { error: "Pedido não encontrado." },
        { status: 404, headers },
      );
    }

    const order = await db.order.findFirst({
      where: {
        accessToken: token,

        restaurant: {
          slug,
        },
      },

      select: {
        id: true,
        status: true,
        total: true,
        deliveryFee: true,
        consumptionMethod: true,
        paymentMethod: true,
        createdAt: true,
        updatedAt: true,

        canceledAt: true,
        cancelReason: true,

        restaurant: {
          select: {
            name: true,
            slug: true,
            whatsappPhone: true,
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
              },
            },
          },
        },
      },
    });

    if (!order) {
      return NextResponse.json(
        { error: "Pedido não encontrado." },
        { status: 404, headers },
      );
    }

    return NextResponse.json({ order }, { headers });
  } catch {
    console.error("Erro ao consultar acompanhamento do pedido.");

    return NextResponse.json(
      { error: "Não foi possível consultar o pedido." },
      { status: 500, headers },
    );
  }
}
