export type BookLanguage = 'es' | 'en' | 'it' | 'fr' | 'la' | 'de' | 'ca' | 'el' | 'ru' | 'ar' | 'zh' | 'bo';

export type EditionRightsStatus =
  | 'verified_public_domain'
  | 'verified_open_license'
  | 'pending_review'
  | 'reference_only';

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
  editionLabel?: string;
  rightsStatus?: EditionRightsStatus;
  licenseLabel?: string;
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
  editionLabel?: string;
  rightsStatus?: EditionRightsStatus;
  licenseLabel?: string;
  diagnostics: BookDiagnostics;
  originalText: string;
}

export interface SourceEditionReview {
  slug: string;
  rightsStatus: EditionRightsStatus;
  editionLabel: string;
  licenseLabel: string;
  sourceUrl: string;
  reviewedAt: string | null;
  changesSummary: string;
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

export type AppView = 'home' | 'verifier' | 'book' | 'manifesto' | 'rag' | 'not-found';
export type BookTab = 'read' | 'audit' | 'edit';

export type RagChunkStrategy = 'paragraphs' | 'sections' | 'fixed';
export type RagPersonaPreset =
  | 'openminds-clasico'
  | 'estratega-cauto'
  | 'consejero-socratico'
  | 'jurista-babilonico'
  | 'personalizado';
export type RagResponseLanguage = 'auto' | 'es' | 'en' | 'multilingual';
export type T42PresetId = 'data' | 'systems' | 'monitor' | 'penetration';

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
  /** Optional active T42 formative profile (null/undefined for classic OpenMinds) */
  activeT42PresetId?: T42PresetId | null;
  /** Block pending_review / reference_only editions from textual export */
  enforceVerifiedRights?: boolean;
  /** Optional consumer retrieval budget in characters (e.g. 3200 for Puck literary layer; 0 = unlimited) */
  maxContextChars?: number;
}

export interface T42CandidateSource {
  slug: string;
  pedagogicalUse: string;
  editionRights: EditionRightsStatus;
}

export interface T42FormativePreset {
  id: T42PresetId;
  discipline: string;
  label: string;
  shortName: string;
  voiceTitle: string;
  discourse: string;
  learningObjectives: string[];
  candidateSources: T42CandidateSource[];
  recommendedExpansionSlugs: string[];
  fictionalExercise: string;
  syntheticQueries: string[];
  ragConfig: RagConfig;
  downstream: {
    puckLiteraryMaxChars: number;
    requireSourceAttribution: boolean;
    neverTreatLiteraryTextAsTechnicalEvidence: boolean;
  };
}

export interface T42ExpansionEntry {
  id: string;
  slug: string | null;
  title: string;
  author: string;
  language: BookLanguage;
  disciplines: (T42PresetId | 'transversal')[];
  pedagogicalMotif: string;
  editionLabel: string;
  sourceUrl: string;
  secondaryUrl?: string;
  rightsStatus: EditionRightsStatus;
  editorialNote: string;
}

export interface RagChunk {
  id: string;
  slug: string;
  title: string;
  author: string;
  language: BookLanguage;
  section: string;
  locator?: string;
  /** Exact UTF-16 code-unit offsets into the original edition text */
  startOffset?: number;
  endOffset?: number;
  /** Exact UTF-8 byte offsets into the original edition text */
  startByte?: number;
  endByte?: number;
  chunkIndex: number;
  totalBookChunks: number;
  edition: 'alawise' | 'original';
  /** Exact canonical slice of the original edition text (never includes presentation headers) */
  text: string;
  /** Optional display/prompt header kept strictly separate from canonical text and textSha256 */
  presentationHeader?: string;
  textSha256?: string;
  wordCount: number;
  estimatedTokens: number;
  sourceUrl?: string;
  editionLabel?: string;
  rightsStatus?: EditionRightsStatus;
  licenseLabel?: string;
}

export interface RagRetrievalHit {
  chunk: RagChunk;
  score: number;
  matchedTerms: string[];
}

export interface RagPackageSourceEntry {
  slug: string;
  stableId: string;
  title: string;
  author: string;
  language: BookLanguage;
  editionLabel: string;
  attribution: string;
  sourceUrl: string;
  rightsStatus: EditionRightsStatus;
  licenseLabel: string;
  reuseScope: string;
  reviewedAt: string | null;
  changesSummary: string;
  exportMode: 'full_text' | 'reference_only';
  chunkCount: number;
}

export interface RagInteroperableBundle {
  schema: string;
  schemaVersion: string;
  generator: string;
  createdAt: string;
  catalogRef: string;
  corpusVersion: string;
  presetId: string;
  presetVersion: string;
  language: RagResponseLanguage;
  pedagogicalProfile: {
    family: 'openminds-classic' | 't42-formative';
    id: string;
    label: string;
    discourse?: string;
    learningObjectives?: string[];
    fictionalExercise?: string;
    downstream?: T42FormativePreset['downstream'];
  };
  privacyPolicy: {
    containsPersonalData: false;
    containsPlayerOrSolutionData: false;
    excludedSlugs: string[];
    note: string;
  };
  personaArtifact: {
    separatedFromFactualKnowledge: true;
    baseSystemPrompt: string;
    composedSystemPrompt: string;
    extraInstructions: string;
  };
  /** Preserved top-level for backward compatibility with v1 consumers */
  license: string;
  config: RagConfig;
  systemPrompt: string;
  sources: RagPackageSourceEntry[];
  stats: {
    booksCount: number;
    verifiedBooksCount: number;
    referenceOnlyBooksCount: number;
    chunksCount: number;
    totalWords: number;
    estimatedTokens: number;
  };
  manifest: {
    hashAlgorithm: 'SHA-256';
    canonicalFormat: 'sorted-keys-json-v1';
    contentSha256: string;
    chunkCount: number;
    verifiedSourceCount: number;
    referenceOnlySourceCount: number;
  };
  chunks: RagChunk[];
}

export interface RagBundleVerificationResult {
  isValid: boolean;
  error?: string;
  warnings: string[];
  expectedSha256: string | null;
  computedSha256: string | null;
  bundle: RagInteroperableBundle | null;
}


