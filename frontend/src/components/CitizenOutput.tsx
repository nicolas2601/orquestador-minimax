"use client"

import { motion, useReducedMotion } from "motion/react"
import ReactMarkdown from "react-markdown"
import { Download } from "lucide-react"

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Badge,
  severityVariant,
  severityLabel,
} from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { downloadDerechoPeticion } from "@/lib/download"
import type { AuditResponse } from "@/lib/schemas"

interface CitizenOutputProps {
  data: AuditResponse
}

/** Mapper severity_total → headline ciudadano (no jerga, voz cálida). */
function headlineForSeverity(severity: AuditResponse["severity_total"]): string {
  switch (severity) {
    case "alta":
      return "Necesita atención ciudadana"
    case "media":
      return "Pista para revisar"
    case "baja":
      return "Todo en orden aparente"
  }
}

/** Texto humano del esfuerzo ciudadano. */
function esfuerzoLabel(
  esfuerzo: "bajo" | "medio" | "alto",
): string {
  switch (esfuerzo) {
    case "bajo":
      return "Esfuerzo bajo"
    case "medio":
      return "Esfuerzo medio"
    case "alto":
      return "Esfuerzo alto"
  }
}

/** Badge circular con número de paso (1, 2, 3) — NO emojis. */
function StepNumber({ n }: { n: number }) {
  return (
    <span
      aria-hidden="true"
      className="size-7 rounded-full bg-clara-primary text-primary-foreground text-sm font-semibold flex items-center justify-center shrink-0"
    >
      {n}
    </span>
  )
}

function CitizenOutput({ data }: CitizenOutputProps) {
  const reduce = useReducedMotion()
  const motionProps = (delay: number) =>
    reduce
      ? { initial: false as const }
      : {
          initial: { opacity: 0, y: 8 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.3, delay },
        }

  const handleDownload = () =>
    downloadDerechoPeticion({
      markdown: data.derecho_peticion_md,
      entidadNombre: data.entidad.nombre,
      nit: data.entidad.nit,
    })

  const fechaFormateada = (() => {
    try {
      return new Date(data.generated_at).toLocaleDateString("es-CO", {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    } catch {
      return data.generated_at
    }
  })()

  const señales = data.evidencia.señales_disparadas
  const sinSeñales = señales.length === 0

  return (
    <article className="flex flex-col gap-5 sm:gap-6">
      {/* HEADER ENTIDAD */}
      <motion.div {...motionProps(0)}>
        <Card>
          <CardHeader>
            <CardTitle className="text-2xl sm:text-3xl">
              {data.entidad.nombre}
            </CardTitle>
            <p className="text-sm text-clara-text-soft">
              NIT {data.entidad.nit} · {data.entidad.departamento}
              {data.entidad.sector ? ` · ${data.entidad.sector}` : ""}
            </p>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-2">
            <Badge
              variant={severityVariant(data.severity_total)}
              aria-label={`Diagnóstico: ${headlineForSeverity(
                data.severity_total,
              )}`}
            >
              {headlineForSeverity(data.severity_total)}
            </Badge>
            {data.candidato_fuerte ? (
              <Badge
                variant="outline"
                aria-label="Marcado como candidato fuerte para revisión"
              >
                Candidato fuerte
              </Badge>
            ) : null}
          </CardContent>
        </Card>
      </motion.div>

      {/* PASO 1 — Qué pasa */}
      <motion.div {...motionProps(0.05)}>
        <Card>
          <CardHeader className="flex flex-row items-center gap-3 pb-2">
            <StepNumber n={1} />
            <h2 className="text-xl sm:text-2xl font-semibold tracking-tight">
              Qué pasa con tu plata
            </h2>
          </CardHeader>
          <CardContent>
            <div className="clara-prose">
              <ReactMarkdown>{data.que_pasa}</ReactMarkdown>
            </div>
          </CardContent>
        </Card>
      </motion.div>

      {/* PASO 2 — Qué significa */}
      <motion.div {...motionProps(0.1)}>
        <Card>
          <CardHeader className="flex flex-row items-center gap-3 pb-2">
            <StepNumber n={2} />
            <h2 className="text-xl sm:text-2xl font-semibold tracking-tight">
              Qué significa
            </h2>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="clara-prose">
              <ReactMarkdown>{data.que_significa}</ReactMarkdown>
            </div>

            {sinSeñales ? (
              <p className="text-sm text-clara-text-soft italic">
                No detectamos alertas críticas con las 3 señales que CLARA
                revisa hoy. Eso no significa que todo esté bien — significa
                que estas señales puntuales no se dispararon.
              </p>
            ) : (
              <ul className="space-y-3 list-none pl-0">
                {señales.map((s) => (
                  <li
                    key={s.id}
                    className="rounded-lg border border-clara-border bg-clara-surface-2 p-4"
                  >
                    <div className="flex flex-wrap items-center gap-2 mb-1.5">
                      <Badge
                        variant={severityVariant(s.severity)}
                        aria-label={severityLabel(s.severity)}
                      >
                        {severityLabel(s.severity)}
                      </Badge>
                      <strong className="text-sm sm:text-base font-semibold text-foreground">
                        {s.nombre}
                      </strong>
                    </div>
                    <p className="text-sm text-clara-text-soft leading-relaxed">
                      {s.evidencia}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </motion.div>

      {/* PASO 3 — Qué podés hacer */}
      <motion.div {...motionProps(0.15)}>
        <Card>
          <CardHeader className="flex flex-row items-center gap-3 pb-2">
            <StepNumber n={3} />
            <h2 className="text-xl sm:text-2xl font-semibold tracking-tight">
              Qué podés hacer
            </h2>
          </CardHeader>
          <CardContent>
            <ul className="space-y-4 list-none pl-0">
              {data.que_podes_hacer.map((accion, idx) => {
                const muestraDescarga =
                  accion.esfuerzo === "bajo" &&
                  Boolean(data.derecho_peticion_md)
                return (
                  <li
                    key={`${accion.titulo}-${idx}`}
                    className="rounded-lg border border-clara-border bg-clara-surface-2 p-4"
                  >
                    <div className="flex flex-wrap items-center gap-2 mb-1.5">
                      <Badge
                        variant="effort"
                        aria-label={esfuerzoLabel(accion.esfuerzo)}
                      >
                        {esfuerzoLabel(accion.esfuerzo)}
                      </Badge>
                      <h3 className="text-sm sm:text-base font-semibold text-foreground">
                        {accion.titulo}
                      </h3>
                    </div>
                    <p className="text-sm text-clara-text-soft leading-relaxed">
                      {accion.descripcion}
                    </p>
                    {muestraDescarga ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={handleDownload}
                        aria-label="Descargar plantilla del derecho de petición personalizada"
                        className="mt-3"
                      >
                        <Download aria-hidden="true" />
                        Descargar plantilla
                      </Button>
                    ) : null}
                  </li>
                )
              })}
            </ul>
          </CardContent>
        </Card>
      </motion.div>

      <p className={cn("mt-6 text-xs text-clara-text-soft")}>
        Generado el {fechaFormateada} · revisamos{" "}
        {data.evidencia.contratos_revisados}{" "}
        {data.evidencia.contratos_revisados === 1
          ? "contrato"
          : "contratos"}
        .
      </p>
    </article>
  )
}

export default CitizenOutput
export { CitizenOutput }
export type { CitizenOutputProps }
