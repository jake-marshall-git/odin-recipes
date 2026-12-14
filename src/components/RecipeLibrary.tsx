import { ExternalLink, RefreshCw, Search, Plus } from 'lucide-react';
import type { Recipe } from '../types';
import { GITHUB_REPO_SLUG, GITHUB_REPO_URL } from '../data/starterRecipes';
import { RecipeCover } from './RecipeCover';

interface RecipeLibraryProps {
  recipes: Recipe[];
  searchQuery: string;
  onSearchChange: (value: string) => void;
  selectedCategory: string;
  onSelectCategory: (category: string) => void;
  categories: string[];
  onOpenRecipe: (recipeId: string) => void;
  onOpenImport: () => void;
  onSyncGitHub: () => void;
  syncingGitHub: boolean;
  syncMessage: string | null;
}

export function RecipeLibrary({
  recipes,
  searchQuery,
  onSearchChange,
  selectedCategory,
  onSelectCategory,
  categories,
  onOpenRecipe,
  onOpenImport,
  onSyncGitHub,
  syncingGitHub,
  syncMessage,
}: RecipeLibraryProps) {
  return (
    <div className="space-y-8">
      <section className="border-b border-zinc-200 pb-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-medium tracking-wide text-zinc-500">
              <span>Source repository: </span>
              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-amber-800 underline decoration-amber-800/40 underline-offset-2 hover:text-amber-900"
              >
                {GITHUB_REPO_SLUG}
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
              <span aria-hidden="true"> · </span>
              <span className="tabular-nums">{recipes.length} recipes</span>
            </p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-zinc-900 sm:text-4xl">
              Saved &amp; GitHub Recipes
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onSyncGitHub}
              disabled={syncingGitHub}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`h-4 w-4 ${syncingGitHub ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{syncingGitHub ? 'Syncing...' : 'Sync GitHub Repo'}</span>
            </button>
          </div>
        </div>

        {syncMessage && (
          <p className="mt-3 text-sm text-zinc-600" role="status">
            {syncMessage}
          </p>
        )}
      </section>

      <section aria-label="Filter recipes" className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-sm">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search recipes or ingredients..."
              aria-label="Search recipes or ingredients"
              className="min-h-[44px] w-full rounded-lg border border-zinc-200 bg-white py-2 pl-10 pr-4 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-amber-800 focus:outline-none focus:ring-2 focus:ring-amber-800/15"
            />
          </div>

          <div
            className="flex flex-wrap items-center gap-1 rounded-lg bg-zinc-100 p-1"
            role="tablist"
            aria-label="Recipe categories"
          >
            {categories.map((category) => {
              const active = selectedCategory === category;
              return (
                <button
                  key={category}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onSelectCategory(category)}
                  className={`min-h-[40px] rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-zinc-900 shadow-sm'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  {category}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {recipes.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center">
          <h2 className="text-xl font-semibold text-zinc-900">No matching recipes</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-zinc-600">
            Try clearing your search filter, or find and import a new recipe from the web.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            {searchQuery || selectedCategory !== 'All' ? (
              <button
                type="button"
                onClick={() => {
                  onSearchChange('');
                  onSelectCategory('All');
                }}
                className="min-h-[44px] rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-50"
              >
                Reset Filters
              </button>
            ) : null}
            <button
              type="button"
              onClick={onOpenImport}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-amber-800 px-4 py-2 text-sm font-medium text-white hover:bg-amber-900"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Find or Upload Recipe</span>
            </button>
          </div>
        </div>
      ) : (
        <section
          aria-label="Recipe collection"
          className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3"
        >
          {recipes.map((recipe) => {
            const metaParts = [
              recipe.category,
              recipe.cookTime && recipe.cookTime !== '0 mins' ? recipe.cookTime : recipe.prepTime,
              recipe.sourceType === 'github' ? 'GitHub Repo' : recipe.sourceName || 'Imported',
            ].filter(Boolean);

            return (
              <button
                key={recipe.id}
                type="button"
                onClick={() => onOpenRecipe(recipe.id)}
                className="group flex flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white text-left transition-colors hover:border-zinc-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-800"
              >
                <RecipeCover
                  title={recipe.title}
                  category={recipe.category}
                  imageUrl={recipe.imageUrl}
                />

                <div className="flex flex-1 flex-col justify-between p-5">
                  <div>
                    <p className="text-xs font-medium text-zinc-500">
                      {metaParts.join(' · ')}
                    </p>
                    <h2 className="mt-1.5 text-xl font-semibold leading-snug text-zinc-900 group-hover:text-amber-800">
                      {recipe.title}
                    </h2>
                    <p className="mt-2 text-sm leading-relaxed text-zinc-600 line-clamp-2">
                      {recipe.description}
                    </p>
                  </div>

                  <p className="mt-4 border-t border-zinc-100 pt-3 text-xs font-medium text-zinc-500 tabular-nums">
                    {recipe.ingredients.length} ingredients · {recipe.steps.length} steps
                  </p>
                </div>
              </button>
            );
          })}
        </section>
      )}
    </div>
  );
}
