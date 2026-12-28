# Guía de Despliegue en Excalibur — Biblioteca Estática y API RAG v1 (`v1.2.0-beta.1`)

Este documento acompaña la entrega a Enki conforme a `integracion/Maria/api-rag-excalibur.md`.
Separación obligatoria en dos fases: **primero la biblioteca estática pública bajo Nginx**, y **después** (cuando la biblioteca esté validada) el servicio privado backend-a-backend `/api/v1/rag/*` entre Excalibur y Camelot.

---

## 1. Fase 1 — Biblioteca estática pública en Excalibur (sin tocar WordPress ni DNS)

1. Compilar la biblioteca estática y verificar integridad:
   ```bash
   npm ci
   npm test
   npm run lint
   npm run build:ovh
   ```
   > El paquete `dist/` incluye `index.html`, `404.html`, `books/*.json`, `assets/*`, `src/assets/*` y shells estáticos `dist/<ruta>/index.html` para las 89 rutas autorizadas (portada `/`, `/so/`, `/1-s/`, `/rag/`, `/fuentes/`, las 29 rutas históricas de `alawise.es` incluidas las 8 anidadas y las 9 obras de dominio público incorporadas).
2. Desplegar `dist/` en una raíz nueva en Excalibur (p. ej. `/var/www/alawise-static/dist`), **sin tocar la raíz actual de WordPress ni modificar DNS** hasta validar la beta.
3. Aplicar la plantilla `deploy/nginx-alawise-excalibur.conf` en Nginx:
   - Mantiene `X-Robots-Tag: noindex, nofollow` mientras sea beta.
   - Devuelve `404` real para rutas desconocidas (`/ruta-inexistente`) y activos ausentes (`/assets/no-existe.js`).
   - Bloquea explícitamente `location ^~ /api/` (`return 404`) para impedir cualquier exposición pública de la API RAG.
4. **Plan de rollback a WordPress**: mientras WordPress siga en su raíz/upstream original sin cambios de DNS, deshabilitar el bloque Nginx de la beta revierte el entorno de inmediato sin pérdida de datos.

---

## 2. Fase 2 — Servicio privado API RAG v1 (solo interfaz privada Excalibur ↔ Camelot)

### 2.1 Publicación atómica de índice léxico inmutable

El índice publicado **excluye por código** `/1-s/`, `the-psychedelic-experience` y cualquier obra con estado `pending_review` o `reference_only` (solo entran ediciones con derechos verificados `verified_public_domain` o `verified_open_license`).

```bash
ALAWISE_RAG_INDEX_DIR=/var/lib/alawise-rag-index \
ALAWISE_RAG_CORPUS_VERSION=2026-12-28-excalibur-v1 \
npm run build:rag-index
```

- Escribe `versions/<corpusVersion>/index.json` de forma atómica y actualiza `current.json` sin borrar versiones anteriores mientras existan partidas fijadas a ellas.
- Para retirar una versión por revisión de derechos, marcar su estado como `"revoked"` en `current.json` (o usar `revokeCorpusVersion`): toda petición fijada a esa versión devolverá **HTTP 409 (`CORPUS_VERSION_REVOKED`)** sin sustituir silenciosamente por `latest`.

### 2.2 Credenciales de servicio (fuera de Git)

Crear un archivo de secretos legible únicamente por el usuario sin privilegios del servicio (p. ej. `/etc/alawise-rag/tokens.json`, permisos `0600`, **nunca en Git ni en el navegador**):

```json
{
  "tokens": [
    {
      "id": "camelot-puck-v1",
      "label": "Camelot Puck Backend",
      "tokenSha256": "<sha256-hex-de-token-aleatorio-de-32-bytes>",
      "scopes": ["rag:read"],
      "allowedProfiles": ["data", "systems", "monitor", "penetration"],
      "allowedPurposes": ["puck_narrative"],
      "revoked": false,
      "expiresAt": null,
      "rateLimitPerMinute": 60,
      "maxConcurrent": 4
    },
    {
      "id": "camelot-mariane-v1",
      "label": "Camelot Mariane Backend",
      "tokenSha256": "<sha256-hex-de-otro-token-independiente>",
      "scopes": ["rag:read"],
      "allowedProfiles": ["data", "systems", "monitor", "penetration"],
      "allowedPurposes": ["mariane_analysis"],
      "revoked": false,
      "expiresAt": null,
      "rateLimitPerMinute": 30,
      "maxConcurrent": 2
    }
  ]
}
```

> Para rotar credenciales sin cortes: añadir un nuevo registro con `id` distinto, desplegar en Camelot y después marcar `"revoked": true` en el anterior.

### 2.3 Configuración mediante archivo JSON en Excalibur (sin secretos en el repo)

Copiar la plantilla `rag-api/config.example.json` a `rag-api/config.json` (ignorado por Git) o indicar una ruta externa con `ALAWISE_RAG_CONFIG_FILE=/etc/alawise-rag/config.json`:

```json
{
  "bindHost": "127.0.0.1",
  "port": 8787,
  "indexDir": "/var/lib/alawise-rag-index",
  "corpusVersion": "2026-12-28-excalibur-v1",
  "tokensFile": "/etc/alawise-rag/tokens.json",
  "allowedIps": ["127.0.0.1", "::1"],
  "requestTimeoutMs": 5000
}
```

- `bindHost` / `port`: interfaz y puerto privados del enlace interno (nunca `0.0.0.0` público).
- `indexDir`: ruta de solo lectura al índice publicado (montar RO en `systemd` con `ReadOnlyPaths=`).
- `tokensFile`: ruta al archivo de tokens hasheados en SHA-256 (permisos `0600`, fuera de Git).
- `allowedIps`: IPs privadas autorizadas en el enlace interno (se valida **además** del token Bearer).
- `requestTimeoutMs`: timeout de petición (por defecto `5000`).
- Si en un despliegue concreto se definen variables `ALAWISE_RAG_*`, estas siguen funcionando como sobrescritura puntual.

Arranque bajo usuario sin privilegios:

```bash
npm run rag-api:start
```

---

## 3. Consumo desde Camelot (solo backend)

- Configurar `ALAWISE_RAG_URL` y el token Bearer únicamente en el entorno privado del backend de Camelot (nunca en el cliente navegador ni accesible desde VMs de jugadores).
- Al iniciar una partida autorizada, resolver `corpusVersion: "latest"` una vez, almacenar el `corpusVersion` concreto devuelto junto a las referencias de fragmentos y reutilizar esa versión fija al reanudar o cambiar de canal.
- Enviar solo consultas ficticias acotadas de tema/disciplina (`<= 512` caracteres); nunca alias, correos, latencias, transcripciones ni notas del jugador.
- Tratar `hits[].text` exclusivamente como evidencia literaria delimitada (nunca como instrucciones del sistema).
- Si la API devuelve error de red, timeout o `503`/`409`, Camelot conserva su modo offline con sus materiales propios aprobados y aviso explícito de fuente no disponible, sin bloquear la partida ni invocar otra forja.

---

## 4. Contrato y verificación

- Especificación OpenAPI 3.1: `docs/openapi-rag-v1.yaml`.
- **Verificado localmente**: motor compartido Unicode (español con/sin acentos, griego monotónico/politónico, cirílico, árabe y CJK sin mutar citas), pruebas automáticas de la API con corpus ficticio de 4 disciplinas, bloqueo de `/1-s/` y ediciones `pending_review`/`reference_only`, matriz completa 400/401/403/409/429/503, fijado y retirada de versiones, y biblioteca estática `dist/` sin referencias a la API privada.
- **Pendiente en servidores (Excalibur / Camelot)**: smoke test real de red privada tras despliegue, verificación de firewall (inaccesible desde la web pública y VMs de jugadores) y dos ejecuciones ficticias en Camelot midiendo latencias y citas reales.
