/**
 * عالم أسماء — رحلة الـ 19
 * js/ui.js — واجهة المستخدم العربية RTL (شاشة الدخول، تجهيز البطاقة، HUD، المعاينة الزمنية، الأبواب، Toast)
 */

import {
  AVATAR_COLORS,
  getAvatarStylesForSelection,
  getDefaultAvatarStyle,
  PREVIEW_MODES,
  ROLE_LABELS,
  UI_TEXT,
  ZONE_LABELS,
} from './config.js';
import {
  compressImageFile,
  signInMock,
  signInWithGoogle,
  signInWithGoogleRedirect,
  signOutUser,
} from './firebase.js';
import {
  canAccessDevPreview,
  formatCairoDateTime,
  formatCairoFullDate,
  getMemoryWingDoors,
  getRemainingCandlesCount,
  getState,
  getTimeSourceLabel,
  isHallUnlocked,
  setPreviewMode,
  setState,
} from './state.js';

let dom = {};
let handlers = {
  onSaveOnboarding: async () => {},
  onDoorSelected: () => {},
  onPreviewChanged: () => {},
  onMuteChanged: () => {},
  onInteractClick: () => {},
  onWaveClick: () => {},
  onTorchClick: () => {},
  onToggleTorchPower: () => {},
  onToggleRoomClick: () => {},
  onOpenMemoryYear: () => {},
  onOpenHallClick: () => {},
  onOpenLudoClick: () => {},
  onVolumeChanged: () => {},
  onToggleOfflineClick: () => {},
};

// حالة نموذج تجهيز الحساب والخطوات عند أول دخول
let draftAvatarColor = AVATAR_COLORS[0].hex;
let draftAvatarPhoto = '';
let draftRole = 'visitor'; // 'asmaa' | 'visitor' | 'admin'
let draftGender = 'male'; // 'male' | 'female'
let draftAvatarStyle = 'male_classic';
let onboardingStep = 'role'; // 'role' | 'gender' | 'avatar'
let isAdminOnboarding = false;

// مراجع عناصر بطاقات الأبواب للتحديث السريع بدون إعادة بناء DOM كل ثانية
let doorCardRefs = new Map();
let lastMemorySignature = '';
let lastAvatarSignature = '';

function qs(id) {
  return document.getElementById(id);
}

/**
 * إظهار إشعار Toast أنيق
 */
export function showToast(message, type = 'info', durationMs = 3400) {
  if (!dom.toastContainer) dom.toastContainer = qs('toast-container');
  if (!dom.toastContainer) return;

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.setAttribute('role', 'status');

  const dot = document.createElement('span');
  dot.style.width = '8px';
  dot.style.height = '8px';
  dot.style.borderRadius = '50%';
  dot.style.flexShrink = '0';
  dot.style.background =
    type === 'success'
      ? '#1f6b52'
      : type === 'warning'
        ? '#a36211'
        : type === 'error'
          ? '#8a2c3b'
          : '#c29136';

  const text = document.createElement('span');
  text.textContent = message;

  toast.appendChild(dot);
  toast.appendChild(text);
  dom.toastContainer.appendChild(toast);

  // حد أقصى 3 إشعارات في الوقت نفسه لتجنب ازدحام شاشة الموبايل
  while (dom.toastContainer.children.length > 3) {
    dom.toastContainer.firstElementChild?.remove();
  }

  window.setTimeout(() => {
    toast.classList.add('leaving');
    window.setTimeout(() => toast.remove(), 220);
  }, durationMs);
}

function cacheDom() {
  dom = {
    loginScreen: qs('login-screen'),
    btnGoogleSignin: qs('btn-google-signin'),
    btnGoogleRedirectSignin: qs('btn-google-redirect-signin'),
    loginErrorBox: qs('login-error-box'),
    mockLoginPanel: qs('mock-login-panel'),
    mockEmailInput: qs('mock-email-input'),
    btnMockEmailSignin: qs('btn-mock-email-signin'),
    backendModeCaption: qs('backend-mode-caption'),

    onboardingModal: qs('onboarding-modal'),
    onboardingTitle: qs('onboarding-title'),
    onboardingSubtitle: qs('onboarding-subtitle'),
    onboardingStepRole: qs('onboarding-step-role'),
    onboardingStepGender: qs('onboarding-step-gender'),
    onboardingForm: qs('onboarding-form'),
    btnChooseRoleAsmaa: qs('btn-choose-role-asmaa'),
    btnChooseRoleVisitor: qs('btn-choose-role-visitor'),
    btnChooseGenderMale: qs('btn-choose-gender-male'),
    btnChooseGenderFemale: qs('btn-choose-gender-female'),
    btnOnboardingBackRole: qs('btn-onboarding-back-role'),
    btnOnboardingBackPrev: qs('btn-onboarding-back-prev'),
    avatarStyleSectionLabel: qs('avatar-style-section-label'),
    avatarStylePicker: qs('avatar-style-picker'),
    onboardingAvatarPreview: qs('onboarding-avatar-preview'),
    onboardingPhotoInput: qs('onboarding-photo-input'),
    btnClearAvatarPhoto: qs('btn-clear-avatar-photo'),
    onboardingNameInput: qs('onboarding-name-input'),
    avatarColorPicker: qs('avatar-color-picker'),
    onboardingRoleLabel: qs('onboarding-role-label'),

    hudRoot: qs('hud-root'),
    hudZoneName: qs('hud-zone-name'),
    hudTimeSourceLabel: qs('hud-time-source-label'),
    hudClockText: qs('hud-clock-text'),
    hudUserAvatar: qs('hud-user-avatar'),
    hudUserName: qs('hud-user-name'),
    hudUserRole: qs('hud-user-role'),
    btnMuteToggle: qs('btn-mute-toggle'),
    iconSoundOn: qs('icon-sound-on'),
    iconSoundOff: qs('icon-sound-off'),
    btnLogout: qs('btn-logout'),

    bottomDockWrap: qs('bottom-dock-wrap'),
    btnToggleDock: qs('btn-toggle-dock'),
    devPreviewBar: qs('dev-preview-bar'),
    tabDoors: qs('tab-doors'),
    tabMemories: qs('tab-memories'),
    tabDoorsCount: qs('tab-doors-count'),
    tabMemoriesCount: qs('tab-memories-count'),
    dockServerNote: qs('dock-server-note'),
    doorsGrid: qs('doors-grid'),
    memoryWingPanel: qs('memory-wing-panel'),

    btnEnterMyRoom: qs('btn-enter-my-room'),
    labelEnterMyRoom: qs('label-enter-my-room'),
    roomChecklistBar: qs('room-checklist-bar'),
    chkPhotos: qs('chk-photos'),
    chkVoice: qs('chk-voice'),
    chkLetter: qs('chk-letter'),
    chkLockBadge: qs('chk-lock-badge'),

    btnCandlesCounter: qs('btn-candles-counter'),
    candlesCounterText: qs('candles-counter-text'),
    candlesModalSummary: qs('candles-modal-summary'),
    candlesListContainer: qs('candles-list-container'),

    btnActionWave: qs('btn-action-wave'),
    btnActionTorch: qs('btn-action-torch'),
    btnTorchPower: qs('btn-torch-power'),
    labelTorchPower: qs('label-torch-power'),
    btnNavHall: qs('btn-nav-hall'),
    labelNavHall: qs('label-nav-hall'),
    btnNavLudo: qs('btn-nav-ludo'),
    labelNavLudo: qs('label-nav-ludo'),
    btnInteract: qs('btn-interact'),
    interactLabel: qs('interact-label'),

    btnOnlineToggle: qs('btn-online-toggle'),
    onlineStatusText: qs('online-status-text'),
    musicVolumeSlider: qs('music-volume-slider'),

    toastContainer: qs('toast-container'),
  };
}

function buildAvatarColorSwatches() {
  if (!dom.avatarColorPicker) return;
  dom.avatarColorPicker.innerHTML = '';

  for (const preset of AVATAR_COLORS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'color-swatch-btn';
    btn.style.backgroundColor = preset.hex;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-label', preset.name);
    btn.setAttribute('title', preset.name);
    btn.dataset.colorHex = preset.hex;
    if (preset.hex === draftAvatarColor) {
      btn.classList.add('selected');
      btn.setAttribute('aria-checked', 'true');
    } else {
      btn.setAttribute('aria-checked', 'false');
    }

    btn.addEventListener('click', () => {
      draftAvatarColor = preset.hex;
      for (const el of dom.avatarColorPicker.querySelectorAll('.color-swatch-btn')) {
        const isSel = el.dataset.colorHex === draftAvatarColor;
        el.classList.toggle('selected', isSel);
        el.setAttribute('aria-checked', String(isSel));
      }
      refreshOnboardingAvatarPreview();
      renderAvatarStyleCards();
    });

    dom.avatarColorPicker.appendChild(btn);
  }
}

function getAvatarStyleSvg(styleId, color = '#c29136') {
  switch (styleId) {
    case 'asmaa_crown_gown':
      return `<svg viewBox="0 0 64 76" width="60" height="72" fill="none">
        <path d="M22 14L19 6L27 11L32 3L37 11L45 6L42 14H22Z" fill="#d9a841" stroke="#5d3f0d" stroke-width="1.6"/>
        <circle cx="32" cy="21" r="8" fill="#f2c8a8" stroke="#8c6218" stroke-width="1.2"/>
        <path d="M24 18C24 13 40 13 40 18V27C37 26 27 26 24 27V18Z" fill="#2d1d15" opacity="0.22"/>
        <path d="M22 30H42L51 68H13L22 30Z" fill="${color}" stroke="#5d3f0d" stroke-width="1.6"/>
        <rect x="21" y="38" width="22" height="4" rx="2" fill="#8a2c3b"/>
        <path d="M15 64H49" stroke="#e3b857" stroke-width="2.5"/>
      </svg>`;
    case 'asmaa_ribbon_dress':
      return `<svg viewBox="0 0 64 76" width="60" height="72" fill="none">
        <path d="M26 12C22 9 21 15 26 15M38 12C42 9 43 15 38 15" fill="#f3dfb6" stroke="#8c6218" stroke-width="1.4"/>
        <circle cx="32" cy="21" r="8" fill="#f2c8a8" stroke="#8c6218" stroke-width="1.2"/>
        <circle cx="23" cy="34" r="4.5" fill="${color}" stroke="#8c6218" stroke-width="1.1"/>
        <circle cx="41" cy="34" r="4.5" fill="${color}" stroke="#8c6218" stroke-width="1.1"/>
        <path d="M27 31Q32 37 37 31" stroke="#e3b857" stroke-width="2" fill="none"/>
        <circle cx="32" cy="35" r="1.8" fill="#fffaf0" stroke="#8c6218" stroke-width="0.9"/>
        <path d="M24 30H40L47 62H17L24 30Z" fill="${color}" stroke="#8c6218" stroke-width="1.5"/>
        <rect x="23" y="39" width="18" height="3.5" rx="1.7" fill="#f3dfb6"/>
        <path d="M27 62V70M37 62V70" stroke="#e8bc98" stroke-width="4" stroke-linecap="round"/>
      </svg>`;
    case 'male_classic':
      return `<svg viewBox="0 0 64 76" width="60" height="72" fill="none">
        <circle cx="32" cy="19" r="8.5" fill="#e4b590" stroke="#4b3b2e" stroke-width="1.2"/>
        <path d="M24 17C24 10 40 10 40 17" fill="#2b1e16"/>
        <path d="M18 31H46V52H18V31Z" fill="${color}" stroke="#1f242c" stroke-width="1.5"/>
        <path d="M28 31H36L32 45L28 31Z" fill="#fbf7ee"/>
        <path d="M31 33H33L34 45L32 48L30 45L31 33Z" fill="#1f242c"/>
        <path d="M22 52V70M42 52V70" stroke="#262930" stroke-width="8" stroke-linecap="round"/>
      </svg>`;
    case 'male_casual':
      return `<svg viewBox="0 0 64 76" width="60" height="72" fill="none">
        <path d="M23 15C23 8 41 8 41 15H46V18H23V15Z" fill="#2f3540"/>
        <circle cx="32" cy="21" r="8.2" fill="#e4b590" stroke="#4b3b2e" stroke-width="1.2"/>
        <rect x="18" y="31" width="28" height="22" rx="4" fill="${color}" stroke="#2f3540" stroke-width="1.5"/>
        <rect x="29" y="31" width="6" height="22" fill="#fbf7ee"/>
        <path d="M23 53V69M41 53V69" stroke="#3b485b" stroke-width="8" stroke-linecap="round"/>
        <rect x="18" y="68" width="11" height="4" rx="2" fill="#f2efe8" stroke="#4b3b2e" stroke-width="0.9"/>
        <rect x="35" y="68" width="11" height="4" rx="2" fill="#f2efe8" stroke="#4b3b2e" stroke-width="0.9"/>
      </svg>`;
    case 'female_modest_hijab':
      return `<svg viewBox="0 0 64 76" width="60" height="72" fill="none">
        <path d="M19 20C19 9 45 9 45 20V38H19V20Z" fill="#efe2c7" stroke="#6c4170" stroke-width="1.4"/>
        <circle cx="32" cy="20" r="6.8" fill="#f2c8a8"/>
        <path d="M21 31H43L48 70H16L21 31Z" fill="${color}" stroke="#4b3b2e" stroke-width="1.4"/>
        <rect x="22" y="40" width="20" height="3.2" rx="1.6" fill="#efe2c7"/>
      </svg>`;
    case 'female_chic_ponytail':
    default:
      return `<svg viewBox="0 0 64 76" width="60" height="72" fill="none">
        <path d="M40 16Q51 20 47 34" stroke="#3b2316" stroke-width="5.5" stroke-linecap="round" fill="none"/>
        <circle cx="32" cy="19" r="8" fill="#f2c8a8" stroke="#4b3b2e" stroke-width="1.2"/>
        <path d="M24 16C24 10 40 10 40 16" fill="#3b2316"/>
        <rect x="19" y="30" width="26" height="16" rx="3" fill="${color}" stroke="#2c333d" stroke-width="1.4"/>
        <rect x="28" y="30" width="8" height="16" fill="#fbf7ee"/>
        <path d="M21 46H43L47 60H17L21 46Z" fill="#2c333d"/>
        <path d="M26 60V70M38 60V70" stroke="#e8bc98" stroke-width="4" stroke-linecap="round"/>
      </svg>`;
  }
}

function renderAvatarStyleCards() {
  if (!dom.avatarStylePicker) return;
  const styles = getAvatarStylesForSelection(draftRole, draftGender);
  if (!styles.some((s) => s.id === draftAvatarStyle)) {
    draftAvatarStyle = styles[0].id;
  }
  dom.avatarStylePicker.innerHTML = '';

  for (const style of styles) {
    const btn = document.createElement('button');
    btn.type = 'button';
    const isSel = style.id === draftAvatarStyle;
    btn.className = `avatar-style-card${isSel ? ' selected' : ''}`;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(isSel));
    btn.dataset.styleId = style.id;

    const preview = document.createElement('div');
    preview.className = 'avatar-style-preview';
    preview.innerHTML = getAvatarStyleSvg(style.id, isSel ? draftAvatarColor : style.defaultColor);

    const nameEl = document.createElement('strong');
    nameEl.className = 'avatar-style-name';
    nameEl.textContent = style.name;

    const descEl = document.createElement('span');
    descEl.className = 'avatar-style-desc';
    descEl.textContent = style.desc;

    btn.appendChild(preview);
    btn.appendChild(nameEl);
    btn.appendChild(descEl);

    btn.addEventListener('click', () => {
      draftAvatarStyle = style.id;
      draftAvatarColor = style.defaultColor;
      buildAvatarColorSwatches();
      renderAvatarStyleCards();
      refreshOnboardingAvatarPreview();
    });

    dom.avatarStylePicker.appendChild(btn);
  }

  if (dom.avatarStyleSectionLabel) {
    dom.avatarStyleSectionLabel.textContent =
      draftRole === 'asmaa'
        ? 'اختاري إطلالتك الخاصة كصاحبة الحفلة (خياران مميزان)'
        : draftGender === 'female'
          ? 'اختاري شكل الشخصية (خياران للزائرة)'
          : 'اختر شكل الشخصية (خياران للزائر)';
  }
}

function setOnboardingStep(step) {
  onboardingStep = step;
  dom.onboardingStepRole?.classList.toggle('hidden', step !== 'role');
  dom.onboardingStepGender?.classList.toggle('hidden', step !== 'gender');
  dom.onboardingForm?.classList.toggle('hidden', step !== 'avatar');

  if (dom.onboardingTitle && dom.onboardingSubtitle) {
    if (step === 'role') {
      dom.onboardingTitle.textContent = 'هل أنتِ أسماء (صاحبة الحفلة) أم زائر؟';
      dom.onboardingSubtitle.textContent = 'اختر هويتك داخل القصر لنجهّز لك الشخصية والشارة المناسبة أمام الجميع.';
    } else if (step === 'gender') {
      dom.onboardingTitle.textContent = 'اختر النوع';
      dom.onboardingSubtitle.textContent = 'سنعرض لك نموذجين مختلفين للشخصية ثلاثية الأبعاد حسب اختيارك.';
    } else {
      dom.onboardingTitle.textContent =
        draftRole === 'asmaa' ? 'مرحباً بكِ يا أسماء — صاحبة الحفلة' : 'جهّز شخصيتك داخل القصر';
      dom.onboardingSubtitle.textContent =
        draftRole === 'asmaa'
          ? 'اختاري إطلالتك الملكية من الخيارين بالأسفل لتظهري بها أمام كل الضيوف.'
          : 'اختر نموذج شخصيتك واسم العرض ولون الملابس ليظهر للجميع.';
    }
  }

  if (dom.onboardingRoleLabel) {
    dom.onboardingRoleLabel.textContent = ROLE_LABELS[draftRole] || ROLE_LABELS.visitor;
  }

  if (dom.btnOnboardingBackPrev) {
    dom.btnOnboardingBackPrev.classList.toggle('hidden', isAdminOnboarding);
  }

  if (step === 'avatar') {
    buildAvatarColorSwatches();
    renderAvatarStyleCards();
    refreshOnboardingAvatarPreview();
  }
}

function refreshOnboardingAvatarPreview() {
  if (!dom.onboardingAvatarPreview) return;
  dom.onboardingAvatarPreview.innerHTML = '';
  dom.onboardingAvatarPreview.style.backgroundColor = draftAvatarColor;

  if (draftAvatarPhoto) {
    const img = document.createElement('img');
    img.src = draftAvatarPhoto;
    img.alt = 'معاينة صورة الأفاتار';
    dom.onboardingAvatarPreview.appendChild(img);
    dom.btnClearAvatarPhoto?.classList.remove('hidden');
  } else {
    const nameVal = (dom.onboardingNameInput?.value || (draftRole === 'asmaa' ? 'أ' : 'ز')).trim();
    dom.onboardingAvatarPreview.textContent = nameVal ? nameVal.charAt(0) : 'أ';
    dom.btnClearAvatarPhoto?.classList.add('hidden');
  }
}

function buildDoorCardsOnce() {
  if (!dom.doorsGrid) return;
  dom.doorsGrid.innerHTML = '';
  doorCardRefs.clear();

  const snapshot = getState().doorsSnapshot;
  for (const door of snapshot) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `door-card status-${door.status}`;
    card.dataset.doorAge = String(door.age);

    const topRow = document.createElement('div');
    topRow.className = 'door-card-top';

    const ageEl = document.createElement('span');
    ageEl.className = 'door-age';
    ageEl.textContent = `باب ${door.age}`;

    const statusEl = document.createElement('span');
    statusEl.className = 'door-status-tag';

    topRow.appendChild(ageEl);
    topRow.appendChild(statusEl);

    const dateEl = document.createElement('span');
    dateEl.className = 'door-date';
    dateEl.textContent = door.openDateLabel;

    const countdownEl = document.createElement('div');
    countdownEl.className = 'door-countdown tabular-nums';

    const subLabelEl = document.createElement('span');
    subLabelEl.className = 'door-countdown-labels';

    card.appendChild(topRow);
    card.appendChild(dateEl);
    card.appendChild(countdownEl);
    card.appendChild(subLabelEl);

    card.addEventListener('click', () => {
      const currentDoor = getState().doorsSnapshot.find((d) => d.age === door.age);
      if (currentDoor) handlers.onDoorSelected(currentDoor);
    });

    dom.doorsGrid.appendChild(card);
    doorCardRefs.set(door.age, { card, statusEl, countdownEl, subLabelEl });
  }
}

function updateDoorCards(state) {
  if (doorCardRefs.size !== state.doorsSnapshot.length) {
    buildDoorCardsOnce();
  }

  for (const door of state.doorsSnapshot) {
    const refs = doorCardRefs.get(door.age);
    if (!refs) continue;

    refs.card.className = `door-card status-${door.status}`;

    if (door.status === 'locked') {
      refs.statusEl.textContent = UI_TEXT.doorLocked;
      refs.countdownEl.textContent = door.countdownText;
      refs.subLabelEl.textContent = 'أيام : ساعات : دقائق : ثوانٍ';
    } else if (door.status === 'open') {
      refs.statusEl.textContent = UI_TEXT.doorOpen;
      refs.countdownEl.textContent = 'مفتوح للاحتفال الآن';
      refs.subLabelEl.textContent = `يتحول للذكريات بعد ${door.countdownText}`;
    } else {
      refs.statusEl.textContent = UI_TEXT.doorArchived;
      refs.countdownEl.textContent = 'مؤرشف بالذكريات';
      refs.subLabelEl.textContent = `أُرشف في ${door.archiveDateLabel}`;
    }
  }
}

function updateMemoryWingPanel(state) {
  if (!dom.memoryWingPanel) return;
  const archived = getMemoryWingDoors(state);
  const sig = archived.map((d) => `${d.age}:${d.year}`).join('|') || 'empty';
  if (sig === lastMemorySignature) return;
  lastMemorySignature = sig;

  dom.memoryWingPanel.innerHTML = '';

  if (archived.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'memory-empty';
    empty.textContent =
      'لا توجد سنوات مؤرشفة بعد. ابتداءً من 26 يناير 2027 تتحول غرف باب الـ 19 تلقائياً إلى منطقة الذكريات هنا.';
    dom.memoryWingPanel.appendChild(empty);
    return;
  }

  const list = document.createElement('div');
  list.className = 'memory-list';

  for (const door of archived) {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'memory-card';

    const title = document.createElement('strong');
    title.textContent = `ذكريات عام ${door.year} — ${door.title}`;

    const desc = document.createElement('span');
    desc.textContent = `الحالة: مؤرشف تلقائياً (archived) منذ ${door.archiveDateLabel}`;

    item.appendChild(title);
    item.appendChild(desc);
    item.addEventListener('click', () => {
      handlers.onOpenMemoryYear(door.year);
    });
    list.appendChild(item);
  }

  dom.memoryWingPanel.appendChild(list);
}

function renderAvatarCircle(el, profile, fallbackUser) {
  if (!el) return;
  const color = profile?.avatarColor || '#c29136';
  const photo = profile?.avatarPhoto || fallbackUser?.photoURL || '';
  const label = (profile?.displayName || fallbackUser?.displayName || 'ز').trim();
  const sig = `${color}|${photo.length}:${photo.slice(0, 24)}|${label}`;
  if (sig === lastAvatarSignature) return;
  lastAvatarSignature = sig;

  el.innerHTML = '';
  el.style.backgroundColor = color;

  if (photo) {
    const img = document.createElement('img');
    img.src = photo;
    img.alt = profile?.displayName || 'أفاتار المستخدم';
    el.appendChild(img);
    return;
  }

  el.textContent = label ? label.charAt(0) : 'ز';
}

function bindEvents() {
  // تسجيل الدخول بحساب Google (Popup مع معالجة واضحة للأخطاء وزر Redirect الاحتياطي)
  dom.btnGoogleSignin?.addEventListener('click', async () => {
    const state = getState();
    if (state.backendMode === 'mock') {
      try {
        dom.btnGoogleSignin.disabled = true;
        await signInMock('visitor');
        showToast('تم الدخول بالوضع المحلي التجريبي كزائر.', 'info');
      } catch (err) {
        showToast(err.message || 'تعذّر تسجيل الدخول.', 'error');
      } finally {
        dom.btnGoogleSignin.disabled = false;
      }
      return;
    }

    if (dom.loginErrorBox) {
      dom.loginErrorBox.textContent = '';
      dom.loginErrorBox.classList.add('hidden');
    }
    dom.btnGoogleRedirectSignin?.classList.add('hidden');

    try {
      dom.btnGoogleSignin.disabled = true;
      await signInWithGoogle();
    } catch (err) {
      const code = err?.code || '';
      const isCanceled =
        Boolean(err?.isUserCanceled) ||
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request';
      if (isCanceled) {
        console.warn('Google sign-in popup closed by user:', code);
      } else {
        console.error('Google sign-in error:', err);
      }
      const errMsg = err?.message || `تعذّر إتمام تسجيل الدخول بحساب Google (${code || 'unknown'}).`;
      if (dom.loginErrorBox) {
        dom.loginErrorBox.textContent = errMsg;
        dom.loginErrorBox.classList.remove('hidden');
      }
      if (err?.suggestRedirect || isCanceled) {
        dom.btnGoogleRedirectSignin?.classList.remove('hidden');
      }
      showToast(errMsg, isCanceled ? 'warning' : 'error', isCanceled ? 4200 : 5500);
    } finally {
      dom.btnGoogleSignin.disabled = false;
    }
  });

  dom.btnGoogleRedirectSignin?.addEventListener('click', async () => {
    try {
      dom.btnGoogleRedirectSignin.disabled = true;
      await signInWithGoogleRedirect();
    } catch (err) {
      console.error('Google redirect sign-in error:', err);
      const errMsg = err?.message || `تعذّر بدء إعادة التوجيه (${err?.code || 'unknown'}).`;
      if (dom.loginErrorBox) {
        dom.loginErrorBox.textContent = errMsg;
        dom.loginErrorBox.classList.remove('hidden');
      }
      showToast(errMsg, 'error', 5500);
      dom.btnGoogleRedirectSignin.disabled = false;
    }
  });

  // أزرار الدخول السريع في وضع Mock
  for (const btn of document.querySelectorAll('[data-mock-account]')) {
    btn.addEventListener('click', async () => {
      const accountKey = btn.dataset.mockAccount;
      try {
        await signInMock(accountKey);
      } catch (err) {
        showToast(err.message || 'تعذّر تسجيل الدخول التجريبي.', 'error');
      }
    });
  }

  dom.btnMockEmailSignin?.addEventListener('click', async () => {
    const email = (dom.mockEmailInput?.value || '').trim();
    if (!email) {
      showToast('اكتب بريداً إلكترونياً تجريبياً أولاً.', 'warning');
      return;
    }
    try {
      await signInMock(email);
    } catch (err) {
      showToast(err.message || 'البريد غير صالح.', 'error');
    }
  });

  dom.mockEmailInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      dom.btnMockEmailSignin?.click();
    }
  });

  // خطوة 1: اختيار هل المستخدم أسماء (صاحبة الحفلة) أم زائر
  dom.btnChooseRoleAsmaa?.addEventListener('click', () => {
    draftRole = 'asmaa';
    draftGender = 'female';
    draftAvatarStyle = getDefaultAvatarStyle('asmaa', 'female');
    draftAvatarColor = getAvatarStylesForSelection('asmaa', 'female')[0].defaultColor;
    if (dom.onboardingNameInput && !dom.onboardingNameInput.value.trim()) {
      dom.onboardingNameInput.value = 'أسماء';
    }
    setOnboardingStep('avatar');
  });

  dom.btnChooseRoleVisitor?.addEventListener('click', () => {
    draftRole = 'visitor';
    setOnboardingStep('gender');
  });

  // خطوة 2: اختيار النوع للزائر (ذكر / أنثى)
  dom.btnChooseGenderMale?.addEventListener('click', () => {
    draftGender = 'male';
    draftAvatarStyle = getDefaultAvatarStyle('visitor', 'male');
    draftAvatarColor = getAvatarStylesForSelection('visitor', 'male')[0].defaultColor;
    setOnboardingStep('avatar');
  });

  dom.btnChooseGenderFemale?.addEventListener('click', () => {
    draftGender = 'female';
    draftAvatarStyle = getDefaultAvatarStyle('visitor', 'female');
    draftAvatarColor = getAvatarStylesForSelection('visitor', 'female')[0].defaultColor;
    setOnboardingStep('avatar');
  });

  dom.btnOnboardingBackRole?.addEventListener('click', () => {
    setOnboardingStep('role');
  });

  dom.btnOnboardingBackPrev?.addEventListener('click', () => {
    if (isAdminOnboarding) return;
    setOnboardingStep(draftRole === 'asmaa' ? 'role' : 'gender');
  });

  // نموذج تجهيز الاسم والأفاتار عند أول دخول
  dom.onboardingNameInput?.addEventListener('input', refreshOnboardingAvatarPreview);

  dom.onboardingPhotoInput?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      draftAvatarPhoto = await compressImageFile(file, { maxPx: 160, quality: 0.78 });
      refreshOnboardingAvatarPreview();
      showToast('تم ضغط الصورة وتجهيزها على جهازك بنجاح.', 'success', 2200);
    } catch (err) {
      showToast(err.message || 'تعذّر معالجة الصورة.', 'error');
    }
  });

  dom.btnClearAvatarPhoto?.addEventListener('click', () => {
    draftAvatarPhoto = '';
    if (dom.onboardingPhotoInput) dom.onboardingPhotoInput.value = '';
    refreshOnboardingAvatarPreview();
  });

  dom.onboardingForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const displayName = (dom.onboardingNameInput?.value || (draftRole === 'asmaa' ? 'أسماء' : '')).trim();
    if (!displayName) {
      showToast('يرجى إدخال اسم العرض داخل القصر.', 'warning');
      return;
    }
    await handlers.onSaveOnboarding({
      displayName,
      role: draftRole,
      gender: draftGender,
      avatarStyle: draftAvatarStyle,
      avatarColor: draftAvatarColor,
      avatarPhoto: draftAvatarPhoto,
    });
  });

  // أزرار الشريط العلوي: كتم الصوت وتسجيل الخروج
  dom.btnMuteToggle?.addEventListener('click', () => {
    const nextMuted = !getState().isMuted;
    setState({ isMuted: nextMuted });
    handlers.onMuteChanged(nextMuted);
    showToast(
      nextMuted ? 'تم كتم الصوت والمؤثرات.' : 'تم تشغيل الصوت والمؤثرات.',
      'info',
      2000
    );
  });

  dom.btnLogout?.addEventListener('click', async () => {
    try {
      await signOutUser();
      showToast('تم تسجيل الخروج من القصر بنجاح.', 'info', 2500);
    } catch (err) {
      showToast('تعذّر تسجيل الخروج.', 'error');
    }
  });

  // طي / فتح اللوحة السفلية لإتاحة رؤية كاملة للمشهد ثلاثي الأبعاد
  dom.btnToggleDock?.addEventListener('click', () => {
    const collapsed = !getState().dockCollapsed;
    setState({ dockCollapsed: collapsed });
  });

  // التبديل بين تبويب الأبواب السبعة وتبويب منطقة الذكريات
  dom.tabDoors?.addEventListener('click', () => {
    setState({ activeDockTab: 'doors', currentZone: 'lobby' });
  });

  dom.tabMemories?.addEventListener('click', () => {
    setState({ activeDockTab: 'memories', currentZone: 'memoryWing' });
  });

  // أزرار وضع المعاينة الزمنية
  for (const btn of document.querySelectorAll('[data-preview-mode]')) {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.previewMode;
      const ok = setPreviewMode(mode);
      if (!ok) {
        showToast('وضع المعاينة متاح فقط لحساب الإدارة (هاشم) في الإنتاج.', 'warning');
        return;
      }
      handlers.onPreviewChanged(mode);

      if (mode === PREVIEW_MODES.REALTIME) {
        showToast('العودة إلى التوقيت الحقيقي المحمي.', 'info', 2400);
      } else if (mode === PREVIEW_MODES.JAN_25_2027) {
        showToast('معاينة يوم 25 يناير 2027: باب الـ 19 مفتوح للاحتفال الآن!', 'success', 3200);
      } else if (mode === PREVIEW_MODES.JAN_26_2027) {
        showToast(
          'معاينة يوم 26 يناير 2027: انتقلت غرف باب الـ 19 تلقائياً إلى منطقة الذكريات!',
          'warning',
          3400
        );
      }
    });
  }

  // أزرار التحكم والتفاعل في المرحلة 2
  dom.btnInteract?.addEventListener('click', () => {
    handlers.onInteractClick();
  });

  dom.btnActionWave?.addEventListener('click', () => {
    handlers.onWaveClick();
  });

  dom.btnActionTorch?.addEventListener('click', () => {
    handlers.onTorchClick();
  });

  dom.btnTorchPower?.addEventListener('click', () => {
    handlers.onToggleTorchPower();
  });

  dom.btnCandlesCounter?.addEventListener('click', () => {
    handlers.onCandlesCounterClick?.();
  });

  dom.btnEnterMyRoom?.addEventListener('click', () => {
    handlers.onToggleRoomClick();
  });

  dom.btnNavHall?.addEventListener('click', () => {
    const st = getState();
    if (!isHallUnlocked(st)) {
      const rem = getRemainingCandlesCount(st);
      const msg =
        rem > 0
          ? `قاعة الاحتفال مقفلة — زوري باقي غرف الأصحاب (${rem} شموع متبقية) ثم انفخي التورتة أولاً.`
          : 'قاعة الاحتفال مقفلة — توجّهي لنهاية الممر وانفخي شموع التورتة أولاً.';
      showToast(msg, 'warning', 4000);
      return;
    }
    handlers.onOpenHallClick();
  });

  dom.btnNavLudo?.addEventListener('click', () => {
    const st = getState();
    if (!isHallUnlocked(st)) {
      showToast(
        'لعبة اللودو مقفلة — تُفتح تلقائياً بعد إنارة كل شموع الممر ونفخ التورتة.',
        'warning',
        3800
      );
      return;
    }
    handlers.onOpenLudoClick();
  });

  dom.btnOnlineToggle?.addEventListener('click', () => {
    handlers.onToggleOfflineClick();
  });

  dom.musicVolumeSlider?.addEventListener('input', (e) => {
    const v = Math.max(0, Math.min(100, Number(e.target.value || 0))) / 100;
    handlers.onVolumeChanged(v);
  });
}

export function updateRoomChecklist(roomData, { visible = false, editable = true } = {}) {
  if (!dom.roomChecklistBar) return;
  dom.roomChecklistBar.classList.toggle('hidden', !visible);
  if (!visible || !roomData) return;

  const photoCount = Array.isArray(roomData.photos)
    ? roomData.photos.filter((p) => Boolean(p)).length
    : 0;
  const hasVoice = Boolean(roomData.voiceUrl);
  const hasLetter = Boolean(String(roomData.letter || '').trim());

  if (dom.chkPhotos) {
    dom.chkPhotos.textContent = `الصور ${photoCount}/3`;
    dom.chkPhotos.classList.toggle('done', photoCount === 3);
  }
  if (dom.chkVoice) {
    dom.chkVoice.textContent = hasVoice ? 'الفويس: جاهز' : 'الفويس: غير جاهز';
    dom.chkVoice.classList.toggle('done', hasVoice);
  }
  if (dom.chkLetter) {
    dom.chkLetter.textContent = hasLetter ? 'الرسالة: جاهزة' : 'الرسالة: غير جاهزة';
    dom.chkLetter.classList.toggle('done', hasLetter);
  }
  if (dom.chkLockBadge) {
    dom.chkLockBadge.classList.toggle('hidden', editable);
  }
}

export function setRoomButtonMode(mode) {
  if (!dom.labelEnterMyRoom) return;
  if (mode === 'friendRoom') {
    dom.labelEnterMyRoom.textContent = 'رجوع للممر';
  } else if (mode === 'visitorRoom' || mode === 'corridor' || mode === 'hall' || mode === true) {
    dom.labelEnterMyRoom.textContent = 'العودة للبهو';
  } else {
    dom.labelEnterMyRoom.textContent = 'غرفتي';
  }
}

let _lastPromptVisible = null;
let _lastPromptLabel = '';

export function updateInteractPrompt(label = '', visible = false) {
  if (!dom.btnInteract || !dom.interactLabel) return;
  const vis = Boolean(visible);
  if (_lastPromptVisible !== vis) {
    _lastPromptVisible = vis;
    dom.btnInteract.classList.toggle('hidden', !vis);
  }
  if (vis && _lastPromptLabel !== label) {
    _lastPromptLabel = label;
    dom.interactLabel.textContent = label;
  }
}

export function setTorchButtonState(enabled) {
  if (!dom.btnActionTorch) return;
  dom.btnActionTorch.setAttribute('aria-pressed', String(Boolean(enabled)));
}

export function setTorchPowerButtonState(mode, visible = false) {
  if (!dom.btnTorchPower) return;
  dom.btnTorchPower.classList.toggle('hidden', !visible);
  if (dom.labelTorchPower) {
    dom.labelTorchPower.textContent =
      mode === 'calm' ? 'الشعلة: هادئة' : 'الشعلة: قوية';
  }
}

export function updateCandlesCounter(visitedCount = 0, totalCount = 0, visible = false) {
  if (!dom.btnCandlesCounter || !dom.candlesCounterText) return;
  dom.btnCandlesCounter.classList.toggle('hidden', !visible);
  dom.candlesCounterText.textContent = `${visitedCount} / ${totalCount}`;
}

export function renderCandlesListModal(rooms = [], visitedMap = {}) {
  if (!dom.candlesListContainer || !dom.candlesModalSummary) return;
  const visitedCount = rooms.filter((r) => Boolean(visitedMap[r.uid])).length;
  dom.candlesModalSummary.textContent = `أضأتِ ${visitedCount} من أصل ${rooms.length} شمعة`;
  dom.candlesListContainer.innerHTML = '';

  if (rooms.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'memory-empty';
    empty.textContent = 'لا توجد غرف مضافة لهذه السنة بعد.';
    dom.candlesListContainer.appendChild(empty);
    return;
  }

  for (const room of rooms) {
    const isVisited = Boolean(visitedMap[room.uid]);
    const row = document.createElement('div');
    row.className = `candle-row${isVisited ? ' visited' : ''}`;

    const left = document.createElement('div');
    left.className = 'candle-row-name';
    const dot = document.createElement('span');
    dot.className = 'candle-row-dot';
    dot.style.backgroundColor = room.avatarColor || '#c29136';
    const nm = document.createElement('span');
    nm.textContent = `غرفة ${room.ownerName}`;
    left.appendChild(dot);
    left.appendChild(nm);

    const status = document.createElement('span');
    status.className = 'candle-row-status';
    status.textContent = isVisited ? 'تمت الزيارة' : 'جديدة';

    row.appendChild(left);
    row.appendChild(status);
    dom.candlesListContainer.appendChild(row);
  }
}

export function initUI(customHandlers = {}) {
  handlers = { ...handlers, ...customHandlers };
  cacheDom();
  buildAvatarColorSwatches();
  buildDoorCardsOnce();
  bindEvents();
  renderUI(getState());
}

/**
 * فتح نافذة تجهيز البطاقة عند أول دخول
 */
export function prepareOnboardingForUser(user) {
  isAdminOnboarding = user?.role === 'admin';
  draftAvatarPhoto = user?.photoURL || '';
  if (isAdminOnboarding) {
    draftRole = 'admin';
    draftGender = 'male';
    draftAvatarStyle = getDefaultAvatarStyle('visitor', 'male');
    draftAvatarColor = '#7f2e4c';
    if (dom.onboardingNameInput) {
      dom.onboardingNameInput.value = user?.displayName || 'هاشم';
    }
    setOnboardingStep('avatar');
    return;
  }

  draftRole = user?.role === 'asmaa' ? 'asmaa' : 'visitor';
  draftGender = draftRole === 'asmaa' ? 'female' : 'male';
  draftAvatarStyle = getDefaultAvatarStyle(draftRole, draftGender);
  draftAvatarColor =
    draftRole === 'asmaa'
      ? getAvatarStylesForSelection('asmaa', 'female')[0].defaultColor
      : '#2c7a7b';
  if (dom.onboardingNameInput) {
    dom.onboardingNameInput.value = user?.displayName || '';
  }
  setOnboardingStep('role');
}

/**
 * مزامنة الواجهة كاملة مع حالة التطبيق
 */
export function renderUI(state) {
  if (!dom.loginScreen) return;

  // نص وحالة الاتصال في شاشة الدخول
  if (dom.backendModeCaption) {
    if (state.backendMode === 'mock') {
      dom.backendModeCaption.textContent = UI_TEXT.backendMock;
    } else if (state.connectionStatus === 'error') {
      dom.backendModeCaption.textContent = state.connectionError || UI_TEXT.backendFirebaseError;
    } else if (state.connectionStatus === 'connected') {
      dom.backendModeCaption.textContent = UI_TEXT.backendFirebaseConnected;
    } else {
      dom.backendModeCaption.textContent = UI_TEXT.backendFirebaseConnecting;
    }
  }

  // عرض أخطاء المصادقة إن وُجدت (مثل redirect result أو domain error)
  if (dom.loginErrorBox) {
    if (state.authError && !state.user) {
      dom.loginErrorBox.textContent = state.authError;
      dom.loginErrorBox.classList.remove('hidden');
    } else if (!state.authError) {
      dom.loginErrorBox.classList.add('hidden');
    }
  }

  // إظهار لوحة التجربة المحلية فقط في وضع Mock
  dom.mockLoginPanel?.classList.toggle('hidden', state.backendMode !== 'mock');

  // التحكم في الشاشات الرئيسية
  const loggedIn = Boolean(state.user);
  const showOnboarding = loggedIn && state.needsOnboarding;
  const showHud = loggedIn && !state.needsOnboarding;

  dom.loginScreen.classList.toggle('hidden', loggedIn);
  dom.onboardingModal?.classList.toggle('hidden', !showOnboarding);
  dom.hudRoot?.classList.toggle('hidden', !showHud);

  if (!showHud) return;

  // الشريط العلوي
  if (dom.hudZoneName) {
    dom.hudZoneName.textContent = ZONE_LABELS[state.currentZone] || ZONE_LABELS.lobby;
  }
  if (dom.hudTimeSourceLabel) {
    dom.hudTimeSourceLabel.textContent = getTimeSourceLabel(state);
    const badgeEl = qs('hud-time-badge');
    if (badgeEl) {
      badgeEl.classList.toggle('is-conn-connected', state.connectionStatus === 'connected' && state.backendMode === 'firebase');
      badgeEl.classList.toggle('is-conn-error', state.connectionStatus === 'error');
      badgeEl.title = state.connectionError || 'حالة الاتصال وتوقيت السيرفر';
    }
  }
  if (dom.hudClockText) {
    dom.hudClockText.textContent = formatCairoDateTime(state.effectiveNowMs);
  }
  if (dom.hudUserName) {
    dom.hudUserName.textContent = state.profile?.displayName || state.user?.displayName || 'ضيف';
  }
  if (dom.hudUserRole) {
    dom.hudUserRole.textContent = ROLE_LABELS[state.user?.role] || ROLE_LABELS.visitor;
  }
  renderAvatarCircle(dom.hudUserAvatar, state.profile, state.user);

  // زر كتم الصوت ومستوى الموسيقى
  dom.btnMuteToggle?.setAttribute('aria-pressed', String(state.isMuted));
  dom.iconSoundOn?.classList.toggle('hidden', state.isMuted);
  dom.iconSoundOff?.classList.toggle('hidden', !state.isMuted);
  if (dom.musicVolumeSlider && document.activeElement !== dom.musicVolumeSlider) {
    dom.musicVolumeSlider.value = String(
      state.isMuted ? 0 : Math.round((state.musicVolume ?? 0.42) * 100)
    );
  }

  // حالة الأونلاين اللحظي ووضع أوفلاين
  if (dom.btnOnlineToggle && dom.onlineStatusText) {
    const isOffline = state.multiplayerMode === 'offline';
    dom.btnOnlineToggle.classList.toggle('is-offline', isOffline);
    dom.btnOnlineToggle.classList.toggle('is-online', !isOffline);
    dom.onlineStatusText.textContent = isOffline
      ? 'أوفلاين'
      : `متصل (${state.onlineCount || 0})`;
  }

  // طي/توسيع اللوحة السفلية
  dom.bottomDockWrap?.classList.toggle('collapsed', state.dockCollapsed);
  dom.btnToggleDock?.setAttribute('aria-expanded', String(!state.dockCollapsed));

  // شريط وضع المعاينة الزمنية (مرتبط بـ DEV_PREVIEW_ENABLED أو حساب الإدارة هاشم)
  const showDevBar = canAccessDevPreview(state);
  dom.devPreviewBar?.classList.toggle('hidden', !showDevBar);
  if (showDevBar) {
    for (const btn of document.querySelectorAll('[data-preview-mode]')) {
      btn.classList.toggle('active', btn.dataset.previewMode === state.previewMode);
    }
  }

  // تبويبات الأبواب السبعة / منطقة الذكريات
  const isDoorsTab = state.activeDockTab === 'doors';
  dom.tabDoors?.classList.toggle('active', isDoorsTab);
  dom.tabDoors?.setAttribute('aria-selected', String(isDoorsTab));
  dom.tabMemories?.classList.toggle('active', !isDoorsTab);
  dom.tabMemories?.setAttribute('aria-selected', String(!isDoorsTab));

  dom.doorsGrid?.classList.toggle('hidden', !isDoorsTab);
  dom.memoryWingPanel?.classList.toggle('hidden', isDoorsTab);

  const archivedCount = getMemoryWingDoors(state).length;
  if (dom.tabDoorsCount) dom.tabDoorsCount.textContent = String(state.doorsSnapshot.length);
  if (dom.tabMemoriesCount) dom.tabMemoriesCount.textContent = String(archivedCount);

  if (dom.dockServerNote) {
    const cairoDate = formatCairoFullDate(state.effectiveNowMs);
    dom.dockServerNote.textContent = `توقيت القاهرة المعتمد: ${cairoDate}`;
  }

  // تحديث شارات قفل قاعة الاحتفال واللودو (الثغرة 4)
  const unlocked = isHallUnlocked(state);
  if (dom.btnNavHall && dom.labelNavHall) {
    dom.btnNavHall.classList.toggle('is-locked', !unlocked);
    dom.btnNavHall.classList.toggle('is-unlocked', unlocked);
    dom.labelNavHall.textContent = unlocked ? 'قاعة الاحتفال' : 'قاعة الاحتفال (مقفل)';
  }
  if (dom.btnNavLudo && dom.labelNavLudo) {
    dom.btnNavLudo.classList.toggle('is-locked', !unlocked);
    dom.btnNavLudo.classList.toggle('is-unlocked', unlocked);
    dom.labelNavLudo.textContent = unlocked ? 'اللودو' : 'اللودو (مقفل)';
  }

  // تحديث بطاقات الأبواب ومنطقة الذكريات فقط عندما تكون اللوحة مفتوحة لتخفيف العبء كل ثانية
  if (!state.dockCollapsed) {
    updateDoorCards(state);
    updateMemoryWingPanel(state);
  }
}
