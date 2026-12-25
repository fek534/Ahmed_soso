/**
 * عالم أسماء — رحلة الـ 19
 * js/controls.js — تحكم شخص ثالث ناعم (Smooth Lerp) للموبايل والكمبيوتر + تصادم AABB
 * يدعم: Virtual Joystick، سحب باللمس/الماوس لتدوير الكاميرا، WASD/الأسهم، Q/E، Space/E للتفاعل
 */

import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';

const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _moveVec = new THREE.Vector3();
const _desiredCamPos = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();

export function createPlayerControls(options = {}) {
  const {
    camera,
    domElement,
    joystickZone,
    joystickKnob,
    onInteract,
    onToggleTorch,
    onWave,
    onStandUp,
  } = options;

  let enabled = false;
  let yaw = 0; // 0 ينظر نحو -Z (باتجاه قوس الأبواب السبعة)
  let pitch = 0.24; // ميل خفيف من الأعلى لإبراز البهو والشخصية
  const camDistance = 5.9;
  const moveSpeed = 4.6;
  const playerRadius = 0.42;

  // حالة مفاتيح الكيبورد
  const keys = Object.create(null);

  // حالة جويستيك الموبايل الافتراضي
  let joyActive = false;
  let joyPointerId = null;
  let joyOriginX = 0;
  let joyOriginY = 0;
  let joyX = 0; // -1..1
  let joyY = 0; // -1..1
  const joyMaxRadius = 44;

  // حالة سحب الكاميرا بالماوس أو اللمس
  let orbitActive = false;
  let orbitPointerId = null;
  let lastOrbitX = 0;
  let lastOrbitY = 0;

  let nearestInteractable = null;

  function clearKeys() {
    for (const k of Object.keys(keys)) keys[k] = false;
    joyActive = false;
    joyX = 0;
    joyY = 0;
    if (joystickKnob) joystickKnob.style.transform = 'translate(0px, 0px)';
  }

  function onKeyDown(e) {
    if (!enabled) return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    keys[e.code] = true;

    if (e.code === 'KeyE' || e.code === 'Space') {
      if (nearestInteractable) {
        e.preventDefault();
        onInteract?.(nearestInteractable);
      }
    } else if (e.code === 'KeyT') {
      onToggleTorch?.();
    } else if (e.code === 'KeyF') {
      onWave?.();
    }
  }

  function onKeyUp(e) {
    keys[e.code] = false;
  }

  function onWindowBlur() {
    clearKeys();
  }

  // ==================== جويستيك الموبايل ====================
  function updateJoyKnob(dx, dy) {
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(joyMaxRadius, dist);
    const angle = Math.atan2(dy, dx);
    const kx = dist > 0.01 ? Math.cos(angle) * clamped : 0;
    const ky = dist > 0.01 ? Math.sin(angle) * clamped : 0;
    joyX = kx / joyMaxRadius;
    joyY = ky / joyMaxRadius;
    if (joystickKnob) {
      joystickKnob.style.transform = `translate(${kx.toFixed(1)}px, ${ky.toFixed(1)}px)`;
    }
  }

  function onJoyPointerDown(e) {
    if (!enabled) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = joystickZone.getBoundingClientRect();
    joyActive = true;
    joyPointerId = e.pointerId;
    joyOriginX = rect.left + rect.width / 2;
    joyOriginY = rect.top + rect.height / 2;
    joystickZone.setPointerCapture?.(e.pointerId);
    updateJoyKnob(e.clientX - joyOriginX, e.clientY - joyOriginY);
  }

  function onJoyPointerMove(e) {
    if (!joyActive || e.pointerId !== joyPointerId) return;
    e.preventDefault();
    updateJoyKnob(e.clientX - joyOriginX, e.clientY - joyOriginY);
  }

  function onJoyPointerEnd(e) {
    if (!joyActive || e.pointerId !== joyPointerId) return;
    joyActive = false;
    joyPointerId = null;
    joyX = 0;
    joyY = 0;
    if (joystickKnob) joystickKnob.style.transform = 'translate(0px, 0px)';
  }

  // ==================== سحب الكاميرا بالماوس أو اللمس ====================
  function onCanvasPointerDown(e) {
    if (!enabled) return;
    orbitActive = true;
    orbitPointerId = e.pointerId;
    lastOrbitX = e.clientX;
    lastOrbitY = e.clientY;
    domElement.setPointerCapture?.(e.pointerId);
  }

  function onCanvasPointerMove(e) {
    if (!orbitActive || e.pointerId !== orbitPointerId) return;
    const dx = e.clientX - lastOrbitX;
    const dy = e.clientY - lastOrbitY;
    lastOrbitX = e.clientX;
    lastOrbitY = e.clientY;

    yaw -= dx * 0.0055;
    pitch = THREE.MathUtils.clamp(pitch + dy * 0.004, 0.08, 0.62);
  }

  function onCanvasPointerEnd(e) {
    if (e.pointerId !== orbitPointerId) return;
    orbitActive = false;
    orbitPointerId = null;
  }

  // ربط الأحداث
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onWindowBlur);

  if (joystickZone) {
    joystickZone.addEventListener('pointerdown', onJoyPointerDown);
    joystickZone.addEventListener('pointermove', onJoyPointerMove);
    joystickZone.addEventListener('pointerup', onJoyPointerEnd);
    joystickZone.addEventListener('pointercancel', onJoyPointerEnd);
  }

  if (domElement) {
    domElement.addEventListener('pointerdown', onCanvasPointerDown);
    domElement.addEventListener('pointermove', onCanvasPointerMove);
    domElement.addEventListener('pointerup', onCanvasPointerEnd);
    domElement.addEventListener('pointercancel', onCanvasPointerEnd);
  }

  /**
   * حل التصادم AABB مع الأعمدة والمقاعد وحدود البهو الدائرية
   */
  function resolveCollisions(pos, colliders, bounds) {
    for (const box of colliders) {
      const closestX = Math.max(box.minX, Math.min(pos.x, box.maxX));
      const closestZ = Math.max(box.minZ, Math.min(pos.z, box.maxZ));
      const dx = pos.x - closestX;
      const dz = pos.z - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < playerRadius * playerRadius) {
        const dist = Math.sqrt(distSq);
        if (dist > 0.0001) {
          const push = playerRadius - dist;
          pos.x += (dx / dist) * push;
          pos.z += (dz / dist) * push;
        } else {
          pos.z = box.maxZ + playerRadius;
        }
      }
    }

    // حدود الغرفة المستطيلة (غرفة الزائر / غرف الأصحاب) أو القاعة الدائرية (البهو)
    if (bounds?.rect) {
      pos.x = THREE.MathUtils.clamp(pos.x, bounds.rect.minX, bounds.rect.maxX);
      pos.z = THREE.MathUtils.clamp(pos.z, bounds.rect.minZ, bounds.rect.maxZ);
    } else if (bounds) {
      const cz = bounds.centerZ || 0;
      const dx = pos.x;
      const dz = pos.z - cz;
      const dist = Math.hypot(dx, dz);
      const maxR = bounds.maxRadius || 13.5;
      if (dist > maxR) {
        const scale = maxR / dist;
        pos.x = dx * scale;
        pos.z = cz + dz * scale;
      }
      if (typeof bounds.maxZ === 'number' && pos.z > bounds.maxZ) {
        pos.z = bounds.maxZ;
      }
    }
  }

  /**
   * تحديث الحركة والكاميرا وأقرب عنصر قابل للتفاعل في كل إطار
   */
  function update(dt, playerObj, avatarCtrl, lobbyZone) {
    if (!enabled || !playerObj) {
      return { moveSpeed: 0, nearestInteractable: null };
    }

    // تدوير الكاميرا بـ Q / R أو Shift+الأسهم دون تعارض مع E التفاعل
    if (keys.KeyQ) yaw += 1.9 * dt;
    if (keys.KeyR) yaw -= 1.9 * dt;

    let inputRight = joyX;
    let inputForward = -joyY; // للأعلى على الجويستيك = للأمام

    if (keys.KeyW || keys.ArrowUp) inputForward += 1;
    if (keys.KeyS || keys.ArrowDown) inputForward -= 1;
    if (keys.KeyD || keys.ArrowRight) inputRight += 1;
    if (keys.KeyA || keys.ArrowLeft) inputRight -= 1;

    const inputLen = Math.hypot(inputRight, inputForward);
    let currentSpeed = 0;

    if (inputLen > 0.08) {
      // إذا كان اللاعب جالساً أو يرقص وحاول التحرك يرجع للوقوف/المشي تلقائياً
      const curPose = avatarCtrl?.getPose?.();
      if (curPose === 'sit') {
        onStandUp?.();
      } else if (
        curPose === 'wave' ||
        curPose === 'sitGround' ||
        curPose === 'danceSolo' ||
        curPose === 'danceDuo' ||
        curPose === 'danceGroup'
      ) {
        avatarCtrl.setPose('idle');
      }

      const normF = inputForward / Math.max(1, inputLen);
      const normR = inputRight / Math.max(1, inputLen);

      _forward.set(-Math.sin(yaw), 0, -Math.cos(yaw));
      _right.set(Math.cos(yaw), 0, -Math.sin(yaw));

      _moveVec
        .set(0, 0, 0)
        .addScaledVector(_forward, normF)
        .addScaledVector(_right, normR);

      if (_moveVec.lengthSq() > 0.001) {
        _moveVec.normalize();
        const speedMag = Math.min(1, inputLen) * moveSpeed;
        playerObj.position.x += _moveVec.x * speedMag * dt;
        playerObj.position.z += _moveVec.z * speedMag * dt;
        currentSpeed = speedMag;

        // تدوير الشخصية بسلاسة باتجاه المشي
        const targetFacing = Math.atan2(_moveVec.x, _moveVec.z);
        let diff = targetFacing - playerObj.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        playerObj.rotation.y += diff * (1 - Math.exp(-10 * dt));
      }
    }

    // تطبيق التصادم فقط أثناء عدم الجلوس على المقعد
    if (lobbyZone && avatarCtrl?.getPose?.() !== 'sit') {
      resolveCollisions(playerObj.position, lobbyZone.colliders, lobbyZone.getBounds());
    }

    // حساب موضع كاميرا الشخص الثالث بدون اختراق الجدران
    const horizDist = Math.cos(pitch) * camDistance;
    const vertDist = Math.sin(pitch) * camDistance;

    _desiredCamPos.set(
      playerObj.position.x + Math.sin(yaw) * horizDist,
      Math.max(1.35, playerObj.position.y + 1.85 + vertDist),
      playerObj.position.z + Math.cos(yaw) * horizDist
    );

    // منع خروج الكاميرا خارج جدران الغرفة أو البهو
    if (lobbyZone) {
      const b = lobbyZone.getBounds();
      if (b?.wallClampRect) {
        _desiredCamPos.x = THREE.MathUtils.clamp(_desiredCamPos.x, b.wallClampRect.minX, b.wallClampRect.maxX);
        _desiredCamPos.z = THREE.MathUtils.clamp(_desiredCamPos.z, b.wallClampRect.minZ, b.wallClampRect.maxZ);
      } else {
        const cz = b.centerZ || 0;
        const cdx = _desiredCamPos.x;
        const cdz = _desiredCamPos.z - cz;
        const cd = Math.hypot(cdx, cdz);
        const wallR = b.wallClampRadius || 14.2;
        if (cd > wallR) {
          const s = wallR / cd;
          _desiredCamPos.x = cdx * s;
          _desiredCamPos.z = cz + cdz * s;
        }
      }
    }

    const camLambda = 8.5;
    camera.position.x = THREE.MathUtils.damp(camera.position.x, _desiredCamPos.x, camLambda, dt);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, _desiredCamPos.y, camLambda, dt);
    camera.position.z = THREE.MathUtils.damp(camera.position.z, _desiredCamPos.z, camLambda, dt);

    _lookTarget.set(playerObj.position.x, playerObj.position.y + 1.48, playerObj.position.z);
    camera.lookAt(_lookTarget);

    // البحث عن أقرب باب أو مقعد للتفاعل السياقي
    nearestInteractable = null;
    if (lobbyZone) {
      let bestDist = Infinity;
      for (const item of lobbyZone.interactables) {
        const d = Math.hypot(
          playerObj.position.x - item.position.x,
          playerObj.position.z - item.position.z
        );
        if (d <= item.radius && d < bestDist) {
          bestDist = d;
          nearestInteractable = item;
        }
      }
    }

    return { moveSpeed: currentSpeed, nearestInteractable };
  }

  function setEnabled(next) {
    enabled = Boolean(next);
    if (!enabled) clearKeys();
  }

  function dispose() {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onWindowBlur);

    if (joystickZone) {
      joystickZone.removeEventListener('pointerdown', onJoyPointerDown);
      joystickZone.removeEventListener('pointermove', onJoyPointerMove);
      joystickZone.removeEventListener('pointerup', onJoyPointerEnd);
      joystickZone.removeEventListener('pointercancel', onJoyPointerEnd);
    }

    if (domElement) {
      domElement.removeEventListener('pointerdown', onCanvasPointerDown);
      domElement.removeEventListener('pointermove', onCanvasPointerMove);
      domElement.removeEventListener('pointerup', onCanvasPointerEnd);
      domElement.removeEventListener('pointercancel', onCanvasPointerEnd);
    }
  }

  return {
    setEnabled,
    setYaw: (val) => { yaw = val; },
    getNearestInteractable: () => nearestInteractable,
    update,
    dispose,
  };
}
