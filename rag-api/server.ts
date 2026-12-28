import { ServiceTokenAuthenticator } from './auth';
import { loadRagApiConfig } from './config';
import { ReadOnlyCorpusIndexStore } from './indexStore';
import { createRagApiApp } from './app';

const config = loadRagApiConfig();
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
const app = createRagApiApp({
  store,
  authenticator,
  requestTimeoutMs: config.requestTimeoutMs,
});

const server = app.listen(config.port, config.bindHost, () => {
  const health = store.getActiveHealth();
  process.stdout.write(
    JSON.stringify({
      event: 'rag_api_started',
      bindHost: config.bindHost,
      port: config.port,
      indexReady: health.indexReady,
      activeCorpusVersion: health.activeCorpusVersion,
      retrievalMode: health.retrievalMode,
    }) + '\n'
  );
});

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    server.close(() => process.exit(0));
  });
}
