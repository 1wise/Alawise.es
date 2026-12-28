# Reporte de Entrega — AlaWise `v1.2.0-beta.2` (Asistentes Locales e Integridad del Índice)

- **Versión**: `1.2.0-beta.2`
- **Base de referencia**: `918f386b45ac1aaf241affc6333d65a28d0a7496` (`integracion/Maria/asistentes-locales-beta2.md`)
- **Fecha**: `2026-12-28`
- **Paquete estático compilado**: `release/alawise-static-ovh-v1.2.0-beta.2.zip` (`5,328,427` bytes)
- **SHA-256 del ZIP**: `940b5706a1a286cb19eba575bc7a9078f9c19cecbe47a87c601151d952592451`
- **Manifiesto de archivos compilados**: `release/dist-manifest-sha256.json` y `release/SHA256SUMS.txt` (`135` archivos, `89` rutas estáticas autorizadas)
- **Contratos OpenAPI**: `docs/openapi-rag-v1.yaml` y `docs/openapi-editor-v1.yaml`
- **Guía de despliegue actualizada**: `docs/excalibur-despliegue.md`
- **Lockfile sincronizado**: `package-lock.json` (`1.2.0-beta.2`, `npm audit --audit-level=high --omit=dev`: `0` vulnerabilidades)

---

## Matriz de Verificación (`PASS` / `FAIL` / `PENDING (Excalibur)`)

| # | Requisito / Prueba | Estado | Evidencia / Alcance |
| --- | --- | --- | --- |
| 1 | **Corrección A — Rangos exactos UTF-8 / UTF-16 sin recomposición** | **PASS** | `src/utils/ragCore.ts` segmenta rangos contiguos `[start, end)` directamente sobre el original; `ragCore.test.ts` verifica griego politónico NFD, dobles espacios, tabulaciones y saltos de línea significativos en `fixed`, `paragraphs`, `sections` y `overlap`. |
| 2 | **Corrección A — Cabecera de presentación separada e invarianza de `textSha256`** | **PASS** | Activar o desactivar `includeMetadataHeader` mantiene idénticos `chunk.text` y `chunk.textSha256`; `presentationHeader` viaja separado y nunca contamina la cita canónica. |
| 3 | **Corrección A — Presupuesto sin truncar citas a mitad** | **PASS** | `assemblePromptWithContext` en `src/utils/ragEngine.ts` omite fragmentos que exceden el presupuesto con aviso explícito en vez de recortar la cita. |
| 4 | **Corrección A — Exclusión de `/1-s/` y ediciones `pending_review` / `reference_only`** | **PASS** | Verificado en `ragEngine.test.ts` y `rag-api/api.test.ts`, incluso cuando una edición `pending_review` tiene mayor densidad léxica que las aprobadas. |
| 5 | **Corrección B — Publicación inmutable, lock exclusivo e idempotencia no-op** | **PASS** | `publishImmutableCorpusSnapshot` usa `.publish.lock` (`O_CREAT \| O_EXCL`); repetir versión A con el mismo hash devuelve `idempotent_noop` sin reescribir el snapshot. |
| 6 | **Corrección B — Rechazo de conflicto de hash y preservación de versiones fijadas** | **PASS** | Reintentar ID A con hash distinto lanza `CorpusVersionConflictError` sin modificar snapshot ni `current.json`; publicar B mantiene A disponible para partidas fijadas. |
| 7 | **Corrección B — Revocación irreversible y revalidación con caché caliente** | **PASS** | Tras `revokeCorpusVersion(A)`, `ReadOnlyCorpusIndexStore` devuelve `409 CORPUS_VERSION_REVOKED` al instante (incluso cacheado) y reintentar publicar A con el mismo hash lanza `CorpusVersionRevokedError`. |
| 8 | **Corrección B — Fallo simulado entre snapshot y puntero + reconciliación de huérfanos + concurrencia** | **PASS** | `simulateCrashBeforePointerUpdate` deja el índice activo B intacto; `reconcileOrphanSnapshots` detecta y limpia `ver-C-orphan`; carrera concurrente mantiene integridad del índice. |
| 9 | **Asistente editorial local — Enrutamiento 1-a-1 (servidores HTTP simulados)** | **PASS** | Probado en `rag-api/api.test.ts` contra 3 servidores HTTP OpenAI-compatibles simulados en loopback: `catalog` → solo Gemma, `contrast` → solo DeepSeek, `test_preset` → solo GPT-OSS. |
| 10 | **Asistente editorial local — Filtrado de `<think>` y rechazo de salidas inseguras** | **PASS** | DeepSeek elimina `<think>...</think>` y nunca expone razonamiento; rechaza salida solo-razonamiento (`502`), JSON inválido (`502`), `chunkId` alucinado (`422`), instrucciones incrustadas (`422`) y afirmaciones de derechos del modelo (`422`). |
| 11 | **Asistente editorial local — Separación `/editor/v1` vs `/api/v1/rag`, scopes y revisión editorial** | **PASS** | Token `rag:read` de Camelot recibe `403` en `/editor/v1/*`; `editor:assist` no puede decidir (`403`); `editor:write` registra revisión inmutable en `revisions.json` sin alterar originales; `GET /editor/v1/models` jamás expone URLs internas. |
| 12 | **Asistente editorial local — Límites de concurrencia, timeout, modelo caído y 0 inferencias en RAG** | **PASS** | Concurrencia > 1 por motor devuelve `429`, timeout cancelable devuelve `504` sin fallback oculto a otro modelo, motores caídos devuelven `503` y `/api/v1/rag/retrieve` sigue respondiendo `200 OK` con **0 llamadas de inferencia** verificadas por contador. |
| 13 | **UI «Asistencia editorial local» y aislamiento del bundle público estático** | **PASS** | Sección 4 integrada en `/rag/` (`src/components/LocalEditorialAssistantPanel.tsx`), token únicamente en memoria React (nunca en `localStorage`), sin `htpasswd`, sin dependencias de IA en `dist/assets/` (0 fugas de `rag-api/`, `ALAWISE_MODEL_*`, `llama-server` o `@google/genai`). |
| 14 | **Pruebas unitarias, tipado TypeScript y compilación estática (`29/29`)** | **PASS** | `npm test` (`29/29 PASS`, `0 FAIL`), `npm run lint` (`0` errores), `npm run build:ovh` (`135` archivos, `89` rutas históricas incluidas `/1-s/`, `/so/` y rutas anidadas). |
| 15 | **Modelos reales en Excalibur (`Gemma 3 12B`, `DeepSeek R1 Distill Qwen 7B`, `GPT-OSS 20B`)** | **PENDING (Excalibur)** | No ejecutado desde Studio (sin acceso a red privada de Excalibur). Requiere pruebas reales tras configurar `ALAWISE_MODEL_*` o `/etc/alawise-rag/config.json` en Excalibur. |
| 16 | **Aislamiento de red, firewall, latencia real y convivencia con Camelot en Excalibur** | **PENDING (Excalibur)** | Pendiente de validación por Enki en el entorno real de Excalibur/Camelot conforme a `docs/excalibur-despliegue.md`. No se ha realizado despliegue ni cambio de DNS/firewall desde Studio. |

---

## Comandos verificados en Studio

- `npm test` → **29 passed, 0 failed**
- `npm run lint` (`tsc --noEmit`) → **0 errors**
- `npm run build:ovh` → **ZIP + SHA-256 generados en `release/alawise-static-ovh-v1.2.0-beta.2.zip`**
- `npm audit --audit-level=high --omit=dev` → **0 vulnerabilities**
