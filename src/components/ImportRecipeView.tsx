import { useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowLeft,
  Check,
  ExternalLink,
  FileUp,
  Globe,
  Link as LinkIcon,
  Loader2,
  Search,
} from 'lucide-react';
import type { ExtractedRecipeDraft, Recipe, SearchRecipeResult } from '../types';
import { isSafeHttpUrl } from '../utils/storage';
import { parseRecipeOffline } from '../utils/offlineRecipeParser';
import type { PushGitHubResult } from '../App';
import { RecipeCover } from './RecipeCover';

interface ImportRecipeViewProps {
  isOnline: boolean;
  onBack: () => void;
  onSaveRecipe: (recipe: Recipe) => void;
  onPushToGitHub?: (recipe: Recipe) => Promise<PushGitHubResult>;
}

type ImportMode = 'url' | 'upload' | 'search';

const CATEGORIES = ['Mains', 'Rubs & Sauces', 'Sides', 'Breakfast', 'Appetizers', 'Desserts', 'Other'];

export function ImportRecipeView({
  isOnline,
  onBack,
  onSaveRecipe,
  onPushToGitHub,
}: ImportRecipeViewProps) {
  const [mode, setMode] = useState<ImportMode>('url');

  // URL mode state
  const [recipeUrl, setRecipeUrl] = useState('');

  // Upload / paste mode state
  const [rawText, setRawText] = useState('');
  const [uploadedFilename, setUploadedFilename] = useState('');

  // Search online mode state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchSummary, setSearchSummary] = useState('');
  const [searchResults, setSearchResults] = useState<SearchRecipeResult[]>([]);
  const [searching, setSearching] = useState(false);

  // Extraction & preview draft state
  const [extracting, setExtracting] = useState(false);
  const [pushing, setPushing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<ExtractedRecipeDraft | null>(null);
  const [ingredientsText, setIngredientsText] = useState('');
  const [stepsText, setStepsText] = useState('');

  const populateDraft = (extracted: Omit<ExtractedRecipeDraft, 'sourceType'>, sourceType: 'url' | 'upload') => {
    setDraft({ ...extracted, sourceType });
    setIngredientsText(extracted.ingredients.join('\n'));
    setStepsText(extracted.steps.join('\n'));
    setError(null);
  };

  const handleExtractUrl = async (targetUrl: string) => {
    setError(null);
    setExtracting(true);
    try {
      const res = await fetch('/api/recipes/extract-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: targetUrl }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not extract recipe from that URL.');
      }
      populateDraft(data.recipe, 'url');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to extract recipe.');
    } finally {
      setExtracting(false);
    }
  };

  const handleUrlSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!recipeUrl.trim()) {
      setError('Please enter a recipe URL.');
      return;
    }
    void handleExtractUrl(recipeUrl.trim());
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    if (file.size > 200_000) {
      setError('File is too large (max 200 KB).');
      return;
    }
    try {
      const content = await file.text();
      setUploadedFilename(file.name);
      setRawText(content);
    } catch {
      setError('Could not read the selected file.');
    }
  };

  const handleTextSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (rawText.trim().length < 20) {
      setError('Please upload a recipe file or paste the recipe text.');
      return;
    }
    setError(null);
    if (!isOnline) {
      populateDraft(parseRecipeOffline(rawText, uploadedFilename), 'upload');
      return;
    }
    setExtracting(true);
    try {
      const res = await fetch('/api/recipes/extract-text', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: rawText, filename: uploadedFilename }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not extract recipe from that text.');
      }
      populateDraft(data.recipe, 'upload');
    } catch (err) {
      if (!navigator.onLine) {
        populateDraft(parseRecipeOffline(rawText, uploadedFilename), 'upload');
      } else {
        setError(err instanceof Error ? err.message : 'Failed to extract recipe.');
      }
    } finally {
      setExtracting(false);
    }
  };

  const handleSearchOnline = async (e: FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) {
      setError('Enter a dish or ingredient to search online.');
      return;
    }
    setError(null);
    setSearching(true);
    try {
      const res = await fetch('/api/recipes/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: searchQuery.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Online recipe search failed.');
      }
      setSearchSummary(data.summary || '');
      setSearchResults(Array.isArray(data.results) ? data.results : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to search recipes.');
    } finally {
      setSearching(false);
    }
  };

  const buildValidatedRecipe = (): Recipe | null => {
    if (!draft) return null;
    const cleanIngredients = ingredientsText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    const cleanSteps = stepsText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    if (!draft.title.trim() || cleanIngredients.length === 0 || cleanSteps.length === 0) {
      setError('A recipe needs a title, at least one ingredient, and at least one step.');
      return null;
    }

    return {
      id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: draft.title.trim(),
      category: draft.category || 'Other',
      description: draft.description.trim() || `${draft.title.trim()} imported recipe.`,
      prepTime: draft.prepTime.trim(),
      cookTime: draft.cookTime.trim(),
      servings: draft.servings.trim(),
      ingredients: cleanIngredients,
      steps: cleanSteps,
      imageUrl: isSafeHttpUrl(draft.imageUrl) ? draft.imageUrl?.trim() : undefined,
      sourceType: draft.sourceType,
      sourceUrl: isSafeHttpUrl(draft.sourceUrl) ? draft.sourceUrl : undefined,
      sourceName: draft.sourceName,
      createdAt: new Date().toISOString(),
    };
  };

  const handleSaveDraft = async (e: FormEvent) => {
    e.preventDefault();
    const newRecipe = buildValidatedRecipe();
    if (!newRecipe) return;

    if (!isOnline || !onPushToGitHub) {
      onSaveRecipe(newRecipe);
      return;
    }

    setError(null);
    setPushing(true);
    try {
      const pushed = await onPushToGitHub(newRecipe);
      onSaveRecipe({ ...newRecipe, githubUrl: pushed.fileUrl });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import and push recipe.');
    } finally {
      setPushing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 pb-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-100 whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Recipes</span>
        </button>
      </div>

      <div>
        <h1 className="text-3xl font-bold tracking-tight text-zinc-900">
          Find &amp; Import a Recipe
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-zinc-600">
          Find a recipe online, paste its URL, or upload a saved page. Only the essential title,
          description, ingredients, and cooking steps are extracted and saved to your collection.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {error}
        </div>
      )}

      {draft ? (
        <form
          onSubmit={handleSaveDraft}
          className="space-y-6 rounded-2xl border border-zinc-200 bg-white p-5 sm:p-7"
        >
          <div className="flex flex-col gap-2 border-b border-zinc-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-medium text-amber-800">Extracted recipe preview</p>
              <h2 className="text-xl font-semibold text-zinc-900">Review &amp; Save</h2>
            </div>
            <button
              type="button"
              onClick={() => setDraft(null)}
              className="min-h-[44px] self-start rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
            >
              Extract Another
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="overflow-hidden rounded-xl border border-zinc-200 sm:col-span-2 sm:max-w-sm">
              <RecipeCover
                title={draft.title || 'Recipe Photo'}
                category={draft.category || 'Recipe'}
                imageUrl={isSafeHttpUrl(draft.imageUrl) ? draft.imageUrl : undefined}
              />
            </div>

            <label className="block space-y-1.5 sm:col-span-2">
              <span className="text-sm font-medium text-zinc-800">Photo URL (optional)</span>
              <input
                type="text"
                inputMode="url"
                value={draft.imageUrl ?? ''}
                onChange={(e) => setDraft({ ...draft, imageUrl: e.target.value })}
                placeholder="https://..."
                className="min-h-[44px] w-full rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-amber-800 focus:outline-none focus:ring-2 focus:ring-amber-800/15"
              />
            </label>

            <label className="block space-y-1.5 sm:col-span-2">
              <span className="text-sm font-medium text-zinc-800">Recipe Title</span>
              <input
                type="text"
                required
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                className="min-h-[44px] w-full rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-sm text-zinc-900 focus:border-amber-800 focus:outline-none focus:ring-2 focus:ring-amber-800/15"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-zinc-800">Category</span>
              <select
                value={draft.category}
                onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                className="min-h-[44px] w-full rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-sm text-zinc-900 focus:border-amber-800 focus:outline-none focus:ring-2 focus:ring-amber-800/15"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-zinc-800">Servings</span>
              <input
                type="text"
                value={draft.servings}
                onChange={(e) => setDraft({ ...draft, servings: e.target.value })}
                placeholder="e.g. 4 servings"
                className="min-h-[44px] w-full rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-sm text-zinc-900 focus:border-amber-800 focus:outline-none focus:ring-2 focus:ring-amber-800/15"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-zinc-800">Prep Time</span>
              <input
                type="text"
                value={draft.prepTime}
                onChange={(e) => setDraft({ ...draft, prepTime: e.target.value })}
                placeholder="e.g. 15 mins"
                className="min-h-[44px] w-full rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-sm text-zinc-900 focus:border-amber-800 focus:outline-none focus:ring-2 focus:ring-amber-800/15"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-zinc-800">Cook Time</span>
              <input
                type="text"
                value={draft.cookTime}
                onChange={(e) => setDraft({ ...draft, cookTime: e.target.value })}
                placeholder="e.g. 45 mins"
                className="min-h-[44px] w-full rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-sm text-zinc-900 focus:border-amber-800 focus:outline-none focus:ring-2 focus:ring-amber-800/15"
              />
            </label>

            <label className="block space-y-1.5 sm:col-span-2">
              <span className="text-sm font-medium text-zinc-800">Description</span>
              <textarea
                rows={3}
                value={draft.description}
                onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                className="w-full rounded-lg border border-zinc-200 bg-white p-3.5 text-sm leading-relaxed text-zinc-900 focus:border-amber-800 focus:outline-none focus:ring-2 focus:ring-amber-800/15"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-zinc-800">Ingredients (one per line)</span>
              <textarea
                rows={8}
                required
                value={ingredientsText}
                onChange={(e) => setIngredientsText(e.target.value)}
                className="w-full rounded-lg border border-zinc-200 bg-white p-3.5 text-sm leading-relaxed text-zinc-900 focus:border-amber-800 focus:outline-none focus:ring-2 focus:ring-amber-800/15"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-zinc-800">Steps (one per line)</span>
              <textarea
                rows={8}
                required
                value={stepsText}
                onChange={(e) => setStepsText(e.target.value)}
                className="w-full rounded-lg border border-zinc-200 bg-white p-3.5 text-sm leading-relaxed text-zinc-900 focus:border-amber-800 focus:outline-none focus:ring-2 focus:ring-amber-800/15"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-zinc-100 pt-4">
            <button
              type="button"
              onClick={() => setDraft(null)}
              disabled={pushing}
              className="min-h-[44px] rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={pushing}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-amber-800 px-5 py-2 text-sm font-semibold text-white hover:bg-amber-900 disabled:opacity-60"
            >
              {pushing ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Check className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{pushing ? 'Importing...' : 'Import Recipe'}</span>
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-6 rounded-2xl border border-zinc-200 bg-white p-5 sm:p-7">
          <div
            className="grid grid-cols-3 gap-1 rounded-lg bg-zinc-100 p-1"
            role="tablist"
            aria-label="Import method"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'url'}
              onClick={() => {
                setMode('url');
                setError(null);
              }}
              className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md px-3 py-2 text-xs font-medium transition-colors sm:text-sm ${
                mode === 'url'
                  ? 'bg-white text-zinc-900 shadow-sm'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              <LinkIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">Paste URL</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={mode === 'upload'}
              onClick={() => {
                setMode('upload');
                setError(null);
              }}
              className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md px-3 py-2 text-xs font-medium transition-colors sm:text-sm ${
                mode === 'upload'
                  ? 'bg-white text-zinc-900 shadow-sm'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              <FileUp className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">Upload / Text</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={mode === 'search'}
              onClick={() => {
                setMode('search');
                setError(null);
              }}
              className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md px-3 py-2 text-xs font-medium transition-colors sm:text-sm ${
                mode === 'search'
                  ? 'bg-white text-zinc-900 shadow-sm'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              <Globe className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">Find Online</span>
            </button>
          </div>

          {mode === 'url' && (
            <form onSubmit={handleUrlSubmit} className="space-y-4">
              {!isOnline && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                  You are offline. Fetching a webpage requires an internet connection, or switch to Upload / Text to add a recipe offline.
                </p>
              )}
              <label className="block space-y-2">
                <span className="text-sm font-medium text-zinc-800">Recipe Webpage URL</span>
                <input
                  type="text"
                  inputMode="url"
                  required
                  value={recipeUrl}
                  onChange={(e) => setRecipeUrl(e.target.value)}
                  placeholder="https://www.loveandlemons.com/guacamole-recipe/"
                  className="min-h-[44px] w-full rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-amber-800 focus:outline-none focus:ring-2 focus:ring-amber-800/15"
                />
              </label>

              <button
                type="submit"
                disabled={extracting || !isOnline}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-amber-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-amber-900 disabled:opacity-60 sm:w-auto"
              >
                {extracting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Extracting recipe...</span>
                  </>
                ) : (
                  <span>Extract Recipe</span>
                )}
              </button>
            </form>
          )}

          {mode === 'upload' && (
            <form onSubmit={handleTextSubmit} className="space-y-4">
              <div className="space-y-2">
                <label className="block text-sm font-medium text-zinc-800" htmlFor="recipe-file-input">
                  Upload HTML, Text, or Markdown File
                </label>
                <input
                  id="recipe-file-input"
                  type="file"
                  accept=".html,.htm,.txt,.md,text/html,text/plain"
                  onChange={handleFileChange}
                  className="block w-full text-sm text-zinc-600 file:mr-4 file:min-h-[44px] file:rounded-lg file:border file:border-zinc-200 file:bg-zinc-50 file:px-4 file:py-2 file:text-sm file:font-medium file:text-zinc-800 hover:file:bg-zinc-100"
                />
                {uploadedFilename && (
                  <p className="text-xs text-zinc-500">Loaded file: {uploadedFilename}</p>
                )}
              </div>

              <label className="block space-y-2">
                <span className="text-sm font-medium text-zinc-800">Or Paste Recipe Text / HTML</span>
                <textarea
                  rows={7}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  placeholder="Paste the copied recipe page or notes here..."
                  className="w-full rounded-lg border border-zinc-200 bg-white p-3.5 text-sm leading-relaxed text-zinc-900 placeholder:text-zinc-400 focus:border-amber-800 focus:outline-none focus:ring-2 focus:ring-amber-800/15"
                />
              </label>

              <button
                type="submit"
                disabled={extracting}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-amber-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-amber-900 disabled:opacity-60 sm:w-auto"
              >
                {extracting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Extracting recipe...</span>
                  </>
                ) : (
                  <span>Extract Recipe Content</span>
                )}
              </button>
            </form>
          )}

          {mode === 'search' && (
            <div className="space-y-6">
              {!isOnline && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                  You are offline. Searching the web requires an internet connection.
                </p>
              )}
              <form onSubmit={handleSearchOnline} className="flex flex-col gap-3 sm:flex-row">
                <div className="relative flex-1">
                  <Search
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="e.g. smoked brisket, jalapeno cornbread, tangy coleslaw"
                    aria-label="Search online recipes"
                    className="min-h-[44px] w-full rounded-lg border border-zinc-200 bg-white py-2 pl-10 pr-4 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-amber-800 focus:outline-none focus:ring-2 focus:ring-amber-800/15"
                  />
                </div>
                <button
                  type="submit"
                  disabled={searching || extracting || !isOnline}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-amber-800 px-5 py-2 text-sm font-semibold text-white hover:bg-amber-900 disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  {searching ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Searching...</span>
                    </>
                  ) : (
                    <span>Search Web</span>
                  )}
                </button>
              </form>

              {extracting && (
                <div className="flex items-center gap-2 text-sm text-amber-800" role="status">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Extracting just the recipe content...</span>
                </div>
              )}

              {searchSummary && (
                <div className="rounded-xl bg-zinc-50 p-4 text-sm leading-relaxed text-zinc-700 whitespace-pre-line">
                  {searchSummary}
                </div>
              )}

              {searchResults.length > 0 && (
                <div className="space-y-3">
                  <h2 className="text-base font-semibold text-zinc-900">Found Recipe Pages</h2>
                  <ul className="divide-y divide-zinc-200 rounded-xl border border-zinc-200">
                    {searchResults.map((result) => (
                      <li
                        key={result.url}
                        className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-zinc-900">
                            {result.title}
                          </p>
                          <a
                            href={result.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-1 inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-amber-800"
                          >
                            <span>{result.domain}</span>
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        </div>

                        <button
                          type="button"
                          disabled={extracting}
                          onClick={() => void handleExtractUrl(result.url)}
                          className="min-h-[44px] shrink-0 rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-amber-800 hover:border-amber-800/40 hover:bg-amber-50/40 disabled:opacity-60 whitespace-nowrap"
                        >
                          Import Recipe
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
