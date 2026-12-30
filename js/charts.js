/**
 * 消費視覺化圖表模組（第 3 步建置，第 5 步加入深／淺色主題高對比配色同步）
 * 透過 CDN 載入的 Chart.js 繪製：
 *   1. 各消費分類佔比圓餅圖（Doughnut）
 *   2. 各成員實付 vs. 應分攤長條圖（Grouped Bar）
 */

import { EXPENSE_CATEGORIES, formatMoney } from './calc.js';
import { convertToDisplayAmount } from './exchange.js';

const CATEGORY_COLORS = {
  交通: '#3b82f6',
  餐飲: '#f97316',
  購物: '#ec4899',
  門票: '#8b5cf6',
  住宿: '#14b8a6',
  其他: '#64748b',
};

let categoryChartInstance = null;
let memberChartInstance = null;

/**
 * 取得目前深／淺色主題對應的圖表文字、格線與邊框配色
 */
function getChartThemePalette() {
  const isDark =
    typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark';

  if (isDark) {
    return {
      textColor: '#e2e8f0',
      tickColor: '#cbd5e1',
      gridColor: 'rgba(148, 163, 184, 0.22)',
      sliceBorderColor: '#1e293b',
      tooltipBg: '#0f172a',
      tooltipTitle: '#f8fafc',
      tooltipBody: '#e2e8f0',
      tooltipBorder: '#334155',
      paidBarColor: 'rgba(96, 165, 250, 0.9)',
      owedBarColor: 'rgba(45, 212, 191, 0.85)',
    };
  }

  return {
    textColor: '#334155',
    tickColor: '#475569',
    gridColor: 'rgba(148, 163, 184, 0.24)',
    sliceBorderColor: '#ffffff',
    tooltipBg: '#0f172a',
    tooltipTitle: '#ffffff',
    tooltipBody: '#f1f5f9',
    tooltipBorder: '#1e293b',
    paidBarColor: 'rgba(37, 99, 235, 0.85)',
    owedBarColor: 'rgba(15, 118, 110, 0.78)',
  };
}

/**
 * 檢查 Chart.js CDN 是否已載入
 */
export function isChartJsAvailable() {
  return typeof window !== 'undefined' && typeof window.Chart === 'function';
}

/**
 * 銷毀既有圖表實例
 */
export function destroyCharts() {
  if (categoryChartInstance) {
    categoryChartInstance.destroy();
    categoryChartInstance = null;
  }
  if (memberChartInstance) {
    memberChartInstance.destroy();
    memberChartInstance = null;
  }
}

/**
 * 依目前旅程支出與結算資料，渲染／更新兩張 Chart.js 圖表
 */
export function renderAnalyticsCharts({
  trip,
  settlement,
  displayCurrency,
  displayMode,
  rateToTwd,
  categoryCanvas,
  memberCanvas,
  categoryEmptyEl,
  memberEmptyEl,
  offlineNoticeEl,
}) {
  if (!isChartJsAvailable()) {
    destroyCharts();
    if (offlineNoticeEl) offlineNoticeEl.classList.remove('hidden');
    if (categoryCanvas) categoryCanvas.classList.add('hidden');
    if (memberCanvas) memberCanvas.classList.add('hidden');
    if (categoryEmptyEl) categoryEmptyEl.classList.add('hidden');
    if (memberEmptyEl) memberEmptyEl.classList.add('hidden');
    return;
  }

  if (offlineNoticeEl) offlineNoticeEl.classList.add('hidden');

  const palette = getChartThemePalette();
  const hasExpenses = Boolean(trip && trip.expenses && trip.expenses.length > 0);
  const hasMembers = Boolean(trip && trip.members && trip.members.length > 0);

  // 1. 各消費分類佔比圓餅圖
  if (!hasExpenses) {
    if (categoryChartInstance) {
      categoryChartInstance.destroy();
      categoryChartInstance = null;
    }
    categoryCanvas.classList.add('hidden');
    categoryEmptyEl.classList.remove('hidden');
  } else {
    categoryCanvas.classList.remove('hidden');
    categoryEmptyEl.classList.add('hidden');

    const totalsByCat = new Map(EXPENSE_CATEGORIES.map((c) => [c, 0]));
    trip.expenses.forEach((exp) => {
      const cat = totalsByCat.has(exp.category) ? exp.category : '其他';
      totalsByCat.set(cat, totalsByCat.get(cat) + Number(exp.amount || 0));
    });

    const activeEntries = [...totalsByCat.entries()].filter(([, amt]) => amt > 0);
    const labels = activeEntries.map(([cat]) => cat);
    const values = activeEntries.map(([, amt]) =>
      convertToDisplayAmount(amt, trip.currency, displayMode, rateToTwd)
    );
    const colors = activeEntries.map(([cat]) => CATEGORY_COLORS[cat] || '#64748b');
    const grandTotal = values.reduce((acc, v) => acc + v, 0);

    if (categoryChartInstance) {
      categoryChartInstance.destroy();
    }

    categoryChartInstance = new window.Chart(categoryCanvas, {
      type: 'doughnut',
      data: {
        labels,
        datasets: [
          {
            data: values,
            backgroundColor: colors,
            borderColor: palette.sliceBorderColor,
            borderWidth: 2,
            hoverOffset: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '56%',
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              color: palette.textColor,
              padding: 14,
              usePointStyle: true,
              font: { size: 12 },
            },
          },
          tooltip: {
            backgroundColor: palette.tooltipBg,
            titleColor: palette.tooltipTitle,
            bodyColor: palette.tooltipBody,
            borderColor: palette.tooltipBorder,
            borderWidth: 1,
            callbacks: {
              label(ctx) {
                const val = Number(ctx.raw || 0);
                const pct = grandTotal > 0 ? ((val / grandTotal) * 100).toFixed(1) : '0.0';
                return ` ${ctx.label}：${formatMoney(val, displayCurrency)}（${pct}%）`;
              },
            },
          },
        },
      },
    });
  }

  // 2. 各成員實付 vs. 應分攤長條圖
  if (!hasMembers || !hasExpenses || !settlement) {
    if (memberChartInstance) {
      memberChartInstance.destroy();
      memberChartInstance = null;
    }
    memberCanvas.classList.add('hidden');
    memberEmptyEl.classList.remove('hidden');
  } else {
    memberCanvas.classList.remove('hidden');
    memberEmptyEl.classList.add('hidden');

    const memberLabels = settlement.memberSummaries.map((m) => m.name);
    const paidValues = settlement.memberSummaries.map((m) =>
      convertToDisplayAmount(m.paid, trip.currency, displayMode, rateToTwd)
    );
    const owedValues = settlement.memberSummaries.map((m) =>
      convertToDisplayAmount(m.owed, trip.currency, displayMode, rateToTwd)
    );

    if (memberChartInstance) {
      memberChartInstance.destroy();
    }

    memberChartInstance = new window.Chart(memberCanvas, {
      type: 'bar',
      data: {
        labels: memberLabels,
        datasets: [
          {
            label: '實付金額（墊付）',
            data: paidValues,
            backgroundColor: palette.paidBarColor,
            borderRadius: 6,
            maxBarThickness: 36,
          },
          {
            label: '應分攤金額（應付）',
            data: owedValues,
            backgroundColor: palette.owedBarColor,
            borderRadius: 6,
            maxBarThickness: 36,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: {
            ticks: {
              color: palette.tickColor,
            },
            grid: { display: false },
          },
          y: {
            beginAtZero: true,
            ticks: {
              color: palette.tickColor,
              callback(value) {
                return Number(value).toLocaleString('zh-TW');
              },
            },
            grid: {
              color: palette.gridColor,
            },
          },
        },
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              color: palette.textColor,
              padding: 14,
              usePointStyle: true,
              font: { size: 12 },
            },
          },
          tooltip: {
            backgroundColor: palette.tooltipBg,
            titleColor: palette.tooltipTitle,
            bodyColor: palette.tooltipBody,
            borderColor: palette.tooltipBorder,
            borderWidth: 1,
            callbacks: {
              label(ctx) {
                return ` ${ctx.dataset.label}：${formatMoney(ctx.raw, displayCurrency)}`;
              },
            },
          },
        },
      },
    });
  }
}
