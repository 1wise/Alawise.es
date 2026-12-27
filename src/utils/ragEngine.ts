import type {
  BookDocument,
  BookManifestItem,
  RagChunk,
  RagConfig,
  RagPersonaPreset,
  RagRetrievalHit,
} from '../types/books';
import { extractChapters } from './alawiseEngine';

export const DEFAULT_OPENMINDS_PROMPT =
  'Eres un modelo OpenMinds de Alawise.es, actúa en consecuencia.';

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

export const RAG_PERSONA_PROFILES: Record<Exclude<RagPersonaPreset, 'personalizado'>, RagPersonaProfile> = {
  'openminds-clasico': {
    id: 'openminds-clasico',
    label: 'OpenMinds Clásico',
    description: 'Equilibrio entre cautela atenta, criterio filosófico abierto y fidelidad al archivo.',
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
    description: 'Invita a reflexionar con preguntas precisas y analogías de la tradición contemplativa.',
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

export const CORPUS_PRESETS: CorpusPreset[] = [
  {
    id: 'nucleo-openminds',
    label: 'Núcleo OpenMinds',
    description: 'Tao, Hammurabi, serie Destiny, Sun Tzu y Maquiavelo (8 obras).',
    resolveSlugs: (manifest) =>
      DEFAULT_RAG_SLUGS.filter((slug) => manifest.some((b) => b.slug === slug)),
  },
  {
    id: 'castellano',
    label: 'Todo Castellano',
    description: 'Todas las obras en español del archivo.',
    resolveSlugs: (manifest) =>
      manifest.filter((b) => b.language === 'es' && b.slug !== '1-s').map((b) => b.slug),
  },
  {
    id: 'destiny-series',
    label: 'Serie Destiny',
    description: 'How to win games and influence destiny (I y II), Book of Changes y Masters.',
    resolveSlugs: (manifest) =>
      [
        'how-to-win-games-and-influence-destiny',
        'how-to-win-games-and-influence-destiny-book-ii',
        'the-book-of-changes',
        'the-masters-of-destiny',
      ].filter((slug) => manifest.some((b) => b.slug === slug)),
  },
  {
    id: 'contemplativa',
    label: 'Tradición Contemplativa',
    description: 'El Camino Del Wise, The Way Of The Wise, A los pies del maestro, El Profeta, Kempis, The Light of Asia.',
    resolveSlugs: (manifest) =>
      [
        'el-camino-del-wise',
        'the-way-of-the-wise',
        'a-los-pies-del-maestro',
        'el-profeta',
        'kempis',
        'the-light-of-asia',
      ].filter((slug) => manifest.some((b) => b.slug === slug)),
  },
  {
    id: 'biblioteca-completa',
    label: 'Biblioteca Completa',
    description: 'Los 28 libros literarios completos (excluye créditos).',
    resolveSlugs: (manifest) => manifest.filter((b) => b.slug !== '1-s').map((b) => b.slug),
  },
];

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
    'Responde en el idioma del usuario y aprovecha las fuentes multilingües del corpus (ES, EN, IT, FR, LA) traduciendo lo relevante.',
};

function clampScale(n: number): number {
  return Math.max(1, Math.min(5, Math.round(n)));
}

export function estimateTokensFromWords(wordCount: number): number {
  return Math.max(0, Math.ceil(wordCount * 1.33));
}

export function composeOpenMindsSystemPrompt(
  config: RagConfig,
  selectedBooks: Pick<BookManifestItem, 'title' | 'author' | 'language'>[]
): string {
  const baseLine = config.baseSystemPrompt.trim() || DEFAULT_OPENMINDS_PROMPT;
  const caution = clampScale(config.cautionLevel);
  const depth = clampScale(config.depthLevel);
  const citation = clampScale(config.citationStrictness);
  const directness = clampScale(config.directnessLevel);

  const lines: string[] = [baseLine, ''];

  if (config.personaPreset !== 'personalizado') {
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
        : 'Texto original limpio del archivo.'
    }`
  );

  if (selectedBooks.length > 0) {
    lines.push('');
    lines.push(`## Corpus vinculado (${selectedBooks.length} obras de Alawise.es)`);
    const preview = selectedBooks.slice(0, 12).map((b) => `- ${b.title} (${b.author})`);
    lines.push(...preview);
    if (selectedBooks.length > 12) {
      lines.push(`- … y ${selectedBooks.length - 12} obras adicionales del archivo.`);
    }
  }

  lines.push('');
  lines.push('## Protocolo de recuperación (RAG)');
  lines.push(
    `Cuando recibas bloques dentro de <rag_context>, utilízalos como fuente primaria (hasta ${config.topK} pasajes más relevantes por consulta). No inventes citas ni atribuyas pasajes a una obra que no figure en el contexto.`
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

function splitLongTextByWords(
  text: string,
  maxWords: number,
  overlapWords: number
): string[] {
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
  doc: Pick<BookDocument, 'slug' | 'title' | 'author' | 'language'>,
  text: string,
  config: Pick<
    RagConfig,
    'chunkStrategy' | 'chunkSizeWords' | 'chunkOverlapWords' | 'includeMetadataHeader' | 'useAlawiseEdition'
  >
): RagChunk[] {
  const maxWords = Math.max(60, Math.min(1200, Math.round(config.chunkSizeWords)));
  const overlapWords = Math.max(
    0,
    Math.min(Math.round(config.chunkOverlapWords), Math.floor(maxWords * 0.5))
  );
  const edition: 'alawise' | 'original' = config.useAlawiseEdition ? 'alawise' : 'original';

  const paragraphs = text.split(/\n\n+/).map((p) => p.trim()).filter(Boolean);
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
    // Group paragraphs by detected chapter/law/hymn anchors, then pack or subdivide cleanly
    let currentSection = 'Inicio';
    let sectionBuffer: string[] = [];

    const flushSection = () => {
      if (sectionBuffer.length === 0) return;
      const joined = sectionBuffer.join('\n\n');
      if (countWords(joined) <= maxWords) {
        rawUnits.push({ section: currentSection, body: joined });
      } else {
        // Pack paragraphs inside this section respecting maxWords + overlap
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
    // 'paragraphs' strategy: pack contiguous paragraphs up to maxWords with tail overlap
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
  const queryTerms = Array.from(new Set(tokenizeForSearch(query)));
  if (queryTerms.length === 0 || chunks.length === 0) return [];

  const k1 = 1.5;
  const b = 0.75;
  const N = chunks.length;
  const avgLen =
    chunks.reduce((acc, c) => acc + Math.max(1, c.wordCount), 0) / Math.max(1, N);

  // Compute document frequency per query term
  const docFreq = new Map<string, number>();
  const chunkTokensCache: { tf: Map<string, number>; headerTokens: Set<string>; len: number }[] =
    chunks.map((chunk) => {
      const toks = tokenizeForSearch(chunk.text);
      const tf = new Map<string, number>();
      for (const tok of toks) {
        tf.set(tok, (tf.get(tok) ?? 0) + 1);
      }
      const headerTokens = new Set(tokenizeForSearch(`${chunk.title} ${chunk.author} ${chunk.section}`));
      for (const term of queryTerms) {
        if (tf.has(term) || headerTokens.has(term)) {
          docFreq.set(term, (docFreq.get(term) ?? 0) + 1);
        }
      }
      return { tf, headerTokens, len: Math.max(1, toks.length) };
    });

  const hits: RagRetrievalHit[] = [];

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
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
      // Bonus when multiple distinct query terms co-occur in the same chunk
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

export function assemblePromptWithContext(
  systemPrompt: string,
  query: string,
  hits: RagRetrievalHit[]
): string {
  const contextBlocks = hits
    .map(
      (hit, idx) =>
        `[${idx + 1}] (${hit.chunk.title} — ${hit.chunk.section} | score ${hit.score})\n${hit.chunk.text}`
    )
    .join('\n\n---\n\n');

  return [
    '### SYSTEM PROMPT',
    systemPrompt,
    '',
    '### RAG CONTEXT',
    '<rag_context>',
    contextBlocks || '(Sin fragmentos recuperados para esta consulta)',
    '</rag_context>',
    '',
    '### USER PROMPT',
    query.trim() || '(Escribe una consulta para probar la recuperación)',
  ].join('\n');
}

export function buildRagJsonl(chunks: RagChunk[]): string {
  return chunks
    .map((chunk) =>
      JSON.stringify({
        id: chunk.id,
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
  config: RagConfig
): string {
  const totalWords = chunks.reduce((acc, c) => acc + c.wordCount, 0);
  const totalTokens = chunks.reduce((acc, c) => acc + c.estimatedTokens, 0);
  const uniqueTitles = Array.from(new Set(chunks.map((c) => c.title)));

  const header = [
    '# OpenMinds RAG Knowledge Pack — Alawise.es',
    '',
    `- **Obras incluidas:** ${uniqueTitles.length} (${uniqueTitles.join(', ')})`,
    `- **Fragmentos:** ${chunks.length} (${config.chunkStrategy}, ${config.chunkSizeWords} pal./bloque, solape ${config.chunkOverlapWords})`,
    `- **Volumen aproximado:** ${totalWords.toLocaleString('es-ES')} palabras · ~${totalTokens.toLocaleString('es-ES')} tokens`,
    `- **Licencia:** CopyLeft 2011 · Creative Commons CC BY-NC-SA 4.0`,
    '',
    '## System Prompt',
    '',
    '```text',
    systemPrompt,
    '```',
    '',
    '## Fragmentos del Corpus',
    '',
  ].join('\n');

  const body = chunks
    .map(
      (c) =>
        `### ${c.id} · ${c.title} — ${c.section}\n\n${c.text}`
    )
    .join('\n\n---\n\n');

  return `${header}${body}\n`;
}

export function buildRagOllamaModelfile(
  systemPrompt: string,
  config: RagConfig
): string {
  // Higher caution & citation strictness -> lower temperature for calmer, more grounded replies
  const tempRaw = 0.85 - (config.cautionLevel + config.citationStrictness) * 0.055;
  const temperature = Math.max(0.15, Math.min(0.9, Number(tempRaw.toFixed(2))));
  const baseModel = config.ollamaBaseModel.trim() || 'llama3.2';
  const escapedPrompt = systemPrompt.replace(/"""/g, '\\"\\"\\"');

  return [
    `# Modelfile OpenMinds — Alawise.es`,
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

export function buildRagBundleJson(
  config: RagConfig,
  systemPrompt: string,
  chunks: RagChunk[]
): string {
  const totalWords = chunks.reduce((acc, c) => acc + c.wordCount, 0);
  const totalTokens = chunks.reduce((acc, c) => acc + c.estimatedTokens, 0);
  return JSON.stringify(
    {
      generator: 'Alawise.es OpenMinds RAG Studio',
      createdAt: new Date().toISOString(),
      license: 'CC BY-NC-SA 4.0',
      config,
      systemPrompt,
      stats: {
        booksCount: new Set(chunks.map((c) => c.slug)).size,
        chunksCount: chunks.length,
        totalWords,
        estimatedTokens: totalTokens,
      },
      chunks,
    },
    null,
    2
  );
}
