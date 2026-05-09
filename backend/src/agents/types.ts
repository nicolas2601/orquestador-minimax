/**
 * CLARA — Tipos auxiliares compartidos entre agents y tests.
 *
 * El schema canónico vive en `../schemas/audit.ts` (Zod). Estos tipos son
 * helpers para tests/agents que necesitan flexibilidad adicional.
 *
 * Re-exportamos los tipos canónicos del schema para mantener una sola
 * fuente de verdad.
 */

import type {
  Entidad as CanonicalEntidad,
  Signal as CanonicalSignal,
  ContratoResumido as CanonicalContratoResumido,
  AccionCiudadana as CanonicalAccionCiudadana,
} from '../schemas/audit.js';

// ─────────────────────────────────────────────────────────────────────────────
// Re-exports canónicos
// ─────────────────────────────────────────────────────────────────────────────

export type Entidad = CanonicalEntidad;
export type Signal = CanonicalSignal;
export type ContratoResumido = CanonicalContratoResumido;
export type AccionCiudadana = CanonicalAccionCiudadana;
export type AccionRecomendada = CanonicalAccionCiudadana;

// ─────────────────────────────────────────────────────────────────────────────
// ClaudeClient — interfaz mínima para mockear el SDK de Anthropic en tests.
// ─────────────────────────────────────────────────────────────────────────────

export interface ClaudeClient {
  messages: {
    create(params: {
      model: string;
      max_tokens: number;
      thinking?: { type: 'adaptive' } | { type: 'disabled' };
      system: string;
      messages: Array<{ role: string; content: string }>;
    }): Promise<{
      content: Array<{ type: 'text'; text: string }>;
    }>;
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Resultados de los sub-agentes (firma pública del orchestrator)
// ─────────────────────────────────────────────────────────────────────────────

export interface TraductorResult {
  que_pasa: string;
  que_significa: string;
}

export interface RecomendadorResult {
  que_podes_hacer: AccionCiudadana[];
  derecho_peticion_md: string;
}
