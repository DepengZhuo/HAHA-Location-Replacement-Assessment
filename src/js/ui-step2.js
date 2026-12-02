/* =====================================================================
   HAHA Location Replacement Assessment v2.7
   ===================================================================== */
'use strict';

function renderStep2(p) {
  const b = p.baseline;
  const s = p.site;
  const f = p.invest.finance;
  const h = p.haha;
  const currentCalc = compute(p);
  const currentModel = currentCalc.invest.model;
  const priceMatchesCurrentModel = !p.invest.finalPriceModelId || p.invest.finalPriceModelId === currentCalc.invest.effectiveModelId;
  const displayEquipmentPrice = p.invest.finalPrice !== '' && p.invest.finalPrice !== null && p.invest.finalPrice !== undefined && priceMatchesCurrentModel
    ? p.invest.finalPrice : currentModel.msrp;
  const displayFreightAmount = p.invest.freightAmount === '' || p.invest.freightAmount === null || p.invest.freightAmount === undefined
    ? FREIGHT_FEE : p.invest.freightAmount;
  const extraCosts = Array.isArray(h.extraCosts) ? h.extraCosts : [];
  const calcLogic = key => `<details class="calc-logic"><summary>${esc(t('s2.logicTitle'))}</summary><div>${formatCalcLogic(t(key))}</div></details>`;
  let helpTipId = 0;
  const infoTip = (label, helpKey, linkUrl) => {
    const id = `step2-help-${++helpTipId}`;
    const link = linkUrl ? ` <a href="${esc(linkUrl)}" target="_blank" rel="noopener noreferrer">${esc(t('s2.basketReport'))}</a>` : '';
    return `<span class="info-tip"><button type="button" class="info-tip-trigger" aria-label="${esc(label)}" aria-describedby="${id}">?</button><span class="info-tip-content" id="${id}" role="tooltip">${esc(t(helpKey))}${link}</span></span>`;
  };

  const upliftItems = [
    { k: 'variety', t: 's2.up1t', d: 's2.up1d', out: 'upRevVariety' },
    { k: 'basket',  t: 's2.up2t', d: 's2.up2d', out: 'upRevBasket' },
    { k: 'stock',   t: 's2.up3t', d: 's2.up3d', out: 'upRevStock' },
    { k: 'payment', t: 's2.up4t', d: 's2.up4d', out: 'upRevPayment' }
  ];

  return `
    <div class="page-heading">
      <div>
        <div class="eyebrow">${esc(t('s2.eyebrow'))}</div>
        <h1>${esc(t('s2.title'))}</h1>
        <p>${esc(t('s2.lead'))}</p>
      </div>
    </div>

    <div class="two-column-layout">
      <div class="main-col">
        <!-- CARD A: Current Baseline & Site Agreement -->
        <div class="panel">
          <div class="panel-head">
            <div><h3>${esc(t('s2.secA'))}</h3><p>${esc(t('s2.secAd'))}</p></div>
            <span class="step-tag">A</span>
          </div>

          <div class="form-grid baseline-input-grid">
            <div class="field">
              <label>${esc(t('s2.mSales'))}</label>
              <div class="input-wrap">
                <span class="prefix">$</span>
                <input type="number" class="has-prefix" min="0" step="50" data-bind="baseline.monthlySales" value="${esc(b.monthlySales)}">
              </div>
            </div>
            <div class="field">
              <label>${esc(t('s2.mOrders'))}${infoTip(t('s2.mOrders'), 's2.mOrdersHelp')}</label>
              <input type="number" min="0" step="1" data-bind="baseline.monthlyOrders" value="${esc(b.monthlyOrders)}">
            </div>
            <div class="field">
              <label>${esc(t('s2.actualAov'))}${infoTip(t('s2.actualAov'), 's2.aovHelp')}</label>
              <div class="input-wrap">
                <span class="prefix">$</span>
                <input type="number" class="has-prefix" min="0.01" step="0.01" data-bind="baseline.actualAov" value="${esc(b.actualAov)}">
              </div>
            </div>
          </div>
          <div class="derived-bar">
            <div class="derived-item"><span class="derived-label-tip">${esc(t('s2.dDaily'))}${infoTip(t('s2.dDaily'), 's2.dDailyHelp')}</span><strong data-out="dDaily">—</strong></div>
            <div class="derived-item"><span class="derived-label-tip">${esc(t('s2.dProfit'))}${infoTip(t('s2.dProfit'), 's2.dProfitHelp')}</span><strong data-out="dProfit">—</strong></div>
            <div class="derived-item"><span class="derived-label-tip">${esc(t('s2.dMargin'))}${infoTip(t('s2.dMargin'), 's2.dMarginHelp')}</span><strong data-out="dMargin">—</strong></div>
          </div>
          ${calcLogic('s2.logicBaseline')}

          <div class="divider"></div>

          <!-- 3 Mutually Exclusive Profit Mode Tabs -->
          <div class="field" style="margin-bottom:12px">
            <label>${esc(t('s2.profitLabel'))}${infoTip(t('s2.profitLabel'), 's2.profitModeHelp')}</label>
            <div class="seg block" data-seg-group="baseline.profitMode">
              <button type="button" class="${b.profitMode === 'actual' ? 'on' : ''}" data-set="baseline.profitMode" data-value="actual">${esc(t('s2.pmActual'))}</button>
              <button type="button" class="${b.profitMode === 'margin' ? 'on' : ''}" data-set="baseline.profitMode" data-value="margin">${esc(t('s2.pmMargin'))}</button>
              <button type="button" class="${b.profitMode === 'detail' ? 'on' : ''}" data-set="baseline.profitMode" data-value="detail">${esc(t('s2.pmDetail'))}</button>
            </div>
          </div>

          <div data-show="pmActual" style="max-width:340px">
            <div class="field">
              <label>${esc(t('s2.actualProfit'))}</label>
              <div class="input-wrap">
                <span class="prefix">$</span>
                <input type="number" class="has-prefix" step="10" data-bind="baseline.actualProfit" value="${esc(b.actualProfit)}">
              </div>
            </div>
          </div>

          <div data-show="pmMargin" style="max-width:340px">
            <div class="field">
              <label>${esc(t('s2.estMargin'))}</label>
              <div class="input-wrap">
                <input type="number" class="has-unit" min="0" max="100" step="1" data-bind="baseline.estMarginPct" value="${esc(b.estMarginPct)}">
                <span class="unit">%</span>
              </div>
            </div>
          </div>

          <div data-show="pmDetail" style="padding:14px;background:var(--soft);border:1px solid var(--line);border-radius:10px">
            <div class="form-grid-3">
              <div class="field"><label>${esc(t('s2.dCogs'))}</label><div class="input-wrap"><input type="number" class="has-unit" step="0.5" data-bind="baseline.cogsRate" value="${esc(b.cogsRate)}"><span class="unit">%</span></div></div>
              <div class="field"><label>${esc(t('s2.dCashless'))}</label><div class="input-wrap"><input type="number" class="has-unit" step="1" data-bind="baseline.cashlessShare" value="${esc(b.cashlessShare)}"><span class="unit">%</span></div></div>
              <div class="field"><label>${esc(t('s2.dCardFee'))}</label><div class="input-wrap"><input type="number" class="has-unit" step="0.05" data-bind="baseline.cardFee" value="${esc(b.cardFee)}"><span class="unit">%</span></div></div>
              <div class="field"><label>${esc(t('s2.dReader'))}</label><div class="input-wrap"><span class="prefix">$</span><input type="number" class="has-prefix" step="1" data-bind="baseline.readerFee" value="${esc(b.readerFee)}"></div></div>
              <div class="field"><label>${esc(t('s2.dPlatform'))}</label><div class="input-wrap"><span class="prefix">$</span><input type="number" class="has-prefix" step="1" data-bind="baseline.platform" value="${esc(b.platform)}"></div></div>
              <div class="field"><label>${esc(t('s2.dOther'))}</label><div class="input-wrap"><span class="prefix">$</span><input type="number" class="has-prefix" step="1" data-bind="baseline.other" value="${esc(b.other)}"></div><span class="field-hint">${esc(t('s2.oldOtherHint'))}</span></div>
              <div class="field"><label>${esc(t('s2.dMaintenance'))}</label><div class="input-wrap"><span class="prefix">$</span><input type="number" class="has-prefix" min="0" step="1" data-bind="baseline.maintenance" value="${esc(b.maintenance)}"></div></div>
            </div>
            <div style="margin-top:10px;font-size:12px;color:var(--muted)">
              ${esc(t('s2.dSiteAuto'))}: <strong style="color:#111" data-out="oldSiteFee">$0</strong>
            </div>
          </div>
          ${calcLogic('s2.logicProfit')}

          <div class="divider"></div>

          <!-- Site Agreement -->
          <div class="field" style="margin-bottom:12px">
            <label>${esc(t('s2.dealTitle'))}</label>
            <div class="chips" data-chip-group="site.deal">
              ${[['share', 's2.dealShare'], ['rent', 's2.dealRent'], ['combo', 's2.dealCombo'], ['none', 's2.dealNone']].map(([v, k]) =>
                `<button type="button" class="chip ${s.deal === v ? 'on' : ''}" data-set="site.deal" data-value="${v}">${esc(t(k))}</button>`
              ).join('')}
            </div>
          </div>

          <div class="form-grid" data-show="dealHasTerms">
            <div class="field" data-show="dealHasShare">
              <label>${esc(t('s2.sharePct'))}</label>
              <div class="input-wrap"><input type="number" class="has-unit" min="0" max="100" step="0.5" data-bind="site.share" value="${esc(s.share)}"><span class="unit">%</span></div>
            </div>
            <div class="field" data-show="dealHasRent">
              <label>${esc(t('s2.rentAmt'))}</label>
              <div class="input-wrap"><span class="prefix">$</span><input type="number" class="has-prefix" min="0" step="10" data-bind="site.rent" value="${esc(s.rent)}"></div>
            </div>
          </div>

          <div class="formula-box">
            <div data-out="siteFormulaCur"></div>
            <div data-show="overrideDeal" style="margin-top:4px;color:var(--green);font-weight:700" data-out="siteFormulaNew"></div>
          </div>

          <label style="display:inline-flex;align-items:center;gap:8px;margin-top:12px;font-size:12.5px;font-weight:700;cursor:pointer">
            <input type="checkbox" data-bind="site.overrideDeal" ${s.overrideDeal ? 'checked' : ''}> ${esc(t('s2.overrideDeal'))}
          </label>

          <div class="form-grid" data-show="overrideDeal" style="margin-top:10px">
            <div class="field" data-show="dealHasShare">
              <label>${esc(t('s2.hahaShare'))}</label>
              <div class="input-wrap"><input type="number" class="has-unit" min="0" max="100" step="0.5" data-bind="site.hahaShare" value="${esc(s.hahaShare)}"><span class="unit">%</span></div>
            </div>
            <div class="field" data-show="dealHasRent">
              <label>${esc(t('s2.hahaRent'))}</label>
              <div class="input-wrap"><span class="prefix">$</span><input type="number" class="has-prefix" min="0" step="10" data-bind="site.hahaRent" value="${esc(s.hahaRent)}"></div>
            </div>
          </div>
          ${calcLogic('s2.logicSite')}
        </div>

        <!-- CARD B: Client-Agreed Growth Uplift -->
        <div class="panel">
          <div class="panel-head">
            <div><h3>${esc(t('s2.secB'))}${infoTip(t('s2.secB'), 's2.growthOverlapHelp')}</h3><p>${esc(t('s2.secBd'))}</p></div>
            <button type="button" class="button button-outline button-small" data-action="resetUplift">${esc(t('s2.resetUp'))}</button>
          </div>
          <div class="uplift-grid">
            ${upliftItems.map(item => {
              const u = p.uplift[item.k];
              return `
                <div class="uplift-card">
                  <div class="uplift-head">
                    <div><h4>${esc(t(item.t))}${item.k === 'basket' ? infoTip(t(item.t), 's2.basketSource', 'https://www.cantaloupe.com/resource-center/micropayment-trends-report-2026/') : ''}</h4><p>${esc(t(item.d))}</p></div>

                  </div>
                  <div class="seg block" data-seg-group="uplift.${item.k}.accept">
                    <button type="button" class="${u.accept === 'yes' ? 'on' : ''}" data-set="uplift.${item.k}.accept" data-value="yes">${esc(t('s2.agreed'))}</button>
                    <button type="button" class="${u.accept === 'partial' ? 'on' : ''}" data-set="uplift.${item.k}.accept" data-value="partial">${esc(t('s2.tentative'))}</button>
                    <button type="button" class="${u.accept === 'no' ? 'on' : ''}" data-set="uplift.${item.k}.accept" data-value="no">${esc(t('s2.notAgreed'))}</button>
                  </div>
                  ${item.k === 'basket' ? `
                    <div class="basket-aov-options">
                      <label data-show="basketSupported">${esc(t('s2.basketSupported'))}<div class="input-wrap"><span class="prefix">$</span><input type="number" class="has-prefix" min="0" step="0.01" data-bind="uplift.basketAov.supported" value="${esc(p.uplift.basketAov.supported)}"></div></label>
                      <label data-show="basketToValidate">${esc(t('s2.basketToValidate'))}<div class="input-wrap"><span class="prefix">$</span><input type="number" class="has-prefix" min="0" step="0.01" data-bind="uplift.basketAov.toValidate" value="${esc(p.uplift.basketAov.toValidate)}"></div></label>
                      <label data-show="basketNotIncluded">${esc(t('s2.basketNotIncluded'))}<div class="input-wrap"><span class="prefix">$</span><output class="readonly-value" data-out="basketActualAov">—</output></div></label>
                    </div>
                  ` : `<div class="uplift-foot">
                    <div class="input-wrap" style="width:94px"><input type="number" class="has-unit" min="0" step="0.5" data-bind="uplift.${item.k}.pct" value="${esc(u.pct)}"><span class="unit">%</span></div>
                    <div class="uplift-impact" data-out="${item.out}">+$0${t('common.perMonth')}</div>
                  </div>`}
                </div>
              `;
            }).join('')}
          </div>
          <div class="derived-bar">
            <div class="derived-item"><span>${esc(t('s2.projSales'))}</span><strong data-out="projSales">—</strong></div>
            <div class="derived-item"><span>${esc(t('s2.totalSalesGrowth'))}</span><strong data-out="totalSalesGrowth">—</strong></div>
            <div class="derived-item"><span>${esc(t('s2.projDaily'))}</span><strong data-out="projDaily">—</strong></div>
          </div>
          ${calcLogic('s2.logicGrowth')}
        </div>

        <!-- CARD C: HAHA Operating Costs -->
        <div class="panel">
          <div class="panel-head">
            <div><h3>${esc(t('s2.secC'))}</h3><p>${esc(t('s2.secCd'))}</p></div>
            <span class="step-tag">C</span>
          </div>
          <div>
            <div class="profit-breakdown" data-out-html="costBreakdown"></div>
            <div class="divider"></div>
            <div class="form-grid-3">
              <div class="field"><label>${esc(t('s2.cogs'))}</label><div class="input-wrap"><input type="number" class="has-unit" step="0.5" data-bind="haha.cogsRate" value="${esc(h.cogsRate)}"><span class="unit">%</span></div><span class="field-hint">${esc(t('s2.cogsHint'))}</span></div>
              <div class="field"><label>${esc(t('s2.proc'))}</label><div class="input-wrap"><input type="number" class="has-unit" step="0.05" data-bind="haha.processing" value="${esc(h.processing)}"><span class="unit">%</span></div></div>
              <div class="field"><label>${esc(t('s2.shrink'))}</label><div class="input-wrap"><input type="number" class="has-unit" min="0" step="0.1" data-bind="haha.shrinkage" value="${esc(h.shrinkage)}"><span class="unit">%</span></div><span class="field-hint">${esc(t('s2.shrinkHint'))}</span></div>
              <div class="field"><label>${esc(t('s2.aiFee'))}</label><div class="input-wrap"><span class="prefix">$</span><input type="number" class="has-prefix" min="0" step="0.01" data-bind="haha.aiPerOrder" value="${esc(h.aiPerOrder)}"></div></div>
              <div class="field"><label>${esc(t('s2.saas'))}</label><div class="input-wrap"><span class="prefix">$</span><input type="number" class="has-prefix" min="0" step="1" data-bind="haha.saas" value="${esc(h.saas)}"></div></div>
              <div class="field"><label>${esc(t('s2.sim'))}</label><div class="input-wrap"><span class="prefix">$</span><input type="number" class="has-prefix" min="0" step="1" data-bind="haha.sim" value="${esc(h.sim)}"></div></div>
              <div class="field"><label>${esc(t('s2.pos'))}</label><div class="input-wrap"><span class="prefix">$</span><input type="number" class="has-prefix" min="0" step="1" data-bind="haha.pos" value="${esc(h.pos)}"></div></div>
              <div class="field"><label>${esc(t('s2.maint'))}</label><div class="input-wrap"><span class="prefix">$</span><input type="number" class="has-prefix" min="0" step="1" data-bind="haha.maintenance" value="${esc(h.maintenance)}"></div></div>
              <div class="field"><label>${esc(t('s2.other'))}</label><div class="input-wrap"><span class="prefix">$</span><input type="number" class="has-prefix" min="0" step="1" data-bind="haha.other" value="${esc(h.other)}"></div><span class="field-hint">${esc(t('s2.otherHint'))}</span></div>
            </div>
            <div class="extra-costs-wrap">
              <div class="extra-costs-head"><strong>${esc(t('s2.additionalCosts'))}</strong><button type="button" class="button button-outline button-small" data-action="addExtraCost">${esc(t('s2.addCost'))}</button></div>
              ${extraCosts.map((item, index) => `
                <div class="extra-cost-row">
                  <div class="field"><label>${esc(t('s2.costName'))}</label><input type="text" data-bind="haha.extraCosts.${index}.name" value="${esc(item.name)}" placeholder="${esc(t('s2.costNamePlaceholder'))}"></div>
                  <div class="field"><label>${esc(t('s2.monthlyAmount'))}</label><div class="input-wrap"><span class="prefix">$</span><input type="number" class="has-prefix" min="0" step="1" data-bind="haha.extraCosts.${index}.amount" value="${esc(item.amount)}"></div></div>
                  <button type="button" class="button button-danger button-small" data-action="removeExtraCost" data-index="${index}">${esc(t('s2.removeCost'))}</button>
                </div>
              `).join('')}
            </div>
            ${calcLogic('s2.logicCosts')}
          </div>
        </div>

        <!-- CARD D: Machine Recommendation, Investment & Financing -->
        <div class="panel">
          <div class="panel-head">
            <div><h3>${esc(t('s2.secD'))}${infoTip(t('s2.secD'), 's2.investmentPaybackHelp')}</h3><p>${esc(t('s2.secDd'))}</p></div>
            <div style="display:flex;align-items:center;gap:8px">
              <button type="button" class="button button-ghost button-small" data-action="autoModel">${esc(t('s2.autoModel'))}</button>
              <span class="step-tag">D</span>
            </div>
          </div>
          <p class="field-hint" style="margin:0 0 12px">${esc(t('s2.modelBasis'))}</p>
          <div class="model-grid">
            ${MODELS.map(mod => `
              <button type="button" class="model-card" data-model-card="${mod.id}" data-set="invest.modelId" data-value="${mod.id}">
                <span class="rec-badge hidden" data-rec-badge="${mod.id}">${esc(t('s2.recBadge'))}</span>
                <div class="mn">${esc(mod.name)}</div>
                <div class="mp">${money(mod.msrp, 0)}</div>
                <div class="mt">${esc(t('tag.' + mod.tag))}</div>
              </button>
            `).join('')}
          </div>
          <div class="model-reason" data-out="modelReason">—</div>
          ${calcLogic('s2.logicModel')}

          <div class="field" style="max-width:340px;margin:12px 0 14px">
            <label>${esc(t('s2.finalPrice'))}</label>
            <div class="input-wrap"><span class="prefix">$</span><input type="number" class="has-prefix" min="0" step="1" data-bind="invest.finalPrice" value="${esc(displayEquipmentPrice)}"></div>
            <span class="field-hint">${esc(t('s2.finalPriceHint'))}</span>
          </div>

          <div class="form-grid-4 investment-cost-grid" style="align-items:start">
            <div class="field freight-field">
              <label class="freight-label"><input type="checkbox" data-bind="invest.freight" ${p.invest.freight ? 'checked' : ''} aria-label="${esc(t('s2.freight'))}"><span>${esc(t('s2.freightCost'))}</span></label>
              <div class="freight-inline">
                <div class="input-wrap freight-amount"><span class="prefix">$</span><input type="number" class="has-prefix" min="0" step="1" data-bind="invest.freightAmount" value="${esc(displayFreightAmount)}" aria-label="${esc(t('s2.freightCost'))}"></div>
              </div>
            </div>
            <div class="field">
              <label>${esc(t('s2.install'))}</label>
              <div class="input-wrap"><span class="prefix">$</span><input type="number" class="has-prefix" min="0" data-bind="invest.install" value="${esc(p.invest.install)}"></div>
            </div>
            <div class="field">
              <label>${esc(t('s2.removal'))}</label>
              <div class="input-wrap"><span class="prefix">$</span><input type="number" class="has-prefix" min="0" data-bind="invest.removal" value="${esc(p.invest.removal)}"></div>
            </div>
            <div class="field">
              <label>${esc(t('s2.tradeIn'))}</label>
              <div class="input-wrap"><span class="prefix">$</span><input type="number" class="has-prefix" min="0" data-bind="invest.tradeIn" value="${esc(p.invest.tradeIn)}"></div>
              <span class="field-hint">${esc(t('s2.tradeInHint'))}</span>
            </div>
          </div>
          ${calcLogic('s2.logicInvestment')}

          <div class="divider"></div>

          <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:12px">
            <strong style="font-size:13.5px">${esc(t('s2.payMethod'))}</strong>
            <div class="seg" data-seg-group="invest.finance.enabled">
              <button type="button" class="${!f.enabled ? 'on' : ''}" data-set="invest.finance.enabled" data-value="false">${esc(t('s2.cash'))}</button>
              <button type="button" class="${f.enabled ? 'on' : ''}" data-set="invest.finance.enabled" data-value="true">${esc(t('s2.finance'))}</button>
            </div>
          </div>

          <div class="hidden" data-show="finDisabled">
            <div class="derived-bar cash-results">
              <div class="derived-item"><span>${esc(t('s2.cashPurchase'))}</span><strong data-out="cashPurchase">—</strong></div>
              <div class="derived-item"><span class="derived-label-tip">${esc(t('s2.kpiStandalone'))}${infoTip(t('s2.kpiStandalone'), 's2.standalonePaybackHelp')}</span><strong data-out="cashStandalonePayback">—</strong></div>
              <div class="derived-item"><span class="derived-label-tip">${esc(t('s2.kpiInc'))}${infoTip(t('s2.kpiInc'), 's2.incrementalPaybackHelp')}</span><strong data-out="cashIncrementalPayback">—</strong></div>
            </div>
          </div>

          <div class="hidden" data-show="finEnabled">
            <div class="form-grid-4">
              <div class="field"><label>${esc(t('s2.down'))}</label><div class="input-wrap"><input type="number" class="has-unit" min="0" max="100" step="1" data-bind="invest.finance.downPct" value="${esc(f.downPct)}"><span class="unit">%</span></div></div>
              <div class="field"><label>${esc(t('s2.term'))}</label><div class="input-wrap"><input type="number" class="has-unit" min="1" max="60" step="1" data-bind="invest.finance.term" value="${esc(f.term)}"><span class="unit">${esc(t('common.mo'))}</span></div><span class="field-hint">${esc(t('s2.termHint'))}</span></div>
              <div class="field"><label>${esc(t('s2.apr'))}</label><div class="input-wrap"><input type="number" class="has-unit" min="0" step="0.1" data-bind="invest.finance.apr" value="${esc(f.apr)}"><span class="unit">%</span></div><span class="field-hint">${esc(t('s2.aprHint'))}</span></div>
              <div class="field"><label>${esc(t('s2.docFee'))}</label><div class="input-wrap"><span class="prefix">$</span><input type="number" class="has-prefix" min="0" step="10" data-bind="invest.finance.docFee" value="${esc(f.docFee)}"></div><span class="field-hint">${esc(t('s2.docFeeHint'))}</span></div>
            </div>
            <div class="derived-bar finance-results">
              <div class="derived-item"><span>${esc(t('s2.totalProjectCost'))}</span><strong data-out="cashPurchase">—</strong></div>
              <div class="derived-item"><span>${esc(t('s2.financeTotalInvestment'))}</span><strong data-out="financeTotalInvestment">—</strong></div>
              <div class="derived-item"><span>${esc(t('s2.amountFinanced'))}</span><strong data-out="amountFinanced">—</strong></div>
              <div class="derived-item"><span>${esc(t('s2.totalInterest'))}</span><strong data-out="totalInterest">—</strong></div>
            </div>
            <div class="derived-bar finance-results">
              <div class="derived-item"><span>${esc(t('s2.cashSigning'))}</span><strong data-out="cashSigning">—</strong></div>
              <div class="derived-item"><span>${esc(t('s2.monthlyPmt'))}</span><strong data-out="finPayment">—</strong></div>
              <div class="derived-item"><span>${esc(t('s2.projectedNetProfit'))}</span><strong data-out="projectedNetProfit">—</strong></div>
              <div class="derived-item"><span>${esc(t('s2.cashAfter'))}</span><strong data-out="finCashAfter">—</strong></div>
            </div>
            <div class="derived-bar finance-paybacks">
              <div class="derived-item"><span class="derived-label-tip">${esc(t('s2.kpiStandaloneFinanced'))}${infoTip(t('s2.kpiStandaloneFinanced'), 's2.standaloneFinancedHelp')}</span><strong data-out="finStandalonePayback">—</strong></div>
              <div class="derived-item"><span class="derived-label-tip">${esc(t('s2.kpiIncFinanced'))}${infoTip(t('s2.kpiIncFinanced'), 's2.incrementalFinancedHelp')}</span><strong data-out="finIncrementalPayback">—</strong></div>
            </div>
          </div>
          ${calcLogic('s2.logicFinance')}
        </div>

        <!-- CARD E: Before vs After, 36-Month Cash Flow & Stress Test -->
        <div class="panel">
          <div class="panel-head">
            <div><h3>${esc(t('s2.secE'))}</h3></div>
            <span class="step-tag">E</span>
          </div>

          <div class="kpi-row-3 profit-focus">
            <div class="kpi-box dark">
              <span>${esc(t('s2.kpiGain'))}</span>
              <strong data-out="kpiGain">—</strong>
            </div>
            <div class="kpi-box">
              <span class="derived-label-tip">${esc(t(f.enabled ? 's2.kpiStandaloneFinanced' : 's2.kpiStandalone'))}${infoTip(t(f.enabled ? 's2.kpiStandaloneFinanced' : 's2.kpiStandalone'), f.enabled ? 's2.standaloneFinancedHelp' : 's2.standalonePaybackHelp')}</span>
              <strong data-out="kpiStandalone">—</strong>
            </div>
            <div class="kpi-box">
              <span class="derived-label-tip">${esc(t(f.enabled ? 's2.kpiIncFinanced' : 's2.kpiInc'))}${infoTip(t(f.enabled ? 's2.kpiIncFinanced' : 's2.kpiInc'), f.enabled ? 's2.incrementalFinancedHelp' : 's2.incrementalPaybackHelp')}</span>
              <strong data-out="kpiInc">—</strong>
            </div>
          </div>

          <section class="financial-table-section"><h4>${esc(t('s2.comparisonTitle'))}</h4><div class="table-wrap" data-out-html="cmpTable"></div></section>
          <section class="financial-table-section growth-scenario"><h4>${esc(t('s2.stressTitle'))}</h4><div class="table-wrap" data-out-html="stressTable"></div></section>

          <div class="break-even-panel">
            <div class="panel-head"><div><h4>${esc(t('s2.beTitle'))}${infoTip(t('s2.beTitle'), 's2.breakEvenHelp')}</h4></div></div>
            <div data-out-html="breakEvenHost"></div>
          </div>
          ${calcLogic('s2.logicBreakEven')}
          ${calcLogic('s2.logicReturns')}


          <div class="callout" id="zeroCallout">
            <div class="big" data-out="zeroProfit">$0</div>
            <div class="txt"><strong>${esc(t('s2.zeroTitle'))}</strong><br><span data-out="zeroText"></span></div>
          </div>

          <div class="callout warn hidden" data-show="hiddenRepairRisk">
            <div class="big">⚠</div>
            <div class="txt"><strong>${esc(t('s2.hiddenRiskTitle'))}</strong><br>${esc(t('s2.hiddenRiskText'))}</div>
          </div>

          ${calcLogic('s2.logicZeroStress')}


          <div class="verdict-box" data-out-html="verdictBox"></div>
          ${calcLogic('s2.logicVerdict')}
          <div class="warn-list" data-out-html="warningsHost"></div>
        </div>

        <div class="step-footer" data-step-footer="step2">
          <div class="step-footer-copy">
            <strong>${esc(t('s2.footerTitle'))}</strong>
            <span data-step-hint="step2">${esc(stepMissingText('step2', p))}</span>
          </div>
          <button type="button" class="button button-dark" data-nav="step3" data-step-cta="step3" disabled>${esc(t('r2.toReport'))}</button>
        </div>
      </div>

      <!-- Sticky Right Financial Snapshot -->
      <aside class="side-col" id="railHost"></aside>
    </div>
  `;
}
