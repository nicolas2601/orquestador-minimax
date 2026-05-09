# Proposal — CLARA MVP Day 2

> **Change**: `clara-mvp-day2` · **Owner**: Nicolás (capitán) + Julián · **Branch**: `feat/nicolas-backend` · **Window**: 3h · **Status**: in-flight

---

## What changes

Introducir el **backend orquestador agentic** de CLARA: un endpoint HTTP `POST /audit` que recibe el NIT de una entidad pública colombiana y devuelve una auditoría ciudadana completa en lenguaje plano.

**Nuevos componentes**:

- `src/api/audit.ts` — servidor Hono con endpoint `POST /audit` (puerto 8787).
- `src/orchestrator.ts` — agente principal MiniMax-M2.7 que despacha sub-agentes.
- `src/agents/analizador.ts` — sub-agente LLM con 6 tools que detecta señales S-1/S-2/S-3.
- `src/agents/traductor.ts` — sub-agente LLM que reescribe señales a español plano colombiano.
- `src/agents/recomendador.ts` — sub-agente LLM que genera acciones ciudadanas + plantilla derecho de petición.
- `src/aggregator.ts` — lógica determinista que pondera señales y prepara estado para Traductor/Recomendador (NO llama LLM).
- `src/tools/secop.ts` — 6 wrappers tipados sobre `https://api-ronda2.tikno.pro` (la API SECOP del equipo, ya en producción).
- `src/schemas/audit.ts` — Zod schemas (`AuditRequestSchema`, `SignalSchema`, `AuditResponseSchema`) compartidos backend↔frontend.

**Brownfield reconstructed** (no se crea, ya existe):

- API SECOP `api-ronda2.tikno.pro` con 18 endpoints production-ready (snapshot 2026-05-06, 5.6M filas históricas + 1M de 2025).
- Postgres 16 con índices GIN tsvector spanish sobre `objeto_del_contrato`.
- Frontend Next.js 15 dashboard `panel.tikno.pro` (Paula extiende con ruta `/clara/[nit]`).
- Infra Coolify v4 + Cloudflare Tunnel.

---

## Why

El SECOP II expone 5.6M+ contratos públicos en formato técnico-jurídico (84 columnas, jerga procurial, modalidades, anticipos, NITs). Esto excluye a la población que paga los impuestos: **María en plaza de Bucaramanga, Carlos líder comunal, estudiantes universitarios, 600k habitantes de Santander** que no pueden auditar la plata pública porque no entienden el lenguaje.

CLARA cierra esa brecha:

- **PREGUNTAR** — el ciudadano escribe un NIT (o "mi alcaldía") sin saber jerga.
- **ENTENDER** — CLARA traduce el contrato a español plano y subraya partes sospechosas.
- **COMPARAR** — CLARA pone en contexto (¿este valor es normal? ¿el contratista aparece en muchas entidades?).
- **ACTUAR** — CLARA genera derecho de petición personalizado (Art. 23 CN + Ley 1755/2015) listo para firmar.

El reto del Hackathon Colombia 5.0 Day 2 (GobIA AUDITOR — SECOP II) pide explícitamente: *agente IA + LLM + score de riesgo + señales de alerta sobre datos públicos del Estado colombiano*. CLARA cumple los 4 requisitos como **producto ciudadano**, no como dashboard para auditores.

**Por qué arquitectura agentic (no un solo prompt)**:

1. 84 campos por contrato → contexto largo, alucinaciones probables con un solo prompt.
2. Las 3 tareas (analizar / traducir / recomendar) son heterogéneas en cognición.
3. Hay que cruzar fuentes externas (BD propia + RUES + plantillas legales) — multi-tool calling.
4. MiniMax-M2.7 tiene **Agent Teams framework nativo** + **97% skill adherence** sobre skills complejos → JSON estructurado consistente.

---

## Scope MVP (3h Day 2)

### Incluido

- ✅ Endpoint `POST /audit` con body `{nit_entidad}` o `{contract_id}`.
- ✅ Output con shape `{entidad, que_pasa, que_significa, que_podes_hacer, evidencia, derecho_peticion_md}` validado por Zod.
- ✅ **3 señales** detectables con evidencia trazable a la BD live:
  - **S-1** Objeto vago — el contrato no dice qué se entrega ("apoyo a la gestión", "fortalecimiento institucional").
  - **S-2** Contratista en múltiples entidades — la misma persona/empresa en 3+ entidades simultáneas.
  - **S-3** Sobrecostos vs vecinos — la entidad paga más que municipios cercanos del mismo departamento por el mismo tipo de contrato.
- ✅ Plantilla `derecho_peticion_md` personalizada con datos reales del contrato sospechoso (nombre entidad, NIT, número contrato, fecha, valor).
- ✅ Frontend `/clara/[nit]` (Paula+Nathalia) renderiza output narrativo en 3 secciones legibles + botón "Descargar derecho de petición".
- ✅ Smoke E2E con **3 NITs reales** de Santander que retornan output coherente:
  - 890201213 (Alcaldía Bucaramanga)
  - 890501434 (Floridablanca)
  - 890205565 (Gobernación Santander)
- ✅ README ejecutable con curl de ejemplo + las 3 env vars MiniMax.

### Calidad mínima

- TypeScript strict + `noUncheckedIndexedAccess`. Sin `any`. Sin `as` sin justificar.
- Validación Zod en TODOS los boundaries (HTTP input/output, tool input/output, LLM output estructurado).
- Tests mínimos en `aggregator` + `tools` (Strict TDD donde aplique).
- Sin secrets en commits — `.env` en `.gitignore`, solo `.env.example` con placeholders.
- Datos cuantitativos NUNCA del LLM — siempre vienen de tools que pegan a `api-ronda2.tikno.pro`.

---

## Out of scope (post-hackatón)

- ❌ Auth de usuario / multi-tenant / OAuth.
- ❌ Persistencia de runs (los `/audit` son stateless).
- ❌ Las 12 señales originales completas (S-04..S-12) — quedan en `archived/12-señales-extendidas/`.
- ❌ Pitch, slides, storytelling, demo emocional (decisión 2026-05-09: equipo se enfoca exclusivamente en software).
- ❌ Métricas / observability avanzada (basta `console.log` con prefix `[orchestrator]`).
- ❌ Modo oscuro, i18n, PWA, offline.
- ❌ Cache distribuido, rate limit por IP, CAPTCHA.
- ❌ Webhooks, suscripciones a alertas, notificaciones.
- ❌ Integración RUES / DANE (S-2 se aproxima vía `api-ronda2` — RUES queda para iteración 2).
- ❌ Fine-tuning del modelo, RAG sobre normativa legal (la plantilla de petición es estática).
- ❌ Re-deploy de Postgres / FastAPI / dashboard existentes — se reutiliza la infra Day 1 verificada.

---

## Riesgos y mitigación

| Riesgo | Probabilidad | Mitigación |
|---|---|---|
| MiniMax 429 rate limit en demo en vivo | Media | Retry exponential backoff (max 3) en orchestrator + cache 60s in-memory por NIT |
| API SECOP `api-ronda2` cae | Baja | Graceful degradation — orchestrator continúa con señales disponibles + log |
| Julián no termina los 3 sub-agentes para T+105 | Media | Stubs deterministas (template fijo) que Nicolás cubre temporalmente — deuda técnica documentada |
| LLM alucina NITs/valores | Alta sin guardas | Schema Zod estricto en output del LLM + reglas en prompt: *"NUNCA inventar números, solo los de signals[].evidencia"* |
| Tiempo se acaba antes de smoke E2E | Media | MVP fallback: 1 sub-agente (Analizador) + plantillas estáticas para Traductor+Recomendador = entrega válida |

---

## Definition of Done

- [ ] `curl -X POST localhost:8787/audit -d '{"nit_entidad":"890201213"}'` retorna 200 con `AuditResponseSchema` válido.
- [ ] 3 NITs reales (Bucaramanga, Floridablanca, Gobernación Santander) pasan smoke E2E coherente.
- [ ] Frontend `/clara/[nit]` renderiza output sin errores en mobile 375px y desktop.
- [ ] README ejecutable con instrucciones reproducibles.
- [ ] `pnpm typecheck` + `pnpm test` pasan en CI local.
- [ ] Commits con email noreply del integrante (NUNCA `agenciacreativalab@gmail.com`).
- [ ] `mem_save` de cierre con título "CLARA backend completo · 2026-05-09".
