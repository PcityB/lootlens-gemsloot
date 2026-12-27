'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../src/core.js');

function step(name, points, extra) {
  return Object.assign({ id: name, name, points, spent_amount: 0, expire_hours: 0, repeat_count: 0, boost: 0 }, extra || {});
}

function offer(id, name, os, steps, extra) {
  return core.normalizeOffer(Object.assign({
    id,
    name,
    provider: 'Gemsloot',
    points: steps.reduce((sum, s) => sum + s.points, 0),
    img: '',
    os: Object.keys(os || { android: {} }).reduce((acc, key) => { acc[key] = {}; return acc; }, {}),
    my_category: {},
    steps,
    boost_full: 0,
    loc: ['US'],
  }, extra || {}), { tier: (extra && extra.tier) || 0 });
}

test('parseSpendFromText handles real Gemsloot price formats', () => {
  const cases = [
    ['Spend $1.99', 1.99, 1],
    ['Make a single purchase of $5 or more', 5, 1],
    ['Purchase a Primal Pack ($4.99)', 4.99, 1],
    ['Purchase Any USD 9.99 package for the first time', 9.99, 1],
    ['Purchase Any 19.99 USD pack within 3 days', 19.99, 1],
    ['Purchase$14.99', 14.99, 1],
    ['Buy the Diamonds [4.99USD] x 1 from the shop', 4.99, 1],
    ['Make a Purchase between $9 and $19.99', 9, 1],
    ['Make a purchase of $0.99-$4.99', 0.99, 1],
    ['Make a first purchase of at least $20 and wager $100', 20, 1],
    ['Buy the pack [4,990 token] x 1 from the shop', null, null],
    ['Make Your First In-app Purchase of At Least €0.49', null, null],
    ['Purchase the Sacred Daily Pack', null, null],
  ];
  for (const [name, spend, quantity] of cases) {
    const parsed = core.parseSpendFromText(name);
    if (spend === null) {
      assert.equal(parsed, null, name);
    } else {
      assert.equal(parsed.spend, spend, name);
      assert.equal(parsed.quantity, quantity, name);
    }
  }
});

test('parseSpendFromText multiplies only true per-purchase requirements', () => {
  const timed = core.parseSpendFromText('Purchase 3 times (each ≥$5) + Play for 3 days');
  assert.equal(timed.spend, 15);
  assert.equal(timed.quantity, 3);

  const plural = core.parseSpendFromText('Make 6 purchases worth $4.99 or more');
  assert.equal(plural.spend, 29.94);
  assert.equal(plural.quantity, 6);

  const repeatable = core.parseSpendFromText('Make a purchase of $2.99 or more (can be completed 10 times)');
  assert.equal(repeatable.spend, 2.99);
  assert.equal(repeatable.quantity, 1);

  const total = core.parseSpendFromText('Make 3 purchases and spend $10 in total');
  assert.equal(total.spend, 10);
  assert.equal(total.quantity, 1);
});

test('isGenericAnyPurchase separates "make any purchase" from specific packs and counts', () => {
  const anyNames = [
    'Make Any Purchase',
    'Make any purchase',
    'Make a purchase',
    'Make an in-app purchase.',
    'Make any in-app purchase',
    'Purchase',
    'First Purchase',
    'Make your first purchase',
    '1st purchase milestone in a game',
    'First time in app purchase (within 15 days)',
    'Make any purchase daily - Repeatable',
    'Make an Order (No Min. Amount)',
    'Purchase any pack',
    'Register and purchase any item within 24 hours.',
    'Make Any Purchases',
    'Reach Level 20 and make at least one in-app purchase',
    'Unlock Floor 5 and make purchase. Complete within 30 days',
  ];
  for (const name of anyNames) assert.equal(core.isGenericAnyPurchase(name), true, name);

  const notAny = [
    '3rd purchase milestone',
    '10th purchase milestone',
    'Make Any 3 Purchases',
    'Make 3 in-app purchases.',
    'Make purchases 2 days in a row',
    'Buy the pack [4,990 token] x 1 from the shop',
    'Purchase 1000 coins in store',
    'Purchase a PAID subscription',
    'Purchase "200 Gems" (within 30 days)',
    'Purchase Infinite Stamina (within 30 days)',
    'Purchase Family Annual Plan',
    'Purchase 20 times + Spin 15000 times',
    'Buy Starter Bundle Pack',
    'Purchase Any Subscription',
    'Purchase And Activate Any Plan',
    'Make your second purchase within 24 hours of your first purchase',
    'Purchase an Online Tax Preparation with E-File',
  ];
  for (const name of notAny) assert.equal(core.isGenericAnyPurchase(name), false, name);
});

test('classifyPurchaseStep calculates payout, spend, profit, ROI and repeatable flags', () => {
  const spend = core.classifyPurchaseStep(step('Spend $1.99', 2.42), {});
  assert.equal(spend.category, 'spend');
  assert.equal(spend.spend, 1.99);
  assert.equal(spend.payout, 2.42);
  assert.equal(spend.profit, 0.43);
  assert.equal(spend.roi, 21.61);
  assert.equal(spend.spendSource, 'name');

  const any = core.classifyPurchaseStep(step('Make any Purchase', 2.5), {});
  assert.equal(any.category, 'any');
  assert.equal(any.spend, null);
  assert.equal(any.profit, null);
  assert.equal(any.roi, null);

  const field = core.classifyPurchaseStep(step('Purchase the Sacred Daily Pack', 20, { spent_amount: 30 }), {});
  assert.equal(field.category, 'spend');
  assert.equal(field.spend, 30);
  assert.equal(field.spendSource, 'field');
  assert.equal(field.profit, -10);
  assert.equal(field.roi, -33.33);

  const boosted = core.classifyPurchaseStep(step('Make a $4 Purchase', 2, { boost: 0.5 }), {});
  assert.equal(boosted.payout, 3);
  assert.equal(boosted.profit, -1);

  const offerBoost = core.classifyPurchaseStep(step('Spend $1.99', 2), { boost_full: 0.5 });
  assert.equal(offerBoost.payout, 3);
  assert.equal(offerBoost.profit, 1.01);

  const repeat = core.classifyPurchaseStep(step('Make any purchase daily - Repeatable', 1), {});
  assert.equal(repeat.repeatable, true);

  const repeatCount = core.classifyPurchaseStep(step('Make any purchase', 1, { repeat_count: 24 }), {});
  assert.equal(repeatCount.repeatable, true);

  assert.equal(core.classifyPurchaseStep(step('Reach Level 10', 2), {}), null);
  assert.equal(core.classifyPurchaseStep(step('Make any purchase', 0), {}), null);
  assert.equal(core.classifyPurchaseStep(step('Open first pack', 2), {}), null);
  assert.equal(core.classifyPurchaseStep(step('Get Paid on Each Deal - Dynamic Payout 0.5-$100', 2), {}), null);
});

test('normalizeOffer builds a compact offer with purchase milestones and totals', () => {
  const normalized = offer('t1', 'Test Game', { android: {}, windows: {} }, [
    step('Install', 0),
    step('Make any in-app purchase', 2.5),
    step('Spend $1.99', 2.42),
    step('Reach Level 10', 15),
    step('Purchase the Sacred Daily Pack', 20, { spent_amount: 30 }),
    step('Reach Level 20', 5),
  ], { tier: 2, points: 44.92 });
  assert.equal(normalized.id, 't1');
  assert.equal(normalized.totalPayout, 44.92);
  assert.deepEqual(normalized.os, ['android', 'windows']);
  assert.equal(normalized.tier, 2);
  assert.equal(normalized.hasPurchase, true);
  assert.equal(normalized.kind, 'app');
  assert.equal(normalized.purchaseMilestones.length, 3);
  assert.equal(normalized.bestAnyPayout, 2.5);
  assert.equal(normalized.bestProfit, 0.43);
  assert.deepEqual(normalized.purchaseMilestones.map((m) => m.category), ['any', 'spend', 'spend']);
});

const OFFERS = [
  offer('a', 'Alpha Quest', { android: {} }, [
    step('Install', 0),
    step('Make any in-app purchase', 2.5),
    step('Spend $1.99', 2.42),
    step('Spend $4.99', 9),
  ], { tier: 2 }),
  offer('b', 'Beta Blast', { ios: {}, mac: {} }, [
    step('Make Any Purchase', 12),
    step('Spend $9.99', 11),
  ], { tier: 1 }),
  offer('c', 'Gamma Gem', { ios: {} }, [
    step('Make your first purchase', 20),
  ], { tier: 3 }),
  offer('d', 'Delta Desktop', { windows: {}, mac: {} }, [
    step('Download and play', 50),
  ], { tier: 3 }),
  offer('e', 'Epsilon Bundle', { android: {}, ios: {} }, [
    step('Purchase Starter Pack', 6),
    step('Spend $4.99', 4),
  ], { tier: 2 }),
];

const base = { q: '', platforms: [], offerType: 'all', boostOnly: false, mode: 'purchase', sort: 'profit', minProfit: '', minRoi: '', maxSpend: '', minPayout: '', onlyProfitable: false, savedOnly: false, rank: 'all' };

function select(overrides, saved) {
  return core.selectOffers(OFFERS, Object.assign({}, base, overrides || {}), saved || new Set());
}

test('selectOffers ranks purchase offers by best profit', () => {
  const result = select({ sort: 'profit' });
  assert.deepEqual(result.rows.map((r) => r.offer.id), ['a', 'b', 'e', 'c']);
  assert.equal(result.rows[0].best.profit, 4.01);
  assert.equal(result.rows[0].best.name, 'Spend $4.99');
  assert.equal(result.rows[0].milestones.length, 3);
  assert.ok(result.rows[0].milestones[0].profit >= result.rows[0].milestones[1].profit);
  assert.equal(result.rows[2].offer.id, 'e');
  assert.equal(result.rows[2].best.profit, -0.99);
});

test('selectOffers filters "make any purchase" milestones and sorts them highest payout first', () => {
  const result = select({ mode: 'any', sort: 'payout' });
  assert.deepEqual(result.rows.map((r) => r.offer.id), ['c', 'b', 'a']);
  assert.deepEqual(result.rows.map((r) => r.best.payout), [20, 12, 2.5]);
  assert.ok(result.rows.every((r) => r.milestones.every((m) => m.category === 'any')));
  assert.equal(result.matchedMilestones, 3);
});

test('selectOffers filters by platform, rank and search terms', () => {
  assert.deepEqual(select({ platforms: ['ios'] }).rows.map((r) => r.offer.id), ['b', 'e', 'c']);
  assert.deepEqual(select({ platforms: ['mac'] }).rows.map((r) => r.offer.id), ['b']);
  assert.deepEqual(select({ platforms: ['ios', 'android'] }).rows.map((r) => r.offer.id), ['a', 'b', 'e', 'c']);
  assert.deepEqual(select({ rank: '1' }).rows.map((r) => r.offer.id), ['b']);
  assert.deepEqual(select({ rank: '3' }).rows.map((r) => r.offer.id), ['c']);
  assert.deepEqual(select({ q: 'beta' }).rows.map((r) => r.offer.id), ['b']);
  assert.deepEqual(select({ q: 'starter pack' }).rows.map((r) => r.offer.id), ['e']);
  assert.deepEqual(select({ q: '-ios' }).rows.map((r) => r.offer.id), ['a']);
  assert.deepEqual(select({ q: '"any purchase"', sort: 'payout' }).rows.map((r) => r.offer.id), ['c', 'b', 'a']);
});

test('selectOffers supports numeric query operators and UI bounds together', () => {
  assert.deepEqual(select({ q: 'profit>2' }).rows.map((r) => r.offer.id), ['a']);
  assert.deepEqual(select({ q: 'roi>=50' }).rows.map((r) => r.offer.id), ['a']);
  assert.deepEqual(select({ q: 'platform:ios spend<=10' }).rows.map((r) => r.offer.id), ['b', 'e']);
  assert.deepEqual(select({ q: 'payout>=9 spend<5' }).rows.map((r) => r.offer.id), ['a']);
  assert.deepEqual(select({ minProfit: '2' }).rows.map((r) => r.offer.id), ['a']);
  assert.deepEqual(select({ maxSpend: '5', minPayout: '5' }).rows.map((r) => r.offer.id), ['a']);
  assert.deepEqual(select({ q: 'profit>2', minProfit: '5' }).rows, []);
  assert.deepEqual(select({ q: 'profit>5', platforms: ['ios'] }).rows, []);
  // Strict operators exclude exact boundary values; UI bounds stay inclusive.
  assert.deepEqual(select({ q: 'profit>4.01' }).rows, []);
  assert.deepEqual(select({ q: 'profit>=4.01' }).rows.map((r) => r.offer.id), ['a']);
  assert.deepEqual(select({ q: 'profit<1.01' }).rows.map((r) => r.offer.id), ['a', 'e']);
  assert.deepEqual(select({ q: 'profit<=1.01' }).rows.map((r) => r.offer.id), ['b', 'a', 'e']);
  assert.deepEqual(select({ q: 'profit>4.01', minProfit: '4.01' }).rows, []);
  assert.deepEqual(select({ q: 'profit>=4.01', minProfit: '4.01' }).rows.map((r) => r.offer.id), ['a']);
  assert.deepEqual(select({ minProfit: '4.01' }).rows.map((r) => r.offer.id), ['a']);
});

test('selectOffers applies onlyProfitable, savedOnly, modes and sorting', () => {
  assert.deepEqual(select({ onlyProfitable: true }).rows.map((r) => r.offer.id), ['a', 'b']);
  assert.deepEqual(select({ savedOnly: true }, new Set(['b', 'e'])).rows.map((r) => r.offer.id), ['b', 'e']);
  assert.deepEqual(select({ mode: 'unknown' }).rows.map((r) => r.offer.id), ['e']);
  assert.deepEqual(select({ mode: 'spend', sort: 'spend' }).rows.map((r) => r.offer.id), ['a', 'e', 'b']);
  assert.deepEqual(select({ sort: 'payout' }).rows.map((r) => r.offer.id), ['c', 'b', 'a', 'e']);
  assert.deepEqual(select({ sort: 'name' }).rows.map((r) => r.offer.id), ['a', 'b', 'e', 'c']);
  assert.deepEqual(select({ sort: 'roi' }).rows.map((r) => r.offer.id), ['a', 'b', 'e', 'c']);
});

test('selectOffers mode "all" keeps non-purchase offers and falls back to offer payout', () => {
  const all = select({ mode: 'all', sort: 'payout' });
  assert.deepEqual(all.rows.map((r) => r.offer.id), ['d', 'c', 'b', 'a', 'e']);
  assert.equal(all.rows[0].best, null);
  assert.equal(all.rows[0].primary, 50);

  const profit = select({ mode: 'all', sort: 'profit' });
  assert.deepEqual(profit.rows.map((r) => r.offer.id), ['a', 'b', 'e', 'd', 'c']);
  assert.equal(profit.rows[3].primary, null);

  const ios = select({ mode: 'all', platforms: ['ios'], sort: 'payout' });
  assert.deepEqual(ios.rows.map((r) => r.offer.id), ['c', 'b', 'e']);

  const constrained = select({ mode: 'all', q: 'profit>1' });
  assert.deepEqual(constrained.rows.map((r) => r.offer.id), ['a', 'b']);

  const unconstrained = select({ mode: 'all' });
  assert.equal(unconstrained.rows.length, 5);
});

test('parseQuery tokenizes quotes, exclusions, platforms and bounds', () => {
  const parsed = core.parseQuery('monopoly "spend $1.99" -android platform:ios,android profit>1.5 spend<=5 payout>=4 roi<500');
  assert.deepEqual(parsed.terms, ['monopoly', 'spend $1.99']);
  assert.deepEqual(parsed.excludes, ['android']);
  assert.deepEqual(parsed.platforms, ['ios', 'android']);
  assert.equal(parsed.bounds.minProfit, 1.5);
  assert.equal(parsed.bounds.maxSpend, 5);
  assert.equal(parsed.bounds.minPayout, 4);
  assert.equal(parsed.bounds.maxRoi, 500);
  assert.equal(parsed.bounds.minSpend, null);
  assert.equal(parsed.bounds.minProfitStrict, true);
  assert.equal(parsed.bounds.maxSpendStrict, false);
  assert.equal(parsed.bounds.minPayoutStrict, false);
  assert.equal(parsed.bounds.maxRoiStrict, true);
});

test('classifyOfferKind separates casino and finance offers from games and apps', () => {
  assert.equal(core.classifyOfferKind({ name: 'Spree Casino', categories: [] }), 'casino');
  assert.equal(core.classifyOfferKind({ name: 'Tang Luck', categories: ['casino'] }), 'casino');
  assert.equal(core.classifyOfferKind({ name: 'Mystery Box', steps: ['Spend $5 and wager it once'] }), 'casino');
  assert.equal(core.classifyOfferKind({ name: 'Varo Bank', categories: [] }), 'finance');
  assert.equal(core.classifyOfferKind({ name: 'Savings App', categories: ['save'] }), 'finance');
  assert.equal(core.classifyOfferKind({ name: 'SoFi - Become an Investor', steps: ['Make a first time deposit of $25'] }), 'finance');
  assert.equal(core.classifyOfferKind({ name: 'Merge Dragons', categories: ['puzzle'] }), 'app');
  assert.equal(core.classifyOfferKind({ name: 'Raid Shadow Legends', steps: ['Purchase the Daily Gem Pack ($9.99)'] }), 'app');
  assert.equal(core.classifyOfferKind({}), 'app');
  // Older cached offers have no kind field, so offerKind reads the text instead.
  assert.equal(core.offerKind({ name: 'Spree Casino', categories: [], purchaseMilestones: [] }), 'casino');
  assert.equal(core.offerKind({ name: 'FarmVille 3', categories: [], purchaseMilestones: [{ name: 'Spend $1.99' }] }), 'app');
});

test('selectOffers offerType "games" hides casino and finance offers', () => {
  const mixed = [
    offer('g', 'Merge Dragons', { ios: {} }, [step('Spend $1.99', 4)]),
    offer('c1', 'Lucky Slots Casino', { android: {} }, [step('Spend $4.99', 20)]),
    offer('f1', 'Varo Bank', { ios: {} }, [step('Make a first deposit purchase of $25', 40)]),
  ];
  assert.deepEqual(mixed.map((o) => o.kind), ['app', 'casino', 'finance']);
  assert.deepEqual(core.selectOffers(mixed, { ...base, sort: 'profit' }, new Set()).rows.map((r) => r.offer.id), ['c1', 'f1', 'g']);
  assert.deepEqual(core.selectOffers(mixed, { ...base, sort: 'profit', offerType: 'games' }, new Set()).rows.map((r) => r.offer.id), ['g']);
  assert.deepEqual(core.selectOffers(mixed, { ...base, mode: 'any', offerType: 'games' }, new Set()).rows, []);
});

test('boosted filter keeps only offers with boosted steps or a shown boost', () => {
  const plain = offer('p', 'Plain Game', { android: {} }, [step('Spend $1.99', 2.42)]);
  const stepBoost = offer('sb', 'Step Boost', { android: {} }, [step('Spend $1.99', 2, { boost: 0.5 })]);
  const displayBoost = offer('db', 'Shown Boost', { ios: {} }, [step('Spend $2.99', 4)], { boost_display: '+25%' });
  const fullBoost = offer('fb', 'Full Boost', { ios: {} }, [step('Spend $4.99', 5)], { boost_full: 0.1 });
  const list = [plain, stepBoost, displayBoost, fullBoost];

  assert.equal(plain.boosted, false);
  assert.equal(stepBoost.boosted, true);
  assert.equal(stepBoost.maxBoost, 0.5);
  assert.equal(stepBoost.purchaseMilestones[0].boost, 0.5);
  assert.equal(stepBoost.purchaseMilestones[0].payout, 3);
  assert.equal(displayBoost.boosted, true);
  assert.equal(displayBoost.boostDisplay, '+25%');
  assert.equal(fullBoost.boosted, true);
  assert.equal(fullBoost.purchaseMilestones[0].boost, 0.1);
  assert.equal(fullBoost.purchaseMilestones[0].payout, 5.5);

  assert.equal(core.isBoostedOffer(plain), false);
  assert.equal(core.isBoostedOffer(stepBoost), true);
  assert.equal(core.isBoostedOffer({ name: 'Old', boostDisplay: '+10%' }), true);
  assert.equal(core.isBoostedOffer({ name: 'Old', purchaseMilestones: [{ boost: 0.2 }] }), true);
  assert.equal(core.isBoostedOffer({ name: 'Old', boostDisplay: '', purchaseMilestones: [] }), false);

  const boosted = core.selectOffers(list, { ...base, sort: 'profit', boostOnly: true }, new Set());
  assert.deepEqual(boosted.rows.map((r) => r.offer.id).sort(), ['db', 'fb', 'sb']);
  const all = core.selectOffers(list, { ...base, sort: 'profit', boostOnly: false }, new Set());
  assert.equal(all.rows.length, 4);
  // The boost filter combines with the games and apps filter.
  const casinoBoost = offer('cb', 'Lucky Slots Casino', { android: {} }, [step('Spend $4.99', 10, { boost: 0.5 })]);
  const mixed = core.selectOffers(list.concat([casinoBoost]), { ...base, boostOnly: true, offerType: 'games' }, new Set());
  assert.deepEqual(mixed.rows.map((r) => r.offer.id).sort(), ['db', 'fb', 'sb']);
});

test('badgeForOffer shows best profit, any-purchase payout or nothing', () => {
  const a = OFFERS[0];
  const badgeA = core.badgeForOffer(a);
  assert.equal(badgeA.text, '+$4.01');
  assert.equal(badgeA.kind, 'profit');

  const c = OFFERS[2];
  const badgeC = core.badgeForOffer(c);
  assert.equal(badgeC.text, 'ANY $20.00');
  assert.equal(badgeC.kind, 'any');

  assert.equal(core.badgeForOffer(OFFERS[3]), null);
});

test('formatting helpers handle money, ROI and platform labels', () => {
  assert.equal(core.fmtMoney(4), '$4.00');
  assert.equal(core.fmtMoney(1234.5), '$1,234.50');
  assert.equal(core.fmtSignedMoney(2.01), '+$2.01');
  assert.equal(core.fmtSignedMoney(-0.5), '-$0.50');
  assert.equal(core.fmtRoi(101.005), '101%');
  assert.equal(core.fmtPercent(101.005), '101%');
  assert.equal(core.fmtPercent(21.608), '21.6%');
  assert.deepEqual(core.platformLabels(['android', 'ios']), ['Android', 'iOS']);
});
