import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  chunkBookText,
  normalizeForUnicodeSearch,
  searchRagChunks,
  tokenizeForSearch,
} from './ragCore';

function nodeSha256(text: string): string {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

test('tokenizeForSearch handles Spanish accents, monotonic/polytonic Greek, Cyrillic, Arabic, and CJK without ASCII loss', () => {
  // Spanish with & without accents
  assert.deepEqual(
    tokenizeForSearch('crónica y acción con sabiduría'),
    tokenizeForSearch('cronica y accion con sabiduria')
  );

  // Polytonic vs monotonic Greek + final sigma canonicalization
  const polytonic = tokenizeForSearch('Οἰδίπους τύραννος καὶ σοφία λόγος');
  const monotonic = tokenizeForSearch('Οιδίπους τύραννος και σοφια λογος');
  assert.ok(polytonic.length >= 4, `Expected Greek tokens, got ${JSON.stringify(polytonic)}`);
  assert.deepEqual(polytonic, monotonic);
  assert.ok(polytonic.includes('οιδιπουσ'));
  assert.ok(polytonic.includes('σοφια'));

  // Cyrillic
  const cyrillic = tokenizeForSearch('Мудрость, осторожность и проверка источников');
  assert.ok(cyrillic.includes('мудрость'));
  assert.ok(cyrillic.includes('осторожность'));
  assert.ok(cyrillic.includes('проверка'));

  // Arabic & CJK
  const arabic = tokenizeForSearch('الحكمة والمراجعة الدقيقة');
  assert.ok(arabic.length >= 2);
  const cjk = tokenizeForSearch('道可道非常道 智慧');
  assert.ok(cjk.includes('道'));
  assert.ok(cjk.includes('智慧') || (cjk.includes('智') && cjk.includes('慧')));

  // Search-only normalization helper leaves caller input untouched
  const original = 'Οἰδίπους — Crónica de prudencia';
  const normalized = normalizeForUnicodeSearch(original);
  assert.equal(original, 'Οἰδίπους — Crónica de prudencia');
  assert.ok(normalized.includes('οιδιπουσ'));
});

test('searchRagChunks preserves original UTF-8 text byte-for-byte, respects optional language filter, and ranks deterministically', () => {
  const greekOriginal = 'Κεφάλαιο 1\n\nΟἰδίπους ἐρωτᾷ τὸν ἄγγελον περὶ σοφίας καὶ μαρτύρων.';
  const spanishOriginal = 'Capítulo 1\n\nLa crónica compara dos testimonios independientes sobre la acción.';
  const russianOriginal = 'Глава 1\n\nОсторожность требует проверки каждого свидетельства без спешки.';

  const opts = {
    chunkStrategy: 'paragraphs' as const,
    chunkSizeWords: 120,
    chunkOverlapWords: 0,
    includeMetadataHeader: false,
    useAlawiseEdition: false,
  };

  const chunks = [
    ...chunkBookText(
      {
        slug: 'fict-greek',
        title: 'Testigo Helénico',
        author: 'Archivo Ficticio',
        language: 'el',
        rightsStatus: 'verified_public_domain',
      },
      greekOriginal,
      opts
    ),
    ...chunkBookText(
      {
        slug: 'fict-spanish',
        title: 'Crónica de Prueba',
        author: 'Archivo Ficticio',
        language: 'es',
        rightsStatus: 'verified_public_domain',
      },
      spanishOriginal,
      opts
    ),
    ...chunkBookText(
      {
        slug: 'fict-russian',
        title: 'Свидетельство',
        author: 'Archivo Ficticio',
        language: 'ru',
        rightsStatus: 'verified_public_domain',
      },
      russianOriginal,
      opts
    ),
  ];

  // Polytonic Greek retrieved by unaccented monotonic Greek query; exact UTF-8 preserved
  const greekHits = searchRagChunks(chunks, 'οιδιπους σοφιας', 5);
  assert.equal(greekHits.length, 1);
  assert.equal(greekHits[0].chunk.slug, 'fict-greek');
  assert.equal(greekHits[0].chunk.text, greekOriginal);
  assert.equal(greekHits[0].chunk.textSha256, nodeSha256(greekOriginal));
  assert.equal(greekHits[0].chunk.language, 'el');

  // Unaccented Spanish query retrieves accented Spanish text without altering accents
  const esHits = searchRagChunks(chunks, 'cronica accion testimonios', 5);
  assert.equal(esHits.length, 1);
  assert.equal(esHits[0].chunk.slug, 'fict-spanish');
  assert.equal(esHits[0].chunk.text, spanishOriginal);
  assert.equal(esHits[0].chunk.textSha256, nodeSha256(spanishOriginal));

  // Cyrillic query retrieves Russian text verbatim
  const ruHits = searchRagChunks(chunks, 'осторожность проверки', 5);
  assert.equal(ruHits.length, 1);
  assert.equal(ruHits[0].chunk.slug, 'fict-russian');
  assert.equal(ruHits[0].chunk.text, russianOriginal);

  // Explicit optional language filter works, while default imposes no language filter
  const filteredEmpty = searchRagChunks(chunks, 'οιδιπους σοφιας', 5, { language: 'es' });
  assert.equal(filteredEmpty.length, 0);

  const filteredMatch = searchRagChunks(chunks, 'οιδιπους σοφιας', 5, { language: 'el' });
  assert.equal(filteredMatch.length, 1);

  // Determinism check: repeated queries yield identical scores and ordering
  const runA = searchRagChunks(chunks, 'cronica accion', 5);
  const runB = searchRagChunks(chunks, 'cronica accion', 5);
  assert.deepEqual(runA, runB);
});

test('Correction A: exact UTF-8 byte ranges preserve NFD decomposed polytonic Greek, double spaces, tabs, and significant newlines across fixed, paragraphs, sections, and overlap', () => {
  // Decomposed NFD polytonic Greek + double spaces + tab + significant line breaks
  const nfdGreekWord = 'Οἰδίπους'.normalize('NFD');
  const nfdWisdom = 'σοφίας'.normalize('NFD');
  const syntheticOriginal = [
    'Κεφάλαιο I',
    '',
    `${nfdGreekWord}  ἐρωτᾷ\tτὸν ἄγγελον περὶ ${nfdWisdom}.`,
    'Δεύτερος στίχος  με\tδιπλό κενό και αλλαγή γραμμής.',
    '',
    'Κεφάλαιο II',
    '',
    `La crónica  exacta\tconserva ${nfdWisdom}  sin recomponer espacios`,
    'ni cortar versos ni alterar bytes UTF-8 originales en ningún segmento del bloque.',
    '',
    `Tercer párrafo con ${nfdGreekWord}  y\tverificación de solapes contiguos entre fragmentos largos para probar partición fija y por párrafos.`,
  ].join('\n');

  const syntheticBuf = Buffer.from(syntheticOriginal, 'utf8');
  const book = {
    slug: 'fict-nfd-exact',
    title: 'Edición NFD Exacta',
    author: 'Archivo Ficticio',
    language: 'el' as const,
    rightsStatus: 'verified_public_domain' as const,
  };

  const strategies: Array<{
    name: string;
    chunkStrategy: 'fixed' | 'paragraphs' | 'sections';
    chunkSizeWords: number;
    chunkOverlapWords: number;
  }> = [
    { name: 'paragraphs+overlap', chunkStrategy: 'paragraphs', chunkSizeWords: 16, chunkOverlapWords: 4 },
    { name: 'fixed+overlap', chunkStrategy: 'fixed', chunkSizeWords: 14, chunkOverlapWords: 4 },
    { name: 'sections+overlap', chunkStrategy: 'sections', chunkSizeWords: 18, chunkOverlapWords: 3 },
  ];

  for (const strat of strategies) {
    const chunksNoHeader = chunkBookText(book, syntheticOriginal, {
      chunkStrategy: strat.chunkStrategy,
      chunkSizeWords: strat.chunkSizeWords,
      chunkOverlapWords: strat.chunkOverlapWords,
      includeMetadataHeader: false,
      useAlawiseEdition: false,
    });
    const chunksWithHeader = chunkBookText(book, syntheticOriginal, {
      chunkStrategy: strat.chunkStrategy,
      chunkSizeWords: strat.chunkSizeWords,
      chunkOverlapWords: strat.chunkOverlapWords,
      includeMetadataHeader: true,
      useAlawiseEdition: false,
    });

    assert.ok(chunksNoHeader.length >= 2, `Expected multiple chunks for ${strat.name}`);
    assert.equal(chunksNoHeader.length, chunksWithHeader.length);

    for (let i = 0; i < chunksNoHeader.length; i++) {
      const cNo = chunksNoHeader[i];
      const cYes = chunksWithHeader[i];

      // 1. Canonical quote and hash MUST be identical whether metadata header is enabled or not
      assert.equal(cNo.text, cYes.text, `Header toggle altered canonical text in ${strat.name}`);
      assert.equal(cNo.textSha256, cYes.textSha256, `Header toggle altered textSha256 in ${strat.name}`);
      assert.equal(cNo.presentationHeader, undefined);
      assert.ok(cYes.presentationHeader && cYes.presentationHeader.includes('[Obra:'));

      // 2. Exact UTF-16 slice equals chunk.text verbatim
      assert.equal(
        syntheticOriginal.slice(cNo.startOffset, cNo.endOffset),
        cNo.text,
        `UTF-16 range mismatch in ${strat.name} chunk ${cNo.id}`
      );

      // 3. Exact UTF-8 byte slice equals chunk.text verbatim and SHA-256 matches
      const byteSlice = syntheticBuf.subarray(cNo.startByte, cNo.endByte).toString('utf8');
      assert.equal(byteSlice, cNo.text, `UTF-8 byte range mismatch in ${strat.name} chunk ${cNo.id}`);
      assert.equal(cNo.textSha256, nodeSha256(cNo.text));
      assert.equal(cNo.textSha256, nodeSha256(byteSlice));
    }

    // Verify NFD decomposed Greek + double spaces + tabs + newlines survived intact in at least one chunk
    const joined = chunksNoHeader.map((c) => c.text).join('\n---\n');
    assert.ok(joined.includes(nfdGreekWord), `Lost NFD Greek in ${strat.name}`);
    assert.ok(joined.includes('  '), `Lost double space in ${strat.name}`);
    assert.ok(joined.includes('\t'), `Lost tab in ${strat.name}`);
    assert.ok(joined.includes('\n'), `Lost newline in ${strat.name}`);

    // Equivalent normalized queries retrieve the exact same canonical chunk & hash
    const hitsPoly = searchRagChunks(chunksNoHeader, 'Οἰδίπους σοφίας', 3);
    const hitsMono = searchRagChunks(chunksNoHeader, 'οιδιπους σοφιας', 3);
    assert.ok(hitsPoly.length > 0);
    assert.equal(hitsPoly[0].chunk.id, hitsMono[0].chunk.id);
    assert.equal(hitsPoly[0].chunk.text, hitsMono[0].chunk.text);
    assert.equal(hitsPoly[0].chunk.textSha256, hitsMono[0].chunk.textSha256);
    assert.equal(hitsPoly[0].chunk.startByte, hitsMono[0].chunk.startByte);
    assert.equal(hitsPoly[0].chunk.endByte, hitsMono[0].chunk.endByte);
  }
});

