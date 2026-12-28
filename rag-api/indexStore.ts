import fs from 'node:fs';
import path from 'node:path';
import { computeSnapshotManifestSha256 } from './indexBuilder';
import type {
  CorpusRegistryPointer,
  ImmutableCorpusIndexSnapshot,
} from './types';

export type ResolveSnapshotResult =
  | {
      ok: true;
      corpusVersion: string;
      snapshot: ImmutableCorpusIndexSnapshot;
    }
  | {
      ok: false;
      httpStatus: 409 | 503;
      code:
        | 'INDEX_UNAVAILABLE'
        | 'INDEX_INTEGRITY_ERROR'
        | 'CORPUS_VERSION_REVOKED'
        | 'CORPUS_VERSION_NOT_FOUND';
      message: string;
    };

const SAFE_VERSION_RE = /^[a-zA-Z0-9._-]{1,64}$/;

/**
 * Read-only store over immutable corpus snapshots on disk.
 * Re-reads current.json on EVERY query (including cache hits) to enforce immediate
 * revocation checks and validates snapshot manifestSha256 against the registry entry.
 */
export class ReadOnlyCorpusIndexStore {
  private readonly indexDir: string;
  private readonly snapshotCache = new Map<
    string,
    { snapshot: ImmutableCorpusIndexSnapshot; verifiedHash: string }
  >();

  constructor(indexDir: string) {
    this.indexDir = path.resolve(indexDir);
  }

  private readPointer(): CorpusRegistryPointer | null {
    const pointerPath = path.join(this.indexDir, 'current.json');
    if (!fs.existsSync(pointerPath)) return null;
    try {
      const raw = fs.readFileSync(pointerPath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<CorpusRegistryPointer>;
      if (!parsed || typeof parsed.activeVersion !== 'string' || !parsed.versions) {
        return null;
      }
      return parsed as CorpusRegistryPointer;
    } catch {
      return null;
    }
  }

  private loadVerifiedVersion(
    version: string,
    expectedManifestSha256: string
  ): { ok: true; snapshot: ImmutableCorpusIndexSnapshot } | { ok: false; integrityError: boolean } {
    if (!SAFE_VERSION_RE.test(version)) return { ok: false, integrityError: false };

    const cached = this.snapshotCache.get(version);
    if (cached) {
      if (cached.verifiedHash === expectedManifestSha256) {
        return { ok: true, snapshot: cached.snapshot };
      }
      this.snapshotCache.delete(version);
    }

    const versionsBase = path.resolve(this.indexDir, 'versions');
    const filePath = path.resolve(versionsBase, version, 'index.json');
    if (!filePath.startsWith(versionsBase + path.sep)) return { ok: false, integrityError: false };
    if (!fs.existsSync(filePath)) return { ok: false, integrityError: false };

    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as ImmutableCorpusIndexSnapshot;
      if (
        !parsed ||
        parsed.corpusVersion !== version ||
        !parsed.profiles ||
        !parsed.chunksByProfile
      ) {
        return { ok: false, integrityError: true };
      }
      const computedHash = computeSnapshotManifestSha256(parsed);
      if (
        computedHash !== parsed.manifestSha256 ||
        computedHash !== expectedManifestSha256
      ) {
        return { ok: false, integrityError: true };
      }
      this.snapshotCache.set(version, { snapshot: parsed, verifiedHash: computedHash });
      return { ok: true, snapshot: parsed };
    } catch {
      return { ok: false, integrityError: true };
    }
  }

  getActiveHealth(): {
    indexReady: boolean;
    activeCorpusVersion: string | null;
    retrievalMode: 'lexical' | 'hybrid';
    availableModes: ('lexical' | 'hybrid')[];
  } {
    const pointer = this.readPointer();
    if (!pointer) {
      return {
        indexReady: false,
        activeCorpusVersion: null,
        retrievalMode: 'lexical',
        availableModes: [],
      };
    }

    const activeMeta = pointer.versions[pointer.activeVersion];
    if (!activeMeta || activeMeta.status !== 'active') {
      return {
        indexReady: false,
        activeCorpusVersion: null,
        retrievalMode: 'lexical',
        availableModes: [],
      };
    }

    const loaded = this.loadVerifiedVersion(pointer.activeVersion, activeMeta.manifestSha256);
    if (!loaded.ok) {
      return {
        indexReady: false,
        activeCorpusVersion: null,
        retrievalMode: 'lexical',
        availableModes: [],
      };
    }

    return {
      indexReady: true,
      activeCorpusVersion: loaded.snapshot.corpusVersion,
      retrievalMode: loaded.snapshot.retrievalMode,
      availableModes: loaded.snapshot.availableModes,
    };
  }

  resolveVersion(requestedVersion?: string): ResolveSnapshotResult {
    const pointer = this.readPointer();
    if (!pointer) {
      return {
        ok: false,
        httpStatus: 503,
        code: 'INDEX_UNAVAILABLE',
        message: 'El índice publicado no está disponible en este momento.',
      };
    }

    const wanted =
      !requestedVersion || requestedVersion === 'latest'
        ? pointer.activeVersion
        : requestedVersion.trim();

    if (!SAFE_VERSION_RE.test(wanted)) {
      return {
        ok: false,
        httpStatus: 409,
        code: 'CORPUS_VERSION_NOT_FOUND',
        message: 'La versión de corpus solicitada no es válida o no está disponible.',
      };
    }

    const entry = pointer.versions[wanted];
    if (!entry) {
      return {
        ok: false,
        httpStatus: 409,
        code: 'CORPUS_VERSION_NOT_FOUND',
        message: 'La versión de corpus solicitada no existe en este servicio.',
      };
    }

    // Re-checked against current.json on EVERY query, even if snapshot is cached
    if (entry.status === 'revoked') {
      this.snapshotCache.delete(wanted);
      return {
        ok: false,
        httpStatus: 409,
        code: 'CORPUS_VERSION_REVOKED',
        message:
          'La versión de corpus fijada fue retirada por revisión de derechos y no se sustituye automáticamente.',
      };
    }

    const loaded = this.loadVerifiedVersion(wanted, entry.manifestSha256);
    if (!loaded.ok) {
      return {
        ok: false,
        httpStatus: 503,
        code: loaded.integrityError ? 'INDEX_INTEGRITY_ERROR' : 'INDEX_UNAVAILABLE',
        message: loaded.integrityError
          ? 'Inconsistencia de integridad SHA-256 detectada en la instantánea del índice.'
          : 'La instantánea del índice solicitado no está legible en almacenamiento.',
      };
    }

    return {
      ok: true,
      corpusVersion: loaded.snapshot.corpusVersion,
      snapshot: loaded.snapshot,
    };
  }
}
