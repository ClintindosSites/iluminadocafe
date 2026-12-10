import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { db } from "@/lib/prisma";

import OrdersList from "./components/orders-list";

export const metadata: Metadata = {
  title: "Meus pedidos",

  robots: {
    index: false,
    follow: false,
  },

  referrer: "no-referrer",
};

interface OrdersPageProps {
  params: Promise<{
    slug: string;
  }>;
}

export default async function OrdersPage({ params }: OrdersPageProps) {
  const { slug } = await params;

  const restaurant = await db.restaurant.findUnique({
    where: {
      slug,
    },

    select: {
      name: true,
      slug: true,
    },
  });

  if (!restaurant) {
    notFound();
  }

  return <OrdersList slug={restaurant.slug} restaurantName={restaurant.name} />;
}
