/**
 * Tests para src/aggregator.ts — node --test + tsx loader.
 *
 * Cubre las 6 ramas de la lógica de severidad agregada documentadas en
 * aggregate(). Se ejecutan via `pnpm test` que ya está cableado a:
 *   node --test --import tsx tests/**\/*.test.ts
 */

import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { aggregate } from '../src/aggregator.js';
import type { Entidad, Signal } from '../src/schemas/audit.js';

const entidadFake: Entidad = {
  nombre: 'Alcaldía de Bucaramanga',
  nit: '890201213',
  departamento: 'Santander',
};

const signal = (
  id: 'S-1' | 'S-2' | 'S-3',
  severity: 'baja' | 'media' | 'alta',
): Signal => ({
  id,
  nombre: `Señal ${id}`,
  evidencia: `evidencia fake para ${id}`,
  severity,
});

describe('aggregate()', () => {
  it('0 señales → severity_total "baja", no candidato fuerte', () => {
    const result = aggregate([], entidadFake, 42);

    assert.equal(result.severity_total, 'baja');
    assert.equal(result.candidato_fuerte, false);
    assert.equal(result.contratos_revisados, 42);
  });

  it('1 señal severity "alta" → severity_total "media" (alarma temprana)', () => {
    const result = aggregate([signal('S-1', 'alta')], entidadFake, 10);

    assert.equal(result.severity_total, 'media');
    assert.equal(result.candidato_fuerte, false);
    assert.equal(result.contratos_revisados, 10);
  });

  it('2 señales "media" → severity_total "media"', () => {
    const result = aggregate(
      [signal('S-1', 'media'), signal('S-2', 'media')],
      entidadFake,
      25,
    );

    assert.equal(result.severity_total, 'media');
    assert.equal(result.candidato_fuerte, false);
    assert.equal(result.contratos_revisados, 25);
  });

  it('3 señales con ≥2 "media" → severity_total "alta", candidato_fuerte=true', () => {
    const result = aggregate(
      [signal('S-1', 'media'), signal('S-2', 'media'), signal('S-3', 'baja')],
      entidadFake,
      100,
    );

    assert.equal(result.severity_total, 'alta');
    assert.equal(result.candidato_fuerte, true);
    assert.equal(result.contratos_revisados, 100);
  });

  it('3 señales con 1 "alta" + 1 "media" + 1 "baja" → "alta", candidato_fuerte=true', () => {
    // Caso fuerte real: señales mixtas pero con ≥2 ≥ media.
    const result = aggregate(
      [signal('S-1', 'alta'), signal('S-2', 'media'), signal('S-3', 'baja')],
      entidadFake,
      77,
    );

    assert.equal(result.severity_total, 'alta');
    assert.equal(result.candidato_fuerte, true);
    assert.equal(result.contratos_revisados, 77);
  });

  it('3 señales todas "baja" → severity_total "baja" (no escala)', () => {
    const result = aggregate(
      [signal('S-1', 'baja'), signal('S-2', 'baja'), signal('S-3', 'baja')],
      entidadFake,
      30,
    );

    assert.equal(result.severity_total, 'baja');
    assert.equal(result.candidato_fuerte, false);
    assert.equal(result.contratos_revisados, 30);
  });

  it('contratos_revisados=0 por default cuando no se pasa el parámetro', () => {
    const result = aggregate([signal('S-2', 'media')], entidadFake);

    assert.equal(result.contratos_revisados, 0);
    assert.equal(result.severity_total, 'baja');
    assert.equal(result.candidato_fuerte, false);
  });

  it('1 señal "media" sola → severity_total "baja" (no llega a alarma)', () => {
    // Borde: 1 señal media sin acompañante no escala a "media".
    const result = aggregate([signal('S-1', 'media')], entidadFake, 5);

    assert.equal(result.severity_total, 'baja');
    assert.equal(result.candidato_fuerte, false);
    assert.equal(result.contratos_revisados, 5);
  });

  it('2 señales "alta" → severity_total "media" (sin las 3 IDs no es candidato fuerte)', () => {
    // Borde crítico: aunque haya altas, si no están las 3 señales distintas
    // no calificamos a "candidato fuerte" — eso requiere coincidencia total.
    const result = aggregate(
      [signal('S-1', 'alta'), signal('S-2', 'alta')],
      entidadFake,
      15,
    );

    assert.equal(result.severity_total, 'media');
    assert.equal(result.candidato_fuerte, false);
    assert.equal(result.contratos_revisados, 15);
  });
});
