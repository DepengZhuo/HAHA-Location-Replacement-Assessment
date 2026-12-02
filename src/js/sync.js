/* =====================================================================
   HAHA Location Replacement Assessment v2.7
   ===================================================================== */
'use strict';

function syncOutputs() {
  const p = getActiveProject();
  if (!p) return;
  const m = compute(p);

  const topName = $('[data-out="topProjName"]');
  if (topName) topName.textContent = p.meta.locationName || t('top.untitled');

  /* STEP 01 RAIL */
  if (app.view === 'step1') {
    const rail = $('#railHost');
    if (rail) {
      const u = m.urgency;
      const complete = u.complete;
      const tierCls = u.tier === 'strong' ? 'strong' : u.tier === 'model' ? 'conditional' : 'defer';
      const tierLbl = u.tier === 'strong' ? t('s1.tierStrong') : u.tier === 'model' ? t('s1.tierModel') : t('s1.tierLow');
      rail.innerHTML = `
        <div class="rail-panel">
          <div class="rail-label">${esc(t('s1.railTitle'))}</div>
          <div class="rail-big">${complete ? u.total : '--'}<span style="font-size:18px;color:#888;font-weight:700"> / 100</span></div>
          <div style="margin-top:8px"><span class="status-badge ${complete ? tierCls : 'defer'}">${esc(complete ? tierLbl : t('s1.railPending'))}</span></div>
          <div class="score-bar-track" style="margin-top:12px"><div class="score-bar-fill" style="width:${complete ? u.total : 0}%"></div></div>
          <div class="rail-div"></div>
          <div class="breakdown-bar">
            <div class="breakdown-head"><span>${esc(t('s1.railHw'))}</span><strong>${complete ? u.hwPts : '—'} / 40</strong></div>
            <div class="score-bar-track"><div class="score-bar-fill" style="width:${complete ? (u.hwPts / 40) * 100 : 0}%"></div></div>
          </div>
          <div class="breakdown-bar">
            <div class="breakdown-head"><span>${esc(t('s1.railComm'))}</span><strong>${complete ? u.commercialPts : '—'} / 60</strong></div>
            <div class="score-bar-track"><div class="score-bar-fill" style="width:${complete ? (u.commercialPts / 60) * 100 : 0}%"></div></div>
          </div>
        </div>
      `;
    }
    syncStepGates(p);
    renderStorageWarning();
    return;
  }

  /* STEP 02 LIVE OUTPUTS */
  if (app.view === 'step2') {
    const out = {
      dDaily: m.old.monthlyOrders > 0 ? nf(m.old.dailyOrders, 1) + t('common.perDay') : '—',
      dProfit: m.old.profitComplete ? money(m.old.profit, 0) + t('common.perMonth') : t('s2.profitIncomplete'),
      dMargin: m.old.margin !== null ? pct(m.old.margin, 1) : '—',
      basketActualAov: m.old.aov > 0 ? money(m.old.aov, 2) : '—',
      modelReason: m.invest.recFrozen
        ? (m.invest.recLowVolume
          ? t('s2.recFrozenLow', { orders: nf(m.invest.recDailyOrders, 1) })
          : t('s2.recFrozen'))
        : t('s2.recReason', {
          orders: nf(m.invest.recDailyOrders, 1),
          venue: t('venue.' + p.meta.venue),
          model: m.invest.recModelName
        }),
      oldSiteFee: money(m.old.siteFee, 2) + t('common.perMonth'),
      siteFormulaCur: t('s2.formulaCur', {
        sales: money(m.old.sales, 0),
        share: nf(m.siteTerms.share, 1),
        rent: money(m.siteTerms.rent, 0),
        total: money(m.old.siteFee, 2)
      }),
      siteFormulaNew: t('s2.formulaNew', {
        sales: money(m.haha.sales, 0),
        share: nf(m.hahaTerms.share, 1),
        rent: money(m.hahaTerms.rent, 0),
        total: money(m.haha.siteFee, 2)
      }),
      upRevVariety: '+' + money(m.growth.varietyRev, 0) + t('common.perMonth'),
      upRevStock:   '+' + money(m.growth.stockRev, 0) + t('common.perMonth'),
      upRevPayment: '+' + money(m.growth.paymentRev, 0) + t('common.perMonth'),
      projSales: m.hasData ? money(m.haha.sales, 2) + t('common.perMonth') : '—',
      totalSalesGrowth: m.hasData ? (m.growth.totalRevenueGrowthPct > 0 ? '+' : '') + nf(m.growth.totalRevenueGrowthPct, 3) + '%' : '—',
      projDaily: m.hasData ? nf(m.haha.dailyOrders, 1) + t('common.perDay') : '—',
      cashSigning: money(m.finance.cashDueAtSigning, 0),
      cashPurchase: m.hasData ? money(m.invest.total, 0) : '—',
      financeTotalInvestment: m.hasData ? money(m.finance.totalInvestment, 0) : '—',
      amountFinanced: m.hasData ? money(m.finance.amountFinanced, 0) : '—',
      totalInterest: m.hasData ? money(m.finance.totalInterest, 2) : '—',
      cashStandalonePayback: paybackText(m, m.finance.standaloneCashPayback),
      cashIncrementalPayback: paybackText(m, m.finance.incrementalCashPayback),
      finPayment: money(m.finance.payment, 2) + t('common.perMonth'),
      projectedNetProfit: m.hasData ? money(m.haha.profit, 0) + t('common.perMonth') : '—',
      finCashAfter: m.hasData ? money(m.finance.cashAfter, 0) + t('common.perMonth') : '—',
      finStandalonePayback: paybackText(m, m.finance.standaloneCashPayback),
      finIncrementalPayback: paybackText(m, m.finance.incrementalCashPayback),

      kpiGain: m.hasData ? signedMoney(m.invest.delta, 0) : '—',
      kpiInc: paybackText(m, m.finance.incrementalCashPayback),
      kpiStandalone: paybackText(m, m.finance.standaloneCashPayback),
      zeroProfit: m.hasData ? money(m.haha.zeroGrowthProfit, 0) : '—',
      zeroText: t('s2.zeroText', {
        v: m.hasData ? money(m.haha.zeroGrowthProfit, 0) : '—',
        gap: m.hasData ? signedMoney(m.haha.zeroGrowthProfit - m.old.profit, 0) : '—'
      })
    };

    $$('[data-out]').forEach(el => {
      const k = el.dataset.out;
      if (out[k] !== undefined) el.textContent = out[k];
    });

    // Keep the two linked baseline inputs visually in sync without stealing
    // focus from the field the user is currently editing.
    const ordersInput = $('[data-bind="baseline.monthlyOrders"]');
    if (ordersInput && document.activeElement !== ordersInput) {
      ordersInput.value = m.old.monthlyOrders > 0 ? m.old.monthlyOrders : '';
    }
    const aovInput = $('[data-bind="baseline.actualAov"]');
    if (aovInput && document.activeElement !== aovInput) {
      aovInput.value = m.old.aov > 0 ? m.old.aov : '';
    }
    ['supported','toValidate'].forEach(k => { const input = $(`[data-bind="uplift.basketAov.${k}"]`); if (input && document.activeElement !== input) input.value = p.uplift.basketAov[k]; });
    const finalPriceInput = $('[data-bind="invest.finalPrice"]');
    if (finalPriceInput && document.activeElement !== finalPriceInput) finalPriceInput.value = m.invest.equipment;
    const freightInput = $('[data-bind="invest.freightAmount"]');
    if (freightInput && document.activeElement !== freightInput) freightInput.value = m.invest.freightAmount;

    /* Mutually exclusive visibility flags */
    const flags = {
      pmActual: p.baseline.profitMode === 'actual',
      pmMargin: p.baseline.profitMode === 'margin',
      pmDetail: p.baseline.profitMode === 'detail',
      dealHasTerms: p.site.deal !== 'none',
      dealHasShare: p.site.deal === 'share' || p.site.deal === 'combo',
      dealHasRent: p.site.deal === 'rent' || p.site.deal === 'combo',
      overrideDeal: !!p.site.overrideDeal,
      finEnabled: !!p.invest.finance.enabled,
      finDisabled: !p.invest.finance.enabled,
      basketSupported: p.uplift.basket.accept === 'yes',
      basketToValidate: p.uplift.basket.accept === 'partial',
      basketNotIncluded: p.uplift.basket.accept === 'no',
      hiddenRepairRisk: m.hiddenRepairRisk
    };
    $$('[data-show]').forEach(el => {
      const k = el.dataset.show;
      if (flags[k] !== undefined) el.classList.toggle('hidden', !flags[k]);
    });

    const zc = $('#zeroCallout');
    if (zc) {
      zc.classList.toggle('hidden', !m.hasData);
      zc.classList.toggle('good', m.haha.zeroGrowthProfit >= m.old.profit);
      zc.classList.toggle('warn', m.haha.zeroGrowthProfit < m.old.profit);
    }

    /* Update model active & recommended badges */
    $$('[data-model-card]').forEach(btn => {
      const id = btn.dataset.modelCard;
      btn.classList.toggle('on', id === m.invest.effectiveModelId);
      const rec = btn.querySelector(`[data-rec-badge="${id}"]`);
      if (rec) rec.classList.toggle('hidden', id !== m.invest.recModelId);
    });

    const costHost = $('[data-out-html="costBreakdown"]');
    if (costHost) {
      const rows = [
        ['s2.costProjectedSales', m.haha.sales], ['s2.costProduct', m.haha.cogs],
        ['s2.costLocation', m.haha.siteFee], ['s2.costProcessing', m.haha.processing],
        ['s2.costSoftware', m.haha.software],
        ['s2.costOther', m.haha.otherCost]
      ];
      costHost.innerHTML = `<table class="table cost-breakdown-table"><tbody>${rows.map(([key,value], index) => `<tr><td>${esc(t(key))}</td><td class="r">${index === 0 ? (m.hasData ? money(value, 2) : '—') : (m.hasData ? '−' + money(value, 0) : '—')}</td></tr>`).join('')}<tr class="total"><td>${esc(t('s2.costTotal'))}</td><td class="r">${m.hasData ? money(m.haha.cost, 0) : '—'}</td></tr><tr class="primary"><td>${esc(t('s2.costNetProfit'))}</td><td class="r ${m.haha.profit >= 0 ? 'pos' : 'neg'}">${m.hasData ? money(m.haha.profit, 0) : '—'}</td></tr></tbody></table>`;
    }

    /* Comparison table */
    const cmpHost = $('[data-out-html="cmpTable"]');
    if (cmpHost) {
      cmpHost.innerHTML = `
        <table class="table">
          <thead><tr><th>${esc(t('s2.metric'))}</th><th class="r">${esc(t('s2.cur'))}</th><th class="r">${esc(t('s2.haha'))}</th><th class="r">${esc(t('s2.chg'))}</th></tr></thead>
          <tbody>
            <tr><td>${esc(t('s2.rSales'))}</td><td class="r">${m.hasData ? money(m.old.sales, 0) : '—'}</td><td class="r">${m.hasData ? money(m.haha.sales, 0) : '—'}</td><td class="r ${m.growth.totalRevenueGrowth >= 0 ? 'pos' : 'neg'}">${m.hasData ? signedMoney(m.growth.totalRevenueGrowth, 0) : '—'}</td></tr>
            <tr><td>${esc(t('s2.rOrders'))}</td><td class="r">${m.hasData ? nf(m.old.monthlyOrders, 0) : '—'}</td><td class="r">${m.hasData ? nf(m.haha.monthlyOrders, 0) : '—'}</td><td class="r">${m.hasData ? '+' + nf(m.haha.monthlyOrders - m.old.monthlyOrders, 0) : '—'}</td></tr>
            <tr><td>${esc(t('s2.rAov'))}</td><td class="r">${m.hasData ? money(m.old.aov, 2) : '—'}</td><td class="r">${m.hasData ? money(m.haha.aov, 2) : '—'}</td><td class="r">${m.hasData ? signedMoney(m.haha.aov - m.old.aov, 2) : '—'}</td></tr>
            <tr class="total"><td>${esc(t('s2.rCost'))}</td><td class="r">${m.hasData ? money(m.old.cost, 0) : '—'}</td><td class="r">${m.hasData ? money(m.haha.cost, 0) : '—'}</td><td class="r">${m.hasData ? signedMoney(m.haha.cost - m.old.cost, 0) : '—'}</td></tr>
            <tr class="primary"><td>${esc(t('s2.rProfit'))}</td><td class="r">${m.hasData ? money(m.old.profit, 0) : '—'}</td><td class="r">${m.hasData ? money(m.haha.profit, 0) : '—'}</td><td class="r ${m.invest.delta >= 0 ? 'pos' : 'neg'}">${m.hasData ? signedMoney(m.invest.delta, 0) : '—'}</td></tr>
            <tr><td>${esc(t('s2.rMargin'))}</td><td class="r">${m.hasData ? pct(m.old.margin, 1) : '—'}</td><td class="r">${m.hasData ? pct(m.haha.margin, 1) : '—'}</td><td class="r">${m.hasData ? (m.haha.margin - m.old.margin >= 0 ? '+' : '') + nf(m.haha.margin - m.old.margin, 1) + ' ' + esc(t('s2.pts')) : '—'}</td></tr>
          </tbody>
        </table>
      `;
    }

    /* Stress test table */
    const stHost = $('[data-out-html="stressTable"]');
    if (stHost) {
      const stressProfitHeader = m.finance.enabled ? t('s2.cashAfter') : t('rep.profit');
      const stressDeltaHeader = m.finance.enabled ? t('s2.stressIncrementalCashFlow') : t('rep.delta');
      stHost.innerHTML = `
        <table class="table">
          <thead><tr><th>${esc(t('rep.stress'))}</th><th class="r">${esc(stressProfitHeader)}</th><th class="r">${esc(stressDeltaHeader)}</th><th class="r">${esc(t('rep.payback'))}</th></tr></thead>
          <tbody>
            ${m.stress.map(st => `
              <tr>
                <td>${nf(st.scale * 100, 0)}%</td>
                <td class="r">${m.hasData ? money(m.finance.enabled ? st.cashAfterPayment : st.profit, 0) : '—'}</td>
                <td class="r ${(m.finance.enabled ? st.incrementalCashFlow : st.delta) >= 0 ? 'pos' : 'neg'}">${m.hasData ? signedMoney(m.finance.enabled ? st.incrementalCashFlow : st.delta, 0) : '—'}</td>
                <td class="r">${m.hasData && Number.isFinite(st.payback) ? esc(monthsFmt(st.payback)) : (m.hasData ? esc(t('s2.paybackUnavailable')) : '—')}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `;
    }

    /* Break-even growth: only the required sales growth is presented. */
    const beHost = $('[data-out-html="breakEvenHost"]');
    if (beHost) {
      const beLine = (title, result) => {
        if (!result) return `<div class="be-item"><strong>${esc(title)}</strong><span>${esc(t('s2.beNotApplicable'))}</span></div>`;
        if (!result.achievable) return `<div class="be-item"><strong>${esc(title)}</strong><span>${esc(t(result.reason === 'noData' ? 's2.beNoData' : 's2.beUnavailable'))}</span></div>`;
        const alreadyMet = result.requiredSalesGrowthPct <= 0.0001;
        return `<div class="be-item"><strong>${esc(title)}</strong>
          <div class="be-sales-result"><div><span>${esc(t('s2.beSales'))}</span><b>${pct(result.requiredSalesGrowthPct, 1)}</b></div></div>
          ${alreadyMet ? `<small class="be-note">${esc(t('s2.beAlreadyMet'))}</small>` : ''}
        </div>`;
      };
      beHost.innerHTML = `<div class="break-even-grid">${beLine(t('s2.beOperating'), m.breakEven.operating)}${m.finance.enabled ? beLine(t('s2.beCashFlow'), m.breakEven.cashFlow) : ''}</div>`;
    }

    /* Decision Verdict Box */
    const vHost = $('[data-out-html="verdictBox"]');
    if (vHost) {
      const bullets = buildDecisionBullets(m);
      const nexts = buildConsultativeNextSteps(m);
      vHost.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
          <span class="status-badge ${m.verdict}">${esc(t('verdict.' + m.verdict))}</span>
          <strong style="font-size:13.5px;color:#ddd">${esc(m.invest.model.name)} · ${money(m.invest.total, 0)}</strong>
        </div>
        <ul>${bullets.map(r => `<li>${esc(r)}</li>`).join('')}</ul>
        <ol style="margin-top:10px;border-top:1px solid rgba(255,255,255,.14);padding-top:10px">${nexts.map(n => `<li>${esc(n)}</li>`).join('')}</ol>
      `;
    }

    /* Warnings */
    const wHost = $('[data-out-html="warningsHost"]');
    if (wHost) {
      wHost.innerHTML = m.warnings.map(w => `
        <div class="warn-item ${w.level === 'info' ? 'info' : ''}">
          <strong>${w.level === 'info' ? 'i' : '!'}</strong>
          <span>${esc(t('warn.' + w.code, w.vars))}</span>
        </div>
      `).join('');
    }

    /* Right Sticky Snapshot Rail */
    const rail = $('#railHost');
    if (rail) {
      rail.innerHTML = `
        <div class="rail-panel">
          <div class="rail-label">${esc(t('r2.title'))}</div>
          <div style="margin-bottom:10px"><span class="status-badge ${m.verdict}">${esc(t('verdict.' + m.verdict))}</span></div>
          <div class="rail-label" style="margin-top:12px;margin-bottom:2px">${esc(t('r2.gain'))}</div>
          <div class="rail-big ${m.hasData && m.invest.delta > 0 ? 'pos' : m.hasData && m.invest.delta < 0 ? 'neg' : ''}">${m.hasData ? signedMoney(m.invest.delta, 0) + esc(t('common.perMonth')) : '—'}</div>
          <div class="rail-div"></div>
          <div class="rail-row"><span>${esc(t('r2.currentProfit'))}</span><strong>${m.hasData ? money(m.old.profit, 0) : '—'}</strong></div>
          <div class="rail-row"><span>${esc(t('r2.projectedProfit'))}</span><strong>${m.hasData ? money(m.haha.profit, 0) : '—'}</strong></div>
          <div class="rail-row"><span>${esc(t(m.finance.enabled ? 's2.kpiIncFinanced' : 's2.kpiInc'))}</span><strong>${esc(paybackText(m, m.finance.incrementalCashPayback))}</strong></div>
          <div class="rail-note">${esc(t(m.finance.enabled ? 's2.paybackExplainFinanced' : 's2.paybackExplain'))}</div>
        </div>
      `;
    }
    syncStepGates(p);
    renderStorageWarning();
  }
}

function syncStepGates(p) {
  if (!p) return;
  const s1 = validateStep1(p);
  const s2 = validateStep2(p);
  const ready = { step2: s1.ok, step3: s1.ok && s2.ok };

  $$('[data-step-cta]').forEach(btn => {
    const step = btn.dataset.stepCta;
    const ok = !!ready[step];
    btn.disabled = !ok;
    btn.setAttribute('aria-disabled', String(!ok));
    btn.title = ok ? '' : (step === 'step3' ? stepMissingText('step2', p) : stepMissingText('step1', p));
  });
  $$('[data-step-hint]').forEach(el => {
    const step = el.dataset.stepHint;
    el.textContent = stepMissingText(step, p);
  });

  $$('.nav-item[data-nav="step2"]').forEach(btn => {
    btn.disabled = !s1.ok;
    btn.title = s1.ok ? '' : t('validate.step1First');
  });
  $$('.nav-item[data-nav="step3"]').forEach(btn => {
    const ok = s1.ok && s2.ok;
    btn.disabled = !ok;
    btn.title = ok ? '' : (s1.ok ? t('validate.step2First') : t('validate.step1First'));
  });
}
