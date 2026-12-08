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
    cenizero: () => frameSvg('#2a1f1d', '#d96b2b', `
      <polygon points="44,120 62,60 118,60 136,120" fill="#7a1c1c"/>
      <polygon points="62,120 70,64 110,64 118,120" fill="#9c6a32"/>
      <polygon points="72,64 108,64 102,102 78,102" fill="#7a4f22"/>
      <rect x="74" y="79" width="32" height="6" fill="#ff944d"/>
      <polygon points="82,11 98,11 104,24 76,24" fill="#a82020"/>
      <polygon points="86,11 94,11 96,24 84,24" fill="#f97316"/>
      <polygon points="72,22 108,22 112,56 90,64 68,56" fill="#c28b46"/>
      <polygon points="90,22 108,22 112,56 90,64" fill="#99682e"/>
      <rect x="76" y="34" width="28" height="5" fill="#18171a"/>
      <circle cx="82" cy="36.5" r="2.2" fill="#ffad5c"/>
      <circle cx="98" cy="36.5" r="2.2" fill="#ffad5c"/>
      <rect x="87" y="34" width="6" height="22" fill="#c28b46"/>
      <polygon points="134,24 141,24 143,88 132,88" fill="#e5ddd0"/>
      <polygon points="138,24 141,24 143,88 138,88" fill="#f97316"/>
      <rect x="125" y="86" width="23" height="5" fill="#c28b46"/>
      <circle cx="54" cy="92" r="22" fill="#8f2020" stroke="#c28b46" stroke-width="4"/>
      <circle cx="54" cy="92" r="6" fill="#c28b46"/>
    `),
    rastreacriptas: () => frameSvg('#1b252b', '#2889b8', `
      <polygon points="50,120 66,62 114,62 130,120" fill="#162b36"/>
      <polygon points="62,64 118,64 108,88 72,88" fill="#1e242b"/>
      <line x1="70" y1="64" x2="110" y2="96" stroke="#38bdf8" stroke-width="2"/>
      <line x1="110" y1="64" x2="70" y2="96" stroke="#38bdf8" stroke-width="2"/>
      <polygon points="70,18 90,10 110,18 116,58 64,58" fill="#1b3a4a" stroke="#38bdf8" stroke-width="1.5"/>
      <polygon points="76,26 104,26 106,52 74,52" fill="#14181c"/>
      <polygon points="74,40 106,40 104,58 76,58" fill="#232930"/>
      <circle cx="82" cy="36" r="2.6" fill="#7dd3fc"/>
      <circle cx="98" cy="36" r="2.6" fill="#7dd3fc"/>
      <polygon points="40,48 66,86 58,92 34,52" fill="#7dd3fc"/>
      <polygon points="140,48 114,86 122,92 146,52" fill="#7dd3fc"/>
      <circle cx="62" cy="90" r="4" fill="#38bdf8"/>
      <circle cx="118" cy="90" r="4" fill="#38bdf8"/>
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
    coloso_partes: () => frameSvg('#29221c', '#b45309', `
      <polygon points="40,120 56,56 124,56 140,120" fill="#5c4328"/>
      <rect x="64" y="64" width="52" height="50" fill="#7a5228"/>
      <polyline points="68,78 90,90 112,72" fill="none" stroke="#fde68a" stroke-width="3"/>
      <rect x="34" y="40" width="22" height="28" fill="#8c5a2b" stroke="#fde68a" stroke-width="1.5"/>
      <rect x="124" y="40" width="22" height="28" fill="#8c5a2b" stroke="#fde68a" stroke-width="1.5"/>
      <rect x="68" y="18" width="44" height="40" fill="#9c6632"/>
      <rect x="74" y="34" width="32" height="6" fill="#fef08a"/>
    `),
    enjambre_rey: () => frameSvg('#28192e', '#c026d3', `
      <polygon points="40,42 74,66 30,86" fill="#701a75" opacity="0.78"/>
      <polygon points="140,42 106,66 150,86" fill="#701a75" opacity="0.78"/>
      <polygon points="50,120 66,58 114,58 130,120" fill="#2e1336"/>
      <polygon points="74,24 106,24 108,58 72,58" fill="#4a1659"/>
      <polygon points="74,24 68,6 82,22 90,4 98,22 112,6 106,24" fill="#e879f9"/>
      <circle cx="82" cy="40" r="2.8" fill="#f5d0fe"/>
      <circle cx="98" cy="40" r="2.8" fill="#f5d0fe"/>
      <circle cx="75" cy="33" r="2" fill="#f5d0fe"/>
      <circle cx="105" cy="33" r="2" fill="#f5d0fe"/>
      <polygon points="36,34 64,88 54,94 30,38" fill="#e879f9"/>
      <polygon points="144,34 116,88 126,94 150,38" fill="#e879f9"/>
    `),
    duelo_sombra: () => frameSvg('#18202c', '#38bdf8', `
      <polygon points="52,120 68,60 112,60 128,120" fill="#0f172a"/>
      <polygon points="40,50 68,60 66,88 46,84" fill="#1e293b" stroke="#38bdf8" stroke-width="1.5"/>
      <polygon points="72,22 108,22 110,56 70,56" fill="#1e293b"/>
      <polygon points="74,24 64,6 80,22" fill="#38bdf8"/>
      <polygon points="106,24 116,6 100,22" fill="#38bdf8"/>
      <rect x="75" y="36" width="30" height="4" fill="#7dd3fc"/>
      <line x1="36" y1="30" x2="112" y2="108" stroke="#7dd3fc" stroke-width="3.5"/>
      <line x1="144" y1="30" x2="68" y2="108" stroke="#7dd3fc" stroke-width="3.5"/>
    `),
    tumba_abierta: () => frameSvg('#221f29', '#a855f7', `
      <rect x="54" y="14" width="72" height="92" fill="#4f5661" stroke="#cbd5e1" stroke-width="2"/>
      <line x1="90" y1="22" x2="90" y2="96" stroke="#a855f7" stroke-width="4"/>
      <polygon points="48,120 64,58 116,58 132,120" fill="#373c45"/>
      <circle cx="90" cy="46" r="16" fill="#e2e8f0"/>
      <polygon points="76,30 82,18 90,28 98,18 104,30" fill="#94a3b8"/>
      <circle cx="84" cy="45" r="2.8" fill="#c084fc"/>
      <circle cx="96" cy="45" r="2.8" fill="#c084fc"/>
      <rect x="34" y="64" width="24" height="52" fill="#64748b" stroke="#c084fc" stroke-width="1.5"/>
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
    else if (txt.includes('coloso')) { kind = 'boss'; id = 'coloso_partes'; }
    else if (txt.includes('rey del enjambre')) { kind = 'boss'; id = 'enjambre_rey'; }
    else if (txt.includes('duelo de sombra')) { kind = 'boss'; id = 'duelo_sombra'; }
    else if (txt.includes('tumba que camina')) { kind = 'boss'; id = 'tumba_abierta'; }
    else if (txt.includes('cofre') || txt.includes('tesoro') || txt.includes('botín') || txt.includes('saqueo')) { id = 'chest'; }
    else if (txt.includes('santuario') || txt.includes('altar') || txt.includes('ofrenda')) { id = 'shrine'; }
    else if (txt.includes('tumba') || txt.includes('osario') || txt.includes('cripta')) { id = 'tomb'; }
    else if (txt.includes('hoguera') || txt.includes('fogata') || txt.includes('calor')) { id = 'campfire'; }
    else if (txt.includes('mercader') || txt.includes('forja') || txt.includes('buhonero')) { id = 'merchant'; }
    else if (txt.includes('trampa') || txt.includes('fosa') || txt.includes('péndulo')) { id = 'trap'; }

    const seal = getSealInfo(kind, id);
    return { svg: renderCardArt(kind, id), seal };
  }

  function hexStr(num, fallback) {
    if (typeof num === 'string' && num.startsWith('#')) return num;
    if (typeof num === 'number' && !Number.isNaN(num)) {
      return '#' + (num >>> 0).toString(16).padStart(6, '0').slice(-6);
    }
    return fallback || '#cbd5e1';
  }

  const PAPER_DOLL_FIGURES = {
    cenizero: () => ({
      haloColor: '#d96b2b',
      back: `<polygon points="28,46 68,46 74,106 22,106" fill="#7f1d1d" opacity="0.92"/>`,
      body: `
        <rect x="37" y="76" width="8" height="36" rx="2" fill="#9c6a32" stroke="#1b1410" stroke-width="1"/>
        <rect x="51" y="76" width="8" height="36" rx="2" fill="#9c6a32" stroke="#1b1410" stroke-width="1"/>
        <polygon points="34,74 46,74 44,92 35,90" fill="#991b1b"/>
        <polygon points="50,74 62,74 61,90 52,92" fill="#991b1b"/>
        <polygon points="34,42 62,42 58,76 38,76" fill="#b57c3c" stroke="#2c1d11" stroke-width="1"/>
        <rect x="38" y="56" width="20" height="3.5" fill="#fb923c"/>
        <circle cx="33" cy="46" r="6.5" fill="#c28b46" stroke="#2c1d11" stroke-width="1"/>
        <circle cx="63" cy="46" r="6.5" fill="#c28b46" stroke="#2c1d11" stroke-width="1"/>
        <rect x="27" y="50" width="7" height="22" rx="2" fill="#9c6a32"/>
        <rect x="62" y="50" width="7" height="22" rx="2" fill="#9c6a32"/>
      `,
      head: `
        <polygon points="44,8 52,8 56,19 40,19" fill="#991b1b"/>
        <polygon points="46,8 50,8 52,19 44,19" fill="#ea580c"/>
        <path d="M39 20 Q48 14 57 20 L58 34 Q48 39 38 34 Z" fill="#c28b46" stroke="#2c1d11" stroke-width="1"/>
        <rect x="41" y="24" width="14" height="4" fill="#171417"/>
        <rect x="46.5" y="24" width="3" height="12" fill="#b57c3c"/>
        <circle cx="44" cy="26" r="1.5" fill="#fdba74"/>
        <circle cx="52" cy="26" r="1.5" fill="#fdba74"/>
      `,
      baseWeapon: `
        <line x1="27" y1="74" x2="15" y2="44" stroke="#e2e8f0" stroke-width="3.6" stroke-linecap="round"/>
        <line x1="27" y1="74" x2="15" y2="44" stroke="#ea580c" stroke-width="1.3"/>
        <line x1="21" y1="76" x2="31" y2="70" stroke="#c28b46" stroke-width="2.5"/>
        <line x1="27" y1="74" x2="30" y2="82" stroke="#3b2618" stroke-width="2.4"/>
      `,
      baseOffhand: `
        <circle cx="71" cy="69" r="12" fill="#8f2020" stroke="#c28b46" stroke-width="2.4"/>
        <circle cx="71" cy="69" r="3.5" fill="#c28b46"/>
      `
    }),
    rastreacriptas: () => ({
      haloColor: '#2889b8',
      back: `
        <polygon points="40,42 45,42 36,96 29,92" fill="#162b36"/>
        <polygon points="51,42 56,42 67,92 60,96" fill="#162b36"/>
        <polygon points="30,86 37,90 36,96 29,92" fill="#38bdf8"/>
        <polygon points="60,86 67,90 67,96 60,92" fill="#38bdf8"/>
      `,
      body: `
        <polygon points="40,76 47,76 45,113 39,113" fill="#1e242b"/>
        <polygon points="49,76 56,76 57,113 51,113" fill="#1e242b"/>
        <polygon points="38,44 58,44 55,77 41,77" fill="#162b36" stroke="#0f172a" stroke-width="1"/>
        <line x1="40" y1="45" x2="55" y2="72" stroke="#7aa2b8" stroke-width="1.8"/>
        <line x1="56" y1="45" x2="41" y2="72" stroke="#7aa2b8" stroke-width="1.8"/>
        <circle cx="48" cy="58" r="2.3" fill="#38bdf8"/>
        <polygon points="33,46 39,46 35,70 30,68" fill="#1e293b"/>
        <polygon points="57,46 63,46 66,68 61,70" fill="#1e293b"/>
      `,
      head: `
        <polygon points="37,24 48,10 59,24 61,39 35,39" fill="#1b3a4a" stroke="#38bdf8" stroke-width="1.2"/>
        <rect x="41" y="21" width="14" height="12" rx="3" fill="#11161c"/>
        <rect x="40" y="28" width="16" height="8" rx="2" fill="#1e242b"/>
        <circle cx="44" cy="26" r="1.6" fill="#7dd3fc"/>
        <circle cx="52" cy="26" r="1.6" fill="#7dd3fc"/>
      `,
      baseWeapon: `
        <polygon points="29,70 15,52 25,73" fill="#7dd3fc" stroke="#0284c7" stroke-width="0.8"/>
        <line x1="27" y1="71" x2="32" y2="77" stroke="#38bdf8" stroke-width="2"/>
      `,
      baseOffhand: `
        <polygon points="67,70 81,52 71,73" fill="#7dd3fc" stroke="#0284c7" stroke-width="0.8"/>
        <line x1="69" y1="71" x2="64" y2="77" stroke="#38bdf8" stroke-width="2"/>
      `
    }),
    tejedor: () => ({
      haloColor: '#745694',
      back: `<polygon points="33,44 63,44 68,84 28,84" fill="#3b1d59"/>`,
      body: `
        <polygon points="39,44 57,44 66,115 30,115" fill="#4c2473" stroke="#241736" stroke-width="1"/>
        <line x1="31" y1="112" x2="65" y2="112" stroke="#d4a642" stroke-width="1.8"/>
        <rect x="44" y="44" width="8" height="36" fill="#6b3fa0" stroke="#d4a642" stroke-width="0.8"/>
        <rect x="38" y="71" width="20" height="3.2" fill="#d4a642"/>
        <polygon points="34,47 39,48 35,76 28,74" fill="#4c2473"/>
        <polygon points="57,48 62,47 68,74 61,76" fill="#4c2473"/>
      `,
      head: `
        <ellipse cx="48" cy="18" rx="12" ry="3.5" fill="none" stroke="#fbbf24" stroke-width="1.4"/>
        <polygon points="36,24 60,24 49,7" fill="#4c2473" stroke="#d4a642" stroke-width="0.9"/>
        <ellipse cx="48" cy="24" rx="16" ry="3.6" fill="#2e1547"/>
        <rect x="41" y="25" width="14" height="10" rx="4" fill="#1d1824"/>
        <circle cx="44" cy="29" r="1.4" fill="#fef3c7"/>
        <circle cx="52" cy="29" r="1.4" fill="#fef3c7"/>
        <polygon points="41,33 55,33 48,47" fill="#e5ddd0"/>
      `,
      baseWeapon: `
        <line x1="23" y1="30" x2="22" y2="114" stroke="#3b2920" stroke-width="2.6"/>
        <circle cx="23" cy="25" r="7" fill="none" stroke="#d4a642" stroke-width="1.6"/>
        <polygon points="23,19 28,25 23,31 18,25" fill="#e9d5ff" stroke="#a855f7" stroke-width="1"/>
      `,
      baseOffhand: `
        <polygon points="65,64 73,66 73,77 65,75" fill="#fef3c7" stroke="#a855f7" stroke-width="0.9"/>
        <polygon points="73,66 81,64 81,75 73,77" fill="#fde68a" stroke="#a855f7" stroke-width="0.9"/>
      `
    }),
    boticaria: () => ({
      haloColor: '#61825e',
      back: `
        <rect x="38" y="38" width="20" height="12" rx="2" fill="#261f1b"/>
        <rect x="41" y="34" width="3.5" height="6" rx="1" fill="#ef4444"/>
        <rect x="46.2" y="34" width="3.5" height="6" rx="1" fill="#22c55e"/>
        <rect x="51.5" y="34" width="3.5" height="6" rx="1" fill="#38bdf8"/>
      `,
      body: `
        <rect x="40" y="96" width="6.5" height="17" rx="1.5" fill="#261f1b"/>
        <rect x="49.5" y="96" width="6.5" height="17" rx="1.5" fill="#261f1b"/>
        <polygon points="36,44 60,44 65,100 31,100" fill="#20382a" stroke="#14231a" stroke-width="1"/>
        <line x1="37" y1="48" x2="58" y2="70" stroke="#3b2f28" stroke-width="3"/>
        <circle cx="42" cy="53" r="2.2" fill="#ef4444"/>
        <circle cx="47.5" cy="58.5" r="2.2" fill="#22c55e"/>
        <circle cx="53" cy="64" r="2.2" fill="#38bdf8"/>
        <rect x="29" y="47" width="7" height="24" rx="2" fill="#264734"/>
        <rect x="60" y="47" width="7" height="24" rx="2" fill="#264734"/>
      `,
      head: `
        <polygon points="36,24 60,24 48,10" fill="#261f1b"/>
        <ellipse cx="48" cy="24" rx="16" ry="3.2" fill="#1e1a19" stroke="#22c55e" stroke-width="0.9"/>
        <circle cx="48" cy="31" r="8" fill="#c9bfa8"/>
        <polygon points="48,30 61,35 48,36" fill="#d6cbb8"/>
        <circle cx="44" cy="29" r="3" fill="#4ade80" stroke="#b58d3d" stroke-width="1.2"/>
        <circle cx="52" cy="29" r="3" fill="#4ade80" stroke="#b58d3d" stroke-width="1.2"/>
      `,
      baseWeapon: `
        <rect x="21" y="64" width="4" height="4" fill="#b58d3d"/>
        <polygon points="23,67 29,74 26,82 20,82 17,74" fill="#4ade80" stroke="#16a34a" stroke-width="1"/>
      `,
      baseOffhand: `
        <rect x="68" y="67" width="10" height="14" rx="1.5" fill="#b58d3d" stroke="#261f1b" stroke-width="1"/>
        <polygon points="73,69 76.5,74 73,79 69.5,74" fill="#86efac"/>
      `
    }),
    pielcambiante: () => ({
      haloColor: '#678c52',
      back: `<polygon points="31,44 65,44 70,90 26,90" fill="#3b5e26"/>`,
      body: `
        <rect x="40" y="88" width="6.5" height="25" rx="2" fill="#4a3423"/>
        <rect x="49.5" y="88" width="6.5" height="25" rx="2" fill="#4a3423"/>
        <polygon points="35,70 61,70 64,92 32,92" fill="#4d732f"/>
        <polygon points="37,43 59,43 57,72 39,72" fill="#3b5e26" stroke="#294219" stroke-width="1"/>
        <line x1="39" y1="45" x2="57" y2="70" stroke="#4a3423" stroke-width="2"/>
        <line x1="57" y1="45" x2="39" y2="70" stroke="#4a3423" stroke-width="2"/>
        <polygon points="48,68 51,72 48,76 45,72" fill="#f97316"/>
        <ellipse cx="33" cy="48" rx="5.5" ry="6.5" fill="#4d732f"/>
        <ellipse cx="63" cy="48" rx="5.5" ry="6.5" fill="#4d732f"/>
        <rect x="29" y="50" width="6.5" height="22" rx="2" fill="#4a3423"/>
        <rect x="60.5" y="50" width="6.5" height="22" rx="2" fill="#4a3423"/>
      `,
      head: `
        <path d="M41 21 L29 8 M35 14 L36 7 M32 11 L26 12" stroke="#d6cbb8" stroke-width="2.4" stroke-linecap="round"/>
        <path d="M55 21 L67 8 M61 14 L60 7 M64 11 L70 12" stroke="#d6cbb8" stroke-width="2.4" stroke-linecap="round"/>
        <path d="M38 22 Q48 15 58 22 L60 40 L36 40 Z" fill="#3b5e26"/>
        <rect x="41" y="25" width="14" height="10" rx="3" fill="#211c17"/>
        <circle cx="44" cy="30" r="1.5" fill="#d9ebb0"/>
        <circle cx="52" cy="30" r="1.5" fill="#d9ebb0"/>
      `,
      baseWeapon: `
        <line x1="25" y1="36" x2="21" y2="113" stroke="#4a3423" stroke-width="2.8" stroke-linecap="round"/>
        <circle cx="25" cy="34" r="5" fill="#f97316" stroke="#65a30d" stroke-width="1.5"/>
      `,
      baseOffhand: `
        <polygon points="73,61 78,67 73,73 68,67" fill="#f97316" stroke="#a3e635" stroke-width="1"/>
      `
    }),
    bestia_ceniza: () => ({
      haloColor: '#89ad76',
      back: `
        <polygon points="45,32 51,32 48,22" fill="#f97316"/>
        <polygon points="45,42 51,42 48,34" fill="#ea580c"/>
      `,
      body: `
        <polygon points="36,78 46,78 44,113 33,113" fill="#6b4428" stroke="#2c190d" stroke-width="1"/>
        <polygon points="50,78 60,78 63,113 52,113" fill="#6b4428" stroke="#2c190d" stroke-width="1"/>
        <ellipse cx="48" cy="58" rx="18" ry="20" fill="#7d5131" stroke="#2c190d" stroke-width="1"/>
        <ellipse cx="48" cy="60" rx="11" ry="13" fill="#94623e"/>
        <ellipse cx="29" cy="48" rx="6" ry="7" fill="#59371f"/>
        <ellipse cx="67" cy="48" rx="6" ry="7" fill="#59371f"/>
        <circle cx="29" cy="48" r="3.6" fill="none" stroke="#86efac" stroke-width="1.4"/>
        <circle cx="67" cy="48" r="3.6" fill="none" stroke="#86efac" stroke-width="1.4"/>
        <rect x="21" y="52" width="8" height="22" rx="3" fill="#6b4428"/>
        <rect x="67" y="52" width="8" height="22" rx="3" fill="#6b4428"/>
      `,
      head: `
        <circle cx="38" cy="18" r="4.5" fill="#59371f"/>
        <circle cx="58" cy="18" r="4.5" fill="#59371f"/>
        <ellipse cx="48" cy="28" rx="13" ry="11" fill="#7d5131" stroke="#2c190d" stroke-width="1"/>
        <ellipse cx="48" cy="33" rx="6.5" ry="4.5" fill="#dfd5c3"/>
        <polygon points="45,30 51,30 48,34" fill="#1e1713"/>
        <circle cx="42" cy="25" r="1.7" fill="#fde68a"/>
        <circle cx="54" cy="25" r="1.7" fill="#fde68a"/>
        <rect x="39" y="21" width="4" height="2" fill="#86efac"/>
        <rect x="53" y="21" width="4" height="2" fill="#86efac"/>
      `,
      baseWeapon: `
        <line x1="20" y1="74" x2="17" y2="87" stroke="#e2e8f0" stroke-width="1.6"/>
        <line x1="24" y1="74" x2="23" y2="88" stroke="#e2e8f0" stroke-width="1.6"/>
        <line x1="28" y1="74" x2="29" y2="87" stroke="#e2e8f0" stroke-width="1.6"/>
      `,
      baseOffhand: `
        <line x1="68" y1="74" x2="67" y2="87" stroke="#e2e8f0" stroke-width="1.6"/>
        <line x1="72" y1="74" x2="73" y2="88" stroke="#e2e8f0" stroke-width="1.6"/>
        <line x1="76" y1="74" x2="79" y2="87" stroke="#e2e8f0" stroke-width="1.6"/>
      `
    }),
    vigia: () => ({
      haloColor: '#96876f',
      back: `
        <line x1="53" y1="30" x2="64" y2="21" stroke="#dfd5c3" stroke-width="1.4"/>
        <line x1="55" y1="32" x2="67" y2="25" stroke="#dfd5c3" stroke-width="1.4"/>
        <polygon points="62,20 66,19 65,23" fill="#c9a04a"/>
      `,
      body: `
        <rect x="40" y="76" width="6.5" height="36" rx="2" fill="#382d24"/>
        <rect x="49.5" y="76" width="6.5" height="36" rx="2" fill="#382d24"/>
        <polygon points="36,43 60,43 58,78 38,78" fill="#575049" stroke="#2c241d" stroke-width="1"/>
        <polygon points="33,44 48,44 38,63 30,57" fill="#6b6158"/>
        <line x1="39" y1="45" x2="57" y2="71" stroke="#382d24" stroke-width="1.8"/>
        <rect x="29" y="50" width="6.5" height="22" rx="2" fill="#4a433d"/>
        <rect x="60.5" y="50" width="6.5" height="22" rx="2" fill="#4a433d"/>
      `,
      head: `
        <path d="M37 23 Q48 14 59 23 L61 38 L35 38 Z" fill="#575049"/>
        <rect x="41" y="22" width="14" height="10" rx="2" fill="#1e1b18"/>
        <rect x="40" y="30" width="16" height="7" fill="#382d24"/>
        <circle cx="44" cy="26" r="1.4" fill="#f3e9d2"/>
        <circle cx="52.5" cy="26" r="2.8" fill="#fef08a" stroke="#c9a04a" stroke-width="1.3"/>
      `,
      baseWeapon: `
        <line x1="25" y1="76" x2="17" y2="52" stroke="#d97706" stroke-width="2"/>
        <polygon points="17,49 20,55 14,55" fill="#fef08a"/>
      `,
      baseOffhand: `
        <path d="M68,46 Q83,68 68,90" fill="none" stroke="#6b5038" stroke-width="3" stroke-linecap="round"/>
        <line x1="68" y1="46" x2="68" y2="90" stroke="#e5ddd0" stroke-width="1"/>
      `
    }),
    centinela: () => ({
      haloColor: '#a68754',
      back: `<polygon points="34,44 62,44 65,98 31,98" fill="#92400e" opacity="0.9"/>`,
      body: `
        <rect x="37" y="77" width="8.5" height="36" rx="2" fill="#6b7785" stroke="#1e293b" stroke-width="1"/>
        <rect x="50.5" y="77" width="8.5" height="36" rx="2" fill="#6b7785" stroke="#1e293b" stroke-width="1"/>
        <polygon points="33,41 63,41 60,78 36,78" fill="#7c8794" stroke="#292524" stroke-width="1"/>
        <rect x="46" y="45" width="4" height="22" fill="#f59e0b"/>
        <rect x="39" y="51" width="18" height="3.5" fill="#f59e0b"/>
        <circle cx="31" cy="46" r="7.5" fill="#94a3b8" stroke="#f59e0b" stroke-width="1.2"/>
        <circle cx="65" cy="46" r="7.5" fill="#94a3b8" stroke="#f59e0b" stroke-width="1.2"/>
        <rect x="26" y="51" width="7" height="22" rx="2" fill="#5b6570"/>
        <rect x="63" y="51" width="7" height="22" rx="2" fill="#5b6570"/>
      `,
      head: `
        <polygon points="45,8 51,8 52,17 44,17" fill="#f59e0b"/>
        <rect x="39" y="16" width="18" height="20" rx="2.5" fill="#8f98a3" stroke="#f59e0b" stroke-width="1"/>
        <rect x="41" y="23" width="14" height="3.5" fill="#09090b"/>
        <rect x="46.5" y="23" width="3" height="12" fill="#f59e0b"/>
      `,
      baseWeapon: `
        <line x1="27" y1="75" x2="19" y2="49" stroke="#3b2c20" stroke-width="2.6"/>
        <rect x="12" y="42" width="14" height="10" rx="1.5" fill="#94a3b8" stroke="#f59e0b" stroke-width="1.3"/>
      `,
      baseOffhand: `
        <polygon points="64,51 82,53 80,88 73,95 66,88" fill="#596370" stroke="#f59e0b" stroke-width="2"/>
        <polyline points="69,66 73,74 77,66" fill="none" stroke="#dc2626" stroke-width="2.4"/>
      `
    }),
    cantor: () => ({
      haloColor: '#8c7da3',
      back: `<rect x="44" y="40" width="8" height="72" fill="#dfd7c8"/>`,
      body: `
        <polygon points="39,43 57,43 65,115 31,115" fill="#251e2e" stroke="#15101c" stroke-width="1"/>
        <line x1="48" y1="45" x2="48" y2="71" stroke="#e5ddd0" stroke-width="2"/>
        <line x1="40" y1="48" x2="56" y2="48" stroke="#e5ddd0" stroke-width="2"/>
        <line x1="41" y1="54" x2="55" y2="54" stroke="#e5ddd0" stroke-width="2"/>
        <line x1="42" y1="60" x2="54" y2="60" stroke="#e5ddd0" stroke-width="2"/>
        <line x1="44" y1="66" x2="52" y2="66" stroke="#e5ddd0" stroke-width="1.8"/>
        <polygon points="34,46 39,47 35,75 29,73" fill="#251e2e"/>
        <polygon points="57,47 62,46 67,73 61,75" fill="#251e2e"/>
      `,
      head: `
        <path d="M36 22 Q48 12 60 22 L62 40 L34 40 Z" fill="#e5ddd0" stroke="#9f9687" stroke-width="0.9"/>
        <rect x="41" y="23" width="14" height="12" rx="3" fill="#1b1821"/>
        <polygon points="43,25 53,25 51,34 45,34" fill="#dfd7c8"/>
        <circle cx="45" cy="28" r="1.4" fill="#a855f7"/>
        <circle cx="51" cy="28" r="1.4" fill="#a855f7"/>
      `,
      baseWeapon: `
        <line x1="25" y1="42" x2="21" y2="112" stroke="#2c2420" stroke-width="2.2"/>
        <polygon points="25,24 28.5,43 21.5,43" fill="#f8fafc" stroke="#a855f7" stroke-width="0.9"/>
        <rect x="22.5" y="42" width="5" height="2.5" fill="#c99c42"/>
      `,
      baseOffhand: `
        <line x1="71" y1="66" x2="71" y2="71" stroke="#2c2420" stroke-width="2"/>
        <polygon points="66,78 76,78 73,70 69,70" fill="#c99c42" stroke="#8a651e" stroke-width="0.9"/>
        <circle cx="71" cy="80" r="2" fill="#e9d5ff"/>
      `
    }),
    sin_maestro: () => ({
      haloColor: '#826b5c',
      back: `<polygon points="35,44 61,44 63,82 33,82" fill="#3a332d" opacity="0.85"/>`,
      body: `
        <rect x="40" y="77" width="6.5" height="35" rx="2" fill="#332c28"/>
        <rect x="49.5" y="77" width="6.5" height="35" rx="2" fill="#332c28"/>
        <polygon points="37,43 59,43 57,78 39,78" fill="#4a433d"/>
        <rect x="42" y="72" width="12" height="24" fill="#332c28"/>
        <line x1="39" y1="46" x2="57" y2="71" stroke="#26211e" stroke-width="2.2"/>
        <line x1="57" y1="46" x2="39" y2="71" stroke="#26211e" stroke-width="2.2"/>
        <circle cx="34" cy="46" r="5.5" fill="#6e665f"/>
        <rect x="30" y="50" width="6" height="22" rx="2" fill="#8c6e58"/>
        <rect x="60" y="50" width="6" height="22" rx="2" fill="#8c6e58"/>
      `,
      head: `
        <circle cx="48" cy="27" r="9.5" fill="#8c6e58"/>
        <path d="M39 24 L57 20 L57 27 L39 30 Z" fill="#dfd7c8"/>
        <path d="M39 29 L57 28 L57 32 L39 33 Z" fill="#57534e"/>
        <circle cx="44" cy="26" r="1.4" fill="#fbf0d4"/>
        <circle cx="52" cy="26" r="1.4" fill="#fbf0d4"/>
        <ellipse cx="48" cy="39" rx="7" ry="2.2" fill="none" stroke="#858e99" stroke-width="2.2"/>
        <circle cx="52" cy="44" r="2.2" fill="none" stroke="#858e99" stroke-width="1.3"/>
      `,
      baseWeapon: `
        <polygon points="27,73 16,52 29,69" fill="#94a3b8" stroke="#f97316" stroke-width="0.9"/>
      `,
      baseOffhand: `
        <rect x="66" y="60" width="11" height="20" rx="1" fill="#45321e" stroke="#6e665f" stroke-width="1.4"/>
      `
    }),
    arquitecto: () => ({
      haloColor: '#d97706',
      back: `
        <rect x="19" y="34" width="11" height="12" rx="1.5" fill="#fbbf24" stroke="#78350f" stroke-width="1"/>
        <rect x="66" y="34" width="11" height="12" rx="1.5" fill="#7c8794" stroke="#fbbf24" stroke-width="1"/>
      `,
      body: `
        <rect x="35" y="77" width="9" height="36" rx="2" fill="#b45309"/>
        <rect x="52" y="77" width="9" height="36" rx="2" fill="#b45309"/>
        <polygon points="31,40 65,40 61,78 35,78" fill="#2e2724" stroke="#fbbf24" stroke-width="1.2"/>
        <polygon points="48,50 55,59 48,68 41,59" fill="#fbbf24"/>
        <rect x="24" y="46" width="8" height="25" rx="2" fill="#92400e"/>
        <rect x="64" y="46" width="8" height="25" rx="2" fill="#92400e"/>
      `,
      head: `
        <rect x="38" y="15" width="20" height="20" rx="2" fill="#7c8794" stroke="#fbbf24" stroke-width="1.3"/>
        <rect x="41" y="23" width="14" height="3.5" fill="#fef08a"/>
      `,
      baseWeapon: `
        <line x1="25" y1="74" x2="12" y2="38" stroke="#e2e8f0" stroke-width="4" stroke-linecap="round"/>
        <line x1="25" y1="74" x2="12" y2="38" stroke="#d97706" stroke-width="1.4"/>
      `,
      baseOffhand: `
        <rect x="66" y="61" width="13" height="18" rx="1.5" fill="#7c8794" stroke="#fbbf24" stroke-width="1.3"/>
      `
    }),
    tejedora: () => ({
      haloColor: '#9333ea',
      back: `
        <circle cx="48" cy="27" r="18" fill="none" stroke="#e9d5ff" stroke-width="1.6"/>
        <polygon points="27,34 31,40 27,46 23,40" fill="#e9d5ff"/>
        <polygon points="69,34 73,40 69,46 65,40" fill="#e9d5ff"/>
      `,
      body: `
        <polygon points="39,43 57,43 66,115 30,115" fill="#581c87" stroke="#24123b" stroke-width="1"/>
        <line x1="31" y1="112" x2="65" y2="112" stroke="#e9d5ff" stroke-width="1.6"/>
        <rect x="44" y="43" width="8" height="34" fill="#9333ea" stroke="#e9d5ff" stroke-width="0.8"/>
        <polygon points="34,47 39,48 34,75 28,73" fill="#581c87"/>
        <polygon points="57,48 62,47 68,73 62,75" fill="#581c87"/>
      `,
      head: `
        <polygon points="37,22 48,10 59,22 61,39 35,39" fill="#581c87" stroke="#e9d5ff" stroke-width="1"/>
        <rect x="41" y="22" width="14" height="12" rx="3" fill="#24123b"/>
        <circle cx="44" cy="27" r="1.5" fill="#e9d5ff"/>
        <circle cx="52" cy="27" r="1.5" fill="#e9d5ff"/>
      `,
      baseWeapon: `<polygon points="27,71 14,50 24,73" fill="#e9d5ff" stroke="#a855f7" stroke-width="0.9"/>`,
      baseOffhand: `<polygon points="69,71 82,50 72,73" fill="#e9d5ff" stroke="#a855f7" stroke-width="0.9"/>`
    })
  };

  function renderPaperDollSvg(opts) {
    const o = opts || {};
    const heroId = o.heroId || 'cenizero';
    const figFn = PAPER_DOLL_FIGURES[heroId] || PAPER_DOLL_FIGURES.cenizero;
    const fig = figFn();
    const eq = o.equipment || {};
    const st = o.status || {};

    let statusFx = '';
    if (st.poison > 0) {
      statusFx += `<ellipse cx="48" cy="118" rx="28" ry="6.5" fill="none" stroke="#22c55e" stroke-width="1.4" stroke-dasharray="3 2"/>`;
    }
    if (st.curse) {
      statusFx += `<ellipse cx="48" cy="118" rx="31" ry="7.5" fill="none" stroke="#c084fc" stroke-width="1.3"/>`;
    }

    let eqCloak = '';
    let eqArmorOverlay = '';
    let eqAegis = '';
    if (eq.armor) {
      const aCol = hexStr(eq.armor.visualColor, '#38bdf8');
      if (eq.armor.silhouette === 'aegis') {
        eqAegis = `
          <polygon points="64,53 82,57 80,82 73,91 66,82" fill="#1e2430" stroke="${aCol}" stroke-width="2.2"/>
          <polygon points="73,61 77,72 73,83 69,72" fill="${aCol}" opacity="0.88"/>
        `;
      } else if (eq.armor.silhouette === 'cloak') {
        eqCloak = `<polygon points="25,43 71,43 76,104 20,104" fill="${aCol}" opacity="0.34" stroke="${aCol}" stroke-width="1.4"/>`;
        eqArmorOverlay = `
          <ellipse cx="33" cy="46" rx="6.5" ry="4" fill="${aCol}" stroke="#0f172a" stroke-width="1"/>
          <ellipse cx="63" cy="46" rx="6.5" ry="4" fill="${aCol}" stroke="#0f172a" stroke-width="1"/>
        `;
      } else {
        eqArmorOverlay = `
          <polygon points="36,44 60,44 57,68 39,68" fill="${aCol}" fill-opacity="0.35" stroke="${aCol}" stroke-width="1.7"/>
          <polygon points="48,50 53,57 48,64 43,57" fill="${aCol}"/>
          <path d="M27,48 Q33,39 39,46" fill="none" stroke="${aCol}" stroke-width="2.5"/>
          <path d="M57,46 Q63,39 69,48" fill="none" stroke="${aCol}" stroke-width="2.5"/>
        `;
      }
    }

    let eqAmuletSvg = '';
    if (eq.amulet) {
      const mCol = hexStr(eq.amulet.visualColor, '#fbbf24');
      eqAmuletSvg = `
        <path d="M41 37 Q48 46 55 37" fill="none" stroke="${mCol}" stroke-width="1.6"/>
        <circle cx="48" cy="45" r="3.4" fill="${mCol}" stroke="#120f14" stroke-width="1"/>
        <circle cx="48" cy="45" r="1.4" fill="#fffbeb"/>
      `;
    }

    let weaponSvg = fig.baseWeapon || '';
    if (eq.weapon) {
      const wCol = hexStr(eq.weapon.visualColor, '#fb923c');
      const ws = eq.weapon.silhouette || 'saber';
      if (ws === 'staff') {
        weaponSvg = `
          <line x1="25" y1="30" x2="21" y2="112" stroke="#473326" stroke-width="2.8"/>
          <circle cx="25" cy="25" r="6" fill="${wCol}" stroke="#fef3c7" stroke-width="1.4"/>
        `;
      } else if (ws === 'axe') {
        weaponSvg = `
          <line x1="28" y1="78" x2="17" y2="44" stroke="#3b2c20" stroke-width="2.8"/>
          <path d="M13,43 Q22,38 25,52 L16,54 Z" fill="${wCol}" stroke="#f8fafc" stroke-width="1"/>
        `;
      } else if (ws === 'dagger') {
        weaponSvg = `
          <polygon points="28,72 15,53 23,74" fill="${wCol}" stroke="#e0f2fe" stroke-width="1"/>
          <line x1="25" y1="73" x2="31" y2="79" stroke="#f8fafc" stroke-width="2"/>
        `;
      } else if (ws === 'greatsword' || ws === 'bloodblade') {
        weaponSvg = `
          <line x1="28" y1="76" x2="11" y2="34" stroke="${wCol}" stroke-width="4.2" stroke-linecap="round"/>
          <line x1="28" y1="76" x2="11" y2="34" stroke="#fff7ed" stroke-width="1.2"/>
          <line x1="21" y1="76" x2="31" y2="69" stroke="#fbbf24" stroke-width="2.4"/>
        `;
      } else {
        weaponSvg = `
          <path d="M27 74 Q19 56 14 40" fill="none" stroke="${wCol}" stroke-width="3.6" stroke-linecap="round"/>
          <line x1="22" y1="74" x2="30" y2="70" stroke="#fbbf24" stroke-width="2.2"/>
        `;
      }
    }

    const offhandSvg = eqAegis || fig.baseOffhand || '';

    let eqRelicSvg = '';
    if (eq.relic) {
      const rCol = hexStr(eq.relic.visualColor, '#c084fc');
      eqRelicSvg = `
        <circle cx="19" cy="24" r="9.5" fill="none" stroke="${rCol}" stroke-width="1.2" stroke-dasharray="3 2" opacity="0.88"/>
        <polygon points="19,17 24.5,24 19,31 13.5,24" fill="${rCol}" stroke="#fef3c7" stroke-width="1"/>
      `;
    }

    return `<svg viewBox="0 0 96 128" class="w-full h-full block select-none" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="48" cy="64" rx="34" ry="48" fill="${fig.haloColor || '#b99136'}" opacity="0.16"/>
      <line x1="6" y1="24" x2="19" y2="24" stroke="rgba(201,162,90,0.22)" stroke-dasharray="2 2" stroke-width="1"/>
      <line x1="6" y1="82" x2="23" y2="76" stroke="rgba(201,162,90,0.22)" stroke-dasharray="2 2" stroke-width="1"/>
      <line x1="90" y1="36" x2="52" y2="44" stroke="rgba(201,162,90,0.22)" stroke-dasharray="2 2" stroke-width="1"/>
      <line x1="90" y1="74" x2="64" y2="66" stroke="rgba(201,162,90,0.22)" stroke-dasharray="2 2" stroke-width="1"/>
      <ellipse cx="48" cy="118" rx="24" ry="5.5" fill="rgba(0,0,0,0.58)"/>
      ${statusFx}
      ${fig.back || ''}
      ${eqCloak}
      ${fig.body || ''}
      ${eqArmorOverlay}
      ${eqAmuletSvg}
      ${fig.head || ''}
      ${weaponSvg}
      ${offhandSvg}
      ${eqRelicSvg}
    </svg>`;
  }

  window.Abismo.Art = {
    SEALS,
    getSealInfo,
    renderCardArt,
    renderPaperDollSvg,
    pickEncounterArt
  };
})();
