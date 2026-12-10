"use client";

import {
  Bike,
  ChevronRight,
  ClipboardList,
  Coffee,
  LayoutDashboard,
  Menu,
  Package,
  Settings,
  Tags,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { useNewOrderAlert } from "@/components/admin/NewOrderAlert";

const menuItems = [
  {
    label: "Dashboard",
    href: "/admin",
    icon: LayoutDashboard,
  },
  {
    label: "Pedidos",
    href: "/admin/pedidos",
    icon: ClipboardList,
  },
  {
    label: "Entregas",
    href: "/admin/entregas",
    icon: Bike,
  },
  {
    label: "Produtos",
    href: "/admin/produtos",
    icon: Package,
  },
  {
    label: "Categorias",
    href: "/admin/categorias",
    icon: Tags,
  },
  {
    label: "Configurações",
    href: "/admin/configuracoes",
    icon: Settings,
  },
];

export default function AdminSidebar() {
  const pathname = usePathname();

  const [isMenuOpen, setIsMenuOpen] = useState(false);

  const { pendingCount } = useNewOrderAlert();

  return (
    <aside className="w-full min-w-0 shrink-0 border-b border-gray-200 bg-white lg:min-h-screen lg:w-64 lg:border-b-0 lg:border-r">
      {/* Identidade visual */}
      <div className="flex min-h-16 items-center justify-between gap-3 border-b border-gray-100 px-4 py-3 lg:h-20 lg:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800 lg:h-11 lg:w-11">
            <Coffee size={24} strokeWidth={2} />
          </div>

          <div className="min-w-0">
            <h2 className="truncate text-sm font-bold text-gray-900 lg:text-base">
              Iluminado Café
            </h2>

            <p className="text-[10px] font-medium uppercase tracking-wider text-gray-400 lg:text-xs">
              Painel administrativo
            </p>
          </div>
        </div>

        {/* Botão do menu mobile */}
        <button
          type="button"
          onClick={() => setIsMenuOpen((previous) => !previous)}
          aria-label={isMenuOpen ? "Fechar menu" : "Abrir menu"}
          aria-expanded={isMenuOpen}
          aria-controls="admin-navigation"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-gray-200 text-gray-700 transition-colors hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 lg:hidden"
        >
          {isMenuOpen ? <X size={24} /> : <Menu size={24} />}
        </button>
      </div>

      {/* Navegação */}
      <nav
        id="admin-navigation"
        aria-label="Menu administrativo"
        className={`${isMenuOpen ? "block" : "hidden"} p-3 lg:block lg:p-4`}
      >
        <p className="mb-3 px-3 text-xs font-semibold uppercase tracking-wider text-gray-400">
          Menu principal
        </p>

        <div className="flex flex-col gap-2">
          {menuItems.map((item) => {
            const Icon = item.icon;

            const isActive =
              item.href === "/admin"
                ? pathname === "/admin"
                : pathname === item.href ||
                  pathname.startsWith(`${item.href}/`);

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setIsMenuOpen(false)}
                aria-current={isActive ? "page" : undefined}
                className={`flex min-h-11 items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium transition-colors duration-200 ${
                  isActive
                    ? "bg-amber-100 text-amber-900"
                    : "text-gray-500 hover:bg-gray-100 hover:text-gray-900"
                }`}
              >
                <Icon size={19} strokeWidth={1.9} className="shrink-0" />

                <span className="min-w-0 flex-1">{item.label}</span>

                {item.href === "/admin/pedidos" && pendingCount > 0 && (
                  <span
                    aria-label={`${pendingCount} novos pedidos`}
                    className="flex min-w-6 shrink-0 items-center justify-center rounded-full bg-red-600 px-2 py-1 text-xs font-bold text-white"
                  >
                    {pendingCount > 99 ? "99+" : pendingCount}
                  </span>
                )}

                {isActive && <ChevronRight size={16} className="shrink-0" />}
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Rodapé desktop */}
      <div className="mt-4 hidden border-t border-gray-100 px-6 py-5 lg:block">
        <p className="text-xs text-gray-400">Iluminado Café</p>

        <p className="mt-1 text-xs text-gray-400">
          Gerenciamento do restaurante
        </p>
      </div>
    </aside>
  );
}
