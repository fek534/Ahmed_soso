/**
 * عالم أسماء — رحلة الـ 19
 * js/memoryWall.js — متحكم نافذة «حائط ذكريات أسماء» (RTL + عربي Cairo + صور مضغوطة + صوت قصير)
 */

import {
  blobToDataUrl,
  createVoiceRecorder,
  pauseBgMusicForVoice,
  playChime,
  resumeBgMusicAfterVoice,
  validateAudioFile,
} from './audio.js';
import {
  addMemoryWallItem,
  deleteMemoryWallItem,
  getMemoryWallMedia,
} from './firebase.js';

const MAX_NOTE_CHARS = 400;
const MAX_VOICE_SEC = 25;
const MAX_VOICE_UPLOAD_BYTES = 450 * 1024;

function formatShortTimer(sec) {
  const s = Math.max(0, Math.floor(Number(sec || 0)));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function formatMemoryDate(ms) {
  if (!ms) return '';
  try {
    return new Intl.DateTimeFormat('ar-EG', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleDateString();
  }
}

export function createMemoryWallController({
  year = 2027,
  getUserState = () => ({ user: null, profile: null }),
  openModal = () => {},
  closeModal = () => {},
  showToast = () => {},
} = {}) {
  const countBadge = document.getElementById('mw-count-badge');
  const tabBoard = document.getElementById('mw-tab-board');
  const tabCompose = document.getElementById('mw-tab-compose');
  const panelBoard = document.getElementById('mw-panel-board');
  const panelCompose = document.getElementById('mw-panel-compose');
  const panelViewer = document.getElementById('mw-panel-viewer');

  const filterButtons = Array.from(document.querySelectorAll('[data-mw-filter]'));
  const gridEl = document.getElementById('mw-grid');
  const emptyStateEl = document.getElementById('mw-empty-state');
  const emptyAddBtn = document.getElementById('mw-empty-add-btn');

  const noteInput = document.getElementById('mw-note-input');
  const charCountEl = document.getElementById('mw-char-count');
  const photoInput = document.getElementById('mw-photo-input');
  const btnPickPhoto = document.getElementById('mw-btn-pick-photo');
  const photoPreviewWrap = document.getElementById('mw-photo-preview-wrap');
  const photoPreviewImg = document.getElementById('mw-photo-preview-img');
  const btnRemovePhoto = document.getElementById('mw-btn-remove-photo');

  const btnRecordVoice = document.getElementById('mw-btn-record-voice');
  const btnPickAudio = document.getElementById('mw-btn-pick-audio');
  const audioInput = document.getElementById('mw-audio-input');
  const voiceTimerEl = document.getElementById('mw-voice-timer');
  const voiceStatusEl = document.getElementById('mw-voice-status');
  const voicePreviewAudio = document.getElementById('mw-voice-preview');
  const btnRemoveVoice = document.getElementById('mw-btn-remove-voice');

  const btnSubmit = document.getElementById('mw-btn-submit');
  const formErrorEl = document.getElementById('mw-form-error');

  const viewerBackBtn = document.getElementById('mw-viewer-back');
  const viewerPrevBtn = document.getElementById('mw-viewer-prev');
  const viewerNextBtn = document.getElementById('mw-viewer-next');
  const viewerDeleteBtn = document.getElementById('mw-viewer-delete');
  const viewerAvatarEl = document.getElementById('mw-viewer-author-avatar');
  const viewerNameEl = document.getElementById('mw-viewer-author-name');
  const viewerRoleEl = document.getElementById('mw-viewer-author-role');
  const viewerDateEl = document.getElementById('mw-viewer-date');
  const viewerPhotoWrap = document.getElementById('mw-viewer-photo-wrap');
  const viewerPhotoImg = document.getElementById('mw-viewer-photo-img');
  const viewerPhotoLoading = document.getElementById('mw-viewer-photo-loading');
  const viewerTextEl = document.getElementById('mw-viewer-text');
  const viewerVoiceWrap = document.getElementById('mw-viewer-voice-wrap');
  const viewerAudioEl = document.getElementById('mw-viewer-audio');
  const viewerVoiceLoading = document.getElementById('mw-viewer-voice-loading');

  let memories = [];
  let activeFilter = 'all'; // 'all' | 'photo' | 'voice' | 'text'
  let activeView = 'board'; // 'board' | 'compose' | 'viewer'
  let activeMemoryId = '';
  let viewerLoadToken = 0;
  let deleteConfirmArmedId = '';
  let deleteConfirmTimer = 0;
  let isSubmitting = false;

  // Draft attachments state
  let draftImageFile = null;
  let draftPhotoObjectUrl = '';
  let draftVoiceBlob = null;
  let draftVoiceUrl = '';
  let draftVoiceDurationSec = 0;
  let voiceObjectUrl = '';
  let isRecording = false;
  let recorder = null;
  let recordAutoStopTimer = 0;

  // Cache lazily fetched media per memoryId to avoid repeated Firestore reads
  const mediaCache = new Map();

  function setFormError(msg = '') {
    if (!formErrorEl) return;
    formErrorEl.textContent = msg;
    formErrorEl.classList.toggle('hidden', !msg);
  }

  function updateCountBadge() {
    if (!countBadge) return;
    const n = memories.length;
    countBadge.textContent = n === 0 ? '0 ذكرى' : n === 1 ? 'ذكرى واحدة' : `${n} ذكريات`;
  }

  function getFilteredMemories() {
    if (activeFilter === 'photo') return memories.filter((m) => m.hasPhoto);
    if (activeFilter === 'voice') return memories.filter((m) => m.hasVoice);
    if (activeFilter === 'text') return memories.filter((m) => !m.hasPhoto && !m.hasVoice);
    return memories;
  }

  function setView(view) {
    activeView = view;
    if (view !== 'viewer' && viewerAudioEl) {
      viewerAudioEl.pause();
    }
    if (view !== 'compose' && isRecording) {
      stopVoiceRecording();
    }
    if (view !== 'viewer') {
      resetDeleteConfirm();
    }

    tabBoard?.classList.toggle('active', view === 'board' || view === 'viewer');
    tabBoard?.setAttribute('aria-selected', String(view === 'board' || view === 'viewer'));
    tabCompose?.classList.toggle('active', view === 'compose');
    tabCompose?.setAttribute('aria-selected', String(view === 'compose'));

    panelBoard?.classList.toggle('hidden', view !== 'board');
    panelCompose?.classList.toggle('hidden', view !== 'compose');
    panelViewer?.classList.toggle('hidden', view !== 'viewer');
  }

  function resetDeleteConfirm() {
    deleteConfirmArmedId = '';
    if (deleteConfirmTimer) {
      clearTimeout(deleteConfirmTimer);
      deleteConfirmTimer = 0;
    }
    if (viewerDeleteBtn) {
      viewerDeleteBtn.textContent = 'حذف الذكرى';
      viewerDeleteBtn.classList.remove('is-armed');
    }
  }

  function renderBoard() {
    updateCountBadge();
    if (!gridEl || !emptyStateEl) return;

    const list = getFilteredMemories();
    gridEl.innerHTML = '';
    emptyStateEl.classList.toggle('hidden', list.length > 0);
    gridEl.classList.toggle('hidden', list.length === 0);

    filterButtons.forEach((btn) => {
      const f = btn.dataset.mwFilter;
      const active = f === activeFilter;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    list.forEach((mem) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'mw-card';
      if (mem.authorRole === 'asmaa') card.classList.add('mw-card-host');
      card.style.setProperty('--mw-accent', mem.authorColor || '#8c6218');

      const pinDot = document.createElement('span');
      pinDot.className = 'mw-card-pin';
      pinDot.setAttribute('aria-hidden', 'true');
      card.appendChild(pinDot);

      if (mem.photoThumb) {
        const thumbWrap = document.createElement('div');
        thumbWrap.className = 'mw-card-thumb';
        const img = document.createElement('img');
        img.src = mem.photoThumb;
        img.alt = `صورة من ${mem.authorName}`;
        img.loading = 'lazy';
        thumbWrap.appendChild(img);
        card.appendChild(thumbWrap);
      } else if (mem.hasPhoto) {
        const thumbPlaceholder = document.createElement('div');
        thumbPlaceholder.className = 'mw-card-thumb mw-card-thumb-empty';
        thumbPlaceholder.textContent = 'صورة مرفقة';
        card.appendChild(thumbPlaceholder);
      }

      const textEl = document.createElement('p');
      textEl.className = 'mw-card-text';
      textEl.dir = 'auto';
      textEl.textContent = mem.text;
      card.appendChild(textEl);

      const footer = document.createElement('div');
      footer.className = 'mw-card-footer';

      const authorWrap = document.createElement('span');
      authorWrap.className = 'mw-card-author';
      authorWrap.dir = 'auto';
      authorWrap.textContent = mem.authorRole === 'asmaa' ? `👑 ${mem.authorName}` : mem.authorName;
      footer.appendChild(authorWrap);

      const metaTags = document.createElement('span');
      metaTags.className = 'mw-card-media-tags';
      const parts = [];
      if (mem.hasPhoto) parts.push('صورة');
      if (mem.hasVoice) {
        parts.push(mem.voiceDurationSec > 0 ? `صوت ${formatShortTimer(mem.voiceDurationSec)}` : 'صوت');
      }
      metaTags.textContent = parts.join(' • ') || formatMemoryDate(mem.createdAtMs);
      footer.appendChild(metaTags);

      card.appendChild(footer);
      card.addEventListener('click', () => openViewer(mem.id));
      gridEl.appendChild(card);
    });
  }

  async function openViewer(memoryId) {
    const mem = memories.find((m) => m.id === memoryId);
    if (!mem) {
      setView('board');
      renderBoard();
      return;
    }

    activeMemoryId = mem.id;
    resetDeleteConfirm();
    setView('viewer');

    if (viewerAvatarEl) {
      viewerAvatarEl.style.backgroundColor = mem.authorColor || '#8c6218';
      viewerAvatarEl.textContent = (mem.authorName || 'ص').trim().charAt(0) || 'ص';
    }
    if (viewerNameEl) {
      viewerNameEl.textContent = mem.authorName;
      viewerNameEl.dir = 'auto';
    }
    if (viewerRoleEl) {
      const roleLabel =
        mem.authorRole === 'asmaa'
          ? 'صاحبة الحفلة'
          : mem.authorRole === 'admin'
            ? 'منظّم الحفلة'
            : 'ضيف / صديق';
      viewerRoleEl.textContent = roleLabel;
      viewerRoleEl.classList.toggle('is-host', mem.authorRole === 'asmaa');
    }
    if (viewerDateEl) {
      viewerDateEl.textContent = formatMemoryDate(mem.createdAtMs);
    }
    if (viewerTextEl) {
      viewerTextEl.textContent = mem.text;
      viewerTextEl.dir = 'auto';
    }

    const { user } = getUserState();
    const canDelete = Boolean(
      user && (user.uid === mem.authorUid || user.role === 'admin')
    );
    viewerDeleteBtn?.classList.toggle('hidden', !canDelete);

    // تحديث أزرار السابق / التالي حسب الفلتر الحالي
    const navList = getFilteredMemories();
    const idx = navList.findIndex((m) => m.id === mem.id);
    if (viewerPrevBtn) viewerPrevBtn.disabled = navList.length <= 1 || idx === -1;
    if (viewerNextBtn) viewerNextBtn.disabled = navList.length <= 1 || idx === -1;

    // عرض المعاينة المصغرة فوراً إن وجدت ريثما تُجلب الصورة الكاملة
    if (viewerPhotoWrap && viewerPhotoImg && viewerPhotoLoading) {
      viewerPhotoWrap.classList.toggle('hidden', !mem.hasPhoto);
      if (mem.hasPhoto) {
        if (mem.photoThumb) {
          viewerPhotoImg.src = mem.photoThumb;
          viewerPhotoImg.classList.remove('hidden');
        } else {
          viewerPhotoImg.removeAttribute('src');
          viewerPhotoImg.classList.add('hidden');
        }
        viewerPhotoLoading.classList.remove('hidden');
      } else {
        viewerPhotoImg.removeAttribute('src');
        viewerPhotoLoading.classList.add('hidden');
      }
    }

    if (viewerVoiceWrap && viewerAudioEl && viewerVoiceLoading) {
      viewerAudioEl.pause();
      viewerAudioEl.removeAttribute('src');
      viewerAudioEl.load();
      viewerVoiceWrap.classList.toggle('hidden', !mem.hasVoice);
      if (mem.hasVoice) {
        viewerAudioEl.classList.add('hidden');
        viewerVoiceLoading.classList.remove('hidden');
      } else {
        viewerVoiceLoading.classList.add('hidden');
      }
    }

    if (!mem.hasPhoto && !mem.hasVoice) return;

    const myToken = ++viewerLoadToken;
    let media = mediaCache.get(mem.id);
    if (!media) {
      try {
        media = await getMemoryWallMedia(year, mem.id, {
          hasPhoto: mem.hasPhoto,
          hasVoice: mem.hasVoice,
        });
        mediaCache.set(mem.id, media);
      } catch (err) {
        console.warn('[MemoryWall] media fetch error:', err);
        media = { photoDataUrl: '', audioDataUrl: '' };
      }
    }

    if (myToken !== viewerLoadToken || activeMemoryId !== mem.id || activeView !== 'viewer') {
      return;
    }

    if (mem.hasPhoto && viewerPhotoImg && viewerPhotoLoading) {
      viewerPhotoLoading.classList.add('hidden');
      if (media.photoDataUrl) {
        viewerPhotoImg.src = media.photoDataUrl;
        viewerPhotoImg.classList.remove('hidden');
      } else if (mem.photoThumb) {
        viewerPhotoImg.src = mem.photoThumb;
        viewerPhotoImg.classList.remove('hidden');
      }
    }

    if (mem.hasVoice && viewerAudioEl && viewerVoiceLoading) {
      viewerVoiceLoading.classList.add('hidden');
      if (media.audioDataUrl) {
        viewerAudioEl.src = media.audioDataUrl;
        viewerAudioEl.classList.remove('hidden');
      } else {
        viewerVoiceLoading.textContent = 'تعذّر تحميل التسجيل الصوتي.';
        viewerVoiceLoading.classList.remove('hidden');
      }
    }
  }

  function stepViewer(delta) {
    const navList = getFilteredMemories();
    if (navList.length <= 1) return;
    const curIdx = navList.findIndex((m) => m.id === activeMemoryId);
    const nextIdx = (curIdx + delta + navList.length) % navList.length;
    openViewer(navList[nextIdx].id);
  }

  function clearDraftPhoto() {
    draftImageFile = null;
    if (draftPhotoObjectUrl) {
      URL.revokeObjectURL(draftPhotoObjectUrl);
      draftPhotoObjectUrl = '';
    }
    if (photoInput) photoInput.value = '';
    if (photoPreviewImg) photoPreviewImg.removeAttribute('src');
    photoPreviewWrap?.classList.add('hidden');
  }

  function clearDraftVoice() {
    draftVoiceBlob = null;
    draftVoiceUrl = '';
    draftVoiceDurationSec = 0;
    if (voiceObjectUrl) {
      URL.revokeObjectURL(voiceObjectUrl);
      voiceObjectUrl = '';
    }
    if (audioInput) audioInput.value = '';
    if (voicePreviewAudio) {
      voicePreviewAudio.pause();
      voicePreviewAudio.removeAttribute('src');
      voicePreviewAudio.load();
      voicePreviewAudio.classList.add('hidden');
    }
    btnRemoveVoice?.classList.add('hidden');
    if (voiceTimerEl) voiceTimerEl.textContent = `00:00 / ${formatShortTimer(MAX_VOICE_SEC)}`;
    if (voiceStatusEl) {
      voiceStatusEl.textContent = 'اختياري: سجّل تهنئة قصيرة (حتى 25 ثانية) أو اختر ملفاً صوتياً خفيفاً.';
    }
  }

  function stopVoiceRecording() {
    if (recordAutoStopTimer) {
      clearTimeout(recordAutoStopTimer);
      recordAutoStopTimer = 0;
    }
    if (recorder && isRecording) {
      try {
        recorder.stop();
      } catch {
        // ignore
      }
    }
    isRecording = false;
    if (btnRecordVoice) {
      btnRecordVoice.textContent = 'تسجيل صوت قصير';
      btnRecordVoice.classList.remove('is-recording');
    }
    resumeBgMusicAfterVoice();
  }

  function showDraftVoicePreview(srcUrl, durationSec) {
    if (!voicePreviewAudio) return;
    voicePreviewAudio.src = srcUrl;
    voicePreviewAudio.classList.remove('hidden');
    btnRemoveVoice?.classList.remove('hidden');
    if (voiceTimerEl) {
      voiceTimerEl.textContent = `${formatShortTimer(durationSec)} / ${formatShortTimer(MAX_VOICE_SEC)}`;
    }
    if (voiceStatusEl) {
      voiceStatusEl.textContent = 'التسجيل جاهز للإرفاق مع ذكراك.';
    }
  }

  function resetComposer() {
    if (noteInput) noteInput.value = '';
    if (charCountEl) charCountEl.textContent = `0 / ${MAX_NOTE_CHARS}`;
    clearDraftPhoto();
    clearDraftVoice();
    setFormError('');
  }

  // ==================== ربط الأحداث ====================
  tabBoard?.addEventListener('click', () => {
    setView('board');
    renderBoard();
  });

  tabCompose?.addEventListener('click', () => {
    setView('compose');
    noteInput?.focus();
  });

  emptyAddBtn?.addEventListener('click', () => {
    setView('compose');
    noteInput?.focus();
  });

  filterButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      activeFilter = btn.dataset.mwFilter || 'all';
      renderBoard();
    });
  });

  noteInput?.addEventListener('input', () => {
    const len = noteInput.value.length;
    if (charCountEl) charCountEl.textContent = `${len} / ${MAX_NOTE_CHARS}`;
    if (formErrorEl && !formErrorEl.classList.contains('hidden')) setFormError('');
  });

  btnPickPhoto?.addEventListener('click', () => photoInput?.click());
  btnRemovePhoto?.addEventListener('click', clearDraftPhoto);

  photoInput?.addEventListener('change', () => {
    const file = photoInput.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setFormError('يرجى اختيار ملف صورة صالح (JPG / PNG / WebP).');
      photoInput.value = '';
      return;
    }
    if (draftPhotoObjectUrl) URL.revokeObjectURL(draftPhotoObjectUrl);
    draftImageFile = file;
    draftPhotoObjectUrl = URL.createObjectURL(file);
    if (photoPreviewImg) photoPreviewImg.src = draftPhotoObjectUrl;
    photoPreviewWrap?.classList.remove('hidden');
    setFormError('');
  });

  btnPickAudio?.addEventListener('click', () => audioInput?.click());
  btnRemoveVoice?.addEventListener('click', clearDraftVoice);

  audioInput?.addEventListener('change', async () => {
    const file = audioInput.files?.[0];
    if (!file) return;
    if (isRecording) stopVoiceRecording();
    try {
      if (file.size > MAX_VOICE_UPLOAD_BYTES) {
        throw new Error('حجم الملف الصوتي كبير لحائط الذكريات (الحد الأقصى ~450KB أو 25 ثانية).');
      }
      const { durationSec } = await validateAudioFile(file);
      if (durationSec > MAX_VOICE_SEC + 1) {
        throw new Error(`مدة المقطع الصوتي (${durationSec}ث) تتجاوز الحد المسموح (25 ثانية).`);
      }
      const dataUrl = await blobToDataUrl(file);
      draftVoiceBlob = null;
      draftVoiceUrl = dataUrl;
      draftVoiceDurationSec = Math.min(MAX_VOICE_SEC, durationSec || 0);
      showDraftVoicePreview(dataUrl, draftVoiceDurationSec);
      setFormError('');
    } catch (err) {
      setFormError(err?.message || 'تعذّر إرفاق الملف الصوتي.');
      audioInput.value = '';
    }
  });

  btnRecordVoice?.addEventListener('click', async () => {
    if (isRecording) {
      stopVoiceRecording();
      return;
    }
    clearDraftVoice();
    setFormError('');
    pauseBgMusicForVoice();

    recorder = createVoiceRecorder({
      onTick: (sec) => {
        if (voiceTimerEl) {
          voiceTimerEl.textContent = `${formatShortTimer(sec)} / ${formatShortTimer(MAX_VOICE_SEC)}`;
        }
        if (sec >= MAX_VOICE_SEC && isRecording) {
          stopVoiceRecording();
        }
      },
      onStop: (result) => {
        isRecording = false;
        if (recordAutoStopTimer) {
          clearTimeout(recordAutoStopTimer);
          recordAutoStopTimer = 0;
        }
        resumeBgMusicAfterVoice();
        if (btnRecordVoice) {
          btnRecordVoice.textContent = 'تسجيل صوت قصير';
          btnRecordVoice.classList.remove('is-recording');
        }
        if (!result?.blob || result.blob.size < 400) {
          if (voiceStatusEl) voiceStatusEl.textContent = 'التسجيل قصير جداً، حاول مرة أخرى.';
          return;
        }
        if (result.blob.size > MAX_VOICE_UPLOAD_BYTES) {
          setFormError('حجم التسجيل أكبر من المسموح، جرّب تسجيل مقطع أقصر.');
          return;
        }
        draftVoiceBlob = result.blob;
        draftVoiceUrl = '';
        draftVoiceDurationSec = Math.min(MAX_VOICE_SEC, Math.round(result.durationSec || 1));
        if (voiceObjectUrl) URL.revokeObjectURL(voiceObjectUrl);
        voiceObjectUrl = URL.createObjectURL(result.blob);
        showDraftVoicePreview(voiceObjectUrl, draftVoiceDurationSec);
      },
      onError: (msg) => {
        isRecording = false;
        resumeBgMusicAfterVoice();
        if (btnRecordVoice) {
          btnRecordVoice.textContent = 'تسجيل صوت قصير';
          btnRecordVoice.classList.remove('is-recording');
        }
        setFormError(msg || 'تعذّر الوصول للميكروفون لتسجيل التهنئة.');
      },
    });

    try {
      await recorder.start();
      isRecording = true;
      if (btnRecordVoice) {
        btnRecordVoice.textContent = 'إيقاف التسجيل';
        btnRecordVoice.classList.add('is-recording');
      }
      if (voiceStatusEl) voiceStatusEl.textContent = 'جارٍ التسجيل... اضغط إيقاف عند الانتهاء.';
      recordAutoStopTimer = window.setTimeout(() => {
        if (isRecording) stopVoiceRecording();
      }, (MAX_VOICE_SEC + 0.5) * 1000);
    } catch {
      isRecording = false;
      resumeBgMusicAfterVoice();
    }
  });

  voicePreviewAudio?.addEventListener('play', () => pauseBgMusicForVoice());
  voicePreviewAudio?.addEventListener('pause', () => {
    if (!isRecording) resumeBgMusicAfterVoice();
  });
  voicePreviewAudio?.addEventListener('ended', () => {
    if (!isRecording) resumeBgMusicAfterVoice();
  });

  viewerAudioEl?.addEventListener('play', () => pauseBgMusicForVoice());
  viewerAudioEl?.addEventListener('pause', () => resumeBgMusicAfterVoice());
  viewerAudioEl?.addEventListener('ended', () => resumeBgMusicAfterVoice());

  btnSubmit?.addEventListener('click', async () => {
    if (isSubmitting) return;
    if (isRecording) {
      setFormError('أوقف التسجيل الصوتي أولاً قبل نشر الذكرى.');
      return;
    }
    const text = String(noteInput?.value || '').trim();
    if (!text) {
      setFormError('اكتب رسالة تهنئة لأسماء أولاً.');
      noteInput?.focus();
      return;
    }

    const { user, profile } = getUserState();
    if (!user) {
      setFormError('يجب تسجيل الدخول أولاً لنشر الذكرى.');
      return;
    }

    isSubmitting = true;
    btnSubmit.disabled = true;
    const origText = btnSubmit.textContent;
    btnSubmit.textContent = 'جارٍ التثبيت على الحائط...';
    setFormError('');

    try {
      await addMemoryWallItem(user, profile, year, {
        text,
        imageFile: draftImageFile,
        voiceBlob: draftVoiceBlob,
        voiceUrl: draftVoiceUrl,
        voiceDurationSec: draftVoiceDurationSec,
      });
      resetComposer();
      playChime('success');
      showToast('تم تثبيت ذكراك على حائط ذكريات أسماء!', 'success', 3400);
      setView('board');
      renderBoard();
    } catch (err) {
      console.error('[MemoryWall] submit error:', err);
      setFormError(err?.message || 'تعذّر حفظ الذكرى الآن. حاول مرة أخرى.');
    } finally {
      isSubmitting = false;
      btnSubmit.disabled = false;
      btnSubmit.textContent = origText || 'تثبيت الذكرى على الحائط';
    }
  });

  viewerBackBtn?.addEventListener('click', () => {
    setView('board');
    renderBoard();
  });

  viewerPrevBtn?.addEventListener('click', () => stepViewer(-1));
  viewerNextBtn?.addEventListener('click', () => stepViewer(1));

  viewerDeleteBtn?.addEventListener('click', async () => {
    const mem = memories.find((m) => m.id === activeMemoryId);
    if (!mem) return;

    if (deleteConfirmArmedId !== mem.id) {
      deleteConfirmArmedId = mem.id;
      viewerDeleteBtn.textContent = 'تأكيد الحذف؟';
      viewerDeleteBtn.classList.add('is-armed');
      if (deleteConfirmTimer) clearTimeout(deleteConfirmTimer);
      deleteConfirmTimer = window.setTimeout(resetDeleteConfirm, 4000);
      return;
    }

    resetDeleteConfirm();
    viewerDeleteBtn.disabled = true;
    try {
      await deleteMemoryWallItem(year, mem.id, {
        hasPhoto: mem.hasPhoto,
        hasVoice: mem.hasVoice,
      });
      mediaCache.delete(mem.id);
      showToast('تم حذف الذكرى من الحائط.', 'info', 2500);
      setView('board');
      renderBoard();
    } catch (err) {
      console.error('[MemoryWall] delete error:', err);
      showToast('تعذّر حذف الذكرى، ربما لا تملك صلاحية الحذف.', 'error', 3400);
    } finally {
      viewerDeleteBtn.disabled = false;
    }
  });

  return {
    setMemories(nextList = []) {
      memories = Array.isArray(nextList) ? nextList : [];
      updateCountBadge();
      if (activeView === 'board') {
        renderBoard();
      } else if (activeView === 'viewer' && !memories.some((m) => m.id === activeMemoryId)) {
        setView('board');
        renderBoard();
      }
    },

    open({ memoryId = '', tab = 'board' } = {}) {
      openModal('memory-wall-modal');
      if (memoryId && memories.some((m) => m.id === memoryId)) {
        openViewer(memoryId);
      } else if (tab === 'compose') {
        setView('compose');
        renderBoard();
        noteInput?.focus();
      } else {
        setView('board');
        renderBoard();
      }
    },

    onModalClosed() {
      stopVoiceRecording();
      if (viewerAudioEl) viewerAudioEl.pause();
      if (voicePreviewAudio) voicePreviewAudio.pause();
      resumeBgMusicAfterVoice();
      resetDeleteConfirm();
      viewerLoadToken += 1;
    },

    close() {
      closeModal('memory-wall-modal');
    },

    dispose() {
      stopVoiceRecording();
      clearDraftPhoto();
      clearDraftVoice();
      mediaCache.clear();
    },
  };
}
