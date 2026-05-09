/**
 * NITs ejemplo de Santander — los 3 que pasan smoke E2E.
 * Usados en chips de la landing y en mensajes de error como atajo.
 */

export interface SampleNit {
  nit: string;
  nombre: string;
  hint: string;
}

export const SAMPLE_NITS: readonly SampleNit[] = [
  {
    nit: '890201222',
    nombre: 'Municipio de Bucaramanga',
    hint: 'capital de Santander · 4.882 contratos',
  },
  {
    nit: '890501434',
    nombre: 'Municipio de San José de Cúcuta',
    hint: 'capital de Norte de Santander · 5.384 contratos',
  },
  {
    nit: '890205565',
    nombre: 'Instituto Financiero para el Desarrollo de Santander',
    hint: 'IFinanciera · 70 contratos',
  },
] as const;

/** Valida formato del NIT (8-15 dígitos, sin guiones). */
export function isValidNitFormat(nit: string): boolean {
  return /^\d{8,15}$/.test(nit.trim());
}

/** Normaliza el input del usuario (saca espacios, guiones, dv). */
export function normalizeNitInput(raw: string): string {
  return raw.replace(/[^\d]/g, '');
}
