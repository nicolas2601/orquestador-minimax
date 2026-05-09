# openspec/project.md — Constitución de CLARA

> **Documento de máxima autoridad del proyecto.** Cualquier sub-agente, dev humano o sesión de Claude Code DEBE leer este archivo al iniciar. Las reglas de aquí son **non-negotiable** salvo que se mergee un `change` que las modifique.

## Identidad

- **Nombre del producto**: CLARA — *Contratos en Lenguaje Real y Abierto*
- **Equipo**: Syntax Error (Nicolás · Julián · Paula · Nathalia)
- **Tipo**: hackathon delivery + base post-hackatón
- **Repo**: https://github.com/nicolas2601/orquestador-minimax (privado)
- **Documento de visión completa**: [`/CONTEXT.md`](../CONTEXT.md)

## Propósito (one-liner)

Plataforma agentic con orquestador MiniMax M2.7 + swarm de sub-agentes que **traduce los contratos del SECOP II a lenguaje que cualquier ciudadano entiende**, le muestra los riesgos en su contrato real y le genera herramientas de acción concreta (derecho de petición, veeduría, denuncia).

## Stack non-negotiable

| Capa | Tech | Versión |
|---|---|---|
| Backend runtime | Node.js | ≥20 |
| Backend lang | TypeScript strict | 5.7+ |
| HTTP server | Hono + `@hono/node-server` | 4.6+ |
| Validación | Zod | 3.24+ |
| LLM SDK | `@anthropic-ai/claude-agent-sdk` apuntado a MiniMax | 0.1+ |
| Modelo | **MiniMax-M2.7** vía `https://api.minimax.io/anthropic` | (único modelo) |
| Frontend | Next.js 15 App Router + Tailwind v4 + shadcn/ui | 15.1+ |
| Animación | Framer Motion | latest |
| Datos | API existente `https://api-ronda2.tikno.pro` (18 endpoints) | snapshot 2026-05-06 |

> Cambios al stack requieren `change` con justificación.

## Sampling MiniMax (obligatorio en cada llamada LLM)

```ts
{ temperature: 1.0, top_p: 0.95 }
```

NO bajar temperature debajo de 1.0 — degrada el output según docs oficiales de MiniMax.

## Reglas de código

1. **TypeScript strict** + `noUncheckedIndexedAccess` + `noImplicitOverride`. Sin `any`. Sin `as` salvo casos justificados con comentario.
2. **Validación Zod en TODOS los boundaries** (HTTP input, HTTP output, tool input, tool output, LLM output cuando sea estructurado).
3. **Datos cuantitativos NUNCA salen del LLM** — siempre vienen de tools que pegan a `api-ronda2.tikno.pro`. El modelo solo TRADUCE.
4. **Errores tipados** (`Result<T, E>` o discriminated unions). NO `try/catch` silencioso.
5. **Tests mínimos** en aggregator + tools. Strict TDD donde aplique (ver `Skill("strict-tdd")`).
6. **Ningún secret en commits**. `.env` está en `.gitignore`. Solo `.env.example` con placeholders.
7. **Commits con email noreply** del integrante. NUNCA `agenciacreativalab@gmail.com`. Formato: `<github_id>+<login>@users.noreply.github.com`.
8. **Co-authors en cada commit del equipo** cuando el cambio cruza tracks.

## Reglas de voz (output ciudadano)

- **2da persona**, español plano colombiano. "Tu alcaldía", "tu plata", "te explicamos".
- **NO jerga**: "modalidad de contratación" → "forma de elegir contratistas". "NIT" → "identificación".
- **Ejemplos cotidianos** para conceptos abstractos: *"contratar a alguien sin decirle qué hacer es como…"*
- **NO emojis decorativos** salvo en jerarquía visual (los 3 numeritos del CitizenOutput).
- **Máximo 800 chars** en `que_pasa`, **1000 chars** en `que_significa`.
- **NUNCA inventar números**: solo los que vienen en `signals[].evidencia`.

## Reglas de UI

- Paleta cálida (off-white + verde menta + naranja terroso). NO violetas/azules SaaS.
- Mobile-first (375px). Desktop max-width 2xl centrado.
- `prefers-reduced-motion` respetado en TODA animación.
- WCAG AA mínimo (contraste ≥4.5:1 body, ≥3:1 large).
- shadcn/ui como base de componentes.

## Boundaries — Foco del MVP (3h Day 2)

✅ **Sí**:
- Endpoint `POST /audit` con body `{nit_entidad}` o `{contract_id}`
- Output con shape `{que_pasa, que_significa, que_podes_hacer, evidencia, derecho_peticion_md}`
- 3 señales: S-1 objeto vago / S-2 contratistas multi-entidad / S-3 sobrecostos vs vecinos
- Frontend `/clara/[nit]` con 3 secciones legibles + descarga derecho de petición
- 3 NITs reales de Santander pasan smoke E2E

❌ **No** (en este MVP — quedan post-hackatón):
- Pitch, slides, storytelling, demo emocional
- Auth de usuario
- Persistencia de runs (los runs son stateless)
- Más de 3 señales (las 12 originales viven en `archived/12-señales-extendidas/`)
- Métricas / observability avanzada
- Modo oscuro
- i18n

## Audiencia

Ver [`CONTEXT.md` §3](../CONTEXT.md). Personas tipo: María (vendedora plaza), Carlos (líder comunal), estudiante, 600k habitantes Bucaramanga. NO es para analistas, periodistas técnicos, ni órganos de control.

## Metodología

- **SDD brownfield + HDD por agente** (ver `CONTEXT.md` §11).
- **OpenSpec** estructura: `openspec/{project.md,AGENTS.md,specs/,changes/,archived/}`.
- **Strict TDD** donde aplique (skill `strict-tdd`).
- **Skills resolver** (skill `skill-resolver`) al inicio de cada sesión.
- **Judgment Day** review adversarial al cerrar cada `change` (skill `judgment-day`).

## Reto del hackatón

Ver [`CONTEXT.md` §0](../CONTEXT.md). Día 2 Colombia 5.0. Reto oficial: GobIA Auditor SECOP II. Restricción dura: solo datos públicos del Estado colombiano.
