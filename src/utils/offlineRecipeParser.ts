import type { ExtractedRecipeDraft } from '../types';

function stripHtmlTags(raw: string): string {
  return raw
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|li|h[1-6]|div|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\r\n/g, '\n');
}

export function parseRecipeOffline(rawContent: string, filename?: string): Omit<ExtractedRecipeDraft, 'sourceType'> {
  const text = /<[a-z][\s\S]*>/i.test(rawContent) ? stripHtmlTags(rawContent) : rawContent;
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  const fallbackTitle = filename
    ? filename.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim()
    : 'Custom Recipe';

  const title = lines[0] && lines[0].length <= 100 ? lines[0] : fallbackTitle || 'Custom Recipe';

  const ingredients: string[] = [];
  const steps: string[] = [];
  const descriptionLines: string[] = [];

  let section: 'desc' | 'ingredients' | 'steps' = 'desc';

  for (let i = lines[0] === title ? 1 : 0; i < lines.length; i++) {
    const line = lines[i];
    const lower = line.toLowerCase().replace(/[:#*\s]+$/g, '');

    if (/^(ingredients|what you need|for the)/.test(lower) && line.length < 40) {
      section = 'ingredients';
      continue;
    }
    if (/^(steps|instructions|directions|method|preparation)/.test(lower) && line.length < 40) {
      section = 'steps';
      continue;
    }

    const cleanedBullet = line.replace(/^[-*•\d.)]+\s+/, '').trim();
    if (!cleanedBullet) continue;

    if (section === 'ingredients') {
      ingredients.push(cleanedBullet);
    } else if (section === 'steps') {
      steps.push(cleanedBullet);
    } else if (/^[-*•]/.test(line)) {
      ingredients.push(cleanedBullet);
    } else if (/^\d+[.)]\s+/.test(line)) {
      steps.push(cleanedBullet);
    } else {
      descriptionLines.push(line);
    }
  }

  return {
    title,
    category: 'Mains',
    description: descriptionLines.slice(0, 3).join('\n\n') || `${title} recipe.`,
    prepTime: '',
    cookTime: '',
    servings: '',
    ingredients: ingredients.length > 0 ? ingredients : ['Edit ingredients here'],
    steps: steps.length > 0 ? steps : ['Edit cooking steps here'],
    sourceName: filename || 'Offline Note',
  };
}
