import { BookOpen, Menu } from 'lucide-react';
import type { AppView } from '../types/books';

interface SiteHeaderProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  onOpenMobileLibrary: () => void;
  onOpenFirstBook: () => void;
}

export function SiteHeader({
  activeView,
  onNavigate,
  onOpenMobileLibrary,
  onOpenFirstBook,
}: SiteHeaderProps) {
  const navItemClass = (isActive: boolean) =>
    `whitespace-nowrap shrink-0 text-sm font-medium pb-1 border-b-2 transition-colors duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2F4A33] dark:focus-visible:outline-[#7CA982] ${
      isActive
        ? 'border-[#2F4A33] text-[#1C1917] dark:border-[#7CA982] dark:text-[#ECE8DF]'
        : 'border-transparent text-[#57534E] hover:text-[#1C1917] dark:text-[#A8A29E] dark:hover:text-[#ECE8DF]'
    }`;

  return (
    <header className="sticky top-0 z-30 bg-[#FAF8F4]/95 dark:bg-[#111311]/95 backdrop-blur-sm border-b border-[#E5DFD3] dark:border-[#272B27]">
      <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3 md:gap-8">
        {/* Zone 1: Single-element Brand Wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-[#1C1917] dark:text-[#ECE8DF] whitespace-nowrap shrink-0 cursor-pointer hover:opacity-80 transition-opacity focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2F4A33]"
        >
          Alawise.es
        </button>

        {/* Zone 2: Concise single-line navigation links */}
        <nav aria-label="Navegación principal" className="hidden md:flex items-center gap-7">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className={navItemClass(activeView === 'home')}
          >
            Inicio
          </button>
          <button
            type="button"
            onClick={onOpenFirstBook}
            className={navItemClass(activeView === 'book')}
          >
            Biblioteca
          </button>
          <button
            type="button"
            onClick={() => onNavigate('verifier')}
            className={navItemClass(activeView === 'verifier')}
          >
            Fuentes
          </button>
          <button
            type="button"
            onClick={() => onNavigate('rag')}
            className={navItemClass(activeView === 'rag')}
          >
            OpenMinds RAG
          </button>
          <button
            type="button"
            onClick={() => onNavigate('manifesto')}
            className={navItemClass(activeView === 'manifesto')}
          >
            Manifiesto
          </button>
        </nav>

        {/* Zone 3: Single primary action (+ mobile library drawer trigger on small screens) */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenMobileLibrary}
            aria-label="Abrir índice de libros"
            className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-md border border-[#D8D0C2] dark:border-[#313631] text-[#1C1917] dark:text-[#ECE8DF] hover:bg-[#F2EEE6] dark:hover:bg-[#1A1D1A] transition-colors cursor-pointer"
          >
            <Menu className="w-5 h-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('verifier')}
            className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-md text-xs sm:text-sm font-medium bg-[#2F4A33] text-[#FAF8F4] hover:bg-[#243A27] dark:bg-[#7CA982] dark:text-[#111311] dark:hover:bg-[#91BC97] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2F4A33]"
          >
            <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Verificador de fuentes</span>
          </button>
        </div>
      </div>
    </header>
  );
}
