/**
 * عالم أسماء — رحلة الـ 19
 * js/config.js — الثوابت، إعدادات Firebase، التواريخ، نصوص الواجهة، وضع المعاينة
 */

export const APP_META = Object.freeze({
  name: 'عالم أسماء — رحلة الـ 19',
  shortName: 'عالم أسماء',
  version: '1.0.0-phase1',
  timezoneOffset: '+02:00',
  timezoneLabel: 'توقيت القاهرة (UTC+2)',
});

/**
 * تفعيل الوضع المحلي التجريبي يدوياً فقط.
 * يجب أن يكون false في التشغيل الحقيقي مع Firebase.
 */
export const USE_MOCK = false;

/**
 * إعدادات Firebase الحقيقية (Spark Plan — بدون Firebase Storage).
 * يستخدم المشروع: Auth + Cloud Firestore + Realtime Database فقط.
 */
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyCNJ8C0G1ginQg_iun-1MNbTQSFqDs9kKI',
  authDomain: 'asmaa-birthday-19.firebaseapp.com',
  databaseURL: 'https://asmaa-birthday-19-default-rtdb.europe-west1.firebasedatabase.app',
  projectId: 'asmaa-birthday-19',
  storageBucket: 'asmaa-birthday-19.firebasestorage.app',
  messagingSenderId: '157230171095',
  appId: '1:157230171095:web:e1ceb2fd361f86b96b0192',
  measurementId: 'G-J23QLWDLF3',
};

export const FIREBASE_SDK_VERSION = '10.14.1';

/**
 * هل تمت إضافة مفاتيح Firebase حقيقية (apiKey و databaseURL)؟
 */
export function isFirebaseConfigured() {
  if (USE_MOCK) return false;
  const required = ['apiKey', 'databaseURL', 'authDomain', 'projectId', 'appId'];
  return required.every((key) => {
    const val = FIREBASE_CONFIG[key];
    return (
      typeof val === 'string' &&
      val.trim().length > 8 &&
      !val.includes('YOUR_') &&
      !val.includes('PLACEHOLDER')
    );
  });
}

/**
 * قائمة إيميلات أسماء (الدور: asmaa).
 * أي إيميل غير موجود في ASMAA_ALLOWED_EMAILS أو ADMIN_EMAILS يدخل كـ visitor تلقائياً.
 */
export const ASMAA_ALLOWED_EMAILS = Object.freeze([
  'asmaa@asmaa-world.local', // للتجربة المحلية فقط
  // أضف هنا بريد Google الحقيقي لأسماء عند النشر:
  // 'asmaa.real.email@gmail.com',
]);

/**
 * قائمة إيميلات الإدارة / هاشم (الدور: admin).
 * يُسمح لها فقط بتشغيل شريط وضع المعاينة الزمنية في الإنتاج.
 */
export const ADMIN_EMAILS = Object.freeze([
  'hashem@asmaa-world.local', // للتجربة المحلية فقط
  // أضف هنا بريد Google الحقيقي لهاشم عند النشر:
  // 'hashem.real.email@gmail.com',
]);

/**
 * تفعيل شريط وضع المعاينة الزمنية في بيئة التطوير / Mock.
 * في الإنتاج (Firebase الحقيقي)، لا يظهر الشريط إلا إذا كان المستخدم admin (هاشم).
 */
export const DEV_PREVIEW_ENABLED = false;

/**
 * أوضاع المعاينة الزمنية المدعومة
 */
export const PREVIEW_MODES = Object.freeze({
  REALTIME: 'realtime',
  JAN_25_2027: 'preview_2027_01_25',
  JAN_26_2027: 'preview_2027_01_26',
});

export const PREVIEW_TIMESTAMPS = Object.freeze({
  [PREVIEW_MODES.JAN_25_2027]: Date.parse('2027-01-25T12:00:00+02:00'),
  [PREVIEW_MODES.JAN_26_2027]: Date.parse('2027-01-26T09:00:00+02:00'),
});

/**
 * جدول الأبواب السبعة السنوية (كل 25 يناير الساعة 00:00 بتوقيت القاهرة +02:00).
 * ابتداءً من 26 يناير من كل سنة تتحول غرف السنة المنتهية تلقائياً إلى archived داخل منطقة الذكريات.
 */
export const YEAR_DOORS = Object.freeze(
  [
    { age: 19, year: 2027, title: 'باب الـ 19', subtitle: 'رحلة البداية الكبرى' },
    { age: 20, year: 2028, title: 'باب الـ 20', subtitle: 'عقد جديد من النور' },
    { age: 21, year: 2029, title: 'باب الـ 21', subtitle: 'حكايات تنضج بالحب' },
    { age: 22, year: 2030, title: 'باب الـ 22', subtitle: 'عام الأحلام الكبيرة' },
    { age: 23, year: 2031, title: 'باب الـ 23', subtitle: 'ذكريات تزداد بريقاً' },
    { age: 24, year: 2032, title: 'باب الـ 24', subtitle: 'نضج وإشراق متجدد' },
    { age: 25, year: 2033, title: 'باب الـ 25', subtitle: 'اليوبيل الملكي للرحلة' },
  ].map((entry) =>
    Object.freeze({
      ...entry,
      openDateLabel: `25 يناير ${entry.year}`,
      archiveDateLabel: `26 يناير ${entry.year}`,
      openAtIso: `${entry.year}-01-25T00:00:00+02:00`,
      archiveAtIso: `${entry.year}-01-26T00:00:00+02:00`,
      openAtMs: Date.parse(`${entry.year}-01-25T00:00:00+02:00`),
      archiveAtMs: Date.parse(`${entry.year}-01-26T00:00:00+02:00`),
    })
  )
);

/**
 * ألوان الأفاتار الملكية المقترحة عند أول دخول
 */
export const AVATAR_COLORS = Object.freeze([
  { id: 'champagne', name: 'شمبانيا ذهبي', hex: '#c29136' },
  { id: 'emerald', name: 'زمردي ملكي', hex: '#1f6b52' },
  { id: 'burgundy', name: 'عنابي دافئ', hex: '#8a2c3b' },
  { id: 'teal', name: 'فيروزي هادئ', hex: '#2c7a7b' },
  { id: 'sapphire', name: 'ياقوتي أزرق', hex: '#355c8a' },
  { id: 'plum', name: 'أرجواني مخملي', hex: '#6c4170' },
  { id: 'rose', name: 'وردي خوخي', hex: '#b85d6c' },
  { id: 'bronze', name: 'برونزي عتيق', hex: '#8f5f34' },
]);

/**
 * الحسابات التجريبية السريعة في وضع Mock فقط
 */
export const MOCK_ACCOUNTS = Object.freeze({
  asmaa: Object.freeze({
    uid: 'mock-asmaa-uid',
    email: 'asmaa@asmaa-world.local',
    suggestedName: 'أسماء',
    defaultColor: '#c29136',
  }),
  visitor: Object.freeze({
    uid: 'mock-visitor-uid',
    email: 'friend@example.com',
    suggestedName: 'سارة',
    defaultColor: '#2c7a7b',
  }),
  admin: Object.freeze({
    uid: 'mock-hashem-uid',
    email: 'hashem@asmaa-world.local',
    suggestedName: 'هاشم',
    defaultColor: '#7f2e4c',
  }),
});

/**
 * قيود الأداء وباقة Firebase Spark المجانية
 */
export const SPARK_LIMITS = Object.freeze({
  avatarMaxPx: 160,
  avatarJpegQuality: 0.72,
  roomPhotoMaxPx: 720,
  roomPhotoJpegQuality: 0.68,
  roomPhotoMaxBytes: 120 * 1024,
  maxVoiceDurationSec: 40,
  voiceBitrateBps: 20000,
  maxVoiceDataUrlBytes: 850 * 1024,
  voiceChunkChars: 650000,
});

/**
 * تسميات الأدوار والمناطق باللغة العربية
 */
export const ROLE_LABELS = Object.freeze({
  asmaa: 'أسماء - صاحبة الحفلة',
  admin: 'هاشم — إدارة القصر',
  visitor: 'زائر — ضيف القصر',
});

/**
 * نماذج الشخصيات ثلاثية الأبعاد (اختياران لأسماء، واختياران للزائر الذكر، واختياران للزائرة الأنثى)
 */
export const AVATAR_STYLES = Object.freeze({
  asmaa: Object.freeze([
    Object.freeze({
      id: 'asmaa_crown_gown',
      name: 'فستان حفلة وتاج ملكي',
      desc: 'فستان سهرة منفوش بطبقات ذهبية مع تاج مرصّع وشعر طويل',
      defaultColor: '#e8c98e',
      accentColor: '#8a2c3b',
      gender: 'female',
    }),
    Object.freeze({
      id: 'asmaa_ribbon_dress',
      name: 'فستان ناعم بسلسلة وربطة شعر',
      desc: 'فستان ميدي بكسرات أنيقة وأكمام منتفخة مع فيونكة شعر وعقد لؤلؤي',
      defaultColor: '#d98a98',
      accentColor: '#f3dfb6',
      gender: 'female',
    }),
  ]),
  male: Object.freeze([
    Object.freeze({
      id: 'male_classic',
      name: 'بدلة كلاسيكية أنيقة',
      desc: 'سترة رسمية وقميص وربطة عنق مع بنطال كلاسيكي',
      defaultColor: '#355c8a',
      accentColor: '#1f242c',
      gender: 'male',
    }),
    Object.freeze({
      id: 'male_casual',
      name: 'إطلالة كاجوال عصرية',
      desc: 'جاكيت كاجوال بقبعة رأس عصرية وحذاء رياضي',
      defaultColor: '#1f6b52',
      accentColor: '#2f3540',
      gender: 'male',
    }),
  ]),
  female: Object.freeze([
    Object.freeze({
      id: 'female_modest_hijab',
      name: 'حجاب أنيق وفستان محتشم',
      desc: 'طرحة انسيابية مع فستان طويل محتشم وحزام ناعم',
      defaultColor: '#6c4170',
      accentColor: '#efe2c7',
      gender: 'female',
    }),
    Object.freeze({
      id: 'female_chic_ponytail',
      name: 'إطلالة شيك بذيل حصان',
      desc: 'جاكيت أنيق فوق تنورة بطيّات مع تسريحة ذيل حصان',
      defaultColor: '#2c7a7b',
      accentColor: '#2c333d',
      gender: 'female',
    }),
  ]),
});

export function getDefaultAvatarStyle(role = 'visitor', gender = 'male') {
  if (role === 'asmaa') return AVATAR_STYLES.asmaa[0].id;
  if (gender === 'female') return AVATAR_STYLES.female[0].id;
  return AVATAR_STYLES.male[0].id;
}

export function getAvatarStylesForSelection(role = 'visitor', gender = 'male') {
  if (role === 'asmaa') return AVATAR_STYLES.asmaa;
  if (gender === 'female') return AVATAR_STYLES.female;
  return AVATAR_STYLES.male;
}

export const ZONE_LABELS = Object.freeze({
  lobby: 'بهو الأبواب السبعة',
  memoryWing: 'منطقة الذكريات',
  visitorRoom: 'غرفة الزائر',
  friendRoom: 'غرفة الصديق',
  corridor: 'ممر الأصحاب',
  cakeClimax: 'منصة التورتة الملكية',
  hall: 'قاعة الاحتفال الملكية',
  ludo: 'طاولة اللودو',
});

/**
 * نصوص الواجهة الموحدة
 */
export const UI_TEXT = Object.freeze({
  backendFirebaseConnected: 'متصل بالسيرفر — Firebase (Auth + Firestore + RTDB) مفعّل بدون Storage.',
  backendFirebaseConnecting: 'جاري الاتصال بالسيرفر (Firebase)...',
  backendFirebaseError: 'خطأ اتصال بـ Firebase — راجع رسالة الخطأ أو صلاحيات القواعد.',
  backendFirebase: 'متصل بالسيرفر — حماية التوقيت عبر السيرفر مفعّلة.',
  backendMock: 'وضع محلي تجريبي (مفعّل يدوياً عبر USE_MOCK = true).',
  roleCannotElevate: 'يُحدد الدور تلقائياً ولا يمكن ترقيته من جهة المستخدم.',
  doorLocked: 'مقفل',
  doorOpen: 'مفتوح اليوم',
  doorArchived: 'منطقة الذكريات',
});

/**
 * رسالة هاشم الكبيرة في لحظة الذروة بعد نفخ الشموع — قابلة للتعديل بسهولة من هنا
 */
export const HASHEM_BIG_MESSAGE = Object.freeze({
  eyebrow: '٢٥ يناير ٢٠٢٧ • رسالة خاصة',
  title: 'إلى أسماء الغالية — عيد ميلاد سعيد الـ 19',
  lines: [
    'يا أسماء، النهارده مش مجرد يوم عادي في السنة… ده يوم بداية فصل جديد مليان نور وفرح وأحلام كبيرة تستاهليها.',
    'كل شمعة ضوّيتيها في الممر كانت رسالة حب حقيقية من حد بيحب وجودك وبيقدّر قلبك الطيب وضحكتك.',
    'أتمنّى لك سنة 19 فيها راحة بال ما تنتهيش، ونجاح يفرحك ويفخر بيكي كل اللي حواليكي، وذكريات تفضل دايماً تلمع.',
    'والقصر ده هيفضل مفتوح لك كل سنة — من 19 لحد 25 — عشان تفتكري دايماً إنك تستاهلي كل حاجة حلوة في الدنيا.',
  ],
  signature: 'كل سنة وإنتِ بخير وسعادة دايماً — هاشم',
});

/**
 * إعدادات موسيقى عيد الميلاد في قاعة الاحتفال.
 * اترك `url` فارغاً لاستخدام لحن Web Audio API الدافئ المدمج تلقائياً (Fallback)،
 * أو ضع رابط/مسار ملف MP3 محلي (مثل './assets/birthday.mp3') لتشغيله مباشرة.
 */
export const CELEBRATION_MUSIC_CONFIG = Object.freeze({
  url: '',
  defaultVolume: 0.42,
  label: 'موسيقى عيد الميلاد',
});

/**
 * إعدادات الأونلاين اللحظي المقتصد لباقة Firebase Spark المجانية
 */
export const MULTIPLAYER_CONFIG = Object.freeze({
  syncIntervalMs: 170, // تحديث مضبوط كل 150–200ms عند الحركة فقط
  heartbeatIntervalMs: 6000, // نبضة هادئة للحفاظ على التواجد ضمن نافذة 20 ثانية
  staleTimeoutMs: 20000, // احتساب اللاعبين النشطين خلال آخر 20 ثانية فقط
  maxRemotePlayers: 20,
});

/**
 * تحديد الدور المعتمد بناءً على البريد الإلكتروني فقط.
 * لا يُقبل أي دور يرسله العميل يدوياً لمنع ترقية الصلاحيات.
 */
export function resolveRoleByEmail(email) {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized) return 'visitor';
  if (ADMIN_EMAILS.some((e) => e.toLowerCase() === normalized)) return 'admin';
  if (ASMAA_ALLOWED_EMAILS.some((e) => e.toLowerCase() === normalized)) return 'asmaa';
  return 'visitor';
}
