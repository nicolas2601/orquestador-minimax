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
    nit: '890201213',
    nombre: 'Alcaldía de Bucaramanga',
    hint: 'capital · ~600k habitantes',
  },
  {
    nit: '890501434',
    nombre: 'Alcaldía de Floridablanca',
    hint: 'área metropolitana',
  },
  {
    nit: '890205565',
    nombre: 'Gobernación de Santander',
    hint: 'gobierno departamental',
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
