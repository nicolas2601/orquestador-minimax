import type { Signal, SignalLegacy, Entidad, ContratoResumido, AccionRecomendada, RecomendadorResult } from './types.js';

const SIGNAL_LABELS: Record<string, string> = {
  'S-1': 'Objeto vago del contrato',
  'S-2': 'Contratistas en múltiples entidades',
  'S-3': 'Sobrecostos vs municipios vecinos',
};

const SISTEMA_DP = `Eres CLARA, asistente que ayuda a ciudadanos colombianos a presentar derechos de petición relacionados con contratación pública sospechosa.

Usa markdown limpio. El documento debe tener:
- Encabezado dirigido al representante legal de la entidad
- Cuerpo refiriendo los contratos sospechosos (por id_contrato)
- Entre 3 y 5 puntos de solicitud basados en las señales
- Recordatorio al final: 15 días hábiles según ley 1755/2015
- Placeholders: [TU NOMBRE], [TU CÉDULA], [TU DIRECCIÓN]
- Tono formal pero claro, como un ciudadano informado`;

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

function buildDerechoPeticionMd(
  entidad: Entidad,
  signals: Signal[],
  contratos: ContratoResumido[],
): string {
  const signalSummary = signals
    .map((s) => {
      const label = getSignalLabel(s);
      const sev = getSignalSeverity(s);
      const ev = getSignalEvidence(s);
      return `**${label}** (${sev}): ${ev}`;
    })
    .join('\n');

  const contractList =
    contratos.length > 0
      ? contratos
          .map(
            (c) =>
              `- **${c.id_contrato}**: ${c.objeto} ($${c.valor.toLocaleString('es-CO')}) — contratista: ${c.proveedor}`,
          )
          .join('\n')
      : '(sin contratos específicos disponibles)';

  return `# DERECHO DE PETICIÓN

**Para:** Representante Legal de ${entidad.nombre}
**Departamento:** ${entidad.departamento}

---

## SOLICITUD

En ejercicio del derecho de petición consagrado en el artículo 23 de la Constitución Política de Colombia, y en cumplimiento de la Ley 1755 de 2015, me permito solicitar la siguiente información:

### 1. Señales detectadas en análisis de contratación:
${signals.length > 0 ? signalSummary : 'Sin alertas críticas reportadas.'}

### 2. Contratos identificados:
${contractList}

### 3. Puntos de solicitud:
1. Información detallada sobre el proceso de contratación de los contratos listados.
2. Copia de los estudios técnicos y financieros que sustentaron la selección de contratistas.
3. Verificación de cumplimiento de los requisitos legales para la modalidad de contratación empleada.
4. Detalle de las garantías vigentes asociadas a cada contrato.
5. Información sobre seguimiento y control por parte del supervisor del contrato.

---

**Nota:** Se solicita respuesta en el término de 15 días hábiles, conforme a la Ley 1755 de 2015.

**[TU NOMBRE]**
**[TU CÉDULA]**
**[TU DIRECCIÓN]**`;
}

/**
 * Recomienda acciones ciudadanas basadas en señales de corrupción detectadas.
 * Soporta tanto SignalLegacy (con tipo/severidad/descripcion) como SignalCanonical (con id/nombre/evidencia/severity).
 * Siempre en orden de esfuerzo creciente: bajo → medio → alto.
 */
export async function recomendar(
  args: {
    entidad: Entidad;
    signals: Signal[];
    contratos_evidencia: ContratoResumido[];
  },
  _client?: {
    messages: {
      create(params: {
        model: string;
        max_tokens: number;
        thinking?: { type: 'adaptive' } | { type: 'disabled' };
        system: string;
        messages: Array<{ role: string; content: string }>;
      }): Promise<{ content: Array<{ type: 'text'; text: string }> }>;
    };
  },
  _model?: string,
): Promise<RecomendadorResult> {
  const { entidad, signals, contratos_evidencia } = args;

  const accionesBase: AccionRecomendada[] = [
    {
      titulo: 'Derecho de petición',
      descripcion:
        'Pedir información oficial a tu alcaldia sobre estos contratos. Es gratis, toma 15 minutos y está respaldado por el artículo 23 de la Constitución. La entidad tiene 15 días hábiles para responder según la ley 1755 de 2015.',
      esfuerzo: 'bajo',
    },
    {
      titulo: 'Veeduria ciudadana',
      descripcion:
        'Registrar una veeduria ciudadana en la Personería de tu municipio. Así puedes vigilar directamente cómo se ejecutan estos contratos. Necesitas mínimo 3 ciudadanos y se registra en una semana.',
      esfuerzo: 'medio',
    },
    {
      titulo: 'Periodismo investigativo',
      descripcion:
        'Enviar la evidencia a medios como Cuestión Pública, La Liga o Verdad Abierta. Ellos tienen capacidad para investigar a profundidad y darle visibilidad nacional a casos de corrupción.',
      esfuerzo: 'alto',
    },
  ];

  if (signals.length === 0) {
    return {
      que_podes_hacer: [
        {
          titulo: 'Derecho de petición',
          descripcion:
            'Ya que no se detectaron anomalías graves, puedes usar el derecho de petición para pedir información general sobre los contratos y cómo se eligió a los contratistas.',
          esfuerzo: 'bajo',
        },
      ],
      derecho_peticion_md: '',
    };
  }

  // Build contract list for the prompt
  const contratosLines = contratos_evidencia
    .map(
      (c) =>
        `- **${c.id_contrato}**: ${c.objeto} ($${c.valor.toLocaleString('es-CO')}) - contratista: ${c.proveedor}`,
    )
    .join('\n');

  const signalsLines = signals
    .map((s) => {
      const label = getSignalLabel(s);
      const sev = getSignalSeverity(s);
      const desc = getSignalDescripcion(s);
      return `- **${label}** (${sev}): ${desc}`;
    })
    .join('\n');

  let derecho_peticion_md = '';

  // Try LLM path if client is provided
  if (_client) {
    const model = _model ?? 'claude-sonnet-4-7';
    const response = await _client.messages.create({
      model,
      max_tokens: 2048,
      thinking: { type: 'adaptive' },
      system: SISTEMA_DP,
      messages: [
        {
          role: 'user',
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
      (b): b is { type: 'text'; text: string } => b.type === 'text',
    );
    derecho_peticion_md = textBlocks.map((b) => b.text).join('\n').trim();
  }

  // Fallback: build structured markdown if no client or empty response
  if (!derecho_peticion_md) {
    derecho_peticion_md = buildDerechoPeticionMd(entidad, signals, contratos_evidencia);
  }

  return {
    que_podes_hacer: accionesBase,
    derecho_peticion_md,
  };
}