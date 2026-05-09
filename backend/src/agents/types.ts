// Shared types for CLARA agents

export interface Entidad {
  nombre: string;
  nit: string;
  departamento: string;
  sector: string;
  rama: string;
  total_contratos: number;
  valor_total: number;
}

export interface Signal {
  tipo: string;
 severidad: 'alta' | 'media' | 'baja';
  descripcion: string;
  evidencia: Record<string, unknown>;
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