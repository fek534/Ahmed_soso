/**
 * عالم أسماء — رحلة الـ 19
 * js/ui.js — واجهة المستخدم العربية RTL (شاشة الدخول، تجهيز البطاقة، HUD، المعاينة الزمنية، الأبواب، Toast)
 */

import {
  AVATAR_COLORS,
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

// حالة نموذج تجهيز الحساب عند أول دخول
let draftAvatarColor = AVATAR_COLORS[0].hex;
let draftAvatarPhoto = '';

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
    onboardingForm: qs('onboarding-form'),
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
    });

    dom.avatarColorPicker.appendChild(btn);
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
    const nameVal = (dom.onboardingNameInput?.value || 'أ').trim();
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
      console.error('Google sign-in error:', err);
      const errMsg = err?.message || `تعذّر إتمام تسجيل الدخول بحساب Google (${err?.code || 'unknown'}).`;
      if (dom.loginErrorBox) {
        dom.loginErrorBox.textContent = errMsg;
        dom.loginErrorBox.classList.remove('hidden');
      }
      if (err?.suggestRedirect) {
        dom.btnGoogleRedirectSignin?.classList.remove('hidden');
      }
      showToast(errMsg, 'error', 5500);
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
    const displayName = (dom.onboardingNameInput?.value || '').trim();
    if (!displayName) {
      showToast('يرجى إدخال اسم العرض داخل القصر.', 'warning');
      return;
    }
    await handlers.onSaveOnboarding({
      displayName,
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
  draftAvatarColor =
    user?.role === 'asmaa'
      ? '#c29136'
      : user?.role === 'admin'
        ? '#7f2e4c'
        : '#2c7a7b';
  draftAvatarPhoto = user?.photoURL || '';
  if (dom.onboardingNameInput) {
    dom.onboardingNameInput.value = user?.displayName || '';
  }
  if (dom.onboardingRoleLabel) {
    dom.onboardingRoleLabel.textContent = ROLE_LABELS[user?.role] || ROLE_LABELS.visitor;
  }
  buildAvatarColorSwatches();
  refreshOnboardingAvatarPreview();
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
