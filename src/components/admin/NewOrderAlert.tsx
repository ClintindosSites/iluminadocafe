"use client";

import { AlertCircle, BellRing, Volume2, VolumeX } from "lucide-react";
import Link from "next/link";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

const POLLING_INTERVAL = 5000;

const SOUND_INTERVAL = 5000;

const STORAGE_KEY = "iluminado-admin-sound-enabled";

interface NewOrderAlertContextValue {
  pendingCount: number;
  refreshPendingOrders: () => Promise<void>;
}

const NewOrderAlertContext = createContext<NewOrderAlertContextValue>({
  pendingCount: 0,
  refreshPendingOrders: async () => {},
});

export function useNewOrderAlert() {
  return useContext(NewOrderAlertContext);
}

export function NewOrderAlertProvider({ children }: { children: ReactNode }) {
  const [pendingCount, setPendingCount] = useState(0);

  const [soundEnabled, setSoundEnabled] = useState(false);

  const [audioReady, setAudioReady] = useState(false);

  const [connectionError, setConnectionError] = useState(false);

  const [audioError, setAudioError] = useState("");

  const [checked, setChecked] = useState(false);

  const audioContextRef = useRef<AudioContext | null>(null);

  const activeSoundsRef = useRef<Set<OscillatorNode>>(new Set());

  const requestRef = useRef<AbortController | null>(null);

  const stopSound = useCallback(() => {
    for (const oscillator of activeSoundsRef.current) {
      try {
        oscillator.stop();
      } catch {
        // O som já foi encerrado.
      }
    }

    activeSoundsRef.current.clear();
  }, []);

  // Recupera a preferência de áudio do navegador.

  useEffect(() => {
    try {
      setSoundEnabled(localStorage.getItem(STORAGE_KEY) === "true");
    } catch {
      // O armazenamento local pode estar indisponível.
    }
  }, []);

  // Consulta somente a quantidade de novos pedidos.

  const refreshPendingOrders = useCallback(async () => {
    requestRef.current?.abort();

    const controller = new AbortController();

    requestRef.current = controller;

    try {
      const response = await fetch("/api/admin/pedidos/pendentes", {
        cache: "no-store",

        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(10000),
        ]),
      });

      if (!response.ok) {
        throw new Error("Falha ao consultar pedidos.");
      }

      const data = await response.json();

      if (controller.signal.aborted) return;

      if (!Number.isInteger(data.count) || data.count < 0) {
        throw new Error("Resposta inválida.");
      }

      setPendingCount(data.count);

      setConnectionError(false);

      setChecked(true);
    } catch {
      if (!controller.signal.aborted) {
        setConnectionError(true);
      }
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = null;
      }
    }
  }, []);

  // Monitoramento global dos pedidos.

  useEffect(() => {
    const request = requestRef;

    void refreshPendingOrders();

    const interval = window.setInterval(() => {
      if (!request.current) {
        void refreshPendingOrders();
      }
    }, POLLING_INTERVAL);

    function handleVisibility() {
      if (document.visibilityState === "visible") {
        void refreshPendingOrders();
      }
    }

    document.addEventListener("visibilitychange", handleVisibility);

    window.addEventListener("online", refreshPendingOrders);

    return () => {
      window.clearInterval(interval);

      request.current?.abort();

      document.removeEventListener("visibilitychange", handleVisibility);

      window.removeEventListener("online", refreshPendingOrders);
    };
  }, [refreshPendingOrders]);

  // Libera o áudio após interação do administrador.

  const unlockAudio = useCallback(async () => {
    try {
      let context = audioContextRef.current;

      if (!context || context.state === "closed") {
        const newContext = new AudioContext();

        context = newContext;

        audioContextRef.current = newContext;

        newContext.onstatechange = () => {
          if (audioContextRef.current === newContext) {
            setAudioReady(newContext.state === "running");
          }
        };
      }

      if (context.state !== "running") {
        await context.resume();
      }

      const ready = context.state === "running";

      setAudioReady(ready);

      setAudioError(ready ? "" : "O navegador ainda não liberou o áudio.");

      return ready;
    } catch {
      setAudioReady(false);

      setAudioError("Não foi possível ativar o áudio neste navegador.");

      return false;
    }
  }, []);

  // Gera o toque de novos pedidos.

  const playSound = useCallback(() => {
    const context = audioContextRef.current;

    if (!context || context.state !== "running") {
      return;
    }

    stopSound();

    const start = context.currentTime + 0.02;

    const notes = [
      { frequency: 660, offset: 0 },
      { frequency: 880, offset: 0.25 },
      { frequency: 1046.5, offset: 0.5 },

      { frequency: 660, offset: 1 },
      { frequency: 880, offset: 1.25 },
      { frequency: 1046.5, offset: 1.5 },
    ];

    for (const note of notes) {
      const oscillator = context.createOscillator();

      const gain = context.createGain();

      const noteStart = start + note.offset;

      const noteEnd = noteStart + 0.22;

      oscillator.type = "sine";

      oscillator.frequency.setValueAtTime(note.frequency, noteStart);

      gain.gain.setValueAtTime(0.001, noteStart);

      gain.gain.exponentialRampToValueAtTime(0.2, noteStart + 0.025);

      gain.gain.exponentialRampToValueAtTime(0.001, noteEnd);

      oscillator.connect(gain);

      gain.connect(context.destination);

      activeSoundsRef.current.add(oscillator);

      oscillator.onended = () => {
        activeSoundsRef.current.delete(oscillator);

        oscillator.disconnect();

        gain.disconnect();
      };

      oscillator.start(noteStart);

      oscillator.stop(noteEnd);
    }
  }, [stopSound]);

  // Salva a preferência de áudio.

  function saveSoundPreference(enabled: boolean) {
    try {
      localStorage.setItem(STORAGE_KEY, String(enabled));
    } catch {
      // O alerta continua funcionando nesta sessão.
    }
  }

  async function enableSound() {
    const ready = await unlockAudio();

    if (!ready) return;

    setSoundEnabled(true);

    saveSoundPreference(true);

    playSound();
  }

  function disableSound() {
    stopSound();

    setSoundEnabled(false);

    saveSoundPreference(false);
  }

  async function testSound() {
    const ready = await unlockAudio();

    if (ready) {
      playSound();
    }
  }

  // Repete o alerta enquanto houver novos pedidos.

  const hasPendingOrders = pendingCount > 0;

  useEffect(() => {
    if (!soundEnabled || !audioReady || !hasPendingOrders || connectionError) {
      return;
    }

    playSound();

    const interval = window.setInterval(playSound, SOUND_INTERVAL);

    return () => {
      window.clearInterval(interval);

      stopSound();
    };
  }, [
    soundEnabled,
    audioReady,
    hasPendingOrders,
    connectionError,
    playSound,
    stopSound,
  ]);

  // Libera os recursos de áudio ao sair do painel.

  useEffect(() => {
    const audioRef = audioContextRef;

    return () => {
      stopSound();

      const context = audioRef.current;

      audioRef.current = null;

      if (context && context.state !== "closed") {
        context.onstatechange = null;

        void context.close().catch(() => {});
      }
    };
  }, [stopSound]);

  return (
    <NewOrderAlertContext.Provider
      value={{
        pendingCount,
        refreshPendingOrders,
      }}
    >
      <div className="border-b border-gray-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                hasPendingOrders
                  ? "bg-red-100 text-red-700"
                  : "bg-gray-100 text-gray-600"
              }`}
            >
              <BellRing size={21} />
            </div>

            <div aria-live="polite">
              <p className="text-sm font-semibold text-gray-900">
                Monitoramento de pedidos
              </p>

              <p className="text-xs text-gray-500">
                {connectionError
                  ? "Falha na conexão. Tentando reconectar..."
                  : !checked
                    ? "Consultando pedidos..."
                    : hasPendingOrders
                      ? `${pendingCount} aguardando aceitação`
                      : "Nenhum pedido aguardando aceitação"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {soundEnabled && audioReady ? (
              <button
                type="button"
                onClick={disableSound}
                className="flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-xs font-semibold text-green-700"
              >
                <Volume2 size={17} />
                Som ativado
              </button>
            ) : (
              <button
                type="button"
                onClick={enableSound}
                className="flex items-center gap-2 rounded-lg bg-amber-700 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-800"
              >
                <VolumeX size={17} />
                Ativar alertas sonoros
              </button>
            )}

            <button
              type="button"
              onClick={testSound}
              className="rounded-lg border px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
            >
              Testar som
            </button>
          </div>
        </div>

        {audioError && (
          <p className="mt-2 text-xs text-red-700">{audioError}</p>
        )}

        {connectionError && (
          <div
            role="alert"
            className="mt-3 flex items-center gap-2 rounded-lg bg-red-50 p-3 text-xs font-medium text-red-700"
          >
            <AlertCircle size={18} className="shrink-0" />
            Monitoramento temporariamente indisponível. Verifique sua conexão
            com a internet.
          </div>
        )}

        {!connectionError && hasPendingOrders && (
          <Link
            href="/admin/pedidos"
            className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-900"
          >
            <div className="flex items-center gap-3">
              <BellRing
                size={25}
                className="shrink-0 animate-pulse text-amber-700"
              />

              <div>
                <p className="font-bold">
                  {pendingCount === 1
                    ? "Novo pedido recebido!"
                    : `${pendingCount} novos pedidos recebidos!`}
                </p>

                <p className="text-xs">Existem pedidos aguardando aceitação.</p>
              </div>
            </div>

            <span className="rounded-lg bg-amber-700 px-4 py-2 text-sm font-semibold text-white">
              Ver pedidos
            </span>
          </Link>
        )}
      </div>
      {children}

      <div className="fixed bottom-4 right-4 z-50">
        {hasPendingOrders && !connectionError && (
          <Link
            href="/admin/pedidos"
            aria-label={`${pendingCount} pedidos aguardando aceitação`}
            className="flex items-center gap-2 rounded-full bg-red-700 px-4 py-3 text-sm font-bold text-white shadow-lg hover:bg-red-800"
          >
            <BellRing size={20} />

            {pendingCount === 1
              ? "1 novo pedido"
              : `${pendingCount} novos pedidos`}
          </Link>
        )}
      </div>
    </NewOrderAlertContext.Provider>
  );
}
