/**
 * عالم أسماء — رحلة الـ 19
 * js/ludo.js — لعبة اللودو الكلاسيكية الواقعية داخل قاعة الاحتفال (المرحلة 7)
 * - لوحة 15×15 كاملة: 52 مربع مسار خارجي + 4 مسارات بيت آمنة + 8 نجوم أمان + 4 مثلثات فوز
 * - بطاقة شخصية حقيقية لكل لاعب + مربع نرد 3D حقيقي دوّار بجانب لونه مباشرة
 * - قواعد كاملة بدون أخطاء: خروج بـ 6 فقط، أكل الخصم، دور إضافي، 3 ستات (اختياري)، فوز بالرقم المضبوط
 * - بوتات ذكية اختيارية للمقاعد الفارغة + مزامنة لحظية عبر RTDB / BroadcastChannel
 */

import {
  playCaptureSound,
  playDiceRollSound,
  playPawnStepSound,
  playVictoryFanfare,
} from './audio.js';
import { USE_MOCK } from './config.js';
import { formatFirebaseError, getFirebaseInternals } from './firebase.js';

const MOCK_LUDO_CHANNEL = 'asmaa_world_ludo_v1';
const MOCK_LUDO_STORAGE_KEY = 'asmaa_world_ludo_match_v1';
const DEFAULT_MATCH_ID = 'royal_hall_2027';

// ثوابت التوقيت الصارمة لمدير الأدوار (Turn Manager)
const DICE_ANIM_MS = 820;            // يتطابق مع حركة دوران النرد ثلاثي الأبعاد (0.78s)
const PAWN_MOVE_ANIM_MS = 320;       // يتطابق مع حركة انزلاق القطعة (240ms)
const TURN_DELAY_MS = 1000;          // تأخير 1 ثانية بعد الحركة أو انعدام الحركات قبل الدور التالي
const BOT_ROLL_DELAY_MS = 1000;      // تأخير 1 ثانية قبل رمي البوت للنرد
const BOT_MOVE_DELAY_MS = 1000;      // تأخير 1 ثانية قبل تحريك البوت للقطعة
const AUTO_SINGLE_MOVE_MS = 900;     // تأخير قصير عند وجود حركة وحيدة للاعب البشري
const FALLBACK_DRIVER_GRACE_MS = 1500; // مهلة أمان إذا أغلق المضيف/صاحب الدور النافذة

// الألوان الأربعة الكلاسيكية الملكية بترتيب عقارب الساعة
export const LUDO_COLORS = Object.freeze([
  {
    id: 'red',
    name: 'الأحمر',
    hex: '#d63b47',
    light: '#ffedf0',
    dark: '#8e1f2a',
    startIndex: 0,
    homePath: [
      [7, 1], [7, 2], [7, 3], [7, 4], [7, 5],
    ],
    finishCenter: [7, 6.2],
    baseSlots: [
      [1.7, 1.7], [1.7, 3.3], [3.3, 1.7], [3.3, 3.3],
    ],
    yardBounds: [0, 0, 6, 6],
  },
  {
    id: 'green',
    name: 'الأخضر',
    hex: '#1f8f5f',
    light: '#e8faf1',
    dark: '#11583a',
    startIndex: 13,
    homePath: [
      [1, 7], [2, 7], [3, 7], [4, 7], [5, 7],
    ],
    finishCenter: [6.2, 7],
    baseSlots: [
      [1.7, 10.7], [1.7, 12.3], [3.3, 10.7], [3.3, 12.3],
    ],
    yardBounds: [0, 9, 6, 6],
  },
  {
    id: 'yellow',
    name: 'الأصفر',
    hex: '#d89a1c',
    light: '#fff8e1',
    dark: '#8c610b',
    startIndex: 26,
    homePath: [
      [7, 13], [7, 12], [7, 11], [7, 10], [7, 9],
    ],
    finishCenter: [7, 7.8],
    baseSlots: [
      [10.7, 10.7], [10.7, 12.3], [12.3, 10.7], [12.3, 12.3],
    ],
    yardBounds: [9, 9, 6, 6],
  },
  {
    id: 'blue',
    name: 'الأزرق',
    hex: '#2b6cb8',
    light: '#e8f2ff',
    dark: '#194375',
    startIndex: 39,
    homePath: [
      [13, 7], [12, 7], [11, 7], [10, 7], [9, 7],
    ],
    finishCenter: [7.8, 7],
    baseSlots: [
      [10.7, 1.7], [10.7, 3.3], [12.3, 1.7], [12.3, 3.3],
    ],
    yardBounds: [9, 0, 6, 6],
  },
]);

// المسار الخارجي القياسي المكوّن من 52 مربعاً بالضبط باتجاه عقارب الساعة
export const OUTER_TRACK = Object.freeze([
  // Red arm (0..4)
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
  // Up to Green top (5..12)
  [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
  [0, 7], [0, 8],
  // Green arm down (13..17)
  [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
  // Right to Yellow (18..25)
  [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
  [7, 14], [8, 14],
  // Yellow arm left (26..30)
  [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
  // Down to Blue bottom (31..38)
  [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  [14, 7], [14, 6],
  // Blue arm up (39..43)
  [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
  // Left back to Red (44..51)
  [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  [7, 0], [6, 0],
]);

// 8 مربعات أمان بالنجوم (4 نقاط بداية + 4 نجوم وسط الأضلاع)
export const SAFE_INDICES = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

const BOT_NAMES = ['سارة', 'مريم', 'نور', 'يوسف'];
const BOT_COLORS = ['#b85d6c', '#1f6b52', '#c29136', '#355c8a'];

// زوايا استقرار مكعب النرد 3D بحيث يواجه الرقم الناتج عين اللاعب بدقة
const DICE_FACE_ROTATIONS = {
  1: { x: 0, y: 0 },
  2: { x: 0, y: 180 },
  3: { x: 0, y: -90 },
  4: { x: 0, y: 90 },
  5: { x: -90, y: 0 },
  6: { x: 90, y: 0 },
};

function createEmptyMatchState(hostUser, hostProfile, threeSixRule = true) {
  const hostName = String(hostProfile?.displayName || hostUser?.displayName || 'أسماء').slice(0, 18);
  const hostColor = hostProfile?.avatarColor || '#c29136';
  const hostPhoto = hostProfile?.avatarPhoto || '';

  const seats = LUDO_COLORS.map((c, idx) => {
    const isHostSeat = idx === 0;
    return {
      colorIdx: idx,
      colorId: c.id,
      uid: isHostSeat ? hostUser.uid : `bot_${idx}`,
      displayName: isHostSeat ? hostName : `${BOT_NAMES[idx]}`,
      avatarColor: isHostSeat ? hostColor : BOT_COLORS[idx],
      avatarPhoto: isHostSeat ? hostPhoto : '',
      role: isHostSeat ? hostUser.role || 'visitor' : 'bot',
      isBot: !isHostSeat,
      pawns: [0, 0, 0, 0], // 0=base, 1..51=outer track, 52..56=home column, 57=finished
      finishedCount: 0,
    };
  });

  return {
    matchId: DEFAULT_MATCH_ID,
    hostUid: hostUser.uid,
    status: 'playing', // 'playing' | 'finished'
    turnIdx: 0,
    phase: 'roll', // 'roll' | 'rolling' | 'move'
    diceValue: 1,
    lastRollSeq: 0,
    lastRollSeat: 0,
    turnSeq: 0,
    pendingAction: 'none', // 'none' | 'finish_roll' | 'no_moves_pass' | 'three_six_pass' | 'post_move_advance'
    pendingExtraTurn: false,
    pendingReason: '',
    lastActorUid: hostUser.uid,
    consecutiveSixes: 0,
    threeSixRule: Boolean(threeSixRule),
    winners: [], // seat colorIdx in winning order
    lastEventText: 'بدأت الجولة — دور اللاعب الأحمر لرمي النرد',
    updatedAt: Date.now(),
    seats,
  };
}

function normalizeMatchState(raw) {
  if (!raw || !Array.isArray(raw.seats)) return null;
  const seats = raw.seats.map((s, idx) => ({
    ...s,
    colorIdx: typeof s?.colorIdx === 'number' ? s.colorIdx : idx,
    colorId: s?.colorId || LUDO_COLORS[idx]?.id || 'red',
    isBot: Boolean(s?.isBot),
    pawns: Array.isArray(s?.pawns) && s.pawns.length === 4 ? s.pawns.map((p) => Number(p) || 0) : [0, 0, 0, 0],
    finishedCount: Array.isArray(s?.pawns)
      ? s.pawns.filter((p) => Number(p) === 57).length
      : Number(s?.finishedCount || 0),
  }));

  const turnIdx = Math.max(0, Math.min(3, Number(raw.turnIdx) || 0));
  const diceValue = Math.max(1, Math.min(6, Number(raw.diceValue) || 1));
  const phase =
    raw.phase === 'rolling' || raw.phase === 'move' || raw.phase === 'roll'
      ? raw.phase
      : 'roll';
  const pendingAction =
    raw.pendingAction === 'finish_roll' ||
    raw.pendingAction === 'no_moves_pass' ||
    raw.pendingAction === 'three_six_pass' ||
    raw.pendingAction === 'post_move_advance'
      ? raw.pendingAction
      : 'none';

  return {
    ...raw,
    matchId: raw.matchId || DEFAULT_MATCH_ID,
    status: raw.status === 'finished' ? 'finished' : 'playing',
    turnIdx,
    phase,
    diceValue,
    lastRollSeq: Number(raw.lastRollSeq || 0),
    lastRollSeat: Math.max(0, Math.min(3, Number(raw.lastRollSeat || 0))),
    turnSeq: Number(raw.turnSeq || 0),
    pendingAction,
    pendingExtraTurn: Boolean(raw.pendingExtraTurn),
    pendingReason: String(raw.pendingReason || '').slice(0, 120),
    lastActorUid: String(raw.lastActorUid || ''),
    consecutiveSixes: Number(raw.consecutiveSixes || 0),
    threeSixRule: raw.threeSixRule !== false,
    winners: Array.isArray(raw.winners) ? raw.winners : [],
    lastEventText: String(raw.lastEventText || '').slice(0, 150),
    seats,
  };
}

function getPawnTrackIndex(colorIdx, step) {
  if (step < 1 || step > 51) return -1;
  return (LUDO_COLORS[colorIdx].startIndex + step - 1) % 52;
}

function getValidPawnMoves(seat, diceValue) {
  if (!seat || diceValue < 1 || diceValue > 6) return [];
  const valid = [];
  seat.pawns.forEach((step, pawnIdx) => {
    if (step === 57) return;
    if (step === 0) {
      if (diceValue === 6) valid.push(pawnIdx);
    } else if (step + diceValue <= 57) {
      valid.push(pawnIdx);
    }
  });
  return valid;
}

function getBoardGridCoords(colorIdx, pawnIdx, step) {
  const col = LUDO_COLORS[colorIdx];
  if (step === 0) {
    return col.baseSlots[pawnIdx];
  }
  if (step >= 1 && step <= 51) {
    const idx = getPawnTrackIndex(colorIdx, step);
    return OUTER_TRACK[idx];
  }
  if (step >= 52 && step <= 56) {
    return col.homePath[step - 52];
  }
  // داخل مثلث النهاية (فازت القطعة)
  const spread = [
    [-0.25, -0.25], [-0.25, 0.25], [0.25, -0.25], [0.25, 0.25],
  ][pawnIdx] || [0, 0];
  return [col.finishCenter[0] + spread[0] * 0.65, col.finishCenter[1] + spread[1] * 0.65];
}

function buildDiceCubeHtml() {
  const pipMap = {
    1: [5],
    2: [1, 9],
    3: [1, 5, 9],
    4: [1, 3, 7, 9],
    5: [1, 3, 5, 7, 9],
    6: [1, 3, 4, 6, 7, 9],
  };
  let facesHtml = '';
  for (let f = 1; f <= 6; f++) {
    let gridHtml = '';
    for (let cell = 1; cell <= 9; cell++) {
      gridHtml += pipMap[f].includes(cell)
        ? '<span class="dice-pip"></span>'
        : '<span class="dice-pip-empty"></span>';
    }
    facesHtml += `<div class="dice-face dice-face-${f}">${gridHtml}</div>`;
  }
  return `<div class="dice-cube-3d" data-dice-cube="1">${facesHtml}</div>`;
}

/**
 * إنشاء وحدة لعبة اللودو الكلاسيكية الواقعية والمزامنة مع RTDB / BroadcastChannel
 */
export function createLudoController(options = {}) {
  const {
    onClose = () => {},
    onToast = () => {},
    onSendChat = () => {},
    onSendEmoji = () => {},
    onRequestSeatCheck = () => true,
  } = options;

  let localUser = null;
  let localProfile = null;
  let matchState = null;
  let isOpen = false;
  let isZoomed = false;
  let channel = null;
  let rtdbRef = null;
  let rtdbHandler = null;
  let turnTimerId = 0;
  let lastScheduledKey = '';
  let animRollSeqSeen = -1;
  let rollSpinCounts = [0, 0, 0, 0];
  let boardCellsRendered = false;

  // مراجع DOM
  const overlayEl = document.getElementById('ludo-overlay');
  const boardWrapEl = document.getElementById('ludo-board-wrap');
  const boardGridEl = document.getElementById('ludo-board-grid');
  const pawnsLayerEl = document.getElementById('ludo-pawns-layer');
  const statusBarEl = document.getElementById('ludo-status-text');
  const btnCloseEl = document.getElementById('btn-ludo-close');
  const btnZoomEl = document.getElementById('btn-ludo-zoom');
  const btnNewGameEl = document.getElementById('btn-ludo-new-game');
  const btnJoinOpenSeatEl = document.getElementById('btn-ludo-claim-seat');
  const chkThreeSixEl = document.getElementById('ludo-three-six-toggle');
  const victoryModalEl = document.getElementById('ludo-victory-modal');
  const victoryListEl = document.getElementById('ludo-victory-list');
  const btnVictoryReplayEl = document.getElementById('btn-ludo-victory-replay');
  const cornerPods = [0, 1, 2, 3].map((i) => document.getElementById(`ludo-seat-${i}`));

  function clearTurnTimer() {
    if (turnTimerId) {
      clearTimeout(turnTimerId);
      turnTimerId = 0;
    }
    lastScheduledKey = '';
  }

  function clearTimers() {
    clearTurnTimer();
  }

  function isHost() {
    return Boolean(localUser && matchState && matchState.hostUid === localUser.uid);
  }

  function getLocalSeatIdx() {
    if (!localUser || !matchState) return -1;
    return matchState.seats.findIndex((s) => !s.isBot && s.uid === localUser.uid);
  }

  function getTurnStateKey(state) {
    if (!state) return '';
    const seatSig = state.seats.map((s) => (s.isBot ? 'B' : s.uid)).join(',');
    return [
      state.status,
      state.turnSeq || 0,
      state.turnIdx,
      state.phase,
      state.pendingAction || 'none',
      state.lastRollSeq || 0,
      state.diceValue,
      seatSig,
    ].join('|');
  }

  /**
   * تحديد مهلة القيادة التلقائية لهذا الجهاز:
   * - صاحب الدور الفعلي (أو المضيف للبوتات) يقود فوراً بدون تأخير إضافي (0ms).
   * - أي لاعب بشري جالس آخر يعمل كـ fallback بعد مهلة أمان قصيرة حتى لا تتجمد اللعبة أبداً
   *   إذا أغلق المضيف أو صاحب الدور النافذة.
   */
  function getDriverExtraDelayMs(state) {
    if (!localUser || !state) return -1;
    const seat = state.seats[state.turnIdx];
    const localSeatIdx = getLocalSeatIdx();
    const isSeatedHuman = localSeatIdx >= 0;
    const hostIsHumanSeated = state.seats.some((s) => !s.isBot && s.uid === state.hostUid);
    const firstHumanSeat = state.seats.find((s) => !s.isBot);

    // أثناء إنهاء الرمي أو تمرير الدور بعد حركة أو انعدام حركات
    if (state.pendingAction && state.pendingAction !== 'none') {
      if (state.lastActorUid && state.lastActorUid === localUser.uid) return 0;
      if (seat && !seat.isBot && seat.uid === localUser.uid) return 0;
      if (seat?.isBot && isHost()) return 0;
      if (isHost() || isSeatedHuman) return FALLBACK_DRIVER_GRACE_MS;
      return 0;
    }

    // أثناء دور البوت
    if (seat?.isBot) {
      if (isHost() && hostIsHumanSeated) return 0;
      if (!hostIsHumanSeated && firstHumanSeat?.uid === localUser.uid) return 0;
      if (isHost()) return 0;
      if (isSeatedHuman) return FALLBACK_DRIVER_GRACE_MS;
      return -1;
    }

    return -1;
  }

  // ==================== بناء شبكة اللوحة 15×15 الكلاسيكية مرة واحدة ====================
  function renderStaticBoardGrid() {
    if (!boardGridEl || boardCellsRendered) return;
    boardCellsRendered = true;
    boardGridEl.innerHTML = '';

    // خريطة خلايا المسار الخارجي لإبراز النجوم والألوان
    const trackMap = new Map();
    OUTER_TRACK.forEach(([r, c], idx) => {
      trackMap.set(`${r},${c}`, idx);
    });

    const homeColorMap = new Map();
    LUDO_COLORS.forEach((col) => {
      col.homePath.forEach(([r, c]) => {
        homeColorMap.set(`${r},${c}`, col);
      });
    });

    for (let r = 0; r < 15; r++) {
      for (let c = 0; c < 15; c++) {
        // أركان القواعد الـ 4 تُرسم كصناديق كبيرة جميلة فوق الـ grid
        const inRedYard = r < 6 && c < 6;
        const inGreenYard = r < 6 && c > 8;
        const inBlueYard = r > 8 && c < 6;
        const inYellowYard = r > 8 && c > 8;
        const inCenter = r >= 6 && r <= 8 && c >= 6 && c <= 8;

        if (inRedYard || inGreenYard || inBlueYard || inYellowYard || inCenter) {
          continue;
        }

        const cell = document.createElement('div');
        cell.className = 'ludo-cell';
        cell.style.gridRow = String(r + 1);
        cell.style.gridColumn = String(c + 1);

        const key = `${r},${c}`;
        if (trackMap.has(key)) {
          const tIdx = trackMap.get(key);
          const startOwner = LUDO_COLORS.find((col) => col.startIndex === tIdx);
          if (startOwner) {
            cell.style.background = startOwner.hex;
            cell.classList.add('ludo-cell-start');
            cell.innerHTML = '<span class="ludo-star-icon">★</span>';
          } else if (SAFE_INDICES.has(tIdx)) {
            cell.classList.add('ludo-cell-safe');
            cell.innerHTML = '<span class="ludo-star-icon">★</span>';
          }
        } else if (homeColorMap.has(key)) {
          const hCol = homeColorMap.get(key);
          cell.style.background = hCol.hex;
          cell.classList.add('ludo-cell-home-path');
        }

        boardGridEl.appendChild(cell);
      }
    }

    // إضافة الـ 4 ساحات (Yards) الملكية بمواضع الـ 4 قطع
    LUDO_COLORS.forEach((col) => {
      const [sr, sc] = col.yardBounds;
      const yard = document.createElement('div');
      yard.className = `ludo-yard ludo-yard-${col.id}`;
      yard.style.gridRow = `${sr + 1} / span 6`;
      yard.style.gridColumn = `${sc + 1} / span 6`;
      yard.style.background = `linear-gradient(145deg, ${col.hex}, ${col.dark})`;

      const inner = document.createElement('div');
      inner.className = 'ludo-yard-inner';
      for (let i = 0; i < 4; i++) {
        const slot = document.createElement('span');
        slot.className = 'ludo-yard-slot';
        slot.style.borderColor = col.hex;
        slot.style.background = col.light;
        inner.appendChild(slot);
      }
      yard.appendChild(inner);
      boardGridEl.appendChild(yard);
    });

    // إضافة مثلثات النهاية الأربعة في قلب اللوحة (3×3)
    const center = document.createElement('div');
    center.className = 'ludo-center-home';
    center.style.gridRow = '7 / span 3';
    center.style.gridColumn = '7 / span 3';
    center.innerHTML = `
      <svg viewBox="0 0 100 100" class="ludo-center-svg" aria-hidden="true">
        <polygon points="0,0 50,50 0,100" fill="${LUDO_COLORS[0].hex}" stroke="#fff8e3" stroke-width="2" />
        <polygon points="0,0 100,0 50,50" fill="${LUDO_COLORS[1].hex}" stroke="#fff8e3" stroke-width="2" />
        <polygon points="100,0 100,100 50,50" fill="${LUDO_COLORS[2].hex}" stroke="#fff8e3" stroke-width="2" />
        <polygon points="0,100 100,100 50,50" fill="${LUDO_COLORS[3].hex}" stroke="#fff8e3" stroke-width="2" />
        <circle cx="50" cy="50" r="14" fill="#fff8df" stroke="#d8a32a" stroke-width="3" />
        <text x="50" y="54" text-anchor="middle" font-size="11" font-weight="700" fill="#5d3f0d">النهاية</text>
      </svg>
    `;
    boardGridEl.appendChild(center);
  }

  // ==================== إنشاء بطاقات اللاعبين + مربع النرد 3D ====================
  function ensureCornerPodsBuilt() {
    cornerPods.forEach((pod, idx) => {
      if (!pod || pod.dataset.built === '1') return;
      const col = LUDO_COLORS[idx];
      pod.dataset.built = '1';
      pod.style.setProperty('--seat-color', col.hex);
      pod.style.setProperty('--seat-light', col.light);
      pod.innerHTML = `
        <div class="ludo-corner-bubble hidden" data-bubble="${idx}"></div>
        <div class="ludo-corner-profile">
          <div class="ludo-corner-avatar" data-avatar="${idx}"></div>
          <div class="ludo-corner-meta">
            <span class="ludo-corner-color-tag">${col.name}</span>
            <strong class="ludo-corner-name" data-name="${idx}">—</strong>
            <span class="ludo-corner-sub" data-sub="${idx}">0 / 4</span>
          </div>
        </div>
        <button type="button" class="ludo-dice-box" data-dice-box="${idx}" title="رمي النرد">
          <div class="dice-scene-3d">
            ${buildDiceCubeHtml()}
          </div>
          <span class="ludo-dice-label" data-dice-label="${idx}">رمي</span>
        </button>
      `;
      const diceBtn = pod.querySelector(`[data-dice-box="${idx}"]`);
      diceBtn?.addEventListener('click', () => {
        if (!matchState || matchState.status !== 'playing') return;
        const seat = matchState.seats[idx];
        if (seat && !seat.isBot && seat.uid === localUser?.uid && matchState.turnIdx === idx && matchState.phase === 'roll') {
          performRoll(idx);
        } else if (matchState.turnIdx === idx && seat?.isBot && isHost() && matchState.phase === 'roll') {
          performRoll(idx);
        }
      });
    });
  }

  function animateDiceCube(seatIdx, targetValue, shouldSpin) {
    const pod = cornerPods[seatIdx];
    const cube = pod?.querySelector('[data-dice-cube="1"]');
    const label = pod?.querySelector(`[data-dice-label="${seatIdx}"]`);
    if (!cube) return;

    const target = DICE_FACE_ROTATIONS[targetValue] || DICE_FACE_ROTATIONS[1];
    if (shouldSpin) {
      rollSpinCounts[seatIdx] = (rollSpinCounts[seatIdx] || 0) + 1;
      const spins = rollSpinCounts[seatIdx];
      // لفّات كاملة متعددة المحاور قبل الاستقرار الدقيق على الوجه المطلوب
      const rx = target.x + spins * 720;
      const ry = target.y + spins * 720;
      cube.style.transition = 'transform 0.78s cubic-bezier(0.18, 0.85, 0.25, 1.05)';
      cube.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg)`;
    } else {
      const spins = rollSpinCounts[seatIdx] || 0;
      cube.style.transition = 'none';
      cube.style.transform = `rotateX(${target.x + spins * 720}deg) rotateY(${target.y + spins * 720}deg)`;
    }

    if (label) {
      label.textContent = shouldSpin ? `الناتج: ${targetValue}` : `آخر: ${targetValue}`;
    }
  }

  function renderCornerPods() {
    if (!matchState) return;
    ensureCornerPodsBuilt();
    const myIdx = getLocalSeatIdx();

    matchState.seats.forEach((seat, idx) => {
      const pod = cornerPods[idx];
      if (!pod) return;
      const isTurn = matchState.status === 'playing' && matchState.turnIdx === idx;
      const isMine = !seat.isBot && seat.uid === localUser?.uid;
      pod.classList.toggle('is-active-turn', isTurn);
      pod.classList.toggle('is-local-player', isMine);

      const avEl = pod.querySelector(`[data-avatar="${idx}"]`);
      if (avEl) {
        avEl.style.backgroundColor = seat.avatarColor || LUDO_COLORS[idx].hex;
        if (seat.avatarPhoto) {
          avEl.innerHTML = `<img src="${seat.avatarPhoto}" alt="${seat.displayName}" />`;
        } else {
          avEl.textContent = (seat.displayName || '؟').slice(0, 1);
        }
      }

      const nameEl = pod.querySelector(`[data-name="${idx}"]`);
      if (nameEl) {
        nameEl.textContent = seat.isBot ? `${seat.displayName} (بوت)` : seat.displayName;
      }

      const subEl = pod.querySelector(`[data-sub="${idx}"]`);
      if (subEl) {
        if (!isTurn) {
          subEl.textContent = `وصلت: ${seat.finishedCount}/4`;
        } else if (matchState.phase === 'roll') {
          subEl.textContent = isMine
            ? 'دورك — ارمِ النرد!'
            : seat.isBot
              ? 'دور البوت...'
              : 'يرمي النرد...';
        } else if (matchState.phase === 'rolling') {
          subEl.textContent = `جارٍ رمي النرد (${matchState.diceValue})...`;
        } else if (matchState.pendingAction === 'no_moves_pass') {
          subEl.textContent = 'لا توجد حركة — يتخطى...';
        } else if (matchState.pendingAction === 'three_six_pass') {
          subEl.textContent = 'ثلاث ستات — يتخطى...';
        } else if (matchState.pendingAction === 'post_move_advance') {
          subEl.textContent = 'تمت الحركة — ينتقل الدور...';
        } else {
          subEl.textContent = isMine ? 'اختر قطعة للتحريك' : seat.isBot ? 'يتحرك البوت...' : 'يختار قطعة...';
        }
      }

      const diceBox = pod.querySelector(`[data-dice-box="${idx}"]`);
      if (diceBox) {
        const canClickRoll = isTurn && matchState.phase === 'roll' && isMine;
        diceBox.classList.toggle('can-roll', canClickRoll);
        diceBox.disabled = !canClickRoll;
      }

      const diceLabel = pod.querySelector(`[data-dice-label="${idx}"]`);
      if (diceLabel && matchState.lastRollSeq > 0 && matchState.lastRollSeat === idx) {
        diceLabel.textContent = `الناتج: ${matchState.diceValue}`;
      } else if (diceLabel && matchState.lastRollSeq === 0) {
        diceLabel.textContent = 'رمي';
      }
    });

    if (btnJoinOpenSeatEl) {
      const hasEmptyBotSeat = matchState.seats.some((s) => s.isBot);
      btnJoinOpenSeatEl.classList.toggle('hidden', myIdx >= 0 || !hasEmptyBotSeat);
    }
    if (chkThreeSixEl) {
      chkThreeSixEl.checked = Boolean(matchState.threeSixRule);
      chkThreeSixEl.disabled = !isHost();
    }
  }

  function renderPawns() {
    if (!pawnsLayerEl || !matchState) return;
    pawnsLayerEl.innerHTML = '';

    const activeSeat = matchState.seats[matchState.turnIdx];
    const myTurnMove =
      matchState.status === 'playing' &&
      matchState.phase === 'move' &&
      (!matchState.pendingAction || matchState.pendingAction === 'none') &&
      activeSeat &&
      !activeSeat.isBot &&
      activeSeat.uid === localUser?.uid;

    const validPawns = myTurnMove
      ? new Set(getValidPawnMoves(activeSeat, matchState.diceValue))
      : new Set();

    // تجميع القطع على نفس المربع لتوزيعها بوضوح حتى لا تغطي بعضها
    const stackMap = new Map();
    matchState.seats.forEach((seat, cIdx) => {
      seat.pawns.forEach((step, pIdx) => {
        const [r, c] = getBoardGridCoords(cIdx, pIdx, step);
        const key = `${r.toFixed(1)},${c.toFixed(1)}`;
        if (!stackMap.has(key)) stackMap.set(key, []);
        stackMap.get(key).push({ cIdx, pIdx, step, r, c });
      });
    });

    for (const group of stackMap.values()) {
      const count = group.length;
      group.forEach(({ cIdx, pIdx, step, r, c }, stackIdx) => {
        const col = LUDO_COLORS[cIdx];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `ludo-pawn ludo-pawn-${col.id}`;
        const movable = cIdx === matchState.turnIdx && validPawns.has(pIdx);
        if (movable) btn.classList.add('is-movable');
        if (step === 57) btn.classList.add('is-finished');

        const offsetAngle = (stackIdx / Math.max(1, count)) * Math.PI * 2;
        const offsetMag = count > 1 && step !== 0 && step !== 57 ? 0.16 : 0;
        const leftPct = ((c + 0.5 + Math.cos(offsetAngle) * offsetMag) / 15) * 100;
        const topPct = ((r + 0.5 + Math.sin(offsetAngle) * offsetMag) / 15) * 100;
        const scale = count > 2 ? 0.78 : count === 2 ? 0.88 : 1;

        btn.style.left = `${leftPct}%`;
        btn.style.top = `${topPct}%`;
        btn.style.transform = `translate(-50%, -50%) scale(${scale})`;
        btn.style.background = `radial-gradient(circle at 32% 28%, #ffffff, ${col.hex} 46%, ${col.dark} 100%)`;
        btn.disabled = !movable;
        btn.setAttribute('aria-label', `قطعة ${col.name} ${pIdx + 1}`);
        btn.innerHTML = `<span class="ludo-pawn-cap">${cIdx === 0 && pIdx === 0 ? '★' : ''}</span>`;

        if (movable) {
          btn.addEventListener('click', () => performMove(cIdx, pIdx));
        }

        pawnsLayerEl.appendChild(btn);
      });
    }
  }

  function renderVictoryModalIfNeeded() {
    if (!victoryModalEl || !victoryListEl || !matchState) return;
    if (matchState.status !== 'finished') {
      victoryModalEl.classList.add('hidden');
      return;
    }

    const medalLabels = ['المركز الأول', 'المركز الثاني', 'المركز الثالث', 'المركز الرابع'];
    const ordered = [...matchState.winners];
    matchState.seats.forEach((_, idx) => {
      if (!ordered.includes(idx)) ordered.push(idx);
    });

    victoryListEl.innerHTML = '';
    ordered.forEach((seatIdx, pos) => {
      const seat = matchState.seats[seatIdx];
      const col = LUDO_COLORS[seatIdx];
      const row = document.createElement('div');
      row.className = 'ludo-victory-row';
      const medalSpan = document.createElement('span');
      medalSpan.className = 'ludo-victory-medal';
      medalSpan.textContent = medalLabels[pos] || '';
      const dotSpan = document.createElement('span');
      dotSpan.className = 'ludo-victory-dot';
      dotSpan.style.backgroundColor = col.hex;
      const nameStrong = document.createElement('strong');
      nameStrong.textContent = seat.displayName;
      row.appendChild(medalSpan);
      row.appendChild(dotSpan);
      row.appendChild(nameStrong);
      victoryListEl.appendChild(row);
    });

    victoryModalEl.classList.remove('hidden');
  }

  function renderAll(triggerSpinForLatest = false) {
    if (!matchState) return;
    renderStaticBoardGrid();
    renderCornerPods();
    renderPawns();
    renderVictoryModalIfNeeded();

    if (statusBarEl) {
      statusBarEl.textContent = matchState.lastEventText || '';
    }

    if (triggerSpinForLatest && matchState.lastRollSeq !== animRollSeqSeen) {
      animRollSeqSeen = matchState.lastRollSeq;
      playDiceRollSound();
      animateDiceCube(matchState.lastRollSeat, matchState.diceValue, true);
    } else if (matchState.lastRollSeq === 0) {
      [0, 1, 2, 3].forEach((i) => animateDiceCube(i, 1, false));
    }
  }

  // ==================== المزامنة اللحظية لغرفة اللودو (RTDB بين الأجهزة والشبكات) ====================
  function publishMatchState(nextState) {
    const fbInfo = getFirebaseInternals();
    const safeState = {
      ...nextState,
      lastEventText: String(nextState.lastEventText || '').slice(0, 150),
      pendingReason: String(nextState.pendingReason || '').slice(0, 120),
    };
    const localCopy = normalizeMatchState({ ...safeState, updatedAt: Date.now() });
    matchState = localCopy;

    if (fbInfo.mode === 'firebase') {
      if (fbInfo.rtdb && fbInfo.modules?.rtdbMod?.set) {
        const { ref, set, serverTimestamp } = fbInfo.modules.rtdbMod;
        const serverPayload = {
          ...safeState,
          updatedAt: serverTimestamp ? serverTimestamp() : Date.now(),
        };
        set(ref(fbInfo.rtdb, `ludo/${DEFAULT_MATCH_ID}`), serverPayload).catch((err) => {
          console.error('[Ludo RTDB] write error:', err);
          onToast(formatFirebaseError(err, 'تعذّرت مزامنة حركة اللودو'), 'error', 3600);
        });
      } else {
        onToast('خدمة Realtime Database غير متصلة لمزامنة اللودو.', 'error', 3200);
      }
    } else if (USE_MOCK) {
      try {
        localStorage.setItem(MOCK_LUDO_STORAGE_KEY, JSON.stringify(localCopy));
        channel?.postMessage({ type: 'ludo_state', payload: localCopy });
      } catch {
        // ignore
      }
    }

    const isNewRoll = matchState.lastRollSeq !== animRollSeqSeen;
    renderAll(isNewRoll);
    runTurnManager(false);
  }

  function advanceTurn(stateCopy, extraTurn, reasonText) {
    stateCopy.phase = 'roll';
    stateCopy.pendingAction = 'none';
    stateCopy.pendingExtraTurn = false;
    stateCopy.pendingReason = '';
    if (!extraTurn) {
      stateCopy.consecutiveSixes = 0;
      let tries = 0;
      do {
        stateCopy.turnIdx = (stateCopy.turnIdx + 1) % 4;
        tries += 1;
      } while (stateCopy.seats[stateCopy.turnIdx].finishedCount === 4 && tries < 5);
    }
    const nextSeat = stateCopy.seats[stateCopy.turnIdx];
    const cleanReason = String(reasonText || '').trim();
    const prefix = cleanReason ? `${cleanReason} — ` : '';
    stateCopy.lastEventText = `${prefix}دور ${nextSeat.displayName} (${LUDO_COLORS[stateCopy.turnIdx].name})`.slice(0, 150);
  }

  function commitNextTurn(expectedTurnSeq) {
    if (!matchState || matchState.status !== 'playing') return;
    if ((matchState.turnSeq || 0) !== expectedTurnSeq) return;
    if (
      matchState.pendingAction !== 'no_moves_pass' &&
      matchState.pendingAction !== 'three_six_pass' &&
      matchState.pendingAction !== 'post_move_advance'
    ) {
      return;
    }

    clearTurnTimer();
    const next = JSON.parse(JSON.stringify(matchState));
    const extraTurn = Boolean(next.pendingExtraTurn);
    const reason = next.pendingReason || '';
    next.turnSeq = (next.turnSeq || 0) + 1;
    next.lastActorUid = localUser?.uid || '';
    advanceTurn(next, extraTurn, reason);
    publishMatchState(next);
  }

  function resolveAfterDiceRoll(expectedTurnSeq) {
    if (!matchState || matchState.status !== 'playing') return;
    if ((matchState.turnSeq || 0) !== expectedTurnSeq) return;
    if (matchState.phase !== 'rolling') return;

    clearTurnTimer();
    const next = JSON.parse(JSON.stringify(matchState));
    const seatIdx = next.turnIdx;
    const seat = next.seats[seatIdx];
    const rolled = next.diceValue;
    next.turnSeq = (next.turnSeq || 0) + 1;
    next.phase = 'move';

    // قاعدة 3 ستات متتالية اختيارية
    if (rolled === 6) {
      next.consecutiveSixes = (next.consecutiveSixes || 0) + 1;
      if (next.threeSixRule && next.consecutiveSixes >= 3) {
        next.consecutiveSixes = 0;
        next.pendingAction = 'three_six_pass';
        next.pendingExtraTurn = false;
        next.pendingReason = `${seat.displayName} رمى ثلاث ستّات`;
        next.lastEventText = `${seat.displayName} رمى ثلاث ستّات متتالية — أُلغي الدور!`.slice(0, 150);
        publishMatchState(next);
        return;
      }
    } else {
      next.consecutiveSixes = 0;
    }

    const validMoves = getValidPawnMoves(seat, rolled);
    if (validMoves.length === 0) {
      next.consecutiveSixes = 0;
      next.pendingAction = 'no_moves_pass';
      next.pendingExtraTurn = false;
      next.pendingReason = `${seat.displayName} لا يملك حركة`;
      next.lastEventText = `${seat.displayName} رمى ${rolled} — لا توجد حركة متاحة، ينتقل الدور...`.slice(0, 150);
      publishMatchState(next);
      return;
    }

    next.pendingAction = 'none';
    next.pendingExtraTurn = false;
    next.pendingReason = '';
    next.lastEventText = (
      seat.isBot
        ? `${seat.displayName} رمى ${rolled} — يتحرك البوت...`
        : `${seat.displayName} رمى ${rolled}! اختر قطعة للتحريك.`
    ).slice(0, 150);
    publishMatchState(next);
  }

  function performRoll(seatIdx, options = {}) {
    const isAutomatedBot = Boolean(options.isBotAuto);
    if (!matchState || matchState.status !== 'playing') return;
    if (matchState.turnIdx !== seatIdx || matchState.phase !== 'roll') return;
    const seat = matchState.seats[seatIdx];
    if (!seat) return;
    if (!isAutomatedBot && !seat.isBot && seat.uid !== localUser?.uid) {
      onToast('انتظر دورك لرمي النرد!', 'warning', 2200);
      return;
    }

    clearTurnTimer();
    const rolled = Math.floor(Math.random() * 6) + 1;
    const next = JSON.parse(JSON.stringify(matchState));
    next.diceValue = rolled;
    next.lastRollSeq = (next.lastRollSeq || 0) + 1;
    next.lastRollSeat = seatIdx;
    next.turnSeq = (next.turnSeq || 0) + 1;
    next.phase = 'rolling';
    next.pendingAction = 'finish_roll';
    next.pendingExtraTurn = false;
    next.pendingReason = '';
    next.lastActorUid = localUser?.uid || '';
    next.lastEventText = `${seat.displayName} رمى ${rolled}...`.slice(0, 150);
    publishMatchState(next);
  }

  function pickSmartBotPawn(stateObj, seatIdx, diceValue) {
    const seat = stateObj.seats[seatIdx];
    const valid = getValidPawnMoves(seat, diceValue);
    if (valid.length === 0) return -1;
    if (valid.length === 1) return valid[0];

    let bestPawn = valid[0];
    let bestScore = -999;

    for (const pIdx of valid) {
      const curStep = seat.pawns[pIdx];
      const nextStep = curStep === 0 ? 1 : curStep + diceValue;
      let score = nextStep * 1.1;

      if (nextStep === 57) score += 200; // الأولوية الكبرى: الوصول للهدف
      if (curStep === 0 && diceValue === 6) score += 85; // إخراج قطعة جديدة

      const nextTrack = getPawnTrackIndex(seatIdx, nextStep);
      if (nextTrack >= 0) {
        if (SAFE_INDICES.has(nextTrack)) score += 32;
        // فحص هل سيأكل خصماً؟
        for (let oIdx = 0; oIdx < 4; oIdx++) {
          if (oIdx === seatIdx) continue;
          const opp = stateObj.seats[oIdx];
          for (const oStep of opp.pawns) {
            if (getPawnTrackIndex(oIdx, oStep) === nextTrack && !SAFE_INDICES.has(nextTrack)) {
              score += 140;
            }
          }
        }
      }

      if (score > bestScore) {
        bestScore = score;
        bestPawn = pIdx;
      }
    }
    return bestPawn;
  }

  function performMove(seatIdx, pawnIdx, options = {}) {
    const isAutomated = Boolean(options.isAuto);
    if (!matchState || matchState.status !== 'playing') return;
    if (matchState.turnIdx !== seatIdx || matchState.phase !== 'move') return;
    if (matchState.pendingAction && matchState.pendingAction !== 'none') return;
    const seatCur = matchState.seats[seatIdx];
    if (!seatCur) return;
    if (!isAutomated && !seatCur.isBot && seatCur.uid !== localUser?.uid) {
      onToast('لا يمكنك تحريك قطعة لا تخصك!', 'warning', 2200);
      return;
    }

    const valid = getValidPawnMoves(seatCur, matchState.diceValue);
    if (!valid.includes(pawnIdx)) return;

    clearTurnTimer();
    const next = JSON.parse(JSON.stringify(matchState));
    const seat = next.seats[seatIdx];
    const dice = next.diceValue;
    const prevStep = seat.pawns[pawnIdx];
    const nextStep = prevStep === 0 ? 1 : prevStep + dice;
    seat.pawns[pawnIdx] = nextStep;
    seat.finishedCount = seat.pawns.filter((s) => s === 57).length;

    let captured = false;
    let reachedHome = false;
    let eventNote = `${seat.displayName} حرّك القطعة`;

    if (nextStep === 57) {
      reachedHome = true;
      eventNote = `${seat.displayName} أدخل قطعة إلى مثلث النهاية.`;
      playCaptureSound();
    } else if (nextStep >= 1 && nextStep <= 51) {
      const targetTrack = getPawnTrackIndex(seatIdx, nextStep);
      if (!SAFE_INDICES.has(targetTrack)) {
        for (let oIdx = 0; oIdx < 4; oIdx++) {
          if (oIdx === seatIdx) continue;
          const opp = next.seats[oIdx];
          opp.pawns.forEach((oStep, opIdx) => {
            if (getPawnTrackIndex(oIdx, oStep) === targetTrack) {
              opp.pawns[opIdx] = 0;
              captured = true;
              eventNote = `${seat.displayName} أكل قطعة ${opp.displayName}.`;
            }
          });
        }
      }
      if (captured) playCaptureSound();
      else playPawnStepSound();
    } else {
      playPawnStepSound();
    }

    next.turnSeq = (next.turnSeq || 0) + 1;
    next.lastActorUid = localUser?.uid || '';

    // فحص الفوز الكامل (4 قطع وصلت إلى 57)
    if (seat.finishedCount >= 4 && !next.winners.includes(seatIdx)) {
      next.winners.push(seatIdx);
      playVictoryFanfare();
      eventNote = `فاز ${seat.displayName} بالمركز #${next.winners.length}.`;
      if (next.winners.length >= 3) {
        next.status = 'finished';
        next.pendingAction = 'none';
        next.pendingExtraTurn = false;
        next.pendingReason = '';
        next.lastEventText = eventNote.slice(0, 150);
        publishMatchState(next);
        return;
      }
    }

    const extraTurn = seat.finishedCount < 4 && (dice === 6 || captured || reachedHome);
    next.phase = 'move';
    next.pendingAction = 'post_move_advance';
    next.pendingExtraTurn = extraTurn;
    next.pendingReason = extraTurn ? `${eventNote} (دور إضافي!)` : eventNote;
    next.lastEventText = (extraTurn ? `${eventNote} (دور إضافي!)` : eventNote).slice(0, 150);
    publishMatchState(next);
  }

  /**
   * مدير الأدوار الصارم (Strict Turn Manager):
   * - لا يُلغي المؤقّت النشط أبداً عند عودة صدى نفس الحالة من Firebase RTDB.
   * - ينتظر انتهاء دوران النرد (DICE_ANIM_MS) ثم انتهاء حركة القطعة (PAWN_MOVE_ANIM_MS)
   *   وبعد تأخير 1 ثانية ينقل الدور تلقائياً للاعب أو البوت التالي.
   * - يعالج أيضاً أي حالة عالقة قديمة فيها phase='move' ولا توجد أي حركة متاحة.
   */
  function runTurnManager(force = false) {
    if (!isOpen || !matchState || matchState.status !== 'playing') {
      clearTurnTimer();
      return;
    }

    const stateKey = getTurnStateKey(matchState);
    if (!force && stateKey === lastScheduledKey && turnTimerId !== 0) {
      return; // تجاهل صدى RTDB لنفس الحالة حتى لا ينقطع المؤقّت!
    }

    clearTurnTimer();

    const expectedTurnSeq = matchState.turnSeq || 0;
    const activeSeat = matchState.seats[matchState.turnIdx];
    if (!activeSeat) return;

    // 1) تخطي تلقائي لأي مقعد أكمل كل قطعه الـ 4
    if (activeSeat.finishedCount >= 4 && matchState.pendingAction === 'none') {
      const extraMs = getDriverExtraDelayMs(matchState);
      if (extraMs >= 0) {
        lastScheduledKey = stateKey;
        turnTimerId = window.setTimeout(() => {
          turnTimerId = 0;
          lastScheduledKey = '';
          if (!isOpen || !matchState || (matchState.turnSeq || 0) !== expectedTurnSeq) return;
          const next = JSON.parse(JSON.stringify(matchState));
          next.turnSeq = (next.turnSeq || 0) + 1;
          next.lastActorUid = localUser?.uid || '';
          advanceTurn(next, false, `${activeSeat.displayName} أنهى الجولة`);
          publishMatchState(next);
        }, TURN_DELAY_MS + extraMs);
      }
      return;
    }

    // 2) مرحلة دوران النرد → بعد انتهاء الأنميشن تُحتسب الحركات المتاحة
    if (matchState.phase === 'rolling' || matchState.pendingAction === 'finish_roll') {
      const extraMs = getDriverExtraDelayMs(matchState);
      if (extraMs >= 0) {
        lastScheduledKey = stateKey;
        turnTimerId = window.setTimeout(() => {
          turnTimerId = 0;
          lastScheduledKey = '';
          resolveAfterDiceRoll(expectedTurnSeq);
        }, DICE_ANIM_MS + extraMs);
      }
      return;
    }

    // 3) تمرير الدور بعد انعدام الحركات أو قاعدة 3 ستّات (تأخير 1 ثانية)
    if (
      matchState.pendingAction === 'no_moves_pass' ||
      matchState.pendingAction === 'three_six_pass'
    ) {
      const extraMs = getDriverExtraDelayMs(matchState);
      if (extraMs >= 0) {
        lastScheduledKey = stateKey;
        turnTimerId = window.setTimeout(() => {
          turnTimerId = 0;
          lastScheduledKey = '';
          commitNextTurn(expectedTurnSeq);
        }, TURN_DELAY_MS + extraMs);
      }
      return;
    }

    // 4) تمرير الدور بعد انتهاء انزلاق القطعة + تأخير 1 ثانية
    if (matchState.pendingAction === 'post_move_advance') {
      const extraMs = getDriverExtraDelayMs(matchState);
      if (extraMs >= 0) {
        lastScheduledKey = stateKey;
        turnTimerId = window.setTimeout(() => {
          turnTimerId = 0;
          lastScheduledKey = '';
          commitNextTurn(expectedTurnSeq);
        }, PAWN_MOVE_ANIM_MS + TURN_DELAY_MS + extraMs);
      }
      return;
    }

    // 5) حماية ذاتية ضد أي حالة قديمة/عالقة فيها phase='move' ولا توجد أي حركة متاحة
    if (matchState.phase === 'move') {
      const validMoves = getValidPawnMoves(activeSeat, matchState.diceValue);
      if (validMoves.length === 0) {
        const extraMs = getDriverExtraDelayMs({
          ...matchState,
          pendingAction: 'no_moves_pass',
        });
        if (extraMs >= 0) {
          lastScheduledKey = stateKey;
          turnTimerId = window.setTimeout(() => {
            turnTimerId = 0;
            lastScheduledKey = '';
            if (!isOpen || !matchState || (matchState.turnSeq || 0) !== expectedTurnSeq) return;
            const next = JSON.parse(JSON.stringify(matchState));
            next.turnSeq = (next.turnSeq || 0) + 1;
            next.consecutiveSixes = 0;
            next.lastActorUid = localUser?.uid || '';
            advanceTurn(next, false, `${activeSeat.displayName} لا يملك حركة`);
            publishMatchState(next);
          }, TURN_DELAY_MS + extraMs);
        }
        return;
      }

      // إذا كان البوت في مرحلة التحريك → يختار ويتحرك تلقائياً بعد 1 ثانية
      if (activeSeat.isBot) {
        const extraMs = getDriverExtraDelayMs(matchState);
        if (extraMs >= 0) {
          lastScheduledKey = stateKey;
          turnTimerId = window.setTimeout(() => {
            turnTimerId = 0;
            lastScheduledKey = '';
            if (!isOpen || !matchState || (matchState.turnSeq || 0) !== expectedTurnSeq) return;
            if (matchState.turnIdx !== activeSeat.colorIdx || matchState.phase !== 'move') return;
            const chosen = pickSmartBotPawn(matchState, activeSeat.colorIdx, matchState.diceValue);
            if (chosen >= 0) {
              performMove(activeSeat.colorIdx, chosen, { isAuto: true });
            } else {
              const pass = JSON.parse(JSON.stringify(matchState));
              pass.turnSeq = (pass.turnSeq || 0) + 1;
              pass.lastActorUid = localUser?.uid || '';
              advanceTurn(pass, false, `${activeSeat.displayName} لا يملك حركة`);
              publishMatchState(pass);
            }
          }, BOT_MOVE_DELAY_MS + extraMs);
        }
        return;
      }

      // إذا كان اللاعب البشري المحلي لديه حركة واحدة فقط → تتحرك تلقائياً بسلاسة
      if (activeSeat.uid === localUser?.uid && validMoves.length === 1) {
        lastScheduledKey = stateKey;
        turnTimerId = window.setTimeout(() => {
          turnTimerId = 0;
          lastScheduledKey = '';
          if (!isOpen || !matchState || (matchState.turnSeq || 0) !== expectedTurnSeq) return;
          if (matchState.turnIdx === activeSeat.colorIdx && matchState.phase === 'move') {
            performMove(activeSeat.colorIdx, validMoves[0], { isAuto: true });
          }
        }, AUTO_SINGLE_MOVE_MS);
      }
      return;
    }

    // 6) إذا كان الدور لبوت في مرحلة الرمي → يرمي النرد تلقائياً بعد 1 ثانية
    if (matchState.phase === 'roll' && activeSeat.isBot) {
      const extraMs = getDriverExtraDelayMs(matchState);
      if (extraMs >= 0) {
        lastScheduledKey = stateKey;
        turnTimerId = window.setTimeout(() => {
          turnTimerId = 0;
          lastScheduledKey = '';
          if (!isOpen || !matchState || (matchState.turnSeq || 0) !== expectedTurnSeq) return;
          if (matchState.turnIdx === activeSeat.colorIdx && matchState.phase === 'roll') {
            performRoll(activeSeat.colorIdx, { isBotAuto: true });
          }
        }, BOT_ROLL_DELAY_MS + extraMs);
      }
    }
  }

  function claimOpenSeatForLocalUser() {
    if (!localUser || !localProfile || !matchState) return;
    if (getLocalSeatIdx() >= 0) return;
    const openIdx = matchState.seats.findIndex((s) => s.isBot);
    if (openIdx < 0) {
      onToast('كل المقاعد الأربعة ممتلئة حالياً.', 'info', 2400);
      return;
    }
    const next = JSON.parse(JSON.stringify(matchState));
    next.seats[openIdx] = {
      ...next.seats[openIdx],
      uid: localUser.uid,
      displayName: String(localProfile.displayName || localUser.displayName || 'صديق').slice(0, 18),
      avatarColor: localProfile.avatarColor || '#2c7a7b',
      avatarPhoto: localProfile.avatarPhoto || '',
      role: localUser.role || 'visitor',
      isBot: false,
    };
    // إذا أخذ اللاعب مقعد البوت النشط قبل الرمي أو التحريك، نلغي مؤقّت البوت فوراً بتحديث turnSeq
    if (next.turnIdx === openIdx && next.pendingAction === 'none') {
      next.turnSeq = (next.turnSeq || 0) + 1;
      clearTurnTimer();
    }
    next.lastEventText = `انضم ${next.seats[openIdx].displayName} إلى اللون ${LUDO_COLORS[openIdx].name}!`.slice(0, 150);
    publishMatchState(next);
  }

  function startNewGame() {
    if (!localUser || !localProfile) return;
    clearTurnTimer();
    animRollSeqSeen = -1;
    const fresh = createEmptyMatchState(
      localUser,
      localProfile,
      chkThreeSixEl ? chkThreeSixEl.checked : true
    );
    victoryModalEl?.classList.add('hidden');
    publishMatchState(fresh);
    onToast('بدأت جولة لودو جديدة.', 'success', 2600);
  }

  function applyRemoteState(rawVal) {
    const normalized = normalizeMatchState(rawVal);
    if (!normalized) return;
    if (normalized.lastRollSeq < animRollSeqSeen) {
      animRollSeqSeen = -1;
      clearTurnTimer();
    }
    matchState = normalized;
    renderAll(normalized.lastRollSeq !== animRollSeqSeen);
    runTurnManager(false);
  }

  function connectSync() {
    const fbInfo = getFirebaseInternals();
    if (fbInfo.mode === 'firebase') {
      if (!fbInfo.rtdb || !fbInfo.modules?.rtdbMod?.onValue) {
        onToast('خدمة Realtime Database غير متاحة للعبة اللودو حالياً.', 'error', 3600);
        return false;
      }
      if (rtdbRef && rtdbHandler) return true;
      const { ref, onValue } = fbInfo.modules.rtdbMod;
      rtdbRef = ref(fbInfo.rtdb, `ludo/${DEFAULT_MATCH_ID}`);
      rtdbHandler = (snap) => {
        const val = snap?.val?.();
        if (val && Array.isArray(val.seats)) {
          applyRemoteState(val);
        } else if (localUser && localProfile && !matchState) {
          startNewGame();
        }
      };
      onValue(rtdbRef, rtdbHandler, (err) => {
        console.error('[Ludo RTDB] listener error:', err);
        onToast(formatFirebaseError(err, 'تعذّرت قراءة حالة اللودو من السيرفر'), 'error', 3600);
      });
      return true;
    }

    if (!USE_MOCK) return false;
    try {
      if (typeof BroadcastChannel !== 'undefined' && !channel) {
        channel = new BroadcastChannel(MOCK_LUDO_CHANNEL);
        channel.onmessage = (event) => {
          const msg = event?.data;
          if (msg?.type === 'ludo_state' && msg.payload) {
            applyRemoteState(msg.payload);
          }
        };
      }
      const raw = localStorage.getItem(MOCK_LUDO_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const normalized = normalizeMatchState(parsed);
        if (normalized) {
          matchState = normalized;
        }
      }
    } catch {
      // ignore
    }
    return false;
  }

  function disconnectSync() {
    clearTimers();
    if (rtdbRef && rtdbHandler) {
      try {
        getFirebaseInternals().modules?.rtdbMod?.off?.(rtdbRef, 'value', rtdbHandler);
      } catch {
        // ignore
      }
    }
    rtdbRef = null;
    rtdbHandler = null;
    if (channel) {
      try {
        channel.close();
      } catch {
        // ignore
      }
      channel = null;
    }
  }

  /**
   * إظهار فقاعة إيموجي/رسالة عائمة فوق بطاقة اللاعب في اللودو لمدة 4 ثوانٍ
   */
  function showPlayerBubble(uid, text) {
    if (!matchState || !uid || !text) return;
    const seatIdx = matchState.seats.findIndex((s) => !s.isBot && s.uid === uid);
    if (seatIdx < 0) return;
    const bub = cornerPods[seatIdx]?.querySelector(`[data-bubble="${seatIdx}"]`);
    if (!bub) return;
    bub.setAttribute('dir', 'auto');
    bub.textContent = text;
    bub.classList.remove('hidden', 'leaving');
    if (bub._timer) clearTimeout(bub._timer);
    bub._timer = window.setTimeout(() => {
      bub.classList.add('leaving');
      window.setTimeout(() => bub.classList.add('hidden'), 260);
    }, 3800);
  }

  function open(user, profile) {
    if (!onRequestSeatCheck()) return;
    localUser = user;
    localProfile = profile;
    isOpen = true;
    overlayEl?.classList.remove('hidden');

    const waitingForRtdb = connectSync();
    if (matchState) {
      renderAll(false);
      runTurnManager(true);
    } else if (!waitingForRtdb) {
      matchState = createEmptyMatchState(user, profile, true);
      publishMatchState(matchState);
    } else if (statusBarEl) {
      statusBarEl.textContent = 'جاري مزامنة الطاولة مع السيرفر...';
    }
  }

  function close() {
    isOpen = false;
    clearTimers();
    overlayEl?.classList.add('hidden');
    victoryModalEl?.classList.add('hidden');
    isZoomed = false;
    boardWrapEl?.classList.remove('is-zoomed');
    onClose();
  }

  // ربط أزرار الواجهة
  btnCloseEl?.addEventListener('click', close);
  btnZoomEl?.addEventListener('click', () => {
    isZoomed = !isZoomed;
    boardWrapEl?.classList.toggle('is-zoomed', isZoomed);
    btnZoomEl.textContent = isZoomed ? 'تصغير' : 'تكبير اللوحة';
  });
  btnNewGameEl?.addEventListener('click', startNewGame);
  btnVictoryReplayEl?.addEventListener('click', startNewGame);
  btnJoinOpenSeatEl?.addEventListener('click', claimOpenSeatForLocalUser);
  chkThreeSixEl?.addEventListener('change', () => {
    if (!matchState || !isHost()) return;
    const next = JSON.parse(JSON.stringify(matchState));
    next.threeSixRule = Boolean(chkThreeSixEl.checked);
    publishMatchState(next);
  });

  // ربط أزرار الإيموجي والدردشة السريعة داخل اللودو
  overlayEl?.querySelectorAll('[data-ludo-emoji]')?.forEach((btn) => {
    btn.addEventListener('click', () => onSendEmoji(btn.dataset.ludoEmoji));
  });
  const ludoChatInput = document.getElementById('ludo-chat-input');
  const btnLudoChatSend = document.getElementById('btn-ludo-chat-send');
  const sendFromLudoBar = () => {
    if (!ludoChatInput) return;
    const res = onSendChat(ludoChatInput.value);
    if (res?.ok) ludoChatInput.value = '';
  };
  btnLudoChatSend?.addEventListener('click', sendFromLudoBar);
  ludoChatInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') sendFromLudoBar();
  });

  return {
    open,
    close,
    isOpen: () => isOpen,
    showPlayerBubble,
    dispose: () => {
      close();
      disconnectSync();
    },
  };
}
