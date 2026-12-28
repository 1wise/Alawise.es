import fs from 'node:fs';
import path from 'node:path';
import type { LocalModelEndpointConfig, LocalModelEngineKey } from './types';

export interface RagApiConfig {
  bindHost: string;
  port: number;
  editorBindHost: string;
  editorPort: number;
  editorStaticDir: string;
  indexDir: string;
  revisionsFile: string;
  corpusVersion: string;
  tokensFile: string | null;
  allowedIps: string[];
  requestTimeoutMs: number;
  editorTimeoutMs: number;
  editorMaxConcurrencyPerEngine: number;
  localModels: Record<LocalModelEngineKey, LocalModelEndpointConfig>;
  configSourcePath: string | null;
}

interface RawLocalModelEntry {
  url?: unknown;
  modelId?: unknown;
}

interface RawJsonConfig {
  bindHost?: unknown;
  port?: unknown;
  editorBindHost?: unknown;
  editorPort?: unknown;
  editorStaticDir?: unknown;
  indexDir?: unknown;
  revisionsFile?: unknown;
  corpusVersion?: unknown;
  tokensFile?: unknown;
  allowedIps?: unknown;
  requestTimeoutMs?: unknown;
  editorTimeoutMs?: unknown;
  editorMaxConcurrencyPerEngine?: unknown;
  localModels?: {
    gemma?: RawLocalModelEntry;
    deepseek?: RawLocalModelEntry;
    gptOss?: RawLocalModelEntry;
  };
}

const DEFAULT_CONFIG = {
  bindHost: '127.0.0.1',
  port: 8787,
  editorBindHost: '127.0.0.1',
  editorPort: 8788,
  indexDir: './rag-index',
  revisionsFile: './rag-index/editorial-revisions.json',
  corpusVersion: '2026-12-28-excalibur-v1',
  tokensFile: null as string | null,
  allowedIps: ['127.0.0.1', '::1'],
  requestTimeoutMs: 5000,
  editorTimeoutMs: 300000,
  editorMaxConcurrencyPerEngine: 1,
};

function resolveRelativeToBase(filePath: string, baseDir: string): string {
  return path.isAbsolute(filePath) ? path.resolve(filePath) : path.resolve(baseDir, filePath);
}

function normalizeModelBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid local model URL: "${trimmed}"`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Unsupported protocol for local model URL: "${parsed.protocol}"`);
  }
  if (!parsed.pathname.endsWith('/v1')) {
    throw new Error(`Local model base URL must include /v1 suffix: "${trimmed}"`);
  }
  return trimmed;
}

/**
 * Loads server-side configuration from a JSON file (ALAWISE_RAG_CONFIG_FILE or rag-api/config.json),
 * with optional process.env overrides including the six Excalibur local model variables:
 *   ALAWISE_MODEL_GEMMA_URL / ALAWISE_MODEL_GEMMA_ID
 *   ALAWISE_MODEL_DEEPSEEK_URL / ALAWISE_MODEL_DEEPSEEK_ID
 *   ALAWISE_MODEL_GPT_OSS_URL / ALAWISE_MODEL_GPT_OSS_ID
 * Never loaded or bundled into the public frontend.
 */
export function loadRagApiConfig(options?: {
  configFile?: string;
  rootDir?: string;
  env?: NodeJS.ProcessEnv;
}): RagApiConfig {
  const env = options?.env ?? process.env;
  const rootDir = path.resolve(options?.rootDir ?? path.resolve(import.meta.dirname, '..'));

  const explicitPath = options?.configFile || env.ALAWISE_RAG_CONFIG_FILE;
  const defaultLocalPath = path.resolve(rootDir, 'rag-api/config.json');

  let chosenPath: string | null = null;
  let parsed: RawJsonConfig = {};

  if (explicitPath) {
    const resolved = resolveRelativeToBase(explicitPath, rootDir);
    if (!fs.existsSync(resolved)) {
      throw new Error(`RAG config file not found: ${resolved}`);
    }
    chosenPath = resolved;
    parsed = JSON.parse(fs.readFileSync(resolved, 'utf8')) as RawJsonConfig;
  } else if (fs.existsSync(defaultLocalPath)) {
    chosenPath = defaultLocalPath;
    parsed = JSON.parse(fs.readFileSync(defaultLocalPath, 'utf8')) as RawJsonConfig;
  }

  const baseDirForPaths = chosenPath ? path.dirname(chosenPath) : rootDir;

  const bindHost =
    (env.ALAWISE_RAG_BIND_HOST?.trim() ||
      (typeof parsed.bindHost === 'string' && parsed.bindHost.trim())) ||
    DEFAULT_CONFIG.bindHost;

  const rawPort =
    env.ALAWISE_RAG_PORT !== undefined
      ? Number.parseInt(env.ALAWISE_RAG_PORT, 10)
      : typeof parsed.port === 'number'
      ? parsed.port
      : DEFAULT_CONFIG.port;
  const port =
    Number.isInteger(rawPort) && rawPort >= 1 && rawPort <= 65535 ? rawPort : DEFAULT_CONFIG.port;

  const editorBindHost =
    (env.ALAWISE_EDITOR_BIND_HOST?.trim() ||
      (typeof parsed.editorBindHost === 'string' && parsed.editorBindHost.trim())) ||
    DEFAULT_CONFIG.editorBindHost;

  const rawEditorPort =
    env.ALAWISE_EDITOR_PORT !== undefined
      ? Number.parseInt(env.ALAWISE_EDITOR_PORT, 10)
      : typeof parsed.editorPort === 'number'
      ? parsed.editorPort
      : DEFAULT_CONFIG.editorPort;
  const editorPort =
    Number.isInteger(rawEditorPort) && rawEditorPort >= 1 && rawEditorPort <= 65535
      ? rawEditorPort
      : DEFAULT_CONFIG.editorPort;

  const rawIndexDir =
    (env.ALAWISE_RAG_INDEX_DIR?.trim() ||
      (typeof parsed.indexDir === 'string' && parsed.indexDir.trim())) ||
    DEFAULT_CONFIG.indexDir;
  const indexDir = resolveRelativeToBase(
    rawIndexDir,
    env.ALAWISE_RAG_INDEX_DIR ? rootDir : baseDirForPaths
  );

  const rawRevisionsFile =
    (env.ALAWISE_EDITOR_REVISIONS_FILE?.trim() ||
      (typeof parsed.revisionsFile === 'string' && parsed.revisionsFile.trim())) ||
    DEFAULT_CONFIG.revisionsFile;
  const revisionsFile = resolveRelativeToBase(
    rawRevisionsFile,
    env.ALAWISE_EDITOR_REVISIONS_FILE ? rootDir : baseDirForPaths
  );

  const corpusVersion =
    (env.ALAWISE_RAG_CORPUS_VERSION?.trim() ||
      (typeof parsed.corpusVersion === 'string' && parsed.corpusVersion.trim())) ||
    DEFAULT_CONFIG.corpusVersion;

  const rawTokensFile =
    env.ALAWISE_RAG_TOKENS_FILE?.trim() ||
    (typeof parsed.tokensFile === 'string' && parsed.tokensFile.trim()) ||
    null;
  const tokensFile = rawTokensFile
    ? resolveRelativeToBase(
        rawTokensFile,
        env.ALAWISE_RAG_TOKENS_FILE ? rootDir : baseDirForPaths
      )
    : null;

  let allowedIps: string[] = [...DEFAULT_CONFIG.allowedIps];
  if (env.ALAWISE_RAG_ALLOWED_IPS !== undefined) {
    allowedIps = env.ALAWISE_RAG_ALLOWED_IPS.split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  } else if (Array.isArray(parsed.allowedIps)) {
    allowedIps = parsed.allowedIps
      .filter((v): v is string => typeof v === 'string')
      .map((s) => s.trim())
      .filter(Boolean);
  }

  const rawTimeout =
    env.ALAWISE_RAG_TIMEOUT_MS !== undefined
      ? Number.parseInt(env.ALAWISE_RAG_TIMEOUT_MS, 10)
      : typeof parsed.requestTimeoutMs === 'number'
      ? parsed.requestTimeoutMs
      : DEFAULT_CONFIG.requestTimeoutMs;
  const requestTimeoutMs =
    Number.isInteger(rawTimeout) && rawTimeout >= 500 && rawTimeout <= 60_000
      ? rawTimeout
      : DEFAULT_CONFIG.requestTimeoutMs;

  const rawEditorTimeout =
    env.ALAWISE_EDITOR_TIMEOUT_MS !== undefined
      ? Number.parseInt(env.ALAWISE_EDITOR_TIMEOUT_MS, 10)
      : typeof parsed.editorTimeoutMs === 'number'
      ? parsed.editorTimeoutMs
      : DEFAULT_CONFIG.editorTimeoutMs;
  const editorTimeoutMs =
    Number.isInteger(rawEditorTimeout) && rawEditorTimeout >= 500 && rawEditorTimeout <= 480_000
      ? rawEditorTimeout
      : DEFAULT_CONFIG.editorTimeoutMs;

  const rawMaxConc =
    typeof parsed.editorMaxConcurrencyPerEngine === 'number'
      ? parsed.editorMaxConcurrencyPerEngine
      : DEFAULT_CONFIG.editorMaxConcurrencyPerEngine;
  const editorMaxConcurrencyPerEngine =
    Number.isInteger(rawMaxConc) && rawMaxConc >= 1 && rawMaxConc <= 4
      ? rawMaxConc
      : DEFAULT_CONFIG.editorMaxConcurrencyPerEngine;

  const gemmaUrlRaw =
    env.ALAWISE_MODEL_GEMMA_URL ??
    (typeof parsed.localModels?.gemma?.url === 'string' ? parsed.localModels.gemma.url : '');
  const gemmaIdRaw =
    env.ALAWISE_MODEL_GEMMA_ID ??
    (typeof parsed.localModels?.gemma?.modelId === 'string' ? parsed.localModels.gemma.modelId : '');

  const deepseekUrlRaw =
    env.ALAWISE_MODEL_DEEPSEEK_URL ??
    (typeof parsed.localModels?.deepseek?.url === 'string' ? parsed.localModels.deepseek.url : '');
  const deepseekIdRaw =
    env.ALAWISE_MODEL_DEEPSEEK_ID ??
    (typeof parsed.localModels?.deepseek?.modelId === 'string'
      ? parsed.localModels.deepseek.modelId
      : '');

  const gptOssUrlRaw =
    env.ALAWISE_MODEL_GPT_OSS_URL ??
    (typeof parsed.localModels?.gptOss?.url === 'string' ? parsed.localModels.gptOss.url : '');
  const gptOssIdRaw =
    env.ALAWISE_MODEL_GPT_OSS_ID ??
    (typeof parsed.localModels?.gptOss?.modelId === 'string'
      ? parsed.localModels.gptOss.modelId
      : '');

  const localModels: Record<LocalModelEngineKey, LocalModelEndpointConfig> = {
    gemma: {
      engine: 'gemma',
      label: 'Gemma 3 12B — Catalogar',
      operation: 'catalog',
      baseUrl: normalizeModelBaseUrl(gemmaUrlRaw),
      modelId: gemmaIdRaw.trim(),
    },
    deepseek: {
      engine: 'deepseek',
      label: 'DeepSeek R1 Distill Qwen 7B — Contrastar',
      operation: 'contrast',
      baseUrl: normalizeModelBaseUrl(deepseekUrlRaw),
      modelId: deepseekIdRaw.trim(),
    },
    gpt_oss: {
      engine: 'gpt_oss',
      label: 'GPT-OSS 20B — Probar formación',
      operation: 'test_preset',
      baseUrl: normalizeModelBaseUrl(gptOssUrlRaw),
      modelId: gptOssIdRaw.trim(),
    },
  };

  return {
    bindHost,
    port,
    editorBindHost,
    editorPort,
    editorStaticDir: parsed.editorStaticDir && typeof parsed.editorStaticDir === 'string' ? resolveRelativeToBase(parsed.editorStaticDir, baseDirForPaths) : path.join(rootDir, 'dist'),
    indexDir,
    revisionsFile,
    corpusVersion,
    tokensFile,
    allowedIps,
    requestTimeoutMs,
    editorTimeoutMs,
    editorMaxConcurrencyPerEngine,
    localModels,
    configSourcePath: chosenPath,
  };
}
