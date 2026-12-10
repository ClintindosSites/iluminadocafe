interface DeliveryRange {
  id?: string;
  minDistanceKm: number;
  maxDistanceKm: number;
  fee: number;
}

interface DeliveryPricingResult {
  available: boolean;
  distanceKm: number;
  fee: number | null;
  message: string;
}

export function calculateDeliveryFee(
  distanceKm: number,
  maxDistanceKm: number,
  ranges: DeliveryRange[],
): DeliveryPricingResult {
  if (
    !Number.isFinite(distanceKm) ||
    !Number.isFinite(maxDistanceKm) ||
    distanceKm < 0 ||
    maxDistanceKm <= 0
  ) {
    throw new Error("Distância inválida.");
  }

  // Arredondamento apenas para exibição.
  const displayDistance = Math.round(distanceKm * 100) / 100;

  // Verifica a distância real do trajeto.
  if (distanceKm > maxDistanceKm) {
    return {
      available: false,
      distanceKm: displayDistance,
      fee: null,
      message: "Endereço fora da área de entrega.",
    };
  }

  const sortedRanges = [...ranges].sort(
    (a, b) => a.minDistanceKm - b.minDistanceKm,
  );

  const range = sortedRanges.find((item) => {
    const withinMinimum =
      item.minDistanceKm === 0
        ? distanceKm >= 0
        : distanceKm > item.minDistanceKm;

    return withinMinimum && distanceKm <= item.maxDistanceKm;
  });

  if (!range) {
    return {
      available: false,
      distanceKm: displayDistance,
      fee: null,
      message: "Não existe uma faixa configurada para essa distância.",
    };
  }

  if (!Number.isFinite(range.fee) || range.fee < 0) {
    throw new Error("Taxa de entrega inválida.");
  }

  return {
    available: true,
    distanceKm: displayDistance,
    fee: Math.round(range.fee * 100) / 100,
    message: "Entrega disponível!",
  };
}
