/**
 * عالم أسماء — رحلة الـ 19
 * js/main.js — نقطة التشغيل، محرك Three.js المشرق والملكي، بهو الأبواب السبعة، غرفة الزائر،
 * وممر الأصحاب بالشعلة (المراحل 1–4)
 */

import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';
import { RoomEnvironment } from 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/environments/RoomEnvironment.js';
import {
  createMicBlowDetector,
  createVoiceRecorder,
  pauseBgMusicForVoice,
  playBirthdayFanfare,
  playCandleLitChime,
  playChime,
  playDoorOpenShimmer,
  resumeBgMusicAfterVoice,
  setMusicVolume,
  setMuted,
  startHallMusic,
  stopHallMusic,
  unlockAudioOnFirstGesture,
  validateAudioFile,
} from './audio.js';
import { createHumanAvatar } from './avatar.js';
import { HASHEM_BIG_MESSAGE } from './config.js';
import { createPlayerControls } from './controls.js';
import {
  getCelebrationState,
  getUserProfile,
  getVisitedRooms,
  getVisitorRoom,
  initBackend,
  listRoomsByYear,
  markRoomVisited,
  onAuthChanged,
  saveCandlesBlownState,
  saveUserProfile,
  saveVisitorRoomLetter,
  saveVisitorRoomPhoto,
  saveVisitorRoomVoice,
  subscribeMemoryWall,
  syncServerTime,
} from './firebase.js';
import {
  allCandlesLit,
  getEffectiveNowMs,
  getMemoryWingDoors,
  getRemainingCandlesCount,
  getState,
  isHallUnlocked,
  setState,
  subscribe,
  tickClock,
} from './state.js';
import { createPalaceTextures } from './textures.js';
import {
  initUI,
  prepareOnboardingForUser,
  renderCandlesListModal,
  renderUI,
  setRoomButtonMode,
  setTorchButtonState,
  setTorchPowerButtonState,
  showToast,
  updateCandlesCounter,
  updateInteractPrompt,
  updateRoomChecklist,
} from './ui.js';
import { createChatManager } from './chat.js';
import { createDjBoothController } from './djBooth.js';
import { createLudoController } from './ludo.js';
import { createMemoryWallController } from './memoryWall.js';
import { createMultiplayerManager } from './multiplayer.js';
import { createVoiceChatManager } from './voiceChat.js';
import { createCorridorZone } from './zones/corridor.js';
import { createCelebrationHallZone } from './zones/hall.js';
import { createLobbyZone } from './zones/lobby.js';
import { createVisitorRoomZone } from './zones/visitorRoom.js';

const ACTIVE_ROOM_YEAR = 2027;

// متغيرات معادة الاستخدام لتفادي GC داخل حلقة الرسم
const _loginCamTarget = new THREE.Vector3();
const _loginLookAt = new THREE.Vector3(0, 2.5, -5.5);
const _climaxCamTarget = new THREE.Vector3();
const _climaxLookAt = new THREE.Vector3();

let appEngine = null;
let clockIntervalId = null;

function setBootProgress(pct, label) {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  const bar = document.getElementById('boot-loader-bar');
  const txt = document.getElementById('boot-loader-pct');
  const lbl = document.getElementById('boot-loader-label');
  if (bar) bar.style.width = `${clamped}%`;
  if (txt) txt.textContent = `${clamped}%`;
  if (lbl && label) lbl.textContent = label;
}

function hideBootLoader() {
  const el = document.getElementById('boot-loader');
  if (!el) return;
  setBootProgress(100, 'أصبح القصر جاهزاً.');
  el.classList.add('is-done');
  window.setTimeout(() => el.classList.add('hidden'), 240);
}

function showErrorBoundary(message) {
  hideBootLoader();
  const wrap = document.getElementById('webgl-error-boundary');
  const msgEl = document.getElementById('error-boundary-msg');
  if (msgEl && message) msgEl.textContent = message;
  if (wrap) wrap.classList.remove('hidden');
}

function hideErrorBoundary() {
  const wrap = document.getElementById('webgl-error-boundary');
  if (wrap) wrap.classList.add('hidden');
}

/**
 * كشف WebGL البرمجي (SwiftShader / llvmpipe) من اسم المعالج الرسومي فقط
 */
function detectSoftwareGl() {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function formatTimerMMSS(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

/**
 * تهيئة مشهد القصر الملكي ثلاثي الأبعاد بالكامل (المراحل 2 و3 و4)
 */
function createPalaceEngine(container) {
  const isSoftwareGl = detectSoftwareGl();

  const isTouchMobile =
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '') ||
    window.innerWidth < 768;
  const deviceMem = Number(navigator.deviceMemory || 0);
  const cpuCores = Number(navigator.hardwareConcurrency || 0);
  const isLowEnd =
    isSoftwareGl ||
    (deviceMem > 0 && deviceMem <= 4) ||
    (cpuCores > 0 && cpuCores <= 4 && isTouchMobile);

  let powerMode = isLowEnd ? 'eco' : isTouchMobile ? 'balanced' : 'balanced';
  let autoDowngradedNoticeSent = false;
  const POWER_MODE_LABELS = {
    high: 'الأداء: أداء عالي',
    balanced: 'الأداء: متوازن',
    eco: 'الأداء: اقتصادي',
  };
  const getPowerMaxDpr = () => {
    if (isSoftwareGl) return 1;
    if (powerMode === 'eco') return 0.85;
    if (powerMode === 'high') return isTouchMobile ? 1.35 : 1.6;
    return isTouchMobile ? 1.15 : 1.35;
  };
  const maxDpr = getPowerMaxDpr();
  const minAdaptiveDpr = isSoftwareGl ? 1 : 0.72;
  let currentDpr = Math.min(window.devicePixelRatio || 1, maxDpr);

  setBootProgress(18, 'جارٍ تهيئة محرك العرض ثلاثي الأبعاد...');

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl && !isTouchMobile && !isLowEnd,
    stencil: false,
    powerPreference: powerMode === 'eco' ? 'low-power' : 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.28;
  renderer.setPixelRatio(currentDpr);
  renderer.setSize(
    container.clientWidth || window.innerWidth,
    Math.max(1, container.clientHeight || window.innerHeight)
  );
  // تعطيل الظلال الديناميكية الثقيلة على الهواتف والأجهزة الضعيفة (الظلال التلامسية الناعمة مفعّلة دائماً)
  const useShadows = !isSoftwareGl && !isTouchMobile && !isLowEnd && powerMode !== 'eco';
  renderer.shadowMap.enabled = useShadows;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  container.appendChild(renderer.domElement);

  const onContextLost = (e) => {
    e.preventDefault();
    showErrorBoundary(
      'توقف محرك الرسوميات مؤقتاً بسبب ضغط الذاكرة على الجهاز. اضغط إعادة المحاولة لاستئناف المشهد.'
    );
  };
  const onContextRestored = () => {
    hideErrorBoundary();
  };
  renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);
  renderer.domElement.addEventListener('webglcontextrestored', onContextRestored, false);

  const scene = new THREE.Scene();
  const warmBg = new THREE.Color(0xf6ecd8);
  const corridorBg = new THREE.Color(0x3b2618);
  scene.background = warmBg.clone();
  scene.fog = new THREE.FogExp2(0xf6ecd8, 0.015);

  // انعكاسات الاستوديو للذهب والرخام المصقول
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmremGenerator.dispose();

  const camera = new THREE.PerspectiveCamera(
    52,
    (container.clientWidth || window.innerWidth) /
      Math.max(1, container.clientHeight || window.innerHeight),
    0.1,
    120
  );
  camera.position.set(0, 4.4, 9.8);
  camera.lookAt(_loginLookAt);

  // إضاءة القصر الدافئة والمشرقة المتوازنة (تتعدل بنعومة بين البهو والممر)
  const hemiLight = new THREE.HemisphereLight(0xfffcf2, 0xd8bd92, 1.48);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xffefd0, 1.65);
  keyLight.position.set(7.5, 13.5, 9.5);
  keyLight.castShadow = useShadows;
  keyLight.shadow.mapSize.set(512, 512);
  keyLight.shadow.camera.near = 2;
  keyLight.shadow.camera.far = 36;
  keyLight.shadow.camera.left = -14;
  keyLight.shadow.camera.right = 14;
  keyLight.shadow.camera.top = 14;
  keyLight.shadow.camera.bottom = -14;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.025;
  scene.add(keyLight);

  setBootProgress(42, 'جارٍ إعداد الرخام والخامات...');

  // الخامات الإجرائية PBR
  const maxAniso = isLowEnd
    ? 1
    : isTouchMobile
      ? Math.min(2, renderer.capabilities.getMaxAnisotropy())
      : Math.min(4, renderer.capabilities.getMaxAnisotropy());
  const textures = createPalaceTextures(maxAniso);

  setBootProgress(66, 'جارٍ بناء بهو الأبواب السبعة...');

  // بناء بهو الأبواب السبعة ثلاثي الأبعاد
  const lobby = createLobbyZone(textures);
  scene.add(lobby.root);

  const btnPowerMode = document.getElementById('btn-power-mode');
  const labelPowerMode = document.getElementById('label-power-mode');

  function applyPowerMode(nextMode, { notify = false } = {}) {
    powerMode = nextMode === 'high' || nextMode === 'eco' ? nextMode : 'balanced';
    const nextCap = getPowerMaxDpr();
    currentDpr = Math.min(window.devicePixelRatio || 1, nextCap);
    renderer.setPixelRatio(currentDpr);
    const shadowsAllowed =
      !isSoftwareGl &&
      powerMode !== 'eco' &&
      (powerMode === 'high' || !isTouchMobile);
    renderer.shadowMap.enabled = shadowsAllowed;
    keyLight.castShadow = shadowsAllowed;
    if (labelPowerMode) {
      labelPowerMode.textContent = POWER_MODE_LABELS[powerMode];
    }
    if (notify) {
      showToast(`تم ضبط وضع العرض: ${POWER_MODE_LABELS[powerMode]}.`, 'info', 2200);
    }
  }

  const onPowerModeClick = () => {
    const order = ['high', 'balanced', 'eco'];
    const idx = order.indexOf(powerMode);
    applyPowerMode(order[(idx + 1) % order.length], { notify: true });
  };
  btnPowerMode?.addEventListener('click', onPowerModeClick);
  applyPowerMode(powerMode, { notify: false });

  // حالة المناطق الديناميكية (نعرض منطقة واحدة فقط لتفادي ثقل الموبايل)
  let activeZoneName = 'lobby'; // 'lobby' | 'visitorRoom' | 'corridor' | 'friendRoom' | 'hall'
  let visitorRoom = null;
  let visitorRoomOwnerUid = '';
  let currentRoomData = null;

  // حالة قاعة الاحتفال والأونلاين اللحظي (المرحلة 6)
  let hallZone = null;
  let ludoFocusActive = false;
  let memoryWallItems = [];
  let unsubscribeMemoryWall = null;
  let memoryWallAuthUid = '';
  let memoryWallPermWarned = false;
  const _ludoCamTarget = new THREE.Vector3(4.9, 4.9, 5.2);
  const _ludoLookAt = new THREE.Vector3(4.9, 0.9, 1.6);
  const memoryWallModal = document.getElementById('memory-wall-modal');
  const memoryWallController = createMemoryWallController({
    year: ACTIVE_ROOM_YEAR,
    getUserState: () => {
      const st = getState();
      return { user: st.user, profile: st.profile };
    },
    openModal: (id) => openModal(id),
    closeModal: (id) => closeModal(id),
    showToast,
  });
  let multiplayer = null;
  const djBoothModal = document.getElementById('dj-booth-modal');
  const djDialogueModal = document.getElementById('dj-dialogue-modal');
  const djBoothController = createDjBoothController({
    getEffectiveNowMs,
    getUserState: () => {
      const st = getState();
      return { user: st.user, profile: st.profile };
    },
    getOnlinePlayers: () => multiplayer?.getOnlinePlayers?.() || [],
    onListeningStateChange: (info) => {
      multiplayer?.setListeningInfo?.(info);
    },
    onVolumeSync: ({ muted, volume }) => {
      setState({ isMuted: Boolean(muted), musicVolume: Number(volume) });
    },
    openModal: (id) => openModal(id),
    closeModal: (id) => closeModal(id),
    showToast,
  });

  function stopMemoryWallSync() {
    if (typeof unsubscribeMemoryWall === 'function') {
      unsubscribeMemoryWall();
      unsubscribeMemoryWall = null;
    }
    memoryWallAuthUid = '';
    memoryWallItems = [];
    memoryWallController.setMemories([]);
    hallZone?.updateMemoryWall([]);
  }

  function startMemoryWallSync(uid) {
    if (!uid || (unsubscribeMemoryWall && memoryWallAuthUid === uid)) return;
    stopMemoryWallSync();
    memoryWallAuthUid = uid;
    unsubscribeMemoryWall = subscribeMemoryWall(
      ACTIVE_ROOM_YEAR,
      (items) => {
        memoryWallItems = Array.isArray(items) ? items : [];
        memoryWallController.setMemories(memoryWallItems);
        hallZone?.updateMemoryWall(memoryWallItems);
      },
      (err) => {
        if (!memoryWallPermWarned && err?.code === 'permission-denied') {
          memoryWallPermWarned = true;
          showToast(
            'حائط الذكريات يحتاج تحديث قواعد Firestore (firestore.rules) في Firebase Console.',
            'warning',
            5000
          );
        }
      }
    );
  }

  // النقر المباشر على بطاقة ثلاثية الأبعاد أو إطار حائط الذكريات داخل قاعة الاحتفال
  const _mwRaycaster = new THREE.Raycaster();
  const _mwPointerNdc = new THREE.Vector2();
  let _mwDownX = 0;
  let _mwDownY = 0;
  let _mwDownTime = 0;
  const onCanvasPointerDownForWall = (e) => {
    _mwDownX = e.clientX;
    _mwDownY = e.clientY;
    _mwDownTime = performance.now();
  };
  const onCanvasPointerUpForWall = (e) => {
    if (activeZoneName !== 'hall' || !hallZone || activeModalId || ludoFocusActive) return;
    const dx = e.clientX - _mwDownX;
    const dy = e.clientY - _mwDownY;
    if (dx * dx + dy * dy > 36) return;
    if (performance.now() - _mwDownTime > 420) return;
    const rect = renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    _mwPointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    _mwPointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    _mwRaycaster.setFromCamera(_mwPointerNdc, camera);
    const mwTargets = hallZone.getMemoryWallClickables?.() || [];
    const djTargets = hallZone.getDjBoothClickables?.() || [];
    const targets = [...mwTargets, ...djTargets];
    if (!targets.length) return;
    const hits = _mwRaycaster.intersectObjects(targets, false);
    if (!hits.length) return;
    const hitData = hits[0].object?.userData || {};
    if (hitData.djBooth) {
      djBoothController.openDialogue();
    } else if (hitData.memoryId) {
      memoryWallController.open({ memoryId: hitData.memoryId });
    } else {
      memoryWallController.open({ tab: 'board' });
    }
  };
  renderer.domElement.addEventListener('pointerdown', onCanvasPointerDownForWall, { passive: true });
  renderer.domElement.addEventListener('pointerup', onCanvasPointerUpForWall, { passive: true });

  // عناصر الميكروفون، قائمة الحركات، ودعوة الرقصة الجماعية
  const btnMicToggle = document.getElementById('btn-mic-toggle');
  const iconMicOn = document.getElementById('icon-mic-on');
  const iconMicOff = document.getElementById('icon-mic-off');
  const labelMicToggle = document.getElementById('label-mic-toggle');
  const btnEmotesToggle = document.getElementById('btn-emotes-toggle');
  const emotesMenu = document.getElementById('emotes-menu');
  const emoteButtons = Array.from(document.querySelectorAll('[data-emote]'));
  const groupDanceBanner = document.getElementById('group-dance-banner');
  const groupDanceBannerTitle = document.getElementById('group-dance-banner-title');
  const btnJoinGroupDance = document.getElementById('btn-join-group-dance');
  const btnDismissGroupDance = document.getElementById('btn-dismiss-group-dance');
  let groupDanceBannerTimer = 0;

  function setEmotesMenuOpen(open) {
    if (!emotesMenu || !btnEmotesToggle) return;
    emotesMenu.classList.toggle('hidden', !open);
    btnEmotesToggle.setAttribute('aria-expanded', String(open));
  }

  function updateMicButtonUI({ enabled = false, speaking = false } = {}) {
    if (!btnMicToggle) return;
    btnMicToggle.classList.toggle('is-muted', !enabled);
    btnMicToggle.classList.toggle('is-unmuted', enabled && !speaking);
    btnMicToggle.classList.toggle('is-speaking', enabled && speaking);
    btnMicToggle.setAttribute('aria-pressed', String(enabled));
    iconMicOn?.classList.toggle('hidden', !enabled);
    iconMicOff?.classList.toggle('hidden', enabled);
    if (labelMicToggle) {
      labelMicToggle.textContent = !enabled
        ? 'المايك: مكتوم'
        : speaking
          ? 'تتحدث الآن...'
          : 'المايك: مفتوح';
    }
    btnMicToggle.title = !enabled
      ? 'المايك: مكتوم — اضغط للتحدث'
      : speaking
        ? 'الميكروفون يلتقط صوتك الآن'
        : 'المايك: مفتوح — اضغط للكتم';
  }

  function hideGroupDanceBanner() {
    if (groupDanceBannerTimer) {
      clearTimeout(groupDanceBannerTimer);
      groupDanceBannerTimer = 0;
    }
    groupDanceBanner?.classList.add('hidden');
  }

  function showGroupDanceBanner(invite) {
    if (!groupDanceBanner || !invite) return;
    if (groupDanceBannerTitle) {
      groupDanceBannerTitle.textContent = `دعاك ${invite.senderName} لرقصة جماعية!`;
    }
    groupDanceBanner.classList.remove('hidden');
    if (groupDanceBannerTimer) clearTimeout(groupDanceBannerTimer);
    groupDanceBannerTimer = window.setTimeout(hideGroupDanceBanner, 18000);
  }

  function syncActiveEmoteUI(currentPose) {
    for (const btn of emoteButtons) {
      btn.classList.toggle('is-active', btn.dataset.emote === currentPose);
    }
  }

  const voiceChat = createVoiceChatManager({
    onMicStateChange: (info) => {
      updateMicButtonUI(info);
    },
    onSpeakingChange: (speaking) => {
      playerAvatar?.setSpeaking(speaking);
    },
    onError: (msg) => {
      showToast(msg, 'error', 4200);
    },
  });

  btnMicToggle?.addEventListener('click', async () => {
    const res = await voiceChat.toggleMic();
    if (res?.ok) {
      showToast(
        res.enabled ? 'تم فتح الميكروفون — يمكنك التحدث الآن.' : 'تم كتم الميكروفون.',
        'info',
        2000
      );
    }
  });

  btnEmotesToggle?.addEventListener('click', () => {
    const isHidden = emotesMenu?.classList.contains('hidden');
    setEmotesMenuOpen(Boolean(isHidden));
  });

  btnJoinGroupDance?.addEventListener('click', () => {
    hideGroupDanceBanner();
    triggerDanceGroup(false);
  });
  btnDismissGroupDance?.addEventListener('click', hideGroupDanceBanner);

  multiplayer = createMultiplayerManager({
    scene,
    textures,
    onCountChange: (count) => {
      setState({ onlineCount: count });
    },
    onStatusChange: ({ mode }) => {
      setState({ multiplayerMode: mode === 'offline' ? 'offline' : 'online' });
      if (mode === 'error') {
        setState({ connectionStatus: 'error' });
      }
    },
    onError: (msg) => {
      showToast(msg, 'error', 4200);
    },
    onGroupDanceInvite: (invite) => {
      if (!invite || invite.zone !== activeZoneName) return;
      showGroupDanceBanner(invite);
      showToast(`دعاك ${invite.senderName} لرقصة جماعية!`, 'info', 3500);
    },
    onPresencePeersChange: (uids) => {
      voiceChat.syncPeers(uids);
    },
    onOnlinePlayersChange: () => {
      djBoothController.refreshOnlineFriends?.();
    },
  });
  multiplayer.setSeatsLookup((seatId) => hallZone?.getSeatById(seatId) || null);

  // حالة الدردشة والإيموجي العائمة واللودو (المرحلة 7)
  const hallChatWidget = document.getElementById('hall-chat-widget');
  const hallChatPanel = document.getElementById('hall-chat-panel');
  const hallChatMessages = document.getElementById('hall-chat-messages');
  const hallChatInput = document.getElementById('hall-chat-input');
  const btnChatToggle = document.getElementById('btn-chat-toggle');
  const btnChatClose = document.getElementById('btn-chat-close');
  const btnHallChatSend = document.getElementById('btn-hall-chat-send');
  const chatUnreadBadge = document.getElementById('chat-unread-badge');
  let unreadChatCount = 0;
  let chatInitializedVisible = false;

  function setChatExpanded(expanded) {
    if (!hallChatPanel || !btnChatToggle) return;
    hallChatPanel.classList.toggle('hidden', !expanded);
    btnChatToggle.classList.toggle('hidden', expanded);
    btnChatToggle.setAttribute('aria-expanded', String(expanded));
    btnChatClose?.setAttribute('aria-expanded', String(expanded));
    if (expanded) {
      unreadChatCount = 0;
      chatUnreadBadge?.classList.add('hidden');
      if (hallChatMessages) hallChatMessages.scrollTop = hallChatMessages.scrollHeight;
    }
  }

  function resizeChatInput() {
    if (!hallChatInput) return;
    hallChatInput.style.height = 'auto';
    const minH = window.innerHeight <= 540 ? 46 : 58;
    const nextHeight = Math.min(120, Math.max(minH, hallChatInput.scrollHeight));
    hallChatInput.style.height = `${nextHeight}px`;
  }

  function appendChatRow(msg) {
    if (!hallChatMessages) return;
    hallChatMessages.querySelector('.chat-empty-hint')?.remove();
    const st = getState();
    const isSelf = Boolean(st.user && msg.uid === st.user.uid);

    const row = document.createElement('div');
    row.className = `chat-msg-row${msg.kind === 'emoji' ? ' is-emoji' : ''}${isSelf ? ' is-self' : ''}`;

    const header = document.createElement('div');
    header.className = 'chat-msg-header';
    const dot = document.createElement('span');
    dot.className = 'chat-msg-dot';
    dot.style.backgroundColor = msg.senderColor || '#c29136';
    const nameEl = document.createElement('strong');
    nameEl.className = 'chat-msg-sender';
    nameEl.setAttribute('dir', 'auto');
    nameEl.textContent = msg.senderName || 'صديق';
    header.appendChild(dot);
    header.appendChild(nameEl);

    const textEl = document.createElement('div');
    textEl.className = 'chat-msg-text';
    textEl.setAttribute('dir', 'auto');
    textEl.textContent = msg.text;

    row.appendChild(header);
    row.appendChild(textEl);
    hallChatMessages.appendChild(row);
    while (hallChatMessages.children.length > 40) {
      hallChatMessages.firstElementChild?.remove();
    }
    hallChatMessages.scrollTop = hallChatMessages.scrollHeight;
  }

  let ludoController = null;
  const chatManager = createChatManager({
    year: ACTIVE_ROOM_YEAR,
    onError: (msg) => {
      showToast(msg, 'error', 4000);
    },
    onMessage: (msg) => {
      appendChatRow(msg);
      // إظهار فقاعة عائمة فوق شخصية اللاعب في القاعة 3D!
      const st = getState();
      if (st.user && msg.uid === st.user.uid) {
        playerAvatar?.showBubble(msg.text, 4.0);
      } else {
        multiplayer.showRemoteBubble(msg.uid, msg.text, 4.0);
      }
      // وإظهار فقاعة فوق بطاقة اللاعب في اللودو إن كانت مفتوحة!
      ludoController?.showPlayerBubble(msg.uid, msg.text);

      // عدّاد الرسائل غير المقروءة عند إغلاق درج الدردشة
      if (hallChatPanel?.classList.contains('hidden')) {
        unreadChatCount += 1;
        if (chatUnreadBadge) {
          chatUnreadBadge.textContent = String(Math.min(99, unreadChatCount));
          chatUnreadBadge.classList.remove('hidden');
        }
      }
    },
  });

  function handleSendChat(text) {
    const res = chatManager.sendMessage(text, 'text');
    if (!res.ok && res.reason) {
      showToast(res.reason, 'warning', 2000);
    }
    return res;
  }

  function handleSendEmoji(emoji) {
    const res = chatManager.sendEmoji(emoji);
    if (!res.ok && res.reason) {
      showToast(res.reason, 'warning', 1800);
    }
    return res;
  }

  ludoController = createLudoController({
    onClose: () => {
      ludoFocusActive = false;
      const st = getState();
      if (st.user && !st.needsOnboarding) {
        controls.setEnabled(true);
      }
    },
    onToast: (msg, type, ms) => showToast(msg, type, ms),
    onSendChat: handleSendChat,
    onSendEmoji: handleSendEmoji,
    onRequestSeatCheck: () => isHallUnlocked(getState()),
  });

  btnChatToggle?.addEventListener('click', () => {
    setChatExpanded(true);
    hallChatInput?.focus();
  });
  btnChatClose?.addEventListener('click', () => {
    setChatExpanded(false);
  });
  const submitHallChat = () => {
    if (!hallChatInput) return;
    const res = handleSendChat(hallChatInput.value);
    if (res?.ok) {
      hallChatInput.value = '';
      resizeChatInput();
    }
  };
  btnHallChatSend?.addEventListener('click', submitHallChat);
  hallChatInput?.addEventListener('input', resizeChatInput);
  hallChatInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitHallChat();
    }
  });
  hallChatWidget?.querySelectorAll('[data-quick-emoji]')?.forEach((btn) => {
    btn.addEventListener('click', () => handleSendEmoji(btn.dataset.quickEmoji));
  });

  function openLudoGame() {
    const st = getState();
    if (!st.user || !st.profile) return;
    if (!isHallUnlocked(st)) {
      const rem = getRemainingCandlesCount(st);
      showToast(
        rem > 0
          ? `لعبة اللودو مقفولة — يتبقى ${rem} شموع في الممر أولاً.`
          : 'انفخي شموع التورتة أولاً لفتح لعبة اللودو.',
        'warning',
        3800
      );
      return;
    }
    if (activeZoneName !== 'hall') {
      enterHall();
    }
    ludoFocusActive = true;
    controls.setEnabled(false);
    updateInteractPrompt('', false);
    ludoController?.open(st.user, st.profile);
  }

  // حالة ممر الأصحاب وزيارة الغرف (المرحلة 4)
  let corridorZone = null;
  let corridorYear = ACTIVE_ROOM_YEAR;
  let corridorIsMemory = false;
  let corridorRooms = [];
  let corridorVisitedMap = {};
  let corridorCandlesBlown = false;
  let lastCorridorPos = null; // { x, z, yaw, playerFacing }
  let friendRoomZone = null;
  let activeFriendMeta = null;
  let torchPowerMode = 'strong'; // 'strong' | 'calm'

  // حالة قمة الرحلة ونفخ التورتة ورسالة هاشم (المرحلة 5)
  let micBlowDetector = null;
  let climaxActive = false;
  let climaxElapsed = 0;
  let climaxScrollOpened = false;
  let climaxStartedOnce = false;
  let typewriterTimerId = 0;
  let typewriterPaused = false;
  let typewriterDone = false;
  let typewriterLineIdx = 0;
  let typewriterCharIdx = 0;
  let typewriterLines = [];

  let activeModalId = '';
  let playbackWaveRafId = 0;

  // مراجع التفاعل مع نوافذ غرفة الزائر / الصاحب
  let activeFrameIndex = 0;
  let pendingVoicePayload = null;
  let pendingPreviewUrl = '';
  let voiceRecorder = null;

  // متغيرات اللاعب النشط
  let playerAvatar = null;
  let activePlayerKey = '';
  let seatedBench = null;
  let currentInteractable = null;

  // مراجع DOM للنوافذ التفاعلية
  const roomPhotoInput = document.getElementById('room-photo-input');
  const photoModal = document.getElementById('photo-modal');
  const photoModalTitle = document.getElementById('photo-modal-title');
  const photoModalPreview = document.getElementById('photo-modal-preview');
  const photoModalMeta = document.getElementById('photo-modal-meta');
  const btnPickFramePhoto = document.getElementById('btn-pick-frame-photo');
  const btnPickFrameLabel = document.getElementById('btn-pick-frame-label');

  const voiceModal = document.getElementById('voice-modal');
  const voiceModalTitle = document.getElementById('voice-modal-title');
  const voiceWaveformCanvas = document.getElementById('voice-waveform-canvas');
  const voiceTimerEl = document.getElementById('voice-timer');
  const voiceStatusText = document.getElementById('voice-status-text');
  const voiceAudioPreview = document.getElementById('voice-audio-preview');
  const btnVoicePlayVisit = document.getElementById('btn-voice-play-visit');
  const labelVoicePlayVisit = document.getElementById('label-voice-play-visit');
  const voiceEditControls = document.getElementById('voice-edit-controls');
  const btnVoiceRecord = document.getElementById('btn-voice-record');
  const btnVoiceStop = document.getElementById('btn-voice-stop');
  const btnVoiceSave = document.getElementById('btn-voice-save');
  const voiceFileInput = document.getElementById('voice-file-input');

  const candlesModal = document.getElementById('candles-modal');

  const blowModal = document.getElementById('blow-modal');
  const blowStatusText = document.getElementById('blow-status-text');
  const blowMeterFill = document.getElementById('blow-meter-fill');
  const btnStartMicBlow = document.getElementById('btn-start-mic-blow');
  const btnFallbackBlow = document.getElementById('btn-fallback-blow');

  const hashemMessageModal = document.getElementById('hashem-message-modal');
  const hashemMsgEyebrow = document.getElementById('hashem-msg-eyebrow');
  const hashemMsgTitle = document.getElementById('hashem-msg-title');
  const hashemMsgBody = document.getElementById('hashem-msg-body');
  const hashemMsgSignature = document.getElementById('hashem-msg-signature');
  const btnHashemSkip = document.getElementById('btn-hashem-skip');
  const btnHashemPause = document.getElementById('btn-hashem-pause');
  const btnOpenSurpriseDoor = document.getElementById('btn-open-surprise-door');

  const letterModal = document.getElementById('letter-modal');
  const letterModalTitle = document.getElementById('letter-modal-title');
  const letterTextarea = document.getElementById('letter-textarea');
  const letterCharCount = document.getElementById('letter-char-count');
  const btnLetterSave = document.getElementById('btn-letter-save');

  function applyLightingMood(mood) {
    if (mood === 'celebration') {
      // لحظة الانتصار بعد نفخ التورتة: الممر كله ينوّر بالدفء الملكي الذهبي!
      scene.background.copy(warmBg);
      scene.fog.color.copy(warmBg);
      scene.fog.density = 0.008;
      hemiLight.intensity = 1.68;
      keyLight.intensity = 1.9;
      renderer.toneMappingExposure = 1.32;
      return;
    }

    if (mood === 'corridor') {
      // شبه خفتان ملكي واضح المعالم — الجدران والسجاد والأبواب مرئية بوضوح وشعلة أسماء هي النجمة!
      scene.background.copy(corridorBg);
      scene.fog.color.copy(corridorBg);
      scene.fog.density = 0.021;
      hemiLight.intensity = 0.64;
      keyLight.intensity = 0.45;
      renderer.toneMappingExposure = 1.22;
      return;
    }

    // الإضاءة الملكية المشرقة الدافئة للبهو والغرف
    scene.background.copy(warmBg);
    scene.fog.color.copy(warmBg);
    scene.fog.density = mood === 'room' ? 0.008 : 0.015;
    hemiLight.intensity = 1.48;
    keyLight.intensity = 1.65;
    renderer.toneMappingExposure = 1.28;
  }

  function getActiveOwnerName() {
    const st = getState();
    return st.profile?.displayName || st.user?.displayName || 'الزائر';
  }

  function isFriendVisitMode() {
    return activeZoneName === 'friendRoom';
  }

  function getViewedRoomData() {
    return isFriendVisitMode() ? friendRoomZone?.getRoomData() : currentRoomData;
  }

  /**
   * التحقق من قابلية تعديل غرفة الزائر الشخصية (مقفولة في وضع visit دائماً)
   */
  function isRoomEditable() {
    if (isFriendVisitMode()) return false;
    const st = getState();
    if (!st.user) return false;
    if (st.user.role === 'admin') return true;
    const door19 = st.doorsSnapshot.find((d) => d.age === 19);
    return door19?.status === 'locked';
  }

  function syncCorridorStateCounts(rooms = corridorRooms, visitedMap = corridorVisitedMap, blown = corridorCandlesBlown) {
    const visitedCount = rooms.filter((r) => Boolean(visitedMap?.[r.uid])).length;
    setState({
      corridorRoomCount: rooms.length,
      visitedRoomCount: visitedCount,
      candlesBlown: Boolean(blown),
    });
  }

  function syncCorridorHud() {
    const inCorridorContext =
      activeZoneName === 'corridor' || activeZoneName === 'friendRoom';
    const visitedCount = corridorRooms.filter((r) => Boolean(corridorVisitedMap[r.uid])).length;
    updateCandlesCounter(visitedCount, corridorRooms.length, inCorridorContext);
    setTorchPowerButtonState(torchPowerMode, inCorridorContext);
  }

  function syncRoomChecklistUI() {
    const inMyRoom = activeZoneName === 'visitorRoom';
    updateRoomChecklist(currentRoomData, {
      visible: inMyRoom,
      editable: isRoomEditable(),
    });
    setRoomButtonMode(activeZoneName);
    syncCorridorHud();
  }

  function clearPendingVoiceUrl() {
    if (pendingPreviewUrl) {
      URL.revokeObjectURL(pendingPreviewUrl);
      pendingPreviewUrl = '';
    }
  }

  function stopPlaybackWaveformLoop() {
    if (playbackWaveRafId) {
      cancelAnimationFrame(playbackWaveRafId);
      playbackWaveRafId = 0;
    }
  }

  function drawWaveformBars(levels = null) {
    if (!voiceWaveformCanvas) return;
    const ctx = voiceWaveformCanvas.getContext('2d');
    if (!ctx) return;
    const w = voiceWaveformCanvas.width;
    const h = voiceWaveformCanvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = '#fbf3df';
    ctx.fillRect(0, 0, w, h);

    const barCount = 24;
    const gap = 4;
    const barW = (w - gap * (barCount + 1)) / barCount;

    for (let i = 0; i < barCount; i++) {
      let amp = 0.08;
      if (levels && levels.length > 0) {
        const idx = Math.floor((i / barCount) * levels.length);
        amp = Math.max(0.08, levels[idx] / 255);
      }
      const barH = Math.max(6, amp * (h - 16));
      const x = gap + i * (barW + gap);
      const y = (h - barH) / 2;
      ctx.fillStyle = levels ? '#b87f24' : '#d8be89';
      ctx.beginPath();
      ctx.roundRect(x, y, barW, barH, 3);
      ctx.fill();
    }
  }

  function startPlaybackWaveformLoop() {
    stopPlaybackWaveformLoop();
    const bars = new Uint8Array(24);
    const loop = (ts) => {
      if (!voiceAudioPreview || voiceAudioPreview.paused || voiceAudioPreview.ended) {
        drawWaveformBars(null);
        playbackWaveRafId = 0;
        return;
      }
      const t = ts * 0.006;
      for (let i = 0; i < bars.length; i++) {
        const v = Math.abs(Math.sin(t + i * 0.45) * Math.cos(t * 0.6 - i * 0.25));
        bars[i] = Math.round(45 + v * 195);
      }
      drawWaveformBars(bars);
      if (voiceTimerEl && Number.isFinite(voiceAudioPreview.duration)) {
        voiceTimerEl.textContent = `${formatTimerMMSS(voiceAudioPreview.currentTime)} / ${formatTimerMMSS(voiceAudioPreview.duration)}`;
      }
      playbackWaveRafId = requestAnimationFrame(loop);
    };
    playbackWaveRafId = requestAnimationFrame(loop);
  }

  function stopVoiceRecorderOnly() {
    if (voiceRecorder) {
      try {
        voiceRecorder.dispose();
      } catch {
        // ignore
      }
      voiceRecorder = null;
    }
  }

  function stopMicBlowDetectorOnly() {
    if (micBlowDetector) {
      try {
        micBlowDetector.stop();
      } catch {
        // ignore
      }
      micBlowDetector = null;
    }
    if (blowMeterFill) blowMeterFill.style.width = '0%';
    if (btnStartMicBlow) btnStartMicBlow.disabled = false;
  }

  function stopHashemTypewriter() {
    if (typewriterTimerId) {
      clearTimeout(typewriterTimerId);
      typewriterTimerId = 0;
    }
  }

  function closeModal(modalId) {
    const targetId = modalId || activeModalId;
    if (!targetId) return;

    if (targetId === 'voice-modal') {
      stopVoiceRecorderOnly();
      stopPlaybackWaveformLoop();
      if (voiceAudioPreview) voiceAudioPreview.pause();
      resumeBgMusicAfterVoice();
      clearPendingVoiceUrl();
      pendingVoicePayload = null;
    }

    if (targetId === 'blow-modal') {
      stopMicBlowDetectorOnly();
    }

    if (targetId === 'hashem-message-modal') {
      stopHashemTypewriter();
      if (climaxActive) {
        climaxActive = false;
        setState({ cakeClimaxPlaying: false });
      }
    }

    if (targetId === 'memory-wall-modal') {
      memoryWallController.onModalClosed();
    }

    if (targetId === 'dj-booth-modal') {
      djBoothController.onModalClosed();
    }

    const el = document.getElementById(targetId);
    el?.classList.add('hidden');
    if (activeModalId === targetId) activeModalId = '';

    const st = getState();
    if (st.user && !st.needsOnboarding && !climaxActive) {
      controls.setEnabled(true);
    }
  }

  function openModal(modalId) {
    if (activeModalId && activeModalId !== modalId) {
      closeModal(activeModalId);
    }
    const el = document.getElementById(modalId);
    if (!el) return;
    el.classList.remove('hidden');
    activeModalId = modalId;
    controls.setEnabled(false);
    updateInteractPrompt('', false);
  }

  // ==================== نافذة الصور (معاينة كبيرة + رفع للزائر) ====================
  function renderPhotoModalPreview(frameIdx) {
    if (!photoModalPreview) return;
    const viewed = getViewedRoomData();
    const url = viewed?.photos?.[frameIdx] || '';
    photoModalPreview.innerHTML = '';

    if (url) {
      const img = document.createElement('img');
      img.src = url;
      img.alt = `صورة برواز ${frameIdx + 1}`;
      photoModalPreview.appendChild(img);
    } else {
      const empty = document.createElement('span');
      empty.className = 'photo-empty-note';
      empty.textContent = 'لم يتم تعليق صورة في هذا البرواز.';
      photoModalPreview.appendChild(empty);
    }
  }

  function openPhotoModal(frameIdx) {
    activeFrameIndex = frameIdx;
    const editable = isRoomEditable();
    const visiting = isFriendVisitMode();
    if (photoModalTitle) {
      photoModalTitle.textContent = visiting
        ? `صورة ${frameIdx + 1} من غرفة ${activeFriendMeta?.ownerName || 'الصديق'}`
        : `صورة رقم ${frameIdx + 1}`;
    }
    renderPhotoModalPreview(frameIdx);

    const hasPhoto = Boolean(getViewedRoomData()?.photos?.[frameIdx]);
    if (btnPickFrameLabel) {
      btnPickFrameLabel.textContent = hasPhoto ? 'تغيير الصورة' : 'اختيار وتعليق صورة';
    }
    if (btnPickFramePhoto) {
      btnPickFramePhoto.classList.toggle('hidden', !editable);
      btnPickFramePhoto.disabled = false;
    }
    if (photoModalMeta) {
      photoModalMeta.textContent = visiting
        ? 'معاينة بحجم كبير — كل صورة تحمل ذكرى جميلة لأسماء.'
        : editable
          ? 'تُضغط الصورة تلقائياً (حد أقصى 720px و≤ 120KB) وتُحفظ مجاناً في Firestore.'
          : 'تم قفل الغرفة للقراءة فقط بعد حلول يوم 25 يناير 2027.';
    }
    openModal('photo-modal');
  }

  btnPickFramePhoto?.addEventListener('click', () => {
    if (!isRoomEditable()) return;
    if (roomPhotoInput) {
      roomPhotoInput.value = '';
      roomPhotoInput.click();
    }
  });

  roomPhotoInput?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    const st = getState();
    if (!file || !st.user || !isRoomEditable()) return;

    const prevText = btnPickFrameLabel?.textContent || 'اختيار وتعليق صورة';
    try {
      if (btnPickFramePhoto) btnPickFramePhoto.disabled = true;
      if (btnPickFrameLabel) btnPickFrameLabel.textContent = 'جاري الضغط والرفع...';

      const ownerName = getActiveOwnerName();
      const { room, sizeKb } = await saveVisitorRoomPhoto(
        st.user,
        ACTIVE_ROOM_YEAR,
        activeFrameIndex,
        file,
        ownerName
      );
      currentRoomData = room;
      visitorRoom?.applyRoomData(room, ownerName);
      renderPhotoModalPreview(activeFrameIndex);
      syncRoomChecklistUI();
      playChime('success');
      showToast(
        `تم تعليق صورة رقم ${activeFrameIndex + 1} على الجدار بنجاح (${sizeKb} KB).`,
        'success',
        3200
      );
      if (btnPickFrameLabel) btnPickFrameLabel.textContent = 'تغيير الصورة';
    } catch (err) {
      console.error('Room photo upload error:', err);
      showToast(err.message || 'تعذّر رفع الصورة حالياً.', 'error', 3600);
      if (btnPickFrameLabel) btnPickFrameLabel.textContent = prevText;
    } finally {
      if (btnPickFramePhoto) btnPickFramePhoto.disabled = false;
    }
  });

  // ==================== نافذة التسجيل / تشغيل رسالة الصديق (الراديو القديم) ====================
  voiceAudioPreview?.addEventListener('play', () => {
    pauseBgMusicForVoice();
    startPlaybackWaveformLoop();
    if (labelVoicePlayVisit) {
      labelVoicePlayVisit.textContent = 'إيقاف مؤقت';
    }
  });
  voiceAudioPreview?.addEventListener('pause', () => {
    stopPlaybackWaveformLoop();
    resumeBgMusicAfterVoice();
    if (labelVoicePlayVisit) {
      const nm = activeFriendMeta?.ownerName || 'الصديق';
      labelVoicePlayVisit.textContent = `تشغيل رسالة ${nm}`;
    }
  });
  voiceAudioPreview?.addEventListener('ended', () => {
    stopPlaybackWaveformLoop();
    resumeBgMusicAfterVoice();
    drawWaveformBars(null);
    if (labelVoicePlayVisit) {
      const nm = activeFriendMeta?.ownerName || 'الصديق';
      labelVoicePlayVisit.textContent = `إعادة رسالة ${nm}`;
    }
  });

  btnVoicePlayVisit?.addEventListener('click', () => {
    if (!voiceAudioPreview || !voiceAudioPreview.src) return;
    if (voiceAudioPreview.paused) {
      voiceAudioPreview.play().catch(() => {
        showToast('اضغط زر التشغيل أسفل الموجات للاستماع.', 'info', 2600);
      });
    } else {
      voiceAudioPreview.pause();
    }
  });

  function openVoiceModal() {
    stopVoiceRecorderOnly();
    stopPlaybackWaveformLoop();
    clearPendingVoiceUrl();
    pendingVoicePayload = null;

    const editable = isRoomEditable();
    const visiting = isFriendVisitMode();
    const viewed = getViewedRoomData();
    const existingUrl = viewed?.voiceUrl || '';
    const existingDur = viewed?.voiceDurationSec || 0;
    const ownerLabel = visiting ? activeFriendMeta?.ownerName || 'الصديق' : 'أسماء';

    drawWaveformBars(null);

    if (voiceModalTitle) {
      voiceModalTitle.textContent = visiting
        ? `رسالة ${ownerLabel} الصوتية`
        : 'رسالة صوتية لأسماء';
    }

    if (btnVoicePlayVisit) {
      const showVisitPlay = visiting && Boolean(existingUrl);
      btnVoicePlayVisit.classList.toggle('hidden', !showVisitPlay);
      if (labelVoicePlayVisit) {
        labelVoicePlayVisit.textContent = `تشغيل رسالة ${ownerLabel}`;
      }
    }

    if (btnVoiceRecord) {
      btnVoiceRecord.classList.remove('hidden');
      btnVoiceRecord.disabled = false;
      btnVoiceRecord.textContent = existingUrl ? 'إعادة تسجيل فويس جديد' : 'بدء التسجيل';
    }
    btnVoiceStop?.classList.add('hidden');
    btnVoiceSave?.classList.add('hidden');
    if (btnVoiceSave) btnVoiceSave.disabled = false;
    voiceEditControls?.classList.toggle('hidden', !editable);

    if (voiceAudioPreview) {
      if (existingUrl) {
        voiceAudioPreview.src = existingUrl;
        voiceAudioPreview.classList.remove('hidden');
      } else {
        voiceAudioPreview.removeAttribute('src');
        voiceAudioPreview.classList.add('hidden');
      }
    }

    if (voiceTimerEl) {
      voiceTimerEl.textContent = `${formatTimerMMSS(existingDur)} / 00:40`;
    }
    if (voiceStatusText) {
      if (visiting) {
        voiceStatusText.textContent = existingUrl
          ? `اضغط «شغّل رسالة ${ownerLabel}» للاستماع (تتوقف موسيقى الخلفية مؤقتاً ثم تعود).`
          : `لم يسجّل ${ownerLabel} رسالة صوتية بعد — اقرئي رسالته على اللوح الخشبي.`;
      } else {
        voiceStatusText.textContent = existingUrl
          ? editable
            ? 'يوجد تسجيل محفوظ بالأسفل. يمكنك سماعه أو تسجيل رسالة جديدة.'
            : 'تسجيلك الصوتي محفوظ (وضع القراءة فقط).'
          : editable
            ? 'اضغط «بدء التسجيل» وتحدّث بصوت واضح (حتى 40 ثانية — جودة مضغوطة لباقة Spark).'
            : 'لا يوجد تسجيل صوتي في هذه الغرفة.';
      }
    }

    openModal('voice-modal');
  }

  btnVoiceRecord?.addEventListener('click', async () => {
    if (!isRoomEditable()) return;
    stopVoiceRecorderOnly();
    clearPendingVoiceUrl();
    pendingVoicePayload = null;

    if (voiceAudioPreview) {
      voiceAudioPreview.pause();
      voiceAudioPreview.classList.add('hidden');
    }
    btnVoiceSave?.classList.add('hidden');
    btnVoiceRecord?.classList.add('hidden');
    btnVoiceStop?.classList.remove('hidden');
    if (voiceStatusText) voiceStatusText.textContent = 'جارٍ التسجيل... تحدّث الآن.';

    voiceRecorder = createVoiceRecorder({
      onTick: (elapsed, maxSec) => {
        if (voiceTimerEl) {
          voiceTimerEl.textContent = `${formatTimerMMSS(elapsed)} / ${formatTimerMMSS(maxSec)}`;
        }
      },
      onLevelData: (arr) => {
        drawWaveformBars(arr);
      },
      onStop: ({ blob, mimeType, durationSec }) => {
        voiceRecorder = null;
        pendingVoicePayload = { blob, mimeType, durationSec };
        clearPendingVoiceUrl();
        pendingPreviewUrl = URL.createObjectURL(blob);

        if (voiceAudioPreview) {
          voiceAudioPreview.src = pendingPreviewUrl;
          voiceAudioPreview.classList.remove('hidden');
        }
        drawWaveformBars(null);
        btnVoiceStop?.classList.add('hidden');
        btnVoiceRecord?.classList.remove('hidden');
        if (btnVoiceRecord) btnVoiceRecord.textContent = 'إعادة التسجيل';
        btnVoiceSave?.classList.remove('hidden');

        const sizeKb = Math.max(1, Math.round(blob.size / 1024));
        if (voiceStatusText) {
          voiceStatusText.textContent = `تم التسجيل (${durationSec} ثانية · ${sizeKb} KB). اسمعه ثم اضغط حفظ.`;
        }
        if (voiceTimerEl) {
          voiceTimerEl.textContent = `${formatTimerMMSS(durationSec)} / 00:40`;
        }
      },
      onError: (msg) => {
        voiceRecorder = null;
        drawWaveformBars(null);
        btnVoiceStop?.classList.add('hidden');
        btnVoiceRecord?.classList.remove('hidden');
        if (voiceStatusText) voiceStatusText.textContent = msg;
        showToast(msg, 'warning', 4200);
      },
    });

    await voiceRecorder.start();
  });

  btnVoiceStop?.addEventListener('click', () => {
    voiceRecorder?.stop();
  });

  voiceFileInput?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file || !isRoomEditable()) return;
    try {
      stopVoiceRecorderOnly();
      const { durationSec } = await validateAudioFile(file);
      pendingVoicePayload = {
        blob: file,
        mimeType: file.type || 'audio/mpeg',
        durationSec: durationSec || 0,
      };
      clearPendingVoiceUrl();
      pendingPreviewUrl = URL.createObjectURL(file);

      if (voiceAudioPreview) {
        voiceAudioPreview.src = pendingPreviewUrl;
        voiceAudioPreview.classList.remove('hidden');
      }
      btnVoiceStop?.classList.add('hidden');
      btnVoiceRecord?.classList.remove('hidden');
      btnVoiceSave?.classList.remove('hidden');
      if (voiceTimerEl) {
        voiceTimerEl.textContent = `${formatTimerMMSS(durationSec)} / 00:40`;
      }
      const sizeKb = Math.max(1, Math.round(file.size / 1024));
      if (voiceStatusText) {
        voiceStatusText.textContent = `الملف الصوتي جاهز (${sizeKb} KB). اضغط «حفظ الفويس في الغرفة».`;
      }
    } catch (err) {
      showToast(err.message || 'تعذّر قبول الملف الصوتي.', 'warning', 3800);
    } finally {
      e.target.value = '';
    }
  });

  btnVoiceSave?.addEventListener('click', async () => {
    const st = getState();
    if (!st.user || !pendingVoicePayload || !isRoomEditable()) return;
    try {
      btnVoiceSave.disabled = true;
      btnVoiceSave.textContent = 'جاري حفظ الفويس...';
      const ownerName = getActiveOwnerName();
      const saved = await saveVisitorRoomVoice(
        st.user,
        ACTIVE_ROOM_YEAR,
        pendingVoicePayload,
        ownerName
      );
      currentRoomData = saved;
      visitorRoom?.applyRoomData(saved, ownerName);
      syncRoomChecklistUI();
      playChime('success');
      showToast('تم حفظ رسالتك الصوتية في الراديو الكلاسيكي بنجاح.', 'success', 3200);
      closeModal('voice-modal');
    } catch (err) {
      console.error('Save voice error:', err);
      showToast(err.message || 'تعذّر حفظ التسجيل الصوتي.', 'error', 3600);
    } finally {
      btnVoiceSave.disabled = false;
      btnVoiceSave.textContent = 'حفظ الفويس في الغرفة';
    }
  });

  // ==================== نافذة الرسالة (كتابة للزائر / قراءة كاملة لأسماء) ====================
  function updateLetterCounter() {
    if (!letterCharCount || !letterTextarea) return;
    letterCharCount.textContent = `${letterTextarea.value.length} / 500`;
  }

  function openLetterModal() {
    const editable = isRoomEditable();
    const visiting = isFriendVisitMode();
    const viewed = getViewedRoomData();
    if (letterModalTitle) {
      letterModalTitle.textContent = visiting
        ? `رسالة ${activeFriendMeta?.ownerName || 'الصديق'} إلى أسماء`
        : 'اكتب رسالتك لأسماء';
    }
    if (letterTextarea) {
      letterTextarea.value = viewed?.letter || (visiting ? 'لم تُكتب رسالة بعد.' : '');
      letterTextarea.readOnly = !editable;
    }
    updateLetterCounter();
    if (btnLetterSave) {
      btnLetterSave.classList.toggle('hidden', !editable);
      btnLetterSave.disabled = false;
    }
    openModal('letter-modal');
  }

  letterTextarea?.addEventListener('input', updateLetterCounter);

  btnLetterSave?.addEventListener('click', async () => {
    const st = getState();
    if (!st.user || !isRoomEditable() || !letterTextarea) return;
    try {
      btnLetterSave.disabled = true;
      btnLetterSave.textContent = 'جاري الحفظ...';
      const ownerName = getActiveOwnerName();
      const saved = await saveVisitorRoomLetter(
        st.user,
        ACTIVE_ROOM_YEAR,
        letterTextarea.value,
        ownerName
      );
      currentRoomData = saved;
      visitorRoom?.applyRoomData(saved, ownerName);
      syncRoomChecklistUI();
      playChime('success');
      showToast('تمت كتابة رسالتك على اللوح الملكي بنجاح.', 'success', 3000);
      closeModal('letter-modal');
    } catch (err) {
      console.error('Save letter error:', err);
      showToast(err.message || 'تعذّر حفظ الرسالة.', 'error', 3400);
    } finally {
      btnLetterSave.disabled = false;
      btnLetterSave.textContent = 'حفظ الرسالة على اللوح';
    }
  });

  // ==================== نافذة نفخ التورتة ورسالة هاشم الكبيرة (المرحلة 5) ====================
  function renderHashemFullMessage() {
    stopHashemTypewriter();
    if (!hashemMsgBody) return;
    hashemMsgBody.innerHTML = '';
    for (const lineText of typewriterLines) {
      const p = document.createElement('p');
      p.className = 'hashem-msg-line';
      p.textContent = lineText;
      hashemMsgBody.appendChild(p);
    }
    hashemMsgSignature?.classList.remove('hidden');
    typewriterDone = true;
    typewriterPaused = false;
    if (btnHashemPause) btnHashemPause.classList.add('hidden');
    if (btnHashemSkip) btnHashemSkip.classList.add('hidden');
  }

  function stepHashemTypewriter() {
    if (typewriterDone || typewriterPaused || !hashemMsgBody) return;
    if (typewriterLineIdx >= typewriterLines.length) {
      hashemMsgSignature?.classList.remove('hidden');
      typewriterDone = true;
      if (btnHashemPause) btnHashemPause.classList.add('hidden');
      if (btnHashemSkip) btnHashemSkip.classList.add('hidden');
      return;
    }

    const currentLine = typewriterLines[typewriterLineIdx];
    let p = hashemMsgBody.children[typewriterLineIdx];
    if (!p) {
      p = document.createElement('p');
      p.className = 'hashem-msg-line';
      hashemMsgBody.appendChild(p);
    }

    typewriterCharIdx += 1;
    p.textContent = currentLine.slice(0, typewriterCharIdx);

    if (typewriterCharIdx >= currentLine.length) {
      typewriterLineIdx += 1;
      typewriterCharIdx = 0;
      typewriterTimerId = window.setTimeout(stepHashemTypewriter, 520);
    } else {
      typewriterTimerId = window.setTimeout(stepHashemTypewriter, 28);
    }
  }

  function openHashemMessageScroll() {
    stopHashemTypewriter();
    typewriterLines = Array.isArray(HASHEM_BIG_MESSAGE.lines)
      ? [...HASHEM_BIG_MESSAGE.lines]
      : [];
    typewriterLineIdx = 0;
    typewriterCharIdx = 0;
    typewriterPaused = false;
    typewriterDone = false;

    if (hashemMsgEyebrow) hashemMsgEyebrow.textContent = HASHEM_BIG_MESSAGE.eyebrow || '';
    if (hashemMsgTitle) hashemMsgTitle.textContent = HASHEM_BIG_MESSAGE.title || '';
    if (hashemMsgBody) hashemMsgBody.innerHTML = '';
    if (hashemMsgSignature) {
      hashemMsgSignature.textContent = HASHEM_BIG_MESSAGE.signature || '';
      hashemMsgSignature.classList.add('hidden');
    }
    if (btnHashemSkip) {
      btnHashemSkip.classList.remove('hidden');
    }
    if (btnHashemPause) {
      btnHashemPause.classList.remove('hidden');
      btnHashemPause.textContent = 'إيقاف مؤقت';
    }

    openModal('hashem-message-modal');
    stepHashemTypewriter();
  }

  function runCakeClimaxSequence() {
    if (!corridorZone || climaxStartedOnce) return;
    climaxStartedOnce = true;

    stopMicBlowDetectorOnly();
    closeModal('blow-modal');
    controls.setEnabled(false);

    climaxActive = true;
    climaxElapsed = 0;
    climaxScrollOpened = false;
    setState({ cakeClimaxPlaying: true });

    corridorZone.startBlowOutSequence(async () => {
      corridorCandlesBlown = true;
      try {
        await saveCandlesBlownState(corridorYear, true);
      } catch (err) {
        console.warn('Could not persist candlesBlown:', err);
      }
      syncCorridorStateCounts(corridorRooms, corridorVisitedMap, true);
      corridorZone?.setVisitedMap(corridorVisitedMap, true);

      // إنارة القصر والممر بالكامل + الكونفيتي + موسيقى عيد الميلاد الاحتفالية!
      applyLightingMood('celebration');
      corridorZone?.launchConfetti();
      playBirthdayFanfare();
      showToast('أُطفئت جميع الشموع. تحقّقت الأمنية.', 'success', 3800);
    });
  }

  function openBlowModal() {
    stopMicBlowDetectorOnly();
    climaxStartedOnce = false;
    if (blowStatusText) {
      blowStatusText.textContent =
        'اضغطي «ابدئي النفخ بالمايك» وانفخي برفق باتجاه الميكروفون حتى يمتلئ المؤشر!';
    }
    if (blowMeterFill) blowMeterFill.style.width = '0%';
    if (btnStartMicBlow) btnStartMicBlow.disabled = false;
    openModal('blow-modal');
  }

  btnStartMicBlow?.addEventListener('click', async () => {
    stopMicBlowDetectorOnly();
    if (btnStartMicBlow) btnStartMicBlow.disabled = true;
    if (blowStatusText) {
      blowStatusText.textContent = 'المايك يعمل الآن — خدي نفساً عميقاً وانفخي باتجاه الميكروفون.';
    }
    micBlowDetector = createMicBlowDetector({
      onLevel: (levelNorm) => {
        if (blowMeterFill) {
          blowMeterFill.style.width = `${Math.min(100, Math.round(levelNorm * 140))}%`;
        }
      },
      onBlowDetected: () => {
        if (blowMeterFill) blowMeterFill.style.width = '100%';
        if (blowStatusText) blowStatusText.textContent = 'وصل نفخك للشموع.';
        window.setTimeout(() => runCakeClimaxSequence(), 220);
      },
      onError: (msg) => {
        micBlowDetector = null;
        if (btnStartMicBlow) btnStartMicBlow.disabled = false;
        if (blowMeterFill) blowMeterFill.style.width = '0%';
        if (blowStatusText) blowStatusText.textContent = msg;
        showToast(msg, 'warning', 4200);
      },
    });
    await micBlowDetector.start();
  });

  btnFallbackBlow?.addEventListener('click', () => {
    runCakeClimaxSequence();
  });

  btnHashemSkip?.addEventListener('click', () => {
    renderHashemFullMessage();
  });

  btnHashemPause?.addEventListener('click', () => {
    if (typewriterDone) return;
    typewriterPaused = !typewriterPaused;
    if (btnHashemPause) {
      btnHashemPause.textContent = typewriterPaused ? 'استئناف الكتابة' : 'إيقاف مؤقت';
    }
    if (typewriterPaused) {
      stopHashemTypewriter();
    } else {
      stepHashemTypewriter();
    }
  });

  btnOpenSurpriseDoor?.addEventListener('click', () => {
    stopHashemTypewriter();
    climaxActive = false;
    setState({ cakeClimaxPlaying: false });
    closeModal('hashem-message-modal');
    if (corridorZone) {
      corridorZone.setDoubleDoorOpen(true);
    }
    applyLightingMood('celebration');
    playDoorOpenShimmer();
    enterHall();
  });

  // إغلاق أي مودال عند الضغط على زر الإغلاق أو الخلفية
  for (const btn of document.querySelectorAll('[data-close-modal]')) {
    btn.addEventListener('click', () => {
      closeModal(btn.dataset.closeModal);
    });
  }
  for (const modalEl of [photoModal, voiceModal, letterModal, candlesModal, blowModal, memoryWallModal, djBoothModal, djDialogueModal]) {
    modalEl?.addEventListener('click', (e) => {
      if (e.target === modalEl) closeModal(modalEl.id);
    });
  }

  // ==================== التنقل: ممر الأصحاب بالشعلة (المرحلة 4) ====================
  function hideAllZones() {
    lobby.root.visible = false;
    if (visitorRoom) visitorRoom.root.visible = false;
    if (corridorZone) corridorZone.root.visible = false;
    if (friendRoomZone) friendRoomZone.root.visible = false;
    if (hallZone) hallZone.root.visible = false;
  }

  function enterHall() {
    const st = getState();
    if (!st.user || st.needsOnboarding) return;
    if (!isHallUnlocked(st)) {
      const rem = getRemainingCandlesCount(st);
      showToast(
        rem > 0
          ? `قاعة الاحتفال مقفلة — يتبقى ${rem} شموع في الممر أولاً.`
          : 'انفخي شموع التورتة أولاً لفتح قاعة الاحتفال.',
        'warning',
        3800
      );
      return;
    }

    if (!hallZone) {
      hallZone = createCelebrationHallZone(textures);
      scene.add(hallZone.root);
    }
    hallZone.updateMemoryWall(memoryWallItems);

    if (activeModalId) closeModal(activeModalId);
    if (seatedBench) standUpFromBench();
    disposeFriendRoom();
    hideAllZones();
    hallZone.root.visible = true;
    activeZoneName = 'hall';
    applyLightingMood('celebration');

    if (playerAvatar) {
      playerAvatar.setTorchEnabled(false);
      setTorchButtonState(false);
      const sp = hallZone.getSpawnPos();
      playerAvatar.root.position.set(sp.x, 0, sp.z);
      playerAvatar.root.rotation.y = Math.PI;
      playerAvatar.setPose('idle');
    }
    controls.setYaw(0);

    setState({ currentZone: 'hall', dockCollapsed: true });
    hallChatWidget?.classList.remove('hidden');
    syncRoomChecklistUI();
    stopHallMusic();
    djBoothController.setInHall(true);
    playChime('open');
    showToast(
      st.user.role === 'asmaa'
        ? 'أهلاً بك يا أسماء في قاعة الاحتفال. عرش الملكة في صدر القاعة ينتظرك.'
        : 'أهلاً بك في قاعة الاحتفال. يمكنك الجلوس مع الأصحاب أو التجهّز للعبة اللودو.',
      'success',
      4200
    );
  }

  function exitHallToLobby() {
    if (activeModalId) closeModal(activeModalId);
    ludoController?.close();
    ludoFocusActive = false;
    if (seatedBench) standUpFromBench();
    stopHallMusic();
    djBoothController.setInHall(false);
    hideAllZones();
    lobby.root.visible = true;
    activeZoneName = 'lobby';
    applyLightingMood('palace');

    if (playerAvatar) {
      playerAvatar.root.position.set(0, 0, 7.6);
      playerAvatar.root.rotation.y = Math.PI;
      playerAvatar.setPose('idle');
    }
    controls.setYaw(0);

    setState({ currentZone: 'lobby' });
    syncRoomChecklistUI();
    playChime('success');
    showToast('عدت إلى بهو الأبواب السبعة.', 'info', 2200);
  }

  function disposeFriendRoom() {
    if (friendRoomZone) {
      scene.remove(friendRoomZone.root);
      friendRoomZone.dispose();
      friendRoomZone = null;
    }
    activeFriendMeta = null;
  }

  async function enterCorridor(year = ACTIVE_ROOM_YEAR, options = {}) {
    const { isMemoryMode = false, returnSpot = null } = options;
    const st = getState();
    if (!st.user || st.needsOnboarding) return;

    try {
      const [rooms, visitedMap, celebration] = await Promise.all([
        listRoomsByYear(year),
        getVisitedRooms(year),
        getCelebrationState(year),
      ]);
      corridorYear = Number(year);
      corridorIsMemory = Boolean(isMemoryMode);
      corridorRooms = rooms;
      corridorVisitedMap = visitedMap || {};
      corridorCandlesBlown = Boolean(celebration?.candlesBlown);
      climaxActive = false;
      climaxScrollOpened = false;
      climaxStartedOnce = false;

      syncCorridorStateCounts(corridorRooms, corridorVisitedMap, corridorCandlesBlown);

      // إعادة بناء الممر ديناميكياً إذا تغيّرت السنة أو عدد الغرف
      if (corridorZone) {
        scene.remove(corridorZone.root);
        corridorZone.dispose();
        corridorZone = null;
      }
      corridorZone = createCorridorZone(textures, {
        year: corridorYear,
        rooms: corridorRooms,
        visitedMap: corridorVisitedMap,
        candlesBlown: corridorCandlesBlown,
        isMemoryMode: corridorIsMemory,
      });
      scene.add(corridorZone.root);

      const alreadyCompleted =
        corridorRooms.length > 0 &&
        corridorRooms.every((r) => Boolean(corridorVisitedMap[r.uid])) &&
        corridorCandlesBlown;
      if (alreadyCompleted) {
        corridorZone.setDoubleDoorOpen(true);
      }

      disposeFriendRoom();
      if (seatedBench) standUpFromBench();
      hideAllZones();
      corridorZone.root.visible = true;
      activeZoneName = 'corridor';
      applyLightingMood(alreadyCompleted ? 'celebration' : 'corridor');

      // تفعيل الشعلة تلقائياً داخل الممر لمتعة الإضاءة التفاعلية
      if (playerAvatar) {
        playerAvatar.setTorchEnabled(true);
        playerAvatar.setTorchPower(torchPowerMode);
        setTorchButtonState(true);

        const spawn = returnSpot || corridorZone.getSpawnAtStart();
        playerAvatar.root.position.set(spawn.x, 0, spawn.z);
        playerAvatar.root.rotation.y =
          typeof spawn.playerFacing === 'number' ? spawn.playerFacing : Math.PI;
        playerAvatar.setPose('idle');
        controls.setYaw(typeof spawn.yaw === 'number' ? spawn.yaw : 0);
      }

      setState({ currentZone: 'corridor', dockCollapsed: true });
      syncRoomChecklistUI();
      if (!returnSpot) {
        playChime('open');
        showToast(
          isMemoryMode
            ? `أهلاً بك في ممر ذكريات ${year} (${rooms.length} غرفة متاحة للاستكشاف).`
            : `أهلاً بك في ممر الأصحاب (${rooms.length} غرفة) — اتبعي النجمة الذهبية بالشعلة.`,
          'success',
          3800
        );
      }
    } catch (err) {
      console.error('Enter corridor error:', err);
      showToast('تعذّر تحميل ممر الأصحاب حالياً.', 'error');
    }
  }

  async function enterFriendRoom(roomMeta) {
    if (!corridorZone || !roomMeta) return;

    // حفظ نقطة العودة الدقيقة داخل الممر أمام نفس الباب!
    lastCorridorPos = corridorZone.getReturnSpotForDoor(roomMeta.uid);

    try {
      showToast(`جاري تحميل صور وصوت غرفة ${roomMeta.ownerName}...`, 'info', 2000);
      const fullRoom = await getVisitorRoom(corridorYear, roomMeta.uid, { includeMedia: true });
      const { visitedMap, isFirstVisit } = await markRoomVisited(
        corridorYear,
        roomMeta.uid,
        { ownerName: roomMeta.ownerName }
      );
      corridorVisitedMap = visitedMap;
      syncCorridorStateCounts(corridorRooms, corridorVisitedMap, corridorCandlesBlown);
      corridorZone.setVisitedMap(corridorVisitedMap, corridorCandlesBlown);

      disposeFriendRoom();
      activeFriendMeta = roomMeta;
      friendRoomZone = createVisitorRoomZone(textures, {
        ownerName: roomMeta.ownerName,
        initialData: fullRoom,
        mode: 'visit',
        exitLabel: 'رجوع للممر ↩',
        ownerAvatarColor: roomMeta.avatarColor || '#2c7a7b',
        showSparkBurst: isFirstVisit,
      });
      scene.add(friendRoomZone.root);

      hideAllZones();
      friendRoomZone.root.visible = true;
      activeZoneName = 'friendRoom';
      applyLightingMood('room');

      if (playerAvatar) {
        playerAvatar.root.position.set(0, 0, 2.7);
        playerAvatar.root.rotation.y = Math.PI;
        playerAvatar.setPose('idle');
      }
      controls.setYaw(0);

      setState({ currentZone: 'friendRoom', dockCollapsed: true });
      syncRoomChecklistUI();

      if (isFirstVisit) {
        playCandleLitChime();
        showToast(
          `أُضيئت شمعة ${roomMeta.ownerName} على التورتة. استمتعي بالصور والرسالة.`,
          'success',
          4000
        );
      } else {
        playChime('open');
        showToast(`أهلاً بك في غرفة ${roomMeta.ownerName}.`, 'info', 2400);
      }
    } catch (err) {
      console.error('Enter friend room error:', err);
      showToast('تعذّر فتح غرفة الصاحب حالياً.', 'error');
    }
  }

  function exitFriendRoomToCorridor() {
    if (activeModalId) closeModal(activeModalId);
    disposeFriendRoom();
    hideAllZones();
    if (corridorZone) corridorZone.root.visible = true;
    activeZoneName = 'corridor';
    // قاعدة الخروج الحاسمة: ترجع أسماء إلى نفس الباب في الممر بالضبط!
    const allDone =
      corridorRooms.length > 0 &&
      corridorRooms.every((r) => Boolean(corridorVisitedMap[r.uid])) &&
      corridorCandlesBlown;
    applyLightingMood(allDone ? 'celebration' : 'corridor');

    // قاعدة الخروج الحاسمة: ترجع أسماء إلى نفس الباب في الممر بالضبط!
    const spot = lastCorridorPos || corridorZone?.getSpawnAtStart() || { x: 0, z: 1.6, yaw: 0 };
    if (playerAvatar) {
      playerAvatar.root.position.set(spot.x, 0, spot.z);
      playerAvatar.root.rotation.y =
        typeof spot.playerFacing === 'number' ? spot.playerFacing : Math.PI;
      playerAvatar.setPose('idle');
      controls.setYaw(typeof spot.yaw === 'number' ? spot.yaw : 0);
    }

    setState({ currentZone: 'corridor' });
    syncRoomChecklistUI();
    playChime('success');
  }

  function exitCorridorToLobby() {
    if (activeModalId) closeModal(activeModalId);
    disposeFriendRoom();
    hideAllZones();
    lobby.root.visible = true;
    activeZoneName = 'lobby';
    applyLightingMood('palace');

    if (playerAvatar) {
      playerAvatar.root.position.set(0, 0, 7.6);
      playerAvatar.root.rotation.y = Math.PI;
      playerAvatar.setPose('idle');
    }
    controls.setYaw(0);

    setState({ currentZone: 'lobby' });
    syncRoomChecklistUI();
    playChime('success');
    showToast('عدتِ إلى بهو الأبواب السبعة.', 'info', 2200);
  }

  // ==================== التنقل: غرفة الزائر الشخصية (المرحلة 3) ====================
  async function enterVisitorRoom() {
    const st = getState();
    if (!st.user || st.needsOnboarding) return;

    const door19 = st.doorsSnapshot.find((d) => d.age === 19);
    if (st.user.role === 'asmaa' && door19?.status === 'locked') {
      showToast(
        'غرف الزوار مغلقة حتى 25 يناير 2027 بتوقيت السيرفر — مفاجآت أصحابك قيد التجهيز.',
        'info',
        3800
      );
      return;
    }

    // إذا كان يوم 25 يناير مفتوحاً لأسماء، نُدخلها ممر الأصحاب مباشرة عند ضغط الزر!
    if (st.user.role === 'asmaa' && door19?.status === 'open') {
      enterCorridor(ACTIVE_ROOM_YEAR, { isMemoryMode: false });
      return;
    }

    const ownerName = getActiveOwnerName();
    try {
      showToast('جاري تحميل غرفتك...', 'info', 1800);
      const savedRoom = await getVisitorRoom(ACTIVE_ROOM_YEAR, st.user.uid, { includeMedia: true });
      currentRoomData = savedRoom;

      if (!visitorRoom || visitorRoomOwnerUid !== st.user.uid) {
        if (visitorRoom) {
          scene.remove(visitorRoom.root);
          visitorRoom.dispose();
        }
        visitorRoom = createVisitorRoomZone(textures, {
          ownerName,
          initialData: savedRoom,
          mode: 'edit',
          exitLabel: 'العودة للبهو ↩',
        });
        visitorRoomOwnerUid = st.user.uid;
        scene.add(visitorRoom.root);
      } else {
        visitorRoom.applyRoomData(savedRoom, ownerName);
      }

      if (seatedBench) standUpFromBench();
      hideAllZones();
      visitorRoom.root.visible = true;
      activeZoneName = 'visitorRoom';
      applyLightingMood('room');

      if (playerAvatar) {
        playerAvatar.root.position.set(0, 0, 2.6);
        playerAvatar.root.rotation.y = Math.PI;
        playerAvatar.setPose('idle');
      }
      controls.setYaw(0);

      setState({ currentZone: 'visitorRoom', dockCollapsed: true });
      syncRoomChecklistUI();
      playChime('open');

      const editable = isRoomEditable();
      showToast(
        editable
          ? 'أهلاً بك في غرفتك! اقترب من البراويز أو الراديو أو اللوح للتجهيز.'
          : 'غرفتك مفتوحة الآن في وضع القراءة فقط (بعد 25 يناير 2027).',
        'success',
        3600
      );
    } catch (err) {
      console.error('Enter visitor room error:', err);
      showToast('تعذّر تحميل بيانات غرفتك حالياً.', 'error');
    }
  }

  function exitVisitorRoom({ silent = false } = {}) {
    if (activeModalId) closeModal(activeModalId);
    hideAllZones();
    lobby.root.visible = true;
    activeZoneName = 'lobby';
    applyLightingMood('palace');

    if (playerAvatar) {
      playerAvatar.root.position.set(0, 0, 7.6);
      playerAvatar.root.rotation.y = Math.PI;
      playerAvatar.setPose('idle');
    }
    controls.setYaw(0);

    setState({ currentZone: 'lobby' });
    syncRoomChecklistUI();
    if (!silent) {
      playChime('success');
      showToast('عدت إلى بهو الأبواب السبعة.', 'info', 2200);
    }
  }

  function toggleVisitorRoom() {
    if (activeZoneName === 'hall') {
      exitHallToLobby();
    } else if (activeZoneName === 'friendRoom') {
      exitFriendRoomToCorridor();
    } else if (activeZoneName === 'visitorRoom') {
      exitVisitorRoom();
    } else if (activeZoneName === 'corridor') {
      exitCorridorToLobby();
    } else {
      enterVisitorRoom();
    }
  }

  // ==================== حركات الأفاتار والتفاعل السياقي ====================
  function clearBenchIfNeeded() {
    if (seatedBench) {
      standUpFromBench();
    }
  }

  function triggerWave() {
    if (!playerAvatar) return;
    if (playerAvatar.getPose() === 'sit') {
      seatedBench = null;
    }
    playerAvatar.setPose('wave');
    playerAvatar.showBubble('أهلاً', 2.4);
    syncActiveEmoteUI('wave');
  }

  function triggerSitGround() {
    if (!playerAvatar) return;
    if (playerAvatar.getPose() === 'sitGround') {
      playerAvatar.setPose('idle');
      syncActiveEmoteUI('idle');
      return;
    }
    clearBenchIfNeeded();
    playerAvatar.setPose('sitGround');
    syncActiveEmoteUI('sitGround');
  }

  function triggerJump() {
    if (!playerAvatar) return;
    if (playerAvatar.getPose() === 'sit') {
      seatedBench = null;
    }
    playerAvatar.setPose('jump', { forceRestart: true });
    syncActiveEmoteUI('jump');
  }

  function triggerDanceSolo() {
    if (!playerAvatar) return;
    if (playerAvatar.getPose() === 'danceSolo') {
      playerAvatar.setPose('idle');
      syncActiveEmoteUI('idle');
      return;
    }
    clearBenchIfNeeded();
    playerAvatar.setPose('danceSolo');
    playerAvatar.showBubble('رقصة فردية', 2.2);
    syncActiveEmoteUI('danceSolo');
  }

  function triggerDanceDuo() {
    if (!playerAvatar) return;
    if (playerAvatar.getPose() === 'danceDuo') {
      playerAvatar.setPose('idle');
      syncActiveEmoteUI('idle');
      return;
    }
    clearBenchIfNeeded();
    const remotes = multiplayer.getRemotePlayersInZone(activeZoneName);
    let nearest = null;
    let bestDist = 5.0;
    for (const r of remotes) {
      const d = Math.hypot(r.x - playerAvatar.root.position.x, r.z - playerAvatar.root.position.z);
      if (d < bestDist) {
        bestDist = d;
        nearest = r;
      }
    }
    if (nearest) {
      const angle = Math.atan2(
        nearest.x - playerAvatar.root.position.x,
        nearest.z - playerAvatar.root.position.z
      );
      playerAvatar.root.rotation.y = angle;
      showToast(`رقصة ثنائية مع ${nearest.displayName}!`, 'success', 2800);
    } else {
      showToast('رقصة ثنائية! اقترب من صديق ليشاركك الإيقاع.', 'info', 2800);
    }
    playerAvatar.setPose('danceDuo');
    playerAvatar.showBubble('رقصة ثنائية', 2.5);
    syncActiveEmoteUI('danceDuo');
  }

  function triggerDanceGroup(shouldBroadcast = true) {
    if (!playerAvatar) return;
    if (shouldBroadcast && playerAvatar.getPose() === 'danceGroup') {
      playerAvatar.setPose('idle');
      syncActiveEmoteUI('idle');
      return;
    }
    clearBenchIfNeeded();
    playerAvatar.setPose('danceGroup');
    playerAvatar.showBubble('رقصة جماعية!', 2.8);
    syncActiveEmoteUI('danceGroup');
    hideGroupDanceBanner();
    if (shouldBroadcast) {
      const st = getState();
      multiplayer.broadcastGroupDance(activeZoneName, st.profile?.displayName || st.user?.displayName || 'صديق');
      showToast('تم إرسال دعوة الرقصة الجماعية للجميع!', 'success', 2800);
    }
  }

  for (const btn of emoteButtons) {
    btn.addEventListener('click', () => {
      const em = btn.dataset.emote;
      if (em === 'sitGround') triggerSitGround();
      else if (em === 'jump') triggerJump();
      else if (em === 'danceSolo') triggerDanceSolo();
      else if (em === 'danceDuo') triggerDanceDuo();
      else if (em === 'danceGroup') triggerDanceGroup(true);
    });
  }

  function triggerToggleTorch() {
    if (!playerAvatar) return;
    const next = !playerAvatar.isTorchEnabled();
    playerAvatar.setTorchEnabled(next);
    setTorchButtonState(next);
    showToast(
      next ? 'تم إشعال الشعلة.' : 'تم إطفاء الشعلة.',
      'info',
      2000
    );
  }

  function triggerToggleTorchPower() {
    torchPowerMode = torchPowerMode === 'strong' ? 'calm' : 'strong';
    playerAvatar?.setTorchPower(torchPowerMode);
    setTorchPowerButtonState(torchPowerMode, true);
    showToast(
      torchPowerMode === 'strong'
        ? 'تم ضبط الشعلة على الوضع القوي.'
        : 'تم ضبط الشعلة على الوضع الهادئ المريح للعين.',
      'info',
      2200
    );
  }

  function openCandlesProgressModal() {
    renderCandlesListModal(corridorRooms, corridorVisitedMap);
    openModal('candles-modal');
  }

  function standUpFromBench() {
    if (!playerAvatar || !seatedBench) return;
    playerAvatar.setPose('idle');
    if (seatedBench.standPos) {
      playerAvatar.root.position.copy(seatedBench.standPos);
      playerAvatar.root.rotation.y =
        typeof seatedBench.standYaw === 'number' ? seatedBench.standYaw : seatedBench.seatYaw;
    } else {
      playerAvatar.root.position.set(
        seatedBench.position.x + Math.sin(seatedBench.seatYaw) * 0.95,
        0,
        seatedBench.position.z + Math.cos(seatedBench.seatYaw) * 0.95
      );
    }
    seatedBench = null;
  }

  function handleDoorAction(door) {
    if (!door) return;
    if (door.status === 'locked') {
      const hint =
        door.age === 19 && getState().user?.role !== 'asmaa'
          ? ' يمكنك الآن الضغط على «غرفتي» لتجهيز صورك ورسالتك.'
          : '';
      showToast(
        `${door.title} مقفل حالياً — المتبقي: ${door.countdownText} (يُفتح ${door.openDateLabel} بتوقيت القاهرة من السيرفر).${hint}`,
        'info',
        4200
      );
    } else if (door.status === 'open') {
      // فتح ممر الأصحاب بالشعلة فوراً عند حلول 25 يناير (أو المعاينة)
      enterCorridor(door.year, { isMemoryMode: false });
    } else {
      // أرشيف منطقة الذكريات: فتح ممر الذكريات مباشرة لتلك السنة!
      enterCorridor(door.year, { isMemoryMode: true });
    }
  }

  function executeInteract(item) {
    if (!item || activeModalId) return;

    // تفاعلات ممر الأصحاب
    if (item.type === 'corridorExit') {
      exitCorridorToLobby();
      return;
    }
    if (item.type === 'friendDoor') {
      const roomMeta = corridorRooms.find((r) => r.uid === item.roomUid);
      if (roomMeta) enterFriendRoom(roomMeta);
      return;
    }
    if (item.type === 'cakeDoor') {
      const snap = getState();
      if (!allCandlesLit(snap)) {
        const remaining = getRemainingCandlesCount(snap);
        showToast(
          `يتبقى ${remaining} شموع لفتح التورتة وقاعة الاحتفال — اتبعي النجمة الذهبية أولاً.`,
          'warning',
          4000
        );
        openCandlesProgressModal();
        return;
      }
      if (!corridorCandlesBlown) {
        openBlowModal();
        return;
      }
      // أُطفئت الشموع بالفعل: إعادة فتح رسالة هاشم الملكية والتأكد من فتح الباب المزدوج
      corridorZone?.setDoubleDoorOpen(true);
      openHashemMessageScroll();
      return;
    }

    // تفاعلات داخل غرفة الزائر أو الصاحب
    if (item.type === 'roomExit') {
      if (isFriendVisitMode()) {
        exitFriendRoomToCorridor();
      } else {
        exitVisitorRoom();
      }
      return;
    }
    if (item.type === 'frame') {
      openPhotoModal(item.frameIndex);
      return;
    }
    if (item.type === 'radio') {
      openVoiceModal();
      return;
    }
    if (item.type === 'easel') {
      openLetterModal();
      return;
    }

    // تفاعلات بهو الأبواب السبعة
    if (item.type === 'door') {
      const door = getState().doorsSnapshot.find((d) => d.age === item.age);
      handleDoorAction(door);
      return;
    }

    if (item.type === 'memoryWing') {
      const archived = getMemoryWingDoors(getState());
      if (archived.length > 0) {
        setState({ activeDockTab: 'memories', currentZone: 'memoryWing', dockCollapsed: false });
        showToast(
          `اختر سنة من منطقة الذكريات بالأسفل لاستكشاف ممرها وغرفها بدون قفل.`,
          'success',
          3400
        );
      } else {
        setState({ activeDockTab: 'memories', currentZone: 'memoryWing', dockCollapsed: false });
        showToast(
          'باب منطقة الذكريات يُفتح تلقائياً ابتداءً من 26 يناير 2027 لتُحفظ فيه ذكريات كل سنة.',
          'info',
          3600
        );
      }
      return;
    }

    // تفاعلات قاعة الاحتفال الملكية (المرحلة 6)
    if (item.type === 'hallExit') {
      exitHallToLobby();
      return;
    }
    if (item.type === 'ludoTable') {
      openLudoGame();
      return;
    }
    if (item.type === 'memoryWall') {
      memoryWallController.open({ tab: 'board' });
      return;
    }
    if (item.type === 'djBooth') {
      djBoothController.openDialogue();
      return;
    }
    if ((item.type === 'seat' || item.type === 'bench') && playerAvatar) {
      if (seatedBench?.id === item.id) {
        standUpFromBench();
        showToast('قمت بالوقوف.', 'info', 1800);
        return;
      }

      // حصرية كرسي الملكة لأسماء فقط!
      if (item.exclusiveRole && getState().user?.role !== item.exclusiveRole) {
        playChime('warning');
        showToast('هذا العرش مخصص لأسماء.', 'warning', 3200);
        return;
      }

      seatedBench = item;
      playerAvatar.root.position.copy(item.seatPos);
      playerAvatar.root.rotation.y = item.seatYaw;
      playerAvatar.setPose('sit', { seatY: item.seatY });
      showToast(
        item.exclusiveRole === 'asmaa'
          ? 'جلستِ على عرش الملكة. حرّكي الجويستيك أو اضغطي E للقيام.'
          : 'جلوس مريح! حرّك الجويستيك أو اضغط E للقيام.',
        'success',
        2600
      );
    }
  }

  // نظام التحكم بالكاميرا والشخصية
  const controls = createPlayerControls({
    camera,
    domElement: renderer.domElement,
    joystickZone: document.getElementById('joystick-zone'),
    joystickKnob: document.getElementById('joystick-knob'),
    onInteract: (item) => executeInteract(item),
    onToggleTorch: triggerToggleTorch,
    onWave: triggerWave,
    onStandUp: standUpFromBench,
  });

  function ensurePlayerAvatar(state) {
    if (!state.user || state.needsOnboarding || !state.profile) {
      if (activeModalId) closeModal(activeModalId);
      disposeFriendRoom();
      if (corridorZone) {
        scene.remove(corridorZone.root);
        corridorZone.dispose();
        corridorZone = null;
      }
      if (visitorRoom) {
        scene.remove(visitorRoom.root);
        visitorRoom.dispose();
        visitorRoom = null;
        visitorRoomOwnerUid = '';
        currentRoomData = null;
      }
      activeZoneName = 'lobby';
      lobby.root.visible = true;
      applyLightingMood('palace');
      if (playerAvatar) {
        scene.remove(playerAvatar.root);
        playerAvatar.dispose();
        playerAvatar = null;
        activePlayerKey = '';
        seatedBench = null;
      }
      stopHallMusic();
      djBoothController.stop();
      ludoController?.close();
      chatInitializedVisible = false;
      setChatExpanded(false);
      hideGroupDanceBanner();
      hallChatWidget?.classList.add('hidden');
      stopMemoryWallSync();
      voiceChat.stop();
      chatManager.stop();
      multiplayer.stop();
      if (hallZone) {
        scene.remove(hallZone.root);
        hallZone.dispose();
        hallZone = null;
      }
      controls.setEnabled(false);
      updateInteractPrompt('', false);
      updateRoomChecklist(null, { visible: false });
      updateCandlesCounter(0, 0, false);
      setTorchPowerButtonState(torchPowerMode, false);
      setRoomButtonMode(false);
      return;
    }

    const effectiveRole = state.profile.role || state.user.role || 'visitor';
    const key = `${state.user.uid}|${state.profile.displayName}|${state.profile.avatarColor}|${effectiveRole}|${state.profile.avatarStyle || ''}|${state.profile.gender || ''}`;
    if (key !== activePlayerKey) {
      if (playerAvatar) {
        scene.remove(playerAvatar.root);
        playerAvatar.dispose();
      }
      activePlayerKey = key;
      const defaultTorch = effectiveRole === 'asmaa';
      playerAvatar = createHumanAvatar({
        displayName: state.profile.displayName,
        role: effectiveRole,
        avatarColor: state.profile.avatarColor,
        avatarStyle: state.profile.avatarStyle || '',
        gender: state.profile.gender || '',
        textures,
        withTorch: defaultTorch,
      });
      playerAvatar.setTorchPower(torchPowerMode);
      playerAvatar.root.position.set(0, 0, 7.6);
      playerAvatar.root.rotation.y = Math.PI;
      scene.add(playerAvatar.root);
      controls.setYaw(0);
      setTorchButtonState(defaultTorch);
      seatedBench = null;
      const syncedUser = { ...state.user, role: effectiveRole };
      multiplayer.start(syncedUser, { ...state.profile, role: effectiveRole });
      chatManager.start(syncedUser, { ...state.profile, role: effectiveRole });
      voiceChat.start(syncedUser.uid);
      startMemoryWallSync(syncedUser.uid);
      djBoothController.start();
    }

    if (hallChatWidget) {
      hallChatWidget.classList.remove('hidden');
      if (!chatInitializedVisible) {
        chatInitializedVisible = true;
        const shouldAutoExpand = window.innerWidth > 768 && window.innerHeight > 540;
        setChatExpanded(shouldAutoExpand);
      }
    }

    controls.setEnabled(!activeModalId);
  }

  function formatInteractLabel(item) {
    if (!item) return '';
    const editable = isRoomEditable();
    const visiting = isFriendVisitMode();

    if (item.type === 'corridorExit') return 'العودة إلى البهو';
    if (item.type === 'friendDoor') {
      const done = Boolean(corridorVisitedMap[item.roomUid]);
      return done ? `زيارة ${item.ownerName} مجدداً` : `دخول غرفة ${item.ownerName}`;
    }
    if (item.type === 'cakeDoor') {
      const snap = getState();
      if (!allCandlesLit(snap)) {
        const rem = getRemainingCandlesCount(snap);
        return `التورتة الملكية (يتبقى ${rem} شموع)`;
      }
      if (!corridorCandlesBlown) return 'انفخي شموع التورتة';
      return 'إعادة قراءة رسالة هاشم';
    }

    if (item.type === 'roomExit') return visiting ? 'رجوع للممر' : 'العودة إلى البهو';
    if (item.type === 'frame') {
      return editable ? 'علّق / غيّر الصورة' : 'عرض الصورة بحجم كبير';
    }
    if (item.type === 'radio') {
      if (visiting) return `شغّل رسالة ${activeFriendMeta?.ownerName || 'الصديق'}`;
      return editable ? 'سجّل رسالة صوتية' : 'استماع للرسالة الصوتية';
    }
    if (item.type === 'easel') {
      return editable ? 'اكتب رسالتك لأسماء' : 'قراءة الرسالة كاملة';
    }
    if (item.type === 'hallExit') return 'العودة إلى البهو';
    if (item.type === 'ludoTable') return 'بدء جولة لودو';
    if (item.type === 'memoryWall') return 'حائط ذكريات أسماء';
    if (item.type === 'djBooth') return 'التحدث مع الـ DJ';
    if (item.type === 'seat') {
      if (seatedBench?.id === item.id) return 'قيام';
      if (item.exclusiveRole && getState().user?.role !== item.exclusiveRole) {
        return 'كرسي الملكة (لأسماء فقط)';
      }
      return item.exclusiveRole === 'asmaa' ? 'الجلوس على عرش الملكة' : 'اجلس';
    }
    if (item.type === 'bench') {
      return seatedBench?.id === item.id ? 'قيام' : item.label;
    }
    if (item.type === 'memoryWing') {
      const count = getMemoryWingDoors(getState()).length;
      return count > 0 ? 'دخول منطقة الذكريات' : 'باب الذكريات (26 يناير)';
    }
    if (item.type === 'door') {
      const door = getState().doorsSnapshot.find((d) => d.age === item.age);
      if (door?.status === 'open') return `دخول ممر ${door.title}`;
      if (door?.status === 'archived') return `ذكريات ${door.title}`;
      return `فحص ${door?.title || item.label}`;
    }
    return item.label || 'تفاعل';
  }

  const onResize = () => {
    const w = container.clientWidth || window.innerWidth;
    const h = Math.max(1, container.clientHeight || window.innerHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    currentDpr = Math.min(window.devicePixelRatio || 1, getPowerMaxDpr());
    renderer.setPixelRatio(currentDpr);
  };
  window.addEventListener('resize', onResize);

  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }

  let frameId = 0;
  let disposed = false;
  let elapsedSec = 0;
  let lastTs = performance.now();
  // متابعة سلاسة الإطارات وضبط الدقة تلقائياً على الأجهزة الضعيفة بدون تخصيص ذاكرة
  let perfFrameCount = 0;
  let perfAccumSec = 0;
  let lastBgRenderTs = 0;
  const targetMaxDpr = () => Math.min(window.devicePixelRatio || 1, getPowerMaxDpr());

  function afterDraw(cb) {
    const gl = renderer.getContext();
    if (gl && typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    } else {
      frameId = window.setTimeout(cb, 80);
    }
  }

  function tick() {
    if (disposed) return;
    if (document.hidden) {
      frameId = window.setTimeout(tick, 250);
      return;
    }
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
    lastTs = now;
    elapsedSec += dt;

    const st = getState();
    const activeZoneObj =
      activeZoneName === 'hall' && hallZone
        ? hallZone
        : activeZoneName === 'corridor' && corridorZone
          ? corridorZone
          : activeZoneName === 'friendRoom' && friendRoomZone
            ? friendRoomZone
            : activeZoneName === 'visitorRoom' && visitorRoom
              ? visitorRoom
              : lobby;

    if (activeZoneName === 'lobby') {
      lobby.update(dt, elapsedSec, st.doorsSnapshot);
    } else if (activeZoneName === 'hall' && hallZone) {
      hallZone.updateDjVisuals?.(djBoothController.getVisualSnapshot());
      hallZone.update(dt, elapsedSec);
    }

    if (playerAvatar && st.user && !st.needsOnboarding) {
      const syncBeatSec = getEffectiveNowMs() / 1000;
      const res = controls.update(dt, playerAvatar.root, playerAvatar, activeZoneObj);
      playerAvatar.update(dt, res.moveSpeed, syncBeatSec);
      currentInteractable = res.nearestInteractable;

      const curPose = playerAvatar.getPose();
      syncActiveEmoteUI(curPose);

      // مزامنة موقع وحالة اللاعب المحلي مع الأونلاين كل ~170ms عند الحركة أو تغيّر الوضعية أو الصوت
      const animState = seatedBench
        ? 'sit'
        : curPose === 'sitGround' ||
            curPose === 'wave' ||
            curPose === 'jump' ||
            curPose === 'danceSolo' ||
            curPose === 'danceDuo' ||
            curPose === 'danceGroup'
          ? curPose
          : res.moveSpeed > 0.12
            ? 'walk'
            : 'idle';
      multiplayer.sendSnapshot({
        x: playerAvatar.root.position.x,
        y: playerAvatar.root.position.y,
        z: playerAvatar.root.position.z,
        yaw: playerAvatar.root.rotation.y,
        animState,
        jumpSeq: playerAvatar.getJumpSeq(),
        isSpeaking: voiceChat.isSpeaking(),
        zone: activeZoneName,
        seatId: seatedBench?.seatId || '',
      });
      multiplayer.updateRemoteAvatars(dt, activeZoneName, syncBeatSec);

      if (activeZoneName === 'corridor' && corridorZone) {
        corridorZone.update(
          dt,
          elapsedSec,
          playerAvatar.root.position,
          playerAvatar.isTorchEnabled(),
          torchPowerMode
        );
      } else if (activeZoneName === 'friendRoom' && friendRoomZone) {
        friendRoomZone.update(dt, elapsedSec, currentInteractable, playerAvatar.root.position);
      } else if (activeZoneName === 'visitorRoom' && visitorRoom) {
        visitorRoom.update(dt, elapsedSec, currentInteractable, playerAvatar.root.position);
      }

      if (ludoFocusActive && activeZoneName === 'hall' && hallZone) {
        // انزلاق سلس للكاميرا نحو طاولة اللودو مع إبقاء جو القاعة في الخلفية!
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _ludoCamTarget.x, 3.2, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _ludoCamTarget.y, 3.2, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _ludoCamTarget.z, 3.2, dt);
        camera.lookAt(_ludoLookAt);
        updateInteractPrompt('', false);
      } else if (climaxActive && activeZoneName === 'corridor' && corridorZone) {
        climaxElapsed += dt;
        const cakeZ = corridorZone.endZ + 2.45;
        const pullT = Math.min(1, climaxElapsed / 3.0);
        const eased = 1 - Math.pow(1 - pullT, 3);
        _climaxCamTarget.set(
          Math.sin(elapsedSec * 0.45) * 0.65 * eased,
          2.05 + eased * 1.45,
          cakeZ + 3.4 + eased * 2.55
        );
        _climaxLookAt.set(0, 1.85 + eased * 0.35, cakeZ - 0.3);
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _climaxCamTarget.x, 3.0, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _climaxCamTarget.y, 3.0, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _climaxCamTarget.z, 3.0, dt);
        camera.lookAt(_climaxLookAt);

        if (climaxElapsed >= 3.2 && !climaxScrollOpened) {
          climaxScrollOpened = true;
          openHashemMessageScroll();
        }
        updateInteractPrompt('', false);
      } else if (currentInteractable && !activeModalId) {
        updateInteractPrompt(formatInteractLabel(currentInteractable), true);
      } else {
        updateInteractPrompt('', false);
      }
    } else {
      // كاميرا سينمائية ناعمة تستعرض بهو الأبواب السبعة على شاشة الدخول
      _loginCamTarget.set(Math.sin(elapsedSec * 0.2) * 3.2, 4.35 + Math.cos(elapsedSec * 0.16) * 0.25, 9.4);
      camera.position.x = THREE.MathUtils.damp(camera.position.x, _loginCamTarget.x, 1.8, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, _loginCamTarget.y, 1.8, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, _loginCamTarget.z, 1.8, dt);
      camera.lookAt(_loginLookAt);
      updateInteractPrompt('', false);
    }

      // تقليل استهلاك البطارية عند فتح اللودو أو في الوضع الاقتصادي
      const minIntervalMs = ludoFocusActive ? 66 : powerMode === 'eco' ? 33 : 0;
      const shouldRenderNow = minIntervalMs === 0 || now - lastBgRenderTs >= minIntervalMs;
      if (shouldRenderNow) {
        renderer.render(scene, camera);
        lastBgRenderTs = now;

        // ضبط ديناميكي تلقائي للوضع والدقة عند هبوط الإطارات تحت 25fps
        if (!isSoftwareGl && !ludoFocusActive) {
          perfFrameCount += 1;
          perfAccumSec += dt;
          if (perfAccumSec >= 1.8) {
            const avgFps = perfFrameCount / perfAccumSec;
            const cap = targetMaxDpr();
            if (avgFps < 25 && powerMode !== 'eco') {
              const fallbackMode = powerMode === 'high' ? 'balanced' : 'eco';
              applyPowerMode(fallbackMode, { notify: false });
              if (!autoDowngradedNoticeSent) {
                autoDowngradedNoticeSent = true;
                showToast('تم تخفيض جودة العرض تلقائياً للحفاظ على سلاسة الجهاز.', 'info', 2800);
              }
            } else if (avgFps < 38 && currentDpr > minAdaptiveDpr) {
              currentDpr = Math.max(minAdaptiveDpr, Number((currentDpr - 0.15).toFixed(2)));
              renderer.setPixelRatio(currentDpr);
            } else if (avgFps > 55 && currentDpr < cap) {
              currentDpr = Math.min(cap, Number((currentDpr + 0.1).toFixed(2)));
              renderer.setPixelRatio(currentDpr);
            }
            perfFrameCount = 0;
            perfAccumSec = 0;
          }
        }
      }

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
  }

  tick();

  function dispose() {
    disposed = true;
    cancelAnimationFrame(frameId);
    clearTimeout(frameId);
    stopVoiceRecorderOnly();
    stopMicBlowDetectorOnly();
    stopHashemTypewriter();
    stopPlaybackWaveformLoop();
    clearPendingVoiceUrl();
    window.removeEventListener('resize', onResize);
    btnPowerMode?.removeEventListener('click', onPowerModeClick);
    renderer.domElement.removeEventListener('pointerdown', onCanvasPointerDownForWall);
    renderer.domElement.removeEventListener('pointerup', onCanvasPointerUpForWall);
    renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
    renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
    controls.dispose();
    if (playerAvatar) {
      playerAvatar.dispose();
      playerAvatar = null;
    }
    stopHallMusic();
    djBoothController.dispose();
    ludoController?.dispose();
    stopMemoryWallSync();
    memoryWallController.dispose();
    voiceChat.dispose();
    chatManager.dispose();
    multiplayer.dispose();
    hideGroupDanceBanner();
    if (hallZone) {
      hallZone.dispose();
      hallZone = null;
    }
    disposeFriendRoom();
    if (corridorZone) {
      corridorZone.dispose();
      corridorZone = null;
    }
    if (visitorRoom) {
      visitorRoom.dispose();
      visitorRoom = null;
    }
    lobby.dispose();
    textures.dispose();
    envTex.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  }

  return {
    ensurePlayerAvatar,
    handleDoorAction,
    enterCorridor,
    enterHall,
    openLudoGame,
    toggleOfflineMode: () => {
      const next = !multiplayer.isOffline();
      multiplayer.setOfflineMode(next);
      showToast(
        next
          ? 'تم تفعيل الوضع الهادئ (أوفلاين) لتوفير حصة Firebase المجانية.'
          : 'تم تفعيل المزامنة الأونلاين مع الأصحاب.',
        'info',
        2600
      );
    },
    triggerWave,
    triggerToggleTorch,
    triggerToggleTorchPower,
    openCandlesProgressModal,
    toggleVisitorRoom,
    syncRoomChecklistUI,
    refreshDjAudioSettings: () => djBoothController.refreshAudioSettings(),
    triggerCurrentInteract: () => executeInteract(currentInteractable),
    preloadCorridorProgress: async (year = ACTIVE_ROOM_YEAR) => {
      try {
        const [rooms, visitedMap, celebration] = await Promise.all([
          listRoomsByYear(year),
          getVisitedRooms(year),
          getCelebrationState(year),
        ]);
        corridorRooms = rooms;
        corridorVisitedMap = visitedMap || {};
        corridorCandlesBlown = Boolean(celebration?.candlesBlown);
        syncCorridorStateCounts(corridorRooms, corridorVisitedMap, corridorCandlesBlown);
      } catch (err) {
        console.warn('preloadCorridorProgress skipped:', err);
      }
    },
    dispose,
  };
}

/**
 * نقطة التشغيل الرئيسية للتطبيق
 */
async function bootstrap() {
  document.getElementById('btn-error-retry')?.addEventListener('click', () => {
    window.location.reload();
  });

  setBootProgress(10, 'جارٍ بدء تشغيل عالم أسماء...');

  const container = document.getElementById('canvas-container');
  try {
    if (container) {
      appEngine = createPalaceEngine(container);
    }
  } catch (err) {
    console.error('WebGL init error:', err);
    showErrorBoundary(
      'تعذّر تشغيل محرك الرسوميات ثلاثي الأبعاد (WebGL) على هذا المتصفح. جرّب تحديث المتصفح أو الضغط على إعادة المحاولة.'
    );
    return;
  }

  setBootProgress(82, 'جارٍ ربط الواجهة والبيانات...');

  initUI({
    onSaveOnboarding: async (profileDraft) => {
      const currentUser = getState().user;
      if (!currentUser) return;
      try {
        const saved = await saveUserProfile(currentUser, profileDraft);
        setState({
          user: { ...currentUser, role: saved.role },
          profile: saved,
          needsOnboarding: false,
          currentZone: 'lobby',
          dockCollapsed: true,
        });
        showToast(
          saved.role === 'asmaa'
            ? `أهلاً بكِ يا ${saved.displayName} - صاحبة الحفلة! يمكنكِ التجوّل نحو الأبواب أو القاعة.`
            : `أهلاً بك في قصر أسماء يا ${saved.displayName}. يمكنك دخول «غرفتي» أو التجوّل نحو الأبواب.`,
          'success',
          3600
        );
      } catch (err) {
        console.error('Save profile error:', err);
        showToast(err.message || 'تعذّر حفظ بيانات البطاقة الملكية.', 'error');
      }
    },

    onDoorSelected: (door) => {
      appEngine?.handleDoorAction(door);
    },

    onOpenMemoryYear: (year) => {
      appEngine?.enterCorridor(year, { isMemoryMode: true });
    },

    onPreviewChanged: () => {
      appEngine?.syncRoomChecklistUI();
    },

    onMuteChanged: (muted) => {
      setMuted(muted);
      setState({ isMuted: Boolean(muted) });
      appEngine?.refreshDjAudioSettings?.();
    },

    onVolumeChanged: (vol) => {
      const applied = setMusicVolume(vol);
      setState({ musicVolume: applied, isMuted: applied <= 0 });
      appEngine?.refreshDjAudioSettings?.();
    },

    onToggleOfflineClick: () => {
      appEngine?.toggleOfflineMode();
    },

    onInteractClick: () => {
      appEngine?.triggerCurrentInteract();
    },

    onWaveClick: () => {
      appEngine?.triggerWave();
    },

    onTorchClick: () => {
      appEngine?.triggerToggleTorch();
    },

    onToggleTorchPower: () => {
      appEngine?.triggerToggleTorchPower();
    },

    onCandlesCounterClick: () => {
      appEngine?.openCandlesProgressModal();
    },

    onToggleRoomClick: () => {
      appEngine?.toggleVisitorRoom();
    },

    onOpenHallClick: () => {
      appEngine?.enterHall();
    },

    onOpenLudoClick: () => {
      appEngine?.openLudoGame();
    },
  });

  subscribe((snapshot) => {
    renderUI(snapshot);
    appEngine?.ensurePlayerAvatar(snapshot);
  });

  onAuthChanged(async (authUser) => {
    if (!authUser) {
      setState({
        authReady: true,
        user: null,
        profile: null,
        needsOnboarding: false,
      });
      return;
    }

    if (getState().backendMode === 'firebase') {
      // لا نحجب تحميل الملف الشخصي انتظاراً لفحص التوقيت؛ RTDB يحدّثه تلقائياً عبر .info/serverTimeOffset
      syncServerTime().catch(() => {});
    }

    let existingProfile = null;
    try {
      existingProfile = await getUserProfile(authUser.uid);
    } catch (err) {
      console.warn('[Auth] Could not load user profile right now:', err?.message || err);
      showToast(
        err?.message || 'تعذّر الاتصال بقاعدة البيانات مؤقتاً — يمكنك إكمال الإعداد أو المحاولة لاحقاً.',
        'warning',
        4500
      );
      prepareOnboardingForUser(authUser);
      setState({
        authReady: true,
        user: authUser,
        profile: null,
        needsOnboarding: true,
      });
      return;
    }

    if (existingProfile && existingProfile.onboardingDone) {
      const effectiveRole = existingProfile.role || authUser.role || 'visitor';
      setState({
        authReady: true,
        user: { ...authUser, role: effectiveRole },
        profile: { ...existingProfile, role: effectiveRole },
        needsOnboarding: false,
        currentZone: 'lobby',
        dockCollapsed: true,
      });
      if (existingProfile.fromOfflineCache) {
        showToast('تم تحميل ملفك مؤقتاً بسبب ضعف الاتصال بـ Firestore.', 'warning', 3800);
      }
      // تحميل عدد الغرف وحالة الشموع والنفخ فور تسجيل الدخول لتحديث أقفال القاعة واللودو بعد Refresh
      try {
        await appEngine?.preloadCorridorProgress(ACTIVE_ROOM_YEAR);
      } catch (err) {
        console.warn('[Corridor] preload progress skipped:', err?.message || err);
      }
      showToast(`مرحباً بعودتك يا ${existingProfile.displayName}`, 'success', 2600);
    } else {
      prepareOnboardingForUser(authUser);
      setState({
        authReady: true,
        user: authUser,
        profile: null,
        needsOnboarding: true,
      });
    }
  });

  unlockAudioOnFirstGesture();
  try {
    const mode = await initBackend();
    if (mode === 'mock') {
      console.info('[عالم أسماء] يعمل في الوضع المحلي التجريبي (USE_MOCK = true).');
    }
  } catch (err) {
    console.error('Backend init error:', err);
    showToast(err?.message || 'خطأ اتصال بـ Firebase. راجع وحدة التحكم (Console).', 'error', 5500);
  }

  clockIntervalId = window.setInterval(() => {
    tickClock();
  }, 1000);

  hideBootLoader();

  window.__ASMAA_APP__ = {
    dispose() {
      if (clockIntervalId) clearInterval(clockIntervalId);
      appEngine?.dispose();
    },
  };
}

bootstrap().catch((err) => {
  console.error('Fatal bootstrap error:', err);
  showErrorBoundary('حدث خطأ غير متوقع أثناء تحميل التطبيق. اضغط إعادة المحاولة.');
});
