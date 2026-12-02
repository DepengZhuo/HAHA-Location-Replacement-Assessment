const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const SRC = path.join(__dirname, '../src/js');

function loadContext(files, extra) {
  const context = Object.assign({
    console, Math, Date, isFinite, Number, String, parseFloat,
    app: { lang: 'en' }
  }, extra || {});
  vm.createContext(context);
  for (const file of files) {
    vm.runInContext(fs.readFileSync(path.join(SRC, file), 'utf8'), context, { filename: file });
  }
  return context;
}

function calcContext() {
  return loadContext(['config.js', 'utils.js', 'i18n.js', 'calc.js']);
}

function closeTo(actual, expected, epsilon) {
  assert.ok(Math.abs(actual - expected) <= (epsilon || 1e-9), `${actual} != ${expected}`);
}

function validProject(ctx) {
  const p = ctx.createBlankProject('Test Location');
  p.machine = { type: 'snack', age: 5, condition: 'good', monitoring: 'yes', payments: ['card', 'mobile'] };
  p.diag = { q1: 0, q2: 0, q3: 0, q4: 0, q5: 0, q6: 0 };
  p.baseline.monthlySales = 3000;
  p.baseline.monthlyOrders = 900;
  p.baseline.actualAov = 3000 / 900;
  p.baseline.aovSource = 'aov';
  p.baseline.profitMode = 'actual';
  p.baseline.actualProfit = 600;
  return p;
}

test('new and sample projects share the final growth defaults', () => {
  const ctx = calcContext();
  const blank = ctx.createBlankProject('Blank');
  const sample = ctx.createSampleProject();
  const keys = ['variety', 'basket', 'stock', 'payment'];

  assert.deepEqual(keys.map(k => blank.uplift[k].accept), ['yes', 'yes', 'yes', 'yes']);
  assert.deepEqual(keys.map(k => blank.uplift[k].pct), [12, 12, 8, 8]);
  assert.deepEqual(keys.map(k => sample.uplift[k].accept), ['yes', 'yes', 'yes', 'yes']);
  assert.deepEqual(keys.map(k => sample.uplift[k].pct), [12, 12, 8, 8]);
  assert.equal(vm.runInContext('UPLIFT_MATRIX_VERSION', ctx), 4);
  assert.equal(blank.invest.finance.enabled, false);
  assert.equal(sample.invest.finance.enabled, true);
  assert.deepEqual(
    JSON.parse(JSON.stringify(sample.invest.finance)),
    { enabled: true, downPct: 10, term: 12, apr: 0, docFee: 50 }
  );
});

test('four Supported drivers produce 28% order growth, 12% AOV growth and 43.36% total growth', () => {
  const ctx = calcContext();
  const p = ctx.createSampleProject();
  const m = ctx.compute(p);

  assert.equal(m.growth.orderPct, 28);
  assert.equal(m.growth.aovPct, 12);
  assert.equal(m.growth.projectedAov, p.baseline.actualAov * 1.12);
  closeTo(m.haha.monthlyOrders, p.baseline.monthlyOrders * 1.28, 1e-9);
  closeTo(m.haha.sales, m.haha.monthlyOrders * m.growth.projectedAov, 1e-9);
  closeTo(m.growth.totalRevenueGrowthPct, 43.36, 1e-9);
  closeTo(m.haha.sales, p.baseline.monthlySales * 1.4336, 1e-9);
  assert.ok(m.growth.totalRevenueGrowthPct > 40, 'growth is compounded, not capped at 40%');
});

test('To Validate and Not Included growth values use the new 6/6/4/4 and 0 defaults', () => {
  const ctx = calcContext();
  const p = validProject(ctx);

  p.uplift._matrixVersion = 3;
  ['variety', 'basket', 'stock', 'payment'].forEach(k => {
    p.uplift[k].accept = 'partial';
    p.uplift[k].custom = false;
  });
  ctx.syncUpliftBase(p, false);
  assert.deepEqual(
    ['variety', 'basket', 'stock', 'payment'].map(k => p.uplift[k].pct),
    [6, 6, 4, 4]
  );

  p.uplift._matrixVersion = 3;
  ['variety', 'basket', 'stock', 'payment'].forEach(k => {
    p.uplift[k].accept = 'no';
    p.uplift[k].custom = false;
  });
  ctx.syncUpliftBase(p, false);
  assert.deepEqual(
    ['variety', 'basket', 'stock', 'payment'].map(k => p.uplift[k].pct),
    [0, 0, 0, 0]
  );

  ctx.syncUpliftBase(p, true);
  assert.deepEqual(
    ['variety', 'basket', 'stock', 'payment'].map(k => p.uplift[k].pct),
    [12, 12, 8, 8]
  );
  assert.deepEqual(
    ['variety', 'basket', 'stock', 'payment'].map(k => p.uplift[k].accept),
    ['yes', 'yes', 'yes', 'yes']
  );
});

test('all four growth percentages are editable and uncapped', () => {
  const ctx = calcContext();
  const p = ctx.createSampleProject();
  p.uplift.variety = { accept: 'yes', pct: 20, custom: true };
  p.uplift.basket = { accept: 'yes', pct: 5, custom: true };
  p.uplift.stock = { accept: 'yes', pct: 0, custom: true };
  p.uplift.payment = { accept: 'yes', pct: 0, custom: true };
  const m = ctx.compute(p);
  assert.equal(m.growth.orderPct, 20);
  assert.equal(m.growth.aovPct, 5);
  closeTo(m.growth.totalRevenueGrowthPct, (1.2 * 1.05 - 1) * 100, 1e-9);
});

test('projected orders, projected AOV and projected sales are internally consistent', () => {
  const ctx = calcContext();
  const p = ctx.createSampleProject();
  const m = ctx.compute(p);
  closeTo(m.haha.monthlyOrders, m.old.monthlyOrders * (1 + m.growth.orderPct / 100), 1e-9);
  closeTo(m.haha.aov, m.old.aov * (1 + m.growth.aovPct / 100), 1e-9);
  closeTo(m.haha.sales, m.haha.monthlyOrders * m.haha.aov, 1e-9);
  closeTo(m.growth.totalRevenueGrowth, m.haha.sales - m.old.sales, 1e-9);
});

test('sample uses the linked Actual AOV $1.57 instead of a hard-coded order/AOV pair', () => {
  const ctx = calcContext();
  const p = ctx.createSampleProject();
  assert.equal(p.baseline.monthlySales, 1500);
  assert.equal(p.baseline.actualAov, 1.57);
  closeTo(p.baseline.monthlyOrders, 1500 / 1.57, 1e-9);
  closeTo(ctx.compute(p).old.monthlyOrders, 1500 / 1.57, 1e-9);
});

test('Monthly Sales anchors bidirectional Monthly Orders and Actual AOV sync', () => {
  const ctx = calcContext();
  const p = ctx.createBlankProject('AOV Link');
  p.baseline.monthlySales = 1500;

  ctx.syncBaselineAov(p, 'sales');
  assert.equal(p.baseline.actualAov, 1.57);
  closeTo(p.baseline.monthlyOrders, 1500 / 1.57, 1e-9);

  p.baseline.monthlyOrders = 750;
  ctx.syncBaselineAov(p, 'orders');
  assert.equal(p.baseline.actualAov, 2);
  assert.equal(p.baseline.aovSource, 'orders');

  p.baseline.monthlySales = 1600;
  ctx.syncBaselineAov(p, 'sales');
  assert.equal(p.baseline.monthlyOrders, 750);
  assert.equal(p.baseline.actualAov, 2.13);

  p.baseline.actualAov = 1.57;
  ctx.syncBaselineAov(p, 'aov');
  closeTo(p.baseline.monthlyOrders, 1600 / 1.57, 1e-9);
  assert.equal(p.baseline.actualAov, 1.57);
  assert.equal(p.baseline.aovSource, 'aov');
});

test('clearing AOV or orders stays incomplete instead of inventing a value', () => {
  const ctx = calcContext();
  const p = ctx.createSampleProject();
  p.baseline.actualAov = 0;
  let m = ctx.compute(p);
  assert.equal(m.old.aov, 0);
  assert.equal(m.hasData, false);
  assert.ok(ctx.validateStep2(p).missing.includes('actualAov'));

  const q = ctx.createSampleProject();
  q.baseline.monthlyOrders = 0;
  m = ctx.compute(q);
  assert.equal(m.old.monthlyOrders, 0);
  assert.equal(m.old.dailyOrders, 0);
  assert.equal(m.hasData, false);
  assert.ok(ctx.validateStep2(q).missing.includes('monthlyOrders'));
});

test('sample finance uses total investment and rounds both finance paybacks up', () => {
  const ctx = calcContext();
  const p = ctx.createSampleProject();
  const m = ctx.compute(p);

  assert.equal(m.finance.totalInvestment, 4799);
  assert.equal(m.finance.totalInterest, 0);
  closeTo(m.finance.payment, 356.175, 1e-9);
  assert.equal(m.finance.standalonePayback, Math.ceil(4799 / m.haha.profit));
  assert.equal(m.finance.incrementalPayback, Math.ceil(4799 / m.invest.delta));
  assert.equal(m.finance.standalonePayback, 7);
  assert.equal(m.finance.incrementalPayback, 16);
  assert.ok(Number.isInteger(m.finance.standalonePayback));
  assert.ok(Number.isInteger(m.finance.incrementalPayback));
});

test('finance paybacks ignore down payment and initial cash outlay', () => {
  const ctx = calcContext();
  const p = ctx.createSampleProject();
  p.invest.finance = { enabled: true, downPct: 0, term: 12, apr: 0, docFee: 50 };
  const zeroDown = ctx.compute(p);

  p.invest.finance = { enabled: true, downPct: 80, term: 12, apr: 0, docFee: 50 };
  const highDown = ctx.compute(p);

  assert.equal(zeroDown.finance.totalInvestment, highDown.finance.totalInvestment);
  assert.equal(zeroDown.finance.standalonePayback, highDown.finance.standalonePayback);
  assert.equal(zeroDown.finance.incrementalPayback, highDown.finance.incrementalPayback);
  assert.notEqual(zeroDown.finance.cashDueAtSigning, highDown.finance.cashDueAtSigning);
});

test('finance total investment includes interest and documentation fee exactly once', () => {
  const ctx = calcContext();
  const p = ctx.createSampleProject();
  p.invest.finance = { enabled: true, downPct: 10, term: 12, apr: 9.99, docFee: 50 };
  const base = ctx.compute(p);
  closeTo(base.finance.totalInvestment, p.invest.finalPrice === '' ? 4749 + base.finance.totalInterest + 50 : base.invest.total + base.finance.totalInterest + 50, 1e-6);
  assert.ok(base.finance.totalInterest > 0);

  p.invest.finance.docFee = 150;
  const higherFee = ctx.compute(p);
  closeTo(higherFee.finance.totalInvestment - base.finance.totalInvestment, 100, 1e-6);
  closeTo(higherFee.finance.totalInterest, base.finance.totalInterest, 1e-9);
  closeTo(higherFee.finance.payment, base.finance.payment, 1e-9);
});

test('finance paybacks are N/A when the denominator is not positive', () => {
  const ctx = calcContext();
  const p = validProject(ctx);
  p.baseline.actualProfit = 100000;
  p.uplift.variety = { accept: 'no', pct: 0, custom: false };
  p.uplift.basket = { accept: 'no', pct: 0, custom: false };
  p.uplift.stock = { accept: 'no', pct: 0, custom: false };
  p.uplift.payment = { accept: 'no', pct: 0, custom: false };
  p.invest.finance = { enabled: true, downPct: 10, term: 12, apr: 0, docFee: 50 };
  const m = ctx.compute(p);
  assert.ok(m.invest.delta <= 0);
  assert.equal(m.finance.incrementalPayback, Infinity);
  assert.equal(ctx.financePaybackText(m, m.finance.incrementalPayback), ctx.t('s2.paybackUnavailable'));
});

test('stress test uses the same projected P&L and finance payback basis', () => {
  const ctx = calcContext();
  const p = ctx.createSampleProject();
  const m = ctx.compute(p);
  closeTo(m.stress[0].profit, m.haha.profit, 1e-8);
  closeTo(m.stress[0].delta, m.invest.delta, 1e-8);
  closeTo(m.stress[0].incrementalCashFlow, m.finance.monthlyIncrementalCashFlow, 1e-8);
  assert.equal(m.stress[0].payback, m.finance.incrementalPayback);
  assert.ok(m.stress[2].profit < m.stress[1].profit);
  assert.ok(m.stress[1].profit < m.stress[0].profit);
});

test('break-even is completely removed from the calculation and rendering', () => {
  const ctx = loadContext(['config.js', 'utils.js', 'i18n.js', 'calc.js', 'ui-step2.js', 'ui-report.js']);
  ctx.project = ctx.createSampleProject();
  ctx.model = ctx.compute(ctx.project);
  assert.equal('breakEven' in ctx.model, false);
  const page = vm.runInContext('renderStep2(project)', ctx);
  const report = vm.runInContext('reportDocumentHtml(project, model)', ctx);
  assert.doesNotMatch(page, /breakEvenHost|Break-even/i);
  assert.doesNotMatch(report, /Break-even/i);
  assert.doesNotMatch(report, /Required sales growth/i);
});

test('Step 2 renders the four editable percentage cards and no basket AOV inputs', () => {
  const ctx = loadContext(['config.js', 'utils.js', 'i18n.js', 'calc.js', 'ui-step2.js', 'ui-report.js']);
  ctx.project = ctx.createSampleProject();
  ctx.model = ctx.compute(ctx.project);
  const page = vm.runInContext('renderStep2(project)', ctx);
  assert.match(page, /data-bind="uplift\.variety\.pct"/);
  assert.match(page, /data-bind="uplift\.basket\.pct"/);
  assert.match(page, /data-bind="uplift\.stock\.pct"/);
  assert.match(page, /data-bind="uplift\.payment\.pct"/);
  assert.doesNotMatch(page, /uplift\.basketAov\./);
  assert.doesNotMatch(page, /basket-aov-options/);
  assert.match(page, /Reset Growth Assumptions/);
});

test('report uses percentage growth and finance investment payback labels', () => {
  const ctx = loadContext(['config.js', 'utils.js', 'i18n.js', 'calc.js', 'ui-step2.js', 'ui-report.js']);
  ctx.project = ctx.createSampleProject();
  ctx.model = ctx.compute(ctx.project);
  const report = vm.runInContext('reportDocumentHtml(project, model)', ctx);
  assert.match(report, /12\.0%/);
  assert.match(report, /43\.360%/);
  assert.match(report, /Standalone Finance Payback/);
  assert.match(report, /Incremental Finance Payback/);
  assert.doesNotMatch(report, /\$2\.45|\$2\.20|Cantaloupe/);
});

test('store normalization removes legacy basket AOV benchmarks and refreshes the matrix', () => {
  const storage = new Map();
  const ctx = loadContext(['config.js', 'utils.js', 'i18n.js', 'calc.js', 'store.js'], {
    window: { localStorage: {
      setItem: (key, value) => storage.set(key, String(value)),
      getItem: key => storage.has(key) ? storage.get(key) : null,
      removeItem: key => storage.delete(key)
    } }
  });

  const migrated = ctx.normalizeProject({
    meta: { locationName: 'Legacy' },
    baseline: { monthlySales: 1200, monthlyOrders: 400, actualAov: 3, profitMode: 'actual' },
    uplift: {
      _baseQ: 1,
      _matrixVersion: 3,
      variety: { accept: 'yes', pct: 6, custom: false },
      basket: { accept: 'yes', pct: 0, custom: false },
      stock: { accept: 'yes', pct: 4, custom: false },
      payment: { accept: 'yes', pct: 3, custom: false },
      basketAov: { supported: 2.45, toValidate: 2.2, notIncluded: 3 },
      basketAovCustom: { supported: false, toValidate: false, notIncluded: false }
    }
  });
  assert.equal(migrated.uplift.basketAov, undefined);
  assert.equal(migrated.uplift.basketAovCustom, undefined);
  ctx.syncUpliftBase(migrated, false);
  assert.deepEqual(
    ['variety', 'basket', 'stock', 'payment'].map(k => migrated.uplift[k].pct),
    [12, 12, 8, 8]
  );

  const noAov = ctx.normalizeProject({
    meta: { locationName: 'No AOV' },
    baseline: { monthlySales: 1200, monthlyOrders: 400 }
  });
  assert.equal(noAov.baseline.actualAov, 3);
  assert.equal(noAov.baseline.monthlyOrders, 400);

  const aovDefault = ctx.normalizeProject({
    meta: { locationName: 'Default AOV' },
    baseline: { monthlySales: 1500, monthlyOrders: '', actualAov: 1.57 }
  });
  closeTo(aovDefault.baseline.monthlyOrders, 1500 / 1.57, 1e-9);
});

test('dashboard average payback excludes unavailable projects and shows the count', () => {
  const storage = new Map();
  const ctx = loadContext(['config.js', 'utils.js', 'i18n.js', 'calc.js', 'store.js', 'ui-pages.js'], {
    window: { localStorage: {
      setItem: (key, value) => storage.set(key, String(value)),
      getItem: key => storage.has(key) ? storage.get(key) : null,
      removeItem: key => storage.delete(key)
    } }
  });
  const sample = ctx.createSampleProject();
  const incomplete = ctx.createBlankProject('Incomplete');
  vm.runInContext('app.projects = [__sample, __incomplete]; app.activeId = __sample.id;', Object.assign(ctx, { __sample: sample, __incomplete: incomplete }));
  const html = vm.runInContext('renderDashboard()', ctx);
  assert.match(html, /Average of 1 projects/);
  assert.doesNotMatch(html, /Infinity|NaN/);
});

test('existing model recommendation, validation and export behavior remains intact', () => {
  const ctx = calcContext();
  const cases = [
    [9.99, 'mini360'], [10, 'plus440'], [17.99, 'plus440'],
    [18, 'pro542'], [34.99, 'pro542'], [35, 'max660'],
    [55, 'max660'], [55.01, 'ultra1200']
  ];
  for (const [orders, expected] of cases) {
    assert.equal(ctx.recommendedModel(orders, 'snack', 'office'), expected);
  }
  assert.equal(ctx.recommendedModel(35, 'snack', 'hotel'), 'max620s');
  assert.equal(ctx.recommendedModel(60, 'frozen', 'hotel'), 'freezer550');

  const sample = ctx.createSampleProject();
  assert.equal(ctx.validateStep2(sample).ok, true);
  sample.baseline.actualAov = 0;
  assert.ok(ctx.validateStep2(sample).missing.includes('actualAov'));

  const exportStorage = new Map();
  const exportCtx = loadContext(['config.js', 'utils.js', 'i18n.js', 'calc.js', 'store.js'], {
    window: { localStorage: {
      setItem: (key, value) => exportStorage.set(key, String(value)),
      getItem: key => exportStorage.has(key) ? exportStorage.get(key) : null,
      removeItem: key => exportStorage.delete(key)
    } }
  });
  const normalized = exportCtx.createSampleProject();
  vm.runInContext('app.projects = [__p]; app.activeId = __p.id;', Object.assign(exportCtx, { __p: normalized }));
  assert.equal(exportCtx.saveState(), true);
  const payload = exportCtx.exportAllPayload();
  assert.equal(payload.projects[0].baseline.actualAov, 1.57);
  assert.equal(payload.appVersion, '2.7');
});
