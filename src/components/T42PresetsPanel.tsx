import { ClassicBadge } from './ClassicBadge';
import { useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  ExternalLink,
  PlusCircle,
  ShieldAlert,
  ShieldCheck,
  Undo2,
} from 'lucide-react';
import { LANGUAGE_LABELS } from '../data/catalog';
import {
  T42_FORMATIVE_PRESETS,
  T42_LIBRARY_EXPANSION,
  T42_RUNTIME_ROLE_POLICY,
} from '../data/t42Catalog';
import type {
  BookManifestItem,
  RagConfig,
  SourceEditionReview,
  T42FormativePreset,
  T42PresetId,
} from '../types/books';
import {
  getEffectiveSourceReview,
  isSourceRedistributable,
  RIGHTS_STATUS_LABELS,
} from '../utils/ragEngine';

interface T42PresetsPanelProps {
  manifest: BookManifestItem[];
  config: RagConfig;
  sourceReviews: Record<string, SourceEditionReview>;
  canRevertCustom: boolean;
  onSelectT42Preset: (preset: T42FormativePreset) => void;
  onClearT42Preset: () => void;
  onRevertCustomConfig: () => void;
  onAddExpansionSlugs: (slugs: string[]) => void;
  onToggleSourceVerified: (book: BookManifestItem) => void;
  onOpenBook?: (slug: string) => void;
}

const DISCIPLINE_BADGE_LABELS: Record<T42PresetId | 'transversal', string> = {
  data: 'Datos',
  systems: 'Sistemas',
  monitor: 'Monitorización',
  penetration: 'Análisis de riesgos',
  transversal: 'Eje transversal',
};

export function T42PresetsPanel({
  manifest,
  config,
  sourceReviews,
  canRevertCustom,
  onSelectT42Preset,
  onClearT42Preset,
  onRevertCustomConfig,
  onAddExpansionSlugs,
  onToggleSourceVerified,
  onOpenBook,
}: T42PresetsPanelProps) {
  const [showExpansionTable, setShowExpansionTable] = useState(false);
  const [showRolePolicy, setShowRolePolicy] = useState(false);

  const activePreset = T42_FORMATIVE_PRESETS.find((p) => p.id === config.activeT42PresetId);
  const manifestBySlug = new Map(manifest.map((b) => [b.slug, b]));

  return (
    <div
      data-testid="t42-presets-family"
      className="p-4 sm:p-5 rounded-lg bg-white dark:bg-[#141714] border border-[#DDD6C8] dark:border-[#2C322C] space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Compass className="w-4 h-4 text-[#2F4A33] dark:text-[#91BC97]" aria-hidden="true" />
            <h4 className="font-display text-base font-semibold text-[#1C1917] dark:text-[#ECE8DF]">
              T42 · Divulgación formativa
            </h4>
          </div>
          <p className="text-xs text-[#57534E] dark:text-[#A8A29E] max-w-2xl">
            Cuatro formaciones diferenciadas por discurso, objetivos, ejercicio ficticio y selección
            editorial. Seleccionar una formación es reversible y conserva intactos los presets
            clásicos de OpenMinds.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canRevertCustom && (
            <button
              type="button"
              onClick={onRevertCustomConfig}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border border-[#DDD6C8] dark:border-[#343A34] text-[#1C1917] dark:text-[#ECE8DF] hover:bg-[#F2EEE6] dark:hover:bg-[#1E221E] transition-colors cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Restaurar ajustes previos</span>
            </button>
          )}
          {activePreset && (
            <button
              type="button"
              onClick={onClearT42Preset}
              className="text-xs font-medium text-[#57534E] hover:text-[#1C1917] dark:text-[#A8A29E] dark:hover:text-[#ECE8DF] underline cursor-pointer"
            >
              Volver a OpenMinds Clásico
            </button>
          )}
        </div>
      </div>

      {/* 4 T42 Formative Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        {T42_FORMATIVE_PRESETS.map((preset) => {
          const isSelected = config.activeT42PresetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              data-testid={`t42-preset-${preset.id}`}
              aria-pressed={isSelected}
              onClick={() => onSelectT42Preset(preset)}
              className={`p-3.5 rounded-md border text-left transition-colors cursor-pointer flex flex-col justify-between gap-2 ${
                isSelected
                  ? 'bg-[#F5F1E9] dark:bg-[#1F261F] border-[#2F4A33] dark:border-[#7CA982]'
                  : 'bg-[#FAF8F4]/70 dark:bg-[#191D19] border-[#E5DFD3] dark:border-[#2B302B] hover:border-[#C9BEA8] dark:hover:border-[#3A423A]'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs font-semibold text-[#1C1917] dark:text-[#ECE8DF]">
                    {preset.shortName}
                  </span>
                  <span className="font-mono text-[10px] text-[#78716C] dark:text-[#9CA39C]">
                    {preset.id}
                  </span>
                </div>
                <span className="block text-[11px] font-medium text-[#2F4A33] dark:text-[#91BC97]">
                  {preset.voiceTitle}
                </span>
                <span className="block text-[11px] text-[#57534E] dark:text-[#A8A29E] leading-snug line-clamp-3">
                  {preset.learningObjectives[0]}
                </span>
              </div>
              <span className="text-[10px] font-mono text-[#78716C] dark:text-[#9CA39C]">
                {preset.ragConfig.selectedSlugs.length} iniciales · {preset.candidateSources.length}{' '}
                candidatas
              </span>
            </button>
          );
        })}
      </div>

      {/* Active T42 Pedagogical Detail Card — Clearly separating Voice/Discourse from Corpus/Sources */}
      {activePreset && (
        <div
          data-testid="t42-active-detail"
          className="p-4 rounded-md bg-[#FAF8F4] dark:bg-[#191D19] border border-[#E5DFD3] dark:border-[#2A302A] space-y-4"
        >
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Column A: Voz y discurso (System Prompt layer) */}
            <div className="space-y-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#2F4A33] dark:text-[#91BC97]">
                Capa 1 · Voz y discurso ({activePreset.label})
              </p>
              <p className="text-xs text-[#292524] dark:text-[#DFDBD2] leading-relaxed">
                {activePreset.discourse}
              </p>

              <div className="space-y-1">
                <p className="text-[11px] font-semibold text-[#1C1917] dark:text-[#ECE8DF]">
                  Objetivos de aprendizaje
                </p>
                <ul className="list-disc pl-4 space-y-0.5 text-xs text-[#44403C] dark:text-[#C7C3BA]">
                  {activePreset.learningObjectives.map((obj) => (
                    <li key={obj}>{obj}</li>
                  ))}
                </ul>
              </div>

              <div className="p-3 rounded bg-white dark:bg-[#131613] border border-[#E5DFD3] dark:border-[#272B27] space-y-1">
                <p className="text-[11px] font-semibold text-[#8A5A2B] dark:text-[#E2B27A]">
                  Ejercicio ficticio de contraste
                </p>
                <p className="text-xs text-[#44403C] dark:text-[#C7C3BA] leading-relaxed">
                  {activePreset.fictionalExercise}
                </p>
              </div>
            </div>

            {/* Column B: Fuentes candidatas y estado de derechos (Corpus layer) */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#8A5A2B] dark:text-[#E2B27A]">
                  Capa 2 · Fuentes candidatas y revisión de edición
                </p>
                <button
                  type="button"
                  onClick={() => onAddExpansionSlugs(activePreset.recommendedExpansionSlugs)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2F4A33] dark:text-[#91BC97] hover:underline cursor-pointer"
                >
                  <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    Añadir selección aprobada
                  </span>
                </button>
              </div>

              <div className="p-2.5 rounded border border-[#E5DFD3] dark:border-[#272B27] text-xs space-y-1">
                <strong>Obras de la formación (edición AlaWise, uso interno)</strong>
                <ul className="list-disc pl-4">
                  {activePreset.ragConfig.selectedSlugs.map(slug => {
                    const book = manifestBySlug.get(slug);
                    const motif = T42_LIBRARY_EXPANSION.find(e => e.slug === slug)?.pedagogicalMotif;
                    return <li key={slug}>{book?.title ?? slug}{motif && <span className="block text-[11px] opacity-80">{motif}</span>}</li>;
                  })}
                </ul>
                <p>La obra clásica está aprobada. La edición específica debe estar verificada antes de difundir sus textos.</p>
              </div>
              <ul className="divide-y divide-[#E5DFD3] dark:divide-[#272B27] rounded border border-[#E5DFD3] dark:border-[#272B27] bg-white dark:bg-[#131613]">
                {activePreset.candidateSources.map((src) => {
                  const book = manifestBySlug.get(src.slug);
                  if (!book) return null;
                  const review = getEffectiveSourceReview(book, sourceReviews);
                  const verified = isSourceRedistributable(review);

                  return (
                    <li key={src.slug} className="p-2.5 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-medium text-[#1C1917] dark:text-[#ECE8DF]">
                          {book.title}<br/><ClassicBadge slug={book.slug} />
                        </span>
                        <button
                          type="button"
                          onClick={() => onToggleSourceVerified(book)}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium shrink-0 cursor-pointer transition-colors ${
                            verified
                              ? 'bg-[#E6F0E8] text-[#1E3B23] dark:bg-[#1F3523] dark:text-[#91BC97]'
                              : 'bg-[#F5ECDF] text-[#7A4B1E] dark:bg-[#312618] dark:text-[#E2B27A]'
                          }`}
                          title="Alternar verificación editorial de derechos para exportación textual"
                        >
                          {verified ? (
                            <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                          ) : (
                            <ShieldAlert className="w-3 h-3" aria-hidden="true" />
                          )}
                          <span>{verified ? 'Edición verificada' : 'Permisos de exportación'}</span>
                        </button>
                      </div>
                      <p className="text-[11px] text-[#57534E] dark:text-[#A8A29E] leading-snug">
                        {src.pedagogicalUse}
                      </p>
                    </li>
                  );
                })}
              </ul>

              <p className="text-[11px] text-[#57534E] dark:text-[#A8A29E] leading-snug">
                La literatura es andamiaje y analogía, nunca evidencia de un hecho técnico.
                Presupuesto recomendado capa literaria Puck:{' '}
                <strong className="font-mono text-[#1C1917] dark:text-[#ECE8DF]">
                  ≤ {activePreset.downstream.puckLiteraryMaxChars} car.
                </strong>
              </p>
            </div>
          </div>

          {/* Collapsible Role Policy */}
          <div className="pt-2 border-t border-[#E5DFD3] dark:border-[#272B27]">
            <button
              type="button"
              onClick={() => setShowRolePolicy((v) => !v)}
              aria-expanded={showRolePolicy}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#57534E] hover:text-[#1C1917] dark:text-[#A8A29E] dark:hover:text-[#ECE8DF] cursor-pointer"
            >
              {showRolePolicy ? (
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>Separación de roles T42 (Puck · Mariane · Miniyo.v2)</span>
            </button>
            {showRolePolicy && (
              <dl className="mt-2.5 grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
                <div className="p-2.5 rounded bg-white dark:bg-[#131613] border border-[#E5DFD3] dark:border-[#272B27]">
                  <dt className="font-semibold text-[#1C1917] dark:text-[#ECE8DF]">Puck</dt>
                  <dd className="text-[#57534E] dark:text-[#A8A29E] mt-0.5 leading-snug">
                    {T42_RUNTIME_ROLE_POLICY.puck}
                  </dd>
                </div>
                <div className="p-2.5 rounded bg-white dark:bg-[#131613] border border-[#E5DFD3] dark:border-[#272B27]">
                  <dt className="font-semibold text-[#1C1917] dark:text-[#ECE8DF]">Mariane</dt>
                  <dd className="text-[#57534E] dark:text-[#A8A29E] mt-0.5 leading-snug">
                    {T42_RUNTIME_ROLE_POLICY.mariane}
                  </dd>
                </div>
                <div className="p-2.5 rounded bg-white dark:bg-[#131613] border border-[#E5DFD3] dark:border-[#272B27]">
                  <dt className="font-semibold text-[#1C1917] dark:text-[#ECE8DF]">Miniyo.v2</dt>
                  <dd className="text-[#57534E] dark:text-[#A8A29E] mt-0.5 leading-snug">
                    {T42_RUNTIME_ROLE_POLICY.miniyo}
                  </dd>
                </div>
              </dl>
            )}
          </div>
        </div>
      )}

      {/* Expandable Library Expansion Catalog (Propuesta María y Ei) */}
      <div className="pt-2 border-t border-[#EFEAE0] dark:border-[#232723]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowExpansionTable((v) => !v)}
            aria-expanded={showExpansionTable}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2F4A33] dark:text-[#91BC97] hover:underline cursor-pointer"
          >
            {showExpansionTable ? (
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>
              Biblioteca de ampliación AlaWise × T42 (9 obras verificadas incorporadas · 4 referencias
              bibliográficas pendientes de cotejo)
            </span>
          </button>
        </div>

        {showExpansionTable && (
          <div className="mt-3 overflow-x-auto rounded-md border border-[#E5DFD3] dark:border-[#272B27]">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-[#FAF8F4] dark:bg-[#191D19] text-[#57534E] dark:text-[#A8A29E] border-b border-[#E5DFD3] dark:border-[#272B27]">
                <tr>
                  <th className="py-2 px-3 font-medium">Obra y edición</th>
                  <th className="py-2 px-3 font-medium">Disciplinas</th>
                  <th className="py-2 px-3 font-medium">Motivo formativo T42</th>
                  <th className="py-2 px-3 font-medium">Estado / Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFEAE0] dark:divide-[#232723]">
                {T42_LIBRARY_EXPANSION.map((entry) => {
                  const isInSelected = entry.slug ? config.selectedSlugs.includes(entry.slug) : false;
                  return (
                    <tr key={entry.id} className="align-top">
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-[#1C1917] dark:text-[#ECE8DF]">
                          {entry.title}
                        </div>
                        <div className="text-[11px] text-[#57534E] dark:text-[#A8A29E]">
                          {entry.author} · {LANGUAGE_LABELS[entry.language]}
                        </div>
                        <div className="text-[11px] text-[#78716C] dark:text-[#9CA39C] mt-0.5">
                          {entry.editionLabel}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="flex flex-wrap gap-1">
                          {entry.disciplines.map((d) => (
                            <span
                              key={d}
                              className="px-1.5 py-0.5 rounded bg-[#F5F1E9] dark:bg-[#222722] text-[10px] text-[#44403C] dark:text-[#C7C3BA]"
                            >
                              {DISCIPLINE_BADGE_LABELS[d]}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-[#44403C] dark:text-[#C7C3BA] leading-snug max-w-xs">
                        <p>{entry.pedagogicalMotif}</p>
                        <p className="text-[11px] text-[#78716C] dark:text-[#9CA39C] mt-0.5">
                          {entry.editorialNote}
                        </p>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="flex flex-col items-start gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                              entry.rightsStatus === 'verified_public_domain'
                                ? 'text-[#2F4A33] dark:text-[#91BC97]'
                                : 'text-[#8A5A2B] dark:text-[#E2B27A]'
                            }`}
                          >
                            {entry.rightsStatus === 'verified_public_domain' ? (
                              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : (
                              <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                            <span>{RIGHTS_STATUS_LABELS[entry.rightsStatus]}</span>
                          </span>

                          <div className="flex flex-wrap items-center gap-2">
                            {entry.slug && onOpenBook && (
                              <button
                                type="button"
                                onClick={() => onOpenBook(entry.slug!)}
                                className="inline-flex items-center gap-1 text-[11px] text-[#2F4A33] dark:text-[#91BC97] hover:underline cursor-pointer"
                              >
                                <BookOpen className="w-3 h-3" aria-hidden="true" />
                                <span>Leer</span>
                              </button>
                            )}
                            {entry.slug && !isInSelected && (
                              <button
                                type="button"
                                onClick={() => onAddExpansionSlugs([entry.slug!])}
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1C1917] dark:text-[#ECE8DF] hover:underline cursor-pointer"
                              >
                                <PlusCircle className="w-3 h-3" aria-hidden="true" />
                                <span>Añadir al RAG</span>
                              </button>
                            )}
                            {entry.slug && isInSelected && (
                              <span className="text-[11px] text-[#78716C] dark:text-[#9CA39C]">
                                En el corpus
                              </span>
                            )}
                            <a
                              href={entry.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] text-[#57534E] dark:text-[#A8A29E] hover:underline"
                            >
                              <span>Fuente</span>
                              <ExternalLink className="w-3 h-3" aria-hidden="true" />
                            </a>
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
