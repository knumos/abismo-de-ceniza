(function () {
  'use strict';
  window.Abismo = window.Abismo || {};

  const Cfg = window.Abismo.Config;
  const Gfx = window.Abismo.Graphics;
  const Aud = window.Abismo.Audio;
  const Phys = window.Abismo.Physics;

  // Callbacks injected by main.js
  let hooks = {
    logMsg: () => {},
    showFloatText: () => {},
    updateHUD: () => {},
    damageHero: () => {},
    healPlayer: () => {},
    gainXP: () => {},
    grantRandomGear: () => {},
    addToStash: () => {},
    extractEquipmentToStash: () => [],
    spawnEnemyLoot: () => {},
    onFloorBossDefeated: () => {},
    addInteractable: () => {},
    onGoblinHitCoin: () => {},
    onEnemyRollOne: () => {},
    applyEnemyTraitEffects: () => {},
    spawnBossMinions: () => {},
    onEliteReward: () => {},
    onTransform: () => {},
    onBossSlain: () => {},
    onTormentorDown: () => {},
    onTormentorPhase: () => {},
    onTormentHit: () => {},
    onGhostDown: () => {},
    endGame: () => {}
  };

  function setHooks(h) {
    hooks = { ...hooks, ...(h || {}) };
  }

  function getEquippedList(G) {
    if (!G.equipment) return G.gear ? [G.gear] : [];
    const list = [];
    if (G.equipment.weapon) list.push(G.equipment.weapon);
    if (G.equipment.armor) list.push(G.equipment.armor);
    if (G.equipment.relic) list.push(G.equipment.relic);
    if (G.equipment.amulet) list.push(G.equipment.amulet);
    return list;
  }

  function totalHeroDmg(G) {
    let bonus = 0;
    const eq = getEquippedList(G);
    for (let i = 0; i < eq.length; i++) bonus += (eq[i].bonusDmg || 0);
    let d = G.dmg + (G.level - 1) * 2 + bonus;
    if (G.beastForm && Cfg.SHAPE) d += Cfg.SHAPE.bonusDmg[Cfg.tierIndex(G.level)] || 0;
    if (G.patron && G.patron.passiveMark) d += G.patron.passiveMark[Cfg.tierIndex(G.level)] || 0;
    if (G.torment && !G.torment.done && G.torment.auraId === 'tos') d += 1;
    if (G.nextHitBonus) d += G.nextHitBonus;
    if (G.status.curse) d = Math.max(1, d - 1);
    return d;
  }

  function totalHeroArmor(G) {
    let bonus = 0;
    const eq = getEquippedList(G);
    for (let i = 0; i < eq.length; i++) bonus += (eq[i].bonusArmor || 0);
    let arm = G.armor + bonus;
    if (G.beastForm && Cfg.SHAPE) arm += Cfg.SHAPE.bonusArmor[Cfg.tierIndex(G.level)] || 0;
    if (G.patron && G.patron.passiveArmor) arm += G.patron.passiveArmor[Cfg.tierIndex(G.level)] || 0;
    return arm;
  }

  function totalHeroCritChance(G) {
    let ch = (G.heroClass && G.heroClass.id === 'rastreacriptas') ? 0.14 : 0.07;
    const eq = getEquippedList(G);
    for (let i = 0; i < eq.length; i++) ch += (eq[i].critChance || 0);
    if (G.patron && G.patron.passiveCrit) ch += G.patron.passiveCrit[Cfg.tierIndex(G.level)] || 0;
    return Math.min(0.65, ch);
  }

  function totalHeroBleedChance(G) {
    let ch = 0.1;
    if (G.heroClass) {
      if (G.heroClass.id === 'cenizero') ch = 0.26;
      else if (G.heroClass.id === 'rastreacriptas') ch = 0.30;
    }
    const eq = getEquippedList(G);
    for (let i = 0; i < eq.length; i++) ch += (eq[i].bleedChance || 0);
    return Math.min(0.8, ch);
  }

  function addShake(G, amount) {
    G.cameraShake = Math.min(0.85, (G.cameraShake || 0) + amount);
  }

  function getTargetSurfaceMaterial(actor, floorNum) {
    if (!actor) return 'flesh';
    if (actor.archetype === 'ghost' || actor.isGhost) return 'ethereal';
    if (actor.rig && actor.rig.breakableArmor && !actor.rig.armorBroken) return 'metal';
    if (actor.bossId === 'coloso_ceniza' || actor.archetype === 'arquitecto') return 'stone';
    const arch = actor.archetype || '';
    const bid = actor.bossId || '';
    if (arch === 'stalker' || arch === 'centinela' || arch === 'cenizero' || bid === 'carcelero' || bid === 'campeon') return 'metal';
    if (arch === 'cantor' || bid === 'osario' || (floorNum === 3 && (arch === 'acolyte' || arch === 'swarm'))) return 'bone';
    return 'flesh';
  }

  function getWeaponImpactKind(rig, sw) {
    if (sw && sw.isHeavySlam) return 'blunt';
    const k = (sw && sw.weaponKind) || (rig && rig.swing) || 'cleave';
    if (k === 'hammer') return 'blunt';
    if (k === 'dagger' || k === 'bow' || k === 'thrust') return 'pierce';
    if (k === 'staff' || k === 'fan' || k === 'throw') return 'magic';
    return 'slash';
  }

  function applyAttackLunge(G, speedImpulse) {
    if (!G || G.dashTime > 0 || !G.playerVel || !G.playerFacing) return;
    const mv = window.Abismo.Input ? window.Abismo.Input.getMoveVec() : null;
    let scale = 0.75;
    if (mv && mv.lengthSq() > 0.01) {
      const mLen = mv.length();
      const dot = (mv.x * G.playerFacing.x + mv.z * G.playerFacing.z) / mLen;
      scale = dot < -0.25 ? 0.15 : (0.75 + 0.35 * Math.max(0, dot));
    }
    G.playerVel.x += G.playerFacing.x * speedImpulse * scale;
    G.playerVel.z += G.playerFacing.z * speedImpulse * scale;
  }

  function computeDamage(raw, armor, ignoreArmor) {
    const n = Math.max(0, Number(raw) || 0);
    if (n <= 0) return 0;
    if (ignoreArmor || armor <= 0) return Math.max(1, Math.round(n));
    const k = Cfg.COMBAT.armorConstant;
    const reduction = armor / (armor + k);
    const mitigated = n * (1 - reduction);
    const floor = n * Cfg.COMBAT.minDamageRatio;
    return Math.max(1, Math.round(Math.max(floor, mitigated)));
  }

  function triggerVolatileBlast(G, pos, radius, dmg, color) {
    Aud.SFX.heavySlam();
    addShake(G, 0.34);
    Gfx.spawnShockwaveRing(pos, radius, color, 0.34);
    Gfx.spawnBurst(pos, color, 16, { speed: 7.5, up: 4.5 });
    if (G.playerPos.distanceTo(pos) <= radius + Cfg.PHYSICS.playerRadius && G.iFrames <= 0 && (G.hopHeight || 0) <= Cfg.PHYSICS.jumpClearHeight) {
      hooks.damageHero(dmg, 'Explosión abisal', G.playerPos.clone().sub(pos).setY(0).normalize());
      const kd = G.playerPos.clone().sub(pos).setY(0).normalize();
      Phys.applyKnockbackToPlayer(G, kd.x, kd.z, 9.0);
    }
    for (let i = G.enemies.length - 1; i >= 0; i--) {
      const other = G.enemies[i];
      if (other.pos.distanceTo(pos) <= radius) {
        const kd = other.pos.clone().sub(pos).setY(0).normalize();
        damageEnemy(G, other, Math.max(2, Math.round(dmg * 0.7)), kd, 6.0, false);
      }
    }
  }

  function killEnemy(G, enemy, knockDir, knockForce) {
    const idx = G.enemies.indexOf(enemy);
    if (idx !== -1) G.enemies.splice(idx, 1);
    if (enemy.rig) {
      Gfx.spawnCorpseCollapse(enemy.rig, enemy.pos, knockDir, knockForce || 5.5, enemy.isBoss);
      enemy.rig = null;
    }
    Gfx.spawnBloodSpray(enemy.pos, knockDir, enemy.isBoss ? 22 : 12, { forward: 5.5, up: 4.5 });
    Gfx.spawnBurst(enemy.pos, enemy.isBoss ? 0xf97316 : 0x991b1b, enemy.isBoss ? 18 : 8, { speed: 7, up: 4.5 });

    // Affix / Volatile / Zombie on-death hazards
    const deathPos = enemy.pos.clone();
    if (enemy.archetype === 'zombie') {
      spawnHazardPool(G, deathPos, 1.55, 0x65a30d, 2.0, 1, 0.8, false);
    }
    if (enemy.affix && enemy.affix.id === 'toxico') {
      spawnHazardPool(G, deathPos, 2.2, 0x10b981, 2.8, 1, 1.0, false);
    }
    if ((enemy.affix && enemy.affix.id === 'igneo') || (enemy.archetype === 'pyre' && !enemy.detonated)) {
      enemy.detonated = true;
      createTelegraph(G, {
        shape: 'circle',
        pos: deathPos,
        radius: 2.7,
        duration: 0.65,
        color: 0xf97316,
        onComplete: () => {
          if (G.running) triggerVolatileBlast(G, deathPos, 2.7, Math.max(3, enemy.dmg), 0xf97316);
        }
      });
    }

    hooks.spawnEnemyLoot(enemy, knockDir);
    onEnemyKilled(G, enemy);
  }

  function resolveMonsterAttack(G, attacker, baseDmg, dirToP, opts = null) {
    const hitOpts = Object.assign({ kind: 'combat' }, opts || {});
    if (G.mode === 'overlord' && G.overlordPhase === 'avatar') {
      return hooks.damageHero(baseDmg, attacker ? attacker.name : 'Invasor', dirToP, false, hitOpts) !== false;
    }
    let finalRaw = baseDmg;
    const isSavage = attacker && (
      (attacker.affix && attacker.affix.id === 'salvaje') ||
      ((attacker.archetype === 'werewolf' || attacker.archetype === 'brute') && attacker.hp <= attacker.maxHp * 0.5)
    );
    if (isSavage) {
      finalRaw += 2;
    }
    const landed = hooks.damageHero(finalRaw, attacker ? attacker.name : 'Enemigo', dirToP, false, hitOpts);
    if (landed === false) return false;
    if (attacker && attacker.tormentHit && hooks.onTormentHit) hooks.onTormentHit(attacker);
    if (attacker && attacker.isTormentor && attacker.hp <= attacker.maxHp * 0.55 && !attacker.phase2) {
      attacker.phase2 = true;
      attacker.dmg += 2;
      if (hooks.onTormentorPhase) hooks.onTormentorPhase(attacker);
    }
    if (attacker) hooks.applyEnemyTraitEffects(attacker);
    return true;
  }

  function damageEnemy(G, enemy, dmg, knockDir, knockForce, isCrit, bleedBonus = 0, opts = null) {
    if (!enemy || enemy.hp <= 0) return false;

    if (!(opts && opts.undodgeable)) {
      const dodgeChance = (enemy.affix && enemy.affix.id === 'esquivo') ? 0.26
        : (enemy.archetype === 'goblin' ? 0.16 : (enemy.archetype === 'vampire' ? 0.14 : 0));
      if (dodgeChance > 0 && Math.random() < dodgeChance) {
        const kd = knockDir ? knockDir.clone() : new THREE.Vector3(0, 0, 1);
        const sideDir = new THREE.Vector3(-kd.z, 0, kd.x).multiplyScalar(Math.random() < 0.5 ? 1 : -1);
        const nextP = Phys.resolveWalkablePosition(G, enemy.pos, enemy.pos.clone().addScaledVector(sideDir, 1.15), 0.45, false);
        enemy.pos.x = nextP.x;
        enemy.pos.z = nextP.z;
        Aud.SFX.dash();
        hooks.showFloatText(enemy.pos, '¡ESQUIVA!', '#38bdf8');
        return false;
      }
    }

    let finalCrit = !!isCrit;
    let finalDmg = dmg;
    const clsId = G.heroClass && G.heroClass.id;
    const fromAlly = !!(opts && opts.fromAlly);
    if (!fromAlly && clsId === 'cenizero') {
      enemy.emberMark = Math.max(enemy.emberMark || 0, (Cfg.CLASS && Cfg.CLASS.markDuration) || 4.2);
    }
    if ((enemy.emberMark || 0) > 0 && !fromAlly) {
      const bonus = (Cfg.CLASS && Cfg.CLASS.markBonus) || 2;
      if (clsId === 'rastreacriptas' || clsId === 'tejedor') {
        finalDmg += bonus;
        if (clsId === 'rastreacriptas') finalCrit = true;
      } else if (clsId === 'cenizero') {
        finalDmg += 1;
      }
    }
    if (!finalCrit && !(opts && opts.noHeroCrit) && Math.random() < totalHeroCritChance(G)) {
      finalCrit = true;
      finalDmg = Math.max(dmg + 1, Math.round(dmg * Cfg.COMBAT.critMultiplier));
    }

    const surfaceMat = getTargetSurfaceMaterial(enemy, G.floor);
    const weaponKind = (opts && opts.weaponKind) || 'slash';
    const contactPt = (opts && opts.contactPt) || new THREE.Vector3(enemy.pos.x, (enemy.hopHeight || 0) + 0.95, enemy.pos.z);
    const sweepDir = (opts && opts.sweepDir) || knockDir;
    const sweepSide = (opts && opts.sweepSide) || 0;

    enemy.hp -= finalDmg;
    if (enemy.rig) {
      Gfx.triggerHitFlash(enemy.rig, finalCrit ? 0.16 : 0.1);
      Gfx.triggerImpactRecoil(enemy.rig, knockDir, enemy.rotY || 0, finalCrit ? 1.45 : 0.95, {
        blockedOrArmored: surfaceMat === 'metal' || surfaceMat === 'stone',
        blunt: weaponKind === 'blunt',
        sweepSide
      });
      const broke = Gfx.updateBattleDamageVisuals(enemy.rig, Math.max(0, enemy.hp) / enemy.maxHp, enemy.pos);
      if (broke) {
        Aud.SFX.armorBreak();
        hooks.showFloatText(enemy.pos, '¡ARMADURA ROTA!', '#cbd5e1');
      }
    }

    if (surfaceMat === 'metal' || surfaceMat === 'stone') Aud.SFX.armorClang();
    else if (weaponKind === 'blunt') Aud.SFX.hit();
    else Aud.SFX.fleshHit();

    if (finalCrit) {
      G.hitstopTimer = Math.max(G.hitstopTimer || 0, Cfg.COMBAT.hitstopCrit);
    } else if (knockForce >= 6) {
      G.hitstopTimer = Math.max(G.hitstopTimer || 0, Cfg.COMBAT.hitstopHeavy);
    } else {
      G.hitstopTimer = Math.max(G.hitstopTimer || 0, Cfg.COMBAT.hitstopLight);
    }

    if (knockDir && knockForce > 0) {
      const massFactor = enemy.isBoss ? Cfg.COMBAT.bossKnockResist : (1.0 / Math.sqrt(Phys.entityMass ? Phys.entityMass(enemy) : 1.0));
      enemy.knockVel.x += knockDir.x * knockForce * massFactor;
      enemy.knockVel.z += knockDir.z * knockForce * massFactor;
    }
    if (!enemy.isBoss && enemy.aiState === 'chase') {
      enemy.staggerTimer = Math.max(enemy.staggerTimer || 0, finalCrit ? 0.25 : 0.12);
    }

    hooks.showFloatText(enemy.pos, `-${finalDmg}${finalCrit ? '!' : ''}`, finalCrit ? '#fb923c' : '#fef08a');
    if (Gfx.spawnImpactCollisionVFX) {
      Gfx.spawnImpactCollisionVFX({
        pos: contactPt,
        dir: knockDir,
        sweepDir,
        material: surfaceMat,
        weaponKind,
        isCrit: finalCrit,
        color: (opts && opts.hitColor) || (finalCrit ? 0xf97316 : 0xfbbf24),
        scale: enemy.isBoss ? 1.3 : 1.0
      });
    } else {
      Gfx.spawnBloodSpray(enemy.pos, knockDir, finalCrit ? 14 : 8, { forward: finalCrit ? 5.6 : 4.0 });
      Gfx.spawnBurst(enemy.pos, finalCrit ? 0xf97316 : 0xfbbf24, finalCrit ? 8 : 4, { speed: 6.0 });
    }

    // Goblin mid-HP coin spill
    if (enemy.archetype === 'goblin' && !enemy.droppedHalfCoin && enemy.hp > 0 && enemy.hp <= enemy.maxHp * 0.55) {
      enemy.droppedHalfCoin = true;
      hooks.onGoblinHitCoin(enemy.pos);
    }

    // Boss Phase 2 Enrage at <= 50% HP
    if (enemy.isBoss && enemy.hp > 0 && !enemy.enraged && enemy.hp <= enemy.maxHp * 0.5) {
      enemy.enraged = true;
      enemy.speed *= 1.2;
      Aud.SFX.boss();
      addShake(G, 0.45);
      Gfx.spawnShockwaveRing(enemy.pos, 4.5, 0xef4444, 0.45);
      hooks.showFloatText(enemy.pos, '¡FASE II: FURIA!', '#ef4444');
      hooks.logMsg(`¡${enemy.name} entra en Furia Abisal e invoca refuerzos!`);
      hooks.spawnBossMinions(enemy);
    }

    // Apply bleed chance
    if (enemy.hp > 0) {
      const bChance = totalHeroBleedChance(G) + bleedBonus + (finalCrit ? 0.25 : 0);
      if (Math.random() < bChance) {
        const prev = enemy.bleedStacks || 0;
        enemy.bleedStacks = Math.min(3, prev + 1);
        enemy.bleedTimer = 4.2;
        if (enemy.bleedTick === undefined || enemy.bleedTick <= 0) enemy.bleedTick = 0.9;
        if (prev === 0) hooks.showFloatText(enemy.pos, '¡SANGRADO!', '#ef4444');
      }
    }

    // Zombie undying reanimation once per corpse
    if (enemy.hp <= 0 && enemy.archetype === 'zombie' && !enemy.reanimated && Math.random() < 0.35) {
      enemy.reanimated = true;
      enemy.hp = Math.max(3, Math.round(enemy.maxHp * 0.32));
      Aud.SFX.boss();
      Gfx.spawnBurst(enemy.pos, 0x84cc16, 12, { speed: 5, up: 3.5 });
      hooks.showFloatText(enemy.pos, '¡RESURGE!', '#a3e635');
      return false;
    }

    if (enemy.hp <= 0) {
      const leftover = Math.abs(enemy.hp);
      killEnemy(G, enemy, knockDir, knockForce);
      if (leftover > 0 && enemy.archetype === 'swarm' && !(opts && opts.isCarryover)) {
        let bestSwarm = null;
        let bestDist = 4.2;
        for (let k = 0; k < G.enemies.length; k++) {
          const other = G.enemies[k];
          if (other.archetype === 'swarm' && other.hp > 0) {
            const d = other.pos.distanceTo(enemy.pos);
            if (d <= bestDist) {
              bestDist = d;
              bestSwarm = other;
            }
          }
        }
        if (bestSwarm) {
          hooks.showFloatText(bestSwarm.pos, '¡Exceso!', '#f5d0fe');
          damageEnemy(G, bestSwarm, leftover, knockDir, (knockForce || 4) * 0.6, false, 0, { isCarryover: true, undodgeable: true });
        }
      }
      return true;
    }
    return false;
  }

  function onEnemyKilled(G, e) {
    if (G.mode === 'overlord' && G.overlordPhase === 'avatar') {
      hooks.logMsg(`Derrotaste a ${e.name} en el Santuario.`);
      if (G.enemies.length === 0) {
        G.hitstopTimer = 0.08;
        hooks.endGame(true, '¡Triunfo del Overlord!', `Tu Avatar (${G.overlordType.avatarName}) aplastó a los invasores en el Santuario.`);
      }
      return;
    }

    hooks.gainXP(e.isBoss ? 8 : (e.isElite ? 5 : 3));
    if (e.eliteTable && hooks.onEliteReward) hooks.onEliteReward(e);
    if (e.isGhost && hooks.onGhostDown) hooks.onGhostDown();
    if (e.isTormentor && hooks.onTormentorDown) {
      hooks.onTormentorDown(e);
    } else if (e.isBoss) {
      G.boss = null;
      G.bossDefeated = true;
      G.hitstopTimer = 0.07;
      addShake(G, 0.55);
      Aud.SFX.victory();
      if (G.floor === 4) {
        hooks.grantRandomGear();
        const savedList = hooks.extractEquipmentToStash();
        if (hooks.onBossSlain) hooks.onBossSlain(e, savedList);
        else hooks.endGame(true, '¡Santuario Conquistado!', `Derrotaste a ${e.name} y completaste el descenso de los 4 pisos.`, savedList);
      } else {
        hooks.logMsg(`¡${e.name} derrotado! Recoge su botín y elige entre las Escaleras o el Altar de Extracción.`);
        if (hooks.onBossSlain) hooks.onBossSlain(e, null);
        hooks.onFloorBossDefeated();
      }
    } else {
      hooks.logMsg('Enemigo derrotado (+3 XP).');
    }
  }

  // ==================== PROJECTILES & HAZARDS ====================
  function spawnProjectile(G, opts) {
    const worldGroup = Gfx.getWorldGroup();
    const {
      fromPlayer = true,
      pos,
      dir,
      speed = 18,
      dmg = 4,
      color = 0xa855f7,
      radius = 0.35,
      maxDist = 13,
      knockback = 4.5,
      kind = 'orb', // 'orb' | 'knife' | 'flask' | 'rune_bomb'
      splashRadius = 0,
      targetDist = 8,
      applyPoison = false,
      attacker = null
    } = opts;

    const grp = new THREE.Group();
    grp.position.set(pos.x, 0.9, pos.z);

    if (kind === 'knife') {
      const m = new THREE.Mesh(
        new THREE.ConeGeometry(0.14, 0.72, 4),
        new THREE.MeshBasicMaterial({ color })
      );
      m.rotation.x = Math.PI / 2;
      grp.add(m);
    } else if (kind === 'flask') {
      const m = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.26, 1),
        new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.2, roughness: 0.2 })
      );
      grp.add(m);
    } else {
      const core = new THREE.Mesh(
        new THREE.SphereGeometry(radius * 0.72, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0xffffff })
      );
      const aura = new THREE.Mesh(
        new THREE.SphereGeometry(radius * 1.15, 10, 8),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending })
      );
      grp.add(core);
      grp.add(aura);
    }

    grp.rotation.y = Math.atan2(dir.x, dir.z);
    worldGroup.add(grp);

    let vy = 0;
    let gravity = 0;
    if (kind === 'flask') {
      const flightTime = Math.max(0.25, targetDist / speed);
      gravity = 24;
      vy = (0.5 * gravity * flightTime) - (0.9 / flightTime);
    }

    G.projectiles.push({
      mesh: grp,
      pos: new THREE.Vector3(pos.x, 0.9, pos.z),
      vel: new THREE.Vector3(dir.x * speed, vy, dir.z * speed),
      gravity,
      fromPlayer,
      dmg,
      color,
      radius,
      traveled: 0,
      maxDist,
      knockback,
      kind,
      splashRadius,
      applyPoison,
      attacker
    });
  }

  function spawnHazardPool(G, pos, radius, color, duration, dmgPerTick, slowFactor, fromPlayer) {
    const worldGroup = Gfx.getWorldGroup();
    const mesh = new THREE.Mesh(
      new THREE.CircleGeometry(radius, 22),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.44,
        side: THREE.DoubleSide,
        depthWrite: false
      })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(pos.x, 0.04, pos.z);
    worldGroup.add(mesh);

    G.hazards.push({
      mesh,
      pos: new THREE.Vector3(pos.x, 0, pos.z),
      radius,
      color,
      life: duration,
      maxLife: duration,
      tickTimer: 0.15,
      dmgPerTick,
      slowFactor,
      fromPlayer
    });
  }

  function detonateFlask(G, proj) {
    Aud.SFX.flaskShatter();
    Gfx.spawnShockwaveRing(proj.pos, proj.splashRadius, proj.color, 0.3);
    Gfx.spawnBurst(proj.pos, proj.color, 14, { speed: 6.5, up: 4.5, yOffset: 0.3 });

    for (let i = G.enemies.length - 1; i >= 0; i--) {
      const e = G.enemies[i];
      const d = Math.hypot(e.pos.x - proj.pos.x, e.pos.z - proj.pos.z);
      if (d <= proj.splashRadius + (e.isBoss ? 0.6 : 0.3)) {
        const kd = e.pos.clone().sub(proj.pos);
        kd.y = 0;
        if (kd.lengthSq() > 0.001) kd.normalize();
        damageEnemy(G, e, proj.dmg, kd, proj.knockback, proj.dmg >= 7);
      }
    }
    spawnHazardPool(G, proj.pos, proj.splashRadius * 0.92, proj.color, 2.6, 1, 0.75, true);
  }

  function detonateRuneBomb(G, proj) {
    Aud.SFX.crit();
    addShake(G, 0.25);
    Gfx.spawnShockwaveRing(proj.pos, proj.splashRadius, proj.color, 0.35);
    Gfx.spawnBurst(proj.pos, proj.color, 18, { speed: 8.0, up: 4.5 });
    for (let i = G.enemies.length - 1; i >= 0; i--) {
      const e = G.enemies[i];
      if (Math.hypot(e.pos.x - proj.pos.x, e.pos.z - proj.pos.z) <= proj.splashRadius + 0.5) {
        const kd = e.pos.clone().sub(proj.pos);
        kd.y = 0;
        if (kd.lengthSq() > 0.001) kd.normalize();
        damageEnemy(G, e, proj.dmg, kd, proj.knockback, true);
      }
    }
  }

  function updateProjectilesAndHazards(G, dt) {
    const worldGroup = Gfx.getWorldGroup();

    // Update projectiles
    for (let i = G.projectiles.length - 1; i >= 0; i--) {
      const p = G.projectiles[i];
      if (p.gravity > 0) p.vel.y -= p.gravity * dt;

      const stepX = p.vel.x * dt;
      const stepZ = p.vel.z * dt;
      p.pos.x += stepX;
      p.pos.y += p.vel.y * dt;
      p.pos.z += stepZ;
      p.traveled += Math.hypot(stepX, stepZ);
      p.mesh.position.copy(p.pos);
      if (p.kind === 'flask') {
        p.mesh.rotation.x += dt * 10;
        p.mesh.rotation.z += dt * 8;
      } else if (p.vel.x * p.vel.x + p.vel.z * p.vel.z > 0.0001) {
        p.mesh.rotation.y = Math.atan2(p.vel.x, p.vel.z);
      }

      let remove = false;

      // Ground impact for flasks
      if (p.kind === 'flask' && p.pos.y <= 0.15) {
        p.pos.y = 0.1;
        detonateFlask(G, p);
        remove = true;
      } else if (!Phys.isPointWalkable(G, p.pos.x, p.pos.z, 0.15, false)) {
        if (p.kind === 'flask') detonateFlask(G, p);
        else if (p.kind === 'rune_bomb') detonateRuneBomb(G, p);
        else {
          const wNorm = new THREE.Vector3(-p.vel.x, 0, -p.vel.z);
          if (wNorm.lengthSq() > 0.0001) wNorm.normalize();
          else wNorm.set(0, 0, 1);
          if (Gfx.spawnWallSlamVFX) Gfx.spawnWallSlamVFX(p.pos, wNorm, 0.65);
          if (Gfx.spawnImpactCollisionVFX) {
            Gfx.spawnImpactCollisionVFX({
              pos: p.pos,
              dir: wNorm,
              material: 'stone',
              weaponKind: p.kind === 'knife' ? 'pierce' : 'magic',
              color: p.color,
              scale: 0.75
            });
          } else {
            Gfx.spawnBurst(p.pos, p.color, 6, { speed: 4, yOffset: 0.4 });
          }
        }
        remove = true;
      } else if (p.traveled >= p.maxDist) {
        if (p.kind === 'flask') detonateFlask(G, p);
        else if (p.kind === 'rune_bomb') detonateRuneBomb(G, p);
        remove = true;
      } else if (p.fromPlayer) {
        for (let j = G.enemies.length - 1; j >= 0; j--) {
          const e = G.enemies[j];
          const hitR = p.radius + Phys.bodyRadius(e) * 0.9;
          const enemyClear = (e.hopHeight || 0) > Cfg.PHYSICS.jumpClearHeight && p.pos.y < 1.15;
          if (!enemyClear && Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) <= hitR) {
            if (p.kind === 'flask') {
              detonateFlask(G, p);
            } else if (p.kind === 'rune_bomb') {
              detonateRuneBomb(G, p);
            } else {
              const kd = new THREE.Vector3(p.vel.x, 0, p.vel.z).normalize();
              damageEnemy(G, e, p.dmg, kd, p.knockback, false, 0, {
                contactPt: p.pos.clone(),
                sweepDir: kd,
                weaponKind: p.kind === 'knife' ? 'pierce' : 'magic',
                hitColor: p.color
              });
            }
            remove = true;
            break;
          }
        }
      } else {
        // Enemy projectile vs player
        const hitR = p.radius + Cfg.PHYSICS.playerRadius;
        const jumped = (G.hopHeight || 0) > Cfg.PHYSICS.jumpClearHeight && p.pos.y < 1.15;
        if (!jumped && Math.hypot(G.playerPos.x - p.pos.x, G.playerPos.z - p.pos.z) <= hitR) {
          if (G.iFrames <= 0) {
            const kd = new THREE.Vector3(p.vel.x, 0, p.vel.z).normalize();
            const hitLanded = resolveMonsterAttack(
              G,
              p.attacker || { name: 'Proyectil abisal', archetype: 'acolyte' },
              p.dmg,
              kd,
              {
                kind: 'combat',
                contactPt: p.pos.clone(),
                sweepDir: kd,
                weaponKind: 'magic'
              }
            );
            if (hitLanded) {
              Phys.applyKnockbackToPlayer(G, kd.x, kd.z, p.knockback);
              if (p.applyPoison) G.status.poison = Math.max(G.status.poison, 4);
            }
          }
          Gfx.spawnBurst(p.pos, p.color, 6, { speed: 4.2, yOffset: 0.5 });
          remove = true;
        }
      }

      if (remove) {
        worldGroup.remove(p.mesh);
        p.mesh.traverse((o) => {
          if (o.geometry) o.geometry.dispose();
          if (o.material) o.material.dispose();
        });
        G.projectiles.splice(i, 1);
      }
    }

    // Update hazard pools
    for (let i = G.hazards.length - 1; i >= 0; i--) {
      const h = G.hazards[i];
      h.life -= dt;
      h.tickTimer -= dt;
      h.mesh.material.opacity = Math.min(0.45, (h.life / h.maxLife) * 0.5);

      if (h.tickTimer <= 0) {
        h.tickTimer = 0.65;
        if (h.fromPlayer) {
          for (let j = G.enemies.length - 1; j >= 0; j--) {
            const e = G.enemies[j];
            if (Math.hypot(e.pos.x - h.pos.x, e.pos.z - h.pos.z) <= h.radius + 0.4) {
              e.slowTimer = Math.max(e.slowTimer || 0, 0.8);
              damageEnemy(G, e, h.dmgPerTick, null, 0, false);
            }
          }
        } else {
          if (Math.hypot(G.playerPos.x - h.pos.x, G.playerPos.z - h.pos.z) <= h.radius + Cfg.PHYSICS.playerRadius && G.iFrames <= 0 && (G.hopHeight || 0) <= Cfg.PHYSICS.jumpClearHeight) {
            hooks.damageHero(h.dmgPerTick, 'Esporas tóxicas');
            G.status.poison = Math.max(G.status.poison, 3);
          }
        }
      }

      if (h.life <= 0) {
        worldGroup.remove(h.mesh);
        h.mesh.geometry.dispose();
        h.mesh.material.dispose();
        G.hazards.splice(i, 1);
      }
    }
  }

  // ==================== TELEGRAPHED ATTACK SYSTEM ====================
  function createTelegraph(G, opts) {
    const worldGroup = Gfx.getWorldGroup();
    const {
      shape = 'circle', // 'circle' | 'line'
      pos,
      dir = new THREE.Vector3(0, 0, 1),
      radius = 2.6,
      length = 7.0,
      width = 2.0,
      duration = 0.75,
      color = 0xef4444,
      onComplete
    } = opts;

    const grp = new THREE.Group();
    grp.position.set(pos.x, 0.04, pos.z);

    let fillMesh = null;
    if (shape === 'line') {
      grp.rotation.y = Math.atan2(dir.x, dir.z);
      const borderMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false });
      const bg = new THREE.Mesh(new THREE.PlaneGeometry(width, length), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false }));
      bg.rotation.x = -Math.PI / 2;
      bg.position.z = length * 0.5;
      grp.add(bg);

      fillMesh = new THREE.Mesh(new THREE.PlaneGeometry(width, length), borderMat);
      fillMesh.rotation.x = -Math.PI / 2;
      fillMesh.position.z = length * 0.5;
      fillMesh.scale.set(1, 0.05, 1);
      grp.add(fillMesh);
    } else {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(radius * 0.88, radius, 28),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })
      );
      ring.rotation.x = -Math.PI / 2;
      grp.add(ring);

      fillMesh = new THREE.Mesh(
        new THREE.CircleGeometry(radius * 0.9, 24),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false })
      );
      fillMesh.rotation.x = -Math.PI / 2;
      fillMesh.scale.setScalar(0.05);
      grp.add(fillMesh);
    }

    worldGroup.add(grp);
    Aud.SFX.telegraph();

    G.telegraphs.push({
      mesh: grp,
      fillMesh,
      shape,
      elapsed: 0,
      duration,
      onComplete
    });
  }

  function updateTelegraphs(G, dt) {
    const worldGroup = Gfx.getWorldGroup();
    for (let i = G.telegraphs.length - 1; i >= 0; i--) {
      const t = G.telegraphs[i];
      t.elapsed += dt;
      const prog = Math.min(1, t.elapsed / t.duration);

      if (t.shape === 'line') {
        t.fillMesh.scale.set(1, Math.max(0.05, prog), 1);
        t.fillMesh.material.opacity = 0.2 + prog * 0.42;
      } else {
        const s = Math.max(0.05, prog);
        t.fillMesh.scale.setScalar(s);
        t.fillMesh.material.opacity = 0.18 + prog * 0.34;
      }

      if (t.elapsed >= t.duration) {
        worldGroup.remove(t.mesh);
        t.mesh.traverse((o) => {
          if (o.geometry) o.geometry.dispose();
          if (o.material) o.material.dispose();
        });
        G.telegraphs.splice(i, 1);
        if (t.onComplete) t.onComplete();
      }
    }
  }

  // ==================== SWEPT-BLADE WEAPON CONTACT PHYSICS ====================
  function distSqPointSegmentXZ(px, pz, ax, az, bx, bz) {
    const abx = bx - ax;
    const abz = bz - az;
    const lenSq = abx * abx + abz * abz;
    if (lenSq <= 0.00001) {
      const dx = px - ax;
      const dz = pz - az;
      return { d2: dx * dx + dz * dz, cx: ax, cz: az };
    }
    let t = ((px - ax) * abx + (pz - az) * abz) / lenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const cx = ax + abx * t;
    const cz = az + abz * t;
    const dx = px - cx;
    const dz = pz - cz;
    return { d2: dx * dx + dz * dz, cx, cz };
  }

  function startActiveSwing(G, opts) {
    if (!G) return null;
    G.activeSwings = G.activeSwings || [];
    const dur = Math.max(0.16, opts.duration || 0.34);
    const activeStart = opts.activeStart !== undefined ? opts.activeStart : ((Cfg.COMBAT && Cfg.COMBAT.swingActiveStart) || 0.22);
    const activeEnd = opts.activeEnd !== undefined ? opts.activeEnd : ((Cfg.COMBAT && Cfg.COMBAT.swingActiveEnd) || 0.68);
    if (opts.rig) {
      opts.rig.attackDur = dur;
      opts.rig.attackAnim = 1.0;
    }
    const sw = Object.assign({
      elapsed: 0,
      duration: dur,
      activeStart,
      activeEnd,
      slashSpawned: false,
      hitSet: new Set(),
      prevSeg: null,
      bladeRadius: 0.38
    }, opts);
    G.activeSwings.push(sw);
    return sw;
  }

  function startCompanionSwing(G, comp, targetEnemy, dmg) {
    if (!G || !comp || !comp.rig) return;
    comp.comboFlip = !comp.comboFlip;
    const dir = targetEnemy ? targetEnemy.pos.clone().sub(comp.pos).setY(0).normalize() : new THREE.Vector3(0, 0, 1);
    startActiveSwing(G, {
      owner: 'ally',
      attacker: comp,
      rig: comp.rig,
      posRef: comp.pos,
      facing: dir,
      range: 2.35,
      dmg,
      knockForce: 2.8,
      color: 0x34d399,
      isCrit: false,
      duration: 0.3,
      activeStart: 0.16,
      activeEnd: 0.72,
      comboFlip: comp.comboFlip
    });
  }

  function testHeroOrAllySwing(G, sw, seg, bladeSweep) {
    const origin = sw.posRef || G.playerPos;
    const bladeR = sw.bladeRadius || 0.38;
    const maxR = (sw.range || 2.8) + 0.55;
    const faceDir = sw.facing || G.playerFacing;
    const weaponKind = getWeaponImpactKind(sw.rig, sw);
    const tangentWeight = weaponKind === 'slash' ? 0.34 : (weaponKind === 'blunt' ? 0.18 : 0.08);
    const sweepSide = sw.comboFlip ? -1 : 1;

    let sweepDir;
    if (bladeSweep && bladeSweep.lengthSq() > 0.0004) {
      sweepDir = bladeSweep.clone().normalize();
    } else {
      sweepDir = new THREE.Vector3(-faceDir.z * sweepSide, 0, faceDir.x * sweepSide).normalize();
    }

    for (let i = G.enemies.length - 1; i >= 0; i--) {
      const e = G.enemies[i];
      if (!e || e.hp <= 0 || sw.hitSet.has(e)) continue;
      const bodyR = Phys.bodyRadius(e) + bladeR;
      const toE = e.pos.clone().sub(origin).setY(0);
      const dist = toE.length();
      if (dist > maxR + bodyR) continue;

      let hit = false;
      let contactX = e.pos.x;
      let contactZ = e.pos.z;

      if (seg && sw.prevSeg) {
        for (let step = 0; step <= 2; step++) {
          const u = step / 2;
          const ax = sw.prevSeg.a.x + (seg.a.x - sw.prevSeg.a.x) * u;
          const az = sw.prevSeg.a.z + (seg.a.z - sw.prevSeg.a.z) * u;
          const bx = sw.prevSeg.b.x + (seg.b.x - sw.prevSeg.b.x) * u;
          const bz = sw.prevSeg.b.z + (seg.b.z - sw.prevSeg.b.z) * u;
          const res = distSqPointSegmentXZ(e.pos.x, e.pos.z, ax, az, bx, bz);
          if (res.d2 <= bodyR * bodyR) {
            hit = true;
            contactX = res.cx;
            contactZ = res.cz;
            break;
          }
        }
      } else if (seg) {
        const res = distSqPointSegmentXZ(e.pos.x, e.pos.z, seg.a.x, seg.a.z, seg.b.x, seg.b.z);
        if (res.d2 <= bodyR * bodyR) {
          hit = true;
          contactX = res.cx;
          contactZ = res.cz;
        }
      }

      // Close-quarters guard check right in front of the hilt
      if (!hit && dist <= 1.25 + Phys.bodyRadius(e) * 0.55) {
        const dir = dist > 0.01 ? toE.clone().normalize() : faceDir;
        if (dir.dot(faceDir) >= 0.15 || dist < 1.05) {
          hit = true;
          contactX = (origin.x + e.pos.x) * 0.5;
          contactZ = (origin.z + e.pos.z) * 0.5;
        }
      }

      if (hit) {
        sw.hitSet.add(e);
        const radialDir = dist > 0.01 ? toE.normalize() : faceDir.clone();
        const knockDir = radialDir.clone().multiplyScalar(1 - tangentWeight).addScaledVector(sweepDir, tangentWeight);
        if (knockDir.lengthSq() > 0.0001) knockDir.normalize();
        else knockDir.copy(radialDir);

        const effScale = (e.rig && e.rig.scale) ? e.rig.scale : 1.0;
        const rawSegY = seg ? (seg.a.y + seg.b.y) * 0.5 : 0.95;
        const segY = Math.max(0.55, Math.min(1.55 * effScale, rawSegY));
        const contactPt = new THREE.Vector3(contactX, (e.hopHeight || 0) + segY, contactZ);

        const dmgOpts = {
          contactPt,
          sweepDir,
          weaponKind,
          sweepSide,
          hitColor: sw.color
        };
        if (sw.owner === 'ally') {
          dmgOpts.fromAlly = true;
          dmgOpts.noHeroCrit = true;
          dmgOpts.undodgeable = true;
        }
        damageEnemy(G, e, sw.dmg, knockDir, sw.knockForce || 5, !!sw.isCrit, 0, dmgOpts);

        const targetMat = getTargetSurfaceMaterial(e, G.floor);
        if (sw.owner === 'player' && G.dashTime <= 0 && G.playerVel && (e.isBoss || e.archetype === 'brute' || targetMat === 'metal')) {
          G.playerVel.x -= radialDir.x * 1.4;
          G.playerVel.z -= radialDir.z * 1.4;
        }
        if (sw.owner === 'player') {
          addShake(G, sw.shake || 0.12);
        }
      }
    }
  }

  function testEnemySwing(G, sw, seg, bladeSweep) {
    const e = sw.attacker;
    if (!e || e.hp <= 0 || sw.hitSet.has('player') || G.iFrames > 0) return;
    const jumped = (G.hopHeight || 0) > Cfg.PHYSICS.jumpClearHeight;
    if (jumped) return;

    const pR = Cfg.PHYSICS.playerRadius + (sw.bladeRadius || 0.36);
    let hit = false;
    let contactX = G.playerPos.x;
    let contactZ = G.playerPos.z;
    if (seg && sw.prevSeg) {
      for (let step = 0; step <= 2; step++) {
        const u = step / 2;
        const ax = sw.prevSeg.a.x + (seg.a.x - sw.prevSeg.a.x) * u;
        const az = sw.prevSeg.a.z + (seg.a.z - sw.prevSeg.a.z) * u;
        const bx = sw.prevSeg.b.x + (seg.b.x - sw.prevSeg.b.x) * u;
        const bz = sw.prevSeg.b.z + (seg.b.z - sw.prevSeg.b.z) * u;
        const res = distSqPointSegmentXZ(G.playerPos.x, G.playerPos.z, ax, az, bx, bz);
        if (res.d2 <= pR * pR) {
          hit = true;
          contactX = res.cx;
          contactZ = res.cz;
          break;
        }
      }
    } else if (seg) {
      const res = distSqPointSegmentXZ(G.playerPos.x, G.playerPos.z, seg.a.x, seg.a.z, seg.b.x, seg.b.z);
      if (res.d2 <= pR * pR) {
        hit = true;
        contactX = res.cx;
        contactZ = res.cz;
      }
    }

    let groundSlamHit = false;
    if (!hit && sw.isHeavySlam && sw.strikePos) {
      const dPlayer = Math.hypot(G.playerPos.x - sw.strikePos.x, G.playerPos.z - sw.strikePos.z);
      if (dPlayer <= (sw.slamRadius || 2.15) * 0.88 + Cfg.PHYSICS.playerRadius * 0.7) {
        hit = true;
        groundSlamHit = true;
        contactX = G.playerPos.x;
        contactZ = G.playerPos.z;
      }
    }

    if (!hit) return;
    sw.hitSet.add('player');
    const radial = G.playerPos.clone().sub(e.pos).setY(0);
    if (radial.lengthSq() > 0.001) radial.normalize();
    else radial.set(0, 0, 1);

    const sweepSide = sw.comboFlip ? -1 : 1;
    let sweepDir;
    if (bladeSweep && bladeSweep.lengthSq() > 0.0004) {
      sweepDir = bladeSweep.clone().normalize();
    } else {
      sweepDir = new THREE.Vector3(-radial.z * sweepSide, 0, radial.x * sweepSide).normalize();
    }
    const dir = radial.clone().multiplyScalar(0.78).addScaledVector(sweepDir, 0.22);
    if (dir.lengthSq() > 0.0001) dir.normalize();
    else dir.copy(radial);

    const hitY = groundSlamHit ? 0.55 : (seg ? Math.max(0.55, Math.min(1.5, (seg.a.y + seg.b.y) * 0.5)) : 0.95);
    const contactPt = new THREE.Vector3(contactX, (G.hopHeight || 0) + hitY, contactZ);
    const weaponKind = getWeaponImpactKind(e.rig, sw);

    if (resolveMonsterAttack(G, e, sw.dmg || e.dmg, dir, {
      kind: 'combat',
      contactPt,
      sweepDir,
      weaponKind,
      blunt: !!(sw.isHeavySlam || e.archetype === 'brute' || e.isBoss),
      sweepSide
    })) {
      const isBrute = e.archetype === 'brute';
      const bleedProb = (e.affix && e.affix.id === 'sanguinario') ? 1.0 : (e.isBoss ? 0.38 : 0.25);
      if (Math.random() < bleedProb) {
        G.status.bleed = Math.max(G.status.bleed || 0, 4.5);
      }
      if (e.affix && e.affix.id === 'toxico') {
        G.status.poison = Math.max(G.status.poison || 0, 3.5);
      }
      if (e.archetype === 'vampire') {
        e.hp = Math.min(e.maxHp, e.hp + 2);
        hooks.showFloatText(e.pos, '+2 Drenaje', '#fb7185');
      }
      if (e.archetype === 'zombie' && Math.random() < 0.3) {
        G.status.poison = Math.max(G.status.poison || 0, 2.5);
      }
      Phys.applyKnockbackToPlayer(G, dir.x, dir.z, e.isBoss || isBrute ? 9.2 : 5.5);
      addShake(G, e.isBoss || isBrute ? 0.35 : 0.2);
    }
  }

  function updateActiveSwings(G, dt) {
    if (!G || !G.activeSwings || !G.activeSwings.length) return;
    for (let i = G.activeSwings.length - 1; i >= 0; i--) {
      const sw = G.activeSwings[i];
      sw.elapsed += dt;
      const p = Math.min(1, sw.elapsed / sw.duration);
      const rig = sw.rig;
      const seg = rig ? Gfx.getWeaponWorldSegment(rig, sw.range) : null;
      const bladeSweep = (seg && sw.prevSeg) ? seg.b.clone().sub(sw.prevSeg.b).setY(0) : null;

      if (p >= sw.activeStart && p <= sw.activeEnd) {
        if (!sw.slashSpawned) {
          sw.slashSpawned = true;
          const basePos = sw.posRef || (sw.attacker ? sw.attacker.pos : G.playerPos);
          const ang = sw.facing ? Math.atan2(sw.facing.x, sw.facing.z) : (rig ? rig.root.rotation.y : 0);
          Gfx.spawnSlashArc(basePos, ang, (sw.range || 2.6) * 0.92, sw.color || 0xf97316, !!sw.comboFlip);
          if (sw.isHeavySlam && sw.strikePos) {
            Gfx.spawnShockwaveRing(sw.strikePos, sw.slamRadius || 2.3, sw.color || 0xf97316, 0.24);
          }
        }
        if (sw.owner === 'enemy') testEnemySwing(G, sw, seg, bladeSweep);
        else testHeroOrAllySwing(G, sw, seg, bladeSweep);
      }

      if (seg) sw.prevSeg = { a: seg.a.clone(), b: seg.b.clone() };
      if (sw.elapsed >= sw.duration) {
        G.activeSwings.splice(i, 1);
      }
    }
  }

  // ==================== PLAYER COMBAT ACTIONS ====================
  function meleeArcHit(G, range, arcDeg, dmg, knockForce, color, isCrit) {
    const minCos = Math.cos(((arcDeg * 0.5) * Math.PI) / 180);
    const facingAngle = Math.atan2(G.playerFacing.x, G.playerFacing.z);
    Gfx.spawnSlashArc(G.playerPos, facingAngle, range * 0.92, color, (G.comboStep % 2) === 1);

    let hits = 0;
    for (let i = G.enemies.length - 1; i >= 0; i--) {
      const e = G.enemies[i];
      const toE = e.pos.clone().sub(G.playerPos);
      toE.y = 0;
      const dist = toE.length();
      if (dist <= range + Phys.bodyRadius(e) * 0.7) {
        const dir = dist > 0.01 ? toE.normalize() : G.playerFacing.clone();
        const dot = dir.dot(G.playerFacing);
        if (dot >= minCos || dist < 1.25) {
          damageEnemy(G, e, dmg, dir, knockForce, isCrit);
          hits++;
        }
      }
    }
    return hits;
  }

  function performAttack(G, isSkill = false, isSacrifice = false) {
    if (!G.running || G.paused || G.fallingInPit) return;
    if (G.mode === 'overlord' && G.overlordPhase === 'tactical') return;

    const isOv = G.mode === 'overlord';
    const cls = isOv ? G.overlordType : G.heroClass;
    const baseDmg = isOv ? G.overlordType.avatarDmg : totalHeroDmg(G);
    if (!isOv && G.nextHitBonus) G.nextHitBonus = 0;

    if (isSacrifice) {
      if (isOv) return;
      if (G.sacrificeCd > 0) return;
      let costLabel = '¡PROEZA!';
      let costCol = '#facc15';
      if (G.xp >= 1) {
        G.xp -= 1;
        costLabel = '¡PROEZA! (-1 XP)';
      } else if (G.hp > 2) {
        G.hp -= 2;
        costLabel = '¡PROEZA! (-2 HP)';
        costCol = '#ef4444';
      } else {
        hooks.logMsg('Necesitas 1 XP o más de 2 HP para realizar una Proeza ⚡.');
        return;
      }
      G.sacrificeCd = 2.5;
      G.hitstopTimer = 0.045;
      addShake(G, 0.35);
      Aud.SFX.crit();
      if (G.playerRig) {
        if (isSkill) G.playerRig.skillAnim = 1;
        else G.playerRig.attackAnim = 1.0;
      }
      Gfx.spawnBurst(G.playerPos, 0xef4444, 18, { speed: 7.5 });
      Gfx.spawnShockwaveRing(G.playerPos, 5.2, 0xfacc15, 0.38);
      hooks.showFloatText(G.playerPos, costLabel, costCol);

      for (let i = G.enemies.length - 1; i >= 0; i--) {
        const e = G.enemies[i];
        const d = e.pos.distanceTo(G.playerPos);
        if (d <= 5.2) {
          const kd = e.pos.clone().sub(G.playerPos).setY(0).normalize();
          const featDmg = Math.round(baseDmg * (e.isBoss ? 1.65 : 2.2));
          damageEnemy(G, e, featDmg, kd, 10.5, true, 0, { undodgeable: true });
        }
      }
      hooks.updateHUD();
      return;
    }

    if (isSkill) {
      if (G.skillCd > 0) return;
      G.skillCd = cls.skillCd || 4.0;
      if (G.playerRig) {
        if (isSkill) G.playerRig.skillAnim = 1;
        else G.playerRig.attackAnim = 1.0;
      }

      if (isOv) {
        if (G.overlordType.id === 'arquitecto') {
          Aud.SFX.heavySlam();
          addShake(G, 0.45);
          G.hitstopTimer = 0.045;
          Gfx.spawnShockwaveRing(G.playerPos, 6.0, 0xd97706, 0.42);
          for (let i = G.enemies.length - 1; i >= 0; i--) {
            const e = G.enemies[i];
            if (e.pos.distanceTo(G.playerPos) <= 6.0) {
              const kd = e.pos.clone().sub(G.playerPos).setY(0).normalize();
              damageEnemy(G, e, Math.round(baseDmg * 1.8), kd, 12, true);
            }
          }
        } else {
          // Tejedora teleport + nova
          Aud.SFX.crit();
          Gfx.spawnShockwaveRing(G.playerPos, 3.6, 0xa855f7, 0.3);
          const nx = G.playerPos.x + G.playerFacing.x * 4.5;
          const nz = G.playerPos.z + G.playerFacing.z * 4.5;
          const dest = Phys.resolveWalkablePosition(G, G.playerPos, new THREE.Vector3(nx, 0, nz), 0.5, false);
          G.playerPos.x = dest.x;
          G.playerPos.z = dest.z;
          Gfx.spawnShockwaveRing(G.playerPos, 4.8, 0xc084fc, 0.35);
          for (let i = G.enemies.length - 1; i >= 0; i--) {
            const e = G.enemies[i];
            if (e.pos.distanceTo(G.playerPos) <= 4.8) {
              const kd = e.pos.clone().sub(G.playerPos).setY(0).normalize();
              damageEnemy(G, e, Math.round(baseDmg * 1.65), kd, 8, true);
            }
          }
        }
        hooks.updateHUD();
        return;
      }

      if (cls.id === 'sin_maestro') {
        Aud.SFX.slash();
        if (Math.random() < 0.5) {
          hooks.healPlayer(2);
          hooks.logMsg('El Sin Maestro recuerda una cura que no le enseñaron.');
        } else {
          startActiveSwing(G, {
            owner: 'player',
            rig: G.playerRig,
            posRef: G.playerPos,
            facing: G.playerFacing.clone(),
            range: 2.8,
            dmg: Math.round(baseDmg * 1.3),
            knockForce: 6,
            color: 0xf97316,
            isCrit: false,
            duration: 0.28,
            comboFlip: (G.comboStep % 2) === 1
          });
          hooks.logMsg('El Sin Maestro improvisa un tajo.');
        }
        hooks.updateHUD();
        return;
      }
      if (cls.id === 'pielcambiante') {
        if (G.beastForm) {
          G.skillCd = 0;
          hooks.logMsg('La Forma de Hollín se suelta sola cuando ya no hay pelea.');
        } else if (hooks.onTransform) {
          Aud.SFX.crit();
          hooks.onTransform(true);
        }
        hooks.updateHUD();
        return;
      }
      if (cls.id === 'vigia') {
        Aud.SFX.magicBolt();
        G.revealTraps = true;
        hooks.logMsg('El Vigía lee el hollín: las trampillas quedan a la vista.');
        spawnProjectile(G, { fromPlayer: true, pos: G.playerPos, dir: G.playerFacing.clone(), speed: 18, dmg: Math.round(baseDmg * 1.4), color: 0xe7e5e4, radius: 0.32, maxDist: 12, knockback: 5, kind: 'orb' });
        hooks.updateHUD();
        return;
      }
      if (cls.id === 'centinela') {
        Aud.SFX.heavySlam();
        G.iFrames = Math.max(G.iFrames, 0.45);
        startActiveSwing(G, {
          owner: 'player',
          rig: G.playerRig,
          posRef: G.playerPos,
          facing: G.playerFacing.clone(),
          range: 3.45,
          dmg: Math.round(baseDmg * 1.4),
          knockForce: 10,
          color: 0xfde68a,
          isCrit: false,
          duration: 0.36,
          shake: 0.16,
          comboFlip: false
        });
        hooks.updateHUD();
        return;
      }
      if (cls.id === 'cantor') {
        Aud.SFX.slash();
        for (let i = G.enemies.length - 1; i >= 0; i--) {
          const e = G.enemies[i];
          if (e.pos.distanceTo(G.playerPos) <= 6 && (e.archetype === 'zombie' || e.archetype === 'vampire' || e.isElite)) e.slowTimer = Math.max(e.slowTimer || 0, 2.4);
        }
        startActiveSwing(G, {
          owner: 'player',
          rig: G.playerRig,
          posRef: G.playerPos,
          facing: G.playerFacing.clone(),
          range: 3.2,
          dmg: baseDmg,
          knockForce: 5,
          color: 0xe2e8f0,
          isCrit: false,
          duration: 0.3,
          comboFlip: (G.comboStep % 2) === 1
        });
        hooks.updateHUD();
        return;
      }

      // Hero Class Skills
      if (cls.id === 'cenizero') {
        Aud.SFX.heavySlam();
        addShake(G, 0.38);
        G.hitstopTimer = 0.04;
        Gfx.spawnShockwaveRing(G.playerPos, 4.9, 0xf97316, 0.38);
        Gfx.spawnBurst(G.playerPos, 0xea580c, 16, { speed: 7 });
        for (let i = G.enemies.length - 1; i >= 0; i--) {
          const e = G.enemies[i];
          if (e.pos.distanceTo(G.playerPos) <= 4.9) {
            const kd = e.pos.clone().sub(G.playerPos).setY(0).normalize();
            damageEnemy(G, e, Math.round(baseDmg * 1.65), kd, 11.5, true);
          }
        }
      } else if (cls.id === 'rastreacriptas') {
        Aud.SFX.crit();
        G.iFrames = Math.max(G.iFrames, 0.3);
        const startPos = G.playerPos.clone();
        const steps = 6;
        let cur = startPos.clone();
        for (let s = 1; s <= steps; s++) {
          const next = new THREE.Vector3(
            startPos.x + G.playerFacing.x * (s * 0.65),
            0,
            startPos.z + G.playerFacing.z * (s * 0.65)
          );
          if (Phys.isPointWalkable(G, next.x, next.z, 0.45, true)) {
            cur = next;
            Gfx.spawnAfterimage(cur, G.playerRotY, 0x38bdf8, 0.95);
          } else {
            break;
          }
        }
        G.playerPos.x = cur.x;
        G.playerPos.z = cur.z;
        Gfx.spawnShockwaveRing(G.playerPos, 3.6, 0x38bdf8, 0.28);
        for (let i = G.enemies.length - 1; i >= 0; i--) {
          const e = G.enemies[i];
          if (e.pos.distanceTo(G.playerPos) <= 3.8 || e.pos.distanceTo(startPos) <= 2.4) {
            const kd = e.pos.clone().sub(G.playerPos).setY(0).normalize();
            damageEnemy(G, e, Math.round(baseDmg * 1.75), kd, 6.5, true);
          }
        }
      } else if (cls.id === 'tejedor') {
        Aud.SFX.magicBolt();
        spawnProjectile(G, {
          fromPlayer: true,
          pos: G.playerPos,
          dir: G.playerFacing.clone(),
          speed: 17,
          dmg: Math.round(baseDmg * 1.65),
          color: 0xc084fc,
          radius: 0.55,
          maxDist: 10.5,
          knockback: 8.5,
          kind: 'rune_bomb',
          splashRadius: 4.5
        });
      } else if (cls.id === 'boticaria') {
        Aud.SFX.potion();
        hooks.healPlayer(3);
        if (G.companion) hooks.logMsg('El frasco también alcanza a tu compañero.');
        G.status.poison = 0;
        G.status.curse = false;
        G.status.bleed = 0;
        Gfx.spawnShockwaveRing(G.playerPos, 3.8, 0x4ade80, 0.34);
        spawnProjectile(G, {
          fromPlayer: true,
          pos: G.playerPos,
          dir: G.playerFacing.clone(),
          speed: 13,
          dmg: Math.round(baseDmg * 1.55),
          color: 0x22c55e,
          radius: 0.42,
          maxDist: 9.0,
          targetDist: 5.5,
          knockback: 7.0,
          kind: 'flask',
          splashRadius: 3.8
        });
      }
      hooks.updateHUD();
      return;
    }

    // Primary Attack
    if (G.attackCd > 0) return;
    G.attackCd = cls.attackCd || 0.38;
    G.comboStep = (G.comboStep + 1) % 3;
    const wepReach = (!isOv && G.equipment && G.equipment.weapon && G.equipment.weapon.reach) || 0;

    if (G.beastForm && Cfg.SHAPE) {
      Aud.SFX.slash();
      applyAttackLunge(G, 6.2);
      startActiveSwing(G, {
        owner: 'player',
        rig: G.playerRig,
        posRef: G.playerPos,
        facing: G.playerFacing.clone(),
        range: Cfg.SHAPE.beastRange,
        dmg: baseDmg,
        knockForce: 8,
        color: 0xf97316,
        isCrit: false,
        duration: 0.3,
        shake: 0.16,
        comboFlip: (G.comboStep % 2) === 1
      });
      hooks.updateHUD();
      return;
    }

    if (cls.attackType === 'cleave' || cls.attackType === 'colossus_slam') {
      Aud.SFX[cls.attackType === 'colossus_slam' ? 'heavySlam' : 'slash']();
      applyAttackLunge(G, cls.attackType === 'colossus_slam' ? 4.8 : 5.4);
      const effRange = Math.max(cls.range || 3.2, wepReach + 0.45);
      startActiveSwing(G, {
        owner: 'player',
        rig: G.playerRig,
        posRef: G.playerPos,
        facing: G.playerFacing.clone(),
        range: effRange,
        dmg: baseDmg,
        knockForce: cls.knockback,
        color: cls.color || cls.avatarColor,
        isCrit: false,
        duration: cls.attackType === 'colossus_slam' ? 0.42 : 0.34,
        shake: 0.14,
        comboFlip: (G.comboStep % 2) === 1
      });
    } else if (cls.attackType === 'dagger') {
      Aud.SFX.dagger();
      applyAttackLunge(G, 4.2);
      const isThird = G.comboStep === 2;
      const effRange = Math.max(cls.range || 2.8, wepReach + 0.35);
      startActiveSwing(G, {
        owner: 'player',
        rig: G.playerRig,
        posRef: G.playerPos,
        facing: G.playerFacing.clone(),
        range: effRange,
        dmg: isThird ? Math.round(baseDmg * 1.25) : baseDmg,
        knockForce: cls.knockback,
        color: cls.color || 0x38bdf8,
        isCrit: isThird,
        duration: 0.24,
        shake: 0.08,
        comboFlip: (G.comboStep % 2) === 1
      });
      if (isThird) {
        spawnProjectile(G, {
          fromPlayer: true,
          pos: G.playerPos,
          dir: G.playerFacing.clone(),
          speed: 22,
          dmg: Math.max(2, Math.round(baseDmg * 0.75)),
          color: 0x7dd3fc,
          radius: 0.32,
          maxDist: 9.5,
          knockback: 3.5,
          kind: 'knife'
        });
      }
    } else {
      if (G.playerRig) {
        G.playerRig.attackDur = Math.min(0.38, cls.attackCd || 0.36);
        G.playerRig.attackAnim = 1.0;
      }
    }

    if (cls.attackType === 'arcane_bolt') {
      Aud.SFX.magicBolt();
      spawnProjectile(G, {
        fromPlayer: true,
        pos: G.playerPos,
        dir: G.playerFacing.clone(),
        speed: cls.projSpeed,
        dmg: baseDmg,
        color: 0xa855f7,
        radius: 0.34,
        maxDist: cls.range,
        knockback: cls.knockback,
        kind: 'orb'
      });
    } else if (cls.attackType === 'alch_flask') {
      Aud.SFX.flaskThrow();
      spawnProjectile(G, {
        fromPlayer: true,
        pos: G.playerPos,
        dir: G.playerFacing.clone(),
        speed: cls.projSpeed,
        dmg: baseDmg,
        color: 0x22c55e,
        radius: 0.3,
        maxDist: cls.range,
        targetDist: 6.2,
        knockback: cls.knockback,
        kind: 'flask',
        splashRadius: cls.splashRadius
      });
    } else if (cls.attackType === 'sovereign_fan') {
      Aud.SFX.magicBolt();
      const baseAng = Math.atan2(G.playerFacing.x, G.playerFacing.z);
      [-0.22, 0, 0.22].forEach((off) => {
        const a = baseAng + off;
        spawnProjectile(G, {
          fromPlayer: true,
          pos: G.playerPos,
          dir: new THREE.Vector3(Math.sin(a), 0, Math.cos(a)),
          speed: cls.projSpeed,
          dmg: Math.max(2, Math.round(baseDmg * 0.72)),
          color: 0xc084fc,
          radius: 0.34,
          maxDist: cls.range,
          knockback: cls.knockback,
          kind: 'orb'
        });
      });
    }

    hooks.updateHUD();
  }

  // ==================== ENEMY & BOSS TELEGRAPHED AI ====================
  function updateEnemiesAI(G, dt) {
    if (G.mode === 'overlord' && G.overlordPhase === 'tactical') {
      // In Tactical mode, enemies chase AI hero gently
      for (let i = 0; i < G.enemies.length; i++) {
        const e = G.enemies[i];
        const toP = G.playerPos.clone().sub(e.pos).setY(0);
        const dist = toP.length();
        let wishX = 0;
        let wishZ = 0;
        if (dist > 1.8 && dist < 14) {
          toP.normalize();
          wishX = toP.x * e.speed;
          wishZ = toP.z * e.speed;
          e.rotY = Phys.lerpAngle(e.rotY, Math.atan2(toP.x, toP.z), dt * 10);
        }
        Phys.drivePlanar(G, e, wishX, wishZ, dt, e.isBoss ? Cfg.PHYSICS.bossRadius : Cfg.PHYSICS.enemyRadius, false);
        if (e.cd > 0) e.cd -= dt;
        if (dist <= 2.2 && e.cd <= 0) {
          e.cd = e.isBoss ? 1.35 : 1.5;
          resolveMonsterAttack(G, e, e.dmg, toP.clone().normalize());
        }
        if (e.rig) {
          e.rig.root.position.set(e.pos.x, e.hopHeight || 0, e.pos.z);
          e.rig.root.rotation.y = e.rotY;
          const tSpd = e.moveVel ? Math.hypot(e.moveVel.x, e.moveVel.z) : (dist > 1.8 ? e.speed : 0);
          Gfx.updateEntityAnimation(e.rig, tSpd, dt, {
            velX: e.moveVel ? e.moveVel.x : wishX,
            velZ: e.moveVel ? e.moveVel.z : wishZ,
            rotY: e.rotY
          });
        }
      }
      return;
    }

    for (let i = G.enemies.length - 1; i >= 0; i--) {
      const e = G.enemies[i];
      if (e.cd > 0) e.cd -= dt;
      if (e.specialCd > 0) e.specialCd -= dt;
      if (e.slowTimer > 0) e.slowTimer -= dt;
      if (e.emberMark > 0) e.emberMark = Math.max(0, e.emberMark - dt);
      if (e.staggerTimer > 0) e.staggerTimer -= dt;

      // Alchemical Poison Potion (4 dmg/turn)
      if (e.alchPoisonTicks > 0) {
        e.alchPoisonTimer = (e.alchPoisonTimer || 0.95) - dt;
        if (e.alchPoisonTimer <= 0) {
          e.alchPoisonTimer = 0.95;
          e.alchPoisonTicks -= 1;
          Gfx.spawnBurst(e.pos, 0x84cc16, 6, { speed: 3.5, yOffset: 0.7 });
          if (damageEnemy(G, e, 4, null, 0, false, 0, { undodgeable: true })) {
            continue;
          }
        }
      }

      // Enemy Regeneration trait
      if ((e.archetype === 'vampire' || e.archetype === 'werewolf' || (e.affix && e.affix.id === 'regenerador')) && e.hp > 0 && e.hp < e.maxHp) {
        e.regenTimer = (e.regenTimer || 3.4) - dt;
        if (e.regenTimer <= 0) {
          e.regenTimer = 3.4;
          const rAmt = (e.affix && e.affix.id === 'regenerador') ? 2 : 1;
          e.hp = Math.min(e.maxHp, e.hp + rAmt);
          hooks.showFloatText(e.pos, `+${rAmt} Regen`, '#4ade80');
        }
      }

      // Frost Potion freeze skips movement & attack
      if (e.freezeTimer > 0) {
        e.freezeTimer -= dt;
        if (e.rig) {
          e.rig.root.position.copy(e.pos);
          e.rig.root.rotation.y = e.rotY;
        }
        continue;
      }

      // Boss stays on guard inside bossRoom until engaged
      if (e.isBoss && G.floor < 4 && !e.engaged) {
        if (e.rig) {
          e.rig.root.position.set(e.pos.x, e.hopHeight || 0, e.pos.z);
          e.rig.root.rotation.y = e.rotY;
          Gfx.updateEntityAnimation(e.rig, 0, dt, {});
        }
        continue;
      }

      // Enemy Bleed status update (drips + periodic damage)
      if (e.bleedTimer > 0) {
        e.bleedTimer -= dt;
        e.bleedDripTimer = (e.bleedDripTimer || 0) - dt;
        if (e.bleedDripTimer <= 0) {
          e.bleedDripTimer = 0.26;
          Gfx.spawnBloodSpray(e.pos, null, 2, { forward: 0.5, spread: 1.1, up: 0.6, yOffset: 0.65 });
        }
        e.bleedTick = (e.bleedTick || 0.9) - dt;
        if (e.bleedTick <= 0) {
          e.bleedTick = 1.0;
          const bDmg = e.bleedStacks || 1;
          e.hp -= bDmg;
          Aud.SFX.bleedTick();
          hooks.showFloatText(e.pos, `-${bDmg} Sangrado`, '#ef4444');
          if (e.rig) {
            const broke = Gfx.updateBattleDamageVisuals(e.rig, Math.max(0, e.hp) / e.maxHp, e.pos);
            if (broke) Aud.SFX.armorBreak();
          }
          if (e.hp <= 0) {
            killEnemy(G, e, new THREE.Vector3(0, 0, -1), 3.0);
            continue;
          }
        }
        if (e.bleedTimer <= 0) e.bleedStacks = 0;
      }

      const toP = G.playerPos.clone().sub(e.pos).setY(0);
      const dist = toP.length();
      const dirToP = dist > 0.01 ? toP.clone().normalize() : new THREE.Vector3(0, 0, 1);

      let moveSpeed = 0;
      let windupProg = 0;
      let wishX = 0;
      let wishZ = 0;

      if (e.staggerTimer > 0) {
        // Brief physical hit stagger
      } else if (e.aiState === 'windup') {
        e.stateTimer -= dt;
        windupProg = Math.min(1, 1 - e.stateTimer / Math.max(0.1, e.windupDur));
        if (e.stateTimer <= 0) {
          e.aiState = 'recover';
          e.stateTimer = e.isBoss ? 0.45 : 0.4;
          if (e.rig) e.rig.attackAnim = 1.0;
        }
      } else if (e.aiState === 'recover') {
        e.stateTimer -= dt;
        if (e.stateTimer <= 0) e.aiState = 'chase';
      } else {
        // Chase / Pick Attack
        const aggroDist = (G.floor === 4) ? 34 : 14;
        let speedMul = (e.slowTimer > 0) ? 0.72 : 1.0;
        if (e.archetype === 'werewolf' && e.hp <= e.maxHp * 0.5) {
          speedMul *= 1.25;
        }

        // Vampire Crimson Shadow-Dash Thrust
        if (e.archetype === 'vampire' && dist > 2.3 && dist < 8.5 && e.specialCd <= 0) {
          e.aiState = 'windup';
          e.windupDur = 0.56;
          e.stateTimer = 0.56;
          e.specialCd = 4.2;
          e.cd = 1.4;
          e.rotY = Math.atan2(dirToP.x, dirToP.z);
          const snapDir = dirToP.clone();
          createTelegraph(G, {
            shape: 'line',
            pos: e.pos,
            dir: snapDir,
            length: 7.2,
            width: 1.35,
            duration: 0.56,
            color: 0xe11d48,
            onComplete: () => {
              if (e.hp <= 0 || !G.running) return;
              Aud.SFX.dash();
              e.leap = { dir: snapDir.clone(), time: 0.32, speed: 15.5, kind: 'vampire', hit: false };
              e.hopVelY = 4.6;
              e.hopHeight = 0.04;
              e.aiState = 'chase';
            }
          });
        } else if (e.archetype === 'werewolf' && dist > 2.8 && dist < 8.8 && e.specialCd <= 0) {
          // Werewolf Feral Leap Pounce
          e.aiState = 'windup';
          e.windupDur = 0.62;
          e.stateTimer = 0.62;
          e.specialCd = 4.5;
          e.cd = 1.4;
          e.rotY = Math.atan2(dirToP.x, dirToP.z);
          const targetPos = G.playerPos.clone();
          createTelegraph(G, {
            shape: 'circle',
            pos: targetPos,
            radius: 2.35,
            duration: 0.62,
            color: 0xf97316,
            onComplete: () => {
              if (e.hp <= 0 || !G.running) return;
              const toLeap = targetPos.clone().sub(e.pos).setY(0);
              const lDist = Math.max(0.4, toLeap.length());
              const lDir = toLeap.length() > 0.05 ? toLeap.normalize() : dirToP.clone();
              const dur = Math.max(0.28, Math.min(0.5, lDist / 12));
              e.leap = { dir: lDir, time: dur, speed: lDist / dur, kind: 'werewolf', hit: false };
              e.hopVelY = 8.2;
              e.hopHeight = 0.05;
              e.aiState = 'chase';
            }
          });
        } else if ((e.archetype === 'tejedor' || e.archetype === 'acolyte') && dist < 13 && e.cd <= 0) {
          const dur = e.archetype === 'acolyte' ? 0.62 : 0.55;
          e.aiState = 'windup';
          e.windupDur = dur;
          e.stateTimer = dur;
          e.cd = e.archetype === 'acolyte' ? 1.95 : 1.75;
          e.rotY = Math.atan2(dirToP.x, dirToP.z);
          const snapDir = dirToP.clone();
          const projCol = (e.affix && e.affix.color) || (G.floor === 2 ? 0x34d399 : 0xc084fc);
          createTelegraph(G, {
            shape: 'line',
            pos: e.pos,
            dir: snapDir,
            length: 11.5,
            width: 0.9,
            duration: dur,
            color: projCol,
            onComplete: () => {
              if (e.hp <= 0 || !G.running) return;
              Aud.SFX.magicBolt();
              spawnProjectile(G, {
                fromPlayer: false,
                pos: e.pos,
                dir: snapDir,
                speed: 13.5,
                dmg: e.dmg,
                color: projCol,
                radius: 0.35,
                maxDist: 13,
                knockback: 4.5,
                kind: 'orb',
                applyPoison: !!(e.affix && e.affix.id === 'toxico'),
                attacker: e
              });
            }
          });
        } else if (e.archetype === 'pyre' && dist <= 2.3 && !e.detonated) {
          // Volatile Pyre Bearer self-detonation telegraph
          e.detonated = true;
          e.aiState = 'windup';
          e.windupDur = 0.65;
          e.stateTimer = 0.65;
          e.cd = 3.0;
          const snapPos = e.pos.clone();
          createTelegraph(G, {
            shape: 'circle',
            pos: snapPos,
            radius: 2.9,
            duration: 0.65,
            color: 0xf97316,
            onComplete: () => {
              if (e.hp <= 0 || !G.running) return;
              triggerVolatileBlast(G, e.pos.clone(), 2.9, e.dmg, 0xf97316);
              e.hp = 0;
              killEnemy(G, e, new THREE.Vector3(0, 0, -1), 4.0);
            }
          });
        } else if (e.isBoss && dist < 12 && e.specialCd <= 0) {
          triggerBossSpecial(G, e, dirToP);
        } else if (dist <= (e.isBoss ? 3.0 : (e.archetype === 'brute' ? 2.85 : 2.35)) && e.cd <= 0) {
          // Telegraphed Melee Strike (Brutes have wider heavy slams)
          const isBrute = e.archetype === 'brute';
          const dur = e.archetype === 'swarm' ? 0.38 : (e.isBoss ? 0.65 : (isBrute ? 0.72 : 0.52));
          e.aiState = 'windup';
          e.windupDur = dur;
          e.stateTimer = dur;
          e.cd = e.isBoss ? 1.55 : (isBrute ? 1.85 : 1.45);
          e.rotY = Math.atan2(dirToP.x, dirToP.z);

          const strikePos = e.pos.clone().addScaledVector(dirToP, e.isBoss ? 1.35 : (isBrute ? 1.05 : 0.9));
          const hitRad = e.isBoss ? 2.45 : (isBrute ? 2.5 : 1.65);
          const tCol = (e.affix && e.affix.color) || (e.isBoss || isBrute ? 0xf97316 : 0xef4444);
          createTelegraph(G, {
            shape: 'circle',
            pos: strikePos,
            radius: hitRad,
            duration: dur,
            color: tCol,
            onComplete: () => {
              if (e.hp <= 0 || !G.running) return;
              Aud.SFX[isBrute || e.isBoss ? 'heavySlam' : 'slash']();
              startActiveSwing(G, {
                owner: 'enemy',
                attacker: e,
                rig: e.rig,
                posRef: e.pos,
                facing: dirToP.clone(),
                range: hitRad,
                dmg: e.dmg,
                color: tCol,
                duration: isBrute || e.isBoss ? 0.36 : 0.3,
                activeStart: 0.1,
                activeEnd: 0.78,
                isHeavySlam: isBrute || e.isBoss,
                slamRadius: hitRad,
                strikePos: strikePos.clone(),
                bladeRadius: e.isBoss ? 0.52 : 0.4
              });
            }
          });
        } else if ((e.archetype === 'acolyte' || e.archetype === 'tejedor') && dist < 4.5) {
          // Ranged kite backward if player gets too close
          const kb = e.knockVel ? e.knockVel.length() : 0;
          moveSpeed = e.speed * speedMul * 0.85 * (1 - Math.min(0.85, kb / 14));
          wishX = -dirToP.x * moveSpeed;
          wishZ = -dirToP.z * moveSpeed;
          e.rotY = Phys.lerpAngle(e.rotY, Math.atan2(dirToP.x, dirToP.z), dt * 10);
        } else if (dist < aggroDist && dist > ((e.archetype === 'tejedor' || e.archetype === 'acolyte') ? 6.5 : 1.85)) {
          const kb = e.knockVel ? e.knockVel.length() : 0;
          moveSpeed = e.speed * speedMul * (1 - Math.min(0.85, kb / 14));
          wishX = dirToP.x * moveSpeed;
          wishZ = dirToP.z * moveSpeed;
          e.rotY = Phys.lerpAngle(e.rotY, Math.atan2(dirToP.x, dirToP.z), dt * 10);
        } else if (dist < aggroDist) {
          const orbit = e._orbit || (e._orbit = (Math.random() < 0.5 ? -1 : 1));
          const kb = e.knockVel ? e.knockVel.length() : 0;
          moveSpeed = e.speed * speedMul * 0.42 * (1 - Math.min(0.85, kb / 14));
          wishX = -dirToP.z * orbit * moveSpeed;
          wishZ = dirToP.x * orbit * moveSpeed;
          e.rotY = Phys.lerpAngle(e.rotY, Math.atan2(dirToP.x, dirToP.z), dt * 8);
        } else {
          e.rotY = Phys.lerpAngle(e.rotY, Math.atan2(dirToP.x, dirToP.z), dt * 8);
        }
      }

      if (e.leap && e.leap.time > 0) {
        e.leap.time -= dt;
        wishX = e.leap.dir.x * e.leap.speed;
        wishZ = e.leap.dir.z * e.leap.speed;
        moveSpeed = e.leap.speed;
        e.rotY = Math.atan2(e.leap.dir.x, e.leap.dir.z);
        if (Math.random() < dt * 14) Gfx.spawnAfterimage(e.pos, e.rotY, e.leap.kind === 'vampire' ? 0xe11d48 : 0xf97316, 1);
        const clear = (G.hopHeight || 0) > Cfg.PHYSICS.jumpClearHeight;
        const reach = e.leap.kind === 'vampire' ? 1.55 : 2.05;
        if (!e.leap.hit && !clear && G.playerPos.distanceTo(e.pos) <= reach) {
          e.leap.hit = true;
          if (resolveMonsterAttack(G, e, e.dmg, e.leap.dir)) {
            if (e.leap.kind === 'vampire') {
              G.status.bleed = Math.max(G.status.bleed || 0, 4.5);
              e.hp = Math.min(e.maxHp, e.hp + 3);
              hooks.showFloatText(e.pos, '+3 Drenaje', '#fb7185');
            } else {
              Phys.applyKnockbackToPlayer(G, e.leap.dir.x, e.leap.dir.z, 8.0);
              if (Math.random() < 0.75) G.status.bleed = Math.max(G.status.bleed || 0, 4.5);
            }
          }
        }
        if (e.leap.time <= 0) {
          if (e.leap.kind === 'werewolf') {
            Aud.SFX.heavySlam();
            Gfx.spawnShockwaveRing(e.pos, 2.35, 0xf97316, 0.28);
            if (!e.leap.hit && !clear && G.playerPos.distanceTo(e.pos) <= 2.45) {
              e.leap.hit = true;
              if (resolveMonsterAttack(G, e, e.dmg, e.leap.dir)) {
                Phys.applyKnockbackToPlayer(G, e.leap.dir.x, e.leap.dir.z, 8.0);
                if (Math.random() < 0.75) G.status.bleed = Math.max(G.status.bleed || 0, 4.5);
              }
            }
          }
          e.leap = null;
        }
      }

      Phys.drivePlanar(G, e, wishX, wishZ, dt, Phys.bodyRadius(e), false);

      if (e._wallSlammed) {
        const ws = e._wallSlammed;
        e._wallSlammed = null;
        const wNorm = new THREE.Vector3(ws.nx, 0, ws.nz);
        if (Gfx.spawnWallSlamVFX) Gfx.spawnWallSlamVFX(e.pos, wNorm, e.isBoss ? 1.3 : 0.95);
        if (e.rig) Gfx.triggerImpactRecoil(e.rig, wNorm, e.rotY || 0, 1.15, { blunt: true });
        Aud.SFX.hit();
        addShake(G, 0.14);
        if (!e.isBoss) e.staggerTimer = Math.max(e.staggerTimer || 0, 0.24);
        if (ws.speed >= 6.4) {
          const crushDmg = Math.max(1, Math.min(4, Math.round((ws.speed - 5.0) * 0.45)));
          hooks.showFloatText(e.pos, '¡IMPACTO!', '#cbd5e1');
          if (damageEnemy(G, e, crushDmg, wNorm, 0, false, 0, {
            undodgeable: true,
            noHeroCrit: true,
            weaponKind: 'blunt',
            contactPt: e.pos.clone().setY(0.9)
          })) {
            continue;
          }
        }
      }

      if (e.rig) {
        e.rig.root.position.set(e.pos.x, e.hopHeight || 0, e.pos.z);
        e.rig.root.rotation.y = e.rotY;
        const actualMoveSpd = e.moveVel ? Math.hypot(e.moveVel.x, e.moveVel.z) : moveSpeed;
        Gfx.updateEntityAnimation(e.rig, actualMoveSpd, dt, {
          velX: e.moveVel ? e.moveVel.x : wishX,
          velZ: e.moveVel ? e.moveVel.z : wishZ,
          rotY: e.rotY,
          knockSpeed: e.knockVel ? Math.hypot(e.knockVel.x, e.knockVel.z) : 0,
          airborne: (e.hopHeight || 0) > 0.05,
          landSquash: e.landSquash || 0,
          windupProgress: windupProg,
          dashing: !!(e.leap && e.leap.kind === 'vampire'),
          dashDirX: e.leap ? e.leap.dir.x : 0,
          dashDirZ: e.leap ? e.leap.dir.z : 1
        });
      }
    }
  }

  function playBossMechanic(G, boss, dirToP) {
    const mech = boss.mechanic;
    const col = boss.color || 0xf97316;
    if (mech === 'ciclo') {
      const step = (boss.ciclo = ((boss.ciclo || 0) % 4) + 1);
      const names = ['Tos', 'Trago', 'Flanco', 'Embestida'];
      hooks.showFloatText(boss.pos, names[step - 1], '#fecaca');
      if (step === 2) {
        boss.hp = Math.min(boss.maxHp, boss.hp + Math.round(boss.maxHp * 0.08));
        hooks.logMsg(`${boss.name} traga ceniza y se cierra un poco.`);
        return;
      }
      createTelegraph(G, {
        shape: step === 3 ? 'line' : 'circle',
        pos: step === 3 ? boss.pos.clone() : G.playerPos.clone(),
        dir: dirToP.clone(),
        radius: 2.6,
        length: 7,
        width: 1.5,
        duration: 0.7,
        color: 0xfecaca,
        onComplete: () => {
          if (!G.running || boss.hp <= 0) return;
          const hit = step === 3
            ? G.playerPos.distanceTo(boss.pos) < 8
            : G.playerPos.distanceTo(boss.pos) <= 3.2;
          if (!hit || G.iFrames > 0) return;
          hooks.damageHero(boss.dmg + (step === 4 ? 2 : 0), boss.name, dirToP, false, { kind: 'combat' });
          if (step === 1) G.status.poison = Math.max(G.status.poison, 4);
          if (step === 4) Phys.applyKnockbackToPlayer(G, dirToP.x, dirToP.z, 9);
        }
      });
      return;
    }
    if (mech === 'summon' || mech === 'swarm') {
      hooks.spawnBossMinions(boss);
      hooks.showFloatText(boss.pos, '¡Invoca!', '#e9d5ff');
      return;
    }
    if (mech === 'parts' && boss.parts > 0) {
      createTelegraph(G, {
        shape: 'circle', pos: boss.pos.clone(), radius: 3.2, duration: 0.7, color: col,
        onComplete: () => {
          if (!G.running || boss.hp <= 0) return;
          boss.parts -= 1;
          hooks.showFloatText(boss.pos, `Pedazo ${boss.parts}`, '#fde68a');
          if (G.playerPos.distanceTo(boss.pos) <= 3.4 && G.iFrames <= 0) hooks.damageHero(Math.max(2, boss.dmg - 1), boss.name, dirToP, false, { kind: 'combat' });
          if (boss.parts <= 0) hooks.logMsg(`${boss.name} pierde la última pieza y queda torpe.`);
        }
      });
      return;
    }
    if (mech === 'curse') {
      createTelegraph(G, {
        shape: 'circle', pos: G.playerPos.clone(), radius: 2.4, duration: 0.75, color: 0x5eead4,
        onComplete: () => {
          if (G.playerPos.distanceTo(boss.pos) < 14) {
            G.status.curse = true;
            hooks.showFloatText(G.playerPos, 'Maldición', '#5eead4');
          }
        }
      });
      return;
    }
    if (mech === 'denial') {
      spawnHazardPool(G, boss.pos.clone(), 3.2, col, 3.2, 1, 0.7, false);
      hooks.showFloatText(boss.pos, 'Brasas', '#f97316');
      return;
    }
    if (mech === 'duel') {
      const dest = G.playerPos.clone().addScaledVector(dirToP, -1.6);
      const res = Phys.resolveWalkablePosition(G, boss.pos, dest, 0.8, false);
      boss.pos.x = res.x;
      boss.pos.z = res.z;
      Gfx.spawnShockwaveRing(boss.pos, 2.2, col, 0.25);
      return;
    }
    createTelegraph(G, {
      shape: mech === 'charge' ? 'line' : 'circle',
      pos: boss.pos.clone(),
      dir: dirToP.clone(),
      radius: 3.6,
      length: 8,
      width: 1.6,
      duration: 0.7,
      color: col,
      onComplete: () => {
        if (!G.running || boss.hp <= 0) return;
        const hit = mech === 'charge'
          ? Math.abs((G.playerPos.x - boss.pos.x) * dirToP.z - (G.playerPos.z - boss.pos.z) * dirToP.x) < 1.3 && G.playerPos.distanceTo(boss.pos) < 8
          : G.playerPos.distanceTo(boss.pos) <= 3.8;
        if (hit && G.iFrames <= 0 && (G.hopHeight || 0) <= Cfg.PHYSICS.jumpClearHeight) {
          hooks.damageHero(boss.dmg, boss.name, dirToP, false, { kind: 'combat' });
          Phys.applyKnockbackToPlayer(G, dirToP.x, dirToP.z, 8);
        }
      }
    });
  }

  function triggerBossSpecial(G, boss, dirToP) {
    const floor = G.floor;
    boss.aiState = 'windup';
    boss.windupDur = 0.85;
    boss.stateTimer = 0.85;
    boss.specialCd = 4.8;
    boss.rotY = Math.atan2(dirToP.x, dirToP.z);

    if (boss.mechanic) {
      playBossMechanic(G, boss, dirToP);
      return;
    }

    if (floor === 1) {
      // Carcelero: Alternating Slam Circle or Line Charge
      if (Math.random() < 0.5) {
        const snapPos = boss.pos.clone();
        createTelegraph(G, {
          shape: 'circle',
          pos: snapPos,
          radius: 4.3,
          duration: 0.85,
          color: 0xf97316,
          onComplete: () => {
            if (boss.hp <= 0 || !G.running) return;
            Aud.SFX.heavySlam();
            addShake(G, 0.45);
            Gfx.spawnShockwaveRing(snapPos, 4.4, 0xf97316, 0.4);
            if (G.playerPos.distanceTo(snapPos) <= 4.5 && G.iFrames <= 0 && (G.hopHeight || 0) <= Cfg.PHYSICS.jumpClearHeight) {
              hooks.damageHero(boss.dmg + 1, boss.name);
              const kd = G.playerPos.clone().sub(snapPos).setY(0).normalize();
              Phys.applyKnockbackToPlayer(G, kd.x, kd.z, 11);
            }
          }
        });
      } else {
        const snapDir = dirToP.clone();
        createTelegraph(G, {
          shape: 'line',
          pos: boss.pos,
          dir: snapDir,
          length: 9.0,
          width: 2.2,
          duration: 0.78,
          color: 0xf59e0b,
          onComplete: () => {
            if (boss.hp <= 0 || !G.running) return;
            Aud.SFX.heavySlam();
            for (let s = 1; s <= 7; s++) {
              const cand = boss.pos.clone().addScaledVector(snapDir, 1.15);
              const res = Phys.resolveWalkablePosition(G, boss.pos, cand, 0.85, false);
              boss.pos.x = res.x;
              boss.pos.z = res.z;
              Gfx.spawnAfterimage(boss.pos, boss.rotY, 0xf59e0b, 1.3);
              if (G.playerPos.distanceTo(boss.pos) <= 1.9 && G.iFrames <= 0 && (G.hopHeight || 0) <= Cfg.PHYSICS.jumpClearHeight) {
                hooks.damageHero(boss.dmg, boss.name);
                Phys.applyKnockbackToPlayer(G, snapDir.x, snapDir.z, 10);
              }
            }
          }
        });
      }
    } else if (floor === 2) {
      // Matriarca: 3 Toxic Spore Circles around player
      for (let k = 0; k < 3; k++) {
        const off = k === 0 ? new THREE.Vector3(0, 0, 0) : new THREE.Vector3((Math.random() - 0.5) * 6, 0, (Math.random() - 0.5) * 6);
        const targetPos = G.playerPos.clone().add(off);
        createTelegraph(G, {
          shape: 'circle',
          pos: targetPos,
          radius: 2.4,
          duration: 0.9,
          color: 0x10b981,
          onComplete: () => {
            if (boss.hp <= 0 || !G.running) return;
            Aud.SFX.flaskShatter();
            Gfx.spawnBurst(targetPos, 0x34d399, 12, { speed: 5 });
            spawnHazardPool(G, targetPos, 2.3, 0x10b981, 3.2, 1, 1.0, false);
            if (G.playerPos.distanceTo(targetPos) <= 2.5 && G.iFrames <= 0 && (G.hopHeight || 0) <= Cfg.PHYSICS.jumpClearHeight) {
              if (resolveMonsterAttack(G, boss, boss.dmg, null)) {
                G.status.poison = Math.max(G.status.poison, 4);
              }
            }
          }
        });
      }
    } else if (floor === 3) {
      // Inquisidor: Radial 8-orb Arcane Nova
      const snapPos = boss.pos.clone();
      createTelegraph(G, {
        shape: 'circle',
        pos: snapPos,
        radius: 3.4,
        duration: 0.8,
        color: 0xa855f7,
        onComplete: () => {
          if (boss.hp <= 0 || !G.running) return;
          Aud.SFX.crit();
          Gfx.spawnShockwaveRing(snapPos, 3.8, 0xa855f7, 0.35);
          for (let a = 0; a < 8; a++) {
            const ang = (a / 8) * Math.PI * 2;
            spawnProjectile(G, {
              fromPlayer: false,
              pos: snapPos,
              dir: new THREE.Vector3(Math.sin(ang), 0, Math.cos(ang)),
              speed: 11.5,
              dmg: boss.dmg - 1,
              color: 0xc084fc,
              radius: 0.38,
              maxDist: 14,
              knockback: 5,
              kind: 'orb',
              attacker: boss
            });
          }
        }
      });
    } else {
      // Floor 4 Devorador de Ceniza: Meteor Strikes + Magma Nova
      for (let k = 0; k < 4; k++) {
        const targetPos = (k === 0)
          ? G.playerPos.clone()
          : G.playerPos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 9, 0, (Math.random() - 0.5) * 9));
        createTelegraph(G, {
          shape: 'circle',
          pos: targetPos,
          radius: 2.7,
          duration: 0.92,
          color: 0xf97316,
          onComplete: () => {
            if (boss.hp <= 0 || !G.running) return;
            Aud.SFX.heavySlam();
            addShake(G, 0.3);
            Gfx.spawnShockwaveRing(targetPos, 2.8, 0xf97316, 0.32);
            Gfx.spawnBurst(targetPos, 0xea580c, 14, { speed: 7, up: 5 });
            if (G.playerPos.distanceTo(targetPos) <= 2.8 && G.iFrames <= 0 && (G.hopHeight || 0) <= Cfg.PHYSICS.jumpClearHeight) {
              const kd = G.playerPos.clone().sub(targetPos).setY(0).normalize();
              if (resolveMonsterAttack(G, boss, boss.dmg, kd)) {
                Phys.applyKnockbackToPlayer(G, kd.x, kd.z, 9.5);
              }
            }
          }
        });
      }
    }
  }

  function castOffensivePotion(G, type) {
    const isProtected = (e) => (e.affix && e.affix.magicProtected) || (G.floor === 3 && e.isBoss);
    if (type === 'fuego') {
      let center = G.playerPos.clone().addScaledVector(G.playerFacing, 3.6);
      let bestDist = 9.0;
      for (const e of G.enemies) {
        const d = e.pos.distanceTo(G.playerPos);
        if (d < bestDist) {
          bestDist = d;
          center = e.pos.clone();
        }
      }
      Aud.SFX.flaskShatter();
      addShake(G, 0.25);
      Gfx.spawnShockwaveRing(center, 3.9, 0xf97316, 0.34);
      Gfx.spawnBurst(center, 0xf97316, 18, { speed: 7.5, up: 4.5 });
      for (let i = G.enemies.length - 1; i >= 0; i--) {
        const e = G.enemies[i];
        if (e.pos.distanceTo(center) <= 3.9 + (e.isBoss ? 0.5 : 0.2)) {
          if (isProtected(e)) {
            hooks.showFloatText(e.pos, '¡Protección Mágica!', '#818cf8');
          } else {
            const kd = e.pos.clone().sub(center).setY(0).normalize();
            damageEnemy(G, e, 7, kd, 7.5, true, 0, { undodgeable: true });
          }
        }
      }
      hooks.logMsg('Lanzas Poción de Fuego (7 de daño ígneo en área).');
    } else if (type === 'escarcha') {
      Aud.SFX.chronicle();
      Gfx.spawnShockwaveRing(G.playerPos, 6.2, 0x22d3ee, 0.38);
      Gfx.spawnBurst(G.playerPos, 0x22d3ee, 16, { speed: 6.5, up: 3.5 });
      let hits = 0;
      for (const e of G.enemies) {
        if (e.pos.distanceTo(G.playerPos) <= 6.2) {
          if (isProtected(e)) {
            hooks.showFloatText(e.pos, '¡Protección Mágica!', '#818cf8');
          } else {
            e.freezeTimer = Math.max(e.freezeTimer || 0, 3.6);
            hooks.showFloatText(e.pos, '¡CONGELADO!', '#22d3ee');
            hits++;
          }
        }
      }
      hooks.logMsg(`Lanzas Poción de Escarcha (${hits} enemigos congelados).`);
    } else if (type === 'veneno') {
      Aud.SFX.flaskShatter();
      Gfx.spawnShockwaveRing(G.playerPos, 6.2, 0x84cc16, 0.38);
      Gfx.spawnBurst(G.playerPos, 0x84cc16, 16, { speed: 6.5, up: 3.5 });
      let hits = 0;
      for (const e of G.enemies) {
        if (e.pos.distanceTo(G.playerPos) <= 6.2) {
          if (isProtected(e)) {
            hooks.showFloatText(e.pos, '¡Protección Mágica!', '#818cf8');
          } else {
            e.alchPoisonTicks = 3;
            e.alchPoisonTimer = 0.85;
            hooks.showFloatText(e.pos, '¡ENVENENADO!', '#a3e635');
            hits++;
          }
        }
      }
      hooks.logMsg(`Lanzas Poción de Veneno (${hits} enemigos sufrirán 4 daño/turno).`);
    }
  }

  window.Abismo.Combat = {
    setHooks,
    totalHeroDmg,
    totalHeroArmor,
    totalHeroCritChance,
    totalHeroBleedChance,
    addShake,
    computeDamage,
    damageEnemy,
    performAttack,
    startActiveSwing,
    startCompanionSwing,
    updateActiveSwings,
    castOffensivePotion,
    spawnProjectile,
    updateProjectilesAndHazards,
    updateTelegraphs,
    updateEnemiesAI
  };
})();
