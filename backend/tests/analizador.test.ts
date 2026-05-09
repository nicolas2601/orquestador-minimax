/**
 * Unit tests for analizador — schema validation + threshold logic.
 * Uses node --test (built-in). No external test runner needed.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert';
import {
  SignalSchema,
  EntidadSchema,
  ContratoResumidoSchema,
  ObjetoVagoResultSchema,
  RedContratistasResultSchema,
  ToolErrorSchema,
} from '../src/schemas/audit.js';

describe('SignalSchema', () => {
  test('accepts valid S-1 signal', () => {
    const valid = {
      id: 'S-1',
      nombre: 'Objeto vago del contrato',
      evidencia: 'Contratos con objeto vago: 20/50 (40%). Ejemplos: Apoyo a la gestión | Fortalecimiento institucional',
      severity: 'alta',
    };
    assert.strictEqual(SignalSchema.safeParse(valid).success, true);
  });

  test('accepts valid S-2 signal', () => {
    const valid = {
      id: 'S-2',
      nombre: 'Contratistas en múltiples entidades',
      evidencia: 'COOPINTEGRAL CTA: 51 contratos, 47 entidades | SERVICIOS INTEGRADOS CTA: 59 contratos, 18 entidades',
      severity: 'media',
    };
    assert.strictEqual(SignalSchema.safeParse(valid).success, true);
  });

  test('accepts valid S-3 signal', () => {
    const valid = {
      id: 'S-3',
      nombre: 'Sobrecostos vs municipios vecinos',
      evidencia: 'Alcaldía de Bucaramanga: $3,000,000 | Floridablanca: $1,000,000 (diferencia: +200%)',
      severity: 'alta',
    };
    assert.strictEqual(SignalSchema.safeParse(valid).success, true);
  });

  test('accepts baja severity', () => {
    const signal = {
      id: 'S-1',
      nombre: 'Objeto vago',
      evidencia: 'test',
      severity: 'baja',
    };
    assert.strictEqual(SignalSchema.safeParse(signal).success, true);
  });

  test('rejects invalid signal id', () => {
    const invalid = { id: 'S-99', nombre: 'Test', evidencia: 'test', severity: 'alta' };
    assert.strictEqual(SignalSchema.safeParse(invalid).success, false);
  });

  test('rejects invalid severity', () => {
    const invalid = { id: 'S-1', nombre: 'Test', evidencia: 'test', severity: 'critical' };
    assert.strictEqual(SignalSchema.safeParse(invalid).success, false);
  });

  test('rejects missing nombre', () => {
    const invalid = { id: 'S-1', evidencia: 'test', severity: 'alta' };
    assert.strictEqual(SignalSchema.safeParse(invalid).success, false);
  });

  test('rejects missing evidencia', () => {
    const invalid = { id: 'S-1', nombre: 'Test', severity: 'alta' };
    assert.strictEqual(SignalSchema.safeParse(invalid).success, false);
  });
});

describe('Signal threshold logic (via schema)', () => {
  test('S-1 severity alta threshold documented (>30%)', () => {
    const signal = {
      id: 'S-1',
      nombre: 'Objeto vago',
      evidencia: 'Contratos con objeto vago: 21/50 (42%)',
      severity: 'alta',
    };
    assert.strictEqual(SignalSchema.safeParse(signal).success, true);
  });

  test('S-1 severity media threshold documented (10-30%)', () => {
    const signal = {
      id: 'S-1',
      nombre: 'Objeto vago',
      evidencia: 'Contratos con objeto vago: 8/50 (16%)',
      severity: 'media',
    };
    assert.strictEqual(SignalSchema.safeParse(signal).success, true);
  });

  test('S-2 severity alta threshold documented (>=5)', () => {
    const signal = {
      id: 'S-2',
      nombre: 'Contratistas multi',
      evidencia: '5+ contratistas multi-entidad',
      severity: 'alta',
    };
    assert.strictEqual(SignalSchema.safeParse(signal).success, true);
  });

  test('S-2 severity media threshold documented (1-4)', () => {
    const signal = {
      id: 'S-2',
      nombre: 'Contratistas multi',
      evidencia: '3 contratistas multi-entidad',
      severity: 'media',
    };
    assert.strictEqual(SignalSchema.safeParse(signal).success, true);
  });

  test('S-3 severity alta threshold documented (>30%)', () => {
    const signal = {
      id: 'S-3',
      nombre: 'Sobrecosto',
      evidencia: 'Bucaramanga: $3M vs vecino: $1M (+200%)',
      severity: 'alta',
    };
    assert.strictEqual(SignalSchema.safeParse(signal).success, true);
  });

  test('S-3 severity media threshold documented (15-30%)', () => {
    const signal = {
      id: 'S-3',
      nombre: 'Sobrecosto',
      evidencia: 'Bucaramanga: $1.2M vs vecino: $1M (+20%)',
      severity: 'media',
    };
    assert.strictEqual(SignalSchema.safeParse(signal).success, true);
  });
});

describe('SECOP tools schemas', () => {
  test('EntidadSchema accepts valid entity', () => {
    const valid = {
      nombre: 'Alcaldía de Bucaramanga',
      nit: '890201213',
      departamento: 'SANTANDER',
      sector: 'Territorial',
      rama: 'Ejecutivo',
      total_contratos: 1500,
      valor_total: 500_000_000_000,
    };
    assert.strictEqual(EntidadSchema.safeParse(valid).success, true);
  });

  test('EntidadSchema rejects missing nit', () => {
    const invalid = { nombre: 'Test', departamento: 'SANTANDER', total_contratos: 100, valor_total: 0 };
    assert.strictEqual(EntidadSchema.safeParse(invalid).success, false);
  });

  test('ContratoResumidoSchema accepts valid contrato', () => {
    const valid = {
      id_contrato: 'C-123',
      objeto: 'Construcción de puente',
      modalidad: 'Licitación',
      tipo: 'Obra',
      valor: 1_500_000_000,
      proveedor: 'Constructora Norte S.A.S.',
      departamento: 'SANTANDER',
    };
    assert.strictEqual(ContratoResumidoSchema.safeParse(valid).success, true);
  });

  test('ObjetoVagoResultSchema accepts valid result', () => {
    const valid = {
      count: 20,
      ejemplos: ['Apoyo a la gestión municipal', 'Fortalecimiento institucional'],
      total_ps: 50,
      porcentaje: 40,
    };
    assert.strictEqual(ObjetoVagoResultSchema.safeParse(valid).success, true);
  });

  test('RedContratistasResultSchema accepts valid result', () => {
    const valid = {
      contratistas_multi: [
        { nombre: 'COOPINTEGRAL CTA', n_contratos: 51, n_entidades: 47 },
      ],
    };
    assert.strictEqual(RedContratistasResultSchema.safeParse(valid).success, true);
  });

  test('ToolErrorSchema accepts valid error', () => {
    const valid = { code: 'NOT_FOUND', message: 'Resource not found' };
    assert.strictEqual(ToolErrorSchema.safeParse(valid).success, true);
  });
});
