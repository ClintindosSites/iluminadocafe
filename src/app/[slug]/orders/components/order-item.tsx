"use client";

import { ChevronRight, Package, Trash2 } from "lucide-react";
import Link from "next/link";

import type { SavedOrder } from "@/lib/order-history";

interface OrderItemProps {
  slug: string;
  order: SavedOrder;
  onRemove: (token: string) => void;
}

export default function OrderItem({ slug, order, onRemove }: OrderItemProps) {
  return (
    <article className="rounded-2xl border bg-white p-4 shadow-sm">
      <Link
        href={`/${slug}/orders/${order.accessToken}`}
        className="flex items-center gap-3"
      >
        <div className="rounded-xl bg-red-50 p-3 text-red-700">
          <Package size={23} />
        </div>

        <div className="min-w-0 flex-1">
          <h3 className="font-semibold text-gray-900">Pedido #{order.id}</h3>

          <p className="mt-1 text-xs text-gray-500">
            {new Date(order.createdAt).toLocaleString("pt-BR", {
              timeZone: "America/Sao_Paulo",
            })}
          </p>

          <p className="mt-2 text-xs font-medium text-red-700">
            Acompanhar pedido
          </p>
        </div>

        <ChevronRight size={20} className="text-gray-400" />
      </Link>

      <button
        type="button"
        onClick={() => onRemove(order.accessToken)}
        className="mt-4 flex items-center gap-2 border-t pt-3 text-xs text-gray-500 hover:text-red-700"
      >
        <Trash2 size={14} />
        Remover do histórico
      </button>
    </article>
  );
}
