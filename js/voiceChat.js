/**
 * عالم أسماء — رحلة الـ 19
 * js/voiceChat.js — دردشة صوتية لحظية بين اللاعبين عبر WebRTC P2P
 * Signaling مجاني عبر Firebase Realtime Database (`voiceSignals/{targetUid}/{msgId}`)
 * بدون الحاجة إلى Firebase Storage أو خوادم مدفوعة.
 */

import { formatFirebaseError, getFirebaseInternals } from './firebase.js';

const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

const SPEAKING_RMS_THRESHOLD = 0.032;
const SPEAKING_HOLD_MS = 380;

export function createVoiceChatManager(options = {}) {
  const {
    onMicStateChange = () => {},
    onSpeakingChange = () => {},
    onError = () => {},
  } = options;

  let started = false;
  let localUid = '';
  let localStream = null;
  let micEnabled = false;
  let isSpeaking = false;
  let lastVoiceAboveTs = 0;

  let audioCtx = null;
  let analyser = null;
  let analyserData = null;
  let meterTimerId = 0;

  let signalRef = null;
  let signalHandler = null;

  let remoteAudioContainer = null;
  const peers = new Map(); // remoteUid -> { pc, audioEl, pendingIce: [], makingOffer, remoteConnected }
  let activePeerUids = new Set();

  function ensureAudioContainer() {
    if (remoteAudioContainer && document.body.contains(remoteAudioContainer)) {
      return remoteAudioContainer;
    }
    const el = document.createElement('div');
    el.id = 'voice-chat-audio-pool';
    el.style.display = 'none';
    el.setAttribute('aria-hidden', 'true');
    document.body.appendChild(el);
    remoteAudioContainer = el;
    return el;
  }

  function unlockAudioPlayback() {
    for (const peer of peers.values()) {
      if (peer.audioEl && peer.audioEl.srcObject && peer.audioEl.paused) {
        peer.audioEl.play().catch(() => {});
      }
    }
  }

  function emitMicState() {
    onMicStateChange({
      enabled: micEnabled,
      speaking: micEnabled && isSpeaking,
      hasStream: Boolean(localStream),
      peerCount: peers.size,
    });
  }

  function setSpeakingInternal(next) {
    const val = Boolean(next && micEnabled);
    if (val === isSpeaking) return;
    isSpeaking = val;
    onSpeakingChange(isSpeaking);
    emitMicState();
  }

  function startVolumeMeter(stream) {
    stopVolumeMeter();
    try {
      const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextCtor) return;
      audioCtx = new AudioContextCtor();
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
      const src = audioCtx.createMediaStreamSource(stream);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.5;
      src.connect(analyser);
      analyserData = new Uint8Array(analyser.frequencyBinCount);

      meterTimerId = window.setInterval(() => {
        if (!micEnabled || !analyser || !analyserData) {
          setSpeakingInternal(false);
          return;
        }
        analyser.getByteTimeDomainData(analyserData);
        let sumSq = 0;
        for (let i = 0; i < analyserData.length; i++) {
          const centered = (analyserData[i] - 128) / 128;
          sumSq += centered * centered;
        }
        const rms = Math.sqrt(sumSq / analyserData.length);
        const now = performance.now();
        if (rms >= SPEAKING_RMS_THRESHOLD) {
          lastVoiceAboveTs = now;
          setSpeakingInternal(true);
        } else if (now - lastVoiceAboveTs > SPEAKING_HOLD_MS) {
          setSpeakingInternal(false);
        }
      }, 90);
    } catch (err) {
      console.warn('[VoiceChat] Audio meter unavailable:', err);
    }
  }

  function stopVolumeMeter() {
    if (meterTimerId) {
      clearInterval(meterTimerId);
      meterTimerId = 0;
    }
    if (audioCtx) {
      try { audioCtx.close().catch(() => {}); } catch { /* ignore */ }
      audioCtx = null;
    }
    analyser = null;
    analyserData = null;
  }

  function sendSignal(targetUid, type, payload = {}) {
    if (!started || !localUid || !targetUid || targetUid === localUid) return;
    const fbInfo = getFirebaseInternals();
    if (fbInfo.mode !== 'firebase' || !fbInfo.rtdb || !fbInfo.modules?.rtdbMod?.push) return;
    const { ref, push, set } = fbInfo.modules.rtdbMod;
    try {
      const msgRef = push(ref(fbInfo.rtdb, `voiceSignals/${targetUid}`));
      set(msgRef, {
        from: localUid,
        type,
        ...payload,
        createdAt: Date.now(),
      }).catch((err) => {
        console.warn('[VoiceChat] Signal send warning:', err?.code || err);
      });
    } catch (err) {
      console.warn('[VoiceChat] Signal send error:', err);
    }
  }

  function attachLocalTrackToPeer(peer) {
    if (!peer?.pc) return;
    const audioTrack = localStream?.getAudioTracks?.()[0] || null;
    const senders = peer.pc.getSenders();
    const audioSender = senders.find((s) => s.track && s.track.kind === 'audio') || senders.find((s) => !s.track);
    if (audioTrack) {
      if (audioSender) {
        audioSender.replaceTrack(audioTrack).catch(() => {});
      } else {
        try {
          peer.pc.addTrack(audioTrack, localStream);
        } catch (err) {
          console.warn('[VoiceChat] addTrack warning:', err);
        }
      }
    }
  }

  function createPeer(remoteUid) {
    if (!remoteUid || remoteUid === localUid) return null;
    const existing = peers.get(remoteUid);
    if (existing) return existing;

    if (typeof RTCPeerConnection === 'undefined') return null;
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });

    const container = ensureAudioContainer();
    const audioEl = document.createElement('audio');
    audioEl.autoplay = true;
    audioEl.playsInline = true;
    audioEl.setAttribute('playsinline', '');
    audioEl.dataset.peerUid = remoteUid;
    container.appendChild(audioEl);

    const peer = {
      uid: remoteUid,
      pc,
      audioEl,
      pendingIce: [],
      makingOffer: false,
      renegotiateNeeded: false,
    };
    peers.set(remoteUid, peer);

    // Ensure peer can receive remote audio even when local user is muted / no mic yet
    if (localStream?.getAudioTracks?.()[0]) {
      attachLocalTrackToPeer(peer);
    } else {
      try {
        pc.addTransceiver('audio', { direction: 'recvonly' });
      } catch {
        // older browser fallback
      }
    }

    pc.ontrack = (event) => {
      const [stream] = event.streams || [];
      if (stream && audioEl.srcObject !== stream) {
        audioEl.srcObject = stream;
        audioEl.play().catch(() => {
          // Will unlock on next user click/touch
        });
      }
    };

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        sendSignal(remoteUid, 'candidate', {
          candidate: event.candidate.toJSON ? event.candidate.toJSON() : {
            candidate: event.candidate.candidate,
            sdpMid: event.candidate.sdpMid,
            sdpMLineIndex: event.candidate.sdpMLineIndex,
          },
        });
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        cleanupPeer(remoteUid);
        if (activePeerUids.has(remoteUid) && started && localUid < remoteUid) {
          initiateOffer(remoteUid);
        }
      }
    };

    emitMicState();
    return peer;
  }

  function cleanupPeer(remoteUid) {
    const peer = peers.get(remoteUid);
    if (!peer) return;
    peers.delete(remoteUid);
    try { peer.pc.ontrack = null; } catch { /* ignore */ }
    try { peer.pc.onicecandidate = null; } catch { /* ignore */ }
    try { peer.pc.onconnectionstatechange = null; } catch { /* ignore */ }
    try { peer.pc.close(); } catch { /* ignore */ }
    if (peer.audioEl) {
      try { peer.audioEl.srcObject = null; } catch { /* ignore */ }
      peer.audioEl.remove();
    }
    emitMicState();
  }

  function cleanupAllPeers() {
    for (const uid of Array.from(peers.keys())) {
      cleanupPeer(uid);
    }
  }

  async function initiateOffer(remoteUid, forceSend = false) {
    const peer = createPeer(remoteUid);
    if (!peer) return;
    if (peer.makingOffer) return;
    if (!forceSend && localUid > remoteUid && !micEnabled) return;
    peer.makingOffer = true;
    try {
      const offer = await peer.pc.createOffer({ offerToReceiveAudio: true });
      await peer.pc.setLocalDescription(offer);
      sendSignal(remoteUid, 'offer', {
        sdp: {
          type: peer.pc.localDescription.type,
          sdp: peer.pc.localDescription.sdp,
        },
      });
    } catch (err) {
      console.warn('[VoiceChat] Offer error:', err);
    } finally {
      peer.makingOffer = false;
    }
  }

  async function renegotiatePeerWithMic(peer) {
    if (!peer?.pc || !localStream) return;
    const track = localStream.getAudioTracks()[0];
    if (!track) return;

    const transceivers = peer.pc.getTransceivers?.() || [];
    const audioTx = transceivers.find((t) => t.receiver?.track?.kind === 'audio' || t.sender?.track?.kind === 'audio');
    if (audioTx && audioTx.direction !== 'sendrecv') {
      audioTx.direction = 'sendrecv';
      try {
        await audioTx.sender.replaceTrack(track);
      } catch {
        attachLocalTrackToPeer(peer);
      }
      await initiateOffer(peer.uid, true);
      return;
    }

    attachLocalTrackToPeer(peer);
    if (peer.pc.signalingState === 'stable') {
      await initiateOffer(peer.uid, true);
    }
  }

  async function flushPendingIce(peer) {
    if (!peer?.pc?.remoteDescription || !peer.pendingIce.length) return;
    const queue = peer.pendingIce.splice(0);
    for (const cand of queue) {
      try {
        await peer.pc.addIceCandidate(new RTCIceCandidate(cand));
      } catch {
        // ignore stale candidate
      }
    }
  }

  async function handleIncomingSignal(msgKey, val) {
    if (!started || !val || !val.from || val.from === localUid) return;

    // Delete consumed signaling message immediately so RTDB stays clean
    const fbInfo = getFirebaseInternals();
    if (fbInfo.mode === 'firebase' && fbInfo.rtdb && fbInfo.modules?.rtdbMod?.remove && msgKey) {
      const { ref, remove } = fbInfo.modules.rtdbMod;
      remove(ref(fbInfo.rtdb, `voiceSignals/${localUid}/${msgKey}`)).catch(() => {});
    }

    const fromUid = String(val.from);
    const type = String(val.type || '');

    // Ignore stale signals older than 30 seconds
    if (val.createdAt && Date.now() - Number(val.createdAt) > 30000) return;

    if (type === 'bye') {
      cleanupPeer(fromUid);
      return;
    }

    if (type === 'offer' && val.sdp) {
      const peer = createPeer(fromUid);
      if (!peer) return;
      try {
        // Handle offer glare safely using UID tie-breaker
        const polite = localUid > fromUid;
        if (peer.pc.signalingState !== 'stable') {
          if (!polite) return;
          await peer.pc.setLocalDescription({ type: 'rollback' }).catch(() => {});
        }
        await peer.pc.setRemoteDescription(new RTCSessionDescription(val.sdp));
        if (localStream?.getAudioTracks?.()[0]) {
          const t = localStream.getAudioTracks()[0];
          const audioTx = (peer.pc.getTransceivers?.() || []).find(
            (tx) => tx.receiver?.track?.kind === 'audio' || tx.sender?.track?.kind === 'audio'
          );
          if (audioTx) {
            audioTx.direction = 'sendrecv';
            await audioTx.sender.replaceTrack(t).catch(() => {});
          } else {
            attachLocalTrackToPeer(peer);
          }
        }
        await flushPendingIce(peer);
        const answer = await peer.pc.createAnswer();
        await peer.pc.setLocalDescription(answer);
        sendSignal(fromUid, 'answer', {
          sdp: {
            type: peer.pc.localDescription.type,
            sdp: peer.pc.localDescription.sdp,
          },
        });
      } catch (err) {
        console.warn('[VoiceChat] Answer error:', err);
      }
      return;
    }

    if (type === 'answer' && val.sdp) {
      const peer = peers.get(fromUid);
      if (!peer) return;
      try {
        if (peer.pc.signalingState === 'have-local-offer') {
          await peer.pc.setRemoteDescription(new RTCSessionDescription(val.sdp));
          await flushPendingIce(peer);
        }
      } catch (err) {
        console.warn('[VoiceChat] Set answer error:', err);
      }
      return;
    }

    if (type === 'candidate' && val.candidate) {
      const peer = createPeer(fromUid);
      if (!peer) return;
      if (peer.pc.remoteDescription) {
        try {
          await peer.pc.addIceCandidate(new RTCIceCandidate(val.candidate));
        } catch {
          // ignore
        }
      } else {
        peer.pendingIce.push(val.candidate);
      }
    }
  }

  function start(uid) {
    if (!uid) return;
    if (started && localUid === uid) return;
    stop();

    started = true;
    localUid = uid;
    window.addEventListener('pointerdown', unlockAudioPlayback, { passive: true });

    const fbInfo = getFirebaseInternals();
    if (fbInfo.mode === 'firebase' && fbInfo.rtdb && fbInfo.modules?.rtdbMod?.onChildAdded) {
      const { ref, onChildAdded } = fbInfo.modules.rtdbMod;
      signalRef = ref(fbInfo.rtdb, `voiceSignals/${localUid}`);
      signalHandler = (snap) => {
        handleIncomingSignal(snap.key, snap.val());
      };
      onChildAdded(signalRef, signalHandler, (err) => {
        console.warn('[VoiceChat] Signaling listener error:', err?.code || err);
        if (err?.code === 'PERMISSION_DENIED') {
          onError(formatFirebaseError(err, 'تعذّر تفعيل إشارات الدردشة الصوتية — تأكد من نشر database.rules.json'));
        }
      });
    }

    emitMicState();
  }

  function syncPeers(remoteUidList = []) {
    if (!started || !localUid) return;
    const nextSet = new Set(remoteUidList.filter((id) => id && id !== localUid));
    activePeerUids = nextSet;

    for (const existingUid of Array.from(peers.keys())) {
      if (!nextSet.has(existingUid)) {
        cleanupPeer(existingUid);
      }
    }

    for (const remoteUid of nextSet) {
      if (!peers.has(remoteUid)) {
        createPeer(remoteUid);
        // Deterministic initiator avoids simultaneous offer glare
        if (localUid < remoteUid) {
          initiateOffer(remoteUid);
        }
      }
    }
  }

  async function toggleMic() {
    if (!started || !localUid) {
      return { ok: false, reason: 'سجّل الدخول أولاً لاستخدام المايك.' };
    }
    unlockAudioPlayback();

    if (micEnabled) {
      micEnabled = false;
      if (localStream) {
        for (const track of localStream.getAudioTracks()) {
          track.enabled = false;
        }
      }
      setSpeakingInternal(false);
      emitMicState();
      return { ok: true, enabled: false };
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      const msg = 'متصفحك لا يدعم تشغيل الميكروفون أو الاتصال غير آمن (HTTPS).';
      onError(msg);
      return { ok: false, reason: msg };
    }

    if (!localStream) {
      try {
        localStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });
      } catch (err) {
        const isDenied =
          err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError';
        if (isDenied) {
          console.warn('[VoiceChat] Microphone permission denied:', err?.message || err);
        } else {
          console.error('[VoiceChat] getUserMedia error:', err);
        }
        const msg = isDenied
          ? 'تم رفض إذن الميكروفون. اضغط على أيقونة القفل بجانب الرابط واسمح بالمايك، أو افتح الموقع في تبويب مستقل.'
          : err?.name === 'NotFoundError'
            ? 'لم يتم العثور على ميكروفون متصل بجهازك.'
            : 'تعذّر تشغيل الميكروفون. تحقق من أذونات الجهاز.';
        onError(msg);
        return { ok: false, reason: msg };
      }
    }

    for (const track of localStream.getAudioTracks()) {
      track.enabled = true;
    }
    micEnabled = true;
    startVolumeMeter(localStream);

    // Renegotiate with active peers so they start receiving our live voice immediately
    for (const peer of peers.values()) {
      renegotiatePeerWithMic(peer);
    }

    emitMicState();
    return { ok: true, enabled: true };
  }

  function stop() {
    started = false;
    micEnabled = false;
    isSpeaking = false;
    stopVolumeMeter();
    window.removeEventListener('pointerdown', unlockAudioPlayback);

    for (const uid of peers.keys()) {
      sendSignal(uid, 'bye', {});
    }
    cleanupAllPeers();

    if (localStream) {
      for (const track of localStream.getTracks()) {
        try { track.stop(); } catch { /* ignore */ }
      }
      localStream = null;
    }

    if (signalRef && signalHandler) {
      try {
        const fbInfo = getFirebaseInternals();
        fbInfo.modules?.rtdbMod?.off?.(signalRef, 'child_added', signalHandler);
      } catch { /* ignore */ }
    }
    signalRef = null;
    signalHandler = null;
    localUid = '';
    activePeerUids.clear();
    onSpeakingChange(false);
    emitMicState();
  }

  return {
    start,
    stop,
    syncPeers,
    toggleMic,
    isMicEnabled: () => micEnabled,
    isSpeaking: () => micEnabled && isSpeaking,
    dispose: stop,
  };
}
