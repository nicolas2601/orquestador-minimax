import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { serve } from '@hono/node-server';
import { auditRoute } from './audit.js';

const app = new Hono();

app.use(
  '*',
  cors({
    origin: ['http://localhost:3000', 'http://localhost:3001'],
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
  }),
);

app.route('/', auditRoute);

const port = Number(process.env.PORT ?? 8787);

export function startServer(): void {
  serve({ fetch: app.fetch, port });
  console.log(`[clara-backend] listening on http://localhost:${port}`);
}

export { app };
