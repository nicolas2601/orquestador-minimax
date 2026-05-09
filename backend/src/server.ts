import 'dotenv/config';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { serve } from '@hono/node-server';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';

import {
  AuditRequestSchema,
  AuditResponseSchema,
  type Signal,
  type ContratoResumido,
} from './schemas/audit.js';
import { analizar } from './agents/analizador.js';
import { traducir } from './agents/traductor.js';
import { recomendar } from './agents/recomendador.js';
import { getEntidad, getContratosEntidad } from './tools/secop.js';

// ─── App ─────────────────────────────────────────────────────────────────────

const app = new Hono();

app.use('*', logger());
app.use(
  '*',
  cors({
    origin: ['http://localhost:3000'],
    allowMethods: ['GET', 'POST', 'OPTIONS'],
    allowHeaders: ['Content-Type'],
  }),
);

// ─── Health ───────────────────────────────────────────────────────────────────

app.get('/health', (c) =>
  c.json({
    status: 'ok',
    service: 'clara-backend',
    version: '0.1.0',
    minimax_configured: Boolean(process.env.ANTHROPIC_AUTH_TOKEN),
    secop_api: process.env.SECOP_API_BASE ?? 'not_set',
  }),
);

// ─── POST /audit ──────────────────────────────────────────────────────────────

app.post(
  '/audit',
  zValidator('json', AuditRequestSchema),
  async (c) => {
    const body = c.req.valid('json');

    // ── Step 1: resolve NIT ──────────────────────────────────────────────
    let nit: string;

    if ('nit_entidad' in body) {
      nit = body.nit_entidad;
    } else if ('contract_id' in body) {
      // contract_id → need to fetch the contract's entity NIT
      // TODO: implement contract_id lookup via SECOP API
      return c.json(
        {
          error: 'not_implemented',
          message: 'contract_id lookup not yet implemented — use nit_entidad',
        },
        501,
      );
    } else {
      return c.json(
        { error: 'invalid_request', message: 'must provide nit_entidad or contract_id' },
        400,
      );
    }

    // ── Step 2: fetch entity ─────────────────────────────────────────────
    const entidadResult = await getEntidad(nit);
    if ('error' in entidadResult) {
      return c.json(
        { error: 'entity_not_found', message: `Entidad NIT ${nit} not found` },
        404,
      );
    }
    const entidad = entidadResult.data;

    // ── Step 3: fetch contratos for evidence ─────────────────────────────
    let contratos: ContratoResumido[] = [];
    const contratosResult = await getContratosEntidad(nit, 50);
    if (!('error' in contratosResult)) {
      contratos = contratosResult.data;
    }

    // ── Step 4: analizar → signals ──────────────────────────────────────
    let signals: Signal[];
    try {
      signals = await analizar(nit);
    } catch {
      return c.json(
        { error: 'analysis_failed', message: 'Analizador failed — check logs' },
        500,
      );
    }

    // ── Step 5: traducir ─────────────────────────────────────────────────
    let que_pasa: string;
    let que_significa: string;

    if (signals.length === 0) {
      que_pasa = `No detectamos alertas críticas en los contratos de ${entidad.nombre}.`;
      que_significa =
        'Revisamos los contratos disponibles y no encontramos patrones sospechosos por ahora. Igual podés hacer seguimiento con las herramientas disponibles abajo.';
    } else {
      const traduccion = await traducir({ entidad, signals });
      que_pasa = traduccion.que_pasa;
      que_significa = traduccion.que_significa;
    }

    // ── Step 6: recomendar ──────────────────────────────────────────────
    const recomendacion = await recomendar({
      entidad,
      signals,
      contratos_evidencia: contratos.slice(0, 10),
    });

    // ── Step 7: respond ──────────────────────────────────────────────────
    const response = {
      signals,
      que_pasa,
      que_significa,
      que_podes_hacer: recomendacion.que_podes_hacer,
      evidencia: contratos.slice(0, 10),
      derecho_peticion_md: recomendacion.derecho_peticion_md,
    };

    const parsed = AuditResponseSchema.safeParse(response);
    if (!parsed.success) {
      return c.json(
        { error: 'internal_error', message: `Response schema validation failed: ${parsed.error.message}` },
        500,
      );
    }

    return c.json(parsed.data);
  },
);

// ─── Start ────────────────────────────────────────────────────────────────────

const port = Number(process.env.PORT ?? 8787);
console.log(`[clara-backend] listening on http://localhost:${port}`);
serve({ fetch: app.fetch, port });