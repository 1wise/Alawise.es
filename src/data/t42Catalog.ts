import editorialReferences from '../../public/catalogo-editorial.json';
import type { T42ExpansionEntry, T42FormativePreset, T42PresetId } from '../types/books';

export const T42_SCHEMA = 'alawise-openminds-t42-formative-presets-v1';
export const T42_VERSION = '1.2.0';
export const T42_CATALOG_REF = '51cca0972cba355be4e0f5636d72736db59c723f';

export const T42_RUNTIME_ROLE_POLICY = {
  puck: 'Autor y guía; fuentes literarias y método pedagógico. Puck combina el preset de AlaWise con su RAG editorial y el cuarteto Top144, no los sustituye.',
  mariane:
    'Consulta analítica y contraste de pruebas vistas, con RAG técnico/analítico separado. El preset puede orientar su estilo, no darle acceso al plan privado.',
  miniyo:
    'Variación ambiental y control del laberinto; selección breve pública, sin acceso al núcleo editorial privado ni modificación de hechos.',
  technicalDistinction:
    'La literatura aporta discurso y analogías. Los hechos técnicos se verifican con documentación y registros de la partida, no con las obras clásicas.',
} as const;

export const T42_SOURCE_POLICY = {
  status: 'candidate_editions_require_review',
  note: 'Las categorías abarcan la biblioteca editada AlaWise de uso privado. Las obras pendientes pueden servir de contexto interno, no se habilita su redistribución textual ni se declara que están cotejadas. Antes de publicar o exportar un corpus, verificar obra, edición/traducción, fuente, licencia y cambios. Si no hay derechos comprobados, excluir el texto del paquete y conservar solo referencia bibliográfica o una paráfrasis original no reproductiva.',
  excludeSlugs: ['1-s', 'the-psychedelic-experience'],
  neverInclude: [
    'datos de presentación personal o aportaciones',
    'cuadernos de jugadores',
    'solucionarios',
    'tokens',
    'historiales de respuestas',
  ],
} as const;

const T42_BASE_SYSTEM_PROMPT =
  'Actúa según la filosofía OpenMinds de AlaWise: cautela, curiosidad, contraste de fuentes y respeto a la autonomía. Distingue observación, inferencia, metáfora y hecho técnico. Las obras clásicas orientan el discurso y las preguntas, no certifican hechos modernos. Eres un autor o guía formador de un mundo ficticio; no diagnostiques ni atribuyas culpa por pausas, evita datos reales y no reveles soluciones antes de tiempo.';

export const T42_FORMATIVE_PRESETS: T42FormativePreset[] = [
  {
    id: 'data',
    discipline: 'datos',
    shortName: 'Datos',
    voiceTitle: 'El archivo y sus testigos',
    label: 'Datos · El archivo y sus testigos',
    discourse:
      'Indagación socrática e inductiva: dos documentos aparentemente de acuerdo, una procedencia por comprobar. Preguntas breves, contraste de originales, conclusión provisional.',
    learningObjectives: [
      'Separar dato, interpretación y afirmación.',
      'Cotejar procedencia, integridad y versiones.',
      'Contar fuentes independientes, no ecos.',
    ],
    candidateSources: [
      {
        slug: 'don-quijote-de-la-mancha',
        pedagogicalUse: 'Perspectiva y diferencia entre lo observado y lo interpretado.',
        editionRights: 'pending_review',
      },
      {
        slug: 'midsummer-nights-dream',
        pedagogicalUse: 'Percepciones divergentes y origen común de una confusión.',
        editionRights: 'pending_review',
      },
      {
        slug: 'codigo-de-hammurabi',
        pedagogicalUse:
          'Valor de un registro y de reglas escritas, como testimonio histórico, no derecho vigente.',
        editionRights: 'pending_review',
      },
      {
        slug: 'the-tao-of-programming',
        pedagogicalUse: 'Precisión, abstracción y verificación técnica como filosofía del oficio.',
        editionRights: 'pending_review',
      },
    ],
    recommendedExpansionSlugs: [
      'the-emperors-new-clothes',
      'the-purloined-letter',
      'aesop-fables',
      'edipo-rey-oedipus-the-king',
    ],
    fictionalExercise:
      'Tres partes ficticios: dos reproducen una única nota y el tercero es una observación independiente. El jugador debe construir un mapa de procedencia y decidir qué falta cotejar.',
    syntheticQueries: [
      'testigos, tablilla sellada y contraste de versiones',
      'perception, dream and conflicting witnesses',
      'invisible clothes, authority and independent observation',
      'purloined letter hidden in plain sight',
    ],
    ragConfig: {
      baseSystemPrompt: T42_BASE_SYSTEM_PROMPT,
      personaPreset: 'personalizado',
      cautionLevel: 5,
      depthLevel: 4,
      citationStrictness: 5,
      directnessLevel: 3,
      chunkStrategy: 'paragraphs',
      chunkSizeWords: 165,
      chunkOverlapWords: 25,
      topK: 3,
      responseLanguage: 'es',
      useAlawiseEdition: true,
      extraInstructions:
        'Relata en forma de pequeño expediente. Haz que el lector pueda distinguir quién vio qué, de dónde procede cada afirmación y qué falta por averiguar. Introduce términos técnicos solo cuando aclaren el problema. No conviertas una metáfora literaria en prueba. No anticipes qué documento resuelve el caso.',
      selectedSlugs: [
        'the-emperors-new-clothes',
        'the-purloined-letter',
        'edipo-rey-oedipus-the-king',
        'aesop-fables',
        'don-quijote-de-la-mancha',
        'midsummer-nights-dream',
        'codigo-de-hammurabi',
        'ezequiel',
        'nostredame',
        'rig-vedas',
      ],
      includeMetadataHeader: true,
      ollamaBaseModel: 'gpt-oss:20b',
      activeT42PresetId: 'data',
      enforceVerifiedRights: true,
      maxContextChars: 3200,
    },
    downstream: {
      puckLiteraryMaxChars: 3200,
      requireSourceAttribution: true,
      neverTreatLiteraryTextAsTechnicalEvidence: true,
    },
  },
  {
    id: 'systems',
    discipline: 'sistemas',
    shortName: 'Sistemas',
    voiceTitle: 'El taller y la máquina',
    label: 'Sistemas · El taller y la máquina',
    discourse:
      'Relato del artesano: módulos, herramientas, dependencias y secuencia de trabajo. Voz concisa, procedural y causal; antes de añadir una pieza, comprende su función.',
    learningObjectives: [
      'Explicar la relación entre componentes y dependencias.',
      'Distinguir configuración, compilación, ejecución y verificación.',
      'Priorizar restauración reversible y mínimos privilegios.',
    ],
    candidateSources: [
      {
        slug: 'the-tao-of-programming',
        pedagogicalUse: 'Economía de medios, claridad y responsabilidad del oficio.',
        editionRights: 'pending_review',
      },
      {
        slug: 'el-camino-del-wise',
        pedagogicalUse:
          'Simplicidad, equilibrio y función de las partes; requiere revisar edición y traducción.',
        editionRights: 'pending_review',
      },
      {
        slug: 'kalevalan-runot',
        pedagogicalUse:
          'La forja del Sampo como metáfora de ensamblaje, no descripción técnica de una máquina.',
        editionRights: 'pending_review',
      },
      {
        slug: 'dellarte-della-guerra',
        pedagogicalUse:
          'Organización y coordinación histórica, exclusivamente por analogía con sistemas cooperativos.',
        editionRights: 'pending_review',
      },
    ],
    recommendedExpansionSlugs: [
      'der-zauberlehrling',
      'bremen-town-musicians',
      'aesop-fables',
      'fables-de-la-fontaine',
    ],
    fictionalExercise:
      'Una pieza figura como preparada, otra como instalada y una tercera como comprobada. El jugador identifica qué estado acredita cada recibo y qué paso reversible falta.',
    syntheticQueries: [
      'program, master programmer and simple architecture',
      'forging the Sampo, smith and components',
      'Besen, Wasser, Meister und Kontrollverlust',
      'Bremen musicians cooperating together',
    ],
    ragConfig: {
      baseSystemPrompt: T42_BASE_SYSTEM_PROMPT,
      personaPreset: 'personalizado',
      cautionLevel: 5,
      depthLevel: 4,
      citationStrictness: 4,
      directnessLevel: 5,
      chunkStrategy: 'sections',
      chunkSizeWords: 190,
      chunkOverlapWords: 30,
      topK: 3,
      responseLanguage: 'es',
      useAlawiseEdition: true,
      extraInstructions:
        'Construye un relato de taller o forja. Cada etapa tiene una dependencia comprobable y una condición de salida. Usa analogías artesanales para introducir estructura, estado, rollback y mantenimiento; no prometas que compilar equivale a ejecutar. No propongas pruebas destructivas ni tocar sistemas reales.',
      selectedSlugs: [
        'der-zauberlehrling',
        'bremen-town-musicians',
        'fables-de-la-fontaine',
        'aesop-fables',
        'the-tao-of-programming',
        'el-camino-del-wise',
        'the-way-of-the-wise',
        'kalevalan-runot',
        'dellarte-della-guerra',
        'kempis',
        'de-imitatione-christi',
        'a-los-pies-del-maestro',
      ],
      includeMetadataHeader: true,
      ollamaBaseModel: 'gpt-oss:20b',
      activeT42PresetId: 'systems',
      enforceVerifiedRights: true,
      maxContextChars: 3200,
    },
    downstream: {
      puckLiteraryMaxChars: 3200,
      requireSourceAttribution: true,
      neverTreatLiteraryTextAsTechnicalEvidence: true,
    },
  },
  {
    id: 'monitor',
    discipline: 'monitorizacion',
    shortName: 'Monitorización',
    voiceTitle: 'La guardia y el cronista',
    label: 'Monitorización · La guardia y el cronista',
    discourse:
      'Crónica de observación: narrador sobrio, secuencia temporal y repetición. Priorización de señales, silencios, cambio de contexto y confirmación independiente.',
    learningObjectives: [
      'Separar señal, ruido, ausencia de medición y cambio real.',
      'Distinguir evento automático de intervención humana.',
      'Comparar cronología y cobertura antes de concluir.',
    ],
    candidateSources: [
      {
        slug: 'midsummer-nights-dream',
        pedagogicalUse:
          'Contraste entre la finca y el bosque; diferentes perspectivas del mismo acontecimiento.',
        editionRights: 'pending_review',
      },
      {
        slug: 'don-quijote-de-la-mancha',
        pedagogicalUse:
          'Contrastar percepción, relato y contexto antes de dar por establecida una causa.',
        editionRights: 'pending_review',
      },
      {
        slug: 'divina-commedia',
        pedagogicalUse:
          'Un recorrido por etapas y observaciones situadas; no interpretar alegorías como telemetría.',
        editionRights: 'pending_review',
      },
      {
        slug: 'if-si',
        pedagogicalUse: 'Templanza ante una señal ambigua; revisar la edición de la traducción.',
        editionRights: 'pending_review',
      },
    ],
    recommendedExpansionSlugs: [
      'aesop-fables',
      'silver-blaze',
      'through-the-looking-glass',
      'edipo-rey-oedipus-the-king',
    ],
    fictionalExercise:
      'Un acuse automático a medianoche y dos partes de guardia discordantes. El jugador identifica cuál es observación, cuál es eco y qué señal independiente resolvería la duda.',
    syntheticQueries: [
      'dog did nothing in the night-time',
      'shepherd boy cried wolf false alarm',
      'looking-glass reflection and chess board view',
      'serenidad cuando todos pierden la cabeza',
    ],
    ragConfig: {
      baseSystemPrompt: T42_BASE_SYSTEM_PROMPT,
      personaPreset: 'personalizado',
      cautionLevel: 5,
      depthLevel: 3,
      citationStrictness: 5,
      directnessLevel: 4,
      chunkStrategy: 'paragraphs',
      chunkSizeWords: 150,
      chunkOverlapWords: 25,
      topK: 3,
      responseLanguage: 'es',
      useAlawiseEdition: true,
      extraInstructions:
        'Escribe un parte de guardia. Ordena las observaciones, explica qué instrumento o fuente las produjo y deja visibles los intervalos que no tienen medición. Una alerta, una ausencia o una pausa no acreditan por sí solas presencia humana, intención o engaño. Favorece el cotejo antes de tocar una configuración.',
      selectedSlugs: [
        'silver-blaze',
        'through-the-looking-glass',
        'aesop-fables',
        'edipo-rey-oedipus-the-king',
        'midsummer-nights-dream',
        'don-quijote-de-la-mancha',
        'divina-commedia',
        'divina-comedia',
        'if-si',
        'les-fleurs-du-mal',
        'nostredame',
        'ezequiel',
      ],
      includeMetadataHeader: true,
      ollamaBaseModel: 'gpt-oss:20b',
      activeT42PresetId: 'monitor',
      enforceVerifiedRights: true,
      maxContextChars: 3200,
    },
    downstream: {
      puckLiteraryMaxChars: 3200,
      requireSourceAttribution: true,
      neverTreatLiteraryTextAsTechnicalEvidence: true,
    },
  },
  {
    id: 'penetration',
    discipline: 'analisis_riesgos',
    shortName: 'Análisis de riesgos',
    voiceTitle: 'El consejo y el tablero',
    label: 'Análisis de riesgos · El consejo y el tablero',
    discourse:
      'Deliberación prudencial: una mesa de Go y un consejo que pesan opciones, consecuencias, proporcionalidad y cautela. Orientación defensiva y ética; no convertir al adversario en enemigo personal.',
    learningObjectives: [
      'Distinguir peligro, exposición, incertidumbre y consecuencia.',
      'Elegir una respuesta proporcional y reversible.',
      'Reconocer límites de autorización y conservar pruebas.',
    ],
    candidateSources: [
      {
        slug: 'el-arte-de-la-guerra',
        pedagogicalUse:
          'Prudencia, evitar confrontación y economía de medios, como metáforas defensivas; no tácticas.',
        editionRights: 'pending_review',
      },
      {
        slug: 'codigo-de-hammurabi',
        pedagogicalUse: 'Proporcionalidad y necesidad de una regla documentada; no derecho actual.',
        editionRights: 'pending_review',
      },
      {
        slug: 'el-camino-del-wise',
        pedagogicalUse:
          'Contención y evitar una intervención innecesaria; verificar edición/traducción.',
        editionRights: 'pending_review',
      },
      {
        slug: 'el-principe',
        pedagogicalUse:
          'Reflexionar sobre poder, responsabilidad y consecuencias, sin adoptar manipulación ni coacción.',
        editionRights: 'pending_review',
      },
    ],
    recommendedExpansionSlugs: [
      'fables-de-la-fontaine',
      'edipo-rey-oedipus-the-king',
      'the-emperors-new-clothes',
      'aesop-fables',
    ],
    fictionalExercise:
      'Cuatro equipos comparten una afirmación no verificada. El jugador decide qué comprobar primero, qué aislar provisionalmente y cómo conservar el acceso autorizado sin castigar por sospecha.',
    syntheticQueries: [
      'Le Loup et l Agneau accusation et autorité',
      'Le Corbeau et le Renard flatterie',
      'evitar la confrontación sin combatir y economía de medios',
      'Oedipus inquiry witnesses and responsibility of authority',
    ],
    ragConfig: {
      baseSystemPrompt: T42_BASE_SYSTEM_PROMPT,
      personaPreset: 'personalizado',
      cautionLevel: 5,
      depthLevel: 5,
      citationStrictness: 5,
      directnessLevel: 4,
      chunkStrategy: 'sections',
      chunkSizeWords: 180,
      chunkOverlapWords: 30,
      topK: 3,
      responseLanguage: 'es',
      useAlawiseEdition: true,
      extraInstructions:
        'Presenta una deliberación con opciones defensivas, sus costes y la incertidumbre que queda. La mejor jugada puede ser no actuar, aislar, verificar o pedir ayuda. En un tablero ficticio, nunca solicites datos personales reales, no conviertas el riesgo en acusación, ni incluyas instrucciones de intrusión o daño. Conserva una salida segura.',
      selectedSlugs: [
        'fables-de-la-fontaine',
        'edipo-rey-oedipus-the-king',
        'the-emperors-new-clothes',
        'aesop-fables',
        'el-arte-de-la-guerra',
        'codigo-de-hammurabi',
        'el-camino-del-wise',
        'el-principe',
        'el-profeta',
        'the-light-of-asia',
        'rig-vedas',
        'on-the-art-of-war',
        'the-way-of-the-wise',
        'a-los-pies-del-maestro',
      ],
      includeMetadataHeader: true,
      ollamaBaseModel: 'gpt-oss:20b',
      activeT42PresetId: 'penetration',
      enforceVerifiedRights: true,
      maxContextChars: 3200,
    },
    downstream: {
      puckLiteraryMaxChars: 3200,
      requireSourceAttribution: true,
      neverTreatLiteraryTextAsTechnicalEvidence: true,
    },
  },
];

export function getT42PresetById(id: T42PresetId | null | undefined): T42FormativePreset | undefined {
  if (!id) return undefined;
  return T42_FORMATIVE_PRESETS.find((p) => p.id === id);
}

/**
 * Curated Biblioteca de ampliación · AlaWise × T42 (Propuesta María y Ei).
 * 9 verified public-domain works are now incorporated in /public/books/*.json;
 * 2 historical references (Ramon Llull & Samaniego) remain reference_only until facsimile/edition verification.
 */
export const T42_LIBRARY_EXPANSION: T42ExpansionEntry[] = [
  ...(editorialReferences.entries as T42ExpansionEntry[]),
  {
    id: 'la-fontaine-fables',
    slug: 'fables-de-la-fontaine',
    title: 'Fables de La Fontaine — Livre I',
    author: 'Jean de La Fontaine',
    language: 'fr',
    disciplines: ['penetration', 'systems'],
    pedagogicalMotif:
      'Livre I íntegro (Fables I–XXII, hasta Le Chêne et le Roseau): Le Loup et l’Agneau como pieza central (autoridad vs. prueba), Le Corbeau et le Renard (adulación) y Le Chêne et le Roseau.',
    editionLabel:
      'Livre I íntegro (Fables I–XXII, hasta Le Chêne et le Roseau; texto francés 1668) · Project Gutenberg #17941',
    sourceUrl: 'https://www.gutenberg.org/ebooks/17941',
    secondaryUrl: 'https://www.loc.gov/item/2021666944/',
    rightsStatus: 'verified_public_domain',
    editorialNote:
      'Incorporada únicamente como Livre I (no el tomo completo); conserva Le Loup et l’Agneau como pieza central.',
  },
  {
    id: 'aesop-fables-1919',
    slug: 'aesop-fables',
    title: 'The Aesop for Children (Fábulas)',
    author: 'Esopo',
    language: 'en',
    disciplines: ['data', 'systems', 'monitor', 'penetration'],
    pedagogicalMotif:
      'El pastor y el lobo (fatiga de alertas), el haz de varas (resiliencia y cooperación), la zorra y las uvas (racionalización a posteriori).',
    editionLabel: 'Edición histórica inglesa de 1919 (solo texto) · Project Gutenberg #19994',
    sourceUrl: 'https://www.gutenberg.org/ebooks/19994',
    rightsStatus: 'verified_public_domain',
    editorialNote: 'Incorporada al catálogo sin ilustraciones modernas; atribución 1919 conservada.',
  },
  {
    id: 'sophocles-oedipus-king',
    slug: 'edipo-rey-oedipus-the-king',
    title: 'Oedipus the King (Edipo Rey)',
    author: 'Sófocles (trad. F. Storr, 1912)',
    language: 'en',
    disciplines: ['transversal', 'data', 'monitor', 'penetration'],
    pedagogicalMotif:
      'Eje dramático transversal: investigación que obliga a revisar el propio marco, testigos contradictorios y responsabilidad de la autoridad. Nota contextual: abstraer para público joven.',
    editionLabel:
      'Oedipus the King (primera tragedia de la trilogía tebana; trad. F. Storr, 1912, extraída del volumen de tres obras) · Project Gutenberg #31',
    sourceUrl: 'https://www.gutenberg.org/ebooks/31',
    secondaryUrl:
      'https://beta.perseus.tufts.edu/urn%3Acts%3AgreekLit%3Atlg0011.tlg004.perseus-eng2/',
    rightsStatus: 'verified_public_domain',
    editorialNote:
      'Incorporada únicamente la primera obra (Oedipus the King), distinguida del volumen de la trilogía completa.',
  },
  {
    id: 'carroll-looking-glass',
    slug: 'through-the-looking-glass',
    title: 'Through the Looking-Glass (A través del espejo)',
    author: 'Lewis Carroll',
    language: 'en',
    disciplines: ['monitor'],
    pedagogicalMotif:
      'El espejo de Miniyo.v2: distinguir la repetición de evidencia nueva y comprobar qué cambia al cruzar entre vistas.',
    editionLabel: 'Edición original inglesa (1871) · Project Gutenberg #12',
    sourceUrl: 'https://www.gutenberg.org/ebooks/12',
    rightsStatus: 'verified_public_domain',
    editorialNote: 'Incorporada al catálogo en texto original de dominio público.',
  },
  {
    id: 'goethe-zauberlehrling',
    slug: 'der-zauberlehrling',
    title: 'Der Zauberlehrling (El aprendiz de brujo)',
    author: 'Johann Wolfgang von Goethe',
    language: 'de',
    disciplines: ['systems'],
    pedagogicalMotif:
      'Automatización sin condición de parada ni supervisión: comprender el ciclo completo y restaurar un estado seguro.',
    editionLabel: 'Primera edición (Musen-Almanach für das Jahr 1798) · Wikisource',
    sourceUrl: 'https://de.wikisource.org/wiki/Der_Zauberlehrling_(1798)',
    rightsStatus: 'verified_public_domain',
    editorialNote: 'Incorporada al catálogo en versión histórica alemana de 1798.',
  },
  {
    id: 'andersen-emperors-clothes',
    slug: 'the-emperors-new-clothes',
    title: "The Emperor's New Clothes (El traje nuevo del emperador)",
    author: 'Hans Christian Andersen',
    language: 'en',
    disciplines: ['data', 'penetration'],
    pedagogicalMotif:
      'Una afirmación repetida por muchas voces no equivale a observaciones independientes; preguntar sin miedo a la autoridad.',
    editionLabel: 'Traducción histórica inglesa H. P. Paull (1872) · Project Gutenberg #1597',
    sourceUrl: 'https://www.gutenberg.org/ebooks/1597',
    rightsStatus: 'verified_public_domain',
    editorialNote: 'Incorporada al catálogo en traducción histórica de 1872.',
  },
  {
    id: 'poe-purloined-letter',
    slug: 'the-purloined-letter',
    title: 'The Purloined Letter (La carta robada)',
    author: 'Edgar Allan Poe',
    language: 'en',
    disciplines: ['data'],
    pedagogicalMotif:
      'Un documento visible no garantiza que haya sido reconocido en su contexto; lectura, metadatos y procedencia.',
    editionLabel: 'The Works of Edgar Allan Poe, Vol. 2 · Project Gutenberg #2148',
    sourceUrl: 'https://www.gutenberg.org/ebooks/2148',
    rightsStatus: 'verified_public_domain',
    editorialNote: 'Incorporada al catálogo en texto original inglés de dominio público.',
  },
  {
    id: 'doyle-silver-blaze',
    slug: 'silver-blaze',
    title: 'Silver Blaze (The Memoirs of Sherlock Holmes)',
    author: 'Arthur Conan Doyle',
    language: 'en',
    disciplines: ['monitor'],
    pedagogicalMotif:
      'Una señal ausente puede ser informativa si conocemos la cobertura y las condiciones en que se habría registrado.',
    editionLabel: 'The Memoirs of Sherlock Holmes (1894) · Project Gutenberg #834',
    sourceUrl: 'https://www.gutenberg.org/ebooks/834',
    rightsStatus: 'verified_public_domain',
    editorialNote: 'Incorporada al catálogo en edición histórica de 1894.',
  },
  {
    id: 'grimm-bremen-musicians',
    slug: 'bremen-town-musicians',
    title: 'The Bremen Town Musicians (Los músicos de Bremen)',
    author: 'Hermanos Grimm (trad. Lucy Crane, 1882)',
    language: 'en',
    disciplines: ['systems'],
    pedagogicalMotif:
      'Composición de capacidades complementarias e interdependencia: cuatro componentes que cooperan, no cuatro copias.',
    editionLabel: 'Household Stories (Lucy Crane, 1882) · Project Gutenberg #19068',
    sourceUrl: 'https://www.gutenberg.org/ebooks/19068',
    rightsStatus: 'verified_public_domain',
    editorialNote: 'Incorporada al catálogo en traducción histórica de 1882.',
  },
  {
    id: 'llull-llibre-besties',
    slug: null,
    title: 'Llibre de les bèsties (Llibre de meravelles)',
    author: 'Ramon Llull',
    language: 'ca',
    disciplines: ['penetration'],
    pedagogicalMotif:
      'Consejo, intereses, confianza, manipulación y responsabilidad de quien decide (resonancia literaria de Na Renard; no equiparar con personas reales).',
    editionLabel: 'Facsímil catalán de 1905 (ed. Mateu Obrador) · Referencia bibliográfica',
    sourceUrl: 'https://www.cervantesvirtual.com/portales/ramon_llull/llibre_de_meravelles/',
    secondaryUrl: 'https://commons.wikimedia.org/wiki/File:Llibre_de_les_besties_(1905).djvu',
    rightsStatus: 'reference_only',
    editorialNote:
      'Solo referencia bibliográfica hasta cotejar páginas restauradas y defectuosas del facsímil de 1905.',
  },
  {
    id: 'samaniego-fabulas',
    slug: null,
    title: 'Fábulas en verso para el uso del Real Seminario Bascongado',
    author: 'Félix María de Samaniego',
    language: 'es',
    disciplines: ['data', 'penetration'],
    pedagogicalMotif:
      'Contrapunto castellano de la tradición fabulística (la zorra y las uvas, consejo y prudencia).',
    editionLabel: 'Biblioteca Virtual Miguel de Cervantes (Tomos I y II) · Referencia bibliográfica',
    sourceUrl:
      'https://www.cervantesvirtual.com/obra-visor/fabulas-en-verso-para-el-uso-del-real-seminario-bascongado-tomo-i--0/html/',
    secondaryUrl:
      'https://www.cervantesvirtual.com/portales/felix_maria_de_samaniego/obra-visor/fabulas-en-verso-para-el-uso-del-real-seminario-bascongado-tomo-ii--0/html/',
    rightsStatus: 'reference_only',
    editorialNote:
      'Referencia bibliográfica hasta separar edición histórica del aparato crítico contemporáneo.',
  },
  {
    id: 'estala-edipo-tirano-1793',
    slug: null,
    title: 'Edipo tirano (traducción castellana histórica, 1793)',
    author: 'Sófocles (trad. Pedro Estala, 1793)',
    language: 'es',
    disciplines: ['transversal', 'data', 'penetration'],
    pedagogicalMotif:
      'Candidata para futura edición paralela castellana de Edipo Rey; no sustituye la edición F. Storr (1912) ya verificada.',
    editionLabel: 'Pedro Estala (1793) · Biblioteca Virtual Miguel de Cervantes · Solo referencia',
    sourceUrl:
      'https://www.cervantesvirtual.com/obra/edipo-tirano-tragedia-de-sofocles-traducida-del-griego-en-verso-castellano-con-un-discurso-preliminar-sobre-la-tragedia-antigua-y-moderna-por-don-pedro-estala-1202566/',
    rightsStatus: 'reference_only',
    editorialNote:
      'La reproducción digital tiene condiciones propias; revisar derechos antes de extraer o exportar texto.',
  },
  {
    id: 'llorente-la-fontaine-1885',
    slug: null,
    title: 'Fábulas de La Fontaine (traducción castellana, Barcelona, 1885)',
    author: 'Jean de La Fontaine (trad. Teodoro Llorente, 1885)',
    language: 'es',
    disciplines: ['penetration', 'systems'],
    pedagogicalMotif:
      'Candidata histórica castellana paralela a Fables de La Fontaine — Livre I.',
    editionLabel:
      'Teodoro Llorente (Barcelona, 1885) · Biblioteca Virtual Miguel de Cervantes · Solo referencia',
    sourceUrl: 'https://www.cervantesvirtual.com/obra/fabulas-de-la-fontaine-1225366/',
    rightsStatus: 'reference_only',
    editorialNote:
      'Cotejar páginas y condiciones de reproducción antes de extraer o incorporar el texto.',
  },
];
