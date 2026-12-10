import Image from "next/image";
import { notFound } from "next/navigation";

import { db } from "@/lib/prisma";

import ConsumptionMethodOption from "./components/ConsumptionMethodOption";

interface RestaurantPageProps {
  params: Promise<{ slug: string }>;
}

const RestaurantPage = async ({ params }: RestaurantPageProps) => {
  const { slug } = await params;

  const restaurant = await db.restaurant.findUnique({
    where: { slug },
  });

  if (!restaurant) {
    return notFound();
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-red-800 px-4 py-8">
      <div className="flex flex-col items-center gap-2">
        <Image
          src={restaurant.avatarImageUrl}
          alt={restaurant.name}
          width={200}
          height={200}
        />

        <h2 className="font-semibold text-white">{restaurant.name}</h2>
      </div>

      <div className="space-y-2 pb-10 pt-4 text-center">
        <h3 className="text-2xl font-semibold text-white">Seja bem-vindo!</h3>

        <p className="text-white">Como deseja receber seu pedido?</p>
      </div>

      <div
        className={`grid w-full max-w-md gap-4 pb-14 ${
          restaurant.deliveryEnabled ? "grid-cols-2" : "grid-cols-1"
        }`}
      >
        {restaurant.deliveryEnabled && (
          <ConsumptionMethodOption
            buttonText="Entrega em casa"
            imageAlt="Receba seu pedido no seu endereço"
            imageUrl="dine_in.svg"
            option="DELIVERY"
            slug={slug}
          />
        )}

        <ConsumptionMethodOption
          buttonText="Retirada na loja"
          imageAlt="Retire seu pedido no restaurante"
          imageUrl="take_away.svg"
          option="TAKEAWAY"
          slug={slug}
        />
      </div>

      {!restaurant.deliveryEnabled && (
        <p className="text-center text-sm text-white/80">
          No momento, estamos atendendo apenas pedidos para retirada na loja.
        </p>
      )}
    </div>
  );
};

export default RestaurantPage;
