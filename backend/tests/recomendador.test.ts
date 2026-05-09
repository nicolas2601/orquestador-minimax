import { describe, it, expect } from "bun:test";
import { recomendar } from "../src/agents/recomendador.js";
import type { Entidad, Signal, ContratoResumido } from "../src/agents/types.js";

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
  } satisfies import("../src/agents/recomendador.js").ClaudeClient;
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

const CONTRATOS_EVIDENCIA: ContratoResumido[] = [
  {
    id_contrato: "C-001",
    objeto: "Prestación de servicios profesionales",
    modalidad: "Prestación de Servicios",
    tipo: "PS",
    valor: 45_000_000,
    proveedor: "SERVICIOS INTEGRALES SAS",
    departamento: "Santander",
  },
  {
    id_contrato: "C-002",
    objeto: "Apoyo a la gestión institucional",
    modalidad: "Contratación Directa",
    tipo: "CD",
    valor: 12_000_000,
    proveedor: "María López",
    departamento: "Santander",
  },
];

const SIGNALS_SOBRECOSTO: Signal[] = [
  {
    tipo: "sobrecosto",
    severidad: "alta",
    descripcion: "Precio 80% arriba del mercado",
    evidencia: { id_contrato: "C-001" },
  },
];

const SIGNALS_VACIAS: Signal[] = [];

// ─── Tests ───────────────────────────────────────────────────────────────────

describe("recomendador", () => {
  it("devuelve 3 acciones en orden de esfuerzo creciente", async () => {
    const mock = makeMockClient(["derecho de petición markdown"]);
    const result = await recomendar(
      { entidad: ENTIDAD_FIXTURE, signals: SIGNALS_SOBRECOSTO, contratos_evidencia: CONTRATOS_EVIDENCIA },
      mock
    );

    expect(result.que_podes_hacer).toHaveLength(3);
    expect(result.que_podes_hacer[0]!.esfuerzo).toBe("bajo");
    expect(result.que_podes_hacer[1]!.esfuerzo).toBe("medio");
    expect(result.que_podes_hacer[2]!.esfuerzo).toBe("alto");
    expect(result.que_podes_hacer[0]!.titulo).toContain("Derecho");
    expect(result.que_podes_hacer[1]!.titulo).toContain("Veeduria");
    expect(result.que_podes_hacer[2]!.titulo).toContain("Periodismo");
  });

  it("incluye markdown del derecho de petición cuando hay señales", async () => {
    const mock = makeMockClient([
      `# Derecho de petición
Al representante legal de la ALCALDÍA MUNICIPAL DE BUCARAMANGA

Yo, [TU NOMBRE], solicito información sobre los contratos C-001 y C-002.

1. ¿Cómo se seleccionó al contratista?
2. ¿Cuál era el precio de referencia?
3. ¿Quién approved la contratación?

Respuesta en 15 días hábiles según ley 1755/2015.`,
    ]);
    const result = await recomendar(
      { entidad: ENTIDAD_FIXTURE, signals: SIGNALS_SOBRECOSTO, contratos_evidencia: CONTRATOS_EVIDENCIA },
      mock
    );

    expect(result.derecho_peticion_md.length).toBeGreaterThan(0);
    expect(result.derecho_peticion_md).toContain("C-001");
    expect(result.derecho_peticion_md).toContain("C-002");
    expect(result.derecho_peticion_md).toContain("[TU NOMBRE]");
    expect(result.derecho_peticion_md).toContain("15 días");
  });

  it("devuelve solo derecho de petición cuando no hay señales", async () => {
    const mock = makeMockClient(["no se usa"]);
    const result = await recomendar(
      { entidad: ENTIDAD_FIXTURE, signals: SIGNALS_VACIAS, contratos_evidencia: CONTRATOS_EVIDENCIA },
      mock
    );

    expect(result.que_podes_hacer).toHaveLength(1);
    expect(result.que_podes_hacer[0]!.esfuerzo).toBe("bajo");
    expect(result.que_podes_hacer[0]!.titulo).toContain("Derecho");
    expect(result.derecho_peticion_md).toBe("");
  });

  it("las acciones incluyen descripción del esfuerzo", async () => {
    const mock = makeMockClient(["md"]);
    const result = await recomendar(
      { entidad: ENTIDAD_FIXTURE, signals: SIGNALS_SOBRECOSTO, contratos_evidencia: CONTRATOS_EVIDENCIA },
      mock
    );

    for (const accion of result.que_podes_hacer) {
      expect(accion.titulo.length).toBeGreaterThan(0);
      expect(accion.descripcion.length).toBeGreaterThan(0);
      expect(["bajo", "medio", "alto"]).toContain(accion.esfuerzo);
    }
  });

  it("pasa correctamente entidad, signals y contratos al modelo", async () => {
    let capturedContent = "";
    const capturingClient = {
      messages: {
        create(params: { messages: Array<{ content: string }> }) {
          capturedContent = params.messages[0]!.content as string;
          return Promise.resolve({
            content: [{ type: "text" as const, text: "md" }],
          });
        },
      },
    } satisfies import("../src/agents/recomendador.js").ClaudeClient;

    await recomendar(
      { entidad: ENTIDAD_FIXTURE, signals: SIGNALS_SOBRECOSTO, contratos_evidencia: CONTRATOS_EVIDENCIA },
      capturingClient
    );

    expect(capturedContent).toContain("BUCARAMANGA");
    expect(capturedContent).toContain("C-001");
    expect(capturedContent).toContain("C-002");
    expect(capturedContent).toContain("sobrecosto");
  });

  it("funciona con múltiples contratos de evidencia", async () => {
    const muchosContratos: ContratoResumido[] = [
      ...CONTRATOS_EVIDENCIA,
      { id_contrato: "C-003", objeto: "Obra pública", modalidad: "Licitación", tipo: "L", valor: 200_000_000, proveedor: "Constructora XYZ", departamento: "Santander" },
      { id_contrato: "C-004", objeto: "Suministros", modalidad: "Acuerdo Marco", tipo: "AM", valor: 50_000_000, proveedor: "Suministros SA", departamento: "Santander" },
    ];

    const mock = makeMockClient([
      `# Derecho de petición\n\nSolicito información sobre los contratos C-001, C-002, C-003 y C-004.`,
    ]);
    const result = await recomendar(
      { entidad: ENTIDAD_FIXTURE, signals: SIGNALS_SOBRECOSTO, contratos_evidencia: muchosContratos },
      mock
    );

    expect(result.derecho_peticion_md).toContain("C-001");
    expect(result.derecho_peticion_md).toContain("C-004");
  });
});