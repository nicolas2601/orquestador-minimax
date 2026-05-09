# CONTEXT.md — GobIA Auditor (orquestador MiniMax + swarm)

> **Propósito de este documento**: handoff completo a otro modelo (Claude / GPT / Gemini / MiniMax) para iniciar la fase de **SDD (Spec-Driven Development) + OpenSpecs**. Contiene reto del hackatón, equipo, entregables, background, visión, stack candidato y plan. Es el único archivo del repo a la fecha — todo lo demás se construye desde cero a partir de aquí.

**Fecha**: 2026-05-09
**Estado**: pre-SDD (scope definido por el reto, sin specs aún)
**Repo local**: `/home/nicolas/orquestador-minimax/`
**Repo remoto**: pendiente (GitHub repo aún no creado)

---

## 0. Reto del Hackatón — Hackathon Nacional Colombia 5.0 (Day 2)

### Reto: 👑 **GobIA AUDITOR — SECOP II**

> *Los equipos deben construir un agente de inteligencia artificial que consuma contratos reales del SECOP II vía API pública, los analice con un modelo de lenguaje (LLM) y genere un **score de riesgo por contrato** con las **señales de alerta específicas detectadas**. La solución deberá utilizar **exclusivamente datos públicos del Estado colombiano**.*

### Entregables obligatorios para la final

| # | Entregable | Descripción |
|---|---|---|
| **1** | **Solución Tecnológica** | Prototipo funcional, modelo conceptual o flujo de proceso que evidencie el uso de tecnologías emergentes para abordar la problemática en el contexto productivo seleccionado. |
| **2** | **Presentación ante el Jurado** | Pitch oral de **5 minutos** exponiendo: problemática abordada · enfoque de la solución · impacto potencial en el entorno productivo · viabilidad de implementación. |

### Restricciones duras del reto

- ⛔ **Solo datos públicos del Estado colombiano** (datos.gov.co, SECOP II API, RUES, etc.).
- ⛔ Equipo de **3 a 4 integrantes** (cumplimos: somos 4).
- ⛔ Presentación máxima **5 minutos**.
- ✅ El reto pide explícitamente **agente IA + LLM + score de riesgo + señales de alerta**.

---

## 1. Equipo — Syntax Error

Mismo equipo que viene del Hackathon Nacional Colombia 5.0 Ronda 1 + Ronda 2. Los 4 integrantes ya colaboraron exitosamente en plataforma deployada self-hosted.

| Integrante | GitHub | Track | Rol Day 2 (3h timeboxed) |
|---|---|---|---|
| **Nicolás Moreno** | [@nicolas2601](https://github.com/nicolas2601) | 🟦 Backend | Capitán · Orquestador + Aggregator · Infra · Pitch técnico |
| **Andre Julián** | [@Andrejulian21](https://github.com/Andrejulian21) | 🟦 Backend | Tools (SECOP API) + 2 Auditores (Modalidad + Semántico) |
| **Paula Saavedra** | [@Paulasaah](https://github.com/Paulasaah) | 🟧 Frontend | Integración API real · Estados (loading/error) · Validación QA |
| **Keren** *(handle a confirmar — antes en Day 1 figuraba Nathalia Quintero como [@NathQuintero](https://github.com/NathQuintero))* | TBD | 🟧 Frontend | Componentes shadcn (ScoreCard, AlertList) · Polish · Storyboard pitch |

> **Tracks paralelos** (decisión 2026-05-09): Backend (Nicolás+Andre) y Frontend (Paula+Keren) trabajan en paralelo durante las 3h. Sync points cada 60min. Ver `WORKFLOW.md` para timeboxing detallado.

---

## 2. Background — qué ya construyó el equipo (NO partir de cero)

Repo de referencia: **`nicolas2601/hackaton-col5-syntax-error`**

Lo que el equipo ya domina y deployó del Day 1:

- **API REST FastAPI** sobre 5.6M + 1M filas SECOP II → `https://api-ronda2.tikno.pro/docs`
- **Dashboard Next.js 15** (Tailwind v4 + shadcn/ui + recharts) → `https://panel.tikno.pro`
- **Postgres 16** con índices B-tree + GIN tsvector spanish sobre `objeto_del_contrato`
- **Infra self-hosted**: Coolify v4 + Cloudflare Tunnel + Traefik
- **ETL** COPY FROM STDIN (~120k rows/sec)
- **10 hallazgos analíticos validados** (`docs/INSIGHTS.md`) → estos hallazgos **son las señales de alerta** del agente

**Ventaja competitiva del equipo**:
- Tienen los datos ya cargados, indexados y servidos vía API.
- Tienen el dominio analítico mapeado (saben qué es anomalía y qué no).
- Tienen el dashboard listo como capa de presentación → pitch puede demostrar producto vivo.

---

## 3. Visión del Proyecto — GobIA Auditor

### One-liner

> "Un orquestador MiniMax M2.7 que consume el SECOP II en vivo, despacha sub-agentes especialistas en paralelo, y emite por cada contrato un **score de riesgo 0-100** con las **señales de alerta concretas** que disparó."

### Por qué arquitectura agentic (no un solo prompt)

Un único prompt LLM no escala bien para auditar contratos porque:
1. Cada contrato tiene 84 campos → contexto largo, alucinaciones probables.
2. Las señales de alerta son **heterogéneas**: unas son cuantitativas (Pareto, valor outlier), otras semánticas (objeto sospechoso), otras regulatorias (modalidad vs ley).
3. Se necesitan **fuentes externas cruzadas** (RUES para validar NIT, histórico para comparar, etc.) — multi-tool calling.

→ **Swarm con orquestador** permite: 1 agente por familia de señal, paralelización, evidencia trazable por alerta.

---

## 4. ¿Por qué MiniMax M2.7?

### Compatibilidad

```bash
# Las 3 env vars que activan el ecosistema Claude apuntando a MiniMax:
ANTHROPIC_BASE_URL="https://api.minimax.io/anthropic"
ANTHROPIC_AUTH_TOKEN="<MINIMAX_API_KEY>"
ANTHROPIC_MODEL="MiniMax-M2.7"
```

Con esto:
- `@anthropic-ai/sdk` ✅
- `@anthropic-ai/claude-agent-sdk` ✅
- `claude-flow` / `ruflo` ✅
- Vercel AI SDK con `@ai-sdk/anthropic` ✅

### Capacidades nativas relevantes

- **Agent Teams framework**: rol boundaries estables, adversarial reasoning, protocol adherence — ideal para swarm de auditores.
- **97% skill adherence** en 40 skills complejos (>2000 tokens) — consistente para outputs estructurados (JSON con score).
- **GDPval-AA ELO 1495** — mejor open-source en delivery end-to-end.
- **Costo bajo** vs Claude Sonnet → permite auditar miles de contratos en demo sin reventar presupuesto.

---

## 5. Arquitectura propuesta — GobIA Auditor

```
                        ┌──────────────────────────┐
                        │    INPUT                 │
                        │  · contrato_id           │
                        │  · NIT entidad (batch)   │
                        │  · query libre           │
                        └────────────┬─────────────┘
                                     ▼
                        ┌──────────────────────────┐
                        │    ORQUESTADOR           │
                        │    (MiniMax M2.7)        │
                        │  · pull contrato del API │
                        │  · despacha auditores    │
                        │  · agrega scores         │
                        │  · genera reporte JSON   │
                        └─┬────┬────┬────┬────┬────┘
                          │    │    │    │    │
              ┌───────────┘    │    │    │    └──────────┐
              ▼                ▼    ▼    ▼               ▼
        ┌──────────┐     ┌──────────┐ ┌──────────┐ ┌──────────────┐
        │ Auditor  │     │ Auditor  │ │ Auditor  │ │ Auditor      │
        │Modalidad │     │ Valor    │ │ Entidad  │ │ Semántico    │
        │          │     │          │ │          │ │ (LLM puro)   │
        └────┬─────┘     └─────┬────┘ └────┬─────┘ └──────┬───────┘
             │                 │           │              │
             ▼                 ▼           ▼              ▼
         señal+evidencia   señal+evid  señal+evid    señal+evid
             │                 │           │              │
             └─────────────────┴───────────┴──────────────┘
                                  │
                                  ▼
                        ┌──────────────────────────┐
                        │   AGGREGATOR             │
                        │  · pondera señales       │
                        │  · score 0-100           │
                        │  · ranking riesgo        │
                        └────────────┬─────────────┘
                                     ▼
                        ┌──────────────────────────┐
                        │   OUTPUT (JSON)          │
                        │  · score                 │
                        │  · señales[]             │
                        │  · evidencia por señal   │
                        │  · explicación humana    │
                        └──────────────────────────┘
                                     │
                                     ▼
                        ┌──────────────────────────┐
                        │   FRONTEND (Next.js)     │
                        │   visor de contratos     │
                        │   con score + alertas    │
                        └──────────────────────────┘
```

### Tools que los agentes pueden invocar

| Tool | Fuente | Para qué |
|---|---|---|
| `secop_get_contract(id)` | API hackaton (`api-ronda2.tikno.pro`) | Pull contrato individual |
| `secop_query(filters)` | API hackaton | Filtrar por entidad/dept/fecha |
| `secop_historical_stats(entidad_nit)` | Postgres histórico | Patrón histórico de la entidad |
| `rues_lookup(nit)` | datos.gov.co RUES | Validar existencia + actividad económica |
| `web_search(query)` | (opcional) | Buscar nombre del contratista en noticias |
| `compute_outlier(value, distribution)` | local | Cálculo z-score / percentil |

---

## 6. Señales de alerta concretas (heredadas del análisis Day 1)

Cada auditor especialista cubre 1-3 señales. **Estas señales NO se inventan** — vienen del análisis cuantitativo ya validado en `docs/INSIGHTS.md` del hackaton.

### Auditor Modalidad

- 🚩 **S-01** Modalidad = "contratación directa" en valor > $500M sin justificación de urgencia
- 🚩 **S-02** Licitación pública con 1 solo oferente

### Auditor Valor

- 🚩 **S-03** Valor del contrato > p99 histórico de la entidad (outlier estadístico)
- 🚩 **S-04** Valor terminado en `000.000.000` (redondeo sospechoso, posible inflado)
- 🚩 **S-05** Anticipo > 50% del valor (top 0.08% de contratos lo reportan)

### Auditor Entidad

- 🚩 **S-06** Entidad concentra > 1% del gasto total → top 7.23% Pareto
- 🚩 **S-07** Representante legal con > 10 contratos en 30 días
- 🚩 **S-08** Brecha de género: contrato a mujer con valor < 60% del promedio del sector

### Auditor Semántico (LLM puro — el "ojo humano" del swarm)

- 🚩 **S-09** Objeto del contrato vago / genérico ("apoyo a la gestión", "fortalecimiento institucional")
- 🚩 **S-10** Objeto contradice el tipo de contrato (ej: "obra" con tipo "Prestación de servicios")
- 🚩 **S-11** Fechas inconsistentes (firma posterior a inicio, plazo > 730 días)
- 🚩 **S-12** Contratos con cláusula ambiental ausente en sector que la requiere por ley (minería, construcción)

### Aggregator — fórmula de score (propuesta inicial)

```
score = min(100, Σ (peso_i × señal_disparada_i))

donde pesos preliminares:
  S-01: 25  S-02: 20  S-03: 15  S-04: 10
  S-05: 20  S-06: 10  S-07: 15  S-08: 10
  S-09: 12  S-10: 18  S-11: 8   S-12: 8
```

> Pesos finales se calibran en Fase SDD-Verify con dataset etiquetado a mano (10-20 contratos).

---

## 7. Stack — decisión final

### Primary — TypeScript + Claude Agent SDK

```bash
pnpm add @anthropic-ai/claude-agent-sdk @anthropic-ai/sdk zod
```

**Por qué primary**:
- SDK oficial Anthropic con sub-agents, hooks, MCP, tool use, permissions, todo nativo.
- Tipos fuertes → score y señales con Zod schemas garantiza JSON válido para frontend.
- MiniMax compat 100% vía 3 env vars.

### Secondary — Python (data layer)

```bash
pip install anthropic pandas duckdb psycopg[binary]
```

**Por qué secondary**:
- Equipo ya domina Python por el hackaton.
- Calcular outliers (S-03), Pareto (S-06), z-scores → pandas/duckdb es más rápido que TS.
- Workers que devuelven números pesados → expuestos como tools HTTP a los agentes TS.

### Auxiliar — claude-flow / ruflo

```bash
ANTHROPIC_BASE_URL=https://api.minimax.io/anthropic ruflo swarm init --topology hierarchical
```

**Para qué**: spike rápido en Fase SDD-Explore para validar topology hierarchical-mesh ANTES de codear el orquestador.

### Infra reusable del hackaton (NO reinventar)

| Componente | Reutilizar para |
|---|---|
| Postgres 16 (Coolify) | Memory layer del swarm + cache de scores por contrato |
| FastAPI (`api-ronda2`) | Las **tools** (endpoints `/api/v1/contratos/*`) que los agentes consumen |
| Next.js dashboard (`panel.tikno.pro`) | **Visor de contratos auditados** — entregable visual del pitch |
| Cloudflare Tunnel | Exposición HTTPS del orquestador como endpoint demo |
| Coolify v4 | Deploy del nuevo servicio `gobia-auditor` junto al existente |

---

## 8. Plan SDD adaptado al timing del hackatón

> Ajustado al deadline Day 2: tenemos ventana corta antes del pitch de 5 min.

| Fase | Skill | Foco | Owner | Timebox |
|---|---|---|---|---|
| **Fase 0** | (manual) | Lock scope MVP: ¿cuántas señales? ¿batch o single contract? ¿demo en vivo? | Todos | 30 min |
| **Fase 1 — Explore** | `sdd-explore` | Probar Claude Agent SDK con MiniMax + spike de 1 agente que llama a `api-ronda2.tikno.pro` | Nicolás | 1 h |
| **Fase 2 — Propose** | `sdd-propose` | Decidir: ¿4 auditores o 2? ¿score lineal o ML? ¿LLM-judge para calibrar? | Todos | 30 min |
| **Fase 3 — Spec** | `sdd-spec` | OpenSpec BDD por agente (input/output, señales que dispara) | Nathalia + Nicolás | 1 h |
| **Fase 4 — Design** | `sdd-design` | Schemas Zod + interfaces tool + diagramas data flow | Nicolás | 45 min |
| **Fase 5 — Tasks** | `sdd-tasks` | Atomizar en tareas <30min, repartir entre los 4 | Todos | 30 min |
| **Fase 6 — Apply** | `sdd-apply` | TDD estricto, paralelizado por integrante | Todos | 4-6 h |
| **Fase 7 — Verify** | `sdd-verify` | Eval con 20 contratos etiquetados a mano, ajustar pesos | Paula | 1 h |
| **Fase 8 — Pitch prep** | (manual) | Storyboard 5 min + demo en vivo + slide deck | Nathalia + Andre | 2 h |

> Total estimado: ~10-12 horas hábiles. Si no alcanza para el orquestador completo, **MVP fallback**: 1 orquestador + 2 auditores (Modalidad + Semántico) + score básico = entrega válida del Entregable 1.

---

## 9. Definition of Done — entregables del hackatón

### Entregable 1 — Solución Tecnológica

- [ ] Endpoint público `POST /audit` que recibe `{contract_id}` y devuelve JSON con score + señales + evidencia
- [ ] Mínimo 4 señales de alerta funcionando con evidencia trazable
- [ ] Frontend con visor de contrato + score visual (semáforo o barra) + lista de alertas
- [ ] README con: arquitectura, cómo correr local, link a demo en vivo
- [ ] Demo en vivo funcionando sobre 1 contrato real del SECOP

### Entregable 2 — Pitch (5 min)

- [ ] Storyboard de 5 slides: problema → solución → demo → impacto → viabilidad
- [ ] Demo en vivo de 60-90 segundos
- [ ] Q&A answer-prep para 5 preguntas probables del jurado

---

## 10. Decisiones tomadas

| # | Decisión | Razón |
|---|---|---|
| D-01 | Repo NUEVO independiente | Separar concerns: hackaton Day 1 es análisis estático, GobIA es agentic runtime |
| D-02 | Stack primary: TS + Claude Agent SDK | Mejor DX agentic, MiniMax compat 100%, tipos fuertes |
| D-03 | Modelo: **solo MiniMax M2.7** | Costo + Agent Teams nativo + restricción del proyecto |
| D-04 | NO Vercel AI SDK como core | Es para UI streaming, no orquestación de swarm |
| D-05 | Reutilizar Postgres + API + dashboard del hackaton Day 1 | Day 2 es 10h, cero tiempo para reinventar infra |
| D-06 | Caso de uso = **GobIA Auditor SECOP II** (impuesto por reto) | Reto Day 2 lo define. CU-2 (ETL) y CU-3 (code-gen) quedan post-hackatón |
| D-07 | Señales de alerta = los 10 hallazgos validados de Day 1 (`INSIGHTS.md`) | Ya están validados con datos reales — gano tiempo y credibilidad en pitch |
| D-08 | Output JSON estricto via Zod | Frontend depende del shape, jurado verá JSON en demo |
| D-09 | MVP fallback: 2 auditores (Modalidad + Semántico) | Si no alcanza para 4 agentes, 2 ya cumplen el Entregable 1 |

---

## 11. Recursos

### Reto del hackatón

- Reto oficial Day 2: GobIA Auditor SECOP II (Hackathon Nacional Colombia 5.0)
- Lineamientos generales: Colombia 5.0
- Timing: 1 jornada, 2 entregables al final del día

### Documentación oficial

- **MiniMax M2.7**: https://www.minimax.io/models/text/m27
- **MiniMax API (Anthropic-compat)**: https://platform.minimax.io/docs
- **Claude Agent SDK**: https://docs.claude.com/en/api/agent-sdk
- **Anthropic SDK (TS)**: https://github.com/anthropics/anthropic-sdk-typescript
- **Anthropic SDK (Python)**: https://github.com/anthropics/anthropic-sdk-python
- **claude-flow / ruflo**: https://github.com/ruvnet/claude-flow

### Datos públicos del Estado colombiano (whitelist)

- **SECOP II Contratos Electrónicos**: https://www.datos.gov.co/resource/jbjy-vk9h.json
- **SECOP II Archivos 2025**: https://www.datos.gov.co/resource/dmgg-8hin.json
- **Mirror del equipo**: `https://api-ronda2.tikno.pro/api/v1/contratos`
- **RUES (validación NIT)**: https://www.rues.org.co/ (API limitada, scrape consentido)
- **DANE**: https://www.dane.gov.co/ (datos demográficos cruce sectorial)

### Repos del equipo

- `nicolas2601/hackaton-col5-syntax-error` — base arquitectónica + análisis Day 1
  - `docs/ARCHITECTURE.md` — infra Coolify + Cloudflare
  - `docs/INSIGHTS.md` — los 10 hallazgos = catálogo de señales de alerta
  - `docs/ROUNDS.md` — 36 preguntas analíticas resueltas (banco de pruebas eval)

### Glosario

| Término | Definición |
|---|---|
| **Orquestador** | Agente principal que descompone, delega y consolida |
| **Auditor / Worker / Sub-agent** | Agente especialista con scope acotado a 1-3 señales |
| **Señal de alerta** | Patrón observable que sube el score de riesgo |
| **Score** | Número 0-100 que resume el riesgo del contrato |
| **Evidencia** | Snippet del contrato + cálculo que justifica la señal |
| **SDD** | Spec-Driven Development (10-fase workflow del repo `.claude/`) |
| **OpenSpec** | Spec BDD Given-When-Then |
| **SECOP II** | Sistema Electrónico de Contratación Pública de Colombia |
| **RUES** | Registro Único Empresarial y Social |

---

*Documento vivo — actualizar al final de cada fase SDD.*
*Equipo Syntax Error · Hackathon Colombia 5.0 Day 2 · Reto GobIA Auditor SECOP II.*
