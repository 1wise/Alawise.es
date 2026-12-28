import fs from 'node:fs';
import path from 'node:path';
import type { BookDocument, BookManifestItem, T42PresetId } from '../src/types/books';
import { T42_FORMATIVE_PRESETS, T42_SOURCE_POLICY } from '../src/data/t42Catalog';
import {
  chunkBookText,
  getEffectiveSourceReview,
  isSourceRedistributable,
  NEVER_INDEX_SLUGS,
} from '../src/utils/ragCore';
import { canonicalJsonStringify, sha256Hex } from '../src/utils/sha256';
import type {
  CorpusRegistryPointer,
  ImmutableCorpusIndexSnapshot,
  IndexedApiChunk,
  IndexedEditionMetadata,
  IndexedProfileConfig,
} from './types';

export const MAX_API_TOP_K = 12;
export const MAX_API_CONTEXT_CHARS = 16000;
export const MAX_CHARS_PER_SOURCE_IN_RESPONSE = 6000;

const HARD_EXCLUDED_SLUGS = new Set<string>([
  ...NEVER_INDEX_SLUGS,
  ...T42_SOURCE_POLICY.excludeSlugs,
]);

export interface PublishBookInput {
  manifest: Pick<
    BookManifestItem,
    'slug' | 'title' | 'author' | 'language' | 'sourceUrl' | 'editionLabel' | 'rightsStatus' | 'licenseLabel'
  >;
  originalText: string;
  translator?: string | null;
  editionId?: string;
}

export interface BuildImmutableSnapshotOptions {
  corpusVersion: string;
  publishedAt?: string;
  books: PublishBookInput[];
  /** Optional profile slug overrides for isolated fictional test corpora */
  profileSlugsOverride?: Partial<Record<T42PresetId, string[]>>;
}

function inferTranslator(author: string, editionLabel?: string): string | null {
  const fromAuthor = author.match(/\(trad\.\s*([^)]+)\)/i);
  if (fromAuthor?.[1]) return fromAuthor[1].trim();
  const fromEdition = editionLabel?.match(/trad\.\s*([^,);]+)/i);
  if (fromEdition?.[1]) return fromEdition[1].trim();
  return null;
}

function validateVersionName(version: string): string {
  const cleaned = version.trim();
  if (!/^[a-zA-Z0-9._-]{1,64}$/.test(cleaned) || cleaned === 'latest') {
    throw new Error(`Invalid corpusVersion identifier: "${version}"`);
  }
  return cleaned;
}

/**
 * Compiles an immutable, strictly rights-filtered lexical index snapshot from approved editions.
 * - Hard-excludes /1-s/ and all non-verified (pending_review / reference_only) editions.
 * - Preserves exact original UTF-8 text (no ASCII conversion, no synthetic headers in cited text).
 * - Computes deterministic SHA-256 hashes per edition, per chunk, and for the snapshot manifest.
 */
export function buildImmutableCorpusSnapshot(
  options: BuildImmutableSnapshotOptions
): ImmutableCorpusIndexSnapshot {
  const corpusVersion = validateVersionName(options.corpusVersion);
  const publishedAt = options.publishedAt ?? new Date().toISOString();

  const booksBySlug = new Map<string, PublishBookInput>();
  const editions: Record<string, IndexedEditionMetadata> = {};

  for (const entry of options.books) {
    const slug = entry.manifest.slug;
    if (!slug || HARD_EXCLUDED_SLUGS.has(slug)) continue;

    const review = getEffectiveSourceReview(entry.manifest);
    if (!isSourceRedistributable(review)) continue;

    if (
      review.rightsStatus !== 'verified_public_domain' &&
      review.rightsStatus !== 'verified_open_license'
    ) {
      continue;
    }

    booksBySlug.set(slug, entry);
    editions[slug] = {
      sourceId: slug,
      editionId: entry.editionId ?? `${slug}-v1`,
      title: entry.manifest.title,
      author: entry.manifest.author,
      translator:
        entry.translator !== undefined
          ? entry.translator
          : inferTranslator(entry.manifest.author, review.editionLabel),
      language: entry.manifest.language,
      edition: review.editionLabel,
      url: review.sourceUrl || null,
      rightsStatus: review.rightsStatus,
      license: review.licenseLabel,
      contentSha256: sha256Hex(entry.originalText),
    };
  }

  const profiles = {} as Record<T42PresetId, IndexedProfileConfig>;
  const chunksByProfile = {} as Record<T42PresetId, IndexedApiChunk[]>;

  for (const preset of T42_FORMATIVE_PRESETS) {
    const candidateSlugs = options.profileSlugsOverride?.[preset.id] ?? [
      ...preset.ragConfig.selectedSlugs,
      ...preset.recommendedExpansionSlugs,
    ];

    const uniqueVerifiedSlugs: string[] = [];
    const seen = new Set<string>();
    for (const slug of candidateSlugs) {
      if (seen.has(slug) || HARD_EXCLUDED_SLUGS.has(slug)) continue;
      if (!booksBySlug.has(slug)) continue;
      seen.add(slug);
      uniqueVerifiedSlugs.push(slug);
    }

    const profileChunks: IndexedApiChunk[] = [];
    for (const slug of uniqueVerifiedSlugs) {
      const bookEntry = booksBySlug.get(slug)!;
      const editionMeta = editions[slug]!;

      // Always keep includeMetadataHeader=false and useAlawiseEdition=false for API citations
      // so returned excerpts are byte-for-byte faithful to the approved UTF-8 edition.
      const chunks = chunkBookText(bookEntry.manifest, bookEntry.originalText, {
        chunkStrategy: preset.ragConfig.chunkStrategy,
        chunkSizeWords: preset.ragConfig.chunkSizeWords,
        chunkOverlapWords: preset.ragConfig.chunkOverlapWords,
        includeMetadataHeader: false,
        useAlawiseEdition: false,
      });

      for (const ch of chunks) {
        const padded = String(ch.chunkIndex).padStart(3, '0');
        profileChunks.push({
          chunkId: `${slug}:${padded}`,
          sourceId: slug,
          editionId: editionMeta.editionId,
          language: ch.language,
          section: ch.section,
          locator: ch.locator ?? `párrafo ${ch.chunkIndex}`,
          chunkIndex: ch.chunkIndex,
          totalBookChunks: ch.totalBookChunks,
          text: ch.text,
          wordCount: ch.wordCount,
          textSha256: ch.textSha256 ?? sha256Hex(ch.text),
        });
      }
    }

    profiles[preset.id] = {
      id: preset.id,
      version: `${preset.id}-v1`,
      discipline: preset.discipline,
      label: preset.label,
      shortName: preset.shortName,
      voiceTitle: preset.voiceTitle,
      defaultTopK: Math.min(MAX_API_TOP_K, Math.max(1, preset.ragConfig.topK)),
      maxTopK: MAX_API_TOP_K,
      defaultMaxContextChars: Math.min(
        MAX_API_CONTEXT_CHARS,
        preset.ragConfig.maxContextChars || 6000
      ),
      maxContextChars: MAX_API_CONTEXT_CHARS,
      maxCharsPerSource: MAX_CHARS_PER_SOURCE_IN_RESPONSE,
      chunkStrategy: preset.ragConfig.chunkStrategy,
      chunkSizeWords: preset.ragConfig.chunkSizeWords,
      chunkOverlapWords: preset.ragConfig.chunkOverlapWords,
      indexedSourceIds: uniqueVerifiedSlugs,
      chunkCount: profileChunks.length,
    };

    chunksByProfile[preset.id] = profileChunks;
  }

  const hashable = {
    schemaVersion: '1.0' as const,
    corpusVersion,
    retrievalMode: 'lexical' as const,
    availableModes: ['lexical'] as ('lexical' | 'hybrid')[],
    editions,
    profiles,
    chunksByProfile,
  };

  return {
    ...hashable,
    publishedAt,
    manifestSha256: sha256Hex(canonicalJsonStringify(hashable)),
  };
}

function writeFileAtomic(targetPath: string, content: string): void {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${targetPath}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmpPath, content, 'utf8');
  fs.renameSync(tmpPath, targetPath);
}

/**
 * Publishes an immutable snapshot under `<indexDir>/versions/<corpusVersion>/index.json`
 * and atomically updates `<indexDir>/current.json` without deleting prior pinned versions.
 */
export function publishImmutableCorpusSnapshot(
  indexDir: string,
  snapshot: ImmutableCorpusIndexSnapshot
): CorpusRegistryPointer {
  const resolvedBase = path.resolve(indexDir);
  const versionDir = path.resolve(resolvedBase, 'versions', snapshot.corpusVersion);
  if (!versionDir.startsWith(resolvedBase + path.sep)) {
    throw new Error('Invalid index directory boundary');
  }

  const snapshotPath = path.join(versionDir, 'index.json');
  writeFileAtomic(snapshotPath, JSON.stringify(snapshot, null, 2) + '\n');

  const pointerPath = path.join(resolvedBase, 'current.json');
  let pointer: CorpusRegistryPointer = {
    schemaVersion: '1.0',
    activeVersion: snapshot.corpusVersion,
    updatedAt: snapshot.publishedAt,
    versions: {},
  };

  if (fs.existsSync(pointerPath)) {
    const existing = JSON.parse(fs.readFileSync(pointerPath, 'utf8')) as CorpusRegistryPointer;
    pointer = {
      schemaVersion: '1.0',
      activeVersion: snapshot.corpusVersion,
      updatedAt: snapshot.publishedAt,
      versions: { ...existing.versions },
    };
  }

  pointer.versions[snapshot.corpusVersion] = {
    status: 'active',
    publishedAt: snapshot.publishedAt,
    manifestSha256: snapshot.manifestSha256,
  };

  writeFileAtomic(pointerPath, JSON.stringify(pointer, null, 2) + '\n');
  return pointer;
}

/**
 * Marks a previously published corpus version as revoked for rights compliance.
 * Pinned games requesting this version will receive an explicit HTTP 409 error
 * instead of silently falling back to another version.
 */
export function revokeCorpusVersion(
  indexDir: string,
  corpusVersion: string,
  reason: string
): CorpusRegistryPointer {
  const resolvedBase = path.resolve(indexDir);
  const pointerPath = path.join(resolvedBase, 'current.json');
  if (!fs.existsSync(pointerPath)) {
    throw new Error('Corpus registry current.json does not exist');
  }

  const pointer = JSON.parse(fs.readFileSync(pointerPath, 'utf8')) as CorpusRegistryPointer;
  const entry = pointer.versions[corpusVersion];
  if (!entry) {
    throw new Error(`Unknown corpusVersion to revoke: ${corpusVersion}`);
  }

  const now = new Date().toISOString();
  pointer.versions[corpusVersion] = {
    ...entry,
    status: 'revoked',
    revokedAt: now,
    revokedReason: reason,
  };
  pointer.updatedAt = now;

  writeFileAtomic(pointerPath, JSON.stringify(pointer, null, 2) + '\n');
  return pointer;
}

export function loadWorkspaceBooks(rootDir: string): PublishBookInput[] {
  const manifestPath = path.resolve(rootDir, 'src/data/booksManifest.json');
  const booksDir = path.resolve(rootDir, 'public/books');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as BookManifestItem[];

  const result: PublishBookInput[] = [];
  for (const item of manifest) {
    if (HARD_EXCLUDED_SLUGS.has(item.slug)) continue;
    const bookPath = path.resolve(booksDir, `${item.slug}.json`);
    if (!bookPath.startsWith(booksDir + path.sep) || !fs.existsSync(bookPath)) continue;
    const doc = JSON.parse(fs.readFileSync(bookPath, 'utf8')) as BookDocument;
    result.push({
      manifest: item,
      originalText: doc.originalText,
    });
  }
  return result;
}
