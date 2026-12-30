/**
 * Firebase 專案設定與初始化模組（第 4 步）
 *
 * 【安全性說明】
 * 1. 本檔案預設僅保留空範本，不包含任何真實專案金鑰或機密資訊。
 * 2. 請至 Firebase Console → 專案設定 → 您的應用程式（Web App）複製設定值填入下方 firebaseConfig。
 * 3. 尚未填入設定值時，系統會自動維持「本機模式（localStorage）」正常運作，不會發生錯誤。
 * 4. 透過官方 Firebase Web SDK v10+ Modular CDN 動態載入，無需 npm / build，可直接部署至 GitHub Pages。
 */

export const FIREBASE_SDK_VERSION = '10.14.1';

/**
 * Firestore 集合名稱（固定命名，方便同一個 Firebase 專案與其他系統共用不衝突）
 */
export const TRIPS_COLLECTION = 'travel_trips';

/**
 * Firebase Web App 前端公開設定（安全邊界由 Firestore Security Rules 與已授權網域控管）
 */
export const firebaseConfig = {
  apiKey: 'AIzaSyBtMDKLe8YaJtC-LPXduiLsJeR9u72LAaI',
  authDomain: 'project-5884590347146800734.firebaseapp.com',
  projectId: 'project-5884590347146800734',
  storageBucket: 'project-5884590347146800734.firebasestorage.app',
  messagingSenderId: '302583277601',
  appId: '1:302583277601:web:1b5b4cc180188d1c61db60',
};

let cachedServices = null;
let initPromise = null;

/**
 * 檢查 firebaseConfig 是否已填入必要設定值
 */
export function isFirebaseConfigured(config = firebaseConfig) {
  if (!config || typeof config !== 'object') return false;
  const requiredKeys = ['apiKey', 'authDomain', 'projectId', 'appId'];
  return requiredKeys.every((key) => {
    const val = String(config[key] ?? '').trim();
    return val.length > 0 && !val.startsWith('YOUR_') && !val.includes('請填入');
  });
}

/**
 * 透過官方 Firebase Web SDK v10+ Modular CDN 動態初始化 App、Auth 與 Firestore
 * 若尚未填寫設定檔，會安全回傳 { configured: false, ... } 讓系統維持本機模式。
 */
export async function initFirebase() {
  if (!isFirebaseConfigured()) {
    return {
      configured: false,
      ready: false,
      app: null,
      auth: null,
      db: null,
      authSdk: null,
      firestoreSdk: null,
      error: null,
    };
  }

  if (cachedServices) {
    return cachedServices;
  }

  if (initPromise) {
    return initPromise;
  }

  initPromise = (async () => {
    try {
      const baseCdn = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}`;
      const [appSdk, authSdk, firestoreSdk] = await Promise.all([
        import(`${baseCdn}/firebase-app.js`),
        import(`${baseCdn}/firebase-auth.js`),
        import(`${baseCdn}/firebase-firestore.js`),
      ]);

      const app =
        appSdk.getApps().length > 0
          ? appSdk.getApp()
          : appSdk.initializeApp(firebaseConfig);
      const auth = authSdk.getAuth(app);
      const db = firestoreSdk.getFirestore(app);

      cachedServices = {
        configured: true,
        ready: true,
        app,
        auth,
        db,
        authSdk,
        firestoreSdk,
        error: null,
      };
      return cachedServices;
    } catch (err) {
      console.error('Firebase 初始化失敗，已降級為本機模式：', err);
      return {
        configured: true,
        ready: false,
        app: null,
        auth: null,
        db: null,
        authSdk: null,
        firestoreSdk: null,
        error: err?.message || '無法載入 Firebase SDK（請檢查網路連線或設定檔）',
      };
    } finally {
      initPromise = null;
    }
  })();

  return initPromise;
}
