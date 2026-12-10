"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ConsumptionMethod, OrderPaymentMethod } from "@prisma/client";
import {
  CheckCircle2Icon,
  Loader2Icon,
  MessageCircleIcon,
  TruckIcon,
} from "lucide-react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useContext, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { PatternFormat } from "react-number-format";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import type { DeliveryAddress } from "@/lib/delivery/address";
import type { DeliveryCalculationResult } from "@/lib/delivery/calculate";
import { saveOrder } from "@/lib/order-history";

import { createMercadoPagoCheckout } from "../../actions/create-mercado-pago-checkout";
import { createOrder } from "../../actions/create-order";
import { CartContext } from "../../contexts/cart";
import { isValidCpf, removeCpfPunctuation } from "../../helpers/cpf";

// Validação dos dados do formulário.

const formSchema = z.object({
  name: z
    .string()
    .trim()
    .min(3, "Informe seu nome completo.")
    .max(150, "Nome muito longo."),

  phone: z
    .string()
    .refine((value) => /^[1-9]{2}9\d{8}$/.test(value.replace(/\D/g, "")), {
      message: "Informe um WhatsApp válido com DDD.",
    }),
  customerWhatsappOptIn: z.boolean(),

  cpf: z
    .string()
    .trim()
    .refine((value) => value === "" || isValidCpf(value), {
      message: "CPF inválido.",
    }),

  deliveryZipCode: z.string().trim().max(8),

  deliveryStreet: z.string().trim().max(150),

  deliveryNumber: z.string().trim().max(20),

  deliveryNeighborhood: z.string().trim().max(150),

  deliveryCity: z.string().trim().max(150),

  deliveryState: z.string().trim().max(2),

  deliveryComplement: z.string().trim().max(150),

  deliveryReference: z.string().trim().max(150),

  observations: z.string().trim().max(500, "Limite de 500 caracteres."),
});

type FormSchema = z.infer<typeof formSchema>;

interface FinishOrderDialogProps {
  open: boolean;

  onOpenChange: (open: boolean) => void;
}

interface DeliveryQuote {
  addressKey: string;

  result: DeliveryCalculationResult;
}

const paymentOptions: {
  value: OrderPaymentMethod;
  title: string;
  description: string;
}[] = [
  {
    value: "PIX",
    title: "Pix",
    description: "Pague online pelo Mercado Pago.",
  },

  {
    value: "CARD",
    title: "Cartão de crédito",
    description: "Pague online pelo Mercado Pago.",
  },

  {
    value: "CASH_ON_DELIVERY",
    title: "Dinheiro na entrega",
    description: "Pague ao receber o pedido.",
  },
];

const validStates = [
  "AC",
  "AL",
  "AP",
  "AM",
  "BA",
  "CE",
  "DF",
  "ES",
  "GO",
  "MA",
  "MT",
  "MS",
  "MG",
  "PA",
  "PB",
  "PR",
  "PE",
  "PI",
  "RJ",
  "RN",
  "RS",
  "RO",
  "RR",
  "SC",
  "SP",
  "SE",
  "TO",
];

const requiredAddressFields = [
  "deliveryZipCode",
  "deliveryStreet",
  "deliveryNumber",
  "deliveryNeighborhood",
  "deliveryCity",
  "deliveryState",
] as const;

function formatCurrency(value: number) {
  return value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function getDeliveryAddress(data: FormSchema): DeliveryAddress {
  return {
    zipCode: data.deliveryZipCode.replace(/\D/g, ""),

    street: data.deliveryStreet.trim(),

    number: data.deliveryNumber.trim(),

    neighborhood: data.deliveryNeighborhood.trim(),

    city: data.deliveryCity.trim(),

    state: data.deliveryState.trim().toUpperCase(),

    complement: data.deliveryComplement.trim(),

    reference: data.deliveryReference.trim(),
  };
}

function getAddressKey(address: DeliveryAddress) {
  return JSON.stringify(address);
}

const FinishOrderDialog = ({ open, onOpenChange }: FinishOrderDialogProps) => {
  const { slug } = useParams<{ slug: string }>();

  const { products, clearCart } = useContext(CartContext);

  const searchParams = useSearchParams();

  const router = useRouter();

  const consumptionMethodParam = searchParams.get("consumptionMethod");

  const isDelivery = consumptionMethodParam === "DELIVERY";

  const [isLoading, setIsLoading] = useState(false);

  const [isSearchingCep, setIsSearchingCep] = useState(false);

  const [isCalculatingDelivery, setIsCalculatingDelivery] = useState(false);

  const [paymentMethod, setPaymentMethod] = useState<OrderPaymentMethod>("PIX");

  const [deliveryQuote, setDeliveryQuote] = useState<DeliveryQuote | null>(
    null,
  );

  const [deliveryError, setDeliveryError] = useState("");

  const [createdOrder, setCreatedOrder] = useState<{
    id: number;
    accessToken: string;
    total: number;
    deliveryFee: number;
  } | null>(null);

  const submitLock = useRef(false);

  const quoteLock = useRef(false);

  const form = useForm<FormSchema>({
    resolver: zodResolver(formSchema),

    defaultValues: {
      name: "",
      phone: "",
      customerWhatsappOptIn: false,
      cpf: "",
      observations: "",

      deliveryZipCode: "",
      deliveryStreet: "",
      deliveryNumber: "",
      deliveryNeighborhood: "",
      deliveryCity: "",
      deliveryState: "",
      deliveryComplement: "",
      deliveryReference: "",
    },
  });

  // Acompanha as alterações do endereço.

  const watchedValues = form.watch();

  const currentAddress = getDeliveryAddress(watchedValues);

  const currentAddressKey = getAddressKey(currentAddress);

  const currentQuote =
    deliveryQuote?.addressKey === currentAddressKey
      ? deliveryQuote.result
      : null;

  const hasValidDeliveryQuote =
    currentQuote?.available === true && currentQuote.fee !== null;

  const subtotalInCents = products.reduce(
    (sum, product) => sum + Math.round(product.price * 100) * product.quantity,
    0,
  );

  const subtotal = subtotalInCents / 100;

  const deliveryFee =
    isDelivery && hasValidDeliveryQuote ? (currentQuote.fee ?? 0) : 0;

  const total = (subtotalInCents + Math.round(deliveryFee * 100)) / 100;

  const busy = isLoading || isSearchingCep || isCalculatingDelivery;

  const fieldsLocked = busy || createdOrder !== null;

  // Validação dos campos de endereço.

  function validateAddressFields(data: FormSchema) {
    form.clearErrors([...requiredAddressFields]);

    let valid = true;

    for (const field of requiredAddressFields) {
      if (!data[field].trim()) {
        form.setError(field, {
          message: "Campo obrigatório.",
        });

        valid = false;
      }
    }

    if (!/^\d{8}$/.test(data.deliveryZipCode.replace(/\D/g, ""))) {
      form.setError("deliveryZipCode", {
        message: "Informe um CEP válido.",
      });

      valid = false;
    }

    if (!validStates.includes(data.deliveryState.toUpperCase())) {
      form.setError("deliveryState", {
        message: "Informe uma UF válida.",
      });

      valid = false;
    }

    return valid;
  }

  // Consulta automática de CEP.

  const searchCep = async () => {
    if (fieldsLocked) return;

    const cep = form.getValues("deliveryZipCode").replace(/\D/g, "");

    form.clearErrors("deliveryZipCode");

    if (!/^\d{8}$/.test(cep)) {
      form.setError("deliveryZipCode", {
        message: "Informe um CEP válido.",
      });

      return;
    }

    setDeliveryQuote(null);
    setDeliveryError("");

    try {
      setIsSearchingCep(true);

      const response = await fetch(`https://viacep.com.br/ws/${cep}/json/`, {
        signal: AbortSignal.timeout(8000),
      });

      if (!response.ok) {
        throw new Error("Não foi possível consultar o CEP.");
      }

      const data = await response.json();

      if (data.erro) {
        throw new Error("CEP não encontrado.");
      }

      if (form.getValues("deliveryZipCode").replace(/\D/g, "") !== cep) {
        return;
      }

      form.setValue("deliveryStreet", data.logradouro || "");

      form.setValue("deliveryNeighborhood", data.bairro || "");

      form.setValue("deliveryCity", data.localidade || "");

      form.setValue("deliveryState", data.uf || "");

      form.clearErrors([
        "deliveryZipCode",
        "deliveryStreet",
        "deliveryNeighborhood",
        "deliveryCity",
        "deliveryState",
      ]);

      form.setFocus("deliveryNumber");
    } catch (error) {
      form.setError("deliveryZipCode", {
        message:
          error instanceof Error ? error.message : "Erro ao consultar o CEP.",
      });
    } finally {
      setIsSearchingCep(false);
    }
  };

  // Consulta o novo motor de cálculo do frete.

  const calculateShipping = async () => {
    if (fieldsLocked || quoteLock.current) {
      return;
    }

    setDeliveryQuote(null);
    setDeliveryError("");

    form.clearErrors("root");

    const data = form.getValues();

    if (!validateAddressFields(data)) {
      setDeliveryError("Preencha o endereço completo para calcular o frete.");

      return;
    }

    const address = getDeliveryAddress(data);

    const addressKey = getAddressKey(address);

    quoteLock.current = true;

    try {
      setIsCalculatingDelivery(true);

      const response = await fetch("/api/delivery/calculate", {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
        },

        body: JSON.stringify({
          slug,
          address,
        }),

        signal: AbortSignal.timeout(30000),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Não foi possível calcular o frete.");
      }

      const latestAddress = getDeliveryAddress(form.getValues());

      // Ignora respostas de endereços antigos.

      if (getAddressKey(latestAddress) !== addressKey) {
        return;
      }

      if (
        result.available !== true ||
        typeof result.fee !== "number" ||
        !Number.isFinite(result.fee) ||
        result.fee < 0
      ) {
        setDeliveryError(
          result.message || "Entrega indisponível para este endereço.",
        );

        return;
      }

      setDeliveryQuote({
        addressKey,
        result,
      });
    } catch (error) {
      setDeliveryError(
        error instanceof Error
          ? error.message
          : "Não foi possível calcular o frete.",
      );
    } finally {
      quoteLock.current = false;

      setIsCalculatingDelivery(false);
    }
  };

  // Finalização do pedido.

  const onSubmit = async (data: FormSchema) => {
    if (busy || submitLock.current) return;

    submitLock.current = true;

    try {
      setIsLoading(true);

      form.clearErrors("root");

      if (
        consumptionMethodParam !== "DELIVERY" &&
        consumptionMethodParam !== "TAKEAWAY"
      ) {
        throw new Error("Método de consumo inválido.");
      }

      // Reutiliza um pedido já criado caso o
      // checkout do Mercado Pago tenha falhado.

      let order = createdOrder;

      if (!order) {
        if (products.length === 0) {
          throw new Error("Seu carrinho está vazio.");
        }

        let address: DeliveryAddress | undefined;

        let expectedDeliveryFee: number | undefined;

        if (isDelivery) {
          if (!validateAddressFields(data)) {
            return;
          }

          address = getDeliveryAddress(data);

          const addressKey = getAddressKey(address);

          if (
            !deliveryQuote ||
            deliveryQuote.addressKey !== addressKey ||
            !deliveryQuote.result.available ||
            deliveryQuote.result.fee === null
          ) {
            throw new Error("Calcule o frete antes de continuar.");
          }

          expectedDeliveryFee = deliveryQuote.result.fee;
        }

        order = await createOrder({
          consumptionMethod: consumptionMethodParam as ConsumptionMethod,

          customerName: data.name,

          customerPhone: data.phone.replace(/\D/g, ""),

          customerWhatsappOptIn: data.customerWhatsappOptIn,

          customerCpf: data.cpf ? removeCpfPunctuation(data.cpf) : null,

          observations: data.observations,

          deliveryAddress: address,

          expectedDeliveryFee,

          expectedSubtotal: subtotal,

          products: products.map((product) => ({
            id: product.id,
            quantity: product.quantity,
          })),

          slug,
          paymentMethod,
        });

        setCreatedOrder(order);
      }

      // Salva o pedido no histórico do navegador.

      const historySaved = saveOrder(slug, {
        id: order.id,
        accessToken: order.accessToken,
      });

      const trackingUrl = `/${encodeURIComponent(slug)}/orders/${encodeURIComponent(
        order.accessToken,
      )}`;

      // Pagamento em dinheiro.

      if (paymentMethod === "CASH_ON_DELIVERY") {
        clearCart();

        onOpenChange(false);

        router.replace(trackingUrl);

        return;
      }

      // Evita encaminhar o cliente ao pagamento sem
      // conseguir recuperar seu pedido posteriormente.

      if (!historySaved) {
        throw new Error(
          "Não foi possível salvar seu pedido neste navegador. " +
            "Permita o armazenamento local antes de continuar.",
        );
      }

      // Pagamento online.

      const checkout = await createMercadoPagoCheckout({
        orderId: order.id,

        orderAccessToken: order.accessToken,

        slug,
      });

      // Identifica o pedido que está sendo pago.

      localStorage.setItem(`restaurant-checkout:${slug}`, order.accessToken);

      // O pedido já foi registrado e o checkout está disponível.

      clearCart();

      window.location.assign(checkout.checkoutUrl);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Não foi possível finalizar o pedido.";

      if (message.includes("Calcule o frete novamente")) {
        setDeliveryQuote(null);
      }

      form.setError("root", {
        message,
      });
    } finally {
      submitLock.current = false;

      setIsLoading(false);
    }
  };

  // Campos de texto reutilizáveis.

  function renderTextField(
    name: Exclude<keyof FormSchema, "customerWhatsappOptIn">,
    label: string,
    placeholder: string,
    maxLength: number,
    autoComplete?: string,
  ) {
    return (
      <FormField
        control={form.control}
        name={name}
        render={({ field }) => (
          <FormItem>
            <FormLabel>{label}</FormLabel>

            <FormControl>
              <Input
                {...field}
                placeholder={placeholder}
                maxLength={maxLength}
                autoComplete={autoComplete}
                disabled={fieldsLocked}
                onChange={(event) => {
                  field.onChange(
                    name === "deliveryState"
                      ? event.target.value.toUpperCase()
                      : event.target.value,
                  );
                }}
              />
            </FormControl>

            <FormMessage />
          </FormItem>
        )}
      />
    );
  }

  return (
    <Drawer
      open={open}
      onOpenChange={(nextOpen) => {
        if (!busy) {
          onOpenChange(nextOpen);
        }
      }}
    >
      <DrawerContent className="max-h-[90dvh]">
        <DrawerHeader>
          <DrawerTitle>Finalizar pedido</DrawerTitle>

          <DrawerDescription>
            {isDelivery
              ? "Informe seus dados e o endereço de entrega."
              : "Informe seus dados para retirar seu pedido."}
          </DrawerDescription>
        </DrawerHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">
          <div className="mx-auto w-full max-w-2xl">
            <Form {...form}>
              <form
                onSubmit={form.handleSubmit(onSubmit)}
                className="space-y-5"
              >
                {/* Modalidade do pedido */}

                <div className="rounded-lg border border-red-200 bg-red-50 p-3">
                  <p className="text-sm font-semibold text-red-800">
                    {isDelivery ? "Entrega em casa" : "Retirada na loja"}
                  </p>
                </div>

                {/* Dados do cliente */}

                <div className="space-y-4">
                  <h3 className="text-base font-semibold">Dados do cliente</h3>

                  {renderTextField(
                    "name",
                    "Nome completo *",
                    "Digite seu nome completo",
                    150,
                    "name",
                  )}

                  <FormField
                    control={form.control}
                    name="phone"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>WhatsApp *</FormLabel>

                        <FormControl>
                          <PatternFormat
                            format="(##) #####-####"
                            placeholder="(31) 99999-9999"
                            customInput={Input}
                            autoComplete="tel-national"
                            type="tel"
                            inputMode="tel"
                            disabled={fieldsLocked}
                            name={field.name}
                            value={field.value}
                            valueIsNumericString
                            onBlur={field.onBlur}
                            getInputRef={field.ref}
                            onValueChange={({ value }) => field.onChange(value)}
                          />
                        </FormControl>

                        <p className="text-xs text-muted-foreground">
                          Utilizaremos este número para entrar em contato sobre
                          seu pedido.
                        </p>

                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* Autorização para notificações pelo WhatsApp */}

                  <FormField
                    control={form.control}
                    name="customerWhatsappOptIn"
                    render={({ field }) => (
                      <FormItem className="space-y-3 rounded-xl border border-green-200 bg-green-50 p-4">
                        <div className="flex items-center gap-2">
                          <MessageCircleIcon className="h-5 w-5 shrink-0 text-green-700" />

                          <h4 className="text-sm font-semibold text-green-800">
                            Acompanhe também pelo WhatsApp
                          </h4>
                        </div>

                        <div className="flex items-start gap-3">
                          <FormControl>
                            <input
                              type="checkbox"
                              name={field.name}
                              ref={field.ref}
                              checked={field.value}
                              onBlur={field.onBlur}
                              onChange={(event) =>
                                field.onChange(event.target.checked)
                              }
                              disabled={fieldsLocked}
                              className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer rounded accent-green-700"
                            />
                          </FormControl>

                          <div className="min-w-0 flex-1 space-y-2">
                            <FormLabel className="cursor-pointer text-sm leading-relaxed text-green-900">
                              Desejo receber atualizações do meu pedido pelo
                              WhatsApp.
                            </FormLabel>

                            <p className="text-xs leading-relaxed text-green-700">
                              {isDelivery
                                ? "Avisaremos quando seu pedido for aceito e quando sair para entrega."
                                : "Avisaremos quando seu pedido for aceito e quando estiver pronto para retirada."}

                              {
                                " Caso seja cancelado, você também será avisado."
                              }
                            </p>
                          </div>
                        </div>

                        <p className="text-xs leading-relaxed text-muted-foreground">
                          Opcional. Você poderá acompanhar seu pedido pelo
                          aplicativo normalmente, mesmo sem ativar esta opção.
                        </p>

                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="cpf"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>CPF (opcional)</FormLabel>

                        <FormControl>
                          <PatternFormat
                            placeholder="000.000.000-00"
                            format="###.###.###-##"
                            customInput={Input}
                            autoComplete="off"
                            inputMode="numeric"
                            disabled={fieldsLocked}
                            name={field.name}
                            value={field.value}
                            valueIsNumericString
                            onBlur={field.onBlur}
                            getInputRef={field.ref}
                            onValueChange={({ value }) => field.onChange(value)}
                          />
                        </FormControl>

                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                {/* Endereço de entrega */}

                {isDelivery && (
                  <div className="space-y-4 border-t pt-5">
                    <h3 className="text-base font-semibold">
                      Endereço de entrega
                    </h3>

                    <p className="text-sm text-muted-foreground">
                      Informe onde deseja receber seu pedido.
                    </p>

                    <FormField
                      control={form.control}
                      name="deliveryZipCode"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>CEP *</FormLabel>

                          <div className="flex gap-2">
                            <FormControl>
                              <PatternFormat
                                format="#####-###"
                                placeholder="00000-000"
                                customInput={Input}
                                inputMode="numeric"
                                autoComplete="postal-code"
                                name={field.name}
                                value={field.value}
                                valueIsNumericString
                                onBlur={field.onBlur}
                                getInputRef={field.ref}
                                onValueChange={({ value }) =>
                                  field.onChange(value)
                                }
                                disabled={fieldsLocked}
                              />
                            </FormControl>

                            <Button
                              type="button"
                              variant="outline"
                              onClick={searchCep}
                              disabled={fieldsLocked}
                            >
                              {isSearchingCep ? (
                                <Loader2Icon className="h-4 w-4 animate-spin" />
                              ) : (
                                "Buscar CEP"
                              )}
                            </Button>
                          </div>

                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    {renderTextField(
                      "deliveryStreet",
                      "Rua / Avenida *",
                      "Nome da rua",
                      150,
                      "address-line1",
                    )}

                    <div className="grid grid-cols-3 gap-3">
                      {renderTextField("deliveryNumber", "Número *", "123", 20)}

                      <div className="col-span-2">
                        {renderTextField(
                          "deliveryNeighborhood",
                          "Bairro *",
                          "Seu bairro",
                          150,
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-3">
                      <div className="col-span-2">
                        {renderTextField(
                          "deliveryCity",
                          "Cidade *",
                          "Sua cidade",
                          150,
                          "address-level2",
                        )}
                      </div>

                      {renderTextField(
                        "deliveryState",
                        "Estado *",
                        "MG",
                        2,
                        "address-level1",
                      )}
                    </div>

                    {renderTextField(
                      "deliveryComplement",
                      "Complemento (opcional)",
                      "Casa, apartamento, bloco...",
                      150,
                      "address-line2",
                    )}

                    {renderTextField(
                      "deliveryReference",
                      "Ponto de referência (opcional)",
                      "Ex.: próximo à farmácia",
                      150,
                    )}

                    {/* Cálculo do frete */}

                    <div className="space-y-3 rounded-xl border bg-gray-50 p-4">
                      <div className="flex items-center gap-2">
                        <TruckIcon className="h-5 w-5 text-red-600" />

                        <h4 className="font-semibold">Taxa de entrega</h4>
                      </div>

                      <Button
                        type="button"
                        variant="outline"
                        onClick={calculateShipping}
                        disabled={fieldsLocked}
                        className="w-full border-red-200 text-red-700"
                      >
                        {isCalculatingDelivery ? (
                          <>
                            <Loader2Icon className="mr-2 h-4 w-4 animate-spin" />
                            Calculando frete...
                          </>
                        ) : hasValidDeliveryQuote ? (
                          "Recalcular frete"
                        ) : (
                          "Calcular frete"
                        )}
                      </Button>

                      {hasValidDeliveryQuote && currentQuote && (
                        <div className="space-y-2 rounded-lg border border-green-200 bg-green-50 p-3">
                          <div className="flex items-center gap-2 text-green-700">
                            <CheckCircle2Icon className="h-5 w-5" />

                            <span className="text-sm font-semibold">
                              Entrega disponível!
                            </span>
                          </div>

                          {currentQuote.distanceKm !== null && (
                            <p className="text-xs text-green-700">
                              {currentQuote.distanceIsEstimated
                                ? "Distância aproximada"
                                : "Distância do trajeto"}
                              :{" "}
                              {currentQuote.distanceKm.toLocaleString("pt-BR", {
                                maximumFractionDigits: 2,
                              })}{" "}
                              km
                            </p>
                          )}

                          <p className="text-lg font-bold text-green-800">
                            {deliveryFee === 0
                              ? "Frete grátis"
                              : formatCurrency(deliveryFee)}
                          </p>
                        </div>
                      )}

                      {deliveryQuote && !currentQuote && (
                        <p className="text-sm text-amber-700">
                          O endereço foi alterado. Calcule o frete novamente.
                        </p>
                      )}

                      {deliveryError && (
                        <p
                          role="alert"
                          className="rounded-lg bg-red-50 p-3 text-sm text-red-700"
                        >
                          {deliveryError}
                        </p>
                      )}

                      {!hasValidDeliveryQuote && !deliveryError && (
                        <p className="text-xs text-muted-foreground">
                          Calcule o frete para verificar se realizamos entregas
                          no seu endereço.
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* Observações */}

                <div className="space-y-3 border-t pt-5">
                  <FormField
                    control={form.control}
                    name="observations"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Observações (opcional)</FormLabel>

                        <FormControl>
                          <textarea
                            placeholder="Ex.: enviar talheres, retirar cebola..."
                            rows={3}
                            maxLength={500}
                            disabled={fieldsLocked}
                            className="w-full resize-none rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            {...field}
                          />
                        </FormControl>

                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                {/* Resumo financeiro */}

                <div className="space-y-4 rounded-xl border bg-gray-50 p-4">
                  <h3 className="font-semibold">Resumo do pedido</h3>

                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">
                      Subtotal dos produtos
                    </span>

                    <span className="font-medium">
                      {formatCurrency(
                        createdOrder
                          ? createdOrder.total - createdOrder.deliveryFee
                          : subtotal,
                      )}
                    </span>
                  </div>

                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">
                      Taxa de entrega
                    </span>

                    <span className="font-medium">
                      {createdOrder
                        ? formatCurrency(createdOrder.deliveryFee)
                        : !isDelivery
                          ? "Grátis"
                          : hasValidDeliveryQuote
                            ? deliveryFee === 0
                              ? "Grátis"
                              : formatCurrency(deliveryFee)
                            : "A calcular"}
                    </span>
                  </div>

                  <div className="flex items-center justify-between border-t pt-3">
                    <span className="font-semibold">Total do pedido</span>

                    <span className="text-xl font-bold text-red-600">
                      {createdOrder
                        ? formatCurrency(createdOrder.total)
                        : isDelivery && !hasValidDeliveryQuote
                          ? "A calcular"
                          : formatCurrency(total)}
                    </span>
                  </div>
                </div>

                {/* Formas de pagamento */}

                <div className="space-y-3 border-t pt-5">
                  <h3 className="text-base font-semibold">
                    Forma de pagamento
                  </h3>

                  {paymentOptions.map((option) => (
                    <label
                      key={option.value}
                      className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 transition-colors ${
                        paymentMethod === option.value
                          ? "border-red-700 bg-red-50"
                          : ""
                      }`}
                    >
                      <input
                        type="radio"
                        name="paymentMethod"
                        value={option.value}
                        checked={paymentMethod === option.value}
                        onChange={() => setPaymentMethod(option.value)}
                        disabled={fieldsLocked}
                        className="accent-red-700"
                      />

                      <span className="flex-1">
                        <span className="block font-medium">
                          {option.value === "CASH_ON_DELIVERY" && !isDelivery
                            ? "Dinheiro na retirada"
                            : option.title}
                        </span>

                        <span className="text-sm text-muted-foreground">
                          {option.value === "CASH_ON_DELIVERY" && !isDelivery
                            ? "Pague ao retirar seu pedido na loja."
                            : option.description}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>

                {/* Pedido criado */}

                {createdOrder && (
                  <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
                    Pedido #{createdOrder.id} registrado. Se o pagamento não
                    abriu, tente continuar novamente sem criar outro pedido.
                  </p>
                )}

                {/* Mensagens de erro */}

                {form.formState.errors.root?.message && (
                  <p
                    role="alert"
                    className="rounded-lg bg-red-50 p-3 text-sm text-red-700"
                  >
                    {form.formState.errors.root.message}
                  </p>
                )}

                {/* Finalização */}

                <DrawerFooter className="px-0">
                  <Button
                    type="submit"
                    variant="destructive"
                    className="w-full rounded-full text-white"
                    disabled={
                      busy ||
                      (!createdOrder &&
                        (products.length === 0 ||
                          (isDelivery && !hasValidDeliveryQuote)))
                    }
                  >
                    {isLoading && (
                      <Loader2Icon className="mr-2 h-4 w-4 animate-spin" />
                    )}

                    {isLoading
                      ? "Processando..."
                      : createdOrder && paymentMethod !== "CASH_ON_DELIVERY"
                        ? "Tentar pagamento novamente"
                        : isDelivery && !hasValidDeliveryQuote && !createdOrder
                          ? "Calcule o frete primeiro"
                          : paymentMethod === "CASH_ON_DELIVERY"
                            ? "Confirmar pedido"
                            : "Continuar para pagamento"}
                  </Button>

                  <DrawerClose asChild>
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full rounded-full"
                      disabled={busy}
                    >
                      {createdOrder ? "Fechar" : "Cancelar"}
                    </Button>
                  </DrawerClose>
                </DrawerFooter>
              </form>
            </Form>
          </div>
        </div>
      </DrawerContent>
    </Drawer>
  );
};

export default FinishOrderDialog;
