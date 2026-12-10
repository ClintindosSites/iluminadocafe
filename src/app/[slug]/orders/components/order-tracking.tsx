"use client";

import {
  CheckCircle2,
  ChefHat,
  Clock,
  Copy,
  MessageCircle,
  Package,
  RefreshCw,
  ShoppingBag,
  Truck,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { saveOrder } from "@/lib/order-history";

interface TrackingOrder {
  id: number;
  status: string;
  total: number;
  deliveryFee: number;
  consumptionMethod: string;
  paymentMethod: string | null;
  createdAt: string;
  updatedAt: string;

  canceledAt: string | null;
  cancelReason: string | null;

  restaurant: {
    name: string;
    slug: string;
    whatsappPhone: string | null;
  };

  orderProducts: {
    id: string;
    quantity: number;
    price: number;

    product: {
      name: string;
    };
  }[];
}

interface OrderTrackingProps {
  slug: string;
  token: string;
}

const currency = (value: number) =>
  value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });

function getStatusInformation(order: TrackingOrder) {
  switch (order.status) {
    case "PENDING":
      return order.paymentMethod === "CASH_ON_DELIVERY"
        ? {
            title: "Aguardando aceitação",
            description: "Seu pedido foi enviado ao restaurante.",
            icon: Clock,
            color: "text-amber-600",
          }
        : {
            title: "Aguardando pagamento",
            description: "Estamos aguardando a confirmação do pagamento.",
            icon: Clock,
            color: "text-amber-600",
          };

    case "PAYMENT_CONFIRMED":
      return {
        title: "Pagamento confirmado!",
        description: "Aguarde o restaurante aceitar seu pedido.",
        icon: CheckCircle2,
        color: "text-green-600",
      };

    case "ACCEPTED":
      return {
        title: "Seu pedido foi aceito!",
        description:
          "O restaurante confirmou seu pedido. Em breve iniciaremos a preparação.",
        icon: CheckCircle2,
        color: "text-green-600",
      };

    case "IN_PREPARATION":
      return {
        title: "Seu pedido está em preparação!",
        description: "Estamos preparando seus produtos com carinho.",
        icon: ChefHat,
        color: "text-amber-600",
      };

    case "OUT_FOR_DELIVERY":
      return {
        title: "Seu pedido saiu para entrega!",
        description: "Seu pedido está a caminho do endereço informado.",
        icon: Truck,
        color: "text-blue-600",
      };

    case "READY_FOR_PICKUP":
      return {
        title: "Seu pedido está pronto!",
        description: "Você já pode retirar seu pedido no restaurante.",
        icon: ShoppingBag,
        color: "text-green-600",
      };

    case "FINISHED":
      return {
        title:
          order.consumptionMethod === "DELIVERY"
            ? "Pedido entregue!"
            : order.consumptionMethod === "TAKEAWAY"
              ? "Pedido retirado!"
              : "Pedido finalizado!",
        description: "Obrigado pela preferência! Esperamos você novamente.",
        icon: CheckCircle2,
        color: "text-green-600",
      };

    case "CANCELED":
      return {
        title: "Seu pedido foi cancelado",
        description:
          "O restaurante cancelou seu pedido. Pedimos desculpas pelo transtorno.",
        icon: XCircle,
        color: "text-red-600",
      };

    case "PAYMENT_FAILED":
      return {
        title: "Pagamento não confirmado",
        description:
          "Entre em contato com o restaurante antes de realizar outro pedido.",
        icon: XCircle,
        color: "text-red-600",
      };

    default:
      return {
        title: "Pedido registrado",
        description: "Acompanhe as próximas atualizações.",
        icon: Package,
        color: "text-gray-600",
      };
  }
}
function getPaymentLabel(order: TrackingOrder) {
  if (order.paymentMethod === "CASH_ON_DELIVERY") {
    return order.consumptionMethod === "DELIVERY"
      ? "Dinheiro na entrega"
      : "Dinheiro na retirada";
  }

  if (order.paymentMethod === "PIX") return "Pix";

  if (order.paymentMethod === "CARD") return "Cartão";

  return "Não informado";
}

function getWhatsAppLink(order: TrackingOrder) {
  const phone = order.restaurant.whatsappPhone?.replace(/\D/g, "") ?? "";

  if (!/^55[1-9]{2}\d{8,9}$/.test(phone)) {
    return null;
  }

  const message = `Olá! Gostaria de informações sobre meu pedido #${order.id}.`;

  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

export default function OrderTracking({ slug, token }: OrderTrackingProps) {
  const [order, setOrder] = useState<TrackingOrder | null>(null);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState("");

  const [copyMessage, setCopyMessage] = useState("");

  const [storageWarning, setStorageWarning] = useState(false);

  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let active = true;

    let inFlight = false;

    const controller = new AbortController();

    async function loadOrder() {
      if (!active || inFlight) return;

      inFlight = true;

      try {
        const response = await fetch(
          `/api/orders/${encodeURIComponent(slug)}/${encodeURIComponent(token)}`,
          {
            cache: "no-store",
            signal: AbortSignal.any([
              controller.signal,
              AbortSignal.timeout(15000),
            ]),
          },
        );

        const data = await response.json();

        if (!active) return;

        if (!response.ok) {
          if (response.status === 404) {
            setOrder(null);
          }

          throw new Error(data.error || "Não foi possível consultar o pedido.");
        }

        setOrder(data.order);

        setError("");

        const saved = saveOrder(slug, {
          id: data.order.id,
          accessToken: token,
        });

        setStorageWarning(!saved);
      } catch (err) {
        if (!active) return;

        setError(
          err instanceof Error
            ? err.message
            : "Não foi possível atualizar o pedido.",
        );
      } finally {
        inFlight = false;

        if (active) {
          setLoading(false);
        }
      }
    }

    void loadOrder();

    const interval = setInterval(loadOrder, 10000);

    return () => {
      active = false;

      controller.abort();

      clearInterval(interval);
    };
  }, [slug, token, refresh]);

  async function copyOrderLink() {
    try {
      const url = new URL(
        `/${encodeURIComponent(slug)}/orders/${encodeURIComponent(token)}`,
        window.location.origin,
      );

      await navigator.clipboard.writeText(url.toString());

      setCopyMessage("Link copiado com sucesso!");
    } catch {
      setCopyMessage("Não foi possível copiar. Copie o endereço do navegador.");
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3">
        <RefreshCw className="animate-spin text-red-700" />

        <p className="text-sm text-gray-500">Consultando seu pedido...</p>
      </div>
    );
  }

  if (!order) {
    return (
      <main className="mx-auto max-w-lg space-y-5 p-6 text-center">
        <Package className="mx-auto h-12 w-12 text-gray-400" />

        <h1 className="text-xl font-bold">
          Não foi possível visualizar o pedido
        </h1>

        <p className="text-sm text-gray-600">
          {error || "Confira o link de acompanhamento."}
        </p>

        <button
          type="button"
          onClick={() => setRefresh((value) => value + 1)}
          className="w-full rounded-xl bg-red-700 p-3 font-semibold text-white"
        >
          Tentar novamente
        </button>

        <Link
          href={`/${slug}/orders`}
          className="block rounded-xl border p-3 text-sm font-semibold"
        >
          Meus pedidos
        </Link>
      </main>
    );
  }

  const status = getStatusInformation(order);

  const StatusIcon = status.icon;

  const isCash = order.paymentMethod === "CASH_ON_DELIVERY";

  const isDelivery = order.consumptionMethod === "DELIVERY";

  const isCanceled = order.status === "CANCELED";

  const failed = order.status === "PAYMENT_FAILED" || isCanceled;

  const steps = [
    {
      status: "PENDING",
      label: "Pedido registrado",
    },

    ...(!isCash
      ? [
          {
            status: "PAYMENT_CONFIRMED",
            label: "Pagamento confirmado",
          },
        ]
      : []),

    {
      status: "ACCEPTED",
      label: "Pedido aceito",
    },

    {
      status: "IN_PREPARATION",
      label: "Em preparação",
    },

    ...(isDelivery
      ? [
          {
            status: "OUT_FOR_DELIVERY",
            label: "Saiu para entrega",
          },
        ]
      : order.consumptionMethod === "TAKEAWAY"
        ? [
            {
              status: "READY_FOR_PICKUP",
              label: "Pronto para retirada",
            },
          ]
        : []),

    {
      status: "FINISHED",
      label: isDelivery
        ? "Pedido entregue"
        : order.consumptionMethod === "TAKEAWAY"
          ? "Pedido retirado"
          : "Pedido finalizado",
    },
  ];

  const currentStep = Math.max(
    0,
    steps.findIndex((step) => step.status === order.status),
  );
  const subtotal =
    order.orderProducts.reduce(
      (sum, item) => sum + Math.round(item.price * 100) * item.quantity,
      0,
    ) / 100;

  const whatsappLink = getWhatsAppLink(order);

  return (
    <main className="min-h-screen bg-gray-50 pb-10">
      <header className="bg-red-800 px-5 py-8 text-center text-white">
        <h1 className="text-2xl font-bold">{order.restaurant.name}</h1>

        <p className="mt-2 text-sm text-red-100">Acompanhe seu pedido</p>
      </header>

      <div className="mx-auto max-w-lg space-y-4 px-4 pt-5">
        <section className="rounded-2xl border bg-white p-6 text-center shadow-sm">
          <p className="text-sm font-medium text-gray-500">
            Pedido #{order.id}
          </p>

          <StatusIcon className={`mx-auto my-5 h-14 w-14 ${status.color}`} />

          <h2 className="text-xl font-bold text-gray-900">{status.title}</h2>

          <p className="mt-2 text-sm text-gray-500">{status.description}</p>

          <p className="mt-4 text-xs text-gray-400">
            {new Date(order.createdAt).toLocaleString("pt-BR", {
              timeZone: "America/Sao_Paulo",
            })}
          </p>
        </section>

        {isCanceled && (
          <section
            role="status"
            className="space-y-3 rounded-2xl border border-red-200 bg-red-50 p-5 shadow-sm"
          >
            <div className="flex items-center gap-2 text-red-800">
              <XCircle className="h-5 w-5 shrink-0" />

              <h3 className="font-semibold">Motivo do cancelamento</h3>
            </div>

            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-red-800">
              {order.cancelReason?.trim() ||
                "O restaurante não informou o motivo do cancelamento."}
            </p>

            {order.canceledAt && (
              <p className="border-t border-red-200 pt-3 text-xs text-red-700">
                Cancelado em:{" "}
                {new Date(order.canceledAt).toLocaleString("pt-BR", {
                  timeZone: "America/Sao_Paulo",
                })}
              </p>
            )}

            <p className="text-xs leading-relaxed text-red-700">
              Em caso de dúvidas, entre em contato com o restaurante.
            </p>
          </section>
        )}

        {error && (
          <p
            role="alert"
            className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800"
          >
            Não foi possível atualizar agora. Exibindo a última informação
            disponível.
          </p>
        )}

        {storageWarning && (
          <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
            Seu navegador não permitiu salvar o histórico. Copie o link para
            acompanhar o pedido depois.
          </p>
        )}

        {!failed && (
          <section className="rounded-2xl border bg-white p-5 shadow-sm">
            <h3 className="mb-5 font-bold text-gray-900">
              Andamento do pedido
            </h3>

            <div className="space-y-5">
              {steps.map((step, index) => {
                const completed =
                  index < currentStep ||
                  (order.status === "FINISHED" && index === currentStep);

                const current =
                  index === currentStep && order.status !== "FINISHED";

                return (
                  <div key={step.status} className="flex items-center gap-3">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                        completed
                          ? "bg-green-100 text-green-700"
                          : current
                            ? "bg-amber-100 text-amber-700"
                            : "bg-gray-100 text-gray-400"
                      }`}
                    >
                      {completed ? (
                        <CheckCircle2 size={20} />
                      ) : current ? (
                        <Clock size={20} />
                      ) : (
                        <span className="text-sm">{index + 1}</span>
                      )}
                    </div>

                    <span
                      className={`text-sm font-medium ${
                        completed || current ? "text-gray-800" : "text-gray-400"
                      }`}
                    >
                      {step.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        )}
        <section className="space-y-4 rounded-2xl border bg-white p-5 shadow-sm">
          <h3 className="font-bold text-gray-900">Resumo do pedido</h3>

          {order.orderProducts.map((item) => (
            <div key={item.id} className="flex justify-between gap-3 text-sm">
              <span className="text-gray-700">
                {item.quantity}x {item.product.name}
              </span>

              <span className="shrink-0 font-medium">
                {currency((Math.round(item.price * 100) * item.quantity) / 100)}
              </span>
            </div>
          ))}

          <div className="space-y-3 border-t pt-4">
            <div className="flex justify-between text-sm text-gray-600">
              <span>Subtotal</span>
              <span>{currency(subtotal)}</span>
            </div>

            {isDelivery && (
              <div className="flex justify-between text-sm text-gray-600">
                <span>Taxa de entrega</span>

                <span>
                  {order.deliveryFee === 0
                    ? "Grátis"
                    : currency(order.deliveryFee)}
                </span>
              </div>
            )}

            <div className="flex items-center justify-between border-t pt-3">
              <span className="font-semibold">Total</span>

              <span className="text-xl font-bold text-red-700">
                {currency(order.total)}
              </span>
            </div>
          </div>
        </section>

        <section className="space-y-3 rounded-2xl border bg-white p-5 shadow-sm">
          <div className="flex items-center gap-3">
            {isDelivery ? (
              <Truck className="text-red-700" />
            ) : (
              <ShoppingBag className="text-red-700" />
            )}

            <p className="font-semibold">
              {isDelivery
                ? "Entrega em domicílio"
                : order.consumptionMethod === "TAKEAWAY"
                  ? "Retirada na loja"
                  : "Pedido presencial ou agendado"}
            </p>
          </div>

          <p className="text-sm text-gray-600">
            Pagamento escolhido: {getPaymentLabel(order)}
          </p>

          {isCash && !isCanceled && (
            <p className="text-xs text-amber-700">
              Pagamento presencial, sem confirmação financeira automática.
            </p>
          )}

          {isCash && isCanceled && (
            <p className="rounded-lg bg-red-50 p-3 text-xs font-medium text-red-700">
              Pedido cancelado. Não realize o pagamento deste pedido.
            </p>
          )}
        </section>

        {whatsappLink && (
          <a
            href={whatsappLink}
            target="_blank"
            rel="noopener noreferrer"
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-green-200 bg-green-50 p-4 text-sm font-semibold text-green-700"
          >
            <MessageCircle size={20} />
            Falar com o restaurante
          </a>
        )}

        <button
          type="button"
          onClick={copyOrderLink}
          className="flex w-full items-center justify-center gap-2 rounded-xl border bg-white p-4 text-sm font-semibold"
        >
          <Copy size={18} />
          Copiar link do pedido
        </button>

        {copyMessage && (
          <p role="status" className="text-center text-sm text-gray-600">
            {copyMessage}
          </p>
        )}

        <p className="text-center text-xs text-gray-500">
          Guarde este link e não compartilhe com desconhecidos.
        </p>

        <Link
          href={`/${slug}/orders`}
          className="block rounded-xl border bg-white p-4 text-center text-sm font-semibold"
        >
          Ver meus pedidos
        </Link>

        <Link
          href={`/${slug}`}
          className="block rounded-xl bg-red-700 p-4 text-center text-sm font-semibold text-white"
        >
          Voltar ao restaurante
        </Link>

        <div className="flex items-center justify-center gap-2 text-xs text-gray-500">
          <RefreshCw size={14} />
          Atualização automática a cada 10 segundos
        </div>
      </div>
    </main>
  );
}
