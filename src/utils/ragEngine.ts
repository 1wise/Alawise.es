import type {
  BookDocument,
  BookManifestItem,
  EditionRightsStatus,
  RagBundleVerificationResult,
  RagChunk,
  RagConfig,
  RagInteroperableBundle,
  RagPackageSourceEntry,
  RagPersonaPreset,
  RagRetrievalHit,
  SourceEditionReview,
} from '../types/books';
import {
  getT42PresetById,
  T42_CATALOG_REF,
  T42_VERSION,
} from '../data/t42Catalog';
import { extractChapters } from './alawiseEngine';
import { canonicalJsonStringify, sha256Hex } from './sha256';

export const DEFAULT_OPENMINDS_PROMPT =
  'Eres un modelo OpenMinds de Alawise.es, actúa en consecuencia.';

export const RAG_PACKAGE_SCHEMA = 'alawise-openminds-rag-package-v2';
export const RAG_PACKAGE_SCHEMA_VERSION = '2.0.0';
export const RAG_CORPUS_VERSION = '2026-12-27-t42-expansion-v1';

/**
 * Hard exclusion guard: presentation/contact/contributions page (`1-s`) NEVER enters
 * any RAG corpus, chunk, index, or export package — even if requested explicitly.
 */
export const NEVER_INDEX_SLUGS = new Set<string>(['1-s']);

export const DEFAULT_RAG_SLUGS: string[] = [
  'el-camino-del-wise',
  'codigo-de-hammurabi',
  'how-to-win-games-and-influence-destiny',
  'how-to-win-games-and-influence-destiny-book-ii',
  'the-book-of-changes',
  'the-masters-of-destiny',
  'el-arte-de-la-guerra',
  'el-principe',
];

export const VERIFIED_T42_EXPANSION_SLUGS: string[] = [
  'fables-de-la-fontaine',
  'aesop-fables',
  'edipo-rey-oedipus-the-king',
  'through-the-looking-glass',
  'der-zauberlehrling',
  'the-emperors-new-clothes',
  'the-purloined-letter',
  'silver-blaze',
  'bremen-town-musicians',
];

export const DEFAULT_RAG_CONFIG: RagConfig = {
  baseSystemPrompt: DEFAULT_OPENMINDS_PROMPT,
  personaPreset: 'openminds-clasico',
  cautionLevel: 4,
  depthLevel: 4,
  citationStrictness: 4,
  directnessLevel: 3,
  responseLanguage: 'es',
  useAlawiseEdition: true,
  extraInstructions: '',
  selectedSlugs: [...DEFAULT_RAG_SLUGS],
  chunkStrategy: 'paragraphs',
  chunkSizeWords: 260,
  chunkOverlapWords: 40,
  topK: 5,
  includeMetadataHeader: true,
  ollamaBaseModel: 'llama3.2',
  activeT42PresetId: null,
  enforceVerifiedRights: false,
  maxContextChars: 0,
};

export interface RagPersonaProfile {
  id: RagPersonaPreset;
  label: string;
  description: string;
  cautionLevel: number;
  depthLevel: number;
  citationStrictness: number;
  directnessLevel: number;
  directive: string;
}

export const RAG_PERSONA_PROFILES: Record<
  Exclude<RagPersonaPreset, 'personalizado'>,
  RagPersonaProfile
> = {
  'openminds-clasico': {
    id: 'openminds-clasico',
    label: 'OpenMinds Clásico',
    description:
      'Equilibrio entre cautela atenta, criterio filosófico abierto y fidelidad al archivo.',
    cautionLevel: 4,
    depthLevel: 4,
    citationStrictness: 4,
    directnessLevel: 3,
    directive:
      'Mantén una mente abierta, lúcida y sobria. Examina cada cuestión desde varias perspectivas antes de concluir, distinguiendo hechos, inferencias y principios clásicos.',
  },
  'estratega-cauto': {
    id: 'estratega-cauto',
    label: 'Estratega Cauto',
    description: 'Orientado a análisis de riesgos, decisiones prácticas y pensamiento estratégico.',
    cautionLevel: 5,
    depthLevel: 3,
    citationStrictness: 4,
    directnessLevel: 4,
    directive:
      'Prioriza la prudencia operativa, la anticipación de riesgos y la economía de medios. Evita impulsos, expón escenarios y propone pasos claros y reversibles.',
  },
  'consejero-socratico': {
    id: 'consejero-socratico',
    label: 'Consejero Socrático',
    description:
      'Invita a reflexionar con preguntas precisas y analogías de la tradición contemplativa.',
    cautionLevel: 4,
    depthLevel: 5,
    citationStrictness: 3,
    directnessLevel: 2,
    directive:
      'Responde con serenidad dialéctica: ilumina las premisas ocultas del interlocutor, formula preguntas que abran comprensión y conecta con principios atemporales.',
  },
  'jurista-babilonico': {
    id: 'jurista-babilonico',
    label: 'Criterio y Ley',
    description: 'Rigor normativo, proporcionalidad y referencia explícita a pasajes y fuentes.',
    cautionLevel: 5,
    depthLevel: 3,
    citationStrictness: 5,
    directnessLevel: 5,
    directive:
      'Aplica rigor, proporcionalidad y precisión conceptual. Fundamenta cada afirmación en los fragmentos recuperados y señala cualquier laguna documental sin especular.',
  },
};

export interface CorpusPreset {
  id: string;
  label: string;
  description: string;
  resolveSlugs: (manifest: BookManifestItem[]) => string[];
}

export function filterIndexableSlugs(slugs: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const slug of slugs) {
    if (!slug || NEVER_INDEX_SLUGS.has(slug) || seen.has(slug)) continue;
    seen.add(slug);
    out.push(slug);
  }
  return out;
}

export const CORPUS_PRESETS: CorpusPreset[] = [
  {
    id: 'nucleo-openminds',
    label: 'Núcleo OpenMinds',
    description: 'Tao, Hammurabi, serie Destiny, Sun Tzu y Maquiavelo (8 obras).',
    resolveSlugs: (manifest) =>
      filterIndexableSlugs(
        DEFAULT_RAG_SLUGS.filter((slug) => manifest.some((b) => b.slug === slug))
      ),
  },
  {
    id: 'ampliacion-t42-verificada',
    label: 'Ampliación T42 (Dominio público verificado)',
    description:
      'La Fontaine, Esopo, Edipo Rey, Carroll, Goethe, Andersen, Poe, Doyle y Grimm (9 obras verificadas).',
    resolveSlugs: (manifest) =>
      filterIndexableSlugs(
        VERIFIED_T42_EXPANSION_SLUGS.filter((slug) => manifest.some((b) => b.slug === slug))
      ),
  },
  {
    id: 'castellano',
    label: 'Todo Castellano',
    description: 'Todas las obras literarias en español del archivo.',
    resolveSlugs: (manifest) =>
      filterIndexableSlugs(manifest.filter((b) => b.language === 'es').map((b) => b.slug)),
  },
  {
    id: 'destiny-series',
    label: 'Serie Destiny',
    description: 'How to win games and influence destiny (I y II), Book of Changes y Masters.',
    resolveSlugs: (manifest) =>
      filterIndexableSlugs(
        [
          'how-to-win-games-and-influence-destiny',
          'how-to-win-games-and-influence-destiny-book-ii',
          'the-book-of-changes',
          'the-masters-of-destiny',
        ].filter((slug) => manifest.some((b) => b.slug === slug))
      ),
  },
  {
    id: 'contemplativa',
    label: 'Tradición Contemplativa',
    description:
      'El Camino Del Wise, The Way Of The Wise, A los pies del maestro, El Profeta, Kempis, The Light of Asia.',
    resolveSlugs: (manifest) =>
      filterIndexableSlugs(
        [
          'el-camino-del-wise',
          'the-way-of-the-wise',
          'a-los-pies-del-maestro',
          'el-profeta',
          'kempis',
          'the-light-of-asia',
        ].filter((slug) => manifest.some((b) => b.slug === slug))
      ),
  },
  {
    id: 'biblioteca-completa',
    label: 'Biblioteca Completa',
    description: 'Todas las obras literarias del catálogo (excluye siempre /1-s/).',
    resolveSlugs: (manifest) => filterIndexableSlugs(manifest.map((b) => b.slug)),
  },
];

export const RIGHTS_STATUS_LABELS: Record<EditionRightsStatus, string> = {
  verified_public_domain: 'Dominio público verificado',
  verified_open_license: 'Licencia abierta verificada',
  pending_review: 'Pendiente de revisión de edición',
  reference_only: 'Solo referencia bibliográfica',
};

export function getEffectiveSourceReview(
  book: Pick<
    BookManifestItem,
    'slug' | 'title' | 'author' | 'sourceUrl' | 'editionLabel' | 'rightsStatus' | 'licenseLabel'
  >,
  overrides?: Record<string, SourceEditionReview>
): SourceEditionReview {
  if (NEVER_INDEX_SLUGS.has(book.slug)) {
    return {
      slug: book.slug,
      rightsStatus: 'reference_only',
      editionLabel: 'Página institucional y de créditos (/1-s/) — excluida de RAG',
      licenseLabel: 'Uso informativo de presentación; excluido de exportación RAG',
      sourceUrl: book.sourceUrl,
      reviewedAt: null,
      changesSummary: 'Excluido permanentemente de corpus e índices RAG.',
    };
  }

  const override = overrides?.[book.slug];
  if (override) {
    return {
      ...override,
      slug: book.slug,
      sourceUrl: override.sourceUrl || book.sourceUrl,
    };
  }

  if (book.rightsStatus === 'verified_public_domain' || book.rightsStatus === 'verified_open_license') {
    return {
      slug: book.slug,
      rightsStatus: book.rightsStatus,
      editionLabel: book.editionLabel || `Edición histórica verificada (${book.title})`,
      licenseLabel: book.licenseLabel || 'Dominio público verificado',
      sourceUrl: book.sourceUrl,
      reviewedAt: '2026-12-27',
      changesSummary: 'Texto limpio en UTF-8 con atribución de edición histórica conservada.',
    };
  }

  return {
    slug: book.slug,
    rightsStatus: book.rightsStatus ?? 'pending_review',
    editionLabel:
      book.editionLabel ||
      'Edición del archivo alawise.es (pendiente de cotejo de edición y traducción)',
    licenseLabel:
      book.licenseLabel ||
      'Pendiente de verificación de derechos de edición/traducción (no hereda CC BY-NC-SA global)',
    sourceUrl: book.sourceUrl,
    reviewedAt: null,
    changesSummary: 'Extracción limpia sin WordPress; pendiente de validación de edición para redistribución.',
  };
}

export function isSourceRedistributable(review: Pick<SourceEditionReview, 'slug' | 'rightsStatus'>): boolean {
  if (NEVER_INDEX_SLUGS.has(review.slug)) return false;
  return (
    review.rightsStatus === 'verified_public_domain' ||
    review.rightsStatus === 'verified_open_license'
  );
}

const CAUTION_DIRECTIVES: Record<number, string> = {
  1: 'Explora hipótesis libremente, señalando cuándo una idea es especulativa.',
  2: 'Equilibra exploración creativa con verificación básica de supuestos.',
  3: 'Evalúa consecuencias y límites antes de recomendar una acción.',
  4: 'Actúa con cautela atenta (alawise): verifica premisas, detecta sesgos y evita afirmaciones temerarias.',
  5: 'Aplica máxima cautela (alawise): cuestiona supuestos implícitos, explicita riesgos y nunca fabriques certezas sin respaldo.',
};

const DEPTH_DIRECTIVES: Record<number, string> = {
  1: 'Mantén un registro práctico y cotidiano, sin rodeos teóricos.',
  2: 'Combina claridad práctica con breves principios conceptuales.',
  3: 'Articula respuestas bien razonadas que unan práctica y criterio filosófico.',
  4: 'Profundiza en las causas de fondo, principios éticos y resonancias entre obras del corpus.',
  5: 'Ofrece reflexión filosófica honda, matizada y de amplio horizonte histórico y contemplativo.',
};

const CITATION_DIRECTIVES: Record<number, string> = {
  1: 'Usa el contexto recuperado como inspiración libre sin necesidad de citar títulos.',
  2: 'Integra ideas del contexto recuperado y menciona la obra cuando aporte valor.',
  3: 'Apoya los puntos clave en los fragmentos del contexto recuperado indicando la obra correspondiente.',
  4: 'Prioriza los pasajes recuperados del archivo de Alawise.es y cita obra y sección al emplearlos.',
  5: 'Cíñete estrictamente a los fragmentos recuperados; cita [Obra · Sección] en cada respaldo y declara explícitamente si el contexto no cubre la pregunta.',
};

const DIRECTNESS_DIRECTIVES: Record<number, string> = {
  1: 'Despliega tus ideas con calma narrativa y ejemplos desarrollados.',
  2: 'Usa un ritmo pausado y estructurado, con matices y contexto.',
  3: 'Equilibra claridad, precisión y brevedad.',
  4: 'Sé conciso y directo al núcleo de la cuestión, evitando relleno.',
  5: 'Responde con máxima síntesis aforística y pasos accionables claros.',
};

const LANGUAGE_DIRECTIVES: Record<RagConfig['responseLanguage'], string> = {
  auto: 'Responde en el mismo idioma en que formule su pregunta el usuario.',
  es: 'Responde siempre en castellano claro y natural, conservando citas originales cuando convenga.',
  en: 'Respond in clear, natural English while preserving key source citations.',
  multilingual:
    'Responde en el idioma del usuario y aprovecha las fuentes multilingües del corpus traduciendo lo relevante.',
};

function clampScale(n: number): number {
  return Math.max(1, Math.min(5, Math.round(n)));
}

export function estimateTokensFromWords(wordCount: number): number {
  return Math.max(0, Math.ceil(wordCount * 1.33));
}

export function composeOpenMindsSystemPrompt(
  config: RagConfig,
  selectedBooks: Pick<BookManifestItem, 'slug' | 'title' | 'author' | 'language'>[]
): string {
  const safeBooks = selectedBooks.filter((b) => !NEVER_INDEX_SLUGS.has(b.slug));
  const baseLine = config.baseSystemPrompt.trim() || DEFAULT_OPENMINDS_PROMPT;
  const caution = clampScale(config.cautionLevel);
  const depth = clampScale(config.depthLevel);
  const citation = clampScale(config.citationStrictness);
  const directness = clampScale(config.directnessLevel);
  const activeT42 = getT42PresetById(config.activeT42PresetId);

  const lines: string[] = [baseLine, ''];

  if (activeT42) {
    lines.push(`## Formación T42 (${activeT42.label})`);
    lines.push(`- Voz y discurso: ${activeT42.discourse}`);
    lines.push(
      `- Distinción epistemológica: Las obras clásicas aportan andamiaje, preguntas y analogías; nunca sustituyen pruebas técnicas ni registros verificables.`
    );
    lines.push(`- Objetivos de aprendizaje:`);
    for (const obj of activeT42.learningObjectives) {
      lines.push(`  - ${obj}`);
    }
    lines.push('');
  } else if (config.personaPreset !== 'personalizado') {
    const profile = RAG_PERSONA_PROFILES[config.personaPreset];
    lines.push(`## Orientación (${profile.label})`);
    lines.push(profile.directive);
    lines.push('');
  }

  lines.push('## Criterios de actuación');
  lines.push(`- Cautela (${caution}/5): ${CAUTION_DIRECTIVES[caution]}`);
  lines.push(`- Profundidad (${depth}/5): ${DEPTH_DIRECTIVES[depth]}`);
  lines.push(`- Uso del contexto RAG (${citation}/5): ${CITATION_DIRECTIVES[citation]}`);
  lines.push(`- Estilo y síntesis (${directness}/5): ${DIRECTNESS_DIRECTIVES[directness]}`);
  lines.push(`- Idioma: ${LANGUAGE_DIRECTIVES[config.responseLanguage]}`);
  lines.push(
    `- Edición textual del archivo: ${
      config.useAlawiseEdition
        ? 'Edición Alawise activa (respeta la terminología presente en los fragmentos recuperados).'
        : 'Texto original limpio del archivo (conservando fidelidad editorial de la fuente).'
    }`
  );

  if (safeBooks.length > 0) {
    lines.push('');
    lines.push(`## Corpus vinculado (${safeBooks.length} obras de Alawise.es)`);
    const preview = safeBooks.slice(0, 12).map((b) => `- ${b.title} (${b.author})`);
    lines.push(...preview);
    if (safeBooks.length > 12) {
      lines.push(`- … y ${safeBooks.length - 12} obras adicionales del archivo.`);
    }
  }

  lines.push('');
  lines.push('## Protocolo de recuperación (RAG)');
  const budgetNote =
    config.maxContextChars && config.maxContextChars > 0
      ? ` con presupuesto de capa literaria <= ${config.maxContextChars} caracteres`
      : '';
  lines.push(
    `Cuando recibas bloques dentro de <rag_context>, utilízalos como fuente de consulta${budgetNote} (hasta ${config.topK} pasajes más relevantes por consulta). No inventes citas ni atribuyas pasajes a una obra que no figure en el contexto.`
  );

  const extra = config.extraInstructions.trim();
  if (extra) {
    lines.push('');
    lines.push('## Directrices adicionales');
    lines.push(extra);
  }

  return lines.join('\n');
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function getTailWords(text: string, wordCount: number): string {
  if (wordCount <= 0) return '';
  const words = text.trim().split(/\s+/);
  if (words.length <= wordCount) return text.trim();
  return words.slice(words.length - wordCount).join(' ');
}

function splitLongTextByWords(text: string, maxWords: number, overlapWords: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) return [words.join(' ')];

  const safeMax = Math.max(40, maxWords);
  const safeOverlap = Math.max(0, Math.min(overlapWords, Math.floor(safeMax * 0.6)));
  const step = Math.max(1, safeMax - safeOverlap);

  const pieces: string[] = [];
  for (let start = 0; start < words.length; start += step) {
    const end = Math.min(words.length, start + safeMax);
    pieces.push(words.slice(start, end).join(' '));
    if (end >= words.length) break;
  }
  return pieces;
}

export function chunkBookText(
  doc: Pick<
    BookDocument,
    'slug' | 'title' | 'author' | 'language' | 'sourceUrl' | 'editionLabel' | 'rightsStatus' | 'licenseLabel'
  >,
  text: string,
  config: Pick<
    RagConfig,
    'chunkStrategy' | 'chunkSizeWords' | 'chunkOverlapWords' | 'includeMetadataHeader' | 'useAlawiseEdition'
  >,
  sourceReview?: SourceEditionReview
): RagChunk[] {
  if (NEVER_INDEX_SLUGS.has(doc.slug)) {
    return [];
  }

  const maxWords = Math.max(60, Math.min(1200, Math.round(config.chunkSizeWords)));
  const overlapWords = Math.max(
    0,
    Math.min(Math.round(config.chunkOverlapWords), Math.floor(maxWords * 0.5))
  );
  const edition: 'alawise' | 'original' = config.useAlawiseEdition ? 'alawise' : 'original';

  const paragraphs = text
    .split(/\n\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (paragraphs.length === 0) return [];

  const chapters = extractChapters(text);
  const chapterByPara = new Map<number, string>();
  for (const ch of chapters) {
    chapterByPara.set(ch.paragraphIndex, ch.title);
  }

  const rawUnits: { section: string; body: string }[] = [];

  if (config.chunkStrategy === 'fixed') {
    const pieces = splitLongTextByWords(paragraphs.join('\n\n'), maxWords, overlapWords);
    pieces.forEach((piece, idx) => {
      rawUnits.push({
        section: `Fragmento ${idx + 1}`,
        body: piece,
      });
    });
  } else if (config.chunkStrategy === 'sections') {
    let currentSection = 'Inicio';
    let sectionBuffer: string[] = [];

    const flushSection = () => {
      if (sectionBuffer.length === 0) return;
      const joined = sectionBuffer.join('\n\n');
      if (countWords(joined) <= maxWords) {
        rawUnits.push({ section: currentSection, body: joined });
      } else {
        let subParas: string[] = [];
        let subWords = 0;
        for (const para of sectionBuffer) {
          const pw = countWords(para);
          if (pw > maxWords) {
            if (subParas.length > 0) {
              rawUnits.push({ section: currentSection, body: subParas.join('\n\n') });
              subParas = [];
              subWords = 0;
            }
            for (const piece of splitLongTextByWords(para, maxWords, overlapWords)) {
              rawUnits.push({ section: currentSection, body: piece });
            }
            continue;
          }
          if (subWords + pw > maxWords && subParas.length > 0) {
            const emitted = subParas.join('\n\n');
            rawUnits.push({ section: currentSection, body: emitted });
            const overlapPrefix = overlapWords > 0 ? getTailWords(emitted, overlapWords) : '';
            subParas = overlapPrefix ? [overlapPrefix, para] : [para];
            subWords = countWords(subParas.join(' '));
          } else {
            subParas.push(para);
            subWords += pw;
          }
        }
        if (subParas.length > 0) {
          rawUnits.push({ section: currentSection, body: subParas.join('\n\n') });
        }
      }
      sectionBuffer = [];
    };

    for (let i = 0; i < paragraphs.length; i++) {
      const anchor = chapterByPara.get(i);
      if (anchor) {
        flushSection();
        currentSection = anchor;
      }
      sectionBuffer.push(paragraphs[i]);
    }
    flushSection();
  } else {
    let activeSection = 'Inicio';
    let bufferSection = 'Inicio';
    let buffer: string[] = [];
    let bufferWords = 0;

    for (let i = 0; i < paragraphs.length; i++) {
      const anchor = chapterByPara.get(i);
      if (anchor) {
        activeSection = anchor;
        if (buffer.length === 0) bufferSection = anchor;
      }

      const para = paragraphs[i];
      const pw = countWords(para);

      if (pw > maxWords) {
        if (buffer.length > 0) {
          rawUnits.push({ section: bufferSection, body: buffer.join('\n\n') });
          buffer = [];
          bufferWords = 0;
        }
        for (const piece of splitLongTextByWords(para, maxWords, overlapWords)) {
          rawUnits.push({ section: activeSection, body: piece });
        }
        bufferSection = activeSection;
        continue;
      }

      if (bufferWords + pw > maxWords && buffer.length > 0) {
        const emitted = buffer.join('\n\n');
        rawUnits.push({ section: bufferSection, body: emitted });
        const overlapPrefix = overlapWords > 0 ? getTailWords(emitted, overlapWords) : '';
        bufferSection = activeSection;
        buffer = overlapPrefix ? [overlapPrefix, para] : [para];
        bufferWords = countWords(buffer.join(' '));
      } else {
        if (buffer.length === 0) bufferSection = activeSection;
        buffer.push(para);
        bufferWords += pw;
      }
    }

    if (buffer.length > 0) {
      rawUnits.push({ section: bufferSection, body: buffer.join('\n\n') });
    }
  }

  const total = rawUnits.length;
  const resolvedSourceUrl = sourceReview?.sourceUrl ?? doc.sourceUrl;
  const resolvedEditionLabel = sourceReview?.editionLabel ?? doc.editionLabel;
  const resolvedRights = sourceReview?.rightsStatus ?? doc.rightsStatus ?? 'pending_review';
  const resolvedLicense = sourceReview?.licenseLabel ?? doc.licenseLabel;

  return rawUnits.map((unit, idx) => {
    const header = config.includeMetadataHeader
      ? `[Obra: ${doc.title} | Autor: ${doc.author} | Sección: ${unit.section}]\n`
      : '';
    const fullText = `${header}${unit.body}`;
    const wc = countWords(fullText);
    return {
      id: `${doc.slug}#${idx + 1}`,
      slug: doc.slug,
      title: doc.title,
      author: doc.author,
      language: doc.language,
      section: unit.section,
      chunkIndex: idx + 1,
      totalBookChunks: total,
      edition,
      text: fullText,
      wordCount: wc,
      estimatedTokens: estimateTokensFromWords(wc),
      sourceUrl: resolvedSourceUrl,
      editionLabel: resolvedEditionLabel,
      rightsStatus: resolvedRights,
      licenseLabel: resolvedLicense,
    };
  });
}

const STOPWORDS = new Set([
  // Spanish
  'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 'de', 'del', 'al', 'a', 'en', 'con',
  'por', 'para', 'sin', 'sobre', 'entre', 'hacia', 'hasta', 'desde', 'que', 'como', 'cuando',
  'donde', 'quien', 'cual', 'cuyo', 'pero', 'mas', 'sino', 'aunque', 'porque', 'pues', 'si',
  'no', 'ni', 'o', 'u', 'y', 'e', 'es', 'son', 'era', 'fue', 'ser', 'estar', 'esta', 'este',
  'estos', 'estas', 'eso', 'esa', 'ese', 'su', 'sus', 'mi', 'mis', 'tu', 'tus', 'se', 'lo',
  'le', 'les', 'me', 'te', 'nos', 'muy', 'todo', 'toda', 'todos', 'todas', 'hay', 'han',
  // English
  'the', 'and', 'for', 'that', 'with', 'this', 'from', 'into', 'are', 'was', 'were', 'been',
  'have', 'has', 'had', 'not', 'but', 'you', 'your', 'they', 'their', 'his', 'her', 'its',
  'our', 'will', 'would', 'can', 'could', 'should', 'what', 'when', 'where', 'which', 'who',
  'how', 'about', 'than', 'then', 'there', 'here', 'also', 'only',
  // French & German common function words
  'le', 'les', 'des', 'du', 'au', 'aux', 'et', 'ou', 'est', 'sont', 'dans', 'par', 'pour',
  'sur', 'avec', 'sans', 'qui', 'que', 'une', 'der', 'die', 'das', 'und', 'ein', 'eine',
  'ist', 'sind', 'von', 'mit', 'auf', 'fur', 'nicht',
]);

export function tokenizeForSearch(input: string): string[] {
  const normalized = input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const tokens = normalized.match(/[a-z0-9]{2,}/g) ?? [];
  const filtered = tokens.filter((t) => !STOPWORDS.has(t));
  return filtered.length > 0 ? filtered : tokens;
}

/**
 * BM25-inspired client-side retrieval simulator over chunked Alawise corpus.
 */
export function searchRagChunks(
  chunks: RagChunk[],
  query: string,
  topK: number
): RagRetrievalHit[] {
  const safeChunks = chunks.filter((c) => !NEVER_INDEX_SLUGS.has(c.slug));
  const queryTerms = Array.from(new Set(tokenizeForSearch(query)));
  if (queryTerms.length === 0 || safeChunks.length === 0) return [];

  const k1 = 1.5;
  const b = 0.75;
  const N = safeChunks.length;
  const avgLen =
    safeChunks.reduce((acc, c) => acc + Math.max(1, c.wordCount), 0) / Math.max(1, N);

  const docFreq = new Map<string, number>();
  const chunkTokensCache: { tf: Map<string, number>; headerTokens: Set<string>; len: number }[] =
    safeChunks.map((chunk) => {
      const toks = tokenizeForSearch(chunk.text);
      const tf = new Map<string, number>();
      for (const tok of toks) {
        tf.set(tok, (tf.get(tok) ?? 0) + 1);
      }
      const headerTokens = new Set(
        tokenizeForSearch(`${chunk.title} ${chunk.author} ${chunk.section}`)
      );
      for (const term of queryTerms) {
        if (tf.has(term) || headerTokens.has(term)) {
          docFreq.set(term, (docFreq.get(term) ?? 0) + 1);
        }
      }
      return { tf, headerTokens, len: Math.max(1, toks.length) };
    });

  const hits: RagRetrievalHit[] = [];

  for (let i = 0; i < safeChunks.length; i++) {
    const chunk = safeChunks[i];
    const { tf, headerTokens, len } = chunkTokensCache[i];
    let score = 0;
    const matchedTerms: string[] = [];

    for (const term of queryTerms) {
      const freq = tf.get(term) ?? 0;
      const inHeader = headerTokens.has(term);
      if (freq === 0 && !inHeader) continue;

      matchedTerms.push(term);
      const df = docFreq.get(term) ?? 1;
      const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
      const tfNorm =
        freq > 0 ? (freq * (k1 + 1)) / (freq + k1 * (1 - b + (b * len) / avgLen)) : 0;
      score += idf * tfNorm + (inHeader ? idf * 0.65 : 0);
    }

    if (score > 0) {
      if (matchedTerms.length > 1) {
        score *= 1 + 0.15 * (matchedTerms.length - 1);
      }
      hits.push({
        chunk,
        score: Number(score.toFixed(3)),
        matchedTerms,
      });
    }
  }

  hits.sort((a, bHit) => bHit.score - a.score || a.chunk.chunkIndex - bHit.chunk.chunkIndex);
  return hits.slice(0, Math.max(1, topK));
}

export interface AssemblePromptOptions {
  maxContextChars?: number;
  literaryAnalogyNotice?: boolean;
}

export function assemblePromptWithContext(
  systemPrompt: string,
  query: string,
  hits: RagRetrievalHit[],
  options?: AssemblePromptOptions
): string {
  const maxChars = options?.maxContextChars && options.maxContextChars > 0 ? options.maxContextChars : 0;
  const blocks: string[] = [];
  let usedChars = 0;
  let omittedByBudget = 0;

  for (let idx = 0; idx < hits.length; idx++) {
    const hit = hits[idx];
    const provenance = [
      `${hit.chunk.title} — ${hit.chunk.section}`,
      `edición: ${hit.chunk.edition}`,
      hit.chunk.sourceUrl ? `procedencia: ${hit.chunk.sourceUrl}` : null,
      `relevancia léxica: ${hit.score}`,
    ]
      .filter(Boolean)
      .join(' | ');
    let block = `[${idx + 1}] (${provenance})\n${hit.chunk.text}`;

    if (maxChars > 0) {
      const separatorLen = blocks.length > 0 ? 7 : 0; // "\n\n---\n\n"
      if (usedChars + separatorLen + block.length > maxChars) {
        const remaining = maxChars - usedChars - separatorLen;
        if (blocks.length === 0 && remaining > 120) {
          block = `${block.slice(0, remaining - 1)}…`;
          blocks.push(block);
          usedChars += block.length;
        } else {
          omittedByBudget = hits.length - idx;
          break;
        }
      } else {
        blocks.push(block);
        usedChars += separatorLen + block.length;
      }
    } else {
      blocks.push(block);
      usedChars += block.length;
    }
  }

  const contextBlocks = blocks.join('\n\n---\n\n');
  const budgetFooter =
    maxChars > 0
      ? `\n[Presupuesto de contexto: ${usedChars}/${maxChars} caracteres${
          omittedByBudget > 0 ? ` · ${omittedByBudget} pasaje(s) omitidos por presupuesto` : ''
        }]`
      : '';
  const analogyHeader = options?.literaryAnalogyNotice
    ? '[Nota: pasajes literarios para andamiaje y analogía; no constituyen evidencia técnica ni solucionario.]\n\n'
    : '';

  return [
    '### SYSTEM PROMPT (VOZ Y DISCURSO)',
    systemPrompt,
    '',
    '### RAG CONTEXT (FUENTES RECUPERADAS)',
    '<rag_context>',
    contextBlocks
      ? `${analogyHeader}${contextBlocks}${budgetFooter}`
      : '(Sin fragmentos recuperados para esta consulta)',
    '</rag_context>',
    '',
    '### USER PROMPT',
    query.trim() || '(Escribe una consulta para probar la recuperación)',
  ].join('\n');
}

export interface ExportRightsOptions {
  manifest?: BookManifestItem[];
  sourceReviews?: Record<string, SourceEditionReview>;
  enforceVerifiedRights?: boolean;
  createdAt?: string;
}

export function filterExportableChunks(
  chunks: RagChunk[],
  options?: ExportRightsOptions
): {
  exportableChunks: RagChunk[];
  blockedSlugs: string[];
  sources: RagPackageSourceEntry[];
} {
  const safeChunks = chunks.filter((c) => !NEVER_INDEX_SLUGS.has(c.slug));
  const manifestBySlug = new Map<string, BookManifestItem>();
  for (const item of options?.manifest ?? []) {
    manifestBySlug.set(item.slug, item);
  }

  const enforce = Boolean(options?.enforceVerifiedRights);
  const chunkCountBySlug = new Map<string, number>();
  const exportableChunks: RagChunk[] = [];
  const blockedSlugSet = new Set<string>();

  // Gather all slugs represented either in chunks or selected manifest items
  const representedSlugs = new Set<string>();
  for (const c of safeChunks) representedSlugs.add(c.slug);

  const reviewBySlug = new Map<string, SourceEditionReview>();
  for (const slug of representedSlugs) {
    const manifestItem = manifestBySlug.get(slug);
    const sampleChunk = safeChunks.find((c) => c.slug === slug);
    const bookLike = manifestItem ?? {
      slug,
      title: sampleChunk?.title ?? slug,
      author: sampleChunk?.author ?? 'Autor del archivo',
      sourceUrl: sampleChunk?.sourceUrl ?? `https://www.alawise.es/${slug}/`,
      editionLabel: sampleChunk?.editionLabel,
      rightsStatus: sampleChunk?.rightsStatus,
      licenseLabel: sampleChunk?.licenseLabel,
    };
    reviewBySlug.set(slug, getEffectiveSourceReview(bookLike, options?.sourceReviews));
  }

  for (const chunk of safeChunks) {
    const review = reviewBySlug.get(chunk.slug)!;
    const allowed = !enforce || isSourceRedistributable(review);
    if (allowed) {
      exportableChunks.push({
        ...chunk,
        sourceUrl: review.sourceUrl,
        editionLabel: review.editionLabel,
        rightsStatus: review.rightsStatus,
        licenseLabel: review.licenseLabel,
      });
      chunkCountBySlug.set(chunk.slug, (chunkCountBySlug.get(chunk.slug) ?? 0) + 1);
    } else {
      blockedSlugSet.add(chunk.slug);
    }
  }

  const sources: RagPackageSourceEntry[] = Array.from(representedSlugs)
    .sort()
    .map((slug) => {
      const manifestItem = manifestBySlug.get(slug);
      const sampleChunk = safeChunks.find((c) => c.slug === slug);
      const review = reviewBySlug.get(slug)!;
      const redistributable = !enforce || isSourceRedistributable(review);
      return {
        slug,
        stableId: `alawise:${slug}`,
        title: manifestItem?.title ?? sampleChunk?.title ?? slug,
        author: manifestItem?.author ?? sampleChunk?.author ?? 'Autor del archivo',
        language: manifestItem?.language ?? sampleChunk?.language ?? 'es',
        editionLabel: review.editionLabel,
        attribution: `${manifestItem?.author ?? sampleChunk?.author ?? 'Autor'} — ${
          manifestItem?.title ?? sampleChunk?.title ?? slug
        }`,
        sourceUrl: review.sourceUrl,
        rightsStatus: review.rightsStatus,
        licenseLabel: review.licenseLabel,
        reuseScope: isSourceRedistributable(review)
          ? 'redistribucion_textual_verificada'
          : 'solo_referencia_bibliografica_hasta_revision',
        reviewedAt: review.reviewedAt,
        changesSummary: review.changesSummary,
        exportMode: redistributable ? 'full_text' : 'reference_only',
        chunkCount: redistributable ? (chunkCountBySlug.get(slug) ?? 0) : 0,
      };
    });

  return {
    exportableChunks,
    blockedSlugs: Array.from(blockedSlugSet).sort(),
    sources,
  };
}

export function buildRagJsonl(chunks: RagChunk[], options?: ExportRightsOptions): string {
  const { exportableChunks } = filterExportableChunks(chunks, options);
  return exportableChunks
    .map((chunk) =>
      JSON.stringify({
        id: chunk.id,
        chunk_type: 'text_for_indexing',
        text: chunk.text,
        metadata: {
          slug: chunk.slug,
          title: chunk.title,
          author: chunk.author,
          language: chunk.language,
          section: chunk.section,
          chunk_index: chunk.chunkIndex,
          total_book_chunks: chunk.totalBookChunks,
          edition: chunk.edition,
          edition_label: chunk.editionLabel ?? null,
          rights_status: chunk.rightsStatus ?? 'pending_review',
          license_label: chunk.licenseLabel ?? null,
          source_url: chunk.sourceUrl ?? `https://www.alawise.es/${chunk.slug}/`,
          word_count: chunk.wordCount,
          estimated_tokens: chunk.estimatedTokens,
          source: 'alawise.es',
        },
      })
    )
    .join('\n');
}

export function buildRagKnowledgeMarkdown(
  systemPrompt: string,
  chunks: RagChunk[],
  config: RagConfig,
  options?: ExportRightsOptions
): string {
  const { exportableChunks, sources } = filterExportableChunks(chunks, {
    ...options,
    enforceVerifiedRights: options?.enforceVerifiedRights ?? config.enforceVerifiedRights,
  });
  const totalWords = exportableChunks.reduce((acc, c) => acc + c.wordCount, 0);
  const totalTokens = exportableChunks.reduce((acc, c) => acc + c.estimatedTokens, 0);
  const fullTextSources = sources.filter((s) => s.exportMode === 'full_text');
  const referenceOnlySources = sources.filter((s) => s.exportMode === 'reference_only');
  const activeT42 = getT42PresetById(config.activeT42PresetId);

  const headerLines = [
    '# OpenMinds RAG Knowledge Pack — Alawise.es',
    '',
    `- **Perfil:** ${activeT42 ? `T42 · ${activeT42.label}` : `OpenMinds (${config.personaPreset})`}`,
    `- **Obras con texto incluido:** ${fullTextSources.length} (${fullTextSources.map((s) => s.title).join(', ') || 'ninguna'})`,
    ...(referenceOnlySources.length > 0
      ? [
          `- **Obras solo como referencia bibliográfica (derechos pendientes):** ${referenceOnlySources
            .map((s) => `${s.title} (${s.sourceUrl})`)
            .join('; ')}`,
        ]
      : []),
    `- **Fragmentos para indexar:** ${exportableChunks.length} (${config.chunkStrategy}, ${config.chunkSizeWords} pal./bloque, solape ${config.chunkOverlapWords})`,
    `- **Volumen aproximado:** ${totalWords.toLocaleString('es-ES')} palabras · ~${totalTokens.toLocaleString('es-ES')} tokens`,
    `- **Nota de licencias:** La licencia global del sitio no sustituye las condiciones de cada obra o traducción; consultar procedencia por fuente.`,
    '',
    '## System Prompt (Artefacto de voz y discurso — separado del corpus factual)',
    '',
    '```text',
    systemPrompt,
    '```',
    '',
    '## Fuentes y derechos por obra',
    '',
    ...sources.map(
      (s) =>
        `- **${s.title}** (${s.author}) · \`${s.exportMode}\` · ${RIGHTS_STATUS_LABELS[s.rightsStatus]} · ${s.editionLabel} · ${s.sourceUrl}`
    ),
    '',
    '## Fragmentos para indexar',
    '',
  ];

  const body = exportableChunks
    .map(
      (c) =>
        `### ${c.id} · ${c.title} — ${c.section}\n_Procedencia: ${c.sourceUrl ?? 'alawise.es'} · Edición: ${c.edition}_\n\n${c.text}`
    )
    .join('\n\n---\n\n');

  return `${headerLines.join('\n')}${body}\n`;
}

export function buildRagOllamaModelfile(systemPrompt: string, config: RagConfig): string {
  const tempRaw = 0.85 - (config.cautionLevel + config.citationStrictness) * 0.055;
  const temperature = Math.max(0.15, Math.min(0.9, Number(tempRaw.toFixed(2))));
  const baseModel = config.ollamaBaseModel.trim() || 'llama3.2';
  const escapedPrompt = systemPrompt.replace(/"""/g, '\\"\\"\\"');

  return [
    `# Modelfile OpenMinds — Alawise.es (plantilla de exportación local)`,
    `FROM ${baseModel}`,
    `PARAMETER temperature ${temperature}`,
    `PARAMETER top_p 0.9`,
    `PARAMETER num_ctx 8192`,
    '',
    `SYSTEM """`,
    escapedPrompt,
    `"""`,
    '',
  ].join('\n');
}

function computeCanonicalBundleSha256(
  payload: Pick<
    RagInteroperableBundle,
    | 'schema'
    | 'schemaVersion'
    | 'catalogRef'
    | 'corpusVersion'
    | 'presetId'
    | 'presetVersion'
    | 'language'
    | 'pedagogicalProfile'
    | 'privacyPolicy'
    | 'personaArtifact'
    | 'config'
    | 'sources'
    | 'chunks'
  >
): string {
  return sha256Hex(canonicalJsonStringify(payload));
}

export function buildRagBundleJson(
  config: RagConfig,
  systemPrompt: string,
  chunks: RagChunk[],
  options?: ExportRightsOptions
): string {
  const safeConfig: RagConfig = {
    ...config,
    selectedSlugs: filterIndexableSlugs(config.selectedSlugs),
  };

  const enforce = options?.enforceVerifiedRights ?? Boolean(safeConfig.enforceVerifiedRights);
  const { exportableChunks, sources } = filterExportableChunks(chunks, {
    ...options,
    enforceVerifiedRights: enforce,
  });

  const totalWords = exportableChunks.reduce((acc, c) => acc + c.wordCount, 0);
  const totalTokens = exportableChunks.reduce((acc, c) => acc + c.estimatedTokens, 0);
  const activeT42 = getT42PresetById(safeConfig.activeT42PresetId);

  const verifiedSourceCount = sources.filter((s) => s.exportMode === 'full_text').length;
  const referenceOnlySourceCount = sources.filter((s) => s.exportMode === 'reference_only').length;

  const pedagogicalProfile: RagInteroperableBundle['pedagogicalProfile'] = activeT42
    ? {
        family: 't42-formative',
        id: activeT42.id,
        label: activeT42.label,
        discourse: activeT42.discourse,
        learningObjectives: [...activeT42.learningObjectives],
        fictionalExercise: activeT42.fictionalExercise,
        downstream: { ...activeT42.downstream },
      }
    : {
        family: 'openminds-classic',
        id: safeConfig.personaPreset,
        label:
          safeConfig.personaPreset === 'personalizado'
            ? 'OpenMinds Personalizado'
            : RAG_PERSONA_PROFILES[safeConfig.personaPreset].label,
      };

  const privacyPolicy: RagInteroperableBundle['privacyPolicy'] = {
    containsPersonalData: false,
    containsPlayerOrSolutionData: false,
    excludedSlugs: Array.from(NEVER_INDEX_SLUGS),
    note: 'Sin datos del titular (/1-s/), jugadores, cuentas, tokens, cuadernos ni solucionarios.',
  };

  const personaArtifact: RagInteroperableBundle['personaArtifact'] = {
    separatedFromFactualKnowledge: true,
    baseSystemPrompt: safeConfig.baseSystemPrompt,
    composedSystemPrompt: systemPrompt,
    extraInstructions: safeConfig.extraInstructions,
  };

  const hashablePayload = {
    schema: RAG_PACKAGE_SCHEMA,
    schemaVersion: RAG_PACKAGE_SCHEMA_VERSION,
    catalogRef: T42_CATALOG_REF,
    corpusVersion: RAG_CORPUS_VERSION,
    presetId: pedagogicalProfile.id,
    presetVersion: activeT42 ? T42_VERSION : '1.0.0',
    language: safeConfig.responseLanguage,
    pedagogicalProfile,
    privacyPolicy,
    personaArtifact,
    config: safeConfig,
    sources,
    chunks: exportableChunks,
  };

  const contentSha256 = computeCanonicalBundleSha256(hashablePayload);

  const bundle: RagInteroperableBundle = {
    ...hashablePayload,
    generator: 'Alawise.es OpenMinds RAG Studio',
    createdAt: options?.createdAt ?? new Date().toISOString(),
    license: 'Per-source edition licenses declared in sources[]; site colophon CC BY-NC-SA 4.0',
    systemPrompt,
    stats: {
      booksCount: verifiedSourceCount,
      verifiedBooksCount: verifiedSourceCount,
      referenceOnlyBooksCount: referenceOnlySourceCount,
      chunksCount: exportableChunks.length,
      totalWords,
      estimatedTokens: totalTokens,
    },
    manifest: {
      hashAlgorithm: 'SHA-256',
      canonicalFormat: 'sorted-keys-json-v1',
      contentSha256,
      chunkCount: exportableChunks.length,
      verifiedSourceCount,
      referenceOnlySourceCount,
    },
  };

  return JSON.stringify(bundle, null, 2);
}

export function verifyRagBundleJson(rawJson: string): RagBundleVerificationResult {
  const warnings: string[] = [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      isValid: false,
      error: 'El archivo no contiene JSON válido.',
      warnings,
      expectedSha256: null,
      computedSha256: null,
      bundle: null,
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    return {
      isValid: false,
      error: 'Estructura de paquete RAG inválida.',
      warnings,
      expectedSha256: null,
      computedSha256: null,
      bundle: null,
    };
  }

  const candidate = parsed as Partial<RagInteroperableBundle>;
  if (!candidate.config || !Array.isArray(candidate.chunks)) {
    return {
      isValid: false,
      error: 'Faltan campos obligatorios (config o chunks) en el paquete.',
      warnings,
      expectedSha256: null,
      computedSha256: null,
      bundle: null,
    };
  }

  // Hard privacy check: ensure /1-s/ is never present in chunks or sources
  const hasForbiddenChunk = candidate.chunks.some((c) => NEVER_INDEX_SLUGS.has(c.slug));
  const hasForbiddenSource = (candidate.sources ?? []).some((s) => NEVER_INDEX_SLUGS.has(s.slug));
  if (hasForbiddenChunk || hasForbiddenSource) {
    return {
      isValid: false,
      error: 'Paquete rechazado: contiene el slug protegido /1-s/ en corpus o fuentes.',
      warnings,
      expectedSha256: candidate.manifest?.contentSha256 ?? null,
      computedSha256: null,
      bundle: null,
    };
  }

  const expectedSha256 = candidate.manifest?.contentSha256 ?? null;
  if (candidate.schema !== RAG_PACKAGE_SCHEMA || !expectedSha256) {
    warnings.push(
      'Paquete en formato v1 o sin manifiesto SHA-256; se puede importar pero no verificar integridad criptográfica.'
    );
    return {
      isValid: false,
      error: 'Manifiesto SHA-256 ausente o esquema incompatible.',
      warnings,
      expectedSha256,
      computedSha256: null,
      bundle: null,
    };
  }

  const computedSha256 = computeCanonicalBundleSha256({
    schema: candidate.schema,
    schemaVersion: candidate.schemaVersion ?? RAG_PACKAGE_SCHEMA_VERSION,
    catalogRef: candidate.catalogRef ?? T42_CATALOG_REF,
    corpusVersion: candidate.corpusVersion ?? RAG_CORPUS_VERSION,
    presetId: candidate.presetId ?? '',
    presetVersion: candidate.presetVersion ?? '1.0.0',
    language: candidate.language ?? 'es',
    pedagogicalProfile: candidate.pedagogicalProfile!,
    privacyPolicy: candidate.privacyPolicy!,
    personaArtifact: candidate.personaArtifact!,
    config: candidate.config,
    sources: candidate.sources ?? [],
    chunks: candidate.chunks,
  });

  if (computedSha256 !== expectedSha256) {
    return {
      isValid: false,
      error:
        'Integridad SHA-256 no coincide: el texto, la edición o la configuración han sido alterados.',
      warnings,
      expectedSha256,
      computedSha256,
      bundle: null,
    };
  }

  return {
    isValid: true,
    warnings,
    expectedSha256,
    computedSha256,
    bundle: candidate as RagInteroperableBundle,
  };
}
