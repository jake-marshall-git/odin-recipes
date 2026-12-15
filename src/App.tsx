import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, ExternalLink, LogOut, Plus, RefreshCw } from 'lucide-react';
import { GITHUB_REPO_SLUG, GITHUB_REPO_URL, STARTER_RECIPES } from './data/starterRecipes';
import type { Recipe } from './types';
import {
  loadCachedGitHubRecipes,
  loadSavedRecipes,
  persistCachedGitHubRecipes,
  persistSavedRecipes,
} from './utils/storage';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { useGitHubAuth } from './hooks/useGitHubAuth';
import { RecipeLibrary } from './components/RecipeLibrary';
import { RecipeDetail } from './components/RecipeDetail';
import { ImportRecipeView } from './components/ImportRecipeView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';

type ActiveView = 'library' | 'detail' | 'import';

export interface PushGitHubResult {
  filePath: string;
  fileUrl: string;
  commitUrl: string;
}

export function App() {
  const isOnline = useOnlineStatus();
  const [githubRecipes, setGithubRecipes] = useState<Recipe[]>(() => {
    const cached = loadCachedGitHubRecipes();
    return cached.length > 0 ? cached : STARTER_RECIPES;
  });
  const [customRecipes, setCustomRecipes] = useState<Recipe[]>(() => loadSavedRecipes());
  const [activeView, setActiveView] = useState<ActiveView>('library');
  const [selectedRecipeId, setSelectedRecipeId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [syncingGitHub, setSyncingGitHub] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const {
    auth: githubAuth,
    disconnecting: disconnectingGitHub,
    connectWithPopup,
    disconnect: disconnectGitHub,
    clearAuth: clearGitHubAuth,
  } = useGitHubAuth();

  useEffect(() => {
    let active = true;
    const endpoint = navigator.onLine
      ? '/api/github/recipes?sync=true'
      : '/api/github/recipes';
    fetch(endpoint, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data && Array.isArray(data.recipes) && data.recipes.length > 0) {
          setGithubRecipes(data.recipes);
          persistCachedGitHubRecipes(data.recipes);
        }
      })
      .catch(() => {
        // Cached or starter recipes remain available offline
      });

    return () => {
      active = false;
    };
  }, []);

  const allRecipes = useMemo(() => {
    const pushedUrls = new Set(
      customRecipes.map((r) => r.githubUrl).filter((u): u is string => Boolean(u)),
    );
    const dedupedGitHub = githubRecipes.filter(
      (r) => !r.sourceUrl || !pushedUrls.has(r.sourceUrl),
    );
    return [...customRecipes, ...dedupedGitHub];
  }, [customRecipes, githubRecipes]);

  const categories = useMemo(() => {
    const unique = new Set<string>(['All']);
    for (const r of allRecipes) {
      if (r.category) unique.add(r.category);
    }
    return Array.from(unique);
  }, [allRecipes]);

  const filteredRecipes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allRecipes.filter((recipe) => {
      if (selectedCategory !== 'All' && recipe.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        recipe.title.toLowerCase().includes(q) ||
        recipe.description.toLowerCase().includes(q) ||
        recipe.ingredients.some((ing) => ing.toLowerCase().includes(q))
      );
    });
  }, [allRecipes, searchQuery, selectedCategory]);

  const activeRecipe = useMemo(
    () => allRecipes.find((r) => r.id === selectedRecipeId) ?? null,
    [allRecipes, selectedRecipeId],
  );

  const handleSyncGitHub = async () => {
    if (!isOnline) {
      setSyncMessage(`Offline — showing locally cached recipes for ${GITHUB_REPO_SLUG}.`);
      return;
    }
    setSyncingGitHub(true);
    setSyncMessage(null);
    try {
      const res = await fetch('/api/github/recipes?sync=true', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && Array.isArray(data.recipes) && data.recipes.length > 0) {
        setGithubRecipes(data.recipes);
        persistCachedGitHubRecipes(data.recipes);
        setSyncMessage(
          data.syncedFromGitHub
            ? `Synced ${data.recipes.length} recipes live from ${GITHUB_REPO_SLUG}.`
            : `Loaded ${data.recipes.length} bundled recipes from ${GITHUB_REPO_SLUG}.`,
        );
      }
    } catch {
      setSyncMessage(`Using local copy of ${GITHUB_REPO_SLUG}.`);
    } finally {
      setSyncingGitHub(false);
    }
  };

  const handleOpenRecipe = (recipeId: string) => {
    setSelectedRecipeId(recipeId);
    setActiveView('detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveRecipe = (newRecipe: Recipe) => {
    const updated = [newRecipe, ...customRecipes];
    setCustomRecipes(updated);
    persistSavedRecipes(updated);
    setSelectedCategory('All');
    setSearchQuery('');
    setSelectedRecipeId(newRecipe.id);
    setActiveView('detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleUpdateRecipe = useCallback((updatedRecipe: Recipe) => {
    setCustomRecipes((prev) => {
      const next = prev.map((r) => (r.id === updatedRecipe.id ? updatedRecipe : r));
      persistSavedRecipes(next);
      return next;
    });
  }, []);

  const handleDeleteRecipe = (recipeId: string) => {
    const updated = customRecipes.filter((r) => r.id !== recipeId);
    setCustomRecipes(updated);
    persistSavedRecipes(updated);
    setSelectedRecipeId(null);
    setActiveView('library');
  };

  const handlePushRecipeToGitHub = useCallback(
    async (recipe: Recipe): Promise<PushGitHubResult> => {
      if (!isOnline) {
        throw new Error('You are offline. Connect to the internet to push recipes to GitHub.');
      }

      if (!githubAuth.connected) {
        await connectWithPopup();
      }

      const res = await fetch('/api/github/push-recipe', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recipe }),
      });
      const data = (await res.json().catch(() => ({}))) as Partial<PushGitHubResult> & {
        error?: string;
      };
      if (!res.ok || !data.fileUrl || !data.filePath || !data.commitUrl) {
        if (res.status === 401) {
          clearGitHubAuth();
        }
        throw new Error(data.error || 'Failed to push recipe to GitHub.');
      }

      if (recipe.sourceType !== 'github') {
        handleUpdateRecipe({ ...recipe, githubUrl: data.fileUrl });
      }

      return {
        filePath: data.filePath,
        fileUrl: data.fileUrl,
        commitUrl: data.commitUrl,
      };
    },
    [clearGitHubAuth, connectWithPopup, githubAuth.connected, handleUpdateRecipe, isOnline],
  );

  return (
    <div className="flex min-h-screen flex-col bg-zinc-50 text-zinc-900">
      <header className="sticky top-0 z-30 border-b border-zinc-200 bg-zinc-50/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:gap-8 sm:px-6">
          <button
            type="button"
            onClick={() => setActiveView('library')}
            className="font-serif text-lg font-bold tracking-tight text-zinc-900 whitespace-nowrap shrink-0 hover:text-amber-800"
          >
            Jake&apos;s Recipes
          </button>

          <nav className="hidden items-center gap-6 text-sm font-medium text-zinc-600 md:flex">
            <button
              type="button"
              onClick={() => setActiveView('library')}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-zinc-900 ${
                activeView === 'library' ? 'text-zinc-900 underline underline-offset-4' : ''
              }`}
            >
              Recipes
            </button>
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors hover:text-zinc-900"
            >
              <span>GitHub Repo</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <PWAInstallButton />
            <button
              type="button"
              onClick={() => setActiveView('import')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-amber-800 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-amber-900 whitespace-nowrap shrink-0 sm:px-4 sm:text-sm"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add Recipe</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        {activeView === 'import' && (
          <ImportRecipeView
            isOnline={isOnline}
            onBack={() => setActiveView('library')}
            onSaveRecipe={handleSaveRecipe}
            onPushToGitHub={handlePushRecipeToGitHub}
          />
        )}

        {activeView === 'detail' && activeRecipe && (
          <RecipeDetail
            recipe={activeRecipe}
            allRecipes={allRecipes}
            isOnline={isOnline}
            onBack={() => setActiveView('library')}
            onSelectRecipe={handleOpenRecipe}
            onUpdateRecipe={handleUpdateRecipe}
            onDeleteRecipe={handleDeleteRecipe}
            onPushToGitHub={handlePushRecipeToGitHub}
          />
        )}

        {(activeView === 'library' || (activeView === 'detail' && !activeRecipe)) && (
          <RecipeLibrary
            recipes={filteredRecipes}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            selectedCategory={selectedCategory}
            onSelectCategory={setSelectedCategory}
            categories={categories}
            onOpenRecipe={handleOpenRecipe}
            onOpenImport={() => setActiveView('import')}
          />
        )}
      </main>

      <footer className="border-t border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-5 text-xs text-zinc-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="space-y-1">
            <p>
              <span>Source repository: </span>
              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-amber-800 underline decoration-amber-800/40 underline-offset-2 hover:text-amber-900"
              >
                <span>{GITHUB_REPO_SLUG}</span>
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
              <span aria-hidden="true"> · </span>
              <span className="tabular-nums">{allRecipes.length} recipes</span>
              <span aria-hidden="true"> · </span>
              <span>Saved offline on this device</span>
            </p>
            {syncMessage && (
              <p className="text-zinc-600" role="status">
                {syncMessage}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {githubAuth.connected && (
              <>
                <span className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-900 whitespace-nowrap">
                  <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  <span>{githubAuth.username ? `GitHub: @${githubAuth.username}` : 'GitHub connected'}</span>
                </span>
                <button
                  type="button"
                  onClick={() => void disconnectGitHub()}
                  disabled={disconnectingGitHub || !isOnline}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Disconnect</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => void handleSyncGitHub()}
              disabled={syncingGitHub || !isOnline}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${syncingGitHub ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{syncingGitHub ? 'Syncing...' : 'Sync GitHub Repo'}</span>
            </button>
          </div>
        </div>
      </footer>

      <OfflineIndicator />
    </div>
  );
}
