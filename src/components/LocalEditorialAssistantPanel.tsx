import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Lock,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { RagConfig, T42PresetId } from '../types/books';

type LocalEditorialOperation = 'catalog' | 'contrast' | 'test_preset';
type LocalModelEngineKey = 'gemma' | 'deepseek' | 'gpt_oss';

interface EditorModelStatusItem {
  engine: LocalModelEngineKey;
  operation: LocalEditorialOperation;
  label: string;
  available: boolean;
  modelId: string | null;
  status: 'online' | 'offline' | 'unconfigured';
  latencyMs: number | null;
}

interface EditorVerifiedReference {
  chunkId: string;
  sourceId: string;
  title: string;
  locator: string;
  editionId: string;
  textSha256: string;
}

interface EditorAssistDraft {
  draftId: string;
  status: 'draft' | 'accepted' | 'rejected';
  operation: LocalEditorialOperation;
  engine: LocalModelEngineKey;
  modelId: string;
  profile: T42PresetId;
  corpusVersion: string;
  createdAt: string;
  latencyMs: number;
  isBibliographicValidation: false;
  verifiedReferences: EditorVerifiedReference[];
  result: Record<string, unknown>;
  warnings: string[];
  decisionBy?: string;
  decisionAt?: string;
  revisionId?: string;
}

interface EditorialRevisionRecord {
  revisionId: string;
  draftId: string;
  operation: LocalEditorialOperation;
  profile: T42PresetId;
  corpusVersion: string;
  modelId: string;
  decision: 'accepted' | 'rejected';
  decidedBy: string;
  decidedAt: string;
  note: string | null;
  appliedMetadataOrPreset: Record<string, unknown> | null;
  verifiedReferences: EditorVerifiedReference[];
}

interface LocalEditorialAssistantPanelProps {
  config: RagConfig;
  onUpdateConfig: (next: RagConfig) => void;
}

const PROFILE_OPTIONS: { id: T42PresetId; label: string }[] = [
  { id: 'data', label: 'Data · T42 Data' },
  { id: 'systems', label: 'Systems · T42 Systems' },
  { id: 'monitor', label: 'Monitor · T42 Monitor' },
  { id: 'penetration', label: 'Análisis de riesgos · T42 Penetration' },
];

const OPERATION_OPTIONS: {
  id: LocalEditorialOperation;
  engine: LocalModelEngineKey;
  title: string;
  modelLabel: string;
  summary: string;
  defaultQuery: string;
}[] = [
  {
    id: 'catalog',
    engine: 'gemma',
    title: 'Catalogar',
    modelLabel: 'Gemma 3 12B',
    summary:
      'Propone palabras clave multilingües, temas y relaciones entre obras con referencia a fragmentos reales.',
    defaultQuery:
      'Propón palabras clave multilingües, temas editoriales y relaciones entre los fragmentos seleccionados.',
  },
  {
    id: 'contrast',
    engine: 'deepseek',
    title: 'Contrastar',
    modelLabel: 'DeepSeek R1 Distill Qwen 7B',
    summary:
      'Contrasta la coherencia de una propuesta de metadatos o preset frente a los pasajes elegidos (sin mostrar razonamiento interno ni veredictos sobre personas).',
    defaultQuery:
      'Contrasta esta propuesta de metadatos/preset con los pasajes autorizados y señala límites u omisiones.',
  },
  {
    id: 'test_preset',
    engine: 'gpt_oss',
    title: 'Probar formación',
    modelLabel: 'GPT-OSS 20B',
    summary:
      'Ejecuta una prueba explícita del prompt editorial y sugiere mejoras del preset sin crear partidas ni alterar hechos canónicos.',
    defaultQuery:
      'Evalúa la respuesta editorial de prueba con el contexto seleccionado y sugiere mejoras concretas al preset.',
  },
];

const DRAFT_STATUS_LABELS: Record<EditorAssistDraft['status'], string> = {
  draft: 'Borrador',
  accepted: 'Aceptado',
  rejected: 'Rechazado',
};

function formatAcceptedSuggestionNote(draft: EditorAssistDraft): string {
  const res = draft.result;
  const parts: string[] = [
    `[Revisión editorial ${draft.revisionId ?? draft.draftId} · ${draft.operation} · ${draft.modelId}]`,
  ];

  if (draft.operation === 'catalog') {
    const keywords = Array.isArray(res.keywords) ? res.keywords.filter((k) => typeof k === 'string') : [];
    const themes = Array.isArray(res.themes) ? res.themes.filter((t) => typeof t === 'string') : [];
    if (keywords.length > 0) parts.push(`Palabras clave sugeridas: ${keywords.join(', ')}.`);
    if (themes.length > 0) parts.push(`Temas sugeridos: ${themes.join('; ')}.`);
  } else if (draft.operation === 'contrast') {
    const observations = Array.isArray(res.observations)
      ? res.observations.filter((o) => typeof o === 'string')
      : [];
    const limits = Array.isArray(res.limits) ? res.limits.filter((l) => typeof l === 'string') : [];
    if (observations.length > 0) parts.push(`Observaciones de contraste: ${observations.join(' | ')}`);
    if (limits.length > 0) parts.push(`Límites señalados: ${limits.join(' | ')}`);
  } else if (draft.operation === 'test_preset') {
    const suggestions = Array.isArray(res.presetSuggestions)
      ? res.presetSuggestions.filter((i) => typeof i === 'string')
      : [];
    if (suggestions.length > 0) parts.push(`Mejoras de preset: ${suggestions.join(' | ')}`);
  }

  return parts.join('\n');
}

export function LocalEditorialAssistantPanel({
  config,
  onUpdateConfig,
}: LocalEditorialAssistantPanelProps) {
  // Strictly in-memory admin session state — NEVER persisted to localStorage, sessionStorage, or cookies.
  const [editorToken, setEditorToken] = useState('');
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [activeCorpusVersion, setActiveCorpusVersion] = useState<string | null>(null);
  const [models, setModels] = useState<EditorModelStatusItem[]>([]);
  const [revisions, setRevisions] = useState<EditorialRevisionRecord[]>([]);

  // Editorial assistance form state
  const [profile, setProfile] = useState<T42PresetId>(config.activeT42PresetId ?? 'data');
  const [operation, setOperation] = useState<LocalEditorialOperation>('catalog');
  const [editorialQuery, setEditorialQuery] = useState(OPERATION_OPTIONS[0].defaultQuery);
  const [proposalToContrast, setProposalToContrast] = useState('');
  const [selectedChunkIds, setSelectedChunkIds] = useState<string[]>([]);
  const [authorizedChunks, setAuthorizedChunks] = useState<{id: string; title: string; section: string; contextOnly?: boolean}[]>([]);
  const [sources, setSources] = useState<{id: string; title: string; count: number; contextOnly?: boolean}[]>([]);
  const [sourceId, setSourceId] = useState('');
  const [offset, setOffset] = useState(0);
  const [total, setTotal] = useState(0);
  const [selectionLoading, setSelectionLoading] = useState(false);
  const [decisionNote, setDecisionNote] = useState('');
  const [isRunningAssist, setIsRunningAssist] = useState(false);
  const [isSubmittingDecision, setIsSubmittingDecision] = useState(false);
  const [assistError, setAssistError] = useState<string | null>(null);
  const [currentDraft, setCurrentDraft] = useState<EditorAssistDraft | null>(null);
  const [incorporateMessage, setIncorporateMessage] = useState<string | null>(null);

  // Selection comes only from the published, versioned backend index.
  useEffect(() => {
    setAuthorizedChunks([]);
    setSelectedChunkIds([]);
    setTotal(0);
    if (!isConnected || !activeCorpusVersion) return;
    const controller = new AbortController();
    setSelectionLoading(true);
    setAssistError(null);
    const params = new URLSearchParams({ profile, corpusVersion: activeCorpusVersion, offset: String(offset) });
    if (sourceId) params.set('sourceId', sourceId);
    void (async () => {
      try {
        const res = await fetch(`/editor/v1/chunks?${params}`, {
          headers: { Authorization: `Bearer ${editorToken.trim()}`, Accept: 'application/json' },
          cache: 'no-store', signal: controller.signal,
        });
        const data = await res.json();
        if (!res.ok || data.corpusVersion !== activeCorpusVersion || data.profile !== profile || !Array.isArray(data.chunks)) {
          throw new Error(data.error?.message ?? 'No se pudo leer el índice publicado.');
        }
        if (!controller.signal.aborted) {
          setAuthorizedChunks(data.chunks);
          setSources(data.sources ?? []);
          setTotal(data.total ?? 0);
        }
      } catch (err) {
        if (!controller.signal.aborted) setAssistError(err instanceof Error ? err.message : 'Error de índice.');
      } finally {
        if (!controller.signal.aborted) setSelectionLoading(false);
      }
    })();
    return () => controller.abort();
  }, [isConnected, activeCorpusVersion, profile, sourceId, offset, editorToken]);

  const effectiveSelectedChunkIds = useMemo(() => {
    const validSet = new Set(authorizedChunks.map(c => c.id));
    return selectedChunkIds.filter(id => validSet.has(id));
  }, [authorizedChunks, selectedChunkIds]);

  const activeOperationMeta = useMemo(
    () => OPERATION_OPTIONS.find((op) => op.id === operation) ?? OPERATION_OPTIONS[0],
    [operation]
  );

  const activeModelStatus = useMemo(
    () => models.find((m) => m.operation === operation) ?? null,
    [models, operation]
  );

  const handleToggleChunk = (chunkId: string) => {
    setSelectedChunkIds((prev) => {
      const base = prev;
      if (base.includes(chunkId)) {
        return base.filter((id) => id !== chunkId);
      }
      if (base.length >= 8) return base;
      return [...base, chunkId];
    });
  };

  const handleSelectOperation = (nextOp: LocalEditorialOperation) => {
    setOperation(nextOp);
    const meta = OPERATION_OPTIONS.find((item) => item.id === nextOp);
    if (meta && OPERATION_OPTIONS.some((item) => item.defaultQuery === editorialQuery)) {
      setEditorialQuery(meta.defaultQuery);
    }
    setAssistError(null);
  };

  const handleConnect = async () => {
    const token = editorToken.trim();
    if (!token) {
      setConnectionError(
        'Introduce un token editorial válido (solo se guarda en memoria de esta pestaña).'
      );
      return;
    }

    setIsConnecting(true);
    setConnectionError(null);
    try {
      const modelsRes = await fetch(`/editor/v1/models`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
        cache: 'no-store',
      });

      const modelsPayload = (await modelsRes.json().catch(() => null)) as
        | {
            activeCorpusVersion?: string | null;
            models?: EditorModelStatusItem[];
            error?: { code?: string; message?: string };
          }
        | null;

      if (!modelsRes.ok || !modelsPayload?.models) {
        throw new Error(
          modelsPayload?.error?.message ||
            `No se pudo autenticar en el taller privado (HTTP ${modelsRes.status}).`
        );
      }

      setModels(modelsPayload.models);
      setActiveCorpusVersion(modelsPayload.activeCorpusVersion ?? null);
      setSourceId(''); setOffset(0);
      setIsConnected(true);

      // Load existing editorial revisions audit trail
      const revRes = await fetch(`/editor/v1/revisions`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
        cache: 'no-store',
      });
      if (revRes.ok) {
        const revData = (await revRes.json().catch(() => null)) as {
          revisions?: EditorialRevisionRecord[];
        } | null;
        if (Array.isArray(revData?.revisions)) {
          setRevisions(revData.revisions);
        }
      }
    } catch (err) {
      setIsConnected(false);
      setModels([]);
      setConnectionError(
        err instanceof Error
          ? err.message
          : 'No se pudo conectar con el servicio privado de modelos locales.'
      );
    } finally {
      setIsConnecting(false);
    }
  };

  const handleDisconnect = () => {
    setEditorToken('');
    setSources([]); setSourceId(''); setOffset(0); setSelectionLoading(false);
    setIsConnected(false);
    setModels([]);
    setActiveCorpusVersion(null);
    setCurrentDraft(null);
    setRevisions([]);
    setConnectionError(null);
    setAssistError(null);
    setIncorporateMessage(null);
  };

  const handleRunAssist = async () => {
    if (!isConnected) return;
    if (effectiveSelectedChunkIds.length === 0) {
      setAssistError('Selecciona al menos un fragmento autorizado del índice.');
      return;
    }

    setIsRunningAssist(true);
    setAssistError(null);
    setIncorporateMessage(null);

    try {
      const payload: Record<string, unknown> = {
        operation,
        profile,
        chunkIds: effectiveSelectedChunkIds,
        editorialQuery: editorialQuery.trim(),
      };
      if (activeCorpusVersion) {
        payload.corpusVersion = activeCorpusVersion;
      }
      if (operation === 'contrast' && proposalToContrast.trim()) {
        payload.proposalToContrast = proposalToContrast.trim();
      }

      const res = await fetch(`/editor/v1/assist`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${editorToken.trim()}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        cache: 'no-store',
        body: JSON.stringify(payload),
      });

      const data = (await res.json().catch(() => null)) as
        | (EditorAssistDraft & { error?: { code?: string; message?: string } })
        | null;

      if (!res.ok || !data?.draftId) {
        throw new Error(
          data?.error?.message ||
            `El modelo local rechazó o no pudo completar la solicitud (HTTP ${res.status}).`
        );
      }

      setCurrentDraft(data);
    } catch (err) {
      setAssistError(
        err instanceof Error ? err.message : 'No se pudo ejecutar la asistencia editorial local.'
      );
    } finally {
      setIsRunningAssist(false);
    }
  };

  const handleDecision = async (decision: 'accepted' | 'rejected') => {
    if (!currentDraft || !isConnected) return;
    setIsSubmittingDecision(true);
    setAssistError(null);
    setIncorporateMessage(null);

    try {
      const res = await fetch(`/editor/v1/drafts/${encodeURIComponent(currentDraft.draftId)}/decision`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${editorToken.trim()}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        cache: 'no-store',
        body: JSON.stringify({
          decision,
          note: decisionNote.trim() || undefined,
        }),
      });

      const data = (await res.json().catch(() => null)) as
        | {
            draft?: EditorAssistDraft;
            revision?: EditorialRevisionRecord;
            error?: { code?: string; message?: string };
          }
        | null;

      if (!res.ok || !data?.draft || !data?.revision) {
        throw new Error(
          data?.error?.message || `No se pudo registrar la decisión editorial (HTTP ${res.status}).`
        );
      }

      setCurrentDraft(data.draft);
      setRevisions((prev) => [data.revision!, ...prev]);
      setDecisionNote('');
    } catch (err) {
      setAssistError(
        err instanceof Error ? err.message : 'Error al registrar la revisión editorial.'
      );
    } finally {
      setIsSubmittingDecision(false);
    }
  };

  const handleIncorporateIntoPreset = () => {
    if (!currentDraft || currentDraft.status !== 'accepted') return;
    const noteBlock = formatAcceptedSuggestionNote(currentDraft);
    const nextExtra = config.extraInstructions.trim()
      ? `${config.extraInstructions.trim()}\n\n${noteBlock}`
      : noteBlock;
    onUpdateConfig({
      ...config,
      extraInstructions: nextExtra,
    });
    setIncorporateMessage(
      'Sugerencias incorporadas únicamente como instrucciones editoriales del preset; las citas y textos originales permanecen intactos.'
    );
  };

  return (
    <section
      aria-labelledby="rag-local-assistant-heading"
      data-testid="local-editorial-assistant-section"
      className="pt-8 border-t border-[#E5DFD3] dark:border-[#272B27] space-y-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1 max-w-3xl">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-[0.14em] text-[#2F4A33] dark:text-[#91BC97]">
            <Cpu className="w-3.5 h-3.5" aria-hidden="true" />
            <span>4 · Asistencia editorial local</span>
          </div>
          <h2
            id="rag-local-assistant-heading"
            className="font-serif text-xl font-bold text-[#1C1917] dark:text-[#ECE8DF]"
          >
            Asistencia editorial local (Excalibur · solo titular)
          </h2>
          <p className="text-sm text-[#57534E] dark:text-[#A8A29E] leading-relaxed">
            Herramienta manual para <strong>generar mejores contextos, etiquetas y presets formativos</strong>{' '}
            mediante modelos locales privados. No reescribe ni genera libros, no modifica citas ni
            hechos canónicos, y nunca se invoca desde la recuperación léxica pública.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs font-mono">
          {isConnected ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-[#2F4A33]/30 bg-[#EEF3EE] dark:bg-[#19241B] text-[#2F4A33] dark:text-[#91BC97]">
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Taller privado conectado</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-[#D8D0C2] dark:border-[#2E342E] bg-[#F5F1E8] dark:bg-[#191C19] text-[#57534E] dark:text-[#A8A29E]">
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sin conexión a modelos locales</span>
            </span>
          )}
        </div>
      </div>

      {/* Private session connector (strictly in-memory; never writes tokens to localStorage) */}
      <div className="p-4 rounded-md border border-[#E5DFD3] dark:border-[#272B27] bg-[#F7F4ED] dark:bg-[#171A17] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-medium text-[#1C1917] dark:text-[#ECE8DF]">
            Sesión administrativa privada (<code>/editor/v1</code>)
          </div>
          <span className="text-[11px] font-mono text-[#78716C] dark:text-[#9CA39C]">
            Token solo en memoria de sesión · nunca en localStorage ni código público
          </span>
        </div>

        {!isConnected ? (
          <div className="space-y-3">
            <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">
              En el sitio estático público los modelos locales no están expuestos. La biblioteca y la
              recuperación léxica funcionan con total normalidad sin modelos. Para usar la asistencia
              local desde el taller privado (túnel SSH, misma página), introduce tu
              token con ámbito <code>editor:assist</code> / <code>editor:write</code>.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="block text-[11px] font-medium text-[#57534E] dark:text-[#A8A29E]">
                  Token de sesión editorial (Bearer)
                </span>
                <input
                  type="password"
                  value={editorToken}
                  onChange={(e) => setEditorToken(e.target.value)}
                  placeholder="Solo en memoria (no se guarda)"
                  autoComplete="off"
                  className="w-full px-3 py-2 text-xs font-mono rounded-md border border-[#D8D0C2] dark:border-[#2E342E] bg-white dark:bg-[#111311] text-[#1C1917] dark:text-[#ECE8DF]"
                />
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void handleConnect()}
                disabled={isConnecting}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-medium bg-[#2F4A33] text-[#FAF8F4] hover:bg-[#243B28] disabled:opacity-60 transition-colors cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isConnecting ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{isConnecting ? 'Comprobando modelos…' : 'Conectar y comprobar modelos'}</span>
              </button>
              {connectionError && (
                <span className="text-xs text-[#9A3412] dark:text-[#FDBA74]">{connectionError}</span>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-[#57534E] dark:text-[#A8A29E] space-x-3">
              <span>
                Versión activa del índice:{' '}
                <strong className="font-mono text-[#1C1917] dark:text-[#ECE8DF]">
                  {activeCorpusVersion ?? 'sin versión'}
                </strong>
              </span>
              <span>
                Motores online:{' '}
                <strong className="font-mono text-[#2F4A33] dark:text-[#91BC97]">
                  {models.filter((m) => m.available).length}/{models.length}
                </strong>
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleConnect()}
                disabled={isConnecting}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs border border-[#D8D0C2] dark:border-[#2E342E] bg-white dark:bg-[#141714] text-[#1C1917] dark:text-[#ECE8DF] hover:bg-[#EFEAE0] dark:hover:bg-[#1F241F] cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${isConnecting ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span>Revalidar estado</span>
              </button>
              <button
                type="button"
                onClick={handleDisconnect}
                className="px-2.5 py-1.5 rounded-md text-xs border border-[#9A3412]/30 text-[#9A3412] dark:text-[#FDBA74] hover:bg-[#9A3412]/10 cursor-pointer"
              >
                Desconectar y borrar token
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Three fixed operation / model cards (always visible so the workflow & mapping are transparent) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {OPERATION_OPTIONS.map((op) => {
          const modelInfo = models.find((m) => m.operation === op.id);
          const selected = operation === op.id;
          return (
            <button
              key={op.id}
              type="button"
              onClick={() => handleSelectOperation(op.id)}
              className={`text-left p-4 rounded-md border transition-colors cursor-pointer space-y-2 ${
                selected
                  ? 'border-[#2F4A33] dark:border-[#91BC97] bg-[#EEF3EE]/70 dark:bg-[#19241B]'
                  : 'border-[#E5DFD3] dark:border-[#272B27] bg-white dark:bg-[#141714] hover:border-[#C9BEA9] dark:hover:border-[#394139]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-mono font-semibold text-[#2F4A33] dark:text-[#91BC97]">
                  {op.title}
                </span>
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                    modelInfo?.status === 'online'
                      ? 'bg-[#2F4A33]/15 text-[#2F4A33] dark:text-[#91BC97]'
                      : 'bg-[#EFEAE0] dark:bg-[#222622] text-[#78716C] dark:text-[#9CA39C]'
                  }`}
                >
                  {modelInfo
                    ? modelInfo.status === 'online'
                      ? 'online'
                      : modelInfo.status === 'offline'
                        ? 'caído'
                        : 'no configurado'
                    : 'desconectado'}
                </span>
              </div>
              <div className="font-serif text-sm font-bold text-[#1C1917] dark:text-[#ECE8DF]">
                {op.modelLabel}
              </div>
              {modelInfo?.modelId && (
                <div className="text-[11px] font-mono text-[#57534E] dark:text-[#A8A29E] truncate">
                  ID real: {modelInfo.modelId}
                </div>
              )}
              <p className="text-xs text-[#57534E] dark:text-[#A8A29E] leading-relaxed">
                {op.summary}
              </p>
            </button>
          );
        })}
      </div>

      {/* Editorial Controls: Profile, Query, Authorized Chunks */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="block text-xs font-medium text-[#1C1917] dark:text-[#ECE8DF]">
                Perfil formativo
              </span>
              <select
                value={profile}
                onChange={(e) => { setProfile(e.target.value as T42PresetId); setSourceId(''); setOffset(0); setSources([]); setAuthorizedChunks([]); setSelectedChunkIds([]); }}
                className="w-full px-3 py-2 text-xs rounded-md border border-[#D8D0C2] dark:border-[#2E342E] bg-white dark:bg-[#141714] text-[#1C1917] dark:text-[#ECE8DF]"
              >
                {PROFILE_OPTIONS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="space-y-1">
              <span className="block text-xs font-medium text-[#1C1917] dark:text-[#ECE8DF]">
                Operación y motor asignado
              </span>
              <div className="px-3 py-2 text-xs font-mono rounded-md border border-[#E5DFD3] dark:border-[#272B27] bg-[#F7F4ED] dark:bg-[#171A17] text-[#1C1917] dark:text-[#ECE8DF]">
                {activeOperationMeta.title} → {activeModelStatus?.modelId ?? activeOperationMeta.modelLabel}
              </div>
            </div>
          </div>

          <label className="block space-y-1">
            <span className="block text-xs font-medium text-[#1C1917] dark:text-[#ECE8DF]">
              Consulta editorial breve (máx. 512 caracteres)
            </span>
            <textarea
              rows={3}
              maxLength={512}
              value={editorialQuery}
              onChange={(e) => setEditorialQuery(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-md border border-[#D8D0C2] dark:border-[#2E342E] bg-white dark:bg-[#141714] text-[#1C1917] dark:text-[#ECE8DF]"
            />
          </label>

          {operation === 'contrast' && (
            <label className="block space-y-1">
              <span className="block text-xs font-medium text-[#1C1917] dark:text-[#ECE8DF]">
                Propuesta de metadatos o preset a contrastar (opcional, máx. 2000 caracteres)
              </span>
              <textarea
                rows={3}
                maxLength={2000}
                value={proposalToContrast}
                onChange={(e) => setProposalToContrast(e.target.value)}
                placeholder="Pega aquí las etiquetas, resumen o ajuste de preset que deseas contrastar con los pasajes reales…"
                className="w-full px-3 py-2 text-xs rounded-md border border-[#D8D0C2] dark:border-[#2E342E] bg-white dark:bg-[#141714] text-[#1C1917] dark:text-[#ECE8DF]"
              />
            </label>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void handleRunAssist()}
              disabled={!isConnected || selectionLoading || isRunningAssist || effectiveSelectedChunkIds.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-medium bg-[#1C1917] text-[#FAF8F4] hover:bg-[#292524] dark:bg-[#ECE8DF] dark:text-[#111311] dark:hover:bg-white disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {isRunningAssist
                  ? 'Consultando modelo local…'
                  : `Ejecutar ${activeOperationMeta.title} (${effectiveSelectedChunkIds.length} frag.)`}
              </span>
            </button>
            {!isConnected && (
              <span className="text-xs text-[#78716C] dark:text-[#9CA39C]">
                Conecta tu sesión privada de <code>/editor/v1</code> para ejecutar inferencia local.
              </span>
            )}
          </div>

          {assistError && (
            <div className="p-3 rounded-md border border-[#9A3412]/30 bg-[#FEF2F2] dark:bg-[#2A1715] text-xs text-[#9A3412] dark:text-[#FCA5A5] flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{assistError}</span>
            </div>
          )}
        </div>

        {/* Authorized chunks selector */}
        <div className="lg:col-span-5 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[#1C1917] dark:text-[#ECE8DF]">
              Fragmentos autorizados ({effectiveSelectedChunkIds.length}/8 máx.)
            </span>
            <span className="text-[11px] font-mono text-[#78716C] dark:text-[#9CA39C]">
              Sin /1-s/ ni Destiny; pendientes solo contexto privado
            </span>
          </div>

          {isConnected && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select aria-label="Filtrar obra del índice" value={sourceId} onChange={e => { setSourceId(e.target.value); setOffset(0); setAuthorizedChunks([]); setSelectedChunkIds([]); }} className="max-w-full p-1 border rounded">
                <option value="">Todas las obras del perfil</option>
                {sources.map(s => <option key={s.id} value={s.id}>{s.title} ({s.count}){s.contextOnly ? ' · contexto privado' : ''}</option>)}
              </select>
              <button type="button" className="px-2 py-1 border rounded disabled:opacity-40" disabled={offset === 0 || selectionLoading} onClick={() => setOffset(n => Math.max(0, n - 40))}>Anterior</button>
              <button type="button" className="px-2 py-1 border rounded disabled:opacity-40" disabled={offset + 40 >= total || selectionLoading} onClick={() => setOffset(n => n + 40)}>Siguiente</button>
              <span>{selectionLoading ? 'Leyendo índice…' : `${total} fragmentos`}</span>
            </div>
          )}
          {authorizedChunks.length === 0 ? (
            <div className="p-4 rounded-md border border-[#E5DFD3] dark:border-[#272B27] bg-white dark:bg-[#141714] text-xs text-[#57534E] dark:text-[#A8A29E]">
              Conecta el taller privado y selecciona un perfil con fuentes publicadas. El selector utiliza exclusivamente las referencias del índice aprobado.
            </div>
          ) : (
            <div className="max-h-60 overflow-y-auto divide-y divide-[#EFEAE0] dark:divide-[#232723] rounded-md border border-[#E5DFD3] dark:border-[#272B27] bg-white dark:bg-[#141714]">
              {authorizedChunks.slice(0, 40).map((chunk) => {
                const checked = effectiveSelectedChunkIds.includes(chunk.id);
                return (
                  <label
                    key={chunk.id}
                    className="flex items-start gap-2.5 p-2.5 text-xs hover:bg-[#FAF8F4] dark:hover:bg-[#1A1E1A] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => handleToggleChunk(chunk.id)}
                      className="mt-0.5 accent-[#2F4A33]"
                    />
                    <span className="min-w-0 flex-1 space-y-0.5">
                      <span className="block font-mono text-[11px] text-[#2F4A33] dark:text-[#91BC97]">
                        {chunk.id} · {chunk.title}{chunk.contextOnly ? ' · contexto privado' : ''}
                      </span>
                      <span className="block text-[11px] text-[#57534E] dark:text-[#A8A29E] truncate">
                        {chunk.section}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Draft Result & Owner Decision */}
      {currentDraft && (
        <div
          data-testid="editorial-assist-draft"
          className="p-5 rounded-md border border-[#D8D0C2] dark:border-[#2E342E] bg-white dark:bg-[#141714] space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#EFEAE0] dark:border-[#232723]">
            <div className="space-y-0.5">
              <div className="text-xs font-mono text-[#2F4A33] dark:text-[#91BC97]">
                Modelo real: <strong>{currentDraft.modelId}</strong> · {currentDraft.latencyMs} ms ·
                versión {currentDraft.corpusVersion}
              </div>
              <div className="text-[11px] font-mono text-[#78716C] dark:text-[#9CA39C]">
                Borrador {currentDraft.draftId}
                {currentDraft.revisionId ? ` · Revisión ${currentDraft.revisionId}` : ''}
              </div>
            </div>
            <span
              className={`px-2.5 py-1 rounded text-xs font-mono font-semibold ${
                currentDraft.status === 'accepted'
                  ? 'bg-[#EEF3EE] text-[#2F4A33] dark:bg-[#19241B] dark:text-[#91BC97]'
                  : currentDraft.status === 'rejected'
                    ? 'bg-[#FEF2F2] text-[#9A3412] dark:bg-[#2A1715] dark:text-[#FCA5A5]'
                    : 'bg-[#FEF9C3] text-[#854D0E] dark:bg-[#2C2511] dark:text-[#FDE047]'
              }`}
            >
              Estado: {DRAFT_STATUS_LABELS[currentDraft.status]}
            </span>
          </div>

          <div className="p-3 rounded bg-[#FAF8F4] dark:bg-[#111311] border border-[#E5DFD3] dark:border-[#272B27] flex items-start gap-2 text-xs text-[#57534E] dark:text-[#A8A29E]">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#854D0E] dark:text-[#FDE047]" aria-hidden="true" />
            <span>
              Esta respuesta es un <strong>borrador asistido</strong>, no una validación bibliográfica
              ni una declaración de derechos. Las citas y textos originales permanecen intactos.
            </span>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#57534E] dark:text-[#A8A29E]">
              Resultado final validado (sin razonamiento interno)
            </h3>
            <pre className="p-3.5 rounded-md bg-[#F7F4ED] dark:bg-[#111311] border border-[#E5DFD3] dark:border-[#272B27] font-mono text-xs leading-relaxed text-[#1C1917] dark:text-[#ECE8DF] whitespace-pre-wrap overflow-x-auto">
              {JSON.stringify(currentDraft.result, null, 2)}
            </pre>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#57534E] dark:text-[#A8A29E]">
              Referencias verificadas en el índice ({currentDraft.verifiedReferences.length})
            </h3>
            <ul className="space-y-1.5 text-xs">
              {currentDraft.verifiedReferences.map((ref) => (
                <li
                  key={ref.chunkId}
                  className="p-2 rounded border border-[#EFEAE0] dark:border-[#232723] font-mono text-[11px] flex flex-wrap items-center justify-between gap-2"
                >
                  <span>
                    <strong>{ref.chunkId}</strong> · {ref.title} ({ref.locator})
                  </span>
                  <span className="text-[#78716C] dark:text-[#9CA39C]">
                    {ref.editionId} · sha256:{ref.textSha256.slice(0, 12)}…
                  </span>
                </li>
              ))}
            </ul>
          </div>

          {currentDraft.status === 'draft' && (
            <div className="pt-3 border-t border-[#EFEAE0] dark:border-[#232723] space-y-3">
              <input
                type="text"
                maxLength={500}
                value={decisionNote}
                onChange={(e) => setDecisionNote(e.target.value)}
                placeholder="Nota editorial opcional para la nueva revisión…"
                className="w-full px-3 py-2 text-xs rounded-md border border-[#D8D0C2] dark:border-[#2E342E] bg-white dark:bg-[#111311] text-[#1C1917] dark:text-[#ECE8DF]"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleDecision('accepted')}
                  disabled={isSubmittingDecision}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-medium bg-[#2F4A33] text-[#FAF8F4] hover:bg-[#243B28] disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Aceptar y crear revisión editorial</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDecision('rejected')}
                  disabled={isSubmittingDecision}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-medium border border-[#9A3412]/40 text-[#9A3412] dark:text-[#FCA5A5] hover:bg-[#9A3412]/10 disabled:opacity-50 cursor-pointer"
                >
                  <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Rechazar borrador</span>
                </button>
              </div>
            </div>
          )}

          {currentDraft.status === 'accepted' && (
            <div className="pt-3 border-t border-[#EFEAE0] dark:border-[#232723] flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleIncorporateIntoPreset}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-medium bg-[#1C1917] text-[#FAF8F4] hover:bg-[#292524] dark:bg-[#ECE8DF] dark:text-[#111311] cursor-pointer"
              >
                <span>Incorporar sugerencias a instrucciones del preset</span>
              </button>
              {incorporateMessage && (
                <span className="text-xs text-[#2F4A33] dark:text-[#91BC97]">
                  {incorporateMessage}
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Editorial revision audit trail */}
      {revisions.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#57534E] dark:text-[#A8A29E]">
            Historial de revisiones editoriales ({revisions.length})
          </h3>
          <ul className="divide-y divide-[#EFEAE0] dark:divide-[#232723] rounded-md border border-[#E5DFD3] dark:border-[#272B27] bg-white dark:bg-[#141714]">
            {revisions.slice(0, 10).map((rev) => (
              <li key={rev.revisionId} className="p-3 text-xs flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono">
                  <strong>{rev.revisionId}</strong> · {rev.operation} · {rev.profile} · {rev.modelId}
                </span>
                <span className="font-mono text-[11px] text-[#57534E] dark:text-[#A8A29E]">
                  {rev.decision === 'accepted' ? 'aceptado' : 'rechazado'} por {rev.decidedBy} ·{' '}
                  {rev.decidedAt.slice(0, 19).replace('T', ' ')}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
