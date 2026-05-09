# perf.md — CLARA MVP Day 2 · Performance Plan

> Ventana 3h hackatón · Reto GobIA Auditor SECOP II · MVP-first, NO sobre-engineering.
> Foco: optimizar `POST /audit` que encadena tools SECOP → analizador (LLM) → aggregator → traductor (LLM) → recomendador (LLM).

---

## 1. Análisis de cuellos de botella (esperados)

Hot path del request `POST /audit` (cold cache, 3 señales detectadas):

```
[client] ──POST──> [Hono]
                     │
                     ├── (1) tools.getEntidad(nit)        ──> api-ronda2.tikno.pro    ~300ms
                     ├── (2) tools.getContratosEntidad    ──> api-ronda2.tikno.pro    ~500ms (payload mayor)
                     │
                     ├── (3) analizador (LLM)             ──> MiniMax M2.7            ~2000ms
                     │     └─ posible tool call extra     ──> api-ronda2              ~300ms
                     │
                     ├── (4) aggregator (puro JS)                                     ~5ms
                     │
                     ├── (5) traductor (LLM)              ──> MiniMax M2.7            ~2000ms
                     ├── (6) recomendador (LLM)           ──> MiniMax M2.7            ~2000ms
                     │
                     └── (7) Zod parse + serialize JSON                               ~10ms
                                                                          TOTAL ~7-9s P50 cold
```

| Etapa | P50 estimado | P99 estimado | Optimización aplicable |
|---|---|---|---|
| (1) getEntidad | 300ms | 1500ms | ✅ Paralelo con (2) · ✅ Cache TTL 60s · ✅ keep-alive |
| (2) getContratosEntidad | 500ms | 1500ms | ✅ Paralelo con (1) · ✅ Cache · ✅ keep-alive · payload grande, considerar `?limit=50` |
| (3) Analizador LLM | 2000ms | 5000ms | ✅ `max_tokens=1000` · 💡 Streaming a frontend |
| (3b) Tool call extra del LLM | 300ms | 1500ms | ✅ Reusar cache de (2) en lugar de re-fetch |
| (5) Traductor LLM | 2000ms | 5000ms | ✅ `max_tokens=800` · ✅ Skip si `signals.length === 0` |
| (6) Recomendador LLM | 2000ms | 5000ms | ✅ `max_tokens=1200` · ✅ Skip si `signals.length === 0` |
| (7) Zod + serialize | 10ms | 30ms | ✅ Solo en boundaries (HTTP in/out, tool out, LLM JSON) |
| Conexión TCP a api-ronda2 | 50-100ms × N | 200ms × N | ✅ undici Agent o native fetch keep-alive |

**Bottleneck principal**: 3 llamadas LLM secuenciales = ~6s en el camino crítico. Esto NO se paraleliza (traductor depende de analizador, recomendador depende de aggregator).

**Bottleneck secundario**: ausencia de keep-alive. 6 tools posibles × 80ms TCP handshake = ~500ms desperdiciados.

**Bottleneck terciario**: re-fetch de contratos dentro del recomendador si no compartimos cache con el analizador.

---

## 2. Optimizaciones aplicables al MVP (3h)

Solo lo que se implementa HOY. Sin abstracciones futuras.

### ✅ DEBE aplicar (coder, hoy)

**a) Promise.all paralelo en orchestrator**
`getEntidad(nit)` y `getContratosEntidad(nit)` no dependen entre sí — el NIT ya viene validado por Zod. Lanzarlas en paralelo ahorra ~300ms del camino crítico.

```
ANTES (secuencial):  getEntidad → getContratos → analizador  (300 + 500 + 2000 = 2800ms)
DESPUÉS (paralelo):  Promise.all([getEntidad, getContratos]) → analizador  (max(300,500) + 2000 = 2500ms)
```

**b) Pre-fetch + cache compartido entre Analizador y Recomendador**
El Recomendador suele necesitar los mismos contratos que vio el Analizador. Pasar el resultado como parámetro al sub-agente en vez de dejar que cada LLM dispare su propio tool call. Ahorro ~300-500ms.

**c) In-memory cache TTL 60s en tools**
`Map<string, { value, expiresAt }>` con clave = `${endpoint}:${params}`. HIT RATE objetivo en demo ≥80% (Nicolás precarga 3 NITs antes del pitch). Suficiente para la ventana del demo. **NO Redis**.

**d) HTTP keep-alive**
Configurar undici Agent global o usar `fetch` con `keepAlive: true`. Reusar conexión TCP a `api-ronda2.tikno.pro` ahorra ~80ms × N tools = ~500ms en hot path. En Node 20+ con undici nativo basta `setGlobalDispatcher(new Agent({ keepAliveTimeout: 30000 }))`.

**e) Lazy LLM (skip traductor + recomendador si 0 señales)**
Si `signals.length === 0`, el orchestrator devuelve plantilla fija "no se detectaron alertas en esta entidad" SIN llamar a Traductor ni Recomendador. Ahorro ~4s. Workflow ya documenta esto — confirmar que el coder lo respeta.

**f) AbortController con timeout 8s en cada tool**
Evita cuelgues por API SECOP lenta. `setTimeout(8000)` + `controller.abort()`. Tool timeout retorna error tipado, orchestrator decide skip o reintentar (graceful degradation).

**g) MiniMax `max_tokens` calibrado**
Cortar latencia y costo. Valores recomendados:
- Analizador: `max_tokens=1000` (output JSON con señales)
- Traductor: `max_tokens=800` (que_pasa 800 chars + que_significa 1000 chars + slack)
- Recomendador: `max_tokens=1200` (acciones + derecho_peticion_md plantilla)

**h) Validación Zod solo en boundaries**
- HTTP input ✅
- HTTP output ✅
- Tool output (lo que vuelve de api-ronda2) ✅
- LLM output cuando es JSON estructurado ✅
- Entre módulos internos del backend ❌ (TS strict basta, redundante)

### 💡 Post-hackatón (NO ahora)

- Streaming SSE del LLM al frontend (Hono lo soporta, pero `<CitizenOutput>` consume JSON entero — no aporta UX hoy).
- Cache distribuido (Redis).
- Connection pool a Postgres (no hablamos directo con DB).
- Compresión gzip (responses <10KB no justifican CPU).
- OTel tracing.

---

## 3. Targets de latencia (P50 / P95 / P99)

Para `POST /audit` end-to-end:

| Escenario | P50 | P95 | P99 | Notas |
|---|---|---|---|---|
| **Cold cache, 3 señales** | 7-9s | 12s | 18s | 3 LLM calls + 3-4 HTTP. Camino crítico = sum(LLMs) |
| **Warm cache (≤60s)** | 4-6s | 8s | 12s | Tools cacheadas, solo paga LLM |
| **0 señales (skip Trad+Reco)** | 3-4s | 5s | 7s | Solo Analizador + tools |
| **Demo en vivo (NIT precacheado)** | <2s | <3s | <4s | Pre-warm ANTES del pitch |
| **Determinista (CLARA_USE_DETERMINISTIC=1)** | 1-2s | 3s | 4s | Sin LLM — fallback si MiniMax cae |

**Camino crítico inmutable en MVP**: ~6s de los 3 LLM calls secuenciales. No hay forma de reducirlo sin cambiar arquitectura (ej: 1 prompt monolítico). Los demás 1-3s SÍ se pueden recortar con (a)-(h).

---

## 4. Trade-offs

| Decisión | Trade-off | Por qué OK en MVP |
|---|---|---|
| Cache TTL 60s | freshness vs latency | Snapshot SECOP es estático del 2026-05-06 — no hay updates en demo |
| In-memory Map (no Redis) | no sobrevive restart | Demo es 1 instancia única. Restart = pre-warm de nuevo |
| `temperature=1.0` fijo en MiniMax | NO podemos optimizar latencia LLM bajándolo | Docs MiniMax dicen que `<1.0` degrada output (D-03 + project.md) |
| 3 LLMs secuenciales | ~6s mínimo | Traductor depende de Analizador. No se paraleliza sin perder contexto |
| Sin streaming | UX "spinner 7s" | Frontend de Paula consume JSON entero. Streaming requiere refactor que no cabe en 90min |
| Determinista vs LLM | output más rígido | `CLARA_USE_DETERMINISTIC=1` es plan B — activar SOLO si MiniMax tiene latencia mala el día del pitch |

---

## 5. Demo prep checklist (para Nicolás antes del pitch)

- [ ] **Pre-warm cache**: hacer `POST /audit` a los 3 NITs reales 60s antes del demo
  - `890201213` (Alcaldía Bucaramanga)
  - `890501434` (Floridablanca)
  - `890205565` (Gobernación Santander)
- [ ] Verificar `curl https://api-ronda2.tikno.pro/health` → 200 + `snapshot:"2026-05-06"`
- [ ] Verificar `curl localhost:8787/health` (o el que el endpoint exponga) → 200
- [ ] Tener fallback determinista listo (`CLARA_USE_DETERMINISTIC=1`) por si MiniMax cae o tiene P99 alto
- [ ] Logging mínimo: `console.log('[orchestrator] req=' + request_id + ' took=' + ms + 'ms')` en orchestrator.ts
- [ ] Tab de pestaña con respuesta JSON ya cargada como respaldo si la red del venue falla
- [ ] Verificar que `keep-alive` está activo: `node --expose-internals` + log de socket reuse, o simplemente correr 2 requests seguidos y medir delta

---

## 6. NO hacer (anti-patterns para MVP)

- ❌ **NO Redis** — overkill para 3h. `Map<string, {value, expiresAt}>` basta.
- ❌ **NO worker threads** — Hono single-thread está OK para demo (1 RPS).
- ❌ **NO observability fancy** (OTel, traces, Prometheus) — solo `console.log` con `request_id`.
- ❌ **NO compresión gzip** — responses JSON <10KB. CPU > beneficio.
- ❌ **NO connection pool DB** — el backend NO habla con Postgres directo. Solo HTTP a api-ronda2.
- ❌ **NO streaming SSE** — `<CitizenOutput>` consume JSON entero, no se aprovecha hoy.
- ❌ **NO bajar `temperature` de MiniMax** — degrada output (project.md regla obligatoria).
- ❌ **NO retry agresivo** en MiniMax — máx 3 con exponential backoff (workflow ya lo dice). Más reintentos = más latencia P99.
- ❌ **NO Zod entre módulos internos** — solo en boundaries. Redundante con TS strict.
- ❌ **NO logs de payload completo** — son grandes y entorpecen debug. Solo `request_id + duration_ms + signals_count`.

---

*Plan vivo — actualizar si el coder identifica un bottleneck no listado durante implementación.*
*Equipo Syntax Error · Hackathon Colombia 5.0 Day 2 · Reto GobIA Auditor SECOP II · MVP-first.*
