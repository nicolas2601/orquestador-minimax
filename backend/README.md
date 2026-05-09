# CLARA Backend

> Orquestador MiniMax M2.7 + swarm de sub-agentes para CLARA — *Contratos en Lenguaje Real y Abierto*. Hackathon Nacional Colombia 5.0 — Equipo Syntax Error.

Endpoint `POST /audit`: recibe un NIT de entidad pública del SECOP II y devuelve, en lenguaje plano para cualquier ciudadano, qué pasa con la plata pública, qué significa, y qué puede hacer al respecto (incluido un derecho de petición listo para descargar).

## Stack

- Node.js >= 20
- TypeScript 5.7 strict (`noUncheckedIndexedAccess`, `noImplicitOverride`, sin `any`)
- Hono 4.6 + `@hono/node-server` + `@hono/zod-validator`
- `@anthropic-ai/claude-agent-sdk` 0.1.10 apuntado a MiniMax-M2.7
- Zod 3.24 para validación end-to-end

## Setup

```bash
cd backend
cp .env.example .env   # editar con la API key real de MiniMax
pnpm install
```

## Variables de entorno

| Variable | Valor | Notas |
|---|---|---|
| `ANTHROPIC_BASE_URL` | `https://api.minimax.io/anthropic` | Endpoint MiniMax compat Anthropic |
| `ANTHROPIC_AUTH_TOKEN` | `<MINIMAX_API_KEY>` | NUNCA commitear |
| `ANTHROPIC_MODEL` | `MiniMax-M2.7` | Único modelo permitido |
| `PORT` | `8787` | Puerto de Hono (default) |
| `SECOP_API_BASE` | `https://api-ronda2.tikno.pro` | API REST con 18 endpoints SECOP |

## Scripts

```bash
pnpm dev         # tsx watch src/server.ts (hot-reload en :8787)
pnpm start       # tsx src/server.ts (sin watch)
pnpm typecheck   # tsc --noEmit (TS strict)
pnpm test        # node --test --import tsx tests/**/*.test.ts
```

## Endpoints

### `GET /health`

Liveness check. Responde `{ status, service, version, minimax_configured }`.

```bash
curl -s http://localhost:8787/health | jq
```

### `POST /audit`

Body validado por `AuditRequestSchema`:

```json
{ "nit_entidad": "890201213" }
```

Responde `AuditResponseSchema` con bloques `que_pasa / que_significa / que_podes_hacer / evidencia / derecho_peticion_md`.

### Curl smoke con 3 NITs reales de Santander

```bash
# Alcaldía de Bucaramanga
curl -X POST http://localhost:8787/audit \
  -H "Content-Type: application/json" \
  -d '{"nit_entidad":"890201213"}' | jq

# Alcaldía de Floridablanca
curl -X POST http://localhost:8787/audit \
  -H "Content-Type: application/json" \
  -d '{"nit_entidad":"890501434"}' | jq

# Gobernación de Santander
curl -X POST http://localhost:8787/audit \
  -H "Content-Type: application/json" \
  -d '{"nit_entidad":"890205565"}' | jq
```

## Códigos de error

| Status | `error` | Causa |
|---|---|---|
| 400 | `Bad Request` (zod issues) | Body inválido, lo emite `@hono/zod-validator` automático |
| 404 | `entidad_not_found` | NIT no existe en SECOP |
| 502 | `tools_failed` | API SECOP o sub-agente cayó |
| 503 | `llm_rate_limit` | MiniMax devolvió 429 tras 3 retries con backoff exponencial (500ms / 1000ms / 2000ms) |
| 500 | `invalid_response` | Output del orquestador no pasó `AuditResponseSchema.parse()` |
| 500 | `internal` | Error desconocido |

## Arquitectura del request

```
POST /audit
  └─ zValidator(AuditRequestSchema)
      └─ orchestrate(req)
          ├─ getEntidad(nit)                          [tool SECOP]
          ├─ Promise.all
          │     ├─ getContratosEntidad(nit, 50)       [tool SECOP]
          │     └─ analizar(nit)                       [sub-agente — Signal[]]
          ├─ aggregate(signals, entidad, contratos.length)
          ├─ if signals.length === 0 → narrativa empty (sin LLM)
          │  else
          │     ├─ traducir({ entidad, signals })      [sub-agente LLM]
          │     └─ recomendar({ entidad, signals, contratos_evidencia })  [sub-agente LLM]
          └─ AuditResponseSchema.parse(draft)
```

Sampling MiniMax obligatorio (lo aplican los sub-agentes): `temperature: 1.0`, `top_p: 0.95`. NO bajar.

## Reglas de código

- Sin `any`, sin `as` (salvo justificado en comentario).
- ESM imports con extensión `.js` (Node ESM resolución `bundler`).
- Errores tipados (`OrchestrateException` con discriminated union).
- Datos cuantitativos NUNCA salen del LLM — vienen siempre de tools.
- Validación Zod en input/output del endpoint y del orquestador.

## Owners

- Nicolás (`@nicolas2601`) — schemas Zod, aggregator, orquestador, endpoint
- Julián (`@Andrejulian21`) — tools SECOP, 3 sub-agentes (analizador, traductor, recomendador)
