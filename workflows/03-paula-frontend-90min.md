# Workflow — Paula · 🟧 Frontend · 1.5h (90 min)

> Page `/clara/[nit]` · Integración API real · Estados loading/error/empty · E2E con NITs reales

## Identidad del proyecto

- **Producto**: CLARA — Contratos en Lenguaje Real y Abierto
- **Tu rol**: Integradora de la API. Importás los tipos Zod del backend, hacés fetch al `POST /audit`, manejás todos los estados de UI
- **Tu output al final de los 90 min**: page Next.js funcional en `/clara/[nit]` que recibe el NIT por URL, llama al backend, muestra el output ciudadano renderizado por el componente de Nathalia
- **Compañera de track**: Nathalia (hace los componentes visuales; vos los enchufás al fetch)
- **Backend**: Nicolás + Julián exponen `POST http://localhost:8787/audit`

## Pre-flight (5 min)

```bash
cd /home/nicolas/orquestador-minimax

# 1. Git config (NUNCA agenciacreativalab)
git config user.email "103215353+Paulasaah@users.noreply.github.com"
git config user.name "Maria Paula Saavedra Martinez"
git config user.email   # verificar

# 2. Verificar Node y pnpm
node --version       # >= 20
pnpm --version       # si no está: npm install -g pnpm

# 3. Verificar acceso al endpoint backend (que aún no existe pero estará en T+60)
curl -s http://localhost:8787/health 2>/dev/null || echo "Backend aún no listo (esperado al inicio)"
```

Pega esto en Claude Code para arrancar:

```
Skill("skill-resolver")
mem_search "CLARA orquestador-minimax frontend"
Read /home/nicolas/orquestador-minimax/CONTEXT.md
Read /home/nicolas/orquestador-minimax/workflows/README.md
```

---

## Bloque 1 — Setup proyecto Next.js 15 (T+0 → T+15)

**Output**: app Next.js 15 funcional en `/home/nicolas/orquestador-minimax/frontend/`, route stub `/clara/[nit]/page.tsx`.

**Prompt para Claude Code**:

```
Soy Paula, equipo CLARA. Bloque 1 (15 min): scaffold del frontend.

TAREA:
1. Dentro de /home/nicolas/orquestador-minimax/, crear carpeta frontend/
2. Inicializar Next.js 15 con App Router + TypeScript + Tailwind:
   pnpm dlx create-next-app@latest frontend --ts --tailwind --app --src-dir --no-import-alias-customize --no-eslint
   (responder defaults a lo demás)
3. Adicional:
   - cd frontend && pnpm add zod
   - shadcn/ui init: pnpm dlx shadcn@latest init -d
   - shadcn add: button card badge skeleton alert
4. Estructura objetivo:
   frontend/
   ├── src/
   │   ├── app/
   │   │   ├── page.tsx                    # landing simple con form NIT (mío bloque 2)
   │   │   └── clara/[nit]/page.tsx        # page principal (mío bloque 2)
   │   ├── components/
   │   │   └── (Nathalia llena este folder)
   │   ├── lib/
   │   │   ├── api-client.ts              # mi fetch wrapper (bloque 2)
   │   │   └── schemas.ts                  # IMPORTAR de ../../src/schemas/audit.ts (re-export)
   │   └── types/
   └── ...

5. Configurar tsconfig paths para importar el schema del backend:
   "paths": { "@backend/*": ["../src/*"] }

ANTES:
1. Skill("skill-resolver")
2. mcp__context7__resolve-library-id "next.js" → query-docs "App Router 15 dynamic routes"
3. Skill("next-15-app-router") si está disponible

DoD bloque:
- pnpm dev arranca en :3000 sin error
- /clara/[nit]/page.tsx existe (puede ser stub "Hola NIT: {nit}")
- import { AuditResponseSchema } from '@backend/schemas/audit' funciona
```

**Skills/Agents**:
- `Skill("next-15-app-router")` (obligatorio si está disponible)
- `Skill("vercel-react-best-practices")`
- `Skill("shadcn-ui")` para los install commands

**Sync point T+15**: confirmá con Nicolás que `src/schemas/audit.ts` ya está pushed. Si todavía no, usá un mock temporal y migrás cuando esté.

**DoD**:
- [ ] `pnpm dev` arranca en :3000
- [ ] Stub de `/clara/[nit]/page.tsx` se ve en browser
- [ ] Commit `chore: frontend scaffold next 15 + shadcn`

---

## Bloque 2 — API client + page integrada (T+15 → T+45)

**Output**: page `/clara/[nit]` que llama al backend y mantiene los 4 estados (loading / error / empty / success).

**Prompt para Claude Code**:

```
Bloque 2 CLARA frontend. 30 min.

TAREA A: src/lib/api-client.ts
- function auditEntidad(nit: string, signal?: AbortSignal): Promise<AuditResponse>
- POST a NEXT_PUBLIC_API_URL (env, default http://localhost:8787) /audit
- Body: { nit_entidad: nit }
- Validar response con AuditResponseSchema.parse() ANTES de retornar
- Errores tipados: NetworkError | ValidationError | ServerError
- Timeout 15s con AbortController

TAREA B: src/app/clara/[nit]/page.tsx
- Server component que recibe params: { nit: string }
- Pasa el nit a un client component <ClaraView nit={nit} />

TAREA C: src/components/ClaraView.tsx (client component)
Estados:
1. Loading → <Skeleton /> de shadcn (3 cards apiladas)
2. Error → <Alert variant="destructive"> con mensaje humano + botón "Reintentar"
3. Empty (signals.length === 0) → mensaje "No detectamos alertas críticas en esta entidad"
4. Success → renderiza <CitizenOutput data={response} /> (componente que está haciendo Nathalia, importás como stub si aún no está)

Usá React Server Components donde puedas + 'use client' donde necesário (botón retry, fetch).

TAREA D: src/app/page.tsx (landing simple)
- Form con un input NIT + button "Analizar"
- onSubmit → router.push(`/clara/${nit}`)
- Texto simple: "Escribe el NIT de tu alcaldía o entidad pública"
- 3 chips con NITs de ejemplo (Bucaramanga, Floridablanca, Gobernación Santander) para click rápido

ANTES:
1. Skill("skill-resolver")
2. mcp__context7__query-docs next.js { query: "Server Component pass to Client Component dynamic params" }
3. Skill("tanstack-query-form") si vamos por React Query (recomendado para retry/cache); SI NO, useState/useEffect simple basta para 90 min

DoD bloque:
- /clara/890201213 muestra los 4 estados según respuesta del backend (mockear con MSW si backend no listo)
- Form en / funciona
```

**Skills/Agents**:
- `Skill("vercel-react-best-practices")` — Server vs Client Components
- `Skill("tanstack-query-form")` opcional si querés cache+retry built-in
- `Agent(subagent_type="frontend-developer")` para sub-tareas si te bloqueás

**Sync point T+30**: avisá tu progreso en chat. Si Nicolás aún no expone endpoint, levantá un MSW mock o dummy JSON local.

**Sync point T+60**: Backend stable → reemplazá mock por fetch real al `localhost:8787/audit`.

**DoD del bloque**:
- [ ] Los 4 estados visibles para `/clara/<algun-nit>`
- [ ] Form en `/` redirige al detalle
- [ ] Commit + push: `feat(frontend): clara page with 4 states`

---

## Bloque 3 — Smoke E2E + edge cases (T+45 → T+90)

**Output**: la página funciona con 3 NITs reales devolviendo respuestas reales del backend, edge cases manejados.

**Prompt para Claude Code**:

```
Bloque 3 CLARA frontend. 45 min. ÚLTIMO BLOQUE.

TAREA A: smoke E2E manual con 3 NITs reales (asumiendo backend live):
- /clara/890201213  (Bucaramanga)
- /clara/890501434  (Floridablanca)
- /clara/890205565  (Gobernación Santander)

Para cada uno, verificar que:
- Loading aparece <300ms
- Success renderiza <CitizenOutput /> (componente de Nathalia)
- Las 3 secciones (que_pasa / que_significa / que_podes_hacer) aparecen
- Botón "Generar derecho de petición" descarga un .md (o copia al clipboard)

TAREA B: edge cases
1. NIT inválido (ej. /clara/abc123) → mostrar error humano "Ese NIT no parece válido. ¿Querés probar con uno de los ejemplos?" + chips
2. NIT que el backend no encuentra → mostrar empty + "Esta entidad no apareció en SECOP 2025"
3. Backend down (network error) → "No pudimos conectarnos. Intentalo en unos segundos."
4. Backend timeout (>15s) → "El análisis está tomando más de lo normal. Probá con otro NIT o esperá."

TAREA C: integration con descarga del derecho de petición:
- Botón en CitizenOutput onClick → genera blob con derecho_peticion_md → download como derecho-peticion-{nombre-entidad}.md

TAREA D: validación a11y básica
- focus rings visibles
- todos los botones tienen aria-label
- los <Alert> tienen role="alert"
- contraste WCAG AA (verificar con devtools)

TAREA E: si Nathalia se atrasó con CitizenOutput, hacer un fallback minimal:
<pre> con JSON.stringify(response, null, 2)
así igual el endpoint queda demostrable.

ANTES:
1. Skill("skill-resolver")
2. Skill("playwright") opcional para automatizar smoke (si tenés tiempo)
3. Agent(subagent_type="testing-accessibility-auditor") al cerrar el bloque

DoD final:
- 3 NITs reales muestran respuesta correcta
- 4 edge cases manejados
- Descarga del derecho de petición funciona
- A11y básica verificada
- Commit + push final
```

**Skills/Agents**:
- `Skill("playwright")` opcional para smoke automatizado
- `Agent(subagent_type="testing-accessibility-auditor")` para auditoría WCAG
- `Agent(subagent_type="reviewer")` para review

**DoD del bloque (cierre)**:
- [ ] 3 NITs reales reportan respuesta visible
- [ ] 4 edge cases manejados con UX humana
- [ ] Descarga derecho de petición OK
- [ ] Commit + push final
- [ ] **mem_save** "CLARA frontend integración completa"

---

## Anti-patterns (NO hacer)

- ❌ NO uses `any` ni `as` en TS
- ❌ NO inventes el shape de la respuesta — IMPORTA siempre `AuditResponseSchema` del backend
- ❌ NO bloquees a Nathalia: si tu integración necesita un componente que no existe, hacé un stub funcional simple (`<pre>{JSON.stringify(data)}</pre>`) y migrás cuando ella entregue
- ❌ NO uses `useEffect` con fetch sin AbortController (memory leak)
- ❌ NO pongas el endpoint del backend hardcoded en código — leé de `process.env.NEXT_PUBLIC_API_URL`
- ❌ NO commits con `agenciacreativalab` (Engram #226)

## Checklist final (T+90)

- [ ] 3 NITs reales smoke OK
- [ ] Edge cases (4) manejados
- [ ] Descarga derecho de petición funciona
- [ ] A11y básica
- [ ] Commit + push final con co-authors
- [ ] mem_save de cierre

> Después de T+90, si Backend sigue trabajando: ofrécete a apoyar (testear endpoints, validar curl, ayudar a Nathalia con polish).

🎮 Vamos Pau, ez. ☕
