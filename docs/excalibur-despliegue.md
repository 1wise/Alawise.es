# Guía de Despliegue en Excalibur — Biblioteca Estática, API RAG v1 y Asistente Editorial Local (`v1.2.0-beta.3`)

Este documento acompaña la entrega a Enki conforme a `integracion/Maria/api-rag-excalibur.md` y `integracion/Maria/asistentes-locales-beta2.md`.
Mantiene separación estricta en tres planos independientes:
1. **Biblioteca estática pública** (`dist/`) bajo Nginx — sin dependencias de IA, sin rutas de inferencia, sin tocar WordPress ni DNS.
2. **API RAG privada de solo lectura** (`/api/v1/rag/*`, puerto `8787`) — enlace interno Excalibur ↔ Camelot, 100 % léxica (cero llamadas a modelos locales incluso si todos los motores están caídos).
3. **Asistente editorial privado del titular** (`/editor/v1/*`, puerto `8788`) — proceso y router separados que invocan únicamente los `llama-server` locales de Excalibur bajo autenticación de aplicación (`editor:assist` / `editor:write`). **No introducir `htpasswd` de Nginx.**

---

## 1. Fase 1 — Biblioteca estática pública en Excalibur (sin tocar WordPress ni DNS)

1. Compilar y verificar la entrega en frío:
   ```bash
   npm ci
   npm test
   npm run lint
   npm run build:ovh
   ```
   > El paquete `dist/` incluye `index.html`, `404.html`, `books/*.json`, `assets/*`, `src/assets/*` y shells estáticos `dist/<ruta>/index.html` para las rutas autorizadas (incluidas `/`, `/so/`, `/1-s/`, `/rag/`, `/fuentes/`, las 29 rutas históricas de `alawise.es` con sus 8 anidadas y las obras de dominio público incorporadas).
2. Desplegar `dist/` en una raíz nueva en Excalibur (p. ej. `/var/www/alawise-static/dist`), **sin tocar la raíz actual de WordPress ni modificar DNS**.
3. Aplicar `deploy/nginx-alawise-excalibur.conf` en Nginx:
   - Mantiene `X-Robots-Tag: noindex, nofollow` mientras sea beta.
   - Devuelve `404` real para rutas desconocidas (`/ruta-inexistente`) y activos ausentes (`/assets/no-existe.js`).
   - Bloquea `location ^~ /api/` y `location ^~ /editor/` con `return 404` en la fachada pública.
4. **Plan de rollback a WordPress**: deshabilitar el bloque Nginx de la beta revierte al WordPress original al instante sin pérdida de datos.

---

## 2. Fase 2 — Servicio privado API RAG v1 (`/api/v1/rag/*`)

### 2.1 Publicación inmutable, exclusión mutua y retirada irreversible (Correcciones A y B)

- **Corrección A (fidelidad UTF-8)**: el constructor de índice segmenta por rangos contiguos exactos sobre el texto original (`start/end` en unidades UTF-16 y `byteStart/byteEnd` en bytes UTF-8), preservando dobles espacios, tabulaciones, saltos de línea y secuencias Unicode descompuestas (NFD). `textSha256` certifica el fragmento original exacto y es independiente de cabeceras de presentación.
- **Corrección B (inmutabilidad estricta)**:
  - Usa lock exclusivo (`.publish.lock`) para impedir carreras concurrentes.
  - Publicar un ID ya activo con el mismo hash es **no-op idempotente** sin reescritura.
  - Publicar un ID ya existente con hash distinto lanza `CORPUS_VERSION_CONFLICT` y exige un ID nuevo sin alterar el snapshot ni `current.json`.
  - Una versión revocada (`revokeCorpusVersion`) **no se reactiva jamás**, ni siquiera repitiendo el mismo hash (`CORPUS_VERSION_REVOKED`).
  - `ReadOnlyCorpusIndexStore` revalida el estado de revocación y `manifestSha256` en cada consulta incluso con caché caliente.
  - Si un fallo deja un snapshot huérfano antes de actualizar `current.json`, el índice activo sigue válido y `reconcileOrphanSnapshots(indexDir)` limpia artefactos no referenciados.

```bash
ALAWISE_RAG_INDEX_DIR=/var/lib/alawise-rag-index \
ALAWISE_RAG_CORPUS_VERSION=2026-12-28-excalibur-v2 \
npm run build:rag-index
```

### 2.2 Credenciales de servicio y separación de ámbitos (fuera de Git)

Crear `/etc/alawise-rag/tokens.json` (permisos `0600`, usuario sin privilegios, **nunca en Git ni en el navegador**):

```json
{
  "tokens": [
    {
      "id": "camelot-puck-v1",
      "label": "Camelot Puck Backend",
      "tokenSha256": "<sha256-hex-token-camelot-puck>",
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
      "tokenSha256": "<sha256-hex-token-camelot-mariane>",
      "scopes": ["rag:read"],
      "allowedProfiles": ["data", "systems", "monitor", "penetration"],
      "allowedPurposes": ["mariane_analysis"],
      "revoked": false,
      "expiresAt": null,
      "rateLimitPerMinute": 30,
      "maxConcurrent": 2
    },
    {
      "id": "alawise-owner-editor-v1",
      "label": "Titular AlaWise — Taller editorial privado",
      "tokenSha256": "<sha256-hex-token-editorial-independiente>",
      "scopes": ["rag:read", "editor:assist", "editor:write"],
      "allowedProfiles": ["data", "systems", "monitor", "penetration"],
      "allowedPurposes": ["puck_narrative", "mariane_analysis", "editorial_preview"],
      "revoked": false,
      "expiresAt": null,
      "rateLimitPerMinute": 30,
      "maxConcurrent": 2
    }
  ]
}
```

> **Regla de aislamiento**: los tokens de Camelot tienen únicamente `scopes: ["rag:read"]`. Cualquier llamada con un token `rag:read` a `/editor/v1/*` devuelve **HTTP 403 (`INSUFFICIENT_SCOPE`)**.

---

## 3. Fase 3 — Asistente editorial local privado (`/editor/v1/*`)

### 3.1 Configuración mediante JSON o variables de entorno (sin valores privados en Git)

Copiar `rag-api/config.example.json` a `/etc/alawise-rag/config.json` (o `rag-api/config.json`, ignorado por Git).
Todas las URLs base de los modelos locales **deben incluir `/v1`**.

```json
{
  "bindHost": "127.0.0.1",
  "port": 8787,
  "editorBindHost": "127.0.0.1",
  "editorPort": 8788,
  "indexDir": "/var/lib/alawise-rag-index",
  "corpusVersion": "2026-12-28-excalibur-v2",
  "tokensFile": "/etc/alawise-rag/tokens.json",
  "revisionsFile": "/var/lib/alawise-rag-editor/revisions.json",
  "allowedIps": ["127.0.0.1", "::1"],
  "requestTimeoutMs": 5000,
  "editorTimeoutMs": 30000,
  "editorMaxConcurrencyPerEngine": 1,
  "localModels": {
    "gemma": { "baseUrl": "", "modelId": "" },
    "deepseek": { "baseUrl": "", "modelId": "" },
    "gptOss": { "baseUrl": "", "modelId": "" }
  }
}
```

El operador también puede definir o sobrescribir cada motor por variables de entorno (vacias en la plantilla de despliegue; **nunca escribir IPs privadas reales ni secretos en Git**):

| Variable de entorno | Motor y acción exclusiva | Notas |
| --- | --- | --- |
| `ALAWISE_MODEL_GEMMA_URL` | Gemma 3 12B — `catalog` (Catalogar) | URL base OpenAI-compatible terminada en `/v1` |
| `ALAWISE_MODEL_GEMMA_ID` | ID explícito de Gemma 3 12B | Opcional: si se omite, se descubre vía `GET /v1/models` |
| `ALAWISE_MODEL_DEEPSEEK_URL` | DeepSeek R1 Distill Qwen 7B — `contrast` (Contrastar) | URL base terminada en `/v1`; se eliminan bloques `<think>` |
| `ALAWISE_MODEL_DEEPSEEK_ID` | ID explícito de DeepSeek R1 Distill Qwen 7B | Opcional: descubrimiento vía `GET /v1/models` |
| `ALAWISE_MODEL_GPT_OSS_URL` | GPT-OSS 20B — `test_preset` (Probar formación) | URL base terminada en `/v1` |
| `ALAWISE_MODEL_GPT_OSS_ID` | ID explícito de GPT-OSS 20B | Opcional: descubrimiento vía `GET /v1/models` |

### 3.2 Procedimiento de arranque en frío en Excalibur

1. Confirmar que los `llama-server` locales deseados escuchan únicamente en loopback o red privada de Excalibur (p. ej. `curl http://127.0.0.1:<puerto>/v1/models`).
2. Publicar el índice inmutable desde el repositorio compilado (`npm run build:rag-index`) y verificar que `current.json` apunta a la nueva versión.
3. Arrancar el servicio RAG privado de solo lectura (con `ReadOnlyPaths=/var/lib/alawise-rag-index` en `systemd`):
   ```bash
   ALAWISE_RAG_CONFIG_FILE=/etc/alawise-rag/config.json npm run rag-api:start
   ```
4. Arrancar el servicio editorial privado en un proceso separado (con escritura acotada solo al archivo de revisiones editoriales):
   ```bash
   ALAWISE_RAG_CONFIG_FILE=/etc/alawise-rag/config.json npm run editor-api:start
   ```
5. Verificar en frío sin exponer nada a Internet:
   - `GET /api/v1/rag/health` con token de Camelot → `200 OK` (`retrievalMode: "lexical"`).
   - `GET /editor/v1/models` con token de Camelot → `403 FORBIDDEN`.
   - `GET /editor/v1/models` con token editorial del titular → `200 OK` con `modelId` reales y sin URLs internas.
   - Parar temporalmente los `llama-server` y repetir `POST /api/v1/rag/retrieve` → sigue respondiendo `200 OK` con cero llamadas de inferencia.
6. Acceso desde el taller del titular: acceder por un túnel SSH hacia el servicio editorial loopback, abrir `http://127.0.0.1:8788/rag/` en la estación de trabajo e introducir el token editorial en la sección **4 · Asistencia editorial local** (el token permanece únicamente en memoria de la pestaña y se borra al recargar o desconectar; jamás se usa `localStorage` ni `htpasswd` de Nginx).

---

## 4. Contratos OpenAPI y estado honesto de pruebas

- Contratos OpenAPI 3.1:
  - `docs/openapi-rag-v1.yaml` (`/api/v1/rag/*`, actualizado con `range` UTF-16/UTF-8 en `hits`).
  - `docs/openapi-editor-v1.yaml` (`/editor/v1/*`).
- **Verificado en Studio (PASS)**:
  - Corrección A (rangos exactos UTF-8/UTF-16, griego politónico NFD, dobles espacios, tabs, saltos de línea, invarianza de cita/hash con cabecera de metadatos, omisión por presupuesto).
  - Corrección B (lock exclusivo, idempotencia no-op, rechazo de conflicto de hash, revocación irreversible incluso con mismo hash, crash simulado + reconciliación de huérfanos, concurrencia).
  - Asistente editorial `/editor/v1/*` probado contra **tres servidores HTTP OpenAI-compatibles simulados en loopback** (enrutamiento 1-a-1 Gemma/DeepSeek/GPT-OSS, filtrado de `<think>`, rechazo de solo-razonamiento/JSON inválido/referencias alucinadas/instrucciones incrustadas/afirmaciones de derechos, 403 a token de Camelot, 429 concurrencia > 1, 504 timeout, 503 modelo caído sin fallback, y recuperación léxica con **0 llamadas de inferencia**).
  - Biblioteca estática pública `dist/` compilada sin referencias a `rag-api/`, `ALAWISE_MODEL_*` ni tokens.
- **Pendiente en Excalibur (PENDING)**:
  - Conexión contra los tres `llama-server` reales de Excalibur (`Gemma 3 12B`, `DeepSeek R1 Distill Qwen 7B`, `GPT-OSS 20B`), medición real de latencia/memoria en convivencia con el juego, verificación de firewall/red privada y smoke test end-to-end desde Camelot.


## Beta.3 — configuración JSON y acceso del titular
- El proceso editorial sirve `dist/` y `/editor/v1/*` desde el mismo origen loopback. Se bloquea su arranque en interfaces no loopback. No hace falta CORS, dominio público, contraseña Nginx ni URL arbitraria en el navegador. Ejemplo: `ssh -N -L 8788:127.0.0.1:8788 usuario@servidor`; usar el puerto SSH y host autorizados del operador. Abrir `http://127.0.0.1:8788/rag/`. La fachada pública no muestra el panel local y [/editor/] sigue bloqueada.
- Configurar `editorStaticDir` como ruta absoluta de la compilación aprobada, `editorBindHost` como `127.0.0.1` y `editorTimeoutMs` (300000 ms por defecto, ajustable hasta 480000). Los tres objetos `localModels.gemma/deepseek/gptOss` usan `url` con /v1 y `modelId` opcional (descubrimiento por /v1/models). Guardar valores reales en /etc/alawise-rag/config.json, no copiar .env a dist. Las variables de entorno siguen siendo sobrescrituras opcionales, no deben duplicarse. El token se genera y almacena aparte en tokens.json (digest SHA-256), nunca en config ni Git.
- `GET /editor/v1/chunks` (token editorial) obtiene las referencias de la versión publicada, por perfil, fuente y página. El panel usa esos IDs exactos en /assist, no los generados localmente en el navegador.
- Los cuatro perfiles usan cuatro ediciones iniciales marcadas como verificadas en catálogo; quedan los candidatos antiguos pendientes, sin publicar sus textos. La versión de perfil pasa a v2. Generar un nuevo ID de corpus, no reutilizar uno previo. No declarar derechos verificados de nuevo únicamente por esta selección.
- Para validar desde fuente: `npm ci`, `npm run lint`, `npm test`, `npm run build:ovh`, luego `ALAWISE_RAG_CONFIG_FILE=/etc/alawise-rag/config.json npm run build:rag-index -- <nueva-version>`. El ZIP se genera localmente con manifiesto y checksum; los ZIP históricos del repositorio son versiones anteriores. Comprobar la ruta estática y los tres motores simulados antes de activar los reales.


### Decisión editorial del titular (28 de diciembre): edición AlaWise completa
La compilación del índice de trabajo utiliza exclusivamente el texto de la edición AlaWise: en cada libro toma un `editedText` consolidado si existe en el documento; si no, aplica las reglas editoriales AlaWise reproducibles a la copia del archivo. No confundir esta generación con ediciones manuales guardadas sólo en el localStorage del navegador, que necesitan incorporarse expresamente al servidor. El original no se modifica, se conserva como procedencia y hash separado; rangos y citas del RAG corresponden a la versión editada, no al original histórico.
Las cuatro categorías (Datos, Sistemas, Monitorización, Riesgos) cubren el archivo elegible, no sólo las nueve ediciones cotejadas. Se excluyen la página personal, las cuatro entradas de Destiny por derechos y The Psychedelic Experience del corpus formativo T42 según la política previa. Las obras sin cotejo quedan etiquetadas `contextOnly: true` para contexto privado; ni el modelo ni una revisión editorial otorgan derechos.
- Titular: el editor privado puede consultar el índice completo.
- Camelot: `rag:read` conserva la devolución de materiales con derechos verificados en el catálogo. Para consultas internas que utilicen todos los textos editados otorgar de forma explícita `rag:context` junto a `rag:read` al backend autorizado **sólo cuando el consumidor respete contextOnly**: no citar textualmente ni sacar estos fragmentos a páginas, cuadernos ni exportaciones públicas. No conceder estos tokens a jugadores u otros actores.
- El campo `source.editionKind` indica AlaWise; `source.sourceContentSha256` identifica la base, `textSha256` el fragmento editado. No presentar una frase editada como cita original.
