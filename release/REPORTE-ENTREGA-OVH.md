# Entrega Estática Beta para OVH Compartido — Alawise.es (`v1.1.0-beta.1`)

Este paquete implementa íntegramente el informe técnico `integracion/Maria/entrega-ovh-estatica.md` (sobre el commit de referencia `de0c60530d9b58c7a63acdec9b1e8a333259513e`) para publicar una **beta estática autónoma** en un subdominio o carpeta independiente de OVH compartido, **sin tocar WordPress ni el DNS de `alawise.es`**.

---

## 1. Artefactos de entrega y verificación SHA-256

| Artefacto | Ruta | Detalle |
| --- | --- | --- |
| Paquete estático listo para subir a OVH | `release/alawise-static-ovh-v1.1.0-beta.1.zip` | `5.308.549` bytes · `134` archivos (incluye `.htaccess`, `404.html`, `index.html`, `books/*.json`, `assets/*`, `src/assets/*` y shells estáticos por ruta) |
| Suma SHA-256 del ZIP | `release/alawise-static-ovh-v1.1.0-beta.1.zip.sha256` | `455d54555aeb4a9998207f38dbfff4ada010465d091f7527e81925886e58475a` |
| Manifiesto JSON completo de `dist/` | `release/dist-manifest-sha256.json` | Inventario ordenado con ruta, tamaño en bytes y SHA-256 de los `134` archivos |
| Listado verificable `sha256sum` | `release/SHA256SUMS.txt` | Verificable dentro de `dist/` con `sha256sum -c ../release/SHA256SUMS.txt` |

### Verificación de integridad y reproducibilidad

- **Reproducibilidad bit a bit del ZIP**: comprobada ejecutando `npm run build:ovh` dos veces consecutivas con resultado idéntico (`455d54555aeb4a9998207f38dbfff4ada010465d091f7527e81925886e58475a`).
- **Auditoría de seguridad del paquete**: `0` archivos de `node_modules/`, `.git/`, `.env*`, `integracion/`, `release/` o secretos incluidos en `dist/` ni en el ZIP.
- **Entorno de compilación documentado**: Node `v22.24.0`, npm `10.9.9`, Vite `8.4.6`, con `package-lock.json` generado sin conflictos (`0` vulnerabilidades).

---

## 2. Cambios editoriales y técnicos aplicados

1. **Correcciones editoriales**:
   - `fables-de-la-fontaine`: actualizado en manifiesto, JSON de obra, catálogo T42 y UI a **Fables de La Fontaine — Livre I**, dejando explícito el alcance (*Livre I íntegro, Fables I–XXII hasta Le Chêne et le Roseau*, conservando *Le Loup et l'Agneau* como pieza central).
   - `edipo-rey-oedipus-the-king`: precisada la procedencia como primera tragedia extraída del volumen de la trilogía de F. Storr (1912) y añadidas las traducciones históricas españolas de **Pedro Estala (1793)** y **Teodoro Llorente (1885)** como referencias bibliográficas (`reference_only`) pendientes de cotejo.
   - `/1-s/`: preservada la presentación restaurada con sus enlaces activos y marcada expresamente la invitación del logotipo de Wise como *pendiente de comprobación de URL vigente por el titular* (sin inventar ninguna URL). Los datos personales y bancarios de `/1-s/` permanecen estrictamente aislados de cualquier exportación RAG y de esta documentación.
2. **Enrutado estricto y compatibilidad legacy WordPress**:
   - Mapa explícito de rutas legacy generado únicamente desde los `sourceUrl` del dominio `alawise.es` (nunca se mapean rutas de dominios externos como `gutenberg.org` o `de.wikisource.org`).
   - Compatibilidad directa (con y sin `/` final) para `/`, `/so/` (alias histórico de portada), `/1-s/`, `/rag`, `/fuentes`, las **29 rutas históricas de `alawise.es`** —incluidas las **8 rutas anidadas** (`/divina-comedia/divina-commedia/`, `/kempis/de-imitatione-christi/`, `/on-the-art-of-war/dellarte-della-guerra/`, `/how-to-win-games-and-influence-destiny/how-to-win-games-and-influence-destiny-book-ii/`, `/how-to-win-games-and-influence-destiny/the-book-of-changes/`, `/how-to-win-games-and-influence-destiny/the-masters-of-destiny/`, `/el-camino-del-wise/the-tao-of-programming/`, `/el-camino-del-wise/the-way-of-the-wise/`)— y las rutas `/libro/<slug>` y `/<slug>` de las 9 obras clásicas incorporadas.
   - Respuesta **HTTP 404 real** y vista editorial `404` (`dist/404.html` + `NotFoundView`) para rutas inventadas y recursos estáticos inexistentes (sin caer silenciosamente a la portada).
3. **Resiliencia Apache / OVH (`dist/.htaccess` + shells estáticos)**:
   - `dist/.htaccess` con `Options -Indexes`, `DirectoryIndex index.html`, `ErrorDocument 404 /404.html`, lista blanca estricta de `RewriteRule` para las 89 rutas autorizadas, `R=404` explícito para activos ausentes (`.js`, `.css`, `.json`, imágenes) y cabecera `X-Robots-Tag: noindex, nofollow` mientras sea beta privada.
   - Además, cada ruta autorizada dispone de su propio archivo físico `dist/<ruta>/index.html`, de modo que las rutas directas funcionan incluso si `mod_rewrite` no interviene.

---

## 3. Resultados de pruebas verificadas localmente

| Comprobación | Comando / Entorno | Resultado |
| --- | --- | --- |
| Pruebas unitarias (`alawiseEngine`, `ragEngine`, `routing`) | `npm test` | **21/21 PASS** (`0` fallos) |
| Comprobación de tipos TypeScript | `npm run lint` (`tsc --noEmit`) | **0 errores** |
| Compilación de producción y empaquetado OVH | `npm run build:ovh` (doble ejecución) | **OK** · SHA-256 idéntico |
| Integridad SHA-256 del ZIP y `dist/` | `sha256sum -c` en `release/` y `dist/` | **100 % OK** (`134/134` archivos + ZIP) |
| Matriz HTTP sobre servidor estático sirviendo `dist/` (sin Vite dev) | HTTP local sobre `dist/` en puerto `4173` | **29/29 HTTP 200** en rutas válidas y activos · **6/6 HTTP 404** en rutas/activos inexistentes |
| Navegador real (Chromium headless) sobre `dist/` estático | `playwright-cli` en `1440×900` y `390×844` | `/1-s/` directo OK; `/divina-comedia/divina-commedia/` directo + recarga OK; `/el-camino-del-wise/the-tao-of-programming/` OK; `/fables-de-la-fontaine/` muestra *Livre I*; `/so/` OK; `/ruta-inexistente` muestra 404 real; scroll completo hasta el final en *Don Quijote* (`diff: 0 px`); `/rag/` sin desbordamiento horizontal en móvil (`overflowX: false`); **0 errores JS en consola** |

---

## 4. Instrucciones de despliegue en OVH compartido (subdominio beta independiente)

1. Crear o seleccionar un directorio independiente en el alojamiento OVH (por ejemplo `/beta-estatica/`) asociado a un subdominio de pruebas (ej. `beta.alawise.es`), **sin modificar la carpeta ni el `.htaccess` de WordPress**.
2. Verificar la suma SHA-256 del archivo descargado:
   ```bash
   sha256sum -c alawise-static-ovh-v1.1.0-beta.1.zip.sha256
   ```
3. Descomprimir el contenido de `alawise-static-ovh-v1.1.0-beta.1.zip` directamente en la raíz de esa carpeta independiente, comprobando que el archivo oculto `.htaccess` quede copiado en la raíz del subdominio beta.
4. No es necesario instalar Node.js ni ejecutar ningún servidor en OVH.

---

## 5. Estado de verificación (local vs. pendiente en OVH y Git)

- **Verificado localmente**: compilación limpia, lockfile, pruebas unitarias (`21/21`), manifiesto SHA-256, reproducibilidad del ZIP, matriz HTTP 200/404 y pruebas de navegador real (escritorio y móvil) sirviendo `dist/` desde un servidor estático autónomo.
- **Pendiente en OVH (requiere subida real al hosting)**: comprobar en el subdominio beta de OVH que Apache aplica `mod_rewrite` y `mod_headers` (`X-Robots-Tag: noindex, nofollow`), recargar directamente una ruta plana (`/el-camino-del-wise/`), una anidada (`/divina-comedia/divina-commedia/`), `/1-s/`, `/so/` y una inexistente (`/ruta-inexistente`), y revisar por parte del titular la URL vigente del logotipo de invitación Wise en `/1-s/`.
- **Nota sobre Git**: el entorno de ejecución no expone un directorio `.git` local (la sincronización con Git se realiza externamente desde AI Studio). Todos los cambios quedan aplicados en el árbol de trabajo listos para sincronizar desde AI Studio.
