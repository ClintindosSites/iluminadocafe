"use server";

import { MercadoPagoConfig, Preference } from "mercadopago";

import { db } from "@/lib/prisma";

interface CreateCheckoutInput {
  orderId: number;
  orderAccessToken: string;
  slug: string;
}

export async function createMercadoPagoCheckout({
  orderId,
  orderAccessToken,
  slug,
}: CreateCheckoutInput) {
  const accessToken = process.env.MP_ACCESS_TOKEN;

  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");

  if (!accessToken || !appUrl) {
    throw new Error("Mercado Pago não configurado.");
  }

  if (
    !Number.isSafeInteger(orderId) ||
    orderId <= 0 ||
    typeof orderAccessToken !== "string" ||
    !orderAccessToken
  ) {
    throw new Error("Pedido inválido.");
  }

  const order = await db.order.findFirst({
    where: {
      id: orderId,

      accessToken: orderAccessToken,

      restaurant: {
        slug,
      },
    },

    include: {
      restaurant: {
        select: {
          slug: true,
        },
      },

      orderProducts: {
        include: {
          product: {
            select: {
              id: true,
              name: true,
              imageUrl: true,
            },
          },
        },
      },
    },
  });

  if (!order) {
    throw new Error("Pedido não encontrado.");
  }

  if (
    order.status !== "PENDING" ||
    !["PIX", "CARD"].includes(order.paymentMethod ?? "")
  ) {
    throw new Error("Pedido não está disponível para pagamento online.");
  }

  if (!order.orderProducts.length) {
    throw new Error("O pedido não possui produtos.");
  }

  const totalInCents = Math.round(order.total * 100);

  const itemsTotalInCents = order.orderProducts.reduce(
    (sum, item) => sum + Math.round(item.price * 100) * item.quantity,
    0,
  );

  const deliveryFeeInCents = Math.round(order.deliveryFee * 100);

  if (!Number.isSafeInteger(deliveryFeeInCents) || deliveryFeeInCents < 0) {
    throw new Error("Taxa de entrega inválida.");
  }

  if (order.consumptionMethod !== "DELIVERY" && deliveryFeeInCents !== 0) {
    throw new Error("Taxa de entrega incompatível com o pedido.");
  }

  const expectedTotalInCents = itemsTotalInCents + deliveryFeeInCents;

  if (
    totalInCents !== expectedTotalInCents ||
    totalInCents <= 0 ||
    !Number.isSafeInteger(totalInCents)
  ) {
    throw new Error("O total do pedido não confere.");
  }

  const client = new MercadoPagoConfig({
    accessToken,
  });

  const preference = new Preference(client);

  // Reutiliza o checkout existente.

  if (order.mercadoPagoPreferenceId) {
    const existing = await preference.get({
      preferenceId: order.mercadoPagoPreferenceId,
    });

    if (existing.init_point) {
      return {
        checkoutUrl: existing.init_point,
        preferenceId: order.mercadoPagoPreferenceId,
      };
    }

    throw new Error("Não foi possível recuperar o checkout existente.");
  }

  const items = order.orderProducts.map((item) => ({
    id: item.product.id,

    title: item.product.name,

    quantity: item.quantity,

    currency_id: "BRL",

    unit_price: Math.round(item.price * 100) / 100,
  }));

  if (order.consumptionMethod === "DELIVERY" && deliveryFeeInCents > 0) {
    items.push({
      id: `delivery-${order.id}`,

      title: "Taxa de entrega",

      quantity: 1,

      currency_id: "BRL",

      unit_price: deliveryFeeInCents / 100,
    });
  }

  // Retorno ao histórico do restaurante.
  // O pedido já estará salvo no navegador.

  const ordersUrl = `${appUrl}/${encodeURIComponent(order.restaurant.slug)}/orders`;

  const result = await preference.create({
    body: {
      items,

      external_reference: String(order.id),

      back_urls: {
        success: ordersUrl,

        failure: ordersUrl,

        pending: ordersUrl,
      },

      auto_return: "approved",

      notification_url: `${appUrl}/api/webhooks/mercado-pago`,
    },
  });

  if (!result.id || !result.init_point) {
    throw new Error("Não foi possível gerar o checkout.");
  }

  await db.order.update({
    where: {
      id: order.id,
    },

    data: {
      mercadoPagoPreferenceId: result.id,
    },
  });

  return {
    checkoutUrl: result.init_point,
    preferenceId: result.id,
  };
}
