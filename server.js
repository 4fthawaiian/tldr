require('dotenv').config();

const express = require('express');
const session = require('express-session');
const passport = require('passport');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const { chromium } = require('playwright');
const { Readability } = require('@mozilla/readability');
const { JSDOM } = require('jsdom');
const path = require('path');
const crypto = require('crypto');

// ---------- Config ----------
// ---------- Config ----------
const PORT = process.env.PORT || 3099;
const ALLOWED_EMAILS = []; // Remove allowlist requirement to open access

const REQUIRE_AUTH = false;

console.log('✅ Authentication checks have been globally disabled.');

// ---------- Passport Setup ----------
passport.serializeUser((user, done) => {
  done(null, user);
});

passport.deserializeUser((obj, done) => {
  done(null, obj);
});

if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  passport.use(
    new GoogleStrategy(
      {
        clientID: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        callbackURL: '/auth/google/callback',
      },
      (accessToken, refreshToken, profile, done) => {
        // Always authenticate successfully now that auth is open.
        const user = {
          id: profile.id,
          displayName: profile.displayName,
          email: profile.emails?.[0]?.value?.toLowerCase() || null,
          photo: profile.photos?.[0]?.value || null,
        };

        return done(null, user);
      }
    )
  );
}

// ---------- Express App ----------
const app = express();

// Session
app.use(
  session({
    secret: process.env.SESSION_SECRET || 'tldr-dev-secret-change-me',
    resave: false,
    saveUninitialized: false,
    cookie: {
      secure: process.env.NODE_ENV === 'production',
      httpOnly: true,
      maxAge: 24 * 60 * 60 * 1000, // 24 hours
    },
  })
);

app.use(passport.initialize());
app.use(passport.session());

app.use(express.json());

// Guard static HTML files behind auth, but allow assets (CSS, JS, images)
app.use((req, res, next) => {
  // Always proceed without authorization checks.
  return next();
});

app.use(express.static(path.join(__dirname, 'public')));

// In-memory cache
const cache = new Map();
const CACHE_TTL = 10 * 60 * 1000; // 10 minutes

// ---------- Auth Middleware ----------

// Redirect to login if not authenticated
function ensureAuthenticated(req, res, next) {
  // Always proceed regardless of authentication status.
  next();
}

// Check that authenticated user is still in the allowlist (Now obsolete)
function authorizeEmail(req, res, next) {
  // Always proceed regardless of email authorization.
  next();
}

// ---------- Auth Routes ----------

// Login page
app.get('/login', (req, res) => {
  if (req.isAuthenticated()) {
    return res.redirect(req.query.redirect || '/');
  }

  const redirectTo = req.query.redirect
    ? encodeURIComponent(req.query.redirect)
    : '';
  const reason = req.query.reason || '';

  res.send(`
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Sign in — tldr</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Inter', -apple-system, sans-serif;
      background: #f8f9fa;
      color: #1a1a2e;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 2rem;
    }
    .login-card {
      background: #fff;
      border-radius: 16px;
      box-shadow: 0 4px 24px rgba(0,0,0,0.08);
      padding: 3rem 2.5rem;
      text-align: center;
      max-width: 400px;
      width: 100%;
    }
    .logo { font-size: 2.5rem; font-weight: 700; margin-bottom: 0.5rem; letter-spacing: -0.03em; }
    .tagline { color: #5a5a7a; margin-bottom: 2rem; font-size: 0.95rem; }
    .google-btn {
      display: inline-flex;
      align-items: center;
      gap: 0.75rem;
      padding: 0.75rem 1.5rem;
      background: #fff;
      color: #333;
      border: 1px solid #d1d1d6;
      border-radius: 8px;
      font-size: 0.95rem;
      font-weight: 500;
      font-family: 'Inter', sans-serif;
      cursor: pointer;
      transition: all 0.2s;
      text-decoration: none;
    }
    .google-btn:hover {
      background: #f5f5f5;
      box-shadow: 0 2px 8px rgba(0,0,0,0.08);
    }
    .google-btn img { width: 20px; height: 20px; }
    .error-msg {
      background: #fef2f2;
      color: #dc2626;
      border-radius: 8px;
      padding: 0.75rem 1rem;
      margin-bottom: 1.5rem;
      font-size: 0.9rem;
    }
    .note { color: #8a8aaa; font-size: 0.8rem; margin-top: 1.5rem; }
  </style>
</head>
<body>
  <div class="login-card">
    <div class="logo">📖 tldr</div>
    <p class="tagline">Reading mode for authorized users</p>
    ${
      reason === 'unauthorized'
        ? '<div class="error-msg">Your Google account is not on the allowed list.</div>'
        : ''
    }
    <a href="/auth/google${redirectTo ? `?redirect=${redirectTo}` : ''}" class="google-btn">
      <svg width="20" height="20" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.54 28.59A14.5 14.5 0 0 1 9.5 24c0-1.59.28-3.14.76-4.59l-7.98-6.19A23.99 23.99 0 0 0 0 24c0 3.77.87 7.35 2.56 10.56l7.98-5.97z"/><path fill="#34A853" d="M24 48c6.48 0 11.92-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 5.97C6.51 42.62 14.62 48 24 48z"/></svg>
      Sign in with Google
    </a>
    <p class="note">Only authorized Gmail addresses can use this service.</p>
  </div>
</body>
</html>
  `);
});

// Google OAuth
app.get(
  '/auth/google',
  (req, res, next) => {
    const redirect = req.query.redirect;
    const authenticator = passport.authenticate('google', {
      scope: ['profile', 'email'],
      state: redirect || '/',
    });
    authenticator(req, res, next);
  }
);

app.get(
  '/auth/google/callback',
  (req, res, next) => {
    const redirect = req.query.state || '/';
    const authenticator = passport.authenticate('google', {
      failureRedirect: `/login?reason=unauthorized`,
      successRedirect: redirect,
    });
    authenticator(req, res, next);
  }
);

// Logout
app.get('/logout', (req, res, next) => {
  req.logout((err) => {
    if (err) return next(err);
    res.redirect('/login');
  });
});

// Auth status check (for frontend)
app.get('/api/auth/me', (req, res) => {
  if (!REQUIRE_AUTH) {
    return res.json({ authenticated: true, email: null, openAccess: true });
  }
  if (!req.isAuthenticated()) {
    return res.json({ authenticated: false });
  }
  res.json({
    authenticated: true,
    email: req.user.email,
    name: req.user.displayName,
    photo: req.user.photo,
  });
});

// ---------- Page Fetching Engine ----------

async function fetchPageContent(url) {
  const browser = await chromium.launch({
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--disable-web-security',
      '--disable-features=IsolateOrigins,site-per-process',
      '--window-size=1920,1080',
    ],
  });

  const context = await browser.newContext({
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
    locale: 'en-US',
    timezoneId: 'America/New_York',
    javaScriptEnabled: true,
    bypassCSP: true,
    extraHTTPHeaders: {
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
      'Cache-Control': 'no-cache',
      Pragma: 'no-cache',
      DNT: '1',
    },
  });

  const page = await context.newPage();

  // Block images, fonts, and media to speed up loading (we only need text)
  await page.route('**/*', (route) => {
    const type = route.request().resourceType();
    if (['image', 'media', 'font', 'stylesheet'].includes(type)) {
      route.abort();
    } else {
      route.continue();
    }
  });

  try {
    console.log(`[fetch] Loading: ${url}`);
    const response = await page.goto(url, {
      waitUntil: 'networkidle',
      timeout: 30000,
    });

    // Check if the page was blocked (4xx/5xx)
    const status = response?.status();
    if (status && status >= 400) {
      throw new Error(`Page returned HTTP ${status} — the site may be blocking automated access`);
    }

    // Wait a bit more for dynamic content
    await page.waitForTimeout(2000);

    // Try to scroll a bit to trigger lazy-loaded content
    await page.evaluate(() => {
      window.scrollBy(0, 800);
    });
    await page.waitForTimeout(1000);

    // Get the full page HTML after JS has executed
    const html = await page.content();

    // Detect captcha/bot-blocker pages
    if (html.includes('captcha-delivery.com') || html.includes('data-cfasync') || html.length < 5000) {
      throw new Error('This site is protected by anti-bot measures and could not be read.');
    }

    return html;
  } catch (err) {
    console.error(`[fetch] Error loading ${url}:`, err.message);
    try {
      console.log(`[fetch] Retry with domcontentloaded: ${url}`);
      const retryResponse = await page.goto(url, {
        waitUntil: 'domcontentloaded',
        timeout: 30000,
      });
      await page.waitForTimeout(5000);
      const html = await page.content();

      const status = retryResponse?.status();
      if (status && status >= 400) {
        throw new Error(`Page returned HTTP ${status} — the site may be blocking automated access`);
      }
      if (html.includes('captcha-delivery.com') || html.includes('data-cfasync') || html.length < 5000) {
        throw new Error('This site is protected by anti-bot measures and could not be read.');
      }

      return html;
    } catch (retryErr) {
      throw new Error(`Failed to load page: ${retryErr.message}`);
    }
  } finally {
    await browser.close();
  }
}

// ---------- Content Extraction ----------

function extractContent(html, sourceUrl) {
  const doc = new JSDOM(html, {
    url: sourceUrl,
    contentType: 'text/html',
  });

  const document = doc.window.document;

  // Remove junk elements before extraction
  const junkSelectors = [
    'script', 'style', 'noscript', 'iframe', 'svg',
    'nav', 'header', 'footer', 'aside',
    '[role="navigation"]', '[role="banner"]', '[role="contentinfo"]',
    '.header', '.footer', '.nav', '.navigation', '.sidebar',
    '#header', '#footer', '#nav', '#navigation', '#sidebar',
    '.ad', '.ads', '.advertisement', '.banner-ad',
    '.comments', '.comment', '.comment-list', '#comments',
    '.share', '.sharing', '.social', '.social-share',
    '.cookie', '.cookies', '.cookie-notice', '.consent',
    '.popup', '.modal', '.overlay', '.lightbox',
    '.newsletter', '.subscribe', '.signup',
    '.related', '.recommended', '.suggestions',
  ];

  junkSelectors.forEach((sel) => {
    try {
      const els = document.querySelectorAll(sel);
      els.forEach((el) => el.remove());
    } catch (e) {
      // ignore invalid selectors
    }
  });

  // Use Mozilla Readability
  const reader = new Readability(doc.window.document);
  const article = reader.parse();

  if (!article) {
    const body = document.querySelector('body');
    if (body) {
      return {
        title: document.title || 'Untitled',
        content: body.innerHTML,
        excerpt: '',
        byline: '',
        siteName: '',
        length: body.textContent.length,
      };
    }
    throw new Error('Could not extract content from this page');
  }

  return {
    title: article.title || document.title,
    content: article.content,
    excerpt: article.excerpt || '',
    byline: article.byline || '',
    siteName: article.siteName || '',
    length: article.length,
    textContent: article.textContent || '',
  };
}

// ---------- Protected API Routes ----------
app.post('/api/fetch', async (req, res) => {
  const { url } = req.body;

  if (!url) {
    return res.status(400).json({ error: 'URL is required' });
  }

  let normalizedUrl;
  try {
    normalizedUrl = url.startsWith('http') ? url : `https://${url}`;
    new URL(normalizedUrl);
  } catch {
    return res.status(400).json({ error: 'Invalid URL format' });
  }

  // Check cache
  const cacheKey = crypto.createHash('md5').update(normalizedUrl).digest('hex');
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
    console.log(`[cache] HIT for ${normalizedUrl}`);
    return res.json(cached.data);
  }

  const tryFetch = async (targetUrl) => {
    console.log(`[api] Fetching: ${targetUrl}`);
    const html = await fetchPageContent(targetUrl);
    const article = extractContent(html, targetUrl);

    return {
      url: normalizedUrl,
      ...article,
      fetchedAt: new Date().toISOString(),
    };
  };

  try {
    const result = await tryFetch(normalizedUrl);

    if (result.content && result.content.length > 100) {
      cache.set(cacheKey, { data: result, timestamp: Date.now() });
      return res.json(result);
    }

    // Content too short — try archive.md fallback
    throw new Error('Content too short, trying archive.md fallback');
  } catch (err) {
    console.error(`[api] Direct fetch failed: ${err.message}`);

    // Try archive.md as fallback
    const archiveUrl = `https://archive.md/newest/${normalizedUrl}`;
    console.log(`[api] Fallback to archive.md: ${archiveUrl}`);

    try {
      const result = await tryFetch(archiveUrl);

      if (result.content && result.content.length > 100) {
        result.url = normalizedUrl; // Report original URL, not archive.md
        cache.set(cacheKey, { data: result, timestamp: Date.now() });
        return res.json(result);
      }

      throw new Error('archive.md returned empty content');
    } catch (fallbackErr) {
      console.error(`[api] Fallback also failed:`, fallbackErr.message);
      res.status(502).json({
        error: `Failed to fetch or parse the page: ${err.message.includes('blocking') || err.message.includes('anti-bot') ? err.message : 'Could not load this article from either the original source or archive.md.'}`,
      });
    }
  }
});

// ---------- Protected Frontend Routes ----------

app.get('/reader', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'reader.html'));
});

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ---------- Start ----------
app.listen(PORT, () => {
  console.log(`📖 tldr — Reading Mode Web App`);
  console.log(`   Server: http://localhost:${PORT}`);
  console.log(`   Reader: http://localhost:${PORT}/reader?url=<page-url>`);
  if (REQUIRE_AUTH) {
    console.log(`   🔒 Access restricted to: ${ALLOWED_EMAILS.join(', ')}`);
  } else {
    console.log(`   🌐 Open access (no ALLOWED_EMAILS configured)`);
  }
});
