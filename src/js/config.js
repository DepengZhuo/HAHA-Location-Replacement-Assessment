/* =====================================================================
   HAHA Location Replacement Assessment v2.7
   ===================================================================== */
'use strict';

const STORAGE_KEY = 'haha_replace_v22_projects';
const ACTIVE_KEY  = 'haha_replace_v22_active';
const LANG_KEY    = 'haha_replace_v22_lang';

const MODELS = [
  { id: 'mini360',    name: 'Mini 360',    msrp: 2999, tag: 'compact' },
  { id: 'plus440',    name: 'Plus 440',    msrp: 3499, tag: 'standard' },
  { id: 'pro542',     name: 'Pro 542',     msrp: 4499, tag: 'bestseller' },
  { id: 'max620s',    name: 'Max 620S',    msrp: 5499, tag: 'adscreen' },
  { id: 'max660',     name: 'Max 660',     msrp: 5099, tag: 'large' },
  { id: 'ultra1200',  name: 'Ultra 1200',  msrp: 6999, tag: 'double' },
  { id: 'freezer550', name: 'Freezer 550', msrp: 4999, tag: 'frozen' }
];

const FREIGHT_FEE = 250;
const PREMIUM_VENUES = ['hotel', 'hospital', 'transit', 'gym', 'office_premium'];

// Final growth matrix (uniform across quadrants):
//   Product Variety      Supported +6% orders   | To Validate +3% orders   | Not Included 0%
//   Multi-Item Baskets   Supported $2.45 AOV    | To Validate $2.20 AOV    | Not Included Actual AOV
//   Stockout Recovery    Supported +4% orders   | To Validate +2% orders   | Not Included 0%
//   Payment Convenience  Supported +3% orders   | To Validate +1.5% orders | Not Included 0%
// Tentative applies 50% of the order-growth reference; Yes applies 100%; No applies 0%.
// Basket growth is handled as an absolute AOV benchmark, never as an order percentage.
const QUADRANT_BASE = {
  1: { variety: 6, basket: 0, stock: 4, payment: 3 },
  2: { variety: 6, basket: 0, stock: 4, payment: 3 },
  3: { variety: 6, basket: 0, stock: 4, payment: 3 },
  4: { variety: 6, basket: 0, stock: 4, payment: 3 }
};
// Bumped when the reference matrix changes so saved non-custom projects refresh.
const UPLIFT_MATRIX_VERSION = 3;
const REVENUE_LINE = 1200;
const URGENCY_HIGH_LINE = 50;

function createBlankProject(locationName) {
  return {
    id: 'p_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    schemaVersion: 3,
    scoringVersion: 2,
    updatedAt: new Date().toISOString(),
    meta: {
      locationName: locationName || '',
      venue: 'office_breakroom',
      city: '',
      state: '',
      date: todayStr()
    },
    machine: {
      type: 'snack',
      age: '',
      condition: '',
      monitoring: '',
      payments: []
    },
    diag: { q1: null, q2: null, q3: null, q4: null, q5: null, q6: null },
    baseline: {
      monthlySales: '',
      monthlyOrders: '',
      // Monthly Sales is the fixed anchor. Monthly Orders and Actual AOV are
      // linked: editing either one recalculates the other.
      ordersEstimated: false,
      estimatedAov: 2,
      actualAov: 1.57,
      aovSource: 'aov', // 'aov' | 'orders' — which linked field was edited last
      profitMode: 'actual', // 'actual' | 'margin' | 'detail'
      actualProfit: '',
      estMarginPct: 28,
      cogsRate: '',
      cashlessShare: '',
      cardFee: '',
      readerFee: '',
      platform: '',
      maintenance: '',
      other: ''
    },
    site: {
      deal: 'share', // 'share' | 'rent' | 'combo' | 'none'
      share: 10,
      rent: 0,
      overrideDeal: false,
      hahaShare: 10,
      hahaRent: 0
    },
    uplift: {
      initialized: true,
      _baseQ: 0,
      _matrixVersion: UPLIFT_MATRIX_VERSION,
      variety: { accept: 'yes', pct: 6, custom: false },
      basket:  { accept: 'yes', pct: 0, custom: false },
      basketAov: { supported: 2.45, toValidate: 2.20, notIncluded: 1.57 },
      basketAovCustom: { supported: false, toValidate: false, notIncluded: false },
      stock:   { accept: 'yes', pct: 4, custom: false },
      payment: { accept: 'yes', pct: 3, custom: false }
    },
    haha: {
      cogsRate: 45,
      processing: 5.95,
      shrinkage: 1.5,
      saas: 15,
      sim: 15,
      pos: 10,
      aiPerOrder: 0.05,
      maintenance: 15,
      other: 0,
      extraCosts: []
    },
    invest: {
      modelId: 'pro542',
      modelManual: false,
      finalPrice: '',
      freight: true,
      freightAmount: FREIGHT_FEE,
      install: 0,
      removal: 0,
      tradeIn: 0,
      finance: {
        enabled: false,
        downPct: 10,
        term: 12,
        apr: 0,
        docFee: 50
      }
    }
  };
}

function createSampleProject() {
  const p = createBlankProject('Breakroom #1 — Bldg A');
  p.meta = {
    locationName: 'Breakroom #1 — Bldg A',
    venue: 'office_breakroom',
    city: 'Austin',
    state: 'TX',
    date: todayStr()
  };
  p.machine = {
    type: 'snack',
    age: 9,
    condition: 'fair',
    monitoring: 'no',
    payments: ['coin', 'bill']
  };
  p.diag = { q1: 10, q2: 10, q3: 5, q4: 10, q5: 10, q6: 10 };
  p.baseline.monthlySales = 1500;
  p.baseline.monthlyOrders = 750;
  p.baseline.ordersEstimated = false;
  p.baseline.profitMode = 'actual';
  p.baseline.actualProfit = 375;
  p.baseline.actualAov = 2.00;
  p.baseline.aovSource = 'aov';
  p.site = { deal: 'share', share: 10, rent: 0, overrideDeal: false, hahaShare: 10, hahaRent: 0 };
  p.uplift = {
    initialized: true,
    _baseQ: 1,
    _matrixVersion: UPLIFT_MATRIX_VERSION,
    variety: { accept: 'yes', pct: 6, custom: false },
    basket:  { accept: 'yes', pct: 0, custom: false },
    stock:   { accept: 'yes', pct: 4, custom: false },
    payment: { accept: 'yes', pct: 3, custom: false },
    basketAov: { supported: 2.45, toValidate: 2.20, notIncluded: 2.00 },
    basketAovCustom: { supported: false, toValidate: false, notIncluded: false }
  };
  p.invest.modelId = 'pro542';
  p.invest.modelManual = false;
  p.invest.freight = true;
  p.invest.finance = { enabled: true, downPct: 20, term: 36, apr: 9.99, docFee: 149 };
  return p;
}

function dealTerms(deal, share, rent) {
  const shareOn = deal === 'share' || deal === 'combo';
  const rentOn = deal === 'rent' || deal === 'combo';
  return {
    share: shareOn ? clamp(num(share), 0, 100) : 0,
    rent: rentOn ? Math.max(0, num(rent)) : 0
  };
}

function amortize(principal, aprPct, months) {
  const p = Math.max(0, num(principal));
  const n = Math.max(1, Math.round(num(months)));
  const r = Math.max(0, num(aprPct)) / 100 / 12;
  if (p === 0) return 0;
  if (r === 0) return p / n;
  const f = Math.pow(1 + r, n);
  return (p * r * f) / (f - 1);
}

function recommendedModel(dailyOrders, machineType, venue) {
  const orders = Number(dailyOrders) || 0;
  if (machineType === 'frozen') return 'freezer550';
  if (orders > 55) return 'ultra1200';
  if (orders >= 35) return PREMIUM_VENUES.includes(venue) ? 'max620s' : 'max660';
  if (orders >= 18) return 'pro542';
  if (orders >= 10) return 'plus440';
  return 'mini360';
}
