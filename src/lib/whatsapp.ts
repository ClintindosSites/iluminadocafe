import "server-only";

interface SendWhatsappTemplateInput {
  recipientPhone: string;
  templateName: string;
  parameters: string[];
  trackingPath: string;
}

interface WhatsappApiResponse {
  messages?: Array<{
    id: string;
  }>;

  error?: {
    code?: number;
    error_subcode?: number;
  };
}

export class WhatsappSendError extends Error {
  constructor(
    message: string,
    public readonly uncertain: boolean = false,
  ) {
    super(message);
    this.name = "WhatsappSendError";
  }
}

export async function sendWhatsappTemplate({
  recipientPhone,
  templateName,
  parameters,
  trackingPath,
}: SendWhatsappTemplateInput): Promise<string> {
  const enabled = process.env.WHATSAPP_ENABLED === "true";

  if (!enabled) {
    throw new WhatsappSendError(
      "Envio de notificações pelo WhatsApp desativado.",
    );
  }

  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;

  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;

  const apiVersion = process.env.WHATSAPP_API_VERSION || "v23.0";

  if (!accessToken || !phoneNumberId) {
    throw new WhatsappSendError("WhatsApp Cloud API não configurada.");
  }

  if (!/^55[1-9]{2}9\d{8}$/.test(recipientPhone)) {
    throw new WhatsappSendError("Número de WhatsApp do cliente inválido.");
  }

  if (!/^v\d+\.\d+$/.test(apiVersion) || !/^\d+$/.test(phoneNumberId)) {
    throw new WhatsappSendError("Configuração da API do WhatsApp inválida.");
  }

  const sanitizedParameters = parameters.map((parameter) => {
    const text = parameter
      .replace(/[\r\n\t]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    return {
      type: "text",
      text: text || "Não informado",
    };
  });

  let response: Response;

  try {
    response = await fetch(
      `https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`,
      {
        method: "POST",

        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },

        body: JSON.stringify({
          messaging_product: "whatsapp",

          recipient_type: "individual",

          to: recipientPhone,

          type: "template",

          template: {
            name: templateName,

            language: {
              code: "pt_BR",
            },

            components: [
              {
                type: "body",

                parameters: sanitizedParameters,
              },

              {
                type: "button",

                sub_type: "url",

                index: "0",

                parameters: [
                  {
                    type: "text",
                    text: trackingPath,
                  },
                ],
              },
            ],
          },
        }),

        cache: "no-store",

        signal: AbortSignal.timeout(15000),
      },
    );
  } catch {
    throw new WhatsappSendError(
      "Não foi possível confirmar o resultado do envio.",
      true,
    );
  }

  const result = (await response
    .json()
    .catch(() => null)) as WhatsappApiResponse | null;

  if (!response.ok) {
    const code = result?.error?.code ?? "desconhecido";

    throw new WhatsappSendError(
      `WhatsApp API: HTTP ${response.status}, código ${code}.`,
      response.status >= 500 || !result?.error,
    );
  }

  const messageId = result?.messages?.[0]?.id;

  if (!messageId) {
    throw new WhatsappSendError(
      "A API não retornou o identificador da mensagem.",
      true,
    );
  }

  return messageId;
}
