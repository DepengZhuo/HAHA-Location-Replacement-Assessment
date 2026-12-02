/* =====================================================================
   HAHA Location Replacement Assessment v2.7
   ===================================================================== */
'use strict';

function num(v) {
  if (v === '' || v === null || v === undefined) return 0;
  const n = parseFloat(v);
  return isFinite(n) ? n : 0;
}
function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
function round1(v) { return Math.round(v * 10) / 10; }

/* Monthly Sales is the fixed anchor. Monthly Orders and Actual AOV are the
   two linked fields:
   - editing AOV       -> Monthly Orders = round(Monthly Sales ÷ AOV)
   - editing Orders    -> Actual AOV    = round2(Monthly Sales ÷ Orders)
   - editing Sales     -> keep the last-edited field fixed and recalculate
                          the other one.
   Orders are rounded to whole units because they represent counts; AOV keeps
   two decimals. */
function syncBaselineAov(p, source) {
  if (!p || !p.baseline) return;
  const b = p.baseline;
  if (!['aov', 'orders'].includes(b.aovSource)) b.aovSource = 'aov';

  const sales = Math.max(0, num(b.monthlySales));
  const aov = Math.max(0, num(b.actualAov));
  const orders = Math.max(0, num(b.monthlyOrders));

  if (source === 'aov') {
    b.aovSource = 'aov';
    b.monthlyOrders = sales > 0 && aov > 0 ? Math.round(sales / aov) : 0;
  } else if (source === 'orders') {
    b.aovSource = 'orders';
    if (sales > 0 && orders > 0) b.actualAov = round2(sales / orders);
  } else if (source === 'sales') {
    if (b.aovSource === 'orders' && orders > 0 && sales > 0) {
      b.actualAov = round2(sales / orders);
    } else if (aov > 0) {
      b.aovSource = 'aov';
      b.monthlyOrders = sales > 0 ? Math.round(sales / aov) : 0;
    } else if (orders > 0 && sales > 0) {
      b.aovSource = 'orders';
      b.actualAov = round2(sales / orders);
    } else {
      b.monthlyOrders = 0;
    }
  }

  if (p.uplift && p.uplift.basketAov) {
    p.uplift.basketAov.notIncluded = Math.max(0, num(b.actualAov));
  }
}

function cashRecoveryMonths(initialCash, duringTermCash, termMonths, afterTermCash) {
  const initial = Math.max(0, num(initialCash));
  const term = Math.max(0, Math.round(num(termMonths)));
  const during = num(duringTermCash);
  const after = num(afterTermCash);
  if (initial <= 0) return 0;
  if (during > 0) {
    const monthsDuringTerm = Math.ceil(initial / during - 1e-9);
    if (monthsDuringTerm <= term) return monthsDuringTerm;
  }
  const remainingAfterTerm = Math.max(0, initial - during * term);
  return after > 0 ? term + Math.ceil(remainingAfterTerm / after - 1e-9) : Infinity;
}

function paybackText(m, months) {
  if (!m.hasData) return '—';
  if (!Number.isFinite(months)) return t('s2.paybackUnavailable');
  if (m.finance.cashDueAtSigning <= 0) return t('s2.noUpfrontCash');
  return monthsFmt(months);
}

function interestPaidWithin(principal, aprPct, months, horizon) {
  const p = Math.max(0, num(principal));
  const n = Math.max(1, Math.round(num(months)));
  const r = Math.max(0, num(aprPct)) / 100 / 12;
  if (p === 0 || r === 0) return 0;
  const pmt = amortize(p, aprPct, n);
  let balance = p;
  let interest = 0;
  const count = Math.min(Math.max(0, Math.round(num(horizon))), n);
  for (let i = 0; i < count; i++) {
    const part = balance * r;
    interest += part;
    balance = Math.max(0, balance - (pmt - part));
  }
  return interest;
}

function compute(p) {
  /* 1. Replacement Urgency Score (0–100): Hardware Pain (0–40) + 6 Diagnostics (0–60) */
  const ageKnown = p.machine.age !== '' && p.machine.age !== null && p.machine.age !== undefined;
  const ageVal = num(p.machine.age);
  const ageValid = ageKnown && isFinite(Number(p.machine.age)) && Number(p.machine.age) >= 0;
  const agePts = !ageKnown ? 0 : (ageVal >= 7 ? 12 : ageVal >= 4 ? 6 : 0);
  const pays = Array.isArray(p.machine.payments) ? p.machine.payments : [];
  const payAnswered = pays.length > 0;
  const hasCard = pays.includes('card');
  const hasMobile = pays.includes('mobile');
  const payPts = !payAnswered ? 0 : ((!hasCard && !hasMobile) ? 12 : (!hasMobile ? 5 : 0));
  const monPts = p.machine.monitoring === 'no' ? 8 : 0;
  const condPts = p.machine.condition === 'poor' ? 8 : (p.machine.condition === 'fair' ? 4 : 0);
  const hwPts = clamp(agePts + payPts + monPts + condPts, 0, 40);

  const diagKeys = ['q1', 'q2', 'q3', 'q4', 'q5', 'q6'];
  const diagValues = diagKeys.map(k => p.diag[k]);
  const diagAnswered = diagValues.every(v => v === 0 || v === 5 || v === 10);
  const offensePts = num(p.diag.q1) + num(p.diag.q2) + num(p.diag.q3); // 0–30
  const defensePts = num(p.diag.q4) + num(p.diag.q5) + num(p.diag.q6); // 0–30
  const commercialPts = clamp(offensePts + defensePts, 0, 60);
  const urgencyTotal = clamp(hwPts + commercialPts, 0, 100);
  const urgencyTier = urgencyTotal >= 75 ? 'strong' : urgencyTotal >= 50 ? 'model' : 'low';
  const step1Complete = !!(String(p.meta.locationName || '').trim() && ageValid &&
    ['good', 'fair', 'poor'].includes(p.machine.condition) &&
    ['yes', 'no'].includes(p.machine.monitoring) &&
    payAnswered && diagAnswered);

  const hiddenRepairRisk = (ageKnown && ageVal >= 7) || p.machine.condition === 'poor';

  const rationale = [];
  if (ageKnown && ageVal >= 7) rationale.push({ code: 'age', vars: { years: Math.round(ageVal) } });
  if (p.machine.condition === 'poor') rationale.push({ code: 'condition' });
  if (payAnswered && !hasCard && !hasMobile) rationale.push({ code: 'noCashless' });
  else if (payAnswered && !hasMobile) rationale.push({ code: 'noMobile' });
  if (p.machine.monitoring === 'no') rationale.push({ code: 'monitoring' });
  ['q1', 'q2', 'q3', 'q4', 'q5', 'q6'].forEach(k => {
    const score = num(p.diag[k]);
    if (score > 0) rationale.push({ code: k, vars: { score } });
  });
  if (!rationale.length && step1Complete) rationale.push({ code: 'default' });

  /* 2. Single-Source Sales Baseline (30-day backend basis) */
  const b = p.baseline;
  const oldSales = Math.max(0, num(b.monthlySales));
  const storedOrders = Math.max(0, num(b.monthlyOrders));
  const storedAov = Math.max(0, num(b.actualAov));
  // Monthly Orders and Actual AOV are linked fields maintained by
  // syncBaselineAov()/normalization. Compute uses the stored values directly:
  // a cleared field stays incomplete instead of silently inventing a value.
  const oldAov = storedAov;
  const oldMonthlyOrders = storedOrders;
  const oldDailyOrders = oldMonthlyOrders > 0 ? oldMonthlyOrders / 30 : 0;

  // Growth recommendation quadrant: current monthly sales + Step 1 score.
  const highRev = oldSales >= REVENUE_LINE;
  const highUrg = urgencyTotal >= URGENCY_HIGH_LINE;
  const quadrantId = highRev ? (highUrg ? 1 : 2) : (highUrg ? 3 : 4);

  const siteTerms = dealTerms(p.site.deal, p.site.share, p.site.rent);
  const oldSiteFee = oldSales * siteTerms.share / 100 + siteTerms.rent;

  const oldDetail = {
    cogs: oldSales * clamp(num(b.cogsRate), 0, 100) / 100,
    commission: oldSiteFee,
    processing: oldSales * clamp(num(b.cashlessShare), 0, 100) / 100 * clamp(num(b.cardFee), 0, 100) / 100,
    reader: Math.max(0, num(b.readerFee)),
    platform: Math.max(0, num(b.platform)),
    maintenance: Math.max(0, num(b.maintenance)),
    other: Math.max(0, num(b.other))
  };

  let oldProfitCalc = 0;
  let oldCostCalc = 0;
  let profitComplete = true;
  const provided = value => value !== '' && value !== null && value !== undefined && Number.isFinite(Number(value));
  const within = (value, min, max) => provided(value) && Number(value) >= min && Number(value) <= max;
  if (b.profitMode === 'actual') {
    profitComplete = provided(b.actualProfit);
    oldProfitCalc = profitComplete ? num(b.actualProfit) : 0;
    oldCostCalc = oldSales - oldProfitCalc;
  } else if (b.profitMode === 'detail') {
    const detailInputsComplete = within(b.cogsRate, 0, 100) && within(b.cashlessShare, 0, 100) &&
      within(b.cardFee, 0, 100) && within(b.readerFee, 0, Infinity) && within(b.platform, 0, Infinity) &&
      within(b.maintenance, 0, Infinity) && within(b.other, 0, Infinity) &&
      ['share', 'rent', 'combo', 'none'].includes(p.site.deal) &&
      ((p.site.deal !== 'share' && p.site.deal !== 'combo') || within(p.site.share, 0, 100)) &&
      ((p.site.deal !== 'rent' && p.site.deal !== 'combo') || within(p.site.rent, 0, Infinity));
    profitComplete = detailInputsComplete;
    oldCostCalc = oldDetail.cogs + oldDetail.commission + oldDetail.processing + oldDetail.reader + oldDetail.platform + oldDetail.maintenance + oldDetail.other;
    oldProfitCalc = oldSales - oldCostCalc;
  } else if (b.profitMode === 'margin') {
    profitComplete = within(b.estMarginPct, 0, 100);
    oldProfitCalc = profitComplete ? oldSales * clamp(num(b.estMarginPct), 0, 100) / 100 : 0;
    oldCostCalc = oldSales - oldProfitCalc;
  } else {
    profitComplete = false;
  }
  const oldProfit = profitComplete ? oldProfitCalc : null;
  const oldCost = profitComplete ? oldCostCalc : null;
  const oldMargin = profitComplete && oldSales > 0 ? (oldProfitCalc / oldSales) * 100 : null;

  /* 4. Growth assumptions */
  const up = p.uplift;
  const vPct = Math.max(0, num(up.variety.pct));
  const sPct = Math.max(0, num(up.stock.pct));
  const pPct = Math.max(0, num(up.payment.pct));

  const orderRaw = vPct + sPct + pPct;
  const orderPct = orderRaw;
  const basketValues = up.basketAov || {};
  const basketStatus = up.basket.accept === 'yes' ? 'supported' : up.basket.accept === 'partial' ? 'toValidate' : 'notIncluded';
  const projectedAov = basketStatus === 'notIncluded' ? oldAov : Math.max(oldAov, Math.max(0, num(basketValues[basketStatus])));

  const hahaMonthlyOrders = oldMonthlyOrders * (1 + orderPct / 100);
  const hahaDailyOrders = hahaMonthlyOrders / 30;
  const hahaAov = projectedAov;
  const hahaSales = hahaMonthlyOrders * hahaAov;

  const varietyRev = (vPct / 100) * oldSales;
  const stockRev   = (sPct / 100) * oldSales;
  const paymentRev = (pPct / 100) * oldSales;
  const basketRev  = basketStatus === 'notIncluded' ? 0 : hahaMonthlyOrders * (hahaAov - oldAov);
  const totalRevenueGrowth = hahaSales - oldSales;
  const aovGrowthPct = oldAov > 0 ? ((projectedAov / oldAov) - 1) * 100 : 0;
  const totalRevenueGrowthPct = oldSales > 0 && oldAov > 0
    ? ((1 + orderPct / 100) * (projectedAov / oldAov) - 1) * 100
    : 0;
  const appliedPct = {
    variety: vPct,
    stock: sPct,
    payment: pPct
  };

  /* 5. HAHA P&L */
  const h = p.haha;
  const hahaTerms = p.site.overrideDeal
    ? dealTerms(p.site.deal, p.site.hahaShare, p.site.hahaRent)
    : siteTerms;

  const cogsRate = clamp(num(h.cogsRate), 0, 100);
  const procRate = clamp(num(h.processing), 0, 100);
  const shrinkRate = clamp(num(h.shrinkage), 0, 100);
  const aiPerOrder = Math.max(0, num(h.aiPerOrder));

  const hahaCogs = hahaSales * cogsRate / 100;
  const hahaShareCost = hahaSales * hahaTerms.share / 100;
  const hahaRent = hahaTerms.rent;
  const hahaSiteFee = hahaShareCost + hahaRent;
  const hahaProcessing = hahaSales * procRate / 100;
  const hahaShrinkage = hahaSales * shrinkRate / 100;
  const extraCosts = Array.isArray(h.extraCosts) ? h.extraCosts : [];
  const extraCostTotal = extraCosts.reduce((sum, item) => sum + Math.max(0, num(item && item.amount)), 0);
  const hahaFixed = Math.max(0, num(h.saas)) + Math.max(0, num(h.sim)) + Math.max(0, num(h.pos)) + Math.max(0, num(h.maintenance)) + Math.max(0, num(h.other)) + extraCostTotal;
  const hahaAi = hahaMonthlyOrders * aiPerOrder;
  // Display buckets are computed here once so the live page and the report do
  // not each rebuild the cost composition.
  const hahaSoftware = Math.max(0, num(h.saas)) + Math.max(0, num(h.sim)) + Math.max(0, num(h.pos)) + hahaAi;
  const hahaOtherCost = hahaShrinkage + Math.max(0, num(h.maintenance)) + Math.max(0, num(h.other)) + extraCostTotal;

  const hahaCost = hahaCogs + hahaSiteFee + hahaProcessing + hahaShrinkage + hahaFixed + hahaAi;
  const hahaProfit = hahaSales - hahaCost;
  const hahaMargin = hahaSales > 0 ? (hahaProfit / hahaSales) * 100 : 0;

  const varRateSum = (cogsRate + hahaTerms.share + procRate + shrinkRate) / 100;
  const fixedTotal = hahaFixed + hahaRent;
  const zeroGrowthProfit = oldSales - (oldSales * varRateSum) - fixedTotal - (oldMonthlyOrders * aiPerOrder);

  /* 6. Model Recommendation (Daily Orders + Frozen Machine Type) & Net Investment */
  // The automatically recommended model is sized from observed current demand.
  // Forecast growth is a capacity-risk signal, not a reason to upsell by default.
  const basisDailyOrders = oldDailyOrders;
  const recModelId = recommendedModel(basisDailyOrders, p.machine.type, p.meta.venue);
  const forecastModelId = recommendedModel(hahaDailyOrders, p.machine.type, p.meta.venue);
  const forecastDailyOrders = hahaDailyOrders;
  const effectiveModelId = p.invest.modelManual ? p.invest.modelId : recModelId;
  const activeModel = MODELS.find(m => m.id === effectiveModelId) || MODELS[2];
  const recModel = MODELS.find(m => m.id === recModelId) || MODELS[2];
  const recFrozen = p.machine.type === 'frozen';
  const recLowVolume = recFrozen && basisDailyOrders < 15;

  const equipmentMsrp = activeModel.msrp;
  const finalPriceModelMatches = !p.invest.finalPriceModelId || p.invest.finalPriceModelId === effectiveModelId;
  const equipment = p.invest.finalPrice !== '' && p.invest.finalPrice !== null && p.invest.finalPrice !== undefined && finalPriceModelMatches
    ? Math.max(0, num(p.invest.finalPrice)) : equipmentMsrp;
  const freightAmount = p.invest.freightAmount === '' || p.invest.freightAmount === null || p.invest.freightAmount === undefined ? FREIGHT_FEE : Math.max(0, num(p.invest.freightAmount));
  const freight = p.invest.freight ? freightAmount : 0;
  const install = Math.max(0, num(p.invest.install));
  const removal = Math.max(0, num(p.invest.removal));
  const tradeIn = Math.max(0, num(p.invest.tradeIn));
  const investment = Math.max(0, equipment + freight + install + removal - tradeIn);

  const delta = hahaProfit - oldProfitCalc;
  const annualDelta = delta * 12;
  const cashPayback = delta > 0 ? investment / delta : Infinity;
  const standalonePayback = hahaProfit > 0 ? investment / hahaProfit : Infinity;

  /* 7. Financing (CRITICAL: docFee ONLY at signing, NEVER inside principal) */
  const f = p.invest.finance;
  const financed = !!f.enabled;
  const down = investment * clamp(num(f.downPct), 0, 100) / 100;
  const docFee = Math.max(0, num(f.docFee));
  const principal = Math.max(0, investment - down);
  const finMonths = clamp(Math.round(num(f.term) || 12), 1, 60);
  const apr = Math.max(0, num(f.apr));
  const payment = amortize(principal, apr, finMonths);
  const cashDueAtSigning = financed ? (down + docFee) : investment;
  const totalPaid = financed ? (investment + payment * finMonths - principal + docFee) : investment;
  const totalInterest = financed ? Math.max(0, payment * finMonths - principal) : 0;
  const financeTotalInvestment = financed ? investment + totalInterest + docFee : investment;
  const coverage = payment > 0 ? hahaProfit / payment : Infinity;
  const cashAfter = hahaProfit - payment;
  const vsOldCash = cashAfter - oldProfitCalc;
  const monthlyIncrementalCashFlow = delta - (financed ? payment : 0);
  const paybackTermMonths = financed ? finMonths : 0;
  const standaloneCashPayback = !profitComplete || hahaProfit <= 0 ? Infinity : financed
    ? cashRecoveryMonths(cashDueAtSigning, cashAfter, paybackTermMonths, hahaProfit)
    : (hahaProfit > 0 ? investment / hahaProfit : Infinity);
  const incrementalCashPayback = !profitComplete || delta <= 0 ? Infinity : financed
    ? (monthlyIncrementalCashFlow > 0 ? cashRecoveryMonths(cashDueAtSigning, monthlyIncrementalCashFlow, paybackTermMonths, delta) : Infinity)
    : cashPayback;
  const payback = financed ? incrementalCashPayback : cashPayback;
  const selfFunding = financed && payment > 0 && hahaProfit >= payment && delta > 0 && vsOldCash >= 0;
  const financingCost36 = financed ? interestPaidWithin(principal, apr, finMonths, 36) + docFee : 0;
  const threeYearNet = delta * 36 - investment - financingCost36;
  const roi3 = investment > 0 ? (threeYearNet / investment) * 100 : 0;

  /* 8. Break-even growth: scale the currently selected order and basket
     assumptions until HAHA profit reaches the target. Only the resulting
     required sales growth is exposed; required order/AOV growth are not
     separate outputs in the final presentation. */
  function breakEvenFor(targetProfit) {
    if (!profitComplete || !(oldSales > 0 && oldMonthlyOrders > 0 && oldAov > 0)) {
      return { achievable: false, reason: 'noData' };
    }
    const target = Number(targetProfit);
    if (!Number.isFinite(target)) return { achievable: false, reason: 'noData' };

    const orderRate = orderPct / 100;
    const aovDelta = projectedAov - oldAov;
    const atScale = scale => {
      const orders = oldMonthlyOrders * (1 + orderRate * scale);
      const aov = oldAov + aovDelta * scale;
      const sales = orders * aov;
      const profit = sales * (1 - varRateSum) - fixedTotal - orders * aiPerOrder;
      return {
        sales,
        profit,
        salesGrowthPct: oldSales > 0 ? (sales / oldSales - 1) * 100 : 0
      };
    };

    const start = atScale(0);
    if (start.profit >= target) {
      return { achievable: true, requiredSalesGrowthPct: 0, sales: start.sales, profit: start.profit };
    }
    if (orderRate <= 0 && aovDelta <= 0) return { achievable: false, reason: 'noGrowth' };

    let high = 1;
    let highResult = atScale(high);
    let guard = 0;
    while (highResult.profit < target && high < 1e6 && guard++ < 40) {
      high *= 2;
      highResult = atScale(high);
    }
    if (highResult.profit < target) return { achievable: false, reason: 'unreachable' };

    let low = 0;
    for (let i = 0; i < 80; i++) {
      const mid = (low + high) / 2;
      if (atScale(mid).profit >= target) high = mid; else low = mid;
    }
    const result = atScale(high);
    return {
      achievable: true,
      requiredSalesGrowthPct: Math.max(0, result.salesGrowthPct),
      sales: result.sales,
      profit: result.profit
    };
  }
  const breakEvenOperating = breakEvenFor(oldProfitCalc);
  const breakEvenCashFlow = financed ? breakEvenFor(oldProfitCalc + payment) : null;

  /* 9. Stress Test: realize 100% / 80% / 60% of projected growth above baseline. */
  const stress = [1, 0.8, 0.6].map(scale => {
    const sSales = oldSales + (hahaSales - oldSales) * scale;
    const sOrders = oldMonthlyOrders + (hahaMonthlyOrders - oldMonthlyOrders) * scale;
    const sProfit = sSales - (sSales * varRateSum) - fixedTotal - (sOrders * aiPerOrder);
    const sDelta = sProfit - oldProfitCalc;
    const sCashAfterPayment = sProfit - (financed ? payment : 0);
    const sIncrementalCashFlow = sDelta - (financed ? payment : 0);
    const sPayback = financed
      ? (sIncrementalCashFlow > 0 ? cashRecoveryMonths(cashDueAtSigning, sIncrementalCashFlow, paybackTermMonths, sDelta) : Infinity)
      : (sDelta > 0 ? investment / sDelta : Infinity);
    return {
      scale,
      sales: sSales,
      profit: sProfit,
      delta: sDelta,
      payback: sPayback,
      coverage: payment > 0 ? sProfit / payment : Infinity,
      cashAfterPayment: sCashAfterPayment,
      incrementalCashFlow: sIncrementalCashFlow
    };
  });

  /* 10. Business Viability Verdict (No internal A/B grade jargon) */
  const hasData = oldSales > 0 && oldMonthlyOrders > 0 && oldAov > 0 && profitComplete;
  const relGain = oldProfitCalc > 0 ? delta / oldProfitCalc : (delta >= 200 ? 1 : 0);
  let verdict = 'defer'; // 'strong' | 'positive' | 'conditional' | 'defer'
  if (hasData && delta > 0) {
    if (payback <= 24 && relGain >= 0.2 && (!financed || (coverage >= 1.5 && vsOldCash >= 0))) verdict = 'strong';
    else if (payback <= 36 && (!financed || coverage >= 1.2)) verdict = 'positive';
    else if (payback <= 48) verdict = 'conditional';
  }
  const viable = verdict === 'strong' || verdict === 'positive';

  /* 11. Warnings */
  const warnings = [];
  if (!hasData) warnings.push({ level: 'info', code: 'noSales' });
  if (orderRaw > 100 || projectedAov > oldAov * 2) warnings.push({ level: 'warn', code: 'highGrowthAssumption' });
  if (hasData && financed && coverage < 1.25) warnings.push({ level: 'warn', code: 'coverageLow', vars: { coverage: coverage.toFixed(2) } });
  if (hasData && delta > 0 && payback > 36) warnings.push({ level: 'warn', code: 'longPayback', vars: { months: payback.toFixed(0) } });
  if (recLowVolume && hasData) warnings.push({ level: 'warn', code: 'frozenLowVolume', vars: { orders: basisDailyOrders.toFixed(1) } });
  if (hasData && forecastModelId !== recModelId) warnings.push({ level: 'info', code: 'forecastCapacity', vars: { current: recModel.name, forecast: (MODELS.find(m => m.id === forecastModelId) || recModel).name, orders: forecastDailyOrders.toFixed(1) } });
  if (hasData && financed && monthlyIncrementalCashFlow < 0) warnings.push({ level: 'warn', code: 'financeCashFlowNegative' });
  if (hasData && financed && cashAfter < 0) warnings.push({ level: 'warn', code: 'financeCashAfterNegative' });
  if (profitComplete && oldProfitCalc > oldSales && oldSales > 0) warnings.push({ level: 'warn', code: 'profitExceedsSales' });
  if (profitComplete && oldProfitCalc < 0) warnings.push({ level: 'warn', code: 'negativeOldProfit' });

  return {
    hasData,
    quadrantId,
    step1Complete,
    urgency: { total: urgencyTotal, hwPts, commercialPts, offensePts, defensePts, tier: urgencyTier, complete: step1Complete, diagAnswered, payAnswered, ageKnown },
    hiddenRepairRisk,
    rationale,
    siteTerms,
    hahaTerms,
    old: { sales: oldSales, monthlyOrders: oldMonthlyOrders, dailyOrders: oldDailyOrders, aov: oldAov, siteFee: oldSiteFee, profit: oldProfit, profitComplete, cost: oldCost, margin: oldMargin, detail: oldDetail },
    growth: { orderRaw, orderPct, basketStatus, projectedAov, aovGrowthPct, appliedPct, varietyRev, stockRev, paymentRev, basketRev, estimatedMonthlySalesIncrease: basketRev, totalRevenueGrowth, totalRevenueGrowthPct },
    haha: { sales: hahaSales, monthlyOrders: hahaMonthlyOrders, dailyOrders: hahaDailyOrders, aov: hahaAov, cogs: hahaCogs, shareCost: hahaShareCost, rent: hahaRent, siteFee: hahaSiteFee, processing: hahaProcessing, shrinkage: hahaShrinkage, fixed: hahaFixed, extraCostTotal, extraCosts, ai: hahaAi, software: hahaSoftware, otherCost: hahaOtherCost, cost: hahaCost, profit: hahaProfit, margin: hahaMargin, zeroGrowthProfit },
    invest: { recModelId, recModelName: recModel.name, recDailyOrders: basisDailyOrders, forecastDailyOrders, forecastModelId, recFrozen, recLowVolume, effectiveModelId, model: activeModel, recModel, equipment, equipmentMsrp, freight, freightAmount, install, removal, tradeIn, total: investment, delta, annualDelta, payback, cashPayback, standalonePayback, threeYearNet, roi3 },
    finance: { enabled: financed, down, docFee, principal, months: finMonths, apr, payment, cashDueAtSigning, initialCashOutlay: cashDueAtSigning, totalPaid, totalInterest, totalInvestment: financeTotalInvestment, amountFinanced: principal, financingCost36, coverage, cashAfter, vsOldCash, monthlyIncrementalCashFlow, standaloneCashPayback, incrementalCashPayback, selfFunding },
    breakEven: { operating: breakEvenOperating, cashFlow: breakEvenCashFlow },
    stress,
    verdict,
    viable,
    warnings,
  };
}

function syncUpliftBase(p, force) {
  if (!p || !p.uplift) return false;

  const keys = ['variety', 'basket', 'stock', 'payment'];
  const q = compute(p).quadrantId;

  keys.forEach(k => {
    if (!p.uplift[k]) p.uplift[k] = { accept: 'partial', pct: 0, custom: false };
  });

  // Projects saved by the previous v2.4 zero-growth default are migrated to
  // Tentative recommendations once. A real custom percentage is preserved.
  const legacyZeroDefault = p.uplift.initialized && !Number(p.uplift._baseQ) &&
    keys.every(k => p.uplift[k].accept === 'no' && num(p.uplift[k].pct) === 0 && !p.uplift[k].custom);
  if (legacyZeroDefault) keys.forEach(k => { p.uplift[k].accept = 'partial'; });

  const refresh = !!force || !p.uplift.initialized || Number(p.uplift._baseQ) !== q || legacyZeroDefault || Number(p.uplift._matrixVersion) !== UPLIFT_MATRIX_VERSION;

  if (force) {
    keys.forEach(k => {
      p.uplift[k].accept = 'yes';
      p.uplift[k].custom = false;
    });
  }

  if (refresh || force) {
    keys.forEach(k => {
      const item = p.uplift[k];
      if (!item.custom) {
        const factor = item.accept === 'yes' ? 1 : item.accept === 'partial' ? 0.5 : 0;
        item.pct = round1(QUADRANT_BASE[q][k] * factor);
      }
    });
  }

  p.uplift._baseQ = q;
  p.uplift._matrixVersion = UPLIFT_MATRIX_VERSION;
  p.uplift.initialized = true;
  return refresh || !!force;
}

/* Step completion is based on the current data, not on a "visited" flag.
   Clearing a required field re-locks the forward action. */
function validateStep1(p) {
  if (!p) return { ok: false, missing: ['project'] };
  const missing = [];
  if (!String(p.meta.locationName || '').trim()) missing.push('locationName');
  if (p.machine.age === '' || p.machine.age === null || p.machine.age === undefined || !isFinite(Number(p.machine.age)) || Number(p.machine.age) < 0) missing.push('machineAge');
  if (!['good', 'fair', 'poor'].includes(p.machine.condition)) missing.push('condition');
  if (!['yes', 'no'].includes(p.machine.monitoring)) missing.push('monitoring');
  if (!Array.isArray(p.machine.payments) || !p.machine.payments.length) missing.push('payments');
  const diagOk = ['q1', 'q2', 'q3', 'q4', 'q5', 'q6'].every(k => [0, 5, 10].includes(p.diag[k]));
  if (!diagOk) missing.push('diag');
  return { ok: missing.length === 0, missing };
}

function validateStep2(p) {
  if (!p) return { ok: false, missing: ['project'] };
  const b = p.baseline;
  const f = p.invest.finance;
  const missing = [];

  if (!(num(b.monthlySales) > 0)) missing.push('monthlySales');
  // Monthly Orders and Actual AOV are linked through Monthly Sales; both must
  // have a usable value before the financial model is considered complete.
  if (!(num(b.monthlyOrders) > 0)) missing.push('monthlyOrders');
  if (!(num(b.actualAov) > 0)) missing.push('actualAov');
  if (!['actual', 'margin', 'detail'].includes(b.profitMode)) missing.push('profitMode');
  if (b.profitMode === 'actual' && (b.actualProfit === '' || b.actualProfit === null || b.actualProfit === undefined || !Number.isFinite(Number(b.actualProfit)))) missing.push('actualProfit');
  if (b.profitMode === 'margin' && !(Number.isFinite(Number(b.estMarginPct)) && num(b.estMarginPct) >= 0 && num(b.estMarginPct) <= 100)) missing.push('estMarginPct');
  if (b.profitMode === 'detail' && !compute(p).old.profitComplete) missing.push('detailInputs');

  if (!['share', 'rent', 'combo', 'none'].includes(p.site.deal)) missing.push('siteDeal');
  if ((p.site.deal === 'share' || p.site.deal === 'combo') && !(num(p.site.share) >= 0 && num(p.site.share) <= 100)) missing.push('siteShare');
  if ((p.site.deal === 'rent' || p.site.deal === 'combo') && !(num(p.site.rent) >= 0)) missing.push('siteRent');

  if (!MODELS.some(m => m.id === p.invest.modelId)) missing.push('model');

  if (f.enabled) {
    if (!(num(f.downPct) >= 0 && num(f.downPct) <= 100)) missing.push('downPct');
    if (!(num(f.term) >= 1 && num(f.term) <= 60)) missing.push('term');
    if (!(num(f.apr) >= 0)) missing.push('apr');
    if (!(num(f.docFee) >= 0)) missing.push('docFee');
  }

  return { ok: missing.length === 0, missing };
}

function canEnterStep(step, p) {
  if (!p) return false;
  if (step === 'step1' || step === 'dashboard' || step === 'projects') return true;
  const s1 = validateStep1(p);
  if (step === 'step2') return s1.ok;
  if (step === 'step3') return s1.ok && validateStep2(p).ok;
  return true;
}

function stepMissingText(step, p) {
  if (!p) return t('validate.project');
  if (step === 'step1') {
    const s1 = validateStep1(p);
    return s1.ok ? t('s1.footerReady') : t('validate.need', { items: s1.missing.map(k => t('validate.' + k)).join(' · ') });
  }
  if (step === 'step2') {
    const s1 = validateStep1(p);
    if (!s1.ok) return t('validate.step1First');
    const s2 = validateStep2(p);
    return s2.ok ? t('s2.footerReady') : t('validate.need', { items: s2.missing.map(k => t('validate.' + k)).join(' · ') });
  }
  return '';
}

function newCashAtMonth(m, i) {
  const f = m.finance;
  if (f.enabled) {
    const paidMonths = Math.min(i, f.months);
    return m.haha.profit * i - f.cashDueAtSigning - f.payment * paidMonths;
  }
  return m.haha.profit * i - m.invest.total;
}

function cumulativeSvg(m, w, h) {
  w = w || 680;
  h = h || 215;
  const months = 36;
  const oldEnd = m.old.profit * months;
  const newStart = newCashAtMonth(m, 0);
  const newEnd = newCashAtMonth(m, months);
  const vals = [0, oldEnd, newEnd, newStart];
  let max = Math.max.apply(null, vals);
  let min = Math.min.apply(null, vals);
  if (max === min) { max += 500; min -= 500; }
  const range = max - min;
  const rawStep = range / 5;
  const pow = Math.pow(10, Math.floor(Math.log10(rawStep || 1)));
  const step = ([1, 2, 2.5, 5, 10].find(c => range / (c * pow) <= 5) || 10) * pow;
  min = Math.floor(min / step) * step;
  max = Math.ceil(max / step) * step;
  const ticks = Math.max(1, Math.round((max - min) / step));

  const pad = { l: 58, r: 16, t: 16, b: 26 };
  const iw = w - pad.l - pad.r;
  const ih = h - pad.t - pad.b;
  const X = i => pad.l + (i / months) * iw;
  const Y = v => pad.t + ((max - v) / (max - min)) * ih;

  let grid = '';
  for (let k = 0; k <= ticks; k++) {
    const v = min + step * k;
    const y = Y(v);
    const lbl = Math.abs(v) >= 1000 ? (v < 0 ? '-$' : '$') + (Math.abs(v) / 1000).toFixed(1) + 'k' : money(v, 0);
    grid += `<line x1="${pad.l}" x2="${w - pad.r}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#e8e8e5" stroke-width="1"/>`;
    grid += `<text x="${pad.l - 6}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="9" fill="#777">${lbl}</text>`;
  }
  if (min < 0 && max > 0) {
    grid += `<line x1="${pad.l}" x2="${w - pad.r}" y1="${Y(0).toFixed(1)}" y2="${Y(0).toFixed(1)}" stroke="#bcbcb8" stroke-width="1"/>`;
  }

  let xLbl = '';
  [0, 6, 12, 18, 24, 30, 36].forEach(i => {
    xLbl += `<text x="${X(i).toFixed(1)}" y="${h - 7}" text-anchor="middle" font-size="9" fill="#777">${i === 0 ? '0' : i + 'm'}</text>`;
  });

  let oldPath = '';
  let newPath = '';
  for (let i = 0; i <= months; i++) {
    oldPath += `${i === 0 ? 'M' : 'L'} ${X(i).toFixed(1)} ${Y(m.old.profit * i).toFixed(1)} `;
    newPath += `${i === 0 ? 'M' : 'L'} ${X(i).toFixed(1)} ${Y(newCashAtMonth(m, i)).toFixed(1)} `;
  }

  /* Cash-flow crossover, including down payment / monthly payments when financed. */
  let cashPayback = Infinity;
  if (newCashAtMonth(m, 0) >= 0) {
    cashPayback = 0;
  } else {
    let prevDiff = newCashAtMonth(m, 0);
    for (let i = 1; i <= months; i++) {
      const diff = newCashAtMonth(m, i) - m.old.profit * i;
      if (diff >= 0) {
        cashPayback = prevDiff < 0 ? (i - 1) + (-prevDiff) / (diff - prevDiff) : i;
        break;
      }
      prevDiff = diff;
    }
  }

  let marker = '';
  const pb = cashPayback;
  if (isFinite(pb) && pb > 0 && pb <= months) {
    const px = X(pb);
    const py = Y(m.old.profit * pb);
    marker = `<line x1="${px.toFixed(1)}" x2="${px.toFixed(1)}" y1="${pad.t}" y2="${h - pad.b}" stroke="#1e7e4e" stroke-width="1" stroke-dasharray="3 3"/>
      <circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="4" fill="#1e7e4e"/>
      <text x="${Math.min(px + 7, w - 95).toFixed(1)}" y="${Math.max(py - 8, 24).toFixed(1)}" font-size="9.5" font-weight="800" fill="#1e7e4e">${esc(t('s2.cashPaybackShort') + ' ' + monthsFmt(pb))}</text>`;
  }

  return `<svg viewBox="0 0 ${w} ${h}" width="100%" style="display:block;height:auto">
    ${grid}
    <path d="${oldPath}" fill="none" stroke="#8f8f8b" stroke-width="1.8" stroke-dasharray="4 3"/>
    <path d="${newPath}" fill="none" stroke="#1e7e4e" stroke-width="2.4"/>
    ${marker}${xLbl}
  </svg>`;
}

function buildDecisionBullets(m) {
  const list = [];
  if (m.hasData && m.invest.delta > 0) {
    list.push(t('vReason.gain', {
      delta: signedMoney(m.invest.delta, 0),
      paybackLabel: t(m.finance.enabled ? 's2.kpiIncFinanced' : 's2.kpiInc'),
      inc: paybackText(m, m.finance.incrementalCashPayback)
    }));
    if (m.finance.enabled && m.finance.payment > 0) {
      list.push(t('vReason.fin', {
        profit: money(m.haha.profit, 0),
        pmt: money(m.finance.payment, 2),
        cash: money(m.finance.cashAfter, 0),
        vsOld: signedMoney(m.finance.vsOldCash, 0)
      }));
    } else {
      list.push(t('vReason.downside', { down: money(m.stress[2].profit, 0) }));
    }
  } else {
    list.push(t('vReason.neg'));
  }
  if (m.hiddenRepairRisk) list.push(t('s2.hiddenRiskText'));
  return list;
}

function buildConsultativeNextSteps(m) {
  if (m.verdict === 'strong') return [t('next.strong1'), t('next.strong2'), t('next.strong3')];
  if (m.verdict === 'positive') return [t('next.pos1'), t('next.pos2'), t('next.pos3')];
  if (m.verdict === 'conditional') return [t('next.cond1'), t('next.cond2'), t('next.cond3')];
  return [t('next.defer1'), t('next.defer2'), t('next.defer3')];
}
