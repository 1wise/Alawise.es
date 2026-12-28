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
