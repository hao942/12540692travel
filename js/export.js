/**
 * 匯出與文字複製工具模組
 * 第 2 步：產生文字版結算明細與一鍵複製至剪貼簿。
 * 第 3 步：結算文字同步支援 JPY / TWD 匯率換算顯示，並新增含 UTF-8 BOM 的支出明細 CSV 匯出。
 */

import { formatMoney, splitAmountEvenly, calculateTripCardSummary } from './calc.js';
import { convertToDisplayAmount } from './exchange.js';

/**
 * 產生適合直接貼到 LINE／群組的結算明細純文字
 */
export function buildSettlementSummaryText(trip, settlement, fxOptions = {}) {
  const baseCurrency = trip.currency;
  const displayMode = fxOptions.displayMode === 'TWD' && baseCurrency !== 'TWD' ? 'TWD' : 'BASE';
  const rateToTwd = Number(fxOptions.rateToTwd) || 1;
  const showCurrency = displayMode === 'TWD' ? 'TWD' : baseCurrency;

  const fmt = (val, options = {}) => {
    const converted = convertToDisplayAmount(val, baseCurrency, displayMode, rateToTwd);
    return formatMoney(converted, showCurrency, options);
  };

  const start = trip.startDate ? trip.startDate.replaceAll('-', '/') : '未設定';
  const end = trip.endDate ? trip.endDate.replaceAll('-', '/') : '未設定';

  const lines = [
    `【${trip.name}】分帳結算明細`,
    `旅程日期：${start} ～ ${end}`,
    `總花費：${fmt(settlement.totalAmount)}（共 ${trip.expenses.length} 筆支出、${trip.members.length} 位成員）`,
  ];

  if (displayMode === 'TWD') {
    lines.push(`換算基準：1 ${baseCurrency} ≈ ${rateToTwd} TWD（原幣總花費 ${formatMoney(settlement.totalAmount, baseCurrency)}）`);
  }

  lines.push('', '── 各成員統計 ──');

  settlement.memberSummaries.forEach((m) => {
    const statusText = m.netMinor > 0 ? '應收' : m.netMinor < 0 ? '應付' : '已結清';
    lines.push(
      `・${m.name}：實付 ${fmt(m.paid)}｜應分攤 ${fmt(m.owed)}｜淨額 ${fmt(m.net, { showSign: true })}（${statusText}）`
    );
  });

  lines.push('', '── 建議轉帳清單（最少轉帳次數）──');
  if (settlement.transfers.length === 0) {
    lines.push('・目前全體已結清，無需轉帳。');
  } else {
    settlement.transfers.forEach((t, idx) => {
      lines.push(`${idx + 1}. ${t.fromName} ➔ ${t.toName}：${fmt(t.amount)}`);
    });
  }

  return lines.join('\n');
}

/**
 * 複製文字至剪貼簿（優先使用 Clipboard API，失敗時自動改用隱藏 textarea fallback）
 */
export async function copyTextToClipboard(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // 某些非 HTTPS 本機環境可能拒絕 Clipboard API，轉用 fallback
    }
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    textarea.remove();
    return ok;
  } catch {
    return false;
  }
}

/**
 * 轉義 CSV 欄位並避免 Excel 公式注入
 */
function escapeCsvCell(value, isNumeric = false) {
  let str = value === null || value === undefined ? '' : String(value);
  if (!isNumeric && /^[=+\-@]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

/**
 * 產生支出明細 CSV 字串（開頭含 UTF-8 BOM \uFEFF，確保 Excel 開啟繁體中文無亂碼）
 */
export function buildExpensesCsv(trip, expensesToExport, rateToTwd = 1) {
  const memberNameMap = new Map(trip.members.map((m) => [m.id, m.name]));
  const cardSummary = calculateTripCardSummary(trip.cards, trip.expenses, trip.currency);

  const headers = [
    '日期',
    '項目名稱',
    '消費分類',
    '付款人',
    '付款方式',
    '原幣別',
    '原始金額',
    '折合台幣(TWD)',
    '分攤人數',
    '分攤明細',
    '刷卡回饋',
    '海外手續費',
    '刷卡淨回饋',
  ];

  const sorted = [...expensesToExport].sort((a, b) => a.date.localeCompare(b.date));
  const rows = [headers.map((h) => escapeCsvCell(h)).join(',')];

  sorted.forEach((exp) => {
    const payerName = memberNameMap.get(exp.payerId) || '未知成員';
    const validParticipants = (exp.participantIds || []).filter((id) => memberNameMap.has(id));
    const split =
      validParticipants.length > 0
        ? splitAmountEvenly(exp.amount, validParticipants, trip.currency)
        : null;

    const splitDetail = split
      ? split.shares
          .map((s) => `${memberNameMap.get(s.memberId) || '未知'}:${s.amount}`)
          .join(' / ')
      : '';

    const cardInfo = cardSummary.byExpenseId.get(exp.id);
    const paymentLabel = cardInfo ? `信用卡（${cardInfo.cardName}）` : '現金';
    const twdAmount = convertToDisplayAmount(exp.amount, trip.currency, 'TWD', rateToTwd);

    const row = [
      escapeCsvCell(exp.date),
      escapeCsvCell(exp.title),
      escapeCsvCell(exp.category),
      escapeCsvCell(payerName),
      escapeCsvCell(paymentLabel),
      escapeCsvCell(trip.currency),
      escapeCsvCell(exp.amount, true),
      escapeCsvCell(twdAmount, true),
      escapeCsvCell(validParticipants.length, true),
      escapeCsvCell(splitDetail),
      escapeCsvCell(cardInfo ? cardInfo.reward : 0, true),
      escapeCsvCell(cardInfo ? cardInfo.fee : 0, true),
      escapeCsvCell(cardInfo ? cardInfo.netReward : 0, true),
    ];

    rows.push(row.join(','));
  });

  // 加上 UTF-8 BOM（\uFEFF）避免 Excel 開啟中文亂碼
  return `\uFEFF${rows.join('\r\n')}`;
}

/**
 * 觸發瀏覽器下載支出明細 CSV 檔
 */
export function downloadExpensesCsv(trip, expensesToExport, rateToTwd = 1) {
  const csvContent = buildExpensesCsv(trip, expensesToExport, rateToTwd);
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const safeTripName = String(trip.name || '旅遊分帳').replace(/[\\/:*?"<>|]/g, '_');
  const today = new Date();
  const stamp = `${today.getFullYear()}${String(today.getMonth() + 1).padStart(2, '0')}${String(
    today.getDate()
  ).padStart(2, '0')}`;
  const filename = `旅遊分帳_${safeTripName}_${stamp}.csv`;

  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);

  return filename;
}
