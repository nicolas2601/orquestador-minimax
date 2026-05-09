import 'dotenv/config';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { serve } from '@hono/node-server';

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

app.get('/health', (c) =>
  c.json({
    status: 'ok',
    service: 'clara-backend',
    version: '0.1.0',
    minimax_configured: Boolean(process.env.ANTHROPIC_AUTH_TOKEN),
    secop_api: process.env.SECOP_API_BASE ?? 'not_set',
  }),
);

// TODO Bloque 4 (Nicolás): POST /audit
app.post('/audit', (c) =>
  c.json(
    {
      error: 'not_implemented',
      message: 'Endpoint en construcción — Nicolás bloque 4',
    },
    501,
  ),
);

const port = Number(process.env.PORT ?? 8787);
console.log(`[clara-backend] listening on http://localhost:${port}`);
serve({ fetch: app.fetch, port });
