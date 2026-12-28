import test from 'node:test';
import assert from 'node:assert/strict';
import manifestRaw from '../data/booksManifest.json';
import { T42_FORMATIVE_PRESETS, T42_LIBRARY_EXPANSION } from '../data/t42Catalog';
import type { BookManifestItem } from '../types/books';
import { sha256Hex } from './sha256';
import {
  assemblePromptWithContext,
  buildRagBundleJson,
  buildRagJsonl,
  buildRagKnowledgeMarkdown,
  buildRagOllamaModelfile,
  chunkBookText,
  composeOpenMindsSystemPrompt,
  CORPUS_PRESETS,
  DEFAULT_OPENMINDS_PROMPT,
  DEFAULT_RAG_CONFIG,
  searchRagChunks,
  verifyRagBundleJson,
} from './ragEngine';

const MANIFEST = manifestRaw as BookManifestItem[];

const SAMPLE_BOOKS = [
  {
    slug: 'el-camino-del-wise',
    title: 'El Camino Del Wise',
    author: 'Lao Tzu',
    language: 'es' as const,
    sourceUrl: 'https://www.alawise.es/el-camino-del-wise/',
  },
  {
    slug: 'codigo-de-hammurabi',
    title: 'Código de Hammurabi',
    author: 'Rey Hammurabi de Babilonia',
    language: 'es' as const,
    sourceUrl: 'https://www.alawise.es/codigo-de-hammurabi/',
  },
  {
    slug: 'fables-de-la-fontaine',
    title: 'Fables de La Fontaine — Livre I',
    author: 'Jean de La Fontaine',
    language: 'fr' as const,
    sourceUrl: 'https://www.gutenberg.org/ebooks/17941',
    editionLabel:
      'Livre I íntegro (Fables I–XXII, hasta Le Chêne et le Roseau; texto francés 1668) · Project Gutenberg #17941',
    rightsStatus: 'verified_public_domain' as const,
    licenseLabel: 'Dominio público (Livre I, 1668)',
  },
];

test('sha256Hex matches standard NIST test vectors', () => {
  assert.equal(
    sha256Hex(''),
    'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
  );
  assert.equal(
    sha256Hex('abc'),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
  );
});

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

test('all 4 T42 formative presets resolve every slug in manifest and preserve distinct profiles', () => {
  const manifestSlugs = new Set(MANIFEST.map((b) => b.slug));
  assert.equal(T42_FORMATIVE_PRESETS.length, 4);

  const ids = T42_FORMATIVE_PRESETS.map((p) => p.id);
  assert.deepEqual(ids, ['data', 'systems', 'monitor', 'penetration']);

  const discourses = new Set(T42_FORMATIVE_PRESETS.map((p) => p.discourse));
  const exercises = new Set(T42_FORMATIVE_PRESETS.map((p) => p.fictionalExercise));
  assert.equal(discourses.size, 4);
  assert.equal(exercises.size, 4);

  for (const preset of T42_FORMATIVE_PRESETS) {
    assert.ok(preset.ragConfig.selectedSlugs.length >= 4);
    for (const slug of preset.ragConfig.selectedSlugs) {
      assert.ok(manifestSlugs.has(slug), `Missing slug ${slug} in manifest for preset ${preset.id}`);
      assert.notEqual(slug, '1-s');
      assert.ok(!['1-s', 'how-to-win-games-and-influence-destiny', 'how-to-win-games-and-influence-destiny-book-ii', 'the-book-of-changes', 'the-masters-of-destiny', 'the-psychedelic-experience'].includes(slug));
      assert.equal(preset.ragConfig.useAlawiseEdition, true);
    }
    for (const slug of preset.recommendedExpansionSlugs) {
      assert.ok(
        manifestSlugs.has(slug),
        `Missing expansion slug ${slug} in manifest for preset ${preset.id}`
      );
    }
  }

  // Verify the 9 incorporated T42 expansion works exist in manifest with verified_public_domain
  const incorporated = T42_LIBRARY_EXPANSION.filter((e) => e.slug !== null);
  assert.equal(incorporated.length, 9);
  for (const entry of incorporated) {
    const item = MANIFEST.find((b) => b.slug === entry.slug);
    assert.ok(item, `Incorporated work ${entry.slug} must exist in booksManifest.json`);
    assert.equal(item.rightsStatus, 'verified_public_domain');
  }
});

test('1-s presentation page is hard-excluded from chunks, corpus presets, and bundle exports', () => {
  for (const preset of CORPUS_PRESETS) {
    const resolved = preset.resolveSlugs(MANIFEST);
    assert.ok(!resolved.includes('1-s'), `Preset ${preset.id} must never include 1-s`);
  }

  const fake1sChunks = chunkBookText(
    {
      slug: '1-s',
      title: 'Alawise : Otra forma de decir cautela',
      author: 'Henri W. Sirkia',
      language: 'es',
      sourceUrl: 'https://www.alawise.es/1-s/',
    },
    'panipsys@gmail.com IBAN ES71 0049 4823',
    DEFAULT_RAG_CONFIG
  );
  assert.equal(fake1sChunks.length, 0);

  const bundleRaw = buildRagBundleJson(
    { ...DEFAULT_RAG_CONFIG, selectedSlugs: ['1-s', 'fables-de-la-fontaine'] },
    DEFAULT_OPENMINDS_PROMPT,
    [
      ...chunkBookText(
        SAMPLE_BOOKS[2],
        'Le Loup et l Agneau\n\nLa raison du plus fort est toujours la meilleure.',
        DEFAULT_RAG_CONFIG
      ),
    ],
    { manifest: MANIFEST }
  );
  const bundle = JSON.parse(bundleRaw);
  assert.ok(!bundle.config.selectedSlugs.includes('1-s'));
  assert.ok(!bundleRaw.includes('panipsys@gmail.com'));
  assert.ok(bundle.privacyPolicy.excludedSlugs.includes('1-s'));
  const destinySlugs = ['how-to-win-games-and-influence-destiny', 'how-to-win-games-and-influence-destiny-book-ii', 'the-book-of-changes', 'the-masters-of-destiny'];
  for (const slug of destinySlugs) {
    assert.ok(bundle.privacyPolicy.excludedSlugs.includes(slug));
    assert.equal(chunkBookText({slug, title: 'Fictitious protected work', author: 'Test', language: 'en'}, 'fictional text', DEFAULT_RAG_CONFIG).length, 0);
  }
});

test('strict rights gate blocks pending_review works from textual export while keeping reference metadata', () => {
  const pendingChunks = chunkBookText(
    SAMPLE_BOOKS[0],
    'Capítulo 1\n\nTexto clásico pendiente de revisión de derechos de traducción.',
    DEFAULT_RAG_CONFIG
  );
  const verifiedChunks = chunkBookText(
    SAMPLE_BOOKS[2],
    'Livre I · Fable X\n\nUn Agneau se désaltérait dans le courant d’une onde pure.',
    DEFAULT_RAG_CONFIG
  );

  const allChunks = [...pendingChunks, ...verifiedChunks];

  const jsonlStrict = buildRagJsonl(allChunks, {
    manifest: MANIFEST,
    enforceVerifiedRights: true,
  });
  const lines = jsonlStrict.split('\n').filter(Boolean);
  assert.equal(lines.length, 1);
  assert.equal(JSON.parse(lines[0]).metadata.slug, 'fables-de-la-fontaine');
  assert.equal(JSON.parse(lines[0]).chunk_type, 'text_for_indexing');

  const bundleStrictRaw = buildRagBundleJson(
    { ...DEFAULT_RAG_CONFIG, enforceVerifiedRights: true },
    DEFAULT_OPENMINDS_PROMPT,
    allChunks,
    { manifest: MANIFEST, enforceVerifiedRights: true }
  );
  const bundleStrict = JSON.parse(bundleStrictRaw);
  assert.equal(bundleStrict.chunks.length, 1);
  assert.equal(bundleStrict.chunks[0].slug, 'fables-de-la-fontaine');
  assert.equal(bundleStrict.stats.verifiedBooksCount, 1);
  assert.equal(bundleStrict.stats.referenceOnlyBooksCount, 1);
  const pendingSource = bundleStrict.sources.find(
    (s: { slug: string }) => s.slug === 'el-camino-del-wise'
  );
  assert.equal(pendingSource.exportMode, 'reference_only');
  assert.equal(pendingSource.chunkCount, 0);
});

test('SHA-256 manifest hash is invariant to createdAt and catches content or config tampering', () => {
  const chunks = chunkBookText(
    SAMPLE_BOOKS[2],
    'Livre I · Le Corbeau et le Renard\n\nMaître Corbeau, sur un arbre perché, tenait en son bec un fromage.',
    DEFAULT_RAG_CONFIG
  );
  const prompt = composeOpenMindsSystemPrompt(DEFAULT_RAG_CONFIG, [SAMPLE_BOOKS[2]]);

  const rawA = buildRagBundleJson(DEFAULT_RAG_CONFIG, prompt, chunks, {
    manifest: MANIFEST,
    createdAt: '2026-12-27T10:00:00.000Z',
  });
  const rawB = buildRagBundleJson(DEFAULT_RAG_CONFIG, prompt, chunks, {
    manifest: MANIFEST,
    createdAt: '2026-12-28T23:59:59.000Z',
  });

  const parsedA = JSON.parse(rawA);
  const parsedB = JSON.parse(rawB);
  assert.equal(parsedA.manifest.contentSha256, parsedB.manifest.contentSha256);

  const checkOk = verifyRagBundleJson(rawB);
  assert.equal(checkOk.isValid, true);
  assert.equal(checkOk.computedSha256, parsedA.manifest.contentSha256);

  // Tamper chunk text -> verification must fail
  const tampered = JSON.parse(rawA);
  tampered.chunks[0].text += ' (texto alterado)';
  const checkTampered = verifyRagBundleJson(JSON.stringify(tampered));
  assert.equal(checkTampered.isValid, false);
  assert.notEqual(checkTampered.computedSha256, checkTampered.expectedSha256);

  // Change chunkSizeWords -> hash must differ
  const rawDifferentConfig = buildRagBundleJson(
    { ...DEFAULT_RAG_CONFIG, chunkSizeWords: 180 },
    prompt,
    chunks,
    { manifest: MANIFEST, createdAt: '2026-12-27T10:00:00.000Z' }
  );
  assert.notEqual(
    JSON.parse(rawDifferentConfig).manifest.contentSha256,
    parsedA.manifest.contentSha256
  );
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
  assert.ok(sectionChunks[0].presentationHeader?.startsWith('[Obra: El Camino Del Wise'));
  assert.ok(!sectionChunks[0].text.startsWith('[Obra:'));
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
  assert.equal(fixedChunks[0].presentationHeader, undefined);
  assert.ok(!fixedChunks[0].text.startsWith('[Obra:'));
});

test('searchRagChunks ranks relevant passages highest and assemblePromptWithContext respects maxContextChars', () => {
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

  const assembled = assemblePromptWithContext(
    DEFAULT_OPENMINDS_PROMPT,
    '¿Qué pasa con una tablilla?',
    hits,
    { maxContextChars: 180, literaryAnalogyNotice: true }
  );
  assert.ok(assembled.includes('<rag_context>'));
  assert.ok(assembled.includes('Presupuesto de contexto:'));
  assert.ok(assembled.includes('andamiaje y analogía'));

  const md = buildRagKnowledgeMarkdown(DEFAULT_OPENMINDS_PROMPT, chunks, DEFAULT_RAG_CONFIG);
  assert.ok(md.includes('# OpenMinds RAG Knowledge Pack — Alawise.es'));

  const modelfile = buildRagOllamaModelfile(DEFAULT_OPENMINDS_PROMPT, {
    ...DEFAULT_RAG_CONFIG,
    ollamaBaseModel: 'gpt-oss:20b',
  });
  assert.ok(modelfile.includes('FROM gpt-oss:20b'));
});
