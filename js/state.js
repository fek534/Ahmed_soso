/**
 * عالم أسماء — رحلة الـ 19
 * js/state.js — حالة التطبيق الموحدة ومنطق حساب التوقيت المحمي والأبواب السبعة
 */

import {
  DEV_PREVIEW_ENABLED,
  PREVIEW_MODES,
  PREVIEW_TIMESTAMPS,
  YEAR_DOORS,
} from './config.js';

const initialState = {
  // وضع التشغيل: 'firebase' أو 'mock'
  backendMode: 'firebase',
  authReady: false,
  connectionStatus: 'connecting', // 'connecting' | 'connected' | 'error'
  connectionError: '',
  authError: '',

  // بيانات المستخدم الحالي
  user: null, // { uid, email, role }
  profile: null, // { uid, displayName, avatarColor, avatarPhoto, role, onboardingDone }
  needsOnboarding: false,

  // التنقل والصوت
  currentZone: 'lobby', // lobby | memoryWing | visitorRoom | corridor | cakeClimax | hall | ludo
  activeDockTab: 'doors', // 'doors' | 'memories'
  dockCollapsed: false,
  isMuted: false,

  // نظام التوقيت المحمي من التلاعب (Server Time Anti-Cheat)
  // نعتمد على performance.now() بعد المزامنة مع السيرفر لمنع الغش حتى لو عدّل المستخدم ساعة جهازه أثناء اللعب
  serverOffsetMs: 0,
  serverAnchorMs: Date.now(),
  perfAnchorMs: typeof performance !== 'undefined' ? performance.now() : 0,
  serverTimeSynced: false,
  timeSource: 'connecting', // 'rtdb' | 'firestore' | 'connecting' | 'error' | 'mock-local'

  // وضع المعاينة الزمنية (للأدمن/التطوير فقط)
  previewMode: PREVIEW_MODES.REALTIME,
  previewPerfStartMs: typeof performance !== 'undefined' ? performance.now() : 0,

  // لقطة حالة الأبواب المحسوبة لحظياً
  doorsSnapshot: [],
  effectiveNowMs: Date.now(),

  // حالة المرحلة 4 و5 (تتبّع الشموع وقفل قاعة الاحتفال الصارم)
  corridorRoomCount: 0,
  visitedRoomCount: 0,
  candlesBlown: false,
  cakeClimaxPlaying: false,

  // حالة المرحلة 6 (قاعة الاحتفال، الموسيقى، والأونلاين اللحظي)
  musicVolume: 0.42,
  onlineCount: 0,
  multiplayerMode: 'online', // 'online' | 'offline'
};

let state = { ...initialState };
const listeners = new Set();

function nowPerf() {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/**
 * التحقق مما إذا كان المستخدم الحالي مخوّلاً لرؤية واستخدام شريط وضع المعاينة الزمنية.
 * - في الإنتاج (Firebase الحقيقي): مقتصر على حساب الأدمن / هاشم فقط.
 * - في وضع التطوير المحلي (Mock): مفعّل إذا كان DEV_PREVIEW_ENABLED === true.
 */
export function canAccessDevPreview(snapshot = state) {
  if (snapshot.user?.role === 'admin') return true;
  if (snapshot.backendMode === 'mock' && DEV_PREVIEW_ENABLED) return true;
  return false;
}

/**
 * إرجاع الوقت الفعلي المعتمد (بالملي ثانية):
 * - إذا كان هناك وضع معاينة نشط (للمخوّلين فقط): يبدأ من التاريخ المحاكى ويتحرك بعداد حقيقي.
 * - في الوضع الحقيقي: يُحسب من مرساة وقت السيرفر + فرق performance.now()
 *   بحيث لا يؤثر تغيير ساعة الموبايل على فتح الأبواب مطلقاً.
 */
export function getEffectiveNowMs(snapshot = state) {
  const allowPreview = canAccessDevPreview(snapshot);
  if (allowPreview && snapshot.previewMode !== PREVIEW_MODES.REALTIME) {
    const baseMs = PREVIEW_TIMESTAMPS[snapshot.previewMode];
    if (typeof baseMs === 'number') {
      return baseMs + Math.max(0, nowPerf() - snapshot.previewPerfStartMs);
    }
  }
  const elapsedSinceSync = Math.max(0, nowPerf() - snapshot.perfAnchorMs);
  return snapshot.serverAnchorMs + elapsedSinceSync;
}

/**
 * تقسيم المدة الزمنية إلى أيام : ساعات : دقائق : ثوانٍ
 */
export function splitDurationMs(ms) {
  const safe = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(safe / 86400);
  const hours = Math.floor((safe % 86400) / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  return { days, hours, minutes, seconds };
}

/**
 * تنسيق العداد التنازلي بصيغة ثابتة دقيقة: أيام : ساعات : دقائق : ثوانٍ
 */
export function formatCountdown(ms) {
  const { days, hours, minutes, seconds } = splitDurationMs(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return `${days} : ${pad(hours)} : ${pad(minutes)} : ${pad(seconds)}`;
}

/**
 * تنسيق ساعة القاهرة (+02:00) بدقة دون الاعتماد على المنطقة الزمنية لجهاز المستخدم
 */
export function formatCairoDateTime(ms) {
  try {
    const dtf = new Intl.DateTimeFormat('ar-EG', {
      timeZone: 'Africa/Cairo',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    return dtf.format(new Date(ms));
  } catch {
    // Fallback يدوي بتوقيت UTC+2
    const cairoDate = new Date(ms + 2 * 3600 * 1000);
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(cairoDate.getUTCHours())}:${pad(cairoDate.getUTCMinutes())}:${pad(cairoDate.getUTCSeconds())}`;
  }
}

export function formatCairoFullDate(ms) {
  try {
    const dtf = new Intl.DateTimeFormat('ar-EG', {
      timeZone: 'Africa/Cairo',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    return dtf.format(new Date(ms));
  } catch {
    const cairoDate = new Date(ms + 2 * 3600 * 1000);
    return `${cairoDate.getUTCDate()}/${cairoDate.getUTCMonth() + 1}/${cairoDate.getUTCFullYear()}`;
  }
}

/**
 * حساب حالة الأبواب السبعة السنوية وفق التوقيت المعتمد.
 * - قبل 25 يناير 00:00 (+02:00): locked مع عداد تنازلي حي.
 * - من 25 يناير 00:00 حتى 25 يناير 23:59:59.999 (+02:00): open.
 * - ابتداءً من 26 يناير 00:00 (+02:00): archived (منطقة الذكريات تلقائياً).
 */
export function computeDoorsSnapshot(nowMs) {
  return YEAR_DOORS.map((door) => {
    if (nowMs < door.openAtMs) {
      const remainingMs = door.openAtMs - nowMs;
      return {
        ...door,
        status: 'locked',
        isMemoryWing: false,
        remainingMs,
        closesInMs: 0,
        countdownParts: splitDurationMs(remainingMs),
        countdownText: formatCountdown(remainingMs),
      };
    }

    if (nowMs < door.archiveAtMs) {
      const closesInMs = door.archiveAtMs - nowMs;
      return {
        ...door,
        status: 'open',
        isMemoryWing: false,
        remainingMs: 0,
        closesInMs,
        countdownParts: splitDurationMs(closesInMs),
        countdownText: formatCountdown(closesInMs),
      };
    }

    return {
      ...door,
      status: 'archived',
      isMemoryWing: true,
      remainingMs: 0,
      closesInMs: 0,
      countdownParts: { days: 0, hours: 0, minutes: 0, seconds: 0 },
      countdownText: '0 : 00 : 00 : 00',
    };
  });
}

function emit() {
  for (const listener of listeners) {
    try {
      listener(state);
    } catch (err) {
      console.error('State listener error:', err);
    }
  }
}

export function getState() {
  return state;
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setState(patch, { silent = false } = {}) {
  state = { ...state, ...patch };
  const effectiveNow = getEffectiveNowMs(state);
  state.effectiveNowMs = effectiveNow;
  state.doorsSnapshot = computeDoorsSnapshot(effectiveNow);
  if (!silent) emit();
  return state;
}

/**
 * تثبيت مرساة التوقيت المحمي من السيرفر.
 */
export function setServerTimeAnchor(serverNowMs, source = 'rtdb', synced = true) {
  const perfNow = nowPerf();
  const offset = Math.round(serverNowMs - Date.now());
  setState({
    serverAnchorMs: serverNowMs,
    perfAnchorMs: perfNow,
    serverOffsetMs: offset,
    serverTimeSynced: synced,
    timeSource: source,
  });
}

/**
 * تحديث وضع المعاينة الزمنية (مع منع غير المخوّلين في الإنتاج).
 */
export function setPreviewMode(mode) {
  const validModes = Object.values(PREVIEW_MODES);
  const nextMode = validModes.includes(mode) ? mode : PREVIEW_MODES.REALTIME;
  if (nextMode !== PREVIEW_MODES.REALTIME && !canAccessDevPreview(state)) {
    return false;
  }
  setState({
    previewMode: nextMode,
    previewPerfStartMs: nowPerf(),
  });
  return true;
}

/**
 * تحديث لقطة التوقيت والأبواب كل ثانية.
 */
export function tickClock() {
  const effectiveNow = getEffectiveNowMs(state);
  state = {
    ...state,
    effectiveNowMs: effectiveNow,
    doorsSnapshot: computeDoorsSnapshot(effectiveNow),
  };
  emit();
}

/**
 * الحصول على قائمة سنوات منطقة الذكريات المؤرشفة
 */
export function getMemoryWingDoors(snapshot = state) {
  return snapshot.doorsSnapshot.filter((d) => d.status === 'archived');
}

/**
 * دوال القفل الأمني المركزية لقاعة الاحتفال واللودو (المرحلة 5):
 * - allCandlesLit(): تتحقق أن عدد الغرف > 0 وأن جميع الغرف قد زيرت وأُضيئت شموعها.
 * - isHallUnlocked(): تسمح للزوار بالدخول للانتظار، أما أسماء فلا تفتح لها إلا بعد إنارة كل الشموع ونفخها.
 */
export function getRemainingCandlesCount(snapshot = state) {
  const total = Math.max(0, Number(snapshot.corridorRoomCount || 0));
  const visited = Math.max(0, Number(snapshot.visitedRoomCount || 0));
  return Math.max(0, total - visited);
}

export function allCandlesLit(snapshot = state) {
  const total = Number(snapshot.corridorRoomCount || 0);
  const visited = Number(snapshot.visitedRoomCount || 0);
  return total > 0 && visited >= total;
}

export function isHallUnlocked(snapshot = state) {
  if (!snapshot.user) return false;
  if (snapshot.user.role === 'asmaa') {
    return allCandlesLit(snapshot) && Boolean(snapshot.candlesBlown);
  }
  return true;
}

/**
 * إرجاع مسمى حالة الاتصال وتوقيت السيرفر للواجهة
 */
export function getTimeSourceLabel(snapshot = state) {
  if (canAccessDevPreview(snapshot) && snapshot.previewMode === PREVIEW_MODES.JAN_25_2027) {
    return 'معاينة: 25 يناير 2027';
  }
  if (canAccessDevPreview(snapshot) && snapshot.previewMode === PREVIEW_MODES.JAN_26_2027) {
    return 'معاينة: 26 يناير (الذكريات)';
  }
  if (snapshot.backendMode === 'mock') {
    return 'وضع محلي (تجريبي)';
  }
  if (snapshot.connectionStatus === 'error' || snapshot.timeSource === 'error') {
    return 'خطأ اتصال';
  }
  if (snapshot.connectionStatus === 'connected') {
    return 'متصل بالسيرفر';
  }
  return 'جاري الاتصال...';
}

/**
 * تهيئة لقطة الأبواب الأولية عند تحميل الوحدة
 */
state.effectiveNowMs = getEffectiveNowMs(state);
state.doorsSnapshot = computeDoorsSnapshot(state.effectiveNowMs);
