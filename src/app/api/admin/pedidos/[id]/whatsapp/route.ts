import { NextResponse } from "next/server";

import { authorizeAdmin, validateRequestOrigin } from "@/lib/admin-api";
import { db } from "@/lib/prisma";
import { processWhatsappNotification } from "@/lib/whatsapp-notifications";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, context: RouteContext) {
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

    const notificationId = body?.notificationId;

    if (
      typeof notificationId !== "string" ||
      notificationId.length === 0 ||
      notificationId.length > 100
    ) {
      return NextResponse.json(
        { error: "Informe a notificação que deseja processar." },
        { status: 400 },
      );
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

    const notification = await db.whatsappNotification.findFirst({
      where: {
        id: notificationId,

        orderId,

        order: {
          restaurantId: restaurant.id,
        },
      },

      select: {
        id: true,
        status: true,
      },
    });

    if (!notification) {
      return NextResponse.json(
        { error: "Notificação não encontrada." },
        { status: 404 },
      );
    }

    if (notification.status !== "PENDING" && notification.status !== "FAILED") {
      return NextResponse.json(
        {
          error: "Esta notificação não pode ser reenviada.",
        },
        { status: 409 },
      );
    }

    const result = await processWhatsappNotification(notification.id);

    if (!result.sent) {
      return NextResponse.json(
        {
          error: "Não foi possível enviar a notificação.",

          notificationStatus: result.status,
        },
        {
          status:
            result.status === "FAILED" || result.status === "UNKNOWN"
              ? 502
              : 409,
        },
      );
    }

    return NextResponse.json({
      message: "Notificação aceita pela API do WhatsApp!",

      notificationStatus: result.status,
    });
  } catch {
    console.error("Erro ao processar notificação do WhatsApp.");

    return NextResponse.json(
      {
        error: "Não foi possível processar a notificação.",
      },
      { status: 500 },
    );
  }
}
