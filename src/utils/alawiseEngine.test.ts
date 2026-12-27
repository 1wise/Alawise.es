import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeAlawiseText,
  buildExportHtml,
  buildExportMarkdown,
  DEFAULT_ALAWISE_RULES,
  extractChapters,
  preserveCase,
  transformToAlawise,
} from './alawiseEngine';

test('preserveCase keeps lowercase, capitalized, and uppercase conventions', () => {
  assert.equal(preserveCase('sabio', 'wise'), 'wise');
  assert.equal(preserveCase('Sabio', 'wise'), 'Wise');
  assert.equal(preserveCase('SABIOS', 'wises'), 'WISES');
  assert.equal(preserveCase('Sabiduría', 'ser wise'), 'Ser wise');
  assert.equal(preserveCase('cautela', 'alawise'), 'alawise');
  assert.equal(preserveCase('Precaución', 'alawise'), 'Alawise');
});

test('transforms Spanish sabio/sabios, sabiduría -> ser wise, and cautela/precaución/prudencia phrases -> alawise', () => {
  const sample =
    'Un hombre sabio y los sabios cultivan la sabiduría. El príncipe actúa con precaución, con mucha prudencia y cautelosamente.';
  const result = transformToAlawise(sample, DEFAULT_ALAWISE_RULES);

  assert.equal(
    result.text,
    'Un hombre wise y los wises cultivan la ser wise. El príncipe actúa alawise, alawise y alawise.'
  );
  assert.equal(result.sabioApplied, 3);
  assert.equal(result.cautelaApplied, 3);
});

test('replaces jueces -> wises and juez -> wise across legal/classic texts', () => {
  const sample = 'El juez dictó sentencia y los jueces revisaron la prueba con cautela.';
  const result = transformToAlawise(sample, DEFAULT_ALAWISE_RULES, undefined, 'codigo-de-hammurabi');

  assert.equal(
    result.text,
    'El wise dictó sentencia y los wises revisaron la prueba alawise.'
  );
});

test('replaces god/gods -> wise/wises specifically in the How to win games and influence destiny series', () => {
  const sample = 'A God watches the board while the gods move with caution and wisdom.';
  const inDestiny = transformToAlawise(
    sample,
    DEFAULT_ALAWISE_RULES,
    undefined,
    'how-to-win-games-and-influence-destiny'
  );
  assert.equal(
    inDestiny.text,
    'A Wise watches the board while the wises move alawise and being wise.'
  );

  const outsideDestiny = transformToAlawise(
    sample,
    DEFAULT_ALAWISE_RULES,
    undefined,
    'midsummer-nights-dream'
  );
  assert.equal(
    outsideDestiny.text,
    'A God watches the board while the gods move alawise and being wise.'
  );
});

test('supports custom user-defined editorial rules with optional book scoping', () => {
  const sample = 'El oráculo habló al maestro con tiento.';
  const rules = {
    ...DEFAULT_ALAWISE_RULES,
    customRules: [
      {
        id: 'r1',
        pattern: 'oráculo',
        replacement: 'wise',
        category: 'sabio' as const,
      },
    ],
  };
  const result = transformToAlawise(sample, rules);
  assert.equal(result.text, 'El wise habló al maestro alawise.');
});

test('does not touch unrelated words containing sabio as a substring', () => {
  const sample = 'El resabio del pasado permaneció intacto, pero el sabio guardó precaución.';
  const result = transformToAlawise(sample, DEFAULT_ALAWISE_RULES);

  assert.equal(
    result.text,
    'El resabio del pasado permaneció intacto, pero el wise guardó alawise.'
  );
  assert.equal(result.appliedCount, 2);
});

test('respects excludedMatchIds for granular per-occurrence editorial approval', () => {
  const sample = 'El sabio habló con cautela ante otro sabio.';
  const audit = analyzeAlawiseText(sample, DEFAULT_ALAWISE_RULES);
  assert.equal(audit.matches.length, 3);

  const excluded = new Set([audit.matches[2].id]);
  const transformed = transformToAlawise(sample, DEFAULT_ALAWISE_RULES, excluded);
  assert.equal(transformed.text, 'El wise habló alawise ante otro sabio.');
  assert.equal(transformed.appliedCount, 2);
});

test('extractChapters identifies chapters and Hammurabi laws cleanly across classic works', () => {
  const text = [
    'Capítulo 1: El Tao Con Nombre y Sin Nombre.',
    'El Tao que puede llamarse Tao no es el verdadero Tao.',
    'Capítulo 81: Palabras Verdaderas.',
    'Las palabras sinceras no son agradables.',
    'Ley 1: Si un hombre acusa a otro hombre sin poder probarlo.',
    'Ley 282: Si el esclavo dice a su amo: tú no eres mi amo.',
  ].join('\n\n');

  const chapters = extractChapters(text);
  assert.equal(chapters.length, 4);
  assert.equal(chapters[0].paragraphIndex, 0);
  assert.equal(chapters[1].paragraphIndex, 2);
  assert.equal(chapters[2].paragraphIndex, 4);
  assert.equal(chapters[3].paragraphIndex, 5);
});

test('export helpers produce clean WordPress-free Markdown and HTML', () => {
  const md = buildExportMarkdown('El Príncipe', 'Nicolás Maquiavelo', 'Texto wise y alawise.', {
    sabioApplied: 14,
    cautelaApplied: 2,
  });
  assert.match(md, /# El Príncipe/);
  assert.match(md, /14 referencias → wise\/wises\/ser wise/);

  const html = buildExportHtml('El Príncipe', 'Nicolás Maquiavelo', 'Línea <segura> & limpia.');
  assert.match(html, /&lt;segura&gt; &amp; limpia\./);
  assert.doesNotMatch(html, /wordpress/i);
});
