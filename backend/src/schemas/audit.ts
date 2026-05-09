/**
 * CLARA — Zod schemas para el endpoint POST /audit.
 *
 * Cada schema lleva .describe() en sus campos: el LLM (MiniMax M2.7) los lee
 * para entender qué generar, y el frontend los lee para construir la UI
 * tipada. Los tipos exportados via z.infer son la fuente de verdad
 * compartida backend ↔ frontend.
 *
 * NO incluye lógica HTTP ni LLM — solo shapes + validación.
 */

import { z } from 'zod';

// ─────────────────────────────────────────────────────────────────────────────
// AuditRequestSchema — input del endpoint POST /audit
// ─────────────────────────────────────────────────────────────────────────────

export const AuditRequestSchema = z.object({
  nit_entidad: z
    .string()
    .min(8, 'NIT debe tener al menos 8 dígitos')
    .max(15, 'NIT no puede exceder 15 dígitos')
    .regex(/^\d+$/, 'NIT debe contener solo dígitos')
    .describe(
      'NIT de la entidad pública colombiana a auditar (8-15 dígitos, sin guiones ni dv). Ej: "890201213" para Alcaldía de Bucaramanga.',
    ),
  contract_id: z
    .string()
    .optional()
    .describe(
      'ID opcional de un contrato específico del SECOP II. Si se omite, CLARA audita la entidad completa.',
    ),
});

export type AuditRequest = z.infer<typeof AuditRequestSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// EntidadSchema — entidad pública identificada
// ─────────────────────────────────────────────────────────────────────────────

export const EntidadSchema = z.object({
  nombre: z
    .string()
    .describe('Nombre oficial de la entidad pública. Ej: "Alcaldía de Bucaramanga".'),
  nit: z
    .string()
    .describe('NIT de la entidad (mismo formato que AuditRequest.nit_entidad).'),
  departamento: z
    .string()
    .describe('Departamento donde opera la entidad. Ej: "Santander".'),
  sector: z
    .string()
    .optional()
    .describe('Sector administrativo. Ej: "Salud", "Educación", "Servicios Públicos".'),
  rama: z
    .string()
    .optional()
    .describe('Rama del poder público. Ej: "Ejecutiva Nivel Territorial", "Legislativa".'),
  total_contratos: z
    .number()
    .int()
    .nonnegative()
    .optional()
    .describe('Cantidad total de contratos de la entidad en el snapshot SECOP analizado.'),
  valor_total: z
    .number()
    .nonnegative()
    .optional()
    .describe('Suma total en COP de todos los contratos de la entidad en el snapshot.'),
});

export type Entidad = z.infer<typeof EntidadSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// SignalSchema — señal de alerta detectada por un auditor
// ─────────────────────────────────────────────────────────────────────────────

export const SignalSchema = z.object({
  id: z
    .enum(['S-1', 'S-2', 'S-3'])
    .describe(
      'ID de la señal: S-1 = objeto vago, S-2 = contratista en múltiples entidades, S-3 = sobrecostos vs vecinos.',
    ),
  nombre: z
    .string()
    .describe(
      'Nombre humano de la señal. Ej: "Objeto vago", "Contratista multi-entidad", "Sobrecostos vs vecinos".',
    ),
  evidencia: z
    .string()
    .describe(
      'Evidencia trazable a la BD: snippet del contrato + cálculo + IDs de referencia. NUNCA inventada por el LLM.',
    ),
  severity: z
    .enum(['baja', 'media', 'alta'])
    .describe(
      'Severidad de la señal individual. Se combina en aggregator para producir severity_total.',
    ),
});

export type Signal = z.infer<typeof SignalSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// ContratoResumidoSchema — vista mínima de un contrato para el output
// ─────────────────────────────────────────────────────────────────────────────

export const ContratoResumidoSchema = z.object({
  id_contrato: z
    .string()
    .describe('Identificador del contrato en SECOP II (referencia_del_contrato o id_contrato).'),
  objeto: z
    .string()
    .describe('Texto del objeto del contrato tal como aparece en SECOP. Sin re-escribir.'),
  modalidad: z
    .string()
    .describe(
      'Modalidad de contratación. Ej: "Contratación Directa", "Licitación Pública", "Mínima Cuantía".',
    ),
  tipo: z
    .string()
    .describe('Tipo de contrato. Ej: "Prestación de servicios", "Obra", "Suministro".'),
  valor: z
    .number()
    .nonnegative()
    .describe('Valor del contrato en COP, sin separadores.'),
  proveedor: z
    .string()
    .describe('Nombre del proveedor / contratista tal como aparece en SECOP.'),
  departamento: z
    .string()
    .optional()
    .describe('Departamento de ejecución del contrato.'),
});

export type ContratoResumido = z.infer<typeof ContratoResumidoSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// AccionCiudadanaSchema — acción concreta que CLARA recomienda
// ─────────────────────────────────────────────────────────────────────────────

export const AccionCiudadanaSchema = z.object({
  titulo: z
    .string()
    .describe(
      'Título corto y accionable. Ej: "Pedí la lista de soportes", "Llamá a la veeduría ciudadana".',
    ),
  descripcion: z
    .string()
    .describe(
      'Descripción en lenguaje plano (2da persona, español colombiano) de qué hacer y por qué importa.',
    ),
  esfuerzo: z
    .enum(['bajo', 'medio', 'alto'])
    .describe(
      'Nivel de esfuerzo estimado para el ciudadano: bajo = menos de 15 min · medio = 1-2 horas · alto = días o coordinación con terceros.',
    ),
});

export type AccionCiudadana = z.infer<typeof AccionCiudadanaSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// AuditResponseSchema — output completo del endpoint POST /audit
// ─────────────────────────────────────────────────────────────────────────────

export const AuditResponseSchema = z.object({
  entidad: EntidadSchema.describe('Entidad pública auditada con sus datos básicos.'),
  que_pasa: z
    .string()
    .max(800, 'que_pasa máximo 800 caracteres')
    .describe(
      'Markdown — qué está pasando con la plata de esta entidad, en lenguaje plano (2da persona, español colombiano). Máximo 800 caracteres.',
    ),
  que_significa: z
    .string()
    .max(1000, 'que_significa máximo 1000 caracteres')
    .describe(
      'Markdown — qué significa eso para el ciudadano (impacto, contexto, comparación con vecinos). Máximo 1000 caracteres.',
    ),
  que_podes_hacer: z
    .array(AccionCiudadanaSchema)
    .min(1, 'al menos 1 acción ciudadana')
    .max(5, 'máximo 5 acciones ciudadanas')
    .describe('Lista de 1 a 5 acciones concretas que el ciudadano puede tomar hoy.'),
  evidencia: z
    .object({
      contratos_revisados: z
        .number()
        .int()
        .nonnegative()
        .describe('Cantidad de contratos que los auditores efectivamente analizaron.'),
      señales_disparadas: z
        .array(SignalSchema)
        .describe(
          'Lista de señales que se dispararon (S-1, S-2, S-3). Vacío si la entidad pasó limpio.',
        ),
    })
    .describe(
      'Evidencia trazable: cuántos contratos se revisaron y qué señales se dispararon con su evidencia individual.',
    ),
  derecho_peticion_md: z
    .string()
    .describe(
      'Markdown — derecho de petición personalizado con datos del contrato sospechoso (nombre entidad, NIT, número de contrato, fecha, valor). Listo para que el ciudadano descargue y firme.',
    ),
  severity_total: z
    .enum(['baja', 'media', 'alta'])
    .describe(
      'Severidad agregada combinando todas las señales. Calculada por aggregator.ts, NO por el LLM.',
    ),
  candidato_fuerte: z
    .boolean()
    .describe(
      'true si las 3 señales coinciden con severidad media o alta — el orquestador prioriza estos casos.',
    ),
  generated_at: z
    .string()
    .datetime({ message: 'generated_at debe ser ISO 8601 datetime' })
    .describe('Timestamp ISO 8601 de cuándo se generó esta auditoría. Útil para cache y debugging.'),
});

export type AuditResponse = z.infer<typeof AuditResponseSchema>;
