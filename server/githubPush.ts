import { GITHUB_REPO_SLUG, type RecipeRecord } from './githubSync.js';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isSafeHttpUrl(raw?: string): boolean {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function slugifyRecipeTitle(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return base || `recipe-${Date.now()}`;
}

export function buildRecipeHtmlFile(recipe: RecipeRecord): string {
  const safeTitle = escapeHtml(recipe.title);
  const safeCategory = escapeHtml(recipe.category || 'Mains');
  const safePrep = recipe.prepTime ? escapeHtml(recipe.prepTime) : '';
  const safeCook = recipe.cookTime ? escapeHtml(recipe.cookTime) : '';
  const safeServings = recipe.servings ? escapeHtml(recipe.servings) : '';

  const metaItems = [safeCategory, safePrep ? `Prep: ${safePrep}` : '', safeCook ? `Cook: ${safeCook}` : '', safeServings]
    .filter(Boolean)
    .join(' &middot; ');

  const imageHtml = isSafeHttpUrl(recipe.imageUrl)
    ? `    <img class="main-img" src="${escapeHtml(recipe.imageUrl!)}" alt="${safeTitle}">\n`
    : '';

  const descriptionHtml = recipe.description
    .split(/\n\n+/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `        <p>${escapeHtml(p)}</p>`)
    .join('\n');

  const ingredientsHtml = recipe.ingredients
    .map((item) => `        <li>${escapeHtml(item)}</li>`)
    .join('\n');

  const stepsHtml = recipe.steps
    .map((step) => `        <li>${escapeHtml(step)}</li>`)
    .join('\n');

  const sourceHtml = isSafeHttpUrl(recipe.sourceUrl)
    ? `    <p>Original recipe: <a href="${escapeHtml(recipe.sourceUrl!)}" rel="noopener noreferrer">${escapeHtml(recipe.sourceName || recipe.sourceUrl!)}</a></p>\n`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="recipe-category" content="${safeCategory}">
    ${safePrep ? `<meta name="recipe-prep" content="${safePrep}">\n    ` : ''}${safeCook ? `<meta name="recipe-cook" content="${safeCook}">\n    ` : ''}${safeServings ? `<meta name="recipe-servings" content="${safeServings}">\n    ` : ''}<title>${safeTitle}</title>
    <link rel="stylesheet" href="../style.css"/>
  </head>

  <body>
    <h2>${safeTitle}</h2>
    <p class="home-link"><a href="../index.html">Home</a></p>
    <p>${metaItems}</p>

${imageHtml}    <div>
      <h3>Description</h3>
${descriptionHtml}
    </div>

    <div>
      <h3>Ingredients</h3>
      <ul>
${ingredientsHtml}
      </ul>
    </div>

    <div>
      <h3>Steps</h3>
      <ol>
${stepsHtml}
      </ol>
    </div>

${sourceHtml}  </body>
</html>
`;
}

export async function pushRecipeToGitHubRepo(params: {
  accessToken: string;
  recipe: RecipeRecord;
}): Promise<{ filePath: string; commitUrl: string; fileUrl: string }> {
  const { accessToken, recipe } = params;
  const slug = slugifyRecipeTitle(recipe.title);
  if (!/^[a-z0-9-]+$/.test(slug)) {
    throw new Error('Recipe title could not produce a valid filename.');
  }

  const filePath = `recipes/${slug}.html`;
  const apiUrl = `https://api.github.com/repos/${GITHUB_REPO_SLUG}/contents/${filePath}`;
  const headers = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${accessToken}`,
    'User-Agent': 'aistudio-build',
    'X-GitHub-Api-Version': '2022-11-28',
  };

  let existingSha: string | undefined;
  const checkRes = await fetch(apiUrl, {
    method: 'GET',
    headers,
    signal: AbortSignal.timeout(10000),
  });
  if (checkRes.ok) {
    const existing = (await checkRes.json()) as { sha?: string };
    existingSha = existing.sha;
  } else if (checkRes.status !== 404) {
    const errBody = await checkRes.json().catch(() => ({})) as { message?: string };
    throw new Error(errBody.message || `GitHub returned HTTP ${checkRes.status}`);
  }

  const htmlContent = buildRecipeHtmlFile(recipe);
  const putRes = await fetch(apiUrl, {
    method: 'PUT',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    signal: AbortSignal.timeout(12000),
    body: JSON.stringify({
      message: `${existingSha ? 'Update' : 'Add'} recipe: ${recipe.title}`,
      content: Buffer.from(htmlContent, 'utf8').toString('base64'),
      ...(existingSha ? { sha: existingSha } : {}),
    }),
  });

  const putData = (await putRes.json().catch(() => ({}))) as {
    message?: string;
    content?: { html_url?: string };
    commit?: { html_url?: string };
  };

  if (!putRes.ok) {
    throw new Error(putData.message || `Failed to push recipe to GitHub (HTTP ${putRes.status}).`);
  }

  // Also add link to index.html in the repo if it has a </ul> list and doesn't already link this file
  try {
    const indexApiUrl = `https://api.github.com/repos/${GITHUB_REPO_SLUG}/contents/index.html`;
    const indexGet = await fetch(indexApiUrl, { headers, signal: AbortSignal.timeout(8000) });
    if (indexGet.ok) {
      const indexData = (await indexGet.json()) as { sha?: string; content?: string };
      if (indexData.sha && indexData.content) {
        const indexHtml = Buffer.from(indexData.content, 'base64').toString('utf8');
        if (!indexHtml.includes(`./${filePath}`) && indexHtml.includes('</ul>')) {
          const newListItem = `          <li><a href="./${filePath}">${escapeHtml(recipe.title)}</a></li>\n        </ul>`;
          const updatedIndex = indexHtml.replace('</ul>', newListItem);
          await fetch(indexApiUrl, {
            method: 'PUT',
            headers: { ...headers, 'Content-Type': 'application/json' },
            signal: AbortSignal.timeout(8000),
            body: JSON.stringify({
              message: `Link ${recipe.title} in index.html`,
              content: Buffer.from(updatedIndex, 'utf8').toString('base64'),
              sha: indexData.sha,
            }),
          });
        }
      }
    }
  } catch {
    // Non-fatal: the recipe HTML file itself was already committed
  }

  return {
    filePath,
    fileUrl: putData.content?.html_url || `https://github.com/${GITHUB_REPO_SLUG}/blob/main/${filePath}`,
    commitUrl: putData.commit?.html_url || `https://github.com/${GITHUB_REPO_SLUG}/commits`,
  };
}
