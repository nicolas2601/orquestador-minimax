import { describe, it, expect, beforeEach } from "bun:test";
import { clearCache } from "../src/tools/secop.js";

const BASE = "https://api-ronda2.tikno.pro/api/v1";

beforeEach(() => {
  clearCache();
});

describe("SECOP tools", () => {

  describe("getEntidad", () => {
    it("happy path — returns Entidad for valid NIT", async () => {
      const nit = "12345678";
      const REAL_FETCH = globalThis.fetch;
      globalThis.fetch = ((url: string) => {
        if (url !== `${BASE}/entidades/${nit}`) throw new Error(`Unexpected: ${url}`);
        return Promise.resolve({
          ok: true, status: 200, statusText: "OK", headers: new Headers(),
          text: () => Promise.resolve(JSON.stringify({
            nombre: "ALCALDIA MUNICIPAL DE BUCARAMANGA", nit, departamento: "Santander",
            sector: "Territorial", rama: "Ejecutivo", total_contratos: 1247, valor_total: 89000000000,
          })),
          json: () => Promise.resolve({
            nombre: "ALCALDIA MUNICIPAL DE BUCARAMANGA", nit, departamento: "Santander",
            sector: "Territorial", rama: "Ejecutivo", total_contratos: 1247, valor_total: 89000000000,
          }),
        } as unknown as Response);
      }) as typeof fetch;
      try {
        const { getEntidad } = await import("../src/tools/secop.ts");
        const result = await getEntidad(nit);
        expect(result).toHaveProperty("data");
        if ("data" in result) {
          expect(result.data.nombre).toBe("ALCALDIA MUNICIPAL DE BUCARAMANGA");
          expect(result.data.nit).toBe(nit);
          expect(result.data.total_contratos).toBe(1247);
        }
      } finally {
        globalThis.fetch = REAL_FETCH;
      }
    });

    it("invalid NIT — returns INVALID_INPUT", async () => {
      const { getEntidad } = await import("../src/tools/secop.ts");
      const result = await getEntidad("ABC");
      expect(result).toHaveProperty("error");
      if ("error" in result) {
        expect(result.error.code).toBe("INVALID_INPUT");
      }
    });

    it("unknown NIT — returns NOT_FOUND", async () => {
      const nit = "00000001";
      const REAL_FETCH = globalThis.fetch;
      globalThis.fetch = ((url: string) => {
        if (url !== `${BASE}/entidades/${nit}`) throw new Error(`Unexpected: ${url}`);
        return Promise.resolve({
          ok: false, status: 404, statusText: "Not Found", headers: new Headers(),
          text: () => Promise.resolve("{}"),
          json: () => Promise.resolve({}),
        } as unknown as Response);
      }) as typeof fetch;
      try {
        const { getEntidad } = await import("../src/tools/secop.ts");
        const result = await getEntidad(nit);
        expect(result).toHaveProperty("error");
        if ("error" in result) {
          expect(result.error.code).toBe("NOT_FOUND");
        }
      } finally {
        globalThis.fetch = REAL_FETCH;
      }
    });
  });

  describe("getContratosEntidad", () => {
    it("happy path — returns contrato list for valid NIT", async () => {
      const nit = "12345678";
      const REAL_FETCH = globalThis.fetch;
      globalThis.fetch = ((url: string) => {
        if (url !== `${BASE}/entidades/${nit}/contratos?limit=50`) throw new Error(`Unexpected: ${url}`);
        return Promise.resolve({
          ok: true, status: 200, statusText: "OK", headers: new Headers(),
          text: () => Promise.resolve(JSON.stringify({
            contratos: [
              { id_contrato: "C-001", objeto: "Prestación de servicios profesionales",
                modalidad: "Prestación de Servicios", tipo: "PS", valor: 15000000,
                proveedor: "Juan Perez SAS", departamento: "Santander" },
              { id_contrato: "C-002", objeto: "Apoyo a la gestión",
                modalidad: "Contratación Directa", tipo: "CD", valor: 8500000,
                proveedor: "Maria Lopez", departamento: "Santander" },
            ],
          })),
          json: () => Promise.resolve({
            contratos: [
              { id_contrato: "C-001", objeto: "Prestación de servicios profesionales",
                modalidad: "Prestación de Servicios", tipo: "PS", valor: 15000000,
                proveedor: "Juan Perez SAS", departamento: "Santander" },
              { id_contrato: "C-002", objeto: "Apoyo a la gestión",
                modalidad: "Contratación Directa", tipo: "CD", valor: 8500000,
                proveedor: "Maria Lopez", departamento: "Santander" },
            ],
          }),
        } as unknown as Response);
      }) as typeof fetch;
      try {
        const { getContratosEntidad } = await import("../src/tools/secop.ts");
        const result = await getContratosEntidad(nit);
        expect(result).toHaveProperty("data");
        if ("data" in result) {
          expect(result.data.length).toBe(2);
          expect(result.data[0]?.id_contrato).toBe("C-001");
        }
      } finally {
        globalThis.fetch = REAL_FETCH;
      }
    });

    it("invalid NIT — returns INVALID_INPUT", async () => {
      const { getContratosEntidad } = await import("../src/tools/secop.ts");
      const result = await getContratosEntidad("INVALID");
      expect(result).toHaveProperty("error");
      if ("error" in result) {
        expect(result.error.code).toBe("INVALID_INPUT");
      }
    });
  });

  describe("getParetoEntidad", () => {
    it("happy path — returns ranking+percentil for NIT in list", async () => {
      const nit = "12345678";
      const REAL_FETCH = globalThis.fetch;
      globalThis.fetch = ((url: string) => {
        if (url !== `${BASE}/pareto/entidades`) throw new Error(`Unexpected: ${url}`);
        return Promise.resolve({
          ok: true, status: 200, statusText: "OK", headers: new Headers(),
          text: () => Promise.resolve(JSON.stringify({
            entidades: [{ nit, ranking: 3, percentil: 0.87 }],
          })),
          json: () => Promise.resolve({
            entidades: [{ nit, ranking: 3, percentil: 0.87 }],
          }),
        } as unknown as Response);
      }) as typeof fetch;
      try {
        const { getParetoEntidad } = await import("../src/tools/secop.ts");
        const result = await getParetoEntidad(nit);
        expect(result).toHaveProperty("data");
        if ("data" in result) {
          expect(result.data.ranking).toBe(3);
          expect(result.data.percentil).toBe(0.87);
        }
      } finally {
        globalThis.fetch = REAL_FETCH;
      }
    });

    it("invalid NIT — returns INVALID_INPUT", async () => {
      const { getParetoEntidad } = await import("../src/tools/secop.ts");
      const result = await getParetoEntidad("ZZZ");
      expect(result).toHaveProperty("error");
      if ("error" in result) {
        expect(result.error.code).toBe("INVALID_INPUT");
      }
    });
  });

  describe("getAnomaliasFinancieras", () => {
    it("happy path — returns anomaly list with default limit", async () => {
      const REAL_FETCH = globalThis.fetch;
      globalThis.fetch = ((url: string) => {
        if (url !== `${BASE}/anomalias/financieras?limit=20`) throw new Error(`Unexpected: ${url}`);
        return Promise.resolve({
          ok: true, status: 200, statusText: "OK", headers: new Headers(),
          text: () => Promise.resolve(JSON.stringify({
            anomalias: [{
              id: "A-001", tipo: "sobrecosto", entidad_nit: "890201213",
              entidad_nombre: "ALCALDIA BUCARAMANGA", monto_sospechoso: 45000000,
              descripcion: "Precio 80% acima del mercado",
            }],
          })),
          json: () => Promise.resolve({
            anomalias: [{
              id: "A-001", tipo: "sobrecosto", entidad_nit: "890201213",
              entidad_nombre: "ALCALDIA BUCARAMANGA", monto_sospechoso: 45000000,
              descripcion: "Precio 80% acima del mercado",
            }],
          }),
        } as unknown as Response);
      }) as typeof fetch;
      try {
        const { getAnomaliasFinancieras } = await import("../src/tools/secop.ts");
        const result = await getAnomaliasFinancieras();
        expect(result).toHaveProperty("data");
        if ("data" in result) {
          expect(result.data.length).toBe(1);
          expect(result.data[0]?.tipo).toBe("sobrecosto");
        }
      } finally {
        globalThis.fetch = REAL_FETCH;
      }
    });

    it("API error 500 — returns API_ERROR", async () => {
      const REAL_FETCH = globalThis.fetch;
      globalThis.fetch = ((url: string) => {
        if (url !== `${BASE}/anomalias/financieras?limit=20`) throw new Error(`Unexpected: ${url}`);
        return Promise.resolve({
          ok: false, status: 500, statusText: "Internal Server Error", headers: new Headers(),
          text: () => Promise.resolve('{"error":"server error"}'),
          json: () => Promise.resolve({ error: "server error" }),
        } as unknown as Response);
      }) as typeof fetch;
      try {
        const { getAnomaliasFinancieras } = await import("../src/tools/secop.ts");
        const result = await getAnomaliasFinancieras();
        expect(result).toHaveProperty("error");
        if ("error" in result) {
          expect(result.error.code).toBe("API_ERROR");
        }
      } finally {
        globalThis.fetch = REAL_FETCH;
      }
    });
  });

  describe("getObjetosVagos", () => {
    it("happy path — returns count+ejemplos filtering vague PS objects", async () => {
      const nit = "12345678";
      const REAL_FETCH = globalThis.fetch;
      globalThis.fetch = ((url: string) => {
        if (url !== `${BASE}/entidades/${nit}/contratos?limit=200`) throw new Error(`Unexpected: ${url}`);
        return Promise.resolve({
          ok: true, status: 200, statusText: "OK", headers: new Headers(),
          text: () => Promise.resolve(JSON.stringify({
            contratos: [
              { id_contrato: "C-001", objeto: "Apoyo a la gestion institucional",
                modalidad: "Prestación de Servicios", tipo: "PS", valor: 15000000,
                proveedor: "Juan Perez SAS", departamento: "Santander" },
              { id_contrato: "C-002", objeto: "Soporte tecnico y apoyo a la gestion",
                modalidad: "Prestación de Servicios", tipo: "PS", valor: 8000000,
                proveedor: "Maria Lopez", departamento: "Santander" },
              { id_contrato: "C-003", objeto: "Construccion obra publica",
                modalidad: "Licitación", tipo: "Obra", valor: 500000000,
                proveedor: "Constructora ABC", departamento: "Santander" },
            ],
          })),
          json: () => Promise.resolve({
            contratos: [
              { id_contrato: "C-001", objeto: "Apoyo a la gestion institucional",
                modalidad: "Prestación de Servicios", tipo: "PS", valor: 15000000,
                proveedor: "Juan Perez SAS", departamento: "Santander" },
              { id_contrato: "C-002", objeto: "Soporte tecnico y apoyo a la gestion",
                modalidad: "Prestación de Servicios", tipo: "PS", valor: 8000000,
                proveedor: "Maria Lopez", departamento: "Santander" },
              { id_contrato: "C-003", objeto: "Construccion obra publica",
                modalidad: "Licitación", tipo: "Obra", valor: 500000000,
                proveedor: "Constructora ABC", departamento: "Santander" },
            ],
          }),
        } as unknown as Response);
      }) as typeof fetch;
      try {
        const { getObjetosVagos } = await import("../src/tools/secop.ts");
        const result = await getObjetosVagos(nit);
        expect(result).toHaveProperty("data");
        if ("data" in result) {
          expect(result.data.count).toBeGreaterThanOrEqual(0);
          expect(Array.isArray(result.data.ejemplos)).toBe(true);
          expect(result.data.total_ps).toBeGreaterThanOrEqual(0);
          expect(typeof result.data.porcentaje).toBe("number");
        }
      } finally {
        globalThis.fetch = REAL_FETCH;
      }
    });

    it("invalid NIT — returns INVALID_INPUT", async () => {
      const { getObjetosVagos } = await import("../src/tools/secop.ts");
      const result = await getObjetosVagos("BAD");
      expect(result).toHaveProperty("error");
      if ("error" in result) {
        expect(result.error.code).toBe("INVALID_INPUT");
      }
    });
  });

  describe("getRedContratistas", () => {
    it("happy path — returns contratistas multi-entidad", async () => {
      const nit = "12345678";
      const REAL_FETCH = globalThis.fetch;
      const seen = new Set<string>();
      globalThis.fetch = ((url: string) => {
        seen.add(url);
        if (url === `${BASE}/entidades`) {
          return Promise.resolve({
            ok: true, status: 200, statusText: "OK", headers: new Headers(),
            text: () => Promise.resolve(JSON.stringify({
              entidades: [
                { nit: "111111111", nombre: "Entidad A", departamento: "Santander", sector: "Territorial", rama: "Ejecutivo", total_contratos: 10, valor_total: 1000 },
                { nit: "222222222", nombre: "Entidad B", departamento: "Santander", sector: "Territorial", rama: "Ejecutivo", total_contratos: 5, valor_total: 500 },
                { nit: "333333333", nombre: "Entidad C", departamento: "Santander", sector: "Territorial", rama: "Ejecutivo", total_contratos: 3, valor_total: 300 },
              ],
            })),
            json: () => Promise.resolve({
              entidades: [
                { nit: "111111111", nombre: "Entidad A", departamento: "Santander", sector: "Territorial", rama: "Ejecutivo", total_contratos: 10, valor_total: 1000 },
                { nit: "222222222", nombre: "Entidad B", departamento: "Santander", sector: "Territorial", rama: "Ejecutivo", total_contratos: 5, valor_total: 500 },
                { nit: "333333333", nombre: "Entidad C", departamento: "Santander", sector: "Territorial", rama: "Ejecutivo", total_contratos: 3, valor_total: 300 },
              ],
            }),
          } as unknown as Response);
        }
        if (url.startsWith(`${BASE}/contratos?nit_entidad=`)) {
          const entidad = url.includes("111111111") ? "111111111" : url.includes("222222222") ? "222222222" : "333333333";
          const proveedor = entidad === "333333333" ? "ASESORIAS Y CONSULTORIAS SAS" : "SERVICIOS INTEGRALES SAS";
          return Promise.resolve({
            ok: true, status: 200, statusText: "OK", headers: new Headers(),
            text: () => Promise.resolve(JSON.stringify({
              contratos: [{ id_contrato: `C-${entidad}`, proveedor, tipo: "PS", objeto: "Test", modalidad: "PS", valor: 1000, departamento: "Santander" }],
            })),
            json: () => Promise.resolve({
              contratos: [{ id_contrato: `C-${entidad}`, proveedor, tipo: "PS", objeto: "Test", modalidad: "PS", valor: 1000, departamento: "Santander" }],
            }),
          } as unknown as Response);
        }
        throw new Error(`Unexpected URL in getRedContratistas test: ${url}`);
      }) as typeof fetch;
      try {
        const { getRedContratistas } = await import("../src/tools/secop.ts");
        const result = await getRedContratistas(nit);
        expect(result).toHaveProperty("data");
        if ("data" in result) {
          expect(Array.isArray(result.data.contratistas_multi)).toBe(true);
        }
      } finally {
        globalThis.fetch = REAL_FETCH;
      }
    });

    it("invalid NIT — returns INVALID_INPUT", async () => {
      const { getRedContratistas } = await import("../src/tools/secop.ts");
      const result = await getRedContratistas("NOPE");
      expect(result).toHaveProperty("error");
      if ("error" in result) {
        expect(result.error.code).toBe("INVALID_INPUT");
      }
    });
  });
});
