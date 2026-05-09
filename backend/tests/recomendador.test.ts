/**
 * Tests del agent recomendador.
 *
 * Adaptado del trabajo de Julián (origin/feat/julian-backend) — convertido
 * de bun:test → node:test, y adaptado a la firma actual de `recomendar()`
 * que usa MiniMax direct via env vars (sin client mock).
 *
 * Forzamos modo determinista vía CLARA_USE_DETERMINISTIC=1 para que los
 * tests sean reproducibles sin requerir tokens.
 */
import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import { recomendar } from '../src/agents/recomendador.js';
import type { Entidad, Signal, ContratoResumido } from '../src/agents/types.js';

// ─── Fixtures ───────────────────────────────────────────────────────────────

const ENTIDAD_FIXTURE: Entidad = {
  nombre: 'ALCALDÍA MUNICIPAL DE BUCARAMANGA',
  nit: '890201213',
  departamento: 'Santander',
  sector: 'Territorial',
  rama: 'Ejecutivo',
  total_contratos: 1247,
  valor_total: 89_000_000_000,
};

const CONTRATOS_EVIDENCIA: ContratoResumido[] = [
  {
    id_contrato: 'C-001',
    objeto: 'Prestación de servicios profesionales de apoyo a la gestión',
    modalidad: 'Prestación de Servicios',
    tipo: 'PS',
    valor: 45_000_000,
    proveedor: 'SERVICIOS INTEGRALES SAS',
    departamento: 'Santander',
  },
  {
    id_contrato: 'C-002',
    objeto: 'Apoyo a la gestión institucional',
    modalidad: 'Contratación Directa',
    tipo: 'CD',
    valor: 12_000_000,
    proveedor: 'María López',
    departamento: 'Santander',
  },
];

const SIGNALS_S1: Signal[] = [
  {
    id: 'S-1',
    nombre: 'Objeto vago del contrato',
    evidencia:
      'Contratos con objeto vago: 20/50 (40%). Ejemplos: Apoyo a la gestión | Servicios profesionales',
    severity: 'alta',
  },
];

const SIGNALS_VACIAS: Signal[] = [];

describe('recomendador (modo determinista)', () => {
  // El recomendador usa LLM solo si AUTH_TOKEN existe Y USE_DETERMINISTIC != '1'.
  // Forzamos determinista para que los tests no necesiten red ni tokens.
  let prevDeterministic: string | undefined;

  beforeEach(() => {
    prevDeterministic = process.env.CLARA_USE_DETERMINISTIC;
    process.env.CLARA_USE_DETERMINISTIC = '1';
  });

  afterEach(() => {
    if (prevDeterministic === undefined) delete process.env.CLARA_USE_DETERMINISTIC;
    else process.env.CLARA_USE_DETERMINISTIC = prevDeterministic;
  });

  test('devuelve 3 acciones en orden de esfuerzo creciente', async () => {
    const result = await recomendar({
      entidad: ENTIDAD_FIXTURE,
      signals: SIGNALS_S1,
      contratos_evidencia: CONTRATOS_EVIDENCIA,
    });

    assert.strictEqual(result.que_podes_hacer.length, 3);
    assert.strictEqual(result.que_podes_hacer[0]!.esfuerzo, 'bajo');
    assert.strictEqual(result.que_podes_hacer[1]!.esfuerzo, 'medio');
    assert.strictEqual(result.que_podes_hacer[2]!.esfuerzo, 'alto');
  });

  test('todas las acciones tienen título y descripción no vacíos', async () => {
    const result = await recomendar({
      entidad: ENTIDAD_FIXTURE,
      signals: SIGNALS_S1,
      contratos_evidencia: CONTRATOS_EVIDENCIA,
    });

    for (const accion of result.que_podes_hacer) {
      assert.ok(accion.titulo.length > 0, 'titulo no vacío');
      assert.ok(accion.descripcion.length > 0, 'descripcion no vacía');
      assert.ok(['bajo', 'medio', 'alto'].includes(accion.esfuerzo));
    }
  });

  test('derecho_peticion_md menciona contratos cuando hay evidencia', async () => {
    const result = await recomendar({
      entidad: ENTIDAD_FIXTURE,
      signals: SIGNALS_S1,
      contratos_evidencia: CONTRATOS_EVIDENCIA,
    });

    assert.ok(result.derecho_peticion_md.length > 0, 'derecho_peticion_md no vacío');
    assert.ok(
      result.derecho_peticion_md.includes('C-001'),
      'derecho_peticion_md incluye contrato C-001',
    );
    assert.ok(
      result.derecho_peticion_md.includes('15 días'),
      'derecho_peticion_md menciona los 15 días hábiles',
    );
  });

  test('derecho_peticion_md incluye nombre y NIT de la entidad', async () => {
    const result = await recomendar({
      entidad: ENTIDAD_FIXTURE,
      signals: SIGNALS_S1,
      contratos_evidencia: CONTRATOS_EVIDENCIA,
    });

    assert.ok(result.derecho_peticion_md.includes('BUCARAMANGA'));
    assert.ok(result.derecho_peticion_md.includes(ENTIDAD_FIXTURE.nit));
  });

  test('derecho_peticion_md tiene placeholders [TU NOMBRE], [TU CÉDULA]', async () => {
    const result = await recomendar({
      entidad: ENTIDAD_FIXTURE,
      signals: SIGNALS_S1,
      contratos_evidencia: CONTRATOS_EVIDENCIA,
    });

    assert.ok(result.derecho_peticion_md.includes('[TU NOMBRE'));
    assert.ok(result.derecho_peticion_md.includes('[TU CÉDULA'));
  });

  test('funciona con muchos contratos de evidencia', async () => {
    const muchosContratos: ContratoResumido[] = [
      ...CONTRATOS_EVIDENCIA,
      {
        id_contrato: 'C-003',
        objeto: 'Obra pública',
        modalidad: 'Licitación',
        tipo: 'L',
        valor: 200_000_000,
        proveedor: 'Constructora XYZ',
        departamento: 'Santander',
      },
      {
        id_contrato: 'C-004',
        objeto: 'Suministros',
        modalidad: 'Acuerdo Marco',
        tipo: 'AM',
        valor: 50_000_000,
        proveedor: 'Suministros SA',
        departamento: 'Santander',
      },
    ];

    const result = await recomendar({
      entidad: ENTIDAD_FIXTURE,
      signals: SIGNALS_S1,
      contratos_evidencia: muchosContratos,
    });

    assert.ok(result.derecho_peticion_md.includes('C-001'));
    // El recomendador limita a 5 contratos en la petición; C-004 entra.
    assert.ok(result.derecho_peticion_md.includes('C-004'));
  });

  test('sin señales: igual genera la plantilla con 3 acciones base', async () => {
    const result = await recomendar({
      entidad: ENTIDAD_FIXTURE,
      signals: SIGNALS_VACIAS,
      contratos_evidencia: CONTRATOS_EVIDENCIA,
    });

    // En el modo determinista, las 3 acciones siempre se generan
    // (incluso sin señales, son acciones preventivas por defecto).
    assert.strictEqual(result.que_podes_hacer.length, 3);
    assert.ok(result.derecho_peticion_md.length > 0);
  });
});
