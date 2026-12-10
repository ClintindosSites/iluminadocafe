import { NextResponse } from "next/server";
import { z } from "zod";

import {
  DeliveryAddressError,
  deliveryAddressSchema,
  validateDeliveryAddress,
} from "@/lib/delivery/address";
import { calculateDelivery } from "@/lib/delivery/calculate";
import { db } from "@/lib/prisma";

export const runtime = "nodejs";

const requestSchema = z.object({
  slug: z.string().trim().min(1).max(120),
  address: deliveryAddressSchema,
});

export async function POST(request: Request) {
  try {
    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        {
          error: "Dados da solicitação inválidos.",
        },
        {
          status: 400,
        },
      );
    }

    const parsed = requestSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Informe o restaurante e o endereço completo de entrega.",
          details: parsed.error.flatten(),
        },
        {
          status: 400,
        },
      );
    }

    const { slug, address } = parsed.data;

    const restaurant = await db.restaurant.findUnique({
      where: {
        slug,
      },
      include: {
        deliveryFeeRanges: {
          orderBy: {
            minDistanceKm: "asc",
          },
        },
        deliveryAreas: {
          where: {
            isActive: true,
          },
        },
      },
    });

    if (!restaurant) {
      return NextResponse.json(
        {
          error: "Restaurante não encontrado.",
        },
        {
          status: 404,
        },
      );
    }

    if (!restaurant.deliveryEnabled) {
      return NextResponse.json(
        {
          error: "Este restaurante não está realizando entregas.",
        },
        {
          status: 400,
        },
      );
    }

    const validatedAddress = await validateDeliveryAddress(address);

    const result = await calculateDelivery(restaurant, validatedAddress);

    return NextResponse.json(result, {
      headers: {
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof DeliveryAddressError) {
      return NextResponse.json(
        {
          error: error.message,
        },
        {
          status: 400,
        },
      );
    }

    console.error("Erro ao calcular entrega:", error);

    return NextResponse.json(
      {
        error: "Não foi possível calcular a entrega. Tente novamente.",
      },
      {
        status: 500,
      },
    );
  }
}
