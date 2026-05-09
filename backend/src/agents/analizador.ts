/**
 * CLARA Analizador — sub-agent that detects 3 signals in SECOP contracts.
 * Uses @anthropic-ai/claude-agent-sdk tools API (createSdkMcpServer + query).
 * The sub-agent calls SECOP tools via an MCP server registered with the SDK.
 *
 * Falls back to local computation if the LLM path fails — local computation
 * is deterministic and guaranteed to never hallucinate numbers.
 */
import { query, tool, createSdkMcpServer } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import type { Signal } from '../schemas/audit.js';
import {
  getEntidad,
  getContratosEntidad,
  getObjetosVagos,
  getRedContratistas,
} from '../tools/secop.js';

// --- MCP tool definitions for the SDK sub-agent ---
const secopTools = [
  tool(
    'getEntidad',
    'Obtiene datos de una entidad pública por NIT: { nit: string }',
    { nit: z.string() },
    async (args) => {
      const result = await getEntidad(args.nit);
      // The MCP handler returns CallToolResult content format
      return { content: [{ type: 'text' as const, text: JSON.stringify(result) }] };
    }
  ),
  tool(
    'getContratosEntidad',
    'Obtiene contratos de una entidad por NIT: { nit: string, limit?: number }',
    { nit: z.string(), limit: z.number().optional() },
    async (args) => {
      const result = await getContratosEntidad(args.nit, args.limit ?? 50);
      return { content: [{ type: 'text' as const, text: JSON.stringify(result) }] };
    }
  ),
  tool(
    'getObjetosVagos',
    'Detecta contratos PS con objeto vago: { nit: string }',
    { nit: z.string() },
    async (args) => {
      const result = await getObjetosVagos(args.nit);
      return { content: [{ type: 'text' as const, text: JSON.stringify(result) }] };
    }
  ),
  tool(
    'getRedContratistas',
    'Encuentra contratistas multi-entidad: { nit: string, min_entidades?: number }',
    { nit: z.string(), min_entidades: z.number().optional() },
    async (args) => {
      const result = await getRedContratistas(args.nit, args.min_entidades ?? 3);
      return { content: [{ type: 'text' as const, text: JSON.stringify(result) }] };
    }
  ),
];

const secopServer = createSdkMcpServer({
  name: 'secop-tools',
  version: '1.0.0',
  tools: secopTools,
});

const SYSTEM_PROMPT = `Eres CLARA-Analizador. Tu trabajo es detectar SOLO 3 señales en contratos públicos:
S-1: objeto vago. S-2: contratistas en múltiples entidades. S-3: sobrecostos.
Para cada señal usá las tools que necesités. Devolvé un Signal[] estricto, validado por SignalSchema.
NUNCA inventés números: TODOS los datos vienen de las tools.
Si una tool devuelve error, omití esa señal y continuá con las otras.
Para S-3 necesitás el departamento de la entidad — usalo para buscar vecinos.
Devolvé SIEMPRE un array JSON de Signal[] (puede estar vacío si ninguna señal supera el umbral).
Cada Signal: { id: "S-1"|"S-2"|"S-3", nombre: string, evidencia: string, severity: "alta"|"media"|"baja" }.
NO inventés evidencia — usá los datos reales de las tools.`;

// --- Signal computation (local, deterministic) ---

export async function computeS1(nit: string): Promise<{ signal: Signal | null }> {
  const result = await getObjetosVagos(nit);
  if ('error' in result) return { signal: null };

  const { count, total_ps, porcentaje, ejemplos } = result.data;

  if (porcentaje < 10) return { signal: null };

  let severity: Signal['severity'] = 'baja';
  if (porcentaje > 30) severity = 'alta';
  else if (porcentaje >= 10) severity = 'media';

  const evidencia =
    `Contratos con objeto vago: ${count}/${total_ps} (${porcentaje}%). ` +
    `Ejemplos: ${ejemplos.slice(0, 2).join(' | ')}`;

  return {
    signal: { id: 'S-1', nombre: 'Objeto vago del contrato', evidencia, severity },
  };
}

export async function computeS2(nit: string): Promise<{ signal: Signal | null }> {
  const result = await getRedContratistas(nit, 3);
  if ('error' in result) return { signal: null };

  const { contratistas_multi } = result.data;
  if (contratistas_multi.length === 0) return { signal: null };

  let severity: Signal['severity'] = 'baja';
  if (contratistas_multi.length >= 5) severity = 'alta';
  else if (contratistas_multi.length >= 1) severity = 'media';

  const top3 = contratistas_multi.slice(0, 3);
  const evidencia = top3
    .map((c: { nombre: string; n_contratos: number; n_entidades: number }) =>
      `${c.nombre}: ${c.n_contratos} contratos, ${c.n_entidades} entidades`,
    )
    .join(' | ');

  return {
    signal: { id: 'S-2', nombre: 'Contratistas en múltiples entidades', evidencia, severity },
  };
}

const SANTANDER_NEIGHBORS: Record<string, string[]> = {
  SANTANDER: ['890501578', '892180014', '890980092'],
};

export async function computeS3(nit: string): Promise<{ signal: Signal | null }> {
  const entidadResult = await getEntidad(nit);
  if ('error' in entidadResult) return { signal: null };

  const entidad = entidadResult.data;
  const dept = entidad.departamento?.toUpperCase().trim();
  const neighborNITs = SANTANDER_NEIGHBORS[dept ?? ''] ?? [];
  const others = neighborNITs.filter(n => n !== nit).slice(0, 3);
  if (others.length === 0) return { signal: null };

  const contratosResult = await getContratosEntidad(nit, 200);
  if ('error' in contratosResult) return { signal: null };

  const myAvg =
    contratosResult.data.length > 0
      ? contratosResult.data.reduce((sum, c) => sum + c.valor, 0) / contratosResult.data.length
      : 0;

  const neighborAvgs: { nit: string; nombre: string; avg: number }[] = [];
  for (const neighborNit of others) {
    const neighborEntResult = await getEntidad(neighborNit);
    if ('error' in neighborEntResult) continue;
    const neighborContratos = await getContratosEntidad(neighborNit, 200);
    if ('error' in neighborContratos) continue;
    const avg =
      neighborContratos.data.length > 0
        ? neighborContratos.data.reduce((sum, c) => sum + c.valor, 0) / neighborContratos.data.length
        : 0;
    neighborAvgs.push({ nit: neighborNit, nombre: neighborEntResult.data.nombre, avg });
  }

  if (neighborAvgs.length === 0 || myAvg === 0) return { signal: null };

  const neighborAvg = neighborAvgs.reduce((sum, n) => sum + n.avg, 0) / neighborAvgs.length;
  const diffPct = Math.round(((myAvg - neighborAvg) / neighborAvg) * 100);

  if (diffPct < 15) return { signal: null };

  let severity: Signal['severity'] = 'baja';
  if (diffPct > 30) severity = 'alta';
  else if (diffPct >= 15) severity = 'media';

  const tabla = [
    `${entidad.nombre}: $${Math.round(myAvg).toLocaleString()}`,
    ...neighborAvgs.map(n => `${n.nombre}: $${Math.round(n.avg).toLocaleString()}`),
  ].join(' | ');

  return {
    signal: {
      id: 'S-3',
      nombre: 'Sobrecostos vs municipios vecinos',
      evidencia: `${tabla} (diferencia: ${diffPct > 0 ? '+' : ''}${diffPct}%)`,
      severity,
    },
  };
}

// --- Main entry point ---

export async function analizar(nit: string): Promise<Signal[]> {
  // Try LLM sub-agent path
  try {
    const q = query({
      prompt: `Analizá el NIT ${nit} y devolvé un array JSON de Signal[].
Cada elemento: { id: "S-1"|"S-2"|"S-3", nombre: string, evidencia: string, severity: "alta"|"media"|"baja" }.
Si ninguna señal supera el umbral, devolvé [].`,
      options: {
        model: process.env.ANTHROPIC_MODEL ?? 'MiniMax-M2.7',
        systemPrompt: SYSTEM_PROMPT,
        mcpServers: { 'secop-tools': secopServer },
      },
    });

    const texts: string[] = [];
    for await (const event of q) {
      if (event.type === 'result') {
        const msg = event as { subtype?: string; result?: string };
        if (msg.subtype === 'success' && msg.result) {
          texts.push(msg.result);
        }
      }
    }

    const raw = texts.join('');
    if (raw) {
      try {
        const match = raw.match(/\[[\s\S]*?\]/);
        const parsed = JSON.parse(match ? match[0] : raw);
        if (Array.isArray(parsed)) return parsed as Signal[];
      } catch {
        // fall through to local
      }
    }
  } catch {
    // LLM path unavailable — use local computation
  }

  // Local computation fallback (deterministic, no hallucinations)
  const [s1, s2, s3] = await Promise.all([computeS1(nit), computeS2(nit), computeS3(nit)]);
  const signals: Signal[] = [s1.signal, s2.signal, s3.signal].filter((s): s is Signal => s !== null);
  return signals;
}
