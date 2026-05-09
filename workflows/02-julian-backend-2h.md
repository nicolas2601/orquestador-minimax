# Workflow — Julián · 🟦 Backend · 2h

> Tools (wrappers SECOP API) + 3 sub-agentes (Analizador / Traductor / Recomendador)

## Identidad del proyecto

- **Producto**: CLARA — Contratos en Lenguaje Real y Abierto
- **Tu rol**: Builder de los componentes que el Orquestador (Nicolás) usa. 6 tools HTTP + 3 sub-agentes especialistas
- **Tu output al final**: 4 archivos funcionales en `src/tools/*.ts` + `src/agents/{analizador,traductor,recomendador}.ts`
- **Compañero de track**: Nicolás (define tipos y consume lo tuyo)

## Pre-flight (5 min)

```bash
cd /home/nicolas/orquestador-minimax

# 1. Git config (NUNCA agenciacreativalab)
git config user.email "126021771+Andrejulian21@users.noreply.github.com"
git config user.name "Julián"

git config user.email   # verificar

# 2. Env vars MiniMax
export ANTHROPIC_BASE_URL="https://api.minimax.io/anthropic"
export ANTHROPIC_AUTH_TOKEN="<MINIMAX_API_KEY>"
export ANTHROPIC_MODEL="MiniMax-M2.7"

# 3. Verificar API SECOP en vivo
curl -s "https://api-ronda2.tikno.pro/api/v1/entidades/top?limit=3" | jq
# Si HTTP 500 → avisá a Nicolás, hubo regresión del fix de hoy
```

Pega esto en Claude Code para arrancar:

```
Skill("skill-resolver")
mem_search "CLARA orquestador-minimax"
Read /home/nicolas/orquestador-minimax/CONTEXT.md
```

---

## Bloque 1 — Setup compartido con Nicolás (T+0 → T+15)

Nicolás hace el scaffold. Tu única tarea aquí: `git pull` cuando Nicolás avise, y verificar que `bun install` corre.

```bash
git pull
bun install
bun run tsc --noEmit   # debe pasar vacío
```

Una vez confirmado, lee tu Bloque 2.

---

## Bloque 2 — 6 Tools (wrappers SECOP API) (T+15 → T+45)

**Output**: 6 funciones TS con tipos Zod que llaman a `api-ronda2.tikno.pro` y devuelven datos limpios.

**Prompt para Claude Code**:

```
Soy Julián, equipo CLARA. Bloque 2: 6 tools wrappers para api-ronda2.tikno.pro.

TAREA: src/tools/secop.ts (un solo archivo, 6 funciones exportadas)

Cada función:
- Tipo input/output Zod-validated
- fetch con AbortController + timeout 8s
- Maneja HTTP 500/404 con error tipado (NO lanza excepción cruda)

Las 6 funciones:

1. getEntidad(nit: string): Promise<Entidad>
   GET /api/v1/entidades/{nit}
   Devuelve: { nombre, nit, departamento, sector, rama, total_contratos, valor_total }

2. getContratosEntidad(nit: string, limit=50): Promise<ContratoResumido[]>
   GET /api/v1/entidades/{nit}/contratos (si no existe, fallback: filtrar /api/v1/contratos por nit_entidad)
   Devuelve: lista con { id_contrato, objeto, modalidad, tipo, valor, proveedor, departamento }

3. getParetoEntidad(nit: string): Promise<{ ranking: number, percentil: number }>
   GET /api/v1/pareto/entidades, busca el nit en la respuesta

4. getAnomaliasFinancieras(limit=20): Promise<Anomalia[]>
   GET /api/v1/anomalias/financieras

5. getObjetosVagos(nit: string): Promise<{ count: number, ejemplos: string[] }>
   Filtra contratos del NIT donde objeto_del_contrato matchea "%apoyo%gestion%" o similar
   Si no hay endpoint directo: usar contratos + filter local

6. getRedContratistas(nit: string, min_entidades=3): Promise<{
     contratistas_multi: Array<{ nombre, n_contratos, n_entidades }>
   }>
   Cruzar contratos del NIT con la BD para encontrar contratistas que aparecen en >= min_entidades

ANTES de codear:
1. Skill("skill-resolver")
2. mcp__context7__resolve-library-id zod  →  query-docs "schema fetch validation"
3. Inspeccionar OpenAPI:
   curl -s https://api-ronda2.tikno.pro/openapi.json | jq '.paths | keys'

Tests en tests/secop.test.ts con bun test (mínimo 1 happy path por función + 1 NIT inválido)

Reglas:
- NO 'any', strict mode siempre
- NO catch silencioso — devolver Result<T, ToolError> tipado
- Cache 60s en memoria por nit (Map<string, {data, expires}>)
```

**Skills/Agents**:
- `Skill("strict-tdd")` (1 test antes de cada función)
- `Agent(subagent_type="tester")` opcional para acelerar tests
- `Agent(subagent_type="code-analyzer")` al final del bloque

**Documentación obligatoria via Context7**:
- `zod` — fetch validation pattern
- `hono/zod-validator` — middleware tipado (Nicolás lo usa, no vos, pero te sirve para entender shapes)

**DoD del bloque**:
- [ ] Las 6 funciones compilan
- [ ] `bun test tests/secop.test.ts` pasa
- [ ] Commit + push: `feat(tools): 6 SECOP API wrappers with Zod`

---

## Bloque 3 — Agent Analizador (T+45 → T+85)

**Output**: agente que consume tools, detecta las 3 señales (S-1 / S-2 / S-3), devuelve `Signal[]` tipado.

**Prompt para Claude Code**:

```
Bloque 3 CLARA: src/agents/analizador.ts

CONCEPTO: el Analizador es un AGENTE LLM (no un solo prompt). Recibe nit_entidad. Tiene acceso a las 6 tools del bloque 2. Decide qué tools llamar y compila las 3 señales.

CONTRATO:
async function analizar(nit: string): Promise<Signal[]>

Donde Signal sigue el schema de src/schemas/audit.ts:
{ id: 'S-1'|'S-2'|'S-3', nombre, evidencia, severity }

LÓGICA POR SEÑAL:

S-1 — Objeto vago:
- Llama getObjetosVagos(nit)
- Si count > 30% del total de contratos PS de la entidad → severity 'alta'
- Si 10-30% → 'media', si <10% → no disparar
- Evidencia: count + 1-2 ejemplos textuales reales

S-2 — Contratistas en múltiples entidades:
- Llama getRedContratistas(nit, min_entidades=3)
- Si hay >= 5 contratistas multi → 'alta'
- Si hay 1-4 → 'media', si 0 → no disparar
- Evidencia: top 3 con n_contratos y n_entidades reales

S-3 — Sobrecostos vs vecinos:
- Llama getEntidad(nit) para sacar departamento
- Llama getContratosEntidad(nit) para promedio
- Buscar 2-3 municipios vecinos del mismo dept (lista hardcoded para Santander)
- Comparar promedios. Si esta entidad paga >30% más → 'alta', 15-30% → 'media'
- Evidencia: tabla {entidad: $promedio} con la diferencia

USAR @anthropic-ai/claude-agent-sdk con sub-agent definido (NO uses messages.create directo): pasale las 6 tools y dejá que el LLM decida cuáles llamar y en qué orden. El system prompt:

  "Eres CLARA-Analizador. Tu trabajo es detectar SOLO 3 señales en contratos públicos:
   S-1: objeto vago. S-2: contratistas en múltiples entidades. S-3: sobrecostos.
   Para cada señal usá las tools que necesités. Devolvé un Signal[] estricto, validado por
   SignalSchema. NUNCA inventés números: TODOS los datos vienen de las tools.
   Si una tool devuelve error, omití esa señal y continuá con las otras."

Sampling: temperature=1.0, topP=0.95.

ANTES:
1. Skill("skill-resolver")
2. mcp__context7__query-docs claude-agent-sdk { query: "agent with multiple tools tool_use" }
3. Skill("strict-tdd")

Test mock: tests/analizador.test.ts con tools stubbed (sin red real).
```

**Skills/Agents**:
- `Skill("claude-api")` — patrones de tool_use
- `Agent(subagent_type="judgment-day")` al cerrar para review

**DoD del bloque**:
- [ ] `analizar('890201213')` (Bucaramanga) devuelve Signal[] con 1-3 señales reales
- [ ] Mock test pasa con tools stubbed
- [ ] Commit + push

---

## Bloque 4 — Agent Traductor + Agent Recomendador (T+85 → T+120)

**Output**: 2 agentes adicionales que cierran el flujo del orquestador de Nicolás.

**Prompt para Claude Code**:

```
Bloque 4 CLARA. 35 min. DOS sub-agentes:

═══ A) src/agents/traductor.ts ═══

CONTRATO:
async function traducir(args: {
  entidad: Entidad,
  signals: Signal[]
}): Promise<{ que_pasa: string, que_significa: string }>

Toma señales técnicas y las reescribe en español plano colombiano para un ciudadano. NO usa tools (es puro LLM con prompt).

System prompt:
  "Eres CLARA-Traductor. Tu única tarea: tomar hallazgos técnicos sobre contratación pública
   y reescribirlos en lenguaje plano para un ciudadano colombiano de 18-65 años SIN formación
   jurídica ni financiera.

   REGLAS DE VOZ:
   - Hablás en 2da persona ('tu alcaldía', 'tu plata').
   - NO uses jerga: 'modalidad de contratación' → 'forma de elegir contratistas'.
     'objeto del contrato' → 'lo que se contrató'. 'NIT' → 'identificación de la entidad'.
   - Coloquial colombiano, NO neutro genérico ('plata' OK, 'guita' NO).
   - Usá ejemplos cotidianos: 'es como contratar a alguien para ayudar en la casa sin decir
     si tiene que cocinar, limpiar o cuidar a los niños'.
   - Máx 800 chars en que_pasa, 1000 chars en que_significa.
   - NUNCA inventés números: solo usás los que están en signals[].evidencia.
   - NO menciones que sos un LLM ni que estás 'analizando'. Hablás directo al ciudadano."

Output JSON validado contra los campos correspondientes de AuditResponseSchema.

═══ B) src/agents/recomendador.ts ═══

CONTRATO:
async function recomendar(args: {
  entidad: Entidad,
  signals: Signal[],
  contratos_evidencia: ContratoResumido[]   // del Analizador
}): Promise<{
  que_podes_hacer: Array<{titulo, descripcion, esfuerzo}>,
  derecho_peticion_md: string
}>

Genera 2-3 acciones ciudadanas concretas + plantilla de derecho de petición personalizada.

Acciones (siempre en este orden, esfuerzo creciente):
1. 'bajo' — Derecho de petición (15 min, gratis, Art. 23 Constitución)
2. 'medio' — Veeduría ciudadana (registrar en Personería)
3. 'alto' — Reportar a periodismo investigativo (Cuestión Pública, La Liga, Verdad Abierta)

derecho_peticion_md: markdown listo para descargar/imprimir, con:
  - Encabezado dirigido al representante legal de la entidad (sale de Entidad)
  - Cuerpo refiriendo los contratos sospechosos (id_contrato del array contratos_evidencia)
  - Solicitud de información (3-5 puntos concretos basados en las señales)
  - Recordatorio: 15 días hábiles para responder según ley 1755/2015
  - Datos del solicitante: [TU NOMBRE] / [TU CÉDULA] / [TU DIRECCIÓN] (placeholders)

ANTES:
1. Skill("skill-resolver")
2. WebSearch "modelo derecho de petición Colombia 2026" (pero NO copiar literal — usar como referencia para estructura legal correcta)
3. Skill("claude-api")

Tests con mocks de Entidad + Signal[] stub.
```

**Skills/Agents**:
- `Skill("claude-api")`
- `Agent(subagent_type="reviewer")` al final del bloque para validar voz/registro
- `Agent(subagent_type="judgment-day")` para review adversarial

**DoD del bloque (cierre)**:
- [ ] `traducir(...)` devuelve texto < 800/1000 chars en español plano
- [ ] `recomendar(...)` devuelve 2-3 acciones + derecho de petición markdown válido
- [ ] Commit + push: `feat(agents): traductor + recomendador with citizen voice`
- [ ] **mem_save** con título "CLARA · 3 sub-agentes completos"

---

## Anti-patterns (NO hacer)

- ❌ NO inventes datos en los prompts del Traductor/Recomendador — solo trabajan con `signals[]` que viene del Analizador
- ❌ NO uses jerga jurídica/financiera en outputs ciudadanos
- ❌ NO copies plantillas de derecho de petición literal de la web — adaptalas para que tengan los datos REALES del contrato
- ❌ NO commits con `agenciacreativalab` (Engram #226)
- ❌ NO bajes temperature debajo de 1.0
- ❌ NO uses `try/catch` silencioso en tools — errores deben ser visibles para el orquestador

## Checklist final (T+120)

- [ ] 6 tools + 3 agentes commited
- [ ] Tests pasando
- [ ] `bun run tsc --noEmit` ok
- [ ] Co-authors en commits
- [ ] mem_save de cierre

🎮 GG senpai. Cualquier cosa avísale a Nicolás. ☕
