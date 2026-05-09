# CONTEXT.md — CLARA · Orquestador MiniMax + Swarm de Agentes

> **Producto**: **CLARA** — *Contratos en Lenguaje Real y Abierto*. Plataforma agentic con orquestador MiniMax M2.7 + swarm de sub-agentes que **traduce los contratos del SECOP II a lenguaje que cualquier ciudadano entiende**, le muestra los riesgos del contrato en su texto real, los compara con vecinos, y le genera herramientas de acción concreta (derecho de petición, veeduría, denuncia).
>
> **Propósito de este documento**: handoff completo a CUALQUIER agente (Claude / sub-agentes / SDD orchestrator / sesiones futuras) para entender el producto, la infra y los workflows. Mantiene TODO el stack técnico (Claude Agent SDK + MiniMax + swarm + OpenSpec/SDD/HDD) Y la visión ciudadana. La ejecución por integrante vive en `workflows/` (4 archivos individuales).

**Fecha**: 2026-05-09
**Estado**: pre-implementación (scope definido, workflows asignados)
**Foco**: SOLO desarrollo del software (NO pitch, NO storytelling, NO slides)
**Repo local**: `/home/nicolas/orquestador-minimax/`
**Repo remoto**: https://github.com/nicolas2601/orquestador-minimax (privado)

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

| Integrante | GitHub | Track | Tiempo | Rol en CLARA |
|---|---|---|---|---|
| **Nicolás Moreno** | [@nicolas2601](https://github.com/nicolas2601) | 🟦 Backend | **2h** | Capitán · Schemas Zod · Orquestador + Aggregator · Endpoint `POST /audit` |
| **Julián** *(Andre Julián)* | [@Andrejulian21](https://github.com/Andrejulian21) | 🟦 Backend | **2h** | Tools (wrappers SECOP API) · 3 sub-agentes (Analizador / Traductor / Recomendador) |
| **Paula Saavedra** | [@Paulasaah](https://github.com/Paulasaah) | 🟧 Frontend | **1.5h** | Integración API · Page `/clara/[nit]` · Estados loading/error · E2E |
| **Nathalia Quintero** | [@NathQuintero](https://github.com/NathQuintero) | 🟧 Frontend | **1.5h** | Design tokens · Componente `<CitizenOutput>` (3 secciones) · Polish · A11y |

> **Tracks paralelos** (decisión 2026-05-09): Backend trabaja T+0..T+120, Frontend T+0..T+90 (termina antes para hacer smoke E2E con backend completo). **Workflows individuales** con prompts copy-paste-ready en `workflows/0[1-4]-<nombre>-*.md`.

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

## 2.5 ⚡ Infra Day 1 verificada en vivo (NO redeployar)

> **Verificación SSH al server tikno realizada 2026-05-09**. Cualquier agente o sub-agente leyendo este documento DEBE asumir que la infraestructura siguiente ya está activa y NO debe intentar deployarla de nuevo.

### Postgres 16 — BD `secop` (en server tikno via Coolify)

| Tabla | Filas | Notas |
|---|---|---|
| `contratos` | **5,614,448** | Histórico 2015–2026 |
| `contratos_2025` | **1,003,902** | Snapshot 2026-05-06 (= contenido del ZIP local) |
| `sync_state` | 1 | Control ETL |

Container Postgres: `roook084kg4owsgkcc8k08s8` (postgres:16-alpine).
Acceso solo desde el server vía `docker exec`. Los agentes NO se conectan a Postgres directo — usan la API.

Índices ya creados en `contratos_2025`:
`pkey`, `nit`, `doc_prov`, `fecha_firma`, `valor`, `modalidad`, `estado`, `departamento`, `objeto_fts` (GIN tsvector spanish).

### API REST en producción — `https://api-ronda2.tikno.pro`

OpenAPI Swagger: `https://api-ronda2.tikno.pro/docs`
Health: `https://api-ronda2.tikno.pro/health` → `{"status":"ok","db":true,"snapshot":"2026-05-06"}`

**18 endpoints production-ready** que el orquestador y los auditores pueden consumir como tools sin más infra:

```
GET  /health                                              — liveness + DB ping + snapshot
GET  /api/v1/stats/total                                  — counts globales
GET  /api/v1/stats/columnas                               — schema 84 cols + nulidad
GET  /api/v1/stats/anios                                  — distribución temporal
GET  /api/v1/pyme/proporcion                              — % Pymes
GET  /api/v1/departamentos/top                            — ranking por dept
GET  /api/v1/departamentos/{nombre}                       — detalle dept
GET  /api/v1/modalidades/top                              — ranking modalidad
GET  /api/v1/modalidades/{modalidad}/contratos            — contratos por modalidad
GET  /api/v1/entidades/top                                — ranking entidad
GET  /api/v1/entidades/{nit}                              — detalle entidad
GET  /api/v1/tipos/top                                    — ranking tipo contrato
GET  /api/v1/anomalias/financieras                        — listado anomalías valor
GET  /api/v1/anomalias/financieras/validar/{id_contrato}  — validación puntual ⭐
GET  /api/v1/pareto/entidades                             — Pareto 7/80 ⭐
GET  /api/v1/genero/brecha                                — brecha 40.5% ⭐
GET  /api/v1/ambiental/total                              — cláusula ambiental ⭐
GET  /api/v1/ambiental/anticipos                          — anticipos sospechosos ⭐
```

### Mapeo endpoint → señal de alerta

| Endpoint | Auditor | Señal que dispara |
|---|---|---|
| `/api/v1/anomalias/financieras/validar/{id}` | Valor | S-03 outlier valor · S-04 redondeo |
| `/api/v1/pareto/entidades` | Entidad | S-06 concentración Pareto 7/80 |
| `/api/v1/genero/brecha` | Entidad | S-08 brecha género |
| `/api/v1/ambiental/total` | Semántico | S-12 cláusula ambiental ausente |
| `/api/v1/ambiental/anticipos` | Valor | S-05 anticipo > 50% |
| `/api/v1/modalidades/{m}/contratos` | Modalidad | S-01 contratación directa con valor alto |
| `/api/v1/entidades/{nit}` | Entidad | S-07 representante con muchos contratos |

### Acceso al server (solo Nicolás durante Day 2)

```bash
ssh tikno@ssh.tikno.pro     # pass: tiknoserver  (NO commitear)
# Desde dentro del server:
docker exec roook084kg4owsgkcc8k08s8 psql -U postgres -d secop -c "..."
```

> ⚠️ Restricción para agentes: los **sub-agentes NO ejecutan SSH ni docker exec**. Solo el orquestador (con permission gate) puede pedir SSH como último recurso. Para 99% de los casos, los auditores hablan vía HTTP con `api-ronda2.tikno.pro`.

### Cosas que NO hace falta hacer (TIME SAVERS)

- ❌ Deployar el ZIP `SECOP_II_-_Contratos_Electrónicos_20260506.zip` (254MB) — ese CSV YA está cargado en `contratos_2025`.
- ❌ Crear container Postgres nuevo — `roook084kg4owsgkcc8k08s8` ya está healthy.
- ❌ Levantar FastAPI nuevo para datos SECOP — `api-ronda2.tikno.pro` ya hace todo.
- ❌ Re-indexar — los 9 índices ya existen.
- ❌ Generar OpenAPI spec — está en `/docs`.

### Cosas que SÍ vamos a deployar nuevo en Coolify

- ✅ Container del **orquestador GobIA** (Node/Bun + Claude Agent SDK).
- ✅ Container del **frontend nuevo** (Next.js page del visor con score) — puede ir en el mismo dashboard existente como ruta nueva `/audit/[id]`, o como service separado `gobia-panel.tikno.pro`.

---

## 3. Visión del Proyecto — CLARA

### One-liner

> "**CLARA** es un agente IA orquestador (MiniMax M2.7) que toma un NIT de entidad pública o un contrato del SECOP II y devuelve, en **lenguaje plano para cualquier ciudadano**: qué pasa con su plata, qué significa, y qué puede hacer al respecto. **No toma decisiones. No juzga. Te ayuda a entender y te da herramientas para actuar.**"

### Audiencia objetivo (personas tipo)

- **María**, vendedora en plaza de Bucaramanga — paga predial, no sabe por qué su calle no está pavimentada.
- **Carlos**, líder comunal de Floridablanca — quiere fiscalizar pero el SECOP es jerga jurídica.
- **Estudiante** universitaria — quiere denunciar pero no sabe leer un contrato público.
- **600,000 habitantes de Bucaramanga** que pagan impuestos sin forma de saber si la plata se gasta bien.

> **Non-goals (lo que CLARA NO es)**: NO es un dashboard con gráficos para ingenieros. NO es un chatbot genérico. NO es una herramienta para auditores ni órganos de control. NO es un score numérico técnico — es una **explicación humana + acciones concretas**.

### Flujo en 4 pasos (contrato del producto)

```
1. PREGUNTAR  →  ciudadano escribe en sus palabras (NIT entidad o "mi alcaldía")
2. ENTENDER   →  CLARA traduce el contrato a español plano + subraya partes sospechosas
3. COMPARAR   →  CLARA pone en contexto (¿este valor es normal? ¿el contratista aparece en muchas entidades?)
4. ACTUAR     →  CLARA genera derecho de petición personalizado + ruta de acción ciudadana
```

### Por qué arquitectura agentic (no un solo prompt)

1. Cada contrato tiene 84 campos → contexto largo, alucinaciones probables con un solo prompt.
2. Las 3 tareas (analizar / traducir / recomendar) son **heterogéneas en cognición**: detección requiere lógica + datos, traducción requiere voz + empatía, recomendación requiere conocimiento legal.
3. Necesita cruzar **fuentes externas** (BD propia + RUES + plantillas legales) — multi-tool calling.

→ **Swarm con orquestador** permite: 1 sub-agente por tarea, paralelización, evidencia trazable.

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

## 6. Señales de alerta — 3 simplificadas (scope MVP de 3h)

> **Decisión 2026-05-09**: del análisis del Day 1 había 12 señales (S-01..S-12). Para el scope de 3h del Day 2, CLARA detecta **solo 3 señales**, las más memorables y demostrables. Las 12 originales quedan como spec extendida en `openspec/archived/12-señales-extendidas/` para post-hackatón.

### Las 3 señales de CLARA

| # | Señal | Detección técnica | Output ciudadano |
|---|---|---|---|
| **S-1** | **Objeto vago** — el contrato no dice qué se entrega | `objeto_del_contrato` matchea `%apoyo%gesti%n%`, `%fortalecimiento%institucional%`, `%servicios%profesionales%apoyo%` o similar | "Este contrato dice que sirve para 'apoyo a la gestión'. En lenguaje normal eso significa que NO se sabe qué se contrató ni cómo verificar si se cumplió." |
| **S-2** | **Contratista en múltiples entidades** — la misma empresa/persona aparece en 3+ entidades simultáneas | `GROUP BY documento_proveedor HAVING COUNT(DISTINCT nit_entidad) >= 3` | "Este contratista tiene contratos en N entidades distintas a la vez. Cuando los mismos ganan en todas partes, no es coincidencia — vale la pena preguntar por qué." |
| **S-3** | **Sobrecostos vs vecinos** — la entidad paga más que municipios cercanos del mismo departamento por el mismo tipo de contrato | Comparativa de `AVG(valor_del_contrato)` por `nombre_entidad` filtrando `tipo_de_contrato + departamento` | "Tu municipio paga $X promedio. El vecino paga $Y. Diferencia +Z%. Si los dos contratan lo mismo, deberías saber por qué la diferencia." |

> Cuando las **3 señales coinciden en el mismo contrato** = candidato fuerte a auditoría ciudadana. El orquestador prioriza estos casos.

### Datos contextuales de Santander (BD live, snapshot 2026-05-06)

- 47,128 contratos · $4.41 billones COP · 197 entidades · 27,412 contratistas únicos
- 87.01% son Prestación de Servicios (41,006 contratos)
- 79.08% son por Contratación Directa (37,268 contratos)
- 667 contratistas aparecen en 3+ entidades simultáneamente
- Top contratistas multi-entidad reales: Cooperativa Integral CTA (51 contratos / 47 entidades), Servicios Integrados CTA (59 / 18), Jairo Osorio Caballero (66 / 21)

> ⚠️ Hay datos en el manifiesto narrativo `CONTEXT(1).md` que difieren de la BD live (Bucaramanga vs Floridablanca, % PS, contratistas multi). Para CLARA usamos los datos de la BD live como fuente de verdad — son los que el endpoint puede reproducir en vivo.

### (Archivado) — Las 12 señales originales (post-hackatón)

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

## 9. Definition of Done — SOLO software (sin pitch)

> Decisión 2026-05-09 del usuario: **el equipo se enfoca exclusivamente en el desarrollo del software**. NO se trabaja pitch, slides, ni storytelling en estas 3h.

### Software entregable

- [ ] Endpoint `POST /audit` recibe `{nit_entidad}` o `{contract_id}` y devuelve JSON con bloques `{que_pasa, que_significa, que_podes_hacer, evidencia, derecho_peticion_md}`
- [ ] Las 3 señales (S-1 vago / S-2 multi-entidad / S-3 sobrecostos) detectables con evidencia trazable a registro de la BD
- [ ] Frontend en `/clara/[nit]` que renderiza el output narrativo en 3 secciones legibles + botón "Generar derecho de petición"
- [ ] Plantilla de derecho de petición personalizada con datos del contrato sospechoso (nombre entidad, NIT, número contrato, fecha, valor)
- [ ] README mínimo con: cómo correr local, env vars MiniMax, ejemplo curl al endpoint
- [ ] Smoke E2E con 3 NITs reales de Santander que retornan output coherente

### Calidad mínima

- [ ] TypeScript strict, sin `any`
- [ ] Validación Zod en input/output del endpoint
- [ ] Tests unitarios mínimos en aggregator + tools
- [ ] Sin secrets en commits
- [ ] Output del LLM nunca alucinará NITs / valores que no estén en la respuesta del SECOP API real (los datos cuantitativos vienen SIEMPRE de tools, nunca del modelo)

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
| D-10 | Metodología: **SDD brownfield + HDD por agente** (ver §12) | Brownfield porque la infra ya existe; HDD porque cada señal es una hipótesis testeable |
| D-11 | Framework de specs: **OpenSpec** (carpetas `openspec/changes/<name>/`) | 5 min setup, integra nativo con Claude Code, compatible con SDD agents del repo `.claude/` |
| D-12 | Reutilizar BD verificada en server tikno (§2.5) — **NO redeploy** | Ahorro de ~1.5h del timing de 3h |

---

## 11. Metodología — SDD brownfield + HDD por agente

### 12.1 ¿Por qué SDD (Spec-Driven Development)?

En SDD la **especificación es el artefacto principal**, no el código. El código se deriva de la spec. Esto reduce drásticamente alucinaciones de los agentes IA y mantiene la fuente de verdad fuera del chat efímero.

> *"Rather than treating AI coding agents as sophisticated autocomplete tools, SDD establishes specifications as the primary artifact of software development, with code becoming a generated output derived from these human-authored specifications."* — Augment Code, 2026.

### 12.2 ¿Por qué BROWNFIELD?

Greenfield SDD = construir desde cero. **Nuestro caso es brownfield**: ya tenemos infra (Postgres + API + dashboard + 18 endpoints). Cada nueva spec describe **incrementos** sobre lo existente, no reemplazos.

> *"Brownfield SDD is categorically different from greenfield. Phase 1 involves reconstructing existing behavior before writing new specs."*

**Implicación práctica**: cada `proposal.md` empieza con sección "Existing behavior reconstructed" antes de proponer el cambio.

### 12.3 ¿Por qué HDD (Hypothesis-Driven Development) ENCIMA?

HDD trata cada feature como **hipótesis testeable**. En GobIA Auditor encaja 1:1 con las señales de alerta:

- **Hipótesis S-01**: "Si modalidad = directa AND valor > $500M AND objeto_del_contrato no menciona urgencia → riesgo > 0.7"
- **Hipótesis S-03**: "Si valor > p99 histórico de la entidad → riesgo > 0.5"
- **Hipótesis S-09**: "Si objeto contiene fragmentos vagos ('apoyo gestión', 'fortalecimiento institucional') → riesgo semántico > 0.4"

Cada hipótesis se escribe en su `spec.md` con criterio de aceptación medible (true positive rate, false positive rate sobre los 20 contratos del eval).

> Resultado: en el pitch de 5 min podemos decir *"nuestro detector tiene 75% de precisión sobre 20 contratos etiquetados"* en vez de *"el modelo dice que es sospechoso"*.

### 12.4 Combinación SDD + HDD aplicada al proyecto

```
┌─────────────────────────────────────────────────────────────┐
│ Por cada cambio (= un auditor o feature):                  │
│                                                             │
│  1. PROPOSAL  ── proposal.md                                │
│     · WHY (problema concreto del SECOP)                     │
│     · WHAT cambia (nuevo agente / nuevo endpoint)           │
│     · BROWNFIELD: qué de lo existente reusa                 │
│                                                             │
│  2. HYPOTHESIS ── spec.md (BDD Given/When/Then)             │
│     · Hipótesis testeable                                   │
│     · Acceptance criteria con métrica (TPR, FPR, latencia)  │
│     · Dataset de eval                                       │
│                                                             │
│  3. DESIGN    ── design.md                                  │
│     · Arquitectura: qué tools llama, qué prompt usa         │
│     · Schemas Zod input/output                              │
│     · Rationale de pesos en el aggregator                   │
│                                                             │
│  4. TASKS     ── tasks.md                                   │
│     · Atomizado < 30min por tarea                           │
│     · Owner por tarea (Nicolás/Andre/Paula/Keren)           │
│     · Dep order explícito                                   │
│                                                             │
│  5. APPLY     ── código (con TDD estricto: RED→GREEN→REFAC) │
│     · Cada test está atado a una acceptance criterion      │
│                                                             │
│  6. VERIFY    ── HDD experiment                             │
│     · Run sobre 20 contratos etiquetados                    │
│     · Si TPR < umbral → vuelta a DESIGN, NO al código       │
│                                                             │
│  7. ARCHIVE   ── mover a openspec/archived/<name>/          │
│     · Persiste la decisión y la evidencia del experimento   │
└─────────────────────────────────────────────────────────────┘
```

### 12.5 Buenas prácticas (de la investigación 2026)

| # | Práctica | Por qué |
|---|---|---|
| BP-01 | **Spec is the source of truth** — si cambia la idea, edita `spec.md` antes de tocar código | Evita drift |
| BP-02 | **Restrict context to spec files** — el agente coder lee SOLO la spec del cambio activo | Reduce hallucinations 60-80% (reportado por OpenSpec) |
| BP-03 | **Brownfield phase 0** — antes de escribir specs nuevas, reconstruir behavior existente como spec | Evita romper invariantes silenciosos |
| BP-04 | **Living specs** — la spec se actualiza con cada PR | Greenfield-only specs se vuelven obsoletas en 2 semanas |
| BP-05 | **HDD acceptance ≠ binary** — usar métricas (TPR/FPR, latencia, costo $) | Permite iterar pesos sin re-spec |
| BP-06 | **Slash commands de Claude Code** — `/openspec:proposal`, `/openspec:apply`, `/openspec:archive` | Cero fricción para los 4 humanos del equipo |
| BP-07 | **One change per folder** — cada feature = 1 carpeta `openspec/changes/<slug>/` | Permite paralelizar (Nicolás trabaja en `add-orchestrator/` mientras Andre en `add-auditor-modalidad/`) |
| BP-08 | **Pre-flight checklist en `tasks.md`** — owner, time-box, dep, DoD | El AI agent (sdd-apply) lee y ejecuta sin preguntar |

### 12.6 Cuándo NO usar SDD

- Tareas <30 min de pure refactor (renombrar variable, mover archivo) — overhead no se paga.
- Spike exploratorio donde el resultado no se va a mantener — usar branch `spike/*` y descartar.
- Bug fix obvio con test ya existente — basta TDD pelado.

> Para Day 2 (3h), aplicamos SDD/HDD **solo a los 2 auditores y al orquestador**. Tools, schemas y frontend van con TDD pelado.

---

## 12. Estructura OpenSpec del repo (a crear en Fase 0)

```
orquestador-minimax/
├── CONTEXT.md                          # este archivo (handoff)
├── README.md                           # quick start (a crear)
├── openspec/
│   ├── project.md                      # constitución del proyecto (lee TODO agente)
│   ├── AGENTS.md                       # rules para agentes (.claude/) — ver BP-02
│   ├── specs/                          # specs vivas (source of truth)
│   │   ├── orchestrator/spec.md
│   │   ├── auditor-modalidad/spec.md
│   │   ├── auditor-semantico/spec.md
│   │   └── aggregator/spec.md
│   ├── changes/                        # cambios en curso (1 carpeta = 1 PR)
│   │   ├── add-orchestrator/
│   │   │   ├── proposal.md
│   │   │   ├── design.md
│   │   │   ├── tasks.md
│   │   │   └── specs/orchestrator/spec.md   (delta sobre specs/orchestrator/)
│   │   ├── add-auditor-modalidad/
│   │   ├── add-auditor-semantico/
│   │   ├── add-aggregator/
│   │   └── add-frontend-visor/
│   └── archived/                       # changes completados + evidencia HDD
├── eval/
│   ├── dataset.csv                     # 20 contratos etiquetados (ver §9 DoD)
│   ├── runs/                           # outputs de cada eval-run
│   └── README.md                       # cómo correr eval
├── src/
│   ├── orchestrator/
│   ├── agents/
│   │   ├── auditor-modalidad.ts
│   │   ├── auditor-semantico.ts
│   │   └── aggregator.ts
│   ├── tools/                          # wrappers de los 18 endpoints SECOP
│   ├── schemas/                        # Zod schemas (D-08)
│   └── api/                            # endpoint POST /audit
├── frontend/
│   ├── app/audit/[id]/page.tsx
│   └── components/{ScoreCard,AlertList,ContractDetail}.tsx
└── tests/
    ├── unit/
    └── integration/
```

### 13.1 `openspec/project.md` — la constitución

Documento corto (~80 líneas) que TODO sub-agente lee al iniciar. Contiene:
- Stack non-negotiable (D-02)
- Modelo único MiniMax M2.7 (D-03)
- Endpoints SECOP disponibles (§2.5)
- Restricciones del reto (§0)
- Convenciones de código (TS strict, Zod, no try/catch silenciosos)

### 13.2 Slash commands de Claude Code a usar

| Comando | Quién | Cuándo |
|---|---|---|
| `/openspec:propose <name>` | Nicolás (Fase 1) | Crear nueva carpeta de cambio con scaffolding |
| `/openspec:apply <name>` | Cada owner | Implementar tasks.md de su cambio |
| `/openspec:archive <name>` | Nicolás (Fase 7) | Mover a archived/ + commit final |
| `Skill("strict-tdd")` | Cada owner | Durante apply, para TDD RED→GREEN |
| `Skill("judgment-day")` | Nicolás (Fase 7) | Cross-review adversarial pre-pitch |
| `Agent(subagent_type="reviewer")` | Paula | Revisar cada PR antes de merge |

### 13.3 Memoria compartida entre sesiones

- **Engram**: persistencia de decisiones (memory IDs #214, #215, #220, #222, #223, #224 ya guardados).
- **CONTEXT.md** (este archivo): single source of truth, en repo, leído por TODO agente al inicio.
- **`openspec/changes/<name>/proposal.md`**: estado de cada cambio activo.

> Si una sesión nueva de Claude Code se abre en este repo, debe correr: `mcp__engram__mem_search "orquestador-minimax"` + leer CONTEXT.md + listar `openspec/changes/`.

---

## 13. Recursos sobre la metodología

### SDD (Spec-Driven Development)

- **OpenSpec (framework recomendado)**: https://openspec.pro/ · GitHub https://github.com/Fission-AI/OpenSpec
- **What Is Spec-Driven Development? (Augment Code, 2026)**: https://www.augmentcode.com/guides/what-is-spec-driven-development
- **Best SDD Tools 2026**: https://www.augmentcode.com/tools/best-spec-driven-development-tools
- **Comparativa OpenSpec vs Spec Kit (Martin Fowler)**: https://martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html
- **OpenSpec Deep Dive**: https://redreamality.com/garden/notes/openspec-guide/
- **Enterprise SDD adoption (InfoQ)**: https://www.infoq.com/articles/enterprise-spec-driven-development/

### HDD (Hypothesis-Driven Development)

- **Practitioner's Guide (Alexander Cowan)**: https://www.alexandercowan.com/hypothesis-driven-development-practitioners-guide/
- **HDD applied (Statsig)**: https://www.statsig.com/perspectives/hypothesisdrivendevelopment
- **Harness DevOps Academy on HDD**: https://www.harness.io/harness-devops-academy/hypothesis-driven-development
- **Context Engineering Practical Guide**: https://contextengineering.ai/blog/hypothesis-driven-development/

### Claude Code + OpenSpec

- **OpenSpec en Claude Code (GitHub README)**: https://github.com/Fission-AI/OpenSpec
- **AI Agent Factory — SDD with Claude Code**: https://agentfactory.panaversity.org/docs/General-Agents-Foundations/spec-driven-development

---

## 14. Workflows individuales por integrante

> Cada workflow es **autocontenido y copy-paste-ready**. Cada integrante abre su archivo y lo sigue paso a paso. Cada bloque tiene prompts completos para invocar Claude Code, skills/agents a usar, documentación obligatoria a revisar via Context7, y Definition of Done explícito.

| Integrante | Track | Tiempo | Archivo |
|---|---|---|---|
| Nicolás | 🟦 Backend | 2h | [`workflows/01-nicolas-backend-2h.md`](workflows/01-nicolas-backend-2h.md) |
| Julián | 🟦 Backend | 2h | [`workflows/02-julian-backend-2h.md`](workflows/02-julian-backend-2h.md) |
| Paula | 🟧 Frontend | 1.5h | [`workflows/03-paula-frontend-90min.md`](workflows/03-paula-frontend-90min.md) |
| Nathalia | 🟧 Frontend | 1.5h | [`workflows/04-nathalia-frontend-90min.md`](workflows/04-nathalia-frontend-90min.md) |

### Sync points obligatorios

| T+ | Quién | Qué |
|---|---|---|
| **T+15** | Backend (Nicolás+Julián) | Schemas Zod del payload acordados → Frontend los importa |
| **T+30** | Todos | Status check rápido en chat: ¿bloqueador? |
| **T+60** | Backend → Frontend | Endpoint `/audit` stable (aunque sea con stub) → Frontend hace primer fetch real |
| **T+90** | Frontend (Paula+Nathalia) | Track frontend ENTREGA. Frontend pasa a smoke E2E con backend |
| **T+120** | Todos | Smoke E2E completo · 3 NITs reales devuelven output coherente |

Ver [`workflows/README.md`](workflows/README.md) para el índice y la coreografía completa.

---

## 15. Recursos del proyecto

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
