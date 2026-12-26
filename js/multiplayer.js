/**
 * عالم أسماء — رحلة الـ 19
 * js/multiplayer.js — مزامنة أونلاين لحظية بين الأجهزة والشبكات عبر Firebase Realtime Database
 * - المسار: `presence/{uid}` (مع `lastSeen: serverTimestamp()`)
 * - تفعيل `onDisconnect(userPresenceRef).remove()` فوراً عند الاتصال
 * - مراقبة `.info/connected` لإعادة تسجيل التواجد تلقائياً بعد انقطاع الإنترنت
 * - عدّاد "متصل (X)" يحسب جميع اللاعبين الفعليين (بمن فيهم اللاعب الحالي) النشطين خلال آخر 20 ثانية
 * - تخفيف الإرسال (Throttle كل 150–200ms عند الحركة فقط) + Interpolation سلس
 */

import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';
import { createHumanAvatar } from './avatar.js';
import { MULTIPLAYER_CONFIG, USE_MOCK } from './config.js';
import { formatFirebaseError, getFirebaseInternals } from './firebase.js';
import { getEffectiveNowMs } from './state.js';

const MOCK_MP_CHANNEL = 'asmaa_world_mp_v1';
const MOCK_MP_STORAGE_KEY = 'asmaa_world_mp_presence_v1';

function wrapAngleDiff(target, current) {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

/**
 * إنشاء مدير التواجد الأونلاين والمزامنة اللحظية
 */
export function createMultiplayerManager(options = {}) {
  const {
    scene,
    textures,
    onCountChange = () => {},
    onStatusChange = () => {},
    onError = () => {},
    onGroupDanceInvite = () => {},
    onPresencePeersChange = () => {},
    onOnlinePlayersChange = () => {},
  } = options;

  const SYNC_INTERVAL_MS = MULTIPLAYER_CONFIG.syncIntervalMs || 170;
  const HEARTBEAT_MS = MULTIPLAYER_CONFIG.heartbeatIntervalMs || 6000;
  const STALE_TIMEOUT_MS = MULTIPLAYER_CONFIG.staleTimeoutMs || 20000;
  const MAX_REMOTE_PLAYERS = MULTIPLAYER_CONFIG.maxRemotePlayers || 20;

  let started = false;
  let offlineMode = false;
  let localUser = null;
  let localProfile = null;
  let transportMode = USE_MOCK ? 'mock' : 'rtdb';
  let rtdbConnected = false;

  // معرّف جلسة فريد للتاب في وضع Mock فقط
  const sessionId = `${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
  let localKey = '';

  // مراجع Firebase RTDB
  let rtdbPresenceRef = null;
  let rtdbSelfRef = null;
  let rtdbConnectedRef = null;
  let rtdbGroupDanceRef = null;
  let rtdbUnsub = null;
  let rtdbConnectedUnsub = null;
  let rtdbGroupDanceUnsub = null;
  let lastGroupDanceStartedAt = 0;
  let lastPeerUidsKey = '';
  let lastOnlineSig = '';
  let localListeningInfo = {
    mode: 'hall', // 'hall' | 'solo' | 'private'
    trackTitle: '',
    sessionId: '',
  };

  // مراجع Mock BroadcastChannel (فقط إذا USE_MOCK = true)
  let channel = null;
  let staleTimerId = 0;

  // تتبع آخر حالة أُرسلت (للإرسال عند الحركة فقط وتوفير حصة Spark)
  let lastSendTs = 0;
  let lastHeartbeatTs = 0;
  let lastSentSignature = '';
  let lastLocalSnap = null;
  let selfPresencePresent = false;

  // خريطة التواجد الفعلي في السيرفر (جميع اللاعبين بمن فيهم المحلي)
  const presenceLastSeenMap = new Map();

  // بيانات اللاعبين عن بُعد للعرض ثلاثي الأبعاد
  const remotePlayers = new Map();
  let lastReportedCount = -1;
  let lastZoneRef = 'lobby';
  let seatsLookupFn = () => null;

  function setSeatsLookup(fn) {
    seatsLookupFn = typeof fn === 'function' ? fn : () => null;
  }

  function getServerNowMs() {
    return getEffectiveNowMs();
  }

  function getActivePresenceCount() {
    if (offlineMode || !started || !localUser) return 0;
    const now = getServerNowMs();
    let count = 0;
    const countedKeys = new Set();

    for (const [key, seenMs] of presenceLastSeenMap.entries()) {
      if (now - seenMs <= STALE_TIMEOUT_MS) {
        countedKeys.add(key);
        count += 1;
      }
    }

    // في لحظة الاتصال قبل وصول أول لقطة من السيرفر، نحسب اللاعب المحلي نفسه بمجرد نجاح اتصاله
    if (transportMode === 'rtdb' && rtdbConnected && !countedKeys.has(localKey)) {
      if (selfPresencePresent) count += 1;
    } else if (transportMode === 'mock' && !countedKeys.has(localKey)) {
      count += 1;
    }

    return count;
  }

  function emitCountIfChanged() {
    const c = getActivePresenceCount();
    if (c !== lastReportedCount) {
      lastReportedCount = c;
      onCountChange(c);
    }
    const uids = [];
    for (const entry of remotePlayers.values()) {
      const uid = entry.data?.uid;
      if (uid && uid !== localUser?.uid) uids.push(uid);
    }
    uids.sort();
    const key = uids.join(',');
    if (key !== lastPeerUidsKey) {
      lastPeerUidsKey = key;
      onPresencePeersChange(uids);
    }
    const onlineList = getOnlinePlayers();
    const onlineSig = onlineList
      .map((p) => `${p.uid}|${p.displayName}|${p.zone}|${p.listeningMode}|${p.listeningTrack}|${p.privateSessionId}`)
      .join(';');
    if (onlineSig !== lastOnlineSig) {
      lastOnlineSig = onlineSig;
      onOnlinePlayersChange(onlineList);
    }
  }

  function getOnlinePlayers() {
    const now = getServerNowMs();
    const byUid = new Map();
    for (const entry of remotePlayers.values()) {
      const uid = String(entry.data?.uid || '');
      if (!uid || uid === localUser?.uid) continue;
      if (now - Number(entry.lastSeen || 0) > STALE_TIMEOUT_MS) continue;
      const modeRaw = String(entry.data?.listeningMode || 'hall');
      const listeningMode = modeRaw === 'solo' || modeRaw === 'private' ? modeRaw : 'hall';
      byUid.set(uid, {
        uid,
        displayName: String(entry.data?.displayName || 'صديق').slice(0, 28),
        role: String(entry.data?.role || 'visitor'),
        zone: String(entry.zone || entry.data?.zone || 'lobby'),
        listeningMode,
        listeningTrack: String(entry.data?.listeningTrack || '').slice(0, 100),
        privateSessionId: String(entry.data?.privateSessionId || '').slice(0, 80),
        lastSeen: Number(entry.lastSeen || 0),
      });
    }
    return Array.from(byUid.values()).sort((a, b) => {
      const aScore = a.listeningMode === 'solo' ? 0 : (a.listeningMode === 'private' ? 1 : 2);
      const bScore = b.listeningMode === 'solo' ? 0 : (b.listeningMode === 'private' ? 1 : 2);
      if (aScore !== bScore) return aScore - bScore;
      return a.displayName.localeCompare(b.displayName, 'ar');
    });
  }

  function disposeRemoteEntry(entry) {
    if (!entry) return;
    if (entry.avatar) {
      scene?.remove(entry.avatar.root);
      try {
        entry.avatar.dispose();
      } catch {
        // ignore
      }
      entry.avatar = null;
    }
  }

  function clearAllRemotes() {
    for (const entry of remotePlayers.values()) {
      disposeRemoteEntry(entry);
    }
    remotePlayers.clear();
    presenceLastSeenMap.clear();
    selfPresencePresent = false;
    emitCountIfChanged();
  }

  function upsertRemoteData(key, payload) {
    if (!key || !payload || offlineMode) return;
    const lastSeen = Number(payload.lastSeen || 0);
    const now = getServerNowMs();
    const isFresh = lastSeen > 0 && now - lastSeen <= STALE_TIMEOUT_MS;

    if (!isFresh) {
      presenceLastSeenMap.delete(key);
      if (key !== localKey) removeRemote(key);
      else {
        selfPresencePresent = false;
        emitCountIfChanged();
      }
      return;
    }

    presenceLastSeenMap.set(key, lastSeen);

    if (key === localKey) {
      selfPresencePresent = true;
      emitCountIfChanged();
      return;
    }

    let entry = remotePlayers.get(key);
    const nextX = Number(payload.x ?? 0);
    const nextY = Number(payload.y ?? 0);
    const nextZ = Number(payload.z ?? 0);
    const nextYaw = Number(payload.yaw ?? Math.PI);
    const nextZone = String(payload.zone || 'lobby');
    const nextAnim = String(payload.animState || 'idle');
    const nextSeatId = payload.seatId ? String(payload.seatId) : '';
    const nextName = String(payload.displayName || 'صديق').slice(0, 24);
    const nextRole = String(payload.role || 'visitor');
    const nextColor = String(payload.avatarColor || '#2c7a7b');
    const nextStyle = String(payload.avatarStyle || '');
    const nextGender = String(payload.gender || '');
    const nextVisualKey = `${nextName}|${nextRole}|${nextColor}|${nextStyle}|${nextGender}`;

    if (!entry) {
      if (remotePlayers.size >= MAX_REMOTE_PLAYERS) return;
      const avatar = createHumanAvatar({
        displayName: nextName,
        role: nextRole,
        avatarColor: nextColor,
        avatarStyle: nextStyle,
        gender: nextGender,
        textures,
        withTorch: nextRole === 'asmaa' && nextZone === 'corridor',
      });
      avatar.root.position.set(nextX, nextY, nextZ);
      avatar.root.rotation.y = nextYaw;
      avatar.root.visible = nextZone === lastZoneRef;
      scene?.add(avatar.root);

      entry = {
        key,
        avatar,
        visualKey: nextVisualKey,
        data: payload,
        curX: nextX,
        curY: nextY,
        curZ: nextZ,
        curYaw: nextYaw,
        targetX: nextX,
        targetY: nextY,
        targetZ: nextZ,
        targetYaw: nextYaw,
        animState: nextAnim,
        jumpSeq: Number(payload.jumpSeq || 0),
        isSpeaking: Boolean(payload.isSpeaking),
        seatId: nextSeatId,
        zone: nextZone,
        lastSeen,
      };
      remotePlayers.set(key, entry);
    } else {
      if (entry.visualKey !== nextVisualKey) {
        disposeRemoteEntry(entry);
        const rebuilt = createHumanAvatar({
          displayName: nextName,
          role: nextRole,
          avatarColor: nextColor,
          avatarStyle: nextStyle,
          gender: nextGender,
          textures,
          withTorch: nextRole === 'asmaa' && nextZone === 'corridor',
        });
        rebuilt.root.position.set(entry.curX, entry.curY, entry.curZ);
        rebuilt.root.rotation.y = entry.curYaw;
        rebuilt.root.visible = nextZone === lastZoneRef;
        scene?.add(rebuilt.root);
        entry.avatar = rebuilt;
        entry.visualKey = nextVisualKey;
      }
      entry.data = payload;
      entry.targetX = nextX;
      entry.targetY = nextY;
      entry.targetZ = nextZ;
      entry.targetYaw = nextYaw;
      entry.animState = nextAnim;
      const incomingJumpSeq = Number(payload.jumpSeq || 0);
      if (nextAnim === 'jump' && incomingJumpSeq !== entry.jumpSeq) {
        entry.jumpSeq = incomingJumpSeq;
        entry.avatar?.setPose('jump', { forceRestart: true });
      } else {
        entry.jumpSeq = incomingJumpSeq;
      }
      entry.isSpeaking = Boolean(payload.isSpeaking);
      entry.seatId = nextSeatId;
      entry.zone = nextZone;
      entry.lastSeen = lastSeen;
      if (entry.avatar) {
        entry.avatar.setTorchEnabled(nextRole === 'asmaa' && nextZone === 'corridor');
        entry.avatar.setSpeaking(entry.isSpeaking);
      }
    }

    emitCountIfChanged();
  }

  function removeRemote(key) {
    presenceLastSeenMap.delete(key);
    const entry = remotePlayers.get(key);
    if (!entry) {
      emitCountIfChanged();
      return;
    }
    disposeRemoteEntry(entry);
    remotePlayers.delete(key);
    emitCountIfChanged();
  }

  function pruneStaleRemotes() {
    const now = getServerNowMs();
    for (const [key, seenMs] of Array.from(presenceLastSeenMap.entries())) {
      if (now - seenMs > STALE_TIMEOUT_MS) {
        presenceLastSeenMap.delete(key);
        if (key === localKey) selfPresencePresent = false;
      }
    }
    for (const [key, entry] of Array.from(remotePlayers.entries())) {
      if (now - entry.lastSeen > STALE_TIMEOUT_MS) {
        disposeRemoteEntry(entry);
        remotePlayers.delete(key);
      }
    }
    emitCountIfChanged();
  }

  function buildPayload(snap, useServerTs = false) {
    const fbInfo = getFirebaseInternals();
    const serverTs =
      useServerTs && fbInfo.modules?.rtdbMod?.serverTimestamp
        ? fbInfo.modules.rtdbMod.serverTimestamp()
        : Date.now();

    return {
      uid: localUser.uid,
      displayName: String(localProfile.displayName || localUser.displayName || 'صديق').slice(0, 24),
      role: localProfile.role || localUser.role || 'visitor',
      gender: localProfile.gender || '',
      avatarStyle: localProfile.avatarStyle || '',
      avatarColor: localProfile.avatarColor || '#2c7a7b',
      zone: snap?.zone || lastZoneRef || 'lobby',
      x: Number(((snap?.x) || 0).toFixed(2)),
      y: Number(((snap?.y) || 0).toFixed(2)),
      z: Number(((snap?.z) || 0).toFixed(2)),
      yaw: Number(((snap?.yaw) || Math.PI).toFixed(2)),
      animState: snap?.animState || 'idle',
      jumpSeq: Number(snap?.jumpSeq || 0),
      isSpeaking: Boolean(snap?.isSpeaking),
      seatId: snap?.seatId || '',
      listeningMode: localListeningInfo.mode || 'hall',
      listeningTrack: String(localListeningInfo.trackTitle || '').slice(0, 100),
      privateSessionId: String(localListeningInfo.sessionId || '').slice(0, 80),
      lastSeen: serverTs,
    };
  }

  function writeRtdbSelf(snap, force = false) {
    if (!started || offlineMode || transportMode !== 'rtdb' || !rtdbSelfRef || !localUser || !localProfile) {
      return;
    }
    const fbInfo = getFirebaseInternals();
    const setFn = fbInfo.modules?.rtdbMod?.set;
    if (!setFn) return;

    const payload = buildPayload(snap || lastLocalSnap, true);
    setFn(rtdbSelfRef, payload)
      .then(() => {
        selfPresencePresent = true;
        presenceLastSeenMap.set(localKey, getServerNowMs());
        emitCountIfChanged();
      })
      .catch((err) => {
        console.error('[MP RTDB] Failed to write presence:', err);
        if (force) {
          onError(formatFirebaseError(err, 'تعذّر تسجيل التواجد الأونلاين في RTDB'));
        }
      });
  }

  function registerDisconnectAndPublish() {
    if (!rtdbSelfRef || offlineMode || !started) return;
    const fbInfo = getFirebaseInternals();
    const { onDisconnect } = fbInfo.modules?.rtdbMod || {};
    if (onDisconnect) {
      onDisconnect(rtdbSelfRef)
        .remove()
        .catch((err) => {
          console.warn('[MP RTDB] onDisconnect warning:', err?.code || err);
        });
    }
    lastSentSignature = '';
    lastHeartbeatTs = 0;
    writeRtdbSelf(lastLocalSnap, true);
  }

  // ==================== التخزين الخفيف للوضع المحلي (فقط إذا USE_MOCK = true) ====================
  function readMockPresenceMap() {
    try {
      const raw = localStorage.getItem(MOCK_MP_STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  function writeMockPresenceMap(map) {
    try {
      localStorage.setItem(MOCK_MP_STORAGE_KEY, JSON.stringify(map));
    } catch {
      // ignore storage quota errors
    }
  }

  function writeMockSelf(payload) {
    const map = readMockPresenceMap();
    const now = Date.now();
    for (const [k, v] of Object.entries(map)) {
      if (!v || now - Number(v.lastSeen || 0) > STALE_TIMEOUT_MS) {
        delete map[k];
      }
    }
    if (payload) map[localKey] = payload;
    else delete map[localKey];
    writeMockPresenceMap(map);
  }

  function hydrateFromMockStorage() {
    if (!USE_MOCK || offlineMode) return;
    const map = readMockPresenceMap();
    for (const [key, data] of Object.entries(map)) {
      upsertRemoteData(key, data);
    }
  }

  function sendLeaveSignal() {
    if (!localKey) return;
    try {
      if (transportMode === 'rtdb' && rtdbSelfRef) {
        const fbInfo = getFirebaseInternals();
        fbInfo.modules?.rtdbMod?.remove?.(rtdbSelfRef).catch?.(() => {});
      } else if (USE_MOCK) {
        writeMockSelf(null);
        channel?.postMessage({ type: 'leave', key: localKey });
      }
    } catch {
      // ignore
    }
  }

  function disconnectTransport() {
    if (staleTimerId) {
      clearInterval(staleTimerId);
      staleTimerId = 0;
    }

    sendLeaveSignal();

    const fbInfo = getFirebaseInternals();
    const offFn = fbInfo.modules?.rtdbMod?.off;

    if (rtdbUnsub && rtdbPresenceRef && offFn) {
      try { offFn(rtdbPresenceRef, 'value', rtdbUnsub); } catch { /* ignore */ }
    }
    if (rtdbConnectedUnsub && rtdbConnectedRef && offFn) {
      try { offFn(rtdbConnectedRef, 'value', rtdbConnectedUnsub); } catch { /* ignore */ }
    }
    if (rtdbGroupDanceUnsub && rtdbGroupDanceRef && offFn) {
      try { offFn(rtdbGroupDanceRef, 'value', rtdbGroupDanceUnsub); } catch { /* ignore */ }
    }
    rtdbUnsub = null;
    rtdbConnectedUnsub = null;
    rtdbGroupDanceUnsub = null;
    rtdbPresenceRef = null;
    rtdbSelfRef = null;
    rtdbConnectedRef = null;
    rtdbGroupDanceRef = null;
    rtdbConnected = false;

    if (channel) {
      try { channel.close(); } catch { /* ignore */ }
      channel = null;
    }
  }

  function connectTransport() {
    if (!started || offlineMode || !localUser || !localProfile) return;

    const fbInfo = getFirebaseInternals();
    const canUseRtdb =
      fbInfo.mode === 'firebase' &&
      fbInfo.rtdb &&
      fbInfo.modules?.rtdbMod?.ref &&
      fbInfo.modules?.rtdbMod?.set &&
      fbInfo.modules?.rtdbMod?.onValue;

    if (fbInfo.mode === 'firebase') {
      if (!canUseRtdb) {
        const msg = 'Realtime Database غير مهيأة لمزامنة التواجد الأونلاين.';
        console.error('[MP RTDB]', msg);
        onError(msg);
        onStatusChange({ mode: 'error', transport: 'rtdb' });
        return;
      }

      transportMode = 'rtdb';
      const { ref, onValue } = fbInfo.modules.rtdbMod;

      // المسار المطلوب مباشرةً: presence/{uid}
      rtdbPresenceRef = ref(fbInfo.rtdb, 'presence');
      rtdbSelfRef = ref(fbInfo.rtdb, `presence/${localKey}`);
      rtdbConnectedRef = ref(fbInfo.rtdb, '.info/connected');

      // مراقبة حالة الاتصال لإعادة تسجيل التواجد و onDisconnect تلقائياً عند كل إعادة اتصال
      rtdbConnectedUnsub = (snap) => {
        const isConn = snap.val() === true;
        rtdbConnected = isConn;
        if (isConn && started && !offlineMode) {
          registerDisconnectAndPublish();
          onStatusChange({ mode: 'online', transport: 'rtdb' });
        } else if (!offlineMode) {
          onStatusChange({ mode: 'connecting', transport: 'rtdb' });
        }
        emitCountIfChanged();
      };
      onValue(rtdbConnectedRef, rtdbConnectedUnsub, (err) => {
        console.error('[MP RTDB] .info/connected listener error:', err);
        onError(formatFirebaseError(err, 'خطأ اتصال بمراقبة التواجد'));
      });

      // الاستماع الفوري لجميع المتصلين في presence/
      rtdbUnsub = (snap) => {
        if (offlineMode) return;
        const val = snap?.val?.() || {};
        const incomingKeys = new Set(Object.keys(val));

        for (const key of Array.from(presenceLastSeenMap.keys())) {
          if (!incomingKeys.has(key)) {
            presenceLastSeenMap.delete(key);
            if (key === localKey) selfPresencePresent = false;
          }
        }
        for (const key of Array.from(remotePlayers.keys())) {
          if (!incomingKeys.has(key)) removeRemote(key);
        }
        for (const [key, data] of Object.entries(val)) {
          upsertRemoteData(key, data);
        }
        emitCountIfChanged();
      };

      onValue(rtdbPresenceRef, rtdbUnsub, (err) => {
        console.error('[MP RTDB] presence listener error:', err);
        const msg = formatFirebaseError(err, 'تعذّرت قراءة قائمة المتصلين (presence)');
        onError(msg);
        onStatusChange({ mode: 'error', transport: 'rtdb' });
      });

      // الاستماع لدعوات الرقصة الجماعية المتزامنة
      rtdbGroupDanceRef = ref(fbInfo.rtdb, 'worldEvents/groupDance');
      rtdbGroupDanceUnsub = (snap) => {
        if (offlineMode || !started) return;
        const val = snap?.val?.();
        if (!val || !val.startedAt) return;
        const startedAt = Number(val.startedAt || 0);
        const expiresAt = Number(val.expiresAt || 0);
        const now = getServerNowMs();
        if (startedAt <= lastGroupDanceStartedAt) return;
        if (expiresAt > 0 && now > expiresAt) return;
        lastGroupDanceStartedAt = startedAt;
        if (val.senderUid && val.senderUid === localUser?.uid) return;
        onGroupDanceInvite({
          senderUid: String(val.senderUid || ''),
          senderName: String(val.senderName || 'صديق'),
          zone: String(val.zone || 'lobby'),
          startedAt,
          expiresAt,
        });
      };
      onValue(rtdbGroupDanceRef, rtdbGroupDanceUnsub, () => {
        // rules may not yet be republished; ignore softly
      });

      staleTimerId = window.setInterval(pruneStaleRemotes, 4000);
      return;
    }

    // فقط إذا كان USE_MOCK = true يدوياً
    if (!USE_MOCK) return;
    transportMode = 'mock';
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel(MOCK_MP_CHANNEL);
        channel.onmessage = (event) => {
          if (offlineMode) return;
          const msg = event?.data;
          if (!msg || !msg.key || msg.key === localKey) return;
          if (msg.type === 'presence') {
            upsertRemoteData(msg.key, msg.payload);
          } else if (msg.type === 'leave') {
            removeRemote(msg.key);
          } else if (msg.type === 'ping') {
            lastSentSignature = '';
            lastHeartbeatTs = 0;
          }
        };
        channel.postMessage({ type: 'ping', key: localKey });
      }
    } catch {
      // ignore
    }

    hydrateFromMockStorage();
    staleTimerId = window.setInterval(() => {
      pruneStaleRemotes();
      hydrateFromMockStorage();
    }, 3500);
    onStatusChange({ mode: 'online', transport: 'mock' });
  }

  function handleBeforeUnload() {
    sendLeaveSignal();
  }

  function start(user, profile) {
    if (!user || !profile) return;
    localUser = user;
    localProfile = profile;
    const fbInfo = getFirebaseInternals();
    localKey = fbInfo.mode === 'firebase' ? user.uid : `${user.uid}_${sessionId}`;
    started = true;
    lastSentSignature = '';
    lastHeartbeatTs = 0;
    lastLocalSnap = { x: 0, y: 0, z: 7.6, yaw: Math.PI, animState: 'idle', zone: lastZoneRef, seatId: '' };

    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('pagehide', handleBeforeUnload);

    if (!offlineMode) {
      connectTransport();
    } else {
      onStatusChange({ mode: 'offline', transport: 'none' });
    }
  }

  function stop() {
    started = false;
    window.removeEventListener('beforeunload', handleBeforeUnload);
    window.removeEventListener('pagehide', handleBeforeUnload);
    disconnectTransport();
    clearAllRemotes();
    localUser = null;
    localProfile = null;
  }

  function setOfflineMode(nextOffline) {
    const target = Boolean(nextOffline);
    if (offlineMode === target) return;
    offlineMode = target;

    if (offlineMode) {
      disconnectTransport();
      clearAllRemotes();
      onStatusChange({ mode: 'offline', transport: 'none' });
    } else if (started && localUser && localProfile) {
      lastSentSignature = '';
      lastHeartbeatTs = 0;
      connectTransport();
    }
  }

  /**
   * إرسال حالة اللاعب المحلي فقط عند الحركة/تغيّر الحالة كل 150–200ms (أو نبضة هادئة كل 6 ثوانٍ)
   */
  function sendSnapshot(snap) {
    if (!started || offlineMode || !localUser || !localProfile || !snap) return;

    lastLocalSnap = snap;
    const now = performance.now();
    const x = Number((snap.x || 0).toFixed(2));
    const y = Number((snap.y || 0).toFixed(2));
    const z = Number((snap.z || 0).toFixed(2));
    const yaw = Number((snap.yaw || 0).toFixed(2));
    const animState = snap.animState || 'idle';
    const jumpSeq = Number(snap.jumpSeq || 0);
    const isSpeaking = Boolean(snap.isSpeaking);
    const zone = snap.zone || 'lobby';
    const seatId = snap.seatId || '';
    lastZoneRef = zone;

    const sig = `${x}|${y}|${z}|${yaw}|${animState}|${jumpSeq}|${isSpeaking ? 1 : 0}|${zone}|${seatId}|${localListeningInfo.mode}|${localListeningInfo.trackTitle}|${localListeningInfo.sessionId}`;
    const movedOrChanged = sig !== lastSentSignature;
    const dueForHeartbeat = now - lastHeartbeatTs >= HEARTBEAT_MS;

    if (!movedOrChanged && !dueForHeartbeat) return;
    if (movedOrChanged && now - lastSendTs < SYNC_INTERVAL_MS) return;

    lastSendTs = now;
    lastHeartbeatTs = now;
    lastSentSignature = sig;

    if (transportMode === 'rtdb') {
      if (!rtdbConnected) return;
      writeRtdbSelf({ x, y, z, yaw, animState, jumpSeq, isSpeaking, zone, seatId }, false);
    } else if (USE_MOCK) {
      const payload = buildPayload({ x, y, z, yaw, animState, jumpSeq, isSpeaking, zone, seatId }, false);
      writeMockSelf(payload);
      presenceLastSeenMap.set(localKey, Date.now());
      channel?.postMessage({ type: 'presence', key: localKey, payload });
      emitCountIfChanged();
    }
  }

  function setListeningInfo({ mode = 'hall', trackTitle = '', sessionId = '' } = {}) {
    const cleanMode = mode === 'solo' || mode === 'private' ? mode : 'hall';
    const cleanTrack = String(trackTitle || '').slice(0, 100);
    const cleanSession = String(sessionId || '').slice(0, 80);
    if (
      localListeningInfo.mode === cleanMode &&
      localListeningInfo.trackTitle === cleanTrack &&
      localListeningInfo.sessionId === cleanSession
    ) {
      return;
    }
    localListeningInfo = { mode: cleanMode, trackTitle: cleanTrack, sessionId: cleanSession };
    lastSentSignature = '';
    lastHeartbeatTs = 0;
    if (started && !offlineMode && localUser && localProfile && lastLocalSnap) {
      if (transportMode === 'rtdb' && rtdbConnected) {
        writeRtdbSelf(lastLocalSnap, false);
      } else if (USE_MOCK) {
        const payload = buildPayload(lastLocalSnap, false);
        writeMockSelf(payload);
        presenceLastSeenMap.set(localKey, Date.now());
        channel?.postMessage({ type: 'presence', key: localKey, payload });
        emitCountIfChanged();
      }
    }
  }

  /**
   * تحديث وتحريك الأصحاب عن بُعد بـ Interpolation سلس ومطابقة دقيقة لوضعية الجلوس على الكراسي
   */
  function updateRemoteAvatars(dt, localZone, syncBeatSec = null) {
    lastZoneRef = localZone;
    if (offlineMode) return;

    for (const entry of remotePlayers.values()) {
      const av = entry.avatar;
      if (!av) continue;

      const visibleInZone = entry.zone === localZone;
      av.root.visible = visibleInZone;
      if (!visibleInZone) continue;

      const dist = Math.hypot(entry.targetX - entry.curX, entry.targetZ - entry.curZ);
      if (dist > 4.5) {
        entry.curX = entry.targetX;
        entry.curY = entry.targetY;
        entry.curZ = entry.targetZ;
        entry.curYaw = entry.targetYaw;
      } else {
        entry.curX = THREE.MathUtils.damp(entry.curX, entry.targetX, 9.5, dt);
        entry.curY = THREE.MathUtils.damp(entry.curY, entry.targetY, 10, dt);
        entry.curZ = THREE.MathUtils.damp(entry.curZ, entry.targetZ, 9.5, dt);
        const diff = wrapAngleDiff(entry.targetYaw, entry.curYaw);
        entry.curYaw += diff * (1 - Math.exp(-10 * dt));
      }

      av.setSpeaking(Boolean(entry.isSpeaking));

      if (entry.animState === 'sit' && entry.seatId) {
        const seatMeta = seatsLookupFn(entry.seatId);
        if (seatMeta) {
          av.root.position.copy(seatMeta.seatPos);
          av.root.rotation.y = seatMeta.seatYaw;
          av.setPose('sit', { seatY: seatMeta.seatY });
          av.update(dt, 0, syncBeatSec);
          continue;
        }
      }

      av.root.position.set(entry.curX, entry.curY, entry.curZ);
      av.root.rotation.y = entry.curYaw;

      const approxSpeed = entry.animState === 'walk' || dist > 0.14 ? 2.4 : 0;
      const curAvPose = av.getPose();
      if (entry.animState === 'sit') {
        av.setPose('sit', { seatY: 0.48 });
      } else if (entry.animState === 'sitGround') {
        av.setPose('sitGround');
      } else if (entry.animState === 'wave') {
        av.setPose('wave');
      } else if (entry.animState === 'danceSolo') {
        av.setPose('danceSolo');
      } else if (entry.animState === 'danceDuo') {
        av.setPose('danceDuo');
      } else if (entry.animState === 'danceGroup') {
        av.setPose('danceGroup');
      } else if (entry.animState === 'jump') {
        if (curAvPose !== 'jump') av.setPose('jump');
      } else if (curAvPose !== 'idle' && curAvPose !== 'jump') {
        av.setPose('idle');
      }

      av.update(dt, approxSpeed, syncBeatSec);
    }
  }

  function broadcastGroupDance(zone, senderName) {
    if (!started || offlineMode || !localUser) return;
    const fbInfo = getFirebaseInternals();
    if (fbInfo.mode !== 'firebase' || !fbInfo.rtdb || !fbInfo.modules?.rtdbMod?.set) return;
    const { ref, set } = fbInfo.modules.rtdbMod;
    const now = getServerNowMs();
    lastGroupDanceStartedAt = now;
    set(ref(fbInfo.rtdb, 'worldEvents/groupDance'), {
      senderUid: localUser.uid,
      senderName: String(senderName || localProfile?.displayName || 'صديق').slice(0, 28),
      zone: String(zone || lastZoneRef || 'lobby'),
      startedAt: now,
      expiresAt: now + 35000,
    }).catch((err) => {
      console.warn('[MP RTDB] groupDance broadcast warning:', err?.code || err);
    });
  }

  function getRemotePlayersInZone(zone) {
    const list = [];
    for (const entry of remotePlayers.values()) {
      if (entry.zone === zone && entry.avatar) {
        list.push({
          uid: entry.data?.uid || entry.key,
          displayName: entry.data?.displayName || 'صديق',
          x: entry.curX,
          y: entry.curY,
          z: entry.curZ,
          animState: entry.animState,
        });
      }
    }
    return list;
  }

  function showRemoteBubble(uid, text, durationSec = 4.0) {
    if (!uid || !text) return;
    for (const entry of remotePlayers.values()) {
      if (entry.data?.uid === uid && entry.avatar) {
        entry.avatar.showBubble(text, durationSec);
      }
    }
  }

  function dispose() {
    stop();
  }

  return {
    start,
    stop,
    setOfflineMode,
    isOffline: () => offlineMode,
    getTransportMode: () => transportMode,
    getOnlineCount: getActivePresenceCount,
    setSeatsLookup,
    sendSnapshot,
    setListeningInfo,
    getOnlinePlayers,
    updateRemoteAvatars,
    broadcastGroupDance,
    getRemotePlayersInZone,
    showRemoteBubble,
    dispose,
  };
}
