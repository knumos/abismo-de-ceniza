(function () {
  'use strict';
  window.Abismo = window.Abismo || {};

  const Cfg = window.Abismo.Config;

  let canvas = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let worldGroup = null;
  let vfxGroup = null;

  let hemiLight = null;
  let dirLight = null;
  let rimLight = null;
  let heroTorch = null;

  // Post-processing pipeline
  let sceneRT = null;
  let bloomRT_A = null;
  let bloomRT_B = null;
  let postScene = null;
  let postCam = null;
  let postQuad = null;
  let matBrightBlurH = null;
  let matBlurV = null;
  let matComposite = null;

  let currentQuality = Cfg.QUALITY_PRESETS.high;
  let damageFlashVal = 0;

  // Texture & shared geometry caches
  const biomeTexCache = {};
  let texSeedOffset = 0;
  let magmaTex = null;
  let glowSpriteTex = null;
  let sharedParticleGeo = null;
  let sharedBloodGeo = null;

  // Active VFX lists
  const particles = [];
  const transientMeshes = [];
  const bloodDecals = [];
  const corpses = [];

  function initGraphics(canvasEl) {
    canvas = canvasEl;
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.16;
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(46, 1, 0.5, 180);

    worldGroup = new THREE.Group();
    scene.add(worldGroup);

    vfxGroup = new THREE.Group();
    scene.add(vfxGroup);

    hemiLight = new THREE.HemisphereLight(0x9aafc8, 0x1a1412, 0.72);
    scene.add(hemiLight);

    dirLight = new THREE.DirectionalLight(0xffd2a6, 0.95);
    dirLight.position.set(11, 24, 10);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 1536;
    dirLight.shadow.mapSize.height = 1536;
    dirLight.shadow.camera.near = 2;
    dirLight.shadow.camera.far = 58;
    dirLight.shadow.camera.left = -13;
    dirLight.shadow.camera.right = 13;
    dirLight.shadow.camera.top = 13;
    dirLight.shadow.camera.bottom = -13;
    dirLight.shadow.bias = -0.00045;
    dirLight.shadow.radius = 1.5;
    scene.add(dirLight);
    scene.add(dirLight.target);

    rimLight = new THREE.DirectionalLight(0x8ec5ff, 0.42);
    rimLight.position.set(-16, 12, -10);
    scene.add(rimLight);

    heroTorch = new THREE.PointLight(0xff8c38, 2.0, 19, 1.5);
    heroTorch.position.set(0, 3.6, 0);
    scene.add(heroTorch);

    sharedParticleGeo = new THREE.BoxGeometry(0.2, 0.2, 0.2);
    sharedParticleGeo.userData.shared = true;
    sharedBloodGeo = new THREE.SphereGeometry(0.085, 5, 5);
    sharedBloodGeo.userData.shared = true;

    initPostProcessing();
    applyQuality(currentQuality);
    resize();
  }

  function initPostProcessing() {
    postScene = new THREE.Scene();
    postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    const vs = [
      'varying vec2 vUv;',
      'void main() {',
      '  vUv = uv;',
      '  gl_Position = vec4(position.xy, 0.0, 1.0);',
      '}'
    ].join('\n');

    matBrightBlurH = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        uTexelSize: { value: new THREE.Vector2(1 / 512, 1 / 512) },
        uThreshold: { value: 0.56 }
      },
      vertexShader: vs,
      fragmentShader: [
        'uniform sampler2D tDiffuse;',
        'uniform vec2 uTexelSize;',
        'uniform float uThreshold;',
        'varying vec2 vUv;',
        'vec3 extractBright(vec3 c) {',
        '  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));',
        '  float soft = smoothstep(uThreshold - 0.12, uThreshold + 0.22, l);',
        '  return c * soft;',
        '}',
        'void main() {',
        '  vec2 off = vec2(uTexelSize.x * 1.4, 0.0);',
        '  vec3 sum = extractBright(texture2D(tDiffuse, vUv).rgb) * 0.227027;',
        '  sum += extractBright(texture2D(tDiffuse, vUv + off * 1.0).rgb) * 0.194595;',
        '  sum += extractBright(texture2D(tDiffuse, vUv - off * 1.0).rgb) * 0.194595;',
        '  sum += extractBright(texture2D(tDiffuse, vUv + off * 2.0).rgb) * 0.121622;',
        '  sum += extractBright(texture2D(tDiffuse, vUv - off * 2.0).rgb) * 0.121622;',
        '  sum += extractBright(texture2D(tDiffuse, vUv + off * 3.0).rgb) * 0.054054;',
        '  sum += extractBright(texture2D(tDiffuse, vUv - off * 3.0).rgb) * 0.054054;',
        '  sum += extractBright(texture2D(tDiffuse, vUv + off * 4.0).rgb) * 0.016216;',
        '  sum += extractBright(texture2D(tDiffuse, vUv - off * 4.0).rgb) * 0.016216;',
        '  gl_FragColor = vec4(sum, 1.0);',
        '}'
      ].join('\n'),
      depthTest: false,
      depthWrite: false
    });

    matBlurV = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        uTexelSize: { value: new THREE.Vector2(1 / 512, 1 / 512) }
      },
      vertexShader: vs,
      fragmentShader: [
        'uniform sampler2D tDiffuse;',
        'uniform vec2 uTexelSize;',
        'varying vec2 vUv;',
        'void main() {',
        '  vec2 off = vec2(0.0, uTexelSize.y * 1.4);',
        '  vec3 sum = texture2D(tDiffuse, vUv).rgb * 0.227027;',
        '  sum += texture2D(tDiffuse, vUv + off * 1.0).rgb * 0.194595;',
        '  sum += texture2D(tDiffuse, vUv - off * 1.0).rgb * 0.194595;',
        '  sum += texture2D(tDiffuse, vUv + off * 2.0).rgb * 0.121622;',
        '  sum += texture2D(tDiffuse, vUv - off * 2.0).rgb * 0.121622;',
        '  sum += texture2D(tDiffuse, vUv + off * 3.0).rgb * 0.054054;',
        '  sum += texture2D(tDiffuse, vUv - off * 3.0).rgb * 0.054054;',
        '  sum += texture2D(tDiffuse, vUv + off * 4.0).rgb * 0.016216;',
        '  sum += texture2D(tDiffuse, vUv - off * 4.0).rgb * 0.016216;',
        '  gl_FragColor = vec4(sum, 1.0);',
        '}'
      ].join('\n'),
      depthTest: false,
      depthWrite: false
    });

    matComposite = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: null },
        tBloom: { value: null },
        uBloomStrength: { value: 0.55 },
        uVignette: { value: 0.28 },
        uDamageFlash: { value: 0.0 }
      },
      vertexShader: vs,
      fragmentShader: [
        'uniform sampler2D tScene;',
        'uniform sampler2D tBloom;',
        'uniform float uBloomStrength;',
        'uniform float uVignette;',
        'uniform float uDamageFlash;',
        'varying vec2 vUv;',
        'void main() {',
        '  vec2 centered = vUv - 0.5;',
        '  float dist = length(centered);',
        '  vec2 caOffset = centered * uDamageFlash * 0.018;',
        '  float r = texture2D(tScene, vUv + caOffset).r;',
        '  float g = texture2D(tScene, vUv).g;',
        '  float b = texture2D(tScene, vUv - caOffset).b;',
        '  vec3 col = vec3(r, g, b);',
        '  vec3 bloom = texture2D(tBloom, vUv).rgb;',
        '  col += bloom * uBloomStrength;',
        '  float vig = smoothstep(0.32, 0.92, dist);',
        '  col *= mix(1.0, 1.0 - uVignette, vig);',
        '  col = mix(col, vec3(0.68, 0.05, 0.05), uDamageFlash * 0.28 * vig);',
        '  col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));',
        '  gl_FragColor = vec4(col, 1.0);',
        '}'
      ].join('\n'),
      depthTest: false,
      depthWrite: false
    });

    const quadGeo = new THREE.PlaneGeometry(2, 2);
    postQuad = new THREE.Mesh(quadGeo, matComposite);
    postScene.add(postQuad);
  }

  function allocateRenderTargets(w, h) {
    const pr = renderer.getPixelRatio();
    const rw = Math.max(2, Math.floor(w * pr));
    const rh = Math.max(2, Math.floor(h * pr));
    const bw = Math.max(2, Math.floor(rw * 0.5));
    const bh = Math.max(2, Math.floor(rh * 0.5));

    const opts = {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      depthBuffer: true,
      stencilBuffer: false
    };

    if (sceneRT) sceneRT.dispose();
    if (bloomRT_A) bloomRT_A.dispose();
    if (bloomRT_B) bloomRT_B.dispose();

    sceneRT = new THREE.WebGLRenderTarget(rw, rh, opts);
    bloomRT_A = new THREE.WebGLRenderTarget(bw, bh, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      depthBuffer: false
    });
    bloomRT_B = new THREE.WebGLRenderTarget(bw, bh, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      depthBuffer: false
    });

    matBrightBlurH.uniforms.uTexelSize.value.set(1 / bw, 1 / bh);
    matBlurV.uniforms.uTexelSize.value.set(1 / bw, 1 / bh);
  }

  function resize() {
    if (!renderer || !camera) return;
    const container = document.getElementById('game-container');
    const w = (container && container.clientWidth) || window.innerWidth;
    const h = (container && container.clientHeight) || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    allocateRenderTargets(w, h);
  }

  function applyQuality(preset) {
    currentQuality = preset || Cfg.QUALITY_PRESETS.high;
    if (!renderer) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, currentQuality.pixelRatio));
    renderer.shadowMap.enabled = !!currentQuality.shadows;
    if (dirLight) {
      dirLight.castShadow = !!currentQuality.shadows;
      if (dirLight.shadow.mapSize.width !== currentQuality.shadowMapSize) {
        dirLight.shadow.mapSize.width = currentQuality.shadowMapSize;
        dirLight.shadow.mapSize.height = currentQuality.shadowMapSize;
        if (dirLight.shadow.map) {
          dirLight.shadow.map.dispose();
          dirLight.shadow.map = null;
        }
      }
    }
    if (matComposite) {
      matComposite.uniforms.uBloomStrength.value = currentQuality.bloomStrength;
    }
    resize();
  }

  // ==================== PROCEDURAL PBR TEXTURES ====================
  function seededNoise(x, y, seed) {
    const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
    return n - Math.floor(n);
  }

  function setRunTextureSeed(seedInt) {
    const nextOff = Math.abs(seedInt | 0) % 997;
    if (nextOff === texSeedOffset) return;
    texSeedOffset = nextOff;
    for (const k of Object.keys(biomeTexCache)) {
      const pack = biomeTexCache[k];
      if (pack) {
        if (pack.floorMap) pack.floorMap.dispose();
        if (pack.floorBump) pack.floorBump.dispose();
        if (pack.floorRough) pack.floorRough.dispose();
        if (pack.wallMap) pack.wallMap.dispose();
        if (pack.wallBump) pack.wallBump.dispose();
      }
      delete biomeTexCache[k];
    }
  }

  function getBiomeTextures(floorNum, texSize, subTheme) {
    const size = texSize || currentQuality.texSize || 256;
    const themeKey = subTheme ? subTheme.name : '';
    const key = floorNum + '_' + size + '_' + texSeedOffset + '_' + themeKey;
    if (biomeTexCache[key]) return biomeTexCache[key];

    const fDef = subTheme || Cfg.FLOORS[floorNum - 1] || Cfg.FLOORS[0];
    const baseCol = new THREE.Color(fDef.floorCol);
    const wallBaseCol = new THREE.Color(fDef.wallCol);
    const accentCol = new THREE.Color(fDef.trimCol);

    // 1. Floor Albedo, Bump, Roughness
    const cMap = document.createElement('canvas');
    const cBump = document.createElement('canvas');
    const cRough = document.createElement('canvas');
    cMap.width = cBump.width = cRough.width = size;
    cMap.height = cBump.height = cRough.height = size;

    const gMap = cMap.getContext('2d');
    const gBump = cBump.getContext('2d');
    const gRough = cRough.getContext('2d');

    gMap.fillStyle = '#' + baseCol.getHexString();
    gMap.fillRect(0, 0, size, size);
    gBump.fillStyle = '#909090';
    gBump.fillRect(0, 0, size, size);
    gRough.fillStyle = '#d4d4d4';
    gRough.fillRect(0, 0, size, size);

    const grid = 4;
    const cell = size / grid;
    for (let gy = 0; gy < grid; gy++) {
      for (let gx = 0; gx < grid; gx++) {
        const rnd = seededNoise(gx, gy, floorNum * 13 + texSeedOffset);
        const shade = 0.84 + rnd * 0.3;
        const r = Math.min(255, Math.floor(baseCol.r * 255 * shade));
        const g = Math.min(255, Math.floor(baseCol.g * 255 * shade));
        const b = Math.min(255, Math.floor(baseCol.b * 255 * shade));

        const pad = Math.max(2, size * 0.018);
        gMap.fillStyle = `rgb(${r},${g},${b})`;
        gMap.fillRect(gx * cell + pad, gy * cell + pad, cell - pad * 2, cell - pad * 2);

        const bv = Math.floor(155 + rnd * 65);
        gBump.fillStyle = `rgb(${bv},${bv},${bv})`;
        gBump.fillRect(gx * cell + pad, gy * cell + pad, cell - pad * 2, cell - pad * 2);

        const rv = Math.floor(165 + (1 - rnd) * 70);
        gRough.fillStyle = `rgb(${rv},${rv},${rv})`;
        gRough.fillRect(gx * cell + pad, gy * cell + pad, cell - pad * 2, cell - pad * 2);

        // Mortar joints
        gMap.strokeStyle = 'rgba(6, 8, 12, 0.72)';
        gMap.lineWidth = Math.max(2, pad * 1.4);
        gMap.strokeRect(gx * cell, gy * cell, cell, cell);
        gBump.strokeStyle = '#252525';
        gBump.lineWidth = Math.max(2, pad * 1.4);
        gBump.strokeRect(gx * cell, gy * cell, cell, cell);
      }
    }

    // Cracks, moss/spores/ember speckles
    const detailCount = Math.floor(size * 0.45);
    for (let i = 0; i < detailCount; i++) {
      const px = seededNoise(i, 1, floorNum + texSeedOffset) * size;
      const py = seededNoise(i, 2, floorNum + texSeedOffset) * size;
      const rad = 1 + seededNoise(i, 3, floorNum + texSeedOffset) * (size * 0.025);
      const isAccent = seededNoise(i, 4, floorNum + texSeedOffset) > 0.78;
      if (isAccent) {
        gMap.fillStyle = `rgba(${Math.floor(accentCol.r * 255)},${Math.floor(accentCol.g * 255)},${Math.floor(accentCol.b * 255)},0.22)`;
        gRough.fillStyle = '#606060';
        gRough.fillRect(px, py, rad, rad);
      } else {
        gMap.fillStyle = 'rgba(0,0,0,0.16)';
      }
      gMap.beginPath();
      gMap.arc(px, py, rad, 0, Math.PI * 2);
      gMap.fill();
    }

    // 2. Wall Ashlar Texture
    const wMap = document.createElement('canvas');
    const wBump = document.createElement('canvas');
    wMap.width = wBump.width = size;
    wMap.height = wBump.height = size;
    const gwMap = wMap.getContext('2d');
    const gwBump = wBump.getContext('2d');

    gwMap.fillStyle = '#' + wallBaseCol.getHexString();
    gwMap.fillRect(0, 0, size, size);
    gwBump.fillStyle = '#808080';
    gwBump.fillRect(0, 0, size, size);

    const rows = 4;
    const rh = size / rows;
    for (let row = 0; row < rows; row++) {
      const cols = 3;
      const cw = size / cols;
      const offset = (row % 2) * (cw * 0.5);
      for (let col = -1; col <= cols; col++) {
        const rnd = seededNoise(col + 5, row + 9, floorNum * 7);
        const s = 0.8 + rnd * 0.35;
        const rr = Math.min(255, Math.floor(wallBaseCol.r * 255 * s));
        const gg = Math.min(255, Math.floor(wallBaseCol.g * 255 * s));
        const bb = Math.min(255, Math.floor(wallBaseCol.b * 255 * s));
        const bx = col * cw + offset;
        const by = row * rh;
        const p = Math.max(2, size * 0.015);
        gwMap.fillStyle = `rgb(${rr},${gg},${bb})`;
        gwMap.fillRect(bx + p, by + p, cw - p * 2, rh - p * 2);
        const bv = Math.floor(150 + rnd * 70);
        gwBump.fillStyle = `rgb(${bv},${bv},${bv})`;
        gwBump.fillRect(bx + p, by + p, cw - p * 2, rh - p * 2);
      }
    }

    const wrap = (t) => {
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.needsUpdate = true;
      return t;
    };

    const floorMap = wrap(new THREE.CanvasTexture(cMap));
    floorMap.encoding = THREE.sRGBEncoding;
    const floorBump = wrap(new THREE.CanvasTexture(cBump));
    const floorRough = wrap(new THREE.CanvasTexture(cRough));
    const wallMap = wrap(new THREE.CanvasTexture(wMap));
    wallMap.encoding = THREE.sRGBEncoding;
    const wallBump = wrap(new THREE.CanvasTexture(wBump));

    const pack = { floorMap, floorBump, floorRough, wallMap, wallBump };
    biomeTexCache[key] = pack;
    return pack;
  }

  function getMagmaTexture() {
    if (magmaTex) return magmaTex;
    const size = 256;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#3d0902';
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 42; i++) {
      const x = seededNoise(i, 11, 99) * size;
      const y = seededNoise(i, 22, 99) * size;
      const r = 18 + seededNoise(i, 33, 99) * 38;
      const grad = ctx.createRadialGradient(x, y, 2, x, y, r);
      grad.addColorStop(0, 'rgba(255, 225, 110, 0.92)');
      grad.addColorStop(0.42, 'rgba(249, 115, 22, 0.65)');
      grad.addColorStop(1, 'rgba(124, 45, 18, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    magmaTex = new THREE.CanvasTexture(c);
    magmaTex.wrapS = THREE.RepeatWrapping;
    magmaTex.wrapT = THREE.RepeatWrapping;
    magmaTex.encoding = THREE.sRGBEncoding;
    return magmaTex;
  }

  function getGlowSpriteTexture() {
    if (glowSpriteTex) return glowSpriteTex;
    const size = 64;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.35, 'rgba(255, 210, 150, 0.55)');
    grad.addColorStop(1, 'rgba(255, 120, 40, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    glowSpriteTex = new THREE.CanvasTexture(c);
    glowSpriteTex.encoding = THREE.sRGBEncoding;
    return glowSpriteTex;
  }

  // ==================== ARTICULATED 3D CHARACTER RIGS ====================
  function createEntityRig(opts) {
    const {
      kind = 'hero', // 'hero' | 'enemy' | 'boss' | 'overlord'
      archetype = 'cenizero',
      color = 0xea580c,
      accent = 0xfdba74,
      scale = 1.0,
      isBoss = false,
      floorNum = 1,
      variantSeed = 0,
      affix = null
    } = opts || {};

    const root = new THREE.Group();
    const bodyPivot = new THREE.Group();
    root.add(bodyPivot);

    const flashMats = [];
    const weaponGlowMats = [];
    const floatingParts = [];
    const regMat = (m) => {
      flashMats.push({
        mat: m,
        baseEmissive: m.emissive ? m.emissive.clone() : new THREE.Color(0x000000),
        baseIntensity: m.emissiveIntensity || 0
      });
      return m;
    };

    const primaryMat = regMat(new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.32 }));
    const darkArmorMat = regMat(new THREE.MeshStandardMaterial({ color: 0x1a202c, roughness: 0.5, metalness: 0.52 }));
    const steelMat = regMat(new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.32, metalness: 0.76 }));
    const trimMat = regMat(new THREE.MeshStandardMaterial({ color: accent, roughness: 0.28, metalness: 0.7 }));
    const clothMat = regMat(new THREE.MeshStandardMaterial({ color: isBoss ? 0x18101c : color, roughness: 0.85, metalness: 0.08, side: THREE.DoubleSide }));
    const eyeCol = affix ? affix.color : (isBoss || kind === 'enemy' ? 0xff453a : 0xfef08a);
    const eyeMat = new THREE.MeshBasicMaterial({ color: eyeCol });
    const woundMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, emissive: 0x450a0a, emissiveIntensity: 0.65, roughness: 0.25 });

    const leftLeg = new THREE.Group();
    const rightLeg = new THREE.Group();
    const leftArm = new THREE.Group();
    const rightArm = new THREE.Group();
    const head = new THREE.Group();
    const weaponPivot = new THREE.Group();
    const offhandPivot = new THREE.Group();
    const capePivot = new THREE.Group();
    const armorUpgradeGroup = new THREE.Group();
    const armorUpgradeMat = regMat(new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.28, metalness: 0.72, emissive: 0x075985, emissiveIntensity: 0.25 }));
    armorUpgradeGroup.visible = false;

    const relicOrbGroup = new THREE.Group();
    const relicMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xf59e0b, emissiveIntensity: 1.35, roughness: 0.2 });
    relicOrbGroup.visible = false;

    const woundGroup = new THREE.Group();
    woundGroup.visible = false;
    let breakableArmor = null;

    if (archetype === 'swarm') {
      // Detailed Abyssal Arachnid Rig: cephalothorax, segmented abdomen, 6 jointed legs, mandibles, dorsal crystal
      const thorax = new THREE.Mesh(new THREE.SphereGeometry(0.36 * scale, 10, 8), primaryMat);
      thorax.scale.set(1.05, 0.7, 1.15);
      thorax.position.set(0, 0.42 * scale, 0.14 * scale);
      thorax.castShadow = true;
      bodyPivot.add(thorax);

      const abdomen = new THREE.Mesh(new THREE.SphereGeometry(0.42 * scale, 10, 8), darkArmorMat);
      abdomen.scale.set(1.12, 0.82, 1.38);
      abdomen.position.set(0, 0.52 * scale, -0.44 * scale);
      abdomen.castShadow = true;
      bodyPivot.add(abdomen);

      for (let sp = 0; sp < 3; sp++) {
        const spine = new THREE.Mesh(new THREE.ConeGeometry(0.08 * scale, 0.28 * scale, 5), trimMat);
        spine.position.set(0, (0.78 - sp * 0.05) * scale, (-0.25 - sp * 0.22) * scale);
        spine.rotation.x = -0.45;
        bodyPivot.add(spine);
      }

      const crystalGrp = new THREE.Group();
      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.24 * scale, 0),
        new THREE.MeshStandardMaterial({ color: accent, emissive: color, emissiveIntensity: 1.25, roughness: 0.18 })
      );
      crystal.position.set(0, 0.84 * scale, -0.35 * scale);
      crystalGrp.add(crystal);
      bodyPivot.add(crystalGrp);
      breakableArmor = crystalGrp;

      for (let side = -1; side <= 1; side += 2) {
        const legGroup = side < 0 ? leftLeg : rightLeg;
        legGroup.position.set(side * 0.34 * scale, 0.36 * scale, 0);
        for (let j = -1; j <= 1; j++) {
          const upper = new THREE.Mesh(new THREE.BoxGeometry(0.3 * scale, 0.07 * scale, 0.08 * scale), primaryMat);
          upper.position.set(side * 0.16 * scale, 0.02 * scale, j * 0.26 * scale);
          upper.rotation.z = side * 0.45;
          legGroup.add(upper);

          const lower = new THREE.Mesh(new THREE.ConeGeometry(0.055 * scale, 0.36 * scale, 5), darkArmorMat);
          lower.position.set(side * 0.35 * scale, -0.16 * scale, j * 0.28 * scale);
          lower.rotation.z = side * (Math.PI - 0.28);
          legGroup.add(lower);
        }
        bodyPivot.add(legGroup);

        // Mandibles & multi-eyes
        const fang = new THREE.Mesh(new THREE.ConeGeometry(0.06 * scale, 0.26 * scale, 4), steelMat);
        fang.position.set(side * 0.18 * scale, 0.32 * scale, 0.55 * scale);
        fang.rotation.x = Math.PI * 0.46;
        fang.rotation.z = side * 0.28;
        bodyPivot.add(fang);

        for (let eIdx = 0; eIdx < 2; eIdx++) {
          const eye = new THREE.Mesh(new THREE.SphereGeometry((0.065 - eIdx * 0.02) * scale, 6, 6), eyeMat);
          eye.position.set(side * (0.12 + eIdx * 0.11) * scale, (0.48 + eIdx * 0.04) * scale, 0.5 * scale);
          bodyPivot.add(eye);
        }
      }

      const w1 = new THREE.Mesh(new THREE.BoxGeometry(0.22 * scale, 0.09 * scale, 0.32 * scale), woundMat);
      w1.position.set(0.18 * scale, 0.58 * scale, -0.15 * scale);
      woundGroup.add(w1);
      bodyPivot.add(woundGroup);

      return {
        root, bodyPivot, head, leftArm, rightArm, leftLeg, rightLeg, weaponPivot, offhandPivot,
        capePivot, armorUpgradeGroup, armorUpgradeMat, relicOrbGroup, relicMat, weaponGlowMats,
        woundGroup, breakableArmor, armorBroken: false, floatingParts,
        materialsForFlash: flashMats, hitFlashTimer: 0, walkPhase: Math.random() * 6, attackAnim: 0,
        recoilX: 0, recoilZ: 0, recoilVX: 0, recoilVZ: 0, archetype, primaryColor: color
      };
    }

    // ==================== HUMANOID / MONSTER / BOSS DETAILED RIG ====================
    // Detailed Legs: thigh + knee guard + greave + armored boot
    const buildLeg = (legGrp, side) => {
      legGrp.position.set(side * 0.19 * scale, 0.58 * scale, 0);
      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.125 * scale, 0.11 * scale, 0.3 * scale, 8), darkArmorMat);
      thigh.position.y = -0.14 * scale;
      thigh.castShadow = true;
      legGrp.add(thigh);

      const knee = new THREE.Mesh(new THREE.BoxGeometry(0.16 * scale, 0.11 * scale, 0.16 * scale), steelMat);
      knee.position.set(0, -0.28 * scale, 0.04 * scale);
      legGrp.add(knee);

      const greave = new THREE.Mesh(new THREE.CylinderGeometry(0.115 * scale, 0.135 * scale, 0.28 * scale, 8), primaryMat);
      greave.position.y = -0.43 * scale;
      greave.castShadow = true;
      legGrp.add(greave);

      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.17 * scale, 0.11 * scale, 0.27 * scale), darkArmorMat);
      boot.position.set(0, -0.54 * scale, 0.05 * scale);
      boot.castShadow = true;
      legGrp.add(boot);
      bodyPivot.add(legGrp);
    };
    buildLeg(leftLeg, -1);
    buildLeg(rightLeg, 1);

    // Waist, Belt & Tassets (escarcelas)
    const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.31 * scale, 0.29 * scale, 0.22 * scale, 8), darkArmorMat);
    waist.position.y = 0.65 * scale;
    bodyPivot.add(waist);

    const beltBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.2 * scale, 0.14 * scale, 0.1 * scale), trimMat);
    beltBuckle.position.set(0, 0.65 * scale, 0.31 * scale);
    bodyPivot.add(beltBuckle);

    for (let s = -1; s <= 1; s += 2) {
      const tasset = new THREE.Mesh(new THREE.BoxGeometry(0.14 * scale, 0.28 * scale, 0.32 * scale), steelMat);
      tasset.position.set(s * 0.34 * scale, 0.56 * scale, 0);
      tasset.rotation.z = s * -0.18;
      tasset.castShadow = true;
      bodyPivot.add(tasset);
    }

    // Sculpted Torso + Cuirass + Gorget
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.41 * scale, 0.31 * scale, 0.66 * scale, 8), primaryMat);
    torso.position.y = 1.05 * scale;
    torso.castShadow = true;
    bodyPivot.add(torso);

    const breastplate = new THREE.Mesh(new THREE.BoxGeometry(0.54 * scale, 0.46 * scale, 0.22 * scale), steelMat);
    breastplate.position.set(0, 1.08 * scale, 0.22 * scale);
    breastplate.castShadow = true;
    bodyPivot.add(breastplate);

    const chestTrim = new THREE.Mesh(new THREE.OctahedronGeometry(0.13 * scale, 0), trimMat);
    chestTrim.scale.set(1.2, 1.5, 0.55);
    chestTrim.position.set(0, 1.12 * scale, 0.34 * scale);
    bodyPivot.add(chestTrim);

    const gorget = new THREE.Mesh(new THREE.CylinderGeometry(0.26 * scale, 0.34 * scale, 0.14 * scale, 8), darkArmorMat);
    gorget.position.y = 1.4 * scale;
    bodyPivot.add(gorget);

    // Cape / Backpack Pivot
    capePivot.position.set(0, 1.34 * scale, -0.26 * scale);
    if (archetype === 'boticaria') {
      // Alchemist leather pack + glowing vials
      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.46 * scale, 0.52 * scale, 0.28 * scale), darkArmorMat);
      pack.position.set(0, -0.25 * scale, -0.12 * scale);
      pack.castShadow = true;
      capePivot.add(pack);
      const vialCols = [0xef4444, 0x22c55e, 0x38bdf8];
      vialCols.forEach((vc, idx) => {
        const vial = new THREE.Mesh(
          new THREE.CylinderGeometry(0.06 * scale, 0.06 * scale, 0.24 * scale, 6),
          new THREE.MeshStandardMaterial({ color: vc, emissive: vc, emissiveIntensity: 0.9 })
        );
        vial.position.set((-0.14 + idx * 0.14) * scale, 0.04 * scale, -0.14 * scale);
        capePivot.add(vial);
      });
    } else if (archetype === 'rastreacriptas') {
      // Twin flowing assassin scarves
      for (let s = -1; s <= 1; s += 2) {
        const scarf = new THREE.Mesh(new THREE.BoxGeometry(0.16 * scale, 0.85 * scale, 0.05 * scale), clothMat);
        scarf.position.set(s * 0.14 * scale, -0.42 * scale, -0.08 * scale);
        scarf.rotation.z = s * 0.14;
        scarf.rotation.x = 0.15;
        capePivot.add(scarf);
      }
    } else if (archetype === 'goblin') {
      // Bulging burlap loot sack + gold nuggets poking out
      const sackMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.88 });
      const sack = new THREE.Mesh(new THREE.SphereGeometry(0.32 * scale, 8, 7), sackMat);
      sack.scale.set(1.05, 1.25, 0.95);
      sack.position.set(0, -0.22 * scale, -0.18 * scale);
      sack.castShadow = true;
      capePivot.add(sack);
      const nuggetMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.9, metalness: 0.8, roughness: 0.2 });
      for (let ng = -1; ng <= 1; ng += 2) {
        const nugget = new THREE.Mesh(new THREE.OctahedronGeometry(0.1 * scale, 0), nuggetMat);
        nugget.position.set(ng * 0.11 * scale, 0.12 * scale, -0.16 * scale);
        capePivot.add(nugget);
      }
    } else {
      // Layered tattered cloak
      const cape = new THREE.Mesh(new THREE.BoxGeometry(0.68 * scale, 0.96 * scale, 0.06 * scale), clothMat);
      cape.position.set(0, -0.46 * scale, -0.06 * scale);
      cape.rotation.x = 0.14;
      cape.castShadow = true;
      capePivot.add(cape);
    }
    bodyPivot.add(capePivot);

    // Armor Upgrade Overlay (activated when equipping armor gear)
    for (let s = -1; s <= 1; s += 2) {
      const upgPauldron = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * scale, 0.28 * scale, 0.26 * scale, 6), armorUpgradeMat);
      upgPauldron.position.set(s * 0.52 * scale, 1.38 * scale, 0);
      upgPauldron.rotation.z = s * -0.4;
      armorUpgradeGroup.add(upgPauldron);

      const wingFin = new THREE.Mesh(new THREE.ConeGeometry(0.09 * scale, 0.34 * scale, 4), armorUpgradeMat);
      wingFin.position.set(s * 0.62 * scale, 1.56 * scale, -0.05 * scale);
      wingFin.rotation.z = s * -0.5;
      armorUpgradeGroup.add(wingFin);
    }
    const upgChest = new THREE.Mesh(new THREE.OctahedronGeometry(0.18 * scale, 0), armorUpgradeMat);
    upgChest.scale.set(1.3, 1.6, 0.5);
    upgChest.position.set(0, 1.12 * scale, 0.38 * scale);
    armorUpgradeGroup.add(upgChest);
    bodyPivot.add(armorUpgradeGroup);

    // Relic Orbit Group (activated when equipping relic gear)
    const relicCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.14 * scale, 0), relicMat);
    relicCrystal.position.set(0.55 * scale, 1.45 * scale, 0.2 * scale);
    relicOrbGroup.add(relicCrystal);
    const relicRing = new THREE.Mesh(new THREE.TorusGeometry(0.22 * scale, 0.025 * scale, 6, 14), relicMat);
    relicRing.position.copy(relicCrystal.position);
    relicOrbGroup.add(relicRing);
    bodyPivot.add(relicOrbGroup);

    // Visible Battle Wounds (shown below 72% HP)
    const woundSpecs = [
      [0.14, 1.15, 0.34, 0.22, 0.07, 0.45],
      [-0.18, 0.96, 0.33, 0.24, 0.07, -0.55],
      [0.36, 1.12, 0.14, 0.08, 0.22, 0.3]
    ];
    woundSpecs.forEach(([wx, wy, wz, sx, sy, rz]) => {
      const slash = new THREE.Mesh(new THREE.BoxGeometry(sx * scale, sy * scale, 0.06 * scale), woundMat);
      slash.position.set(wx * scale, wy * scale, wz * scale);
      slash.rotation.z = rz;
      woundGroup.add(slash);
    });
    bodyPivot.add(woundGroup);

    // ==================== DETAILED HEAD & HELM / HAT / CROWN ====================
    head.position.set(0, 1.62 * scale, 0);
    const skull = new THREE.Mesh(new THREE.OctahedronGeometry(0.27 * scale, 1), darkArmorMat);
    skull.castShadow = true;
    head.add(skull);

    for (let s = -1; s <= 1; s += 2) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.044 * scale, 6, 6), eyeMat);
      eye.position.set(s * 0.095 * scale, 0.02 * scale, 0.23 * scale);
      head.add(eye);
    }

    if (archetype === 'bestia_ceniza') {
      const mane = new THREE.Mesh(new THREE.ConeGeometry(0.38 * scale, 0.42 * scale, 6), trimMat);
      mane.position.set(0, 0.12 * scale, -0.08 * scale);
      mane.rotation.x = 0.4;
      head.add(mane);
      const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.28 * scale, 0.1 * scale, 0.34 * scale), darkArmorMat);
      jaw.position.set(0, -0.1 * scale, 0.18 * scale);
      head.add(jaw);
      for (let s = -1; s <= 1; s += 2) {
        const claw = new THREE.Mesh(new THREE.ConeGeometry(0.05 * scale, 0.28 * scale, 4), trimMat);
        claw.position.set(s * 0.42 * scale, 0.55 * scale, 0.35 * scale);
        claw.rotation.x = 1.2;
        bodyPivot.add(claw);
      }
    } else if (archetype === 'cenizero') {
      const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.28 * scale, 0.31 * scale, 0.42 * scale, 8), steelMat);
      helm.position.y = 0.04 * scale;
      head.add(helm);
      const visorGlow = new THREE.Mesh(
        new THREE.BoxGeometry(0.32 * scale, 0.055 * scale, 0.1 * scale),
        new THREE.MeshBasicMaterial({ color: 0xfb923c })
      );
      visorGlow.position.set(0, 0.03 * scale, 0.27 * scale);
      head.add(visorGlow);
      const crest = new THREE.Mesh(new THREE.BoxGeometry(0.09 * scale, 0.22 * scale, 0.42 * scale), trimMat);
      crest.position.set(0, 0.32 * scale, -0.02 * scale);
      head.add(crest);
    } else if (archetype === 'rastreacriptas') {
      const hood = new THREE.Mesh(new THREE.ConeGeometry(0.35 * scale, 0.5 * scale, 7), primaryMat);
      hood.position.set(0, 0.18 * scale, -0.06 * scale);
      hood.rotation.x = -0.28;
      head.add(hood);
      const mask = new THREE.Mesh(new THREE.BoxGeometry(0.32 * scale, 0.18 * scale, 0.24 * scale), darkArmorMat);
      mask.position.set(0, -0.08 * scale, 0.15 * scale);
      head.add(mask);
    } else if (archetype === 'tejedor') {
      const miter = new THREE.Mesh(new THREE.ConeGeometry(0.28 * scale, 0.56 * scale, 6), primaryMat);
      miter.position.set(0, 0.26 * scale, -0.03 * scale);
      head.add(miter);
      const crown = new THREE.Mesh(new THREE.TorusGeometry(0.3 * scale, 0.035 * scale, 6, 16), trimMat);
      crown.rotation.x = Math.PI / 2;
      crown.position.y = 0.22 * scale;
      head.add(crown);
      floatingParts.push({ mesh: crown, axis: 'z', speed: 1.8 });
    } else if (archetype === 'boticaria') {
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.52 * scale, 0.54 * scale, 0.05 * scale, 12), darkArmorMat);
      brim.position.y = 0.15 * scale;
      head.add(brim);
      const hatCone = new THREE.Mesh(new THREE.ConeGeometry(0.28 * scale, 0.48 * scale, 9), primaryMat);
      hatCone.position.set(0, 0.38 * scale, -0.02 * scale);
      hatCone.rotation.x = -0.12;
      head.add(hatCone);
      // Brass goggles
      for (let s = -1; s <= 1; s += 2) {
        const goggle = new THREE.Mesh(
          new THREE.CylinderGeometry(0.085 * scale, 0.085 * scale, 0.08 * scale, 8),
          new THREE.MeshStandardMaterial({ color: 0x4ade80, emissive: 0x22c55e, emissiveIntensity: 1.0 })
        );
        goggle.rotation.x = Math.PI / 2;
        goggle.position.set(s * 0.11 * scale, 0.03 * scale, 0.25 * scale);
        head.add(goggle);
      }
      // Bandolier on chest
      const bandolier = new THREE.Mesh(new THREE.BoxGeometry(0.12 * scale, 0.72 * scale, 0.48 * scale), darkArmorMat);
      bandolier.position.set(0, 1.05 * scale, 0.03 * scale);
      bandolier.rotation.z = 0.58;
      bodyPivot.add(bandolier);
    } else if (archetype === 'pielcambiante') {
      const hood = new THREE.Mesh(new THREE.ConeGeometry(0.34 * scale, 0.42 * scale, 7), primaryMat);
      hood.position.set(0, 0.16 * scale, -0.04 * scale);
      head.add(hood);
      const moss = new THREE.Mesh(new THREE.BoxGeometry(0.5 * scale, 0.7 * scale, 0.08 * scale), trimMat);
      moss.position.set(0, 0.95 * scale, -0.2 * scale);
      bodyPivot.add(moss);
    } else if (archetype === 'vigia') {
      const wrap = new THREE.Mesh(new THREE.BoxGeometry(0.42 * scale, 0.1 * scale, 0.16 * scale), darkArmorMat);
      wrap.position.set(0, -0.02 * scale, 0.16 * scale);
      head.add(wrap);
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.07 * scale, 0.07 * scale, 0.06 * scale, 8), trimMat);
      lens.rotation.x = Math.PI / 2;
      lens.position.set(0.12 * scale, 0.04 * scale, 0.24 * scale);
      head.add(lens);
    } else if (archetype === 'centinela') {
      const helm = new THREE.Mesh(new THREE.BoxGeometry(0.46 * scale, 0.28 * scale, 0.4 * scale), steelMat);
      helm.position.y = 0.06 * scale;
      head.add(helm);
      const crest = new THREE.Mesh(new THREE.BoxGeometry(0.08 * scale, 0.34 * scale, 0.08 * scale), trimMat);
      crest.position.set(0, 0.28 * scale, 0);
      head.add(crest);
    } else if (archetype === 'cantor') {
      const veil = new THREE.Mesh(new THREE.ConeGeometry(0.32 * scale, 0.5 * scale, 5), primaryMat);
      veil.position.set(0, 0.18 * scale, -0.02 * scale);
      head.add(veil);
    } else if (archetype === 'sin_maestro') {
      const patch = new THREE.Mesh(new THREE.BoxGeometry(0.22 * scale, 0.08 * scale, 0.08 * scale), trimMat);
      patch.position.set(-0.1 * scale, 0.08 * scale, 0.22 * scale);
      head.add(patch);
      const apron = new THREE.Mesh(new THREE.BoxGeometry(0.42 * scale, 0.5 * scale, 0.06 * scale), darkArmorMat);
      apron.position.set(0, 0.85 * scale, 0.2 * scale);
      bodyPivot.add(apron);
    } else if (archetype === 'boss1') {
      // Iron Jailer: barred cage helm + horns
      const cageHelm = new THREE.Mesh(new THREE.CylinderGeometry(0.3 * scale, 0.32 * scale, 0.45 * scale, 8), steelMat);
      cageHelm.position.y = 0.05 * scale;
      head.add(cageHelm);
      for (let b = -1; b <= 1; b++) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.04 * scale, 0.36 * scale, 0.05 * scale), darkArmorMat);
        bar.position.set(b * 0.1 * scale, 0.04 * scale, 0.31 * scale);
        head.add(bar);
      }
    } else if (archetype === 'boss2') {
      // Fungal Matriarch: giant glowing mushroom cap crown
      const cap = new THREE.Mesh(
        new THREE.ConeGeometry(0.62 * scale, 0.38 * scale, 10),
        new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x059669, emissiveIntensity: 0.9, roughness: 0.3 })
      );
      cap.position.y = 0.3 * scale;
      head.add(cap);
    } else if (archetype === 'boss3') {
      // Hollow Inquisitor: spiked crown + floating back iron halo
      const miter = new THREE.Mesh(new THREE.ConeGeometry(0.26 * scale, 0.55 * scale, 5), darkArmorMat);
      miter.position.y = 0.3 * scale;
      head.add(miter);
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(0.68 * scale, 0.05 * scale, 6, 18),
        new THREE.MeshStandardMaterial({ color: 0xc084fc, emissive: 0x9333ea, emissiveIntensity: 1.1 })
      );
      halo.position.set(0, 1.75 * scale, -0.35 * scale);
      bodyPivot.add(halo);
      floatingParts.push({ mesh: halo, axis: 'z', speed: 1.4 });
    } else if (archetype === 'boss4') {
      // Ash Devourer: magma horned crown + dorsal flame wings
      for (let s = -1; s <= 1; s += 2) {
        const bigHorn = new THREE.Mesh(new THREE.ConeGeometry(0.11 * scale, 0.58 * scale, 6), trimMat);
        bigHorn.position.set(s * 0.25 * scale, 0.32 * scale, 0.04 * scale);
        bigHorn.rotation.z = s * -0.55;
        bigHorn.rotation.x = 0.2;
        head.add(bigHorn);

        const wing = new THREE.Mesh(
          new THREE.BoxGeometry(0.12 * scale, 0.95 * scale, 0.42 * scale),
          new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 1.0 })
        );
        wing.position.set(s * 0.42 * scale, 1.45 * scale, -0.36 * scale);
        wing.rotation.z = s * -0.45;
        wing.rotation.y = s * 0.35;
        bodyPivot.add(wing);
      }
    } else if (archetype === 'arquitecto') {
      const monolith = new THREE.Mesh(new THREE.BoxGeometry(0.52 * scale, 0.52 * scale, 0.52 * scale), steelMat);
      monolith.position.y = 0.08 * scale;
      head.add(monolith);
      const core = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.2 * scale, 0),
        new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xd97706, emissiveIntensity: 1.4 })
      );
      core.position.set(0, 1.1 * scale, 0.36 * scale);
      bodyPivot.add(core);
      floatingParts.push({ mesh: core, axis: 'y', speed: 2.2 });
    } else if (archetype === 'tejedora') {
      const hood = new THREE.Mesh(new THREE.ConeGeometry(0.36 * scale, 0.54 * scale, 7), primaryMat);
      hood.position.set(0, 0.22 * scale, -0.05 * scale);
      head.add(hood);
      for (let k = 0; k < 4; k++) {
        const ang = (k / 4) * Math.PI * 2;
        const shard = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.12 * scale, 0),
          new THREE.MeshStandardMaterial({ color: 0xe9d5ff, emissive: 0xa855f7, emissiveIntensity: 1.4 })
        );
        shard.position.set(Math.cos(ang) * 0.65 * scale, 1.5 * scale, -0.25 * scale + Math.sin(ang) * 0.25 * scale);
        bodyPivot.add(shard);
        floatingParts.push({ mesh: shard, axis: 'y', speed: 2.5 });
      }
    }

    if (isBoss || kind === 'enemy') {
      const headVar = Math.abs(variantSeed) % 3;
      const backVar = Math.abs(variantSeed >> 4) % 3;

      if (archetype === 'acolyte') {
        const cultHood = new THREE.Mesh(new THREE.ConeGeometry(0.36 * scale, 0.58 * scale, 6), primaryMat);
        cultHood.position.set(0, 0.24 * scale, -0.04 * scale);
        cultHood.rotation.x = -0.18;
        head.add(cultHood);
        const mask = new THREE.Mesh(new THREE.BoxGeometry(0.28 * scale, 0.22 * scale, 0.14 * scale), trimMat);
        mask.position.set(0, -0.02 * scale, 0.22 * scale);
        head.add(mask);
      } else if (archetype === 'brute') {
        const heavyHelm = new THREE.Mesh(new THREE.BoxGeometry(0.46 * scale, 0.44 * scale, 0.46 * scale), steelMat);
        heavyHelm.position.y = 0.06 * scale;
        head.add(heavyHelm);
        const brow = new THREE.Mesh(new THREE.BoxGeometry(0.5 * scale, 0.1 * scale, 0.14 * scale), trimMat);
        brow.position.set(0, 0.16 * scale, 0.24 * scale);
        head.add(brow);
      } else if (archetype === 'pyre') {
        const pot = new THREE.Mesh(
          new THREE.DodecahedronGeometry(0.32 * scale, 0),
          new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 1.45, roughness: 0.2 })
        );
        pot.position.set(0, 1.12 * scale, -0.34 * scale);
        bodyPivot.add(pot);
        floatingParts.push({ mesh: pot, axis: 'y', speed: 3.5 });
      } else if (archetype === 'zombie') {
        head.rotation.z = 0.24;
        head.rotation.x = 0.12;
        eyeMat.color.setHex(0xa3e635);
        const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.22 * scale, 0.12 * scale, 0.2 * scale), darkArmorMat);
        jaw.position.set(0, -0.16 * scale, 0.14 * scale);
        head.add(jaw);
        const boneMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.72 });
        [0.92, 1.04, 1.16].forEach((ry) => {
          const rib = new THREE.Mesh(new THREE.BoxGeometry(0.42 * scale, 0.045 * scale, 0.06 * scale), boneMat);
          rib.position.set(0, ry * scale, 0.34 * scale);
          bodyPivot.add(rib);
        });
      } else if (archetype === 'vampire') {
        eyeMat.color.setHex(0xfb7185);
        const fangMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25 });
        for (let s = -1; s <= 1; s += 2) {
          const fang = new THREE.Mesh(new THREE.ConeGeometry(0.03 * scale, 0.11 * scale, 4), fangMat);
          fang.rotation.x = Math.PI;
          fang.position.set(s * 0.07 * scale, -0.1 * scale, 0.25 * scale);
          head.add(fang);
        }
        const collarMat = new THREE.MeshStandardMaterial({ color, roughness: 0.45, side: THREE.DoubleSide });
        const collar = new THREE.Mesh(
          new THREE.CylinderGeometry(0.44 * scale, 0.24 * scale, 0.36 * scale, 7, 1, true, Math.PI * 0.65, Math.PI * 1.7),
          collarMat
        );
        collar.position.set(0, 1.54 * scale, -0.04 * scale);
        bodyPivot.add(collar);
      } else if (archetype === 'werewolf') {
        eyeMat.color.setHex(0xf97316);
        const snout = new THREE.Mesh(new THREE.BoxGeometry(0.24 * scale, 0.18 * scale, 0.32 * scale), darkArmorMat);
        snout.position.set(0, -0.05 * scale, 0.26 * scale);
        head.add(snout);
        for (let s = -1; s <= 1; s += 2) {
          const ear = new THREE.Mesh(new THREE.ConeGeometry(0.085 * scale, 0.32 * scale, 4), primaryMat);
          ear.position.set(s * 0.17 * scale, 0.28 * scale, -0.02 * scale);
          ear.rotation.z = s * -0.18;
          head.add(ear);
        }
        for (let sp = 0; sp < 3; sp++) {
          const mane = new THREE.Mesh(new THREE.ConeGeometry(0.11 * scale, 0.34 * scale, 5), darkArmorMat);
          mane.position.set(0, (1.42 - sp * 0.16) * scale, -0.34 * scale);
          mane.rotation.x = -0.6;
          bodyPivot.add(mane);
        }
      } else if (archetype === 'goblin') {
        eyeMat.color.setHex(0xfef08a);
        for (let s = -1; s <= 1; s += 2) {
          const gEar = new THREE.Mesh(new THREE.ConeGeometry(0.075 * scale, 0.38 * scale, 4), primaryMat);
          gEar.position.set(s * 0.32 * scale, 0.04 * scale, 0.02 * scale);
          gEar.rotation.z = s * -1.25;
          head.add(gEar);
        }
        const bandana = new THREE.Mesh(new THREE.ConeGeometry(0.29 * scale, 0.32 * scale, 6), clothMat);
        bandana.position.set(0, 0.22 * scale, -0.04 * scale);
        bandana.rotation.x = -0.25;
        head.add(bandana);
      } else if (archetype === 'stalker') {
        if (headVar === 0) {
          for (let s = -1; s <= 1; s += 2) {
            const horn = new THREE.Mesh(new THREE.ConeGeometry(0.065 * scale, 0.34 * scale, 5), trimMat);
            horn.position.set(s * 0.21 * scale, 0.24 * scale, 0.04 * scale);
            horn.rotation.z = s * -0.45;
            head.add(horn);
          }
        } else if (headVar === 1) {
          for (let s = -1; s <= 1; s += 2) {
            const ramHorn = new THREE.Mesh(new THREE.ConeGeometry(0.075 * scale, 0.36 * scale, 5), steelMat);
            ramHorn.position.set(s * 0.18 * scale, 0.12 * scale, 0.22 * scale);
            ramHorn.rotation.x = Math.PI * 0.35;
            head.add(ramHorn);
          }
        } else {
          const ironCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.28 * scale, 0.24 * scale, 0.22 * scale, 6), steelMat);
          ironCrown.position.y = 0.2 * scale;
          head.add(ironCrown);
        }

        if (backVar === 1) {
          const banner = new THREE.Mesh(new THREE.CylinderGeometry(0.03 * scale, 0.03 * scale, 0.85 * scale, 5), steelMat);
          banner.position.set(0, 1.55 * scale, -0.32 * scale);
          bodyPivot.add(banner);
          const pennant = new THREE.Mesh(new THREE.BoxGeometry(0.28 * scale, 0.36 * scale, 0.04 * scale), clothMat);
          pennant.position.set(0, 1.82 * scale, -0.34 * scale);
          bodyPivot.add(pennant);
        } else if (backVar === 2) {
          for (let sp = 0; sp < 2; sp++) {
            const bSpike = new THREE.Mesh(new THREE.ConeGeometry(0.07 * scale, 0.34 * scale, 4), trimMat);
            bSpike.position.set((sp === 0 ? -0.16 : 0.16) * scale, 1.32 * scale, -0.32 * scale);
            bSpike.rotation.x = -0.55;
            bodyPivot.add(bSpike);
          }
        }

        if (floorNum === 2) {
          const shroom = new THREE.Mesh(
            new THREE.ConeGeometry(0.22 * scale, 0.16 * scale, 7),
            new THREE.MeshStandardMaterial({ color: 0x4ade80, emissive: 0x16a34a, emissiveIntensity: 0.9 })
          );
          shroom.position.set(-0.26 * scale, 1.42 * scale, 0.05 * scale);
          bodyPivot.add(shroom);
        } else if (floorNum === 3) {
          const boneSpike = new THREE.Mesh(new THREE.ConeGeometry(0.08 * scale, 0.36 * scale, 5), trimMat);
          boneSpike.position.set(-0.34 * scale, 1.38 * scale, -0.15 * scale);
          boneSpike.rotation.x = -0.5;
          bodyPivot.add(boneSpike);
        }
      }
    }
    bodyPivot.add(head);

    // ==================== ARMS, PAULDRONS & GAUNTLETS ====================
    const buildArm = (armGrp, side) => {
      armGrp.position.set(side * 0.49 * scale, 1.24 * scale, 0);
      const pauldronGrp = new THREE.Group();
      const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.21 * scale, 8, 6), isBoss ? trimMat : steelMat);
      pauldron.scale.set(1.25, 0.78, 1.15);
      pauldron.position.set(side * 0.03 * scale, 0.06 * scale, 0);
      pauldron.castShadow = true;
      pauldronGrp.add(pauldron);
      if (isBoss || archetype === 'cenizero' || archetype === 'stalker') {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.06 * scale, 0.24 * scale, 4), trimMat);
        spike.position.set(side * 0.12 * scale, 0.22 * scale, 0);
        spike.rotation.z = side * -0.4;
        pauldronGrp.add(spike);
      }
      armGrp.add(pauldronGrp);
      if (side > 0) breakableArmor = pauldronGrp;

      const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.095 * scale, 0.085 * scale, 0.26 * scale, 7), primaryMat);
      upperArm.position.y = -0.14 * scale;
      upperArm.castShadow = true;
      armGrp.add(upperArm);

      const gauntlet = new THREE.Mesh(new THREE.CylinderGeometry(0.1 * scale, 0.09 * scale, 0.24 * scale, 7), darkArmorMat);
      gauntlet.position.y = -0.36 * scale;
      gauntlet.castShadow = true;
      armGrp.add(gauntlet);
      bodyPivot.add(armGrp);
    };
    buildArm(leftArm, -1);
    buildArm(rightArm, 1);

    weaponPivot.position.set(0, -0.46 * scale, 0.08 * scale);
    rightArm.add(weaponPivot);
    offhandPivot.position.set(0, -0.46 * scale, 0.08 * scale);
    leftArm.add(offhandPivot);

    // ==================== SCULPTED WEAPONS & OFFHANDS ====================
    const makeGlowMat = (baseCol, emCol, emInt) => {
      const m = new THREE.MeshStandardMaterial({
        color: baseCol,
        emissive: emCol,
        emissiveIntensity: emInt,
        metalness: 0.75,
        roughness: 0.22
      });
      weaponGlowMats.push(m);
      return m;
    };

    if (archetype === 'cenizero' || archetype === 'arquitecto' || archetype === 'boss4') {
      // Sculpted Greatsword / Siege Blade: pommel + grip + horned guard + fuller + beveled tip
      const bladeMat = makeGlowMat(0xe2e8f0, archetype === 'boss4' ? 0xf97316 : color, 0.65);
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.045 * scale, 0.045 * scale, 0.34 * scale, 6), darkArmorMat);
      grip.rotation.x = Math.PI * 0.44;
      grip.position.set(0, 0.02 * scale, 0.06 * scale);
      weaponPivot.add(grip);

      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.42 * scale, 0.08 * scale, 0.1 * scale), trimMat);
      guard.rotation.x = Math.PI * 0.44;
      guard.position.set(0, 0.14 * scale, 0.2 * scale);
      weaponPivot.add(guard);

      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.18 * scale, 1.05 * scale, 0.07 * scale), bladeMat);
      blade.rotation.x = Math.PI * 0.44;
      blade.position.set(0, 0.28 * scale, 0.68 * scale);
      blade.castShadow = true;
      weaponPivot.add(blade);

      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.11 * scale, 0.3 * scale, 4), bladeMat);
      tip.rotation.x = Math.PI * 0.44;
      tip.position.set(0, 0.38 * scale, 1.24 * scale);
      weaponPivot.add(tip);

      if (archetype === 'cenizero') {
        // Tower Shield with metal rim and glowing boss
        const shieldBody = new THREE.Mesh(new THREE.BoxGeometry(0.1 * scale, 0.82 * scale, 0.58 * scale), steelMat);
        shieldBody.position.set(-0.14 * scale, 0.1 * scale, 0.14 * scale);
        shieldBody.castShadow = true;
        offhandPivot.add(shieldBody);
        const rim = new THREE.Mesh(new THREE.BoxGeometry(0.12 * scale, 0.86 * scale, 0.1 * scale), trimMat);
        rim.position.set(-0.14 * scale, 0.1 * scale, 0.41 * scale);
        offhandPivot.add(rim);
        const bossEmblem = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.12 * scale, 0),
          makeGlowMat(accent, color, 0.9)
        );
        bossEmblem.position.set(-0.2 * scale, 0.1 * scale, 0.14 * scale);
        offhandPivot.add(bossEmblem);
      }
    } else if (archetype === 'rastreacriptas' || archetype === 'tejedora') {
      // Twin Curved Runic Daggers / Shadow Blades
      const dMat = makeGlowMat(0xe0f2fe, archetype === 'tejedora' ? 0xa855f7 : 0x0284c7, 0.85);
      const addDagger = (piv) => {
        const hilt = new THREE.Mesh(new THREE.BoxGeometry(0.2 * scale, 0.05 * scale, 0.06 * scale), trimMat);
        hilt.position.set(0, 0, 0.12 * scale);
        piv.add(hilt);
        const blade = new THREE.Mesh(new THREE.ConeGeometry(0.075 * scale, 0.68 * scale, 4), dMat);
        blade.rotation.x = Math.PI * 0.48;
        blade.position.set(0, 0.02 * scale, 0.42 * scale);
        piv.add(blade);
      };
      addDagger(weaponPivot);
      addDagger(offhandPivot);
    } else if (archetype === 'tejedor') {
      // Runic Staff + Floating Open Grimoire
      const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.045 * scale, 0.055 * scale, 1.65 * scale, 7), darkArmorMat);
      staff.position.set(0, 0.24 * scale, 0.22 * scale);
      staff.rotation.x = 0.22;
      weaponPivot.add(staff);

      const staffRing = new THREE.Mesh(new THREE.TorusGeometry(0.18 * scale, 0.03 * scale, 6, 14), trimMat);
      staffRing.position.set(0, 1.04 * scale, 0.4 * scale);
      weaponPivot.add(staffRing);

      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.15 * scale, 0), makeGlowMat(accent, color, 1.4));
      orb.position.copy(staffRing.position);
      weaponPivot.add(orb);
      floatingParts.push({ mesh: orb, axis: 'y', speed: 3.0 });

      // Floating open tome in offhand
      const tomeGrp = new THREE.Group();
      tomeGrp.position.set(-0.08 * scale, 0.18 * scale, 0.28 * scale);
      const pageMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xa855f7, emissiveIntensity: 0.75 });
      const pL = new THREE.Mesh(new THREE.BoxGeometry(0.22 * scale, 0.03 * scale, 0.3 * scale), pageMat);
      pL.position.x = -0.1 * scale;
      pL.rotation.z = 0.25;
      tomeGrp.add(pL);
      const pR = new THREE.Mesh(new THREE.BoxGeometry(0.22 * scale, 0.03 * scale, 0.3 * scale), pageMat);
      pR.position.x = 0.1 * scale;
      pR.rotation.z = -0.25;
      tomeGrp.add(pR);
      offhandPivot.add(tomeGrp);
    } else if (archetype === 'boticaria') {
      const flaskMat = makeGlowMat(0x4ade80, 0x16a34a, 1.25);
      const flask = new THREE.Mesh(new THREE.OctahedronGeometry(0.18 * scale, 1), flaskMat);
      flask.position.set(0, 0.04 * scale, 0.2 * scale);
      weaponPivot.add(flask);
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * scale, 0.07 * scale, 0.12 * scale, 6), trimMat);
      neck.position.set(0, 0.2 * scale, 0.2 * scale);
      weaponPivot.add(neck);

      // Glowing Alchemist Lantern
      const cage = new THREE.Mesh(new THREE.BoxGeometry(0.2 * scale, 0.28 * scale, 0.2 * scale), steelMat);
      cage.position.set(0, -0.06 * scale, 0.22 * scale);
      offhandPivot.add(cage);
      const core = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.1 * scale, 0),
        new THREE.MeshBasicMaterial({ color: 0x86efac })
      );
      core.position.copy(cage.position);
      offhandPivot.add(core);
    } else if (archetype === 'boss1') {
      // Iron Jailer: Twin-Headed Brazier Hammer
      const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * scale, 0.055 * scale, 1.65 * scale, 7), darkArmorMat);
      haft.rotation.x = Math.PI * 0.42;
      haft.position.set(0, 0.25 * scale, 0.5 * scale);
      weaponPivot.add(haft);
      const headBlk = new THREE.Mesh(new THREE.BoxGeometry(0.62 * scale, 0.34 * scale, 0.34 * scale), steelMat);
      headBlk.position.set(0, 0.44 * scale, 1.15 * scale);
      weaponPivot.add(headBlk);
      const brazierCore = new THREE.Mesh(new THREE.BoxGeometry(0.66 * scale, 0.14 * scale, 0.18 * scale), makeGlowMat(0xfdba74, 0xea580c, 1.3));
      brazierCore.position.copy(headBlk.position);
      weaponPivot.add(brazierCore);
    } else if (archetype === 'boss2' || archetype === 'boss3') {
      // Matriarch / Inquisitor Scythe-Staff
      const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.045 * scale, 0.05 * scale, 1.75 * scale, 7), darkArmorMat);
      haft.rotation.x = Math.PI * 0.4;
      haft.position.set(0, 0.25 * scale, 0.5 * scale);
      weaponPivot.add(haft);
      const scytheBlade = new THREE.Mesh(new THREE.ConeGeometry(0.14 * scale, 0.78 * scale, 4), makeGlowMat(0xe2e8f0, color, 1.1));
      scytheBlade.rotation.z = Math.PI * 0.48;
      scytheBlade.position.set(0.28 * scale, 0.46 * scale, 1.18 * scale);
      weaponPivot.add(scytheBlade);
    } else if (archetype === 'acolyte') {
      // Twisting shadow staff with corrupt orb
      const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.045 * scale, 0.055 * scale, 1.65 * scale, 6), darkArmorMat);
      staff.position.set(0, 0.25 * scale, 0.22 * scale);
      staff.rotation.x = 0.25;
      weaponPivot.add(staff);
      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.16 * scale, 0), makeGlowMat(accent, affix ? affix.color : 0xa855f7, 1.35));
      orb.position.set(0, 1.05 * scale, 0.42 * scale);
      weaponPivot.add(orb);
      floatingParts.push({ mesh: orb, axis: 'y', speed: 2.8 });
    } else if (archetype === 'brute') {
      // Heavy Two-Handed Maul / Greataxe
      const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.055 * scale, 0.06 * scale, 1.55 * scale, 7), darkArmorMat);
      haft.rotation.x = Math.PI * 0.42;
      haft.position.set(0, 0.22 * scale, 0.46 * scale);
      weaponPivot.add(haft);
      const maul = new THREE.Mesh(new THREE.BoxGeometry(0.52 * scale, 0.32 * scale, 0.32 * scale), makeGlowMat(0x94a3b8, affix ? affix.color : 0xd97706, 0.55));
      maul.position.set(0, 0.42 * scale, 1.08 * scale);
      maul.castShadow = true;
      weaponPivot.add(maul);
      const shield = new THREE.Mesh(new THREE.BoxGeometry(0.14 * scale, 0.78 * scale, 0.54 * scale), steelMat);
      shield.position.set(-0.14 * scale, 0.1 * scale, 0.12 * scale);
      offhandPivot.add(shield);
    } else if (archetype === 'pyre') {
      // Twin flaming daggers / torches
      const fMat = makeGlowMat(0xfdba74, 0xf97316, 1.45);
      const t1 = new THREE.Mesh(new THREE.ConeGeometry(0.12 * scale, 0.58 * scale, 5), fMat);
      t1.rotation.x = Math.PI * 0.45;
      t1.position.set(0, 0.04 * scale, 0.36 * scale);
      weaponPivot.add(t1);
      const t2 = t1.clone();
      offhandPivot.add(t2);
    } else if (archetype === 'zombie') {
      const rMat = makeGlowMat(0x94a3b8, affix ? affix.color : 0x65a30d, 0.45);
      const shard = new THREE.Mesh(new THREE.BoxGeometry(0.12 * scale, 0.72 * scale, 0.18 * scale), rMat);
      shard.position.set(0, 0.15 * scale, 0.36 * scale);
      shard.rotation.x = Math.PI * 0.42;
      weaponPivot.add(shard);
      const claw = new THREE.Mesh(new THREE.ConeGeometry(0.06 * scale, 0.38 * scale, 4), darkArmorMat);
      claw.rotation.x = Math.PI * 0.48;
      claw.position.set(0, 0.04 * scale, 0.28 * scale);
      offhandPivot.add(claw);
    } else if (archetype === 'vampire') {
      const rapierMat = makeGlowMat(0xfda4af, 0xe11d48, 1.1);
      const guard = new THREE.Mesh(new THREE.TorusGeometry(0.14 * scale, 0.025 * scale, 6, 12), trimMat);
      guard.position.set(0, 0.04 * scale, 0.16 * scale);
      weaponPivot.add(guard);
      const rapier = new THREE.Mesh(new THREE.CylinderGeometry(0.022 * scale, 0.035 * scale, 1.25 * scale, 6), rapierMat);
      rapier.rotation.x = Math.PI * 0.48;
      rapier.position.set(0, 0.18 * scale, 0.72 * scale);
      weaponPivot.add(rapier);
      const bloodOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.13 * scale, 0), rapierMat);
      bloodOrb.position.set(0, 0.12 * scale, 0.25 * scale);
      offhandPivot.add(bloodOrb);
      floatingParts.push({ mesh: bloodOrb, axis: 'y', speed: 3.2 });
    } else if (archetype === 'werewolf') {
      const clawMat = makeGlowMat(0xe2e8f0, affix ? affix.color : 0xf97316, 0.65);
      const addClaws = (piv) => {
        [-0.07, 0, 0.07].forEach((cx) => {
          const cl = new THREE.Mesh(new THREE.ConeGeometry(0.04 * scale, 0.44 * scale, 4), clawMat);
          cl.rotation.x = Math.PI * 0.48;
          cl.position.set(cx * scale, 0.02 * scale, 0.32 * scale);
          piv.add(cl);
        });
      };
      addClaws(weaponPivot);
      addClaws(offhandPivot);
    } else if (archetype === 'goblin') {
      const scimMat = makeGlowMat(0xe2e8f0, affix ? affix.color : 0xfacc15, 0.6);
      const scim = new THREE.Mesh(new THREE.BoxGeometry(0.08 * scale, 0.66 * scale, 0.16 * scale), scimMat);
      scim.position.set(0, 0.14 * scale, 0.34 * scale);
      scim.rotation.x = Math.PI * 0.38;
      weaponPivot.add(scim);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.08 * scale, 0.24 * scale, 4), scimMat);
      tip.position.set(0, 0.28 * scale, 0.66 * scale);
      tip.rotation.x = Math.PI * 0.28;
      weaponPivot.add(tip);
      const dirk = new THREE.Mesh(new THREE.ConeGeometry(0.055 * scale, 0.42 * scale, 4), steelMat);
      dirk.rotation.x = Math.PI * 0.48;
      dirk.position.set(0, 0.02 * scale, 0.28 * scale);
      offhandPivot.add(dirk);
    } else if (archetype === 'bestia_ceniza') {
      for (let s = -1; s <= 1; s += 2) {
        const paw = new THREE.Mesh(new THREE.BoxGeometry(0.16 * scale, 0.1 * scale, 0.28 * scale), darkArmorMat);
        paw.position.set(s * 0.05 * scale, 0.02 * scale, 0.22 * scale);
        (s < 0 ? offhandPivot : weaponPivot).add(paw);
        for (let c = -1; c <= 1; c++) {
          const nail = new THREE.Mesh(new THREE.ConeGeometry(0.03 * scale, 0.16 * scale, 4), trimMat);
          nail.rotation.x = 1.2;
          nail.position.set(s * 0.05 * scale + c * 0.04 * scale, 0.02 * scale, 0.36 * scale);
          (s < 0 ? offhandPivot : weaponPivot).add(nail);
        }
      }
    } else if (archetype === 'pielcambiante') {
      const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.035 * scale, 0.04 * scale, 1.15 * scale, 6), darkArmorMat);
      staff.rotation.x = Math.PI * 0.42;
      staff.position.set(0, 0.16 * scale, 0.34 * scale);
      weaponPivot.add(staff);
      const bud = new THREE.Mesh(new THREE.SphereGeometry(0.1 * scale, 7, 7), trimMat);
      bud.position.set(0, 0.34 * scale, 0.72 * scale);
      weaponPivot.add(bud);
    } else if (archetype === 'vigia') {
      const bow = new THREE.Mesh(new THREE.TorusGeometry(0.34 * scale, 0.035 * scale, 6, 14, Math.PI), darkArmorMat);
      bow.rotation.z = Math.PI / 2;
      bow.position.set(0, 0.12 * scale, 0.28 * scale);
      weaponPivot.add(bow);
      const string = new THREE.Mesh(new THREE.BoxGeometry(0.02 * scale, 0.62 * scale, 0.02 * scale), trimMat);
      string.position.set(0, 0.12 * scale, 0.28 * scale);
      weaponPivot.add(string);
    } else if (archetype === 'centinela') {
      const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.045 * scale, 0.05 * scale, 0.9 * scale, 6), darkArmorMat);
      haft.rotation.x = Math.PI * 0.4;
      haft.position.set(0, 0.12 * scale, 0.3 * scale);
      weaponPivot.add(haft);
      const headW = new THREE.Mesh(new THREE.BoxGeometry(0.28 * scale, 0.16 * scale, 0.16 * scale), steelMat);
      headW.position.set(0, 0.28 * scale, 0.62 * scale);
      weaponPivot.add(headW);
      const shield = new THREE.Mesh(new THREE.BoxGeometry(0.1 * scale, 0.62 * scale, 0.48 * scale), steelMat);
      shield.position.set(0, 0.08 * scale, 0.12 * scale);
      offhandPivot.add(shield);
    } else if (archetype === 'cantor') {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.05 * scale, 0.7 * scale, 0.08 * scale), makeGlowMat(0xf8fafc, 0xe2e8f0, 0.4));
      blade.rotation.x = Math.PI * 0.4;
      blade.position.set(0, 0.16 * scale, 0.32 * scale);
      weaponPivot.add(blade);
      const bell = new THREE.Mesh(new THREE.OctahedronGeometry(0.1 * scale, 0), trimMat);
      bell.position.set(0, 0.1 * scale, 0.16 * scale);
      offhandPivot.add(bell);
    } else if (archetype === 'sin_maestro') {
      const shard = new THREE.Mesh(new THREE.ConeGeometry(0.07 * scale, 0.46 * scale, 4), makeGlowMat(0x94a3b8, 0xf97316, 0.35));
      shard.rotation.x = 0.7;
      shard.position.set(0, 0.08 * scale, 0.24 * scale);
      weaponPivot.add(shard);
      const scrap = new THREE.Mesh(new THREE.BoxGeometry(0.22 * scale, 0.28 * scale, 0.06 * scale), darkArmorMat);
      scrap.position.set(0.02 * scale, 0.02 * scale, 0.12 * scale);
      offhandPivot.add(scrap);
    } else {
      // Procedural Stalker Weapons (variantSeed)
      const wepVar = Math.abs(variantSeed >> 2) % 3;
      const wEm = affix ? affix.color : 0x991b1b;
      if (wepVar === 1) {
        // Bearded Battleaxe
        const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.04 * scale, 0.045 * scale, 1.15 * scale, 6), darkArmorMat);
        haft.rotation.x = Math.PI * 0.4;
        haft.position.set(0, 0.18 * scale, 0.38 * scale);
        weaponPivot.add(haft);
        const axeHead = new THREE.Mesh(new THREE.BoxGeometry(0.08 * scale, 0.42 * scale, 0.36 * scale), makeGlowMat(0xe2e8f0, wEm, 0.5));
        axeHead.position.set(0, 0.34 * scale, 0.78 * scale);
        axeHead.castShadow = true;
        weaponPivot.add(axeHead);
      } else if (wepVar === 2) {
        // Spiked Mace
        const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.04 * scale, 0.045 * scale, 1.0 * scale, 6), darkArmorMat);
        haft.rotation.x = Math.PI * 0.4;
        haft.position.set(0, 0.16 * scale, 0.35 * scale);
        weaponPivot.add(haft);
        const maceHead = new THREE.Mesh(new THREE.DodecahedronGeometry(0.2 * scale, 0), makeGlowMat(0x94a3b8, wEm, 0.6));
        maceHead.position.set(0, 0.3 * scale, 0.75 * scale);
        weaponPivot.add(maceHead);
      } else {
        // Jagged Cleaver
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.14 * scale, 0.88 * scale, 0.22 * scale), makeGlowMat(0xcbd5e1, wEm, 0.45));
        blade.position.set(0, 0.2 * scale, 0.4 * scale);
        blade.rotation.x = Math.PI * 0.4;
        blade.castShadow = true;
        weaponPivot.add(blade);
      }

      const buckler = new THREE.Mesh(new THREE.CylinderGeometry(0.28 * scale, 0.28 * scale, 0.08 * scale, 8), darkArmorMat);
      buckler.rotation.z = Math.PI / 2;
      buckler.position.set(-0.12 * scale, 0.05 * scale, 0.1 * scale);
      offhandPivot.add(buckler);
    }

    // Elite Affix Ground Aura or Boss Ground Ring
    if (affix) {
      const eRing = new THREE.Mesh(
        new THREE.RingGeometry(0.62 * scale, 0.8 * scale, 6),
        new THREE.MeshBasicMaterial({ color: affix.color, side: THREE.DoubleSide, transparent: true, opacity: 0.82 })
      );
      eRing.rotation.x = -Math.PI / 2;
      eRing.position.y = 0.05;
      root.add(eRing);
      floatingParts.push({ mesh: eRing, axis: 'z', speed: 1.6 });
    }
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.46 * Math.max(0.72, scale), 14),
      new THREE.MeshBasicMaterial({ color: 0x05060a, transparent: true, opacity: 0.4, depthWrite: false })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.03;
    shadow.renderOrder = 2;
    root.add(shadow);

    if (isBoss) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.9 * scale, 1.15 * scale, 28),
        new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.74 })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.05;
      root.add(ring);
    }

    return {
      root,
      bodyPivot,
      head,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
      weaponPivot,
      offhandPivot,
      capePivot,
      armorUpgradeGroup,
      armorUpgradeMat,
      relicOrbGroup,
      relicMat,
      weaponGlowMats,
      woundGroup,
      breakableArmor,
      armorBroken: false,
      floatingParts,
      materialsForFlash: flashMats,
      hitFlashTimer: 0,
      walkPhase: Math.random() * 6,
      attackAnim: 0,
      skillAnim: 0,
      dying: 0,
      swing: (archetype === 'vigia') ? 'bow'
        : (archetype === 'centinela' || archetype === 'arquitecto') ? 'hammer'
        : (archetype === 'tejedor' || archetype === 'pielcambiante' || archetype === 'boticaria') ? 'staff'
        : (archetype === 'rastreacriptas' || archetype === 'cantor' || archetype === 'sin_maestro') ? 'dagger'
        : (archetype === 'bestia_ceniza') ? 'beast'
        : (archetype === 'tejedora') ? 'fan'
        : 'cleave',
      recoilX: 0,
      recoilZ: 0,
      recoilVX: 0,
      recoilVZ: 0,
      archetype,
      primaryColor: color,
      groundShadow: shadow
    };
  }

  function buildGearPiece(item) {
    const col = (item && item.visualColor) || 0xfbbf24;
    const mat = new THREE.MeshStandardMaterial({
      color: col,
      emissive: col,
      emissiveIntensity: 0.72,
      metalness: 0.62,
      roughness: 0.28
    });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.45, roughness: 0.5 });
    const g = new THREE.Group();
    const s = (item && item.silhouette) || 'saber';
    const put = (geo, material, x, y, z) => {
      const m = new THREE.Mesh(geo, material);
      m.position.set(x, y, z);
      m.castShadow = true;
      g.add(m);
      return m;
    };
    if (s === 'axe') {
      put(new THREE.CylinderGeometry(0.035, 0.04, 0.85, 6), dark, 0, 0.05, 0).rotation.z = 0.55;
      put(new THREE.BoxGeometry(0.1, 0.34, 0.26), mat, 0.2, 0.32, 0);
    } else if (s === 'saber') {
      put(new THREE.BoxGeometry(0.06, 0.92, 0.08), mat, 0.05, 0.2, 0).rotation.z = 0.35;
      put(new THREE.BoxGeometry(0.28, 0.05, 0.08), dark, 0, -0.12, 0);
    } else if (s === 'dagger') {
      put(new THREE.ConeGeometry(0.07, 0.55, 4), mat, 0, 0.16, 0.12).rotation.x = 0.6;
      put(new THREE.TorusGeometry(0.09, 0.02, 5, 10), dark, 0, 0, 0);
    } else if (s === 'bloodblade') {
      put(new THREE.BoxGeometry(0.08, 0.7, 0.18), mat, 0, 0.18, 0).rotation.z = -0.4;
      put(new THREE.ConeGeometry(0.07, 0.28, 4), mat, -0.16, 0.48, 0).rotation.z = 0.8;
    } else if (s === 'staff') {
      put(new THREE.CylinderGeometry(0.035, 0.045, 1.15, 6), dark, 0, 0.15, 0);
      put(new THREE.OctahedronGeometry(0.16, 0), mat, 0, 0.78, 0);
      put(new THREE.TorusGeometry(0.2, 0.025, 5, 12), mat, 0, 0.78, 0).rotation.x = Math.PI / 2;
    } else if (s === 'greatsword') {
      put(new THREE.BoxGeometry(0.12, 1.15, 0.06), mat, 0, 0.28, 0);
      put(new THREE.BoxGeometry(0.42, 0.08, 0.1), dark, 0, -0.22, 0);
      put(new THREE.ConeGeometry(0.08, 0.22, 4), mat, 0, 0.9, 0);
    } else if (s === 'mail') {
      put(new THREE.TorusGeometry(0.22, 0.05, 6, 10), mat, -0.28, 0.35, 0).rotation.y = 0.6;
      put(new THREE.TorusGeometry(0.22, 0.05, 6, 10), mat, 0.28, 0.35, 0).rotation.y = -0.6;
    } else if (s === 'plate') {
      put(new THREE.BoxGeometry(0.55, 0.42, 0.22), mat, 0, 0.42, 0.12);
      put(new THREE.BoxGeometry(0.16, 0.16, 0.08), dark, 0, 0.48, 0.24);
    } else if (s === 'cloak') {
      const cloak = put(new THREE.BoxGeometry(0.7, 0.85, 0.06), mat, 0, 0.35, -0.28);
      cloak.material = mat;
    } else if (s === 'aegis') {
      put(new THREE.BoxGeometry(0.12, 0.7, 0.5), mat, 0.34, 0.4, 0.05);
      put(new THREE.OctahedronGeometry(0.1, 0), dark, 0.42, 0.4, 0.05);
    } else if (s === 'chalice') {
      put(new THREE.CylinderGeometry(0.12, 0.05, 0.28, 7), mat, 0, 0.7, 0);
      put(new THREE.CylinderGeometry(0.04, 0.04, 0.22, 6), dark, 0, 0.46, 0);
    } else if (s === 'amulet') {
      put(new THREE.TorusGeometry(0.16, 0.035, 6, 14), mat, 0, 0.55, 0.2);
      put(new THREE.OctahedronGeometry(0.1, 0), mat, 0, 0.38, 0.2);
    } else if (s === 'signet' || s === 'anillo') {
      put(new THREE.TorusGeometry(0.12, 0.04, 6, 12), mat, 0, 0.55, 0.18).rotation.x = Math.PI / 2;
      put(new THREE.BoxGeometry(0.1, 0.1, 0.04), dark, 0, 0.55, 0.24);
    } else if (s === 'colmillo' || s === 'garra') {
      put(new THREE.ConeGeometry(0.08, 0.42, 4), mat, 0, 0.4, 0.1).rotation.z = 0.4;
    } else if (s === 'ojo') {
      put(new THREE.SphereGeometry(0.14, 8, 8), mat, 0, 0.5, 0.12);
      put(new THREE.SphereGeometry(0.05, 6, 6), dark, 0, 0.5, 0.24);
    } else if (s === 'cuenta' || s === 'nudo') {
      put(new THREE.TorusGeometry(0.14, 0.04, 6, 10), mat, 0, 0.5, 0.1);
      put(new THREE.SphereGeometry(0.07, 6, 6), mat, 0.16, 0.5, 0.1);
    } else if (s === 'carbon' || s === 'lagrima') {
      put(new THREE.OctahedronGeometry(0.16, 0), mat, 0, 0.48, 0.12);
    } else {
      put(new THREE.BoxGeometry(0.2, 0.5, 0.08), mat, 0, 0.2, 0);
    }
    g.userData.silhouette = s;
    return g;
  }

  function applyGearVisuals(rig, equipment) {
    if (!rig || !equipment) return;
    if (rig.gearRoot) {
      rig.gearRoot.parent.remove(rig.gearRoot);
      disposeGroup(rig.gearRoot);
      rig.gearRoot = null;
    }
    const gearRoot = new THREE.Group();
    rig.root.add(gearRoot);
    rig.gearRoot = gearRoot;
    if (equipment.weapon) {
      const w = buildGearPiece(equipment.weapon);
      w.position.set(0.15, 0.85, 0.35);
      w.scale.setScalar(0.85);
      gearRoot.add(w);
    }
    if (equipment.armor) {
      const a = buildGearPiece(equipment.armor);
      a.position.set(0, 0.15, 0);
      gearRoot.add(a);
    }
    if (equipment.relic) {
      const r = buildGearPiece(equipment.relic);
      r.position.set(0, 1.85, 0);
      r.scale.setScalar(0.7);
      gearRoot.add(r);
    }
    if (equipment.amulet) {
      const am = buildGearPiece(equipment.amulet);
      am.position.set(0, 1.35, 0.22);
      am.scale.setScalar(0.55);
      gearRoot.add(am);
    }
    if (rig.weaponGlowMats && rig.weaponGlowMats.length > 0) {
      const wCol = equipment.weapon ? (equipment.weapon.visualColor || 0xf97316) : rig.primaryColor;
      const emInt = equipment.weapon ? 1.15 : 0.65;
      rig.weaponGlowMats.forEach((m) => {
        m.emissive.setHex(wCol);
        m.emissiveIntensity = emInt;
      });
    }
    if (rig.armorUpgradeGroup) {
      if (equipment.armor) {
        rig.armorUpgradeGroup.visible = true;
        const aCol = equipment.armor.visualColor || 0x38bdf8;
        rig.armorUpgradeMat.color.setHex(aCol);
        rig.armorUpgradeMat.emissive.setHex(aCol);
        rig.armorUpgradeMat.emissiveIntensity = 0.35;
      } else {
        rig.armorUpgradeGroup.visible = false;
      }
    }
    if (rig.relicOrbGroup) {
      if (equipment.relic) {
        rig.relicOrbGroup.visible = true;
        const rCol = equipment.relic.visualColor || 0xfbbf24;
        rig.relicMat.color.setHex(rCol);
        rig.relicMat.emissive.setHex(rCol);
      } else {
        rig.relicOrbGroup.visible = false;
      }
    }
  }

  function updateBattleDamageVisuals(rig, hpRatio, worldPos) {
    if (!rig) return false;
    if (rig.woundGroup) {
      rig.woundGroup.visible = hpRatio <= 0.72;
    }
    if (!rig.armorBroken && hpRatio <= 0.42 && rig.breakableArmor) {
      rig.armorBroken = true;
      rig.breakableArmor.visible = false;
      if (worldPos) spawnArmorShard(worldPos, rig.primaryColor || 0x94a3b8);
      return true;
    }
    if (rig.armorBroken && hpRatio > 0.55 && rig.breakableArmor) {
      rig.armorBroken = false;
      rig.breakableArmor.visible = true;
    }
    return false;
  }

  function triggerImpactRecoil(rig, worldKnockDir, rotY, strength = 1.0) {
    if (!rig || !worldKnockDir) return;
    // Transform world knockback direction into entity local space
    const c = Math.cos(-rotY);
    const s = Math.sin(-rotY);
    const lx = worldKnockDir.x * c - worldKnockDir.z * s;
    const lz = worldKnockDir.x * s + worldKnockDir.z * c;
    rig.recoilVX = (rig.recoilVX || 0) + lz * strength * 7.5;
    rig.recoilVZ = (rig.recoilVZ || 0) - lx * strength * 7.5;
  }

  function triggerHitFlash(rig, duration) {
    if (!rig) return;
    rig.hitFlashTimer = Math.max(rig.hitFlashTimer || 0, duration || 0.12);
  }

  function updateEntityAnimation(rig, speedMag, dt, state) {
    if (!rig) return;
    if (rig.groundShadow) {
      const h = Math.max(0, rig.root.position.y);
      rig.groundShadow.position.y = -h + 0.03;
      const s = Math.max(0.42, 1 - h * 0.32);
      rig.groundShadow.scale.set(s, s, 1);
      rig.groundShadow.material.opacity = 0.16 + 0.26 * s;
    }
    const isMoving = speedMag > 0.35;
    if (isMoving) {
      rig.walkPhase += dt * (4.8 + speedMag * 1.15);
    } else {
      rig.walkPhase += dt * 2.2;
    }

    // Spring-damper physical recoil update
    const kSpring = 140;
    const kDamp = 14;
    rig.recoilVX += (-kSpring * rig.recoilX - kDamp * rig.recoilVX) * dt;
    rig.recoilVZ += (-kSpring * rig.recoilZ - kDamp * rig.recoilVZ) * dt;
    rig.recoilX = Math.max(-0.55, Math.min(0.55, rig.recoilX + rig.recoilVX * dt));
    rig.recoilZ = Math.max(-0.55, Math.min(0.55, rig.recoilZ + rig.recoilVZ * dt));

    // Hit flash update
    if (rig.hitFlashTimer > 0) {
      rig.hitFlashTimer = Math.max(0, rig.hitFlashTimer - dt);
      const on = rig.hitFlashTimer > 0;
      for (const entry of rig.materialsForFlash) {
        if (on) {
          entry.mat.emissive.setHex(0xffffff);
          entry.mat.emissiveIntensity = 0.85;
        } else {
          entry.mat.emissive.copy(entry.baseEmissive);
          entry.mat.emissiveIntensity = entry.baseIntensity;
        }
      }
    }

    if (rig.attackAnim > 0) {
      rig.attackAnim = Math.max(0, rig.attackAnim - dt * 5.2);
    }

    // Rotate floating parts & equipped relic
    if (rig.floatingParts) {
      for (let i = 0; i < rig.floatingParts.length; i++) {
        const fp = rig.floatingParts[i];
        fp.mesh.rotation[fp.axis] += dt * fp.speed;
      }
    }
    if (rig.relicOrbGroup && rig.relicOrbGroup.visible) {
      rig.relicOrbGroup.rotation.y += dt * 2.2;
    }

    const s = Math.sin(rig.walkPhase);
    const c = Math.cos(rig.walkPhase);

    if (rig.archetype === 'swarm') {
      rig.bodyPivot.position.y = isMoving ? Math.abs(s) * 0.09 : Math.sin(rig.walkPhase) * 0.03;
      rig.bodyPivot.rotation.x = rig.recoilX * 0.6;
      rig.bodyPivot.rotation.z = rig.recoilZ * 0.6;
      rig.leftLeg.rotation.z = isMoving ? s * 0.28 : 0;
      rig.rightLeg.rotation.z = isMoving ? -s * 0.28 : 0;
      return;
    }

    // Walk / Idle leg & arm swing
    const legAmp = isMoving ? Math.min(0.68, speedMag * 0.085) : 0.03;
    rig.leftLeg.rotation.x = s * legAmp;
    rig.rightLeg.rotation.x = -s * legAmp;

    // Cape flutter
    if (rig.capePivot) {
      const targetCapeX = isMoving ? 0.25 + Math.abs(s) * 0.18 : 0.06 + s * 0.03;
      rig.capePivot.rotation.x += (targetCapeX - rig.capePivot.rotation.x) * Math.min(1, dt * 10);
    }

    // Body bob, lean + impact recoil
    const targetLean = (state && state.dashing) ? 0.38 : (isMoving ? Math.min(0.18, speedMag * 0.022) : 0);
    rig.bodyPivot.rotation.x += (targetLean - rig.bodyPivot.rotation.x) * Math.min(1, dt * 14);
    rig.bodyPivot.rotation.x += rig.recoilX;
    rig.bodyPivot.rotation.z = rig.recoilZ;
    rig.bodyPivot.position.y = isMoving ? Math.abs(c) * 0.07 : Math.sin(rig.walkPhase) * 0.025;
    if (rig.head) {
      rig.head.rotation.x = rig.recoilX * 0.85;
    }

    // Arm swing + attack / windup override
    if (state && state.windupProgress > 0) {
      const raise = Math.min(1, state.windupProgress) * 1.45;
      rig.rightArm.rotation.x = -raise;
      rig.leftArm.rotation.x = -raise * 0.5;
      rig.weaponPivot.rotation.x = -0.35;
    } else if (rig.dying > 0) {
      if (rig.deathPose == null) rig.dying = Math.max(0, rig.dying - dt);
      const p = Math.max(0, Math.min(1, rig.deathPose != null ? rig.deathPose : 1));
      const ease = p * p;
      const k = rig.swing || 'cleave';
      if (k === 'beast') {
        rig.bodyPivot.rotation.x = ease * 0.95;
        rig.bodyPivot.position.y = -0.32 * ease;
        rig.leftArm.rotation.x = 0.7 * ease;
        rig.rightArm.rotation.x = 0.7 * ease;
        if (rig.head) rig.head.rotation.x = 0.55 * ease;
      } else if (k === 'bow') {
        rig.bodyPivot.rotation.x = ease * 0.65;
        rig.bodyPivot.position.y = -0.22 * ease;
        rig.leftLeg.rotation.x = -0.85 * Math.min(1, p * 1.3);
        rig.leftArm.rotation.x = -0.4 * ease;
      } else if (k === 'staff' || k === 'fan') {
        rig.bodyPivot.rotation.z = Math.sin(p * Math.PI) * 0.45;
        rig.bodyPivot.rotation.x = ease * 1.1;
        rig.bodyPivot.position.y = -0.4 * ease;
        rig.weaponPivot.rotation.z = ease * 1.1;
      } else if (k === 'dagger') {
        rig.bodyPivot.rotation.z = ease * 0.95;
        rig.bodyPivot.rotation.x = ease * 0.45;
        rig.bodyPivot.position.y = -0.28 * ease;
        rig.rightArm.rotation.x = ease * 0.8;
      } else if (k === 'hammer') {
        rig.rightArm.rotation.x = -0.5 + ease * 1.3;
        rig.bodyPivot.rotation.x = ease * 1.25;
        rig.bodyPivot.position.y = -0.48 * ease;
      } else {
        rig.bodyPivot.rotation.x = ease * 1.2;
        rig.bodyPivot.position.y = -0.45 * ease;
        rig.rightArm.rotation.x = -0.15 - ease * 0.85;
        rig.leftLeg.rotation.x = 0.4 * ease;
        rig.rightLeg.rotation.x = -0.15 * ease;
      }
    } else if (rig.skillAnim > 0) {
      rig.skillAnim = Math.max(0, rig.skillAnim - dt * 2.4);
      const k = Math.sin(rig.skillAnim * Math.PI);
      rig.rightArm.rotation.x = -1.3 * k;
      rig.leftArm.rotation.x = -1.3 * k;
      rig.bodyPivot.position.y += 0.08 * k;
    } else if (rig.attackAnim > 0) {
      const swing = Math.sin(rig.attackAnim * Math.PI);
      const kind = rig.swing || 'cleave';
      if (kind === 'bow') {
        rig.leftArm.rotation.x = -1.1;
        rig.rightArm.rotation.x = -0.4 - swing * 0.8;
        rig.weaponPivot.rotation.z = -0.4;
      } else if (kind === 'hammer') {
        rig.rightArm.rotation.x = -1.6 + swing * 2.1;
        rig.weaponPivot.rotation.x = swing * 0.4;
        rig.leftArm.rotation.x = -0.4;
      } else if (kind === 'staff') {
        rig.rightArm.rotation.x = -0.2 - swing * 1.6;
        rig.rightArm.rotation.z = swing * 0.4;
        rig.weaponPivot.rotation.z = swing * 0.8;
      } else if (kind === 'dagger') {
        rig.rightArm.rotation.x = -0.3 - swing * 1.5;
        rig.leftArm.rotation.x = -0.3 - swing * 1.2;
      } else if (kind === 'beast') {
        rig.rightArm.rotation.x = -0.2 - swing * 1.4;
        rig.leftArm.rotation.x = -0.2 - swing * 1.4;
        rig.bodyPivot.rotation.x += swing * 0.35;
      } else if (kind === 'fan') {
        rig.rightArm.rotation.y = swing * 1.2;
        rig.leftArm.rotation.y = -swing * 1.2;
        rig.rightArm.rotation.x = -0.6;
      } else {
        rig.rightArm.rotation.x = -0.4 - swing * 1.35;
        rig.rightArm.rotation.y = (state && state.comboFlip ? -1 : 1) * swing * 0.65;
        rig.weaponPivot.rotation.x = swing * 0.7;
        rig.leftArm.rotation.x = swing * 0.45;
      }
    } else {
      rig.rightArm.rotation.x = -s * legAmp * 0.75;
      rig.rightArm.rotation.y = 0;
      rig.weaponPivot.rotation.x = 0;
      rig.leftArm.rotation.x = s * legAmp * 0.75;
    }
  }

  // ==================== VFX SYSTEM ====================
  function spawnBurst(pos, color, count = 10, opts = {}) {
    if (!vfxGroup) return;
    const scale = opts.scale || 1.0;
    const speed = opts.speed || 6.0;
    const up = opts.up || 3.8;
    const mat = new THREE.MeshBasicMaterial({ color });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(sharedParticleGeo, mat);
      m.position.copy(pos);
      m.position.y += opts.yOffset !== undefined ? opts.yOffset : 0.75;
      m.scale.setScalar((0.65 + Math.random() * 0.65) * scale);
      const ang = Math.random() * Math.PI * 2;
      const spd = (0.35 + Math.random() * 0.85) * speed;
      const vel = new THREE.Vector3(Math.cos(ang) * spd, up * (0.6 + Math.random() * 0.7), Math.sin(ang) * spd);
      vfxGroup.add(m);
      particles.push({ mesh: m, vel, life: 0.35 + Math.random() * 0.3, sharedMat: i > 0 });
    }
  }

  function spawnSlashArc(pos, facingAngle, radius, color, flipDir) {
    if (!vfxGroup) return;
    const geo = new THREE.RingGeometry(radius * 0.52, radius * 1.02, 18, 1, -Math.PI * 0.42, Math.PI * 0.84);
    const mat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos.x, 0.9, pos.z);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = facingAngle - Math.PI / 2;
    if (flipDir) mesh.scale.y = -1;
    vfxGroup.add(mesh);
    transientMeshes.push({
      mesh,
      life: 0.18,
      maxLife: 0.18,
      onUpdate: (t, prog) => {
        mesh.scale.x = 0.85 + prog * 0.3;
        mesh.scale.y = (flipDir ? -1 : 1) * (0.85 + prog * 0.3);
        mat.opacity = (1 - prog) * 0.92;
      }
    });
  }

  function spawnShockwaveRing(pos, maxRadius, color, dur = 0.36) {
    if (!vfxGroup) return;
    const geo = new THREE.RingGeometry(0.45, 0.78, 28);
    const mat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos.x, 0.12, pos.z);
    mesh.rotation.x = -Math.PI / 2;
    vfxGroup.add(mesh);
    transientMeshes.push({
      mesh,
      life: dur,
      maxLife: dur,
      onUpdate: (t, prog) => {
        const s = 0.4 + prog * (maxRadius / 0.78);
        mesh.scale.setScalar(s);
        mat.opacity = (1 - prog) * 0.88;
      }
    });
  }

  function spawnAfterimage(pos, rotY, color, scale = 1.0) {
    if (!vfxGroup) return;
    const geo = new THREE.CylinderGeometry(0.32 * scale, 0.42 * scale, 1.35 * scale, 8);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos.x, 0.75 * scale, pos.z);
    mesh.rotation.y = rotY;
    vfxGroup.add(mesh);
    transientMeshes.push({
      mesh,
      life: 0.22,
      maxLife: 0.22,
      onUpdate: (t, prog) => {
        mat.opacity = (1 - prog) * 0.48;
        mesh.scale.setScalar(1 - prog * 0.25);
      }
    });
  }

  function spawnBloodSpray(pos, dir, count = 10, opts = {}) {
    if (!vfxGroup) return;
    const baseDir = dir ? dir.clone().setY(0).normalize() : new THREE.Vector3(0, 0, 1);
    const col = opts.color || 0xb91c1c;
    const mat = new THREE.MeshBasicMaterial({ color: col });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(sharedBloodGeo, mat);
      m.position.copy(pos);
      m.position.y += opts.yOffset !== undefined ? opts.yOffset : (0.7 + Math.random() * 0.45);
      m.scale.setScalar(0.65 + Math.random() * 0.75);
      const spread = opts.spread !== undefined ? opts.spread : 2.6;
      const fwd = opts.forward !== undefined ? opts.forward : 4.2;
      const vel = new THREE.Vector3(
        baseDir.x * (fwd * (0.4 + Math.random() * 0.9)) + (Math.random() - 0.5) * spread,
        1.5 + Math.random() * (opts.up || 3.4),
        baseDir.z * (fwd * (0.4 + Math.random() * 0.9)) + (Math.random() - 0.5) * spread
      );
      vfxGroup.add(m);
      particles.push({
        mesh: m,
        vel,
        life: 0.45 + Math.random() * 0.25,
        sharedMat: i > 0,
        isBlood: true
      });
    }
  }

  function spawnBloodDecal(pos, size = 0.45) {
    if (!vfxGroup) return;
    const maxD = currentQuality.maxBloodDecals || 45;
    while (bloodDecals.length >= maxD) {
      const old = bloodDecals.shift();
      vfxGroup.remove(old);
      if (old.geometry) old.geometry.dispose();
      if (old.material) old.material.dispose();
    }
    const shades = [0x5c0a0a, 0x7f1d1d, 0x6b0f14];
    const col = shades[Math.floor(Math.random() * shades.length)];
    const mesh = new THREE.Mesh(
      new THREE.CircleGeometry(size, 10),
      new THREE.MeshBasicMaterial({
        color: col,
        transparent: true,
        opacity: 0.68,
        side: THREE.DoubleSide,
        depthWrite: false
      })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = Math.random() * Math.PI * 2;
    mesh.scale.set(0.8 + Math.random() * 0.55, 0.75 + Math.random() * 0.55, 1);
    mesh.position.set(pos.x, 0.022 + (bloodDecals.length % 5) * 0.001, pos.z);
    vfxGroup.add(mesh);
    bloodDecals.push(mesh);
  }

  function spawnArmorShard(pos, color) {
    if (!vfxGroup) return;
    const shard = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.14, 0.26),
      new THREE.MeshStandardMaterial({ color: color || 0x94a3b8, metalness: 0.75, roughness: 0.3 })
    );
    shard.position.set(pos.x, 1.35, pos.z);
    const ang = Math.random() * Math.PI * 2;
    const vel = new THREE.Vector3(Math.cos(ang) * 4.5, 4.6, Math.sin(ang) * 4.5);
    vfxGroup.add(shard);
    particles.push({ mesh: shard, vel, life: 0.95, sharedMat: false, isBlood: false });
  }

  function spawnHitSpark(pos, color) {
    if (!vfxGroup || !pos) return;
    const tex = getGlowSpriteTexture();
    const mat = new THREE.SpriteMaterial({
      map: tex,
      color: color || 0xfde68a,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(pos.x, (pos.y || 0) + 1.05, pos.z);
    sprite.scale.set(0.9, 0.9, 1);
    vfxGroup.add(sprite);
    transientMeshes.push({
      mesh: sprite,
      life: 0.16,
      maxLife: 0.16,
      onUpdate: (t, prog) => {
        const k = 1 + prog * 1.6;
        sprite.scale.set(0.85 * k, 0.85 * k, 1);
        mat.opacity = 1 - prog;
      }
    });
  }

  function spawnCorpseCollapse(rig, pos, knockDir, knockForce, isBoss) {
    if (!rig || !rig.root || !vfxGroup) return;
    if (rig.root.parent) rig.root.parent.remove(rig.root);
    vfxGroup.add(rig.root);
    rig.root.position.copy(pos);

    const kDir = knockDir ? knockDir.clone().setY(0).normalize() : new THREE.Vector3(0, 0, -1);
    const spd = Math.min(8.5, Math.max(2.5, (knockForce || 5) * (isBoss ? 0.35 : 0.65)));
    spawnBloodDecal(pos, isBoss ? 1.45 : 0.78);
    spawnBurst(pos, isBoss ? 0xfdba74 : 0x7f1d1d, isBoss ? 16 : 10, { speed: 6.5, up: 4.2, yOffset: 0.8 });
    spawnShockwaveRing(pos, isBoss ? 2.4 : 1.35, isBoss ? 0xf97316 : 0x991b1b, 0.28);

    corpses.push({
      root: rig.root,
      vel: new THREE.Vector3(kDir.x * spd, isBoss ? 2.4 : 3.1, kDir.z * spd),
      fallAxisX: kDir.z,
      fallAxisZ: -kDir.x,
      fallAngle: 0,
      life: 3.2,
      maxLife: 3.2
    });
  }

  function createLootDropMesh(dropType, item) {
    const grp = new THREE.Group();
    if (dropType === 'gold') {
      const coin = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.22, 0.07, 10),
        new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.9, metalness: 0.85, roughness: 0.2 })
      );
      coin.rotation.x = Math.PI / 2;
      coin.position.y = 0.28;
      grp.add(coin);
      return grp;
    }

    if (dropType === 'food') {
      const pack = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.24, 0.24),
        new THREE.MeshStandardMaterial({ color: 0x34d399, emissive: 0x059669, emissiveIntensity: 0.7, roughness: 0.4 })
      );
      pack.position.y = 0.25;
      grp.add(pack);
      return grp;
    }

    if (dropType === 'potion') {
      const pCol = (item && item.hex) || 0xef4444;
      const pMat = new THREE.MeshStandardMaterial({ color: pCol, emissive: pCol, emissiveIntensity: 1.05, roughness: 0.22, metalness: 0.2 });
      const iconGrp = new THREE.Group();
      iconGrp.position.y = 0.42;
      const body = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 1), pMat);
      iconGrp.add(body);
      const neck = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.08, 0.14, 6),
        new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.4, metalness: 0.6 })
      );
      neck.position.y = 0.22;
      iconGrp.add(neck);
      grp.add(iconGrp);
      grp.userData.iconGrp = iconGrp;
      return grp;
    }

    // Equipment Drop with rarity beam + miniature 3D model
    const rCol = (Cfg.RARITY_COLORS && item && Cfg.RARITY_COLORS[item.rarity]) || 0xfbbf24;
    const itemCol = (item && item.visualColor) || rCol;

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.48, 18),
      new THREE.MeshBasicMaterial({ color: rCol, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.04;
    grp.add(ring);

    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.22, 2.4, 8, 1, true),
      new THREE.MeshBasicMaterial({ color: rCol, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
    );
    beam.position.y = 1.25;
    grp.add(beam);

    const iconGrp = buildGearPiece(item || { silhouette: 'saber', visualColor: itemCol });
    iconGrp.position.y = 0.55;
    iconGrp.scale.setScalar(1.15);
    grp.add(iconGrp);
    grp.userData.iconGrp = iconGrp;
    return grp;
  }

  function updateVFX(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      p.vel.y -= 15 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += dt * 6;
      p.mesh.rotation.y += dt * 5;
      if (p.mesh.position.y < 0.08 && p.vel.y < 0) {
        if (p.isBlood) {
          p.isBlood = false;
          if (Math.random() < 0.48) {
            spawnBloodDecal(p.mesh.position, 0.24 + Math.random() * 0.26);
          }
        }
        p.mesh.position.y = 0.08;
        p.vel.y *= -0.36;
        p.vel.x *= 0.62;
        p.vel.z *= 0.62;
      }
      if (p.life <= 0) {
        vfxGroup.remove(p.mesh);
        if (!p.sharedMat && p.mesh.material) p.mesh.material.dispose();
        particles.splice(i, 1);
      }
    }

    for (let i = corpses.length - 1; i >= 0; i--) {
      const cp = corpses[i];
      cp.life -= dt;
      if (cp.root.position.y > 0.14 || cp.vel.y > 0) {
        cp.vel.y -= 18 * dt;
        cp.root.position.addScaledVector(cp.vel, dt);
        if (cp.root.position.y <= 0.14) {
          cp.root.position.y = 0.14;
          cp.vel.set(0, 0, 0);
        }
      }
      if (cp.fallAngle < Math.PI * 0.48) {
        cp.fallAngle = Math.min(Math.PI * 0.48, cp.fallAngle + dt * 4.4);
        cp.root.rotation.x = cp.fallAxisX * cp.fallAngle;
        cp.root.rotation.z = cp.fallAxisZ * cp.fallAngle;
      }
      if (cp.life < 0.55) {
        cp.root.position.y -= dt * 0.85;
      }
      if (cp.life <= 0) {
        vfxGroup.remove(cp.root);
        disposeGroup(cp.root);
        corpses.splice(i, 1);
      }
    }

    for (let i = transientMeshes.length - 1; i >= 0; i--) {
      const tm = transientMeshes[i];
      tm.life -= dt;
      const prog = Math.min(1, 1 - tm.life / tm.maxLife);
      if (tm.onUpdate) tm.onUpdate(tm.life, prog);
      if (tm.life <= 0) {
        vfxGroup.remove(tm.mesh);
        if (tm.mesh.geometry && !tm.mesh.geometry.userData.shared) tm.mesh.geometry.dispose();
        if (tm.mesh.material) tm.mesh.material.dispose();
        transientMeshes.splice(i, 1);
      }
    }

    if (damageFlashVal > 0) {
      damageFlashVal = Math.max(0, damageFlashVal - dt * 2.8);
      if (matComposite) matComposite.uniforms.uDamageFlash.value = damageFlashVal;
    }
  }

  function clearVFX() {
    while (particles.length > 0) {
      const p = particles.pop();
      vfxGroup.remove(p.mesh);
      if (!p.sharedMat && p.mesh.material) p.mesh.material.dispose();
    }
    while (transientMeshes.length > 0) {
      const tm = transientMeshes.pop();
      vfxGroup.remove(tm.mesh);
      if (tm.mesh.geometry && !tm.mesh.geometry.userData.shared) tm.mesh.geometry.dispose();
      if (tm.mesh.material) tm.mesh.material.dispose();
    }
    while (bloodDecals.length > 0) {
      const d = bloodDecals.pop();
      vfxGroup.remove(d);
      if (d.geometry) d.geometry.dispose();
      if (d.material) d.material.dispose();
    }
    while (corpses.length > 0) {
      const c = corpses.pop();
      vfxGroup.remove(c.root);
      disposeGroup(c.root);
    }
  }

  function disposeGroup(group) {
    if (!group) return;
    group.traverse((obj) => {
      if (obj.geometry && !obj.geometry.userData.shared) {
        obj.geometry.dispose();
      }
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m && !m.userData.shared) m.dispose();
        }
      }
    });
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
  }

  function updateLightsTracking(playerPos, elapsed) {
    if (dirLight && playerPos) {
      dirLight.position.set(playerPos.x + 11, 24, playerPos.z + 10);
      dirLight.target.position.set(playerPos.x, 0, playerPos.z);
      dirLight.target.updateMatrixWorld();
    }
    if (rimLight && playerPos) {
      rimLight.position.set(playerPos.x - 14, 12, playerPos.z - 9);
    }
    if (heroTorch && playerPos) {
      const flicker = Math.sin(elapsed * 11.3) * 0.12 + Math.sin(elapsed * 23.7) * 0.07;
      heroTorch.position.set(
        playerPos.x + Math.sin(elapsed * 5.2) * 0.06,
        Math.max(1.2, playerPos.y + 3.6),
        playerPos.z + Math.cos(elapsed * 4.7) * 0.06
      );
      heroTorch.intensity = 2.0 + flicker;
    }
  }

  function renderFrame() {
    if (!renderer || !scene || !camera) return;
    if (currentQuality.bloom && sceneRT && bloomRT_A && bloomRT_B) {
      renderer.setRenderTarget(sceneRT);
      renderer.clear();
      renderer.render(scene, camera);

      matBrightBlurH.uniforms.tDiffuse.value = sceneRT.texture;
      postQuad.material = matBrightBlurH;
      renderer.setRenderTarget(bloomRT_A);
      renderer.render(postScene, postCam);

      matBlurV.uniforms.tDiffuse.value = bloomRT_A.texture;
      postQuad.material = matBlurV;
      renderer.setRenderTarget(bloomRT_B);
      renderer.render(postScene, postCam);

      matComposite.uniforms.tScene.value = sceneRT.texture;
      matComposite.uniforms.tBloom.value = bloomRT_B.texture;
      postQuad.material = matComposite;
      renderer.setRenderTarget(null);
      renderer.render(postScene, postCam);
    } else {
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
    }
  }

  function createPetMesh(id, color) {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: color || 0xfbbf24,
      emissive: color || 0xfbbf24,
      emissiveIntensity: 0.7,
      roughness: 0.35
    });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.6 });
    if (id === 'polilla') {
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), mat);
      body.position.y = 0.7;
      g.add(body);
      const wingL = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.22), mat);
      wingL.position.set(-0.28, 0.75, 0);
      const wingR = wingL.clone();
      wingR.position.x = 0.28;
      g.add(wingL);
      g.add(wingR);
    } else if (id === 'larva') {
      for (let i = 0; i < 4; i++) {
        const seg = new THREE.Mesh(new THREE.SphereGeometry(0.14 - i * 0.02, 7, 7), i === 0 ? mat : dark);
        seg.position.set(0, 0.16, -i * 0.16);
        g.add(seg);
      }
    } else {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.22, 0.5), dark);
      body.position.y = 0.2;
      g.add(body);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.28, 5), mat);
      flame.position.set(0, 0.4, -0.1);
      g.add(flame);
    }
    return g;
  }

  window.Abismo.Graphics = {
    initGraphics,
    resize,
    applyQuality,
    getQuality: () => currentQuality,
    getScene: () => scene,
    getCamera: () => camera,
    getWorldGroup: () => worldGroup,
    getVfxGroup: () => vfxGroup,
    getLights: () => ({ hemiLight, dirLight, rimLight, heroTorch }),
    setRunTextureSeed,
    getBiomeTextures,
    getMagmaTexture,
    getGlowSpriteTexture,
    createEntityRig,
    applyGearVisuals,
    updateBattleDamageVisuals,
    triggerImpactRecoil,
    triggerHitFlash,
    updateEntityAnimation,
    spawnBurst,
    spawnHitSpark,
    buildGearPiece,
    spawnBloodSpray,
    spawnBloodDecal,
    spawnArmorShard,
    spawnCorpseCollapse,
    createLootDropMesh,
    createPetMesh,
    spawnSlashArc,
    spawnShockwaveRing,
    spawnAfterimage,
    updateVFX,
    clearVFX,
    disposeGroup,
    updateLightsTracking,
    triggerDamageFlash: (v = 0.85) => { damageFlashVal = Math.max(damageFlashVal, v); },
    renderFrame
  };
})();
