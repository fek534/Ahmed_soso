/**
 * عالم أسماء — رحلة الـ 19
 * js/avatar.js — مجسم بشري 3D شبه واقعي بمفاصل متحركة (كتف، كوع، ورك، ركبة)
 * حالات الحركة: idle / walk / sit (زاوية 90° دقيقة للوركين والركبتين) / wave
 * تمييز أسماء بتاج ذهبي وفستان شامبانيا/عنابي وإمكانية حمل شعلة ذهبية متوهجة
 */

import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';
import { createNameBadgeTexture } from './textures.js';

/**
 * إنشاء مجسم شعلة ذهبية متوهجة تُحمل في اليد اليمنى
 */
function buildRoyalTorch(goldTex, glowDotTex) {
  const torchGroup = new THREE.Group();

  const handleMat = new THREE.MeshStandardMaterial({
    color: 0xd4a442,
    map: goldTex.map,
    roughness: 0.25,
    metalness: 0.85,
  });

  // مقبض الشعلة
  const handle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.028, 0.02, 0.42, 12),
    handleMat
  );
  handle.position.y = 0.14;
  torchGroup.add(handle);

  // كأس الشعلة العلوي
  const cup = new THREE.Mesh(
    new THREE.CylinderGeometry(0.082, 0.036, 0.12, 14),
    handleMat
  );
  cup.position.y = 0.36;
  torchGroup.add(cup);

  const cupRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.08, 0.012, 8, 16),
    handleMat
  );
  cupRim.rotation.x = Math.PI / 2;
  cupRim.position.y = 0.42;
  torchGroup.add(cupRim);

  // اللهب متعدد الطبقات
  const flameOuterMat = new THREE.MeshStandardMaterial({
    color: 0xff9a2e,
    emissive: 0xff6b12,
    emissiveIntensity: 1.8,
    roughness: 0.4,
    transparent: true,
    opacity: 0.9,
  });
  const flameOuter = new THREE.Mesh(
    new THREE.ConeGeometry(0.072, 0.26, 12),
    flameOuterMat
  );
  flameOuter.position.y = 0.54;
  torchGroup.add(flameOuter);

  const flameInnerMat = new THREE.MeshStandardMaterial({
    color: 0xfff5b8,
    emissive: 0xffdd66,
    emissiveIntensity: 2.3,
    roughness: 0.2,
  });
  const flameInner = new THREE.Mesh(
    new THREE.ConeGeometry(0.04, 0.16, 10),
    flameInnerMat
  );
  flameInner.position.y = 0.5;
  torchGroup.add(flameInner);

  // هالة ضوئية دافئة
  const haloMat = new THREE.SpriteMaterial({
    map: glowDotTex,
    color: 0xffd578,
    transparent: true,
    opacity: 0.82,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.scale.set(0.75, 0.75, 1);
  halo.position.y = 0.52;
  torchGroup.add(halo);

  // ضوء نقطي دافئ يضيء ما حول الشعلة
  const light = new THREE.PointLight(0xffb854, 2.8, 9.5, 1.6);
  light.position.y = 0.58;
  light.visible = false;
  torchGroup.add(light);

  return {
    group: torchGroup,
    flameOuter,
    flameInner,
    halo,
    light,
  };
}

/**
 * إنشاء تاج أسماء الذهبي الرقيق
 */
function buildRoyalCrown(goldMat) {
  const crown = new THREE.Group();
  const baseRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.118, 0.014, 6, 16),
    goldMat
  );
  baseRing.rotation.x = Math.PI / 2;
  crown.add(baseRing);

  const pearlMat = new THREE.MeshStandardMaterial({
    color: 0xfff9ea,
    roughness: 0.18,
    metalness: 0.15,
  });

  const spikeGeo = new THREE.ConeGeometry(0.022, 1, 6);
  const pearlGeo = new THREE.SphereGeometry(0.016, 6, 5);
  const peaks = 5;
  for (let i = 0; i < peaks; i++) {
    const a = (i / peaks) * Math.PI * 2;
    const isFront = i === 0;
    const h = isFront ? 0.095 : 0.068;
    const spike = new THREE.Mesh(spikeGeo, goldMat);
    spike.scale.y = h;
    spike.position.set(Math.sin(a) * 0.114, h * 0.5, Math.cos(a) * 0.114);
    crown.add(spike);

    const pearl = new THREE.Mesh(pearlGeo, pearlMat);
    if (!isFront) pearl.scale.setScalar(0.75);
    pearl.position.set(Math.sin(a) * 0.114, h + 0.008, Math.cos(a) * 0.114);
    crown.add(pearl);
  }
  return crown;
}

/**
 * بناء مجسم الأفاتار الكامل متمركزاً عند أخمص القدمين (y = 0)
 */
export function createHumanAvatar(options = {}) {
  const {
    displayName = 'ضيف',
    role = 'visitor',
    avatarColor = '#c29136',
    textures,
    withTorch = role === 'asmaa',
  } = options;

  const isAsmaa = role === 'asmaa';
  const root = new THREE.Group();
  root.name = `avatar_${role}`;

  // الخامات الأساسية للأفاتار
  const skinMat = new THREE.MeshStandardMaterial({
    color: isAsmaa ? 0xf2c8a8 : 0xe8bc98,
    roughness: 0.58,
    metalness: 0.02,
  });

  const hairMat = new THREE.MeshStandardMaterial({
    color: isAsmaa ? 0x2d1d15 : 0x31231b,
    roughness: 0.65,
    metalness: 0.06,
  });

  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xe3b857,
    map: textures?.gold?.map || null,
    roughness: 0.22,
    metalness: 0.88,
  });

  const primaryOutfitColor = isAsmaa
    ? new THREE.Color('#f0d8a8') // شامبانيا ملكي لأسماء
    : new THREE.Color(avatarColor || '#2c7a7b');

  const accentColor = isAsmaa
    ? new THREE.Color('#8a2c3b') // عنابي ملكي للوشاح والتفاصيل
    : primaryOutfitColor.clone().multiplyScalar(0.68);

  const outfitMat = new THREE.MeshStandardMaterial({
    color: primaryOutfitColor,
    roughness: isAsmaa ? 0.48 : 0.68,
    metalness: isAsmaa ? 0.18 : 0.05,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.72,
    metalness: 0.06,
  });

  const trousersMat = new THREE.MeshStandardMaterial({
    color: isAsmaa ? 0x7b2535 : 0x2e3138,
    roughness: 0.76,
    metalness: 0.03,
  });

  const shoeMat = new THREE.MeshStandardMaterial({
    color: isAsmaa ? 0xc89a3e : 0x2a1f18,
    roughness: 0.34,
    metalness: isAsmaa ? 0.48 : 0.15,
  });

  // دائرة ضوء الشعلة على الأرض تحت أسماء
  const groundLightPool = new THREE.Mesh(
    new THREE.CircleGeometry(1.35, 22),
    new THREE.MeshBasicMaterial({
      map: textures?.glowDot || null,
      color: 0xffca63,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  groundLightPool.rotation.x = -Math.PI / 2;
  groundLightPool.position.y = 0.03;
  groundLightPool.visible = Boolean(withTorch);
  root.add(groundLightPool);

  // مجموعة الظل التلامسي الناعم أسفل القدمين
  const shadowCircle = new THREE.Mesh(
    new THREE.CircleGeometry(0.42, 24),
    new THREE.MeshBasicMaterial({
      color: 0x3b2a14,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    })
  );
  shadowCircle.rotation.x = -Math.PI / 2;
  shadowCircle.position.y = 0.025;
  root.add(shadowCircle);

  // ==================== محور الحوض والجسم ====================
  // الطول الكلي ~1.72 م — مفصل الورك عند y = 0.90
  const STAND_HIP_Y = 0.9;
  const pelvis = new THREE.Group();
  pelvis.position.y = STAND_HIP_Y;
  root.add(pelvis);

  // الحوض الأساسي
  const hipMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(isAsmaa ? 0.145 : 0.148, isAsmaa ? 0.175 : 0.15, 0.18, 16),
    isAsmaa ? outfitMat : trousersMat
  );
  hipMesh.scale.set(1.12, 1, 0.8);
  pelvis.add(hipMesh);

  // الجذع / الصدر
  const torso = new THREE.Group();
  torso.position.y = 0.09;
  pelvis.add(torso);

  const waistMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.165, 0.135, 0.22, 14),
    outfitMat
  );
  waistMesh.scale.set(1.1, 1, 0.78);
  waistMesh.position.y = 0.11;
  torso.add(waistMesh);

  const chestMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(isAsmaa ? 0.175 : 0.195, 0.16, 0.28, 14),
    outfitMat
  );
  chestMesh.scale.set(1.16, 1, 0.8);
  chestMesh.position.y = 0.34;
  chestMesh.castShadow = true;
  torso.add(chestMesh);

  // حزام / وشاح ملكي
  const belt = new THREE.Mesh(
    new THREE.TorusGeometry(0.152, 0.022, 10, 22),
    isAsmaa ? accentMat : goldMat
  );
  belt.rotation.x = Math.PI / 2;
  belt.scale.set(1.06, 0.78, 1);
  belt.position.y = 0.04;
  torso.add(belt);

  // إبزيم ذهبي في الأمام
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.045, 0.025), goldMat);
  buckle.position.set(0, 0.04, 0.13);
  torso.add(buckle);

  // تنورة احتفالية انسيابية لأسماء (تتأقلم عند الجلوس)
  let royalSkirt = null;
  if (isAsmaa) {
    royalSkirt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.165, 0.33, 0.56, 22, 1, false),
      outfitMat
    );
    royalSkirt.scale.set(1.06, 1, 0.92);
    royalSkirt.position.y = -0.27;
    royalSkirt.castShadow = true;
    pelvis.add(royalSkirt);

    const skirtTrim = new THREE.Mesh(
      new THREE.TorusGeometry(0.325, 0.016, 8, 28),
      goldMat
    );
    skirtTrim.rotation.x = Math.PI / 2;
    skirtTrim.scale.set(1.06, 0.92, 1);
    skirtTrim.position.y = -0.54;
    pelvis.add(skirtTrim);
  }

  // ياقة عنق أنيقة
  const collar = new THREE.Mesh(
    new THREE.TorusGeometry(0.088, 0.018, 8, 20),
    isAsmaa ? goldMat : accentMat
  );
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.485;
  torso.add(collar);

  // ==================== الرقبة والرأس والملامح ====================
  const headPivot = new THREE.Group();
  headPivot.position.y = 0.5;
  torso.add(headPivot);

  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.052, 0.058, 0.1, 8),
    skinMat
  );
  neck.position.y = 0.04;
  headPivot.add(neck);

  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.145, 14, 12),
    skinMat
  );
  head.scale.set(0.95, 1.08, 0.98);
  head.position.y = 0.19;
  head.castShadow = true;
  headPivot.add(head);

  // الأذنان
  const earGeo = new THREE.SphereGeometry(0.028, 6, 5);
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(earGeo, skinMat);
    ear.position.set(side * 0.135, 0.185, -0.01);
    headPivot.add(ear);
  }

  // الشعر العلوي والجانبي
  const hairTop = new THREE.Mesh(
    new THREE.SphereGeometry(0.152, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
    hairMat
  );
  hairTop.scale.set(0.98, 1.08, 1.02);
  hairTop.position.set(0, 0.2, -0.012);
  headPivot.add(hairTop);

  if (isAsmaa) {
    // شعر طويل انسيابي خلف الرأس لأسماء
    const hairBack = new THREE.Mesh(
      new THREE.CylinderGeometry(0.125, 0.145, 0.34, 10),
      hairMat
    );
    hairBack.scale.set(1.06, 1, 0.55);
    hairBack.position.set(0, 0.05, -0.105);
    hairBack.castShadow = true;
    headPivot.add(hairBack);

    // تاج أسماء الملكي الذهبي
    const crown = buildRoyalCrown(goldMat);
    crown.position.set(0, 0.335, 0.01);
    headPivot.add(crown);
  } else {
    const hairBack = new THREE.Mesh(
      new THREE.SphereGeometry(0.138, 10, 8),
      hairMat
    );
    hairBack.scale.set(0.95, 0.85, 0.72);
    hairBack.position.set(0, 0.17, -0.065);
    headPivot.add(hairBack);
  }

  // ملامح الوجه المحبّبة (عينان، حاجبان، أنف بسيط، ابتسامة دافئة)
  const scleraMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const irisMat = new THREE.MeshBasicMaterial({ color: 0x2b1b12 });
  const scleraGeo = new THREE.SphereGeometry(0.021, 6, 5);
  const irisGeo = new THREE.SphereGeometry(0.012, 6, 5);
  const browGeo = new THREE.BoxGeometry(0.042, 0.008, 0.01);
  for (const side of [-1, 1]) {
    const sclera = new THREE.Mesh(scleraGeo, scleraMat);
    sclera.position.set(side * 0.048, 0.205, 0.128);
    sclera.scale.set(1, 0.85, 0.5);
    headPivot.add(sclera);

    const iris = new THREE.Mesh(irisGeo, irisMat);
    iris.position.set(side * 0.048, 0.205, 0.138);
    headPivot.add(iris);

    const brow = new THREE.Mesh(browGeo, hairMat);
    brow.position.set(side * 0.048, 0.238, 0.134);
    brow.rotation.z = side * -0.06;
    headPivot.add(brow);
  }

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 5), skinMat);
  nose.position.set(0, 0.178, 0.145);
  nose.scale.set(0.85, 0.9, 1.1);
  headPivot.add(nose);

  const smile = new THREE.Mesh(
    new THREE.TorusGeometry(0.028, 0.006, 5, 8, Math.PI),
    new THREE.MeshBasicMaterial({ color: 0xa64e4e })
  );
  smile.position.set(0, 0.148, 0.133);
  smile.rotation.z = Math.PI;
  headPivot.add(smile);

  // ==================== الذراعان (كتف + كوع) ====================
  function buildArm(side) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * (isAsmaa ? 0.22 : 0.24), 0.43, 0);
    torso.add(shoulder);

    const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.056, 12, 10), outfitMat);
    shoulder.add(shoulderCap);

    const upperArm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.048, 0.042, 0.27, 10),
      outfitMat
    );
    upperArm.position.y = -0.14;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.y = -0.28;
    shoulder.add(elbow);

    const elbowBall = new THREE.Mesh(new THREE.SphereGeometry(0.041, 8, 6), skinMat);
    elbow.add(elbowBall);

    const foreArm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.039, 0.032, 0.24, 10),
      isAsmaa ? skinMat : outfitMat
    );
    foreArm.position.y = -0.12;
    elbow.add(foreArm);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), skinMat);
    hand.scale.set(0.9, 1.08, 0.72);
    hand.position.y = -0.26;
    elbow.add(hand);

    return { shoulder, elbow, hand };
  }

  const rightArm = buildArm(-1); // يمين الشخصية في نظام المحاور
  const leftArm = buildArm(1);

  // شعلة أسماء الذهبية في اليد اليمنى
  let torch = null;
  if (textures) {
    torch = buildRoyalTorch(textures.gold, textures.glowDot);
    torch.group.position.set(0, -0.26, 0.06);
    torch.group.rotation.x = 0.65;
    torch.group.visible = Boolean(withTorch);
    torch.light.visible = Boolean(withTorch);
    rightArm.elbow.add(torch.group);
  }

  // ==================== الساقان (ورك + ركبة + حذاء) ====================
  function buildLeg(side) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.095, -0.05, 0);
    pelvis.add(hip);

    const thigh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.068, 0.056, 0.41, 10),
      trousersMat
    );
    thigh.position.y = -0.205;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.y = -0.41;
    hip.add(knee);

    const kneeCap = new THREE.Mesh(new THREE.SphereGeometry(0.053, 8, 6), trousersMat);
    knee.add(kneeCap);

    const calf = new THREE.Mesh(
      new THREE.CylinderGeometry(0.053, 0.042, 0.37, 10),
      isAsmaa ? skinMat : trousersMat
    );
    calf.position.y = -0.185;
    knee.add(calf);

    const shoe = new THREE.Group();
    shoe.position.set(0, -0.4, 0.038);
    knee.add(shoe);

    const shoeBody = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.065, 0.175), shoeMat);
    shoeBody.position.y = 0.01;
    shoe.add(shoeBody);

    const shoeToe = new THREE.Mesh(new THREE.SphereGeometry(0.044, 10, 8), shoeMat);
    shoeToe.scale.set(0.98, 0.72, 1.0);
    shoeToe.position.set(0, 0.005, 0.085);
    shoe.add(shoeToe);

    return { hip, knee, shoe };
  }

  const rightLeg = buildLeg(-1);
  const leftLeg = buildLeg(1);

  // ==================== لوحة الاسم العائمة ====================
  const nameBadge = createNameBadgeTexture(displayName, role);
  const badgeMat = new THREE.SpriteMaterial({
    map: nameBadge.texture,
    transparent: true,
    depthTest: true,
  });
  const badgeSprite = new THREE.Sprite(badgeMat);
  badgeSprite.position.y = 2.08;
  badgeSprite.scale.set(1.42, 0.36, 1);
  root.add(badgeSprite);

  // فقاعة الرسائل والإيموجي (جاهزة للمرحلة 7)
  const bubbleCanvas = document.createElement('canvas');
  bubbleCanvas.width = 256;
  bubbleCanvas.height = 96;
  const bubbleTex = new THREE.CanvasTexture(bubbleCanvas);
  bubbleTex.colorSpace = THREE.SRGBColorSpace;
  const bubbleSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: bubbleTex, transparent: true, depthTest: false })
  );
  bubbleSprite.position.y = 2.48;
  bubbleSprite.scale.set(1.15, 0.44, 1);
  bubbleSprite.visible = false;
  root.add(bubbleSprite);
  let bubbleTimer = 0;

  // ==================== محرك حركات الأفاتار السلسة ====================
  let pose = 'idle'; // 'idle' | 'walk' | 'sit' | 'wave'
  let torchEnabled = Boolean(withTorch);
  let torchPower = 'strong'; // 'strong' | 'calm'
  let lookTargetWorld = null;
  let animTime = 0;
  let seatTargetHeight = 0.5;
  let currentHipY = STAND_HIP_Y;

  function setPose(nextPose, meta = {}) {
    pose = nextPose;
    if (typeof meta.seatY === 'number') {
      seatTargetHeight = meta.seatY;
    }
  }

  function setTorchEnabled(enabled) {
    torchEnabled = Boolean(enabled);
    if (torch) {
      torch.group.visible = torchEnabled;
      torch.light.visible = torchEnabled;
    }
    groundLightPool.visible = torchEnabled;
  }

  function setTorchPower(mode = 'strong') {
    torchPower = mode === 'calm' ? 'calm' : 'strong';
    if (torch) {
      torch.light.distance = torchPower === 'strong' ? 16.0 : 9.8;
      torch.halo.scale.set(
        torchPower === 'strong' ? 0.96 : 0.65,
        torchPower === 'strong' ? 0.96 : 0.65,
        1
      );
    }
    groundLightPool.scale.setScalar(torchPower === 'strong' ? 1.45 : 0.95);
  }

  function setLookTarget(worldPos) {
    lookTargetWorld = worldPos || null;
  }

  function showBubble(text, durationSec = 4.0) {
    const raw = String(text || '').trim();
    if (!raw) return;
    const ctx = bubbleCanvas.getContext('2d');
    ctx.clearRect(0, 0, 256, 96);
    ctx.fillStyle = 'rgba(255, 251, 240, 0.97)';
    ctx.strokeStyle = '#c29136';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(10, 8, 236, 70, 24);
    ctx.fill();
    ctx.stroke();

    // ذيل فقاعة الكلام
    ctx.fillStyle = 'rgba(255, 251, 240, 0.97)';
    ctx.beginPath();
    ctx.moveTo(116, 76);
    ctx.lineTo(128, 92);
    ctx.lineTo(140, 76);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    const clipped = raw.length > 22 ? `${raw.slice(0, 21)}…` : raw;
    const isShortEmoji = clipped.length <= 4;
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#2e2116';
    ctx.font = isShortEmoji
      ? 'bold 42px "IBM Plex Sans Arabic", sans-serif'
      : clipped.length > 14
        ? 'bold 20px "IBM Plex Sans Arabic", sans-serif'
        : 'bold 25px "IBM Plex Sans Arabic", sans-serif';
    ctx.fillText(clipped, 128, 44);
    bubbleTex.needsUpdate = true;
    bubbleSprite.visible = true;
    bubbleTimer = durationSec;
  }

  function dampAngle(obj, axis, target, lambda, dt) {
    obj.rotation[axis] = THREE.MathUtils.damp(obj.rotation[axis], target, lambda, dt);
  }

  function update(dt, moveSpeed = 0) {
    animTime += dt;

    if (bubbleTimer > 0) {
      bubbleTimer -= dt;
      if (bubbleTimer <= 0) bubbleSprite.visible = false;
    }

    // نبض لهب الشعلة الدافئ مع احترام وضع (قوية / هادية)
    if (torch && torchEnabled) {
      const flick = Math.sin(animTime * 14.5) * 0.08 + Math.cos(animTime * 9.3) * 0.05;
      const isStrong = torchPower === 'strong';
      const baseInt = isStrong ? 4.35 : 2.15;
      const baseHalo = isStrong ? 0.92 : 0.62;
      const basePool = isStrong ? 0.46 : 0.25;
      torch.flameOuter.scale.set(
        (isStrong ? 1.15 : 0.9) + flick * 0.6,
        (isStrong ? 1.2 : 0.92) + flick * 1.4,
        (isStrong ? 1.15 : 0.9) + flick * 0.6
      );
      torch.flameInner.scale.set(
        (isStrong ? 1.12 : 0.9) + flick * 0.4,
        (isStrong ? 1.15 : 0.92) + flick * 1.1,
        (isStrong ? 1.12 : 0.9) + flick * 0.4
      );
      torch.light.intensity = baseInt + flick * (isStrong ? 2.6 : 1.2);
      torch.halo.material.opacity = baseHalo + flick * 0.35;
      groundLightPool.material.opacity = basePool + flick * 0.16;
    }

    // تحديد الوضعية التلقائية (الحركة تُفعّل المشي ما لم يكن جالساً)
    const activePose =
      pose === 'sit'
        ? 'sit'
        : pose === 'wave'
          ? 'wave'
          : moveSpeed > 0.12
            ? 'walk'
            : 'idle';

    // معامل التنفس
    const breath = Math.sin(animTime * 2.1);

    if (activePose === 'sit') {
      // جلوس دقيق بزاوية 90° بالضبط عند الوركين والركبتين فوق مقعد الكرسي
      // (-Math.PI/2 يرفع الفخذ للأمام أفقياً، +Math.PI/2 ينثني الساق للأسفل عمودياً)
      const targetHipY = seatTargetHeight + 0.095;
      currentHipY = THREE.MathUtils.damp(currentHipY, targetHipY, 10, dt);
      pelvis.position.y = currentHipY;

      dampAngle(rightLeg.hip, 'x', -Math.PI / 2, 10, dt);
      dampAngle(leftLeg.hip, 'x', -Math.PI / 2, 10, dt);
      dampAngle(rightLeg.knee, 'x', Math.PI / 2, 10, dt);
      dampAngle(leftLeg.knee, 'x', Math.PI / 2, 10, dt);
      dampAngle(rightLeg.hip, 'z', -0.05, 8, dt);
      dampAngle(leftLeg.hip, 'z', 0.05, 8, dt);

      dampAngle(torso, 'x', -0.04 + breath * 0.015, 8, dt);
      dampAngle(headPivot, 'x', 0.03 + breath * 0.02, 6, dt);

      if (torchEnabled) {
        dampAngle(rightArm.shoulder, 'x', -0.82, 8, dt);
        dampAngle(rightArm.elbow, 'x', -0.58, 8, dt);
      } else {
        dampAngle(rightArm.shoulder, 'x', -0.45, 8, dt);
        dampAngle(rightArm.elbow, 'x', -0.78, 8, dt);
      }
      dampAngle(leftArm.shoulder, 'x', -0.45, 8, dt);
      dampAngle(leftArm.elbow, 'x', -0.78, 8, dt);
      dampAngle(rightArm.shoulder, 'z', -0.08, 8, dt);
      dampAngle(leftArm.shoulder, 'z', 0.08, 8, dt);

      if (royalSkirt) {
        royalSkirt.scale.y = THREE.MathUtils.damp(royalSkirt.scale.y, 0.42, 10, dt);
        royalSkirt.position.y = THREE.MathUtils.damp(royalSkirt.position.y, -0.08, 10, dt);
      }
      return;
    }

    if (royalSkirt) {
      royalSkirt.scale.y = THREE.MathUtils.damp(royalSkirt.scale.y, 1.0, 10, dt);
      royalSkirt.position.y = THREE.MathUtils.damp(royalSkirt.position.y, -0.27, 10, dt);
    }

    if (activePose === 'walk') {
      const freq = 7.4;
      const phase = animTime * freq;
      const swing = Math.sin(phase);
      const bob = Math.abs(Math.sin(phase)) * 0.042;

      currentHipY = THREE.MathUtils.damp(currentHipY, STAND_HIP_Y + bob, 12, dt);
      pelvis.position.y = currentHipY;

      // أرجحة الساقين مع ثني الركبة عند الرفع
      dampAngle(rightLeg.hip, 'x', swing * 0.56, 14, dt);
      dampAngle(leftLeg.hip, 'x', -swing * 0.56, 14, dt);
      dampAngle(rightLeg.knee, 'x', Math.max(0, -swing) * 0.62, 14, dt);
      dampAngle(leftLeg.knee, 'x', Math.max(0, swing) * 0.62, 14, dt);
      dampAngle(rightLeg.hip, 'z', 0, 10, dt);
      dampAngle(leftLeg.hip, 'z', 0, 10, dt);

      // أرجحة معاكسة طبيعية للذراعين (مع بقاء اليد اليمنى رافعة للشعلة إن كانت مشتعلة)
      if (torchEnabled) {
        dampAngle(rightArm.shoulder, 'x', -0.95 + Math.sin(phase) * 0.08, 12, dt);
        dampAngle(rightArm.elbow, 'x', -0.52, 12, dt);
      } else {
        dampAngle(rightArm.shoulder, 'x', -swing * 0.45, 14, dt);
        dampAngle(rightArm.elbow, 'x', -Math.max(0.12, -swing * 0.35), 14, dt);
      }
      dampAngle(leftArm.shoulder, 'x', swing * 0.45, 14, dt);
      dampAngle(leftArm.elbow, 'x', -Math.max(0.12, swing * 0.35), 14, dt);
      dampAngle(rightArm.shoulder, 'z', -0.06, 10, dt);
      dampAngle(leftArm.shoulder, 'z', 0.06, 10, dt);

      dampAngle(torso, 'x', 0.065, 10, dt);
      dampAngle(torso, 'y', -swing * 0.075, 10, dt);
      dampAngle(headPivot, 'y', swing * 0.03, 10, dt);
      return;
    }

    // حالة الوقوف أو التلويح
    currentHipY = THREE.MathUtils.damp(currentHipY, STAND_HIP_Y + breath * 0.008, 8, dt);
    pelvis.position.y = currentHipY;

    dampAngle(rightLeg.hip, 'x', 0, 10, dt);
    dampAngle(leftLeg.hip, 'x', 0, 10, dt);
    dampAngle(rightLeg.knee, 'x', 0.02, 10, dt);
    dampAngle(leftLeg.knee, 'x', 0.02, 10, dt);
    dampAngle(rightLeg.hip, 'z', 0, 10, dt);
    dampAngle(leftLeg.hip, 'z', 0, 10, dt);

    dampAngle(torso, 'x', breath * 0.014, 8, dt);
    dampAngle(torso, 'y', 0, 8, dt);
    dampAngle(headPivot, 'x', breath * 0.018, 6, dt);

    if (lookTargetWorld) {
      const dx = lookTargetWorld.x - root.position.x;
      const dz = lookTargetWorld.z - root.position.z;
      const targetWorldYaw = Math.atan2(dx, dz);
      let bodyDiff = targetWorldYaw - root.rotation.y;
      while (bodyDiff > Math.PI) bodyDiff -= Math.PI * 2;
      while (bodyDiff < -Math.PI) bodyDiff += Math.PI * 2;
      root.rotation.y += bodyDiff * (1 - Math.exp(-3.8 * dt));
      const headDiff = THREE.MathUtils.clamp(bodyDiff * 0.45, -0.55, 0.55);
      dampAngle(headPivot, 'y', headDiff, 6, dt);
    } else {
      dampAngle(headPivot, 'y', Math.sin(animTime * 0.7) * 0.05, 4, dt);
    }

    if (activePose === 'wave') {
      const waveOsc = Math.sin(animTime * 9.5) * 0.32;
      dampAngle(leftArm.shoulder, 'x', -0.18, 10, dt);
      dampAngle(leftArm.shoulder, 'z', 2.45 + waveOsc, 12, dt);
      dampAngle(leftArm.elbow, 'z', -0.45 + waveOsc * 0.4, 12, dt);
      dampAngle(leftArm.elbow, 'x', -0.22, 10, dt);
    } else {
      dampAngle(leftArm.shoulder, 'x', breath * 0.03, 8, dt);
      dampAngle(leftArm.shoulder, 'z', 0.08 + breath * 0.015, 8, dt);
      dampAngle(leftArm.elbow, 'x', -0.12, 8, dt);
      dampAngle(leftArm.elbow, 'z', 0, 8, dt);
    }

    if (torchEnabled) {
      dampAngle(rightArm.shoulder, 'x', -0.92 + breath * 0.03, 8, dt);
      dampAngle(rightArm.shoulder, 'z', -0.09, 8, dt);
      dampAngle(rightArm.elbow, 'x', -0.5 + breath * 0.02, 8, dt);
    } else {
      dampAngle(rightArm.shoulder, 'x', -breath * 0.03, 8, dt);
      dampAngle(rightArm.shoulder, 'z', -0.08 - breath * 0.015, 8, dt);
      dampAngle(rightArm.elbow, 'x', -0.12, 8, dt);
    }
  }

  function dispose() {
    nameBadge.texture.dispose();
    bubbleTex.dispose();
    root.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
  }

  return {
    root,
    setPose,
    getPose: () => pose,
    setTorchEnabled,
    isTorchEnabled: () => torchEnabled,
    setTorchPower,
    getTorchPower: () => torchPower,
    setLookTarget,
    showBubble,
    update,
    dispose,
  };
}
