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
export const DESTINY_RIGHTS_HOLD = [
  'how-to-win-games-and-influence-destiny',
  'how-to-win-games-and-influence-destiny-book-ii',
  'the-book-of-changes',
  'the-masters-of-destiny',
] as const;
export const NEVER_INDEX_SLUGS = new Set<string>(['1-s', ...DESTINY_RIGHTS_HOLD]);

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
const COMBINING_MARK_RE = /^\p{M}/u;
const UNICODE_TOKEN_FALLBACK_RE = /[\p{L}\p{N}]+/gu;
const UTF8_ENCODER = new TextEncoder();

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

interface WordSpan {
  start: number;
  end: number;
}

interface ParagraphSpan {
  /** 1-based paragraph number */
  paraNumber: number;
  /** 0-based paragraph index matching extractChapters() */
  paraIndex0: number;
  /** Exact UTF-16 start/end into original text (trimmed of outer newlines only, never internal whitespace) */
  start: number;
  end: number;
  wordCount: number;
}

/**
 * Ensures an offset never cuts inside a UTF-16 surrogate pair or before a combining mark.
 */
function snapToSafeUnicodeBoundary(text: string, offset: number, direction: 'start' | 'end'): number {
  let pos = Math.max(0, Math.min(text.length, offset));
  if (pos === 0 || pos === text.length) return pos;

  // Never land on a low surrogate (0xDC00..0xDFFF)
  const code = text.charCodeAt(pos);
  if (code >= 0xdc00 && code <= 0xdfff) {
    pos = direction === 'start' ? Math.max(0, pos - 1) : Math.min(text.length, pos + 1);
  }

  // Never cut right before a combining mark (\p{M})
  while (pos > 0 && pos < text.length && COMBINING_MARK_RE.test(text.slice(pos, pos + 2))) {
    pos = direction === 'start' ? pos - 1 : pos + 1;
  }

  return pos;
}

/**
 * Finds exact non-whitespace token spans [start, end) directly in a slice of the original text,
 * preserving every space, double space, tab, newline, and decomposed Unicode sequence untouched.
 */
function findWordSpansInRange(text: string, rangeStart: number, rangeEnd: number): WordSpan[] {
  const spans: WordSpan[] = [];
  const re = /\S+/g;
  re.lastIndex = rangeStart;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m.index >= rangeEnd) break;
    const wStart = m.index;
    const wEnd = Math.min(rangeEnd, m.index + m[0].length);
    if (wEnd > wStart) {
      spans.push({ start: wStart, end: wEnd });
    }
  }
  return spans;
}

/**
 * Segments original text into paragraph spans split by blank lines (`\n\n+`), keeping exact
 * UTF-16 offsets into `text` without altering any internal spaces, tabs, or single line breaks.
 */
function findParagraphSpans(text: string): ParagraphSpan[] {
  const spans: ParagraphSpan[] = [];
  const sepRe = /\n\n+/g;
  let cursor = 0;
  let paraIndex0 = 0;

  const pushSegment = (segStart: number, segEnd: number) => {
    // Only skip leading/trailing pure-blank boundaries if the segment is completely empty
    const raw = text.slice(segStart, segEnd);
    if (!/\S/.test(raw)) return;
    // Trim leading/trailing newline characters only, preserving significant leading/trailing spaces/tabs
    let s = segStart;
    let e = segEnd;
    while (s < e && text[s] === '\n') s++;
    while (e > s && text[e - 1] === '\n') e--;
    if (!/\S/.test(text.slice(s, e))) return;

    const words = findWordSpansInRange(text, s, e);
    if (words.length === 0) return;

    spans.push({
      paraNumber: paraIndex0 + 1,
      paraIndex0,
      start: snapToSafeUnicodeBoundary(text, s, 'start'),
      end: snapToSafeUnicodeBoundary(text, e, 'end'),
      wordCount: words.length,
    });
    paraIndex0++;
  };

  let match: RegExpExecArray | null;
  while ((match = sepRe.exec(text)) !== null) {
    pushSegment(cursor, match.index);
    cursor = match.index + match[0].length;
  }
  pushSegment(cursor, text.length);

  return spans;
}

/**
 * Splits a contiguous `[rangeStart, rangeEnd)` range in `text` into contiguous word-bounded
 * sub-ranges `[start, end)` with contiguous backward overlap directly inside `text`.
 * Never joins words with `' '` or reconstructs text!
 */
function splitRangeByWordsContiguous(
  text: string,
  rangeStart: number,
  rangeEnd: number,
  maxWords: number,
  overlapWords: number
): { start: number; end: number; wordCount: number }[] {
  const words = findWordSpansInRange(text, rangeStart, rangeEnd);
  if (words.length === 0) return [];
  if (words.length <= maxWords) {
    return [{ start: rangeStart, end: rangeEnd, wordCount: words.length }];
  }

  const safeMax = Math.max(20, maxWords);
  const safeOverlap = Math.max(0, Math.min(overlapWords, Math.floor(safeMax * 0.5)));
  const step = Math.max(1, safeMax - safeOverlap);

  const ranges: { start: number; end: number; wordCount: number }[] = [];
  for (let i = 0; i < words.length; i += step) {
    const endIdx = Math.min(words.length - 1, i + safeMax - 1);
    const start = i === 0 ? rangeStart : snapToSafeUnicodeBoundary(text, words[i].start, 'start');
    const end =
      endIdx === words.length - 1
        ? rangeEnd
        : snapToSafeUnicodeBoundary(text, words[endIdx].end, 'end');
    ranges.push({
      start,
      end,
      wordCount: endIdx - i + 1,
    });
    if (endIdx >= words.length - 1) break;
  }
  return ranges;
}

/**
 * Computes the contiguous backward start offset for an overlap of `overlapWords` ending at `prevEnd`,
 * bounded below by `minStart`, directly inside `text`.
 */
function findContiguousOverlapStart(
  text: string,
  minStart: number,
  prevEnd: number,
  overlapWords: number
): number | null {
  if (overlapWords <= 0 || prevEnd <= minStart) return null;
  const words = findWordSpansInRange(text, minStart, prevEnd);
  if (words.length === 0) return null;
  const idx = Math.max(0, words.length - overlapWords);
  return snapToSafeUnicodeBoundary(text, words[idx].start, 'start');
}

function formatParagraphLocator(section: string, startPara: number, endPara: number): string {
  const range =
    startPara === endPara ? `párrafo ${startPara}` : `párrafos ${startPara}–${endPara}`;
  if (!section || section === 'Inicio') return range;
  return `${section} · ${range}`;
}

/**
 * Computes exact UTF-8 byte offsets corresponding to `[startUtf16, endUtf16)` in `text`.
 */
function computeUtf8ByteOffsets(
  text: string,
  startUtf16: number,
  endUtf16: number
): { startByte: number; endByte: number } {
  const prefixBytes = UTF8_ENCODER.encode(text.slice(0, startUtf16)).byteLength;
  const sliceBytes = UTF8_ENCODER.encode(text.slice(startUtf16, endUtf16)).byteLength;
  return {
    startByte: prefixBytes,
    endByte: prefixBytes + sliceBytes,
  };
}

/**
 * Splits a book into deterministic, byte-faithful chunks backed by exact contiguous ranges
 * `[startOffset, endOffset)` directly in the original UTF-8 text:
 * - NEVER reconstructs text with `split(/\s+/).join(' ')`
 * - Preserves double spaces, tabs, newlines, and decomposed Unicode sequences verbatim
 * - Keeps presentation headers strictly separate from canonical `text` and `textSha256`
 * - Computes exact UTF-16 code-unit offsets and UTF-8 byte offsets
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

  const maxWords = Math.max(20, Math.min(1200, Math.round(config.chunkSizeWords)));
  const overlapWords = Math.max(
    0,
    Math.min(Math.round(config.chunkOverlapWords), Math.floor(maxWords * 0.5))
  );
  const edition: 'alawise' | 'original' = config.useAlawiseEdition ? 'alawise' : 'original';

  const paragraphs = findParagraphSpans(text);
  if (paragraphs.length === 0) return [];

  const chapters = extractChapters(text);
  const chapterByPara = new Map<number, string>();
  for (const ch of chapters) {
    chapterByPara.set(ch.paragraphIndex, ch.title);
  }

  const rawUnits: {
    section: string;
    locator: string;
    startOffset: number;
    endOffset: number;
  }[] = [];

  if (config.chunkStrategy === 'fixed') {
    const fullStart = paragraphs[0].start;
    const fullEnd = paragraphs[paragraphs.length - 1].end;
    const ranges = splitRangeByWordsContiguous(text, fullStart, fullEnd, maxWords, overlapWords);
    ranges.forEach((r, idx) => {
      rawUnits.push({
        section: `Fragmento ${idx + 1}`,
        locator: `fragmento ${idx + 1} de ${ranges.length}`,
        startOffset: r.start,
        endOffset: r.end,
      });
    });
  } else if (config.chunkStrategy === 'sections') {
    let currentSection = 'Inicio';
    let sectionBuffer: ParagraphSpan[] = [];

    const flushSection = () => {
      if (sectionBuffer.length === 0) return;
      const sectionStart = sectionBuffer[0].start;
      const sectionEnd = sectionBuffer[sectionBuffer.length - 1].end;
      const totalSectionWords = sectionBuffer.reduce((acc, p) => acc + p.wordCount, 0);

      if (totalSectionWords <= maxWords) {
        rawUnits.push({
          section: currentSection,
          locator: formatParagraphLocator(
            currentSection,
            sectionBuffer[0].paraNumber,
            sectionBuffer[sectionBuffer.length - 1].paraNumber
          ),
          startOffset: sectionStart,
          endOffset: sectionEnd,
        });
      } else {
        let group: ParagraphSpan[] = [];
        let groupWords = 0;
        let overlapStart: number | null = null;

        const emitGroup = () => {
          if (group.length === 0) return;
          const start = overlapStart !== null ? overlapStart : group[0].start;
          const end = group[group.length - 1].end;
          rawUnits.push({
            section: currentSection,
            locator: formatParagraphLocator(
              currentSection,
              group[0].paraNumber,
              group[group.length - 1].paraNumber
            ),
            startOffset: start,
            endOffset: end,
          });
          overlapStart = findContiguousOverlapStart(text, start, end, overlapWords);
          group = [];
          groupWords = 0;
        };

        for (const para of sectionBuffer) {
          if (para.wordCount > maxWords) {
            emitGroup();
            overlapStart = null;
            const subRanges = splitRangeByWordsContiguous(
              text,
              para.start,
              para.end,
              maxWords,
              overlapWords
            );
            subRanges.forEach((sr, partIdx) => {
              rawUnits.push({
                section: currentSection,
                locator:
                  subRanges.length > 1
                    ? `${formatParagraphLocator(currentSection, para.paraNumber, para.paraNumber)} (parte ${partIdx + 1}/${subRanges.length})`
                    : formatParagraphLocator(currentSection, para.paraNumber, para.paraNumber),
                startOffset: sr.start,
                endOffset: sr.end,
              });
            });
            continue;
          }

          const overlapWordEstimate = overlapStart !== null ? overlapWords : 0;
          if (overlapWordEstimate + groupWords + para.wordCount > maxWords && group.length > 0) {
            emitGroup();
          }
          group.push(para);
          groupWords += para.wordCount;
        }
        emitGroup();
      }
      sectionBuffer = [];
    };

    for (const para of paragraphs) {
      const anchor = chapterByPara.get(para.paraIndex0);
      if (anchor) {
        flushSection();
        currentSection = anchor;
      }
      sectionBuffer.push(para);
    }
    flushSection();
  } else {
    let activeSection = 'Inicio';
    let bufferSection = 'Inicio';
    let buffer: ParagraphSpan[] = [];
    let bufferWords = 0;
    let overlapStart: number | null = null;

    const emitBuffer = () => {
      if (buffer.length === 0) return;
      const start = overlapStart !== null ? overlapStart : buffer[0].start;
      const end = buffer[buffer.length - 1].end;
      rawUnits.push({
        section: bufferSection,
        locator: formatParagraphLocator(
          bufferSection,
          buffer[0].paraNumber,
          buffer[buffer.length - 1].paraNumber
        ),
        startOffset: start,
        endOffset: end,
      });
      overlapStart = findContiguousOverlapStart(text, start, end, overlapWords);
      buffer = [];
      bufferWords = 0;
    };

    for (const para of paragraphs) {
      const anchor = chapterByPara.get(para.paraIndex0);
      if (anchor) {
        activeSection = anchor;
        if (buffer.length === 0) bufferSection = anchor;
      }

      if (para.wordCount > maxWords) {
        emitBuffer();
        overlapStart = null;
        const subRanges = splitRangeByWordsContiguous(
          text,
          para.start,
          para.end,
          maxWords,
          overlapWords
        );
        subRanges.forEach((sr, partIdx) => {
          rawUnits.push({
            section: activeSection,
            locator:
              subRanges.length > 1
                ? `${formatParagraphLocator(activeSection, para.paraNumber, para.paraNumber)} (parte ${partIdx + 1}/${subRanges.length})`
                : formatParagraphLocator(activeSection, para.paraNumber, para.paraNumber),
            startOffset: sr.start,
            endOffset: sr.end,
          });
        });
        bufferSection = activeSection;
        continue;
      }

      const overlapWordEstimate = overlapStart !== null ? overlapWords : 0;
      if (overlapWordEstimate + bufferWords + para.wordCount > maxWords && buffer.length > 0) {
        emitBuffer();
        bufferSection = activeSection;
      } else if (buffer.length === 0) {
        bufferSection = activeSection;
      }

      buffer.push(para);
      bufferWords += para.wordCount;
    }

    emitBuffer();
  }

  const total = rawUnits.length;
  const resolvedSourceUrl = sourceReview?.sourceUrl ?? doc.sourceUrl;
  const resolvedEditionLabel = sourceReview?.editionLabel ?? doc.editionLabel;
  const resolvedRights = sourceReview?.rightsStatus ?? doc.rightsStatus ?? 'pending_review';
  const resolvedLicense = sourceReview?.licenseLabel ?? doc.licenseLabel;

  return rawUnits.map((unit, idx) => {
    const startOffset = snapToSafeUnicodeBoundary(text, unit.startOffset, 'start');
    const endOffset = snapToSafeUnicodeBoundary(text, unit.endOffset, 'end');
    const canonicalText = text.slice(startOffset, endOffset);
    const { startByte, endByte } = computeUtf8ByteOffsets(text, startOffset, endOffset);
    const wc = countWords(canonicalText);
    const presentationHeader = config.includeMetadataHeader
      ? `[Obra: ${doc.title} | Autor: ${doc.author} | Sección: ${unit.section}]`
      : undefined;

    return {
      id: `${doc.slug}#${idx + 1}`,
      slug: doc.slug,
      title: doc.title,
      author: doc.author,
      language: doc.language,
      section: unit.section,
      locator: unit.locator,
      startOffset,
      endOffset,
      startByte,
      endByte,
      chunkIndex: idx + 1,
      totalBookChunks: total,
      edition,
      text: canonicalText,
      presentationHeader,
      textSha256: sha256Hex(canonicalText),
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
      editionLabel: book.slug === '1-s' ? 'Página institucional y de créditos (/1-s/) — excluida de RAG' : 'Serie Destiny — edición AlaWise, derechos pendientes de autorización de uso en RAG',
      licenseLabel: book.slug === '1-s' ? 'Uso informativo de presentación; excluido de exportación RAG' : 'Obra sujeta a derechos; no autorizada para el corpus RAG',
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
