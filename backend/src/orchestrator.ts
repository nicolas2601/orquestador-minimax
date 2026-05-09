import type {
  AccionCiudadana,
  AuditRequest,
  AuditResponse,
  ContratoResumido,
  Entidad,
  Signal,
} from './schemas/audit.js';
import { AuditResponseSchema } from './schemas/audit.js';
import { getEntidad, getContratosEntidad } from './tools/secop.js';
import { analizar } from './agents/analizador.js';
import { traducir } from './agents/traductor.js';
import { recomendar } from './agents/recomendador.js';
import { aggregate } from './aggregator.js';

export type OrchestrateError =
  | { kind: 'entidad_not_found'; nit: string }
  | { kind: 'tools_failed'; details: string }
  | { kind: 'llm_rate_limit'; retries: number }
  | { kind: 'invalid_response'; zodIssues: unknown };

export class OrchestrateException extends Error {
  readonly error: OrchestrateError;
  constructor(error: OrchestrateError) {
    super(`[orchestrator] ${error.kind}`);
    this.name = 'OrchestrateException';
    this.error = error;
  }
}

const MAX_LLM_RETRIES = 3;
const BACKOFF_MS: readonly number[] = [250, 750, 2250];

const EMPTY_QUE_PASA =
  'No detectamos alertas críticas en los contratos públicos de esta entidad. Esto NO significa que todo esté perfecto: significa que con las 3 señales que CLARA revisa hoy, no salieron disparadas. Vale la pena seguir mirando.';
const EMPTY_QUE_SIGNIFICA =
  'CLARA mira tres patrones: contratos con objeto vago, contratistas que aparecen en muchas entidades a la vez, y sobrecostos comparados con municipios vecinos. Ninguno se disparó hoy, pero los contratos cambian todo el tiempo. Volvé a revisar cada 1-2 meses, sobre todo cuando se firmen contratos grandes (más de $500 millones).';
const EMPTY_ACCIONES: AccionCiudadana[] = [
  {
    titulo: 'Suscribite al SECOP de tu entidad',
    descripcion:
      'Activá alertas en https://www.colombiacompra.gov.co/ para que te llegue un correo cuando esta entidad firme un contrato nuevo. Es lo más rápido para no perderte movimientos importantes.',
    esfuerzo: 'bajo',
  },
  {
    titulo: 'Hacé un derecho de petición preventivo',
    descripcion:
      'Aunque no haya alertas, podés pedir el listado de contratos que se firmarán este trimestre. La entidad tiene 15 días hábiles para responder por ley (1755/2015). Es gratis.',
    esfuerzo: 'medio',
  },
  {
    titulo: 'Sumate a una veeduría ciudadana',
    descripcion:
      'Las veedurías hacen seguimiento sistemático a entidades específicas. Buscá una activa en tu municipio en la Personería o creá una con 3+ vecinos según ley 850/2003.',
    esfuerzo: 'alto',
  },
];


function isRateLimitError(err: unknown): boolean {
  if (err instanceof Error) {
    const msg = err.message.toLowerCase();
    if (msg.includes('429') || msg.includes('rate limit') || msg.includes('rate_limit')) {
      return true;
    }
  }
  if (typeof err === 'object' && err !== null && 'status' in err) {
    const status = (err as { status: unknown }).status;
    if (typeof status === 'number' && status === 429) return true;
  }
  return false;
}

async function withRetry<T>(
  label: string,
  requestId: string,
  fn: () => Promise<T>,
): Promise<T> {
  let lastErr: unknown = null;
  for (let attempt = 0; attempt < MAX_LLM_RETRIES; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (!isRateLimitError(err)) throw err;
      const delay = BACKOFF_MS[attempt] ?? BACKOFF_MS[BACKOFF_MS.length - 1] ?? 2000;
      console.warn(
        `[orchestrator] ${requestId} ${label} rate-limited attempt=${attempt + 1}/${MAX_LLM_RETRIES} retrying in ${delay}ms`,
      );
      await new Promise<void>((resolve) => setTimeout(resolve, delay));
    }
  }
  console.error(`[orchestrator] ${requestId} ${label} exhausted retries`, lastErr);
  throw new OrchestrateException({ kind: 'llm_rate_limit', retries: MAX_LLM_RETRIES });
}

interface AggregateResult {
  severity_total: 'baja' | 'media' | 'alta';
  candidato_fuerte: boolean;
  contratos_revisados: number;
}

interface NarrativeBlock {
  que_pasa: string;
  que_significa: string;
}

interface RecommendationBlock {
  que_podes_hacer: AccionCiudadana[];
  derecho_peticion_md: string;
}

async function fetchEntidad(nit: string, requestId: string): Promise<Entidad> {
  try {
    const entidad = await getEntidad(nit);
    if (entidad) return entidad;
    console.warn(`[orchestrator] ${requestId} entidad_not_found nit=${nit}`);
    throw new OrchestrateException({ kind: 'entidad_not_found', nit });
  } catch (err) {
    if (err instanceof OrchestrateException) throw err;
    console.error(`[orchestrator] ${requestId} entidad lookup failed`, err);
    throw new OrchestrateException({ kind: 'tools_failed', details: err instanceof Error ? err.message : String(err) });
  }
}

async function fetchContratos(
  nit: string,
  requestId: string,
): Promise<ContratoResumido[]> {
  try {
    return await getContratosEntidad(nit, 50);
  } catch (err) {
    const details = err instanceof Error ? err.message : String(err);
    console.error(`[orchestrator] ${requestId} contratos fetch failed`, err);
    throw new OrchestrateException({ kind: 'tools_failed', details });
  }
}

async function runAnalizador(nit: string, requestId: string): Promise<Signal[]> {
  return withRetry('analizar', requestId, async () => {
    try {
      return await analizar(nit);
    } catch (err) {
      if (isRateLimitError(err)) throw err;
      const details = err instanceof Error ? err.message : String(err);
      console.error(`[orchestrator] ${requestId} analizador failed`, err);
      throw new OrchestrateException({ kind: 'tools_failed', details });
    }
  });
}

async function runTraductor(
  entidad: Entidad,
  signals: Signal[],
  requestId: string,
): Promise<NarrativeBlock> {
  return withRetry('traducir', requestId, async () => {
    try {
      const result = await traducir({ entidad, signals });
      return { que_pasa: result.que_pasa, que_significa: result.que_significa };
    } catch (err) {
      if (isRateLimitError(err)) throw err;
      const details = err instanceof Error ? err.message : String(err);
      console.error(`[orchestrator] ${requestId} traductor failed`, err);
      throw new OrchestrateException({ kind: 'tools_failed', details });
    }
  });
}

async function runRecomendador(
  entidad: Entidad,
  signals: Signal[],
  contratos_evidencia: ContratoResumido[],
  requestId: string,
): Promise<RecommendationBlock> {
  return withRetry('recomendar', requestId, async () => {
    try {
      const result = await recomendar({ entidad, signals, contratos_evidencia });
      return {
        que_podes_hacer: result.que_podes_hacer,
        derecho_peticion_md: result.derecho_peticion_md,
      };
    } catch (err) {
      if (isRateLimitError(err)) throw err;
      const details = err instanceof Error ? err.message : String(err);
      console.error(`[orchestrator] ${requestId} recomendador failed`, err);
      throw new OrchestrateException({ kind: 'tools_failed', details });
    }
  });
}

function buildEmptyNarrative(): NarrativeBlock {
  return { que_pasa: EMPTY_QUE_PASA, que_significa: EMPTY_QUE_SIGNIFICA };
}

function buildEmptyRecommendation(entidad: Entidad): RecommendationBlock {
  // Empty state: las 3 acciones por nivel de esfuerzo + plantilla de derecho
  // de petición preventivo personalizada con el nombre y NIT de la entidad.
  const dp = `# Derecho de petición — solicitud preventiva

**Para**: Representante legal de **${entidad.nombre}** (NIT ${entidad.nit})

**De**: [TU NOMBRE COMPLETO] · CC [TU CÉDULA] · [TU DIRECCIÓN] · [TU CORREO]

**Asunto**: Solicitud de información sobre contratación pública (Art. 23 C.N. · Ley 1755/2015)

---

Respetuosamente, en ejercicio del derecho fundamental de petición consagrado en el Art. 23 de la Constitución Política y reglamentado por la Ley 1755 de 2015, solicito a esa entidad la siguiente información:

1. Listado de contratos firmados o por firmar durante el trimestre actual.
2. Para los 5 contratos de mayor valor: objeto, modalidad, contratista, valor total y fecha de inicio.
3. Plan Anual de Adquisiciones vigente.
4. Listado de veedurías ciudadanas que actualmente hacen seguimiento a la entidad.

Esta solicitud no se enmarca en una denuncia ni reclamación específica — busca acompañar el deber ciudadano de seguimiento a la inversión pública.

Conforme a la Ley 1755/2015, la entidad cuenta con **15 días hábiles** para responder.

Cordialmente,

[TU FIRMA]
[FECHA DE ENVÍO]
`;
  return { que_podes_hacer: EMPTY_ACCIONES, derecho_peticion_md: dp };
}

export async function orchestrate(req: AuditRequest): Promise<AuditResponse> {
  const requestId =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const start = Date.now();
  console.log(
    `[orchestrator] ${requestId} start nit=${req.nit_entidad}${req.contract_id ? ` contract=${req.contract_id}` : ''}`,
  );

  const entidad = await fetchEntidad(req.nit_entidad, requestId);
  console.log(
    `[orchestrator] ${requestId} entidad ok nombre="${entidad.nombre}" dept=${entidad.departamento}`,
  );

  const [contratos, signals] = await Promise.all([
    fetchContratos(req.nit_entidad, requestId),
    runAnalizador(req.nit_entidad, requestId),
  ]);
  console.log(
    `[orchestrator] ${requestId} signals=${signals.length} contratos=${contratos.length}`,
  );

  const aggregated: AggregateResult = aggregate(signals, entidad, contratos.length);
  console.log(
    `[orchestrator] ${requestId} aggregate severity=${aggregated.severity_total} candidato_fuerte=${aggregated.candidato_fuerte}`,
  );

  const narrative =
    signals.length === 0
      ? buildEmptyNarrative()
      : await runTraductor(entidad, signals, requestId);

  const recommendation =
    signals.length === 0
      ? buildEmptyRecommendation(entidad)
      : await runRecomendador(entidad, signals, contratos, requestId);

  const draft: AuditResponse = {
    entidad,
    que_pasa: narrative.que_pasa,
    que_significa: narrative.que_significa,
    que_podes_hacer: recommendation.que_podes_hacer,
    evidencia: {
      contratos_revisados: aggregated.contratos_revisados,
      señales_disparadas: signals,
    },
    derecho_peticion_md: recommendation.derecho_peticion_md,
    severity_total: aggregated.severity_total,
    candidato_fuerte: aggregated.candidato_fuerte,
    generated_at: new Date().toISOString(),
  };

  const parsed = AuditResponseSchema.safeParse(draft);
  if (!parsed.success) {
    console.error(
      `[orchestrator] ${requestId} invalid_response zod issues`,
      parsed.error.issues,
    );
    throw new OrchestrateException({
      kind: 'invalid_response',
      zodIssues: parsed.error.issues,
    });
  }

  const elapsed = Date.now() - start;
  console.log(
    `[orchestrator] ${requestId} done elapsed=${elapsed}ms severity=${aggregated.severity_total}`,
  );
  return parsed.data;
}
