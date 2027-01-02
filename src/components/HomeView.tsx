import { EditorialReferences } from './EditorialReferences';
import { ClassicBadge } from './ClassicBadge';
import { useState } from 'react';
import { ArrowRight, BookOpen, FileEdit } from 'lucide-react';
import { LANGUAGE_LABELS } from '../data/catalog';
import type {
  AlawiseRuleOptions,
  BookManifestItem,
  SavedBookEdit,
} from '../types/books';
import { computeLibrarySummary, transformToAlawise } from '../utils/alawiseEngine';

interface HomeViewProps {
  manifest: BookManifestItem[];
  savedEdits: Record<string, SavedBookEdit>;
  rules: AlawiseRuleOptions;
  onOpenBook: (slug: string, initialTab?: 'read' | 'audit' | 'edit') => void;
  onOpenVerifier: () => void;
  onOpenManifesto: () => void;
}

const FEATURED_SLUGS = [
  'el-camino-del-wise',
  'codigo-de-hammurabi',
  'how-to-win-games-and-influence-destiny',
  'el-principe',
  'el-arte-de-la-guerra',
  'don-quijote-de-la-mancha',
  'divina-comedia',
  'kempis',
];

const EDITORIAL_PLATE_SRC = '/src/assets/images/alawise_editorial_plate_1797132250738.jpg';

export function HomeView({
  manifest,
  savedEdits,
  rules,
  onOpenBook,
  onOpenVerifier,
  onOpenManifesto,
}: HomeViewProps) {
  const [plateFailed, setPlateFailed] = useState(false);

  const summary = computeLibrarySummary(manifest, savedEdits, rules.includeMultilingual);
  const featuredBooks = FEATURED_SLUGS.map((slug) =>
    manifest.find((b) => b.slug === slug)
  ).filter((b): b is BookManifestItem => Boolean(b));

  const languageCount = new Set(manifest.map((b) => b.language)).size;

  return (
    <div className="space-y-10">
      {/* Lead Editorial Split: Archival intro + still life plate */}
      <section className="grid grid-cols-1 md:grid-cols-12 gap-6 lg:gap-8 items-stretch">
        <div className="md:col-span-7 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <p className="text-xs font-medium tracking-wide text-[#57534E] dark:text-[#A8A29E]">
              Archivo abierto · {manifest.length} volúmenes
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#1C1917] dark:text-[#ECE8DF] leading-tight">
              Textos clásicos reunidos para leer despacio y sin distracciones
            </h2>
            <p className="reading-prose text-base text-[#44403C] dark:text-[#C7C3BA]">
              Explora los {manifest.length} libros completos de Alawise.es: filosofía, estrategia,
              derecho antiguo, poesía y tradición contemplativa en {languageCount} idiomas,
              disponibles en lectura continua con escucha integrada y acceso directo al verificador
              de fuentes.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onOpenBook('el-camino-del-wise', 'read')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md text-sm font-medium bg-[#2F4A33] text-[#FAF8F4] hover:bg-[#243A27] dark:bg-[#7CA982] dark:text-[#111311] dark:hover:bg-[#91BC97] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Leer El Camino Del Wise</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onOpenVerifier}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md text-sm font-medium border border-[#D4CCB8] dark:border-[#343A34] text-[#1C1917] dark:text-[#ECE8DF] hover:bg-[#F2EEE6] dark:hover:bg-[#1E221E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Verificador de fuentes</span>
            </button>
          </div>
        </div>

        <div className="md:col-span-5">
          <figure className="h-full min-h-56 overflow-hidden rounded-lg border border-[#E5DFD3] dark:border-[#272B27] bg-[#EAE4D8] dark:bg-[#1A1D1A] flex flex-col">
            {!plateFailed ? (
              <img
                src={EDITORIAL_PLATE_SRC}
                alt="Volúmenes clásicos abiertos junto a una brújula de latón sobre mesa de nogal"
                referrerPolicy="no-referrer"
                onError={() => setPlateFailed(true)}
                className="w-full h-full object-cover flex-1"
              />
            ) : (
              <div className="flex-1 flex items-center justify-center p-6 text-center font-serif italic text-[#57534E] dark:text-[#A8A29E]">
                Archivo Alawise
              </div>
            )}
          </figure>
        </div>
      </section>

      <EditorialReferences />

      {/* Full-width 4-column archival overview strip */}
      <section
        aria-label="Resumen de la biblioteca"
        className="grid grid-cols-2 lg:grid-cols-4 gap-4 border-y border-[#E5DFD3] dark:border-[#272B27] py-6"
      >
        <div>
          <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">Volúmenes</p>
          <p className="font-mono text-2xl font-medium text-[#1C1917] dark:text-[#ECE8DF] tabular-nums mt-1">
            {summary.totalBooks}
          </p>
          <p className="text-xs text-[#78716C] dark:text-[#8E968E] mt-0.5">
            Obras íntegras en catálogo
          </p>
        </div>

        <div>
          <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">Extensión total</p>
          <p className="font-mono text-2xl font-medium text-[#1C1917] dark:text-[#ECE8DF] tabular-nums mt-1">
            {summary.totalWords.toLocaleString('es-ES')}
          </p>
          <p className="text-xs text-[#78716C] dark:text-[#8E968E] mt-0.5">
            Palabras en lectura continua
          </p>
        </div>

        <div>
          <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">Idiomas</p>
          <p className="font-mono text-2xl font-medium text-[#1C1917] dark:text-[#ECE8DF] tabular-nums mt-1">
            {languageCount}
          </p>
          <p className="text-xs text-[#78716C] dark:text-[#8E968E] mt-0.5">
            {Array.from(new Set(manifest.map((b) => b.language.toUpperCase()))).join(' · ')}
          </p>
        </div>

        <div>
          <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">Licencia abierta</p>
          <p className="font-mono text-2xl font-medium text-[#2F4A33] dark:text-[#91BC97] mt-1">
            CopyLeft
          </p>
          <p className="text-xs text-[#78716C] dark:text-[#8E968E] mt-0.5">
            CC BY-NC-SA 4.0 · desde 2011
          </p>
        </div>
      </section>

      {/* Featured books for organic exploration */}
      <section aria-label="Obras destacadas" className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#1C1917] dark:text-[#ECE8DF]">
              Obras destacadas
            </h2>
            <p className="text-sm text-[#57534E] dark:text-[#A8A29E] mt-1">
              Elige cualquier obra para leerla al completo o consulta el catálogo completo en la columna derecha.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenVerifier}
            className="text-sm font-medium text-[#2F4A33] dark:text-[#91BC97] hover:underline whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
          >
            Verificador de fuentes →
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {featuredBooks.map((book) => {
            const isUserEdited = Boolean(savedEdits[book.slug]);
            const previewExcerpt = transformToAlawise(
              book.excerpt,
              rules,
              undefined,
              book.slug
            ).text;

            return (
              <article
                key={book.slug}
                className="p-5 rounded-lg bg-white dark:bg-[#171A17] border border-[#E5DFD3] dark:border-[#272B27] flex flex-col justify-between gap-4 hover:border-[#C9BEA8] dark:hover:border-[#3A423A] transition-colors"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-3 text-xs text-[#78716C] dark:text-[#9CA39C]">
                    <span>
                      {book.author} · {LANGUAGE_LABELS[book.language]}
                    </span>
                    <span className="font-mono tabular-nums shrink-0">
                      {book.diagnostics.wordCount.toLocaleString('es-ES')} pal.
                    </span>
                  </div>

                  <h3 className="font-display text-lg font-semibold text-[#1C1917] dark:text-[#ECE8DF]">
                    <button
                      type="button"
                      onClick={() => onOpenBook(book.slug, 'read')}
                      className="text-left hover:text-[#2F4A33] dark:hover:text-[#91BC97] transition-colors cursor-pointer"
                    >
                      {book.title}
                    </button>
                  </h3>
                  <ClassicBadge slug={book.slug} />

                  <p className="text-sm text-[#57534E] dark:text-[#A8A29E] line-clamp-2 leading-relaxed">
                    {previewExcerpt}
                  </p>
                </div>

                <div className="pt-3 border-t border-[#EFEAE0] dark:border-[#232723] flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs font-mono tabular-nums text-[#78716C] dark:text-[#9CA39C]">
                    <span>
                      {book.diagnostics.paragraphCount.toLocaleString('es-ES')} párrafos
                    </span>
                    {isUserEdited && (
                      <span className="text-[#8A5A2B] dark:text-[#E2B27A]"> · Editado</span>
                    )}
                  </div>

                  <div className="flex items-center gap-3 text-xs font-medium">
                    <button
                      type="button"
                      onClick={() => onOpenBook(book.slug, 'read')}
                      className="inline-flex items-center gap-1 text-[#2F4A33] dark:text-[#91BC97] hover:underline whitespace-nowrap cursor-pointer"
                    >
                      <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Leer</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenBook(book.slug, 'edit')}
                      className="inline-flex items-center gap-1 text-[#57534E] hover:text-[#1C1917] dark:text-[#A8A29E] dark:hover:text-[#ECE8DF] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <FileEdit className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Editor</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Editorial Manifesto link strip */}
      <section className="p-6 rounded-lg bg-[#F5F1E9] dark:bg-[#161916] border border-[#E5DFD3] dark:border-[#272B27] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="font-display text-lg font-semibold text-[#1C1917] dark:text-[#ECE8DF]">
            Alawise : Otra forma de decir cautela
          </h3>
          <p className="text-sm text-[#57534E] dark:text-[#A8A29E]">
            Consulta la página de créditos, concepto, arquitectura y licencia Creative Commons CC BY-NC-SA 4.0.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenManifesto}
          className="px-4 py-2 rounded-md text-sm font-medium border border-[#D4CCB8] dark:border-[#343A34] bg-white dark:bg-[#1E221E] text-[#1C1917] dark:text-[#ECE8DF] hover:bg-[#EAE4D8] dark:hover:bg-[#262C26] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Ver manifiesto y créditos
        </button>
      </section>
    </div>
  );
}
