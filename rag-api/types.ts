import type { BookLanguage, EditionRightsStatus, T42PresetId } from '../src/types/books';

export type RagRetrievalMode = 'lexical' | 'hybrid';

export type RagAllowedPurpose =
  | 'puck_narrative'
  | 'mariane_analysis'
  | 'editorial_preview';

export type ServiceTokenScope = 'rag:read' | 'rag:context' | 'editor:assist' | 'editor:write';

export type LocalEditorialOperation = 'catalog' | 'contrast' | 'test_preset';
export type LocalModelEngineKey = 'gemma' | 'deepseek' | 'gpt_oss';

export const ALLOWED_PROFILE_IDS: readonly T42PresetId[] = [
  'data',
  'systems',
  'monitor',
  'penetration',
] as const;

export const ALLOWED_PURPOSES: readonly RagAllowedPurpose[] = [
  'puck_narrative',
  'mariane_analysis',
  'editorial_preview',
] as const;

export const ALLOWED_EDITORIAL_OPERATIONS: readonly LocalEditorialOperation[] = [
  'catalog',
  'contrast',
  'test_preset',
] as const;

export interface ExactTextRange {
  unit: 'utf16-code-units';
  start: number;
  end: number;
  byteUnit: 'utf8-bytes';
  byteStart: number;
  byteEnd: number;
}

export interface IndexedEditionMetadata {
  sourceId: string;
  editionId: string;
  title: string;
  author: string;
  translator: string | null;
  language: BookLanguage;
  edition: string;
  extractionOrigin: 'utf8-edition' | 'html-extracted' | 'pdf-extracted';
  url: string | null;
  rightsStatus: EditionRightsStatus;
  editionKind?: 'alawise' | 'original';
  sourceContentSha256?: string;
  contextOnly?: boolean;
  license: string;
  contentSha256: string;
}

export interface IndexedApiChunk {
  chunkId: string;
  sourceId: string;
  editionId: string;
  language: BookLanguage;
  section: string;
  locator: string;
  range: ExactTextRange;
  chunkIndex: number;
  totalBookChunks: number;
  text: string;
  wordCount: number;
  textSha256: string;
}

export interface IndexedProfileConfig {
  id: T42PresetId;
  version: string;
  discipline: string;
  label: string;
  shortName: string;
  voiceTitle: string;
  defaultTopK: number;
  maxTopK: number;
  defaultMaxContextChars: number;
  maxContextChars: number;
  maxCharsPerSource: number;
  chunkStrategy: 'paragraphs' | 'sections' | 'fixed';
  chunkSizeWords: number;
  chunkOverlapWords: number;
  indexedSourceIds: string[];
  chunkCount: number;
}

export interface ImmutableCorpusIndexSnapshot {
  schemaVersion: '1.0';
  corpusVersion: string;
  publishedAt: string;
  retrievalMode: RagRetrievalMode;
  availableModes: RagRetrievalMode[];
  editions: Record<string, IndexedEditionMetadata>;
  profiles: Record<T42PresetId, IndexedProfileConfig>;
  chunksByProfile: Record<T42PresetId, IndexedApiChunk[]>;
  manifestSha256: string;
}

export interface CorpusVersionRegistryEntry {
  status: 'active' | 'revoked';
  publishedAt: string;
  manifestSha256: string;
  revokedAt?: string;
  revokedReason?: string;
}

export interface CorpusRegistryPointer {
  schemaVersion: '1.0';
  activeVersion: string;
  updatedAt: string;
  versions: Record<string, CorpusVersionRegistryEntry>;
}

export interface RagApiSourceCitation {
  title: string;
  author: string;
  translator: string | null;
  url: string | null;
  edition: string;
  rightsStatus: string;
  license: string;
  editionKind?: 'alawise' | 'original';
  sourceContentSha256?: string;
  contextOnly?: boolean;
}

export interface RagApiHit {
  chunkId: string;
  sourceId: string;
  editionId: string;
  language: string;
  locator: string;
  range: ExactTextRange;
  text: string;
  score: number;
  source: RagApiSourceCitation;
  textSha256: string;
}

export interface RagRetrieveRequestBody {
  profile: T42PresetId;
  purpose: RagAllowedPurpose;
  query: string;
  corpusVersion?: string;
  topK?: number;
  maxContextChars?: number;
  language?: string;
}

export interface RagRetrieveResponseBody {
  schemaVersion: '1.0';
  corpusVersion: string;
  profileVersion: string;
  retrievalMode: RagRetrievalMode;
  hits: RagApiHit[];
  warnings: string[];
}

export interface RagHealthResponseBody {
  status: 'ok' | 'degraded' | 'unavailable';
  schemaVersion: '1.0';
  engine: 'alawise-bm25-unicode-v1';
  indexReady: boolean;
  activeCorpusVersion: string | null;
  retrievalMode: RagRetrievalMode;
  availableModes: RagRetrievalMode[];
}

export interface RagProfileSummary {
  id: T42PresetId;
  version: string;
  discipline: string;
  label: string;
  shortName: string;
  status: 'published';
  indexedEditionCount: number;
  chunkCount: number;
  maxTopK: number;
  maxContextChars: number;
}

export interface RagProfilesResponseBody {
  schemaVersion: '1.0';
  corpusVersion: string;
  retrievalMode: RagRetrievalMode;
  profiles: RagProfileSummary[];
}

export interface ServiceTokenRecord {
  id: string;
  /** SHA-256 hex digest of the bearer token (preferred) or raw token loaded from env secret store */
  tokenSha256?: string;
  token?: string;
  label: string;
  scopes: ServiceTokenScope[];
  allowedProfiles: T42PresetId[];
  allowedPurposes: RagAllowedPurpose[];
  revoked?: boolean;
  expiresAt?: string | null;
  rateLimitPerMinute?: number;
  maxConcurrent?: number;
}

export interface LocalModelEndpointConfig {
  engine: LocalModelEngineKey;
  label: string;
  operation: LocalEditorialOperation;
  /** Base URL including /v1 (server-only, never returned in HTTP responses or browser code) */
  baseUrl: string;
  /** Optional explicit model ID; if omitted, discovered via GET <baseUrl>/models */
  modelId: string;
}

export interface EditorModelStatusItem {
  engine: LocalModelEngineKey;
  label: string;
  operation: LocalEditorialOperation;
  available: boolean;
  status: 'online' | 'offline' | 'unconfigured';
  modelId: string | null;
  latencyMs: number | null;
}

export interface EditorVerifiedReference {
  chunkId: string;
  sourceId: string;
  editionId: string;
  title: string;
  locator: string;
  textSha256: string;
}

export interface EditorAssistDraft {
  draftId: string;
  status: 'draft' | 'accepted' | 'rejected';
  operation: LocalEditorialOperation;
  engine: LocalModelEngineKey;
  modelId: string;
  profile: T42PresetId;
  corpusVersion: string;
  createdAt: string;
  latencyMs: number;
  isBibliographicValidation: false;
  verifiedReferences: EditorVerifiedReference[];
  result: Record<string, unknown>;
  warnings: string[];
  decisionBy?: string;
  decisionAt?: string;
  revisionId?: string;
}

export interface EditorialRevisionRecord {
  revisionId: string;
  draftId: string;
  operation: LocalEditorialOperation;
  profile: T42PresetId;
  corpusVersion: string;
  modelId: string;
  decision: 'accepted' | 'rejected';
  decidedBy: string;
  decidedAt: string;
  note: string | null;
  appliedMetadataOrPreset: Record<string, unknown> | null;
  verifiedReferences: EditorVerifiedReference[];
}
