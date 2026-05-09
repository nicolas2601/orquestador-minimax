# Workflow — Nicolás · 🟦 Backend Capitán · 2h

> Schemas Zod compartidos · Orquestador MiniMax · Aggregator · Endpoint `POST /audit`

## Identidad del proyecto

- **Producto**: CLARA — Contratos en Lenguaje Real y Abierto
- **Tu rol**: Capitán técnico. Defines tipos, integras, expones el endpoint final
- **Tu output al final de las 2h**: endpoint en vivo que recibe `{nit_entidad}` y devuelve JSON con `que_pasa / que_significa / que_podes_hacer / evidencia / derecho_peticion_md`
- **Compañero de track**: Julián (hace tools + 3 sub-agentes; vos los integrás)

## Pre-flight (5 min)

```bash
cd /home/nicolas/orquestador-minimax

# 1. Git config con email correcto (NUNCA agenciacreativalab)
git config user.email "148390091+nicolas2601@users.noreply.github.com"
git config user.name "Nicolas Moreno"

# 2. Verificar
git config user.email   # debe imprimir el noreply, NO agenciacreativalab

# 3. Env vars MiniMax (export en ~/.zshrc o .env local)
export ANTHROPIC_BASE_URL="https://api.minimax.io/anthropic"
export ANTHROPIC_AUTH_TOKEN="<MINIMAX_API_KEY>"   # pedirla al equipo
export ANTHROPIC_MODEL="MiniMax-M2.7"

# 4. Verificar acceso a infra
curl -s https://api-ronda2.tikno.pro/health | jq
# Debe responder {"status":"ok","db":true,"snapshot":"2026-05-06"}

# 5. Node 20+ y pnpm
node --version       # debe ser >= 20
pnpm --version || npm install -g pnpm
```

Pega esto en Claude Code para arrancar:

```
Skill("skill-resolver")
mem_search "CLARA orquestador-minimax"
Read /home/nicolas/orquestador-minimax/CONTEXT.md
```

---

## Bloque 1 — Setup compartido con Julián (T+0 → T+15)

**Output**: scaffold del proyecto Backend con estructura clara, deps instaladas.

**Prompt para Claude Code**:

```
Estoy trabajando en CLARA (ver /home/nicolas/orquestador-minimax/CONTEXT.md). Soy Nicolás, capitán backend.

Bloque 1 de mi workflow (15 min): scaffold el backend en /home/nicolas/orquestador-minimax/src/ con la siguiente estructura:

src/
├── schemas/audit.ts         # Zod schemas (mi responsabilidad, bloque 2)
├── tools/                   # Wrappers SECOP API (Julián, bloque 2)
├── agents/                  # 3 sub-agentes (Julián, bloques 3-4)
│   ├── analizador.ts
│   ├── traductor.ts
│   └── recomendador.ts
├── orchestrator.ts          # Mío, bloque 3
├── aggregator.ts            # Mío, bloque 2
└── api/
    └── audit.ts             # Mi endpoint, bloque 4

Adicional:
- package.json con deps: @anthropic-ai/claude-agent-sdk @anthropic-ai/sdk hono zod
- tsconfig.json con strict: true
- .env.example con las 3 vars MiniMax
- README.md mínimo con curl de ejemplo

ANTES de generar código, invoca:
1. Skill("skill-resolver")
2. mcp__context7__resolve-library-id { libraryName: "claude-agent-sdk" }
3. mcp__context7__query-docs con ese id, query: "create agent with tools and sub-agents"

NO generes lógica todavía — solo scaffold + deps + comentarios "// TODO: bloque N".
Después haz `cd backend && pnpm install` y verificá `pnpm typecheck` que compila vacío.
```

**Skills/Agents a invocar**:
- `Skill("skill-resolver")` (obligatorio al inicio)
- `Skill("claude-api")` (para patterns Anthropic SDK)
- `Agent(subagent_type="backend-dev")` si necesitas paralelizar archivos

**Documentación obligatoria via Context7**:
- `claude-agent-sdk` — patrón de orquestador con sub-agentes
- `hono` — endpoints minimal en TS

**DoD del bloque**:
- [ ] `pnpm install` corre sin error en backend/
- [ ] `pnpm typecheck` pasa
- [ ] `git add . && git commit -m "chore: backend scaffold"` con co-authors
- [ ] Publicado en `main` (Julián hace `git pull` y arranca su bloque 1)

---

## Bloque 2 — Schemas Zod + Aggregator (T+15 → T+45)

**Output**: tipos compartidos backend↔frontend + lógica que combina hallazgos en output ciudadano.

**Prompt para Claude Code**:

```
Bloque 2 de mi workflow CLARA. 30 min.

TAREA A: src/schemas/audit.ts
Define con Zod los siguientes schemas (con .describe() en cada campo para que el LLM y el frontend los entiendan):

1. AuditRequestSchema:
   { nit_entidad: string (10-12 chars), contract_id?: string }

2. SignalSchema:
   { id: 'S-1' | 'S-2' | 'S-3', nombre: string, evidencia: string, severity: 'baja' | 'media' | 'alta' }

3. AuditResponseSchema:
   {
     entidad: { nombre: string, nit: string, departamento: string },
     que_pasa: string (markdown, max 800 chars),
     que_significa: string (markdown, max 1000 chars),
     que_podes_hacer: Array<{ titulo, descripcion, esfuerzo: 'bajo'|'medio'|'alto' }>,
     evidencia: { contratos_revisados: number, señales_disparadas: SignalSchema[] },
     derecho_peticion_md: string (markdown listo para descargar)
   }

Exporta tipos TS con z.infer.

TAREA B: src/aggregator.ts
function aggregate(signals: Signal[], entidad: Entidad): { que_pasa, que_significa, que_podes_hacer }
  - Recibe los hallazgos del Analizador (output de Julián)
  - NO llama LLM (eso lo hace el Traductor)
  - Solo prepara el "estado" para el Traductor + Recomendador
  - Reglas:
    · Si hay 0 señales → mensaje de "todo en orden aparente"
    · Si hay 1-2 señales → severity media
    · Si hay 3 señales → severity alta + flag "candidato fuerte"

ANTES:
- Skill("skill-resolver")
- Skill("strict-tdd") y aplicalo: 1 test antes de cada función
- mcp__context7__query-docs zod para .describe() y z.infer

Tests en tests/aggregator.test.ts con `pnpm test` (usa node --test + tsx).
NO uses 'any' ni 'as'. Strict mode obligatorio.
```

**Skills/Agents**:
- `Skill("strict-tdd")` — RED → GREEN → REFACTOR
- `Skill("claude-api")` — para tipo `MessageParam` de Anthropic
- `Agent(subagent_type="tester")` para generar tests si hay tiempo

**Sync point T+15**: cuando termines `src/schemas/audit.ts`, hacé `git push` y **avisá en el chat del equipo** para que Paula lo importe.

**DoD del bloque**:
- [ ] `pnpm test` (incluye tests/aggregator.test.ts) pasa
- [ ] `tsc --noEmit` pasa
- [ ] Commit + push: `feat(schemas): zod schemas + aggregator logic`

---

## Bloque 3 — Orquestador agent (T+45 → T+90)

**Output**: agente principal que recibe NIT, despacha a los 3 sub-agentes (que está haciendo Julián), consolida output.

**Prompt para Claude Code**:

```
Bloque 3 de mi workflow CLARA. 45 min.

TAREA: src/orchestrator.ts

Implementa el orquestador con @anthropic-ai/claude-agent-sdk apuntando a MiniMax M2.7.

Flujo:
1. Recibe { nit_entidad } parseado por AuditRequestSchema
2. Despacha al Analizador (sub-agente de Julián, src/agents/analizador.ts) → devuelve Signal[]
3. Llama a aggregator(signals, entidad) → estado
4. Despacha al Traductor (Julián) → reescribe estado a lenguaje plano (que_pasa + que_significa)
5. Despacha al Recomendador (Julián) → genera que_podes_hacer + derecho_peticion_md
6. Compone AuditResponseSchema y valida con .parse() antes de retornar

Sampling MiniMax: temperature=1.0, topP=0.95 (NO bajar a 0).

Manejo de errores:
- Si Analizador devuelve 0 señales → skip Traductor para esa parte, devolvé mensaje "no se detectaron alertas en esta entidad"
- Si MiniMax falla con 429 (rate limit) → reintento con exponential backoff (max 3)
- Si tool del Analizador falla → log + continuar con las señales disponibles (graceful degradation)

ANTES:
1. Skill("skill-resolver")
2. mcp__context7__query-docs claude-agent-sdk { query: "subagents query options" }
3. mcp__context7__query-docs anthropic-sdk-typescript { query: "messages.create with retry" }

Después de codear:
4. Agent(subagent_type="judgment-day") con un blob del archivo para review adversarial
```

**Skills/Agents**:
- `Skill("claude-api")`
- `Agent(subagent_type="backend-dev")` para sub-tareas
- `Agent(subagent_type="judgment-day")` al final del bloque para review

**DoD del bloque**:
- [ ] El orquestador compila y se puede importar
- [ ] Los stubs de los 3 sub-agentes (que Julián está haciendo) compilan también
- [ ] Mock test: con un Analizador stub que devuelve 2 señales fake, el orquestador retorna AuditResponseSchema válido
- [ ] Commit + push

---

## Bloque 4 — Endpoint POST /audit + smoke E2E (T+90 → T+120)

**Output**: endpoint Hono expuesto en `:8787`, recibe POST con NIT, llama orquestador, devuelve JSON. Demo en vivo con 3 NITs reales.

**Prompt para Claude Code**:

```
Bloque 4 de mi workflow CLARA. 30 min. ÚLTIMO BLOQUE.

TAREA A: src/api/audit.ts (servidor Hono)
- POST /audit con body validado por AuditRequestSchema
- 200 → AuditResponseSchema
- 400 → { error: 'invalid_input', details: zod issues }
- 500 → { error: 'internal', request_id }
- CORS habilitado para http://localhost:3000 (frontend de Paula)

TAREA B: src/api/server.ts arranca Hono en puerto 8787
TAREA C: README.md actualizado con:
  - export ANTHROPIC_* (3 vars)
  - cd backend && pnpm dev   (tsx watch src/server.ts en :8787)
  - curl POST de ejemplo con 3 NITs reales:
    · 890201213 (Alcaldía Bucaramanga) [verificar NIT real con curl al endpoint /api/v1/entidades/{nit}]
    · 890501434 (Floridablanca, verificar)
    · 890205565 (Gobernación Santander, verificar)

TAREA D: Smoke E2E
- Arrancar `cd backend && pnpm dev` (puerto 8787)
- curl POST /audit con cada NIT
- Validar que la respuesta cumple AuditResponseSchema
- Si falla algún NIT → debug rápido o caché manual

Si Julián no terminó alguno de los 3 sub-agentes para T+105, hacer fallback:
- Analizador no listo → query SQL directo a Postgres del lado del orchestrator (deuda técnica documentada)
- Traductor no listo → texto formateado con plantilla fija (no LLM)
- Recomendador no listo → derecho_peticion_md con template estático (sin personalización LLM)

ANTES:
1. Skill("skill-resolver")
2. mcp__context7__query-docs hono { query: "POST endpoint with zod validation" }
3. Agent(subagent_type="production-validator") al final
```

**DoD del bloque (cierre del proyecto)**:
- [ ] `curl -X POST localhost:8787/audit -d '{"nit_entidad":"890201213"}'` retorna 200 + AuditResponseSchema
- [ ] 3 NITs reales pasan smoke
- [ ] README con instrucciones reproducibles
- [ ] `git push` final
- [ ] **Update Engram**: `mem_save` con título "CLARA backend completo · día 2026-05-09"

---

## Anti-patterns (NO hacer)

- ❌ NO uses `any` en TS — strict mode siempre
- ❌ NO inventes NITs ni valores; SIEMPRE vienen de tools de Julián
- ❌ NO agregues telemetría / logging fancy en estas 2h — basta `console.log` con prefix `[orchestrator]`
- ❌ NO commits con `agenciacreativalab` (regla global persistida en Engram #226)
- ❌ NO bajes `temperature` de MiniMax debajo de 1.0 (degrada output según docs)
- ❌ NO importés librerías que NO estén en `package.json` ya pactado

## Checklist final (T+120)

- [ ] Commit final pushed a `main`
- [ ] README ejecutable
- [ ] 3 NITs smoke OK
- [ ] Co-authors en commits del bloque
- [ ] `mem_save` de cierre

🎮 Buena cacería senpai. Si te trabás avisá ya. ☕
