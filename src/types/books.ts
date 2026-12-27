export type BookLanguage = 'es' | 'en' | 'it' | 'fr' | 'la';

export interface BookDiagnostics {
  rawHtmlBytes: number;
  cleanTextBytes: number;
  removedResponsiveVoiceBloat: boolean;
  recoveredHiddenTextarea: boolean;
  fixedEncoding: boolean;
  duplicatesRemoved: number;
  paragraphCount: number;
  wordCount: number;
  titleTypoFixed: boolean;
}

export interface BookAuditBaseline {
  sabioCount: number;
  cautelaCount: number;
  multilingualSabioCount: number;
  multilingualCautelaCount: number;
  existingWiseCount: number;
  existingAlawiseCount: number;
}

export interface BookManifestItem {
  slug: string;
  wpId: number;
  parentSlug: string | null;
  title: string;
  originalTitle: string;
  author: string;
  language: BookLanguage;
  sourceUrl: string;
  excerpt: string;
  diagnostics: BookDiagnostics;
  auditBaseline: BookAuditBaseline;
}

export interface BookDocument {
  slug: string;
  wpId: number;
  parentSlug: string | null;
  title: string;
  originalTitle: string;
  author: string;
  language: BookLanguage;
  sourceUrl: string;
  diagnostics: BookDiagnostics;
  originalText: string;
}

export interface CustomAlawiseRule {
  id: string;
  pattern: string;
  replacement: string;
  category: MatchCategory;
  /** Empty or undefined = applies to all books; otherwise applies only to that book slug */
  bookSlug?: string;
}

export interface AlawiseRuleOptions {
  /** Convert sabio/sabia -> wise, sabios/sabias -> wises, sabiamente -> alawise */
  convertSabio: boolean;
  /** Convert sabiduría -> ser wise, wisdom -> being wise */
  convertSabiduria: boolean;
  /** Convert cautela, precaución, prudencia, circunspección & similar phrases -> alawise */
  convertCautela: boolean;
  /** Convert similar terms/phrases (erudito, sensato, juicioso, prudente, con cuidado, etc.) */
  convertSimilarTerms: boolean;
  /** Convert juez/jueces (judge/judges) -> wise/wises (following Código de Hammurabi) */
  convertJudges: boolean;
  /** Convert god/gods -> wise/wises in the "How to win games and influence destiny" series */
  convertGodInDestinySeries: boolean;
  /** Include multilingual equivalents (sage/savio/saggio/sapiens, caution/precaution/prudence/cauto/cautelam) */
  includeMultilingual: boolean;
  /** Optional custom term/phrase substitution rules defined by the editor */
  customRules: CustomAlawiseRule[];
}

export type MatchCategory = 'sabio' | 'cautela';
export type MatchLanguageGroup =
  | 'es'
  | 'multilingual'
  | 'sabiduria'
  | 'similar'
  | 'judges'
  | 'destiny-gods'
  | 'custom';

export interface AlawiseMatch {
  id: string;
  category: MatchCategory;
  languageGroup: MatchLanguageGroup;
  original: string;
  replacement: string;
  paragraphIndex: number;
  startIndex: number;
  endIndex: number;
  contextBefore: string;
  contextAfter: string;
}

export interface AlawiseAuditReport {
  matches: AlawiseMatch[];
  sabioMatches: number;
  cautelaMatches: number;
  existingWiseCount: number;
  existingAlawiseCount: number;
  totalPending: number;
  isFullyAlawise: boolean;
}

export interface AlawiseTransformResult {
  text: string;
  appliedCount: number;
  sabioApplied: number;
  cautelaApplied: number;
  matches: AlawiseMatch[];
}

export interface ChapterAnchor {
  id: string;
  title: string;
  paragraphIndex: number;
}

export interface SavedBookEdit {
  slug: string;
  editedText: string;
  updatedAt: string;
  rulesSnapshot: AlawiseRuleOptions;
  verifiedByUser: boolean;
}

export type AppView = 'home' | 'verifier' | 'book' | 'manifesto' | 'rag';
export type BookTab = 'read' | 'audit' | 'edit';

export type RagChunkStrategy = 'paragraphs' | 'sections' | 'fixed';
export type RagPersonaPreset =
  | 'openminds-clasico'
  | 'estratega-cauto'
  | 'consejero-socratico'
  | 'jurista-babilonico'
  | 'personalizado';
export type RagResponseLanguage = 'auto' | 'es' | 'en' | 'multilingual';

export interface RagConfig {
  baseSystemPrompt: string;
  personaPreset: RagPersonaPreset;
  cautionLevel: number;
  depthLevel: number;
  citationStrictness: number;
  directnessLevel: number;
  responseLanguage: RagResponseLanguage;
  useAlawiseEdition: boolean;
  extraInstructions: string;
  selectedSlugs: string[];
  chunkStrategy: RagChunkStrategy;
  chunkSizeWords: number;
  chunkOverlapWords: number;
  topK: number;
  includeMetadataHeader: boolean;
  ollamaBaseModel: string;
}

export interface RagChunk {
  id: string;
  slug: string;
  title: string;
  author: string;
  language: BookLanguage;
  section: string;
  chunkIndex: number;
  totalBookChunks: number;
  edition: 'alawise' | 'original';
  text: string;
  wordCount: number;
  estimatedTokens: number;
}

export interface RagRetrievalHit {
  chunk: RagChunk;
  score: number;
  matchedTerms: string[];
}

