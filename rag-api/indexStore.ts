import fs from 'node:fs';
import path from 'node:path';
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
        | 'CORPUS_VERSION_REVOKED'
        | 'CORPUS_VERSION_NOT_FOUND';
      message: string;
    };

const SAFE_VERSION_RE = /^[a-zA-Z0-9._-]{1,64}$/;

/**
 * Read-only store over immutable corpus snapshots on disk.
 * Re-reads the lightweight current.json pointer to pick up atomic version swaps
 * and rights revocations immediately, while caching immutable snapshots in memory.
 */
export class ReadOnlyCorpusIndexStore {
  private readonly indexDir: string;
  private readonly snapshotCache = new Map<string, ImmutableCorpusIndexSnapshot>();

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

  private loadImmutableVersion(version: string): ImmutableCorpusIndexSnapshot | null {
    if (!SAFE_VERSION_RE.test(version)) return null;
    const cached = this.snapshotCache.get(version);
    if (cached) return cached;

    const versionsBase = path.resolve(this.indexDir, 'versions');
    const filePath = path.resolve(versionsBase, version, 'index.json');
    if (!filePath.startsWith(versionsBase + path.sep)) return null;
    if (!fs.existsSync(filePath)) return null;

    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as ImmutableCorpusIndexSnapshot;
      if (!parsed || parsed.corpusVersion !== version || !parsed.profiles || !parsed.chunksByProfile) {
        return null;
      }
      this.snapshotCache.set(version, parsed);
      return parsed;
    } catch {
      return null;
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

    const snapshot = this.loadImmutableVersion(pointer.activeVersion);
    if (!snapshot) {
      return {
        indexReady: false,
        activeCorpusVersion: null,
        retrievalMode: 'lexical',
        availableModes: [],
      };
    }

    return {
      indexReady: true,
      activeCorpusVersion: snapshot.corpusVersion,
      retrievalMode: snapshot.retrievalMode,
      availableModes: snapshot.availableModes,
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

    if (entry.status === 'revoked') {
      return {
        ok: false,
        httpStatus: 409,
        code: 'CORPUS_VERSION_REVOKED',
        message:
          'La versión de corpus fijada fue retirada por revisión de derechos y no se sustituye automáticamente.',
      };
    }

    const snapshot = this.loadImmutableVersion(wanted);
    if (!snapshot) {
      return {
        ok: false,
        httpStatus: 503,
        code: 'INDEX_UNAVAILABLE',
        message: 'La instantánea del índice solicitado no está legible en almacenamiento.',
      };
    }

    return {
      ok: true,
      corpusVersion: snapshot.corpusVersion,
      snapshot,
    };
  }
}
