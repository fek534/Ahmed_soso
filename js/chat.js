/**
 * عالم أسماء — رحلة الـ 19
 * js/chat.js — نظام الدردشة اللحظية وفقاعات الإيموجي العائمة
 * يعمل عبر Firebase Realtime Database (`chat/{year}`) بين الأجهزة والشبكات المختلفة.
 * (BroadcastChannel يعمل فقط إذا تم تفعيل USE_MOCK = true يدوياً.)
 */

import { USE_MOCK } from './config.js';
import { formatFirebaseError, getFirebaseInternals } from './firebase.js';

export const QUICK_EMOJIS = Object.freeze(['😂', '❤️', '🔥', '👑', '🎉', '😱', '👏', '🎲']);

const MOCK_CHAT_CHANNEL = 'asmaa_world_chat_v1';
const COOLDOWN_MS = 1200;
const MAX_MESSAGES = 45;

export function createChatManager(options = {}) {
  const {
    year = 2027,
    onMessage = () => {},
    onError = () => {},
  } = options;

  let localUser = null;
  let localProfile = null;
  let lastSendMs = 0;
  let started = false;

  let rtdbChatRef = null;
  let rtdbHandler = null;
  let channel = null;

  const messages = [];
  const seenIds = new Set();

  function ingestMessage(msg) {
    if (!msg || !msg.id || seenIds.has(msg.id)) return;
    seenIds.add(msg.id);
    if (seenIds.size > 160) {
      const oldest = seenIds.values().next().value;
      if (oldest) seenIds.delete(oldest);
    }

    messages.push(msg);
    while (messages.length > MAX_MESSAGES) messages.shift();
    onMessage(msg, messages);
  }

  function start(user, profile) {
    if (!user || !profile) return;
    localUser = user;
    localProfile = profile;
    if (started) return;
    started = true;

    const fbInfo = getFirebaseInternals();
    if (fbInfo.mode === 'firebase') {
      if (!fbInfo.rtdb || !fbInfo.modules?.rtdbMod?.onChildAdded) {
        const msg = 'خدمة Realtime Database غير متاحة للدردشة حالياً.';
        console.error('[Chat RTDB]', msg);
        onError(msg);
        return;
      }

      const { ref, onChildAdded, query, limitToLast } = fbInfo.modules.rtdbMod;
      rtdbChatRef = query
        ? query(ref(fbInfo.rtdb, `chat/${year}`), limitToLast(25))
        : ref(fbInfo.rtdb, `chat/${year}`);

      rtdbHandler = (snap) => {
        const val = snap?.val?.();
        if (val) ingestMessage({ id: snap.key || val.id, ...val });
      };
      onChildAdded(rtdbChatRef, rtdbHandler, (err) => {
        console.error('[Chat RTDB] listener error:', err);
        onError(formatFirebaseError(err, 'تعذّرت قراءة رسائل الدردشة'));
      });
      return;
    }

    if (!USE_MOCK) return;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel(MOCK_CHAT_CHANNEL);
        channel.onmessage = (event) => {
          const msg = event?.data;
          if (msg && msg.type === 'chat_msg' && msg.payload) {
            ingestMessage(msg.payload);
          }
        };
      }
    } catch {
      // ignore
    }
  }

  function stop() {
    started = false;
    if (rtdbChatRef && rtdbHandler) {
      try {
        const fbInfo = getFirebaseInternals();
        fbInfo.modules?.rtdbMod?.off?.(rtdbChatRef, 'child_added', rtdbHandler);
      } catch {
        // ignore
      }
    }
    rtdbChatRef = null;
    rtdbHandler = null;
    if (channel) {
      try { channel.close(); } catch { /* ignore */ }
      channel = null;
    }
  }

  function sendMessage(rawText, kind = 'text') {
    if (!localUser || !localProfile) {
      return { ok: false, reason: 'سجّل الدخول أولاً.' };
    }
    const text = String(rawText || '').trim().slice(0, 120);
    if (!text) return { ok: false, reason: 'اكتب رسالة قصيرة أولاً.' };

    const now = Date.now();
    if (now - lastSendMs < COOLDOWN_MS) {
      return { ok: false, reason: 'انتظر لحظة قبل إرسال رسالة أخرى.' };
    }
    lastSendMs = now;

    const fbInfo = getFirebaseInternals();
    if (fbInfo.mode === 'firebase') {
      if (!fbInfo.rtdb || !fbInfo.modules?.rtdbMod?.push) {
        return { ok: false, reason: 'خدمة الدردشة غير متصلة بالسيرفر.' };
      }
      const { ref, push, set, serverTimestamp } = fbInfo.modules.rtdbMod;
      const msgRef = push(ref(fbInfo.rtdb, `chat/${year}`));
      const id = msgRef.key || `${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      const payload = {
        uid: localUser.uid,
        senderName: String(localProfile.displayName || localUser.displayName || 'صديق').slice(0, 22),
        senderColor: localProfile.avatarColor || '#2c7a7b',
        role: localUser.role || 'visitor',
        text,
        kind, // 'emoji' | 'text'
        createdAt: serverTimestamp ? serverTimestamp() : now,
      };
      // عرض محلي فوري مع منع التكرار عند عودة الحدث من السيرفر بنفس المفتاح id
      ingestMessage({ id, ...payload, createdAt: now });
      set(msgRef, payload).catch((err) => {
        console.error('[Chat RTDB] send error:', err);
        onError(formatFirebaseError(err, 'تعذّر إرسال الرسالة'));
      });
      return { ok: true, payload: { id, ...payload } };
    }

    const payload = {
      id: `${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      uid: localUser.uid,
      senderName: String(localProfile.displayName || localUser.displayName || 'صديق').slice(0, 22),
      senderColor: localProfile.avatarColor || '#2c7a7b',
      role: localUser.role || 'visitor',
      text,
      kind,
      createdAt: now,
    };
    ingestMessage(payload);
    if (USE_MOCK) channel?.postMessage({ type: 'chat_msg', payload });
    return { ok: true, payload };
  }

  function sendEmoji(emoji) {
    return sendMessage(emoji, 'emoji');
  }

  return {
    start,
    stop,
    sendMessage,
    sendEmoji,
    getMessages: () => messages.slice(),
    dispose: stop,
  };
}
