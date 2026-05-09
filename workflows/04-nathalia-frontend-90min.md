# Workflow — Nathalia · 🟧 Frontend · 1.5h (90 min)

> Design tokens · Componente `<CitizenOutput>` (3 secciones) · Polish · A11y

## Identidad del proyecto

- **Producto**: CLARA — Contratos en Lenguaje Real y Abierto
- **Tu rol**: UX y UI. Defines el lenguaje visual del producto y construyes el componente principal que el ciudadano va a leer
- **Tu output al final de los 90 min**: archivo `<CitizenOutput data={response} />` que renderiza las 3 secciones (Qué pasa / Qué significa / Qué podés hacer) + design tokens consistentes en todo el frontend
- **Compañera de track**: Paula (integra tu componente con el fetch real)

## Pre-flight (5 min)

```bash
cd /home/nicolas/orquestador-minimax

# 1. Git config (NUNCA agenciacreativalab)
git config user.email "141141023+NathQuintero@users.noreply.github.com"
git config user.name "Nathalia Quintero"
git config user.email   # verificar

# 2. Esperar a que Paula termine bloque 1 (T+15) para tener proyecto Next 15 listo
git pull   # si Paula ya pusheó
ls frontend/   # debe tener src/app/ etc.

# 3. Si no hay frontend/ todavía → coordinar con Paula en chat ("¿ya pushaste el scaffold?")
```

Pega esto en Claude Code para arrancar:

```
Skill("skill-resolver")
mem_search "CLARA orquestador-minimax frontend design"
Read /home/nicolas/orquestador-minimax/CONTEXT.md
Read /home/nicolas/orquestador-minimax/workflows/README.md
```

---

## Bloque 1 — Setup compartido + design tokens (T+0 → T+30)

**Output**: paleta + tipografía + spacing tokens en `frontend/src/styles/tokens.css` o `tailwind.config.ts`. Componentes shadcn base instalados.

**Prompt para Claude Code**:

```
Soy Nathalia, equipo CLARA. Bloque 1 (30 min): design tokens + setup visual.

CONTEXTO DE MARCA (no negociable):
CLARA es un producto CIUDADANO, no técnico. La voz es cálida, clara, directa, no
intimidante. Nada de "dashboard corporativo" ni "fintech techy". Tonal cercano
al diario que la abuela puede leer.

PALETA OBJETIVO:
- Base: blancos cálidos (off-white), grises suaves para texto secundario
- Acento primario: verde menta moderado (#1F9D8A ó similar) — confianza ciudadana
- Acento alerta: naranja terroso (#D97706), NO rojo agresivo, para señales medias
- Alerta crítica (las 3 señales coinciden): rojo apagado (#B91C1C)
- NO violetas/azules tipo SaaS. NO neon. NO degradés.

TIPOGRAFÍA:
- Display + body: Inter (default Next 15) o Geist (también default) — usá lo que ya está
- Tamaños: text-base 16px / text-lg 18px / heading-2 24px / heading-1 32px
- Line-height generoso (1.6 en body) para legibilidad ciudadana

SPACING:
- Cards generosas: p-6 mínimo
- Vertical rhythm: gap-4 entre cards, gap-2 dentro

TAREAS:

1. frontend/tailwind.config.ts:
   Extender theme con colors.clara.* (primary, alert, alertHigh, surface, mutedText)

2. frontend/src/app/globals.css:
   - Definir CSS variables semánticas (--clara-bg, --clara-surface, --clara-border, etc.)
   - Modo claro por default. Modo oscuro opcional (no prioritario en 90min).
   - prefers-reduced-motion: respetarlo (nada de bouncy animations)

3. frontend/src/components/ui/ (shadcn — Paula ya hizo install):
   - Verificar Card, Badge, Button, Alert, Skeleton instalados
   - Agregar custom variants para Badge: 'señal-baja' (verde menta), 'señal-media' (naranja), 'señal-alta' (rojo apagado)

4. Crear frontend/src/components/CitizenLayout.tsx:
   Wrapper de página con max-w-2xl mx-auto p-6 (mobile-first), header simple "CLARA"

ANTES:
1. Skill("skill-resolver")
2. Skill("frontend-design")
3. Skill("shadcn-ui") y Skill("ui-ux-pro-max") para inspiración paleta
4. mcp__context7__query-docs tailwindcss { query: "tailwind v4 theme extend custom colors" }

DoD bloque:
- tailwind.config.ts con tokens clara.*
- globals.css con CSS variables
- 3 variants de Badge funcionan
- CitizenLayout renderiza el child centrado y limpio
- Visualmente: NO se ve genérico AI-style (anti-slop)
```

**Skills/Agents**:
- `Skill("frontend-design")` (obligatorio)
- `Skill("ui-ux-pro-max")` para anti-slop guardrails
- `Skill("web-design-guidelines")` para a11y baseline
- `Agent(subagent_type="design-ui-designer")` opcional para sub-tareas

**Sync point T+15**: Paula publica `AuditResponseSchema` del backend → vos lo importás para construir el componente con los tipos correctos.

**DoD**:
- [ ] Tokens consistentes en `tailwind.config.ts` + `globals.css`
- [ ] 3 variants de Badge se ven distintas en el browser
- [ ] CitizenLayout se ve limpio en mobile (375px) y desktop
- [ ] Commit `feat(design): clara design tokens + layout`

---

## Bloque 2 — Componente `<CitizenOutput>` (T+30 → T+60)

**Output**: el componente principal que renderiza la respuesta del backend en 3 secciones legibles + acción CTA.

**Prompt para Claude Code**:

```
Bloque 2 CLARA UI. 30 min.

TAREA: src/components/CitizenOutput.tsx

PROPS:
type Props = {
  data: AuditResponse  // importado de @backend/schemas/audit
}

ESTRUCTURA VISUAL (mobile-first):

┌──────────────────────────────────────────┐
│  CitizenLayout                           │
│  ┌────────────────────────────────────┐  │
│  │ HEADER ENTIDAD                     │  │
│  │ {entidad.nombre}                   │  │
│  │ NIT {entidad.nit} · {dept}         │  │
│  │ [Badge severidad si aplica]        │  │
│  └────────────────────────────────────┘  │
│                                           │
│  ┌────────────────────────────────────┐  │
│  │ 1️⃣ QUÉ PASA                        │  │
│  │ {data.que_pasa}  (markdown render) │  │
│  └────────────────────────────────────┘  │
│                                           │
│  ┌────────────────────────────────────┐  │
│  │ 2️⃣ QUÉ SIGNIFICA                   │  │
│  │ {data.que_significa}               │  │
│  │ [Lista de señales con badges]      │  │
│  └────────────────────────────────────┘  │
│                                           │
│  ┌────────────────────────────────────┐  │
│  │ 3️⃣ QUÉ PODÉS HACER                 │  │
│  │ {data.que_podes_hacer.map(...)}    │  │
│  │ Cada acción:                       │  │
│  │  · título + descripción            │  │
│  │  · esfuerzo (chip)                 │  │
│  │  · si es derecho de petición →     │  │
│  │    Button "Descargar plantilla"    │  │
│  └────────────────────────────────────┘  │
│                                           │
│  Footer: "CLARA · Datos públicos del     │
│           SECOP · Hackathon Col 5.0"     │
└──────────────────────────────────────────┘

REGLAS:
- Markdown se renderiza con react-markdown (pnpm add react-markdown)
- NO uses emojis 1️⃣2️⃣3️⃣ del estilo emoji moderno: usá numeritos en círculo CSS o
  tipografía display para "PASO 1" / "PASO 2" / "PASO 3" — más sobrio
- Cada Card tiene espaciado p-6 generoso, border-radius medio (rounded-xl), shadow sutil
- Animación sutil al cargar (FadeIn de Framer Motion, 200ms, una vez)
- prefers-reduced-motion → desactiva la animación
- Botón "Descargar plantilla" → onClick { onDownloadDP() } (callback prop, Paula lo conecta)

A11Y:
- Headings semánticos correctos (h1 entidad, h2 cada sección)
- Cada Badge con aria-label descriptivo ("Señal de severidad alta: contratista en múltiples entidades")
- Focus rings visibles en botones
- Contraste verificado WCAG AA (≥4.5:1 body, ≥3:1 large text)

ANTES:
1. Skill("skill-resolver")
2. Skill("frontend-design")
3. Skill("motion") para Framer Motion patterns
4. mcp__context7__query-docs react-markdown { query: "render markdown with custom components" }

EXPORTS:
- export default CitizenOutput
- export type CitizenOutputProps

DoD bloque:
- Renderiza con un AuditResponse mock (creá uno en stories/mock.ts)
- Las 3 secciones se ven bien en 375px y desktop
- Animación FadeIn presente pero respeta prefers-reduced-motion
- A11y básica OK (testear con devtools)
```

**Skills/Agents**:
- `Skill("frontend-design")` (obligatorio)
- `Skill("motion")` para animaciones
- `Skill("ui-ux-pro-max")` para anti-slop checklist
- `Agent(subagent_type="design-whimsy-injector")` opcional para microdetalles

**DoD**:
- [ ] CitizenOutput renderiza con mock sin errores
- [ ] Mobile + desktop OK
- [ ] A11y verificada
- [ ] Commit + push: `feat(ui): CitizenOutput component with 3 sections`

---

## Bloque 3 — Polish + responsive + a11y final (T+60 → T+90)

**Output**: detalles que hacen la diferencia entre "MVP" y "producto humano". Microcopy, micro-interactions, contrastes finos.

**Prompt para Claude Code**:

```
Bloque 3 CLARA UI. 30 min. ÚLTIMO BLOQUE.

TAREAS:

1. MICROCOPY DEL FRONT (revisá toda la app):
   - Form landing: "¿Querés saber qué hace tu alcaldía con la plata pública?"
   - Loading: "Estoy revisando los contratos..." (con dots animados)
   - Empty: "No detecté alertas críticas en esta entidad. Eso no significa que todo esté bien — significa que las 3 señales que CLARA busca no se dispararon."
   - Error: "Algo no anduvo. Probá refrescar o usá otra entidad."
   - Footer global: "CLARA traduce el SECOP a lenguaje humano. Datos del Estado colombiano (api-ronda2.tikno.pro). Hackathon Col 5.0."

2. MICRO-INTERACTIONS:
   - Hover en chips de NIT ejemplo: scale-[1.02] ease-out 150ms
   - Botón "Descargar derecho de petición": al click, sutil pulse + tooltip "¡Descargado! Imprimilo o envialo por correo."
   - Card sections: stagger en aparición (0ms, 80ms, 160ms para las 3 secciones)
   - prefers-reduced-motion: TODO desactivado

3. RESPONSIVE FINAL:
   - 375px (iPhone SE): vertical, gaps cómodos
   - 768px (tablet): igual que 375 hasta 1024
   - 1024+ (desktop): max-w-2xl centrado, NO ancho completo (mantener legibilidad)

4. A11Y FINAL:
   - Run Skill("seo-page") o Agent("testing-accessibility-auditor") en /clara/890201213
   - Revisar:
     · Contraste de cada chip / badge
     · Orden de tabulación (form → enviar; en CitizenOutput: secciones → CTA)
     · Skip-link al main si hay navbar
     · alt text en cualquier imagen (hay?)
     · prefers-reduced-motion respetado en TODO

5. ANTI-SLOP CHECK (último — antes del commit):
   - ¿Se ve genérico tipo "ChatGPT con UI"? → NO debería
   - ¿Tiene la voz CLARA (cálida, ciudadana)? → SÍ debería
   - ¿Funcionaría para tu mamá si nunca usó SECOP? → SÍ debería

ANTES:
1. Skill("skill-resolver")
2. Skill("ui-ux-pro-max")
3. Agent(subagent_type="testing-accessibility-auditor")

DoD final:
- A11y WCAG AA passed
- Microcopy en TODOS los estados
- Animations sutiles (no bouncy)
- Funciona perfecto en 375 / 768 / 1280
- Commit + push final
```

**Skills/Agents**:
- `Skill("ui-ux-pro-max")` (obligatorio para anti-slop)
- `Skill("web-design-guidelines")`
- `Agent(subagent_type="testing-accessibility-auditor")` (auditoría final)
- `Agent(subagent_type="design-whimsy-injector")` opcional

**DoD del bloque (cierre)**:
- [ ] Microcopy en cada estado
- [ ] Animations respetan prefers-reduced-motion
- [ ] WCAG AA verificada
- [ ] 375 / 768 / 1280 todos OK
- [ ] Commit final + push
- [ ] **mem_save** "CLARA UI completa con design tokens + CitizenOutput"

---

## Anti-patterns (NO hacer)

- ❌ NO uses paletas violetas/azules SaaS — perdés la identidad ciudadana
- ❌ NO `shadow-2xl` ni `rounded-3xl` aggressive — sutil siempre
- ❌ NO bouncy animations — el producto es serio (es plata pública)
- ❌ NO emojis decorativos por todos lados — usalos solo en jerarquía (los 3 numeritos del CitizenOutput) y nada más
- ❌ NO copys aspiracionales tipo "Empoderate con tu data" — directo y humano: "Te ayudamos a entender en qué se gasta tu plata"
- ❌ NO commits con `agenciacreativalab` (Engram #226)
- ❌ NO desactives prefers-reduced-motion

## Checklist final (T+90)

- [ ] Design tokens consistentes
- [ ] CitizenOutput funcional con AuditResponse real
- [ ] Microcopy + micro-interactions
- [ ] WCAG AA passed
- [ ] Responsive 375/768/1280
- [ ] Commit + push con co-authors
- [ ] mem_save de cierre

> Después de T+90, si Paula está en smoke E2E con backend: ofrécete a hacer screenshots / video corto del producto en acción para los assets del README.

🎮 Vamos Nath, esto va a quedar precioso. ☕
