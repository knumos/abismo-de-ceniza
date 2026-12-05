(function () {
  'use strict';
  window.Abismo = window.Abismo || {};

  // ==================== MINI ROGUE GEOMETRIC CARD ART ENGINE ====================
  // Captures Gabriel Gendron's faceted dark-fantasy card art: charcoal/plum/olive
  // backdrops, circular spotlight halos, crisp layered polygons and wax-seal motifs.

  const SEALS = {
    crimson: { bg: '#8f2d34', border: '#c9a25a', glyph: '☠' },
    gold: { bg: '#b99136', border: '#f4e6c1', glyph: '✦' },
    forest: { bg: '#3a6b4c', border: '#c9a25a', glyph: '❦' },
    plum: { bg: '#5c3d6e', border: '#c9a25a', glyph: '☽' },
    steel: { bg: '#47647a', border: '#d4c8b4', glyph: '⚔' },
    umber: { bg: '#6e4e35', border: '#c9a25a', glyph: '❖' }
  };

  function getSealInfo(kind, id) {
    if (kind === 'boss' || kind === 'tormentor') return SEALS.crimson;
    if (kind === 'patron') return SEALS.plum;
    if (kind === 'overlord') return SEALS.plum;
    if (kind === 'room') {
      if (id === 'chest' || id === 'merchant') return SEALS.gold;
      if (id === 'shrine') return SEALS.forest;
      if (id === 'tomb') return SEALS.plum;
      if (id === 'campfire') return SEALS.umber;
      return SEALS.crimson;
    }
    const map = {
      cenizero: SEALS.steel,
      rastreacriptas: SEALS.forest,
      tejedor: SEALS.plum,
      boticaria: SEALS.forest,
      pielcambiante: SEALS.forest,
      bestia_ceniza: SEALS.umber,
      vigia: SEALS.umber,
      centinela: SEALS.steel,
      cantor: SEALS.plum,
      sin_maestro: SEALS.crimson
    };
    return map[id] || SEALS.steel;
  }

  function frameSvg(bg, halo, inner) {
    return `<svg viewBox="0 0 180 120" class="w-full h-full block" xmlns="http://www.w3.org/2000/svg">
      <rect width="180" height="120" fill="${bg}"/>
      <ellipse cx="90" cy="64" rx="54" ry="48" fill="${halo}" opacity="0.28"/>
      <ellipse cx="90" cy="64" rx="34" ry="30" fill="${halo}" opacity="0.22"/>
      ${inner}
    </svg>`;
  }

  const HERO_ART = {
    cenizero: () => frameSvg('#282529', '#738fa8', `
      <polygon points="48,120 64,62 116,62 132,120" fill="#3a4554"/>
      <polygon points="62,120 72,66 108,66 118,120" fill="#2c3e55"/>
      <rect x="85" y="66" width="10" height="54" fill="#d8cfbe"/>
      <rect x="74" y="80" width="32" height="9" fill="#d8cfbe"/>
      <polygon points="72,22 108,22 112,56 90,64 68,56" fill="#9aa5b4"/>
      <polygon points="90,22 108,22 112,56 90,64" fill="#7c8796"/>
      <rect x="75" y="34" width="30" height="5" fill="#18171a"/>
      <rect x="87" y="34" width="6" height="22" fill="#18171a"/>
      <polygon points="86,12 94,12 92,22 88,22" fill="#b99136"/>
      <polygon points="134,26 140,26 142,88 132,88" fill="#c7d0db"/>
      <rect x="126" y="86" width="22" height="5" fill="#b99136"/>
      <polygon points="44,72 68,68 68,108 56,118 44,108" fill="#4f6075" stroke="#c9a25a" stroke-width="2"/>
    `),
    rastreacriptas: () => frameSvg('#252926', '#4a7a5c', `
      <polygon points="52,120 68,62 112,62 128,120" fill="#2e4035"/>
      <polygon points="70,18 110,18 116,58 64,58" fill="#3b5e46"/>
      <polygon points="76,26 104,26 106,52 74,52" fill="#1c1f1d"/>
      <polygon points="74,40 106,40 104,58 76,58" fill="#52463d"/>
      <circle cx="82" cy="36" r="2.6" fill="#f3e9d2"/>
      <circle cx="98" cy="36" r="2.6" fill="#f3e9d2"/>
      <polygon points="62,64 118,64 110,84 70,84" fill="#4f4135"/>
      <polygon points="42,50 66,86 58,92 36,54" fill="#bcc5cf"/>
      <polygon points="138,50 114,86 122,92 144,54" fill="#bcc5cf"/>
      <circle cx="62" cy="90" r="4" fill="#b99136"/>
      <circle cx="118" cy="90" r="4" fill="#b99136"/>
    `),
    tejedor: () => frameSvg('#26222c', '#745694', `
      <polygon points="50,120 68,60 112,60 130,120" fill="#47335e"/>
      <polygon points="70,60 110,60 98,120 82,120" fill="#634580"/>
      <polygon points="60,42 120,42 90,8" fill="#5c3f7a"/>
      <ellipse cx="90" cy="42" rx="34" ry="7" fill="#3d2952"/>
      <polygon points="74,38 106,38 102,58 78,58" fill="#1d1824"/>
      <circle cx="84" cy="46" r="2.4" fill="#f8eed6"/>
      <circle cx="96" cy="46" r="2.4" fill="#f8eed6"/>
      <polygon points="74,54 106,54 90,84" fill="#e5ddd0"/>
      <rect x="44" y="34" width="5" height="86" fill="#594333"/>
      <polygon points="46.5,18 56,28 46.5,38 37,28" fill="#c9a25a"/>
      <circle cx="136" cy="64" r="11" fill="#9c72c9" opacity="0.85"/>
      <circle cx="136" cy="64" r="15" fill="none" stroke="#e5d7b8" stroke-width="1.5"/>
    `),
    boticaria: () => frameSvg('#252925', '#61825e', `
      <polygon points="52,120 68,62 112,62 128,120" fill="#332c29"/>
      <polygon points="70,62 110,62 90,108" fill="#4f433b"/>
      <polygon points="54,42 126,42 90,14" fill="#2c2624"/>
      <ellipse cx="90" cy="42" rx="38" ry="6" fill="#1e1a19"/>
      <polygon points="74,34 106,34 108,58 90,64 72,58" fill="#ebe3d5"/>
      <polygon points="90,46 124,56 90,58" fill="#dbd1bf"/>
      <circle cx="83" cy="44" r="4.5" fill="#4f8f5b" stroke="#b99136" stroke-width="1.5"/>
      <circle cx="99" cy="44" r="4.5" fill="#4f8f5b" stroke="#b99136" stroke-width="1.5"/>
      <polygon points="42,74 58,74 62,96 38,96" fill="#68b073"/>
      <rect x="46" y="66" width="8" height="8" fill="#b99136"/>
      <polygon points="122,78 138,78 142,98 118,98" fill="#a83b3b"/>
    `),
    pielcambiante: () => frameSvg('#242b23', '#678c52', `
      <polygon points="48,120 64,60 116,60 132,120" fill="#3b4d35"/>
      <polygon points="62,62 118,62 106,82 74,82" fill="#5b7a47"/>
      <polygon points="68,26 112,26 116,58 64,58" fill="#455c3c"/>
      <polygon points="74,32 106,32 104,54 76,54" fill="#26211d"/>
      <circle cx="83" cy="43" r="2.6" fill="#d9ebb0"/>
      <circle cx="97" cy="43" r="2.6" fill="#d9ebb0"/>
      <polygon points="72,28 52,10 62,32" fill="#d4c4a1"/>
      <polygon points="108,28 128,10 118,32" fill="#d4c4a1"/>
      <rect x="132" y="24" width="5" height="96" fill="#634934"/>
      <circle cx="134.5" cy="24" r="8" fill="#7aa65a"/>
    `),
    bestia_ceniza: () => frameSvg('#364538', '#89ad76', `
      <polygon points="42,120 56,56 124,56 138,120" fill="#7d5336"/>
      <polygon points="60,24 120,24 126,64 54,64" fill="#916240"/>
      <circle cx="64" cy="24" r="10" fill="#7d5336"/>
      <circle cx="116" cy="24" r="10" fill="#7d5336"/>
      <polygon points="74,40 106,40 110,64 70,64" fill="#c79e72"/>
      <polygon points="82,42 98,42 90,50" fill="#211a16"/>
      <polygon points="80,54 100,54 96,62 84,62" fill="#4a1d1d"/>
      <polygon points="82,54 86,58 90,54 94,58 98,54" fill="#efe7d6"/>
      <path d="M62 30 H76 V42 H68 V36" fill="none" stroke="#9be082" stroke-width="2.5"/>
      <path d="M118 30 H104 V42 H112 V36" fill="none" stroke="#9be082" stroke-width="2.5"/>
      <polygon points="46,72 62,64 62,88 46,92" fill="none" stroke="#9be082" stroke-width="2.2"/>
      <polygon points="134,72 118,64 118,88 134,92" fill="none" stroke="#9be082" stroke-width="2.2"/>
      <line x1="72" y1="68" x2="108" y2="96" stroke="#c9a25a" stroke-width="2.5"/>
    `),
    vigia: () => frameSvg('#2a2825', '#96876f', `
      <polygon points="52,120 68,62 112,62 128,120" fill="#4d443b"/>
      <polygon points="66,24 114,24 118,56 62,56" fill="#6b5e50"/>
      <polygon points="74,34 106,34 106,54 74,54" fill="#231f1d"/>
      <rect x="74" y="44" width="32" height="10" fill="#3a332d"/>
      <circle cx="83" cy="40" r="2.4" fill="#f3e9d2"/>
      <circle cx="99" cy="40" r="4.5" fill="#d1a64b"/>
      <path d="M126,20 Q148,58 126,96" fill="none" stroke="#8c6946" stroke-width="4.5"/>
      <line x1="126" y1="20" x2="126" y2="96" stroke="#d8cfbe" stroke-width="1.5"/>
      <line x1="108" y1="58" x2="148" y2="58" stroke="#f0d999" stroke-width="2"/>
    `),
    centinela: () => frameSvg('#292623', '#a68754', `
      <polygon points="46,120 64,62 116,62 134,120" fill="#5e5245"/>
      <rect x="68" y="22" width="44" height="36" rx="4" fill="#8f98a3"/>
      <rect x="74" y="34" width="32" height="6" fill="#1a181a"/>
      <polygon points="86,8 94,8 96,22 84,22" fill="#c99c42"/>
      <rect x="130" y="36" width="6" height="82" fill="#4d3d30"/>
      <rect x="116" y="24" width="34" height="20" fill="#7c8794" stroke="#c9a25a" stroke-width="1.5"/>
      <polygon points="42,66 68,66 68,112 55,120 42,112" fill="#596370" stroke="#c9a25a" stroke-width="2"/>
    `),
    cantor: () => frameSvg('#27232c', '#8c7da3', `
      <polygon points="50,120 66,62 114,62 130,120" fill="#2c2833"/>
      <rect x="74" y="68" width="32" height="5" fill="#e5ddd0"/>
      <rect x="78" y="80" width="24" height="5" fill="#e5ddd0"/>
      <rect x="82" y="92" width="16" height="5" fill="#e5ddd0"/>
      <polygon points="68,16 112,16 122,60 58,60" fill="#dfd7c8"/>
      <polygon points="76,28 104,28 102,52 78,52" fill="#1b1821"/>
      <circle cx="84" cy="39" r="3" fill="#e5ddd0"/>
      <circle cx="96" cy="39" r="3" fill="#e5ddd0"/>
      <polygon points="42,74 58,74 62,92 38,92" fill="#b99136"/>
      <rect x="130" y="30" width="4" height="86" fill="#d8cfbe"/>
    `),
    sin_maestro: () => frameSvg('#242222', '#826b5c', `
      <polygon points="52,120 68,62 112,62 128,120" fill="#3b3633"/>
      <polygon points="68,62 112,62 106,96 74,96" fill="#52463d"/>
      <polygon points="72,22 108,22 110,56 70,56" fill="#1a191b"/>
      <circle cx="82" cy="39" r="3" fill="#f3e9d2"/>
      <circle cx="98" cy="39" r="3" fill="#f3e9d2"/>
      <ellipse cx="90" cy="60" rx="20" ry="5" fill="none" stroke="#858e99" stroke-width="3"/>
      <polygon points="128,36 142,42 132,88 124,86" fill="#9ea7b3"/>
    `)
  };

  const BOSS_AND_TORMENTOR_ART = {
    alcaide: () => frameSvg('#282524', '#8f7d69', `
      <polygon points="44,120 62,56 118,56 136,120" fill="#464d57"/>
      <rect x="66" y="18" width="48" height="40" fill="#6f7a87"/>
      <rect x="74" y="24" width="4" height="30" fill="#18171a"/>
      <rect x="88" y="24" width="4" height="30" fill="#18171a"/>
      <rect x="102" y="24" width="4" height="30" fill="#18171a"/>
      <circle cx="81" cy="38" r="2.8" fill="#ff994a"/>
      <circle cx="97" cy="38" r="2.8" fill="#ff994a"/>
      <rect x="128" y="22" width="28" height="22" fill="#858f9c"/>
      <rect x="139" y="44" width="6" height="72" fill="#3a2f28"/>
    `),
    madre_telas: () => frameSvg('#242029', '#7d5a8f', `
      <line x1="90" y1="0" x2="90" y2="34" stroke="#cfc6d6" stroke-width="1.5"/>
      <polygon points="62,48 40,30 30,72" fill="none" stroke="#18151c" stroke-width="4"/>
      <polygon points="62,56 34,54 24,96" fill="none" stroke="#18151c" stroke-width="4"/>
      <polygon points="118,48 140,30 150,72" fill="none" stroke="#18151c" stroke-width="4"/>
      <polygon points="118,56 146,54 156,96" fill="none" stroke="#18151c" stroke-width="4"/>
      <ellipse cx="90" cy="44" rx="26" ry="22" fill="#2a2233"/>
      <circle cx="90" cy="68" r="15" fill="#1f1926"/>
      <circle cx="83" cy="67" r="2.5" fill="#e65353"/>
      <circle cx="97" cy="67" r="2.5" fill="#e65353"/>
      <circle cx="88" cy="61" r="1.8" fill="#e65353"/>
      <circle cx="92" cy="61" r="1.8" fill="#e65353"/>
      <polygon points="78,52 90,42 102,52" fill="#b99136"/>
    `),
    restos_caido: () => frameSvg('#2a2222', '#a85a4a', `
      <polygon points="44,120 62,56 118,56 136,120" fill="#5e2424"/>
      <polygon points="72,22 108,22 110,56 70,56" fill="#8d96a1"/>
      <polygon points="72,24 54,10 66,28" fill="#dfd5c3"/>
      <polygon points="108,24 126,10 114,28" fill="#dfd5c3"/>
      <circle cx="83" cy="39" r="3" fill="#ff734a"/>
      <circle cx="97" cy="39" r="3" fill="#ff734a"/>
      <rect x="40" y="34" width="100" height="5" fill="#c7d0db"/>
    `),
    voz_fosa: () => frameSvg('#241f29', '#734f8c', `
      <polygon points="48,120 64,58 116,58 132,120" fill="#4f295e"/>
      <polygon points="74,40 106,40 90,10" fill="#c99c42"/>
      <polygon points="76,40 104,40 100,58 80,58" fill="#e5ddd0"/>
      <circle cx="85" cy="47" r="2.3" fill="#18171a"/>
      <circle cx="95" cy="47" r="2.3" fill="#18171a"/>
      <circle cx="136" cy="52" r="14" fill="none" stroke="#e5c86b" stroke-width="2"/>
    `),
    horno: () => frameSvg('#2b1e1b', '#ba6832', `
      <polygon points="48,120 66,56 114,56 132,120" fill="#472821"/>
      <circle cx="90" cy="40" r="18" fill="#211816"/>
      <polygon points="74,28 58,8 78,24" fill="#d97736"/>
      <polygon points="106,28 122,8 102,24" fill="#d97736"/>
      <circle cx="83" cy="39" r="3" fill="#ffbe55"/>
      <circle cx="97" cy="39" r="3" fill="#ffbe55"/>
    `),
    ghost: () => frameSvg('#262b2b', '#869c99', `
      <path d="M64,120 L70,40 Q90,14 110,40 L116,120 L102,110 L90,120 L78,110 Z" fill="#9fb0ad" opacity="0.82"/>
      <circle cx="83" cy="44" r="3" fill="#1a1d1d"/>
      <circle cx="97" cy="44" r="3" fill="#1a1d1d"/>
      <line x1="46" y1="30" x2="62" y2="96" stroke="#d5e0de" stroke-width="3"/>
      <line x1="134" y1="30" x2="118" y2="96" stroke="#d5e0de" stroke-width="3"/>
    `),
    // 4 Tormentors faithful to card_12.jpg
    cobrador: () => frameSvg('#272526', '#696266', `
      <polygon points="44,120 62,58 118,58 136,120" fill="#2c2b30"/>
      <polygon points="62,48 118,48 106,74 74,74" fill="#7d2228" stroke="#c9a25a" stroke-width="1.5"/>
      <polygon points="78,22 102,22 104,52 90,62 76,52" fill="#e8e3d9"/>
      <polygon points="78,22 83,10 90,18 97,10 102,22" fill="#c99c42"/>
      <circle cx="84" cy="36" r="3.2" fill="#19181a"/>
      <circle cx="96" cy="36" r="3.2" fill="#19181a"/>
    `),
    sed: () => frameSvg('#25272c', '#576175', `
      <polygon points="36,120 56,56 124,56 144,120" fill="#1c2230"/>
      <polygon points="40,120 62,62 118,62 140,120" fill="#2f3b54" stroke="#b99136" stroke-width="1.5"/>
      <circle cx="58" cy="84" r="2.8" fill="#f0ebe1"/>
      <circle cx="52" cy="98" r="2.8" fill="#f0ebe1"/>
      <circle cx="64" cy="108" r="2.8" fill="#f0ebe1"/>
      <circle cx="122" cy="84" r="2.8" fill="#f0ebe1"/>
      <circle cx="128" cy="98" r="2.8" fill="#f0ebe1"/>
      <circle cx="116" cy="108" r="2.8" fill="#f0ebe1"/>
      <ellipse cx="90" cy="40" rx="14" ry="18" fill="#141317"/>
      <polygon points="78,26 68,6 84,22" fill="#4f4852"/>
      <polygon points="102,26 112,6 96,22" fill="#4f4852"/>
      <circle cx="85" cy="39" r="2.2" fill="#ffffff"/>
      <circle cx="95" cy="39" r="2.2" fill="#ffffff"/>
    `),
    techo: () => frameSvg('#252229', '#61546b', `
      <polygon points="48,120 64,54 116,54 132,120" fill="#2a2430"/>
      <polygon points="62,24 118,24 108,58 72,58" fill="#3f273d"/>
      <ellipse cx="86" cy="42" rx="10" ry="14" fill="#e6dfd3"/>
      <ellipse cx="101" cy="48" rx="9" ry="12" fill="#f2ede2"/>
      <circle cx="83" cy="39" r="2" fill="#1a171c"/>
      <circle cx="98" cy="45" r="2" fill="#1a171c"/>
      <path d="M36,78 L32,38 M42,76 L42,32 M48,76 L52,36 M54,80 L60,48" stroke="#e6dfd3" stroke-width="3" stroke-linecap="round"/>
      <circle cx="44" cy="70" r="3" fill="#7d2228"/>
    `),
    tos: () => frameSvg('#242921', '#5a6e4b', `
      <ellipse cx="90" cy="74" rx="46" ry="38" fill="#5e6e48"/>
      <ellipse cx="90" cy="36" rx="16" ry="18" fill="#76875c"/>
      <circle cx="84" cy="33" r="2.2" fill="#1a1f16"/>
      <circle cx="96" cy="33" r="2.2" fill="#1a1f16"/>
      <ellipse cx="90" cy="86" rx="26" ry="14" fill="#291b18"/>
      <polygon points="68,82 74,90 80,82 86,90 92,82 98,90 104,82 110,90" fill="#e5ddd0"/>
      <circle cx="90" cy="60" r="6" fill="#e5ddd0"/>
      <rect x="42" y="42" width="4" height="74" fill="#3a3329"/>
      <circle cx="44" cy="38" r="8" fill="#e5ddd0"/>
    `)
  };

  const ROOM_ART = {
    chest: () => frameSvg('#292623', '#a68942', `
      <rect x="52" y="54" width="76" height="44" fill="#6b4e2e" stroke="#b99136" stroke-width="2"/>
      <rect x="50" y="40" width="80" height="18" fill="#8a6536" stroke="#c9a25a" stroke-width="2"/>
      <circle cx="76" cy="52" r="5" fill="#e6c453"/>
      <circle cx="90" cy="50" r="6" fill="#f0d571"/>
      <circle cx="104" cy="52" r="5" fill="#e6c453"/>
      <rect x="84" y="64" width="12" height="14" fill="#d4b157"/>
    `),
    shrine: () => frameSvg('#26282a', '#7c9684', `
      <path d="M54,116 L54,44 Q90,10 126,44 L126,116 Z" fill="#3c4045"/>
      <rect x="64" y="88" width="52" height="28" fill="#5a6066"/>
      <polygon points="80,54 100,54 94,70 86,70" fill="#d4b157"/>
      <rect x="88" y="70" width="4" height="12" fill="#d4b157"/>
      <circle cx="72" cy="84" r="5" fill="#e5ddd0"/>
      <circle cx="108" cy="84" r="5" fill="#e5ddd0"/>
    `),
    tomb: () => frameSvg('#252229', '#786e8a', `
      <path d="M58,116 L58,42 Q90,12 122,42 L122,116 Z" fill="#2e2a36"/>
      <rect x="64" y="74" width="52" height="40" fill="#575261"/>
      <rect x="86" y="44" width="8" height="28" fill="#8b8399"/>
      <rect x="78" y="50" width="24" height="6" fill="#8b8399"/>
    `),
    campfire: () => frameSvg('#2b221e', '#c97b38', `
      <polygon points="62,92 118,92 108,104 72,104" fill="#5e432c"/>
      <polygon points="90,34 112,88 68,88" fill="#d96b2b"/>
      <polygon points="90,50 102,88 78,88" fill="#f0b64d"/>
      <line x1="48" y1="36" x2="72" y2="96" stroke="#b8c2cc" stroke-width="4"/>
    `),
    merchant: () => frameSvg('#272422', '#8f7d59', `
      <polygon points="64,36 116,36 126,90 54,90" fill="#3d352e"/>
      <polygon points="74,24 106,24 110,56 70,56" fill="#594a3b"/>
      <rect x="44" y="88" width="92" height="28" fill="#6b5239"/>
      <circle cx="122" cy="78" r="7" fill="#d99a45"/>
    `),
    trap: () => frameSvg('#2a2324', '#8c4444', `
      <line x1="68" y1="0" x2="54" y2="76" stroke="#6b5642" stroke-width="5"/>
      <line x1="112" y1="0" x2="126" y2="76" stroke="#6b5642" stroke-width="5"/>
      <polygon points="36,68 72,84 52,96" fill="#9ea7b3"/>
      <polygon points="144,68 108,84 128,96" fill="#9ea7b3"/>
      <polygon points="72,116 78,94 84,116 90,92 96,116 102,94 108,116" fill="#8f2d34"/>
    `),
    chronicle: () => frameSvg('#262328', '#8c7552', `
      <rect x="48" y="42" width="84" height="54" rx="4" fill="#3b2f28" stroke="#b99136" stroke-width="2"/>
      <polygon points="54,48 88,52 88,92 54,88" fill="#e5ddd0"/>
      <polygon points="126,48 92,52 92,92 126,88" fill="#d6cbb8"/>
      <circle cx="90" cy="34" r="11" fill="none" stroke="#e0b958" stroke-width="2"/>
      <polygon points="90,26 96,40 84,40" fill="#e0b958"/>
    `)
  };

  const PATRON_ART = {
    madre_hollin: () => BOSS_AND_TORMENTOR_ART.ghost(),
    ojo_fosa: () => frameSvg('#25272c', '#7a8a9e', `
      <path d="M40,60 Q90,24 140,60 Q90,96 40,60 Z" fill="#e5ddd0"/>
      <circle cx="90" cy="60" r="16" fill="#47647a"/>
      <circle cx="90" cy="60" r="7" fill="#17161a"/>
    `),
    lector_brasa: () => ROOM_ART.campfire(),
    nodriza_savia: () => HERO_ART.pielcambiante(),
    guardian_dintel: () => HERO_ART.centinela(),
    coro_ceniza: () => HERO_ART.cantor()
  };

  function renderCardArt(kind, id) {
    if (kind === 'hero') {
      const fn = HERO_ART[id] || HERO_ART.cenizero;
      return fn();
    }
    if (kind === 'overlord') {
      return id === 'tejedora' ? BOSS_AND_TORMENTOR_ART.voz_fosa() : BOSS_AND_TORMENTOR_ART.alcaide();
    }
    if (kind === 'patron') {
      const fn = PATRON_ART[id] || HERO_ART.tejedor;
      return fn();
    }
    if (kind === 'tormentor') {
      const fn = BOSS_AND_TORMENTOR_ART[id] || BOSS_AND_TORMENTOR_ART.cobrador;
      return fn();
    }
    if (kind === 'boss') {
      const fn = BOSS_AND_TORMENTOR_ART[id] || BOSS_AND_TORMENTOR_ART.alcaide;
      return fn();
    }
    if (kind === 'room') {
      const fn = ROOM_ART[id] || ROOM_ART.chronicle;
      return fn();
    }
    return ROOM_ART.chronicle();
  }

  function pickEncounterArt(kicker, title) {
    const txt = ((kicker || '') + ' ' + (title || '')).toLowerCase();
    let kind = 'room';
    let id = 'chronicle';
    if (txt.includes('cobrador')) { kind = 'tormentor'; id = 'cobrador'; }
    else if (txt.includes('sed que no baja')) { kind = 'tormentor'; id = 'sed'; }
    else if (txt.includes('techo')) { kind = 'tormentor'; id = 'techo'; }
    else if (txt.includes('tos del pozo')) { kind = 'tormentor'; id = 'tos'; }
    else if (txt.includes('residuo')) { kind = 'boss'; id = 'ghost'; }
    else if (txt.includes('restos del caído')) { kind = 'boss'; id = 'restos_caido'; }
    else if (txt.includes('madre de telas')) { kind = 'boss'; id = 'madre_telas'; }
    else if (txt.includes('cofre') || txt.includes('tesoro') || txt.includes('botín') || txt.includes('saqueo')) { id = 'chest'; }
    else if (txt.includes('santuario') || txt.includes('altar') || txt.includes('ofrenda')) { id = 'shrine'; }
    else if (txt.includes('tumba') || txt.includes('osario') || txt.includes('cripta')) { id = 'tomb'; }
    else if (txt.includes('hoguera') || txt.includes('fogata') || txt.includes('calor')) { id = 'campfire'; }
    else if (txt.includes('mercader') || txt.includes('forja') || txt.includes('buhonero')) { id = 'merchant'; }
    else if (txt.includes('trampa') || txt.includes('fosa') || txt.includes('péndulo')) { id = 'trap'; }

    const seal = getSealInfo(kind, id);
    return { svg: renderCardArt(kind, id), seal };
  }

  window.Abismo.Art = {
    SEALS,
    getSealInfo,
    renderCardArt,
    pickEncounterArt
  };
})();
