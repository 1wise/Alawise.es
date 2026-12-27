# AlaWise · Entrega estática para OVH compartido
**Integración María / Ei — revisión del commit `de0c60530d9b58c7a63acdec9b1e8a333259513e`**  
Objetivo: preparar una beta completa, comprobable y reversible sin sustituir el WordPress existente.

## 1. Correcciones editoriales y de presentación

La nueva versión ya incluye las tarjetas de las cuatro formaciones, nuevas entradas bibliográficas y una vista de presentación mucho más completa. Mantener ese trabajo.

- `public/books/fables-de-la-fontaine.json`: el contenido observado empieza en el **Livre I** y termina en *Le Chêne et le Roseau*. No corresponde a todo el tomo I de la fuente digital. Corregir el título, etiqueta de edición, manifest y traducciones de UI a **Fables de La Fontaine — Livre I** (Libro I), indicando expresamente el alcance. Alternativamente, incorporar el tomo completo tras cotejarlo; no completar inventando ni llamar «obra completa» a una selección. Conservar *Le Loup et l'Agneau* como pieza central.
- Edipo Rey: distinguir la primera obra de la trilogía del volumen que la contiene. Para una futura edición paralela castellana, referencia candidata [Pedro Estala, *Edipo tirano*, 1793](https://www.cervantesvirtual.com/obra/edipo-tirano-tragedia-de-sofocles-traducida-del-griego-en-verso-castellano-con-un-discurso-preliminar-sobre-la-tragedia-antigua-y-moderna-por-don-pedro-estala-1202566/). La reproducción tiene condiciones propias; revisar derechos antes de extraer/exportar. Para La Fontaine, referencia candidata [traducción de Teodoro Llorente, Barcelona, 1885](https://www.cervantesvirtual.com/obra/fabulas-de-la-fontaine-1225366/); cotejar las páginas y permisos. Estas referencias no sustituyen las ediciones existentes ni bloquean la beta si sus textos no están verificados.
- `/1-s/`: mantener la presentación original íntegra y revisar los enlaces frente al WordPress original. La vista ya conserva los bloques principales; comprobar también los elementos que dependían de imágenes/enlaces, incluido el enlace de invitación anterior si sigue vigente. No inventar una URL faltante; marcarla para revisión del titular. Los datos personales y de aportaciones nunca entran en índices o paquetes RAG. No replicarlos en la documentación de despliegue.
- Identificar edición y derechos por obra, no atribuir una licencia global a textos ajenos. Señalar las obras/ediciones pendientes y mantenerlas fuera de los exports redistribuibles.

## 2. Construcción reproducible, sin servidor Node en producción

La aplicación es Vite/React y el taller RAG ejecuta selección y recuperación en el navegador. Entregar un directorio `dist/` autónomo servido desde la raíz HTTPS de un dominio; conservar assets, `books/`, fuentes y demás recursos locales. No desplegar `node_modules`, fuentes de desarrollo, `.env`, claves, repositorio Git ni datos privados. No usar servicios de IA externos automáticamente.

- Establecer número de versión y build/commit inequívoco; producir lockfile compatible con el entorno de compilación y documentar versión Node/npm.
- Añadir/ejecutar script `npm test` para las suites pertinentes (incluidas recuperación, exportación, derechos y rutas), `npm run lint` y `npm run build`. Informar de los resultados reales, no solo de los tests declarados.
- Preparar `dist/` con `index.html`, assets y recursos; revisar que los enlaces a assets y a libros funcionen con la aplicación servida en raíz, sin Vite dev server.
- Entregar ZIP estático reproducible (incluyendo archivos ocultos necesarios) y manifiesto de archivos SHA-256; no incluir credenciales. Identificar exactamente el commit de origen y el hash del archivo entregado. El ZIP y el manifiesto aún no existen: se producirán como parte de esta entrega.

## 3. Rutas directas y compatibilidad con URLs anteriores

La base ya parsea `/1-s/`, `/manifiesto`, `/rag`, `/openminds-rag`, `/fuentes`, `/verificador`, `/libro/<slug>` y slugs simples. Falta comprobar rutas históricas **anidadas**: el parser actual trata el path entero como slug y puede devolver portada en vez del libro.

- Construir un mapa explícito desde `booksManifest.json`: para las fuentes de dominio AlaWise, mapear el pathname histórico a su slug (sin interpretar como ruta local una fuente de otro dominio). Conservar ambos formatos de barra terminal.
- Ejemplos obligatorios: `/1-s/`, `/so/` (alias histórico de inicio, comprobar en WordPress), `/divina-comedia/divina-commedia/`, `/kempis/de-imitatione-christi/`, `/on-the-art-of-war/dellarte-della-guerra/`, `/how-to-win-games-and-influence-destiny/the-book-of-changes/`, `/el-camino-del-wise/the-tao-of-programming/`. Verificar todos los demás `sourceUrl` locales, no solamente estos ejemplos. Un path inventado devuelve una página 404 coherente; no entregar silenciosamente home como si fuera la obra.
- Utilizar `public/.htaccess` (se copia a dist) **solo en la beta estática**, con reglas Apache limitadas a rutas conocidas de la SPA, sin interceptar archivos o directorios existentes ni recursos ausentes. Ejemplo conceptual: activar RewriteEngine, excluir destinos que existen, aplicar fallback a `index.html` únicamente a rutas de aplicación autorizadas por el mapa de catálogo. No redirigir peticiones de assets inexistentes a HTML. Si el alojamiento no permite mod_rewrite, generar `dist/<ruta>/index.html` para rutas enumeradas usando el index estático, o documentar la alternativa comprobada. No mezclar este archivo con las reglas de WordPress, no modificar su raíz ni su base de datos.
- En un host beta privado o no indexado, cada ruta debe funcionar al pegar la URL y recargar, además de al entrar por menú. Revisar títulos, navegación atrás/adelante, estado del lector y enlaces de recursos. Confirmar `/1-s/` con una prueba de navegador no autenticada desde la raíz estática.

## 4. Entrega y aceptación en beta

1. Construir en una carpeta nueva; probar `dist/` con un servidor estático (no solo el preview del Studio). Probar lectura hasta el final de libros largos y navegación móvil/escritorio.
2. La beta en subdominio propio es una nueva instalación independiente; no reemplazar WordPress ni reaprovechar su directorio directamente. Conservar la opción de volver al sitio original. No cambiar DNS ni publicar sin decisión del titular.
3. Matriz mínima: portada 200; presentación directa 200 y contenido completo revisado; 4 presets diferentes y exportación de prueba sin datos personales; libro antiguo simple y anidado 200 con **la obra correcta**; recurso inexistente 404; textos largos completos; enlace legado `/so/` resuelto; obras/ediciones etiquetadas con precisión; manifiesto de integridad válido.
4. Entregar revisión, versión, ruta al ZIP del build, SHA-256 y matriz de resultados. Distinguir lo probado en entorno local de lo observado en OVH. No declarar publicada ni trasladar WordPress hasta que Enki apruebe la beta.

**Encargo:** implementar estas correcciones sobre el código de la nueva edición, ejecutar las pruebas y devolver el paquete estático listo para subir por el titular. No instalar WordPress, cambiar DNS ni tocar infraestructura.
