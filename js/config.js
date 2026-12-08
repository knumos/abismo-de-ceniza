(function () {
  'use strict';
  window.Abismo = window.Abismo || {};

  const QUALITY_PRESETS = {
    high: {
      id: 'high',
      label: 'Alta',
      pixelRatio: 1.5,
      bloom: true,
      bloomStrength: 0.55,
      shadows: true,
      shadowMapSize: 1536,
      maxRoomLights: 6,
      ashCount: 160,
      maxBloodDecals: 95,
      texSize: 512
    },
    medium: {
      id: 'medium',
      label: 'Media',
      pixelRatio: 1.5,
      bloom: true,
      bloomStrength: 0.42,
      shadows: true,
      shadowMapSize: 1024,
      maxRoomLights: 3,
      ashCount: 85,
      maxBloodDecals: 55,
      texSize: 256
    },
    low: {
      id: 'low',
      label: 'Ligera',
      pixelRatio: 1,
      bloom: false,
      bloomStrength: 0,
      shadows: false,
      shadowMapSize: 512,
      maxRoomLights: 0,
      ashCount: 30,
      maxBloodDecals: 25,
      texSize: 128
    }
  };

  // Tunable locomotion. Rates are exponential approach constants (1/seconds),
  // so acceleration and knockback feel the same at 30, 60 or 144 fps.
  const PHYSICS = {
    gravity: 28,
    jumpSpeed: 8.4,
    playerRadius: 0.42,
    enemyRadius: 0.42,
    bossRadius: 0.8,
    accelRate: 12,
    decelRate: 16,
    airAccel: 6.5,
    knockDecay: 8.5,
    maxStep: 0.42,
    separationIterations: 4,
    jumpClearHeight: 0.75
  };

  const DEATH = {
    duration: 2.6,
    slowMo: 0.32,
    camHeight: 3.8,
    camBack: 5.2,
    ashEvery: 0.16
  };

  // Armor is a percentage reduction with a chip-damage floor, not a flat subtract
  // that deletes most early hits. i-frames and hit-stop live here so balance
  // can be retuned without hunting through combat code.
  const COMBAT = {
    armorConstant: 8,
    minDamageRatio: 0.2,
    critMultiplier: 1.55,
    hitIFrames: 0.32,
    hitstopLight: 0.03,
    hitstopHeavy: 0.05,
    hitstopCrit: 0.062,
    bossKnockResist: 0.32,
    swingActiveStart: 0.24,
    swingActiveEnd: 0.68
  };

  // Level thresholds for how many dice a check may roll. Index 0 is the first die.
  const DICE = {
    maxDice: 3,
    levelThresholds: [1, 3, 5]
  };

  function diceCountForLevel(level) {
    const lv = Math.max(1, Number(level) || 1);
    const caps = DICE.levelThresholds.slice(0, DICE.maxDice);
    let count = 1;
    for (let i = 0; i < caps.length; i++) {
      if (lv >= caps[i]) count = i + 1;
    }
    return Math.min(DICE.maxDice, Math.max(1, count));
  }

  const MAP = {
    baseRooms: 9,
    roomsPerFloor: 1,
    gridReach: 5,
    cell: 22,
    roomW: 15,
    roomH: 15,
    trapMin: 4,
    extraEnemiesPerExtraPlayer: 1,
    soloEnemyHpMul: 1.12,
    soloEnemyDmgMul: 1.08
  };

  const CLASS = {
    markDuration: 4.2,
    markBonus: 2,
    soloSealHpCost: 3,
    companionInterval: 1.4,
    companionDamage: 3,
    companionHeal: 2,
    seals: {
      cenizero: { id: 'cenizero', label: 'Sello de Brasa', hint: 'El Cenizero lo abre con el hombro. Otra clase paga vida.' },
      rastreacriptas: { id: 'rastreacriptas', label: 'Cerradura de la Fosa', hint: 'La Rastreacriptas la fuerza. Otra clase paga vida.' },
      tejedor: { id: 'tejedor', label: 'Verja Rúnica', hint: 'El Tejedor lee el sello. Otra clase paga vida.' },
      boticaria: { id: 'boticaria', label: 'Filtro de Alambique', hint: 'La Boticaria neutraliza el vapor. Otra clase paga vida.' },
      pielcambiante: { id: 'pielcambiante', label: 'Sello de Musgo', hint: 'La Pielcambiante lo reconoce. Otra clase paga vida.' },
      vigia: { id: 'vigia', label: 'Marca de Polvo', hint: 'El Vigía la lee. Otra clase paga vida.' },
      centinela: { id: 'centinela', label: 'Dintel Cerrado', hint: 'La Centinela lo sostiene. Otra clase paga vida.' },
      cantor: { id: 'cantor', label: 'Nota Sepulcral', hint: 'El Cantor la entona. Otra clase paga vida.' }
    }
  };

  const HERO_CLASSES = [
    {
      id: 'cenizero',
      name: 'El Cenizero',
      role: 'Vanguardia / Tanque',
      color: 0xea580c,
      accent: 0xfdba74,
      hp: 14,
      armor: 2,
      food: 4,
      gold: 2,
      speed: 6.4,
      dmg: 5,
      attackType: 'cleave',
      attackCd: 0.42,
      range: 3.5,
      arcDeg: 145,
      knockback: 9.5,
      skillCd: 4.0,
      skillName: 'Golpe de Brasa',
      skillDesc: 'Barrido ígneo en área 360° que empuja y marca con Brasa (CD 4s). El siguiente golpe de un aliado contra un marcado duele más.',
      passive: 'Paso Firme: -50% daño por caídas. Abre el Sello de Brasa sin coste.',
      potions: ['curacion', 'fuego'],
      maxPotions: 2
    },
    {
      id: 'rastreacriptas',
      name: 'La Rastreacriptas',
      role: 'Exploradora / Asesina',
      color: 0x38bdf8,
      accent: 0xa5f3fc,
      hp: 10,
      armor: 0,
      food: 3,
      gold: 6,
      speed: 8.1,
      dmg: 6,
      attackType: 'dagger',
      attackCd: 0.25,
      range: 2.9,
      arcDeg: 115,
      knockback: 4.5,
      skillCd: 3.5,
      skillName: 'Paso de Sombra',
      skillDesc: 'Impulso veloz + crítico. Si el blanco lleva Brasa del Cenizero, el golpe es aún más cruel (CD 3.5s).',
      passive: 'Ojo de Fosa: ve trampillas y abre la Cerradura de la Fosa.',
      potions: ['percepcion', 'veneno'],
      maxPotions: 2
    },
    {
      id: 'tejedor',
      name: 'El Tejedor de Códices',
      role: 'Ocultista / Distancia',
      color: 0xa855f7,
      accent: 0xe9d5ff,
      hp: 10,
      armor: 0,
      food: 3,
      gold: 3,
      speed: 6.9,
      dmg: 5,
      attackType: 'arcane_bolt',
      attackCd: 0.38,
      projSpeed: 21,
      range: 13,
      knockback: 5.0,
      skillCd: 4.0,
      skillName: 'Pulso Rúnico',
      skillDesc: 'Orbe rúnico que detona. Contra un enemigo con Brasa, la onda pega más fuerte (CD 4s).',
      passive: 'Lectura Profunda: pistas en las Crónicas y abre la Verja Rúnica.',
      potions: ['purificacion', 'escarcha'],
      maxPotions: 2
    },
    {
      id: 'boticaria',
      name: 'La Boticaria Errante',
      role: 'Soporte / Alquimista',
      color: 0x22c55e,
      accent: 0xbbf7d0,
      hp: 11,
      armor: 1,
      food: 4,
      gold: 3,
      speed: 7.1,
      dmg: 4,
      attackType: 'alch_flask',
      attackCd: 0.48,
      projSpeed: 14,
      range: 10.5,
      splashRadius: 2.6,
      knockback: 5.5,
      skillCd: 5.0,
      skillName: 'Frasco Volátil',
      skillDesc: 'Cura +3, purifica y lanza un frasco. En grupo, el compañero también recibe ese alivio (CD 5s).',
      passive: 'Destilación: 3 pociones y abre el Filtro de Alambique.',
      potions: ['curacion', 'fuego', 'escarcha'],
      maxPotions: 3,
      exploreName: 'Destilación',
      exploreDesc: 'Tres pociones y el Filtro de Alambique.'
    },
    {
      id: 'pielcambiante',
      name: 'La Pielcambiante',
      role: 'Apoyo / Forma de caza',
      color: 0x65a30d,
      accent: 0xf97316,
      hp: 12,
      armor: 0,
      food: 4,
      gold: 3,
      speed: 6.8,
      dmg: 4,
      attackType: 'arcane_bolt',
      attackCd: 0.46,
      projSpeed: 16,
      range: 9,
      knockback: 4,
      skillCd: 9,
      skillName: 'Piel de Hollín',
      skillDesc: 'Toma la Forma de Hollín: más daño y armadura, garras en vez de apoyo. Al acabar el combate vuelve sola a su piel.',
      passive: 'Musgo guía: ve trampillas. En paz cura un poco al grupo; en caza depende de un tanque que marque.',
      potions: ['curacion', 'percepcion'],
      maxPotions: 2,
      exploreName: 'Musgo guía',
      exploreDesc: 'Revela trampillas y abre el Sello de Musgo.'
    },
    {
      id: 'vigia',
      name: 'El Vigía de Hollín',
      role: 'Exploración / Distancia',
      color: 0x78716c,
      accent: 0xe7e5e4,
      hp: 10,
      armor: 1,
      food: 3,
      gold: 4,
      speed: 7.0,
      dmg: 5,
      attackType: 'arcane_bolt',
      attackCd: 0.4,
      projSpeed: 20,
      range: 12,
      knockback: 4.5,
      skillCd: 5,
      skillName: 'Disparo de Hollín',
      skillDesc: 'Un tiro lento que ciega un instante y revela el contorno de la sala.',
      passive: 'Lectura del polvo: al entrar a un piso marca las trampillas.',
      potions: ['percepcion', 'escarcha'],
      maxPotions: 2,
      exploreName: 'Lectura del polvo',
      exploreDesc: 'Revela trampillas de todo el piso.'
    },
    {
      id: 'centinela',
      name: 'La Centinela del Dintel',
      role: 'Defensa / Umbral',
      color: 0xb45309,
      accent: 0xfde68a,
      hp: 13,
      armor: 2,
      food: 3,
      gold: 2,
      speed: 6.2,
      dmg: 5,
      attackType: 'cleave',
      attackCd: 0.48,
      range: 3.2,
      arcDeg: 130,
      knockback: 8,
      skillCd: 6,
      skillName: 'Muro de Dintel',
      skillDesc: 'Golpe frontal que empuja y te deja un instante de guarda.',
      passive: 'Primera trampilla del piso no te traga: la aguantas.',
      potions: ['curacion', 'fuego'],
      maxPotions: 2,
      exploreName: 'Aguante del umbral',
      exploreDesc: 'Anula la primera caída de cada piso.'
    },
    {
      id: 'cantor',
      name: 'El Cantor del Osario',
      role: 'Reliquias / Apoyo',
      color: 0xe2e8f0,
      accent: 0xa855f7,
      hp: 10,
      armor: 0,
      food: 3,
      gold: 5,
      speed: 6.9,
      dmg: 4,
      attackType: 'dagger',
      attackCd: 0.36,
      range: 3.1,
      arcDeg: 100,
      knockback: 4,
      skillCd: 5.5,
      skillName: 'Nota Hueca',
      skillDesc: 'Un tajo que suena: los no-muertos cercanos quedan lentos.',
      passive: 'Las tumbas le responden: +1 a esa tirada.',
      potions: ['purificacion', 'veneno'],
      maxPotions: 2,
      exploreName: 'Nota a los muertos',
      exploreDesc: '+1 en la prueba de la tumba.'
    },
    {
      id: 'sin_maestro',
      name: 'El Sin Maestro',
      role: 'Huérfano / Tormento',
      color: 0x57534e,
      accent: 0xf97316,
      hp: 9,
      armor: 0,
      food: 2,
      gold: 1,
      speed: 6.8,
      dmg: 3,
      attackType: 'dagger',
      attackCd: 0.34,
      range: 2.8,
      arcDeg: 100,
      knockback: 4,
      skillCd: 8,
      skillName: 'Oficio robado',
      skillDesc: 'Improvisa un golpe o una cura pequeña. El peso de la ladera no le cobra por usarla.',
      passive: 'Abre cualquier sello pagando 1 de vida. Nació para bajar sin tutor.',
      potions: ['curacion'],
      maxPotions: 2,
      exploreName: 'Memoria ajena',
      exploreDesc: 'Los sellos de otras clases le cuestan 1 de vida, no 3.'
    }
  ];

  function tierIndex(level) {
    const th = DICE.levelThresholds;
    let t = 0;
    const lv = Math.max(1, Number(level) || 1);
    for (let i = 0; i < th.length; i++) if (lv >= th[i]) t = i;
    return Math.min(2, t);
  }

  const SHAPE = {
    cooldown: 9,
    calmToRevert: 1.7,
    bonusDmg: [2, 3, 4],
    bonusArmor: [1, 2, 2],
    beastSpeed: 7.8,
    beastRange: 3.3,
    beastArc: 150
  };

  const AVATARS = [
    { id: 'madre_hollin', name: 'Madre de Hollín', blurb: 'Cubre al que aguanta el golpe.', synergy: 'cenizero', passiveArmor: [1, 1, 2], active: 'velo', activeName: 'Velo de hollín', activeDesc: 'Un velo breve que niega el próximo golpe. Una vez por piso.' },
    { id: 'ojo_fosa', name: 'Ojo de la Fosa', blurb: 'Premia a quien lee el suelo.', synergy: 'rastreacriptas', passiveCrit: [0.04, 0.06, 0.08], active: 'revelar', activeName: 'Ojo abierto', activeDesc: 'Revela las trampillas de este piso. Una vez por piso.' },
    { id: 'lector_brasa', name: 'Lector de Brasa', blurb: 'Enciende lo que el tanque ya marcó.', synergy: 'tejedor', passiveMark: [1, 1, 2], active: 'marcar', activeName: 'Lectura ígnea', activeDesc: 'Marca con brasa a los cercanos. Una vez por piso.' },
    { id: 'nodriza_savia', name: 'Nodriza de Savia', blurb: 'Cuida al alquimista y al grupo.', synergy: 'boticaria', passiveHealFloor: [1, 2, 3], active: 'purga', activeName: 'Savias', activeDesc: 'Quita veneno, maldición y sangrado. Una vez por piso.' },
    { id: 'guardian_dintel', name: 'Guardián del Dintel', blurb: 'El umbral obedece a la centinela.', synergy: 'centinela', passiveFood: [0, 1, 1], active: 'guarda', activeName: 'Poste de guarda', activeDesc: 'Congela al enemigo más cercano. Una vez por piso.' },
    { id: 'coro_ceniza', name: 'Coro de Ceniza', blurb: 'Canta más fuerte si no vas solo.', synergy: 'pielcambiante', passiveXp: [0, 1, 1], active: 'coro', activeName: 'Estrofa', activeDesc: 'Hiere a todos los cercanos. Si hay compañero, duele más. Una vez por piso.' }
  ];

  const SCROLLS = [
    { id: 'ceniza_viva', name: 'Pergamino de Ceniza Viva', color: 0xf97316, desc: 'Quema a los enemigos cercanos.' },
    { id: 'velo_breve', name: 'Pergamino del Velo Breve', color: 0x38bdf8, desc: 'Te vuelve intangible un instante.' },
    { id: 'racion_seca', name: 'Pergamino de la Ración Seca', color: 0xfacc15, desc: 'Aparece comida de la nada.' },
    { id: 'purga_tinta', name: 'Pergamino de Tinta Pura', color: 0x34d399, desc: 'Borra veneno, maldición, ceguera y sangrado.' },
    { id: 'marca_coral', name: 'Pergamino de Marca Coral', color: 0xef4444, desc: 'Marca con brasa a quien esté cerca.' },
    { id: 'paso_umbral', name: 'Pergamino del Paso Umbral', color: 0xa855f7, desc: 'Te adelanta unos pasos en la mira.' }
  ];

  const ELITE_TABLES = {
    eco_vacio: {
      id: 'eco_vacio',
      name: 'Eco del Vacío',
      flavor: 'Un resto que no se va. Su bolsa guarda defensa y alivio.',
      gold: 2,
      faces: [
        { face: 1, label: '+1 Armadura', kind: 'armor', n: 1, rank: 5 },
        { face: 2, label: '+4 Vida máxima', kind: 'maxhp', n: 4, rank: 5 },
        { face: 3, label: 'Purga de males', kind: 'cleanse', rank: 3 },
        { face: 4, label: '+3 Oro', kind: 'gold', n: 3, rank: 2 },
        { face: 5, label: 'Poción de curación', kind: 'potion', potion: 'curacion', rank: 4 },
        { face: 6, label: '+4 Experiencia', kind: 'xp', n: 4, rank: 4 }
      ]
    },
    saqueador_abismo: {
      id: 'saqueador_abismo',
      name: 'Saqueador del Abismo',
      flavor: 'Carga filo y monedas. Su bolsa premia el ataque.',
      gold: 5,
      bonusWeapon: true,
      faces: [
        { face: 1, label: '+6 Oro', kind: 'gold', n: 6, rank: 3 },
        { face: 2, label: '+2 Daño permanente', kind: 'dmg', n: 2, rank: 6 },
        { face: 3, label: '+4 Oro', kind: 'gold', n: 4, rank: 2 },
        { face: 4, label: 'Un arma del piso', kind: 'weapon', rank: 5 },
        { face: 5, label: '+3 Experiencia', kind: 'xp', n: 3, rank: 3 },
        { face: 6, label: '+1 Ración', kind: 'food', n: 1, rank: 2 }
      ]
    }
  };

  const BOSS_POOL = [
    { id: 'alcaide', name: 'El Alcaide de Hollín', color: 0x94a3b8, accent: 0xf97316, model: 'boss1', mechanic: 'slam', tierHp: [46, 72, 104, 150], tierDmg: [4, 5, 6, 8] },
    { id: 'madre_telas', name: 'La Madre de Telas', color: 0x6d28d9, accent: 0xe9d5ff, model: 'boss_spider', mechanic: 'summon', tierHp: [40, 64, 96, 138], tierDmg: [3, 4, 5, 7] },
    { id: 'coloso_partes', name: 'El Coloso en Pedazos', color: 0xb45309, accent: 0xfde68a, model: 'boss_coloso', mechanic: 'parts', parts: 3, tierHp: [54, 84, 120, 170], tierDmg: [4, 5, 7, 8] },
    { id: 'voz_fosa', name: 'La Voz de la Fosa', color: 0x0f766e, accent: 0x5eead4, model: 'boss3', mechanic: 'curse', tierHp: [42, 66, 98, 140], tierDmg: [3, 5, 6, 7] },
    { id: 'horno', name: 'El Horno Andante', color: 0xea580c, accent: 0xfef08a, model: 'boss4', mechanic: 'denial', tierHp: [48, 76, 110, 156], tierDmg: [4, 5, 6, 8] },
    { id: 'enjambre_rey', name: 'El Rey del Enjambre', color: 0xc026d3, accent: 0xf5d0fe, model: 'boss_enjambre_rey', mechanic: 'swarm', tierHp: [36, 58, 88, 128], tierDmg: [3, 4, 5, 6] },
    { id: 'duelo_sombra', name: 'El Duelo de Sombra', color: 0x1e293b, accent: 0x38bdf8, model: 'boss_duelo_sombra', mechanic: 'duel', tierHp: [44, 70, 102, 146], tierDmg: [4, 5, 6, 8] },
    { id: 'tumba_abierta', name: 'La Tumba que Camina', color: 0xe2e8f0, accent: 0xa855f7, model: 'boss_tumba', mechanic: 'charge', tierHp: [50, 78, 112, 160], tierDmg: [4, 5, 7, 8] }
  ];

  const OVERLORDS = [
    {
      id: 'arquitecto',
      name: 'El Arquitecto del Abismo',
      tag: 'Control y Caídas',
      avatarName: 'El Coloso de Piedra Viva',
      avatarColor: 0xd97706,
      avatarHp: 58,
      avatarDmg: 6,
      avatarSpeed: 5.8,
      attackType: 'colossus_slam',
      attackCd: 0.48,
      range: 4.0,
      arcDeg: 155,
      knockback: 11.0,
      skillCd: 4.2,
      desc: 'Coloca trampillas de caída, levanta pilares y aplasta con su Coloso 3D (triple onda sísmica) en el Piso 4.',
      p1: 'Trampilla (30 EN)',
      p2: 'Gólems (25 EN)',
      p3: 'Corromper (20 EN)'
    },
    {
      id: 'tejedora',
      name: 'La Tejedora de Augurios',
      tag: 'Corrupción y Enjambres',
      avatarName: 'La Soberana del Velo',
      avatarColor: 0x9333ea,
      avatarHp: 46,
      avatarDmg: 5,
      avatarSpeed: 7.8,
      attackType: 'sovereign_fan',
      attackCd: 0.4,
      projSpeed: 19,
      range: 13.5,
      knockback: 5.5,
      skillCd: 3.8,
      desc: 'Invoca enjambres veloces, aplica maldiciones y domina con abanico sombrío y teletransporte en el Piso 4.',
      p1: 'Trampilla (30 EN)',
      p2: 'Enjambre (25 EN)',
      p3: 'Maldición (20 EN)'
    }
  ];

  const DIFFICULTY_PRESETS = {
    explorador: { id: 'explorador', label: 'Explorador', enemyHpMul: 0.85, enemyDmgMul: 0.85, bossHpMul: 0.78, bossDmgMul: 0.85, bonusFood: 1 },
    normal: { id: 'normal', label: 'Abisal', enemyHpMul: 1.0, enemyDmgMul: 1.0, bossHpMul: 1.0, bossDmgMul: 1.0, bonusFood: 0 },
    pesadilla: { id: 'pesadilla', label: 'Pesadilla', enemyHpMul: 1.3, enemyDmgMul: 1.25, bossHpMul: 1.45, bossDmgMul: 1.25, bonusFood: 0 },
    concilio: { id: 'concilio', label: 'Tormento', enemyHpMul: 1.65, enemyDmgMul: 1.45, bossHpMul: 1.9, bossDmgMul: 1.4, bonusFood: 0 }
  };

  const FLOORS = [
    {
      num: 1,
      name: 'Las Criptas Húmedas',
      floorCol: 0x3b4032,
      wallCol: 0x2c3029,
      trimCol: 0x736342,
      fogCol: 0x161918,
      fogDensity: 0.020,
      lightCol: 0xffd089,
      ambientSky: 0x7f8e7d,
      ambientGround: 0x211d15,
      ashCol: 0xd9c28b,
      bossName: 'El Carcelero de Hierro',
      bossHp: 68,
      bossDmg: 5,
      bossCol: 0x8a959e
    },
    {
      num: 2,
      name: 'Las Galerías Fúngicas',
      floorCol: 0x333c29,
      wallCol: 0x252c22,
      trimCol: 0x7a5436,
      fogCol: 0x131915,
      fogDensity: 0.021,
      lightCol: 0xdec87a,
      ambientSky: 0x809475,
      ambientGround: 0x1a1f16,
      ashCol: 0xc8cf82,
      bossName: 'La Matriarca de Bruma',
      bossHp: 96,
      bossDmg: 6,
      bossCol: 0x627d49
    },
    {
      num: 3,
      name: 'El Osario Profundo',
      floorCol: 0x453b2c,
      wallCol: 0x302922,
      trimCol: 0x8c6d42,
      fogCol: 0x171310,
      fogDensity: 0.021,
      lightCol: 0xebb878,
      ambientSky: 0x918371,
      ambientGround: 0x241a13,
      ashCol: 0xd6ba8c,
      bossName: 'El Inquisidor Hueco',
      bossHp: 130,
      bossDmg: 7,
      bossCol: 0x7a585e
    },
    {
      num: 4,
      name: 'El Santuario de Ceniza',
      floorCol: 0x3d281f,
      wallCol: 0x291a15,
      trimCol: 0x9e592d,
      fogCol: 0x170f0c,
      fogDensity: 0.017,
      lightCol: 0xff9847,
      ambientSky: 0xb0805d,
      ambientGround: 0x2c140d,
      ashCol: 0xe6a15c,
      bossName: 'El Devorador de Ceniza',
      bossHp: 175,
      bossDmg: 8,
      bossCol: 0xa64123
    }
  ];

  const BIOME_SUBTHEMES = {
    1: [
      { name: 'Las Criptas Húmedas', floorCol: 0x3b4032, wallCol: 0x2c3029, trimCol: 0x736342, fogCol: 0x161918, lightCol: 0xffd089 },
      { name: 'El Bastión Musgoso', floorCol: 0x363d34, wallCol: 0x262c28, trimCol: 0x6a6345, fogCol: 0x141918, lightCol: 0xe8cb8e },
      { name: 'Riscos de Bronce y Hierro', floorCol: 0x42392e, wallCol: 0x2e2822, trimCol: 0x7d623b, fogCol: 0x181410, lightCol: 0xffbd70 }
    ],
    2: [
      { name: 'Las Galerías Fúngicas', floorCol: 0x333c29, wallCol: 0x252c22, trimCol: 0x7a5436, fogCol: 0x131915, lightCol: 0xdec87a },
      { name: 'La Cañada Brumosa', floorCol: 0x2e3730, wallCol: 0x222925, trimCol: 0x785c3d, fogCol: 0x121817, lightCol: 0xcfd17d }
    ],
    3: [
      { name: 'El Osario Profundo', floorCol: 0x453b2c, wallCol: 0x302922, trimCol: 0x8c6d42, fogCol: 0x171310, lightCol: 0xebb878 },
      { name: 'Termópilas de Ceniza', floorCol: 0x4a3926, wallCol: 0x33271d, trimCol: 0x99703b, fogCol: 0x19130d, lightCol: 0xf2b56b }
    ],
    4: [
      { name: 'El Santuario de Ceniza', floorCol: 0x3d281f, wallCol: 0x291a15, trimCol: 0x9e592d, fogCol: 0x170f0c, lightCol: 0xff9847 },
      { name: 'La Forja del Abismo', floorCol: 0x38221b, wallCol: 0x261713, trimCol: 0xa8602c, fogCol: 0x180e0a, lightCol: 0xff8533 }
    ]
  };

  const ENEMY_ARCHETYPES = {
    stalker: { id: 'stalker', name: 'Acechador', hpMul: 1.0, dmgMul: 1.0, speed: 3.5, scale: 0.92, minFloor: 1 },
    swarm: { id: 'swarm', name: 'Enjambre', hpMul: 0.52, dmgMul: 0.72, speed: 5.0, scale: 0.72, minFloor: 1 },
    acolyte: { id: 'acolyte', name: 'Acólito Umbral', hpMul: 0.78, dmgMul: 1.0, speed: 3.2, scale: 0.9, minFloor: 1, ranged: true },
    brute: { id: 'brute', name: 'Verdugo Pesado', hpMul: 1.65, dmgMul: 1.35, speed: 2.55, scale: 1.18, minFloor: 1 },
    pyre: { id: 'pyre', name: 'Portador Volátil', hpMul: 0.72, dmgMul: 1.4, speed: 4.35, scale: 0.88, minFloor: 2 },
    zombie: { id: 'zombie', name: 'Zombi Putrefacto', hpMul: 1.15, dmgMul: 0.95, speed: 2.35, scale: 0.94, minFloor: 1, eventOnly: true },
    vampire: { id: 'vampire', name: 'Vampiro Carmesí', hpMul: 1.18, dmgMul: 1.15, speed: 4.35, scale: 0.98, minFloor: 1, eventOnly: true },
    werewolf: { id: 'werewolf', name: 'Hombre Lobo Abisal', hpMul: 1.45, dmgMul: 1.28, speed: 4.8, scale: 1.14, minFloor: 1, eventOnly: true },
    goblin: { id: 'goblin', name: 'Goblin Saqueador', hpMul: 0.72, dmgMul: 0.85, speed: 5.15, scale: 0.74, minFloor: 1, eventOnly: true }
  };

  const ENEMY_AFFIXES = {
    sanguinario: { id: 'sanguinario', prefix: 'Sanguinario', color: 0xef4444, hpMul: 1.25, dmgMul: 1.15, speedMul: 1.15, scaleMul: 1.08 },
    colosal: { id: 'colosal', prefix: 'Colosal', color: 0x38bdf8, hpMul: 1.7, dmgMul: 1.2, speedMul: 0.9, scaleMul: 1.22 },
    frenetico: { id: 'frenetico', prefix: 'Frenético', color: 0xfbbf24, hpMul: 1.15, dmgMul: 1.1, speedMul: 1.35, scaleMul: 1.05 },
    toxico: { id: 'toxico', prefix: 'Venenoso', color: 0x10b981, hpMul: 1.3, dmgMul: 1.1, speedMul: 1.05, scaleMul: 1.1 },
    igneo: { id: 'igneo', prefix: 'Ígneo', color: 0xf97316, hpMul: 1.3, dmgMul: 1.2, speedMul: 1.1, scaleMul: 1.12 },
    salvaje: { id: 'salvaje', prefix: 'Salvaje', color: 0xdc2626, hpMul: 1.25, dmgMul: 1.15, speedMul: 1.1, scaleMul: 1.1 },
    regenerador: { id: 'regenerador', prefix: 'Regenerador', color: 0x22c55e, hpMul: 1.35, dmgMul: 1.05, speedMul: 1.0, scaleMul: 1.1 },
    debilitador: { id: 'debilitador', prefix: 'Debilitador', color: 0x8b5cf6, hpMul: 1.2, dmgMul: 1.1, speedMul: 1.05, scaleMul: 1.06 },
    putrefacto: { id: 'putrefacto', prefix: 'Putrefacto', color: 0x65a30d, hpMul: 1.25, dmgMul: 1.05, speedMul: 0.95, scaleMul: 1.08 },
    esquivo: { id: 'esquivo', prefix: 'Esquivo', color: 0x38bdf8, hpMul: 1.1, dmgMul: 1.1, speedMul: 1.25, scaleMul: 1.02 },
    antimagia: { id: 'antimagia', prefix: 'Antimagia', color: 0x6366f1, hpMul: 1.3, dmgMul: 1.1, speedMul: 1.0, scaleMul: 1.1, magicProtected: true }
  };

  const BOSS_EPITHETS = [
    { label: 'el Implacable', hpMul: 1.12, dmgMul: 1.0, speedMul: 1.0 },
    { label: 'Forjado en Sangre', hpMul: 1.0, dmgMul: 1.15, speedMul: 1.0 },
    { label: 'el Voraz', hpMul: 1.05, dmgMul: 1.0, speedMul: 1.15 },
    { label: 'del Velo Roto', hpMul: 1.08, dmgMul: 1.08, speedMul: 1.05 }
  ];

  const PUZZLE_RUNES = [
    { id: 'esmeralda', name: 'Esmeralda', color: 0x10b981, hex: '#34d399', clue: 'el fulgor esmeralda del bosque' },
    { id: 'carmesi', name: 'Carmesí', color: 0xef4444, hex: '#f87171', clue: 'la brasa carmesí de la sangre' },
    { id: 'zafiro', name: 'Zafiro', color: 0x38bdf8, hex: '#7dd3fc', clue: 'el hielo zafiro del abismo' }
  ];

  const DUNGEON_EVENTS = {
    zombie_horde: {
      id: 'zombie_horde',
      kind: 'combat',
      title: '¡Marea de Zombis!',
      subtitle: 'Cadáveres putrefactos emergen de la cripta en oleadas.',
      color: 0x84cc16,
      hexCol: '#a3e635'
    },
    night_hunt: {
      id: 'night_hunt',
      kind: 'combat',
      title: '¡Cacería Nocturna!',
      subtitle: 'Vampiros y hombres lobo acechan en el altar de sangre.',
      color: 0xe11d48,
      hexCol: '#fb7185'
    },
    goblin_ambush: {
      id: 'goblin_ambush',
      kind: 'combat',
      title: '¡Incursión de Goblins!',
      subtitle: 'Una banda de goblins saqueadores busca tu oro y equipo.',
      color: 0xfacc15,
      hexCol: '#fde047'
    },
    arcane_rift: {
      id: 'arcane_rift',
      kind: 'combat',
      title: '¡Brecha Mágica!',
      subtitle: 'Un cristal inestable invoca bestias arcanas; purifica la sala.',
      color: 0xa855f7,
      hexCol: '#c084fc'
    },
    puzzle_runes: {
      id: 'puzzle_runes',
      kind: 'puzzle',
      title: 'Verja Sellada por Runas',
      subtitle: 'Tres pedestales antiguos aguardan una secuencia secreta.',
      color: 0x38bdf8,
      hexCol: '#7dd3fc'
    },
    puzzle_plates: {
      id: 'puzzle_plates',
      kind: 'puzzle',
      title: 'Cámara de Resonancia',
      subtitle: 'Tres altares fríos descansan en silencio frente a la verja.',
      color: 0xf97316,
      hexCol: '#fb923c'
    }
  };

  function rollRunEventPlan(runSeedInt) {
    const rng = createRNG(((runSeedInt >>> 0) ^ 0x5bd1e995) >>> 0);
    const combatPool = ['zombie_horde', 'night_hunt', 'goblin_ambush', 'arcane_rift'];
    const puzzlePool = ['puzzle_runes', 'puzzle_plates'];
    const shuffle = (arr) => {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = rng.int(0, i);
        const tmp = arr[i];
        arr[i] = arr[j];
        arr[j] = tmp;
      }
    };
    shuffle(combatPool);
    shuffle(puzzlePool);

    // 0 means no quiet floor; 1, 2, or 3 means that floor has 0 events ("no tiene que ser en todos los pisos")
    const quietFloor = rng.pick([2, 3, 2, 3, 1, 0]);
    const plan = { 1: [], 2: [], 3: [] };
    for (let f = 1; f <= 3; f++) {
      if (f === quietFloor) {
        plan[f] = [];
        continue;
      }
      const mode = rng.int(0, 2);
      if (mode === 0) {
        if (combatPool.length > 0) plan[f].push(combatPool.pop());
      } else if (mode === 1) {
        if (puzzlePool.length > 0) plan[f].push(puzzlePool.pop());
        else if (combatPool.length > 0) plan[f].push(combatPool.pop());
      } else {
        if (combatPool.length > 0) plan[f].push(combatPool.pop());
        if (puzzlePool.length > 0) plan[f].push(puzzlePool.pop());
      }
    }
    return plan;
  }

  function hashSeed(str) {
    const s = String(str || 'ABM-101').trim().toUpperCase();
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function randomSeedCode() {
    const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    let a = '';
    for (let i = 0; i < 3; i++) a += letters[Math.floor(Math.random() * letters.length)];
    const num = 100 + Math.floor(Math.random() * 899);
    return `${a}-${num}`;
  }

  function createRNG(seedInt) {
    let a = (seedInt >>> 0) || 123456789;
    const next = () => {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    return {
      next,
      range: (min, max) => min + next() * (max - min),
      int: (min, max) => Math.floor(min + next() * (max - min + 1)),
      pick: (arr) => arr[Math.floor(next() * arr.length)]
    };
  }

  const POTION_DEFS = {
    curacion: { name: 'Curación', color: 'text-red-300 border-red-500/50', hex: 0xef4444, desc: '+6 Vida y corta sangrado' },
    purificacion: { name: 'Agua Bendita', color: 'text-emerald-300 border-emerald-500/50', hex: 0x34d399, desc: 'Cura Veneno, Maldición y Ceguera' },
    percepcion: { name: 'Percepción', color: 'text-sky-300 border-sky-500/50', hex: 0x38bdf8, desc: 'Éxito en Prueba [◎], cura Ceguera y revela mapa' },
    fuego: { name: 'Fuego', color: 'text-orange-300 border-orange-500/50', hex: 0xf97316, desc: 'Inflige 7 de daño ígneo en área' },
    escarcha: { name: 'Escarcha', color: 'text-cyan-300 border-cyan-500/50', hex: 0x22d3ee, desc: 'Congela enemigos cercanos (3.6s)' },
    veneno: { name: 'Veneno', color: 'text-lime-300 border-lime-500/50', hex: 0x84cc16, desc: 'Aplica 4 de daño por turno (x3)' }
  };

  const RARITY_COLORS = {
    'Común': 0xcbd5e1,
    'Raro': 0x38bdf8,
    'Épico': 0xc084fc,
    'Legendario': 0xfbbf24
  };

  const LOOT_TABLE = [
    // Armas (slot: 'weapon')
    { id: 'hachuela_dentada', name: 'Hachuela Dentada', slot: 'weapon', silhouette: 'axe', reach: 2.35, rarity: 'Común', minFloor: 1, bonusDmg: 1, bonusArmor: 0, bonusHp: 0, bleedChance: 0.22, critChance: 0.04, visualColor: 0xdc2626 },
    { id: 'filo_ceniza', name: 'Filo de Ceniza', slot: 'weapon', silhouette: 'saber', reach: 2.65, rarity: 'Raro', minFloor: 1, bonusDmg: 2, bonusArmor: 0, bonusHp: 0, bleedChance: 0.18, critChance: 0.05, visualColor: 0xf97316 },
    { id: 'daga_cripta', name: 'Colmillo de Cripta', slot: 'weapon', silhouette: 'dagger', reach: 1.95, rarity: 'Raro', minFloor: 1, bonusDmg: 2, bonusArmor: 0, bonusHp: 0, bleedChance: 0.20, critChance: 0.10, visualColor: 0x38bdf8 },
    { id: 'hoja_sanguinaria', name: 'Hoja Sanguinaria', slot: 'weapon', silhouette: 'bloodblade', reach: 2.8, rarity: 'Épico', minFloor: 2, bonusDmg: 3, bonusArmor: 0, bonusHp: 0, bleedChance: 0.35, critChance: 0.08, visualColor: 0xef4444 },
    { id: 'báculo_umbral', name: 'Báculo del Umbral', slot: 'weapon', silhouette: 'staff', reach: 2.85, rarity: 'Épico', minFloor: 2, bonusDmg: 3, bonusArmor: 0, bonusHp: 0, bleedChance: 0.08, critChance: 0.12, visualColor: 0xa855f7 },
    { id: 'espadon_devorador', name: 'Espadón del Devorador', slot: 'weapon', silhouette: 'greatsword', reach: 3.3, rarity: 'Legendario', minFloor: 3, bonusDmg: 4, bonusArmor: 0, bonusHp: 0, bleedChance: 0.30, critChance: 0.12, visualColor: 0xfbbf24 },
    { id: 'cota_remendada', name: 'Cota de Hierro Negro', slot: 'armor', silhouette: 'mail', rarity: 'Común', minFloor: 1, bonusDmg: 0, bonusArmor: 1, bonusHp: 2, bleedChance: 0, critChance: 0, visualColor: 0x94a3b8 },
    { id: 'coraza_hierro', name: 'Coraza del Carcelero', slot: 'armor', silhouette: 'plate', rarity: 'Raro', minFloor: 1, bonusDmg: 0, bonusArmor: 2, bonusHp: 2, bleedChance: 0, critChance: 0, visualColor: 0x38bdf8 },
    { id: 'manto_esporas', name: 'Armadura de Esporas Vivas', slot: 'armor', silhouette: 'cloak', rarity: 'Épico', minFloor: 2, bonusDmg: 0, bonusArmor: 2, bonusHp: 4, bleedChance: 0, critChance: 0.04, visualColor: 0x10b981 },
    { id: 'egida_obsidiana', name: 'Égida de Obsidiana', slot: 'armor', silhouette: 'aegis', rarity: 'Legendario', minFloor: 3, bonusDmg: 1, bonusArmor: 3, bonusHp: 5, bleedChance: 0, critChance: 0, visualColor: 0xf59e0b },
    { id: 'colmillo_carmesi', name: 'Cáliz Carmesí', slot: 'relic', silhouette: 'chalice', rarity: 'Raro', minFloor: 1, bonusDmg: 1, bonusArmor: 0, bonusHp: 1, bleedChance: 0.22, critChance: 0.05, visualColor: 0xf43f5e },
    { id: 'amuleto_bruma', name: 'Amuleto de Bruma', slot: 'relic', silhouette: 'amulet', rarity: 'Épico', minFloor: 2, bonusDmg: 1, bonusArmor: 1, bonusHp: 2, bleedChance: 0.10, critChance: 0.10, visualColor: 0x2dd4bf },
    { id: 'sello_soberano', name: 'Sello del Soberano', slot: 'relic', silhouette: 'signet', rarity: 'Legendario', minFloor: 3, bonusDmg: 3, bonusArmor: 2, bonusHp: 3, bleedChance: 0.15, critChance: 0.15, visualColor: 0xeab308 },
    { id: 'anillo_brasa', name: 'Anillo de Brasa', slot: 'amulet', silhouette: 'anillo', rarity: 'Común', minFloor: 1, bonusDmg: 1, bonusArmor: 0, bonusHp: 0, bleedChance: 0.08, critChance: 0, visualColor: 0xf97316 },
    { id: 'colmillo_hueco', name: 'Colmillo Hueco', slot: 'amulet', silhouette: 'colmillo', rarity: 'Raro', minFloor: 1, bonusDmg: 0, bonusArmor: 1, bonusHp: 1, bleedChance: 0.12, critChance: 0.04, visualColor: 0xf43f5e },
    { id: 'ojo_polvo', name: 'Ojo de Polvo', slot: 'amulet', silhouette: 'ojo', rarity: 'Raro', minFloor: 1, bonusDmg: 1, bonusArmor: 0, bonusHp: 0, bleedChance: 0, critChance: 0.08, visualColor: 0x38bdf8 },
    { id: 'cuenta_savia', name: 'Cuenta de Savia', slot: 'amulet', silhouette: 'cuenta', rarity: 'Común', minFloor: 1, bonusDmg: 0, bonusArmor: 0, bonusHp: 3, bleedChance: 0, critChance: 0, visualColor: 0x22c55e },
    { id: 'carbon_vivo', name: 'Carbón Vivo', slot: 'amulet', silhouette: 'carbon', rarity: 'Épico', minFloor: 2, bonusDmg: 2, bonusArmor: 0, bonusHp: 0, bleedChance: 0.1, critChance: 0.04, visualColor: 0xea580c },
    { id: 'lagrima_fosa', name: 'Lágrima de la Fosa', slot: 'amulet', silhouette: 'lagrima', rarity: 'Épico', minFloor: 2, bonusDmg: 0, bonusArmor: 2, bonusHp: 2, bleedChance: 0, critChance: 0, visualColor: 0x22d3ee },
    { id: 'nudo_umbral', name: 'Nudo del Umbral', slot: 'amulet', silhouette: 'nudo', rarity: 'Raro', minFloor: 2, bonusDmg: 1, bonusArmor: 1, bonusHp: 0, bleedChance: 0, critChance: 0.05, visualColor: 0xfacc15 },
    { id: 'garra_hollin', name: 'Garra de Hollín', slot: 'amulet', silhouette: 'garra', rarity: 'Legendario', minFloor: 3, bonusDmg: 2, bonusArmor: 1, bonusHp: 2, bleedChance: 0.1, critChance: 0.08, visualColor: 0x78716c }
  ];

  const CHRONICLES = [
    {
      title: 'Fuente de Sangre Fría',
      desc: 'Una pila de basalto negro destila un líquido tibio con aroma a hierro. Sus runas prometen vigor inmediato a un precio incierto.',
      choices: [
        {
          label: 'Beber profundamente (+5 Vida, riesgo de Maldición)',
          hint: 'Aplica Maldición (-1 daño) pero salva de la muerte.',
          effect: (g, api) => {
            api.healPlayer(5);
            g.status.curse = true;
            api.logMsg('Bebes de la fuente: +5 Vida, pero sufres Maldición.');
          }
        },
        {
          label: 'Llenar un frasco (Poción aleatoria)',
          hint: 'Seguro si tienes espacio en el cinturón.',
          effect: (g, api) => {
            api.givePotion(Math.random() < 0.5 ? 'curacion' : 'purificacion');
          }
        },
        {
          label: 'Seguir adelante (+2 XP)',
          hint: 'Opción segura sin penalización.',
          safe: true,
          effect: (g, api) => {
            api.gainXP(2);
            api.logMsg('Ignoras la tentación y avanzas con cautela (+2 XP).');
          }
        }
      ]
    },
    {
      title: 'El Cartógrafo Caído',
      desc: 'Junto a un pilar yace un expedicionario con su mochila intacta y un pergamino manchado de hollín.',
      choices: [
        {
          label: 'Estudiar su mapa (Revela trampillas y minimapa)',
          hint: 'Marca todas las trampillas del piso actual.',
          effect: (g, api) => {
            g.revealTraps = true;
            api.updateTrapVisuals();
            api.logMsg('El mapa revela todas las trampillas ocultas del piso.');
          }
        },
        {
          label: 'Registrar sus alforjas (+4 Oro, +1 Ración, riesgo de daño)',
          hint: '45% de activar una trampa de dardo (-2 Vida).',
          effect: (g, api) => {
            g.gold += 4;
            g.food += 1;
            if (Math.random() < 0.45) {
              api.damageHero(2, 'Trampa de alforja');
            } else {
              api.logMsg('Consigues +4 Oro y +1 Ración sin activar trampas.');
            }
          }
        },
        {
          label: 'Honrar sus restos (-1 Ración, +1 Armadura permanente)',
          hint: 'Excelente inversión defensiva.',
          safe: true,
          effect: (g, api) => {
            if (g.food > 0) {
              g.food -= 1;
              g.armor += 1;
              api.logMsg('Recibes una bendición silenciosa (+1 Armadura).');
            } else {
              api.logMsg('No tienes raciones; sigues tu camino.');
            }
          }
        }
      ]
    },
    {
      title: 'Códice Encadenado',
      desc: 'Un grimorio metálico flota sobre un pedestal. Sus páginas vibran ofreciendo poder a cambio de vitalidad.',
      choices: [
        {
          label: 'Pacto de Ceniza (-2 Vida, +5 XP y equipo raro)',
          hint: 'Otorga un objeto inmediato para tu mochila.',
          effect: (g, api) => {
            api.damageHero(2, 'Pacto');
            api.gainXP(5);
            api.grantRandomGear();
          }
        },
        {
          label: 'Arrancar una página (+1 Poción de Percepción)',
          hint: 'Sin daño, útil contra trampillas.',
          safe: true,
          effect: (g, api) => {
            api.givePotion('percepcion');
          }
        },
        {
          label: 'Destruir el sello (+3 Oro)',
          hint: 'Seguro y directo.',
          effect: (g, api) => {
            g.gold += 3;
            api.logMsg('El sello se quiebra en monedas antiguas (+3 Oro).');
          }
        }
      ]
    },
    {
      title: 'El Mercader de Sombras',
      desc: 'Una figura encapuchada extiende su manto junto a una linterna mortecina. Acepta oro de expedición.',
      choices: [
        {
          label: 'Comprar suministros (-3 Oro: +2 Raciones y +4 Vida)',
          hint: 'Ideal antes de bajar al siguiente piso.',
          effect: (g, api) => {
            if (g.gold >= 3) {
              g.gold -= 3;
              g.food += 2;
              api.healPlayer(4);
              api.logMsg('Compras provisiones frescas (+2 Raciones, +4 Vida).');
            } else {
              api.logMsg('No tienes suficiente oro (requiere 3).');
            }
          }
        },
        {
          label: 'Comprar arma forjada (-5 Oro: Equipo nuevo)',
          hint: 'Mejora tu daño o armadura de inmediato.',
          effect: (g, api) => {
            if (g.gold >= 5) {
              g.gold -= 5;
              api.grantRandomGear();
            } else {
              api.logMsg('No tienes suficiente oro (requiere 5).');
            }
          }
        },
        {
          label: 'Marcharse sin comprar',
          hint: 'Conserva tu oro.',
          safe: true,
          effect: (g, api) => {
            api.logMsg('El mercader desaparece entre las sombras.');
          }
        }
      ]
    }
  ];

  const LORE = {
    storageKey: 'abismo_ceniza_codice_v1',
    ecosPerFloor: 2
  };

  const TORMENT = {
    steps: 7,
    ghostHp: 11,
    ghostHpPerStep: 3,
    ghostDmg: 2,
    ghostDmgPerStep: 1,
    partyHp: 0.4,
    pricePerStep: 1,
    healCutEvery: 2,
    trapPerTwoSteps: 1,
    doubleNegFrom: 5,
    bossHp: [32, 46, 62, 84],
    bossDmg: [3, 4, 5, 6]
  };

  const PETS = [
    { id: 'polilla', name: 'Polilla de Ceniza', color: 0xfde68a, passive: 'reveal', active: 'destello', activeName: 'Destello', activeDesc: 'Muestra las trampillas de este piso.', blurb: 'Se posa en las grietas y las delata.' },
    { id: 'larva', name: 'Larva del Umbral', color: 0x84cc16, passive: 'ward', active: 'caparazon', activeName: 'Caparazón', activeDesc: 'Te cubre un instante.', blurb: 'Amortigua el primer golpe de cada piso.' },
    { id: 'brasa', name: 'Brasa Domada', color: 0xf97316, passive: 'thorn', active: 'chispa', activeName: 'Chispa', activeDesc: 'Quema a quien esté cerca.', blurb: 'Devuelve un poco de fuego a quien te hiere.' }
  ];

  const ROOM_KINDS = [
    { id: 'trampa_hollin', name: 'Trampa de Hollín', prop: 'pit', color: 0x78716c, weight: 8, minFloor: 1, encounter: false, blurb: 'El suelo se abre en un punto negro. Puedes rodearlo o saltarlo.', choices: [
      { label: 'Rodear con cuidado', hint: 'Tirada. Alto: pasas. Bajo: rasguño o pérdida.', roll: true, outcomes: [
        { min: 5, text: 'Pasas sin pisar el hollín.', fx: [{ kind: 'xp', n: 1 }] },
        { min: 3, text: 'El borde te raspa.', fx: [{ kind: 'dmg', n: 2 }, { kind: 'trap' }] },
        { min: 1, text: 'Se te cae algo del cinto.', fx: [{ kind: 'lose' }, { kind: 'trap' }] }
      ]},
      { label: 'Saltar el hueco', hint: 'Más corto y más brusco.', roll: true, outcomes: [
        { min: 4, text: 'Caes del otro lado.', fx: [{ kind: 'xp', n: 2 }] },
        { min: 1, text: 'El hueco te muerde.', fx: [{ kind: 'dmg', n: 4 }, { kind: 'trap' }] }
      ]}
    ]},
    { id: 'arca_quieta', name: 'Arca Quieta', prop: 'chest', color: 0xfbbf24, weight: 6, minFloor: 1, cleanNote: true, blurb: 'Un arca que no ha sido forzada. Rinde más si este piso sigue en calma.', choices: [
      { label: 'Abrir el arca', hint: 'Oro y un objeto. Mejor si no hubo pelea ni trampa.', roll: false, fx: [{ kind: 'clean_loot' }] }
    ]},
    { id: 'saqueo', name: 'Saqueo de Ceniza', prop: 'crates', color: 0xfacc15, weight: 7, minFloor: 1, encounter: true, blurb: 'Alguien vació esta sala y aún ronda. Puedes pagar, pelear o escabullirte.', choices: [
      { label: 'Pagar el paso', hint: 'Cuesta oro. Si no alcanza, te empujan.', roll: false, fx: [{ kind: 'toll', n: 3 }] },
      { label: 'Enfrentarlos', hint: 'Salen saqueadores. En grupo grande, uno más.', roll: false, fx: [{ kind: 'spawn', arch: 'goblin', n: 2 }] },
      { label: 'Escabullirse', hint: 'Tirada. Fallo: te ven.', roll: true, outcomes: [
        { min: 5, text: 'Sales con un puñado de monedas.', fx: [{ kind: 'gold', n: 3 }] },
        { min: 1, text: 'Te descubren.', fx: [{ kind: 'spawn', arch: 'goblin', n: 1 }, { kind: 'dmg', n: 2 }] }
      ]}
    ]},
    { id: 'nido_eco', name: 'Nido de Ecos', prop: 'shards', color: 0x5eead4, weight: 6, minFloor: 1, encounter: true, blurb: 'Voces sin cuerpo. Se quedan si las despiertas.', choices: [
      { label: 'Hablar bajo', hint: 'Tirada. Alto: un eco te guía.', roll: true, outcomes: [
        { min: 5, text: 'El eco te enseña las trampas.', fx: [{ kind: 'reveal' }, { kind: 'xp', n: 2 }] },
        { min: 1, text: 'El nido responde con dientes.', fx: [{ kind: 'spawn', arch: 'acolyte', n: 1 }] }
      ]},
      { label: 'Romper el nido', hint: 'Pelea segura, botín posible.', roll: false, fx: [{ kind: 'spawn', arch: 'acolyte', n: 2 }, { kind: 'gold', n: 2 }] }
    ]},
    { id: 'acecho', name: 'Acecho del Umbral', prop: 'posts', color: 0x94a3b8, weight: 5, minFloor: 1, encounter: true, blurb: 'Postes y cuerda. Alguien caza en este tramo.', choices: [
      { label: 'Seguir el rastro', hint: 'Tirada. Alto: encuentras su bolsa.', roll: true, outcomes: [
        { min: 4, text: 'La bolsa queda atrás.', fx: [{ kind: 'gold', n: 4 }, { kind: 'food', n: 1 }] },
        { min: 1, text: 'El cazador vuelve.', fx: [{ kind: 'spawn', arch: 'stalker', n: 1 }] }
      ]},
      { label: 'Esperar y pelear', hint: 'Un acechador, ya.', roll: false, fx: [{ kind: 'spawn', arch: 'stalker', n: 1 }] }
    ]},
    { id: 'dintel_guarda', name: 'Dintel con Guardia', prop: 'barricade', color: 0xe2e8f0, weight: 5, minFloor: 2, encounter: true, blurb: 'Una barricada. La guardia duerme a medias.', choices: [
      { label: 'Pasar agachado', hint: 'Tirada. Fallo: se despiertan.', roll: true, outcomes: [
        { min: 5, text: 'Cruzas y te llevas una ración.', fx: [{ kind: 'food', n: 1 }] },
        { min: 1, text: 'La guardia se levanta.', fx: [{ kind: 'spawn', arch: 'brute', n: 1 }] }
      ]},
      { label: 'Derribar el dintel', hint: 'Pelea y paso franco.', roll: false, fx: [{ kind: 'spawn', arch: 'brute', n: 1 }, { kind: 'xp', n: 2 }] }
    ]},
    { id: 'almena', name: 'Almena Rota', prop: 'pillar', color: 0xf97316, weight: 5, minFloor: 2, encounter: true, blurb: 'Desde un pilar caen astillas como dardos.', choices: [
      { label: 'Cubrirte', hint: 'Tirada. Alto: recoges los dardos.', roll: true, outcomes: [
        { min: 4, text: 'Sales entero y con filo de sobra.', fx: [{ kind: 'dmgstat', n: 1 }] },
        { min: 1, text: 'Un dardo te alcanza.', fx: [{ kind: 'dmg', n: 3 }, { kind: 'trap' }] }
      ]},
      { label: 'Subir al pilar', hint: 'El tirador baja a pelear.', roll: false, fx: [{ kind: 'spawn', arch: 'stalker', n: 1 }, { kind: 'gold', n: 2 }] }
    ]},
    { id: 'puesto_hollin', name: 'Puesto de Hollín', prop: 'stall', color: 0xfacc15, weight: 5, minFloor: 1, rest: true, blurb: 'Un tenderete que aún cobra. El precio no baja con la compañía.', choices: [
      { label: 'Comprar un objeto (4 oro)', hint: 'Si te falta oro, no hay trato.', roll: false, fx: [{ kind: 'buy', n: 4 }] },
      { label: 'Vender una ración (2 oro)', hint: 'Solo si te sobra comida.', roll: false, fx: [{ kind: 'sell_food', n: 2 }] }
    ]},
    { id: 'yunque_negro', name: 'Yunque Negro', prop: 'anvil', color: 0x64748b, weight: 4, minFloor: 1, blurb: 'Un yunque frío. Por oro, afila o remacha.', choices: [
      { label: 'Afilar el arma (5 oro)', hint: '+1 daño permanente en el arma, o en tu mano si vas desnudo.', roll: false, fx: [{ kind: 'upgrade', slot: 'weapon', n: 5 }] },
      { label: 'Remachar la coraza (5 oro)', hint: '+1 armadura.', roll: false, fx: [{ kind: 'upgrade', slot: 'armor', n: 5 }] }
    ]},
    { id: 'horno_bajo', name: 'Horno Bajo', prop: 'furnace', color: 0xea580c, weight: 4, minFloor: 2, blurb: 'La boca del horno sigue viva. Puedes templar o llevarte una brasa.', choices: [
      { label: 'Templar (3 oro)', hint: '+1 daño.', roll: false, fx: [{ kind: 'upgrade', slot: 'weapon', n: 3 }] },
      { label: 'Llevarte una brasa', hint: 'Una mascota de fuego te sigue.', roll: false, fx: [{ kind: 'pet', id: 'brasa' }] }
    ]},
    { id: 'armeria_muda', name: 'Armería Muda', prop: 'rack', color: 0x38bdf8, weight: 4, minFloor: 2, blurb: 'Los soportes siguen llenos, pero crujen.', choices: [
      { label: 'Tomar un arma', hint: 'Tirada. Bajo: el soporte se cae encima.', roll: true, outcomes: [
        { min: 3, text: 'Un arma queda libre.', fx: [{ kind: 'item', slot: 'weapon' }] },
        { min: 1, text: 'El estante cede.', fx: [{ kind: 'dmg', n: 3 }, { kind: 'trap' }, { kind: 'item', slot: 'weapon' }] }
      ]}
    ]},
    { id: 'caja_filos', name: 'Caja de Filos', prop: 'cache', color: 0xfbbf24, weight: 4, minFloor: 1, blurb: 'Una caja clavada. Oro o acero, no los dos con calma.', choices: [
      { label: 'Llevarte el oro', hint: 'Seguro y menor.', roll: false, fx: [{ kind: 'gold', n: 4 }] },
      { label: 'Llevarte el filo', hint: 'Tirada. Fallo: te cortas y aún así hay arma.', roll: true, outcomes: [
        { min: 4, text: 'El filo sale limpio.', fx: [{ kind: 'item', slot: 'weapon' }] },
        { min: 1, text: 'Te cortas al sacarlo.', fx: [{ kind: 'dmg', n: 2 }, { kind: 'item', slot: 'weapon' }] }
      ]}
    ]},
    { id: 'hoguera_baja', name: 'Hoguera Baja', prop: 'fire', color: 0xf97316, weight: 6, minFloor: 1, rest: true, blurb: 'Brasas bajas. Elige qué recuperas. No se puede todo.', choices: [
      { label: 'Calentar la herida', hint: 'Recuperas vida.', roll: false, fx: [{ kind: 'heal', n: 4 }] },
      { label: 'Asar una ración', hint: 'Comida.', roll: false, fx: [{ kind: 'food', n: 2 }] },
      { label: 'Contar lo visto', hint: 'Experiencia.', roll: false, fx: [{ kind: 'xp', n: 3 }] }
    ]},
    { id: 'pila_vaho', name: 'Pila de Vaho', prop: 'basin', color: 0x38bdf8, weight: 4, minFloor: 1, rest: true, blurb: 'Agua que huele a ceniza mojada.', choices: [
      { label: 'Beber', hint: 'Cura y quita un mal.', roll: false, fx: [{ kind: 'heal', n: 3 }, { kind: 'cleanse' }] },
      { label: 'Llenar el odre', hint: 'Una ración, sin cura.', roll: false, fx: [{ kind: 'food', n: 1 }] }
    ]},
    { id: 'hornacina', name: 'Hornacina Hueca', prop: 'pedestal', color: 0xfde68a, weight: 4, minFloor: 1, rest: true, blurb: 'Un nicho pide una ofrenda pequeña.', choices: [
      { label: 'Dejar 2 de oro', hint: 'Bendice la coraza.', roll: false, fx: [{ kind: 'offer', n: 2 }, { kind: 'armor', n: 1 }] },
      { label: 'Rezar sin dejar nada', hint: 'Tirada. A veces basta.', roll: true, outcomes: [
        { min: 6, text: 'La hornacina responde igual.', fx: [{ kind: 'armor', n: 1 }] },
        { min: 1, text: 'Solo hay silencio.', fx: [{ kind: 'xp', n: 1 }] }
      ]}
    ]},
    { id: 'nave_rota', name: 'Nave Rota', prop: 'columns', color: 0xa855f7, weight: 3, minFloor: 2, rest: true, blurb: 'Dos columnas de un culto viejo. El techo no inspira confianza.', choices: [
      { label: 'Arrodillarte', hint: 'Cura o maldice, según la tirada.', roll: true, outcomes: [
        { min: 4, text: 'Una paz breve.', fx: [{ kind: 'heal', n: 5 }] },
        { min: 1, text: 'El culto no perdona.', fx: [{ kind: 'curse' }, { kind: 'dmg', n: 2 }] }
      ]},
      { label: 'Apuntalar y seguir', hint: 'Sin riesgo, sin premio grande.', roll: false, fx: [{ kind: 'xp', n: 1 }] }
    ]},
    { id: 'archivo', name: 'Archivo de Ceniza', prop: 'shelves', color: 0xe2e8f0, weight: 4, minFloor: 1, blurb: 'Estantes que sueltan polvo. Leer duele un poco y enseña.', choices: [
      { label: 'Leer un tomo', hint: 'Tirada. Alto: experiencia. Bajo: maldición leve.', roll: true, outcomes: [
        { min: 4, text: 'Entiendes un mapa de grietas.', fx: [{ kind: 'xp', n: 4 }, { kind: 'reveal' }] },
        { min: 1, text: 'La tinta te mancha.', fx: [{ kind: 'curse' }, { kind: 'xp', n: 1 }] }
      ]}
    ]},
    { id: 'mesa_savia', name: 'Mesa de Savia', prop: 'flasks', color: 0x34d399, weight: 4, minFloor: 1, blurb: 'Frascos aún tibios. Puedes mezclar si dejas una ración.', choices: [
      { label: 'Mezclar una poción', hint: 'Cuesta 1 ración.', roll: false, fx: [{ kind: 'brew' }] },
      { label: 'Beber el resto', hint: 'Cura poca cosa.', roll: false, fx: [{ kind: 'heal', n: 2 }] }
    ]},
    { id: 'pasillo_ciego', name: 'Pasillo Ciego', prop: 'arch', color: 0x94a3b8, weight: 5, minFloor: 1, blurb: 'Un arco que no promete salida. Puedes forzar o dar media vuelta.', choices: [
      { label: 'Forzar el paso', hint: 'Tirada. Alto: atajo de experiencia. Bajo: golpe.', roll: true, outcomes: [
        { min: 4, text: 'El pasillo te escupe más adelante en espíritu.', fx: [{ kind: 'xp', n: 3 }, { kind: 'gold', n: 2 }] },
        { min: 1, text: 'Te das contra la piedra.', fx: [{ kind: 'dmg', n: 2 }, { kind: 'trap' }] }
      ]},
      { label: 'Volver', hint: 'Nada ocurre.', roll: false, fx: [] }
    ]},
    { id: 'grieta_umbral', name: 'Grieta del Umbral', prop: 'crack', color: 0xa855f7, weight: 4, minFloor: 2, blurb: 'Una raja luminosa. Cruzarla enseña el piso o te traga un poco.', choices: [
      { label: 'Meter la mano', hint: 'Revela trampas o te quema.', roll: true, outcomes: [
        { min: 4, text: 'Ves las trampillas.', fx: [{ kind: 'reveal' }] },
        { min: 1, text: 'La grieta muerde.', fx: [{ kind: 'dmg', n: 3 }, { kind: 'trap' }] }
      ]},
      { label: 'Saltarla', hint: 'Seguro.', roll: false, fx: [{ kind: 'xp', n: 1 }] }
    ]},
    { id: 'puente_hueso', name: 'Puente de Hueso', prop: 'planks', color: 0xe7e5e4, weight: 4, minFloor: 2, blurb: 'Tablas sobre un vacío. El otro lado guarda algo.', choices: [
      { label: 'Cruzar despacio', hint: 'Tirada.', roll: true, outcomes: [
        { min: 4, text: 'Llegas y hay oro en la otra orilla.', fx: [{ kind: 'gold', n: 5 }] },
        { min: 1, text: 'Una tabla cede.', fx: [{ kind: 'dmg', n: 4 }, { kind: 'trap' }] }
      ]}
    ]},
    { id: 'fosa_abierta', name: 'Fosa Abierta', prop: 'fosa', color: 0x44403c, weight: 4, minFloor: 1, blurb: 'Un pozo sin tapa. Bajar es una apuesta.', choices: [
      { label: 'Bajar un tramo', hint: 'Tirada. Alto: botín. Bajo: caída.', roll: true, outcomes: [
        { min: 5, text: 'Hay un nicho con oro y cura.', fx: [{ kind: 'gold', n: 4 }, { kind: 'heal', n: 2 }] },
        { min: 1, text: 'Resbalas.', fx: [{ kind: 'dmg', n: 4 }, { kind: 'trap' }] }
      ]},
      { label: 'Rodear la fosa', hint: 'Sin premio.', roll: false, fx: [{ kind: 'xp', n: 1 }] }
    ]},
    { id: 'sarcofago', name: 'Sarcófago de Vaho', prop: 'coffin', color: 0x818cf8, weight: 4, minFloor: 1, blurb: 'Una caja larga. Lo de dentro no siempre quiere salir en paz.', choices: [
      { label: 'Abrirlo', hint: 'Tirada. Botín o maldición y guardián.', roll: true, outcomes: [
        { min: 5, text: 'Reliquia quieta.', fx: [{ kind: 'item', slot: 'relic' }, { kind: 'gold', n: 2 }] },
        { min: 1, text: 'Se levanta lo que había dentro.', fx: [{ kind: 'curse' }, { kind: 'spawn', arch: 'zombie', n: 1 }] }
      ]}
    ]},
    { id: 'relicario', name: 'Relicario Maldito', prop: 'orb', color: 0xc084fc, weight: 3, minFloor: 2, blurb: 'Una piedra flota. Tocarle cobra un mal y deja poder.', choices: [
      { label: 'Tomarlo', hint: 'Maldición y un objeto fuerte.', roll: false, fx: [{ kind: 'curse' }, { kind: 'item', slot: 'amulet' }, { kind: 'dmgstat', n: 1 }] },
      { label: 'Dejarlo', hint: 'Experiencia por reconocer el mal.', roll: false, fx: [{ kind: 'xp', n: 2 }] }
    ]},
    { id: 'ermitano', name: 'Ermitaño del Dintel', prop: 'hood', color: 0xd6d3d1, weight: 4, minFloor: 1, blurb: 'Una figura encapuchada ofrece compañía pequeña, no un mapa.', choices: [
      { label: 'Aceptar la polilla', hint: 'Te sigue y delata trampas.', roll: false, fx: [{ kind: 'pet', id: 'polilla' }] },
      { label: 'Pedir comida', hint: 'Una ración, si le dejas 1 de oro.', roll: false, fx: [{ kind: 'offer', n: 1 }, { kind: 'food', n: 2 }] },
      { label: 'Ignorarlo', hint: 'Sigue sentado.', roll: false, fx: [] }
    ]},
    { id: 'celda_muda', name: 'Celda de los Mudos', prop: 'bars', color: 0x64748b, weight: 3, minFloor: 2, blurb: 'Rejas. Detrás no hay voz, hay algo que se arrastra.', choices: [
      { label: 'Abrir la celda', hint: 'Sale una larva que te adopta, o un preso furioso.', roll: true, outcomes: [
        { min: 4, text: 'La larva se te enrosca.', fx: [{ kind: 'pet', id: 'larva' }] },
        { min: 1, text: 'Lo que había dentro embiste.', fx: [{ kind: 'spawn', arch: 'zombie', n: 1 }] }
      ]},
      { label: 'Dejar la reja', hint: 'Nada.', roll: false, fx: [{ kind: 'xp', n: 1 }] }
    ]},
    { id: 'durmiente', name: 'Durmiente de Piedra', prop: 'sleeper', color: 0x57534e, weight: 3, minFloor: 2, encounter: true, blurb: 'Un bulto enorme respira. Pasar de puntillas o despertarlo.', choices: [
      { label: 'Pasar de puntillas', hint: 'Tirada.', roll: true, outcomes: [
        { min: 4, text: 'No se mueve. Encuentras oro bajo su mano.', fx: [{ kind: 'gold', n: 4 }] },
        { min: 1, text: 'Abre un ojo.', fx: [{ kind: 'spawn', arch: 'brute', n: 1 }] }
      ]},
      { label: 'Despertarlo', hint: 'Pelea grande.', roll: false, fx: [{ kind: 'spawn', arch: 'brute', n: 1 }, { kind: 'xp', n: 3 }] }
    ]},
    { id: 'reloj_fosa', name: 'Reloj de la Fosa', prop: 'clock', color: 0xfde68a, weight: 3, minFloor: 2, blurb: 'Un aro con una aguja. Pararlo o dejar que marque.', choices: [
      { label: 'Parar la aguja', hint: 'Tirada. Alto: calma. Bajo: alerta.', roll: true, outcomes: [
        { min: 4, text: 'El piso se aquieta.', fx: [{ kind: 'heal', n: 2 }, { kind: 'xp', n: 2 }] },
        { min: 1, text: 'La campana llama.', fx: [{ kind: 'alert', n: 2 }] }
      ]},
      { label: 'Dejar que suene', hint: 'Experiencia, y alguien acude.', roll: false, fx: [{ kind: 'xp', n: 2 }, { kind: 'alert', n: 1 }] }
    ]},
    { id: 'atalaya', name: 'Atalaya de Alarma', prop: 'tower', color: 0xef4444, weight: 3, minFloor: 2, encounter: true, blurb: 'Una torre delgada. Si la dejas, el piso se entera de ti.', choices: [
      { label: 'Apagar la alarma', hint: 'Tirada. Fallo: suena y viene gente.', roll: true, outcomes: [
        { min: 5, text: 'La apagas a tiempo.', fx: [{ kind: 'xp', n: 3 }] },
        { min: 1, text: 'Suena.', fx: [{ kind: 'alert', n: 2 }, { kind: 'spawn', arch: 'stalker', n: 1 }] }
      ]},
      { label: 'Derribarla', hint: 'Ruido seguro y pelea.', roll: false, fx: [{ kind: 'spawn', arch: 'stalker', n: 2 }, { kind: 'alert', n: 1 }] }
    ]},
    { id: 'nube_polilla', name: 'Nube de Polillas', prop: 'moths', color: 0xfef08a, weight: 4, minFloor: 1, blurb: 'Una nube clara. Si te quedas quieto, una se te pega.', choices: [
      { label: 'Quedarte quieto', hint: 'Una polilla te adopta.', roll: false, fx: [{ kind: 'pet', id: 'polilla' }] },
      { label: 'Espantarlas', hint: 'Tirada. A veces dejan polvo de oro.', roll: true, outcomes: [
        { min: 4, text: 'Cae un polvo brillante.', fx: [{ kind: 'gold', n: 3 }] },
        { min: 1, text: 'Te ciegan un momento y nada más.', fx: [{ kind: 'xp', n: 1 }] }
      ]}
    ]},
    { id: 'plaga_larva', name: 'Plaga de Larvas', prop: 'puddle', color: 0x65a30d, weight: 4, minFloor: 1, encounter: true, blurb: 'El suelo se mueve. Puedes aplastar o llevarte una.', choices: [
      { label: 'Aplastar el nido', hint: 'Varias larvas se enfadan.', roll: false, fx: [{ kind: 'spawn', arch: 'swarm', n: 3 }, { kind: 'gold', n: 2 }] },
      { label: 'Llevarte una', hint: 'Te sigue y amortigua golpes.', roll: false, fx: [{ kind: 'pet', id: 'larva' }, { kind: 'dmg', n: 1 }] }
    ]}
  ];

  window.Abismo.Config = {
    STASH_KEY: 'abismo_ceniza_stash_v1',
    QUALITY_KEY: 'abismo_ceniza_quality_v1',
    QUALITY_PRESETS,
    PHYSICS,
    DEATH,
    COMBAT,
    DICE,
    diceCountForLevel,
    tierIndex,
    MAP,
    CLASS,
    LORE,
    TORMENT,
    SHAPE,
    AVATARS,
    SCROLLS,
    BOSS_POOL,
    ELITE_TABLES,
    PETS,
    ROOM_KINDS,
    HERO_CLASSES,
    OVERLORDS,
    DIFFICULTY_PRESETS,
    FLOORS,
    BIOME_SUBTHEMES,
    ENEMY_ARCHETYPES,
    ENEMY_AFFIXES,
    BOSS_EPITHETS,
    PUZZLE_RUNES,
    DUNGEON_EVENTS,
    rollRunEventPlan,
    hashSeed,
    randomSeedCode,
    createRNG,
    POTION_DEFS,
    RARITY_COLORS,
    LOOT_TABLE,
    CHRONICLES
  };
})();
