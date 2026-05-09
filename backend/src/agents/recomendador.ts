import type { Entidad, Signal, ContratoResumido } from "./types.js";

export interface AccionRecomendada {
  titulo: string;
  descripcion: string;
  esfuerzo: "bajo" | "medio" | "alto";
}

export interface RecomendadorResult {
  que_podes_hacer: AccionRecomendada[];
  derecho_peticion_md: string;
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

const SISTEMA_DP = `Eres CLARA, asistente que ayuda a ciudadanos colombianos a presentar derechos de petición relacionados con contratación pública sospechosa.

Usa markdown limpio. El documento debe tener:
- Encabezado dirigido al representante legal de la entidad
- Cuerpo refiriendo los contratos sospechosos (por id_contrato)
- Entre 3 y 5 puntos de solicitud basados en las señales
- Recordatorio al final: 15 días hábiles según ley 1755/2015
- Placeholders: [TU NOMBRE], [TU CÉDULA], [TU DIRECCIÓN]
- Tono formal pero claro, como un ciudadano informado`;

/**
 * Recomienda acciones ciudadanas basadas en señales de corrupción detectadas.
 * Siempre en orden de esfuerzo creciente: bajo → medio → alto.
 */
export async function recomendar(
  args: {
    entidad: Entidad;
    signals: Signal[];
    contratos_evidencia: ContratoResumido[];
  },
  client: ClaudeClient,
  model = DEFAULT_MODEL
): Promise<RecomendadorResult> {
  const { entidad, signals, contratos_evidencia } = args;

  const accionesBase: AccionRecomendada[] = [
    {
      titulo: "Derecho de petición",
      descripcion:
        "Pedir información oficial a tu alcaldia sobre estos contratos. Es gratis, toma 15 minutos y está respaldado por el artículo 23 de la Constitución. La entidad tiene 15 días hábiles para responder según la ley 1755 de 2015.",
      esfuerzo: "bajo",
    },
    {
      titulo: "Veeduria ciudadana",
      descripcion:
        "Registrar una veeduria ciudadana en la Personería de tu municipio. Así puedes vigilar directamente cómo se ejecutan estos contratos. Necesitas mínimo 3 ciudadanos y se registra en una semana.",
      esfuerzo: "medio",
    },
    {
      titulo: "Periodismo investigativo",
      descripcion:
        "Enviar la evidencia a medios como Cuestión Pública, La Liga o Verdad Abierta. Ellos tienen capacidad para investigar a profundidad y darle visibilidad nacional a casos de corrupción.",
      esfuerzo: "alto",
    },
  ];

  if (signals.length === 0) {
    return {
      que_podes_hacer: [
        {
          titulo: "Derecho de petición",
          descripcion:
            "Ya que no se detectaron anomalías graves, puedes usar el derecho de petición para pedir información general sobre los contratos y cómo se eligió a los contratistas.",
          esfuerzo: "bajo",
        },
      ],
      derecho_peticion_md: "",
    };
  }

  // Build contract list for the prompt
  const contratosLines = contratos_evidencia
    .map(
      (c) =>
        `- **${c.id_contrato}**: ${c.objeto} ($${c.valor.toLocaleString("es-CO")}) - contratista: ${c.proveedor}`
    )
    .join("\n");

  const signalsLines = signals
    .map((s) => `- **${s.tipo}** (${s.severidad}): ${s.descripcion}`)
    .join("\n");

  const response = await client.messages.create({
    model,
    max_tokens: 2048,
    thinking: { type: "adaptive" },
    system: SISTEMA_DP,
    messages: [
      {
        role: "user",
        content: `Entidad: ${entidad.nombre}
Departamento: ${entidad.departamento}

Contratos bajo sospecha:
${contratosLines}

Señales detectadas:
${signalsLines}

Escribe el texto completo de un derecho de petición en markdown. Dirígelo al representante legal de la entidad. Incluye los IDs de contrato en el cuerpo. Termina con el recordatorio de 15 días hábiles según ley 1755/2015.`,
      },
    ],
  });

  const textBlocks = response.content.filter(
    (b): b is { type: "text"; text: string } => b.type === "text"
  );
  const derecho_peticion_md = textBlocks.map((b) => b.text).join("\n").trim();

  return {
    que_podes_hacer: accionesBase,
    derecho_peticion_md,
  };
}