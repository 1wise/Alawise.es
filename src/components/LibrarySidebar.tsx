import { originalApproval } from '../data/classics';
import { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { buildLibraryTree, LANGUAGE_LABELS } from '../data/catalog';
import type { AppView, BookManifestItem, SavedBookEdit } from '../types/books';

interface LibrarySidebarProps {
  manifest: BookManifestItem[];
  selectedSlug: string | null;
  savedEdits: Record<string, SavedBookEdit>;
  onSelectBook: (slug: string) => void;
  onSelectManifesto: () => void;
  onNavigate?: (view: AppView) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function LibrarySidebar({
  manifest,
  selectedSlug,
  savedEdits,
  onSelectBook,
  onSelectManifesto,
  onNavigate,
  mobileOpen,
  onCloseMobile,
}: LibrarySidebarProps) {
  const [query, setQuery] = useState('');

  const tree = useMemo(() => buildLibraryTree(manifest), [manifest]);

  const filteredTree = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return tree;
    return tree
      .map((node) => {
        const parentMatches =
          node.book.title.toLowerCase().includes(q) ||
          node.book.author.toLowerCase().includes(q);
        const matchingChildren = node.children.filter(
          (c) =>
            c.title.toLowerCase().includes(q) || c.author.toLowerCase().includes(q)
        );
        if (parentMatches) {
          return node;
        }
        if (matchingChildren.length > 0) {
          return { book: node.book, children: matchingChildren };
        }
        return null;
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }, [tree, query]);

  const getBookCountMeta = (book: BookManifestItem): string => {
    const lang = LANGUAGE_LABELS[book.language] ?? book.language;
    const parts: string[] = [book.author, lang];
    if (originalApproval(book.slug)) parts.push('Clásico aprobado');
    if (savedEdits[book.slug]) {
      parts.push('Editado');
    }
    return parts.join(' · ');
  };

  const handleBookClick = (slug: string) => {
    if (slug === '1-s') {
      onSelectManifesto();
    } else {
      onSelectBook(slug);
    }
    onCloseMobile();
  };

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full min-h-0">
      <div className="pb-4 border-b border-[#E5DFD3] dark:border-[#272B27]">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-display text-lg font-semibold text-[#1C1917] dark:text-[#ECE8DF]">
            Biblioteca ({manifest.length})
          </h2>
          {mobileOpen && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Cerrar índice de libros"
              className="lg:hidden p-1.5 rounded-md text-[#57534E] hover:text-[#1C1917] dark:text-[#A8A29E] dark:hover:text-[#ECE8DF] cursor-pointer"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          )}
        </div>

        {mobileOpen && onNavigate && (
          <div className="lg:hidden grid grid-cols-2 gap-1.5 mb-3">
            {(
              [
                ['home', 'Inicio'],
                ['rag', 'OpenMinds RAG'],
                ['verifier', 'Fuentes'],
                ['manifesto', 'Manifiesto'],
              ] as [AppView, string][]
            ).map(([viewKey, label]) => (
              <button
                key={viewKey}
                type="button"
                onClick={() => {
                  onNavigate(viewKey);
                  onCloseMobile();
                }}
                className="px-2.5 py-1.5 rounded-md text-xs font-medium text-left bg-white dark:bg-[#1E221E] border border-[#DDD6C8] dark:border-[#313631] text-[#1C1917] dark:text-[#ECE8DF] cursor-pointer"
              >
                {label}
              </button>
            ))}
          </div>
        )}

        <a href="/catalogo-editorial.html" className="block mb-3 text-xs font-medium underline text-[#2F4A33] dark:text-[#91BC97]">Referencias editoriales · Bardo, Jung, Leary, Carnegie</a>

        <label htmlFor="library-search" className="sr-only">
          Buscar libro o autor
        </label>
        <div className="relative">
          <Search
            className="w-4 h-4 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            id="library-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filtrar libros o autores…"
            className="w-full pl-9 pr-3 py-2 text-sm rounded-md bg-white dark:bg-[#1A1D1A] border border-[#DDD6C8] dark:border-[#313631] text-[#1C1917] dark:text-[#ECE8DF] placeholder:text-[#78716C] focus:outline-none focus:border-[#2F4A33] dark:focus:border-[#7CA982]"
          />
        </div>
      </div>

      <nav aria-label="Índice completo de obras de Alawise.es" className="pt-3 flex-1 min-h-0 overflow-y-auto">
        {filteredTree.length === 0 ? (
          <p className="text-sm text-[#78716C] dark:text-[#A8A29E] py-6 text-center">
            No se encontraron obras para «{query}».
          </p>
        ) : (
          <ul className="space-y-0.5">
            {filteredTree.map(({ book, children }) => {
              const isSelected = selectedSlug === book.slug;
              return (
                <li key={book.slug}>
                  <button
                    type="button"
                    onClick={() => handleBookClick(book.slug)}
                    className={`w-full text-left px-2.5 py-2 rounded-md transition-colors cursor-pointer group ${
                      isSelected
                        ? 'bg-[#EAE4D8] dark:bg-[#232923] text-[#1C1917] dark:text-[#FAF8F4]'
                        : 'hover:bg-[#F2EEE6] dark:hover:bg-[#1A1D1A] text-[#292524] dark:text-[#D6D3CD]'
                    }`}
                  >
                    <span className="block text-sm font-medium leading-snug group-hover:text-[#2F4A33] dark:group-hover:text-[#91BC97] transition-colors">
                      {book.title}
                    </span>
                    <span className="block text-xs text-[#78716C] dark:text-[#9CA39C] mt-0.5 tabular-nums">
                      {getBookCountMeta(book)}
                    </span>
                  </button>

                  {children.length > 0 && (
                    <ul className="mt-0.5 ml-3 pl-3 border-l border-[#E5DFD3] dark:border-[#272B27] space-y-0.5">
                      {children.map((child) => {
                        const isChildSelected = selectedSlug === child.slug;
                        return (
                          <li key={child.slug}>
                            <button
                              type="button"
                              onClick={() => handleBookClick(child.slug)}
                              className={`w-full text-left px-2.5 py-1.5 rounded-md transition-colors cursor-pointer group ${
                                isChildSelected
                                  ? 'bg-[#EAE4D8] dark:bg-[#232923] text-[#1C1917] dark:text-[#FAF8F4]'
                                  : 'hover:bg-[#F2EEE6] dark:hover:bg-[#1A1D1A] text-[#44403C] dark:text-[#BDBAB2]'
                              }`}
                            >
                              <span className="block text-xs font-medium leading-snug group-hover:text-[#2F4A33] dark:group-hover:text-[#91BC97]">
                                {child.title}
                              </span>
                              <span className="block text-[11px] text-[#78716C] dark:text-[#8E968E] mt-0.5 tabular-nums">
                                {getBookCountMeta(child)}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </nav>
    </div>
  );

  return (
    <>
      {/* Desktop right sidebar matching classic alawise.es layout */}
      <aside className="hidden lg:block w-80 shrink-0">
        <div className="sticky top-22 max-h-[calc(100vh-6.5rem)] overflow-hidden flex flex-col p-5 rounded-lg bg-[#F5F1E9] dark:bg-[#161916] border border-[#E5DFD3] dark:border-[#272B27]">
          {renderSidebarContent()}
        </div>
      </aside>

      {/* Mobile slide-over library drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Índice de la biblioteca Alawise"
        >
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 w-[86vw] max-w-sm h-full bg-[#FAF8F4] dark:bg-[#141714] border-l border-[#E5DFD3] dark:border-[#272B27] p-5 shadow-xl">
            {renderSidebarContent()}
          </div>
        </div>
      )}
    </>
  );
}
