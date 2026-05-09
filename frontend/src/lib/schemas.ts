/**
 * CLARA — Zod schemas (frontend mirror del backend).
 *
 * Estos schemas son una copia adaptada de `backend/src/schemas/audit.ts`. Se
 * mantienen separados para evitar acoplar el build de Next 16 con el del
 * backend (cross-workspace ts paths complican producción y deploys
 * independientes). Si el backend cambia el schema → se replica acá.
 *
 * El frontend valida la respuesta del endpoint con `AuditResponseSchema.parse()`
 * antes de pintar UI: garantiza que el estado en `<ClaraView>` es siempre
 * consistente con el contrato.
 */

import { z } from 'zod';

// ─────────────────────────────────────────────────────────────────────────────
// Request — body que el frontend envía al POST /audit
// ─────────────────────────────────────────────────────────────────────────────

export const AuditRequestSchema = z.object({
  nit_entidad: z
    .string()
    .min(8, 'NIT debe tener al menos 8 dígitos')
    .max(15, 'NIT no puede exceder 15 dígitos')
    .regex(/^\d+$/, 'NIT debe contener solo dígitos'),
  contract_id: z.string().optional(),
});

export type AuditRequest = z.infer<typeof AuditRequestSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Entidad pública identificada
// ─────────────────────────────────────────────────────────────────────────────

export const EntidadSchema = z.object({
  nombre: z.string(),
  nit: z.string(),
  departamento: z.string(),
  sector: z.string().optional(),
  rama: z.string().optional(),
  total_contratos: z.number().int().nonnegative().optional(),
  valor_total: z.number().nonnegative().optional(),
});

export type Entidad = z.infer<typeof EntidadSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Signal — alerta detectada por el Analizador
// ─────────────────────────────────────────────────────────────────────────────

export const SignalSchema = z.object({
  id: z.enum(['S-1', 'S-2', 'S-3']),
  nombre: z.string(),
  evidencia: z.string(),
  severity: z.enum(['baja', 'media', 'alta']),
});

export type Signal = z.infer<typeof SignalSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Acción ciudadana recomendada
// ─────────────────────────────────────────────────────────────────────────────

export const AccionCiudadanaSchema = z.object({
  titulo: z.string(),
  descripcion: z.string(),
  esfuerzo: z.enum(['bajo', 'medio', 'alto']),
});

export type AccionCiudadana = z.infer<typeof AccionCiudadanaSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Response — output completo del POST /audit
// ─────────────────────────────────────────────────────────────────────────────

export const AuditResponseSchema = z.object({
  entidad: EntidadSchema,
  que_pasa: z.string().max(800),
  que_significa: z.string().max(1000),
  que_podes_hacer: z.array(AccionCiudadanaSchema).min(1).max(5),
  evidencia: z.object({
    contratos_revisados: z.number().int().nonnegative(),
    señales_disparadas: z.array(SignalSchema),
  }),
  derecho_peticion_md: z.string(),
  severity_total: z.enum(['baja', 'media', 'alta']),
  candidato_fuerte: z.boolean(),
  generated_at: z.string(),
});

export type AuditResponse = z.infer<typeof AuditResponseSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Error responses (forma documentada en backend/src/api/audit.ts)
// ─────────────────────────────────────────────────────────────────────────────

export const ApiErrorSchema = z.object({
  error: z.string(),
  request_id: z.string().optional(),
  message: z.string().optional(),
  details: z.unknown().optional(),
  issues: z.unknown().optional(),
  nit: z.string().optional(),
  retries: z.number().optional(),
});

export type ApiErrorBody = z.infer<typeof ApiErrorSchema>;
