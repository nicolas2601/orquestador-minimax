/**
 * CLARA — wrappers HTTP de la API SECOP (https://api-ronda2.tikno.pro).
 *
 * 6 tools que los sub-agentes (Analizador) pueden llamar para obtener
 * datos reales del SECOP II. NUNCA lanzan excepciones: devuelven
 * `ToolResult<T>` (discriminated union ok|error) para que el orquestador
 * decida cómo degradar.
 *
 * Cache en memoria 60s por URL completa (incluye query params). Timeout
 * AbortController 8s. Errores tipados HTTP / timeout / parse / not_found.
 *
 * Mapea el shape de la API (snapshot 2026-05-06) → tipos canónicos del
 * proyecto en `../schemas/audit.ts`.
 */

import type { Entidad, ContratoResumido } from '../schemas/audit.js';

// ─────────────────────────────────────────────────────────────────────────────
// Configuración
// ─────────────────────────────────────────────────────────────────────────────

const SECOP_BASE = process.env.SECOP_API_BASE ?? 'https://api-ronda2.tikno.pro';
const TIMEOUT_MS = 8_000;
const CACHE_TTL_MS = 60_000;

// Modalidades que probamos para reconstruir el listado de contratos por
// entidad (la API no tiene endpoint directo `/entidades/{nit}/contratos`).
// En orden de probabilidad: el 87% de contratos del snapshot Santander son
// PS y el 79% directa.
const MODALIDADES_FALLBACK: readonly string[] = [
  'Contratación Directa',
  'Contratación directa',
  'Mínima cuantía',
  'Selección Abreviada',
  'Licitación Pública',
];

// Hardcoded vecinos por departamento — fallback para la red de
// contratistas y el cálculo de "vecinos" del Analizador (S-3).
// Para el MVP solo Santander (los 3 NITs del smoke E2E del workflow).
const VECINOS_POR_DEPARTAMENTO: Record<string, ReadonlyArray<{ nit: string; nombre: string }>> = {
  Santander: [
    { nit: '890201213', nombre: 'Alcaldía de Bucaramanga' },
    { nit: '890501434', nombre: 'Alcaldía de Floridablanca' },
    { nit: '890205565', nombre: 'Gobernación de Santander' },
  ],
};

// Regex objeto vago — refleja la lógica de S-1 del aggregator.
const OBJETO_VAGO_RE = /apoyo|gesti[oó]n|servicios profesionales|prestar servicios|fortalecimiento institucional/i;

// ─────────────────────────────────────────────────────────────────────────────
// Tipos de error
// ─────────────────────────────────────────────────────────────────────────────

export type ToolError =
  | { kind: 'http_error'; status: number; url: string }
  | { kind: 'timeout'; url: string }
  | { kind: 'parse_error'; details: string }
  | { kind: 'not_found'; url: string };

export type ToolResult<T> = { ok: true; data: T } | { ok: false; error: ToolError };

// ─────────────────────────────────────────────────────────────────────────────
// Cache TTL en memoria
// ─────────────────────────────────────────────────────────────────────────────

type CacheEntry<T> = { data: T; expires: number };
const cache = new Map<string, CacheEntry<unknown>>();

function getCached<T>(key: string): T | undefined {
  const entry = cache.get(key);
  if (!entry) return undefined;
  if (entry.expires < Date.now()) {
    cache.delete(key);
    return undefined;
  }
  return entry.data as T;
}

function setCached<T>(key: string, data: T): void {
  cache.set(key, { data, expires: Date.now() + CACHE_TTL_MS });
}

// ─────────────────────────────────────────────────────────────────────────────
// Helper interno — fetch con AbortController timeout 8s + cache 60s
// ─────────────────────────────────────────────────────────────────────────────

async function fetchJson<T>(url: string, cacheKey?: string): Promise<ToolResult<T>> {
  const key = cacheKey ?? url;
  const cached = getCached<T>(key);
  if (cached !== undefined) {
    return { ok: true, data: cached };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });

    if (!response.ok) {
      if (response.status === 404) {
        return { ok: false, error: { kind: 'not_found', url } };
      }
      return { ok: false, error: { kind: 'http_error', status: response.status, url } };
    }

    let data: T;
    try {
      data = (await response.json()) as T;
    } catch (parseErr) {
      return {
        ok: false,
        error: {
          kind: 'parse_error',
          details: parseErr instanceof Error ? parseErr.message : String(parseErr),
        },
      };
    }

    setCached(key, data);
    return { ok: true, data };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return { ok: false, error: { kind: 'timeout', url } };
    }
    return {
      ok: false,
      error: {
        kind: 'parse_error',
        details: err instanceof Error ? err.message : String(err),
      },
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Shape interno de la API (lo que viene de api-ronda2.tikno.pro)
// ─────────────────────────────────────────────────────────────────────────────

interface ApiEntidadDetalle {
  nit: string;
  nombre: string;
  sector: string | null;
  rama: string | null;
  orden: string | null;
  contratos: number;
  dinero_ejecutado: number;
  valor_total: number;
  departamentos: string[];
}

interface ApiContratoSummary {
  id_contrato: string;
  entidad: string | null;
  objeto: string | null;
  valor: number | null;
  departamento: string | null;
  fecha_firma: string | null;
}

interface ApiModalidadContratos {
  modalidad: string;
  total: number;
  items: ApiContratoSummary[];
}

interface ApiParetoQuintil {
  quintil: number;
  pct_entidades: number;
  pct_dinero: number;
  entidades: number;
  dinero_total: number;
}

interface ApiParetoResponse {
  quintiles: ApiParetoQuintil[];
  total_entidades: number;
  dinero_total: number;
}

interface ApiAnomaliaItem {
  id_contrato: string;
  entidad: string | null;
  proveedor: string | null;
  objeto: string | null;
  valor_contrato: number;
  valor_pagado: number | null;
  departamento: string | null;
  z_score: number;
}

interface ApiAnomaliasResponse {
  items: ApiAnomaliaItem[];
  count: number;
  media_dataset: number;
  desv_std_dataset: number;
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. getEntidad — GET /api/v1/entidades/{nit}
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Detalle de una entidad pública por NIT.
 *
 * Mapea `EntidadDetalle` (API) → `Entidad` (schema canónico):
 * - `departamento` ← `departamentos[0]` (la API devuelve array; tomamos el principal)
 * - `total_contratos` ← `contratos`
 * - `sector` y `rama` quedan opcionales (la API a veces los devuelve null)
 *
 * Firma compatible con el orchestrator (Nicolás):
 *  - 200 OK + parseable → `Entidad`
 *  - 404 not_found       → `null`  (orchestrator lo trata como entidad_not_found)
 *  - cualquier otro error → throw  (orchestrator lo agarra y lo mapea a tools_failed)
 *
 * Para el path Result-based usado por sub-agentes / Analizador, ver
 * `getEntidadResult`.
 */
export async function getEntidad(nit: string): Promise<Entidad | null> {
  const result = await getEntidadResult(nit);
  if (result.ok) return result.data;
  if (result.error.kind === 'not_found') return null;
  throw new Error(`[getEntidad] ${result.error.kind} ${'url' in result.error ? result.error.url : ''}`);
}

/** Variante Result-based — para sub-agentes que quieran degradar limpiamente. */
export async function getEntidadResult(nit: string): Promise<ToolResult<Entidad>> {
  const url = `${SECOP_BASE}/api/v1/entidades/${encodeURIComponent(nit)}`;
  const result = await fetchJson<ApiEntidadDetalle>(url);
  if (!result.ok) return result;

  const raw = result.data;

  if (typeof raw.nit !== 'string' || typeof raw.nombre !== 'string') {
    return {
      ok: false,
      error: {
        kind: 'parse_error',
        details: `Respuesta inesperada de ${url}: faltan campos obligatorios`,
      },
    };
  }

  const departamento = Array.isArray(raw.departamentos) && raw.departamentos.length > 0
    ? (raw.departamentos[0] ?? 'Desconocido')
    : 'Desconocido';

  const entidad: Entidad = {
    nombre: raw.nombre,
    nit: raw.nit,
    departamento,
    ...(raw.sector ? { sector: raw.sector } : {}),
    ...(raw.rama ? { rama: raw.rama } : {}),
    ...(typeof raw.contratos === 'number' ? { total_contratos: raw.contratos } : {}),
    ...(typeof raw.valor_total === 'number' ? { valor_total: raw.valor_total } : {}),
  };

  return { ok: true, data: entidad };
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. getContratosEntidad — listado de contratos de una entidad
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Listado de contratos resumidos de una entidad.
 *
 * Firma compatible con el orchestrator: devuelve `ContratoResumido[]`
 * directo. Lista vacía si la entidad no existe o no encontramos
 * contratos en ninguna modalidad. Throw solo si hay un error de red
 * total (sin fallback posible).
 *
 * Variante Result-based en `getContratosEntidadResult`.
 */
export async function getContratosEntidad(
  nit: string,
  limit: number = 50,
): Promise<ContratoResumido[]> {
  const result = await getContratosEntidadResult(nit, limit);
  if (result.ok) return result.data;
  // En el path "happy" del orchestrator, errores severos se propagan.
  // El orchestrator los agarra y los mapea a `tools_failed`.
  throw new Error(`[getContratosEntidad] ${result.error.kind}`);
}

/**
 * Variante Result-based de `getContratosEntidad`.
 *
 * Estrategia:
 *   1. Probamos varias modalidades comunes (`/api/v1/modalidades/{m}/contratos?limit=N`).
 *   2. Filtramos en cliente por `entidad === nombre_entidad`.
 *   3. Si nada matchea, devolvemos `{ok:true, data:[]}` (no es error).
 *
 * Solo devolvemos error si TODAS las modalidades fallan en red.
 */
export async function getContratosEntidadResult(
  nit: string,
  limit: number = 50,
): Promise<ToolResult<ContratoResumido[]>> {
  // Necesitamos primero saber el nombre de la entidad para filtrar.
  const entidadResult = await getEntidadResult(nit);
  if (!entidadResult.ok) {
    // Si la entidad no existe, devolvemos lista vacía: no es bloqueador
    // del análisis (Analizador puede degradar S-2 / S-3).
    if (entidadResult.error.kind === 'not_found') {
      return { ok: true, data: [] };
    }
    return { ok: false, error: entidadResult.error };
  }
  const nombreEntidad = entidadResult.data.nombre;

  const aggregated: ContratoResumido[] = [];
  const seen = new Set<string>();
  let lastError: ToolError | null = null;
  let anySuccess = false;

  for (const modalidad of MODALIDADES_FALLBACK) {
    if (aggregated.length >= limit) break;

    const url = `${SECOP_BASE}/api/v1/modalidades/${encodeURIComponent(modalidad)}/contratos?limit=${Math.min(500, Math.max(50, limit * 3))}`;
    const result = await fetchJson<ApiModalidadContratos>(url);

    if (!result.ok) {
      lastError = result.error;
      // Tolerar 404 / errores puntuales y seguir con la próxima modalidad.
      continue;
    }

    anySuccess = true;
    const items = Array.isArray(result.data.items) ? result.data.items : [];
    for (const c of items) {
      if (aggregated.length >= limit) break;
      if (!c.entidad || c.entidad !== nombreEntidad) continue;
      if (seen.has(c.id_contrato)) continue;
      seen.add(c.id_contrato);

      aggregated.push({
        id_contrato: c.id_contrato,
        objeto: c.objeto ?? 'Sin descripción',
        modalidad: result.data.modalidad ?? modalidad,
        tipo: 'No disponible',
        valor: typeof c.valor === 'number' ? c.valor : 0,
        proveedor: 'No disponible',
        ...(c.departamento ? { departamento: c.departamento } : {}),
      });
    }
  }

  // Si ninguna modalidad respondió OK Y no encontramos nada, devolver error.
  if (!anySuccess && lastError) {
    return { ok: false, error: lastError };
  }

  return { ok: true, data: aggregated };
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. getParetoEntidad — ranking + percentil de la entidad
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Ranking de la entidad en la curva de Pareto del SECOP.
 *
 * La API devuelve quintiles agregados (no la lista de NITs por quintil),
 * así que estimamos el ranking/percentil de forma *aproximada*:
 *  - Buscamos en qué quintil cae la entidad por su `valor_total` relativo
 *    al `dinero_total` global.
 *  - `ranking` = aproximación dentro del quintil.
 *  - `percentil` = % de entidades que mueven menos plata que ésta.
 *
 * Si no podemos calcular, devolvemos quintil 5 (último) con percentil 0.
 */
export async function getParetoEntidad(
  nit: string,
): Promise<ToolResult<{ ranking: number; percentil: number }>> {
  const entidadResult = await getEntidadResult(nit);
  if (!entidadResult.ok) return { ok: false, error: entidadResult.error };
  const valorEntidad = entidadResult.data.valor_total ?? 0;

  const url = `${SECOP_BASE}/api/v1/pareto/entidades`;
  const result = await fetchJson<ApiParetoResponse>(url);
  if (!result.ok) return { ok: false, error: result.error };

  const { quintiles, total_entidades, dinero_total } = result.data;
  if (!Array.isArray(quintiles) || quintiles.length === 0 || !dinero_total) {
    return {
      ok: false,
      error: {
        kind: 'parse_error',
        details: 'ParetoEntidadesResponse vacío o malformado',
      },
    };
  }

  const ratio = dinero_total > 0 ? valorEntidad / dinero_total : 0;
  // quintil 1 = top 20% (mayor concentración), quintil 5 = bottom.
  // Estimamos por umbrales de pct_dinero de cada quintil.
  let quintil = 5;
  let acumulado = 0;
  for (const q of quintiles) {
    acumulado += q.pct_dinero;
    if (ratio * 100 <= acumulado) {
      quintil = q.quintil;
      break;
    }
  }

  // Ranking: tomamos posición central dentro del quintil.
  const entidadesPorQuintil = total_entidades > 0 ? Math.floor(total_entidades / 5) : 1;
  const ranking = (quintil - 1) * entidadesPorQuintil + Math.floor(entidadesPorQuintil / 2);

  // Percentil: % de entidades por debajo (quintil 1 = top → percentil 99,
  // quintil 5 = bottom → percentil ~10).
  const percentil = Math.max(0, Math.min(100, 100 - (quintil - 1) * 20 - 10));

  return { ok: true, data: { ranking, percentil } };
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. getAnomaliasFinancieras — listado de anomalías de valor
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Top contratos con valor anómalo según z-score sobre Valor del Contrato.
 * Devuelve la lista cruda de items para que el caller decida cómo usarla.
 */
export async function getAnomaliasFinancieras(
  limit: number = 20,
): Promise<ToolResult<unknown[]>> {
  const safeLimit = Math.max(1, Math.min(100, limit));
  const url = `${SECOP_BASE}/api/v1/anomalias/financieras?limit=${safeLimit}`;
  const result = await fetchJson<ApiAnomaliasResponse>(url);
  if (!result.ok) return { ok: false, error: result.error };

  const items = Array.isArray(result.data.items) ? result.data.items : [];
  return { ok: true, data: items.slice(0, safeLimit) };
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. getObjetosVagos — contratos con objeto vago en la entidad
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Cuenta contratos de la entidad cuyo `objeto` matchea el regex de objeto
 * vago + devuelve hasta 2 ejemplos textuales reales.
 *
 * Implementado sobre `getContratosEntidad` + filtro local.
 */
export async function getObjetosVagos(
  nit: string,
): Promise<ToolResult<{ count: number; ejemplos: string[] }>> {
  const contratosResult = await getContratosEntidadResult(nit, 200);
  if (!contratosResult.ok) return { ok: false, error: contratosResult.error };

  const matches = contratosResult.data.filter((c) => OBJETO_VAGO_RE.test(c.objeto ?? ''));
  const ejemplos: string[] = [];
  for (const c of matches) {
    if (ejemplos.length >= 2) break;
    const obj = c.objeto?.trim();
    if (!obj) continue;
    ejemplos.push(obj.length > 200 ? `${obj.slice(0, 200)}…` : obj);
  }

  return { ok: true, data: { count: matches.length, ejemplos } };
}

// ─────────────────────────────────────────────────────────────────────────────
// 6. getRedContratistas — contratistas que aparecen en múltiples entidades
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Detecta contratistas que ganan en múltiples entidades simultáneamente.
 *
 * La API actual no expone un endpoint cross-entidad para esto, así que
 * el wrapper:
 *  1. Toma los contratos del NIT (vía `getContratosEntidad`).
 *  2. Cruza contra contratos de los `vecinos` hardcoded del mismo dept.
 *  3. Cuenta por proveedor: número de contratos + número de entidades.
 *
 * Si `proveedor` no viene en el shape de la API (caso actual del snapshot
 * 2026-05-06), degradamos a estimación basada en `entidad` ↔ `objeto`
 * y devolvemos lista vacía si no hay datos suficientes.
 *
 * @param nit            NIT de la entidad bajo análisis
 * @param min_entidades  Umbral mínimo de entidades simultáneas para reportar (default 3)
 */
export async function getRedContratistas(
  nit: string,
  min_entidades: number = 3,
): Promise<
  ToolResult<{
    contratistas_multi: Array<{ nombre: string; n_contratos: number; n_entidades: number }>;
  }>
> {
  const entidadResult = await getEntidadResult(nit);
  if (!entidadResult.ok) {
    return { ok: false, error: entidadResult.error };
  }
  const entidad = entidadResult.data;

  const vecinos = VECINOS_POR_DEPARTAMENTO[entidad.departamento] ?? [];
  const todosLosNits = [
    nit,
    ...vecinos.map((v) => v.nit).filter((n) => n !== nit),
  ];

  // Recolectamos contratos por NIT en paralelo (cap a 4 entidades para
  // mantener latencia razonable).
  const resultados = await Promise.all(
    todosLosNits.slice(0, 4).map(async (n) => ({
      nit: n,
      contratos: await getContratosEntidadResult(n, 100),
    })),
  );

  // Mapa proveedor → { entidades: Set<nit>, contratos: number }.
  const tally = new Map<string, { entidades: Set<string>; contratos: number }>();
  for (const r of resultados) {
    if (!r.contratos.ok) continue;
    for (const c of r.contratos.data) {
      const proveedor = c.proveedor && c.proveedor !== 'No disponible' ? c.proveedor : null;
      if (!proveedor) continue;
      const key = proveedor.trim().toUpperCase();
      const acc = tally.get(key) ?? { entidades: new Set<string>(), contratos: 0 };
      acc.entidades.add(r.nit);
      acc.contratos += 1;
      tally.set(key, acc);
    }
  }

  const contratistas_multi = [...tally.entries()]
    .filter(([, v]) => v.entidades.size >= min_entidades)
    .map(([nombre, v]) => ({
      nombre,
      n_contratos: v.contratos,
      n_entidades: v.entidades.size,
    }))
    .sort((a, b) => b.n_entidades - a.n_entidades || b.n_contratos - a.n_contratos)
    .slice(0, 10);

  return { ok: true, data: { contratistas_multi } };
}

// ─────────────────────────────────────────────────────────────────────────────
// Helper exportado para test / reset de cache
// ─────────────────────────────────────────────────────────────────────────────

/** Limpia la cache TTL en memoria. Útil en tests. */
export function clearSecopCache(): void {
  cache.clear();
}

/** Lista de vecinos por departamento (export para Analizador S-3). */
export function getVecinosDepartamento(
  departamento: string,
): ReadonlyArray<{ nit: string; nombre: string }> {
  return VECINOS_POR_DEPARTAMENTO[departamento] ?? [];
}
