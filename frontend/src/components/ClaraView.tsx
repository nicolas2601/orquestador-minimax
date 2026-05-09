"use client"

/**
 * CLARA — ClaraView client component.
 *
 * Es el corazón de la integración: dispara `auditEntidad(nit)` al montar,
 * mantiene un estado discriminated union (loading | success | error) y
 * traduce los errores tipados del api-client a microcopy ciudadano.
 *
 * Decisiones explícitas:
 *   • El "empty" (0 señales) NO es un estado de UI propio: se delega al
 *     <CitizenOutput>, que ya sabe pintar el caso "todo en orden". Acá
 *     solo nos importa loading | success | error.
 *   • Reintento manual con un retryToken (no auto-retry para no saturar el
 *     backend en demo). El AbortController se reinicializa en cada render
 *     gobernado por [nit, retryToken].
 *   • Errores `not_found` e `invalid_input` no muestran "Reintentar":
 *     reintentar el mismo NIT inválido es un noop. Mostramos chips de
 *     SAMPLE_NITS como salida natural.
 */

import { useEffect, useState } from "react"
import Link from "next/link"
import { RefreshCw } from "lucide-react"

import CitizenOutput from "@/components/CitizenOutput"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import {
  auditEntidad,
  EntidadNotFoundError,
  LLMUnavailableError,
  ToolsFailedError,
  ValidationError,
  TimeoutError,
  NetworkError,
} from "@/lib/api-client"
import type { AuditResponse } from "@/lib/schemas"
import { SAMPLE_NITS } from "@/lib/sample-nits"

// ─────────────────────────────────────────────────────────────────────────────
// Tipos de estado
// ─────────────────────────────────────────────────────────────────────────────

type ErrorVariant =
  | { kind: "invalid_input"; nit: string }
  | { kind: "not_found"; nit: string }
  | { kind: "llm_unavailable" }
  | { kind: "tools_failed" }
  | { kind: "timeout" }
  | { kind: "network" }
  | { kind: "unknown"; message?: string }

type AuditState =
  | { kind: "loading" }
  | { kind: "success"; data: AuditResponse }
  | { kind: "error"; error: ErrorVariant }

// ─────────────────────────────────────────────────────────────────────────────
// Mapper: error tipado del api-client → variante UI
// ─────────────────────────────────────────────────────────────────────────────

function classifyError(err: unknown, nit: string): ErrorVariant {
  if (err instanceof EntidadNotFoundError) return { kind: "not_found", nit: err.nit }
  if (err instanceof ValidationError) return { kind: "invalid_input", nit }
  if (err instanceof LLMUnavailableError) return { kind: "llm_unavailable" }
  if (err instanceof ToolsFailedError) return { kind: "tools_failed" }
  if (err instanceof TimeoutError) return { kind: "timeout" }
  if (err instanceof NetworkError) return { kind: "network" }
  return {
    kind: "unknown",
    message: err instanceof Error ? err.message : undefined,
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Componente
// ─────────────────────────────────────────────────────────────────────────────

const MAX_RETRIES = 3

export default function ClaraView({ nit }: { nit: string }) {
  const [state, setState] = useState<AuditState>({ kind: "loading" })
  const [retryToken, setRetryToken] = useState(0)
  const [retryCount, setRetryCount] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    let cancelled = false

    setState({ kind: "loading" })

    ;(async () => {
      try {
        const data = await auditEntidad(nit, { signal: controller.signal })
        if (!cancelled) setState({ kind: "success", data })
      } catch (err) {
        if (cancelled) return
        if (err instanceof DOMException && err.name === "AbortError") return
        setState({ kind: "error", error: classifyError(err, nit) })
      }
    })()

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [nit, retryToken])

  const handleRetry = () => {
    if (retryCount >= MAX_RETRIES) return
    setRetryCount((n) => n + 1)
    setRetryToken((n) => n + 1)
  }

  const retriesLeft = Math.max(0, MAX_RETRIES - retryCount)

  if (state.kind === "loading") {
    return (
      <div
        className="space-y-4 sm:space-y-5"
        aria-busy="true"
        aria-live="polite"
      >
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-44 w-full" />
        <p className="text-center text-sm text-clara-text-soft mt-6">
          Estamos revisando los contratos de esta entidad…
        </p>
      </div>
    )
  }

  if (state.kind === "success") {
    return <CitizenOutput data={state.data} />
  }

  // ── ERROR ───────────────────────────────────────────────────────────────
  return (
    <div className="space-y-4" aria-live="polite">
      <ErrorPanel
        error={state.error}
        onRetry={handleRetry}
        canRetry={retriesLeft > 0}
        retriesLeft={retriesLeft}
      />
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// ErrorPanel — un Alert por variante con microcopy ciudadano
// ─────────────────────────────────────────────────────────────────────────────

interface ErrorPanelProps {
  error: ErrorVariant
  onRetry: () => void
  canRetry: boolean
  retriesLeft: number
}

function ErrorPanel({ error, onRetry, canRetry, retriesLeft }: ErrorPanelProps) {
  switch (error.kind) {
    case "not_found":
      return (
        <>
          <Alert variant="info">
            <AlertTitle>No encontramos esa entidad</AlertTitle>
            <AlertDescription>
              Verificá el NIT o probá con uno de los ejemplos. CLARA solo conoce
              el snapshot del SECOP del 2026-05-06.
            </AlertDescription>
          </Alert>
          <SampleNitChips />
        </>
      )

    case "invalid_input":
      return (
        <>
          <Alert variant="warning">
            <AlertTitle>Ese NIT no parece válido</AlertTitle>
            <AlertDescription>
              Tiene que ser un número de 8 a 15 dígitos. Probá con uno de los
              ejemplos:
            </AlertDescription>
          </Alert>
          <SampleNitChips />
        </>
      )

    case "llm_unavailable":
      return (
        <Alert variant="warning">
          <AlertTitle>El análisis está saturado</AlertTitle>
          <AlertDescription>
            <p className="mb-3">
              MiniMax respondió que está pidiendo respiro. Esperá unos segundos
              y volvé a intentar.
            </p>
            <RetryButton
              onRetry={onRetry}
              canRetry={canRetry}
              retriesLeft={retriesLeft}
            />
          </AlertDescription>
        </Alert>
      )

    case "tools_failed":
      return (
        <Alert variant="warning">
          <AlertTitle>Una fuente pública no respondió</AlertTitle>
          <AlertDescription>
            <p className="mb-3">
              El SECOP a veces se cuelga. Te mostramos lo que pudimos cuando
              podamos.
            </p>
            <RetryButton
              onRetry={onRetry}
              canRetry={canRetry}
              retriesLeft={retriesLeft}
            />
          </AlertDescription>
        </Alert>
      )

    case "timeout":
      return (
        <Alert variant="warning">
          <AlertTitle>El análisis está tomando más de lo normal</AlertTitle>
          <AlertDescription>
            <p className="mb-3">
              Se demoró más de 15 segundos. Probá con otro NIT o esperá un
              momento.
            </p>
            <RetryButton
              onRetry={onRetry}
              canRetry={canRetry}
              retriesLeft={retriesLeft}
            />
          </AlertDescription>
        </Alert>
      )

    case "network":
      return (
        <Alert variant="destructive">
          <AlertTitle>No pudimos conectarnos al servidor</AlertTitle>
          <AlertDescription>
            <p className="mb-3">
              El backend de CLARA no respondió. ¿Está corriendo en
              localhost:8787? Probá refrescar la página en unos segundos.
            </p>
            <RetryButton
              onRetry={onRetry}
              canRetry={canRetry}
              retriesLeft={retriesLeft}
            />
          </AlertDescription>
        </Alert>
      )

    case "unknown":
      return (
        <Alert variant="destructive">
          <AlertTitle>Algo no anduvo bien</AlertTitle>
          <AlertDescription>
            <p className="mb-3">
              Pasó algo que no esperábamos. Si vuelve a fallar, avisanos.
            </p>
            <RetryButton
              onRetry={onRetry}
              canRetry={canRetry}
              retriesLeft={retriesLeft}
            />
          </AlertDescription>
        </Alert>
      )
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// RetryButton — extraído porque se repite en ~5 variantes
// ─────────────────────────────────────────────────────────────────────────────

interface RetryButtonProps {
  onRetry: () => void
  canRetry: boolean
  retriesLeft: number
}

function RetryButton({ onRetry, canRetry, retriesLeft }: RetryButtonProps) {
  if (!canRetry) {
    return (
      <p className="text-xs text-clara-text-soft">
        Ya intentamos varias veces. Probá refrescar la página o con otro NIT.
      </p>
    )
  }
  return (
    <Button onClick={onRetry} size="sm" variant="outline">
      <RefreshCw className="size-4" aria-hidden="true" />
      Reintentar
      {retriesLeft < 3 ? (
        <span className="ml-1 text-xs opacity-70">({retriesLeft} restantes)</span>
      ) : null}
    </Button>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// SampleNitChips — atajo para que el ciudadano pruebe con uno de los 3 NITs
// ─────────────────────────────────────────────────────────────────────────────

function SampleNitChips() {
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-foreground">
        O probá con uno de estos:
      </p>
      <div className="flex flex-wrap gap-2">
        {SAMPLE_NITS.map((s) => (
          <Link
            key={s.nit}
            href={`/clara/${s.nit}`}
            className="rounded-xl border border-clara-border bg-card px-4 py-3 text-left transition-all hover:border-clara-primary/40 hover:shadow-sm focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
          >
            <span className="block text-sm font-medium">{s.nombre}</span>
            <span className="block text-xs text-clara-text-soft">
              NIT {s.nit} · {s.hint}
            </span>
          </Link>
        ))}
      </div>
    </div>
  )
}
