import test from 'node:test';
import assert from 'node:assert/strict';
import manifestRaw from '../data/booksManifest.json';
import type { BookManifestItem } from '../types/books';
import { getSeoMetadata, EDUCATIONAL_MOTIFS } from './seo';
import { listAuthorizedStaticRoutes, parseAppRoute } from './routing';
import { T42_FORMATIVE_PRESETS } from '../data/t42Catalog';

const manifest = manifestRaw as BookManifestItem[];
const get = (p:string) => getSeoMetadata(parseAppRoute(p,manifest),manifest);

test('SEO preserves historical canonical URLs and aliases without duplicates',()=>{
  assert.equal(get('/so/').canonical,'https://www.alawise.es/');
  assert.equal(get('/manifiesto/').canonical,'https://www.alawise.es/1-s/');
  assert.equal(get('/libro/divina-commedia').canonical,'https://www.alawise.es/divina-comedia/divina-commedia/');
  assert.equal(get('/divina-commedia').canonical,'https://www.alawise.es/divina-comedia/divina-commedia/');
  assert.equal(get('/libro/edipo-rey-oedipus-the-king').canonical,'https://www.alawise.es/edipo-rey-oedipus-the-king/');
  assert.equal(get('/openminds-rag').canonical,'https://www.alawise.es/rag/');
  assert.equal(get('/404').canonical,null);
  assert.match(get('/404').robots,/noindex/);
  assert.match(get('/').description,/38 volúmenes/);
  assert.ok(!get('/1-s/').description.includes('@'));
  for(const route of listAuthorizedStaticRoutes(manifest)) {
    const meta=get('/'+route+'/');
    assert.ok(meta.title && meta.description && meta.canonical,route);
  }
});

test('all four formative profiles have original, non-quoting educational metadata; protected Destiny excluded',()=>{
  const slugs=new Set(T42_FORMATIVE_PRESETS.flatMap(p=>p.ragConfig.selectedSlugs));
  assert.equal(slugs.size,32);
  for(const slug of slugs) {
    const meta=get('/libro/'+slug);
    assert.ok(EDUCATIONAL_MOTIFS[slug],slug);
    assert.match(meta.description,/Aplicaciones formativas:/);
    assert.equal(meta.type,'book');
    assert.equal(meta.robots,'index, follow');
  }
  for(const slug of ['how-to-win-games-and-influence-destiny','how-to-win-games-and-influence-destiny-book-ii','the-book-of-changes','the-masters-of-destiny']) {
    const meta=get('/libro/'+slug);
    assert.match(meta.robots,/noindex/);
    assert.ok(!meta.structuredData);
    assert.ok(!meta.description.includes('Aplicaciones formativas:'));
  }
});
