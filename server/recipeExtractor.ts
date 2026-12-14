import { GoogleGenAI, Type } from '@google/genai';
import { assertSafePublicUrl, safeFetchText } from './ssrf.js';

export interface ExtractedRecipePayload {
  isRecipe: boolean;
  title: string;
  category: string;
  description: string;
  prepTime: string;
  cookTime: string;
  servings: string;
  ingredients: string[];
  steps: string[];
  imageUrl?: string;
  sourceUrl?: string;
  sourceName?: string;
}

export interface SearchRecipeResult {
  title: string;
  url: string;
  domain: string;
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to enable web search and AI extraction.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function decodeBasicEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;|&rsquo;|&lsquo;/g, "'")
    .replace(/&rdquo;|&ldquo;/g, '"')
    .replace(/&nbsp;/g, ' ')
    .replace(/&deg;/g, '°')
    .replace(/&frac12;/g, '1/2')
    .replace(/&frac14;/g, '1/4')
    .replace(/&frac34;/g, '3/4')
    .replace(/&frac13;/g, '1/3')
    .replace(/&frac23;/g, '2/3')
    .replace(/&ndash;/g, '–')
    .replace(/&mdash;/g, '—')
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) ? String.fromCharCode(code) : '';
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCharCode(code) : '';
    });
}

function cleanTextFragment(input: unknown): string {
  if (typeof input !== 'string') return '';
  return decodeBasicEntities(input.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function formatIsoDuration(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  const match = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?$/i.exec(trimmed);
  if (!match) return cleanTextFragment(trimmed);

  const days = Number(match[1] || 0);
  const hours = Number(match[2] || 0) + days * 24;
  const mins = Number(match[3] || 0);
  const parts: string[] = [];
  if (hours > 0) parts.push(`${hours} ${hours === 1 ? 'hr' : 'hrs'}`);
  if (mins > 0) parts.push(`${mins} ${mins === 1 ? 'min' : 'mins'}`);
  return parts.join(' ');
}

function normalizeCategory(raw: unknown): string {
  const value = Array.isArray(raw) ? String(raw[0] ?? '') : typeof raw === 'string' ? raw : '';
  const lower = value.toLowerCase();
  if (/rub|sauce|marinade|glaze|condiment|dressing|dip/.test(lower)) return 'Rubs & Sauces';
  if (/side|salad|slaw|vegetable|bread/.test(lower)) return 'Sides';
  if (/breakfast|brunch|pancake|waffle|egg/.test(lower)) return 'Breakfast';
  if (/dessert|cake|cookie|pie|sweet|brownie/.test(lower)) return 'Desserts';
  if (/appetizer|starter|snack/.test(lower)) return 'Appetizers';
  if (/main|dinner|entree|entré|pork|beef|chicken|ribs|bbq|meat|pasta|soup/.test(lower)) {
    return 'Mains';
  }
  return 'Mains';
}

function extractInstructionsList(raw: unknown): string[] {
  const steps: string[] = [];

  const visit = (node: unknown) => {
    if (!node) return;
    if (typeof node === 'string') {
      for (const line of node.split(/\r?\n+/)) {
        const cleaned = cleanTextFragment(line);
        if (cleaned) steps.push(cleaned);
      }
      return;
    }
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    if (typeof node === 'object') {
      const obj = node as Record<string, unknown>;
      if (Array.isArray(obj.itemListElement)) {
        visit(obj.itemListElement);
        return;
      }
      const text = cleanTextFragment(obj.text ?? obj.name);
      if (text) steps.push(text);
    }
  };

  visit(raw);
  return steps;
}

function findJsonLdRecipeObjects(html: string): Record<string, unknown>[] {
  const matches = html.matchAll(
    /<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi,
  );
  const found: Record<string, unknown>[] = [];

  const collect = (node: unknown) => {
    if (!node) return;
    if (Array.isArray(node)) {
      for (const item of node) collect(item);
      return;
    }
    if (typeof node === 'object') {
      const obj = node as Record<string, unknown>;
      if (Array.isArray(obj['@graph'])) {
        collect(obj['@graph']);
      }
      const typeVal = obj['@type'];
      const types = Array.isArray(typeVal) ? typeVal : [typeVal];
      if (types.some((t) => typeof t === 'string' && t.toLowerCase() === 'recipe')) {
        found.push(obj);
      }
    }
  };

  for (const match of matches) {
    const raw = match[1]?.trim();
    if (!raw) continue;
    try {
      collect(JSON.parse(raw));
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }
  return found;
}

function resolveSafeImageUrl(raw: unknown, baseUrl?: string): string | undefined {
  const pickCandidate = (node: unknown): string => {
    if (!node) return '';
    if (typeof node === 'string') return node.trim();
    if (Array.isArray(node)) {
      for (const item of node) {
        const picked = pickCandidate(item);
        if (picked) return picked;
      }
      return '';
    }
    if (typeof node === 'object') {
      const obj = node as Record<string, unknown>;
      return pickCandidate(obj.url ?? obj.contentUrl);
    }
    return '';
  };

  const candidate = decodeBasicEntities(pickCandidate(raw));
  if (!candidate) return undefined;

  try {
    const parsed = baseUrl ? new URL(candidate, baseUrl) : new URL(candidate);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    // Invalid image URL
  }
  return undefined;
}

function extractMetaImageUrl(html: string, baseUrl?: string): string | undefined {
  const metaTags = html.matchAll(/<meta\b[^>]*>/gi);
  for (const match of metaTags) {
    const tag = match[0];
    const isImageMeta =
      /\b(?:property|name)\s*=\s*(?:["'](?:og:image|og:image:secure_url|twitter:image|twitter:image:src)["']|(?:og:image|og:image:secure_url|twitter:image|twitter:image:src)\b)/i.test(
        tag,
      );
    if (!isImageMeta) continue;
    const contentMatch =
      /\bcontent\s*=\s*"([^"]+)"/i.exec(tag) ||
      /\bcontent\s*=\s*'([^']+)'/i.exec(tag) ||
      /\bcontent\s*=\s*([^\s>]+)/i.exec(tag);
    if (contentMatch?.[1]) {
      const resolved = resolveSafeImageUrl(contentMatch[1], baseUrl);
      if (resolved) return resolved;
    }
  }
  return undefined;
}

export function extractStructuredRecipeFromHtml(
  html: string,
  sourceUrl?: string,
  sourceName?: string,
): ExtractedRecipePayload | null {
  const recipes = findJsonLdRecipeObjects(html);
  for (const r of recipes) {
    const title = cleanTextFragment(r.name);
    const ingredientsRaw = Array.isArray(r.recipeIngredient)
      ? r.recipeIngredient
      : Array.isArray(r.ingredients)
        ? r.ingredients
        : [];
    const ingredients = ingredientsRaw
      .map((item) => cleanTextFragment(item))
      .filter(Boolean);
    const steps = extractInstructionsList(r.recipeInstructions);

    if (!title || ingredients.length === 0 || steps.length === 0) {
      continue;
    }

    const description = cleanTextFragment(r.description) || `${title} recipe.`;
    const prepTime = formatIsoDuration(r.prepTime);
    const cookTime = formatIsoDuration(r.cookTime) || formatIsoDuration(r.totalTime);
    const yieldRaw = Array.isArray(r.recipeYield) ? r.recipeYield[0] : r.recipeYield;
    const servings =
      typeof yieldRaw === 'number'
        ? `${yieldRaw} servings`
        : cleanTextFragment(yieldRaw ? String(yieldRaw) : '');
    const imageUrl = resolveSafeImageUrl(r.image, sourceUrl) || extractMetaImageUrl(html, sourceUrl);

    return {
      isRecipe: true,
      title,
      category: normalizeCategory(r.recipeCategory),
      description,
      prepTime,
      cookTime,
      servings,
      ingredients,
      steps,
      imageUrl,
      sourceUrl,
      sourceName,
    };
  }
  return null;
}

function extractJsonLdRecipesText(html: string): string {
  const found = findJsonLdRecipeObjects(html);
  return found.length > 0 ? JSON.stringify(found, null, 2).slice(0, 14000) : '';
}

export function stripHtmlToCleanText(rawInput: string): string {
  const jsonLd = extractJsonLdRecipesText(rawInput);

  const withoutBoilerplate = rawInput
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<footer[\s\S]*?<\/footer>/gi, ' ')
    .replace(/<\/(p|div|li|h1|h2|h3|h4|tr|section|article)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  const cleanedText = decodeBasicEntities(withoutBoilerplate)
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (jsonLd) {
    return `STRUCTURED RECIPE JSON-LD:\n${jsonLd}\n\nPAGE TEXT:\n${cleanedText}`.slice(0, 24000);
  }
  return cleanedText.slice(0, 24000);
}

const recipeResponseSchema = {
  type: Type.OBJECT,
  properties: {
    isRecipe: {
      type: Type.BOOLEAN,
      description: 'True if the provided content contains an actual cooking recipe.',
    },
    title: {
      type: Type.STRING,
      description: 'Clean recipe title without site name or SEO suffixes.',
    },
    category: {
      type: Type.STRING,
      description: 'One of: Mains, Rubs & Sauces, Sides, Breakfast, Desserts, Appetizers, Other.',
    },
    description: {
      type: Type.STRING,
      description: 'Concise 1-3 sentence description of the dish, omitting personal blog stories or ads.',
    },
    prepTime: {
      type: Type.STRING,
      description: 'Prep time string like "15 mins", or empty string if unavailable.',
    },
    cookTime: {
      type: Type.STRING,
      description: 'Cook time string like "45 mins", or empty string if unavailable.',
    },
    servings: {
      type: Type.STRING,
      description: 'Servings string like "4 servings", or empty string if unavailable.',
    },
    ingredients: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Clean list of ingredient lines with quantities and preparation notes.',
    },
    steps: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Clear, ordered cooking instructions with each step as a standalone string.',
    },
  },
  required: ['isRecipe', 'title', 'category', 'description', 'prepTime', 'cookTime', 'servings', 'ingredients', 'steps'],
};

export async function extractRecipeFromContent(params: {
  rawContent: string;
  sourceUrl?: string;
  sourceName?: string;
}): Promise<ExtractedRecipePayload> {
  // Fast deterministic path for webpages/HTML files with standard Schema.org Recipe JSON-LD
  const structured = extractStructuredRecipeFromHtml(
    params.rawContent,
    params.sourceUrl,
    params.sourceName,
  );
  if (structured) {
    return structured;
  }

  const cleanText = stripHtmlToCleanText(params.rawContent);
  if (cleanText.length < 30) {
    throw new Error('The provided content did not contain enough text to extract a recipe.');
  }

  if (!process.env.GEMINI_API_KEY) {
    throw new Error(
      'This page does not include structured recipe data (JSON-LD), and GEMINI_API_KEY is not configured in Settings > Secrets for AI extraction.',
    );
  }

  const ai = getAiClient();
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Extract ONLY the essential recipe content from the text below. Strip away ads, navigation, newsletter prompts, comments, and unrelated life stories. Keep exact measurements and clear instructions.\n\n${cleanText}`,
    config: {
      systemInstruction:
        'You extract clean, structured cooking recipes from webpages, HTML files, or pasted notes. Return valid JSON matching the schema. Set isRecipe to false if there is no cooking recipe present.',
      responseMimeType: 'application/json',
      responseSchema: recipeResponseSchema,
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as ExtractedRecipePayload;
  if (!parsed.isRecipe || !parsed.title || parsed.ingredients.length === 0 || parsed.steps.length === 0) {
    throw new Error('No complete recipe (title, ingredients, and steps) was found in that content.');
  }

  return {
    ...parsed,
    imageUrl: extractMetaImageUrl(params.rawContent, params.sourceUrl),
    sourceUrl: params.sourceUrl,
    sourceName: params.sourceName,
  };
}

export async function extractRecipeFromUrl(rawUrl: string): Promise<ExtractedRecipePayload> {
  const safeUrl = await assertSafePublicUrl(rawUrl);
  const sourceName = safeUrl.hostname.replace(/^www\./, '');

  const fetched = await safeFetchText(safeUrl.toString());
  if (fetched.status >= 200 && fetched.status < 300 && fetched.html.trim().length > 0) {
    return extractRecipeFromContent({
      rawContent: fetched.html,
      sourceUrl: fetched.finalUrl,
      sourceName,
    });
  }

  if (!process.env.GEMINI_API_KEY) {
    throw new Error(
      `${sourceName} blocked direct access (HTTP ${fetched.status}). You can copy the recipe text or save the page as HTML and use the Upload / Text tab, or configure GEMINI_API_KEY in Settings > Secrets.`,
    );
  }

  // Fallback for sites that block direct server fetch: use Gemini urlContext on the validated public URL
  const ai = getAiClient();
  const urlReadResponse = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Read the recipe at ${safeUrl.toString()} and write out its exact title, short description, prep time, cook time, servings, complete ingredients list with quantities, and numbered cooking steps.`,
    config: {
      tools: [{ urlContext: {} }],
    },
  });

  const extractedText = urlReadResponse.text?.trim() ?? '';
  if (!extractedText) {
    throw new Error(
      `Could not read the recipe from ${sourceName}. Try copying the recipe text or saving the page as HTML and using the Upload / Text tab.`,
    );
  }

  return extractRecipeFromContent({
    rawContent: extractedText,
    sourceUrl: safeUrl.toString(),
    sourceName,
  });
}

export async function extractImageFromUrl(rawUrl: string): Promise<string> {
  const safeUrl = await assertSafePublicUrl(rawUrl);
  const fetched = await safeFetchText(safeUrl.toString());
  if (fetched.status < 200 || fetched.status >= 300 || !fetched.html.trim()) {
    throw new Error(`Could not load the recipe page (HTTP ${fetched.status}).`);
  }

  const recipes = findJsonLdRecipeObjects(fetched.html);
  for (const r of recipes) {
    const img = resolveSafeImageUrl(r.image, fetched.finalUrl);
    if (img) return img;
  }

  const metaImg = extractMetaImageUrl(fetched.html, fetched.finalUrl);
  if (metaImg) return metaImg;

  throw new Error('No recipe photo was found on that webpage.');
}

export async function searchOnlineRecipes(query: string): Promise<{
  summary: string;
  results: SearchRecipeResult[];
}> {
  const trimmed = query.trim();
  if (!trimmed || trimmed.length > 200) {
    throw new Error('Please enter a recipe search query.');
  }

  const ai = getAiClient();
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Find 5 popular, well-reviewed online recipes for: "${trimmed}". Briefly list the dish names and what makes each approach good.`,
    config: {
      tools: [{ googleSearch: {} }],
    },
  });

  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const seen = new Set<string>();
  const results: SearchRecipeResult[] = [];

  for (const chunk of chunks) {
    const uri = chunk.web?.uri;
    const title = chunk.web?.title;
    if (!uri || !title) continue;
    try {
      const parsed = new URL(uri);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') continue;
      if (seen.has(parsed.toString())) continue;
      seen.add(parsed.toString());
      results.push({
        title: title.trim(),
        url: parsed.toString(),
        domain: parsed.hostname.replace(/^www\./, ''),
      });
    } catch {
      // Skip invalid URLs
    }
  }

  return {
    summary: (response.text ?? '').trim(),
    results: results.slice(0, 8),
  };
}
