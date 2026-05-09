# openspec/specs/components.md — Specs vivas de los componentes de CLARA

> Estado: **DRAFT inicial** (Day 2 in flight). Cada bloque es la spec de behavior actual + acceptance criteria. Cambios pasan por `openspec/changes/<slug>/`.

---

## 1. Endpoint `POST /audit`

**Behavior**: recibe body `{nit_entidad: string}` o `{contract_id: string}`, retorna `AuditResponse` validado por Zod.

**Given** un NIT válido de Santander con contratos en BD
**When** el cliente hace `POST /audit` con `{nit_entidad: "890201213"}`
**Then** la respuesta es 200 con body que valida `AuditResponseSchema` y contiene los 3 bloques (`que_pasa`, `que_significa`, `que_podes_hacer`) en español plano + `derecho_peticion_md` markdown.

**Acceptance**:
- Latency p99 < 8s sobre 3 NITs reales (Bucaramanga, Floridablanca, Gobernación Santander).
- Si `nit_entidad` no matchea formato `^\d{8,12}$` → 400 con `{error: 'invalid_input'}`.
- Si la entidad no existe en `api-ronda2.tikno.pro` → 200 con `signals: []` y mensaje "no se detectaron alertas".
- Si MiniMax rate-limita (429) → reintento exponential backoff 3x, después 503.

---

## 2. Orchestrator (`src/orchestrator.ts`)

**Behavior**: composición de los 3 sub-agentes + aggregator.

**Given** un NIT
**When** se invoca `orchestrate(nit)`
**Then** llama Analizador → aggregator → Traductor → Recomendador y retorna `AuditResponseSchema`.

**Reglas**:
- Si Analizador devuelve 0 signals → skip Traductor para `que_pasa`/`que_significa` (mensaje fijo "todo en orden aparente"), pero Recomendador igual genera template de derecho de petición genérico.
- Si una tool falla → log + continuar con las señales disponibles (graceful degradation).

---

## 3. Analizador (`src/agents/analizador.ts`)

**Behavior**: LLM agent con 6 tools que detecta S-1 / S-2 / S-3.

**Given** una entidad con >30% de contratos PS con objeto vago
**When** se invoca `analizar(nit)`
**Then** devuelve un `Signal[]` con al menos `{id: 'S-1', severity: 'alta', evidencia: <string con count + ejemplos reales>}`.

**Severities**:
- S-1 vago: alta si >30% PS / media 10-30% / no disparar <10%
- S-2 contratistas multi: alta si ≥5 contratistas en 3+ entidades / media 1-4 / no <1
- S-3 sobrecostos: alta si la entidad paga >30% más que vecinos / media 15-30% / no <15%

---

## 4. Traductor (`src/agents/traductor.ts`)

**Behavior**: reescribe `Signal[]` a 2 strings markdown ciudadanos (`que_pasa`, `que_significa`) en español plano.

**Reglas**:
- 2da persona, "tu alcaldía", "tu plata".
- NO jerga (ver §voice de `project.md`).
- NUNCA inventa datos: solo usa los que están en `signals[].evidencia`.
- Máx 800 chars / 1000 chars.

---

## 5. Recomendador (`src/agents/recomendador.ts`)

**Behavior**: genera 2-3 acciones ciudadanas + plantilla derecho de petición personalizada.

**Acciones siempre en este orden**:
1. `esfuerzo: 'bajo'` → derecho de petición (15 min, gratis, Art. 23 CN + Ley 1755/2015)
2. `esfuerzo: 'medio'` → veeduría ciudadana (registrar en Personería)
3. `esfuerzo: 'alto'` → reportar a periodismo investigativo

`derecho_peticion_md` debe incluir: encabezado al rep legal de la entidad, cuerpo refiriendo IDs de contratos sospechosos, 3-5 puntos de solicitud, recordatorio de 15 días hábiles, placeholders del solicitante.

---

## 6. Aggregator (`src/aggregator.ts`)

**Behavior**: prepara estado para Traductor + Recomendador. NO llama LLM.

- 0 señales → mensaje "todo en orden aparente".
- 1-2 señales → severity media.
- 3 señales → severity alta + flag `candidato_fuerte: true`.

---

## 7. Tools (`src/tools/secop.ts`)

6 funciones exportadas:

| Tool | Endpoint SECOP | Output |
|---|---|---|
| `getEntidad(nit)` | GET /api/v1/entidades/{nit} | `Entidad` |
| `getContratosEntidad(nit, limit)` | filter contratos | `ContratoResumido[]` |
| `getParetoEntidad(nit)` | /api/v1/pareto/entidades | `{ranking, percentil}` |
| `getAnomaliasFinancieras(limit)` | /api/v1/anomalias/financieras | `Anomalia[]` |
| `getObjetosVagos(nit)` | filter local | `{count, ejemplos[]}` |
| `getRedContratistas(nit, min)` | cruce | `{contratistas_multi[]}` |

**Reglas**: timeout 8s por call · cache in-memory 60s por nit · errores tipados Result<T, ToolError>.

---

## 8. Frontend `/clara/[nit]` (`frontend/src/app/clara/[nit]/page.tsx`)

**Behavior**: Server Component que pasa `nit` a Client Component `<ClaraView>`. Mantiene 4 estados (loading, error, empty, success).

**States**:
- Loading → Skeleton de 3 cards (200ms apparition)
- Error → Alert destructive + botón Reintentar
- Empty → mensaje "No detectamos alertas críticas..."
- Success → renderiza `<CitizenOutput data={response} />`

---

## 9. Componente `<CitizenOutput>` (`frontend/src/components/CitizenOutput.tsx`)

**Behavior**: renderiza `AuditResponse` en 3 secciones jerarquizadas (PASO 1 / PASO 2 / PASO 3) + footer con disclaimer de fuente.

**Reglas**:
- mobile-first 375px
- a11y WCAG AA
- prefers-reduced-motion respetado
- markdown con `react-markdown`
- botón "Descargar derecho de petición" → blob `derecho-peticion-{nombre-entidad}.md`
