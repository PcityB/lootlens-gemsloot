/* LootLens content script, part 3: native Ascend grid integration, routing and init. */
'use strict';

/* ------------------------------------------------------------------ */
/* Native Ascend grid integration                                      */
/* ------------------------------------------------------------------ */

function nameKey(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function offerKey(name, points) {
  return nameKey(name) + '|' + (Number(points) || 0).toFixed(2);
}

function getAscendIndex() {
  const offers = state.ascend.offers || [];
  const sig = offers.length + ':' + (state.ascend.ts || 0);
  if (ascendIndex && ascendIndexSig === sig) return ascendIndex;
  const byKey = new Map();
  const byName = new Map();
  offers.forEach(function (offer) {
    byKey.set(offerKey(offer.name, offer.listPoints), offer);
    const key = nameKey(offer.name);
    if (!byName.has(key)) byName.set(key, []);
    byName.get(key).push(offer);
  });
  ascendIndex = { byKey: byKey, byName: byName };
  ascendIndexSig = sig;
  return ascendIndex;
}

function findAscendGrid() {
  const grids = document.querySelectorAll('.routes .cont .grid');
  if (grids.length) return grids[0];
  return null;
}

function ensureAscendBar() {
  if (!state.route || !state.route.ascend || state.modalOpen) {
    if (barUi.host) barUi.host.style.display = 'none';
    return;
  }
  const grid = findAscendGrid();
  if (!grid) return;
  // The grid's parent (.cont) also holds the hero and rank tabs. Put the bar
  // directly above the grid, not beside its container.
  const container = grid.parentElement;
  if (!container) return;

  if (!barUi.host) {
    const old = document.getElementById(BAR_ID);
    if (old) old.remove();
    const host = document.createElement('div');
    host.id = BAR_ID;
    const shadow = host.attachShadow({ mode: 'open' });
    attachStyles(shadow);
    const root = h('div', { class: 'll-bar' });
    shadow.appendChild(root);
    barUi.host = host;
    barUi.shadow = shadow;
    barUi.root = root;
    barUi.sig = '';
  }
  if (barUi.host.parentElement !== container || barUi.host.nextElementSibling !== grid) {
    container.insertBefore(barUi.host, grid);
  }
  barUi.host.style.display = 'block';
  barUi.host.hidden = false;
  renderAscendBar();
}

function setNativePlatformFromBar(platform) {
  const F = state.filters.ascend;
  if (platform === 'all') F.platforms = [];
  else if (F.platforms.indexOf(platform) !== -1) F.platforms = F.platforms.filter(function (p) { return p !== platform; });
  else F.platforms = F.platforms.concat([platform]);
  resetVisible();
  savePrefsSoon();
  applyNativeAscend();
  if (state.open && state.tab === 'ascend') { renderControls(); renderResults(); }
  else if (state.open && state.tab === 'offers' && state.route.ascend) {
    // The native bar only changes the Ascend filter; the Offers tab is independent.
  }
}

function setNativeOfferTypeFromBar(value) {
  const F = state.filters.ascend;
  F.offerType = value === 'games' ? 'games' : 'all';
  resetVisible();
  savePrefsSoon();
  applyNativeAscend();
  if (state.open && state.tab === 'ascend') { renderControls(); renderResults(); }
}

function setNativeBoostFromBar(value) {
  const F = state.filters.ascend;
  F.boostOnly = !!value;
  resetVisible();
  savePrefsSoon();
  applyNativeAscend();
  if (state.open && state.tab === 'ascend') { renderControls(); renderResults(); }
}

function renderAscendBar() {
  if (!barUi.root) return;
  const F = state.filters.ascend;
  const activeFilter = F.platforms.length > 0 || String(F.rank) !== 'all' || F.offerType === 'games' || !!F.boostOnly;
  const sig = JSON.stringify([F.platforms, F.rank, F.offerType, !!F.boostOnly, barUi.count, barUi.total, state.modalOpen]);
  if (sig === barUi.sig) return;
  barUi.sig = sig;

  const chips = h('div', { class: 'll-bar-chips' },
    chipButton('All', F.platforms.length === 0, function () { setNativePlatformFromBar('all'); }, 'll-bar-chip'),
    Core.PLATFORMS.map(function (p) {
      const active = F.platforms.indexOf(p) !== -1;
      return chipButton(Core.PLATFORM_LABELS[p], active, function () { setNativePlatformFromBar(p); }, 'll-bar-chip');
    })
  );
  const typeChips = h('div', { class: 'll-bar-chips' },
    chipButton('All offers', F.offerType !== 'games', function () { setNativeOfferTypeFromBar('all'); }, 'll-bar-chip'),
    chipButton('Games & apps', F.offerType === 'games', function () { setNativeOfferTypeFromBar('games'); }, 'll-bar-chip')
  );
  const boostChips = h('div', { class: 'll-bar-chips' },
    chipButton('All', !F.boostOnly, function () { setNativeBoostFromBar(false); }, 'll-bar-chip'),
    chipButton('Boosted only', !!F.boostOnly, function () { setNativeBoostFromBar(true); }, 'll-bar-chip')
  );

  const countLabel = !barUi.total
    ? 'No loaded cards'
    : activeFilter
      ? barUi.count + ' of ' + barUi.total + ' loaded match'
      : barUi.total + ' loaded';
  const statusTitle = activeFilter && barUi.total && barUi.count === 0
    ? 'No loaded card matches. Scroll down to load more Ascend offers, or open LootLens for the full list.'
    : 'Only loaded Ascend cards are filtered. Open LootLens to see every Ascend offer.';

  barUi.root.replaceChildren(
    h('div', { class: 'll-bar-main' },
      h('span', { class: 'll-bar-label' }, 'Ascend platform'),
      chips,
      h('span', { class: 'll-bar-label' }, 'Offer type'),
      typeChips,
      h('span', { class: 'll-bar-label' }, 'Boost'),
      boostChips
    ),
    h('div', { class: 'll-bar-side' },
      h('span', { class: 'll-bar-status' + (activeFilter && barUi.total && barUi.count === 0 ? ' is-zero' : ''), title: statusTitle }, countLabel),
      h('button', { type: 'button', class: 'll-bar-open', onClick: function () { openDrawer('ascend'); } }, h('span', { class: 'll-bar-open-logo', html: ICONS.logo }), 'Open LootLens')
    )
  );
}

function nativeCardInfo(wrap, index) {
  const openBtn = wrap.querySelector('button.open');
  const nameEl = wrap.querySelector('.name');
  const name = ((openBtn && openBtn.getAttribute('aria-label')) || (nameEl && nameEl.textContent) || '').trim();
  const btn = wrap.querySelector('.btn');
  const btnText = (btn ? btn.innerText : wrap.innerText) || '';
  const priceMatch = btnText.replace(/,/g, '').match(/\$(\d+(?:\.\d+)?)/);
  const price = priceMatch ? Core.round2(Number(priceMatch[1])) : 0;

  const platforms = [];
  wrap.querySelectorAll('.btn .global__devices span[aria-label]').forEach(function (node) {
    const p = (node.getAttribute('aria-label') || '').toLowerCase();
    if (Core.PLATFORMS.indexOf(p) !== -1 && platforms.indexOf(p) === -1) platforms.push(p);
  });

  let tier = 0;
  const tierEl = wrap.querySelector('.tier_icon');
  if (tierEl) {
    const match = String(tierEl.className).match(/ascend_t([123])/);
    if (match) tier = Number(match[1]);
  }

  let matched = index.byKey.get(offerKey(name, price)) || null;
  if (!matched) {
    const list = index.byName.get(nameKey(name));
    if (list && list.length === 1) matched = list[0];
    else if (list && list.length > 1) {
      const candidates = list.filter(function (offer) {
        return Math.abs(offer.listPoints - price) <= 0.02 || (offer.os.length > 0 && platforms.length > 0 && offer.os.some(function (p) { return platforms.indexOf(p) !== -1; }));
      });
      if (candidates.length === 1) matched = candidates[0];
    }
  }
  if (matched && Array.isArray(matched.os)) {
    matched.os.forEach(function (p) {
      if (Core.PLATFORMS.indexOf(p) !== -1 && platforms.indexOf(p) === -1) platforms.push(p);
    });
  }

  return { wrap: wrap, name: name, price: price, platforms: platforms, tier: tier, matched: matched };
}

function applyNativeAscend() {
  if (!state.route || !state.route.ascend) return;
  const grid = findAscendGrid();
  if (!grid) return;
  const F = state.filters.ascend;
  const wanted = Core.PLATFORMS.filter(function (p) { return F.platforms.indexOf(p) !== -1; });
  const rank = String(F.rank) === 'all' ? 0 : Number(F.rank);
  const gamesOnly = F.offerType === 'games';
  const boostOnly = !!F.boostOnly;
  const index = getAscendIndex();
  const wraps = grid.querySelectorAll('.wrap');
  let total = 0;
  let shown = 0;

  for (let i = 0; i < wraps.length; i++) {
    const wrap = wraps[i];
    total++;
    const info = nativeCardInfo(wrap, index);
    const platformOk = wanted.length === 0 || info.platforms.some(function (p) { return wanted.indexOf(p) !== -1; });
    const rankOk = rank === 0 || info.tier === rank;
    const kindOk = !gamesOnly || (info.matched ? Core.offerKind(info.matched) : Core.classifyOfferKind({ name: info.name })) === 'app';
    const boostOk = !boostOnly || !!(info.matched && Core.isBoostedOffer(info.matched));
    const hide = !(platformOk && rankOk && kindOk && boostOk);
    const cell = wrap.parentElement && wrap.parentElement.parentElement === grid ? wrap.parentElement : wrap;

    if (hide) {
      if (cell.getAttribute('data-lootlens-hidden') !== 'true') cell.setAttribute('data-lootlens-hidden', 'true');
    } else {
      if (cell.hasAttribute('data-lootlens-hidden')) cell.removeAttribute('data-lootlens-hidden');
      shown++;
    }

    const badge = info.matched ? Core.badgeForOffer(info.matched) : null;
    let badgeEl = wrap.querySelector(':scope > .ll-native-badge');
    if (badge) {
      if (!badgeEl) {
        badgeEl = document.createElement('span');
        badgeEl.className = 'll-native-badge ll-badge-' + badge.kind;
        wrap.appendChild(badgeEl);
      }
      const cls = 'll-native-badge ll-badge-' + badge.kind;
      if (badgeEl.className !== cls) badgeEl.className = cls;
      if (badgeEl.textContent !== badge.text) badgeEl.textContent = badge.text;
      if (badgeEl.title !== badge.title) badgeEl.title = badge.title;
    } else if (badgeEl) {
      badgeEl.remove();
    }
  }

  barUi.count = shown;
  barUi.total = total;
  renderAscendBar();
}

function syncNativePlatformState() {
  if (state.route && state.route.ascend) applyNativeAscend();
}

function scheduleAscendSync() {
  if (ascendSyncScheduled) return;
  ascendSyncScheduled = true;
  requestAnimationFrame(function () {
    ascendSyncScheduled = false;
    if (!state.route || !state.route.ascend) return;
    ensureAscendBar();
    applyNativeAscend();
  });
}

function attachRouteObserver() {
  const routes = document.querySelector('.routes');
  if (routes === observedRoutes) return;
  if (routeObserver) { routeObserver.disconnect(); routeObserver = null; }
  observedRoutes = routes;
  if (!routes) return;
  routeObserver = new MutationObserver(function () {
    if (state.route && state.route.ascend) scheduleAscendSync();
  });
  routeObserver.observe(routes, { childList: true, subtree: true });
}

/* ------------------------------------------------------------------ */
/* Route and init                                                      */
/* ------------------------------------------------------------------ */

function syncPage() {
  if (!state.ready) return;
  attachRouteObserver();
  const route = getRouteInfo();
  if (!state.route || route.pathname !== state.route.pathname) {
    const wasAscend = !!(state.route && state.route.ascend);
    state.route = route;
    attachRouteObserver();
    if (route.ascend) {
      state.tab = 'ascend';
      ensureData('ascend');
    } else if (wasAscend) {
      state.tab = 'offers';
    }
    if (!route.supported && state.open) closeDrawer();
    updateRootVisibility();
    if (state.open) renderAll();
  }
  const modal = isModalOpen();
  if (modal !== state.modalOpen) {
    state.modalOpen = modal;
    if (modal && state.open) closeDrawer();
    updateRootVisibility();
  }
  if (state.route.ascend) {
    ensureAscendBar();
    applyNativeAscend();
  } else if (barUi.host) {
    barUi.host.style.display = 'none';
  }
}

function handleStorageChange() {
  if (!state.ready || !state.route || !state.route.supported || state.modalOpen) return;
  if (state.open) closeDrawer(); else openDrawer();
}

async function init() {
  // Remove leftovers from an earlier content-script instance (extension reloads).
  const staleRoot = document.getElementById(ROOT_ID);
  if (staleRoot) staleRoot.remove();
  const staleBar = document.getElementById(BAR_ID);
  if (staleBar) staleBar.remove();

  const loaded = await Promise.all([loadKey(KEYS.catalog), loadKey(KEYS.ascend), loadKey(KEYS.saved), loadKey(KEYS.prefs)]);
  const catalog = loaded[0];
  const ascend = loaded[1];
  const saved = loaded[2];
  const prefs = loaded[3];

  if (catalog && Array.isArray(catalog.offers) && catalog.offers.length) {
    state.catalog.offers = catalog.offers;
    state.catalog.ts = Number(catalog.ts) || 0;
    state.catalog.totalListed = Number(catalog.totalListed) || catalog.offers.length;
    state.catalog.failed = Number(catalog.failed) || 0;
    state.catalog.status = 'ready';
    state.catalog.stale = ageMs(state.catalog.ts) > CACHE_TTL;
  }
  if (ascend && Array.isArray(ascend.offers) && ascend.offers.length) {
    state.ascend.offers = ascend.offers;
    state.ascend.ts = Number(ascend.ts) || 0;
    state.ascend.totalListed = Number(ascend.totalListed) || ascend.offers.length;
    state.ascend.failed = Number(ascend.failed) || 0;
    state.ascend.status = 'ready';
    state.ascend.stale = ageMs(state.ascend.ts) > CACHE_TTL;
  }
  if (Array.isArray(saved)) state.saved = new Set(saved.filter(function (x) { return typeof x === 'string'; }));
  if (prefs && typeof prefs === 'object') {
    state.filters.offers = sanitizeFilters(prefs.offers, 'offers');
    state.filters.ascend = sanitizeFilters(prefs.ascend, 'ascend');
  }

  state.route = getRouteInfo();
  state.tab = state.route.ascend ? 'ascend' : 'offers';
  state.modalOpen = isModalOpen();
  state.ready = true;

  buildRoot();
  attachRouteObserver();
  updateRootVisibility();
  syncPage();

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && state.open) {
      event.stopPropagation();
      closeDrawer();
    }
  }, true);
  window.addEventListener('popstate', syncPage);
  setInterval(function () {
    try { syncPage(); } catch (err) { /* keep the page usable */ }
  }, 600);

  // The small Ascend dataset also powers profit badges on the native cards.
  if (state.route.ascend) ensureData('ascend');

  try {
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
      chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
        if (message && message.type === 'LOOTLENS_TOGGLE') {
          handleStorageChange();
          sendResponse({ ok: true, open: state.open });
        }
        return false;
      });
    }
  } catch (err) { /* extension context can be gone after a reload */ }
}


if (!globalThis.__lootLensLoaded) {
  globalThis.__lootLensLoaded = true;
  init();
}
