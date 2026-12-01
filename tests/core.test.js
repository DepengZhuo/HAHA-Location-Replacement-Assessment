const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const context = {
  console, Math, Date, isFinite, Number, String, parseFloat,
  todayStr: () => '2026-11-27',
  t: (key) => key,
  round1: (value) => Math.round(value * 10) / 10,
  money: (value) => '$' + Number(value || 0).toFixed(2),
  signedMoney: (value) => '$' + Number(value || 0).toFixed(2),
  pct: (value) => Number(value || 0).toFixed(1) + '%',
  nf: (value) => String(value),
  monthsFmt: (value) => String(value),
  esc: (value) => String(value)
};
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/js/config.js'), 'utf8'), context);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/js/calc.js'), 'utf8'), context);

function validProject() {
  const p = context.createBlankProject('Test Location');
  p.machine = { type: 'snack', age: 5, condition: 'good', monitoring: 'yes', payments: ['card', 'mobile'] };
  p.diag = { q1: 0, q2: 0, q3: 0, q4: 0, q5: 0, q6: 0 };
  p.baseline.monthlySales = 3000;
  p.baseline.monthlyOrders = 900;
  p.baseline.profitMode = 'actual';
  p.baseline.actualProfit = 600;
  return p;
}

test('new projects initialize tentative growth recommendations at 50%', () => {
  const p = validProject();
  context.syncUpliftBase(p, false);
  const m = context.compute(p);
  assert.deepEqual(
    ['variety', 'basket', 'stock', 'payment'].map(k => p.uplift[k].pct),
    [3.5, 2.5, 2.5, 1.5]
  );
  assert.deepEqual(
    ['variety', 'basket', 'stock', 'payment'].map(k => p.uplift[k].accept),
    ['partial', 'partial', 'partial', 'partial']
  );
  assert.equal(m.growth.totalRevenueGrowthPct, 10.1875);
});

test('legacy zero-growth projects migrate to tentative recommendations', () => {
  const p = validProject();
  p.uplift.initialized = true;
  p.uplift._baseQ = 0;
  for (const key of ['variety', 'basket', 'stock', 'payment']) {
    p.uplift[key] = { accept: 'no', pct: 0, custom: false };
  }
  context.syncUpliftBase(p, false);
  assert.deepEqual(
    ['variety', 'basket', 'stock', 'payment'].map(k => p.uplift[k].pct),
    [3.5, 2.5, 2.5, 1.5]
  );
  assert.deepEqual(
    ['variety', 'basket', 'stock', 'payment'].map(k => p.uplift[k].accept),
    ['partial', 'partial', 'partial', 'partial']
  );
});

test('daily-order model thresholds and boundaries are exact', () => {
  const cases = [
    [9.99, 'mini360'], [10, 'plus440'], [17.99, 'plus440'],
    [18, 'pro542'], [34.99, 'pro542'], [35, 'max660'],
    [55, 'max660'], [55.01, 'ultra1200']
  ];
  for (const [orders, expected] of cases) {
    assert.equal(context.recommendedModel(orders, 'snack', 'office'), expected);
  }
  assert.equal(context.recommendedModel(35, 'snack', 'hotel'), 'max620s');
  assert.equal(context.recommendedModel(60, 'frozen', 'hotel'), 'freezer550');
});

test('growth forecast does not silently upgrade the current-demand recommendation', () => {
  const p = validProject();
  p.uplift.variety.pct = 12;
  p.uplift.basket.pct = 10;
  p.uplift.stock.pct = 8;
  p.uplift.payment.pct = 5;
  const m = context.compute(p);
  assert.equal(m.invest.recDailyOrders, 30);
  assert.equal(m.invest.recModelId, 'pro542');
  assert.equal(m.invest.forecastModelId, 'max660');
  assert.ok(m.warnings.some(w => w.code === 'forecastCapacity'));
});

test('manual selected model is distinct from automatic recommendation', () => {
  const p = validProject();
  p.invest.modelManual = true;
  p.invest.modelId = 'mini360';
  const m = context.compute(p);
  assert.equal(m.invest.model.id, 'mini360');
  assert.equal(m.invest.recModel.id, 'pro542');
});

test('100% stress case matches projected P&L and stress delta compares with current profit', () => {
  const p = validProject();
  p.uplift.variety.pct = 10;
  const m = context.compute(p);
  assert.ok(Math.abs(m.stress[0].profit - m.haha.profit) < 1e-8);
  assert.ok(Math.abs(m.stress[0].delta - m.invest.delta) < 1e-8);
  assert.equal(m.stress[2].delta, m.stress[2].profit - m.old.profit);
});

test('old-machine profit above sales produces a warning instead of silent correction', () => {
  const p = validProject();
  p.baseline.actualProfit = 3500;
  const m = context.compute(p);
  assert.equal(m.old.profit, 3500);
  assert.ok(m.warnings.some(w => w.code === 'profitExceedsSales'));
});

test('negative machine age cannot complete Step 01', () => {
  const p = validProject();
  p.machine.age = -1;
  assert.equal(context.compute(p).step1Complete, false);
});

test('resetting growth assumptions restores tentative 50% recommendations', () => {
  const p = validProject();
  for (const key of ['variety', 'basket', 'stock', 'payment']) {
    p.uplift[key].pct = 12;
    p.uplift[key].accept = 'yes';
    p.uplift[key].custom = true;
  }
  context.syncUpliftBase(p, true);
  for (const [key, expected] of Object.entries({
    variety: 3.5, basket: 2.5, stock: 2.5, payment: 1.5
  })) {
    assert.equal(p.uplift[key].pct, expected);
    assert.equal(p.uplift[key].accept, 'partial');
    assert.equal(p.uplift[key].custom, false);
  }
});

test('old-machine maintenance cost is included only in itemized profit mode', () => {
  const p = validProject();
  p.site.deal = 'none';
  p.baseline.profitMode = 'detail';
  p.baseline.cogsRate = 0;
  p.baseline.cashlessShare = 0;
  p.baseline.cardFee = 0;
  p.baseline.readerFee = 0;
  p.baseline.platform = 0;
  p.baseline.other = 0;
  p.baseline.maintenance = 125;
  let m = context.compute(p);
  assert.equal(m.old.cost, 125);
  assert.equal(m.old.profit, 2875);

  p.baseline.profitMode = 'actual';
  p.baseline.actualProfit = 600;
  m = context.compute(p);
  assert.equal(m.old.profit, 600, 'actual profit must not be reduced a second time');
});

test('additional HAHA monthly costs reduce profit dollar-for-dollar', () => {
  const p = validProject();
  p.site.deal = 'none';
  p.haha.cogsRate = 0;
  p.haha.processing = 0;
  p.haha.shrinkage = 0;
  p.haha.saas = 0;
  p.haha.sim = 0;
  p.haha.pos = 0;
  p.haha.maintenance = 0;
  p.haha.other = 0;
  p.haha.aiPerOrder = 0;
  const before = context.compute(p);
  p.haha.extraCosts = [{ name: 'Insurance', amount: 25 }, { name: 'Electricity', amount: 35 }];
  const after = context.compute(p);
  assert.equal(after.haha.extraCostTotal, 60);
  assert.equal(before.haha.profit - after.haha.profit, 60);
});

test('editable equipment price and freight amount drive net investment', () => {
  const p = validProject();
  p.invest.modelManual = true;
  p.invest.modelId = 'pro542';
  p.invest.finalPrice = 4000;
  p.invest.finalPriceModelId = 'pro542';
  p.invest.freight = true;
  p.invest.freightAmount = 500;
  p.invest.install = 100;
  p.invest.removal = 20;
  p.invest.tradeIn = 300;
  let m = context.compute(p);
  assert.equal(m.invest.equipment, 4000);
  assert.equal(m.invest.freight, 500);
  assert.equal(m.invest.total, 4320);

  p.invest.freightAmount = 0;
  m = context.compute(p);
  assert.equal(m.invest.freight, 0, 'explicit zero freight must be respected');
  assert.equal(m.invest.total, 3820);
});

test('financed cash flow below old profit prevents Strong verdict', () => {
  const p = validProject();
  p.site.deal = 'none';
  p.baseline.profitMode = 'actual';
  p.baseline.actualProfit = 2000;
  p.uplift.variety.pct = 0;
  p.uplift.basket.pct = 0;
  p.uplift.stock.pct = 0;
  p.uplift.payment.pct = 0;
  p.haha.cogsRate = 0;
  p.haha.processing = 0;
  p.haha.shrinkage = 0;
  p.haha.saas = 0;
  p.haha.sim = 0;
  p.haha.pos = 0;
  p.haha.maintenance = 0;
  p.haha.other = 0;
  p.haha.aiPerOrder = 0;
  p.invest.modelManual = true;
  p.invest.modelId = 'pro542';
  p.invest.finalPrice = 13200;
  p.invest.finalPriceModelId = 'pro542';
  p.invest.freight = false;
  p.invest.install = 0;
  p.invest.removal = 0;
  p.invest.tradeIn = 0;
  p.invest.finance = { enabled: true, downPct: 0, term: 12, apr: 0, docFee: 0 };
  const m = context.compute(p);
  assert.ok(m.invest.payback <= 24);
  assert.ok(m.finance.coverage >= 1.5);
  assert.ok(m.finance.vsOldCash < 0);
  assert.equal(m.verdict, 'positive');
  assert.ok(m.warnings.some(w => w.code === 'cashBelowOld'));
});

test('break-even growth returns a minimum growth level or a clear capped-unavailable state', () => {
  const p = validProject();
  p.site.deal = 'none';
  p.baseline.profitMode = 'actual';
  p.baseline.actualProfit = 3500;
  p.uplift.variety.pct = 20;
  p.uplift.basket.pct = 10;
  p.uplift.stock.pct = 0;
  p.uplift.payment.pct = 0;
  p.haha.cogsRate = 0;
  p.haha.processing = 0;
  p.haha.shrinkage = 0;
  p.haha.saas = 0;
  p.haha.sim = 0;
  p.haha.pos = 0;
  p.haha.maintenance = 0;
  p.haha.other = 0;
  p.haha.aiPerOrder = 0;
  const m = context.compute(p);
  assert.equal(m.breakEven.operating.achievable, true);
  assert.ok(Math.abs(m.breakEven.operating.profit - p.baseline.actualProfit) < 1e-6);
  assert.ok(m.breakEven.operating.orderPct <= 40);
  assert.ok(m.breakEven.operating.aovPct <= 25);

  p.uplift.variety.pct = 0;
  p.uplift.basket.pct = 0;
  p.baseline.actualProfit = 4000;
  const capped = context.compute(p);
  assert.equal(capped.breakEven.operating.achievable, false);
  assert.equal(capped.breakEven.operating.reason, 'growthCaps');
});

test('estimated-order projects can validate without manually entered order count', () => {
  const p = validProject();
  p.baseline.monthlyOrders = 0;
  p.baseline.ordersEstimated = true;
  p.baseline.estimatedAov = 3.25;
  assert.equal(context.validateStep2(p).ok, true);
});


test('legacy v2.4 projects receive safe defaults for new v2.5 fields', () => {
  const storage = new Map();
  const storeContext = {
    console, Math, Date, isFinite, Number, String, parseFloat,
    todayStr: () => '2026-11-30',
    num: value => { const n = Number.parseFloat(value); return Number.isFinite(n) ? n : 0; },
    window: { localStorage: {
      setItem: (key, value) => storage.set(key, String(value)),
      getItem: key => storage.has(key) ? storage.get(key) : null,
      removeItem: key => storage.delete(key)
    } }
  };
  vm.createContext(storeContext);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/js/config.js'), 'utf8'), storeContext);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/js/utils.js'), 'utf8'), storeContext);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/js/store.js'), 'utf8'), storeContext);

  const migrated = storeContext.normalizeProject({
    id: 'legacy-project',
    schemaVersion: 2,
    meta: { locationName: 'Legacy Location' },
    baseline: { monthlySales: 1200, monthlyOrders: 400, profitMode: 'detail', other: 75 },
    haha: { maintenance: 15, other: 0 },
    invest: { freight: true, finance: { enabled: false } }
  });

  assert.equal(migrated.schemaVersion, 3);
  assert.equal(migrated.baseline.estimatedAov, 2.5);
  assert.equal(migrated.baseline.ordersEstimated, false, 'legacy actual orders remain actual');
  assert.equal(migrated.baseline.maintenance, 0);
  assert.equal(migrated.baseline.other, 75);
  assert.equal(migrated.haha.maintenance, 15);
  assert.equal(migrated.haha.other, 0);
  assert.equal(migrated.haha.extraCosts.length, 0);
  assert.equal(migrated.invest.finalPrice, '');
  assert.equal(migrated.invest.freightAmount, 250);

  const noOrderBaseline = storeContext.normalizeProject({
    id: 'blank-orders-project',
    meta: { locationName: 'Estimated Location' },
    baseline: { monthlySales: 1200, monthlyOrders: '', estimatedAov: 3 }
  });
  assert.equal(noOrderBaseline.baseline.ordersEstimated, true);
  assert.equal(noOrderBaseline.baseline.monthlyOrders, 400);
});

test('financed cash-flow break-even includes the monthly payment in its target', () => {
  const p = validProject();
  p.site.deal = 'none';
  p.baseline.profitMode = 'actual';
  p.baseline.actualProfit = 400;
  p.uplift.variety.pct = 20;
  p.uplift.basket.pct = 10;
  p.uplift.stock.pct = 0;
  p.uplift.payment.pct = 0;
  p.haha.cogsRate = 90;
  p.haha.processing = 0;
  p.haha.shrinkage = 0;
  p.haha.saas = 0;
  p.haha.sim = 0;
  p.haha.pos = 0;
  p.haha.maintenance = 0;
  p.haha.other = 0;
  p.haha.aiPerOrder = 0;
  p.invest.modelManual = true;
  p.invest.modelId = 'pro542';
  p.invest.finalPrice = 600;
  p.invest.finalPriceModelId = 'pro542';
  p.invest.freight = false;
  p.invest.finance = { enabled: true, downPct: 0, term: 12, apr: 0, docFee: 0 };
  const m = context.compute(p);
  assert.equal(m.breakEven.cashFlow.achievable, true);
  assert.ok(Math.abs(m.breakEven.cashFlow.profit - (p.baseline.actualProfit + m.finance.payment)) < 1e-5);
});

test('loaded sample case reports zero break-even sales growth when zero-growth HAHA profit already exceeds current profit', () => {
  const p = context.createSampleProject();
  const m = context.compute(p);
  assert.equal(m.old.profit, 500);
  assert.ok(m.haha.zeroGrowthProfit >= m.old.profit);
  assert.equal(m.breakEven.operating.achievable, true);
  assert.equal(m.breakEven.operating.salesPct, 0);
});

test('startup restores saved projects after calculation helpers load', () => {
  const savedProjects = new Map([
    ['haha_replace_v22_projects', JSON.stringify([{
      id: 'saved-project',
      meta: { locationName: 'Saved Location' },
      baseline: { monthlySales: 1000, monthlyOrders: 400, estimatedAov: 2.5 }
    }])]
  ]);
  const startupContext = {
    console, Math, Date, isFinite, Number, String, parseFloat,
    window: { localStorage: {
      setItem: (key, value) => savedProjects.set(key, String(value)),
      getItem: key => savedProjects.has(key) ? savedProjects.get(key) : null,
      removeItem: key => savedProjects.delete(key)
    } }
  };
  vm.createContext(startupContext);
  for (const file of ['config.js', 'utils.js', 'i18n.js', 'calc.js', 'store.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, `../src/js/${file}`), 'utf8'), startupContext);
  }

  assert.equal(vm.runInContext('app.projects.length', startupContext), 1);
  assert.equal(vm.runInContext('app.projects[0].meta.locationName', startupContext), 'Saved Location');
  assert.equal(vm.runInContext('app.storageError', startupContext), false);
});
