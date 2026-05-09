/**
 * CLARA — cliente HTTP tipado del endpoint POST /audit.
 *
 * Responsabilidades:
 *   1. POST con AbortController (timeout 120s — MiniMax M2.7 puede tardar 30-90s).
 *   2. Validación Zod del body de respuesta antes de retornar.
 *   3. Errores tipados (clases que `<ClaraView>` discrimina con instanceof).
 *   4. Lectura de NEXT_PUBLIC_API_URL con fallback dev.
 *
 * No usa cache ni retry — la UI controla esos comportamientos (botón "Reintentar").
 */

import {
  AuditResponseSchema,
  ApiErrorSchema,
  type AuditResponse,
  type ApiErrorBody,
} from './schemas';

const DEFAULT_TIMEOUT_MS = 120_000;

/** Endpoint del backend. NO hardcoded — viene del .env.local. */
function getApiBaseUrl(): string {
  const fromEnv = process.env.NEXT_PUBLIC_API_URL;
  if (fromEnv && fromEnv.length > 0) return fromEnv.replace(/\/+$/, '');
  return 'http://localhost:8787';
}

// ─────────────────────────────────────────────────────────────────────────────
// Errores tipados (la UI los discrimina con instanceof)
// ─────────────────────────────────────────────────────────────────────────────

export class NetworkError extends Error {
  constructor(message: string, public readonly cause?: unknown) {
    super(message);
    this.name = 'NetworkError';
  }
}

export class TimeoutError extends Error {
  constructor() {
    super('El análisis tardó más de lo esperado. Probá refrescar o intentá con otro NIT.');
    this.name = 'TimeoutError';
  }
}

export class ValidationError extends Error {
  constructor(message: string, public readonly issues: unknown) {
    super(message);
    this.name = 'ValidationError';
  }
}

export class EntidadNotFoundError extends Error {
  constructor(public readonly nit: string, message?: string) {
    super(message ?? `No encontramos esa entidad en el SECOP (NIT ${nit}).`);
    this.name = 'EntidadNotFoundError';
  }
}

export class LLMUnavailableError extends Error {
  constructor(message?: string) {
    super(message ?? 'El servicio de análisis está saturado. Probá de nuevo en unos segundos.');
    this.name = 'LLMUnavailableError';
  }
}

export class ToolsFailedError extends Error {
  constructor(message?: string) {
    super(message ?? 'Una de las fuentes públicas no respondió.');
    this.name = 'ToolsFailedError';
  }
}

export class ServerError extends Error {
  constructor(public readonly status: number, message?: string) {
    super(message ?? `El servidor respondió con error ${status}.`);
    this.name = 'ServerError';
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Mapper: status + body → error tipado
// ─────────────────────────────────────────────────────────────────────────────

function mapApiError(status: number, body: ApiErrorBody, nit: string): Error {
  switch (body.error) {
    case 'entidad_not_found':
      return new EntidadNotFoundError(body.nit ?? nit, body.message);
    case 'llm_rate_limit':
      return new LLMUnavailableError(body.message);
    case 'tools_failed':
      return new ToolsFailedError(body.message);
    case 'invalid_input':
      return new ValidationError(
        'El NIT no tiene un formato válido. Probá con uno de los ejemplos.',
        body.details ?? body.issues,
      );
    default:
      return new ServerError(status, body.message);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// auditEntidad — el call principal
// ─────────────────────────────────────────────────────────────────────────────

export interface AuditEntidadOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

export async function auditEntidad(
  nit: string,
  opts: AuditEntidadOptions = {},
): Promise<AuditResponse> {
  const { signal: externalSignal, timeoutMs = DEFAULT_TIMEOUT_MS } = opts;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  // Si el caller también cancela, cancelamos el interno.
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const url = `${getApiBaseUrl()}/audit`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nit_entidad: nit }),
      signal: controller.signal,
    });

    let bodyJson: unknown;
    try {
      bodyJson = await response.json();
    } catch {
      throw new ServerError(response.status, 'La respuesta no fue JSON válido.');
    }

    if (!response.ok) {
      const errorParse = ApiErrorSchema.safeParse(bodyJson);
      if (errorParse.success) {
        throw mapApiError(response.status, errorParse.data, nit);
      }
      throw new ServerError(response.status);
    }

    const parsed = AuditResponseSchema.safeParse(bodyJson);
    if (!parsed.success) {
      throw new ValidationError(
        'La respuesta del análisis tiene un formato inesperado.',
        parsed.error.issues,
      );
    }

    return parsed.data;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      // ¿Externa o nuestra (timeout)?
      if (externalSignal?.aborted) throw err;
      throw new TimeoutError();
    }
    if (
      err instanceof NetworkError ||
      err instanceof TimeoutError ||
      err instanceof ValidationError ||
      err instanceof EntidadNotFoundError ||
      err instanceof LLMUnavailableError ||
      err instanceof ToolsFailedError ||
      err instanceof ServerError
    ) {
      throw err;
    }
    if (err instanceof TypeError) {
      throw new NetworkError('No pudimos conectarnos al servidor de CLARA.', err);
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
    if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
  }
}
