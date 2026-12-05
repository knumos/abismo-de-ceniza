(function () {
  'use strict';
  window.Abismo = window.Abismo || {};

  const keys = {};
  const moveVec = new THREE.Vector3(0, 0, 0);
  const aimVec = new THREE.Vector3(0, 0, 1);

  let hasMouseAim = false;
  let mouseDownAttack = false;
  let activeDevice = 'Teclado + Ratón';
  let onDeviceChange = null;

  const raycaster = new THREE.Raycaster();
  const aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.8);
  const pointerNDC = new THREE.Vector2();
  const intersectPt = new THREE.Vector3();

  // One movement stick. Aim is automatic on touch.
  const joyMove = { id: null, active: false, vec: { x: 0, y: 0 }, el: null, knob: null };
  let touchAttackHeld = false;

  // Gamepad previous buttons for rising edge
  let prevPadBtns = [];

  // Action callbacks wired from main/combat
  let callbacks = {
    onAttack: () => {},
    onDash: () => {},
    onJump: () => {},
    onSkill: () => {},
    onSacrifice: () => {},
    onInteract: () => {},
    onBack: () => {},
    onSalvage: () => {},
    onPotion: () => {},
    onPatron: () => {},
    onScroll: () => {},
    onPet: () => {}
  };

  function setDevice(name) {
    if (activeDevice === name) return;
    activeDevice = name;
    const badge = document.getElementById('input-device-badge');
    if (badge) badge.textContent = name;
    if (onDeviceChange) onDeviceChange(name);
  }

  function updateTouchKnob(joy, clientX, clientY) {
    const rect = joy.el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const maxR = rect.width * 0.4;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR && dist > 0) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    joy.knob.style.transform = `translate(${dx}px, ${dy}px)`;
    const nx = dx / maxR;
    const ny = dy / maxR;
    joy.vec.x = Math.abs(nx) < 0.12 ? 0 : nx;
    joy.vec.y = Math.abs(ny) < 0.12 ? 0 : ny;
    joy.mag = Math.min(1, dist / maxR);
  }

  function resetJoy(joy) {
    joy.id = null;
    joy.active = false;
    joy.vec.x = 0;
    joy.vec.y = 0;
    joy.mag = 0;
    if (joy.knob) joy.knob.style.transform = 'translate(0px, 0px)';
  }

  function bindJoystick(joy, elId, knobId) {
    joy.el = document.getElementById(elId);
    joy.knob = document.getElementById(knobId);
    if (!joy.el) return;

    joy.el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      document.body.classList.add('has-touch');
      setDevice('Táctil');
      joy.id = e.pointerId;
      joy.active = true;
      try { joy.el.setPointerCapture(e.pointerId); } catch (err) {}
      updateTouchKnob(joy, e.clientX, e.clientY);
    });

    joy.el.addEventListener('pointermove', (e) => {
      if (!joy.active || e.pointerId !== joy.id) return;
      e.preventDefault();
      updateTouchKnob(joy, e.clientX, e.clientY);
    });

    const endHandler = (e) => {
      if (e.pointerId !== joy.id) return;
      resetJoy(joy);
    };
    joy.el.addEventListener('pointerup', endHandler);
    joy.el.addEventListener('pointercancel', endHandler);
  }

  function initInput(cbs) {
    callbacks = { ...callbacks, ...(cbs || {}) };
    if (navigator.maxTouchPoints > 0) document.body.classList.add('has-touch');

    const canvas = document.getElementById('three-canvas');
    if (canvas) {
      canvas.addEventListener('contextmenu', (e) => e.preventDefault());

      canvas.addEventListener('pointermove', (e) => {
        if (e.pointerType === 'touch') return;
        const rect = canvas.getBoundingClientRect();
        pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        hasMouseAim = true;
        setDevice('Teclado + Ratón');
      });

      canvas.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'touch' || e.target !== canvas) return;
        const rect = canvas.getBoundingClientRect();
        pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        hasMouseAim = true;
        setDevice('Teclado + Ratón');
        if (e.button === 0) {
          mouseDownAttack = true;
          callbacks.onAttack();
        } else if (e.button === 2) {
          callbacks.onDash();
        }
      });

      window.addEventListener('pointerup', (e) => {
        if (e.button === 0) mouseDownAttack = false;
      });
    }

    // Touch detection. One stick only; the right cluster is action buttons.
    window.addEventListener('touchstart', () => {
      document.body.classList.add('has-touch');
      setDevice('Táctil');
    }, { once: true, passive: true });

    bindJoystick(joyMove, 'joy-move', 'joy-move-knob');

    const bindTouchBtn = (id, fn) => {
      const btn = document.getElementById(id);
      if (!btn) return;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        document.body.classList.add('has-touch');
        setDevice('Táctil');
        fn();
      });
    };
    const attackBtn = document.getElementById('touch-btn-attack');
    if (attackBtn) {
      attackBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        document.body.classList.add('has-touch');
        setDevice('Táctil');
        touchAttackHeld = true;
        try { attackBtn.setPointerCapture(e.pointerId); } catch (err) {}
        callbacks.onAttack();
      });
      const releaseAttack = (e) => {
        if (attackBtn.hasPointerCapture && attackBtn.hasPointerCapture(e.pointerId)) {
          try { attackBtn.releasePointerCapture(e.pointerId); } catch (err) {}
        }
        touchAttackHeld = false;
      };
      attackBtn.addEventListener('pointerup', releaseAttack);
      attackBtn.addEventListener('pointercancel', releaseAttack);
    }
    bindTouchBtn('touch-btn-dash', () => callbacks.onDash());
    bindTouchBtn('touch-btn-jump', () => callbacks.onJump());
    bindTouchBtn('touch-btn-skill', () => callbacks.onSkill());
    bindTouchBtn('touch-btn-sacrifice', () => callbacks.onSacrifice());
    bindTouchBtn('touch-btn-interact', () => callbacks.onInteract());

    // Keyboard
    window.addEventListener('keydown', (e) => {
      keys[e.code] = true;
      if (e.code === 'Escape') {
        callbacks.onBack();
        return;
      }
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (e.code === 'Space') {
        e.preventDefault();
        callbacks.onAttack();
      } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        callbacks.onDash();
      } else if (e.code === 'KeyJ') {
        callbacks.onJump();
      } else if (e.code === 'KeyQ') {
        callbacks.onSkill();
      } else if (e.code === 'KeyF') {
        callbacks.onSacrifice();
      } else if (e.code === 'KeyE') {
        callbacks.onInteract();
      } else if (e.code === 'KeyX') {
        callbacks.onSalvage();
      } else if (e.code === 'Digit1') {
        callbacks.onPotion(0);
      } else if (e.code === 'Digit2') {
        callbacks.onPotion(1);
      } else if (e.code === 'Digit3') {
        callbacks.onPotion(2);
      } else if (e.code === 'KeyR') {
        callbacks.onPatron();
      } else if (e.code === 'Digit4') {
        callbacks.onScroll();
      } else if (e.code === 'KeyV') {
        callbacks.onPet();
      }
    });

    window.addEventListener('keyup', (e) => {
      keys[e.code] = false;
    });
  }

  function pollGamepad(G) {
    if (!navigator.getGamepads) return { padMoveX: 0, padMoveZ: 0, padAimX: 0, padAimZ: 0, padFiring: false };
    const pads = navigator.getGamepads();
    let pad = null;
    for (let i = 0; i < pads.length; i++) {
      if (pads[i] && pads[i].connected) {
        pad = pads[i];
        break;
      }
    }
    if (!pad) return { padMoveX: 0, padMoveZ: 0, padAimX: 0, padAimZ: 0, padFiring: false };

    const deadzone = 0.16;
    const applyDZ = (v) => (Math.abs(v) < deadzone ? 0 : (v - Math.sign(v) * deadzone) / (1 - deadzone));

    const lx = applyDZ(pad.axes[0] || 0);
    const ly = applyDZ(pad.axes[1] || 0);
    const rx = applyDZ(pad.axes[2] || 0);
    const ry = applyDZ(pad.axes[3] || 0);

    const anyStick = Math.abs(lx) > 0 || Math.abs(ly) > 0 || Math.abs(rx) > 0 || Math.abs(ry) > 0;
    const btns = pad.buttons || [];
    const pressed = (idx) => !!(btns[idx] && (btns[idx].pressed || btns[idx].value > 0.45));
    const justPressed = (idx) => pressed(idx) && !prevPadBtns[idx];

    let anyBtn = false;
    for (let i = 0; i < btns.length; i++) {
      if (pressed(i)) anyBtn = true;
    }
    if (anyStick || anyBtn) setDevice('Mando');

    if (G.running && !G.paused) {
      if (justPressed(0) || justPressed(2)) callbacks.onAttack(); // A / X
      if (justPressed(1) || justPressed(6)) callbacks.onDash();   // B / LT
      if (justPressed(10)) callbacks.onJump();                    // L3
      if (justPressed(3) || justPressed(5)) callbacks.onSkill();  // Y / RB
      if (justPressed(4)) callbacks.onSacrifice();                // LB
      if (justPressed(0) && G.activeInteract) callbacks.onInteract();
      if (justPressed(12)) callbacks.onPotion(0); // D-pad Up
      if (justPressed(13)) callbacks.onPotion(1); // D-pad Down
      if (justPressed(14)) callbacks.onPotion(2); // D-pad Left
    }

    const padFiring = pressed(7) || pressed(2); // RT or X held
    for (let i = 0; i < btns.length; i++) {
      prevPadBtns[i] = pressed(i);
    }

    return {
      padMoveX: lx,
      padMoveZ: ly,
      padAimX: rx,
      padAimZ: ry,
      padFiring
    };
  }

  function updateInput(G, camera) {
    let mx = 0;
    let mz = 0;

    if (keys['KeyW'] || keys['ArrowUp']) mz -= 1;
    if (keys['KeyS'] || keys['ArrowDown']) mz += 1;
    if (keys['KeyA'] || keys['ArrowLeft']) mx -= 1;
    if (keys['KeyD'] || keys['ArrowRight']) mx += 1;

    if (joyMove.active) {
      mx += joyMove.vec.x;
      mz += joyMove.vec.y;
    }

    const padState = pollGamepad(G);
    mx += padState.padMoveX;
    mz += padState.padMoveZ;

    const len = Math.hypot(mx, mz);
    if (len > 1) {
      mx /= len;
      mz /= len;
    }
    moveVec.set(mx, 0, mz);

    // Aim: gamepad stick, then mouse. On a phone there is no aim stick —
    // face the nearest enemy, or walk facing the movement stick.
    const touchMode = activeDevice === 'Táctil';
    let explicitAim = false;

    if (!touchMode && Math.hypot(padState.padAimX, padState.padAimZ) > 0.15) {
      aimVec.set(padState.padAimX, 0, padState.padAimZ).normalize();
      explicitAim = true;
    } else if (!touchMode && hasMouseAim && camera && G.playerPos) {
      raycaster.setFromCamera(pointerNDC, camera);
      if (raycaster.ray.intersectPlane(aimPlane, intersectPt)) {
        const dx = intersectPt.x - G.playerPos.x;
        const dz = intersectPt.z - G.playerPos.z;
        if (dx * dx + dz * dz > 0.04) {
          aimVec.set(dx, 0, dz).normalize();
          explicitAim = true;
        }
      }
    } else if (touchMode) {
      const foe = nearestEnemyDir(G);
      if (foe) {
        aimVec.set(foe.x, 0, foe.z);
      } else if (len > 0.08) {
        aimVec.set(mx, 0, mz).normalize();
      }
    } else if (len > 0.08) {
      aimVec.set(mx, 0, mz).normalize();
    }

    if (G.running && !G.paused && (mouseDownAttack || touchAttackHeld || padState.padFiring)) {
      callbacks.onAttack();
    }

    return {
      moveVec,
      aimVec,
      hasExplicitAim: explicitAim
    };
  }

  function nearestEnemyDir(G) {
    if (!G || !G.playerPos || !G.enemies) return null;
    let bestD = 13;
    let best = null;
    for (let i = 0; i < G.enemies.length; i++) {
      const e = G.enemies[i];
      if (!e || !e.pos || e.hp <= 0) continue;
      const dx = e.pos.x - G.playerPos.x;
      const dz = e.pos.z - G.playerPos.z;
      const d = Math.hypot(dx, dz);
      if (d < bestD && d > 0.2) {
        bestD = d;
        best = { x: dx / d, z: dz / d };
      }
    }
    return best;
  }

  function setTouchControlsVisible(visible) {
    const tc = document.getElementById('touch-controls');
    if (!tc) return;
    tc.classList.toggle('active', !!visible);
  }

  window.Abismo.Input = {
    initInput,
    updateInput,
    setTouchControlsVisible,
    getAimVec: () => aimVec,
    getMoveVec: () => moveVec,
    setDeviceCallback: (fn) => { onDeviceChange = fn; }
  };
})();
