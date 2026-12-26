/**
 * عالم أسماء — رحلة الـ 19
 * js/djTracks.js — قائمة المقطوعات الاحتفالية المدمجة ومحرك التوليد الصوتي المتزامن زمنياً (Web Audio API)
 * يتيح سماع نفس اللحظة والإيقاع لجميع اللاعبين في نفس الوقت دون ملفات خارجية أو أخطاء CORS.
 */

// تحويل أسماء النغمات إلى ترددات Hz بدقة
const NOTE_HZ = {
  REST: 0,
  G2: 98.0, A2: 110.0, B2: 123.47,
  C3: 130.81, D3: 146.83, Eb3: 155.56, E3: 164.81, F3: 174.61, Fs3: 185.0, G3: 196.0, Ab3: 207.65, A3: 220.0, Bb3: 233.08, B3: 246.94,
  C4: 261.63, D4: 293.66, Eb4: 311.13, E4: 329.63, F4: 349.23, Fs4: 369.99, G4: 392.0, Ab4: 415.3, A4: 440.0, Bb4: 466.16, B4: 493.88,
  C5: 523.25, D5: 587.33, Eb5: 622.25, E5: 659.25, F5: 698.46, Fs5: 739.99, G5: 783.99, Ab5: 830.61, A5: 880.0, Bb5: 932.33, B5: 987.77,
  C6: 1046.5, D6: 1174.66, E6: 1318.51,
};

function expandPattern(rawSteps) {
  let cursor = 0;
  const events = [];
  for (const s of rawSteps) {
    const dur = Number(s.d || 0.25);
    events.push({ ...s, t: cursor, d: dur });
    cursor += dur;
  }
  return { events, totalSec: cursor };
}

// 1) عيد ميلاد ملكي (Happy Birthday Music Box Waltz)
const TRACK_1_RAW = [
  { m: 'G4', b: 'C3', c: ['C4', 'E4'], d: 0.28, k: 0.5 },
  { m: 'G4', d: 0.18 },
  { m: 'A4', b: 'G3', d: 0.46, h: 0.35 },
  { m: 'G4', c: ['E4', 'G4'], d: 0.44 },
  { m: 'C5', b: 'F3', c: ['F4', 'A4'], d: 0.46, k: 0.6 },
  { m: 'B4', b: 'G3', c: ['D4', 'G4'], d: 0.82 },
  { m: 'REST', d: 0.14 },

  { m: 'G4', b: 'G3', c: ['D4', 'G4'], d: 0.28, k: 0.5 },
  { m: 'G4', d: 0.18 },
  { m: 'A4', b: 'C3', d: 0.46, h: 0.35 },
  { m: 'G4', c: ['E4', 'G4'], d: 0.44 },
  { m: 'D5', b: 'G3', c: ['F4', 'B4'], d: 0.46, k: 0.6 },
  { m: 'C5', b: 'C3', c: ['E4', 'G4'], d: 0.82 },
  { m: 'REST', d: 0.14 },

  { m: 'G4', b: 'C3', c: ['C4', 'E4'], d: 0.28, k: 0.55 },
  { m: 'G4', d: 0.18 },
  { m: 'G5', b: 'E3', c: ['G4', 'C5'], d: 0.46, h: 0.4 },
  { m: 'E5', c: ['G4', 'C5'], d: 0.44 },
  { m: 'C5', b: 'F3', c: ['F4', 'A4'], d: 0.46, k: 0.6 },
  { m: 'B4', b: 'G3', d: 0.42 },
  { m: 'A4', c: ['F4', 'A4'], d: 0.66 },
  { m: 'REST', d: 0.12 },

  { m: 'F5', b: 'F3', c: ['A4', 'C5'], d: 0.28, k: 0.55 },
  { m: 'F5', d: 0.18 },
  { m: 'E5', b: 'C3', c: ['G4', 'C5'], d: 0.46, h: 0.35 },
  { m: 'C5', c: ['E4', 'G4'], d: 0.44 },
  { m: 'D5', b: 'G3', c: ['F4', 'B4'], d: 0.46, k: 0.65 },
  { m: 'C5', b: 'C3', c: ['E4', 'G4', 'C5'], d: 1.05 },
  { m: 'REST', d: 0.42 },
];

// 2) إيقاع حفلة القصر (Upbeat Synth Pop Celebration — 122 BPM)
const TRACK_2_STEP = 60 / 122 / 2; // eighth note ~0.2459s
const TRACK_2_NOTES = [
  'C5', 'E5', 'G5', 'E5', 'A5', 'G5', 'E5', 'C5',
  'F5', 'A5', 'C6', 'A5', 'G5', 'F5', 'D5', 'B4',
  'C5', 'E5', 'G5', 'C6', 'B5', 'A5', 'G5', 'E5',
  'D5', 'F5', 'A5', 'G5', 'F5', 'E5', 'D5', 'G4',
];
const TRACK_2_BASS = ['C3', 'C3', 'A2', 'A2', 'F3', 'F3', 'G3', 'G3'];
const TRACK_2_CHORDS = [
  ['C4', 'E4', 'G4'],
  ['A3', 'C4', 'E4'],
  ['F3', 'A3', 'C4'],
  ['G3', 'B3', 'D4'],
];
const TRACK_2_RAW = TRACK_2_NOTES.map((n, i) => ({
  m: n,
  b: i % 2 === 0 ? TRACK_2_BASS[Math.floor(i / 4) % TRACK_2_BASS.length] : 'REST',
  c: i % 4 === 0 ? TRACK_2_CHORDS[Math.floor(i / 8) % TRACK_2_CHORDS.length] : null,
  k: i % 4 === 0 ? 0.9 : 0,
  sn: i % 8 === 4 ? 0.45 : 0,
  h: i % 2 === 1 ? 0.38 : 0.16,
  d: TRACK_2_STEP,
}));

// 3) زفّة الفرح الذهبية (Joyful Hijaz-inspired Festive Groove — 116 BPM)
const TRACK_3_STEP = 60 / 116 / 2;
const TRACK_3_NOTES = [
  'D5', 'D5', 'Eb5', 'Fs5', 'G5', 'Fs5', 'Eb5', 'D5',
  'C5', 'D5', 'Eb5', 'D5', 'C5', 'Bb4', 'A4', 'REST',
  'D5', 'Fs5', 'G5', 'A5', 'Bb5', 'A5', 'G5', 'Fs5',
  'G5', 'Fs5', 'Eb5', 'D5', 'Eb5', 'D5', 'D5', 'REST',
];
const TRACK_3_RAW = TRACK_3_NOTES.map((n, i) => ({
  m: n,
  b: i % 4 === 0 ? (i < 16 ? 'D3' : 'G3') : i % 4 === 2 ? 'A3' : 'REST',
  c: i % 8 === 0 ? ['D4', 'Fs4', 'A4'] : i % 8 === 4 ? ['Eb4', 'G4', 'Bb4'] : null,
  k: i % 8 === 0 || i % 8 === 3 || i % 8 === 6 ? 0.78 : 0,
  sn: i % 8 === 2 || i % 8 === 4 ? 0.42 : 0,
  h: i % 2 === 1 ? 0.34 : 0.12,
  d: TRACK_3_STEP,
}));

// 4) فالس النجوم والشموع (Dreamy 3/4 Starlight Waltz — 98 BPM)
const TRACK_4_STEP = 60 / 98;
const TRACK_4_MELODY = [
  'E5', 'G5', 'C6', 'B5', 'A5', 'G5',
  'F5', 'A5', 'D5', 'G5', 'F5', 'E5',
  'D5', 'F5', 'A5', 'G5', 'B4', 'D5',
  'C5', 'E5', 'G5', 'C5', 'REST', 'REST',
];
const TRACK_4_BASS = ['C3', 'G3', 'A2', 'F3', 'D3', 'G3', 'C3', 'C3'];
const TRACK_4_CHORDS = [
  ['C4', 'E4', 'G4'],
  ['G3', 'B3', 'D4'],
  ['A3', 'C4', 'E4'],
  ['F3', 'A3', 'C4'],
  ['D3', 'F3', 'A3'],
  ['G3', 'B3', 'D4'],
  ['C4', 'E4', 'G4'],
  ['C4', 'E4', 'G4'],
];
const TRACK_4_RAW = TRACK_4_MELODY.map((n, i) => ({
  m: n,
  b: i % 3 === 0 ? TRACK_4_BASS[Math.floor(i / 3) % TRACK_4_BASS.length] : 'REST',
  c: i % 3 === 1 || i % 3 === 2 ? TRACK_4_CHORDS[Math.floor(i / 3) % TRACK_4_CHORDS.length] : null,
  k: i % 3 === 0 ? 0.25 : 0,
  d: TRACK_4_STEP,
}));

// 5) ختام الكونفيتي والرقص (Energetic Disco Celebration — 128 BPM)
const TRACK_5_STEP = 60 / 128 / 2;
const TRACK_5_NOTES = [
  'G5', 'E5', 'G5', 'A5', 'C6', 'A5', 'G5', 'E5',
  'F5', 'A5', 'D5', 'F5', 'G5', 'B5', 'D6', 'B5',
  'E5', 'G5', 'C6', 'G5', 'A5', 'C6', 'E6', 'C6',
  'B5', 'G5', 'A5', 'F5', 'G5', 'E5', 'D5', 'G5',
];
const TRACK_5_BASS = ['C3', 'G3', 'F3', 'G3', 'A2', 'F3', 'G3', 'G3'];
const TRACK_5_CHORDS = [
  ['C4', 'E4', 'G4'],
  ['F3', 'A3', 'C4'],
  ['A3', 'C4', 'E4'],
  ['G3', 'B3', 'D4'],
];
const TRACK_5_RAW = TRACK_5_NOTES.map((n, i) => ({
  m: n,
  b: i % 2 === 0 ? TRACK_5_BASS[Math.floor(i / 4) % TRACK_5_BASS.length] : 'G2',
  c: i % 4 === 2 ? TRACK_5_CHORDS[Math.floor(i / 8) % TRACK_5_CHORDS.length] : null,
  k: i % 2 === 0 ? 0.95 : 0,
  sn: i % 4 === 2 ? 0.55 : 0,
  h: i % 2 === 1 ? 0.44 : 0.18,
  d: TRACK_5_STEP,
}));

function buildTrack(meta, rawSteps) {
  const { events, totalSec } = expandPattern(rawSteps);
  return Object.freeze({
    ...meta,
    events,
    loopDurationSec: totalSec,
  });
}

export const DJ_PLAYLIST = Object.freeze([
  buildTrack(
    {
      id: 'birthday_royal_box',
      title: 'عيد ميلاد ملكي',
      subtitle: 'صندوق موسيقى Happy Birthday دافئ',
      mood: 'احتفالي دافئ',
      bpm: 112,
      wave: 'triangle',
      accentColor: '#d9a441',
    },
    TRACK_1_RAW
  ),
  buildTrack(
    {
      id: 'palace_party_pop',
      title: 'إيقاع حفلة القصر',
      subtitle: 'بوب مبهج مع إيقاع رقص لطيف',
      mood: 'حيوي ومبهج',
      bpm: 122,
      wave: 'sawtooth',
      accentColor: '#d96b7e',
    },
    TRACK_2_RAW
  ),
  buildTrack(
    {
      id: 'golden_oriental_joy',
      title: 'زفّة الفرح الذهبية',
      subtitle: 'أنغام شرقية احتفالية وإيقاع مبهج',
      mood: 'شرقي احتفالي',
      bpm: 116,
      wave: 'triangle',
      accentColor: '#2c8a72',
    },
    TRACK_3_RAW
  ),
  buildTrack(
    {
      id: 'starlight_waltz',
      title: 'فالس النجوم والشموع',
      subtitle: 'لحن هادئ ورومانسي للدردشة والذكريات',
      mood: 'هادئ وحالم',
      bpm: 98,
      wave: 'sine',
      accentColor: '#6f5ca8',
    },
    TRACK_4_RAW
  ),
  buildTrack(
    {
      id: 'confetti_finale',
      title: 'ختام الكونفيتي والرقص',
      subtitle: 'طاقة عالية للرقصة الجماعية في القاعة',
      mood: 'رقص وحماس',
      bpm: 128,
      wave: 'sawtooth',
      accentColor: '#3d74a8',
    },
    TRACK_5_RAW
  ),
]);

export function getDjTrackById(trackId) {
  return DJ_PLAYLIST.find((t) => t.id === trackId) || DJ_PLAYLIST[0];
}

export function getNextDjTrackId(currentTrackId, delta = 1) {
  const idx = DJ_PLAYLIST.findIndex((t) => t.id === currentTrackId);
  const safeIdx = idx === -1 ? 0 : idx;
  const next = (safeIdx + delta + DJ_PLAYLIST.length) % DJ_PLAYLIST.length;
  return DJ_PLAYLIST[next].id;
}

/**
 * محرك تشغيل Web Audio متزامن زمنياً مع Firebase serverTimeOffset
 */
export function createDjAudioEngine({
  getEffectiveNowMs = () => Date.now(),
  getAudioContext = () => null,
  getMusicVolume = () => 0.42,
  isMuted = () => false,
  isDucked = () => false,
} = {}) {
  let masterGain = null;
  let noiseBuffer = null;
  let timerId = 0;
  let active = false;
  let currentState = {
    trackId: DJ_PLAYLIST[0].id,
    isPlaying: true,
    startedAtMs: getEffectiveNowMs(),
    pausedAtSec: 0,
  };
  let lastPlayedKey = '';
  let beatEnergy = 0;
  let lastEnergyTs = performance.now();

  function ensureGraph() {
    const ctx = getAudioContext();
    if (!ctx) return null;
    if (!masterGain) {
      masterGain = ctx.createGain();
      masterGain.gain.value = 0;
      masterGain.connect(ctx.destination);
    }
    if (!noiseBuffer) {
      const len = Math.floor(ctx.sampleRate * 0.16);
      noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    }
    return ctx;
  }

  function applyGain() {
    const ctx = getAudioContext();
    if (!masterGain || !ctx) return;
    const eff = !active || !currentState.isPlaying || isMuted() || isDucked()
      ? 0
      : Math.max(0, Math.min(1, getMusicVolume())) * 0.28;
    try {
      masterGain.gain.setTargetAtTime(eff, ctx.currentTime, 0.05);
    } catch {
      masterGain.gain.value = eff;
    }
  }

  function playTone(ctx, freq, durSec, { wave = 'triangle', vol = 0.45, cutoff = 2600 } = {}) {
    if (!freq || !masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();

    osc.type = wave;
    osc.frequency.setValueAtTime(freq, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, now);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(Math.max(0.001, vol), now + 0.018);
    env.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.12, durSec * 1.18));

    osc.connect(filter);
    filter.connect(env);
    env.connect(masterGain);
    osc.start(now);
    osc.stop(now + Math.max(0.16, durSec * 1.25));
  }

  function playKick(ctx, strength = 0.8) {
    if (!strength || !masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.14);
    env.gain.setValueAtTime(0.55 * strength, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.19);
    osc.connect(env);
    env.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.21);
  }

  function playNoisePerc(ctx, strength = 0.4, highpassHz = 5000, durSec = 0.06) {
    if (!strength || !masterGain || !noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = highpassHz;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.28 * strength, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + durSec);
    src.connect(filter);
    filter.connect(env);
    env.connect(masterGain);
    src.start(now);
    src.stop(now + durSec + 0.02);
  }

  function computePosition() {
    const track = getDjTrackById(currentState.trackId);
    const total = Math.max(1, track.loopDurationSec);
    if (!currentState.isPlaying) {
      const clamped = ((Number(currentState.pausedAtSec || 0) % total) + total) % total;
      return { track, posSec: clamped, cycleIndex: 0 };
    }
    const elapsedSec = Math.max(0, (getEffectiveNowMs() - Number(currentState.startedAtMs || 0)) / 1000);
    const cycleIndex = Math.floor(elapsedSec / total);
    const posSec = elapsedSec - cycleIndex * total;
    return { track, posSec, cycleIndex };
  }

  function findEventIndex(events, posSec) {
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (posSec >= ev.t && posSec < ev.t + ev.d) return i;
    }
    return 0;
  }

  function triggerEvent(ctx, track, ev) {
    const canHear = active && currentState.isPlaying && !isMuted() && !isDucked() && ctx.state === 'running';
    let energyBoost = 0.25;
    if (ev.m && ev.m !== 'REST' && NOTE_HZ[ev.m]) {
      energyBoost = Math.max(energyBoost, 0.72);
      if (canHear) {
        const wave = track.wave || 'triangle';
        const cutoff = wave === 'sawtooth' ? 1950 : 3200;
        const vol = wave === 'sawtooth' ? 0.28 : 0.44;
        playTone(ctx, NOTE_HZ[ev.m], ev.d, { wave, vol, cutoff });
        if (wave === 'triangle') {
          playTone(ctx, NOTE_HZ[ev.m] * 2, ev.d * 0.9, { wave: 'sine', vol: 0.14, cutoff: 4200 });
        }
      }
    }
    if (ev.b && ev.b !== 'REST' && NOTE_HZ[ev.b] && canHear) {
      playTone(ctx, NOTE_HZ[ev.b], Math.max(0.22, ev.d * 1.6), { wave: 'sine', vol: 0.34, cutoff: 800 });
    }
    if (Array.isArray(ev.c) && canHear) {
      ev.c.forEach((n) => {
        if (NOTE_HZ[n]) {
          playTone(ctx, NOTE_HZ[n], Math.max(0.28, ev.d * 1.9), { wave: 'triangle', vol: 0.14, cutoff: 1800 });
        }
      });
    }
    if (ev.k) {
      energyBoost = Math.max(energyBoost, 0.95 * ev.k);
      if (canHear) playKick(ctx, ev.k);
    }
    if (ev.sn) {
      energyBoost = Math.max(energyBoost, 0.75 * ev.sn);
      if (canHear) playNoisePerc(ctx, ev.sn, 1800, 0.1);
    }
    if (ev.h && canHear) {
      playNoisePerc(ctx, ev.h, 6200, 0.045);
    }
    beatEnergy = Math.max(beatEnergy, energyBoost);
  }

  function tickScheduler() {
    if (!currentState.isPlaying) {
      beatEnergy = Math.max(0, beatEnergy * 0.85);
      return;
    }

    const { track, posSec, cycleIndex } = computePosition();
    const evIdx = findEventIndex(track.events, posSec);
    const key = `${track.id}|${cycleIndex}|${evIdx}`;

    if (key !== lastPlayedKey) {
      lastPlayedKey = key;
      const ctx = ensureGraph();
      if (ctx) {
        applyGain();
        triggerEvent(ctx, track, track.events[evIdx]);
      } else {
        beatEnergy = Math.max(beatEnergy, track.events[evIdx].k ? 0.9 : 0.6);
      }
    }
  }

  function ensureTimer() {
    if (timerId) return;
    timerId = window.setInterval(tickScheduler, 42);
  }

  function stopTimer() {
    if (timerId) {
      clearInterval(timerId);
      timerId = 0;
    }
  }

  return {
    syncState(nextState) {
      if (!nextState) return;
      const nextTrackId = getDjTrackById(nextState.trackId).id;
      const nextPlaying = Boolean(nextState.isPlaying);
      const nextStartedAtMs = Number(nextState.startedAtMs || getEffectiveNowMs());
      const nextPausedAtSec = Number(nextState.pausedAtSec || 0);
      const unchanged =
        currentState.trackId === nextTrackId &&
        currentState.isPlaying === nextPlaying &&
        Math.abs(Number(currentState.startedAtMs || 0) - nextStartedAtMs) < 250 &&
        Math.abs(Number(currentState.pausedAtSec || 0) - nextPausedAtSec) < 0.05;

      currentState = {
        trackId: nextTrackId,
        isPlaying: nextPlaying,
        startedAtMs: nextStartedAtMs,
        pausedAtSec: nextPausedAtSec,
      };
      applyGain();
      if (currentState.isPlaying) {
        ensureTimer();
        if (!unchanged) {
          lastPlayedKey = '';
          tickScheduler();
        }
      } else {
        stopTimer();
        lastPlayedKey = '';
        beatEnergy = 0;
      }
    },

    setActive(isActive) {
      active = Boolean(isActive);
      const ctx = ensureGraph();
      if (active && ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      applyGain();
      if (active && currentState.isPlaying) {
        ensureTimer();
      }
    },

    refreshGain() {
      const ctx = ensureGraph();
      if (active && ctx && ctx.state === 'suspended' && !isMuted()) {
        ctx.resume().catch(() => {});
      }
      applyGain();
    },

    getPlaybackProgress() {
      return computePosition();
    },

    getBeatEnergy() {
      const now = performance.now();
      const dt = Math.min(0.1, Math.max(0.001, (now - lastEnergyTs) / 1000));
      lastEnergyTs = now;
      beatEnergy = Math.max(0, beatEnergy - dt * 2.2);
      if (!currentState.isPlaying) return 0;
      return Math.min(1, beatEnergy);
    },

    dispose() {
      stopTimer();
      active = false;
      if (masterGain) {
        try { masterGain.disconnect(); } catch { /* ignore */ }
        masterGain = null;
      }
    },
  };
}
