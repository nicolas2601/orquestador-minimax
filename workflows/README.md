# Workflows — CLARA · Hackathon Day 2

Cada integrante del equipo Syntax Error tiene un workflow individual con prompts copy-paste-ready, skills a invocar, y Definition of Done por bloque. Lee SOLO tu workflow; los demás son referencia.

## Roster y archivos

| Integrante | Track | Tiempo | Archivo |
|---|---|---|---|
| Nicolás | 🟦 Backend (capitán) | 2h | [`01-nicolas-backend-2h.md`](01-nicolas-backend-2h.md) |
| Julián | 🟦 Backend | 2h | [`02-julian-backend-2h.md`](02-julian-backend-2h.md) |
| Paula | 🟧 Frontend | 1.5h | [`03-paula-frontend-90min.md`](03-paula-frontend-90min.md) |
| Nathalia | 🟧 Frontend | 1.5h | [`04-nathalia-frontend-90min.md`](04-nathalia-frontend-90min.md) |

## Coreografía (3h totales)

```
T+0    ┬───────────────────────────────────────────────
       │ TODOS sync inicial 5 min:
       │  · Cada uno abre su workflows/0X-*.md
       │  · Verificar env vars MiniMax + Engram + acceso api-ronda2
       │  · Confirmar tracks
       │
T+15   ┼ SYNC: Backend confirma schemas Zod → Frontend importa
       │  · Nicolás publica src/schemas/audit.ts en main
       │  · Frontend (Paula) hace `git pull` y lo importa como type
       │
T+30   ┼ Status check 2 min:
       │  · Cada uno reporta % avance + bloqueador
       │
T+60   ┼ SYNC: Backend endpoint stable → Frontend integra real
       │  · Nicolás expone POST /audit (puede ser stub aún)
       │  · Paula reemplaza mock por fetch real
       │
T+90   ┼ FRONTEND ENTREGA:
       │  · Paula + Nathalia terminan track principal
       │  · Pasan a smoke E2E con Backend (que sigue trabajando)
       │  · Si Backend tiene bloqueador → Frontend ayuda con datos curados
       │
T+120  ┴ BACKEND ENTREGA:
         · Smoke E2E completo: 3 NITs reales devuelven output coherente
         · `git push` final
         · README listo
```

## Reglas globales (TODOS deben respetar)

1. **NUNCA** committear con `agenciacreativalab@gmail.com`. Antes del primer commit:
   ```bash
   git config user.email "<TU_GITHUB_ID>+<TU_LOGIN>@users.noreply.github.com"
   git config user.name "<Tu Nombre>"
   ```
   IDs de GitHub del equipo:
   - Nicolás: `148390091+nicolas2601@users.noreply.github.com`
   - Julián: `126021771+Andrejulian21@users.noreply.github.com`
   - Paula: `103215353+Paulasaah@users.noreply.github.com`
   - Nathalia: `141141023+NathQuintero@users.noreply.github.com`

2. **Antes de codear cualquier integración con MiniMax / Claude Agent SDK / Next.js**, invocar Context7:
   ```
   mcp__context7__resolve-library-id { libraryName: "<nombre>" }
   mcp__context7__query-docs { libraryId: "<id>", query: "<lo que necesitas>" }
   ```

3. **Un cambio = un commit con co-authors del equipo**. Mensaje descriptivo. Ejemplo:
   ```bash
   git commit -m "feat(orchestrator): wire 3 sub-agents with MiniMax M2.7

   Co-authored-by: Julián <126021771+Andrejulian21@users.noreply.github.com>
   Co-authored-by: Maria Paula Saavedra Martinez <103215353+Paulasaah@users.noreply.github.com>
   Co-authored-by: Nathalia Quintero <141141023+NathQuintero@users.noreply.github.com>"
   ```

4. **Datos cuantitativos NUNCA se inventan por el LLM** — siempre vienen de tools (HTTP a `api-ronda2.tikno.pro`). El modelo solo TRADUCE.

5. **Si te bloqueás >10 min**: pedir ayuda en chat. NO esperes en silencio.

6. **Skills resolver**: cada uno invoca `Skill("skill-resolver")` al inicio para que las reglas del proyecto vivan en cada sub-agent que despachen.

## Stack non-negotiable (ver CONTEXT.md §7)

- **Backend**: TypeScript strict + Bun runtime + `@anthropic-ai/claude-agent-sdk` + Hono (endpoint) + Zod
- **LLM**: MiniMax M2.7 vía endpoint Anthropic-compat (3 env vars, ver workflows individuales)
- **Frontend**: Next.js 15 App Router + Tailwind v4 + shadcn/ui + Framer Motion
- **Datos**: API existente `https://api-ronda2.tikno.pro` (18 endpoints, ver CONTEXT.md §2.5)

## Si te perdés

- Lee tu workflow.
- Si tu workflow no responde → leé `CONTEXT.md` §3 Visión y §6 Señales.
- Si todavía dudás → preguntá en chat al capitán (Nicolás).
- Si Nicolás está bloqueado → pregunta a Engram: `mem_search "CLARA orquestador-minimax"`.
