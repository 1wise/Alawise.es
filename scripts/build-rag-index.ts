import path from 'node:path';
import { loadRagApiConfig } from '../rag-api/config';
import {
  buildImmutableCorpusSnapshot,
  loadWorkspaceBooks,
  publishImmutableCorpusSnapshot,
} from '../rag-api/indexBuilder';

const rootDir = path.resolve(import.meta.dirname, '..');
const config = loadRagApiConfig({ rootDir });
const corpusVersion = process.argv[2] || config.corpusVersion;

const books = loadWorkspaceBooks(rootDir);
const snapshot = buildImmutableCorpusSnapshot({
  corpusVersion,
  books,
  editionKind: 'alawise',
  includeUnreviewedContext: true,
});

const publishResult = publishImmutableCorpusSnapshot(config.indexDir, snapshot);

const editionCount = Object.keys(snapshot.editions).length;
const profileSummary = Object.fromEntries(
  Object.entries(snapshot.profiles).map(([id, cfg]) => [
    id,
    { editions: cfg.indexedSourceIds.length, chunks: cfg.chunkCount },
  ])
);

console.log(
  JSON.stringify(
    {
      status: publishResult.outcome,
      corpusVersion: snapshot.corpusVersion,
      retrievalMode: snapshot.retrievalMode,
      editionsIndexed: editionCount,
      contextOnlyEditions: Object.values(snapshot.editions).filter(e => e.contextOnly).length,
      profiles: profileSummary,
      manifestSha256: snapshot.manifestSha256,
    },
    null,
    2
  )
);
