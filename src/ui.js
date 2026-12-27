/* LootLens content script, part 2: drawer controls, results and offer cards. */
'use strict';

/* ------------------------------------------------------------------ */
/* Controls                                                            */
/* ------------------------------------------------------------------ */

function chipButton(label, active, onClick, extraClass) {
  return h('button', {
    type: 'button', class: 'll-chip' + (active ? ' is-active' : '') + (extraClass ? ' ' + extraClass : ''), 'aria-pressed': active ? 'true' : 'false', onClick: onClick,
  }, label);
}

function isDefaultFilters(filters, tab) {
  const d = defaultFilters(tab);
  return filters.q === '' && filters.mode === d.mode && filters.sort === 'profit' && filters.platforms.length === 0 &&
    filters.offerType === 'all' && !filters.boostOnly && String(filters.rank) === 'all' && filters.minProfit === '' && filters.minRoi === '' && filters.maxSpend === '' &&
    filters.minPayout === '' && !filters.onlyProfitable && !filters.savedOnly;
}

function resetFilters(tab) {
  state.filters[tab] = defaultFilters(tab);
  resetVisible();
  savePrefsSoon();
  if (tab === 'ascend') { syncNativePlatformState(); applyNativeAscend(); }
  renderAll();
}

function applyFilterInputsSoon() {
  clearTimeout(filterTimer);
  filterTimer = setTimeout(function () {
    if (!state.open) return;
    renderResults();
  }, 130);
}

function onChipFilterChanged(tab) {
  resetVisible();
  savePrefsSoon();
  if (tab === 'ascend') { syncNativePlatformState(); applyNativeAscend(); }
  if (state.open) { renderControls(); renderResults(); }
}

function renderControls() {
  if (!ui.controls) return;
  const tab = state.tab;
  const F = state.filters[tab];
  const isAscend = tab === 'ascend';
  ui.controls.replaceChildren();
  ui.searchInput = null;
  ui.searchClear = null;

  const searchInput = h('input', {
    type: 'search', class: 'll-search-input', placeholder: 'Search offers, providers or milestones…',
    'aria-label': 'Search offers, providers and milestones', autocomplete: 'off', spellcheck: 'false', value: F.q,
  });
  const clearBtn = h('button', {
    type: 'button', class: 'll-search-clear', 'aria-label': 'Clear search', title: 'Clear search', hidden: !F.q,
    onClick: function () {
      F.q = '';
      searchInput.value = '';
      clearBtn.hidden = true;
      searchInput.focus();
      resetVisible();
      savePrefsSoon();
      renderResults();
    },
  }, icon('close'));
  searchInput.addEventListener('input', function () {
    F.q = searchInput.value;
    clearBtn.hidden = !F.q;
    resetVisible();
    savePrefsSoon();
    applyFilterInputsSoon();
  });
  ui.searchInput = searchInput;
  ui.searchClear = clearBtn;

  const searchRow = h('div', { class: 'll-search-row' }, h('span', { class: 'll-search-icon' }, icon('search')), searchInput, clearBtn);

  const hint = h('div', { class: 'll-hint' },
    h('span', {}, 'Try:'),
    h('code', {}, 'profit>2'), h('code', {}, 'roi>50'), h('code', {}, 'spend<=5'), h('code', {}, 'platform:ios'), h('code', {}, '"any purchase"'), h('code', {}, '-android')
  );

  const modeSelect = h('select', { class: 'll-select', 'aria-label': 'Purchase milestone type' },
    Core.MODE_OPTIONS.map(function (m) {
      return h('option', { value: m, selected: F.mode === m }, Core.MODE_LABELS[m]);
    })
  );
  modeSelect.value = F.mode;
  modeSelect.addEventListener('change', function () {
    const prevMode = F.mode;
    F.mode = modeSelect.value;
    if (F.mode === 'any') {
      F.onlyProfitable = false;
      F.sort = 'payout';
    } else if (prevMode === 'any' && F.sort === 'payout') {
      F.sort = 'profit';
    }
    resetVisible();
    savePrefsSoon();
    renderControls();
    renderResults();
  });

  const sortSelect = h('select', { class: 'll-select', 'aria-label': 'Sort results' },
    Core.SORT_OPTIONS.map(function (s) {
      return h('option', { value: s, selected: F.sort === s }, Core.SORT_LABELS[s]);
    })
  );
  sortSelect.value = F.sort;
  sortSelect.addEventListener('change', function () {
    F.sort = sortSelect.value;
    resetVisible();
    savePrefsSoon();
    renderResults();
  });

  const selects = h('div', { class: 'll-field-grid' },
    h('label', { class: 'll-field' }, h('span', {}, 'Purchase milestone'), modeSelect),
    h('label', { class: 'll-field' }, h('span', {}, 'Sort by'), sortSelect)
  );

  const platformChips = h('div', { class: 'll-chips' },
    chipButton('All', F.platforms.length === 0, function () {
      state.filters[tab].platforms = [];
      onChipFilterChanged(tab);
    }),
    Core.PLATFORMS.map(function (p) {
      const active = F.platforms.indexOf(p) !== -1;
      return chipButton(Core.PLATFORM_LABELS[p], active, function () {
        const current = state.filters[tab];
        current.platforms = active
          ? current.platforms.filter(function (x) { return x !== p; })
          : current.platforms.concat([p]);
        onChipFilterChanged(tab);
      });
    })
  );
  const platformField = h('div', { class: 'll-field' },
    h('span', { class: 'll-field-title' }, 'Platform', h('em', {}, F.platforms.length > 1 ? 'match any selected' : 'optional')),
    platformChips
  );

  const offerTypeField = h('div', { class: 'll-field' },
    h('span', { class: 'll-field-title' }, 'Offer type', h('em', {}, 'hide casino and finance offers')),
    h('div', { class: 'll-chips' },
      chipButton('All offers', F.offerType !== 'games', function () {
        state.filters[tab].offerType = 'all';
        onChipFilterChanged(tab);
      }),
      chipButton('Games & apps', F.offerType === 'games', function () {
        state.filters[tab].offerType = 'games';
        onChipFilterChanged(tab);
      })
    )
  );

  const boostField = h('div', { class: 'll-field' },
    h('span', { class: 'll-field-title' }, 'Boost', h('em', {}, 'offers with a boosted payout')),
    h('div', { class: 'll-chips' },
      chipButton('All', !F.boostOnly, function () {
        state.filters[tab].boostOnly = false;
        onChipFilterChanged(tab);
      }),
      chipButton('Boosted only', !!F.boostOnly, function () {
        state.filters[tab].boostOnly = true;
        onChipFilterChanged(tab);
      })
    )
  );

  const fields = [searchRow, hint, selects, offerTypeField, boostField, platformField];

  if (isAscend) {
    const rankDefs = [['all', 'All ranks'], ['1', 'Gold'], ['2', 'Silver'], ['3', 'Bronze']];
    const rankChips = h('div', { class: 'll-chips' },
      rankDefs.map(function (def) {
        const active = String(F.rank) === def[0];
        return chipButton(def[1], active, function () {
          state.filters.ascend.rank = def[0];
          onChipFilterChanged('ascend');
        }, def[0] === '1' ? 'll-chip-gold' : def[0] === '2' ? 'll-chip-silver' : def[0] === '3' ? 'll-chip-bronze' : '');
      })
    );
    fields.push(h('div', { class: 'll-field' },
      h('span', { class: 'll-field-title' }, 'Ascend rank', h('em', {}, 'Gold pays $5, Silver $3, Bronze $1')),
      rankChips
    ));
  }

  const numDefs = [
    ['minProfit', 'Min profit', '$', '0.01', true],
    ['minRoi', 'Min ROI', '%', '1', true],
    ['maxSpend', 'Max spend', '$', '0.01', false],
    ['minPayout', 'Min payout', '$', '0.01', false],
  ];
  const numGrid = h('div', { class: 'll-num-grid' }, numDefs.map(function (def) {
    const key = def[0];
    const input = h('input', {
      type: 'number', class: 'll-input', inputmode: 'decimal', step: def[3], min: def[4] ? null : '0',
      placeholder: def[2] === '%' ? 'e.g. 50' : 'e.g. 2', value: F[key], 'aria-label': def[1],
    });
    input.value = F[key] === undefined || F[key] === null ? '' : F[key];
    input.addEventListener('input', function () {
      F[key] = input.value;
      resetVisible();
      savePrefsSoon();
      applyFilterInputsSoon();
    });
    return h('label', { class: 'll-field ll-num-field' }, h('span', {}, def[1]), h('div', { class: 'll-input-wrap' }, def[2] === '$' ? h('span', { class: 'll-input-prefix' }, '$') : null, input, def[2] === '%' ? h('span', { class: 'll-input-suffix' }, '%') : null));
  }));
  fields.push(numGrid);

  const profitableDisabled = F.mode === 'any';
  const profitableBox = h('input', { type: 'checkbox', class: 'll-checkbox' });
  profitableBox.checked = F.onlyProfitable && !profitableDisabled;
  profitableBox.disabled = profitableDisabled;
  profitableBox.addEventListener('change', function () {
    F.onlyProfitable = profitableBox.checked;
    resetVisible();
    savePrefsSoon();
    renderResults();
  });
  const savedBox = h('input', { type: 'checkbox', class: 'll-checkbox' });
  savedBox.checked = !!F.savedOnly;
  savedBox.addEventListener('change', function () {
    F.savedOnly = savedBox.checked;
    resetVisible();
    savePrefsSoon();
    renderResults();
  });
  const toggles = h('div', { class: 'll-toggles' },
    h('label', { class: 'll-check' + (profitableDisabled ? ' is-disabled' : ''), title: profitableDisabled ? 'Choose another milestone type to filter by profit.' : 'Only keep milestones where payout is higher than spend.' }, profitableBox, h('span', {}, 'Profitable only', profitableDisabled ? h('em', {}, 'not available for any-purchase milestones') : null)),
    h('label', { class: 'll-check' }, savedBox, h('span', {}, 'Saved only'))
  );
  fields.push(toggles);

  const resetBtn = h('button', { type: 'button', class: 'll-reset', disabled: isDefaultFilters(F, tab), onClick: function () { resetFilters(tab); } }, 'Reset filters');
  fields.push(h('div', { class: 'll-controls-foot' },
    h('span', { class: 'll-foot-text' }, isAscend ? 'Your platform filter also applies to the native Ascend grid.' : 'All sorting runs on your device.'),
    resetBtn
  ));

  appendChildren(ui.controls, fields);
}

/* ------------------------------------------------------------------ */
/* Results                                                             */
/* ------------------------------------------------------------------ */

function categoryTag(category, small) {
  return h('span', { class: 'll-tag ll-tag-' + category + (small ? ' ll-tag-small' : '') }, Core.CATEGORY_LABELS[category] || category);
}

function metric(label, value, tone, title) {
  return h('div', { class: 'll-metric' + (tone ? ' ll-tone-' + tone : ''), title: title || null },
    h('span', { class: 'll-metric-label' }, label),
    h('strong', { class: 'll-metric-value' }, value)
  );
}

function platChips(platforms) {
  return (platforms || []).filter(function (p) { return Core.PLATFORM_LABELS[p]; }).map(function (p) {
    return h('span', { class: 'll-mini-plat ll-mini-' + p }, Core.PLATFORM_LABELS[p]);
  });
}

function updateSaveButton(btn, isSaved) {
  btn.classList.toggle('is-saved', isSaved);
  btn.setAttribute('aria-pressed', isSaved ? 'true' : 'false');
  btn.replaceChildren(icon(isSaved ? 'starFill' : 'star'), h('span', {}, isSaved ? 'Saved' : 'Save'));
}

function toggleSaved(offerId) {
  if (state.saved.has(offerId)) state.saved.delete(offerId); else state.saved.add(offerId);
  saveKey(KEYS.saved, Array.from(state.saved));
  const isSaved = state.saved.has(offerId);
  const F = state.filters[state.tab];
  if (F.savedOnly) {
    renderResults();
    return;
  }
  if (!ui.results) return;
  const cards = ui.results.querySelectorAll('.ll-card');
  for (let i = 0; i < cards.length; i++) {
    if (cards[i].dataset.offerId === offerId) {
      const btn = cards[i].querySelector('.ll-save');
      if (btn) updateSaveButton(btn, isSaved);
    }
  }
}

function openOffer(offerId, tab) {
  const base = tab === 'ascend' ? '/rewards/ascend' : '/earn/all';
  closeDrawer();
  window.location.assign(base + '?&modal=offer_3&name=' + encodeURIComponent(offerId));
}

function milestoneSubLine(m) {
  if (m.spend !== null) {
    const qty = m.quantity > 1 ? ' (' + m.quantity + '×)' : '';
    return 'Spend ' + Core.fmtMoney(m.spend) + qty + ' · Pays ' + Core.fmtMoney(m.payout) + ' · ROI ' + Core.fmtRoi(m.roi);
  }
  return 'Spend not stated · Pays ' + Core.fmtMoney(m.payout);
}

function profitTone(m) {
  if (m.profit === null) return 'muted';
  return m.profit >= 0 ? 'good' : 'bad';
}

function renderMilestoneRow(m) {
  const tone = profitTone(m);
  return h('div', { class: 'll-ms-row' },
    h('div', { class: 'll-ms-main' },
      h('div', { class: 'll-ms-title' }, categoryTag(m.category, true), m.repeatable ? h('span', { class: 'll-tag ll-tag-repeat ll-tag-small' }, 'Repeatable') : null, h('span', { class: 'll-ms-name' }, m.name)),
      h('div', { class: 'll-ms-sub' }, milestoneSubLine(m))
    ),
    h('span', { class: 'll-ms-profit ll-tone-' + tone, title: m.profit === null ? 'Spend amount is not stated, so profit cannot be calculated.' : 'Profit = payout minus spend' }, m.profit === null ? '—' : Core.fmtSignedMoney(m.profit))
  );
}

function renderCard(row, tab, filters) {
  const offer = row.offer;
  const best = row.best;
  const saved = state.saved.has(offer.id);
  const expanded = state.expanded.has(offer.id);
  const isAscend = tab === 'ascend';

  const thumb = h('div', { class: 'll-offer-thumb' + (isAscend ? ' ll-thumb-rank-' + offer.tier : '') },
    h('span', { class: 'll-thumb-fallback', html: ICONS.logo })
  );
  if (offer.img) {
    const img = h('img', { class: 'll-offer-img', src: offer.img, alt: '', loading: 'lazy', decoding: 'async' });
    img.addEventListener('error', function () { img.remove(); });
    thumb.appendChild(img);
  }

  const metaBits = [];
  if (offer.provider) metaBits.push(h('span', { class: 'll-provider', title: 'Offer provider' }, offer.provider));
  platChips(offer.os).forEach(function (chip) { metaBits.push(chip); });
  if (Core.isBoostedOffer(offer)) {
    const boostLabel = offer.boostDisplay
      ? 'Boosted ' + offer.boostDisplay
      : (offer.maxBoost ? 'Boosted +' + Math.round(offer.maxBoost * 100) + '%' : 'Boosted');
    metaBits.push(h('span', { class: 'll-tag ll-tag-spend ll-tag-small', title: 'Gemsloot boosts this offer payout' }, boostLabel));
  }
  if (isAscend && offer.tier) {
    metaBits.push(h('span', { class: 'll-rank ll-rank-' + offer.tier }, Core.TIER_LABELS[offer.tier] + ' · $' + Core.TIER_BONUS[offer.tier] + ' bonus'));
  }
  const meta = h('div', { class: 'll-offer-meta' }, metaBits);

  const total = h('div', { class: 'll-offer-total' },
    h('span', { class: 'll-total-label' }, 'Offer total'),
    h('strong', { class: 'll-total-value' }, Core.fmtMoney(offer.totalPayout))
  );

  const card = h('article', { class: 'll-card', dataset: { offerId: offer.id } },
    h('div', { class: 'll-card-top' }, thumb, h('div', { class: 'll-offer-main' }, h('div', { class: 'll-offer-name', title: offer.name }, offer.name), meta), total)
  );

  if (best) {
    const metricNodes = [];
    if (best.spend !== null) {
      metricNodes.push(metric(best.quantity > 1 ? 'Spend (' + best.quantity + '×)' : 'Spend', Core.fmtMoney(best.spend), null, best.quantity > 1 ? 'Total for ' + best.quantity + ' purchases' : null));
      metricNodes.push(metric('Pays', Core.fmtMoney(best.payout)));
      metricNodes.push(metric('Profit', Core.fmtSignedMoney(best.profit), best.profit >= 0 ? 'good' : 'bad', 'Payout minus spend'));
      metricNodes.push(metric('ROI', Core.fmtRoi(best.roi), best.roi >= 0 ? 'good' : 'bad', 'Profit as a percent of spend'));
    } else {
      metricNodes.push(metric('Pays', Core.fmtMoney(best.payout)));
      metricNodes.push(metric('Spend', 'Not stated', 'muted'));
      metricNodes.push(metric('Profit', '—', 'muted'));
      metricNodes.push(metric('ROI', '—', 'muted'));
    }
    const bestBox = h('div', { class: 'll-best' },
      h('div', { class: 'll-best-top' }, categoryTag(best.category), best.repeatable ? h('span', { class: 'll-tag ll-tag-repeat' }, 'Repeatable') : null, h('span', { class: 'll-best-label' }, best.spend !== null ? 'Ranked by ' + Core.SORT_LABELS[filters.sort].toLowerCase() : (filters.sort === 'payout' ? 'Highest payout milestone' : 'Best matching milestone'))),
      h('p', { class: 'll-ms-name ll-best-name' }, best.name),
      h('div', { class: 'll-metrics' }, metricNodes),
      best.spend === null ? h('p', { class: 'll-best-note' }, 'No spend amount is stated, so profit and ROI cannot be calculated for this milestone.') : null
    );
    card.appendChild(bestBox);
  } else {
    card.appendChild(h('div', { class: 'll-no-purchase' }, h('span', { class: 'll-no-dot', html: ICONS.spark }), h('span', {}, 'No purchase milestone found in this offer.')));
  }

  if (row.milestones.length > 1) {
    const moreBtn = h('button', {
      type: 'button', class: 'll-more', 'aria-expanded': expanded ? 'true' : 'false',
      onClick: function () {
        if (state.expanded.has(offer.id)) state.expanded.delete(offer.id); else state.expanded.add(offer.id);
        pendingFocus = { offerId: offer.id, cls: 'll-more' };
        renderResults();
      },
    }, h('span', {}, expanded ? 'Hide milestone list' : 'Show all ' + row.milestones.length + ' purchase milestones'), h('span', { class: 'll-more-chevron' + (expanded ? ' is-open' : ''), html: ICONS.chevron }));
    card.appendChild(h('div', { class: 'll-more-row' },
      moreBtn,
      h('span', { class: 'll-more-count' }, row.milestones.length + ' milestone' + (row.milestones.length === 1 ? '' : 's'))
    ));
    if (expanded) {
      card.appendChild(h('div', { class: 'll-ms-list' }, row.milestones.map(renderMilestoneRow)));
    }
  }

  const saveBtn = h('button', { type: 'button', class: 'll-btn ll-save', 'aria-pressed': saved ? 'true' : 'false', onClick: function () { toggleSaved(offer.id); } });
  updateSaveButton(saveBtn, saved);
  const openBtn = h('button', { type: 'button', class: 'll-btn ll-open', onClick: function () { openOffer(offer.id, tab); } }, h('span', {}, 'Open offer'), icon('arrow'));

  card.appendChild(h('div', { class: 'll-card-actions' },
    h('span', { class: 'll-actions-left' }, saveBtn),
    h('span', { class: 'll-actions-right' }, openBtn)
  ));

  return card;
}

function renderEmpty() {
  const F = state.filters[state.tab];
  return h('div', { class: 'll-empty' },
    h('div', { class: 'll-empty-icon', html: ICONS.search }),
    h('strong', {}, 'No offers match these filters'),
    h('p', {}, F.savedOnly ? 'Try turning off “Saved only”, or save offers with the star first.' : 'Try a different platform, raise the spend limit, or reset your filters.'),
    h('button', { type: 'button', class: 'll-btn ll-btn-primary', onClick: function () { resetFilters(state.tab); } }, 'Reset filters')
  );
}

function renderResults() {
  if (!ui.results) return;
  const tab = state.tab;
  const source = sourceFor(tab);
  const resetBtn = ui.controls ? ui.controls.querySelector('.ll-reset') : null;
  if (resetBtn) resetBtn.disabled = isDefaultFilters(state.filters[tab], tab);
  if (!source.offers.length) {
    ui.results.replaceChildren();
    ui.summary.replaceChildren();
    return;
  }
  const F = state.filters[tab];
  const selection = Core.selectOffers(source.offers, F, state.saved);
  const total = selection.rows.length;
  const shown = Math.min(total, state.visibleCount);

  const left = h('span', { class: 'll-summary-left' },
    total ? (total.toLocaleString('en-US') + ' offer' + (total === 1 ? '' : 's') + ' · ' + selection.matchedMilestones.toLocaleString('en-US') + ' milestone' + (selection.matchedMilestones === 1 ? '' : 's')) : 'No matching offers'
  );
  const right = h('span', { class: 'll-summary-right' }, total > shown ? 'Showing ' + shown + ' of ' + total : 'Sorted by ' + Core.SORT_LABELS[F.sort].toLowerCase());
  ui.summary.replaceChildren(left, right);

  const fragment = document.createDocumentFragment();
  if (!total) {
    fragment.appendChild(renderEmpty());
  } else {
    const slice = selection.rows.slice(0, shown);
    for (let i = 0; i < slice.length; i++) fragment.appendChild(renderCard(slice[i], tab, F));
    if (total > shown) {
      const remaining = total - shown;
      fragment.appendChild(h('button', {
        type: 'button', class: 'll-load-more',
        onClick: function () { state.visibleCount += RESET_VISIBLE; renderResults(); },
      }, 'Show ' + Math.min(RESET_VISIBLE, remaining) + ' more offer' + (Math.min(RESET_VISIBLE, remaining) === 1 ? '' : 's') + ' (' + remaining + ' left)'));
    }
  }
  ui.results.replaceChildren(fragment);

  if (pendingFocus) {
    const targetId = pendingFocus.offerId;
    const cls = pendingFocus.cls;
    pendingFocus = null;
    const cards = ui.results.querySelectorAll('.ll-card');
    for (let i = 0; i < cards.length; i++) {
      if (cards[i].dataset.offerId === targetId) {
        const el = cards[i].querySelector('.' + cls);
        if (el) { try { el.focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
        break;
      }
    }
  }
}

function renderTabs() {
  ui.tabButtons.forEach(function (btn) {
    const active = btn.dataset.tab === state.tab;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
    btn.tabIndex = active ? 0 : -1;
  });
  if (ui.ctxLabel) ui.ctxLabel.textContent = state.tab === 'ascend' ? 'Ascend offers' : 'Offer catalog';
}

function renderAll() {
  if (!ui.drawer) return;
  renderTabs();
  renderBanner();
  if (sourceFor(state.tab).offers.length) {
    renderControls();
    renderResults();
  } else {
    ui.controls.replaceChildren();
    ui.summary.replaceChildren();
    ui.results.replaceChildren();
  }
}
