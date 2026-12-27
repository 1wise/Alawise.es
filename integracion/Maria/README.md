# Integración María / Ei · AlaWise OpenMinds RAG Studio
**Propuesta de integración v1 · 27-12-2026**  
Base de catálogo: `51cca0972cba355be4e0f5636d72736db59c723f`.

## Objetivo

AlaWise es biblioteca editorial y taller de fabricación de conocimiento portable. Mantiene las obras maestras con sus ediciones y fuentes, permite seleccionar, fragmentar y ensayar la recuperación, y exporta paquetes reproducibles para asistentes locales o externos. **No es necesario alojar los modelos en AlaWise.** Cada consumidor importa la versión que necesita; puede funcionar sin conexión al productor.

El encargo de Enki es diferenciar **las cuatro formaciones** de T42 no solo mediante una lista de obras, sino también mediante el tipo de discurso, ejercicios, preguntas, lenguaje y objetivo formativo. Los personajes del juego mantienen su identidad y sus responsabilidades. Puck usa los presets para crear mundos y guiar; Mariane usa su biblioteca analítica y coteja hechos; Miniyo.v2 gobierna la coherencia del laberinto. Un preset pedagógico no debe convertir a todas las voces en narradores ni permitir acceso a un solucionario.

## Presets editables para el generador actual

El compañero [`presets-t42-formacion.json`](./presets-t42-formacion.json) contiene cuatro configuraciones concretas. Cada `ragConfig` sigue los campos de `RagConfig` en `src/types/books.ts`. Las cuatro claves de perfil preservan la compatibilidad de T42: `data`, `systems`, `monitor`, `penetration` (este último se presenta como **Análisis de riesgos**, orientación defensiva-formativa).

| Formación | Voz formativa | Resultado de aprendizaje |
|---|---|---|
| Datos | El archivo y sus testigos: indagación socrática e inductiva, contraste documental | Separar observación, afirmación y procedencia. |
| Sistemas | El taller y la máquina: explicación artesanal, causal y procedimental | Entender componentes, dependencias y verificación reversible. |
| Monitorización | La guardia y el cronista: crónica sobria, cronología y contraste de señales | Distinguir señal, ruido, ausencia de medición y evento real. |
| Análisis de riesgos | El consejo y el tablero: deliberación ética, prudencia y proporcionalidad | Escoger la respuesta defensiva menos dañina que resuelva el riesgo. |

Cada perfil incluye obras candidatas por slug, su motivo editorial, un discurso específico, objetivos, instrucción y ejercicio ficticio diferente, parámetros de fragmentación, solape, recuperación, cautela y citas. La selección es editable y reversible. Los parámetros son un valor inicial de trabajo, no un ajuste empíricamente óptimo. El nombre de modelo Ollama es una plantilla para exportación, no una comprobación de que esté instalado; no lanzar modelos ni llamadas externas desde el generador.

### Integración UI

- Añadir una familia **T42 · Divulgación formativa** a `RagStudioView.tsx`, con cuatro tarjetas de preset. Elegir una carga su configuración inicial y muestra sus objetivos y fuentes justificadas. Conservar los presets clásicos de OpenMinds y la edición manual; no reemplazar toda la personalidad por una cuestión de disciplina.
- Separar visiblemente «voz y discurso» (system prompt) de «fuentes y corpus» (conocimiento recuperado). Mostrar términos técnicos en el momento pedagógico adecuado, sin infantilizar la estética. La literatura es andamiaje y analogía, no evidencia de un hecho técnico.
- Los slugs de las cuatro configuraciones existen en el catálogo base. Cada fuente es una **candidata pendiente de revisión de su edición**; la lista no certifica derechos. Activar para exportación únicamente las ediciones con permisos verificados. No sustituir una traducción, completar una edición incompleta ni inventar una atribución. Los textos sin autorización pueden seguir como referencia bibliográfica con enlace o inspirar explicación original no reproductiva. No insertar extractos de una obra contemporánea sin autorización. Las exclusiones de los presets T42 no retiran ninguna obra de la biblioteca general.
- Probar la recuperación local con preguntas sintéticas diferentes por disciplina; permitir ajustar tamaño, solape, topK y selección. Los resultados deben mostrar pasaje, obra, sección, edición y procedencia. Una puntuación de búsqueda no es una prueba de verdad. Denominar el JSONL «fragmentos para indexar», no vectores calculados; si se añaden embeddings, declarar modelo, dimensión y versión aparte.

## Contrato de importación/exportación

Extender los exports actuales de `src/utils/ragEngine.ts` sin romper los formatos JSON/JSONL/Markdown/Modelfile. Para un paquete interoperable conservar:

- identificador de esquema, versión de corpus y de preset, idioma, perfil pedagógico, fecha de edición y versión del catálogo;
- fuentes por obra/edición, identificador estable o referencia, atribución, URL, derechos y alcance de reutilización, fecha de revisión y descripción de cambios;
- configuración reproducible de fragmentación y selección, lista de fragmentos con identificador estable, texto aprobado y localizador de procedencia;
- SHA-256 del contenido canonizado y manifiesto que pueda comprobarse al importar. Una fecha de generación distinta no debe alterar el hash de contenido si la edición y sus fragmentos son iguales;
- instrucciones de personalidad como artefacto separado, no confundidas con conocimiento factual o licencia de terceros;
- ningún dato del titular, del jugador, de una cuenta, tokens, cuadernos, latencias personales o solucionarios. No existe necesidad de copiar el perfil personal al RAG.

Camelot podrá importar un paquete validado y seleccionarlo por formación; conserva `rag/puck` como método editorial propio y el cuarteto Avatar como conocimiento técnico/casos. Las fuentes analíticas de Mariane se mantienen independientes. Los clásicos seleccionados refuerzan el lenguaje y la enseñanza; la documentación técnica y los hechos de la partida mantienen su propia procedencia. Priorizar importación local; no crear dependencia obligatoria del sitio ni sustitución silenciosa de los corpus existentes. Permitir un presupuesto de recuperación por consumidor (p. ej. capa literaria Puck <= 3200 caracteres de contexto seleccionado).

## Mantener /1-s/ completo antes de migrar

El nuevo repositorio conserva el texto fuente de la presentación en `public/books/1-s.json`, pero la vista `ManifestoView.tsx` lo abrevia. Restituir una página independiente **/1-s/**, accesible directamente y desde el pie. Cotejarla con la presentación original de WordPress y restaurar enlaces que se perdieron al extraer texto plano. Ofrecer la vista privada de revisión al titular antes de reemplazar WordPress; verificar vigencia de datos y enlaces. No copiar datos de presentación a este contrato ni a ningún corpus, índice, FAQ de modelos, export RAG o paquete de entrenamiento. La página no pertenece a las cuatro formaciones.

## Pruebas de aceptación

1. Los cuatro presets cargan, resuelven todos los slugs, conservan tipos y parámetros, y tienen objetivo, discurso, ejercicio y selección editorial diferenciados.
2. Seleccionar un preset no altera los otros, ni sobrescribe la configuración personalizada sin intención del usuario; exportar/importar preserva la edición y el perfil.
3. La búsqueda sintética sobre cada preset da resultados trazables; se distingue la analogía literaria de la evidencia. No se inventa un dato técnico ni se atribuye una solución a una obra clásica.
4. Una fuente de derechos pendientes queda bloqueada para redistribución textual; cada fuente incluida tiene edición y derechos verificados. La licencia global no sustituye las condiciones de cada obra.
5. El manifiesto se verifica contra los bytes contenidos; un cambio de texto, edición o configuración altera la identificación del paquete. Un paquete completo puede reconstruir el índice con AlaWise desconectado.
6. La ruta `/1-s/` abre y conserva la presentación original revisada con enlaces; ni el slug ni sus datos entran en exports o índices RAG, incluso al seleccionar todas las obras.
7. Compilar da una edición estática autónoma. Revisar rutas directas, lectura completa de obras largas, navegación móvil y desktop, y descargas. No tocar WordPress ni publicar la beta desde Studio sin validación del titular.

**Entrega a Ei:** implementación de integración en una revisión nueva de este repositorio; indicar qué derechos de ediciones fueron confirmados, tests ejecutados, cambios de esquema y exportación de muestra sin datos personales. No declarar desplegado hasta comprobar la edición servida.
