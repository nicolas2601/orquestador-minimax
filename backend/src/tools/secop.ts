/**
 * CLARA — wrappers HTTP de la API SECOP II (datos.gov.co SODA API).
 *
 * Dataset: https://www.datos.gov.co/resource/jbjy-vk9h.json
 * (SECOP II - Contratos Electrónicos, oficial Colombia Compra Eficiente)
 *
 * Sin auth, schema snake_case, NIT sin comas. Soporta filtros nativos y
 * aggregations vía SoQL ($select/$where/$limit/$group).
 *
 * Mantiene las firmas originales para no romper el orchestrator ni el
 * Analizador. Cache TTL 60s en memoria. Timeout AbortController 12s.
 */

import type { Entidad, ContratoResumido } from '../schemas/audit.js';

// ─────────────────────────────────────────────────────────────────────────────
// Configuración
// ─────────────────────────────────────────────────────────────────────────────

const SECOP_BASE =
  process.env.SECOP_API_BASE ?? 'https://www.datos.gov.co/resource/jbjy-vk9h.json';
const TIMEOUT_MS = 12_000;
const CACHE_TTL_MS = 60_000;

const OBJETO_VAGO_RE =
  /apoyo|gesti[oó]n|servicios profesionales|prestar servicios|fortalecimiento institucional|acompa[ñn]amiento/i;

// ─────────────────────────────────────────────────────────────────────────────
// Tipos públicos
// ─────────────────────────────────────────────────────────────────────────────

export type ToolError =
  | { kind: 'http_error'; status: number; url: string }
  | { kind: 'timeout'; url: string }
  | { kind: 'parse_error'; details: string }
  | { kind: 'not_found'; url: string };

export type ToolResult<T> = { ok: true; data: T } | { ok: false; error: ToolError };

// ─────────────────────────────────────────────────────────────────────────────
// Cache TTL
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
// Helper fetch
// ─────────────────────────────────────────────────────────────────────────────

async function fetchJson<T>(url: string): Promise<ToolResult<T>> {
  const cached = getCached<T>(url);
  if (cached !== undefined) return { ok: true, data: cached };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });

    if (!response.ok) {
      if (response.status === 404) return { ok: false, error: { kind: 'not_found', url } };
      return { ok: false, error: { kind: 'http_error', status: response.status, url } };
    }

    const data = (await response.json()) as T;
    setCached(url, data);
    return { ok: true, data };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return { ok: false, error: { kind: 'timeout', url } };
    }
    return {
      ok: false,
      error: { kind: 'parse_error', details: err instanceof Error ? err.message : String(err) },
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Shape de datos.gov.co (rows del dataset jbjy-vk9h)
// ─────────────────────────────────────────────────────────────────────────────

interface SecopRow {
  nombre_entidad?: string;
  nit_entidad?: string;
  departamento?: string;
  ciudad?: string;
  orden?: string;
  sector?: string;
  rama?: string;
  proceso_de_compra?: string;
  id_contrato?: string;
  referencia_del_contrato?: string;
  estado_contrato?: string;
  descripcion_del_proceso?: string;
  tipo_de_contrato?: string;
  modalidad_de_contratacion?: string;
  fecha_de_firma?: string;
  fecha_de_inicio_del_contrato?: string;
  fecha_de_fin_del_contrato?: string;
  proveedor_adjudicado?: string;
  documento_proveedor?: string;
  valor_del_contrato?: string | number;
  valor_pagado?: string | number;
  valor_de_pago_adelantado?: string | number;
}

function num(v: unknown): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') {
    const n = Number(v.replace(/[^\d.-]/g, ''));
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

// Normaliza un NIT: quita comas, espacios, dv (-N).
function normalizeNit(nit: string): string {
  return nit.replace(/[^\d]/g, '');
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. getEntidad — primer row + agregación de totales
// ─────────────────────────────────────────────────────────────────────────────

export async function getEntidad(nit: string): Promise<Entidad | null> {
  const result = await getEntidadResult(nit);
  if (result.ok) return result.data;
  if (result.error.kind === 'not_found') return null;
  throw new Error(`[getEntidad] ${result.error.kind}`);
}

export async function getEntidadResult(nit: string): Promise<ToolResult<Entidad>> {
  const cleanNit = normalizeNit(nit);

  // Query 1: metadata de la entidad (1 row)
  const metaUrl = `${SECOP_BASE}?nit_entidad=${encodeURIComponent(cleanNit)}&$select=nombre_entidad,nit_entidad,departamento,sector,rama,orden&$limit=1`;
  // Query 2: agregados (count + sum valor)
  const aggUrl = `${SECOP_BASE}?$select=count(*)+as+contratos,sum(valor_del_contrato)+as+valor_total&$where=nit_entidad='${cleanNit}'`;

  const [metaR, aggR] = await Promise.all([
    fetchJson<SecopRow[]>(metaUrl),
    fetchJson<Array<{ contratos?: string; valor_total?: string }>>(aggUrl),
  ]);

  if (!metaR.ok) return metaR;
  const rows = metaR.data;
  if (!Array.isArray(rows) || rows.length === 0) {
    return { ok: false, error: { kind: 'not_found', url: metaUrl } };
  }
  const r = rows[0]!;
  if (!r.nombre_entidad || !r.nit_entidad) {
    return { ok: false, error: { kind: 'not_found', url: metaUrl } };
  }

  let total_contratos: number | undefined;
  let valor_total: number | undefined;
  if (aggR.ok && Array.isArray(aggR.data) && aggR.data.length > 0) {
    const a = aggR.data[0]!;
    total_contratos = num(a.contratos);
    valor_total = num(a.valor_total);
  }

  const entidad: Entidad = {
    nombre: r.nombre_entidad,
    nit: r.nit_entidad,
    departamento: r.departamento ?? 'Desconocido',
    ...(r.sector ? { sector: r.sector } : {}),
    ...(r.rama ? { rama: r.rama } : {}),
    ...(typeof total_contratos === 'number' && total_contratos > 0 ? { total_contratos } : {}),
    ...(typeof valor_total === 'number' && valor_total > 0 ? { valor_total } : {}),
  };

  return { ok: true, data: entidad };
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. getContratosEntidad — listado de contratos
// ─────────────────────────────────────────────────────────────────────────────

export async function getContratosEntidad(
  nit: string,
  limit: number = 50,
): Promise<ContratoResumido[]> {
  const result = await getContratosEntidadResult(nit, limit);
  if (result.ok) return result.data;
  throw new Error(`[getContratosEntidad] ${result.error.kind}`);
}

export async function getContratosEntidadResult(
  nit: string,
  limit: number = 50,
): Promise<ToolResult<ContratoResumido[]>> {
  const cleanNit = normalizeNit(nit);
  const safeLimit = Math.max(1, Math.min(500, limit));
  const url = `${SECOP_BASE}?nit_entidad=${encodeURIComponent(cleanNit)}&$select=id_contrato,descripcion_del_proceso,modalidad_de_contratacion,tipo_de_contrato,valor_del_contrato,proveedor_adjudicado,departamento&$order=valor_del_contrato+DESC&$limit=${safeLimit}`;

  const r = await fetchJson<SecopRow[]>(url);
  if (!r.ok) return { ok: false, error: r.error };

  const rows = Array.isArray(r.data) ? r.data : [];
  const contratos: ContratoResumido[] = rows.map((row) => ({
    id_contrato: row.id_contrato ?? '(sin id)',
    objeto: row.descripcion_del_proceso ?? 'Sin descripción',
    modalidad: row.modalidad_de_contratacion ?? 'No especificada',
    tipo: row.tipo_de_contrato ?? 'No disponible',
    valor: num(row.valor_del_contrato),
    proveedor: row.proveedor_adjudicado ?? 'No disponible',
    ...(row.departamento ? { departamento: row.departamento } : {}),
  }));

  return { ok: true, data: contratos };
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. getParetoEntidad — ranking aproximado por valor_total
// ─────────────────────────────────────────────────────────────────────────────

export async function getParetoEntidad(
  nit: string,
): Promise<ToolResult<{ ranking: number; percentil: number }>> {
  const cleanNit = normalizeNit(nit);
  const ent = await getEntidadResult(nit);
  if (!ent.ok) return { ok: false, error: ent.error };
  const valorEntidad = ent.data.valor_total ?? 0;

  // Cuántas entidades distintas mueven MÁS plata que esta
  const url = `${SECOP_BASE}?$select=nit_entidad,sum(valor_del_contrato)+as+v&$group=nit_entidad&$having=sum(valor_del_contrato)>${valorEntidad}&$select=count(*)+as+arriba`;
  // Fallback: total de entidades distintas
  const totalUrl = `${SECOP_BASE}?$select=count(distinct+nit_entidad)+as+total`;

  const [arribaR, totalR] = await Promise.all([
    fetchJson<Array<{ arriba?: string }>>(
      `${SECOP_BASE}?$select=count(distinct+nit_entidad)+as+arriba&$where=valor_del_contrato>${Math.floor(valorEntidad)}`,
    ),
    fetchJson<Array<{ total?: string }>>(totalUrl),
  ]);

  if (!totalR.ok) return { ok: false, error: totalR.error };

  const arriba = arribaR.ok && arribaR.data[0] ? num(arribaR.data[0].arriba) : 0;
  const total = totalR.data[0] ? num(totalR.data[0].total) : 1;
  const ranking = arriba + 1;
  const percentil = total > 0 ? Math.max(0, Math.min(100, 100 - (ranking / total) * 100)) : 0;

  return { ok: true, data: { ranking, percentil: Math.round(percentil) } };
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. getAnomaliasFinancieras — top valores extremos del dataset
// ─────────────────────────────────────────────────────────────────────────────

export async function getAnomaliasFinancieras(
  limit: number = 20,
): Promise<ToolResult<unknown[]>> {
  const safeLimit = Math.max(1, Math.min(100, limit));
  const url = `${SECOP_BASE}?$select=id_contrato,nombre_entidad,nit_entidad,proveedor_adjudicado,descripcion_del_proceso,valor_del_contrato,valor_pagado,departamento&$order=valor_del_contrato+DESC&$limit=${safeLimit}`;
  const r = await fetchJson<unknown[]>(url);
  if (!r.ok) return { ok: false, error: r.error };
  const items = Array.isArray(r.data) ? r.data : [];
  return { ok: true, data: items };
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. getObjetosVagos — count + 2 ejemplos textuales
// ─────────────────────────────────────────────────────────────────────────────

export async function getObjetosVagos(
  nit: string,
): Promise<ToolResult<{ count: number; ejemplos: string[] }>> {
  const contratosR = await getContratosEntidadResult(nit, 200);
  if (!contratosR.ok) return { ok: false, error: contratosR.error };

  const matches = contratosR.data.filter((c) => OBJETO_VAGO_RE.test(c.objeto ?? ''));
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
// 6.5 getVecinosDepartamento — vecinos hardcoded por dept (sync)
// ─────────────────────────────────────────────────────────────────────────────

interface Vecino {
  nit: string;
  nombre: string;
}

const VECINOS_POR_DEPARTAMENTO: Record<string, ReadonlyArray<Vecino>> = {
  Santander: [
    { nit: '890201222', nombre: 'Municipio de Bucaramanga' },
    { nit: '890205565', nombre: 'IFinanciera Santander' },
    { nit: '890200506', nombre: 'Gobernación de Santander' },
    { nit: '890205176', nombre: 'Municipio de Floridablanca' },
    { nit: '890205361', nombre: 'Municipio de Girón' },
  ],
  'Norte de Santander': [
    { nit: '890501434', nombre: 'Municipio de San José de Cúcuta' },
    { nit: '800103923', nombre: 'Gobernación de Norte de Santander' },
    { nit: '890501438', nombre: 'Municipio de Pamplona' },
    { nit: '890501435', nombre: 'Municipio de Ocaña' },
  ],
  Cundinamarca: [
    { nit: '899999061', nombre: 'Gobernación de Cundinamarca' },
    { nit: '890680032', nombre: 'Municipio de Soacha' },
    { nit: '899999469', nombre: 'Municipio de Zipaquirá' },
  ],
  Antioquia: [
    { nit: '890905211', nombre: 'Municipio de Medellín' },
    { nit: '890980040', nombre: 'Municipio de Bello' },
    { nit: '890980346', nombre: 'Municipio de Itagüí' },
  ],
};

/** Síncrono: devuelve vecinos hardcoded del departamento. */
export function getVecinosDepartamento(departamento: string): readonly Vecino[] {
  return VECINOS_POR_DEPARTAMENTO[departamento] ?? [];
}

/** Async live: top entidades del mismo dept según API real. */
export async function getVecinosDepartamentoLive(
  departamento: string,
  limit: number = 5,
): Promise<ToolResult<Array<{ nit: string; nombre: string; valor_promedio: number }>>> {
  const safeDept = departamento.replace(/'/g, "''");
  const url = `${SECOP_BASE}?$select=nit_entidad,nombre_entidad,avg(valor_del_contrato)+as+v&$where=departamento='${encodeURIComponent(safeDept).replace(/'/g, "%27")}'+AND+nit_entidad+IS+NOT+NULL&$group=nit_entidad,nombre_entidad&$order=v+DESC&$limit=${limit}`;
  const r = await fetchJson<Array<{ nit_entidad?: string; nombre_entidad?: string; v?: string }>>(url);
  if (!r.ok) return { ok: false, error: r.error };
  const rows = Array.isArray(r.data) ? r.data : [];
  const vecinos = rows
    .filter((row) => row.nit_entidad && row.nombre_entidad)
    .map((row) => ({
      nit: row.nit_entidad as string,
      nombre: row.nombre_entidad as string,
      valor_promedio: num(row.v),
    }));
  return { ok: true, data: vecinos };
}

// ─────────────────────────────────────────────────────────────────────────────
// 7. getRedContratistas — proveedores en múltiples entidades (cross-NIT real)
// ─────────────────────────────────────────────────────────────────────────────

export async function getRedContratistas(
  nit: string,
  min_entidades: number = 3,
): Promise<
  ToolResult<{
    contratistas_multi: Array<{ nombre: string; n_contratos: number; n_entidades: number }>;
  }>
> {
  const cleanNit = normalizeNit(nit);

  // Paso 1: top 20 proveedores de la entidad por num contratos
  const provsUrl = `${SECOP_BASE}?$select=proveedor_adjudicado,count(*)+as+n&$where=nit_entidad='${cleanNit}'+AND+proveedor_adjudicado+IS+NOT+NULL&$group=proveedor_adjudicado&$order=n+DESC&$limit=20`;
  const provsR = await fetchJson<Array<{ proveedor_adjudicado?: string; n?: string }>>(provsUrl);
  if (!provsR.ok) return { ok: false, error: provsR.error };

  const topProvs = (Array.isArray(provsR.data) ? provsR.data : [])
    .map((p) => ({ nombre: p.proveedor_adjudicado ?? '', n_contratos: num(p.n) }))
    .filter((p) => p.nombre && p.nombre !== 'No Definido');

  if (topProvs.length === 0) {
    return { ok: true, data: { contratistas_multi: [] } };
  }

  // Paso 2: para cada uno, contar en cuántas entidades distintas tiene contratos
  const enriched = await Promise.all(
    topProvs.slice(0, 10).map(async (p) => {
      const safeName = p.nombre.replace(/'/g, "''");
      const url = `${SECOP_BASE}?$select=count(distinct+nit_entidad)+as+ne&$where=proveedor_adjudicado='${encodeURIComponent(safeName).replace(/'/g, "%27")}'`;
      const r = await fetchJson<Array<{ ne?: string }>>(url);
      const n_entidades = r.ok && r.data[0] ? num(r.data[0].ne) : 1;
      return { ...p, n_entidades };
    }),
  );

  const multi = enriched
    .filter((p) => p.n_entidades >= min_entidades)
    .sort((a, b) => b.n_entidades - a.n_entidades || b.n_contratos - a.n_contratos)
    .slice(0, 10);

  return { ok: true, data: { contratistas_multi: multi } };
}
