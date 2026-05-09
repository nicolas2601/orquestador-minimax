import { describe, it, expect } from "bun:test";
import { traducir } from "../src/agents/traductor.js";
import type { Entidad, Signal } from "../src/agents/types.js";

// ─── Mock client factory ─────────────────────────────────────────────────────

function makeMockClient(responses: string[]) {
  let callIndex = 0;
  return {
    messages: {
      create() {
        const text = responses[callIndex] ?? responses[responses.length - 1];
        callIndex++;
        return Promise.resolve({
          content: [{ type: "text" as const, text }],
        });
      },
    },
  } satisfies import("../src/agents/traductor.js").ClaudeClient;
}

// ─── Fixtures ───────────────────────────────────────────────────────────────

const ENTIDAD_FIXTURE: Entidad = {
  nombre: "ALCALDÍA MUNICIPAL DE BUCARAMANGA",
  nit: "890201213",
  departamento: "Santander",
  sector: "Territorial",
  rama: "Ejecutivo",
  total_contratos: 1247,
  valor_total: 89_000_000_000,
};

const SIGNALS_SOBRECOSTO: Signal[] = [
  {
    tipo: "sobrecosto",
    severidad: "alta",
    descripcion: "El contrato C-001 tiene un valor 80% superior al precio de mercado",
    evidencia: { id_contrato: "C-001", valor_contrato: 45_000_000, precio_referencia: 25_000_000 },
  },
];

const SIGNALS_VACIOS: Signal[] = [];

const SIGNALS_MULTIPLES: Signal[] = [
  {
    tipo: "objeto_vago",
    severidad: "media",
    descripcion: "El contrato usa texto genérico 'apoyo a la gestión institucional' sin especificación",
    evidencia: { id_contrato: "C-002" },
  },
  {
    tipo: "contratista_repetido",
    severidad: "alta",
    descripcion: "El mismo proveedor aparece en 12 contratos con la misma entidad",
    evidencia: { nit_proveedor: "900123456", count: 12 },
  },
];

// ─── Tests ───────────────────────────────────────────────────────────────────

describe("traductor", () => {
  it("devuelve que_pasa y que_significa para señales de sobrecosto", async () => {
    const mock = makeMockClient([
      `QUE PASÓ:
Tu alcaldia cobró 80% más caro de lo que debería costar en el contrato C-001.
Cobrar 45 millones cuando el precio de referencia era 25 millones es demasiado.

QUÉ SIGNIFICA:
Esto puede significar que alguien está usando tu plata pública para dar contratos
a empresas aliadas, cobrando de más. Tú como ciudadano puedes pedir explicaciones
a la entidad.`,
    ]);

    const result = await traducir(
      { entidad: ENTIDAD_FIXTURE, signals: SIGNALS_SOBRECOSTO },
      mock
    );

    expect(result.que_pasa.length).toBeLessThanOrEqual(800);
    expect(result.que_significa.length).toBeLessThanOrEqual(1000);
    expect(result.que_pasa).toContain("C-001");
    expect(result.que_pasa).toContain("80%");
  });

  it("devuelve texto indicando ausencia de señales cuando signals está vacío", async () => {
    const mock = makeMockClient(["cualquier respuesta no debería usarse"]);
    const result = await traducir(
      { entidad: ENTIDAD_FIXTURE, signals: SIGNALS_VACIOS },
      mock
    );

    expect(result.que_pasa).toContain("BUCARAMANGA");
    expect(result.que_significa).toContain("orden");
  });

  it("devuelve que_pasa truncado si excede 800 caracteres", async () => {
    const textoLargo = "A".repeat(900);
    const mock = makeMockClient([
      `QUE PASÓ:\n${textoLargo}\n\nQUÉ SIGNIFICA:\n${textoLargo}`,
    ]);

    const result = await traducir(
      { entidad: ENTIDAD_FIXTURE, signals: SIGNALS_SOBRECOSTO },
      mock
    );

    expect(result.que_pasa.length).toBeLessThanOrEqual(800);
    expect(result.que_pasa).toEndWith("...");
  });

  it("devuelve que_significa truncado si excede 1000 caracteres", async () => {
    const queSignificaLargo = "B".repeat(1100);
    const mock = makeMockClient([`QUE PASÓ:\nok\n\nQUÉ SIGNIFICA:\n${queSignificaLargo}`]);

    const result = await traducir(
      { entidad: ENTIDAD_FIXTURE, signals: SIGNALS_SOBRECOSTO },
      mock
    );

    expect(result.que_significa.length).toBeLessThanOrEqual(1000);
  });

  it("usa modelo personalizado cuando se pasa", async () => {
    const mock = makeMockClient([
      `QUE PASÓ:\ntexto\n\nQUÉ SIGNIFICA:\ntexto`,
    ]);
    let usedModel = "";
    const trackingClient = new Proxy(mock, {
      get(target, prop, receiver) {
        if (prop === "messages") {
          return new Proxy(target.messages, {
            get(_t, meth) {
              if (meth === "create") {
                return (params: { model: string }) => {
                  usedModel = params.model;
                  return Reflect.get(_t, meth).call(_t, params);
                };
              }
              return Reflect.get(_t, meth).call(_t);
            },
          });
        }
        return Reflect.get(target, prop, receiver);
      },
    });

    await traducir({ entidad: ENTIDAD_FIXTURE, signals: SIGNALS_SOBRECOSTO }, trackingClient, "claude-haiku-4-5");
    expect(usedModel).toBe("claude-haiku-4-5");
  });

  it("parsea correctamente QUE PASÓ y QUÉ SIGNIFICA de respuesta con estructura", async () => {
    const mock = makeMockClient([
      `QUE PASÓ:
Tu alcaldia contrató directo a una empresa sin competencia.
El contrato C-001 vale 45 millones.
QUÉ SIGNIFICA:
Esto significa que tu plata pública se usó sin transparencia.
Puedes pedir explicaciones usando el derecho de petición.`,
    ]);

    const result = await traducir(
      { entidad: ENTIDAD_FIXTURE, signals: SIGNALS_SOBRECOSTO },
      mock
    );

    expect(result.que_pasa).toContain("directo");
    expect(result.que_significa).toContain("plata");
  });

  it("maneja múltiples señales sin fallar", async () => {
    const mock = makeMockClient([
      `QUE PASÓ:
Se detectaron objetos vagos en contratos y un contratista que aparece muchas veces.
QUÉ SIGNIFICA:
Los objetos vagos impiden saber exactamente qué se contrató.
El contratista repetido puede indicar un grupo que acapara los contratos.`,
    ]);

    const result = await traducir(
      { entidad: ENTIDAD_FIXTURE, signals: SIGNALS_MULTIPLES },
      mock
    );

    expect(result.que_pasa.length).toBeLessThanOrEqual(800);
    expect(result.que_significa.length).toBeLessThanOrEqual(1000);
  });
});