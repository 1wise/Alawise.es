import type { AlawiseRuleOptions, RagConfig, SavedBookEdit } from '../types/books';
import { DEFAULT_ALAWISE_RULES } from './alawiseEngine';
import { DEFAULT_RAG_CONFIG } from './ragEngine';

const EDITS_STORAGE_KEY = 'alawise_book_edits_v1';
const RULES_STORAGE_KEY = 'alawise_rule_options_v2';
const THEME_STORAGE_KEY = 'alawise_theme_v1';
const RAG_CONFIG_STORAGE_KEY = 'alawise_rag_config_v1';

export function loadSavedBookEdits(): Record<string, SavedBookEdit> {
  try {
    const raw = window.localStorage.getItem(EDITS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, SavedBookEdit>) : {};
  } catch {
    return {};
  }
}

export function persistBookEdit(edit: SavedBookEdit): Record<string, SavedBookEdit> {
  const all = loadSavedBookEdits();
  all[edit.slug] = edit;
  try {
    window.localStorage.setItem(EDITS_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // Ignore storage quota issues gracefully
  }
  return all;
}

export function deleteBookEdit(slug: string): Record<string, SavedBookEdit> {
  const all = loadSavedBookEdits();
  delete all[slug];
  try {
    window.localStorage.setItem(EDITS_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // Ignore storage errors
  }
  return all;
}

export function loadRuleOptions(): AlawiseRuleOptions {
  try {
    const raw = window.localStorage.getItem(RULES_STORAGE_KEY);
    if (!raw) return DEFAULT_ALAWISE_RULES;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_ALAWISE_RULES,
      ...parsed,
      customRules: Array.isArray(parsed?.customRules) ? parsed.customRules : [],
    };
  } catch {
    return DEFAULT_ALAWISE_RULES;
  }
}

export function saveRuleOptions(rules: AlawiseRuleOptions): void {
  try {
    window.localStorage.setItem(RULES_STORAGE_KEY, JSON.stringify(rules));
  } catch {
    // Ignore storage errors
  }
}

export function loadRagConfig(): RagConfig {
  try {
    const raw = window.localStorage.getItem(RAG_CONFIG_STORAGE_KEY);
    if (!raw) return DEFAULT_RAG_CONFIG;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_RAG_CONFIG,
      ...parsed,
      selectedSlugs: Array.isArray(parsed?.selectedSlugs)
        ? parsed.selectedSlugs
        : DEFAULT_RAG_CONFIG.selectedSlugs,
    };
  } catch {
    return DEFAULT_RAG_CONFIG;
  }
}

export function saveRagConfig(config: RagConfig): void {
  try {
    window.localStorage.setItem(RAG_CONFIG_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage errors
  }
}

export function loadInitialTheme(): 'light' | 'dark' {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'light';
}

export function saveTheme(theme: 'light' | 'dark'): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage errors
  }
}
