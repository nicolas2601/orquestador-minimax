/**
 * CLARA — aggregator.
 *
 * Función pura que combina las señales detectadas por los 3 auditores
 * (Analizador / S-1 vago / S-2 multi-entidad / S-3 sobrecostos) en una
 * severidad total + flag de "candidato fuerte" para auditoría ciudadana.
 *
 * NO llama LLM. NO hace HTTP. Es lógica determinística que el orquestador
 * usa después de recoger las señales y antes de despachar al Traductor.
 */

import type { Entidad, Signal } from './schemas/audit.js';

export type AggregateResult = {
  severity_total: 'baja' | 'media' | 'alta';
  candidato_fuerte: boolean;
  contratos_revisados: number;
};

/**
 * Combina las señales de los auditores en severidad agregada.
 *
 * Reglas (decisión 2026-05-09 del equipo):
 * - 0 señales                                         → 'baja',  candidato_fuerte=false
 * - ≥1 señal 'alta' OR ≥2 señales con sev ≥ 'media'   → 'media', candidato_fuerte=false
 * - 3 señales (S-1, S-2, S-3) AND ≥2 con sev ≥ 'media'→ 'alta',  candidato_fuerte=true
 * - 3 señales todas 'baja'                            → 'baja',  candidato_fuerte=false (no escala)
 *
 * @param signals               Señales que dispararon los auditores. Pueden venir vacías.
 * @param entidad               Entidad pública auditada (no afecta lógica hoy, reservado para futuro contexto).
 * @param contratos_revisados   Cantidad de contratos que los auditores revisaron (lo trae el orchestrator). Default 0.
 * @returns                     severity_total + candidato_fuerte + contratos_revisados.
 */
export function aggregate(
  signals: Signal[],
  // entidad se mantiene en la firma porque el contrato del orchestrator lo
  // exige y para que reglas futuras puedan ponderar por sector / tamaño.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  entidad: Entidad,
  contratos_revisados: number = 0,
): AggregateResult {
  // Caso 1 — ninguna señal disparada → todo OK aparente.
  if (signals.length === 0) {
    return {
      severity_total: 'baja',
      candidato_fuerte: false,
      contratos_revisados,
    };
  }

  // Conteos por severidad individual.
  const altas = signals.filter((s) => s.severity === 'alta').length;
  const medias = signals.filter((s) => s.severity === 'media').length;

  // Cantidad de IDs únicos disparados (para detectar "las 3 señales coinciden").
  const idsUnicos = new Set(signals.map((s) => s.id)).size;
  const mediaOMas = altas + medias;

  // Caso 4 — 3 señales todas 'baja' → no escala, mantenerse en 'baja'.
  if (idsUnicos === 3 && mediaOMas === 0) {
    return {
      severity_total: 'baja',
      candidato_fuerte: false,
      contratos_revisados,
    };
  }

  // Caso 3 — candidato fuerte: las 3 señales coinciden Y al menos 2 son ≥ media.
  if (idsUnicos === 3 && mediaOMas >= 2) {
    return {
      severity_total: 'alta',
      candidato_fuerte: true,
      contratos_revisados,
    };
  }

  // Caso 2 — alarma temprana: 1 'alta' o 2+ con severidad ≥ 'media' → 'media'.
  if (altas >= 1 || mediaOMas >= 2) {
    return {
      severity_total: 'media',
      candidato_fuerte: false,
      contratos_revisados,
    };
  }

  // Caso default — solo señales 'baja' sueltas (1 o 2) → severity 'baja'.
  return {
    severity_total: 'baja',
    candidato_fuerte: false,
    contratos_revisados,
  };
}
