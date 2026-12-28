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
import { DEFAULT_ALAWISE_RULES, transformToAlawise } from '../src/utils/alawiseEngine';
import type {
  CorpusRegistryPointer,
  ImmutableCorpusIndexSnapshot,
  IndexedApiChunk,
  IndexedEditionMetadata,
  IndexedProfileConfig,
  RagRetrievalMode,
} from './types';

export const MAX_API_TOP_K = 12;
export const MAX_API_CONTEXT_CHARS = 16000;
export const MAX_CHARS_PER_SOURCE_IN_RESPONSE = 6000;

const HARD_EXCLUDED_SLUGS = new Set<string>([
  ...NEVER_INDEX_SLUGS,
  ...T42_SOURCE_POLICY.excludeSlugs,
]);

export class CorpusVersionConflictError extends Error {
  readonly code = 'CORPUS_VERSION_CONFLICT';
  constructor(message: string) {
    super(message);
    this.name = 'CorpusVersionConflictError';
  }
}

export class CorpusVersionRevokedError extends Error {
  readonly code = 'CORPUS_VERSION_REVOKED';
  constructor(message: string) {
    super(message);
    this.name = 'CorpusVersionRevokedError';
  }
}

export class CorpusPublishLockError extends Error {
  readonly code = 'CORPUS_PUBLISH_LOCK_BUSY';
  constructor(message: string) {
    super(message);
    this.name = 'CorpusPublishLockError';
  }
}

export interface PublishBookInput {
  manifest: Pick<
    BookManifestItem,
    'slug' | 'title' | 'author' | 'language' | 'sourceUrl' | 'editionLabel' | 'rightsStatus' | 'licenseLabel'
  >;
  originalText: string;
  editedText?: string;
  translator?: string | null;
  editionId?: string;
  extractionOrigin?: IndexedEditionMetadata['extractionOrigin'];
}

export interface BuildImmutableSnapshotOptions {
  corpusVersion: string;
  publishedAt?: string;
  books: PublishBookInput[];
  editionKind?: 'alawise' | 'original';
  includeUnreviewedContext?: boolean;
  /** Optional profile slug overrides for isolated fictional test corpora */
  profileSlugsOverride?: Partial<Record<T42PresetId, string[]>>;
}

export interface PublishSnapshotResult {
  outcome: 'published' | 'idempotent_noop';
  pointer: CorpusRegistryPointer;
}

export interface PublishSnapshotOptions {
  /** Test-only hook to simulate a crash right after persisting the snapshot and before updating current.json */
  simulateCrashBeforePointerUpdate?: boolean;
}

export interface ReconcileOrphansResult {
  removedTempFiles: string[];
  orphanVersionDirs: string[];
  activeVersion: string | null;
}

function inferTranslator(author: string, editionLabel?: string): string | null {
  const fromAuthor = author.match(/\(trad\.\s*([^)]+)\)/i);
  if (fromAuthor?.[1]) return fromAuthor[1].trim();
  const fromEdition = editionLabel?.match(/trad\.\s*([^,);]+)/i);
  if (fromEdition?.[1]) return fromEdition[1].trim();
  return null;
}

function inferExtractionOrigin(sourceUrl?: string): IndexedEditionMetadata['extractionOrigin'] {
  if (!sourceUrl) return 'utf8-edition';
  if (sourceUrl.includes('alawise.es')) return 'html-extracted';
  return 'utf8-edition';
}

export function validateVersionName(version: string): string {
  const cleaned = version.trim();
  if (!/^[a-zA-Z0-9._-]{1,64}$/.test(cleaned) || cleaned === 'latest') {
    throw new Error(`Invalid corpusVersion identifier: "${version}"`);
  }
  return cleaned;
}

export function computeSnapshotManifestSha256(
  snapshot: Pick<
    ImmutableCorpusIndexSnapshot,
    | 'schemaVersion'
    | 'corpusVersion'
    | 'retrievalMode'
    | 'availableModes'
    | 'editions'
    | 'profiles'
    | 'chunksByProfile'
  >
): string {
  return sha256Hex(
    canonicalJsonStringify({
      schemaVersion: snapshot.schemaVersion,
      corpusVersion: snapshot.corpusVersion,
      retrievalMode: snapshot.retrievalMode,
      availableModes: snapshot.availableModes,
      editions: snapshot.editions,
      profiles: snapshot.profiles,
      chunksByProfile: snapshot.chunksByProfile,
    })
  );
}

/**
 * Compiles an immutable, strictly rights-filtered lexical index snapshot from approved editions.
 * - Hard-excludes /1-s/ and all non-verified (pending_review / reference_only) editions.
 * - Preserves exact original UTF-8 text byte-for-byte via range slicing (no whitespace reconstruction).
 * - Stores explicit UTF-16 & UTF-8 byte ranges and verifies each chunk equals originalText.slice(start, end).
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
    const redistributable = isSourceRedistributable(review);
    if (!redistributable && !(options.includeUnreviewedContext && review.rightsStatus === 'pending_review')) continue;
    const alawise = options.editionKind === 'alawise';
    const editionText = alawise
      ? (entry.editedText ?? transformToAlawise(entry.originalText, DEFAULT_ALAWISE_RULES, undefined, slug).text)
      : entry.originalText;
    if (!editionText.trim()) continue;
    booksBySlug.set(slug, { ...entry, originalText: editionText });
    editions[slug] = {
      sourceId: slug,
      editionId: entry.editionId ?? `${slug}-${alawise ? 'alawise-v1' : 'v1'}`,
      title: entry.manifest.title,
      author: entry.manifest.author,
      translator:
        entry.translator !== undefined
          ? entry.translator
          : inferTranslator(entry.manifest.author, review.editionLabel),
      language: entry.manifest.language,
      edition: alawise ? `Edición AlaWise · base: ${review.editionLabel}` : review.editionLabel,
      editionKind: alawise ? 'alawise' : 'original',
      sourceContentSha256: sha256Hex(entry.originalText),
      contextOnly: !redistributable,
      extractionOrigin: entry.extractionOrigin ?? inferExtractionOrigin(review.sourceUrl),
      url: review.sourceUrl || null,
      rightsStatus: review.rightsStatus,
      license: review.licenseLabel,
      contentSha256: sha256Hex(editionText),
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

      const chunks = chunkBookText(bookEntry.manifest, bookEntry.originalText, {
        chunkStrategy: preset.ragConfig.chunkStrategy,
        chunkSizeWords: preset.ragConfig.chunkSizeWords,
        chunkOverlapWords: preset.ragConfig.chunkOverlapWords,
        includeMetadataHeader: false,
        useAlawiseEdition: editionMeta.editionKind === 'alawise',
      });

      for (const ch of chunks) {
        const start = ch.startOffset ?? 0;
        const end = ch.endOffset ?? ch.text.length;
        const exactSlice = bookEntry.originalText.slice(start, end);
        if (exactSlice !== ch.text) {
          throw new Error(
            `Chunk integrity error on ${slug}#${ch.chunkIndex}: chunk text does not match original range [${start}, ${end})`
          );
        }
        const computedSha = sha256Hex(exactSlice);
        const padded = String(ch.chunkIndex).padStart(3, '0');
        profileChunks.push({
          chunkId: `${slug}:${padded}`,
          sourceId: slug,
          editionId: editionMeta.editionId,
          language: ch.language,
          section: ch.section,
          locator: ch.locator ?? `párrafo ${ch.chunkIndex}`,
          range: {
            unit: 'utf16-code-units',
            start,
            end,
            byteUnit: 'utf8-bytes',
            byteStart: ch.startByte ?? 0,
            byteEnd: ch.endByte ?? Buffer.byteLength(exactSlice, 'utf8'),
          },
          chunkIndex: ch.chunkIndex,
          totalBookChunks: ch.totalBookChunks,
          text: exactSlice,
          wordCount: ch.wordCount,
          textSha256: computedSha,
        });
      }
    }

    profiles[preset.id] = {
      id: preset.id,
      version: `${preset.id}-v3`,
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
    availableModes: ['lexical'] as RagRetrievalMode[],
    editions,
    profiles,
    chunksByProfile,
  };

  return {
    ...hashable,
    publishedAt,
    manifestSha256: computeSnapshotManifestSha256(hashable),
  };
}

function writeFileAtomic(targetPath: string, content: string): void {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${targetPath}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2, 8)}`;
  fs.writeFileSync(tmpPath, content, { encoding: 'utf8', mode: 0o644 });
  fs.renameSync(tmpPath, targetPath);
}

/**
 * Exclusive lockfile for publish/revoke mutual exclusion using POSIX O_CREAT | O_EXCL (`wx`).
 */
function withIndexWriteLock<T>(indexDir: string, fn: () => T): T {
  const resolvedBase = path.resolve(indexDir);
  fs.mkdirSync(resolvedBase, { recursive: true });
  const lockPath = path.join(resolvedBase, '.publish.lock');
  const maxAttempts = 25;
  let fd: number | null = null;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      fd = fs.openSync(lockPath, 'wx', 0o600);
      fs.writeSync(
        fd,
        JSON.stringify({ pid: process.pid, acquiredAt: new Date().toISOString() }) + '\n'
      );
      break;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code !== 'EEXIST') throw err;

      // Stale lock recovery (> 30s old)
      try {
        const stat = fs.statSync(lockPath);
        if (Date.now() - stat.mtimeMs > 30_000) {
          fs.unlinkSync(lockPath);
          continue;
        }
      } catch {
        continue;
      }

      // Brief synchronous spin wait (10ms)
      const waitUntil = Date.now() + 10;
      while (Date.now() < waitUntil) {
        // spin
      }
    }
  }

  if (fd === null) {
    throw new CorpusPublishLockError(
      'Otra operación de publicación o revocación está en curso sobre el directorio de índice.'
    );
  }

  try {
    return fn();
  } finally {
    try {
      fs.closeSync(fd);
    } catch {
      // ignore
    }
    try {
      fs.unlinkSync(lockPath);
    } catch {
      // ignore
    }
  }
}

function readExistingPointer(resolvedBase: string): CorpusRegistryPointer | null {
  const pointerPath = path.join(resolvedBase, 'current.json');
  if (!fs.existsSync(pointerPath)) return null;
  const parsed = JSON.parse(fs.readFileSync(pointerPath, 'utf8')) as CorpusRegistryPointer;
  if (!parsed || typeof parsed.activeVersion !== 'string' || !parsed.versions) {
    throw new Error('Corrupt corpus registry current.json');
  }
  return parsed;
}

/**
 * Publishes an immutable corpus snapshot with strict immutability and irreversible revocation:
 * - Mutual exclusion via `.publish.lock`
 * - NEVER reactivates a revoked version ID (throws CorpusVersionRevokedError even if hash matches)
 * - If ID already exists & active with identical hash -> idempotent no-op without rewriting
 * - If ID already exists with different hash (or conflicting orphan) -> throws CorpusVersionConflictError
 * - Writes new snapshot strictly without overwriting, verifies persisted JSON & hash, then atomically updates current.json
 */
export function publishImmutableCorpusSnapshot(
  indexDir: string,
  snapshot: ImmutableCorpusIndexSnapshot,
  options?: PublishSnapshotOptions
): PublishSnapshotResult {
  const corpusVersion = validateVersionName(snapshot.corpusVersion);
  const expectedHash = computeSnapshotManifestSha256(snapshot);
  if (expectedHash !== snapshot.manifestSha256) {
    throw new Error(
      `Snapshot manifestSha256 mismatch before publish for version "${corpusVersion}"`
    );
  }

  const resolvedBase = path.resolve(indexDir);
  const versionsDir = path.resolve(resolvedBase, 'versions');
  const versionDir = path.resolve(versionsDir, corpusVersion);
  if (!versionDir.startsWith(versionsDir + path.sep)) {
    throw new Error('Invalid index directory boundary');
  }
  const snapshotPath = path.join(versionDir, 'index.json');
  const pointerPath = path.join(resolvedBase, 'current.json');

  return withIndexWriteLock(resolvedBase, () => {
    const existingPointer = readExistingPointer(resolvedBase);
    const existingEntry = existingPointer?.versions[corpusVersion];

    // 1. Revoked IDs are NEVER reactivated under any circumstances
    if (existingEntry?.status === 'revoked') {
      throw new CorpusVersionRevokedError(
        `La versión "${corpusVersion}" fue revocada por derechos y no puede volver a publicarse ni reactivarse. Crea un nuevo identificador de versión.`
      );
    }

    // 2. Existing active entry or existing snapshot file on disk
    const snapshotExistsOnDisk = fs.existsSync(snapshotPath);
    if (existingEntry || snapshotExistsOnDisk) {
      if (!snapshotExistsOnDisk) {
        throw new CorpusVersionConflictError(
          `El identificador "${corpusVersion}" ya está registrado en current.json pero falta su archivo de instantánea; usa un nuevo ID de versión.`
        );
      }

      const diskRaw = fs.readFileSync(snapshotPath, 'utf8');
      const diskSnap = JSON.parse(diskRaw) as ImmutableCorpusIndexSnapshot;
      const diskHash = computeSnapshotManifestSha256(diskSnap);

      // Idempotent repeat: already registered as active AND exact hash matches -> no-op, no rewrite
      if (
        existingEntry?.status === 'active' &&
        existingEntry.manifestSha256 === snapshot.manifestSha256 &&
        diskHash === snapshot.manifestSha256
      ) {
        return {
          outcome: 'idempotent_noop',
          pointer: existingPointer!,
        };
      }

      // Hash mismatch or orphan snapshot collision -> refuse overwrite and demand a new version ID
      throw new CorpusVersionConflictError(
        `La versión "${corpusVersion}" ya existe con un contenido o estado distinto (hash existente ${diskHash.slice(0, 12)} ≠ nuevo ${snapshot.manifestSha256.slice(0, 12)}). No se sobrescribe; usa un nuevo corpusVersion.`
      );
    }

    // 3. Persist brand-new immutable snapshot without overwrite (`wx` on final file after temp write)
    fs.mkdirSync(versionDir, { recursive: true });
    const serialized = JSON.stringify(snapshot, null, 2) + '\n';
    const tmpSnap = `${snapshotPath}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(tmpSnap, serialized, { encoding: 'utf8', mode: 0o644 });

    // Verify persisted temp file parses and matches hash before exposing it
    const verifyDisk = JSON.parse(fs.readFileSync(tmpSnap, 'utf8')) as ImmutableCorpusIndexSnapshot;
    if (computeSnapshotManifestSha256(verifyDisk) !== snapshot.manifestSha256) {
      fs.unlinkSync(tmpSnap);
      throw new Error('Persisted snapshot hash verification failed before activation');
    }

    // Hard-link atomically (fails with EEXIST if another file appeared) then unlink temp
    try {
      fs.linkSync(tmpSnap, snapshotPath);
    } finally {
      if (fs.existsSync(tmpSnap)) {
        fs.unlinkSync(tmpSnap);
      }
    }

    // Optional crash simulation hook for acceptance tests (snapshot written, pointer NOT yet updated)
    if (options?.simulateCrashBeforePointerUpdate) {
      throw new Error('SIMULATED_CRASH_BEFORE_POINTER_UPDATE');
    }

    // 4. Atomically update current.json pointer ONLY after snapshot is persisted and verified
    const nextPointer: CorpusRegistryPointer = {
      schemaVersion: '1.0',
      activeVersion: corpusVersion,
      updatedAt: snapshot.publishedAt,
      versions: {
        ...(existingPointer?.versions ?? {}),
        [corpusVersion]: {
          status: 'active',
          publishedAt: snapshot.publishedAt,
          manifestSha256: snapshot.manifestSha256,
        },
      },
    };

    writeFileAtomic(pointerPath, JSON.stringify(nextPointer, null, 2) + '\n');
    return {
      outcome: 'published',
      pointer: nextPointer,
    };
  });
}

/**
 * Marks a previously published corpus version as irreversibly revoked for rights compliance.
 * Pinned games requesting this version receive HTTP 409 (CORPUS_VERSION_REVOKED),
 * and re-publishing the same ID is permanently blocked.
 */
export function revokeCorpusVersion(
  indexDir: string,
  corpusVersion: string,
  reason: string
): CorpusRegistryPointer {
  const cleanVersion = validateVersionName(corpusVersion);
  const resolvedBase = path.resolve(indexDir);
  const pointerPath = path.join(resolvedBase, 'current.json');

  return withIndexWriteLock(resolvedBase, () => {
    const pointer = readExistingPointer(resolvedBase);
    if (!pointer) {
      throw new Error('Corpus registry current.json does not exist');
    }

    const entry = pointer.versions[cleanVersion];
    if (!entry) {
      throw new Error(`Unknown corpusVersion to revoke: ${cleanVersion}`);
    }

    if (entry.status === 'revoked') {
      return pointer;
    }

    const now = new Date().toISOString();
    pointer.versions[cleanVersion] = {
      ...entry,
      status: 'revoked',
      revokedAt: now,
      revokedReason: reason,
    };
    pointer.updatedAt = now;

    writeFileAtomic(pointerPath, JSON.stringify(pointer, null, 2) + '\n');
    return pointer;
  });
}

/**
 * Protocol to reconcile stale temp files and detect orphan version snapshots left behind by
 * an interrupted publish (crash between writing index.json and updating current.json),
 * without altering the valid active pointer or any registered historical version.
 */
export function reconcileOrphanSnapshots(
  indexDir: string,
  options?: { deleteOrphanDirs?: boolean }
): ReconcileOrphansResult {
  const resolvedBase = path.resolve(indexDir);
  return withIndexWriteLock(resolvedBase, () => {
    const pointer = readExistingPointer(resolvedBase);
    const knownVersions = new Set(Object.keys(pointer?.versions ?? {}));
    const removedTempFiles: string[] = [];
    const orphanVersionDirs: string[] = [];

    // Clean stray root temp files
    if (fs.existsSync(resolvedBase)) {
      for (const name of fs.readdirSync(resolvedBase)) {
        if (name.includes('.tmp.')) {
          const full = path.join(resolvedBase, name);
          fs.rmSync(full, { force: true });
          removedTempFiles.push(name);
        }
      }
    }

    const versionsDir = path.join(resolvedBase, 'versions');
    if (fs.existsSync(versionsDir)) {
      for (const dirName of fs.readdirSync(versionsDir)) {
        const dirPath = path.join(versionsDir, dirName);
        if (!fs.statSync(dirPath).isDirectory()) continue;

        for (const child of fs.readdirSync(dirPath)) {
          if (child.includes('.tmp.')) {
            fs.rmSync(path.join(dirPath, child), { force: true });
            removedTempFiles.push(`versions/${dirName}/${child}`);
          }
        }

        if (!knownVersions.has(dirName)) {
          orphanVersionDirs.push(dirName);
          if (options?.deleteOrphanDirs) {
            fs.rmSync(dirPath, { recursive: true, force: true });
          }
        }
      }
    }

    return {
      removedTempFiles,
      orphanVersionDirs,
      activeVersion: pointer?.activeVersion ?? null,
    };
  });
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
    const doc = JSON.parse(fs.readFileSync(bookPath, 'utf8')) as BookDocument & { editedText?: string };
    result.push({
      manifest: item,
      originalText: doc.originalText,
      editedText: typeof doc.editedText === 'string' ? doc.editedText : undefined,
    });
  }
  return result;
}
