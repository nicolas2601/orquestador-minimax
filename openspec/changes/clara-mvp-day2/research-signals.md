# Investigación: red flags adicionales para CLARA

> **Owner**: research-agent · **Fecha**: 2026-05-09 · **Status**: input para Day 2 implementation
> **Objetivo**: extender el catálogo de 3 señales del MVP (S-1 vago, S-2 multi-entidad, S-3 sobrecostos vecinos) con red flags adicionales fundamentados en literatura y casos colombianos reales. NO inventamos: cada señal cita caso/framework de origen.

---

## 1. Marco metodológico

| Framework / Fuente | Año | # indicadores | Foco | Aplicabilidad SECOP |
|---|---|---|---|---|
| **Open Contracting Partnership — Red Flags Guide** (OCP) | 2024 | 72 (v2024) / 36 (v2016) | Datos OCDS, ciclo completo procurement | **Alta** — SECOP II sigue OCDS |
| **OCP Cardinal** (open-source library) | 2024 | ~30 calculables | Cálculo automatizado red flags | Alta — librerías replicables |
| **Banco Mundial — GRAS / Warning Signs Guide** | 2010, 2019 | 10 top + 60 GRAS | Procurement bank-financed projects | Media — mapeable a SECOP |
| **OECD Public Integrity Indicators** | 2026 | 40+ países benchmark | Government resilience corruption | Media — meta-nivel |
| **OECD Anti-Corruption & Integrity Outlook** | 2026 | Single-bidder + 8 dimensiones | Procurement integrity | Alta — single bidding aplicable directo |
| **Fedesarrollo / IMCO — Índice riesgo corrupción Colombia** | 2019 | 43 (16 competencia + 15 transparencia + 12 anomalías) | Ad-hoc Colombia | **Muy alta** — calibrado a SECOP |
| **Transparencia por Colombia — Recomendaciones contratación** | 2022-2024 | 22 banderas + ITEP | Riesgos contractuales territoriales | Alta — caso colombiano puro |
| **VigIA (Tic Tank U. Rosario + CAF + Veeduría Bogotá)** | 2020-2024 | ML model SECOP | Predicción riesgo por contrato | Muy alta — open-source, sirve de baseline |
| **Gallego, Rivero, Martínez 2020 — "Preventing rather than punishing"** | 2020 | ML sobre 2M+ contratos SECOP | Early-warning malfeasance | Muy alta — paper peer-reviewed |
| **Fiscalía — Tipologías de Corrupción Tomo III** | 2018 | 12 tipologías | Manuales penales | Alta — criterios judiciales |

**Fuentes**: OCP Red Flags PDF (`open-contracting.org/wp-content/uploads/2024/12/OCP2024-RedFlagProcurement-1.pdf`), Banco Mundial Warning Signs (`documents1.worldbank.org/curated/en/223241573576857116`), Fedesarrollo IMCO (`redanticorrupcion.com/wp-content/uploads/2019/07/FEDESARROLLO_CPBD.pdf`), VigIA (Diálogo Político 2025), paper Gallego et al. (PMC7368425).

---

## 2. Señales candidatas (S-4 a S-15)

> **Notación de costo**: 🟢 implementable HOY con la API estable · 🟡 post-hackatón, requiere queries nuevas pero datos existen · 🔴 requiere ingesta de fuente externa (RUES, DANE, lista de funcionarios).

### S-4 — Pluralidad de oferentes baja (single bidder)

- **Definición**: contratos de modalidad `Licitación pública` o `Selección abreviada` adjudicados con **1 solo oferente** (o ≤2 en licitación pública).
- **Query**: si el dataset trae `numero_de_oferentes` (o equivalente) → `WHERE modalidad ILIKE '%licitaci%' AND numero_de_oferentes <= 1`. Si no, fallback con `htps_proceso` para cruzar con SECOP II API original.
- **Datos**: ⚠️ No verificable en `contratos_2025` con las 9 columnas indexadas conocidas. **Requiere columna nueva** o cruce con SECOP II API por `id_proceso`.
- **Caso**: Odebrecht/Ruta del Sol II (2010) — la SIC sancionó con $295 mil millones por **acuerdo anticompetitivo** que garantizó la adjudicación; en la práctica fue un proceso simulado de pluralidad (Superindustria, 2017).
- **Threshold**:
  - `alta` si %single_bidder de la entidad > 30% en licitaciones del año
  - `media` si 10–30%
- **Costo**: 🟡 (post-MVP, depende de columna no indexada o API externa)

### S-5 — Fraccionamiento de contratos (contract splitting)

- **Definición**: mismo `documento_proveedor` + misma `entidad` + mismo `objeto` (similar texto) + fechas separadas <30 días + cada uno por debajo del umbral de mínima cuantía (≈$30M COP en 2025).
- **Query**:
  ```sql
  SELECT documento_proveedor, nit_entidad,
         COUNT(*) AS n,
         SUM(valor_del_contrato) AS valor_total,
         array_agg(id_contrato) AS ids
  FROM contratos_2025
  WHERE valor_del_contrato < 30000000
    AND fecha_firma >= NOW() - INTERVAL '90 days'
  GROUP BY documento_proveedor, nit_entidad,
           similarity(objeto_del_contrato, ...) -- pg_trgm
  HAVING COUNT(*) >= 3 AND SUM(valor_del_contrato) >= 90000000;
  ```
- **Datos**: ✅ Disponible en `contratos_2025` (columnas `documento_proveedor`, `nit_entidad`, `valor_del_contrato`, `fecha_firma`, `objeto_del_contrato` con índice GIN).
- **Caso**: el Estatuto Anticorrupción (Ley 1474/2011) tipifica el fraccionamiento; Colombia Compra Eficiente concepto C-122 de 2024 confirma nulidad absoluta del contrato (art. 44–45 Ley 80). Casos en sectores municipales: alcaldías que pasan de licitación a 5 minimas cuantías. Fuente: Francisco Fajardo Abogados, ANCP-CCE.
- **Threshold**:
  - `alta`: ≥3 contratos misma combinación, suma > umbral mínima cuantía
  - `media`: 2 contratos misma combinación, suma cercana al umbral
- **Costo**: 🟢 **HOY MVP** (extensión natural del Auditor Entidad)

### S-6 — Adendas que incrementan valor original

- **Definición**: contrato con `valor_actual > valor_inicial * 1.30` (sobrecosto vía adiciones >30%) o `valor_actual > valor_inicial * 1.50` (ilegal por art. 40 Ley 80, max 50%).
- **Query**: si existen columnas `valor_inicial` y `valor_actual` (o `valor_total`) → diff porcentual; si no, requiere endpoint adicional o JOIN con tabla de adendas.
- **Datos**: ⚠️ **Requiere verificar columnas**. SECOP II histórico expone `valor_del_contrato` pero no siempre el inicial vs actual en el mismo registro.
- **Caso real fuerte**:
  - **Odebrecht / Ruta del Sol II**: Fiscalía documentó **5 adendas** sin estudios técnicos sólidos; Estado pagó >$3 billones para terminación anticipada (Fiscalía Caso Odebrecht).
  - **Reficar**: 18% de los 2.460 contratos tuvieron sobrecostos >100% del valor inicial; refinería pasó de $3.777M USD a $8.016M USD presupuestado (Razón Pública, Semana).
- **Threshold**:
  - `alta`: incremento > 50% (ilegal)
  - `media`: incremento 30–50%
- **Costo**: 🟡 (post-MVP — depende de columna disponible; alternativa: scrapear endpoint `/contratos/{id}/historial`)

### S-7 — Plazo entre publicación y cierre extremadamente corto

- **Definición**: para `Licitación pública`, `dias_habiles(fecha_apertura, fecha_cierre) < 5`. Para `Selección abreviada`, `< 3 días`. Indica favoritismo (sospechas de pliegos con destinatario).
- **Query**: requiere `fecha_publicacion_proceso` + `fecha_cierre_proceso`. Si no están en `contratos_2025`, usar SECOP II API original (`secop.gov.co/dataset/proceso`).
- **Datos**: ⚠️ Solo si dataset incluye fechas del proceso (no solo del contrato firmado).
- **Caso**: documentado por OCP como uno de los TOP 5 red flags más predictivos. Banco Mundial Warning Signs (2019) cita "abnormally short tender periods" como bandera #2.
- **Threshold**:
  - `alta`: < 3 días hábiles
  - `media`: 3–5 días hábiles
- **Costo**: 🔴 (requiere fuente externa o columna no documentada en snapshot)

### S-8 — Urgencia manifiesta no justificada (proxy)

- **Definición**: contratos con `modalidad = 'Contratación directa'` y `justificacion_modalidad` contiene "urgencia manifiesta" Y la entidad tiene >5 contratos similares con la misma justificación en 90 días (= no es urgente, es patrón).
- **Query**:
  ```sql
  SELECT nit_entidad, COUNT(*) AS n
  FROM contratos_2025
  WHERE modalidad ILIKE '%contrataci%n directa%'
    AND (justificacion ILIKE '%urgencia manifiesta%'
         OR objeto_del_contrato ILIKE '%urgencia%')
    AND fecha_firma >= NOW() - INTERVAL '90 days'
  GROUP BY nit_entidad
  HAVING COUNT(*) >= 5;
  ```
- **Datos**: depende de si `justificacion_modalidad` existe en el snapshot. `objeto_del_contrato` sí está indexado (GIN tsvector spanish).
- **Caso**:
  - **UNGRD / Carrotanques Guajira (2024)**: $46,8 mil millones desviados; contratación directa por "régimen especial" art. 66 Ley 1523/2012 (emergencia agua). Sobreprecios de $14,1 mil millones admitidos por contratista (Infobae, Transparencia Colombia).
  - **Contraloría 2023-2024**: alertó 6.292 contratos directos por >$2 billones tras Ley de Garantías sin justificación clara (BluRadio).
- **Threshold**:
  - `alta`: ≥5 urgencias manifiestas en 90 días misma entidad
  - `media`: 2–4
- **Costo**: 🟢 **HOY MVP** (con `objeto_del_contrato` GIN ya existente; aproximación heurística)

### S-9 — Anticipo > 30% sin garantías (proxy "pagado adelantado")

- **Definición**: contratos con `valor_anticipo / valor_del_contrato > 0.30` (umbral conservador; >50% es severo y top 0.08% de la BD).
- **Query**: el endpoint `/api/v1/ambiental/anticipos` ya devuelve "anticipos sospechosos" → se puede reutilizar. Validar columna `valor_de_pago_adelantado` o equivalente.
- **Datos**: ✅ Confirmado por endpoint existente (`/api/v1/ambiental/anticipos`).
- **Caso pesado**:
  - **Centros Poblados / MinTIC (2021)**: $70.243 millones de anticipo entregados con garantías bancarias FALSAS de Banco Itaú; el contratista nunca conectó las escuelas. Procuraduría pidió reintegro inmediato (Wikipedia, El Tiempo, Transparencia Colombia case study).
  - **Carrusel Bogotá (2010)**: Nule Group cobró 10% anticipo + 8% de comisión a políticos = sin plata para iniciar la obra (Semana, El Tiempo "diez años del gran robo").
- **Threshold**:
  - `alta`: anticipo > 50% (top 0.08%)
  - `media`: 30–50%
- **Costo**: 🟢 **HOY MVP** (endpoint listo)

### S-10 — Concentración temporal en diciembre (fin año fiscal)

- **Definición**: % de contratos firmados en diciembre por entidad >> media nacional. Patrón de "ejecución desesperada" antes de cierre fiscal o Ley de Garantías.
- **Query**:
  ```sql
  SELECT nit_entidad,
         COUNT(*) FILTER (WHERE EXTRACT(MONTH FROM fecha_firma) = 12)::float / COUNT(*) AS pct_dic
  FROM contratos_2025
  GROUP BY nit_entidad
  HAVING COUNT(*) >= 20;
  ```
- **Datos**: ✅ disponible (`fecha_firma` indexada).
- **Caso**: rezago presupuestal Colombia 2024 = $62,7 billones (récord histórico). Contraloría puso lupa a $9 billones firmados antes de Ley de Garantías Electorales (El Colombiano, 2025).
- **Threshold**:
  - `alta`: >40% contratos de la entidad firmados en dic (vs media nacional ~12%)
  - `media`: 25–40%
- **Costo**: 🟢 **HOY MVP** (1 query agregada)

### S-11 — Modalidad Contratación Directa por encima del promedio nacional

- **Definición**: % de contratos en `Contratación Directa` por entidad > p75 nacional + 1 desviación estándar. Día 1 ya documentó que el 79% nacional es directa, pero hay entidades con 95%+.
- **Query**: agregación por `nit_entidad`, `modalidad`. Endpoint existente `/api/v1/modalidades/{modalidad}/contratos` ya cubre el listado.
- **Datos**: ✅ disponible y ya servido por API.
- **Caso**: Fedesarrollo (2019) lo lista como indicador #1 de "falta de competencia" (16 indicadores). OCDE 2026 lo confirma como TOP signal global.
- **Threshold**:
  - `alta`: >90% directa
  - `media`: 80–90%
- **Costo**: 🟢 **HOY MVP** (variante del S-3 actual o adaptación del Auditor Modalidad post-hackatón)

### S-12 — Contratista sin RUP (Registro Único de Proponentes)

- **Definición**: el `documento_proveedor` no aparece en RUP de Cámara de Comercio. Indica falta de experiencia previa o acreditación. Excepción legal: contratación directa, mínima cuantía y servicios de salud no exigen RUP (Ley 1150/2007).
- **Query**: requiere JOIN externo con API de RUES/CCB. Heurística inicial: contratistas que aparecen por **primera vez** en SECOP en últimos 90 días (proxy "nuevo en el sistema").
- **Datos**: ⚠️ requiere fuente externa (RUES o CCB). Heurística temporal: posible con `MIN(fecha_firma) GROUP BY documento_proveedor`.
- **Caso**: Centros Poblados — la Unión Temporal era una constitución reciente sin track record; no fue verificada por MinTIC ni firma externa contratada (caso Abudinen, Wikipedia).
- **Threshold**:
  - `alta`: contratista nuevo + valor > $500M
  - `media`: contratista nuevo + valor entre $100M y $500M
- **Costo**: 🟡 (heurística temporal HOY; cruce RUES post-hackatón)

### S-13 — Geografía sospechosa: contratista de departamento distinto al de ejecución

- **Definición**: contratos donde `departamento_contratista != departamento_ejecucion` y la distancia geográfica es alta (ej. Vichada contratado por empresa de Cundinamarca para servicios locales).
- **Query**: requiere ambos campos de departamento. `contratos_2025` tiene `departamento` indexado, pero falta confirmar si es de ejecución o del contratista.
- **Datos**: ⚠️ depende de columnas en snapshot. Si solo hay un `departamento`, no es viable directo.
- **Caso**: VigIA (U. Rosario) lo cita como feature relevante en su modelo ML para Bogotá. OCP lo lista como red flag #34 ("supplier concentration in non-local jurisdictions").
- **Threshold**:
  - `alta`: contratista de dept distinto Y servicios locales (limpieza, alimentación, transporte municipal)
  - `media`: contratista de dept distinto sin servicios locales
- **Costo**: 🟡 (post-MVP — depende de columna)

### S-14 — Representante legal con presencia en múltiples sociedades adjudicatarias

- **Definición**: misma persona natural figura como `representante_legal` o `accionista` en N empresas distintas que ganan contratos. Patrón de testaferrato.
- **Query**: requiere columna `representante_legal` (o cruce con RUES). Si existe, GROUP BY `representante_legal HAVING COUNT(DISTINCT documento_proveedor) >= 3`.
- **Datos**: 🔴 No hay evidencia de columna `representante_legal` en snapshot 2026-05-06. Requiere RUES.
- **Caso**:
  - **Carrusel Bogotá**: Emilio Tapia + Julio Gómez controlaban red de constructoras que ganaban en cascada (Semana "Las 15 confesiones del Carrusel").
  - GRAS Banco Mundial detectó >450 casos de "strawmen" (testaferros) en piloto.
- **Threshold**:
  - `alta`: 3+ empresas con mismo rep legal Y alguna con valor >$500M
  - `media`: 2 empresas con mismo rep legal
- **Costo**: 🔴 (requiere ingesta RUES)

### S-15 — Estado del contrato anómalo: `Liquidado` en plazo muy corto

- **Definición**: contratos cuyo `estado = 'Liquidado'` con duración real (`fecha_firma → fecha_liquidacion`) significativamente menor que el plazo pactado. Indica posible terminación anticipada por incumplimiento o duplicidad.
- **Query**: requiere `fecha_liquidacion` o `estado` con timestamp. Si solo hay `estado` actual, comparar con duración promedio del tipo de contrato.
- **Datos**: ⚠️ `estado` indexado pero falta confirmar timestamps.
- **Caso**: Centros Poblados — el contrato fue declarado caducado en agosto 2021, 8 meses después del giro del anticipo, sin entregas ejecutadas (El Universal).
- **Threshold**:
  - `alta`: duración real < 30% del plazo pactado
  - `media`: 30–60% del plazo
- **Costo**: 🟡 (post-MVP — depende de columnas de plazo)

---

## 3. Comparación con las 3 señales actuales del MVP

| Señal MVP | Captura literatura | Gap detectado |
|---|---|---|
| **S-1 Objeto vago** | ✅ Cubre "ambigüedad de objeto" (Fedesarrollo dim. 3) y "vague specifications" (Banco Mundial Warning #6) | No detecta objetos detallados pero ficticios; falta correlación con tipo de contrato (S-10 OCP) |
| **S-2 Multi-entidad** | ✅ Cubre "supplier concentration" (OCP red flag #1) y "captura de mercado" (IMCO/Fedesarrollo) | No detecta concentración a través de testaferros (necesita S-14); las cooperativas son falsos positivos legítimos (Day 1: Cooperativa Integral CTA en 47 entidades) |
| **S-3 Sobrecostos vecinos** | ✅ Cubre "price overrun vs benchmark" (Banco Mundial Top 10) | No considera diferencias de complejidad/urgencia (caveat documentado en `que_significa`); no detecta sobrecostos vía adendas (necesita S-6) |

**Huecos principales**:

1. **Single bidder (S-4)**: el indicador #1 global de OCDE/Banco Mundial **NO está** en el MVP.
2. **Anticipo alto (S-9)**: caso emblemático Colombia (Centros Poblados) **NO está** — y el endpoint ya existe.
3. **Fraccionamiento (S-5)**: práctica documentada por Ley 1474/2011 **NO está** — pero los datos sí.
4. **Concentración diciembre (S-10)**: patrón sistémico colombiano — **NO está** — query trivial.

> **Recomendación crítica**: añadir S-9 (anticipo) HOY si queda tiempo. Es la señal con mayor "wow factor" en pitch (Centros Poblados está fresco en memoria pública 2021).

---

## 4. Recomendación priorizada para Day 2 (HOY)

> Top 3 señales viables en **<2 horas** sumando al MVP, con la API estable y sin agregar dependencias externas.

### Prioridad 1 — S-9 Anticipo > 30% del valor

- **Endpoint ya existe**: `GET /api/v1/ambiental/anticipos`
- **Pseudocódigo Tool wrapper** (≈15 LOC):
  ```ts
  async function getAnticiposSospechosos(nit: string): Promise<Result<Anticipo[], ApiError>> {
    const url = `${API_BASE}/api/v1/ambiental/anticipos?nit=${nit}`;
    const r = await safeFetch(url);
    return r.ok
      ? { ok: true, value: AnticiposSchema.parse(await r.value.json()) }
      : { ok: false, error: r.error };
  }
  ```
- **Integración en Analizador**: añadir campo `getAnticiposSospechosos` a `runAnalizador`, output al `Aggregator` con peso 20.
- **LOC totales**: ~50 (tool + schema Zod + integración + test).

### Prioridad 2 — S-10 Concentración diciembre

- **Query nueva** (no requiere endpoint nuevo, viable en SQL directo si se agrega endpoint, o cálculo en cliente con `/api/v1/entidades/{nit}`):
  ```sql
  SELECT
    EXTRACT(MONTH FROM fecha_firma) AS mes,
    COUNT(*) FILTER (WHERE EXTRACT(MONTH FROM fecha_firma) = 12)::float
      / NULLIF(COUNT(*), 0) AS pct_dic,
    COUNT(*) AS total
  FROM contratos_2025
  WHERE nit_entidad = $1
  GROUP BY EXTRACT(MONTH FROM fecha_firma)
  ORDER BY mes;
  ```
- **Cálculo cliente alternativo**: si `/api/v1/entidades/{nit}` ya devuelve la lista de contratos, se computa en TS con `Date#getMonth()`.
- **Integración**: nueva señal en Analizador `concentracion_diciembre`. Severity `alta` si `pct_dic > 0.4`, `media` si `0.25–0.4`.
- **LOC totales**: ~40 (sin nuevo endpoint, todo en cliente).

### Prioridad 3 — S-5 Fraccionamiento (heurística simple)

- **Endpoint disponible**: `/api/v1/entidades/{nit}` devuelve contratos. Cálculo cliente.
- **Pseudocódigo**:
  ```ts
  function detectFraccionamiento(contratos: Contrato[]): FraccionamientoResult {
    const minimaCuantia = 30_000_000; // 2025
    const grupos = groupBy(contratos, c =>
      `${c.documento_proveedor}|${normalize(c.objeto_del_contrato).slice(0, 50)}`
    );
    return Object.values(grupos)
      .filter(g => g.length >= 3)
      .filter(g => g.every(c => c.valor_del_contrato < minimaCuantia))
      .filter(g => sum(g, c => c.valor_del_contrato) >= minimaCuantia * 3)
      .map(g => ({ proveedor: g[0].documento_proveedor, count: g.length, suma: sum(...) }));
  }
  ```
- **Integración**: nueva señal `fraccionamiento` en Analizador, peso 15.
- **LOC totales**: ~70 (incluye `groupBy`, `normalize`, tests).

> **Nota crítica para Nicolás**: las 3 señales se pueden agregar al Analizador sin tocar el Aggregator si éste ya soporta señales dinámicas. Si no, es 1 línea por señal en el switch del peso.

---

## 5. Roadmap post-MVP (Day 3+ → v1.0)

| Sprint | Señales objetivo | Prerequisitos |
|---|---|---|
| **Sprint 1 (semana 1)** | S-4 Single bidder, S-6 Adendas | Ingesta de columnas SECOP II API extendidas (`numero_oferentes`, `valor_inicial`) |
| **Sprint 2 (semana 2)** | S-7 Plazo corto, S-8 Urgencia manifiesta refinada | Cruce con `secop.gov.co/dataset/proceso` para fechas pre-firma |
| **Sprint 3 (semana 3)** | S-12 Sin RUP, S-14 Rep legal compartido | Ingesta RUES (Confecámaras) + matching nombres/cédulas |
| **Sprint 4 (semana 4)** | S-13 Geografía, S-15 Liquidación anómala | Verificación columnas + enriquecimiento DANE |
| **Sprint 5+ (mes 2)** | Modelo ML estilo VigIA con TODAS las señales | Dataset etiquetado N≥500 + train/test split |

**Métricas v1.0**:
- 12+ señales activas
- TPR global ≥ 0.75 sobre dataset N=100 etiquetado por equipo + Veeduría Bucaramanga
- FPR ≤ 0.15
- Latencia p99 < 5s con cache distribuido

---

## 6. Citas

### Frameworks internacionales
- Open Contracting Partnership — Red Flags in Public Procurement (2024): https://www.open-contracting.org/wp-content/uploads/2024/12/OCP2024-RedFlagProcurement-1.pdf
- OCP Cardinal (open-source): https://www.open-contracting.org/2024/06/12/cardinal-an-open-source-library-to-calculate-public-procurement-red-flags/
- Banco Mundial — Warning Signs of Fraud and Corruption in Procurement: https://documents1.worldbank.org/curated/en/223241573576857116/pdf/Warning-Signs-of-Fraud-and-Corruption-in-Procurement.pdf
- Banco Mundial — Data analytics against corruption (blog): https://blogs.worldbank.org/en/governance/data-analytics-against-corruption--advancing-accountability-in-p
- OECD — Anti-Corruption and Integrity Outlook 2026 (Integrity in public procurement): https://www.oecd.org/en/publications/anti-corruption-and-integrity-outlook-2026_16708b78-en/full-report/component-14.html
- OECD — Public Integrity Indicators: https://oecd-public-integrity-indicators.org/
- OECD — Integrity in Public Procurement Good Practice A to Z (2007): https://www.oecd.org/content/dam/oecd/en/publications/reports/2007/04/integrity-in-public-procurement_g1gh7e20/9789264027510-en.pdf

### Colombia — frameworks y normativa
- Fedesarrollo / IMCO — Índice riesgo corrupción compra pública (2019): https://redanticorrupcion.com/wp-content/uploads/2019/07/FEDESARROLLO_CPBD.pdf
- Fedesarrollo — Mirada a alertas de riesgo corrupción IMCO Colombia: https://www.repository.fedesarrollo.org.co/handle/11445/3930
- Transparencia por Colombia — Recomendaciones contratación pública: https://transparenciacolombia.org.co/recomendaciones-para-evitar-riesgos-de-corrupcion-en-la-contratacion-publica-y-facilitar-ejercicios-ciudadanos/
- ANCP-CCE C-122 de 2024 (mínima cuantía y fraccionamiento): https://relatoria.colombiacompra.gov.co/conceptos/c-122-de-2024/
- ANCP-CCE C-466 de 2024 (adiciones contractuales): https://relatoria.colombiacompra.gov.co/conceptos/c-466-de-2024/
- Corte Suprema — adición no podrá superar 50% del valor inicial: https://cortesuprema.gov.co/tope-maximo-no-podra-superar-el-cincuenta-por-ciento-50-de-su-valor-inicial/

### Casos colombianos validadores
- Carrusel de la Contratación (Wikipedia): https://es.wikipedia.org/wiki/Carrusel_de_la_contrataci%C3%B3n
- Carrusel — Las 15 confesiones (Semana): https://www.semana.com/pais/articulo/las-confesiones-del-carrusel-contratacion/188288/
- Carrusel — diez años del gran robo (El Tiempo): https://www.eltiempo.com/bogota/carrusel-de-la-contratacion-diez-anos-del-gran-robo-a-bogota-549012
- Caso Centros Poblados (Wikipedia): https://es.wikipedia.org/wiki/Caso_Centros_Poblados
- Centros Poblados — case study (Transparencia Colombia): https://transparenciacolombia.org.co/wp-content/uploads/2022/09/CENTROS-POBLADOS-estudio-de-caso.pdf
- Centros Poblados — Procuraduría reintegro (Semana): https://www.semana.com/nacion/articulo/procuraduria-pide-que-centros-poblados-devuelva-de-inmediato-los-70000-millones-del-anticipo-de-mintic/202110/
- Odebrecht / Ruta del Sol II — Fiscalía cronología: https://www.fiscalia.gov.co/colombia/caso-odebrecht/
- Odebrecht — sanción SIC $295 mil millones: https://www.sic.gov.co/slider/superindustria-impone-sanciones-por-295-mil-millones-en-contra-de-odebrecht-y-otros
- Odebrecht — Ruta del Sol II Estado pagó >$3 billones (Infobae): https://www.infobae.com/colombia/2024/01/26/caso-odebrecht-esta-es-la-billonada-que-ha-pagado-el-estado-por-la-ruta-del-sol-ii/
- Reficar — sobrecostos historia (Semana): https://www.semana.com/nacion/articulo/sobrecostos-en-reficar-historia-de-incompetencia-e-improvisacion/460462/
- Reficar — desfalco e impunidad (Razón Pública): https://razonpublica.com/reficar-el-desfalco-donde-triunfo-la-impunidad/
- Hidroituango — Fiscalía juicio EPM (El Tiempo): https://www.eltiempo.com/justicia/investigacion/exclusivo-fiscalia-llevara-a-juicio-a-altos-funcionarios-de-epm-y-contratistas-por-catastrofe-ambiental-del-proyecto-hidroituango-3550844
- UNGRD / Carrotanques Guajira (Infobae): https://www.infobae.com/colombia/2024/06/04/contraloria-general-encontro-anomalias-en-la-ungrd-por-5-billones-en-contratos-dudosos/
- UNGRD — Transparencia Colombia: https://transparenciacolombia.org.co/ungrd/
- Contraloría — $2 billones contratación directa post Ley Garantías (BluRadio): https://www.bluradio.com/nacion/contraloria-hubo-2-billones-en-contratacion-directa-tras-entrada-en-vigor-de-ley-de-garantias-rg10
- Rezago presupuestal $62,7 billones 2024 (El Colombiano): https://www.elcolombiano.com/negocios/caja-nacion-minimo-historico-crisis-fiscal-deuda-ingresos-gastos-colombia-2025-AJ31920819

### Académicos y ML
- Gallego, Rivero, Martínez (2020) — "Preventing rather than punishing: An early warning model of malfeasance in public procurement", PMC: https://pmc.ncbi.nlm.nih.gov/articles/PMC7368425/
- VigIA — Tic Tank Universidad del Rosario + CAF + Veeduría Bogotá (Diálogo Político 2025): https://dialogopolitico.org/special-edition-2025-artificial-democracy/the-fight-against-corruption-from-a-new-technological-paradigm/
- Characterization and analysis of errors in cost overrun ML (Academia.edu): https://www.academia.edu/100922854/Characterization_and_analysis_of_errors_in_the_value_and_cost_overrun_of_public_contracts_in_Colombia_using_machine_learning_algorithms
- Guía RICG — Identificación de riesgos de corrupción usando ciencia de datos (2021): https://ricg.org/wp-content/uploads/2021/12/Guia-para-la-identificacion-de-riesgos-de-corrupcion-en-CP-utilizando-la-ciencia-de-datos.pdf
- Diagnóstico subregional sistema compra pública RICG (2021): https://ricg.org/wp-content/uploads/2022/10/Diagnostico-subregional-de-los-datos-del-sistema-de-compra-y-contratacion-publica.pdf
- Corruption red flags Italian tenders (EPJ Data Science 2022): https://link.springer.com/article/10.1140/epjds/s13688-022-00325-x

### Fuentes legales / análisis técnico
- Ley 80 de 1993 (Estatuto General Contratación): https://www.alcaldiabogota.gov.co/sisjur/normas/Norma1.jsp?i=304
- Ley 1474 de 2011 (Estatuto Anticorrupción) — citado en ANCP-CCE C-122/2024
- Fiscalía — Tipologías de Corrupción Tomo III: https://www.fiscalia.gov.co/colombia/wp-content/uploads/Tomo-III.pdf
- Francisco Fajardo Abogados — adición contrato como evasión modalidades: https://franciscofajardoabogados.com/la-adicion-del-contrato-una-forma-de-evadir-las-modalidades-de-seleccion/
- Diana Ordoñez — Inhabilidades en Contratación Estatal: https://dianaordonezabogada.com/inhabilidades-contratacion-estatal/

---

> **Limitación reconocida**: este research se produjo con la API `api-ronda2.tikno.pro` temporalmente caída (Cloudflare 1033). La validación de columnas se hizo contra schema documentado en `CONTEXT.md` §2.5. Si al regresar la API descubrimos columnas adicionales (ej. `numero_oferentes`, `valor_inicial`), las señales 🟡 podrían pasar a 🟢.
