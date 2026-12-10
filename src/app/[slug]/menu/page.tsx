import { notFound } from "next/navigation";

import { db } from "@/lib/prisma";

import RestaurantCategories from "./components/categories";
import RestaurantHeader from "./components/header";

interface RestaurantMenuPageProps {
  params: Promise<{ slug: string }>;

  searchParams: Promise<{
    consumptionMethod?: string;
  }>;
}

const isConsumptionMethodValid = (consumptionMethod?: string) => {
  return consumptionMethod === "DELIVERY" || consumptionMethod === "TAKEAWAY";
};

const RestaurantMenuPage = async ({
  params,
  searchParams,
}: RestaurantMenuPageProps) => {
  const { slug } = await params;
  const { consumptionMethod } = await searchParams;

  // Valida as modalidades disponíveis.
  if (!isConsumptionMethodValid(consumptionMethod)) {
    return notFound();
  }

  const restaurant = await db.restaurant.findUnique({
    where: { slug },

    include: {
      menuCategories: {
        include: {
          products: {
            where: {
              isAvailable: true,
            },
          },
        },
      },
    },
  });

  if (!restaurant) {
    return notFound();
  }

  // Impede o acesso ao delivery quando estiver desativado.
  if (consumptionMethod === "DELIVERY" && !restaurant.deliveryEnabled) {
    return notFound();
  }

  return (
    <div>
      <RestaurantHeader restaurant={restaurant} />

      <RestaurantCategories restaurant={restaurant} />
    </div>
  );
};

export default RestaurantMenuPage;
