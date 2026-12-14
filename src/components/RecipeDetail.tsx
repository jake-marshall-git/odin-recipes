import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Check,
  ExternalLink,
  ImagePlus,
  Loader2,
  Pencil,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { Recipe } from '../types';
import { isSafeHttpUrl } from '../utils/storage';
import { RecipeCover } from './RecipeCover';

interface RecipeDetailProps {
  recipe: Recipe;
  allRecipes: Recipe[];
  onBack: () => void;
  onSelectRecipe: (recipeId: string) => void;
  onUpdateRecipe?: (updated: Recipe) => void;
  onDeleteRecipe?: (recipeId: string) => void;
}

const CATEGORIES = ['Mains', 'Rubs & Sauces', 'Sides', 'Breakfast', 'Appetizers', 'Desserts', 'Other'];

export function RecipeDetail({
  recipe,
  allRecipes,
  onBack,
  onSelectRecipe,
  onUpdateRecipe,
  onDeleteRecipe,
}: RecipeDetailProps) {
  const [checkedIngredients, setCheckedIngredients] = useState<Record<number, boolean>>({});
  const [checkedSteps, setCheckedSteps] = useState<Record<number, boolean>>({});
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(recipe.title);
  const [editCategory, setEditCategory] = useState(recipe.category);
  const [editPrepTime, setEditPrepTime] = useState(recipe.prepTime);
  const [editCookTime, setEditCookTime] = useState(recipe.cookTime);
  const [editServings, setEditServings] = useState(recipe.servings);
  const [editImageUrl, setEditImageUrl] = useState(recipe.imageUrl ?? '');
  const [editDescription, setEditDescription] = useState(recipe.description);
  const [editIngredientsText, setEditIngredientsText] = useState(recipe.ingredients.join('\n'));
  const [editStepsText, setEditStepsText] = useState(recipe.steps.join('\n'));
  const [fetchingPhoto, setFetchingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  useEffect(() => {
    setEditing(false);
    setConfirmDelete(false);
    setPhotoError(null);
    setEditTitle(recipe.title);
    setEditCategory(recipe.category);
    setEditPrepTime(recipe.prepTime);
    setEditCookTime(recipe.cookTime);
    setEditServings(recipe.servings);
    setEditImageUrl(recipe.imageUrl ?? '');
    setEditDescription(recipe.description);
    setEditIngredientsText(recipe.ingredients.join('\n'));
    setEditStepsText(recipe.steps.join('\n'));
  }, [recipe]);

  const toggleIngredient = (idx: number) => {
    setCheckedIngredients((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const toggleStep = (idx: number) => {
    setCheckedSteps((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const hasAnyChecks =
    Object.values(checkedIngredients).some(Boolean) || Object.values(checkedSteps).some(Boolean);

  const resetChecks = () => {
    setCheckedIngredients({});
    setCheckedSteps({});
  };

  const relatedRecipes = (recipe.relatedIds ?? [])
    .map((id) => allRecipes.find((r) => r.id === id))
    .filter((r): r is Recipe => Boolean(r));

  const metaParts = [
    recipe.category,
    recipe.prepTime ? `Prep ${recipe.prepTime}` : '',
    recipe.cookTime ? `Cook ${recipe.cookTime}` : '',
    recipe.servings ? recipe.servings : '',
  ].filter(Boolean);

  const safeSourceUrl = isSafeHttpUrl(recipe.sourceUrl) ? recipe.sourceUrl : undefined;
  const canEdit = recipe.sourceType !== 'github' && Boolean(onUpdateRecipe);

  const handlePullPhotoFromSource = async (applyImmediately: boolean) => {
    if (!safeSourceUrl) return;
    setPhotoError(null);
    setFetchingPhoto(true);
    try {
      const res = await fetch('/api/recipes/extract-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: safeSourceUrl }),
      });
      const data = await res.json();
      if (!res.ok || !data.imageUrl) {
        throw new Error(data.error || 'Could not find a photo on that recipe page.');
      }
      setEditImageUrl(data.imageUrl);
      if (applyImmediately && onUpdateRecipe) {
        onUpdateRecipe({ ...recipe, imageUrl: data.imageUrl });
      }
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Failed to pull photo from source.');
    } finally {
      setFetchingPhoto(false);
    }
  };

  const handleSaveEdits = (e: FormEvent) => {
    e.preventDefault();
    if (!onUpdateRecipe) return;
    const cleanIngredients = editIngredientsText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    const cleanSteps = editStepsText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    if (!editTitle.trim() || cleanIngredients.length === 0 || cleanSteps.length === 0) {
      setPhotoError('Title, at least one ingredient, and at least one step are required.');
      return;
    }

    onUpdateRecipe({
      ...recipe,
      title: editTitle.trim(),
      category: editCategory || 'Other',
      prepTime: editPrepTime.trim(),
      cookTime: editCookTime.trim(),
      servings: editServings.trim(),
      imageUrl: isSafeHttpUrl(editImageUrl.trim()) ? editImageUrl.trim() : undefined,
      description: editDescription.trim() || `${editTitle.trim()} recipe.`,
      ingredients: cleanIngredients,
      steps: cleanSteps,
    });
    setEditing(false);
    setPhotoError(null);
  };

  return (
    <article className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 pb-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-800 transition-colors hover:bg-zinc-100 whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>All Recipes</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {!editing && hasAnyChecks && (
            <button
              type="button"
              onClick={resetChecks}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Reset Checks</span>
            </button>
          )}

          {!editing && canEdit && !recipe.imageUrl && safeSourceUrl && (
            <button
              type="button"
              disabled={fetchingPhoto}
              onClick={() => void handlePullPhotoFromSource(true)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-sm font-medium text-amber-800 hover:border-amber-800/40 hover:bg-amber-50/40 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {fetchingPhoto ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <ImagePlus className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{fetchingPhoto ? 'Fetching Photo...' : 'Pull Photo'}</span>
            </button>
          )}

          {canEdit && !editing && (
            <button
              type="button"
              onClick={() => {
                setPhotoError(null);
                setEditing(true);
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100 whitespace-nowrap shrink-0"
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
              <span>Edit</span>
            </button>
          )}

          {recipe.sourceType !== 'github' && onDeleteRecipe && !editing && (
            <>
              {confirmDelete ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onDeleteRecipe(recipe.id)}
                    className="min-h-[44px] rounded-lg bg-red-700 px-3.5 py-2 text-sm font-medium text-white hover:bg-red-800 whitespace-nowrap shrink-0"
                  >
                    Confirm Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="min-h-[44px] rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100 whitespace-nowrap shrink-0"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-sm font-medium text-zinc-700 hover:border-red-200 hover:text-red-700 whitespace-nowrap shrink-0"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  <span>Delete</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {photoError && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {photoError}
        </div>
      )}

      {editing ? (
        <form
          onSubmit={handleSaveEdits}
          className="space-y-6 rounded-2xl border border-zinc-200 bg-white p-5 sm:p-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 pb-4">
            <h1 className="text-2xl font-bold text-zinc-900">Edit Recipe</h1>
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                setPhotoError(null);
              }}
              className="min-h-[44px] rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="overflow-hidden rounded-xl border border-zinc-200 sm:col-span-2 sm:max-w-sm">
              <RecipeCover
                title={editTitle || 'Recipe Photo'}
                category={editCategory || 'Recipe'}
                imageUrl={isSafeHttpUrl(editImageUrl.trim()) ? editImageUrl.trim() : undefined}
              />
            </div>

            <div className="space-y-2 sm:col-span-2">
              <label className="block space-y-1.5">
                <span className="text-sm font-medium text-zinc-800">Photo URL</span>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    inputMode="url"
                    value={editImageUrl}
                    onChange={(e) => setEditImageUrl(e.target.value)}
                    placeholder="https://..."
                    className="min-h-[44px] flex-1 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-amber-800 focus:outline-none focus:ring-2 focus:ring-amber-800/15"
                  />
                  {safeSourceUrl && (
                    <button
                      type="button"
                      disabled={fetchingPhoto}
                      onClick={() => void handlePullPhotoFromSource(false)}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-4 py-2 text-sm font-medium text-amber-800 hover:bg-zinc-100 disabled:opacity-60 whitespace-nowrap shrink-0"
                    >
                      {fetchingPhoto ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <ImagePlus className="h-4 w-4" aria-hidden="true" />
                      )}
                      <span>{fetchingPhoto ? 'Pulling...' : 'Pull from Source URL'}</span>
                    </button>
                  )}
                </div>
              </label>
            </div>

            <label className="block space-y-1.5 sm:col-span-2">
              <span className="text-sm font-medium text-zinc-800">Recipe Title</span>
              <input
                type="text"
                required
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="min-h-[44px] w-full rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-sm text-zinc-900 focus:border-amber-800 focus:outline-none focus:ring-2 focus:ring-amber-800/15"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-zinc-800">Category</span>
              <select
                value={editCategory}
                onChange={(e) => setEditCategory(e.target.value)}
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
                value={editServings}
                onChange={(e) => setEditServings(e.target.value)}
                className="min-h-[44px] w-full rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-sm text-zinc-900 focus:border-amber-800 focus:outline-none focus:ring-2 focus:ring-amber-800/15"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-zinc-800">Prep Time</span>
              <input
                type="text"
                value={editPrepTime}
                onChange={(e) => setEditPrepTime(e.target.value)}
                className="min-h-[44px] w-full rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-sm text-zinc-900 focus:border-amber-800 focus:outline-none focus:ring-2 focus:ring-amber-800/15"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-zinc-800">Cook Time</span>
              <input
                type="text"
                value={editCookTime}
                onChange={(e) => setEditCookTime(e.target.value)}
                className="min-h-[44px] w-full rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-sm text-zinc-900 focus:border-amber-800 focus:outline-none focus:ring-2 focus:ring-amber-800/15"
              />
            </label>

            <label className="block space-y-1.5 sm:col-span-2">
              <span className="text-sm font-medium text-zinc-800">Description</span>
              <textarea
                rows={3}
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                className="w-full rounded-lg border border-zinc-200 bg-white p-3.5 text-sm leading-relaxed text-zinc-900 focus:border-amber-800 focus:outline-none focus:ring-2 focus:ring-amber-800/15"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-zinc-800">Ingredients (one per line)</span>
              <textarea
                rows={8}
                required
                value={editIngredientsText}
                onChange={(e) => setEditIngredientsText(e.target.value)}
                className="w-full rounded-lg border border-zinc-200 bg-white p-3.5 text-sm leading-relaxed text-zinc-900 focus:border-amber-800 focus:outline-none focus:ring-2 focus:ring-amber-800/15"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-zinc-800">Steps (one per line)</span>
              <textarea
                rows={8}
                required
                value={editStepsText}
                onChange={(e) => setEditStepsText(e.target.value)}
                className="w-full rounded-lg border border-zinc-200 bg-white p-3.5 text-sm leading-relaxed text-zinc-900 focus:border-amber-800 focus:outline-none focus:ring-2 focus:ring-amber-800/15"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-zinc-100 pt-4">
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                setPhotoError(null);
              }}
              className="min-h-[44px] rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-amber-800 px-5 py-2 text-sm font-semibold text-white hover:bg-amber-900"
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              <span>Save Changes</span>
            </button>
          </div>
        </form>
      ) : (
        <>
          <section className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
            <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white lg:col-span-5">
              <RecipeCover
                title={recipe.title}
                category={recipe.category}
                imageUrl={recipe.imageUrl}
                aspectClass="aspect-[4/3]"
              />
            </div>

            <div className="space-y-4 lg:col-span-7">
              <div className="space-y-2">
                <p className="text-xs font-medium text-zinc-500">
                  {metaParts.join(' · ')}
                  {safeSourceUrl ? (
                    <>
                      <span aria-hidden="true"> · </span>
                      <a
                        href={safeSourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-amber-800 underline decoration-amber-800/40 underline-offset-2 hover:text-amber-900"
                      >
                        {recipe.sourceName || 'Original Source'}
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    </>
                  ) : null}
                </p>
                <h1 className="text-3xl font-bold tracking-tight text-zinc-900 sm:text-4xl">
                  {recipe.title}
                </h1>
              </div>

              <div className="max-w-prose space-y-4 text-base leading-relaxed text-zinc-700">
                {recipe.description
                  .split(/\n\n+/)
                  .filter(Boolean)
                  .map((paragraph, idx) => (
                    <p key={idx}>{paragraph}</p>
                  ))}
              </div>

              {relatedRecipes.length > 0 && (
                <div className="border-t border-zinc-200 pt-4">
                  <p className="text-xs font-medium text-zinc-500">Related recipes</p>
                  <div className="mt-2 flex flex-wrap gap-3">
                    {relatedRecipes.map((rel) => (
                      <button
                        key={rel.id}
                        type="button"
                        onClick={() => onSelectRecipe(rel.id)}
                        className="min-h-[44px] rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-amber-800 hover:border-amber-800/40 hover:bg-amber-50/40"
                      >
                        {rel.title}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>

          <section className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
            <div className="rounded-2xl border border-zinc-200 bg-white p-5 sm:p-6 lg:col-span-5">
              <div className="flex items-baseline justify-between border-b border-zinc-100 pb-3">
                <h2 className="text-xl font-semibold text-zinc-900">Ingredients</h2>
                <span className="text-xs font-medium text-zinc-500 tabular-nums">
                  {recipe.ingredients.length} items
                </span>
              </div>

              <ul className="mt-3 divide-y divide-zinc-100">
                {recipe.ingredients.map((item, idx) => {
                  const checked = Boolean(checkedIngredients[idx]);
                  return (
                    <li key={idx}>
                      <button
                        type="button"
                        onClick={() => toggleIngredient(idx)}
                        aria-pressed={checked}
                        className="flex min-h-[44px] w-full items-start gap-3 py-2.5 text-left text-sm leading-relaxed transition-colors hover:text-zinc-950"
                      >
                        <span
                          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                            checked
                              ? 'border-amber-800 bg-amber-800 text-white'
                              : 'border-zinc-300 bg-white text-transparent'
                          }`}
                          aria-hidden="true"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </span>
                        <span className={checked ? 'text-zinc-400 line-through' : 'text-zinc-800'}>
                          {item}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="rounded-2xl border border-zinc-200 bg-white p-5 sm:p-6 lg:col-span-7">
              <div className="flex items-baseline justify-between border-b border-zinc-100 pb-3">
                <h2 className="text-xl font-semibold text-zinc-900">Steps</h2>
                <span className="text-xs font-medium text-zinc-500 tabular-nums">
                  {recipe.steps.length} steps
                </span>
              </div>

              <ol className="mt-4 space-y-3">
                {recipe.steps.map((step, idx) => {
                  const checked = Boolean(checkedSteps[idx]);
                  return (
                    <li key={idx}>
                      <button
                        type="button"
                        onClick={() => toggleStep(idx)}
                        aria-pressed={checked}
                        className={`flex min-h-[44px] w-full items-start gap-3.5 rounded-xl border p-3.5 text-left transition-colors ${
                          checked
                            ? 'border-zinc-100 bg-zinc-50 text-zinc-400'
                            : 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-300'
                        }`}
                      >
                        <span
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-semibold tabular-nums ${
                            checked
                              ? 'bg-zinc-200 text-zinc-500'
                              : 'bg-amber-800 text-white'
                          }`}
                        >
                          {checked ? <Check className="h-4 w-4" aria-hidden="true" /> : idx + 1}
                        </span>
                        <span className={`text-sm leading-relaxed sm:text-base ${checked ? 'line-through' : ''}`}>
                          {step}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>
          </section>
        </>
      )}
    </article>
  );
}
