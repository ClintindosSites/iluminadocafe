import { DeliveryPricingMethod } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";

import { authorizeAdmin, validateRequestOrigin } from "@/lib/admin-api";
import { normalizeLocation } from "@/lib/delivery/normalize";
import { db } from "@/lib/prisma";

export const runtime = "nodejs";

const rangeSchema = z.object({
  minDistanceKm: z.number().finite().min(0).max(100),
  maxDistanceKm: z.number().finite().positive().max(100),
  fee: z.number().finite().min(0).max(10000),
});

const areaSchema = z.object({
  neighborhood: z.string().trim().min(1).max(150),
  city: z.string().trim().min(1).max(150),

  state: z
    .string()
    .trim()
    .toUpperCase()
    .regex(
      /^(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)$/,
      "Estado inválido.",
    ),

  estimatedDistanceKm: z.number().finite().min(0).max(100),
  fee: z.number().finite().min(0).max(10000),
  isActive: z.boolean(),
});

const settingsSchema = z.object({
  deliveryEnabled: z.boolean(),

  deliveryAddress: z.string().trim().min(1).max(300),

  deliveryMaxDistanceKm: z.number().finite().positive().max(100),

  deliveryPricingMethod: z.nativeEnum(DeliveryPricingMethod),

  deliveryFixedFee: z.number().finite().min(0).max(10000),

  ranges: z.array(rangeSchema).max(30),

  areas: z.array(areaSchema).max(500),
});

type DeliverySettings = z.infer<typeof settingsSchema>;

const restaurantInclude = {
  deliveryFeeRanges: {
    orderBy: {
      minDistanceKm: "asc" as const,
    },
  },

  deliveryAreas: {
    orderBy: [{ city: "asc" as const }, { neighborhood: "asc" as const }],
  },
};

function validateSettings(settings: DeliverySettings) {
  const ranges = [...settings.ranges].sort(
    (a, b) => a.minDistanceKm - b.minDistanceKm,
  );

  for (const range of ranges) {
    if (range.maxDistanceKm <= range.minDistanceKm) {
      return "A distância final deve ser maior que a inicial.";
    }
  }

  if (settings.deliveryPricingMethod === DeliveryPricingMethod.BY_DISTANCE) {
    if (!ranges.length) {
      return "Cadastre pelo menos uma faixa de entrega.";
    }

    if (ranges[0].minDistanceKm !== 0) {
      return "A primeira faixa deve começar em 0 km.";
    }

    for (let i = 1; i < ranges.length; i++) {
      if (ranges[i - 1].maxDistanceKm !== ranges[i].minDistanceKm) {
        return "As faixas não podem ter intervalos ou sobreposições.";
      }
    }

    if (
      ranges[ranges.length - 1].maxDistanceKm !== settings.deliveryMaxDistanceKm
    ) {
      return "A última faixa deve terminar no limite máximo de entrega.";
    }

    if (settings.deliveryEnabled && !process.env.GOOGLE_MAPS_API_KEY?.trim()) {
      return "Configure a Google Routes API antes de ativar a cobrança por distância.";
    }
  }

  const areaKeys = new Set<string>();

  for (const area of settings.areas) {
    const key = JSON.stringify([
      normalizeLocation(area.neighborhood),
      normalizeLocation(area.city),
      area.state,
    ]);

    if (areaKeys.has(key)) {
      return `A região ${area.neighborhood}, ${area.city} - ${area.state} está duplicada.`;
    }

    areaKeys.add(key);
  }

  if (
    settings.deliveryEnabled &&
    settings.deliveryPricingMethod !== DeliveryPricingMethod.BY_DISTANCE
  ) {
    const hasAvailableArea = settings.areas.some(
      (area) =>
        area.isActive &&
        area.estimatedDistanceKm <= settings.deliveryMaxDistanceKm,
    );

    if (!hasAvailableArea) {
      return "Cadastre pelo menos uma região ativa dentro do limite de entrega.";
    }
  }

  return null;
}

export async function GET() {
  const unauthorized = await authorizeAdmin();

  if (unauthorized) return unauthorized;

  try {
    const restaurant = await db.restaurant.findFirst({
      include: restaurantInclude,
    });

    if (!restaurant) {
      return NextResponse.json(
        { error: "Restaurante não encontrado." },
        { status: 404 },
      );
    }

    return NextResponse.json(
      {
        settings: {
          deliveryEnabled: restaurant.deliveryEnabled,
          deliveryAddress: restaurant.deliveryAddress,
          deliveryMaxDistanceKm: restaurant.deliveryMaxDistanceKm,

          deliveryPricingMethod: restaurant.deliveryPricingMethod,

          deliveryFixedFee: restaurant.deliveryFixedFee,

          ranges: restaurant.deliveryFeeRanges,
          areas: restaurant.deliveryAreas,
        },

        googleMapsConfigured: Boolean(process.env.GOOGLE_MAPS_API_KEY?.trim()),
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  } catch (error) {
    console.error("Erro ao carregar entregas:", error);

    return NextResponse.json(
      { error: "Não foi possível carregar as entregas." },
      { status: 500 },
    );
  }
}

export async function PUT(request: Request) {
  const unauthorized = await authorizeAdmin();

  if (unauthorized) return unauthorized;

  if (!validateRequestOrigin(request)) {
    return NextResponse.json(
      { error: "Origem da requisição inválida." },
      { status: 403 },
    );
  }

  try {
    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Dados da solicitação inválidos." },
        { status: 400 },
      );
    }

    const parsed = settingsSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Confira os campos das configurações de entrega.",
          details: parsed.error.flatten(),
        },
        { status: 400 },
      );
    }

    const settings = parsed.data;

    const validationError = validateSettings(settings);

    if (validationError) {
      return NextResponse.json({ error: validationError }, { status: 400 });
    }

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

    const updated = await db.$transaction(async (tx) => {
      await tx.restaurant.update({
        where: {
          id: restaurant.id,
        },

        data: {
          deliveryEnabled: settings.deliveryEnabled,
          deliveryAddress: settings.deliveryAddress,

          deliveryMaxDistanceKm: settings.deliveryMaxDistanceKm,

          deliveryPricingMethod: settings.deliveryPricingMethod,

          deliveryFixedFee: Math.round(settings.deliveryFixedFee * 100) / 100,
        },
      });

      // Salvar faixas de quilometragem.

      await tx.deliveryFeeRange.deleteMany({
        where: {
          restaurantId: restaurant.id,
        },
      });

      if (settings.ranges.length > 0) {
        await tx.deliveryFeeRange.createMany({
          data: settings.ranges.map((range) => ({
            restaurantId: restaurant.id,
            minDistanceKm: range.minDistanceKm,
            maxDistanceKm: range.maxDistanceKm,
            fee: Math.round(range.fee * 100) / 100,
          })),
        });
      }

      // Salvar regiões de entrega.

      await tx.deliveryArea.deleteMany({
        where: {
          restaurantId: restaurant.id,
        },
      });

      if (settings.areas.length > 0) {
        await tx.deliveryArea.createMany({
          data: settings.areas.map((area) => ({
            restaurantId: restaurant.id,

            neighborhood: area.neighborhood,
            city: area.city,
            state: area.state,

            neighborhoodKey: normalizeLocation(area.neighborhood),

            cityKey: normalizeLocation(area.city),

            estimatedDistanceKm: area.estimatedDistanceKm,

            fee: Math.round(area.fee * 100) / 100,

            isActive: area.isActive,
          })),
        });
      }

      return tx.restaurant.findUniqueOrThrow({
        where: {
          id: restaurant.id,
        },

        include: restaurantInclude,
      });
    });

    return NextResponse.json({
      message: "Configurações de entrega salvas!",

      settings: {
        deliveryEnabled: updated.deliveryEnabled,
        deliveryAddress: updated.deliveryAddress,

        deliveryMaxDistanceKm: updated.deliveryMaxDistanceKm,

        deliveryPricingMethod: updated.deliveryPricingMethod,

        deliveryFixedFee: updated.deliveryFixedFee,

        ranges: updated.deliveryFeeRanges,
        areas: updated.deliveryAreas,
      },

      googleMapsConfigured: Boolean(process.env.GOOGLE_MAPS_API_KEY?.trim()),
    });
  } catch (error) {
    console.error("Erro ao salvar entregas:", error);

    return NextResponse.json(
      {
        error: "Não foi possível salvar as configurações.",
      },
      { status: 500 },
    );
  }
}
