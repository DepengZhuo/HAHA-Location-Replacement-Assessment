/* =====================================================================
   HAHA Location Replacement Assessment v2.5
   ===================================================================== */
'use strict';

function reportDocumentHtml(p, m) {
  const locName = p.meta.locationName || t('top.untitled');
  const cityState = [p.meta.city, p.meta.state].filter(Boolean).join(', ');
  const f = p.invest.finance;
  const bullets = buildDecisionBullets(m);
  const nextSteps = buildConsultativeNextSteps(m);
  const headline = t('repHead.' + m.verdict, { model: m.invest.model.name });

  const upRows = [
    { k: 'variety', label: t('s2.up1t'), rev: m.growth.varietyRev },
    { k: 'basket',  label: t('s2.up2t'), rev: m.growth.basketRev },
    { k: 'stock',   label: t('s2.up3t'), rev: m.growth.stockRev },
    { k: 'payment', label: t('s2.up4t'), rev: m.growth.paymentRev }
  ].map(r => {
    const u = p.uplift[r.k];
    const lbl = u.custom ? t('common.custom') : (u.accept === 'yes' ? t('common.yes') : u.accept === 'partial' ? t('common.partly') : t('common.no'));
    return `<tr><td>${esc(r.label)}</td><td>${esc(lbl)}</td><td class="r">${nf(m.growth.appliedPct[r.k], 1)}%</td><td class="r">+${money(r.rev, 0)}</td></tr>`;
  }).join('');

  const cashLabel = f.enabled ? t('s2.cashSigning') : t('r2.netInv');
  const cashValue = f.enabled ? money(m.finance.cashDueAtSigning, 0) : money(m.invest.total, 0);
  const reportBreakEven = result => {
    if (!result) return t('s2.beNotApplicable');
    if (!result.achievable) return t(result.reason === 'noData' ? 's2.beNoData' : 's2.beUnavailable');
    const salesGrowth = `${t('s2.beSales')}: ${pct(result.salesPct, 1)}`;
    return result.salesPct <= 0.0001 ? `${salesGrowth} · ${t('s2.beAlreadyMet')}` : salesGrowth;
  };

  return `
    <div class="proposal-paper">
      <div class="rep-header">
        <div class="rep-logo">HAHA VENDING</div>
        <div class="rep-doc-type">${esc(t('s3.docType'))}</div>
      </div>
      <h1 class="rep-title">${esc(locName)}</h1>
      <div class="rep-meta-bar">
        <div><span>${esc(t('s1.venue'))}:</span><strong>${esc(t('venue.' + p.meta.venue))}${cityState ? ' · ' + esc(cityState) : ''}</strong></div>
        <div><span>${esc(t('rep.date'))}:</span><strong>${esc(p.meta.date)}</strong></div>
        <div><span>${esc(t('rep.selectedModel'))}:</span><strong>${esc(m.invest.model.name)} (${esc(t('tag.' + m.invest.model.tag))})</strong></div>
        <div><span>${esc(t('rep.autoRecommended'))}:</span><strong>${esc(m.invest.recModel.name)} · ${nf(m.invest.recDailyOrders, 1)} ${esc(t('common.perDay'))}</strong></div>
      </div>

      <!-- Executive Summary (No duplicate Key Figures table) -->
      <div class="rep-sec" style="margin-top:0">
        <h3>${esc(t('s3.exec'))}</h3>
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:6px">
          <span class="status-badge ${m.verdict}">${esc(t('verdict.' + m.verdict))}</span>
          <strong style="font-size:15px">${esc(headline)}</strong>
        </div>
        <div style="font-size:12.5px;color:var(--muted);margin-bottom:10px">
          ${esc(m.invest.model.name)} · ${esc(t('rep.msrp'))}: ${money(m.invest.equipmentMsrp, 0)} · ${esc(t('rep.finalPrice'))}: <strong>${money(m.invest.equipment, 0)}</strong> · ${esc(t('r2.netInv'))}: <strong>${money(m.invest.total, 0)}</strong>
        </div>
        <div class="rep-stat-row">
          <div class="rep-stat"><span>${esc(t('s2.kpiGain'))}</span><strong>${signedMoney(m.invest.delta, 0)}${t('rep.perMonth')}</strong></div>
          <div class="rep-stat"><span>${esc(t('s2.kpiInc'))}</span><strong>${esc(monthsFmt(m.invest.payback))}</strong></div>
          <div class="rep-stat"><span>${esc(t('s2.kpi3yr'))}</span><strong>${signedMoney(m.invest.threeYearNet, 0)}</strong></div>
          <div class="rep-stat"><span>${esc(cashLabel)}</span><strong>${cashValue}</strong></div>
        </div>
        <div class="rep-note">${esc(t('rep.machineOnly'))}: ${esc(monthsFmt(m.invest.standalonePayback))} · ${esc(t('s2.kpiStandaloneSub'))}</div>
        <ul class="rep-list">${bullets.map(b => `<li>${esc(b)}</li>`).join('')}</ul>
        ${m.hasData ? `<div class="rep-note"><strong>${esc(t('rep.downsideTitle'))}:</strong> ${esc(t('rep.downsideText', { zero: money(m.haha.zeroGrowthProfit, 0), stress: money(m.stress[2].profit, 0) }))}</div>` : ''}
        ${m.hasData && m.invest.delta > 0 ? `<div class="rep-note">${esc(t('rep.delayText', { delta: money(m.invest.delta, 0), six: money(m.invest.delta * 6, 0) }))}</div>` : ''}
        ${m.warnings.length ? `<div class="rep-alert"><strong>${esc(t('rep.validationNotes'))}</strong><ul>${m.warnings.map(w => `<li>${esc(t('warn.' + w.code, w.vars))}</li>`).join('')}</ul></div>` : ''}
      </div>

      <!-- 01 · Site & Diagnostic Overview -->
      <div class="rep-sec">
        <h3>${esc(t('s3.sec1'))}</h3>
        <div class="rep-two">
          <table class="table">
            <tr><td>${esc(t('s1.mType'))}</td><td class="r"><strong>${esc(t('mtype.' + p.machine.type))}</strong></td></tr>
            <tr><td>${esc(t('s1.mAge'))} / ${esc(t('s1.mCond'))}</td><td class="r">${p.machine.age !== '' ? p.machine.age + ' ' + esc(t('rep.years')) : '—'} · ${esc(t('cond.' + p.machine.condition))}</td></tr>
            <tr><td>${esc(t('s1.mMon'))}</td><td class="r">${esc(t('common.' + p.machine.monitoring))}</td></tr>
            <tr><td>${esc(t('s1.railHw'))} / ${esc(t('s1.railComm'))}</td><td class="r">${m.urgency.hwPts}/40 · ${m.urgency.commercialPts}/60</td></tr>
            <tr class="total"><td>${esc(t('s1.railTitle'))}</td><td class="r">${m.urgency.total} / 100</td></tr>
          </table>
          <div>
            <ul class="rep-list" style="margin-top:0">
              ${m.rationale.map(r => `<li>${esc(t('why.' + r.code, r.vars))}</li>`).join('')}
            </ul>
          </div>
        </div>
        ${m.hiddenRepairRisk ? `<div class="rep-alert"><strong>${esc(t('s2.hiddenRiskTitle'))}:</strong> ${esc(t('s2.hiddenRiskText'))}</div>` : ''}
      </div>

      <!-- 02 · Before vs. After Economics & Cash Flow -->
      <div class="rep-sec">
        <h3>${esc(t('s3.sec2'))}</h3>
        <table class="table" style="margin-bottom:14px">
          <thead><tr><th>${esc(t('rep.growthDriver'))}</th><th>${esc(t('rep.clientView'))}</th><th class="r">${esc(t('rep.appliedPct'))}</th><th class="r">${esc(t('rep.monthlyImpact'))}</th></tr></thead>
          <tbody>
            ${upRows}
            <tr class="total"><td colspan="2">${esc(t('s2.revUplift'))}</td><td class="r">+${pct(m.growth.totalRevenueGrowthPct, 1)}</td><td class="r">+${money(m.growth.totalRevenueGrowth, 0)}</td></tr>
          </tbody>
        </table>
        <div class="rep-note">${esc(t('rep.growthAssumptionNote'))}</div>
        ${(m.growth.orderCapped || m.growth.aovCapped) ? `<div class="rep-note">${esc(t('rep.capNote'))}</div>` : ''}
        ${m.old.ordersEstimated ? `<div class="rep-note">${esc(t('rep.estimatedOrders'))}</div>` : ''}
        <table class="table">
          <thead><tr><th>${esc(t('s2.metric'))}</th><th class="r">${esc(t('s2.cur'))}</th><th class="r">${esc(t('s2.haha'))}</th><th class="r">${esc(t('s2.chg'))}</th></tr></thead>
          <tbody>
            <tr><td>${esc(t('s2.rOrders'))}</td><td class="r">${nf(m.old.monthlyOrders, 0)}</td><td class="r">${nf(m.haha.monthlyOrders, 0)}</td><td class="r">+${pct(m.growth.orderPct, 1)}</td></tr>
            <tr><td>${esc(t('s2.rAov'))}</td><td class="r">${money(m.old.aov, 2)}</td><td class="r">${money(m.haha.aov, 2)}</td><td class="r">${signedMoney(m.haha.aov - m.old.aov, 2)}</td></tr>
            <tr><td>${esc(t('s2.rSales'))}</td><td class="r">${money(m.old.sales, 0)}</td><td class="r">${money(m.haha.sales, 0)}</td><td class="r">${signedMoney(m.growth.totalRevenueGrowth, 0)}</td></tr>
            <tr class="total"><td>${esc(t('s2.rCost'))}</td><td class="r">${money(m.old.cost, 0)}</td><td class="r">${money(m.haha.cost, 0)}</td><td class="r">${signedMoney(m.haha.cost - m.old.cost, 0)}</td></tr>
            <tr class="primary"><td>${esc(t('s2.rProfit'))}</td><td class="r">${money(m.old.profit, 0)}</td><td class="r">${money(m.haha.profit, 0)}</td><td class="r">${signedMoney(m.invest.delta, 0)}</td></tr>
          </tbody>
        </table>
        <div style="margin-top:14px">${cumulativeSvg(m, 680, 175)}</div>
        <div class="rep-note">${esc(t('s2.chartExplain'))}</div>
      </div>

      <!-- 03 · Investment, Financing & Stress Test -->
      <div class="rep-sec">
        <h3>${esc(t('s3.sec3'))}</h3>
        <div class="rep-two rep-investment-tables">
          <table class="table">
            <tr><td>${esc(t('rep.msrp'))} · ${esc(m.invest.model.name)}</td><td class="r">${money(m.invest.equipmentMsrp, 0)}</td></tr>
            <tr><td>${esc(t('rep.finalPrice'))}</td><td class="r">${money(m.invest.equipment, 0)}</td></tr>
            <tr><td>${esc(t('rep.freight'))}</td><td class="r">${money(m.invest.freight, 0)}</td></tr>
            <tr><td>${esc(t('rep.install'))}</td><td class="r">${money(m.invest.install, 0)}</td></tr>
            <tr><td>${esc(t('rep.removal'))}</td><td class="r">${money(m.invest.removal, 0)}</td></tr>
            <tr><td>${esc(t('s2.tradeIn'))}</td><td class="r">-${money(m.invest.tradeIn, 0)}</td></tr>
            <tr class="total"><td>${esc(t('r2.netInv'))}</td><td class="r">${money(m.invest.total, 0)}</td></tr>
            <tr><td>${esc(t('s2.payMethod'))}</td><td class="r">${f.enabled ? esc(t('rep.financeLine', { months: m.finance.months, apr: nf(m.finance.apr, 1), payment: money(m.finance.payment, 2), coverage: isFinite(m.finance.coverage) ? nf(m.finance.coverage, 2) : '—' })) : esc(t('s2.cash'))}</td></tr>
            ${f.enabled ? `<tr><td>${esc(t('rep.financeCost'))}</td><td class="r">${money(m.finance.financingCost36, 0)}</td></tr>` : ''}
            <tr><td>${esc(t('rep.machineOnly'))}</td><td class="r">${esc(monthsFmt(m.invest.standalonePayback))}</td></tr>
          </table>
          <table class="table">
            <thead><tr><th>${esc(t('rep.stress'))}</th><th class="r">${esc(t('rep.profit'))}</th><th class="r">${esc(t('rep.delta'))}</th><th class="r">${esc(t('rep.payback'))}</th></tr></thead>
            <tbody>
              ${m.stress.map(st => `<tr><td>${nf(st.scale * 100, 0)}%</td><td class="r">${money(st.profit, 0)}</td><td class="r">${signedMoney(st.delta, 0)}</td><td class="r">${esc(monthsFmt(st.payback))}</td></tr>`).join('')}
            </tbody>
          </table>
        </div>
        ${f.enabled ? `<div class="rep-note">${esc(t('rep.financeCostNote', { cost: money(m.finance.financingCost36, 0) }))}</div>` : ''}
        <div class="rep-note"><strong>${esc(t('s2.beOperating'))}:</strong> ${esc(reportBreakEven(m.breakEven.operating))}</div>
        ${f.enabled ? `<div class="rep-note"><strong>${esc(t('s2.beCashFlow'))}:</strong> ${esc(reportBreakEven(m.breakEven.cashFlow))}</div>` : ''}
      </div>

      <!-- 04 · Next Steps & Assessment Notes (NO Sign-Off lines) -->
      <div class="rep-sec">
        <h3>${esc(t('s3.sec4'))}</h3>
        <div class="rep-subh">${esc(t('s3.nextSub'))}</div>
        <ol class="rep-list">
          ${nextSteps.map(n => `<li>${esc(n)}</li>`).join('')}
        </ol>
        <div class="rep-deploy-bar">${esc(t('s3.deployNote'))}</div>
        <div class="rep-subh">${esc(t('s3.basisSub'))}</div>
        <div class="rep-note">${esc(t('s3.method'))}</div>
        <div class="rep-note">${esc(t('s3.disclaimer'))}</div>
      </div>

      <div class="rep-foot-bar">
        <span>HAHA Vending · ${esc(t('s3.docType'))}</span>
        <span>${esc(locName)} · ${esc(p.meta.date)}</span>
      </div>
    </div>
  `;
}

function renderStep3(p, m) {
  return `
    <div class="report-toolbar no-print">
      <button type="button" class="button button-outline" data-nav="step2">${esc(t('s3.back'))}</button>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button type="button" class="button button-dark" data-action="printReport">${esc(t('s3.print'))}</button>
        <button type="button" class="button button-outline" data-action="downloadReport">${esc(t('s3.download'))}</button>
      </div>
    </div>
    ${reportDocumentHtml(p, m)}
  `;
}
