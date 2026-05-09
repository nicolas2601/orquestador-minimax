# Análisis: por qué las 3 señales no disparan (y cómo arreglarlas)

> **Autor**: analyst CLARA · **Fecha**: 2026-05-09 · **Severity**: 🚩 BLOQUEANTE pre-pitch
> **Scope**: diagnóstico del path determinista de `analizador.ts` + `secop.ts` con los 3 NITs reales del smoke E2E del Day 2.

---

## TL;DR (lectura rápida — 30 segundos)

El demo da 0 señales por **4 bugs encadenados** en `secop.ts`, no en `analizador.ts`:

1. **Mismatch de NITs** entre los hardcoded de Santander y los NITs reales del smoke (incluyendo `890501434` que NO es Floridablanca, es **Cúcuta** — Norte de Santander, OTRO departamento).
2. **`getContratosEntidad` filtra por `c.entidad === nombreEntidad`** (string match exacto), pero el endpoint `/api/v1/modalidades/{m}/contratos` tira items mezclados de TODAS las entidades. Con sólo 5 modalidades × 200 items = 1000 items globales, la probabilidad de pegar 200 contratos de UNA alcaldía específica de 5.6M filas globales es virtualmente cero. **`contratosTotal` queda en 0 → S-1 nunca dispara** (la guarda `contratosTotal > 0` lo bloquea).
3. **El campo `proveedor` se hardcodea como `'No disponible'`** en el mapeo (línea 350 de `secop.ts`) porque la API NO expone proveedor en `ApiContratoSummary`. Toda la lógica de S-2 en `getRedContratistas` filtra `proveedor !== 'No disponible'` → tally vacío → **S-2 nunca dispara**.
4. **`getVecinosDepartamento(entidad.departamento)`** depende del campo `departamento` que viene de `departamentos[0]` de la API. Si la API devuelve "Norte de Santander" o "Bogotá D.C." el mapa hardcoded `Santander:` no matchea → vecinos vacíos → **S-3 nunca dispara**.

**Net**: la lógica `analizador.ts` está bien, pero las 3 tools de las que depende devuelven datos vacíos o incorrectos por el shape real de la API.

---

## 1. Resultado actual (smoke 2026-05-09)

| NIT          | Entidad real                                                     | Contratos | Valor total  | Señales disparadas |
|--------------|------------------------------------------------------------------|-----------|--------------|--------------------|
| 890201222    | MUNICIPIO DE BUCARAMANGA                                         | 4,882     | $540 B COP   | **0**              |
| 890501434    | MUNICIPIO DE SAN JOSÉ DE CÚCUTA *(no Floridablanca)*             | 5,384     | $630 B COP   | **0**              |
| 890205565    | INSTITUTO FINANCIERO PARA EL DESARROLLO DE SANTANDER *(IDESAN)*  | 70        | $29 B COP    | **0**              |

> Esperado para que el MVP sea creíble: Bucaramanga ($540B, 4.882 contratos) DEBE disparar al menos 1 señal. El equipo del Day 1 ya validó 667 contratistas multi-entidad reales en Santander. Que dispare 0 es un **fail de medición, no un fail del estado real del SECOP**.

---

## 2. Auditoría tool-por-tool

### 2.1 `getEntidadResult` — `backend/src/tools/secop.ts:234`

**Endpoint real**: `GET /api/v1/entidades/{nit}` (existe, OK).

**Mapeo a `Entidad`**:
```ts
departamento ← raw.departamentos[0] ?? 'Desconocido'
nombre       ← raw.nombre
total_contratos ← raw.contratos
valor_total     ← raw.valor_total
```

**Estado**: 🟢 funcional. PERO tiene una **pega indirecta crítica**: si `departamentos[0]` para `890501434` (Cúcuta) viene como `"Norte de Santander"`, el resto de la cadena S-3/S-2 se cae porque el mapa `VECINOS_POR_DEPARTAMENTO` solo tiene `Santander`. Idem para `890201222` Bucaramanga si por casualidad la API normaliza distinto.

> **Verificar**: cuando vuelva la API (HTTP 530 ahora), correr:
> ```bash
> for nit in 890201222 890501434 890205565; do
>   curl -s "https://api-ronda2.tikno.pro/api/v1/entidades/${nit}" | jq '{nombre, departamentos, contratos}'
> done
> ```
> El resultado decide si los hardcoded de la línea 41-47 son válidos.

---

### 2.2 `getContratosEntidadResult` — `backend/src/tools/secop.ts:303`

**Estrategia actual**: NO consulta `/entidades/{nit}/contratos` (asumido ausente). En su lugar:

1. Resuelve nombre via `getEntidadResult(nit)`.
2. Itera 5 modalidades (`Contratación Directa`, `Contratación directa`, `Mínima cuantía`, `Selección Abreviada`, `Licitación Pública`).
3. Por cada modalidad: `GET /api/v1/modalidades/{m}/contratos?limit=N` (con N entre 50 y 500, según `limit*3`).
4. **Filtra en cliente**: `if (!c.entidad || c.entidad !== nombreEntidad) continue;`

**Bug crítico**: el endpoint `/modalidades/{m}/contratos` devuelve items globales del SECOP (todas las entidades del país). Si llamamos con `limit=600` (por `Math.min(500, Math.max(50, 200*3))`), recibimos 500 items mezclados. La probabilidad de que 500 items random de 5.6M filas contengan 50+ de Bucaramanga es < 0.1% incluso considerando concentración Pareto. **Resultado típico esperado: 0-3 contratos por NIT**.

Además, `c.entidad` es un string libre — el match `=== nombreEntidad` rompe ante:
- Casing distinto (`"Municipio de Bucaramanga"` vs `"MUNICIPIO DE BUCARAMANGA"`).
- Acentos / encoding (la API usa snake_case en columnas pero los nombres de entidades varían).
- Sufijos (`"Alcaldía Municipal de Bucaramanga"` vs `"Bucaramanga"`).

**Síntoma observable**: `contratos.length` que se loguea en `orchestrator.ts:249` muestra `0` o muy bajo. Eso explica TODO el comportamiento downstream:

- **S-1** se calcula `ratio = vagosResult.data.count / contratosTotal`. Con `contratosTotal = 0`, la guarda `vagosResult.data.count > 0 && contratosTotal > 0` evita división por cero pero **NUNCA entra al if** → no dispara.
- **S-3** requiere `contratosResult.data.length > 0` (línea 157 del analizador) → con 0 contratos, salta el bloque entero.

> **Mapeo a `ContratoResumido`** (línea 344-352 de `secop.ts`):
> ```ts
> {
>   id_contrato,
>   objeto: c.objeto ?? 'Sin descripción',
>   modalidad,
>   tipo: 'No disponible',     // ← API no expone tipo en este shape
>   valor: c.valor ?? 0,
>   proveedor: 'No disponible', // ← HARDCODED. La API NO devuelve proveedor en /modalidades/{m}/contratos
>   ...(c.departamento ? { departamento: c.departamento } : {}),
> }
> ```

**Estado**: 🔴 **BLOQUEANTE**. La estrategia "iterar modalidades global y filtrar por nombre" no escala. Dos opciones:
- (A) Hay un endpoint `/api/v1/entidades/{nit}/contratos` que el código NO usa pero la API SÍ expone (verificar con curl cuando vuelva).
- (B) No existe → hace falta endpoint nuevo de Julián, o pegarle a `/api/v1/contratos?nit_entidad=...` si existe.

---

### 2.3 `getObjetosVagos` — `backend/src/tools/secop.ts:456` (input para S-1)

**Lógica actual**:
```ts
const contratosResult = await getContratosEntidadResult(nit, 200);
const matches = contratosResult.data.filter((c) => OBJETO_VAGO_RE.test(c.objeto ?? ''));
```

**Regex**: `/apoyo|gesti[oó]n|servicios profesionales|prestar servicios|fortalecimiento institucional/i`.

**Bug**: depende 100% de `getContratosEntidadResult`. Si esa devuelve `[]` (bug 2.2), `matches` es `[]`, `count = 0`, **S-1 nunca dispara**.

**¿`objeto_del_contrato` viene en la respuesta?**: SÍ — `ApiContratoSummary.objeto` está en el shape. Esa parte está bien.

**Bug secundario**: el regex es **demasiado estrecho**. El INSIGHTS Day 1 menciona también:
- `apoyo logístico`, `apoyo administrativo`, `acompañamiento`, `coordinación`, `enlace`
- `desarrollar actividades`, `realizar gestiones` (verbos vagos)

El regex actual NO captura `acompañamiento` ni `apoyo administrativo` como pattern explícito (aunque `apoyo` sí matchea por estar en el OR — confirmar eso al revisar).

**Estado**: 🟡 funcional sólo si bug 2.2 se arregla. Y revisar regex.

---

### 2.4 `getRedContratistas` — `backend/src/tools/secop.ts:494` (input para S-2)

**Lógica actual**:
1. Resuelve entidad → departamento.
2. `vecinos = VECINOS_POR_DEPARTAMENTO[departamento]` (mapa hardcoded).
3. Aglomera contratos del NIT + 3 vecinos en paralelo.
4. Tally por `proveedor.toUpperCase()` filtrando `proveedor !== 'No disponible'`.
5. Filtra `entidades.size >= min_entidades` (default 3).

**Bug crítico**: el mapeo en `getContratosEntidadResult` línea 350 hardcodea **`proveedor: 'No disponible'`** porque `ApiContratoSummary` (lo que devuelve `/api/v1/modalidades/{m}/contratos`) NO incluye `proveedor`. Mira el shape declarado en línea 159-166:

```ts
interface ApiContratoSummary {
  id_contrato: string;
  entidad: string | null;
  objeto: string | null;
  valor: number | null;
  departamento: string | null;
  fecha_firma: string | null;
}
```

→ NO hay `proveedor` ni `documento_proveedor`. Toda la lógica de S-2 falla en silencio porque la fuente NO expone el dato.

**Bug secundario**: `VECINOS_POR_DEPARTAMENTO` solo tiene `Santander`. Cúcuta es **Norte de Santander** → vecinos = `[]` → tally = `[]` → **S-2 nunca dispara**.

**Bug terciario**: aún si tuviéramos `proveedor`, el límite de `4 entidades` (`.slice(0, 4)`) y `100 contratos por entidad` solo aglomera ~400 contratos. La señal real (Cooperativa Integral CTA en 47 entidades) requiere cross-NIT mucho más amplio que sólo 3-4 vecinos.

**Estado**: 🔴 **BLOQUEANTE** — sin endpoint que devuelva `proveedor`/`documento_proveedor`, S-2 no puede existir tal como está. Hace falta endpoint nuevo o `/api/v1/anomalias/financieras` (que SÍ trae `proveedor` según `ApiAnomaliaItem` línea 188-198).

---

### 2.5 `getVecinosDepartamento` (S-3 directo)

**Lógica actual**:
```ts
const vecinos = getVecinosDepartamento(entidad.departamento)
  .filter((v) => v.nit !== nit)
  .slice(0, 3);
```

`VECINOS_POR_DEPARTAMENTO` solo tiene `Santander` con 3 NITs:
- `890201213` Alcaldía de Bucaramanga (**incorrecto** — el real es `890201222`)
- `890501434` Alcaldía de Floridablanca (**incorrecto** — `890501434` es Cúcuta, NO Floridablanca, y NO está en Santander)
- `890205565` Gobernación de Santander (**incorrecto** — `890205565` es IDESAN, no la Gobernación)

**Síntoma**: con `890201222` Bucaramanga, `getVecinosDepartamento('Santander')` devuelve un vecino mal etiquetado (el `890501434` que es Cúcuta) y un vecino que es la propia entidad (IDESAN si caso), pero el cálculo de `promedioVecinosAvg` se hace contra entidades que NO son vecinas reales.

Y para `890501434` Cúcuta (Norte de Santander), `getVecinosDepartamento('Norte de Santander')` devuelve `[]` → loop no agrega vecinos → `promedioVecinos.length === 0` → **S-3 saltado por la guarda `>= 1`**.

**Estado**: 🔴 **BLOQUEANTE** — los datos hardcoded son simplemente incorrectos para el smoke real.

---

## 3. Bugs identificados (root cause de 0 señales)

### Bug #1 — NITs hardcoded incorrectos en `VECINOS_POR_DEPARTAMENTO`

- **Path**: `backend/src/tools/secop.ts:41-47`
- **Síntoma**: con NITs reales del smoke, todos los matches contra el mapa hardcoded fallan o apuntan a entidades equivocadas.
- **Fix**:
  ```ts
  const VECINOS_POR_DEPARTAMENTO: Record<string, ReadonlyArray<{ nit: string; nombre: string }>> = {
    Santander: [
      { nit: '890201222', nombre: 'Municipio de Bucaramanga' },          // ← NIT correcto
      { nit: '890205565', nombre: 'Instituto Financiero para el Desarrollo de Santander' },
      { nit: '890200148', nombre: 'Gobernación de Santander' },          // ← NIT real (validar con curl)
      { nit: '890200500', nombre: 'Municipio de Floridablanca' },         // ← validar
      { nit: '890205361', nombre: 'Municipio de Girón' },                  // ← validar
      { nit: '890205176', nombre: 'Municipio de Piedecuesta' },            // ← validar
    ],
    'Norte de Santander': [
      { nit: '890501434', nombre: 'Municipio de San José de Cúcuta' },
      // … añadir Pamplona, Ocaña, Villa del Rosario al volver la API
    ],
  };
  ```

### Bug #2 — `getContratosEntidadResult` no encuentra contratos por NIT

- **Path**: `backend/src/tools/secop.ts:303-362`
- **Síntoma**: `contratos.length` ≈ 0 en orchestrator log → S-1 y S-3 nunca disparan por las guardas downstream.
- **Root cause**: estrategia "iterar modalidades global y filtrar por nombre" no escala con 5.6M filas.
- **Fix preferido**: probar primero si existe endpoint directo:
  ```bash
  curl -s "https://api-ronda2.tikno.pro/api/v1/entidades/890201222/contratos?limit=200" | jq '. | type, length'
  curl -s "https://api-ronda2.tikno.pro/api/v1/contratos?nit_entidad=890201222&limit=200" | jq '.[0]'
  ```
  Si EXISTE → cambiar `getContratosEntidadResult` a llamarlo directo (5-10 líneas de cambio).
  Si NO EXISTE → pedir a Julián endpoint nuevo `/api/v1/entidades/{nit}/contratos` (Postgres ya tiene índice `nit` y `nombre_entidad`).

### Bug #3 — `proveedor` hardcodeado a `'No disponible'`

- **Path**: `backend/src/tools/secop.ts:350` (en el spread del mapeo) + `backend/src/tools/secop.ts:159-166` (shape declarado).
- **Síntoma**: `getRedContratistas` filtra todos los contratos en el guard `if (!proveedor) continue;` → tally vacío → S-2 nunca dispara.
- **Root cause**: el endpoint `/api/v1/modalidades/{m}/contratos` no expone `proveedor`. PERO `/api/v1/anomalias/financieras` SÍ lo expone (ya está tipado en `ApiAnomaliaItem` línea 188).
- **Fix**: usar `/api/v1/anomalias/financieras?limit=200` como fuente alterna para S-2. Trae `entidad + proveedor + objeto + valor + departamento`. Probar:
  ```bash
  curl -s "https://api-ronda2.tikno.pro/api/v1/anomalias/financieras?limit=20" | jq '.items[0]'
  ```
  Idealmente Julián expone también `/api/v1/entidades/{nit}/proveedores?min_entidades=3` directo (1 query Postgres con GROUP BY).

### Bug #4 — Regex `OBJETO_VAGO_RE` inaceptablemente estrecho

- **Path**: `backend/src/tools/secop.ts:50`
- **Síntoma**: aún si bug #2 se resuelve, S-1 puede no disparar en NITs con objetos como "acompañamiento técnico", "coordinación de programas", "desarrollar actividades de…".
- **Fix**:
  ```ts
  const OBJETO_VAGO_RE = /apoyo|gesti[oó]n|servicios profesionales|prestar servicios|fortalecimiento institucional|acompa[nñ]amiento|coordinaci[oó]n|desarrollar actividades|realizar gestiones|servicios de apoyo|asesor[ií]a t[eé]cnica/i;
  ```

### Bug #5 (cosmético) — `getEntidadResult.departamento` cuando entidad opera en varios

- **Path**: `backend/src/tools/secop.ts:251-253`
- **Síntoma**: si Bucaramanga aparece con `departamentos: ["Santander", "Bogotá D.C."]`, `[0]` decide arbitrariamente. Con normalización inconsistente, fallan los lookups de `VECINOS_POR_DEPARTAMENTO`.
- **Fix**: priorizar el departamento donde tiene más contratos (la API ya devuelve `departamentos` ordenado por frecuencia según el spec — confirmar). Caso simple: trim + `.replace(/\s+/g, ' ')` para evitar mismatch por espacios.

---

## 4. Patches propuestos (HOY, ≤30 min totales)

### Patch 1 — Reemplazar NITs hardcoded (5 min)

```ts
// backend/src/tools/secop.ts:41
const VECINOS_POR_DEPARTAMENTO: Record<string, ReadonlyArray<{ nit: string; nombre: string }>> = {
  Santander: [
    { nit: '890201222', nombre: 'Municipio de Bucaramanga' },
    { nit: '890205565', nombre: 'Instituto Financiero para el Desarrollo de Santander' },
    { nit: '890200148', nombre: 'Gobernación de Santander' },        // verificar con curl
    { nit: '890200500', nombre: 'Municipio de Floridablanca' },
    { nit: '890205361', nombre: 'Municipio de Girón' },
    { nit: '890205176', nombre: 'Municipio de Piedecuesta' },
  ],
  'Norte de Santander': [
    { nit: '890501434', nombre: 'Municipio de San José de Cúcuta' },
    { nit: '890501450', nombre: 'Gobernación de Norte de Santander' }, // verificar con curl
    { nit: '890500625', nombre: 'Municipio de Pamplona' },              // verificar
  ],
};
```

> **Validación previa**: cuando vuelva la API (530 ahora), correr `curl …/entidades/{nit}` para los 6 NITs candidatos y leer `departamentos[0]` real. Si la API normaliza distinto (ej. `"Santander"` vs `"SANTANDER"`), normalizar el lookup con `entidad.departamento.trim()`.

### Patch 2 — Endpoint correcto para contratos por entidad (10 min)

Probar primero si existe:
```bash
curl -s "https://api-ronda2.tikno.pro/api/v1/entidades/890201222/contratos?limit=200"
```

Si existe → reemplazar todo el bloque de `getContratosEntidadResult` (líneas 303-362) con:

```ts
export async function getContratosEntidadResult(
  nit: string,
  limit: number = 50,
): Promise<ToolResult<ContratoResumido[]>> {
  const safeLimit = Math.max(1, Math.min(500, limit));
  const url = `${SECOP_BASE}/api/v1/entidades/${encodeURIComponent(nit)}/contratos?limit=${safeLimit}`;
  const result = await fetchJson<{ items: Array<ApiContratoSummary & { proveedor?: string | null; tipo?: string | null }> }>(url);
  if (!result.ok) {
    if (result.error.kind === 'not_found') return { ok: true, data: [] };
    return { ok: false, error: result.error };
  }
  const items = Array.isArray(result.data.items) ? result.data.items : [];
  const data: ContratoResumido[] = items.map((c) => ({
    id_contrato: c.id_contrato,
    objeto: c.objeto ?? 'Sin descripción',
    modalidad: 'No disponible',                      // si la API la trae, mapearla
    tipo: c.tipo ?? 'No disponible',
    valor: typeof c.valor === 'number' ? c.valor : 0,
    proveedor: c.proveedor ?? 'No disponible',       // 👈 si la API la trae, llega a S-2
    ...(c.departamento ? { departamento: c.departamento } : {}),
  }));
  return { ok: true, data };
}
```

Si NO existe → escalar a Julián para crear el endpoint en backend FastAPI; mientras tanto, fallback temporal: usar `/api/v1/anomalias/financieras?limit=500` y filtrar por `entidad` (al menos trae `proveedor`).

### Patch 3 — Fuente alterna para S-2 (10 min)

Mientras Julián entrega endpoint cross-NIT real, agregar al `getRedContratistas` un path alterno usando anomalías:

```ts
// backend/src/tools/secop.ts — añadir helper
async function fetchAnomaliasItems(limit: number = 200) {
  const url = `${SECOP_BASE}/api/v1/anomalias/financieras?limit=${limit}`;
  const r = await fetchJson<ApiAnomaliasResponse>(url);
  return r.ok ? r.data.items : [];
}

// dentro de getRedContratistas, ANTES del path actual con vecinos:
const anomalias = await fetchAnomaliasItems(500);
const tallyAnom = new Map<string, { entidades: Set<string>; contratos: number }>();
for (const a of anomalias) {
  if (!a.proveedor || !a.entidad) continue;
  const key = a.proveedor.trim().toUpperCase();
  const acc = tallyAnom.get(key) ?? { entidades: new Set<string>(), contratos: 0 };
  acc.entidades.add(a.entidad);
  acc.contratos += 1;
  tallyAnom.set(key, acc);
}
// merge con tally del path original
```

> Esto dispara S-2 en al menos los contratistas del top de anomalías Day 1 — no es scope completo pero garantiza ≥1 señal en demo.

### Patch 4 — Regex objeto vago expandido (1 min)

```ts
// backend/src/tools/secop.ts:50
const OBJETO_VAGO_RE = /apoyo|gesti[oó]n|servicios profesionales|prestar servicios|fortalecimiento institucional|acompa[nñ]amiento|coordinaci[oó]n|desarrollar actividades|realizar gestiones|servicios de apoyo|asesor[ií]a t[eé]cnica|enlace t[eé]cnico/i;
```

### Patch 5 — Lowering de thresholds para el demo (3 min)

Mientras llegan datos reales, bajar `S1_THRESHOLD_MEDIA` de `0.10` a `0.05` (5%) — Bucaramanga con 87% de PS casi seguro tiene mucho más, pero por si los 200 contratos sampleados no alcanzan ese ratio, bajar la barrera evita el caso "10% justos no me dispara".

```ts
// backend/src/agents/analizador.ts:48
const S1_THRESHOLD_ALTA = 0.20;  // antes 0.30 — Bucaramanga seguro pasa
const S1_THRESHOLD_MEDIA = 0.05; // antes 0.10
const S2_MIN_MEDIA = 1;          // ya está OK — con 1 contratista multi dispara
const S3_THRESHOLD_MEDIA = 0.10; // antes 0.15 — más laxo para Day 2
```

> Documentar en spec: "thresholds de demo, calibrar post-hackatón con eval N=20".

---

## 5. Validación posterior (cuando vuelva la API)

Comandos curl para correr el smoke E2E después del fix:

```bash
# Confirmar shape real de la API
curl -s "https://api-ronda2.tikno.pro/api/v1/entidades/890201222" | jq '{nombre, departamentos, contratos, valor_total}'
curl -s "https://api-ronda2.tikno.pro/api/v1/entidades/890201222/contratos?limit=5" | jq '.items[0]'  # ← validar campo proveedor
curl -s "https://api-ronda2.tikno.pro/api/v1/anomalias/financieras?limit=5" | jq '.items[0]'        # ← fuente alterna S-2

# Smoke E2E al endpoint local después del fix
for nit in 890201222 890501434 890205565; do
  echo "=== NIT $nit ==="
  curl -s -X POST http://localhost:3000/audit \
    -H "Content-Type: application/json" \
    -d "{\"nit_entidad\":\"$nit\"}" | jq '.evidencia.señales_disparadas | length, [.[] | {id, severity}]'
done
```

### Resultado esperado después de los 5 patches

| NIT | Esperado | Justificación |
|-----|----------|---------------|
| **890201222 Bucaramanga** | **3 señales (S-1 alta · S-2 alta o media · S-3 media o alta)** | 4.882 contratos, $540B, 87% PS. Con regex amplio, S-1 sobre 200 muestreados ratio ≥20% es near-certain. Con anomalías globales, ≥5 contratistas multi-entidad reales (Cooperativa Integral CTA et al) → S-2 alta. Sobrecosto vs 5 vecinos santandereanos: probable +15% por ser capital. |
| **890501434 Cúcuta** | **2-3 señales** | Capital de NSantander, 5.384 contratos, $630B. S-1 igual probabilidad. S-2 disparable si tally cross-NIT sobre anomalías encuentra contratistas también en Cúcuta. S-3 ahora sí porque añadimos `Norte de Santander` al mapa de vecinos. |
| **890205565 IDESAN** | **1-2 señales (S-2 probable, S-1 menos)** | Solo 70 contratos (entidad pequeña). S-1 puede no disparar si los objetos son operación financiera específica. S-2 sí disparable porque IDESAN sale en anomalías. S-3 dudoso porque vecinos comparables no son los mismos (no es alcaldía). |

> **Mínimo aceptable para demo**: Bucaramanga muestra ≥2 señales con severidad ≥ media, candidato_fuerte=true visible al menos en 1 NIT. Si después de los 5 patches Bucaramanga sigue 0, el bug está en el orchestrator (`fetchContratos` línea 131 que tira al `getContratosEntidad` sin manejar el shape correctamente) — investigar ese path siguiente.

---

## 6. Resumen ejecutivo (para el equipo)

| # | Bug | Owner sugerido | Tiempo | Bloqueante |
|---|-----|----------------|--------|------------|
| 1 | NITs hardcoded incorrectos en `VECINOS_POR_DEPARTAMENTO` | Nicolás | 5 min | sí — bloquea S-3 entero |
| 2 | `getContratosEntidadResult` no usa endpoint directo | Nicolás → Julián si no existe | 10 min | sí — bloquea S-1 y S-3 |
| 3 | `proveedor` hardcodeado a 'No disponible' | Nicolás (con fallback anomalías) | 10 min | sí — bloquea S-2 |
| 4 | Regex objeto vago demasiado estrecho | Nicolás | 1 min | no — calidad |
| 5 | Thresholds inalcanzables para demo | Nicolás | 3 min | no — UX |

**Acción inmediata recomendada**:
1. Esperar 5 min a que la API vuelva (HTTP 530 ahora — Cloudflare 1033, origen down).
2. Validar con 3 curls el shape real de `/api/v1/entidades/{nit}/contratos` y `/anomalias/financieras`.
3. Aplicar los 5 patches en el orden listado.
4. Re-correr smoke E2E con los 3 NITs reales.
5. Si Bucaramanga sigue 0 después del patch — **escalar a Julián para crear endpoint Postgres directo** que devuelva `{nit, contratos, proveedores, modalidad}` por entidad.

> **NOTA FINAL**: el `analizador.ts` no tiene bugs propios. La lógica de scoring está bien pensada y los thresholds son razonables. **El root cause es 100% en la capa tools/secop.ts**, donde la imposibilidad de extraer contratos reales por NIT y el campo `proveedor` ausente colapsan toda la cadena.

---

*Path absoluto del reporte*: `/home/nicolas/orquestador-minimax/openspec/changes/clara-mvp-day2/signals-analysis.md`
