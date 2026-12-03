/* =====================================================================
   HAHA Location Replacement Assessment v2.7
   ===================================================================== */
'use strict';

function reportDocumentHtml(p, m) {
  const locName = p.meta.locationName || t('top.untitled');
  const cityState = [p.meta.city, p.meta.state].filter(Boolean).join(', ');
  const f = p.invest.finance;
  const bullets = buildDecisionBullets(m);
  const nextSteps = buildConsultativeNextSteps(m);
  const headline = t('repHead.' + m.verdict, { model: m.invest.model.name });
  const modelMismatch = m.hasData && m.invest.model.id !== m.invest.recModelId;
  const requiredSalesText = m.finance.enabled && m.finance.requiredMonthlySales !== null
    ? money(m.finance.requiredMonthlySales, 0) + t('rep.perMonth')
    : t('common.na');

  const fml = key => `<span class="rep-formula">${esc(t(key))}</span>`;
  const metricRow = (label, value, formulaKey, cls) =>
    `<tr${cls ? ` class="${cls}"` : ''}><td>${esc(label)}${formulaKey ? fml(formulaKey) : ''}</td><td class="r">${value}</td></tr>`;
  const groupRow = (labelKey, note) =>
    `<tr class="rep-group-row"><td colspan="2"><strong>${esc(t(labelKey))}</strong>${note ? `<span class="rep-formula">${esc(note)}</span>` : ''}</td></tr>`;
  const upRows = [
    { k: 'variety', label: t('s2.up1t'), rev: m.growth.varietyRev },
    { k: 'basket',  label: t('s2.up2t'), rev: m.growth.estimatedMonthlySalesIncrease },
    { k: 'stock',   label: t('s2.up3t'), rev: m.growth.stockRev },
    { k: 'payment', label: t('s2.up4t'), rev: m.growth.paymentRev }
  ].map(r => {
    const u = p.uplift[r.k];
    const status = u.custom ? t('common.custom') : (u.accept === 'yes' ? t('s2.agreed') : u.accept === 'partial' ? t('s2.tentative') : t('s2.notAgreed'));
    const assumption = `${nf(m.growth.appliedPct[r.k], 1)}%`;
    const impact = !m.hasData ? '—' : `${r.rev > 0 ? '+' : ''}${money(r.rev, 0)}`;
    return `<tr><td>${esc(r.label)}</td><td>${esc(status)}</td><td class="r">${assumption}</td><td class="r">${impact}</td></tr>`;
  }).join('');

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
      </div>
      ${modelMismatch ? `<div class="rep-note">${esc(t('rep.modelMismatch', { selected: m.invest.model.name, recommended: m.invest.recModel.name, orders: nf(m.invest.recDailyOrders, 1) }))}</div>` : ''}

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
          <div class="rep-stat"><span>${esc(t('s2.kpiGain'))}</span><strong>${m.hasData ? signedMoney(m.invest.delta, 0) + t('rep.perMonth') : '—'}</strong></div>
          <div class="rep-stat"><span>${esc(t(m.finance.enabled ? 's2.kpiStandaloneFinanced' : 's2.kpiStandalone'))}</span><strong>${esc(m.finance.enabled ? financePaybackText(m, m.finance.standalonePayback) : paybackText(m, m.invest.standalonePayback))}</strong></div>
          <div class="rep-stat"><span>${esc(t(m.finance.enabled ? 's2.kpiIncFinanced' : 's2.kpiInc'))}</span><strong>${esc(m.finance.enabled ? financePaybackText(m, m.finance.incrementalPayback) : paybackText(m, m.invest.payback))}</strong></div>
        </div>
        ${m.finance.enabled ? `<div class="rep-note"><strong>${esc(t('s2.requiredSalesFinancing'))}:</strong> ${esc(requiredSalesText)}</div>` : ''}
        <div class="rep-note rep-profit-context">${esc(t('s2.reportProfitContext', { current: m.hasData ? money(m.old.profit, 0) : '—', haha: m.hasData ? money(m.haha.profit, 0) : '—' }))}</div>
        <ul class="rep-list">${bullets.map(b => `<li>${esc(b)}</li>`).join('')}</ul>
        ${m.hasData ? `<div class="rep-note"><strong>${esc(t('rep.downsideTitle'))}:</strong> ${esc(t('rep.downsideText', { zero: money(m.haha.zeroGrowthProfit, 0), stress: money(m.finance.enabled ? m.stress[2].cashAfterPayment : m.stress[2].profit, 0) }))}</div>` : ''}
        ${m.warnings.length ? `<div class="rep-alert"><strong>${esc(t('rep.validationNotes'))}</strong><ul>${m.warnings.map(w => `<li>${esc(t('warn.' + w.code, w.vars))}</li>`).join('')}</ul></div>` : ''}
      </div>

      <!-- 01 · Site & Diagnostic Overview -->
      <div class="rep-sec">
        <h3>${esc(t('s3.sec1'))}</h3>
        <div class="rep-two">
          <table class="table rep-table">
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

      <!-- 02 · Estimated Growth Opportunity -->
      <div class="rep-sec">
        <h3>${esc(t('s3.sec2'))}</h3>

        <section class="rep-table-block">
          <h4 class="rep-table-title">${esc(t('rep.growthDriversTitle'))}</h4>
          <table class="table rep-table">
            <thead><tr><th>${esc(t('rep.growthDriver'))}</th><th>${esc(t('rep.clientView'))}</th><th class="r">${esc(t('rep.assumption'))}</th><th class="r">${esc(t('rep.monthlyImpact'))}</th></tr></thead>
            <tbody>
              ${upRows}
              <tr class="total">
                <td colspan="2">${esc(t('s2.totalSalesGrowth'))}</td>
                <td class="r">${m.hasData ? nf(m.growth.totalRevenueGrowthPct, 2) + '%' : '—'}</td>
                <td class="r">${m.hasData ? (m.growth.totalRevenueGrowth > 0 ? '+' : '') + money(m.growth.totalRevenueGrowth, 0) : '—'}</td>
              </tr>
            </tbody>
          </table>
        </section>

        <section class="rep-table-block">
          <h4 class="rep-table-title">${esc(t('s2.projectedCosts'))}</h4>
          <div class="rep-table-sub">${esc(t('rep.costsSub'))}</div>
          <table class="table rep-table">
            <thead><tr><th>${esc(t('rep.costItem'))}</th><th>${esc(t('rep.calculationBasis'))}</th><th class="r">${esc(t('rep.estimatedMonthlyAmount'))}</th></tr></thead>
            <tbody>
              <tr><td>${esc(t('rep.costItemSales'))}</td><td class="rep-basis">${esc(t('rep.costBasisSales'))}</td><td class="r">${m.hasData ? money(m.haha.sales,0) : '—'}</td></tr>
              <tr><td>${esc(t('rep.costItemProduct'))}</td><td class="rep-basis">${esc(t('rep.costBasisProduct'))}</td><td class="r">${m.hasData ? '−' + money(m.haha.cogs,0) : '—'}</td></tr>
              <tr><td>${esc(t('rep.costItemLocation'))}</td><td class="rep-basis">${esc(t('rep.costBasisLocation'))}</td><td class="r">${m.hasData ? '−' + money(m.haha.siteFee,0) : '—'}</td></tr>
              <tr><td>${esc(t('rep.costItemProcessing'))}</td><td class="rep-basis">${esc(t('rep.costBasisProcessing'))}</td><td class="r">${m.hasData ? '−' + money(m.haha.processing,0) : '—'}</td></tr>
              <tr><td>${esc(t('rep.costItemTech'))}</td><td class="rep-basis">${esc(t('rep.costBasisTech'))}</td><td class="r">${m.hasData ? '−' + money(m.haha.software,0) : '—'}</td></tr>
              <tr><td>${esc(t('rep.costItemOther'))}</td><td class="rep-basis">${esc(t('rep.costBasisOther'))}</td><td class="r">${m.hasData ? '−' + money(m.haha.otherCost,0) : '—'}</td></tr>
              <tr class="total rep-emphasis"><td>${esc(t('rep.costItemTotal'))}</td><td class="rep-basis">${esc(t('rep.costBasisTotal'))}</td><td class="r">${m.hasData ? money(m.haha.cost,0) : '—'}</td></tr>
              <tr class="rep-emphasis"><td>${esc(t('rep.costItemProfit'))}</td><td class="rep-basis">${esc(t('rep.costBasisProfit'))}</td><td class="r">${m.hasData ? money(m.haha.profit,0) : '—'}</td></tr>
            </tbody>
          </table>
        </section>

        <section class="rep-table-block">
          <h4 class="rep-table-title">${esc(t('rep.currentVsEstimated'))}</h4>
          <div class="rep-table-sub">${esc(t('rep.currentVsEstimatedSub'))}</div>
          <table class="table rep-table">
            <thead><tr><th>${esc(t('s2.metric'))}</th><th class="r">${esc(t('s2.cur'))}</th><th class="r">${esc(t('s2.haha'))}</th><th class="r">${esc(t('s2.chg'))}</th></tr></thead>
            <tbody>
              <tr><td>${esc(t('s2.rOrders'))}</td><td class="r">${m.hasData ? nf(m.old.monthlyOrders, 0) : '—'}</td><td class="r">${m.hasData ? nf(m.haha.monthlyOrders, 0) : '—'}</td><td class="r">${m.hasData ? `+${nf(m.haha.monthlyOrders - m.old.monthlyOrders, 0)}` : '—'}</td></tr>
              <tr><td>${esc(t('s2.rAov'))}</td><td class="r">${m.hasData ? money(m.old.aov, 2) : '—'}</td><td class="r">${m.hasData ? money(m.haha.aov, 2) : '—'}</td><td class="r">${m.hasData ? signedMoney(m.haha.aov - m.old.aov, 2) : '—'}</td></tr>
              <tr><td>${esc(t('s2.rSales'))}</td><td class="r">${m.hasData ? money(m.old.sales, 0) : '—'}</td><td class="r">${m.hasData ? money(m.haha.sales, 0) : '—'}</td><td class="r">${m.hasData ? signedMoney(m.growth.totalRevenueGrowth, 0) : '—'}</td></tr>
              <tr class="rep-emphasis"><td>${esc(t('s2.rCost'))}</td><td class="r">${m.hasData ? money(m.old.cost, 0) : '—'}</td><td class="r">${m.hasData ? money(m.haha.cost, 0) : '—'}</td><td class="r">${m.hasData ? signedMoney(m.haha.cost - m.old.cost, 0) : '—'}</td></tr>
              <tr class="rep-emphasis"><td>${esc(t('s2.rProfit'))}</td><td class="r">${m.hasData ? money(m.old.profit, 0) : '—'}</td><td class="r">${m.hasData ? money(m.haha.profit, 0) : '—'}</td><td class="r">${m.hasData ? signedMoney(m.invest.delta, 0) : '—'}</td></tr>
              <tr><td>${esc(t('s2.rMargin'))}</td><td class="r">${m.hasData ? pct(m.old.margin, 1) : '—'}</td><td class="r">${m.hasData ? pct(m.haha.margin, 1) : '—'}</td><td class="r">${m.hasData ? (m.haha.margin - m.old.margin >= 0 ? '+' : '') + nf(m.haha.margin - m.old.margin, 1) + ' ' + esc(t('s2.pts')) : '—'}</td></tr>
            </tbody>
          </table>
        </section>

        <section class="rep-table-block growth-scenario">
          <h4 class="rep-table-title">${esc(t('rep.stressTitle'))}</h4>
          <div class="rep-table-sub">${esc(t('rep.stressSub'))}</div>
          <table class="table rep-table">
            <thead><tr><th>${esc(t('rep.growthRealization'))}</th><th class="r">${esc(t(f.enabled ? 's2.cashAfter' : 'rep.profit'))}</th><th class="r">${esc(t(f.enabled ? 'rep.monthlyIncrementalCashFlow' : 'rep.delta'))}</th><th class="r">${esc(t('rep.payback'))}</th></tr></thead>
            <tbody>
              ${m.stress.map(st => `<tr><td>${nf(st.scale * 100, 0)}%</td><td class="r">${m.hasData ? money(f.enabled ? st.cashAfterPayment : st.profit, 0) : '—'}</td><td class="r">${m.hasData ? signedMoney(f.enabled ? st.incrementalCashFlow : st.delta, 0) : '—'}</td><td class="r">${m.hasData && Number.isFinite(st.payback) ? esc(monthsFmt(st.payback)) : (m.hasData ? esc(t('s2.paybackUnavailable')) : '—')}</td></tr>`).join('')}
            </tbody>
          </table>
        </section>
      </div>

      <!-- 03 · Investment, Financing & Stress Test -->
      <div class="rep-sec">
        <h3>${esc(t('s3.sec3'))}</h3>
        <div>
          <table class="table rep-table rep-fin-table">
            <tbody class="rep-fin-group">
              ${groupRow('rep.groupInvestment')}
              <tr><td>${esc(t('rep.msrp'))} · ${esc(m.invest.model.name)}</td><td class="r">${money(m.invest.equipmentMsrp, 0)}</td></tr>
              ${metricRow(t('rep.finalPrice'), money(m.invest.equipment, 0), 'rep.fmlFinalEquipmentPrice')}
              ${metricRow(t('rep.freight'), money(m.invest.freight, 0))}
              ${metricRow(t('rep.install'), money(m.invest.install, 0))}
              ${metricRow(t('rep.removal'), money(m.invest.removal, 0))}
              ${metricRow(t('s2.tradeIn'), m.invest.tradeIn > 0 ? '-' + money(m.invest.tradeIn, 0) : money(0, 0))}
              ${metricRow(t('s2.totalProjectCost'), money(m.invest.total, 0), 'rep.fmlTotalProjectInvestment', 'total')}
            </tbody>

            ${f.enabled ? `
              <tbody class="rep-fin-group">
                ${groupRow('rep.groupFinancing', `${m.finance.months} ${t('common.months')} · ${nf(m.finance.apr, 2)}% APR`)}
                ${metricRow(t('s2.financeEligibleAmount'), money(m.finance.eligibleAmount, 0), 'rep.fmlFinanceEligible')}
                ${metricRow(t('s2.downPayment'), money(m.finance.down, 2), 'rep.fmlDownPayment')}
                ${metricRow(t('s2.nonFinancedProjectCosts'), money(m.finance.nonFinancedProjectCosts, 0), 'rep.fmlNonFinanced')}
                ${metricRow(t('rep.amountFinanced'), money(m.finance.amountFinanced, 2), 'rep.fmlAmountFinanced')}
                ${metricRow(t('s2.monthlyPmt'), money(m.finance.payment, 2), 'rep.fmlMonthlyPayment')}
              </tbody>
              <tbody class="rep-fin-group">
                ${groupRow('rep.groupFinanceCosts')}
                ${metricRow(t('s2.totalInterest'), money(m.finance.totalInterest, 2), 'rep.fmlTotalInterest')}
                ${metricRow(t('s2.docFee'), money(m.finance.docFee, 2), 'rep.fmlDocFee')}
                ${metricRow(t('s2.financeTotalInvestment'), money(m.finance.totalInvestment, 2), 'rep.fmlFinanceTotal', 'total')}
              </tbody>
            ` : ''}

            <tbody class="rep-fin-group">
              ${groupRow('rep.groupCashFlow')}
              ${f.enabled ? metricRow(t('s2.cashSigning'), money(m.finance.initialCashOutlay, 2), 'rep.fmlCashDue') : ''}
              ${metricRow(t('rep.estimatedNetProfit'), m.hasData ? money(m.haha.profit, 0) : '—', 'rep.fmlEstimatedNetProfit')}
              ${f.enabled ? metricRow(t('rep.cashAfterPayment'), m.hasData ? money(m.finance.cashAfter, 0) : '—', 'rep.fmlCashAfter') : ''}
              ${f.enabled ? metricRow(t('rep.monthlyIncrementalCashFlow'), m.hasData ? signedMoney(m.finance.monthlyIncrementalCashFlow, 0) : '—', 'rep.fmlIncrementalCashFlow') : ''}
            </tbody>

            <tbody class="rep-fin-group">
              ${groupRow('rep.groupInvestmentReturn')}
              ${f.enabled ? metricRow(t('rep.requiredMonthlySales'), esc(requiredSalesText), 'rep.fmlRequiredSales') : ''}
              ${metricRow(t('rep.standalonePayback'), esc(f.enabled ? financePaybackText(m, m.finance.standalonePayback) : paybackText(m, m.invest.standalonePayback)), f.enabled ? 'rep.fmlStandaloneFinance' : 'rep.fmlStandaloneCash')}
              ${metricRow(t('rep.incrementalPayback'), esc(f.enabled ? financePaybackText(m, m.finance.incrementalPayback) : paybackText(m, m.invest.payback)), f.enabled ? 'rep.fmlIncrementalFinance' : 'rep.fmlIncrementalCash')}
            </tbody>
          </table>
        </div>
      </div>

      <!-- 04 · Next Steps & Assessment Notes (NO Sign-Off lines) -->
      <div class="rep-sec${f.enabled ? ' rep-final-sec' : ''}">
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
