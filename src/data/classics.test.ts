import test from 'node:test';
import assert from 'node:assert/strict';
import manifest from './booksManifest.json';
import { CLASSIC_ORIGINALS, originalApproval } from './classics';
import { getEffectiveSourceReview, isSourceRedistributable } from '../utils/ragCore';
import type { BookManifestItem } from '../types/books';
const books=manifest as BookManifestItem[];
test('31 entradas clásicas aprobadas y seis pendientes de derechos; una institucional',()=>{
 assert.equal(books.length,38);
 assert.equal(Object.keys(CLASSIC_ORIGINALS).length,31);
 assert.equal(books.filter(b=>originalApproval(b.slug)).length,31);
 for(const slug of ['1-s','a-los-pies-del-maestro','the-psychedelic-experience','the-tao-of-programming','how-to-win-games-and-influence-destiny','how-to-win-games-and-influence-destiny-book-ii','the-masters-of-destiny'])assert.equal(originalApproval(slug),undefined,slug);
});
test('la aprobación del original no habilita una traducción sin cotejo',()=>{
 for(const slug of ['el-profeta','codigo-de-hammurabi','divina-comedia']){
  const book=books.find(b=>b.slug===slug)!;assert.ok(originalApproval(slug));
  assert.equal(isSourceRedistributable(getEffectiveSourceReview(book)),false);
 }
 const verified=books.filter(b=>isSourceRedistributable(getEffectiveSourceReview(b)));
 assert.equal(verified.length,10);
 assert.ok(verified.some(b=>b.slug==='the-light-of-asia'));
 assert.equal(isSourceRedistributable(getEffectiveSourceReview(books.find(b=>b.slug==='1-s')!)),false);
});
