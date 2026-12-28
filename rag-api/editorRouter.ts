import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import type { T42PresetId } from '../src/types/books';
import { NEVER_INDEX_SLUGS } from '../src/utils/ragCore';
import { ServiceTokenAuthenticator, type AuthenticatedPrincipal } from './auth';
import { ReadOnlyCorpusIndexStore } from './indexStore';
import { LocalLlamaServerClient, LocalModelClientError } from './localModels';
import { IdentityQuotaGuard } from './rateLimit';
import {
  ALLOWED_EDITORIAL_OPERATIONS,
  ALLOWED_PROFILE_IDS,
  type EditorAssistDraft,
  type EditorialRevisionRecord,
  type LocalEditorialOperation,
} from './types';

export interface EditorAccessLogEvent {
  ts: string;
  method: string;
  path: string;
  status: number;
  code: string;
  tokenId: string | null;
  operation: string | null;
  profile: string | null;
  modelId: string | null;
  durationMs: number;
}

export interface CreateEditorApiAppOptions {
  store: ReadOnlyCorpusIndexStore;
  authenticator: ServiceTokenAuthenticator;
  modelClient: LocalLlamaServerClient;
  revisionsFile?: string;
  staticDir?: string;
  quotaGuard?: IdentityQuotaGuard;
  requestTimeoutMs?: number;
  onAccessLog?: (event: EditorAccessLogEvent) => void;
}

interface EditorAuthedRequest extends Request {
  principal?: AuthenticatedPrincipal;
}

const ALLOWED_ASSIST_KEYS = new Set([
  'operation',
  'profile',
  'corpusVersion',
  'chunkIds',
  'editorialQuery',
  'proposalToContrast',
]);

const ALLOWED_DECISION_KEYS = new Set(['decision', 'note']);

const MAX_EDITORIAL_QUERY_CHARS = 512;
const MAX_PROPOSAL_CHARS = 2000;
const MAX_CHUNKS_PER_ASSIST = 8;
const MAX_PASSAGE_TOTAL_CHARS = 12_000;
const SAFE_CHUNK_ID_RE = /^[a-z0-9-]+:\d{3,6}$/;
const SAFE_VERSION_RE = /^[a-zA-Z0-9._-]{1,64}$/;

interface ValidatedAssistInput {
  operation: LocalEditorialOperation;
  profile: T42PresetId;
  corpusVersion?: string;
  chunkIds: string[];
  editorialQuery: string;
  proposalToContrast?: string;
}

function validateAssistBody(
  body: unknown
): { ok: true; value: ValidatedAssistInput } | { ok: false; code: string; message: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, code: 'INVALID_REQUEST', message: 'El cuerpo debe ser un objeto JSON válido.' };
  }

  const record = body as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!ALLOWED_ASSIST_KEYS.has(key)) {
      return {
        ok: false,
        code: 'UNKNOWN_FIELD',
        message: `Campo no permitido en asistencia editorial: ${key}.`,
      };
    }
  }

  if (
    typeof record.operation !== 'string' ||
    !(ALLOWED_EDITORIAL_OPERATIONS as readonly string[]).includes(record.operation)
  ) {
    return {
      ok: false,
      code: 'INVALID_OPERATION',
      message: 'Operación no permitida (usa catalog, contrast o test_preset).',
    };
  }

  if (
    typeof record.profile !== 'string' ||
    !(ALLOWED_PROFILE_IDS as readonly string[]).includes(record.profile)
  ) {
    return {
      ok: false,
      code: 'INVALID_PROFILE',
      message: 'Perfil formativo no permitido.',
    };
  }

  if (typeof record.editorialQuery !== 'string') {
    return { ok: false, code: 'INVALID_QUERY', message: 'editorialQuery debe ser texto.' };
  }
  const editorialQuery = record.editorialQuery.trim();
  if (editorialQuery.length === 0 || editorialQuery.length > MAX_EDITORIAL_QUERY_CHARS) {
    return {
      ok: false,
      code: 'INVALID_QUERY_LENGTH',
      message: `editorialQuery debe tener entre 1 y ${MAX_EDITORIAL_QUERY_CHARS} caracteres.`,
    };
  }

  let corpusVersion: string | undefined;
  if (record.corpusVersion !== undefined) {
    if (typeof record.corpusVersion !== 'string' || !SAFE_VERSION_RE.test(record.corpusVersion.trim())) {
      return { ok: false, code: 'INVALID_CORPUS_VERSION', message: 'corpusVersion inválido.' };
    }
    corpusVersion = record.corpusVersion.trim();
  }

  if (!Array.isArray(record.chunkIds) || record.chunkIds.length === 0 || record.chunkIds.length > MAX_CHUNKS_PER_ASSIST) {
    return {
      ok: false,
      code: 'INVALID_CHUNK_IDS',
      message: `chunkIds debe contener entre 1 y ${MAX_CHUNKS_PER_ASSIST} identificadores válidos.`,
    };
  }

  const chunkIds: string[] = [];
  for (const cid of record.chunkIds) {
    if (typeof cid !== 'string' || !SAFE_CHUNK_ID_RE.test(cid)) {
      return {
        ok: false,
        code: 'INVALID_CHUNK_IDS',
        message: 'Cada chunkId debe tener el formato autorizado <slug>:<nnn>.',
      };
    }
    const slugPart = cid.split(':')[0];
    if (NEVER_INDEX_SLUGS.has(slugPart)) {
      return {
        ok: false,
        code: 'FORBIDDEN_SOURCE',
        message: 'La fuente protegida no puede incluirse en el contexto editorial.',
      };
    }
    if (!chunkIds.includes(cid)) chunkIds.push(cid);
  }

  let proposalToContrast: string | undefined;
  if (record.proposalToContrast !== undefined && record.proposalToContrast !== null) {
    if (typeof record.proposalToContrast !== 'string' || record.proposalToContrast.trim().length > MAX_PROPOSAL_CHARS) {
      return {
        ok: false,
        code: 'INVALID_PROPOSAL',
        message: `proposalToContrast no puede superar ${MAX_PROPOSAL_CHARS} caracteres.`,
      };
    }
    proposalToContrast = record.proposalToContrast.trim();
  }

  return {
    ok: true,
    value: {
      operation: record.operation as LocalEditorialOperation,
      profile: record.profile as T42PresetId,
      corpusVersion,
      chunkIds,
      editorialQuery,
      proposalToContrast,
    },
  };
}

function appendRevisionAtomic(revisionsFile: string, record: EditorialRevisionRecord): void {
  const resolved = path.resolve(revisionsFile);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  let existing: EditorialRevisionRecord[] = [];
  if (fs.existsSync(resolved)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(resolved, 'utf8'));
      if (Array.isArray(parsed)) existing = parsed as EditorialRevisionRecord[];
    } catch {
      existing = [];
    }
  }
  existing.push(record);
  const tmp = `${resolved}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmp, JSON.stringify(existing, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, resolved);
}

/**
 * Separated private admin Express app for /editor/v1/* routes.
 * - Completely isolated from /api/v1/rag/* (Camelot tokens with rag:read are ALWAYS denied with 403).
 * - Requires editor:assist for inspection/drafting and editor:write for accepting/rejecting revisions.
 * - Fetches passages strictly by chunkId + corpusVersion from the approved immutable index.
 * - Never exposes internal llama-server URLs, model reasoning, or secrets.
 */
export function createEditorApiApp(options: CreateEditorApiAppOptions): express.Express {
  const app = express();
  const quotaGuard = options.quotaGuard ?? new IdentityQuotaGuard();
  const requestTimeoutMs = Math.max(1000, options.requestTimeoutMs ?? 35_000);
  const drafts = new Map<string, EditorAssistDraft>();
  const revisions: EditorialRevisionRecord[] = [];

  if (options.revisionsFile && fs.existsSync(options.revisionsFile)) {
    try {
      const loaded = JSON.parse(fs.readFileSync(options.revisionsFile, 'utf8'));
      if (Array.isArray(loaded)) revisions.push(...(loaded as EditorialRevisionRecord[]));
    } catch {
      // keep empty in-memory list
    }
  }

  const logFn =
    options.onAccessLog ??
    ((ev: EditorAccessLogEvent) => {
      process.stdout.write(JSON.stringify(ev) + '\n');
    });

  app.disable('x-powered-by');

  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setTimeout(requestTimeoutMs, () => {
      if (!res.headersSent) {
        res.status(504).json({
          error: { code: 'REQUEST_TIMEOUT', message: 'Tiempo de espera excedido en el servicio editorial.' },
        });
      }
    });
    if (req.method === 'OPTIONS') {
      res.status(405).json({
        error: { code: 'METHOD_NOT_ALLOWED', message: 'Servicio editorial privado; CORS no habilitado.' },
      });
      return;
    }
    next();
  });

  app.use(express.json({ limit: '32kb', strict: true }));

  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (err && typeof err === 'object' && 'type' in err && (err as { type?: string }).type === 'entity.parse.failed') {
      res.status(400).json({ error: { code: 'MALFORMED_JSON', message: 'El cuerpo JSON está malformado.' } });
      return;
    }
    next(err);
  });

  const requireEditorScope = (scope: 'editor:assist' | 'editor:write') => {
    return (req: EditorAuthedRequest, res: Response, next: NextFunction) => {
      if (req.query && ('token' in req.query || 'api_key' in req.query || 'access_token' in req.query)) {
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
        req.socket.remoteAddress,
        scope
      );
      if (!auth.ok) {
        logFn({
          ts: new Date().toISOString(),
          method: req.method,
          path: req.path,
          status: auth.httpStatus,
          code: auth.code,
          tokenId: null,
          operation: null,
          profile: null,
          modelId: null,
          durationMs: 0,
        });
        res.status(auth.httpStatus).json({ error: { code: auth.code, message: auth.message } });
        return;
      }

      req.principal = auth.principal;
      next();
    };
  };

  // 1. GET /editor/v1/models — real availability, modelId, operation (NEVER internal URLs)
  app.get('/editor/v1/models', requireEditorScope('editor:assist'), async (req: EditorAuthedRequest, res: Response) => {
    const start = Date.now();
    const models = await options.modelClient.probeAllModels();
    const health = options.store.getActiveHealth();

    logFn({
      ts: new Date().toISOString(),
      method: req.method,
      path: req.path,
      status: 200,
      code: 'OK',
      tokenId: req.principal?.id ?? null,
      operation: 'probe_models',
      profile: null,
      modelId: null,
      durationMs: Date.now() - start,
    });

    res.status(200).json({
      schemaVersion: '1.0',
      indexReady: health.indexReady,
      activeCorpusVersion: health.activeCorpusVersion,
      models,
    });
  });

  // Published index is the only authority for editorial selections. No browser-generated IDs.
  app.get('/editor/v1/chunks', requireEditorScope('editor:assist'), (req: EditorAuthedRequest, res: Response) => {
    const profile = req.query.profile;
    const version = req.query.corpusVersion ?? 'latest';
    const sourceId = req.query.sourceId;
    const offsetRaw = req.query.offset ?? '0';
    if (typeof profile !== 'string' || !(ALLOWED_PROFILE_IDS as readonly string[]).includes(profile) ||
        typeof version !== 'string' || !SAFE_VERSION_RE.test(version) ||
        typeof offsetRaw !== 'string' || !/^\d{1,7}$/.test(offsetRaw) ||
        (sourceId !== undefined && (typeof sourceId !== 'string' || !/^[a-z0-9-]{1,160}$/.test(sourceId)))) {
      res.status(400).json({ error: { code: 'INVALID_SELECTION', message: 'Selección de índice inválida.' } });
      return;
    }
    const principal = req.principal!;
    if (principal.allowedProfiles.size && !principal.allowedProfiles.has(profile as T42PresetId)) {
      res.status(403).json({ error: { code: 'PROFILE_FORBIDDEN', message: 'Perfil no autorizado.' } });
      return;
    }
    const resolved = options.store.resolveVersion(version);
    if (!resolved.ok) {
      res.status(resolved.httpStatus).json({ error: { code: resolved.code, message: resolved.message } });
      return;
    }
    const all = (resolved.snapshot.chunksByProfile[profile as T42PresetId] ?? []).filter(c =>
      !NEVER_INDEX_SLUGS.has(c.sourceId) && Boolean(resolved.snapshot.editions[c.sourceId]));
    const groups = new Map<string, typeof all>();
    for (const c of all) {
      const g = groups.get(c.sourceId) ?? [];
      g.push(c);
      groups.set(c.sourceId, g);
    }
    const sources = [...groups].map(([id, group]) => ({
      id, title: resolved.snapshot.editions[id].title, count: group.length,
      language: resolved.snapshot.editions[id].language, contextOnly: resolved.snapshot.editions[id].contextOnly ?? false,
    }));
    // Round robin between works, so the first page is not dominated by a long book.
    const ordered = sourceId ? (groups.get(sourceId) ?? []) : [];
    if (!sourceId) {
      const rows = [...groups.values()];
      for (let n = 0; n < Math.max(0, ...rows.map(g => g.length)); n++) {
        for (const g of rows) if (g[n]) ordered.push(g[n]);
      }
    }
    const offset = Number(offsetRaw);
    const limit = 40;
    res.json({
      schemaVersion: '1.0', corpusVersion: resolved.corpusVersion, profile,
      sources, total: ordered.length, offset, limit,
      chunks: ordered.slice(offset, offset + limit).map(c => ({
        id: c.chunkId, sourceId: c.sourceId, title: resolved.snapshot.editions[c.sourceId].title,
        section: c.locator, language: c.language, textSha256: c.textSha256, contextOnly: resolved.snapshot.editions[c.sourceId].contextOnly ?? false,
      })),
    });
  });

  // 2. POST /editor/v1/assist — invoke mapped local model over verified index chunkIds
  app.post('/editor/v1/assist', requireEditorScope('editor:assist'), async (req: EditorAuthedRequest, res: Response) => {
    const start = Date.now();
    const principal = req.principal!;

    const quota = quotaGuard.acquire(
      `editor:${principal.id}`,
      principal.rateLimitPerMinute,
      principal.maxConcurrent
    );
    if (!quota.ok) {
      res.setHeader('Retry-After', String(quota.retryAfterSeconds));
      res.status(429).json({ error: { code: quota.code, message: quota.message } });
      return;
    }

    try {
      const validation = validateAssistBody(req.body);
      if (!validation.ok) {
        res.status(400).json({ error: { code: validation.code, message: validation.message } });
        return;
      }
      const input = validation.value;
      if (principal.allowedProfiles.size && !principal.allowedProfiles.has(input.profile)) {
        res.status(403).json({ error: { code: 'PROFILE_FORBIDDEN', message: 'Perfil no autorizado.' } });
        return;
      }

      // Resolve approved immutable corpus snapshot (never trust text sent from client!)
      const resolved = options.store.resolveVersion(input.corpusVersion);
      if (!resolved.ok) {
        res.status(resolved.httpStatus).json({ error: { code: resolved.code, message: resolved.message } });
        return;
      }

      const profileChunks = resolved.snapshot.chunksByProfile[input.profile] ?? [];
      const chunkMap = new Map(profileChunks.map((c) => [c.chunkId, c]));

      const passages: { chunk: (typeof profileChunks)[number]; edition: NonNullable<(typeof resolved.snapshot.editions)[string]> }[] = [];
      let totalPassageChars = 0;

      for (const cid of input.chunkIds) {
        const chunk = chunkMap.get(cid);
        if (!chunk) {
          res.status(400).json({
            error: {
              code: 'UNKNOWN_OR_UNAUTHORIZED_CHUNK',
              message: `El fragmento ${cid} no pertenece al perfil autorizado ni a la versión ${resolved.corpusVersion}.`,
            },
          });
          return;
        }
        const edition = resolved.snapshot.editions[chunk.sourceId];
        if (!edition || NEVER_INDEX_SLUGS.has(chunk.sourceId)) {
          res.status(400).json({
            error: {
              code: 'FORBIDDEN_SOURCE',
              message: `La fuente del fragmento ${cid} no está autorizada para asistencia editorial.`,
            },
          });
          return;
        }
        totalPassageChars += chunk.text.length;
        if (totalPassageChars > MAX_PASSAGE_TOTAL_CHARS) {
          res.status(400).json({
            error: {
              code: 'CONTEXT_SIZE_EXCEEDED',
              message: `El conjunto de fragmentos supera el límite de ${MAX_PASSAGE_TOTAL_CHARS} caracteres.`,
            },
          });
          return;
        }
        passages.push({ chunk, edition });
      }

      const assist = await options.modelClient.runEditorialAssist({
        operation: input.operation,
        profile: input.profile,
        editorialQuery: input.editorialQuery,
        proposalToContrast: input.proposalToContrast,
        passages,
      });

      const draftId = `draft_${crypto.randomBytes(6).toString('hex')}`;
      const draft: EditorAssistDraft = {
        draftId,
        status: 'draft',
        operation: input.operation,
        engine: assist.engine,
        modelId: assist.modelId,
        profile: input.profile,
        corpusVersion: resolved.corpusVersion,
        createdAt: new Date().toISOString(),
        latencyMs: assist.latencyMs,
        isBibliographicValidation: false,
        verifiedReferences: assist.verifiedReferences,
        result: assist.result,
        warnings: [
          'Borrador generado por modelo local; requiere revisión y aceptación explícita del titular.',
          'Esta salida no certifica derechos ni constituye validación bibliográfica.',
        ],
      };

      drafts.set(draftId, draft);

      logFn({
        ts: new Date().toISOString(),
        method: req.method,
        path: req.path,
        status: 200,
        code: 'OK',
        tokenId: principal.id,
        operation: input.operation,
        profile: input.profile,
        modelId: assist.modelId,
        durationMs: Date.now() - start,
      });

      res.status(200).json(draft);
    } catch (err) {
      if (err instanceof LocalModelClientError) {
        logFn({
          ts: new Date().toISOString(),
          method: req.method,
          path: req.path,
          status: err.httpStatus,
          code: err.code,
          tokenId: principal.id,
          operation: null,
          profile: null,
          modelId: null,
          durationMs: Date.now() - start,
        });
        res.status(err.httpStatus).json({ error: { code: err.code, message: err.message } });
        return;
      }
      res.status(500).json({
        error: { code: 'INTERNAL_ERROR', message: 'Error interno al procesar la asistencia editorial.' },
      });
    } finally {
      quota.release();
    }
  });

  // 3. POST /editor/v1/drafts/:draftId/decision — accept or reject a draft (produces immutable editorial revision)
  app.post(
    '/editor/v1/drafts/:draftId/decision',
    requireEditorScope('editor:write'),
    (req: EditorAuthedRequest, res: Response) => {
      const principal = req.principal!;
      const draftId = String(req.params.draftId || '').trim();
      const draft = drafts.get(draftId);
      if (!draft) {
        res.status(404).json({ error: { code: 'DRAFT_NOT_FOUND', message: 'Borrador no encontrado.' } });
        return;
      }

      if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        res.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'Cuerpo JSON inválido.' } });
        return;
      }
      const body = req.body as Record<string, unknown>;
      for (const k of Object.keys(body)) {
        if (!ALLOWED_DECISION_KEYS.has(k)) {
          res.status(400).json({ error: { code: 'UNKNOWN_FIELD', message: `Campo no permitido: ${k}.` } });
          return;
        }
      }

      const decision = body.decision;
      if (decision !== 'accepted' && decision !== 'rejected') {
        res.status(400).json({
          error: { code: 'INVALID_DECISION', message: 'decision debe ser "accepted" o "rejected".' },
        });
        return;
      }

      const note =
        typeof body.note === 'string' && body.note.trim() ? body.note.trim().slice(0, 500) : null;
      const now = new Date().toISOString();
      const revisionId = `rev_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

      draft.status = decision;
      draft.decisionBy = principal.id;
      draft.decisionAt = now;
      draft.revisionId = revisionId;

      const revision: EditorialRevisionRecord = {
        revisionId,
        draftId: draft.draftId,
        operation: draft.operation,
        profile: draft.profile,
        corpusVersion: draft.corpusVersion,
        modelId: draft.modelId,
        decision,
        decidedBy: principal.id,
        decidedAt: now,
        note,
        appliedMetadataOrPreset: decision === 'accepted' ? draft.result : null,
        verifiedReferences: draft.verifiedReferences,
      };

      revisions.push(revision);
      if (options.revisionsFile) {
        appendRevisionAtomic(options.revisionsFile, revision);
      }

      res.status(200).json({
        draft,
        revision,
      });
    }
  );

  // 4. GET /editor/v1/revisions — audit trail of accepted/rejected editorial decisions
  app.get('/editor/v1/revisions', requireEditorScope('editor:assist'), (_req: EditorAuthedRequest, res: Response) => {
    res.status(200).json({
      schemaVersion: '1.0',
      revisions,
    });
  });

  // Serve the compiled private workshop on the very same loopback origin.
  // Keep all unknown API paths as JSON errors; static files never shadow routes.
  if (options.staticDir) {
    const root = path.resolve(options.staticDir);
    app.get('/rag/', (_req, res) => res.sendFile(path.join(root, 'index.html')));
    app.use(express.static(root, { dotfiles: 'deny', index: 'index.html' }));
  }

  app.use((_req: Request, res: Response) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Ruta editorial no disponible.' } });
  });

  return app;
}
