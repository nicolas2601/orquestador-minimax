/**
 * Tests del agent traductor.
 *
 * Adaptado del trabajo de Julián (origin/feat/julian-backend) — convertido
 * de bun:test → node:test, y adaptado a la firma actual de `traducir()`
 * que usa MiniMax direct via env vars (sin client mock).
 *
 * Forzamos modo determinista (CLARA_USE_DETERMINISTIC=1) para que los
 * tests sean reproducibles sin requerir tokens.
 */
import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import { traducir } from '../src/agents/traductor.js';
import type { Entidad, Signal } from '../src/agents/types.js';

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

const SIGNALS_S1: Signal[] = [
  {
    id: 'S-1',
    nombre: 'Objeto vago del contrato',
    evidencia:
      'Contratos con objeto vago: 20/50 (40%). Ejemplos: Apoyo a la gestión',
    severity: 'alta',
  },
];

const SIGNALS_VACIOS: Signal[] = [];

const SIGNALS_MULTIPLES: Signal[] = [
  {
    id: 'S-1',
    nombre: 'Objeto vago del contrato',
    evidencia: '15/30 contratos (50%) con objeto vago',
    severity: 'media',
  },
  {
    id: 'S-2',
    nombre: 'Contratistas en múltiples entidades',
    evidencia: 'COOPSERVIR: 12 contratos en 8 entidades',
    severity: 'alta',
  },
];

describe('traductor (modo determinista)', () => {
  let prevDeterministic: string | undefined;

  beforeEach(() => {
    prevDeterministic = process.env.CLARA_USE_DETERMINISTIC;
    process.env.CLARA_USE_DETERMINISTIC = '1';
  });

  afterEach(() => {
    if (prevDeterministic === undefined) delete process.env.CLARA_USE_DETERMINISTIC;
    else process.env.CLARA_USE_DETERMINISTIC = prevDeterministic;
  });

  test('devuelve que_pasa y que_significa con 1 señal', async () => {
    const result = await traducir({
      entidad: ENTIDAD_FIXTURE,
      signals: SIGNALS_S1,
    });

    assert.ok(result.que_pasa.length > 0);
    assert.ok(result.que_significa.length > 0);
    assert.ok(result.que_pasa.length <= 800, 'que_pasa máximo 800');
    assert.ok(result.que_significa.length <= 1000, 'que_significa máximo 1000');
  });

  test('que_pasa menciona el nombre de la entidad', async () => {
    const result = await traducir({
      entidad: ENTIDAD_FIXTURE,
      signals: SIGNALS_S1,
    });

    assert.ok(
      result.que_pasa.includes(ENTIDAD_FIXTURE.nombre),
      'que_pasa menciona la entidad',
    );
  });

  test('sin señales: devuelve mensaje de no-alertas', async () => {
    const result = await traducir({
      entidad: ENTIDAD_FIXTURE,
      signals: SIGNALS_VACIOS,
    });

    assert.ok(result.que_pasa.length > 0);
    assert.ok(result.que_significa.length > 0);
    assert.ok(
      result.que_pasa.includes(ENTIDAD_FIXTURE.nombre) ||
        result.que_pasa.toLowerCase().includes('alerta'),
    );
  });

  test('respeta los límites máximos con múltiples señales', async () => {
    const result = await traducir({
      entidad: ENTIDAD_FIXTURE,
      signals: SIGNALS_MULTIPLES,
    });

    assert.ok(result.que_pasa.length <= 800);
    assert.ok(result.que_significa.length <= 1000);
  });

  test('múltiples señales: que_pasa menciona la cantidad', async () => {
    const result = await traducir({
      entidad: ENTIDAD_FIXTURE,
      signals: SIGNALS_MULTIPLES,
    });

    // El templating menciona "alertas" en plural cuando hay múltiples.
    assert.ok(
      result.que_pasa.includes('2') || result.que_pasa.toLowerCase().includes('alerta'),
    );
  });

  test('output siempre es texto plano (sin markdown headers)', async () => {
    const result = await traducir({
      entidad: ENTIDAD_FIXTURE,
      signals: SIGNALS_S1,
    });

    // Reglas del system prompt: nada de # o ## en output.
    assert.ok(!result.que_pasa.match(/^#+\s/m), 'que_pasa sin markdown headers');
    assert.ok(
      !result.que_significa.match(/^#+\s/m),
      'que_significa sin markdown headers',
    );
  });
});
