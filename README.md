# tldr — Clean Reading Mode for Any Web Article

A self-hosted web app that strips away clutter, ads, and paywalls to deliver a clean, distraction-free reading experience. Powered by Mozilla Readability with automatic archive.md fallback for blocked articles.

## Features

- **One-click reading** — Paste any URL, get a clean article view
- **Reader-first design** — Typography, spacing, and dark mode tuned for long-form reading
- **Font switching** — Serif (Literata), Sans-serif (Inter), and Monospace (JetBrains Mono)
- **Reading history** — Articles are saved locally in IndexedDB; instant load from cache on revisit
- **Background refresh** — When loading from cache, the app silently fetches the latest version
- **Paywall bypass** — Automatically falls back to archive.md for sites that block automated access (NYT, Bloomberg, etc.)
- **Theme toggle** — Light / dark mode with persistent preference
- **Google OAuth** — Optional authentication with email allowlist

## How It Works

```
You paste a URL
       │
       ▼
  ┌────────────────┐     ┌──────────────────┐
  │  Express server │────▶│  Playwright      │
  │  (server.js)    │     │  (headless       │
  │                 │◀────│   Chromium)      │
  └────────────────┘     └──────────────────┘
       │                       │
       │                       ▼
       │               Raw page HTML
       │                       │
       ▼                       ▼
  ┌────────────────┐     ┌──────────────────┐
  │  Mozilla        │     │  Archive.md      │
  │  Readability    │     │  (fallback if    │
  │  (JS DOM)       │     │   blocked)       │
  └────────────────┘     └──────────────────┘
       │
       ▼
  ┌────────────────┐
  │  Clean article  │────▶ Sent to browser
  │  JSON           │     + saved in
  └────────────────┘     IndexedDB history
```

1. **Server (`server.js`)** receives the URL via `POST /api/fetch`
2. **Playwright** loads the page in a headless Chromium instance, waits for JS to execute, and returns the raw HTML
3. **Mozilla Readability** parses the HTML and extracts the article content, title, byline, etc.
4. If the page returns **HTTP 4xx/5xx** or a **captcha challenge** (DataDome, Cloudflare, etc.), the server retries via `archive.md/newest/<url>` which serves a clean archived snapshot
5. The cleaned article is returned as JSON and rendered in the browser with proper typography
6. Articles are **cached in IndexedDB** — revisiting a history item loads instantly from cache while refreshing in the background

## Quick Start

### 1. Install

```bash
git clone <repo-url> tldr
cd tldr
npm install
npx playwright install chromium
```

### 2. Configure

```bash
cp .env.example .env
```

Edit `.env`:

| Variable | Required | Description |
|---|---|---|
| `PORT` | No | Server port (default: `3099`) |
| `GOOGLE_CLIENT_ID` | No | Google OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | No | Google OAuth client secret |
| `SESSION_SECRET` | No | Session encryption key |
| `ALLOWED_EMAILS` | No | Comma-separated email allowlist |

> When no OAuth credentials are configured, the app runs in **open access mode** — no login required.

### 3. Run

```bash
npm start
```

Open **http://localhost:3099** in your browser.

## Usage

- **Landing page** — Paste a URL and click *Read*, or click a history item
- **Reader page** — `/reader?url=<encoded-url>` — clean reading view with controls
- **Controls** — Theme toggle (🌙), font toggle, history (🕐), open original, back to home
- **History** — Articles are automatically saved. Click any item to reload, or delete individual entries

## Project Structure

```
├── server.js          # Express server + Playwright fetch + Readability extraction
├── public/
│   ├── app.js         # Client-side logic: IndexedDB, rendering, caching, state management
│   ├── index.html     # Landing page with URL input and history list
│   ├── reader.html    # Reader page with article view and controls
│   └── style.css      # Full design system with light/dark themes
├── .env.example       # Environment variable template
├── package.json
└── README.md
```

## Tech Stack

| Layer | Technology |
|---|---|
| **Server** | Node.js, Express 5 |
| **Browser engine** | Playwright (headless Chromium) |
| **Content extraction** | Mozilla Readability, JSDOM |
| **Fallback source** | archive.md |
| **Client storage** | IndexedDB (via IndexedDB API) |
| **Auth (optional)** | Passport.js + Google OAuth 2.0 |
| **Styling** | Custom CSS with CSS variables |

## License

ISC
