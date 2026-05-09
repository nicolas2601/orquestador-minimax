import type { Entidad, Signal } from "./types.js";

export interface TraductorResult {
  que_pasa: string;
  que_significa: string;
}

export interface ClaudeClient {
  messages: {
    create(params: {
      model: string;
      max_tokens: number;
      thinking?: { type: "adaptive" } | { type: "disabled" };
      system: string;
      messages: Array<{ role: string; content: string }>;
    }): Promise<{
      content: Array<{ type: "text"; text: string }>;
    }>;
  };
}

const DEFAULT_MODEL = "claude-opus-4-7";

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

/**
 * Traduce señales técnicas de SECOP a español colombiano plano para ciudadanos.
 * @param args.entidad — Entidad pública analizada
 * @param args.signals — Señales técnicas detectadas (anomalías, patrones sospechosos)
 * @returns Texto explicativo en 2da persona, máximo 800 chars en que_pasa, 1000 en que_significa
 */
export async function traducir(
  args: { entidad: Entidad; signals: Signal[] },
  client: ClaudeClient,
  model = DEFAULT_MODEL
): Promise<TraductorResult> {
  const { entidad, signals } = args;

  if (signals.length === 0) {
    return {
      que_pasa: `Hasta ahora no se detectaron señales suspechosas en los contratos de ${entidad.nombre}.`,
      que_significa: `Esto significa que los contratos revisados parecen estar en orden y no hay motivos aparentes para preocuparse por ahora.`,
    };
  }

  const signalsText = signals
    .map(
      (s, i) =>
        `Señal ${i + 1}: ${s.tipo} (severidad ${s.severidad}). ${s.descripcion}`
    )
    .join("\n");

  const response = await client.messages.create({
    model,
    max_tokens: 2048,
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: `Entidad: ${entidad.nombre} (${entidad.departamento})
NIT: ${entidad.nit}
Sector: ${entidad.sector}
Total contratos: ${entidad.total_contratos}
Valor total: $${entidad.valor_total.toLocaleString("es-CO")}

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
    (b): b is { type: "text"; text: string } => b.type === "text"
  );
  const raw = textBlocks.map((b) => b.text).join("\n");

  // Parse the two sections
  const quePasoMatch = raw.match(/QUE PASÓ:\s*([\s\S]*?)(?=QUÉ SIGNIFICA:|$)/i);
  const queSignificaMatch = raw.match(/QUÉ SIGNIFICA:\s*([\s\S]*?)$/i);

  let que_pasa = quePasoMatch?.[1]?.trim() ?? raw.split("QUÉ SIGNIFICA")[0]?.trim() ?? "";
  let que_significa =
    queSignificaMatch?.[1]?.trim() ??
    raw.split("QUÉ SIGNIFICA")[1]?.trim() ??
    "";

  // Truncate to hard limits
  if (que_pasa.length > 800) que_pasa = que_pasa.slice(0, 797) + "...";
  if (que_significa.length > 1000)
    que_significa = que_significa.slice(0, 997) + "...";

  return { que_pasa, que_significa };
}