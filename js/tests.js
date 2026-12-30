/**
 * 內建自動化驗收測試與標準範例資料模組
 * 第 2 步：驗證核心分帳公式、尾數分配規則、PRD「日本東京跨年」5 筆測試資料與最少轉帳次數演算法（T1～T9）。
 * 第 3 步：補充驗證信用卡海外回饋／手續費／回饋上限與多卡最佳推薦公式（T10～T11）。
 */

import {
  splitAmountEvenly,
  calculateTripSettlement,
  validateExpenseInput,
  calculateCardRewardForAmount,
  compareCardsForAmount,
} from './calc.js';

/**
 * 產生 PRD 第 5 節「日本東京跨年」標準測試旅程資料
 */
export function buildTokyoSampleTripData() {
  const members = [
    { id: 'mem_me', name: '我自己', email: '' },
    { id: 'mem_weichi', name: 'Weichi', email: 'willy117@gmail.com' },
    { id: 'mem_chiikawa', name: '吉伊', email: '' },
    { id: 'mem_usagi', name: '兔兔', email: '' },
    { id: 'mem_hachiware', name: '小八', email: '' },
  ];

  const allFive = ['mem_me', 'mem_weichi', 'mem_chiikawa', 'mem_usagi', 'mem_hachiware'];

  const expenses = [
    {
      id: 'exp_1',
      date: '2026-12-26',
      title: '成田特快車票',
      category: '交通',
      payerId: 'mem_weichi',
      amount: 15700,
      paymentMethod: 'cash',
      cardId: null,
      participantIds: [...allFive],
    },
    {
      id: 'exp_2',
      date: '2026-12-28',
      title: '敘敘院燒肉',
      category: '餐飲',
      payerId: 'mem_usagi',
      amount: 35500,
      paymentMethod: 'cash',
      cardId: null,
      participantIds: [...allFive],
    },
    {
      id: 'exp_3',
      date: '2026-12-29',
      title: '富士山娃娃',
      category: '購物',
      payerId: 'mem_chiikawa',
      amount: 20500,
      paymentMethod: 'cash',
      cardId: null,
      participantIds: ['mem_me', 'mem_usagi', 'mem_chiikawa', 'mem_hachiware'],
    },
    {
      id: 'exp_4',
      date: '2026-12-31',
      title: '迪士尼樂園門票',
      category: '門票',
      payerId: 'mem_usagi',
      amount: 39800,
      paymentMethod: 'cash',
      cardId: null,
      participantIds: ['mem_usagi', 'mem_chiikawa', 'mem_me', 'mem_weichi'],
    },
    {
      id: 'exp_5',
      date: '2027-01-01',
      title: '開運御守',
      category: '其他',
      payerId: 'mem_me',
      amount: 5000,
      paymentMethod: 'cash',
      cardId: null,
      participantIds: ['mem_me', 'mem_weichi'],
    },
  ];

  return {
    name: '日本東京跨年',
    startDate: '2026-12-26',
    endDate: '2027-01-03',
    currency: 'JPY',
    members,
    expenses,
    cards: [],
  };
}

/**
 * 執行所有自動化驗收測試，回傳逐項測試結果陣列與彙總資訊
 */
export function runAcceptanceTests() {
  const results = [];

  function addTest(id, title, expected, actual, passed, detail = '') {
    results.push({ id, title, expected, actual, passed: Boolean(passed), detail });
  }

  // 測試 1：PRD 尾數規則範例（5 人平分 1,234 円）
  {
    const ids = ['A', 'B', 'C', 'D', 'E'];
    const split = splitAmountEvenly(1234, ids, 'JPY');
    const amounts = split.shares.map((s) => s.amount);
    const sum = amounts.reduce((acc, v) => acc + v, 0);
    const expectedAmounts = [247, 247, 247, 247, 246];
    const pass =
      JSON.stringify(amounts) === JSON.stringify(expectedAmounts) && sum === 1234;

    addTest(
      'T1',
      '尾數分配規則（1,234 円 ÷ 5 人）',
      '[247, 247, 247, 247, 246]，加總 = 1234',
      `${JSON.stringify(amounts)}，加總 = ${sum}`,
      pass,
      '前 4 位各 +1 円，絕不遺失或溢算 1 円'
    );
  }

  // 測試 2：極端尾數與非整除邊界（100÷3 與 5÷7）
  {
    const s1 = splitAmountEvenly(100, ['A', 'B', 'C'], 'JPY').shares.map((s) => s.amount);
    const s2 = splitAmountEvenly(5, ['1', '2', '3', '4', '5', '6', '7'], 'JPY').shares.map((s) => s.amount);
    const pass =
      JSON.stringify(s1) === JSON.stringify([34, 33, 33]) &&
      JSON.stringify(s2) === JSON.stringify([1, 1, 1, 1, 1, 0, 0]);

    addTest(
      'T2',
      '尾數邊界測試（100÷3、5÷7）',
      '[34, 33, 33] 與 [1, 1, 1, 1, 1, 0, 0]',
      `${JSON.stringify(s1)} 與 ${JSON.stringify(s2)}`,
      pass,
      '小金額或多人數時總和仍嚴格相等'
    );
  }

  // 測試 3：外幣小數精度（USD 10.00 ÷ 3 人）
  {
    const sUsd = splitAmountEvenly(10, ['A', 'B', 'C'], 'USD').shares.map((s) => s.amount);
    const sumUsd = Number(sUsd.reduce((acc, v) => acc + v, 0).toFixed(2));
    const pass =
      JSON.stringify(sUsd) === JSON.stringify([3.34, 3.33, 3.33]) && sumUsd === 10;

    addTest(
      'T3',
      '小數幣別尾數分配（10.00 USD ÷ 3 人）',
      '[3.34, 3.33, 3.33]，加總 = 10',
      `${JSON.stringify(sUsd)}，加總 = ${sumUsd}`,
      pass,
      '美元以 0.01 為最小單位分配餘數'
    );
  }

  // 測試 4：輸入防呆檢查（金額 <= 0、未勾選分攤人、日圓小數）
  {
    const memberIds = ['m1', 'm2'];
    const rZero = validateExpenseInput({
      date: '2026-12-26',
      title: '測試',
      category: '餐飲',
      payerId: 'm1',
      amount: 0,
      participantIds: ['m1'],
      currency: 'JPY',
      memberIds,
    });
    const rNeg = validateExpenseInput({
      date: '2026-12-26',
      title: '測試',
      category: '餐飲',
      payerId: 'm1',
      amount: -500,
      participantIds: ['m1'],
      currency: 'JPY',
      memberIds,
    });
    const rNoPart = validateExpenseInput({
      date: '2026-12-26',
      title: '測試',
      category: '餐飲',
      payerId: 'm1',
      amount: 500,
      participantIds: [],
      currency: 'JPY',
      memberIds,
    });
    const rDecimalJpy = validateExpenseInput({
      date: '2026-12-26',
      title: '測試',
      category: '餐飲',
      payerId: 'm1',
      amount: 123.5,
      participantIds: ['m1'],
      currency: 'JPY',
      memberIds,
    });

    const pass = !rZero.valid && !rNeg.valid && !rNoPart.valid && !rDecimalJpy.valid;
    addTest(
      'T4',
      '輸入防呆規則（金額 ≤ 0、空分攤人、日圓小數）',
      '4 種錯誤輸入全數被阻擋並回傳提示',
      pass ? '4 / 4 錯誤輸入皆正確阻擋' : '有錯誤輸入未被阻擋',
      pass
    );
  }

  // 測試 5～8：PRD 標準「日本東京跨年」5 筆測試資料完整驗收
  const sample = buildTokyoSampleTripData();
  const settlement = calculateTripSettlement(sample.members, sample.expenses, sample.currency);

  addTest(
    'T5',
    'PRD 範例：日本東京跨年總花費',
    '116,500 円',
    `${settlement.totalAmount.toLocaleString('zh-TW')} 円`,
    settlement.totalAmount === 116500
  );

  const expectedByMember = {
    我自己: { paid: 5000, owed: 27815, net: -22815 },
    Weichi: { paid: 15700, owed: 22690, net: -6990 },
    吉伊: { paid: 20500, owed: 25315, net: -4815 },
    兔兔: { paid: 75300, owed: 25315, net: 49985 },
    小八: { paid: 0, owed: 15365, net: -15365 },
  };

  const mismatches = [];
  settlement.memberSummaries.forEach((m) => {
    const exp = expectedByMember[m.name];
    if (!exp || m.paid !== exp.paid || m.owed !== exp.owed || m.net !== exp.net) {
      mismatches.push(`${m.name}(實際:${m.paid}/${m.owed}/${m.net})`);
    }
  });

  addTest(
    'T6',
    'PRD 範例：5 位成員實付／應分攤／淨額精準比對',
    '5 位成員數值全數吻合 PRD 預期表',
    mismatches.length === 0 ? '5 / 5 成員完全吻合' : `不符：${mismatches.join('、')}`,
    mismatches.length === 0
  );

  addTest(
    'T7',
    '全體淨額守恆檢查（淨額總和 === 0）',
    '0 円',
    `${settlement.netSum} 円`,
    settlement.netSumMinor === 0
  );

  const expectedTransfers = {
    我自己: 22815,
    小八: 15365,
    Weichi: 6990,
    吉伊: 4815,
  };
  const transferOk =
    settlement.transfers.length === 4 &&
    settlement.transfers.every(
      (t) => t.toName === '兔兔' && expectedTransfers[t.fromName] === t.amount
    );
  const transferText = settlement.transfers
    .map((t) => `${t.fromName}→${t.toName} ${t.amount.toLocaleString('zh-TW')}`)
    .join('；');

  addTest(
    'T8',
    'PRD 範例：最少轉帳次數結算結果',
    '4 筆轉帳全付給兔兔（22,815 / 15,365 / 6,990 / 4,815）',
    transferText,
    transferOk
  );

  // 測試 9：多應收多應付貪婪演算法測試
  {
    const members4 = [
      { id: 'a', name: '甲' },
      { id: 'b', name: '乙' },
      { id: 'c', name: '丙' },
      { id: 'd', name: '丁' },
    ];
    const exps4 = [
      { id: 'e1', amount: 4000, payerId: 'a', participantIds: ['a', 'b', 'c', 'd'] },
      { id: 'e2', amount: 2000, payerId: 'b', participantIds: ['a', 'b', 'c', 'd'] },
    ];
    const res4 = calculateTripSettlement(members4, exps4, 'JPY');
    const balanceAfter = new Map(res4.memberSummaries.map((m) => [m.memberId, m.netMinor]));
    res4.transfers.forEach((t) => {
      balanceAfter.set(t.fromId, balanceAfter.get(t.fromId) + t.minorAmount);
      balanceAfter.set(t.toId, balanceAfter.get(t.toId) - t.minorAmount);
    });
    const allZero = [...balanceAfter.values()].every((v) => v === 0);
    const pass = res4.transfers.length === 3 && allZero;

    addTest(
      'T9',
      '多應收／多應付最少轉帳次數演算法',
      '3 筆轉帳內完成結算且全體餘額歸零',
      `${res4.transfers.length} 筆轉帳，歸零檢查：${allZero ? '通過' : '失敗'}`,
      pass
    );
  }

  // 測試 10（第 3 步）：信用卡回饋、海外手續費與回饋上限截斷
  {
    const cardWithCap = { id: 'c1', name: '高回饋上限卡', rewardRate: 5, feeRate: 1.5, rewardCap: 500 };
    // 刷 20,000 円：原回饋 1,000 → 受上限截斷為 500；手續費 300；淨回饋 200
    const res = calculateCardRewardForAmount(20000, cardWithCap, 'JPY');
    const pass = res.reward === 500 && res.fee === 300 && res.netReward === 200 && res.isCapped;

    addTest(
      'T10',
      '信用卡淨回饋與上限截斷（20,000 円、5% 上限 500、手續費 1.5%）',
      '回饋 500、手續費 300、淨回饋 200（觸及上限）',
      `回饋 ${res.reward}、手續費 ${res.fee}、淨回饋 ${res.netReward}（上限：${res.isCapped ? '是' : '否'}）`,
      pass
    );
  }

  // 測試 11（第 3 步）：多卡刷卡試算比較與最划算推薦
  {
    const cards = [
      { id: 'c1', name: '高回饋低上限卡', rewardRate: 8, feeRate: 1.5, rewardCap: 600 },
      { id: 'c2', name: '穩定無上限卡', rewardRate: 3.5, feeRate: 1.5, rewardCap: null },
    ];
    // 刷 40,000 円：c1 回饋 600 - 手續費 600 = 0；c2 回饋 1400 - 手續費 600 = +800 → c2 最划算
    const compared = compareCardsForAmount(40000, cards, 'JPY');
    const best = compared[0];
    const pass = best?.card.id === 'c2' && best?.netReward === 800 && best?.isBest === true;

    addTest(
      'T11',
      '刷卡試算比較與最划算卡片推薦（40,000 円）',
      '推薦「穩定無上限卡」，淨回饋 +800 円',
      best ? `推薦「${best.card.name}」，淨回饋 ${best.netReward} 円` : '無結果',
      pass
    );
  }

  const passedCount = results.filter((r) => r.passed).length;
  return {
    total: results.length,
    passed: passedCount,
    failed: results.length - passedCount,
    allPassed: passedCount === results.length,
    results,
  };
}
