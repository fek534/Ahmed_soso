/**
 * عالم أسماء — رحلة الـ 19
 * js/firebase.js — طبقة الاتصال الموحدة (Firebase Modular SDK v10.14.1 عبر CDN)
 * يعمل مجاناً 100% على باقة Spark بدون Firebase Storage:
 *   - Auth (Google Popup + Redirect fallback آمن)
 *   - Cloud Firestore (البيانات + مستندات فرعية للصور المضغوطة والتسجيل الصوتي)
 *   - Realtime Database (التواجد، توقيت السيرفر، الشات، اللودو)
 * ممنوع العودة التلقائية للوضع المحلي التجريبي عند وجود apiKey و databaseURL.
 */

import {
  FIREBASE_CONFIG,
  FIREBASE_SDK_VERSION,
  MOCK_ACCOUNTS,
  SPARK_LIMITS,
  USE_MOCK,
  isFirebaseConfigured,
  resolveRoleByEmail,
} from './config.js';
import { setServerTimeAnchor, setState } from './state.js';

const STORAGE_SESSION_KEY = 'asmaa_world_mock_session_v1';
const STORAGE_PROFILES_KEY = 'asmaa_world_mock_profiles_v1';
const STORAGE_VISITED_PREFIX = 'asmaa_world_mock_visited_v1_';
const STORAGE_CELEBRATION_PREFIX = 'asmaa_world_mock_celebration_v1_';
const IDB_NAME = 'asmaa_world_db_v1';
const IDB_VERSION = 1;
const BROADCAST_CHANNEL_NAME = 'asmaa_world_sync_v1';

let activeMode = USE_MOCK ? 'mock' : 'firebase'; // 'firebase' | 'mock'
let initialized = false;
let idbPromise = null;
let syncChannel = null;
let serverOffsetBound = false;
let connectedBound = false;
let lastRedirectError = null;
const authListeners = new Set();
const crossTabListeners = new Set();
const connectionListeners = new Set();

// مراجع Firebase Modular SDK عند التفعيل الحقيقي (بدون Storage نهائياً)
let fb = {
  app: null,
  auth: null,
  db: null,
  rtdb: null,
  modules: null,
};

function isInIframe() {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function formatFirebaseAuthError(err) {
  const code = err?.code || 'unknown';
  const host = typeof window !== 'undefined' ? window.location.hostname : '';
  switch (code) {
    case 'auth/unauthorized-domain':
      return {
        code,
        suggestRedirect: false,
        message: `الدومين الحالي (${host}) غير مضاف في Authorized domains داخل Firebase Console → Authentication → Settings. (${code})`,
      };
    case 'auth/operation-not-allowed':
      return {
        code,
        suggestRedirect: false,
        message: `مزود تسجيل الدخول بحساب Google غير مفعّل في Firebase Console → Authentication → Sign-in method. (${code})`,
      };
    case 'auth/popup-blocked':
      return {
        code,
        suggestRedirect: true,
        message: `المتصفح حجب النافذة المنبثقة لتسجيل الدخول. اضغط «متابعة الدخول عبر إعادة التوجيه». (${code})`,
      };
    case 'auth/popup-closed-by-user':
      return {
        code,
        suggestRedirect: true,
        message: `تم إغلاق نافذة تسجيل الدخول قبل إتمامها. يمكنك المحاولة مجدداً أو استخدام إعادة التوجيه. (${code})`,
      };
    case 'auth/operation-not-supported-in-this-environment':
      return {
        code,
        suggestRedirect: true,
        message: `البيئة الحالية لا تدعم النوافذ المنبثقة. اضغط «متابعة الدخول عبر إعادة التوجيه». (${code})`,
      };
    case 'auth/cancelled-popup-request':
      return {
        code,
        suggestRedirect: false,
        message: `تم إلغاء طلب نافذة الدخول بسبب فتح طلب جديد. حاول مرة أخرى. (${code})`,
      };
    case 'auth/network-request-failed':
      return {
        code,
        suggestRedirect: false,
        message: `تعذّر الاتصال بخادم المصادقة. تأكد من اتصال الإنترنت ثم حاول مجدداً. (${code})`,
      };
    default:
      return {
        code,
        suggestRedirect: false,
        message: `تعذّر تسجيل الدخول بحساب Google: ${err?.message || 'خطأ غير معروف'} (${code})`,
      };
  }
}

export function formatFirebaseError(err, fallbackText = 'حدث خطأ في الاتصال بالسيرفر') {
  const code = err?.code || '';
  if (code === 'permission-denied' || code === 'PERMISSION_DENIED') {
    return `${fallbackText} — لا توجد صلاحية للعملية (${code}). راجع قواعد Firestore/RTDB.`;
  }
  if (code === 'unavailable') {
    return `${fallbackText} — السيرفر غير متاح حالياً (${code}).`;
  }
  return code ? `${fallbackText} (${code})` : `${fallbackText}: ${err?.message || err}`;
}

export function getLastRedirectError() {
  return lastRedirectError;
}

export function onConnectionChanged(callback) {
  connectionListeners.add(callback);
  return () => connectionListeners.delete(callback);
}

function notifyConnectionListeners(info) {
  for (const cb of connectionListeners) {
    try {
      cb(info);
    } catch (err) {
      console.error('Connection listener error:', err);
    }
  }
}

/* ==========================================================================
   IndexedDB & BroadcastChannel (فقط عندما USE_MOCK = true يدوياً)
   ========================================================================== */
function openLocalDB() {
  if (idbPromise) return idbPromise;
  idbPromise = new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('profiles')) {
        db.createObjectStore('profiles', { keyPath: 'uid' });
      }
      if (!db.objectStoreNames.contains('rooms')) {
        db.createObjectStore('rooms', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('media')) {
        db.createObjectStore('media', { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
  return idbPromise;
}

async function idbPut(storeName, value) {
  const db = await openLocalDB();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(value);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

async function idbGet(storeName, key) {
  const db = await openLocalDB();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGetAll(storeName) {
  const db = await openLocalDB();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

function initBroadcastChannel() {
  if (!USE_MOCK || typeof BroadcastChannel === 'undefined') return;
  try {
    syncChannel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    syncChannel.onmessage = (event) => {
      const payload = event.data;
      for (const cb of crossTabListeners) {
        try {
          cb(payload);
        } catch (err) {
          console.error('Broadcast listener error:', err);
        }
      }
    };
  } catch {
    syncChannel = null;
  }
}

export function broadcastLocalEvent(type, data = {}) {
  if (!USE_MOCK || !syncChannel) return;
  try {
    syncChannel.postMessage({ type, data, ts: Date.now() });
  } catch {
    // ignore
  }
}

export function subscribeCrossTab(callback) {
  crossTabListeners.add(callback);
  return () => crossTabListeners.delete(callback);
}

function readLocalProfiles() {
  try {
    const raw = localStorage.getItem(STORAGE_PROFILES_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function writeLocalProfiles(map) {
  try {
    localStorage.setItem(STORAGE_PROFILES_KEY, JSON.stringify(map));
  } catch (err) {
    console.warn('localStorage quota warning:', err);
  }
}

function readLocalSession() {
  try {
    const raw = localStorage.getItem(STORAGE_SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeLocalSession(userObj) {
  try {
    if (!userObj) localStorage.removeItem(STORAGE_SESSION_KEY);
    else localStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(userObj));
  } catch {
    // ignore
  }
}

function notifyAuthListeners(user) {
  for (const cb of authListeners) {
    try {
      cb(user);
    } catch (err) {
      console.error('Auth listener error:', err);
    }
  }
}

/* ==========================================================================
   تفعيل Firebase الحقيقي ديناميكياً عبر CDN (Modular SDK v10.14.1)
   Auth + Cloud Firestore + Realtime Database فقط (بدون Storage)
   ========================================================================== */
async function loadFirebaseModules() {
  const base = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}`;
  const [appMod, authMod, fsMod, rtdbMod] = await Promise.all([
    import(/* @vite-ignore */ `${base}/firebase-app.js`),
    import(/* @vite-ignore */ `${base}/firebase-auth.js`),
    import(/* @vite-ignore */ `${base}/firebase-firestore.js`),
    import(/* @vite-ignore */ `${base}/firebase-database.js`),
  ]);

  return { appMod, authMod, fsMod, rtdbMod };
}

function bindRtdbConnectionMonitors() {
  if (!fb.rtdb || !fb.modules?.rtdbMod) return;
  const { ref, onValue } = fb.modules.rtdbMod;

  // 1. مراقبة حالة الاتصال الحقيقية عبر .info/connected
  if (!connectedBound) {
    connectedBound = true;
    try {
      const connectedRef = ref(fb.rtdb, '.info/connected');
      onValue(
        connectedRef,
        (snap) => {
          const isConnected = snap.val() === true;
          setState({
            connectionStatus: isConnected ? 'connected' : 'connecting',
            connectionError: isConnected ? '' : '',
          });
          notifyConnectionListeners({ connected: isConnected });
        },
        (err) => {
          console.error('[Firebase RTDB] .info/connected error:', err);
          const msg = formatFirebaseError(err, 'خطأ في مراقبة اتصال RTDB');
          setState({ connectionStatus: 'error', connectionError: msg, timeSource: 'error' });
          notifyConnectionListeners({ connected: false, error: err });
        }
      );
    } catch (err) {
      console.error('[Firebase RTDB] Failed to attach .info/connected:', err);
    }
  }

  // 2. مراقبة انحراف توقيت السيرفر عبر .info/serverTimeOffset باستمرار
  if (!serverOffsetBound) {
    serverOffsetBound = true;
    try {
      const offsetRef = ref(fb.rtdb, '.info/serverTimeOffset');
      onValue(
        offsetRef,
        (snap) => {
          const offset = Number(snap.val() || 0);
          const serverNowMs = Date.now() + offset;
          setServerTimeAnchor(serverNowMs, 'rtdb', true);
        },
        (err) => {
          console.error('[Firebase RTDB] .info/serverTimeOffset error:', err);
        }
      );
    } catch (err) {
      console.error('[Firebase RTDB] Failed to attach .info/serverTimeOffset:', err);
    }
  }
}

async function setupRealFirebase() {
  setState({ backendMode: 'firebase', connectionStatus: 'connecting', connectionError: '' });

  const modules = await loadFirebaseModules();
  const { appMod, authMod, fsMod, rtdbMod } = modules;

  const app = appMod.getApps().length
    ? appMod.getApp()
    : appMod.initializeApp(FIREBASE_CONFIG);

  const auth = authMod.getAuth(app);
  let db;
  try {
    db = fsMod.initializeFirestore(app, {
      experimentalAutoDetectLongPolling: true,
      useFetchStreams: false,
    });
  } catch {
    db = fsMod.getFirestore(app);
  }
  const rtdb = rtdbMod.getDatabase(app);

  fb = { app, auth, db, rtdb, modules };
  activeMode = 'firebase';

  // ربط مراقبي الاتصال وتوقيت السيرفر من Realtime Database مباشرة
  bindRtdbConnectionMonitors();

  // معالجة عودة signInWithRedirect بأمان (حتى لو كان داخل iframe معاينة)
  try {
    const redirectResult = await authMod.getRedirectResult(auth);
    if (redirectResult?.user) {
      lastRedirectError = null;
      setState({ authError: '' });
    }
  } catch (err) {
    console.error('[Firebase Auth] Redirect result error:', err);
    const formatted = formatFirebaseAuthError(err);
    lastRedirectError = formatted;
    setState({ authError: formatted.message });
  }

  // الاستماع لحالة المصادقة مع فرض تحديد الدور حسب البريد الموثوق فقط
  authMod.onAuthStateChanged(
    auth,
    (fbUser) => {
      if (!fbUser) {
        notifyAuthListeners(null);
        return;
      }
      const role = resolveRoleByEmail(fbUser.email);
      setState({ authError: '' });
      notifyAuthListeners({
        uid: fbUser.uid,
        email: fbUser.email || '',
        displayName: fbUser.displayName || '',
        photoURL: fbUser.photoURL || '',
        role,
      });
    },
    (err) => {
      console.error('[Firebase Auth] onAuthStateChanged error:', err);
      const formatted = formatFirebaseAuthError(err);
      setState({ authError: formatted.message });
      notifyAuthListeners(null);
    }
  );

  // محاولة مزامنة سريعة غير حاجزة للبدء
  syncServerTime().catch((err) => {
    console.warn('[Firebase] Initial syncServerTime note:', err);
  });
}

/* ==========================================================================
   تهيئة طبقة البيانات
   - عند وجود apiKey و databaseURL و USE_MOCK=false: يعمل Firebase حصراً
     ولا يعود تلقائياً للوضع المحلي التجريبي مطلقاً.
   ========================================================================== */
export async function initBackend() {
  if (initialized) return activeMode;
  initialized = true;

  if (isFirebaseConfigured()) {
    try {
      await setupRealFirebase();
      return 'firebase';
    } catch (err) {
      console.error('[Firebase Init Error] تعذّرت تهيئة Firebase الحقيقي:', err);
      activeMode = 'firebase';
      const errMsg = formatFirebaseError(err, 'تعذّر الاتصال بـ Firebase الحقيقي');
      setState({
        backendMode: 'firebase',
        connectionStatus: 'error',
        connectionError: errMsg,
        timeSource: 'error',
      });
      throw new Error(errMsg);
    }
  }

  if (!USE_MOCK) {
    const missingMsg = 'إعدادات Firebase غير مكتملة (apiKey أو databaseURL مفقود).';
    console.error('[Firebase Config Error]', missingMsg);
    activeMode = 'firebase';
    setState({
      backendMode: 'firebase',
      connectionStatus: 'error',
      connectionError: missingMsg,
      timeSource: 'error',
    });
    throw new Error(missingMsg);
  }

  // فقط إذا قام المطور يدوياً بضبط USE_MOCK = true
  initBroadcastChannel();
  activeMode = 'mock';
  await openLocalDB();
  setState({
    backendMode: 'mock',
    connectionStatus: 'connected',
    connectionError: '',
  });
  setServerTimeAnchor(Date.now(), 'mock-local', true);

  const saved = readLocalSession();
  if (saved && saved.email) {
    const role = resolveRoleByEmail(saved.email);
    queueMicrotask(() => notifyAuthListeners({ ...saved, role }));
  } else {
    queueMicrotask(() => notifyAuthListeners(null));
  }

  return 'mock';
}

export function getBackendMode() {
  return activeMode;
}

export function onAuthChanged(callback) {
  authListeners.add(callback);
  return () => authListeners.delete(callback);
}

/* ==========================================================================
   حماية التوقيت (Server Time Anti-Cheat)
   1. يعتمد على RTDB `.info/serverTimeOffset` أولاً.
   2. ثم يسقط احتياطياً إلى Firestore `serverTimestamp()` عند وجود مستخدم مسجل.
   ========================================================================== */
export async function syncServerTime() {
  if (activeMode !== 'firebase') {
    setServerTimeAnchor(Date.now(), 'mock-local', true);
    return { source: 'mock-local', serverNowMs: Date.now() };
  }

  if (fb.rtdb && fb.modules?.rtdbMod) {
    const { ref, get } = fb.modules.rtdbMod;
    try {
      const snap = await Promise.race([
        get(ref(fb.rtdb, '.info/serverTimeOffset')),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('RTDB serverTimeOffset timeout')), 5000)
        ),
      ]);
      const offset = Number(snap.val() || 0);
      const serverNowMs = Date.now() + offset;
      setServerTimeAnchor(serverNowMs, 'rtdb', true);
      return { source: 'rtdb', serverNowMs, offset };
    } catch (err) {
      console.warn('[Firebase] RTDB serverTimeOffset fallback to Firestore:', err);
    }
  }

  if (fb.db && fb.modules?.fsMod && fb.auth?.currentUser) {
    try {
      const { doc, setDoc, getDoc, serverTimestamp } = fb.modules.fsMod;
      const syncRef = doc(fb.db, 'timeSync', fb.auth.currentUser.uid);
      const t0 = performance.now();
      const result = await Promise.race([
        (async () => {
          await setDoc(syncRef, { syncedAt: serverTimestamp() }, { merge: true });
          const snap = await getDoc(syncRef);
          const t1 = performance.now();
          const ts = snap.data()?.syncedAt;
          if (ts && typeof ts.toMillis === 'function') {
            const rttHalf = Math.round((t1 - t0) / 2);
            const serverNowMs = ts.toMillis() + rttHalf;
            setServerTimeAnchor(serverNowMs, 'firestore', true);
            return { source: 'firestore', serverNowMs };
          }
          return null;
        })(),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Firestore timeSync timeout')), 5000)
        ),
      ]);
      if (result) return result;
    } catch (err) {
      console.warn('[Firebase] Firestore serverTimestamp fallback unavailable:', err?.code || err?.message || err);
    }
  }

  return { source: 'connecting', serverNowMs: Date.now() };
}

/* ==========================================================================
   المصادقة (Google Auth Popup -> Redirect الآمن)
   ========================================================================== */
export async function signInWithGoogle() {
  if (activeMode !== 'firebase') {
    return signInMock('visitor');
  }

  if (!fb.auth || !fb.modules?.authMod) {
    throw Object.assign(new Error('خدمة المصادقة غير مهيأة بعد. تأكد من اتصال الإنترنت.'), {
      code: 'auth/not-initialized',
    });
  }

  const { GoogleAuthProvider, signInWithPopup, signInWithRedirect } = fb.modules.authMod;
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  try {
    const cred = await signInWithPopup(fb.auth, provider);
    const fbUser = cred.user;
    setState({ authError: '' });
    syncServerTime().catch(() => {});
    return {
      uid: fbUser.uid,
      email: fbUser.email || '',
      displayName: fbUser.displayName || '',
      photoURL: fbUser.photoURL || '',
      role: resolveRoleByEmail(fbUser.email),
    };
  } catch (err) {
    const code = err?.code || '';
    const isExpectedPopupClose =
      code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request';
    if (isExpectedPopupClose) {
      console.warn('[Firebase Auth] signInWithPopup canceled:', code);
    } else {
      console.error('[Firebase Auth] signInWithPopup error:', err);
    }
    const canAutoRedirect =
      !isInIframe() &&
      (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment');

    if (canAutoRedirect) {
      await signInWithRedirect(fb.auth, provider);
      return null;
    }

    const formatted = formatFirebaseAuthError(err);
    setState({ authError: formatted.message });
    const wrapped = new Error(formatted.message);
    wrapped.code = formatted.code;
    wrapped.suggestRedirect = formatted.suggestRedirect;
    wrapped.isUserCanceled = isExpectedPopupClose;
    throw wrapped;
  }
}

export async function signInWithGoogleRedirect() {
  if (activeMode !== 'firebase') {
    return signInMock('visitor');
  }
  if (!fb.auth || !fb.modules?.authMod) {
    throw Object.assign(new Error('خدمة المصادقة غير مهيأة بعد.'), {
      code: 'auth/not-initialized',
    });
  }
  const { GoogleAuthProvider, signInWithRedirect } = fb.modules.authMod;
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  await signInWithRedirect(fb.auth, provider);
  return null;
}

export async function signInMock(accountTypeOrEmail) {
  if (!USE_MOCK) {
    throw new Error('الوضع التجريبي معطّل. يرجى تسجيل الدخول بحساب Google.');
  }
  let preset = null;
  let email = '';
  let uid = '';
  let suggestedName = '';

  if (MOCK_ACCOUNTS[accountTypeOrEmail]) {
    preset = MOCK_ACCOUNTS[accountTypeOrEmail];
    email = preset.email;
    uid = preset.uid;
    suggestedName = preset.suggestedName;
  } else {
    email = String(accountTypeOrEmail || '').trim().toLowerCase();
    if (!email || !email.includes('@')) {
      throw new Error('يرجى إدخال بريد إلكتروني صحيح للتجربة.');
    }
    const safeHash = Array.from(email).reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) >>> 0, 7);
    uid = `mock-user-${safeHash.toString(36)}`;
    suggestedName = email.split('@')[0];
  }

  const role = resolveRoleByEmail(email);
  const userObj = {
    uid,
    email,
    displayName: suggestedName,
    photoURL: '',
    role,
  };

  writeLocalSession(userObj);
  notifyAuthListeners(userObj);
  broadcastLocalEvent('auth_changed', { uid, role });
  return userObj;
}

export async function signOutUser() {
  if (activeMode === 'firebase' && fb.auth && fb.modules?.authMod) {
    await fb.modules.authMod.signOut(fb.auth);
    return;
  }
  writeLocalSession(null);
  notifyAuthListeners(null);
  broadcastLocalEvent('auth_changed', { uid: null });
}

/* ==========================================================================
   ملفات المستخدمين (مع حماية منع ترقية الدور نهائياً)
   ========================================================================== */
const FB_PROFILE_CACHE_PREFIX = 'asmaa_fb_profile_cache_v1_';

function isFirestoreOfflineError(err) {
  const code = String(err?.code || '').toLowerCase();
  const msg = String(err?.message || '').toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    msg.includes('client is offline') ||
    msg.includes('could not reach') ||
    msg.includes('backend didn\'t respond')
  );
}

function cacheFirebaseProfile(uid, profile) {
  if (!uid || !profile) return;
  try {
    const slim = {
      ...profile,
      avatarPhoto:
        typeof profile.avatarPhoto === 'string' && profile.avatarPhoto.length <= 40000
          ? profile.avatarPhoto
          : '',
      updatedAt: Date.now(),
    };
    localStorage.setItem(FB_PROFILE_CACHE_PREFIX + uid, JSON.stringify(slim));
  } catch {
    // ignore storage quota errors
  }
}

function readCachedFirebaseProfile(uid) {
  if (!uid) return null;
  try {
    const raw = localStorage.getItem(FB_PROFILE_CACHE_PREFIX + uid);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function getUserProfile(uid) {
  if (!uid) return null;

  const normalizeLoadedRole = (email, savedRole) => {
    const emailRole = resolveRoleByEmail(email);
    if (emailRole === 'admin') return 'admin';
    if (savedRole === 'asmaa' || savedRole === 'visitor') return savedRole;
    return emailRole;
  };

  if (activeMode === 'firebase' && fb.db && fb.modules?.fsMod) {
    const { doc, getDoc } = fb.modules.fsMod;
    try {
      const snap = await getDoc(doc(fb.db, 'users', uid));
      if (!snap.exists()) return null;
      const data = snap.data();
      const verifiedEmail = fb.auth?.currentUser?.email || data.email || '';
      const normalized = {
        ...data,
        uid,
        role: normalizeLoadedRole(verifiedEmail, data.role),
      };
      cacheFirebaseProfile(uid, normalized);
      return normalized;
    } catch (err) {
      if (isFirestoreOfflineError(err)) {
        console.warn('[Firestore] getUserProfile offline:', err?.message || err);
        const cached = readCachedFirebaseProfile(uid);
        if (cached) {
          const verifiedEmail = fb.auth?.currentUser?.email || cached.email || '';
          return {
            ...cached,
            uid,
            role: normalizeLoadedRole(verifiedEmail, cached.role),
            fromOfflineCache: true,
          };
        }
      } else {
        console.error('[Firestore] getUserProfile error:', err);
      }
      throw new Error(formatFirebaseError(err, 'تعذّرت قراءة ملف المستخدم'));
    }
  }

  const fromIdb = await idbGet('profiles', uid);
  if (fromIdb) {
    return { ...fromIdb, role: normalizeLoadedRole(fromIdb.email, fromIdb.role) };
  }
  const map = readLocalProfiles();
  if (map[uid]) {
    return { ...map[uid], role: normalizeLoadedRole(map[uid].email, map[uid].role) };
  }
  return null;
}

export async function saveUserProfile(user, profileInput) {
  if (!user?.uid) throw new Error('لا يوجد مستخدم مسجل حالياً.');

  const emailRole = resolveRoleByEmail(user.email);
  const chosenRole =
    emailRole === 'admin'
      ? 'admin'
      : profileInput.role === 'asmaa'
        ? 'asmaa'
        : 'visitor';
  const gender =
    chosenRole === 'asmaa'
      ? 'female'
      : profileInput.gender === 'female'
        ? 'female'
        : 'male';
  const allowedStyles = new Set([
    'asmaa_crown_gown',
    'asmaa_ribbon_dress',
    'male_classic',
    'male_casual',
    'female_modest_hijab',
    'female_chic_ponytail',
  ]);
  const fallbackStyle =
    chosenRole === 'asmaa'
      ? 'asmaa_crown_gown'
      : gender === 'female'
        ? 'female_modest_hijab'
        : 'male_classic';
  const avatarStyle = allowedStyles.has(profileInput.avatarStyle)
    ? profileInput.avatarStyle
    : fallbackStyle;

  const cleanName = String(profileInput.displayName || (chosenRole === 'asmaa' ? 'أسماء' : ''))
    .trim()
    .slice(0, 28);
  if (!cleanName) throw new Error('يرجى إدخال اسم العرض.');

  const safeAvatarPhoto =
    typeof profileInput.avatarPhoto === 'string' && profileInput.avatarPhoto.length <= 120000
      ? profileInput.avatarPhoto
      : '';

  const payload = {
    uid: user.uid,
    email: user.email || '',
    displayName: cleanName,
    avatarColor: String(profileInput.avatarColor || '#c29136').slice(0, 16),
    avatarPhoto: safeAvatarPhoto,
    role: chosenRole,
    gender,
    avatarStyle,
    onboardingDone: true,
    updatedAt: Date.now(),
  };

  if (activeMode === 'firebase' && fb.db && fb.modules?.fsMod) {
    const { doc, setDoc, serverTimestamp } = fb.modules.fsMod;
    try {
      await setDoc(
        doc(fb.db, 'users', user.uid),
        {
          ...payload,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      cacheFirebaseProfile(user.uid, payload);
      return payload;
    } catch (err) {
      console.error('[Firestore] saveUserProfile error:', err);
      throw new Error(formatFirebaseError(err, 'تعذّر حفظ بيانات الحساب'));
    }
  }

  await idbPut('profiles', payload);
  const map = readLocalProfiles();
  map[user.uid] = payload;
  writeLocalProfiles(map);
  broadcastLocalEvent('profile_updated', { uid: user.uid, displayName: payload.displayName });
  return payload;
}

/* ==========================================================================
   ضغط الصور عبر HTML5 Canvas لتخزينها مجاناً في Cloud Firestore
   أقصى بُعد 720px، جودة WebP/JPEG ~0.68، والهدف <= 120KB بعد الضغط
   ========================================================================== */
function estimateDataUrlBytes(dataUrl) {
  const commaIdx = dataUrl.indexOf(',');
  const base64Len = commaIdx >= 0 ? dataUrl.length - commaIdx - 1 : dataUrl.length;
  return Math.floor((base64Len * 3) / 4);
}

function encodeCanvasImage(canvas, quality) {
  try {
    const webp = canvas.toDataURL('image/webp', quality);
    if (webp.startsWith('data:image/webp')) {
      return { dataUrl: webp, mimeType: 'image/webp' };
    }
  } catch {
    // Fallback to JPEG below
  }
  return { dataUrl: canvas.toDataURL('image/jpeg', quality), mimeType: 'image/jpeg' };
}

export function compressImageFile(file, options = {}) {
  const maxPx = options.maxPx || SPARK_LIMITS.roomPhotoMaxPx || 720;
  const initialQuality = options.quality || SPARK_LIMITS.roomPhotoJpegQuality || 0.68;
  const targetMaxBytes = options.targetMaxBytes || SPARK_LIMITS.roomPhotoMaxBytes || 120 * 1024;

  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) {
      reject(new Error('الملف المختار ليس صورة صالحة.'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذّر قراءة الصورة.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('تعذّر معالجة الصورة.'));
      img.onload = () => {
        let curMaxPx = maxPx;
        let q = initialQuality;
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');

        let dataUrl = '';
        for (let attempt = 0; attempt < 8; attempt++) {
          const scale = Math.min(1, curMaxPx / Math.max(img.width, img.height));
          const targetW = Math.max(1, Math.round(img.width * scale));
          const targetH = Math.max(1, Math.round(img.height * scale));
          canvas.width = targetW;
          canvas.height = targetH;
          ctx.clearRect(0, 0, targetW, targetH);
          ctx.drawImage(img, 0, 0, targetW, targetH);

          const encoded = encodeCanvasImage(canvas, q);
          dataUrl = encoded.dataUrl;
          if (!targetMaxBytes || estimateDataUrlBytes(dataUrl) <= targetMaxBytes) {
            break;
          }
          q = Math.max(0.38, q - 0.08);
          if (attempt >= 2) curMaxPx = Math.max(320, Math.round(curMaxPx * 0.82));
        }

        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('تعذّر تحويل التسجيل الصوتي إلى Data URL.'));
    reader.readAsDataURL(blob);
  });
}

/* ==========================================================================
   غرفة الزائر الشخصية (Cloud Firestore فقط — بدون Firebase Storage نهائياً)
   - المستند الرئيسي: rooms/{year}/items/{uid} (بيانات خفيفة بدون وسائط ثقيلة)
   - صور الزوار:      rooms/{year}/items/{uid}/photos/slot_1..3
   - التسجيل الصوتي:  rooms/{year}/items/{uid}/audio/voice (+ أجزاء إن تجاوز 850KB)
   (ملاحظة: طبقة /items/ ضرورية لأن Firestore يشترط عدداً زوجياً من المقاطع لمسار المستند)
   ========================================================================== */
function makeEmptyRoom(uid, year = 2027, ownerName = '') {
  return {
    id: `${year}_${uid}`,
    uid,
    year: Number(year),
    ownerName,
    avatarColor: '#2c7a7b',
    photos: ['', '', ''],
    photoSlots: [false, false, false],
    photoCount: 0,
    hasVoice: false,
    voiceUrl: '',
    voiceDurationSec: 0,
    voiceChunks: 0,
    letter: '',
    updatedAt: Date.now(),
  };
}

function roomDocRef(year, uid) {
  const { doc } = fb.modules.fsMod;
  return doc(fb.db, 'rooms', String(year), 'items', uid);
}

function roomPhotoDocRef(year, uid, slotOneBased) {
  const { doc } = fb.modules.fsMod;
  return doc(fb.db, 'rooms', String(year), 'items', uid, 'photos', `slot_${slotOneBased}`);
}

function roomAudioDocRef(year, uid, docId = 'voice') {
  const { doc } = fb.modules.fsMod;
  return doc(fb.db, 'rooms', String(year), 'items', uid, 'audio', docId);
}

async function fetchRoomMediaFromFirestore(year, uid, metaData = {}) {
  const { getDoc } = fb.modules.fsMod;
  const photos = ['', '', ''];
  let voiceUrl = '';

  // جلب الصور الثلاث بالتوازي (Lazy Load عند دخول الغرفة فقط)
  const photoPromises = [1, 2, 3].map(async (slot) => {
    try {
      const pSnap = await getDoc(roomPhotoDocRef(year, uid, slot));
      if (pSnap.exists()) {
        const pd = pSnap.data();
        if (typeof pd?.dataUrl === 'string') {
          photos[slot - 1] = pd.dataUrl;
        }
      }
    } catch (err) {
      console.warn(`[Firestore] Photo slot_${slot} load warning:`, err);
    }
  });

  // جلب التسجيل الصوتي (ومعاد تجميع الأجزاء إن وُجدت)
  const voicePromise = (async () => {
    if (!metaData.hasVoice) return;
    try {
      const aSnap = await getDoc(roomAudioDocRef(year, uid, 'voice'));
      if (!aSnap.exists()) return;
      const ad = aSnap.data() || {};
      const totalChunks = Number(ad.totalChunks || 1);
      if (totalChunks <= 1 && typeof ad.dataUrl === 'string') {
        voiceUrl = ad.dataUrl;
      } else if (totalChunks > 1) {
        const chunkSnaps = await Promise.all(
          Array.from({ length: totalChunks }, (_, idx) =>
            getDoc(roomAudioDocRef(year, uid, `voice_chunk_${idx}`))
          )
        );
        const joined = chunkSnaps
          .map((s) => (s.exists() ? String(s.data()?.data || '') : ''))
          .join('');
        if (joined) voiceUrl = joined;
      }
    } catch (err) {
      console.warn('[Firestore] Voice audio load warning:', err);
    }
  })();

  await Promise.all([...photoPromises, voicePromise]);
  return { photos, voiceUrl };
}

export async function getVisitorRoom(year = 2027, uid, options = {}) {
  const { includeMedia = true } = options;
  if (!uid) return null;
  const roomKey = `${year}_${uid}`;

  if (activeMode === 'firebase' && fb.db && fb.modules?.fsMod) {
    const { getDoc } = fb.modules.fsMod;
    try {
      const snap = await getDoc(roomDocRef(year, uid));
      if (!snap.exists()) return makeEmptyRoom(uid, year);
      const d = snap.data() || {};
      const base = {
        ...makeEmptyRoom(uid, year, d.ownerName || ''),
        ...d,
        year: Number(year),
        uid,
        photoSlots: Array.isArray(d.photoSlots)
          ? [Boolean(d.photoSlots[0]), Boolean(d.photoSlots[1]), Boolean(d.photoSlots[2])]
          : [false, false, false],
        photos: Array.isArray(d.photos)
          ? [d.photos[0] || '', d.photos[1] || '', d.photos[2] || '']
          : ['', '', ''],
        hasVoice: Boolean(d.hasVoice || d.voiceUrl),
        voiceUrl: typeof d.voiceUrl === 'string' ? d.voiceUrl : '',
        updatedAt:
          typeof d.updatedAt?.toMillis === 'function'
            ? d.updatedAt.toMillis()
            : Number(d.updatedAt || Date.now()),
      };

      if (includeMedia) {
        const media = await fetchRoomMediaFromFirestore(year, uid, base);
        // دعم أي صور أو صوت قديم إن كان مخزناً في المستند الرئيسي سابقاً
        base.photos = media.photos.map((p, idx) => p || base.photos[idx] || '');
        if (media.voiceUrl) base.voiceUrl = media.voiceUrl;
        base.photoSlots = base.photos.map((p) => Boolean(p));
        base.photoCount = base.photoSlots.filter(Boolean).length;
        base.hasVoice = Boolean(base.voiceUrl);
      }

      return base;
    } catch (err) {
      console.error('[Firestore] getVisitorRoom error:', err);
      throw new Error(formatFirebaseError(err, 'تعذّر تحميل بيانات الغرفة'));
    }
  }

  const saved = await idbGet('rooms', roomKey);
  if (!saved) return makeEmptyRoom(uid, year);
  return {
    ...makeEmptyRoom(uid, year, saved.ownerName || ''),
    ...saved,
    photos: Array.isArray(saved.photos)
      ? [saved.photos[0] || '', saved.photos[1] || '', saved.photos[2] || '']
      : ['', '', ''],
  };
}

async function persistRoomMetaDoc(user, year, metaPatch) {
  const { setDoc, serverTimestamp } = fb.modules.fsMod;
  const existingSnap = await getVisitorRoom(year, user.uid, { includeMedia: false });
  const photoSlots = Array.isArray(metaPatch.photoSlots)
    ? [Boolean(metaPatch.photoSlots[0]), Boolean(metaPatch.photoSlots[1]), Boolean(metaPatch.photoSlots[2])]
    : existingSnap.photoSlots || [false, false, false];
  const photoCount = photoSlots.filter(Boolean).length;
  const hasVoice =
    typeof metaPatch.hasVoice === 'boolean' ? metaPatch.hasVoice : Boolean(existingSnap.hasVoice);
  const voiceDurationSec =
    typeof metaPatch.voiceDurationSec === 'number'
      ? Math.min(SPARK_LIMITS.maxVoiceDurationSec, Math.round(metaPatch.voiceDurationSec))
      : Number(existingSnap.voiceDurationSec || 0);
  const voiceChunks =
    typeof metaPatch.voiceChunks === 'number'
      ? metaPatch.voiceChunks
      : Number(existingSnap.voiceChunks || 0);
  const cleanLetter =
    typeof metaPatch.letter === 'string'
      ? metaPatch.letter.trim().slice(0, 500)
      : String(existingSnap.letter || '');

  const metaDoc = {
    uid: user.uid,
    year: Number(year),
    ownerName: String(metaPatch.ownerName || existingSnap.ownerName || user.displayName || 'ضيف').slice(0, 40),
    avatarColor: String(metaPatch.avatarColor || existingSnap.avatarColor || '#2c7a7b').slice(0, 16),
    photoSlots,
    photoCount,
    hasVoice,
    voiceDurationSec,
    voiceChunks,
    letter: cleanLetter,
    updatedAt: serverTimestamp(),
  };

  await setDoc(roomDocRef(year, user.uid), metaDoc, { merge: true });
  return {
    ...existingSnap,
    ...metaDoc,
    id: `${year}_${user.uid}`,
    updatedAt: Date.now(),
  };
}

export async function saveVisitorRoomPhoto(user, year, frameIndex, file, ownerName) {
  if (!user?.uid) throw new Error('يجب تسجيل الدخول أولاً.');
  if (frameIndex < 0 || frameIndex > 2) throw new Error('رقم البرواز غير صحيح.');

  // ضغط إجباري عبر Canvas: أقصى بُعد 720px وجودة WebP/JPEG ~0.68 والهدف <= 120KB
  const compressedDataUrl = await compressImageFile(file, {
    maxPx: SPARK_LIMITS.roomPhotoMaxPx,
    quality: SPARK_LIMITS.roomPhotoJpegQuality,
    targetMaxBytes: SPARK_LIMITS.roomPhotoMaxBytes,
  });

  const sizeBytes = estimateDataUrlBytes(compressedDataUrl);
  const slotOneBased = frameIndex + 1;
  const mimeMatch = compressedDataUrl.match(/^data:([^;]+);/);
  const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';

  if (activeMode === 'firebase' && fb.db && fb.modules?.fsMod) {
    const { setDoc, serverTimestamp } = fb.modules.fsMod;
    try {
      // 1. حفظ الصورة في مستند فرعي مستقل لتفادي حد 1MB للمستند الرئيسي
      await setDoc(roomPhotoDocRef(year, user.uid, slotOneBased), {
        slot: slotOneBased,
        uid: user.uid,
        year: Number(year),
        mimeType,
        sizeBytes,
        dataUrl: compressedDataUrl,
        updatedAt: serverTimestamp(),
      });

      // 2. تحديث البيانات الخفيفة في المستند الرئيسي للغرفة
      const currentMeta = await getVisitorRoom(year, user.uid, { includeMedia: true });
      const nextSlots = [...(currentMeta.photoSlots || [false, false, false])];
      nextSlots[frameIndex] = true;
      const nextPhotos = [...(currentMeta.photos || ['', '', ''])];
      nextPhotos[frameIndex] = compressedDataUrl;

      const savedMeta = await persistRoomMetaDoc(user, year, {
        ownerName,
        photoSlots: nextSlots,
      });

      return {
        room: { ...savedMeta, photos: nextPhotos, voiceUrl: currentMeta.voiceUrl || '' },
        sizeKb: Math.max(1, Math.round(sizeBytes / 1024)),
      };
    } catch (err) {
      console.error('[Firestore] saveVisitorRoomPhoto error:', err);
      throw new Error(formatFirebaseError(err, 'تعذّر حفظ الصورة في Firestore'));
    }
  }

  const existing = await getVisitorRoom(year, user.uid);
  const nextPhotos = [...existing.photos];
  nextPhotos[frameIndex] = compressedDataUrl;
  const merged = {
    ...existing,
    ownerName: ownerName || existing.ownerName || user.displayName || 'ضيف',
    photos: nextPhotos,
    photoSlots: nextPhotos.map(Boolean),
    photoCount: nextPhotos.filter(Boolean).length,
    updatedAt: Date.now(),
  };
  await idbPut('rooms', merged);
  broadcastLocalEvent('room_updated', { year, uid: user.uid });
  return { room: merged, sizeKb: Math.max(1, Math.round(sizeBytes / 1024)) };
}

export async function saveVisitorRoomVoice(user, year, voicePayload, ownerName) {
  if (!user?.uid) throw new Error('يجب تسجيل الدخول أولاً.');
  const { blob, mimeType = 'audio/webm', durationSec = 0 } = voicePayload || {};
  if (!blob) throw new Error('لا يوجد تسجيل صوتي للحفظ.');

  const dataUrl = await blobToDataUrl(blob);
  const safeDuration = Math.min(SPARK_LIMITS.maxVoiceDurationSec, Math.round(durationSec));
  const maxSingleChars = SPARK_LIMITS.maxVoiceDataUrlBytes || 850 * 1024;
  const chunkChars = SPARK_LIMITS.voiceChunkChars || 650000;
  const sizeBytes = estimateDataUrlBytes(dataUrl);

  if (dataUrl.length > chunkChars * 4) {
    throw new Error('التسجيل الصوتي أكبر من الحد المسموح. يرجى تسجيل رسالة أقصر (حتى 40 ثانية).');
  }

  if (activeMode === 'firebase' && fb.db && fb.modules?.fsMod) {
    const { setDoc, serverTimestamp } = fb.modules.fsMod;
    try {
      let totalChunks = 1;
      if (dataUrl.length <= maxSingleChars) {
        // حفظ مباشر في مستند فرعي واحد rooms/{year}/items/{uid}/audio/voice
        await setDoc(roomAudioDocRef(year, user.uid, 'voice'), {
          uid: user.uid,
          year: Number(year),
          mimeType,
          durationSec: safeDuration,
          sizeBytes,
          totalChunks: 1,
          dataUrl,
          updatedAt: serverTimestamp(),
        });
      } else {
        // تقسيم تلقائي إلى أجزاء <= 650KB لضمان عدم تجاوز حد 1MB للمستند الواحد في Firestore
        const parts = [];
        for (let i = 0; i < dataUrl.length; i += chunkChars) {
          parts.push(dataUrl.slice(i, i + chunkChars));
        }
        totalChunks = parts.length;
        await Promise.all(
          parts.map((part, idx) =>
            setDoc(roomAudioDocRef(year, user.uid, `voice_chunk_${idx}`), {
              uid: user.uid,
              year: Number(year),
              index: idx,
              data: part,
              updatedAt: serverTimestamp(),
            })
          )
        );
        await setDoc(roomAudioDocRef(year, user.uid, 'voice'), {
          uid: user.uid,
          year: Number(year),
          mimeType,
          durationSec: safeDuration,
          sizeBytes,
          totalChunks,
          dataUrl: '',
          updatedAt: serverTimestamp(),
        });
      }

      const currentFull = await getVisitorRoom(year, user.uid, { includeMedia: true });
      const savedMeta = await persistRoomMetaDoc(user, year, {
        ownerName,
        hasVoice: true,
        voiceDurationSec: safeDuration,
        voiceChunks: totalChunks,
      });

      return {
        ...savedMeta,
        photos: currentFull.photos,
        voiceUrl: dataUrl,
        voiceDurationSec: safeDuration,
      };
    } catch (err) {
      console.error('[Firestore] saveVisitorRoomVoice error:', err);
      throw new Error(formatFirebaseError(err, 'تعذّر حفظ التسجيل الصوتي في Firestore'));
    }
  }

  const existing = await getVisitorRoom(year, user.uid);
  const merged = {
    ...existing,
    ownerName: ownerName || existing.ownerName || user.displayName || 'ضيف',
    hasVoice: true,
    voiceUrl: dataUrl,
    voiceDurationSec: safeDuration,
    updatedAt: Date.now(),
  };
  await idbPut('rooms', merged);
  broadcastLocalEvent('room_updated', { year, uid: user.uid });
  return merged;
}

export async function saveVisitorRoomLetter(user, year, letterText, ownerName) {
  if (!user?.uid) throw new Error('يجب تسجيل الدخول أولاً.');
  const clean = String(letterText || '').trim().slice(0, 500);

  if (activeMode === 'firebase' && fb.db && fb.modules?.fsMod) {
    try {
      const currentFull = await getVisitorRoom(year, user.uid, { includeMedia: true });
      const savedMeta = await persistRoomMetaDoc(user, year, {
        ownerName,
        letter: clean,
      });
      return {
        ...savedMeta,
        photos: currentFull.photos,
        voiceUrl: currentFull.voiceUrl,
      };
    } catch (err) {
      console.error('[Firestore] saveVisitorRoomLetter error:', err);
      throw new Error(formatFirebaseError(err, 'تعذّر حفظ الرسالة في Firestore'));
    }
  }

  const existing = await getVisitorRoom(year, user.uid);
  const merged = {
    ...existing,
    ownerName: ownerName || existing.ownerName || user.displayName || 'ضيف',
    letter: clean,
    updatedAt: Date.now(),
  };
  await idbPut('rooms', merged);
  broadcastLocalEvent('room_updated', { year, uid: user.uid });
  return merged;
}

/* ==========================================================================
   المرحلة 4: قائمة غرف السنة (تقرأ البيانات الخفيفة فقط — Lazy Load للوسائط)
   ========================================================================== */
function makeIllustratedCardDataUrl(title, subtitle, c1, c2, accentHex) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${c1}"/>
        <stop offset="100%" stop-color="${c2}"/>
      </linearGradient>
    </defs>
    <rect width="800" height="600" fill="url(#bg)"/>
    <circle cx="140" cy="130" r="90" fill="${accentHex}" opacity="0.22"/>
    <circle cx="670" cy="480" r="120" fill="${accentHex}" opacity="0.2"/>
    <rect x="34" y="34" width="732" height="532" rx="28" fill="none" stroke="${accentHex}" stroke-width="6" opacity="0.72"/>
    <polygon points="400,115 415,155 458,155 423,180 436,222 400,196 364,222 377,180 342,155 385,155" fill="${accentHex}" opacity="0.9"/>
    <text x="400" y="325" text-anchor="middle" direction="rtl" fill="#2e2116" font-family="IBM Plex Sans Arabic, Tahoma, sans-serif" font-size="48" font-weight="700">${title}</text>
    <text x="400" y="395" text-anchor="middle" direction="rtl" fill="#5e452d" font-family="IBM Plex Sans Arabic, Tahoma, sans-serif" font-size="28" font-weight="600">${subtitle}</text>
    <text x="400" y="515" text-anchor="middle" direction="rtl" fill="#7c5b28" font-family="IBM Plex Sans Arabic, Tahoma, sans-serif" font-size="22" opacity="0.85">ذكرى خاصة لعالم أسماء — ٢٠٢٧</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const MOCK_CORRIDOR_SEED_2027 = [
  {
    uid: 'mock-friend-sara',
    ownerName: 'سارة',
    avatarColor: '#b85d6c',
    letter: 'كل سنة وإنتِ طيبة يا أسماء يا أحلى أخت وصاحبة! 19 سنة من الضحك والجدعنة، ربنا يحقق لك كل أحلامك ويفرح قلبك دايماً.',
    photos: [
      ['أحلى ضحكة سوا', 'قهوة الصبح وحكاياتنا', '#fcebd5', '#ecc7a8', '#b85d6c'],
      ['ذكرى الصيف', 'يوم البحر اللي مش هننساه', '#e6f3f2', '#c8e0df', '#2c7a7b'],
      ['عام الـ 19', 'يا رب دايماً منورة حياتنا', '#fdf3d9', '#f0d89d', '#c29136'],
    ],
  },
];

async function ensureMockRoomsSeeded(year = 2027) {
  if (!USE_MOCK || activeMode !== 'mock' || Number(year) !== 2027) return;
  const existing = await idbGetAll('rooms');
  const existingIds = new Set(existing.map((r) => r.id));

  for (const seed of MOCK_CORRIDOR_SEED_2027) {
    const id = `${year}_${seed.uid}`;
    if (existingIds.has(id)) continue;
    await idbPut('rooms', {
      id,
      uid: seed.uid,
      year: 2027,
      ownerName: seed.ownerName,
      avatarColor: seed.avatarColor,
      photos: seed.photos.map(([t, s, c1, c2, a]) =>
        makeIllustratedCardDataUrl(t, s, c1, c2, a)
      ),
      voiceUrl: '',
      voiceDurationSec: 0,
      letter: seed.letter,
      updatedAt: Date.now(),
    });
  }
}

export async function listRoomsByYear(year = 2027) {
  if (activeMode === 'firebase' && fb.db && fb.modules?.fsMod) {
    const { collection, getDocs } = fb.modules.fsMod;
    try {
      const snap = await getDocs(collection(fb.db, 'rooms', String(year), 'items'));
      const list = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data() || {};
        const photoCount =
          typeof d.photoCount === 'number'
            ? d.photoCount
            : Array.isArray(d.photoSlots)
              ? d.photoSlots.filter(Boolean).length
              : Array.isArray(d.photos)
                ? d.photos.filter(Boolean).length
                : 0;
        list.push({
          uid: docSnap.id,
          year: Number(year),
          ownerName: d.ownerName || 'صديق',
          avatarColor: d.avatarColor || '#2c7a7b',
          photoCount,
          hasVoice: Boolean(d.hasVoice || d.voiceUrl),
          hasLetter: Boolean(String(d.letter || '').trim()),
          updatedAt:
            typeof d.updatedAt?.toMillis === 'function'
              ? d.updatedAt.toMillis()
              : Number(d.updatedAt || 0),
        });
      });
      return list.sort((a, b) => a.ownerName.localeCompare(b.ownerName, 'ar'));
    } catch (err) {
      console.error('[Firestore] listRoomsByYear error:', err);
      throw new Error(formatFirebaseError(err, 'تعذّر جلب قائمة غرف السنة'));
    }
  }

  await ensureMockRoomsSeeded(year);
  const all = await idbGetAll('rooms');
  return all
    .filter((r) => Number(r.year) === Number(year))
    .map((r) => ({
      uid: r.uid,
      year: Number(r.year),
      ownerName: r.ownerName || 'صديق',
      avatarColor: r.avatarColor || '#2c7a7b',
      photoCount: Array.isArray(r.photos) ? r.photos.filter(Boolean).length : 0,
      hasVoice: Boolean(r.voiceUrl),
      hasLetter: Boolean(String(r.letter || '').trim()),
      updatedAt: Number(r.updatedAt || 0),
    }))
    .sort((a, b) => a.ownerName.localeCompare(b.ownerName, 'ar'));
}

function readLocalVisitedMap(year) {
  try {
    const raw = localStorage.getItem(`${STORAGE_VISITED_PREFIX}${year}`);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function writeLocalVisitedMap(year, map) {
  try {
    localStorage.setItem(`${STORAGE_VISITED_PREFIX}${year}`, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export async function getVisitedRooms(year = 2027) {
  if (activeMode === 'firebase' && fb.db && fb.modules?.fsMod && fb.auth?.currentUser) {
    try {
      const { doc, getDoc } = fb.modules.fsMod;
      const snap = await getDoc(doc(fb.db, 'visitedRooms', `${year}_${fb.auth.currentUser.uid}`));
      if (!snap.exists()) return {};
      return snap.data()?.rooms || {};
    } catch (err) {
      console.warn('[Firestore] getVisitedRooms note:', err?.code || err);
      return {};
    }
  }
  return readLocalVisitedMap(year);
}

export async function markRoomVisited(year = 2027, roomUid, meta = {}) {
  if (!roomUid) return { visitedMap: {}, isFirstVisit: false };
  const current = await getVisitedRooms(year);
  const isFirstVisit = !current[roomUid];
  const next = {
    ...current,
    [roomUid]: {
      ownerName: meta.ownerName || current[roomUid]?.ownerName || 'صديق',
      visitedAt: current[roomUid]?.visitedAt || Date.now(),
    },
  };

  if (activeMode === 'firebase' && fb.db && fb.modules?.fsMod && fb.auth?.currentUser) {
    const { doc, setDoc, serverTimestamp } = fb.modules.fsMod;
    await setDoc(
      doc(fb.db, 'visitedRooms', `${year}_${fb.auth.currentUser.uid}`),
      {
        year: Number(year),
        visitorUid: fb.auth.currentUser.uid,
        rooms: next,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } else {
    writeLocalVisitedMap(year, next);
    broadcastLocalEvent('visited_updated', { year, roomUid });
  }

  return { visitedMap: next, isFirstVisit };
}

/* ==========================================================================
   المرحلة 5: حفظ حالة نفخ التورتة (candlesBlown)
   ========================================================================== */
export async function getCelebrationState(year = 2027) {
  if (activeMode === 'firebase' && fb.db && fb.modules?.fsMod && fb.auth?.currentUser) {
    try {
      const { doc, getDoc } = fb.modules.fsMod;
      const snap = await getDoc(doc(fb.db, 'celebration', `${year}_${fb.auth.currentUser.uid}`));
      if (!snap.exists()) return { candlesBlown: false, blownAt: 0 };
      const d = snap.data() || {};
      return {
        candlesBlown: Boolean(d.candlesBlown),
        blownAt:
          typeof d.blownAt?.toMillis === 'function' ? d.blownAt.toMillis() : Number(d.blownAt || 0),
      };
    } catch (err) {
      console.warn('[Firestore] getCelebrationState note:', err?.code || err);
      return { candlesBlown: false, blownAt: 0 };
    }
  }

  try {
    const raw = localStorage.getItem(`${STORAGE_CELEBRATION_PREFIX}${year}`);
    if (!raw) return { candlesBlown: false, blownAt: 0 };
    const parsed = JSON.parse(raw);
    return { candlesBlown: Boolean(parsed.candlesBlown), blownAt: Number(parsed.blownAt || 0) };
  } catch {
    return { candlesBlown: false, blownAt: 0 };
  }
}

export async function saveCandlesBlownState(year = 2027, blown = true) {
  const payload = {
    year: Number(year),
    candlesBlown: Boolean(blown),
    blownAt: Date.now(),
  };

  if (activeMode === 'firebase' && fb.db && fb.modules?.fsMod && fb.auth?.currentUser) {
    const { doc, setDoc, serverTimestamp } = fb.modules.fsMod;
    await setDoc(
      doc(fb.db, 'celebration', `${year}_${fb.auth.currentUser.uid}`),
      {
        ...payload,
        visitorUid: fb.auth.currentUser.uid,
        blownAt: serverTimestamp(),
      },
      { merge: true }
    );
  } else {
    try {
      localStorage.setItem(`${STORAGE_CELEBRATION_PREFIX}${year}`, JSON.stringify(payload));
    } catch {
      // ignore
    }
    broadcastLocalEvent('celebration_updated', payload);
  }

  return payload;
}

/* ==========================================================================
   حائط ذكريات أسماء (Cloud Firestore فقط — بدون Firebase Storage نهائياً)
   ========================================================================== */
const STORAGE_MEMORY_WALL_PREFIX = 'asmaa_memory_wall_v1_';
const MEMORY_WALL_MAX_TEXT = 400;
const MEMORY_WALL_MAX_VOICE_SEC = 25;
const MEMORY_WALL_MAX_VOICE_DATA_URL_CHARS = 640000;

function readLocalMemoryWall(year) {
  try {
    const raw = localStorage.getItem(`${STORAGE_MEMORY_WALL_PREFIX}${year}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalMemoryWall(year, items) {
  try {
    localStorage.setItem(`${STORAGE_MEMORY_WALL_PREFIX}${year}`, JSON.stringify(items));
  } catch {
    // ignore quota errors in local fallback
  }
}

function normalizeMemoryDoc(id, year, d = {}) {
  const createdAtMs =
    typeof d.createdAt?.toMillis === 'function'
      ? d.createdAt.toMillis()
      : Number(d.createdAtMs || d.createdAt || Date.now());
  return {
    id: String(d.id || id),
    year: Number(d.year || year),
    authorUid: String(d.authorUid || ''),
    authorName: String(d.authorName || 'صديق'),
    authorRole: String(d.authorRole || 'visitor'),
    authorColor: String(d.authorColor || '#8c6218'),
    text: String(d.text || ''),
    hasPhoto: Boolean(d.hasPhoto),
    hasVoice: Boolean(d.hasVoice),
    voiceDurationSec: Number(d.voiceDurationSec || 0),
    photoThumb: typeof d.photoThumb === 'string' ? d.photoThumb : '',
    createdAtMs,
  };
}

export function subscribeMemoryWall(year = 2027, onUpdate = () => {}, onError = () => {}) {
  const yearStr = String(year);
  if (activeMode === 'firebase' && fb.db && fb.modules?.fsMod) {
    const { collection, query, orderBy, limit, onSnapshot } = fb.modules.fsMod;
    try {
      const colRef = collection(fb.db, 'memoryWall', yearStr, 'items');
      const q = query(colRef, orderBy('createdAt', 'desc'), limit(50));
      const unsub = onSnapshot(
        q,
        (snap) => {
          const items = snap.docs
            .map((docSnap) => normalizeMemoryDoc(docSnap.id, year, docSnap.data()))
            .sort((a, b) => b.createdAtMs - a.createdAtMs);
          onUpdate(items);
        },
        (err) => {
          console.warn('[MemoryWall] Firestore subscribe warning:', err?.code || err);
          onError(err);
        }
      );
      return unsub;
    } catch (err) {
      console.warn('[MemoryWall] Firestore subscribe init error:', err?.code || err);
      onError(err);
      return () => {};
    }
  }

  // Fallback محلي فقط عند تشغيل وضع التجربة غير المتصل
  const emitLocal = () => {
    const items = readLocalMemoryWall(year)
      .map((item) => normalizeMemoryDoc(item.id, year, item))
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
    onUpdate(items);
  };
  emitLocal();
  const unsubLocal = subscribeCrossTab((evt) => {
    if (evt?.type === 'memory_wall_updated' && Number(evt.data?.year) === Number(year)) {
      emitLocal();
    }
  });
  return unsubLocal;
}

export async function addMemoryWallItem(
  user,
  profile,
  year = 2027,
  { text = '', imageFile = null, voiceBlob = null, voiceUrl = '', voiceDurationSec = 0 } = {}
) {
  if (!user?.uid) throw new Error('يجب تسجيل الدخول أولاً لنشر ذكرى.');

  const cleanText = String(text || '').trim().slice(0, MEMORY_WALL_MAX_TEXT);
  if (!cleanText) {
    throw new Error('اكتب رسالة تهنئة لأسماء قبل النشر.');
  }

  let photoThumb = '';
  let photoDataUrl = '';
  if (imageFile) {
    const [thumbUrl, fullUrl] = await Promise.all([
      compressImageFile(imageFile, {
        maxPx: 260,
        quality: 0.56,
        targetMaxBytes: 24 * 1024,
      }),
      compressImageFile(imageFile, {
        maxPx: 720,
        quality: 0.68,
        targetMaxBytes: 120 * 1024,
      }),
    ]);
    photoThumb = thumbUrl.length <= 44000 ? thumbUrl : '';
    if (fullUrl.length > 218000) {
      throw new Error('حجم الصورة بعد الضغط لا يزال كبيراً. اختر صورة أخرى أصغر.');
    }
    photoDataUrl = fullUrl;
  }

  let audioDataUrl = '';
  let safeVoiceDur = 0;
  if (voiceBlob || voiceUrl) {
    audioDataUrl = voiceBlob ? await blobToDataUrl(voiceBlob) : String(voiceUrl);
    if (audioDataUrl.length > MEMORY_WALL_MAX_VOICE_DATA_URL_CHARS) {
      throw new Error('التسجيل الصوتي طويل أو حجمه أكبر من الحد المسموح لحائط الذكريات.');
    }
    safeVoiceDur = Math.max(0, Math.min(MEMORY_WALL_MAX_VOICE_SEC, Math.round(Number(voiceDurationSec || 0))));
  }

  const yearNum = Number(year);
  const yearStr = String(yearNum);
  const authorName = String(profile?.displayName || user.displayName || 'صديق').trim().slice(0, 40) || 'صديق';
  const rawRole = String(profile?.role || user.role || 'visitor');
  const authorRole = rawRole === 'asmaa' || rawRole === 'admin' ? rawRole : 'visitor';
  const authorColor = String(profile?.avatarColor || '#8c6218').slice(0, 16);

  if (activeMode === 'firebase' && fb.db && fb.modules?.fsMod) {
    const { doc, collection, setDoc, serverTimestamp } = fb.modules.fsMod;
    const itemRef = doc(collection(fb.db, 'memoryWall', yearStr, 'items'));
    const memoryId = itemRef.id;

    const metaPayload = {
      id: memoryId,
      year: yearNum,
      authorUid: user.uid,
      authorName,
      authorRole,
      authorColor,
      text: cleanText,
      hasPhoto: Boolean(photoDataUrl),
      hasVoice: Boolean(audioDataUrl),
      voiceDurationSec: safeVoiceDur,
      photoThumb,
      createdAt: serverTimestamp(),
      createdAtMs: Date.now(),
    };

    await setDoc(itemRef, metaPayload);

    const mediaWrites = [];
    if (photoDataUrl) {
      mediaWrites.push(
        setDoc(doc(fb.db, 'memoryWall', yearStr, 'items', memoryId, 'media', 'photo'), {
          authorUid: user.uid,
          year: yearNum,
          dataUrl: photoDataUrl,
        })
      );
    }
    if (audioDataUrl) {
      mediaWrites.push(
        setDoc(doc(fb.db, 'memoryWall', yearStr, 'items', memoryId, 'media', 'audio'), {
          authorUid: user.uid,
          year: yearNum,
          dataUrl: audioDataUrl,
          durationSec: safeVoiceDur,
        })
      );
    }
    if (mediaWrites.length > 0) {
      await Promise.all(mediaWrites);
    }

    return normalizeMemoryDoc(memoryId, yearNum, metaPayload);
  }

  // Fallback محلي فقط في وضع التجربة غير المتصل
  const memoryId = `mw_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const localItem = {
    id: memoryId,
    year: yearNum,
    authorUid: user.uid,
    authorName,
    authorRole,
    authorColor,
    text: cleanText,
    hasPhoto: Boolean(photoDataUrl),
    hasVoice: Boolean(audioDataUrl),
    voiceDurationSec: safeVoiceDur,
    photoThumb,
    photoDataUrl,
    audioDataUrl,
    createdAtMs: Date.now(),
  };
  const next = [localItem, ...readLocalMemoryWall(yearNum)].slice(0, 50);
  writeLocalMemoryWall(yearNum, next);
  broadcastLocalEvent('memory_wall_updated', { year: yearNum });
  return normalizeMemoryDoc(memoryId, yearNum, localItem);
}

export async function getMemoryWallMedia(
  year = 2027,
  memoryId,
  { hasPhoto = false, hasVoice = false } = {}
) {
  if (!memoryId || (!hasPhoto && !hasVoice)) {
    return { photoDataUrl: '', audioDataUrl: '' };
  }

  if (activeMode === 'firebase' && fb.db && fb.modules?.fsMod) {
    const { doc, getDoc } = fb.modules.fsMod;
    const yearStr = String(year);
    const out = { photoDataUrl: '', audioDataUrl: '' };
    const tasks = [];

    if (hasPhoto) {
      tasks.push(
        getDoc(doc(fb.db, 'memoryWall', yearStr, 'items', memoryId, 'media', 'photo'))
          .then((snap) => {
            if (snap.exists()) out.photoDataUrl = String(snap.data()?.dataUrl || '');
          })
          .catch((err) => console.warn('[MemoryWall] load photo warn:', err?.code || err))
      );
    }
    if (hasVoice) {
      tasks.push(
        getDoc(doc(fb.db, 'memoryWall', yearStr, 'items', memoryId, 'media', 'audio'))
          .then((snap) => {
            if (snap.exists()) out.audioDataUrl = String(snap.data()?.dataUrl || '');
          })
          .catch((err) => console.warn('[MemoryWall] load audio warn:', err?.code || err))
      );
    }
    await Promise.all(tasks);
    return out;
  }

  const found = readLocalMemoryWall(year).find((item) => item.id === memoryId);
  return {
    photoDataUrl: String(found?.photoDataUrl || ''),
    audioDataUrl: String(found?.audioDataUrl || ''),
  };
}

export async function deleteMemoryWallItem(
  year = 2027,
  memoryId,
  { hasPhoto = false, hasVoice = false } = {}
) {
  if (!memoryId) return;

  if (activeMode === 'firebase' && fb.db && fb.modules?.fsMod) {
    const { doc, deleteDoc } = fb.modules.fsMod;
    const yearStr = String(year);
    const cleanup = [];
    if (hasPhoto) {
      cleanup.push(
        deleteDoc(doc(fb.db, 'memoryWall', yearStr, 'items', memoryId, 'media', 'photo')).catch(() => {})
      );
    }
    if (hasVoice) {
      cleanup.push(
        deleteDoc(doc(fb.db, 'memoryWall', yearStr, 'items', memoryId, 'media', 'audio')).catch(() => {})
      );
    }
    if (cleanup.length) await Promise.all(cleanup);
    await deleteDoc(doc(fb.db, 'memoryWall', yearStr, 'items', memoryId));
    return;
  }

  const filtered = readLocalMemoryWall(year).filter((item) => item.id !== memoryId);
  writeLocalMemoryWall(year, filtered);
  broadcastLocalEvent('memory_wall_updated', { year: Number(year) });
}

/**
 * مرجع مساعد لوحدات الأونلاين والشات واللودو
 */
export function getFirebaseInternals() {
  return { ...fb, mode: activeMode };
}
