import { z } from 'zod';

// Re-export Signal types used across the agents
export const SignalSchema = z.object({
  id: z.enum(['S-1', 'S-2', 'S-3']),
  nombre: z.string(),
  evidencia: z.string(),
  severity: z.enum(['alta', 'media', 'baja']),
});

export type Signal = z.infer<typeof SignalSchema>;

export const EntidadSchema = z.object({
  nombre: z.string(),
  nit: z.string(),
  departamento: z.string(),
  sector: z.string().optional(),
  rama: z.string().optional(),
  total_contratos: z.number(),
  valor_total: z.number(),
});

export type Entidad = z.infer<typeof EntidadSchema>;

export const ContratoResumidoSchema = z.object({
  id_contrato: z.string(),
  objeto: z.string(),
  modalidad: z.string(),
  tipo: z.string(),
  valor: z.number(),
  proveedor: z.string(),
  departamento: z.string(),
});

export type ContratoResumido = z.infer<typeof ContratoResumidoSchema>;

export const ObjetoVagoResultSchema = z.object({
  count: z.number(),
  ejemplos: z.array(z.string()),
  total_ps: z.number(),
  porcentaje: z.number(),
});

export type ObjetoVagoResult = z.infer<typeof ObjetoVagoResultSchema>;

export const RedContratistaSchema = z.object({
  nombre: z.string(),
  n_contratos: z.number(),
  n_entidades: z.number(),
});

export const RedContratistasResultSchema = z.object({
  contratistas_multi: z.array(RedContratistaSchema),
});

export type RedContratistasResult = z.infer<typeof RedContratistasResultSchema>;

export const ToolErrorSchema = z.object({
  code: z.string(),
  message: z.string(),
});

export type ToolError = z.infer<typeof ToolErrorSchema>;

// ─── Audit request/response schemas ──────────────────────────────────────────

export const AuditRequestSchema = z.union([
  z.object({ nit_entidad: z.string() }),
  z.object({ contract_id: z.string() }),
]);

export type AuditRequest = z.infer<typeof AuditRequestSchema>;

export const AccionRecomendadaSchema = z.object({
  titulo: z.string(),
  descripcion: z.string(),
  esfuerzo: z.enum(['bajo', 'medio', 'alto']),
});

export type AccionRecomendada = z.infer<typeof AccionRecomendadaSchema>;

export const AuditResponseSchema = z.object({
  signals: z.array(SignalSchema),
  que_pasa: z.string(),
  que_significa: z.string(),
  que_podes_hacer: z.array(AccionRecomendadaSchema),
  evidencia: z.array(ContratoResumidoSchema),
  derecho_peticion_md: z.string(),
});

export type AuditResponse = z.infer<typeof AuditResponseSchema>;