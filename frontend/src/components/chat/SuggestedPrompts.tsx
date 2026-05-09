"use client"

/**
 * CLARA — chips de sugerencias clickeables.
 *
 * Vive en dos lugares:
 *   1. Empty state del chat (variante normal, con label "Sugerencias").
 *   2. Encima del input cuando ya hay mensajes (variante `compact`).
 *
 * Lee `SUGGESTED_PROMPTS` de `intent.ts` — la única fuente de verdad para los
 * 3 prompts de demo.
 */

import { Sparkles } from "lucide-react"

import { SUGGESTED_PROMPTS } from "@/components/chat/intent"
import { cn } from "@/lib/utils"

interface SuggestedPromptsProps {
  onPick: (prompt: string) => void
  compact?: boolean
}

export default function SuggestedPrompts({
  onPick,
  compact = false,
}: SuggestedPromptsProps) {
  return (
    <div
      className={cn("flex flex-wrap gap-2", compact ? "" : "mt-6")}
      role="group"
      aria-label="Sugerencias rápidas para auditar"
    >
      {!compact ? (
        <span className="inline-flex items-center gap-1.5 text-xs text-clara-text-soft mr-1">
          <Sparkles className="size-3.5" aria-hidden="true" /> Sugerencias
        </span>
      ) : null}
      {SUGGESTED_PROMPTS.map((p) => (
        <button
          key={p.id}
          type="button"
          onClick={() => onPick(p.prompt)}
          className="inline-flex items-center rounded-full border border-clara-border bg-card px-3.5 py-1.5 text-sm text-foreground transition-all hover:border-clara-primary/50 hover:bg-clara-primary-soft focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
        >
          {p.label}
        </button>
      ))}
    </div>
  )
}

export { SuggestedPrompts }
