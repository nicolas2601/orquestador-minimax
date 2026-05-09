/**
 * CLARA — detección de intent simple para el chat.
 *
 * El chat acepta lenguaje natural ("auditá la alcaldía de Bucaramanga") o
 * NITs explícitos ("890201213"). Esta capa decide si vamos a llamar al
 * endpoint /audit y con qué NIT, o si respondemos con un mensaje canned.
 *
 * Es deterministic (sin LLM): suficiente para el alcance del MVP y
 * compatible con el openspec (el backend solo expone /audit con nit_entidad).
 */

import { SAMPLE_NITS } from "@/lib/sample-nits"

/** Mapa de keywords de entidad → NIT. Lower-case para match insensible. */
const ENTITY_ALIASES: ReadonlyArray<{ keywords: readonly string[]; nit: string; nombre: string }> = [
  {
    keywords: ["bucaramanga"],
    nit: "890201213",
    nombre: "Alcaldía de Bucaramanga",
  },
  {
    keywords: ["floridablanca", "florida blanca"],
    nit: "890501434",
    nombre: "Alcaldía de Floridablanca",
  },
  {
    keywords: ["gobernacion santander", "gobernación santander", "gobernacion de santander", "gobernación de santander", "gobernacion del santander"],
    nit: "890205565",
    nombre: "Gobernación de Santander",
  },
] as const

export interface IntentResult {
  /** El NIT a auditar, si pudimos resolver uno. */
  nit: string | null
  /** Cómo lo resolvimos: NIT explícito, alias por nombre, o no se detectó. */
  source: "explicit_nit" | "alias_match" | "unmatched"
  /** Nombre legible de la entidad detectada (si vino por alias). */
  resolvedNombre?: string
  /** Texto original que el usuario tipeó. */
  raw: string
}

const NIT_REGEX = /\b\d{8,15}\b/

/** Saca acentos para match más laxo. */
function deburr(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "")
}

/** Extrae intent del mensaje del usuario. */
export function detectIntent(message: string): IntentResult {
  const raw = message.trim()
  if (raw.length === 0) {
    return { nit: null, source: "unmatched", raw }
  }

  // 1. NIT explícito (8-15 dígitos consecutivos)
  const nitMatch = raw.match(NIT_REGEX)
  if (nitMatch) {
    return {
      nit: nitMatch[0],
      source: "explicit_nit",
      raw,
    }
  }

  // 2. Match por alias / nombre conocido
  const lowered = deburr(raw.toLowerCase())
  for (const alias of ENTITY_ALIASES) {
    for (const keyword of alias.keywords) {
      if (lowered.includes(deburr(keyword))) {
        return {
          nit: alias.nit,
          source: "alias_match",
          resolvedNombre: alias.nombre,
          raw,
        }
      }
    }
  }

  return { nit: null, source: "unmatched", raw }
}

/** Sugerencias rápidas que el usuario puede clickear (chips arriba del input). */
export const SUGGESTED_PROMPTS: ReadonlyArray<{ id: string; label: string; prompt: string }> = [
  {
    id: "buc",
    label: "Auditar Bucaramanga",
    prompt: "Auditá la Alcaldía de Bucaramanga",
  },
  {
    id: "flo",
    label: "Auditar Floridablanca",
    prompt: "¿Qué pasa con la Alcaldía de Floridablanca?",
  },
  {
    id: "gov",
    label: "Gobernación de Santander",
    prompt: "Revisá la Gobernación de Santander",
  },
] as const

/** Mensaje canned cuando no detectamos intent. */
export function unmatchedHelpText(): string {
  return [
    "No detecté un NIT ni el nombre de una entidad conocida en tu mensaje.",
    "",
    "Probá con:",
    `  - Un NIT directo: \`890201213\``,
    `  - El nombre de la alcaldía: \`Auditá la Alcaldía de Bucaramanga\``,
    "",
    "Hoy CLARA conoce 3 entidades del demo:",
    SAMPLE_NITS.map((s) => `  - ${s.nombre} (NIT ${s.nit})`).join("\n"),
  ].join("\n")
}
