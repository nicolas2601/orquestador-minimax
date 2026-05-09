// Shared types for CLARA agents

export interface Entidad {
  nombre: string;
  nit: string;
  departamento: string;
  sector?: string;
  rama?: string;
  total_contratos: number;
  valor_total: number;
}

// Legacy signal format (used by tests and existing code)
export interface SignalLegacy {
  tipo: string;
  severidad: 'alta' | 'media' | 'baja';
  descripcion: string;
  evidencia: Record<string, unknown>;
}

// Canonical signal format (used by analizador → AuditResponse)
export interface SignalCanonical {
  id: 'S-1' | 'S-2' | 'S-3';
  nombre: string;
  evidencia: string;
  severity: 'alta' | 'media' | 'baja';
}

// Union type for compatibility
export type Signal = SignalLegacy | SignalCanonical;

// Type guards
export function isCanonical(s: Signal): s is SignalCanonical {
  return 'id' in s && 'nombre' in s && 'evidencia' in s && 'severity' in s;
}

export function isLegacy(s: Signal): s is SignalLegacy {
  return 'tipo' in s && 'severidad' in s;
}

export interface ContratoResumido {
  id_contrato: string;
  objeto: string;
  modalidad: string;
  tipo: string;
  valor: number;
  proveedor: string;
  departamento: string;
}

export interface TraductorResult {
  que_pasa: string;
  que_significa: string;
}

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

export interface AccionRecomendada {
  titulo: string;
  descripcion: string;
  esfuerzo: 'bajo' | 'medio' | 'alto';
}

export interface RecomendadorResult {
  que_podes_hacer: AccionRecomendada[];
  derecho_peticion_md: string;
}