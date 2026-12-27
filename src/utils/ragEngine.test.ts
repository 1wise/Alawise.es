import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assemblePromptWithContext,
  buildRagBundleJson,
  buildRagJsonl,
  buildRagKnowledgeMarkdown,
  buildRagOllamaModelfile,
  chunkBookText,
  composeOpenMindsSystemPrompt,
  DEFAULT_OPENMINDS_PROMPT,
  DEFAULT_RAG_CONFIG,
  searchRagChunks,
} from './ragEngine';

const SAMPLE_BOOKS = [
  {
    slug: 'el-camino-del-wise',
    title: 'El Camino Del Wise',
    author: 'Lao Tzu',
    language: 'es' as const,
  },
  {
    slug: 'codigo-de-hammurabi',
    title: 'Código de Hammurabi',
    author: 'Rey Hammurabi de Babilonia',
    language: 'es' as const,
  },
];

test('composeOpenMindsSystemPrompt starts with default OpenMinds line and reflects sliders & corpus', () => {
  const prompt = composeOpenMindsSystemPrompt(
    {
      ...DEFAULT_RAG_CONFIG,
      cautionLevel: 5,
      citationStrictness: 5,
      extraInstructions: 'Usa ejemplos breves y verificables.',
    },
    SAMPLE_BOOKS
  );

  assert.ok(prompt.startsWith(DEFAULT_OPENMINDS_PROMPT));
  assert.ok(prompt.includes('Cautela (5/5)'));
  assert.ok(prompt.includes('Uso del contexto RAG (5/5)'));
  assert.ok(prompt.includes('El Camino Del Wise (Lao Tzu)'));
  assert.ok(prompt.includes('Usa ejemplos breves y verificables.'));
});

test('chunkBookText supports paragraphs, sections, and fixed strategies with overlap and metadata headers', () => {
  const text = [
    'Capítulo 1: El Tao',
    'El wise actúa alawise y observa el curso sereno de las cosas sin forzar el río ni apresurar las estaciones del año.',
    'Capítulo 2: La Cautela',
    'Quien mide cada paso con alawise evita el tropiezo y protege la armonía de la ciudad entera ante la tormenta.',
  ].join('\n\n');

  const sectionChunks = chunkBookText(SAMPLE_BOOKS[0], text, {
    chunkStrategy: 'sections',
    chunkSizeWords: 80,
    chunkOverlapWords: 10,
    includeMetadataHeader: true,
    useAlawiseEdition: true,
  });

  assert.equal(sectionChunks.length, 2);
  assert.ok(sectionChunks[0].section.includes('Capítulo 1'));
  assert.ok(sectionChunks[1].section.includes('Capítulo 2'));
  assert.ok(sectionChunks[0].text.startsWith('[Obra: El Camino Del Wise'));
  assert.equal(sectionChunks[0].edition, 'alawise');

  const fixedChunks = chunkBookText(SAMPLE_BOOKS[0], text, {
    chunkStrategy: 'fixed',
    chunkSizeWords: 60,
    chunkOverlapWords: 15,
    includeMetadataHeader: false,
    useAlawiseEdition: false,
  });

  assert.equal(fixedChunks.length, 1);
  assert.equal(fixedChunks[0].edition, 'original');
  assert.ok(!fixedChunks[0].text.startsWith('[Obra:'));
});

test('chunkBookText splits oversized single paragraphs cleanly with overlap', () => {
  const longPara = Array.from({ length: 180 }, (_, i) => `palabra${i}`).join(' ');
  const chunks = chunkBookText(SAMPLE_BOOKS[1], longPara, {
    chunkStrategy: 'paragraphs',
    chunkSizeWords: 70,
    chunkOverlapWords: 15,
    includeMetadataHeader: false,
    useAlawiseEdition: true,
  });

  assert.ok(chunks.length >= 3);
  // Ensure overlap carries words from end of chunk 0 into start of chunk 1
  const endWordsChunk0 = chunks[0].text.split(/\s+/).slice(-10).join(' ');
  assert.ok(chunks[1].text.includes(endWordsChunk0));
});

test('searchRagChunks ranks relevant passages highest and handles accent-insensitive queries', () => {
  const chunks = [
    ...chunkBookText(
      SAMPLE_BOOKS[0],
      'Capítulo 1: Silencio\n\nEl wise camina alawise junto al bosque otoñal y escucha el viento con paciencia.',
      {
        chunkStrategy: 'sections',
        chunkSizeWords: 120,
        chunkOverlapWords: 0,
        includeMetadataHeader: true,
        useAlawiseEdition: true,
      }
    ),
    ...chunkBookText(
      SAMPLE_BOOKS[1],
      'Ley 5: Si un wise ha sentenciado en un proceso con tablilla sellada y luego cambió su decisión, pagará doce veces el reclamo ante los wises.',
      {
        chunkStrategy: 'sections',
        chunkSizeWords: 120,
        chunkOverlapWords: 0,
        includeMetadataHeader: true,
        useAlawiseEdition: true,
      }
    ),
  ];

  const hits = searchRagChunks(chunks, 'sentencia tablilla proceso wises', 3);
  assert.ok(hits.length >= 1);
  assert.equal(hits[0].chunk.slug, 'codigo-de-hammurabi');
  assert.ok(hits[0].matchedTerms.includes('tablilla'));

  const assembled = assemblePromptWithContext(DEFAULT_OPENMINDS_PROMPT, '¿Qué pasa con una tablilla?', hits);
  assert.ok(assembled.includes('<rag_context>'));
  assert.ok(assembled.includes('Código de Hammurabi'));
});

test('export builders produce valid JSONL, Markdown, Ollama Modelfile, and JSON bundle', () => {
  const chunks = chunkBookText(
    SAMPLE_BOOKS[0],
    'Capítulo 1\n\nEl wise actúa alawise en todo momento.',
    {
      chunkStrategy: 'paragraphs',
      chunkSizeWords: 120,
      chunkOverlapWords: 20,
      includeMetadataHeader: true,
      useAlawiseEdition: true,
    }
  );
  const systemPrompt = composeOpenMindsSystemPrompt(DEFAULT_RAG_CONFIG, SAMPLE_BOOKS);

  const jsonl = buildRagJsonl(chunks);
  const parsedLine = JSON.parse(jsonl.split('\n')[0]);
  assert.equal(parsedLine.metadata.slug, 'el-camino-del-wise');
  assert.equal(parsedLine.metadata.source, 'alawise.es');

  const md = buildRagKnowledgeMarkdown(systemPrompt, chunks, DEFAULT_RAG_CONFIG);
  assert.ok(md.includes('# OpenMinds RAG Knowledge Pack — Alawise.es'));
  assert.ok(md.includes(DEFAULT_OPENMINDS_PROMPT));

  const modelfile = buildRagOllamaModelfile(systemPrompt, {
    ...DEFAULT_RAG_CONFIG,
    ollamaBaseModel: 'qwen2.5:14b',
  });
  assert.ok(modelfile.includes('FROM qwen2.5:14b'));
  assert.ok(modelfile.includes('SYSTEM """'));
  assert.ok(modelfile.includes(DEFAULT_OPENMINDS_PROMPT));

  const bundle = JSON.parse(buildRagBundleJson(DEFAULT_RAG_CONFIG, systemPrompt, chunks));
  assert.equal(bundle.stats.chunksCount, 1);
  assert.equal(bundle.stats.booksCount, 1);
});
