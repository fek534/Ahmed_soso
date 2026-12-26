/**
 * عالم أسماء — رحلة الـ 19
 * js/zones/hall.js — قاعة الاحتفال الملكية ثلاثية الأبعاد (المرحلة 6)
 * - مشرقة، دافئة واحتفالية بأرضية رخام عاجي وذهبي وأعمدة وثريات كريستال وعقود بالونات وFairy Lights
 * - كرسي الملكة (Queen's Throne) في صدر القاعة على منصة بدرجتين — حصري لأسماء فقط
 * - مقاعد الأصحاب حول المائدة الملكية + منصة طاولة اللودو 3D مع 4 كراسي ولوحة «بدء جولة لودو»
 * - إحداثيات جلوس دقيقة جداً (True Seated Pose) دون اختراق الكرسي أو الطفو
 */

import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';
import { createHumanAvatar } from '../avatar.js';

const HALL_HALF_W = 10.6;
const HALL_HALF_D = 11.4;
const HALL_H = 7.4;

function makeSignTexture(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return { canvas, ctx, tex };
}

function drawRoyalBanner(bundle, title, subtitle) {
  const { ctx, canvas, tex } = bundle;
  const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  grad.addColorStop(0, '#5a1e2e');
  grad.addColorStop(0.5, '#7c2b40');
  grad.addColorStop(1, '#5a1e2e');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(8, 8, canvas.width - 16, canvas.height - 16, 26);
  ctx.fill();

  ctx.lineWidth = 10;
  ctx.strokeStyle = '#f2cc6c';
  ctx.stroke();

  ctx.lineWidth = 3;
  ctx.strokeStyle = '#ffe9a8';
  ctx.beginPath();
  ctx.roundRect(22, 22, canvas.width - 44, canvas.height - 44, 18);
  ctx.stroke();

  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff8dc';
  ctx.font = 'bold 58px Amiri, "IBM Plex Sans Arabic", serif';
  ctx.fillText(title, canvas.width / 2, canvas.height * 0.42);

  ctx.fillStyle = '#f7d582';
  ctx.font = '700 28px "IBM Plex Sans Arabic", Tahoma, sans-serif';
  ctx.fillText(subtitle, canvas.width / 2, canvas.height * 0.76);
  tex.needsUpdate = true;
}

function drawPlaqueSign(bundle, text, subText = '', bg = '#3c1e29', border = '#f0c766') {
  const { ctx, canvas, tex } = bundle;
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(6, 6, canvas.width - 12, canvas.height - 12, 16);
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = border;
  ctx.stroke();

  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff7df';
  ctx.font = 'bold 34px "IBM Plex Sans Arabic", Tahoma, sans-serif';
  ctx.fillText(text, canvas.width / 2, subText ? canvas.height * 0.4 : canvas.height * 0.52);

  if (subText) {
    ctx.fillStyle = '#f6d47d';
    ctx.font = '700 22px "IBM Plex Sans Arabic", Tahoma, sans-serif';
    ctx.fillText(subText, canvas.width / 2, canvas.height * 0.74);
  }
  tex.needsUpdate = true;
}

function createChandelier(goldMat, glowDotTex, shared) {
  const group = new THREE.Group();

  const chain = new THREE.Mesh(shared.chChainGeo, goldMat);
  chain.position.y = 0.68;
  group.add(chain);

  const ringOuter = new THREE.Mesh(shared.chRingOuterGeo, goldMat);
  ringOuter.rotation.x = Math.PI / 2;
  group.add(ringOuter);

  const ringInner = new THREE.Mesh(shared.chRingInnerGeo, goldMat);
  ringInner.rotation.x = Math.PI / 2;
  ringInner.position.y = 0.24;
  group.add(ringInner);

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const x = Math.cos(a) * 1.05;
    const z = Math.sin(a) * 1.05;

    const arm = new THREE.Mesh(shared.chBulbGeo, shared.chBulbMat);
    arm.position.set(x, 0.16, z);
    group.add(arm);

    const drop = new THREE.Mesh(shared.chDropGeo, shared.chCrystalMat);
    drop.scale.set(0.7, 1.6, 0.7);
    drop.position.set(x * 0.92, -0.22, z * 0.92);
    group.add(drop);
  }

  const centerDrop = new THREE.Mesh(shared.chCenterDropGeo, shared.chCrystalMat);
  centerDrop.scale.set(0.8, 1.5, 0.8);
  centerDrop.position.y = -0.28;
  group.add(centerDrop);

  const halo = new THREE.Sprite(shared.chHaloMat);
  halo.scale.set(3.4, 3.4, 1);
  group.add(halo);

  return group;
}

function createBalloonCluster(shared) {
  const group = new THREE.Group();
  const positions = [
    [-0.28, 0.25, 0.12, 0.28],
    [0.24, 0.36, -0.1, 0.27],
    [0, 0.62, 0.05, 0.31],
    [-0.18, 0.84, -0.14, 0.25],
    [0.22, 0.88, 0.14, 0.24],
  ];

  positions.forEach(([x, y, z, r], i) => {
    const b = new THREE.Mesh(shared.balloonGeo, shared.balloonMats[i % shared.balloonMats.length]);
    b.scale.set(r, r * 1.15, r);
    b.position.set(x, y, z);
    group.add(b);

    const str = new THREE.Mesh(shared.balloonStringGeo, shared.balloonStringMat);
    str.scale.y = y + 0.5;
    str.position.set(x * 0.55, (y - 0.5) * 0.5, z * 0.55);
    str.rotation.z = -x * 0.4;
    group.add(str);
  });

  return group;
}

function createGuestChair(goldMat, velvetMat, cushionMat, shared) {
  const group = new THREE.Group();

  // ارتفاع سطح المقعد بالضبط 0.46 متر فوق الأرض (بدون castShadow على الأرجل الدقيقة لتخفيف العبء)
  const legH = 0.42;
  for (const [lx, lz] of [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]]) {
    const leg = new THREE.Mesh(shared.chairLegGeo, goldMat);
    leg.position.set(lx, legH / 2, lz);
    group.add(leg);
  }

  // قاعدة خشبية/ذهبية
  const baseFrame = new THREE.Mesh(shared.chairBaseGeo, goldMat);
  baseFrame.position.y = 0.41;
  group.add(baseFrame);

  // وسادة المقعد (السطح العلوي = 0.435 + 0.045 = 0.48m)
  const cushion = new THREE.Mesh(shared.chairCushionGeo, cushionMat);
  cushion.position.y = 0.435;
  cushion.receiveShadow = true;
  group.add(cushion);

  // مسند الظهر المقوّس الفخم
  const backFrame = new THREE.Mesh(shared.chairBackFrameGeo, goldMat);
  backFrame.position.set(0, 0.78, -0.24);
  group.add(backFrame);

  const backPad = new THREE.Mesh(shared.chairBackPadGeo, velvetMat);
  backPad.position.set(0, 0.78, -0.205);
  group.add(backPad);

  const crownTop = new THREE.Mesh(shared.chairCrownGeo, goldMat);
  crownTop.scale.set(1.2, 0.85, 0.7);
  crownTop.position.set(0, 1.12, -0.24);
  group.add(crownTop);

  return { group, seatSurfaceLocalY: 0.48 };
}

function createQueensThrone(goldMat, velvetMat, cushionMat) {
  const group = new THREE.Group();

  // قاعدة العرش المذهبة
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.44, 1.06), goldMat);
  base.position.y = 0.22;
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);

  // وسادة الجلوس السميكة (سطح الجلوس = 0.44 + 0.14 = 0.58m محلي فوق المنصة)
  const seatCushion = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.16, 0.88), cushionMat);
  seatCushion.position.set(0, 0.50, 0.02);
  seatCushion.castShadow = true;
  group.add(seatCushion);

  // مسند الظهر الملكي المرتفع
  const backArch = new THREE.Mesh(new THREE.BoxGeometry(1.28, 1.85, 0.14), goldMat);
  backArch.position.set(0, 1.44, -0.44);
  backArch.castShadow = true;
  group.add(backArch);

  const backTopCircle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.64, 0.64, 0.14, 24),
    goldMat
  );
  backTopCircle.rotation.x = Math.PI / 2;
  backTopCircle.position.set(0, 2.34, -0.44);
  group.add(backTopCircle);

  const backVelvet = new THREE.Mesh(new THREE.BoxGeometry(1.02, 1.65, 0.1), velvetMat);
  backVelvet.position.set(0, 1.4, -0.36);
  group.add(backVelvet);

  const backVelvetTop = new THREE.Mesh(
    new THREE.CylinderGeometry(0.51, 0.51, 0.1, 20),
    velvetMat
  );
  backVelvetTop.rotation.x = Math.PI / 2;
  backVelvetTop.position.set(0, 2.22, -0.36);
  group.add(backVelvetTop);

  // تاج ملكي بارز أعلى العرش
  const finialBase = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, 0.12, 12), goldMat);
  finialBase.position.set(0, 3.0, -0.44);
  group.add(finialBase);
  for (let i = -2; i <= 2; i++) {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.28, 6), goldMat);
    spike.position.set(i * 0.11, 3.16, -0.44);
    spike.rotation.z = -i * 0.12;
    group.add(spike);
  }

  // مسندان جانبيان منقوشان
  for (const side of [-1, 1]) {
    const armPillar = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.42, 0.88), goldMat);
    armPillar.position.set(side * 0.58, 0.65, 0.02);
    armPillar.castShadow = true;
    group.add(armPillar);

    const armTop = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.88, 12), velvetMat);
    armTop.rotation.x = Math.PI / 2;
    armTop.position.set(side * 0.58, 0.86, 0.02);
    group.add(armTop);

    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), goldMat);
    finial.position.set(side * 0.58, 0.88, 0.46);
    group.add(finial);
  }

  return { group, seatSurfaceLocalY: 0.58 };
}

function buildLudoTableAssembly(goldMat, woodMat) {
  const group = new THREE.Group();

  // منصة دائرية دافئة تحت ركن اللودو
  const rug = new THREE.Mesh(
    new THREE.CylinderGeometry(2.85, 2.9, 0.03, 32),
    new THREE.MeshStandardMaterial({ color: 0x6f2336, roughness: 0.9 })
  );
  rug.position.y = 0.015;
  rug.receiveShadow = true;
  group.add(rug);

  const rugTrim = new THREE.Mesh(new THREE.TorusGeometry(2.84, 0.035, 8, 42), goldMat);
  rugTrim.rotation.x = Math.PI / 2;
  rugTrim.position.y = 0.03;
  group.add(rugTrim);

  // طاولة مربعة ملكية أنيقة
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.46, 0.72, 16), goldMat);
  ped.position.y = 0.36;
  ped.castShadow = true;
  group.add(ped);

  const tabletop = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.08, 1.78), woodMat);
  tabletop.position.y = 0.76;
  tabletop.castShadow = true;
  tabletop.receiveShadow = true;
  group.add(tabletop);

  const tableTrim = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.055, 1.86), goldMat);
  tableTrim.position.y = 0.74;
  group.add(tableTrim);

  // لوحة اللودو ثلاثية الأبعاد الملونة أعلى الطاولة
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(1.36, 0.04, 1.36),
    new THREE.MeshStandardMaterial({ color: 0xfff8e6, roughness: 0.55 })
  );
  board.position.y = 0.82;
  group.add(board);

  const quads = [
    [-0.41, -0.41, 0xd64550],
    [0.41, -0.41, 0x2d8a63],
    [-0.41, 0.41, 0x3569a8],
    [0.41, 0.41, 0xd9a12b],
  ];
  quads.forEach(([qx, qz, col]) => {
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.02, 0.46),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.45 })
    );
    pad.position.set(qx, 0.85, qz);
    group.add(pad);

    // قطعتا لودو صغيرتان للزينة البصرية
    const pawn = new THREE.Mesh(
      new THREE.ConeGeometry(0.042, 0.14, 10),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.35 })
    );
    pawn.position.set(qx * 0.9, 0.92, qz * 0.9);
    group.add(pawn);
  });

  // نرد صغير أبيض في وسط اللوحة
  const die = new THREE.Mesh(
    new THREE.BoxGeometry(0.11, 0.11, 0.11),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 })
  );
  die.position.set(0, 0.895, 0);
  die.rotation.y = Math.PI / 5;
  group.add(die);

  // لوحة تفاعلية أنيقة فوق طاولة اللودو: «بدء جولة لودو»
  const signBundle = makeSignTexture(384, 112);
  drawPlaqueSign(signBundle, 'بدء جولة لودو', '4 كراسي جاهزة للمنافسة', '#2a3d5a', '#f2cc6c');
  const signPost = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.56, 8), goldMat);
  signPost.position.set(0, 1.12, -0.78);
  group.add(signPost);

  const signMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.42, 0.42),
    new THREE.MeshBasicMaterial({ map: signBundle.tex, side: THREE.DoubleSide })
  );
  signMesh.position.set(0, 1.48, -0.78);
  group.add(signMesh);

  return { group, signTex: signBundle.tex };
}

/**
 * إنشاء قاعة الاحتفال الملكية الكاملة
 */
export function createCelebrationHallZone(textures) {
  const root = new THREE.Group();
  root.name = 'zone_celebration_hall';

  const colliders = [];
  const interactables = [];
  const seats = new Map();
  const disposableTextures = [];

  // ==================== خامات القاعة الملكية ====================
  const floorMat = new THREE.MeshStandardMaterial({
    map: textures.marble.map,
    roughnessMap: textures.marble.roughnessMap,
    color: 0xfff8ea,
    roughness: 0.24,
    metalness: 0.08,
  });

  const wallMat = new THREE.MeshStandardMaterial({
    map: textures.wallpaper.map,
    color: 0xf4e8d2,
    roughness: 0.78,
    metalness: 0.02,
  });

  const goldMat = new THREE.MeshStandardMaterial({
    map: textures.gold.map,
    color: 0xebd07f,
    roughness: 0.22,
    metalness: 0.82,
  });

  const velvetMat = new THREE.MeshStandardMaterial({
    map: textures.velvetBurgundy.map,
    color: 0x862338,
    roughness: 0.78,
    metalness: 0.06,
  });

  const cushionMat = new THREE.MeshStandardMaterial({
    color: 0xa3324a,
    roughness: 0.65,
    metalness: 0.05,
  });

  const ivoryCarpetMat = new THREE.MeshStandardMaterial({
    color: 0xf8e7c6,
    roughness: 0.88,
  });

  const woodMat = new THREE.MeshStandardMaterial({
    map: textures.parquet.map,
    color: 0x8b5a34,
    roughness: 0.48,
    metalness: 0.08,
  });

  // أشكال وخامات مشتركة لتقليل عدد الـ draw calls واستهلاك الذاكرة على الموبايل
  const balloonPalette = [0xf2c967, 0xf2b5c4, 0x8f243b, 0xfff3d9];
  const shared = {
    chChainGeo: new THREE.CylinderGeometry(0.03, 0.03, 1.35, 6),
    chRingOuterGeo: new THREE.TorusGeometry(1.05, 0.055, 6, 20),
    chRingInnerGeo: new THREE.TorusGeometry(0.55, 0.04, 6, 16),
    chBulbGeo: new THREE.SphereGeometry(0.085, 6, 5),
    chDropGeo: new THREE.OctahedronGeometry(0.08, 0),
    chCenterDropGeo: new THREE.OctahedronGeometry(0.22, 0),
    chBulbMat: new THREE.MeshBasicMaterial({ color: 0xfff0c2 }),
    chCrystalMat: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffe4a0,
      emissiveIntensity: 0.38,
      roughness: 0.12,
      metalness: 0.1,
      transparent: true,
      opacity: 0.85,
    }),
    chHaloMat: new THREE.SpriteMaterial({
      map: textures.glowDot,
      color: 0xffe19c,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    balloonGeo: new THREE.SphereGeometry(1, 10, 8),
    balloonStringGeo: new THREE.CylinderGeometry(0.006, 0.006, 1, 4),
    balloonStringMat: new THREE.MeshBasicMaterial({ color: 0xe6cfa2 }),
    balloonMats: balloonPalette.map(
      (color, i) =>
        new THREE.MeshStandardMaterial({
          color,
          roughness: 0.28,
          metalness: i % 2 === 0 ? 0.35 : 0.08,
        })
    ),
    chairLegGeo: new THREE.CylinderGeometry(0.024, 0.02, 0.42, 6),
    chairBaseGeo: new THREE.BoxGeometry(0.54, 0.05, 0.54),
    chairCushionGeo: new THREE.BoxGeometry(0.5, 0.09, 0.5),
    chairBackFrameGeo: new THREE.BoxGeometry(0.54, 0.62, 0.06),
    chairBackPadGeo: new THREE.BoxGeometry(0.45, 0.52, 0.05),
    chairCrownGeo: new THREE.SphereGeometry(0.065, 8, 6),
  };

  // ==================== الأرضية والسقف والجدران ====================
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(HALL_HALF_W * 2, HALL_HALF_D * 2),
    floorMat
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(HALL_HALF_W * 2, HALL_HALF_D * 2),
    new THREE.MeshStandardMaterial({ color: 0xfdf5e4, roughness: 0.9 })
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = HALL_H;
  root.add(ceiling);

  // السجادة الملكية الممتدة من الباب نحو عرش أسماء
  const runnerCarpet = new THREE.Mesh(
    new THREE.PlaneGeometry(3.8, 17.5),
    velvetMat
  );
  runnerCarpet.rotation.x = -Math.PI / 2;
  runnerCarpet.position.set(0, 0.015, 0.8);
  runnerCarpet.receiveShadow = true;
  root.add(runnerCarpet);

  for (const side of [-1, 1]) {
    const border = new THREE.Mesh(
      new THREE.PlaneGeometry(0.16, 17.5),
      goldMat
    );
    border.rotation.x = -Math.PI / 2;
    border.position.set(side * 1.9, 0.02, 0.8);
    root.add(border);
  }

  // الجدران الأربعة + الإطارات الذهبية
  const wallBack = new THREE.Mesh(new THREE.BoxGeometry(HALL_HALF_W * 2, HALL_H, 0.4), wallMat);
  wallBack.position.set(0, HALL_H / 2, -HALL_HALF_D);
  wallBack.receiveShadow = true;
  root.add(wallBack);

  const wallFront = new THREE.Mesh(new THREE.BoxGeometry(HALL_HALF_W * 2, HALL_H, 0.4), wallMat);
  wallFront.position.set(0, HALL_H / 2, HALL_HALF_D);
  root.add(wallFront);

  for (const side of [-1, 1]) {
    const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, HALL_H, HALL_HALF_D * 2), wallMat);
    sideWall.position.set(side * HALL_HALF_W, HALL_H / 2, 0);
    sideWall.receiveShadow = true;
    root.add(sideWall);

    // نوافذ مقوّسة مضيئة وستائر مخملية دافئة على الجانبين
    for (const wz of [-5.2, 0.4, 6.0]) {
      const winGlass = new THREE.Mesh(
        new THREE.PlaneGeometry(2.6, 4.2),
        new THREE.MeshBasicMaterial({ color: 0xfff5d8 })
      );
      winGlass.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;
      winGlass.position.set(side * (HALL_HALF_W - 0.24), 3.7, wz);
      root.add(winGlass);

      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.14, 4.45, 2.86), goldMat);
      frame.position.set(side * (HALL_HALF_W - 0.28), 3.7, wz);
      root.add(frame);

      for (const cOff of [-1.45, 1.45]) {
        const curtain = new THREE.Mesh(new THREE.BoxGeometry(0.24, 5.4, 0.48), velvetMat);
        curtain.position.set(side * (HALL_HALF_W - 0.4), 3.4, wz + cOff);
        root.add(curtain);
      }
    }
  }

  // أعمدة رخامية مزخرفة بالذهب على الجانبين
  const colGeo = new THREE.CylinderGeometry(0.32, 0.36, HALL_H - 0.6, 14);
  for (const side of [-1, 1]) {
    for (const cz of [-8.0, -2.6, 3.0, 8.2]) {
      const col = new THREE.Mesh(colGeo, ivoryCarpetMat);
      col.position.set(side * (HALL_HALF_W - 1.0), (HALL_H - 0.6) / 2, cz);
      col.castShadow = true;
      root.add(col);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.28, 0.84), goldMat);
      cap.position.set(side * (HALL_HALF_W - 1.0), HALL_H - 0.45, cz);
      root.add(cap);

      const colBase = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.32, 0.86), goldMat);
      colBase.position.set(side * (HALL_HALF_W - 1.0), 0.16, cz);
      root.add(colBase);

      colliders.push({
        minX: side * (HALL_HALF_W - 1.0) - 0.48,
        maxX: side * (HALL_HALF_W - 1.0) + 0.48,
        minZ: cz - 0.48,
        maxZ: cz + 0.48,
      });
    }
  }

  // ==================== الثريات الكريستالية + عقود البالونات + الأضواء الخيطية ====================
  const chandeliers = [];
  for (const chZ of [-5.8, 0.6, 6.4]) {
    const ch = createChandelier(goldMat, textures.glowDot, shared);
    ch.position.set(0, HALL_H - 1.5, chZ);
    root.add(ch);
    chandeliers.push(ch);
  }

  // عقود بالونات احتفالية (ذهبي / وردي هادئ / عنابي / عاجي)
  const balloonCoords = [
    [-3.4, 2.2, -9.2],
    [3.4, 2.2, -9.2],
    [-8.8, 2.1, -6.2],
    [8.8, 2.1, -6.2],
    [-8.8, 2.1, 7.6],
    [8.8, 2.1, 7.6],
  ];
  balloonCoords.forEach(([bx, by, bz]) => {
    const cluster = createBalloonCluster(shared);
    cluster.position.set(bx, by, bz);
    root.add(cluster);
  });

  // Fairy Lights متقاطعة أعلى القاعة (InstancedMesh خفيف جداً للموبايل!)
  const BULB_COUNT = 56;
  const bulbGeo = new THREE.SphereGeometry(0.065, 6, 5);
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffe8a0 });
  const fairyBulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, BULB_COUNT);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < BULB_COUNT; i++) {
    const row = Math.floor(i / 14); // 4 خطوط
    const col = i % 14;
    const t = col / 13;
    const zLine = -8.4 + row * 5.6;
    const xPos = THREE.MathUtils.lerp(-HALL_HALF_W + 0.7, HALL_HALF_W - 0.7, t);
    const sag = Math.sin(t * Math.PI) * 0.95;
    dummy.position.set(xPos, HALL_H - 1.25 - sag, zLine);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    fairyBulbs.setMatrixAt(i, dummy.matrix);
  }
  fairyBulbs.instanceMatrix.needsUpdate = true;
  root.add(fairyBulbs);

  // جزيئات ذهبية احتفالية عائمة بلطف
  const SPARK_COUNT = 48;
  const sparkPos = new Float32Array(SPARK_COUNT * 3);
  for (let i = 0; i < SPARK_COUNT; i++) {
    sparkPos[i * 3] = (Math.random() - 0.5) * (HALL_HALF_W * 1.6);
    sparkPos[i * 3 + 1] = 1.2 + Math.random() * 4.8;
    sparkPos[i * 3 + 2] = (Math.random() - 0.5) * (HALL_HALF_D * 1.6);
  }
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  const sparks = new THREE.Points(
    sparkGeo,
    new THREE.PointsMaterial({
      color: 0xffe290,
      size: 0.14,
      map: textures.glowDot,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  root.add(sparks);

  // ==================== اللافتة الملكية المضيئة في صدر القاعة ====================
  const bannerBundle = makeSignTexture(896, 224);
  drawRoyalBanner(bannerBundle, 'عيد ميلاد سعيد يا أسماء', 'احتفال الـ 19 · أهلاً بكل الأصحاب');
  disposableTextures.push(bannerBundle.tex);

  const bannerMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(7.2, 1.8),
    new THREE.MeshBasicMaterial({ map: bannerBundle.tex })
  );
  bannerMesh.position.set(0, 5.15, -HALL_HALF_D + 0.34);
  root.add(bannerMesh);

  // ==================== منصة وكرسي الملكة (Queen's Throne) — حصري لأسماء ====================
  const step1 = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.18, 3.6), ivoryCarpetMat);
  step1.position.set(0, 0.09, -8.8);
  step1.receiveShadow = true;
  root.add(step1);
  const step1Trim = new THREE.Mesh(new THREE.BoxGeometry(6.1, 0.05, 3.7), goldMat);
  step1Trim.position.set(0, 0.17, -8.8);
  root.add(step1Trim);

  const step2 = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.18, 2.7), velvetMat);
  step2.position.set(0, 0.27, -9.05);
  step2.receiveShadow = true;
  root.add(step2);
  const step2Trim = new THREE.Mesh(new THREE.BoxGeometry(4.7, 0.05, 2.8), goldMat);
  step2Trim.position.set(0, 0.35, -9.05);
  root.add(step2Trim);

  const daisTopY = 0.36;
  const throne = createQueensThrone(goldMat, velvetMat, cushionMat);
  const throneZ = -9.15;
  throne.group.position.set(0, daisTopY, throneZ);
  root.add(throne.group);

  // إحداثيات جلوس أسماء الدقيقة على العرش (مواجهة للأمام +Z)
  const throneSeatY = daisTopY + throne.seatSurfaceLocalY;
  const throneSeatObj = {
    id: 'seat_queens_throne',
    type: 'seat',
    seatId: 'seat_queens_throne',
    exclusiveRole: 'asmaa',
    label: 'الجلوس على كرسي الملكة',
    position: new THREE.Vector3(0, 0, throneZ + 1.05),
    seatPos: new THREE.Vector3(0, daisTopY, throneZ + 0.08),
    seatYaw: 0, // تواجه القاعة والأصحاب (+Z)
    seatY: throne.seatSurfaceLocalY, // نسبياً بالنسبة للقدمين فوق المنصة (daisTopY)
    worldSeatSurfaceY: throneSeatY,
    standPos: new THREE.Vector3(0, 0, throneZ + 2.05),
    standYaw: 0,
    radius: 2.35,
  };
  seats.set(throneSeatObj.seatId, throneSeatObj);
  interactables.push(throneSeatObj);

  // تصادم ظهر العرش فقط حتى لا تخترقه أسماء أو الزوار
  colliders.push({ minX: -0.78, maxX: 0.78, minZ: throneZ - 0.65, maxZ: throneZ - 0.12 });

  // ==================== المائدة الملكية للأصحاب (يسار/وسط القاعة) مع 6 كراسي ====================
  const banquetX = -4.9;
  const banquetZ = 1.1;

  const banquetTop = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.08, 4.5), woodMat);
  banquetTop.position.set(banquetX, 0.78, banquetZ);
  banquetTop.castShadow = true;
  banquetTop.receiveShadow = true;
  root.add(banquetTop);

  const banquetTrim = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.05, 4.62), goldMat);
  banquetTrim.position.set(banquetX, 0.76, banquetZ);
  root.add(banquetTrim);

  for (const [lx, lz] of [
    [-0.65, -1.9],
    [0.65, -1.9],
    [-0.65, 1.9],
    [0.65, 1.9],
  ]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.045, 0.76, 10), goldMat);
    leg.position.set(banquetX + lx, 0.38, banquetZ + lz);
    root.add(leg);
  }

  // مفرش ذهبي وزينة وسط الطاولة (باقة زهور + شمعدانان)
  const runner = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.02, 4.35), velvetMat);
  runner.position.set(banquetX, 0.83, banquetZ);
  root.add(runner);

  const vaseGeo = new THREE.CylinderGeometry(0.08, 0.11, 0.22, 8);
  const flowerGeo = new THREE.SphereGeometry(0.14, 8, 6);
  const pinkFlowerMat = new THREE.MeshStandardMaterial({ color: 0xf2b5c4, roughness: 0.65 });
  const creamFlowerMat = new THREE.MeshStandardMaterial({ color: 0xfff0c2, roughness: 0.65 });
  for (const cz of [-1.25, 0, 1.25]) {
    const vase = new THREE.Mesh(vaseGeo, goldMat);
    vase.position.set(banquetX, 0.94, banquetZ + cz);
    root.add(vase);

    const flower = new THREE.Mesh(flowerGeo, cz === 0 ? pinkFlowerMat : creamFlowerMat);
    flower.position.set(banquetX, 1.12, banquetZ + cz);
    root.add(flower);
  }

  colliders.push({
    minX: banquetX - 0.95,
    maxX: banquetX + 0.95,
    minZ: banquetZ - 2.35,
    maxZ: banquetZ + 2.35,
  });

  // 6 كراسي ملكية مرتبة حول المائدة (3 يمين + 3 يسار)
  const guestChairOffsets = [
    [-1.42, -1.35, Math.PI / 2],
    [-1.42, 0, Math.PI / 2],
    [-1.42, 1.35, Math.PI / 2],
    [1.42, -1.35, -Math.PI / 2],
    [1.42, 0, -Math.PI / 2],
    [1.42, 1.35, -Math.PI / 2],
  ];

  guestChairOffsets.forEach(([ox, oz, yaw], idx) => {
    const ch = createGuestChair(goldMat, velvetMat, cushionMat, shared);
    const wx = banquetX + ox;
    const wz = banquetZ + oz;
    ch.group.position.set(wx, 0, wz);
    ch.group.rotation.y = yaw;
    root.add(ch.group);

    const seatId = `seat_banquet_${idx + 1}`;
    const standOffset = 0.72 * (ox < 0 ? -1 : 1);
    const seatObj = {
      id: seatId,
      type: 'seat',
      seatId,
      exclusiveRole: null,
      label: `اجلس على المقعد (${idx + 1})`,
      position: new THREE.Vector3(wx, 0, wz),
      seatPos: new THREE.Vector3(wx + Math.sin(yaw) * 0.04, 0, wz + Math.cos(yaw) * 0.04),
      seatYaw: yaw,
      seatY: ch.seatSurfaceLocalY,
      standPos: new THREE.Vector3(wx + standOffset, 0, wz),
      standYaw: yaw,
      radius: 1.45,
    };
    seats.set(seatId, seatObj);
    interactables.push(seatObj);
  });

  // ==================== منصة طاولة اللودو 3D مع 4 كراسي (يمين/وسط القاعة) ====================
  const ludoX = 4.9;
  const ludoZ = 1.6;
  const ludoAssembly = buildLudoTableAssembly(goldMat, woodMat);
  ludoAssembly.group.position.set(ludoX, 0, ludoZ);
  root.add(ludoAssembly.group);
  disposableTextures.push(ludoAssembly.signTex);

  colliders.push({
    minX: ludoX - 0.96,
    maxX: ludoX + 0.96,
    minZ: ludoZ - 0.96,
    maxZ: ludoZ + 0.96,
  });

  interactables.push({
    id: 'hall_ludo_table',
    type: 'ludoTable',
    label: 'بدء جولة لودو',
    position: new THREE.Vector3(ludoX, 0, ludoZ + 1.45),
    radius: 2.35,
  });

  // 4 كراسي حول طاولة اللودو
  const ludoChairs = [
    [0, -1.48, 0],
    [0, 1.48, Math.PI],
    [-1.48, 0, Math.PI / 2],
    [1.48, 0, -Math.PI / 2],
  ];
  ludoChairs.forEach(([ox, oz, yaw], idx) => {
    const ch = createGuestChair(goldMat, velvetMat, cushionMat, shared);
    const wx = ludoX + ox;
    const wz = ludoZ + oz;
    ch.group.position.set(wx, 0, wz);
    ch.group.rotation.y = yaw;
    root.add(ch.group);

    const seatId = `seat_ludo_${idx + 1}`;
    const standDirX = -Math.sin(yaw);
    const standDirZ = -Math.cos(yaw);
    const seatObj = {
      id: seatId,
      type: 'seat',
      seatId,
      exclusiveRole: null,
      label: `اجلس حول اللودو (${idx + 1})`,
      position: new THREE.Vector3(wx, 0, wz),
      seatPos: new THREE.Vector3(wx + Math.sin(yaw) * 0.04, 0, wz + Math.cos(yaw) * 0.04),
      seatYaw: yaw,
      seatY: ch.seatSurfaceLocalY,
      standPos: new THREE.Vector3(wx + standDirX * 0.72, 0, wz + standDirZ * 0.72),
      standYaw: yaw,
      radius: 1.45,
    };
    seats.set(seatId, seatObj);
    interactables.push(seatObj);
  });

  // ==================== حائط ذكريات أسماء (3D تفاعلي ومضيء) ====================
  const mwX = 5.8;
  const mwZ = -5.6;
  const mwRotY = -0.36;
  const mwGroup = new THREE.Group();
  mwGroup.position.set(mwX, 0, mwZ);
  mwGroup.rotation.y = mwRotY;
  root.add(mwGroup);

  const mwWalnutMat = new THREE.MeshStandardMaterial({
    color: 0x3b261b,
    roughness: 0.48,
    metalness: 0.14,
  });
  const mwBackingMat = new THREE.MeshStandardMaterial({
    color: 0xf4ead8,
    roughness: 0.92,
    metalness: 0.02,
  });
  const mwGlowStripMat = new THREE.MeshStandardMaterial({
    color: 0xffe49a,
    emissive: 0xffc857,
    emissiveIntensity: 1.05,
    roughness: 0.25,
    metalness: 0.2,
  });

  // قاعدة مزدوجة وأرجل خشبية/ذهبية تحمل الحائط بأناقة
  const mwPlinth = new THREE.Mesh(new THREE.BoxGeometry(4.75, 0.22, 0.62), mwWalnutMat);
  mwPlinth.position.set(0, 0.11, 0);
  mwPlinth.castShadow = true;
  mwPlinth.receiveShadow = true;
  mwGroup.add(mwPlinth);

  const mwPlinthTrim = new THREE.Mesh(new THREE.BoxGeometry(4.82, 0.05, 0.66), goldMat);
  mwPlinthTrim.position.set(0, 0.23, 0);
  mwGroup.add(mwPlinthTrim);

  for (const lx of [-2.05, 2.05]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.02, 0.24), mwWalnutMat);
    leg.position.set(lx, 0.72, 0);
    leg.castShadow = true;
    mwGroup.add(leg);

    const footCap = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.3), goldMat);
    footCap.position.set(lx, 0.28, 0);
    mwGroup.add(footCap);
  }

  // إطار الجوز والذهب الرئيسي
  const mwCenterY = 2.48;
  const mwOuterW = 4.66;
  const mwOuterH = 2.94;
  const mwFrameBack = new THREE.Mesh(new THREE.BoxGeometry(mwOuterW, mwOuterH, 0.18), mwWalnutMat);
  mwFrameBack.position.set(0, mwCenterY, -0.02);
  mwFrameBack.castShadow = true;
  mwFrameBack.receiveShadow = true;
  mwGroup.add(mwFrameBack);

  const mwGoldOuter = new THREE.Mesh(new THREE.BoxGeometry(mwOuterW - 0.12, mwOuterH - 0.12, 0.06), goldMat);
  mwGoldOuter.position.set(0, mwCenterY, 0.06);
  mwGroup.add(mwGoldOuter);

  // لوحة الكتان الدافئة المضيئة لتعليق البطاقات
  const mwBoardMesh = new THREE.Mesh(new THREE.PlaneGeometry(4.26, 2.52), mwBackingMat);
  mwBoardMesh.position.set(0, mwCenterY, 0.098);
  mwBoardMesh.userData = { memoryWallBoard: true };
  mwGroup.add(mwBoardMesh);

  // خطوط إضاءة دافئة محيطة بالإطار الداخلي
  const stripTop = new THREE.Mesh(new THREE.BoxGeometry(4.32, 0.035, 0.04), mwGlowStripMat);
  stripTop.position.set(0, mwCenterY + 1.29, 0.11);
  mwGroup.add(stripTop);
  const stripBottom = new THREE.Mesh(new THREE.BoxGeometry(4.32, 0.035, 0.04), mwGlowStripMat);
  stripBottom.position.set(0, mwCenterY - 1.29, 0.11);
  mwGroup.add(stripBottom);
  const stripLeft = new THREE.Mesh(new THREE.BoxGeometry(0.035, 2.62, 0.04), mwGlowStripMat);
  stripLeft.position.set(-2.15, mwCenterY, 0.11);
  mwGroup.add(stripLeft);
  const stripRight = new THREE.Mesh(new THREE.BoxGeometry(0.035, 2.62, 0.04), mwGlowStripMat);
  stripRight.position.set(2.15, mwCenterY, 0.11);
  mwGroup.add(stripRight);

  // لافتة عنوان متوهجة أعلى الحائط
  const mwTitleBundle = makeSignTexture(768, 176);
  function drawMemoryWallTitle(count) {
    const subtitle =
      count === 0
        ? 'اضغط لإضافة أول ذكرى لأسماء'
        : count === 1
          ? 'ذكرى واحدة معلّقة • اضغط للعرض والإضافة'
          : `${count} ذكريات معلّقة • اضغط للعرض والإضافة`;
    drawPlaqueSign(mwTitleBundle, 'حائط ذكريات أسماء', subtitle, '#3f1e29', '#f4d070');
  }
  drawMemoryWallTitle(0);
  disposableTextures.push(mwTitleBundle.tex);

  const mwHeaderBack = new THREE.Mesh(new THREE.BoxGeometry(3.52, 0.78, 0.12), goldMat);
  mwHeaderBack.position.set(0, mwCenterY + 1.88, 0.04);
  mwGroup.add(mwHeaderBack);

  const mwHeaderPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(3.38, 0.68),
    new THREE.MeshBasicMaterial({ map: mwTitleBundle.tex })
  );
  mwHeaderPlane.position.set(0, mwCenterY + 1.88, 0.11);
  mwHeaderPlane.userData = { memoryWallBoard: true };
  mwGroup.add(mwHeaderPlane);

  // مصابيح Fairy Lights صغيرة تتلألأ حول الحائط
  const mwBulbCount = 24;
  const mwBulbGeo = new THREE.SphereGeometry(0.045, 6, 5);
  const mwBulbMat = new THREE.MeshBasicMaterial({ color: 0xffeba8 });
  const mwBulbs = new THREE.InstancedMesh(mwBulbGeo, mwBulbMat, mwBulbCount);
  const mwDummy = new THREE.Object3D();
  for (let i = 0; i < mwBulbCount; i++) {
    let bx = 0;
    let by = mwCenterY;
    if (i < 8) {
      bx = THREE.MathUtils.lerp(-2.12, 2.12, i / 7);
      by = mwCenterY + 1.38;
    } else if (i < 16) {
      bx = THREE.MathUtils.lerp(-2.12, 2.12, (i - 8) / 7);
      by = mwCenterY - 1.38;
    } else if (i < 20) {
      bx = -2.24;
      by = THREE.MathUtils.lerp(mwCenterY - 0.92, mwCenterY + 0.92, (i - 16) / 3);
    } else {
      bx = 2.24;
      by = THREE.MathUtils.lerp(mwCenterY - 0.92, mwCenterY + 0.92, (i - 20) / 3);
    }
    mwDummy.position.set(bx, by, 0.14);
    mwDummy.scale.setScalar(1);
    mwDummy.updateMatrix();
    mwBulbs.setMatrixAt(i, mwDummy.matrix);
  }
  mwBulbs.instanceMatrix.needsUpdate = true;
  mwGroup.add(mwBulbs);

  // هالة ضوئية دافئة خفيفة تبرز الحائط داخل القاعة
  const mwHaloMat = new THREE.SpriteMaterial({
    map: textures.glowDot,
    color: 0xffdd94,
    transparent: true,
    opacity: 0.24,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const mwHalo = new THREE.Sprite(mwHaloMat);
  mwHalo.scale.set(6.4, 4.4, 1);
  mwHalo.position.set(0, mwCenterY + 0.15, 0.2);
  mwGroup.add(mwHalo);

  const mwPointLight = new THREE.PointLight(0xffe0a3, 1.5, 6.2, 1.8);
  mwPointLight.position.set(0, mwCenterY + 0.55, 1.05);
  mwGroup.add(mwPointLight);

  // حاوية البطاقات المثبّتة ثلاثية الأبعاد (4×3 = 12 بطاقة مرئية على الحائط)
  const mwCardsGroup = new THREE.Group();
  mwGroup.add(mwCardsGroup);
  const mwCardGeo = new THREE.PlaneGeometry(0.92, 0.72);
  const mwWelcomeGeo = new THREE.PlaneGeometry(2.15, 1.48);
  const mwPinGeo = new THREE.SphereGeometry(0.032, 8, 6);
  const mwPinColors = [0xb33a4a, 0xc89a3d, 0x2f6d61, 0x5c3c82];
  const mwPinMats = mwPinColors.map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.28, metalness: 0.55 })
  );
  let mwDynamicTextures = [];
  let mwCardMeshes = [];
  let mwRenderVersion = 0;
  let hallDisposed = false;

  function drawMemoryCardCanvas(bundle, memory, loadedImg = null) {
    const { ctx, canvas, tex } = bundle;
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    // خلفية البطاقة الورقية الكريمية مع ظل وحدود أنيقة
    ctx.fillStyle = memory.authorRole === 'asmaa' ? '#fff7e8' : '#fffdf8';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = memory.authorRole === 'asmaa' ? '#cfa042' : '#d8cab2';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, W - 6, H - 6);

    // شريط علوي بلون الكاتب
    ctx.fillStyle = memory.authorColor || '#8c6218';
    ctx.fillRect(0, 0, W, 16);

    if (memory.isWelcomePlaceholder) {
      ctx.direction = 'rtl';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#5a2335';
      ctx.font = 'bold 34px Cairo, "IBM Plex Sans Arabic", Tahoma, sans-serif';
      ctx.fillText('أول ذكرى لأسماء تنتظرك', W / 2, H * 0.4);
      ctx.fillStyle = '#6f5538';
      ctx.font = '600 22px Cairo, "IBM Plex Sans Arabic", Tahoma, sans-serif';
      ctx.fillText('اقترب واضغط لتكتب تهنئتك أو تضيف صورة', W / 2, H * 0.66);
      tex.needsUpdate = true;
      return;
    }

    let textTopY = 58;
    // صورة مصغرة أعلى البطاقة إن وجدت
    if (loadedImg) {
      const boxX = 18;
      const boxY = 26;
      const boxW = W - 36;
      const boxH = 120;
      const imgAspect = loadedImg.width / Math.max(1, loadedImg.height);
      const boxAspect = boxW / boxH;
      let sx = 0;
      let sy = 0;
      let sw = loadedImg.width;
      let sh = loadedImg.height;
      if (imgAspect > boxAspect) {
        sw = loadedImg.height * boxAspect;
        sx = (loadedImg.width - sw) / 2;
      } else {
        sh = loadedImg.width / boxAspect;
        sy = (loadedImg.height - sh) / 2;
      }
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxW, boxH, 8);
      ctx.clip();
      ctx.drawImage(loadedImg, sx, sy, sw, sh, boxX, boxY, boxW, boxH);
      ctx.restore();
      textTopY = 166;
    } else if (memory.hasPhoto) {
      ctx.fillStyle = '#efe4d0';
      ctx.fillRect(18, 26, W - 36, 92);
      ctx.direction = 'rtl';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#8c6218';
      ctx.font = '700 20px Cairo, sans-serif';
      ctx.fillText('صورة مرفقة', W / 2, 72);
      textTopY = 142;
    }

    // نص التهنئة مع دعم العربية والإنجليزية (RTL + التفاف أسطر)
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#241812';
    ctx.font = loadedImg
      ? '600 20px Cairo, "IBM Plex Sans Arabic", Tahoma, sans-serif'
      : '600 23px Cairo, "IBM Plex Sans Arabic", Tahoma, sans-serif';

    const maxLines = loadedImg ? 2 : 4;
    const lineH = loadedImg ? 26 : 31;
    const maxLineW = W - 40;
    const rawWords = String(memory.text || '').replace(/\s+/g, ' ').trim().split(' ');
    const lines = [];
    let cur = '';
    for (const w of rawWords) {
      const candidate = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(candidate).width <= maxLineW) {
        cur = candidate;
      } else {
        if (cur) lines.push(cur);
        cur = w;
        if (lines.length >= maxLines) break;
      }
    }
    if (cur && lines.length < maxLines) lines.push(cur);
    if (rawWords.join(' ').length > lines.join(' ').length && lines.length > 0) {
      lines[lines.length - 1] = `${lines[lines.length - 1].slice(0, 28)}…`;
    }
    lines.forEach((ln, idx) => {
      ctx.fillText(ln, W - 20, textTopY + idx * lineH);
    });

    // تذييل البطاقة: اسم الكاتب + أيقونات الوسائط
    ctx.fillStyle = '#f2e8d6';
    ctx.fillRect(4, H - 48, W - 8, 44);
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#5a2335';
    ctx.font = 'bold 20px Cairo, "IBM Plex Sans Arabic", Tahoma, sans-serif';
    const nameLabel = memory.authorRole === 'asmaa' ? `👑 ${memory.authorName}` : memory.authorName;
    ctx.fillText(nameLabel.slice(0, 20), W - 16, H - 25);

    const badges = [];
    if (memory.hasPhoto) badges.push('صورة');
    if (memory.hasVoice) badges.push('صوت');
    if (badges.length) {
      ctx.textAlign = 'left';
      ctx.fillStyle = '#8c6218';
      ctx.font = '700 16px Cairo, "IBM Plex Sans Arabic", Tahoma, sans-serif';
      ctx.fillText(badges.join(' • '), 16, H - 25);
    }

    tex.needsUpdate = true;
  }

  function clearMemoryCards() {
    while (mwCardsGroup.children.length > 0) {
      const child = mwCardsGroup.children[0];
      mwCardsGroup.remove(child);
      if (child.material && child.material !== mwPinMats[0] && !mwPinMats.includes(child.material)) {
        child.material.dispose();
      }
    }
    for (const tex of mwDynamicTextures) tex.dispose();
    mwDynamicTextures = [];
    mwCardMeshes = [];
  }

  function updateMemoryWall(memories = []) {
    if (hallDisposed) return;
    mwRenderVersion += 1;
    const renderVer = mwRenderVersion;
    const list = Array.isArray(memories) ? memories : [];
    drawMemoryWallTitle(list.length);
    clearMemoryCards();

    if (list.length === 0) {
      const welcomeBundle = makeSignTexture(440, 320);
      mwDynamicTextures.push(welcomeBundle.tex);
      drawMemoryCardCanvas(welcomeBundle, {
        isWelcomePlaceholder: true,
        authorRole: 'asmaa',
        authorColor: '#c89a3d',
      });
      const welcomeMat = new THREE.MeshBasicMaterial({ map: welcomeBundle.tex });
      const welcomeMesh = new THREE.Mesh(mwWelcomeGeo, welcomeMat);
      welcomeMesh.position.set(0, mwCenterY, 0.125);
      welcomeMesh.rotation.z = -0.025;
      welcomeMesh.userData = { memoryWallBoard: true };
      mwCardsGroup.add(welcomeMesh);
      mwCardMeshes.push(welcomeMesh);

      const pin = new THREE.Mesh(mwPinGeo, mwPinMats[1]);
      pin.position.set(0, mwCenterY + 0.66, 0.145);
      mwCardsGroup.add(pin);
      return;
    }

    const visible = list.slice(0, 12);
    const cols = 4;
    const stepX = 1.02;
    const stepY = 0.8;
    const startX = -((cols - 1) * stepX) / 2;
    const startY = mwCenterY + 0.78;

    visible.forEach((mem, idx) => {
      const row = Math.floor(idx / cols);
      const col = idx % cols;
      const cx = startX + col * stepX;
      const cy = startY - row * stepY;
      const seed = (idx * 37 + mem.id.charCodeAt(0)) % 11;
      const tilt = (seed - 5) * 0.016;

      const bundle = makeSignTexture(384, 300);
      mwDynamicTextures.push(bundle.tex);
      drawMemoryCardCanvas(bundle, mem, null);

      const mat = new THREE.MeshBasicMaterial({ map: bundle.tex });
      const cardMesh = new THREE.Mesh(mwCardGeo, mat);
      cardMesh.position.set(cx, cy, 0.122 + (idx % 3) * 0.004);
      cardMesh.rotation.z = tilt;
      cardMesh.userData = { memoryId: mem.id };
      mwCardsGroup.add(cardMesh);
      mwCardMeshes.push(cardMesh);

      const pin = new THREE.Mesh(mwPinGeo, mwPinMats[idx % mwPinMats.length]);
      pin.position.set(cx, cy + 0.31, 0.15);
      mwCardsGroup.add(pin);

      if (mem.photoThumb) {
        const img = new Image();
        img.onload = () => {
          if (hallDisposed || renderVer !== mwRenderVersion) return;
          drawMemoryCardCanvas(bundle, mem, img);
        };
        img.src = mem.photoThumb;
      }
    });
  }

  // عرض بطاقة الترحيب الأولية فوراً حتى تصل بيانات Firestore
  updateMemoryWall([]);

  // صندوق تصادم مناسب حول الحائط المائل
  colliders.push({
    minX: mwX - 2.35,
    maxX: mwX + 2.35,
    minZ: mwZ - 1.05,
    maxZ: mwZ + 1.05,
  });

  // نقطة التفاعل أمام واجهة الحائط مباشرة باتجاه منتصف القاعة
  const mwNormalX = Math.sin(mwRotY);
  const mwNormalZ = Math.cos(mwRotY);
  interactables.push({
    id: 'hall_memory_wall',
    type: 'memoryWall',
    label: 'حائط ذكريات أسماء',
    position: new THREE.Vector3(mwX + mwNormalX * 1.9, 0, mwZ + mwNormalZ * 1.9),
    radius: 3.15,
  });

  function getMemoryWallClickables() {
    return [mwBoardMesh, mwHeaderPlane, ...mwCardMeshes];
  }

  // ==================== محطة الموسيقى (3D DJ Booth) — متناظرة مع حائط الذكريات ====================
  const djX = -5.8;
  const djZ = -5.6;
  const djRotY = 0.36;
  const djGroup = new THREE.Group();
  djGroup.position.set(djX, 0, djZ);
  djGroup.rotation.y = djRotY;
  root.add(djGroup);

  const djDarkMat = new THREE.MeshStandardMaterial({
    color: 0x221b18,
    roughness: 0.35,
    metalness: 0.38,
  });
  const djWalnutMat = new THREE.MeshStandardMaterial({
    color: 0x422a1d,
    roughness: 0.44,
    metalness: 0.16,
  });
  const djDeckMat = new THREE.MeshStandardMaterial({
    color: 0x151518,
    roughness: 0.25,
    metalness: 0.65,
  });
  const djAccentEmissive = new THREE.MeshStandardMaterial({
    color: 0xf4cc6e,
    emissive: 0xd9a441,
    emissiveIntensity: 0.9,
    roughness: 0.25,
    metalness: 0.3,
  });

  // منصة أرضية أنيقة مع حلقة توهّج أرضية تنبض مع الإيقاع (ممتدة قليلاً للخلف لوقوف DJ Player)
  const djBaseStep = new THREE.Mesh(new THREE.BoxGeometry(4.15, 0.14, 2.08), djDarkMat);
  djBaseStep.position.set(0, 0.07, -0.32);
  djBaseStep.receiveShadow = true;
  djGroup.add(djBaseStep);

  const djFloorGlowMat = new THREE.MeshBasicMaterial({
    color: 0xd9a441,
    transparent: true,
    opacity: 0.28,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const djFloorRing = new THREE.Mesh(new THREE.RingGeometry(1.9, 2.38, 40), djFloorGlowMat);
  djFloorRing.rotation.x = -Math.PI / 2;
  djFloorRing.position.set(0, 0.025, 0.35);
  djGroup.add(djFloorRing);

  const djFloorPulseMat = new THREE.MeshBasicMaterial({
    color: 0xffdd94,
    transparent: true,
    opacity: 0.16,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const djFloorPulseDisc = new THREE.Mesh(new THREE.CircleGeometry(2.6, 36), djFloorPulseMat);
  djFloorPulseDisc.rotation.x = -Math.PI / 2;
  djFloorPulseDisc.position.set(0, 0.02, 0.35);
  djGroup.add(djFloorPulseDisc);

  // جسم الكونسول الرئيسي
  const djDeskBody = new THREE.Mesh(new THREE.BoxGeometry(2.68, 1.06, 0.88), djWalnutMat);
  djDeskBody.position.set(0, 0.67, 0);
  djDeskBody.castShadow = true;
  djDeskBody.receiveShadow = true;
  djDeskBody.userData = { djBooth: true };
  djGroup.add(djDeskBody);

  const djTopPlate = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.08, 0.98), djDarkMat);
  djTopPlate.position.set(0, 1.24, 0);
  djTopPlate.userData = { djBooth: true };
  djGroup.add(djTopPlate);

  const djTopTrim = new THREE.Mesh(new THREE.BoxGeometry(2.84, 0.04, 1.02), goldMat);
  djTopTrim.position.set(0, 1.2, 0);
  djGroup.add(djTopTrim);

  // شاشة/واجهة أمامية داكنة تحتضن أعمدة الإيكوالايزر المضيئة
  const djFrontPanel = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.82, 0.06), djDarkMat);
  djFrontPanel.position.set(0, 0.67, 0.44);
  djFrontPanel.userData = { djBooth: true };
  djGroup.add(djFrontPanel);

  // 12 عمود إيكوالايزر ثلاثي الأبعاد تتفاعل مع الإيقاع
  const djEqBars = [];
  const djEqMats = [];
  const djEqBarGeo = new THREE.BoxGeometry(0.11, 1.0, 0.06);
  const djEqCount = 12;
  for (let i = 0; i < djEqCount; i++) {
    const t = i / (djEqCount - 1);
    const barMat = new THREE.MeshStandardMaterial({
      color: i % 3 === 0 ? 0xffdf8a : i % 3 === 1 ? 0xf29bb0 : 0x76d6be,
      emissive: i % 3 === 0 ? 0xd9a441 : i % 3 === 1 ? 0xd96b7e : 0x2c8a72,
      emissiveIntensity: 0.9,
      roughness: 0.25,
      metalness: 0.15,
    });
    const bar = new THREE.Mesh(djEqBarGeo, barMat);
    bar.position.set(THREE.MathUtils.lerp(-1.02, 1.02, t), 0.36, 0.48);
    bar.scale.y = 0.2;
    djGroup.add(bar);
    djEqBars.push(bar);
    djEqMats.push(barMat);
  }

  // أسطوانتا vinyl دوّارتان على السطح + خلاط مركزي
  const djTurntables = [];
  const vinylGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.03, 24);
  const labelGeo = new THREE.CylinderGeometry(0.095, 0.095, 0.038, 16);
  const notchGeo = new THREE.BoxGeometry(0.18, 0.015, 0.025);
  for (const [side, labelColor] of [[-0.78, 0xd9a441], [0.78, 0xd96b7e]]) {
    const platterBase = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.04, 24), goldMat);
    platterBase.position.set(side, 1.29, 0.02);
    djGroup.add(platterBase);

    const discGroup = new THREE.Group();
    discGroup.position.set(side, 1.32, 0.02);
    const vinyl = new THREE.Mesh(vinylGeo, djDeckMat);
    discGroup.add(vinyl);
    const lbl = new THREE.Mesh(labelGeo, new THREE.MeshStandardMaterial({ color: labelColor, roughness: 0.35 }));
    discGroup.add(lbl);
    const notch = new THREE.Mesh(notchGeo, goldMat);
    notch.position.set(0.12, 0.02, 0);
    discGroup.add(notch);
    djGroup.add(discGroup);
    djTurntables.push(discGroup);
  }

  // خلاط مركزي بأزرار مضيئة صغيرة
  const mixerBody = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.05, 0.56), djDeckMat);
  mixerBody.position.set(0, 1.3, 0.02);
  djGroup.add(mixerBody);
  for (let i = -2; i <= 2; i++) {
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.04, 8), i === 0 ? djAccentEmissive : goldMat);
    knob.position.set(i * 0.1, 1.34, -0.08);
    djGroup.add(knob);
  }

  // برجا سماعات جانبيان بمخاريط تهتز مع الباص
  const djWoofers = [];
  const spkBoxGeo = new THREE.BoxGeometry(0.68, 2.02, 0.62);
  const spkTrimGeo = new THREE.BoxGeometry(0.72, 0.06, 0.66);
  const wooferRingGeo = new THREE.TorusGeometry(0.2, 0.026, 8, 20);
  const wooferConeGeo = new THREE.CircleGeometry(0.19, 18);
  const wooferConeMat = new THREE.MeshStandardMaterial({ color: 0x332b28, roughness: 0.5, metalness: 0.3 });
  for (const side of [-1, 1]) {
    const spk = new THREE.Mesh(spkBoxGeo, djDarkMat);
    spk.position.set(side * 1.72, 1.15, -0.05);
    spk.castShadow = true;
    spk.receiveShadow = true;
    spk.userData = { djBooth: true };
    djGroup.add(spk);

    const spkTop = new THREE.Mesh(spkTrimGeo, goldMat);
    spkTop.position.set(side * 1.72, 2.18, -0.05);
    djGroup.add(spkTop);

    for (const wy of [0.76, 1.48]) {
      const ring = new THREE.Mesh(wooferRingGeo, goldMat);
      ring.position.set(side * 1.72, wy, 0.27);
      djGroup.add(ring);
      const cone = new THREE.Mesh(wooferConeGeo, wooferConeMat);
      cone.position.set(side * 1.72, wy, 0.268);
      djGroup.add(cone);
      djWoofers.push(cone);
    }
  }

  // لافتة علوية مضيئة باسم المحطة واسم الأغنية الحالية
  const djSignBundle = makeSignTexture(768, 176);
  let lastDjSignKey = '';
  function drawDjBoothSign(title, isPlaying) {
    const key = `${title}|${isPlaying ? 1 : 0}`;
    if (key === lastDjSignKey) return;
    lastDjSignKey = key;
    const statusSub = isPlaying ? `♪ الآن: ${title}` : `⏸ متوقفة مؤقتاً — ${title}`;
    drawPlaqueSign(djSignBundle, 'محطة الموسيقى — DJ', statusSub, '#2b1c24', '#f4cc6e');
  }
  drawDjBoothSign('عيد ميلاد ملكي', true);
  disposableTextures.push(djSignBundle.tex);

  for (const px of [-1.45, 1.45]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.72, 8), goldMat);
    pole.position.set(px, 2.1, -0.34);
    djGroup.add(pole);
  }
  const djSignBack = new THREE.Mesh(new THREE.BoxGeometry(3.26, 0.78, 0.1), goldMat);
  djSignBack.position.set(0, 2.98, -0.34);
  djGroup.add(djSignBack);
  const djSignPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(3.12, 0.68),
    new THREE.MeshBasicMaterial({ map: djSignBundle.tex })
  );
  djSignPlane.position.set(0, 2.98, -0.28);
  djSignPlane.userData = { djBooth: true };
  djGroup.add(djSignPlane);

  const djLight = new THREE.PointLight(0xffdca0, 1.45, 6.5, 1.8);
  djLight.position.set(0, 2.55, 0.95);
  djGroup.add(djLight);

  // جزيئات النوتات الموسيقية العائمة فوق المحطة أثناء تشغيل الموسيقى
  function createNoteTexture(glyph, colorHex) {
    const canvas = document.createElement('canvas');
    canvas.width = 96;
    canvas.height = 96;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 96, 96);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 68px "Segoe UI Symbol", "Apple Symbols", serif';
    ctx.shadowColor = colorHex;
    ctx.shadowBlur = 14;
    ctx.fillStyle = colorHex;
    ctx.fillText(glyph, 48, 50);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    disposableTextures.push(tex);
    return tex;
  }

  const noteTex1 = createNoteTexture('♪', '#ffe38d');
  const noteTex2 = createNoteTexture('♫', '#f5a9bc');
  const djNotes = [];
  for (let i = 0; i < 8; i++) {
    const nMat = new THREE.SpriteMaterial({
      map: i % 2 === 0 ? noteTex1 : noteTex2,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(nMat);
    const seed = i / 8;
    sp.scale.setScalar(0.32 + (i % 3) * 0.06);
    sp.position.set((Math.random() - 0.5) * 3.1, 1.55 + seed * 2.2, (Math.random() - 0.5) * 0.8 + 0.2);
    djGroup.add(sp);
    djNotes.push({
      sprite: sp,
      mat: nMat,
      phase: seed,
      baseX: (i - 3.5) * 0.42,
      baseZ: 0.25 + (i % 3) * 0.18,
      speed: 0.22 + (i % 4) * 0.04,
    });
  }

  let djLiveVisual = {
    isPlaying: true,
    trackTitle: 'عيد ميلاد ملكي',
    bpm: 112,
    accentColor: '#d9a441',
    beatEnergy: 0.3,
  };
  const _djTargetColor = new THREE.Color(0xd9a441);

  function updateDjVisuals(visual) {
    if (!visual) return;
    djLiveVisual = { ...djLiveVisual, ...visual };
    drawDjBoothSign(djLiveVisual.trackTitle || 'عيد ميلاد ملكي', Boolean(djLiveVisual.isPlaying));
    if (djLiveVisual.accentColor) {
      try {
        _djTargetColor.set(djLiveVisual.accentColor);
        djFloorGlowMat.color.copy(_djTargetColor);
        djAccentEmissive.emissive.copy(_djTargetColor);
      } catch { /* ignore invalid color */ }
    }
  }

  colliders.push({
    minX: djX - 2.15,
    maxX: djX + 2.15,
    minZ: djZ - 1.28,
    maxZ: djZ + 0.95,
  });

  const djNormalX = Math.sin(djRotY);
  const djNormalZ = Math.cos(djRotY);
  interactables.push({
    id: 'hall_dj_booth',
    type: 'djBooth',
    label: 'محطة الموسيقى',
    position: new THREE.Vector3(djX + djNormalX * 1.85, 0, djZ + djNormalZ * 1.85),
    radius: 3.1,
  });

  // ==================== شخصية الـ DJ Player الملكية خلف المحطة ====================
  const djNpc = createHumanAvatar({
    displayName: 'DJ Player',
    role: 'visitor',
    avatarStyle: 'male_classic',
    avatarColor: '#6d233a',
    gender: 'male',
    textures,
    withTorch: false,
    withHeadphones: true,
  });
  djNpc.root.position.set(0, 0.14, -0.78);
  djNpc.root.rotation.y = 0; // مواجه لساحة الحفلة
  djNpc.setPose('dj', { bpm: 112, isPlaying: true });
  djGroup.add(djNpc.root);

  const djNpcClickables = [];
  djNpc.root.traverse((obj) => {
    if (obj.isMesh) {
      obj.userData = { ...(obj.userData || {}), djBooth: true, djNpc: true };
      djNpcClickables.push(obj);
    }
  });

  function getDjBoothClickables() {
    return [djDeskBody, djTopPlate, djFrontPanel, djSignPlane, ...djNpcClickables];
  }

  // ==================== باب الخروج المزدوج للعودة للبهو/الممر ====================
  const exitDoorFrame = new THREE.Mesh(new THREE.BoxGeometry(3.4, 4.2, 0.25), goldMat);
  exitDoorFrame.position.set(0, 2.1, HALL_HALF_D - 0.24);
  root.add(exitDoorFrame);

  const exitDoorLeaf = new THREE.Mesh(new THREE.BoxGeometry(2.9, 3.85, 0.16), velvetMat);
  exitDoorLeaf.position.set(0, 1.95, HALL_HALF_D - 0.28);
  root.add(exitDoorLeaf);

  const exitSign = makeSignTexture(384, 96);
  drawPlaqueSign(exitSign, '↩ العودة للبهو', '', '#331c26', '#ecc66c');
  disposableTextures.push(exitSign.tex);
  const exitSignMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2.2, 0.54),
    new THREE.MeshBasicMaterial({ map: exitSign.tex })
  );
  exitSignMesh.rotation.y = Math.PI;
  exitSignMesh.position.set(0, 4.55, HALL_HALF_D - 0.36);
  root.add(exitSignMesh);

  interactables.push({
    id: 'hall_exit_door',
    type: 'hallExit',
    label: 'العودة إلى البهو',
    position: new THREE.Vector3(0, 0, HALL_HALF_D - 1.3),
    radius: 2.3,
  });

  function update(dt, elapsedSec) {
    // حركة هادئة جداً للثريات والنجوم الذهبية
    chandeliers.forEach((ch, idx) => {
      ch.rotation.y = Math.sin(elapsedSec * 0.28 + idx) * 0.04;
    });
    sparks.rotation.y = elapsedSec * 0.035;
    sparks.position.y = Math.sin(elapsedSec * 0.7) * 0.18;

    // توهّج ناعم ودافئ لإطار حائط الذكريات ومصابيحه
    const mwPulse = 0.5 + 0.5 * Math.sin(elapsedSec * 2.1);
    mwGlowStripMat.emissiveIntensity = 0.88 + mwPulse * 0.32;
    mwHaloMat.opacity = 0.19 + mwPulse * 0.09;
    mwPointLight.intensity = 1.35 + mwPulse * 0.35;

    // حركة وإضاءة محطة الموسيقى (DJ Booth) المتزامنة مع الإيقاع
    const playing = Boolean(djLiveVisual.isPlaying);
    const beat = playing ? Math.max(0.18, Math.min(1, Number(djLiveVisual.beatEnergy || 0))) : 0;
    const bpmRad = ((Number(djLiveVisual.bpm || 112)) / 60) * Math.PI * 2;

    if (playing) {
      djTurntables.forEach((tt, idx) => {
        tt.rotation.y += dt * (idx === 0 ? 1.8 : -1.55);
      });
    }

    for (let i = 0; i < djEqBars.length; i++) {
      const wave = 0.5 + 0.5 * Math.sin(elapsedSec * (bpmRad * 0.55) + i * 0.75);
      const targetH = playing ? 0.16 + (0.28 + wave * 0.42) * (0.45 + beat * 0.65) : 0.12;
      const bar = djEqBars[i];
      bar.scale.y = THREE.MathUtils.damp(bar.scale.y, targetH * 0.72, 14, dt);
      bar.position.y = 0.28 + (bar.scale.y * 0.5);
      djEqMats[i].emissiveIntensity = playing ? 0.55 + beat * 0.85 : 0.14;
    }

    djWoofers.forEach((cone, idx) => {
      const bump = playing ? beat * 0.08 * (idx % 2 === 0 ? 1 : 0.85) : 0;
      cone.scale.setScalar(1 + bump);
    });

    const ringScale = playing ? 1 + beat * 0.08 + Math.sin(elapsedSec * bpmRad * 0.5) * 0.03 : 1;
    djFloorRing.scale.setScalar(ringScale);
    djFloorGlowMat.opacity = playing ? 0.2 + beat * 0.34 : 0.08;
    djFloorPulseMat.opacity = playing ? 0.09 + beat * 0.16 : 0.03;
    djLight.intensity = playing ? 1.25 + beat * 0.75 : 0.6;

    // نوتات موسيقية طافية تتصاعد بلطف عند التشغيل
    djNotes.forEach((n) => {
      if (playing) {
        n.phase = (n.phase + dt * n.speed) % 1;
        n.sprite.position.y = 1.55 + n.phase * 2.55;
        n.sprite.position.x = n.baseX + Math.sin(elapsedSec * 1.4 + n.phase * 6) * 0.18;
        n.sprite.position.z = n.baseZ + Math.cos(elapsedSec * 1.1 + n.phase * 5) * 0.12;
        const fade = Math.sin(n.phase * Math.PI);
        n.mat.opacity = fade * (0.48 + beat * 0.34);
      } else {
        n.mat.opacity = THREE.MathUtils.damp(n.mat.opacity, 0, 4, dt);
      }
    });

    // تحريك DJ Player خلف الأسطوانات مع نبض الإيقاع
    djNpc.setDjMood({ bpm: djLiveVisual.bpm || 112, isPlaying: playing });
    djNpc.update(dt, 0, elapsedSec);
  }

  function getBounds() {
    return {
      rect: {
        minX: -HALL_HALF_W + 0.85,
        maxX: HALL_HALF_W - 0.85,
        minZ: -HALL_HALF_D + 1.05,
        maxZ: HALL_HALF_D - 0.95,
      },
      wallClampRect: {
        minX: -HALL_HALF_W + 0.55,
        maxX: HALL_HALF_W - 0.55,
        minZ: -HALL_HALF_D + 0.65,
        maxZ: HALL_HALF_D - 0.55,
      },
    };
  }

  function getSeatById(seatId) {
    return seats.get(seatId) || null;
  }

  function dispose() {
    hallDisposed = true;
    djNpc.dispose();
    clearMemoryCards();
    for (const tex of disposableTextures) tex.dispose();
    const disposedGeos = new Set();
    const disposedMats = new Set();
    root.traverse((obj) => {
      if (obj.geometry && !disposedGeos.has(obj.geometry)) {
        disposedGeos.add(obj.geometry);
        obj.geometry.dispose();
      }
      if (obj.material) {
        const list = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of list) {
          if (m && !disposedMats.has(m)) {
            disposedMats.add(m);
            m.dispose();
          }
        }
      }
    });
  }

  return {
    root,
    colliders,
    interactables,
    getBounds,
    getSeatById,
    updateMemoryWall,
    getMemoryWallClickables,
    updateDjVisuals,
    getDjBoothClickables,
    getSpawnPos: () => ({ x: 0, z: 8.1, yaw: 0 }),
    update,
    dispose,
  };
}
