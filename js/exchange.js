/**
 * 免金鑰即時匯率模組（第 3 步）
 * 串接 https://open.er-api.com/v6/latest/{幣別}（預設 JPY：https://open.er-api.com/v6/latest/JPY）
 * 取得對新台幣（TWD）的即時匯率；若連線失敗或離線則自動切換為手動輸入匯率模式。
 */

const FX_CACHE_KEY = 'travel_split_fx_cache_v1';

// 若完全離線且本機尚無任何快取時的合理預設參考匯率（使用者可隨時手動修改）
export const FALLBACK_RATES_TO_TWD = {
  JPY: 0.215,
  TWD: 1,
  USD: 32.5,
  EUR: 35.0,
};

function loadFxCache() {
  try {
    const raw = window.localStorage.getItem(FX_CACHE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveFxCache(cache) {
  try {
    window.localStorage.setItem(FX_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // 忽略儲存空間限制錯誤
  }
}

/**
 * 格式化 API 回傳的 UTC 時間為繁體中文台灣時間
 */
export function formatRateUpdatedTime(utcString) {
  if (!utcString) return '';
  const date = new Date(utcString);
  if (Number.isNaN(date.getTime())) return String(utcString);
  return date.toLocaleString('zh-TW', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

/**
 * 讀取本機快取的指定幣別對 TWD 匯率
 */
export function getCachedRateToTwd(baseCurrency = 'JPY') {
  const code = String(baseCurrency || 'JPY').toUpperCase();
  if (code === 'TWD') {
    return { rate: 1, updatedAt: '', source: 'fixed' };
  }
  const cache = loadFxCache();
  if (cache[code] && Number(cache[code].rate) > 0) {
    return cache[code];
  }
  return {
    rate: FALLBACK_RATES_TO_TWD[code] || 1,
    updatedAt: '',
    source: 'fallback',
  };
}

/**
 * 呼叫免金鑰即時匯率 API 取得 baseCurrency -> TWD 匯率
 * JPY 對應端點：https://open.er-api.com/v6/latest/JPY
 */
export async function fetchExchangeRateToTwd(baseCurrency = 'JPY', timeoutMs = 7000) {
  const code = String(baseCurrency || 'JPY').toUpperCase();
  if (code === 'TWD') {
    return {
      ok: true,
      baseCurrency: 'TWD',
      rate: 1,
      updatedAt: '',
      source: 'fixed',
    };
  }

  const endpoint = `https://open.er-api.com/v6/latest/${encodeURIComponent(code)}`;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timerId = controller
    ? window.setTimeout(() => controller.abort(), timeoutMs)
    : null;

  try {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new Error('瀏覽器目前為離線狀態');
    }

    const response = await fetch(endpoint, {
      method: 'GET',
      cache: 'no-store',
      signal: controller ? controller.signal : undefined,
    });

    if (!response.ok) {
      throw new Error(`匯率 API 回應錯誤（HTTP ${response.status}）`);
    }

    const data = await response.json();
    const twdRate = Number(data?.rates?.TWD);
    if (data?.result !== 'success' || !Number.isFinite(twdRate) || twdRate <= 0) {
      throw new Error('匯率 API 回傳格式不正確');
    }

    const updatedAt = formatRateUpdatedTime(data.time_last_update_utc) || formatRateUpdatedTime(new Date().toISOString());
    const cache = loadFxCache();
    cache[code] = {
      rate: twdRate,
      updatedAt,
      fetchedAt: new Date().toISOString(),
      source: 'api',
    };
    saveFxCache(cache);

    return {
      ok: true,
      baseCurrency: code,
      rate: twdRate,
      updatedAt,
      source: 'api',
    };
  } catch (err) {
    const cached = getCachedRateToTwd(code);
    return {
      ok: false,
      baseCurrency: code,
      rate: cached.rate,
      updatedAt: cached.updatedAt,
      source: 'manual',
      error: err?.name === 'AbortError' ? '匯率 API 連線逾時' : (err?.message || '匯率 API 連線失敗'),
    };
  } finally {
    if (timerId !== null) {
      window.clearTimeout(timerId);
    }
  }
}

/**
 * 將原幣金額換算為顯示金額（若 displayMode === 'TWD' 則乘上匯率並取整數台幣）
 */
export function convertToDisplayAmount(amount, baseCurrency, displayMode, rateToTwd) {
  const num = Number(amount) || 0;
  if (displayMode !== 'TWD' || baseCurrency === 'TWD') {
    return num;
  }
  const safeRate = Number(rateToTwd) > 0 ? Number(rateToTwd) : (FALLBACK_RATES_TO_TWD[baseCurrency] || 1);
  return Math.round(num * safeRate);
}
