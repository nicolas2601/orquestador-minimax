"use client"

import { useState, type FormEvent } from "react"
import { useRouter } from "next/navigation"

import CitizenLayout from "@/components/CitizenLayout"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  SAMPLE_NITS,
  isValidNitFormat,
  normalizeNitInput,
} from "@/lib/sample-nits"

export default function Home() {
  const router = useRouter()
  const [nit, setNit] = useState("")
  const [error, setError] = useState<string | null>(null)

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const normalized = normalizeNitInput(nit)
    if (!isValidNitFormat(normalized)) {
      setError("El NIT debe tener entre 8 y 15 dígitos.")
      return
    }
    setError(null)
    router.push(`/clara/${normalized}`)
  }

  function handleChipClick(target: string) {
    setError(null)
    router.push(`/clara/${target}`)
  }

  return (
    <CitizenLayout>
      <section className="flex flex-col">
        <h1 className="text-3xl sm:text-5xl font-semibold tracking-tight leading-tight">
          ¿Qué hace tu alcaldía con tu plata?
        </h1>
        <p className="mt-4 text-base sm:text-lg text-clara-text-soft max-w-prose">
          Escribí el NIT de tu alcaldía o gobernación. CLARA revisa los
          contratos públicos del SECOP II y te explica, en lenguaje plano,
          si hay algo raro con tu plata pública.
        </p>

        <form
          onSubmit={handleSubmit}
          className="flex flex-col sm:flex-row gap-2 max-w-md mt-8"
          noValidate
        >
          <label htmlFor="nit-input" className="sr-only">
            NIT de la entidad pública
          </label>
          <Input
            id="nit-input"
            name="nit"
            value={nit}
            onChange={(e) => {
              setNit(e.target.value)
              if (error) setError(null)
            }}
            placeholder="NIT (ej. 890201213)"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="off"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "nit-error" : undefined}
            className="flex-1"
          />
          <Button type="submit" size="lg">
            Analizar
          </Button>
        </form>

        {error ? (
          <p
            id="nit-error"
            role="alert"
            className="mt-2 text-sm text-clara-danger"
          >
            {error}
          </p>
        ) : null}

        <div className="mt-8">
          <p className="text-sm text-clara-text-soft mb-3">
            ¿No tenés un NIT a mano? Probá con uno de estos:
          </p>
          <div className="flex flex-wrap gap-2">
            {SAMPLE_NITS.map((s) => (
              <button
                key={s.nit}
                type="button"
                onClick={() => handleChipClick(s.nit)}
                className="text-left rounded-xl border border-clara-border bg-card px-4 py-3 transition-all hover:border-clara-primary/40 hover:shadow-sm focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
                aria-label={`Analizar ${s.nombre}, NIT ${s.nit}`}
              >
                <span className="block text-sm font-medium text-foreground">
                  {s.nombre}
                </span>
                <span className="block text-xs text-clara-text-soft">
                  NIT {s.nit} · {s.hint}
                </span>
              </button>
            ))}
          </div>
        </div>

        <Card className="mt-12">
          <CardContent className="py-6">
            <h2 className="text-base font-semibold mb-3 text-foreground">
              Cómo funciona
            </h2>
            <ol className="space-y-2 text-sm text-clara-text-soft list-decimal pl-5">
              <li>
                Buscamos los contratos públicos de la entidad en el SECOP II.
              </li>
              <li>
                Revisamos 3 señales: objeto vago, mismo contratista en muchas
                entidades, sobrecostos vs vecinos.
              </li>
              <li>
                Te lo contamos en español plano y te damos un derecho de
                petición listo para imprimir.
              </li>
            </ol>
          </CardContent>
        </Card>
      </section>
    </CitizenLayout>
  )
}
