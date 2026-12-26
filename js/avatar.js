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
 * فيونكة / ربطة شعر أنيقة لإطلالة أسماء الثانية
 */
function buildHairRibbon(ribbonMat, goldMat) {
  const bow = new THREE.Group();
  const loopGeo = new THREE.SphereGeometry(0.056, 10, 8);
  for (const side of [-1, 1]) {
    const loop = new THREE.Mesh(loopGeo, ribbonMat);
    loop.scale.set(1.25, 0.72, 0.45);
    loop.position.set(side * 0.06, 0, 0);
    loop.rotation.z = side * -0.22;
    bow.add(loop);

    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.095, 0.012), ribbonMat);
    tail.position.set(side * 0.032, -0.058, -0.008);
    tail.rotation.z = side * 0.35;
    bow.add(tail);
  }
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), goldMat);
  knot.scale.set(1, 0.9, 0.85);
  bow.add(knot);
  return bow;
}

/**
 * عقد / سلسلة ذهبية بلآلئ لإطلالة أسماء الثانية
 */
function buildPearlNecklace(goldMat) {
  const necklace = new THREE.Group();
  const chain = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.007, 6, 22), goldMat);
  chain.rotation.x = Math.PI / 2 + 0.34;
  chain.position.set(0, 0.452, 0.032);
  necklace.add(chain);

  const pearlMat = new THREE.MeshStandardMaterial({
    color: 0xfffaf0,
    roughness: 0.16,
    metalness: 0.12,
  });
  const beadGeo = new THREE.SphereGeometry(0.013, 6, 6);
  const angles = [-0.65, -0.32, 0, 0.32, 0.65];
  for (const a of angles) {
    const bead = new THREE.Mesh(beadGeo, pearlMat);
    bead.position.set(
      Math.sin(a) * 0.095,
      a === 0 ? 0.402 : 0.415 + Math.abs(a) * 0.025,
      Math.cos(a) * 0.106 + 0.018
    );
    necklace.add(bead);
  }
  const pendant = new THREE.Mesh(new THREE.OctahedronGeometry(0.019, 0), goldMat);
  pendant.position.set(0, 0.382, 0.13);
  necklace.add(pendant);
  return necklace;
}

/**
 * قبعة كاجوال أنيقة لنموذج الزائر الذكر الكاجوال
 */
function buildCasualCap(capMat, accentMat) {
  const cap = new THREE.Group();
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(0.154, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
    capMat
  );
  dome.scale.set(1.0, 0.94, 1.04);
  cap.add(dome);

  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.128, 0.135, 0.018, 14, 1, false, -0.95, 1.9), accentMat);
  brim.scale.set(1.02, 1, 1.25);
  brim.position.set(0, 0.01, 0.095);
  brim.rotation.x = 0.14;
  cap.add(brim);

  const button = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 6), accentMat);
  button.position.set(0, 0.145, 0);
  cap.add(button);
  return cap;
}

/**
 * بناء مجسم الأفاتار الكامل متمركزاً عند أخمص القدمين (y = 0)
 */
export function createHumanAvatar(options = {}) {
  const {
    displayName = 'ضيف',
    role = 'visitor',
    avatarColor = '#c29136',
    avatarStyle = '',
    gender = '',
    textures,
    withTorch = role === 'asmaa',
    withHeadphones = false,
  } = options;

  const isAsmaa = role === 'asmaa';
  const resolvedStyle =
    avatarStyle ||
    (isAsmaa
      ? 'asmaa_crown_gown'
      : gender === 'female'
        ? 'female_modest_hijab'
        : 'male_classic');

  const isAsmaaCrown = resolvedStyle === 'asmaa_crown_gown';
  const isAsmaaRibbon = resolvedStyle === 'asmaa_ribbon_dress';
  const isFemaleHijab = resolvedStyle === 'female_modest_hijab';
  const isFemaleChic = resolvedStyle === 'female_chic_ponytail';
  const isMaleClassic = resolvedStyle === 'male_classic';
  const isMaleCasual = resolvedStyle === 'male_casual';
  const isFemaleModel = isAsmaa || isFemaleHijab || isFemaleChic || gender === 'female';
  const hasSkirt = isAsmaaCrown || isAsmaaRibbon || isFemaleHijab || isFemaleChic;

  const root = new THREE.Group();
  root.name = `avatar_${role}_${resolvedStyle}`;

  // الخامات الأساسية للأفاتار
  const skinMat = new THREE.MeshStandardMaterial({
    color: isFemaleModel ? 0xf2c8a8 : 0xe4b590,
    roughness: 0.58,
    metalness: 0.02,
  });

  const hairMat = new THREE.MeshStandardMaterial({
    color: isAsmaaCrown ? 0x2d1d15 : isAsmaaRibbon ? 0x422519 : isFemaleChic ? 0x3b2316 : 0x2b1e16,
    roughness: 0.65,
    metalness: 0.06,
  });

  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xe3b857,
    map: textures?.gold?.map || null,
    roughness: 0.22,
    metalness: 0.88,
  });

  const whiteShirtMat = new THREE.MeshStandardMaterial({
    color: 0xfbf7ee,
    roughness: 0.72,
    metalness: 0.02,
  });

  const primaryOutfitColor = isAsmaaCrown
    ? new THREE.Color(avatarColor && avatarColor !== '#c29136' ? avatarColor : '#f0d8a8')
    : isAsmaaRibbon
      ? new THREE.Color(avatarColor && avatarColor !== '#c29136' ? avatarColor : '#d98a98')
      : new THREE.Color(avatarColor || (isMaleClassic ? '#355c8a' : isMaleCasual ? '#1f6b52' : isFemaleHijab ? '#6c4170' : '#2c7a7b'));

  const accentColor = isAsmaaCrown
    ? new THREE.Color('#8a2c3b')
    : isAsmaaRibbon
      ? new THREE.Color('#f4e2bc')
      : isFemaleHijab
        ? new THREE.Color('#efe2c7')
        : isMaleClassic
          ? new THREE.Color('#1f242c')
          : primaryOutfitColor.clone().multiplyScalar(0.68);

  const outfitMat = new THREE.MeshStandardMaterial({
    color: primaryOutfitColor,
    roughness: isAsmaa ? 0.46 : 0.66,
    metalness: isAsmaa ? 0.16 : 0.05,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.64,
    metalness: 0.08,
  });

  const trousersMat = new THREE.MeshStandardMaterial({
    color: isAsmaaCrown
      ? 0x7b2535
      : isAsmaaRibbon
        ? 0xa45768
        : isFemaleHijab
          ? primaryOutfitColor.clone().multiplyScalar(0.88).getHex()
          : isMaleCasual
            ? 0x3b485b
            : 0x262930,
    roughness: 0.76,
    metalness: 0.03,
  });

  const shoeMat = new THREE.MeshStandardMaterial({
    color: isAsmaa ? 0xc89a3e : isMaleCasual ? 0xf2efe8 : 0x2a1f18,
    roughness: isMaleCasual ? 0.58 : 0.34,
    metalness: isAsmaa ? 0.48 : 0.14,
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
    new THREE.CylinderGeometry(isFemaleModel ? 0.145 : 0.152, isFemaleModel ? 0.172 : 0.15, 0.18, 16),
    hasSkirt ? outfitMat : trousersMat
  );
  hipMesh.scale.set(1.12, 1, 0.8);
  pelvis.add(hipMesh);

  // الجذع / الصدر
  const torso = new THREE.Group();
  torso.position.y = 0.09;
  pelvis.add(torso);

  const waistMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(isFemaleModel ? 0.16 : 0.172, isFemaleModel ? 0.132 : 0.152, 0.22, 14),
    outfitMat
  );
  waistMesh.scale.set(1.1, 1, 0.78);
  waistMesh.position.y = 0.11;
  torso.add(waistMesh);

  const chestMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(isFemaleModel ? 0.172 : 0.202, isFemaleModel ? 0.156 : 0.17, 0.28, 14),
    outfitMat
  );
  chestMesh.scale.set(1.16, 1, 0.8);
  chestMesh.position.y = 0.34;
  chestMesh.castShadow = true;
  torso.add(chestMesh);

  // تفاصيل الصدر المميزة لكل نموذج
  if (isMaleClassic) {
    // قميص أبيض داخلي وربطة عنق للبدلة الكلاسيكية
    const shirtFront = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.26, 0.03), whiteShirtMat);
    shirtFront.position.set(0, 0.34, 0.138);
    torso.add(shirtFront);
    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.23, 0.018), accentMat);
    tie.position.set(0, 0.31, 0.154);
    torso.add(tie);
  } else if (isMaleCasual) {
    // سحّاب وياقة هودي للزي الكاجوال
    const teeStripe = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 0.025), whiteShirtMat);
    teeStripe.position.set(0, 0.28, 0.136);
    torso.add(teeStripe);
    const hoodCollar = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.032, 8, 18), accentMat);
    hoodCollar.rotation.x = Math.PI / 2 + 0.18;
    hoodCollar.position.set(0, 0.47, -0.025);
    torso.add(hoodCollar);
  } else if (isFemaleChic) {
    // بلوزة داخلية بيضاء تحت الجاكيت القصير
    const innerTop = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.26, 0.028), whiteShirtMat);
    innerTop.position.set(0, 0.33, 0.132);
    torso.add(innerTop);
  }

  // حزام / وشاح ملكي
  const belt = new THREE.Mesh(
    new THREE.TorusGeometry(0.152, isAsmaaRibbon ? 0.028 : 0.022, 10, 22),
    isAsmaa || isFemaleHijab ? accentMat : goldMat
  );
  belt.rotation.x = Math.PI / 2;
  belt.scale.set(1.06, 0.78, 1);
  belt.position.y = 0.04;
  torso.add(belt);

  // إبزيم ذهبي في الأمام
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.045, 0.025), goldMat);
  buckle.position.set(0, 0.04, 0.13);
  torso.add(buckle);

  // تنورة / فستان مختلف الشكل لكل نموذج نسائي
  let royalSkirt = null;
  let baseSkirtY = -0.27;
  if (isAsmaaCrown) {
    // خيار أسماء 1: فستان حفلة منفوش طويل بحاشية ذهبية
    royalSkirt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.165, 0.36, 0.62, 24, 1, false),
      outfitMat
    );
    royalSkirt.scale.set(1.08, 1, 0.96);
    baseSkirtY = -0.3;
    royalSkirt.position.y = baseSkirtY;
    royalSkirt.castShadow = true;
    pelvis.add(royalSkirt);

    const skirtTrim = new THREE.Mesh(
      new THREE.TorusGeometry(0.352, 0.017, 8, 28),
      goldMat
    );
    skirtTrim.rotation.x = Math.PI / 2;
    skirtTrim.scale.set(1.08, 0.96, 1);
    skirtTrim.position.y = -0.3;
    royalSkirt.add(skirtTrim);
  } else if (isAsmaaRibbon) {
    // خيار أسماء 2: فستان ميدي A-line بكسرات ناعمة (مختلف كلياً عن فستان الحفلة المنفوش)
    royalSkirt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.158, 0.25, 0.46, 10, 1, false),
      outfitMat
    );
    royalSkirt.scale.set(1.05, 1, 0.88);
    baseSkirtY = -0.22;
    royalSkirt.position.y = baseSkirtY;
    royalSkirt.castShadow = true;
    pelvis.add(royalSkirt);

    const hemBand = new THREE.Mesh(
      new THREE.TorusGeometry(0.244, 0.015, 8, 20),
      accentMat
    );
    hemBand.rotation.x = Math.PI / 2;
    hemBand.scale.set(1.05, 0.88, 1);
    hemBand.position.y = -0.22;
    royalSkirt.add(hemBand);
  } else if (isFemaleHijab) {
    // زائرة 1: فستان محتشم طويل وانسيابي
    royalSkirt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.24, 0.68, 18, 1, false),
      outfitMat
    );
    royalSkirt.scale.set(1.04, 1, 0.88);
    baseSkirtY = -0.33;
    royalSkirt.position.y = baseSkirtY;
    royalSkirt.castShadow = true;
    pelvis.add(royalSkirt);
  } else if (isFemaleChic) {
    // زائرة 2: تنورة قصيرة بطيّات مع جاكيت أنيق
    royalSkirt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.152, 0.22, 0.34, 12, 1, false),
      accentMat
    );
    royalSkirt.scale.set(1.04, 1, 0.85);
    baseSkirtY = -0.17;
    royalSkirt.position.y = baseSkirtY;
    royalSkirt.castShadow = true;
    pelvis.add(royalSkirt);
  }

  // سلسلة/عقد لؤلؤي لإطلالة أسماء الثانية فقط
  if (isAsmaaRibbon) {
    torso.add(buildPearlNecklace(goldMat));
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

  // الأذنان (تُخفى داخل الحجاب)
  if (!isFemaleHijab) {
    const earGeo = new THREE.SphereGeometry(0.028, 6, 5);
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(earGeo, skinMat);
      ear.position.set(side * 0.135, 0.185, -0.01);
      headPivot.add(ear);
    }
  }

  // الشعر / الحجاب / التاج / الفيونكة / القبعة حسب النموذج المختار
  if (isFemaleHijab) {
    const hijabWrap = new THREE.Mesh(
      new THREE.SphereGeometry(0.168, 16, 12),
      accentMat
    );
    hijabWrap.scale.set(1.0, 1.06, 1.05);
    hijabWrap.position.set(0, 0.195, -0.024);
    hijabWrap.castShadow = true;
    headPivot.add(hijabWrap);

    const hijabDrape = new THREE.Mesh(
      new THREE.CylinderGeometry(0.138, 0.178, 0.24, 14),
      accentMat
    );
    hijabDrape.scale.set(1.04, 1, 0.85);
    hijabDrape.position.set(0, 0.02, -0.01);
    headPivot.add(hijabDrape);
  } else {
    const hairTop = new THREE.Mesh(
      new THREE.SphereGeometry(0.152, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
      hairMat
    );
    hairTop.scale.set(0.98, 1.08, 1.02);
    hairTop.position.set(0, 0.2, -0.012);
    headPivot.add(hairTop);

    if (isAsmaaCrown) {
      // شعر طويل انسيابي + تاج أسماء الملكي الذهبي
      const hairBack = new THREE.Mesh(
        new THREE.CylinderGeometry(0.125, 0.148, 0.36, 10),
        hairMat
      );
      hairBack.scale.set(1.08, 1, 0.56);
      hairBack.position.set(0, 0.04, -0.105);
      hairBack.castShadow = true;
      headPivot.add(hairBack);

      const crown = buildRoyalCrown(goldMat);
      crown.position.set(0, 0.335, 0.01);
      headPivot.add(crown);
    } else if (isAsmaaRibbon) {
      // شعر متوسط بتموّجات + فيونكة / ربطة شعر أنيقة (بدون تاج)
      const hairBack = new THREE.Mesh(
        new THREE.CylinderGeometry(0.128, 0.16, 0.24, 12),
        hairMat
      );
      hairBack.scale.set(1.08, 1, 0.64);
      hairBack.position.set(0, 0.1, -0.095);
      headPivot.add(hairBack);

      const headband = new THREE.Mesh(
        new THREE.TorusGeometry(0.148, 0.014, 6, 20, Math.PI),
        accentMat
      );
      headband.position.set(0, 0.22, -0.01);
      headPivot.add(headband);

      const ribbon = buildHairRibbon(accentMat, goldMat);
      ribbon.position.set(0.06, 0.325, -0.02);
      ribbon.rotation.set(0.25, 0.35, -0.2);
      headPivot.add(ribbon);
    } else if (isFemaleChic) {
      // ذيل حصان عالٍ مميز للزائرة الأنثى
      const hairBack = new THREE.Mesh(
        new THREE.SphereGeometry(0.138, 10, 8),
        hairMat
      );
      hairBack.scale.set(0.95, 0.85, 0.72);
      hairBack.position.set(0, 0.17, -0.065);
      headPivot.add(hairBack);

      const hairTie = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.01, 6, 12), outfitMat);
      hairTie.position.set(0, 0.26, -0.145);
      headPivot.add(hairTie);

      const ponytail = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.28, 10), hairMat);
      ponytail.position.set(0, 0.145, -0.178);
      ponytail.rotation.x = 2.65;
      headPivot.add(ponytail);
    } else if (isMaleCasual) {
      // قبعة كاجوال للزائر الذكر
      const cap = buildCasualCap(accentMat, outfitMat);
      cap.position.set(0, 0.23, 0);
      headPivot.add(cap);
    } else {
      const hairBack = new THREE.Mesh(
        new THREE.SphereGeometry(0.138, 10, 8),
        hairMat
      );
      hairBack.scale.set(0.95, 0.85, 0.72);
      hairBack.position.set(0, 0.17, -0.065);
      headPivot.add(hairBack);
    }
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

  // سماعات DJ ملكية احترافية (عند تفعيل withHeadphones)
  if (withHeadphones) {
    const hpMat = new THREE.MeshStandardMaterial({
      color: 0x1b1716,
      roughness: 0.34,
      metalness: 0.45,
    });
    const hpPadMat = new THREE.MeshStandardMaterial({
      color: 0x3b222a,
      roughness: 0.72,
      metalness: 0.08,
    });
    const hpBand = new THREE.Mesh(
      new THREE.TorusGeometry(0.168, 0.017, 10, 24, Math.PI),
      goldMat
    );
    hpBand.position.set(0, 0.215, 0);
    headPivot.add(hpBand);

    const hpBandPad = new THREE.Mesh(
      new THREE.TorusGeometry(0.156, 0.014, 8, 20, Math.PI * 0.66),
      hpPadMat
    );
    hpBandPad.position.set(0, 0.222, 0);
    hpBandPad.rotation.z = Math.PI * 0.17;
    headPivot.add(hpBandPad);

    for (const side of [-1, 1]) {
      const cup = new THREE.Mesh(
        new THREE.CylinderGeometry(0.068, 0.068, 0.046, 16),
        hpMat
      );
      cup.rotation.z = Math.PI / 2;
      cup.position.set(side * 0.166, 0.195, 0.005);
      headPivot.add(cup);

      const cupPad = new THREE.Mesh(
        new THREE.TorusGeometry(0.056, 0.014, 8, 16),
        hpPadMat
      );
      cupPad.rotation.y = Math.PI / 2;
      cupPad.position.set(side * 0.145, 0.195, 0.005);
      headPivot.add(cupPad);

      const cupRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.044, 0.008, 8, 16),
        goldMat
      );
      cupRing.rotation.y = Math.PI / 2;
      cupRing.position.set(side * 0.19, 0.195, 0.005);
      headPivot.add(cupRing);
    }
  }

  // ==================== الذراعان (كتف + كوع) ====================
  function buildArm(side) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * (isAsmaa ? 0.22 : 0.24), 0.43, 0);
    torso.add(shoulder);

    const shoulderCap = new THREE.Mesh(
      new THREE.SphereGeometry(isAsmaaRibbon ? 0.072 : 0.056, 12, 10),
      outfitMat
    );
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
  badgeSprite.scale.set(isAsmaa ? 1.72 : 1.44, 0.36, 1);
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

  // أيقونة مؤشر التحدث بالميكروفون بجانب لوحة الاسم
  const speakCanvas = document.createElement('canvas');
  speakCanvas.width = 96;
  speakCanvas.height = 96;
  const speakCtx = speakCanvas.getContext('2d');
  if (speakCtx) {
    speakCtx.clearRect(0, 0, 96, 96);
    // دائرة خلفية خضراء واضحة بحافة كريمية
    speakCtx.beginPath();
    speakCtx.arc(48, 48, 40, 0, Math.PI * 2);
    speakCtx.fillStyle = '#1a5c44';
    speakCtx.fill();
    speakCtx.lineWidth = 6;
    speakCtx.strokeStyle = '#fbf8f2';
    speakCtx.stroke();

    // رسم أيقونة الميكروفون بالأبيض
    speakCtx.fillStyle = '#fbf8f2';
    speakCtx.strokeStyle = '#fbf8f2';
    speakCtx.lineWidth = 5;
    speakCtx.lineCap = 'round';
    speakCtx.beginPath();
    speakCtx.roundRect(38, 22, 20, 31, 10);
    speakCtx.fill();

    // قوس الحامل
    speakCtx.beginPath();
    speakCtx.arc(48, 44, 17, 0.15 * Math.PI, 0.85 * Math.PI);
    speakCtx.stroke();

    // قاعدة الميكروفون
    speakCtx.beginPath();
    speakCtx.moveTo(48, 61);
    speakCtx.lineTo(48, 72);
    speakCtx.moveTo(36, 72);
    speakCtx.lineTo(60, 72);
    speakCtx.stroke();

    // موجات صوتية جانبية
    speakCtx.lineWidth = 4;
    speakCtx.beginPath();
    speakCtx.arc(48, 44, 26, -0.3 * Math.PI, 0.3 * Math.PI);
    speakCtx.stroke();
    speakCtx.beginPath();
    speakCtx.arc(48, 44, 26, 0.7 * Math.PI, 1.3 * Math.PI);
    speakCtx.stroke();
  }
  const speakTex = new THREE.CanvasTexture(speakCanvas);
  speakTex.colorSpace = THREE.SRGBColorSpace;
  const speakingSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: speakTex, transparent: true, depthTest: false })
  );
  speakingSprite.position.set(isAsmaa ? -1.04 : -0.88, 2.08, 0);
  speakingSprite.scale.set(0.36, 0.36, 1);
  speakingSprite.visible = false;
  root.add(speakingSprite);

  // ==================== محرك حركات الأفاتار السلسة ====================
  let pose = 'idle'; // 'idle' | 'walk' | 'sit' | 'sitGround' | 'wave' | 'jump' | 'danceSolo' | 'danceDuo' | 'danceGroup'
  let torchEnabled = Boolean(withTorch);
  let torchPower = 'strong'; // 'strong' | 'calm'
  let lookTargetWorld = null;
  let animTime = 0;
  let jumpElapsed = 0;
  let jumpSeq = 0;
  let isSpeaking = false;
  let seatTargetHeight = 0.5;
  let currentHipY = STAND_HIP_Y;
  let djBpm = 118;
  let djIsPlaying = true;
  const JUMP_DURATION = 0.85;

  function setPose(nextPose, meta = {}) {
    if (nextPose === 'jump' && (pose !== 'jump' || meta.forceRestart)) {
      jumpElapsed = 0;
      jumpSeq += 1;
    }
    pose = nextPose;
    if (typeof meta.seatY === 'number') {
      seatTargetHeight = meta.seatY;
    }
    if (typeof meta.bpm === 'number' && meta.bpm > 0) {
      djBpm = meta.bpm;
    }
    if (typeof meta.isPlaying === 'boolean') {
      djIsPlaying = meta.isPlaying;
    }
  }

  function setDjMood({ bpm, isPlaying } = {}) {
    if (typeof bpm === 'number' && bpm > 0) djBpm = bpm;
    if (typeof isPlaying === 'boolean') djIsPlaying = isPlaying;
  }

  function setSpeaking(active) {
    isSpeaking = Boolean(active);
    speakingSprite.visible = isSpeaking;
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

  function update(dt, moveSpeed = 0, syncBeatSec = null) {
    animTime += dt;
    const danceClock = typeof syncBeatSec === 'number' ? syncBeatSec : animTime;

    if (bubbleTimer > 0) {
      bubbleTimer -= dt;
      if (bubbleTimer <= 0) bubbleSprite.visible = false;
    }

    if (isSpeaking) {
      const pulse = 1 + Math.sin(animTime * 11) * 0.14;
      speakingSprite.scale.set(0.36 * pulse, 0.36 * pulse, 1);
      speakingSprite.visible = true;
    } else if (speakingSprite.visible) {
      speakingSprite.visible = false;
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

    // تحديد الوضعية التلقائية
    const activePose =
      pose === 'sit'
        ? 'sit'
        : pose === 'sitGround'
          ? 'sitGround'
          : pose === 'jump'
            ? 'jump'
            : pose === 'danceSolo'
              ? 'danceSolo'
              : pose === 'danceDuo'
                ? 'danceDuo'
                : pose === 'danceGroup'
                  ? 'danceGroup'
                  : pose === 'wave'
                    ? 'wave'
                    : moveSpeed > 0.12
                      ? 'walk'
                      : 'idle';

    // معامل التنفس
    const breath = Math.sin(animTime * 2.1);

    // إعادة دوران الحوض للوضع الطبيعي في معظم الحالات
    if (activePose !== 'danceSolo' && activePose !== 'danceDuo' && activePose !== 'danceGroup') {
      dampAngle(pelvis, 'y', 0, 10, dt);
      dampAngle(pelvis, 'z', 0, 10, dt);
      pelvis.position.x = THREE.MathUtils.damp(pelvis.position.x, 0, 10, dt);
    }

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

    if (activePose === 'sitGround') {
      // جلوس مريح على الأرض في نفس المكان
      currentHipY = THREE.MathUtils.damp(currentHipY, 0.22, 9, dt);
      pelvis.position.y = currentHipY;

      dampAngle(rightLeg.hip, 'x', -1.42, 9, dt);
      dampAngle(leftLeg.hip, 'x', -1.42, 9, dt);
      dampAngle(rightLeg.hip, 'z', -0.26, 9, dt);
      dampAngle(leftLeg.hip, 'z', 0.26, 9, dt);
      dampAngle(rightLeg.knee, 'x', 0.55, 9, dt);
      dampAngle(leftLeg.knee, 'x', 0.55, 9, dt);

      dampAngle(torso, 'x', 0.06 + breath * 0.018, 8, dt);
      dampAngle(torso, 'y', 0, 8, dt);
      dampAngle(headPivot, 'x', -0.02 + breath * 0.02, 6, dt);
      dampAngle(headPivot, 'y', Math.sin(animTime * 0.7) * 0.06, 5, dt);

      if (torchEnabled) {
        dampAngle(rightArm.shoulder, 'x', -0.92, 8, dt);
        dampAngle(rightArm.elbow, 'x', -0.52, 8, dt);
      } else {
        dampAngle(rightArm.shoulder, 'x', -0.52, 8, dt);
        dampAngle(rightArm.elbow, 'x', -0.68, 8, dt);
      }
      dampAngle(leftArm.shoulder, 'x', -0.52, 8, dt);
      dampAngle(leftArm.elbow, 'x', -0.68, 8, dt);
      dampAngle(rightArm.shoulder, 'z', -0.14, 8, dt);
      dampAngle(leftArm.shoulder, 'z', 0.14, 8, dt);

      if (royalSkirt) {
        royalSkirt.scale.y = THREE.MathUtils.damp(royalSkirt.scale.y, 0.36, 9, dt);
        royalSkirt.position.y = THREE.MathUtils.damp(royalSkirt.position.y, -0.04, 9, dt);
      }
      return;
    }

    if (royalSkirt) {
      royalSkirt.scale.y = THREE.MathUtils.damp(royalSkirt.scale.y, 1.0, 10, dt);
      royalSkirt.position.y = THREE.MathUtils.damp(royalSkirt.position.y, baseSkirtY, 10, dt);
    }

    if (activePose === 'jump') {
      jumpElapsed += dt;
      const t = Math.min(1, jumpElapsed / JUMP_DURATION);
      // منحنى قفزة سلسة: نزول بسيط قبل القفز ثم ارتفاع عالٍ ثم هبوط مرن
      let jumpLift = 0;
      let kneeBend = 0.05;
      let armRaise = 0;
      if (t < 0.14) {
        const p = t / 0.14;
        jumpLift = -0.11 * Math.sin(p * Math.PI * 0.5);
        kneeBend = 0.55 * p;
        armRaise = -0.45 * p;
      } else if (t < 0.84) {
        const p = (t - 0.14) / 0.7;
        jumpLift = Math.sin(p * Math.PI) * 0.88;
        kneeBend = 0.45 * Math.sin(p * Math.PI);
        armRaise = 2.65 * Math.sin(p * Math.PI);
      } else {
        const p = (t - 0.84) / 0.16;
        jumpLift = -0.08 * Math.sin(p * Math.PI);
        kneeBend = 0.38 * Math.sin(p * Math.PI);
        armRaise = 0.15 * (1 - p);
      }

      currentHipY = STAND_HIP_Y + jumpLift;
      pelvis.position.y = currentHipY;

      dampAngle(rightLeg.hip, 'x', -kneeBend * 0.65, 18, dt);
      dampAngle(leftLeg.hip, 'x', -kneeBend * 0.65, 18, dt);
      dampAngle(rightLeg.knee, 'x', kneeBend, 18, dt);
      dampAngle(leftLeg.knee, 'x', kneeBend, 18, dt);
      dampAngle(torso, 'x', t < 0.14 ? 0.14 : -0.08 * Math.sin(t * Math.PI), 14, dt);
      dampAngle(headPivot, 'x', -0.08 * Math.sin(t * Math.PI), 14, dt);

      dampAngle(leftArm.shoulder, 'z', 0.15 + armRaise * 0.82, 16, dt);
      dampAngle(leftArm.shoulder, 'x', -armRaise * 0.25, 16, dt);
      dampAngle(leftArm.elbow, 'x', -0.25, 14, dt);
      if (torchEnabled) {
        dampAngle(rightArm.shoulder, 'x', -0.95 - armRaise * 0.12, 14, dt);
        dampAngle(rightArm.elbow, 'x', -0.45, 14, dt);
      } else {
        dampAngle(rightArm.shoulder, 'z', -0.15 - armRaise * 0.82, 16, dt);
        dampAngle(rightArm.shoulder, 'x', -armRaise * 0.25, 16, dt);
        dampAngle(rightArm.elbow, 'x', -0.25, 14, dt);
      }

      if (t >= 1) {
        pose = 'idle';
        jumpElapsed = 0;
      }
      return;
    }

    if (activePose === 'danceSolo' || activePose === 'danceDuo' || activePose === 'danceGroup') {
      const freq = activePose === 'danceDuo' ? 4.8 : activePose === 'danceGroup' ? 6.6 : 7.8;
      const p = danceClock * freq;
      const sway = Math.sin(p);
      const bounce = Math.abs(Math.sin(p));

      if (activePose === 'danceSolo') {
        // رقصة فردية حيوية: نطّات إيقاعية + حركة ذراعين متناوبة + دوران جذع
        currentHipY = THREE.MathUtils.damp(currentHipY, STAND_HIP_Y - 0.05 + bounce * 0.12, 14, dt);
        pelvis.position.y = currentHipY;
        pelvis.position.x = THREE.MathUtils.damp(pelvis.position.x, sway * 0.11, 10, dt);
        dampAngle(pelvis, 'y', sway * 0.28, 10, dt);
        dampAngle(pelvis, 'z', sway * 0.1, 10, dt);

        dampAngle(torso, 'y', -sway * 0.34, 12, dt);
        dampAngle(torso, 'x', 0.04 + bounce * 0.06, 12, dt);
        dampAngle(headPivot, 'y', sway * 0.16, 10, dt);
        dampAngle(headPivot, 'x', Math.sin(p * 2) * 0.09, 12, dt);

        dampAngle(rightLeg.hip, 'x', Math.max(0, sway) * 0.38, 14, dt);
        dampAngle(leftLeg.hip, 'x', Math.max(0, -sway) * 0.38, 14, dt);
        dampAngle(rightLeg.knee, 'x', 0.18 + bounce * 0.28, 14, dt);
        dampAngle(leftLeg.knee, 'x', 0.18 + (1 - bounce) * 0.22, 14, dt);
        dampAngle(rightLeg.hip, 'z', -0.06, 10, dt);
        dampAngle(leftLeg.hip, 'z', 0.06, 10, dt);

        dampAngle(leftArm.shoulder, 'z', 1.15 + Math.sin(p) * 1.15, 14, dt);
        dampAngle(leftArm.shoulder, 'x', -0.4 + Math.cos(p) * 0.45, 14, dt);
        dampAngle(leftArm.elbow, 'x', -0.55 - Math.abs(Math.sin(p)) * 0.55, 14, dt);
        if (torchEnabled) {
          dampAngle(rightArm.shoulder, 'x', -1.05 + Math.sin(p) * 0.2, 12, dt);
          dampAngle(rightArm.elbow, 'x', -0.45, 12, dt);
        } else {
          dampAngle(rightArm.shoulder, 'z', -1.15 + Math.sin(p) * 1.15, 14, dt);
          dampAngle(rightArm.shoulder, 'x', -0.4 - Math.cos(p) * 0.45, 14, dt);
          dampAngle(rightArm.elbow, 'x', -0.55 - Math.abs(Math.cos(p)) * 0.55, 14, dt);
        }
      } else if (activePose === 'danceDuo') {
        // رقصة ثنائية ناعمة متزامنة: تمايل جانبي رومانسي وأذرع مرفوعة للتشابك
        currentHipY = THREE.MathUtils.damp(currentHipY, STAND_HIP_Y - 0.02 + bounce * 0.055, 10, dt);
        pelvis.position.y = currentHipY;
        pelvis.position.x = THREE.MathUtils.damp(pelvis.position.x, sway * 0.14, 9, dt);
        dampAngle(pelvis, 'y', sway * 0.2, 9, dt);
        dampAngle(pelvis, 'z', -sway * 0.05, 9, dt);

        dampAngle(torso, 'y', sway * 0.18, 9, dt);
        dampAngle(torso, 'x', -0.02 + bounce * 0.03, 9, dt);
        dampAngle(headPivot, 'y', -sway * 0.12, 8, dt);
        dampAngle(headPivot, 'x', -0.03, 8, dt);

        dampAngle(rightLeg.hip, 'x', -sway * 0.16, 10, dt);
        dampAngle(leftLeg.hip, 'x', sway * 0.16, 10, dt);
        dampAngle(rightLeg.knee, 'x', 0.1 + bounce * 0.15, 10, dt);
        dampAngle(leftLeg.knee, 'x', 0.1 + bounce * 0.15, 10, dt);
        dampAngle(rightLeg.hip, 'z', -0.08 + sway * 0.05, 10, dt);
        dampAngle(leftLeg.hip, 'z', 0.08 + sway * 0.05, 10, dt);

        dampAngle(leftArm.shoulder, 'x', -1.05 + Math.sin(p) * 0.14, 10, dt);
        dampAngle(leftArm.shoulder, 'z', 0.65 + Math.cos(p) * 0.18, 10, dt);
        dampAngle(leftArm.elbow, 'x', -0.62, 10, dt);
        if (torchEnabled) {
          dampAngle(rightArm.shoulder, 'x', -1.05, 10, dt);
          dampAngle(rightArm.elbow, 'x', -0.45, 10, dt);
        } else {
          dampAngle(rightArm.shoulder, 'x', -1.05 - Math.sin(p) * 0.14, 10, dt);
          dampAngle(rightArm.shoulder, 'z', -0.65 + Math.cos(p) * 0.18, 10, dt);
          dampAngle(rightArm.elbow, 'x', -0.62, 10, dt);
        }
      } else {
        // رقصة جماعية احتفالية متزامنة مع كل القاعة (Arms high + synchronized hop)
        currentHipY = THREE.MathUtils.damp(currentHipY, STAND_HIP_Y - 0.04 + bounce * 0.14, 14, dt);
        pelvis.position.y = currentHipY;
        pelvis.position.x = THREE.MathUtils.damp(pelvis.position.x, sway * 0.13, 11, dt);
        dampAngle(pelvis, 'y', sway * 0.24, 11, dt);
        dampAngle(pelvis, 'z', sway * 0.08, 11, dt);

        dampAngle(torso, 'x', -0.04 + bounce * 0.08, 12, dt);
        dampAngle(torso, 'y', -sway * 0.26, 12, dt);
        dampAngle(headPivot, 'x', Math.sin(p * 2) * 0.08, 12, dt);
        dampAngle(headPivot, 'y', sway * 0.12, 10, dt);

        dampAngle(rightLeg.hip, 'x', sway * 0.22, 14, dt);
        dampAngle(leftLeg.hip, 'x', -sway * 0.22, 14, dt);
        dampAngle(rightLeg.knee, 'x', 0.12 + bounce * 0.26, 14, dt);
        dampAngle(leftLeg.knee, 'x', 0.12 + bounce * 0.26, 14, dt);
        dampAngle(rightLeg.hip, 'z', -0.09, 10, dt);
        dampAngle(leftLeg.hip, 'z', 0.09, 10, dt);

        const clapPump = Math.sin(p * 2) * 0.28;
        dampAngle(leftArm.shoulder, 'z', 2.48 + sway * 0.26, 14, dt);
        dampAngle(leftArm.shoulder, 'x', -0.22 + clapPump * 0.4, 14, dt);
        dampAngle(leftArm.elbow, 'z', -0.35 + clapPump * 0.35, 14, dt);
        if (torchEnabled) {
          dampAngle(rightArm.shoulder, 'x', -1.25 + clapPump * 0.2, 12, dt);
          dampAngle(rightArm.elbow, 'x', -0.32, 12, dt);
        } else {
          dampAngle(rightArm.shoulder, 'z', -2.48 + sway * 0.26, 14, dt);
          dampAngle(rightArm.shoulder, 'x', -0.22 + clapPump * 0.4, 14, dt);
          dampAngle(rightArm.elbow, 'z', 0.35 - clapPump * 0.35, 14, dt);
        }
      }
      return;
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

    if (activePose === 'dj') {
      const bpmHz = Math.max(0.8, Math.min(2.8, djBpm / 60));
      const beatPhase = danceClock * bpmHz * Math.PI * 2;
      const energy = djIsPlaying ? 1.0 : 0.22;
      const bob = Math.abs(Math.sin(beatPhase * 0.5)) * 0.045 * energy;
      const sway = Math.sin(beatPhase * 0.25) * energy;

      currentHipY = THREE.MathUtils.damp(currentHipY, STAND_HIP_Y - 0.015 + bob * 0.65, 12, dt);
      pelvis.position.y = currentHipY;
      pelvis.position.x = THREE.MathUtils.damp(pelvis.position.x, sway * 0.035, 8, dt);
      dampAngle(pelvis, 'y', sway * 0.08, 7, dt);
      dampAngle(pelvis, 'z', sway * 0.025, 7, dt);

      dampAngle(rightLeg.hip, 'x', 0.02, 10, dt);
      dampAngle(leftLeg.hip, 'x', 0.02, 10, dt);
      dampAngle(rightLeg.knee, 'x', 0.05 + bob * 1.4, 10, dt);
      dampAngle(leftLeg.knee, 'x', 0.05 + bob * 1.4, 10, dt);
      dampAngle(rightLeg.hip, 'z', -0.05, 10, dt);
      dampAngle(leftLeg.hip, 'z', 0.05, 10, dt);

      // حركة الجذع والرأس على الإيقاع
      dampAngle(torso, 'x', 0.08 + bob * 0.85, 10, dt);
      dampAngle(torso, 'y', -sway * 0.14, 8, dt);
      dampAngle(headPivot, 'x', 0.06 + Math.sin(beatPhase) * 0.12 * energy, 14, dt);
      dampAngle(headPivot, 'y', Math.sin(beatPhase * 0.5) * 0.16 * energy, 8, dt);
      dampAngle(headPivot, 'z', sway * 0.08, 8, dt);

      // حركة الذراعين فوق أسطوانات الفينيل والخلاط المركزي
      const scratchL = Math.sin(beatPhase * 1.0) * 0.22 * energy;
      const mixR = Math.cos(beatPhase * 0.75) * 0.24 * energy;
      const liftL = djIsPlaying ? Math.max(0, Math.sin(beatPhase * 0.25)) * 0.18 : 0;

      dampAngle(leftArm.shoulder, 'x', -1.04 + scratchL * 0.65 - liftL, 12, dt);
      dampAngle(leftArm.shoulder, 'z', 0.24 + Math.cos(beatPhase * 0.5) * 0.18 * energy, 10, dt);
      dampAngle(leftArm.elbow, 'x', -0.44 + scratchL * 0.5, 12, dt);
      dampAngle(leftArm.elbow, 'z', 0.16, 10, dt);

      dampAngle(rightArm.shoulder, 'x', -1.02 + mixR * 0.62, 12, dt);
      dampAngle(rightArm.shoulder, 'z', -0.22 - Math.sin(beatPhase * 0.5) * 0.2 * energy, 10, dt);
      dampAngle(rightArm.elbow, 'x', -0.48 + mixR * 0.45, 12, dt);
      dampAngle(rightArm.elbow, 'z', -0.14, 10, dt);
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
    speakTex.dispose();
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
    setDjMood,
    getPose: () => pose,
    getJumpSeq: () => jumpSeq,
    setSpeaking,
    isSpeaking: () => isSpeaking,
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
