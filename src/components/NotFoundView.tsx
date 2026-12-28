import { BookOpen, Compass, Home } from 'lucide-react';
import type { AppView } from '../types/books';

interface NotFoundViewProps {
  requestedPath: string;
  onNavigate: (view: AppView) => void;
  onOpenFirstBook: () => void;
}

export function NotFoundView({
  requestedPath,
  onNavigate,
  onOpenFirstBook,
}: NotFoundViewProps) {
  return (
    <section
      data-testid="page-404"
      aria-label="Página no encontrada"
      className="p-6 sm:p-8 rounded-lg bg-[#F5F1E9] dark:bg-[#161916] border border-[#E5DFD3] dark:border-[#272B27] space-y-6 max-w-[64ch]"
    >
      <div className="space-y-2">
        <p className="font-mono text-xs font-semibold text-[#8A5A2B] dark:text-[#E2B27A]">
          Error 404 · Recurso no localizado
        </p>
        <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#1C1917] dark:text-[#ECE8DF]">
          Esta ruta no corresponde a ninguna obra del catálogo
        </h2>
        <p className="text-sm text-[#57534E] dark:text-[#A8A29E] leading-relaxed">
          La dirección solicitada{' '}
          <code className="px-1.5 py-0.5 rounded bg-white dark:bg-[#111311] border border-[#E5DFD3] dark:border-[#2B302B] font-mono text-xs text-[#1C1917] dark:text-[#ECE8DF]">
            {requestedPath}
          </code>{' '}
          no existe en esta edición estática de Alawise.es. Puedes volver a la portada, explorar el
          catálogo completo en la columna derecha o abrir el taller OpenMinds RAG.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium bg-[#2F4A33] text-[#FAF8F4] hover:bg-[#243A27] dark:bg-[#7CA982] dark:text-[#111311] transition-colors cursor-pointer"
        >
          <Home className="w-4 h-4" aria-hidden="true" />
          <span>Ir a la portada</span>
        </button>
        <button
          type="button"
          onClick={onOpenFirstBook}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium border border-[#D4CCB8] dark:border-[#343A34] bg-white dark:bg-[#1E221E] text-[#1C1917] dark:text-[#ECE8DF] hover:bg-[#EAE4D8] dark:hover:bg-[#262C26] transition-colors cursor-pointer"
        >
          <BookOpen className="w-4 h-4" aria-hidden="true" />
          <span>Leer El Camino Del Wise</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('rag')}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium border border-[#D4CCB8] dark:border-[#343A34] bg-white dark:bg-[#1E221E] text-[#1C1917] dark:text-[#ECE8DF] hover:bg-[#EAE4D8] dark:hover:bg-[#262C26] transition-colors cursor-pointer"
        >
          <Compass className="w-4 h-4" aria-hidden="true" />
          <span>OpenMinds RAG</span>
        </button>
      </div>
    </section>
  );
}
