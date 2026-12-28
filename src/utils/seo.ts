import type { BookManifestItem } from '../types/books';
import type { ParsedRoute } from './routing';
import { getDocumentTitleForRoute, normalizePathname } from './routing';
import { T42_FORMATIVE_PRESETS } from '../data/t42Catalog';
import { DESTINY_SERIES_SLUGS } from './alawiseEngine';

const ORIGIN = 'https://www.alawise.es';
const LANGUAGES: Record<string,string> = {
  es:'castellano', en:'inglés', it:'italiano', fr:'francés', la:'latín', de:'alemán',
  ca:'catalán', el:'griego', ru:'ruso', ar:'árabe', zh:'chino',
};

// Original, non-quoting pedagogical descriptions. They describe possibilities for
// study, not technical authority, verified learning results, or hidden game solutions.
export const EDUCATIONAL_MOTIFS: Record<string,string> = {
  'a-los-pies-del-maestro':'disciplina personal, atención y responsabilidad en el aprendizaje',
  'codigo-de-hammurabi':'registros, reglas documentadas, contexto histórico y proporcionalidad',
  'der-zauberlehrling':'automatización, límites de supervisión y condiciones de parada',
  'divina-comedia':'observación, interpretación y lectura de un recorrido por etapas',
  'divina-commedia':'lectura comparada del italiano, observación e interpretación por etapas',
  'don-quijote-de-la-mancha':'contraste de testimonios, percepción y hechos antes de concluir',
  'el-arte-de-la-guerra':'prudencia, prevención de conflictos y valoración de alternativas',
  'el-camino-del-wise':'economía de medios, equilibrio y cautela en las decisiones',
  'el-principe':'responsabilidad de la autoridad, poder y consecuencias de las decisiones',
  'el-profeta':'escucha, convivencia y reflexión sobre responsabilidades compartidas',
  'ezequiel':'lectura contextual de testimonios, metáforas y secuencias narrativas',
  'fables-de-la-fontaine':'autoridad, contraste de argumentos, prudencia y adaptación',
  'if-si':'templanza, incertidumbre y decisiones bajo presión',
  'kempis':'práctica reflexiva, hábitos y responsabilidad personal',
  'de-imitatione-christi':'lectura comparada, práctica reflexiva y hábitos',
  'kalevalan-runot':'cooperación, ensamblaje y dependencias a través de la metáfora de la forja',
  'les-fleurs-du-mal':'perspectiva, lenguaje figurado y distinción entre sensación e interpretación',
  'midsummer-nights-dream':'perspectivas divergentes, relatos compartidos y contraste de percepciones',
  'nostredame':'lectura crítica de afirmaciones ambiguas y límites de la interpretación',
  'edipo-rey-oedipus-the-king':'testigos, revisión de hipótesis y responsabilidad de la autoridad',
  'on-the-art-of-war':'organización, coordinación y análisis histórico de decisiones',
  'dellarte-della-guerra':'lectura histórica de coordinación, organización y dependencias',
  'rig-vedas':'interpretación de fuentes, contexto lingüístico y tradición histórica',
  'silver-blaze':'ausencia de señal, cobertura de observación y contraste de hipótesis',
  'aesop-fables':'señales, cooperación, razonamiento y consecuencias de decisiones',
  'bremen-town-musicians':'cooperación, complementariedad de funciones y coordinación',
  'the-emperors-new-clothes':'independencia de observaciones, autoridad y contraste de evidencias',
  'the-light-of-asia':'reflexión histórica sobre cautela, responsabilidad y consecuencias',
  'the-purloined-letter':'documentos, contexto y valoración de la procedencia de la información',
  'through-the-looking-glass':'observación, cambios de contexto y distinción entre señal y reflejo',
  'the-tao-of-programming':'abstracción, economía de medios y responsabilidad del oficio técnico',
  'the-way-of-the-wise':'equilibrio, contención y decisiones reflexivas',
};

export interface SeoMetadata {
  title: string;
  description: string;
  canonical: string | null;
  robots: string;
  type: 'website' | 'book';
  author?: string;
  structuredData?: Record<string,unknown>;
}

function canonicalPath(book: BookManifestItem): string {
  try {
    const u = new URL(book.sourceUrl);
    if (['alawise.es','www.alawise.es'].includes(u.hostname.toLowerCase())) {
      const p = normalizePathname(u.pathname);
      if (p !== '/') return p + '/';
    }
  } catch { /* local fallback */ }
  return (book.parentSlug ? '/'+book.parentSlug : '')+'/'+book.slug+'/';
}

export function getSeoMetadata(route: ParsedRoute, manifest: BookManifestItem[]): SeoMetadata {
  const title = getDocumentTitleForRoute(route, manifest);
  const basic = (description: string, canonicalPathname: string | null, robots='index, follow'): SeoMetadata =>
    ({title, description, canonical: canonicalPathname === null ? null : ORIGIN+canonicalPathname, robots, type:'website'});
  if (route.view === 'not-found') return basic('La página solicitada no está disponible. Consulta la biblioteca AlaWise.', null, 'noindex, follow');
  if (route.view === 'manifesto') return basic('Presentación, filosofía editorial y arquitectura de AlaWise: otra forma de decir cautela. Biblioteca y formación OpenMinds.', '/1-s/');
  if (route.view === 'rag') return basic('OpenMinds RAG: organiza lecturas en contextos de datos, sistemas, monitorización y análisis de riesgos. Ediciones AlaWise y recuperación multilingüe.', '/rag/');
  if (route.view === 'verifier') return basic('Verificador de fuentes de AlaWise: coteja ediciones, procedencia, lenguas y condiciones de uso de las obras.', '/fuentes/');
  if (route.view === 'home') return basic(`Biblioteca AlaWise de ${manifest.length} volúmenes de filosofía, literatura y estrategia. Lectura, cautela y aplicaciones formativas en cuatro disciplinas.`, '/');
  const book = manifest.find(b => b.slug === route.slug);
  if (!book) return basic('Consulta la biblioteca AlaWise.', null, 'noindex, follow');
  const protectedWork = DESTINY_SERIES_SLUGS.has(book.slug);
  const disciplines = T42_FORMATIVE_PRESETS.filter(p => p.ragConfig.selectedSlugs.includes(book.slug)).map(p => p.shortName);
  const motif = EDUCATIONAL_MOTIFS[book.slug];
  const language = LANGUAGES[book.language] ?? book.language;
  const description = motif
    ? `Lectura AlaWise en ${language}: ${motif}. Aplicaciones formativas: ${disciplines.join(', ')}.`
    : `Ficha de lectura de ${book.title} en ${language}. Consulta su procedencia y edición en AlaWise.`;
  const canonical = ORIGIN+canonicalPath(book);
  const structuredData = protectedWork ? undefined : {
    '@context':'https://schema.org', '@type': motif ? ['Book','LearningResource'] : 'Book',
    name:book.title, author:{'@type':'Person',name:book.author}, inLanguage:book.language,
    url:canonical, description, isPartOf:{'@type':'WebSite',name:'AlaWise',url:ORIGIN+'/'},
    ...(motif ? {educationalUse:'Lectura y reflexión formativa', about:disciplines.map(name=>({'@type':'Thing',name}))} : {}),
  };
  return {title, description, canonical, robots:protectedWork ? 'noindex, follow' : 'index, follow', type:'book', author:book.author, structuredData};
}

export function applySeoMetadata(meta: SeoMetadata): void {
  document.title = meta.title;
  function setMeta(selector: string, key: 'name'|'property', name: string, value?: string) {
    let node = document.head.querySelector<HTMLMetaElement>(selector);
    if (!value) { node?.remove(); return; }
    if (!node) { node = document.createElement('meta');node.setAttribute(key,name);document.head.append(node); }
    node.content=value;
  }
  setMeta('meta[name="description"]','name','description',meta.description);
  setMeta('meta[name="robots"]','name','robots',meta.robots);
  setMeta('meta[name="author"]','name','author',meta.author);
  setMeta('meta[property="og:title"]','property','og:title',meta.title);
  setMeta('meta[property="og:description"]','property','og:description',meta.description);
  setMeta('meta[property="og:type"]','property','og:type',meta.type);
  setMeta('meta[property="og:url"]','property','og:url',meta.canonical??undefined);
  setMeta('meta[property="og:site_name"]','property','og:site_name','AlaWise');
  setMeta('meta[property="og:image"]','property','og:image',ORIGIN+'/favicon-192.png');
  setMeta('meta[name="twitter:card"]','name','twitter:card','summary');
  setMeta('meta[name="twitter:title"]','name','twitter:title',meta.title);
  setMeta('meta[name="twitter:description"]','name','twitter:description',meta.description);
  setMeta('meta[name="twitter:image"]','name','twitter:image',ORIGIN+'/favicon-192.png');
  let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!meta.canonical) canonical?.remove();
  else {
    if (!canonical) {canonical=document.createElement('link');canonical.rel='canonical';document.head.append(canonical);}
    canonical.href=meta.canonical;
  }
  let schema = document.head.querySelector<HTMLScriptElement>('#alawise-structured-data');
  if (!meta.structuredData) schema?.remove();
  else {
    if (!schema) {schema=document.createElement('script');schema.id='alawise-structured-data';schema.type='application/ld+json';document.head.append(schema);}
    schema.textContent=JSON.stringify(meta.structuredData);
  }
}
