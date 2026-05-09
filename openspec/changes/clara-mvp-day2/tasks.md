# Tasks — CLARA MVP Day 2

> Atomic breakdown del workflow Nicolás (`workflows/01-nicolas-backend-2h.md`) en tasks ≤30min.
> Convención: `[N]` = Nicolás, `[J-stub→N]` = Stub que Julián cubre pero Nicolás llena temporalmente si no llegan a T+105.
> Branch: `feat/nicolas-backend`.

---

## Bloque 1 — Setup compartido (T+0 → T+15) · 15 min

### Task 1.1 — Pre-flight checks `[N]` · 5 min

**Pre-flight**:
- [ ] `cd /home/nicolas/orquestador-minimax`
- [ ] `git config user.email "148390091+nicolas2601@users.noreply.github.com"`
- [ ] `git config user.name "Nicolas Moreno"`
- [ ] `git config user.email` imprime el noreply (NO `agenciacreativalab`).
- [ ] `export ANTHROPIC_BASE_URL="https://api.minimax.io/anthropic"`
- [ ] `export ANTHROPIC_AUTH_TOKEN="<MINIMAX_API_KEY>"`
- [ ] `export ANTHROPIC_MODEL="MiniMax-M2.7"`
- [ ] `curl -s https://api-ronda2.tikno.pro/health | jq` retorna `{"status":"ok","db":true,"snapshot":"2026-05-06"}`
- [ ] `node --version` ≥ 20.
- [ ] `pnpm --version` o `npm i -g pnpm`.

**Done criteria**: las 9 checks anteriores pasan en una sola sesión de terminal.

**Bloquea**: 1.2.

---

### Task 1.2 — Scaffold backend + deps `[N]` · 10 min

**Impl**:
- [ ] Crear estructura `src/{schemas,tools,agents,api}` + `tests/`.
- [ ] `package.json` con deps: `@anthropic-ai/claude-agent-sdk`, `@anthropic-ai/sdk`, `hono`, `@hono/node-server`, `zod`, `tsx`, `typescript@5.7`.
- [ ] `tsconfig.json` con `strict: true`, `noUncheckedIndexedAccess: true`, `noImplicitOverride: true`.
- [ ] `.env.example` con las 3 vars MiniMax (placeholders).
- [ ] `.gitignore` con `.env`, `node_modules/`, `dist/`.
- [ ] README mínimo con sección "Quick start" (curl placeholder).
- [ ] Stubs vacíos con `// TODO: bloque N` en cada `src/agents/*.ts`, `src/orchestrator.ts`, `src/aggregator.ts`, `src/api/audit.ts`, `src/tools/secop.ts`.

**Test**:
- [ ] `pnpm install` corre sin error.
- [ ] `pnpm typecheck` (alias de `tsc --noEmit`) pasa con stubs vacíos.

**Done criteria**:
- `pnpm install && pnpm typecheck` ambos pasan.
- `git status` muestra los archivos pero NO `node_modules/` ni `.env`.
- Commit `chore: backend scaffold` pushed a `feat/nicolas-backend` para que Julián pueda `git pull` y arrancar su Bloque 1.

**Bloquea**: 2.1, y desbloquea a Julián para empezar tools.

---

## Bloque 2 — Schemas Zod + Aggregator (T+15 → T+45) · 30 min

### Task 2.1 — `src/schemas/audit.ts` `[N]` · 15 min

**Pre-flight**:
- [ ] `Skill("skill-resolver")` invocado.
- [ ] `Skill("strict-tdd")` invocado.
- [ ] `mcp__context7__query-docs zod` con query "describe and infer types".

**Impl**:
- [ ] `AuditRequestSchema` = `z.object({ nit_entidad: z.string().regex(/^\d{8,12}$/).optional(), contract_id: z.string().optional() }).refine(d => d.nit_entidad || d.contract_id, "uno requerido")`.
- [ ] `SignalSchema` con `id: z.enum(["S-1","S-2","S-3"])`, `nombre`, `evidencia: z.string().min(1)`, `severity: z.enum(["baja","media","alta"])`.
- [ ] `EntidadSchema` con `nombre`, `nit`, `departamento`.
- [ ] `AccionCiudadanaSchema` con `titulo`, `descripcion`, `esfuerzo: z.enum(["bajo","medio","alto"])`.
- [ ] `AuditResponseSchema` compuesto con `entidad`, `que_pasa: z.string().max(800)`, `que_significa: z.string().max(1000)`, `que_podes_hacer: z.array(AccionCiudadanaSchema).length(3)`, `evidencia: z.object({ contratos_revisados: z.number().int().nonnegative(), señales_disparadas: z.array(SignalSchema), candidato_fuerte: z.boolean() })`, `derecho_peticion_md: z.string().min(50)`.
- [ ] Exportar tipos `z.infer<typeof X>` para cada schema.
- [ ] `.describe()` en cada campo para que el LLM y el frontend los entiendan.

**Test**:
- [ ] `tests/schemas.test.ts` con `node --test`: parse válido, parse inválido (NIT corto), parse de respuesta de éxito mockeada.

**Done criteria**:
- `pnpm test tests/schemas.test.ts` pasa (3+ tests).
- `tsc --noEmit` pasa.
- Commit `feat(schemas): zod schemas para AuditRequest/Response/Signal` pushed.
- **Sync point T+15**: avisar en chat del equipo. Paula importa los tipos.

**Bloquea**: 2.2, 3.1, 4.1.

---

### Task 2.2 — `src/aggregator.ts` `[N]` · 15 min

**Pre-flight**:
- [ ] Strict TDD: 1 test antes de la función.

**Impl**:
- [ ] `aggregate(signals: Signal[], entidad: Entidad): AggregatorState` donde `AggregatorState` tiene `severity_global: "baja"|"media"|"alta"`, `candidato_fuerte: boolean`, `mensaje_base: string` (template para Traductor).
- [ ] Reglas:
  - 0 señales → `severity_global = "baja"`, `candidato_fuerte = false`, `mensaje_base = "no se detectaron alertas críticas..."`.
  - 1-2 señales → `severity_global = "media"`, `candidato_fuerte = false`, `mensaje_base` enumera las señales.
  - 3 señales → `severity_global = "alta"`, `candidato_fuerte = true`, `mensaje_base` resalta la coincidencia.
- [ ] Función pura. Sin LLM. Sin I/O. Sin imports excepto `schemas/`.

**Test**:
- [ ] `tests/aggregator.test.ts` con 5 casos: 0 sig, 1 sig, 2 sig, 3 sig, mismo id duplicado (debería tratarse como 1).

**Done criteria**:
- `pnpm test tests/aggregator.test.ts` pasa (≥5 tests).
- Cobertura ≥80% (todos los branches cubiertos).
- Commit `feat(aggregator): determinista por count de señales` pushed.

**Bloquea**: 3.2.

---

## Bloque 3 — Orquestador (T+45 → T+90) · 45 min

### Task 3.1 — Stubs de los 3 sub-agentes `[J-stub→N]` · 10 min

**Pre-flight**:
- [ ] Confirmar con Julián si llegará a T+90 con sus 3 sub-agentes.
- [ ] Si SÍ → skip esta task, esperar a su PR.
- [ ] Si NO o duda → ejecutar como contingencia.

**Impl** (stubs determinísticos para destrabar al orchestrator):
- [ ] `src/agents/analizador.ts`: `export async function analizar(nit: string): Promise<Signal[]>` que retorna 2 signals fake basadas en hardcoded mapping `nit → signals[]` para los 3 NITs reales de smoke.
- [ ] `src/agents/traductor.ts`: `export async function traducir(state, signals): Promise<{que_pasa, que_significa}>` con template fijo (sin LLM).
- [ ] `src/agents/recomendador.ts`: `export async function recomendar(entidad, signals): Promise<{que_podes_hacer, derecho_peticion_md}>` con template estático (3 acciones bajo/medio/alto + derecho de petición de plantilla).

**Test**:
- [ ] Smoke: `import` desde `orchestrator.ts` compila.

**Done criteria**:
- Stubs compilan.
- Documentar en commit que son stubs: `feat(agents): stubs deterministas (deuda: reemplazar con LLM de Julián)`.

**Bloquea**: 3.2.

---

### Task 3.2 — `src/orchestrator.ts` `[N]` · 25 min

**Pre-flight**:
- [ ] `mcp__context7__query-docs claude-agent-sdk` query "subagents query options".
- [ ] `mcp__context7__query-docs anthropic-sdk-typescript` query "messages.create with retry".

**Impl**:
- [ ] `export async function orchestrate(nit: string): Promise<AuditResponse>`:
  1. `const entidad = await getEntidad(nit)` (tool — si falla → throw early con error tipado).
  2. `const signals = await analizar(nit)` (sub-agente).
  3. `const state = aggregate(signals, entidad)` (función pura).
  4. `const { que_pasa, que_significa } = await traducir(state, signals)`.
  5. `const { que_podes_hacer, derecho_peticion_md } = await recomendar(entidad, signals)`.
  6. `return AuditResponseSchema.parse({ entidad, que_pasa, que_significa, que_podes_hacer, evidencia: { contratos_revisados, señales_disparadas: signals, candidato_fuerte: state.candidato_fuerte }, derecho_peticion_md })`.
- [ ] Sampling MiniMax: temperature=1.0, top_p=0.95 al instanciar el SDK.
- [ ] Retry 429 con exponential backoff (250/750/2250ms, max 3).
- [ ] Logging `console.log("[orchestrator] step=X nit=Y elapsed=Zms")` en cada step.
- [ ] Si signals.length === 0 → mensaje fijo en `que_pasa` (skip Traductor parcial).
- [ ] Si tool falla → graceful degradation (continuar con señales restantes).

**Test**:
- [ ] `tests/orchestrator.test.ts` con mocks de los 3 sub-agentes:
  - happy path: 2 señales fake → `AuditResponseSchema.safeParse(result).success === true`.
  - 0 señales → `que_pasa` con mensaje fijo.
  - tool throws → continúa con señales disponibles.

**Post-impl**:
- [ ] `Agent(subagent_type="judgment-day")` review adversarial sobre `orchestrator.ts`.

**Done criteria**:
- `pnpm test tests/orchestrator.test.ts` pasa (≥3 tests).
- `tsc --noEmit` pasa.
- Commit `feat(orchestrator): MiniMax-M2.7 con 3 sub-agentes + retry 429` pushed.

**Bloquea**: 4.1.

---

### Task 3.3 — Reemplazo de stubs por LLM real `[N+J coordinación]` · 10 min (si Julián entrega a tiempo)

**Pre-flight**:
- [ ] Julián hizo PR de `agents/analizador.ts` LLM real.
- [ ] `git pull origin main`.

**Impl**:
- [ ] Verificar que la firma de `analizar(nit)` coincide con la del stub.
- [ ] Si firma cambió → adaptar `orchestrator.ts`.
- [ ] Repetir tests del 3.2 con el LLM real.

**Done criteria**:
- Tests del orchestrator pasan con LLM de Julián.
- Commit `feat(orchestrator): integra agents reales de Julián`.

---

## Bloque 4 — Endpoint POST /audit + Smoke E2E (T+90 → T+120) · 30 min

### Task 4.1 — `src/api/audit.ts` + `src/api/server.ts` `[N]` · 15 min

**Pre-flight**:
- [ ] `mcp__context7__query-docs hono` query "POST endpoint with zod validation".

**Impl `src/api/audit.ts`**:
- [ ] Hono router con `POST /audit`.
- [ ] `c.req.json()` → `AuditRequestSchema.safeParse()`.
- [ ] Si falla → `c.json({error: "invalid_input", details: parse.error.issues}, 400)`.
- [ ] Si pasa → `await orchestrate(parsed.data.nit_entidad!)`.
- [ ] Try/catch tipado:
  - `LLMUnavailableError` → 503.
  - `unknown` → 500 con `request_id` (uuid).
- [ ] Validar output con `AuditResponseSchema.parse()` antes de `c.json(result, 200)`.
- [ ] CORS habilitado para `http://localhost:3000`.

**Impl `src/api/server.ts`**:
- [ ] `serve({fetch: app.fetch, port: 8787})`.
- [ ] `console.log("[server] CLARA :8787 ready")`.

**Test**:
- [ ] `tests/api.test.ts` con `app.request()` (Hono test helper):
  - POST con body válido → 200.
  - POST con body inválido → 400.
  - POST con NIT que mock-falla en LLM → 503.

**Done criteria**:
- `pnpm dev` (`tsx watch src/api/server.ts`) arranca sin error.
- `curl -X POST localhost:8787/audit -d '{"nit_entidad":"890201213"}' -H 'Content-Type: application/json'` retorna 200 con JSON válido.
- Commit `feat(api): POST /audit con Hono + Zod + retry/error handling`.

**Bloquea**: 4.2.

---

### Task 4.2 — Smoke E2E con 3 NITs reales `[N]` · 10 min

**Pre-flight**:
- [ ] `pnpm dev` corriendo en :8787.
- [ ] Backend completo (Bloques 1-3 mergeados).
- [ ] Verificar NITs reales con `curl https://api-ronda2.tikno.pro/api/v1/entidades/890201213` retorna data.

**Impl**:
- [ ] Crear `scripts/smoke.sh`:
  ```
  for NIT in 890201213 890501434 890205565; do
    echo "=== $NIT ==="
    curl -s -X POST localhost:8787/audit \
      -H 'Content-Type: application/json' \
      -d "{\"nit_entidad\":\"$NIT\"}" | jq '.entidad, .evidencia.señales_disparadas | length'
  done
  ```
- [ ] Correr `bash scripts/smoke.sh`.

**Test/Validación**:
- [ ] Los 3 NITs retornan 200.
- [ ] Cada respuesta cumple `AuditResponseSchema` (validar con `node -e "..."`).
- [ ] Latencia individual < 8s (medir con `time curl ...`).
- [ ] Si algún NIT falla → debug rápido, fallback a stubs deterministas para ese NIT.

**Done criteria**:
- 3/3 NITs pasan smoke.
- `eval/smoke-results.json` guardado con outputs reales.
- Commit `chore(smoke): 3 NITs Santander pasan E2E`.

**Bloquea**: 4.3.

---

### Task 4.3 — README + cierre `[N]` · 5 min

**Impl**:
- [ ] README con secciones:
  - Quick start: 3 env vars + `pnpm install` + `pnpm dev`.
  - Curl de ejemplo con un NIT real.
  - Estructura de carpetas.
  - Link a `openspec/project.md` y este `change/`.
- [ ] `mem_save` con título "CLARA backend completo · 2026-05-09" y body con: bloques completados, smoke results, decisiones técnicas clave, pendientes post-hackatón.

**Done criteria**:
- README ejecutable: copy-paste de comandos arranca el backend desde cero.
- `git push` final a `feat/nicolas-backend`.
- PR contra `main` abierto con descripción enlazando este change folder.
- Notificar al equipo en chat: "backend completo, smoke 3/3 verde".

---

## Dependencies (DAG)

```
1.1 → 1.2 → ┬─→ 2.1 → ┬─→ 2.2 → ┐
            │         │         │
            │         │  (sync) │
            │         └────→ Paula importa schemas
            │                   │
            └─→ Julián tools  ──┴─→ 3.1 (stubs si Julián no llega)
                                    │
                                    ▼
                                  3.2 → 3.3 (opt si Julián llega)
                                    │
                                    ▼
                                  4.1 → 4.2 → 4.3
```

---

## Sync points (de `CONTEXT.md` §workflows)

| T+ | Quién | Qué | Task asociado |
|---|---|---|---|
| **T+15** | Backend (N+J) | Schemas Zod listos → Frontend importa | 2.1 done |
| **T+30** | Todos | Status check chat | (entre 2.2 y 3.1) |
| **T+60** | Backend → Frontend | Endpoint stable (con stub) | 4.1 done con stubs |
| **T+90** | Frontend | Frontend entrega, smoke E2E arranca | 3.2 done |
| **T+120** | Todos | Smoke E2E completo · 3 NITs verde | 4.2 done |

---

## Anti-patterns

- ❌ NO uses `any` en TS — strict mode siempre.
- ❌ NO inventes NITs ni valores; SIEMPRE vienen de tools de Julián.
- ❌ NO commits con `agenciacreativalab` (regla persistida en Engram #226).
- ❌ NO bajes `temperature` de MiniMax debajo de 1.0 (degrada output).
- ❌ NO importes librerías que NO estén en `package.json` ya pactado.
- ❌ NO añadas observability fancy en estas 2h — basta `console.log` con prefix `[orchestrator]`.
- ❌ NO commitees `.env` ni `node_modules/`.

---

## Checklist final (T+120) — Definition of Done global

- [ ] Commit final pushed a `feat/nicolas-backend`.
- [ ] PR contra `main` abierto.
- [ ] README ejecutable.
- [ ] 3 NITs smoke 3/3 verde.
- [ ] Co-authors en commits cross-track.
- [ ] `mem_save` de cierre.
- [ ] `pnpm typecheck && pnpm test` ambos verdes.
