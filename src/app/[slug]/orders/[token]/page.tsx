import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { isValidOrderToken } from "@/lib/order-history";

import OrderTracking from "../components/order-tracking";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Acompanhar pedido",

  robots: {
    index: false,
    follow: false,
  },

  referrer: "no-referrer",
};

interface OrderPageProps {
  params: Promise<{
    slug: string;
    token: string;
  }>;
}

export default async function OrderPage({ params }: OrderPageProps) {
  const { slug, token } = await params;

  if (!isValidOrderToken(token)) {
    notFound();
  }

  return <OrderTracking slug={slug} token={token} />;
}
