"use client"

/**
 * CLARA — burbuja de mensaje del chat.
 *
 * Renderiza una entrada del array `messages` de `<ChatPanel>`. Cada variante
 * del discriminated union tiene su propio layout ciudadano:
 *
 *   user      → bubble alineado a la derecha (clara-primary).
 *   thinking  → avatar + spinner + microcopy.
 *   info      → avatar + Card con markdown (canned, p.ej. unmatched).
 *   success   → avatar + intro + <CitizenOutput data={...} /> inline.
 *   error     → avatar + Alert ciudadano (mapeo de errorVariant).
 *
 * No tiene estado propio: solo consume props.
 */

import { Loader2 } from "lucide-react"
import ReactMarkdown from "react-markdown"

import CitizenOutput from "@/components/CitizenOutput"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Card, CardContent } from "@/components/ui/card"
import { cn } from "@/lib/utils"
import type { AuditResponse } from "@/lib/schemas"

// ─────────────────────────────────────────────────────────────────────────────
// Tipos públicos — se reusan desde <ChatPanel>
// ─────────────────────────────────────────────────────────────────────────────

export type ErrorVariant =
  | "not_found"
  | "invalid"
  | "llm_unavailable"
  | "tools_failed"
  | "timeout"
  | "network"
  | "unknown"

export type ChatMessage =
  | {
      id: string
      role: "user"
      content: string
      createdAt: number
    }
  | {
      id: string
      role: "assistant"
      createdAt: number
      status: "thinking"
    }
  | {
      id: string
      role: "assistant"
      createdAt: number
      status: "success"
      nit: string
      data: AuditResponse
      intro: string
    }
  | {
      id: string
      role: "assistant"
      createdAt: number
      status: "info"
      text: string
    }
  | {
      id: string
      role: "assistant"
      createdAt: number
      status: "error"
      nit: string
      errorVariant: ErrorVariant
    }

// ─────────────────────────────────────────────────────────────────────────────
// Avatar — círculo con la "C" de CLARA. Decorativo (aria-hidden).
// ─────────────────────────────────────────────────────────────────────────────

function ClaraAvatar() {
  return (
    <div
      aria-hidden="true"
      className="size-8 shrink-0 rounded-full bg-clara-primary text-primary-foreground text-sm font-semibold flex items-center justify-center select-none"
    >
      C
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Microcopy de errores — voz ciudadana, 2da persona.
// ─────────────────────────────────────────────────────────────────────────────

interface ErrorCopy {
  variant: "info" | "warning" | "destructive"
  title: string
  description: string
}

function copyForError(variant: ErrorVariant): ErrorCopy {
  switch (variant) {
    case "not_found":
      return {
        variant: "info",
        title: "No encontramos esa entidad",
        description:
          "CLARA solo conoce los contratos del SECOP hasta el 6 de mayo de 2026. Probá con uno de los ejemplos en la sidebar.",
      }
    case "invalid":
      return {
        variant: "warning",
        title: "Ese NIT no parece válido",
        description:
          "Tiene que ser un número de 8 a 15 dígitos. Probá con uno de los ejemplos en el sidebar.",
      }
    case "llm_unavailable":
      return {
        variant: "warning",
        title: "El análisis está saturado",
        description:
          "MiniMax respondió que está pidiendo respiro. Esperá unos segundos y volvé a preguntar.",
      }
    case "tools_failed":
      return {
        variant: "warning",
        title: "Una fuente pública no respondió",
        description:
          "El SECOP a veces se cuelga. Probá de nuevo en un momento.",
      }
    case "timeout":
      return {
        variant: "warning",
        title: "El análisis tardó más de lo esperado",
        description:
          "Probá refrescar o intentá con otro NIT.",
      }
    case "network":
      return {
        variant: "destructive",
        title: "No pudimos conectarnos al backend",
        description:
          "Verificá que el servidor esté corriendo en localhost:8787 y volvé a intentar.",
      }
    case "unknown":
      return {
        variant: "destructive",
        title: "Pasó algo que no esperábamos",
        description: "Si vuelve a fallar, avisanos. Probá refrescar la página.",
      }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Componente principal
// ─────────────────────────────────────────────────────────────────────────────

interface ChatMessageProps {
  message: ChatMessage
}

function ChatMessageView({ message }: ChatMessageProps) {
  if (message.role === "user") {
    return (
      <div className="flex justify-end" data-role="user">
        <div
          className={cn(
            "max-w-[85%] rounded-2xl rounded-tr-md px-4 py-2.5",
            "bg-clara-primary text-primary-foreground",
            "text-sm leading-relaxed whitespace-pre-wrap break-words shadow-sm",
          )}
        >
          {message.content}
        </div>
      </div>
    )
  }

  // Todas las variantes de assistant comparten layout: avatar + body
  return (
    <div className="flex items-start gap-3" data-role="assistant">
      <ClaraAvatar />
      <div className="flex-1 min-w-0">
        <AssistantBody message={message} />
      </div>
    </div>
  )
}

function AssistantBody({
  message,
}: {
  message: Extract<ChatMessage, { role: "assistant" }>
}) {
  switch (message.status) {
    case "thinking":
      return (
        <div className="flex items-start gap-2 pt-1.5 text-sm text-clara-text-soft">
          <Loader2 className="size-4 animate-spin shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Estoy revisando los contratos públicos. Esto puede tomar hasta 90
            segundos porque consulto datos.gov.co y resumo en lenguaje claro.
          </span>
          <span className="sr-only">CLARA está pensando.</span>
        </div>
      )

    case "info":
      return (
        <Card className="bg-clara-surface-2 border-clara-border shadow-none">
          <CardContent className="p-5 pt-5">
            <div className="clara-prose">
              <ReactMarkdown>{message.text}</ReactMarkdown>
            </div>
          </CardContent>
        </Card>
      )

    case "success":
      return (
        <div className="space-y-4">
          <p className="text-sm text-clara-text-soft pt-1">{message.intro}</p>
          <CitizenOutput data={message.data} />
        </div>
      )

    case "error": {
      const copy = copyForError(message.errorVariant)
      return (
        <Alert variant={copy.variant}>
          <AlertTitle>{copy.title}</AlertTitle>
          <AlertDescription>{copy.description}</AlertDescription>
        </Alert>
      )
    }
  }
}

export default ChatMessageView
export { ChatMessageView as ChatMessage }
