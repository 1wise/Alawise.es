import fs from 'node:fs';
import path from 'node:path';

export interface RagApiConfig {
  bindHost: string;
  port: number;
  indexDir: string;
  corpusVersion: string;
  tokensFile: string | null;
  allowedIps: string[];
  requestTimeoutMs: number;
  configSourcePath: string | null;
}

interface RawJsonConfig {
  bindHost?: unknown;
  port?: unknown;
  indexDir?: unknown;
  corpusVersion?: unknown;
  tokensFile?: unknown;
  allowedIps?: unknown;
  requestTimeoutMs?: unknown;
}

const DEFAULT_CONFIG: Omit<RagApiConfig, 'configSourcePath'> = {
  bindHost: '127.0.0.1',
  port: 8787,
  indexDir: './rag-index',
  corpusVersion: '2026-12-28-excalibur-v1',
  tokensFile: null,
  allowedIps: ['127.0.0.1', '::1'],
  requestTimeoutMs: 5000,
};

function resolveRelativeToBase(filePath: string, baseDir: string): string {
  return path.isAbsolute(filePath) ? path.resolve(filePath) : path.resolve(baseDir, filePath);
}

/**
 * Loads server-side configuration from a JSON file (ALAWISE_RAG_CONFIG_FILE or rag-api/config.json),
 * with optional process.env overrides for deployment secrets or runtime overrides.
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
  const port = Number.isInteger(rawPort) && rawPort >= 1 && rawPort <= 65535 ? rawPort : DEFAULT_CONFIG.port;

  const rawIndexDir =
    (env.ALAWISE_RAG_INDEX_DIR?.trim() ||
      (typeof parsed.indexDir === 'string' && parsed.indexDir.trim())) ||
    DEFAULT_CONFIG.indexDir;
  const indexDir = resolveRelativeToBase(
    rawIndexDir,
    env.ALAWISE_RAG_INDEX_DIR ? rootDir : baseDirForPaths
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

  return {
    bindHost,
    port,
    indexDir,
    corpusVersion,
    tokensFile,
    allowedIps,
    requestTimeoutMs,
    configSourcePath: chosenPath,
  };
}
