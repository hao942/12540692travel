/**
 * 核心計算模組（純邏輯，無 DOM 依賴）
 * 第 2 步：幣別精度與格式化、支出輸入防呆驗證、精準分攤與尾數分配、成員統計與淨額、最少轉帳次數演算法。
 * 第 3 步：信用卡海外回饋／手續費／上限／淨回饋計算、多卡試算比較與最佳推薦、支出搜尋與篩選。
 */

import { SUPPORTED_CURRENCIES } from './storage.js';

export const EXPENSE_CATEGORIES = ['交通', '餐飲', '購物', '門票', '住宿', '其他'];

/**
 * 取得幣別設定（預設 JPY）
 */
export function getCurrencyMeta(currency = 'JPY') {
  return SUPPORTED_CURRENCIES[currency] || SUPPORTED_CURRENCIES.JPY;
}

/**
 * 取得最小單位換算倍率（JPY/TWD 為 1；USD/EUR 為 100）
 */
export function getMinorFactor(currency = 'JPY') {
  const { decimals } = getCurrencyMeta(currency);
  return 10 ** decimals;
}

/**
 * 將金額轉為整數最小單位，避免浮點數誤差
 */
export function toMinorUnits(amount, currency = 'JPY') {
  const factor = getMinorFactor(currency);
  return Math.round(Number(amount) * factor);
}

/**
 * 將整數最小單位轉回標準數值
 */
export function fromMinorUnits(minorAmount, currency = 'JPY') {
  const factor = getMinorFactor(currency);
  return minorAmount / factor;
}

/**
 * 格式化金額顯示（例：116,500 円、NT$24,500、$12.34 USD）
 */
export function formatMoney(amount, currency = 'JPY', options = {}) {
  const { showSign = false, maxDecimals = null } = options;
  const meta = getCurrencyMeta(currency);
  const numeric = Number(amount) || 0;
  const minFrac = maxDecimals !== null ? 0 : meta.decimals;
  const maxFrac = maxDecimals !== null ? maxDecimals : meta.decimals;
  const absFormatted = Math.abs(numeric).toLocaleString('zh-TW', {
    minimumFractionDigits: minFrac,
    maximumFractionDigits: maxFrac,
  });

  let signPrefix = '';
  if (numeric < 0) {
    signPrefix = '-';
  } else if (showSign && numeric > 0) {
    signPrefix = '+';
  }

  if (meta.code === 'JPY') {
    return `${signPrefix}${absFormatted} ${meta.unit}`;
  }
  if (meta.code === 'TWD') {
    return `${signPrefix}${meta.symbol}${absFormatted}`;
  }
  return `${signPrefix}${meta.symbol}${absFormatted} ${meta.code}`;
}

/**
 * 驗證支出表單輸入，回傳 { valid: boolean, error?: string, normalizedAmount?: number }
 */
export function validateExpenseInput({
  date,
  title,
  category,
  payerId,
  amount,
  participantIds,
  currency = 'JPY',
  memberIds = [],
}) {
  const trimmedTitle = String(title ?? '').trim();
  if (!trimmedTitle) {
    return { valid: false, error: '請輸入支出項目名稱，例如「成田特快車票」。' };
  }

  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(String(date))) {
    return { valid: false, error: '請選擇有效的消費日期。' };
  }

  if (!EXPENSE_CATEGORIES.includes(category)) {
    return { valid: false, error: '請選擇有效的消費分類。' };
  }

  if (!payerId || (memberIds.length > 0 && !memberIds.includes(payerId))) {
    return { valid: false, error: '請選擇這筆支出的付款人。' };
  }

  const parsedAmount = Number(amount);
  if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
    return { valid: false, error: '消費金額必須大於 0，請重新輸入。' };
  }

  const meta = getCurrencyMeta(currency);
  if (meta.decimals === 0 && !Number.isInteger(parsedAmount)) {
    return {
      valid: false,
      error: `${meta.name}（${meta.code}）請輸入正整數金額，不可包含小數點。`,
    };
  }

  if (meta.decimals > 0) {
    const factor = getMinorFactor(currency);
    if (Math.abs(parsedAmount * factor - Math.round(parsedAmount * factor)) > 1e-6) {
      return {
        valid: false,
        error: `${meta.name}（${meta.code}）最多支援小數點後 ${meta.decimals} 位。`,
      };
    }
  }

  const uniqueParticipants = Array.isArray(participantIds)
    ? [...new Set(participantIds)].filter((id) => memberIds.length === 0 || memberIds.includes(id))
    : [];

  if (uniqueParticipants.length === 0) {
    return { valid: false, error: '請至少勾選 1 位分攤對象，才能進行分帳。' };
  }

  const normalizedAmount = fromMinorUnits(toMinorUnits(parsedAmount, currency), currency);
  return {
    valid: true,
    normalizedAmount,
    uniqueParticipants,
  };
}

/**
 * 精準分攤金額與尾數分配規則
 * 公式：
 *   每人基本分攤 = Math.floor(最小單位金額 / 分攤人數)
 *   餘數 R = 最小單位金額 % 分攤人數
 *   依分攤名單順序，前 R 位成員每人多加 1 個最小單位（日圓/台幣即 +1 元，美元/歐元即 +0.01）
 * 確保所有人分攤加總恆等於原始金額。
 */
export function splitAmountEvenly(amount, participantIds, currency = 'JPY') {
  if (!Array.isArray(participantIds) || participantIds.length === 0) {
    throw new Error('分攤對象至少需要 1 位成員');
  }

  const totalMinor = toMinorUnits(amount, currency);
  if (totalMinor <= 0) {
    throw new Error('分攤金額必須大於 0');
  }

  const count = participantIds.length;
  const baseMinor = Math.floor(totalMinor / count);
  const remainderUnits = totalMinor % count;

  const shares = participantIds.map((memberId, index) => {
    const minorAmount = baseMinor + (index < remainderUnits ? 1 : 0);
    return {
      memberId,
      minorAmount,
      amount: fromMinorUnits(minorAmount, currency),
    };
  });

  return {
    totalMinor,
    baseAmount: fromMinorUnits(baseMinor, currency),
    remainderUnits,
    shares,
  };
}

/**
 * 計算整趟旅程的成員統計與結算轉帳清單
 */
export function calculateTripSettlement(members, expenses, currency = 'JPY') {
  const memberOrderMap = new Map();
  const statsMap = new Map();

  members.forEach((member, index) => {
    memberOrderMap.set(member.id, index);
    statsMap.set(member.id, {
      memberId: member.id,
      name: member.name,
      paidMinor: 0,
      owedMinor: 0,
      netMinor: 0,
    });
  });

  let totalMinor = 0;
  const expenseBreakdowns = [];

  expenses.forEach((expense) => {
    const validParticipants = (expense.participantIds || []).filter((id) => statsMap.has(id));
    if (validParticipants.length === 0 || !statsMap.has(expense.payerId)) {
      return;
    }

    const splitResult = splitAmountEvenly(expense.amount, validParticipants, currency);
    totalMinor += splitResult.totalMinor;

    const payerStat = statsMap.get(expense.payerId);
    payerStat.paidMinor += splitResult.totalMinor;

    splitResult.shares.forEach((share) => {
      const targetStat = statsMap.get(share.memberId);
      if (targetStat) {
        targetStat.owedMinor += share.minorAmount;
      }
    });

    expenseBreakdowns.push({
      expenseId: expense.id,
      ...splitResult,
    });
  });

  const memberSummaries = members.map((member) => {
    const stat = statsMap.get(member.id);
    stat.netMinor = stat.paidMinor - stat.owedMinor;
    return {
      memberId: stat.memberId,
      name: stat.name,
      paidMinor: stat.paidMinor,
      owedMinor: stat.owedMinor,
      netMinor: stat.netMinor,
      paid: fromMinorUnits(stat.paidMinor, currency),
      owed: fromMinorUnits(stat.owedMinor, currency),
      net: fromMinorUnits(stat.netMinor, currency),
    };
  });

  const netSumMinor = memberSummaries.reduce((acc, item) => acc + item.netMinor, 0);
  const transfers = calculateMinTransfers(memberSummaries, currency, memberOrderMap);

  return {
    currency,
    totalMinor,
    totalAmount: fromMinorUnits(totalMinor, currency),
    netSumMinor,
    netSum: fromMinorUnits(netSumMinor, currency),
    memberSummaries,
    transfers,
    expenseBreakdowns,
  };
}

/**
 * 最少轉帳次數結算演算法（貪婪演算法）
 */
export function calculateMinTransfers(memberSummaries, currency = 'JPY', memberOrderMap = new Map()) {
  const creditors = [];
  const debtors = [];

  memberSummaries.forEach((item) => {
    if (item.netMinor > 0) {
      creditors.push({
        memberId: item.memberId,
        name: item.name,
        remainingMinor: item.netMinor,
        order: memberOrderMap.get(item.memberId) ?? 0,
      });
    } else if (item.netMinor < 0) {
      debtors.push({
        memberId: item.memberId,
        name: item.name,
        remainingMinor: Math.abs(item.netMinor),
        order: memberOrderMap.get(item.memberId) ?? 0,
      });
    }
  });

  const transfers = [];
  const sortByAmountDesc = (a, b) => {
    if (b.remainingMinor !== a.remainingMinor) {
      return b.remainingMinor - a.remainingMinor;
    }
    return a.order - b.order;
  };

  while (creditors.length > 0 && debtors.length > 0) {
    creditors.sort(sortByAmountDesc);
    debtors.sort(sortByAmountDesc);

    const topCreditor = creditors[0];
    const topDebtor = debtors[0];
    const transferMinor = Math.min(topCreditor.remainingMinor, topDebtor.remainingMinor);

    if (transferMinor > 0) {
      transfers.push({
        fromId: topDebtor.memberId,
        fromName: topDebtor.name,
        toId: topCreditor.memberId,
        toName: topCreditor.name,
        minorAmount: transferMinor,
        amount: fromMinorUnits(transferMinor, currency),
      });
    }

    topCreditor.remainingMinor -= transferMinor;
    topDebtor.remainingMinor -= transferMinor;

    if (topCreditor.remainingMinor === 0) {
      creditors.shift();
    }
    if (topDebtor.remainingMinor === 0) {
      debtors.shift();
    }
  }

  return transfers;
}

/* =========================================================
   第 3 步新增：信用卡海外回饋、比較推薦與支出篩選
   ========================================================= */

/**
 * 依幣別精度四捨五入（日圓／台幣取整數，美元／歐元取小數後 2 位）
 */
export function roundByCurrency(value, currency = 'JPY') {
  const factor = getMinorFactor(currency);
  return Math.round((Number(value) || 0) * factor) / factor;
}

/**
 * 驗證信用卡表單輸入
 */
export function validateCardInput({ name, rewardRate, feeRate, rewardCap }) {
  const trimmedName = String(name ?? '').trim();
  if (!trimmedName) {
    return { valid: false, error: '請輸入信用卡名稱，例如「玉山熊本熊卡」。' };
  }

  const parsedReward = Number(rewardRate);
  if (!Number.isFinite(parsedReward) || parsedReward < 0 || parsedReward > 100) {
    return { valid: false, error: '海外回饋率（%）須介於 0 到 100 之間。' };
  }

  const parsedFee = Number(feeRate);
  if (!Number.isFinite(parsedFee) || parsedFee < 0 || parsedFee > 100) {
    return { valid: false, error: '海外交易手續費（%）須介於 0 到 100 之間。' };
  }

  let parsedCap = null;
  if (rewardCap !== '' && rewardCap !== null && rewardCap !== undefined) {
    const capNum = Number(rewardCap);
    if (!Number.isFinite(capNum) || capNum <= 0) {
      return { valid: false, error: '回饋上限若要填寫必須大於 0，無上限請留空。' };
    }
    parsedCap = capNum;
  }

  return {
    valid: true,
    normalized: {
      name: trimmedName,
      rewardRate: parsedReward,
      feeRate: parsedFee,
      rewardCap: parsedCap,
    },
  };
}

/**
 * 計算單筆刷卡消費的回饋、海外手續費與淨回饋
 * 公式：
 *   計算回饋 = 金額 × 回饋率%
 *   實際回饋 = 若設有上限，取 min(計算回饋, 上限)
 *   手續費 = 金額 × 手續費率%
 *   淨回饋 = 實際回饋 - 手續費
 */
export function calculateCardRewardForAmount(amount, card, currency = 'JPY', remainingCap = null) {
  const spend = Number(amount) || 0;
  if (spend <= 0 || !card) {
    return {
      rawReward: 0,
      reward: 0,
      fee: 0,
      netReward: 0,
      isCapped: false,
    };
  }

  const rawReward = spend * ((Number(card.rewardRate) || 0) / 100);
  const effectiveCap =
    remainingCap !== null && remainingCap !== undefined
      ? Math.max(0, Number(remainingCap))
      : card.rewardCap !== null && card.rewardCap !== undefined && Number(card.rewardCap) > 0
        ? Number(card.rewardCap)
        : null;

  const isCapped = effectiveCap !== null && rawReward > effectiveCap + 1e-9;
  const actualRewardRaw = isCapped ? effectiveCap : rawReward;
  const feeRaw = spend * ((Number(card.feeRate) || 0) / 100);

  const reward = roundByCurrency(actualRewardRaw, currency);
  const fee = roundByCurrency(feeRaw, currency);
  const netReward = roundByCurrency(reward - fee, currency);

  return {
    rawReward: roundByCurrency(rawReward, currency),
    reward,
    fee,
    netReward,
    isCapped,
  };
}

/**
 * 統計整趟旅程各張信用卡與每筆刷卡交易的回饋、手續費與淨回饋（含旅程累計回饋上限控管）
 */
export function calculateTripCardSummary(cards = [], expenses = [], currency = 'JPY') {
  const cardMap = new Map(cards.map((c) => [c.id, c]));
  const remainingCapMap = new Map(
    cards.map((c) => [c.id, c.rewardCap && c.rewardCap > 0 ? Number(c.rewardCap) : null])
  );
  const perCardMap = new Map(
    cards.map((c) => [
      c.id,
      {
        card: c,
        txCount: 0,
        totalSpend: 0,
        totalReward: 0,
        totalFee: 0,
        totalNetReward: 0,
        reachedCap: false,
      },
    ])
  );

  const byExpenseId = new Map();
  let totalCardSpend = 0;
  let totalReward = 0;
  let totalFee = 0;
  let totalNetReward = 0;
  let cardTxCount = 0;

  // 依消費日期順序計算每筆刷卡，確保上限依時間序扣抵
  const sortedExpenses = [...expenses].sort((a, b) => a.date.localeCompare(b.date));

  sortedExpenses.forEach((exp) => {
    if (exp.paymentMethod !== 'card' || !exp.cardId || !cardMap.has(exp.cardId)) {
      return;
    }

    const card = cardMap.get(exp.cardId);
    const remainingCap = remainingCapMap.get(card.id);
    const calc = calculateCardRewardForAmount(exp.amount, card, currency, remainingCap);

    if (remainingCap !== null) {
      remainingCapMap.set(card.id, Math.max(0, remainingCap - calc.reward));
    }

    byExpenseId.set(exp.id, {
      cardId: card.id,
      cardName: card.name,
      ...calc,
    });

    const stat = perCardMap.get(card.id);
    stat.txCount += 1;
    stat.totalSpend = roundByCurrency(stat.totalSpend + Number(exp.amount || 0), currency);
    stat.totalReward = roundByCurrency(stat.totalReward + calc.reward, currency);
    stat.totalFee = roundByCurrency(stat.totalFee + calc.fee, currency);
    stat.totalNetReward = roundByCurrency(stat.totalNetReward + calc.netReward, currency);
    if (calc.isCapped) {
      stat.reachedCap = true;
    }

    cardTxCount += 1;
    totalCardSpend = roundByCurrency(totalCardSpend + Number(exp.amount || 0), currency);
    totalReward = roundByCurrency(totalReward + calc.reward, currency);
    totalFee = roundByCurrency(totalFee + calc.fee, currency);
    totalNetReward = roundByCurrency(totalNetReward + calc.netReward, currency);
  });

  return {
    cardTxCount,
    totalCardSpend,
    totalReward,
    totalFee,
    totalNetReward,
    perCard: [...perCardMap.values()],
    byExpenseId,
  };
}

/**
 * 刷卡試算比較：輸入預計消費金額，橫向比較所有已建立卡片並標示最划算的一張
 */
export function compareCardsForAmount(amount, cards = [], currency = 'JPY') {
  const spend = Number(amount);
  if (!Number.isFinite(spend) || spend <= 0 || !Array.isArray(cards) || cards.length === 0) {
    return [];
  }

  const rows = cards.map((card) => {
    const calc = calculateCardRewardForAmount(spend, card, currency);
    return {
      card,
      ...calc,
      effectiveNetRate: spend > 0 ? Number(((calc.netReward / spend) * 100).toFixed(2)) : 0,
      isBest: false,
    };
  });

  rows.sort((a, b) => {
    if (b.netReward !== a.netReward) return b.netReward - a.netReward;
    if (b.reward !== a.reward) return b.reward - a.reward;
    return a.fee - b.fee;
  });

  const bestNet = rows[0].netReward;
  rows.forEach((row, index) => {
    // 標示淨回饋最高的卡片（若有多張完全並列第一也一併標示）
    row.isBest = index === 0 || row.netReward === bestNet;
  });

  return rows;
}

/**
 * 依關鍵字、付款人、消費分類篩選支出明細
 */
export function filterExpenses(expenses = [], { keyword = '', payerId = '', category = '' } = {}) {
  const normalizedKeyword = String(keyword || '').trim().toLowerCase();

  return expenses.filter((exp) => {
    if (normalizedKeyword && !String(exp.title || '').toLowerCase().includes(normalizedKeyword)) {
      return false;
    }
    if (payerId && exp.payerId !== payerId) {
      return false;
    }
    if (category && exp.category !== category) {
      return false;
    }
    return true;
  });
}
