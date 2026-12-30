/**
 * 旅遊分帳系統 - 主程式入口
 * 第 1 步：網頁骨架、旅程建立與成員管理
 * 第 2 步：記帳、精準分帳與尾數規則、最少轉帳結算、一鍵複製明細、自動化驗收測試面板
 * 第 3 步：信用卡海外回饋比較與最佳推薦、免金鑰即時匯率 API、Chart.js 圖表、搜尋篩選與 CSV 匯出
 * 第 4 步：Firebase Google 登入、Firestore（travel_trips）雲端同步與成員 Email 權限控制
 */

import {
  SUPPORTED_CURRENCIES,
  loadState,
  getLocalStoredTrips,
  clearLocalStoredTrips,
  replaceStateTrips,
  getActiveTrip,
  createTrip,
  updateTrip,
  deleteTrip,
  setActiveTrip,
  addMember,
  updateMember,
  isMemberUsedInExpenses,
  deleteMember,
  addExpense,
  updateExpense,
  deleteExpense,
  addCard,
  updateCard,
  isCardUsedInExpenses,
  deleteCard,
  importSampleTrip,
} from './storage.js';

import {
  getCurrencyMeta,
  formatMoney,
  validateExpenseInput,
  splitAmountEvenly,
  calculateTripSettlement,
  validateCardInput,
  calculateCardRewardForAmount,
  calculateTripCardSummary,
  compareCardsForAmount,
  filterExpenses,
} from './calc.js';

import {
  buildSettlementSummaryText,
  copyTextToClipboard,
  downloadExpensesCsv,
} from './export.js';

import {
  buildTokyoSampleTripData,
  runAcceptanceTests,
} from './tests.js';

import {
  getCachedRateToTwd,
  fetchExchangeRateToTwd,
  convertToDisplayAmount,
} from './exchange.js';

import {
  renderAnalyticsCharts,
  destroyCharts,
} from './charts.js';

import {
  isFirebaseConfigured,
  subscribeAuthState,
  signInWithGoogle,
  signOutFromGoogle,
  fetchUserTrips,
  saveTripToFirestore,
  deleteTripFromFirestore,
  translateFirebaseError,
} from './firebase-service.js';

const AVATAR_COLORS = [
  '#2563eb',
  '#0f766e',
  '#7c3aed',
  '#db2777',
  '#ea580c',
  '#0284c7',
  '#4f46e5',
  '#059669',
];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const THEME_STORAGE_KEY = 'travel_split_theme_v1';

const state = loadState();
let activeTab = 'trip-members';
let editingMemberId = null;
let editingExpenseId = null;
let editingCardId = null;
let latestSettlementText = '';

// 第 3 步：支出搜尋與篩選狀態
const filterState = {
  keyword: '',
  payerId: '',
  category: '',
};

// 第 3 步：即時匯率與 JPY/TWD 顯示切換狀態
const fxState = {
  baseCurrency: 'JPY',
  displayMode: 'BASE', // 'BASE' | 'TWD'
  rateToTwd: 0.215,
  updatedAt: '',
  source: 'loading', // 'loading' | 'api' | 'manual' | 'fixed'
  error: '',
  manualPanelOpen: false,
  requestSeq: 0,
};

// 第 4 步：Firebase 登入與雲端同步狀態
const authState = {
  configured: isFirebaseConfigured(),
  ready: false,
  user: null, // { uid, displayName, email, photoURL } | null
  syncing: false,
  initError: '',
  pendingLocalTrips: [],
  migrationDismissed: false,
};

// DOM 參照集中管理
const dom = {
  headerTripSelect: document.getElementById('headerTripSelect'),
  openNewTripBtn: document.getElementById('openNewTripBtn'),
  emptyCreateTripBtn: document.getElementById('emptyCreateTripBtn'),
  emptyImportSampleBtn: document.getElementById('emptyImportSampleBtn'),
  listCreateTripBtn: document.getElementById('listCreateTripBtn'),

  // 第 4 步：模式膠囊與 Google 登入控制項
  themeToggleBtn: document.getElementById('themeToggleBtn'),
  modeStatusPill: document.getElementById('modeStatusPill'),
  modeStatusText: document.getElementById('modeStatusText'),
  authGuestControls: document.getElementById('authGuestControls'),
  googleLoginBtn: document.getElementById('googleLoginBtn'),
  authUserControls: document.getElementById('authUserControls'),
  userAvatarImg: document.getElementById('userAvatarImg'),
  userAvatarFallback: document.getElementById('userAvatarFallback'),
  userDisplayName: document.getElementById('userDisplayName'),
  userEmailText: document.getElementById('userEmailText'),
  syncCloudBtn: document.getElementById('syncCloudBtn'),
  googleLogoutBtn: document.getElementById('googleLogoutBtn'),
  cloudNoticeBar: document.getElementById('cloudNoticeBar'),
  cloudNoticeText: document.getElementById('cloudNoticeText'),
  cloudNoticeActions: document.getElementById('cloudNoticeActions'),
  migrateLocalTripsBtn: document.getElementById('migrateLocalTripsBtn'),
  dismissLocalMigrationBtn: document.getElementById('dismissLocalMigrationBtn'),

  navTabs: document.querySelectorAll('.nav-tab'),
  tabPanels: document.querySelectorAll('.tab-panel'),

  // 匯率列（第 3 步）
  fxBar: document.getElementById('fxBar'),
  fxSourceBadge: document.getElementById('fxSourceBadge'),
  fxStatusText: document.getElementById('fxStatusText'),
  toggleCurrencyDisplayBtn: document.getElementById('toggleCurrencyDisplayBtn'),
  refreshFxBtn: document.getElementById('refreshFxBtn'),
  toggleManualFxBtn: document.getElementById('toggleManualFxBtn'),
  manualFxPanel: document.getElementById('manualFxPanel'),
  manualFxForm: document.getElementById('manualFxForm'),
  manualFxNotice: document.getElementById('manualFxNotice'),
  manualFxBaseCode: document.getElementById('manualFxBaseCode'),
  manualFxInput: document.getElementById('manualFxInput'),

  // 分頁 1：旅程與成員
  emptyTripState: document.getElementById('emptyTripState'),
  activeTripWorkspace: document.getElementById('activeTripWorkspace'),
  activeTripHeading: document.getElementById('activeTripHeading'),
  activeTripDates: document.getElementById('activeTripDates'),
  activeTripDays: document.getElementById('activeTripDays'),
  activeTripCurrency: document.getElementById('activeTripCurrency'),
  activeTripMemberCount: document.getElementById('activeTripMemberCount'),
  activeTripExpenseCount: document.getElementById('activeTripExpenseCount'),
  activeTripCloudScope: document.getElementById('activeTripCloudScope'),
  editCurrentTripBtn: document.getElementById('editCurrentTripBtn'),
  deleteCurrentTripBtn: document.getElementById('deleteCurrentTripBtn'),

  memberForm: document.getElementById('memberForm'),
  memberFormHeading: document.getElementById('memberFormHeading'),
  editingMemberIdInput: document.getElementById('editingMemberId'),
  memberNameInput: document.getElementById('memberNameInput'),
  memberEmailInput: document.getElementById('memberEmailInput'),
  memberFormError: document.getElementById('memberFormError'),
  memberSubmitBtn: document.getElementById('memberSubmitBtn'),
  cancelMemberEditBtn: document.getElementById('cancelMemberEditBtn'),

  memberCountBadge: document.getElementById('memberCountBadge'),
  memberEmptyState: document.getElementById('memberEmptyState'),
  memberList: document.getElementById('memberList'),

  tripCountBadge: document.getElementById('tripCountBadge'),
  tripListGrid: document.getElementById('tripListGrid'),

  // 分頁 2：記帳明細
  expensesPrereqEmpty: document.getElementById('expensesPrereqEmpty'),
  expensesPrereqTitle: document.getElementById('expensesPrereqTitle'),
  expensesPrereqDesc: document.getElementById('expensesPrereqDesc'),
  expensesGoMembersBtn: document.getElementById('expensesGoMembersBtn'),
  expensesImportSampleBtn: document.getElementById('expensesImportSampleBtn'),
  expensesWorkspace: document.getElementById('expensesWorkspace'),

  expenseForm: document.getElementById('expenseForm'),
  expenseFormHeading: document.getElementById('expenseFormHeading'),
  expenseFormTripDesc: document.getElementById('expenseFormTripDesc'),
  editingExpenseIdInput: document.getElementById('editingExpenseId'),
  expenseDateInput: document.getElementById('expenseDateInput'),
  expenseCategorySelect: document.getElementById('expenseCategorySelect'),
  expenseTitleInput: document.getElementById('expenseTitleInput'),
  expensePayerSelect: document.getElementById('expensePayerSelect'),
  expenseCurrencyLabel: document.getElementById('expenseCurrencyLabel'),
  expenseAmountInput: document.getElementById('expenseAmountInput'),
  expensePaymentSelect: document.getElementById('expensePaymentSelect'),
  expensePaymentHint: document.getElementById('expensePaymentHint'),
  expenseCardPreview: document.getElementById('expenseCardPreview'),
  selectAllParticipantsBtn: document.getElementById('selectAllParticipantsBtn'),
  clearParticipantsBtn: document.getElementById('clearParticipantsBtn'),
  expenseParticipantsList: document.getElementById('expenseParticipantsList'),
  expenseSplitPreview: document.getElementById('expenseSplitPreview'),
  expenseFormError: document.getElementById('expenseFormError'),
  expenseSubmitBtn: document.getElementById('expenseSubmitBtn'),
  cancelExpenseEditBtn: document.getElementById('cancelExpenseEditBtn'),

  expenseCountBadge: document.getElementById('expenseCountBadge'),
  expenseListTotal: document.getElementById('expenseListTotal'),
  exportCsvBtn: document.getElementById('exportCsvBtn'),
  expenseSearchInput: document.getElementById('expenseSearchInput'),
  expenseFilterPayer: document.getElementById('expenseFilterPayer'),
  expenseFilterCategory: document.getElementById('expenseFilterCategory'),
  resetExpenseFiltersBtn: document.getElementById('resetExpenseFiltersBtn'),
  expenseFilterSummary: document.getElementById('expenseFilterSummary'),
  expenseEmptyState: document.getElementById('expenseEmptyState'),
  expenseFilterEmptyState: document.getElementById('expenseFilterEmptyState'),
  expenseList: document.getElementById('expenseList'),

  // 分頁 3：結算總覽
  settlementPrereqEmpty: document.getElementById('settlementPrereqEmpty'),
  settlementGoMembersBtn: document.getElementById('settlementGoMembersBtn'),
  settlementImportSampleBtn: document.getElementById('settlementImportSampleBtn'),
  settlementWorkspace: document.getElementById('settlementWorkspace'),

  kpiTotalSpent: document.getElementById('kpiTotalSpent'),
  kpiExpenseCount: document.getElementById('kpiExpenseCount'),
  kpiAveragePerMember: document.getElementById('kpiAveragePerMember'),
  kpiMemberCount: document.getElementById('kpiMemberCount'),
  kpiTransferCount: document.getElementById('kpiTransferCount'),
  kpiNetCheck: document.getElementById('kpiNetCheck'),

  settlementTableDesc: document.getElementById('settlementTableDesc'),
  settlementTableBody: document.getElementById('settlementTableBody'),
  settlementTableFoot: document.getElementById('settlementTableFoot'),
  copySettlementBtn: document.getElementById('copySettlementBtn'),
  transferEmptyState: document.getElementById('transferEmptyState'),
  transferList: document.getElementById('transferList'),
  settlementTextPreview: document.getElementById('settlementTextPreview'),

  // 分頁 4：信用卡與圖表（第 3 步）
  analyticsPrereqEmpty: document.getElementById('analyticsPrereqEmpty'),
  analyticsGoMembersBtn: document.getElementById('analyticsGoMembersBtn'),
  analyticsImportSampleBtn: document.getElementById('analyticsImportSampleBtn'),
  analyticsWorkspace: document.getElementById('analyticsWorkspace'),

  cardKpiSpend: document.getElementById('cardKpiSpend'),
  cardKpiTxCount: document.getElementById('cardKpiTxCount'),
  cardKpiReward: document.getElementById('cardKpiReward'),
  cardKpiFee: document.getElementById('cardKpiFee'),
  cardKpiNet: document.getElementById('cardKpiNet'),

  cardForm: document.getElementById('cardForm'),
  cardManagerHeading: document.getElementById('cardManagerHeading'),
  editingCardIdInput: document.getElementById('editingCardId'),
  cardNameInput: document.getElementById('cardNameInput'),
  cardRewardRateInput: document.getElementById('cardRewardRateInput'),
  cardFeeRateInput: document.getElementById('cardFeeRateInput'),
  cardCapCurrencyLabel: document.getElementById('cardCapCurrencyLabel'),
  cardCapInput: document.getElementById('cardCapInput'),
  cardFormError: document.getElementById('cardFormError'),
  cardSubmitBtn: document.getElementById('cardSubmitBtn'),
  cancelCardEditBtn: document.getElementById('cancelCardEditBtn'),
  cardCountBadge: document.getElementById('cardCountBadge'),
  cardEmptyState: document.getElementById('cardEmptyState'),
  cardList: document.getElementById('cardList'),

  compareCurrencyLabel: document.getElementById('compareCurrencyLabel'),
  compareAmountInput: document.getElementById('compareAmountInput'),
  quickAmountBtns: document.querySelectorAll('[data-quick-amount]'),
  compareBestBanner: document.getElementById('compareBestBanner'),
  compareEmptyState: document.getElementById('compareEmptyState'),
  compareTableWrap: document.getElementById('compareTableWrap'),
  compareTableBody: document.getElementById('compareTableBody'),

  chartsSectionDesc: document.getElementById('chartsSectionDesc'),
  chartsOfflineNotice: document.getElementById('chartsOfflineNotice'),
  categoryPieChart: document.getElementById('categoryPieChart'),
  memberBarChart: document.getElementById('memberBarChart'),
  categoryChartEmpty: document.getElementById('categoryChartEmpty'),
  memberChartEmpty: document.getElementById('memberChartEmpty'),

  // 分頁 5：自動化驗收測試面板
  runTestsBtn: document.getElementById('runTestsBtn'),
  importSampleBtn: document.getElementById('importSampleBtn'),
  testSummaryBanner: document.getElementById('testSummaryBanner'),
  testResultsBody: document.getElementById('testResultsBody'),

  // 旅程彈窗
  tripModal: document.getElementById('tripModal'),
  tripModalTitle: document.getElementById('tripModalTitle'),
  closeTripModalBtn: document.getElementById('closeTripModalBtn'),
  cancelTripModalBtn: document.getElementById('cancelTripModalBtn'),
  tripForm: document.getElementById('tripForm'),
  editingTripIdInput: document.getElementById('editingTripId'),
  tripNameInput: document.getElementById('tripNameInput'),
  tripStartDateInput: document.getElementById('tripStartDateInput'),
  tripEndDateInput: document.getElementById('tripEndDateInput'),
  tripCurrencySelect: document.getElementById('tripCurrencySelect'),
  tripFormError: document.getElementById('tripFormError'),
  tripSubmitBtn: document.getElementById('tripSubmitBtn'),

  toastContainer: document.getElementById('toastContainer'),
};

/* =========================================================
   工具函式與金額顯示換算
   ========================================================= */

function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatDateDisplay(isoDate) {
  if (!isoDate) return '未設定';
  return isoDate.replaceAll('-', '/');
}

function calcTripDays(startDate, endDate) {
  if (!startDate || !endDate) return null;
  const start = new Date(`${startDate}T00:00:00`);
  const end = new Date(`${endDate}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  const diff = Math.round((end - start) / (1000 * 60 * 60 * 24)) + 1;
  return diff >= 1 ? diff : null;
}

function getTodayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getDefaultExpenseDate(trip) {
  if (trip?.startDate) return trip.startDate;
  return getTodayIso();
}

function getEffectiveDisplayCurrency(baseCurrency) {
  if (fxState.displayMode === 'TWD' && baseCurrency !== 'TWD') {
    return 'TWD';
  }
  return baseCurrency;
}

function formatDisplayMoney(amount, baseCurrency, options = {}) {
  const displayCurrency = getEffectiveDisplayCurrency(baseCurrency);
  const converted = convertToDisplayAmount(
    amount,
    baseCurrency,
    fxState.displayMode,
    fxState.rateToTwd
  );
  return formatMoney(converted, displayCurrency, options);
}

function showToast(message, type = 'default') {
  const toast = document.createElement('div');
  toast.className = `toast${type === 'success' ? ' is-success' : ''}${type === 'error' ? ' is-error' : ''}`;
  toast.textContent = message;
  dom.toastContainer.appendChild(toast);

  window.setTimeout(() => {
    toast.remove();
  }, 3200);
}

function showFormError(el, message) {
  el.textContent = message;
  el.classList.remove('hidden');
}

function clearFormError(el) {
  el.textContent = '';
  el.classList.add('hidden');
}

/* =========================================================
   第 5 步：淺色／深色主題切換與偏好記憶（連動 Chart.js 配色）
   ========================================================= */

function getCurrentTheme() {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

function updateThemeToggleButton() {
  if (!dom.themeToggleBtn) return;
  const isDark = getCurrentTheme() === 'dark';
  dom.themeToggleBtn.textContent = isDark ? '☀️ 淺色模式' : '🌙 深色模式';
  dom.themeToggleBtn.setAttribute('aria-pressed', String(isDark));
  dom.themeToggleBtn.title = isDark ? '切換為淺色主題' : '切換為深色主題';
}

function applyTheme(theme, { persist = true, rerenderCharts = true } = {}) {
  const normalized = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = normalized;
  if (persist) {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, normalized);
    } catch {
      // 忽略本機儲存限制
    }
  }
  updateThemeToggleButton();

  if (rerenderCharts && activeTab === 'cards-analytics') {
    const trip = getActiveTrip(state);
    if (trip) {
      const settlement = calculateTripSettlement(trip.members, trip.expenses, trip.currency);
      renderChartsForTrip(trip, settlement);
    }
  }
}

/* =========================================================
   第 4 步：Firebase 認證與 Firestore 雲端同步控制
   ========================================================= */

function isCloudMode() {
  return Boolean(authState.user && state.storageMode === 'cloud');
}

function renderAuthAndCloudStatus() {
  const loggedIn = Boolean(authState.user);

  // 頂部模式膠囊
  if (authState.syncing) {
    dom.modeStatusPill.className = 'status-pill is-syncing';
    dom.modeStatusText.textContent = '雲端同步中...';
  } else if (loggedIn) {
    dom.modeStatusPill.className = 'status-pill is-cloud';
    dom.modeStatusText.textContent = '雲端同步模式';
  } else {
    dom.modeStatusPill.className = 'status-pill is-local';
    dom.modeStatusText.textContent = '本機模式';
  }

  // 登入／登出控制項
  if (loggedIn) {
    dom.authGuestControls.classList.add('hidden');
    dom.authUserControls.classList.remove('hidden');
    dom.userDisplayName.textContent = authState.user.displayName;
    dom.userEmailText.textContent = authState.user.email;

    const initial = (authState.user.displayName || authState.user.email || 'U')
      .slice(0, 1)
      .toUpperCase();
    dom.userAvatarFallback.textContent = initial;

    if (authState.user.photoURL) {
      dom.userAvatarImg.src = authState.user.photoURL;
      dom.userAvatarImg.classList.remove('hidden');
      dom.userAvatarFallback.classList.add('hidden');
    } else {
      dom.userAvatarImg.classList.add('hidden');
      dom.userAvatarFallback.classList.remove('hidden');
    }
  } else {
    dom.authGuestControls.classList.remove('hidden');
    dom.authUserControls.classList.add('hidden');
  }

  // 友善提示列
  if (!authState.configured) {
    dom.cloudNoticeBar.className = 'cloud-notice-bar is-local-hint';
    dom.cloudNoticeText.textContent =
      '目前為本機模式（資料儲存在瀏覽器 localStorage）。若要啟用 Google 登入與雲端共享，請至 js/firebase-config.js 填入您的 Firebase 設定。';
    dom.cloudNoticeActions.classList.add('hidden');
  } else if (authState.initError && !loggedIn) {
    dom.cloudNoticeBar.className = 'cloud-notice-bar is-local-hint';
    dom.cloudNoticeText.textContent = `目前為本機模式（Firebase 連線異常：${authState.initError}）。`;
    dom.cloudNoticeActions.classList.add('hidden');
  } else if (loggedIn && authState.pendingLocalTrips.length > 0 && !authState.migrationDismissed) {
    dom.cloudNoticeBar.className = 'cloud-notice-bar';
    dom.cloudNoticeText.textContent = `偵測到瀏覽器本機模式有 ${authState.pendingLocalTrips.length} 趟未同步旅程，是否一併匯入到您的 Google 雲端帳號？`;
    dom.cloudNoticeActions.classList.remove('hidden');
  } else {
    dom.cloudNoticeBar.classList.add('hidden');
    dom.cloudNoticeActions.classList.add('hidden');
  }
}

async function loadCloudTripsForCurrentUser({ showFeedback = false } = {}) {
  if (!authState.user) return;

  authState.syncing = true;
  renderAuthAndCloudStatus();

  try {
    const previousActiveId = state.activeTripId;
    const cloudTrips = await fetchUserTrips(authState.user);
    replaceStateTrips(state, cloudTrips, 'cloud', previousActiveId);

    // 檢查本機是否有尚未存在於雲端的旅程，供使用者決定是否一併匯入
    const localTrips = getLocalStoredTrips();
    const cloudIds = new Set(cloudTrips.map((t) => t.id));
    authState.pendingLocalTrips = localTrips.filter((t) => !cloudIds.has(t.id));

    resetMemberForm();
    resetExpenseForm();
    resetCardForm();
    resetExpenseFilters();

    syncExchangeRateForTrip(getActiveTrip(state));
    if (showFeedback) {
      showToast(`已從雲端同步 ${cloudTrips.length} 趟旅程`, 'success');
    }
  } catch (err) {
    console.error('載入 Firestore 旅程失敗：', err);
    replaceStateTrips(state, [], 'cloud', null);
    showToast(`讀取雲端資料失敗：${translateFirebaseError(err)}`, 'error');
  } finally {
    authState.syncing = false;
    renderAll();
  }
}

async function syncTripToCloud(trip, { silent = false } = {}) {
  if (!isCloudMode() || !trip) return true;

  authState.syncing = true;
  renderAuthAndCloudStatus();

  try {
    const saved = await saveTripToFirestore(trip, authState.user);
    if (saved) {
      trip.ownerUid = saved.ownerUid;
      trip.ownerEmail = saved.ownerEmail;
      trip.allowedEmails = saved.allowedEmails;
    }
    return true;
  } catch (err) {
    console.error('同步旅程至 Firestore 失敗：', err);
    if (!silent) {
      showToast(`雲端同步失敗：${translateFirebaseError(err)}`, 'error');
    }
    return false;
  } finally {
    authState.syncing = false;
    renderAuthAndCloudStatus();
    const current = getActiveTrip(state);
    if (current) {
      renderActiveTripSummary(current);
      renderAllTripsList();
    }
  }
}

async function handleMigrateLocalTripsToCloud() {
  if (!isCloudMode() || authState.pendingLocalTrips.length === 0) return;

  authState.syncing = true;
  renderAuthAndCloudStatus();

  try {
    const toUpload = [...authState.pendingLocalTrips];
    let uploadedCount = 0;

    for (const localTrip of toUpload) {
      const prepared = {
        ...localTrip,
        ownerUid: authState.user.uid,
        ownerEmail: authState.user.email,
      };
      await saveTripToFirestore(prepared, authState.user);
      uploadedCount += 1;
    }

    clearLocalStoredTrips();
    authState.pendingLocalTrips = [];
    authState.migrationDismissed = true;
    showToast(`已成功將 ${uploadedCount} 趟本機旅程匯入至雲端！`, 'success');
    await loadCloudTripsForCurrentUser();
  } catch (err) {
    console.error('匯入本機旅程至雲端失敗：', err);
    showToast(`匯入雲端失敗：${translateFirebaseError(err)}`, 'error');
    authState.syncing = false;
    renderAuthAndCloudStatus();
  }
}

async function initAuthAndCloud() {
  renderAuthAndCloudStatus();

  const status = await subscribeAuthState(async (user) => {
    const prevUid = authState.user?.uid || null;
    authState.user = user;

    if (user) {
      state.storageMode = 'cloud';
      authState.migrationDismissed = false;
      await loadCloudTripsForCurrentUser({ showFeedback: prevUid !== user.uid });
    } else {
      // 登出或尚未登入：切回本機 localStorage 資料，避免殘留他人雲端旅程
      authState.pendingLocalTrips = [];
      authState.migrationDismissed = false;
      const localState = loadState();
      replaceStateTrips(state, localState.trips, 'local', localState.activeTripId);
      resetMemberForm();
      resetExpenseForm();
      resetCardForm();
      resetExpenseFilters();
      syncExchangeRateForTrip(getActiveTrip(state));
      renderAll();
    }
  });

  authState.configured = status.configured;
  authState.ready = status.ready;
  authState.initError = status.error || '';
  renderAuthAndCloudStatus();
}

/* =========================================================
   第 3 步：即時匯率管理（API ＋ 離線手動備援）
   ========================================================= */

async function syncExchangeRateForTrip(trip, { forceRefresh = false } = {}) {
  if (!trip) {
    dom.fxBar.classList.add('hidden');
    return;
  }

  const base = trip.currency || 'JPY';
  const currencyChanged = fxState.baseCurrency !== base;

  if (currencyChanged) {
    fxState.baseCurrency = base;
    fxState.displayMode = 'BASE';
    fxState.manualPanelOpen = false;
    fxState.error = '';
  }

  if (base === 'TWD') {
    fxState.rateToTwd = 1;
    fxState.updatedAt = '';
    fxState.source = 'fixed';
    fxState.error = '';
    fxState.manualPanelOpen = false;
    renderFxBar(trip);
    return;
  }

  if (!currencyChanged && !forceRefresh && (fxState.source === 'api' || fxState.source === 'manual')) {
    renderFxBar(trip);
    return;
  }

  const cached = getCachedRateToTwd(base);
  fxState.rateToTwd = cached.rate;
  fxState.updatedAt = cached.updatedAt;
  fxState.source = 'loading';
  fxState.error = '';
  renderFxBar(trip);

  const reqSeq = ++fxState.requestSeq;
  const result = await fetchExchangeRateToTwd(base);
  if (reqSeq !== fxState.requestSeq) return;

  fxState.rateToTwd = result.rate;
  fxState.updatedAt = result.updatedAt || '';
  fxState.source = result.ok ? 'api' : 'manual';
  fxState.error = result.ok ? '' : result.error || '無法連線至即時匯率 API';

  if (!result.ok) {
    fxState.manualPanelOpen = true;
    if (forceRefresh) {
      showToast('無法取得即時匯率，已自動切換為手動輸入匯率。', 'error');
    }
  } else if (forceRefresh) {
    fxState.manualPanelOpen = false;
    showToast(`已更新最新匯率：1 ${base} ≈ ${result.rate.toFixed(4)} TWD`, 'success');
  }

  renderAll();
}

function renderFxBar(trip) {
  if (!trip) {
    dom.fxBar.classList.add('hidden');
    return;
  }

  dom.fxBar.classList.remove('hidden');
  const base = trip.currency;
  const baseMeta = getCurrencyMeta(base);
  dom.manualFxBaseCode.textContent = base;

  if (base === 'TWD') {
    dom.fxSourceBadge.className = 'fx-badge is-fixed';
    dom.fxSourceBadge.textContent = '原幣 TWD';
    dom.fxStatusText.textContent = '目前旅程以新台幣（TWD）計價，無需匯率換算。';
    dom.toggleCurrencyDisplayBtn.classList.add('hidden');
    dom.refreshFxBtn.classList.add('hidden');
    dom.toggleManualFxBtn.classList.add('hidden');
    dom.manualFxPanel.classList.add('hidden');
    return;
  }

  dom.toggleCurrencyDisplayBtn.classList.remove('hidden');
  dom.refreshFxBtn.classList.remove('hidden');
  dom.toggleManualFxBtn.classList.remove('hidden');

  const rateText = Number(fxState.rateToTwd).toFixed(4);
  if (fxState.source === 'loading') {
    dom.fxSourceBadge.className = 'fx-badge is-fixed';
    dom.fxSourceBadge.textContent = '更新中';
    dom.fxStatusText.textContent = `正在向 open.er-api.com 取得即時 ${base} → TWD 匯率...`;
  } else if (fxState.source === 'api') {
    dom.fxSourceBadge.className = 'fx-badge is-live';
    dom.fxSourceBadge.textContent = '即時匯率';
    const timePart = fxState.updatedAt ? `（更新：${fxState.updatedAt}）` : '';
    dom.fxStatusText.textContent = `1 ${base} ≈ ${rateText} TWD ${timePart}`;
  } else {
    dom.fxSourceBadge.className = 'fx-badge is-manual';
    dom.fxSourceBadge.textContent = '手動匯率';
    const reasonPart = fxState.error ? `（${fxState.error}）` : '（使用者自訂）';
    dom.fxStatusText.textContent = `1 ${base} = ${rateText} TWD ${reasonPart}`;
  }

  const isTwdMode = fxState.displayMode === 'TWD';
  dom.toggleCurrencyDisplayBtn.classList.toggle('is-twd-active', isTwdMode);
  dom.toggleCurrencyDisplayBtn.textContent = isTwdMode
    ? `目前：新台幣 (TWD) ⇄ 切回${baseMeta.name} (${base})`
    : `目前：${baseMeta.name} (${base}) ⇄ 切至新台幣 (TWD)`;

  dom.manualFxPanel.classList.toggle('hidden', !fxState.manualPanelOpen);
  dom.manualFxNotice.textContent = fxState.error
    ? '⚠️ 匯率 API 離線／連線失敗，請使用手動匯率備援：'
    : '自訂換算匯率：';

  if (document.activeElement !== dom.manualFxInput) {
    dom.manualFxInput.value = Number(fxState.rateToTwd).toFixed(4);
  }
}

/* =========================================================
   分頁切換
   ========================================================= */

function switchTab(tabKey) {
  activeTab = tabKey;
  dom.navTabs.forEach((btn) => {
    const isActive = btn.dataset.tab === tabKey;
    btn.classList.toggle('is-active', isActive);
    btn.setAttribute('aria-selected', String(isActive));
  });

  dom.tabPanels.forEach((panel) => {
    panel.classList.toggle('is-active', panel.id === `panel-${tabKey}`);
  });

  if (tabKey === 'cards-analytics') {
    const trip = getActiveTrip(state);
    if (trip) {
      const settlement = calculateTripSettlement(trip.members, trip.expenses, trip.currency);
      renderChartsForTrip(trip, settlement);
    }
  }
}

/* =========================================================
   旅程彈窗（建立／編輯）
   ========================================================= */

function openTripModal(tripToEdit = null) {
  clearFormError(dom.tripFormError);

  if (tripToEdit) {
    dom.tripModalTitle.textContent = '編輯旅程資訊';
    dom.tripSubmitBtn.textContent = '儲存變更';
    dom.editingTripIdInput.value = tripToEdit.id;
    dom.tripNameInput.value = tripToEdit.name;
    dom.tripStartDateInput.value = tripToEdit.startDate;
    dom.tripEndDateInput.value = tripToEdit.endDate;
    dom.tripCurrencySelect.value = tripToEdit.currency;
  } else {
    const today = getTodayIso();
    dom.tripModalTitle.textContent = '建立新旅程';
    dom.tripSubmitBtn.textContent = '建立旅程';
    dom.editingTripIdInput.value = '';
    dom.tripNameInput.value = '';
    dom.tripStartDateInput.value = today;
    dom.tripEndDateInput.value = today;
    dom.tripCurrencySelect.value = 'JPY';
  }

  dom.tripModal.classList.remove('hidden');
  dom.tripNameInput.focus();
}

function closeTripModal() {
  dom.tripModal.classList.add('hidden');
  clearFormError(dom.tripFormError);
}

async function handleTripFormSubmit(event) {
  event.preventDefault();
  clearFormError(dom.tripFormError);

  const name = dom.tripNameInput.value.trim();
  const startDate = dom.tripStartDateInput.value;
  const endDate = dom.tripEndDateInput.value;
  const currency = dom.tripCurrencySelect.value;
  const editingId = dom.editingTripIdInput.value;

  if (!name) {
    showFormError(dom.tripFormError, '請輸入旅程名稱，例如「日本東京跨年」。');
    dom.tripNameInput.focus();
    return;
  }

  if (!startDate || !endDate) {
    showFormError(dom.tripFormError, '請選擇出發日期與結束日期。');
    return;
  }

  if (endDate < startDate) {
    showFormError(dom.tripFormError, '結束日期不可早於出發日期，請重新確認日期。');
    dom.tripEndDateInput.focus();
    return;
  }

  let savedTrip = null;
  if (editingId) {
    savedTrip = updateTrip(state, editingId, { name, startDate, endDate, currency });
    showToast(`已更新旅程「${name}」`, 'success');
  } else {
    savedTrip = createTrip(state, {
      name,
      startDate,
      endDate,
      currency,
      ownerUid: authState.user?.uid ?? null,
      ownerEmail: authState.user?.email ?? '',
    });
    resetMemberForm();
    resetExpenseForm();
    resetCardForm();
    resetExpenseFilters();
    showToast(`已建立旅程「${name}」`, 'success');
  }

  closeTripModal();
  const current = getActiveTrip(state);
  syncExchangeRateForTrip(current);
  renderAll();

  if (savedTrip && isCloudMode()) {
    await syncTripToCloud(savedTrip);
  }
}

/* =========================================================
   成員表單（新增／編輯）
   ========================================================= */

function resetMemberForm() {
  editingMemberId = null;
  dom.editingMemberIdInput.value = '';
  dom.memberNameInput.value = '';
  dom.memberEmailInput.value = '';
  dom.memberFormHeading.textContent = '新增旅伴成員';
  dom.memberSubmitBtn.textContent = '新增成員';
  dom.cancelMemberEditBtn.classList.add('hidden');
  clearFormError(dom.memberFormError);
}

function startEditMember(member) {
  editingMemberId = member.id;
  dom.editingMemberIdInput.value = member.id;
  dom.memberNameInput.value = member.name;
  dom.memberEmailInput.value = member.email || '';
  dom.memberFormHeading.textContent = `編輯成員：${member.name}`;
  dom.memberSubmitBtn.textContent = '儲存成員變更';
  dom.cancelMemberEditBtn.classList.remove('hidden');
  clearFormError(dom.memberFormError);
  renderMemberList();
  dom.memberNameInput.focus();
}

async function handleMemberFormSubmit(event) {
  event.preventDefault();
  clearFormError(dom.memberFormError);

  const activeTrip = getActiveTrip(state);
  if (!activeTrip) {
    showFormError(dom.memberFormError, '請先建立一趟旅程，再新增成員。');
    return;
  }

  const name = dom.memberNameInput.value.trim();
  const email = dom.memberEmailInput.value.trim().toLowerCase();

  if (!name) {
    showFormError(dom.memberFormError, '請輸入成員姓名。');
    dom.memberNameInput.focus();
    return;
  }

  if (email && !EMAIL_PATTERN.test(email)) {
    showFormError(dom.memberFormError, 'Email 格式似乎不正確，請確認後再試（或留空）。');
    dom.memberEmailInput.focus();
    return;
  }

  const duplicatedName = activeTrip.members.some(
    (m) => m.name.toLowerCase() === name.toLowerCase() && m.id !== editingMemberId
  );
  if (duplicatedName) {
    showFormError(dom.memberFormError, `名單中已有「${name}」，請使用不同的名稱以便分帳辨識。`);
    dom.memberNameInput.focus();
    return;
  }

  if (email) {
    const duplicatedEmail = activeTrip.members.some(
      (m) => m.email && m.email === email && m.id !== editingMemberId
    );
    if (duplicatedEmail) {
      showFormError(dom.memberFormError, `Email「${email}」已被其他成員綁定，請檢查是否重複填寫。`);
      dom.memberEmailInput.focus();
      return;
    }
  }

  if (editingMemberId) {
    updateMember(state, activeTrip.id, editingMemberId, { name, email });
    showToast(`已更新成員「${name}」`, 'success');
  } else {
    addMember(state, activeTrip.id, { name, email });
    if (!editingExpenseId && !dom.expenseTitleInput.value.trim() && !dom.expenseAmountInput.value) {
      resetExpenseForm();
    }
    showToast(`已加入成員「${name}」`, 'success');
  }

  resetMemberForm();
  renderAll();
  dom.memberNameInput.focus();

  if (isCloudMode()) {
    await syncTripToCloud(activeTrip);
  }
}

/* =========================================================
   記帳表單（新增／編輯／付款方式／即時試算）
   ========================================================= */

function parsePaymentSelectValue(val) {
  if (typeof val === 'string' && val.startsWith('card:')) {
    return { paymentMethod: 'card', cardId: val.slice(5) };
  }
  return { paymentMethod: 'cash', cardId: null };
}

function getCheckedParticipantIds() {
  const checkboxes = dom.expenseParticipantsList.querySelectorAll('input[type="checkbox"]:checked');
  return [...checkboxes].map((cb) => cb.value);
}

function syncParticipantCheckboxStyles() {
  const labels = dom.expenseParticipantsList.querySelectorAll('.participant-option');
  labels.forEach((label) => {
    const input = label.querySelector('input[type="checkbox"]');
    label.classList.toggle('is-checked', Boolean(input?.checked));
  });
}

function renderExpenseParticipantsCheckboxes(trip, selectedIds = null) {
  dom.expenseParticipantsList.innerHTML = '';
  const selectedSet = new Set(
    selectedIds !== null ? selectedIds : trip.members.map((m) => m.id)
  );

  trip.members.forEach((member) => {
    const isChecked = selectedSet.has(member.id);
    const label = document.createElement('label');
    label.className = `participant-option${isChecked ? ' is-checked' : ''}`;

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.value = member.id;
    checkbox.checked = isChecked;

    const text = document.createElement('span');
    text.textContent = member.name;

    label.appendChild(checkbox);
    label.appendChild(text);
    dom.expenseParticipantsList.appendChild(label);
  });

  updateExpenseSplitPreview();
}

function updateExpenseCardPreview() {
  const trip = getActiveTrip(state);
  if (!trip) {
    dom.expenseCardPreview.classList.add('hidden');
    return;
  }

  const { paymentMethod, cardId } = parsePaymentSelectValue(dom.expensePaymentSelect.value);
  const amount = Number(dom.expenseAmountInput.value);
  if (paymentMethod !== 'card' || !cardId || !Number.isFinite(amount) || amount <= 0) {
    dom.expenseCardPreview.classList.add('hidden');
    return;
  }

  const card = trip.cards.find((c) => c.id === cardId);
  if (!card) {
    dom.expenseCardPreview.classList.add('hidden');
    return;
  }

  const calc = calculateCardRewardForAmount(amount, card, trip.currency);
  const capNote = calc.isCapped ? '（已達單筆／卡片回饋上限）' : '';
  dom.expenseCardPreview.classList.toggle('is-negative', calc.netReward < 0);
  dom.expenseCardPreview.textContent = `💳 ${card.name} 刷卡試算：回饋 ${formatDisplayMoney(calc.reward, trip.currency)}${capNote} − 手續費 ${formatDisplayMoney(calc.fee, trip.currency)} ＝ 淨回饋 ${formatDisplayMoney(calc.netReward, trip.currency, { showSign: true })}`;
  dom.expenseCardPreview.classList.remove('hidden');
}

function updateExpenseSplitPreview() {
  const trip = getActiveTrip(state);
  if (!trip || trip.members.length === 0) {
    dom.expenseSplitPreview.classList.add('hidden');
    return;
  }

  const amount = Number(dom.expenseAmountInput.value);
  const participantIds = getCheckedParticipantIds();
  const meta = getCurrencyMeta(trip.currency);

  if (!Number.isFinite(amount) || amount <= 0 || participantIds.length === 0) {
    dom.expenseSplitPreview.classList.add('hidden');
    return;
  }

  if (meta.decimals === 0 && !Number.isInteger(amount)) {
    dom.expenseSplitPreview.textContent = `${meta.name}（${meta.code}）請輸入正整數金額。`;
    dom.expenseSplitPreview.classList.remove('hidden');
    return;
  }
  if (meta.decimals > 0) {
    const factor = 10 ** meta.decimals;
    if (Math.abs(amount * factor - Math.round(amount * factor)) > 1e-6) {
      dom.expenseSplitPreview.textContent = `${meta.name}（${meta.code}）最多支援小數點後 ${meta.decimals} 位。`;
      dom.expenseSplitPreview.classList.remove('hidden');
      return;
    }
  }

  const split = splitAmountEvenly(amount, participantIds, trip.currency);
  const count = participantIds.length;
  if (split.remainderUnits === 0) {
    dom.expenseSplitPreview.textContent = `即時試算：${count} 人平分，每人 ${formatDisplayMoney(split.baseAmount, trip.currency)}（完全整除）。`;
  } else {
    const higherAmount = split.shares[0].amount;
    const baseCount = count - split.remainderUnits;
    dom.expenseSplitPreview.textContent = `即時試算：${count} 人分攤，依順序前 ${split.remainderUnits} 位各 ${formatDisplayMoney(higherAmount, trip.currency)}、其餘 ${baseCount} 位各 ${formatDisplayMoney(split.baseAmount, trip.currency)}（原幣加總精準等於 ${formatMoney(amount, trip.currency)}）。`;
  }
  dom.expenseSplitPreview.classList.remove('hidden');
}

function resetExpenseForm() {
  const trip = getActiveTrip(state);
  editingExpenseId = null;
  dom.editingExpenseIdInput.value = '';
  dom.expenseFormHeading.textContent = '記一筆支出';
  dom.expenseSubmitBtn.textContent = '新增支出';
  dom.cancelExpenseEditBtn.classList.add('hidden');
  clearFormError(dom.expenseFormError);

  dom.expenseDateInput.value = getDefaultExpenseDate(trip);
  dom.expenseCategorySelect.value = '交通';
  dom.expenseTitleInput.value = '';
  dom.expenseAmountInput.value = '';
  dom.expensePaymentSelect.value = 'cash';

  if (trip && trip.members.length > 0) {
    dom.expensePayerSelect.value = trip.members[0].id;
    renderExpenseParticipantsCheckboxes(trip, trip.members.map((m) => m.id));
  }
  dom.expenseSplitPreview.classList.add('hidden');
  dom.expenseCardPreview.classList.add('hidden');
}

function startEditExpense(expense) {
  const trip = getActiveTrip(state);
  if (!trip) return;

  editingExpenseId = expense.id;
  dom.editingExpenseIdInput.value = expense.id;
  dom.expenseFormHeading.textContent = `編輯支出：${expense.title}`;
  dom.expenseSubmitBtn.textContent = '儲存支出變更';
  dom.cancelExpenseEditBtn.classList.remove('hidden');
  clearFormError(dom.expenseFormError);

  dom.expenseDateInput.value = expense.date;
  dom.expenseCategorySelect.value = expense.category;
  dom.expenseTitleInput.value = expense.title;
  dom.expensePayerSelect.value = expense.payerId;
  dom.expenseAmountInput.value = String(expense.amount);

  if (expense.paymentMethod === 'card' && expense.cardId && trip.cards.some((c) => c.id === expense.cardId)) {
    dom.expensePaymentSelect.value = `card:${expense.cardId}`;
  } else {
    dom.expensePaymentSelect.value = 'cash';
  }

  renderExpenseParticipantsCheckboxes(trip, expense.participantIds);
  updateExpenseCardPreview();
  renderExpenseList(trip);
  dom.expenseTitleInput.focus();
}

async function handleExpenseFormSubmit(event) {
  event.preventDefault();
  clearFormError(dom.expenseFormError);

  const trip = getActiveTrip(state);
  if (!trip || trip.members.length === 0) {
    showFormError(dom.expenseFormError, '請先建立旅程並新增成員，才能記帳。');
    return;
  }

  const { paymentMethod, cardId } = parsePaymentSelectValue(dom.expensePaymentSelect.value);
  const payload = {
    date: dom.expenseDateInput.value,
    title: dom.expenseTitleInput.value.trim(),
    category: dom.expenseCategorySelect.value,
    payerId: dom.expensePayerSelect.value,
    amount: dom.expenseAmountInput.value,
    participantIds: getCheckedParticipantIds(),
  };

  const validation = validateExpenseInput({
    ...payload,
    currency: trip.currency,
    memberIds: trip.members.map((m) => m.id),
  });

  if (!validation.valid) {
    showFormError(dom.expenseFormError, validation.error);
    return;
  }

  const validCardId =
    paymentMethod === 'card' && cardId && trip.cards.some((c) => c.id === cardId)
      ? cardId
      : null;

  const cleanExpense = {
    date: payload.date,
    title: payload.title,
    category: payload.category,
    payerId: payload.payerId,
    amount: validation.normalizedAmount,
    paymentMethod: validCardId ? 'card' : 'cash',
    cardId: validCardId,
    participantIds: validation.uniqueParticipants,
  };

  if (editingExpenseId) {
    updateExpense(state, trip.id, editingExpenseId, cleanExpense);
    showToast(`已更新支出「${cleanExpense.title}」`, 'success');
  } else {
    addExpense(state, trip.id, cleanExpense);
    showToast(`已新增支出「${cleanExpense.title}」`, 'success');
  }

  resetExpenseForm();
  renderAll();
  dom.expenseTitleInput.focus();

  if (isCloudMode()) {
    await syncTripToCloud(trip);
  }
}

/* =========================================================
   第 3 步：信用卡表單（新增／編輯）
   ========================================================= */

function resetCardForm() {
  editingCardId = null;
  dom.editingCardIdInput.value = '';
  dom.cardManagerHeading.textContent = '信用卡海外回饋管理';
  dom.cardSubmitBtn.textContent = '新增信用卡';
  dom.cancelCardEditBtn.classList.add('hidden');
  dom.cardNameInput.value = '';
  dom.cardRewardRateInput.value = '';
  dom.cardFeeRateInput.value = '1.5';
  dom.cardCapInput.value = '';
  clearFormError(dom.cardFormError);
}

function startEditCard(card) {
  editingCardId = card.id;
  dom.editingCardIdInput.value = card.id;
  dom.cardManagerHeading.textContent = `編輯信用卡：${card.name}`;
  dom.cardSubmitBtn.textContent = '儲存卡片變更';
  dom.cancelCardEditBtn.classList.remove('hidden');
  dom.cardNameInput.value = card.name;
  dom.cardRewardRateInput.value = String(card.rewardRate);
  dom.cardFeeRateInput.value = String(card.feeRate);
  dom.cardCapInput.value = card.rewardCap !== null ? String(card.rewardCap) : '';
  clearFormError(dom.cardFormError);
  renderAnalyticsSection(getActiveTrip(state));
  dom.cardNameInput.focus();
}

async function handleCardFormSubmit(event) {
  event.preventDefault();
  clearFormError(dom.cardFormError);

  const trip = getActiveTrip(state);
  if (!trip) {
    showFormError(dom.cardFormError, '請先建立旅程後再新增信用卡。');
    return;
  }

  const validation = validateCardInput({
    name: dom.cardNameInput.value,
    rewardRate: dom.cardRewardRateInput.value,
    feeRate: dom.cardFeeRateInput.value,
    rewardCap: dom.cardCapInput.value,
  });

  if (!validation.valid) {
    showFormError(dom.cardFormError, validation.error);
    return;
  }

  const duplicated = trip.cards.some(
    (c) => c.name.toLowerCase() === validation.normalized.name.toLowerCase() && c.id !== editingCardId
  );
  if (duplicated) {
    showFormError(dom.cardFormError, `已有名稱為「${validation.normalized.name}」的信用卡，請使用不同名稱。`);
    return;
  }

  if (editingCardId) {
    updateCard(state, trip.id, editingCardId, validation.normalized);
    showToast(`已更新信用卡「${validation.normalized.name}」`, 'success');
  } else {
    addCard(state, trip.id, validation.normalized);
    showToast(`已新增信用卡「${validation.normalized.name}」`, 'success');
  }

  resetCardForm();
  renderAll();

  if (isCloudMode()) {
    await syncTripToCloud(trip);
  }
}

/* =========================================================
   第 3 步：支出搜尋與篩選輔助
   ========================================================= */

function hasActiveExpenseFilters() {
  return Boolean(filterState.keyword.trim() || filterState.payerId || filterState.category);
}

function resetExpenseFilters() {
  filterState.keyword = '';
  filterState.payerId = '';
  filterState.category = '';
  dom.expenseSearchInput.value = '';
  dom.expenseFilterPayer.value = '';
  dom.expenseFilterCategory.value = '';
}

/* =========================================================
   畫面渲染：頁首、分頁 1（旅程與成員）
   ========================================================= */

function renderHeaderTripSelect() {
  dom.headerTripSelect.innerHTML = '';

  if (state.trips.length === 0) {
    const option = document.createElement('option');
    option.value = '';
    option.textContent = '尚無旅程';
    dom.headerTripSelect.appendChild(option);
    dom.headerTripSelect.disabled = true;
    return;
  }

  dom.headerTripSelect.disabled = false;
  state.trips.forEach((trip) => {
    const option = document.createElement('option');
    option.value = trip.id;
    option.textContent = `${trip.name} (${trip.currency})`;
    option.selected = trip.id === state.activeTripId;
    dom.headerTripSelect.appendChild(option);
  });
}

function renderActiveTripSummary(trip) {
  const currencyMeta = SUPPORTED_CURRENCIES[trip.currency] || SUPPORTED_CURRENCIES.JPY;
  const days = calcTripDays(trip.startDate, trip.endDate);

  dom.activeTripHeading.textContent = trip.name;
  dom.activeTripDates.textContent = `日期：${formatDateDisplay(trip.startDate)} ～ ${formatDateDisplay(trip.endDate)}`;
  dom.activeTripDays.textContent = days ? `共 ${days} 天` : '天數：—';
  dom.activeTripCurrency.textContent = `幣別：${currencyMeta.code}（${currencyMeta.name}）`;
  dom.activeTripMemberCount.textContent = `成員：${trip.members.length} 人`;
  dom.activeTripExpenseCount.textContent = `支出：${trip.expenses.length} 筆`;

  if (isCloudMode()) {
    const allowedCount = Array.isArray(trip.allowedEmails) ? trip.allowedEmails.length : 0;
    const isOwner = trip.ownerUid === authState.user?.uid;
    dom.activeTripCloudScope.textContent = isOwner
      ? `☁ 雲端同步・已授權 ${allowedCount} 個 Email`
      : `☁ 共享旅程（建立者：${trip.ownerEmail || '旅伴'}）`;
    dom.activeTripCloudScope.title = `授權 Email 名單：${(trip.allowedEmails || []).join(', ')}`;
    dom.activeTripCloudScope.classList.remove('hidden');
  } else {
    dom.activeTripCloudScope.classList.add('hidden');
  }
}

function renderMemberList() {
  const trip = getActiveTrip(state);
  if (!trip) return;

  dom.memberCountBadge.textContent = String(trip.members.length);
  dom.memberList.innerHTML = '';

  if (trip.members.length === 0) {
    dom.memberEmptyState.classList.remove('hidden');
    return;
  }

  dom.memberEmptyState.classList.add('hidden');

  trip.members.forEach((member, index) => {
    const li = document.createElement('li');
    li.className = `member-item${member.id === editingMemberId ? ' is-editing' : ''}`;

    const initial = member.name.slice(0, 1).toUpperCase();
    const avatarColor = AVATAR_COLORS[index % AVATAR_COLORS.length];

    const emailHtml = member.email
      ? `<span class="email-badge" title="已綁定雲端共享 Email">✉ ${escapeHtml(member.email)}</span>`
      : `<span class="email-empty">未綁定 Email（選填）</span>`;

    li.innerHTML = `
      <div class="member-main">
        <span class="member-order" title="分攤尾數順序">#${index + 1}</span>
        <div class="member-avatar" style="background-color: ${avatarColor}" aria-hidden="true">
          ${escapeHtml(initial)}
        </div>
        <div class="member-info">
          <div class="member-name">${escapeHtml(member.name)}</div>
          <div class="member-email-row">${emailHtml}</div>
        </div>
      </div>
      <div class="member-actions">
        <button type="button" class="btn btn-secondary btn-sm" data-action="edit-member" data-id="${escapeHtml(member.id)}">
          編輯
        </button>
        <button type="button" class="btn btn-danger-outline btn-sm" data-action="delete-member" data-id="${escapeHtml(member.id)}">
          刪除
        </button>
      </div>
    `;

    dom.memberList.appendChild(li);
  });
}

function renderAllTripsList() {
  dom.tripCountBadge.textContent = String(state.trips.length);
  dom.tripListGrid.innerHTML = '';

  state.trips.forEach((trip) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `trip-card${trip.id === state.activeTripId ? ' is-active' : ''}`;
    btn.dataset.tripId = trip.id;

    let cloudRoleHtml = '';
    if (isCloudMode()) {
      const isOwner = trip.ownerUid === authState.user?.uid;
      cloudRoleHtml = isOwner
        ? '<span class="trip-role-badge">我的雲端旅程</span>'
        : '<span class="trip-role-badge is-shared">旅伴共享旅程</span>';
    }

    btn.innerHTML = `
      <div class="trip-card-top">
        <h4 class="trip-card-title">${escapeHtml(trip.name)}</h4>
        <span class="trip-card-currency">${escapeHtml(trip.currency)}</span>
      </div>
      <p class="trip-card-meta">
        ${escapeHtml(formatDateDisplay(trip.startDate))} ～ ${escapeHtml(formatDateDisplay(trip.endDate))}
      </p>
      <p class="trip-card-meta">
        成員 ${trip.members.length} 人・支出 ${trip.expenses.length} 筆・卡片 ${trip.cards.length} 張
      </p>
      ${cloudRoleHtml}
    `;

    dom.tripListGrid.appendChild(btn);
  });
}

/* =========================================================
   畫面渲染：分頁 2（記帳明細＋搜尋篩選＋刷卡顯示）
   ========================================================= */

function renderExpensePaymentOptions(trip, preferredValue = null) {
  const prev = preferredValue !== null ? preferredValue : dom.expensePaymentSelect.value;
  dom.expensePaymentSelect.innerHTML = '<option value="cash">💵 現金</option>';

  trip.cards.forEach((card) => {
    const opt = document.createElement('option');
    opt.value = `card:${card.id}`;
    const capText = card.rewardCap ? `・上限 ${formatMoney(card.rewardCap, trip.currency)}` : '';
    opt.textContent = `💳 ${card.name}（回饋 ${card.rewardRate}% / 手續費 ${card.feeRate}%${capText}）`;
    dom.expensePaymentSelect.appendChild(opt);
  });

  const exists = [...dom.expensePaymentSelect.options].some((o) => o.value === prev);
  dom.expensePaymentSelect.value = exists ? prev : 'cash';

  dom.expensePaymentHint.textContent =
    trip.cards.length === 0
      ? '尚未新增信用卡，可至「信用卡與圖表」新增卡片以自動試算海外回饋。'
      : `已載入 ${trip.cards.length} 張信用卡，選擇刷卡將自動計算單筆回饋、手續費與淨回饋。`;
}

function renderExpenseFilterOptions(trip) {
  const prevPayer = filterState.payerId;
  dom.expenseFilterPayer.innerHTML = '<option value="">全部付款人</option>';
  trip.members.forEach((m) => {
    const opt = document.createElement('option');
    opt.value = m.id;
    opt.textContent = m.name;
    dom.expenseFilterPayer.appendChild(opt);
  });

  if (prevPayer && trip.members.some((m) => m.id === prevPayer)) {
    dom.expenseFilterPayer.value = prevPayer;
  } else {
    filterState.payerId = '';
    dom.expenseFilterPayer.value = '';
  }

  dom.expenseFilterCategory.value = filterState.category;
  dom.expenseSearchInput.value = filterState.keyword;
}

function renderExpenseSection(trip) {
  if (!trip || trip.members.length === 0) {
    dom.expensesPrereqEmpty.classList.remove('hidden');
    dom.expensesWorkspace.classList.add('hidden');
    if (!trip) {
      dom.expensesPrereqTitle.textContent = '尚未建立任何旅程';
      dom.expensesPrereqDesc.textContent = '請先到「旅程與成員」建立旅程並加入旅伴，或直接匯入標準範例資料。';
    } else {
      dom.expensesPrereqTitle.textContent = `「${trip.name}」尚無成員`;
      dom.expensesPrereqDesc.textContent = '請先新增至少 1 位旅伴成員，即可開始記帳與分攤費用。';
    }
    return;
  }

  dom.expensesPrereqEmpty.classList.add('hidden');
  dom.expensesWorkspace.classList.remove('hidden');

  const meta = getCurrencyMeta(trip.currency);
  dom.expenseFormTripDesc.textContent = `目前旅程：${trip.name}（輸入幣別：${meta.code} ${meta.name}）`;
  dom.expenseCurrencyLabel.textContent = meta.code;
  dom.expenseAmountInput.step = meta.decimals === 0 ? '1' : '0.01';
  dom.expenseAmountInput.placeholder = meta.decimals === 0 ? '例如：15700' : '例如：42.50';

  const previousPayer = dom.expensePayerSelect.value;
  dom.expensePayerSelect.innerHTML = '';
  trip.members.forEach((member) => {
    const opt = document.createElement('option');
    opt.value = member.id;
    opt.textContent = member.name;
    dom.expensePayerSelect.appendChild(opt);
  });

  if (editingExpenseId) {
    const editingTarget = trip.expenses.find((e) => e.id === editingExpenseId);
    if (editingTarget) {
      dom.expensePayerSelect.value = editingTarget.payerId;
      const payVal =
        editingTarget.paymentMethod === 'card' && editingTarget.cardId
          ? `card:${editingTarget.cardId}`
          : 'cash';
      renderExpensePaymentOptions(trip, payVal);
      renderExpenseParticipantsCheckboxes(trip, editingTarget.participantIds);
    } else {
      renderExpensePaymentOptions(trip, 'cash');
      resetExpenseForm();
    }
  } else {
    if (trip.members.some((m) => m.id === previousPayer)) {
      dom.expensePayerSelect.value = previousPayer;
    } else {
      dom.expensePayerSelect.value = trip.members[0].id;
    }
    renderExpensePaymentOptions(trip);
    if (!dom.expenseDateInput.value) {
      dom.expenseDateInput.value = getDefaultExpenseDate(trip);
    }
    const existingChecked = getCheckedParticipantIds().filter((id) =>
      trip.members.some((m) => m.id === id)
    );
    renderExpenseParticipantsCheckboxes(
      trip,
      existingChecked.length > 0 ? existingChecked : trip.members.map((m) => m.id)
    );
  }

  updateExpenseCardPreview();
  renderExpenseFilterOptions(trip);
  renderExpenseList(trip);
}

function renderExpenseList(trip) {
  const memberNameMap = new Map(trip.members.map((m) => [m.id, m.name]));
  const cardSummary = calculateTripCardSummary(trip.cards, trip.expenses, trip.currency);
  const isFiltered = hasActiveExpenseFilters();
  const filteredExpenses = filterExpenses(trip.expenses, filterState);
  const filteredTotal = filteredExpenses.reduce((sum, e) => sum + Number(e.amount || 0), 0);
  const allTotal = trip.expenses.reduce((sum, e) => sum + Number(e.amount || 0), 0);

  dom.expenseCountBadge.textContent = isFiltered
    ? `${filteredExpenses.length}/${trip.expenses.length}`
    : String(trip.expenses.length);
  dom.expenseListTotal.textContent = formatDisplayMoney(
    isFiltered ? filteredTotal : allTotal,
    trip.currency
  );
  dom.exportCsvBtn.textContent = isFiltered ? '⬇ 匯出篩選結果 CSV' : '⬇ 匯出 CSV';
  dom.exportCsvBtn.disabled = filteredExpenses.length === 0;
  dom.resetExpenseFiltersBtn.classList.toggle('hidden', !isFiltered);

  if (isFiltered && trip.expenses.length > 0) {
    dom.expenseFilterSummary.textContent = `篩選結果：顯示 ${filteredExpenses.length} / ${trip.expenses.length} 筆・小計 ${formatDisplayMoney(filteredTotal, trip.currency)}`;
    dom.expenseFilterSummary.classList.remove('hidden');
  } else {
    dom.expenseFilterSummary.classList.add('hidden');
  }

  dom.expenseList.innerHTML = '';

  if (trip.expenses.length === 0) {
    dom.expenseEmptyState.classList.remove('hidden');
    dom.expenseFilterEmptyState.classList.add('hidden');
    return;
  }

  dom.expenseEmptyState.classList.add('hidden');

  if (filteredExpenses.length === 0) {
    dom.expenseFilterEmptyState.classList.remove('hidden');
    return;
  }

  dom.expenseFilterEmptyState.classList.add('hidden');

  const sortedExpenses = [...filteredExpenses].sort((a, b) => a.date.localeCompare(b.date));

  sortedExpenses.forEach((expense) => {
    const li = document.createElement('li');
    li.className = `expense-item${expense.id === editingExpenseId ? ' is-editing' : ''}`;

    const payerName = memberNameMap.get(expense.payerId) || '未知成員';
    const validParticipants = expense.participantIds.filter((id) => memberNameMap.has(id));
    const split =
      validParticipants.length > 0
        ? splitAmountEvenly(expense.amount, validParticipants, trip.currency)
        : null;

    let perPersonSummary = '—';
    let shareChipsHtml = '';

    if (split) {
      const count = validParticipants.length;
      if (split.remainderUnits === 0) {
        perPersonSummary = `${count} 人分攤・每人 ${formatDisplayMoney(split.baseAmount, trip.currency)}`;
      } else {
        const highAmt = split.shares[0].amount;
        perPersonSummary = `${count} 人分攤・前 ${split.remainderUnits} 位各 ${formatDisplayMoney(highAmt, trip.currency)}，其餘各 ${formatDisplayMoney(split.baseAmount, trip.currency)}`;
      }

      shareChipsHtml = split.shares
        .map((share, idx) => {
          const name = memberNameMap.get(share.memberId) || '未知';
          const hasExtra = idx < split.remainderUnits;
          return `<span class="share-chip${hasExtra ? ' has-extra' : ''}">${escapeHtml(name)}：${escapeHtml(formatDisplayMoney(share.amount, trip.currency))}</span>`;
        })
        .join('');
    }

    const cardTx = cardSummary.byExpenseId.get(expense.id);
    const paymentBadgeHtml = cardTx
      ? `<span class="payment-badge">💳 ${escapeHtml(cardTx.cardName)}</span>`
      : `<span class="payment-badge is-cash">💵 現金</span>`;

    const cardRewardRowHtml = cardTx
      ? `
        <div class="expense-card-reward-row">
          <span>刷卡回饋：<strong class="net-positive">${escapeHtml(formatDisplayMoney(cardTx.reward, trip.currency))}</strong></span>
          <span>海外手續費：<strong class="net-negative">-${escapeHtml(formatDisplayMoney(cardTx.fee, trip.currency))}</strong></span>
          <span>淨回饋：<strong class="${cardTx.netReward >= 0 ? 'net-positive' : 'net-negative'}">${escapeHtml(formatDisplayMoney(cardTx.netReward, trip.currency, { showSign: true }))}</strong></span>
          ${cardTx.isCapped ? '<span class="cap-tag">已達回饋上限</span>' : ''}
        </div>
      `
      : '';

    li.innerHTML = `
      <div class="expense-top">
        <div>
          <div class="expense-title-row">
            <span class="expense-date">${escapeHtml(formatDateDisplay(expense.date))}</span>
            <span class="category-badge">${escapeHtml(expense.category)}</span>
            ${paymentBadgeHtml}
          </div>
          <h3 class="expense-title">${escapeHtml(expense.title)}</h3>
        </div>
        <div class="expense-amount">${escapeHtml(formatDisplayMoney(expense.amount, trip.currency))}</div>
      </div>

      <div class="expense-meta">
        <span>付款人：<strong>${escapeHtml(payerName)}</strong></span>
        <span>分攤人數：<strong>${validParticipants.length} 人</strong></span>
      </div>

      ${cardRewardRowHtml}

      <div class="expense-shares-row">${shareChipsHtml}</div>

      <div class="expense-footer">
        <span class="expense-per-person">${escapeHtml(perPersonSummary)}</span>
        <div class="expense-actions">
          <button type="button" class="btn btn-secondary btn-sm" data-action="edit-expense" data-id="${escapeHtml(expense.id)}">
            編輯
          </button>
          <button type="button" class="btn btn-danger-outline btn-sm" data-action="delete-expense" data-id="${escapeHtml(expense.id)}">
            刪除
          </button>
        </div>
      </div>
    `;

    dom.expenseList.appendChild(li);
  });
}

/* =========================================================
   畫面渲染：分頁 3（結算總覽，同步支援 JPY / TWD 切換）
   ========================================================= */

function renderSettlementSection(trip, settlement) {
  if (!trip || trip.members.length === 0) {
    dom.settlementPrereqEmpty.classList.remove('hidden');
    dom.settlementWorkspace.classList.add('hidden');
    latestSettlementText = '';
    return;
  }

  dom.settlementPrereqEmpty.classList.add('hidden');
  dom.settlementWorkspace.classList.remove('hidden');

  const currency = trip.currency;
  const isTwdMode = fxState.displayMode === 'TWD' && currency !== 'TWD';

  dom.kpiTotalSpent.textContent = formatDisplayMoney(settlement.totalAmount, currency);
  dom.kpiExpenseCount.textContent = isTwdMode
    ? `共 ${trip.expenses.length} 筆支出（原幣 ${formatMoney(settlement.totalAmount, currency)}）`
    : `共 ${trip.expenses.length} 筆支出`;

  const avgAmount =
    trip.members.length > 0 ? settlement.totalAmount / trip.members.length : 0;
  dom.kpiAveragePerMember.textContent = formatDisplayMoney(avgAmount, currency);
  dom.kpiMemberCount.textContent = `共 ${trip.members.length} 位成員（僅供平均參考）`;

  dom.kpiTransferCount.textContent = `${settlement.transfers.length} 筆`;
  dom.kpiNetCheck.textContent =
    settlement.netSumMinor === 0
      ? `原幣淨額總和：${formatMoney(0, currency)} ✓`
      : `淨額總和異常：${formatMoney(settlement.netSum, currency)}`;

  dom.settlementTableDesc.textContent = isTwdMode
    ? `目前依 1 ${currency} ≈ ${Number(fxState.rateToTwd).toFixed(4)} TWD 換算顯示（底層結算以原幣 ${currency} 精準計算並維持淨額守恆）。`
    : '淨額 = 實付金額 − 應分攤金額；正數為「應收」、負數為「應付」，全體淨額總和恆為 0。';

  dom.settlementTableBody.innerHTML = settlement.memberSummaries
    .map((m) => {
      let netClass = 'net-zero';
      let badgeClass = 'is-settled';
      let statusLabel = '已結清';

      if (m.netMinor > 0) {
        netClass = 'net-positive';
        badgeClass = 'is-receive';
        statusLabel = '應收';
      } else if (m.netMinor < 0) {
        netClass = 'net-negative';
        badgeClass = 'is-pay';
        statusLabel = '應付';
      }

      return `
        <tr>
          <td><strong>${escapeHtml(m.name)}</strong></td>
          <td class="num-col">${escapeHtml(formatDisplayMoney(m.paid, currency))}</td>
          <td class="num-col">${escapeHtml(formatDisplayMoney(m.owed, currency))}</td>
          <td class="num-col ${netClass}">${escapeHtml(formatDisplayMoney(m.net, currency, { showSign: true }))}</td>
          <td><span class="status-badge ${badgeClass}">${statusLabel}</span></td>
        </tr>
      `;
    })
    .join('');

  dom.settlementTableFoot.innerHTML = `
    <tr>
      <td>合計</td>
      <td class="num-col">${escapeHtml(formatDisplayMoney(settlement.totalAmount, currency))}</td>
      <td class="num-col">${escapeHtml(formatDisplayMoney(settlement.totalAmount, currency))}</td>
      <td class="num-col net-zero">${escapeHtml(formatDisplayMoney(settlement.netSum, currency))}</td>
      <td>${settlement.netSumMinor === 0 ? '平衡 ✓' : '異常'}</td>
    </tr>
  `;

  dom.transferList.innerHTML = '';
  if (settlement.transfers.length === 0) {
    dom.transferEmptyState.classList.remove('hidden');
  } else {
    dom.transferEmptyState.classList.add('hidden');
    settlement.transfers.forEach((t, idx) => {
      const li = document.createElement('li');
      li.className = 'transfer-item';
      li.innerHTML = `
        <div class="transfer-flow">
          <span class="transfer-step-num">${idx + 1}</span>
          <span>${escapeHtml(t.fromName)}</span>
          <span class="transfer-arrow" aria-hidden="true">➔</span>
          <span>${escapeHtml(t.toName)}</span>
        </div>
        <div class="transfer-amount">應付 ${escapeHtml(formatDisplayMoney(t.amount, currency))}</div>
      `;
      dom.transferList.appendChild(li);
    });
  }

  latestSettlementText = buildSettlementSummaryText(trip, settlement, {
    displayMode: fxState.displayMode,
    rateToTwd: fxState.rateToTwd,
  });
  dom.settlementTextPreview.textContent = latestSettlementText;
}

/* =========================================================
   畫面渲染：分頁 4（信用卡回饋、最佳比較與 Chart.js 圖表）
   ========================================================= */

function renderCardComparison(trip) {
  if (!trip || trip.cards.length === 0) {
    dom.compareEmptyState.textContent = '請先在左側新增至少 1 張信用卡，再輸入預計金額即可立即比較最划算卡片。';
    dom.compareEmptyState.classList.remove('hidden');
    dom.compareTableWrap.classList.add('hidden');
    dom.compareBestBanner.classList.add('hidden');
    return;
  }

  const amount = Number(dom.compareAmountInput.value);
  if (!Number.isFinite(amount) || amount <= 0) {
    dom.compareEmptyState.textContent = '請輸入大於 0 的預計消費金額以試算各卡淨回饋。';
    dom.compareEmptyState.classList.remove('hidden');
    dom.compareTableWrap.classList.add('hidden');
    dom.compareBestBanner.classList.add('hidden');
    return;
  }

  const rows = compareCardsForAmount(amount, trip.cards, trip.currency);
  dom.compareEmptyState.classList.add('hidden');
  dom.compareTableWrap.classList.remove('hidden');
  dom.compareBestBanner.classList.remove('hidden');

  const bestRows = rows.filter((r) => r.isBest);
  const bestNames = bestRows.map((r) => `「${r.card.name}」`).join('、');
  const topNet = bestRows[0].netReward;

  if (topNet > 0) {
    dom.compareBestBanner.classList.remove('is-warning');
    dom.compareBestBanner.textContent = `🏆 刷 ${formatDisplayMoney(amount, trip.currency)} 最划算推薦：${bestNames}，預估淨回饋 ${formatDisplayMoney(topNet, trip.currency, { showSign: true })}（實拿淨回饋率 ${bestRows[0].effectiveNetRate}%）`;
  } else if (topNet === 0) {
    dom.compareBestBanner.classList.add('is-warning');
    dom.compareBestBanner.textContent = `⚖️ 刷 ${formatDisplayMoney(amount, trip.currency)} 最高為 ${bestNames}（淨回饋 ${formatDisplayMoney(0, trip.currency)}，剛好打平海外手續費）。`;
  } else {
    dom.compareBestBanner.classList.add('is-warning');
    dom.compareBestBanner.textContent = `⚠️ 刷 ${formatDisplayMoney(amount, trip.currency)} 扣除手續費後目前各卡皆為負回饋（損失最少為 ${bestNames}：${formatDisplayMoney(topNet, trip.currency)}），建議考慮現金或其他高回饋卡。`;
  }

  dom.compareTableBody.innerHTML = rows
    .map((row) => {
      const netClass =
        row.netReward > 0 ? 'net-positive' : row.netReward < 0 ? 'net-negative' : 'net-zero';
      const capTag = row.isCapped ? '<span class="cap-tag">觸及上限</span>' : '';
      const bestBadge = row.isBest ? '<span class="best-card-badge">🏆 最划算</span>' : '';

      return `
        <tr class="${row.isBest ? 'compare-row-best' : ''}">
          <td>
            <div><strong>${escapeHtml(row.card.name)}</strong>${bestBadge}</div>
            <div class="test-detail-note">回饋 ${row.card.rewardRate}% ／ 手續費 ${row.card.feeRate}% ${capTag}</div>
          </td>
          <td class="num-col">${escapeHtml(formatDisplayMoney(row.reward, trip.currency))}</td>
          <td class="num-col">-${escapeHtml(formatDisplayMoney(row.fee, trip.currency))}</td>
          <td class="num-col ${netClass}">
            ${escapeHtml(formatDisplayMoney(row.netReward, trip.currency, { showSign: true }))}
            <div class="test-detail-note">${row.effectiveNetRate >= 0 ? '+' : ''}${row.effectiveNetRate}%</div>
          </td>
        </tr>
      `;
    })
    .join('');
}

function renderChartsForTrip(trip, settlement) {
  const displayCurrency = getEffectiveDisplayCurrency(trip.currency);
  const currencyMeta = getCurrencyMeta(displayCurrency);
  dom.chartsSectionDesc.textContent = `目前圖表計價幣別：${currencyMeta.code}（${currencyMeta.name}），隨記帳變動與上方匯率切換即時更新。`;

  renderAnalyticsCharts({
    trip,
    settlement,
    displayCurrency,
    displayMode: fxState.displayMode,
    rateToTwd: fxState.rateToTwd,
    categoryCanvas: dom.categoryPieChart,
    memberCanvas: dom.memberBarChart,
    categoryEmptyEl: dom.categoryChartEmpty,
    memberEmptyEl: dom.memberChartEmpty,
    offlineNoticeEl: dom.chartsOfflineNotice,
  });
}

function renderAnalyticsSection(trip, settlement = null) {
  if (!trip) {
    dom.analyticsPrereqEmpty.classList.remove('hidden');
    dom.analyticsWorkspace.classList.add('hidden');
    destroyCharts();
    return;
  }

  dom.analyticsPrereqEmpty.classList.add('hidden');
  dom.analyticsWorkspace.classList.remove('hidden');

  const meta = getCurrencyMeta(trip.currency);
  dom.cardCapCurrencyLabel.textContent = meta.code;
  dom.compareCurrencyLabel.textContent = meta.code;

  const cardSummary = calculateTripCardSummary(trip.cards, trip.expenses, trip.currency);

  dom.cardKpiSpend.textContent = formatDisplayMoney(cardSummary.totalCardSpend, trip.currency);
  dom.cardKpiTxCount.textContent = `共 ${cardSummary.cardTxCount} 筆刷卡交易`;
  dom.cardKpiReward.textContent = formatDisplayMoney(cardSummary.totalReward, trip.currency);
  dom.cardKpiFee.textContent =
    cardSummary.totalFee > 0
      ? `-${formatDisplayMoney(cardSummary.totalFee, trip.currency)}`
      : formatDisplayMoney(0, trip.currency);

  dom.cardKpiNet.textContent = formatDisplayMoney(cardSummary.totalNetReward, trip.currency, {
    showSign: true,
  });
  dom.cardKpiNet.className = `kpi-value ${
    cardSummary.totalNetReward > 0
      ? 'net-positive'
      : cardSummary.totalNetReward < 0
        ? 'net-negative'
        : ''
  }`;

  dom.cardCountBadge.textContent = String(trip.cards.length);
  dom.cardList.innerHTML = '';

  if (trip.cards.length === 0) {
    dom.cardEmptyState.classList.remove('hidden');
  } else {
    dom.cardEmptyState.classList.add('hidden');

    cardSummary.perCard.forEach(({ card, txCount, totalSpend, totalNetReward, reachedCap }) => {
      const li = document.createElement('li');
      li.className = `credit-card-item${card.id === editingCardId ? ' is-editing' : ''}`;

      const capLabel = card.rewardCap
        ? `上限 ${formatDisplayMoney(card.rewardCap, trip.currency)}`
        : '無上限';
      const netClass =
        totalNetReward > 0 ? 'net-positive' : totalNetReward < 0 ? 'net-negative' : 'net-zero';

      li.innerHTML = `
        <div class="credit-card-top">
          <div>
            <div class="credit-card-name">💳 ${escapeHtml(card.name)}</div>
            <div class="credit-card-rates">
              <span>回饋 ${card.rewardRate}%</span>
              <span>手續費 ${card.feeRate}%</span>
              <span>${escapeHtml(capLabel)}</span>
            </div>
          </div>
          <div class="member-actions">
            <button type="button" class="btn btn-secondary btn-sm" data-action="edit-card" data-id="${escapeHtml(card.id)}">
              編輯
            </button>
            <button type="button" class="btn btn-danger-outline btn-sm" data-action="delete-card" data-id="${escapeHtml(card.id)}">
              刪除
            </button>
          </div>
        </div>
        <div class="credit-card-stats">
          <span>本趟刷卡：${txCount} 筆（${escapeHtml(formatDisplayMoney(totalSpend, trip.currency))}）</span>
          <span>累計淨回饋：<strong class="${netClass}">${escapeHtml(formatDisplayMoney(totalNetReward, trip.currency, { showSign: true }))}</strong></span>
          ${reachedCap ? '<span class="cap-tag">已達回饋上限</span>' : ''}
        </div>
      `;

      dom.cardList.appendChild(li);
    });
  }

  renderCardComparison(trip);

  if (activeTab === 'cards-analytics') {
    const computedSettlement =
      settlement || calculateTripSettlement(trip.members, trip.expenses, trip.currency);
    renderChartsForTrip(trip, computedSettlement);
  }
}

/* =========================================================
   分頁 5：自動化驗收測試與範例匯入（已登入時一併存入雲端）
   ========================================================= */

function handleRunAcceptanceTests() {
  const report = runAcceptanceTests();
  const timeText = new Date().toLocaleTimeString('zh-TW', { hour12: false });

  dom.testSummaryBanner.className = `test-summary-banner ${
    report.allPassed ? 'is-pass' : 'is-fail'
  }`;
  dom.testSummaryBanner.textContent = report.allPassed
    ? `全部通過！${report.passed} / ${report.total} 項自動化驗收測試 PASS（執行時間：${timeText}）`
    : `共有 ${report.failed} 項測試未通過（通過 ${report.passed} / ${report.total}，執行時間：${timeText}）`;

  dom.testResultsBody.innerHTML = report.results
    .map(
      (item) => `
      <tr>
        <td><strong>${escapeHtml(item.id)}</strong></td>
        <td>
          <div><strong>${escapeHtml(item.title)}</strong></div>
          ${item.detail ? `<div class="test-detail-note">${escapeHtml(item.detail)}</div>` : ''}
        </td>
        <td>${escapeHtml(item.expected)}</td>
        <td>${escapeHtml(item.actual)}</td>
        <td style="text-align: center;">
          <span class="test-badge ${item.passed ? 'is-pass' : 'is-fail'}">
            ${item.passed ? 'PASS' : 'FAIL'}
          </span>
        </td>
      </tr>
    `
    )
    .join('');

  showToast(
    report.allPassed ? '自動化驗收測試全部通過（PASS）！' : '部分驗收測試未通過，請檢查明細。',
    report.allPassed ? 'success' : 'error'
  );
}

async function handleImportSampleTrip(targetTab = 'settlement') {
  const sampleData = buildTokyoSampleTripData();
  const ownerInfo = authState.user
    ? { uid: authState.user.uid, email: authState.user.email }
    : null;
  const created = importSampleTrip(state, sampleData, ownerInfo);

  resetMemberForm();
  resetExpenseForm();
  resetCardForm();
  resetExpenseFilters();
  syncExchangeRateForTrip(created);
  renderAll();
  if (targetTab) {
    switchTab(targetTab);
  }

  if (isCloudMode()) {
    const synced = await syncTripToCloud(created);
    if (synced) {
      showToast(
        `已匯入「${created.name}」並同步至雲端（已授權 ${created.allowedEmails.join('、')}）`,
        'success'
      );
    }
  } else {
    showToast(`已匯入範例旅程「${created.name}」（5 位成員、5 筆支出）`, 'success');
  }
}

/* =========================================================
   統一渲染入口
   ========================================================= */

function renderAll() {
  renderAuthAndCloudStatus();
  renderHeaderTripSelect();

  const activeTrip = getActiveTrip(state);
  renderFxBar(activeTrip);

  if (!activeTrip) {
    dom.emptyTripState.classList.remove('hidden');
    dom.activeTripWorkspace.classList.add('hidden');
    renderExpenseSection(null);
    renderSettlementSection(null, null);
    renderAnalyticsSection(null, null);
    return;
  }

  dom.emptyTripState.classList.add('hidden');
  dom.activeTripWorkspace.classList.remove('hidden');
  renderActiveTripSummary(activeTrip);
  renderMemberList();
  renderAllTripsList();

  const settlement = calculateTripSettlement(
    activeTrip.members,
    activeTrip.expenses,
    activeTrip.currency
  );

  renderExpenseSection(activeTrip);
  renderSettlementSection(activeTrip, settlement);
  renderAnalyticsSection(activeTrip, settlement);
}

/* =========================================================
   事件綁定
   ========================================================= */

function bindEvents() {
  // 第 5 步：淺色／深色主題切換
  dom.themeToggleBtn.addEventListener('click', () => {
    const nextTheme = getCurrentTheme() === 'dark' ? 'light' : 'dark';
    applyTheme(nextTheme, { persist: true, rerenderCharts: true });
    showToast(nextTheme === 'dark' ? '已切換為深色主題' : '已切換為淺色主題');
  });

  // 第 4 步：Google 登入／登出／手動同步／匯入本機旅程
  dom.googleLoginBtn.addEventListener('click', async () => {
    if (!authState.configured) {
      showToast(
        '目前為本機模式：請先在 js/firebase-config.js 填入 Firebase 設定後即可使用 Google 登入。',
        'error'
      );
      return;
    }

    dom.googleLoginBtn.disabled = true;
    try {
      const user = await signInWithGoogle();
      showToast(`歡迎回來，${user.displayName}！已切換為雲端同步模式。`, 'success');
    } catch (err) {
      showToast(translateFirebaseError(err), 'error');
    } finally {
      dom.googleLoginBtn.disabled = false;
    }
  });

  dom.googleLogoutBtn.addEventListener('click', async () => {
    try {
      await signOutFromGoogle();
      showToast('已登出 Google 帳號，並切回本機模式。');
    } catch (err) {
      showToast(`登出失敗：${translateFirebaseError(err)}`, 'error');
    }
  });

  dom.syncCloudBtn.addEventListener('click', () => {
    loadCloudTripsForCurrentUser({ showFeedback: true });
  });

  dom.migrateLocalTripsBtn.addEventListener('click', handleMigrateLocalTripsToCloud);
  dom.dismissLocalMigrationBtn.addEventListener('click', () => {
    authState.migrationDismissed = true;
    renderAuthAndCloudStatus();
  });

  // 大頭貼圖片載入失敗時自動改用首字圓形頭像
  dom.userAvatarImg.addEventListener('error', () => {
    dom.userAvatarImg.classList.add('hidden');
    dom.userAvatarFallback.classList.remove('hidden');
  });

  // 分頁切換
  dom.navTabs.forEach((btn) => {
    btn.addEventListener('click', () => {
      switchTab(btn.dataset.tab);
    });
  });

  // 匯率列互動（第 3 步）
  dom.toggleCurrencyDisplayBtn.addEventListener('click', () => {
    const trip = getActiveTrip(state);
    if (!trip || trip.currency === 'TWD') return;
    fxState.displayMode = fxState.displayMode === 'TWD' ? 'BASE' : 'TWD';
    renderAll();
    const label =
      fxState.displayMode === 'TWD'
        ? '新台幣 (TWD)'
        : `${getCurrencyMeta(trip.currency).name} (${trip.currency})`;
    showToast(`已切換顯示幣別為：${label}`);
  });

  dom.refreshFxBtn.addEventListener('click', () => {
    const trip = getActiveTrip(state);
    if (trip) syncExchangeRateForTrip(trip, { forceRefresh: true });
  });

  dom.toggleManualFxBtn.addEventListener('click', () => {
    fxState.manualPanelOpen = !fxState.manualPanelOpen;
    renderFxBar(getActiveTrip(state));
    if (fxState.manualPanelOpen) {
      dom.manualFxInput.focus();
    }
  });

  dom.manualFxForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const val = Number(dom.manualFxInput.value);
    if (!Number.isFinite(val) || val <= 0) {
      showToast('請輸入大於 0 的有效匯率數值。', 'error');
      dom.manualFxInput.focus();
      return;
    }
    fxState.rateToTwd = val;
    fxState.source = 'manual';
    fxState.error = '';
    fxState.updatedAt = '';
    renderAll();
    showToast(`已套用手動匯率：1 ${fxState.baseCurrency} = ${val.toFixed(4)} TWD`, 'success');
  });

  // 頂部下拉切換旅程
  dom.headerTripSelect.addEventListener('change', (event) => {
    const tripId = event.target.value;
    if (tripId && setActiveTrip(state, tripId)) {
      resetMemberForm();
      resetExpenseForm();
      resetCardForm();
      resetExpenseFilters();
      const current = getActiveTrip(state);
      syncExchangeRateForTrip(current);
      renderAll();
      if (current) showToast(`已切換至旅程「${current.name}」`);
    }
  });

  // 開啟建立旅程彈窗
  [dom.openNewTripBtn, dom.emptyCreateTripBtn, dom.listCreateTripBtn].forEach((btn) => {
    btn.addEventListener('click', () => openTripModal(null));
  });

  // 編輯目前旅程
  dom.editCurrentTripBtn.addEventListener('click', () => {
    const trip = getActiveTrip(state);
    if (trip) openTripModal(trip);
  });

  // 刪除目前旅程
  dom.deleteCurrentTripBtn.addEventListener('click', async () => {
    const trip = getActiveTrip(state);
    if (!trip) return;

    if (isCloudMode() && trip.ownerUid && trip.ownerUid !== authState.user?.uid) {
      showToast('僅旅程建立者可刪除整趟雲端旅程。', 'error');
      return;
    }

    const confirmed = window.confirm(
      `確定要刪除旅程「${trip.name}」嗎？該旅程內的成員、支出與信用卡資料也會一併移除且無法復原。`
    );
    if (!confirmed) return;

    const deletedName = trip.name;
    const deletedId = trip.id;

    if (isCloudMode()) {
      authState.syncing = true;
      renderAuthAndCloudStatus();
      try {
        await deleteTripFromFirestore(deletedId);
      } catch (err) {
        authState.syncing = false;
        renderAuthAndCloudStatus();
        showToast(`雲端刪除失敗：${translateFirebaseError(err)}`, 'error');
        return;
      }
      authState.syncing = false;
    }

    deleteTrip(state, deletedId);
    resetMemberForm();
    resetExpenseForm();
    resetCardForm();
    resetExpenseFilters();
    syncExchangeRateForTrip(getActiveTrip(state));
    renderAll();
    showToast(`已刪除旅程「${deletedName}」`);
  });

  // 關閉旅程彈窗
  dom.closeTripModalBtn.addEventListener('click', closeTripModal);
  dom.cancelTripModalBtn.addEventListener('click', closeTripModal);
  dom.tripModal.addEventListener('click', (event) => {
    if (event.target === dom.tripModal) {
      closeTripModal();
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !dom.tripModal.classList.contains('hidden')) {
      closeTripModal();
    }
  });

  // 旅程表單送出
  dom.tripForm.addEventListener('submit', handleTripFormSubmit);

  // 成員表單送出與取消編輯
  dom.memberForm.addEventListener('submit', handleMemberFormSubmit);
  dom.cancelMemberEditBtn.addEventListener('click', () => {
    resetMemberForm();
    renderMemberList();
  });

  // 成員列表編輯／刪除事件委派
  dom.memberList.addEventListener('click', async (event) => {
    const targetBtn = event.target.closest('button[data-action]');
    if (!targetBtn) return;

    const activeTrip = getActiveTrip(state);
    if (!activeTrip) return;

    const action = targetBtn.dataset.action;
    const memberId = targetBtn.dataset.id;
    const member = activeTrip.members.find((m) => m.id === memberId);
    if (!member) return;

    if (action === 'edit-member') {
      startEditMember(member);
      return;
    }

    if (action === 'delete-member') {
      if (isMemberUsedInExpenses(activeTrip, memberId)) {
        showToast(
          `無法移除「${member.name}」：該成員已有相關支出紀錄，請先修改或刪除相關支出。`,
          'error'
        );
        return;
      }

      const confirmed = window.confirm(`確定要移除成員「${member.name}」嗎？`);
      if (!confirmed) return;

      if (editingMemberId === memberId) {
        resetMemberForm();
      }
      deleteMember(state, activeTrip.id, memberId);
      renderAll();
      showToast(`已移除成員「${member.name}」`);

      if (isCloudMode()) {
        await syncTripToCloud(activeTrip);
      }
    }
  });

  // 所有旅程卡片切換
  dom.tripListGrid.addEventListener('click', (event) => {
    const card = event.target.closest('.trip-card[data-trip-id]');
    if (!card) return;

    const tripId = card.dataset.tripId;
    if (tripId && tripId !== state.activeTripId && setActiveTrip(state, tripId)) {
      resetMemberForm();
      resetExpenseForm();
      resetCardForm();
      resetExpenseFilters();
      const current = getActiveTrip(state);
      syncExchangeRateForTrip(current);
      renderAll();
      if (current) showToast(`已切換至旅程「${current.name}」`);
    }
  });

  // 記帳表單：分攤對象全選／清除、金額與付款方式即時試算
  dom.selectAllParticipantsBtn.addEventListener('click', () => {
    dom.expenseParticipantsList.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
      cb.checked = true;
    });
    syncParticipantCheckboxStyles();
    updateExpenseSplitPreview();
  });

  dom.clearParticipantsBtn.addEventListener('click', () => {
    dom.expenseParticipantsList.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
      cb.checked = false;
    });
    syncParticipantCheckboxStyles();
    updateExpenseSplitPreview();
  });

  dom.expenseParticipantsList.addEventListener('change', () => {
    syncParticipantCheckboxStyles();
    updateExpenseSplitPreview();
  });

  dom.expenseAmountInput.addEventListener('input', () => {
    updateExpenseSplitPreview();
    updateExpenseCardPreview();
  });

  dom.expensePaymentSelect.addEventListener('change', updateExpenseCardPreview);

  // 記帳表單送出與取消編輯
  dom.expenseForm.addEventListener('submit', handleExpenseFormSubmit);
  dom.cancelExpenseEditBtn.addEventListener('click', () => {
    resetExpenseForm();
    const trip = getActiveTrip(state);
    if (trip) renderExpenseList(trip);
  });

  // 支出搜尋與篩選（第 3 步）
  dom.expenseSearchInput.addEventListener('input', (event) => {
    filterState.keyword = event.target.value;
    const trip = getActiveTrip(state);
    if (trip) renderExpenseList(trip);
  });

  dom.expenseFilterPayer.addEventListener('change', (event) => {
    filterState.payerId = event.target.value;
    const trip = getActiveTrip(state);
    if (trip) renderExpenseList(trip);
  });

  dom.expenseFilterCategory.addEventListener('change', (event) => {
    filterState.category = event.target.value;
    const trip = getActiveTrip(state);
    if (trip) renderExpenseList(trip);
  });

  dom.resetExpenseFiltersBtn.addEventListener('click', () => {
    resetExpenseFilters();
    const trip = getActiveTrip(state);
    if (trip) renderExpenseList(trip);
  });

  // 匯出 CSV（含 UTF-8 BOM）
  dom.exportCsvBtn.addEventListener('click', () => {
    const trip = getActiveTrip(state);
    if (!trip) return;
    const targets = filterExpenses(trip.expenses, filterState);
    if (targets.length === 0) {
      showToast('目前沒有可匯出的支出資料。', 'error');
      return;
    }
    const filename = downloadExpensesCsv(trip, targets, fxState.rateToTwd);
    showToast(`已匯出 ${targets.length} 筆支出至 ${filename}`, 'success');
  });

  // 支出明細列表編輯／刪除事件委派
  dom.expenseList.addEventListener('click', async (event) => {
    const targetBtn = event.target.closest('button[data-action]');
    if (!targetBtn) return;

    const activeTrip = getActiveTrip(state);
    if (!activeTrip) return;

    const action = targetBtn.dataset.action;
    const expenseId = targetBtn.dataset.id;
    const expense = activeTrip.expenses.find((e) => e.id === expenseId);
    if (!expense) return;

    if (action === 'edit-expense') {
      startEditExpense(expense);
      return;
    }

    if (action === 'delete-expense') {
      const confirmed = window.confirm(
        `確定要刪除支出「${expense.title}」（${formatDisplayMoney(expense.amount, activeTrip.currency)}）嗎？`
      );
      if (!confirmed) return;

      if (editingExpenseId === expenseId) {
        resetExpenseForm();
      }
      deleteExpense(state, activeTrip.id, expenseId);
      renderAll();
      showToast(`已刪除支出「${expense.title}」`);

      if (isCloudMode()) {
        await syncTripToCloud(activeTrip);
      }
    }
  });

  // 一鍵複製結算明細
  dom.copySettlementBtn.addEventListener('click', async () => {
    if (!latestSettlementText) {
      showToast('目前沒有可複製的結算明細。', 'error');
      return;
    }
    const ok = await copyTextToClipboard(latestSettlementText);
    if (ok) {
      showToast('已複製結算明細，可直接貼到群組！', 'success');
    } else {
      showToast('複製失敗，請展開下方預覽手動複製文字。', 'error');
    }
  });

  // 信用卡管理表單與列表（第 3 步）
  dom.cardForm.addEventListener('submit', handleCardFormSubmit);
  dom.cancelCardEditBtn.addEventListener('click', () => {
    resetCardForm();
    renderAnalyticsSection(getActiveTrip(state));
  });

  dom.cardList.addEventListener('click', async (event) => {
    const targetBtn = event.target.closest('button[data-action]');
    if (!targetBtn) return;

    const activeTrip = getActiveTrip(state);
    if (!activeTrip) return;

    const action = targetBtn.dataset.action;
    const cardId = targetBtn.dataset.id;
    const card = activeTrip.cards.find((c) => c.id === cardId);
    if (!card) return;

    if (action === 'edit-card') {
      startEditCard(card);
      return;
    }

    if (action === 'delete-card') {
      if (isCardUsedInExpenses(activeTrip, cardId)) {
        showToast(
          `無法刪除「${card.name}」：已有支出使用此卡刷卡，請先修改相關支出。`,
          'error'
        );
        return;
      }

      const confirmed = window.confirm(`確定要刪除信用卡「${card.name}」嗎？`);
      if (!confirmed) return;

      if (editingCardId === cardId) {
        resetCardForm();
      }
      deleteCard(state, activeTrip.id, cardId);
      renderAll();
      showToast(`已刪除信用卡「${card.name}」`);

      if (isCloudMode()) {
        await syncTripToCloud(activeTrip);
      }
    }
  });

  // 刷卡試算比較即時互動
  dom.compareAmountInput.addEventListener('input', () => {
    renderCardComparison(getActiveTrip(state));
  });

  dom.quickAmountBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      dom.compareAmountInput.value = btn.dataset.quickAmount;
      renderCardComparison(getActiveTrip(state));
    });
  });

  // 引導快捷按鈕
  dom.expensesGoMembersBtn.addEventListener('click', () => switchTab('trip-members'));
  dom.settlementGoMembersBtn.addEventListener('click', () => switchTab('trip-members'));
  dom.analyticsGoMembersBtn.addEventListener('click', () => switchTab('trip-members'));

  // 驗收測試與一鍵匯入範例資料
  dom.runTestsBtn.addEventListener('click', handleRunAcceptanceTests);
  dom.importSampleBtn.addEventListener('click', () => handleImportSampleTrip('settlement'));
  dom.emptyImportSampleBtn.addEventListener('click', () => handleImportSampleTrip('settlement'));
  dom.expensesImportSampleBtn.addEventListener('click', () => handleImportSampleTrip('expenses'));
  dom.settlementImportSampleBtn.addEventListener('click', () => handleImportSampleTrip('settlement'));
  dom.analyticsImportSampleBtn.addEventListener('click', () => handleImportSampleTrip('cards-analytics'));
}

// 初始化應用程式
updateThemeToggleButton();
bindEvents();
renderAll();
syncExchangeRateForTrip(getActiveTrip(state));
initAuthAndCloud();
