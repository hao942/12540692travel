/**
 * 資料存取層（第 4 步更新：支援本機 localStorage 模式與雲端模式切換，以及 ownerUid / ownerEmail / allowedEmails 正規化）
 */

const STORAGE_KEY = 'travel_split_data_v1';

export const SUPPORTED_CURRENCIES = {
  JPY: { code: 'JPY', name: '日圓', symbol: '¥', unit: '円', decimals: 0 },
  TWD: { code: 'TWD', name: '新台幣', symbol: 'NT$', unit: '元', decimals: 0 },
  USD: { code: 'USD', name: '美元', symbol: '$', unit: 'USD', decimals: 2 },
  EUR: { code: 'EUR', name: '歐元', symbol: '€', unit: 'EUR', decimals: 2 },
};

/**
 * 產生不重複的短 ID
 */
export function generateId(prefix = 'id') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * 組合並正規化 allowedEmails（自動包含建立者 Email 與所有已綁定成員 Email，全部轉小寫去重）
 */
export function buildAllowedEmails(ownerEmail = '', members = []) {
  const emailSet = new Set();
  const normalizedOwner = String(ownerEmail || '').trim().toLowerCase();
  if (normalizedOwner) {
    emailSet.add(normalizedOwner);
  }
  if (Array.isArray(members)) {
    members.forEach((m) => {
      const memberMail = String(m?.email || '').trim().toLowerCase();
      if (memberMail) {
        emailSet.add(memberMail);
      }
    });
  }
  return [...emailSet];
}

/**
 * 預設空白狀態結構
 */
function createEmptyState() {
  return {
    version: 1,
    storageMode: 'local', // 'local' | 'cloud'
    activeTripId: null,
    trips: [],
  };
}

/**
 * 正規化單張信用卡資料
 */
function normalizeCard(raw) {
  const capVal =
    raw?.rewardCap === '' || raw?.rewardCap === null || raw?.rewardCap === undefined
      ? null
      : Number(raw.rewardCap);

  return {
    id: raw?.id || generateId('card'),
    name: String(raw?.name || '').trim(),
    rewardRate: Math.max(0, Number(raw?.rewardRate) || 0),
    feeRate:
      raw?.feeRate === '' || raw?.feeRate === undefined || raw?.feeRate === null
        ? 1.5
        : Math.max(0, Number(raw.feeRate) || 0),
    rewardCap: Number.isFinite(capVal) && capVal > 0 ? capVal : null,
  };
}

/**
 * 正規化單筆支出資料
 */
function normalizeExpense(raw) {
  const isCard = raw?.paymentMethod === 'card' && Boolean(raw?.cardId);
  return {
    id: raw?.id || generateId('exp'),
    date: String(raw?.date || ''),
    title: String(raw?.title || '').trim(),
    category: String(raw?.category || '其他'),
    payerId: String(raw?.payerId || ''),
    amount: Number(raw?.amount) || 0,
    paymentMethod: isCard ? 'card' : 'cash',
    cardId: isCard ? String(raw.cardId) : null,
    participantIds: Array.isArray(raw?.participantIds)
      ? [...new Set(raw.participantIds.map(String))]
      : [],
  };
}

/**
 * 正規化單一旅程資料，確保欄位完整並同步計算 allowedEmails
 */
export function normalizeTrip(raw) {
  const now = new Date().toISOString();
  const currency = SUPPORTED_CURRENCIES[raw?.currency] ? raw.currency : 'JPY';
  const members = Array.isArray(raw?.members)
    ? raw.members
        .map((m) => ({
          id: m.id || generateId('mem'),
          name: String(m.name || '').trim(),
          email: String(m.email || '').trim().toLowerCase(),
        }))
        .filter((m) => m.name.length > 0)
    : [];

  const cards = Array.isArray(raw?.cards)
    ? raw.cards.map(normalizeCard).filter((c) => c.name.length > 0)
    : [];

  const expenses = Array.isArray(raw?.expenses)
    ? raw.expenses.map(normalizeExpense).filter((e) => e.title.length > 0 && e.amount > 0)
    : [];

  const ownerUid = raw?.ownerUid ? String(raw.ownerUid) : null;
  const ownerEmail = String(raw?.ownerEmail || '').trim().toLowerCase();
  const allowedEmails = buildAllowedEmails(ownerEmail, members);

  return {
    id: raw?.id || generateId('trip'),
    name: String(raw?.name || '未命名旅程').trim(),
    startDate: String(raw?.startDate || ''),
    endDate: String(raw?.endDate || ''),
    currency,
    ownerUid,
    ownerEmail,
    allowedEmails,
    createdAt: raw?.createdAt || now,
    updatedAt: raw?.updatedAt || now,
    members,
    expenses,
    cards,
  };
}

/**
 * 更新旅程的 allowedEmails 與 updatedAt
 */
function touchTrip(trip) {
  trip.ownerEmail = String(trip.ownerEmail || '').trim().toLowerCase();
  trip.allowedEmails = buildAllowedEmails(trip.ownerEmail, trip.members);
  trip.updatedAt = new Date().toISOString();
}

/**
 * 從 localStorage 讀取本機狀態
 */
export function loadState() {
  try {
    const rawText = window.localStorage.getItem(STORAGE_KEY);
    if (!rawText) {
      return createEmptyState();
    }
    const parsed = JSON.parse(rawText);
    const trips = Array.isArray(parsed?.trips) ? parsed.trips.map(normalizeTrip) : [];
    const activeExists = trips.some((t) => t.id === parsed?.activeTripId);
    return {
      version: 1,
      storageMode: 'local',
      activeTripId: activeExists ? parsed.activeTripId : trips[0]?.id ?? null,
      trips,
    };
  } catch (err) {
    console.warn('讀取本機資料失敗，已重置為空白狀態：', err);
    return createEmptyState();
  }
}

/**
 * 僅讀取 localStorage 中的本機旅程清單（不影響目前雲端 state）
 */
export function getLocalStoredTrips() {
  return loadState().trips;
}

/**
 * 清空 localStorage 中的本機旅程（供使用者選擇將本機旅程匯入雲端後避免重複提示）
 */
export function clearLocalStoredTrips() {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: 1, activeTripId: null, trips: [] })
    );
  } catch {
    // 忽略儲存錯誤
  }
}

/**
 * 將狀態寫入 localStorage（僅在本機模式下寫入，避免雲端資料污染共用瀏覽器本機快取）
 */
export function saveState(state) {
  if (state.storageMode === 'cloud') {
    return true;
  }
  try {
    const payload = {
      version: 1,
      activeTripId: state.activeTripId,
      trips: state.trips,
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch (err) {
    console.error('儲存本機資料失敗：', err);
    return false;
  }
}

/**
 * 切換狀態資料來源（本機 ↔ 雲端）
 */
export function replaceStateTrips(state, trips, storageMode = 'local', preferredActiveId = null) {
  state.storageMode = storageMode;
  state.trips = Array.isArray(trips) ? trips.map(normalizeTrip) : [];
  const targetId = preferredActiveId || state.activeTripId;
  const activeExists = state.trips.some((t) => t.id === targetId);
  state.activeTripId = activeExists ? targetId : state.trips[0]?.id ?? null;
  return state;
}

/**
 * 取得目前選中的旅程
 */
export function getActiveTrip(state) {
  if (!state.activeTripId) return null;
  return state.trips.find((t) => t.id === state.activeTripId) || null;
}

/**
 * 建立新旅程並設為目前旅程
 */
export function createTrip(
  state,
  { name, startDate, endDate, currency = 'JPY', ownerUid = null, ownerEmail = '' }
) {
  const now = new Date().toISOString();
  const trip = normalizeTrip({
    id: generateId('trip'),
    name,
    startDate,
    endDate,
    currency,
    ownerUid,
    ownerEmail,
    createdAt: now,
    updatedAt: now,
    members: [],
    expenses: [],
    cards: [],
  });
  state.trips.unshift(trip);
  state.activeTripId = trip.id;
  saveState(state);
  return trip;
}

/**
 * 更新旅程基本資料
 */
export function updateTrip(state, tripId, { name, startDate, endDate, currency }) {
  const trip = state.trips.find((t) => t.id === tripId);
  if (!trip) return null;
  trip.name = String(name).trim();
  trip.startDate = String(startDate);
  trip.endDate = String(endDate);
  trip.currency = SUPPORTED_CURRENCIES[currency] ? currency : trip.currency;
  touchTrip(trip);
  saveState(state);
  return trip;
}

/**
 * 刪除旅程
 */
export function deleteTrip(state, tripId) {
  const idx = state.trips.findIndex((t) => t.id === tripId);
  if (idx === -1) return false;
  state.trips.splice(idx, 1);
  if (state.activeTripId === tripId) {
    state.activeTripId = state.trips[0]?.id ?? null;
  }
  saveState(state);
  return true;
}

/**
 * 切換目前旅程
 */
export function setActiveTrip(state, tripId) {
  if (!state.trips.some((t) => t.id === tripId)) return false;
  state.activeTripId = tripId;
  saveState(state);
  return true;
}

/**
 * 新增成員到指定旅程
 */
export function addMember(state, tripId, { name, email = '' }) {
  const trip = state.trips.find((t) => t.id === tripId);
  if (!trip) return null;
  const member = {
    id: generateId('mem'),
    name: String(name).trim(),
    email: String(email).trim().toLowerCase(),
  };
  trip.members.push(member);
  touchTrip(trip);
  saveState(state);
  return member;
}

/**
 * 更新成員資料
 */
export function updateMember(state, tripId, memberId, { name, email = '' }) {
  const trip = state.trips.find((t) => t.id === tripId);
  if (!trip) return null;
  const member = trip.members.find((m) => m.id === memberId);
  if (!member) return null;
  member.name = String(name).trim();
  member.email = String(email).trim().toLowerCase();
  touchTrip(trip);
  saveState(state);
  return member;
}

/**
 * 檢查成員是否已被任一支出引用（付款人或分攤對象）
 */
export function isMemberUsedInExpenses(trip, memberId) {
  if (!trip || !Array.isArray(trip.expenses)) return false;
  return trip.expenses.some(
    (exp) => exp.payerId === memberId || (exp.participantIds || []).includes(memberId)
  );
}

/**
 * 刪除成員
 */
export function deleteMember(state, tripId, memberId) {
  const trip = state.trips.find((t) => t.id === tripId);
  if (!trip) return false;
  const idx = trip.members.findIndex((m) => m.id === memberId);
  if (idx === -1) return false;
  trip.members.splice(idx, 1);
  touchTrip(trip);
  saveState(state);
  return true;
}

/**
 * 新增支出
 */
export function addExpense(state, tripId, payload) {
  const trip = state.trips.find((t) => t.id === tripId);
  if (!trip) return null;
  const expense = normalizeExpense({
    ...payload,
    id: generateId('exp'),
  });
  trip.expenses.push(expense);
  touchTrip(trip);
  saveState(state);
  return expense;
}

/**
 * 更新支出
 */
export function updateExpense(state, tripId, expenseId, payload) {
  const trip = state.trips.find((t) => t.id === tripId);
  if (!trip) return null;
  const idx = trip.expenses.findIndex((e) => e.id === expenseId);
  if (idx === -1) return null;

  const updated = normalizeExpense({
    ...trip.expenses[idx],
    ...payload,
    id: expenseId,
  });
  trip.expenses[idx] = updated;
  touchTrip(trip);
  saveState(state);
  return updated;
}

/**
 * 刪除支出
 */
export function deleteExpense(state, tripId, expenseId) {
  const trip = state.trips.find((t) => t.id === tripId);
  if (!trip) return false;
  const idx = trip.expenses.findIndex((e) => e.id === expenseId);
  if (idx === -1) return false;
  trip.expenses.splice(idx, 1);
  touchTrip(trip);
  saveState(state);
  return true;
}

/**
 * 新增信用卡到指定旅程
 */
export function addCard(state, tripId, payload) {
  const trip = state.trips.find((t) => t.id === tripId);
  if (!trip) return null;
  const card = normalizeCard({
    ...payload,
    id: generateId('card'),
  });
  trip.cards.push(card);
  touchTrip(trip);
  saveState(state);
  return card;
}

/**
 * 更新信用卡資料
 */
export function updateCard(state, tripId, cardId, payload) {
  const trip = state.trips.find((t) => t.id === tripId);
  if (!trip) return null;
  const idx = trip.cards.findIndex((c) => c.id === cardId);
  if (idx === -1) return null;
  const updated = normalizeCard({
    ...trip.cards[idx],
    ...payload,
    id: cardId,
  });
  trip.cards[idx] = updated;
  touchTrip(trip);
  saveState(state);
  return updated;
}

/**
 * 檢查信用卡是否已被任一支出引用
 */
export function isCardUsedInExpenses(trip, cardId) {
  if (!trip || !Array.isArray(trip.expenses)) return false;
  return trip.expenses.some((exp) => exp.paymentMethod === 'card' && exp.cardId === cardId);
}

/**
 * 刪除信用卡
 */
export function deleteCard(state, tripId, cardId) {
  const trip = state.trips.find((t) => t.id === tripId);
  if (!trip) return false;
  const idx = trip.cards.findIndex((c) => c.id === cardId);
  if (idx === -1) return false;
  trip.cards.splice(idx, 1);
  touchTrip(trip);
  saveState(state);
  return true;
}

/**
 * 匯入範例旅程（建立獨立新旅程並切換為目前旅程；若傳入 ownerInfo 則同時標記擁有者與 allowedEmails）
 */
export function importSampleTrip(state, sampleTripData, ownerInfo = null) {
  const now = new Date().toISOString();
  const memberIdMap = new Map();
  const clonedMembers = sampleTripData.members.map((m) => {
    const newId = generateId('mem');
    memberIdMap.set(m.id, newId);
    return {
      id: newId,
      name: m.name,
      email: m.email || '',
    };
  });

  const clonedExpenses = sampleTripData.expenses.map((e) => ({
    ...e,
    id: generateId('exp'),
    payerId: memberIdMap.get(e.payerId) || e.payerId,
    participantIds: (e.participantIds || []).map((pid) => memberIdMap.get(pid) || pid),
  }));

  const clonedCards = Array.isArray(sampleTripData.cards)
    ? sampleTripData.cards.map((c) => ({ ...c, id: generateId('card') }))
    : [];

  const trip = normalizeTrip({
    id: generateId('trip'),
    name: sampleTripData.name,
    startDate: sampleTripData.startDate,
    endDate: sampleTripData.endDate,
    currency: sampleTripData.currency,
    ownerUid: ownerInfo?.uid ?? null,
    ownerEmail: ownerInfo?.email ?? '',
    createdAt: now,
    updatedAt: now,
    members: clonedMembers,
    expenses: clonedExpenses,
    cards: clonedCards,
  });

  state.trips.unshift(trip);
  state.activeTripId = trip.id;
  saveState(state);
  return trip;
}
