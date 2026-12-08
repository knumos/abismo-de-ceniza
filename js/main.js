(function () {
  'use strict';
  window.Abismo = window.Abismo || {};

  const Cfg = window.Abismo.Config;
  const Aud = window.Abismo.Audio;
  const Gfx = window.Abismo.Graphics;
  const Wld = window.Abismo.World;
  const Phys = window.Abismo.Physics;
  const Inp = window.Abismo.Input;
  const Cmb = window.Abismo.Combat;

  let stashItems = [];
  let selectedMode = 'hero';
  let selectedHeroIdx = 0;
  let dollOpen = false;

  function gearSvg(item) {
    const color = item && item.visualColor ? '#' + item.visualColor.toString(16).padStart(6, '0') : '#94a3b8';
    const s = (item && item.silhouette) || 'saber';
    const shapes = {
      axe: '<path d="M8 26 L14 6 L20 10 L12 28 Z" /><rect x="13" y="4" width="8" height="6" rx="1"/>',
      saber: '<path d="M16 3 L19 22 L13 22 Z" /><rect x="8" y="22" width="16" height="3" rx="1"/>',
      dagger: '<path d="M16 2 L20 16 L12 16 Z" /><circle cx="16" cy="20" r="3"/>',
      bloodblade: '<path d="M8 6 L22 14 L10 26 Z" />',
      staff: '<rect x="14" y="4" width="3" height="22" /><circle cx="15.5" cy="6" r="4"/>',
      greatsword: '<rect x="14" y="2" width="4" height="22" /><rect x="8" y="18" width="16" height="3"/>',
      mail: '<circle cx="10" cy="16" r="6" fill="none" stroke-width="3"/><circle cx="22" cy="16" r="6" fill="none" stroke-width="3"/>',
      plate: '<rect x="6" y="8" width="20" height="16" rx="3"/><rect x="13" y="12" width="6" height="6"/>',
      cloak: '<path d="M6 6 L26 6 L22 26 L10 26 Z"/>',
      aegis: '<path d="M16 4 L26 8 L24 20 L16 28 L8 20 L6 8 Z"/>',
      chalice: '<path d="M8 6 H24 L20 16 H12 Z" /><rect x="14" y="16" width="4" height="8"/>',
      amulet: '<circle cx="16" cy="10" r="5" fill="none" stroke-width="3"/><path d="M16 15 L16 24"/>',
      signet: '<circle cx="16" cy="16" r="8" fill="none" stroke-width="3"/><rect x="13" y="13" width="6" height="6"/>',
      anillo: '<circle cx="16" cy="16" r="8" fill="none" stroke-width="3"/><rect x="13" y="13" width="6" height="6"/>',
      colmillo: '<path d="M10 6 L22 26 L12 26 Z"/>',
      ojo: '<circle cx="16" cy="16" r="8"/><circle cx="16" cy="16" r="3" fill="#0f172a"/>',
      cuenta: '<circle cx="10" cy="16" r="4"/><circle cx="16" cy="16" r="4"/><circle cx="22" cy="16" r="4"/>',
      carbon: '<path d="M16 4 L26 16 L16 28 L6 16 Z"/>',
      lagrima: '<path d="M16 4 C22 14 22 20 16 28 C10 20 10 14 16 4 Z"/>',
      nudo: '<circle cx="16" cy="16" r="7" fill="none" stroke-width="3"/>',
      garra: '<path d="M8 26 L12 6 L16 26 L20 8 L24 26"/>'
    };
    return `<svg class="gear-svg" viewBox="0 0 32 32" fill="${color}" stroke="${color}">${shapes[s] || shapes.saber}</svg>`;
  }

  function heroPaperDollSvg(state) {
    if (!state || !window.Abismo.Art) return '';
    const isOvAvatar = state.mode === 'overlord' && state.overlordPhase === 'avatar' && state.overlordType;
    const heroId = isOvAvatar
      ? state.overlordType.id
      : (state.beastForm ? 'bestia_ceniza' : (state.heroClass ? state.heroClass.id : 'cenizero'));
    if (window.Abismo.Art.renderPaperDollSvg) {
      return window.Abismo.Art.renderPaperDollSvg({
        heroId,
        equipment: state.equipment || {},
        status: state.status || {}
      });
    }
    return state.heroClass ? window.Abismo.Art.renderCardArt('hero', heroId) : '';
  }

  function rarityClass(item) {
    if (!item || !item.rarity) return '';
    const r = String(item.rarity).toLowerCase();
    if (r.includes('legend')) return 'rarity-legendary';
    if (r.includes('pic') || r.includes('epic')) return 'rarity-epic';
    if (r.includes('rar')) return 'rarity-rare';
    return 'rarity-common';
  }
  let selectedOverlordIdx = 0;
  let selectedAvatarIdx = 0;
  let animFrameId = null;

  const G = {
    running: false,
    paused: false,
    mode: 'hero',
    overlordPhase: 'tactical',
    floor: 1,
    heroClass: Cfg.HERO_CLASSES[0],
    overlordType: Cfg.OVERLORDS[0],
    hp: 14,
    maxHp: 14,
    armor: 2,
    food: 4,
    gold: 2,
    xp: 0,
    level: 1,
    dmg: 5,
    gear: null,
    potions: [],
    maxPotions: 2,
    status: { poison: 0, curse: false, bleed: 0, blind: 0 },
    poisonTick: 0,
    bleedTick: 0,
    bleedDripTick: 0,
    guaranteedSkillCheck: false,
    reinforcements: 0,
    equipment: { weapon: null, armor: null, relic: null, amulet: null },
    patron: null,
    patronUsedFloor: 0,
    beastForm: false,
    beastCalm: 0,
    scrolls: [],
    trapWard: false,
    floorHeat: { fought: false, trapped: false, alert: 0 },
    pet: null,
    petId: null,
    petWard: false,
    tale: { pacto: null, brasa: null, nombre: null },
    taleSeen: {},
    modules: {},
    torment: null,
    jewel: null,
    jewelReady: true,
    veil: false,
    nextHitBonus: 0,
    codexIds: [],
    darkEnergy: 45,
    maxDarkEnergy: 100,
    revealTraps: false,
    skillCd: 0,
    attackCd: 0,
    dashCd: 0,
    sacrificeCd: 0,
    dashTime: 0,
    dashAfterimageTimer: 0,
    iFrames: 0,
    comboStep: 0,
    hitstopTimer: 0,
    cameraShake: 0,
    fallingInPit: false,
    pitFallTimer: 0,
    landSquash: 0,
    activeSwings: [],
    avatarHp: 58,
    avatarMaxHp: 58,

    playerRig: null,
    playerPos: new THREE.Vector3(0, 0, 0),
    playerVel: new THREE.Vector3(0, 0, 0),
    playerKnockVel: new THREE.Vector3(0, 0, 0),
    playerFacing: new THREE.Vector3(0, 0, 1),
    dashDir: new THREE.Vector3(0, 0, 1),
    playerRotY: 0,

    rooms: [],
    walkRects: [],
    walls: [],
    enemies: [],
    traps: [],
    interactables: [],
    projectiles: [],
    hazards: [],
    telegraphs: [],
    lootDrops: [],
    activeLoot: null,
    boss: null,
    bossRoom: null,
    bfsWaypoints: [],
    bfsWaypointIdx: 0,
    runSeedStr: 'ABM-101',
    runSeedInt: 123456,
    floorThemeName: '',
    difficulty: Cfg.DIFFICULTY_PRESETS.normal,
    partySize: 1,
    floorEventPlan: { 1: [], 2: [], 3: [] },
    dungeonEvents: [],
    gates: [],
    bannerOverrideTimer: 0,
    bannerOverrideData: null,
    bossDefeated: false,
    activeInteract: null,
    activeTrap: null,
    fallTimer: 0
  };

  // ==================== LOGGING & FLOATING TEXT ====================
  function logMsg(text) {
    const log = document.getElementById('combat-log');
    if (!log) return;
    const div = document.createElement('div');
    div.textContent = `• ${text}`;
    log.appendChild(div);
    while (log.children.length > 25) log.removeChild(log.firstChild);
    log.scrollTop = log.scrollHeight;
  }

  function showFloatText(worldPos, text, color = '#fbbf24') {
    const cam = Gfx.getCamera();
    if (!cam) return;
    const v = worldPos.clone();
    v.y += 2.0;
    v.project(cam);
    const container = document.getElementById('game-container');
    if (!container) return;
    const x = (v.x * 0.5 + 0.5) * container.clientWidth;
    const y = (-v.y * 0.5 + 0.5) * container.clientHeight;
    const el = document.createElement('div');
    el.className = 'floating-msg text-sm sm:text-base';
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.style.color = color;
    el.textContent = text;
    document.getElementById('floating-layer').appendChild(el);
    setTimeout(() => el.remove(), 1050);
  }

  // ==================== STASH & QUALITY PERSISTENCE ====================
  function loadStash() {
    try {
      const raw = localStorage.getItem(Cfg.STASH_KEY);
      stashItems = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(stashItems)) stashItems = [];
    } catch (e) {
      stashItems = [];
    }
    refreshStashUI();
  }

  function saveStash() {
    try {
      localStorage.setItem(Cfg.STASH_KEY, JSON.stringify(stashItems));
    } catch (e) {}
    refreshStashUI();
  }

  function addToStash(item) {
    if (!item) return;
    stashItems.push({ ...item, savedAt: new Date().toLocaleDateString('es-MX') });
    saveStash();
  }

  function refreshStashUI() {
    document.getElementById('stash-count-badge').textContent = String(stashItems.length);
    const sel = document.getElementById('legacy-item-select');
    const prev = sel.value;
    sel.innerHTML = '<option value="">Expedición pura (sin objeto legado)</option>';
    stashItems.forEach((it, idx) => {
      const opt = document.createElement('option');
      opt.value = String(idx);
      const sl = inferSlot(it);
      const slName = sl === 'weapon' ? 'Arma' : (sl === 'armor' ? 'Coraza' : 'Reliquia');
      opt.textContent = `[${slName}] ${it.name} (${formatItemStats(it)})`;
      sel.appendChild(opt);
    });
    if (prev && Number(prev) < stashItems.length) sel.value = prev;
    updateLegacyLabel();

    const list = document.getElementById('stash-list');
    if (stashItems.length === 0) {
      list.innerHTML = '<p class="text-xs text-slate-400 italic py-4 text-center">Tu Alijo está vacío. Derrota a un Jefe Menor y usa el Altar de Extracción o vence en el Piso 4 para guardar equipo.</p>';
    } else {
      list.innerHTML = stashItems.map((it, i) => {
        const sl = inferSlot(it);
        const slName = sl === 'weapon' ? 'Arma' : (sl === 'armor' ? 'Coraza' : 'Reliquia');
        return `
        <div class="bg-slate-900/90 border border-slate-700 rounded-lg px-3 py-2 flex items-center justify-between text-xs">
          <div>
            <span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 mr-1">${slName}</span>
            ${gearSvg(it)}
            <span class="font-bold text-amber-300">${it.name}</span>
            <span class="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-orange-950 text-orange-300 border border-orange-700/50">${it.rarity}</span>
            <div class="text-slate-400 mt-0.5">${formatItemStats(it)}</div>
          </div>
          <button data-del-stash="${i}" class="btn-dark text-[11px] px-2 py-1 rounded text-red-300">Descartar</button>
        </div>
      `;
      }).join('');
      list.querySelectorAll('[data-del-stash]').forEach((btn) => {
        btn.addEventListener('click', () => {
          stashItems.splice(Number(btn.dataset.delStash), 1);
          saveStash();
        });
      });
    }
  }

  function refreshDoll() {
    const cls = G.heroClass;
    const isOvAvatar = G.mode === 'overlord' && G.overlordPhase === 'avatar' && G.overlordType;
    const diceN = Cfg.diceCountForLevel(G.level || 1);
    const classEl = document.getElementById('doll-class');
    if (classEl) classEl.textContent = isOvAvatar ? (G.overlordType.avatarName || G.overlordType.name) : (cls ? cls.name : 'Sin clase');
    const roleEl = document.getElementById('doll-role');
    if (roleEl) roleEl.textContent = isOvAvatar ? 'Avatar del Overlord' : (cls ? cls.role : '');
    const stats = document.getElementById('doll-stats');
    if (stats) {
      const dmg = Cmb.totalHeroDmg(G);
      const armor = Cmb.totalHeroArmor(G);
      const ally = G.companion ? G.companion.name : 'Ninguno (expedición en solitario)';
      stats.innerHTML = `
        <li>Vida: <strong>${G.hp}/${G.maxHp}</strong></li>
        <li>Daño: <strong>${dmg}</strong> · Armadura: <strong>${armor}</strong></li>
        <li>Nivel ${G.level} · Dados: <strong>${diceN}/${Cfg.DICE.maxDice}</strong> (mejor dado)</li>
        <li>Raciones ${G.food} · Oro ${G.gold}</li>
        <li>Compañero: ${ally}</li>
        <li>Forma: <strong>${G.beastForm ? 'Hollín' : 'Humana'}</strong></li>
        <li>Patrón: ${G.patron ? G.patron.name : 'Ninguno'}</li>
        <li>Mascota: ${G.pet ? G.pet.def.name : 'Ninguna'}</li>
      `;
    }
    const heroSvg = document.getElementById('doll-hero-svg');
    if (heroSvg) heroSvg.innerHTML = heroPaperDollSvg(G);
    const emptyGlyphs = { relic: '✦', weapon: '⚔', amulet: '◈', armor: '🛡' };
    const emptyLabels = { relic: 'Reliquia', weapon: 'Arma base', amulet: 'Amuleto', armor: 'Coraza base' };
    document.querySelectorAll('#doll-figure .doll-slot').forEach((el) => {
      const slotKey = el.dataset.slot;
      const it = G.equipment && G.equipment[slotKey];
      el.classList.remove('rarity-common', 'rarity-rare', 'rarity-epic', 'rarity-legendary', 'is-equipped');
      if (it) {
        el.classList.add('is-equipped');
        const rc = rarityClass(it);
        if (rc) el.classList.add(rc);
        el.innerHTML = `${gearSvg(it)}<span>${it.name}</span>`;
        el.title = `${it.name} — ${formatItemStats(it)}`;
      } else {
        el.innerHTML = `<span class="doll-slot-empty">${emptyGlyphs[slotKey] || '·'}</span><span>${emptyLabels[slotKey] || 'Vacío'}</span>`;
        el.title = emptyLabels[slotKey] || 'Vacío';
      }
    });
    const slots = document.getElementById('doll-slots');
    if (!slots) return;
    const labels = { weapon: 'Arma', armor: 'Coraza', relic: 'Reliquia', amulet: 'Amuleto' };
    slots.innerHTML = ['weapon', 'armor', 'amulet', 'relic'].map((slot) => {
      const it = G.equipment && G.equipment[slot];
      const baseSub = slot === 'weapon' || slot === 'armor' ? 'Equipo inicial de clase' : 'Ranura vacía';
      const rc = rarityClass(it);
      return `<div class="gear-chip ${rc}">${it ? gearSvg(it) : `<span class="gear-svg flex items-center justify-center text-slate-500 text-xs">${emptyGlyphs[slot]}</span>`}<div><div class="text-[10px] uppercase text-slate-400">${labels[slot]}</div><div class="font-semibold">${it ? it.name : emptyLabels[slot]}</div><div class="text-[10px] text-slate-400">${it ? formatItemStats(it) : baseSub}</div></div></div>`;
    }).join('');
  }

  function updateLegacyLabel() {
    const sel = document.getElementById('legacy-item-select');
    const lbl = document.getElementById('legacy-equip-label');
    if (sel.value === '') {
      lbl.textContent = 'Ninguno (Expedición pura)';
    } else {
      const it = stashItems[Number(sel.value)];
      lbl.textContent = it ? `${it.name} (${formatItemStats(it)})` : 'Ninguno';
    }
  }

  function setQualityPreset(key, rebuildCurrentFloor = false) {
    const preset = Cfg.QUALITY_PRESETS[key] || Cfg.QUALITY_PRESETS.high;
    Gfx.applyQuality(preset);
    try {
      localStorage.setItem(Cfg.QUALITY_KEY, preset.id);
    } catch (e) {}
    const hudBtn = document.getElementById('btn-quality');
    if (hudBtn) hudBtn.textContent = `Calidad: ${preset.label}`;
    const lobbySel = document.getElementById('select-quality-lobby');
    if (lobbySel) lobbySel.value = preset.id;

    if (rebuildCurrentFloor) {
      buildFloor(G.floor, true);
    }
  }

  function loadInitialQuality() {
    let saved = 'high';
    try {
      const q = localStorage.getItem(Cfg.QUALITY_KEY);
      if (q && Cfg.QUALITY_PRESETS[q]) saved = q;
    } catch (e) {}
    setQualityPreset(saved, false);
  }

  // ==================== ENTITY SPAWNING ====================
  function spawnPlayerEntity(pos, isOverlordAvatar) {
    const worldGroup = Gfx.getWorldGroup();
    if (isOverlordAvatar) {
      G.playerRig = Gfx.createEntityRig({
        kind: 'overlord',
        archetype: G.overlordType.id,
        color: G.overlordType.avatarColor,
        accent: 0xfef08a,
        scale: 1.48,
        isBoss: true
      });
    } else {
      G.playerRig = Gfx.createEntityRig({
        kind: 'hero',
        archetype: G.heroClass.id,
        color: G.heroClass.color,
        accent: G.heroClass.accent,
        scale: 1.0,
        isBoss: false
      });
    }
    G.playerPos.copy(pos);
    G.playerVel.set(0, 0, 0);
    G.playerKnockVel.set(0, 0, 0);
    G.hopHeight = 0;
    G.hopVelY = 0;
    G.playerRig.root.position.copy(pos);
    worldGroup.add(G.playerRig.root);
    if (!isOverlordAvatar) {
      Gfx.applyGearVisuals(G.playerRig, G.equipment);
      Gfx.updateBattleDamageVisuals(G.playerRig, G.hp / Math.max(1, G.maxHp), G.playerPos);
    }
  }

  function rebuildHeroLook(beast) {
    if (!G.playerRig || G.mode !== 'hero') return;
    const world = Gfx.getWorldGroup();
    const pos = G.playerRig.root.position.clone();
    world.remove(G.playerRig.root);
    G.playerRig = Gfx.createEntityRig({
      kind: 'hero',
      archetype: beast ? 'bestia_ceniza' : G.heroClass.id,
      color: beast ? 0xc2410c : G.heroClass.color,
      accent: beast ? 0xfde68a : G.heroClass.accent,
      scale: beast ? 1.22 : 1,
      isBoss: false
    });
    G.playerRig.root.position.copy(pos);
    world.add(G.playerRig.root);
    Gfx.applyGearVisuals(G.playerRig, G.equipment);
    Gfx.spawnBurst(G.playerPos, beast ? 0xf97316 : 0x65a30d, 18, { speed: 6 });
  }

  function setBeastForm(on) {
    if (G.heroClass.id !== 'pielcambiante') return;
    G.beastForm = !!on;
    G.beastCalm = 0;
    if (on) G.skillCd = Cfg.SHAPE.cooldown;
    rebuildHeroLook(!!on);
    logMsg(on ? 'La piel se abre: Forma de Hollín. Más daño, más coraza, zarpas.' : 'El hollín se apaga. Vuelves a la forma de apoyo.');
    updateHUD();
  }

  const DICE_GLYPH = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
  let rewardTimer = null;
  let pendingReward = null;

  function applyFaceReward(face, table) {
    if (!face) return;
    if (face.kind === 'armor') G.armor += face.n || 1;
    else if (face.kind === 'maxhp') { G.maxHp += face.n || 1; G.hp += face.n || 1; }
    else if (face.kind === 'gold') G.gold += face.n || 1;
    else if (face.kind === 'xp') gainXP(face.n || 1);
    else if (face.kind === 'food') G.food += face.n || 1;
    else if (face.kind === 'dmg') G.dmg += face.n || 1;
    else if (face.kind === 'cleanse') {
      G.status.poison = 0;
      G.status.bleed = 0;
      G.status.curse = false;
      G.status.blind = 0;
    } else if (face.kind === 'potion' && G.potions.length < G.maxPotions) {
      G.potions.push(face.potion || 'curacion');
    } else if (face.kind === 'weapon') {
      const pool = Cfg.LOOT_TABLE.filter((it) => it.slot === 'weapon' && (it.minFloor || 1) <= G.floor);
      const it = pool.length ? { ...pool[Math.floor(Math.random() * pool.length)] } : null;
      if (it) spawnLootDrop(G.playerPos, { type: 'item', item: it }, null, 0.2);
    }
    logMsg(`Cara ${face.face}: ${face.label}.`);
    if (table && table.bonusWeapon && face.kind !== 'weapon') {
      const pool = Cfg.LOOT_TABLE.filter((it) => it.slot === 'weapon' && (it.minFloor || 1) <= G.floor);
      if (pool.length && Math.random() < 0.35) {
        spawnLootDrop(G.playerPos, { type: 'item', item: { ...pool[Math.floor(Math.random() * pool.length)] } }, G.playerFacing.clone(), 0.4);
        logMsg('Además, un arma cae de la bolsa.');
      }
    }
  }

  function openEliteReward(enemy) {
    const table = Cfg.ELITE_TABLES && Cfg.ELITE_TABLES[enemy.eliteTable];
    if (!table) return;
    G.paused = true;
    G.gold += table.gold || 0;
    const heroDice = Cfg.diceCountForLevel(G.level);
    const coop = (G.partySize || 1) > 1;
    const rollSet = (n) => {
      const faces = [];
      for (let i = 0; i < n; i++) faces.push(1 + Math.floor(Math.random() * 6));
      let best = faces[0];
      faces.forEach((f) => {
        if ((table.faces[f - 1].rank || 0) > (table.faces[best - 1].rank || 0)) best = f;
      });
      return { faces, best };
    };
    const heroRoll = rollSet(heroDice);
    const allyRoll = coop ? rollSet(1) : null;
    let kept = heroRoll.best;
    let keeper = 'tú';
    if (allyRoll) {
      const allyDice = 1;
      const allyRank = table.faces[allyRoll.best - 1].rank || 0;
      const heroRank = table.faces[heroRoll.best - 1].rank || 0;
      if (allyDice > heroDice || (allyDice === heroDice && allyRank > heroRank)) {
        kept = allyRoll.best;
        keeper = 'el compañero';
      }
    }
    const modal = document.getElementById('reward-modal');
    const dieEl = document.getElementById('reward-die');
    const facesEl = document.getElementById('reward-faces');
    document.getElementById('reward-title').textContent = table.name;
    document.getElementById('reward-flavor').textContent = table.flavor;
    document.getElementById('reward-base').textContent = `Botín seguro: +${table.gold || 0} oro.`;
    const rollNote = document.getElementById('reward-rolls');
    if (rollNote) {
      const heroTxt = heroRoll.faces.map((f) => DICE_GLYPH[f - 1]).join(' ');
      rollNote.textContent = coop
        ? `Tus dados (${heroDice}): ${heroTxt}. Compañero (1): ${DICE_GLYPH[allyRoll.best - 1]}. Se queda el mejor: ${keeper}.`
        : `Tus dados (${heroDice}): ${heroRoll.faces.map((f) => DICE_GLYPH[f - 1]).join(' ')}. Te quedas con la mejor cara.`;
    }
    facesEl.innerHTML = table.faces.map((f) => `<li class="reward-face" data-face="${f.face}"><span>${DICE_GLYPH[f.face - 1]}</span><span>${f.label}</span></li>`).join('');
    pendingReward = { face: table.faces[kept - 1], table };
    if (modal) modal.classList.remove('hidden');
    let spins = 0;
    if (rewardTimer) clearInterval(rewardTimer);
    rewardTimer = setInterval(() => {
      spins += 1;
      const show = spins < 10 ? (1 + Math.floor(Math.random() * 6)) : kept;
      if (dieEl) dieEl.textContent = DICE_GLYPH[show - 1];
      facesEl.querySelectorAll('.reward-face').forEach((li) => {
        li.classList.toggle('is-rolled', Number(li.dataset.face) === show && spins >= 10);
      });
      if (spins >= 10) {
        clearInterval(rewardTimer);
        rewardTimer = null;
        applyFaceReward(table.faces[kept - 1], table);
        pendingReward = null;
        updateHUD();
      }
    }, 90);
  }

  function closeRewardModal() {
    const modal = document.getElementById('reward-modal');
    if (modal) modal.classList.add('hidden');
    if (rewardTimer) { clearInterval(rewardTimer); rewardTimer = null; }
    if (pendingReward) {
      applyFaceReward(pendingReward.face, pendingReward.table);
      pendingReward = null;
      updateHUD();
    }
    if (G.running) G.paused = false;
  }

  function usePatron() {
    if (!G.running || G.paused || !G.patron) return;
    if (G.patronUsedFloor === G.floor) {
      logMsg('El patrón ya habló en este piso.');
      return;
    }
    G.patronUsedFloor = G.floor;
    const act = G.patron.active;
    if (act === 'velo') G.iFrames = Math.max(G.iFrames, 1.4);
    else if (act === 'revelar') { G.revealTraps = true; Wld.updateTrapVisuals && Wld.updateTrapVisuals(G); }
    else if (act === 'marcar') {
      G.enemies.forEach((e) => { if (e.pos.distanceTo(G.playerPos) < 7) e.emberMark = 4.2; });
    } else if (act === 'purga') {
      G.status.poison = 0; G.status.bleed = 0; G.status.curse = false; G.status.blind = 0;
    } else if (act === 'guarda') {
      let best = null; let bd = 8;
      G.enemies.forEach((e) => { const d = e.pos.distanceTo(G.playerPos); if (d < bd) { bd = d; best = e; } });
      if (best) best.slowTimer = Math.max(best.slowTimer || 0, 3.2);
    } else if (act === 'coro') {
      const dmg = G.companion ? 5 : 3;
      for (let i = G.enemies.length - 1; i >= 0; i--) {
        const e = G.enemies[i];
        if (e.pos.distanceTo(G.playerPos) <= 5.5) Cmb.damageEnemy(G, e, dmg, e.pos.clone().sub(G.playerPos).setY(0).normalize(), 4, false);
      }
    }
    Gfx.spawnBurst(G.playerPos, 0xfbbf24, 14, { speed: 5 });
    logMsg(`${G.patron.activeName}: ${G.patron.activeDesc}`);
    updateHUD();
  }

  function useScroll(idx) {
    if (!G.running || G.paused) return;
    const sc = G.scrolls[idx];
    if (!sc) return;
    G.scrolls.splice(idx, 1);
    if (sc.id === 'ceniza_viva') {
      for (let i = G.enemies.length - 1; i >= 0; i--) {
        const e = G.enemies[i];
        if (e.pos.distanceTo(G.playerPos) <= 5) Cmb.damageEnemy(G, e, 4, e.pos.clone().sub(G.playerPos).setY(0).normalize(), 3, false);
      }
    } else if (sc.id === 'velo_breve') G.iFrames = Math.max(G.iFrames, 1.1);
    else if (sc.id === 'racion_seca') G.food += 2;
    else if (sc.id === 'purga_tinta') { G.status.poison = 0; G.status.bleed = 0; G.status.curse = false; G.status.blind = 0; }
    else if (sc.id === 'marca_coral') G.enemies.forEach((e) => { if (e.pos.distanceTo(G.playerPos) < 6.5) e.emberMark = 4.2; });
    else if (sc.id === 'paso_umbral') {
      const dest = G.playerPos.clone().addScaledVector(G.playerFacing, 4.2);
      const res = Phys.resolveWalkablePosition(G, G.playerPos, dest, 0.45, true);
      G.playerPos.x = res.x; G.playerPos.z = res.z;
    }
    Gfx.spawnBurst(G.playerPos, sc.color || 0xfbbf24, 12, { speed: 4 });
    logMsg(`Lees ${sc.name}.`);
    updateHUD();
  }

  function spawnEnemyEntity(pos, floorNum, opts = false) {
    const worldGroup = Gfx.getWorldGroup();
    const isLegacyBool = typeof opts === 'boolean';
    const archId = isLegacyBool ? (opts ? 'swarm' : 'stalker') : (opts && opts.archetype ? opts.archetype : 'stalker');
    const affix = (!isLegacyBool && opts && opts.affix) ? opts.affix : null;
    const eliteTable = (!isLegacyBool && opts && opts.eliteTable) ? opts.eliteTable : null;
    const eliteDef = eliteTable && Cfg.ELITE_TABLES ? Cfg.ELITE_TABLES[eliteTable] : null;
    const variantSeed = (!isLegacyBool && opts && opts.variantSeed !== undefined) ? opts.variantSeed : Math.floor(Math.random() * 9999);

    const arch = Cfg.ENEMY_ARCHETYPES[archId] || Cfg.ENEMY_ARCHETYPES.stalker;
    const archColors = {
      swarm: [0xc026d3, 0xf5d0fe],
      acolyte: [floorNum === 2 ? 0x0d9488 : 0x7c3aed, 0xe9d5ff],
      brute: [floorNum === 2 ? 0x15803d : 0x9a3412, 0xfdba74],
      pyre: [0xea580c, 0xfef08a],
      zombie: [0x4d7c0f, 0xa3e635],
      vampire: [0x9f1239, 0xfda4af],
      werewolf: [0x57534e, 0xf97316],
      goblin: [0x15803d, 0xfacc15],
      stalker: [floorNum === 2 ? 0x16a34a : (floorNum === 3 ? 0x7c3aed : 0xef4444), floorNum === 2 ? 0x86efac : 0xfca5a5]
    };
    const [baseCol, baseAcc] = archColors[arch.id] || archColors.stalker;
    const col = (!isLegacyBool && opts && opts.colorOverride) ? opts.colorOverride : (affix ? affix.color : baseCol);
    const accent = (!isLegacyBool && opts && opts.accentOverride) ? opts.accentOverride : (affix ? 0xfef08a : baseAcc);
    const modelId = (!isLegacyBool && opts && opts.modelOverride) ? opts.modelOverride : arch.id;
    const scaleMul = (!isLegacyBool && opts && opts.scaleMul) ? opts.scaleMul : 1.0;
    const scale = arch.scale * scaleMul * (affix ? affix.scaleMul : 1.0) * (eliteDef ? 1.18 : 1);

    const rig = Gfx.createEntityRig({
      kind: 'enemy',
      archetype: modelId,
      color: col,
      accent,
      scale,
      isBoss: false,
      floorNum,
      variantSeed,
      affix
    });
    rig.root.position.copy(pos);
    worldGroup.add(rig.root);

    const dCfg = G.difficulty || Cfg.DIFFICULTY_PRESETS.normal;
    const pScale = 1 + ((G.partySize || 1) - 1) * 0.35;
    const solo = (G.partySize || 1) <= 1;
    const soloHp = solo ? ((Cfg.MAP && Cfg.MAP.soloEnemyHpMul) || 1) : 1;
    const soloDmg = solo ? ((Cfg.MAP && Cfg.MAP.soloEnemyDmgMul) || 1) : 1;
    const baseHp = 9 + floorNum * 4;
    const hp = Math.max(4, Math.round(baseHp * arch.hpMul * (affix ? affix.hpMul : 1.0) * dCfg.enemyHpMul * pScale * soloHp * (eliteDef ? 1.45 : 1)));
    const dmg = Math.max(1, Math.round((2 + floorNum) * arch.dmgMul * (affix ? affix.dmgMul : 1.0) * dCfg.enemyDmgMul * soloDmg));
    const speed = (arch.speed + floorNum * 0.25) * (affix ? affix.speedMul : 1.0);

    G.enemies.push({
      rig,
      pos: pos.clone(),
      knockVel: new THREE.Vector3(0, 0, 0),
      moveVel: new THREE.Vector3(0, 0, 0),
      hopHeight: 0,
      hopVelY: 0,
      rotY: 0,
      hp,
      maxHp: hp,
      dmg,
      speed,
      cd: 0.6 + Math.random() * 0.6,
      specialCd: (arch.id === 'vampire' || arch.id === 'werewolf') ? 1.4 : 0,
      slowTimer: 0,
      aiState: 'chase',
      stateTimer: 0,
      windupDur: 0.5,
      isBoss: false,
      isElite: !!eliteDef,
      eliteTable: eliteDef ? eliteTable : null,
      archetype: arch.id,
      affix,
      eventId: (!isLegacyBool && opts && opts.eventId) ? opts.eventId : null,
      name: eliteDef ? eliteDef.name : (affix ? `${arch.name} ${affix.prefix}` : arch.name)
    });
  }

  function spawnBossEntity(pos, fDef, rng) {
    const worldGroup = Gfx.getWorldGroup();
    const pool = Cfg.BOSS_POOL || [];
    let picked = pool.length && rng ? pool[rng.int(0, pool.length - 1)] : null;
    if (G.modules && G.modules.zelote && fDef.num === 4) {
      picked = {
        id: 'restos_caido',
        name: 'Los Restos del Caído',
        color: 0x7f1d1d,
        accent: 0xfde68a,
        model: 'boss_champion',
        mechanic: 'ciclo',
        tierHp: [36, 52, 74, 98],
        tierDmg: [3, 4, 5, 7]
      };
    }
    const ep = (!picked && rng && Cfg.BOSS_EPITHETS) ? rng.pick(Cfg.BOSS_EPITHETS) : null;
    const color = picked ? picked.color : fDef.bossCol;
    const accent = picked ? picked.accent : fDef.lightCol;
    const rig = Gfx.createEntityRig({
      kind: 'boss',
      archetype: picked ? picked.model : ('boss' + fDef.num),
      color,
      accent,
      scale: 1.52,
      isBoss: true
    });
    rig.root.position.copy(pos);
    worldGroup.add(rig.root);

    const dCfg = G.difficulty || Cfg.DIFFICULTY_PRESETS.normal;
    const bossPartyHp = 1 + ((G.partySize || 1) - 1) * 0.65;
    const bossPartyDmg = 1 + ((G.partySize || 1) - 1) * 0.12;
    const tier = Math.max(0, Math.min(3, (fDef.num || 1) - 1));
    const baseHp = picked ? picked.tierHp[tier] : fDef.bossHp;
    const baseDmg = picked ? picked.tierDmg[tier] : fDef.bossDmg;
    const hp = Math.max(20, Math.round(baseHp * (ep ? ep.hpMul : 1.0) * dCfg.bossHpMul * bossPartyHp));
    const dmg = Math.max(2, Math.round(baseDmg * (ep ? ep.dmgMul : 1.0) * dCfg.bossDmgMul * bossPartyDmg));
    const speed = (3.4 + fDef.num * 0.25) * (ep ? ep.speedMul : 1.0);

    const b = {
      rig,
      pos: pos.clone(),
      knockVel: new THREE.Vector3(0, 0, 0),
      moveVel: new THREE.Vector3(0, 0, 0),
      hopHeight: 0,
      hopVelY: 0,
      rotY: 0,
      hp,
      maxHp: hp,
      dmg,
      speed,
      cd: 1.0,
      specialCd: 2.5,
      slowTimer: 0,
      aiState: 'chase',
      stateTimer: 0,
      windupDur: 0.7,
      isBoss: true,
      mechanic: picked ? picked.mechanic : null,
      parts: picked && picked.parts ? picked.parts : 0,
      color,
      engaged: fDef.num === 4,
      enraged: false,
      archetype: 'boss',
      name: picked ? picked.name : (ep ? `${fDef.bossName} ${ep.label}` : fDef.bossName),
      bossId: picked ? picked.id : null
    };
    G.enemies.push(b);
    G.boss = b;
    if (b.bossId) rememberFragment(b.bossId === 'restos_caido' ? 'jefe_restos' : ('jefe_' + b.bossId));
  }

  function spawnInvaderHeroes() {
    const worldGroup = Gfx.getWorldGroup();
    [Cfg.HERO_CLASSES[0], Cfg.HERO_CLASSES[2]].forEach((hc, idx) => {
      const rig = Gfx.createEntityRig({
        kind: 'hero',
        archetype: hc.id,
        color: hc.color,
        accent: hc.accent,
        scale: 1.05,
        isBoss: false
      });
      const pos = new THREE.Vector3(idx === 0 ? -4.5 : 4.5, 0, 7);
      rig.root.position.copy(pos);
      worldGroup.add(rig.root);
      G.enemies.push({
        rig,
        pos,
        knockVel: new THREE.Vector3(0, 0, 0),
        moveVel: new THREE.Vector3(0, 0, 0),
        hopHeight: 0,
        hopVelY: 0,
        rotY: Math.PI,
        hp: hc.hp + 12,
        maxHp: hc.hp + 12,
        dmg: hc.dmg,
        speed: hc.speed * 0.62,
        cd: 1.0,
        specialCd: 0,
        slowTimer: 0,
        aiState: 'chase',
        stateTimer: 0,
        windupDur: 0.55,
        isBoss: false,
        archetype: hc.id,
        name: hc.name
      });
    });
  }

  function buildFloor(floorNum, preserveMsg = false) {
    const safeFloor = Math.max(1, Math.min(Cfg.FLOORS.length, floorNum || 1));
    G.fallingInPit = false;
    G.hopHeight = 0;
    G.hopVelY = 0;
    G.landSquash = 0;
    G.activeSwings = [];
    G.activeTrap = null;
    const evBanner = document.getElementById('event-banner');
    if (evBanner) evBanner.classList.add('hidden');
    Wld.buildFloorGeometry(G, safeFloor, {
      spawnPlayer: spawnPlayerEntity,
      spawnEnemy: spawnEnemyEntity,
      spawnBoss: spawnBossEntity,
      spawnInvaderHeroes
    });

    const fDef = Cfg.FLOORS[safeFloor - 1] || Cfg.FLOORS[0];
    if (!preserveMsg && G.running) {
      if (safeFloor === 4) {
        if (G.mode === 'overlord') {
          logMsg(`¡Fase de Avatar! Tomas el control directo de ${G.overlordType.avatarName} en el Santuario.`);
        } else {
          logMsg(`Llegas al Piso 4: ${fDef.name}. ¡Enfrenta a ${fDef.bossName}!`);
        }
      } else if (G.mode === 'overlord') {
        logMsg(`Piso ${safeFloor} (${fDef.name}): Usa tu Energía Oscura para frenar al Héroe IA antes del Piso 4.`);
      } else {
        logMsg(`Desciendes al Piso ${safeFloor}: ${fDef.name}. Busca el Altar de Crónica y derrota a ${fDef.bossName}.`);
      }
    }
    spawnCompanion();
    G.patronUsedFloor = 0;
    G.trapWard = G.heroClass && G.heroClass.id === 'centinela';
    if (G.heroClass && (G.heroClass.id === 'vigia' || G.heroClass.id === 'pielcambiante')) G.revealTraps = true;
    if (G.patron && G.patron.passiveHealFloor) {
      const n = G.patron.passiveHealFloor[Cfg.tierIndex(G.level)] || 0;
      if (n) { G.hp = Math.min(G.maxHp, G.hp + n); }
    }
    if (G.patron && G.patron.passiveFood) {
      G.food += G.patron.passiveFood[Cfg.tierIndex(G.level)] || 0;
    }
    if (G.patron && G.patron.passiveXp) {
      const n = G.patron.passiveXp[Cfg.tierIndex(G.level)] || 0;
      if (n) gainXP(n);
    }
    if (G.beastForm) setBeastForm(false);
    G.floorHeat = { fought: false, trapped: false, alert: 0 };
    if (G.petId) attachPet(G.petId, true);
    if (G.pet && G.pet.def && G.pet.def.passive === 'ward') G.petWard = true;
    if (Wld.updateTrapVisuals) Wld.updateTrapVisuals(G);
    if (G.torment) G.torment.pozoUsed = false;
    if (G.torment) G.torment.ghostAlive = false;
    if (G.running && G.mode === 'hero' && !preserveMsg) openChapter(safeFloor, false, null);
    updateHUD();
  }

  function spawnCompanion() {
    G.companion = null;
    if (G.mode !== 'hero' || !G.heroClass) return;
    const classes = Cfg.HERO_CLASSES;
    let ally = null;
    if (G.companionChoice) ally = classes.find((c) => c.id === G.companionChoice) || null;
    else if ((G.partySize || 1) >= 2) ally = classes[(classes.findIndex((c) => c.id === G.heroClass.id) + 1) % classes.length];
    if (!ally || ally.id === G.heroClass.id) {
      if (G.companionChoice && ally && ally.id === G.heroClass.id) {
        logMsg('El acompañante no puede ser tu misma clase. Bajas en solitario.');
      }
      return;
    }
    const rig = Gfx.createEntityRig({
      kind: 'hero',
      archetype: ally.id,
      color: ally.color,
      accent: ally.accent,
      scale: 0.92
    });
    Gfx.getWorldGroup().add(rig.root);
    const pos = G.playerPos.clone().add(new THREE.Vector3(-1.4, 0, 1.2));
    rig.root.position.copy(pos);
    G.companion = { rig, classId: ally.id, name: ally.name, pos, moveVel: new THREE.Vector3(0, 0, 0), rotY: 0, cd: 0.6, comboFlip: false };
    logMsg(`Compañero de grupo: ${ally.name}. Su oficio abre los sellos de esa clase.`);
  }

  function updateCompanion(dt) {
    const c = G.companion;
    if (!c || !c.rig) return;
    if (!c.moveVel) c.moveVel = new THREE.Vector3(0, 0, 0);

    let nearest = null;
    let best = 4.2;
    for (let i = 0; i < G.enemies.length; i++) {
      const e = G.enemies[i];
      if (!e || e.hp <= 0) continue;
      const d = e.pos.distanceTo(c.pos);
      if (d < best) { best = d; nearest = e; }
    }

    const goal = (nearest && best > 1.75)
      ? nearest.pos.clone()
      : new THREE.Vector3(G.playerPos.x - 1.35, 0, G.playerPos.z + 1.15);
    const step = goal.sub(c.pos);
    step.y = 0;
    const distToGoal = step.length();
    let targetVx = 0;
    let targetVz = 0;
    if (distToGoal > 0.24) {
      const wantSpd = Math.min(4.8, distToGoal * 3.8);
      targetVx = (step.x / distToGoal) * wantSpd;
      targetVz = (step.z / distToGoal) * wantSpd;
    }
    const blend = 1 - Math.exp(-12 * Math.max(0.001, dt));
    c.moveVel.x += (targetVx - c.moveVel.x) * blend;
    c.moveVel.z += (targetVz - c.moveVel.z) * blend;
    const next = new THREE.Vector3(c.pos.x + c.moveVel.x * dt, 0, c.pos.z + c.moveVel.z * dt);
    const res = Phys.resolveWalkablePosition(G, c.pos, next, 0.4, false);
    c.pos.x = res.x;
    c.pos.z = res.z;
    const moveSpd = Math.hypot(c.moveVel.x, c.moveVel.z);

    const lookVec = nearest ? nearest.pos.clone().sub(c.pos) : (moveSpd > 0.3 ? c.moveVel.clone() : G.playerPos.clone().sub(c.pos));
    lookVec.y = 0;
    if (lookVec.lengthSq() > 0.01) {
      const targetYaw = Math.atan2(lookVec.x, lookVec.z);
      c.rotY = Phys.lerpAngle(c.rotY || 0, targetYaw, dt * 14);
    }
    c.rig.root.position.set(c.pos.x, 0, c.pos.z);
    c.rig.root.rotation.y = c.rotY || 0;
    Gfx.updateEntityAnimation(c.rig, moveSpd, dt, {
      velX: c.moveVel.x,
      velZ: c.moveVel.z,
      rotY: c.rotY || 0,
      comboFlip: !!c.comboFlip
    });

    c.cd -= dt;
    if (c.cd > 0) return;
    if (nearest && best <= 2.65) {
      c.cd = (Cfg.CLASS && Cfg.CLASS.companionInterval) || 1.4;
      const dmg = (Cfg.CLASS && Cfg.CLASS.companionDamage) || 3;
      if (Cmb.startCompanionSwing) {
        Cmb.startCompanionSwing(G, c, nearest, dmg);
      } else {
        const kd = nearest.pos.clone().sub(c.pos).setY(0).normalize();
        Cmb.damageEnemy(G, nearest, dmg, kd, 2.5, false, 0, { fromAlly: true, noHeroCrit: true, undodgeable: true });
      }
    } else if (c.classId === 'boticaria' && G.hp < G.maxHp) {
      c.cd = 5;
      healPlayer((Cfg.CLASS && Cfg.CLASS.companionHeal) || 2);
    } else {
      c.cd = 0.25;
    }
  }

  function attachPet(id, quiet) {
    const def = (Cfg.PETS || []).find((p) => p.id === id);
    if (!def || G.mode !== 'hero') return;
    if (G.pet && G.pet.mesh) Gfx.getWorldGroup().remove(G.pet.mesh);
    const mesh = Gfx.createPetMesh(id, def.color);
    Gfx.getWorldGroup().add(mesh);
    const pos = G.playerPos.clone().add(new THREE.Vector3(1.15, 0, 1.05));
    mesh.position.copy(pos);
    G.petId = id;
    G.pet = { id, def, mesh, pos, cd: 0 };
    if (def.passive === 'reveal') G.revealTraps = true;
    if (def.passive === 'ward') G.petWard = true;
    if (!quiet) {
      logMsg(`${def.name} te sigue. ${def.blurb}`);
      showFloatText(G.playerPos, def.name, '#fde68a');
    }
    updateHUD();
  }

  function updatePet(dt) {
    const p = G.pet;
    if (!p || !p.mesh) return;
    if (p.cd > 0) p.cd -= dt;
    const t = performance.now() / 1000;
    const goal = new THREE.Vector3(G.playerPos.x + 1.05, 0, G.playerPos.z + 0.85);
    const step = goal.clone().sub(p.pos);
    const dist = step.length();
    if (dist > 0.15) {
      step.setLength(Math.min(dist, 5.2 * dt));
      p.pos.add(step);
      p.mesh.rotation.y = Phys.lerpAngle(p.mesh.rotation.y, Math.atan2(step.x, step.z), dt * 10);
    }
    const ud = p.mesh.userData || {};
    if (p.id === 'polilla') {
      p.mesh.position.set(p.pos.x, 0.65 + Math.sin(t * 5.2) * 0.14, p.pos.z);
      const flap = Math.sin(t * 18) * 0.65;
      if (ud.wingL) ud.wingL.rotation.z = flap;
      if (ud.wingR) ud.wingR.rotation.z = -flap;
    } else if (p.id === 'larva') {
      p.mesh.position.set(p.pos.x, 0, p.pos.z);
      if (ud.segments) {
        ud.segments.forEach((seg, idx) => {
          seg.position.y = 0.16 + Math.abs(Math.sin(t * 7 + idx * 0.9)) * 0.06;
        });
      }
    } else {
      p.mesh.position.set(p.pos.x, Math.abs(Math.sin(t * 6.5)) * 0.12, p.pos.z);
      if (ud.flame) {
        ud.flame.rotation.y += dt * 4.0;
        ud.flame.scale.setScalar(0.92 + Math.sin(t * 11) * 0.12);
      }
    }
  }

  function usePet() {
    if (!G.running || G.paused || !G.pet) {
      logMsg('No tienes mascota.');
      return;
    }
    if (G.pet.cd > 0) {
      logMsg(`${G.pet.def.name} aún recupera el aliento.`);
      return;
    }
    G.pet.cd = 14;
    const act = G.pet.def.active;
    if (act === 'destello') {
      G.revealTraps = true;
      if (Wld.updateTrapVisuals) Wld.updateTrapVisuals(G);
    } else if (act === 'caparazon') {
      G.iFrames = Math.max(G.iFrames, 1.2);
    } else if (act === 'chispa') {
      for (let i = G.enemies.length - 1; i >= 0; i--) {
        const e = G.enemies[i];
        if (e.pos.distanceTo(G.playerPos) <= 4.5) Cmb.damageEnemy(G, e, 3, e.pos.clone().sub(G.playerPos).setY(0).normalize(), 3, false);
      }
    }
    Gfx.spawnBurst(G.playerPos, G.pet.def.color || 0xfbbf24, 10, { speed: 4 });
    logMsg(`${G.pet.def.name}: ${G.pet.def.activeDesc}`);
    updateHUD();
  }

  function scaleRoomGold(n) {
    const party = G.partySize || 1;
    return Math.max(1, Math.round((n || 0) * (1 + (party - 1) * 0.2)));
  }

  function applyRoomFx(fxList, pos) {
    let stopFx = false;
    (fxList || []).forEach((fx) => {
      if (stopFx || !fx || !fx.kind) return;
      if (fx.kind === 'gold') {
        let g = scaleRoomGold(fx.n || 1);
        if (G.torment && !G.torment.done && G.torment.auraId === 'bolsa') g += 1;
        G.gold += g;
      } else if (fx.kind === 'torment') raiseTorment(fx.n || 1);
      else if (fx.kind === 'relief') raiseTorment(-(fx.n || 1));
      else if (fx.kind === 'feed') {
        if (G.food > 0) G.food -= 1;
        else damageHero(1, 'Hambre', null, true);
      } else if (fx.kind === 'scroll') grantScroll();
      else if (fx.kind === 'potion') {
        if (G.potions.length < G.maxPotions) G.potions.push('curacion');
      } else if (fx.kind === 'iframe') G.iFrames = Math.max(G.iFrames, 1.1);
      else if (fx.kind === 'poison') G.status.poison = Math.max(G.status.poison, 4);
      else if (fx.kind === 'veil') {
        G.veil = true;
        logMsg('El Velo Pegado se te queda. Usar el oficio sube el peso. Se suelta en una hoguera o una ermita.');
      } else if (fx.kind === 'unveil') {
        if (G.veil) { G.veil = false; logMsg('Dejas el velo en el nicho.'); }
        else logMsg('No llevas el velo.');
      } else if (fx.kind === 'buyfood') {
        const cost = (fx.n || 3) + tormentPrice();
        if (G.gold >= cost) { G.gold -= cost; G.food += 1; }
        else logMsg('No tienes oro para la ración.');
      } else if (fx.kind === 'horror') resolveHorror();
      else if (fx.kind === 'food') G.food += fx.n || 1;
      else if (fx.kind === 'dmg') {
        let n = fx.n || 1;
        if (G.torment && !G.torment.done && G.torment.step >= ((Cfg.TORMENT && Cfg.TORMENT.doubleNegFrom) || 5)) n *= 2;
        damageHero(n, 'Sala', null, true);
      }
      else if (fx.kind === 'heal') healPlayer(fx.n || 1);
      else if (fx.kind === 'xp') gainXP(fx.n || 1);
      else if (fx.kind === 'armor') G.armor += fx.n || 1;
      else if (fx.kind === 'dmgstat') G.dmg += fx.n || 1;
      else if (fx.kind === 'curse') G.status.curse = true;
      else if (fx.kind === 'cleanse') { G.status.poison = 0; G.status.bleed = 0; G.status.curse = false; G.status.blind = 0; }
      else if (fx.kind === 'reveal') { G.revealTraps = true; if (Wld.updateTrapVisuals) Wld.updateTrapVisuals(G); }
      else if (fx.kind === 'trap' && G.floorHeat) G.floorHeat.trapped = true;
      else if (fx.kind === 'lose') {
        if (G.potions.length) G.potions.pop();
        else if (G.gold > 0) G.gold = Math.max(0, G.gold - 2);
        else G.food = Math.max(0, G.food - 1);
      } else if (fx.kind === 'toll') {
        if (G.gold >= fx.n) G.gold -= fx.n;
        else damageHero(3, 'Peaje', null, true);
      } else if (fx.kind === 'buy') {
        const price = (fx.n || 4) + tormentPrice();
        if (G.gold >= price) {
          G.gold -= price;
          spawnLootDrop(pos, { type: 'item', item: pickFloorLootItem(false) }, null, 0.2);
        } else logMsg('No tienes oro suficiente.');
      } else if (fx.kind === 'sell_food') {
        if (G.food > 0) { G.food -= 1; G.gold += fx.n || 2; }
        else logMsg('No te queda ración que vender.');
      } else if (fx.kind === 'upgrade') {
        const price = (fx.n || 5) + tormentPrice();
        if (G.gold < price) { logMsg('Falta oro para el trabajo.'); return; }
        G.gold -= price;
        if (fx.slot === 'armor') {
          if (G.equipment.armor) G.equipment.armor.bonusArmor = (G.equipment.armor.bonusArmor || 0) + 1;
          else G.armor += 1;
        } else if (G.equipment.weapon) G.equipment.weapon.bonusDmg = (G.equipment.weapon.bonusDmg || 0) + 1;
        else G.dmg += 1;
      } else if (fx.kind === 'offer') {
        if (G.gold >= fx.n) G.gold -= fx.n;
        else { logMsg('No dejas la ofrenda.'); stopFx = true; }
      } else if (fx.kind === 'brew') {
        if (G.food <= 0) { logMsg('Sin ración no hay mezcla.'); return; }
        G.food -= 1;
        if (G.potions.length < G.maxPotions) G.potions.push('curacion');
        else logMsg('El cinturón está lleno. La mezcla se pierde.');
      } else if (fx.kind === 'item') {
        const pool = Cfg.LOOT_TABLE.filter((it) => (!fx.slot || it.slot === fx.slot) && (it.minFloor || 1) <= G.floor);
        const it = (pool.length ? pool : Cfg.LOOT_TABLE)[Math.floor(Math.random() * (pool.length || Cfg.LOOT_TABLE.length))];
        if (it) spawnLootDrop(pos, { type: 'item', item: { ...it } }, null, 0.2);
      } else if (fx.kind === 'pet') attachPet(fx.id, false);
      else if (fx.kind === 'spawn') {
        if (G.floorHeat) G.floorHeat.fought = true;
        const n = (fx.n || 1) + ((G.partySize || 1) >= 3 ? 1 : 0);
        for (let i = 0; i < n; i++) {
          const ang = (i / Math.max(1, n)) * Math.PI * 2;
          spawnEnemyEntity(pos.clone().add(new THREE.Vector3(Math.cos(ang) * 1.7, 0, Math.sin(ang) * 1.7)), G.floor, { archetype: fx.arch || 'stalker' });
        }
      } else if (fx.kind === 'alert') {
        if (G.floorHeat) G.floorHeat.alert += fx.n || 1;
        if (G.floorHeat && G.floorHeat.alert >= 2) {
          G.floorHeat.fought = true;
          spawnEnemyEntity(pos.clone().add(new THREE.Vector3(2.2, 0, 0)), G.floor, { archetype: 'stalker' });
          logMsg('La alarma llama a otro.');
          G.floorHeat.alert = 0;
        }
      } else if (fx.kind === 'clean_loot') {
        const clean = G.floorHeat && !G.floorHeat.fought && !G.floorHeat.trapped;
        const gold = scaleRoomGold(clean ? 6 : 2);
        G.gold += gold;
        spawnLootDrop(pos, { type: 'item', item: pickFloorLootItem(clean) }, null, 0.25);
        logMsg(clean ? `El piso sigue en calma. El arca da +${gold} oro y un objeto mejor.` : `Ya hubo pelea o trampa. El arca da +${gold} oro.`);
      }
    });
  }

  function rollRoomDice() {
    const heroN = Cfg.diceCountForLevel(G.level);
    const faces = [];
    for (let i = 0; i < heroN; i++) faces.push(1 + Math.floor(Math.random() * 6));
    let best = Math.max.apply(null, faces);
    let who = 'tú';
    if ((G.partySize || 1) > 1) {
      const ally = 1 + Math.floor(Math.random() * 6);
      if (1 > heroN || (1 === heroN && ally > best)) {
        best = ally;
        who = 'el compañero';
      }
      return { best, who, faces, text: `Tus dados: ${faces.join(', ')}. Compañero: ${ally}. Manda ${who}.` };
    }
    return { best, who, faces, text: `Tus dados: ${faces.join(', ')}. Te quedas con ${best}.` };
  }

  function findRoomKind(id) {
    const Lore = window.Abismo.Lore;
    return (Cfg.ROOM_KINDS || []).find((k) => k.id === id) || (Lore && Lore.placeById(id));
  }

  function openSite(it) {
    const kind = findRoomKind(it.siteId);
    if (!kind || it.used) return;
    const clean = G.floorHeat && !G.floorHeat.fought && !G.floorHeat.trapped;
    const buttons = (kind.choices || []).map((ch) => ({
      label: ch.label,
      sub: ch.hint,
      onClick: () => resolveSiteChoice(it, kind, ch)
    }));
    buttons.push({ label: 'Seguir de largo', primary: true, onClick: () => {} });
    const extra = kind.cleanNote && clean ? ' Este piso sigue en calma: el botín será mejor.' : '';
    showChoiceModal('Sala', kind.name, kind.blurb + extra, buttons);
  }

  function resolveSiteChoice(it, kind, ch) {
    const pos = it.pos ? it.pos.clone() : G.playerPos.clone();
    if (ch.flag) {
      G.tale[ch.flag[0]] = ch.flag[1];
      logMsg(`Queda anotado: ${ch.flag[0]} = ${ch.flag[1]}.`);
    }
    let text = ch.label;
    let fx = ch.fx || [];
    if (ch.roll && ch.outcomes) {
      const roll = rollRoomDice();
      const outcomes = ch.outcomes.slice().sort((a, b) => b.min - a.min);
      const picked = outcomes.find((o) => roll.best >= o.min) || outcomes[outcomes.length - 1];
      text = `${roll.text} ${picked.text}`;
      fx = picked.fx || [];
    }
    it.used = true;
    if (it.mesh) {
      Gfx.getWorldGroup().remove(it.mesh);
    }
    applyRoomFx(fx, pos);
    logMsg(`${kind.name}: ${text}`);
    showChoiceModal('Resultado', kind.name, text, [{ label: 'Cerrar', primary: true, onClick: () => {} }]);
    updateHUD();
  }

  // ==================== EQUIPMENT & PHYSICAL LOOT DROPS ====================
  function inferSlot(item) {
    if (!item) return 'weapon';
    if (item.slot) return item.slot;
    if ((item.bonusArmor || 0) > (item.bonusDmg || 0)) return 'armor';
    if ((item.bonusDmg || 0) > 0 && (item.bonusArmor || 0) > 0) return 'relic';
    return 'weapon';
  }

  function formatItemStats(it) {
    if (!it) return 'Vacío';
    const parts = [];
    if (it.bonusDmg) parts.push(`+${it.bonusDmg} Daño`);
    if (it.bonusArmor) parts.push(`+${it.bonusArmor} Arm`);
    if (it.bonusHp) parts.push(`+${it.bonusHp} HP`);
    if (it.bleedChance) parts.push(`+${Math.round(it.bleedChance * 100)}% Sang`);
    return parts.join(', ') || it.rarity || '';
  }

  function getSalvageGold(item) {
    if (!item) return 2;
    if (item.rarity === 'Legendario') return 9;
    if (item.rarity === 'Épico') return 6;
    if (item.rarity === 'Raro') return 4;
    return 2;
  }

  function equipItem(item, dropOldPos = null) {
    if (!item) return;
    const slot = inferSlot(item);
    const prev = G.equipment[slot];

    if (prev && prev.bonusHp) {
      G.maxHp = Math.max(4, G.maxHp - prev.bonusHp);
      G.hp = Math.min(G.maxHp, G.hp);
    }

    G.equipment[slot] = { ...item, slot };
    G.gear = { ...item, slot };
    if (item.bonusHp) {
      G.maxHp += item.bonusHp;
      G.hp = Math.min(G.maxHp, G.hp + item.bonusHp);
    }

    if (prev && dropOldPos) {
      spawnLootDrop(dropOldPos, { type: 'item', item: prev }, G.playerFacing.clone().negate(), 0.75);
    }

    if (G.playerRig) {
      Gfx.applyGearVisuals(G.playerRig, G.equipment);
      Gfx.updateBattleDamageVisuals(G.playerRig, G.hp / Math.max(1, G.maxHp), G.playerPos);
    }
    Aud.SFX.equip();
    showFloatText(G.playerPos, `${item.name}`, '#fb923c');
    const slotName = slot === 'weapon' ? 'Arma' : (slot === 'armor' ? 'Coraza' : (slot === 'amulet' ? 'Amuleto' : 'Reliquia'));
    logMsg(`Equipas [${slotName}] ${item.name} (${formatItemStats(item)}).`);
    updateHUD();
  }

  function extractEquipmentToStash() {
    const saved = [];
    ['weapon', 'armor', 'relic', 'amulet'].forEach((slot) => {
      const it = G.equipment[slot];
      if (it && !it.isLegacy) {
        addToStash(it);
        saved.push(it);
      }
    });
    return saved;
  }

  function pickFloorLootItem(excludeCommon = false) {
    const pool = Cfg.LOOT_TABLE.filter((it) => {
      if ((it.minFloor || 1) > G.floor) return false;
      if (excludeCommon && it.rarity === 'Común') return false;
      return true;
    });
    const list = pool.length ? pool : Cfg.LOOT_TABLE;
    return { ...list[Math.floor(Math.random() * list.length)] };
  }

  function spawnLootDrop(pos, dropData, impulseDir = null, pickupDelay = 0.28) {
    const worldGroup = Gfx.getWorldGroup();
    const mesh = Gfx.createLootDropMesh(dropData.type, dropData.item);
    const startPos = new THREE.Vector3(pos.x, 0.45, pos.z);
    mesh.position.copy(startPos);
    worldGroup.add(mesh);

    const ang = Math.random() * Math.PI * 2;
    const baseDir = impulseDir ? impulseDir.clone().setY(0).normalize() : new THREE.Vector3(Math.cos(ang), 0, Math.sin(ang));
    const latSpeed = 2.6 + Math.random() * 2.4;

    G.lootDrops.push({
      mesh,
      pos: startPos,
      vel: new THREE.Vector3(
        baseDir.x * latSpeed + (Math.random() - 0.5) * 1.8,
        4.6 + Math.random() * 2.2,
        baseDir.z * latSpeed + (Math.random() - 0.5) * 1.8
      ),
      type: dropData.type,
      amount: dropData.amount || 1,
      item: dropData.item || null,
      pickupDelay
    });
  }

  function spawnEnemyLoot(enemy, knockDir) {
    if (!enemy || (G.mode === 'overlord' && G.overlordPhase === 'avatar')) return;
    const baseDir = knockDir ? knockDir.clone() : null;
    if (enemy.isBoss) {
      for (let i = 0; i < 4; i++) {
        spawnLootDrop(enemy.pos, { type: 'gold', amount: 2 }, baseDir, 0.25);
      }
      spawnLootDrop(enemy.pos, { type: 'item', item: pickFloorLootItem(true) }, baseDir, 0.35);
      spawnLootDrop(enemy.pos, { type: 'item', item: pickFloorLootItem(true) }, null, 0.35);
      Aud.SFX.lootDrop();
    } else if (enemy.affix) {
      spawnLootDrop(enemy.pos, { type: 'gold', amount: 3 }, baseDir, 0.2);
      if (Math.random() < 0.72) {
        const it = pickFloorLootItem(true);
        spawnLootDrop(enemy.pos, { type: 'item', item: it }, baseDir, 0.32);
        Aud.SFX.lootDrop();
      }
    } else if (enemy.archetype === 'goblin') {
      spawnLootDrop(enemy.pos, { type: 'gold', amount: 2 }, baseDir, 0.2);
      spawnLootDrop(enemy.pos, { type: 'gold', amount: 2 }, null, 0.24);
      if (Math.random() < 0.45) {
        if (Math.random() < 0.5) {
          spawnLootDrop(enemy.pos, { type: 'food', amount: 1 }, baseDir, 0.22);
        } else {
          const it = pickFloorLootItem(false);
          spawnLootDrop(enemy.pos, { type: 'item', item: it }, baseDir, 0.32);
          if (it.rarity !== 'Común') Aud.SFX.lootDrop();
        }
      }
    } else {
      spawnLootDrop(enemy.pos, { type: 'gold', amount: enemy.archetype === 'swarm' ? 1 : 2 }, baseDir, 0.2);
      if (Math.random() < 0.35) {
        const it = pickFloorLootItem(false);
        spawnLootDrop(enemy.pos, { type: 'item', item: it }, baseDir, 0.32);
        if (it.rarity !== 'Común') Aud.SFX.lootDrop();
      } else if (Math.random() < 0.18) {
        spawnLootDrop(enemy.pos, { type: 'food', amount: 1 }, baseDir, 0.22);
      }
    }
  }

  function removeLootDrop(idx) {
    const d = G.lootDrops[idx];
    if (!d) return;
    Gfx.getWorldGroup().remove(d.mesh);
    d.mesh.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
    G.lootDrops.splice(idx, 1);
  }

  function salvageNearestLoot() {
    if (!G.activeLoot || G.paused || !G.running) return;
    const idx = G.lootDrops.indexOf(G.activeLoot);
    if (idx === -1) return;
    const goldGain = getSalvageGold(G.activeLoot.item);
    G.gold += goldGain;
    Aud.SFX.coin();
    Gfx.spawnBurst(G.activeLoot.pos, 0xfacc15, 10, { speed: 5.5 });
    showFloatText(G.activeLoot.pos, `+${goldGain} Oro`, '#fde047');
    logMsg(`Fundes ${G.activeLoot.item.name} por +${goldGain} Oro.`);
    removeLootDrop(idx);
    G.activeLoot = null;
    updateHUD();
  }

  function updateLootDrops(dt, elapsed) {
    G.activeLoot = null;
    let bestItemDist = 2.4;

    for (let i = G.lootDrops.length - 1; i >= 0; i--) {
      const d = G.lootDrops[i];
      if (d.pickupDelay > 0) d.pickupDelay -= dt;

      if (d.pos.y > 0 || d.vel.y !== 0) {
        d.vel.y -= 18 * dt;
        const nextXZ = new THREE.Vector3(d.pos.x + d.vel.x * dt, 0, d.pos.z + d.vel.z * dt);
        const res = Phys.resolveWalkablePosition(G, d.pos, nextXZ, 0.25, false);
        d.pos.x = res.x;
        d.pos.z = res.z;
        d.pos.y += d.vel.y * dt;
        if (d.pos.y <= 0) {
          d.pos.y = 0;
          if (Math.abs(d.vel.y) > 1.6) {
            d.vel.y = -d.vel.y * 0.36;
            d.vel.x *= 0.5;
            d.vel.z *= 0.5;
          } else {
            d.vel.set(0, 0, 0);
          }
        }
      }

      d.mesh.position.copy(d.pos);
      if (d.mesh.userData.iconGrp) {
        d.mesh.userData.iconGrp.rotation.y += dt * 2.1;
        d.mesh.userData.iconGrp.position.y = 0.48 + Math.sin(elapsed * 3.4 + i) * 0.08;
      } else {
        d.mesh.rotation.y += dt * 2.5;
      }

      if (G.mode !== 'hero' || d.pickupDelay > 0) continue;

      const dist = Math.hypot(d.pos.x - G.playerPos.x, d.pos.z - G.playerPos.z);
      if (d.type === 'gold' || d.type === 'food' || d.type === 'potion') {
        if (dist < 2.2) {
          // Slight magnetic pull
          d.pos.x += (G.playerPos.x - d.pos.x) * Math.min(1, dt * 11);
          d.pos.z += (G.playerPos.z - d.pos.z) * Math.min(1, dt * 11);
        }
        if (dist < 1.05) {
          if (d.type === 'gold') {
            G.gold += d.amount;
            Aud.SFX.coin();
            showFloatText(G.playerPos, `+${d.amount} Oro`, '#fde047');
            removeLootDrop(i);
            updateHUD();
          } else if (d.type === 'food') {
            G.food += d.amount;
            Aud.SFX.potion();
            showFloatText(G.playerPos, `+${d.amount} Ración`, '#34d399');
            removeLootDrop(i);
            updateHUD();
          } else if (d.item && d.item.potionKey) {
            const pk = d.item.potionKey;
            if (G.potions.length < G.maxPotions && !G.potions.includes(pk)) {
              givePotion(pk);
              Aud.SFX.potion();
              showFloatText(G.playerPos, `+Poción ${Cfg.POTION_DEFS[pk].name}`, '#38bdf8');
              removeLootDrop(i);
            }
          }
        }
      } else if (d.type === 'item' && d.item) {
        const slot = inferSlot(d.item);
        if (!G.equipment[slot] && dist < 1.35) {
          equipItem(d.item, null);
          removeLootDrop(i);
        } else if (dist < bestItemDist) {
          bestItemDist = dist;
          G.activeLoot = d;
        }
      }
    }
  }

  // ==================== PLAYER PROGRESSION & DAMAGE ====================
  function healPlayer(amount) {
    let n = amount;
    if (G.torment && !G.torment.done) {
      const every = (Cfg.TORMENT && Cfg.TORMENT.healCutEvery) || 2;
      const cut = Math.floor(G.torment.step / every);
      n = Math.max(0, n - cut);
    }
    if (n <= 0) return;
    G.hp = Math.min(G.maxHp, G.hp + n);
    if (G.playerRig) Gfx.updateBattleDamageVisuals(G.playerRig, G.hp / Math.max(1, G.maxHp), G.playerPos);
    showFloatText(G.playerPos, `+${n} HP`, '#4ade80');
    updateHUD();
  }

  function gainXP(amount) {
    const beforeDice = Cfg.diceCountForLevel(G.level);
    G.xp += amount;
    const req = G.level * 10;
    if (G.xp >= req) {
      G.xp -= req;
      G.level += 1;
      G.maxHp += 2;
      G.hp = Math.min(G.maxHp, G.hp + 2);
      Aud.SFX.victory();
      const diceNow = Cfg.diceCountForLevel(G.level);
      showFloatText(G.playerPos, `¡NIVEL ${G.level}!`, '#facc15');
      logMsg(`Subes al Nivel ${G.level}: +2 Vida Máxima y +2 Daño. Tiras ${diceNow} dado${diceNow > 1 ? 's' : ''} (te quedas con el mejor).`);
      if (diceNow > beforeDice) {
        showFloatText(G.playerPos, `+1 Dado (${diceNow}/${Cfg.DICE.maxDice})`, '#fde68a');
      }
    }
    updateHUD();
  }

  function givePotion(type) {
    if (G.potions.includes(type)) {
      logMsg(`Ya llevas una poción de ${Cfg.POTION_DEFS[type].name} (sin duplicados).`);
      return;
    }
    if (G.potions.length >= G.maxPotions) {
      logMsg('Cinturón de pociones lleno.');
      return;
    }
    G.potions.push(type);
    logMsg(`Obtienes Poción de ${Cfg.POTION_DEFS[type].name}.`);
    updateHUD();
  }

  function rollSkillCheck(bonus = 0) {
    if (G.guaranteedSkillCheck) {
      G.guaranteedSkillCheck = false;
      logMsg('🎲 Prueba de Habilidad [◎]: ¡ÉXITO automático por Percepción!');
      return { success: true, roll: 6, auto: true };
    }
    const diceCount = Cfg.diceCountForLevel(G.level);
    let best = 1;
    for (let i = 0; i < diceCount; i++) {
      const r = 1 + Math.floor(Math.random() * 6);
      if (r > best) best = r;
    }
    const classBonus = (G.heroClass && G.heroClass.id === 'rastreacriptas') ? 1 : 0;
    const total = best + bonus + classBonus;
    const req = G.status.curse ? 6 : 5;
    const success = total >= req;
    logMsg(`🎲 Prueba [◎]: sacaste ${total} (req. ${req}+) -> ${success ? '¡ÉXITO!' : 'FALLO'}.`);
    return { success, roll: total };
  }

  function applyEnemyTraitEffects(enemy) {
    if (!enemy || G.mode !== 'hero') return;
    if ((enemy.affix && enemy.affix.id === 'putrefacto') || (enemy.archetype === 'zombie' && Math.random() < 0.35)) {
      if (G.food > 0) {
        G.food -= 1;
        showFloatText(G.playerPos, '-1 Ración (Putrefacción)', '#a3e635');
        logMsg('¡Putrefacción! Pierdes 1 Ración de tus reservas.');
      } else if (G.hp > 1) {
        damageHero(1, 'Putrefacción', null, true);
      }
    }
    if (enemy.affix && enemy.affix.id === 'debilitador' && G.xp > 0) {
      G.xp -= 1;
      showFloatText(G.playerPos, '-1 XP (Debilitado)', '#c084fc');
    }
    if (enemy.archetype === 'acolyte' && Math.random() < 0.28) {
      G.status.blind = Math.max(G.status.blind || 0, 8.0);
      showFloatText(G.playerPos, '¡CEGUERA!', '#94a3b8');
      logMsg('¡Ceguera! Tu minimapa queda cubierto por tinieblas durante 8s.');
    }
    updateHUD();
  }

  function usePotion(idx) {
    const type = G.potions[idx];
    if (!type || G.paused || !G.running) return;
    Aud.SFX.potion();
    G.potions.splice(idx, 1);
    if (type === 'curacion') {
      G.status.bleed = 0;
      healPlayer(6);
    } else if (type === 'purificacion') {
      G.status.poison = 0;
      G.status.curse = false;
      G.status.bleed = 0;
      G.status.blind = 0;
      showFloatText(G.playerPos, 'Agua Bendita: Purificado', '#34d399');
      logMsg('Bebes Agua Bendita: curas Veneno, Maldición, Ceguera y Sangrado.');
    } else if (type === 'percepcion') {
      G.revealTraps = true;
      G.status.blind = 0;
      G.guaranteedSkillCheck = true;
      Wld.updateTrapVisuals(G);
      showFloatText(G.playerPos, 'Percepción [◎] Activa', '#38bdf8');
      logMsg('Percepción: curas Ceguera, revelas trampillas y aseguras la próxima Prueba [◎].');
    } else {
      Cmb.castOffensivePotion(G, type);
    }
    updateHUD();
  }

  function grantRandomGear() {
    const pick = pickFloorLootItem(false);
    equipItem(pick, G.playerPos.clone());
  }

  function beginDeath(victory, title, desc) {
    if (G.death) return;
    const D = Cfg.DEATH || { duration: 2.6, slowMo: 0.32, camHeight: 3.8, camBack: 5.2, ashEvery: 0.16 };
    G.death = { t: 0, duration: D.duration, victory: victory, title: title, desc: desc, ash: 0 };
    G.playerVel.set(0, 0, 0);
    G.playerKnockVel.set(0, 0, 0);
    if (G.playerRig) {
      G.playerRig.dying = 1;
      G.playerRig.deathPose = 0;
    }
    if (G.companion && G.companion.rig) {
      const face = G.playerPos.clone().sub(G.companion.pos);
      if (face.lengthSq() > 0.01) G.companion.rig.root.rotation.y = Math.atan2(face.x, face.z);
    }
    const grade = document.getElementById('death-grade');
    const skip = document.getElementById('death-skip');
    const canvas = document.getElementById('three-canvas');
    if (grade) grade.classList.remove('hidden');
    if (skip) skip.classList.remove('hidden');
    if (canvas) canvas.classList.add('is-dying');
    Gfx.spawnBurst(G.playerPos, 0xd6d3d1, 20, { speed: 2.4, up: 1.6 });
    logMsg('La ceniza te cubre. Clic, Esc o un toque saltan el momento.');
  }

  function finishDeath() {
    if (!G.death || G.death.closed) return;
    const d = G.death;
    d.closed = true;
    const grade = document.getElementById('death-grade');
    const skip = document.getElementById('death-skip');
    const canvas = document.getElementById('three-canvas');
    if (grade) grade.classList.add('hidden');
    if (skip) skip.classList.add('hidden');
    if (canvas) canvas.classList.remove('is-dying');
    G.death = null;
    endGame(d.victory, d.title, d.desc);
  }

  function tickDeath(rawDt, cam) {
    const D = Cfg.DEATH || { duration: 2.6, slowMo: 0.32, camHeight: 3.8, camBack: 5.2, ashEvery: 0.16 };
    const death = G.death;
    death.t += rawDt;
    const p = Math.min(1, death.t / death.duration);
    if (G.playerRig) {
      G.playerRig.dying = 1;
      G.playerRig.deathPose = p;
      G.playerRig.root.position.set(G.playerPos.x, G.playerPos.y, G.playerPos.z);
      Gfx.updateEntityAnimation(G.playerRig, 0, rawDt * (D.slowMo || 0.32), {});
    }
    death.ash += rawDt;
    if (death.ash >= (D.ashEvery || 0.16)) {
      death.ash = 0;
      Gfx.spawnBurst(G.playerPos, 0xa8a29e, 8, { speed: 1.6, up: 1.2, yOffset: 0.4 });
    }
    const height = 13.8 + ((D.camHeight || 3.8) - 13.8) * p;
    const back = 11.8 + ((D.camBack || 5.2) - 11.8) * p;
    cam.position.lerp(new THREE.Vector3(G.playerPos.x, height, G.playerPos.z + back), 0.35);
    cam.lookAt(G.playerPos.x, 0.7, G.playerPos.z);
    const grade = document.getElementById('death-grade');
    if (grade) grade.style.opacity = String(0.25 + p * 0.75);
    Gfx.updateVFX(rawDt * (D.slowMo || 0.32));
    Gfx.renderFrame();
    if (death.t >= death.duration) finishDeath();
  }

  function damageHero(rawDmg, sourceName, hitDir = null, ignoreArmor = false, opts = null) {
    if (G.death) return false;
    const kind = (opts && opts.kind) || (ignoreArmor ? 'status' : 'combat');
    if (kind === 'combat' && G.iFrames > 0) return false;

    if (G.mode === 'overlord' && G.overlordPhase === 'avatar') {
      const dealt = Cmb.computeDamage(rawDmg, 0, true);
      if (kind === 'combat') G.iFrames = Math.max(G.iFrames, Cfg.COMBAT.hitIFrames);
      G.avatarHp = Math.max(0, G.avatarHp - dealt);
      Aud.SFX.fleshHit();
      Gfx.triggerHitFlash(G.playerRig, 0.14);
      const hDir = hitDir || new THREE.Vector3(0, 0, 1);
      Gfx.triggerImpactRecoil(G.playerRig, hDir, G.playerRotY, 1.0, {
        blockedOrArmored: true,
        blunt: !!(opts && opts.blunt),
        sweepSide: (opts && opts.sweepSide) || 0
      });
      if (kind === 'combat' && Gfx.spawnImpactCollisionVFX) {
        Gfx.spawnImpactCollisionVFX({
          pos: (opts && opts.contactPt) || new THREE.Vector3(G.playerPos.x, (G.hopHeight || 0) + 1.0, G.playerPos.z),
          dir: hDir,
          sweepDir: (opts && opts.sweepDir) || hDir,
          material: 'metal',
          weaponKind: (opts && opts.weaponKind) || 'slash',
          isBlocked: true,
          color: 0xfca5a5,
          scale: 1.1
        });
      } else {
        Gfx.spawnBloodSpray(G.playerPos, hitDir, 8);
        if (Gfx.spawnHitSpark) Gfx.spawnHitSpark(G.playerPos, 0xfca5a5);
      }
      Gfx.triggerDamageFlash(0.8);
      Cmb.addShake(G, 0.28);
      showFloatText(G.playerPos, `-${dealt}`, '#f87171');
      updateHUD();
      if (G.avatarHp <= 0) {
        beginDeath(false, 'Tu Avatar ha caído', 'Los exploradores lograron derrotar a tu Avatar en el Santuario de Ceniza.');
      }
      return true;
    }

    const armorVal = ignoreArmor ? 0 : Cmb.totalHeroArmor(G);
    let dmg = Cmb.computeDamage(rawDmg, armorVal, ignoreArmor);
    if (G.petWard && dmg > 0) {
      dmg = Math.max(1, dmg - 2);
      G.petWard = false;
      logMsg('La Larva del Umbral amortigua el golpe.');
    }
    if (kind === 'combat') {
      G.iFrames = Math.max(G.iFrames, Cfg.COMBAT.hitIFrames);
      G.hitstopTimer = Math.max(G.hitstopTimer || 0, Cfg.COMBAT.hitstopLight);
    }
    G.hp = Math.max(0, G.hp - dmg);
    if (G.torment && !G.torment.done && G.torment.auraId === 'pozo' && !G.torment.pozoUsed && G.maxHp > 0 && G.hp > 0 && G.hp / G.maxHp <= 0.3) {
      G.torment.pozoUsed = true;
      const puff = 3;
      G.hp = Math.min(G.maxHp, G.hp + puff);
      logMsg('El Pozo Quieto te devuelve un soplo. No habrá otro en este piso.');
    }
    if (kind === 'combat' && G.pet && G.pet.def && G.pet.def.passive === 'thorn') {
      let near = null;
      let bd = 3.2;
      G.enemies.forEach((e) => {
        const d = e.pos.distanceTo(G.playerPos);
        if (d < bd) { bd = d; near = e; }
      });
      if (near) Cmb.damageEnemy(G, near, 2, near.pos.clone().sub(G.playerPos).setY(0).normalize(), 2, false);
    }
    Aud.SFX.fleshHit();
    if (armorVal > 0) Aud.SFX.armorClang();
    Gfx.triggerHitFlash(G.playerRig, 0.14);
    const hDir = hitDir || new THREE.Vector3(0, 0, 1);
    const isArmoredHero = armorVal > 0 || (G.heroClass && (G.heroClass.id === 'centinela' || G.heroClass.id === 'cenizero'));
    Gfx.triggerImpactRecoil(G.playerRig, hDir, G.playerRotY, 1.0, {
      blockedOrArmored: kind === 'combat' && isArmoredHero,
      blunt: !!(opts && opts.blunt),
      sweepSide: (opts && opts.sweepSide) || 0
    });
    if (kind === 'combat' && Gfx.spawnImpactCollisionVFX) {
      Gfx.spawnImpactCollisionVFX({
        pos: (opts && opts.contactPt) || new THREE.Vector3(G.playerPos.x, (G.hopHeight || 0) + 1.0, G.playerPos.z),
        dir: hDir,
        sweepDir: (opts && opts.sweepDir) || hDir,
        material: isArmoredHero ? 'metal' : 'flesh',
        weaponKind: (opts && opts.weaponKind) || 'slash',
        isBlocked: armorVal >= 2,
        color: 0xfca5a5
      });
    } else {
      Gfx.spawnBloodSpray(G.playerPos, hitDir, 9);
      if (kind === 'combat' && Gfx.spawnHitSpark) Gfx.spawnHitSpark(G.playerPos, 0xfca5a5);
    }
    if (G.playerRig) {
      const broke = Gfx.updateBattleDamageVisuals(G.playerRig, G.hp / Math.max(1, G.maxHp), G.playerPos);
      if (broke) Aud.SFX.armorBreak();
    }
    Gfx.triggerDamageFlash(0.85);
    Cmb.addShake(G, 0.25);

    const df = document.getElementById('damage-flash');
    if (df) {
      df.style.opacity = '1';
      setTimeout(() => { df.style.opacity = '0'; }, 140);
    }

    showFloatText(G.playerPos, `-${dmg}`, '#f87171');
    updateHUD();
    if (G.hp <= 0) {
      if (G.mode === 'overlord') {
        beginDeath(true, '¡Victoria del Overlord!', 'El héroe cayó antes de conquistar el Santuario.');
      } else {
        beginDeath(false, 'Caíste en el Abismo', `Fuiste derrotado por ${sourceName} en el Piso ${G.floor}. El equipo no extraído se perdió.`);
      }
    }
    return true;
  }

  // ==================== TRAPS, FALLS, CHRONICLES & INTERACTABLES ====================
  function segmentHits(a, b, point, radius) {
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const len2 = abx * abx + abz * abz;
    let t = 0;
    if (len2 > 0.000001) {
      t = ((point.x - a.x) * abx + (point.z - a.z) * abz) / len2;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
    }
    const x = a.x + abx * t;
    const z = a.z + abz * t;
    const dx = x - point.x;
    const dz = z - point.z;
    return dx * dx + dz * dz <= radius * radius;
  }

  function springTrap(tr) {
    tr.triggered = true;
    tr.revealed = true;
    tr.cooldown = 2.4;
    if (Wld.updateTrapVisuals) Wld.updateTrapVisuals(G);
    const floor = G.floor || 1;
    const dmg = Math.max(1, Math.round((tr.base || 2) * (1 + (floor - 1) * 0.35)));
    Aud.SFX.trapOpen();
    Cmb.addShake(G, tr.kind === 'rocas' ? 0.55 : 0.32);
    Gfx.spawnBurst(tr.pos, tr.color || 0xf97316, tr.kind === 'hollin' ? 18 : 12, { speed: 6, up: tr.kind === 'rocas' ? 2 : 4 });
    showFloatText(tr.pos, tr.name || '¡Trampa!', '#f97316');
    logMsg(`${tr.name}: te alcanza aunque no te detengas (−${tr.kind === 'foso' ? 'caída' : dmg}).`);
    if (tr.kind === 'foso' && G.floor < 4) {
      triggerFallMechanic();
      return;
    }
    damageHero(dmg, tr.name || 'Trampa', null, true);
    if (tr.kind === 'pua') G.status.bleed = Math.max(G.status.bleed || 0, 3);
    if (tr.kind === 'hollin') G.status.poison = Math.max(G.status.poison || 0, 4);
    if (tr.kind === 'runa') {
      G.status.curse = true;
      G.slowTimer = Math.max(G.slowTimer || 0, 2.4);
    }
    if (tr.kind === 'red') G.rootTimer = Math.max(G.rootTimer || 0, 1.15);
    if (tr.kind === 'dardos' || tr.kind === 'pendulo') {
      const away = G.playerPos.clone().sub(tr.pos);
      if (away.lengthSq() < 0.01) away.set(0, 0, 1);
      away.y = 0;
      away.normalize();
      Phys.applyKnockbackToPlayer(G, away.x, away.z, tr.kind === 'pendulo' ? 9 : 5);
    }
  }

  function tryDisarmTrap(tr) {
    const cls = G.heroClass && G.heroClass.id;
    const skilled = cls === 'vigia' || cls === 'centinela' || cls === 'rastreacriptas' || cls === 'pielcambiante';
    const roll = rollRoomDice();
    if (skilled || roll.best >= 5) {
      tr.triggered = true;
      tr.revealed = true;
      tr.cooldown = 999;
      if (Wld.updateTrapVisuals) Wld.updateTrapVisuals(G);
      logMsg(skilled ? `${G.heroClass.name} desactiva ${tr.name} sin tirar.` : `${roll.text} Desactivas ${tr.name}.`);
      showFloatText(tr.pos, 'Desactivada', '#86efac');
    } else {
      logMsg(`${roll.text} Fallas y ${tr.name} salta.`);
      springTrap(tr);
    }
  }

  function triggerFallMechanic() {
    if (G.floor >= 4) return;
    Aud.SFX.fall();
    G.fallingInPit = true;
    G.pitFallTimer = 0.62;
    G.playerVel.set(0, -4.5, 0);

    const flash = document.getElementById('fall-flash');
    const rawFall = 3;
    let fallDmg = (G.mode === 'hero' && G.heroClass.id === 'cenizero') ? Math.ceil(rawFall * 0.5) : rawFall;
    if (G.trapWard) { fallDmg = 0; G.trapWard = false; logMsg('La Centinela anula la primera caída de este piso.'); }
    if (fallDmg > 0 && G.floorHeat) G.floorHeat.trapped = true;
    logMsg(`¡TRAMPILLA! El suelo colapsa y caes directamente al Piso ${G.floor + 1} (-${fallDmg} Vida).`);
    setTimeout(() => { if (flash) flash.style.opacity = '1'; }, 280);
    G.pendingFallDmg = fallDmg;
  }

  function finishPitFall() {
    const flash = document.getElementById('fall-flash');
    damageHero(G.pendingFallDmg || 3, 'Caída de piso', null, true);
    G.skillCd = 0;
    G.dashCd = 0;
    G.sacrificeCd = 0;
    if (G.mode === 'overlord') G.darkEnergy = Math.min(G.maxDarkEnergy, G.darkEnergy + 25);
    if (G.hp > 0 && G.running) {
      buildFloor(G.floor + 1);
    }
    setTimeout(() => { if (flash) flash.style.opacity = '0'; }, 240);
  }

  function descendNormally() {
    G.skillCd = 0;
    G.dashCd = 0;
    G.sacrificeCd = 0;
    if (G.mode === 'overlord') G.darkEnergy = Math.min(G.maxDarkEnergy, G.darkEnergy + 25);
    if (G.food > 0) {
      G.food -= 1;
      logMsg(`Consumes 1 ración, recargas tus habilidades y desciendes al Piso ${G.floor + 1}.`);
    } else {
      logMsg('¡Sin raciones! El hambre te quita 3 de Vida al descender.');
      damageHero(3, 'Hambre', null, true);
    }
    if (G.hp > 0 && G.running) buildFloor(G.floor + 1);
  }

  function showChoiceModal(kicker, title, desc, buttons, corrupted = false) {
    G.paused = true;
    const dTray = document.getElementById('dice-tray');
    if (dTray) dTray.classList.add('hidden');
    const artBanner = document.getElementById('chronicle-art-banner');
    if (artBanner && window.Abismo.Art) {
      const pickedArt = window.Abismo.Art.pickEncounterArt(kicker, title);
      artBanner.innerHTML = `${pickedArt.svg}<div class="mr-seal" style="background:${pickedArt.seal.bg};border-color:${pickedArt.seal.border}">${pickedArt.seal.glyph}</div>`;
      artBanner.classList.remove('hidden');
    } else if (artBanner) {
      artBanner.classList.add('hidden');
    }
    document.getElementById('chronicle-kicker').textContent = kicker;
    document.getElementById('chronicle-title').textContent = title;
    document.getElementById('chronicle-desc').textContent = desc;
    document.getElementById('chronicle-corrupt-badge').classList.toggle('hidden', !corrupted);
    const box = document.getElementById('chronicle-choices');
    box.innerHTML = '';
    buttons.forEach((b) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `w-full text-left p-3 rounded-lg border text-xs sm:text-sm transition ${b.disabled ? 'bg-slate-950/60 border-slate-800 text-slate-500 cursor-not-allowed' : (b.primary ? 'btn-ember text-white font-bold' : 'btn-dark text-slate-100')}`;
      btn.disabled = !!b.disabled;
      btn.innerHTML = `<div class="font-bold">${b.label}</div>` + (b.sub ? `<div class="text-[11px] text-slate-300 mt-0.5">${b.sub}</div>` : '');
      if (!b.disabled && b.onClick) {
        btn.addEventListener('click', () => {
          if (!b.keepOpen) {
            document.getElementById('chronicle-modal').classList.add('hidden');
            G.paused = false;
          }
          b.onClick();
          updateHUD();
        });
      }
      box.appendChild(btn);
    });
    document.getElementById('chronicle-modal').classList.remove('hidden');
  }

  function openInteractiveDiceModal(opts) {
    const {
      kicker = 'Tirada de Destino',
      title = 'Prueba [◎]',
      desc = '',
      diceCount = Cfg.diceCountForLevel(G.level),
      bonus = 0,
      targetReq = G.status.curse ? 6 : 5,
      onSuccess,
      onFail,
      cancelLabel = null,
      onCancel = null
    } = opts;

    G.paused = true;
    const dieFaces = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
    const tray = document.getElementById('dice-tray');
    const infoEl = document.getElementById('dice-tray-info');
    const rowEl = document.getElementById('dice-faces-row');
    const resEl = document.getElementById('dice-result-label');
    const box = document.getElementById('chronicle-choices');

    document.getElementById('chronicle-kicker').textContent = kicker;
    document.getElementById('chronicle-title').textContent = title;
    document.getElementById('chronicle-desc').textContent = desc;
    document.getElementById('chronicle-corrupt-badge').classList.add('hidden');
    tray.classList.remove('hidden');

    const totalDice = Math.max(1, diceCount);
    const classBonus = (G.heroClass && G.heroClass.id === 'rastreacriptas') ? 1 : 0;
    const netBonus = bonus + classBonus;
    infoEl.textContent = `Dados: ${totalDice}d6${netBonus ? ` (+${netBonus} bonif.)` : ''} · Objetivo: ${targetReq}+${G.status.curse ? ' (Maldición)' : ''}`;

    let rerolled = false;
    let activeInterval = null;
    const stopAnim = () => {
      if (activeInterval) {
        clearInterval(activeInterval);
        activeInterval = null;
      }
    };

    const renderDieCubes = (vals, highlightIdx = -1, stateColor = 'border-amber-500/60 text-amber-200') => {
      rowEl.innerHTML = '';
      vals.forEach((v, idx) => {
        const d = document.createElement('div');
        const hi = idx === highlightIdx ? stateColor : 'border-slate-700 text-slate-300';
        d.className = `w-11 h-11 rounded-lg border-2 flex items-center justify-center text-2xl font-bold bg-slate-900 transition ${hi}`;
        d.textContent = dieFaces[Math.max(0, Math.min(5, v - 1))];
        rowEl.appendChild(d);
      });
    };

    const closeModal = () => {
      stopAnim();
      tray.classList.add('hidden');
      document.getElementById('chronicle-modal').classList.add('hidden');
      G.paused = false;
      updateHUD();
    };

    const runRoll = (autoSuccess = false) => {
      stopAnim();
      box.innerHTML = '';
      resEl.textContent = 'Lanzando dados...';
      let ticks = 0;
      activeInterval = setInterval(() => {
        ticks++;
        const animVals = Array.from({ length: totalDice }, () => 1 + Math.floor(Math.random() * 6));
        renderDieCubes(animVals);
        Aud.SFX.dagger();
        if (ticks >= 7) {
          stopAnim();
          const finalVals = autoSuccess
            ? Array.from({ length: totalDice }, () => 6)
            : Array.from({ length: totalDice }, () => 1 + Math.floor(Math.random() * 6));
          let bestIdx = 0;
          for (let i = 1; i < finalVals.length; i++) {
            if (finalVals[i] > finalVals[bestIdx]) bestIdx = i;
          }
          const bestTotal = Math.min(6, finalVals[bestIdx] + netBonus);
          const ok = autoSuccess || bestTotal >= targetReq;
          renderDieCubes(finalVals, bestIdx, ok ? 'border-emerald-400 text-emerald-300' : 'border-red-400 text-red-300');
          resEl.textContent = ok
            ? `🎲 Resultado: ${bestTotal} — ¡ÉXITO!`
            : `🎲 Resultado: ${bestTotal} (Falto ${targetReq}+)`;
          Aud.SFX[ok ? 'puzzleStep' : 'puzzleFail']();

          if (ok) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'w-full text-left p-3 rounded-lg border btn-ember text-white font-bold text-xs sm:text-sm';
            btn.textContent = 'Reclamar Recompensa';
            btn.addEventListener('click', () => {
              closeModal();
              if (onSuccess) onSuccess(bestTotal);
            });
            box.appendChild(btn);
          } else {
            if (!rerolled && (G.xp >= 1 || G.hp > 2)) {
              const rBtn = document.createElement('button');
              rBtn.type = 'button';
              rBtn.className = 'w-full text-left p-3 rounded-lg border btn-dark text-amber-200 font-bold text-xs sm:text-sm';
              rBtn.innerHTML = `<div>⚡ Proeza: Volver a Tirar (${G.xp >= 1 ? '-1 XP' : '-2 Vida'})</div><div class="text-[11px] text-slate-300 mt-0.5">Repite la tirada completa de tus dados.</div>`;
              rBtn.addEventListener('click', () => {
                rerolled = true;
                if (G.xp >= 1) G.xp -= 1;
                else G.hp = Math.max(1, G.hp - 2);
                updateHUD();
                runRoll(false);
              });
              box.appendChild(rBtn);
            }
            const pIdx = G.potions.indexOf('percepcion');
            if (pIdx !== -1) {
              const pBtn = document.createElement('button');
              pBtn.type = 'button';
              pBtn.className = 'w-full text-left p-3 rounded-lg border btn-dark text-sky-300 font-bold text-xs sm:text-sm';
              pBtn.innerHTML = '<div>🧪 Usar Poción de Percepción (Éxito Seguro)</div>';
              pBtn.addEventListener('click', () => {
                G.potions.splice(pIdx, 1);
                updateHUD();
                runRoll(true);
              });
              box.appendChild(pBtn);
            }
            const fBtn = document.createElement('button');
            fBtn.type = 'button';
            fBtn.className = 'w-full text-left p-3 rounded-lg border btn-dark text-slate-200 text-xs sm:text-sm font-bold';
            fBtn.textContent = 'Aceptar Destino';
            fBtn.addEventListener('click', () => {
              closeModal();
              if (onFail) onFail(bestTotal);
            });
            box.appendChild(fBtn);
          }
        }
      }, 70);
    };

    renderDieCubes(Array.from({ length: totalDice }, () => 1));
    resEl.textContent = G.guaranteedSkillCheck ? 'Percepción activa: ¡Éxito asegurado!' : 'Listo para lanzar';
    box.innerHTML = '';

    const rollBtn = document.createElement('button');
    rollBtn.type = 'button';
    rollBtn.className = 'w-full text-left p-3 rounded-lg border btn-ember text-white font-bold text-xs sm:text-sm';
    rollBtn.textContent = '🎲 Lanzar Dados';
    rollBtn.addEventListener('click', () => {
      const auto = !!G.guaranteedSkillCheck;
      if (auto) G.guaranteedSkillCheck = false;
      runRoll(auto);
    });
    box.appendChild(rollBtn);

    if (cancelLabel) {
      const cBtn = document.createElement('button');
      cBtn.type = 'button';
      cBtn.className = 'w-full text-left p-3 rounded-lg border btn-dark text-slate-300 text-xs sm:text-sm';
      cBtn.textContent = cancelLabel;
      cBtn.addEventListener('click', () => {
        closeModal();
        if (onCancel) onCancel();
      });
      box.appendChild(cBtn);
    }

    document.getElementById('chronicle-modal').classList.remove('hidden');
  }

  function openChronicle(interactable) {
    G.paused = true;
    const dTray = document.getElementById('dice-tray');
    if (dTray) dTray.classList.add('hidden');
    Aud.SFX.chronicle();
    interactable.used = true;
    Gfx.getWorldGroup().remove(interactable.mesh);

    const ch = Cfg.CHRONICLES[Math.floor(Math.random() * Cfg.CHRONICLES.length)];
    const corrupted = Math.random() < 0.45;
    document.getElementById('chronicle-kicker').textContent = 'Crónica del Umbral';
    document.getElementById('chronicle-title').textContent = ch.title;
    document.getElementById('chronicle-desc').textContent = ch.desc;
    document.getElementById('chronicle-corrupt-badge').classList.toggle('hidden', !corrupted);

    const chronicleApi = {
      healPlayer,
      givePotion,
      gainXP,
      damageHero,
      grantRandomGear,
      logMsg,
      updateTrapVisuals: () => Wld.updateTrapVisuals(G)
    };

    const box = document.getElementById('chronicle-choices');
    box.innerHTML = '';
    ch.choices.forEach((c) => {
      const blocked = corrupted && c.safe;
      const btn = document.createElement('button');
      btn.className = `w-full text-left p-3 rounded-lg border text-xs sm:text-sm transition ${blocked ? 'bg-slate-950/60 border-purple-900/60 text-slate-500 cursor-not-allowed' : 'btn-dark text-slate-100'}`;
      btn.disabled = blocked;
      const showHint = G.heroClass.id === 'tejedor';
      btn.innerHTML = `<div class="font-bold">${c.label}${blocked ? ' [Sellada por el Overlord]' : ''}</div>` +
        (showHint ? `<div class="text-[11px] text-purple-300 mt-0.5">Lectura Profunda: ${c.hint}</div>` : '');
      if (!blocked) {
        btn.addEventListener('click', () => {
          document.getElementById('chronicle-modal').classList.add('hidden');
          G.paused = false;
          c.effect(G, chronicleApi);
          updateHUD();
        });
      }
      box.appendChild(btn);
    });
    document.getElementById('chronicle-modal').classList.remove('hidden');
  }

  function openBonfireModal(interactable) {
    Aud.SFX.potion();
    interactable.used = true;
    Gfx.getWorldGroup().remove(interactable.mesh);
    G.skillCd = 0;
    G.dashCd = 0;
    G.sacrificeCd = 0;
    showChoiceModal(
      'Hoguera del Campamento',
      'Reposo y Preparación',
      'Tus habilidades se recargan junto al fuego. Elige cómo aprovechar el campamento:',
      [
        {
          label: 'Reponer Vitalidad (Mínimo 10 HP o +6 Vida)',
          sub: 'Limpia sangrado y restaura fuerzas rápidamente.',
          onClick: () => {
            G.status.bleed = 0;
            const targetHp = Math.max(10, G.hp + 6);
            const gain = Math.max(0, Math.min(G.maxHp, targetHp) - G.hp);
            if (gain > 0) healPlayer(gain);
            else showFloatText(G.playerPos, 'Vitalidad al Máximo', '#4ade80');
            logMsg('Descansas en la hoguera: habilidades recargadas y vitalidad repuesta.');
            if (G.modules && G.modules.ladera) raiseTorment(1);
          }
        },
        {
          label: 'Entrenamiento Táctico (+3 XP, cura Ceguera)',
          sub: 'Afila tus reflejos para la próxima Prueba de Habilidad [◎].',
          onClick: () => {
            G.status.blind = 0;
            gainXP(3);
            showFloatText(G.playerPos, '+3 XP', '#facc15');
            logMsg('Entrenas junto a la hoguera (+3 XP y visión despejada).');
          }
        },
        {
          label: 'Preparar Raciones (+2 Raciones, +2 Vida)',
          sub: 'Asegura alimento para descender a los pisos profundos.',
          onClick: () => {
            G.food += 2;
            healPlayer(2);
            showFloatText(G.playerPos, '+2 Raciones', '#34d399');
            logMsg('Cocinas provisiones junto a la hoguera (+2 Raciones, +2 Vida).');
          }
        }
      ]
    );
  }

  function openShrineModal(interactable) {
    Aud.SFX.chronicle();
    interactable.used = true;
    Gfx.getWorldGroup().remove(interactable.mesh);
    const startShrineDice = (bonus) => {
      openInteractiveDiceModal({
        kicker: 'Santuario del Concilio',
        title: 'Altar de Bendición',
        desc: `Tiras ${Cfg.diceCountForLevel(G.level)}d6 y te quedas con el mejor: 5–6 otorga Bendición Sagrada (+1 Armadura permanente, purificación y +3 Vida); 3–4 purifica (+3 Vida).`,
        diceCount: Cfg.diceCountForLevel(G.level),
        bonus,
        targetReq: 5,
        onSuccess: (die) => {
          G.status.poison = 0;
          G.status.curse = false;
          G.status.blind = 0;
          G.status.bleed = 0;
          G.armor += 1;
          healPlayer(3);
          showFloatText(G.playerPos, `¡Bendición! (🎲${die}) +1 Arm`, '#facc15');
          logMsg(`Santuario (🎲${die}): ¡Bendición Sagrada! Curas todos los males, +1 Armadura y +3 Vida.`);
        },
        onFail: (die) => {
          if (die >= 3) {
            G.status.poison = 0;
            G.status.curse = false;
            G.status.blind = 0;
            healPlayer(3);
            showFloatText(G.playerPos, `Purificado (🎲${die})`, '#34d399');
            logMsg(`Santuario (🎲${die}): Curas Veneno, Maldición y Ceguera (+3 Vida).`);
          } else {
            gainXP(2);
            showFloatText(G.playerPos, `Presagio (🎲${die}) +2 XP`, '#cbd5e1');
            logMsg(`Santuario (🎲${die}): Recibes una visión silenciosa (+2 XP).`);
          }
        }
      });
    };
    showChoiceModal(
      'Santuario del Concilio',
      'Altar de Bendición',
      'Puedes arrojar 1 Oro para sumar +1 al dado sagrado, o rezar sin ofrenda.',
      [
        {
          label: `Ofrendar 1 Oro (+1 al dado) [Tienes ${G.gold} Oro]`,
          sub: 'Con 5–6 obtienes Bendición (+1 Armadura permanente, curación y purificación).',
          disabled: G.gold < 1,
          keepOpen: true,
          onClick: () => {
            G.gold -= 1;
            Aud.SFX.coin();
            startShrineDice(1);
          }
        },
        {
          label: 'Rezar sin ofrenda (1d6)',
          sub: 'Lanza el dado sagrado sin gastar oro.',
          keepOpen: true,
          onClick: () => startShrineDice(0)
        }
      ]
    );
  }

  function openTombModal(interactable) {
    Aud.SFX.chronicle();
    interactable.used = true;
    Gfx.getWorldGroup().remove(interactable.mesh);
    openInteractiveDiceModal({
      kicker: 'Tumba Antigua',
      title: 'Sarcófago Sellado [Prueba ◎]',
      desc: 'Un sepulcro del Concilio guarda reliquias. Éxito: Objeto Raro+, +3 XP y +3 Oro. Fallo: Maldición, Ceguera (8s) y guardián.',
      diceCount: Cfg.diceCountForLevel(G.level),
      bonus: (G.heroClass && G.heroClass.id === 'cantor') ? 1 : 0,
      targetReq: G.status.curse ? 6 : 5,
      onSuccess: (roll) => {
        Aud.SFX.lootDrop();
        G.gold += 3;
        gainXP(3);
        spawnLootDrop(interactable.pos, { type: 'item', item: pickFloorLootItem(true) }, null, 0.25);
        showFloatText(interactable.pos, `¡Tumba Abierta! (🎲${roll})`, '#facc15');
      },
      onFail: (roll) => {
        Aud.SFX.trapOpen();
        G.status.curse = true;
        G.status.blind = 8.0;
        showFloatText(interactable.pos, `¡Maldición! (🎲${roll})`, '#a855f7');
        const gp = Phys.resolveWalkablePosition(G, interactable.pos, interactable.pos.clone().add(new THREE.Vector3(2.2, 0, 1.5)), 0.45, false);
        spawnEnemyEntity(gp, G.floor, { archetype: 'zombie', variantSeed: Math.floor(Math.random() * 9999) });
        logMsg('El sello antiguo detona: sufres Maldición, Ceguera (8s) y despierta un Zombi.');
      },
      cancelLabel: 'Dejar descansar a los muertos (+1 XP)',
      onCancel: () => {
        gainXP(1);
        logMsg('Respetas el reposo de la tumba (+1 XP).');
      }
    });
  }

  function openMerchantModal() {
    Aud.SFX.coin();
    if (G.modules && G.modules.ladera) raiseTorment(1);
    const renderShop = () => {
      const potNames = G.potions.map((k) => Cfg.POTION_DEFS[k].name).join(', ') || 'Ninguna';
      const buttons = [
        {
          label: 'Comprar 1 Ración (2 Oro)',
          sub: 'Imprescindible para no perder Vida al bajar de piso.',
          disabled: G.gold < 2,
          keepOpen: true,
          onClick: () => {
            G.gold -= 2;
            G.food += 1;
            Aud.SFX.coin();
            logMsg('Compras +1 Ración al Mercader.');
            renderShop();
          }
        },
        {
          label: 'Comprar Poción de Curación (3 Oro)',
          sub: '+6 Vida y corta el sangrado.',
          disabled: G.gold < 3 || G.potions.length >= G.maxPotions || G.potions.includes('curacion'),
          keepOpen: true,
          onClick: () => {
            G.gold -= 3;
            givePotion('curacion');
            Aud.SFX.coin();
            renderShop();
          }
        },
        {
          label: 'Comprar Poción de Fuego (3 Oro)',
          sub: 'Inflige 7 de daño ígneo en área.',
          disabled: G.gold < 3 || G.potions.length >= G.maxPotions || G.potions.includes('fuego'),
          keepOpen: true,
          onClick: () => {
            G.gold -= 3;
            givePotion('fuego');
            Aud.SFX.coin();
            renderShop();
          }
        },
        {
          label: 'Comprar Poción de Escarcha (3 Oro)',
          sub: 'Congela a los enemigos cercanos durante 3.6s.',
          disabled: G.gold < 3 || G.potions.length >= G.maxPotions || G.potions.includes('escarcha'),
          keepOpen: true,
          onClick: () => {
            G.gold -= 3;
            givePotion('escarcha');
            Aud.SFX.coin();
            renderShop();
          }
        },
        {
          label: 'Comprar Equipo del Piso (6 Oro)',
          sub: 'Equipa una pieza aleatoria para tus ranuras actuales.',
          disabled: G.gold < 6,
          keepOpen: true,
          onClick: () => {
            G.gold -= 6;
            const it = pickFloorLootItem(false);
            equipItem(it, G.playerPos.clone());
            renderShop();
          }
        }
      ];

      ['weapon', 'armor', 'relic'].forEach((sl) => {
        const it = G.equipment[sl];
        if (it) {
          const val = getSalvageGold(it);
          buttons.push({
            label: `Vender ${it.name} (+${val} Oro)`,
            sub: formatItemStats(it),
            keepOpen: true,
            onClick: () => {
              if (it.bonusHp) {
                G.maxHp = Math.max(4, G.maxHp - it.bonusHp);
                G.hp = Math.min(G.maxHp, G.hp);
              }
              G.equipment[sl] = null;
              G.gold += val;
              if (G.playerRig) Gfx.applyGearVisuals(G.playerRig, G.equipment);
              Aud.SFX.coin();
              logMsg(`Vendes ${it.name} por +${val} Oro.`);
              renderShop();
            }
          });
        }
      });

      if (G.potions.length > 0) {
        const lastPot = G.potions[G.potions.length - 1];
        buttons.push({
          label: `Vender Poción de ${Cfg.POTION_DEFS[lastPot].name} (+2 Oro)`,
          sub: 'Libera un espacio en el cinturón.',
          keepOpen: true,
          onClick: () => {
            G.potions.pop();
            G.gold += 2;
            Aud.SFX.coin();
            logMsg(`Vendes Poción de ${Cfg.POTION_DEFS[lastPot].name} por +2 Oro.`);
            renderShop();
          }
        });
      }

      buttons.push({
        label: 'Cerrar Tienda y Seguir Explorando',
        primary: true,
        onClick: () => {}
      });

      showChoiceModal(
        'Mercader del Concilio',
        'Comercio Subterráneo',
        `Oro: ${G.gold} · Raciones: ${G.food} · Cinturón (${G.potions.length}/${G.maxPotions}): ${potNames}`,
        buttons
      );
    };
    renderShop();
  }

  const Lore = () => window.Abismo.Lore;

  function codexKey() {
    return (Cfg.LORE && Cfg.LORE.storageKey) || 'abismo_ceniza_codice_v1';
  }

  function rememberFragment(id) {
    if (!id) return;
    if (G.codexIds.indexOf(id) !== -1) return;
    G.codexIds.push(id);
    if (Lore()) Lore().saveCodex(codexKey(), G.codexIds);
  }

  function partyHasClass(id) {
    if (G.heroClass && G.heroClass.id === id) return true;
    if (G.companion && G.companion.classId === id) return true;
    return false;
  }

  function tormentPrice() {
    if (!G.torment || G.torment.done) return 0;
    const per = (Cfg.TORMENT && Cfg.TORMENT.pricePerStep) || 1;
    return G.torment.step >= 2 ? G.torment.step * per : 0;
  }

  function raiseTorment(d) {
    if (!G.modules || !G.modules.ladera || !G.torment) {
      if (G.modules && G.modules.ladera && G.torment && G.torment.done) {
        if (d > 0) damageHero(1, 'Angustia', null, true);
        else if (d < 0) healPlayer(1);
      }
      return;
    }
    if (G.torment.done) {
      if (d > 0) damageHero(1, 'Angustia', null, true);
      else if (d < 0) healPlayer(1);
      return;
    }
    const max = (Cfg.TORMENT && Cfg.TORMENT.steps) || 7;
    G.torment.step = Math.max(0, Math.min(max, G.torment.step + d));
    const aura = Lore() && Lore().auraById(G.torment.auraId);
    logMsg(`Peso de la ladera: ${G.torment.step}/${max}. ${aura && aura.steps[G.torment.step - 1] ? aura.steps[G.torment.step - 1] : ''}`);
    if (aura && G.torment.step >= aura.ghostAt) ensureGhost();
    if (G.torment.step >= max) releaseTormentor();
    updateHUD();
  }

  function ensureGhost() {
    if (!G.torment || G.torment.ghostAlive) return;
    const aura = Lore().auraById(G.torment.auraId);
    const step = G.torment.step;
    const pos = G.playerPos.clone().add(new THREE.Vector3(2.1, 0, -0.4));
    spawnEnemyEntity(pos, G.floor, {
      archetype: 'acolyte',
      modelOverride: 'ghost',
      colorOverride: 0x38bdf8,
      accentOverride: 0xe0f2fe
    });
    const e = G.enemies[G.enemies.length - 1];
    const T = Cfg.TORMENT;
    const party = 1 + ((G.partySize || 1) - 1) * (T.partyHp || 0.4);
    e.hp = e.maxHp = Math.max(8, Math.round((T.ghostHp + step * T.ghostHpPerStep) * party));
    e.dmg = T.ghostDmg + Math.floor(step * T.ghostDmgPerStep);
    e.name = 'El Residuo';
    e.isGhost = true;
    e.tormentHit = aura ? aura.ghostStatus : 'bleed';
    G.torment.ghostAlive = true;
    logMsg('El Residuo se separa del peso y camina hacia ti.');
    rememberFragment('lad_residuo');
  }

  function releaseTormentor() {
    if (!G.torment || G.torment.released) return;
    G.torment.released = true;
    const aura = Lore().auraById(G.torment.auraId);
    const t = Lore().tormentorById(aura.tormentor);
    const T = Cfg.TORMENT;
    const tier = Math.max(0, Math.min(3, (G.floor || 1) - 1));
    const party = 1 + ((G.partySize || 1) - 1) * (T.partyHp || 0.4);
    const pos = G.playerPos.clone().add(new THREE.Vector3(-2.2, 0, 0.2));
    spawnEnemyEntity(pos, G.floor, {
      archetype: 'brute',
      modelOverride: 'tor_' + t.id,
      scaleMul: 1.28
    });
    const e = G.enemies[G.enemies.length - 1];
    e.hp = e.maxHp = Math.round(T.bossHp[tier] * party);
    e.dmg = T.bossDmg[tier];
    e.name = t.name;
    e.isTormentor = true;
    e.tormentorId = t.id;
    e.tormentHit = t.status;
    e.phase2 = false;
    rememberFragment('tor_' + t.id);
    logMsg(t.line);
    showChoiceModal('Atormentador', t.name, t.line + ' ' + t.phase2, [
      { label: 'Enfrentarlo', primary: true, onClick: () => {} }
    ]);
  }

  function grantScroll() {
    if (!Cfg.SCROLLS || !Cfg.SCROLLS.length) return;
    if (G.modules && G.modules.pergaminos && G.scrolls.length >= 1) {
      logMsg('Solo puedes llevar un pergamino de dos caras.');
      return;
    }
    const sc = Cfg.SCROLLS[Math.floor(Math.random() * Cfg.SCROLLS.length)];
    G.scrolls.push(Object.assign({}, sc));
    logMsg(`Obtienes ${sc.name}.`);
  }

  function resolveHorror() {
    if (G.floorHeat) G.floorHeat.fought = true;
    rememberFragment('lad_cosa');
    if (G.floor >= 4) {
      const roll = rollRoomDice();
      if (roll.best >= 5) logMsg(`${roll.text} Lo Que No Cabe te deja pasar.`);
      else {
        damageHero(4, 'Lo Que No Cabe', null, true);
        logMsg(`${roll.text} Te roza. No se puede matar.`);
      }
      return;
    }
    damageHero(2, 'Lo Que No Cabe', null, true);
    if (G.modules && G.modules.ladera) raiseTorment(1);
    logMsg('Huyes de Lo Que No Cabe. En este piso no se vence: solo se paga haberlo visto.');
  }

  function openLoreEvent(it) {
    const L = Lore();
    if (!L) return;
    const ev = L.pickEvent({
      floor: G.floor,
      heroClass: G.heroClass && G.heroClass.id,
      patron: G.patron && G.patron.id,
      tale: G.tale,
      seen: G.taleSeen
    });
    if (!ev) {
      logMsg('El eco se apaga sin frase.');
      if (it) it.used = true;
      return;
    }
    G.taleSeen[ev.id] = true;
    rememberFragment(ev.id);
    const buttons = ev.choices.map((c) => {
      const locked = c.needClass && !partyHasClass(c.needClass);
      return {
        label: c.label,
        sub: (c.hint || '') + (locked ? ' Te falta esa clase en el grupo.' : ''),
        disabled: locked,
        onClick: () => {
          if (it && it.mesh) Gfx.getWorldGroup().remove(it.mesh);
          if (it) it.used = true;
          resolveLoreChoice(ev, c);
        }
      };
    });
    buttons.push({ label: 'Seguir de largo', primary: true, onClick: () => {} });
    showChoiceModal('Eco', ev.title, ev.text, buttons);
  }

  function resolveLoreChoice(ev, c) {
    if (c.needClass && !partyHasClass(c.needClass)) {
      logMsg('Nadie del grupo tiene ese oficio.');
      return;
    }
    if (c.flag) {
      G.tale[c.flag[0]] = c.flag[1];
      logMsg(`Queda anotado: ${c.flag[0]} = ${c.flag[1]}.`);
    }
    let fx = c.fx || [];
    let text = c.label;
    if (c.roll && c.outcomes) {
      const roll = rollRoomDice();
      if (G.torment && !G.torment.done && G.torment.auraId === 'sueno') raiseTorment(1);
      const outcomes = c.outcomes.slice().sort((a, b) => b.min - a.min);
      let best = roll.best;
      if (G.torment && !G.torment.done && G.torment.auraId === 'sueno') best = Math.min(6, best + 1);
      if (G.torment && !G.torment.done && G.torment.auraId === 'sueno' && G.torment.step >= 4) best = roll.faces ? roll.faces[0] : best;
      const picked = outcomes.find((o) => best >= o.min) || outcomes[outcomes.length - 1];
      let pickedFx = picked.fx || [];
      if (G.modules && G.modules.roguelike && best >= 4) {
        pickedFx = pickedFx.filter((f) => f.kind === 'dmg' || f.kind === 'torment' || f.kind === 'curse' || f.kind === 'trap');
        text = `${roll.text} ${picked.text} El sondeo no deja premio.`;
      } else text = `${roll.text} ${picked.text}`;
      fx = pickedFx;
    }
    applyRoomFx(fx, G.playerPos.clone());
    logMsg(`${ev.title}: ${text}`);
    showChoiceModal('Consecuencia', ev.title, text, [{ label: 'Cerrar', primary: true, onClick: () => {} }]);
  }

  function openDelving(room) {
    const L = Lore();
    if (!L || !G.modules || !G.modules.sondeo) return;
    const pair = L.pickDelving({ hard: !!G.modules.sondeoDuro, blind: G.status.blind > 0 });
    const buttons = pair.map((card, idx) => ({
      label: card.title,
      sub: card.text,
      onClick: () => {
        resolveDelvingCard(card, true);
        if ((G.partySize || 1) > 1 && pair.length > 1) {
          const other = pair[idx === 0 ? 1 : 0];
          if (other && other.id !== card.id) {
            logMsg(`Tu compañero enfrenta: ${other.title}.`);
            resolveDelvingCard(other, false);
          }
        }
      }
    }));
    showChoiceModal('Sondeo', pair.length > 1 ? 'Dos hallazgos' : 'Un hallazgo', 'Te quedas con uno. Si no estás solo, el otro le toca a tu compañero.', buttons);
  }

  function resolveDelvingCard(card, primary) {
    let fx = card.fx || [];
    let text = card.text;
    if (card.roll && card.outcomes) {
      const roll = rollRoomDice();
      const outcomes = card.outcomes.slice().sort((a, b) => b.min - a.min);
      const picked = outcomes.find((o) => roll.best >= o.min) || outcomes[outcomes.length - 1];
      fx = picked.fx || [];
      text = `${roll.text} ${picked.text}`;
      if (G.modules && G.modules.roguelike && roll.best >= 4) {
        fx = fx.filter((f) => f.kind === 'dmg' || f.kind === 'torment' || f.kind === 'curse');
      }
    }
    if (!primary) {
      fx = fx.map((f) => Object.assign({}, f, { n: f.n ? Math.max(1, Math.ceil(Math.abs(f.n) / 2)) * (f.n < 0 ? -1 : 1) : f.n }));
    }
    applyRoomFx(fx, G.playerPos.clone());
    logMsg(`${card.title}. ${text}`);
  }

  function openChapter(floorNum, closing, boss) {
    const L = Lore();
    if (!L || G.mode !== 'hero') return;
    const chap = L.CHAPTERS[floorNum];
    if (!chap) return;
    rememberFragment('cap_' + floorNum);
    const body = closing ? chap.close : chap.enter;
    const extra = closing && boss ? ' ' + L.bossSpeech(boss, G.tale) : '';
    showChoiceModal(closing ? 'Cierre del piso' : 'Capítulo', chap.title, body + extra, [
      { label: 'Seguir', primary: true, onClick: () => {} }
    ]);
  }

  function openPeso(it) {
    if (!G.torment) return;
    if (G.torment.done) {
      logMsg('El poste ya no pesa.');
      return;
    }
    showChoiceModal('Ladera', 'Poste del peso', 'Apoyarte sube el medidor y te quita 1 de vida. Al llenarse, el atormentador sale.', [
      { label: 'Apoyar el hombro', sub: 'Angustia +1, −1 vida.', onClick: () => { damageHero(1, 'Poste del peso', null, true); raiseTorment(1); } },
      { label: 'No tocarlo', primary: true, onClick: () => {} }
    ]);
  }

  function useJewel() {
    if (!G.jewel) { logMsg('No llevas joya.'); return; }
    if (!G.jewelReady) { logMsg('La joya está gastada. Hay que pagar su refresco. Una hoguera no basta.'); return; }
    G.jewelReady = false;
    const id = G.jewel.id;
    if (id === 'cuenta_rajada') {
      G.revealTraps = true;
      if (Wld.updateTrapVisuals) Wld.updateTrapVisuals(G);
      logMsg('La Cuenta Rajada enseña las trampillas.');
    } else if (id === 'sortija_hambre') {
      G.nextHitBonus = 3;
      logMsg('La Sortija Hambrienta muerde tu próximo golpe.');
    } else if (id === 'arete_tos') {
      G.status.poison = Math.max(G.status.poison, 3);
      for (let i = G.enemies.length - 1; i >= 0; i--) {
        const e = G.enemies[i];
        if (e.pos.distanceTo(G.playerPos) <= 4.5) Cmb.damageEnemy(G, e, 2, e.pos.clone().sub(G.playerPos).setY(0).normalize(), 2, false);
      }
      logMsg('El Arete de Tos envenena el aire, y a ti.');
    }
    updateHUD();
  }

  function refreshJewel() {
    if (!G.jewel || G.jewelReady) return;
    const j = Lore().jewelById(G.jewel.id);
    if (!j) return;
    if (j.refreshKind === 'gold') {
      if (G.gold < j.refreshN) { logMsg('Falta oro para despertar la joya.'); return; }
      G.gold -= j.refreshN;
    } else if (j.refreshKind === 'food') {
      if (G.food < j.refreshN) { logMsg('Falta ración para despertar la joya.'); return; }
      G.food -= j.refreshN;
    } else if (j.refreshKind === 'hp') {
      damageHero(j.refreshN, j.name, null, true);
    }
    G.jewelReady = true;
    logMsg(`${j.name} despierta de nuevo.`);
    updateHUD();
  }

  function renderCodice() {
    const L = Lore();
    const box = document.getElementById('codice-body');
    const prog = document.getElementById('codice-progress');
    if (!box || !L) return;
    const all = L.fragmentList();
    const known = {};
    G.codexIds.forEach((id) => { known[id] = true; });
    if (prog) prog.textContent = `${G.codexIds.length}/${all.length}`;
    const themes = Object.keys(L.THEME_LABELS);
    box.innerHTML = themes.map((th) => {
      const items = all.filter((f) => f.theme === th);
      if (!items.length) return '';
      const rows = items.map((f) => {
        if (!known[f.id]) return `<li class="text-slate-500">${f.title} — aún no lo has oído</li>`;
        return `<li><strong class="text-amber-100">${f.title}</strong><div class="text-slate-300">${f.body}</div></li>`;
      }).join('');
      return `<section class="mb-3"><h3 class="text-xs uppercase tracking-wide text-amber-300 mb-1">${L.THEME_LABELS[th]}</h3><ul class="space-y-1 text-xs">${rows}</ul></section>`;
    }).join('');
  }

  function openCodice() {
    renderCodice();
    const modal = document.getElementById('codice-modal');
    if (modal) modal.classList.remove('hidden');
  }

  function pollDelving() {
    if (!G.running || G.paused || !G.modules || !G.modules.sondeo) return;
    for (let i = 0; i < G.rooms.length; i++) {
      const r = G.rooms[i];
      if (!r || r.delved || r.type === 'corridor' || r.type === 'start' || r.type === 'boss') continue;
      const dx = Math.abs(G.playerPos.x - r.x);
      const dz = Math.abs(G.playerPos.z - r.z);
      if (dx <= r.w * 0.5 && dz <= r.h * 0.5) {
        r.delved = true;
        openDelving(r);
        return;
      }
    }
  }

  function handleInteract() {
    if (G.paused || !G.running) return;
    if (G.activeLoot) {
      const idx = G.lootDrops.indexOf(G.activeLoot);
      const item = G.activeLoot.item;
      if (idx !== -1) removeLootDrop(idx);
      G.activeLoot = null;
      equipItem(item, G.playerPos.clone());
      return;
    }
    if (!G.activeInteract && G.nearTrap) {
      tryDisarmTrap(G.nearTrap);
      return;
    }
    if (!G.activeInteract) return;
    const it = G.activeInteract;
    if (it.type === 'chronicle') {
      openChronicle(it);
    } else if (it.type === 'shrine') {
      openShrineModal(it);
    } else if (it.type === 'tomb') {
      openTombModal(it);
    } else if (it.type === 'merchant') {
      openMerchantModal();
    } else if (it.type === 'campfire') {
      openBonfireModal(it);
    } else if (it.type === 'site') {
      openSite(it);
    } else if (it.type === 'eco') {
      openLoreEvent(it);
    } else if (it.type === 'peso') {
      openPeso(it);
    } else if (it.type === 'class_seal') {
      it.used = true;
      Gfx.getWorldGroup().remove(it.mesh);
      const have = G.heroClass.id === it.needClass || (G.companion && G.companion.classId === it.needClass);
      if (G.heroClass.id === 'sin_maestro') {
        damageHero(1, 'Memoria ajena', null, true);
        G.gold += 2;
        healPlayer(1);
        logMsg('El Sin Maestro fuerza el sello con un recuerdo robado (−1 vida).');
      } else if (have) {
        G.gold += 2;
        healPlayer(2);
        logMsg(`${it.sealName || 'Sello'}: tu oficio (o el de tu compañero) lo abre sin coste. +2 Oro, +2 Vida.`);
        showFloatText(it.pos, 'Sello aliado', '#fde68a');
      } else {
        const cost = (Cfg.CLASS && Cfg.CLASS.soloSealHpCost) || 3;
        damageHero(cost, it.sealName || 'Sello', null, true);
        logMsg(`${it.sealName || 'Sello'}: no eres ${it.needClass}. Lo fuerzas y pagas ${cost} de Vida. En grupo, la clase adecuada lo abre gratis.`);
        showFloatText(it.pos, `-${cost} Vida`, '#f87171');
      }
      gainXP(2);
    } else if (it.type === 'cache') {
      it.used = true;
      Gfx.getWorldGroup().remove(it.mesh);
      Aud.SFX.lootDrop();
      G.food += 1;
      G.gold += 2;
      logMsg('Alijo de paso: +1 Ración y +2 Oro.');
      showFloatText(it.pos, '+Ración', '#34d399');
    } else if (it.type === 'chest') {
      it.used = true;
      Gfx.getWorldGroup().remove(it.mesh);
      Aud.SFX.lootDrop();
      Gfx.spawnBurst(it.pos, 0xfbbf24, 16, { speed: 6.5, up: 4.5 });
      const dangerNear = G.enemies.some((e) => e.pos.distanceTo(it.pos) < 8.5);
      const chestGold = dangerNear ? 2 : 5;
      spawnLootDrop(it.pos, { type: 'gold', amount: chestGold }, null, 0.2);
      spawnLootDrop(it.pos, { type: 'item', item: pickFloorLootItem(false) }, null, 0.3);
      const chk = rollSkillCheck(0);
      if (chk.success) {
        const potKeys = Object.keys(Cfg.POTION_DEFS);
        const pk = potKeys[Math.floor(Math.random() * potKeys.length)];
        spawnLootDrop(it.pos, { type: 'potion', item: { potionKey: pk, ...Cfg.POTION_DEFS[pk] } }, null, 0.28);
        showFloatText(it.pos, '¡Prueba [◎] +Poción!', '#38bdf8');
      }
      logMsg(`Abres el Cofre Rúnico (+${chestGold} Oro${chk.success ? ' y Poción extra' : ''}).`);
      if (G.modules && G.modules.ladera) raiseTorment(1);
    } else if (it.type === 'event_chest') {
      it.used = true;
      Gfx.getWorldGroup().remove(it.mesh);
      Aud.SFX.lootDrop();
      Gfx.spawnBurst(it.pos, 0xa855f7, 20, { speed: 7.5, up: 5.0 });
      spawnLootDrop(it.pos, { type: 'gold', amount: 2 }, null, 0.2);
      spawnLootDrop(it.pos, { type: 'gold', amount: 2 }, null, 0.25);
      spawnLootDrop(it.pos, { type: 'food', amount: 1 }, null, 0.25);
      spawnLootDrop(it.pos, { type: 'item', item: pickFloorLootItem(true) }, null, 0.35);
      logMsg('¡Abres el Cofre de Evento y obtienes un botín extraordinario!');
    } else if (it.type === 'rune_tablet') {
      Aud.SFX.chronicle();
      logMsg(`Inscripción Antigua: ${it.clueText}`);
      showChoiceModal(
        'Inscripción Rúnica',
        'Tablilla Erosionada',
        it.clueText,
        [{ label: 'Memorizar inscripción', primary: true, onClick: () => {} }]
      );
    } else if (it.type === 'rune_pedestal') {
      const ev = (G.dungeonEvents || []).find((d) => d.uid === it.eventUid);
      if (!ev || ev.solved) return;
      const expected = ev.sequence[ev.progress];
      if (expected && it.runeId === expected.id) {
        it.used = true;
        if (it.mesh.userData.beamMesh) it.mesh.userData.beamMesh.visible = true;
        if (ev.gate && ev.gate.lockMeshes && ev.gate.lockMeshes[ev.progress]) {
          const lm = ev.gate.lockMeshes[ev.progress];
          lm.material.color.setHex(0xfacc15);
          lm.material.emissive.setHex(0xfacc15);
          lm.material.emissiveIntensity = 1.7;
        }
        ev.progress += 1;
        Aud.SFX.puzzleStep();
        Gfx.spawnBurst(it.pos, expected.color, 12, { speed: 5.5, up: 4.0 });
        showFloatText(it.pos, `Sello ${ev.progress}/3`, it.runeHex || '#38bdf8');
        if (ev.progress >= ev.sequence.length) {
          ev.solved = true;
          if (ev.gate) unlockDungeonGate(ev.gate);
          gainXP(4);
          spawnLootDrop(it.pos, { type: 'gold', amount: 3 }, null, 0.2);
          spawnLootDrop(it.pos, { type: 'item', item: pickFloorLootItem(false) }, null, 0.35);
          G.bannerOverrideData = {
            title: 'Verja Sellada por Runas — ¡Abierta!',
            status: 'Resuelto',
            sub: 'La barrera hacia la sala del Jefe ha descendido (+4 XP).'
          };
          G.bannerOverrideTimer = 4.0;
          logMsg('¡Sellos completados! Se abre la verja hacia el Jefe.');
        }
      } else {
        Aud.SFX.puzzleFail();
        ev.progress = 0;
        (ev.pedestals || []).forEach((ped) => {
          ped.used = false;
          if (ped.mesh && ped.mesh.userData.beamMesh) ped.mesh.userData.beamMesh.visible = false;
        });
        if (ev.gate && ev.gate.lockMeshes) {
          ev.gate.lockMeshes.forEach((lm) => {
            lm.material.color.setHex(0x334155);
            lm.material.emissive.setHex(0x0f172a);
            lm.material.emissiveIntensity = 0.35;
          });
        }
        Gfx.spawnBurst(it.pos, 0x94a3b8, 10, { speed: 4.5 });
        showFloatText(it.pos, 'El sello se disipa...', '#94a3b8');
        logMsg('El orden rúnico no resuena: los pedestales se apagan.');
      }
    } else if (it.type === 'stairs') {
      descendNormally();
    } else if (it.type === 'extract') {
      const savedList = extractEquipmentToStash();
      Aud.SFX.victory();
      endGame(true, 'Extracción Exitosa', `Saliste con vida del Piso ${G.floor}. Tu equipo fue asegurado en el Alijo.`, savedList);
    }
  }

  // ==================== DYNAMIC DUNGEON EVENTS & PUZZLES ====================
  function unlockDungeonGate(gate) {
    if (!gate || gate.opened) return;
    gate.opened = true;
    if (gate.wall) gate.wall.disabled = true;
    Aud.SFX.gateOpen();
    const gPos = new THREE.Vector3(gate.x, 0.1, gate.z);
    Gfx.spawnShockwaveRing(gPos, 3.0, 0x38bdf8, 0.35);
    Gfx.spawnBurst(new THREE.Vector3(gate.x, 1.2, gate.z), 0xfbbf24, 16, { speed: 6, up: 4 });
  }

  function spawnEventWave(ev, waveNum) {
    const rRng = Cfg.createRNG(((ev.seedBase || 1337) ^ (waveNum * 7919)) >>> 0);
    const evDef = Cfg.DUNGEON_EVENTS[ev.id] || Cfg.DUNGEON_EVENTS.zombie_horde;
    const affixList = Object.values(Cfg.ENEMY_AFFIXES);
    let list = [];

    if (ev.id === 'zombie_horde') {
      if (waveNum === 1) {
        list = [
          { arch: 'zombie', affix: null },
          { arch: 'zombie', affix: null },
          { arch: 'zombie', affix: null }
        ];
      } else {
        list = [
          { arch: 'zombie', affix: null },
          { arch: 'zombie', affix: null },
          { arch: 'zombie', affix: null },
          { arch: 'zombie', affix: rRng.pick([Cfg.ENEMY_AFFIXES.toxico, Cfg.ENEMY_AFFIXES.colosal]) }
        ];
      }
    } else if (ev.id === 'night_hunt') {
      const huntAffix = rRng.pick([Cfg.ENEMY_AFFIXES.sanguinario, Cfg.ENEMY_AFFIXES.frenetico]);
      list = [
        { arch: 'vampire', affix: null },
        { arch: 'vampire', affix: null },
        { arch: 'werewolf', affix: null },
        { arch: 'werewolf', affix: huntAffix }
      ];
    } else if (ev.id === 'goblin_ambush') {
      list = [
        { arch: 'goblin', affix: null },
        { arch: 'goblin', affix: null },
        { arch: 'goblin', affix: null },
        { arch: 'goblin', affix: Cfg.ENEMY_AFFIXES.frenetico }
      ];
    } else if (ev.id === 'arcane_rift') {
      const eIdx = rRng.int(0, 3);
      ['vampire', 'werewolf', 'goblin', 'acolyte'].forEach((arch, idx) => {
        list.push({ arch, affix: idx === eIdx ? rRng.pick(affixList) : null });
      });
    }

    list.forEach((spec, k) => {
      const ang = (k / list.length) * Math.PI * 2 + rRng.range(0.2, 0.75);
      const rad = rRng.range(2.6, 4.1);
      const pos = new THREE.Vector3(
        ev.room.x + Math.cos(ang) * rad,
        0,
        ev.room.z + Math.sin(ang) * rad
      );
      const safe = Phys.resolveWalkablePosition(G, new THREE.Vector3(ev.room.x, 0, ev.room.z), pos, 0.5, false);
      spawnEnemyEntity(safe, G.floor, {
        archetype: spec.arch,
        affix: spec.affix,
        variantSeed: rRng.int(1, 9999),
        eventId: ev.uid
      });
      Gfx.spawnBurst(safe, evDef.color, 10, { speed: 4.5, up: 3.0 });
      Gfx.spawnShockwaveRing(safe, 1.4, evDef.color, 0.25);
    });
  }

  function updateDungeonEvents(dt) {
    const banner = document.getElementById('event-banner');
    if (G.floor >= 4) {
      if (banner) banner.classList.add('hidden');
      return;
    }

    if (G.bannerOverrideTimer > 0) {
      G.bannerOverrideTimer = Math.max(0, G.bannerOverrideTimer - dt);
    }

    // Overlord Tactical AI Hero auto-unlocks sealed gates after brief deciphering
    if (G.mode === 'overlord' && G.overlordPhase === 'tactical' && G.gates) {
      for (const g of G.gates) {
        if (g.opened) continue;
        if (Math.hypot(G.playerPos.x - g.x, G.playerPos.z - g.z) <= 2.9) {
          g.aiUnlockTimer = (g.aiUnlockTimer || 0) + dt;
          if (g.aiUnlockTimer >= 1.8) {
            unlockDungeonGate(g);
            logMsg('El Héroe IA descifró el sello y abrió la verja.');
          }
        }
      }
    }

    let activeBannerData = null;

    for (const ev of (G.dungeonEvents || [])) {
      const rm = ev.room;
      const inRoom = rm &&
        Math.abs(G.playerPos.x - rm.x) <= rm.w * 0.5 - 0.5 &&
        Math.abs(G.playerPos.z - rm.z) <= rm.h * 0.5 - 0.5;
      const evDef = Cfg.DUNGEON_EVENTS[ev.id] || { title: 'Evento', subtitle: '', color: 0xfbbf24, hexCol: '#fbbf24' };

      if (ev.kind === 'combat') {
        if (ev.state === 'waiting' && inRoom) {
          ev.state = 'active';
          Aud.SFX.eventAlert();
          logMsg(`${evDef.title} ${evDef.subtitle}`);
          showFloatText(G.playerPos, evDef.title, evDef.hexCol);
          spawnEventWave(ev, 1);
        } else if (ev.state === 'active') {
          const alive = G.enemies.filter((e) => e.eventId === ev.uid).length;
          if (ev.id === 'arcane_rift' && ev.riftMesh) {
            ev.pulseTimer = (ev.pulseTimer || 3.5) - dt;
            if (ev.pulseTimer <= 0) {
              ev.pulseTimer = 3.5;
              const rPos = new THREE.Vector3(rm.x, 0.1, rm.z);
              Gfx.spawnShockwaveRing(rPos, 3.4, 0xa855f7, 0.35);
              if (G.playerPos.distanceTo(rPos) <= 3.4 && G.iFrames <= 0) {
                damageHero(1, 'Brecha Arcana');
              }
            }
          }
          if (alive === 0) {
            if (ev.wavesLeft > 0) {
              ev.wavesLeft -= 1;
              Aud.SFX.eventAlert();
              logMsg('¡Segunda oleada de Zombis!');
              showFloatText(G.playerPos, '¡Segunda Oleada!', '#a3e635');
              spawnEventWave(ev, 2);
            } else {
              ev.state = 'done';
              if (ev.riftMesh) {
                Gfx.getWorldGroup().remove(ev.riftMesh);
                Gfx.spawnBurst(new THREE.Vector3(rm.x, 1.3, rm.z), 0xc084fc, 18, { speed: 6, up: 4 });
                ev.riftMesh = null;
              }
              Wld.addInteractable(G, 'event_chest', new THREE.Vector3(rm.x, 0, rm.z), 0xa855f7, 'Cofre de Evento (Botín Especial)');
              gainXP(4);
              Aud.SFX.victory();
              G.bannerOverrideData = {
                title: `${evDef.title} — ¡Superado!`,
                status: 'Completado',
                sub: '¡El Cofre de Evento ha aparecido en el centro de la sala (+4 XP)!'
              };
              G.bannerOverrideTimer = 4.0;
              logMsg(`¡${evDef.title} superado! Apareció un Cofre de Evento.`);
            }
          }
        }

        if (inRoom && ev.state === 'active') {
          const alive = G.enemies.filter((e) => e.eventId === ev.uid).length;
          const waveTxt = ev.wavesLeft > 0 ? ' (Oleada 1/2)' : '';
          activeBannerData = {
            title: evDef.title,
            status: `${alive} restantes${waveTxt}`,
            sub: evDef.subtitle
          };
        }
      } else if (ev.kind === 'puzzle') {
        if (ev.id === 'puzzle_plates' && !ev.solved) {
          let litCount = 0;
          if (!ev.timerActive) {
            for (const p of ev.plates) {
              if (!p.lit && G.playerPos.distanceTo(p.pos) <= 1.08) {
                p.lit = true;
                if (p.flameMesh) p.flameMesh.visible = true;
                Aud.SFX.puzzleStep();
                Gfx.spawnBurst(p.pos, 0xf97316, 8, { speed: 4, up: 3 });
                ev.timerActive = true;
                ev.timer = ev.maxTimer;
                if (!ev.guardiansSpawned) {
                  ev.guardiansSpawned = true;
                  [-4.0, 4.0].forEach((gxOff) => {
                    const gp = Phys.resolveWalkablePosition(
                      G,
                      new THREE.Vector3(rm.x, 0, rm.z),
                      new THREE.Vector3(rm.x + gxOff, 0, rm.z),
                      0.45,
                      false
                    );
                    spawnEnemyEntity(gp, G.floor, {
                      archetype: 'goblin',
                      variantSeed: Math.floor(Math.random() * 9999),
                      eventId: ev.uid
                    });
                    Gfx.spawnBurst(gp, 0xfacc15, 8, { speed: 4 });
                  });
                }
              }
              if (p.lit) litCount += 1;
            }
          } else {
            ev.timer -= dt;
            for (const p of ev.plates) {
              if (!p.lit && G.playerPos.distanceTo(p.pos) <= 1.08) {
                p.lit = true;
                if (p.flameMesh) p.flameMesh.visible = true;
                Aud.SFX.puzzleStep();
                Gfx.spawnBurst(p.pos, 0xf97316, 8, { speed: 4, up: 3 });
              }
              if (p.lit) litCount += 1;
            }
            if (litCount >= ev.plates.length) {
              ev.solved = true;
              if (ev.gate) {
                unlockDungeonGate(ev.gate);
                (ev.gate.lockMeshes || []).forEach((lm) => {
                  lm.material.color.setHex(0xfacc15);
                  lm.material.emissive.setHex(0xfacc15);
                  lm.material.emissiveIntensity = 1.7;
                });
              }
              gainXP(4);
              spawnLootDrop(new THREE.Vector3(rm.x, 0, rm.z), { type: 'gold', amount: 3 }, null, 0.25);
              spawnLootDrop(new THREE.Vector3(rm.x, 0, rm.z), { type: 'item', item: pickFloorLootItem(false) }, null, 0.35);
              G.bannerOverrideData = {
                title: 'Baldosas de Resonancia — ¡Verja Abierta!',
                status: 'Resuelto',
                sub: 'Las 3 baldosas resuenan juntas y desbloquean el paso al Jefe (+4 XP).'
              };
              G.bannerOverrideTimer = 4.0;
              logMsg('¡Has encendido los 3 braseros a tiempo! La verja del Jefe se abre.');
            } else if (ev.timer <= 0) {
              ev.timerActive = false;
              ev.timer = 0;
              ev.plates.forEach((p) => {
                p.lit = false;
                if (p.flameMesh) p.flameMesh.visible = false;
              });
              Aud.SFX.puzzleFail();
              showFloatText(G.playerPos, '¡Se apagaron los braseros!', '#f97316');
            }
          }
        }

        if (inRoom && !ev.solved) {
          if (ev.id === 'puzzle_runes') {
            activeBannerData = {
              title: evDef.title,
              status: `Sellos: ${ev.progress}/3`,
              sub: evDef.subtitle
            };
          } else {
            const litC = (ev.plates || []).filter((p) => p.lit).length;
            const st = ev.timerActive ? `${litC}/3 · ${ev.timer.toFixed(1)}s` : 'Misterio';
            activeBannerData = {
              title: evDef.title,
              status: st,
              sub: ev.timerActive ? '¡Rápido! Enciende las 3 losas antes de que se apaguen.' : evDef.subtitle
            };
          }
        }
      }
    }

    if (banner) {
      const showData = (G.bannerOverrideTimer > 0 && G.bannerOverrideData) ? G.bannerOverrideData : activeBannerData;
      if (showData) {
        const bWrap = document.getElementById('boss-bar-wrap');
        banner.style.marginTop = (bWrap && !bWrap.classList.contains('hidden')) ? '4rem' : '';
        document.getElementById('event-banner-title').textContent = showData.title;
        document.getElementById('event-banner-status').textContent = showData.status;
        document.getElementById('event-banner-sub').textContent = showData.sub;
        banner.classList.remove('hidden');
      } else {
        banner.classList.add('hidden');
      }
    }
  }

  // ==================== OVERLORD TACTICAL POWERS ====================
  function triggerOverlordReinforcement() {
    G.reinforcements = (G.reinforcements || 0) + 1;
    if (G.reinforcements >= 3) {
      G.reinforcements = 0;
      const offset = new THREE.Vector3((Math.random() - 0.5) * 6, 0, (Math.random() - 0.5) * 6);
      const pos = Phys.resolveWalkablePosition(G, G.playerPos, G.playerPos.clone().add(offset), 0.5, false);
      const arch = Math.random() < 0.5 ? 'werewolf' : 'vampire';
      const afx = Math.random() < 0.5 ? Cfg.ENEMY_AFFIXES.salvaje : Cfg.ENEMY_AFFIXES.regenerador;
      spawnEnemyEntity(pos, G.floor, {
        archetype: arch,
        affix: afx,
        variantSeed: Math.floor(Math.random() * 9999)
      });
      Aud.SFX.eventAlert();
      Gfx.spawnShockwaveRing(pos, 2.2, 0xa855f7, 0.32);
      logMsg('¡Refuerzos del Concilio (3/3 ✪)! Una bestia de élite irrumpe contra el héroe.');
    }
  }

  function castOverlordPower(num) {
    if (!G.running || G.mode !== 'overlord' || G.overlordPhase !== 'tactical') return;
    if (num === 1 && G.darkEnergy >= 30) {
      G.darkEnergy -= 30;
      const ahead = G.playerPos.clone().add(new THREE.Vector3(2.8, 0, 0));
      const safe = Phys.resolveWalkablePosition(G, G.playerPos, ahead, 0.5, false);
      Wld.addTrapdoor(G, safe);
      Aud.SFX.boss();
      logMsg('Colocaste una Trampilla de Caída delante del héroe.');
      triggerOverlordReinforcement();
    } else if (num === 2 && G.darkEnergy >= 25) {
      G.darkEnergy -= 25;
      const p1 = Phys.resolveWalkablePosition(G, G.playerPos, G.playerPos.clone().add(new THREE.Vector3(3.2, 0, 2)), 0.4, false);
      const p2 = Phys.resolveWalkablePosition(G, G.playerPos, G.playerPos.clone().add(new THREE.Vector3(-3.2, 0, -2)), 0.4, false);
      spawnEnemyEntity(p1, G.floor, true);
      spawnEnemyEntity(p2, G.floor, true);
      Aud.SFX.boss();
      logMsg('Invocaste un Enjambre de Ceniza.');
      triggerOverlordReinforcement();
    } else if (num === 3 && G.darkEnergy >= 20) {
      G.darkEnergy -= 20;
      if (G.boss) {
        G.boss.hp += 8;
        G.boss.maxHp += 8;
        showFloatText(G.boss.pos, '+8 Escudo Overlord', '#c084fc');
        logMsg(`Potenciaste a ${G.boss.name} (+8 Vida).`);
      } else {
        damageHero(2, 'Maldición del Overlord');
        logMsg('Lanzaste una Maldición directa (-2 Vida al héroe).');
      }
      Aud.SFX.chronicle();
      triggerOverlordReinforcement();
    } else {
      logMsg('Energía Oscura insuficiente.');
    }
    updateHUD();
  }

  // ==================== HUD & MINIMAP ====================
  function updateCooldownOverlays() {
    const cls = (G.mode === 'overlord') ? G.overlordType : G.heroClass;
    const setFill = (id, cur, max) => {
      const el = document.getElementById(id);
      if (!el) return;
      const pct = max > 0 ? Math.max(0, Math.min(100, (cur / max) * 100)) : 0;
      el.style.height = `${pct}%`;
    };
    setFill('cd-attack', G.attackCd, cls.attackCd || 0.38);
    setFill('cd-dash', G.dashCd, 1.05);
    setFill('cd-skill', G.skillCd, cls.skillCd || 4.0);
    setFill('cd-sacrifice', G.sacrificeCd, 2.5);
  }

  function updateHUD() {
    const fDef = Cfg.FLOORS[Math.max(0, Math.min(Cfg.FLOORS.length - 1, (G.floor || 1) - 1))];
    const floorBadge = document.getElementById('hud-floor-badge');
    floorBadge.textContent = `Piso ${G.floor} · ${G.floorThemeName || fDef.name}`;
    floorBadge.title = floorBadge.textContent;
    floorBadge.dataset.pos = `${G.playerPos.x.toFixed(1)},${G.playerPos.z.toFixed(1)}`;
    const dCfg = G.difficulty || Cfg.DIFFICULTY_PRESETS.normal;
    const diffEl = document.getElementById('hud-diff-badge');
    if (diffEl) diffEl.textContent = `${dCfg.label} · ${G.partySize || 1}J`;
    const seedEl = document.getElementById('hud-seed-badge');
    if (seedEl) seedEl.textContent = `Semilla: ${G.runSeedStr}`;

    const isOvTactical = G.mode === 'overlord' && G.overlordPhase === 'tactical';
    const isOvAvatar = G.mode === 'overlord' && G.overlordPhase === 'avatar';

    document.getElementById('hero-action-bar').classList.toggle('hidden', isOvTactical);
    document.getElementById('overlord-tactical-bar').classList.toggle('hidden', !isOvTactical);
    Inp.setTouchControlsVisible(G.running && !G.paused && !isOvTactical);

    if (isOvTactical) {
      document.getElementById('hud-role-badge').textContent = `${G.overlordType.name} (Táctica)`;
      const rb = document.getElementById('ov-reinforce-badge');
      if (rb) rb.textContent = `Refuerzos ✪: ${G.reinforcements || 0}/3`;
      document.getElementById('bar1-label').textContent = 'Vida del Héroe IA';
      document.getElementById('bar1-val').textContent = `${G.hp} / ${G.maxHp}`;
      document.getElementById('bar1-fill').style.width = `${(G.hp / G.maxHp) * 100}%`;
      document.getElementById('bar2-label').textContent = 'Energía Oscura';
      document.getElementById('bar2-val').textContent = `${Math.floor(G.darkEnergy)} / ${G.maxDarkEnergy}`;
      document.getElementById('bar2-fill').style.width = `${(G.darkEnergy / G.maxDarkEnergy) * 100}%`;
    } else if (isOvAvatar) {
      document.getElementById('hud-role-badge').textContent = `${G.overlordType.avatarName} (Avatar 3D)`;
      document.getElementById('bar1-label').textContent = 'Vida del Avatar';
      document.getElementById('bar1-val').textContent = `${G.avatarHp} / ${G.avatarMaxHp}`;
      document.getElementById('bar1-fill').style.width = `${(G.avatarHp / G.avatarMaxHp) * 100}%`;
      document.getElementById('bar2-label').textContent = 'Héroes Restantes';
      document.getElementById('bar2-val').textContent = `${G.enemies.length}`;
      document.getElementById('bar2-fill').style.width = `${(G.enemies.length / 2) * 100}%`;
    } else {
      document.getElementById('hud-role-badge').textContent = G.heroClass.name;
      document.getElementById('bar1-label').textContent = 'Vida';
      document.getElementById('bar1-val').textContent = `${G.hp} / ${G.maxHp}`;
      document.getElementById('bar1-fill').style.width = `${(G.hp / G.maxHp) * 100}%`;
      document.getElementById('bar2-label').textContent = `XP (Nv ${G.level})`;
      document.getElementById('bar2-val').textContent = `${G.xp} / ${G.level * 10}`;
      document.getElementById('bar2-fill').style.width = `${Math.min(100, (G.xp / (G.level * 10)) * 100)}%`;
    }
    const heroCritical = !isOvTactical && !isOvAvatar && G.maxHp > 0 && G.hp / G.maxHp <= 0.3;
    document.getElementById('bar1-fill').classList.toggle('hp-critical', heroCritical);

    document.getElementById('res-armor').textContent = String(Cmb.totalHeroArmor(G));
    document.getElementById('res-food').textContent = String(G.food);
    document.getElementById('res-gold').textContent = String(G.gold);
    const diceEl = document.getElementById('res-dice');
    if (diceEl) {
      const n = Cfg.diceCountForLevel(G.level);
      diceEl.textContent = `${n}/${Cfg.DICE.maxDice}`;
    }
    if (dollOpen) refreshDoll();

    const setSlotEl = (id, item, emptyTxt) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.textContent = item ? item.name : emptyTxt;
      if (item) {
        const rc = item.rarity === 'Legendario' ? 'text-amber-300' : (item.rarity === 'Épico' ? 'text-purple-300' : (item.rarity === 'Raro' ? 'text-sky-300' : 'text-slate-200'));
        el.className = rc;
      } else {
        el.className = 'text-slate-400';
      }
    };
    setSlotEl('slot-weapon', G.equipment.weapon, 'Base');
    setSlotEl('slot-armor', G.equipment.armor, 'Base');
    setSlotEl('slot-relic', G.equipment.relic, 'Vacío');
    setSlotEl('slot-amulet', G.equipment.amulet, 'Vacío');
    const pdPanel = document.getElementById('hud-paperdoll');
    if (pdPanel) {
      pdPanel.classList.remove('invisible');
      pdPanel.classList.toggle('hidden', isOvTactical);
      const pdCls = document.getElementById('hud-pd-class');
      if (pdCls) pdCls.textContent = isOvAvatar ? (G.overlordType.avatarName || G.overlordType.name) : (G.beastForm ? 'Forma de Hollín' : G.heroClass.name);
      const pdStats = document.getElementById('hud-pd-stats');
      if (pdStats) {
        const dmg = Cmb.totalHeroDmg(G);
        const arm = Cmb.totalHeroArmor(G);
        pdStats.innerHTML = `⚔${dmg} · 🛡${arm}`;
      }
      const pdSvg = document.getElementById('hud-doll-svg');
      if (pdSvg) pdSvg.innerHTML = heroPaperDollSvg(G);
      const eq = G.equipment || {};
      const setSocket = (id, it, fallbackGlyph, label) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.classList.remove('rarity-common', 'rarity-rare', 'rarity-epic', 'rarity-legendary', 'is-equipped');
        if (it) {
          el.classList.add('is-equipped');
          const rc = rarityClass(it);
          if (rc) el.classList.add(rc);
          el.innerHTML = gearSvg(it);
          el.title = `${label}: ${it.name} (${formatItemStats(it)})`;
        } else {
          el.innerHTML = `<span class="pd-empty-glyph">${fallbackGlyph}</span>`;
          el.title = `${label}: ${id === 'hud-slot-weapon' || id === 'hud-slot-armor' ? 'Equipo base de clase' : 'Vacío'}`;
        }
      };
      setSocket('hud-slot-relic', eq.relic, '✦', 'Reliquia');
      setSocket('hud-slot-weapon', eq.weapon, '⚔', 'Arma');
      setSocket('hud-slot-amulet', eq.amulet, '◈', 'Amuleto');
      setSocket('hud-slot-armor', eq.armor, '🛡', 'Coraza');
      const pdCap = document.getElementById('hud-pd-caption');
      if (pdCap) {
        const eqCount = ['weapon', 'armor', 'amulet', 'relic'].filter((s) => !!eq[s]).length;
        pdCap.textContent = eqCount > 0 ? `Equipo ${eqCount}/4 · Clic` : 'Equipo base · Clic';
      }
    }
    const formEl = document.getElementById('hud-form');
    if (formEl) formEl.textContent = G.beastForm ? 'Hollín' : (G.heroClass && G.heroClass.id === 'pielcambiante' ? 'Piel' : '—');
    const patronEl = document.getElementById('hud-patron');
    if (patronEl) patronEl.textContent = G.patron ? (G.patronUsedFloor === G.floor ? 'usado' : G.patron.activeName) : '—';
    const petEl = document.getElementById('hud-pet');
    if (petEl) petEl.textContent = G.pet ? G.pet.def.name : '—';
    const tw = document.getElementById('torment-wrap');
    if (tw) {
      const on = !!(G.torment);
      tw.classList.toggle('hidden', !on);
      if (on) {
        const max = (Cfg.TORMENT && Cfg.TORMENT.steps) || 7;
        const aura = Lore() && Lore().auraById(G.torment.auraId);
        const pips = document.getElementById('torment-pips');
        const nm = document.getElementById('torment-name');
        if (pips) {
          let s = '';
          for (let i = 1; i <= max; i++) s += i <= G.torment.step ? '●' : '○';
          pips.textContent = G.torment.done ? 'suelto' : s;
        }
        if (nm) nm.textContent = aura ? aura.name : '';
      }
    }
    const jb = document.getElementById('btn-jewel');
    const jr = document.getElementById('btn-jewel-refresh');
    if (jb) jb.classList.toggle('hidden', !G.jewel);
    if (jr) jr.classList.toggle('hidden', !G.jewel);
    const scrollBar = document.getElementById('scroll-bar');
    if (scrollBar) {
      scrollBar.innerHTML = '';
      (G.scrolls || []).forEach((sc, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn-dark text-[11px] px-2 py-1 rounded font-semibold text-amber-100';
        b.textContent = sc.name.replace('Pergamino de ', '').replace('Pergamino del ', '').replace('Pergamino de la ', '');
        b.addEventListener('click', () => useScroll(i));
        scrollBar.appendChild(b);
      });
    }
    document.getElementById('res-gear').textContent = G.gear ? G.gear.name : 'Ninguno';

    const statusTags = document.getElementById('hud-status-tags');
    statusTags.innerHTML = '';
    if (G.status.curse) statusTags.innerHTML += '<span class="text-[10px] px-1.5 py-0.5 rounded bg-purple-900 text-purple-200 font-bold">Maldición</span>';
    if (G.status.poison > 0) statusTags.innerHTML += '<span class="text-[10px] px-1.5 py-0.5 rounded bg-emerald-900 text-emerald-200 font-bold">Veneno</span>';
    if (G.status.bleed > 0) statusTags.innerHTML += '<span class="text-[10px] px-1.5 py-0.5 rounded bg-red-950 text-red-300 border border-red-500/50 font-bold">Sangrado</span>';
    if (G.status.blind > 0) statusTags.innerHTML += '<span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-500/50 font-bold">Ceguera</span>';

    const pSlots = document.getElementById('potion-slots');
    pSlots.innerHTML = '';
    for (let i = 0; i < G.maxPotions; i++) {
      const p = G.potions[i];
      const btn = document.createElement('button');
      if (p) {
        btn.className = `btn-dark text-[11px] px-2 py-1.5 rounded font-semibold ${Cfg.POTION_DEFS[p].color}`;
        btn.textContent = `[${i + 1}] ${Cfg.POTION_DEFS[p].name}`;
        btn.addEventListener('click', () => usePotion(i));
      } else {
        btn.className = 'btn-dark text-[11px] px-2 py-1.5 rounded text-slate-500';
        btn.textContent = `[${i + 1}] Vacío`;
        btn.disabled = true;
      }
      pSlots.appendChild(btn);
    }

    const bWrap = document.getElementById('boss-bar-wrap');
    if (G.boss && G.boss.hp > 0 && (G.boss.engaged || G.floor === 4)) {
      bWrap.classList.remove('hidden');
      document.getElementById('boss-name-label').textContent = G.boss.name;
      document.getElementById('boss-hp-text').textContent = `${G.boss.hp} / ${G.boss.maxHp}`;
      document.getElementById('boss-hp-fill').style.width = `${(G.boss.hp / G.boss.maxHp) * 100}%`;
      const bp = document.getElementById('boss-portrait');
      if (bp && window.Abismo.Art) bp.innerHTML = window.Abismo.Art.renderCardArt('boss', G.boss.bossId || 'alcaide');
    } else {
      bWrap.classList.add('hidden');
    }
  }

  function drawMinimap() {
    const mc = document.getElementById('minimap-canvas');
    if (!mc || mc.offsetParent === null) return;
    const ctx = mc.getContext('2d');
    ctx.clearRect(0, 0, mc.width, mc.height);
    const sx = G.floor === 4 ? 2.6 : 1.7;
    const ox = G.floor === 4 ? mc.width * 0.5 : (mc.width * 0.5 - G.playerPos.x * sx);
    const oz = G.floor === 4 ? mc.height * 0.5 : (mc.height * 0.5 - G.playerPos.z * sx);

    if (G.floor === 4) {
      ctx.fillStyle = '#5c1e16';
      ctx.beginPath();
      ctx.arc(ox, oz, 16 * sx, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#f97316';
      ctx.stroke();
    } else {
      const typeColors = {
        boss: '#7c2d12',
        treasure: '#854d0e',
        chronicle: '#581c87',
        campfire: '#14532d',
        ambush: '#472d30',
        event: '#4c1d95',
        puzzle: '#0c4a6e'
      };
      const isBlind = G.status && G.status.blind > 0 && G.mode === 'hero';
      const fullMapReveal = !isBlind && ((G.mode === 'overlord' && G.overlordPhase === 'tactical') || G.revealTraps);
      const isPosExplored = (x, z) => {
        if (fullMapReveal) return true;
        if (isBlind) {
          return Math.hypot(x - G.playerPos.x, z - G.playerPos.z) <= 5.2;
        }
        for (let i = 0; i < G.rooms.length; i++) {
          const r = G.rooms[i];
          if (!r.visited) continue;
          if (Math.abs(x - r.x) <= r.w * 0.5 + 0.9 && Math.abs(z - r.z) <= r.h * 0.5 + 0.9) {
            return true;
          }
        }
        return false;
      };

      G.rooms.forEach((r) => {
        if (isBlind) {
          const inThis = Math.abs(G.playerPos.x - r.x) <= r.w * 0.5 && Math.abs(G.playerPos.z - r.z) <= r.h * 0.5;
          if (!inThis) return;
        } else if (!r.visited && !fullMapReveal) {
          return;
        }
        ctx.fillStyle = typeColors[r.type] || '#334155';
        ctx.fillRect(ox + (r.x - r.w / 2) * sx, oz + (r.z - r.h / 2) * sx, r.w * sx, r.h * sx);
        ctx.strokeStyle = '#475569';
        ctx.strokeRect(ox + (r.x - r.w / 2) * sx, oz + (r.z - r.h / 2) * sx, r.w * sx, r.h * sx);
      });

      // Faint fog hints on corridors touching explored rooms
      if (!isBlind && !fullMapReveal) {
        G.rooms.forEach((r) => {
          if (r.type === 'corridor' && !r.visited) {
            const nearVisited = G.rooms.some((vr) =>
              vr.type !== 'corridor' && vr.visited &&
              Math.abs(r.x - vr.x) <= (vr.w + r.w) * 0.5 + 1.0 &&
              Math.abs(r.z - vr.z) <= (vr.h + r.h) * 0.5 + 1.0
            );
            if (nearVisited) {
              ctx.fillStyle = 'rgba(51, 65, 85, 0.35)';
              ctx.fillRect(ox + (r.x - r.w / 2) * sx, oz + (r.z - r.h / 2) * sx, r.w * sx, r.h * sx);
            }
          }
        });
      }

      (G.gates || []).forEach((g) => {
        if (g.opened || !isPosExplored(g.x, g.z)) return;
        ctx.fillStyle = g.color || '#38bdf8';
        const gw = g.isHorizontal ? 2.5 : 8;
        const gh = g.isHorizontal ? 8 : 2.5;
        ctx.fillRect(ox + g.x * sx - gw * 0.5, oz + g.z * sx - gh * 0.5, gw, gh);
      });

      G.traps.forEach((tr) => {
        if (!isPosExplored(tr.pos.x, tr.pos.z)) return;
        if (G.revealTraps || G.mode === 'overlord' || G.heroClass.id === 'rastreacriptas' || tr.revealed) {
          ctx.fillStyle = '#f97316';
          ctx.fillRect(ox + tr.pos.x * sx - 2, oz + tr.pos.z * sx - 2, 4, 4);
        }
      });

      G.interactables.forEach((it) => {
        if (it.used || !isPosExplored(it.pos.x, it.pos.z)) return;
        ctx.fillStyle = it.type === 'chronicle' ? '#c084fc' : ((it.type === 'chest' || it.type === 'merchant' || it.type === 'shrine') ? '#fbbf24' : ((it.type === 'tomb' || it.type === 'rune_tablet') ? '#818cf8' : '#22c55e'));
        ctx.beginPath();
        ctx.arc(ox + it.pos.x * sx, oz + it.pos.z * sx, 3, 0, Math.PI * 2);
        ctx.fill();
      });

      G.lootDrops.forEach((d) => {
        if ((d.type !== 'item' && d.type !== 'potion') || !isPosExplored(d.pos.x, d.pos.z)) return;
        ctx.fillStyle = d.type === 'potion' ? '#38bdf8' : '#fbbf24';
        const lx = ox + d.pos.x * sx;
        const lz = oz + d.pos.z * sx;
        ctx.fillRect(lx - 2, lz - 2, 4, 4);
      });

      G.enemies.forEach((e) => {
        if (!isPosExplored(e.pos.x, e.pos.z)) return;
        ctx.fillStyle = e.isBoss ? '#ef4444' : (e.affix ? '#facc15' : '#f87171');
        ctx.beginPath();
        ctx.arc(ox + e.pos.x * sx, oz + e.pos.z * sx, e.isBoss ? 3.8 : (e.affix ? 2.8 : 2.1), 0, Math.PI * 2);
        ctx.fill();
      });
    }

    if (G.floor === 4) {
      G.lootDrops.forEach((d) => {
        if (d.type !== 'item' && d.type !== 'potion') return;
        ctx.fillStyle = d.type === 'potion' ? '#38bdf8' : '#fbbf24';
        ctx.fillRect(ox + d.pos.x * sx - 2, oz + d.pos.z * sx - 2, 4, 4);
      });
      G.enemies.forEach((e) => {
        ctx.fillStyle = e.isBoss ? '#ef4444' : (e.affix ? '#facc15' : '#f87171');
        ctx.beginPath();
        ctx.arc(ox + e.pos.x * sx, oz + e.pos.z * sx, e.isBoss ? 3.8 : 2.1, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    // Player & aim indicator
    const px = ox + G.playerPos.x * sx;
    const pz = oz + G.playerPos.z * sx;
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(px, pz);
    ctx.lineTo(px + G.playerFacing.x * 8, pz + G.playerFacing.z * 8);
    ctx.stroke();

    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(px, pz, 3.6, 0, Math.PI * 2);
    ctx.fill();
  }

  // ==================== MAIN LOOP ====================
  let lastTime = 0;
  let elapsedTotal = 0;
  function updateDiegeticRing() {
    const ringEl = document.getElementById('diegetic-ring');
    if (!ringEl) return;
    const isOvTactical = G.mode === 'overlord' && G.overlordPhase === 'tactical';
    ringEl.classList.toggle('hidden', isOvTactical);
    if (isOvTactical) return;

    const isOvAvatar = G.mode === 'overlord';
    const curHp = isOvAvatar ? (G.avatarHp || 0) : (G.hp || 0);
    const maxHp = Math.max(1, isOvAvatar ? (G.avatarMaxHp || 1) : (G.maxHp || 1));
    const hpRatio = Math.max(0, Math.min(1, curHp / maxHp));
    const stamRatio = Math.max(0, Math.min(1, 1 - (G.dashCd || 0) / 1.05));
    const maxArc = 64;
    const hpArc = (hpRatio * maxArc).toFixed(1);
    const stamArc = (stamRatio * maxArc).toFixed(1);
    const hpEl = document.getElementById('ring-hp');
    const stamEl = document.getElementById('ring-stam');
    const iconEl = document.getElementById('ring-center-icon');
    if (hpEl) {
      hpEl.setAttribute('stroke-dasharray', `${hpArc} 145`);
      hpEl.setAttribute('stroke', hpRatio <= 0.25 ? '#f87171' : '#ef4444');
    }
    if (stamEl) {
      stamEl.setAttribute('stroke-dasharray', `${stamArc} 145`);
      stamEl.setAttribute('stroke', stamRatio >= 0.99 ? '#84cc16' : '#eab308');
    }
    if (iconEl) {
      iconEl.setAttribute('fill', stamRatio >= 0.99 ? '#bef264' : '#facc15');
      iconEl.setAttribute('opacity', stamRatio >= 0.99 ? '0.95' : '0.68');
    }
  }

  function closeTopModal() {
    const order = ['codice-modal', 'reward-modal', 'doll-modal', 'stash-modal', 'p2p-modal', 'chronicle-modal', 'end-modal'];
    for (let i = 0; i < order.length; i++) {
      const el = document.getElementById(order[i]);
      if (!el || el.classList.contains('hidden')) continue;
      el.classList.add('hidden');
      if (order[i] === 'codice-modal') return true;
      if (order[i] === 'reward-modal') { closeRewardModal(); return true; }
      if (order[i] === 'doll-modal') dollOpen = false;
      if (order[i] === 'chronicle-modal') {
        const tray = document.getElementById('dice-tray');
        if (tray) tray.classList.add('hidden');
        G.paused = false;
        updateHUD();
      }
      if (order[i] === 'end-modal') {
        const back = document.getElementById('btn-restart-menu');
        if (back) back.click();
      }
      return true;
    }
    return false;
  }

  function pollModalDismiss() {
    if (!navigator.getGamepads) return;
    const pads = navigator.getGamepads();
    let pressed = false;
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      if (p && p.buttons && p.buttons[1] && (p.buttons[1].pressed || p.buttons[1].value > 0.45)) pressed = true;
    }
    if (pressed && !G._padBWas) {
      if (G.death) finishDeath();
      else closeTopModal();
    }
    G._padBWas = pressed;
  }

  function tick(ts) {
    animFrameId = requestAnimationFrame(tick);
    pollModalDismiss();
    const rawDt = Math.min(0.05, (ts - lastTime) / 1000 || 0.016);
    lastTime = ts;

    const cam = Gfx.getCamera();
    if (G.death && G.running) {
      tickDeath(rawDt, cam);
      return;
    }
    if (!G.running || G.paused) {
      elapsedTotal += rawDt;
      Wld.updateWorldAnimations(G, rawDt, elapsedTotal);
      Gfx.updateLightsTracking(G.playerPos, elapsedTotal);
      Gfx.renderFrame();
      return;
    }

    if (G.hitstopTimer > 0) {
      G.hitstopTimer -= rawDt;
      Gfx.updateVFX(rawDt * 0.35);
      Gfx.updateLightsTracking(G.playerPos, elapsedTotal);
      Gfx.renderFrame();
      return;
    }

    const dt = rawDt;
    elapsedTotal += dt;

    if (G.attackCd > 0) G.attackCd = Math.max(0, G.attackCd - dt);
    if (G.skillCd > 0) G.skillCd = Math.max(0, G.skillCd - dt);
    if (G.beastForm) {
      const near = G.enemies.some((e) => e.hp > 0 && e.pos.distanceTo(G.playerPos) < 12);
      if (near) G.beastCalm = 0;
      else {
        G.beastCalm += dt;
        if (G.beastCalm >= (Cfg.SHAPE.calmToRevert || 1.7)) setBeastForm(false);
      }
    }
    if (G.sacrificeCd > 0) G.sacrificeCd = Math.max(0, G.sacrificeCd - dt);

    // Poison, Bleed & Blind status ticks
    if (G.status.blind > 0) {
      G.status.blind = Math.max(0, G.status.blind - dt);
      if (G.status.blind <= 0) updateHUD();
    }
    if (G.status.poison > 0) {
      G.status.poison -= dt;
      G.poisonTick += dt;
      if (G.poisonTick >= 1.5) {
        G.poisonTick = 0;
        if (G.hp > 1) damageHero(1, 'Veneno', null, true);
      }
    }
    if (G.status.bleed > 0) {
      G.status.bleed -= dt;
      G.bleedDripTick += dt;
      if (G.bleedDripTick >= 0.3) {
        G.bleedDripTick = 0;
        Gfx.spawnBloodSpray(G.playerPos, null, 2, { forward: 0.4, spread: 0.9, up: 0.5, yOffset: 0.65 });
      }
      G.bleedTick += dt;
      if (G.bleedTick >= 2.0) {
        G.bleedTick = 0;
        if (G.hp > 1) {
          G.hp -= 1;
          Aud.SFX.bleedTick();
          showFloatText(G.playerPos, '-1 Sangrado', '#ef4444');
          updateHUD();
        }
      }
      if (G.status.bleed <= 0) updateHUD();
    }

    // Overlord Tactical Phase AI Hero (BFS Waypoint Navigation) vs Direct Control
    if (G.mode === 'overlord' && G.overlordPhase === 'tactical') {
      G.darkEnergy = Math.min(G.maxDarkEnergy, G.darkEnergy + dt * 7.5);
      let target = G.boss ? G.boss.pos : new THREE.Vector3(0, 0, 0);
      let curWpIdx = 0;
      if (G.bfsWaypoints && G.bfsWaypoints.length > 0) {
        curWpIdx = Math.min(G.bfsWaypointIdx || 0, G.bfsWaypoints.length - 1);
        const wp = G.bfsWaypoints[curWpIdx];
        if (G.playerPos.distanceTo(wp) < 2.2 && curWpIdx < G.bfsWaypoints.length - 1) {
          G.bfsWaypointIdx = curWpIdx + 1;
          curWpIdx = G.bfsWaypointIdx;
        }
        target = G.bfsWaypoints[curWpIdx];
      }
      const dir = target.clone().sub(G.playerPos).setY(0);
      let heroSpeed = 0;
      const stopDist = (G.bfsWaypoints && curWpIdx < G.bfsWaypoints.length - 1) ? 0.4 : 1.8;
      if (dir.length() > stopDist) {
        dir.normalize();
        heroSpeed = 3.2;
        const cand = new THREE.Vector3(G.playerPos.x + dir.x * heroSpeed * dt, 0, G.playerPos.z + dir.z * heroSpeed * dt);
        const res = Phys.resolveWalkablePosition(G, G.playerPos, cand, 0.45, true);
        G.playerPos.x = res.x;
        G.playerPos.z = res.z;
        G.playerFacing.copy(dir);
        G.playerRotY = Phys.lerpAngle(G.playerRotY, Math.atan2(dir.x, dir.z), dt * 10);
      }
      if (G.playerRig) {
        G.playerRig.root.position.copy(G.playerPos);
        G.playerRig.root.rotation.y = G.playerRotY;
        Gfx.updateEntityAnimation(G.playerRig, heroSpeed, dt, {
          velX: heroSpeed > 0 ? dir.x * heroSpeed : 0,
          velZ: heroSpeed > 0 ? dir.z * heroSpeed : 0,
          rotY: G.playerRotY
        });
      }
      if (G.boss && G.playerPos.distanceTo(G.boss.pos) < 3.5 && Math.random() < dt * 1.4) {
        G.boss.engaged = true;
        const aiHit = Math.max(4, Math.round(G.boss.maxHp * 0.08));
        G.boss.hp -= aiHit;
        if (G.playerRig) G.playerRig.attackAnim = 1.0;
        Gfx.triggerHitFlash(G.boss.rig, 0.1);
        if (G.boss.hp <= 0) {
          buildFloor(G.floor + 1);
          return;
        }
      }
      updateHUD();
    } else {
      const inpState = Inp.updateInput(G, cam);
      Phys.updatePlayerPhysics(G, inpState.moveVec, inpState.aimVec, dt, finishPitFall);
      // Reveal Floor Boss HUD & wake Boss when Hero enters bossRoom or damages Boss
      if (G.boss && G.boss.hp > 0 && !G.boss.engaged) {
        const inBossRoom = G.bossRoom &&
          Math.abs(G.playerPos.x - G.bossRoom.x) <= G.bossRoom.w * 0.5 + 0.4 &&
          Math.abs(G.playerPos.z - G.bossRoom.z) <= G.bossRoom.h * 0.5 + 0.4;
        if (inBossRoom || G.boss.hp < G.boss.maxHp) {
          G.boss.engaged = true;
          Aud.SFX.boss();
          showFloatText(G.boss.pos, `¡${G.boss.name}!`, '#f97316');
          logMsg(`¡Te enfrentas a ${G.boss.name}!`);
          updateHUD();
        }
      }
    }

    // Trampas: armado mecánico breve (0.26s) para permitir esquivar con dash o salto con reflejos.
    if (G.floor < 4 && !G.fallingInPit && G.traps) {
      const from = G.prevTrapPos || G.playerPos;
      for (const tr of G.traps) {
        if (tr.arming > 0) {
          tr.arming -= dt;
          if (tr.arming <= 0) {
            tr.arming = 0;
            const dNow = Math.hypot(G.playerPos.x - tr.pos.x, G.playerPos.z - tr.pos.z);
            const cleared = (G.hopHeight || 0) >= Cfg.PHYSICS.jumpClearHeight || G.dashTime > 0;
            if (!cleared && dNow <= (tr.radius || 0.92) + 0.28) {
              springTrap(tr);
            } else {
              tr.triggered = true;
              tr.cooldown = 2.4;
              if (Wld.updateTrapVisuals) Wld.updateTrapVisuals(G);
              Aud.SFX.trapOpen();
              Gfx.spawnBurst(tr.pos, tr.color || 0xf97316, 10, { speed: 5, up: 3 });
              showFloatText(tr.pos, '¡Esquivada!', '#86efac');
            }
          }
          continue;
        }
        if (tr.triggered || tr.cooldown > 0) {
          if (tr.cooldown > 0) tr.cooldown = Math.max(0, tr.cooldown - dt);
          continue;
        }
        if ((G.hopHeight || 0) < Cfg.PHYSICS.jumpClearHeight && segmentHits(from, G.playerPos, tr.pos, tr.radius || 0.92)) {
          tr.arming = 0.26;
          tr.revealed = true;
          if (Wld.updateTrapVisuals) Wld.updateTrapVisuals(G);
          showFloatText(tr.pos, '¡Clic!', '#fbbf24');
          break;
        }
      }
    }
    G.nearTrap = null;
    if (G.traps) {
      for (let i = 0; i < G.traps.length; i++) {
        const tr = G.traps[i];
        if (!tr.triggered && G.playerPos.distanceTo(tr.pos) < 1.7) {
          G.nearTrap = tr;
          break;
        }
      }
    }
    G.prevTrapPos = G.playerPos.clone();
    if ((G.rootTimer || 0) > 0) G.rootTimer = Math.max(0, G.rootTimer - dt);
    if ((G.slowTimer || 0) > 0) G.slowTimer = Math.max(0, G.slowTimer - dt);

    // Check Interactables & Ground Equipment Drops
    G.activeInteract = null;
    for (const it of G.interactables) {
      if (it.used) continue;
      if (G.mode === 'hero' && G.playerPos.distanceTo(it.pos) < 2.55) {
        G.activeInteract = it;
        break;
      }
    }

    updateLootDrops(dt, elapsedTotal);

    const hint = document.getElementById('interact-hint');
    if (G.activeLoot && G.activeLoot.item) {
      const it = G.activeLoot.item;
      const slot = inferSlot(it);
      const cur = G.equipment[slot];
      const salGold = getSalvageGold(it);
      hint.textContent = `[E] Equipar ${it.name} (${formatItemStats(it)})${cur ? ` [cambia ${cur.name}]` : ''} · [X] Fundir (+${salGold} Oro)`;
      hint.classList.remove('hidden');
    } else if (G.activeInteract) {
      hint.textContent = `[E] ${G.activeInteract.label}`;
      hint.classList.remove('hidden');
    } else if (G.nearTrap) {
      hint.textContent = `[E] Desactivar ${G.nearTrap.name}`;
      hint.classList.remove('hidden');
    } else {
      hint.classList.add('hidden');
    }

    // Dynamic Events, AI, Projectiles, Telegraphs, Collisions & VFX
    updateDungeonEvents(dt);
    updateCompanion(dt);
    updatePet(dt);
    pollDelving();
    if (G.floorHeat && !G.floorHeat.fought) {
      for (let i = 0; i < G.enemies.length; i++) {
        if (G.enemies[i].hp > 0 && G.enemies[i].pos.distanceTo(G.playerPos) < 7) {
          G.floorHeat.fought = true;
          break;
        }
      }
    }
    Cmb.updateEnemiesAI(G, dt);
    if (Cmb.updateActiveSwings) Cmb.updateActiveSwings(G, dt);
    Phys.resolveEntityCollisions(G, dt);
    Cmb.updateProjectilesAndHazards(G, dt);
    Cmb.updateTelegraphs(G, dt);
    Wld.updateWorldAnimations(G, dt, elapsedTotal);
    Gfx.updateVFX(dt);
    Gfx.updateLightsTracking(G.playerPos, elapsedTotal);

    // Camera Tracking + Screen Shake
    if (G.cameraShake > 0) G.cameraShake = Math.max(0, G.cameraShake - dt * 2.6);
    const sx = (Math.random() - 0.5) * G.cameraShake * 1.1;
    const sz = (Math.random() - 0.5) * G.cameraShake * 1.1;

    if (G.mode === 'overlord' && G.overlordPhase === 'tactical') {
      cam.position.lerp(new THREE.Vector3(G.playerPos.x + 2 + sx, 22, G.playerPos.z + 11 + sz), 0.08);
      cam.lookAt(G.playerPos.x, 0, G.playerPos.z);
    } else {
      const lookY = G.fallingInPit ? Math.max(-4, G.playerPos.y) : 0.85;
      cam.position.lerp(new THREE.Vector3(G.playerPos.x + sx, 10.6, G.playerPos.z + 9.1 + sz), 0.13);
      cam.lookAt(G.playerPos.x, lookY, G.playerPos.z);
    }

    updateDiegeticRing(cam);
    updateCooldownOverlays();
    drawMinimap();
    Gfx.renderFrame();
  }

  // ==================== START / END FLOW ====================
  function readModulesFromMenu() {
    const on = (id) => {
      const el = document.getElementById(id);
      return !!(el && el.checked);
    };
    const aura = document.querySelector('input[name="aura-pick"]:checked');
    const jewel = document.querySelector('input[name="jewel-pick"]:checked');
    G.modules = {
      sondeo: on('mod-sondeo'),
      sondeoDuro: on('mod-sondeo-duro'),
      roguelike: on('mod-roguelike'),
      ladera: on('mod-ladera'),
      salas: on('mod-salas'),
      joyas: on('mod-joyas'),
      pergaminos: on('mod-pergaminos'),
      sinMaestro: on('mod-sin-maestro'),
      zelote: on('mod-zelote'),
      auraId: aura ? aura.value : 'bolsa',
      joyaId: jewel ? jewel.value : 'cuenta_rajada'
    };
  }

  function startGame() {
    Aud.ensureAudio();
    if (rewardTimer) { clearInterval(rewardTimer); rewardTimer = null; }
    pendingReward = null;
    const rewardModal = document.getElementById('reward-modal');
    if (rewardModal) rewardModal.classList.add('hidden');
    const seedInput = document.getElementById('input-run-seed');
    const rawSeed = seedInput ? seedInput.value.trim().toUpperCase() : '';
    G.runSeedStr = rawSeed || Cfg.randomSeedCode();
    G.runSeedInt = Cfg.hashSeed(G.runSeedStr);
    G.floorEventPlan = Cfg.rollRunEventPlan(G.runSeedInt);
    Gfx.setRunTextureSeed(G.runSeedInt);

    const diffSel = document.getElementById('select-difficulty');
    const partySel = document.getElementById('select-party-size');
    G.difficulty = Cfg.DIFFICULTY_PRESETS[(diffSel && diffSel.value) || 'normal'] || Cfg.DIFFICULTY_PRESETS.normal;
    G.partySize = Math.max(1, Math.min(4, Number((partySel && partySel.value) || 1)));
    const compSel = document.getElementById('select-companion');
    G.companionChoice = compSel && compSel.value ? compSel.value : '';
    if (G.companionChoice) G.partySize = Math.max(2, G.partySize);
    else if ((partySel && partySel.value) === '1') G.partySize = 1;

    G.mode = selectedMode;
    G.heroClass = Cfg.HERO_CLASSES[selectedHeroIdx];
    G.overlordType = Cfg.OVERLORDS[selectedOverlordIdx];
    G.hp = selectedMode === 'overlord' ? 24 : G.heroClass.hp;
    G.maxHp = G.hp;
    G.armor = selectedMode === 'overlord' ? Math.max(3, G.heroClass.armor) : G.heroClass.armor;
    G.food = G.heroClass.food + (G.difficulty.bonusFood || 0);
    G.gold = G.heroClass.gold;
    G.dmg = G.heroClass.dmg;
    G.xp = 0;
    G.level = 1;
    G.potions = [...G.heroClass.potions];
    G.maxPotions = G.heroClass.maxPotions;
    G.status = { poison: 0, curse: false, bleed: 0, blind: 0 };
    G.poisonTick = 0;
    G.bleedTick = 0;
    G.bleedDripTick = 0;
    G.guaranteedSkillCheck = false;
    G.reinforcements = 0;
    G.equipment = { weapon: null, armor: null, relic: null, amulet: null };
    G.patron = (Cfg.AVATARS && Cfg.AVATARS[selectedAvatarIdx]) ? Cfg.AVATARS[selectedAvatarIdx] : null;
    G.patronUsedFloor = 0;
    G.beastForm = false;
    G.beastCalm = 0;
    G.scrolls = Cfg.SCROLLS && Cfg.SCROLLS.length ? [{ ...Cfg.SCROLLS[selectedHeroIdx % Cfg.SCROLLS.length] }] : [];
    G.trapWard = false;
    G.pet = null;
    G.petId = null;
    G.petWard = false;
    G.floorHeat = { fought: false, trapped: false, alert: 0 };
    G.tale = { pacto: null, brasa: null, nombre: null };
    G.taleSeen = {};
    G.veil = false;
    G.jewelReady = true;
    G.nextHitBonus = 0;
    readModulesFromMenu();
    if (G.modules.sinMaestro) {
      const idx = Cfg.HERO_CLASSES.findIndex((c) => c.id === 'sin_maestro');
      if (idx >= 0) {
        G.heroClass = Cfg.HERO_CLASSES[idx];
        G.hp = G.heroClass.hp;
        G.maxHp = G.hp;
        G.armor = G.heroClass.armor;
        G.food = G.heroClass.food;
        G.gold = G.heroClass.gold;
        G.dmg = G.heroClass.dmg;
        G.potions = G.heroClass.potions.slice();
        G.maxPotions = G.heroClass.maxPotions;
      }
    }
    if (G.modules.ladera && G.modules.auraId && Lore()) {
      G.torment = { auraId: G.modules.auraId, step: 0, done: false, released: false, ghostAlive: false, pozoUsed: false };
      rememberFragment('tor_' + Lore().auraById(G.modules.auraId).tormentor);
    } else G.torment = null;
    if (G.modules.joyas && G.modules.joyaId && Lore()) {
      G.jewel = Lore().jewelById(G.modules.joyaId);
      G.jewelReady = true;
    } else G.jewel = null;
    if (G.modules.pergaminos) G.scrolls = [];
    rememberFragment('abismo_boca');
    rememberFragment('abismo_caido');
    const classFrag = { pielcambiante: 'clase_piel', sin_maestro: 'clase_sin_maestro' };
    rememberFragment(classFrag[G.heroClass.id] || ('clase_' + G.heroClass.id));
    if (G.patron) rememberFragment('pat_' + G.patron.id);
    G.revealTraps = false;
    G.darkEnergy = 45;
    G.skillCd = 0;
    G.attackCd = 0;
    G.dashCd = 0;
    G.sacrificeCd = 0;
    G.dashTime = 0;
    G.iFrames = 0;
    G.fallingInPit = false;

    const legacySel = document.getElementById('legacy-item-select').value;
    const legacyItem = (selectedMode === 'hero' && legacySel !== '' && stashItems[Number(legacySel)])
      ? { ...stashItems[Number(legacySel)], isLegacy: true }
      : null;
    G.gear = legacyItem;
    if (legacyItem) {
      const lSlot = inferSlot(legacyItem);
      G.equipment[lSlot] = { ...legacyItem, slot: lSlot };
      if (legacyItem.bonusHp) {
        G.maxHp += legacyItem.bonusHp;
        G.hp += legacyItem.bonusHp;
      }
    }

    document.getElementById('combat-log').innerHTML = '';
    document.getElementById('start-modal').classList.add('hidden');
    document.getElementById('end-modal').classList.add('hidden');
    document.getElementById('hud-top').classList.remove('hidden');
    document.getElementById('hud-bottom').classList.remove('hidden');

    G.running = true;
    G.paused = false;
    buildFloor(1);
  }

  function endGame(victory, title, desc, savedGear = null) {
    G.running = false;
    if (rewardTimer) { clearInterval(rewardTimer); rewardTimer = null; }
    pendingReward = null;
    Inp.setTouchControlsVisible(false);
    document.getElementById('boss-bar-wrap').classList.add('hidden');
    const evBanner = document.getElementById('event-banner');
    if (evBanner) evBanner.classList.add('hidden');
    document.getElementById('interact-hint').classList.add('hidden');
    document.getElementById('end-kicker').textContent = victory ? 'Expedición Completada' : 'Fin del Descenso';
    document.getElementById('end-title').textContent = title;
    document.getElementById('end-desc').textContent = desc;
    const lootBox = document.getElementById('end-loot-box');
    const gearList = Array.isArray(savedGear) ? savedGear : (savedGear ? [savedGear] : []);
    if (gearList.length > 0) {
      lootBox.textContent = 'Guardado en tu Alijo: ' + gearList.map((it) => `${it.name} (${formatItemStats(it)})`).join(' · ');
      lootBox.classList.remove('hidden');
    } else {
      lootBox.classList.add('hidden');
    }
    document.getElementById('end-modal').classList.remove('hidden');
  }

  // ==================== UI INITIALIZATION ====================
  function renderSelectionCards() {
    const Art = window.Abismo.Art;
    const hGrid = document.getElementById('hero-cards-grid');
    hGrid.innerHTML = '';
    Cfg.HERO_CLASSES.forEach((hc, idx) => {
      const card = document.createElement('button');
      card.type = 'button';
      const seal = Art ? Art.getSealInfo('hero', hc.id) : { bg: '#47647a', border: '#c9a25a', glyph: '⚔' };
      const artSvg = Art ? Art.renderCardArt('hero', hc.id) : '';
      card.className = `text-left mr-card ${idx === selectedHeroIdx ? 'selected-card' : ''}`;
      card.innerHTML = `
        <div class="mr-card-art">
          ${artSvg}
          <div class="mr-seal" style="background:${seal.bg};border-color:${seal.border}">${seal.glyph}</div>
        </div>
        <div class="mr-ribbon">${hc.name}</div>
        <div class="mr-parchment">
          <div class="flex flex-wrap items-center justify-between gap-1 mb-1.5">
            <span class="text-[10px] font-bold uppercase tracking-wide text-[#5a4b38]">${hc.role}</span>
            <div class="flex gap-1">
              <span class="mr-stat-badge">♥ ${hc.hp}</span>
              <span class="mr-stat-badge">🛡 ${hc.armor}</span>
              <span class="mr-stat-badge">🍖 ${hc.food}</span>
              <span class="mr-stat-badge">● ${hc.gold}</span>
            </div>
          </div>
          <div class="text-[11px] text-[#2c1f1a] leading-snug"><strong>${hc.skillName}:</strong> ${hc.skillDesc}</div>
          <div class="text-[10px] text-[#5c4f44] mt-1 leading-snug">${hc.passive}</div>
          ${hc.exploreName ? `<div class="text-[10px] font-semibold text-[#2d573c] mt-0.5">${hc.exploreName}: ${hc.exploreDesc || ''}</div>` : ''}
        </div>
      `;
      card.addEventListener('click', () => { selectedHeroIdx = idx; renderSelectionCards(); });
      hGrid.appendChild(card);
    });

    const oGrid = document.getElementById('overlord-cards-grid');
    oGrid.innerHTML = '';
    Cfg.OVERLORDS.forEach((ov, idx) => {
      const card = document.createElement('button');
      card.type = 'button';
      const seal = Art ? Art.getSealInfo('overlord', ov.id) : { bg: '#5c3d6e', border: '#c9a25a', glyph: '☽' };
      const artSvg = Art ? Art.renderCardArt('overlord', ov.id) : '';
      card.className = `text-left mr-card ${idx === selectedOverlordIdx ? 'selected-card' : ''}`;
      card.innerHTML = `
        <div class="mr-card-art">
          ${artSvg}
          <div class="mr-seal" style="background:${seal.bg};border-color:${seal.border}">${seal.glyph}</div>
        </div>
        <div class="mr-ribbon">${ov.name}</div>
        <div class="mr-parchment">
          <div class="flex items-center justify-between mb-1">
            <span class="text-[10px] font-bold uppercase text-[#5c3d6e]">${ov.tag}</span>
            <span class="mr-stat-badge">Avatar ${ov.avatarHp} HP</span>
          </div>
          <div class="text-[11px] font-bold text-[#2b1f29] mb-0.5">${ov.avatarName}</div>
          <div class="text-[11px] text-[#453d38] leading-snug">${ov.desc}</div>
        </div>
      `;
      card.addEventListener('click', () => { selectedOverlordIdx = idx; renderSelectionCards(); });
      oGrid.appendChild(card);
    });

    const aGrid = document.getElementById('avatar-cards');
    if (aGrid && Cfg.AVATARS) {
      aGrid.innerHTML = '';
      Cfg.AVATARS.forEach((av, idx) => {
        const card = document.createElement('button');
        card.type = 'button';
        const seal = Art ? Art.getSealInfo('patron', av.id) : { bg: '#5c3d6e', border: '#c9a25a', glyph: '☽' };
        const artSvg = Art ? Art.renderCardArt('patron', av.id) : '';
        card.className = `text-left mr-card ${idx === selectedAvatarIdx ? 'selected-card' : ''}`;
        card.innerHTML = `
          <div class="mr-card-art" style="height:64px">
            ${artSvg}
            <div class="mr-seal" style="background:${seal.bg};border-color:${seal.border}">${seal.glyph}</div>
          </div>
          <div class="mr-ribbon">${av.name}</div>
          <div class="mr-parchment">
            <div class="text-[11px] text-[#4a4038] leading-snug">${av.blurb}</div>
            <div class="text-[11px] text-[#2c1f1a] mt-0.5 leading-snug"><strong>${av.activeName}:</strong> ${av.activeDesc}</div>
          </div>
        `;
        card.addEventListener('click', () => { selectedAvatarIdx = idx; renderSelectionCards(); });
        aGrid.appendChild(card);
      });
    }

    const comp = document.getElementById('select-companion');
    if (comp && comp.options.length <= 1) {
      Cfg.HERO_CLASSES.forEach((hc) => {
        const opt = document.createElement('option');
        opt.value = hc.id;
        opt.textContent = hc.name;
        comp.appendChild(opt);
      });
    }
  }

  function setupEvents() {
    document.getElementById('tab-mode-hero').addEventListener('click', () => {
      selectedMode = 'hero';
      document.getElementById('tab-mode-hero').className = 'flex-1 py-2 px-3 rounded-lg text-xs sm:text-sm font-bold btn-ember text-white';
      document.getElementById('tab-mode-overlord').className = 'flex-1 py-2 px-3 rounded-lg text-xs sm:text-sm font-bold btn-dark text-slate-200';
      document.getElementById('hero-select-section').classList.remove('hidden');
      document.getElementById('overlord-select-section').classList.add('hidden');
    });

    document.getElementById('tab-mode-overlord').addEventListener('click', () => {
      selectedMode = 'overlord';
      document.getElementById('tab-mode-overlord').className = 'flex-1 py-2 px-3 rounded-lg text-xs sm:text-sm font-bold btn-ember text-white';
      document.getElementById('tab-mode-hero').className = 'flex-1 py-2 px-3 rounded-lg text-xs sm:text-sm font-bold btn-dark text-slate-200';
      document.getElementById('overlord-select-section').classList.remove('hidden');
      document.getElementById('hero-select-section').classList.add('hidden');
    });

    document.getElementById('legacy-item-select').addEventListener('change', updateLegacyLabel);
    document.getElementById('btn-start-game').addEventListener('click', startGame);
    const bindHudFold = (btnId, hostId) => {
      const btn = document.getElementById(btnId);
      const host = document.getElementById(hostId);
      if (!btn || !host) return;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const open = host.classList.toggle('is-open');
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
    };
    bindHudFold('btn-hud-details', 'hud-top-left');
    bindHudFold('btn-hud-tools', 'hud-top-right');
    window.addEventListener('pointerdown', (e) => {
      ['hud-top-left', 'hud-top-right'].forEach((id) => {
        const host = document.getElementById(id);
        if (!host || !host.classList.contains('is-open')) return;
        if (!host.contains(e.target)) {
          host.classList.remove('is-open');
          const toggle = host.querySelector('[aria-expanded="true"]');
          if (toggle) toggle.setAttribute('aria-expanded', 'false');
        }
      });
    });
    window.addEventListener('pointerdown', (e) => {
      if (!G.death) return;
      if (e.target && e.target.closest && e.target.closest('#end-modal')) return;
      finishDeath();
    });

    document.getElementById('btn-restart-menu').addEventListener('click', () => {
      document.getElementById('end-modal').classList.add('hidden');
      document.getElementById('hud-top').classList.add('hidden');
      document.getElementById('hud-bottom').classList.add('hidden');
      document.getElementById('boss-bar-wrap').classList.add('hidden');
      const evBanner = document.getElementById('event-banner');
      if (evBanner) evBanner.classList.add('hidden');
      document.getElementById('interact-hint').classList.add('hidden');
      document.getElementById('start-modal').classList.remove('hidden');
      refreshStashUI();
    });

    document.getElementById('btn-menu-hud').addEventListener('click', (e) => {
      e.currentTarget.blur();
      G.running = false;
      Inp.setTouchControlsVisible(false);
      document.getElementById('hud-top').classList.add('hidden');
      document.getElementById('hud-bottom').classList.add('hidden');
      document.getElementById('boss-bar-wrap').classList.add('hidden');
      const evBanner = document.getElementById('event-banner');
      if (evBanner) evBanner.classList.add('hidden');
      document.getElementById('interact-hint').classList.add('hidden');
      document.getElementById('start-modal').classList.remove('hidden');
    });

    document.getElementById('btn-mute').addEventListener('click', (e) => {
      e.currentTarget.blur();
      const next = !Aud.isMuted();
      Aud.setMuted(next);
      e.target.textContent = next ? 'Audio: OFF' : 'Audio: ON';
    });

    // Quality selectors
    document.getElementById('select-quality-lobby').addEventListener('change', (e) => {
      setQualityPreset(e.target.value, true);
    });
    document.getElementById('btn-quality').addEventListener('click', (e) => {
      e.currentTarget.blur();
      const order = ['high', 'medium', 'low'];
      const cur = Gfx.getQuality().id;
      const next = order[(order.indexOf(cur) + 1) % order.length];
      setQualityPreset(next, true);
      logMsg(`Calidad gráfica ajustada a ${Cfg.QUALITY_PRESETS[next].label}.`);
    });

    // Stash modal
    document.getElementById('btn-open-stash').addEventListener('click', () => document.getElementById('stash-modal').classList.remove('hidden'));
    document.getElementById('btn-close-stash').addEventListener('click', () => document.getElementById('stash-modal').classList.add('hidden'));
    const dollBtn = document.getElementById('btn-doll');
    const dollModal = document.getElementById('doll-modal');
    if (dollBtn && dollModal) {
      dollBtn.addEventListener('click', () => {
        dollOpen = true;
        refreshDoll();
        dollModal.classList.remove('hidden');
      });
    }
    const patronBtn = document.getElementById('btn-patron');
    if (patronBtn) patronBtn.addEventListener('click', () => usePatron());
    const petBtn = document.getElementById('btn-pet');
    if (petBtn) petBtn.addEventListener('click', () => usePet());
    const codiceBtn = document.getElementById('btn-codice');
    const codiceHud = document.getElementById('btn-codice-hud');
    if (codiceBtn) codiceBtn.addEventListener('click', () => openCodice());
    if (codiceHud) codiceHud.addEventListener('click', () => openCodice());
    const closeCod = document.getElementById('btn-close-codice');
    if (closeCod) closeCod.addEventListener('click', () => {
      const m = document.getElementById('codice-modal');
      if (m) m.classList.add('hidden');
    });
    const jewelBtn = document.getElementById('btn-jewel');
    if (jewelBtn) jewelBtn.addEventListener('click', () => useJewel());
    const jewelRefresh = document.getElementById('btn-jewel-refresh');
    if (jewelRefresh) jewelRefresh.addEventListener('click', () => refreshJewel());
    const laderaBox = document.getElementById('mod-ladera');
    const joyaBox = document.getElementById('mod-joyas');
    const syncMods = () => {
      const a = document.getElementById('aura-picks');
      const j = document.getElementById('jewel-picks');
      if (a && laderaBox) a.classList.toggle('hidden', !laderaBox.checked);
      if (j && joyaBox) j.classList.toggle('hidden', !joyaBox.checked);
    };
    if (laderaBox) laderaBox.addEventListener('change', syncMods);
    if (joyaBox) joyaBox.addEventListener('change', syncMods);
    syncMods();
    const closeReward = document.getElementById('btn-close-reward');
    if (closeReward) closeReward.addEventListener('click', () => closeRewardModal());
    const closeDoll = document.getElementById('btn-close-doll');
    if (closeDoll) closeDoll.addEventListener('click', () => {
      dollOpen = false;
      dollModal.classList.add('hidden');
    });
    const closeChron = document.getElementById('btn-close-chronicle');
    if (closeChron) closeChron.addEventListener('click', () => closeTopModal());
    document.getElementById('btn-clear-stash').addEventListener('click', () => { stashItems = []; saveStash(); });
    document.getElementById('btn-export-stash').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(stashItems, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'abismo_ceniza_alijo.json';
      a.click();
    });
    document.getElementById('input-import-stash').addEventListener('change', (ev) => {
      const f = ev.target.files && ev.target.files[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => {
        try {
          const parsed = JSON.parse(r.result);
          if (Array.isArray(parsed)) { stashItems = parsed; saveStash(); }
        } catch (err) {}
      };
      r.readAsText(f);
    });

    // P2P room modal
    const code = `${'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random() * 24)]}${'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random() * 24)]}N-${10 + Math.floor(Math.random() * 89)}`;
    document.getElementById('p2p-room-code').textContent = code;
    const openP2P = () => document.getElementById('p2p-modal').classList.remove('hidden');
    document.getElementById('btn-open-p2p').addEventListener('click', openP2P);
    document.getElementById('btn-room-hud').addEventListener('click', openP2P);
    document.getElementById('btn-close-p2p').addEventListener('click', () => document.getElementById('p2p-modal').classList.add('hidden'));
    document.getElementById('btn-copy-code').addEventListener('click', () => {
      const txt = document.getElementById('p2p-room-code').textContent;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).catch(() => {});
      }
      document.getElementById('p2p-status-msg').textContent = `Código ${txt} copiado. Comparte el enlace cuando lo publiques en GitHub Pages para conectar por WebRTC.`;
    });
    document.getElementById('btn-join-room').addEventListener('click', () => {
      const val = document.getElementById('p2p-join-input').value.trim().toUpperCase();
      document.getElementById('p2p-status-msg').textContent = val
        ? `Sala ${val} registrada. En esta vista previa local se ejecuta sin servidor externo; al publicar con PeerJS conectará directo con el anfitrión.`
        : 'Escribe el código de sala de tu amigo para unirte.';
    });

    // HUD Action Buttons (blur after click so Spacebar never re-triggers a focused button)
    const bindHudBtn = (id, fn) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('click', (e) => {
        if (e.currentTarget && e.currentTarget.blur) e.currentTarget.blur();
        fn(e);
      });
    };
    bindHudBtn('act-attack', () => Cmb.performAttack(G, false, false));
    bindHudBtn('act-dash', () => Phys.startDash(G, Inp.getMoveVec(), Inp.getAimVec()));
    bindHudBtn('act-jump', () => Phys.tryJump(G));
    bindHudBtn('act-skill', () => Cmb.performAttack(G, true, false));
    bindHudBtn('act-sacrifice', () => Cmb.performAttack(G, false, true));
    bindHudBtn('act-interact', handleInteract);
    bindHudBtn('interact-hint', handleInteract);
    const pdCard = document.getElementById('hud-paperdoll');
    if (pdCard && dollModal) {
      pdCard.addEventListener('click', () => {
        dollOpen = true;
        refreshDoll();
        dollModal.classList.remove('hidden');
      });
    }

    document.getElementById('ov-power-1').addEventListener('click', () => castOverlordPower(1));
    document.getElementById('ov-power-2').addEventListener('click', () => castOverlordPower(2));
    document.getElementById('ov-power-3').addEventListener('click', () => castOverlordPower(3));
    document.getElementById('ov-skip-boss').addEventListener('click', () => { if (G.running) buildFloor(4); });

    window.addEventListener('resize', () => Gfx.resize());
  }

  // ==================== BOOTSTRAP ====================
  window.addEventListener('load', () => {
    Gfx.initGraphics(document.getElementById('three-canvas'));
    loadInitialQuality();
    loadStash();
    if (window.Abismo.Lore) G.codexIds = window.Abismo.Lore.loadCodex((Cfg.LORE && Cfg.LORE.storageKey) || 'abismo_ceniza_codice_v1');
    renderSelectionCards();
    setupEvents();

    Cmb.setHooks({
      logMsg,
      showFloatText,
      updateHUD,
      damageHero,
      healPlayer,
      gainXP,
      grantRandomGear,
      addToStash,
      extractEquipmentToStash,
      spawnEnemyLoot,
      onFloorBossDefeated: () => Wld.spawnBossExitInteractables(G),
      addInteractable: (type, pos, color, label) => Wld.addInteractable(G, type, pos, color, label),
      onGoblinHitCoin: (pos) => {
        spawnLootDrop(pos, { type: 'gold', amount: 1 }, null, 0.25);
        Aud.SFX.coin();
      },
      onEnemyRollOne: () => {
        if (G.mode === 'overlord') {
          G.darkEnergy = Math.min(G.maxDarkEnergy, G.darkEnergy + 10);
        }
      },
      applyEnemyTraitEffects,
      onEliteReward: (enemy) => openEliteReward(enemy),
      onBossSlain: (boss, saved) => {
        const L = Lore();
        if (!L) {
          if (G.floor === 4) endGame(true, '¡Santuario Conquistado!', `Derrotaste a ${boss.name}.`, saved);
          return;
        }
        if (G.floor === 4) {
          const end = L.endingFor(G.tale);
          const speech = L.bossSpeech(boss, G.tale);
          endGame(true, end.title, `${speech} ${L.CHAPTERS[4].close} ${end.text}`, saved);
        } else {
          openChapter(G.floor, true, boss);
        }
      },
      onTormentorDown: (e) => {
        if (G.torment) G.torment.done = true;
        const t = Lore() && Lore().tormentorById(e.tormentorId);
        G.gold += 6;
        gainXP(6);
        rememberFragment(e.tormentorId ? ('tor_' + e.tormentorId) : null);
        showChoiceModal('Atormentador vencido', e.name, t ? t.reward : 'El peso se suelta.', [
          { label: 'Seguir', primary: true, onClick: () => {} }
        ]);
      },
      onTormentorPhase: (e) => {
        const t = Lore() && Lore().tormentorById(e.tormentorId);
        logMsg(t ? t.phase2 : 'El atormentador cambia el golpe.');
      },
      onTormentHit: (attacker) => {
        const k = attacker && attacker.tormentHit;
        if (k === 'gold') G.gold = Math.max(0, G.gold - 1);
        else if (k === 'bleed') G.status.bleed = Math.max(G.status.bleed || 0, 4);
        else if (k === 'blind') G.status.blind = Math.max(G.status.blind || 0, 3);
        else if (k === 'poison') G.status.poison = Math.max(G.status.poison || 0, 4);
      },
      onGhostDown: () => { if (G.torment) G.torment.ghostAlive = false; },
      onTransform: (on) => setBeastForm(on),
      spawnBossMinions: (boss) => {
        if (!boss) return;
        [-2.2, 2.2].forEach((ox) => {
          const cand = boss.pos.clone().add(new THREE.Vector3(ox, 0, 1.8));
          const safe = Phys.resolveWalkablePosition(G, boss.pos, cand, 0.45, false);
          spawnEnemyEntity(safe, G.floor, {
            archetype: G.floor >= 2 ? 'stalker' : 'swarm',
            variantSeed: Math.floor(Math.random() * 9999)
          });
          Gfx.spawnBurst(safe, 0xef4444, 8, { speed: 4 });
        });
      },
      endGame
    });

    Inp.initInput({
      onAttack: () => Cmb.performAttack(G, false, false),
      onDash: () => Phys.startDash(G, Inp.getMoveVec(), Inp.getAimVec()),
      onJump: () => Phys.tryJump(G),
      onSkill: () => {
        const ready = G.skillCd <= 0;
        Cmb.performAttack(G, true, false);
        if (ready && G.veil && G.heroClass && G.heroClass.id !== 'sin_maestro') raiseTorment(1);
      },
      onPatron: () => usePatron(),
      onScroll: () => useScroll(0),
      onPet: () => usePet(),
      onSacrifice: () => Cmb.performAttack(G, false, true),
      onInteract: handleInteract,
      onBack: () => { if (G.death) { finishDeath(); return; } closeTopModal(); },
      onSalvage: salvageNearestLoot,
      onPotion: usePotion
    });

    // Render atmospheric preview floor behind lobby
    G.runSeedStr = Cfg.randomSeedCode();
    G.runSeedInt = Cfg.hashSeed(G.runSeedStr);
    G.floorEventPlan = Cfg.rollRunEventPlan(G.runSeedInt);
    Gfx.setRunTextureSeed(G.runSeedInt);
    buildFloor(1, true);
    const cam = Gfx.getCamera();
    cam.position.set(9.5, 12.2, 11.5);
    cam.lookAt(6.5, 0.6, -4);

    if (animFrameId) cancelAnimationFrame(animFrameId);
    animFrameId = requestAnimationFrame(tick);
  });
})();
