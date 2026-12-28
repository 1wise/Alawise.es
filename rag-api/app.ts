import express, { type NextFunction, type Request, type Response } from 'express';
import type { RagChunk, T42PresetId } from '../src/types/books';
import { searchRagChunks } from '../src/utils/ragCore';
import { ServiceTokenAuthenticator, type AuthenticatedPrincipal } from './auth';
import { ReadOnlyCorpusIndexStore } from './indexStore';
import { IdentityQuotaGuard } from './rateLimit';
import {
  ALLOWED_PROFILE_IDS,
  ALLOWED_PURPOSES,
  type RagAllowedPurpose,
  type RagApiHit,
  type RagHealthResponseBody,
  type RagProfilesResponseBody,
  type RagRetrieveRequestBody,
  type RagRetrieveResponseBody,
} from './types';

export interface MinimalAccessLogEvent {
  ts: string;
  method: string;
  path: string;
  status: number;
  code: string;
  tokenId: string | null;
  profile: string | null;
  purpose: string | null;
  corpusVersion: string | null;
  hitCount: number | null;
  durationMs: number;
}

export interface CreateRagApiAppOptions {
  store: ReadOnlyCorpusIndexStore;
  authenticator: ServiceTokenAuthenticator;
  quotaGuard?: IdentityQuotaGuard;
  requestTimeoutMs?: number;
  onAccessLog?: (event: MinimalAccessLogEvent) => void;
}

const ALLOWED_RETRIEVE_KEYS = new Set([
  'profile',
  'purpose',
  'query',
  'corpusVersion',
  'topK',
  'maxContextChars',
  'language',
]);

const MAX_QUERY_CHARS = 512;
const MIN_CONTEXT_CHARS = 200;
const MAX_CONTEXT_CHARS = 16000;
const LANGUAGE_CODE_RE = /^[a-z]{2,3}$/;
const VERSION_ID_RE = /^[a-zA-Z0-9._-]{1,64}$/;

interface AuthedRequest extends Request {
  principal?: AuthenticatedPrincipal;
}

function validateRetrieveBody(
  body: unknown
):
  | { ok: true; value: RagRetrieveRequestBody }
  | { ok: false; code: string; message: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return {
      ok: false,
      code: 'INVALID_REQUEST',
      message: 'El cuerpo debe ser un objeto JSON válido.',
    };
  }

  const record = body as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!ALLOWED_RETRIEVE_KEYS.has(key)) {
      return {
        ok: false,
        code: 'UNKNOWN_FIELD',
        message: `Campo no permitido en la petición: ${key}.`,
      };
    }
  }

  const profile = record.profile;
  if (
    typeof profile !== 'string' ||
    !(ALLOWED_PROFILE_IDS as readonly string[]).includes(profile)
  ) {
    return {
      ok: false,
      code: 'INVALID_PROFILE',
      message: 'El perfil debe pertenecer a la lista publicada (data, systems, monitor, penetration).',
    };
  }

  const purpose = record.purpose;
  if (
    typeof purpose !== 'string' ||
    !(ALLOWED_PURPOSES as readonly string[]).includes(purpose)
  ) {
    return {
      ok: false,
      code: 'INVALID_PURPOSE',
      message: 'La finalidad declarada no está permitida.',
    };
  }

  if (typeof record.query !== 'string') {
    return {
      ok: false,
      code: 'INVALID_QUERY',
      message: 'La consulta debe ser una cadena de texto.',
    };
  }
  const trimmedQuery = record.query.trim();
  if (trimmedQuery.length === 0 || trimmedQuery.length > MAX_QUERY_CHARS) {
    return {
      ok: false,
      code: 'INVALID_QUERY_LENGTH',
      message: `La consulta debe tener entre 1 y ${MAX_QUERY_CHARS} caracteres.`,
    };
  }

  let corpusVersion: string | undefined;
  if (record.corpusVersion !== undefined) {
    if (
      typeof record.corpusVersion !== 'string' ||
      !VERSION_ID_RE.test(record.corpusVersion.trim())
    ) {
      return {
        ok: false,
        code: 'INVALID_CORPUS_VERSION',
        message: 'Identificador corpusVersion inválido.',
      };
    }
    corpusVersion = record.corpusVersion.trim();
  }

  let topK: number | undefined;
  if (record.topK !== undefined) {
    if (
      typeof record.topK !== 'number' ||
      !Number.isInteger(record.topK) ||
      record.topK < 1 ||
      record.topK > 12
    ) {
      return {
        ok: false,
        code: 'INVALID_TOP_K',
        message: 'topK debe ser un entero entre 1 y 12.',
      };
    }
    topK = record.topK;
  }

  let maxContextChars: number | undefined;
  if (record.maxContextChars !== undefined) {
    if (
      typeof record.maxContextChars !== 'number' ||
      !Number.isInteger(record.maxContextChars) ||
      record.maxContextChars < MIN_CONTEXT_CHARS ||
      record.maxContextChars > MAX_CONTEXT_CHARS
    ) {
      return {
        ok: false,
        code: 'INVALID_MAX_CONTEXT_CHARS',
        message: `maxContextChars debe ser un entero entre ${MIN_CONTEXT_CHARS} y ${MAX_CONTEXT_CHARS}.`,
      };
    }
    maxContextChars = record.maxContextChars;
  }

  let language: string | undefined;
  if (record.language !== undefined && record.language !== null) {
    if (
      typeof record.language !== 'string' ||
      !LANGUAGE_CODE_RE.test(record.language.trim().toLowerCase())
    ) {
      return {
        ok: false,
        code: 'INVALID_LANGUAGE',
        message: 'El filtro opcional language debe ser un código ISO de 2 o 3 letras.',
      };
    }
    language = record.language.trim().toLowerCase();
  }

  return {
    ok: true,
    value: {
      profile: profile as T42PresetId,
      purpose: purpose as RagAllowedPurpose,
      query: trimmedQuery,
      corpusVersion,
      topK,
      maxContextChars,
      language,
    },
  };
}

/**
 * Standalone backend-to-backend Express application for AlaWise OpenMinds RAG HTTP API v1.
 * Strictly separated from the public static library; never proxies LLMs, never exposes
 * internal filesystem paths, never sets wildcard CORS, and never logs query text or secrets.
 */
export function createRagApiApp(options: CreateRagApiAppOptions): express.Express {
  const app = express();
  const quotaGuard = options.quotaGuard ?? new IdentityQuotaGuard();
  const requestTimeoutMs = Math.max(500, options.requestTimeoutMs ?? 5000);
  const logFn =
    options.onAccessLog ??
    ((ev: MinimalAccessLogEvent) => {
      process.stdout.write(JSON.stringify(ev) + '\n');
    });

  app.disable('x-powered-by');

  // Strict security headers; no wildcard CORS (backend-to-backend only)
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setTimeout(requestTimeoutMs, () => {
      if (!res.headersSent) {
        res.status(503).json({
          error: {
            code: 'REQUEST_TIMEOUT',
            message: 'Tiempo de espera superado al procesar la consulta.',
          },
        });
      }
    });
    if (req.method === 'OPTIONS') {
      res.status(405).json({
        error: {
          code: 'METHOD_NOT_ALLOWED',
          message: 'Servicio privado backend a backend; preflight CORS no habilitado.',
        },
      });
      return;
    }
    next();
  });

  app.use(express.json({ limit: '16kb', strict: true }));

  // Malformed JSON error handler -> 400 without leaking parser stack
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (err && typeof err === 'object' && 'type' in err && (err as { type?: string }).type === 'entity.parse.failed') {
      logFn({
        ts: new Date().toISOString(),
        method: req.method,
        path: req.path,
        status: 400,
        code: 'MALFORMED_JSON',
        tokenId: null,
        profile: null,
        purpose: null,
        corpusVersion: null,
        hitCount: null,
        durationMs: 0,
      });
      res.status(400).json({
        error: {
          code: 'MALFORMED_JSON',
          message: 'El cuerpo JSON está malformado.',
        },
      });
      return;
    }
    if (err && typeof err === 'object' && 'type' in err && (err as { type?: string }).type === 'entity.too.large') {
      res.status(400).json({
        error: {
          code: 'PAYLOAD_TOO_LARGE',
          message: 'El cuerpo supera el límite máximo permitido.',
        },
      });
      return;
    }
    next(err);
  });

  // Require Bearer service authentication + optional private network check on all /api/v1/rag/* routes
  app.use('/api/v1/rag', (req: AuthedRequest, res: Response, next: NextFunction) => {
    const start = Date.now();
    // Reject credentials passed in URL query string
    if (req.query && ('token' in req.query || 'api_key' in req.query || 'access_token' in req.query)) {
      logFn({
        ts: new Date().toISOString(),
        method: req.method,
        path: req.path,
        status: 400,
        code: 'TOKEN_IN_QUERY_FORBIDDEN',
        tokenId: null,
        profile: null,
        purpose: null,
        corpusVersion: null,
        hitCount: null,
        durationMs: Date.now() - start,
      });
      res.status(400).json({
        error: {
          code: 'TOKEN_IN_QUERY_FORBIDDEN',
          message: 'Las credenciales deben enviarse exclusivamente en la cabecera Authorization.',
        },
      });
      return;
    }

    const auth = options.authenticator.authenticate(
      req.header('authorization'),
      req.socket.remoteAddress
    );
    if (!auth.ok) {
      logFn({
        ts: new Date().toISOString(),
        method: req.method,
        path: req.path,
        status: auth.httpStatus,
        code: auth.code,
        tokenId: null,
        profile: null,
        purpose: null,
        corpusVersion: null,
        hitCount: null,
        durationMs: Date.now() - start,
      });
      res.status(auth.httpStatus).json({
        error: {
          code: auth.code,
          message: auth.message,
        },
      });
      return;
    }

    req.principal = auth.principal;
    next();
  });

  // 1. GET /api/v1/rag/health
  app.get('/api/v1/rag/health', (req: AuthedRequest, res: Response) => {
    const start = Date.now();
    const health = options.store.getActiveHealth();
    const status = health.indexReady ? 200 : 503;

    const payload: RagHealthResponseBody = {
      status: health.indexReady ? 'ok' : 'unavailable',
      schemaVersion: '1.0',
      engine: 'alawise-bm25-unicode-v1',
      indexReady: health.indexReady,
      activeCorpusVersion: health.activeCorpusVersion,
      retrievalMode: health.retrievalMode,
      availableModes: health.availableModes,
    };

    logFn({
      ts: new Date().toISOString(),
      method: req.method,
      path: req.path,
      status,
      code: health.indexReady ? 'OK' : 'INDEX_UNAVAILABLE',
      tokenId: req.principal?.id ?? null,
      profile: null,
      purpose: null,
      corpusVersion: health.activeCorpusVersion,
      hitCount: null,
      durationMs: Date.now() - start,
    });

    res.status(status).json(payload);
  });

  // 2. GET /api/v1/rag/profiles
  app.get('/api/v1/rag/profiles', (req: AuthedRequest, res: Response) => {
    const start = Date.now();
    const resolved = options.store.resolveVersion('latest');
    if (!resolved.ok) {
      logFn({
        ts: new Date().toISOString(),
        method: req.method,
        path: req.path,
        status: resolved.httpStatus,
        code: resolved.code,
        tokenId: req.principal?.id ?? null,
        profile: null,
        purpose: null,
        corpusVersion: null,
        hitCount: null,
        durationMs: Date.now() - start,
      });
      res.status(resolved.httpStatus).json({
        error: { code: resolved.code, message: resolved.message },
      });
      return;
    }

    const principal = req.principal!;
    const publishedProfiles = ALLOWED_PROFILE_IDS.filter(
      (id) => principal.allowedProfiles.size === 0 || principal.allowedProfiles.has(id)
    ).map((id) => {
      const cfg = resolved.snapshot.profiles[id];
      return {
        id: cfg.id,
        version: cfg.version,
        discipline: cfg.discipline,
        label: cfg.label,
        shortName: cfg.shortName,
        status: 'published' as const,
        indexedEditionCount: cfg.indexedSourceIds.filter(id => principal.scopes.includes('rag:context') || !resolved.snapshot.editions[id]?.contextOnly).length,
        chunkCount: (resolved.snapshot.chunksByProfile[id] ?? []).filter(c => principal.scopes.includes('rag:context') || !resolved.snapshot.editions[c.sourceId]?.contextOnly).length,
        maxTopK: cfg.maxTopK,
        maxContextChars: cfg.maxContextChars,
      };
    });

    const payload: RagProfilesResponseBody = {
      schemaVersion: '1.0',
      corpusVersion: resolved.corpusVersion,
      retrievalMode: resolved.snapshot.retrievalMode,
      profiles: publishedProfiles,
    };

    logFn({
      ts: new Date().toISOString(),
      method: req.method,
      path: req.path,
      status: 200,
      code: 'OK',
      tokenId: principal.id,
      profile: null,
      purpose: null,
      corpusVersion: resolved.corpusVersion,
      hitCount: publishedProfiles.length,
      durationMs: Date.now() - start,
    });

    res.status(200).json(payload);
  });

  // 3. POST /api/v1/rag/retrieve
  app.post('/api/v1/rag/retrieve', (req: AuthedRequest, res: Response) => {
    const start = Date.now();
    const principal = req.principal!;

    // Quota & concurrency limit per service identity
    const quota = quotaGuard.acquire(
      principal.id,
      principal.rateLimitPerMinute,
      principal.maxConcurrent
    );
    if (!quota.ok) {
      res.setHeader('Retry-After', String(quota.retryAfterSeconds));
      logFn({
        ts: new Date().toISOString(),
        method: req.method,
        path: req.path,
        status: 429,
        code: quota.code,
        tokenId: principal.id,
        profile: null,
        purpose: null,
        corpusVersion: null,
        hitCount: null,
        durationMs: Date.now() - start,
      });
      res.status(429).json({
        error: { code: quota.code, message: quota.message },
      });
      return;
    }

    try {
      const validation = validateRetrieveBody(req.body);
      if (!validation.ok) {
        logFn({
          ts: new Date().toISOString(),
          method: req.method,
          path: req.path,
          status: 400,
          code: validation.code,
          tokenId: principal.id,
          profile: null,
          purpose: null,
          corpusVersion: null,
          hitCount: null,
          durationMs: Date.now() - start,
        });
        res.status(400).json({
          error: { code: validation.code, message: validation.message },
        });
        return;
      }

      const input = validation.value;

      // Enforce per-token profile and purpose authorization
      if (!principal.allowedProfiles.has(input.profile)) {
        logFn({
          ts: new Date().toISOString(),
          method: req.method,
          path: req.path,
          status: 403,
          code: 'FORBIDDEN_PROFILE',
          tokenId: principal.id,
          profile: input.profile,
          purpose: input.purpose,
          corpusVersion: null,
          hitCount: null,
          durationMs: Date.now() - start,
        });
        res.status(403).json({
          error: {
            code: 'FORBIDDEN_PROFILE',
            message: 'Esta credencial no está autorizada para consultar el perfil solicitado.',
          },
        });
        return;
      }

      if (!principal.allowedPurposes.has(input.purpose)) {
        logFn({
          ts: new Date().toISOString(),
          method: req.method,
          path: req.path,
          status: 403,
          code: 'FORBIDDEN_PURPOSE',
          tokenId: principal.id,
          profile: input.profile,
          purpose: input.purpose,
          corpusVersion: null,
          hitCount: null,
          durationMs: Date.now() - start,
        });
        res.status(403).json({
          error: {
            code: 'FORBIDDEN_PURPOSE',
            message: 'Esta credencial no está autorizada para la finalidad solicitada.',
          },
        });
        return;
      }

      // Resolve immutable corpus version (exact or latest; revoked pinned versions fail with 409)
      const resolved = options.store.resolveVersion(input.corpusVersion);
      if (!resolved.ok) {
        logFn({
          ts: new Date().toISOString(),
          method: req.method,
          path: req.path,
          status: resolved.httpStatus,
          code: resolved.code,
          tokenId: principal.id,
          profile: input.profile,
          purpose: input.purpose,
          corpusVersion: input.corpusVersion ?? 'latest',
          hitCount: null,
          durationMs: Date.now() - start,
        });
        res.status(resolved.httpStatus).json({
          error: { code: resolved.code, message: resolved.message },
        });
        return;
      }

      const snapshot = resolved.snapshot;
      const profileCfg = snapshot.profiles[input.profile];
      const allowPrivateContext = principal.scopes.includes('rag:context');
      const profileChunks = (snapshot.chunksByProfile[input.profile] ?? []).filter(c =>
        allowPrivateContext || !snapshot.editions[c.sourceId]?.contextOnly
      );

      const effectiveTopK = Math.min(profileCfg.maxTopK, input.topK ?? profileCfg.defaultTopK);
      const effectiveMaxChars = Math.min(
        profileCfg.maxContextChars,
        input.maxContextChars ?? profileCfg.defaultMaxContextChars
      );

      // Convert indexed chunks to shared RagChunk view and invoke the exact same BM25 core
      const ragChunks: RagChunk[] = profileChunks.map((ch) => {
        const meta = snapshot.editions[ch.sourceId];
        return {
          id: ch.chunkId,
          slug: ch.sourceId,
          title: meta?.title ?? ch.sourceId,
          author: meta?.author ?? '',
          language: ch.language,
          section: ch.section,
          locator: ch.locator,
          chunkIndex: ch.chunkIndex,
          totalBookChunks: ch.totalBookChunks,
          edition: meta?.editionKind ?? 'original',
          text: ch.text,
          textSha256: ch.textSha256,
          wordCount: ch.wordCount,
          estimatedTokens: Math.ceil(ch.wordCount * 1.33),
          sourceUrl: meta?.url ?? undefined,
          editionLabel: meta?.edition,
          rightsStatus: meta?.rightsStatus,
          licenseLabel: meta?.license,
        };
      });

      const ranked = searchRagChunks(ragChunks, input.query, effectiveTopK, {
        language: input.language,
      });

      // Enforce total character budget & per-source cap so no call dumps an entire work
      const chunkById = new Map(profileChunks.map((c) => [c.chunkId, c]));
      const hits: RagApiHit[] = [];
      const warnings: string[] = [];
      const charsBySource = new Map<string, number>();
      let totalChars = 0;
      let truncatedByBudget = false;
      let cappedBySource = false;

      for (const hit of ranked) {
        const indexed = chunkById.get(hit.chunk.id);
        if (!indexed) continue;
        const meta = snapshot.editions[indexed.sourceId];
        if (!meta) continue;

        const nextTotal = totalChars + indexed.text.length;
        if (nextTotal > effectiveMaxChars) {
          truncatedByBudget = true;
          continue;
        }

        const prevSourceChars = charsBySource.get(indexed.sourceId) ?? 0;
        if (prevSourceChars + indexed.text.length > profileCfg.maxCharsPerSource) {
          cappedBySource = true;
          continue;
        }

        totalChars = nextTotal;
        charsBySource.set(indexed.sourceId, prevSourceChars + indexed.text.length);

        hits.push({
          chunkId: indexed.chunkId,
          sourceId: indexed.sourceId,
          editionId: indexed.editionId,
          language: indexed.language,
          locator: indexed.locator,
          range: indexed.range,
          text: indexed.text,
          score: hit.score,
          source: {
            title: meta.title,
            author: meta.author,
            translator: meta.translator,
            url: meta.url,
            edition: meta.edition,
            rightsStatus: meta.rightsStatus,
            license: meta.license,
            editionKind: meta.editionKind,
            sourceContentSha256: meta.sourceContentSha256,
            contextOnly: meta.contextOnly ?? false,
          },
          textSha256: indexed.textSha256,
        });
      }

      if (hits.some(h => h.source.contextOnly)) warnings.push('Contexto interno pendiente de derechos: no citar textualmente ni redistribuir al jugador.');

      if (truncatedByBudget) {
        warnings.push('Algunos fragmentos fueron omitidos por límite de maxContextChars.');
      }
      if (cappedBySource) {
        warnings.push('Se limitó la extracción máxima por obra para evitar entregas integrales.');
      }

      const responseBody: RagRetrieveResponseBody = {
        schemaVersion: '1.0',
        corpusVersion: resolved.corpusVersion,
        profileVersion: profileCfg.version,
        retrievalMode: snapshot.retrievalMode,
        hits,
        warnings,
      };

      logFn({
        ts: new Date().toISOString(),
        method: req.method,
        path: req.path,
        status: 200,
        code: 'OK',
        tokenId: principal.id,
        profile: input.profile,
        purpose: input.purpose,
        corpusVersion: resolved.corpusVersion,
        hitCount: hits.length,
        durationMs: Date.now() - start,
      });

      res.status(200).json(responseBody);
    } finally {
      quota.release();
    }
  });

  // Catch-all 404 (no HTML fallback, no info leak)
  app.use((req: Request, res: Response) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'Ruta no disponible en el servicio RAG.',
      },
    });
  });

  return app;
}
