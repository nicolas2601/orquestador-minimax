/**
 * CLARA — ruta dinámica /clara/[nit].
 *
 * Server Component (sin "use client"): valida el formato del NIT antes de
 * disparar el client component que hace el fetch. Si el NIT del URL es
 * inválido, no malgastamos un request al backend — mostramos el error
 * directamente con chips de NITs ejemplo.
 *
 * Next 16: `params` es `Promise<{ nit: string }>` y se accede con `await`.
 */

import Link from "next/link"

import ClaraView from "@/components/ClaraView"
import CitizenLayout from "@/components/CitizenLayout"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import {
  isValidNitFormat,
  normalizeNitInput,
  SAMPLE_NITS,
} from "@/lib/sample-nits"

interface PageProps {
  params: Promise<{ nit: string }>
}

// La auditoría es 100% dinámica (call al backend con LLM): nunca cachear.
export const dynamic = "force-dynamic"

export async function generateMetadata({ params }: PageProps) {
  const { nit } = await params
  const safe = normalizeNitInput(nit)
  return {
    title: `Auditoría ciudadana NIT ${safe} · CLARA`,
    description: `CLARA revisa los contratos públicos de la entidad con NIT ${safe} y te explica si hay algo raro con tu plata.`,
  }
}

export default async function ClaraPage({ params }: PageProps) {
  const { nit: rawNit } = await params
  const nit = normalizeNitInput(rawNit)

  // Si el NIT del URL no es válido, mostramos el error humano sin disparar el fetch.
  if (!isValidNitFormat(nit)) {
    return (
      <CitizenLayout>
        <div className="space-y-4">
          <Alert variant="warning">
            <AlertTitle>Ese NIT no parece válido</AlertTitle>
            <AlertDescription>
              Tiene que ser un número de 8 a 15 dígitos, sin guiones ni
              espacios. Probá con uno de los ejemplos:
            </AlertDescription>
          </Alert>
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
          <p className="text-sm text-clara-text-soft">
            <Link
              href="/"
              className="underline decoration-clara-primary/40 underline-offset-4 hover:decoration-clara-primary"
            >
              ← Volver al inicio
            </Link>
          </p>
        </div>
      </CitizenLayout>
    )
  }

  return (
    <CitizenLayout>
      <ClaraView nit={nit} />
    </CitizenLayout>
  )
}
