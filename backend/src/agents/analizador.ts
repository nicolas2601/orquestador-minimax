/**
 * CLARA — Sub-agente Analizador.
 *
 * Detecta las 3 señales del MVP en los contratos de una entidad:
 *  · S-1 — Objeto vago
 *  · S-2 — Contratista en múltiples entidades
 *  · S-3 — Sobrecostos vs vecinos
 *
 * Estrategia híbrida:
 *  · OPCIÓN A (LLM) — si hay `ANTHROPIC_AUTH_TOKEN` y NO está la flag
 *    `CLARA_USE_DETERMINISTIC=1`, usamos `@anthropic-ai/sdk` apuntado a
 *    MiniMax con tool_use para que el LLM decida qué tools llamar y en
 *    qué orden.
 *  · OPCIÓN B (determinista) — fallback sin LLM. Llama directo a las 6
 *    tools y aplica las reglas del aggregator del proyecto. Garantiza
 *    funcionamiento sin red al modelo y respuestas reproducibles.
 *
 * Output: `Signal[]` validado contra `SignalSchema`. Datos cuantitativos
 * SIEMPRE vienen de las tools — el LLM solo orquesta llamadas y resume.
 */

import Anthropic from '@anthropic-ai/sdk';
import type { Signal } from '../schemas/audit.js';
import { SignalSchema } from '../schemas/audit.js';
import {
  getEntidadResult,
  getContratosEntidadResult,
  getObjetosVagos,
  getRedContratistas,
  getVecinosDepartamento,
} from '../tools/secop.js';

// ─────────────────────────────────────────────────────────────────────────────
// Configuración
// ─────────────────────────────────────────────────────────────────────────────

const MODEL = process.env.ANTHROPIC_MODEL ?? 'MiniMax-M2.7';
const BASE_URL = process.env.ANTHROPIC_BASE_URL ?? 'https://api.minimax.io/anthropic';
const AUTH_TOKEN = process.env.ANTHROPIC_AUTH_TOKEN ?? '';
const USE_DETERMINISTIC = process.env.CLARA_USE_DETERMINISTIC === '1';

const TEMPERATURE = 1.0;
const TOP_P = 0.95;
const MAX_LLM_TURNS = 6;

// Umbrales determinísticos (del workflow del Day 2).
const S1_THRESHOLD_ALTA = 0.3; // ≥30% de contratos con objeto vago → alta
const S1_THRESHOLD_MEDIA = 0.1; // 10–30% → media

const S2_MIN_ALTA = 5; // ≥5 contratistas multi-entidad → alta
const S2_MIN_MEDIA = 1; // 1-4 → media

const S3_THRESHOLD_ALTA = 0.3; // sobrecosto >30% → alta
const S3_THRESHOLD_MEDIA = 0.15; // 15–30% → media

// ─────────────────────────────────────────────────────────────────────────────
// Public API
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Analiza la entidad y devuelve las señales disparadas.
 *
 * NUNCA lanza excepción no-controlada: si una tool falla, esa señal se
 * omite y se loguea. Si todas fallan, devolvemos `[]`.
 */
export async function analizar(nit: string): Promise<Signal[]> {
  const useLlm = !USE_DETERMINISTIC && AUTH_TOKEN.length > 0;
  if (useLlm) {
    try {
      return await analizarConLlm(nit);
    } catch (err) {
      console.warn(
        `[analizador] LLM path falló, fallback a determinista: ${err instanceof Error ? err.message : String(err)}`,
      );
      return analizarDeterminista(nit);
    }
  }
  return analizarDeterminista(nit);
}

// ─────────────────────────────────────────────────────────────────────────────
// OPCIÓN B — Path determinista (fallback / default)
// ─────────────────────────────────────────────────────────────────────────────

async function analizarDeterminista(nit: string): Promise<Signal[]> {
  const signals: Signal[] = [];

  // Fetch en paralelo de los datos base. Usamos las variantes Result
  // (no las que tiran throw) para degradar limpiamente.
  const [entidadResult, contratosResult] = await Promise.all([
    getEntidadResult(nit),
    getContratosEntidadResult(nit, 200),
  ]);

  if (!entidadResult.ok) {
    console.warn(`[analizador] no se pudo obtener entidad nit=${nit}: ${entidadResult.error.kind}`);
    // Sin entidad no podemos correr S-2 ni S-3. Igualmente intentamos S-1.
  }
  const entidad = entidadResult.ok ? entidadResult.data : null;
  const contratosTotal = contratosResult.ok ? contratosResult.data.length : 0;

  // ─── S-1: Objeto vago ─────────────────────────────────────────────────────
  const vagosResult = await getObjetosVagos(nit);
  if (vagosResult.ok && vagosResult.data.count > 0 && contratosTotal > 0) {
    const ratio = vagosResult.data.count / contratosTotal;
    let severity: Signal['severity'] | null = null;
    if (ratio >= S1_THRESHOLD_ALTA) severity = 'alta';
    else if (ratio >= S1_THRESHOLD_MEDIA) severity = 'media';
    // Si <10% NO disparamos.

    if (severity) {
      const ejemplosTxt = vagosResult.data.ejemplos.length > 0
        ? ` Ejemplos: ${vagosResult.data.ejemplos.map((e) => `"${e}"`).join(' · ')}`
        : '';
      const evidencia = `${vagosResult.data.count} de ${contratosTotal} contratos (${(ratio * 100).toFixed(1)}%) usan formulaciones genéricas tipo "apoyo a la gestión" o "servicios profesionales".${ejemplosTxt}`;
      signals.push(
        SignalSchema.parse({
          id: 'S-1',
          nombre: 'Objeto vago',
          evidencia: capEvidencia(evidencia),
          severity,
        }),
      );
    }
  } else if (!vagosResult.ok) {
    console.warn(`[analizador] S-1 omitida: ${vagosResult.error.kind}`);
  }

  // ─── S-2: Contratistas multi-entidad ──────────────────────────────────────
  const redResult = await getRedContratistas(nit, 3);
  if (redResult.ok) {
    const multi = redResult.data.contratistas_multi;
    let severity: Signal['severity'] | null = null;
    if (multi.length >= S2_MIN_ALTA) severity = 'alta';
    else if (multi.length >= S2_MIN_MEDIA) severity = 'media';

    if (severity) {
      const top = multi.slice(0, 3);
      const detalle = top
        .map((c) => `${c.nombre} (${c.n_contratos} contratos en ${c.n_entidades} entidades)`)
        .join('; ');
      const evidencia = `${multi.length} contratistas aparecen en 3+ entidades simultáneamente. Top: ${detalle}.`;
      signals.push(
        SignalSchema.parse({
          id: 'S-2',
          nombre: 'Contratista multi-entidad',
          evidencia: capEvidencia(evidencia),
          severity,
        }),
      );
    }
  } else {
    console.warn(`[analizador] S-2 omitida: ${redResult.error.kind}`);
  }

  // ─── S-3: Sobrecostos vs vecinos ──────────────────────────────────────────
  if (entidad && contratosResult.ok && contratosResult.data.length > 0) {
    const promedioPropio = avg(contratosResult.data.map((c) => c.valor));
    if (promedioPropio > 0) {
      const vecinos = getVecinosDepartamento(entidad.departamento)
        .filter((v) => v.nit !== nit)
        .slice(0, 3);

      const promedioVecinos: Array<{ nombre: string; promedio: number }> = [];
      for (const v of vecinos) {
        const c = await getContratosEntidadResult(v.nit, 100);
        if (!c.ok || c.data.length === 0) continue;
        const p = avg(c.data.map((x) => x.valor));
        if (p > 0) promedioVecinos.push({ nombre: v.nombre, promedio: p });
      }

      if (promedioVecinos.length >= 1) {
        const promedioVecinosAvg = avg(promedioVecinos.map((p) => p.promedio));
        const diff = (promedioPropio - promedioVecinosAvg) / promedioVecinosAvg;
        let severity: Signal['severity'] | null = null;
        if (diff >= S3_THRESHOLD_ALTA) severity = 'alta';
        else if (diff >= S3_THRESHOLD_MEDIA) severity = 'media';

        if (severity) {
          const detalle = promedioVecinos
            .map((p) => `${p.nombre}: ${formatCop(p.promedio)}`)
            .join(' · ');
          const evidencia = `${entidad.nombre} paga en promedio ${formatCop(promedioPropio)} por contrato. Vecinos del mismo departamento: ${detalle}. Diferencia: +${(diff * 100).toFixed(1)}%.`;
          signals.push(
            SignalSchema.parse({
              id: 'S-3',
              nombre: 'Sobrecostos vs vecinos',
              evidencia: capEvidencia(evidencia),
              severity,
            }),
          );
        }
      }
    }
  }

  return signals;
}

// ─────────────────────────────────────────────────────────────────────────────
// OPCIÓN A — Path LLM (tool_use con MiniMax)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Tool definitions que exponemos al LLM. Cada una mapea 1:1 a una función
 * en `../tools/secop.ts`. El LLM decide cuándo y con qué argumentos.
 */
const TOOL_DEFINITIONS = [
  {
    name: 'getEntidad',
    description: 'Trae el detalle (nombre, departamento, sector, total_contratos, valor_total) de una entidad pública por NIT.',
    input_schema: {
      type: 'object' as const,
      properties: {
        nit: { type: 'string', description: 'NIT de la entidad pública (8-15 dígitos)' },
      },
      required: ['nit'],
    },
  },
  {
    name: 'getContratosEntidad',
    description: 'Listado resumido de contratos firmados por una entidad. Útil para muestreo y para denominador de S-1.',
    input_schema: {
      type: 'object' as const,
      properties: {
        nit: { type: 'string' },
        limit: { type: 'integer', minimum: 1, maximum: 200, default: 100 },
      },
      required: ['nit'],
    },
  },
  {
    name: 'getObjetosVagos',
    description: 'Cuenta cuántos contratos de la entidad tienen objeto vago tipo "apoyo a la gestión" + 1-2 ejemplos textuales reales.',
    input_schema: {
      type: 'object' as const,
      properties: { nit: { type: 'string' } },
      required: ['nit'],
    },
  },
  {
    name: 'getRedContratistas',
    description: 'Detecta contratistas que aparecen en múltiples entidades del mismo departamento. Devuelve lista con nombre + n_contratos + n_entidades.',
    input_schema: {
      type: 'object' as const,
      properties: {
        nit: { type: 'string' },
        min_entidades: { type: 'integer', minimum: 2, maximum: 10, default: 3 },
      },
      required: ['nit'],
    },
  },
];

const SYSTEM_PROMPT_ANALIZADOR = `Eres CLARA-Analizador. Tu trabajo es detectar SOLO 3 señales en contratos públicos colombianos del SECOP II:

S-1: Objeto vago — contratos con descripción genérica ("apoyo a la gestión", "servicios profesionales", "fortalecimiento institucional"). Severidad:
  · alta si ≥30% de contratos
  · media si 10–30%
  · no disparar si <10%

S-2: Contratistas en múltiples entidades — la misma persona/empresa gana en 3+ entidades simultáneas. Severidad:
  · alta si ≥5 contratistas multi
  · media si 1-4
  · no disparar si 0

S-3: Sobrecostos vs vecinos — la entidad paga >15% más que vecinos del mismo departamento por el mismo tipo de contrato. Severidad:
  · alta si diferencia >30%
  · media si 15–30%
  · no disparar si <15%

Reglas críticas:
  · NUNCA inventes números. TODOS los datos vienen de las tools que tienes disponibles.
  · Si una tool devuelve error, omite esa señal y continúa con las otras.
  · Devuelve un JSON estricto con la forma:
    {"signals": [{"id": "S-1"|"S-2"|"S-3", "nombre": string, "evidencia": string, "severity": "baja"|"media"|"alta"}]}
  · "evidencia" debe ser texto en español plano que el orquestador pueda mostrar al ciudadano (NO incluyas hashes ni IDs internos).
  · Máximo 3 señales (una por id). NO repitas el mismo id.

Cuando termines de llamar tools, responde con el JSON final sin más texto.`;

interface LlmSignalDraft {
  id: string;
  nombre: string;
  evidencia: string;
  severity: string;
}

async function analizarConLlm(nit: string): Promise<Signal[]> {
  const client = new Anthropic({ baseURL: BASE_URL, apiKey: AUTH_TOKEN });
  const messages: Anthropic.MessageParam[] = [
    {
      role: 'user',
      content: `Analiza la entidad pública con NIT ${nit}. Usa las tools disponibles para detectar las 3 señales y devuélveme el JSON final.`,
    },
  ];

  for (let turn = 0; turn < MAX_LLM_TURNS; turn += 1) {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 2048,
      temperature: TEMPERATURE,
      top_p: TOP_P,
      system: SYSTEM_PROMPT_ANALIZADOR,
      tools: TOOL_DEFINITIONS,
      messages,
    });

    // Push assistant content como turn de chat.
    messages.push({ role: 'assistant', content: response.content });

    if (response.stop_reason === 'tool_use') {
      const toolUses = response.content.filter(
        (b): b is Anthropic.ToolUseBlock => b.type === 'tool_use',
      );

      const toolResults: Anthropic.ToolResultBlockParam[] = [];
      for (const tu of toolUses) {
        const result = await dispatchTool(tu.name, tu.input);
        const isError =
          typeof result === 'object' &&
          result !== null &&
          'ok' in result &&
          (result as { ok: unknown }).ok === false;
        toolResults.push({
          type: 'tool_result',
          tool_use_id: tu.id,
          content: JSON.stringify(result),
          is_error: isError,
        });
      }

      messages.push({ role: 'user', content: toolResults });
      continue;
    }

    // stop_reason === 'end_turn' → parsear JSON de la última respuesta de texto.
    const texts = response.content.filter(
      (b): b is Anthropic.TextBlock => b.type === 'text',
    );
    const fullText = texts.map((t) => t.text).join('\n').trim();
    return parseLlmSignals(fullText);
  }

  // Si excedimos turns, fallback determinista.
  console.warn('[analizador] LLM excedió MAX_LLM_TURNS, fallback determinista');
  return analizarDeterminista(nit);
}

// Despachador de tools del LLM → llamadas reales a `../tools/secop.ts`.
async function dispatchTool(name: string, input: unknown): Promise<unknown> {
  const args = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>;
  const nit = typeof args.nit === 'string' ? args.nit : '';
  if (!nit) {
    return { ok: false, error: { kind: 'parse_error', details: 'nit missing' } };
  }
  switch (name) {
    case 'getEntidad':
      return getEntidadResult(nit);
    case 'getContratosEntidad': {
      const limit = typeof args.limit === 'number' ? args.limit : 100;
      return getContratosEntidadResult(nit, limit);
    }
    case 'getObjetosVagos':
      return getObjetosVagos(nit);
    case 'getRedContratistas': {
      const min_entidades = typeof args.min_entidades === 'number' ? args.min_entidades : 3;
      return getRedContratistas(nit, min_entidades);
    }
    default:
      return { ok: false, error: { kind: 'parse_error', details: `unknown tool: ${name}` } };
  }
}

function parseLlmSignals(text: string): Signal[] {
  // El LLM puede devolver JSON puro o JSON dentro de markdown ```json ... ```.
  const cleaned = text
    .replace(/```json\s*/gi, '')
    .replace(/```\s*$/g, '')
    .trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    // Intenta extraer el primer bloque JSON con regex laxo.
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (!match) return [];
    try {
      parsed = JSON.parse(match[0]);
    } catch {
      return [];
    }
  }

  if (typeof parsed !== 'object' || parsed === null) return [];
  const obj = parsed as { signals?: unknown };
  const rawSignals = Array.isArray(obj.signals) ? obj.signals : [];

  const seen = new Set<string>();
  const out: Signal[] = [];
  for (const raw of rawSignals) {
    if (typeof raw !== 'object' || raw === null) continue;
    const draft = raw as LlmSignalDraft;
    if (seen.has(draft.id)) continue;
    seen.add(draft.id);
    const candidate = SignalSchema.safeParse({
      id: draft.id,
      nombre: draft.nombre,
      evidencia: capEvidencia(typeof draft.evidencia === 'string' ? draft.evidencia : ''),
      severity: draft.severity,
    });
    if (candidate.success) {
      out.push(candidate.data);
    }
  }
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function avg(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const s = values.reduce((acc, v) => acc + v, 0);
  return s / values.length;
}

function formatCop(v: number): string {
  if (v >= 1_000_000_000) return `$${(v / 1_000_000_000).toFixed(1)}B COP`;
  if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(1)}M COP`;
  return `$${Math.round(v).toLocaleString('es-CO')} COP`;
}

function capEvidencia(text: string, max: number = 600): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}
