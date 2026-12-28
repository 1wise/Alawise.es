import type { BookLanguage, EditionRightsStatus, T42PresetId } from '../src/types/books';

export type RagRetrievalMode = 'lexical' | 'hybrid';

export type RagAllowedPurpose =
  | 'puck_narrative'
  | 'mariane_analysis'
  | 'editorial_preview';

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

export interface IndexedEditionMetadata {
  sourceId: string;
  editionId: string;
  title: string;
  author: string;
  translator: string | null;
  language: BookLanguage;
  edition: string;
  url: string | null;
  rightsStatus: Extract<EditionRightsStatus, 'verified_public_domain' | 'verified_open_license'>;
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
}

export interface RagApiHit {
  chunkId: string;
  sourceId: string;
  editionId: string;
  language: string;
  locator: string;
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
  scopes: ('rag:read')[];
  allowedProfiles: T42PresetId[];
  allowedPurposes: RagAllowedPurpose[];
  revoked?: boolean;
  expiresAt?: string | null;
  rateLimitPerMinute?: number;
  maxConcurrent?: number;
}
