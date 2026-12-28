import type {
  BookDocument,
  BookManifestItem,
  EditionRightsStatus,
  RagChunk,
  RagConfig,
  RagRetrievalHit,
  SourceEditionReview,
} from '../types/books';
import { extractChapters } from './alawiseEngine';
import { sha256Hex } from './sha256';

/**
 * Hard exclusion guard: presentation/contact/contributions page (`1-s`) NEVER enters
 * any RAG corpus, chunk, index, API response, or export package — even if requested explicitly.
 */
export const NEVER_INDEX_SLUGS = new Set<string>(['1-s']);

/**
 * Compact multilingual function-word list (normalized search forms only).
 * Used exclusively to down-prioritize high-frequency glue words when other terms exist;
 * if every query token is a stopword, all tokens are kept so searches never collapse to empty.
 */
const STOPWORDS = new Set([
  // Spanish
  'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 'de', 'del', 'al', 'en', 'con',
  'por', 'para', 'sin', 'sobre', 'entre', 'hacia', 'hasta', 'desde', 'que', 'como', 'cuando',
  'donde', 'quien', 'cual', 'cuyo', 'pero', 'mas', 'sino', 'aunque', 'porque', 'pues', 'si',
  'no', 'ni', 'es', 'son', 'era', 'fue', 'ser', 'estar', 'esta', 'este',
  'estos', 'estas', 'eso', 'esa', 'ese', 'su', 'sus', 'mi', 'mis', 'tu', 'tus', 'se', 'lo',
  'le', 'les', 'me', 'te', 'nos', 'muy', 'todo', 'toda', 'todos', 'todas', 'hay', 'han',
  // English
  'the', 'and', 'for', 'that', 'with', 'this', 'from', 'into', 'are', 'was', 'were', 'been',
  'have', 'has', 'had', 'not', 'but', 'you', 'your', 'they', 'their', 'his', 'her', 'its',
  'our', 'will', 'would', 'can', 'could', 'should', 'what', 'when', 'where', 'which', 'who',
  'how', 'about', 'than', 'then', 'there', 'here', 'also', 'only',
  // French, Italian & German common function words
  'le', 'des', 'du', 'au', 'aux', 'et', 'ou', 'est', 'sont', 'dans', 'par', 'pour',
  'sur', 'avec', 'sans', 'qui', 'une', 'der', 'die', 'das', 'und', 'ein', 'eine',
  'ist', 'sind', 'von', 'mit', 'auf', 'fur', 'nicht', 'il', 'gli', 'degli', 'della', 'dello',
  // Greek common function words (normalized monotonic lowercase without diacritics)
  'και', 'του', 'της', 'των', 'τον', 'την', 'τοις', 'ταις', 'τους', 'τας', 'απο', 'επι',
  'μετα', 'παρα', 'προς', 'υπο', 'δια', 'ειναι', 'αλλα', 'γαρ', 'μεν', 'ουν',
  // Russian / Cyrillic common function words
  'не', 'на', 'по', 'из', 'за', 'от', 'до', 'но', 'да', 'или', 'как', 'что', 'это', 'для', 'при',
]);

const HAN_OR_KANA_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
const WORD_CHAR_RE = /[\p{L}\p{N}]/u;
const UNICODE_TOKEN_FALLBACK_RE = /[\p{L}\p{N}]+/gu;

type WordSegmenterLike = {
  segment(input: string): Iterable<{ segment: string; isWordLike?: boolean }>;
};

let cachedSegmenter: WordSegmenterLike | null | undefined;

function getWordSegmenter(): WordSegmenterLike | null {
  if (cachedSegmenter !== undefined) return cachedSegmenter;
  try {
    const IntlWithSeg = Intl as unknown as {
      Segmenter?: new (
        locales?: string | string[],
        options?: { granularity: 'grapheme' | 'word' | 'sentence' }
      ) => WordSegmenterLike;
    };
    if (typeof IntlWithSeg.Segmenter === 'function') {
      cachedSegmenter = new IntlWithSeg.Segmenter('und', { granularity: 'word' });
      return cachedSegmenter;
    }
  } catch {
    // Fallback to Unicode property regex below
  }
  cachedSegmenter = null;
  return null;
}

/**
 * Normalizes a SEARCH-ONLY copy of text via Unicode:
 * - NFKC + lowercasing + NFD decomposition + stripping combining marks (\p{M})
 * - Canonicalizes Greek final sigma (ς -> σ) so monotonic/polytonic Greek forms match
 * - NEVER mutates or converts original quoted text to ASCII
 */
export function normalizeForUnicodeSearch(input: string): string {
  if (!input) return '';
  return input
    .normalize('NFKC')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/\u03C2/g, '\u03C3') // Greek final sigma ς -> σ
    .normalize('NFC');
}

/**
 * Unicode-aware tokenizer shared identically by the browser studio and backend API.
 * Uses Intl.Segmenter (word granularity) when available, with a Unicode property fallback.
 * Supports Spanish (accented/unaccented), monotonic & polytonic Greek, Cyrillic, Arabic,
 * Hebrew, Devanagari, and CJK scripts without dropping non-Latin queries.
 */
export function tokenizeForSearch(input: string): string[] {
  const normalized = normalizeForUnicodeSearch(input);
  if (!normalized) return [];

  const rawTokens: string[] = [];
  const segmenter = getWordSegmenter();

  if (segmenter) {
    for (const part of segmenter.segment(normalized)) {
      if (part.isWordLike === false) continue;
      const seg = part.segment.trim();
      if (!seg || !WORD_CHAR_RE.test(seg)) continue;

      if (HAN_OR_KANA_RE.test(seg)) {
        // Keep CJK / Kana segments (even 1-character ideographs) and also emit single Han chars
        // for multi-char compounds when needed so both compound and character queries match.
        rawTokens.push(seg);
        const chars = Array.from(seg);
        if (chars.length > 1) {
          for (const ch of chars) {
            if (HAN_OR_KANA_RE.test(ch)) rawTokens.push(ch);
          }
        }
      } else if (seg.length >= 2) {
        rawTokens.push(seg);
      }
    }
  } else {
    const matches = normalized.match(UNICODE_TOKEN_FALLBACK_RE) ?? [];
    for (const seg of matches) {
      if (HAN_OR_KANA_RE.test(seg) || seg.length >= 2) {
        rawTokens.push(seg);
      }
    }
  }

  const filtered = rawTokens.filter((t) => !STOPWORDS.has(t));
  return filtered.length > 0 ? filtered : rawTokens;
}

export function estimateTokensFromWords(wordCount: number): number {
  return Math.max(0, Math.ceil(wordCount * 1.33));
}

export function countWords(text: string): number {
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

export function isSourceRedistributable(
  review: Pick<SourceEditionReview, 'slug' | 'rightsStatus'>
): boolean {
  if (NEVER_INDEX_SLUGS.has(review.slug)) return false;
  return (
    review.rightsStatus === 'verified_public_domain' ||
    review.rightsStatus === 'verified_open_license'
  );
}

export interface ChunkableBookInput {
  slug: string;
  title: string;
  author: string;
  language: BookDocument['language'];
  sourceUrl?: string;
  editionLabel?: string;
  rightsStatus?: EditionRightsStatus;
  licenseLabel?: string;
}

export interface ChunkingOptions {
  chunkStrategy: RagConfig['chunkStrategy'];
  chunkSizeWords: number;
  chunkOverlapWords: number;
  includeMetadataHeader: boolean;
  useAlawiseEdition: boolean;
}

function formatParagraphLocator(section: string, startPara: number, endPara: number): string {
  const range =
    startPara === endPara ? `párrafo ${startPara}` : `párrafos ${startPara}–${endPara}`;
  if (!section || section === 'Inicio') return range;
  return `${section} · ${range}`;
}

/**
 * Splits a book into deterministic chunks with real section + paragraph locators and
 * SHA-256 checksums of the exact original UTF-8 text.
 * Shared identically between browser RAG Studio and the backend HTTP RAG service.
 */
export function chunkBookText(
  doc: ChunkableBookInput,
  text: string,
  config: ChunkingOptions,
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

  const rawUnits: {
    section: string;
    locator: string;
    body: string;
  }[] = [];

  if (config.chunkStrategy === 'fixed') {
    const pieces = splitLongTextByWords(paragraphs.join('\n\n'), maxWords, overlapWords);
    pieces.forEach((piece, idx) => {
      rawUnits.push({
        section: `Fragmento ${idx + 1}`,
        locator: `fragmento ${idx + 1} de ${pieces.length}`,
        body: piece,
      });
    });
  } else if (config.chunkStrategy === 'sections') {
    let currentSection = 'Inicio';
    let sectionBuffer: { paraIndex: number; text: string }[] = [];

    const flushSection = () => {
      if (sectionBuffer.length === 0) return;
      const joined = sectionBuffer.map((p) => p.text).join('\n\n');
      const firstIdx = sectionBuffer[0].paraIndex;
      const lastIdx = sectionBuffer[sectionBuffer.length - 1].paraIndex;
      if (countWords(joined) <= maxWords) {
        rawUnits.push({
          section: currentSection,
          locator: formatParagraphLocator(currentSection, firstIdx, lastIdx),
          body: joined,
        });
      } else {
        let subParas: { paraIndex: number; text: string }[] = [];
        let subWords = 0;
        let overlapPrefix = '';

        const emitSub = () => {
          if (subParas.length === 0) return;
          const bodyParts = overlapPrefix
            ? [overlapPrefix, ...subParas.map((p) => p.text)]
            : subParas.map((p) => p.text);
          const emitted = bodyParts.join('\n\n');
          rawUnits.push({
            section: currentSection,
            locator: formatParagraphLocator(
              currentSection,
              subParas[0].paraIndex,
              subParas[subParas.length - 1].paraIndex
            ),
            body: emitted,
          });
          overlapPrefix = overlapWords > 0 ? getTailWords(emitted, overlapWords) : '';
          subParas = [];
          subWords = 0;
        };

        for (const item of sectionBuffer) {
          const pw = countWords(item.text);
          if (pw > maxWords) {
            emitSub();
            overlapPrefix = '';
            const pieces = splitLongTextByWords(item.text, maxWords, overlapWords);
            pieces.forEach((piece, partIdx) => {
              rawUnits.push({
                section: currentSection,
                locator:
                  pieces.length > 1
                    ? `${formatParagraphLocator(currentSection, item.paraIndex, item.paraIndex)} (parte ${partIdx + 1}/${pieces.length})`
                    : formatParagraphLocator(currentSection, item.paraIndex, item.paraIndex),
                body: piece,
              });
            });
            continue;
          }
          const prefixWords = overlapPrefix ? countWords(overlapPrefix) : 0;
          if (prefixWords + subWords + pw > maxWords && subParas.length > 0) {
            emitSub();
          }
          subParas.push(item);
          subWords += pw;
        }
        emitSub();
      }
      sectionBuffer = [];
    };

    for (let i = 0; i < paragraphs.length; i++) {
      const anchor = chapterByPara.get(i);
      if (anchor) {
        flushSection();
        currentSection = anchor;
      }
      sectionBuffer.push({ paraIndex: i + 1, text: paragraphs[i] });
    }
    flushSection();
  } else {
    let activeSection = 'Inicio';
    let bufferSection = 'Inicio';
    let buffer: { paraIndex: number; text: string }[] = [];
    let bufferWords = 0;
    let overlapPrefix = '';

    const emitBuffer = () => {
      if (buffer.length === 0) return;
      const bodyParts = overlapPrefix
        ? [overlapPrefix, ...buffer.map((p) => p.text)]
        : buffer.map((p) => p.text);
      const emitted = bodyParts.join('\n\n');
      rawUnits.push({
        section: bufferSection,
        locator: formatParagraphLocator(
          bufferSection,
          buffer[0].paraIndex,
          buffer[buffer.length - 1].paraIndex
        ),
        body: emitted,
      });
      overlapPrefix = overlapWords > 0 ? getTailWords(emitted, overlapWords) : '';
      buffer = [];
      bufferWords = 0;
    };

    for (let i = 0; i < paragraphs.length; i++) {
      const anchor = chapterByPara.get(i);
      if (anchor) {
        activeSection = anchor;
        if (buffer.length === 0) bufferSection = anchor;
      }

      const para = paragraphs[i];
      const pw = countWords(para);

      if (pw > maxWords) {
        emitBuffer();
        overlapPrefix = '';
        const pieces = splitLongTextByWords(para, maxWords, overlapWords);
        pieces.forEach((piece, partIdx) => {
          rawUnits.push({
            section: activeSection,
            locator:
              pieces.length > 1
                ? `${formatParagraphLocator(activeSection, i + 1, i + 1)} (parte ${partIdx + 1}/${pieces.length})`
                : formatParagraphLocator(activeSection, i + 1, i + 1),
            body: piece,
          });
        });
        bufferSection = activeSection;
        continue;
      }

      const prefixWords = overlapPrefix ? countWords(overlapPrefix) : 0;
      if (prefixWords + bufferWords + pw > maxWords && buffer.length > 0) {
        emitBuffer();
        bufferSection = activeSection;
      } else if (buffer.length === 0) {
        bufferSection = activeSection;
      }

      buffer.push({ paraIndex: i + 1, text: para });
      bufferWords += pw;
    }

    emitBuffer();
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
      locator: unit.locator,
      chunkIndex: idx + 1,
      totalBookChunks: total,
      edition,
      text: fullText,
      textSha256: sha256Hex(fullText),
      wordCount: wc,
      estimatedTokens: estimateTokensFromWords(wc),
      sourceUrl: resolvedSourceUrl,
      editionLabel: resolvedEditionLabel,
      rightsStatus: resolvedRights,
      licenseLabel: resolvedLicense,
    };
  });
}

export interface SearchRagOptions {
  /** Optional explicit language filter (never imposed by default). */
  language?: string;
}

/**
 * Deterministic BM25 lexical retrieval engine shared by the browser studio and backend API.
 * - Never indexes `/1-s/`
 * - Never imposes a default language filter (optional explicit filter only)
 * - Uses Unicode search-only normalization without modifying quoted chunk text
 * - Deterministic tie-breaking: score desc -> slug asc -> chunkIndex asc
 */
export function searchRagChunks(
  chunks: RagChunk[],
  query: string,
  topK: number,
  options?: SearchRagOptions
): RagRetrievalHit[] {
  const languageFilter = options?.language?.trim().toLowerCase() || null;
  const safeChunks = chunks.filter((c) => {
    if (NEVER_INDEX_SLUGS.has(c.slug)) return false;
    if (languageFilter && c.language.toLowerCase() !== languageFilter) return false;
    return true;
  });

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

  hits.sort(
    (a, bHit) =>
      bHit.score - a.score ||
      a.chunk.slug.localeCompare(bHit.chunk.slug) ||
      a.chunk.chunkIndex - bHit.chunk.chunkIndex
  );
  return hits.slice(0, Math.max(1, topK));
}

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

  if (
    book.rightsStatus === 'verified_public_domain' ||
    book.rightsStatus === 'verified_open_license'
  ) {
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
    changesSummary:
      'Extracción limpia sin WordPress; pendiente de validación de edición para redistribución.',
  };
}
