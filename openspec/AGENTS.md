# openspec/AGENTS.md — Reglas para sub-agentes

> Cualquier sub-agente despachado en este proyecto (orquestador, analizador, traductor, recomendador, sub-agentes generales de Claude Code) DEBE recibir este bloque verbatim en el prompt bajo `## Project Standards (auto-resolved)`.

## Compact Rules (inyectables)

- [project] Producto se llama **CLARA** (Contratos en Lenguaje Real y Abierto). NO "GobIA Auditor".
- [project] Modelo único: **MiniMax-M2.7** vía `ANTHROPIC_BASE_URL=https://api.minimax.io/anthropic`. NO uses Claude/GPT/Gemini.
- [project] Sampling: `temperature: 1.0`, `top_p: 0.95`. NO bajar.
- [strict-tdd] Antes de código nuevo, escribe el test que falla.
- [strict-tdd] Confirma RED literalmente antes de pasar a GREEN.
- [code-style] TypeScript strict + `noUncheckedIndexedAccess`. NO `any` ni `as` sin justificar.
- [code-style] Validación Zod en TODOS los boundaries (HTTP, tools, LLM output).
- [data-integrity] Datos cuantitativos SOLO de tools. El LLM NUNCA inventa números.
- [voice] Output ciudadano en 2da persona, español plano colombiano. NO jerga.
- [voice] Máx 800 chars `que_pasa`, 1000 chars `que_significa`.
- [git] Email noreply del integrante en commits. NUNCA `agenciacreativalab@gmail.com`.
- [git] Cada integrante en SU branch (`feat/<nombre>-<scope>`). Merge por PR a main.
- [secrets] `.env` jamás se commitea. Sólo `.env.example` con placeholders.
- [openspec] Cualquier cambio sustantivo se documenta en `openspec/changes/<slug>/{proposal,tasks}.md` antes de codear.
- [judgment-day] Cambios >50 LOC requieren review adversarial al cerrar.

## Resolución y formato

Ver `Skill("skill-resolver")`. La resolución cachea estas reglas en Engram bajo `skill-registry/orquestador-minimax`.

## Feedback Loop

Cada sub-agente DEBE devolver en su Result Contract uno de:
- `skill_resolution: "injected"` — reglas presentes y aplicadas.
- `skill_resolution: "fallback-registry"` — leyó Engram directamente.
- `skill_resolution: "fallback-path"` — leyó `.md` files (lento, pedir fix).
- `skill_resolution: "none"` — sin reglas, escalar al usuario.

## Si una regla bloquea la tarea

NO la sobreescribas silenciosamente. Para y reporta el conflicto al orquestador / al humano.
