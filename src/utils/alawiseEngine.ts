import type {
  AlawiseAuditReport,
  AlawiseMatch,
  AlawiseRuleOptions,
  AlawiseTransformResult,
  BookManifestItem,
  ChapterAnchor,
  MatchCategory,
  MatchLanguageGroup,
  SavedBookEdit,
} from '../types/books';

/** Slugs belonging to the "How to win games and influence destiny" series */
export const DESTINY_SERIES_SLUGS = new Set<string>([
  'how-to-win-games-and-influence-destiny',
  'how-to-win-games-and-influence-destiny-book-ii',
  'the-book-of-changes',
  'the-masters-of-destiny',
]);

export const DEFAULT_ALAWISE_RULES: AlawiseRuleOptions = {
  convertSabio: true,
  convertSabiduria: true,
  convertCautela: true,
  convertSimilarTerms: true,
  convertJudges: true,
  convertGodInDestinySeries: true,
  includeMultilingual: true,
  customRules: [],
};

interface RuleDefinition {
  category: MatchCategory;
  languageGroup: MatchLanguageGroup;
  pattern: string;
  target: string;
}

const WORD_CHAR_REGEX = /[\p{L}\p{N}_]/u;

function escapeRegexLiteral(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Preserve the casing signature of a matched word or phrase when substituting target.
 * - ALL CAPS -> UPPERCASE
 * - Initial Capital -> Title Case on first letter
 * - lowercase -> lowercase
 */
export function preserveCase(original: string, target: string): string {
  if (!original) return target;
  const lettersOnly = original.replace(/[^\p{L}]/gu, '');
  if (lettersOnly.length > 1 && lettersOnly === lettersOnly.toUpperCase()) {
    return target.toUpperCase();
  }
  const firstChar = original[0];
  if (firstChar === firstChar.toUpperCase() && firstChar !== firstChar.toLowerCase()) {
    return target.charAt(0).toUpperCase() + target.slice(1).toLowerCase();
  }
  return target.toLowerCase();
}

function buildActiveRuleDefinitions(
  options: AlawiseRuleOptions,
  bookSlug?: string
): RuleDefinition[] {
  const defs: RuleDefinition[] = [];

  // 1. User custom rules first so explicit editorial overrides take precedence
  for (const custom of options.customRules ?? []) {
    const cleaned = custom.pattern.trim();
    const target = custom.replacement.trim();
    if (!cleaned || !target) continue;
    if (custom.bookSlug && bookSlug && custom.bookSlug !== bookSlug) continue;
    if (custom.bookSlug && !bookSlug) continue;
    defs.push({
      category: custom.category,
      languageGroup: 'custom',
      pattern: escapeRegexLiteral(cleaned).replace(/\s+/g, '\\s+'),
      target,
    });
  }

  // 2. Multi-word phrases FIRST (longest-first so "con precaución" / "con sabiduría" don't split awkwardly)
  if (options.convertCautela) {
    defs.push({
      category: 'cautela',
      languageGroup: 'es',
      pattern:
        'con\\s+(?:mucha\\s+|gran\\s+|suma\\s+|extrema\\s+|especial\\s+|toda\\s+)?(?:precauciones|precauci[oó]n|cautelas|cautela)',
      target: 'alawise',
    });
    defs.push({
      category: 'cautela',
      languageGroup: 'es',
      pattern: 'de\\s+(?:manera|modo|forma)\\s+(?:cautelosa|precavida)',
      target: 'alawise',
    });
  }

  if (options.convertSimilarTerms && options.convertCautela) {
    defs.push({
      category: 'cautela',
      languageGroup: 'similar',
      pattern:
        'con\\s+(?:mucha\\s+|gran\\s+|suma\\s+|extrema\\s+|especial\\s+|toda\\s+)?(?:circunspecci[oó]n|prudencia|tiento|mesura|cuidado)',
      target: 'alawise',
    });
    defs.push({
      category: 'cautela',
      languageGroup: 'similar',
      pattern: 'de\\s+(?:manera|modo|forma)\\s+(?:prudente|cuidadosa|sensata|juiciosa|sabia)',
      target: 'alawise',
    });
  }

  if (options.convertSabiduria) {
    defs.push({
      category: 'cautela',
      languageGroup: 'sabiduria',
      pattern: 'con\\s+(?:mucha\\s+|gran\\s+|profunda\\s+)?sabidur[ií]a',
      target: 'alawise',
    });
  }

  if (options.includeMultilingual && options.convertCautela) {
    defs.push({
      category: 'cautela',
      languageGroup: 'multilingual',
      pattern:
        'with\\s+(?:great\\s+|utmost\\s+|due\\s+|all\\s+)?(?:precautions|precaution|caution|prudence|circumspection|care)',
      target: 'alawise',
    });
  }

  if (options.includeMultilingual && options.convertSabiduria) {
    defs.push({
      category: 'cautela',
      languageGroup: 'multilingual',
      pattern: 'with\\s+(?:great\\s+)?wisdom',
      target: 'alawise',
    });
  }

  // 3. "How to win games and influence destiny" series: god -> wise, gods -> wises
  if (
    options.convertGodInDestinySeries &&
    bookSlug &&
    DESTINY_SERIES_SLUGS.has(bookSlug)
  ) {
    defs.push({
      category: 'sabio',
      languageGroup: 'destiny-gods',
      pattern: 'gods',
      target: 'wises',
    });
    defs.push({
      category: 'sabio',
      languageGroup: 'destiny-gods',
      pattern: 'god',
      target: 'wise',
    });
  }

  // 4. Judges -> wise / wises (following Código de Hammurabi)
  if (options.convertJudges) {
    defs.push({
      category: 'sabio',
      languageGroup: 'judges',
      pattern: 'jueces|juezes',
      target: 'wises',
    });
    defs.push({
      category: 'sabio',
      languageGroup: 'judges',
      pattern: 'juez',
      target: 'wise',
    });
    if (options.includeMultilingual) {
      defs.push({
        category: 'sabio',
        languageGroup: 'judges',
        pattern: 'judges',
        target: 'wises',
      });
      defs.push({
        category: 'sabio',
        languageGroup: 'judges',
        pattern: 'judge',
        target: 'wise',
      });
    }
  }

  // 5. Core sabio -> wise / wises / alawise
  if (options.convertSabio) {
    defs.push({
      category: 'cautela',
      languageGroup: 'es',
      pattern: 'sabiamente',
      target: 'alawise',
    });
    defs.push({
      category: 'sabio',
      languageGroup: 'es',
      pattern: 'sabios|sabias',
      target: 'wises',
    });
    defs.push({
      category: 'sabio',
      languageGroup: 'es',
      pattern: 'sabio|sabia',
      target: 'wise',
    });

    if (options.convertSimilarTerms) {
      defs.push({
        category: 'sabio',
        languageGroup: 'similar',
        pattern: 'eruditos|eruditas|sensatos|sensatas|juiciosos|juiciosas|entendidos|entendidas',
        target: 'wises',
      });
      defs.push({
        category: 'sabio',
        languageGroup: 'similar',
        pattern: 'erudito|erudita|sensato|sensata|juicioso|juiciosa|entendido|entendida',
        target: 'wise',
      });
    }

    if (options.includeMultilingual) {
      defs.push({
        category: 'sabio',
        languageGroup: 'multilingual',
        pattern: 'sapientes|saggi|sagge|savie|savi|sages',
        target: 'wises',
      });
      defs.push({
        category: 'sabio',
        languageGroup: 'multilingual',
        pattern: 'sapiens|saggio|saggia|savio|savia|sage',
        target: 'wise',
      });
    }
  }

  // 6. Sabiduría -> ser wise, wisdom -> being wise
  if (options.convertSabiduria) {
    defs.push({
      category: 'sabio',
      languageGroup: 'sabiduria',
      pattern: 'sabidur[ií]a',
      target: 'ser wise',
    });
    if (options.includeMultilingual) {
      defs.push({
        category: 'sabio',
        languageGroup: 'multilingual',
        pattern: 'wisdom',
        target: 'being wise',
      });
    }
  }

  // 7. Cautela, precaución & similar terms -> alawise
  if (options.convertCautela) {
    defs.push({
      category: 'cautela',
      languageGroup: 'es',
      pattern:
        'cautelosamente|cautelosos|cautelosas|cauteloso|cautelosa|cautelas|cautela|cautamente|precavidamente|precauciones|precauci[oó]n|precavidos|precavidas|precavido|precavida',
      target: 'alawise',
    });

    if (options.convertSimilarTerms) {
      defs.push({
        category: 'cautela',
        languageGroup: 'similar',
        pattern:
          'prudentemente|circunspecci[oó]n|circunspectos|circunspectas|circunspecto|circunspecta|prudencia|prudentes|prudente|cuidadosamente',
        target: 'alawise',
      });
    }

    if (options.includeMultilingual) {
      defs.push({
        category: 'cautela',
        languageGroup: 'multilingual',
        pattern:
          'precautionary|precautions|precaution|cautiously|cautious|caution|prudently|prudent|prudence|circumspection|circumspect|carefully|careful|cautelam|cauto|cauta|cauti|caute',
        target: 'alawise',
      });
    }
  }

  return defs;
}

function isWholeWordBoundary(text: string, start: number, end: number): boolean {
  const before = start > 0 ? text[start - 1] : '';
  const after = end < text.length ? text[end] : '';
  return (!before || !WORD_CHAR_REGEX.test(before)) && (!after || !WORD_CHAR_REGEX.test(after));
}

/**
 * Analyze a book or manuscript text and report all references under the active Alawise editorial rules.
 */
export function analyzeAlawiseText(
  text: string,
  options: AlawiseRuleOptions = DEFAULT_ALAWISE_RULES,
  bookSlug?: string
): AlawiseAuditReport {
  const existingWiseCount = (
    text.match(/(?<![\p{L}\p{N}_])(?:ser\s+wise|being\s+wise|wises|wise)(?![\p{L}\p{N}_])/giu) || []
  ).length;
  const existingAlawiseCount = (
    text.match(/(?<![\p{L}\p{N}_])alawise(?![\p{L}\p{N}_])/giu) || []
  ).length;

  const activeDefs = buildActiveRuleDefinitions(options, bookSlug);
  if (activeDefs.length === 0 || !text) {
    return {
      matches: [],
      sabioMatches: 0,
      cautelaMatches: 0,
      existingWiseCount,
      existingAlawiseCount,
      totalPending: 0,
      isFullyAlawise: true,
    };
  }

  // Build paragraph start offsets so every match knows its paragraph index accurately
  const paragraphOffsets: number[] = [0];
  const breakRegex = /\n\n+/g;
  let bMatch: RegExpExecArray | null;
  while ((bMatch = breakRegex.exec(text)) !== null) {
    paragraphOffsets.push(bMatch.index + bMatch[0].length);
  }

  const findParagraphIndex = (offset: number): number => {
    let low = 0;
    let high = paragraphOffsets.length - 1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      if (paragraphOffsets[mid] <= offset) {
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }
    return Math.max(0, high);
  };

  const combinedSource = activeDefs.map((d, i) => `(?<g${i}>${d.pattern})`).join('|');
  const combinedRegex = new RegExp(combinedSource, 'giu');

  const matches: AlawiseMatch[] = [];
  let sabioMatches = 0;
  let cautelaMatches = 0;

  let m: RegExpExecArray | null;
  while ((m = combinedRegex.exec(text)) !== null) {
    const original = m[0];
    const startIndex = m.index;
    const endIndex = startIndex + original.length;

    if (!isWholeWordBoundary(text, startIndex, endIndex)) {
      continue;
    }

    let matchedDef: RuleDefinition | undefined;
    if (m.groups) {
      for (let i = 0; i < activeDefs.length; i++) {
        if (m.groups[`g${i}`] !== undefined) {
          matchedDef = activeDefs[i];
          break;
        }
      }
    }
    if (!matchedDef) continue;

    const replacement = preserveCase(original, matchedDef.target);
    const contextStart = Math.max(0, startIndex - 56);
    const contextEnd = Math.min(text.length, endIndex + 56);
    const contextBefore = text.slice(contextStart, startIndex).replace(/\s+/g, ' ');
    const contextAfter = text.slice(endIndex, contextEnd).replace(/\s+/g, ' ');
    const paragraphIndex = findParagraphIndex(startIndex);

    if (matchedDef.category === 'sabio') sabioMatches++;
    else cautelaMatches++;

    matches.push({
      id: `${paragraphIndex}:${startIndex}:${original.toLowerCase()}`,
      category: matchedDef.category,
      languageGroup: matchedDef.languageGroup,
      original,
      replacement,
      paragraphIndex,
      startIndex,
      endIndex,
      contextBefore: (contextStart > 0 ? '…' : '') + contextBefore,
      contextAfter: contextAfter + (contextEnd < text.length ? '…' : ''),
    });
  }

  return {
    matches,
    sabioMatches,
    cautelaMatches,
    existingWiseCount,
    existingAlawiseCount,
    totalPending: matches.length,
    isFullyAlawise: matches.length === 0,
  };
}

/**
 * Transform text into its verified Alawise edition, replacing all active matches
 * except any match IDs explicitly excluded by the editor.
 */
export function transformToAlawise(
  text: string,
  options: AlawiseRuleOptions = DEFAULT_ALAWISE_RULES,
  excludedMatchIds?: Set<string>,
  bookSlug?: string
): AlawiseTransformResult {
  const report = analyzeAlawiseText(text, options, bookSlug);
  if (report.matches.length === 0) {
    return {
      text,
      appliedCount: 0,
      sabioApplied: 0,
      cautelaApplied: 0,
      matches: [],
    };
  }

  const parts: string[] = [];
  let cursor = 0;
  let appliedCount = 0;
  let sabioApplied = 0;
  let cautelaApplied = 0;

  for (const match of report.matches) {
    parts.push(text.slice(cursor, match.startIndex));
    if (excludedMatchIds?.has(match.id)) {
      parts.push(match.original);
    } else {
      parts.push(match.replacement);
      appliedCount++;
      if (match.category === 'sabio') sabioApplied++;
      else cautelaApplied++;
    }
    cursor = match.endIndex;
  }
  parts.push(text.slice(cursor));

  return {
    text: parts.join(''),
    appliedCount,
    sabioApplied,
    cautelaApplied,
    matches: report.matches,
  };
}

/**
 * Extract readable chapter / canto / law / book anchors from a long text so readers can jump cleanly.
 */
export function extractChapters(text: string): ChapterAnchor[] {
  const paragraphs = text.split(/\n\n+/);
  const anchors: ChapterAnchor[] = [];
  const headingPattern =
    /^(?:Cap[ií]tulo|CAP[IÍ]TULO|Cap\.\s*\d+|Ley\s+\d+|LEY\s+\d+|Libro|LIBRO|Canto|CANTO|Book|BOOK|Rune|RUNE|Parte|PARTE|Mandala|MANDALA|Acto|ACT|Scene|SCENE|Pr[oó]logo|PR[OÓ]LOGO|Proemio|Introducci[oó]n|Ep[ií]logo|EP[IÍ]LOGO|HYMN|Hymn|Section|SECTION|Secci[oó]n)\b[^\n]{0,120}/;

  for (let i = 0; i < paragraphs.length; i++) {
    const firstLine = paragraphs[i].split('\n')[0].trim();
    if (firstLine.length >= 3 && headingPattern.test(firstLine)) {
      const displayTitle =
        firstLine.length > 72 ? `${firstLine.slice(0, 70).trim()}…` : firstLine;
      anchors.push({
        id: `ch-${i}`,
        title: displayTitle,
        paragraphIndex: i,
      });
    }
    if (anchors.length >= 400) break;
  }
  return anchors;
}

export interface LibrarySummaryStats {
  totalBooks: number;
  totalWords: number;
  wpBytesSaved: number;
  wpReductionPercent: number;
  totalSabioToWise: number;
  totalCautelaToAlawise: number;
  totalExistingWise: number;
  totalExistingAlawise: number;
  userEditedCount: number;
}

export function computeLibrarySummary(
  manifest: BookManifestItem[],
  userEdits: Record<string, SavedBookEdit>,
  includeMultilingual = true
): LibrarySummaryStats {
  let totalWords = 0;
  let rawBytes = 0;
  let cleanBytes = 0;
  let totalSabioToWise = 0;
  let totalCautelaToAlawise = 0;
  let totalExistingWise = 0;
  let totalExistingAlawise = 0;

  for (const book of manifest) {
    totalWords += book.diagnostics.wordCount;
    rawBytes += book.diagnostics.rawHtmlBytes;
    cleanBytes += book.diagnostics.cleanTextBytes;
    totalSabioToWise +=
      book.auditBaseline.sabioCount +
      (includeMultilingual ? book.auditBaseline.multilingualSabioCount : 0);
    totalCautelaToAlawise +=
      book.auditBaseline.cautelaCount +
      (includeMultilingual ? book.auditBaseline.multilingualCautelaCount : 0);
    totalExistingWise += book.auditBaseline.existingWiseCount;
    totalExistingAlawise += book.auditBaseline.existingAlawiseCount;
  }

  const wpBytesSaved = Math.max(0, rawBytes - cleanBytes);
  const wpReductionPercent = rawBytes > 0 ? Math.round((wpBytesSaved / rawBytes) * 100) : 0;

  return {
    totalBooks: manifest.length,
    totalWords,
    wpBytesSaved,
    wpReductionPercent,
    totalSabioToWise,
    totalCautelaToAlawise,
    totalExistingWise,
    totalExistingAlawise,
    userEditedCount: Object.keys(userEdits).length,
  };
}

export function buildExportMarkdown(
  title: string,
  author: string,
  text: string,
  stats: { sabioApplied: number; cautelaApplied: number }
): string {
  return [
    `# ${title}`,
    '',
    `> Autor: ${author}`,
    `> Edición Alawise verificada · Sin WordPress · Licencia CC BY-NC-SA 4.0`,
    `> Conversión aplicada: ${stats.sabioApplied} referencias → wise/wises/ser wise · ${stats.cautelaApplied} referencias → alawise`,
    '',
    '---',
    '',
    text,
    '',
  ].join('\n');
}

export function buildExportHtml(title: string, author: string, text: string): string {
  const escapeHtml = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const paragraphsHtml = text
    .split(/\n\n+/)
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br />')}</p>`)
    .join('\n    ');

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)} — Edición Alawise</title>
  <style>
    body { max-width: 72ch; margin: 3rem auto; padding: 0 1.25rem; font-family: Georgia, serif; line-height: 1.8; color: #1c1917; background: #faf8f4; }
    header { border-bottom: 1px solid #d6d0c4; padding-bottom: 1.25rem; margin-bottom: 2rem; }
    h1 { font-size: 2rem; margin: 0 0 0.4rem; }
    .meta { font-family: system-ui, sans-serif; font-size: 0.85rem; color: #57534e; }
    p { margin: 0 0 1.25rem; }
    footer { margin-top: 3rem; padding-top: 1rem; border-top: 1px solid #d6d0c4; font-family: system-ui, sans-serif; font-size: 0.8rem; color: #57534e; }
  </style>
</head>
<body>
  <header>
    <h1>${escapeHtml(title)}</h1>
    <div class="meta">${escapeHtml(author)} · Alawise.es (Edición Alawise independiente)</div>
  </header>
  <main>
    ${paragraphsHtml}
  </main>
  <footer>CopyLeft 2011 · Alawise: Otra forma de decir cautela · CC BY-NC-SA 4.0</footer>
</body>
</html>`;
}
