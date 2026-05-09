/**
 * CLARA — Sub-agente Traductor.
 *
 * Toma señales técnicas detectadas por el Analizador y las reescribe en
 * español plano colombiano para el ciudadano (2da persona, sin jerga,
 * con ejemplos cotidianos).
 *
 * Estrategia híbrida:
 *  · OPCIÓN A (LLM) — si hay AUTH_TOKEN y NO está flag `CLARA_USE_DETERMINISTIC`,
 *    usa MiniMax con temperature=1.0 + top_p=0.95.
 *  · OPCIÓN B (templating) — fallback determinista basado en plantillas
 *    parametrizadas por severidad y tipo de señal.
 *
 * Output: `{ que_pasa, que_significa }` con max 800 / 1000 chars.
 * Datos cuantitativos SIEMPRE provienen de `signals[].evidencia`.
 */

import Anthropic from '@anthropic-ai/sdk';
import type { Entidad, Signal } from '../schemas/audit.js';

// ─────────────────────────────────────────────────────────────────────────────
// Configuración
// ─────────────────────────────────────────────────────────────────────────────

const MODEL = process.env.ANTHROPIC_MODEL ?? 'MiniMax-M2.7';
const BASE_URL = process.env.ANTHROPIC_BASE_URL ?? 'https://api.minimax.io/anthropic';
const AUTH_TOKEN = process.env.ANTHROPIC_AUTH_TOKEN ?? '';
const USE_DETERMINISTIC = process.env.CLARA_USE_DETERMINISTIC === '1';

const TEMPERATURE = 1.0;
const TOP_P = 0.95;
const MAX_QUE_PASA = 800;
const MAX_QUE_SIGNIFICA = 1000;

// ─────────────────────────────────────────────────────────────────────────────
// Public API
// ─────────────────────────────────────────────────────────────────────────────

export async function traducir(args: {
  entidad: Entidad;
  signals: Signal[];
}): Promise<{ que_pasa: string; que_significa: string }> {
  const useLlm = !USE_DETERMINISTIC && AUTH_TOKEN.length > 0;
  if (useLlm) {
    try {
      return await traducirConLlm(args);
    } catch (err) {
      console.warn(
        `[traductor] LLM path falló, fallback templating: ${err instanceof Error ? err.message : String(err)}`,
      );
      return traducirConTemplate(args);
    }
  }
  return traducirConTemplate(args);
}

// ─────────────────────────────────────────────────────────────────────────────
// OPCIÓN A — LLM con MiniMax
// ─────────────────────────────────────────────────────────────────────────────

const SYSTEM_PROMPT_TRADUCTOR = `Eres CLARA-Traductor. Tu única tarea: tomar hallazgos técnicos sobre contratación pública y reescribirlos en lenguaje plano para un ciudadano colombiano de 18-65 años SIN formación jurídica ni financiera.

REGLAS DE VOZ (no negociables):
  · Hablás en 2da persona ("tu alcaldía", "tu plata", "te explicamos").
  · NO uses jerga: "modalidad de contratación" → "forma de elegir contratistas". "objeto del contrato" → "lo que se contrató". "NIT" → "identificación de la entidad".
  · Coloquial colombiano, NO neutro genérico ("plata" OK, "guita" NO, "lana" NO).
  · Usá ejemplos cotidianos: "es como contratar a alguien para ayudar en la casa sin decir si tiene que cocinar, limpiar o cuidar a los niños".
  · Máximo 800 caracteres en que_pasa, 1000 en que_significa.
  · NUNCA inventés números: solo usás los que están en signals[].evidencia.
  · NO menciones que sos un LLM ni que estás "analizando".
  · NO uses emojis decorativos.
  · NO uses encabezados markdown (#, ##) ni listas con bullet — texto corrido párrafo único por campo.

DEVOLVE JSON ESTRICTO con esta forma exacta:
{"que_pasa": "...", "que_significa": "..."}

Sin texto antes ni después del JSON.`;

async function traducirConLlm(args: {
  entidad: Entidad;
  signals: Signal[];
}): Promise<{ que_pasa: string; que_significa: string }> {
  const client = new Anthropic({ baseURL: BASE_URL, apiKey: AUTH_TOKEN });

  const userPrompt = buildUserPrompt(args);

  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 1500,
    temperature: TEMPERATURE,
    top_p: TOP_P,
    system: SYSTEM_PROMPT_TRADUCTOR,
    messages: [{ role: 'user', content: userPrompt }],
  });

  const text = response.content
    .filter((b): b is Anthropic.TextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('\n')
    .trim();

  const parsed = parseLlmJson(text);
  if (!parsed) {
    // Output del LLM no parseable → fallback templating.
    console.warn('[traductor] LLM output no-parseable, fallback templating');
    return traducirConTemplate(args);
  }

  return {
    que_pasa: cap(parsed.que_pasa, MAX_QUE_PASA),
    que_significa: cap(parsed.que_significa, MAX_QUE_SIGNIFICA),
  };
}

function buildUserPrompt(args: { entidad: Entidad; signals: Signal[] }): string {
  const signalsTxt = args.signals
    .map(
      (s, i) =>
        `${i + 1}. [${s.id} · ${s.nombre} · severidad ${s.severity}] ${s.evidencia}`,
    )
    .join('\n');

  return `Entidad: ${args.entidad.nombre}
Departamento: ${args.entidad.departamento}
${args.entidad.total_contratos ? `Total contratos: ${args.entidad.total_contratos}\n` : ''}
Señales detectadas:
${signalsTxt || '(ninguna)'}

Reescribí esto en español plano colombiano para un ciudadano. Devolvé el JSON {"que_pasa", "que_significa"} sin texto extra.`;
}

function parseLlmJson(
  text: string,
): { que_pasa: string; que_significa: string } | null {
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
    typeof (parsed as { que_pasa?: unknown }).que_pasa === 'string' &&
    typeof (parsed as { que_significa?: unknown }).que_significa === 'string'
  ) {
    const p = parsed as { que_pasa: string; que_significa: string };
    return { que_pasa: p.que_pasa, que_significa: p.que_significa };
  }
  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
// OPCIÓN B — Plantilla determinista (fallback)
// ─────────────────────────────────────────────────────────────────────────────

function traducirConTemplate(args: {
  entidad: Entidad;
  signals: Signal[];
}): { que_pasa: string; que_significa: string } {
  const { entidad, signals } = args;

  if (signals.length === 0) {
    return {
      que_pasa: cap(
        `En ${entidad.nombre} no detectamos alertas críticas hoy. Eso no quiere decir que todo esté perfecto: significa que las 3 señales que CLARA revisa no se encendieron en este momento.`,
        MAX_QUE_PASA,
      ),
      que_significa: cap(
        `Tu plata se está moviendo en esta entidad como en muchas otras del país. Si querés ir más allá, mirá los contratos más caros y preguntá por ellos. Los datos cambian cada semana.`,
        MAX_QUE_SIGNIFICA,
      ),
    };
  }

  const dispararon = signals
    .map((s) => describirSignal(s))
    .join(' ');
  const severidadGlobal = peorSeveridad(signals);

  const que_pasa = cap(
    `En ${entidad.nombre} encontramos ${plural(signals.length, 'alerta', 'alertas')} sobre cómo se está usando tu plata. ${dispararon}`.trim(),
    MAX_QUE_PASA,
  );

  const que_significa = cap(
    explicarSeveridadGlobal(severidadGlobal, entidad, signals),
    MAX_QUE_SIGNIFICA,
  );

  return { que_pasa, que_significa };
}

function describirSignal(s: Signal): string {
  const sev = s.severity === 'alta' ? 'fuerte' : s.severity === 'media' ? 'moderada' : 'leve';
  switch (s.id) {
    case 'S-1':
      return `Hay una señal ${sev} de contratos con descripción genérica (cosas como "apoyo a la gestión" sin decir qué se entrega). ${s.evidencia}`;
    case 'S-2':
      return `Hay una señal ${sev} de contratistas que ganan en varias entidades a la vez. ${s.evidencia}`;
    case 'S-3':
      return `Hay una señal ${sev} de sobrecostos comparado con vecinos del mismo departamento. ${s.evidencia}`;
  }
}

function peorSeveridad(signals: Signal[]): Signal['severity'] {
  if (signals.some((s) => s.severity === 'alta')) return 'alta';
  if (signals.some((s) => s.severity === 'media')) return 'media';
  return 'baja';
}

function explicarSeveridadGlobal(
  severity: Signal['severity'],
  entidad: Entidad,
  signals: Signal[],
): string {
  const ids = signals.map((s) => s.id).join('+');
  if (severity === 'alta') {
    return `Esto puede significar que ${entidad.nombre} tiene patrones poco transparentes en cómo gasta tu plata. Pensalo así: si vos contratás a alguien para que "apoye en tu casa" sin decirle qué hacer, no podés saber si cumplió o no. Cuando esto pasa con plata pública (señales ${ids}), es difícil verificar el resultado. No quiere decir que haya corrupción — quiere decir que vale la pena preguntar.`;
  }
  if (severity === 'media') {
    return `Estas señales (${ids}) no son una emergencia, pero sí justifican que vos preguntés. Es como cuando ves un cobro raro en tu factura: no necesariamente alguien te está robando, pero querés saber qué es. Tu derecho de petición existe justo para eso, y la entidad tiene 15 días para responderte.`;
  }
  return `Las señales detectadas son leves. Tu municipio se ve parecido a sus vecinos. Aún así, hacer veeduría regular es la única forma de mantenerlo así — los patrones cambian con cada año electoral.`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function cap(text: string, max: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max - 1)}…`;
}

function plural(n: number, sing: string, plur: string): string {
  return n === 1 ? `1 ${sing}` : `${n} ${plur}`;
}
