import { ClassicBadge } from './ClassicBadge';
import { originalApproval } from '../data/classics';
import { memo, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Download,
  RotateCcw,
  Save,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { LANGUAGE_LABELS, loadBookDocument } from '../data/catalog';
import type {
  AlawiseRuleOptions,
  BookDocument,
  BookTab,
  SavedBookEdit,
} from '../types/books';
import {
  analyzeAlawiseText,
  buildExportHtml,
  buildExportMarkdown,
  extractChapters,
  transformToAlawise,
} from '../utils/alawiseEngine';

interface BookWorkspaceProps {
  slug: string;
  initialTab: BookTab;
  rules: AlawiseRuleOptions;
  savedEdit?: SavedBookEdit;
  onSaveEdit: (edit: SavedBookEdit) => void;
  onResetEdit: (slug: string) => void;
  onBackToVerifier: () => void;
}

const SPEECH_LANG_MAP: Record<string, string> = {
  es: 'es-ES',
  en: 'en-US',
  it: 'it-IT',
  fr: 'fr-FR',
  la: 'it-IT',
};

const CHAPTER_HEADING_RE =
  /^(?:Cap[ií]tulo|CAP[IÍ]TULO|Cap\.\s*\d+|Libro|LIBRO|Canto|CANTO|Book|BOOK|Mandala|MANDALA|Rune|Parte|PARTE|Pr[oó]logo|PR[OÓ]LOGO|Proemio|Ep[ií]logo|HYMN)/i;

const ReadingProse = memo(function ReadingProse({
  paragraphs,
  fontSizeClass,
}: {
  paragraphs: string[];
  fontSizeClass: string;
}) {
  return (
    <div
      data-testid="book-reading-body"
      className={`reading-prose max-w-[68ch] space-y-5 text-[#292524] dark:text-[#DFDBD2] [overflow-anchor:none] ${fontSizeClass}`}
    >
      {paragraphs.map((para, index) => {
        const isChapterHeading = para.length < 115 && CHAPTER_HEADING_RE.test(para);
        if (isChapterHeading) {
          return (
            <h3
              id={`para-${index}`}
              key={index}
              className="font-display text-xl sm:text-2xl font-semibold text-[#1C1917] dark:text-[#FAF8F4] pt-5 scroll-mt-24"
            >
              {para}
            </h3>
          );
        }
        return (
          <p
            id={`para-${index}`}
            key={index}
            className="whitespace-pre-line scroll-mt-24"
          >
            {para}
          </p>
        );
      })}
    </div>
  );
});

const MATCH_GROUP_LABELS: Record<string, string> = {
  es: 'Norma base',
  sabiduria: 'Sabiduría → ser wise',
  similar: 'Término / frase símil',
  judges: 'Jueces → wise / wises',
  'destiny-gods': 'Serie Destiny: god/gods → wise/wises',
  multilingual: 'Equivalente multilingüe',
  custom: 'Regla personalizada',
};

export function BookWorkspace({
  slug,
  initialTab,
  rules,
  savedEdit,
  onSaveEdit,
  onResetEdit,
  onBackToVerifier,
}: BookWorkspaceProps) {
  const [doc, setDoc] = useState<BookDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<BookTab>(initialTab);
  const [fontScale, setFontScale] = useState<'sm' | 'base' | 'lg'>('base');

  // Per-match exclusions for Audit mode
  const [excludedIds, setExcludedIds] = useState<Set<string>>(() => new Set());
  const [auditFilter, setAuditFilter] = useState<'all' | 'sabio' | 'cautela'>('all');

  // Editor state
  const [editorText, setEditorText] = useState('');
  const [editorNotice, setEditorNotice] = useState<string | null>(null);
  const [editorChunkMode, setEditorChunkMode] = useState<'chunk' | 'full'>('full');
  const [editorChunkIndex, setEditorChunkIndex] = useState(0);

  // Speech reader state
  const [isSpeaking, setIsSpeaking] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab, slug]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setExcludedIds(new Set());
    setEditorNotice(null);

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
    }

    loadBookDocument(slug)
      .then((loaded) => {
        if (cancelled) return;
        setDoc(loaded);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Error cargando el libro.');
        setLoading(false);
      });

    return () => {
      cancelled = true;
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [slug]);

  const autoTransformed = useMemo(() => {
    if (!doc) return null;
    return transformToAlawise(doc.originalText, rules, excludedIds, doc.slug);
  }, [doc, rules, excludedIds]);

  const activeAlawiseText = useMemo(() => {
    if (!doc) return '';
    if (savedEdit) return savedEdit.editedText;
    return autoTransformed?.text ?? doc.originalText;
  }, [doc, savedEdit, autoTransformed]);

  // Sync editor buffer when switching books or loading document
  useEffect(() => {
    if (!doc) return;
    const baseText = savedEdit ? savedEdit.editedText : autoTransformed?.text ?? doc.originalText;
    setEditorText(baseText);
    // Open full text directly in editor for all books up to 220 KB (includes El Camino Del Wise, Hammurabi, El Arte de la Guerra, El Príncipe, etc.)
    setEditorChunkMode(baseText.length > 220_000 ? 'chunk' : 'full');
    setEditorChunkIndex(0);
  }, [doc, savedEdit]);

  const displayText = activeAlawiseText;

  const paragraphs = useMemo(
    () => displayText.split(/\n\n+/).filter(Boolean),
    [displayText]
  );

  const chapters = useMemo(() => extractChapters(displayText), [displayText]);

  const filteredMatches = useMemo(() => {
    const all = autoTransformed?.matches ?? [];
    if (auditFilter === 'all') return all;
    return all.filter((m) => m.category === auditFilter);
  }, [autoTransformed, auditFilter]);

  const editorAudit = useMemo(() => {
    if (activeTab !== 'edit') {
      return {
        sabioMatches: 0,
        cautelaMatches: 0,
        existingWiseCount: 0,
        existingAlawiseCount: 0,
        isFullyAlawise: true,
        matches: [],
      };
    }
    return analyzeAlawiseText(editorText, rules, doc?.slug);
  }, [activeTab, editorText, rules, doc?.slug]);

  // Chunk mode only for ultra-massive works (>220KB like Don Quijote, Divina Comedia, Rig Vedas)
  const EDITOR_CHUNK_SIZE = 250;
  const editorAllParagraphs = useMemo(
    () => editorText.split(/\n\n+/),
    [editorText]
  );
  const editorTotalChunks = Math.max(
    1,
    Math.ceil(editorAllParagraphs.length / EDITOR_CHUNK_SIZE)
  );
  const safeChunkIndex = Math.min(editorChunkIndex, editorTotalChunks - 1);

  const currentEditorChunkValue = useMemo(() => {
    if (editorChunkMode === 'full') return editorText;
    const start = safeChunkIndex * EDITOR_CHUNK_SIZE;
    return editorAllParagraphs.slice(start, start + EDITOR_CHUNK_SIZE).join('\n\n');
  }, [editorChunkMode, editorText, editorAllParagraphs, safeChunkIndex]);

  const handleEditorChange = (nextVal: string) => {
    setEditorNotice(null);
    if (editorChunkMode === 'full') {
      setEditorText(nextVal);
      return;
    }
    const start = safeChunkIndex * EDITOR_CHUNK_SIZE;
    const before = editorAllParagraphs.slice(0, start);
    const after = editorAllParagraphs.slice(start + EDITOR_CHUNK_SIZE);
    const merged = [...before, ...nextVal.split(/\n\n+/), ...after].join('\n\n');
    setEditorText(merged);
  };

  const handleApplyRulesInEditor = () => {
    const transformed = transformToAlawise(editorText, rules, undefined, doc?.slug);
    setEditorText(transformed.text);
    if (transformed.appliedCount > 0) {
      setEditorNotice(
        `Aplicado en la obra completa: ${transformed.sabioApplied} referencias → wise/wises/ser wise y ${transformed.cautelaApplied} referencias → alawise.`
      );
    } else {
      setEditorNotice('La obra completa ya cumple íntegramente el estándar Alawise.');
    }
  };

  const handleSaveEditor = () => {
    if (!doc) return;
    onSaveEdit({
      slug: doc.slug,
      editedText: editorText,
      updatedAt: new Date().toISOString(),
      rulesSnapshot: { ...rules },
      verifiedByUser: true,
    });
    setEditorNotice('Edición Alawise guardada localmente en el navegador.');
  };

  const handleRestoreOriginal = () => {
    if (!doc) return;
    onResetEdit(doc.slug);
    setExcludedIds(new Set());
    const fresh = transformToAlawise(doc.originalText, rules, undefined, doc.slug);
    setEditorText(fresh.text);
    setEditorNotice('Se restauró la edición automática a partir del texto limpio original.');
  };

  const handleToggleSpeech = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !doc) return;
    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(displayText.slice(0, 12000));
    utterance.lang = SPEECH_LANG_MAP[doc.language] ?? 'es-ES';
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    setIsSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  const handleDownload = (format: 'md' | 'html') => {
    if (!doc) return;
    const textToExport = activeTab === 'edit' ? editorText : activeAlawiseText;
    const content =
      format === 'md'
        ? buildExportMarkdown(doc.title, doc.author, textToExport, {
            sabioApplied: autoTransformed?.sabioApplied ?? 0,
            cautelaApplied: autoTransformed?.cautelaApplied ?? 0,
          })
        : buildExportHtml(doc.title, doc.author, textToExport);
    const mime = format === 'md' ? 'text/markdown;charset=utf-8' : 'text/html;charset=utf-8';
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${doc.slug}-alawise.${format}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const jumpToParagraph = (paragraphIndex: number) => {
    setActiveTab('read');
    requestAnimationFrame(() => {
      setTimeout(() => {
        const el = document.getElementById(`para-${paragraphIndex}`);
        el?.scrollIntoView({ behavior: 'auto', block: 'start' });
      }, 40);
    });
  };

  const toggleExclusion = (matchId: string) => {
    setExcludedIds((prev) => {
      const next = new Set(prev);
      if (next.has(matchId)) next.delete(matchId);
      else next.add(matchId);
      return next;
    });
  };

  if (loading) {
    return (
      <div className="py-12 space-y-4 animate-pulse" aria-live="polite">
        <div className="h-4 w-40 bg-[#EAE4D8] dark:bg-[#232723] rounded" />
        <div className="h-9 w-2/3 bg-[#EAE4D8] dark:bg-[#232723] rounded" />
        <div className="h-4 w-full bg-[#EFEAE0] dark:bg-[#1D211D] rounded" />
        <div className="h-4 w-11/12 bg-[#EFEAE0] dark:bg-[#1D211D] rounded" />
        <div className="h-4 w-4/5 bg-[#EFEAE0] dark:bg-[#1D211D] rounded" />
      </div>
    );
  }

  if (error || !doc) {
    return (
      <div className="p-6 rounded-lg border border-[#E5DFD3] dark:border-[#272B27] bg-white dark:bg-[#171A17] space-y-3">
        <h2 className="font-display text-xl font-semibold text-[#1C1917] dark:text-[#ECE8DF]">
          No se pudo abrir la obra
        </h2>
        <p className="text-sm text-[#57534E] dark:text-[#A8A29E]">
          {error ?? 'Obra no encontrada en el archivo local.'}
        </p>
        <button
          type="button"
          onClick={onBackToVerifier}
          className="px-4 py-2 rounded-md text-sm font-medium bg-[#2F4A33] text-[#FAF8F4] cursor-pointer"
        >
          Volver al verificador
        </button>
      </div>
    );
  }

  const fontSizeClass =
    fontScale === 'sm' ? 'text-[15px]' : fontScale === 'lg' ? 'text-[19px]' : 'text-[17px]';

  const indexLabel =
    doc.slug === 'codigo-de-hammurabi'
      ? `Leyes (${chapters.length})…`
      : `Índice (${chapters.length})…`;

  return (
    <article className="space-y-6">
      {/* Breadcrumb & Book Metadata Header */}
      <header className="space-y-4 pb-6 border-b border-[#E5DFD3] dark:border-[#272B27]">
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#57534E] dark:text-[#A8A29E]">
          <button
            type="button"
            onClick={onBackToVerifier}
            className="inline-flex items-center gap-1.5 hover:text-[#1C1917] dark:hover:text-[#ECE8DF] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Verificador de fuentes</span>
          </button>

          <span className="font-mono tabular-nums">
            {LANGUAGE_LABELS[doc.language]} · {doc.diagnostics.wordCount.toLocaleString('es-ES')} palabras ·{' '}
            Obra completa ({Math.round(doc.diagnostics.cleanTextBytes / 1024)} KB)
          </span>
        </div>

        <div className="space-y-1.5">
          <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#1C1917] dark:text-[#ECE8DF] tracking-tight">
            {doc.title}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <ClassicBadge slug={doc.slug} />
            {doc.slug === 'the-psychedelic-experience' && <a href="/catalogo-editorial.html#leary-metzner-alpert-1964" className="text-xs underline text-[#2F4A33] dark:text-[#91BC97]">Obra e interpretación histórica · derechos de edición pendientes</a>}
            {originalApproval(doc.slug) && <a href={originalApproval(doc.slug)!.source} target="_blank" rel="noopener noreferrer" className="text-xs underline text-[#2F4A33] dark:text-[#91BC97]">Referencia histórica del original</a>}
          </div>
          <p className="text-sm text-[#57534E] dark:text-[#A8A29E]">
            {doc.author}
            {doc.diagnostics.titleTypoFixed && (
              <span> · Título corregido desde «{doc.originalTitle}»</span>
            )}
            {savedEdit && (
              <span className="text-[#2F4A33] dark:text-[#91BC97] font-medium">
                {' '}· Edición personalizada guardada
              </span>
            )}
          </p>
        </div>

        {/* Workspace Tab Bar + Export Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div
            role="tablist"
            aria-label="Modos de trabajo del libro"
            className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#EFEAE0] dark:bg-[#1B1F1B]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'read'}
              onClick={() => setActiveTab('read')}
              className={`px-3.5 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'read'
                  ? 'bg-white dark:bg-[#272D27] text-[#1C1917] dark:text-[#FAF8F4] shadow-xs'
                  : 'text-[#57534E] dark:text-[#A8A29E] hover:text-[#1C1917] dark:hover:text-[#ECE8DF]'
              }`}
            >
              Lectura
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'audit'}
              onClick={() => setActiveTab('audit')}
              className={`px-3.5 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'audit'
                  ? 'bg-white dark:bg-[#272D27] text-[#1C1917] dark:text-[#FAF8F4] shadow-xs'
                  : 'text-[#57534E] dark:text-[#A8A29E] hover:text-[#1C1917] dark:hover:text-[#ECE8DF]'
              }`}
            >
              Fuentes
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'edit'}
              onClick={() => setActiveTab('edit')}
              className={`px-3.5 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'edit'
                  ? 'bg-white dark:bg-[#272D27] text-[#1C1917] dark:text-[#FAF8F4] shadow-xs'
                  : 'text-[#57534E] dark:text-[#A8A29E] hover:text-[#1C1917] dark:hover:text-[#ECE8DF]'
              }`}
            >
              Editor
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleDownload('md')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-[#D8D0C2] dark:border-[#313631] text-[#44403C] dark:text-[#D6D3CD] hover:bg-[#F2EEE6] dark:hover:bg-[#1E221E] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Markdown</span>
            </button>
            <button
              type="button"
              onClick={() => handleDownload('html')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-[#D8D0C2] dark:border-[#313631] text-[#44403C] dark:text-[#D6D3CD] hover:bg-[#F2EEE6] dark:hover:bg-[#1E221E] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>HTML estático</span>
            </button>
          </div>
        </div>
      </header>

      {/* TAB 1: CONTINUOUS FULL-BOOK READING MODE */}
      {activeTab === 'read' && (
        <div className="space-y-6">
          {/* Reader Utility Strip */}
          <div className="p-3.5 rounded-lg bg-[#F5F1E9] dark:bg-[#161916] border border-[#E5DFD3] dark:border-[#272B27] flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <button
                type="button"
                onClick={handleToggleSpeech}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium bg-white dark:bg-[#222722] border border-[#D8D0C2] dark:border-[#343A34] text-[#1C1917] dark:text-[#ECE8DF] hover:bg-[#EAE4D8] dark:hover:bg-[#2B312B] transition-colors cursor-pointer"
              >
                {isSpeaking ? (
                  <>
                    <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Detener lectura</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Escuchar</span>
                  </>
                )}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {chapters.length > 0 && (
                <>
                  <label htmlFor="chapter-select" className="sr-only">
                    Ir al capítulo o ley
                  </label>
                  <select
                    id="chapter-select"
                    defaultValue=""
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (!Number.isNaN(val)) jumpToParagraph(val);
                    }}
                    className="max-w-56 px-2.5 py-1.5 text-xs rounded-md bg-white dark:bg-[#222722] border border-[#D8D0C2] dark:border-[#343A34] text-[#1C1917] dark:text-[#ECE8DF]"
                  >
                    <option value="">{indexLabel}</option>
                    {chapters.map((ch) => (
                      <option key={ch.id} value={ch.paragraphIndex}>
                        {ch.title}
                      </option>
                    ))}
                  </select>
                </>
              )}

              <div className="inline-flex items-center rounded-md border border-[#D8D0C2] dark:border-[#343A34] bg-white dark:bg-[#222722] overflow-hidden text-xs">
                {(['sm', 'base', 'lg'] as const).map((sz, i) => (
                  <button
                    key={sz}
                    type="button"
                    aria-label={`Tamaño de letra ${sz === 'sm' ? 'pequeño' : sz === 'lg' ? 'grande' : 'normal'}`}
                    onClick={() => setFontScale(sz)}
                    className={`px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                      fontScale === sz
                        ? 'bg-[#2F4A33] text-[#FAF8F4] dark:bg-[#7CA982] dark:text-[#111311]'
                        : 'text-[#57534E] dark:text-[#A8A29E] hover:bg-[#F2EEE6] dark:hover:bg-[#2B312B]'
                    } ${i > 0 ? 'border-l border-[#D8D0C2] dark:border-[#343A34]' : ''}`}
                  >
                    {sz === 'sm' ? 'A-' : sz === 'lg' ? 'A+' : 'A'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Reading Status Note */}
          <div className="text-xs text-[#57534E] dark:text-[#A8A29E] flex flex-wrap items-center justify-between gap-2 tabular-nums">
            <span>
              {savedEdit
                ? 'Copia personalizada guardada en este navegador'
                : `${doc.author} · ${LANGUAGE_LABELS[doc.language]}`}
            </span>
            <span className="font-mono">
              Texto íntegro · {paragraphs.length.toLocaleString('es-ES')} párrafos
            </span>
          </div>

          {/* Continuous Full-Book Prose Reading Column */}
          <ReadingProse paragraphs={paragraphs} fontSizeClass={fontSizeClass} />
        </div>
      )}

      {/* TAB 2: AUDIT CHANGES */}
      {activeTab === 'audit' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#EFEAE0] dark:bg-[#1B1F1B]">
              {(
                [
                  ['all', `Todas (${autoTransformed?.matches.length ?? 0})`],
                  ['sabio', `Sabio → wise (${autoTransformed?.matches.filter((m) => m.category === 'sabio').length ?? 0})`],
                  ['cautela', `Cautela → alawise (${autoTransformed?.matches.filter((m) => m.category === 'cautela').length ?? 0})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setAuditFilter(key)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                    auditFilter === key
                      ? 'bg-white dark:bg-[#272D27] text-[#1C1917] dark:text-[#FAF8F4] shadow-xs'
                      : 'text-[#57534E] dark:text-[#A8A29E] hover:text-[#1C1917] dark:hover:text-[#ECE8DF]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {excludedIds.size > 0 && (
              <button
                type="button"
                onClick={() => setExcludedIds(new Set())}
                className="text-xs font-medium text-[#2F4A33] dark:text-[#91BC97] hover:underline cursor-pointer"
              >
                Restaurar {excludedIds.size} exclusiones
              </button>
            )}
          </div>

          {filteredMatches.length === 0 ? (
            <div className="p-8 rounded-lg border border-[#E5DFD3] dark:border-[#272B27] bg-white dark:bg-[#161916] text-center space-y-2">
              <p className="font-display text-lg font-semibold text-[#1C1917] dark:text-[#ECE8DF]">
                Sin sustituciones pendientes en esta categoría
              </p>
              <p className="text-sm text-[#57534E] dark:text-[#A8A29E]">
                Esta obra no contiene referencias sin convertir bajo las reglas activas.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#EFEAE0] dark:divide-[#232723] rounded-lg border border-[#E5DFD3] dark:border-[#272B27] bg-white dark:bg-[#161916]">
              {filteredMatches.slice(0, 200).map((match) => {
                const isExcluded = excludedIds.has(match.id);
                return (
                  <li key={match.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="text-xs font-mono tabular-nums text-[#78716C] dark:text-[#9CA39C]">
                        Párrafo {match.paragraphIndex + 1} ·{' '}
                        {MATCH_GROUP_LABELS[match.languageGroup] ??
                          (match.category === 'sabio' ? 'Regla wise' : 'Regla alawise')}
                      </div>
                      <p className="font-serif text-sm text-[#292524] dark:text-[#DFDBD2] leading-relaxed">
                        <span>{match.contextBefore}</span>
                        {isExcluded ? (
                          <strong className="px-1 rounded-xs bg-[#E5DFD3] dark:bg-[#2C312C] text-[#1C1917] dark:text-[#FAF8F4]">
                            {match.original}
                          </strong>
                        ) : (
                          <>
                            <del className="text-[#991B1B] dark:text-[#F87171] mr-1">
                              {match.original}
                            </del>
                            <ins
                              className={`no-underline font-semibold px-1 rounded-xs ${
                                match.category === 'cautela'
                                  ? 'bg-[#8A5A2B]/15 text-[#78491C] dark:bg-[#E2B27A]/20 dark:text-[#F0C998]'
                                  : 'bg-[#2F4A33]/15 text-[#1F3A24] dark:bg-[#7CA982]/20 dark:text-[#A8D4AE]'
                              }`}
                            >
                              {match.replacement}
                            </ins>
                          </>
                        )}
                        <span>{match.contextAfter}</span>
                      </p>
                    </div>

                    <div className="flex items-center gap-3 shrink-0 text-xs font-medium">
                      <button
                        type="button"
                        onClick={() => toggleExclusion(match.id)}
                        className="px-2.5 py-1 rounded border border-[#D8D0C2] dark:border-[#343A34] text-[#44403C] dark:text-[#D6D3CD] hover:bg-[#F2EEE6] dark:hover:bg-[#232723] cursor-pointer whitespace-nowrap"
                      >
                        {isExcluded ? 'Aplicar Alawise' : 'Mantener original'}
                      </button>
                      <button
                        type="button"
                        onClick={() => jumpToParagraph(match.paragraphIndex)}
                        className="text-[#2F4A33] dark:text-[#91BC97] hover:underline cursor-pointer whitespace-nowrap"
                      >
                        Ir al pasaje
                      </button>
                    </div>
                  </li>
                );
              })}
              {filteredMatches.length > 200 && (
                <li className="p-3 text-center text-xs text-[#78716C] dark:text-[#9CA39C]">
                  Mostrando las primeras 200 de {filteredMatches.length} sustituciones (todas se aplican en la lectura y exportación).
                </li>
              )}
            </ul>
          )}
        </div>
      )}

      {/* TAB 3: LIVE ALAWISE EDITOR */}
      {activeTab === 'edit' && (
        <div className="space-y-4">
          {/* Live Linter & Action Toolbar */}
          <div className="p-4 rounded-lg bg-[#F5F1E9] dark:bg-[#161916] border border-[#E5DFD3] dark:border-[#272B27] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs sm:text-sm tabular-nums">
                {editorAudit.isFullyAlawise ? (
                  <span className="inline-flex items-center gap-1.5 font-medium text-[#2F4A33] dark:text-[#91BC97]">
                    <Check className="w-4 h-4" aria-hidden="true" />
                    Verificado: 0 referencias pendientes ({editorAudit.existingWiseCount} wise · {editorAudit.existingAlawiseCount} alawise)
                  </span>
                ) : (
                  <span className="font-medium text-[#8A5A2B] dark:text-[#E2B27A]">
                    Pendientes en el borrador: {editorAudit.sabioMatches} sabio · {editorAudit.cautelaMatches} cautela
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleApplyRulesInEditor}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium bg-[#2F4A33] text-[#FAF8F4] hover:bg-[#243A27] dark:bg-[#7CA982] dark:text-[#111311] dark:hover:bg-[#91BC97] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <CheckCheck className="w-4 h-4" aria-hidden="true" />
                  <span>Aplicar reglas Alawise</span>
                </button>

                <button
                  type="button"
                  onClick={handleSaveEditor}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium bg-white dark:bg-[#222722] border border-[#C9BEA8] dark:border-[#3A423A] text-[#1C1917] dark:text-[#ECE8DF] hover:bg-[#EAE4D8] dark:hover:bg-[#2B312B] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Save className="w-4 h-4" aria-hidden="true" />
                  <span>Guardar edición</span>
                </button>

                <button
                  type="button"
                  onClick={handleRestoreOriginal}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs sm:text-sm font-medium text-[#57534E] dark:text-[#A8A29E] hover:text-[#1C1917] dark:hover:text-[#ECE8DF] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Restaurar</span>
                </button>
              </div>
            </div>

            {editorNotice && (
              <p role="status" className="text-xs font-medium text-[#2F4A33] dark:text-[#91BC97]">
                {editorNotice}
              </p>
            )}

            {editorText.length > 220_000 && (
              <div className="pt-2 border-t border-[#E5DFD3] dark:border-[#272B27] flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[#57534E] dark:text-[#A8A29E]">
                  Obra muy extensa ({editorAllParagraphs.length.toLocaleString('es-ES')} párrafos): puedes editar por bloques o el texto completo.
                </span>
                <div className="flex items-center gap-2">
                  <label htmlFor="editor-chunk-select" className="sr-only">
                    Bloque de edición
                  </label>
                  <select
                    id="editor-chunk-select"
                    value={editorChunkMode === 'full' ? 'full' : String(safeChunkIndex)}
                    onChange={(e) => {
                      if (e.target.value === 'full') {
                        setEditorChunkMode('full');
                      } else {
                        setEditorChunkMode('chunk');
                        setEditorChunkIndex(Number(e.target.value));
                      }
                    }}
                    className="px-2.5 py-1 rounded bg-white dark:bg-[#222722] border border-[#D8D0C2] dark:border-[#343A34] text-[#1C1917] dark:text-[#ECE8DF]"
                  >
                    {Array.from({ length: editorTotalChunks }, (_, idx) => (
                      <option key={idx} value={String(idx)}>
                        Bloque {idx + 1} de {editorTotalChunks} (párr. {idx * EDITOR_CHUNK_SIZE + 1}–{Math.min((idx + 1) * EDITOR_CHUNK_SIZE, editorAllParagraphs.length)})
                      </option>
                    ))}
                    <option value="full">Texto completo</option>
                  </select>
                </div>
              </div>
            )}
          </div>

          <div>
            <label htmlFor="alawise-manuscript-editor" className="sr-only">
              Editor de manuscrito Alawise para {doc.title}
            </label>
            <textarea
              id="alawise-manuscript-editor"
              value={currentEditorChunkValue}
              onChange={(e) => handleEditorChange(e.target.value)}
              rows={22}
              spellCheck={false}
              className="w-full p-5 rounded-lg bg-white dark:bg-[#141714] border border-[#DDD6C8] dark:border-[#2E342E] font-serif text-base leading-relaxed text-[#1C1917] dark:text-[#ECE8DF] focus:outline-none focus:border-[#2F4A33] dark:focus:border-[#7CA982] resize-y"
            />
          </div>
        </div>
      )}
    </article>
  );
}
