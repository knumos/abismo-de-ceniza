(function () {
  'use strict';
  window.Abismo = window.Abismo || {};

  const Cfg = window.Abismo.Config;
  const Gfx = window.Abismo.Graphics;
  const Aud = window.Abismo.Audio;

  function expApproach(current, target, rate, dt) {
    const t = 1 - Math.exp(-Math.max(0, rate) * dt);
    return current + (target - current) * t;
  }

  function bodyRadius(actor) {
    const P = Cfg.PHYSICS;
    if (!actor) return P.playerRadius;
    const zone = actor.rig && actor.rig.hitZones && actor.rig.hitZones.torso;
    const visual = zone && zone.radius ? zone.radius * 2.2 : 0;
    if (actor.isBoss) return Math.max(0.72, visual);
    if (actor.archetype === 'swarm' || actor.archetype === 'goblin') return Math.max(0.32, visual || 0.34);
    if (actor.archetype === 'brute' || actor.archetype === 'werewolf') return Math.max(0.5, visual);
    return Math.max(0.38, visual || P.enemyRadius);
  }

  function isAirborne(actor) {
    if (!actor) return false;
    return (actor.hopHeight || 0) > Cfg.PHYSICS.jumpClearHeight;
  }

  function lerpAngle(current, target, t) {
    let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return current + diff * Math.min(1, t);
  }

  function isPointWalkable(G, x, z, radius = 0.45, markVisited = false) {
    // Check pillars/walls
    for (let i = 0; i < G.walls.length; i++) {
      const w = G.walls[i];
      if (w.disabled) continue;
      if (w.radius) {
        const dx = x - w.x;
        const dz = z - w.z;
        const minD = w.radius + radius;
        if (dx * dx + dz * dz < minD * minD) return false;
      } else {
        if (Math.abs(x - w.x) < w.hw + radius && Math.abs(z - w.z) < w.hh + radius) return false;
      }
    }

    if (G.floor === 4) {
      const lim = 15.2 - radius;
      return (x * x + z * z) <= lim * lim;
    }

    const rects = G.walkRects && G.walkRects.length ? G.walkRects : G.rooms;
    let ok = false;
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i];
      if (x >= r.x - r.w * 0.5 + radius && x <= r.x + r.w * 0.5 - radius &&
          z >= r.z - r.h * 0.5 + radius && z <= r.z + r.h * 0.5 - radius) {
        ok = true;
        break;
      }
    }

    if (ok && markVisited) {
      for (let i = 0; i < G.rooms.length; i++) {
        const rm = G.rooms[i];
        if (!rm.visited &&
            x >= rm.x - rm.w * 0.5 - 1.1 && x <= rm.x + rm.w * 0.5 + 1.1 &&
            z >= rm.z - rm.h * 0.5 - 1.1 && z <= rm.z + rm.h * 0.5 + 1.1) {
          rm.visited = true;
        }
      }
    }
    return ok;
  }

  function resolveWalkablePosition(G, oldPos, desiredPos, radius = 0.45, markVisited = false) {
    const out = oldPos.clone();
    if (isPointWalkable(G, desiredPos.x, desiredPos.z, radius, markVisited)) {
      out.x = desiredPos.x;
      out.z = desiredPos.z;
    } else {
      if (isPointWalkable(G, desiredPos.x, oldPos.z, radius, markVisited)) {
        out.x = desiredPos.x;
      }
      if (isPointWalkable(G, out.x, desiredPos.z, radius, markVisited)) {
        out.z = desiredPos.z;
      }
    }

    const slidX = out.x;
    const slidZ = out.z;

    // Soft push-out from circular pillars. If the push leaves the walkable
    // area, keep the axis slide instead of oscillating against the wall.
    for (let i = 0; i < G.walls.length; i++) {
      const w = G.walls[i];
      if (w.disabled || !w.radius) continue;
      const dx = out.x - w.x;
      const dz = out.z - w.z;
      const d2 = dx * dx + dz * dz;
      const minD = w.radius + radius;
      if (d2 < minD * minD && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        const px = w.x + (dx / d) * minD;
        const pz = w.z + (dz / d) * minD;
        if (isPointWalkable(G, px, pz, radius, false)) {
          out.x = px;
          out.z = pz;
        }
      }
    }
    if (!isPointWalkable(G, out.x, out.z, radius, false)) {
      out.x = slidX;
      out.z = slidZ;
    }
    return out;
  }

  function moveWithCollision(G, pos, vel, radius, dt, markVisited) {
    const maxStep = Cfg.PHYSICS.maxStep;
    const dist = Math.hypot(vel.x, vel.z) * dt;
    const steps = Math.max(1, Math.min(6, Math.ceil(dist / maxStep)));
    const hdt = dt / steps;
    for (let s = 0; s < steps; s++) {
      const sx = pos.x;
      const sz = pos.z;
      const desired = new THREE.Vector3(pos.x + vel.x * hdt, pos.y, pos.z + vel.z * hdt);
      const resolved = resolveWalkablePosition(G, pos, desired, radius, markVisited && s === steps - 1);
      const wantX = vel.x * hdt;
      const wantZ = vel.z * hdt;
      if (Math.abs(wantX) > 0.0008 && Math.abs(resolved.x - sx) < Math.abs(wantX) * 0.35) vel.x = 0;
      if (Math.abs(wantZ) > 0.0008 && Math.abs(resolved.z - sz) < Math.abs(wantZ) * 0.35) vel.z = 0;
      pos.x = resolved.x;
      pos.z = resolved.z;
    }
  }

  function stepHop(actor, dt) {
    if (!actor) return false;
    if ((actor.hopHeight || 0) <= 0 && (actor.hopVelY || 0) === 0) return false;
    actor.hopVelY -= Cfg.PHYSICS.gravity * dt;
    actor.hopHeight = Math.max(0, (actor.hopHeight || 0) + actor.hopVelY * dt);
    if (actor.hopHeight <= 0 && actor.hopVelY <= 0) {
      actor.hopHeight = 0;
      actor.hopVelY = 0;
      actor._justLanded = true;
      return true;
    }
    actor._justLanded = false;
    return false;
  }

  function drivePlanar(G, body, wishX, wishZ, dt, radius, markVisited) {
    if (!body.moveVel) body.moveVel = new THREE.Vector3();
    const P = Cfg.PHYSICS;
    const airborne = (body.hopHeight || 0) > 0.05;
    const pushing = wishX * wishX + wishZ * wishZ > 0.04;
    const rate = pushing ? (airborne ? P.airAccel : P.accelRate) : P.decelRate;
    body.moveVel.x = expApproach(body.moveVel.x, wishX, rate, dt);
    body.moveVel.z = expApproach(body.moveVel.z, wishZ, rate, dt);
    if (body.knockVel) {
      const decay = Math.exp(-P.knockDecay * dt);
      body.knockVel.x *= decay;
      body.knockVel.z *= decay;
    }
    const vx = body.moveVel.x + (body.knockVel ? body.knockVel.x : 0);
    const vz = body.moveVel.z + (body.knockVel ? body.knockVel.z : 0);
    const vel = body._scratchVel || (body._scratchVel = new THREE.Vector3());
    vel.set(vx, 0, vz);
    moveWithCollision(G, body.pos, vel, radius, dt, markVisited);
    if (Math.abs(vx) > 0.02 && Math.abs(vel.x) < Math.abs(vx) * 0.5) {
      body.moveVel.x = 0;
      if (body.knockVel) body.knockVel.x = 0;
    }
    if (Math.abs(vz) > 0.02 && Math.abs(vel.z) < Math.abs(vz) * 0.5) {
      body.moveVel.z = 0;
      if (body.knockVel) body.knockVel.z = 0;
    }
    stepHop(body, dt);
  }

  function pushApart(G, aPos, aR, bPos, bR, aMove, bMove) {
    let dx = bPos.x - aPos.x;
    let dz = bPos.z - aPos.z;
    let d2 = dx * dx + dz * dz;
    const minD = aR + bR;
    if (d2 >= minD * minD) return;
    if (d2 < 0.0001) {
      dx = 0.02;
      dz = 0;
      d2 = dx * dx;
    }
    const d = Math.sqrt(d2);
    const overlap = minD - d;
    const nx = dx / d;
    const nz = dz / d;
    const shareA = aMove && bMove ? 0.5 : (aMove ? 1 : 0);
    const shareB = aMove && bMove ? 0.5 : (bMove ? 1 : 0);
    if (shareA > 0) {
      const next = new THREE.Vector3(aPos.x - nx * overlap * shareA, aPos.y, aPos.z - nz * overlap * shareA);
      const res = resolveWalkablePosition(G, aPos, next, aR * 0.92, false);
      aPos.x = res.x;
      aPos.z = res.z;
    }
    if (shareB > 0) {
      const next = new THREE.Vector3(bPos.x + nx * overlap * shareB, bPos.y, bPos.z + nz * overlap * shareB);
      const res = resolveWalkablePosition(G, bPos, next, bR * 0.92, false);
      bPos.x = res.x;
      bPos.z = res.z;
    }
  }

  function resolveEntityCollisions(G) {
    const enemies = G.enemies;
    const count = enemies.length;
    const iters = Cfg.PHYSICS.separationIterations;
    const playerAir = isAirborne(G);
    const separatePlayer = G.dashTime <= 0 && !G.fallingInPit && !playerAir &&
      !(G.mode === 'overlord' && G.overlordPhase === 'tactical');
    const rp = (G.mode === 'overlord') ? 0.8 : Cfg.PHYSICS.playerRadius;

    for (let n = 0; n < iters; n++) {
      for (let i = 0; i < count; i++) {
        const a = enemies[i];
        if (isAirborne(a)) continue;
        const ra = bodyRadius(a);
        for (let j = i + 1; j < count; j++) {
          const b = enemies[j];
          if (isAirborne(b)) continue;
          pushApart(G, a.pos, ra, b.pos, bodyRadius(b), true, true);
        }
      }
      if (separatePlayer) {
        for (let i = 0; i < count; i++) {
          const e = enemies[i];
          if (isAirborne(e)) continue;
          pushApart(G, e.pos, bodyRadius(e), G.playerPos, rp, true, true);
        }
      }
    }
  }

  function startDash(G, moveVec, aimVec) {
    if (!G.running || G.paused || G.fallingInPit) return false;
    if (G.mode === 'overlord' && G.overlordPhase === 'tactical') return false;
    if (G.dashCd > 0 || G.dashTime > 0) return false;

    const dir = new THREE.Vector3();
    if (moveVec && moveVec.lengthSq() > 0.04) {
      dir.set(moveVec.x, 0, moveVec.z).normalize();
    } else if (aimVec && aimVec.lengthSq() > 0.04) {
      dir.set(aimVec.x, 0, aimVec.z).normalize();
    } else {
      dir.copy(G.playerFacing).normalize();
    }

    G.dashDir.copy(dir);
    G.playerFacing.copy(dir);
    G.dashTime = 0.19;
    G.dashCd = 1.05;
    G.iFrames = Math.max(G.iFrames, 0.26);
    G.dashAfterimageTimer = 0;

    Aud.SFX.dash();
    const col = (G.mode === 'overlord') ? G.overlordType.avatarColor : G.heroClass.color;
    Gfx.spawnBurst(G.playerPos, col, 6, { speed: 4.5, up: 2.2, yOffset: 0.4 });
    if (Gfx.spawnDustPuff) Gfx.spawnDustPuff(G.playerPos, 6);
    Gfx.spawnShockwaveRing(G.playerPos, 1.8, col, 0.22);
    return true;
  }

  function applyKnockbackToPlayer(G, dirX, dirZ, force) {
    G.playerKnockVel.x += dirX * force;
    G.playerKnockVel.z += dirZ * force;
  }

  function tryJump(G) {
    if (!G.running || G.paused || G.fallingInPit) return false;
    if (G.mode === 'overlord' && G.overlordPhase === 'tactical') return false;
    if ((G.hopHeight || 0) > 0.06 || (G.hopVelY || 0) > 0.2) return false;
    G.hopVelY = Cfg.PHYSICS.jumpSpeed;
    G.hopHeight = 0.02;
    if (Aud.SFX.jump) Aud.SFX.jump();
    return true;
  }

  function updatePlayerPhysics(G, moveVec, aimVec, dt, onPitFallComplete) {
    if (G.dashCd > 0) G.dashCd = Math.max(0, G.dashCd - dt);
    if (G.iFrames > 0) G.iFrames = Math.max(0, G.iFrames - dt);

    // Physical pit fall sequence
    if (G.fallingInPit) {
      G.pitFallTimer -= dt;
      G.playerVel.y -= 32 * dt;
      G.playerPos.y += G.playerVel.y * dt;
      if (G.playerRig) {
        G.playerRig.root.position.copy(G.playerPos);
        G.playerRig.root.rotation.x += dt * 3.5;
      }
      if (G.pitFallTimer <= 0) {
        G.fallingInPit = false;
        G.playerVel.y = 0;
        if (G.playerRig) G.playerRig.root.rotation.x = 0;
        if (onPitFallComplete) onPitFallComplete();
      }
      return;
    }

    const P = Cfg.PHYSICS;
    let baseSpeed = (G.mode === 'overlord') ? G.overlordType.avatarSpeed : (G.beastForm && Cfg.SHAPE ? Cfg.SHAPE.beastSpeed : G.heroClass.speed);
    if ((G.rootTimer || 0) > 0) baseSpeed *= 0.15;
    else if ((G.slowTimer || 0) > 0) baseSpeed *= 0.62;
    const airborne = (G.hopHeight || 0) > 0.05;

    if (G.dashTime > 0) {
      G.dashTime -= dt;
      const dashSpeed = 21.5;
      G.playerVel.x = G.dashDir.x * dashSpeed;
      G.playerVel.z = G.dashDir.z * dashSpeed;

      G.dashAfterimageTimer -= dt;
      if (G.dashAfterimageTimer <= 0) {
        G.dashAfterimageTimer = 0.055;
        const col = (G.mode === 'overlord') ? G.overlordType.avatarColor : G.heroClass.color;
        Gfx.spawnAfterimage(G.playerPos, G.playerRotY, col, G.mode === 'overlord' ? 1.4 : 1.0);
      }
    } else {
      const targetVx = moveVec.x * baseSpeed;
      const targetVz = moveVec.z * baseSpeed;
      const pushing = moveVec.lengthSq() > 0.01;
      const rate = pushing ? (airborne ? P.airAccel : P.accelRate) : P.decelRate;
      G.playerVel.x = expApproach(G.playerVel.x, targetVx, rate, dt);
      G.playerVel.z = expApproach(G.playerVel.z, targetVz, rate, dt);
    }

    const kbDecay = Math.exp(-P.knockDecay * dt);
    G.playerKnockVel.multiplyScalar(kbDecay);

    const vel = G._moveScratch || (G._moveScratch = new THREE.Vector3());
    const totalVx = G.playerVel.x + G.playerKnockVel.x;
    const totalVz = G.playerVel.z + G.playerKnockVel.z;
    vel.set(totalVx, 0, totalVz);
    moveWithCollision(G, G.playerPos, vel, P.playerRadius, dt, true);
    if (Math.abs(totalVx) > 0.02 && Math.abs(vel.x) < Math.abs(totalVx) * 0.5) {
      G.playerVel.x = 0;
      G.playerKnockVel.x = 0;
    }
    if (Math.abs(totalVz) > 0.02 && Math.abs(vel.z) < Math.abs(totalVz) * 0.5) {
      G.playerVel.z = 0;
      G.playerKnockVel.z = 0;
    }
    const wasAirborne = (G.hopHeight || 0) > 0.05;
    stepHop(G, dt);
    const nowAirborne = (G.hopHeight || 0) > 0.05;
    if (wasAirborne && !nowAirborne) {
      G.landSquash = 1.0;
      if (Gfx.spawnDustPuff) Gfx.spawnDustPuff(G.playerPos, 5);
    }
    G.landSquash = Math.max(0, (G.landSquash || 0) - dt * 6.5);

    // Facing direction: aimVec has priority over movement
    if (aimVec && aimVec.lengthSq() > 0.04) {
      G.playerFacing.set(aimVec.x, 0, aimVec.z).normalize();
    } else if (moveVec.lengthSq() > 0.04) {
      G.playerFacing.set(moveVec.x, 0, moveVec.z).normalize();
    }

    const targetYaw = Math.atan2(G.playerFacing.x, G.playerFacing.z);
    G.playerRotY = lerpAngle(G.playerRotY, targetYaw, dt * 18);

    if (G.playerRig) {
      G.playerRig.root.position.set(G.playerPos.x, G.playerPos.y + (G.hopHeight || 0), G.playerPos.z);
      G.playerRig.root.rotation.y = G.playerRotY;
      const horizSpeed = Math.hypot(G.playerVel.x, G.playerVel.z);
      Gfx.updateEntityAnimation(G.playerRig, horizSpeed, dt, {
        dashing: G.dashTime > 0,
        comboFlip: (G.comboStep % 2) === 1,
        airborne: nowAirborne,
        landSquash: G.landSquash || 0
      });
    }
  }

  window.Abismo.Physics = {
    lerpAngle,
    isPointWalkable,
    resolveWalkablePosition,
    resolveEntityCollisions,
    startDash,
    applyKnockbackToPlayer,
    tryJump,
    drivePlanar,
    bodyRadius,
    isAirborne,
    updatePlayerPhysics
  };
})();
