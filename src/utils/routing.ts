import type { AppView, BookManifestItem } from '../types/books';

const ALAWISE_HOSTNAMES = new Set(['alawise.es', 'www.alawise.es']);

export interface ParsedRoute {
  view: AppView;
  slug: string;
  requestedPath: string;
}

/**
 * Normalize a pathname: strip query/hash, collapse duplicate slashes,
 * decode safely, and remove trailing slash (preserving root '/').
 */
export function normalizePathname(rawPathname: string): string {
  const withoutQuery = rawPathname.split(/[?#]/)[0] || '/';
  let decoded = withoutQuery;
  try {
    decoded = decodeURIComponent(withoutQuery);
  } catch {
    decoded = withoutQuery;
  }
  const collapsed = decoded.replace(/\/{2,}/g, '/');
  if (!collapsed.startsWith('/')) {
    return `/${collapsed.replace(/\/+$/, '')}`;
  }
  return collapsed === '/' ? '/' : collapsed.replace(/\/+$/, '');
}

/**
 * Build an explicit legacy route map from booksManifest.json.
 * Only sourceUrl entries belonging to alawise.es / www.alawise.es are mapped;
 * external-domain URLs (Gutenberg, Wikisource, etc.) are never treated as local paths.
 */
export function buildLegacyRouteMap(manifest: BookManifestItem[]): Map<string, string> {
  const map = new Map<string, string>();

  for (const item of manifest) {
    if (item.sourceUrl) {
      try {
        const parsed = new URL(item.sourceUrl);
        if (ALAWISE_HOSTNAMES.has(parsed.hostname.toLowerCase())) {
          const cleanPath = normalizePathname(parsed.pathname);
          if (cleanPath !== '/') {
            map.set(cleanPath, item.slug);
          }
        }
      } catch {
        // Ignore malformed URLs safely
      }
    }

    if (item.parentSlug) {
      const nestedPath = normalizePathname(`/${item.parentSlug}/${item.slug}`);
      if (!map.has(nestedPath)) {
        map.set(nestedPath, item.slug);
      }
    }
  }

  return map;
}

export function parseAppRoute(pathname: string, manifest: BookManifestItem[]): ParsedRoute {
  const clean = normalizePathname(pathname);
  const slugSet = new Set(manifest.map((b) => b.slug));
  const legacyMap = buildLegacyRouteMap(manifest);

  // Home + historical WordPress home alias /so/
  if (clean === '/' || clean === '/index.html' || clean === '/so') {
    return { view: 'home', slug: 'el-camino-del-wise', requestedPath: pathname };
  }

  // Independent /1-s/ presentation page
  if (clean === '/1-s' || clean === '/manifiesto') {
    return { view: 'manifesto', slug: 'el-camino-del-wise', requestedPath: pathname };
  }

  // OpenMinds RAG Studio
  if (clean === '/rag' || clean === '/openminds-rag') {
    return { view: 'rag', slug: 'el-camino-del-wise', requestedPath: pathname };
  }

  // Source Verifier
  if (clean === '/fuentes' || clean === '/verificador') {
    return { view: 'verifier', slug: 'el-camino-del-wise', requestedPath: pathname };
  }

  // Explicit /libro/<slug> route
  if (clean.startsWith('/libro/')) {
    const remainder = clean.slice('/libro/'.length);
    if (!remainder || remainder.includes('/')) {
      return { view: 'not-found', slug: 'el-camino-del-wise', requestedPath: pathname };
    }
    if (remainder === '1-s') {
      return { view: 'manifesto', slug: 'el-camino-del-wise', requestedPath: pathname };
    }
    if (slugSet.has(remainder)) {
      return { view: 'book', slug: remainder, requestedPath: pathname };
    }
    return { view: 'not-found', slug: 'el-camino-del-wise', requestedPath: pathname };
  }

  // Explicit Alawise legacy map (handles both flat and nested WordPress paths)
  const legacySlug = legacyMap.get(clean);
  if (legacySlug) {
    if (legacySlug === '1-s') {
      return { view: 'manifesto', slug: 'el-camino-del-wise', requestedPath: pathname };
    }
    if (slugSet.has(legacySlug)) {
      return { view: 'book', slug: legacySlug, requestedPath: pathname };
    }
  }

  // Flat catalog slug route (e.g. /fables-de-la-fontaine or /edipo-rey-oedipus-the-king)
  const bare = clean.slice(1);
  if (bare && !bare.includes('/') && bare !== '1-s' && slugSet.has(bare)) {
    return { view: 'book', slug: bare, requestedPath: pathname };
  }

  // Unknown path -> coherent 404 (never silently serve home as if it were the book)
  return { view: 'not-found', slug: 'el-camino-del-wise', requestedPath: pathname };
}

export function buildPathnameForRoute(view: AppView, slug: string): string {
  switch (view) {
    case 'manifesto':
      return '/1-s/';
    case 'rag':
      return '/rag';
    case 'verifier':
      return '/fuentes';
    case 'book':
      return `/libro/${encodeURIComponent(slug)}`;
    case 'not-found':
      return '/404';
    case 'home':
    default:
      return '/';
  }
}

export function getDocumentTitleForRoute(
  route: ParsedRoute,
  manifest: BookManifestItem[]
): string {
  switch (route.view) {
    case 'manifesto':
      return 'Alawise : Otra forma de decir cautela (/1-s/)';
    case 'rag':
      return 'OpenMinds RAG Studio — Alawise.es';
    case 'verifier':
      return 'Verificador de fuentes — Alawise.es';
    case 'book': {
      const book = manifest.find((b) => b.slug === route.slug);
      return book ? `${book.title} — Alawise.es` : 'Alawise.es — Biblioteca';
    }
    case 'not-found':
      return '404 · Página no encontrada — Alawise.es';
    case 'home':
    default:
      return 'Alawise.es — Otra forma de decir cautela';
  }
}

/**
 * Authoritative sorted list of all valid SPA routes (without leading/trailing slashes),
 * used to generate Apache .htaccess allow-list rules and static fallback index.html files.
 */
export function listAuthorizedStaticRoutes(manifest: BookManifestItem[]): string[] {
  const routes = new Set<string>([
    '1-s',
    'manifiesto',
    'so',
    'rag',
    'openminds-rag',
    'fuentes',
    'verificador',
  ]);

  const legacyMap = buildLegacyRouteMap(manifest);
  for (const legacyPath of legacyMap.keys()) {
    const trimmed = legacyPath.replace(/^\/+|\/+$/g, '');
    if (trimmed) routes.add(trimmed);
  }

  for (const item of manifest) {
    if (item.slug === '1-s') continue;
    routes.add(item.slug);
    routes.add(`libro/${item.slug}`);
  }

  return Array.from(routes).sort();
}
