# CONTEXT.md — Orquestador MiniMax + Swarm de Agentes

> **Propósito de este documento**: handoff completo a otro modelo (Claude / GPT / Gemini / MiniMax) para iniciar la fase de **SDD (Spec-Driven Development) + OpenSpecs**. Contiene equipo, background, visión, stack candidato y próximos pasos. Es el único archivo del repo a la fecha — todo lo demás se construye desde cero a partir de aquí.

**Fecha**: 2026-05-08
**Estado**: pre-SDD (idea cruda, sin specs aún)
**Repo local**: `/home/nicolas/orquestador-minimax/`
**Repo remoto**: pendiente (GitHub repo aún no creado)

---

## 1. Equipo — Syntax Error

Mismo equipo que viene del Hackathon Nacional Colombia 5.0 (análisis SECOP II). Los 4 integrantes ya colaboraron exitosamente en plataforma deployada self-hosted.

| Integrante | GitHub | Rol propuesto en este proyecto |
|---|---|---|
| **Nicolás Moreno** | [@nicolas2601](https://github.com/nicolas2601) | Capitán · Backend · Infra · Orquestación |
| **Paula Saavedra** | [@Paulasaah](https://github.com/Paulasaah) | Análisis · QA · Validación de outputs |
| **Andre Julián** | [@Andrejulian21](https://github.com/Andrejulian21) | Frontend · Visualización de runs/trazas |
| **Nathalia Quintero** | [@NathQuintero](https://github.com/NathQuintero) | UX · Documentación · Diseño de prompts |

> Roles tentativos — se ajustan según avance la fase SDD.

---

## 2. Background — qué ya construyó el equipo

Repo de referencia (NO partir de cero, usar como ejemplo arquitectónico): **`nicolas2601/hackaton-col5-syntax-error`**

Lo que el equipo ya domina y deployó en el hackaton:

- **API REST FastAPI** (Python 3.12 + psycopg async + uvicorn) → `https://api-ronda2.tikno.pro/docs`
- **Dashboard Next.js 15** (Tailwind v4 + shadcn/ui + recharts + framer-motion) → `https://panel.tikno.pro`
- **Postgres 16** con 5.6M + 1M filas SECOP II indexadas (B-tree + GIN tsvector spanish)
- **Infra self-hosted**: Coolify v4 + Cloudflare Tunnel + Traefik en server LAN
- **ETL**: COPY FROM STDIN streaming (~120k rows/sec), resume-safe
- **Análisis cuantitativo**: 10 hallazgos críticos (ver `docs/INSIGHTS.md` del hackaton: Pareto 7/80, brecha de género 40.5%, 75.7% contratación directa, etc.)

**Implicación para este proyecto**: el equipo tiene infraestructura, pipelines de datos, dashboard de visualización y experiencia de despliegue resueltos. El nuevo proyecto puede **reutilizar la infra Coolify + Postgres + dashboard** como capa de presentación de runs del swarm.

---

## 3. Visión del Proyecto

### Qué queremos construir

Un **software de agente orquestador** que coordina un **swarm de sub-agentes** ejecutando en paralelo o por fases, usando **MiniMax M2.7** como modelo principal vía su endpoint **Anthropic-compatible**.

### One-liner

> "Un orquestador que recibe un objetivo complejo, lo descompone en sub-tareas, despacha agentes especialistas en paralelo o secuencial, y consolida el resultado — todo corriendo sobre MiniMax M2.7."

### Por qué ahora (timing)

1. MiniMax M2.7 expone endpoint **Anthropic-compatible** (`https://api.minimax.io/anthropic`) → todo el ecosistema Claude (SDK, CLI, claude-flow, claude-agent-sdk) funciona out-of-the-box con 3 env vars.
2. M2.7 fue **entrenado nativamente para multi-agent collaboration** ("Agent Teams" framework) — sostiene role boundaries, adversarial reasoning y protocol adherence sin colapsar en swarms largos.
3. Costo MiniMax << Claude Sonnet/Opus → permite swarms de 5–10 agentes sin reventar presupuesto.
4. El equipo ya tiene dominio de datos (SECOP II) que es **caso de uso natural** para agentes especialistas (analista de transparencia, detector de anomalías, validador de NITs, etc.).

---

## 4. ¿Por qué MiniMax M2.7 específicamente?

### Compatibilidad

```bash
# Las 3 env vars que activan TODO el ecosistema Claude apuntando a MiniMax:
ANTHROPIC_BASE_URL="https://api.minimax.io/anthropic"
ANTHROPIC_AUTH_TOKEN="<MINIMAX_API_KEY>"
ANTHROPIC_MODEL="MiniMax-M2.7"
```

Esto significa:
- `@anthropic-ai/sdk` → funciona ✅
- `@anthropic-ai/claude-agent-sdk` → funciona ✅
- `claude-flow` / `ruflo` (CLI swarm) → funciona ✅
- Claude Code (la CLI oficial) → funciona ✅
- Vercel AI SDK con `@ai-sdk/anthropic` → funciona ✅

### Capacidades nativas relevantes (de la doc oficial M2.7)

- **Agent Teams framework**: rol boundaries estables, adversarial reasoning entre agentes, protocol adherence.
- **97% skill adherence** en 40 skills complejos (>2000 tokens).
- **GDPval-AA ELO 1495** — mejor modelo open-source en delivery end-to-end de proyectos.
- **Sampling oficial**: `temperature=1.0`, `topP=0.95` (NO bajar a 0).

---

## 5. Arquitectura propuesta (alto nivel — pre-SDD)

```
                    ┌──────────────────────┐
                    │   USER REQUEST       │
                    │  "objetivo complejo" │
                    └──────────┬───────────┘
                               ▼
                    ┌──────────────────────┐
                    │   ORQUESTADOR        │
                    │   (MiniMax M2.7)     │
                    │  · descompone tarea  │
                    │  · elige modo (║|→)  │
                    │  · despacha workers  │
                    │  · consolida output  │
                    └──┬─────┬─────┬─────┬─┘
                       │     │     │     │
              ┌────────┘     │     │     └────────┐
              ▼              ▼     ▼              ▼
         ┌─────────┐   ┌─────────┐ ┌─────────┐ ┌─────────┐
         │ Agent A │   │ Agent B │ │ Agent C │ │ Agent D │
         │researcher│  │ coder   │ │ analyst │ │reviewer │
         └─────────┘   └─────────┘ └─────────┘ └─────────┘
              │              │     │              │
              └──────────────┴─────┴──────────────┘
                             │
                             ▼
                    ┌──────────────────────┐
                    │   MEMORY / STATE     │
                    │  (Postgres / vector) │
                    └──────────────────────┘
```

### Modos de ejecución

| Modo | Descripción | Cuándo usar |
|---|---|---|
| **Paralelo (║)** | Despachar N agentes simultáneos con sub-tareas independientes, fan-in al final | Tareas que se descomponen sin dependencias (ej: analizar 4 datasets diferentes) |
| **Por fases (→)** | Pipeline secuencial: output de fase N alimenta fase N+1 | Tareas con dependencias (ej: research → spec → code → review) |
| **Híbrido (║→║)** | Fases secuenciales donde cada fase usa workers paralelos | Casos reales típicos (lo más común) |

### Componentes

1. **Orchestrator** — agente principal con prompt que define cómo descomponer y delegar.
2. **Worker pool** — agentes especialistas con prompts/tools específicos (researcher, coder, analyst, reviewer, etc.).
3. **Tool registry** — funciones que los agentes pueden llamar (DB query, web fetch, file read, etc.).
4. **Memory layer** — persistencia de runs, decisiones, intermedios (Postgres reusado del hackaton + opcional vector DB).
5. **Trace/observability** — logging estructurado de cada paso del swarm para debugging y dashboard.
6. **Frontend (opcional fase 2)** — dashboard Next.js para visualizar runs en vivo (reusar infra hackaton).

---

## 6. Stack recomendado

### Primary — TypeScript + Claude Agent SDK

```bash
pnpm add @anthropic-ai/claude-agent-sdk @anthropic-ai/sdk zod
```

**Por qué primary**:
- SDK oficial de Anthropic con sub-agents, hooks, MCP, tool use, permissions, todo nativo.
- Tipos fuertes (Zod schemas para tool inputs/outputs).
- Streaming gratis + retries + rate limit handling.
- MiniMax compat con 3 env vars, sin cambiar código.

### Secondary — Python + Anthropic SDK

```bash
pip install anthropic
```

**Por qué secondary**:
- Equipo ya domina Python por el hackaton (FastAPI, psycopg, ETL).
- Integración natural con la API FastAPI existente (`api-ronda2.tikno.pro`) si queremos exponer el orquestador como endpoint.
- Mejor para data-heavy workers (DuckDB, pandas, matplotlib).

### Auxiliar — claude-flow / ruflo (CLI)

```bash
ANTHROPIC_BASE_URL=https://api.minimax.io/anthropic ruflo swarm init --topology hierarchical
```

**Por qué auxiliar**:
- Cero código para experimentar topologías (hierarchical / mesh / adaptive).
- Memoria HNSW + Byzantine consensus ya implementados.
- Útil en fase de prototipado / spike antes de codear el orquestador propio.

### Infra reusable del hackaton

| Componente | Reutilizar para |
|---|---|
| Postgres 16 (Coolify) | Memory layer del swarm + storage de runs |
| FastAPI + uvicorn | Exponer orquestador como endpoint público |
| Next.js 15 dashboard | Visualización de runs/trazas en vivo |
| Cloudflare Tunnel | Exposición HTTPS sin abrir puertos |
| Coolify v4 | Deploy de cada servicio |

---

## 7. Casos de uso candidatos (a refinar en SDD)

### CU-1: Auditor autónomo de contratación pública

Orquestador recibe `entidad_id` o `nit` → despacha en paralelo:
- `researcher` (busca en SECOP API + web)
- `anomaly_detector` (compara contra patrones del histórico)
- `legal_validator` (chequea modalidad vs ley)
- `report_writer` (consolida en informe markdown)

**Conexión hackaton**: usa la API `api-ronda2.tikno.pro/api/v1/contratos/` directamente como tool.

### CU-2: Pipeline de ingesta + análisis de nuevos datasets

Por fases:
1. `discoverer` encuentra dataset en datos.gov.co
2. `schema_analyst` infiere schema y valida tipos
3. `etl_planner` genera script COPY FROM STDIN
4. `qa_runner` valida row counts + sums + samples
5. `insight_writer` produce hallazgos tipo `INSIGHTS.md`

### CU-3: Code generation guiado por specs (meta-uso para SDD)

Orquestador convierte un OpenSpec en código:
- `spec_parser` valida formato OpenSpec
- `architect` propone diseño de módulos
- `coder` (paralelo, 1 por módulo)
- `tester` genera tests
- `reviewer` consolida y valida

> Este caso es **meta-recursivo**: el orquestador podría usarse para construir partes del propio orquestador.

---

## 8. Próximos pasos — Plan SDD + OpenSpecs

1. **Fase 0 — Decisión de scope** (1 sesión)
   - Elegir 1 caso de uso primario (CU-1 / CU-2 / CU-3 u otro).
   - Definir MVP: cuántos agentes, qué tools, qué dominio.

2. **Fase 1 — SDD Explore** (`sdd-explore`)
   - Investigar Claude Agent SDK en profundidad (sub-agents, hooks, permissions).
   - Investigar Agent Teams framework de MiniMax (cómo lo expone la API).
   - Benchmark: latencia + costo de M2.7 vs Claude Sonnet en swarm de 4 agentes.

3. **Fase 2 — SDD Propose** (`sdd-propose`)
   - 2–4 opciones arquitectónicas con trade-offs.
   - Pick stack final (TS / Python / híbrido).

4. **Fase 3 — OpenSpec** (`sdd-spec`)
   - Spec BDD Given-When-Then del orquestador y workers.
   - Acceptance criteria por agente.

5. **Fase 4 — Design** (`sdd-design`)
   - Diagramas ASCII de data flow.
   - Interfaces TS/Python por componente.

6. **Fase 5 — Tasks** (`sdd-tasks`)
   - Atomizar en tareas <30min.
   - Asignar a integrantes según roles.

7. **Fase 6 — Apply (TDD estricto)** (`sdd-apply`)
   - RED → GREEN → REFACTOR ciclo por tarea.

8. **Fase 7 — Verify** (`sdd-verify`)
   - Tests + lint + typecheck + build.
   - Eval del orquestador con casos reales.

---

## 9. Restricciones y decisiones tomadas

| # | Decisión | Razón |
|---|---|---|
| D-01 | Repo NUEVO independiente | Separar concerns: hackaton es análisis estático, este es agentic runtime |
| D-02 | Stack primary: TS + Claude Agent SDK | Mejor DX agentic, MiniMax compat 100% |
| D-03 | Modelo: **solo MiniMax M2.7** (no Claude) | Costo + Agent Teams nativo + restricción del proyecto |
| D-04 | NO Vercel AI SDK como core | Es para UI streaming, no para orquestación de swarm |
| D-05 | Reutilizar Postgres del hackaton para memory | Ya está deployado, idiomas SECOP cohabitan bien con runs del swarm |

---

## 10. Recursos

### Documentación oficial

- **MiniMax M2.7 doc**: https://www.minimax.io/models/text/m27
- **MiniMax API (Anthropic-compat)**: https://platform.minimax.io/docs
- **Claude Agent SDK**: https://docs.claude.com/en/api/agent-sdk
- **Anthropic SDK (TS)**: https://github.com/anthropics/anthropic-sdk-typescript
- **Anthropic SDK (Python)**: https://github.com/anthropics/anthropic-sdk-python
- **claude-flow / ruflo**: https://github.com/ruvnet/claude-flow

### Repos del equipo a leer antes de empezar

- `nicolas2601/hackaton-col5-syntax-error` — arquitectura, ETL, dashboard de referencia
  - `docs/ARCHITECTURE.md` — diagrama de infra Coolify + Cloudflare
  - `docs/INSIGHTS.md` — los 10 hallazgos analíticos (alimentan los prompts de los agentes)
  - `docs/ROUNDS.md` — 36 preguntas analíticas resueltas (banco de pruebas para CU-1)

### Glosario

| Término | Definición |
|---|---|
| **Orquestador** | Agente principal que descompone, delega y consolida |
| **Worker / Sub-agent** | Agente especialista con scope acotado |
| **Swarm** | Conjunto de workers coordinados por un orquestador |
| **Tool** | Función que un agente puede invocar (DB query, web fetch, etc.) |
| **OpenSpec** | Spec BDD Given-When-Then formato del proyecto |
| **SDD** | Spec-Driven Development (10-fase workflow del repo `.claude/`) |
| **SECOP II** | Sistema Electrónico de Contratación Pública de Colombia |

---

*Documento vivo — actualizar al final de cada fase SDD.*
*Equipo Syntax Error · Hackathon Colombia 5.0 → Proyecto agentic post-hackaton.*
