/**
 * عالم أسماء — رحلة الـ 19
 * js/djBooth.js — متحكم «محطة الموسيقى (DJ Booth)» المتزامنة لحظياً عبر Firebase Realtime Database
 * - المزامنة: الأغنية الحالية، التشغيل/الإيقاف، ولحظة التشغيل الفعلية (serverTimeOffset)
 * - الصلاحيات: أسماء (صاحبة الحفلة) والإدارة تتحكم بالتشغيل والتخطي، والضيوف يقترحون الأغاني للقائمة
 * - التحكم الفردي: كتم ومستوى صوت مستقل لكل جهاز متزامن مع الشريط العلوي
 */

import {
  getAudioContext,
  getMusicVolume,
  isBgMusicPausedForVoice,
  isMuted,
  onBgMusicDuckChange,
  setMusicVolume,
  setMuted,
} from './audio.js';
import { USE_MOCK } from './config.js';
import {
  DJ_PLAYLIST,
  createDjAudioEngine,
  getDjTrackById,
  getNextDjTrackId,
} from './djTracks.js';
import { getFirebaseInternals } from './firebase.js';

const MOCK_DJ_STATE_KEY = 'asmaa_dj_state_v1';
const MOCK_DJ_QUEUE_KEY = 'asmaa_dj_queue_v1';
const MAX_QUEUE_ITEMS = 15;

function formatTimeMMSS(sec) {
  const s = Math.max(0, Math.floor(Number(sec || 0)));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export function createDjBoothController({
  getEffectiveNowMs = () => Date.now(),
  getUserState = () => ({ user: null, profile: null }),
  onVolumeSync = () => {},
  openModal = () => {},
  closeModal = () => {},
  showToast = () => {},
} = {}) {
  const btnHudDj = document.getElementById('btn-dj-booth');
  const nowTitleEl = document.getElementById('dj-now-title');
  const nowSubtitleEl = document.getElementById('dj-now-subtitle');
  const nowMoodEl = document.getElementById('dj-now-mood');
  const nowUpdatedByEl = document.getElementById('dj-now-updated-by');
  const eqIndicatorEl = document.getElementById('dj-eq-indicator');
  const progressFillEl = document.getElementById('dj-progress-fill');
  const timeCurEl = document.getElementById('dj-time-current');
  const timeTotalEl = document.getElementById('dj-time-total');

  const hostControlsEl = document.getElementById('dj-host-controls');
  const guestHintEl = document.getElementById('dj-guest-hint');
  const btnPrev = document.getElementById('dj-btn-prev');
  const btnPlayPause = document.getElementById('dj-btn-play-pause');
  const btnNext = document.getElementById('dj-btn-next');

  const btnMuteDevice = document.getElementById('dj-btn-mute');
  const volumeSlider = document.getElementById('dj-volume-slider');
  const volumeLabel = document.getElementById('dj-volume-label');

  const queueCountEl = document.getElementById('dj-queue-count');
  const queueListEl = document.getElementById('dj-queue-list');
  const queueEmptyEl = document.getElementById('dj-queue-empty');
  const playlistEl = document.getElementById('dj-playlist');

  const engine = createDjAudioEngine({
    getEffectiveNowMs,
    getAudioContext,
    getMusicVolume,
    isMuted,
    isDucked: isBgMusicPausedForVoice,
  });

  const unsubDuck = onBgMusicDuckChange(() => {
    engine.refreshGain();
  });

  let djState = {
    trackId: DJ_PLAYLIST[0].id,
    isPlaying: true,
    startedAtMs: getEffectiveNowMs(),
    pausedAtSec: 0,
    updatedByUid: '',
    updatedByName: '',
    updatedAt: getEffectiveNowMs(),
  };
  let queueItems = [];
  let inHall = false;
  let userListenOutside = false;
  let started = false;
  let permWarned = false;
  let progressTimerId = 0;

  let rtdbStateRef = null;
  let rtdbStateHandler = null;
  let rtdbQueueRef = null;
  let rtdbQueueHandler = null;
  let bcChannel = null;

  function isHostOrAdmin() {
    const { user, profile } = getUserState();
    const role = String(profile?.role || user?.role || 'visitor');
    return role === 'asmaa' || role === 'admin';
  }

  function updateEngineActivity() {
    engine.setActive(inHall || userListenOutside);
    syncHudButton();
  }

  function syncHudButton() {
    if (!btnHudDj) return;
    const playingAudible = djState.isPlaying && !isMuted() && (inHall || userListenOutside);
    btnHudDj.classList.toggle('is-playing', Boolean(djState.isPlaying));
    btnHudDj.classList.toggle('is-audible', playingAudible);
    const track = getDjTrackById(djState.trackId);
    btnHudDj.title = `محطة الموسيقى: ${track.title}${djState.isPlaying ? ' (قيد التشغيل)' : ' (متوقفة مؤقتاً)'}`;
  }

  function syncDeviceVolumeUI() {
    const muted = isMuted();
    const pct = Math.round(getMusicVolume() * 100);
    if (volumeSlider) volumeSlider.value = String(muted ? 0 : pct);
    if (volumeLabel) volumeLabel.textContent = muted ? 'مكتوم' : `${pct}%`;
    if (btnMuteDevice) {
      btnMuteDevice.textContent = muted ? 'تشغيل الصوت' : 'كتم جهازي';
      btnMuteDevice.classList.toggle('is-muted', muted);
    }
    engine.refreshGain();
    syncHudButton();
  }

  function renderProgress() {
    const { track, posSec } = engine.getPlaybackProgress();
    const total = Math.max(1, track.loopDurationSec);
    const pct = Math.max(0, Math.min(100, (posSec / total) * 100));
    if (progressFillEl) progressFillEl.style.width = `${pct.toFixed(1)}%`;
    if (timeCurEl) timeCurEl.textContent = formatTimeMMSS(posSec);
    if (timeTotalEl) timeTotalEl.textContent = formatTimeMMSS(total);
  }

  function renderQueue() {
    if (!queueListEl || !queueEmptyEl) return;
    if (queueCountEl) queueCountEl.textContent = String(queueItems.length);
    queueListEl.innerHTML = '';
    queueEmptyEl.classList.toggle('hidden', queueItems.length > 0);
    queueListEl.classList.toggle('hidden', queueItems.length === 0);

    const { user } = getUserState();
    const host = isHostOrAdmin();

    queueItems.forEach((item, idx) => {
      const track = getDjTrackById(item.trackId);
      const row = document.createElement('div');
      row.className = 'dj-queue-item';
      row.style.setProperty('--dj-accent', track.accentColor);

      const meta = document.createElement('div');
      meta.className = 'dj-queue-meta';
      const title = document.createElement('strong');
      title.textContent = `${idx + 1}. ${track.title}`;
      const sub = document.createElement('span');
      sub.dir = 'auto';
      sub.textContent = `اقتراح: ${item.suggestedByName || 'ضيف'}`;
      meta.appendChild(title);
      meta.appendChild(sub);
      row.appendChild(meta);

      const actions = document.createElement('div');
      actions.className = 'dj-queue-actions';
      if (host) {
        const playBtn = document.createElement('button');
        playBtn.type = 'button';
        playBtn.className = 'btn-royal-primary btn-sm';
        playBtn.textContent = 'تشغيل';
        playBtn.addEventListener('click', () => playQueuedItem(item));
        actions.appendChild(playBtn);
      }
      if (host || (user && user.uid === item.suggestedByUid)) {
        const rmBtn = document.createElement('button');
        rmBtn.type = 'button';
        rmBtn.className = 'dj-rm-btn';
        rmBtn.textContent = 'حذف';
        rmBtn.addEventListener('click', () => removeQueueItem(item.id));
        actions.appendChild(rmBtn);
      }
      row.appendChild(actions);
      queueListEl.appendChild(row);
    });
  }

  function renderPlaylist() {
    if (!playlistEl) return;
    playlistEl.innerHTML = '';
    const host = isHostOrAdmin();

    DJ_PLAYLIST.forEach((track) => {
      const isCurrent = track.id === djState.trackId;
      const row = document.createElement('div');
      row.className = 'dj-track-row';
      if (isCurrent) row.classList.add('is-current');
      row.style.setProperty('--dj-accent', track.accentColor);

      const swatch = document.createElement('span');
      swatch.className = 'dj-track-swatch';
      swatch.setAttribute('aria-hidden', 'true');
      row.appendChild(swatch);

      const info = document.createElement('div');
      info.className = 'dj-track-info';
      const title = document.createElement('strong');
      title.textContent = track.title;
      const sub = document.createElement('span');
      sub.textContent = `${track.subtitle} • ${track.bpm} BPM`;
      info.appendChild(title);
      info.appendChild(sub);
      row.appendChild(info);

      const btn = document.createElement('button');
      btn.type = 'button';
      if (host) {
        btn.className = isCurrent && djState.isPlaying ? 'btn-secondary-gold btn-sm' : 'btn-royal-primary btn-sm';
        btn.textContent = isCurrent && djState.isPlaying ? 'يعمل الآن' : 'تشغيل الآن';
        btn.disabled = isCurrent && djState.isPlaying;
        btn.addEventListener('click', () => playTrack(track.id));
      } else {
        btn.className = 'btn-secondary-gold btn-sm';
        btn.textContent = 'اقترح التالي';
        btn.addEventListener('click', () => suggestTrack(track.id));
      }
      row.appendChild(btn);

      playlistEl.appendChild(row);
    });
  }

  function renderPanel() {
    const track = getDjTrackById(djState.trackId);
    const host = isHostOrAdmin();

    if (nowTitleEl) nowTitleEl.textContent = track.title;
    if (nowSubtitleEl) nowSubtitleEl.textContent = track.subtitle;
    if (nowMoodEl) nowMoodEl.textContent = track.mood;
    if (nowUpdatedByEl) {
      nowUpdatedByEl.dir = 'auto';
      nowUpdatedByEl.textContent = djState.updatedByName
        ? `بواسطة: ${djState.updatedByName}`
        : 'موسيقى الحفلة الافتراضية';
    }
    eqIndicatorEl?.classList.toggle('is-playing', Boolean(djState.isPlaying));
    if (btnPlayPause) {
      btnPlayPause.textContent = djState.isPlaying ? 'إيقاف مؤقت للجميع' : 'تشغيل للجميع';
    }

    hostControlsEl?.classList.toggle('hidden', !host);
    guestHintEl?.classList.toggle('hidden', host);

    syncDeviceVolumeUI();
    renderProgress();
    renderQueue();
    renderPlaylist();
    syncHudButton();
  }

  function applyRemoteState(nextVal) {
    if (!nextVal || typeof nextVal !== 'object') return;
    djState = {
      trackId: getDjTrackById(nextVal.trackId).id,
      isPlaying: Boolean(nextVal.isPlaying),
      startedAtMs: Number(nextVal.startedAtMs || getEffectiveNowMs()),
      pausedAtSec: Number(nextVal.pausedAtSec || 0),
      updatedByUid: String(nextVal.updatedByUid || ''),
      updatedByName: String(nextVal.updatedByName || ''),
      updatedAt: Number(nextVal.updatedAt || getEffectiveNowMs()),
    };
    engine.syncState(djState);
    renderPanel();
  }

  function applyRemoteQueue(val) {
    if (!val || typeof val !== 'object') {
      queueItems = [];
      renderQueue();
      return;
    }
    queueItems = Object.entries(val)
      .map(([id, item]) => ({
        id,
        trackId: String(item?.trackId || DJ_PLAYLIST[0].id),
        suggestedByUid: String(item?.suggestedByUid || ''),
        suggestedByName: String(item?.suggestedByName || 'ضيف').slice(0, 32),
        createdAt: Number(item?.createdAt || 0),
      }))
      .sort((a, b) => a.createdAt - b.createdAt)
      .slice(0, MAX_QUEUE_ITEMS);
    renderQueue();
  }

  function writeStateToBackend(nextState) {
    const { user, profile } = getUserState();
    if (!user) return;
    const payload = {
      trackId: getDjTrackById(nextState.trackId).id,
      isPlaying: Boolean(nextState.isPlaying),
      startedAtMs: Number(nextState.startedAtMs),
      pausedAtSec: Number(nextState.pausedAtSec || 0),
      updatedByUid: user.uid,
      updatedByName: String(profile?.displayName || user.displayName || 'أسماء').slice(0, 32),
      updatedAt: getEffectiveNowMs(),
    };

    // تحديث فوري محلي للسلاسة
    applyRemoteState(payload);

    const fbInfo = getFirebaseInternals();
    if (fbInfo.mode === 'firebase' && fbInfo.rtdb && fbInfo.modules?.rtdbMod?.set) {
      const { ref, set } = fbInfo.modules.rtdbMod;
      set(ref(fbInfo.rtdb, 'djBooth/state'), payload).catch((err) => {
        console.warn('[DJBooth] state write warning:', err?.code || err);
        if (!permWarned && err?.code === 'PERMISSION_DENIED') {
          permWarned = true;
          showToast('محطة الموسيقى تحتاج تحديث قواعد database.rules.json في Firebase Console.', 'warning', 4500);
        }
      });
      return;
    }

    try {
      localStorage.setItem(MOCK_DJ_STATE_KEY, JSON.stringify(payload));
      bcChannel?.postMessage({ type: 'dj_state', payload });
    } catch {
      // ignore
    }
  }

  function playTrack(trackId) {
    if (!isHostOrAdmin()) {
      showToast('أسماء أو الإدارة فقط تتحكم في تغيير الأغنية للجميع — يمكنك اقتراحها!', 'info', 2800);
      return;
    }
    const track = getDjTrackById(trackId);
    writeStateToBackend({
      trackId: track.id,
      isPlaying: true,
      startedAtMs: getEffectiveNowMs(),
      pausedAtSec: 0,
    });
    showToast(`تم تشغيل «${track.title}» للجميع.`, 'success', 2400);
  }

  function playPauseToggle() {
    if (!isHostOrAdmin()) return;
    if (djState.isPlaying) {
      const { posSec } = engine.getPlaybackProgress();
      writeStateToBackend({
        trackId: djState.trackId,
        isPlaying: false,
        startedAtMs: djState.startedAtMs,
        pausedAtSec: posSec,
      });
    } else {
      const resumedStart = getEffectiveNowMs() - Number(djState.pausedAtSec || 0) * 1000;
      writeStateToBackend({
        trackId: djState.trackId,
        isPlaying: true,
        startedAtMs: resumedStart,
        pausedAtSec: 0,
      });
    }
  }

  function skipTrack(delta = 1) {
    if (!isHostOrAdmin()) return;
    if (delta > 0 && queueItems.length > 0) {
      playQueuedItem(queueItems[0]);
      return;
    }
    const nextId = getNextDjTrackId(djState.trackId, delta);
    playTrack(nextId);
  }

  function playQueuedItem(item) {
    if (!isHostOrAdmin() || !item) return;
    removeQueueItem(item.id, { silent: true });
    playTrack(item.trackId);
  }

  function removeQueueItem(itemId, { silent = false } = {}) {
    if (!itemId) return;
    const target = queueItems.find((q) => q.id === itemId);
    const { user } = getUserState();
    if (!isHostOrAdmin() && (!user || target?.suggestedByUid !== user.uid)) return;

    const fbInfo = getFirebaseInternals();
    if (fbInfo.mode === 'firebase' && fbInfo.rtdb && fbInfo.modules?.rtdbMod?.remove) {
      const { ref, remove } = fbInfo.modules.rtdbMod;
      remove(ref(fbInfo.rtdb, `djBooth/queue/${itemId}`)).catch((err) => {
        console.warn('[DJBooth] remove queue warning:', err?.code || err);
      });
    } else {
      const next = queueItems.filter((q) => q.id !== itemId);
      const mapObj = {};
      next.forEach((it) => { mapObj[it.id] = it; });
      applyRemoteQueue(mapObj);
      try {
        localStorage.setItem(MOCK_DJ_QUEUE_KEY, JSON.stringify(mapObj));
        bcChannel?.postMessage({ type: 'dj_queue', payload: mapObj });
      } catch { /* ignore */ }
    }
    if (!silent) showToast('تمت إزالة الاقتراح من القائمة.', 'info', 2000);
  }

  function suggestTrack(trackId) {
    const { user, profile } = getUserState();
    if (!user) {
      showToast('سجّل الدخول أولاً لاقتراح أغنية.', 'warning', 2400);
      return;
    }
    const track = getDjTrackById(trackId);
    if (queueItems.length >= MAX_QUEUE_ITEMS) {
      showToast('قائمة الاقتراحات ممتلئة الآن — انتظر تشغيل أغنية أولاً.', 'warning', 2600);
      return;
    }
    if (queueItems.some((q) => q.trackId === track.id && q.suggestedByUid === user.uid)) {
      showToast('لقد اقترحت هذه الأغنية بالفعل في القائمة.', 'info', 2200);
      return;
    }

    const payload = {
      trackId: track.id,
      suggestedByUid: user.uid,
      suggestedByName: String(profile?.displayName || user.displayName || 'ضيف').slice(0, 32),
      createdAt: getEffectiveNowMs(),
    };

    const fbInfo = getFirebaseInternals();
    if (fbInfo.mode === 'firebase' && fbInfo.rtdb && fbInfo.modules?.rtdbMod?.push) {
      const { ref, push, set } = fbInfo.modules.rtdbMod;
      const newRef = push(ref(fbInfo.rtdb, 'djBooth/queue'));
      set(newRef, payload)
        .then(() => {
          showToast(`تم اقتراح «${track.title}» في القائمة!`, 'success', 2400);
        })
        .catch((err) => {
          console.warn('[DJBooth] suggest warning:', err?.code || err);
          if (!permWarned && err?.code === 'PERMISSION_DENIED') {
            permWarned = true;
            showToast('محطة الموسيقى تحتاج تحديث قواعد database.rules.json في Firebase Console.', 'warning', 4500);
          } else {
            showToast('تعذّر إرسال الاقتراح الآن.', 'error', 2600);
          }
        });
      return;
    }

    const id = `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const mapObj = {};
    queueItems.forEach((it) => { mapObj[it.id] = it; });
    mapObj[id] = payload;
    applyRemoteQueue(mapObj);
    try {
      localStorage.setItem(MOCK_DJ_QUEUE_KEY, JSON.stringify(mapObj));
      bcChannel?.postMessage({ type: 'dj_queue', payload: mapObj });
    } catch { /* ignore */ }
    showToast(`تم اقتراح «${track.title}» في القائمة!`, 'success', 2400);
  }

  function start() {
    if (started) {
      renderPanel();
      return;
    }
    started = true;
    engine.syncState(djState);

    const fbInfo = getFirebaseInternals();
    if (fbInfo.mode === 'firebase' && fbInfo.rtdb && fbInfo.modules?.rtdbMod?.onValue) {
      const { ref, onValue } = fbInfo.modules.rtdbMod;
      rtdbStateRef = ref(fbInfo.rtdb, 'djBooth/state');
      rtdbStateHandler = (snap) => {
        const val = snap?.val?.();
        if (val) applyRemoteState(val);
      };
      onValue(rtdbStateRef, rtdbStateHandler, (err) => {
        console.warn('[DJBooth] state listener warning:', err?.code || err);
        if (!permWarned && err?.code === 'PERMISSION_DENIED') {
          permWarned = true;
          showToast('محطة الموسيقى تحتاج تحديث قواعد database.rules.json في Firebase Console.', 'warning', 4500);
        }
      });

      rtdbQueueRef = ref(fbInfo.rtdb, 'djBooth/queue');
      rtdbQueueHandler = (snap) => {
        applyRemoteQueue(snap?.val?.() || null);
      };
      onValue(rtdbQueueRef, rtdbQueueHandler, (err) => {
        console.warn('[DJBooth] queue listener warning:', err?.code || err);
      });
    } else if (USE_MOCK || fbInfo.mode !== 'firebase') {
      try {
        const savedState = localStorage.getItem(MOCK_DJ_STATE_KEY);
        if (savedState) applyRemoteState(JSON.parse(savedState));
        const savedQueue = localStorage.getItem(MOCK_DJ_QUEUE_KEY);
        if (savedQueue) applyRemoteQueue(JSON.parse(savedQueue));
        if (typeof BroadcastChannel !== 'undefined') {
          bcChannel = new BroadcastChannel('asmaa_dj_booth_v1');
          bcChannel.onmessage = (e) => {
            if (e?.data?.type === 'dj_state') applyRemoteState(e.data.payload);
            if (e?.data?.type === 'dj_queue') applyRemoteQueue(e.data.payload);
          };
        }
      } catch { /* ignore */ }
    }

    renderPanel();
    updateEngineActivity();
  }

  function stop() {
    started = false;
    userListenOutside = false;
    if (progressTimerId) {
      clearInterval(progressTimerId);
      progressTimerId = 0;
    }
    const fbInfo = getFirebaseInternals();
    if (rtdbStateRef && rtdbStateHandler) {
      try { fbInfo.modules?.rtdbMod?.off?.(rtdbStateRef, 'value', rtdbStateHandler); } catch { /* ignore */ }
    }
    if (rtdbQueueRef && rtdbQueueHandler) {
      try { fbInfo.modules?.rtdbMod?.off?.(rtdbQueueRef, 'value', rtdbQueueHandler); } catch { /* ignore */ }
    }
    rtdbStateRef = null;
    rtdbStateHandler = null;
    rtdbQueueRef = null;
    rtdbQueueHandler = null;
    if (bcChannel) {
      try { bcChannel.close(); } catch { /* ignore */ }
      bcChannel = null;
    }
    engine.setActive(false);
    syncHudButton();
  }

  // ربط أزرار الواجهة
  btnHudDj?.addEventListener('click', () => {
    open();
  });

  btnPrev?.addEventListener('click', () => skipTrack(-1));
  btnPlayPause?.addEventListener('click', () => playPauseToggle());
  btnNext?.addEventListener('click', () => skipTrack(1));

  btnMuteDevice?.addEventListener('click', () => {
    const nextMuted = !isMuted();
    setMuted(nextMuted);
    onVolumeSync({ muted: nextMuted, volume: getMusicVolume() });
    syncDeviceVolumeUI();
  });

  volumeSlider?.addEventListener('input', (e) => {
    const vol = Math.max(0, Math.min(100, Number(e.target.value || 0))) / 100;
    const applied = setMusicVolume(vol);
    onVolumeSync({ muted: applied <= 0, volume: applied });
    syncDeviceVolumeUI();
  });

  function open() {
    userListenOutside = true;
    updateEngineActivity();
    openModal('dj-booth-modal');
    renderPanel();
    if (!progressTimerId) {
      progressTimerId = window.setInterval(renderProgress, 260);
    }
  }

  function onModalClosed() {
    if (progressTimerId) {
      clearInterval(progressTimerId);
      progressTimerId = 0;
    }
  }

  return {
    start,
    stop,
    open,
    close() {
      closeModal('dj-booth-modal');
    },
    onModalClosed,
    setInHall(flag) {
      inHall = Boolean(flag);
      updateEngineActivity();
    },
    refreshAudioSettings() {
      syncDeviceVolumeUI();
    },
    getVisualSnapshot() {
      const track = getDjTrackById(djState.trackId);
      return {
        isPlaying: Boolean(djState.isPlaying),
        trackTitle: track.title,
        bpm: track.bpm,
        accentColor: track.accentColor,
        beatEnergy: engine.getBeatEnergy(),
      };
    },
    dispose() {
      stop();
      unsubDuck();
      engine.dispose();
    },
  };
}
