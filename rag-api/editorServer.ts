import { ServiceTokenAuthenticator } from './auth';
import { loadRagApiConfig } from './config';
import { createEditorApiApp } from './editorRouter';
import { ReadOnlyCorpusIndexStore } from './indexStore';
import { LocalLlamaServerClient } from './localModels';

const config = loadRagApiConfig();
if (!['127.0.0.1', '::1'].includes(config.editorBindHost)) {
  throw new Error('El taller editorial debe escuchar exclusivamente en loopback; utiliza un túnel SSH.');
}
const store = new ReadOnlyCorpusIndexStore(config.indexDir);

const effectiveEnv: NodeJS.ProcessEnv = {
  ...process.env,
  ...(config.tokensFile && !process.env.ALAWISE_RAG_TOKENS_FILE
    ? { ALAWISE_RAG_TOKENS_FILE: config.tokensFile }
    : {}),
  ...(config.allowedIps.length > 0 && process.env.ALAWISE_RAG_ALLOWED_IPS === undefined
    ? { ALAWISE_RAG_ALLOWED_IPS: config.allowedIps.join(',') }
    : {}),
};

const authenticator = ServiceTokenAuthenticator.fromEnvironment(effectiveEnv);
const modelClient = new LocalLlamaServerClient({
  endpoints: config.localModels,
  timeoutMs: config.editorTimeoutMs,
  maxConcurrentPerEngine: config.editorMaxConcurrencyPerEngine,
});

const app = createEditorApiApp({
  store,
  authenticator,
  modelClient,
  revisionsFile: config.revisionsFile,
  staticDir: config.editorStaticDir,
  requestTimeoutMs: config.editorTimeoutMs + 5000,
});

const server = app.listen(config.editorPort, config.editorBindHost, () => {
  const health = store.getActiveHealth();
  process.stdout.write(
    JSON.stringify({
      event: 'editor_api_started',
      bindHost: config.editorBindHost,
      port: config.editorPort,
      indexReady: health.indexReady,
      activeCorpusVersion: health.activeCorpusVersion,
    }) + '\n'
  );
});

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    server.close(() => process.exit(0));
  });
}
