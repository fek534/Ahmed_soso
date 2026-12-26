/**
 * عالم أسماء — رحلة الـ 19
 * js/djBooth.js — متحكم «محطة الموسيقى (DJ Booth)»
 * - محرك التشغيل الأساسي للأغاني الكاملة: YouTube Embed (enablejsapi=1&autoplay=1) عبر بحث /api/youtube-search
 * - قائمة الاقتراحات والتشغيل التلقائي: أي ضيف يضيف فوراً دون موافقة وتشتغل الأغنية التالية تلقائياً عند الانتهاء
 * - صلاحيات صارمة: بث القاعة (للمضيفة/الإدارة فقط) مقابل الاستماع الفردي (أنا فقط) مع زر العودة لبث القاعة
 * - دعم الملفات المحلية (MP3/WAV) عبر Blob URL في الوضع الفردي، وسبوتيفاي كخيار ثانوي (معاينة 30 ثانية)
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
const MAX_QUEUE_ITEMS = 25;
const MAX_LOCAL_FILES = 20;

const SPOTIFY_TYPE_LABELS = Object.freeze({
  track: 'أغنية سبوتيفاي',
  playlist: 'قائمة تشغيل سبوتيفاي',
  album: 'ألبوم سبوتيفاي',
  episode: 'حلقة سبوتيفاي',
});

function formatTimeMMSS(sec) {
  const s = Math.max(0, Math.floor(Number(sec || 0)));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function stripFileExtension(name) {
  return String(name || 'ملف صوتي')
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .trim()
    .slice(0, 80) || 'ملف صوتي';
}

function isAudioFile(file) {
  if (!file) return false;
  if (file.type && file.type.startsWith('audio/')) return true;
  return /\.(mp3|wav|ogg|m4a|aac|flac|webm|opus)$/i.test(String(file.name || ''));
}

export function buildSpotifyEmbedUrl(type, id) {
  return `https://open.spotify.com/embed/${encodeURIComponent(type)}/${encodeURIComponent(id)}?utm_source=generator`;
}

export function buildSpotifyAppUrl(type, id) {
  return `https://open.spotify.com/${encodeURIComponent(type)}/${encodeURIComponent(id)}`;
}

export function buildYouTubeEmbedUrl(videoId, { autoplay = true, startSec = 0 } = {}) {
  const origin = typeof location !== 'undefined' ? location.origin : '';
  const originParam = origin ? `&origin=${encodeURIComponent(origin)}` : '';
  const startVal = Math.max(0, Math.floor(Number(startSec || 0)));
  const startParam = startVal > 2 ? `&start=${startVal}` : '';
  const autoVal = autoplay ? 1 : 0;
  return `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?enablejsapi=1&autoplay=${autoVal}&rel=0&modestbranding=1&playsinline=1${startParam}${originParam}`;
}

export function buildYouTubeAppUrl(videoId) {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
}

export function parseYouTubeUrl(rawInput) {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) return null;

  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) {
    return {
      id: trimmed,
      title: `فيديو يوتيوب (${trimmed})`,
      channel: 'YouTube',
      durationText: '',
      durationSec: 0,
      thumbnail: `https://i.ytimg.com/vi/${trimmed}/mqdefault.jpg`,
    };
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }

  const host = parsedUrl.hostname.replace(/^www\./, '').toLowerCase();
  let id = '';

  if (host === 'youtu.be') {
    id = parsedUrl.pathname.split('/').filter(Boolean)[0] || '';
  } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com' || host === 'youtube-nocookie.com') {
    if (parsedUrl.pathname === '/watch') {
      id = parsedUrl.searchParams.get('v') || '';
    } else {
      const parts = parsedUrl.pathname.split('/').filter(Boolean);
      if (['embed', 'shorts', 'live', 'v'].includes(parts[0])) {
        id = parts[1] || '';
      }
    }
  }

  if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return null;
  return {
    id,
    title: 'أغنية من يوتيوب',
    channel: 'YouTube',
    durationText: '',
    durationSec: 0,
    thumbnail: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
  };
}

export function parseSpotifyUrl(rawInput) {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) return null;

  const uriMatch = trimmed.match(/^spotify:(track|playlist|album|episode):([A-Za-z0-9]{10,40})$/i);
  if (uriMatch) {
    const type = uriMatch[1].toLowerCase();
    const id = uriMatch[2];
    return {
      type,
      id,
      embedUrl: buildSpotifyEmbedUrl(type, id),
      typeLabel: SPOTIFY_TYPE_LABELS[type] || 'سبوتيفاي',
      defaultTitle: SPOTIFY_TYPE_LABELS[type] || 'مقطع سبوتيفاي',
    };
  }

  const urlMatch = trimmed.match(
    /^(?:https?:\/\/)?(?:www\.)?open\.spotify\.com\/(?:embed\/)?(?:intl-[a-z]{2}\/)?(track|playlist|album|episode)\/([A-Za-z0-9]{10,40})(?:[/?#].*)?$/i
  );
  if (!urlMatch) return null;

  const type = urlMatch[1].toLowerCase();
  const id = urlMatch[2];
  return {
    type,
    id,
    embedUrl: buildSpotifyEmbedUrl(type, id),
    typeLabel: SPOTIFY_TYPE_LABELS[type] || 'سبوتيفاي',
    defaultTitle: SPOTIFY_TYPE_LABELS[type] || 'مقطع سبوتيفاي',
  };
}

export function createDjBoothController({
  getEffectiveNowMs = () => Date.now(),
  getUserState = () => ({ user: null, profile: null }),
  getOnlinePlayers = () => [],
  onListeningStateChange = () => {},
  onVolumeSync = () => {},
  openModal = () => {},
  closeModal = () => {},
  showToast = () => {},
} = {}) {
  const btnHudDj = document.getElementById('btn-dj-booth');
  const btnHudSpotify = document.getElementById('btn-hud-spotify');
  const btnHudFriendsJam = document.getElementById('btn-hud-friends-jam');
  const friendsJamPopoverEl = document.getElementById('friends-jam-popover');
  const btnFriendsJamClose = document.getElementById('btn-friends-jam-close');
  const hudFriendsListEl = document.getElementById('hud-online-friends-list');
  const hudFriendsEmptyEl = document.getElementById('hud-online-friends-empty');

  // Mode Switch
  const btnModeHall = document.getElementById('dj-mode-hall');
  const btnModeSolo = document.getElementById('dj-mode-solo');
  const soloBannerEl = document.getElementById('dj-solo-banner');
  const btnInviteFriend = document.getElementById('dj-btn-invite-friend');
  const btnReturnHall = document.getElementById('dj-btn-return-hall');
  const modeBadgeEl = document.getElementById('dj-mode-badge');

  // Private Shared Listening Session UI
  const privateBannerEl = document.getElementById('dj-private-banner');
  const privateMembersTextEl = document.getElementById('dj-private-members-text');
  const privateAllowAllWrapEl = document.getElementById('dj-private-allow-all-wrap');
  const privateAllowAllChk = document.getElementById('dj-private-allow-all');
  const btnPrivateInvite = document.getElementById('dj-btn-private-invite');
  const btnLeavePrivate = document.getElementById('dj-btn-leave-private');
  const invitePanelEl = document.getElementById('dj-invite-panel');
  const btnInviteClose = document.getElementById('dj-btn-invite-close');
  const onlineFriendsListEl = document.getElementById('dj-online-friends-list');
  const onlineFriendsEmptyEl = document.getElementById('dj-online-friends-empty');

  // Incoming Listening Invite / Request Popup Banner
  const incomingBannerEl = document.getElementById('dj-listen-invite-banner');
  const incomingTitleEl = document.getElementById('dj-listen-invite-title');
  const incomingSubEl = document.getElementById('dj-listen-invite-sub');
  const btnIncomingAccept = document.getElementById('dj-btn-invite-accept');
  const btnIncomingReject = document.getElementById('dj-btn-invite-reject');

  // Search Bar
  const searchFormEl = document.getElementById('dj-search-form');
  const searchInputEl = document.getElementById('dj-search-input');
  const btnSearchClear = document.getElementById('dj-btn-search-clear');
  const btnSearchSubmit = document.getElementById('dj-btn-search');
  const searchStatusEl = document.getElementById('dj-search-status');
  const searchResultsEl = document.getElementById('dj-search-results');

  // DJ Player Dialogue Modal
  const djDialogueModalEl = document.getElementById('dj-dialogue-modal');
  const djDialogueNowEl = document.getElementById('dj-dialogue-now');
  const djDialogueNoticeEl = document.getElementById('dj-dialogue-notice');
  const djDialogueNoticeTextEl = document.getElementById('dj-dialogue-notice-text');
  const btnDialogueSolo = document.getElementById('dj-dialogue-btn-solo');
  const btnDialogueChange = document.getElementById('dj-dialogue-btn-change');
  const btnDialogueNext = document.getElementById('dj-dialogue-btn-next');
  const btnDialogueClose = document.getElementById('dj-dialogue-btn-close');

  // Now Playing
  const nowTitleEl = document.getElementById('dj-now-title');
  const nowSubtitleEl = document.getElementById('dj-now-subtitle');
  const nowMoodEl = document.getElementById('dj-now-mood');
  const nowSourceBadgeEl = document.getElementById('dj-now-source-badge');
  const nowUpdatedByEl = document.getElementById('dj-now-updated-by');
  const eqIndicatorEl = document.getElementById('dj-eq-indicator');

  const progressWrapEl = document.getElementById('dj-progress-wrap');
  const progressFillEl = document.getElementById('dj-progress-fill');
  const timeCurEl = document.getElementById('dj-time-current');
  const timeTotalEl = document.getElementById('dj-time-total');

  // YouTube Player
  const ytWrapEl = document.getElementById('dj-youtube-player-wrap');
  const ytIframeEl = document.getElementById('dj-youtube-iframe');
  const ytOpenAppEl = document.getElementById('dj-youtube-open-app');
  const btnPinYoutube = document.getElementById('dj-btn-pin-youtube');

  // Spotify Player
  const spotifyWrapEl = document.getElementById('dj-spotify-player-wrap');
  const spotifyEmbedFrameEl = document.getElementById('dj-spotify-embed-frame');
  const spotifyIframeEl = document.getElementById('dj-spotify-iframe');
  const spotifyOpenAppEl = document.getElementById('dj-spotify-open-app');
  const btnPinSpotify = document.getElementById('dj-btn-pin-spotify');

  // Floating Pinned Player (shared between YouTube & Spotify)
  const floatWrapEl = document.getElementById('dj-spotify-floating');
  const floatBadgeEl = document.getElementById('dj-float-badge');
  const floatTitleEl = document.getElementById('dj-float-title');
  const floatOpenAppEl = document.getElementById('dj-float-open-app');
  const floatIframeEl = document.getElementById('dj-float-iframe');
  const btnFloatMinimize = document.getElementById('dj-float-minimize');
  const btnFloatExpand = document.getElementById('dj-float-expand');
  const btnFloatClose = document.getElementById('dj-float-close');

  // Local Audio Active Bar
  const localActiveBarEl = document.getElementById('dj-local-active-bar');
  const btnExitLocal = document.getElementById('dj-btn-exit-local');

  // Playback Controls
  const hostControlsEl = document.getElementById('dj-host-controls');
  const guestHintEl = document.getElementById('dj-guest-hint');
  const btnSwitchSoloHint = document.getElementById('dj-btn-switch-solo-hint');
  const btnPrev = document.getElementById('dj-btn-prev');
  const btnPlayPause = document.getElementById('dj-btn-play-pause');
  const playPauseIconEl = document.getElementById('dj-play-pause-icon');
  const playPauseLabelEl = document.getElementById('dj-play-pause-label');
  const btnNext = document.getElementById('dj-btn-next');

  // Device Volume
  const btnMuteDevice = document.getElementById('dj-btn-mute');
  const volumeSlider = document.getElementById('dj-volume-slider');
  const volumeLabel = document.getElementById('dj-volume-label');

  // Tabs
  const tabBtns = {
    playlist: document.getElementById('dj-tab-playlist'),
    local: document.getElementById('dj-tab-local'),
    spotify: document.getElementById('dj-tab-spotify'),
  };
  const tabPanels = {
    playlist: document.getElementById('dj-panel-playlist'),
    local: document.getElementById('dj-panel-local'),
    spotify: document.getElementById('dj-panel-spotify'),
  };

  // Queue & Playlist
  const queueCountEl = document.getElementById('dj-queue-count');
  const queueListEl = document.getElementById('dj-queue-list');
  const queueEmptyEl = document.getElementById('dj-queue-empty');
  const playlistEl = document.getElementById('dj-playlist');

  // Local Upload
  const localFileInput = document.getElementById('dj-local-file-input');
  const btnUploadLocal = document.getElementById('dj-btn-upload-local');
  const localAudioEl = document.getElementById('dj-local-audio');
  const btnLocalNext = document.getElementById('dj-local-next');
  const localCountEl = document.getElementById('dj-local-count');
  const localListEl = document.getElementById('dj-local-list');
  const localEmptyEl = document.getElementById('dj-local-empty');

  // Spotify Secondary Form
  const spotifyUrlInput = document.getElementById('dj-spotify-url-input');
  const spotifyTitleInput = document.getElementById('dj-spotify-title-input');
  const spotifyErrorEl = document.getElementById('dj-spotify-error');
  const btnSpotifyPlay = document.getElementById('dj-btn-spotify-play');
  const btnSpotifyQueue = document.getElementById('dj-btn-spotify-queue');
  const spotifyQueueCountEl = document.getElementById('dj-spotify-queue-count');
  const spotifyQueueListEl = document.getElementById('dj-spotify-queue-list');
  const spotifyQueueEmptyEl = document.getElementById('dj-spotify-queue-empty');

  const engine = createDjAudioEngine({
    getEffectiveNowMs,
    getAudioContext,
    getMusicVolume,
    isMuted,
    isDucked: isBgMusicPausedForVoice,
  });

  const unsubDuck = onBgMusicDuckChange(() => {
    engine.refreshGain();
    syncLocalAudioVolume();
    syncYouTubeVolume();
  });

  // الحالة المشتركة للغرفة (Firebase RTDB)
  let djState = {
    source: 'builtin', // 'builtin' | 'youtube' | 'spotify'
    trackId: DJ_PLAYLIST[0].id,
    youtubeId: '',
    youtubeTitle: '',
    durationSec: 0,
    spotifyType: '',
    spotifyId: '',
    spotifyTitle: '',
    isPlaying: true,
    startedAtMs: getEffectiveNowMs(),
    pausedAtSec: 0,
    updatedByUid: '',
    updatedByName: '',
    updatedAt: getEffectiveNowMs(),
  };

  // وضع الاستماع الفردي والجلسة الخاصة (معزولان تماماً عن بث القاعة)
  let listenMode = 'hall'; // 'hall' | 'solo' | 'private'
  let soloState = {
    source: 'builtin', // 'builtin' | 'youtube' | 'spotify' | 'local'
    trackId: DJ_PLAYLIST[0].id,
    youtubeId: '',
    youtubeTitle: '',
    durationSec: 0,
    spotifyType: '',
    spotifyId: '',
    spotifyTitle: '',
    localId: '',
    isPlaying: false,
    startedAtMs: getEffectiveNowMs(),
    pausedAtSec: 0,
  };

  let privateSession = null; // { id, hostUid, hostName, allowAllControl, members: {} }
  let privateState = {
    source: 'builtin',
    trackId: DJ_PLAYLIST[0].id,
    youtubeId: '',
    youtubeTitle: '',
    durationSec: 0,
    spotifyType: '',
    spotifyId: '',
    spotifyTitle: '',
    localId: '',
    isPlaying: true,
    startedAtMs: getEffectiveNowMs(),
    pausedAtSec: 0,
    updatedByUid: '',
    updatedByName: '',
    updatedAt: getEffectiveNowMs(),
  };
  let privateQueueItems = [];
  let pendingIncomingInvite = null; // { id, kind, fromUid, fromName, sessionId, trackTitle, createdAt, expiresAt }
  const handledInviteIds = new Set();

  let queueItems = []; // قائمة الاقتراحات المشتركة في Firebase
  let soloQueueItems = []; // قائمة انتظار محلية فقط للوضع الفردي
  let localTracks = [];
  let localIsPlaying = false;
  let playbackHistory = [];

  let modalOpen = false;
  let mediaPinned = false;
  let floatMinimized = false;
  let activeTab = 'playlist';
  let activeYtIframeUrl = '';
  let activeYtVideoId = '';
  let activeSpotifyIframeUrl = '';
  let activeFloatIframeUrl = '';
  let activeFloatMediaKey = '';
  let lastYtEndedHandledKey = '';
  let lastYtErrorHandledKey = '';

  let inHall = false;
  let userListenOutside = false;
  let started = false;
  let permWarned = false;
  let invitePanelOpen = false;
  let hudJamOpen = false;
  let progressTimerId = 0;
  let autoAdvanceWatcherId = 0;
  let lastAutoAdvanceStateKey = '';
  let lastPublishedListenSig = '';
  let searchSeq = 0;

  let rtdbStateRef = null;
  let rtdbStateHandler = null;
  let rtdbQueueRef = null;
  let rtdbQueueHandler = null;
  let rtdbInvitesRef = null;
  let rtdbInvitesHandler = null;
  let rtdbPrivateRef = null;
  let rtdbPrivateHandler = null;
  let rtdbPrivateBoundSessionId = '';
  let bcChannel = null;
  let bcPrivateChannel = null;

  function isHostOrAdmin() {
    const { user, profile } = getUserState();
    const role = String(profile?.role || user?.role || 'visitor');
    return role === 'asmaa' || role === 'admin';
  }

  function isOfflineOrMockMode() {
    const fbInfo = getFirebaseInternals();
    return Boolean(USE_MOCK || fbInfo.mode !== 'firebase');
  }

  function isSoloMode() {
    return listenMode === 'solo';
  }

  function isPrivateMode() {
    return listenMode === 'private' && Boolean(privateSession?.id);
  }

  function isPrivateHost() {
    const { user } = getUserState();
    return Boolean(isPrivateMode() && user?.uid && privateSession.hostUid === user.uid);
  }

  function canControlPrivate() {
    return isPrivateHost() || Boolean(privateSession?.allowAllControl);
  }

  function canControlHall() {
    return isHostOrAdmin() || isOfflineOrMockMode();
  }

  function canControlCurrentPlayback() {
    if (isSoloMode()) return true;
    if (isPrivateMode()) return canControlPrivate();
    return canControlHall();
  }

  function getActivePlayback() {
    if (isSoloMode()) return soloState;
    if (isPrivateMode()) return privateState;
    return djState;
  }

  function getActiveTrackTitle(playback = getActivePlayback()) {
    if (!playback) return '';
    if (playback.source === 'local') return getActiveLocalTrack()?.title || 'ملف محلي';
    if (playback.source === 'youtube' && playback.youtubeId) return playback.youtubeTitle || 'أغنية يوتيوب';
    if (playback.source === 'spotify' && playback.spotifyId) return playback.spotifyTitle || 'سبوتيفاي';
    return getDjTrackById(playback.trackId).title;
  }

  function emitListeningState() {
    const mode = isPrivateMode() ? 'private' : (isSoloMode() ? 'solo' : 'hall');
    const trackTitle = mode === 'hall' ? '' : getActiveTrackTitle();
    const sessionId = mode === 'private' ? String(privateSession?.id || '') : '';
    const sig = `${mode}|${trackTitle}|${sessionId}`;
    if (sig === lastPublishedListenSig) return;
    lastPublishedListenSig = sig;
    try {
      onListeningStateChange({ mode, trackTitle, sessionId });
    } catch { /* ignore */ }
  }

  function getPrivateMemberNamesText() {
    if (!privateSession?.members) return '—';
    const { user } = getUserState();
    const members = Object.values(privateSession.members);
    const others = members.filter((m) => m?.uid && m.uid !== user?.uid).map((m) => m.displayName || 'صديق');
    if (others.length === 0) return `${privateSession.hostName || 'أنت'} (بانتظار صديق)`;
    return others.join('، ');
  }

  function getActiveLocalTrack() {
    if (!isSoloMode() || soloState.source !== 'local' || !soloState.localId) return null;
    return localTracks.find((t) => t.id === soloState.localId) || null;
  }

  function getActiveQueue() {
    if (isSoloMode()) return soloQueueItems;
    if (isPrivateMode()) return privateQueueItems;
    return queueItems;
  }

  function getStateKey(st = djState) {
    return `${st.source}|${st.trackId}|${st.youtubeId}|${st.spotifyId}|${st.startedAtMs}`;
  }

  // ==================== أوامر YouTube IFrame API (postMessage) ====================
  function getActiveYouTubeIframeEl() {
    if (mediaPinned && !modalOpen && activeFloatIframeUrl.includes('youtube.com')) {
      return floatIframeEl;
    }
    if (activeYtIframeUrl) return ytIframeEl;
    return null;
  }

  function sendYouTubeCommand(func, args = []) {
    const frame = getActiveYouTubeIframeEl();
    if (!frame?.contentWindow) return;
    try {
      frame.contentWindow.postMessage(
        JSON.stringify({ event: 'command', func, args }),
        '*'
      );
    } catch {
      // ignore cross-origin transient failures
    }
  }

  function registerYouTubeListener(frame) {
    if (!frame?.contentWindow) return;
    try {
      frame.contentWindow.postMessage(
        JSON.stringify({ event: 'listening', id: 'asmaa-dj-yt' }),
        '*'
      );
      frame.contentWindow.postMessage(
        JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onStateChange'] }),
        '*'
      );
      frame.contentWindow.postMessage(
        JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onError'] }),
        '*'
      );
    } catch {
      // ignore
    }
  }

  function computeYouTubeStartSec(active) {
    if (!active || active.source !== 'youtube' || !active.youtubeId) return 0;
    const elapsed = Math.max(0, (getEffectiveNowMs() - Number(active.startedAtMs || 0)) / 1000);
    if (!Number.isFinite(elapsed) || elapsed < 3) return 0;
    const dur = Number(active.durationSec || 0);
    if (dur > 10 && elapsed >= dur - 4) return 0;
    return Math.floor(elapsed);
  }

  function syncYouTubePlayState() {
    const active = getActivePlayback();
    if (active.source !== 'youtube' || !active.youtubeId) return;
    sendYouTubeCommand(active.isPlaying ? 'playVideo' : 'pauseVideo');
  }

  function syncYouTubeVolume() {
    const volPct = Math.round(Math.max(0, Math.min(1, Number(getMusicVolume() || 0))) * 100);
    const shouldMute = Boolean(isMuted() || isBgMusicPausedForVoice() || volPct <= 0);
    sendYouTubeCommand(shouldMute ? 'mute' : 'unMute');
    if (!shouldMute) {
      sendYouTubeCommand('setVolume', [volPct]);
    }
  }

  function syncLocalAudioVolume() {
    if (!localAudioEl) return;
    const vol = Math.max(0, Math.min(1, Number(getMusicVolume() || 0)));
    localAudioEl.volume = vol;
    localAudioEl.muted = Boolean(isMuted() || isBgMusicPausedForVoice() || vol <= 0);
  }

  function handleWindowMessage(event) {
    const origin = String(event?.origin || '');
    if (!origin.includes('youtube.com') && !origin.includes('youtube-nocookie.com')) return;
    let data = event?.data;
    if (typeof data === 'string') {
      try {
        data = JSON.parse(data);
      } catch {
        return;
      }
    }
    if (!data || typeof data !== 'object') return;

    const active = getActivePlayback();
    if (active.source !== 'youtube' || !active.youtubeId) return;

    if (data.event === 'onError' && typeof data.info === 'number') {
      const errKey = getStateKey(active);
      if (lastYtErrorHandledKey === errKey) return;
      lastYtErrorHandledKey = errKey;
      const embedBlocked = data.info === 101 || data.info === 150 || data.info === 153;
      showToast(
        embedBlocked
          ? 'صاحب الفيديو يمنع التشغيل داخل المواقع — اضغط «فتح في يوتيوب» أو اختر نتيجة أخرى.'
          : 'تعذّر تشغيل فيديو يوتيوب هذا — جرّب نتيجة بحث أخرى.',
        'warning',
        4200
      );
      if (getActiveQueue().length > 0 && canControlCurrentPlayback()) {
        handleCurrentTrackEnded({ reason: 'youtube_error' });
      }
      return;
    }

    let ytState = null;
    if (data.event === 'onStateChange' && typeof data.info === 'number') {
      ytState = data.info;
    } else if (data.event === 'infoDelivery' && data.info && typeof data.info.playerState === 'number') {
      ytState = data.info.playerState;
    }

    if (ytState === 1) {
      // بدأ التشغيل الفعلي
      syncYouTubeVolume();
      if (isSoloMode() && !soloState.isPlaying) {
        soloState.isPlaying = true;
        renderPanel();
      }
    } else if (ytState === 2) {
      if (isSoloMode() && soloState.isPlaying) {
        soloState.isPlaying = false;
        renderPanel();
      }
    } else if (ytState === 0) {
      // انتهت أغنية يوتيوب — تشغيل التالي تلقائياً!
      const key = getStateKey(active);
      if (lastYtEndedHandledKey === key) return;
      lastYtEndedHandledKey = key;
      handleCurrentTrackEnded({ reason: 'youtube_ended' });
    }
  }

  // ==================== مزامنة المشغّلات المدمجة والعائمة ====================
  function updateEmbeddedPlayers() {
    const active = getActivePlayback();
    const isYt = active.source === 'youtube' && Boolean(active.youtubeId);
    const isSp = active.source === 'spotify' && Boolean(active.spotifyId);

    const ytStartSec = isYt ? computeYouTubeStartSec(active) : 0;
    const ytAppUrl = isYt ? buildYouTubeAppUrl(active.youtubeId) : 'https://www.youtube.com';
    const spEmbedUrl = isSp ? buildSpotifyEmbedUrl(active.spotifyType || 'track', active.spotifyId) : '';
    const spAppUrl = isSp ? buildSpotifyAppUrl(active.spotifyType || 'track', active.spotifyId) : 'https://open.spotify.com';

    const hasPinnable = isYt || isSp;
    const showYtInModal = isYt && (!mediaPinned || modalOpen);
    const showSpInModal = isSp && (!mediaPinned || modalOpen);
    const showFloating = hasPinnable && mediaPinned && !modalOpen;

    // 1) YouTube داخل النافذة (تحديث src فقط عند تغيّر الفيديو للحفاظ على الموضع)
    if (ytWrapEl && ytIframeEl) {
      ytWrapEl.classList.toggle('hidden', !showYtInModal);
      if (ytOpenAppEl) ytOpenAppEl.href = ytAppUrl;
      if (btnPinYoutube) btnPinYoutube.textContent = mediaPinned ? 'مثبّت ✓' : 'تثبيت أثناء التجول';

      if (!showYtInModal) {
        if (activeYtIframeUrl !== '') {
          ytIframeEl.src = 'about:blank';
          activeYtIframeUrl = '';
          activeYtVideoId = '';
        }
      } else if (activeYtVideoId !== active.youtubeId) {
        const ytEmbedUrl = buildYouTubeEmbedUrl(active.youtubeId, {
          autoplay: Boolean(active.isPlaying),
          startSec: ytStartSec,
        });
        ytIframeEl.src = ytEmbedUrl;
        activeYtIframeUrl = ytEmbedUrl;
        activeYtVideoId = active.youtubeId;
      } else {
        syncYouTubePlayState();
      }
    }

    // 2) Spotify داخل النافذة (خيار ثانوي)
    if (spotifyWrapEl && spotifyIframeEl) {
      spotifyWrapEl.classList.toggle('hidden', !showSpInModal);
      if (spotifyOpenAppEl) spotifyOpenAppEl.href = spAppUrl;
      if (btnPinSpotify) btnPinSpotify.textContent = mediaPinned ? 'مثبّت ✓' : 'تثبيت أثناء التجول';
      if (spotifyEmbedFrameEl) {
        const isTall = isSp && (active.spotifyType === 'playlist' || active.spotifyType === 'album');
        spotifyEmbedFrameEl.classList.toggle('is-tall', isTall);
      }

      if (!showSpInModal) {
        if (activeSpotifyIframeUrl !== '') {
          spotifyIframeEl.src = 'about:blank';
          activeSpotifyIframeUrl = '';
        }
      } else if (activeSpotifyIframeUrl !== spEmbedUrl) {
        spotifyIframeEl.src = spEmbedUrl;
        activeSpotifyIframeUrl = spEmbedUrl;
      }
    }

    // 3) المشغّل العائم أثناء التجول في القصر
    if (floatWrapEl && floatIframeEl) {
      floatWrapEl.classList.toggle('hidden', !showFloating);
      floatWrapEl.classList.toggle('is-youtube', isYt);
      floatWrapEl.classList.toggle('is-minimized', floatMinimized);
      if (floatBadgeEl) floatBadgeEl.textContent = isYt ? '▶' : '♪';
      if (floatTitleEl) {
        floatTitleEl.textContent = isYt
          ? (active.youtubeTitle || 'يوتيوب')
          : (active.spotifyTitle || 'سبوتيفاي');
      }
      if (floatOpenAppEl) {
        floatOpenAppEl.href = isYt ? ytAppUrl : spAppUrl;
        floatOpenAppEl.title = isYt ? 'فتح في يوتيوب' : 'فتح في تطبيق سبوتيفاي';
      }
      if (btnFloatMinimize) btnFloatMinimize.textContent = floatMinimized ? '+' : '−';

      const targetFloatKey = isYt ? `yt:${active.youtubeId}` : (isSp ? `sp:${spEmbedUrl}` : '');
      if (!showFloating) {
        if (activeFloatIframeUrl !== '') {
          floatIframeEl.src = 'about:blank';
          activeFloatIframeUrl = '';
          activeFloatMediaKey = '';
        }
      } else if (activeFloatMediaKey !== targetFloatKey) {
        const targetFloatUrl = isYt
          ? buildYouTubeEmbedUrl(active.youtubeId, {
              autoplay: Boolean(active.isPlaying),
              startSec: ytStartSec,
            })
          : spEmbedUrl;
        floatIframeEl.src = targetFloatUrl;
        activeFloatIframeUrl = targetFloatUrl;
        activeFloatMediaKey = targetFloatKey;
      } else if (isYt) {
        syncYouTubePlayState();
      }
    }
  }

  function updateEngineActivity() {
    const active = getActivePlayback();
    const builtinAudible =
      active.source === 'builtin' &&
      (isSoloMode() || isPrivateMode() || inHall || userListenOutside);

    engine.syncState({
      trackId: active.trackId || DJ_PLAYLIST[0].id,
      isPlaying: active.source === 'builtin' && Boolean(active.isPlaying),
      startedAtMs: Number(active.startedAtMs || getEffectiveNowMs()),
      pausedAtSec: Number(active.pausedAtSec || 0),
    });
    engine.setActive(builtinAudible);

    // إيقاف الملف المحلي إن لم نكن في الوضع الفردي بمصدر local
    if (active.source !== 'local' && localAudioEl && !localAudioEl.paused) {
      try { localAudioEl.pause(); } catch { /* ignore */ }
      localIsPlaying = false;
    }

    updateEmbeddedPlayers();
    syncLocalAudioVolume();
    syncYouTubeVolume();
    syncHudButton();
    emitListeningState();
  }

  function syncHudButton() {
    if (!btnHudDj) return;
    const active = getActivePlayback();
    let title = '';
    let isPlaying = Boolean(active.isPlaying);

    if (active.source === 'local') {
      title = `${getActiveLocalTrack()?.title || 'ملف محلي'} (فردي)`;
      isPlaying = localIsPlaying;
    } else if (active.source === 'youtube' && active.youtubeId) {
      title = active.youtubeTitle || 'يوتيوب';
    } else if (active.source === 'spotify' && active.spotifyId) {
      title = active.spotifyTitle || 'سبوتيفاي';
    } else {
      title = getDjTrackById(active.trackId).title;
    }

    const modeSuffix = isPrivateMode()
      ? ' — جلسة خاصة'
      : (isSoloMode() ? ' — استماع فردي' : ' — بث القاعة');
    const playingAudible = isPlaying && !isMuted() && (inHall || userListenOutside || isSoloMode() || isPrivateMode());
    btnHudDj.classList.toggle('is-playing', isPlaying);
    btnHudDj.classList.toggle('is-audible', playingAudible);
    btnHudDj.title = `محطة الموسيقى: ${title}${modeSuffix}`;
    btnHudFriendsJam?.classList.toggle('is-active', isPrivateMode() || isSoloMode() || hudJamOpen);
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
    syncLocalAudioVolume();
    syncYouTubeVolume();
    syncHudButton();
  }

  function switchTab(nextTab) {
    const target = tabPanels[nextTab] ? nextTab : 'playlist';
    activeTab = target;
    Object.entries(tabBtns).forEach(([key, btn]) => {
      if (!btn) return;
      const selected = key === target;
      btn.classList.toggle('is-active', selected);
      btn.setAttribute('aria-selected', selected ? 'true' : 'false');
    });
    Object.entries(tabPanels).forEach(([key, panel]) => {
      panel?.classList.toggle('hidden', key !== target);
    });
  }

  function setListenMode(nextMode, { silent = false, skipSync = false } = {}) {
    const mode = nextMode === 'solo' ? 'solo' : (nextMode === 'private' ? 'private' : 'hall');
    if (mode !== 'private' && isPrivateMode()) {
      leavePrivateSession({ silent: true, targetMode: mode, skipSync });
      return;
    }
    if (mode === listenMode) {
      if (!skipSync) renderPanel();
      return;
    }

    if (mode === 'solo') {
      // نسخ الأغنية الحالية كنقطة بداية مريحة للاستماع الفردي دون التأثير على القاعة
      soloState = {
        source: djState.source,
        trackId: djState.trackId,
        youtubeId: djState.youtubeId,
        youtubeTitle: djState.youtubeTitle,
        durationSec: djState.durationSec,
        spotifyType: djState.spotifyType,
        spotifyId: djState.spotifyId,
        spotifyTitle: djState.spotifyTitle,
        localId: '',
        isPlaying: djState.isPlaying,
        startedAtMs: djState.startedAtMs,
        pausedAtSec: djState.pausedAtSec,
      };
      listenMode = 'solo';
      lastYtEndedHandledKey = '';
      lastYtErrorHandledKey = '';
      if (!silent) showToast('انتقلت إلى وضع «استماع فردي (أنا فقط)» — تحكّم بحرية دون التأثير على القاعة!', 'success', 2600);
    } else if (mode === 'private') {
      if (localAudioEl) {
        try { localAudioEl.pause(); localAudioEl.removeAttribute('src'); localAudioEl.load(); } catch { /* ignore */ }
      }
      localIsPlaying = false;
      soloState.localId = '';
      listenMode = 'private';
      lastYtEndedHandledKey = '';
      lastYtErrorHandledKey = '';
    } else {
      // العودة لبث القاعة المتزامن
      if (localAudioEl) {
        try {
          localAudioEl.pause();
          localAudioEl.removeAttribute('src');
          localAudioEl.load();
        } catch { /* ignore */ }
      }
      localIsPlaying = false;
      soloState.localId = '';
      listenMode = 'hall';
      lastYtEndedHandledKey = '';
      lastYtErrorHandledKey = '';
      invitePanelOpen = false;
      if (!silent) showToast('عدت الآن إلى «بث القاعة (للجميع)»!', 'info', 2200);
    }

    if (!skipSync) {
      updateEngineActivity();
      renderPanel();
    }
  }

  function renderProgress() {
    const active = getActivePlayback();
    if (active.source === 'local' && localAudioEl) {
      const localTrack = getActiveLocalTrack();
      const total = Number.isFinite(localAudioEl.duration) && localAudioEl.duration > 0
        ? localAudioEl.duration
        : Number(localTrack?.durationSec || 0);
      const pos = Math.max(0, Number(localAudioEl.currentTime || 0));
      const pct = total > 0 ? Math.max(0, Math.min(100, (pos / total) * 100)) : 0;
      if (progressFillEl) progressFillEl.style.width = `${pct.toFixed(1)}%`;
      if (timeCurEl) timeCurEl.textContent = formatTimeMMSS(pos);
      if (timeTotalEl) timeTotalEl.textContent = total > 0 ? formatTimeMMSS(total) : '--:--';
      return;
    }

    if (active.source === 'youtube' || active.source === 'spotify') return;

    const { track, posSec } = engine.getPlaybackProgress();
    const total = Math.max(1, track.loopDurationSec);
    const pct = Math.max(0, Math.min(100, (posSec / total) * 100));
    if (progressFillEl) progressFillEl.style.width = `${pct.toFixed(1)}%`;
    if (timeCurEl) timeCurEl.textContent = formatTimeMMSS(posSec);
    if (timeTotalEl) timeTotalEl.textContent = formatTimeMMSS(total);
  }

  function buildQueueRow(item, idx) {
    const { user } = getUserState();
    const canManage = isSoloMode() || (isPrivateMode() ? canControlPrivate() : canControlHall());
    const isLocalOnly = item.source === 'local';
    const isYt = item.source === 'youtube' && Boolean(item.youtubeId);
    const isSp = item.source === 'spotify' && Boolean(item.spotifyId);
    const builtinTrack = isYt || isSp || isLocalOnly ? null : getDjTrackById(item.trackId);

    const row = document.createElement('div');
    row.className = 'dj-queue-item';
    row.style.setProperty(
      '--dj-accent',
      isLocalOnly ? '#2c8a72' : (isYt ? '#d92d20' : (isSp ? '#1db954' : builtinTrack.accentColor))
    );

    const meta = document.createElement('div');
    meta.className = 'dj-queue-meta';

    const titleLine = document.createElement('div');
    titleLine.className = 'dj-queue-title-line';

    const title = document.createElement('strong');
    title.dir = 'auto';
    const labelText = isLocalOnly
      ? (item.title || 'ملف محلي')
      : isYt
        ? (item.title || 'أغنية يوتيوب')
        : isSp
          ? (item.title || SPOTIFY_TYPE_LABELS[item.spotifyType] || 'سبوتيفاي')
          : builtinTrack.title;
    title.textContent = `${idx + 1}. ${labelText}`;
    titleLine.appendChild(title);

    const badge = document.createElement('span');
    badge.className = `dj-source-badge ${
      isLocalOnly ? 'is-local' : (isYt ? 'is-youtube' : (isSp ? 'is-spotify' : 'is-builtin'))
    }`;
    badge.textContent = isLocalOnly ? 'MP3 محلي' : (isYt ? 'يوتيوب كامل' : (isSp ? 'سبوتيفاي 30ث' : 'مدمج'));
    titleLine.appendChild(badge);

    const sub = document.createElement('span');
    sub.dir = 'auto';
    const extra = item.durationText ? ` • ${item.durationText}` : '';
    sub.textContent = isLocalOnly
      ? `ملف محلي على جهازك${extra}`
      : `اقتراح: ${item.suggestedByName || 'ضيف'}${extra}`;

    meta.appendChild(titleLine);
    meta.appendChild(sub);
    row.appendChild(meta);

    const actions = document.createElement('div');
    actions.className = 'dj-queue-actions';

    if (canManage) {
      const playBtn = document.createElement('button');
      playBtn.type = 'button';
      playBtn.className = 'btn-royal-primary btn-sm';
      playBtn.textContent = 'تشغيل الآن';
      playBtn.addEventListener('click', () => playQueuedItem(item));
      actions.appendChild(playBtn);
    }

    if (isLocalOnly || canManage || (user && user.uid === item.suggestedByUid)) {
      const rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      rmBtn.className = 'dj-rm-btn';
      rmBtn.textContent = 'حذف';
      rmBtn.addEventListener('click', () => removeQueueItem(item.id));
      actions.appendChild(rmBtn);
    }

    row.appendChild(actions);
    return row;
  }

  function renderQueue() {
    const activeQ = getActiveQueue();
    if (queueCountEl) queueCountEl.textContent = String(activeQ.length);
    if (queueListEl && queueEmptyEl) {
      queueListEl.innerHTML = '';
      queueEmptyEl.classList.toggle('hidden', activeQ.length > 0);
      queueListEl.classList.toggle('hidden', activeQ.length === 0);
      activeQ.forEach((item, idx) => {
        queueListEl.appendChild(buildQueueRow(item, idx));
      });
    }

    const spotifyQueue = activeQ.filter((it) => it.source === 'spotify' && it.spotifyId);
    if (spotifyQueueCountEl) spotifyQueueCountEl.textContent = String(spotifyQueue.length);
    if (spotifyQueueListEl && spotifyQueueEmptyEl) {
      spotifyQueueListEl.innerHTML = '';
      spotifyQueueEmptyEl.classList.toggle('hidden', spotifyQueue.length > 0);
      spotifyQueueListEl.classList.toggle('hidden', spotifyQueue.length === 0);
      spotifyQueue.forEach((item, idx) => {
        spotifyQueueListEl.appendChild(buildQueueRow(item, idx));
      });
    }
  }

  function renderPlaylist() {
    if (!playlistEl) return;
    playlistEl.innerHTML = '';
    const canPlay = canControlCurrentPlayback();
    const active = getActivePlayback();

    DJ_PLAYLIST.forEach((track) => {
      const isCurrent = active.source === 'builtin' && track.id === active.trackId;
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

      const actions = document.createElement('div');
      actions.className = 'dj-queue-actions';

      if (canPlay) {
        const playBtn = document.createElement('button');
        playBtn.type = 'button';
        playBtn.className = isCurrent && active.isPlaying ? 'btn-secondary-gold btn-sm' : 'btn-royal-primary btn-sm';
        playBtn.textContent = isCurrent && active.isPlaying ? 'يعمل الآن' : 'تشغيل';
        playBtn.disabled = isCurrent && active.isPlaying;
        playBtn.addEventListener('click', () => playBuiltinTrack(track.id));
        actions.appendChild(playBtn);
      }

      const qBtn = document.createElement('button');
      qBtn.type = 'button';
      qBtn.className = 'btn-secondary-gold btn-sm';
      qBtn.textContent = 'إضافة للاقتراحات';
      qBtn.addEventListener('click', () => suggestBuiltinTrack(track.id));
      actions.appendChild(qBtn);

      row.appendChild(actions);
      playlistEl.appendChild(row);
    });
  }

  function renderLocalList() {
    const localActive = getActiveLocalTrack();
    if (localCountEl) localCountEl.textContent = String(localTracks.length);
    if (btnLocalNext) btnLocalNext.classList.toggle('hidden', !localActive);
    if (localAudioEl) localAudioEl.classList.toggle('hidden', !localActive);
    if (!localListEl || !localEmptyEl) return;

    localListEl.innerHTML = '';
    localEmptyEl.classList.toggle('hidden', localTracks.length > 0);
    localListEl.classList.toggle('hidden', localTracks.length === 0);

    localTracks.forEach((item, idx) => {
      const isCurrent = Boolean(localActive && localActive.id === item.id);
      const row = document.createElement('div');
      row.className = 'dj-track-row';
      if (isCurrent) row.classList.add('is-current');
      row.style.setProperty('--dj-accent', '#2c8a72');

      const info = document.createElement('div');
      info.className = 'dj-track-info';
      const title = document.createElement('strong');
      title.dir = 'auto';
      title.textContent = `${idx + 1}. ${item.title}`;
      const sub = document.createElement('span');
      const durText = item.durationSec > 0 ? formatTimeMMSS(item.durationSec) : 'ملف محلي';
      sub.textContent = `${durText} • استماع فردي`;
      info.appendChild(title);
      info.appendChild(sub);
      row.appendChild(info);

      const actions = document.createElement('div');
      actions.className = 'dj-queue-actions';

      const playBtn = document.createElement('button');
      playBtn.type = 'button';
      playBtn.className = isCurrent && localIsPlaying ? 'btn-secondary-gold btn-sm' : 'btn-royal-primary btn-sm';
      playBtn.textContent = isCurrent && localIsPlaying ? 'يعمل الآن' : 'تشغيل';
      playBtn.addEventListener('click', () => playLocalTrack(item.id));
      actions.appendChild(playBtn);

      const qBtn = document.createElement('button');
      qBtn.type = 'button';
      qBtn.className = 'btn-secondary-gold btn-sm';
      qBtn.textContent = '+ انتظار';
      qBtn.addEventListener('click', () => queueLocalTrack(item.id));
      actions.appendChild(qBtn);

      const rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      rmBtn.className = 'dj-rm-btn';
      rmBtn.textContent = 'حذف';
      rmBtn.addEventListener('click', () => removeLocalTrack(item.id));
      actions.appendChild(rmBtn);

      row.appendChild(actions);
      localListEl.appendChild(row);
    });
  }

  function renderOnlineFriendsInto(listEl, emptyEl) {
    if (!listEl || !emptyEl) return;
    const players = getOnlinePlayers();
    listEl.innerHTML = '';
    listEl.classList.toggle('hidden', players.length === 0);
    emptyEl.classList.toggle('hidden', players.length > 0);
    const myMembers = privateSession?.members || {};

    players.forEach((p) => {
      const row = document.createElement('div');
      row.className = 'dj-friend-row';

      const info = document.createElement('div');
      info.className = 'dj-friend-info';

      const nameRow = document.createElement('div');
      nameRow.className = 'dj-friend-name-row';
      const nameSpan = document.createElement('span');
      nameSpan.dir = 'auto';
      nameSpan.textContent = p.displayName || 'صديق';
      nameRow.appendChild(nameSpan);

      const isSoloPeer = p.listeningMode === 'solo';
      const isPrivatePeer = p.listeningMode === 'private';
      if (isSoloPeer || isPrivatePeer) {
        const badge = document.createElement('span');
        badge.className = `dj-friend-badge ${isPrivatePeer ? 'is-private' : ''}`;
        badge.textContent = isPrivatePeer ? '🎧 جلسة خاصة' : '🎧 فردي';
        nameRow.appendChild(badge);
      }

      const sub = document.createElement('span');
      sub.className = 'dj-friend-sub';
      sub.dir = 'auto';
      if (isSoloPeer || isPrivatePeer) {
        sub.textContent = p.listeningTrack ? `يستمع إلى: ${p.listeningTrack}` : (isPrivatePeer ? 'في جلسة استماع خاصة' : 'في وضع الاستماع الفردي');
      } else {
        sub.textContent = 'متصل في القصر الآن';
      }

      info.appendChild(nameRow);
      info.appendChild(sub);
      row.appendChild(info);

      const actions = document.createElement('div');
      actions.className = 'dj-friend-actions';

      const alreadyInMyJam = Boolean(isPrivateMode() && myMembers[p.uid]);
      if (alreadyInMyJam) {
        const tag = document.createElement('span');
        tag.className = 'dj-friend-badge is-private';
        tag.textContent = 'معك الآن';
        actions.appendChild(tag);
      } else {
        if (isSoloPeer || isPrivatePeer) {
          const reqBtn = document.createElement('button');
          reqBtn.type = 'button';
          reqBtn.className = 'btn-royal-primary btn-sm';
          reqBtn.textContent = 'طلب الاستماع معه';
          reqBtn.addEventListener('click', () => sendJoinRequest(p));
          actions.appendChild(reqBtn);
        }

        const invBtn = document.createElement('button');
        invBtn.type = 'button';
        invBtn.className = (isSoloPeer || isPrivatePeer) ? 'btn-secondary-gold btn-sm' : 'btn-royal-primary btn-sm';
        invBtn.textContent = 'دعوة';
        invBtn.addEventListener('click', () => sendListeningInvite(p));
        actions.appendChild(invBtn);
      }

      row.appendChild(actions);
      listEl.appendChild(row);
    });
  }

  function refreshOnlineFriends() {
    renderOnlineFriendsInto(onlineFriendsListEl, onlineFriendsEmptyEl);
    renderOnlineFriendsInto(hudFriendsListEl, hudFriendsEmptyEl);
  }

  function renderIncomingInviteBanner() {
    if (!incomingBannerEl) return;
    if (!pendingIncomingInvite) {
      incomingBannerEl.classList.add('hidden');
      return;
    }
    const inv = pendingIncomingInvite;
    incomingBannerEl.classList.remove('hidden');
    if (inv.kind === 'request') {
      if (incomingTitleEl) incomingTitleEl.textContent = `${inv.fromName || 'صديق'} يطلب الاستماع معك`;
      if (incomingSubEl) incomingSubEl.textContent = 'سيتم إنشاء جلسة استماع خاصة متزامنة بينكما فقط.';
      if (btnIncomingAccept) btnIncomingAccept.textContent = 'موافق';
    } else {
      const songName = inv.trackTitle || getActiveTrackTitle();
      if (incomingTitleEl) {
        incomingTitleEl.textContent = `${inv.fromName || 'صديق'} يدعوك للاستماع معه للأغنية الحالية (${songName})`;
      }
      if (incomingSubEl) incomingSubEl.textContent = 'جلسة خاصة معزولة تماماً عن بث القاعة.';
      if (btnIncomingAccept) btnIncomingAccept.textContent = 'موافق (استماع مشترك)';
    }
  }

  function renderPanel() {
    const solo = isSoloMode();
    const priv = isPrivateMode();
    const canControl = canControlCurrentPlayback();
    const active = getActivePlayback();

    // أزرار التبديل بين بث القاعة والاستماع الفردي والجلسة الخاصة
    if (btnModeHall) {
      btnModeHall.classList.toggle('is-active', !solo && !priv);
      btnModeHall.setAttribute('aria-pressed', (!solo && !priv) ? 'true' : 'false');
    }
    if (btnModeSolo) {
      btnModeSolo.classList.toggle('is-active', solo);
      btnModeSolo.classList.add('is-solo');
      btnModeSolo.setAttribute('aria-pressed', solo ? 'true' : 'false');
    }
    soloBannerEl?.classList.toggle('hidden', !solo);
    privateBannerEl?.classList.toggle('hidden', !priv);
    invitePanelEl?.classList.toggle('hidden', !invitePanelOpen);

    if (priv && privateBannerEl) {
      if (privateMembersTextEl) {
        privateMembersTextEl.textContent = `🎧 جلسة خاصة مع: ${getPrivateMemberNamesText()}`;
      }
      const hostNow = isPrivateHost();
      privateAllowAllWrapEl?.classList.toggle('hidden', !hostNow);
      if (privateAllowAllChk) {
        privateAllowAllChk.checked = Boolean(privateSession?.allowAllControl);
      }
    }

    if (modeBadgeEl) {
      modeBadgeEl.classList.toggle('is-hall', !solo && !priv);
      modeBadgeEl.classList.toggle('is-solo', solo);
      modeBadgeEl.classList.toggle('is-private', priv);
      modeBadgeEl.textContent = priv
        ? `جلسة خاصة (${Object.keys(privateSession?.members || {}).length || 1})`
        : (solo ? 'استماع فردي (أنا فقط)' : 'بث القاعة للجميع');
    }

    if (nowSourceBadgeEl) {
      nowSourceBadgeEl.classList.remove('is-builtin', 'is-local', 'is-spotify', 'is-youtube');
      if (active.source === 'local') {
        nowSourceBadgeEl.classList.add('is-local');
        nowSourceBadgeEl.textContent = 'ملف محلي';
      } else if (active.source === 'youtube') {
        nowSourceBadgeEl.classList.add('is-youtube');
        nowSourceBadgeEl.textContent = 'يوتيوب كامل';
      } else if (active.source === 'spotify') {
        nowSourceBadgeEl.classList.add('is-spotify');
        nowSourceBadgeEl.textContent = 'سبوتيفاي (30ث)';
      } else {
        nowSourceBadgeEl.classList.add('is-builtin');
        nowSourceBadgeEl.textContent = 'مدمج';
      }
    }

    let isCurrentlyPlaying = false;
    if (active.source === 'local') {
      const localTrack = getActiveLocalTrack();
      if (nowMoodEl) nowMoodEl.textContent = 'تشغيل محلي خاص بك';
      if (nowTitleEl) nowTitleEl.textContent = localTrack?.title || 'ملف محلي';
      if (nowSubtitleEl) nowSubtitleEl.textContent = 'ينتقل تلقائياً عند انتهاء الملف الصوتي';
      if (nowUpdatedByEl) nowUpdatedByEl.textContent = 'MP3 / WAV عبر Blob URL';
      isCurrentlyPlaying = localIsPlaying;
      progressWrapEl?.classList.remove('hidden');
    } else if (active.source === 'youtube' && active.youtubeId) {
      if (nowMoodEl) nowMoodEl.textContent = 'تشغيل أغنية كاملة';
      if (nowTitleEl) nowTitleEl.textContent = active.youtubeTitle || 'أغنية يوتيوب';
      if (nowSubtitleEl) {
        nowSubtitleEl.textContent = priv
          ? 'متزامنة بين أعضاء الجلسة الخاصة فقط — معزولة عن بث القاعة'
          : (solo
              ? 'تشتغل الأغنية كاملة لك وحدك — وتنتقل تلقائياً عند الانتهاء'
              : 'تشتغل الأغنية كاملة للجميع بدون تسجيل دخول — وتنتقل تلقائياً للاقتراح التالي');
      }
      if (nowUpdatedByEl) {
        nowUpdatedByEl.textContent = priv
          ? `جلسة خاصة: ${privateState.updatedByName || privateSession?.hostName || 'أصدقاء'}`
          : (solo
              ? 'استماع فردي خاص بك'
              : (djState.updatedByName ? `بواسطة: ${djState.updatedByName}` : 'بث يوتيوب مشترك'));
      }
      isCurrentlyPlaying = Boolean(active.isPlaying);
      progressWrapEl?.classList.add('hidden');
    } else if (active.source === 'spotify' && active.spotifyId) {
      const typeLabel = SPOTIFY_TYPE_LABELS[active.spotifyType] || 'سبوتيفاي';
      if (nowMoodEl) nowMoodEl.textContent = `${typeLabel} (معاينة 30 ثانية)`;
      if (nowTitleEl) nowTitleEl.textContent = active.spotifyTitle || typeLabel;
      if (nowSubtitleEl) nowSubtitleEl.textContent = 'معاينة 30 ثانية - لسبوتيفاي الكامل افتح التطبيق';
      if (nowUpdatedByEl) {
        nowUpdatedByEl.textContent = priv
          ? `جلسة خاصة: ${privateState.updatedByName || privateSession?.hostName || 'أصدقاء'}`
          : (solo
              ? 'استماع فردي خاص بك'
              : (djState.updatedByName ? `بواسطة: ${djState.updatedByName}` : 'رابط سبوتيفاي مشترك'));
      }
      isCurrentlyPlaying = Boolean(active.isPlaying);
      progressWrapEl?.classList.add('hidden');
    } else {
      const track = getDjTrackById(active.trackId);
      if (nowMoodEl) nowMoodEl.textContent = track.mood;
      if (nowTitleEl) nowTitleEl.textContent = track.title;
      if (nowSubtitleEl) nowSubtitleEl.textContent = track.subtitle;
      if (nowUpdatedByEl) {
        nowUpdatedByEl.textContent = priv
          ? `جلسة خاصة: ${privateState.updatedByName || privateSession?.hostName || 'أصدقاء'}`
          : (solo
              ? 'استماع فردي خاص بك'
              : (djState.updatedByName ? `بواسطة: ${djState.updatedByName}` : 'موسيقى الحفلة الافتراضية'));
      }
      isCurrentlyPlaying = Boolean(active.isPlaying);
      progressWrapEl?.classList.remove('hidden');
    }

    eqIndicatorEl?.classList.toggle('is-playing', isCurrentlyPlaying);
    localActiveBarEl?.classList.toggle('hidden', !(solo && active.source === 'local'));

    if (playPauseIconEl) playPauseIconEl.textContent = isCurrentlyPlaying ? '⏸' : '▶';
    if (playPauseLabelEl) playPauseLabelEl.textContent = isCurrentlyPlaying ? 'إيقاف' : 'تشغيل';

    // صلاحيات صارمة حسب الوضع (القاعة / الجلسة الخاصة / الفردي)
    hostControlsEl?.classList.remove('hidden');
    if (btnPrev) btnPrev.disabled = !canControl;
    if (btnPlayPause) btnPlayPause.disabled = !canControl;
    if (btnNext) btnNext.disabled = !canControl;
    guestHintEl?.classList.toggle('hidden', canControl);
    if (!canControl && guestHintEl) {
      const hintSpan = guestHintEl.querySelector('span');
      if (hintSpan) {
        hintSpan.textContent = priv
          ? '🔒 التحكم لصاحب الجلسة الخاصة فقط — يمكنك إضافة أي أغنية لقائمة الانتظار.'
          : '🔒 أزرار بث القاعة خاص بالمضيفة فقط — يمكنك إضافة أي أغنية للاقتراحات فوراً.';
      }
    }

    if (btnSpotifyPlay) {
      btnSpotifyPlay.textContent = priv
        ? (canControl ? 'تشغيل للجلسة الخاصة' : 'تشغيل فردي')
        : (solo ? 'تشغيل لي فقط' : (canControl ? 'تشغيل للجميع' : 'تشغيل فردي'));
    }

    updateEmbeddedPlayers();
    syncDeviceVolumeUI();
    renderProgress();
    renderQueue();
    renderPlaylist();
    renderLocalList();
    refreshOnlineFriends();
    syncHudButton();
  }

  // ==================== المزامنة مع Firebase RTDB ====================
  function applyRemoteState(nextVal) {
    if (!nextVal || typeof nextVal !== 'object') return;
    const rawSource = String(nextVal.source || 'builtin');
    const source =
      rawSource === 'youtube' && nextVal.youtubeId
        ? 'youtube'
        : rawSource === 'spotify' && nextVal.spotifyId
          ? 'spotify'
          : 'builtin';

    djState = {
      source,
      trackId: getDjTrackById(nextVal.trackId).id,
      youtubeId: source === 'youtube' ? String(nextVal.youtubeId || '').slice(0, 32) : '',
      youtubeTitle: source === 'youtube' ? String(nextVal.youtubeTitle || '').slice(0, 140) : '',
      durationSec: Number(nextVal.durationSec || 0),
      spotifyType: source === 'spotify' ? String(nextVal.spotifyType || 'track') : '',
      spotifyId: source === 'spotify' ? String(nextVal.spotifyId || '').slice(0, 80) : '',
      spotifyTitle: source === 'spotify' ? String(nextVal.spotifyTitle || '').slice(0, 100) : '',
      isPlaying: Boolean(nextVal.isPlaying),
      startedAtMs: Number(nextVal.startedAtMs || getEffectiveNowMs()),
      pausedAtSec: Number(nextVal.pausedAtSec || 0),
      updatedByUid: String(nextVal.updatedByUid || ''),
      updatedByName: String(nextVal.updatedByName || ''),
      updatedAt: Number(nextVal.updatedAt || getEffectiveNowMs()),
    };

    lastAutoAdvanceStateKey = '';
    lastYtEndedHandledKey = '';
    lastYtErrorHandledKey = '';
    if (!isSoloMode() && !isPrivateMode()) {
      updateEngineActivity();
    }
    renderPanel();
  }

  function applyRemoteQueue(val) {
    if (!val || typeof val !== 'object') {
      queueItems = [];
      renderQueue();
      return;
    }
    queueItems = Object.entries(val)
      .map(([id, item]) => {
        const rawSrc = String(item?.source || 'builtin');
        const source =
          rawSrc === 'youtube' && item?.youtubeId
            ? 'youtube'
            : rawSrc === 'spotify' && item?.spotifyId
              ? 'spotify'
              : 'builtin';
        return {
          id,
          source,
          trackId: String(item?.trackId || DJ_PLAYLIST[0].id),
          youtubeId: source === 'youtube' ? String(item?.youtubeId || '').slice(0, 32) : '',
          channel: String(item?.channel || '').slice(0, 80),
          durationText: String(item?.durationText || '').slice(0, 24),
          durationSec: Number(item?.durationSec || 0),
          spotifyType: source === 'spotify' ? String(item?.spotifyType || 'track') : '',
          spotifyId: source === 'spotify' ? String(item?.spotifyId || '').slice(0, 80) : '',
          title: String(item?.title || '').slice(0, 140),
          suggestedByUid: String(item?.suggestedByUid || ''),
          suggestedByName: String(item?.suggestedByName || 'ضيف').slice(0, 32),
          createdAt: Number(item?.createdAt || 0),
        };
      })
      .sort((a, b) => a.createdAt - b.createdAt)
      .slice(0, MAX_QUEUE_ITEMS);
    renderQueue();
  }

  // ==================== الجلسات الخاصة (Duo / Friends Jam) ====================
  function normalizeSessionState(nextVal) {
    if (!nextVal || typeof nextVal !== 'object') return null;
    const rawSource = String(nextVal.source || 'builtin');
    const source =
      rawSource === 'youtube' && nextVal.youtubeId
        ? 'youtube'
        : rawSource === 'spotify' && nextVal.spotifyId
          ? 'spotify'
          : 'builtin';
    return {
      source,
      trackId: getDjTrackById(nextVal.trackId).id,
      youtubeId: source === 'youtube' ? String(nextVal.youtubeId || '').slice(0, 32) : '',
      youtubeTitle: source === 'youtube' ? String(nextVal.youtubeTitle || '').slice(0, 140) : '',
      durationSec: Number(nextVal.durationSec || 0),
      spotifyType: source === 'spotify' ? String(nextVal.spotifyType || 'track') : '',
      spotifyId: source === 'spotify' ? String(nextVal.spotifyId || '').slice(0, 80) : '',
      spotifyTitle: source === 'spotify' ? String(nextVal.spotifyTitle || '').slice(0, 100) : '',
      localId: '',
      isPlaying: Boolean(nextVal.isPlaying),
      startedAtMs: Number(nextVal.startedAtMs || getEffectiveNowMs()),
      pausedAtSec: Number(nextVal.pausedAtSec || 0),
      updatedByUid: String(nextVal.updatedByUid || ''),
      updatedByName: String(nextVal.updatedByName || ''),
      updatedAt: Number(nextVal.updatedAt || getEffectiveNowMs()),
    };
  }

  function applyRemotePrivateSession(sessionId, val) {
    if (!val || typeof val !== 'object') {
      if (isPrivateMode() && privateSession.id === sessionId) {
        leavePrivateSession({ silent: true, targetMode: 'hall', skipRemoteRemove: true });
        showToast('انتهت الجلسة الخاصة — عدت إلى بث القاعة.', 'info', 2600);
      }
      return;
    }

    const members = val.members && typeof val.members === 'object' ? val.members : {};
    privateSession = {
      id: sessionId,
      hostUid: String(val.hostUid || ''),
      hostName: String(val.hostName || 'صديق').slice(0, 32),
      allowAllControl: Boolean(val.allowAllControl),
      members,
    };

    const nextSt = normalizeSessionState(val.state);
    if (nextSt) {
      privateState = nextSt;
    }

    if (val.queue && typeof val.queue === 'object') {
      privateQueueItems = Object.entries(val.queue)
        .map(([id, item]) => {
          const rawSrc = String(item?.source || 'builtin');
          const source =
            rawSrc === 'youtube' && item?.youtubeId
              ? 'youtube'
              : rawSrc === 'spotify' && item?.spotifyId
                ? 'spotify'
                : 'builtin';
          return {
            id,
            source,
            trackId: String(item?.trackId || DJ_PLAYLIST[0].id),
            youtubeId: source === 'youtube' ? String(item?.youtubeId || '').slice(0, 32) : '',
            channel: String(item?.channel || '').slice(0, 80),
            durationText: String(item?.durationText || '').slice(0, 24),
            durationSec: Number(item?.durationSec || 0),
            spotifyType: source === 'spotify' ? String(item?.spotifyType || 'track') : '',
            spotifyId: source === 'spotify' ? String(item?.spotifyId || '').slice(0, 80) : '',
            title: String(item?.title || '').slice(0, 140),
            suggestedByUid: String(item?.suggestedByUid || ''),
            suggestedByName: String(item?.suggestedByName || 'ضيف').slice(0, 32),
            createdAt: Number(item?.createdAt || 0),
          };
        })
        .sort((a, b) => a.createdAt - b.createdAt)
        .slice(0, MAX_QUEUE_ITEMS);
    } else {
      privateQueueItems = [];
    }

    lastAutoAdvanceStateKey = '';
    lastYtEndedHandledKey = '';
    lastYtErrorHandledKey = '';
    listenMode = 'private';
    updateEngineActivity();
    renderPanel();
  }

  function unbindPrivateSessionListener() {
    const fbInfo = getFirebaseInternals();
    if (rtdbPrivateRef && rtdbPrivateHandler) {
      try { fbInfo.modules?.rtdbMod?.off?.(rtdbPrivateRef, 'value', rtdbPrivateHandler); } catch { /* ignore */ }
    }
    rtdbPrivateRef = null;
    rtdbPrivateHandler = null;
    rtdbPrivateBoundSessionId = '';
  }

  function bindPrivateSessionListener(sessionId) {
    if (!sessionId || rtdbPrivateBoundSessionId === sessionId) return;
    unbindPrivateSessionListener();
    rtdbPrivateBoundSessionId = sessionId;

    const fbInfo = getFirebaseInternals();
    if (fbInfo.mode === 'firebase' && fbInfo.rtdb && fbInfo.modules?.rtdbMod?.onValue) {
      const { ref, onValue } = fbInfo.modules.rtdbMod;
      rtdbPrivateRef = ref(fbInfo.rtdb, `private_sessions/${sessionId}`);
      rtdbPrivateHandler = (snap) => {
        applyRemotePrivateSession(sessionId, snap?.val?.() || null);
      };
      onValue(rtdbPrivateRef, rtdbPrivateHandler, (err) => {
        console.warn('[DJBooth] private session listener warning:', err?.code || err);
        if (err?.code === 'PERMISSION_DENIED') {
          showToast('تحديث قواعد database.rules.json مطلوب للجلسات الخاصة في Firebase Console.', 'warning', 4500);
        }
      });
      return;
    }

    try {
      const raw = localStorage.getItem(`asmaa_private_session_${sessionId}`);
      if (raw) applyRemotePrivateSession(sessionId, JSON.parse(raw));
    } catch { /* ignore */ }
  }

  function buildRtdbStatePayload(nextState) {
    const { user, profile } = getUserState();
    if (!user) return null;
    const source =
      nextState.source === 'youtube' && nextState.youtubeId
        ? 'youtube'
        : nextState.source === 'spotify' && nextState.spotifyId
          ? 'spotify'
          : 'builtin';

    const rtdbPayload = {
      source,
      trackId:
        source === 'youtube'
          ? `yt_${nextState.youtubeId}`.slice(0, 80)
          : source === 'spotify'
            ? `spotify_${nextState.spotifyType || 'track'}_${nextState.spotifyId}`.slice(0, 80)
            : getDjTrackById(nextState.trackId).id,
      isPlaying: Boolean(nextState.isPlaying),
      startedAtMs: Number(nextState.startedAtMs || getEffectiveNowMs()),
      pausedAtSec: Number(nextState.pausedAtSec || 0),
      updatedByUid: user.uid,
      updatedByName: String(profile?.displayName || user.displayName || 'صديق').slice(0, 32),
      updatedAt: getEffectiveNowMs(),
    };

    if (source === 'youtube') {
      rtdbPayload.youtubeId = String(nextState.youtubeId).slice(0, 32);
      rtdbPayload.youtubeTitle = String(nextState.youtubeTitle || 'أغنية يوتيوب').slice(0, 140);
      rtdbPayload.durationSec = Number(nextState.durationSec || 0);
    } else if (source === 'spotify') {
      rtdbPayload.spotifyType = String(nextState.spotifyType || 'track');
      rtdbPayload.spotifyId = String(nextState.spotifyId).slice(0, 80);
      rtdbPayload.spotifyTitle = String(nextState.spotifyTitle || 'سبوتيفاي').slice(0, 100);
    }
    return rtdbPayload;
  }

  function saveMockPrivateSession(sessionId, obj) {
    try {
      if (obj) localStorage.setItem(`asmaa_private_session_${sessionId}`, JSON.stringify(obj));
      else localStorage.removeItem(`asmaa_private_session_${sessionId}`);
      bcPrivateChannel?.postMessage({ type: 'private_session', sessionId, payload: obj });
    } catch { /* ignore */ }
  }

  async function ensurePrivateSessionExists() {
    if (isPrivateMode() && privateSession?.id) return privateSession.id;
    const { user, profile } = getUserState();
    if (!user) return '';

    const sessionId = `ps_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
    const myName = String(profile?.displayName || user.displayName || 'صديق').slice(0, 32);
    const seedSource = isSoloMode() && soloState.source !== 'local' ? soloState : djState;
    const initialState = buildRtdbStatePayload(seedSource);
    const now = getEffectiveNowMs();

    const sessionObj = {
      hostUid: user.uid,
      hostName: myName,
      allowAllControl: false,
      createdAt: now,
      members: {
        [user.uid]: {
          uid: user.uid,
          displayName: myName,
          role: String(profile?.role || user.role || 'visitor'),
          joinedAt: now,
        },
      },
      state: initialState,
    };

    const fbInfo = getFirebaseInternals();
    if (fbInfo.mode === 'firebase' && fbInfo.rtdb && fbInfo.modules?.rtdbMod?.set) {
      const { ref, set } = fbInfo.modules.rtdbMod;
      try {
        await set(ref(fbInfo.rtdb, `private_sessions/${sessionId}`), sessionObj);
      } catch (err) {
        console.warn('[DJBooth] create private session warning:', err?.code || err);
        showToast('تعذّر إنشاء الجلسة الخاصة — تأكد من نشر database.rules.json في Firebase.', 'warning', 4200);
        return '';
      }
    } else {
      saveMockPrivateSession(sessionId, sessionObj);
    }

    applyRemotePrivateSession(sessionId, sessionObj);
    bindPrivateSessionListener(sessionId);
    return sessionId;
  }

  async function joinPrivateSession(sessionId) {
    const { user, profile } = getUserState();
    if (!user || !sessionId) return;
    const myName = String(profile?.displayName || user.displayName || 'صديق').slice(0, 32);
    const memberObj = {
      uid: user.uid,
      displayName: myName,
      role: String(profile?.role || user.role || 'visitor'),
      joinedAt: getEffectiveNowMs(),
    };

    const fbInfo = getFirebaseInternals();
    if (fbInfo.mode === 'firebase' && fbInfo.rtdb && fbInfo.modules?.rtdbMod?.set) {
      const { ref, set } = fbInfo.modules.rtdbMod;
      try {
        await set(ref(fbInfo.rtdb, `private_sessions/${sessionId}/members/${user.uid}`), memberObj);
      } catch (err) {
        console.warn('[DJBooth] join private session warning:', err?.code || err);
        showToast('تعذّر الانضمام للجلسة الخاصة الآن.', 'warning', 3200);
        return;
      }
    } else {
      try {
        const raw = localStorage.getItem(`asmaa_private_session_${sessionId}`);
        const obj = raw ? JSON.parse(raw) : null;
        if (obj) {
          obj.members = obj.members || {};
          obj.members[user.uid] = memberObj;
          saveMockPrivateSession(sessionId, obj);
          applyRemotePrivateSession(sessionId, obj);
        }
      } catch { /* ignore */ }
    }

    listenMode = 'private';
    bindPrivateSessionListener(sessionId);
    updateEngineActivity();
    renderPanel();
  }

  async function leavePrivateSession({ silent = false, targetMode = 'hall', skipRemoteRemove = false, skipSync = false } = {}) {
    const leavingSession = privateSession;
    const { user } = getUserState();
    unbindPrivateSessionListener();

    privateSession = null;
    privateQueueItems = [];
    listenMode = targetMode === 'solo' ? 'solo' : 'hall';
    invitePanelOpen = false;
    lastYtEndedHandledKey = '';
    lastYtErrorHandledKey = '';

    if (leavingSession?.id && user?.uid && !skipRemoteRemove) {
      const otherMembers = Object.values(leavingSession.members || {}).filter((m) => m?.uid && m.uid !== user.uid);
      const fbInfo = getFirebaseInternals();
      if (fbInfo.mode === 'firebase' && fbInfo.rtdb && fbInfo.modules?.rtdbMod?.remove) {
        const { ref, remove, set } = fbInfo.modules.rtdbMod;
        try {
          if (otherMembers.length === 0) {
            await remove(ref(fbInfo.rtdb, `private_sessions/${leavingSession.id}`));
          } else {
            if (leavingSession.hostUid === user.uid) {
              const nextHost = otherMembers[0];
              await set(ref(fbInfo.rtdb, `private_sessions/${leavingSession.id}/hostUid`), nextHost.uid);
              await set(ref(fbInfo.rtdb, `private_sessions/${leavingSession.id}/hostName`), String(nextHost.displayName || 'صديق'));
            }
            await remove(ref(fbInfo.rtdb, `private_sessions/${leavingSession.id}/members/${user.uid}`));
          }
        } catch (err) {
          console.warn('[DJBooth] leave private session warning:', err?.code || err);
        }
      } else {
        try {
          const raw = localStorage.getItem(`asmaa_private_session_${leavingSession.id}`);
          const obj = raw ? JSON.parse(raw) : null;
          if (obj) {
            if (obj.members) delete obj.members[user.uid];
            if (!obj.members || Object.keys(obj.members).length === 0) {
              saveMockPrivateSession(leavingSession.id, null);
            } else {
              if (obj.hostUid === user.uid) {
                const nextHost = Object.values(obj.members)[0];
                obj.hostUid = nextHost.uid;
                obj.hostName = nextHost.displayName || 'صديق';
              }
              saveMockPrivateSession(leavingSession.id, obj);
            }
          }
        } catch { /* ignore */ }
      }
    }

    if (!skipSync) {
      updateEngineActivity();
      renderPanel();
    }
    if (!silent) {
      showToast(
        listenMode === 'solo'
          ? 'غادرت الجلسة الخاصة وانتقلت للاستماع الفردي.'
          : 'غادرت الجلسة الخاصة وعدت إلى بث القاعة.',
        'info',
        2400
      );
    }
  }

  function sendListeningSignal(targetUid, payload) {
    const fbInfo = getFirebaseInternals();
    if (fbInfo.mode === 'firebase' && fbInfo.rtdb && fbInfo.modules?.rtdbMod?.push) {
      const { ref, push, set } = fbInfo.modules.rtdbMod;
      return set(push(ref(fbInfo.rtdb, `listeningInvites/${targetUid}`)), payload);
    }
    bcPrivateChannel?.postMessage({
      type: 'listening_invite',
      targetUid,
      inviteId: `mi_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      payload,
    });
    return Promise.resolve();
  }

  function deleteListeningSignal(inviteId) {
    const { user } = getUserState();
    if (!user?.uid || !inviteId) return;
    const fbInfo = getFirebaseInternals();
    if (fbInfo.mode === 'firebase' && fbInfo.rtdb && fbInfo.modules?.rtdbMod?.remove) {
      const { ref, remove } = fbInfo.modules.rtdbMod;
      remove(ref(fbInfo.rtdb, `listeningInvites/${user.uid}/${inviteId}`)).catch(() => {});
    }
  }

  async function sendListeningInvite(targetPlayer) {
    const { user, profile } = getUserState();
    if (!user || !targetPlayer?.uid) return;
    const sessionId = await ensurePrivateSessionExists();
    if (!sessionId) return;
    const myName = String(profile?.displayName || user.displayName || 'صديق').slice(0, 32);
    const trackTitle = String(getActiveTrackTitle() || 'موسيقى').slice(0, 120);
    const now = getEffectiveNowMs();

    try {
      await sendListeningSignal(targetPlayer.uid, {
        kind: 'invite',
        fromUid: user.uid,
        fromName: myName,
        sessionId,
        trackTitle,
        createdAt: now,
        expiresAt: now + 90_000,
      });
      showToast(`تم إرسال دعوة استماع إلى ${targetPlayer.displayName}!`, 'success', 2400);
    } catch (err) {
      console.warn('[DJBooth] send invite warning:', err?.code || err);
      showToast('تعذّر إرسال الدعوة — تأكد من نشر database.rules.json في Firebase.', 'warning', 3800);
    }
  }

  async function sendJoinRequest(targetPlayer) {
    const { user, profile } = getUserState();
    if (!user || !targetPlayer?.uid) return;
    const myName = String(profile?.displayName || user.displayName || 'صديق').slice(0, 32);
    const now = getEffectiveNowMs();

    try {
      await sendListeningSignal(targetPlayer.uid, {
        kind: 'request',
        fromUid: user.uid,
        fromName: myName,
        sessionId: targetPlayer.privateSessionId || '',
        trackTitle: String(targetPlayer.listeningTrack || '').slice(0, 120),
        createdAt: now,
        expiresAt: now + 90_000,
      });
      showToast(`تم إرسال طلب الاستماع مع ${targetPlayer.displayName}!`, 'success', 2400);
      hudJamOpen = false;
      friendsJamPopoverEl?.classList.add('hidden');
      syncHudButton();
    } catch (err) {
      console.warn('[DJBooth] send join request warning:', err?.code || err);
      showToast('تعذّر إرسال الطلب — تأكد من نشر database.rules.json في Firebase.', 'warning', 3800);
    }
  }

  function handleIncomingInviteSignal(inviteId, inv) {
    if (!inv || typeof inv !== 'object' || handledInviteIds.has(inviteId)) return;
    const { user } = getUserState();
    if (!user || inv.fromUid === user.uid) return;
    const now = getEffectiveNowMs();
    if (inv.expiresAt && now > Number(inv.expiresAt)) {
      handledInviteIds.add(inviteId);
      deleteListeningSignal(inviteId);
      return;
    }

    if (inv.kind === 'accepted' && inv.sessionId) {
      handledInviteIds.add(inviteId);
      deleteListeningSignal(inviteId);
      joinPrivateSession(inv.sessionId);
      showToast(`انضممت الآن إلى الجلسة الخاصة مع ${inv.fromName || 'صديق'}!`, 'success', 2800);
      return;
    }

    if (inv.kind === 'declined') {
      handledInviteIds.add(inviteId);
      deleteListeningSignal(inviteId);
      showToast(`رفض ${inv.fromName || 'صديق'} طلب الاستماع حالياً.`, 'info', 2600);
      return;
    }

    if (inv.kind === 'invite' || inv.kind === 'request') {
      pendingIncomingInvite = {
        id: inviteId,
        kind: inv.kind,
        fromUid: String(inv.fromUid || ''),
        fromName: String(inv.fromName || 'صديق').slice(0, 32),
        sessionId: String(inv.sessionId || ''),
        trackTitle: String(inv.trackTitle || ''),
        createdAt: Number(inv.createdAt || now),
        expiresAt: Number(inv.expiresAt || now + 90_000),
      };
      renderIncomingInviteBanner();
    }
  }

  async function acceptIncomingInvite() {
    const inv = pendingIncomingInvite;
    if (!inv) return;
    pendingIncomingInvite = null;
    handledInviteIds.add(inv.id);
    deleteListeningSignal(inv.id);
    renderIncomingInviteBanner();

    const { user, profile } = getUserState();
    if (!user) return;
    const myName = String(profile?.displayName || user.displayName || 'صديق').slice(0, 32);

    if (inv.kind === 'invite' && inv.sessionId) {
      await joinPrivateSession(inv.sessionId);
      showToast(`🎧 بدأت جلسة الاستماع الخاصة مع ${inv.fromName}!`, 'success', 2800);
      return;
    }

    if (inv.kind === 'request') {
      const sessionId = await ensurePrivateSessionExists();
      if (!sessionId) return;
      const now = getEffectiveNowMs();
      const memberObj = {
        uid: inv.fromUid,
        displayName: inv.fromName || 'صديق',
        role: 'visitor',
        joinedAt: now,
      };
      const fbInfo = getFirebaseInternals();
      if (fbInfo.mode === 'firebase' && fbInfo.rtdb && fbInfo.modules?.rtdbMod?.set) {
        const { ref, set } = fbInfo.modules.rtdbMod;
        await set(ref(fbInfo.rtdb, `private_sessions/${sessionId}/members/${inv.fromUid}`), memberObj).catch(() => {});
      } else {
        try {
          const raw = localStorage.getItem(`asmaa_private_session_${sessionId}`);
          const obj = raw ? JSON.parse(raw) : null;
          if (obj) {
            obj.members = obj.members || {};
            obj.members[inv.fromUid] = memberObj;
            saveMockPrivateSession(sessionId, obj);
            applyRemotePrivateSession(sessionId, obj);
          }
        } catch { /* ignore */ }
      }
      await sendListeningSignal(inv.fromUid, {
        kind: 'accepted',
        fromUid: user.uid,
        fromName: myName,
        sessionId,
        trackTitle: String(getActiveTrackTitle() || '').slice(0, 120),
        createdAt: now,
        expiresAt: now + 90_000,
      }).catch(() => {});
      showToast(`قبلت طلب ${inv.fromName} — الجلسة الخاصة نشطة الآن!`, 'success', 2800);
    }
  }

  function rejectIncomingInvite() {
    const inv = pendingIncomingInvite;
    if (!inv) return;
    pendingIncomingInvite = null;
    handledInviteIds.add(inv.id);
    deleteListeningSignal(inv.id);
    renderIncomingInviteBanner();

    const { user, profile } = getUserState();
    if (user && inv.fromUid) {
      const myName = String(profile?.displayName || user.displayName || 'صديق').slice(0, 32);
      const now = getEffectiveNowMs();
      sendListeningSignal(inv.fromUid, {
        kind: 'declined',
        fromUid: user.uid,
        fromName: myName,
        createdAt: now,
        expiresAt: now + 60_000,
      }).catch(() => {});
    }
  }

  function togglePrivateAllowAllControl(nextAllow) {
    if (!isPrivateHost() || !privateSession?.id) return;
    const allow = Boolean(nextAllow);
    privateSession.allowAllControl = allow;
    const fbInfo = getFirebaseInternals();
    if (fbInfo.mode === 'firebase' && fbInfo.rtdb && fbInfo.modules?.rtdbMod?.set) {
      const { ref, set } = fbInfo.modules.rtdbMod;
      set(ref(fbInfo.rtdb, `private_sessions/${privateSession.id}/allowAllControl`), allow).catch(() => {});
    } else {
      try {
        const raw = localStorage.getItem(`asmaa_private_session_${privateSession.id}`);
        const obj = raw ? JSON.parse(raw) : null;
        if (obj) {
          obj.allowAllControl = allow;
          saveMockPrivateSession(privateSession.id, obj);
        }
      } catch { /* ignore */ }
    }
    showToast(allow ? 'السماح لجميع أعضاء الجلسة بالتحكم مفعّل الآن.' : 'التحكم عاد لصاحب الجلسة الخاصة فقط.', 'info', 2200);
    renderPanel();
  }

  function writeStateToBackend(nextState) {
    const rtdbPayload = buildRtdbStatePayload(nextState);
    if (!rtdbPayload) return;

    if (isPrivateMode() && privateSession?.id) {
      const normalized = normalizeSessionState(rtdbPayload);
      if (normalized) privateState = normalized;
      updateEngineActivity();
      renderPanel();

      const fbInfo = getFirebaseInternals();
      if (fbInfo.mode === 'firebase' && fbInfo.rtdb && fbInfo.modules?.rtdbMod?.set) {
        const { ref, set } = fbInfo.modules.rtdbMod;
        set(ref(fbInfo.rtdb, `private_sessions/${privateSession.id}/state`), rtdbPayload).catch((err) => {
          console.warn('[DJBooth] private state write warning:', err?.code || err);
        });
        return;
      }
      try {
        const raw = localStorage.getItem(`asmaa_private_session_${privateSession.id}`);
        const obj = raw ? JSON.parse(raw) : null;
        if (obj) {
          obj.state = rtdbPayload;
          saveMockPrivateSession(privateSession.id, obj);
        }
      } catch { /* ignore */ }
      return;
    }

    applyRemoteState(rtdbPayload);

    const fbInfo = getFirebaseInternals();
    if (fbInfo.mode === 'firebase' && fbInfo.rtdb && fbInfo.modules?.rtdbMod?.set) {
      const { ref, set } = fbInfo.modules.rtdbMod;
      set(ref(fbInfo.rtdb, 'djBooth/state'), rtdbPayload).catch((err) => {
        console.warn('[DJBooth] state write warning:', err?.code || err);
        if (!permWarned && err?.code === 'PERMISSION_DENIED') {
          permWarned = true;
          showToast('محطة الموسيقى تحتاج تحديث قواعد database.rules.json في Firebase Console.', 'warning', 4500);
        }
      });
      return;
    }

    try {
      localStorage.setItem(MOCK_DJ_STATE_KEY, JSON.stringify(rtdbPayload));
      bcChannel?.postMessage({ type: 'dj_state', payload: rtdbPayload });
    } catch { /* ignore */ }
  }

  function pushQueuePayload(payload, displayTitle) {
    if (isSoloMode()) {
      soloQueueItems.push({ ...payload, id: `sq_${Date.now()}_${Math.random().toString(36).slice(2, 6)}` });
      renderQueue();
      showToast(`تمت إضافة «${displayTitle}» لقائمة استماعك الفردية.`, 'success', 2200);
      return;
    }

    if (isPrivateMode() && privateSession?.id) {
      const fbInfo = getFirebaseInternals();
      if (fbInfo.mode === 'firebase' && fbInfo.rtdb && fbInfo.modules?.rtdbMod?.push) {
        const { ref, push, set } = fbInfo.modules.rtdbMod;
        set(push(ref(fbInfo.rtdb, `private_sessions/${privateSession.id}/queue`)), payload)
          .then(() => showToast(`تمت إضافة «${displayTitle}» لقائمة الجلسة الخاصة!`, 'success', 2200))
          .catch(() => showToast('تعذّر الإضافة لقائمة الجلسة الخاصة الآن.', 'error', 2400));
        return;
      }
      const id = `pq_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      privateQueueItems.push({ ...payload, id });
      try {
        const raw = localStorage.getItem(`asmaa_private_session_${privateSession.id}`);
        const obj = raw ? JSON.parse(raw) : null;
        if (obj) {
          obj.queue = obj.queue || {};
          obj.queue[id] = payload;
          saveMockPrivateSession(privateSession.id, obj);
        }
      } catch { /* ignore */ }
      renderQueue();
      showToast(`تمت إضافة «${displayTitle}» لقائمة الجلسة الخاصة!`, 'success', 2200);
      return;
    }

    const fbInfo = getFirebaseInternals();
    if (fbInfo.mode === 'firebase' && fbInfo.rtdb && fbInfo.modules?.rtdbMod?.push) {
      const { ref, push, set } = fbInfo.modules.rtdbMod;
      const newRef = push(ref(fbInfo.rtdb, 'djBooth/queue'));
      set(newRef, payload)
        .then(() => {
          showToast(`تمت إضافة «${displayTitle}» إلى قائمة الاقتراحات!`, 'success', 2400);
        })
        .catch((err) => {
          console.warn('[DJBooth] queue push warning:', err?.code || err);
          if (!permWarned && err?.code === 'PERMISSION_DENIED') {
            permWarned = true;
            showToast('محطة الموسيقى تحتاج تحديث قواعد database.rules.json في Firebase Console.', 'warning', 4500);
          } else {
            showToast('تعذّر الإضافة إلى قائمة الاقتراحات الآن.', 'error', 2600);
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
    showToast(`تمت إضافة «${displayTitle}» إلى قائمة الاقتراحات!`, 'success', 2400);
  }

  function removeQueueItem(itemId, { silent = false } = {}) {
    if (!itemId) return;

    const soloIdx = soloQueueItems.findIndex((q) => q.id === itemId);
    if (soloIdx !== -1) {
      soloQueueItems.splice(soloIdx, 1);
      renderQueue();
      if (!silent) showToast('تم حذف العنصر من قائمتك الفردية.', 'info', 1800);
      return;
    }

    if (isPrivateMode() && privateSession?.id) {
      const privIdx = privateQueueItems.findIndex((q) => q.id === itemId);
      if (privIdx !== -1) {
        privateQueueItems.splice(privIdx, 1);
        renderQueue();
        const fbInfo = getFirebaseInternals();
        if (fbInfo.mode === 'firebase' && fbInfo.rtdb && fbInfo.modules?.rtdbMod?.remove) {
          const { ref, remove } = fbInfo.modules.rtdbMod;
          remove(ref(fbInfo.rtdb, `private_sessions/${privateSession.id}/queue/${itemId}`)).catch(() => {});
        } else {
          try {
            const raw = localStorage.getItem(`asmaa_private_session_${privateSession.id}`);
            const obj = raw ? JSON.parse(raw) : null;
            if (obj?.queue) {
              delete obj.queue[itemId];
              saveMockPrivateSession(privateSession.id, obj);
            }
          } catch { /* ignore */ }
        }
        if (!silent) showToast('تم حذف العنصر من قائمة الجلسة الخاصة.', 'info', 1800);
        return;
      }
    }

    const target = queueItems.find((q) => q.id === itemId);
    const { user } = getUserState();
    if (!canControlHall() && (!user || target?.suggestedByUid !== user.uid)) return;

    const filtered = queueItems.filter((q) => q.id !== itemId);
    queueItems = filtered;
    renderQueue();

    const fbInfo = getFirebaseInternals();
    if (fbInfo.mode === 'firebase' && fbInfo.rtdb && fbInfo.modules?.rtdbMod?.remove) {
      const { ref, remove } = fbInfo.modules.rtdbMod;
      remove(ref(fbInfo.rtdb, `djBooth/queue/${itemId}`)).catch((err) => {
        console.warn('[DJBooth] remove queue warning:', err?.code || err);
      });
    } else {
      const mapObj = {};
      filtered.forEach((it) => { mapObj[it.id] = it; });
      try {
        localStorage.setItem(MOCK_DJ_QUEUE_KEY, JSON.stringify(mapObj));
        bcChannel?.postMessage({ type: 'dj_queue', payload: mapObj });
      } catch { /* ignore */ }
    }
    if (!silent) showToast('تمت إزالة العنصر من قائمة الاقتراحات.', 'info', 2000);
  }

  // ==================== سجل التشغيل والتنقل ====================
  function pushHistoryEntry() {
    const active = getActivePlayback();
    let entry = null;
    if (active.source === 'local' && active.localId) {
      entry = { source: 'local', localId: active.localId };
    } else if (active.source === 'youtube' && active.youtubeId) {
      entry = { source: 'youtube', youtubeId: active.youtubeId, title: active.youtubeTitle, durationSec: active.durationSec };
    } else if (active.source === 'spotify' && active.spotifyId) {
      entry = { source: 'spotify', spotifyType: active.spotifyType, spotifyId: active.spotifyId, title: active.spotifyTitle };
    } else {
      entry = { source: 'builtin', trackId: active.trackId };
    }
    const prev = playbackHistory[playbackHistory.length - 1];
    if (prev && JSON.stringify(prev) === JSON.stringify(entry)) return;
    playbackHistory.push(entry);
    if (playbackHistory.length > 20) playbackHistory.shift();
  }

  function playBuiltinTrack(trackId, { silentToast = false, recordHistory = true } = {}) {
    if (!canControlCurrentPlayback()) {
      showToast('التحكم في بث القاعة خاص بالمضيفة فقط — تحوّل إلى «استماع فردي» للتشغيل بحرية.', 'warning', 3000);
      return;
    }
    if (recordHistory) pushHistoryEntry();
    const track = getDjTrackById(trackId);
    const next = {
      source: 'builtin',
      trackId: track.id,
      youtubeId: '',
      youtubeTitle: '',
      durationSec: 0,
      spotifyType: '',
      spotifyId: '',
      spotifyTitle: '',
      localId: '',
      isPlaying: true,
      startedAtMs: getEffectiveNowMs(),
      pausedAtSec: 0,
    };

    if (isSoloMode()) {
      soloState = next;
      updateEngineActivity();
      renderPanel();
      if (!silentToast) showToast(`تشغيل فردي: «${track.title}»`, 'info', 2200);
      return;
    }

    writeStateToBackend(next);
    if (!silentToast) {
      showToast(
        isPrivateMode()
          ? `تم تشغيل «${track.title}» للجلسة الخاصة.`
          : `تم تشغيل «${track.title}» للجميع.`,
        'success',
        2400
      );
    }
  }

  function playYouTubeTrack(item, { silentToast = false, recordHistory = true, forceSolo = false } = {}) {
    if (forceSolo && !isSoloMode()) {
      setListenMode('solo', { silent: true, skipSync: true });
    }
    if (!canControlCurrentPlayback()) {
      setListenMode('solo', { silent: true, skipSync: true });
      showToast('تم تشغيل الأغنية لك في وضع «استماع فردي» دون مقاطعة بث القاعة!', 'info', 3000);
    }
    if (recordHistory) pushHistoryEntry();
    const title = String(item.title || item.youtubeTitle || 'أغنية يوتيوب').slice(0, 140);
    const next = {
      source: 'youtube',
      trackId: `yt_${item.id || item.youtubeId}`,
      youtubeId: String(item.id || item.youtubeId).slice(0, 32),
      youtubeTitle: title,
      durationSec: Number(item.durationSec || 0),
      spotifyType: '',
      spotifyId: '',
      spotifyTitle: '',
      localId: '',
      isPlaying: true,
      startedAtMs: getEffectiveNowMs(),
      pausedAtSec: 0,
    };

    lastYtEndedHandledKey = '';
    lastYtErrorHandledKey = '';
    if (isSoloMode()) {
      soloState = next;
      updateEngineActivity();
      renderPanel();
      if (!silentToast) showToast(`تشغيل فردي (يوتيوب): «${title}»`, 'success', 2400);
      return;
    }

    writeStateToBackend(next);
    if (!silentToast) {
      showToast(
        isPrivateMode()
          ? `تم تشغيل «${title}» للجلسة الخاصة!`
          : `تم تشغيل «${title}» كاملة للجميع!`,
        'success',
        2600
      );
    }
  }

  function playSpotifyItem(parsed, customTitle = '', { silentToast = false, recordHistory = true, forceSolo = false } = {}) {
    if (forceSolo && !isSoloMode()) {
      setListenMode('solo', { silent: true, skipSync: true });
    }
    if (!canControlCurrentPlayback()) {
      setListenMode('solo', { silent: true, skipSync: true });
      showToast('تم فتح سبوتيفاي لك في وضع «استماع فردي» (معاينة 30 ثانية).', 'info', 2800);
    }
    if (recordHistory) pushHistoryEntry();
    const title = String(customTitle || parsed.defaultTitle || 'سبوتيفاي').trim().slice(0, 100);
    const next = {
      source: 'spotify',
      trackId: `spotify_${parsed.type}_${parsed.id}`.slice(0, 80),
      youtubeId: '',
      youtubeTitle: '',
      durationSec: 0,
      spotifyType: parsed.type || 'track',
      spotifyId: parsed.id,
      spotifyTitle: title,
      localId: '',
      isPlaying: true,
      startedAtMs: getEffectiveNowMs(),
      pausedAtSec: 0,
    };

    if (isSoloMode()) {
      soloState = next;
      updateEngineActivity();
      renderPanel();
      if (!silentToast) showToast(`سبوتيفاي (معاينة 30ث): «${title}»`, 'info', 2500);
      return;
    }

    writeStateToBackend(next);
    if (!silentToast) {
      showToast(
        isPrivateMode()
          ? `تمت مشاركة «${title}» من سبوتيفاي للجلسة الخاصة (معاينة 30ث).`
          : `تمت مشاركة «${title}» من سبوتيفاي للجميع (معاينة 30ث).`,
        'info',
        2600
      );
    }
  }

  function playPauseToggle() {
    if (!canControlCurrentPlayback()) {
      showToast('أزرار بث القاعة خاص بالمضيفة فقط — تحوّل إلى «استماع فردي»!', 'warning', 2600);
      return;
    }

    const active = getActivePlayback();
    if (active.source === 'local' && localAudioEl) {
      if (localAudioEl.paused) {
        localAudioEl.play().catch(() => {});
      } else {
        localAudioEl.pause();
      }
      return;
    }

    if (active.source === 'youtube') {
      const nextPlaying = !active.isPlaying;
      sendYouTubeCommand(nextPlaying ? 'playVideo' : 'pauseVideo');
      if (isSoloMode()) {
        soloState.isPlaying = nextPlaying;
        updateEngineActivity();
        renderPanel();
      } else if (isPrivateMode()) {
        writeStateToBackend({ ...privateState, isPlaying: nextPlaying });
      } else {
        writeStateToBackend({ ...djState, isPlaying: nextPlaying });
      }
      return;
    }

    if (active.source === 'spotify') {
      showToast('استخدم زر التشغيل والإيقاف داخل مشغّل سبوتيفاي المصغّر.', 'info', 2200);
      return;
    }

    if (isSoloMode()) {
      if (soloState.isPlaying) {
        const { posSec } = engine.getPlaybackProgress();
        soloState = { ...soloState, isPlaying: false, pausedAtSec: posSec };
      } else {
        soloState = {
          ...soloState,
          isPlaying: true,
          startedAtMs: getEffectiveNowMs() - Number(soloState.pausedAtSec || 0) * 1000,
          pausedAtSec: 0,
        };
      }
      updateEngineActivity();
      renderPanel();
      return;
    }

    const baseState = isPrivateMode() ? privateState : djState;
    if (baseState.isPlaying) {
      const { posSec } = engine.getPlaybackProgress();
      writeStateToBackend({
        ...baseState,
        isPlaying: false,
        pausedAtSec: posSec,
      });
    } else {
      const resumedStart = getEffectiveNowMs() - Number(baseState.pausedAtSec || 0) * 1000;
      writeStateToBackend({
        ...baseState,
        isPlaying: true,
        startedAtMs: resumedStart,
        pausedAtSec: 0,
      });
    }
  }

  function advanceFromQueue({ fromAutoEnd = false } = {}) {
    const activeQ = getActiveQueue();
    if (activeQ.length === 0) return false;
    const nextItem = activeQ[0];
    if (!nextItem) return false;
    if (!canControlCurrentPlayback()) return false;
    playQueuedItem(nextItem, { fromAutoEnd });
    return true;
  }

  function playQueuedItem(item, { fromAutoEnd = false } = {}) {
    if (!item) return;
    if (!canControlCurrentPlayback()) {
      showToast(
        isPrivateMode()
          ? 'التحكم لصاحب الجلسة الخاصة فقط.'
          : 'التحكم ببث القاعة خاص بالمضيفة فقط — تحوّل إلى «استماع فردي» للتشغيل فوراً.',
        'warning',
        2800
      );
      return;
    }

    removeQueueItem(item.id, { silent: true });

    if (item.source === 'local' && item.localId) {
      const exists = localTracks.find((t) => t.id === item.localId);
      if (exists) playLocalTrack(exists.id);
      return;
    }

    if (item.source === 'youtube' && item.youtubeId) {
      playYouTubeTrack(
        { id: item.youtubeId, title: item.title, durationSec: item.durationSec || 0 },
        { silentToast: fromAutoEnd }
      );
      if (fromAutoEnd) {
        showToast(`تشغيل تلقائي: «${item.title || 'أغنية يوتيوب'}»`, 'info', 2600);
      }
      return;
    }

    if (item.source === 'spotify' && item.spotifyId) {
      playSpotifyItem(
        {
          type: item.spotifyType || 'track',
          id: item.spotifyId,
          defaultTitle: item.title || SPOTIFY_TYPE_LABELS[item.spotifyType] || 'سبوتيفاي',
        },
        item.title || '',
        { silentToast: fromAutoEnd }
      );
      if (fromAutoEnd) {
        showToast(`تشغيل تلقائي (سبوتيفاي): «${item.title || 'سبوتيفاي'}»`, 'info', 2600);
      }
      return;
    }

    playBuiltinTrack(item.trackId, { silentToast: fromAutoEnd });
    if (fromAutoEnd) {
      showToast(`تشغيل تلقائي: «${getDjTrackById(item.trackId).title}»`, 'info', 2600);
    }
  }

  function skipTrack(delta = 1) {
    if (!canControlCurrentPlayback()) {
      showToast('أزرار بث القاعة خاص بالمضيفة فقط — تحوّل إلى «استماع فردي»!', 'warning', 2600);
      return;
    }

    const active = getActivePlayback();
    if (delta < 0) {
      if (active.source === 'local' && localAudioEl) {
        const idx = localTracks.findIndex((t) => t.id === active.localId);
        if (idx > 0) {
          playLocalTrack(localTracks[idx - 1].id);
          return;
        }
        if (localAudioEl.currentTime > 3) {
          localAudioEl.currentTime = 0;
          return;
        }
      }

      while (playbackHistory.length > 0) {
        const prev = playbackHistory.pop();
        if (prev.source === 'local' && prev.localId && isSoloMode()) {
          if (localTracks.some((t) => t.id === prev.localId)) {
            playLocalTrack(prev.localId, { recordHistory: false });
            return;
          }
        } else if (prev.source === 'youtube' && prev.youtubeId) {
          playYouTubeTrack({ id: prev.youtubeId, title: prev.title, durationSec: prev.durationSec || 0 }, { recordHistory: false });
          return;
        } else if (prev.source === 'spotify' && prev.spotifyId) {
          playSpotifyItem({ type: prev.spotifyType || 'track', id: prev.spotifyId, defaultTitle: prev.title }, prev.title, { recordHistory: false });
          return;
        } else if (prev.source === 'builtin' && prev.trackId) {
          playBuiltinTrack(prev.trackId, { recordHistory: false });
          return;
        }
      }

      const baseId = active.source === 'builtin' ? active.trackId : DJ_PLAYLIST[0].id;
      playBuiltinTrack(getNextDjTrackId(baseId, -1), { recordHistory: false });
      return;
    }

    // زر التالي (Next)
    if (active.source === 'local') {
      handleCurrentTrackEnded({ reason: 'skip' });
      return;
    }
    if (advanceFromQueue({ fromAutoEnd: false })) {
      return;
    }
    const baseId = active.source === 'builtin' ? active.trackId : DJ_PLAYLIST[0].id;
    playBuiltinTrack(getNextDjTrackId(baseId, 1));
  }

  function handleCurrentTrackEnded({ reason = 'ended' } = {}) {
    const isSkip = reason === 'skip';
    const active = getActivePlayback();

    if (isSoloMode() && active.source === 'local') {
      const nextLocalQ = soloQueueItems.find((q) => q.source === 'local');
      if (nextLocalQ) {
        playQueuedItem(nextLocalQ, { fromAutoEnd: !isSkip });
        return;
      }
      const idx = localTracks.findIndex((t) => t.id === active.localId);
      if (idx !== -1 && idx + 1 < localTracks.length) {
        playLocalTrack(localTracks[idx + 1].id);
        showToast(`انتقل تلقائياً إلى «${localTracks[idx + 1].title}»`, 'info', 2200);
        return;
      }
    }

    if (advanceFromQueue({ fromAutoEnd: !isSkip })) {
      return;
    }

    // في بث القاعة: عند انتهاء فيديو يوتيوب ولا توجد اقتراحات، لا تُعِد نفس الفيديو بشكل مزعج
    if (isSoloMode() && active.source === 'local') {
      const baseId = DJ_PLAYLIST[0].id;
      playBuiltinTrack(isSkip ? getNextDjTrackId(baseId, 1) : baseId, { silentToast: !isSkip });
      if (!isSkip) showToast('انتهت ملفاتك المحلية — عدت إلى قائمة الموسيقى الاحتفالية.', 'info', 2400);
    }
  }

  // ==================== الإضافة الفورية لقائمة الاقتراحات ====================
  function ensureCanSuggest() {
    if (isSoloMode()) return { ok: true, user: getUserState().user, profile: getUserState().profile };
    const { user, profile } = getUserState();
    if (!user) {
      showToast('سجّل الدخول أولاً لإضافة أغنية لقائمة الاقتراحات المشتركة.', 'warning', 2600);
      return { ok: false };
    }
    if (getActiveQueue().length >= MAX_QUEUE_ITEMS) {
      showToast('قائمة الاقتراحات ممتلئة حالياً — انتظر انتهاء أغنية أولاً.', 'warning', 2600);
      return { ok: false };
    }
    return { ok: true, user, profile };
  }

  function suggestBuiltinTrack(trackId) {
    const check = ensureCanSuggest();
    if (!check.ok) return;
    const track = getDjTrackById(trackId);
    const activeQ = getActiveQueue();
    if (activeQ.some((q) => q.source === 'builtin' && q.trackId === track.id)) {
      showToast('هذه الأغنية موجودة بالفعل في قائمة الاقتراحات.', 'info', 2200);
      return;
    }
    pushQueuePayload(
      {
        source: 'builtin',
        trackId: track.id,
        title: track.title,
        suggestedByUid: check.user?.uid || 'solo',
        suggestedByName: String(check.profile?.displayName || check.user?.displayName || 'ضيف').slice(0, 32),
        createdAt: getEffectiveNowMs(),
      },
      track.title
    );
  }

  function suggestYouTubeTrack(item) {
    const check = ensureCanSuggest();
    if (!check.ok) return;
    const videoId = String(item.id || '').slice(0, 32);
    if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) return;
    const activeQ = getActiveQueue();
    if (activeQ.some((q) => q.source === 'youtube' && q.youtubeId === videoId)) {
      showToast('هذه الأغنية موجودة بالفعل في قائمة الاقتراحات.', 'info', 2200);
      return;
    }
    const title = String(item.title || 'أغنية يوتيوب').slice(0, 140);
    pushQueuePayload(
      {
        source: 'youtube',
        trackId: `yt_${videoId}`.slice(0, 80),
        youtubeId: videoId,
        title,
        channel: String(item.channel || '').slice(0, 80),
        durationText: String(item.durationText || '').slice(0, 24),
        durationSec: Number(item.durationSec || 0),
        suggestedByUid: check.user?.uid || 'solo',
        suggestedByName: String(check.profile?.displayName || check.user?.displayName || 'ضيف').slice(0, 32),
        createdAt: getEffectiveNowMs(),
      },
      title
    );
  }

  function suggestSpotifyItem(parsed, customTitle = '') {
    const check = ensureCanSuggest();
    if (!check.ok) return;
    const displayTitle = String(customTitle || parsed.defaultTitle || 'سبوتيفاي').trim().slice(0, 100);
    const activeQ = getActiveQueue();
    if (activeQ.some((q) => q.source === 'spotify' && q.spotifyId === parsed.id)) {
      showToast('رابط سبوتيفاي هذا موجود بالفعل في قائمة الاقتراحات.', 'info', 2200);
      return;
    }
    pushQueuePayload(
      {
        source: 'spotify',
        trackId: `spotify_${parsed.type}_${parsed.id}`.slice(0, 80),
        spotifyType: parsed.type,
        spotifyId: parsed.id,
        title: displayTitle,
        suggestedByUid: check.user?.uid || 'solo',
        suggestedByName: String(check.profile?.displayName || check.user?.displayName || 'ضيف').slice(0, 32),
        createdAt: getEffectiveNowMs(),
      },
      displayTitle
    );
  }

  // ==================== البحث الموحد (اسم أغنية / رابط يوتيوب / رابط سبوتيفاي) ====================
  function clearSearchResults() {
    if (searchResultsEl) {
      searchResultsEl.innerHTML = '';
      searchResultsEl.classList.add('hidden');
    }
    if (searchStatusEl) {
      searchStatusEl.textContent = '';
      searchStatusEl.classList.remove('is-loading', 'is-error');
      searchStatusEl.classList.add('hidden');
    }
  }

  function renderSearchResults(items, { kind = 'youtube' } = {}) {
    if (!searchResultsEl) return;
    searchResultsEl.innerHTML = '';
    if (!items || items.length === 0) {
      searchResultsEl.classList.add('hidden');
      return;
    }
    searchResultsEl.classList.remove('hidden');

    items.forEach((item) => {
      const card = document.createElement('div');
      card.className = 'dj-search-item';

      if (kind === 'youtube') {
        const img = document.createElement('img');
        img.className = 'dj-search-thumb';
        img.alt = '';
        img.loading = 'lazy';
        img.src = item.thumbnail || `https://i.ytimg.com/vi/${item.id}/mqdefault.jpg`;
        card.appendChild(img);
      }

      const meta = document.createElement('div');
      meta.className = 'dj-search-meta';
      const title = document.createElement('strong');
      title.dir = 'auto';
      title.textContent = item.title || item.defaultTitle || 'أغنية';
      const sub = document.createElement('span');
      sub.dir = 'auto';
      if (kind === 'spotify') {
        sub.textContent = 'سبوتيفاي — معاينة 30 ثانية';
      } else {
        const parts = [item.channel || 'YouTube'];
        if (item.durationText) parts.push(item.durationText);
        sub.textContent = parts.join(' • ');
      }
      meta.appendChild(title);
      meta.appendChild(sub);
      card.appendChild(meta);

      const actions = document.createElement('div');
      actions.className = 'dj-search-actions';

      const qBtn = document.createElement('button');
      qBtn.type = 'button';
      qBtn.className = 'btn-secondary-gold btn-sm';
      qBtn.textContent = '+ اقتراحات';
      qBtn.addEventListener('click', () => {
        if (kind === 'spotify') suggestSpotifyItem(item, item.defaultTitle);
        else suggestYouTubeTrack(item);
      });
      actions.appendChild(qBtn);

      const playBtn = document.createElement('button');
      playBtn.type = 'button';
      playBtn.className = 'btn-royal-primary btn-sm';
      playBtn.textContent = canControlCurrentPlayback()
        ? (isSoloMode() ? 'تشغيل لي' : (isPrivateMode() ? 'تشغيل للجلسة الخاصة' : 'تشغيل'))
        : 'تشغيل فردي';
      playBtn.addEventListener('click', () => {
        if (kind === 'spotify') {
          playSpotifyItem(item, item.defaultTitle, { forceSolo: !canControlCurrentPlayback() });
        } else {
          playYouTubeTrack(item, { forceSolo: !canControlCurrentPlayback() });
        }
      });
      actions.appendChild(playBtn);

      card.appendChild(actions);
      searchResultsEl.appendChild(card);
    });
  }

  function setSearchStatus(message, tone = 'info') {
    if (!searchStatusEl) return;
    searchStatusEl.textContent = message;
    searchStatusEl.classList.remove('hidden', 'is-loading', 'is-error');
    if (tone === 'loading') searchStatusEl.classList.add('is-loading');
    if (tone === 'error') searchStatusEl.classList.add('is-error');
  }

  function setSearchBusy(busy) {
    if (!btnSearchSubmit) return;
    btnSearchSubmit.disabled = busy;
    btnSearchSubmit.textContent = busy ? 'جاري البحث...' : 'بحث';
  }

  async function fetchJsonWithTimeout(url, timeoutMs = 5500) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch(url, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      return await resp.json();
    } finally {
      window.clearTimeout(timer);
    }
  }

  async function searchYouTubeClientFallback(query) {
    const invidiousHosts = [
      'https://invidious.fdn.fr',
      'https://inv.nadeko.net',
      'https://iv.datura.network',
    ];
    for (const host of invidiousHosts) {
      try {
        const items = await fetchJsonWithTimeout(
          `${host}/api/v1/search?q=${encodeURIComponent(query)}&type=video`,
          4500
        );
        if (!Array.isArray(items)) continue;
        const parsed = [];
        for (const item of items) {
          const id = typeof item?.videoId === 'string' ? item.videoId : '';
          if (!/^[A-Za-z0-9_-]{11}$/.test(id)) continue;
          const durationSec = Number(item?.lengthSeconds || 0);
          parsed.push({
            id,
            title: String(item?.title || 'أغنية يوتيوب').slice(0, 140),
            channel: String(item?.author || 'YouTube').slice(0, 80),
            durationText: durationSec > 0 ? formatClock(durationSec) : '',
            durationSec,
            thumbnail: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
          });
          if (parsed.length >= 8) break;
        }
        if (parsed.length > 0) return parsed;
      } catch {
        // try next fallback
      }
    }

    const pipedHosts = [
      'https://pipedapi.kavin.rocks',
      'https://pipedapi.adminforge.de',
    ];
    for (const host of pipedHosts) {
      try {
        const data = await fetchJsonWithTimeout(
          `${host}/search?q=${encodeURIComponent(query)}&filter=videos`,
          4500
        );
        const items = Array.isArray(data?.items) ? data.items : [];
        const parsed = [];
        for (const item of items) {
          const rawUrl = String(item?.url || '');
          const m = rawUrl.match(/[?&]v=([A-Za-z0-9_-]{11})/) || rawUrl.match(/\/([A-Za-z0-9_-]{11})$/);
          const id = m ? m[1] : '';
          if (!/^[A-Za-z0-9_-]{11}$/.test(id)) continue;
          const durationSec = Math.max(0, Number(item?.duration || 0));
          parsed.push({
            id,
            title: String(item?.title || 'أغنية يوتيوب').slice(0, 140),
            channel: String(item?.uploaderName || 'YouTube').slice(0, 80),
            durationText: durationSec > 0 ? formatClock(durationSec) : '',
            durationSec,
            thumbnail: String(item?.thumbnail || `https://i.ytimg.com/vi/${id}/mqdefault.jpg`),
          });
          if (parsed.length >= 8) break;
        }
        if (parsed.length > 0) return parsed;
      } catch {
        // try next fallback
      }
    }
    return [];
  }

  let lastSearchTriggerMs = 0;

  function triggerUnifiedSearch(fromClick = false) {
    const now = performance.now();
    if (fromClick && now - lastSearchTriggerMs < 180) return;
    lastSearchTriggerMs = now;
    runUnifiedSearch(searchInputEl?.value || '');
  }

  async function runUnifiedSearch(rawQuery) {
    const query = String(rawQuery || '').trim();
    if (!query) {
      setSearchStatus('اكتب اسم أغنية أو الصق رابط يوتيوب/سبوتيفاي للبحث.', 'error');
      searchResultsEl?.classList.add('hidden');
      searchInputEl?.focus();
      return;
    }

    // 1) هل هو رابط يوتيوب مباشر أو معرّف فيديو (11 حرفاً)؟
    const ytParsed = parseYouTubeUrl(query);
    if (ytParsed) {
      setSearchBusy(false);
      setSearchStatus('تم التعرف على رابط/معرّف يوتيوب كامل — اختر «تشغيل» أو «إضافة للاقتراحات».', 'info');
      renderSearchResults([ytParsed], { kind: 'youtube' });
      return;
    }

    // 2) هل هو رابط سبوتيفاي مباشر؟
    const spParsed = parseSpotifyUrl(query);
    if (spParsed) {
      setSearchBusy(false);
      setSearchStatus('رابط سبوتيفاي (معاينة 30 ثانية - لسبوتيفاي الكامل افتح التطبيق).', 'info');
      renderSearchResults([spParsed], { kind: 'spotify' });
      return;
    }

    // 3) بحث بالاسم في يوتيوب عبر السيرفر أولاً ثم fallback عام
    const mySeq = ++searchSeq;
    setSearchBusy(true);
    setSearchStatus(`جاري البحث... عن «${query}»`, 'loading');
    if (searchResultsEl) {
      searchResultsEl.innerHTML = '';
      searchResultsEl.classList.add('hidden');
    }

    let results = [];
    let lastError = null;

    try {
      const data = await fetchJsonWithTimeout(`/api/youtube-search?q=${encodeURIComponent(query)}`, 8500);
      if (mySeq !== searchSeq) return;
      results = Array.isArray(data?.results) ? data.results : [];
    } catch (err) {
      lastError = err;
      console.warn('[DJBooth] primary search error, trying fallback:', err);
    }

    if (mySeq !== searchSeq) return;

    if (results.length === 0) {
      try {
        const fbResults = await searchYouTubeClientFallback(query);
        if (mySeq !== searchSeq) return;
        results = fbResults;
      } catch (err) {
        lastError = lastError || err;
      }
    }

    if (mySeq !== searchSeq) return;

    try {
      if (results.length === 0) {
        if (lastError) {
          setSearchStatus('تعذّر الاتصال بخدمة البحث الآن — جرّب لصق رابط يوتيوب مباشر أو معرّف الفيديو وسَيُشغَّل فوراً.', 'error');
        } else {
          setSearchStatus('لم يتم العثور على نتائج — جرّب اسماً آخر أو الصق رابط يوتيوب مباشر.', 'error');
        }
        searchResultsEl?.classList.add('hidden');
      } else {
        setSearchStatus(`نتائج البحث (${results.length}) — اضغط «تشغيل» أو «إضافة للاقتراحات»:`, 'info');
        renderSearchResults(results, { kind: 'youtube' });
      }
    } finally {
      if (mySeq === searchSeq) setSearchBusy(false);
    }
  }

  // ==================== الملفات الصوتية المحلية (MP3/WAV) ====================
  function addLocalFiles(fileList) {
    const files = Array.from(fileList || []).filter(isAudioFile);
    if (files.length === 0) {
      showToast('اختر ملفاً صوتياً بصيغة MP3 أو WAV أو M4A.', 'warning', 2600);
      return;
    }
    const remaining = Math.max(0, MAX_LOCAL_FILES - localTracks.length);
    if (remaining <= 0) {
      showToast('وصلت للحد الأقصى للملفات المحلية (20 ملفاً).', 'warning', 2600);
      return;
    }
    let firstAddedId = '';
    files.slice(0, remaining).forEach((file) => {
      const id = `loc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const url = URL.createObjectURL(file);
      localTracks.push({ id, title: stripFileExtension(file.name), url, durationSec: 0 });
      if (!firstAddedId) firstAddedId = id;
    });
    showToast(`تمت إضافة ${Math.min(files.length, remaining)} ملف صوتي لجهازك!`, 'success', 2200);
    if (firstAddedId && (!isSoloMode() || soloState.source !== 'local')) {
      playLocalTrack(firstAddedId);
    } else {
      renderLocalList();
    }
  }

  function playLocalTrack(localId, { recordHistory = true } = {}) {
    const track = localTracks.find((t) => t.id === localId);
    if (!track || !localAudioEl) return;
    if (!isSoloMode()) {
      setListenMode('solo', { silent: true, skipSync: true });
    }
    if (recordHistory) pushHistoryEntry();

    soloState = {
      ...soloState,
      source: 'local',
      localId: track.id,
      youtubeId: '',
      spotifyId: '',
      isPlaying: true,
    };
    updateEngineActivity();

    if (localAudioEl.src !== track.url) {
      localAudioEl.src = track.url;
      localAudioEl.load();
    }
    syncLocalAudioVolume();
    localAudioEl.play()
      .then(() => {
        localIsPlaying = true;
        soloState.isPlaying = true;
        renderPanel();
      })
      .catch(() => {
        localIsPlaying = false;
        renderPanel();
        showToast('اضغط زر التشغيل في المشغّل الصوتي بالأسفل لبدء الملف.', 'info', 2400);
      });
    renderPanel();
  }

  function queueLocalTrack(localId) {
    const track = localTracks.find((t) => t.id === localId);
    if (!track) return;
    if (!isSoloMode()) {
      setListenMode('solo', { silent: true });
    }
    if (soloQueueItems.some((q) => q.source === 'local' && q.localId === localId)) {
      showToast('هذا الملف موجود بالفعل في قائمتك الفردية.', 'info', 2000);
      return;
    }
    soloQueueItems.push({
      id: `locq_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      source: 'local',
      localId: track.id,
      title: track.title,
      suggestedByName: 'جهازك',
      createdAt: Date.now(),
    });
    renderQueue();
    showToast(`تمت إضافة «${track.title}» لقائمتك الفردية!`, 'success', 2000);
  }

  function removeLocalTrack(localId) {
    const idx = localTracks.findIndex((t) => t.id === localId);
    if (idx === -1) return;
    const removed = localTracks[idx];
    const wasActive = isSoloMode() && soloState.source === 'local' && soloState.localId === localId;
    localTracks.splice(idx, 1);
    soloQueueItems = soloQueueItems.filter((q) => q.localId !== localId);
    try { URL.revokeObjectURL(removed.url); } catch { /* ignore */ }

    if (wasActive) {
      if (localTracks.length > 0) {
        playLocalTrack(localTracks[Math.min(idx, localTracks.length - 1)].id, { recordHistory: false });
      } else {
        setListenMode('hall', { silent: false });
      }
      return;
    }
    renderLocalList();
    renderQueue();
  }

  // ==================== مراقب الانتقال التلقائي (built-in + YouTube duration fallback) ====================
  function checkAutoAdvance() {
    if (!started) return;
    if (isSoloMode()) {
      if (soloState.source === 'builtin' && soloState.isPlaying && soloQueueItems.length > 0) {
        const track = getDjTrackById(soloState.trackId);
        const elapsedSec = (getEffectiveNowMs() - Number(soloState.startedAtMs || 0)) / 1000;
        const key = getStateKey(soloState);
        if (elapsedSec >= Math.max(4, track.loopDurationSec) && lastAutoAdvanceStateKey !== key) {
          lastAutoAdvanceStateKey = key;
          advanceFromQueue({ fromAutoEnd: true });
        }
      }
      return;
    }

    if (isPrivateMode()) {
      if (!canControlPrivate() || !privateState.isPlaying || privateQueueItems.length === 0) return;
      const elapsedSec = (getEffectiveNowMs() - Number(privateState.startedAtMs || 0)) / 1000;
      const key = getStateKey(privateState);
      if (privateState.source === 'builtin') {
        const track = getDjTrackById(privateState.trackId);
        if (elapsedSec >= Math.max(4, Number(track.loopDurationSec || 14)) && lastAutoAdvanceStateKey !== key) {
          lastAutoAdvanceStateKey = key;
          advanceFromQueue({ fromAutoEnd: true });
        }
      } else if (privateState.source === 'youtube' && privateState.durationSec > 10) {
        if (elapsedSec >= privateState.durationSec + 3 && lastAutoAdvanceStateKey !== key) {
          lastAutoAdvanceStateKey = key;
          advanceFromQueue({ fromAutoEnd: true });
        }
      }
      return;
    }

    if (!canControlHall() || !djState.isPlaying || queueItems.length === 0) return;

    const elapsedSec = (getEffectiveNowMs() - Number(djState.startedAtMs || 0)) / 1000;
    const key = getStateKey(djState);

    if (djState.source === 'builtin') {
      const track = getDjTrackById(djState.trackId);
      if (elapsedSec >= Math.max(4, Number(track.loopDurationSec || 14)) && lastAutoAdvanceStateKey !== key) {
        lastAutoAdvanceStateKey = key;
        advanceFromQueue({ fromAutoEnd: true });
      }
    } else if (djState.source === 'youtube' && djState.durationSec > 10) {
      // احتياطي تلقائي في حال لم يصل حدث postMessage بسبب حظر المتصفح أو إغلاق الإطار
      if (elapsedSec >= djState.durationSec + 3 && lastAutoAdvanceStateKey !== key) {
        lastAutoAdvanceStateKey = key;
        advanceFromQueue({ fromAutoEnd: true });
      }
    }
  }

  function start() {
    if (started) {
      renderPanel();
      return;
    }
    started = true;
    window.addEventListener('message', handleWindowMessage);

    if (!autoAdvanceWatcherId) {
      autoAdvanceWatcherId = window.setInterval(checkAutoAdvance, 900);
    }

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

      const { user } = getUserState();
      if (user?.uid) {
        rtdbInvitesRef = ref(fbInfo.rtdb, `listeningInvites/${user.uid}`);
        rtdbInvitesHandler = (snap) => {
          const val = snap?.val?.();
          if (!val || typeof val !== 'object') return;
          Object.entries(val).forEach(([inviteId, payload]) => {
            handleIncomingInviteSignal(inviteId, payload);
          });
        };
        onValue(rtdbInvitesRef, rtdbInvitesHandler, () => {
          // ignore softly if rules not yet republished
        });
      }
    } else if (isOfflineOrMockMode()) {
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
          bcPrivateChannel = new BroadcastChannel('asmaa_dj_private_v1');
          bcPrivateChannel.onmessage = (e) => {
            const msg = e?.data;
            const { user } = getUserState();
            if (msg?.type === 'listening_invite' && msg.targetUid === user?.uid) {
              handleIncomingInviteSignal(msg.inviteId, msg.payload);
            } else if (msg?.type === 'private_session' && isPrivateMode() && privateSession.id === msg.sessionId) {
              applyRemotePrivateSession(msg.sessionId, msg.payload);
            }
          };
        }
      } catch { /* ignore */ }
    }

    switchTab(activeTab);
    updateEngineActivity();
    renderPanel();
  }

  function stop() {
    started = false;
    userListenOutside = false;
    window.removeEventListener('message', handleWindowMessage);
    if (progressTimerId) {
      clearInterval(progressTimerId);
      progressTimerId = 0;
    }
    if (autoAdvanceWatcherId) {
      clearInterval(autoAdvanceWatcherId);
      autoAdvanceWatcherId = 0;
    }
    const fbInfo = getFirebaseInternals();
    if (rtdbStateRef && rtdbStateHandler) {
      try { fbInfo.modules?.rtdbMod?.off?.(rtdbStateRef, 'value', rtdbStateHandler); } catch { /* ignore */ }
    }
    if (rtdbQueueRef && rtdbQueueHandler) {
      try { fbInfo.modules?.rtdbMod?.off?.(rtdbQueueRef, 'value', rtdbQueueHandler); } catch { /* ignore */ }
    }
    if (rtdbInvitesRef && rtdbInvitesHandler) {
      try { fbInfo.modules?.rtdbMod?.off?.(rtdbInvitesRef, 'value', rtdbInvitesHandler); } catch { /* ignore */ }
    }
    unbindPrivateSessionListener();
    pendingIncomingInvite = null;
    invitePanelOpen = false;
    hudJamOpen = false;
    renderIncomingInviteBanner();
    friendsJamPopoverEl?.classList.add('hidden');
    if (djDialogueModalEl && !djDialogueModalEl.classList.contains('hidden')) {
      closeModal('dj-dialogue-modal');
    }
    if (isPrivateMode()) {
      privateSession = null;
      privateQueueItems = [];
      listenMode = 'hall';
      emitListeningState();
    }
    rtdbStateRef = null;
    rtdbStateHandler = null;
    rtdbQueueRef = null;
    rtdbQueueHandler = null;
    rtdbInvitesRef = null;
    rtdbInvitesHandler = null;
    if (bcChannel) {
      try { bcChannel.close(); } catch { /* ignore */ }
      bcChannel = null;
    }
    if (bcPrivateChannel) {
      try { bcPrivateChannel.close(); } catch { /* ignore */ }
      bcPrivateChannel = null;
    }
    engine.setActive(false);
    if (ytIframeEl) ytIframeEl.src = 'about:blank';
    if (spotifyIframeEl) spotifyIframeEl.src = 'about:blank';
    if (floatIframeEl) floatIframeEl.src = 'about:blank';
    activeYtIframeUrl = '';
    activeYtVideoId = '';
    activeSpotifyIframeUrl = '';
    activeFloatIframeUrl = '';
    activeFloatMediaKey = '';
    syncHudButton();
  }

  // ==================== ربط أحداث الواجهة ====================
  btnHudDj?.addEventListener('click', () => open());
  btnHudSpotify?.addEventListener('click', () => open('spotify'));
  btnHudFriendsJam?.addEventListener('click', () => {
    hudJamOpen = !hudJamOpen;
    friendsJamPopoverEl?.classList.toggle('hidden', !hudJamOpen);
    if (hudJamOpen) refreshOnlineFriends();
    syncHudButton();
  });
  btnFriendsJamClose?.addEventListener('click', () => {
    hudJamOpen = false;
    friendsJamPopoverEl?.classList.add('hidden');
    syncHudButton();
  });

  btnModeHall?.addEventListener('click', () => setListenMode('hall'));
  btnModeSolo?.addEventListener('click', () => setListenMode('solo'));
  btnReturnHall?.addEventListener('click', () => setListenMode('hall'));
  btnSwitchSoloHint?.addEventListener('click', () => setListenMode('solo'));
  btnExitLocal?.addEventListener('click', () => setListenMode('hall'));

  // Private Shared Listening Session Controls
  btnInviteFriend?.addEventListener('click', () => {
    invitePanelOpen = !invitePanelOpen;
    invitePanelEl?.classList.toggle('hidden', !invitePanelOpen);
    if (invitePanelOpen) refreshOnlineFriends();
  });
  btnPrivateInvite?.addEventListener('click', () => {
    invitePanelOpen = !invitePanelOpen;
    invitePanelEl?.classList.toggle('hidden', !invitePanelOpen);
    if (invitePanelOpen) refreshOnlineFriends();
  });
  btnInviteClose?.addEventListener('click', () => {
    invitePanelOpen = false;
    invitePanelEl?.classList.add('hidden');
  });
  btnLeavePrivate?.addEventListener('click', () => leavePrivateSession({ targetMode: 'hall' }));
  privateAllowAllChk?.addEventListener('change', (e) => {
    togglePrivateAllowAllControl(Boolean(e.target?.checked));
  });
  btnIncomingAccept?.addEventListener('click', () => acceptIncomingInvite());
  btnIncomingReject?.addEventListener('click', () => rejectIncomingInvite());

  Object.entries(tabBtns).forEach(([key, btn]) => {
    btn?.addEventListener('click', () => switchTab(key));
  });

  // Search form (submit + direct button click + Enter keydown with duplicate guard)
  searchFormEl?.addEventListener('submit', (e) => {
    e.preventDefault();
    triggerUnifiedSearch(false);
  });
  btnSearchSubmit?.addEventListener('click', (e) => {
    e.preventDefault();
    triggerUnifiedSearch(true);
  });
  searchInputEl?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      triggerUnifiedSearch(false);
    }
  });
  searchInputEl?.addEventListener('input', () => {
    btnSearchClear?.classList.toggle('hidden', !String(searchInputEl?.value || '').trim());
  });
  btnSearchClear?.addEventListener('click', () => {
    if (searchInputEl) searchInputEl.value = '';
    btnSearchClear.classList.add('hidden');
    setSearchBusy(false);
    clearSearchResults();
  });

  // DJ Player Dialogue Actions
  function syncDialogueNowPlaying() {
    if (!djDialogueNowEl) return;
    const title = getActiveTrackTitle() || 'عيد ميلاد ملكي';
    const active = getActivePlayback();
    djDialogueNowEl.textContent = active.isPlaying ? `♪ الآن: ${title}` : `⏸ متوقفة: ${title}`;
  }

  function openDialogue() {
    syncDialogueNowPlaying();
    djDialogueNoticeEl?.classList.add('hidden');
    if (djDialogueNoticeTextEl) djDialogueNoticeTextEl.textContent = '';
    openModal('dj-dialogue-modal');
  }

  function closeDialogue() {
    djDialogueNoticeEl?.classList.add('hidden');
    closeModal('dj-dialogue-modal');
  }

  btnDialogueChange?.addEventListener('click', () => {
    closeDialogue();
    open();
  });

  btnDialogueNext?.addEventListener('click', () => {
    if (canControlCurrentPlayback()) {
      skipTrack(1);
      syncDialogueNowPlaying();
      djDialogueNoticeEl?.classList.add('hidden');
      showToast('تم الانتقال إلى الأغنية التالية!', 'success', 2000);
      return;
    }
    if (djDialogueNoticeTextEl) {
      djDialogueNoticeTextEl.textContent =
        'التخطي في بث القاعة خاص بالمضيفة أسماء والمشرف فقط — يمكنك التبديل إلى «استماع فردي» للتخطي بحرية دون التأثير على القاعة.';
    }
    djDialogueNoticeEl?.classList.remove('hidden');
    showToast('تخطي بث القاعة خاص بالمضيفة فقط — جرّب الاستماع الفردي.', 'info', 2600);
  });

  btnDialogueSolo?.addEventListener('click', () => {
    setListenMode('solo', { silent: true });
    skipTrack(1);
    syncDialogueNowPlaying();
    djDialogueNoticeEl?.classList.add('hidden');
    showToast('تم التبديل إلى «استماع فردي» وتشغيل الأغنية التالية لك!', 'success', 2600);
  });

  btnDialogueClose?.addEventListener('click', () => {
    closeDialogue();
  });

  btnPrev?.addEventListener('click', () => skipTrack(-1));
  btnPlayPause?.addEventListener('click', () => playPauseToggle());
  btnNext?.addEventListener('click', () => skipTrack(1));
  btnLocalNext?.addEventListener('click', () => handleCurrentTrackEnded({ reason: 'skip' }));

  // مستمعو تحميل إطارات يوتيوب لتفعيل كشف نهاية الأغنية والأخطاء ومزامنة الصوت تلقائياً
  ytIframeEl?.addEventListener('load', () => {
    if (activeYtIframeUrl) {
      registerYouTubeListener(ytIframeEl);
      syncYouTubeVolume();
      syncYouTubePlayState();
    }
  });
  floatIframeEl?.addEventListener('load', () => {
    if (activeFloatIframeUrl.includes('youtube.com')) {
      registerYouTubeListener(floatIframeEl);
      syncYouTubeVolume();
      syncYouTubePlayState();
    }
  });

  // التثبيت والتصغير
  function pinActivePlayer() {
    const active = getActivePlayback();
    if (active.source !== 'youtube' && active.source !== 'spotify') return;
    mediaPinned = true;
    floatMinimized = false;
    closeModal('dj-booth-modal');
    modalOpen = false;
    updateEmbeddedPlayers();
    showToast('تم تثبيت المشغّل أثناء التجول في القصر!', 'success', 2200);
  }
  btnPinYoutube?.addEventListener('click', pinActivePlayer);
  btnPinSpotify?.addEventListener('click', pinActivePlayer);
  btnFloatMinimize?.addEventListener('click', () => {
    floatMinimized = !floatMinimized;
    updateEmbeddedPlayers();
  });
  btnFloatExpand?.addEventListener('click', () => open());
  btnFloatClose?.addEventListener('click', () => {
    mediaPinned = false;
    floatMinimized = false;
    updateEmbeddedPlayers();
  });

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

  // الملفات المحلية
  btnUploadLocal?.addEventListener('click', () => localFileInput?.click());
  localFileInput?.addEventListener('change', (e) => {
    const files = e.target?.files;
    if (files && files.length > 0) addLocalFiles(files);
    e.target.value = '';
  });

  if (localAudioEl) {
    localAudioEl.addEventListener('loadedmetadata', () => {
      const active = getActiveLocalTrack();
      if (active && Number.isFinite(localAudioEl.duration) && localAudioEl.duration > 0) {
        active.durationSec = localAudioEl.duration;
        renderLocalList();
        renderProgress();
      }
    });
    localAudioEl.addEventListener('play', () => {
      localIsPlaying = true;
      if (isSoloMode()) soloState.isPlaying = true;
      renderPanel();
    });
    localAudioEl.addEventListener('pause', () => {
      localIsPlaying = false;
      if (isSoloMode() && soloState.source === 'local') soloState.isPlaying = false;
      renderPanel();
    });
    localAudioEl.addEventListener('ended', () => {
      localIsPlaying = false;
      handleCurrentTrackEnded({ reason: 'local_ended' });
    });
    localAudioEl.addEventListener('error', () => {
      localIsPlaying = false;
      showToast('تعذّر قراءة هذا الملف الصوتي — جرّب ملف MP3 أو WAV آخر.', 'error', 2600);
    });
  }

  // تبويب سبوتيفاي الثانوي
  function readSpotifyForm() {
    spotifyErrorEl?.classList.add('hidden');
    const parsed = parseSpotifyUrl(spotifyUrlInput?.value || '');
    if (!parsed) {
      if (spotifyErrorEl) {
        spotifyErrorEl.textContent = 'الرجاء لصق رابط سبوتيفاي صحيح (https://open.spotify.com/track/...).';
        spotifyErrorEl.classList.remove('hidden');
      }
      return null;
    }
    return { parsed, customTitle: String(spotifyTitleInput?.value || '').trim().slice(0, 80) };
  }

  btnSpotifyPlay?.addEventListener('click', () => {
    const res = readSpotifyForm();
    if (!res) return;
    playSpotifyItem(res.parsed, res.customTitle, { forceSolo: !canControlCurrentPlayback() });
    if (spotifyUrlInput) spotifyUrlInput.value = '';
    if (spotifyTitleInput) spotifyTitleInput.value = '';
  });

  btnSpotifyQueue?.addEventListener('click', () => {
    const res = readSpotifyForm();
    if (!res) return;
    suggestSpotifyItem(res.parsed, res.customTitle);
    if (spotifyUrlInput) spotifyUrlInput.value = '';
    if (spotifyTitleInput) spotifyTitleInput.value = '';
  });

  spotifyUrlInput?.addEventListener('input', () => spotifyErrorEl?.classList.add('hidden'));

  function open(initialTab = '') {
    userListenOutside = true;
    modalOpen = true;
    if (initialTab && tabPanels[initialTab]) switchTab(initialTab);
    updateEngineActivity();
    openModal('dj-booth-modal');
    renderPanel();
    if (!progressTimerId) {
      progressTimerId = window.setInterval(renderProgress, 260);
    }
  }

  function onModalClosed() {
    modalOpen = false;
    if (progressTimerId) {
      clearInterval(progressTimerId);
      progressTimerId = 0;
    }
    updateEmbeddedPlayers();
  }

  return {
    start,
    stop,
    open,
    openDialogue,
    closeDialogue,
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
    refreshOnlineFriends,
    getVisualSnapshot() {
      const active = getActivePlayback();
      if (active.source === 'local') {
        const pulse = localIsPlaying ? (0.45 + 0.45 * Math.abs(Math.sin(performance.now() * 0.006))) : 0;
        return {
          isPlaying: localIsPlaying,
          trackTitle: getActiveLocalTrack()?.title || 'ملف محلي',
          bpm: 120,
          accentColor: '#2c8a72',
          beatEnergy: pulse,
        };
      }
      if (active.source === 'youtube' && active.youtubeId) {
        const pulse = active.isPlaying ? (0.4 + 0.42 * Math.abs(Math.sin(performance.now() * 0.0052))) : 0;
        return {
          isPlaying: Boolean(active.isPlaying),
          trackTitle: active.youtubeTitle || 'يوتيوب',
          bpm: 120,
          accentColor: '#d92d20',
          beatEnergy: pulse,
        };
      }
      if (active.source === 'spotify' && active.spotifyId) {
        const pulse = active.isPlaying ? (0.35 + 0.4 * Math.abs(Math.sin(performance.now() * 0.0048))) : 0;
        return {
          isPlaying: Boolean(active.isPlaying),
          trackTitle: active.spotifyTitle || 'سبوتيفاي',
          bpm: 118,
          accentColor: '#1db954',
          beatEnergy: pulse,
        };
      }
      const track = getDjTrackById(active.trackId);
      return {
        isPlaying: Boolean(active.isPlaying),
        trackTitle: track.title,
        bpm: track.bpm,
        accentColor: track.accentColor,
        beatEnergy: engine.getBeatEnergy(),
      };
    },
    dispose() {
      stop();
      if (localAudioEl) {
        try { localAudioEl.pause(); localAudioEl.removeAttribute('src'); localAudioEl.load(); } catch { /* ignore */ }
      }
      localTracks.forEach((t) => {
        try { URL.revokeObjectURL(t.url); } catch { /* ignore */ }
      });
      localTracks = [];
      unsubDuck();
      engine.dispose();
    },
  };
}
