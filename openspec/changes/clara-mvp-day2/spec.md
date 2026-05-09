# Spec — CLARA MVP Day 2 (BDD + HDD)

> **Feature**: Auditoría ciudadana de entidad pública del SECOP II.
> **Format**: Given-When-Then por escenario + hipótesis HDD por señal con métricas TPR/FPR.

---

## Feature: Auditoría ciudadana de entidad pública

**Como** ciudadano colombiano que paga impuestos,
**quiero** ingresar el NIT de mi alcaldía o gobernación,
**para** entender en lenguaje plano qué pasa con mi plata pública y obtener una herramienta de acción concreta (derecho de petición personalizado).

---

## Scenarios

### Scenario 1: NIT válido con 3 señales → candidato fuerte

**Given** un NIT válido `"890201213"` (Alcaldía Bucaramanga) cuyos contratos en `api-ronda2.tikno.pro`:
- tienen ≥30% de objeto vago tipo "apoyo a la gestión",
- al menos 5 contratistas aparecen en 3+ entidades simultáneas,
- el municipio paga ≥30% más que el promedio de Santander en su tipo de contrato dominante,

**When** el cliente hace `POST /audit` con body `{"nit_entidad": "890201213"}`,

**Then** la respuesta es **200** con body que cumple `AuditResponseSchema` y:
- `entidad.nit === "890201213"`,
- `entidad.departamento === "Santander"`,
- `evidencia.señales_disparadas.length === 3` (S-1, S-2, S-3 todas presentes),
- todas las señales con `severity === "alta"`,
- `evidencia.candidato_fuerte === true` (flag del aggregator),
- `que_pasa.length <= 800` chars en español plano de 2da persona,
- `que_significa.length <= 1000` chars,
- `que_podes_hacer.length === 3` con esfuerzos `["bajo", "medio", "alto"]` en ese orden,
- `derecho_peticion_md` contiene el nombre real de la entidad, su NIT, fecha actual, ≥1 ID de contrato sospechoso real, y los placeholders `[NOMBRE_SOLICITANTE]`, `[CC_SOLICITANTE]`, `[DIRECCIÓN_NOTIFICACIÓN]`.

**And** la latencia p99 es **< 8s** sobre 3 ejecuciones consecutivas (cache 60s evita roundtrips duplicados).

---

### Scenario 2: NIT válido con 0 señales → empty state ciudadano

**Given** un NIT válido `"900112345"` cuya entidad existe pero no dispara ninguna de las 3 señales,

**When** el cliente hace `POST /audit` con body `{"nit_entidad": "900112345"}`,

**Then** la respuesta es **200** con:
- `evidencia.señales_disparadas === []`,
- `evidencia.contratos_revisados >= 1`,
- `que_pasa` contiene el mensaje fijo *"No detectamos alertas críticas en los contratos públicos de esta entidad. Esto NO significa que todo esté perfecto: significa que con las 3 señales que CLARA revisa hoy, no salieron disparadas. Vale la pena seguir mirando."*,
- `que_significa` con educación ciudadana sobre las 3 señales y cuándo deberían preocupar,
- `que_podes_hacer` igualmente presente con derecho de petición genérico (Recomendador SÍ se ejecuta — el ciudadano siempre se merece una herramienta).

---

### Scenario 3: NIT con formato inválido → 400

**Given** un body con NIT inválido (muy corto, alfanumérico, vacío),

**When** el cliente hace `POST /audit` con body `{"nit_entidad": "abc123"}`,

**Then** la respuesta es **400** con body:
```json
{
  "error": "invalid_input",
  "details": [{ "path": ["nit_entidad"], "message": "NIT debe ser numérico de 8-12 dígitos" }]
}
```

**And** NO se invoca al orquestador ni a MiniMax (fail-fast en la capa Zod).

**Examples**:
- `""` → 400
- `"123"` → 400 (muy corto)
- `"abc12345678"` → 400 (alfanumérico)
- `"123456789012345"` → 400 (muy largo)
- `null` → 400
- `{}` (sin nit_entidad ni contract_id) → 400

---

### Scenario 4: Tool SECOP cae → graceful degradation

**Given** el endpoint `https://api-ronda2.tikno.pro/api/v1/pareto/entidades` retorna 502/timeout,

**When** el orquestador invoca al Analizador con un NIT válido,

**Then**:
- El Analizador captura el `Result.err` de `getParetoEntidad(nit)`,
- Loguea `[orchestrator] tool failed: getParetoEntidad code=NETWORK_ERROR retry=0`,
- Continúa con las tools restantes,
- Retorna las señales que SÍ pudo computar (e.g. S-1 sin S-2),
- La respuesta final es **200** con `evidencia.señales_disparadas` parcial,
- `que_pasa` menciona la limitación: *"En este momento no pudimos comparar con municipios vecinos. Te mostramos lo que sí pudimos revisar."*

**And** NO se retorna 500 — la auditoría parcial es siempre mejor que ningún output.

---

### Scenario 5: MiniMax 429 → retry exponential backoff

**Given** la API de MiniMax responde **429 Too Many Requests** en la primera llamada del Analizador,

**When** el orquestador detecta el 429,

**Then**:
- Reintento 1 después de **250ms**,
- Si falla → reintento 2 después de **750ms**,
- Si falla → reintento 3 después de **2250ms**,
- Si los 3 reintentos fallan → respuesta **503** con `{"error": "llm_unavailable", "request_id": "<uuid>"}`,
- Cada reintento se loguea: `[orchestrator] minimax 429 retry=N delay=Xms`,
- El reintento NO duplica la cuenta de tokens billables (mismo prompt, no re-prompting).

**And** si el reintento 2 sí responde 200, el flujo continúa normal y la respuesta final no expone que hubo retry (transparente para el cliente).

---

## HDD — Hipótesis testeables por señal

> Cada señal es una hipótesis falsable. El criterio de aceptación es una métrica medible sobre un dataset etiquetado a mano.

### Dataset de eval (HDD)

- **N**: 20 contratos de Santander etiquetados manualmente (10 con señal real / 10 control sin señal).
- **Etiquetadores**: Nicolás + Paula (consenso 2-of-2; conflictos resuelven con el equipo completo).
- **Path**: `eval/dataset.csv` con columnas `id_contrato, nit_entidad, S1_real, S2_real, S3_real, notes`.
- **Run**: `pnpm eval` corre los 20 contratos contra el endpoint local y produce `eval/runs/<timestamp>.json` con TPR/FPR por señal.

### Hipótesis S-1: Objeto vago

> *"Si el objeto del contrato matchea fragmentos vagos ('apoyo a la gestión', 'fortalecimiento institucional', 'servicios profesionales de apoyo'), entonces el contrato es candidato a riesgo de objeto indefinido."*

**Detección**: `objeto_del_contrato ILIKE ANY ('%apoyo%gesti%n%', '%fortalecimiento%institucional%', '%servicios%profesionales%apoyo%', '%apoyo%log%stico%', ...)`.

**Severities**:
- `alta` si >30% de los contratos PS de la entidad tienen objeto vago,
- `media` si 10-30%,
- `no_disparar` si <10%.

**Acceptance HDD**:
- **TPR ≥ 0.7** (sensitivity) sobre 10 positivos del dataset.
- **FPR ≤ 0.2** (1 - specificity) sobre 10 negativos.
- **Latencia p99 detección S-1** < 1.5s (incluye llamada a `getObjetosVagos` + filtrado local).

---

### Hipótesis S-2: Contratista en múltiples entidades

> *"Si el mismo `documento_proveedor` aparece en 3+ entidades distintas con contratos vigentes simultáneamente, hay riesgo de captura/concentración irregular."*

**Detección**: `SELECT documento_proveedor, COUNT(DISTINCT nit_entidad) AS n_ent FROM contratos_2025 WHERE estado IN ('Firmado','En ejecución') GROUP BY 1 HAVING n_ent >= 3`. Filtrado por NIT de la entidad consultada.

**Severities**:
- `alta` si la entidad consultada tiene ≥5 contratistas que aparecen en 3+ entidades,
- `media` si 1-4,
- `no_disparar` si 0.

**Acceptance HDD**:
- **TPR ≥ 0.8** (señal cuantitativa, debería ser fácil).
- **FPR ≤ 0.1** (las cooperativas de trabajo asociado son TP, no FP — confirmado con Day 1: Cooperativa Integral CTA en 47 entidades es real).
- **Latencia p99** < 1.0s.

**Notas**: el dataset Day 1 confirmó 667 contratistas reales en 3+ entidades (Santander, snapshot 2026-05-06). Top: Cooperativa Integral CTA (47 entidades), Servicios Integrados CTA (18), Jairo Osorio Caballero (21).

---

### Hipótesis S-3: Sobrecostos vs vecinos

> *"Si una entidad paga >30% más que el promedio departamental para el mismo tipo de contrato (controlando por modalidad), hay riesgo de sobrecosto."*

**Detección**: `AVG(valor_del_contrato) GROUP BY nombre_entidad, tipo_de_contrato, modalidad WHERE departamento = 'Santander'`. Cálculo de `delta_pct = (avg_entidad - avg_dept) / avg_dept * 100`.

**Severities**:
- `alta` si delta_pct ≥ 30%,
- `media` si 15-30%,
- `no_disparar` si <15%.

**Acceptance HDD**:
- **TPR ≥ 0.6** (la señal tiene más ruido — costo de vida varía intra-departamento).
- **FPR ≤ 0.25** (acepto más FP aquí porque el costo de un FP es bajo: el ciudadano lee el output y decide).
- **Latencia p99** < 2.0s (requiere agregación cross-entidad).

**Caveat documentado en `que_significa`**: *"Este número compara con vecinos del mismo departamento, pero NO considera diferencias en tamaño de población, urgencia o complejidad técnica. Es una pista para preguntar, no una prueba."*

---

## Métricas globales del MVP (post-eval)

| Métrica | Target | Medición |
|---|---|---|
| TPR promedio (3 señales) | ≥ 0.7 | Promedio simple |
| FPR promedio (3 señales) | ≤ 0.2 | Promedio simple |
| Latencia p99 endpoint completo | < 8s | 3 NITs reales × 3 runs |
| Reproducibilidad (mismo NIT, 2 calls en 60s) | 100% (cache) | Diff JSON |
| Tasa de Zod parse failures | 0% | Logs |
| Cobertura tests `aggregator` | ≥ 80% | `c8` o equivalente |

---

## Out of HDD scope (post-hackatón)

- Calibración fina de pesos del aggregator (necesita N≥100 etiquetados).
- Comparación con baseline humano (auditor de Contraloría).
- A/B test de prompts del Traductor para optimizar legibilidad ciudadana.
- Métricas de adopción / engagement del frontend.
