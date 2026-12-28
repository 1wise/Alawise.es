# Metadatos editoriales e indexación AlaWise

El build estático genera el título, descripción, Open Graph, Twitter, canonical y datos estructurados de cada ruta antes de ejecutar JavaScript. El cliente actualiza los mismos campos durante la navegación. Los 32 textos de la selección formativa reciben descripciones originales sobre posibles aplicaciones en Datos, Sistemas, Monitorización y Análisis de riesgos, derivadas de los perfiles T42. No reproducen pasajes, revelan soluciones del juego ni prometen resultados formativos.

- El origen canónico es https://www.alawise.es. Las rutas antiguas locales (incluidas anidadas) tienen prioridad; las nuevas obras con fuente externa tienen canonical local. /so/ canonicaliza a /, /manifiesto/ a /1-s/, /openminds-rag/ a /rag/ y /verificador/ a /fuentes/. Los alias /libro/<slug> no se listan aparte.
- /1-s/ usa descripción institucional sin datos de contacto, dirección o aportaciones. Destiny conserva sus páginas, pero por la revisión de derechos solicitada no se promociona: noindex y fuera del sitemap. 404 también noindex.
- El fichero sitemap.xml solo enumera 37 URLs canónicas indexables; robots.txt excluye rutas de API y editor, no los recursos de renderizado. El build genera estos archivos; no se requiere un daemon.
- Beta debe conservar cabecera X-Robots-Tag: noindex, nofollow. Para evitar duplicados, configurar WordPress legacy.alawise.es para no indexar (sin bloquear su acceso de respaldo).
- En Nginx público se recomienda una location ^~ /books/ con X-Robots-Tag: noindex y try_files real, para que los JSON de datos sirvan al lector pero no se indexen como documentos independientes. No bloquear los recursos JS/CSS ni los JSON al crawler; necesita renderizar la página.
- Pruebas locales: 32/32; compilación y 89 rutas directas; 90 HTML con metas/canonical (incluye portada), 404 real por Nginx, 37 entradas únicas en sitemap. La indexación efectiva depende del buscador; no se ha enviado el sitemap a ningún tercero.
