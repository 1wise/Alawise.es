import test from 'node:test';
import assert from 'node:assert/strict';
import meta from '../../public/catalogo-editorial.json';
import { T42_LIBRARY_EXPANSION } from './t42Catalog';
import { BOOKS_MANIFEST } from './catalog';

test('cuatro fichas bibliográficas visibles en ampliación sin textos habilitados',()=>{
 assert.equal(meta.entries.length,4);
 assert.equal(meta.ragTextAllowed,false);assert.equal(meta.textIncluded,false);
 assert.equal(BOOKS_MANIFEST.length,38);
 for (const item of meta.entries) {
  assert.equal(item.slug,null); assert.equal(item.rightsStatus,'reference_only');
  assert.match(item.sourceUrl,/^https:\/\//); assert.match(item.secondaryUrl,/^https:\/\//);
  assert.equal(T42_LIBRARY_EXPANSION.find(e=>e.id===item.id)?.slug,null);
  assert.equal(T42_LIBRARY_EXPANSION.find(e=>e.id===item.id)?.rightsStatus,'reference_only');
  assert.ok(!BOOKS_MANIFEST.some(e=>e.slug===item.id));
  assert.ok(!Object.hasOwn(item,'text'));
 }
});

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { EditorialReferences } from '../components/EditorialReferences';
test('portada: las cuatro tarjetas tienen un enlace navegable a su ficha',()=>{
 const html=renderToStaticMarkup(React.createElement(EditorialReferences));
 assert.equal((html.match(/<article/g)||[]).length,4);
 for(const item of meta.entries) assert.ok(html.includes('/catalogo-editorial.html#'+item.id));
 assert.ok(html.includes('no nuevas ediciones ni textos habilitados para RAG'));
});
