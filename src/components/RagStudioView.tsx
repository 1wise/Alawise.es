import { originalApproval } from '../data/classics';
import { ClassicBadge } from './ClassicBadge';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Database,
  Download,
  ExternalLink,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Upload,
} from 'lucide-react';
import { LANGUAGE_LABELS, loadBookDocument } from '../data/catalog';
import { getT42PresetById } from '../data/t42Catalog';
import type {
  AlawiseRuleOptions,
  BookManifestItem,
  RagBundleVerificationResult,
  RagChunk,
  RagChunkStrategy,
  RagConfig,
  RagPersonaPreset,
  RagResponseLanguage,
  SavedBookEdit,
  SourceEditionReview,
  T42FormativePreset,
} from '../types/books';
import { transformToAlawise } from '../utils/alawiseEngine';
import {
  assemblePromptWithContext,
  buildRagBundleJson,
  buildRagJsonl,
  buildRagKnowledgeMarkdown,
  buildRagOllamaModelfile,
  chunkBookText,
  composeOpenMindsSystemPrompt,
  CORPUS_PRESETS,
  DEFAULT_OPENMINDS_PROMPT,
  DEFAULT_RAG_CONFIG,
  estimateTokensFromWords,
  filterExportableChunks,
  filterIndexableSlugs,
  getEffectiveSourceReview,
  isSourceRedistributable,
  NEVER_INDEX_SLUGS,
  RAG_PERSONA_PROFILES,
  RIGHTS_STATUS_LABELS,
  searchRagChunks,
  verifyRagBundleJson,
} from '../utils/ragEngine';
import { T42PresetsPanel } from './T42PresetsPanel';
import { LocalEditorialAssistantPanel } from './LocalEditorialAssistantPanel';

interface RagStudioViewProps {
  manifest: BookManifestItem[];
  savedEdits: Record<string, SavedBookEdit>;
  rules: AlawiseRuleOptions;
  config: RagConfig;
  sourceReviews: Record<string, SourceEditionReview>;
  onUpdateConfig: (next: RagConfig) => void;
  onUpdateSourceReviews: (next: Record<string, SourceEditionReview>) => void;
  onOpenBook?: (slug: string) => void;
}

const DEFAULT_SAMPLE_QUERIES = [
  '¿Cómo actuar con cautela ante una decisión difícil?',
  'leyes sobre sentencias, testigos y jueces',
  'how to win games and influence destiny',
  'estrategia en la guerra y gobierno del príncipe',
];

function triggerFileDownload(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function RagStudioView({
  manifest,
  savedEdits,
  rules,
  config,
  sourceReviews,
  onUpdateConfig,
  onUpdateSourceReviews,
  onOpenBook,
}: RagStudioViewProps) {
  const corpusBooks = useMemo(
    () => manifest.filter((b) => !NEVER_INDEX_SLUGS.has(b.slug)),
    [manifest]
  );

  const selectedBookItems = useMemo(() => {
    const selectedSet = new Set(filterIndexableSlugs(config.selectedSlugs));
    return corpusBooks.filter((b) => selectedSet.has(b.slug));
  }, [corpusBooks, config.selectedSlugs]);

  const activeT42Preset = useMemo(
    () => getT42PresetById(config.activeT42PresetId),
    [config.activeT42PresetId]
  );

  const [bookSearch, setBookSearch] = useState('');
  const [chunks, setChunks] = useState<RagChunk[]>([]);
  const [isBuilding, setIsBuilding] = useState(false);
  const [buildError, setBuildError] = useState<string | null>(null);
  const [builtSignature, setBuiltSignature] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<'system' | 'assembled' | 'sha256' | null>(null);
  const [previousCustomConfig, setPreviousCustomConfig] = useState<RagConfig | null>(null);
  const [importStatus, setImportStatus] = useState<RagBundleVerificationResult | null>(null);

  // Live retrieval tester state
  const [testQuery, setTestQuery] = useState(
    activeT42Preset?.syntheticQueries[0] ?? DEFAULT_SAMPLE_QUERIES[0]
  );
  const [showAssembledPrompt, setShowAssembledPrompt] = useState(false);
  const autoBuiltOnceRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeSampleQueries = activeT42Preset?.syntheticQueries ?? DEFAULT_SAMPLE_QUERIES;

  const systemPrompt = useMemo(
    () => composeOpenMindsSystemPrompt(config, selectedBookItems),
    [config, selectedBookItems]
  );

  const systemPromptTokens = useMemo(
    () => estimateTokensFromWords(systemPrompt.trim().split(/\s+/).filter(Boolean).length),
    [systemPrompt]
  );

  const indexSignature = useMemo(
    () =>
      JSON.stringify({
        slugs: [...filterIndexableSlugs(config.selectedSlugs)].sort(),
        chunkStrategy: config.chunkStrategy,
        chunkSizeWords: config.chunkSizeWords,
        chunkOverlapWords: config.chunkOverlapWords,
        includeMetadataHeader: config.includeMetadataHeader,
        useAlawiseEdition: config.useAlawiseEdition,
      }),
    [
      config.selectedSlugs,
      config.chunkStrategy,
      config.chunkSizeWords,
      config.chunkOverlapWords,
      config.includeMetadataHeader,
      config.useAlawiseEdition,
    ]
  );

  const isIndexStale = chunks.length > 0 && builtSignature !== indexSignature;

  const buildIndex = useCallback(async () => {
    if (selectedBookItems.length === 0) {
      setChunks([]);
      setBuiltSignature(indexSignature);
      setBuildError('Selecciona al menos una obra del archivo para generar el índice RAG.');
      return;
    }

    setIsBuilding(true);
    setBuildError(null);
    try {
      const allChunks: RagChunk[] = [];
      for (const item of selectedBookItems) {
        const doc = await loadBookDocument(item.slug);
        const sourceText = savedEdits[item.slug]
          ? savedEdits[item.slug].editedText
          : transformToAlawise(doc.originalText, rules, undefined, item.slug).text;
        const review = getEffectiveSourceReview(item, sourceReviews);
        const bookChunks = chunkBookText(doc, sourceText, { ...config, useAlawiseEdition: true }, review);
        allChunks.push(...bookChunks);
      }
      setChunks(allChunks);
      setBuiltSignature(indexSignature);
    } catch (err) {
      setBuildError(
        err instanceof Error
          ? err.message
          : 'No se pudo construir el índice RAG. Inténtalo de nuevo.'
      );
    } finally {
      setIsBuilding(false);
    }
  }, [selectedBookItems, config, savedEdits, rules, sourceReviews, indexSignature]);

  useEffect(() => {
    if (autoBuiltOnceRef.current) return;
    autoBuiltOnceRef.current = true;
    if (selectedBookItems.length > 0 && selectedBookItems.length <= 10) {
      void buildIndex();
    }
  }, [buildIndex, selectedBookItems.length]);

  const filteredCorpusBooks = useMemo(() => {
    const q = bookSearch.trim().toLowerCase();
    if (!q) return corpusBooks;
    return corpusBooks.filter(
      (b) =>
        b.title.toLowerCase().includes(q) ||
        b.author.toLowerCase().includes(q) ||
        LANGUAGE_LABELS[b.language].toLowerCase().includes(q)
    );
  }, [corpusBooks, bookSearch]);

  const selectedWordsTotal = useMemo(
    () => selectedBookItems.reduce((acc, b) => acc + b.diagnostics.wordCount, 0),
    [selectedBookItems]
  );

  const rightsSummary = useMemo(() => {
    let verifiedCount = 0;
    let pendingCount = 0;
    for (const item of selectedBookItems) {
      const review = getEffectiveSourceReview(item, sourceReviews);
      if (isSourceRedistributable(review)) {
        verifiedCount += 1;
      } else {
        pendingCount += 1;
      }
    }
    return { verifiedCount, pendingCount };
  }, [selectedBookItems, sourceReviews]);

  const exportGate = useMemo(
    () =>
      filterExportableChunks(chunks, {
        manifest,
        sourceReviews,
        enforceVerifiedRights: Boolean(config.enforceVerifiedRights),
      }),
    [chunks, manifest, sourceReviews, config.enforceVerifiedRights]
  );

  const builtStats = useMemo(() => {
    const activeChunks = exportGate.exportableChunks;
    const totalWords = activeChunks.reduce((acc, c) => acc + c.wordCount, 0);
    const totalTokens = activeChunks.reduce((acc, c) => acc + c.estimatedTokens, 0);
    const avgWords = activeChunks.length > 0 ? Math.round(totalWords / activeChunks.length) : 0;
    const booksIndexed = new Set(activeChunks.map((c) => c.slug)).size;
    return { totalWords, totalTokens, avgWords, booksIndexed };
  }, [exportGate.exportableChunks]);

  const bundlePreviewJson = useMemo(() => {
    if (chunks.length === 0) return '';
    return buildRagBundleJson(config, systemPrompt, chunks, {
      manifest,
      sourceReviews,
      enforceVerifiedRights: Boolean(config.enforceVerifiedRights),
    });
  }, [config, systemPrompt, chunks, manifest, sourceReviews]);

  const currentContentSha256 = useMemo(() => {
    if (!bundlePreviewJson) return null;
    try {
      const parsed = JSON.parse(bundlePreviewJson);
      return (parsed?.manifest?.contentSha256 as string) ?? null;
    } catch {
      return null;
    }
  }, [bundlePreviewJson]);

  const retrievalHits = useMemo(
    () => searchRagChunks(chunks, testQuery, config.topK),
    [chunks, testQuery, config.topK]
  );

  const assembledPrompt = useMemo(
    () =>
      assemblePromptWithContext(systemPrompt, testQuery, retrievalHits, {
        maxContextChars: config.maxContextChars,
        literaryAnalogyNotice: Boolean(activeT42Preset),
      }),
    [systemPrompt, testQuery, retrievalHits, config.maxContextChars, activeT42Preset]
  );

  const handleCopy = async (key: 'system' | 'assembled' | 'sha256', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    }
  };

  const applyPersonaPreset = (presetId: Exclude<RagPersonaPreset, 'personalizado'>) => {
    const profile = RAG_PERSONA_PROFILES[presetId];
    onUpdateConfig({
      ...config,
      activeT42PresetId: null,
      personaPreset: presetId,
      cautionLevel: profile.cautionLevel,
      depthLevel: profile.depthLevel,
      citationStrictness: profile.citationStrictness,
      directnessLevel: profile.directnessLevel,
    });
  };

  const handleSelectT42Preset = (preset: T42FormativePreset) => {
    if (!config.activeT42PresetId) {
      setPreviousCustomConfig({ ...config, selectedSlugs: [...config.selectedSlugs] });
    }
    onUpdateConfig({
      ...preset.ragConfig,
      selectedSlugs: filterIndexableSlugs([...preset.ragConfig.selectedSlugs]),
    });
    setTestQuery(preset.syntheticQueries[0]);
  };

  const handleClearT42Preset = () => {
    onUpdateConfig({
      ...DEFAULT_RAG_CONFIG,
      selectedSlugs: [...DEFAULT_RAG_CONFIG.selectedSlugs],
    });
    setTestQuery(DEFAULT_SAMPLE_QUERIES[0]);
  };

  const handleRevertCustomConfig = () => {
    if (!previousCustomConfig) return;
    onUpdateConfig({
      ...previousCustomConfig,
      selectedSlugs: [...previousCustomConfig.selectedSlugs],
    });
    setPreviousCustomConfig(null);
  };

  const handleAddExpansionSlugs = (slugs: string[]) => {
    const merged = filterIndexableSlugs([...config.selectedSlugs, ...slugs]);
    onUpdateConfig({ ...config, selectedSlugs: merged });
  };

  const handleToggleSourceVerified = (book: BookManifestItem) => {
    if (NEVER_INDEX_SLUGS.has(book.slug)) return;
    const current = getEffectiveSourceReview(book, sourceReviews);
    const isNowVerified = !isSourceRedistributable(current);
    const nextReview: SourceEditionReview = {
      slug: book.slug,
      rightsStatus: isNowVerified ? 'verified_public_domain' : 'pending_review',
      editionLabel: isNowVerified
        ? book.editionLabel || `Edición revisada manualmente (${book.title})`
        : book.editionLabel || 'Edición del archivo alawise.es (pendiente de revisión)',
      licenseLabel: isNowVerified
        ? book.licenseLabel || 'Dominio público / permisos verificados por el editor'
        : 'Pendiente de revisión de edición y derechos',
      sourceUrl: book.sourceUrl,
      reviewedAt: isNowVerified ? new Date().toISOString().slice(0, 10) : null,
      changesSummary: isNowVerified
        ? 'Edición y permisos confirmados manualmente para exportación RAG.'
        : 'Marcado como pendiente de revisión; bloqueado en modo estricto de derechos.',
    };
    onUpdateSourceReviews({
      ...sourceReviews,
      [book.slug]: nextReview,
    });
  };

  const updateSlider = (
    field: 'cautionLevel' | 'depthLevel' | 'citationStrictness' | 'directnessLevel',
    value: number
  ) => {
    onUpdateConfig({
      ...config,
      personaPreset: 'personalizado',
      [field]: value,
    });
  };

  const toggleBookSlug = (slug: string) => {
    if (NEVER_INDEX_SLUGS.has(slug)) return;
    const exists = config.selectedSlugs.includes(slug);
    const nextSlugs = exists
      ? config.selectedSlugs.filter((s) => s !== slug)
      : [...config.selectedSlugs, slug];
    onUpdateConfig({ ...config, selectedSlugs: filterIndexableSlugs(nextSlugs) });
  };

  const handleImportBundleFile = async (file: File | null) => {
    if (!file) return;
    const text = await file.text();
    const result = verifyRagBundleJson(text);
    setImportStatus(result);
    if (result.isValid && result.bundle) {
      const importedConfig: RagConfig = {
        ...DEFAULT_RAG_CONFIG,
        ...result.bundle.config,
        selectedSlugs: filterIndexableSlugs(result.bundle.config.selectedSlugs),
      };
      onUpdateConfig(importedConfig);
      setChunks(result.bundle.chunks);
      setBuiltSignature(
        JSON.stringify({
          slugs: [...importedConfig.selectedSlugs].sort(),
          chunkStrategy: importedConfig.chunkStrategy,
          chunkSizeWords: importedConfig.chunkSizeWords,
          chunkOverlapWords: importedConfig.chunkOverlapWords,
          includeMetadataHeader: importedConfig.includeMetadataHeader,
          useAlawiseEdition: true,
        })
      );
      setBuildError(null);
    }
  };

  return (
    <div className="space-y-8">
      {/* Studio Header */}
      <header className="space-y-2">
        <p className="text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
          OpenMinds · Taller de conocimiento portable · AlaWise × T42
        </p>
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#1C1917] dark:text-[#ECE8DF]">
              Estudio RAG OpenMinds de Alawise.es
            </h2>
            <p className="text-sm text-[#57534E] dark:text-[#A8A29E] mt-1 max-w-2xl">
              Separa la voz y el discurso (System Prompt) de las fuentes del archivo, verifica los
              derechos de cada edición, ensaya la recuperación local y exporta paquetes verificables
              con SHA-256 sin necesidad de alojar modelos.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void buildIndex()}
            disabled={isBuilding || selectedBookItems.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md text-sm font-medium bg-[#2F4A33] text-[#FAF8F4] hover:bg-[#243A27] disabled:opacity-60 dark:bg-[#7CA982] dark:text-[#111311] dark:hover:bg-[#91BC97] transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start md:self-auto"
          >
            <RefreshCw
              className={`w-4 h-4 shrink-0 ${isBuilding ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>
              {isBuilding
                ? 'Construyendo índice…'
                : chunks.length > 0
                  ? 'Reconstruir índice RAG'
                  : 'Construir índice RAG'}
            </span>
          </button>
        </div>

        {buildError && (
          <p role="alert" className="text-sm text-[#991B1B] dark:text-[#F87171] pt-1 font-medium">
            {buildError}
          </p>
        )}
      </header>

      {/* SECTION 1: VOICE & DISCOURSE (SYSTEM PROMPT + T42 FORMATIVE PRESETS) */}
      <section
        aria-label="Configuración de voz, discurso y System Prompt OpenMinds"
        className="p-5 sm:p-6 rounded-lg bg-[#F5F1E9] dark:bg-[#161916] border border-[#E5DFD3] dark:border-[#272B27] space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-[#2F4A33] dark:text-[#91BC97]" aria-hidden="true" />
            <h3 className="font-display text-lg font-semibold text-[#1C1917] dark:text-[#ECE8DF]">
              1. Voz y discurso (System Prompt)
            </h3>
          </div>
          <button
            type="button"
            onClick={() => {
              onUpdateConfig({ ...DEFAULT_RAG_CONFIG });
              setTestQuery(DEFAULT_SAMPLE_QUERIES[0]);
            }}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#57534E] hover:text-[#1C1917] dark:text-[#A8A29E] dark:hover:text-[#ECE8DF] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Restablecer ajustes</span>
          </button>
        </div>

        {/* New Family: T42 · Divulgación formativa */}
        <T42PresetsPanel
          manifest={manifest}
          config={config}
          sourceReviews={sourceReviews}
          canRevertCustom={Boolean(previousCustomConfig)}
          onSelectT42Preset={handleSelectT42Preset}
          onClearT42Preset={handleClearT42Preset}
          onRevertCustomConfig={handleRevertCustomConfig}
          onAddExpansionSlugs={handleAddExpansionSlugs}
          onToggleSourceVerified={handleToggleSourceVerified}
          onOpenBook={onOpenBook}
        />

        {/* Base Prompt Seed */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="openminds-base-prompt"
              className="text-xs font-semibold text-[#1C1917] dark:text-[#ECE8DF]"
            >
              Semilla del System Prompt (artefacto de personalidad separado del corpus)
            </label>
            {config.baseSystemPrompt !== DEFAULT_OPENMINDS_PROMPT && (
              <button
                type="button"
                onClick={() =>
                  onUpdateConfig({ ...config, baseSystemPrompt: DEFAULT_OPENMINDS_PROMPT })
                }
                className="text-xs text-[#2F4A33] dark:text-[#91BC97] hover:underline cursor-pointer"
              >
                Usar frase original OpenMinds
              </button>
            )}
          </div>
          <textarea
            id="openminds-base-prompt"
            rows={2}
            value={config.baseSystemPrompt}
            onChange={(e) => onUpdateConfig({ ...config, baseSystemPrompt: e.target.value })}
            className="w-full px-3.5 py-2.5 text-sm font-serif rounded-md bg-white dark:bg-[#1E221E] border border-[#DDD6C8] dark:border-[#313631] text-[#1C1917] dark:text-[#ECE8DF] focus:outline-none focus:border-[#2F4A33] dark:focus:border-[#7CA982]"
          />
        </div>

        {/* Classic OpenMinds Persona Presets (preserved intact) */}
        <div className="space-y-2">
          <p className="text-xs font-semibold text-[#1C1917] dark:text-[#ECE8DF]">
            Perfiles clásicos OpenMinds
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {(
              Object.values(
                RAG_PERSONA_PROFILES
              ) as (typeof RAG_PERSONA_PROFILES)[keyof typeof RAG_PERSONA_PROFILES][]
            ).map((profile) => {
              const isSelected = !config.activeT42PresetId && config.personaPreset === profile.id;
              return (
                <button
                  key={profile.id}
                  type="button"
                  onClick={() =>
                    applyPersonaPreset(profile.id as Exclude<RagPersonaPreset, 'personalizado'>)
                  }
                  className={`p-3 rounded-md border text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-white dark:bg-[#222822] border-[#2F4A33] dark:border-[#7CA982]'
                      : 'bg-white/60 dark:bg-[#1A1D1A] border-[#E5DFD3] dark:border-[#2B302B] hover:border-[#C9BEA8] dark:hover:border-[#3A423A]'
                  }`}
                >
                  <span className="block text-xs font-semibold text-[#1C1917] dark:text-[#ECE8DF]">
                    {profile.label}
                  </span>
                  <span className="block text-[11px] text-[#57534E] dark:text-[#A8A29E] mt-0.5 leading-snug">
                    {profile.description}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 4 Behavioral Sliders */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
          {(
            [
              ['cautionLevel', 'Cautela (alawise)', 'Exploratorio', 'Máxima cautela'],
              ['depthLevel', 'Profundidad filosófica', 'Práctico', 'Contemplativo'],
              ['citationStrictness', 'Fidelidad al corpus', 'Libre', 'Estricto con citas'],
              ['directnessLevel', 'Síntesis y estilo', 'Narrativo', 'Aforístico / directo'],
            ] as const
          ).map(([field, label, minLabel, maxLabel]) => (
            <div key={field} className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor={`slider-${field}`}
                  className="font-medium text-[#1C1917] dark:text-[#ECE8DF]"
                >
                  {label}
                </label>
                <span className="font-mono tabular-nums text-[#2F4A33] dark:text-[#91BC97] font-semibold">
                  {config[field]}/5
                </span>
              </div>
              <input
                id={`slider-${field}`}
                type="range"
                min={1}
                max={5}
                step={1}
                value={config[field]}
                onChange={(e) => updateSlider(field, Number(e.target.value))}
                className="w-full accent-[#2F4A33] dark:accent-[#7CA982] cursor-pointer"
              />
              <div className="flex items-center justify-between text-[11px] text-[#78716C] dark:text-[#9CA39C]">
                <span>{minLabel}</span>
                <span>{maxLabel}</span>
              </div>
            </div>
          ))}
        </div>

        {/* Language, Edition & Extra Instructions */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#E5DFD3] dark:border-[#272B27]">
          <div className="space-y-1.5">
            <label
              htmlFor="rag-response-lang"
              className="block text-xs font-medium text-[#1C1917] dark:text-[#ECE8DF]"
            >
              Idioma de respuesta del modelo
            </label>
            <select
              id="rag-response-lang"
              value={config.responseLanguage}
              onChange={(e) =>
                onUpdateConfig({
                  ...config,
                  responseLanguage: e.target.value as RagResponseLanguage,
                })
              }
              className="w-full px-3 py-2 text-xs rounded-md bg-white dark:bg-[#1E221E] border border-[#DDD6C8] dark:border-[#313631] text-[#1C1917] dark:text-[#ECE8DF]"
            >
              <option value="es">Castellano</option>
              <option value="auto">Mismo idioma que el usuario</option>
              <option value="en">English</option>
              <option value="multilingual">Multilingüe (aprovecha citas en todos los idiomas)</option>
            </select>
          </div>

          <div className="flex items-end pb-1">
            <label className="flex items-start gap-2.5 cursor-pointer select-none text-xs">
              <input
                type="checkbox"
                checked={true}
                disabled
                className="mt-0.5 accent-[#2F4A33] w-4 h-4 cursor-pointer"
              />
              <span>
                <strong className="font-medium text-[#1C1917] dark:text-[#ECE8DF] block">
                  Indexar en edición Alawise activa
                </strong>
                <span className="text-[#57534E] dark:text-[#A8A29E]">
                  El corpus de trabajo usa exclusivamente la edición AlaWise. El original se conserva en el lector.
                </span>
              </span>
            </label>
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="rag-extra-instructions"
            className="block text-xs font-medium text-[#1C1917] dark:text-[#ECE8DF]"
          >
            Directrices adicionales (opcional)
          </label>
          <textarea
            id="rag-extra-instructions"
            rows={2}
            value={config.extraInstructions}
            onChange={(e) => onUpdateConfig({ ...config, extraInstructions: e.target.value })}
            placeholder="Ej. Contrasta siempre dos obras distintas antes de concluir, evita jerga corporativa…"
            className="w-full px-3 py-2 text-xs rounded-md bg-white dark:bg-[#1E221E] border border-[#DDD6C8] dark:border-[#313631] text-[#1C1917] dark:text-[#ECE8DF] placeholder:text-[#78716C] focus:outline-none focus:border-[#2F4A33]"
          />
        </div>

        {/* Live System Prompt Preview */}
        <div className="space-y-2 pt-2 border-t border-[#E5DFD3] dark:border-[#272B27]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#1C1917] dark:text-[#ECE8DF]">
              Vista previa del System Prompt{' '}
              <span className="font-mono font-normal text-[#78716C] dark:text-[#9CA39C] tabular-nums">
                (~{systemPromptTokens} tokens)
              </span>
            </span>
            <button
              type="button"
              onClick={() => void handleCopy('system', systemPrompt)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-white dark:bg-[#222722] border border-[#D8D0C2] dark:border-[#343A34] text-[#1C1917] dark:text-[#ECE8DF] hover:bg-[#EAE4D8] dark:hover:bg-[#2B312B] transition-colors cursor-pointer"
            >
              {copiedKey === 'system' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#2F4A33] dark:text-[#91BC97]" aria-hidden="true" />
                  <span>Copiado</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copiar System Prompt</span>
                </>
              )}
            </button>
          </div>
          <pre
            data-testid="rag-system-prompt-preview"
            className="p-4 rounded-md bg-white dark:bg-[#111311] border border-[#E5DFD3] dark:border-[#272B27] font-mono text-xs leading-relaxed text-[#292524] dark:text-[#DFDBD2] whitespace-pre-wrap max-h-60 overflow-y-auto"
          >
            {systemPrompt}
          </pre>
        </div>
      </section>

      {/* SECTION 2: SOURCES, EDITION RIGHTS & CHUNKING PARAMETERS */}
      <section
        aria-label="Fuentes, derechos de edición y parámetros de troceado"
        className="p-5 sm:p-6 rounded-lg bg-white dark:bg-[#161916] border border-[#E5DFD3] dark:border-[#272B27] space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-[#2F4A33] dark:text-[#91BC97]" aria-hidden="true" />
            <h3 className="font-display text-lg font-semibold text-[#1C1917] dark:text-[#ECE8DF]">
              2. Fuentes, derechos de edición y troceado (Corpus)
            </h3>
          </div>
          <span className="text-xs font-mono tabular-nums text-[#57534E] dark:text-[#A8A29E]">
            {selectedBookItems.length} de {corpusBooks.length} obras ·{' '}
            {selectedWordsTotal.toLocaleString('es-ES')} pal. (~
            {estimateTokensFromWords(selectedWordsTotal).toLocaleString('es-ES')} tokens)
          </span>
        </div>

        {/* Strict Rights Verification Gate */}
        <div className="p-3.5 rounded-md bg-[#FAF8F4] dark:bg-[#1A1E1A] border border-[#E5DFD3] dark:border-[#2B302B] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <label className="flex items-start gap-2.5 cursor-pointer select-none text-xs">
            <input
              type="checkbox"
              data-testid="rag-enforce-rights-toggle"
              checked={Boolean(config.enforceVerifiedRights)}
              onChange={(e) =>
                onUpdateConfig({ ...config, enforceVerifiedRights: e.target.checked })
              }
              className="mt-0.5 accent-[#2F4A33] w-4 h-4 cursor-pointer"
            />
            <span>
              <strong className="font-semibold text-[#1C1917] dark:text-[#ECE8DF] block">
                Bloquear redistribución textual de obras con derechos pendientes
              </strong>
              <span className="text-[#57534E] dark:text-[#A8A29E]">
                Los clásicos están aprobados para consulta local. La exportación textual se gestiona por separado.
                En exportación, las ediciones sin verificar quedan como referencia bibliográfica (sin copiar su texto). La página <code className="font-mono">/1-s/</code>{' '}
                está excluida siempre.
              </span>
            </span>
          </label>
          <div className="text-[11px] font-mono tabular-nums shrink-0 text-right space-y-0.5">
            <div className="text-[#2F4A33] dark:text-[#91BC97]">
              {corpusBooks.filter(b=>originalApproval(b.slug)).length} clásicos aprobados (catálogo)
            </div>
            <div className="text-[#2F4A33] dark:text-[#91BC97]">
              {rightsSummary.verifiedCount} ediciones verificadas (selección)
            </div>
            <div className="text-[#8A5A2B] dark:text-[#E2B27A]">
              {rightsSummary.pendingCount} ediciones sin exportación textual registrada (selección)
            </div>
          </div>
        </div>

        {/* Corpus Presets */}
        <div className="flex flex-wrap items-center gap-2">
          {CORPUS_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() =>
                onUpdateConfig({ ...config, selectedSlugs: preset.resolveSlugs(manifest) })
              }
              title={preset.description}
              className="px-3 py-1.5 rounded-md text-xs font-medium border border-[#DDD6C8] dark:border-[#313631] bg-[#FAF8F4] dark:bg-[#1C201C] text-[#1C1917] dark:text-[#ECE8DF] hover:border-[#2F4A33] dark:hover:border-[#7CA982] transition-colors cursor-pointer"
            >
              {preset.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => onUpdateConfig({ ...config, selectedSlugs: [] })}
            className="px-2.5 py-1.5 text-xs text-[#78716C] hover:text-[#1C1917] dark:text-[#9CA39C] dark:hover:text-[#ECE8DF] cursor-pointer"
          >
            Limpiar selección
          </button>
        </div>

        {/* Book Checklist with per-source rights status & toggle */}
        <div className="space-y-2.5">
          <div className="relative">
            <Search
              className="w-4 h-4 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="rag-corpus-search" className="sr-only">
              Filtrar obras del corpus RAG
            </label>
            <input
              id="rag-corpus-search"
              type="search"
              value={bookSearch}
              onChange={(e) => setBookSearch(e.target.value)}
              placeholder="Filtrar obras por título, autor o idioma…"
              className="w-full pl-9 pr-3 py-1.5 text-xs rounded-md bg-[#FAF8F4] dark:bg-[#1B1F1B] border border-[#DDD6C8] dark:border-[#313631] text-[#1C1917] dark:text-[#ECE8DF] placeholder:text-[#78716C] focus:outline-none focus:border-[#2F4A33]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-64 overflow-y-auto pr-1 border border-[#EFEAE0] dark:border-[#232723] rounded-md p-2.5 bg-[#FAF8F4]/60 dark:bg-[#121512]">
            {filteredCorpusBooks.map((book) => {
              const checked = config.selectedSlugs.includes(book.slug);
              const review = getEffectiveSourceReview(book, sourceReviews);
              const verified = isSourceRedistributable(review);

              return (
                <div
                  key={book.slug}
                  className={`flex items-start gap-2 p-2 rounded transition-colors text-xs ${
                    checked
                      ? 'bg-[#EAE4D8]/70 dark:bg-[#222822]'
                      : 'hover:bg-[#F2EEE6]/70 dark:hover:bg-[#1A1E1A]'
                  }`}
                >
                  <label className="flex items-start gap-2 min-w-0 flex-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleBookSlug(book.slug)}
                      className="mt-0.5 accent-[#2F4A33] cursor-pointer"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-[#1C1917] dark:text-[#ECE8DF] truncate">
                        {book.title}
                      </span>
                      <ClassicBadge slug={book.slug} />
                      <span className="block text-[11px] text-[#78716C] dark:text-[#9CA39C] tabular-nums">
                        {LANGUAGE_LABELS[book.language]} ·{' '}
                        {book.diagnostics.wordCount.toLocaleString('es-ES')} pal.
                      </span>
                    </span>
                  </label>

                  <button
                    type="button"
                    onClick={() => handleToggleSourceVerified(book)}
                    title={review.licenseLabel}
                    aria-label={`Estado de derechos de ${book.title}: ${RIGHTS_STATUS_LABELS[review.rightsStatus]}`}
                    className={`shrink-0 mt-0.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium cursor-pointer ${
                      verified
                        ? 'bg-[#E6F0E8] text-[#1E3B23] dark:bg-[#1F3523] dark:text-[#91BC97]'
                        : 'bg-[#F5ECDF] text-[#7A4B1E] dark:bg-[#312618] dark:text-[#E2B27A]'
                    }`}
                  >
                    {verified ? (
                      <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                    ) : (
                      <ShieldAlert className="w-3 h-3" aria-hidden="true" />
                    )}
                    <span>{verified ? 'Edición OK' : 'Permisos de exportación'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Chunking Dials */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-3 border-t border-[#EFEAE0] dark:border-[#232723]">
          <div className="space-y-1.5">
            <label
              htmlFor="rag-chunk-strategy"
              className="block text-xs font-medium text-[#1C1917] dark:text-[#ECE8DF]"
            >
              Estrategia de corte
            </label>
            <select
              id="rag-chunk-strategy"
              value={config.chunkStrategy}
              onChange={(e) =>
                onUpdateConfig({
                  ...config,
                  chunkStrategy: e.target.value as RagChunkStrategy,
                })
              }
              className="w-full px-2.5 py-2 text-xs rounded-md bg-[#FAF8F4] dark:bg-[#1E221E] border border-[#DDD6C8] dark:border-[#313631] text-[#1C1917] dark:text-[#ECE8DF]"
            >
              <option value="paragraphs">Por párrafos (equilibrado)</option>
              <option value="sections">Por capítulos / leyes</option>
              <option value="fixed">Ventana fija de palabras</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="rag-chunk-size"
                className="font-medium text-[#1C1917] dark:text-[#ECE8DF]"
              >
                Tamaño de bloque
              </label>
              <span className="font-mono tabular-nums text-[#2F4A33] dark:text-[#91BC97]">
                {config.chunkSizeWords} pal.
              </span>
            </div>
            <input
              id="rag-chunk-size"
              type="range"
              min={100}
              max={600}
              step={10}
              value={config.chunkSizeWords}
              onChange={(e) =>
                onUpdateConfig({ ...config, chunkSizeWords: Number(e.target.value) })
              }
              className="w-full accent-[#2F4A33] cursor-pointer"
            />
            <p className="text-[11px] font-mono tabular-nums text-[#78716C] dark:text-[#9CA39C]">
              ~{estimateTokensFromWords(config.chunkSizeWords)} tokens / fragmento
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="rag-chunk-overlap"
                className="font-medium text-[#1C1917] dark:text-[#ECE8DF]"
              >
                Solape (Overlap)
              </label>
              <span className="font-mono tabular-nums text-[#8A5A2B] dark:text-[#E2B27A]">
                {config.chunkOverlapWords} pal.
              </span>
            </div>
            <input
              id="rag-chunk-overlap"
              type="range"
              min={0}
              max={120}
              step={5}
              value={config.chunkOverlapWords}
              onChange={(e) =>
                onUpdateConfig({ ...config, chunkOverlapWords: Number(e.target.value) })
              }
              className="w-full accent-[#8A5A2B] cursor-pointer"
            />
            <p className="text-[11px] text-[#78716C] dark:text-[#9CA39C]">
              Conserva continuidad entre bloques
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="rag-topk"
                className="font-medium text-[#1C1917] dark:text-[#ECE8DF]"
              >
                Top-K pasajes
              </label>
              <span className="font-mono tabular-nums text-[#2F4A33] dark:text-[#91BC97]">
                {config.topK}
              </span>
            </div>
            <input
              id="rag-topk"
              type="range"
              min={1}
              max={10}
              step={1}
              value={config.topK}
              onChange={(e) => onUpdateConfig({ ...config, topK: Number(e.target.value) })}
              className="w-full accent-[#2F4A33] cursor-pointer"
            />
            <p className="text-[11px] text-[#78716C] dark:text-[#9CA39C]">
              Fragmentos inyectados por consulta
            </p>
          </div>
        </div>

        {/* Metadata header, context char budget & Ollama template */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-2 border-t border-[#EFEAE0] dark:border-[#232723] items-center">
          <label className="flex items-center gap-2.5 cursor-pointer select-none text-xs">
            <input
              type="checkbox"
              checked={config.includeMetadataHeader}
              onChange={(e) =>
                onUpdateConfig({ ...config, includeMetadataHeader: e.target.checked })
              }
              className="accent-[#2F4A33] w-4 h-4 cursor-pointer"
            />
            <span className="text-[#1C1917] dark:text-[#ECE8DF]">
              Cabecera <code className="font-mono text-[11px]">[Obra | Autor | Sección]</code>
            </span>
          </label>

          <div className="flex items-center gap-2">
            <label
              htmlFor="rag-context-budget"
              className="text-xs font-medium text-[#57534E] dark:text-[#A8A29E] whitespace-nowrap"
            >
              Presupuesto contexto:
            </label>
            <input
              id="rag-context-budget"
              type="number"
              min={0}
              max={32000}
              step={200}
              value={config.maxContextChars ?? 0}
              onChange={(e) =>
                onUpdateConfig({
                  ...config,
                  maxContextChars: Math.max(0, Number(e.target.value) || 0),
                })
              }
              className="w-24 px-2 py-1.5 text-xs font-mono tabular-nums rounded-md bg-[#FAF8F4] dark:bg-[#1E221E] border border-[#DDD6C8] dark:border-[#313631] text-[#1C1917] dark:text-[#ECE8DF]"
            />
            <span className="text-[11px] text-[#78716C] dark:text-[#9CA39C]">car. (0 = libre)</span>
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="rag-ollama-model"
              className="text-xs font-medium text-[#57534E] dark:text-[#A8A29E] whitespace-nowrap"
              title="Plantilla local de exportación Modelfile; no lanza llamadas ni exige Ollama instalado."
            >
              Plantilla Ollama:
            </label>
            <input
              id="rag-ollama-model"
              type="text"
              value={config.ollamaBaseModel}
              onChange={(e) => onUpdateConfig({ ...config, ollamaBaseModel: e.target.value })}
              placeholder="gpt-oss:20b"
              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono rounded-md bg-[#FAF8F4] dark:bg-[#1E221E] border border-[#DDD6C8] dark:border-[#313631] text-[#1C1917] dark:text-[#ECE8DF]"
            />
          </div>
        </div>
      </section>

      {/* SECTION 3: EXPORTS, SHA-256 INTEGRITY, OFFLINE IMPORT & LIVE RETRIEVAL TESTER */}
      <section
        aria-label="Exportación portable, verificación SHA-256 y probador de recuperación"
        className="p-5 sm:p-6 rounded-lg bg-[#F5F1E9] dark:bg-[#161916] border border-[#E5DFD3] dark:border-[#272B27] space-y-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-semibold text-[#1C1917] dark:text-[#ECE8DF]">
              3. Exportar paquete verificable y probar recuperación local
            </h3>
            {isIndexStale && (
              <p className="text-xs text-[#8A5A2B] dark:text-[#E2B27A] mt-0.5 font-medium">
                Has modificado el corpus o el troceado. Pulsa «Reconstruir índice RAG» para
                reflejar los cambios.
              </p>
            )}
          </div>
          {isIndexStale && (
            <button
              type="button"
              onClick={() => void buildIndex()}
              disabled={isBuilding}
              className="px-3 py-1.5 rounded-md text-xs font-medium bg-[#2F4A33] text-[#FAF8F4] hover:bg-[#243A27] dark:bg-[#7CA982] dark:text-[#111311] cursor-pointer"
            >
              Actualizar ahora
            </button>
          )}
        </div>

        {/* 4-column index stats */}
        <div
          data-testid="rag-index-stats"
          className="grid grid-cols-2 lg:grid-cols-4 gap-4 border-y border-[#E5DFD3] dark:border-[#272B27] py-4"
        >
          <div>
            <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">Obras exportables</p>
            <p className="font-mono text-xl font-medium text-[#1C1917] dark:text-[#ECE8DF] tabular-nums mt-0.5">
              {builtStats.booksIndexed}
            </p>
            {exportGate.blockedSlugs.length > 0 && (
              <p className="text-[11px] text-[#8A5A2B] dark:text-[#E2B27A] mt-0.5">
                +{exportGate.blockedSlugs.length} solo referencia
              </p>
            )}
          </div>
          <div>
            <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">Fragmentos para indexar</p>
            <p className="font-mono text-xl font-medium text-[#2F4A33] dark:text-[#91BC97] tabular-nums mt-0.5">
              {exportGate.exportableChunks.length.toLocaleString('es-ES')}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">Tokens estimados</p>
            <p className="font-mono text-xl font-medium text-[#1C1917] dark:text-[#ECE8DF] tabular-nums mt-0.5">
              ~{builtStats.totalTokens.toLocaleString('es-ES')}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">Media por bloque</p>
            <p className="font-mono text-xl font-medium text-[#8A5A2B] dark:text-[#E2B27A] tabular-nums mt-0.5">
              {builtStats.avgWords} pal.
            </p>
          </div>
        </div>

        {/* Strict Rights Gate Notice when texts are blocked */}
        {config.enforceVerifiedRights && exportGate.blockedSlugs.length > 0 && (
          <div className="p-3 rounded-md bg-white dark:bg-[#1A1D1A] border border-[#E2C9A6] dark:border-[#4A3B23] text-xs text-[#7A4B1E] dark:text-[#E2B27A] flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <p>
              <strong>Protección de derechos activa:</strong> {exportGate.blockedSlugs.length}{' '}
              obra(s) pendientes de revisión se exportarán únicamente como referencia bibliográfica
              sin redistribuir su texto. Verifica cada edición en la sección 2 o añade las obras de
              dominio público verificadas de la Ampliación T42.
            </p>
          </div>
        )}

        {/* Export Actions + SHA-256 Digest + Offline Bundle Importer */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#1C1917] dark:text-[#ECE8DF]">
              Exportar paquete portable o verificar paquete importado (sin conexión)
            </p>
            {currentContentSha256 && (
              <button
                type="button"
                onClick={() => void handleCopy('sha256', currentContentSha256)}
                className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#57534E] dark:text-[#A8A29E] hover:text-[#1C1917] dark:hover:text-[#ECE8DF] cursor-pointer"
                title={`SHA-256 canónico del contenido: ${currentContentSha256}`}
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#2F4A33] dark:text-[#91BC97]" aria-hidden="true" />
                <span>
                  SHA-256: {currentContentSha256.slice(0, 14)}…
                  {copiedKey === 'sha256' ? ' (copiado)' : ''}
                </span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={exportGate.exportableChunks.length === 0}
              onClick={() =>
                triggerFileDownload(
                  'alawise-openminds-fragments.jsonl',
                  buildRagJsonl(chunks, {
                    manifest,
                    sourceReviews,
                    enforceVerifiedRights: Boolean(config.enforceVerifiedRights),
                  }),
                  'application/x-ndjson;charset=utf-8'
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-medium bg-white dark:bg-[#222722] border border-[#D4CCB8] dark:border-[#343A34] text-[#1C1917] dark:text-[#ECE8DF] hover:bg-[#EAE4D8] dark:hover:bg-[#2B312B] disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>JSONL (Fragmentos para indexar)</span>
            </button>

            <button
              type="button"
              disabled={chunks.length === 0}
              onClick={() =>
                triggerFileDownload(
                  'alawise-openminds-knowledge.md',
                  buildRagKnowledgeMarkdown(systemPrompt, chunks, config, {
                    manifest,
                    sourceReviews,
                    enforceVerifiedRights: Boolean(config.enforceVerifiedRights),
                  }),
                  'text/markdown;charset=utf-8'
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-medium bg-white dark:bg-[#222722] border border-[#D4CCB8] dark:border-[#343A34] text-[#1C1917] dark:text-[#ECE8DF] hover:bg-[#EAE4D8] dark:hover:bg-[#2B312B] disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Markdown (Knowledge)</span>
            </button>

            <button
              type="button"
              onClick={() =>
                triggerFileDownload(
                  'Modelfile.openminds',
                  buildRagOllamaModelfile(systemPrompt, config),
                  'text/plain;charset=utf-8'
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-medium bg-white dark:bg-[#222722] border border-[#D4CCB8] dark:border-[#343A34] text-[#1C1917] dark:text-[#ECE8DF] hover:bg-[#EAE4D8] dark:hover:bg-[#2B312B] transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Ollama Modelfile (plantilla)</span>
            </button>

            <button
              type="button"
              disabled={chunks.length === 0}
              onClick={() =>
                triggerFileDownload(
                  `alawise-openminds-${activeT42Preset?.id ?? config.personaPreset}-bundle.json`,
                  bundlePreviewJson,
                  'application/json;charset=utf-8'
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-medium bg-white dark:bg-[#222722] border border-[#D4CCB8] dark:border-[#343A34] text-[#1C1917] dark:text-[#ECE8DF] hover:bg-[#EAE4D8] dark:hover:bg-[#2B312B] disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Paquete JSON + SHA-256</span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0] ?? null;
                void handleImportBundleFile(file);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-medium border border-[#2F4A33] dark:border-[#7CA982] text-[#2F4A33] dark:text-[#91BC97] hover:bg-[#2F4A33] hover:text-[#FAF8F4] dark:hover:bg-[#7CA982] dark:hover:text-[#111311] transition-colors cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Importar y verificar JSON</span>
            </button>
          </div>

          {importStatus && (
            <div
              role="status"
              className={`p-3 rounded-md border text-xs ${
                importStatus.isValid
                  ? 'bg-[#E6F0E8] dark:bg-[#19281C] border-[#B6D2BC] dark:border-[#2E4D34] text-[#1E3B23] dark:text-[#A5D4AE]'
                  : 'bg-[#FCEAEA] dark:bg-[#2D1818] border-[#E8B8B8] dark:border-[#5C2B2B] text-[#8B1E1E] dark:text-[#F5A3A3]'
              }`}
            >
              {importStatus.isValid && importStatus.bundle ? (
                <p>
                  <strong>Manifiesto SHA-256 verificado:</strong> paquete{' '}
                  <code className="font-mono">{importStatus.bundle.presetId}</code> restaurado en
                  local ({importStatus.bundle.chunks.length} fragmentos ·{' '}
                  <code className="font-mono">{importStatus.computedSha256?.slice(0, 14)}…</code>).
                </p>
              ) : (
                <p>
                  <strong>Verificación fallida:</strong> {importStatus.error}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Live Retrieval Simulator */}
        <div className="pt-4 border-t border-[#E5DFD3] dark:border-[#272B27] space-y-4">
          <div className="space-y-2">
            <label
              htmlFor="rag-test-query"
              className="block text-xs font-semibold text-[#1C1917] dark:text-[#ECE8DF]"
            >
              Probador de recuperación local (simulación léxica BM25 sobre fragmentos)
            </label>
            <p className="text-[11px] text-[#57534E] dark:text-[#A8A29E]">
              Una puntuación léxica orienta la búsqueda y no es prueba de verdad técnica. Los
              pasajes clásicos sirven como andamiaje, lenguaje y analogía.
            </p>
            <div className="relative">
              <Search
                className="w-4 h-4 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="rag-test-query"
                type="search"
                value={testQuery}
                onChange={(e) => setTestQuery(e.target.value)}
                placeholder="Escribe una pregunta sintética para ver qué pasajes recuperaría el RAG…"
                className="w-full pl-9 pr-3 py-2 text-sm rounded-md bg-white dark:bg-[#1E221E] border border-[#DDD6C8] dark:border-[#313631] text-[#1C1917] dark:text-[#ECE8DF] placeholder:text-[#78716C] focus:outline-none focus:border-[#2F4A33]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="text-[#78716C] dark:text-[#9CA39C]">
                {activeT42Preset ? `Consultas sintéticas (${activeT42Preset.shortName}):` : 'Ejemplos:'}
              </span>
              {activeSampleQueries.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setTestQuery(q)}
                  className="text-[#2F4A33] dark:text-[#91BC97] hover:underline cursor-pointer"
                >
                  «{q}»
                </button>
              ))}
            </div>
          </div>

          {chunks.length === 0 ? (
            <div className="p-6 rounded-md border border-[#E5DFD3] dark:border-[#272B27] bg-white dark:bg-[#141714] text-center text-sm text-[#57534E] dark:text-[#A8A29E]">
              Pulsa <strong>Construir índice RAG</strong> para trocear las obras seleccionadas y
              probar la recuperación aquí.
            </div>
          ) : retrievalHits.length === 0 ? (
            <div className="p-6 rounded-md border border-[#E5DFD3] dark:border-[#272B27] bg-white dark:bg-[#141714] text-center text-sm text-[#57534E] dark:text-[#A8A29E]">
              Sin fragmentos coincidentes para «{testQuery}». Prueba con otras palabras clave o
              añade más obras al corpus.
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-mono tabular-nums text-[#57534E] dark:text-[#A8A29E]">
                  Top {retrievalHits.length} pasajes recuperados de {chunks.length} fragmentos
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAssembledPrompt((v) => !v)}
                    className="text-xs font-medium text-[#2F4A33] dark:text-[#91BC97] hover:underline cursor-pointer"
                  >
                    {showAssembledPrompt
                      ? 'Ocultar prompt ensamblado'
                      : 'Ver prompt completo + contexto'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopy('assembled', assembledPrompt)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[#1C1917] text-[#FAF8F4] hover:bg-[#292524] dark:bg-[#ECE8DF] dark:text-[#111311] dark:hover:bg-white transition-colors cursor-pointer"
                  >
                    {copiedKey === 'assembled' ? (
                      <>
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Copiado</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Copiar Prompt + RAG</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {showAssembledPrompt && (
                <pre className="p-4 rounded-md bg-white dark:bg-[#111311] border border-[#D8D0C2] dark:border-[#2E342E] font-mono text-xs leading-relaxed text-[#292524] dark:text-[#DFDBD2] whitespace-pre-wrap max-h-72 overflow-y-auto">
                  {assembledPrompt}
                </pre>
              )}

              <ol
                data-testid="rag-retrieval-results"
                className="divide-y divide-[#EFEAE0] dark:divide-[#232723] rounded-md border border-[#E5DFD3] dark:border-[#272B27] bg-white dark:bg-[#141714]"
              >
                {retrievalHits.map((hit, idx) => (
                  <li key={hit.chunk.id} className="p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#1C1917] dark:text-[#ECE8DF]">
                        #{idx + 1} · {hit.chunk.title}{' '}
                        <span className="font-normal text-[#57534E] dark:text-[#A8A29E]">
                          — {hit.chunk.section}
                        </span>
                      </span>
                      <span className="font-mono tabular-nums text-[11px] text-[#2F4A33] dark:text-[#91BC97]">
                        relevancia {hit.score} · {hit.chunk.wordCount} pal. ·{' '}
                        {hit.matchedTerms.join(', ')}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#78716C] dark:text-[#9CA39C]">
                      <span>Autor: {hit.chunk.author}</span>
                      <span>Edición: {hit.chunk.edition}</span>
                      {hit.chunk.rightsStatus && (
                        <span>{RIGHTS_STATUS_LABELS[hit.chunk.rightsStatus]}</span>
                      )}
                      {hit.chunk.sourceUrl && (
                        <a
                          href={hit.chunk.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-0.5 text-[#2F4A33] dark:text-[#91BC97] hover:underline"
                        >
                          <span>Procedencia</span>
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      )}
                    </div>

                    <p className="font-serif text-sm text-[#44403C] dark:text-[#C7C3BA] leading-relaxed line-clamp-4 whitespace-pre-line">
                      {hit.chunk.text}
                    </p>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      </section>

      {['127.0.0.1', 'localhost', '[::1]'].includes(window.location.hostname) && (
        <LocalEditorialAssistantPanel config={config} onUpdateConfig={onUpdateConfig} />
      )}
    </div>
  );
}
