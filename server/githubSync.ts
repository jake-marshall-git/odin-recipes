import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

export const GITHUB_REPO_SLUG = 'jake-marshall-git/odin-recipes';
export const GITHUB_REPO_URL = `https://github.com/${GITHUB_REPO_SLUG}`;

export interface RecipeRecord {
  id: string;
  title: string;
  category: string;
  description: string;
  prepTime: string;
  cookTime: string;
  servings: string;
  ingredients: string[];
  steps: string[];
  imageUrl?: string;
  sourceType: 'github' | 'url' | 'upload';
  sourceUrl?: string;
  sourceName?: string;
  relatedIds?: string[];
}

function stripTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function extractListItems(sectionHtml: string): string[] {
  const items: string[] = [];
  // Match top-level <li> elements without flattening nested sub-lists awkwardly
  const liRegex = /<li>([\s\S]*?)<\/li>/gi;
  let match: RegExpExecArray | null;
  while ((match = liRegex.exec(sectionHtml)) !== null) {
    const inner = match[1];
    // Skip nested child <li> matches that were already inside an outer <li>
    if (inner.includes('<ul>') || inner.includes('<ol>')) {
      const parentPart = stripTags(inner.replace(/<ul[\s\S]*?<\/ul>/gi, '').replace(/<ol[\s\S]*?<\/ol>/gi, ''));
      const nestedItems = Array.from(inner.matchAll(/<li>([\s\S]*?)<\/li>/gi)).map((m) => stripTags(m[1]));
      if (parentPart) {
        items.push(nestedItems.length > 0 ? `${parentPart} (${nestedItems.join('; ')})` : parentPart);
      }
      continue;
    }
    const text = stripTags(inner);
    if (text) items.push(text);
  }
  return items;
}

function parseRepoRecipeHtml(slug: string, html: string): RecipeRecord {
  const h2Match = html.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i);
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = stripTags(h2Match?.[1] || titleMatch?.[1] || slug);

  const imgMatch = html.match(/<img[^>]*src=["']([^"']+)["']/i);
  const rawImg = imgMatch?.[1] || '';
  const isExternalImg = /^https?:\/\//i.test(rawImg);
  const imageFile = rawImg ? path.basename(rawImg) : '';
  const imageUrl = isExternalImg ? rawImg : imageFile ? `/assets/${imageFile}` : undefined;

  const descSection = html.match(/<h3>\s*Description\s*<\/h3>([\s\S]*?)<h3>\s*Ingredients\s*<\/h3>/i)?.[1] || '';
  const paragraphs = Array.from(descSection.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)).map((m) => stripTags(m[1]));
  const description = paragraphs.join('\n\n');

  const ingSection = html.match(/<h3>\s*Ingredients\s*<\/h3>([\s\S]*?)<h3>\s*Steps\s*<\/h3>/i)?.[1] || '';
  // Remove nested lists before running simple extraction, or handle nested lists cleanly
  const topIngUl = ingSection.match(/<ul>([\s\S]*)<\/ul>/i)?.[1] || ingSection;
  const ingredients: string[] = [];
  let depth = 0;
  let buf = '';
  for (const token of topIngUl.split(/(<\/?ul>|<\/?li>)/gi)) {
    const lower = token.toLowerCase();
    if (lower === '<ul>') {
      depth += 1;
      buf += token;
    } else if (lower === '</ul>') {
      depth -= 1;
      buf += token;
    } else if (lower === '<li>' && depth === 0) {
      buf = '';
    } else if (lower === '</li>' && depth === 0) {
      const cleaned = stripTags(buf.replace(/<\/?ul>/gi, ' ').replace(/<li>/gi, ' - ').replace(/<\/li>/gi, ''));
      if (cleaned) ingredients.push(cleaned);
      buf = '';
    } else {
      buf += token;
    }
  }

  const stepsSection = html.match(/<h3>\s*Steps\s*<\/h3>([\s\S]*?)<\/body>/i)?.[1] || '';
  const topStepsOl = stepsSection.match(/<ol>([\s\S]*)<\/ol>/i)?.[1] || stepsSection;
  const steps: string[] = [];
  depth = 0;
  buf = '';
  for (const token of topStepsOl.split(/(<\/?ul>|<\/?ol>|<\/?li>)/gi)) {
    const lower = token.toLowerCase();
    if (lower === '<ul>' || lower === '<ol>') {
      depth += 1;
      buf += token;
    } else if (lower === '</ul>' || lower === '</ol>') {
      depth -= 1;
      buf += token;
    } else if (lower === '<li>' && depth === 0) {
      buf = '';
    } else if (lower === '</li>' && depth === 0) {
      const mainText = stripTags(buf.replace(/<ul[\s\S]*?<\/ul>/gi, '').replace(/<ol[\s\S]*?<\/ol>/gi, ''));
      const subItems = Array.from(buf.matchAll(/<li>([\s\S]*?)<\/li>/gi)).map((m) => stripTags(m[1]));
      const combined = subItems.length > 0 ? `${mainText} — ${subItems.join(' ')}` : mainText;
      if (combined) steps.push(combined);
      buf = '';
    } else {
      buf += token;
    }
  }

  const finalIngredients = ingredients.length > 0 ? ingredients : extractListItems(ingSection);

  const readMeta = (name: string): string => {
    const m = html.match(new RegExp(`<meta\\s+name=["']${name}["']\\s+content=["']([^"']*)["']`, 'i'));
    return m?.[1] ? stripTags(m[1]) : '';
  };

  const isLegacy = slug === 'ribs' || slug === 'bbq-rub' || slug === 'bbq-sauce';
  const metaCategory = readMeta('recipe-category');
  const metaPrep = readMeta('recipe-prep');
  const metaCook = readMeta('recipe-cook');
  const metaServings = readMeta('recipe-servings');

  return {
    id: `github-${slug}`,
    title,
    category: metaCategory || (slug === 'ribs' ? 'Mains' : isLegacy ? 'Rubs & Sauces' : 'Mains'),
    description,
    prepTime: metaPrep || (slug === 'ribs' ? '20 mins' : isLegacy ? '5 mins' : ''),
    cookTime: metaCook || (slug === 'ribs' ? '6 hrs' : slug === 'bbq-sauce' ? '20 mins' : isLegacy ? '0 mins' : ''),
    servings: metaServings || (slug === 'ribs' ? '1 rack' : isLegacy ? '1 batch' : ''),
    ingredients: finalIngredients,
    steps,
    imageUrl: slug === 'ribs' ? '/assets/ribs.jpg' : imageUrl,
    sourceType: 'github',
    sourceUrl: `${GITHUB_REPO_URL}/blob/main/recipes/${slug}.html`,
    sourceName: GITHUB_REPO_SLUG,
    relatedIds: slug === 'ribs' ? ['github-bbq-rub', 'github-bbq-sauce'] : undefined,
  };
}

async function loadLocalRepoRecipes(): Promise<RecipeRecord[]> {
  const recipesDir = path.join(ROOT_DIR, 'recipes');
  const slugs = ['ribs', 'bbq-rub', 'bbq-sauce'];
  const list: RecipeRecord[] = [];

  for (const slug of slugs) {
    try {
      const html = await fs.readFile(path.join(recipesDir, `${slug}.html`), 'utf8');
      list.push(parseRepoRecipeHtml(slug, html));
    } catch {
      // Skip missing file
    }
  }
  return list;
}

export async function getGitHubRecipes(forceRemote = false): Promise<{
  repo: string;
  repoUrl: string;
  syncedFromGitHub: boolean;
  recipes: RecipeRecord[];
}> {
  if (forceRemote) {
    try {
      const dirRes = await fetch(`https://api.github.com/repos/${GITHUB_REPO_SLUG}/contents/recipes`, {
        signal: AbortSignal.timeout(7000),
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'aistudio-build',
        },
      });
      if (dirRes.ok) {
        const files = (await dirRes.json()) as Array<{ name: string; download_url?: string }>;
        const htmlFiles = files.filter((f) => f.name.endsWith('.html') && f.download_url);
        const results = await Promise.all(
          htmlFiles.map(async (file) => {
            if (!file.download_url) return null;
            try {
              const fileRes = await fetch(file.download_url, {
                signal: AbortSignal.timeout(7000),
                cache: 'no-store',
              });
              if (!fileRes.ok) return null;
              const html = await fileRes.text();
              const slug = file.name.replace(/\.html$/i, '');
              return parseRepoRecipeHtml(slug, html);
            } catch {
              return null;
            }
          }),
        );
        const fetchedRecipes = results.filter((r): r is RecipeRecord => Boolean(r));
        if (fetchedRecipes.length > 0) {
          return {
            repo: GITHUB_REPO_SLUG,
            repoUrl: GITHUB_REPO_URL,
            syncedFromGitHub: true,
            recipes: fetchedRecipes,
          };
        }
      }
    } catch {
      // Fallback smoothly to bundled repo files
    }
  }

  const localRecipes = await loadLocalRepoRecipes();
  return {
    repo: GITHUB_REPO_SLUG,
    repoUrl: GITHUB_REPO_URL,
    syncedFromGitHub: false,
    recipes: localRecipes,
  };
}
