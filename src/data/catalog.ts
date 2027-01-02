import manifestRaw from './booksManifest.json';
import type { BookDocument, BookManifestItem } from '../types/books';

export const BOOKS_MANIFEST: BookManifestItem[] = manifestRaw as BookManifestItem[];

export interface LibraryTreeNode {
  book: BookManifestItem;
  children: BookManifestItem[];
}

export const LANGUAGE_LABELS: Record<string, string> = {
  es: 'Castellano',
  en: 'English',
  it: 'Italiano',
  fr: 'Français',
  la: 'Latín',
  de: 'Deutsch',
  ca: 'Català',
  bo: 'Tibetano',
};

/**
 * Build the exact hierarchical library tree matching alawise.es sidebar structure.
 */
export function buildLibraryTree(manifest: BookManifestItem[] = BOOKS_MANIFEST): LibraryTreeNode[] {
  const childrenByParent = new Map<string, BookManifestItem[]>();
  const topLevel: BookManifestItem[] = [];

  for (const item of manifest) {
    if (item.parentSlug) {
      const list = childrenByParent.get(item.parentSlug) ?? [];
      list.push(item);
      childrenByParent.set(item.parentSlug, list);
    } else {
      topLevel.push(item);
    }
  }

  return topLevel.map((book) => ({
    book,
    children: childrenByParent.get(book.slug) ?? [],
  }));
}

export function getBookMetaBySlug(slug: string): BookManifestItem | undefined {
  return BOOKS_MANIFEST.find((b) => b.slug === slug);
}

const bookCache = new Map<string, BookDocument>();

/**
 * Lazy-load a clean WordPress-free book JSON from /books/<slug>.json
 */
export async function loadBookDocument(slug: string): Promise<BookDocument> {
  const cached = bookCache.get(slug);
  if (cached) return cached;

  const response = await fetch(`/books/${encodeURIComponent(slug)}.json`);
  if (!response.ok) {
    throw new Error(`No se pudo cargar el libro "${slug}" (${response.status})`);
  }
  const data = (await response.json()) as BookDocument;
  bookCache.set(slug, data);
  return data;
}
