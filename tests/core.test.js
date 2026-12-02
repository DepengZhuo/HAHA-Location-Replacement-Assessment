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
  p.baseline.actualAov = 3000 / 900;
  p.uplift.basketAov.toValidate = 3000 / 900;
  p.uplift.basketAov.notIncluded = 3000 / 900;
  p.baseline.profitMode = 'actual';
  p.baseline.actualProfit = 600;
  return p;
}

test('new projects initialize supported growth recommendations at full site defaults', () => {
  const p = validProject();
  p.uplift.basketAov.supported = p.baseline.actualAov;
  context.syncUpliftBase(p, false);
  const m = context.compute(p);
  assert.deepEqual(
    ['variety', 'basket', 'stock', 'payment'].map(k => p.uplift[k].pct),
    [7, 5, 5, 3]
  );
  assert.deepEqual(
    ['variety', 'basket', 'stock', 'payment'].map(k => p.uplift[k].accept),
    ['yes', 'yes', 'yes', 'yes']
  );
  assert.equal(m.growth.totalRevenueGrowthPct, 15, 'matching the basket AOV to the current AOV isolates the three order drivers');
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

test('resetting growth assumptions restores supported site defaults', () => {
  const p = validProject();
  for (const key of ['variety', 'basket', 'stock', 'payment']) {
    p.uplift[key].pct = 12;
    p.uplift[key].accept = 'yes';
    p.uplift[key].custom = true;
  }
  context.syncUpliftBase(p, true);
  for (const [key, expected] of Object.entries({
    variety: 7, basket: 5, stock: 5, payment: 3
  })) {
    assert.equal(p.uplift[key].pct, expected);
    assert.equal(p.uplift[key].accept, 'yes');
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
  p.uplift.basketAov.supported = p.baseline.actualAov;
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

test('financed cash payback switches from in-term cash flow to post-term profit', () => {
  const p = context.createSampleProject();
  p.invest.finance = { enabled: true, downPct: 10, term: 12, apr: 0, docFee: 50 };
  let m = context.compute(p);
  assert.ok(m.finance.cashAfter > 0);
  assert.ok(m.finance.vsOldCash > 0);
  assert.equal(m.finance.standaloneCashPayback, m.finance.cashDueAtSigning / m.finance.cashAfter);
  assert.equal(m.finance.incrementalCashPayback, m.finance.cashDueAtSigning / m.finance.vsOldCash);

  p.invest.modelManual = true;
  p.invest.modelId = 'pro542';
  p.invest.finalPrice = 50000;
  p.invest.finalPriceModelId = 'pro542';
  m = context.compute(p);
  assert.ok(m.finance.cashAfter < 0, 'cash flow is negative during the loan term');
  assert.ok(m.finance.vsOldCash < 0, 'incremental cash flow is negative during the loan term');
  const expectedStandalone = m.finance.months + (m.finance.cashDueAtSigning - m.finance.cashAfter * m.finance.months) / m.haha.profit;
  const expectedIncremental = m.finance.months + (m.finance.cashDueAtSigning - m.finance.vsOldCash * m.finance.months) / m.invest.delta;
  assert.equal(m.finance.standaloneCashPayback, expectedStandalone);
  assert.equal(m.finance.incrementalCashPayback, expectedIncremental);

  p.invest.finance.downPct = 0;
  p.invest.finance.docFee = 0;
  m = context.compute(p);
  assert.equal(m.finance.standaloneCashPayback, 0);
  assert.equal(context.paybackText(m, m.finance.standaloneCashPayback), 's2.noUpfrontCash');
});

test('estimated-order projects can validate without manually entered order count', () => {
  const p = validProject();
  p.baseline.monthlyOrders = 0;
  p.baseline.ordersEstimated = true;
  p.baseline.estimatedAov = 3.25;
  assert.equal(context.validateStep2(p).ok, true);
  p.baseline.actualAov = 0;
  assert.equal(context.validateStep2(p).ok, false, 'Actual AOV is required because the forecast uses it directly');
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
  assert.equal(migrated.baseline.actualAov, 3);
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

test('loaded sample case calculates projected monthly operating profit', () => {
  const p = context.createSampleProject();
  const m = context.compute(p);
  assert.equal(p.baseline.monthlySales, 2200);
  assert.equal(p.baseline.monthlyOrders, 1000);
  assert.equal(m.old.aov, 2.2);
  assert.equal(m.haha.aov, 2.45);
  assert.equal(m.haha.monthlyOrders, 1100);
  assert.equal(Math.round(m.haha.dailyOrders * 10) / 10, 36.7);
  assert.equal(m.haha.sales, 2695);
  assert.equal(m.growth.totalRevenueGrowthPct, 22.5);
  assert.equal(m.old.profit, 500);
  assert.equal(Math.round(m.haha.profit * 100) / 100, 901.97);
  assert.equal(Math.round(m.invest.delta * 100) / 100, 401.97);
  assert.equal(m.invest.total, 4749);
  assert.equal(Math.round(m.invest.standalonePayback * 10) / 10, 5.3);
  assert.equal(Math.round(m.invest.payback * 10) / 10, 11.8);
  assert.ok(m.haha.zeroGrowthProfit >= m.old.profit);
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


test('order growth is never capped and basket AOV uses editable absolute amounts', () => {
  const p = validProject();
  p.site.deal = 'none';
  p.uplift.variety.pct = 60;
  p.uplift.stock.pct = 30;
  p.uplift.payment.pct = 20;
  p.uplift.basket.accept = 'yes';
  p.uplift.basketAov.supported = 4.25;
  const m = context.compute(p);
  assert.equal(m.growth.orderPct, 110);
  assert.equal(m.haha.monthlyOrders, 1890);
  assert.equal(m.haha.aov, 4.25);
  assert.equal(m.haha.sales, 8032.5);
  assert.equal(Object.hasOwn(m.growth, 'orderCapped'), false);
  assert.equal(Object.hasOwn(m.growth, 'aovCapped'), false);
});

test('actual AOV default and Not Included baseline stay synchronized unless customized', () => {
  const p = context.createBlankProject('AOV defaults');
  assert.equal(p.baseline.actualAov, 1.57);
  for (const key of ['variety', 'basket', 'stock', 'payment']) assert.equal(p.uplift[key].accept, 'yes');
  assert.equal(p.uplift.basketAov.supported, 2.45);
  assert.equal(p.uplift.basketAov.toValidate, 2.20);
  p.baseline.actualAov = 2.05;
  p.uplift.basketAov.notIncluded = 2.05;
  p.uplift.basket.accept = 'no';
  p.baseline.monthlySales = 1570;
  p.baseline.monthlyOrders = 1000;
  p.baseline.profitMode = 'actual';
  p.baseline.actualProfit = 200;
  assert.equal(context.compute(p).growth.estimatedMonthlySalesIncrease, 0);
  assert.equal(context.compute(p).haha.aov, 2.05);
});

test('basket monthly sales increase uses projected orders and cannot be positive below Actual AOV', () => {
  const p = validProject();
  p.baseline.actualAov = 1.57;
  p.uplift.basket.accept = 'yes';
  p.uplift.basketAov.supported = 2.45;
  p.uplift.variety.pct = 10;
  let m = context.compute(p);
  assert.equal(m.growth.estimatedMonthlySalesIncrease, (m.haha.monthlyOrders) * (2.45 - 1.57));
  p.uplift.basketAov.supported = 1.20;
  m = context.compute(p);
  assert.ok(m.growth.estimatedMonthlySalesIncrease < 0);
});

test('zero or missing operating growth does not invent a zero-month payback', () => {
  const p = validProject();
  p.baseline.actualProfit = 100000;
  p.uplift.variety.pct = 0;
  p.uplift.stock.pct = 0;
  p.uplift.payment.pct = 0;
  p.uplift.basket.accept = 'no';
  const m = context.compute(p);
  assert.ok(m.invest.delta <= 0);
  assert.equal(m.invest.payback, Infinity);
  p.baseline.monthlyOrders = 0;
  assert.equal(context.compute(p).hasData, false);
});


test('assessment and report present profit-first bilingual fields without removed modules', () => {
  const renderContext = { console, Math, Date, isFinite, Number, String, parseFloat,
    app: { lang: 'en' },
    num: value => { const n = Number.parseFloat(value); return Number.isFinite(n) ? n : 0; },
    stepMissingText: () => '', buildDecisionBullets: () => [], buildConsultativeNextSteps: () => [] };
  vm.createContext(renderContext);
  for (const file of ['config.js', 'utils.js', 'i18n.js', 'calc.js', 'ui-step2.js', 'ui-report.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, `../src/js/${file}`), 'utf8'), renderContext);
  }
  renderContext.project = renderContext.createSampleProject();
  renderContext.model = renderContext.compute(renderContext.project);
  let page = vm.runInContext('renderStep2(project)', renderContext);
  assert.ok(page.indexOf('C. HAHA Operating Costs') < page.indexOf('D. Machine Recommendation'));
  assert.match(page, /baseline\.actualAov/);
  assert.match(page, /uplift\.basketAov\.supported/);
  assert.match(page, /Estimated Monthly Net Profit/);
  assert.match(page, /Total Estimated Sales Growth/);
  assert.match(page, /Estimated Daily Orders/);
  assert.match(page, /info-tip-content/);
  assert.match(page, /data-show="basketSupported"/);
  assert.match(page, /data-show="basketToValidate"/);
  assert.match(page, /data-show="basketNotIncluded"/);
  assert.match(page, /cashStandalonePayback/);
  assert.match(page, /cashIncrementalPayback/);
  assert.match(page, /kpiStandalone/);
  assert.doesNotMatch(page, /data-action="toggleCost"|costArrow|revUplift|aovCompare/);
  assert.doesNotMatch(page, /Break-even Growth Estimate|36-Month Projected Cumulative Cash Flow|AOV Growth Percentage|aovCapped/);
  const report = vm.runInContext('reportDocumentHtml(project, model)', renderContext);
  assert.match(report, /Estimated Monthly Operating Costs/);
  assert.match(report, /Product Cost \(Sales × COGS %\)/);
  assert.match(report, /Estimated Monthly Sales Increase/);
  assert.match(report, /2026 Micropayment Trends Report/);
  assert.doesNotMatch(report, /Break-even Growth Estimate|36-Month Projected Cumulative Cash Flow|coverage/);
  renderContext.project.invest.finance.enabled = true;
  const financedReport = vm.runInContext('reportDocumentHtml(project, compute(project))', renderContext);
  assert.match(financedReport, /Cash Due at Signing/);
  assert.match(financedReport, /Cash After Monthly Payment/);
  assert.match(financedReport, /Estimated Monthly Net Profit/);
  assert.match(financedReport, /HAHA Upfront Cash Payback/);
  assert.match(financedReport, /Incremental Cash Payback/);
  assert.doesNotMatch(financedReport, /coverage/);
  renderContext.app.lang = 'zh';
  page = vm.runInContext('renderStep2(project)', renderContext);
  assert.match(page, /HAHA 运营成本/);
  assert.match(page, /预计月净利润/);
  assert.match(page, /总预计销售额增长率/);
  assert.match(page, /HAHA 签约现金回收期/);
  assert.match(page, /不代表贷款结清时间/);
  assert.equal(vm.runInContext("t('s2.costProduct')", renderContext), '商品成本（销售额 × COGS率）');
  assert.equal(vm.runInContext("t('r2.currentProfit')", renderContext), '现有设备月净利润');
  assert.equal(vm.runInContext("t('r2.projectedProfit')", renderContext), 'HAHA 预计月净利润');
});

test('import normalization preserves edited basket AOV references and the Actual AOV default', () => {
  const saved = new Map();
  const localStorage = { setItem(key, value){ saved.set(key, String(value)); }, getItem(key){ return saved.has(key) ? saved.get(key) : null; }, removeItem(key){ saved.delete(key); } };
  const storeContext = { console, Math, Date, isFinite, Number, String, parseFloat,
    num: value => { const n = Number.parseFloat(value); return Number.isFinite(n) ? n : 0; },
    window: { localStorage } };
  vm.createContext(storeContext);
  for (const file of ['config.js', 'utils.js', 'store.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, `../src/js/${file}`), 'utf8'), storeContext);
  }
  const normalized = storeContext.normalizeProject({
    meta: { locationName: 'Imported' },
    baseline: { monthlySales: 1570, monthlyOrders: 1000, actualAov: 1.57, estimatedAov: 1.57 },
    uplift: { basketAov: { supported: 2.8, toValidate: 2.15, notIncluded: 1.57 }, basketAovCustom: { supported: true, toValidate: true, notIncluded: false } }
  });
  assert.equal(normalized.baseline.actualAov, 1.57);
  assert.deepEqual(JSON.parse(JSON.stringify(normalized.uplift.basketAov)), { supported: 2.8, toValidate: 2.15, notIncluded: 1.57 });
  assert.equal(normalized.uplift.basketAovCustom.supported, true);
  vm.runInContext('app.projects = [projectToSave]; app.activeId = projectToSave.id', Object.assign(storeContext, { projectToSave: normalized }));
  assert.equal(storeContext.saveState(), true);
  const persisted = JSON.parse(saved.get('haha_replace_v22_projects'));
  assert.equal(persisted[0].uplift.basketAov.supported, 2.8);
  assert.equal(storeContext.exportAllPayload().projects[0].baseline.actualAov, 1.57);
});
