/**
 * CLARA — Sub-agente Recomendador.
 *
 * Genera 2-3 acciones ciudadanas concretas + plantilla de derecho de
 * petición personalizada con datos REALES del contrato sospechoso
 * (nombre entidad, NIT, IDs de contratos, valores).
 *
 * Estrategia híbrida:
 *  · OPCIÓN A (LLM) — texto custom para descripción de cada acción y
 *    cuerpo del derecho de petición.
 *  · OPCIÓN B (templating) — plantilla fija con interpolación de los
 *    datos del input. Garantiza un derecho de petición legalmente válido
 *    aún sin LLM.
 *
 * Las 3 acciones siempre vienen en orden creciente de esfuerzo:
 *   1. bajo  — Derecho de petición
 *   2. medio — Veeduría ciudadana / Personería
 *   3. alto  — Reportar a periodismo investigativo
 */

import Anthropic from '@anthropic-ai/sdk';
import type {
  AccionCiudadana,
  ContratoResumido,
  Entidad,
  Signal,
} from '../schemas/audit.js';
import { AccionCiudadanaSchema } from '../schemas/audit.js';

// ─────────────────────────────────────────────────────────────────────────────
// Configuración
// ─────────────────────────────────────────────────────────────────────────────

const MODEL = process.env.ANTHROPIC_MODEL ?? 'MiniMax-M2.7';
const BASE_URL = process.env.ANTHROPIC_BASE_URL ?? 'https://api.minimax.io/anthropic';
const AUTH_TOKEN = process.env.ANTHROPIC_AUTH_TOKEN ?? '';
const USE_DETERMINISTIC = process.env.CLARA_USE_DETERMINISTIC === '1';

const TEMPERATURE = 1.0;
const TOP_P = 0.95;

const MAX_CONTRATOS_EN_PETICION = 5;

// ─────────────────────────────────────────────────────────────────────────────
// Public API
// ─────────────────────────────────────────────────────────────────────────────

export async function recomendar(args: {
  entidad: Entidad;
  signals: Signal[];
  contratos_evidencia: ContratoResumido[];
}): Promise<{ que_podes_hacer: AccionCiudadana[]; derecho_peticion_md: string }> {
  // Plantilla fija como base — siempre se genera, aún cuando hay LLM.
  // Es la red de seguridad: el derecho de petición DEBE ser legalmente
  // correcto, no inventado.
  const baseAcciones = buildAccionesBase(args.signals);
  const baseDerechoPeticion = buildDerechoPeticion(args);

  const useLlm = !USE_DETERMINISTIC && AUTH_TOKEN.length > 0;
  if (!useLlm) {
    return {
      que_podes_hacer: baseAcciones,
      derecho_peticion_md: baseDerechoPeticion,
    };
  }

  // OPCIÓN A — LLM enriquece descripciones de acciones y puntos de
  // solicitud del derecho de petición. Si falla, devolvemos el base.
  try {
    const enriquecido = await enriquecerConLlm({
      ...args,
      baseAcciones,
      baseDerechoPeticion,
    });
    return enriquecido;
  } catch (err) {
    console.warn(
      `[recomendador] LLM falló, devolviendo plantilla base: ${err instanceof Error ? err.message : String(err)}`,
    );
    return {
      que_podes_hacer: baseAcciones,
      derecho_peticion_md: baseDerechoPeticion,
    };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// OPCIÓN B — Plantilla determinista (base + fallback)
// ─────────────────────────────────────────────────────────────────────────────

function buildAccionesBase(signals: Signal[]): AccionCiudadana[] {
  const referenciaSignals = signals.length > 0
    ? `Específicamente sobre: ${signals.map((s) => s.nombre.toLowerCase()).join(', ')}.`
    : '';

  const acciones: AccionCiudadana[] = [
    AccionCiudadanaSchema.parse({
      titulo: 'Pedile a la entidad que te explique',
      descripcion: cap(
        `Mandá un derecho de petición. Es gratis, lo garantiza el artículo 23 de la Constitución, y la entidad TIENE que responderte en 15 días hábiles (ley 1755 de 2015). Te dejamos abajo una plantilla lista — solo cambiás tu nombre y firma. ${referenciaSignals}`.trim(),
        500,
      ),
      esfuerzo: 'bajo',
    }),
    AccionCiudadanaSchema.parse({
      titulo: 'Sumate a una veeduría ciudadana',
      descripcion:
        'Las veedurías ciudadanas son grupos de vecinos que vigilan cómo se usa la plata pública. Podés inscribirte en la Personería de tu municipio o sumarte a una veeduría existente. No necesitás título profesional ni permiso de la alcaldía. La ley 850 de 2003 las protege.',
      esfuerzo: 'medio',
    }),
    AccionCiudadanaSchema.parse({
      titulo: 'Compartile el caso a periodismo investigativo',
      descripcion:
        'Si las respuestas no te convencen, hay medios independientes que investigan contratación pública: Cuestión Pública, La Liga Contra el Silencio, Verdad Abierta, Rutas del Conflicto. Mandales un correo con los datos que recolectaste — ellos tienen herramientas y abogados para profundizar.',
      esfuerzo: 'alto',
    }),
  ];

  return acciones;
}

function buildDerechoPeticion(args: {
  entidad: Entidad;
  signals: Signal[];
  contratos_evidencia: ContratoResumido[];
}): string {
  const { entidad, signals, contratos_evidencia } = args;
  const fechaHoy = new Date().toLocaleDateString('es-CO', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const contratosCitados = contratos_evidencia
    .slice(0, MAX_CONTRATOS_EN_PETICION)
    .map((c, i) => {
      const valor = c.valor > 0 ? formatCop(c.valor) : 'valor sin reportar';
      const objetoRecortado = c.objeto.length > 200
        ? `${c.objeto.slice(0, 200)}…`
        : c.objeto;
      return `${i + 1}. **Contrato ${c.id_contrato}** — ${objetoRecortado} · ${valor} · proveedor: ${c.proveedor || 'sin reportar'}`;
    })
    .join('\n');

  const referenciasSignals = signals
    .map((s, i) => `${i + 1}. **${s.nombre}** (${s.severity}): ${s.evidencia}`)
    .join('\n');

  const puntosSolicitud = buildPuntosSolicitud(signals);

  return `# Derecho de petición — ${entidad.nombre}

**Fecha**: ${fechaHoy}
**Para**: Representante legal de **${entidad.nombre}**
**Identificación de la entidad (NIT)**: ${entidad.nit}
**De**: \`[TU NOMBRE COMPLETO]\` · cédula \`[TU CÉDULA]\` · dirección \`[TU DIRECCIÓN]\` · correo \`[TU CORREO]\`

**Asunto**: Solicitud formal de información sobre contratos públicos.

---

Respetado(a) representante legal:

Yo, \`[TU NOMBRE COMPLETO]\`, identificado(a) con cédula de ciudadanía No. \`[TU CÉDULA]\`, en ejercicio del **derecho fundamental de petición** consagrado en el **artículo 23 de la Constitución Política de Colombia** y reglamentado por la **Ley 1755 de 2015** (sustitutiva del Código de Procedimiento Administrativo y de lo Contencioso Administrativo), respetuosamente solicito a esta entidad la siguiente información:

## Contexto

Como ciudadano(a) interesado(a) en la gestión transparente de los recursos públicos, identifiqué los siguientes contratos suscritos por **${entidad.nombre}** que registran patrones que requieren aclaración:

${contratosCitados || '_(El sistema no recuperó IDs de contratos específicos. La presente petición se hace de forma general sobre las señales descritas a continuación.)_'}

${signals.length > 0 ? `\n## Señales detectadas\n\n${referenciasSignals}\n` : ''}

## Puntos de información solicitados

${puntosSolicitud}

## Marco legal

Esta solicitud se hace con base en:

- **Artículo 23** de la Constitución Política de Colombia (derecho de petición).
- **Ley 1755 de 2015** — la entidad cuenta con **15 días hábiles** para emitir respuesta de fondo.
- **Ley 1712 de 2014** — Ley de Transparencia y del Derecho de Acceso a la Información Pública Nacional.
- **Decreto 103 de 2015** — reglamentario de la ley 1712.

## Datos de notificación

- **Correo electrónico**: \`[TU CORREO]\`
- **Dirección física**: \`[TU DIRECCIÓN]\`
- **Teléfono**: \`[TU TELÉFONO]\`

Solicito que la respuesta se notifique al correo electrónico indicado.

Quedo atento(a) a su pronta respuesta.

Cordialmente,

\`[TU FIRMA]\`
**\`[TU NOMBRE COMPLETO]\`**
C.C. \`[TU CÉDULA]\`

---

> Esta plantilla fue generada automáticamente por **CLARA** (Contratos en Lenguaje Real y Abierto). Reemplazá los campos en \`[CORCHETES]\` con tus datos antes de enviar. Podés mandarla por correo a la entidad o radicarla en la oficina de atención al ciudadano. Conservá el comprobante de radicación.
`;
}

function buildPuntosSolicitud(signals: Signal[]): string {
  const puntosBase: string[] = [
    'Copia de los contratos referenciados arriba (incluyendo estudios previos, propuesta del contratista y anexos técnicos).',
    'Soportes de ejecución y entregables específicos asociados a cada contrato (informes de actividades, productos recibidos, actas de inicio y terminación).',
  ];

  // Puntos extra según las señales disparadas.
  if (signals.some((s) => s.id === 'S-1')) {
    puntosBase.push(
      'Justificación técnica que detalle qué actividades concretas, productos o entregables esperaba la entidad de los contratos cuyo objeto se describe en términos generales (por ejemplo "apoyo a la gestión" o "servicios profesionales"). Indicar criterios usados para verificar el cumplimiento.',
    );
  }
  if (signals.some((s) => s.id === 'S-2')) {
    puntosBase.push(
      'Listado de proveedores recurrentes que han suscrito 3 o más contratos con la entidad en los últimos 24 meses, junto con el número de contratos firmados y el monto acumulado por cada proveedor.',
    );
  }
  if (signals.some((s) => s.id === 'S-3')) {
    puntosBase.push(
      'Estudios de mercado y comparativos de precios que sustentan los valores pactados en los contratos referenciados, frente a precios de referencia del mismo bien o servicio en municipios vecinos del mismo departamento.',
    );
  }

  // Punto final neutro.
  puntosBase.push(
    'Mecanismos de control interno que la entidad aplica para evitar que los patrones identificados generen riesgo de detrimento patrimonial.',
  );

  return puntosBase.map((p, i) => `${i + 1}. ${p}`).join('\n');
}

// ─────────────────────────────────────────────────────────────────────────────
// OPCIÓN A — LLM enriquece (no reemplaza) la base
// ─────────────────────────────────────────────────────────────────────────────

const SYSTEM_PROMPT_RECOMENDADOR = `Eres CLARA-Recomendador. Tomás señales detectadas en una entidad pública colombiana y enriquecés acciones ciudadanas concretas + redactás un párrafo introductorio para un derecho de petición.

REGLAS:
  · Hablás en 2da persona, español plano colombiano ("tu plata", "podés", "mandá").
  · NO inventés datos. Solo usás lo que está en signals[] e info de la entidad.
  · NO uses jerga jurídica innecesaria.
  · Las acciones SIEMPRE en este orden: 1) bajo (derecho de petición), 2) medio (veeduría), 3) alto (periodismo).

DEVOLVE JSON ESTRICTO:
{
  "acciones_descripcion": [
    "<descripción de la acción 1, max 500 chars>",
    "<descripción de la acción 2, max 500 chars>",
    "<descripción de la acción 3, max 500 chars>"
  ],
  "parrafo_introductorio": "<1-2 oraciones empáticas que el ciudadano lee ANTES del derecho de petición, max 400 chars>"
}

Sin texto antes ni después del JSON. Sin markdown.`;

interface LlmEnrichedDraft {
  acciones_descripcion: string[];
  parrafo_introductorio: string;
}

async function enriquecerConLlm(args: {
  entidad: Entidad;
  signals: Signal[];
  contratos_evidencia: ContratoResumido[];
  baseAcciones: AccionCiudadana[];
  baseDerechoPeticion: string;
}): Promise<{ que_podes_hacer: AccionCiudadana[]; derecho_peticion_md: string }> {
  const client = new Anthropic({ baseURL: BASE_URL, apiKey: AUTH_TOKEN });

  const userPrompt = buildRecomendadorPrompt(args);

  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 1500,
    temperature: TEMPERATURE,
    top_p: TOP_P,
    system: SYSTEM_PROMPT_RECOMENDADOR,
    messages: [{ role: 'user', content: userPrompt }],
  });

  const text = response.content
    .filter((b): b is Anthropic.TextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('\n')
    .trim();

  const draft = parseLlmJson(text);
  if (!draft || draft.acciones_descripcion.length < 3) {
    return {
      que_podes_hacer: args.baseAcciones,
      derecho_peticion_md: args.baseDerechoPeticion,
    };
  }

  // Reemplazamos solo descripciones (mantenemos titulo + esfuerzo de la base).
  const enriquecidas: AccionCiudadana[] = args.baseAcciones.map((accion, i) => {
    const candidato = draft.acciones_descripcion[i];
    if (typeof candidato !== 'string' || candidato.trim().length < 30) {
      return accion;
    }
    const intento = AccionCiudadanaSchema.safeParse({
      titulo: accion.titulo,
      descripcion: cap(candidato.trim(), 500),
      esfuerzo: accion.esfuerzo,
    });
    return intento.success ? intento.data : accion;
  });

  // Insertamos párrafo introductorio del LLM en el derecho de petición.
  const intro = cap(draft.parrafo_introductorio.trim(), 400);
  const derecho = intro
    ? args.baseDerechoPeticion.replace(
        '## Contexto\n\n',
        `## Contexto\n\n> ${intro}\n\n`,
      )
    : args.baseDerechoPeticion;

  return {
    que_podes_hacer: enriquecidas,
    derecho_peticion_md: derecho,
  };
}

function buildRecomendadorPrompt(args: {
  entidad: Entidad;
  signals: Signal[];
  contratos_evidencia: ContratoResumido[];
}): string {
  const signalsTxt = args.signals
    .map((s) => `- [${s.id} · ${s.severity}] ${s.nombre}: ${s.evidencia}`)
    .join('\n');

  const contratosTxt = args.contratos_evidencia
    .slice(0, 3)
    .map((c) => `- ${c.id_contrato}: ${c.objeto.slice(0, 120)}`)
    .join('\n');

  return `Entidad: ${args.entidad.nombre} (NIT ${args.entidad.nit}, ${args.entidad.departamento})

Señales detectadas:
${signalsTxt || '(ninguna)'}

Contratos de muestra:
${contratosTxt || '(ninguno)'}

Devolveme el JSON con (1) descripciones de las 3 acciones (bajo / medio / alto) y (2) párrafo introductorio para el derecho de petición. Sin markdown ni texto extra.`;
}

function parseLlmJson(text: string): LlmEnrichedDraft | null {
  const cleaned = text
    .replace(/```json\s*/gi, '')
    .replace(/```\s*$/g, '')
    .trim();

  const tryParse = (src: string): unknown => {
    try {
      return JSON.parse(src);
    } catch {
      return null;
    }
  };

  let parsed = tryParse(cleaned);
  if (parsed === null) {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) parsed = tryParse(match[0]);
  }

  if (
    typeof parsed === 'object' &&
    parsed !== null &&
    Array.isArray((parsed as { acciones_descripcion?: unknown }).acciones_descripcion) &&
    typeof (parsed as { parrafo_introductorio?: unknown }).parrafo_introductorio === 'string'
  ) {
    const p = parsed as LlmEnrichedDraft;
    return {
      acciones_descripcion: p.acciones_descripcion.filter(
        (s): s is string => typeof s === 'string',
      ),
      parrafo_introductorio: p.parrafo_introductorio,
    };
  }
  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function cap(text: string, max: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max - 1)}…`;
}

function formatCop(v: number): string {
  if (v >= 1_000_000_000) return `$${(v / 1_000_000_000).toFixed(2)}B COP`;
  if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(2)}M COP`;
  return `$${Math.round(v).toLocaleString('es-CO')} COP`;
}
