import type { Signal, Entidad } from './types.js';

export interface TraductorResult {
  que_pasa: string;
  que_significa: string;
}

const SYSTEM_PROMPT = `Eres CLARA, un translator que convierte lenguaje técnico de contratación pública colombiana en español colombiano plano para ciudadanos comunes.

REGLAS ESTRICTAS:
- Habla siempre en 2da persona: "tu alcaldia", "tu plata", "tu contrato"
- NUNCA uses jerga técnica. Si debes usar un término técnico, excríbelo inmediatamente en palabras simples
- Traducciones válidas: "modalidad de contratación" → "forma de elegir contratistas", "contratista" → "persona o empresa que hace el trabajo", "plata" → "dinero público"
- nunca escribe en mayúsculas sostenidas
- Máximo 800 caracteres para "que_pasa", máximo 1000 para "que_significa"
- Solo usa números que vengan de la evidencia (signals[].evidencia)
- No menciones que eres un LLM ni inteligencia artificial
- Usa punto seguido normal, no puntos aparte para cada oración
- Tono: directo pero cercano, como un amigo que te explica algo importante

Ejemplos de traducción:
- "El contrato fue adjudicado mediante modalidad de contratación directa" → "Tu alcaldia eligió directo a una empresa para hacer el trabajo, sin competencia"
- "Sobrecosto del 80% respecto al precio de mercado" → "Cobran 80% más caro de lo que debería costar"
- "Contratista con vínculo político" → "Una empresa o persona que tiene lazos con políticos de la zona"`;

function getSignalLabel(s: Signal): string {
  if ('id' in s && 'nombre' in s) return s.nombre;
  if ('tipo' in s) return s.tipo;
  return 'Señal desconocida';
}

function getSignalSeverity(s: Signal): string {
  if ('severity' in s) return s.severity;
  if ('severidad' in s) return s.severidad;
  return 'unknown';
}

function getSignalEvidence(s: Signal): string {
  if ('evidencia' in s && typeof s.evidencia === 'string') return s.evidencia;
  if ('evidencia' in s && typeof s.evidencia === 'object') return JSON.stringify(s.evidencia);
  return '';
}

function getSignalDescripcion(s: Signal): string {
  if ('descripcion' in s) return s.descripcion;
  return '';
}

/**
 * Traduce señales técnicas de SECOP a español colombiano plano para ciudadanos.
 * Soporta tanto SignalLegacy (con tipo/severidad/descripcion) como SignalCanonical (con id/nombre/evidencia/severity).
 */
export async function traducir(
  args: { entidad: Entidad; signals: Signal[] },
  _client?: {
    messages: {
      create(params: {
        model: string;
        max_tokens: number;
        system: string;
        thinking?: { type: 'adaptive' } | { type: 'disabled' };
        messages: Array<{ role: string; content: string }>;
      }): Promise<{ content: Array<{ type: 'text'; text: string }> }>;
    };
  },
  _model?: string,
): Promise<TraductorResult> {
  const { entidad, signals } = args;

  if (signals.length === 0) {
    return {
      que_pasa: `Hasta ahora no se detectaron señales sospechosas en los contratos de ${entidad.nombre}.`,
      que_significa:
        'Esto significa que los contratos revisados parecen estar en orden y no hay motivos aparentes para preocuparse por ahora.',
    };
  }

  const signalsText = signals
    .map((s, i) => {
      const label = getSignalLabel(s);
      const sev = getSignalSeverity(s);
      const ev = getSignalEvidence(s);
      const desc = getSignalDescripcion(s);
      return `Señal ${i + 1}: ${label} (severidad ${sev}). ${desc} Evidencia: ${ev}`;
    })
    .join('\n');

  // Try LLM path if client is provided
  if (_client) {
    try {
      const model = _model ?? 'claude-sonnet-4-7';
      const response = await _client.messages.create({
        model,
        max_tokens: 2048,
        system: SYSTEM_PROMPT,
        messages: [
          {
            role: 'user',
            content: `Entidad: ${entidad.nombre} (${entidad.departamento})
NIT: ${entidad.nit}
Sector: ${entidad.sector ?? 'N/A'}
Total contratos: ${entidad.total_contratos}
Valor total: $${entidad.valor_total.toLocaleString('es-CO')}

Señales detectadas:
${signalsText}

Escribe DOS textos:

1. QUE PASÓ (máximo 800 caracteres):
En 2da persona (tu), resume qué pasó. Sé concreto. Solo usa números de la evidencia.

2. QUÉ SIGNIFICA (máximo 1000 caracteres):
En 2da persona, explica qué significa esto para el ciudadano. Sé directo.`,
          },
        ],
      });

      const textBlocks = response.content.filter(
        (b): b is { type: 'text'; text: string } => b.type === 'text',
      );
      const raw = textBlocks.map((b) => b.text).join('\n');

      const quePasoMatch = raw.match(/QUE PASÓ:\s*([\s\S]*?)(?=QUÉ SIGNIFICA:|$)/i);
      const queSignificaMatch = raw.match(/QUÉ SIGNIFICA:\s*([\s\S]*?)$/i);

      let que_pasa =
        quePasoMatch?.[1]?.trim() ?? raw.split('QUÉ SIGNIFICA')[0]?.trim() ?? '';
      let que_significa =
        queSignificaMatch?.[1]?.trim() ??
        raw.split('QUÉ SIGNIFICA')[1]?.trim() ??
        '';

      if (que_pasa.length > 800) que_pasa = que_pasa.slice(0, 797) + '...';
      if (que_significa.length > 1000) que_significa = que_significa.slice(0, 997) + '...';

      if (que_pasa.length > 0) return { que_pasa, que_significa };
    } catch {
      // fall through to structured fallback
    }
  }

  // Structured fallback without LLM
  const severidadAlta = signals.filter((s) => getSignalSeverity(s) === 'alta').length;
  const que_pasa = `Se detectaron ${signals.length} señal(es) en los contratos de ${entidad.nombre}${
    severidadAlta > 0 ? ` — ${severidadAlta} de gravedad alta` : ''
  }.`;

  const que_significa =
    signals.length === 1
      ? `La señal detectada (${getSignalLabel(signals[0]!)}) sugiere posible irregularidad. Podés ejercer control ciudadano.`
      : `Las ${signals.length} señales sugieren posibles irregularidades en la contratación. Ejercé tu derecho al control ciudadano.`;

  return { que_pasa, que_significa };
}