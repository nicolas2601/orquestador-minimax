# Prompt para Claude en el server tikno — Fix API SECOP

Copy-paste este bloque entero en Claude Code corriendo en el server tikno.

---

## CONTEXTO

Sos Claude trabajando en el server tikno (Linux, ssh: `tikno@ssh.tikno.pro`, container Coolify). Estoy en hackathon Colombia 5.0 Day 2 y la API SECOP del Day 1 está caída. Hay un container FastAPI con bug de columnas hardcoded en formato CSV cuando la BD tiene snake_case. Necesito arreglarlo en menos de 10 minutos.

## ESTADO ACTUAL

- **Container**: `sswcs04oss8sg88g0w8c0ckc-041356207572` (image `sswcs04oss8sg88g0w8c0ckc:6bb06ac3dbb3015901e01a0908905a22de0e55b0`, FastAPI Python 3.12, status: `restarting` o `health: starting`)
- **Postgres container**: `roook084kg4owsgkcc8k08s8` (postgres:16-alpine)
- **DB**: `secop` con tablas `contratos` (5.6M filas), `contratos_2025` (1M filas snapshot 2026-05-06)
- **API URL público**: https://api-ronda2.tikno.pro
- **Workdir del container**: `/app/`
- **Servicios afectados**: `/app/app/services/*.py` (10 archivos)

## ÚLTIMO ERROR EN LOGS

```
File "/app/app/services/stats_service.py", line 11, in <module>
    nombre_entidad, nit_entidad, "Departamento", "Ciudad", "Localización",
    ^^^^^^^^^^^^^^
NameError: name 'nombre_entidad' is not defined
```

Causa raíz: un fix automático anterior reemplazó `"Nombre Entidad"` → `nombre_entidad` (eliminando las comillas) en TODOS los archivos. En el array `COLUMNAS_SECOP_II` de `stats_service.py`, eso convirtió strings literales en identificadores Python que no existen.

Antes de ESE fix, otro bug existía: queries SQL referenciaban `"Tipo de Contrato"`, `"Nombre Entidad"`, etc. (formato CSV original) cuando la BD tiene `tipo_de_contrato`, `nombre_entidad` (snake_case lowercase sin tildes — el ETL del Day 1 normalizó así).

## OBJETIVO

Hacer que estos 3 endpoints respondan 200 con datos reales:
- `https://api-ronda2.tikno.pro/api/v1/entidades/890201213` (Alcaldía Bucaramanga)
- `https://api-ronda2.tikno.pro/api/v1/entidades/890501434` (Floridablanca)
- `https://api-ronda2.tikno.pro/api/v1/entidades/890205565` (Gobernación Santander)

Y que `https://api-ronda2.tikno.pro/api/v1/entidades/top` devuelva top entidades reales.

## PASOS A EJECUTAR

### 1. Verificar schema real de la BD (1 min)

```bash
docker exec roook084kg4owsgkcc8k08s8 psql -U postgres -d secop -c "\d contratos_2025" 2>&1 | head -90
```

Anotar los nombres EXACTOS de columnas (snake_case lowercase, sin tildes, con o sin underscore).

### 2. Inspeccionar archivos rotos del container (2 min)

```bash
# Listar todos los services
docker exec sswcs04oss8sg88g0w8c0ckc-041356207572 ls /app/app/services/

# Ver el bug en stats_service.py
docker exec sswcs04oss8sg88g0w8c0ckc-041356207572 cat /app/app/services/stats_service.py | head -60

# Ver entidades_service.py
docker exec sswcs04oss8sg88g0w8c0ckc-041356207572 cat /app/app/services/entidades_service.py | head -90
```

Identificar cuáles tienen identificadores bare (sin comillas) en arrays/strings, y cuáles tienen formato CSV restante.

### 3. Hacer fix en disco DEL CONTAINER (4 min)

Para cada archivo en `/app/app/services/*.py`:
- Si dentro de un `list[str]` o tupla hay identificadores bare snake_case → rodearlos con comillas (`nombre_entidad` → `"nombre_entidad"`).
- Si en SQL queries hay `"Nombre Entidad"`, `"Nit Entidad"`, etc. (formato CSV con espacios y mayúsculas) → reemplazar por la col snake_case real (`nombre_entidad`, `nit_entidad`).
- Mapping manual conocido para cols difíciles:
  - `"Justificacion Modalidad de Contratacion"` → `justificacion_modalidad`
  - `"Tipo de documento Ordenador de Pago"` → `tipo_doc_ordenador_pago`
  - `"El contrato puede ser prorrogado"` → `puede_ser_prorrogado`

Approach recomendado: escribir un script Python que copie cada archivo desde el container a `/tmp`, parsea con AST/regex, repara, y copia de vuelta con `docker cp`. NO uses `sed` directo porque rompió la última vez.

### 4. Restart del container (30s)

```bash
docker restart sswcs04oss8sg88g0w8c0ckc-041356207572
sleep 8
docker ps --filter name=sswcs04 --format "{{.Names}} {{.Status}}"
```

Esperar `Up X minutes (healthy)`. Si sigue `(health: starting)` después de 30s, ver `docker logs sswcs04oss8sg88g0w8c0ckc-041356207572 --tail 50` para próximo error.

### 5. Verificar (1 min)

```bash
for nit in 890201213 890501434 890205565; do
  echo "=== /entidades/$nit ==="
  curl -s -m 8 "https://api-ronda2.tikno.pro/api/v1/entidades/$nit" | head -c 300
  echo ""
done
echo "=== /entidades/top ==="
curl -s -m 8 "https://api-ronda2.tikno.pro/api/v1/entidades/top?limit=3" | head -c 400
```

Esperado: cada NIT devuelve JSON con `{nombre, nit, departamento, sector, total_contratos, valor_total, ...}`. NO `Internal Server Error`.

### 6. Persistir el fix en el repo Day 1 (opcional, 2 min)

Si el container se redeploya por Coolify webhook, el fix in-container se pierde. Para persistir:

```bash
git clone https://github.com/nicolas2601/hackaton-col5-syntax-error.git /tmp/repo-day1
cd /tmp/repo-day1/api
docker cp sswcs04oss8sg88g0w8c0ckc-041356207572:/app/app/services/. ./app/services/
git config user.email "148390091+nicolas2601@users.noreply.github.com"
git config user.name "Nicolas Moreno"
git add app/services/
git commit -m "fix(services): restore string quotes in COLUMNAS_SECOP_II + snake_case cols Day 2"
git push origin main
```

(Este push NO es estrictamente necesario para hoy — el container ya tiene el fix in-memory.)

## RESTRICCIONES

- **NO uses la cuenta `agenciacreativalab@gmail.com`** en commits ni configs git. SIEMPRE `148390091+nicolas2601@users.noreply.github.com` con name `Nicolas Moreno`.
- **NO desactives el container**. Solo restart.
- **NO toques `/app/app/database.py` ni `/app/app/main.py`** salvo si es indispensable.
- **NO modifiques el snapshot de la BD** (las tablas `contratos` y `contratos_2025` son sagradas).

## REPORTE FINAL

Cuando termines, reporta:
1. ✅ / ❌ por cada uno de los 3 NITs verificados con curl
2. Archivos modificados (paths dentro del container)
3. Si hubo bugs adicionales no anticipados, descripción + fix
4. Tiempo total

Si después de 10 minutos no logras que respondan los 3 NITs, **detenete y reportá el bloqueo** con logs completos. Mejor pedir ayuda que romper más.

---

GO. Tiempo objetivo: 10 minutos.
