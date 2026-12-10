"use client";

import { ChevronLeft, Package, ScrollText } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import {
  getSavedOrders,
  isValidOrderToken,
  removeSavedOrder,
  type SavedOrder,
} from "@/lib/order-history";

import OrderItem from "./order-item";

interface OrdersListProps {
  slug: string;
  restaurantName: string;
}

export default function OrdersList({ slug, restaurantName }: OrdersListProps) {
  const router = useRouter();

  const [orders, setOrders] = useState<SavedOrder[]>([]);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState("");

  useEffect(() => {
    function loadHistory() {
      const savedOrders = getSavedOrders(slug);

      setOrders(savedOrders);

      setLoading(false);
    }

    loadHistory();

    try {
      const checkoutKey = `restaurant-checkout:${slug}`;

      const checkoutToken = localStorage.getItem(checkoutKey);

      const currentUrl = new URL(window.location.href);

      const returnedFromCheckout =
        currentUrl.searchParams.has("payment_id") ||
        currentUrl.searchParams.has("collection_id") ||
        currentUrl.searchParams.has("payment") ||
        currentUrl.searchParams.has("status") ||
        currentUrl.searchParams.has("preference_id");

      if (
        returnedFromCheckout &&
        isValidOrderToken(checkoutToken) &&
        getSavedOrders(slug).some(
          (order) => order.accessToken === checkoutToken,
        )
      ) {
        localStorage.removeItem(checkoutKey);

        router.replace(
          `/${encodeURIComponent(slug)}/orders/${encodeURIComponent(
            checkoutToken,
          )}`,
        );
      }
    } catch {
      // O histórico continua disponível mesmo que o
      // redirecionamento automático não possa ser realizado.
    }

    window.addEventListener("storage", loadHistory);

    return () => {
      window.removeEventListener("storage", loadHistory);
    };
  }, [slug, router]);

  function handleRemove(token: string) {
    const confirmed = window.confirm(
      "Remover este pedido do histórico deste navegador? O pedido não será cancelado.",
    );

    if (!confirmed) return;

    if (!removeSavedOrder(slug, token)) {
      setError("Não foi possível remover o pedido do histórico.");

      return;
    }

    setError("");

    setOrders(getSavedOrders(slug));
  }

  return (
    <main className="min-h-screen bg-gray-50">
      <div className="mx-auto max-w-lg space-y-6 p-5">
        <Link
          href={`/${slug}`}
          className="inline-flex h-10 w-10 items-center justify-center rounded-full border bg-white"
          aria-label="Voltar ao restaurante"
        >
          <ChevronLeft size={22} />
        </Link>

        <header>
          <div className="flex items-center gap-3">
            <ScrollText className="text-red-700" />

            <h1 className="text-2xl font-bold">Meus pedidos</h1>
          </div>

          <p className="mt-2 text-sm text-gray-500">{restaurantName}</p>
        </header>

        <div className="rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm text-blue-800">
          Seus pedidos realizados neste navegador aparecem aqui. Não é
          necessário informar CPF.
        </div>

        {error && (
          <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
            {error}
          </p>
        )}

        {loading ? (
          <p className="py-10 text-center text-sm text-gray-500">
            Carregando histórico...
          </p>
        ) : orders.length === 0 ? (
          <div className="rounded-2xl border bg-white p-8 text-center">
            <Package className="mx-auto mb-4 h-12 w-12 text-gray-300" />

            <h2 className="font-semibold">Nenhum pedido salvo</h2>

            <p className="mt-2 text-sm text-gray-500">
              Seus próximos pedidos aparecerão aqui automaticamente.
            </p>

            <Link
              href={`/${slug}`}
              className="mt-5 block rounded-xl bg-red-700 p-3 text-sm font-semibold text-white"
            >
              Fazer um pedido
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {orders.map((order) => (
              <OrderItem
                key={order.accessToken}
                slug={slug}
                order={order}
                onRemove={handleRemove}
              />
            ))}
          </div>
        )}

        <p className="text-center text-xs text-gray-500">
          Se trocar de aparelho ou limpar os dados do navegador, utilize o link
          individual do pedido para recuperá-lo.
        </p>
      </div>
    </main>
  );
}
