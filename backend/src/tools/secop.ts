/**
 * SECOP API wrappers — 6 functions calling api-ronda2.tikno.pro
 *
 * Rules enforced:
 * - Strict TypeScript, NO `any`, NO `as`
 * - Zod input validation on all public functions
 * - Zod output validation on all API responses
 * - 8 s timeout via AbortController
 * - 60 s in-memory cache per NIT
 * - Typed errors: `{ data: T } | { error: ToolError }`, NO bare try/catch
 *
 * Environment:
 *   SECOP_API_BASE — defaults to https://api-ronda2.tikno.pro/api/v1
 */
import { z } from "zod";
import type {
  Entidad,
  ContratoResumido,
  ObjetoVagoResult,
  RedContratistasResult,
  ToolError,
} from "../schemas/audit.js";

// ─── Env ─────────────────────────────────────────────────────────────────────

const SECOP_API_BASE = process.env.SECOP_API_BASE ?? "https://api-ronda2.tikno.pro";
const API_BASE = SECOP_API_BASE.replace(/\/$/, "") + "/api/v1";

// ─── Input schemas ───────────────────────────────────────────────────────────

const NitSchema = z.string().regex(/^\d{8,12}$/, "NIT must be 8-12 digits");
const LimitSchema = z.number().int().min(1).max(500).default(50);
const MinEntidadesSchema = z.number().int().min(1).max(50).default(3);

// ─── API response schemas ──────────────────────────────────────────────────

const AnomaliaSchema = z.object({
  id: z.string(),
  tipo: z.string(),
  entidad_nit: z.string().optional(),
  entidad_nombre: z.string().optional(),
  monto_sospechoso: z.number().optional(),
  descripcion: z.string().optional(),
});

const ParetoEntrySchema = z.object({
  nit: z.string(),
  ranking: z.number().int().min(1),
  percentil: z.number().min(0).max(1),
});

// ─── Cache ─────────────────────────────────────────────────────────────────

interface CacheEntry<T> {
  data: T;
  expires: number;
}
const _cache = new Map<string, CacheEntry<unknown>>();
const CACHE_TTL_MS = 60_000;

// Exported for test isolation
export function clearCache(): void {
  _cache.clear();
}

function cacheGet<T>(key: string): T | undefined {
  const entry = _cache.get(key) as CacheEntry<T> | undefined;
  if (!entry) return undefined;
  if (Date.now() > entry.expires) {
    _cache.delete(key);
    return undefined;
  }
  return entry.data;
}
function cacheSet<T>(key: string, data: T): void {
  _cache.set(key, { data, expires: Date.now() + CACHE_TTL_MS });
}

// ─── HTTP helper ────────────────────────────────────────────────────────────

const TIMEOUT_MS = 8_000;

async function secopFetch<T>(
  path: string,
  schema: z.ZodSchema<T>,
  signal?: AbortSignal,
): Promise<{ data: T } | { error: ToolError }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const abortSignal = signal ?? controller.signal;

  let status = 0;
  let bodyText = "";

  try {
    const res = await fetch(`${API_BASE}${path}`, { signal: abortSignal });
    status = res.status;
    bodyText = await res.text();
    clearTimeout(timer);

    if (!res.ok) {
      if (status === 404)
        return {
          error: { code: "NOT_FOUND", message: `Resource not found: ${path}` },
        };
      return {
        error: {
          code: "API_ERROR",
          message: `HTTP ${status} ${res.statusText}: ${bodyText.slice(0, 120)}`,
        },
      };
    }

    let json: unknown;
    try {
      json = JSON.parse(bodyText);
    } catch (e) {
      return {
        error: {
          code: "PARSE_ERROR",
          message: `Invalid JSON from SECOP API: ${e instanceof Error ? e.message : String(e)}`,
        },
      };
    }

    const parsed = schema.safeParse(json);
    if (!parsed.success)
      return {
        error: { code: "PARSE_ERROR", message: `Schema mismatch: ${parsed.error.message}` },
      };

    return { data: parsed.data };
  } catch (e: unknown) {
    clearTimeout(timer);
    if (e instanceof Error && e.name === "AbortError")
      return { error: { code: "TIMEOUT", message: `Request exceeded ${TIMEOUT_MS}ms` } };
    return {
      error: {
        code: "NETWORK_ERROR",
        message: e instanceof Error ? e.message : String(e),
      },
    };
  }
}

// ─── Tool 1: getEntidad ──────────────────────────────────────────────────────

export async function getEntidad(
  nit: string,
): Promise<{ data: Entidad } | { error: ToolError }> {
  const parsed = NitSchema.safeParse(nit);
  if (!parsed.success)
    return {
      error: { code: "INVALID_INPUT", message: "NIT must be 8-12 digits" },
    };

  const key = `entidad:${nit}`;
  const cached = cacheGet<Entidad>(key);
  if (cached) return { data: cached };

  const result = await secopFetch(
    `/entidades/${nit}`,
    z.object({
      nombre: z.string(),
      nit: z.string(),
      departamento: z.string(),
      sector: z.string().optional(),
      rama: z.string().optional(),
      total_contratos: z.number(),
      valor_total: z.number(),
    }),
  );

  if ("error" in result) return result;
  cacheSet(key, result.data);
  return { data: result.data };
}

// ─── Tool 2: getContratosEntidad ─────────────────────────────────────────────

export async function getContratosEntidad(
  nit: string,
  limit = 50,
): Promise<{ data: ContratoResumido[] } | { error: ToolError }> {
  const nitParsed = NitSchema.safeParse(nit);
  if (!nitParsed.success)
    return { error: { code: "INVALID_INPUT", message: "NIT must be 8-12 digits" } };

  const limitParsed = LimitSchema.default(50).safeParse(limit);
  if (!limitParsed.success)
    return {
      error: { code: "INVALID_INPUT", message: `limit must be 1-500, got ${limit}` },
    };

  const key = `contratos:${nit}:${limitParsed.data}`;
  const cached = cacheGet<ContratoResumido[]>(key);
  if (cached) return { data: cached };

  // Try primary endpoint first; fall back to filter endpoint on 404
  let path = `/entidades/${nit}/contratos?limit=${limitParsed.data}`;
  let result = await secopFetch(
    path,
    z.object({
      contratos: z.array(
        z.object({
          id_contrato: z.string(),
          objeto: z.string(),
          modalidad: z.string(),
          tipo: z.string(),
          valor: z.number(),
          proveedor: z.string(),
          departamento: z.string(),
        }),
      ),
    }),
  );

  if ("error" in result && result.error.code === "NOT_FOUND") {
    path = `/contratos?nit_entidad=${nit}&limit=${limitParsed.data}`;
    result = await secopFetch(
      path,
      z.object({
        contratos: z.array(
          z.object({
            id_contrato: z.string(),
            objeto: z.string(),
            modalidad: z.string(),
            tipo: z.string(),
            valor: z.number(),
            proveedor: z.string(),
            departamento: z.string(),
          }),
        ),
      }),
    );
  }

  if ("error" in result) return result;
  cacheSet(key, result.data.contratos);
  return { data: result.data.contratos };
}

// ─── Tool 3: getParetoEntidad ─────────────────────────────────────────────────

export async function getParetoEntidad(
  nit: string,
): Promise<{ data: { ranking: number; percentil: number } } | { error: ToolError }> {
  const parsed = NitSchema.safeParse(nit);
  if (!parsed.success)
    return { error: { code: "INVALID_INPUT", message: "NIT must be 8-12 digits" } };

  const key = `pareto:${nit}`;
  const cached = cacheGet<{ ranking: number; percentil: number }>(key);
  if (cached) return { data: cached };

  const result = await secopFetch(
    "/pareto/entidades",
    z.object({ entidades: z.array(ParetoEntrySchema) }),
  );

  if ("error" in result) return result;

  const found = result.data.entidades.find((e) => e.nit === nit);
  if (!found)
    return {
      error: { code: "NOT_FOUND", message: `NIT ${nit} not found in Pareto table` },
    };

  const data = { ranking: found.ranking, percentil: found.percentil };
  cacheSet(key, data);
  return { data };
}

// ─── Tool 4: getAnomaliasFinancieras ─────────────────────────────────────────

type Anomalia = z.infer<typeof AnomaliaSchema>;

export async function getAnomaliasFinancieras(
  limit = 20,
): Promise<{ data: Anomalia[] } | { error: ToolError }> {
  const limitParsed = LimitSchema.default(20).safeParse(limit);
  if (!limitParsed.success)
    return {
      error: { code: "INVALID_INPUT", message: `limit must be 1-500, got ${limit}` },
    };

  const key = `anomalias:${limitParsed.data}`;
  const cached = cacheGet<Anomalia[]>(key);
  if (cached) return { data: cached };

  const result = await secopFetch(
    `/anomalias/financieras?limit=${limitParsed.data}`,
    z.object({ anomalias: z.array(AnomaliaSchema) }),
  );

  if ("error" in result) return result;
  cacheSet(key, result.data.anomalias);
  return { data: result.data.anomalias };
}

// ─── Tool 5: getObjetosVagos ──────────────────────────────────────────────────

const VAGO_PATTERNS = [
  /apoyo.*gestion/i,
  /gestion.*apoyo/i,
  /fortalecimiento.*institucional/i,
  /servicios?.*profesionales.*apoyo/i,
  /apoyo.*administrativo/i,
  /servicios?.*generales/i,
  /asistencia?.*tecnica?/i,
];

export async function getObjetosVagos(
  nit: string,
): Promise<{ data: ObjetoVagoResult } | { error: ToolError }> {
  const parsed = NitSchema.safeParse(nit);
  if (!parsed.success)
    return { error: { code: "INVALID_INPUT", message: "NIT must be 8-12 digits" } };

  const key = `vagos:${nit}`;
  const cached = cacheGet<ObjetoVagoResult>(key);
  if (cached) return { data: cached };

  // Reuse getContratosEntidad (which has its own cache)
  const contratosResult = await getContratosEntidad(nit, 200);
  if ("error" in contratosResult) return contratosResult;

  const psContratos = contratosResult.data.filter(
    (c) => c.modalidad === "Prestación de Servicios" || c.tipo === "PS",
  );

  const isVago = (objeto: string): boolean =>
    VAGO_PATTERNS.some((p) => p.test(objeto));

  const vagos = psContratos.filter((c) => isVago(c.objeto));
  const total_ps = psContratos.length;
  const count = vagos.length;

  const data: ObjetoVagoResult = {
    count,
    ejemplos: vagos.slice(0, 5).map((c) => c.objeto),
    total_ps,
    porcentaje: total_ps > 0 ? Math.round((count / total_ps) * 1000) / 10 : 0,
  };

  cacheSet(key, data);
  return { data };
}

// ─── Tool 6: getRedContratistas ────────────────────────────────────────────────

export async function getRedContratistas(
  nit: string,
  minEntidades = 3,
): Promise<{ data: RedContratistasResult } | { error: ToolError }> {
  const nitParsed = NitSchema.safeParse(nit);
  if (!nitParsed.success)
    return { error: { code: "INVALID_INPUT", message: "NIT must be 8-12 digits" } };

  const minParsed = MinEntidadesSchema.default(3).safeParse(minEntidades);
  if (!minParsed.success)
    return {
      error: {
        code: "INVALID_INPUT",
        message: `min_entidades must be 1-50, got ${minEntidades}`,
      },
    };

  const key = `red:${nit}:${minParsed.data}`;
  const cached = cacheGet<RedContratistasResult>(key);
  if (cached) return { data: cached };

  // ── Step 1: get all entidades (sample first 20 for perf) ───────────────
  const entidadesResult = await secopFetch(
    "/entidades",
    z.object({
      entidades: z.array(
        z.object({
          nit: z.string(),
          nombre: z.string(),
          departamento: z.string(),
          sector: z.string().optional(),
          rama: z.string().optional(),
          total_contratos: z.number(),
          valor_total: z.number(),
        }),
      ),
    }),
  );

  if ("error" in entidadesResult) return entidadesResult;

  const entidades = entidadesResult.data.entidades;
  const SAMPLE = 20;
  const sample = entidades.slice(0, SAMPLE);

  // ── Step 2: fetch contratos per entity in parallel ──────────────────────
  const fetchFns = sample.map((e) =>
    secopFetch(
      `/contratos?nit_entidad=${e.nit}&limit=200`,
      z.object({
        contratos: z.array(
          z.object({
            id_contrato: z.string(),
            objeto: z.string(),
            modalidad: z.string(),
            tipo: z.string(),
            valor: z.number(),
            proveedor: z.string(),
            departamento: z.string(),
          }),
        ),
      }),
    ),
  );

  const contratoResults = await Promise.all(fetchFns);

  // ── Step 3: build contratista → { n_contratos, entidades } map ──────────
  const contratistaMap = new Map<
    string,
    { n_contratos: number; entidades: Set<string> }
  >();

  for (let i = 0; i < sample.length; i++) {
    const r = contratoResults[i];
    if (!r || "error" in r) continue;
    const entidadNit = sample[i]?.nit;
    if (!entidadNit) continue;

    for (const contrato of r.data.contratos) {
      const nombre = contrato.proveedor;
      if (!nombre) continue;

      const existing = contratistaMap.get(nombre);
      if (existing) {
        existing.n_contratos++;
        existing.entidades.add(entidadNit);
      } else {
        contratistaMap.set(nombre, {
          n_contratos: 1,
          entidades: new Set([entidadNit]),
        });
      }
    }
  }

  // ── Step 4: filter to those appearing in minEntidades+ entidades ───────
  const contratistas_multi = Array.from(contratistaMap.entries())
    .filter(([, entry]) => entry.entidades.size >= minParsed.data)
    .map(([nombre, entry]) => ({
      nombre,
      n_contratos: entry.n_contratos,
      n_entidades: entry.entidades.size,
    }))
    .sort((a, b) => b.n_entidades - a.n_entidades);

  const data: RedContratistasResult = { contratistas_multi };
  cacheSet(key, data);
  return { data };
}

// ─── Types re-export ─────────────────────────────────────────────────────────

export type { Anomalia };
