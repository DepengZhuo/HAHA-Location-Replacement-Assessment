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
  p.baseline.profitMode = 'actual';
  p.baseline.actualProfit = 600;
  p.uplift.basketAov.notIncluded = 3000 / 900;
  return p;
}

test('sample project matches the final baseline and growth matrix', () => {
  const ctx = calcContext();
  const p = ctx.createSampleProject();
  const m = ctx.compute(p);

  assert.equal(p.baseline.monthlySales, 1500);
  assert.equal(p.baseline.monthlyOrders, 750);
  assert.equal(m.old.aov, 2);
  assert.equal(m.old.profit, 375);
  assert.equal(m.old.margin, 25);

  assert.equal(m.growth.orderPct, 13, '6% variety + 4% stockout + 3% payment only');
  assert.equal(m.growth.projectedAov, 2.45);
  closeTo(m.growth.aovGrowthPct, 22.5, 1e-9);
  closeTo(m.growth.totalRevenueGrowthPct, 38.425, 1e-9);
  closeTo(m.haha.monthlyOrders, 847.5, 1e-9);
  closeTo(m.haha.sales, 2076.375, 1e-9);
  closeTo(m.haha.profit, 682.3038125, 1e-9);
  closeTo(m.invest.delta, 307.3038125, 1e-9);
  assert.equal(m.invest.total, 4749);
});

test('all three current-profit modes drive the same core metrics dynamically', () => {
  const ctx = calcContext();
  const p = validProject(ctx);
  p.baseline.monthlySales = 1500;
  p.baseline.monthlyOrders = 750;

  p.baseline.profitMode = 'actual';
  p.baseline.actualProfit = 375;
  let m = ctx.compute(p);
  assert.equal(m.old.profit, 375);
  assert.equal(m.old.margin, 25);

  p.baseline.profitMode = 'margin';
  p.baseline.estMarginPct = 20;
  m = ctx.compute(p);
  assert.equal(m.old.profit, 300);
  assert.equal(m.old.margin, 20);

  p.baseline.profitMode = 'detail';
  p.site.deal = 'none';
  p.baseline.cogsRate = 40;
  p.baseline.cashlessShare = 20;
  p.baseline.cardFee = 3;
  p.baseline.readerFee = 10;
  p.baseline.platform = 15;
  p.baseline.maintenance = 5;
  p.baseline.other = 20;
  m = ctx.compute(p);
  assert.equal(m.old.detail.cogs, 600);
  assert.equal(m.old.detail.processing, 9);
  assert.equal(m.old.cost, 659);
  assert.equal(m.old.profit, 841);
  closeTo(m.old.margin, 56.06666666666667, 1e-9);
});

test('incomplete profit inputs never become real profit or a misleading margin', () => {
  const ctx = calcContext();
  const p = validProject(ctx);
  p.baseline.profitMode = 'detail';
  p.baseline.cogsRate = '';
  p.baseline.cashlessShare = '';
  p.baseline.cardFee = '';
  p.baseline.readerFee = '';
  p.baseline.platform = '';
  p.baseline.maintenance = '';
  p.baseline.other = '';
  const m = ctx.compute(p);
  assert.equal(m.old.profitComplete, false);
  assert.equal(m.old.profit, null);
  assert.equal(m.old.margin, null);
  assert.equal(m.hasData, false);
});

test('zero monthly sales produces N/A margin without dividing by zero', () => {
  const ctx = calcContext();
  const p = validProject(ctx);
  p.baseline.monthlySales = 0;
  p.baseline.monthlyOrders = 0;
  p.baseline.actualAov = 2;
  p.baseline.actualProfit = 0;
  const m = ctx.compute(p);
  assert.equal(m.old.aov, 2);
  assert.equal(m.old.margin, null);
  assert.equal(m.hasData, false);
  assert.equal(m.growth.totalRevenueGrowthPct, 0);
  assert.ok(Number.isFinite(m.invest.payback) === false);
});

test('Monthly Sales anchors bidirectional Monthly Orders and Actual AOV sync', () => {
  const ctx = calcContext();
  const p = ctx.createBlankProject('AOV Link');
  p.baseline.monthlySales = 1500;

  // Default AOV $1.57 drives orders.
  ctx.syncBaselineAov(p, 'sales');
  assert.equal(p.baseline.actualAov, 1.57);
  assert.equal(p.baseline.monthlyOrders, 955);
  assert.equal(p.baseline.aovSource, 'aov');

  // Editing orders drives AOV.
  p.baseline.monthlyOrders = 750;
  ctx.syncBaselineAov(p, 'orders');
  assert.equal(p.baseline.actualAov, 2);
  assert.equal(p.baseline.aovSource, 'orders');

  // Editing sales keeps the last-edited side fixed.
  p.baseline.monthlySales = 1600;
  ctx.syncBaselineAov(p, 'sales');
  assert.equal(p.baseline.monthlyOrders, 750);
  assert.equal(p.baseline.actualAov, 2.13);

  // Editing AOV drives orders again.
  p.baseline.actualAov = 1.57;
  ctx.syncBaselineAov(p, 'aov');
  assert.equal(p.baseline.monthlyOrders, 1019);
  assert.equal(p.baseline.aovSource, 'aov');

  let m = ctx.compute(p);
  assert.equal(m.old.aov, 1.57, 'the editable AOV is the value used by growth');
  assert.equal(m.old.monthlyOrders, 1019);
  closeTo(m.old.dailyOrders, 33.96666666666667, 1e-9);

  // Zero orders remains finite and incomplete, not Infinity.
  p.baseline.monthlyOrders = 0;
  p.baseline.actualAov = 1.57;
  m = ctx.compute(p);
  assert.equal(m.old.monthlyOrders, 0);
  assert.equal(m.old.aov, 1.57);
  assert.equal(m.old.dailyOrders, 0);
  assert.equal(m.hasData, false);

  // Zero sales keeps AOV as an assumption and clears orders.
  p.baseline.monthlySales = 0;
  p.baseline.monthlyOrders = 955;
  ctx.syncBaselineAov(p, 'sales');
  assert.equal(p.baseline.monthlyOrders, 0);
  assert.equal(p.baseline.actualAov, 1.57);
});

test('touch growth matrix: supported, to validate, and not included', () => {
  const ctx = calcContext();
  const p = validProject(ctx);
  p.baseline.monthlySales = 1500;
  p.baseline.monthlyOrders = 750;
  p.baseline.actualAov = 2;
  p.baseline.actualProfit = 375;

  p.uplift.variety = { accept: 'yes', pct: 6, custom: false };
  p.uplift.stock = { accept: 'yes', pct: 4, custom: false };
  p.uplift.payment = { accept: 'yes', pct: 3, custom: false };
  p.uplift.basket = { accept: 'yes', pct: 0, custom: false };
  p.uplift.basketAov.supported = 2.45;
  let m = ctx.compute(p);
  assert.equal(m.growth.orderPct, 13);
  assert.equal(m.growth.projectedAov, 2.45);
  closeTo(m.growth.totalRevenueGrowthPct, 38.425, 1e-9);

  p.uplift.variety = { accept: 'partial', pct: 3, custom: false };
  p.uplift.stock = { accept: 'partial', pct: 2, custom: false };
  p.uplift.payment = { accept: 'partial', pct: 1.5, custom: false };
  p.uplift.basket = { accept: 'partial', pct: 0, custom: false };
  p.uplift.basketAov.toValidate = 2.20;
  m = ctx.compute(p);
  assert.equal(m.growth.orderPct, 6.5);
  assert.equal(m.growth.projectedAov, 2.2);
  closeTo(m.growth.totalRevenueGrowthPct, 17.15, 1e-9);

  p.uplift.basket = { accept: 'no', pct: 0, custom: false };
  m = ctx.compute(p);
  assert.equal(m.growth.projectedAov, 2);
  closeTo(m.growth.totalRevenueGrowthPct, 6.5, 1e-9);
});

test('basket affects only AOV and the three order drivers affect only orders', () => {
  const ctx = calcContext();
  const p = validProject(ctx);
  p.baseline.monthlySales = 1500;
  p.baseline.monthlyOrders = 750;
  p.baseline.actualAov = 2;
  p.baseline.actualProfit = 375;

  p.uplift.variety = { accept: 'no', pct: 0, custom: false };
  p.uplift.stock = { accept: 'no', pct: 0, custom: false };
  p.uplift.payment = { accept: 'no', pct: 0, custom: false };
  p.uplift.basket = { accept: 'yes', pct: 0, custom: false };
  p.uplift.basketAov.supported = 2.45;
  let m = ctx.compute(p);
  assert.equal(m.growth.orderPct, 0);
  assert.equal(m.haha.monthlyOrders, 750);
  assert.equal(m.haha.aov, 2.45);
  closeTo(m.growth.totalRevenueGrowthPct, 22.5, 1e-9);

  p.uplift.variety = { accept: 'yes', pct: 6, custom: false };
  p.uplift.stock = { accept: 'yes', pct: 4, custom: false };
  p.uplift.payment = { accept: 'yes', pct: 3, custom: false };
  p.uplift.basket = { accept: 'no', pct: 0, custom: false };
  m = ctx.compute(p);
  assert.equal(m.growth.orderPct, 13);
  assert.equal(m.haha.aov, 2);
  closeTo(m.haha.monthlyOrders, 847.5, 1e-9);
  closeTo(m.growth.totalRevenueGrowthPct, 13, 1e-9);
});

test('growth reset and matrix migration use the final 6 / 4 / 3 references', () => {
  const ctx = calcContext();
  const p = validProject(ctx);
  ctx.syncUpliftBase(p, true);
  assert.deepEqual(['variety', 'basket', 'stock', 'payment'].map(k => p.uplift[k].accept), ['yes', 'yes', 'yes', 'yes']);
  assert.deepEqual(['variety', 'stock', 'payment'].map(k => p.uplift[k].pct), [6, 4, 3]);
  assert.equal(p.uplift.basket.pct, 0);
  assert.equal(p.uplift._matrixVersion, 3);

  p.uplift._matrixVersion = 2;
  ['variety', 'stock', 'payment'].forEach(k => { p.uplift[k] = { accept: 'partial', pct: 99, custom: false }; });
  ctx.syncUpliftBase(p, false);
  assert.deepEqual(['variety', 'stock', 'payment'].map(k => p.uplift[k].pct), [3, 2, 1.5]);

  p.uplift._matrixVersion = 2;
  p.uplift.variety = { accept: 'yes', pct: 9, custom: true };
  ctx.syncUpliftBase(p, false);
  assert.equal(p.uplift.variety.pct, 9, 'custom values must survive migration');
});

test('sample finance uses the real amortization parameters and includes all costs once', () => {
  const ctx = calcContext();
  const p = ctx.createSampleProject();
  const m = ctx.compute(p);

  closeTo(m.finance.down, 949.8, 1e-9);
  closeTo(m.finance.principal, 3799.2, 1e-9);
  closeTo(m.finance.payment, 122.5716613344848, 1e-6);
  closeTo(m.finance.totalInterest, 613.3798080414526, 1e-6);
  closeTo(m.finance.totalInvestment, 5511.379808041453, 1e-6);
  closeTo(m.finance.cashDueAtSigning, 1098.8, 1e-9);
  closeTo(m.finance.monthlyIncrementalCashFlow, 184.73215116551523, 1e-6);
  assert.equal(m.finance.incrementalCashPayback, 6);
});

test('cash mode excludes interest and documentation fee', () => {
  const ctx = calcContext();
  const p = ctx.createSampleProject();
  p.invest.finance.enabled = false;
  const m = ctx.compute(p);
  assert.equal(m.finance.enabled, false);
  assert.equal(m.finance.totalInterest, 0);
  assert.equal(m.finance.totalInvestment, 4749);
  assert.equal(m.finance.cashDueAtSigning, 4749);
  closeTo(m.invest.payback, 4749 / (m.haha.profit - m.old.profit), 1e-9);
});

test('documentation fee is counted once and never changes the loan payment', () => {
  const ctx = calcContext();
  const p = ctx.createSampleProject();
  const before = ctx.compute(p);
  p.invest.finance.docFee = 249;
  const after = ctx.compute(p);

  closeTo(after.finance.totalInvestment - before.finance.totalInvestment, 100, 1e-6);
  closeTo(after.finance.cashDueAtSigning - before.finance.cashDueAtSigning, 100, 1e-6);
  closeTo(after.finance.payment, before.finance.payment, 1e-9);
  closeTo(after.finance.totalInterest, before.finance.totalInterest, 1e-9);
  closeTo(after.finance.monthlyIncrementalCashFlow, before.finance.monthlyIncrementalCashFlow, 1e-9);
  closeTo(after.finance.totalPaid, before.finance.totalPaid + 100, 1e-6);
});

test('interest is not deducted a second time from monthly incremental cash flow', () => {
  const ctx = calcContext();
  const p = ctx.createSampleProject();
  const m = ctx.compute(p);
  closeTo(m.finance.monthlyIncrementalCashFlow, m.invest.delta - m.finance.payment, 1e-9);
  closeTo(m.finance.cashAfter, m.haha.profit - m.finance.payment, 1e-9);
});

test('negative financed incremental cash flow makes payback unavailable and warns', () => {
  const ctx = calcContext();
  const p = ctx.createSampleProject();
  p.invest.modelManual = true;
  p.invest.modelId = 'pro542';
  p.invest.finalPrice = 50000;
  p.invest.finalPriceModelId = 'pro542';
  const m = ctx.compute(p);
  assert.ok(m.finance.monthlyIncrementalCashFlow < 0);
  assert.equal(m.finance.incrementalCashPayback, Infinity);
  assert.equal(ctx.paybackText(m, m.finance.incrementalCashPayback), ctx.t('s2.paybackUnavailable'));
  assert.ok(m.warnings.some(w => w.code === 'financeCashFlowNegative'));
  assert.ok(m.stress[0].incrementalCashFlow < 0);
});

test('negative or zero operating improvement never reports a normal cash payback', () => {
  const ctx = calcContext();
  const p = validProject(ctx);
  p.baseline.actualProfit = 100000;
  p.uplift.variety = { accept: 'no', pct: 0, custom: false };
  p.uplift.stock = { accept: 'no', pct: 0, custom: false };
  p.uplift.payment = { accept: 'no', pct: 0, custom: false };
  p.uplift.basket = { accept: 'no', pct: 0, custom: false };
  p.invest.finance.enabled = false;
  const m = ctx.compute(p);
  assert.ok(m.invest.delta <= 0);
  assert.equal(m.invest.payback, Infinity);
  assert.equal(ctx.paybackText(m, m.invest.payback), ctx.t('s2.paybackUnavailable'));
});

test('stress test uses the same projected P&L and financing cash flow', () => {
  const ctx = calcContext();
  const p = ctx.createSampleProject();
  const m = ctx.compute(p);
  closeTo(m.stress[0].profit, m.haha.profit, 1e-8);
  closeTo(m.stress[0].delta, m.invest.delta, 1e-8);
  closeTo(m.stress[0].incrementalCashFlow, m.finance.monthlyIncrementalCashFlow, 1e-8);
  assert.ok(m.stress[2].profit < m.stress[1].profit);
  assert.ok(m.stress[1].profit < m.stress[0].profit);
});

test('break-even exposes only the required total sales growth', () => {
  const ctx = calcContext();
  const p = ctx.createSampleProject();
  const m = ctx.compute(p);
  assert.equal(m.breakEven.operating.achievable, true);
  assert.equal(m.breakEven.operating.requiredSalesGrowthPct, 0);
  assert.equal(m.breakEven.cashFlow.achievable, true);
  assert.ok(m.breakEven.cashFlow.requiredSalesGrowthPct > 0);
  closeTo(m.breakEven.cashFlow.profit, m.old.profit + m.finance.payment, 1e-6);

  for (const key of ['operating', 'cashFlow']) {
    const result = m.breakEven[key];
    assert.equal('requiredOrderGrowthPct' in result, false);
    assert.equal('requiredAovGrowthPct' in result, false);
    assert.equal('orderPct' in result, false);
    assert.equal('aovPct' in result, false);
  }
});

test('break-even handles missing data and no-growth assumptions', () => {
  const ctx = calcContext();
  const p = validProject(ctx);
  p.baseline.monthlySales = 0;
  p.baseline.monthlyOrders = 0;
  let m = ctx.compute(p);
  assert.equal(m.breakEven.operating.achievable, false);
  assert.equal(m.breakEven.operating.reason, 'noData');

  const q = validProject(ctx);
  q.baseline.actualProfit = 100000;
  q.uplift.variety = { accept: 'no', pct: 0, custom: false };
  q.uplift.stock = { accept: 'no', pct: 0, custom: false };
  q.uplift.payment = { accept: 'no', pct: 0, custom: false };
  q.uplift.basket = { accept: 'no', pct: 0, custom: false };
  m = ctx.compute(q);
  assert.equal(m.breakEven.operating.achievable, false);
});

test('daily-order model thresholds and manual selection stay intact', () => {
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

  const p = validProject(ctx);
  p.invest.modelManual = true;
  p.invest.modelId = 'mini360';
  const m = ctx.compute(p);
  assert.equal(m.invest.model.id, 'mini360');
  assert.equal(m.invest.recModel.id, 'pro542');
});

test('validation requires actual orders and complete profit inputs', () => {
  const ctx = calcContext();
  const p = ctx.createSampleProject();
  assert.equal(ctx.validateStep2(p).ok, true);

  p.baseline.monthlyOrders = 0;
  p.baseline.ordersEstimated = true;
  assert.ok(ctx.validateStep2(p).missing.includes('monthlyOrders'), 'a cleared order count stays incomplete');

  const noAov = ctx.createSampleProject();
  noAov.baseline.actualAov = 0;
  assert.ok(ctx.validateStep2(noAov).missing.includes('actualAov'));

  const q = ctx.createSampleProject();
  q.baseline.profitMode = 'detail';
  q.baseline.cogsRate = '';
  assert.ok(ctx.validateStep2(q).missing.includes('detailInputs'));

  const r = ctx.createSampleProject();
  r.baseline.monthlySales = 0;
  assert.ok(ctx.validateStep2(r).missing.includes('monthlySales'));
});

test('Step 2 render shows the three core metrics, tooltips and break-even panel', () => {
  const ctx = loadContext(['config.js', 'utils.js', 'i18n.js', 'calc.js', 'ui-step2.js', 'ui-report.js']);
  ctx.project = ctx.createSampleProject();
  ctx.model = ctx.compute(ctx.project);
  const page = vm.runInContext('renderStep2(project)', ctx);

  assert.match(page, /Average Daily Orders/);
  assert.match(page, /Actual Monthly Net Profit/);
  assert.match(page, /Actual Net Profit Margin/);
  assert.match(page, /data-out="dDaily"/);
  assert.match(page, /data-out="dProfit"/);
  assert.match(page, /data-out="dMargin"/);
  assert.match(page, /data-out-html="breakEvenHost"/);
  assert.match(page, /info-tip-content/);
  assert.match(page, /data-bind="baseline\.actualAov"/);
  assert.match(page, /data-bind="baseline\.monthlyOrders"/);
  assert.doesNotMatch(page, /ordersUsingEstimate|order-estimate-control/);
  assert.doesNotMatch(page, /Break-even Growth Estimate/);
});

test('report presents selected model, unified finance and only sales break-even', () => {
  const ctx = loadContext(['config.js', 'utils.js', 'i18n.js', 'calc.js', 'ui-step2.js', 'ui-report.js']);
  ctx.project = ctx.createSampleProject();
  ctx.model = ctx.compute(ctx.project);
  const report = vm.runInContext('reportDocumentHtml(project, model)', ctx);

  assert.match(report, /Selected Model/);
  assert.match(report, /Break-even Growth/);
  assert.match(report, /Required sales growth/);
  assert.match(report, /Finance Total Investment/);
  assert.match(report, /Finance Cash Payback/);
  assert.match(report, /HAHA Monthly Net Profit \(Estimated\)/);
  assert.doesNotMatch(report, /Required order growth|Required AOV growth/i);
  assert.doesNotMatch(report, /Model Indicated by Current Inputs/);
  assert.doesNotMatch(report, /−—/);

  ctx.project.invest.modelManual = true;
  ctx.project.invest.modelId = 'mini360';
  ctx.project.invest.finalPrice = '';
  ctx.model = ctx.compute(ctx.project);
  const mismatchReport = vm.runInContext('reportDocumentHtml(project, model)', ctx);
  assert.match(mismatchReport, /confirm capacity/);
  assert.match(mismatchReport, /Selected model: Mini 360/);
});

test('Chinese rendering still uses the same calculations and labels', () => {
  const ctx = loadContext(['config.js', 'utils.js', 'i18n.js', 'calc.js', 'ui-step2.js', 'ui-report.js']);
  ctx.app.lang = 'zh';
  ctx.project = ctx.createSampleProject();
  ctx.model = ctx.compute(ctx.project);
  const page = vm.runInContext('renderStep2(project)', ctx);
  const report = vm.runInContext('reportDocumentHtml(project, model)', ctx);
  assert.match(page, /实际月净利润/);
  assert.match(page, /实际净利率/);
  assert.match(page, /盈亏平衡增长/);
  assert.match(page, /所需销售额增长|仅展示所需/);
  assert.match(report, /当前选择机型/);
  assert.match(report, /融资总投资成本/);
  assert.doesNotMatch(report, /所需订单增长|所需客单价增长/);
});

test('dashboard average payback excludes unavailable values and shows the sample count', () => {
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

test('store normalization keeps linked AOV/orders consistent and exports clean data', () => {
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
    baseline: { monthlySales: 1200, monthlyOrders: 400, profitMode: 'unknown' },
    uplift: { basketAov: { supported: 2.8, toValidate: 2.15, notIncluded: 9 } }
  });
  assert.equal(migrated.baseline.actualAov, 3);
  assert.equal(migrated.baseline.monthlyOrders, 400);
  assert.equal(migrated.baseline.ordersEstimated, false);
  assert.equal(migrated.baseline.profitMode, 'actual');
  assert.equal(migrated.uplift.basketAov.notIncluded, 3);

  const noOrders = ctx.normalizeProject({
    meta: { locationName: 'No Orders' },
    baseline: { monthlySales: 1200, monthlyOrders: '', ordersEstimated: true }
  });
  assert.equal(noOrders.baseline.monthlyOrders, 764);
  assert.equal(noOrders.baseline.actualAov, 1.57);
  assert.equal(noOrders.baseline.aovSource, 'aov');
  assert.equal(noOrders.baseline.ordersEstimated, false);

  const ordersWin = ctx.normalizeProject({
    meta: { locationName: 'Orders Win' },
    baseline: { monthlySales: 1500, monthlyOrders: 750, actualAov: 9, aovSource: 'orders' }
  });
  assert.equal(ordersWin.baseline.monthlyOrders, 750);
  assert.equal(ordersWin.baseline.actualAov, 2);

  const aovWins = ctx.normalizeProject({
    meta: { locationName: 'AOV Wins' },
    baseline: { monthlySales: 1500, monthlyOrders: 700, actualAov: 2, aovSource: 'aov' }
  });
  assert.equal(aovWins.baseline.monthlyOrders, 750);
  assert.equal(aovWins.baseline.actualAov, 2);

  vm.runInContext('app.projects = [__p]; app.activeId = __p.id;', Object.assign(ctx, { __p: migrated }));
  assert.equal(ctx.saveState(), true);
  const payload = ctx.exportAllPayload();
  assert.equal(payload.projects[0].baseline.actualAov, 3);
  assert.equal(payload.projects[0].baseline.aovSource, 'orders');
  assert.equal(payload.appVersion, '2.7');
});

test('config exposes the final growth matrix and sample defaults', () => {
  const ctx = calcContext();
  const blank = ctx.createBlankProject('Blank');
  assert.equal(blank.baseline.ordersEstimated, false);
  assert.equal(blank.baseline.actualAov, 1.57);
  assert.equal(blank.baseline.aovSource, 'aov');
  assert.equal(blank.uplift.basketAov.notIncluded, 1.57);
  assert.equal(vm.runInContext('UPLIFT_MATRIX_VERSION', ctx), 3);
  assert.deepEqual(
    JSON.parse(JSON.stringify(vm.runInContext('QUADRANT_BASE[1]', ctx))),
    { variety: 6, basket: 0, stock: 4, payment: 3 }
  );

  const sample = ctx.createSampleProject();
  assert.equal(sample.baseline.monthlySales, 1500);
  assert.equal(sample.baseline.monthlyOrders, 750);
  assert.equal(sample.baseline.actualProfit, 375);
  assert.equal(sample.invest.modelId, 'pro542');
  assert.equal(sample.invest.finance.downPct, 20);
  assert.equal(sample.invest.finance.apr, 9.99);
  assert.equal(sample.invest.finance.term, 36);
  assert.equal(sample.invest.finance.docFee, 149);
});
