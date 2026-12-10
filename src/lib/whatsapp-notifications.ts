import "server-only";

import { OrderStatus, Prisma, WhatsappNotificationEvent } from "@prisma/client";

import { db } from "@/lib/prisma";
import { sendWhatsappTemplate, WhatsappSendError } from "@/lib/whatsapp";

const MAX_ATTEMPTS = 3;

const notificationOrderSelect = {
  id: true,
  status: true,
  customerName: true,
  customerPhone: true,
  customerWhatsappOptIn: true,
  customerWhatsappOptInAt: true,
  total: true,
  deliveryFee: true,
  deliveryAddress: true,
  consumptionMethod: true,
  paymentMethod: true,
  observations: true,
  cancelReason: true,
  accessToken: true,

  restaurant: {
    select: {
      name: true,
      slug: true,
      deliveryAddress: true,
    },
  },

  orderProducts: {
    select: {
      quantity: true,
      price: true,

      product: {
        select: {
          name: true,
        },
      },
    },
  },
} satisfies Prisma.OrderSelect;

type NotificationOrder = Prisma.OrderGetPayload<{
  select: typeof notificationOrderSelect;
}>;

interface WhatsappTemplate {
  templateName: string;
  parameters: string[];
  trackingPath: string;
}

function formatCurrency(value: number) {
  return value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function getPaymentLabel(order: NotificationOrder) {
  switch (order.paymentMethod) {
    case "PIX":
      return "Pix";

    case "CARD":
      return "Cartão";

    case "CASH_ON_DELIVERY":
      return order.consumptionMethod === "DELIVERY"
        ? "Dinheiro na entrega"
        : "Dinheiro na retirada";

    default:
      return "Não informado";
  }
}

export function getWhatsappEvent(
  status: OrderStatus,
): WhatsappNotificationEvent | null {
  switch (status) {
    case OrderStatus.ACCEPTED:
      return WhatsappNotificationEvent.ORDER_ACCEPTED;

    case OrderStatus.OUT_FOR_DELIVERY:
      return WhatsappNotificationEvent.ORDER_OUT_FOR_DELIVERY;

    case OrderStatus.READY_FOR_PICKUP:
      return WhatsappNotificationEvent.ORDER_READY_FOR_PICKUP;

    case OrderStatus.CANCELED:
      return WhatsappNotificationEvent.ORDER_CANCELED;

    default:
      return null;
  }
}
function buildTemplate(
  order: NotificationOrder,
  event: WhatsappNotificationEvent,
): WhatsappTemplate {
  const trackingPath =
    `${encodeURIComponent(order.restaurant.slug)}/orders/` +
    encodeURIComponent(order.accessToken);

  const customerName = order.customerName.trim() || "Cliente";

  const firstName = customerName.split(/\s+/)[0];

  const orderNumber = String(order.id);

  switch (event) {
    case WhatsappNotificationEvent.ORDER_ACCEPTED: {
      const products = order.orderProducts
        .map((item) => {
          const total = (Math.round(item.price * 100) * item.quantity) / 100;

          return (
            `${item.quantity}x ${item.product.name}` +
            ` — ${formatCurrency(total)}`
          );
        })
        .join("; ");

      const subtotal =
        (Math.round(order.total * 100) - Math.round(order.deliveryFee * 100)) /
        100;

      const isDelivery = order.consumptionMethod === "DELIVERY";

      const address = isDelivery
        ? order.deliveryAddress || "Endereço não informado"
        : order.restaurant.deliveryAddress;

      return {
        templateName: "cliente_pedido_aceito",

        trackingPath,

        parameters: [
          firstName,
          orderNumber,
          products || "Consulte os itens no pedido",
          formatCurrency(subtotal),
          formatCurrency(order.deliveryFee),
          formatCurrency(order.total),
          customerName,
          order.customerPhone || "Não informado",
          getPaymentLabel(order),
          isDelivery ? "Entrega" : "Retirada na loja",
          address,
          order.observations || "Nenhuma",
        ],
      };
    }

    case WhatsappNotificationEvent.ORDER_OUT_FOR_DELIVERY:
      return {
        templateName: "cliente_pedido_saiu_entrega",

        trackingPath,

        parameters: [firstName, orderNumber],
      };

    case WhatsappNotificationEvent.ORDER_READY_FOR_PICKUP:
      return {
        templateName: "cliente_pedido_pronto_retirada",

        trackingPath,

        parameters: [firstName, orderNumber, order.restaurant.deliveryAddress],
      };

    case WhatsappNotificationEvent.ORDER_CANCELED:
      return {
        templateName: "cliente_pedido_cancelado",

        trackingPath,

        parameters: [
          firstName,
          orderNumber,
          order.cancelReason?.trim() ||
            "Entre em contato com o restaurante para mais informações.",
        ],
      };

    default:
      throw new WhatsappSendError("Evento de notificação inválido.");
  }
}

// Registra a notificação na mesma transação
// utilizada para atualizar o status do pedido.

export async function enqueueWhatsappNotification(
  tx: Prisma.TransactionClient,
  orderId: number,
  status: OrderStatus,
): Promise<string | null> {
  const event = getWhatsappEvent(status);

  if (!event) return null;

  const order = await tx.order.findUnique({
    where: {
      id: orderId,
    },

    select: {
      customerPhone: true,
      customerWhatsappOptIn: true,
      customerWhatsappOptInAt: true,
      consumptionMethod: true,
    },
  });

  if (
    !order ||
    !order.customerWhatsappOptIn ||
    !order.customerWhatsappOptInAt ||
    !order.customerPhone
  ) {
    return null;
  }

  if (
    order.consumptionMethod !== "DELIVERY" &&
    order.consumptionMethod !== "TAKEAWAY"
  ) {
    return null;
  }

  const phone = order.customerPhone.replace(/\D/g, "");

  if (!/^55[1-9]{2}9\d{8}$/.test(phone)) {
    return null;
  }

  const notification = await tx.whatsappNotification.upsert({
    where: {
      orderId_event: {
        orderId,
        event,
      },
    },

    update: {},

    create: {
      orderId,
      event,
      recipientPhone: phone,
      status: "PENDING",
    },

    select: {
      id: true,
    },
  });

  return notification.id;
}

function isNotificationCurrent(
  event: WhatsappNotificationEvent,
  status: OrderStatus,
) {
  switch (event) {
    case WhatsappNotificationEvent.ORDER_ACCEPTED:
      return (
        status === OrderStatus.ACCEPTED || status === OrderStatus.IN_PREPARATION
      );

    case WhatsappNotificationEvent.ORDER_OUT_FOR_DELIVERY:
      return status === OrderStatus.OUT_FOR_DELIVERY;

    case WhatsappNotificationEvent.ORDER_READY_FOR_PICKUP:
      return status === OrderStatus.READY_FOR_PICKUP;

    case WhatsappNotificationEvent.ORDER_CANCELED:
      return status === OrderStatus.CANCELED;

    default:
      return false;
  }
}

// Processa somente notificações pendentes
// ou falhas cujo envio não foi confirmado.

export async function processWhatsappNotification(notificationId: string) {
  if (process.env.WHATSAPP_ENABLED !== "true") {
    return {
      sent: false,
      status: "DISABLED",
    };
  }

  const notification = await db.whatsappNotification.findUnique({
    where: {
      id: notificationId,
    },

    include: {
      order: {
        select: notificationOrderSelect,
      },
    },
  });

  if (!notification) {
    return {
      sent: false,
      status: "NOT_FOUND",
    };
  }

  if (notification.status !== "PENDING" && notification.status !== "FAILED") {
    return {
      sent: false,
      status: notification.status,
    };
  }

  if (notification.attempts >= MAX_ATTEMPTS) {
    return {
      sent: false,
      status: "LIMIT_REACHED",
    };
  }

  const order = notification.order;

  if (
    !order.customerWhatsappOptIn ||
    !order.customerWhatsappOptInAt ||
    order.customerPhone?.replace(/\D/g, "") !== notification.recipientPhone
  ) {
    return {
      sent: false,
      status: "NOT_AUTHORIZED",
    };
  }

  if (!isNotificationCurrent(notification.event, order.status)) {
    return {
      sent: false,
      status: "OBSOLETE",
    };
  }

  // Impede que duas requisições processem
  // simultaneamente a mesma notificação.

  const claimed = await db.whatsappNotification.updateMany({
    where: {
      id: notification.id,

      status: {
        in: ["PENDING", "FAILED"],
      },

      attempts: {
        lt: MAX_ATTEMPTS,
      },

      order: {
        customerWhatsappOptIn: true,
        customerWhatsappOptInAt: {
          not: null,
        },
        customerPhone: order.customerPhone,
        status: order.status,
      },
    },

    data: {
      status: "PROCESSING",

      attempts: {
        increment: 1,
      },

      lastAttemptAt: new Date(),

      lastError: null,
    },
  });

  if (claimed.count !== 1) {
    return {
      sent: false,
      status: "NOT_CLAIMED",
    };
  }

  let providerMessageId: string;

  try {
    const template = buildTemplate(order, notification.event);

    providerMessageId = await sendWhatsappTemplate({
      recipientPhone: notification.recipientPhone,

      ...template,
    });
  } catch (error) {
    const uncertain =
      error instanceof WhatsappSendError ? error.uncertain : true;

    const status = uncertain ? "UNKNOWN" : "FAILED";

    const message =
      error instanceof WhatsappSendError
        ? error.message
        : "Erro inesperado no processamento.";

    await db.whatsappNotification.updateMany({
      where: {
        id: notification.id,
        status: "PROCESSING",
      },

      data: {
        status,

        lastError: message.slice(0, 1000),
      },
    });

    return {
      sent: false,
      status,
    };
  }

  // A Meta aceitou a mensagem.
  // Isso ainda não confirma a entrega ao destinatário.

  await db.whatsappNotification.updateMany({
    where: {
      id: notification.id,
      status: "PROCESSING",
    },

    data: {
      status: "SENT",

      providerMessageId,

      sentAt: new Date(),

      lastError: null,
    },
  });

  return {
    sent: true,
    status: "SENT",
  };
}
