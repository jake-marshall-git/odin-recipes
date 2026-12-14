import { useEffect, useMemo, useState } from 'react';
import { ExternalLink, Plus } from 'lucide-react';
import { GITHUB_REPO_SLUG, GITHUB_REPO_URL, STARTER_RECIPES } from './data/starterRecipes';
import type { Recipe } from './types';
import { loadSavedRecipes, persistSavedRecipes } from './utils/storage';
import { RecipeLibrary } from './components/RecipeLibrary';
import { RecipeDetail } from './components/RecipeDetail';
import { ImportRecipeView } from './components/ImportRecipeView';

type ActiveView = 'library' | 'detail' | 'import';

export function App() {
  const [githubRecipes, setGithubRecipes] = useState<Recipe[]>(STARTER_RECIPES);
  const [customRecipes, setCustomRecipes] = useState<Recipe[]>(() => loadSavedRecipes());
  const [activeView, setActiveView] = useState<ActiveView>('library');
  const [selectedRecipeId, setSelectedRecipeId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [syncingGitHub, setSyncingGitHub] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/github/recipes')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data && Array.isArray(data.recipes) && data.recipes.length > 0) {
          setGithubRecipes(data.recipes);
        }
      })
      .catch(() => {
        // Starter recipes remain available if offline
      });
    return () => {
      active = false;
    };
  }, []);

  const allRecipes = useMemo(
    () => [...customRecipes, ...githubRecipes],
    [customRecipes, githubRecipes],
  );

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
    setSyncingGitHub(true);
    setSyncMessage(null);
    try {
      const res = await fetch('/api/github/recipes?sync=true');
      const data = await res.json();
      if (res.ok && Array.isArray(data.recipes) && data.recipes.length > 0) {
        setGithubRecipes(data.recipes);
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

  const handleUpdateRecipe = (updatedRecipe: Recipe) => {
    setCustomRecipes((prev) => {
      const next = prev.map((r) => (r.id === updatedRecipe.id ? updatedRecipe : r));
      persistSavedRecipes(next);
      return next;
    });
  };

  const handleDeleteRecipe = (recipeId: string) => {
    const updated = customRecipes.filter((r) => r.id !== recipeId);
    setCustomRecipes(updated);
    persistSavedRecipes(updated);
    setSelectedRecipeId(null);
    setActiveView('library');
  };

  return (
    <div className="flex min-h-screen flex-col bg-zinc-50 text-zinc-900">
      <header className="sticky top-0 z-30 border-b border-zinc-200 bg-zinc-50/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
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
            <button
              type="button"
              onClick={() => setActiveView('import')}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-zinc-900 ${
                activeView === 'import' ? 'text-zinc-900 underline underline-offset-4' : ''
              }`}
            >
              Find Online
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

          <button
            type="button"
            onClick={() => setActiveView('import')}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-amber-800 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-amber-900 whitespace-nowrap shrink-0 sm:px-4 sm:text-sm"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add Recipe</span>
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        <div className="mb-6 grid grid-cols-2 gap-1 rounded-lg bg-zinc-100 p-1 md:hidden">
          <button
            type="button"
            onClick={() => setActiveView('library')}
            className={`min-h-[44px] rounded-md px-3 py-2 text-sm font-medium transition-colors ${
              activeView !== 'import'
                ? 'bg-white text-zinc-900 shadow-sm'
                : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            My Recipes
          </button>
          <button
            type="button"
            onClick={() => setActiveView('import')}
            className={`min-h-[44px] rounded-md px-3 py-2 text-sm font-medium transition-colors ${
              activeView === 'import'
                ? 'bg-white text-zinc-900 shadow-sm'
                : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            Find &amp; Import
          </button>
        </div>

        {activeView === 'import' && (
          <ImportRecipeView
            onBack={() => setActiveView('library')}
            onSaveRecipe={handleSaveRecipe}
          />
        )}

        {activeView === 'detail' && activeRecipe && (
          <RecipeDetail
            recipe={activeRecipe}
            allRecipes={allRecipes}
            onBack={() => setActiveView('library')}
            onSelectRecipe={handleOpenRecipe}
            onUpdateRecipe={handleUpdateRecipe}
            onDeleteRecipe={handleDeleteRecipe}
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
            onSyncGitHub={handleSyncGitHub}
            syncingGitHub={syncingGitHub}
            syncMessage={syncMessage}
          />
        )}
      </main>

      <footer className="border-t border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-5 text-xs text-zinc-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>Jake&apos;s Recipes · Saved locally in your browser</span>
          <a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-zinc-700 hover:text-amber-800"
          >
            <span>github.com/{GITHUB_REPO_SLUG}</span>
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        </div>
      </footer>
    </div>
  );
}
