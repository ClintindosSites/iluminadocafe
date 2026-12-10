"use client";

import {
  AlertCircle,
  CheckCircle2,
  Clock,
  MessageCircle,
  RefreshCw,
} from "lucide-react";

export interface WhatsappNotification {
  id: string;

  event:
    | "ORDER_ACCEPTED"
    | "ORDER_OUT_FOR_DELIVERY"
    | "ORDER_READY_FOR_PICKUP"
    | "ORDER_CANCELED";
  status:
    "PENDING" | "PROCESSING" | "SENT" | "DELIVERED" | "FAILED" | "UNKNOWN";

  attempts: number;
  lastError: string | null;
  lastAttemptAt: string | null;
  sentAt: string | null;
  deliveredAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface WhatsappNotificationsProps {
  orderId: number;
  orderStatus: string;
  authorized: boolean;
  authorizedAt: string | null;
  enabled: boolean;
  notifications: WhatsappNotification[];
  busy: boolean;

  onRetry: (orderId: number, notificationId: string) => Promise<void>;
}

const eventLabels: Record<WhatsappNotification["event"], string> = {
  ORDER_ACCEPTED: "Pedido aceito",

  ORDER_OUT_FOR_DELIVERY: "Pedido saiu para entrega",

  ORDER_READY_FOR_PICKUP: "Pedido pronto para retirada",

  ORDER_CANCELED: "Pedido cancelado",
};

const statusConfig = {
  PENDING: {
    label: "Aguardando envio",
    color: "bg-amber-100 text-amber-800",
    icon: Clock,
  },

  PROCESSING: {
    label: "Processando",
    color: "bg-blue-100 text-blue-800",
    icon: RefreshCw,
  },

  SENT: {
    label: "Aceita pela API",
    color: "bg-green-100 text-green-800",
    icon: CheckCircle2,
  },

  DELIVERED: {
    label: "Entrega confirmada",
    color: "bg-emerald-100 text-emerald-800",
    icon: CheckCircle2,
  },

  FAILED: {
    label: "Falha no envio",
    color: "bg-red-100 text-red-800",
    icon: AlertCircle,
  },

  UNKNOWN: {
    label: "Resultado incerto",
    color: "bg-orange-100 text-orange-800",
    icon: AlertCircle,
  },
};

function formatDate(date: string) {
  return new Date(date).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
  });
}

function isNotificationCurrent(
  event: WhatsappNotification["event"],
  orderStatus: string,
) {
  switch (event) {
    case "ORDER_ACCEPTED":
      return orderStatus === "ACCEPTED" || orderStatus === "IN_PREPARATION";

    case "ORDER_OUT_FOR_DELIVERY":
      return orderStatus === "OUT_FOR_DELIVERY";

    case "ORDER_READY_FOR_PICKUP":
      return orderStatus === "READY_FOR_PICKUP";

    case "ORDER_CANCELED":
      return orderStatus === "CANCELED";

    default:
      return false;
  }
}
export default function WhatsappNotifications({
  orderId,
  orderStatus,
  authorized,
  authorizedAt,
  enabled,
  notifications,
  busy,
  onRetry,
}: WhatsappNotificationsProps) {
  const hasAuthorization = authorized && Boolean(authorizedAt);

  return (
    <section className="mt-4 min-w-0 space-y-3 rounded-xl border border-green-200 bg-green-50/40 p-4">
      {/* Cabeçalho */}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MessageCircle size={20} className="shrink-0 text-green-700" />

          <h3 className="text-sm font-semibold text-green-900">
            Notificações pelo WhatsApp
          </h3>
        </div>

        <span
          className={`rounded-full px-2 py-1 text-xs font-medium ${
            enabled
              ? "bg-green-100 text-green-800"
              : "bg-gray-100 text-gray-600"
          }`}
        >
          {enabled ? "Ativado" : "Desativado"}
        </span>
      </div>

      {/* Autorização */}

      <div
        className={`rounded-lg p-3 text-xs ${
          hasAuthorization
            ? "bg-green-100/60 text-green-800"
            : "bg-gray-100 text-gray-600"
        }`}
      >
        <p className="flex items-center gap-2 font-semibold">
          {hasAuthorization ? (
            <CheckCircle2 size={16} className="shrink-0" />
          ) : (
            <AlertCircle size={16} className="shrink-0" />
          )}

          {hasAuthorization
            ? "Cliente autorizou as notificações"
            : "Cliente não autorizou notificações automáticas"}
        </p>

        {hasAuthorization && authorizedAt && (
          <p className="mt-1">
            Autorização registrada em {formatDate(authorizedAt)}
          </p>
        )}

        {!hasAuthorization && (
          <p className="mt-1">
            Nenhuma nova mensagem será enviada automaticamente.
          </p>
        )}
      </div>

      {/* Histórico */}

      {notifications.length === 0 ? (
        <p className="rounded-lg border border-dashed bg-white p-3 text-xs text-gray-500">
          {hasAuthorization
            ? "Nenhuma notificação registrada até o momento."
            : "Não há notificações registradas."}
        </p>
      ) : (
        <div className="space-y-2">
          {notifications.map((notification) => {
            const config = statusConfig[notification.status];

            const StatusIcon = config.icon;

            const isCurrent = isNotificationCurrent(
              notification.event,
              orderStatus,
            );

            const retryable =
              notification.status === "PENDING" ||
              notification.status === "FAILED";

            const attemptsReached = notification.attempts >= 3;

            const canRetry =
              enabled &&
              hasAuthorization &&
              isCurrent &&
              retryable &&
              !attemptsReached;

            return (
              <div
                key={notification.id}
                className="min-w-0 space-y-2 rounded-lg border border-gray-200 bg-white p-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="text-sm font-semibold text-gray-800">
                    {eventLabels[notification.event]}
                  </p>

                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium ${config.color}`}
                  >
                    <StatusIcon
                      size={13}
                      className={
                        notification.status === "PROCESSING"
                          ? "animate-spin"
                          : ""
                      }
                    />

                    {config.label}
                  </span>
                </div>

                <div className="space-y-1 text-xs text-gray-500">
                  <p>Registrada em: {formatDate(notification.createdAt)}</p>

                  <p>Tentativas: {notification.attempts} de 3</p>

                  {notification.lastAttemptAt && (
                    <p>
                      Última tentativa: {formatDate(notification.lastAttemptAt)}
                    </p>
                  )}

                  {notification.sentAt && (
                    <p className="text-green-700">
                      Aceita pela API em: {formatDate(notification.sentAt)}
                    </p>
                  )}

                  {notification.deliveredAt && (
                    <p className="text-green-700">
                      Entregue em: {formatDate(notification.deliveredAt)}
                    </p>
                  )}
                </div>

                {notification.lastError && (
                  <p className="break-words rounded-md bg-red-50 p-2 text-xs text-red-700">
                    {notification.lastError}
                  </p>
                )}

                {retryable && !isCurrent && (
                  <p className="rounded-md bg-gray-100 p-2 text-xs text-gray-600">
                    Etapa do pedido encerrada. Envio não permitido.
                  </p>
                )}

                {retryable && attemptsReached && (
                  <p className="rounded-md bg-red-50 p-2 text-xs text-red-700">
                    Limite de tentativas atingido.
                  </p>
                )}

                {notification.status === "UNKNOWN" && (
                  <p className="rounded-md bg-orange-50 p-2 text-xs text-orange-800">
                    Não foi possível confirmar o envio. O reenvio está bloqueado
                    para evitar mensagens duplicadas.
                  </p>
                )}

                {notification.status === "PROCESSING" && (
                  <p className="text-xs text-blue-700">
                    Processamento iniciado. Aguarde a atualização do resultado.
                  </p>
                )}

                {canRetry && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      void onRetry(orderId, notification.id);
                    }}
                    className="flex w-full items-center justify-center gap-2 rounded-lg border border-green-200 px-3 py-2 text-xs font-semibold text-green-700 hover:bg-green-50 disabled:opacity-50"
                  >
                    <RefreshCw
                      size={15}
                      className={busy ? "animate-spin" : ""}
                    />

                    {busy
                      ? "Aguarde..."
                      : notification.status === "PENDING"
                        ? "Enviar notificação"
                        : "Tentar novamente"}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {!enabled && (
        <p className="flex items-start gap-2 text-xs text-gray-500">
          <AlertCircle size={15} className="shrink-0" />
          Os envios pelo WhatsApp estão desativados. Os eventos continuam sendo
          registrados normalmente.
        </p>
      )}
    </section>
  );
}
