import { useCallback, useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { BookWorkspace } from './components/BookWorkspace';
import { ForestBanner } from './components/ForestBanner';
import { HomeView } from './components/HomeView';
import { LibrarySidebar } from './components/LibrarySidebar';
import { ManifestoView } from './components/ManifestoView';
import { NotFoundView } from './components/NotFoundView';
import { RagStudioView } from './components/RagStudioView';
import { SiteHeader } from './components/SiteHeader';
import { VerifierView } from './components/VerifierView';
import { BOOKS_MANIFEST } from './data/catalog';
import type {
  AlawiseRuleOptions,
  AppView,
  BookTab,
  RagConfig,
  SavedBookEdit,
  SourceEditionReview,
} from './types/books';
import {
  buildPathnameForRoute,
  parseAppRoute,
} from './utils/routing';
import { applySeoMetadata, getSeoMetadata } from './utils/seo';
import {
  deleteBookEdit,
  loadInitialTheme,
  loadRagConfig,
  loadRuleOptions,
  loadSavedBookEdits,
  loadSourceReviews,
  persistBookEdit,
  saveRagConfig,
  saveRuleOptions,
  saveSourceReviews,
  saveTheme,
} from './utils/storage';

export default function App() {
  const initialRoute = parseAppRoute(window.location.pathname, BOOKS_MANIFEST);

  const [activeView, setActiveView] = useState<AppView>(initialRoute.view);
  const [selectedSlug, setSelectedSlug] = useState<string>(initialRoute.slug);
  const [requestedPath, setRequestedPath] = useState<string>(initialRoute.requestedPath);
  const [bookInitialTab, setBookInitialTab] = useState<BookTab>('read');
  const [mobileLibraryOpen, setMobileLibraryOpen] = useState(false);

  const [rules, setRules] = useState<AlawiseRuleOptions>(() => loadRuleOptions());
  const [ragConfig, setRagConfig] = useState<RagConfig>(() => loadRagConfig());
  const [sourceReviews, setSourceReviews] = useState<Record<string, SourceEditionReview>>(() =>
    loadSourceReviews()
  );
  const [savedEdits, setSavedEdits] = useState<Record<string, SavedBookEdit>>(() =>
    loadSavedBookEdits()
  );
  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadInitialTheme());

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    applySeoMetadata(getSeoMetadata({ view: activeView, slug: selectedSlug, requestedPath }, BOOKS_MANIFEST));
  }, [activeView, selectedSlug, requestedPath]);

  useEffect(() => {
    const onPopState = () => {
      const next = parseAppRoute(window.location.pathname, BOOKS_MANIFEST);
      setActiveView(next.view);
      setSelectedSlug(next.slug);
      setRequestedPath(next.requestedPath);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const syncHistoryPath = useCallback((view: AppView, slug: string) => {
    const targetPath = buildPathnameForRoute(view, slug);
    if (window.location.pathname !== targetPath) {
      window.history.pushState(null, '', targetPath);
    }
    setRequestedPath(targetPath);
  }, []);

  const handleUpdateRules = (next: AlawiseRuleOptions) => {
    setRules(next);
    saveRuleOptions(next);
  };

  const handleUpdateRagConfig = (next: RagConfig) => {
    setRagConfig(next);
    saveRagConfig(next);
  };

  const handleUpdateSourceReviews = (next: Record<string, SourceEditionReview>) => {
    setSourceReviews(next);
    saveSourceReviews(next);
  };

  const handleOpenBook = (slug: string, tab: BookTab = 'read') => {
    if (slug === '1-s') {
      setActiveView('manifesto');
      syncHistoryPath('manifesto', selectedSlug);
      window.scrollTo({ top: 0, behavior: 'auto' });
      return;
    }
    setSelectedSlug(slug);
    setBookInitialTab(tab);
    setActiveView('book');
    syncHistoryPath('book', slug);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleNavigate = (view: AppView) => {
    setActiveView(view);
    syncHistoryPath(view, selectedSlug);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleSaveBookEdit = (edit: SavedBookEdit) => {
    const updated = persistBookEdit(edit);
    setSavedEdits(updated);
  };

  const handleResetBookEdit = (slug: string) => {
    const updated = deleteBookEdit(slug);
    setSavedEdits(updated);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F4] text-[#1C1917] dark:bg-[#111311] dark:text-[#ECE8DF] transition-colors duration-200">
      <SiteHeader
        activeView={activeView}
        onNavigate={handleNavigate}
        onOpenMobileLibrary={() => setMobileLibraryOpen(true)}
        onOpenFirstBook={() => handleOpenBook(selectedSlug, 'read')}
      />

      <ForestBanner compact={activeView !== 'home'} />

      <div className="flex-1 max-w-[1320px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-10">
        <div className="flex flex-col lg:flex-row lg:items-stretch gap-8 lg:gap-10">
          {/* Primary Reading / Verification / RAG / 404 Column */}
          <main id="content" className="flex-1 min-w-0 w-full">
            {activeView === 'home' && (
              <HomeView
                manifest={BOOKS_MANIFEST}
                savedEdits={savedEdits}
                rules={rules}
                onOpenBook={handleOpenBook}
                onOpenVerifier={() => handleNavigate('verifier')}
                onOpenManifesto={() => handleNavigate('manifesto')}
              />
            )}

            {activeView === 'verifier' && (
              <VerifierView
                manifest={BOOKS_MANIFEST}
                savedEdits={savedEdits}
                rules={rules}
                onUpdateRules={handleUpdateRules}
                onOpenBook={handleOpenBook}
                onSaveBookEdit={handleSaveBookEdit}
              />
            )}

            {activeView === 'book' && (
              <BookWorkspace
                slug={selectedSlug}
                initialTab={bookInitialTab}
                rules={rules}
                savedEdit={savedEdits[selectedSlug]}
                onSaveEdit={handleSaveBookEdit}
                onResetEdit={handleResetBookEdit}
                onBackToVerifier={() => handleNavigate('verifier')}
              />
            )}

            {activeView === 'manifesto' && (
              <ManifestoView
                totalBooks={BOOKS_MANIFEST.length}
                onOpenVerifier={() => handleNavigate('verifier')}
                onOpenBook={(slug) => handleOpenBook(slug, 'read')}
              />
            )}

            {activeView === 'rag' && (
              <RagStudioView
                manifest={BOOKS_MANIFEST}
                savedEdits={savedEdits}
                rules={rules}
                config={ragConfig}
                sourceReviews={sourceReviews}
                onUpdateConfig={handleUpdateRagConfig}
                onUpdateSourceReviews={handleUpdateSourceReviews}
                onOpenBook={(slug) => handleOpenBook(slug, 'read')}
              />
            )}

            {activeView === 'not-found' && (
              <NotFoundView
                requestedPath={requestedPath}
                onNavigate={handleNavigate}
                onOpenFirstBook={() => handleOpenBook('el-camino-del-wise', 'read')}
              />
            )}
          </main>

          {/* Right Sidebar: Iconic Hierarchical Alawise.es Library Tree */}
          <LibrarySidebar
            manifest={BOOKS_MANIFEST}
            selectedSlug={
              activeView === 'book'
                ? selectedSlug
                : activeView === 'manifesto'
                  ? '1-s'
                  : null
            }
            savedEdits={savedEdits}
            onSelectBook={(slug) => handleOpenBook(slug, 'read')}
            onSelectManifesto={() => handleNavigate('manifesto')}
            onNavigate={handleNavigate}
            mobileOpen={mobileLibraryOpen}
            onCloseMobile={() => setMobileLibraryOpen(false)}
          />
        </div>
      </div>

      {/* Archival WordPress-Free Colophon Footer */}
      <footer className="mt-12 border-t border-[#E5DFD3] dark:border-[#272B27] bg-[#F5F1E9] dark:bg-[#151815]">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#57534E] dark:text-[#9CA39C]">
          <p className="leading-relaxed">
            CopyLeft 2011 · Créditos, concepto y arquitectura en{' '}
            <a
              href="/1-s/"
              onClick={(e) => {
                e.preventDefault();
                handleNavigate('manifesto');
              }}
              className="underline hover:text-[#1C1917] dark:hover:text-[#ECE8DF] cursor-pointer"
            >
              alawise.es/1-s/
            </a>{' '}
            · Contenidos propios publicados bajo licencia Creative Commons CC BY-NC-SA 4.0
          </p>
          <p className="font-medium text-[#1C1917] dark:text-[#ECE8DF] whitespace-nowrap shrink-0">
            Alawise.es · Edición estática independiente
          </p>
        </div>
      </footer>

      {/* Classic Alawise.es bottom-right Dark Mode Toggle */}
      <button
        type="button"
        onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        aria-label={theme === 'dark' ? 'Cambiar a modo claro' : 'Alternancia de modo oscuro'}
        title={theme === 'dark' ? 'Modo claro' : 'Modo oscuro'}
        className="fixed bottom-5 right-5 z-40 w-11 h-11 rounded-full bg-[#1C1917] text-[#FAF8F4] dark:bg-[#ECE8DF] dark:text-[#111311] shadow-md flex items-center justify-center hover:scale-105 transition-transform cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2F4A33]"
      >
        {theme === 'dark' ? (
          <Sun className="w-5 h-5" aria-hidden="true" />
        ) : (
          <Moon className="w-5 h-5" aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
