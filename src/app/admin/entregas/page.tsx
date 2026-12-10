"use client";

import { useEffect, useState } from "react";

import {
  DEFAULT_DELIVERY_MAX_DISTANCE_KM,
  DEFAULT_DELIVERY_RANGES,
} from "@/lib/delivery/defaults";
import { calculateDeliveryFee } from "@/lib/delivery/pricing";

type DeliveryPricingMethod = "BY_NEIGHBORHOOD" | "FIXED" | "BY_DISTANCE";

interface DeliveryRange {
  id?: string;
  minDistanceKm: number;
  maxDistanceKm: number;
  fee: number;
}

interface DeliveryArea {
  id?: string;
  neighborhood: string;
  city: string;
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
  ranges: DeliveryRange[];
  areas: DeliveryArea[];
}

const initialSettings: DeliverySettings = {
  deliveryEnabled: false,

  deliveryAddress: "",

  deliveryMaxDistanceKm: DEFAULT_DELIVERY_MAX_DISTANCE_KM,

  deliveryPricingMethod: "BY_NEIGHBORHOOD",

  deliveryFixedFee: 5,

  ranges: DEFAULT_DELIVERY_RANGES.map((range) => ({
    ...range,
  })),

  areas: [],
};

const pricingMethods: Array<{
  value: DeliveryPricingMethod;
  title: string;
  description: string;
}> = [
  {
    value: "BY_NEIGHBORHOOD",
    title: "Por bairro",
    description:
      "Defina um valor de entrega para cada bairro atendido. Não utiliza Google Maps.",
  },
  {
    value: "FIXED",
    title: "Taxa fixa",
    description:
      "Cobre o mesmo valor para todas as regiões atendidas. Não utiliza Google Maps.",
  },
  {
    value: "BY_DISTANCE",
    title: "Por quilometragem",
    description:
      "Calcule o trajeto até o cliente e aplique uma faixa de preço. Requer Google Routes API.",
  },
];

const states = [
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

const inputClass =
  "w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-amber-500 disabled:bg-gray-100";

const labelClass = "mb-2 block text-sm font-medium text-gray-700";

const sectionClass =
  "space-y-5 rounded-xl border border-gray-200 bg-white p-5 shadow-sm";

const primaryButtonClass =
  "rounded-lg bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-50";

const secondaryButtonClass =
  "rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50";

function formatCurrency(value: number) {
  return value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function numericValue(value: number) {
  return Number.isFinite(value) ? value : "";
}

export default function EntregasPage() {
  const [settings, setSettings] = useState<DeliverySettings>(initialSettings);

  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);

  const [googleMapsConfigured, setGoogleMapsConfigured] = useState(false);

  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const isByDistance = settings.deliveryPricingMethod === "BY_DISTANCE";

  const isFixed = settings.deliveryPricingMethod === "FIXED";

  const activeAreas = settings.areas.filter(
    (area) =>
      area.isActive &&
      area.estimatedDistanceKm <= settings.deliveryMaxDistanceKm,
  ).length;

  useEffect(() => {
    async function loadSettings() {
      try {
        const response = await fetch("/api/admin/entregas", {
          cache: "no-store",
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || "Erro ao carregar configurações.");
        }

        const savedSettings: DeliverySettings = data.settings;

        setSettings({
          ...savedSettings,

          ranges: savedSettings.ranges.length
            ? savedSettings.ranges
            : DEFAULT_DELIVERY_RANGES.map((range) => ({
                ...range,
              })),
        });

        setGoogleMapsConfigured(Boolean(data.googleMapsConfigured));

        setLoaded(true);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Erro ao carregar dados.",
        );
      } finally {
        setLoading(false);
      }
    }

    loadSettings();
  }, []);

  function updateSetting<K extends keyof DeliverySettings>(
    field: K,
    value: DeliverySettings[K],
  ) {
    setMessage("");

    setSettings((current) => ({
      ...current,
      [field]: value,
    }));
  }

  function updateRange(
    index: number,
    field: "minDistanceKm" | "maxDistanceKm" | "fee",
    value: number,
  ) {
    setMessage("");

    setSettings((current) => ({
      ...current,

      ranges: current.ranges.map((range, i) =>
        i === index ? { ...range, [field]: value } : range,
      ),
    }));
  }

  function addRange() {
    setMessage("");

    setSettings((current) => {
      if (current.ranges.length >= 30) {
        return current;
      }

      const last = current.ranges[current.ranges.length - 1];

      const minDistanceKm = last ? last.maxDistanceKm : 0;

      const maxDistanceKm = Math.min(minDistanceKm + 1, 100);

      if (!Number.isFinite(minDistanceKm) || maxDistanceKm <= minDistanceKm) {
        return current;
      }

      return {
        ...current,

        deliveryMaxDistanceKm: maxDistanceKm,

        ranges: [
          ...current.ranges,
          {
            minDistanceKm,
            maxDistanceKm,
            fee: last ? last.fee : 5,
          },
        ],
      };
    });
  }

  function removeRange(index: number) {
    setMessage("");

    setSettings((current) => ({
      ...current,

      ranges: current.ranges.filter((_, i) => i !== index),
    }));
  }

  function restoreDefaultRanges() {
    const confirmed = window.confirm(
      "Restaurar as taxas padrão e o limite de 7 km?",
    );

    if (!confirmed) return;

    setSettings((current) => ({
      ...current,

      deliveryMaxDistanceKm: DEFAULT_DELIVERY_MAX_DISTANCE_KM,

      ranges: DEFAULT_DELIVERY_RANGES.map((range) => ({
        ...range,
      })),
    }));

    setError("");

    setMessage("Taxas padrão restauradas. Salve para aplicar.");
  }

  function addArea() {
    setMessage("");

    setSettings((current) => {
      if (current.areas.length >= 500) {
        return current;
      }

      const last = current.areas[current.areas.length - 1];

      return {
        ...current,

        areas: [
          ...current.areas,
          {
            neighborhood: "",
            city: last?.city || "Belo Horizonte",
            state: last?.state || "MG",
            estimatedDistanceKm: 2,
            fee: 5,
            isActive: true,
          },
        ],
      };
    });
  }

  function updateArea<K extends keyof DeliveryArea>(
    index: number,
    field: K,
    value: DeliveryArea[K],
  ) {
    setMessage("");

    setSettings((current) => ({
      ...current,

      areas: current.areas.map((area, i) =>
        i === index ? { ...area, [field]: value } : area,
      ),
    }));
  }

  function removeArea(index: number) {
    const area = settings.areas[index];

    const confirmed = window.confirm(
      `Remover a região ${area.neighborhood || "selecionada"}?`,
    );

    if (!confirmed) return;

    setMessage("");

    setSettings((current) => ({
      ...current,

      areas: current.areas.filter((_, i) => i !== index),
    }));
  }

  function suggestAreaFee(index: number) {
    const area = settings.areas[index];

    try {
      const result = calculateDeliveryFee(
        area.estimatedDistanceKm,
        settings.deliveryMaxDistanceKm,
        settings.ranges,
      );

      if (!result.available || result.fee === null) {
        setError("Não existe uma faixa válida para essa distância.");

        return;
      }

      updateArea(index, "fee", result.fee);

      setError("");
    } catch {
      setError("Confira a distância e as faixas de entrega.");
    }
  }

  async function saveSettings() {
    if (saving || !loaded) return;

    setSaving(true);
    setMessage("");
    setError("");

    try {
      const response = await fetch("/api/admin/entregas", {
        method: "PUT",

        headers: {
          "Content-Type": "application/json",
        },

        body: JSON.stringify(settings),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Não foi possível salvar.");
      }

      setSettings(data.settings);

      setGoogleMapsConfigured(Boolean(data.googleMapsConfigured));

      setMessage("Configurações de entrega salvas com sucesso!");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erro ao salvar configurações.",
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="py-12 text-center text-gray-500">
        Carregando configurações de entrega...
      </div>
    );
  }

  if (!loaded) {
    return (
      <div className="space-y-4 rounded-xl border border-red-200 bg-red-50 p-5">
        <p className="text-sm text-red-700">
          {error || "Não foi possível carregar os dados."}
        </p>

        <button
          type="button"
          onClick={() => window.location.reload()}
          className={secondaryButtonClass}
        >
          Tentar novamente
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Taxas de entrega</h1>

        <p className="mt-1 text-sm text-gray-500">
          Configure as regiões atendidas e os valores cobrados dos clientes.
        </p>
      </div>

      {message && (
        <div
          role="status"
          className="rounded-lg bg-green-50 p-4 text-sm text-green-700"
        >
          {message}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-lg bg-red-50 p-4 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      <fieldset disabled={saving} className="min-w-0 space-y-6">
        {/* CONFIGURAÇÕES GERAIS */}

        <section className={sectionClass}>
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-semibold text-gray-900">
                Entregas pelo motoboy
              </h2>

              <p className="text-sm text-gray-500">
                Ative ou desative a modalidade de entrega.
              </p>
            </div>

            <button
              type="button"
              aria-pressed={settings.deliveryEnabled}
              onClick={() =>
                updateSetting("deliveryEnabled", !settings.deliveryEnabled)
              }
              className={`rounded-full px-4 py-2 text-sm font-semibold ${
                settings.deliveryEnabled
                  ? "bg-green-100 text-green-700"
                  : "bg-gray-100 text-gray-600"
              }`}
            >
              {settings.deliveryEnabled ? "Ativado" : "Desativado"}
            </button>
          </div>

          <label className="block">
            <span className={labelClass}>
              Endereço de origem do restaurante
            </span>

            <input
              value={settings.deliveryAddress}
              onChange={(event) =>
                updateSetting("deliveryAddress", event.target.value)
              }
              maxLength={300}
              className={inputClass}
              placeholder="Rua, número, bairro, cidade e CEP"
            />

            <span className="mt-2 block text-xs text-gray-500">
              Endereço de saída das entregas.
            </span>
          </label>

          <label className="block">
            <span className={labelClass}>
              Distância máxima de atendimento (km)
            </span>

            <input
              type="number"
              min="0.1"
              max="100"
              step="0.1"
              value={numericValue(settings.deliveryMaxDistanceKm)}
              onChange={(event) =>
                updateSetting(
                  "deliveryMaxDistanceKm",
                  event.target.valueAsNumber,
                )
              }
              className={`${inputClass} max-w-xs`}
            />

            <span className="mt-2 block text-xs text-gray-500">
              {isByDistance
                ? "Limite calculado pelo trajeto."
                : "Limite baseado na distância estimada dos bairros cadastrados."}
            </span>
          </label>
        </section>

        {/* MÉTODOS DE COBRANÇA */}

        <section className={sectionClass}>
          <div>
            <h2 className="font-semibold text-gray-900">Método de cobrança</h2>

            <p className="mt-1 text-sm text-gray-500">
              Escolha como o frete será calculado.
            </p>
          </div>

          <div className="grid gap-3 lg:grid-cols-3">
            {pricingMethods.map((method) => {
              const selected = settings.deliveryPricingMethod === method.value;

              return (
                <label
                  key={method.value}
                  className={`cursor-pointer rounded-xl border p-4 transition-colors ${
                    selected
                      ? "border-amber-500 bg-amber-50"
                      : "border-gray-200 hover:bg-gray-50"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="deliveryPricingMethod"
                      checked={selected}
                      onChange={() =>
                        updateSetting("deliveryPricingMethod", method.value)
                      }
                      className="accent-amber-600"
                    />

                    <span className="font-semibold text-gray-900">
                      {method.title}
                    </span>
                  </div>

                  <p className="mt-2 text-xs leading-relaxed text-gray-600">
                    {method.description}
                  </p>
                </label>
              );
            })}
          </div>

          {isFixed && (
            <label className="block">
              <span className={labelClass}>Valor fixo da entrega (R$)</span>

              <input
                type="number"
                min="0"
                max="10000"
                step="0.01"
                value={numericValue(settings.deliveryFixedFee)}
                onChange={(event) =>
                  updateSetting("deliveryFixedFee", event.target.valueAsNumber)
                }
                className={`${inputClass} max-w-xs`}
              />

              <span className="mt-2 block text-xs text-gray-500">
                Informe 0 para oferecer frete grátis.
              </span>
            </label>
          )}

          {isByDistance && (
            <div
              className={`rounded-lg p-4 text-sm ${
                googleMapsConfigured
                  ? "bg-green-50 text-green-700"
                  : "bg-amber-50 text-amber-800"
              }`}
            >
              {googleMapsConfigured
                ? "Chave do Google Maps configurada. A integração ainda precisa ser testada."
                : "Google Maps não configurado. Utilize cobrança por bairro ou taxa fixa, ou configure a Google Routes API."}
            </div>
          )}
        </section>

        {/* REGIÕES DE ENTREGA */}

        {!isByDistance && (
          <section className={sectionClass}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold text-gray-900">
                  Regiões de entrega
                </h2>

                <p className="mt-1 text-sm text-gray-500">
                  Cadastre os bairros atendidos pelo estabelecimento.
                </p>
              </div>

              <button
                type="button"
                onClick={addArea}
                disabled={settings.areas.length >= 500}
                className={primaryButtonClass}
              >
                + Adicionar bairro
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg bg-gray-50 p-4">
                <p className="text-xs text-gray-500">Regiões cadastradas</p>

                <p className="mt-1 text-2xl font-bold text-gray-900">
                  {settings.areas.length}
                </p>
              </div>

              <div className="rounded-lg bg-green-50 p-4">
                <p className="text-xs text-green-700">Regiões disponíveis</p>

                <p className="mt-1 text-2xl font-bold text-green-700">
                  {activeAreas}
                </p>
              </div>
            </div>

            {settings.areas.length === 0 && (
              <div className="rounded-lg border border-dashed border-gray-300 p-8 text-center">
                <p className="font-medium text-gray-700">
                  Nenhum bairro cadastrado
                </p>

                <p className="mt-2 text-sm text-gray-500">
                  Adicione os bairros em que deseja realizar entregas.
                </p>
              </div>
            )}

            <div className="space-y-4">
              {settings.areas.map((area, index) => {
                const outsideLimit =
                  area.estimatedDistanceKm > settings.deliveryMaxDistanceKm;

                return (
                  <div
                    key={area.id ?? `area-${index}`}
                    className="space-y-4 rounded-xl border border-gray-200 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-semibold text-gray-900">
                        {area.neighborhood || `Nova região ${index + 1}`}
                      </h3>

                      <span
                        className={`rounded-full px-3 py-1 text-xs font-medium ${
                          !area.isActive
                            ? "bg-gray-100 text-gray-600"
                            : outsideLimit
                              ? "bg-red-100 text-red-700"
                              : "bg-green-100 text-green-700"
                        }`}
                      >
                        {!area.isActive
                          ? "Inativo"
                          : outsideLimit
                            ? "Fora do limite"
                            : "Ativo"}
                      </span>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-3">
                      <label>
                        <span className={labelClass}>Bairro</span>

                        <input
                          value={area.neighborhood}
                          maxLength={150}
                          placeholder="Ex.: Pindorama"
                          onChange={(event) =>
                            updateArea(
                              index,
                              "neighborhood",
                              event.target.value,
                            )
                          }
                          className={inputClass}
                        />
                      </label>

                      <label>
                        <span className={labelClass}>Cidade</span>

                        <input
                          value={area.city}
                          maxLength={150}
                          placeholder="Belo Horizonte"
                          onChange={(event) =>
                            updateArea(index, "city", event.target.value)
                          }
                          className={inputClass}
                        />
                      </label>

                      <label>
                        <span className={labelClass}>Estado</span>

                        <select
                          value={area.state}
                          onChange={(event) =>
                            updateArea(index, "state", event.target.value)
                          }
                          className={inputClass}
                        >
                          {states.map((state) => (
                            <option key={state} value={state}>
                              {state}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <label>
                        <span className={labelClass}>
                          Distância aproximada (km)
                        </span>

                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.1"
                          value={numericValue(area.estimatedDistanceKm)}
                          onChange={(event) =>
                            updateArea(
                              index,
                              "estimatedDistanceKm",
                              event.target.valueAsNumber,
                            )
                          }
                          className={inputClass}
                        />
                      </label>

                      {isFixed ? (
                        <div>
                          <p className={labelClass}>Taxa aplicada</p>

                          <div className="rounded-lg bg-gray-50 px-4 py-3 font-semibold text-gray-800">
                            {formatCurrency(settings.deliveryFixedFee)}
                          </div>
                        </div>
                      ) : (
                        <label>
                          <span className={labelClass}>
                            Taxa de entrega (R$)
                          </span>

                          <input
                            type="number"
                            min="0"
                            max="10000"
                            step="0.01"
                            value={numericValue(area.fee)}
                            onChange={(event) =>
                              updateArea(
                                index,
                                "fee",
                                event.target.valueAsNumber,
                              )
                            }
                            className={inputClass}
                          />
                        </label>
                      )}
                    </div>

                    {outsideLimit && (
                      <p className="rounded-lg bg-red-50 p-3 text-xs text-red-700">
                        Esta região está acima do limite máximo de atendimento e
                        não receberá pedidos de entrega.
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 pt-3">
                      <label className="flex cursor-pointer items-center gap-2 text-sm text-gray-700">
                        <input
                          type="checkbox"
                          checked={area.isActive}
                          onChange={(event) =>
                            updateArea(index, "isActive", event.target.checked)
                          }
                          className="h-4 w-4 accent-amber-600"
                        />
                        Região ativa
                      </label>

                      <div className="flex flex-wrap gap-2">
                        {!isFixed && (
                          <button
                            type="button"
                            onClick={() => suggestAreaFee(index)}
                            className={secondaryButtonClass}
                          >
                            Sugerir taxa
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => removeArea(index)}
                          className="rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50"
                        >
                          Remover bairro
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <p className="text-xs leading-relaxed text-gray-500">
              As distâncias são estimativas cadastradas pelo administrador.
              Utilize os nomes de bairros reconhecidos pelo ViaCEP.
            </p>
          </section>
        )}

        {/* FAIXAS DE QUILOMETRAGEM */}

        <section className={sectionClass}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold text-gray-900">
                Faixas de quilometragem
              </h2>

              <p className="mt-1 text-sm text-gray-500">
                {isByDistance
                  ? "Defina quanto será cobrado em cada distância."
                  : "Tabela de referência para sugerir taxas aos bairros."}
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={restoreDefaultRanges}
                className={secondaryButtonClass}
              >
                Restaurar taxas padrão
              </button>

              <button
                type="button"
                onClick={addRange}
                disabled={settings.ranges.length >= 30}
                className={primaryButtonClass}
              >
                + Adicionar faixa
              </button>
            </div>
          </div>

          <div className="space-y-4">
            {settings.ranges.map((range, index) => (
              <div
                key={range.id ?? `range-${index}`}
                className="grid gap-3 rounded-lg border border-gray-200 p-4 sm:grid-cols-4"
              >
                <label>
                  <span className={labelClass}>Distância inicial (km)</span>

                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.1"
                    value={numericValue(range.minDistanceKm)}
                    onChange={(event) =>
                      updateRange(
                        index,
                        "minDistanceKm",
                        event.target.valueAsNumber,
                      )
                    }
                    className={inputClass}
                  />
                </label>

                <label>
                  <span className={labelClass}>Distância final (km)</span>

                  <input
                    type="number"
                    min="0.1"
                    max="100"
                    step="0.1"
                    value={numericValue(range.maxDistanceKm)}
                    onChange={(event) =>
                      updateRange(
                        index,
                        "maxDistanceKm",
                        event.target.valueAsNumber,
                      )
                    }
                    className={inputClass}
                  />
                </label>

                <label>
                  <span className={labelClass}>Taxa (R$)</span>

                  <input
                    type="number"
                    min="0"
                    max="10000"
                    step="0.01"
                    value={numericValue(range.fee)}
                    onChange={(event) =>
                      updateRange(index, "fee", event.target.valueAsNumber)
                    }
                    className={inputClass}
                  />
                </label>

                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={() => removeRange(index)}
                    className="w-full rounded-lg border border-red-200 px-3 py-2.5 text-sm font-medium text-red-600 hover:bg-red-50"
                  >
                    Remover faixa
                  </button>
                </div>
              </div>
            ))}

            {settings.ranges.length === 0 && (
              <p className="rounded-lg bg-gray-50 p-5 text-center text-sm text-gray-500">
                Nenhuma faixa cadastrada.
              </p>
            )}
          </div>
        </section>
      </fieldset>

      {/* SALVAR CONFIGURAÇÕES */}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <p className="text-sm text-gray-500">
          As alterações só serão aplicadas após salvar.
        </p>

        <button
          type="button"
          onClick={saveSettings}
          disabled={saving || !loaded}
          className="rounded-lg bg-amber-600 px-6 py-3 font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
        >
          {saving ? "Salvando..." : "Salvar configurações"}
        </button>
      </div>
    </div>
  );
}
