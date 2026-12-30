/**
 * Firebase Auth（Google 登入）與 Cloud Firestore（travel_trips）服務層（第 4 步）
 * 負責：
 * - Google 登入／登出與使用者狀態監聽
 * - 查詢並載入 allowedEmails 包含自己 Email 或 ownerUid 為自己的旅程
 * - 新增／更新／刪除雲端旅程文件（自動確保 ownerUid、ownerEmail、allowedEmails 皆為正規化小寫）
 */

import {
  TRIPS_COLLECTION,
  isFirebaseConfigured,
  initFirebase,
} from './firebase-config.js';
import { buildAllowedEmails } from './storage.js';

export { isFirebaseConfigured, TRIPS_COLLECTION };

/**
 * 將 Firebase User 轉為乾淨的使用者物件
 */
function formatUser(fbUser) {
  if (!fbUser) return null;
  return {
    uid: fbUser.uid,
    displayName: fbUser.displayName || 'Google 使用者',
    email: String(fbUser.email || '').trim().toLowerCase(),
    photoURL: fbUser.photoURL || '',
  };
}

/**
 * 將錯誤代碼轉為白話繁體中文提示
 */
export function translateFirebaseError(err) {
  const code = err?.code || '';
  switch (code) {
    case 'auth/popup-closed-by-user':
      return '您已關閉 Google 登入視窗，可隨時再點擊登入。';
    case 'auth/popup-blocked':
      return '瀏覽器封鎖了登入彈窗，請允許此網站開啟彈出視窗後再試。';
    case 'auth/unauthorized-domain':
      return '此網域尚未加入 Firebase Authentication 的「已授權網域」，請至 Firebase Console 新增。';
    case 'auth/network-request-failed':
      return '網路連線失敗，請確認網路狀態後再試。';
    case 'permission-denied':
      return 'Firestore 權限不足，請確認已套用正確的 Security Rules，且此帳號為建立者或已綁定成員 Email。';
    case 'failed-precondition':
      return 'Firestore 查詢需要對應索引或尚未建立資料庫，請至 Firebase Console 檢查 Firestore 設定。';
    default:
      return err?.message || '雲端服務發生未知錯誤，請稍後再試。';
  }
}

/**
 * 初始化並監聽登入狀態變更
 * @returns {Promise<{ configured: boolean, ready: boolean, error?: string, unsubscribe: () => void }>}
 */
export async function subscribeAuthState(onChange) {
  const ctx = await initFirebase();
  if (!ctx.ready) {
    onChange(null);
    return {
      configured: ctx.configured,
      ready: false,
      error: ctx.error,
      unsubscribe: () => {},
    };
  }

  const unsubscribe = ctx.authSdk.onAuthStateChanged(ctx.auth, (fbUser) => {
    onChange(formatUser(fbUser));
  });

  return {
    configured: true,
    ready: true,
    error: null,
    unsubscribe,
  };
}

/**
 * 執行 Google 登入
 */
export async function signInWithGoogle() {
  const ctx = await initFirebase();
  if (!ctx.configured) {
    throw new Error('尚未於 js/firebase-config.js 填入 Firebase 設定，目前維持本機模式。');
  }
  if (!ctx.ready) {
    throw new Error(ctx.error || 'Firebase 尚未就緒，請檢查網路與設定檔。');
  }

  const provider = new ctx.authSdk.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await ctx.authSdk.signInWithPopup(ctx.auth, provider);
  return formatUser(cred.user);
}

/**
 * 執行登出
 */
export async function signOutFromGoogle() {
  const ctx = await initFirebase();
  if (!ctx.ready) return;
  await ctx.authSdk.signOut(ctx.auth);
}

/**
 * 準備要寫入 Firestore travel_trips 集合的文件結構
 * 強制確保 ownerUid、ownerEmail（小寫）與 allowedEmails（含建立者與所有綁定成員 Email，全小寫去重）
 */
export function buildFirestoreTripPayload(trip, currentUser) {
  const ownerUid = trip.ownerUid || currentUser?.uid || '';
  const ownerEmail = String(trip.ownerEmail || currentUser?.email || '')
    .trim()
    .toLowerCase();
  const allowedEmails = buildAllowedEmails(ownerEmail, trip.members);
  const now = new Date().toISOString();

  return {
    id: trip.id,
    name: String(trip.name || '未命名旅程').trim(),
    startDate: String(trip.startDate || ''),
    endDate: String(trip.endDate || ''),
    currency: trip.currency || 'JPY',
    ownerUid,
    ownerEmail,
    allowedEmails,
    createdAt: trip.createdAt || now,
    updatedAt: trip.updatedAt || now,
    members: Array.isArray(trip.members)
      ? trip.members.map((m) => ({
          id: String(m.id),
          name: String(m.name || '').trim(),
          email: String(m.email || '').trim().toLowerCase(),
        }))
      : [],
    expenses: Array.isArray(trip.expenses) ? trip.expenses : [],
    cards: Array.isArray(trip.cards) ? trip.cards : [],
  };
}

/**
 * 查詢並載入目前使用者有權存取的所有旅程：
 * 1. allowedEmails 包含自己的小寫 Email
 * 2. ownerUid 等於自己的 UID
 * 兩筆查詢結果以文件 ID 去重合併，依最後更新時間由新到舊排序。
 */
export async function fetchUserTrips(user) {
  const ctx = await initFirebase();
  if (!ctx.ready || !user) return [];

  const { collection, query, where, getDocs } = ctx.firestoreSdk;
  const colRef = collection(ctx.db, TRIPS_COLLECTION);
  const userEmail = String(user.email || '').trim().toLowerCase();

  const queries = [getDocs(query(colRef, where('ownerUid', '==', user.uid)))];
  if (userEmail) {
    queries.push(
      getDocs(query(colRef, where('allowedEmails', 'array-contains', userEmail)))
    );
  }

  const snapshots = await Promise.all(queries);
  const mergedMap = new Map();

  snapshots.forEach((snap) => {
    snap.forEach((docSnap) => {
      const data = docSnap.data();
      mergedMap.set(docSnap.id, {
        ...data,
        id: docSnap.id,
      });
    });
  });

  return [...mergedMap.values()].sort((a, b) =>
    String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))
  );
}

/**
 * 將單趟旅程建立或更新至 Firestore travel_trips/{trip.id}
 */
export async function saveTripToFirestore(trip, currentUser) {
  const ctx = await initFirebase();
  if (!ctx.ready || !currentUser) return null;

  const { doc, setDoc } = ctx.firestoreSdk;
  const payload = buildFirestoreTripPayload(trip, currentUser);
  const docRef = doc(ctx.db, TRIPS_COLLECTION, payload.id);
  await setDoc(docRef, payload);
  return payload;
}

/**
 * 從 Firestore travel_trips 刪除指定旅程文件
 */
export async function deleteTripFromFirestore(tripId) {
  const ctx = await initFirebase();
  if (!ctx.ready || !tripId) return false;

  const { doc, deleteDoc } = ctx.firestoreSdk;
  const docRef = doc(ctx.db, TRIPS_COLLECTION, tripId);
  await deleteDoc(docRef);
  return true;
}
