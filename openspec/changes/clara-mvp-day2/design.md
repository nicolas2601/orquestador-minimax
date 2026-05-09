# Design — CLARA MVP Day 2

> Diseño técnico del orquestador agentic. Brownfield: la API SECOP (`api-ronda2.tikno.pro`) ya existe y solo orquestamos sobre ella.

---

## 1. Diagrama de flujo principal — POST /audit

```
┌──────────────────┐
│   CLIENTE        │  Frontend Next.js (Paula+Nathalia)
│ /clara/[nit]     │  fetch('http://localhost:8787/audit', {body: {nit_entidad}})
└────────┬─────────┘
         │ HTTP POST application/json
         ▼
┌─────────────────────────────────────────────────────────────────┐
│ src/api/audit.ts          Hono server :8787                     │
│ ─────────────────────────────────────────────────────────────── │
│ 1. Parse body → AuditRequestSchema.parse()                      │
│    └─ FAIL → 400 {error:'invalid_input', details: zod issues}   │
│ 2. orchestrate(nit)                                             │
│ 3. AuditResponseSchema.parse(result) → 200 JSON                 │
│    └─ FAIL → 500 {error:'internal', request_id}                 │
└────────┬────────────────────────────────────────────────────────┘
         ▼
┌─────────────────────────────────────────────────────────────────┐
│ src/orchestrator.ts       MiniMax-M2.7 agent                    │
│ ─────────────────────────────────────────────────────────────── │
│  step 1 ─ Analizador (LLM + 6 tools)                            │
│  step 2 ─ aggregator(signals, entidad)  ← determinista          │
│  step 3 ─ Traductor (LLM)                                       │
│  step 4 ─ Recomendador (LLM)                                    │
│  step 5 ─ compose AuditResponse + .parse()                      │
└──┬───────────┬───────────┬───────────┬──────────────────────────┘
   │ step 1    │ step 2    │ step 3    │ step 4
   ▼           ▼           ▼           ▼
┌─────────┐ ┌──────────┐ ┌──────────┐ ┌──────────────┐
│Analizador│ │aggregator│ │Traductor │ │Recomendador  │
│(LLM + 6  │ │(determin)│ │(LLM)     │ │(LLM)         │
│ tools)   │ │          │ │          │ │              │
│          │ │ 0 sig →  │ │que_pasa  │ │que_podes_    │
│Signal[]  │ │  empty   │ │que_signi-│ │ hacer[3]     │
│ S-1/2/3  │ │ 1-2 → med│ │ fica     │ │derecho_peti- │
│          │ │ 3 → alta │ │          │ │ cion_md      │
└────┬─────┘ └──────────┘ └──────────┘ └──────────────┘
     │ tool calls (con timeout 8s, cache 60s, Result<T,ToolError>)
     ▼
┌─────────────────────────────────────────────────────────────────┐
│ src/tools/secop.ts                                              │
│   getEntidad(nit)             → /api/v1/entidades/{nit}         │
│   getContratosEntidad(nit)    → /api/v1/entidades/{nit}/...    │
│   getParetoEntidad(nit)       → /api/v1/pareto/entidades        │
│   getAnomaliasFinancieras(n)  → /api/v1/anomalias/financieras   │
│   getObjetosVagos(nit)        → filter local + tsvector         │
│   getRedContratistas(nit, m)  → cruce contratistas              │
└────────┬────────────────────────────────────────────────────────┘
         │ HTTPS GET (timeout 8s)
         ▼
┌─────────────────────────────────────────────────────────────────┐
│ api-ronda2.tikno.pro          (Day 1 infra, NO redeployar)      │
│   FastAPI sobre Postgres 16 con 6.6M filas + 9 índices          │
└─────────────────────────────────────────────────────────────────┘
```

**Roundtrip total target**: p99 < 8s sobre 3 NITs reales. Distribución estimada: 1.5s tools paralelas + 2.0s analizador LLM + 1.5s traductor LLM + 1.0s recomendador LLM + overhead.

---

## 2. Decisiones arquitectónicas (DDD light)

### 2.1 Bounded contexts

| Context | Path | Responsabilidad | Dependencias |
|---|---|---|---|
| **schemas/** | `src/schemas/` | Zod schemas + tipos `z.infer`. Frontera del sistema. | Solo `zod`. Cero dependencias de runtime de negocio. |
| **tools/** | `src/tools/` | Wrappers tipados sobre API SECOP. Result<T, ToolError>. | `fetch` + `schemas/` |
| **agents/** | `src/agents/` | 3 sub-agentes LLM (analizador, traductor, recomendador). | `@anthropic-ai/claude-agent-sdk` + `tools/` + `schemas/` |
| **api/** | `src/api/` | HTTP layer (Hono). Solo I/O y validación. | `hono` + `orchestrator` + `schemas/` |
| **orchestrator** | `src/orchestrator.ts` | Composición de agents + aggregator. Sin tools propias. | `agents/` + `aggregator` + `schemas/` |
| **aggregator** | `src/aggregator.ts` | Pure function. Determinista. Sin LLM. Sin I/O. | Solo `schemas/` |

### 2.2 Reglas de dependencia

- `schemas/` → ningún import interno (raíz).
- `tools/` → solo `schemas/`.
- `agents/` → `tools/` + `schemas/` + SDK.
- `aggregator` → solo `schemas/`.
- `orchestrator` → `agents/` + `aggregator` + `schemas/`. **No toca `tools/` directo** (los agents las consumen).
- `api/` → `orchestrator` + `schemas/`. **No toca `agents/` ni `tools/` directo**.

```
api/  ──>  orchestrator  ──>  agents/  ──>  tools/  ──>  schemas/
                │                              │             ▲
                ├──>  aggregator  ─────────────┴─────────────┘
                └──>  schemas/  ────────────────────────────┘
```

### 2.3 Decisión clave: aggregator es determinista, no LLM

**Trade-off**: el aggregator podría ser un sub-agente más (LLM-judge ponderando severities). Decisión: **NO**.

| Criterio | Determinista ✅ (elegido) | LLM-judge ❌ |
|---|---|---|
| Latencia | <1ms | +800ms |
| Costo | $0 | $0.001 por call |
| Reproducibilidad | 100% | 90% (temperature=1.0) |
| Auditabilidad | Código revisable | Prompt opaco |
| Calibrabilidad HDD | Pesos numéricos editables | Re-prompting manual |

**Conclusión**: para Day 2, mantener aggregator puro. Si en iteración 2 queremos LLM-judge, se introduce como spec separada.

---

## 3. Trade-offs explícitos

### 3.1 Sub-agentes LLM vs detección determinista

Las 3 señales tienen mezclas distintas:

- **S-1 Objeto vago** → 70% determinista (regex sobre `objeto_del_contrato` con tsvector spanish) + 30% LLM (interpretación semántica de borderline cases).
- **S-2 Contratista multi-entidad** → 100% determinista (`GROUP BY documento_proveedor HAVING COUNT(DISTINCT nit_entidad) >= 3`).
- **S-3 Sobrecostos** → 90% determinista (comparativa AVG por departamento + tipo) + 10% LLM (descripción del contexto vecinal).

**Por qué Analizador es LLM agent**: necesita orquestar las 6 tools, decidir qué señales son aplicables a la entidad, y entregar `evidencia` en lenguaje narrativo. La detección cuantitativa la hacen las tools, el LLM solo coordina.

**Por qué Traductor es LLM agent puro**: traducir jerga procurial → español plano colombiano es la tarea cognitiva clave que NO se puede deterministizar con templates sin perder calidad de comunicación ciudadana.

### 3.2 Cache TTL — 60s vs 5min vs none

**Decisión**: cache in-memory de **60s por NIT** dentro de cada call a `tools/`.

| TTL | Pro | Con |
|---|---|---|
| **60s** ✅ | Ahorra retries durante demo (mismo NIT clickeado varias veces) | Inválida después de demo (aceptable) |
| 5min | Más ahorro de costo MiniMax | Datos del SECOP "viejos" durante demo si se reingestan |
| none | Datos siempre frescos | Cada llamada paga el roundtrip ~1.5s extra |

Implementación: `Map<string, {ts: number, data: T}>` por tool. Trivial.

### 3.3 Timeout strategy

- **Tool individual**: 8s (`AbortController`).
- **Sub-agente LLM**: 30s (parámetro `max_tokens`/timeout del SDK).
- **Endpoint total**: sin timeout HTTP — Hono deja al orchestrator decidir. Si orchestrator > 60s, retorna 503 con `request_id`.
- **Retry MiniMax 429**: exponential backoff 3 intentos (250ms, 750ms, 2250ms). Si todos fallan → 503.

### 3.4 Output del LLM: structured vs prompt-only JSON

**Decisión**: usar `zodResponseFormat` o equivalente del SDK cuando el LLM devuelve JSON. Si el SDK del MiniMax-Anthropic compat no lo soporta, fallback a:

```
1. Prompt con ejemplo few-shot del schema
2. Parse de output con Zod
3. Si falla parse → 1 reintento con error message como contexto ("tu output anterior falló porque X")
4. Si segundo intento falla → throw + log
```

---

## 4. Diagrama de dependencias entre módulos

```
                    ┌────────────────┐
                    │  src/api/      │
                    │  audit.ts      │
                    │  server.ts     │
                    └───────┬────────┘
                            │
                            ▼
                    ┌────────────────┐
                    │ orchestrator.ts│◀────┐
                    └───┬────────┬───┘     │
                        │        │         │
              ┌─────────┘        └────┐    │
              ▼                       ▼    │
      ┌──────────────┐         ┌─────────────┐
      │ src/agents/  │         │ aggregator  │
      │ analizador   │         │ .ts         │
      │ traductor    │         └──────┬──────┘
      │ recomendador │                │
      └───────┬──────┘                │
              │                       │
              ▼                       │
      ┌──────────────┐                │
      │ src/tools/   │                │
      │ secop.ts     │                │
      └───────┬──────┘                │
              │                       │
              └───────────┬───────────┘
                          ▼
                  ┌──────────────┐
                  │src/schemas/  │
                  │ audit.ts     │
                  └──────────────┘
```

**Reglas**:
- Las flechas son `import`. Sin ciclos.
- `schemas/` es el único módulo "hoja" — todos importan, nadie es importado por él.
- El test unitario de `aggregator` corre con cero mocks (es función pura).

---

## 5. Threat model corto

| Vector | Vulnerabilidad | Mitigación |
|---|---|---|
| **Input no sanitizado** | NIT con SQL injection / XSS en payload | Zod regex `^\d{8,12}$` en `AuditRequestSchema`. Hono no concatena strings a SQL (no hay SQL local — todo va vía HTTPS a `api-ronda2`). |
| **Rate limit MiniMax** | Demo en vivo dispara 429 | Retry exponential backoff (3 intentos). Cache 60s reduce calls duplicadas. |
| **API SECOP cae** | `api-ronda2.tikno.pro` no responde | Timeout 8s por tool. `Result<T, ToolError>` propagado. Aggregator continúa con las señales disponibles → graceful degradation. |
| **Output del LLM con HTML/scripts** | XSS si el frontend renderiza markdown sin sanitizar | Frontend usa `react-markdown` (sanitiza por defecto). Backend NO escapa — responsabilidad del consumidor. |
| **Secret leak** | `MINIMAX_API_KEY` en logs / commits | `.env` en `.gitignore`. `.env.example` con placeholder. Logs con `[REDACTED]` en headers. |
| **Alucinación de NITs/valores** | LLM inventa números que no están en signals | Reglas en prompt + Zod valida que `entidad.nit` matchea regex. **Datos cuantitativos NUNCA salen del LLM**. |
| **CORS abuso** | Cualquier origen puede llamar el endpoint | CORS habilitado solo para `http://localhost:3000` (frontend Paula). En prod sería el dominio del visor. |
| **DoS por NITs inválidos** | Bot dispara 1000 req/s con NITs random | Out of scope MVP. Cloudflare Tunnel lo absorbe en prod. |

---

## 6. Stack y versiones (resumen)

| Capa | Tech | Versión | Razón |
|---|---|---|---|
| Runtime | Node.js | ≥20 | Top-level await, fetch nativo |
| Lang | TS strict | 5.7+ | `noUncheckedIndexedAccess` |
| HTTP | Hono | 4.6+ | Minimal, tipos fuertes, middleware Zod nativo |
| Validation | Zod | 3.24+ | `.describe()` para LLM JSON schema |
| LLM | `@anthropic-ai/claude-agent-sdk` | 0.1+ | Sub-agents nativos, MiniMax compat 100% |
| Modelo | MiniMax-M2.7 | (único) | Agent Teams + 97% skill adherence + costo bajo |

Sampling **obligatorio**: `temperature: 1.0`, `top_p: 0.95`. NO bajar (degrada output según docs MiniMax).
