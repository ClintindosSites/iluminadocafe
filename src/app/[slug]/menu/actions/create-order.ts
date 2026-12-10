"use server";

import {
  ConsumptionMethod,
  DeliveryPricingMethod,
  OrderPaymentMethod,
} from "@prisma/client";
import { revalidatePath } from "next/cache";

import {
  type DeliveryAddress,
  deliveryAddressSchema,
  formatFullDeliveryAddress,
  validateDeliveryAddress,
} from "@/lib/delivery/address";
import { calculateDelivery } from "@/lib/delivery/calculate";
import { db } from "@/lib/prisma";

import { isValidCpf, removeCpfPunctuation } from "../helpers/cpf";

interface CreateOrderInput {
  customerName: string;
  customerCpf?: string | null;
  customerPhone: string;
  customerWhatsappOptIn?: boolean;
  observations?: string;

  deliveryAddress?: DeliveryAddress;
  expectedDeliveryFee?: number;
  expectedSubtotal?: number;

  products: Array<{
    id: string;
    quantity: number;
  }>;

  consumptionMethod: ConsumptionMethod;
  paymentMethod: OrderPaymentMethod;
  slug: string;
}

export const createOrder = async (input: CreateOrderInput) => {
  const name = input.customerName.trim();

  const cpf = input.customerCpf
    ? removeCpfPunctuation(input.customerCpf)
    : null;

  const phone = input.customerPhone.replace(/\D/g, "");

  const customerWhatsappOptIn = input.customerWhatsappOptIn === true;

  const observations = input.observations?.trim() || null;

  // Validação dos dados do cliente.

  if (name.length < 3 || name.length > 150) {
    throw new Error("Informe um nome válido.");
  }

  if (!/^[1-9]{2}9\d{8}$/.test(phone)) {
    throw new Error("Informe um WhatsApp válido com DDD.");
  }

  if (cpf && !isValidCpf(cpf)) {
    throw new Error("CPF inválido.");
  }

  if (observations && observations.length > 500) {
    throw new Error("As observações devem ter até 500 caracteres.");
  }

  if (
    !Array.isArray(input.products) ||
    input.products.length === 0 ||
    input.products.length > 100
  ) {
    throw new Error("Carrinho inválido ou vazio.");
  }

  const validConsumptionMethods: ConsumptionMethod[] = ["DELIVERY", "TAKEAWAY"];

  if (!validConsumptionMethods.includes(input.consumptionMethod)) {
    throw new Error("Método de consumo inválido.");
  }

  const validPaymentMethods: OrderPaymentMethod[] = [
    "PIX",
    "CARD",
    "CASH_ON_DELIVERY",
  ];

  if (!validPaymentMethods.includes(input.paymentMethod)) {
    throw new Error("Forma de pagamento inválida.");
  }

  // Busca as configurações do restaurante.

  const restaurant = await db.restaurant.findUnique({
    where: {
      slug: input.slug,
    },

    include: {
      deliveryFeeRanges: {
        orderBy: {
          minDistanceKm: "asc",
        },
      },

      deliveryAreas: {
        where: {
          isActive: true,
        },
      },
    },
  });

  if (!restaurant) {
    throw new Error("Restaurante não encontrado.");
  }

  // Validação dos produtos.

  const quantities = new Map<string, number>();

  for (const item of input.products) {
    if (
      typeof item.id !== "string" ||
      !item.id ||
      !Number.isSafeInteger(item.quantity) ||
      item.quantity < 1 ||
      item.quantity > 100
    ) {
      throw new Error("Produto ou quantidade inválida.");
    }

    const quantity = (quantities.get(item.id) ?? 0) + item.quantity;

    if (!Number.isSafeInteger(quantity) || quantity > 100) {
      throw new Error("Quantidade inválida.");
    }

    quantities.set(item.id, quantity);
  }

  const ids = [...quantities.keys()];

  const products = await db.product.findMany({
    where: {
      id: {
        in: ids,
      },

      restaurantId: restaurant.id,
      isAvailable: true,
    },

    select: {
      id: true,
      name: true,
      price: true,
    },
  });

  if (products.length !== ids.length) {
    throw new Error("Um ou mais produtos estão indisponíveis.");
  }

  if (
    products.some(
      (product) => !Number.isFinite(product.price) || product.price < 0,
    )
  ) {
    throw new Error("Preço de produto inválido.");
  }

  // Utiliza exclusivamente os preços registrados no banco.

  const orderProducts = products.map((product) => ({
    productId: product.id,

    quantity: quantities.get(product.id)!,

    price: Math.round(product.price * 100) / 100,
  }));

  const subtotalInCents = orderProducts.reduce(
    (sum, item) => sum + Math.round(item.price * 100) * item.quantity,
    0,
  );

  if (!Number.isSafeInteger(subtotalInCents) || subtotalInCents <= 0) {
    throw new Error("Valor dos produtos inválido.");
  }

  if (
    input.expectedSubtotal !== undefined &&
    (!Number.isFinite(input.expectedSubtotal) ||
      Math.round(input.expectedSubtotal * 100) !== subtotalInCents)
  ) {
    throw new Error(
      "Os preços dos produtos foram atualizados. Atualize seu carrinho.",
    );
  }

  // Dados iniciais da entrega.

  let address: DeliveryAddress | null = null;

  let deliveryAddress: string | null = null;

  let deliveryDistanceKm: number | null = null;

  let deliveryPricingMethod: DeliveryPricingMethod | null = null;

  let deliveryFee = 0;

  // Validação e cálculo do frete.

  if (input.consumptionMethod === "DELIVERY") {
    if (!restaurant.deliveryEnabled) {
      throw new Error("O restaurante não está realizando entregas.");
    }

    const parsedAddress = deliveryAddressSchema.safeParse(
      input.deliveryAddress,
    );

    if (!parsedAddress.success) {
      throw new Error("Informe um endereço de entrega completo.");
    }

    if (
      typeof input.expectedDeliveryFee !== "number" ||
      !Number.isFinite(input.expectedDeliveryFee) ||
      input.expectedDeliveryFee < 0
    ) {
      throw new Error("Calcule a taxa de entrega antes de continuar.");
    }

    // Confirma os dados do CEP no servidor.

    address = await validateDeliveryAddress(parsedAddress.data);

    // Utiliza o método de cobrança do restaurante.

    const deliveryResult = await calculateDelivery(restaurant, address);

    if (!deliveryResult.available || deliveryResult.fee === null) {
      throw new Error(deliveryResult.message);
    }

    // Confere se o frete continua igual ao exibido.

    if (
      Math.round(input.expectedDeliveryFee * 100) !==
      Math.round(deliveryResult.fee * 100)
    ) {
      throw new Error(
        "A taxa de entrega foi atualizada. Calcule o frete novamente.",
      );
    }

    deliveryAddress = formatFullDeliveryAddress(address);

    deliveryDistanceKm = deliveryResult.distanceKm;

    deliveryPricingMethod = deliveryResult.pricingMethod;

    deliveryFee = deliveryResult.fee;
  }

  // Soma os produtos e a entrega em centavos.

  const deliveryFeeInCents = Math.round(deliveryFee * 100);

  const totalInCents = subtotalInCents + deliveryFeeInCents;

  if (!Number.isSafeInteger(totalInCents) || totalInCents <= 0) {
    throw new Error("Valor total do pedido inválido.");
  }

  // Salva o pedido completo.

  const order = await db.order.create({
    data: {
      status: "PENDING",

      customerName: name,
      customerCpf: cpf,
      customerPhone: `55${phone}`,

      customerWhatsappOptIn,

      customerWhatsappOptInAt: customerWhatsappOptIn ? new Date() : null,

      observations,

      deliveryAddress,

      deliveryZipCode: address?.zipCode ?? null,

      deliveryStreet: address?.street ?? null,

      deliveryNumber: address?.number ?? null,

      deliveryNeighborhood: address?.neighborhood ?? null,

      deliveryCity: address?.city ?? null,

      deliveryState: address?.state ?? null,

      deliveryComplement: address?.complement || null,

      deliveryReference: address?.reference || null,

      deliveryDistanceKm,
      deliveryPricingMethod,

      deliveryFee: deliveryFeeInCents / 100,

      paymentMethod: input.paymentMethod,

      consumptionMethod: input.consumptionMethod,

      total: totalInCents / 100,

      restaurantId: restaurant.id,

      orderProducts: {
        create: orderProducts,
      },
    },

    select: {
      id: true,
      accessToken: true,
      total: true,
      deliveryFee: true,
      deliveryDistanceKm: true,
      deliveryPricingMethod: true,
    },
  });

  revalidatePath(`/${input.slug}/orders`);

  revalidatePath("/admin/pedidos");

  return order;
};
