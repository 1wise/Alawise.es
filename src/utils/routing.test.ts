import test from 'node:test';
import assert from 'node:assert/strict';
import manifestRaw from '../data/booksManifest.json';
import type { BookManifestItem } from '../types/books';
import {
  buildLegacyRouteMap,
  listAuthorizedStaticRoutes,
  parseAppRoute,
} from './routing';

const MANIFEST = manifestRaw as BookManifestItem[];

test('mandatory legacy flat, nested, and /so/ routes resolve cleanly with and without trailing slash', () => {
  const expectedBookRoutes: [string, string][] = [
    ['/divina-comedia/divina-commedia/', 'divina-commedia'],
    ['/divina-comedia/divina-commedia', 'divina-commedia'],
    ['/kempis/de-imitatione-christi/', 'de-imitatione-christi'],
    ['/kempis/de-imitatione-christi', 'de-imitatione-christi'],
    ['/on-the-art-of-war/dellarte-della-guerra/', 'dellarte-della-guerra'],
    ['/how-to-win-games-and-influence-destiny/the-book-of-changes/', 'the-book-of-changes'],
    ['/how-to-win-games-and-influence-destiny/the-masters-of-destiny/', 'the-masters-of-destiny'],
    [
      '/how-to-win-games-and-influence-destiny/how-to-win-games-and-influence-destiny-book-ii/',
      'how-to-win-games-and-influence-destiny-book-ii',
    ],
    ['/el-camino-del-wise/the-tao-of-programming/', 'the-tao-of-programming'],
    ['/el-camino-del-wise/the-way-of-the-wise/', 'the-way-of-the-wise'],
    ['/fables-de-la-fontaine/', 'fables-de-la-fontaine'],
    ['/libro/fables-de-la-fontaine', 'fables-de-la-fontaine'],
    ['/libro/edipo-rey-oedipus-the-king/', 'edipo-rey-oedipus-the-king'],
  ];

  for (const [pathname, slug] of expectedBookRoutes) {
    const parsed = parseAppRoute(pathname, MANIFEST);
    assert.equal(parsed.view, 'book', `Expected book view for ${pathname}`);
    assert.equal(parsed.slug, slug, `Expected slug ${slug} for ${pathname}`);
  }

  assert.equal(parseAppRoute('/1-s/', MANIFEST).view, 'manifesto');
  assert.equal(parseAppRoute('/1-s', MANIFEST).view, 'manifesto');
  assert.equal(parseAppRoute('/so/', MANIFEST).view, 'home');
  assert.equal(parseAppRoute('/so', MANIFEST).view, 'home');
  assert.equal(parseAppRoute('/rag/', MANIFEST).view, 'rag');
  assert.equal(parseAppRoute('/fuentes/', MANIFEST).view, 'verifier');
});

test('every local alawise.es sourceUrl in booksManifest resolves to its exact slug', () => {
  const legacyMap = buildLegacyRouteMap(MANIFEST);
  let checkedLocalCount = 0;

  for (const item of MANIFEST) {
    const parsedUrl = new URL(item.sourceUrl);
    if (parsedUrl.hostname === 'www.alawise.es' || parsedUrl.hostname === 'alawise.es') {
      checkedLocalCount += 1;
      const withSlash = parsedUrl.pathname.endsWith('/')
        ? parsedUrl.pathname
        : `${parsedUrl.pathname}/`;
      const withoutSlash = withSlash.replace(/\/+$/, '');

      for (const candidate of [withSlash, withoutSlash]) {
        const res = parseAppRoute(candidate, MANIFEST);
        if (item.slug === '1-s') {
          assert.equal(res.view, 'manifesto', `Failed /1-s/ route ${candidate}`);
        } else {
          assert.equal(res.view, 'book', `Expected book for ${candidate}`);
          assert.equal(res.slug, item.slug, `Expected ${item.slug} for ${candidate}`);
        }
      }
    } else {
      // External domain path must NEVER be mapped as a local legacy path
      assert.ok(
        !legacyMap.has(parsedUrl.pathname.replace(/\/+$/, '')),
        `External path ${parsedUrl.pathname} must not be mapped locally`
      );
    }
  }

  assert.equal(checkedLocalCount, 29, 'All 29 legacy alawise.es URLs must be verified');
});

test('unknown paths and external source pathnames resolve to coherent 404 not-found view', () => {
  const invalidPaths = [
    '/ruta-inexistente',
    '/ruta-inexistente/',
    '/libro/obra-inventada',
    '/ebooks/17941',
    '/wiki/Der_Zauberlehrling_(1798)',
    '/assets/no-existe.js',
    '/divina-comedia/otra-cosa/',
  ];

  for (const bad of invalidPaths) {
    const parsed = parseAppRoute(bad, MANIFEST);
    assert.equal(parsed.view, 'not-found', `Expected not-found for ${bad}`);
  }
});

test('listAuthorizedStaticRoutes covers every legacy and catalog route without external paths', () => {
  const routes = listAuthorizedStaticRoutes(MANIFEST);
  assert.ok(routes.includes('1-s'));
  assert.ok(routes.includes('so'));
  assert.ok(routes.includes('divina-comedia/divina-commedia'));
  assert.ok(routes.includes('kempis/de-imitatione-christi'));
  assert.ok(routes.includes('on-the-art-of-war/dellarte-della-guerra'));
  assert.ok(routes.includes('how-to-win-games-and-influence-destiny/the-book-of-changes'));
  assert.ok(routes.includes('el-camino-del-wise/the-tao-of-programming'));
  assert.ok(routes.includes('libro/fables-de-la-fontaine'));
  assert.ok(!routes.some((r) => r.startsWith('ebooks/')));
});
