import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { getGitHubRecipes } from './server/githubSync.js';
import {
  extractImageFromUrl,
  extractRecipeFromContent,
  extractRecipeFromUrl,
  searchOnlineRecipes,
} from './server/recipeExtractor.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '256kb' }));

// Serve original repo image assets and legacy stylesheet
app.use('/assets', express.static(path.join(__dirname, 'assets')));
app.get('/style.css', (_req, res) => {
  res.sendFile(path.join(__dirname, 'style.css'));
});

// Preserve direct legacy recipe HTML routes safely
const LEGACY_RECIPE_FILES = new Set(['ribs.html', 'bbq-rub.html', 'bbq-sauce.html']);
app.get('/recipes/:filename', (req, res, next) => {
  const filename = path.basename(req.params.filename || '');
  if (!LEGACY_RECIPE_FILES.has(filename)) {
    return next();
  }
  const baseDir = path.resolve(__dirname, 'recipes');
  const resolved = path.resolve(baseDir, filename);
  if (!resolved.startsWith(baseDir + path.sep)) {
    return res.status(400).send('Invalid recipe path');
  }
  return res.sendFile(resolved);
});

// GitHub repository starter recipes
app.get('/api/github/recipes', async (req, res) => {
  try {
    const syncRemote = req.query.sync === 'true';
    const data = await getGitHubRecipes(syncRemote);
    res.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to load GitHub repository recipes.';
    res.status(500).json({ error: message });
  }
});

// Search online recipes via Gemini Google Search grounding
app.post('/api/recipes/search', async (req, res) => {
  try {
    const query = req.body?.query;
    if (typeof query !== 'string' || !query.trim()) {
      return res.status(400).json({ error: 'Please enter what recipe you are looking for.' });
    }
    const result = await searchOnlineRecipes(query);
    return res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to search online recipes.';
    return res.status(500).json({ error: message });
  }
});

// Extract clean recipe content from a webpage URL
app.post('/api/recipes/extract-url', async (req, res) => {
  try {
    const url = req.body?.url;
    if (typeof url !== 'string' || !url.trim()) {
      return res.status(400).json({ error: 'Please provide a recipe URL.' });
    }
    const recipe = await extractRecipeFromUrl(url);
    return res.json({ recipe });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to extract recipe from URL.';
    return res.status(400).json({ error: message });
  }
});

// Extract only the recipe photo URL from an existing recipe webpage URL
app.post('/api/recipes/extract-image', async (req, res) => {
  try {
    const url = req.body?.url;
    if (typeof url !== 'string' || !url.trim()) {
      return res.status(400).json({ error: 'Please provide a recipe URL.' });
    }
    const imageUrl = await extractImageFromUrl(url);
    return res.json({ imageUrl });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to extract photo from URL.';
    return res.status(400).json({ error: message });
  }
});

// Extract clean recipe content from uploaded file contents or pasted text
app.post('/api/recipes/extract-text', async (req, res) => {
  try {
    const text = req.body?.text;
    const filename = req.body?.filename;
    if (typeof text !== 'string' || text.trim().length < 20) {
      return res.status(400).json({ error: 'Please upload a recipe file or paste the recipe text.' });
    }
    if (text.length > 200_000) {
      return res.status(413).json({ error: 'Uploaded content is too large (max 200 KB).' });
    }
    const sourceName =
      typeof filename === 'string' && filename.trim()
        ? path.basename(filename.trim()).slice(0, 80)
        : 'Pasted Recipe';
    const recipe = await extractRecipeFromContent({
      rawContent: text,
      sourceName,
    });
    return res.json({ recipe });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to extract recipe content.';
    return res.status(400).json({ error: message });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    accept() {},
    prune() {},
    dispose() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) { return url; }
export class ErrorOverlay {}
`);
    });
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
