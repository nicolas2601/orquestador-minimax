import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { AuditRequestSchema } from '../schemas/audit.js';
import { orchestrate, OrchestrateException } from '../orchestrator.js';

export const auditRoute = new Hono();

auditRoute.post('/audit', zValidator('json', AuditRequestSchema), async (c) => {
  const req = c.req.valid('json');
  const requestId =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `req_${Date.now()}`;

  try {
    const response = await orchestrate(req);
    return c.json(response, 200);
  } catch (err) {
    console.error(`[api/audit] ${requestId} error`, err);

    if (err instanceof OrchestrateException) {
      switch (err.error.kind) {
        case 'entidad_not_found':
          return c.json(
            {
              error: 'entidad_not_found',
              request_id: requestId,
              nit: err.error.nit,
              message: 'No encontramos esa entidad en el SECOP. Verificá el NIT (10-12 dígitos sin dígito de verificación).',
            },
            404,
          );
        case 'llm_rate_limit':
          return c.json(
            {
              error: 'llm_rate_limit',
              request_id: requestId,
              retries: err.error.retries,
              message: 'MiniMax está saturado. Intentá de nuevo en unos segundos.',
            },
            503,
          );
        case 'tools_failed':
          return c.json(
            {
              error: 'tools_failed',
              request_id: requestId,
              details: err.error.details,
            },
            502,
          );
        case 'invalid_response':
          return c.json(
            {
              error: 'invalid_response',
              request_id: requestId,
              issues: err.error.zodIssues,
            },
            500,
          );
      }
    }

    return c.json({ error: 'internal', request_id: requestId }, 500);
  }
});
