"use client"

/**
 * CLARA — textarea autosize del chat.
 *
 * Comportamiento:
 *   • Enter envía, Shift+Enter inserta línea nueva.
 *   • Autosize por contenido (max 200px) — sin librerías externas.
 *   • Botón Send con loader cuando `disabled` (= hay un thinking pendiente).
 *   • Limpia el text + reset height al enviar.
 *
 * No mantiene historial (eso vive en `<ChatPanel>`).
 */

import {
  type ChangeEvent,
  type KeyboardEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react"
import { Loader2, Send } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"

const MAX_HEIGHT_PX = 200

interface ChatInputProps {
  onSubmit: (text: string) => void
  disabled?: boolean
}

export default function ChatInput({ onSubmit, disabled = false }: ChatInputProps) {
  const [text, setText] = useState("")
  const taRef = useRef<HTMLTextAreaElement | null>(null)

  const adjustHeight = useCallback(() => {
    const ta = taRef.current
    if (!ta) return
    ta.style.height = "auto"
    ta.style.height = Math.min(ta.scrollHeight, MAX_HEIGHT_PX) + "px"
  }, [])

  // Re-ajustar cuando el contenido cambia desde fuera (defensivo).
  useEffect(() => {
    adjustHeight()
  }, [text, adjustHeight])

  const send = useCallback(() => {
    if (disabled) return
    const trimmed = text.trim()
    if (trimmed.length === 0) return
    onSubmit(trimmed)
    setText("")
    // El reset del autosize ocurre vía useEffect cuando text -> ""
  }, [disabled, text, onSubmit])

  const handleChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
    setText(e.target.value)
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault()
      send()
    }
  }

  const canSend = text.trim().length > 0 && !disabled

  return (
    <div className="relative">
      <Textarea
        ref={taRef}
        value={text}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        placeholder="Preguntale a CLARA por una entidad o pegá un NIT…"
        rows={1}
        disabled={disabled}
        aria-label="Mensaje al chat de CLARA"
        className="pr-14 min-h-[52px] max-h-[200px] py-3 leading-relaxed"
      />
      <Button
        type="button"
        size="icon"
        onClick={send}
        disabled={!canSend}
        aria-label={disabled ? "CLARA está pensando" : "Enviar mensaje"}
        className="absolute right-2 bottom-2 size-9"
      >
        {disabled ? (
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        ) : (
          <Send className="size-4" aria-hidden="true" />
        )}
      </Button>
      <p className="mt-2 text-[11px] text-clara-text-soft">
        Enter para enviar · Shift+Enter para línea nueva
      </p>
    </div>
  )
}

export { ChatInput }
