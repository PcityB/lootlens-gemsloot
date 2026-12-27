/*
 * LootLens core: pure offer analysis, filtering and sorting.
 * Shared by the content script and the Node test suite.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.LootLensCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const PLATFORMS = ['android', 'ios', 'windows', 'mac'];
  const PLATFORM_LABELS = {
    android: 'Android',
    ios: 'iOS',
    windows: 'Windows',
    mac: 'Mac',
  };
  const TIER_LABELS = { 1: 'Gold', 2: 'Silver', 3: 'Bronze' };
  const TIER_BONUS = { 1: 5, 2: 3, 3: 1 };
  const CATEGORY_LABELS = {
    any: 'Any purchase',
    spend: 'Stated spend',
    unknown: 'Spend not stated',
  };
  const MODE_LABELS = {
    all: 'All offers',
    purchase: 'All purchase milestones',
    any: "'Make any purchase' milestones",
    spend: 'Milestones with a price',
    unknown: 'Milestones with no price',
  };
  const SORT_LABELS = {
    profit: 'Best profit',
    payout: 'Highest payout',
    roi: 'Best ROI',
    spend: 'Lowest spend',
    name: 'Offer name A-Z',
  };
  const SORT_OPTIONS = ['profit', 'payout', 'roi', 'spend', 'name'];
  const MODE_OPTIONS = ['all', 'purchase', 'any', 'spend', 'unknown'];
  const CATEGORY_SEARCH_TEXT = {
    any: 'make any purchase no minimum',
    spend: 'stated spend priced',
    unknown: 'spend not stated unknown price',
  };
  const OFFER_TYPES = ['all', 'games'];
  const OFFER_TYPE_LABELS = { all: 'All offers', games: 'Games & apps' };
  const CASINO_CATEGORY_KEYS = ['casino', 'sweepstake', 'sweepstakes'];
  const FINANCE_CATEGORY_KEYS = ['save', 'finance'];
  const CASINO_TEXT_RE = /\b(?:casinos?|slots?|social casino|sweepstakes?|wagers?|wagering|wager it|poker|bingo|sportsbook|sports betting|betting|bookmaker|lottery|jackpots?|real money|win real|real cash|cash games?|free spins?|sc spins?|gold coin packages?|coin packages?)\b/i;
  const FINANCE_TEXT_RE = /\b(?:banks?|banking app|mobile banking|online banking|checking|savings?|apy|direct deposits?|deposits?|credit (?:scores?|cards?|limits?|checks?|history|bureaus?|building|builder|monitoring|report)|build credit|loans?|mortgages?|invest(?:ing|ments?|ors?)?|brokerage|crypto(?:currenc(?:y|ies))?|retirement|portfolios?|finances?|financial|insurance|cash advances?|debit cards?|payday|money transfers?|remittances?|tax (?:preparation|filing|return)|e-file)\b/i;
  const CASINO_BRAND_RE = /\b(?:pulsz|mcluck|hellomillions|jackpota|zumba cards|high 5 casino|wow ?vegas|bruno reels|tang luck|cash legends|grand fortune club|dara casino|ignite classic|hit fortune|lavish luck|baba casino|sloto ?cash|myprize)\b/i;
  const FINANCE_BRAND_RE = /\b(?:sofi|chime|varo|kikoff|kalshi|robinhood|webull|acorns|betterment|wealthfront|identity ?iq|creditstrong|uphold|coinbase|binance|crypto\.com|stash|yendo|earnin|onepay|transunion|experian|equifax|novig|draftkings)\b/i;

  const TRIGGER_RE = /\b(?:purchases?|purchased|purchasing|buy|buys|buying|bought|spend|spends|spending|spent|pay|pays|paying|payments?|order|orders|checkout|transactions?|top[\s-]?up)\b/i;
  const PAID_PLAN_RE = /\bpaid\b[^.;]{0,28}\b(?:subscriptions?|plans?|memberships?|versions?|tiers?|accounts?|fees?)\b/i;
  const MONEY_RE = /(?:US\s?\$\s?|USD\s?|\$\s?)(\d[\d,]*(?:\.\d+)?)|(\d[\d,]*(?:\.\d+)?)\s*(?:USD|US\s?\$|\$|dollars?)/gi;
  const ORDINAL_RE = /\b(?:[2-9]|1[0-9]|[2-9]\d)(?:th|st|nd|rd)\b|\b(?:second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|twentieth|thirtieth)\b/;
  const SPECIFIC_PRODUCT_RE = /\b(?:subscriptions?|memberships?|plans?|pass|passes|starter|newbies?|special|premium|vip|coins?|crystals?|diamonds?|tokens?|rubies|gems?|equipment|tax|e-file|fees?|bundle|bundles|gifts?|primal|tickets?|bookings?|reservations?|packs?|packages?|items?|series|stamina|data|cards?|boosters?|chests?|skins?)\b/;
  const ANY_PRODUCT_RE = /\bany\s+(?:in[-\s]?(?:app|game)\s+)?(?:pack|package|item|bundle|offer|product)s?\b/;
  const ANY_PURCHASES_RE = /\bany\s+(?:in[-\s]?(?:app|game)\s+)?purchases\b/;
  const GENERIC_PURCHASE_PHRASE_RE = /\b(?:any|a|an|one|your\s+first|first|1st)\s+(?:first\s+)?(?:time\s+)?(?:in[-\s]?(?:app|game)\s+)?(?:purchases?|orders?)\b/;
  const GENERIC_MAKE_RE = /\bmake\s+(?:(?:a|an|any|your\s+first)\s+)?(?:first\s+)?(?:time\s+)?(?:in[-\s]?(?:app|game)\s+)?(?:purchase|order)(?:\s+milestone)?\b/;

  function round2(n) {
    return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  }

  function finiteNumber(value) {
    if (value === null || value === undefined || value === '') return null;
    const n = typeof value === 'number' ? value : Number(String(value).replace(/[$,%\s,]/g, ''));
    return Number.isFinite(n) ? n : null;
  }

  /** Boost fraction that applies to a step (a step boost wins over the offer boost). */
  function stepBoostFraction(step, offer) {
    const stepBoost = Number(step && step.boost) || 0;
    const offerBoost = Number(offer && offer.boost_full) || Number(offer && offer.boostFull) || 0;
    return stepBoost > 0 ? stepBoost : offerBoost;
  }

  /** Return the effective payout of a step, including any boost. */
  function effectiveStepPayout(step, offer) {
    const points = Number(step && step.points) || 0;
    return points * (1 + stepBoostFraction(step, offer));
  }

  /** True when a milestone name describes a purchase, spend or order step. */
  function isPurchaseStep(step) {
    if (!step) return false;
    const name = String(step.name || '');
    if (TRIGGER_RE.test(name) || PAID_PLAN_RE.test(name)) return true;
    return Number(step.spent_amount) > 0;
  }

  /**
   * Pull a USD spend amount out of a milestone name.
   * Handles $1.99, US$1.99, USD 1.99, 1.99 USD, $1.99, ranges, and
   * "purchase N times (each $X)" / "make N purchases worth $X".
   */
  function parseSpendFromText(text) {
    const raw = String(text || '');
    const amounts = [];
    MONEY_RE.lastIndex = 0;
    let match;
    while ((match = MONEY_RE.exec(raw)) !== null) {
      const value = Number(String(match[1] || match[2]).replace(/,/g, ''));
      if (Number.isFinite(value) && value > 0) amounts.push(value);
    }
    if (!amounts.length) return null;

    // A range or a multi-part requirement usually puts the real spend first or
    // lower (e.g. "between $9 and $19.99", "$20 purchase and wager $100").
    const unitAmount = Math.min.apply(null, amounts);
    let quantity = 1;

    const timed = raw.match(/\b(?:purchase|buy|order|make)\s+(\d+)\s+times?\b([^.;]{0,80})/i);
    if (timed && /\b(?:each|every|per)\b/i.test(timed[2] || '')) {
      quantity = Math.max(quantity, clampQuantity(Number(timed[1])));
    }

    const plural = raw.match(/\b(?:make|purchase|buy|complete)\s+(\d+)\s+(?:total\s+)?(?:in[-\s]?(?:app|game)\s+)?purchases?\b/i);
    if (plural) {
      const after = raw.slice(plural.index + plural[0].length, plural.index + plural[0].length + 48);
      const perPurchase = /^\s*(?:worth|of|at|for|costing|priced|with each|each)\b/i.test(after);
      const total = /\b(?:total|combined|altogether|in all)\b/i.test(after);
      if (perPurchase && !total) {
        quantity = Math.max(quantity, clampQuantity(Number(plural[1])));
      }
    }

    return {
      unitAmount: round2(unitAmount),
      quantity,
      spend: round2(unitAmount * quantity),
      currency: 'USD',
    };
  }

  function clampQuantity(n) {
    if (!Number.isFinite(n) || n < 1) return 1;
    return Math.min(Math.floor(n), 100);
  }

  /**
   * A generic "make any purchase" milestone has no price, no required purchase
   * count and no specific product. Specific packs or Nth-purchase milestones
   * belong in the "no price stated" bucket instead.
   */
  function isGenericAnyPurchase(name) {
    const text = String(name || '')
      .toLowerCase()
      .replace(/[^\w$%.\s-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!text) return false;
    if (ORDINAL_RE.test(text)) return false;
    if (/\b(?:purchase|buy|order)\s+\d+\s+times?\b/.test(text)) return false;

    const countFiller = '(?:(?:total|separate|different|more|additional|in[-\\s]?(?:app|game))\\s+){0,3}';
    const numericCount = text.match(new RegExp('\\b(\\d+)\\s+' + countFiller + 'purchases?\\b'));
    if (numericCount && Number(numericCount[1]) > 1) return false;
    const countWords = new RegExp('\\b(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|hundred)\\s+' + countFiller + 'purchases?\\b');
    if (countWords.test(text)) return false;

    if (ANY_PRODUCT_RE.test(text) || ANY_PURCHASES_RE.test(text)) {
      return /\b(?:purchase|purchases|buy|order)\b/.test(text);
    }
    if (/\bpurchases\b/.test(text)) return false;
    if (SPECIFIC_PRODUCT_RE.test(text)) return false;
    if (GENERIC_PURCHASE_PHRASE_RE.test(text) || GENERIC_MAKE_RE.test(text)) return true;
    return /^(?:purchase|order)(?:\s+milestone)?$/.test(text) || /^purchase\s+within\s+\d+\s+days?$/.test(text);
  }

  function isRepeatableStep(step, name) {
    if (Number(step && step.repeat_count) > 0) return true;
    return /\brepeat(?:able|ed|s)?\b|\bcan be completed\s+\d+\s+times?\b|\bup to\s+\d+\s+times?\b|\bdaily\b|\beach day\b|\bevery day\b|\bper day\b/i.test(String(name || ''));
  }

  /** Normalize one offer step into a purchase milestone, or null when it is not one. */
  function classifyPurchaseStep(step, offer) {
    if (!isPurchaseStep(step)) return null;
    const name = String(step.name || '').trim();
    const boost = stepBoostFraction(step, offer);
    const payoutRaw = effectiveStepPayout(step, offer);
    if (!(payoutRaw > 0.004)) return null;

    const parsed = parseSpendFromText(name);
    const fieldSpend = Number(step.spent_amount) > 0 ? round2(Number(step.spent_amount)) : null;
    let spend = null;
    let spendSource = null;
    let quantity = 1;
    if (parsed) {
      spend = parsed.spend;
      quantity = parsed.quantity;
      spendSource = 'name';
    } else if (fieldSpend !== null) {
      spend = fieldSpend;
      spendSource = 'field';
    }

    const category = spend !== null ? 'spend' : (isGenericAnyPurchase(name) ? 'any' : 'unknown');
    const payout = round2(payoutRaw);
    const profit = spend !== null ? round2(payout - spend) : null;
    const roi = spend !== null && spend > 0 ? round2((profit / spend) * 100) : null;

    return {
      stepId: String(step.id || ''),
      name,
      category,
      payout,
      spend,
      spendSource,
      quantity,
      profit,
      roi,
      boost,
      boosted: boost > 0,
      repeatable: isRepeatableStep(step, name),
      expireHours: Number(step.expire_hours) || 0,
    };
  }

  function normalizePlatforms(os) {
    const keys = Object.keys(os || {}).map(function (k) { return k.toLowerCase(); });
    const known = PLATFORMS.filter(function (p) { return keys.indexOf(p) !== -1; });
    const extra = keys.filter(function (k) { return PLATFORMS.indexOf(k) === -1; });
    return known.concat(extra);
  }

  /**
   * Classify an offer as a game/app, a casino/gambling offer, or a
   * finance/deposit offer. Uses Gemsloot's own category tags first, then
   * keywords from the offer text. Unknown offers default to 'app'.
   */
  function classifyOfferKind(raw) {
    const o = raw || {};
    const cats = Array.isArray(o.categories) ? o.categories : Object.keys(o.categories || o.my_category || o.category || {});
    const lower = cats.map(function (c) { return String(c).toLowerCase(); });
    if (lower.some(function (c) { return CASINO_CATEGORY_KEYS.indexOf(c) !== -1; })) return 'casino';
    if (lower.some(function (c) { return FINANCE_CATEGORY_KEYS.indexOf(c) !== -1; })) return 'finance';

    const parts = [o.name, o.dsc, o.description];
    if (Array.isArray(o.to_know)) o.to_know.forEach(function (t) { parts.push(t); });
    if (Array.isArray(o.steps)) {
      o.steps.forEach(function (s) {
        parts.push(s && typeof s === 'object' ? s.name : s);
      });
    }
    const text = parts.filter(Boolean).join(' ');
    if (!text) return 'app';
    if (CASINO_BRAND_RE.test(text) || CASINO_TEXT_RE.test(text)) return 'casino';
    if (FINANCE_BRAND_RE.test(text) || FINANCE_TEXT_RE.test(text)) return 'finance';
    return 'app';
  }

  /** Kind of a stored offer; falls back to text checks for older cached offers. */
  function offerKind(offer) {
    if (!offer) return 'app';
    if (offer.kind === 'app' || offer.kind === 'casino' || offer.kind === 'finance') return offer.kind;
    const milestoneNames = Array.isArray(offer.purchaseMilestones)
      ? offer.purchaseMilestones.map(function (m) { return m && m.name; })
      : [];
    return classifyOfferKind({
      name: offer.name,
      categories: offer.categories,
      steps: milestoneNames,
    });
  }

  /** True when Gemsloot shows a boost on the offer or on any of its steps. */
  function isBoostedOffer(offer) {
    if (!offer) return false;
    if (typeof offer.boosted === 'boolean') return offer.boosted;
    if ((Number(offer.maxBoost) || 0) > 0 || (Number(offer.boostFull) || 0) > 0 || offer.boostDisplay) return true;
    return Array.isArray(offer.purchaseMilestones) && offer.purchaseMilestones.some(function (m) { return Number(m && m.boost) > 0; });
  }

  /** Turn the raw offer detail + list summary into the compact object we store. */
  function normalizeOffer(detail, listMeta) {
    const d = detail || {};
    const meta = listMeta || {};
    const steps = Array.isArray(d.steps) ? d.steps : [];
    const offerForBoost = { boost_full: d.boost_full || 0 };
    const categories = Object.keys(Object.assign({}, meta.category || {}, d.my_category || {}));
    let maxBoost = Number(d.boost_full) || 0;
    steps.forEach(function (step) {
      const b = Number(step && step.boost) || 0;
      if (b > maxBoost) maxBoost = b;
    });
    const boostDisplay = String(d.boost_display || meta.boost_display || '').trim();

    let total = 0;
    steps.forEach(function (step) { total += effectiveStepPayout(step, offerForBoost); });
    const detailPoints = Number(d.points) || Number(meta.points) || 0;
    const totalPayout = round2(total > 0 ? total : detailPoints);

    const milestones = [];
    steps.forEach(function (step) {
      const milestone = classifyPurchaseStep(step, offerForBoost);
      if (milestone) milestones.push(milestone);
    });

    let bestKnownProfit = null;
    let bestAnyPayout = null;
    milestones.forEach(function (m) {
      if (m.profit !== null && (bestKnownProfit === null || m.profit > bestKnownProfit)) bestKnownProfit = m.profit;
      if (m.category === 'any' && (bestAnyPayout === null || m.payout > bestAnyPayout)) bestAnyPayout = m.payout;
    });

    const rawTier = Number(meta.tier !== undefined ? meta.tier : d.tier);
    const tier = (rawTier === 1 || rawTier === 2 || rawTier === 3) ? rawTier : 0;
    const name = String(d.name || meta.name || 'Untitled offer');
    const kind = classifyOfferKind({
      name,
      categories,
      dsc: d.dsc,
      to_know: d.to_know,
      steps: steps.map(function (s) { return s && s.name; }),
    });

    return {
      id: String(d.id || meta.id || ''),
      name,
      provider: String(d.provider || meta.provider || ''),
      img: String(d.img || meta.img || ''),
      listPoints: round2(Number(meta.points !== undefined ? meta.points : d.points) || 0),
      totalPayout,
      os: normalizePlatforms(d.os || meta.os || {}),
      tier,
      kind,
      loc: Array.isArray(d.loc) ? d.loc.slice() : [],
      categories,
      boostFull: Number(d.boost_full) || 0,
      maxBoost: maxBoost,
      boostDisplay: boostDisplay,
      boosted: maxBoost > 0 || boostDisplay !== '',
      purchaseMilestones: milestones,
      hasPurchase: milestones.length > 0,
      bestProfit: bestKnownProfit,
      bestAnyPayout: bestAnyPayout,
    };
  }

  /** Tokenize a search string, keeping quoted phrases together. */
  function tokenizeQuery(query) {
    const tokens = [];
    const re = /"([^"]*)"|(\S+)/g;
    let m;
    while ((m = re.exec(String(query || ''))) !== null) {
      const token = (m[1] !== undefined ? m[1] : m[2]).trim();
      if (token) tokens.push(token);
    }
    return tokens;
  }

  const BOUND_METRICS = ['Profit', 'Roi', 'Spend', 'Payout'];

  function emptyBounds() {
    const bounds = {};
    BOUND_METRICS.forEach(function (cap) {
      bounds['min' + cap] = null;
      bounds['max' + cap] = null;
      bounds['min' + cap + 'Strict'] = false;
      bounds['max' + cap + 'Strict'] = false;
    });
    return bounds;
  }

  function applyLowerBound(bounds, cap, value, strict) {
    const key = 'min' + cap;
    const strictKey = key + 'Strict';
    if (bounds[key] === null || value > bounds[key]) {
      bounds[key] = value;
      bounds[strictKey] = !!strict;
    } else if (value === bounds[key]) {
      bounds[strictKey] = bounds[strictKey] || !!strict;
    }
  }

  function applyUpperBound(bounds, cap, value, strict) {
    const key = 'max' + cap;
    const strictKey = key + 'Strict';
    if (bounds[key] === null || value < bounds[key]) {
      bounds[key] = value;
      bounds[strictKey] = !!strict;
    } else if (value === bounds[key]) {
      bounds[strictKey] = bounds[strictKey] || !!strict;
    }
  }

  function setBound(bounds, metric, op, value) {
    if (!Number.isFinite(value)) return;
    const cap = metric.charAt(0).toUpperCase() + metric.slice(1);
    if (op === '>' || op === '>=') applyLowerBound(bounds, cap, value, op === '>');
    if (op === '<' || op === '<=') applyUpperBound(bounds, cap, value, op === '<');
    if (op === '=') {
      applyLowerBound(bounds, cap, value, false);
      applyUpperBound(bounds, cap, value, false);
    }
  }

  /**
   * Search syntax:
   *   free words, "quoted phrase", -excluded
   *   platform:ios  os:android,ios
   *   profit>2  roi>=50  spend<=5  payout>10
   */
  function parseQuery(query) {
    const result = { terms: [], excludes: [], platforms: [], bounds: emptyBounds() };
    tokenizeQuery(query).forEach(function (rawToken) {
      let token = rawToken;
      if (token.length > 1 && token.charAt(0) === '-') {
        result.excludes.push(token.slice(1).toLowerCase());
        return;
      }
      const numeric = token.match(/^(profit|roi|spend|payout)\s*(>=|<=|>|<|=)\s*\$?(-?\d+(?:\.\d+)?)%?$/i);
      if (numeric) {
        setBound(result.bounds, numeric[1].toLowerCase(), numeric[2], Number(numeric[3]));
        return;
      }
      const platform = token.match(/^(?:platform|os):(.+)$/i);
      if (platform) {
        const parts = platform[1].split(',').map(function (p) { return p.trim().toLowerCase(); }).filter(Boolean);
        const valid = parts.filter(function (p) { return PLATFORMS.indexOf(p) !== -1; });
        if (valid.length) {
          valid.forEach(function (p) { if (result.platforms.indexOf(p) === -1) result.platforms.push(p); });
          return;
        }
      }
      result.terms.push(token.toLowerCase());
    });
    return result;
  }

  function milestoneMatchesBounds(m, bounds) {
    const checks = [
      ['payout', m.payout],
      ['spend', m.spend],
      ['profit', m.profit],
      ['roi', m.roi],
    ];
    for (let i = 0; i < checks.length; i++) {
      const metric = checks[i][0];
      const value = checks[i][1];
      const cap = metric.charAt(0).toUpperCase() + metric.slice(1);
      const min = bounds['min' + cap];
      const max = bounds['max' + cap];
      if (min === null && max === null) continue;
      if (value === null || value === undefined) return false;
      if (min !== null && (bounds['min' + cap + 'Strict'] ? value <= min : value < min)) return false;
      if (max !== null && (bounds['max' + cap + 'Strict'] ? value >= max : value > max)) return false;
    }
    return true;
  }

  function milestoneHaystack(offer, milestone) {
    const parts = [offer.name, offer.provider, (offer.os || []).join(' ')];
    if (offer.tier && TIER_LABELS[offer.tier]) parts.push(TIER_LABELS[offer.tier]);
    if (milestone) {
      parts.push(milestone.name);
      parts.push(CATEGORY_SEARCH_TEXT[milestone.category] || '');
    }
    return parts.join(' ').toLowerCase();
  }

  function textPasses(haystack, query) {
    for (let i = 0; i < query.terms.length; i++) {
      if (haystack.indexOf(query.terms[i]) === -1) return false;
    }
    for (let i = 0; i < query.excludes.length; i++) {
      if (haystack.indexOf(query.excludes[i]) !== -1) return false;
    }
    return true;
  }

  function sortMilestones(list, sort) {
    const copy = list.slice();
    copy.sort(function (a, b) {
      if (sort === 'payout') {
        return (b.payout - a.payout) || compareNullable(b.profit, a.profit, false) || a.name.localeCompare(b.name);
      }
      if (sort === 'roi') {
        return compareNullable(a.roi, b.roi, true) || (b.payout - a.payout) || a.name.localeCompare(b.name);
      }
      if (sort === 'spend') {
        return compareNullable(a.spend, b.spend, false) || compareNullable(a.profit, b.profit, true) || (b.payout - a.payout) || a.name.localeCompare(b.name);
      }
      if (sort === 'name') {
        return (b.payout - a.payout) || a.name.localeCompare(b.name);
      }
      // profit is the default
      return compareNullable(a.profit, b.profit, true) || (b.payout - a.payout) || a.name.localeCompare(b.name);
    });
    return copy;
  }

  /** Sort with null/undefined last. desc=true puts larger values first. */
  function compareNullable(a, b, desc) {
    const aOk = a !== null && a !== undefined && Number.isFinite(a);
    const bOk = b !== null && b !== undefined && Number.isFinite(b);
    if (!aOk && !bOk) return 0;
    if (!aOk) return 1;
    if (!bOk) return -1;
    return desc ? (b - a) : (a - b);
  }

  function primaryValue(best, offer, sort) {
    if (sort === 'payout') return best ? best.payout : offer.totalPayout;
    if (sort === 'spend') return best && best.spend !== null ? best.spend : null;
    if (sort === 'roi') return best && best.roi !== null ? best.roi : null;
    if (sort === 'profit') return best && best.profit !== null ? best.profit : null;
    return null;
  }

  /**
   * Filter and rank offers. Returns rows sorted by the selected metric, with
   * row.best as the highest-ranked purchase milestone for that offer.
   */
  function selectOffers(offers, filters, savedIds) {
    const list = Array.isArray(offers) ? offers : [];
    const f = filters || {};
    const query = parseQuery(f.q || '');
    const mode = MODE_OPTIONS.indexOf(f.mode) !== -1 ? f.mode : 'purchase';
    const sort = SORT_OPTIONS.indexOf(f.sort) !== -1 ? f.sort : 'profit';
    const gamesOnly = f.offerType === 'games';
    const boostedOnly = !!f.boostOnly;
    const saved = savedIds instanceof Set ? savedIds : new Set(savedIds || []);
    const uiPlatforms = PLATFORMS.filter(function (p) { return (f.platforms || []).indexOf(p) !== -1; });
    const rank = (f.rank === 1 || f.rank === '1') ? 1 : (f.rank === 2 || f.rank === '2') ? 2 : (f.rank === 3 || f.rank === '3') ? 3 : 0;

    const bounds = emptyBounds();
    const mergeUi = function (field, value, isMax) {
      const n = finiteNumber(value);
      if (n === null) return;
      const cap = field.charAt(0).toUpperCase() + field.slice(1);
      if (isMax) applyUpperBound(bounds, cap, n, false);
      else applyLowerBound(bounds, cap, n, false);
    };
    mergeUi('profit', f.minProfit, false);
    mergeUi('roi', f.minRoi, false);
    mergeUi('spend', f.maxSpend, true);
    mergeUi('payout', f.minPayout, false);
    const qb = query.bounds;
    BOUND_METRICS.forEach(function (cap) {
      const minKey = 'min' + cap;
      const maxKey = 'max' + cap;
      if (qb[minKey] !== null) applyLowerBound(bounds, cap, qb[minKey], !!qb[minKey + 'Strict']);
      if (qb[maxKey] !== null) applyUpperBound(bounds, cap, qb[maxKey], !!qb[maxKey + 'Strict']);
    });

    const hasBounds = BOUND_METRICS.some(function (cap) {
      return bounds['min' + cap] !== null || bounds['max' + cap] !== null;
    });
    const onlyProfitable = !!f.onlyProfitable;
    const constraintsActive = hasBounds || onlyProfitable || query.platforms.length > 0;
    const rows = [];
    let matchedMilestones = 0;

    list.forEach(function (offer) {
      if (!offer) return;
      if (f.savedOnly && !saved.has(offer.id)) return;
      if (rank && offer.tier !== rank) return;
      if (gamesOnly && offerKind(offer) !== 'app') return;
      if (boostedOnly && !isBoostedOffer(offer)) return;
      const offerPlatforms = Array.isArray(offer.os) ? offer.os : [];
      if (uiPlatforms.length && !uiPlatforms.some(function (p) { return offerPlatforms.indexOf(p) !== -1; })) return;
      if (query.platforms.length && !query.platforms.every(function (p) { return offerPlatforms.indexOf(p) !== -1; })) return;

      const all = Array.isArray(offer.purchaseMilestones) ? offer.purchaseMilestones : [];
      const pool = mode === 'all'
        ? all
        : all.filter(function (m) { return mode === 'purchase' ? true : m.category === mode; });

      const passed = [];
      for (let i = 0; i < pool.length; i++) {
        const m = pool[i];
        if (!milestoneMatchesBounds(m, bounds)) continue;
        if (onlyProfitable && !(m.profit !== null && m.profit > 0)) continue;
        if (!textPasses(milestoneHaystack(offer, m), query)) continue;
        passed.push(m);
      }

      if (mode !== 'all') {
        if (!passed.length) return;
      } else if (all.length > 0) {
        if (!passed.length && (query.terms.length || query.excludes.length || constraintsActive)) return;
      } else {
        if (constraintsActive) return;
        if (!textPasses(milestoneHaystack(offer, null), query)) return;
      }

      const sorted = sortMilestones(passed, sort);
      const best = sorted.length ? sorted[0] : null;
      rows.push({
        offer,
        milestones: sorted,
        best,
        primary: primaryValue(best, offer, sort),
      });
      matchedMilestones += sorted.length;
    });

    rows.sort(function (a, b) {
      if (sort === 'name') {
        return a.offer.name.localeCompare(b.offer.name) || (b.offer.totalPayout - a.offer.totalPayout);
      }
      const cmp = sort === 'spend'
        ? compareNullable(a.primary, b.primary, false)
        : compareNullable(a.primary, b.primary, true);
      if (cmp) return cmp;
      const aPayout = a.best ? Math.max(a.best.payout, 0) : a.offer.totalPayout;
      const bPayout = b.best ? Math.max(b.best.payout, 0) : b.offer.totalPayout;
      return (bPayout - aPayout) || a.offer.name.localeCompare(b.offer.name);
    });

    return {
      rows,
      totalOffers: list.length,
      matchedOffers: rows.length,
      matchedMilestones,
    };
  }

  /** Compact badge used on native Gemsloot cards. */
  function badgeForOffer(offer) {
    if (!offer || !Array.isArray(offer.purchaseMilestones) || !offer.purchaseMilestones.length) return null;
    const known = offer.purchaseMilestones.filter(function (m) { return m.profit !== null; });
    if (known.length) {
      const best = known.slice().sort(function (a, b) { return (b.profit - a.profit) || (b.payout - a.payout); })[0];
      return {
        text: (best.profit >= 0 ? '+' : '-') + fmtMoney(Math.abs(best.profit)),
        kind: best.profit >= 0 ? 'profit' : 'loss',
        title: best.name + ' — spend ' + fmtMoney(best.spend) + ', pays ' + fmtMoney(best.payout) + ', profit ' + fmtMoney(best.profit),
        milestone: best,
      };
    }
    const knownAny = offer.purchaseMilestones.filter(function (m) { return m.category === 'any'; });
    if (knownAny.length) {
      const best = knownAny.slice().sort(function (a, b) { return b.payout - a.payout; })[0];
      return {
        text: 'ANY ' + fmtMoney(best.payout),
        kind: 'any',
        title: best.name + ' — pays ' + fmtMoney(best.payout) + ', spend not stated',
        milestone: best,
      };
    }
    return null;
  }

  function fmtMoney(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return '$0.00';
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(n);
  }

  function fmtSignedMoney(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return '—';
    return (n >= 0 ? '+' : '-') + fmtMoney(Math.abs(n));
  }

  function fmtRoi(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return '—';
    return Math.round(n) + '%';
  }

  function fmtPercent(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return '—';
    return (Math.round(n * 10) / 10) + '%';
  }

  function platformLabels(platforms) {
    return (platforms || []).map(function (p) { return PLATFORM_LABELS[p] || p.charAt(0).toUpperCase() + p.slice(1); });
  }

  return {
    PLATFORMS: PLATFORMS,
    PLATFORM_LABELS: PLATFORM_LABELS,
    TIER_LABELS: TIER_LABELS,
    TIER_BONUS: TIER_BONUS,
    CATEGORY_LABELS: CATEGORY_LABELS,
    MODE_LABELS: MODE_LABELS,
    SORT_LABELS: SORT_LABELS,
    SORT_OPTIONS: SORT_OPTIONS,
    MODE_OPTIONS: MODE_OPTIONS,
    OFFER_TYPES: OFFER_TYPES,
    OFFER_TYPE_LABELS: OFFER_TYPE_LABELS,
    round2: round2,
    finiteNumber: finiteNumber,
    stepBoostFraction: stepBoostFraction,
    effectiveStepPayout: effectiveStepPayout,
    isPurchaseStep: isPurchaseStep,
    parseSpendFromText: parseSpendFromText,
    isGenericAnyPurchase: isGenericAnyPurchase,
    isRepeatableStep: isRepeatableStep,
    classifyPurchaseStep: classifyPurchaseStep,
    normalizeOffer: normalizeOffer,
    classifyOfferKind: classifyOfferKind,
    offerKind: offerKind,
    isBoostedOffer: isBoostedOffer,
    tokenizeQuery: tokenizeQuery,
    parseQuery: parseQuery,
    sortMilestones: sortMilestones,
    selectOffers: selectOffers,
    badgeForOffer: badgeForOffer,
    fmtMoney: fmtMoney,
    fmtSignedMoney: fmtSignedMoney,
    fmtRoi: fmtRoi,
    fmtPercent: fmtPercent,
    platformLabels: platformLabels,
  };
});
