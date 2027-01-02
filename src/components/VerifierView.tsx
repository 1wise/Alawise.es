import { ClassicBadge } from './ClassicBadge';
import { useMemo, useState } from 'react';
import { CheckCheck, CheckCircle2, FileEdit, Eye, Plus, Search, Trash2 } from 'lucide-react';
import { LANGUAGE_LABELS, loadBookDocument } from '../data/catalog';
import type {
  AlawiseRuleOptions,
  BookManifestItem,
  BookTab,
  CustomAlawiseRule,
  SavedBookEdit,
} from '../types/books';
import { computeLibrarySummary, transformToAlawise } from '../utils/alawiseEngine';

interface VerifierViewProps {
  manifest: BookManifestItem[];
  savedEdits: Record<string, SavedBookEdit>;
  rules: AlawiseRuleOptions;
  onUpdateRules: (next: AlawiseRuleOptions) => void;
  onOpenBook: (slug: string, tab: BookTab) => void;
  onSaveBookEdit: (edit: SavedBookEdit) => void;
}

type VerifierFilter = 'all' | 'with-changes' | 'es' | 'multilingual' | 'edited';

export function VerifierView({
  manifest,
  savedEdits,
  rules,
  onUpdateRules,
  onOpenBook,
  onSaveBookEdit,
}: VerifierViewProps) {
  const [filter, setFilter] = useState<VerifierFilter>('all');
  const [search, setSearch] = useState('');
  const [batchStatus, setBatchStatus] = useState<string | null>(null);
  const [isBatchRunning, setIsBatchRunning] = useState(false);

  // Custom rule form state
  const [customPattern, setCustomPattern] = useState('');
  const [customReplacement, setCustomReplacement] = useState('wise');
  const [customBookSlug, setCustomBookSlug] = useState('');

  const summary = useMemo(
    () => computeLibrarySummary(manifest, savedEdits, rules.includeMultilingual),
    [manifest, savedEdits, rules.includeMultilingual]
  );

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return manifest
      .map((book) => {
        const sabio =
          (rules.convertSabio || rules.convertSabiduria || rules.convertJudges || rules.convertGodInDestinySeries
            ? book.auditBaseline.sabioCount
            : 0) +
          (rules.includeMultilingual ? book.auditBaseline.multilingualSabioCount : 0);
        const cautela =
          (rules.convertCautela ? book.auditBaseline.cautelaCount : 0) +
          (rules.convertCautela && rules.includeMultilingual
            ? book.auditBaseline.multilingualCautelaCount
            : 0);
        const isEdited = Boolean(savedEdits[book.slug]);
        return { book, sabio, cautela, totalChanges: sabio + cautela, isEdited };
      })
      .filter(({ book, totalChanges, isEdited }) => {
        if (q) {
          const matchesQuery =
            book.title.toLowerCase().includes(q) ||
            book.author.toLowerCase().includes(q);
          if (!matchesQuery) return false;
        }
        if (filter === 'with-changes') return totalChanges > 0;
        if (filter === 'es') return book.language === 'es';
        if (filter === 'multilingual') return book.language !== 'es';
        if (filter === 'edited') return isEdited;
        return true;
      })
      .sort(
        (a, b) =>
          b.totalChanges - a.totalChanges ||
          a.book.title.localeCompare(b.book.title, 'es')
      );
  }, [manifest, rules, savedEdits, filter, search]);

  const handleAddCustomRule = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedPattern = customPattern.trim();
    const trimmedReplacement = customReplacement.trim();
    if (!trimmedPattern || !trimmedReplacement) return;

    const inferredCategory = trimmedReplacement.toLowerCase().includes('alawise')
      ? 'cautela'
      : 'sabio';

    const newRule: CustomAlawiseRule = {
      id: `cr-${Date.now()}`,
      pattern: trimmedPattern,
      replacement: trimmedReplacement,
      category: inferredCategory,
      bookSlug: customBookSlug || undefined,
    };

    onUpdateRules({
      ...rules,
      customRules: [...(rules.customRules ?? []), newRule],
    });
    setCustomPattern('');
  };

  const handleRemoveCustomRule = (ruleId: string) => {
    onUpdateRules({
      ...rules,
      customRules: (rules.customRules ?? []).filter((r) => r.id !== ruleId),
    });
  };

  const handleBatchVerifyAll = async () => {
    setIsBatchRunning(true);
    setBatchStatus('Verificando y convirtiendo obras con las reglas Alawise activas…');
    try {
      const targetBooks = manifest.filter(
        (b) =>
          b.slug !== '1-s' &&
          (b.auditBaseline.sabioCount > 0 ||
            b.auditBaseline.cautelaCount > 0 ||
            (rules.includeMultilingual &&
              (b.auditBaseline.multilingualSabioCount > 0 ||
                b.auditBaseline.multilingualCautelaCount > 0)) ||
            (rules.customRules?.length ?? 0) > 0)
      );

      let convertedBooks = 0;
      let totalSabio = 0;
      let totalCautela = 0;

      for (const item of targetBooks) {
        const doc = await loadBookDocument(item.slug);
        const result = transformToAlawise(doc.originalText, rules, undefined, item.slug);
        if (result.appliedCount > 0) {
          onSaveBookEdit({
            slug: item.slug,
            editedText: result.text,
            updatedAt: new Date().toISOString(),
            rulesSnapshot: { ...rules },
            verifiedByUser: true,
          });
          convertedBooks++;
          totalSabio += result.sabioApplied;
          totalCautela += result.cautelaApplied;
        }
      }

      setBatchStatus(
        `Verificación completada: ${convertedBooks} obras guardadas (${totalSabio} → wise/wises/ser wise, ${totalCautela} → alawise).`
      );
    } catch {
      setBatchStatus('No se pudo completar la verificación por lotes. Inténtalo de nuevo.');
    } finally {
      setIsBatchRunning(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="space-y-2">
        <p className="text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
          Control de fuentes y edición · {manifest.length} obras
        </p>
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#1C1917] dark:text-[#ECE8DF]">
              Verificador de fuentes
            </h2>
            <p className="text-sm text-[#57534E] dark:text-[#A8A29E] mt-1 max-w-2xl">
              Ajusta las reglas léxicas Alawise (jueces → wises, god/gods → wise/wises en la serie
              Destiny, sabiduría → ser wise, precaución y frases símiles → alawise) o añade tus
              propias equivalencias.
            </p>
          </div>
          <button
            type="button"
            onClick={handleBatchVerifyAll}
            disabled={isBatchRunning}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md text-sm font-medium bg-[#2F4A33] text-[#FAF8F4] hover:bg-[#243A27] disabled:opacity-60 dark:bg-[#7CA982] dark:text-[#111311] dark:hover:bg-[#91BC97] transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start md:self-auto"
          >
            <CheckCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>
              {isBatchRunning ? 'Verificando…' : 'Aplicar y guardar en todas'}
            </span>
          </button>
        </div>

        {batchStatus && (
          <p
            role="status"
            className="text-sm text-[#2F4A33] dark:text-[#91BC97] pt-2 font-medium"
          >
            {batchStatus}
          </p>
        )}
      </div>

      {/* Editorial Rules Bar */}
      <section
        aria-label="Reglas de conversión Alawise"
        className="p-5 rounded-lg bg-[#F5F1E9] dark:bg-[#161916] border border-[#E5DFD3] dark:border-[#272B27] space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[#1C1917] dark:text-[#ECE8DF]">
            Reglas de edición Alawise activas
          </h3>
          <p className="text-xs font-mono tabular-nums text-[#57534E] dark:text-[#A8A29E]">
            Base detectada: {summary.totalSabioToWise} → wise/wises · {summary.totalCautelaToAlawise} → alawise · {summary.userEditedCount}{' '}
            {summary.userEditedCount === 1 ? 'guardado' : 'guardados'}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-sm">
          <label className="flex items-start gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={rules.convertSabio}
              onChange={(e) =>
                onUpdateRules({ ...rules, convertSabio: e.target.checked })
              }
              className="mt-1 accent-[#2F4A33] w-4 h-4 cursor-pointer"
            />
            <span>
              <strong className="font-medium text-[#1C1917] dark:text-[#ECE8DF]">
                Sabio / sabios → wise / wises
              </strong>
              <span className="block text-xs text-[#57534E] dark:text-[#A8A29E]">
                Convierte sabio/sabia → wise, sabios/sabias → wises y sabiamente → alawise.
              </span>
            </span>
          </label>

          <label className="flex items-start gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={rules.convertSabiduria}
              onChange={(e) =>
                onUpdateRules({ ...rules, convertSabiduria: e.target.checked })
              }
              className="mt-1 accent-[#2F4A33] w-4 h-4 cursor-pointer"
            />
            <span>
              <strong className="font-medium text-[#1C1917] dark:text-[#ECE8DF]">
                Sabiduría → ser wise
              </strong>
              <span className="block text-xs text-[#57534E] dark:text-[#A8A29E]">
                Convierte sabiduría → ser wise, con sabiduría → alawise y wisdom → being wise.
              </span>
            </span>
          </label>

          <label className="flex items-start gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={rules.convertCautela}
              onChange={(e) =>
                onUpdateRules({ ...rules, convertCautela: e.target.checked })
              }
              className="mt-1 accent-[#8A5A2B] w-4 h-4 cursor-pointer"
            />
            <span>
              <strong className="font-medium text-[#1C1917] dark:text-[#ECE8DF]">
                Cautela y precaución → alawise
              </strong>
              <span className="block text-xs text-[#57534E] dark:text-[#A8A29E]">
                Convierte cautela, precaución, precauciones, cauteloso, precavido y frases como «con precaución».
              </span>
            </span>
          </label>

          <label className="flex items-start gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={rules.convertSimilarTerms}
              onChange={(e) =>
                onUpdateRules({ ...rules, convertSimilarTerms: e.target.checked })
              }
              className="mt-1 accent-[#8A5A2B] w-4 h-4 cursor-pointer"
            />
            <span>
              <strong className="font-medium text-[#1C1917] dark:text-[#ECE8DF]">
                Términos y frases símiles
              </strong>
              <span className="block text-xs text-[#57534E] dark:text-[#A8A29E]">
                Prudencia, circunspección, «con cuidado / tiento / mesura» → alawise; erudito, sensato, juicioso → wise/wises.
              </span>
            </span>
          </label>

          <label className="flex items-start gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={rules.convertJudges}
              onChange={(e) =>
                onUpdateRules({ ...rules, convertJudges: e.target.checked })
              }
              className="mt-1 accent-[#2F4A33] w-4 h-4 cursor-pointer"
            />
            <span>
              <strong className="font-medium text-[#1C1917] dark:text-[#ECE8DF]">
                Jueces → wise / wises (criterio Hammurabi)
              </strong>
              <span className="block text-xs text-[#57534E] dark:text-[#A8A29E]">
                Convierte juez / judge → wise y jueces / judges → wises en todo el archivo.
              </span>
            </span>
          </label>

          <label className="flex items-start gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={rules.convertGodInDestinySeries}
              onChange={(e) =>
                onUpdateRules({ ...rules, convertGodInDestinySeries: e.target.checked })
              }
              className="mt-1 accent-[#2F4A33] w-4 h-4 cursor-pointer"
            />
            <span>
              <strong className="font-medium text-[#1C1917] dark:text-[#ECE8DF]">
                Serie Destiny: god / gods → wise / wises
              </strong>
              <span className="block text-xs text-[#57534E] dark:text-[#A8A29E]">
                Activo en How to win games and influence destiny (I y II), Book of Changes y Masters of Destiny.
              </span>
            </span>
          </label>

          <label className="flex items-start gap-2.5 cursor-pointer select-none md:col-span-2">
            <input
              type="checkbox"
              checked={rules.includeMultilingual}
              onChange={(e) =>
                onUpdateRules({ ...rules, includeMultilingual: e.target.checked })
              }
              className="mt-1 accent-[#2F4A33] w-4 h-4 cursor-pointer"
            />
            <span>
              <strong className="font-medium text-[#1C1917] dark:text-[#ECE8DF]">
                Equivalentes multilingües (EN / IT / FR / LA)
              </strong>
              <span className="block text-xs text-[#57534E] dark:text-[#A8A29E]">
                Incluye sage/sages, savio/saggio/sapiens → wise/wises y caution/precaution/prudence/careful/cauto/cautelam → alawise.
              </span>
            </span>
          </label>
        </div>

        {/* Custom Editorial Rules Builder */}
        <div className="pt-4 border-t border-[#E5DFD3] dark:border-[#272B27] space-y-3">
          <h4 className="text-xs font-semibold text-[#1C1917] dark:text-[#ECE8DF]">
            Reglas personalizadas por término o frase
          </h4>

          <form
            onSubmit={handleAddCustomRule}
            className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
          >
            <input
              type="text"
              value={customPattern}
              onChange={(e) => setCustomPattern(e.target.value)}
              placeholder="Término o frase (ej. oráculo, con tiento…)"
              aria-label="Término o frase a sustituir"
              className="sm:col-span-4 px-3 py-1.5 text-xs rounded-md bg-white dark:bg-[#1E221E] border border-[#DDD6C8] dark:border-[#313631] text-[#1C1917] dark:text-[#ECE8DF] placeholder:text-[#78716C] focus:outline-none focus:border-[#2F4A33]"
            />
            <input
              type="text"
              value={customReplacement}
              onChange={(e) => setCustomReplacement(e.target.value)}
              placeholder="Reemplazo (wise, wises, alawise…)"
              aria-label="Reemplazo Alawise"
              className="sm:col-span-3 px-3 py-1.5 text-xs rounded-md bg-white dark:bg-[#1E221E] border border-[#DDD6C8] dark:border-[#313631] text-[#1C1917] dark:text-[#ECE8DF] focus:outline-none focus:border-[#2F4A33]"
            />
            <select
              value={customBookSlug}
              onChange={(e) => setCustomBookSlug(e.target.value)}
              aria-label="Ámbito de la regla personalizada"
              className="sm:col-span-3 px-2.5 py-1.5 text-xs rounded-md bg-white dark:bg-[#1E221E] border border-[#DDD6C8] dark:border-[#313631] text-[#1C1917] dark:text-[#ECE8DF]"
            >
              <option value="">Todas las obras</option>
              {manifest
                .filter((b) => b.slug !== '1-s')
                .map((b) => (
                  <option key={b.slug} value={b.slug}>
                    Solo: {b.title}
                  </option>
                ))}
            </select>
            <div className="sm:col-span-2 flex items-center">
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-md text-xs font-medium bg-[#1C1917] text-[#FAF8F4] hover:bg-[#292524] dark:bg-[#ECE8DF] dark:text-[#111311] dark:hover:bg-white transition-colors whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Añadir</span>
              </button>
            </div>
          </form>

          {(rules.customRules?.length ?? 0) > 0 && (
            <ul className="divide-y divide-[#E5DFD3] dark:divide-[#272B27] text-xs">
              {rules.customRules.map((rule) => {
                const scopeTitle = rule.bookSlug
                  ? manifest.find((b) => b.slug === rule.bookSlug)?.title ?? rule.bookSlug
                  : 'Todas las obras';
                return (
                  <li
                    key={rule.id}
                    className="py-2 flex items-center justify-between gap-3"
                  >
                    <span className="text-[#292524] dark:text-[#DFDBD2]">
                      <strong className="font-mono">«{rule.pattern}»</strong> →{' '}
                      <strong
                        className={
                          rule.category === 'cautela'
                            ? 'text-[#8A5A2B] dark:text-[#E2B27A]'
                            : 'text-[#2F4A33] dark:text-[#91BC97]'
                        }
                      >
                        {rule.replacement}
                      </strong>{' '}
                      <span className="text-[#78716C] dark:text-[#9CA39C]">
                        · {scopeTitle}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveCustomRule(rule.id)}
                      aria-label={`Eliminar regla ${rule.pattern}`}
                      className="p-1 text-[#78716C] hover:text-[#991B1B] dark:hover:text-[#F87171] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      {/* Filters & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Filtrar obras verificadas"
          className="flex items-center gap-1 p-1 rounded-lg bg-[#EFEAE0] dark:bg-[#1B1F1B] overflow-x-auto"
        >
          {(
            [
              ['all', `Todas (${manifest.length})`],
              ['with-changes', 'Con conversiones'],
              ['es', 'Castellano'],
              ['multilingual', 'Otros idiomas'],
              ['edited', `Guardadas (${Object.keys(savedEdits).length})`],
            ] as [VerifierFilter, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={filter === key}
              onClick={() => setFilter(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === key
                  ? 'bg-white dark:bg-[#272D27] text-[#1C1917] dark:text-[#FAF8F4] shadow-xs'
                  : 'text-[#57534E] dark:text-[#A8A29E] hover:text-[#1C1917] dark:hover:text-[#ECE8DF]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64 shrink-0">
          <Search
            className="w-4 h-4 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <label htmlFor="verifier-search" className="sr-only">
            Buscar en la tabla de verificación
          </label>
          <input
            id="verifier-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar obra o autor…"
            className="w-full pl-9 pr-3 py-1.5 text-sm rounded-md bg-white dark:bg-[#1A1D1A] border border-[#DDD6C8] dark:border-[#313631] text-[#1C1917] dark:text-[#ECE8DF] placeholder:text-[#78716C] focus:outline-none focus:border-[#2F4A33] dark:focus:border-[#7CA982]"
          />
        </div>
      </div>

      {/* Verification Table */}
      <div className="overflow-x-auto rounded-lg border border-[#E5DFD3] dark:border-[#272B27] bg-white dark:bg-[#161916]">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-[#E5DFD3] dark:border-[#272B27] bg-[#F7F4ED] dark:bg-[#1B1F1B] text-xs text-[#57534E] dark:text-[#A8A29E]">
              <th className="py-3 px-4 font-medium">Obra</th>
              <th className="py-3 px-3 font-medium whitespace-nowrap">Limpieza WP</th>
              <th className="py-3 px-3 font-medium text-right whitespace-nowrap">→ wise / wises</th>
              <th className="py-3 px-3 font-medium text-right whitespace-nowrap">→ alawise</th>
              <th className="py-3 px-4 font-medium text-right whitespace-nowrap">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EFEAE0] dark:divide-[#232723]">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-10 px-4 text-center text-[#78716C] dark:text-[#A8A29E]">
                  No hay obras que coincidan con el filtro actual.
                </td>
              </tr>
            ) : (
              rows.map(({ book, sabio, cautela, isEdited }) => {
                const cleanupNotes: string[] = [];
                if (book.diagnostics.removedResponsiveVoiceBloat) cleanupNotes.push('Sin RV-WP');
                if (book.diagnostics.recoveredHiddenTextarea) cleanupNotes.push('Texto recuperado');
                if (book.diagnostics.fixedEncoding) cleanupNotes.push('UTF-8');
                if (book.diagnostics.titleTypoFixed) cleanupNotes.push('Título corregido');
                if (cleanupNotes.length === 0) cleanupNotes.push('HTML limpio');

                return (
                  <tr
                    key={book.slug}
                    className="hover:bg-[#FAF8F4] dark:hover:bg-[#1B1F1B]/70 transition-colors"
                  >
                    <td className="py-3.5 px-4 align-top">
                      <button
                        type="button"
                        onClick={() => onOpenBook(book.slug, 'read')}
                        className="font-medium text-[#1C1917] dark:text-[#ECE8DF] hover:text-[#2F4A33] dark:hover:text-[#91BC97] text-left cursor-pointer"
                      >
                        {book.title}
                      </button>
                      <div><ClassicBadge slug={book.slug} /></div>
                      <div className="text-xs text-[#78716C] dark:text-[#9CA39C] mt-0.5">
                        {book.author} · {LANGUAGE_LABELS[book.language]} ·{' '}
                        <span className="font-mono tabular-nums">
                          {book.diagnostics.wordCount.toLocaleString('es-ES')} pal.
                        </span>
                        {isEdited && (
                          <span className="text-[#2F4A33] dark:text-[#91BC97] font-medium">
                            {' '}· Guardado Alawise
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-3.5 px-3 align-top text-xs text-[#57534E] dark:text-[#A8A29E]">
                      <div>{cleanupNotes.join(' · ')}</div>
                      <div className="font-mono tabular-nums text-[11px] text-[#78716C] dark:text-[#8E968E] mt-0.5">
                        {Math.round(book.diagnostics.rawHtmlBytes / 1024)} KB →{' '}
                        {Math.round(book.diagnostics.cleanTextBytes / 1024)} KB
                      </div>
                    </td>

                    <td className="py-3.5 px-3 align-top text-right font-mono tabular-nums">
                      {sabio > 0 ? (
                        <span className="text-[#2F4A33] dark:text-[#91BC97] font-medium">
                          {sabio}
                        </span>
                      ) : (
                        <span className="text-[#A8A29E] dark:text-[#57534E]">0</span>
                      )}
                      {book.auditBaseline.existingWiseCount > 0 && (
                        <span className="block text-[11px] text-[#78716C] dark:text-[#8E968E]">
                          +{book.auditBaseline.existingWiseCount} wise
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-3 align-top text-right font-mono tabular-nums">
                      {cautela > 0 ? (
                        <span className="text-[#8A5A2B] dark:text-[#E2B27A] font-medium">
                          {cautela}
                        </span>
                      ) : (
                        <span className="text-[#A8A29E] dark:text-[#57534E]">0</span>
                      )}
                      {book.auditBaseline.existingAlawiseCount > 0 && (
                        <span className="block text-[11px] text-[#78716C] dark:text-[#8E968E]">
                          +{book.auditBaseline.existingAlawiseCount} alawise
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-3 text-xs font-medium">
                        <button
                          type="button"
                          onClick={() => onOpenBook(book.slug, sabio + cautela > 0 ? 'audit' : 'read')}
                          aria-label={`Auditar ${book.title}`}
                          className="inline-flex items-center gap-1 text-[#57534E] hover:text-[#1C1917] dark:text-[#A8A29E] dark:hover:text-[#ECE8DF] cursor-pointer"
                        >
                          {sabio + cautela > 0 ? (
                            <>
                              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Auditar</span>
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#2F4A33] dark:text-[#91BC97]" aria-hidden="true" />
                              <span>Leer</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenBook(book.slug, 'edit')}
                          aria-label={`Editar ${book.title}`}
                          className="inline-flex items-center gap-1 text-[#2F4A33] dark:text-[#91BC97] hover:underline cursor-pointer"
                        >
                          <FileEdit className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Editar</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
