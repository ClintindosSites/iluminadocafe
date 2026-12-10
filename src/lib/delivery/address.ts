import { z } from "zod";

import { normalizeLocation } from "./normalize";

export const deliveryAddressSchema = z.object({
  zipCode: z
    .string()
    .trim()
    .regex(/^\d{5}-?\d{3}$/, "Informe um CEP válido.")
    .transform((value) => value.replace(/\D/g, "")),

  street: z.string().trim().min(1).max(150),

  number: z.string().trim().min(1).max(20),

  neighborhood: z.string().trim().min(1).max(150),

  city: z.string().trim().min(1).max(150),

  state: z
    .string()
    .trim()
    .toUpperCase()
    .regex(
      /^(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)$/,
      "Estado inválido.",
    ),

  complement: z.string().trim().max(150).optional(),

  reference: z.string().trim().max(150).optional(),
});

export type DeliveryAddress = z.infer<typeof deliveryAddressSchema>;

export class DeliveryAddressError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DeliveryAddressError";
  }
}

interface ViaCepResponse {
  erro?: boolean | string;
  cep?: string;
  logradouro?: string;
  bairro?: string;
  localidade?: string;
  uf?: string;
}

export async function validateDeliveryAddress(
  input: DeliveryAddress,
): Promise<DeliveryAddress> {
  const address = deliveryAddressSchema.parse(input);

  let data: ViaCepResponse;

  try {
    const response = await fetch(
      `https://viacep.com.br/ws/${address.zipCode}/json/`,
      {
        next: {
          revalidate: 86400,
        },
        signal: AbortSignal.timeout(8000),
      },
    );

    if (!response.ok) {
      throw new Error("Falha na consulta do CEP.");
    }

    data = await response.json();
  } catch {
    throw new DeliveryAddressError(
      "Não foi possível validar o CEP. Tente novamente.",
    );
  }

  if (data.erro || !data.localidade || !data.uf) {
    throw new DeliveryAddressError("CEP não encontrado.");
  }

  if (!data.bairro?.trim()) {
    throw new DeliveryAddressError(
      "Este CEP não identifica um bairro específico. Informe um CEP de rua.",
    );
  }

  const sameNeighborhood =
    normalizeLocation(address.neighborhood) === normalizeLocation(data.bairro);

  const sameCity =
    normalizeLocation(address.city) === normalizeLocation(data.localidade);

  const sameState = address.state === data.uf.toUpperCase();

  if (!sameNeighborhood || !sameCity || !sameState) {
    throw new DeliveryAddressError(
      "O bairro, a cidade ou o estado não correspondem ao CEP informado.",
    );
  }

  if (
    data.logradouro?.trim() &&
    normalizeLocation(address.street) !== normalizeLocation(data.logradouro)
  ) {
    throw new DeliveryAddressError("A rua informada não corresponde ao CEP.");
  }

  return {
    ...address,
    street: data.logradouro?.trim() || address.street,
    neighborhood: data.bairro.trim(),
    city: data.localidade.trim(),
    state: data.uf.toUpperCase(),
  };
}

export function formatDeliveryDestination(address: DeliveryAddress): string {
  return [
    `${address.street}, ${address.number}`,
    address.neighborhood,
    `${address.city} - ${address.state}`,
    `CEP ${address.zipCode}`,
    "Brasil",
  ].join(", ");
}

export function formatFullDeliveryAddress(address: DeliveryAddress): string {
  const parts = [formatDeliveryDestination(address)];

  if (address.complement) {
    parts.push(`Complemento: ${address.complement}`);
  }

  if (address.reference) {
    parts.push(`Referência: ${address.reference}`);
  }

  return parts.join(" | ");
}
