import { DeliveryPricingMethod } from "@prisma/client";

import { type DeliveryAddress, formatDeliveryDestination } from "./address";
import { calculateDrivingDistance } from "./distance";
import { normalizeLocation } from "./normalize";
import { calculateDeliveryFee } from "./pricing";

interface DeliveryRange {
  id?: string;
  minDistanceKm: number;
  maxDistanceKm: number;
  fee: number;
}

interface DeliveryArea {
  id: string;
  neighborhood: string;
  neighborhoodKey: string;
  city: string;
  cityKey: string;
  state: string;
  estimatedDistanceKm: number;
  fee: number;
  isActive: boolean;
}

interface DeliverySettings {
  deliveryEnabled: boolean;
  deliveryAddress: string;
  deliveryMaxDistanceKm: number;
  deliveryPricingMethod: DeliveryPricingMethod;
  deliveryFixedFee: number;
  deliveryFeeRanges: DeliveryRange[];
  deliveryAreas: DeliveryArea[];
}

export interface DeliveryCalculationResult {
  available: boolean;
  pricingMethod: DeliveryPricingMethod;
  distanceKm: number | null;
  distanceIsEstimated: boolean;
  fee: number | null;
  message: string;
}

function normalizeFee(fee: number): number {
  if (!Number.isFinite(fee) || fee < 0 || fee > 10000) {
    throw new Error("Taxa de entrega inválida.");
  }

  return Math.round(fee * 100) / 100;
}

export async function calculateDelivery(
  settings: DeliverySettings,
  address: DeliveryAddress,
): Promise<DeliveryCalculationResult> {
  const pricingMethod = settings.deliveryPricingMethod;

  const distanceIsEstimated =
    pricingMethod !== DeliveryPricingMethod.BY_DISTANCE;

  function unavailable(
    message: string,
    distanceKm: number | null = null,
  ): DeliveryCalculationResult {
    return {
      available: false,
      pricingMethod,
      distanceKm,
      distanceIsEstimated,
      fee: null,
      message,
    };
  }

  if (!settings.deliveryEnabled) {
    return unavailable("Este restaurante não está realizando entregas.");
  }

  const maxDistance = settings.deliveryMaxDistanceKm;

  if (!Number.isFinite(maxDistance) || maxDistance <= 0 || maxDistance > 100) {
    return unavailable(
      "O limite de entrega ainda não foi configurado corretamente.",
    );
  }

  // ==========================================
  // MÉTODO 1: COBRANÇA POR BAIRRO
  // MÉTODO 2: COBRANÇA POR TAXA FIXA
  // ==========================================

  if (
    pricingMethod === DeliveryPricingMethod.BY_NEIGHBORHOOD ||
    pricingMethod === DeliveryPricingMethod.FIXED
  ) {
    const neighborhoodKey = normalizeLocation(address.neighborhood);

    const cityKey = normalizeLocation(address.city);

    const state = address.state.trim().toUpperCase();

    const area = settings.deliveryAreas.find(
      (item) =>
        item.isActive &&
        item.neighborhoodKey === neighborhoodKey &&
        item.cityKey === cityKey &&
        item.state === state,
    );

    if (!area) {
      return unavailable("Ainda não realizamos entregas nessa região.");
    }

    const distanceKm = area.estimatedDistanceKm;

    if (!Number.isFinite(distanceKm) || distanceKm < 0) {
      return unavailable("A região possui uma distância inválida.");
    }

    if (distanceKm > maxDistance) {
      return unavailable("Endereço fora da área de entrega.", distanceKm);
    }

    const fee =
      pricingMethod === DeliveryPricingMethod.FIXED
        ? normalizeFee(settings.deliveryFixedFee)
        : normalizeFee(area.fee);

    return {
      available: true,
      pricingMethod,
      distanceKm,
      distanceIsEstimated: true,
      fee,
      message: "Entrega disponível!",
    };
  }

  // ==========================================
  // MÉTODO 3: COBRANÇA POR QUILOMETRAGEM
  // ==========================================

  if (pricingMethod === DeliveryPricingMethod.BY_DISTANCE) {
    if (!process.env.GOOGLE_MAPS_API_KEY?.trim()) {
      return unavailable(
        "O cálculo de entrega por distância está temporariamente indisponível.",
      );
    }

    if (!settings.deliveryAddress.trim()) {
      return unavailable("O endereço do restaurante não foi configurado.");
    }

    if (!settings.deliveryFeeRanges.length) {
      return unavailable("As faixas de entrega ainda não foram configuradas.");
    }

    const destination = formatDeliveryDestination(address);

    const distanceKm = await calculateDrivingDistance(
      settings.deliveryAddress,
      destination,
    );

    const result = calculateDeliveryFee(
      distanceKm,
      maxDistance,
      settings.deliveryFeeRanges,
    );

    return {
      available: result.available,
      pricingMethod,
      distanceKm,
      distanceIsEstimated: false,
      fee: result.fee,
      message: result.message,
    };
  }

  return unavailable("Método de cobrança de entrega inválido.");
}
