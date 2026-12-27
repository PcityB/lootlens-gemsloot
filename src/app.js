/* LootLens content script, part 1: shared state, API scanning, cache and drawer shell. */
'use strict';

const Core = globalThis.LootLensCore;
if (!Core) throw new Error('LootLens: src/core.js must load first.');
const CACHE_TTL = 6 * 60 * 60 * 1000;
const RESET_VISIBLE = 40;
const PAGE_SIZE = 30;
const KEYS = {
  catalog: 'll_catalog_v4',
  ascend: 'll_ascend_v4',
  saved: 'll_saved_v1',
  prefs: 'll_prefs_v2',
};
const DEFAULT_MODES = { offers: 'purchase', ascend: 'all' };
const ROOT_ID = 'lootlens-root';
const BAR_ID = 'lootlens-ascend-bar';

const ICONS = {
  logo: '<svg viewBox="0 0 32 32" aria-hidden="true" focusable="false"><defs><linearGradient id="llLogoGrad" x1="4" y1="2" x2="28" y2="30" gradientUnits="userSpaceOnUse"><stop stop-color="#A291FF"/><stop offset="1" stop-color="#34D8C8"/></linearGradient></defs><rect x="1" y="1" width="30" height="30" rx="9" fill="#121421"/><path d="M16 5.5 23.5 11.5 21.2 24.5H10.8L8.5 11.5 16 5.5Z" fill="url(#llLogoGrad)"/><path d="M8.5 11.5h15M13.2 11.5 16 24.5l2.8-13M16 5.5l-2.8 6 2.8 13 2.8-13-2.8-6Z" fill="none" stroke="rgba(18,20,33,.42)" stroke-width="1" stroke-linejoin="round"/><circle cx="24" cy="8" r="4.2" fill="#FFCF5C" stroke="#121421" stroke-width="1.5"/><path d="m22.2 8 1.2 1.2 2.4-2.5" stroke="#121421" stroke-width="1.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  search: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.2 4.2"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  refresh: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 0 0-14.7-3.8L4 9M4 4v5h5M4 13a8 8 0 0 0 14.7 3.8L20 15m0 5v-5h-5"/></svg>',
  star: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="m12 3.6 2.6 5.3 5.9.8-4.3 4.2 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8L12 3.6Z"/></svg>',
  starFill: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="m12 3.6 2.6 5.3 5.9.8-4.3 4.2 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8L12 3.6Z"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7M8 7h9v9"/></svg>',
  chevron: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>',
  offers: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M4 12h10M4 17h7"/><circle cx="18" cy="16" r="3"/><path d="m20.2 18.2 1.8 1.8"/></svg>',
  ascend: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m4 16 5-5 4 3 7-8"/><path d="M15 6h5v5"/></svg>',
  spark: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="currentColor"><path d="M12 2.5 14.2 9l6.3 2.2-6.3 2.2L12 19.8l-2.2-6.4L3.5 11.2 9.8 9 12 2.5ZM19.5 16.5l.8 2.1 2.2.8-2.2.8-.8 2.1-.8-2.1-2.2-.8 2.2-.8.8-2.1Z"/></svg>',
};

const state = {
  ready: false,
  route: null,
  tab: 'offers',
  open: false,
  modalOpen: false,
  catalog: { status: 'idle', offers: [], ts: 0, totalListed: 0, failed: 0, error: '', progress: null, cancel: false, stale: false },
  ascend: { status: 'idle', offers: [], ts: 0, totalListed: 0, failed: 0, error: '', progress: null, cancel: false, stale: false },
  filters: { offers: defaultFilters('offers'), ascend: defaultFilters('ascend') },
  saved: new Set(),
  expanded: new Set(),
  visibleCount: RESET_VISIBLE,
};

const ui = {
  host: null, shadow: null, root: null, launcher: null, drawer: null, tabs: [], tabButtons: [],
  banner: null, controls: null, summary: null, results: null, ctxLabel: null, body: null,
  searchInput: null, searchClear: null,
};
const barUi = { host: null, shadow: null, root: null, sig: '', count: 0, total: 0 };
let pendingFocus = null;
let prefsTimer = 0;
let filterTimer = 0;
let bannerTimer = 0;
let ascendSyncScheduled = false;
let routeObserver = null;
let observedRoutes = null;
let ascendIndex = null;
let ascendIndexSig = '';

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

function h(tag, props, ...children) {
  const node = document.createElement(tag);
  if (props) {
    Object.keys(props).forEach(function (key) {
      const value = props[key];
      if (value === undefined || value === null || value === false) return;
      if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = value;
      else if (key === 'html') node.innerHTML = value;
      else if (key === 'dataset') Object.assign(node.dataset, value);
      else if (key === 'style' && typeof value === 'object') Object.assign(node.style, value);
      else if (key.slice(0, 2) === 'on' && typeof value === 'function') node.addEventListener(key.slice(2).toLowerCase(), value);
      else if (value === true) node.setAttribute(key, '');
      else node.setAttribute(key, String(value));
    });
  }
  appendChildren(node, children);
  return node;
}

function appendChildren(node, children) {
  children.forEach(function (child) {
    if (child === null || child === undefined || child === false) return;
    if (Array.isArray(child)) { appendChildren(node, child); return; }
    node.appendChild(child instanceof Node ? child : document.createTextNode(String(child)));
  });
}

function icon(name) {
  const span = document.createElement('span');
  span.className = 'll-ic';
  span.innerHTML = ICONS[name] || '';
  return span;
}

function cssUrl() {
  try {
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL) return chrome.runtime.getURL('content.css');
  } catch (err) { /* ignore */ }
  return '/content.css';
}

function attachStyles(shadow) {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = cssUrl();
  shadow.appendChild(link);
}

function sleep(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }

function debounce(fn, ms) {
  let timer = 0;
  return function () {
    const args = arguments;
    clearTimeout(timer);
    timer = setTimeout(function () { fn.apply(null, args); }, ms);
  };
}

function storageOk() {
  try { return typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local; } catch (err) { return false; }
}

async function loadKey(key) {
  try {
    if (storageOk()) {
      const result = await chrome.storage.local.get(key);
      return result ? result[key] : undefined;
    }
    const raw = localStorage.getItem('lootlens:' + key);
    return raw ? JSON.parse(raw) : undefined;
  } catch (err) {
    return undefined;
  }
}

async function saveKey(key, value) {
  try {
    if (storageOk()) { const obj = {}; obj[key] = value; await chrome.storage.local.set(obj); return true; }
    localStorage.setItem('lootlens:' + key, JSON.stringify(value));
    return true;
  } catch (err) {
    return false;
  }
}

function defaultFilters(tab) {
  return {
    q: '',
    mode: DEFAULT_MODES[tab] || 'purchase',
    sort: 'profit',
    platforms: [],
    offerType: 'all',
    boostOnly: false,
    rank: 'all',
    minProfit: '',
    minRoi: '',
    maxSpend: '',
    minPayout: '',
    onlyProfitable: false,
    savedOnly: false,
  };
}

function sanitizeFilters(raw, tab) {
  const f = defaultFilters(tab);
  if (!raw || typeof raw !== 'object') return f;
  if (typeof raw.q === 'string') f.q = raw.q.slice(0, 300);
  if (Core.MODE_OPTIONS.indexOf(raw.mode) !== -1) f.mode = raw.mode;
  if (Core.SORT_OPTIONS.indexOf(raw.sort) !== -1) f.sort = raw.sort;
  if (Array.isArray(raw.platforms)) f.platforms = Core.PLATFORMS.filter(function (p) { return raw.platforms.indexOf(p) !== -1; });
  if (raw.offerType === 'games' || raw.offerType === 'all') f.offerType = raw.offerType;
  f.boostOnly = !!raw.boostOnly;
  if (raw.rank === 'all' || raw.rank === '1' || raw.rank === '2' || raw.rank === '3' || raw.rank === 1 || raw.rank === 2 || raw.rank === 3) f.rank = String(raw.rank);
  ['minProfit', 'minRoi', 'maxSpend', 'minPayout'].forEach(function (key) {
    if (raw[key] !== undefined && raw[key] !== null) f[key] = String(raw[key]).slice(0, 20);
  });
  f.onlyProfitable = !!raw.onlyProfitable;
  f.savedOnly = !!raw.savedOnly;
  if (f.mode === 'any') f.onlyProfitable = false;
  return f;
}

function resetVisible() { state.visibleCount = RESET_VISIBLE; }

function savePrefsSoon() {
  clearTimeout(prefsTimer);
  prefsTimer = setTimeout(function () {
    saveKey(KEYS.prefs, { offers: state.filters.offers, ascend: state.filters.ascend });
  }, 250);
}

function getRouteInfo() {
  const pathname = (location.pathname || '/').replace(/\/+$/, '') || '/';
  const supported = pathname === '/' || pathname === '/lobby' || pathname.indexOf('/earn') === 0 || pathname.indexOf('/rewards') === 0;
  const ascend = pathname === '/rewards/ascend';
  return { pathname: pathname, supported: supported, ascend: ascend };
}

function isModalOpen() {
  try { return new URLSearchParams(location.search).get('modal') !== null; } catch (err) { return false; }
}

function timeAgo(ts) {
  if (!ts) return 'not yet updated';
  const sec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (sec < 45) return 'just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return min + 'm ago';
  const hours = Math.floor(min / 60);
  if (hours < 24) return hours + 'h ago';
  return Math.floor(hours / 24) + 'd ago';
}

function ageMs(ts) { return ts ? Date.now() - ts : Infinity; }

function countPurchaseOffers(offers) {
  let n = 0;
  for (let i = 0; i < offers.length; i++) if (offers[i].hasPurchase) n++;
  return n;
}

function humanError(err) {
  const message = String((err && err.message) || err || '').trim();
  if (/unauthorized|forbidden/i.test(message)) return 'Gemsloot says you are not signed in. Sign in and retry.';
  if (/abort|timeout|timed out/i.test(message)) return 'Gemsloot took too long to answer. Check your connection and retry.';
  if (/failed to fetch|networkerror|load failed/i.test(message)) return 'Could not reach Gemsloot. Check your connection and retry.';
  return message || 'Something went wrong. Please retry.';
}

/* ------------------------------------------------------------------ */
/* API access                                                          */
/* ------------------------------------------------------------------ */

async function apiRequest(path, options) {
  const opts = options || {};
  const controller = new AbortController();
  const timer = setTimeout(function () { controller.abort(); }, opts.timeout || 25000);
  try {
    const headers = { Accept: 'application/json' };
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch('/_api/' + path, {
      method: opts.body !== undefined ? 'POST' : 'GET',
      credentials: 'include',
      headers: headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: controller.signal,
    });
    const text = await response.text();
    let data;
    try { data = text ? JSON.parse(text) : null; } catch (err) { throw new Error('Gemsloot returned an unexpected response.'); }
    if (!response.ok) throw new Error((data && data.err) || ('Gemsloot returned HTTP ' + response.status));
    if (data && data.err) throw new Error(data.err);
    return data;
  } finally {
    clearTimeout(timer);
  }
}

async function withRetry(fn, tries) {
  let lastError;
  const attempts = tries || 3;
  for (let i = 0; i < attempts; i++) {
    try { return await fn(); } catch (err) {
      lastError = err;
      if (/unauthorized|forbidden/i.test(String(err && err.message))) break;
      if (i < attempts - 1) await sleep(350 * (i + 1));
    }
  }
  throw lastError;
}

async function fetchCatalogPage(page) {
  const data = await apiRequest('offer/list', {
    body: { search: [], filter: 'epc', categorie: 'all', os: [], page: page, provider: [] },
  });
  // Gemsloot wraps the list as { offers: [...] } (older builds returned a bare array).
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.offers)) return data.offers;
  return null;
}

function fetchAscendPage(page) {
  return apiRequest('cpi_rewards/init/all/' + page);
}

function fetchOfferDetail(id) {
  return apiRequest('offer/get_offer/' + encodeURIComponent(id));
}

/* ------------------------------------------------------------------ */
/* Catalog scanning                                                    */
/* ------------------------------------------------------------------ */

function sourceFor(tab) { return tab === 'ascend' ? state.ascend : state.catalog; }

function renderBannerThrottled() {
  if (bannerTimer) return;
  bannerTimer = setTimeout(function () {
    bannerTimer = 0;
    if (state.open) renderBanner();
  }, 80);
}

async function listAllPages(fetchPage, onProgress, isCancelled) {
  const listed = [];
  const seen = new Set();
  let page = 0;
  let done = false;
  while (!done) {
    if (isCancelled()) throw { cancelled: true };
    const pages = [];
    for (let i = 0; i < 8; i++) pages.push(page + i);
    const results = await Promise.all(pages.map(function (p) { return withRetry(function () { return fetchPage(p); }, 2); }));
    for (let i = 0; i < results.length; i++) {
      const arr = results[i];
      if (!Array.isArray(arr)) throw new Error('The offer list is not available. Sign in to Gemsloot and retry.');
      for (let j = 0; j < arr.length; j++) {
        const item = arr[j];
        if (item && item.id && !seen.has(item.id)) { seen.add(item.id); listed.push(item); }
      }
      if (arr.length < PAGE_SIZE) { done = true; break; }
    }
    page += 8;
    onProgress({ phase: 'list', pages: page, offers: listed.length, done: 0, total: listed.length, failed: 0 });
    if (page > 600) break;
  }
  return listed;
}

async function scanCatalog() {
  const source = state.catalog;
  if (source.status === 'scanning') return;
  source.status = 'scanning';
  source.error = '';
  source.cancel = false;
  source.progress = { phase: 'list', pages: 0, offers: 0, done: 0, total: 0, failed: 0 };
  if (state.open) renderBanner();

  try {
    const listed = await listAllPages(fetchCatalogPage, function (p) { source.progress = p; renderBannerThrottled(); }, function () { return source.cancel; });
    if (!listed.length) throw new Error('No offers returned. Sign in to Gemsloot and retry.');
    source.progress = { phase: 'details', pages: Math.max(1, Math.ceil(listed.length / PAGE_SIZE)), offers: listed.length, done: 0, total: listed.length, failed: 0 };
    renderBannerThrottled();

    const normalized = new Array(listed.length);
    let next = 0;
    let done = 0;
    let failed = 0;
    const worker = async function () {
      while (!source.cancel) {
        const index = next++;
        if (index >= listed.length) return;
        const meta = listed[index];
        try {
          const detail = await withRetry(function () { return fetchOfferDetail(meta.id); }, 3);
          const offer = Core.normalizeOffer(detail, meta);
          if (offer.id) normalized[index] = offer; else failed++;
        } catch (err) { failed++; }
        done++;
        source.progress.done = done;
        source.progress.failed = failed;
        renderBannerThrottled();
      }
    };
    await Promise.all(Array.from({ length: 12 }, worker));
    if (source.cancel) throw { cancelled: true };

    const offers = normalized.filter(Boolean);
    if (!offers.length) throw new Error('Could not load offer details. Check your connection and retry.');

    source.offers = offers;
    source.ts = Date.now();
    source.totalListed = listed.length;
    source.failed = failed;
    source.status = 'ready';
    source.stale = false;
    source.progress = null;
    await saveKey(KEYS.catalog, { ts: source.ts, offers: offers, totalListed: listed.length, failed: failed });
    if (state.open) renderAll();
  } catch (err) {
    const hadOffers = source.offers.length > 0;
    source.progress = null;
    if (err && err.cancelled) {
      source.status = hadOffers ? 'ready' : 'idle';
      source.error = 'Scan cancelled.';
    } else {
      source.status = hadOffers ? 'ready' : 'error';
      source.error = humanError(err);
    }
    if (state.open) renderAll();
  }
}

async function scanAscend() {
  const source = state.ascend;
  if (source.status === 'scanning') return;
  source.status = 'scanning';
  source.error = '';
  source.cancel = false;
  source.progress = { phase: 'list', pages: 0, offers: 0, done: 0, total: 0, failed: 0 };
  if (state.open) renderBanner();

  try {
    const listed = await listAllPages(fetchAscendPage, function (p) { source.progress = p; renderBannerThrottled(); }, function () { return source.cancel; });
    if (!listed.length) throw new Error('No Ascend offers returned.');
    source.progress = { phase: 'details', pages: Math.max(1, Math.ceil(listed.length / PAGE_SIZE)), offers: listed.length, done: 0, total: listed.length, failed: 0 };
    renderBannerThrottled();

    const normalized = new Array(listed.length);
    let next = 0;
    let done = 0;
    let failed = 0;
    const worker = async function () {
      while (!source.cancel) {
        const index = next++;
        if (index >= listed.length) return;
        const meta = listed[index];
        try {
          const detail = await withRetry(function () { return fetchOfferDetail(meta.id); }, 3);
          const offer = Core.normalizeOffer(detail, meta);
          if (offer.id) normalized[index] = offer; else failed++;
        } catch (err) { failed++; }
        done++;
        source.progress.done = done;
        source.progress.failed = failed;
        renderBannerThrottled();
      }
    };
    await Promise.all(Array.from({ length: 12 }, worker));
    if (source.cancel) throw { cancelled: true };

    const offers = normalized.filter(Boolean);
    if (!offers.length) throw new Error('Could not load Ascend offer details. Retry in a moment.');

    source.offers = offers;
    source.ts = Date.now();
    source.totalListed = listed.length;
    source.failed = failed;
    source.status = 'ready';
    source.stale = false;
    source.progress = null;
    ascendIndex = null;
    await saveKey(KEYS.ascend, { ts: source.ts, offers: offers, totalListed: listed.length, failed: failed });
    if (state.open) renderAll();
    if (state.route && state.route.ascend) { ensureAscendBar(); applyNativeAscend(); }
  } catch (err) {
    const hadOffers = source.offers.length > 0;
    source.progress = null;
    if (err && err.cancelled) {
      source.status = hadOffers ? 'ready' : 'idle';
      source.error = 'Scan cancelled.';
    } else {
      source.status = hadOffers ? 'ready' : 'error';
      source.error = humanError(err);
    }
    if (state.open) renderAll();
  }
}

function cancelScan(tab) {
  const source = sourceFor(tab);
  if (source.status === 'scanning') source.cancel = true;
}

function ensureData(tab) {
  const source = sourceFor(tab);
  if (tab === 'offers') {
    if (source.status === 'idle') scanCatalog();
    return;
  }
  if (source.status === 'idle' || (source.status === 'ready' && ageMs(source.ts) > CACHE_TTL)) scanAscend();
}

/* ------------------------------------------------------------------ */
/* Root UI shell                                                       */
/* ------------------------------------------------------------------ */

function buildRoot() {
  const old = document.getElementById(ROOT_ID);
  if (old) old.remove();
  const host = document.createElement('div');
  host.id = ROOT_ID;
  const shadow = host.attachShadow({ mode: 'open' });
  attachStyles(shadow);

  const launcher = h('button', {
    type: 'button', class: 'll-launcher', 'aria-label': 'Open LootLens offer finder', 'aria-expanded': 'false',
    onClick: function () { openDrawer(); },
  }, h('span', { class: 'll-launcher-logo', html: ICONS.logo }), h('span', { class: 'll-launcher-text' }, 'LootLens'), h('span', { class: 'll-launcher-pill' }, 'IAP'));

  const ctxLabel = h('span', { class: 'll-ctx-label' }, 'Offer catalog');
  const closeBtn = h('button', { type: 'button', class: 'll-icon-btn', 'aria-label': 'Close LootLens', title: 'Close (Esc)', onClick: closeDrawer }, icon('close'));
  const header = h('header', { class: 'll-header' },
    h('div', { class: 'll-brand' },
      h('div', { class: 'll-brand-logo', html: ICONS.logo }),
      h('div', { class: 'll-brand-text' }, h('strong', {}, 'LootLens'), ctxLabel)
    ),
    h('div', { class: 'll-header-actions' }, closeBtn)
  );

  const tabDefs = [
    { id: 'offers', label: 'Offers', icon: 'offers' },
    { id: 'ascend', label: 'Ascend', icon: 'ascend' },
  ];
  const tabButtons = tabDefs.map(function (def) {
    const btn = h('button', {
      type: 'button', class: 'll-tab', role: 'tab', 'data-tab': def.id, 'aria-selected': 'false',
      onClick: function () { switchTab(def.id); },
    }, icon(def.icon), h('span', {}, def.label));
    return btn;
  });
  const tabs = h('nav', { class: 'll-tabs', role: 'tablist', 'aria-label': 'LootLens data source' }, tabButtons);

  const banner = h('div', { class: 'll-banner' });
  const controls = h('div', { class: 'll-controls' });
  const summary = h('div', { class: 'll-summary', 'aria-live': 'polite' });
  const results = h('div', { class: 'll-results' });
  const body = h('div', { class: 'll-body' }, banner, controls, summary, results);
  const drawer = h('aside', { class: 'll-drawer', role: 'dialog', 'aria-label': 'LootLens offer finder', hidden: true }, header, tabs, body);
  const root = h('div', { class: 'll-root' }, launcher, drawer);

  shadow.appendChild(root);
  document.documentElement.appendChild(host);

  ui.host = host;
  ui.shadow = shadow;
  ui.root = root;
  ui.launcher = launcher;
  ui.drawer = drawer;
  ui.tabs = tabs;
  ui.tabButtons = tabButtons;
  ui.ctxLabel = ctxLabel;
  ui.banner = banner;
  ui.controls = controls;
  ui.summary = summary;
  ui.results = results;
  ui.body = body;
  ui.searchInput = null;
  ui.searchClear = null;
}

function updateRootVisibility() {
  if (!ui.host) return;
  const route = state.route || getRouteInfo();
  const visible = !!(route.supported && !state.modalOpen);
  ui.host.hidden = !visible;
  ui.host.style.display = visible ? '' : 'none';
  if (!visible) {
    const bar = document.getElementById(BAR_ID);
    if (bar) bar.style.display = 'none';
  }
}

function openDrawer(preferredTab) {
  if (!state.route || !state.route.supported || state.modalOpen) return;
  const nextTab = preferredTab || (state.route.ascend ? 'ascend' : 'offers');
  state.tab = nextTab;
  state.open = true;
  resetVisible();
  ui.drawer.hidden = false;
  ui.root.classList.add('ll-is-open');
  ui.launcher.setAttribute('aria-expanded', 'true');
  renderAll();
  ensureData(state.tab);
  if (window.innerWidth > 700) {
    requestAnimationFrame(function () {
      if (state.open && ui.searchInput) ui.searchInput.focus({ preventScroll: true });
    });
  }
}

function closeDrawer() {
  if (!ui.drawer) return;
  state.open = false;
  ui.drawer.hidden = true;
  if (ui.root) ui.root.classList.remove('ll-is-open');
  if (ui.launcher) ui.launcher.setAttribute('aria-expanded', 'false');
  if (state.route && state.route.supported && !state.modalOpen && ui.launcher) {
    try { ui.launcher.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
  }
}

function switchTab(tab) {
  if (tab !== 'offers' && tab !== 'ascend') return;
  if (state.tab === tab) return;
  state.tab = tab;
  resetVisible();
  savePrefsSoon();
  renderAll();
  ensureData(tab);
  if (window.innerWidth > 700) {
    requestAnimationFrame(function () {
      if (state.open && ui.searchInput) ui.searchInput.focus({ preventScroll: true });
    });
  }
}

/* ------------------------------------------------------------------ */
/* Banner                                                              */
/* ------------------------------------------------------------------ */

function bannerButton(label, className, onClick) {
  return h('button', { type: 'button', class: 'll-btn ' + (className || ''), onClick: onClick }, label);
}

function renderBanner() {
  if (!ui.banner) return;
  const tab = state.tab;
  const source = sourceFor(tab);
  const isAscend = tab === 'ascend';
  const hasData = source.offers.length > 0;
  const scanning = source.status === 'scanning';
  const fragment = [];

  ui.controls.hidden = !hasData;
  ui.summary.hidden = !hasData;
  ui.results.hidden = !hasData;

  if (scanning) {
    const p = source.progress || { phase: 'list', offers: 0, done: 0, total: 0, failed: 0 };
    const isDetails = p.phase === 'details';
    const title = isDetails
      ? (isAscend ? 'Analyzing Ascend offers' : 'Analyzing offer details')
      : (isAscend ? 'Loading Ascend offers' : 'Listing offers');
    const detailText = isDetails
      ? p.done + ' / ' + p.total + ' checked' + (p.failed ? ' · ' + p.failed + ' skipped' : '')
      : p.offers + ' offers found';
    const progress = h('div', { class: 'll-progress' + (isDetails ? '' : ' is-indeterminate') },
      h('div', { class: 'll-progress-bar', style: isDetails ? { width: Math.max(3, Math.round((p.done / Math.max(1, p.total)) * 100)) + '%' } : null })
    );
    fragment.push(h('section', { class: 'll-scanning', 'aria-label': 'Scan progress' },
      h('div', { class: 'll-scanning-head' }, h('span', { class: 'll-spinner', 'aria-hidden': 'true' }), h('strong', {}, title), h('span', { class: 'll-scanning-count' }, detailText)),
      progress,
      h('div', { class: 'll-scanning-foot' },
        h('span', {}, hasData ? 'Showing the previous results until the scan finishes.' : 'Keep this tab open. This usually takes about 15 seconds.'),
        bannerButton('Cancel', 'll-btn-quiet ll-btn-small', function () { cancelScan(tab); })
      )
    ));
    ui.banner.replaceChildren.apply(ui.banner, fragment);
    return;
  }

  if (!hasData) {
    if (source.status === 'error') {
      fragment.push(h('section', { class: 'll-intro ll-intro-error' },
        h('div', { class: 'll-intro-icon', html: ICONS.search }),
        h('strong', {}, isAscend ? 'Could not load Ascend offers' : 'Could not load the catalog'),
        h('p', {}, source.error || 'Please retry.'),
        bannerButton('Retry scan', 'll-btn-primary', function () { if (tab === 'ascend') scanAscend(); else scanCatalog(); })
      ));
    } else {
      fragment.push(h('section', { class: 'll-intro' },
        h('div', { class: 'll-intro-icon', html: ICONS.spark }),
        h('strong', {}, isAscend ? 'See every Ascend offer, by platform' : 'Find the best cash-back milestones'),
        h('p', {}, isAscend
          ? 'Load all Ascend offers, filter them by platform and rank, and see which ones hide a profitable purchase milestone.'
          : 'Scan the Gemsloot catalog once. LootLens reads every offer\'s steps, finds purchase milestones, and ranks them by profit.'),
        bannerButton(isAscend ? 'Load Ascend offers' : 'Scan all offers', 'll-btn-primary', function () { if (tab === 'ascend') scanAscend(); else scanCatalog(); })
      ));
    }
    ui.banner.replaceChildren.apply(ui.banner, fragment);
    return;
  }

  // Has data and is not scanning: source status line + rescan.
  const stale = ageMs(source.ts) > CACHE_TTL;
  const purchaseOffers = countPurchaseOffers(source.offers);
  const stats = isAscend
    ? source.offers.length + ' Ascend offers · ' + purchaseOffers + ' with purchase data'
    : source.offers.length.toLocaleString('en-US') + ' offers · ' + purchaseOffers.toLocaleString('en-US') + ' with purchase milestones';
  fragment.push(h('section', { class: 'll-source' + (stale ? ' is-stale' : '') },
    h('div', { class: 'll-source-text' },
      h('strong', {}, stats),
      h('span', {}, 'Updated ' + timeAgo(source.ts) + (stale ? ' · rescan for fresh payouts' : '') + (source.failed ? ' · ' + source.failed + ' details skipped' : ''))
    ),
    bannerButton('Rescan', 'll-btn-quiet ll-btn-small', function () { if (tab === 'ascend') scanAscend(); else scanCatalog(); })
  ));
  if (source.error && source.status !== 'scanning') {
    fragment.push(h('div', { class: 'll-banner-note' }, source.error));
  }
  ui.banner.replaceChildren.apply(ui.banner, fragment);
}
