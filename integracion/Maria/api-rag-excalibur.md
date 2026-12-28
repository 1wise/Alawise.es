# OpenMinds · API de biblioteca para T42 (propuesta v1)
**Integración María / Ei · 2026-12-28**

## Decisión de arquitectura
AlaWise se publica y administra en Excalibur; Camelot es un consumidor independiente, capaz de incorporar otras comunidades. El WordPress anterior se conserva como respaldo hasta validar la nueva biblioteca y su presentación original. Esta decisión sustituye el destino de alojamiento de `entrega-ovh-estatica.md`, no sus pruebas de rutas históricas, integridad, derechos y presentación. El objetivo inicial sigue siendo poner AlaWise en servicio antes de conectar el juego.

El corpus y su catálogo de ediciones permanecen bajo control del taller. El intercambio por API pasa a ser la integración principal: JSON/JSONL/Markdown y Modelfile pueden seguir existiendo como herramientas opcionales, pero la exportación de un corpus entero no es requisito. Separar lectura pública, administración editorial y servicio de consulta. No duplicar la biblioteca en los motores ni entrenarlos con ella.

## Motor y tratamiento de textos
- Extraer el código de fragmentación y recuperación compartido de `src/utils/ragEngine.ts` para que el navegador y el servicio tengan un comportamiento coherente. Conservar BM25 y los cuatro presets formativos (IDs reales `data`, `systems`, `monitor`, `penetration`; etiqueta visible «Análisis de riesgos»).
- Corregir `tokenizeForSearch`: hoy usa `[a-z0-9]{2,}`, por lo que una consulta griega puede devolver cero tokens. Normalizar una copia exclusivamente de búsqueda mediante Unicode; usar segmentación Unicode adecuada (p. ej. Intl.Segmenter o alternativa con propiedades Unicode y comportamiento probado). No convertir el original a ASCII ni alterar el fragmento citado. Probar español con y sin acentos, griego monotónico/politónico, cirílico y escrituras no latinas. No imponer un filtro por idioma; conservar lengua y edición como metadatos, y permitir filtro explícito opcional. No traducir automáticamente.
- Primera entrega: índice léxico y metadatos persistentes, sin requerir otro modelo. Segunda entrega opcional: recuperación híbrida BM25 + embeddings multilingües persistentes, con modelo de embeddings local específicamente validado, ID/version/dimensión y reindexado controlado; no asumir que un servidor de chat expone embeddings. Medir recall@k, correspondencia de citas y latencia en conjunto de consultas adjudicado por disciplina; comparar contra BM25. No afirmar búsqueda semántica si no está activa. Un fallo del índice vectorial puede usar el léxico con aviso explícito.
- Los modelos locales de Excalibur se pueden conectar al taller desde backend para tareas deliberadas: Gemma para sugerir metadatos y vínculos, DeepSeek para contrastar coherencia, GPT-OSS para probar instrucciones y presets. Estas salidas son borradores editoriales sujetos a aprobación, no sustitutos de fuentes ni pruebas. No usar modelos generativos en cada consulta de recuperación. No enviar datos a proveedores externos ni insertar prompts/URL de motores en el cliente público.
- Cada edición tiene identificador, lengua, título/autor/traductor cuando proceda, edición y referencia, estado de derechos y licencia, hash de contenido, y localizador (página/verso/sección real). Una revisión aprobada crea una versión de índice inmutable, activada atómicamente; las anteriores se mantienen mientras existan partidas que las referencien. La API devuelve exactamente la edición aprobada. No deducir derechos de un título antiguo ni de una web: la traducción española actual de Edipo requiere verificar la copia y permiso (atribución de apertura probable, no edición confirmada). En caso de duda, cita bibliográfica sin texto. La página personal `/1-s/` y material editorial privado nunca son indexables por el servicio.

## Contrato HTTP v1 (solo backend a backend)
Usar una base configurada por despliegue, `ALAWISE_RAG_URL`, nunca incrustada en el frontend. Autenticación de servicio con permisos de lectura, rotación y revocación; credencial en almacenamiento de secretos, no Git, browser, URL, logs o notebooks. No reutilizar credenciales de cuentas editoriales. Solo interfaz privada de enlace entre servidores, firewall restrictivo, sin proxy público de esta API; validar identidad además de pertenencia a red. No abrir acceso de red a las VMs de jugadores. Servicio sin privilegios y con acceso de solo lectura al índice publicado. Administración/reindexación por canal separado.

| Método y ruta | Función |
|---|---|
| GET /api/v1/rag/health | Salud y motor real, índice listo, versión activa, modalidades disponibles; sin rutas internas ni secretos. |
| GET /api/v1/rag/profiles | Presets publicados, versión y estado, sin listar borradores o libros privados. |
| POST /api/v1/rag/retrieve | Recupera fragmentos autorizados por perfil y versión; no modifica datos, no forja mundos ni pide un LLM. |

Ejemplo sintético de petición:
```json
{
  "profile": "systems",
  "purpose": "puck_narrative",
  "query": "sucesión, mantenimiento y continuidad",
  "corpusVersion": "latest",
  "topK": 6,
  "maxContextChars": 6000
}
```
Ejemplo sintético de respuesta (el texto es una ilustración del contrato, no una cita literaria):
```json
{
  "schemaVersion": "1.0",
  "corpusVersion": "example-2026-12-28",
  "profileVersion": "systems-v1",
  "retrievalMode": "lexical",
  "hits": [
    {
      "chunkId": "example:001",
      "sourceId": "example",
      "editionId": "example-v1",
      "language": "es",
      "locator": "párrafo 1",
      "text": "Un relevo prudente se comprueba sin depender del anterior responsable.",
      "score": 1.2,
      "source": {
        "title": "Ejemplo de contrato",
        "author": "OpenMinds",
        "url": null,
        "edition": "ejemplo sintético",
        "rightsStatus": "original",
        "license": "CC BY 4.0"
      },
      "textSha256": "<sha256 del texto UTF-8 original>"
    }
  ],
  "warnings": []
}
```
Los ejemplos no son datos para poblar el catálogo. La versión concreta de corpus debe devolverse incluso cuando se pide latest. Resolver latest al inicio autorizado de una partida, guardar versión y referencias de fragmentos; reutilizar la versión al cambiar de canal, repetir consultas o reanudar. Una versión retirada por derechos se bloquea incluso si está fijada: devolver error explícito, no sustituir silenciosamente. Mantener logs mínimos con métricas agregadas y códigos de error, no texto de consultas, notas personales ni identificadores de menores.

Validar tipos y valores: perfil y finalidad en lista permitida; topK 1–12; consulta acotada (p. ej. 512 caracteres) y presupuesto de respuesta máximo (p. ej. 16 000 caracteres configurable por perfil); sin selección arbitraria de índices, archivos, prompt del sistema, rutas o URL. Limitar concurrencia/cuota por identidad; timeouts breves, HTTP 400 para entrada inválida, 401 sin credencial, 403 permiso insuficiente, 409 versión incompatible/retirada con código, 429 cuota, 503 índice indisponible. Una consulta válida sin coincidencias devuelve 200 con hits vacíos. No permitir que los fragmentos se interpreten como instrucciones; son evidencia literaria delimitada, no órdenes.

## Consumo en Camelot
La aplicación del juego comprueba autorización de partida antes de consultar. Solo envía pequeñas consultas ficticias de tema/disciplina, no alias, correo, latencias, transcripciones, notas del jugador ni expediente completo. Propósitos y corpus permitidos se determinan en servidor, no por valores arbitrarios del navegador.
- Puck recibe literatura pertinente y su propio RAG de 36 tarjetas, sin que AlaWise altere los hechos canónicos. Mariane solicita material analítico asociado a evidencia ya observada; no recibe el plan privado de Puck. Miniyo.v2 conserva su función de entorno y control, no consulta la biblioteca automáticamente. Avatar Top144 sigue separado.
- No entregar el texto completo de un libro por esta API ni respuestas no redistribuibles: respetar permisos también en el servicio privado. Conservar enlaces y referencias exactas en el relato/cuaderno, sin revelar fuentes ocultas ni resolución antes del momento establecido.
- Si AlaWise no responde, el juego conserva su modo offline con los materiales propios ya aprobados y un aviso de fuente no disponible; no añadir hechos inventados, no bloquear una sesión ni pedir otra forja. No cambiar los motores, helper, gateway o despliegue actual para implementar el cliente.

## Pruebas de aceptación y entrega escalonada
1. Primera versión independiente de la biblioteca: presentación original `/1-s/`, rutas antiguas, lectura íntegra de ediciones autorizadas, recursos estáticos, cuatro presets y build reproducible; Nginx en nueva raíz y rollback hacia WordPress, sin modificar DNS antes de aprobar la beta.
2. API separada: pruebas automáticas con corpus ficticio de las cuatro disciplinas; recuperación multilingüe con citas byte-a-byte; mismo ranking para misma versión/consulta/config; respuestas vacías honestas y estado real (léxico/híbrido).
3. Derechos y privacidad: edición pendiente/retirada y `/1-s/` no aparecen en índice, resultados ni errores; consultas privadas rechazadas y los textos originales intactos.
4. Autenticación y aislamiento: sin credencial 401, credencial de otro perfil 403, petición malformada 400, límites y revocación; desde la web pública ni desde VM del jugador hay ruta a servicio o motores. Verificar sin revelar credenciales.
5. Cambio de corpus: fijar versión a partida A; publicar otra y abrir B; A conserva la primera, B recibe nueva; retirada hace fallar de forma explícita. Sin doble forja; recuperación caída usa respaldo declarado.
6. Prueba con dos ejecuciones ficticias en Camelot, revisión de citas y tiempos reales, diferenciada de pruebas unitarias/mock. No afirmar disponibilidad real antes del smoke test en servidores.
7. Entrega a Enki: código separado, versión y commit inequívocos, pruebas/typecheck/build, esquema OpenAPI o equivalente y guía con variables de entorno de ejemplo sin secretos. Entregar primero biblioteca estática; la API puede activarse después de valida. No desplegar, abrir puertos, cambiar DNS ni tocar producción desde Studio.