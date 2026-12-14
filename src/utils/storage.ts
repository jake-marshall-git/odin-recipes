import type { Recipe } from '../types';

const CUSTOM_RECIPES_KEY = 'jakes_recipes_saved_v1';

export function isSafeHttpUrl(raw?: string): boolean {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function loadSavedRecipes(): Recipe[] {
  try {
    const raw = window.localStorage.getItem(CUSTOM_RECIPES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is Recipe =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.title === 'string' &&
        Array.isArray(item.ingredients) &&
        Array.isArray(item.steps),
    );
  } catch {
    return [];
  }
}

export function persistSavedRecipes(recipes: Recipe[]): void {
  try {
    window.localStorage.setItem(CUSTOM_RECIPES_KEY, JSON.stringify(recipes));
  } catch {
    // Ignore storage quota errors cleanly
  }
}
