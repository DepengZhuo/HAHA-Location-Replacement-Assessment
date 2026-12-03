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

test('sample uses integer orders and a rebased Actual AOV displayed as $1.57', () => {
  const ctx = calcContext();
  const p = ctx.createSampleProject();
  const m = ctx.compute(p);
  assert.equal(p.baseline.monthlySales, 1500);
  assert.equal(p.baseline.monthlyOrders, 955);
  assert.ok(Number.isInteger(p.baseline.monthlyOrders));
  assert.equal(ctx.round2(p.baseline.actualAov), 1.57);
  closeTo(p.baseline.actualAov, 1500 / 955, 1e-9);
  assert.equal(m.old.monthlyOrders, 955);
  assert.equal(m.old.aov, p.baseline.actualAov);
  assert.equal(ctx.round2(m.old.aov), 1.57);
  assert.equal(m.old.siteFee, 150);
});

test('Monthly Sales anchors bidirectional Monthly Orders and Actual AOV sync', () => {
  const ctx = calcContext();
  const p = ctx.createBlankProject('AOV Link');
  p.baseline.monthlySales = 1500;

  ctx.syncBaselineAov(p, 'sales');
  assert.equal(p.baseline.monthlyOrders, 955);
  assert.ok(Number.isInteger(p.baseline.monthlyOrders));
  assert.equal(ctx.round2(p.baseline.actualAov), 1.57);
  closeTo(p.baseline.actualAov, 1500 / 955, 1e-9);

  p.baseline.monthlyOrders = 750;
  ctx.syncBaselineAov(p, 'orders');
  assert.equal(p.baseline.actualAov, 2);
  assert.equal(p.baseline.aovSource, 'orders');

  // Editing sales always derives integer orders from the current AOV.
  p.baseline.monthlySales = 1600;
  ctx.syncBaselineAov(p, 'sales');
  assert.equal(p.baseline.monthlyOrders, 800);
  assert.equal(p.baseline.actualAov, 2);

  p.baseline.actualAov = 1.57;
  ctx.syncBaselineAov(p, 'aov');
  assert.equal(p.baseline.monthlyOrders, 1019);
  assert.ok(Number.isInteger(p.baseline.monthlyOrders));
  closeTo(p.baseline.actualAov, 1600 / 1019, 1e-9);
  assert.equal(ctx.round2(p.baseline.actualAov), 1.57);
  assert.equal(p.baseline.aovSource, 'aov');

  // A decimal order edit is rounded before AOV is recalculated.
  p.baseline.monthlyOrders = 764.6;
  ctx.syncBaselineAov(p, 'orders');
  assert.equal(p.baseline.monthlyOrders, 765);
  closeTo(p.baseline.actualAov, 1600 / 765, 1e-9);

  // Required example: $1,200 ÷ $1.57 rounds to 764 orders; AOV rebases to
  // $1,200 ÷ 764 ≈ 1.5707 and displays as $1.57.
  const example = ctx.createBlankProject('Example');
  example.baseline.monthlySales = 1200;
  example.baseline.actualAov = 1.57;
  ctx.syncBaselineAov(example, 'aov');
  assert.equal(example.baseline.monthlyOrders, 764);
  closeTo(example.baseline.actualAov, 1200 / 764, 1e-9);
  assert.equal(ctx.round2(example.baseline.actualAov), 1.57);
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

test('8 Inputs uses complete editable defaults and the $1,200 validation case', () => {
  const ctx = calcContext();
  const p = ctx.createBlankProject('8 Inputs');
  assert.equal(p.baseline.cogsRate, 45);
  assert.equal(p.baseline.cashlessShare, 70);
  assert.equal(p.baseline.cardFee, 5.95);
  assert.equal(p.baseline.readerFee, 9.95);
  assert.equal(p.baseline.platform, 15);
  assert.equal(p.baseline.other, 50);
  assert.equal(p.baseline.maintenance, 50);

  p.baseline.monthlySales = 1200;
  p.baseline.profitMode = 'detail';
  p.site = { deal: 'share', share: 10, rent: 0, overrideDeal: false, hahaShare: 10, hahaRent: 0 };
  ctx.syncBaselineAov(p, 'sales');
  let m = ctx.compute(p);
  assert.equal(p.baseline.monthlyOrders, 764);
  assert.equal(m.old.detail.cogs, 540);
  assert.equal(m.old.detail.commission, 120);
  closeTo(m.old.detail.processing, 49.98, 1e-9);
  assert.equal(m.old.detail.reader, 9.95);
  assert.equal(m.old.detail.platform, 15);
  assert.equal(m.old.detail.other, 50);
  assert.equal(m.old.detail.maintenance, 50);
  closeTo(m.old.cost, 834.93, 1e-9);
  closeTo(m.old.profit, 365.07, 1e-9);
  closeTo(m.old.margin, 30.4225, 1e-9);

  // Site fee and cashless processing stay synchronized with their inputs.
  p.site.share = 20;
  closeTo(ctx.compute(p).old.detail.commission, 240, 1e-9);
  p.site.share = 10;
  p.baseline.cashlessShare = 50;
  closeTo(ctx.compute(p).old.detail.processing, 35.7, 1e-9);

  // Empty is incomplete; an explicit 0 is a valid input.
  p.baseline.readerFee = '';
  m = ctx.compute(p);
  assert.equal(m.old.profitComplete, false);
  p.baseline.readerFee = 0;
  assert.equal(ctx.compute(p).old.profitComplete, true);
});

test('sample has complete 8-input defaults and the expected site fee', () => {
  const ctx = calcContext();
  const p = ctx.createSampleProject();
  assert.equal(p.baseline.profitMode, 'actual');
  assert.equal(p.baseline.actualProfit, 375);
  assert.equal(p.baseline.cogsRate, 45);
  assert.equal(p.baseline.cashlessShare, 70);
  assert.equal(p.baseline.cardFee, 5.95);
  assert.equal(p.baseline.readerFee, 9.95);
  assert.equal(p.baseline.platform, 15);
  assert.equal(p.baseline.other, 50);
  assert.equal(p.baseline.maintenance, 50);

  p.baseline.profitMode = 'detail';
  const m = ctx.compute(p);
  assert.equal(m.old.profitComplete, true);
  assert.equal(m.old.siteFee, 150);
  assert.equal(m.old.detail.cogs, 675);
  closeTo(m.old.detail.processing, 62.475, 1e-9);
});

test('wheel-style order steps stay integer and recalculate Actual AOV', () => {
  const ctx = calcContext();
  const p = ctx.createBlankProject('Wheel');
  p.baseline.monthlySales = 1200;
  p.baseline.monthlyOrders = 764;
  ctx.syncBaselineAov(p, 'orders');
  closeTo(p.baseline.actualAov, 1200 / 764, 1e-9);

  assert.equal(ctx.steppedOrder(764, -1), 765);
  assert.equal(ctx.steppedOrder(764, 1), 763);
  p.baseline.monthlyOrders = ctx.steppedOrder(764, -1);
  ctx.syncBaselineAov(p, 'orders');
  assert.equal(p.baseline.monthlyOrders, 765);
  assert.ok(Number.isInteger(p.baseline.monthlyOrders));
  closeTo(p.baseline.actualAov, 1200 / 765, 1e-9);
});

test('order counts stay integers for all auto-calculation paths', () => {
  const ctx = calcContext();
  const p = ctx.createBlankProject('Integer Orders');
  for (const [sales, aov] of [[1200, 1.57], [1500, 1.57], [999, 2], [2222, 2.45]]) {
    p.baseline.monthlySales = sales;
    p.baseline.actualAov = aov;
    ctx.syncBaselineAov(p, 'aov');
    assert.ok(Number.isInteger(p.baseline.monthlyOrders), `${sales}/${aov} produced a fractional order count`);
    assert.ok(p.baseline.monthlyOrders >= 0);
  }
});

test('sample finance uses total investment, one-decimal paybacks, and required sales', () => {
  const ctx = calcContext();
  const p = ctx.createSampleProject();
  const m = ctx.compute(p);

  assert.equal(m.invest.total, 4749);
  assert.equal(m.finance.eligibleAmount, 4499);
  assert.equal(m.finance.nonFinancedProjectCosts, 250);
  closeTo(m.finance.down, 449.9, 1e-9);
  closeTo(m.finance.principal, 4049.1, 1e-9);
  closeTo(m.finance.payment, 337.425, 1e-9);
  closeTo(m.finance.cashDueAtSigning, 749.9, 1e-9);
  assert.equal(m.finance.totalInvestment, 4799);
  assert.equal(m.finance.totalInterest, 0);
  closeTo(m.finance.standalonePayback, 4799 / m.haha.profit, 1e-9);
  closeTo(m.finance.incrementalPayback, 4799 / m.invest.delta, 1e-9);
  assert.equal(ctx.monthsFmt(m.finance.standalonePayback), '6.9 mo');
  assert.equal(ctx.monthsFmt(m.finance.incrementalPayback), '15.2 mo');

  const expectedMargin = 1
    - p.haha.cogsRate / 100
    - p.site.share / 100
    - p.haha.processing / 100
    - p.haha.shrinkage / 100
    - p.haha.aiPerOrder / m.haha.aov;
  closeTo(m.finance.contributionMargin, expectedMargin, 1e-9);
  closeTo(
    m.finance.requiredMonthlySales,
    (m.finance.payment + m.finance.fixedMonthlyCosts) / m.finance.contributionMargin,
    1e-9
  );
  closeTo(m.finance.requiredMonthlySales, 1130.6556449261695, 1e-6);
  assert.equal(m.finance.financingCost36, 50);
  closeTo(m.invest.threeYearNet, 6589.7872, 1e-6);
  closeTo(m.finance.cashAfter, m.haha.profit - m.finance.payment, 1e-9);
  assert.equal(m.finance.coverage, undefined);
  assert.equal(m.stress[0].coverage, undefined);
  assert.equal(m.finance.monthlyIncrementalCashFlow, undefined);
  assert.equal(m.stress[0].incrementalCashFlow, undefined);
  assert.equal(m.warnings.some(w => w.code === 'financeCashFlowNegative'), false);
  assert.equal(m.warnings.some(w => w.code === 'coverageLow'), false);
  closeTo(m.stress[0].cashAfterPayment, m.haha.profit - m.finance.payment, 1e-9);
});

test('finance principal uses machine price only and cash due includes non-financed costs', () => {
  const ctx = calcContext();
  const p = ctx.createSampleProject();
  p.invest.finalPrice = 4499;
  p.invest.finalPriceModelId = 'pro542';
  p.invest.freight = true;
  p.invest.freightAmount = 250;
  p.invest.install = 100;
  p.invest.removal = 50;
  p.invest.tradeIn = 0;
  p.invest.finance = { enabled: true, downPct: 10, term: 12, apr: 0, docFee: 50 };
  let m = ctx.compute(p);
  assert.equal(m.invest.total, 4899);
  assert.equal(m.finance.eligibleAmount, 4499);
  assert.equal(m.finance.nonFinancedProjectCosts, 400);
  closeTo(m.finance.down, 449.9, 1e-9);
  closeTo(m.finance.principal, 4049.1, 1e-9);
  closeTo(m.finance.payment, 337.425, 1e-9);
  closeTo(m.finance.cashDueAtSigning, 899.9, 1e-9);
  assert.equal(m.finance.totalInvestment, 4949);

  p.invest.freight = false;
  m = ctx.compute(p);
  assert.equal(m.finance.nonFinancedProjectCosts, 150);
  closeTo(m.finance.cashDueAtSigning, 649.9, 1e-9);
  closeTo(m.finance.principal, 4049.1, 1e-9);

  p.invest.freight = true;
  p.invest.tradeIn = 300;
  m = ctx.compute(p);
  assert.equal(m.invest.total, 4599);
  assert.equal(m.finance.nonFinancedProjectCosts, 100);
  closeTo(m.finance.cashDueAtSigning, 599.9, 1e-9);
  closeTo(m.finance.principal, 4049.1, 1e-9);

  p.invest.tradeIn = 1000;
  m = ctx.compute(p);
  assert.equal(m.finance.nonFinancedProjectCosts, 0, 'non-financed costs cannot be negative');
  assert.equal(m.finance.tradeInExcess, 600);
  assert.equal(m.finance.cashDueAtSigning, 0);
  closeTo(m.finance.principal, 4049.1, 1e-9);
});

test('non-zero APR and term changes use the new machine-only principal', () => {
  const ctx = calcContext();
  const p = ctx.createSampleProject();
  p.invest.finance = { enabled: true, downPct: 10, term: 36, apr: 9.99, docFee: 50 };
  const m = ctx.compute(p);
  closeTo(m.finance.principal, 4049.1, 1e-9);
  closeTo(m.finance.payment, ctx.amortize(4049.1, 9.99, 36), 1e-9);
  closeTo(m.finance.totalInterest, m.finance.payment * 36 - 4049.1, 1e-9);
  closeTo(m.finance.totalInvestment, 4749 + m.finance.totalInterest + 50, 1e-9);
  assert.ok(m.finance.payment > 4049.1 / 36);
});

test('required monthly sales responds to cost inputs and Site Agreement override', () => {
  const ctx = calcContext();
  const p = ctx.createSampleProject();
  const base = ctx.compute(p);
  assert.ok(base.finance.requiredMonthlySales > 0);

  p.haha.cogsRate = 50;
  const higherCogs = ctx.compute(p);
  assert.ok(higherCogs.finance.requiredMonthlySales > base.finance.requiredMonthlySales);
  p.haha.cogsRate = 45;

  p.haha.processing = 8;
  const higherProcessing = ctx.compute(p);
  assert.ok(higherProcessing.finance.requiredMonthlySales > base.finance.requiredMonthlySales);
  p.haha.processing = 5.95;

  p.haha.shrinkage = 3;
  const higherShrink = ctx.compute(p);
  assert.ok(higherShrink.finance.requiredMonthlySales > base.finance.requiredMonthlySales);
  p.haha.shrinkage = 1.5;

  p.haha.aiPerOrder = 0.5;
  const higherAi = ctx.compute(p);
  assert.ok(higherAi.finance.requiredMonthlySales > base.finance.requiredMonthlySales);
  p.haha.aiPerOrder = 0.05;

  p.haha.maintenance = 65;
  const higherFixed = ctx.compute(p);
  closeTo(
    higherFixed.finance.requiredMonthlySales - base.finance.requiredMonthlySales,
    50 / base.finance.contributionMargin,
    1e-6
  );
  p.haha.maintenance = 50;

  // A higher projected AOV lowers the per-order AI cost rate.
  p.uplift.basket.pct = 20;
  const higherAov = ctx.compute(p);
  assert.notEqual(higherAov.finance.requiredMonthlySales, base.finance.requiredMonthlySales);
  closeTo(
    higherAov.finance.aiCostRate,
    p.haha.aiPerOrder / higherAov.haha.aov,
    1e-9
  );
  p.uplift.basket.pct = 12;

  // Override uses HAHA share/rent, not the current-machine terms.
  p.site.overrideDeal = true;
  p.site.hahaShare = 20;
  p.site.hahaRent = 30;
  const overridden = ctx.compute(p);
  const expectedMargin = 1
    - p.haha.cogsRate / 100
    - 0.20
    - p.haha.processing / 100
    - p.haha.shrinkage / 100
    - p.haha.aiPerOrder / overridden.haha.aov;
  closeTo(overridden.finance.contributionMargin, expectedMargin, 1e-9);
  closeTo(
    overridden.finance.requiredMonthlySales,
    (overridden.finance.payment + overridden.finance.fixedMonthlyCosts) / overridden.finance.contributionMargin,
    1e-9
  );
  assert.ok(overridden.finance.fixedMonthlyCosts >= 30);

  p.invest.finance.enabled = false;
  assert.equal(ctx.compute(p).finance.requiredMonthlySales, null);

  const impossible = ctx.createSampleProject();
  impossible.haha.cogsRate = 100;
  assert.ok(ctx.compute(impossible).finance.contributionMargin <= 0);
  assert.equal(ctx.compute(impossible).finance.requiredMonthlySales, null);
});

test('cash purchase mode keeps the original project investment calculation', () => {
  const ctx = calcContext();
  const p = ctx.createSampleProject();
  p.invest.finance.enabled = false;
  const m = ctx.compute(p);
  assert.equal(m.invest.total, 4749);
  assert.equal(m.finance.totalInvestment, 4749);
  assert.equal(m.finance.cashDueAtSigning, 4749);
  assert.equal(m.finance.requiredMonthlySales, null);
  closeTo(m.invest.payback, 4749 / m.invest.delta, 1e-9);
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
  assert.equal(m.stress[0].incrementalCashFlow, undefined);
  closeTo(m.stress[0].payback, m.finance.incrementalPayback, 1e-9);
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
  assert.match(page, /step="1"\s+data-bind="baseline\.monthlyOrders"/);
  assert.match(page, /data-bind="baseline\.cogsRate"[^>]*value="45"/);
  assert.match(page, /data-bind="baseline\.cashlessShare"[^>]*value="70"/);
  assert.match(page, /data-bind="baseline\.cardFee"[^>]*value="5.95"/);
  assert.match(page, /data-bind="baseline\.readerFee"[^>]*value="9.95"/);
  assert.match(page, /data-bind="baseline\.platform"[^>]*value="15"/);
  assert.match(page, /data-bind="baseline\.other"[^>]*value="50"/);
  assert.match(page, /data-bind="baseline\.maintenance"[^>]*value="50"/);
});

test('report uses percentage growth and finance investment payback labels', () => {
  const ctx = loadContext(['config.js', 'utils.js', 'i18n.js', 'calc.js', 'ui-step2.js', 'ui-report.js']);
  ctx.project = ctx.createSampleProject();
  ctx.model = ctx.compute(ctx.project);
  const report = vm.runInContext('reportDocumentHtml(project, model)', ctx);
  assert.match(report, /12\.0%/);
  assert.match(report, /43\.36%/);
  assert.match(report, /Required Monthly Sales to Cover Financing/);
  assert.match(report, /Finance Eligible Amount/);
  assert.match(report, /Down Payment/);
  assert.match(report, /Non-financed Project Costs/);
  assert.match(report, /\$4,049\.10/);
  assert.match(report, /\$749\.90/);
  assert.match(report, /Standalone Finance Payback/);
  assert.match(report, /Incremental Finance Payback/);
  assert.match(report, /6\.9 mo/);
  assert.match(report, /15\.2 mo/);
  assert.doesNotMatch(report, /43\.360%/);
  assert.doesNotMatch(report, /\$2\.45|\$2\.20|Cantaloupe/);
});

test('report groups investment, financing, cash flow and return with inline formulas', () => {
  const ctx = loadContext(['config.js', 'utils.js', 'i18n.js', 'calc.js', 'ui-step2.js', 'ui-report.js']);
  ctx.project = ctx.createSampleProject();
  ctx.model = ctx.compute(ctx.project);
  const report = vm.runInContext('reportDocumentHtml(project, model)', ctx);
  const count = re => (report.match(re) || []).length;

  assert.match(report, /01 · Executive Summary/);
  assert.match(report, /02 · Site &amp; Diagnostic Overview/);
  assert.match(report, /03 · Estimated Growth Opportunity/);
  assert.match(report, /04 · Investment &amp; Financial Outlook/);
  assert.match(report, /05 · Next Steps &amp; Assessment Notes/);
  assert.match(report, /rep-sec-head/);
  assert.match(report, /rep-status-tag positive/);
  assert.match(report, /Positive Financial Outlook/);
  assert.equal(count(/Product Variety/g), 1);
  assert.equal(count(/Multi-Item Baskets/g), 1);
  assert.equal(count(/Stockout Recovery/g), 1);
  assert.equal(count(/Payment Convenience/g), 1);
  assert.equal(count(/Total Estimated Sales Growth/g), 1);
  assert.match(report, /Estimated Growth Drivers/);
  assert.match(report, /Estimated Monthly Operating Costs/);
  assert.match(report, /Current vs\. Estimated Performance/);
  assert.match(report, /Estimated Performance Under Growth Scenarios/);
  assert.match(report, /Assumption Status/);
  assert.match(report, /Estimated Monthly Sales Increase/);
  assert.match(report, /Calculation Basis/);
  assert.match(report, /Estimated Monthly Amount/);
  assert.match(report, /Growth Realization/);
  assert.equal(count(/Monthly Incremental Cash Flow/g), 0);
  assert.match(report, /rep-stress-table/);
  assert.match(report, /rep-base-row/);
  assert.match(report, /43\.36%/);
  assert.match(report, /\+\$650/);
  assert.match(report, /rep-final-sec/);
  assert.equal(ctx.t('s3.print'), 'Print / Save as PDF');
  assert.equal(ctx.t('s3.download'), 'Download HTML Report');
  assert.doesNotMatch(report, /Growth Type/);
  assert.doesNotMatch(report, /Estimated Impact/);
  assert.doesNotMatch(report, /Growth Rate:/);
  assert.doesNotMatch(report, /Estimated Sales Increase:/);
  assert.doesNotMatch(report, /Default growth assumptions/);
  assert.doesNotMatch(report, /Projected/);

  const order = [
    '<strong>Project Investment</strong>',
    '<strong>Financing Structure</strong>',
    '<strong>Financing Costs</strong>',
    '<strong>Cash Flow</strong>',
    '<strong>Investment Return</strong>'
  ].map(s => report.indexOf(s));
  assert.ok(order.every(i => i >= 0), 'all financial groups render');
  assert.deepEqual(order.slice().sort((a, b) => a - b), order);

  assert.match(report, /Equipment MSRP − Discount/);
  assert.match(report, /Equipment Price \+ Freight \+ Installation \+ Removal − Trade-in/);
  assert.match(report, /Finance Eligible Amount × Down Payment %/);
  assert.match(report, /MAX\(0, Total Project Investment − Finance Eligible Amount\)/);
  assert.match(report, /Amortized from Finance Principal, APR, and term/);
  assert.match(report, /Total Project Investment \+ Total Interest \+ Documentation Fee/);
  assert.match(report, /Down Payment \+ Non-financed Project Costs \+ Documentation Fee/);
  assert.match(report, /Estimated Sales − Total Operating Costs/);
  assert.match(report, /3-Year Estimated Net Gain/);
  assert.match(report, /Incremental Monthly Profit × 36 − Total Project Investment − Financing Cost Within 36 Months/);
  assert.match(report, /\$6,589\.79/);
  assert.doesNotMatch(report, /\(Monthly Payment \+ Fixed Monthly Costs\) ÷ Contribution Margin/);
  assert.match(report, /Finance Total Investment ÷ Estimated Net Profit/);
  assert.match(report, /Finance Total Investment ÷ Incremental Monthly Profit/);
  assert.doesNotMatch(report, /Calculation Methodology/);

  ctx.project.invest.finance.enabled = false;
  ctx.model = ctx.compute(ctx.project);
  const cash = vm.runInContext('reportDocumentHtml(project, model)', ctx);
  assert.match(cash, /Standalone Payback/);
  assert.match(cash, /Incremental Payback/);
  assert.match(cash, /Total Project Investment ÷ Estimated Net Profit/);
  assert.match(cash, /Total Project Investment ÷ Incremental Monthly Profit/);
  assert.doesNotMatch(cash, /Finance Eligible Amount/);
  assert.doesNotMatch(cash, /Amount Financed/);
  assert.doesNotMatch(cash, /Required Monthly Sales/);
  assert.doesNotMatch(cash, /Cash Due at Signing/);
  assert.doesNotMatch(cash, /rep-final-sec/);
});

test('print CSS protects table headers, groups and the final section', () => {
  const fs = require('fs');
  const printCss = fs.readFileSync('src/css/print.css', 'utf8');
  const reportCss = fs.readFileSync('src/css/report.css', 'utf8');
  assert.match(printCss, /@page \{ size: A4 portrait; margin: 0; \}/);
  assert.match(printCss, /padding: 14mm 12mm !important/);
  assert.match(printCss, /box-decoration-break: clone/);
  assert.doesNotMatch(printCss, /\.rep-sec \{ break-inside: avoid/);
  assert.match(printCss, /\.rep-table thead \{ display: table-header-group; \}/);
  assert.match(printCss, /\.rep-fin-group \{ break-inside: avoid; page-break-inside: avoid; \}/);
  assert.match(printCss, /\.rep-final-sec \{ break-before: page; page-break-before: always; \}/);
  assert.match(reportCss, /\.rep-table thead th \{[^}]*background: #111;[^}]*color: #fff;/);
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
  assert.equal(aovDefault.baseline.monthlyOrders, 955);
  assert.ok(Number.isInteger(aovDefault.baseline.monthlyOrders));
  closeTo(aovDefault.baseline.actualAov, 1500 / 955, 1e-9);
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

test('finance tooltips and Calculation Logic match the implemented formulas', () => {
  const ctx = calcContext();
  assert.equal(
    ctx.t('s2.incrementalFinancedHelp'),
    "Months required for HAHA's additional monthly profit over the current machine to recover the full project investment."
  );
  assert.equal(
    ctx.t('s2.standaloneFinancedHelp'),
    "Months required for HAHA's monthly net profit to recover the full project investment."
  );
  assert.equal(
    ctx.t('s2.requiredSalesFinancingHelp'),
    "Estimated monthly sales needed for HAHA's operating profit to cover the monthly financing payment."
  );
  assert.match(ctx.t('s2.logicFinance'), /Incremental Finance Payback = Finance Total Investment ÷ Monthly Profit Improvement/);
  assert.match(ctx.t('s2.logicFinance'), /old machine profit is a comparison baseline/);
  assert.match(ctx.t('s2.logicFinance'), /Contribution Margin = 1 − COGS Rate/);
  assert.match(ctx.t('s2.logicFinance'), /AI Cost Rate = AI Fee per Order ÷ Projected AOV/);
  assert.match(ctx.t('s2.logicFinance'), /displayed to one decimal/);
  assert.doesNotMatch(ctx.t('s2.logicFinance'), /rounded up/);
  assert.match(ctx.t('s2.logicGrowth'), /28% order growth \+ 12% AOV growth/);
  assert.match(ctx.t('s2.logicGrowth'), /43\.36%/);
  assert.match(ctx.t('s2.logicBaseline'), /whole units/);
  assert.match(ctx.t('s2.logicProfit'), /Incomplete/);
  assert.doesNotMatch(ctx.t('s2.logicCosts'), /Fixed costs include fixed site rent/);

  ctx.app.lang = 'zh';
  assert.equal(
    ctx.t('s2.incrementalFinancedHelp'),
    'HAHA 每月比旧机器多赚的钱，需要多少个月才能覆盖全部项目投资。'
  );
  assert.equal(
    ctx.t('s2.standaloneFinancedHelp'),
    'HAHA 全部月净利润覆盖全部项目投资所需的月份。'
  );
  assert.equal(ctx.t('s2.requiredSalesFinancingHelp'), 'HAHA 经营利润覆盖每月融资月供所需的最低月销售额估算。');
  assert.match(ctx.t('s2.logicFinance'), /旧机器原有利润仅作为对比基准/);
  assert.match(ctx.t('s2.logicFinance'), /贡献利润率/);
  assert.doesNotMatch(ctx.t('s2.logicFinance'), /向上取整/);
});

test('report and dashboard use the same computed monthly profit improvement', () => {
  const ctx = loadContext(['config.js', 'utils.js', 'i18n.js', 'calc.js', 'ui-step2.js', 'ui-report.js']);
  ctx.project = ctx.createSampleProject();
  ctx.model = ctx.compute(ctx.project);
  const report = vm.runInContext('reportDocumentHtml(project, model)', ctx);
  assert.match(report, /\+\$316\/mo/);
  assert.match(report, /\$2,150/);
  assert.match(report, /\$691/);

  const storage = new Map();
  const dashCtx = loadContext(['config.js', 'utils.js', 'i18n.js', 'calc.js', 'store.js', 'ui-pages.js'], {
    window: { localStorage: {
      setItem: (key, value) => storage.set(key, String(value)),
      getItem: key => storage.has(key) ? storage.get(key) : null,
      removeItem: key => storage.delete(key)
    } }
  });
  const sample = dashCtx.createSampleProject();
  const model = dashCtx.compute(sample);
  vm.runInContext('app.projects = [__sample]; app.activeId = __sample.id;', Object.assign(dashCtx, { __sample: sample }));
  const dashboard = vm.runInContext('renderDashboard()', dashCtx);
  assert.ok(dashboard.includes(dashCtx.signedMoney(model.invest.delta, 0)));
  assert.match(dashboard, /Required Monthly Sales to Cover Financing/);
  assert.match(dashboard, /\$1,131\/mo/);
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
  assert.equal(exportCtx.round2(payload.projects[0].baseline.actualAov), 1.57);
  assert.equal(payload.projects[0].baseline.monthlyOrders, 955);
  assert.equal(payload.appVersion, '2.7');
});
