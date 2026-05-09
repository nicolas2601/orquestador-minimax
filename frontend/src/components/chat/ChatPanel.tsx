"use client"

/**
 * CLARA — Chat Panel (orquestador del flow conversacional).
 *
 * Es el corazón del dashboard: ChatGPT/Claude.ai-style. El usuario tipea en
 * lenguaje natural ("Auditá la alcaldía de Bucaramanga") o pega un NIT, y
 * CLARA renderiza la auditoría como respuesta del asistente, inline en el
 * chat, usando <CitizenOutput data={...} />.
 *
 * Responsabilidades:
 *   1. Mantener el array `messages` (discriminated union, role + status).
 *   2. Resolver intent (NIT explícito | alias | unmatched) vía `detectIntent`.
 *   3. Llamar a `auditEntidad(nit)` con AbortController y mapear errores
 *      tipados → `ErrorVariant` ciudadano.
 *   4. Persistir el history en localStorage (cap 30, JSON serializable).
 *   5. Auto-scroll al fondo cuando llega un mensaje nuevo.
 *   6. Empty state + suggested prompts cuando no hay history.
 *   7. Deeplink opcional vía `initialNit` (auto-envía un mensaje al mount).
 *   8. Deshabilitar el input mientras hay un thinking pendiente o el backend
 *      está offline (vía `useDashboard()` — best-effort, no rompe si no hay
 *      provider).
 *
 * Decisiones de diseño:
 *   • La hidratación del history se hace en `useEffect` (no en el initialState
 *     del useState) para no romper SSR — el server siempre arranca con `[]`.
 *   • Los IDs de mensaje usan `crypto.randomUUID()` con fallback a
 *     `Date.now()-Math.random()` para entornos viejos. Sin librerías.
 *   • El AbortController vive en un `useRef` para poder cancelar el call
 *     cuando el usuario manda otro mensaje en el medio.
 *   • Errores tipados de `api-client` (clases) se discriminan con
 *     `instanceof` — más robusto que matchear `error.name` (que se pierde
 *     después de minify).
 */

import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react"

import ChatInput from "@/components/chat/ChatInput"
import ChatMessageView, {
  type ChatMessage,
  type ErrorVariant,
} from "@/components/chat/ChatMessage"
import SuggestedPrompts from "@/components/chat/SuggestedPrompts"
import {
  SUGGESTED_PROMPTS,
  detectIntent,
  unmatchedHelpText,
} from "@/components/chat/intent"
import { DashboardContext } from "@/components/dashboard/use-dashboard"
import {
  EntidadNotFoundError,
  LLMUnavailableError,
  NetworkError,
  ServerError,
  TimeoutError,
  ToolsFailedError,
  ValidationError,
  auditEntidad,
} from "@/lib/api-client"
import { isValidNitFormat } from "@/lib/sample-nits"
import type { AuditResponse } from "@/lib/schemas"

/* ─────────────────────────────────────────────────────────────────────────── */
/* Constantes                                                                  */
/* ─────────────────────────────────────────────────────────────────────────── */

const STORAGE_KEY = "clara-chat-history"
const MAX_HISTORY = 30

/* ─────────────────────────────────────────────────────────────────────────── */
/* Helpers                                                                     */
/* ─────────────────────────────────────────────────────────────────────────── */

/** Genera un id estable para mensajes — UUID si está disponible, fallback si no. */
function newId(): string {
  if (typeof globalThis.crypto !== "undefined" && globalThis.crypto.randomUUID) {
    return globalThis.crypto.randomUUID()
  }
  return `m-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

/** Mapea un error del api-client a la `ErrorVariant` ciudadana del chat. */
function mapErrorToVariant(err: unknown): ErrorVariant {
  if (err instanceof EntidadNotFoundError) return "not_found"
  if (err instanceof ValidationError) return "invalid"
  if (err instanceof LLMUnavailableError) return "llm_unavailable"
  if (err instanceof ToolsFailedError) return "tools_failed"
  if (err instanceof TimeoutError) return "timeout"
  if (err instanceof NetworkError) return "network"
  if (err instanceof ServerError) return "unknown"
  return "unknown"
}

/** Texto introductorio del assistant cuando una auditoría tiene éxito. */
function introForSuccess(data: AuditResponse): string {
  return `Listo, revisé los contratos de ${data.entidad.nombre}. Te muestro qué encontré:`
}

/** Lee el history persistido. Devuelve `[]` si no hay nada o el JSON está roto. */
function readHistory(): ChatMessage[] {
  if (typeof window === "undefined") return []
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    // Filtro defensivo: descartá mensajes en estado `thinking` (no es serializable
    // un loading pendiente del runtime anterior — quedarían colgados para siempre).
    return parsed.filter((m): m is ChatMessage => {
      if (typeof m !== "object" || m === null) return false
      const candidate = m as { role?: unknown; status?: unknown }
      if (candidate.role !== "user" && candidate.role !== "assistant") return false
      if (candidate.role === "assistant" && candidate.status === "thinking") return false
      return true
    })
  } catch {
    return []
  }
}

/** Guarda el history en localStorage. Silencioso si falla (private mode, etc.). */
function writeHistory(messages: ChatMessage[]): void {
  if (typeof window === "undefined") return
  try {
    // No persistimos thinking states — son volátiles.
    const persistable = messages.filter(
      (m) => !(m.role === "assistant" && m.status === "thinking"),
    )
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(persistable))
  } catch {
    /* private mode / quota / SecurityError — ignorar. */
  }
}

/**
 * Best-effort: lee el `backendStatus` del DashboardContext sin reventar si el
 * provider no existe (storybook, test unitario aislado). Usa `useContext`
 * directo en vez del helper `useDashboard()` (que tira si ctx es null) para
 * mantener la regla de hooks: el hook se llama incondicionalmente en el top-
 * level del componente.
 */
function useBackendStatusSafe(): "checking" | "online" | "offline" | "unknown" {
  const ctx = useContext(DashboardContext)
  return ctx ? ctx.backendStatus : "unknown"
}

/* ─────────────────────────────────────────────────────────────────────────── */
/* Componente                                                                  */
/* ─────────────────────────────────────────────────────────────────────────── */

interface ChatPanelProps {
  /** Si está, el panel auto-envía "Auditá NIT {initialNit}" al montar. */
  initialNit?: string
}

export default function ChatPanel({ initialNit }: ChatPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [hydrated, setHydrated] = useState(false)

  const backendStatus = useBackendStatusSafe()
  const isBackendOffline = backendStatus === "offline"

  const isThinking = useMemo(
    () =>
      messages.some(
        (m) => m.role === "assistant" && m.status === "thinking",
      ),
    [messages],
  )

  // Refs:
  //   • endRef        → target del auto-scroll.
  //   • abortRef      → AbortController activo (cancelable por el siguiente envío).
  //   • didDeeplinkRef → guard para no auto-disparar el deeplink dos veces (StrictMode).
  const endRef = useRef<HTMLDivElement | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const didDeeplinkRef = useRef(false)

  /* ─────────── Hidratación localStorage (mount only) ─────────── */
  useEffect(() => {
    const stored = readHistory()
    if (stored.length > 0) setMessages(stored)
    setHydrated(true)
  }, [])

  /* ─────────── Persistir en localStorage cuando messages cambia ─────────── */
  useEffect(() => {
    if (!hydrated) return
    writeHistory(messages)
  }, [messages, hydrated])

  /* ─────────── Auto-scroll al fondo en cada mensaje nuevo ─────────── */
  useEffect(() => {
    if (!endRef.current) return
    endRef.current.scrollIntoView({ behavior: "smooth", block: "end" })
  }, [messages])

  /* ─────────── Cleanup del AbortController al desmontar ─────────── */
  useEffect(() => {
    return () => {
      abortRef.current?.abort()
    }
  }, [])

  /* ─────────────────────────────────────────────────────────────── */
  /* submitMessage — el flow principal.                              */
  /* ─────────────────────────────────────────────────────────────── */

  const submitMessage = useCallback(
    async (rawText: string) => {
      const text = rawText.trim()
      if (text.length === 0) return

      // Cancelar cualquier auditoría pendiente — la nueva pregunta gana.
      abortRef.current?.abort()

      // 1) Push del mensaje del usuario (siempre, sin importar el intent).
      const userMsg: ChatMessage = {
        id: newId(),
        role: "user",
        content: text,
        createdAt: Date.now(),
      }
      setMessages((prev) => capHistory([...prev, userMsg]))

      // 2) Resolver intent.
      const intent = detectIntent(text)

      // 2a) Sin NIT detectable → respuesta canned, no llamamos al backend.
      if (intent.source === "unmatched" || intent.nit === null) {
        const infoMsg: ChatMessage = {
          id: newId(),
          role: "assistant",
          createdAt: Date.now(),
          status: "info",
          text: unmatchedHelpText(),
        }
        setMessages((prev) => capHistory([...prev, infoMsg]))
        return
      }

      const targetNit = intent.nit

      // 2b) Validación de formato (defensa en profundidad — el regex de
      //     intent.ts ya filtra, pero por consistencia con backend).
      if (!isValidNitFormat(targetNit)) {
        const errorMsg: ChatMessage = {
          id: newId(),
          role: "assistant",
          createdAt: Date.now(),
          status: "error",
          nit: targetNit,
          errorVariant: "invalid",
        }
        setMessages((prev) => capHistory([...prev, errorMsg]))
        return
      }

      // 3) Push del placeholder "thinking".
      const thinkingId = newId()
      const thinkingMsg: ChatMessage = {
        id: thinkingId,
        role: "assistant",
        createdAt: Date.now(),
        status: "thinking",
      }
      setMessages((prev) => capHistory([...prev, thinkingMsg]))

      // 4) Call al backend con AbortController nuevo.
      const controller = new AbortController()
      abortRef.current = controller

      try {
        const data = await auditEntidad(targetNit, { signal: controller.signal })

        // Reemplazá el thinking por el success.
        setMessages((prev) =>
          prev.map((m) =>
            m.id === thinkingId
              ? {
                  id: thinkingId,
                  role: "assistant",
                  createdAt: Date.now(),
                  status: "success",
                  nit: targetNit,
                  data,
                  intro: introForSuccess(data),
                }
              : m,
          ),
        )
      } catch (err) {
        // Si el caller abortó (controller.signal), el usuario mandó otra
        // pregunta — limpiamos silenciosamente el thinking; NO mostramos
        // error porque ya hay un nuevo turn en curso.
        if (controller.signal.aborted) {
          setMessages((prev) => prev.filter((m) => m.id !== thinkingId))
          return
        }

        const variant = mapErrorToVariant(err)
        setMessages((prev) =>
          prev.map((m) =>
            m.id === thinkingId
              ? {
                  id: thinkingId,
                  role: "assistant",
                  createdAt: Date.now(),
                  status: "error",
                  nit: targetNit,
                  errorVariant: variant,
                }
              : m,
          ),
        )
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null
        }
      }
    },
    [],
  )

  /* ─────────── Deeplink: si vino `initialNit`, auto-disparar el primer turn. */
  useEffect(() => {
    if (!hydrated) return
    if (!initialNit) return
    if (didDeeplinkRef.current) return
    if (!isValidNitFormat(initialNit)) return
    // Solo deeplink si el chat arrancó vacío — si el usuario tiene historial
    // previo, no queremos pisarle la conversación con un auto-prompt.
    if (messages.length > 0) {
      didDeeplinkRef.current = true
      return
    }
    didDeeplinkRef.current = true
    void submitMessage(`Auditá NIT ${initialNit}`)
  }, [hydrated, initialNit, messages.length, submitMessage])

  /* ─────────── Render ─────────── */

  const inputDisabled = isThinking || isBackendOffline

  return (
    <div className="flex flex-col h-full">
      {/* Lista de mensajes — scrollable */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full max-w-3xl px-4 sm:px-6 py-6">
          {messages.length === 0 ? (
            <EmptyState onPick={(p) => void submitMessage(p)} />
          ) : (
            <div
              role="log"
              aria-live="polite"
              aria-relevant="additions"
              aria-label="Historial del chat con CLARA"
              className="space-y-6"
            >
              {messages.map((m) => (
                <ChatMessageView key={m.id} message={m} />
              ))}
            </div>
          )}
          <div ref={endRef} aria-hidden="true" />
        </div>
      </div>

      {/* Footer — chips compact + input */}
      <div className="border-t border-clara-border bg-background/95 backdrop-blur-sm">
        <div className="mx-auto w-full max-w-3xl px-4 sm:px-6 py-4 space-y-3">
          {messages.length > 0 ? (
            <SuggestedPrompts
              onPick={(p) => void submitMessage(p)}
              compact
            />
          ) : null}

          {isBackendOffline ? (
            <p
              role="status"
              className="text-xs text-clara-text-soft"
            >
              CLARA no puede conectarse al backend. Verificá que esté corriendo
              en localhost:8787 — el chat se rehabilita solo cuando vuelva.
            </p>
          ) : null}

          <ChatInput
            onSubmit={(t) => void submitMessage(t)}
            disabled={inputDisabled}
          />
        </div>
      </div>
    </div>
  )
}

/* ─────────────────────────────────────────────────────────────────────────── */
/* Empty state                                                                 */
/* ─────────────────────────────────────────────────────────────────────────── */

interface EmptyStateProps {
  onPick: (prompt: string) => void
}

function EmptyState({ onPick }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center text-center min-h-[60vh] py-10">
      {/* Logo grande — círculo con la "C" de CLARA, decorativo. */}
      <div
        aria-hidden="true"
        className="size-16 rounded-2xl bg-clara-primary text-primary-foreground text-3xl font-bold flex items-center justify-center mb-6 shadow-sm"
      >
        C
      </div>

      <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground">
        Hola, soy CLARA
      </h1>

      <p className="mt-3 max-w-xl text-sm sm:text-base text-clara-text-soft leading-relaxed">
        Te ayudo a auditar contratos públicos del SECOP II. Pasame un NIT (8 a
        15 dígitos) o el nombre de tu alcaldía y te explico qué pasa con la
        plata pública en lenguaje plano.
      </p>

      <div className="mt-8 w-full max-w-xl">
        <SuggestedPrompts onPick={onPick} />
      </div>

      {/* Pista de fallback — útil si no clickea ningún chip. */}
      <p className="mt-6 text-xs text-clara-text-soft">
        Hoy CLARA conoce {SUGGESTED_PROMPTS.length} entidades de Santander para
        el demo.
      </p>
    </div>
  )
}

/* ─────────────────────────────────────────────────────────────────────────── */
/* Cap del history a MAX_HISTORY (descarta los más viejos).                    */
/* ─────────────────────────────────────────────────────────────────────────── */

function capHistory(msgs: ChatMessage[]): ChatMessage[] {
  if (msgs.length <= MAX_HISTORY) return msgs
  return msgs.slice(msgs.length - MAX_HISTORY)
}

/* Re-exports (para que el shell pueda importar el panel sin pegarle a internals). */
export { ChatPanel }
export type { ChatPanelProps }
