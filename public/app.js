// ===== Frontend Logic for tldr Reader Mode =====

// IndexedDB Database Setup for History Storage
const DB_NAME = 'tldr-history';
const STORE_NAME = 'articles';
let db = null;

function initDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      db = request.result;
      resolve(db);
    };
    
    request.onupgradeneeded = (event) => {
      const database = event.target.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        const store = database.createObjectStore(STORE_NAME, {
          keyPath: 'id',
          autoIncrement: true
        });
        store.createIndex('url', 'url', { unique: false });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
    };
  });
}

// ----- IndexedDB helper functions -----

async function saveToHistory(article) {
  if (!db) await initDatabase();
  
  return new Promise((resolve, reject) => {
    const transaction = db.transaction([STORE_NAME], 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    const index = store.index('url');

    // Remove any existing records with this URL before inserting
    const existingRequest = index.getAllKeys(article.url);

    existingRequest.onsuccess = () => {
      const keys = existingRequest.result;

      const doPut = () => {
        const putRequest = store.put({
          url: article.url,
          title: article.title,
          excerpt: article.excerpt,
          content: article.content,
          byline: article.byline,
          siteName: article.siteName,
          length: article.length,
          createdAt: new Date().toISOString(),
        });
        putRequest.onsuccess = () => resolve();
        putRequest.onerror = reject;
      };

      if (keys.length === 0) {
        doPut();
      } else {
        let remaining = keys.length;
        keys.forEach(key => {
          const del = store.delete(key);
          del.onsuccess = () => {
            remaining--;
            if (remaining === 0) doPut();
          };
          del.onerror = reject;
        });
      }
    };

    existingRequest.onerror = reject;
  });
}

async function loadHistory() {
  if (!db) await initDatabase();
  
  return new Promise((resolve, reject) => {
    const transaction = db.transaction([STORE_NAME], 'readonly');
    const store = transaction.objectStore(STORE_NAME);
    const index = store.index('createdAt');
    const request = index.openCursor(null, 'prev');
    const results = [];
    
    request.onsuccess = () => {
      let cursor = request.result;
      if (cursor) {
        results.push(cursor.value); // Already newest-first via 'prev' direction
        cursor.continue();
      } else {
        resolve(results);
      }
    };
    request.onerror = reject;
  });
}

async function getHistoryItem(url) {
  if (!db) await initDatabase();
  
  return new Promise((resolve, reject) => {
    const transaction = db.transaction([STORE_NAME], 'readonly');
    const store = transaction.objectStore(STORE_NAME);
    const index = store.index('url');
    const request = index.get(url);
    
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = reject;
  });
}


async function deleteHistoryItem(url) {
  if (!db) await initDatabase();
  
  return new Promise((resolve, reject) => {
    const transaction = db.transaction([STORE_NAME], 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    const index = store.index('url');

    // Look up the auto-increment key(s) for this URL, then delete by key
    const getRequest = index.getAllKeys(url);

    getRequest.onsuccess = () => {
      const keys = getRequest.result;
      if (keys.length === 0) {
        resolve();
        return;
      }
      let remaining = keys.length;
      keys.forEach(key => {
        const del = store.delete(key);
        del.onsuccess = () => {
          remaining--;
          if (remaining === 0) resolve();
        };
        del.onerror = reject;
      });
    };

    getRequest.onerror = reject;
  });
}

async function clearHistory() {
  if (!db) await initDatabase();
  
  return new Promise((resolve, reject) => {
    const transaction = db.transaction([STORE_NAME], 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    store.clear();
    
    transaction.oncomplete = () => resolve();
    transaction.onerror = reject;
  });
}

// ----- Utility functions -----

function escapeHtml(text) {
  if (!text) return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function formatDate(dateStr) {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  const now = new Date();
  const diff = now - date;
  
  // Less than a minute
  if (diff < 60000) return 'Just now';
  // Less than an hour
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
  // Less than a day
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
  // Less than a week
  if (diff < 604800000) return `${Math.floor(diff / 86400000)}d ago`;
  // Format date
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
}

// ----- Article fetching -----

async function fetchArticle(url) {
  const res = await fetch('/api/fetch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });
  
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || 'Failed to fetch article');
  }
  
  return res.json();
}

async function loadArticle(url) {
  // Reader page state management
  const loadingState = document.getElementById('loading-state');
  const errorState = document.getElementById('error-state');
  const errorMsg = document.getElementById('error-message');
  const retryBtn = document.getElementById('retry-btn');
  const articleContainer = document.getElementById('article-container');
  const articleEl = document.getElementById('article');

  // Hide all states
  [loadingState, errorState, articleContainer].forEach(el => el?.classList.add('hidden'));

  // Try loading from IndexedDB cache first (instant render)
  try {
    const cached = await getHistoryItem(url);
    if (cached) {
      renderArticle(cached, articleEl);
      articleContainer?.classList.remove('hidden');
      // Background refresh: fetch fresh content and update
      fetchArticle(url)
        .then(fresh => {
          renderArticle(fresh, articleEl);
          saveToHistory(fresh);
        })
        .catch(() => {
          // Keep cached version on background error — silent
        });
      return;
    }
  } catch (err) {
    console.warn('Cache lookup failed:', err);
  }

  // Not cached — show loading and fetch from server
  loadingState?.classList.remove('hidden');

  try {
    const article = await fetchArticle(url);
    renderArticle(article, articleEl);
    loadingState?.classList.add('hidden');
    articleContainer?.classList.remove('hidden');
    saveToHistory(article);
  } catch (err) {
    console.error('Failed to load article:', err);
    loadingState?.classList.add('hidden');
    if (errorMsg) errorMsg.textContent = err.message;
    errorState?.classList.remove('hidden');
    if (retryBtn) retryBtn.onclick = () => loadArticle(url);
  }
}

// ----- Rendering -----

function renderArticle(article, container) {
  if (!container) return;
  
  const html = `
    <article class="reader-article">
      <header class="article-header">
        <h1 class="article-title">${escapeHtml(article.title)}</h1>
        ${article.byline ? `<p class="article-byline">${escapeHtml(article.byline)}</p>` : ''}
        <div class="article-meta">
          ${article.siteName ? `<span class="article-site">${escapeHtml(article.siteName)}</span>` : ''}
          ${article.length ? `<span class="article-length">${article.length} characters</span>` : ''}
          <span class="article-date">Updated ${formatDate(article.fetchedAt || article.createdAt)}</span>
        </div>
      </header>
      <div class="article-body">
        ${article.content || '<p>No content available.</p>'}
      </div>
    </article>
  `;
  
  container.innerHTML = html;
}

function renderHistoryList(historyItems, container) {
  if (!container) return;
  
  if (!historyItems || historyItems.length === 0) {
    container.innerHTML = '<li class="empty-state">No articles in history yet. Articles you read will automatically be saved here.</li>';
    return;
  }
  
  const list = document.createElement('ul');
  list.className = 'history-list';
  
  historyItems.forEach(item => {
    const li = document.createElement('li');
    li.className = 'history-item';
    li.dataset.url = item.url;
    
    const title = item.title || 'Untitled';
    const excerpt = item.excerpt || '';
    
    li.innerHTML = `
      <div class="history-content">
        <h4 class="history-title">${escapeHtml(title)}</h4>
        ${excerpt ? `<p class="history-excerpt">${escapeHtml(excerpt.substring(0, 120))}</p>` : ''}
        <span class="history-date">${formatDate(item.createdAt)}</span>
      </div>
      <button class="delete-btn" title="Remove from history">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 18 9 18 9 12 13 18 17 18"/><line x1="10" y1="9" x2="10" y2="9"/><line x1="14" y1="9" x2="14" y2="9"/></svg>
      </button>
    `;
    
    li.addEventListener('click', async () => {
      window.location.href = `/reader?url=${encodeURIComponent(item.url)}`;
    });
    
    li.querySelector('.delete-btn').addEventListener('click', async (e) => {
      e.stopPropagation();
      if (confirm('Remove this article from history?')) {
        await deleteHistoryItem(item.url);
        renderHistoryList(await loadHistory(), container);
      }
    });
    
    list.appendChild(li);
  });
  
  container.innerHTML = '';
  container.appendChild(list);
}

// ----- History Modal -----

function showHistoryModal() {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  
  const modal = document.createElement('div');
  modal.className = 'modal history-modal';
  
  modal.innerHTML = `
    <div class="modal-header">
      <h2>Reading History</h2>
      <button class="modal-close-btn" title="Close">&times;</button>
    </div>
    <div class="modal-body">
      <ul id="history-list-container" class="history-list">
        <li class="empty-state">Loading...</li>
      </ul>
    </div>
    <div class="modal-footer">
      <button id="clear-history-btn" class="btn btn-danger">Clear All History</button>
    </div>
  `;
  
  overlay.appendChild(modal);
  document.body.appendChild(overlay);
  
  // Show overlay with animation
  requestAnimationFrame(() => {
    overlay.classList.add('visible');
  });
  
  // Load history
  const container = modal.querySelector('#history-list-container');
  if (container) {
    loadHistory()
      .then((items) => {
        renderHistoryList(items, container);
      })
      .catch((err) => {
        console.error('Failed to load history:', err);
        container.innerHTML = '<li class="empty-state">Failed to load history.</li>';
      });
  }
  
  // Close handlers
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) {
      overlay.classList.remove('visible');
      setTimeout(() => overlay.remove(), 200);
    }
  });
  
  modal.querySelector('.modal-close-btn').addEventListener('click', () => {
    overlay.classList.remove('visible');
    setTimeout(() => overlay.remove(), 200);
  });
  
  const clearBtn = modal.querySelector('#clear-history-btn');
  if (clearBtn) {
    clearBtn.addEventListener('click', async () => {
      if (confirm('Clear all reading history?')) {
        await clearHistory();
        container.innerHTML = '<li class="empty-state">No articles in history yet.</li>';
      }
    });
  }
}

// ----- Theme Toggle -----

function toggleTheme() {
  const isDark = document.body.classList.toggle('dark-mode');
  localStorage.setItem('theme', isDark ? 'dark' : 'light');
}

function initTheme() {
  const saved = localStorage.getItem('theme');
  if (saved === 'dark') {
    document.body.classList.add('dark-mode');
  }
}

// ----- Font Toggle -----

const FONTS = ['literata', 'sans-serif', 'serif'];
let fontIndex = 0;

function toggleFont() {
  fontIndex = (fontIndex + 1) % FONTS.length;
  document.body.dataset.font = FONTS[fontIndex];
  localStorage.setItem('font', FONTS[fontIndex]);
}

function initFont() {
  const saved = localStorage.getItem('font');
  if (saved) {
    fontIndex = FONTS.indexOf(saved);
    if (fontIndex !== -1) {
      document.body.dataset.font = saved;
    }
  }
}

// ----- URL Input Handling -----

function getUrlFromInput() {
  const input = document.getElementById('url-input') || document.getElementById('url-input-small');
  return input ? input.value.trim() : '';
}

// ----- Init Functions -----

async function initReader() {
  if (!db) await initDatabase();
  
  initTheme();
  initFont();
  
  // Get URL from query params
  const params = new URLSearchParams(window.location.search);
  const url = params.get('url');
  
  if (url) {
    loadArticle(url);
  }
  
  // Small form handler
  const smallForm = document.getElementById('url-form-small');
  if (smallForm) {
    smallForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = document.getElementById('url-input-small');
      if (input && input.value.trim()) {
        window.location.href = `/reader?url=${encodeURIComponent(input.value.trim())}`;
      }
    });
  }
  
  // Theme toggle
  const themeToggle = document.getElementById('theme-toggle');
  if (themeToggle) {
    themeToggle.addEventListener('click', toggleTheme);
  }
  
  // Font toggle
  const fontToggle = document.getElementById('font-toggle');
  if (fontToggle) {
    fontToggle.addEventListener('click', toggleFont);
  }
  
  // History button
  const historyBtn = document.getElementById('history-btn');
  if (historyBtn) {
    historyBtn.addEventListener('click', showHistoryModal);
  }
}

async function initLanding() {
  if (!db) await initDatabase();
  
  initTheme();
  initFont();
  
  // Load history
  const historyList = document.getElementById('history-list');
  if (historyList) {
    try {
      const items = await loadHistory();
      renderHistoryList(items, historyList);
    } catch (err) {
      console.error('Failed to load history:', err);
      historyList.innerHTML = '<li class="empty-state">Failed to load history.</li>';
    }
  }
  
  // Main form handler
  const form = document.getElementById('url-form');
  if (form) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = document.getElementById('url-input');
      if (input && input.value.trim()) {
        window.location.href = `/reader?url=${encodeURIComponent(input.value.trim())}`;
      }
    });
  }
  
}

// ----- Page Init -----

const path = window.location.pathname;
if (path === '/reader' || path === '/reader.html') {
  initReader();
} else {
  initLanding();
}
