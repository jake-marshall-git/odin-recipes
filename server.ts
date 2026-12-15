import crypto from 'node:crypto';
import cookieParser from 'cookie-parser';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { getGitHubRecipes, type RecipeRecord } from './server/githubSync.js';
import { pushRecipeToGitHubRepo } from './server/githubPush.js';
import {
  consumeOAuthState,
  createOAuthState,
  deleteSessionToken,
  getRedirectUri,
  getSessionEntry,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  saveSessionToken,
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
} from './server/oauthHelpers.js';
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

app.set('trust proxy', 1);
app.use(express.json({ limit: '256kb' }));
app.use(cookieParser());

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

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
  res.setHeader('Cache-Control', 'no-store');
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

// GitHub OAuth: generate authorization URL with CSRF state & nonce cookie
app.get('/api/auth/url', (_req, res) => {
  const clientId = process.env['GITHUB_CLIENT_ID']?.trim();
  const clientSecret = process.env['GITHUB_CLIENT_SECRET']?.trim();
  if (!clientId || !clientSecret) {
    return res.status(500).json({
      error:
        'GitHub OAuth is not configured yet. Add GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in AI Studio Settings > Secrets.',
    });
  }

  const { state, nonce } = createOAuthState();
  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...STATE_COOKIE_BASE,
    maxAge: 10 * 60 * 1000,
  });

  const authUrl = new URL('https://github.com/login/oauth/authorize');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', getRedirectUri('/auth/callback'));
  authUrl.searchParams.set('scope', 'public_repo');
  authUrl.searchParams.set('state', state);

  return res.json({ url: authUrl.toString() });
});

// GitHub OAuth callback: verify state + nonce, exchange code for token, set HttpOnly session cookie
app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;
  res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

  const oauthError = typeof req.query.error === 'string' ? req.query.error : '';
  if (oauthError) {
    const desc =
      typeof req.query.error_description === 'string'
        ? req.query.error_description
        : oauthError;
    return res.status(400).send(renderOAuthCallbackHtml(false, desc));
  }

  const code = typeof req.query.code === 'string' ? req.query.code : '';
  const state = typeof req.query.state === 'string' ? req.query.state : '';

  if (!code || !consumeOAuthState(state, stateNonce)) {
    return res
      .status(400)
      .send(renderOAuthCallbackHtml(false, 'Invalid or expired authorization state.'));
  }

  const clientId = process.env['GITHUB_CLIENT_ID']?.trim();
  const clientSecret = process.env['GITHUB_CLIENT_SECRET']?.trim();
  if (!clientId || !clientSecret) {
    return res
      .status(500)
      .send(renderOAuthCallbackHtml(false, 'Server GitHub OAuth credentials are missing.'));
  }

  try {
    const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: getRedirectUri('/auth/callback'),
      }),
    });

    const tokenData = (await tokenRes.json().catch(() => ({}))) as {
      access_token?: string;
      error?: string;
      error_description?: string;
    };

    if (!tokenRes.ok || !tokenData.access_token) {
      return res
        .status(500)
        .send(
          renderOAuthCallbackHtml(
            false,
            tokenData.error_description || tokenData.error || 'Failed to sign in with GitHub.',
          ),
        );
    }

    let username: string | undefined;
    try {
      const userRes = await fetch('https://api.github.com/user', {
        signal: AbortSignal.timeout(5000),
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${tokenData.access_token}`,
          'User-Agent': 'aistudio-build',
        },
      });
      if (userRes.ok) {
        const userJson = (await userRes.json()) as { login?: string };
        if (typeof userJson.login === 'string' && userJson.login.trim()) {
          username = userJson.login.trim();
        }
      }
    } catch {
      // Username display is optional
    }

    const sessionId = crypto.randomBytes(32).toString('hex');
    saveSessionToken(sessionId, tokenData.access_token, username);
    res.cookie(SESSION_COOKIE_NAME, sessionId, {
      ...BASE_COOKIE_OPTIONS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    return res.status(200).send(renderOAuthCallbackHtml(true));
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'GitHub token exchange failed.';
    return res.status(500).send(renderOAuthCallbackHtml(false, msg));
  }
});

// Check GitHub OAuth connection status
app.get('/api/auth/status', (req, res) => {
  const session = getSessionEntry(req.cookies?.[SESSION_COOKIE_NAME] as string | undefined);
  res.json({
    connected: Boolean(session),
    username: session?.username ?? null,
  });
});

// Disconnect GitHub session
app.post('/api/auth/logout', (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    return res.status(403).json({ error: 'Forbidden origin' });
  }
  deleteSessionToken(req.cookies?.[SESSION_COOKIE_NAME] as string | undefined);
  res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
  return res.json({ ok: true });
});

function sanitizeHttpUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim() || value.length > 1000) return undefined;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}

// Push a recipe HTML page to the connected GitHub repository
app.post('/api/github/push-recipe', async (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    return res.status(403).json({ error: 'Forbidden origin' });
  }

  const session = getSessionEntry(req.cookies?.[SESSION_COOKIE_NAME] as string | undefined);
  if (!session) {
    return res.status(401).json({
      error: 'Please connect your GitHub account first to push recipes to the repository.',
    });
  }

  const raw = req.body?.recipe;
  if (!raw || typeof raw !== 'object') {
    return res.status(400).json({ error: 'Recipe payload is required.' });
  }

  const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 160) : '';
  const ingredients = Array.isArray(raw.ingredients)
    ? raw.ingredients
        .filter((item: unknown): item is string => typeof item === 'string' && item.trim().length > 0)
        .slice(0, 100)
        .map((item: string) => item.trim().slice(0, 400))
    : [];
  const steps = Array.isArray(raw.steps)
    ? raw.steps
        .filter((item: unknown): item is string => typeof item === 'string' && item.trim().length > 0)
        .slice(0, 100)
        .map((item: string) => item.trim().slice(0, 1200))
    : [];

  if (!title || ingredients.length === 0 || steps.length === 0) {
    return res.status(400).json({
      error: 'Recipe must include a title, at least one ingredient, and at least one step.',
    });
  }

  const recipeRecord: RecipeRecord = {
    id: typeof raw.id === 'string' ? raw.id.slice(0, 80) : `custom-${Date.now()}`,
    title,
    category: typeof raw.category === 'string' && raw.category.trim() ? raw.category.trim().slice(0, 60) : 'Mains',
    description:
      typeof raw.description === 'string' && raw.description.trim()
        ? raw.description.trim().slice(0, 4000)
        : `${title} recipe.`,
    prepTime: typeof raw.prepTime === 'string' ? raw.prepTime.trim().slice(0, 60) : '',
    cookTime: typeof raw.cookTime === 'string' ? raw.cookTime.trim().slice(0, 60) : '',
    servings: typeof raw.servings === 'string' ? raw.servings.trim().slice(0, 60) : '',
    ingredients,
    steps,
    imageUrl: sanitizeHttpUrl(raw.imageUrl),
    sourceType: raw.sourceType === 'upload' ? 'upload' : 'url',
    sourceUrl: sanitizeHttpUrl(raw.sourceUrl),
    sourceName: typeof raw.sourceName === 'string' ? raw.sourceName.trim().slice(0, 100) : undefined,
  };

  try {
    const pushed = await pushRecipeToGitHubRepo({
      accessToken: session.accessToken,
      recipe: recipeRecord,
    });
    return res.json(pushed);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to push recipe to GitHub.';
    return res.status(500).json({ error: message });
  }
});

async function startServer() {
  app.get('/favicon.ico', (_req, res) => {
    const iconDir = process.env.NODE_ENV === 'production' ? 'dist' : 'public';
    res.type('image/svg+xml').sendFile(path.join(__dirname, iconDir, 'icon.svg'));
  });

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
    const vitePromise = createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use((req, res, next) => {
      vitePromise
        .then((vite) => vite.middlewares(req, res, next))
        .catch(next);
    });
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Server middleware error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled rejection:', reason);
});

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
