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
  const emblemTexCache = {};
  let texSeedOffset = 0;
  let magmaTex = null;
  let glowSpriteTex = null;
  let brushCanvasTex = null;
  let sharedParticleGeo = null;
  let sharedBloodGeo = null;

  function getBrushCanvasTex() {
    if (brushCanvasTex) return brushCanvasTex;
    const size = 128;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const n = seededNoise(x, y, 41);
        const shade = Math.floor(118 + (n - 0.5) * 28);
        const i = (y * size + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = shade;
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    brushCanvasTex = tex;
    return tex;
  }

  function makeToonMat(color, opts) {
    const o = opts || {};
    const cfg = {
      color: color !== undefined ? color : 0xffffff,
      roughness: o.roughness !== undefined ? o.roughness : 0.74,
      metalness: o.metalness !== undefined ? o.metalness : 0.08
    };
    if (o.map) cfg.map = o.map;
    if (o.bumpMap) {
      cfg.bumpMap = o.bumpMap;
      cfg.bumpScale = o.bumpScale || 0.06;
    } else if (!o.transparent && !o.flatBrushless) {
      cfg.bumpMap = getBrushCanvasTex();
      cfg.bumpScale = o.bumpScale !== undefined ? o.bumpScale : 0.006;
    }
    if (o.roughnessMap) cfg.roughnessMap = o.roughnessMap;
    if (o.emissive !== undefined) cfg.emissive = o.emissive;
    if (o.emissiveIntensity !== undefined) cfg.emissiveIntensity = o.emissiveIntensity;
    if (o.transparent) { cfg.transparent = true; cfg.opacity = o.opacity !== undefined ? o.opacity : 1.0; }
    if (o.side !== undefined) cfg.side = o.side;
    return new THREE.MeshStandardMaterial(cfg);
  }

  function makeMetalMat(color, opts) {
    const o = opts || {};
    return makeToonMat(color, Object.assign({
      metalness: o.metalness !== undefined ? o.metalness : 0.22,
      roughness: o.roughness !== undefined ? o.roughness : 0.58,
      bumpScale: 0.005
    }, o));
  }

  // Geometrías compartidas (escala 1). Cada rig solo las escala; el desecho
  // de un cadáver no las libera porque userData.shared está activo.
  const rigGeos = {};
  function rigGeo(key, build) {
    let g = rigGeos[key];
    if (!g) {
      g = build();
      g.userData.shared = true;
      if (g.computeVertexNormals) g.computeVertexNormals();
      rigGeos[key] = g;
    }
    return g;
  }
  function geoCyl(rt, rb, h, seg) {
    return rigGeo('c' + rt + '_' + rb + '_' + h + '_' + seg, () => new THREE.CylinderGeometry(rt, rb, h, seg));
  }
  function geoSph(r, w, h) {
    return rigGeo('s' + r + '_' + w + '_' + h, () => new THREE.SphereGeometry(r, w, h));
  }
  function geoLathe(key, pairs, seg) {
    return rigGeo('l' + key, () => new THREE.LatheGeometry(pairs.map((p) => new THREE.Vector2(p[0], p[1])), seg || 12));
  }
  function geoLatheArc(key, pairs, seg, phi0, phiLen) {
    return rigGeo('la' + key, () => new THREE.LatheGeometry(pairs.map((p) => new THREE.Vector2(p[0], p[1])), seg || 14, phi0, phiLen));
  }
  function geoArc(rt, rb, h, arc) {
    return rigGeo('a' + rt + '_' + rb + '_' + h + '_' + arc, () => new THREE.CylinderGeometry(rt, rb, h, 12, 1, true, -arc * 0.5, arc));
  }
  function geoCap(key, thetaLen) {
    return rigGeo('cap' + key + '_' + thetaLen, () => new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, thetaLen));
  }
  function geoSlice(key, phi0, phiLen, th0, thLen) {
    return rigGeo('sl' + key, () => new THREE.SphereGeometry(1, 18, 12, phi0, phiLen, th0, thLen));
  }
  function geoTorus(key, r, tube) {
    return rigGeo('to' + key, () => new THREE.TorusGeometry(r, tube, 6, 16));
  }

  function addInkOutline(mesh) {
    return mesh;
  }

  function getShieldEmblemTex(style, bgHex, emblemHex) {
    const key = `${style}_${bgHex}_${emblemHex}`;
    if (emblemTexCache[key]) return emblemTexCache[key];
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = '#18161a';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, 120, 120);
    ctx.fillStyle = emblemHex;
    if (style === 'cross') {
      ctx.fillRect(54, 16, 20, 96);
      ctx.fillRect(22, 42, 84, 20);
    } else if (style === 'chevron') {
      ctx.beginPath();
      ctx.moveTo(22, 32);
      ctx.lineTo(64, 96);
      ctx.lineTo(106, 32);
      ctx.lineTo(86, 32);
      ctx.lineTo(64, 68);
      ctx.lineTo(42, 32);
      ctx.closePath();
      ctx.fill();
    } else if (style === 'eyes') {
      for (let i = 0; i < 9; i++) {
        const ex = 22 + (i % 3) * 42;
        const ey = 24 + Math.floor(i / 3) * 38;
        ctx.fillStyle = '#ebe3d5';
        ctx.beginPath();
        ctx.ellipse(ex, ey, 11, 6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#151317';
        ctx.beginPath();
        ctx.arc(ex, ey, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.beginPath();
      ctx.arc(64, 56, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(52, 72, 24, 18);
      ctx.fillStyle = '#18161a';
      ctx.beginPath();
      ctx.arc(55, 55, 5, 0, Math.PI * 2);
      ctx.arc(73, 55, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.needsUpdate = true;
    emblemTexCache[key] = tex;
    return tex;
  }

  // Active VFX lists
  const particles = [];
  const transientMeshes = [];
  const bloodDecals = [];
  const corpses = [];

  function initGraphics(canvasEl) {
    canvas = canvasEl;
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(38, 1, 0.5, 180);

    worldGroup = new THREE.Group();
    scene.add(worldGroup);

    vfxGroup = new THREE.Group();
    scene.add(vfxGroup);

    hemiLight = new THREE.HemisphereLight(0x83948a, 0x1e1812, 0.44);
    scene.add(hemiLight);

    dirLight = new THREE.DirectionalLight(0xffcf87, 1.58);
    dirLight.position.set(12, 22, 8);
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
    dirLight.shadow.radius = 1.8;
    scene.add(dirLight);
    scene.add(dirLight.target);

    rimLight = new THREE.DirectionalLight(0x8ab3c9, 0.72);
    rimLight.position.set(-14, 11, -12);
    scene.add(rimLight);

    heroTorch = new THREE.PointLight(0xffa54f, 1.15, 16, 1.5);
    heroTorch.position.set(0, 3.4, 0);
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
        uThreshold: { value: 0.84 }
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
        uTexelSize: { value: new THREE.Vector2(1 / 1280, 1 / 800) },
        uBloomStrength: { value: 0.24 },
        uVignette: { value: 0.42 },
        uDamageFlash: { value: 0.0 }
      },
      vertexShader: vs,
      fragmentShader: [
        'uniform sampler2D tScene;',
        'uniform sampler2D tBloom;',
        'uniform vec2 uTexelSize;',
        'uniform float uBloomStrength;',
        'uniform float uVignette;',
        'uniform float uDamageFlash;',
        'varying vec2 vUv;',
        'vec4 evalQuad(sampler2D tex, vec2 uv, vec2 ts, vec2 sgn) {',
        '  vec3 m0 = vec3(0.0);',
        '  vec3 m1 = vec3(0.0);',
        '  for (int ix = 0; ix <= 2; ix++) {',
        '    for (int iy = 0; iy <= 2; iy++) {',
        '      vec2 off = vec2(float(ix) * sgn.x, float(iy) * sgn.y) * ts;',
        '      vec3 s = texture2D(tex, uv + off).rgb;',
        '      m0 += s;',
        '      m1 += s * s;',
        '    }',
        '  }',
        '  m0 /= 9.0;',
        '  vec3 v = abs(m1 / 9.0 - m0 * m0);',
        '  return vec4(m0, v.r + v.g + v.b);',
        '}',
        'vec3 oilPaint(sampler2D tex, vec2 uv, vec2 ts) {',
        '  vec4 q0 = evalQuad(tex, uv, ts, vec2(-1.0, -1.0));',
        '  vec4 q1 = evalQuad(tex, uv, ts, vec2( 1.0, -1.0));',
        '  vec4 q2 = evalQuad(tex, uv, ts, vec2(-1.0,  1.0));',
        '  vec4 q3 = evalQuad(tex, uv, ts, vec2( 1.0,  1.0));',
        '  vec4 best = q0;',
        '  if (q1.a < best.a) best = q1;',
        '  if (q2.a < best.a) best = q2;',
        '  if (q3.a < best.a) best = q3;',
        '  return best.rgb;',
        '}',
        'void main() {',
        '  vec2 centered = vUv - 0.5;',
        '  float dist = length(centered);',
        '  vec2 caOffset = centered * uDamageFlash * 0.018;',
        '  vec3 rawCol = vec3(',
        '    texture2D(tScene, vUv + caOffset).r,',
        '    texture2D(tScene, vUv).g,',
        '    texture2D(tScene, vUv - caOffset).b',
        '  );',
        '  vec3 brushCol = oilPaint(tScene, vUv, uTexelSize * 1.15);',
        '  vec3 col = mix(rawCol, brushCol, 0.12);',
        '  vec3 bloom = texture2D(tBloom, vUv).rgb;',
        '  col += bloom * uBloomStrength;',
        '  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));',
        '  vec3 shadowTint = col * vec3(0.84, 0.90, 0.96);',
        '  vec3 highTint = col * vec3(1.10, 1.02, 0.88);',
        '  col = mix(shadowTint, highTint, smoothstep(0.18, 0.74, luma));',
        '  vec3 sepiaTone = vec3(dot(col, vec3(0.393, 0.769, 0.189)), dot(col, vec3(0.349, 0.686, 0.168)), dot(col, vec3(0.272, 0.534, 0.131)));',
        '  float crimBoost = smoothstep(0.12, 0.32, col.r - max(col.g, col.b));',
        '  col = mix(col, sepiaTone, 0.14 * (1.0 - crimBoost));',
        '  col = smoothstep(0.015, 0.97, col);',
        '  float vig = smoothstep(0.30, 0.92, dist);',
        '  col *= mix(1.0, 1.0 - uVignette, vig);',
        '  col = mix(col, vec3(0.72, 0.04, 0.04), uDamageFlash * 0.30 * vig);',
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
    if (matComposite && matComposite.uniforms.uTexelSize) {
      matComposite.uniforms.uTexelSize.value.set(1 / rw, 1 / rh);
    }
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

    // Earth & mossy painterly base
    const earthR = Math.max(12, Math.floor(baseCol.r * 195));
    const earthG = Math.max(14, Math.floor(baseCol.g * 195));
    const earthB = Math.max(10, Math.floor(baseCol.b * 185));
    gMap.fillStyle = `rgb(${earthR},${earthG},${earthB})`;
    gMap.fillRect(0, 0, size, size);
    gBump.fillStyle = '#484848';
    gBump.fillRect(0, 0, size, size);
    gRough.fillStyle = '#cfcfcf';
    gRough.fillRect(0, 0, size, size);

    // Broad organic oil brushstrokes (soil, olive moss & damp puddles)
    for (let i = 0; i < 68; i++) {
      const bx = seededNoise(i, 1, floorNum * 13 + texSeedOffset) * size;
      const by = seededNoise(i, 2, floorNum * 13 + texSeedOffset) * size;
      const br = size * (0.06 + seededNoise(i, 3, floorNum + texSeedOffset) * 0.12);
      const isMoss = seededNoise(i, 4, floorNum + texSeedOffset) > 0.45;
      const isWet = seededNoise(i, 5, floorNum + texSeedOffset) > 0.72;
      if (isMoss) {
        const mr = Math.min(255, Math.floor(baseCol.r * 220 + accentCol.r * 45));
        const mg = Math.min(255, Math.floor(baseCol.g * 245 + accentCol.g * 38));
        const mb = Math.min(255, Math.floor(baseCol.b * 185 + 16));
        gMap.fillStyle = `rgba(${mr},${mg},${mb},0.34)`;
      } else {
        gMap.fillStyle = `rgba(${Math.floor(earthR * 0.72)},${Math.floor(earthG * 0.68)},${Math.floor(earthB * 0.6)},0.36)`;
      }
      gMap.beginPath();
      gMap.ellipse(bx, by, br * 1.4, br * 0.85, seededNoise(i, 6, floorNum) * Math.PI, 0, Math.PI * 2);
      gMap.fill();

      if (isWet) {
        gRough.fillStyle = 'rgba(72,72,72,0.48)';
        gRough.beginPath();
        gRough.arc(bx, by, br * 0.75, 0, Math.PI * 2);
        gRough.fill();
      }
    }

    // Irregular ruined flagstones inset into mossy earth
    const stoneRows = 4;
    const stoneCols = 4;
    const cellW = size / stoneCols;
    const rowH = size / stoneRows;
    for (let gy = 0; gy < stoneRows; gy++) {
      for (let gx = 0; gx < stoneCols; gx++) {
        const rnd = seededNoise(gx + 3, gy, floorNum * 17 + texSeedOffset);
        if (rnd < 0.24) continue; // organic earth/moss gap between ruined slabs
        const rnd2 = seededNoise(gx + 9, gy + 4, floorNum * 23 + texSeedOffset);
        const shade = 0.88 + rnd * 0.28;
        const r = Math.min(255, Math.floor((baseCol.r * 255 + 16 + (rnd2 - 0.5) * 18) * shade));
        const g = Math.min(255, Math.floor((baseCol.g * 255 + 14 + (rnd - 0.5) * 14) * shade));
        const b = Math.min(255, Math.floor((baseCol.b * 255 + 12 + (0.5 - rnd2) * 14) * shade));

        const cx = (gx + 0.5 + (rnd2 - 0.5) * 0.16) * cellW;
        const cy = (gy + 0.5 + (rnd - 0.5) * 0.16) * rowH;
        const hw = cellW * (0.31 + rnd * 0.11);
        const hh = rowH * (0.29 + rnd2 * 0.12);

        const drawPoly = (ctx2d) => {
          ctx2d.beginPath();
          ctx2d.moveTo(cx - hw * (0.85 + rnd * 0.25), cy - hh * (0.72 + rnd2 * 0.3));
          ctx2d.lineTo(cx + hw * (0.78 + rnd2 * 0.28), cy - hh * (0.88 + rnd * 0.18));
          ctx2d.lineTo(cx + hw * (0.94 + rnd * 0.14), cy + hh * (0.76 + rnd2 * 0.25));
          ctx2d.lineTo(cx - hw * (0.76 + rnd2 * 0.24), cy + hh * (0.9 + rnd * 0.16));
          ctx2d.closePath();
        };

        gMap.fillStyle = `rgb(${r},${g},${b})`;
        drawPoly(gMap);
        gMap.fill();

        gMap.strokeStyle = 'rgba(255, 240, 210, 0.14)';
        gMap.lineWidth = Math.max(1.2, size * 0.008);
        gMap.stroke();

        const bv = Math.floor(160 + rnd * 65);
        gBump.fillStyle = `rgb(${bv},${bv},${bv})`;
        drawPoly(gBump);
        gBump.fill();

        if (rnd > 0.62) {
          gMap.strokeStyle = 'rgba(18, 16, 14, 0.38)';
          gMap.lineWidth = 1.4;
          gMap.beginPath();
          gMap.moveTo(cx - hw * 0.3, cy - hh * 0.35);
          gMap.lineTo(cx + hw * 0.15, cy + hh * 0.08);
          gMap.lineTo(cx - hw * 0.08, cy + hh * 0.52);
          gMap.stroke();
        }
      }
    }

    // Painterly foliage, mineral speckles & weathered fissures
    const detailCount = Math.floor(size * 0.55);
    for (let i = 0; i < detailCount; i++) {
      const px = seededNoise(i, 1, floorNum + texSeedOffset) * size;
      const py = seededNoise(i, 2, floorNum + texSeedOffset) * size;
      const rad = 1 + seededNoise(i, 3, floorNum + texSeedOffset) * (size * 0.026);
      const isAccent = seededNoise(i, 4, floorNum + texSeedOffset) > 0.72;
      if (isAccent) {
        gMap.fillStyle = `rgba(${Math.floor(accentCol.r * 255)},${Math.floor(accentCol.g * 255)},${Math.floor(accentCol.b * 255)},0.24)`;
      } else {
        gMap.fillStyle = 'rgba(12,11,9,0.20)';
      }
      gMap.beginPath();
      gMap.arc(px, py, rad, 0, Math.PI * 2);
      gMap.fill();
    }

    // 2. Craggy Cliff & Ruined Stone Wall Texture (vertical rock strata + moss streaks)
    const wMap = document.createElement('canvas');
    const wBump = document.createElement('canvas');
    wMap.width = wBump.width = size;
    wMap.height = wBump.height = size;
    const gwMap = wMap.getContext('2d');
    const gwBump = wBump.getContext('2d');

    gwMap.fillStyle = '#' + wallBaseCol.getHexString();
    gwMap.fillRect(0, 0, size, size);
    gwBump.fillStyle = '#707070';
    gwBump.fillRect(0, 0, size, size);

    for (let s = 0; s < 56; s++) {
      const sx = seededNoise(s, 5, floorNum * 7 + texSeedOffset) * size;
      const sy = seededNoise(s, 8, floorNum * 7 + texSeedOffset) * size;
      const sw = size * (0.08 + seededNoise(s, 11, floorNum * 7) * 0.22);
      const sh = size * (0.14 + seededNoise(s, 15, floorNum * 7) * 0.34);
      const rnd = seededNoise(s, 19, floorNum * 7 + texSeedOffset);
      const shade = 0.65 + rnd * 0.6;
      const rr = Math.min(255, Math.floor(wallBaseCol.r * 255 * shade));
      const gg = Math.min(255, Math.floor(wallBaseCol.g * 255 * shade));
      const bb = Math.min(255, Math.floor(wallBaseCol.b * 255 * shade));
      gwMap.fillStyle = `rgba(${rr},${gg},${bb},0.72)`;
      gwMap.beginPath();
      gwMap.moveTo(sx, sy);
      gwMap.lineTo(sx + sw, sy + sh * 0.15);
      gwMap.lineTo(sx + sw * 0.85, sy + sh);
      gwMap.lineTo(sx - sw * 0.15, sy + sh * 0.82);
      gwMap.closePath();
      gwMap.fill();

      const bv = Math.floor(105 + rnd * 125);
      gwBump.fillStyle = `rgb(${bv},${bv},${bv})`;
      gwBump.fill();

      if (rnd > 0.72) {
        gwMap.fillStyle = `rgba(${Math.floor(baseCol.r * 210)},${Math.floor(baseCol.g * 235)},${Math.floor(baseCol.b * 155)},0.30)`;
        gwMap.fillRect(sx, sy, sw * 0.65, sh * 0.22);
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

  // ==================== RIGGED GLB CHARACTERS (CC0) ====================
  const modelState = { status: 'idle', scene: null, anims: {} };
  const ambientRigs = [];
  let ambientClock = 0;

  function preloadModels() {
    if (modelState.status === 'ready') return Promise.resolve(true);
    if (modelState.status === 'failed') return Promise.resolve(false);
    if (typeof THREE.GLTFLoader !== 'function' || typeof THREE.SkeletonUtils === 'undefined') {
      modelState.status = 'failed';
      return Promise.resolve(false);
    }
    modelState.status = 'loading';
    return new Promise((resolve) => {
      const loader = new THREE.GLTFLoader();
      let settled = false;
      const finish = (ok) => {
        if (settled) return;
        settled = true;
        modelState.status = ok ? 'ready' : 'failed';
        resolve(ok);
      };
      const timer = setTimeout(() => finish(false), 20000);
      const loadOne = (url) => new Promise((res) => {
        loader.load(url, (gltf) => res(gltf), undefined, () => res(null));
      });
      const propFiles = ['sword_1handed', 'dagger', 'staff', 'axe_1handed', 'shield_round', 'shield_square', 'crossbow_1handed', 'wand'];
      Promise.all([
        loadOne('models/UAL1_Standard.glb'),
        loadOne('models/outfits/Male_Ranger.gltf'),
        loadOne('models/outfits/Male_Peasant.gltf'),
        loadOne('models/creatures/Skeleton_Minion.glb'),
        Promise.all(propFiles.map((name) => loadOne('models/props/' + name + '.gltf')))
      ]).then(([anim, ranger, peasant, skeleton, props]) => {
        clearTimeout(timer);
        if (!anim) { finish(false); return; }
        modelState.scene = anim.scene;
        modelState.anims = {};
        (anim.animations || []).forEach((clip) => { modelState.anims[clip.name] = clip; });
        modelState.outfits = {
          ranger: ranger ? ranger.scene : null,
          peasant: peasant ? peasant.scene : null
        };
        modelState.skeleton = skeleton || null;
        modelState.skeletonAnims = {};
        if (skeleton) (skeleton.animations || []).forEach((clip) => { modelState.skeletonAnims[clip.name] = clip; });
        modelState.props = {};
        propFiles.forEach((name, i) => {
          const gltf = props[i];
          if (!gltf) return;
          let mesh = null;
          gltf.scene.traverse((o) => { if (!mesh && o.isMesh) mesh = o; });
          if (mesh) modelState.props[name] = mesh;
        });
        finish(!!modelState.anims.Idle_Loop);
      });
    });
  }

  function modelsReady() { return modelState.status === 'ready'; }
  function modelsStatus() { return modelState.status; }
  function trackAmbientRig(rig) {
    if (rig && ambientRigs.indexOf(rig) < 0) ambientRigs.push(rig);
  }

  function findBone(root, name) {
    let found = null;
    root.traverse((o) => { if (!found && o.name === name) found = o; });
    return found;
  }

  function cloneMats(root, tintHex, skinHex) {
    const mats = [];
    root.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      o.castShadow = true;
      const list = Array.isArray(o.material) ? o.material : [o.material];
      const cloned = list.map((src) => {
        const m = src.clone();
        const skin = (src.name || '').indexOf('Regular') >= 0 || (src.name || '') === 'M_Joints';
        m.name = src.name;
        m.color.setHex(skin ? (skinHex || 0xb89a7e) : tintHex);
        m.roughness = skin ? 0.82 : 0.66;
        m.metalness = skin ? 0.02 : 0.1;
        m.emissive = new THREE.Color(0x000000);
        m.emissiveIntensity = 0;
        mats.push(m);
        return m;
      });
      o.material = Array.isArray(o.material) ? cloned : cloned[0];
    });
    return mats;
  }

  const RANGER_ARCH = {
    cenizero: 1, rastreacriptas: 1, vigia: 1, centinela: 1, brute: 1, werewolf: 1,
    stalker: 1, vampire: 1, bestia_ceniza: 1, boss4: 1, boss_champion: 1, tor_cobrador: 1, tor_sed: 1
  };
  const TINT = {
    cenizero: 0x7a4e32, rastreacriptas: 0x3c4650, vigia: 0x3e4c38, centinela: 0x5a626c,
    tejedor: 0x3a3350, boticaria: 0x3e5244, pielcambiante: 0x6a4830, cantor: 0x5a4860,
    sin_maestro: 0x534c44, brute: 0x3a322c, zombie: 0x556048, vampire: 0x1a161c,
    werewolf: 0x5a4030, goblin: 0x4a6230, acolyte: 0x2c2638, stalker: 0x4a3c30,
    merchant: 0x3e4650, ghost: 0x6a6e72
  };
  const SKIN = {
    goblin: 0x6e923c, vampire: 0xd4c6b2, werewolf: 0x6a4c34, brute: 0xc2a07a,
    bestia_ceniza: 0x6a4c34
  };

  function attachOutfit(animRoot, template) {
    if (!template || typeof THREE.SkeletonUtils === 'undefined') return [];
    const copy = THREE.SkeletonUtils.clone(template);
    const byName = {};
    animRoot.traverse((o) => { if (o.name && !byName[o.name]) byName[o.name] = o; });
    const found = [];
    copy.traverse((o) => { if (o.isSkinnedMesh) found.push(o); });
    found.forEach((mesh) => {
      const bones = mesh.skeleton.bones.map((b) => byName[b.name]);
      if (bones.some((b) => !b)) return;
      mesh.bind(new THREE.Skeleton(bones, mesh.skeleton.boneInverses), mesh.bindMatrix);
      mesh.position.set(0, 0, 0);
      mesh.quaternion.identity();
      mesh.scale.set(1, 1, 1);
      mesh.castShadow = true;
      mesh.userData.outfit = true;
      animRoot.add(mesh);
    });
    return found;
  }

  function placeGrip(hand, pivot, lift) {
    const finger = hand.children.find((c) => c.name && c.name.indexOf('index_01') === 0);
    const dir = finger ? finger.position.clone() : new THREE.Vector3(0, 0.08, 0);
    if (dir.lengthSq() < 1e-8) dir.set(0, 1, 0);
    if (lift) dir.y += lift * dir.length();
    dir.normalize();
    pivot.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
    pivot.position.copy(dir).multiplyScalar(0.06);
    if (lift) pivot.position.y += 0.05;
  }

  function alignPivotToForward(bone, pivot) {
    bone.updateMatrixWorld(true);
    const worldQ = new THREE.Quaternion();
    bone.getWorldQuaternion(worldQ);
    const localFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(worldQ.clone().invert());
    if (localFwd.lengthSq() < 1e-6) return;
    pivot.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), localFwd.normalize());
  }

  function takeProp(key, scale, rotX) {
    const src = modelState.props && modelState.props[key];
    if (!src) return null;
    const mesh = src.clone(true);
    if (mesh.material) {
      const m = mesh.material.clone();
      m.color.setHex(0x8a8174);
      m.roughness = Math.max(m.roughness || 0.6, 0.62);
      m.metalness = Math.min(m.metalness || 0.15, 0.28);
      mesh.material = m;
    }
    mesh.scale.setScalar(scale);
    if (rotX) mesh.rotation.x = rotX;
    mesh.updateMatrix();
    if (mesh.geometry) {
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      const bb = mesh.geometry.boundingBox.clone();
      bb.applyMatrix4(mesh.matrix);
      mesh.position.z += -bb.min.z + 0.03;
      if (bb.min.y < -0.05) mesh.position.y += -bb.min.y * 0.35;
    }
    mesh.castShadow = true;
    return mesh;
  }

  function dressWeapon(archetype, accent) {
    const g = new THREE.Group();
    const steel = new THREE.MeshStandardMaterial({ color: 0x9aa3ab, roughness: 0.55, metalness: 0.22 });
    const trim = new THREE.MeshStandardMaterial({ color: accent || 0xb9a27a, roughness: 0.5, metalness: 0.16 });
    const grip = new THREE.MeshStandardMaterial({ color: 0x3a2a22, roughness: 0.8, metalness: 0.05 });
    const put = (mesh, z) => { mesh.position.z = z; g.add(mesh); return mesh; };
    const prop = (key, scale) => {
      const mesh = takeProp(key, scale, Math.PI / 2);
      if (mesh) g.add(mesh);
      return !!mesh;
    };
    if (archetype === 'vigia') {
      if (prop('crossbow_1handed', 0.85)) return g;
    } else if (archetype === 'tejedor' || archetype === 'acolyte') {
      if (prop('staff', 0.48)) return g;
    } else if (archetype === 'boticaria' || archetype === 'pielcambiante') {
      if (prop('wand', 0.72)) return g;
    } else if (archetype === 'brute' || archetype === 'boss1' || archetype === 'tor_tos') {
      if (prop('axe_1handed', 0.62)) return g;
    } else if (archetype === 'rastreacriptas' || archetype === 'goblin' || archetype === 'sin_maestro' || archetype === 'cantor') {
      if (prop('dagger', 0.85)) return g;
    } else if (archetype === 'werewolf' || archetype === 'bestia_ceniza' || archetype === 'tor_sed') {
      /* garras, abajo */
    } else if (archetype === 'centinela') {
      if (prop('sword_1handed', 0.62)) return g;
    } else if (prop('sword_1handed', 0.55)) {
      return g;
    }
    if (archetype === 'vigia') {
      const bow = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.02, 6, 12, Math.PI), grip);
      bow.rotation.y = Math.PI / 2;
      bow.position.z = 0.2;
      g.add(bow);
    } else if (archetype === 'tejedor' || archetype === 'boticaria' || archetype === 'pielcambiante' || archetype === 'acolyte') {
      put(new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 1.15, 7), grip), 0.4).rotation.x = Math.PI / 2;
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), trim);
      orb.position.z = 0.95;
      g.add(orb);
    } else if (archetype === 'brute' || archetype === 'boss1' || archetype === 'tor_tos') {
      put(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.034, 0.55, 6), grip), 0.2).rotation.x = Math.PI / 2;
      const blade = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.42, 4), steel);
      blade.scale.y = 0.35;
      blade.rotation.x = Math.PI / 2;
      blade.position.set(0.08, 0, 0.55);
      g.add(blade);
    } else if (archetype === 'werewolf' || archetype === 'bestia_ceniza' || archetype === 'tor_sed') {
      return g;
    } else if (archetype === 'rastreacriptas' || archetype === 'goblin' || archetype === 'sin_maestro' || archetype === 'cantor') {
      put(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.1, 5), grip), 0.04).rotation.x = Math.PI / 2;
      const blade = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.32, 5), steel);
      blade.scale.y = 0.4;
      blade.rotation.x = Math.PI / 2;
      blade.position.z = 0.24;
      g.add(blade);
    } else if (archetype === 'centinela') {
      put(new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.03, 0.7, 6), grip), 0.25).rotation.x = Math.PI / 2;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), steel);
      head.position.z = 0.62;
      g.add(head);
    } else {
      put(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.16, 6), grip), 0.06).rotation.x = Math.PI / 2;
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.03), trim);
      guard.position.z = 0.16;
      g.add(guard);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.012, 0.72), steel);
      blade.position.z = 0.52;
      g.add(blade);
    }
    return g;
  }

  function dressOffhand(archetype, accent) {
    const g = new THREE.Group();
    const round = takeProp('shield_round', 0.42);
    const tower = takeProp('shield_square', 0.5);
    if (archetype === 'cenizero' && round) { g.add(round); return g; }
    if (archetype === 'centinela' && tower) { g.add(tower); return g; }
    if (archetype === 'cenizero') {
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.04, 16), new THREE.MeshStandardMaterial({ color: 0x6e3030, roughness: 0.7, metalness: 0.08 }));
      disc.rotation.z = Math.PI / 2;
      g.add(disc);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.02, 6, 16), new THREE.MeshStandardMaterial({ color: 0x9a7538, roughness: 0.45, metalness: 0.3 }));
      rim.rotation.y = Math.PI / 2;
      g.add(rim);
    } else if (archetype === 'centinela' || archetype === 'brute') {
      const face = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.24, 0.62, 14, 1, false, -0.7, 1.4), new THREE.MeshStandardMaterial({ color: 0x8d939a, roughness: 0.55, metalness: 0.25 }));
      face.rotation.x = Math.PI / 2;
      g.add(face);
    } else if (archetype === 'rastreacriptas' || archetype === 'goblin') {
      g.add(dressWeapon(archetype, accent));
    }
    return g;
  }

  function pbrMetal(hex, rough) {
    return new THREE.MeshStandardMaterial({ color: hex, roughness: rough == null ? 0.55 : rough, metalness: 0.38 });
  }

  function addShadowFace(head, y, z, s) {
    const face = new THREE.Mesh(
      new THREE.SphereGeometry(s || 0.1, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0x16120f, roughness: 0.96, metalness: 0 })
    );
    face.position.set(0, y == null ? 0.02 : y, z == null ? 0.03 : z);
    head.add(face);
  }

  function buildCorinthian(head) {
    const g = new THREE.Group();
    g.position.set(0, 0.18, 0.04);
    const bronze = pbrMetal(0x5a3c22, 0.5);
    const face = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0x1a140f, roughness: 0.95, metalness: 0 })
    );
    face.scale.set(1.15, 1.25, 0.72);
    face.position.set(0, -0.01, 0.125);
    g.add(face);
    const pts = [
      new THREE.Vector2(0.02, 0.15),
      new THREE.Vector2(0.1, 0.12),
      new THREE.Vector2(0.145, 0.04),
      new THREE.Vector2(0.14, -0.03),
      new THREE.Vector2(0.1, -0.09),
      new THREE.Vector2(0.05, -0.13)
    ];
    g.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 18, 0.85, Math.PI * 2 - 1.7), bronze));
    [-1, 1].forEach((s) => {
      const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.11, 0.05), bronze);
      cheek.position.set(s * 0.09, -0.02, 0.1);
      cheek.rotation.y = s * -0.45;
      g.add(cheek);
    });
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.028, 0.04), bronze);
    brow.position.set(0, 0.04, 0.145);
    brow.rotation.x = -0.15;
    g.add(brow);
    const nasal = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.08, 0.025), bronze);
    nasal.position.set(0, -0.01, 0.16);
    g.add(nasal);
    const crest = new THREE.Mesh(
      new THREE.BoxGeometry(0.018, 0.07, 0.2),
      new THREE.MeshStandardMaterial({ color: 0x8a2420, roughness: 0.55, metalness: 0.15 })
    );
    crest.position.set(0, 0.16, 0.0);
    g.add(crest);
    head.add(g);
  }

  function buildGreatHelm(head) {
    const g = new THREE.Group();
    g.position.set(0, 0.18, 0.035);
    const steel = pbrMetal(0x242a30, 0.62);
    steel.metalness = 0.22;
    const visor = new THREE.MeshStandardMaterial({ color: 0x070605, roughness: 0.92, metalness: 0.05 });
    const pts = [
      new THREE.Vector2(0.02, 0.16),
      new THREE.Vector2(0.09, 0.14),
      new THREE.Vector2(0.15, 0.05),
      new THREE.Vector2(0.155, -0.03),
      new THREE.Vector2(0.12, -0.1),
      new THREE.Vector2(0.06, -0.15),
      new THREE.Vector2(0.025, -0.17)
    ];
    g.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 18), steel));
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.18, 0.03),
      new THREE.MeshStandardMaterial({ color: 0x1a1e22, roughness: 0.88, metalness: 0.06 })
    );
    plate.position.set(0, -0.01, 0.13);
    g.add(plate);
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.02, 0.04), visor);
    eye.position.set(0, 0.02, 0.155);
    g.add(eye);
    const breath = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.08, 0.04), visor);
    breath.position.set(0, -0.05, 0.152);
    g.add(breath);
    head.add(g);
  }

  function buildWolfHead(head) {
    const fur = new THREE.MeshStandardMaterial({ color: 0x4a3426, roughness: 0.9, metalness: 0.02 });
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.118, 10, 8), fur);
    skull.scale.set(1.05, 1.2, 1.08);
    skull.position.set(0, 0.18, 0.02);
    head.add(skull);
    const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.05, 0.16, 6), fur);
    snout.rotation.x = Math.PI / 2;
    snout.position.set(0, 0.15, 0.16);
    head.add(snout);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 5), new THREE.MeshStandardMaterial({ color: 0x1a1410, roughness: 0.7 }));
    nose.position.set(0, 0.15, 0.24);
    head.add(nose);
    [-1, 1].forEach((s) => {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.14, 4), fur);
      ear.position.set(s * 0.07, 0.3, 0.0);
      ear.rotation.z = s * -0.2;
      head.add(ear);
    });
  }

  function addRobe(root, tint, open) {
    const pelvis = findBone(root, 'pelvis');
    if (!pelvis) return;
    const cloth = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.84, metalness: 0.03, side: THREE.DoubleSide });
    const robe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.32, 0.86, 14, 1, true, open ? -1.15 : 0, open ? 2.3 : Math.PI * 2),
      cloth
    );
    robe.position.set(0, -0.38, open ? 0.02 : 0);
    pelvis.add(robe);
  }

  function dressIdentity(root, head, spine, archetype, tint) {
    const cloth = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.82, metalness: 0.04, side: THREE.DoubleSide });
    const bronze = pbrMetal(0x6b4a2e, 0.46);
    const steel = pbrMetal(0x4e565e, 0.38);
    const dark = new THREE.MeshStandardMaterial({ color: 0x1a1614, roughness: 0.9, metalness: 0.02 });
    if (archetype === 'cenizero') buildCorinthian(head);
    else if (archetype === 'centinela' || archetype === 'boss1') buildGreatHelm(head);
    else if (archetype === 'werewolf' || archetype === 'bestia_ceniza') buildWolfHead(head);
    else if (archetype === 'goblin') {
      const skin = new THREE.MeshStandardMaterial({ color: 0x6e923c, roughness: 0.8, metalness: 0.02 });
      [-1, 1].forEach((s) => {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.22, 4), skin);
        ear.position.set(s * 0.12, 0.2, 0);
        ear.rotation.z = s * -1.2;
        head.add(ear);
      });
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 5), skin);
      nose.scale.set(0.75, 0.65, 1.5);
      nose.position.set(0, 0.16, 0.14);
      head.add(nose);
    } else if (archetype === 'brute') {
      const hoodMat = new THREE.MeshStandardMaterial({ color: 0x141210, roughness: 0.9, metalness: 0.02, side: THREE.DoubleSide });
      const pts = [
        new THREE.Vector2(0.03, 0.32),
        new THREE.Vector2(0.12, 0.28),
        new THREE.Vector2(0.14, 0.18),
        new THREE.Vector2(0.12, 0.08),
        new THREE.Vector2(0.06, 0.03)
      ];
      head.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 12), hoodMat));
      const slit = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.014, 0.025), new THREE.MeshBasicMaterial({ color: 0x0a0908 }));
      slit.position.set(0, 0.18, 0.135);
      head.add(slit);
    } else if (archetype === 'acolyte') {
      const hoodMat = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.86, metalness: 0.02, side: THREE.DoubleSide });
      const pts = [
        new THREE.Vector2(0.04, 0.33),
        new THREE.Vector2(0.14, 0.26),
        new THREE.Vector2(0.16, 0.16),
        new THREE.Vector2(0.12, 0.05)
      ];
      head.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 12, 0.6, Math.PI * 2 - 1.2), hoodMat));
      addShadowFace(head, 0.18, 0.05, 0.1);
    } else if (archetype === 'tejedor') {
      const mitre = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.28, 4), cloth);
      mitre.position.y = 0.3;
      head.add(mitre);
      addShadowFace(head, 0.18, 0.05, 0.1);
    } else if (archetype === 'boticaria') {
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.016, 12), cloth);
      brim.position.y = 0.28;
      head.add(brim);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.18, 8), cloth);
      cone.position.y = 0.38;
      head.add(cone);
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.1, 5), new THREE.MeshStandardMaterial({ color: 0xd9ccb4, roughness: 0.6 }));
      beak.rotation.x = Math.PI / 2;
      beak.position.set(0, 0.17, 0.14);
      head.add(beak);
    } else if (archetype === 'pielcambiante') {
      const fur = new THREE.MeshStandardMaterial({ color: 0x6a4a32, roughness: 0.9, metalness: 0.02 });
      [-1, 1].forEach((s) => {
        const antler = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.2, 4), new THREE.MeshStandardMaterial({ color: 0x6a5038, roughness: 0.7 }));
        antler.position.set(s * 0.08, 0.32, 0);
        antler.rotation.z = s * -0.35;
        head.add(antler);
      });
      addShadowFace(head, 0.18, 0.05, 0.1);
      if (spine) {
        const mantle = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.05, 6, 12), fur);
        mantle.rotation.x = Math.PI / 2;
        mantle.position.set(0, 0.1, 0);
        spine.add(mantle);
      }
    } else if (archetype === 'cantor') {
      const veil = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.32, 6), cloth);
      veil.position.set(0, 0.28, 0.0);
      head.add(veil);
      addShadowFace(head, 0.18, 0.06, 0.09);
    } else if (archetype === 'vampire') {
      const neck = findBone(root, 'neck_01');
      if (neck) {
        const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.07, 0.14, 8, 1, true), cloth);
        collar.position.y = 0.02;
        neck.add(collar);
      }
    } else if (archetype === 'sin_maestro') {
      const patch = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.028, 0.015), steel);
      patch.position.set(-0.03, 0.2, 0.13);
      head.add(patch);
    } else if (archetype === 'rastreacriptas' || archetype === 'vigia' || archetype === 'stalker' || archetype === 'merchant') {
      addShadowFace(head, 0.18, 0.08, 0.09);
    }

    if (archetype === 'centinela') {
      if (spine) {
        const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.22, 14, 1, false, -0.7, 1.4), steel);
        plate.position.set(0, 0.04, 0.07);
        spine.add(plate);
      }
      ['upperarm_l', 'upperarm_r'].forEach((name) => {
        const arm = findBone(root, name);
        if (!arm) return;
        const pad = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), steel);
        pad.position.set(0, 0.02, 0);
        arm.add(pad);
      });
      const pelvis = findBone(root, 'pelvis');
      if (pelvis) {
        [-0.07, 0, 0.07].forEach((x) => {
          const tasset = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.16, 0.02), steel);
          tasset.position.set(x, -0.12, 0.1);
          pelvis.add(tasset);
        });
      }
      ['calf_l', 'calf_r'].forEach((name) => {
        const calf = findBone(root, name);
        if (!calf) return;
        const greave = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.2, 7), steel);
        greave.position.y = -0.08;
        calf.add(greave);
      });
    }
    if (archetype === 'cenizero') {
      const arm = findBone(root, 'upperarm_r');
      const fore = findBone(root, 'lowerarm_r');
      [arm, fore].forEach((bone, i) => {
        if (!bone) return;
        const band = new THREE.Mesh(new THREE.CylinderGeometry(i ? 0.045 : 0.055, 0.04, 0.16, 7), bronze);
        band.position.y = i ? -0.06 : -0.04;
        bone.add(band);
      });
      const pelvis = findBone(root, 'pelvis');
      if (pelvis) {
        const leather = new THREE.MeshStandardMaterial({ color: 0x6a4030, roughness: 0.8, metalness: 0.05 });
        for (let i = -2; i <= 2; i++) {
          const strip = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.16, 0.012), leather);
          strip.position.set(i * 0.04, -0.12, 0.09);
          pelvis.add(strip);
        }
      }
    }
    if (archetype === 'tejedor' || archetype === 'boticaria' || archetype === 'cantor' || archetype === 'acolyte') {
      addRobe(root, tint, false);
    }
    if (archetype === 'vampire') addRobe(root, tint, true);
    if (archetype === 'vigia' && spine) {
      const cloak = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 1.05), cloth);
      cloak.position.set(0, -0.32, -0.12);
      spine.add(cloak);
    } else if (archetype === 'rastreacriptas' && spine) {
      const cloak = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.55), cloth);
      cloak.position.set(0, -0.12, -0.12);
      spine.add(cloak);
    }
    if (archetype === 'brute') {
      const pelvis = findBone(root, 'pelvis');
      if (pelvis) {
        const apron = new THREE.Mesh(
          new THREE.PlaneGeometry(0.3, 0.5),
          new THREE.MeshStandardMaterial({ color: 0x6a3030, roughness: 0.84, side: THREE.DoubleSide })
        );
        apron.position.set(0, -0.18, 0.12);
        pelvis.add(apron);
      }
    }
  }

  function dressHead(headBone, archetype) {
    const mat = new THREE.MeshStandardMaterial({ color: 0x6a5a48, roughness: 0.8, metalness: 0.04 });
    if (archetype === 'goblin') {
      for (let s = -1; s <= 1; s += 2) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.22, 4), mat);
        ear.position.set(s * 0.12, 0.02, 0);
        ear.rotation.z = s * -1.2;
        headBone.add(ear);
      }
      return;
    }
    if (archetype === 'werewolf' || archetype === 'bestia_ceniza') {
      const snout = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshStandardMaterial({ color: 0x4a3428, roughness: 0.8 }));
      snout.scale.set(0.8, 0.6, 1.5);
      snout.position.set(0, -0.02, 0.1);
      headBone.add(snout);
      for (let s = -1; s <= 1; s += 2) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.16, 4), new THREE.MeshStandardMaterial({ color: 0x3a2418, roughness: 0.8 }));
        ear.position.set(s * 0.08, 0.12, 0);
        headBone.add(ear);
      }
      return;
    }
    if (archetype === 'cenizero') {
      const plume = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.18, 6), new THREE.MeshStandardMaterial({ color: 0x7a3030, roughness: 0.78 }));
      plume.position.set(0, 0.16, -0.02);
      headBone.add(plume);
    }
    if (archetype === 'vampire') {
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.1, 0.18, 8, 1, true), new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.75, side: THREE.DoubleSide }));
      collar.position.y = -0.12;
      headBone.add(collar);
    }
  }

  function dressTorso(spine, archetype, color, metal) {
    const mat = new THREE.MeshStandardMaterial({
      color: metal ? 0x8d939a : color,
      roughness: metal ? 0.48 : 0.8,
      metalness: metal ? 0.32 : 0.04,
      side: THREE.DoubleSide
    });
    if (metal) {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.28, 0.06), mat);
      plate.position.set(0, 0.02, 0.1);
      spine.add(plate);
    } else if (archetype !== 'werewolf' && archetype !== 'bestia_ceniza') {
      const tabard = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.34, 0.02), mat);
      tabard.position.set(0, -0.12, 0.1);
      spine.add(tabard);
    }
  }

  function buildSkinnedRig(opts) {
    const archetype = opts.archetype || 'cenizero';
    const color = opts.color !== undefined ? opts.color : 0xea580c;
    const accent = opts.accent !== undefined ? opts.accent : 0xfdba74;
    const scale = opts.scale || 1;
    const metal = archetype === 'cenizero' || archetype === 'centinela' || archetype === 'brute' || archetype === 'boss1' || archetype === 'arquitecto';
    if (!modelState.scene || typeof THREE.SkeletonUtils === 'undefined') return null;

    const root = new THREE.Group();
    const bodyPivot = new THREE.Group();
    root.add(bodyPivot);
    const useSkeleton = archetype === 'zombie' && modelState.skeleton;
    const lookScale = archetype === 'goblin' ? 0.84 : (archetype === 'brute' ? 1.12 : 1);
    const holder = new THREE.Group();
    holder.scale.setScalar(scale * lookScale * (useSkeleton ? 0.72 : 1));
    bodyPivot.add(holder);

    const clone = THREE.SkeletonUtils.clone(useSkeleton ? modelState.skeleton.scene : modelState.scene);
    holder.add(clone);
    clone.updateMatrixWorld(true);
    const tint = TINT[archetype] || 0x8a8078;
    const skinHex = SKIN[archetype] || 0xb89a7e;
    const flashMats = cloneMats(clone, useSkeleton ? 0xc8c2b4 : skinHex, skinHex);
    const outfitName = useSkeleton ? null : (RANGER_ARCH[archetype] ? 'ranger' : 'peasant');
    const outfitSrc = outfitName && modelState.outfits && modelState.outfits[outfitName];
    const outfitMeshes = attachOutfit(clone, outfitSrc);
    flashMats.push.apply(flashMats, cloneMats({ traverse: (fn) => outfitMeshes.forEach(fn) }, tint, 0xb89a7e));

    const headBone = findBone(clone, 'Head');
    const handR = findBone(clone, 'hand_r');
    const handL = findBone(clone, 'hand_l');
    const foreL = findBone(clone, 'lowerarm_l');
    const spine = findBone(clone, 'spine_02') || findBone(clone, 'spine_01');
    outfitMeshes.forEach((mesh) => {
      const n = mesh.name || '';
      const hooded = archetype === 'rastreacriptas' || archetype === 'vigia' || archetype === 'stalker' || archetype === 'merchant';
      if (n.indexOf('Head_Hood') >= 0) mesh.visible = hooded;
      if (archetype === 'brute' && (n.indexOf('_Body') >= 0 || n.indexOf('Pauldron') >= 0 || n.indexOf('Belt') >= 0)) mesh.visible = false;
      if ((archetype === 'werewolf' || archetype === 'bestia_ceniza') && (n.indexOf('Boots') >= 0 || n.indexOf('Pauldron') >= 0)) mesh.visible = false;
      if (archetype === 'cenizero' && n.indexOf('Pauldron') >= 0) mesh.visible = false;
      if (archetype === 'vampire' && n.indexOf('Pauldron') >= 0) mesh.visible = false;
    });

    const weaponPivot = new THREE.Group();
    const offhandPivot = new THREE.Group();
    const baseWeaponGroup = new THREE.Group();
    const equippedWeaponGroup = new THREE.Group();
    const baseOffhandGroup = new THREE.Group();
    const equippedOffhandGroup = new THREE.Group();
    weaponPivot.add(baseWeaponGroup);
    weaponPivot.add(equippedWeaponGroup);
    offhandPivot.add(baseOffhandGroup);
    offhandPivot.add(equippedOffhandGroup);
    const longArm = archetype === 'tejedor' || archetype === 'acolyte' || archetype === 'boticaria' || archetype === 'pielcambiante' || archetype === 'brute' || archetype === 'boss1' || archetype === 'vigia';
    if (handR) {
      placeGrip(handR, weaponPivot, longArm ? 1.4 : 0.35);
      handR.add(weaponPivot);
    } else bodyPivot.add(weaponPivot);
    if (archetype === 'werewolf' || archetype === 'bestia_ceniza' || archetype === 'tor_sed') {
      const clawMat = new THREE.MeshStandardMaterial({ color: 0xc8c2b4, roughness: 0.45, metalness: 0.25 });
      [handR, handL].forEach((hand) => {
        if (!hand) return;
        const finger = hand.children.find((c) => c.name && c.name.indexOf('index_01') === 0);
        const dir = finger ? finger.position.clone() : new THREE.Vector3(0, 0.08, 0);
        if (dir.lengthSq() < 1e-8) dir.set(0, 1, 0);
        dir.normalize();
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        [-1, 0, 1].forEach((side) => {
          const claw = new THREE.Mesh(new THREE.ConeGeometry(0.01, 0.09, 4), clawMat);
          claw.quaternion.copy(q);
          const lateral = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
          claw.position.copy(dir).multiplyScalar(0.08).add(lateral.multiplyScalar(side * 0.018));
          hand.add(claw);
        });
      });
    }
    const shieldHost = foreL || handL;
    if (shieldHost) {
      if (foreL) {
        offhandPivot.position.set(0.02, 0.16, 0.06);
        offhandPivot.rotation.set(1.15, 0.35, 0.4);
      } else {
        placeGrip(handL, offhandPivot);
      }
      shieldHost.add(offhandPivot);
    } else bodyPivot.add(offhandPivot);
    baseWeaponGroup.add(dressWeapon(archetype, accent));
    baseOffhandGroup.add(dressOffhand(archetype, accent));

    const equippedArmorGroup = new THREE.Group();
    const equippedCloakGroup = new THREE.Group();
    const equippedAmuletGroup = new THREE.Group();
    const equippedRelicGroup = new THREE.Group();
    const armorUpgradeGroup = new THREE.Group();
    const relicOrbGroup = new THREE.Group();
    armorUpgradeGroup.visible = false;
    relicOrbGroup.visible = false;
    const armorUpgradeMat = new THREE.MeshStandardMaterial({ color: 0xc9a25a, roughness: 0.5, metalness: 0.2 });
    const relicMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xfbbf24, emissiveIntensity: 0.4, roughness: 0.35 });
    if (spine) {
      spine.add(equippedArmorGroup);
      spine.add(equippedCloakGroup);
      spine.add(armorUpgradeGroup);
    } else bodyPivot.add(equippedArmorGroup);
    bodyPivot.add(equippedAmuletGroup);
    bodyPivot.add(relicOrbGroup);
    relicOrbGroup.add(equippedRelicGroup);

    const animLib = useSkeleton ? modelState.skeletonAnims : modelState.anims;
    const mixer = new THREE.AnimationMixer(clone);
    const actions = {};
    Object.keys(animLib || {}).forEach((name) => {
      const act = mixer.clipAction(animLib[name]);
      act.enabled = true;
      act.setEffectiveWeight(0);
      act.play();
      actions[name] = act;
    });
    const clipMap = useSkeleton ? {
      idle: 'Idle', walk: 'Walking_A', jog: 'Running_A', sprint: 'Running_A',
      sword: '1H_Melee_Attack_Slice_Horizontal', jab: '1H_Melee_Attack_Chop',
      cross: 'Unarmed_Melee_Attack_Punch_A', spell: '1H_Melee_Attack_Stab',
      roll: 'Jump_Idle', hit: 'Hit_A', death: 'Death_A'
    } : null;
    const idleName = clipMap ? clipMap.idle : 'Idle_Loop';
    if (actions[idleName]) {
      actions[idleName].reset();
      actions[idleName].setEffectiveWeight(1);
      actions[idleName].play();
      actions[idleName].time = 0.2;
    }
    mixer.update(0.05);
    if (headBone && !useSkeleton) dressIdentity(clone, headBone, spine, archetype, tint);
    const posture = [];
    const bend = (name, ang) => {
      const bone = findBone(clone, name);
      if (!bone) return;
      posture.push({ bone, q: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), ang) });
    };
    if (archetype === 'goblin') {
      bend('spine_01', 0.32);
      bend('spine_02', 0.18);
      bend('neck_01', -0.28);
    } else if (archetype === 'brute') {
      bend('spine_01', 0.22);
      bend('spine_02', 0.1);
      bend('neck_01', -0.16);
    } else if (archetype === 'werewolf' || archetype === 'bestia_ceniza') {
      bend('spine_01', 0.38);
      bend('spine_02', 0.16);
      bend('neck_01', -0.3);
      bend('thigh_l', 0.4);
      bend('thigh_r', 0.4);
      bend('calf_l', -0.65);
      bend('calf_r', -0.65);
      bend('foot_l', 0.4);
      bend('foot_r', 0.4);
    }
    const curlFingers = [];
    clone.traverse((o) => {
      if (o.name && /^(index|middle|ring|pinky)_0[123]_r$/.test(o.name)) curlFingers.push(o);
    });

    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.42 * Math.max(0.72, scale), 14),
      new THREE.MeshBasicMaterial({ color: 0x05060a, transparent: true, opacity: 0.4, depthWrite: false })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.03;
    root.add(shadow);

    const dummy = () => new THREE.Group();
    const reach = (archetype === 'cenizero' || archetype === 'arquitecto' || archetype === 'boss4') ? 1.48 * scale
      : (archetype === 'brute' || archetype === 'boss1') ? 1.35 * scale
      : (archetype === 'rastreacriptas' || archetype === 'goblin') ? 0.95 * scale
      : 1.1 * scale;
    const swing = (archetype === 'vigia') ? 'bow'
      : (archetype === 'centinela' || archetype === 'brute' || archetype === 'boss1') ? 'hammer'
      : (archetype === 'tejedor' || archetype === 'boticaria' || archetype === 'acolyte' || archetype === 'pielcambiante') ? 'staff'
      : (archetype === 'rastreacriptas' || archetype === 'goblin' || archetype === 'cantor' || archetype === 'sin_maestro') ? 'dagger'
      : (archetype === 'werewolf' || archetype === 'bestia_ceniza' || archetype === 'tor_sed') ? 'beast'
      : 'cleave';

    return {
      root, bodyPivot, head: dummy(), leftArm: dummy(), rightArm: dummy(),
      leftLeg: dummy(), rightLeg: dummy(), leftKnee: dummy(), rightKnee: dummy(),
      leftFoot: dummy(), rightFoot: dummy(), leftElbow: dummy(), rightElbow: dummy(),
      weaponPivot, offhandPivot, capePivot: dummy(), capeMidPivot: dummy(), capeLowPivot: dummy(),
      baseWeaponGroup, equippedWeaponGroup, baseOffhandGroup, equippedOffhandGroup,
      equippedArmorGroup, equippedCloakGroup, equippedAmuletGroup, equippedRelicGroup,
      armorUpgradeGroup, armorUpgradeMat, relicOrbGroup, relicMat, weaponGlowMats: [],
      woundGroup: dummy(), breakableArmor: null, armorBroken: false, floatingParts: [],
      materialsForFlash: flashMats.map((m) => ({ mat: m, baseEmissive: m.emissive.clone(), baseIntensity: m.emissiveIntensity || 0 })),
      hitFlashTimer: 0, walkPhase: 0, attackAnim: 0, attackDur: 0.34, skillAnim: 0, dying: 0,
      swing, rollPhase: 0, recoilX: 0, recoilZ: 0, recoilVX: 0, recoilVZ: 0,
      archetype, primaryColor: color, scale, baseWeaponReach: reach, weaponReach: reach,
      groundShadow: shadow,
      mixer, actions, _clipName: idleName, skinned: true, hitPulse: 0, clipMap, curlFingers, posture,
      hitZones: {
        head: { name: 'cabeza', y: 1.7 * scale, radius: 0.16 * scale },
        torso: { name: 'torso', y: 1.15 * scale, radius: 0.22 * scale },
        pelvis: { name: 'cintura', y: 0.9 * scale, radius: 0.16 * scale },
        arm: { name: 'brazo', y: 1.25 * scale, radius: 0.08 * scale },
        leg: { name: 'pierna', y: 0.45 * scale, radius: 0.09 * scale }
      }
    };
  }

  function fadeSkinned(rig, name, fade, rate) {
    const next = rig.actions && rig.actions[name];
    if (!next) return;
    const same = rig._clipName === name;
    next.enabled = true;
    next.setEffectiveTimeScale(rate == null ? 1 : rate);
    next.paused = false;
    if (!same) {
      next.reset().setEffectiveWeight(1).fadeIn(fade).play();
      if (rig._clip && rig._clip !== next) rig._clip.fadeOut(fade);
      rig._clip = next;
      rig._clipName = name;
    }
  }

  function driveSkinned(rig, speedMag, dt, state) {
    const moving = speedMag > 0.35;
    const air = !!(state && state.airborne);
    const dashing = !!(state && state.dashing);
    const dying = rig.dying > 0 || rig.deathPose != null;
    let loco = 'Idle_Loop';
    let rate = 1;
    if (moving) {
      if (speedMag < 2.3) {
        loco = 'Walk_Loop';
        rate = Math.min(1.65, Math.max(0.72, speedMag / 1.2));
      } else if (speedMag < 4.6) {
        loco = 'Jog_Fwd_Loop';
        rate = Math.min(1.55, Math.max(0.8, speedMag / 2.5));
      } else {
        loco = 'Sprint_Loop';
        rate = Math.min(1.45, Math.max(0.85, speedMag / 4.8));
      }
    }
    const cn = (key) => (rig.clipMap && rig.clipMap[key]) || ({
      idle: 'Idle_Loop', walk: 'Walk_Loop', jog: 'Jog_Fwd_Loop', sprint: 'Sprint_Loop',
      sword: 'Sword_Attack', jab: 'Punch_Jab', cross: 'Punch_Cross', spell: 'Spell_Simple_Shoot',
      roll: 'Roll', hit: 'Hit_Chest', death: 'Death01'
    })[key];
    if (dying && rig.actions[cn('death')]) {
      const act = rig.actions[cn('death')];
      if (rig._clipName !== cn('death')) fadeSkinned(rig, cn('death'), 0.12, 0);
      const p = rig.deathPose != null ? Math.max(0, Math.min(1, rig.deathPose)) : Math.min(1, rig.dying);
      act.setEffectiveTimeScale(0);
      act.time = p * (act.getClip().duration || 2.4);
    } else if (rig.attackAnim > 0.02) {
      const kind = rig.swing || 'cleave';
      const clip = (kind === 'dagger') ? cn('jab')
        : (kind === 'beast') ? cn('cross')
        : (kind === 'staff' || kind === 'bow' || kind === 'fan') ? cn('spell')
        : cn('sword');
      if (rig._clipName !== clip) fadeSkinned(rig, clip, 0.06, 0);
      const act = rig.actions[clip];
      if (act) {
        const strikeAt = clip === 'Punch_Jab' ? 0.14 : (clip === 'Punch_Cross' ? 0.18 : (clip === 'Spell_Simple_Shoot' ? 0.06 : 0.36));
        act.setEffectiveTimeScale(0);
        act.time = Math.min((act.getClip().duration || 1) - 0.02, strikeAt + (1 - rig.attackAnim) * Math.max(0.28, rig.attackDur) * 1.15);
      }
    } else if (dashing && rig.actions[cn('roll')]) {
      fadeSkinned(rig, cn('roll'), 0.08, 1.4);
    } else if (air && rig.actions.Jump_Loop) {
      fadeSkinned(rig, 'Jump_Loop', 0.12, 1);
    } else if (rig.hitPulse > 0 && rig.actions[cn('hit')] && speedMag < 0.4) {
      fadeSkinned(rig, cn('hit'), 0.05, 1.1);
      rig.hitPulse = Math.max(0, rig.hitPulse - dt);
    } else {
      fadeSkinned(rig, loco === 'Idle_Loop' ? cn('idle') : (loco === 'Walk_Loop' ? cn('walk') : (loco === 'Jog_Fwd_Loop' ? cn('jog') : cn('sprint'))), moving ? 0.16 : 0.22, rate);
    }
    rig.mixer.update(dt);
    if (rig.curlFingers && rig.attackAnim < 0.02 && !dying) {
      const curl = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.65);
      for (let i = 0; i < rig.curlFingers.length; i++) rig.curlFingers[i].quaternion.multiply(curl);
    }
    if (rig.posture && !dying) {
      for (let i = 0; i < rig.posture.length; i++) rig.posture[i].bone.quaternion.multiply(rig.posture[i].q);
    }
  }

  // ==================== ARTICULATED 3D CHARACTER RIGS ====================
  function createEntityRig(opts) {
    if (modelState.status === 'ready' && opts && opts.archetype !== 'swarm' && opts.archetype !== 'boss_spider') {
      const skinned = buildSkinnedRig(opts);
      if (skinned) return skinned;
    }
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

    const isGhost = archetype === 'ghost';
    const flatOpts = isGhost ? { transparent: true, opacity: 0.78, emissive: color, emissiveIntensity: 0.42 } : {};
    const ashRim = isGhost ? {} : { emissive: color, emissiveIntensity: 0.05, roughness: 0.62, metalness: 0.08 };
    const primaryMat = regMat(makeToonMat(color, Object.assign({}, flatOpts, ashRim)));
    const darkArmorMat = regMat(makeToonMat(isGhost ? 0x1e3a42 : 0x221f1c, Object.assign({ roughness: 0.72, metalness: 0.06 }, flatOpts)));
    const steelMat = regMat(makeMetalMat(0x8d939a, Object.assign({ roughness: 0.62, metalness: 0.18 }, flatOpts)));
    const bronzeMat = regMat(makeMetalMat(0x9a7538, Object.assign({ roughness: 0.64, metalness: 0.16 }, flatOpts)));
    const crimsonClothMat = regMat(makeToonMat(0x8c161c, { side: THREE.DoubleSide, roughness: 0.82 }));
    const trimMat = regMat(makeMetalMat(accent, { roughness: 0.38 }));
    const clothCol = archetype === 'cenizero' ? 0x8c161c : (isBoss ? 0x3b181e : color);
    const clothMat = regMat(makeToonMat(clothCol, Object.assign({ side: THREE.DoubleSide, roughness: 0.82 }, flatOpts)));
    const boneMat = regMat(makeToonMat(0xd9ccb8));
    const skinMat = regMat(makeToonMat(0x8d6b52, { roughness: 0.78, metalness: 0.02 }));
    const eyeCol = affix ? affix.color : (isGhost ? 0xf3e9d2 : (isBoss || kind === 'enemy' ? 0xff5a36 : 0xfbf0d4));
    const eyeMat = new THREE.MeshBasicMaterial({ color: eyeCol });
    const woundMat = makeToonMat(0x6e0d12, { emissive: 0x3a0507, emissiveIntensity: 0.45, roughness: 0.22 });

    const leftLeg = new THREE.Group();
    const rightLeg = new THREE.Group();
    const leftKnee = new THREE.Group();
    const rightKnee = new THREE.Group();
    const leftFoot = new THREE.Group();
    const rightFoot = new THREE.Group();
    const leftElbow = new THREE.Group();
    const rightElbow = new THREE.Group();
    const leftArm = new THREE.Group();
    const rightArm = new THREE.Group();
    const head = new THREE.Group();
    const weaponPivot = new THREE.Group();
    const offhandPivot = new THREE.Group();
    const capePivot = new THREE.Group();
    const capeMidPivot = new THREE.Group();
    const capeLowPivot = new THREE.Group();
    const baseWeaponGroup = new THREE.Group();
    const equippedWeaponGroup = new THREE.Group();
    const baseOffhandGroup = new THREE.Group();
    const equippedOffhandGroup = new THREE.Group();
    const equippedArmorGroup = new THREE.Group();
    const equippedCloakGroup = new THREE.Group();
    const equippedAmuletGroup = new THREE.Group();
    const equippedRelicGroup = new THREE.Group();
    const armorUpgradeGroup = new THREE.Group();
    const armorUpgradeMat = regMat(makeToonMat(0xc9a25a, { emissive: 0x6b4f18, emissiveIntensity: 0.2 }));
    armorUpgradeGroup.visible = false;

    const relicOrbGroup = new THREE.Group();
    const relicMat = makeToonMat(0xd4b157, { emissive: 0x8f6b1e, emissiveIntensity: 0.7 });
    relicOrbGroup.visible = false;

    const woundGroup = new THREE.Group();
    woundGroup.visible = false;
    let breakableArmor = null;

    if (archetype === 'swarm') {
      // Detailed Abyssal Arachnid Rig: cephalothorax, segmented abdomen, 6 jointed legs, mandibles, dorsal crystal
      const thorax = new THREE.Mesh(new THREE.SphereGeometry(0.26 * scale, 8, 6), primaryMat);
      thorax.scale.set(1.05, 0.7, 1.15);
      thorax.position.set(0, 0.42 * scale, 0.14 * scale);
      thorax.castShadow = true;
      bodyPivot.add(thorax);

      const abdomen = new THREE.Mesh(new THREE.SphereGeometry(0.28 * scale, 8, 6), darkArmorMat);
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
          const upper = new THREE.Mesh(geoCyl(0.035, 0.02, 0.28, 6), primaryMat);
          upper.scale.setScalar(scale);
          upper.rotation.z = Math.PI / 2 + side * 0.35;
          upper.position.set(side * 0.16 * scale, 0.02 * scale, j * 0.26 * scale);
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

      const swarmShadow = new THREE.Mesh(
        new THREE.CircleGeometry(0.48 * scale, 14),
        new THREE.MeshBasicMaterial({ color: 0x05060a, transparent: true, opacity: 0.4, depthWrite: false })
      );
      swarmShadow.rotation.x = -Math.PI / 2;
      swarmShadow.position.y = 0.03;
      swarmShadow.renderOrder = 2;
      root.add(swarmShadow);

      return {
        root, bodyPivot, head, leftArm, rightArm, leftLeg, rightLeg, weaponPivot, offhandPivot,
        capePivot, baseWeaponGroup, equippedWeaponGroup, baseOffhandGroup, equippedOffhandGroup,
        equippedArmorGroup, equippedCloakGroup, equippedAmuletGroup, equippedRelicGroup,
        armorUpgradeGroup, armorUpgradeMat, relicOrbGroup, relicMat, weaponGlowMats,
        woundGroup, breakableArmor, armorBroken: false, floatingParts,
        materialsForFlash: flashMats, hitFlashTimer: 0, walkPhase: Math.random() * 6,
        attackAnim: 0, attackDur: 0.34, skillAnim: 0, dying: 0, swing: 'beast',
        rollPhase: 0,
      recoilX: 0, recoilZ: 0, recoilVX: 0, recoilVZ: 0,
        archetype, primaryColor: color, scale,
        baseWeaponReach: 1.35 * scale, weaponReach: 1.35 * scale,
        groundShadow: swarmShadow
      };
    }

    // ==================== HUMANOID / MONSTER / BOSS HEROIC RIG (~6.2-head warrior) ====================
    // Articulated 2-joint Legs: thigh + pivoting knee + bronze/iron greave + boot (0.92m hip -> 0.00m foot)
    const armorToneMat = (archetype === 'cenizero') ? bronzeMat : steelMat;
    const place = (parent, geo, mat, x, y, z, sx, sy, sz) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.scale.set((sx || 1) * scale, (sy || sx || 1) * scale, (sz || sx || 1) * scale);
      mesh.position.set((x || 0) * scale, (y || 0) * scale, (z || 0) * scale);
      parent.add(mesh);
      return mesh;
    };
    const buildLeg = (legGrp, kneeGrp, footGrp, side) => {
      legGrp.position.set(side * 0.1 * scale, 0.92 * scale, 0);
      const thigh = place(legGrp, geoLathe('thighMusc2', [
        [0.045, 0.06], [0.108, 0.0], [0.112, -0.1], [0.086, -0.24], [0.058, -0.38], [0.046, -0.46]
      ], 14), darkArmorMat, 0, 0, 0.01);
      thigh.scale.x *= 0.84;
      thigh.scale.z *= 1.22;
      thigh.castShadow = true;
      thigh.userData.hitZone = 'pierna';

      kneeGrp.position.set(0, -0.44 * scale, 0.01 * scale);
      const kneeCovered = archetype === 'tejedor' || archetype === 'boticaria' || archetype === 'cantor' || archetype === 'pielcambiante' || archetype === 'rastreacriptas' || archetype === 'tor_sed' || archetype === 'tor_techo' || archetype === 'ghost' || archetype === 'acolyte' || archetype === 'sin_maestro';
      if (!kneeCovered) {
        const cop = place(kneeGrp, geoSph(0.046, 10, 8), armorToneMat, side * 0.03, 0.0, 0.01, 0.55, 0.62, 0.42);
        cop.userData.hitZone = 'pierna';
      }
      const calf = place(kneeGrp, geoLathe('calfMusc2', [
        [0.042, 0.04], [0.05, 0.0], [0.082, -0.12], [0.07, -0.22], [0.042, -0.34], [0.034, -0.4]
      ], 14), armorToneMat, 0, -0.02, -0.012);
      calf.scale.z *= 1.16;
      calf.castShadow = true;
      footGrp.position.set(0, -0.4 * scale, 0.01 * scale);
      const ankle = place(footGrp, geoCyl(0.04, 0.032, 0.07, 10), armorToneMat, 0, 0.045, 0);
      ankle.castShadow = true;
      const boot = place(footGrp, geoSph(0.048, 10, 8), armorToneMat, 0, 0.0, 0.028, 0.82, 0.46, 1.45);
      boot.castShadow = true;
      place(footGrp, geoSph(0.03, 8, 6), armorToneMat, 0, -0.006, 0.092, 0.7, 0.42, 0.85);
      place(footGrp, geoSph(0.028, 8, 6), darkArmorMat, 0, 0.004, -0.028, 0.72, 0.48, 0.62);
      kneeGrp.add(footGrp);
      legGrp.add(kneeGrp);
      bodyPivot.add(legGrp);
    };
    buildLeg(leftLeg, leftKnee, leftFoot, -1);
    buildLeg(rightLeg, rightKnee, rightFoot, 1);

    // Waist, Spartan Belt & Layered Pteruges Tassets
    const torso = place(bodyPivot, geoLathe('torsoFlow2', [
      [0.04, -0.46], [0.125, -0.4], [0.145, -0.28], [0.1, -0.14],
      [0.12, 0.0], [0.168, 0.12], [0.188, 0.22], [0.15, 0.32],
      [0.09, 0.42], [0.058, 0.5]
    ], 16), primaryMat, 0, 1.3, 0);
    torso.castShadow = true;
    torso.userData.hitZone = 'torso';
    const breast = new THREE.Mesh(geoArc(0.155, 0.125, 0.32, 1.55), armorToneMat);
    breast.scale.setScalar(scale);
    breast.position.set(0, 1.4 * scale, 0.03 * scale);
    breast.castShadow = true;
    bodyPivot.add(breast);
    for (let s = -1; s <= 1; s += 2) {
      const strap = new THREE.Mesh(geoCyl(0.016, 0.016, 0.26, 6), darkArmorMat);
      strap.scale.setScalar(scale);
      strap.position.set(s * 0.07 * scale, 1.52 * scale, 0.08 * scale);
      strap.rotation.z = s * -0.18;
      strap.rotation.x = 0.2;
      bodyPivot.add(strap);
    }
    // Trapezius / shoulder yoke so the arms emerge from the torso instead of floating beside it.
    const trap = place(bodyPivot, geoSph(1, 14, 10), primaryMat, 0, 1.56, -0.01, 0.27, 0.065, 0.11);
    trap.castShadow = true;

    const clothWearer = archetype === 'tejedor' || archetype === 'boticaria' || archetype === 'cantor' || archetype === 'pielcambiante' || archetype === 'rastreacriptas' || archetype === 'tor_sed' || archetype === 'tor_techo' || archetype === 'ghost' || archetype === 'acolyte' || archetype === 'sin_maestro';
    const skirtMat = archetype === 'cenizero' ? crimsonClothMat : clothMat;
    const clothFolds = [];
    const silhouette = { x: 0, z: 0, foot: 0, bx: 1, by: 1 };
    const belt = new THREE.Mesh(geoTorus('hipBelt', 0.155, 0.022), darkArmorMat);
    belt.scale.setScalar(scale);
    belt.rotation.x = Math.PI / 2;
    belt.position.set(0, 0.98 * scale, 0);
    belt.castShadow = true;
    bodyPivot.add(belt);
    if (archetype === 'acolyte') {
      const robe = place(bodyPivot, geoCyl(0.1, 0.26, 0.78, 16), skirtMat, 0, 0.58, 0);
      robe.castShadow = true;
    } else if (clothWearer) {
      const skirt = place(bodyPivot, geoCyl(0.11, 0.2, 0.38, 16), skirtMat, 0, 0.78, 0);
      skirt.castShadow = true;
    }
    if (archetype !== 'acolyte') {
      const strips = clothWearer ? 5 : 6;
      for (let i = 0; i < strips; i++) {
        const ang = (i / (strips - 1) - 0.5) * (clothWearer ? 1.35 : 1.7);
        const len = clothWearer ? 0.26 : (0.2 + (i % 2) * 0.04);
        const strip = place(bodyPivot, geoCyl(0.014, 0.024, len, 5), skirtMat, Math.sin(ang) * 0.12, 0.98 - len * 0.5, 0.04);
        strip.rotation.z = -ang * 0.28;
        strip.rotation.x = 0.08;
        strip.userData.baseZ = strip.rotation.z;
        strip.castShadow = true;
        clothFolds.push(strip);
      }
    }

    const neckMat = clothWearer ? skinMat : darkArmorMat;
    place(bodyPivot, geoLathe('neck2', [
      [0.072, -0.04], [0.064, 0.04], [0.055, 0.12], [0.048, 0.18]
    ], 12), neckMat, 0, 1.68, 0.012);
    if (!clothWearer) {
      const gorget = new THREE.Mesh(geoTorus('gorget', 0.078, 0.016), armorToneMat);
      gorget.scale.setScalar(scale);
      gorget.rotation.x = Math.PI / 2;
      gorget.position.set(0, 1.74 * scale, 0.01 * scale);
      bodyPivot.add(gorget);
    }

    // Heroic Shoulder-Mounted 3-Segment Flowing Cape / Backpack Pivot
    capePivot.position.set(0, 1.64 * scale, -0.20 * scale);
    if (archetype === 'boticaria') {
      const pack = place(capePivot, geoSph(1, 8, 6), darkArmorMat, 0, -0.18, -0.08, 0.14, 0.16, 0.08);
      pack.position.set(0, -0.22 * scale, -0.10 * scale);
      pack.castShadow = true;
      capePivot.add(pack);
      const vialCols = [0xef4444, 0x22c55e, 0x38bdf8];
      vialCols.forEach((vc, idx) => {
        const vial = new THREE.Mesh(
          new THREE.CylinderGeometry(0.055 * scale, 0.055 * scale, 0.22 * scale, 6),
          new THREE.MeshStandardMaterial({ color: vc, emissive: vc, emissiveIntensity: 0.9 })
        );
        vial.position.set((-0.12 + idx * 0.12) * scale, 0.04 * scale, -0.12 * scale);
        capePivot.add(vial);
      });
    } else if (archetype === 'rastreacriptas') {
      for (let s = -1; s <= 1; s += 2) {
        const scarf = place(capePivot, geoCyl(0.02, 0.035, 0.7, 8), clothMat, s * 0.08, -0.36, -0.02, 0.35, 1, 0.2);
        scarf.position.set(s * 0.14 * scale, -0.46 * scale, -0.08 * scale);
        scarf.rotation.z = s * 0.12;
        scarf.rotation.x = 0.16;
        capePivot.add(scarf);
      }
    } else if (archetype === 'goblin') {
      const sackMat = new THREE.MeshStandardMaterial({ color: 0x6b3a16, roughness: 0.88 });
      const sack = new THREE.Mesh(new THREE.SphereGeometry(0.28 * scale, 8, 7), sackMat);
      sack.scale.set(1.05, 1.25, 0.95);
      sack.position.set(0, -0.22 * scale, -0.16 * scale);
      sack.castShadow = true;
      capePivot.add(sack);
      const nuggetMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.9, metalness: 0.8, roughness: 0.2 });
      for (let ng = -1; ng <= 1; ng += 2) {
        const nugget = new THREE.Mesh(new THREE.OctahedronGeometry(0.09 * scale, 0), nuggetMat);
        nugget.position.set(ng * 0.1 * scale, 0.1 * scale, -0.14 * scale);
        capePivot.add(nugget);
      }
    } else if (archetype === 'werewolf' || archetype === 'zombie' || archetype === 'brute' || archetype === 'acolyte') {
      // La silueta la marcan el cuerpo, la capucha o la melena.
    } else {
      // 3-Segment Articulated Heroic Mantle & Flowing War Cape (Spartan Crimson on cenizero)
      const activeCapeMat = (archetype === 'cenizero') ? crimsonClothMat : clothMat;
      const capeUpper = place(capePivot, geoArc(0.16, 0.22, 0.46, 1.8), activeCapeMat, 0, -0.24, -0.02);
      capeUpper.position.set(0, -0.24 * scale, -0.04 * scale);
      capeUpper.castShadow = true;
      capePivot.add(capeUpper);

      const claspL = new THREE.Mesh(new THREE.CylinderGeometry(0.038 * scale, 0.038 * scale, 0.028 * scale, 8), trimMat);
      claspL.rotation.x = Math.PI / 2;
      claspL.position.set(-0.16 * scale, -0.02 * scale, 0.0);
      capePivot.add(claspL);
      const claspR = claspL.clone();
      claspR.position.x = 0.16 * scale;
      capePivot.add(claspR);

      capeMidPivot.position.set(0, -0.34 * scale, -0.02 * scale);
      const capeMid = place(capeMidPivot, geoArc(0.18, 0.24, 0.48, 1.7), activeCapeMat, 0, -0.2, 0);
      capeMid.position.set(0, -0.2 * scale, 0);
      capeMid.castShadow = true;
      capeMidPivot.add(capeMid);
      capePivot.add(capeMidPivot);

      capeLowPivot.position.set(0, -0.32 * scale, 0);
      const capeLow = place(capeLowPivot, geoArc(0.2, 0.26, 0.42, 1.6), activeCapeMat, 0, -0.16, 0);
      capeLow.position.set(0, -0.16 * scale, 0);
      capeLow.castShadow = true;
      capeLowPivot.add(capeLow);
      capeMidPivot.add(capeLowPivot);
    }
    bodyPivot.add(capePivot);

    // Attach articulated gear overlay groups directly to rig pivots
    bodyPivot.add(equippedArmorGroup);
    capePivot.add(equippedCloakGroup);
    equippedAmuletGroup.position.set(0, 1.54 * scale, 0.25 * scale);
    bodyPivot.add(equippedAmuletGroup);

    // Armor Upgrade Overlay (activated when equipping armor gear)
    for (let s = -1; s <= 1; s += 2) {
      const upgPauldron = new THREE.Mesh(geoCap('paulPlate', Math.PI * 0.48), armorUpgradeMat);
      upgPauldron.scale.set(0.16 * scale, 0.09 * scale, 0.14 * scale);
      upgPauldron.position.set(s * 0.22 * scale, 1.6 * scale, 0.02 * scale);
      upgPauldron.rotation.z = s * -0.85;
      armorUpgradeGroup.add(upgPauldron);

    }
    const upgChest = new THREE.Mesh(geoSph(0.08, 8, 6), armorUpgradeMat);
    upgChest.scale.set(1.15 * scale, 0.7 * scale, 0.4 * scale);
    upgChest.position.set(0, 1.42 * scale, 0.27 * scale);
    armorUpgradeGroup.add(upgChest);
    bodyPivot.add(armorUpgradeGroup);

    // Relic Orbit Group (activated when equipping relic gear)
    const relicCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.13 * scale, 0), relicMat);
    relicCrystal.position.set(0.48 * scale, 1.72 * scale, 0.16 * scale);
    relicOrbGroup.add(relicCrystal);
    const relicRing = new THREE.Mesh(new THREE.TorusGeometry(0.2 * scale, 0.022 * scale, 6, 14), relicMat);
    relicRing.position.copy(relicCrystal.position);
    relicOrbGroup.add(relicRing);
    equippedRelicGroup.position.set(0.48 * scale, 1.72 * scale, 0.16 * scale);
    relicOrbGroup.add(equippedRelicGroup);
    bodyPivot.add(relicOrbGroup);

    // Visible Battle Wounds (shown below 72% HP)
    const woundSpecs = [
      [0.12, 1.44, 0.25, 0.20, 0.06, 0.45],
      [-0.14, 1.24, 0.23, 0.20, 0.06, -0.55],
      [0.28, 1.38, 0.12, 0.07, 0.20, 0.3]
    ];
    woundSpecs.forEach(([wx, wy, wz, sx, sy, rz]) => {
      const slash = new THREE.Mesh(new THREE.BoxGeometry(sx * scale, sy * scale, 0.06 * scale), woundMat);
      slash.position.set(wx * scale, wy * scale, wz * scale);
      slash.rotation.z = rz;
      woundGroup.add(slash);
    });
    bodyPivot.add(woundGroup);

    // ==================== HEROIC PROPORTIONAL HEAD & HELM (y = 1.88m) ====================
    head.position.set(0, 1.86 * scale, 0);
    const cowlSet = {
      rastreacriptas: 1, pielcambiante: 1, vigia: 1, cantor: 1, ghost: 1,
      acolyte: 1, tejedora: 1, sin_maestro: 1
    };
    const showFace = !!(cowlSet[archetype] || archetype === 'cenizero' || archetype === 'vampire' || archetype === 'goblin');
    const skullMat = archetype === 'goblin' ? primaryMat : (showFace ? skinMat : darkArmorMat);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.112 * scale, 14, 12), skullMat);
    skull.scale.set(1.0, 0.98, 1.02);
    skull.castShadow = true;
    head.add(skull);
    if (showFace) {
      const jaw = new THREE.Mesh(geoSph(0.058, 10, 8), skullMat);
      jaw.scale.set(0.92 * scale, 0.5 * scale, 0.88 * scale);
      jaw.position.set(0, -0.07 * scale, 0.04 * scale);
      head.add(jaw);
    }

    for (let s = -1; s <= 1; s += 2) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.016 * scale, 6, 5), eyeMat);
      eye.position.set(s * 0.04 * scale, 0.012 * scale, 0.1 * scale);
      head.add(eye);
    }

    const addCowl = (cloth) => {
      const cowlMat = regMat(makeToonMat(cloth.color.getHex(), {
        side: THREE.DoubleSide, roughness: 0.86, metalness: 0.02, flatBrushless: true
      }));
      const cowl = new THREE.Mesh(geoLatheArc('cowlDrape', [
        [0.04, 0.18], [0.12, 0.14], [0.15, 0.06], [0.16, -0.04],
        [0.2, -0.16], [0.28, -0.34], [0.3, -0.46]
      ], 16, 0.55, Math.PI * 2 - 1.15), cowlMat);
      cowl.scale.setScalar(scale);
      cowl.position.set(0, 0.02 * scale, -0.02 * scale);
      cowl.castShadow = true;
      head.add(cowl);
    };

    if (archetype === 'bestia_ceniza') {
      const bearMat = regMat(makeToonMat(0x734a2f));
      const runeMat = makeToonMat(0x88d474, { emissive: 0x4ca638, emissiveIntensity: 0.7 });
      const bearHead = new THREE.Mesh(geoSph(0.18, 10, 8), bearMat);
      bearHead.scale.set(1.15 * scale, 0.95 * scale, 1.2 * scale);
      bearHead.position.y = 0.03 * scale;
      head.add(bearHead);
      for (let s = -1; s <= 1; s += 2) {
        const ear = new THREE.Mesh(new THREE.CylinderGeometry(0.08 * scale, 0.08 * scale, 0.07 * scale, 6), bearMat);
        ear.rotation.x = Math.PI / 2;
        ear.position.set(s * 0.18 * scale, 0.22 * scale, 0);
        head.add(ear);
        const browRune = new THREE.Mesh(new THREE.BoxGeometry(0.1 * scale, 0.075 * scale, 0.03 * scale), runeMat);
        browRune.position.set(s * 0.12 * scale, 0.09 * scale, 0.22 * scale);
        head.add(browRune);
        const shRune = new THREE.Mesh(new THREE.TorusGeometry(0.11 * scale, 0.025 * scale, 4, 8), runeMat);
        shRune.position.set(s * 0.42 * scale, 1.60 * scale, 0.18 * scale);
        bodyPivot.add(shRune);
      }
      const muzzle = new THREE.Mesh(geoSph(0.1, 8, 6), boneMat);
      muzzle.scale.set(1.1 * scale, 0.7 * scale, 1.3 * scale);
      muzzle.position.set(0, -0.06 * scale, 0.22 * scale);
      head.add(muzzle);
      for (let sp = 0; sp < 3; sp++) {
        const dSpike = new THREE.Mesh(new THREE.ConeGeometry(0.07 * scale, 0.28 * scale, 4), trimMat);
        dSpike.position.set(0, (1.58 - sp * 0.18) * scale, -0.26 * scale);
        dSpike.rotation.x = -0.65;
        bodyPivot.add(dSpike);
      }
    } else if (archetype === 'cenizero') {
      const dome = new THREE.Mesh(geoCap('helmOpen', Math.PI * 0.46), bronzeMat);
      dome.scale.set(0.128 * scale, 0.132 * scale, 0.13 * scale);
      dome.position.y = 0.035 * scale;
      dome.castShadow = true;
      head.add(dome);
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.15 * scale, 0.026 * scale, 0.035 * scale), bronzeMat);
      brow.position.set(0, 0.028 * scale, 0.09 * scale);
      head.add(brow);
      for (let s = -1; s <= 1; s += 2) {
        const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.016 * scale, 0.09 * scale, 0.055 * scale), bronzeMat);
        cheek.position.set(s * 0.085 * scale, -0.04 * scale, 0.045 * scale);
        cheek.rotation.y = s * -0.42;
        cheek.rotation.z = s * 0.12;
        head.add(cheek);
      }
      const nasal = new THREE.Mesh(new THREE.BoxGeometry(0.016 * scale, 0.07 * scale, 0.02 * scale), bronzeMat);
      nasal.position.set(0, -0.02 * scale, 0.112 * scale);
      head.add(nasal);
      const plume = new THREE.Mesh(geoLathe('ashPlume', [
        [0.01, 0], [0.026, 0.04], [0.018, 0.1], [0.004, 0.16]
      ], 8), crimsonClothMat);
      plume.scale.setScalar(scale);
      plume.position.set(0, 0.12 * scale, -0.02 * scale);
      plume.rotation.x = -0.35;
      plume.castShadow = true;
      head.add(plume);
    } else if (archetype === 'rastreacriptas') {
      addCowl(primaryMat);
      const mask = new THREE.Mesh(geoSph(0.05, 8, 6), darkArmorMat);
      mask.scale.set(1.2 * scale, 0.38 * scale, 0.36 * scale);
      mask.position.set(0, 0.015 * scale, 0.09 * scale);
      head.add(mask);
    } else if (archetype === 'tejedor') {
      const miter = new THREE.Mesh(geoLathe('miter', [
        [0.1, -0.02], [0.16, 0.06], [0.12, 0.16], [0.04, 0.28], [0.0, 0.34]
      ], 12), primaryMat);
      miter.scale.setScalar(scale);
      miter.position.set(0, 0.08 * scale, -0.02 * scale);
      head.add(miter);
      const beard = new THREE.Mesh(new THREE.ConeGeometry(0.16 * scale, 0.34 * scale, 5), boneMat);
      beard.rotation.x = Math.PI;
      beard.position.set(0, -0.18 * scale, 0.15 * scale);
      head.add(beard);
      const crown = new THREE.Mesh(new THREE.TorusGeometry(0.23 * scale, 0.028 * scale, 6, 16), trimMat);
      crown.rotation.x = Math.PI / 2;
      crown.position.y = 0.17 * scale;
      head.add(crown);
      floatingParts.push({ mesh: crown, axis: 'z', speed: 1.8 });
    } else if (archetype === 'boticaria') {
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.42 * scale, 0.44 * scale, 0.045 * scale, 10), darkArmorMat);
      brim.position.y = 0.12 * scale;
      head.add(brim);
      const hatCone = new THREE.Mesh(new THREE.ConeGeometry(0.22 * scale, 0.40 * scale, 8), darkArmorMat);
      hatCone.position.set(0, 0.32 * scale, -0.02 * scale);
      hatCone.rotation.x = -0.12;
      head.add(hatCone);
      const faceMask = new THREE.Mesh(new THREE.SphereGeometry(0.1 * scale, 10, 8), boneMat);
      faceMask.position.set(0, -0.01 * scale, 0.04 * scale);
      head.add(faceMask);
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.085 * scale, 0.32 * scale, 5), boneMat);
      beak.rotation.x = Math.PI * 0.44;
      beak.position.set(0, -0.04 * scale, 0.26 * scale);
      head.add(beak);
      for (let s = -1; s <= 1; s += 2) {
        const goggle = new THREE.Mesh(
          new THREE.CylinderGeometry(0.06 * scale, 0.06 * scale, 0.06 * scale, 8),
          makeToonMat(0x52a361, { emissive: 0x3b7a47, emissiveIntensity: 0.65 })
        );
        goggle.rotation.x = Math.PI / 2;
        goggle.position.set(s * 0.085 * scale, 0.03 * scale, 0.19 * scale);
        head.add(goggle);
      }
      const bandolier = new THREE.Mesh(geoCyl(0.035, 0.035, 0.62, 8), darkArmorMat);
      bandolier.scale.setScalar(scale);
      bandolier.position.set(0, 1.36 * scale, 0.02 * scale);
      bandolier.rotation.z = 0.58;
      bodyPivot.add(bandolier);
    } else if (archetype === 'pielcambiante') {
      addCowl(primaryMat);
      for (let s = -1; s <= 1; s += 2) {
        const antler = new THREE.Mesh(new THREE.ConeGeometry(0.042 * scale, 0.32 * scale, 4), trimMat);
        antler.position.set(s * 0.17 * scale, 0.24 * scale, 0.02 * scale);
        antler.rotation.z = s * -0.52;
        head.add(antler);
      }
      const moss = new THREE.Mesh(geoArc(0.16, 0.2, 0.55, 1.5), trimMat);
      moss.scale.setScalar(scale);
      moss.position.set(0, 1.24 * scale, -0.18 * scale);
      bodyPivot.add(moss);
    } else if (archetype === 'vigia') {
      addCowl(primaryMat);
      const wrap = new THREE.Mesh(new THREE.BoxGeometry(0.16 * scale, 0.045 * scale, 0.04 * scale), darkArmorMat);
      wrap.position.set(0, -0.055 * scale, 0.09 * scale);
      head.add(wrap);
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.055 * scale, 0.055 * scale, 0.05 * scale, 8), trimMat);
      lens.rotation.x = Math.PI / 2;
      lens.position.set(0.08 * scale, 0.03 * scale, 0.18 * scale);
      head.add(lens);
      const quiver = new THREE.Mesh(new THREE.CylinderGeometry(0.095 * scale, 0.08 * scale, 0.56 * scale, 6), darkArmorMat);
      quiver.position.set(-0.20 * scale, -0.20 * scale, -0.12 * scale);
      quiver.rotation.z = 0.32;
      capePivot.add(quiver);
    } else if (archetype === 'centinela') {
      const dome = new THREE.Mesh(geoCap('helmClosed', Math.PI * 0.5), steelMat);
      dome.scale.set(0.118 * scale, 0.116 * scale, 0.12 * scale);
      dome.position.y = 0.03 * scale;
      dome.castShadow = true;
      head.add(dome);
      const face = new THREE.Mesh(geoSph(0.078, 12, 8), steelMat);
      face.scale.set(1.0 * scale, 0.62 * scale, 0.22 * scale);
      face.position.set(0, -0.012 * scale, 0.055 * scale);
      head.add(face);
      for (let s = -1; s <= 1; s += 2) {
        const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.016 * scale, 0.08 * scale, 0.05 * scale), steelMat);
        cheek.position.set(s * 0.078 * scale, -0.04 * scale, 0.04 * scale);
        cheek.rotation.y = s * -0.4;
        head.add(cheek);
      }
      const visorSlit = new THREE.Mesh(new THREE.BoxGeometry(0.1 * scale, 0.012 * scale, 0.02 * scale), new THREE.MeshBasicMaterial({ color: 0x0c0a09 }));
      visorSlit.position.set(0, 0.012 * scale, 0.1 * scale);
      head.add(visorSlit);
      const crest = new THREE.Mesh(geoCyl(0.01, 0.018, 0.1, 6), trimMat);
      crest.scale.setScalar(scale);
      crest.position.set(0, 0.15 * scale, -0.01 * scale);
      head.add(crest);
    } else if (archetype === 'cantor') {
      addCowl(primaryMat);
      [1.24, 1.40].forEach((ry) => {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.34 * scale, 0.045 * scale, 0.05 * scale), trimMat);
        rib.position.set(0, ry * scale, 0.25 * scale);
        bodyPivot.add(rib);
      });
    } else if (archetype === 'sin_maestro') {
      const patch = new THREE.Mesh(new THREE.BoxGeometry(0.16 * scale, 0.06 * scale, 0.06 * scale), trimMat);
      patch.position.set(-0.07 * scale, 0.06 * scale, 0.16 * scale);
      head.add(patch);
      const shackle = new THREE.Mesh(new THREE.TorusGeometry(0.19 * scale, 0.032 * scale, 5, 10), steelMat);
      shackle.rotation.x = Math.PI / 2;
      shackle.position.set(0, 1.72 * scale, 0);
      bodyPivot.add(shackle);
      const apron = new THREE.Mesh(geoArc(0.12, 0.18, 0.46, 1.6), darkArmorMat);
      apron.scale.setScalar(scale);
      apron.position.set(0, 1.05 * scale, 0.18 * scale);
      bodyPivot.add(apron);
    } else if (archetype === 'boss1') {
      const cageHelm = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * scale, 0.24 * scale, 0.34 * scale, 8), steelMat);
      cageHelm.position.y = 0.04 * scale;
      head.add(cageHelm);
      for (let b = -1; b <= 1; b++) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.032 * scale, 0.28 * scale, 0.04 * scale), darkArmorMat);
        bar.position.set(b * 0.075 * scale, 0.03 * scale, 0.22 * scale);
        head.add(bar);
      }
    } else if (archetype === 'boss2') {
      const cap = new THREE.Mesh(
        new THREE.ConeGeometry(0.46 * scale, 0.30 * scale, 10),
        new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x059669, emissiveIntensity: 0.9, roughness: 0.35, flatShading: true })
      );
      cap.position.y = 0.22 * scale;
      head.add(cap);
    } else if (archetype === 'boss_spider') {
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.20 * scale, 0.16 * scale, 0.22 * scale, 6), trimMat);
      crown.position.y = 0.20 * scale;
      head.add(crown);
      const abdomen = new THREE.Mesh(new THREE.SphereGeometry(0.50 * scale, 8, 7), darkArmorMat);
      abdomen.scale.set(1.12, 0.88, 1.48);
      abdomen.position.set(0, 0.88 * scale, -0.58 * scale);
      abdomen.castShadow = true;
      bodyPivot.add(abdomen);
      const abGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.2 * scale, 0), trimMat);
      abGem.position.set(0, 1.32 * scale, -0.62 * scale);
      bodyPivot.add(abGem);
      for (let side = -1; side <= 1; side += 2) {
        for (let legIdx = -1; legIdx <= 1; legIdx++) {
          const spLeg = new THREE.Mesh(geoCyl(0.03, 0.018, 0.5, 6), primaryMat);
          spLeg.scale.setScalar(scale);
          spLeg.rotation.z = Math.PI / 2 + side * -0.25;
          spLeg.position.set(side * 0.52 * scale, 0.92 * scale, (-0.32 + legIdx * 0.24) * scale);
          spLeg.rotation.y = side * legIdx * 0.35;
          bodyPivot.add(spLeg);
        }
      }
    } else if (archetype === 'boss_champion') {
      for (let s = -1; s <= 1; s += 2) {
        const cHorn = new THREE.Mesh(new THREE.ConeGeometry(0.075 * scale, 0.42 * scale, 5), trimMat);
        cHorn.position.set(s * 0.18 * scale, 0.22 * scale, 0.02 * scale);
        cHorn.rotation.z = s * -0.58;
        head.add(cHorn);
      }
      const jaw = new THREE.Mesh(geoSph(0.08, 8, 6), trimMat);
      jaw.scale.set(1.2 * scale, 0.55 * scale, 0.9 * scale);
      jaw.position.set(0, -0.10 * scale, 0.12 * scale);
      head.add(jaw);
    } else if (archetype === 'boss3') {
      const miter = new THREE.Mesh(new THREE.ConeGeometry(0.20 * scale, 0.46 * scale, 5), darkArmorMat);
      miter.position.y = 0.24 * scale;
      head.add(miter);
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(0.58 * scale, 0.045 * scale, 6, 18),
        new THREE.MeshStandardMaterial({ color: 0xc084fc, emissive: 0x9333ea, emissiveIntensity: 1.1 })
      );
      halo.position.set(0, 1.98 * scale, -0.28 * scale);
      bodyPivot.add(halo);
      floatingParts.push({ mesh: halo, axis: 'z', speed: 1.4 });
    } else if (archetype === 'boss4') {
      for (let s = -1; s <= 1; s += 2) {
        const bigHorn = new THREE.Mesh(new THREE.ConeGeometry(0.09 * scale, 0.48 * scale, 6), trimMat);
        bigHorn.position.set(s * 0.19 * scale, 0.24 * scale, 0.03 * scale);
        bigHorn.rotation.z = s * -0.55;
        bigHorn.rotation.x = 0.2;
        head.add(bigHorn);

        const wing = new THREE.Mesh(
          geoArc(0.08, 0.2, 0.8, 0.9),
          new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 0.85, roughness: 0.4, metalness: 0.2, side: THREE.DoubleSide })
        );
        wing.scale.setScalar(scale);
        wing.position.set(s * 0.38 * scale, 1.68 * scale, -0.30 * scale);
        wing.rotation.z = s * -0.45;
        wing.rotation.y = s * 0.35;
        bodyPivot.add(wing);
      }
    } else if (archetype === 'ghost') {
      addCowl(clothMat);
      const ghostRing = new THREE.Mesh(new THREE.TorusGeometry(0.45 * scale, 0.028 * scale, 5, 14), trimMat);
      ghostRing.rotation.x = Math.PI / 2;
      ghostRing.position.set(0, 1.08 * scale, 0);
      bodyPivot.add(ghostRing);
      floatingParts.push({ mesh: ghostRing, axis: 'y', speed: 2.0 });
    } else if (archetype === 'tor_cobrador') {
      const nobleSkull = new THREE.Mesh(new THREE.OctahedronGeometry(0.22 * scale, 1), boneMat);
      head.add(nobleSkull);
      const goldCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.20 * scale, 0.17 * scale, 0.22 * scale, 5), makeMetalMat(0xc99c42));
      goldCrown.position.y = 0.22 * scale;
      head.add(goldCrown);
      const highCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.38 * scale, 0.24 * scale, 0.36 * scale, 7, 1, true, Math.PI * 0.65, Math.PI * 1.7), makeToonMat(0x7d1920, { side: THREE.DoubleSide }));
      highCollar.position.set(0, 1.80 * scale, -0.05 * scale);
      bodyPivot.add(highCollar);
    } else if (archetype === 'tor_sed') {
      for (let s = -1; s <= 1; s += 2) {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.065 * scale, 0.46 * scale, 5), darkArmorMat);
        horn.position.set(s * 0.16 * scale, 0.28 * scale, 0);
        horn.rotation.z = s * -0.35;
        head.add(horn);
      }
      const eyeCloak = new THREE.Mesh(
        geoArc(0.28, 0.36, 0.9, 1.7),
        makeToonMat(0xffffff, { map: getShieldEmblemTex('eyes', '#232c42', '#e0d6c2') })
      );
      eyeCloak.scale.setScalar(scale);
      eyeCloak.position.set(0, 1.18 * scale, -0.22 * scale);
      bodyPivot.add(eyeCloak);
    } else if (archetype === 'tor_techo') {
      const jCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.36 * scale, 0.22 * scale, 0.38 * scale, 6), makeToonMat(0x3f273d));
      jCollar.position.set(0, 1.80 * scale, -0.06 * scale);
      bodyPivot.add(jCollar);
      for (let m = 0; m < 2; m++) {
        const mask = new THREE.Mesh(new THREE.SphereGeometry(0.16 * scale, 6, 6), boneMat);
        mask.position.set(m * 0.11 * scale, (0.03 - m * 0.06) * scale, (0.18 - m * 0.025) * scale);
        head.add(mask);
      }
    } else if (archetype === 'tor_tos') {
      const oliveMat = regMat(makeToonMat(0x526140));
      const belly = new THREE.Mesh(new THREE.SphereGeometry(0.46 * scale, 8, 7), oliveMat);
      belly.position.set(0, 1.16 * scale, 0.08 * scale);
      bodyPivot.add(belly);
      const mawCore = new THREE.Mesh(new THREE.CylinderGeometry(0.26 * scale, 0.26 * scale, 0.08 * scale, 8), new THREE.MeshBasicMaterial({ color: 0x1d1210 }));
      mawCore.rotation.x = Math.PI / 2;
      mawCore.position.set(0, 1.16 * scale, 0.52 * scale);
      bodyPivot.add(mawCore);
      for (let t = 0; t < 8; t++) {
        const a = (t / 8) * Math.PI * 2;
        const fang = new THREE.Mesh(new THREE.ConeGeometry(0.045 * scale, 0.15 * scale, 4), boneMat);
        fang.position.set(Math.cos(a) * 0.21 * scale, 1.16 * scale + Math.sin(a) * 0.19 * scale, 0.54 * scale);
        fang.rotation.z = a + Math.PI / 2;
        bodyPivot.add(fang);
      }
      const necklaceSkull = new THREE.Mesh(new THREE.OctahedronGeometry(0.11 * scale, 0), boneMat);
      necklaceSkull.position.set(0, 1.56 * scale, 0.34 * scale);
      bodyPivot.add(necklaceSkull);
    } else if (archetype === 'arquitecto') {
      const monolith = new THREE.Mesh(geoSph(0.18, 10, 8), steelMat);
      monolith.scale.set(1.15 * scale, 1.05 * scale, 1.12 * scale);
      monolith.position.y = 0.04 * scale;
      head.add(monolith);
      const core = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.16 * scale, 0),
        new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xd97706, emissiveIntensity: 1.4 })
      );
      core.position.set(0, 1.40 * scale, 0.28 * scale);
      bodyPivot.add(core);
      floatingParts.push({ mesh: core, axis: 'y', speed: 2.2 });
    } else if (archetype === 'tejedora') {
      addCowl(primaryMat);
      for (let k = 0; k < 4; k++) {
        const ang = (k / 4) * Math.PI * 2;
        const shard = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.10 * scale, 0),
          new THREE.MeshStandardMaterial({ color: 0xe9d5ff, emissive: 0xa855f7, emissiveIntensity: 1.4 })
        );
        shard.position.set(Math.cos(ang) * 0.54 * scale, 1.72 * scale, -0.22 * scale + Math.sin(ang) * 0.22 * scale);
        bodyPivot.add(shard);
        floatingParts.push({ mesh: shard, axis: 'y', speed: 2.5 });
      }
    }

    if (isBoss || kind === 'enemy') {
      const headVar = Math.abs(variantSeed) % 3;
      const backVar = Math.abs(variantSeed >> 4) % 3;

      if (archetype === 'acolyte') {
        silhouette.x = 0.08;
        addCowl(primaryMat);
        const mask = new THREE.Mesh(geoSph(0.06, 8, 6), trimMat);
        mask.scale.set(1.15 * scale, 0.45 * scale, 0.4 * scale);
        mask.position.set(0, 0.01 * scale, 0.09 * scale);
        head.add(mask);
      } else if (archetype === 'brute') {
        addCowl(darkArmorMat);
        silhouette.x = 0.32;
        silhouette.bx = 1.22;
        silhouette.by = 0.9;
        const brow = new THREE.Mesh(new THREE.BoxGeometry(0.16 * scale, 0.03 * scale, 0.04 * scale), steelMat);
        brow.position.set(0, 0.02 * scale, 0.09 * scale);
        head.add(brow);
      } else if (archetype === 'pyre') {
        const pot = new THREE.Mesh(
          new THREE.DodecahedronGeometry(0.26 * scale, 0),
          new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 1.45, roughness: 0.2 })
        );
        pot.position.set(0, 1.38 * scale, -0.28 * scale);
        bodyPivot.add(pot);
        floatingParts.push({ mesh: pot, axis: 'y', speed: 3.5 });
      } else if (archetype === 'zombie') {
        silhouette.x = 0.28;
        silhouette.z = 0.16;
        silhouette.by = 0.94;
        head.rotation.z = 0.28;
        head.rotation.x = 0.22;
        eyeMat.color.setHex(0xa3e635);
        const jaw = new THREE.Mesh(geoSph(0.07, 7, 5), darkArmorMat);
        jaw.scale.set(1.1 * scale, 0.6 * scale, 0.9 * scale);
        jaw.position.set(0, -0.12 * scale, 0.10 * scale);
        head.add(jaw);
        [1.22, 1.34, 1.46].forEach((ry) => {
          const rib = new THREE.Mesh(geoCyl(0.012, 0.012, 0.3, 6), boneMat);
          rib.scale.setScalar(scale);
          rib.rotation.z = Math.PI / 2;
          rib.position.set(0, ry * scale, 0.24 * scale);
          bodyPivot.add(rib);
        });
      } else if (archetype === 'vampire') {
        eyeMat.color.setHex(0xfb7185);
        const fangMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25 });
        for (let s = -1; s <= 1; s += 2) {
          const fang = new THREE.Mesh(new THREE.ConeGeometry(0.024 * scale, 0.09 * scale, 4), fangMat);
          fang.rotation.x = Math.PI;
          fang.position.set(s * 0.05 * scale, -0.07 * scale, 0.18 * scale);
          head.add(fang);
        }
        silhouette.by = 1.14;
        silhouette.x = -0.04;
        const collar = new THREE.Mesh(
          new THREE.CylinderGeometry(0.26 * scale, 0.15 * scale, 0.26 * scale, 12, 1, true, Math.PI * 0.75, Math.PI * 1.55),
          crimsonClothMat
        );
        collar.position.set(0, 1.62 * scale, -0.05 * scale);
        bodyPivot.add(collar);
      } else if (archetype === 'werewolf') {
        silhouette.x = 0.48;
        silhouette.foot = -0.9;
        silhouette.bx = 1.08;
        eyeMat.color.setHex(0xf97316);
        const snout = new THREE.Mesh(geoSph(0.08, 10, 8), darkArmorMat);
        snout.scale.set(0.85 * scale, 0.62 * scale, 1.7 * scale);
        snout.position.set(0, -0.05 * scale, 0.22 * scale);
        head.add(snout);
        for (let s = -1; s <= 1; s += 2) {
          const ear = new THREE.Mesh(new THREE.ConeGeometry(0.065 * scale, 0.24 * scale, 4), primaryMat);
          ear.position.set(s * 0.12 * scale, 0.21 * scale, -0.02 * scale);
          ear.rotation.z = s * -0.18;
          head.add(ear);
        }
        for (let sp = 0; sp < 3; sp++) {
          const mane = new THREE.Mesh(new THREE.ConeGeometry(0.095 * scale, 0.28 * scale, 5), darkArmorMat);
          mane.position.set(0, (1.66 - sp * 0.15) * scale, -0.26 * scale);
          mane.rotation.x = -0.6;
          bodyPivot.add(mane);
        }
      } else if (archetype === 'goblin') {
        eyeMat.color.setHex(0xfef08a);
        for (let s = -1; s <= 1; s += 2) {
          const gEar = new THREE.Mesh(new THREE.ConeGeometry(0.07 * scale, 0.36 * scale, 5), primaryMat);
          gEar.position.set(s * 0.2 * scale, 0.04 * scale, 0.0 * scale);
          gEar.rotation.z = s * -1.25;
          head.add(gEar);
        }
        const bandana = new THREE.Mesh(geoCap('helmOpen', Math.PI * 0.5), clothMat);
        bandana.scale.set(0.14 * scale, 0.1 * scale, 0.14 * scale);
        bandana.position.set(0, 0.06 * scale, -0.01 * scale);
        head.add(bandana);
      } else if (archetype === 'stalker') {
        if (headVar === 0) {
          for (let s = -1; s <= 1; s += 2) {
            const horn = new THREE.Mesh(new THREE.ConeGeometry(0.05 * scale, 0.26 * scale, 5), trimMat);
            horn.position.set(s * 0.15 * scale, 0.18 * scale, 0.03 * scale);
            horn.rotation.z = s * -0.45;
            head.add(horn);
          }
        } else if (headVar === 1) {
          for (let s = -1; s <= 1; s += 2) {
            const ramHorn = new THREE.Mesh(new THREE.ConeGeometry(0.058 * scale, 0.28 * scale, 5), steelMat);
            ramHorn.position.set(s * 0.13 * scale, 0.09 * scale, 0.16 * scale);
            ramHorn.rotation.x = Math.PI * 0.35;
            head.add(ramHorn);
          }
        } else {
          const ironCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.21 * scale, 0.18 * scale, 0.17 * scale, 6), steelMat);
          ironCrown.position.y = 0.16 * scale;
          head.add(ironCrown);
        }

        if (backVar === 1) {
          const banner = new THREE.Mesh(new THREE.CylinderGeometry(0.028 * scale, 0.028 * scale, 0.78 * scale, 5), steelMat);
          banner.position.set(0, 1.80 * scale, -0.25 * scale);
          bodyPivot.add(banner);
          const pennant = new THREE.Mesh(new THREE.BoxGeometry(0.24 * scale, 0.32 * scale, 0.035 * scale), clothMat);
          pennant.position.set(0, 2.04 * scale, -0.27 * scale);
          bodyPivot.add(pennant);
        } else if (backVar === 2) {
          for (let sp = 0; sp < 2; sp++) {
            const bSpike = new THREE.Mesh(new THREE.ConeGeometry(0.06 * scale, 0.28 * scale, 4), trimMat);
            bSpike.position.set((sp === 0 ? -0.14 : 0.14) * scale, 1.58 * scale, -0.26 * scale);
            bSpike.rotation.x = -0.55;
            bodyPivot.add(bSpike);
          }
        }

        if (floorNum === 2) {
          const shroom = new THREE.Mesh(
            new THREE.ConeGeometry(0.18 * scale, 0.14 * scale, 7),
            new THREE.MeshStandardMaterial({ color: 0x4ade80, emissive: 0x16a34a, emissiveIntensity: 0.9 })
          );
          shroom.position.set(-0.22 * scale, 1.66 * scale, 0.04 * scale);
          bodyPivot.add(shroom);
        } else if (floorNum === 3) {
          const boneSpike = new THREE.Mesh(new THREE.ConeGeometry(0.07 * scale, 0.30 * scale, 5), trimMat);
          boneSpike.position.set(-0.28 * scale, 1.62 * scale, -0.12 * scale);
          boneSpike.rotation.x = -0.5;
          bodyPivot.add(boneSpike);
        }
      }
    }
    bodyPivot.add(head);

    // ==================== HEROIC ARMS, PAULDRONS & GAUNTLETS ====================
    const buildArm = (armGrp, side) => {
      armGrp.position.set(side * 0.18 * scale, 1.5 * scale, 0);
      armGrp.rotation.z = side * 0.16;
      const deltoid = place(armGrp, geoSph(0.105, 12, 10), primaryMat, side * -0.03, 0.02, 0);
      deltoid.castShadow = true;
      const armpit = place(armGrp, geoSph(0.055, 8, 6), primaryMat, side * -0.045, -0.05, 0.01);
      armpit.castShadow = true;

      const pauldronGrp = new THREE.Group();
      const paulMat = isBoss ? trimMat : armorToneMat;
      const shell = new THREE.Mesh(geoCap('paulHug', Math.PI * 0.82), paulMat);
      shell.scale.set(0.12 * scale, 0.1 * scale, 0.115 * scale);
      shell.position.set(side * 0.005 * scale, 0.01 * scale, 0);
      shell.rotation.z = side * -0.18;
      shell.rotation.x = -0.08;
      shell.castShadow = true;
      pauldronGrp.add(shell);
      const layer = new THREE.Mesh(geoCap('paulLayer', Math.PI * 0.55), trimMat);
      layer.scale.set(0.085 * scale, 0.06 * scale, 0.08 * scale);
      layer.position.set(side * 0.012 * scale, 0.045 * scale, 0.004 * scale);
      layer.rotation.z = side * -0.12;
      layer.castShadow = true;
      pauldronGrp.add(layer);
      armGrp.add(pauldronGrp);
      if (side > 0) breakableArmor = pauldronGrp;

      const upperArm = place(armGrp, geoLathe('upperArm4', [
        [0.062, -0.02], [0.066, -0.1], [0.05, -0.2], [0.044, -0.3]
      ], 12), primaryMat, 0, 0, 0);
      upperArm.castShadow = true;
      upperArm.userData.hitZone = 'brazo';
      const elbowGrp = side < 0 ? leftElbow : rightElbow;
      elbowGrp.position.set(0, -0.3 * scale, 0);
      elbowGrp.rotation.x = 0.28;
      place(elbowGrp, geoSph(0.046, 10, 8), darkArmorMat, 0, 0, 0);
      const couter = new THREE.Mesh(geoTorus('couter', 0.048, 0.012), paulMat);
      couter.scale.setScalar(scale);
      couter.rotation.y = Math.PI / 2;
      elbowGrp.add(couter);
      const fore = place(elbowGrp, geoLathe('forearm3', [
        [0.044, -0.02], [0.048, -0.1], [0.036, -0.2], [0.03, -0.28]
      ], 12), (archetype === 'cenizero') ? bronzeMat : steelMat, 0, 0, 0);
      fore.castShadow = true;
      const hand = place(elbowGrp, geoLathe('gauntlet', [
        [0.028, 0.02], [0.04, -0.01], [0.034, -0.06], [0.016, -0.1]
      ], 8), darkArmorMat, 0, -0.28, 0.01);
      hand.castShadow = true;
      armGrp.add(elbowGrp);
      bodyPivot.add(armGrp);
    };
    buildArm(leftArm, -1);
    buildArm(rightArm, 1);
    if (archetype === 'zombie') {
      leftArm.position.y -= 0.12 * scale;
      leftArm.rotation.z = -0.42;
    }
    if (archetype === 'werewolf') {
      leftFoot.position.y = -0.18 * scale;
      rightFoot.position.y = -0.18 * scale;
      leftFoot.position.z = 0.1 * scale;
      rightFoot.position.z = 0.1 * scale;
    }

    weaponPivot.position.set(0, -0.3 * scale, 0.04 * scale);
    weaponPivot.add(baseWeaponGroup);
    weaponPivot.add(equippedWeaponGroup);
    rightElbow.add(weaponPivot);
    offhandPivot.position.set(0, -0.3 * scale, 0.04 * scale);
    offhandPivot.add(baseOffhandGroup);
    offhandPivot.add(equippedOffhandGroup);
    leftElbow.add(offhandPivot);

    // ==================== SCULPTED WEAPONS & OFFHANDS ====================
    const makeGlowMat = (baseCol, emCol, emInt) => {
      const m = makeToonMat(baseCol, {
        emissive: emCol,
        emissiveIntensity: Math.min(0.65, emInt * 0.55)
      });
      weaponGlowMats.push(m);
      return m;
    };

    if (archetype === 'cenizero' || archetype === 'arquitecto' || archetype === 'boss4') {
      // Sculpted Greatsword / Siege Blade: pommel + grip + horned guard + fuller + beveled tip
      const bladeMat = makeGlowMat(0xdce2eb, archetype === 'boss4' ? 0xf97316 : color, 0.45);
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.032 * scale, 0.036 * scale, 0.22 * scale, 8), darkArmorMat);
      grip.rotation.x = Math.PI * 0.44;
      grip.position.set(0, 0.0, 0.04 * scale);
      baseWeaponGroup.add(grip);
      for (let wr = 0; wr < 3; wr++) {
        const ring = new THREE.Mesh(geoTorus('gripRing', 0.04, 0.008), trimMat);
        ring.scale.setScalar(scale);
        ring.rotation.x = Math.PI * 0.44;
        ring.position.set(0, -0.02 + wr * 0.045 * scale, 0.0 + wr * 0.04 * scale);
        baseWeaponGroup.add(ring);
      }
      const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.042 * scale, 8, 6), trimMat);
      pommel.scale.set(1, 0.8, 1);
      pommel.position.set(0, -0.04 * scale, -0.06 * scale);
      baseWeaponGroup.add(pommel);

      const guard = addInkOutline(new THREE.Mesh(new THREE.CylinderGeometry(0.022 * scale, 0.022 * scale, 0.22 * scale, 8), trimMat), 1.08);
      guard.rotation.z = Math.PI / 2;
      guard.rotation.x = Math.PI * 0.44;
      guard.position.set(0, 0.1 * scale, 0.16 * scale);
      baseWeaponGroup.add(guard);
      for (let s = -1; s <= 1; s += 2) {
        const quillon = new THREE.Mesh(new THREE.ConeGeometry(0.02 * scale, 0.09 * scale, 6), trimMat);
        quillon.rotation.z = s * Math.PI / 2;
        quillon.position.set(s * 0.12 * scale, 0.1 * scale, 0.16 * scale);
        baseWeaponGroup.add(quillon);
      }

      const blade = addInkOutline(new THREE.Mesh(new THREE.BoxGeometry(0.08 * scale, 0.9 * scale, 0.02 * scale), bladeMat), 1.07);
      blade.rotation.x = Math.PI * 0.44;
      blade.position.set(0, 0.26 * scale, 0.64 * scale);
      blade.castShadow = true;
      baseWeaponGroup.add(blade);
      const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.016 * scale, 0.78 * scale, 0.01 * scale), trimMat);
      ridge.rotation.x = Math.PI * 0.44;
      ridge.position.set(0, 0.26 * scale, 0.655 * scale);
      baseWeaponGroup.add(ridge);

      const tip = addInkOutline(new THREE.Mesh(new THREE.ConeGeometry(0.042 * scale, 0.16 * scale, 4), bladeMat), 1.08);
      tip.scale.z = 0.38;
      tip.rotation.x = Math.PI * 0.44;
      tip.position.set(0, 0.36 * scale, 1.18 * scale);
      baseWeaponGroup.add(tip);

      if (archetype === 'cenizero') {
        // Concave Bronze Hoplon Round Shield with Blood-Crimson Rim & Boss
        const hoplonDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.45 * scale, 0.48 * scale, 0.055 * scale, 16), crimsonClothMat);
        hoplonDisc.rotation.z = Math.PI / 2;
        hoplonDisc.position.set(-0.14 * scale, 0.08 * scale, 0.14 * scale);
        hoplonDisc.castShadow = true;
        baseOffhandGroup.add(hoplonDisc);
        const hoplonRim = new THREE.Mesh(new THREE.TorusGeometry(0.45 * scale, 0.038 * scale, 6, 16), bronzeMat);
        hoplonRim.rotation.y = Math.PI / 2;
        hoplonRim.position.set(-0.17 * scale, 0.08 * scale, 0.14 * scale);
        baseOffhandGroup.add(hoplonRim);
        const shieldBoss = new THREE.Mesh(new THREE.SphereGeometry(0.11 * scale, 8, 6), bronzeMat);
        shieldBoss.scale.set(0.55, 1, 1);
        shieldBoss.position.set(-0.18 * scale, 0.08 * scale, 0.14 * scale);
        baseOffhandGroup.add(shieldBoss);
      }
    } else if (archetype === 'rastreacriptas' || archetype === 'tejedora') {
      // Twin Curved Runic Daggers / Shadow Blades
      const dMat = makeGlowMat(0xe0f2fe, archetype === 'tejedora' ? 0xa855f7 : 0x0284c7, 0.85);
      const addDagger = (piv) => {
        const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.016 * scale, 0.02 * scale, 0.11 * scale, 6), darkArmorMat);
        grip.rotation.x = Math.PI / 2;
        grip.position.set(0, 0, 0.05 * scale);
        piv.add(grip);
        const pom = new THREE.Mesh(new THREE.SphereGeometry(0.022 * scale, 6, 5), trimMat);
        pom.position.set(0, 0, -0.01 * scale);
        piv.add(pom);
        const guardD = new THREE.Mesh(new THREE.TorusGeometry(0.042 * scale, 0.008 * scale, 5, 10), trimMat);
        guardD.position.set(0, 0, 0.11 * scale);
        piv.add(guardD);
        const blade = new THREE.Mesh(new THREE.ConeGeometry(0.028 * scale, 0.42 * scale, 6), dMat);
        blade.rotation.x = Math.PI * 0.5;
        blade.position.set(0, 0, 0.32 * scale);
        piv.add(blade);
      };
      addDagger(baseWeaponGroup);
      addDagger(baseOffhandGroup);
    } else if (archetype === 'tejedor') {
      // Runic Staff + Floating Open Grimoire
      const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.045 * scale, 0.055 * scale, 1.65 * scale, 7), darkArmorMat);
      staff.position.set(0, 0.24 * scale, 0.22 * scale);
      staff.rotation.x = 0.22;
      baseWeaponGroup.add(staff);

      const staffRing = new THREE.Mesh(new THREE.TorusGeometry(0.18 * scale, 0.03 * scale, 6, 14), trimMat);
      staffRing.position.set(0, 1.04 * scale, 0.4 * scale);
      baseWeaponGroup.add(staffRing);

      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.15 * scale, 0), makeGlowMat(accent, color, 1.4));
      orb.position.copy(staffRing.position);
      baseWeaponGroup.add(orb);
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
      baseOffhandGroup.add(tomeGrp);
    } else if (archetype === 'boticaria') {
      const flaskMat = makeGlowMat(0x4ade80, 0x16a34a, 1.25);
      const flask = new THREE.Mesh(new THREE.OctahedronGeometry(0.18 * scale, 1), flaskMat);
      flask.position.set(0, 0.04 * scale, 0.2 * scale);
      baseWeaponGroup.add(flask);
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * scale, 0.07 * scale, 0.12 * scale, 6), trimMat);
      neck.position.set(0, 0.2 * scale, 0.2 * scale);
      baseWeaponGroup.add(neck);

      // Glowing Alchemist Lantern
      const cage = new THREE.Mesh(new THREE.BoxGeometry(0.2 * scale, 0.28 * scale, 0.2 * scale), steelMat);
      cage.position.set(0, -0.06 * scale, 0.22 * scale);
      baseOffhandGroup.add(cage);
      const core = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.1 * scale, 0),
        new THREE.MeshBasicMaterial({ color: 0x86efac })
      );
      core.position.copy(cage.position);
      baseOffhandGroup.add(core);
    } else if (archetype === 'boss1' || archetype === 'tor_tos') {
      // Iron Jailer / Plague Liege Heavy Hammer / Cleaver
      const isTos = archetype === 'tor_tos';
      const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * scale, 0.055 * scale, 1.65 * scale, 7), darkArmorMat);
      haft.rotation.x = Math.PI * 0.42;
      haft.position.set(0, 0.25 * scale, 0.5 * scale);
      baseWeaponGroup.add(haft);
      const headBlk = new THREE.Mesh(new THREE.BoxGeometry((isTos ? 0.22 : 0.62) * scale, (isTos ? 0.55 : 0.34) * scale, (isTos ? 0.52 : 0.34) * scale), steelMat);
      headBlk.position.set(0, 0.44 * scale, 1.15 * scale);
      baseWeaponGroup.add(headBlk);
      const brazierCore = new THREE.Mesh(
        new THREE.BoxGeometry((isTos ? 0.25 : 0.66) * scale, 0.14 * scale, 0.18 * scale),
        makeGlowMat(isTos ? 0xa3e635 : 0xfdba74, isTos ? 0x65a30d : 0xea580c, 1.3)
      );
      brazierCore.position.copy(headBlk.position);
      baseWeaponGroup.add(brazierCore);
    } else if (archetype === 'boss2' || archetype === 'boss3' || archetype === 'boss_spider' || archetype === 'boss_champion' || archetype === 'tor_cobrador' || archetype === 'ghost') {
      const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.045 * scale, 0.05 * scale, 1.85 * scale, 7), darkArmorMat);
      haft.rotation.x = Math.PI * 0.4;
      haft.position.set(0, 0.25 * scale, 0.54 * scale);
      baseWeaponGroup.add(haft);
      const bladeCol = archetype === 'boss_champion' ? 0x84cc16 : (archetype === 'tor_cobrador' ? 0xfacc15 : color);
      const scytheBlade = new THREE.Mesh(new THREE.ConeGeometry(0.14 * scale, 0.84 * scale, 4), makeGlowMat(0xe2e8f0, bladeCol, 1.1));
      scytheBlade.rotation.z = Math.PI * 0.48;
      scytheBlade.position.set(0.28 * scale, 0.48 * scale, 1.24 * scale);
      baseWeaponGroup.add(scytheBlade);
      if (archetype === 'boss_champion') {
        const boneShield = new THREE.Mesh(new THREE.CylinderGeometry(0.38 * scale, 0.34 * scale, 0.1 * scale, 7), trimMat);
        boneShield.rotation.z = Math.PI / 2;
        boneShield.position.set(-0.12 * scale, 0.08 * scale, 0.14 * scale);
        baseOffhandGroup.add(boneShield);
      } else if (archetype === 'tor_cobrador') {
        const scaleBar = new THREE.Mesh(new THREE.BoxGeometry(0.54 * scale, 0.05 * scale, 0.05 * scale), trimMat);
        scaleBar.position.set(0, 0.14 * scale, 0.28 * scale);
        baseOffhandGroup.add(scaleBar);
      }
    } else if (archetype === 'tor_sed' || archetype === 'tor_techo') {
      const clawMat = makeGlowMat(0xe2e8f0, archetype === 'tor_sed' ? 0xf43f5e : 0x38bdf8, 1.15);
      const addScytheClaw = (piv) => {
        const c1 = new THREE.Mesh(new THREE.ConeGeometry(0.08 * scale, 0.92 * scale, 4), clawMat);
        c1.rotation.x = Math.PI * 0.45;
        c1.position.set(0, 0.14 * scale, 0.5 * scale);
        piv.add(c1);
      };
      addScytheClaw(baseWeaponGroup);
      addScytheClaw(baseOffhandGroup);
    } else if (archetype === 'acolyte') {
      const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.045 * scale, 0.055 * scale, 1.65 * scale, 6), darkArmorMat);
      staff.position.set(0, 0.25 * scale, 0.22 * scale);
      staff.rotation.x = 0.25;
      baseWeaponGroup.add(staff);
      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.16 * scale, 0), makeGlowMat(accent, affix ? affix.color : 0xa855f7, 1.35));
      orb.position.set(0, 1.05 * scale, 0.42 * scale);
      baseWeaponGroup.add(orb);
      floatingParts.push({ mesh: orb, axis: 'y', speed: 2.8 });
    } else if (archetype === 'brute') {
      const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.04 * scale, 0.048 * scale, 0.85 * scale, 8), darkArmorMat);
      haft.rotation.x = Math.PI * 0.42;
      haft.position.set(0, 0.16 * scale, 0.32 * scale);
      baseWeaponGroup.add(haft);
      const cleaver = new THREE.Mesh(new THREE.ConeGeometry(0.18 * scale, 0.5 * scale, 4), steelMat);
      cleaver.scale.set(1, 1, 0.28);
      cleaver.rotation.z = Math.PI / 2;
      cleaver.position.set(0.16 * scale, 0.32 * scale, 0.72 * scale);
      cleaver.castShadow = true;
      baseWeaponGroup.add(cleaver);
      const bevel = new THREE.Mesh(new THREE.ConeGeometry(0.1 * scale, 0.46 * scale, 4), trimMat);
      bevel.scale.set(1, 1, 0.18);
      bevel.rotation.z = Math.PI / 2;
      bevel.position.set(0.22 * scale, 0.32 * scale, 0.74 * scale);
      baseWeaponGroup.add(bevel);
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.32 * scale, 0.28 * scale, 0.72 * scale, 18, 1, false, -0.8, 1.6), steelMat);
      tower.position.set(-0.08 * scale, 0.08 * scale, 0.16 * scale);
      tower.castShadow = true;
      baseOffhandGroup.add(tower);
      const towerRim = new THREE.Mesh(new THREE.CylinderGeometry(0.345 * scale, 0.3 * scale, 0.74 * scale, 18, 1, true, -0.9, 1.8), trimMat);
      towerRim.position.copy(tower.position);
      baseOffhandGroup.add(towerRim);
    } else if (archetype === 'pyre') {
      const fMat = makeGlowMat(0xfdba74, 0xf97316, 1.45);
      const t1 = new THREE.Mesh(new THREE.ConeGeometry(0.12 * scale, 0.58 * scale, 5), fMat);
      t1.rotation.x = Math.PI * 0.45;
      t1.position.set(0, 0.04 * scale, 0.36 * scale);
      baseWeaponGroup.add(t1);
      baseOffhandGroup.add(t1.clone());
    } else if (archetype === 'zombie') {
      const rMat = makeGlowMat(0x94a3b8, affix ? affix.color : 0x65a30d, 0.35);
      const shard = new THREE.Mesh(new THREE.ConeGeometry(0.07 * scale, 0.55 * scale, 5), rMat);
      shard.scale.set(1, 1, 0.4);
      shard.rotation.x = Math.PI * 0.48;
      shard.position.set(0, 0.12 * scale, 0.38 * scale);
      baseWeaponGroup.add(shard);
      const claw = new THREE.Mesh(new THREE.ConeGeometry(0.06 * scale, 0.38 * scale, 4), darkArmorMat);
      claw.rotation.x = Math.PI * 0.48;
      claw.position.set(0, 0.04 * scale, 0.28 * scale);
      baseOffhandGroup.add(claw);
    } else if (archetype === 'vampire') {
      const rapierMat = makeGlowMat(0xfda4af, 0xe11d48, 1.1);
      const guard = new THREE.Mesh(new THREE.TorusGeometry(0.14 * scale, 0.025 * scale, 6, 12), trimMat);
      guard.position.set(0, 0.04 * scale, 0.16 * scale);
      baseWeaponGroup.add(guard);
      const rapier = new THREE.Mesh(new THREE.CylinderGeometry(0.022 * scale, 0.035 * scale, 1.25 * scale, 6), rapierMat);
      rapier.rotation.x = Math.PI * 0.48;
      rapier.position.set(0, 0.18 * scale, 0.72 * scale);
      baseWeaponGroup.add(rapier);
      const bloodOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.13 * scale, 0), rapierMat);
      bloodOrb.position.set(0, 0.12 * scale, 0.25 * scale);
      baseOffhandGroup.add(bloodOrb);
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
      addClaws(baseWeaponGroup);
      addClaws(baseOffhandGroup);
    } else if (archetype === 'goblin') {
      const scimMat = makeGlowMat(0xe2e8f0, affix ? affix.color : 0xfacc15, 0.6);
      const scim = new THREE.Mesh(new THREE.TorusGeometry(0.22 * scale, 0.028 * scale, 6, 12, Math.PI * 0.85), scimMat);
      scim.rotation.y = Math.PI / 2;
      scim.rotation.z = 0.4;
      scim.position.set(0, 0.08 * scale, 0.32 * scale);
      baseWeaponGroup.add(scim);
      const dirk = new THREE.Mesh(new THREE.ConeGeometry(0.055 * scale, 0.42 * scale, 4), steelMat);
      dirk.rotation.x = Math.PI * 0.48;
      dirk.position.set(0, 0.02 * scale, 0.28 * scale);
      baseOffhandGroup.add(dirk);
    } else if (archetype === 'bestia_ceniza') {
      for (let s = -1; s <= 1; s += 2) {
        const tgt = s < 0 ? baseOffhandGroup : baseWeaponGroup;
        const paw = new THREE.Mesh(new THREE.BoxGeometry(0.16 * scale, 0.1 * scale, 0.28 * scale), darkArmorMat);
        paw.position.set(s * 0.05 * scale, 0.02 * scale, 0.22 * scale);
        tgt.add(paw);
        for (let c = -1; c <= 1; c++) {
          const nail = new THREE.Mesh(new THREE.ConeGeometry(0.03 * scale, 0.22 * scale, 4), trimMat);
          nail.rotation.x = 1.25;
          nail.position.set(s * 0.05 * scale + c * 0.045 * scale, 0.02 * scale, 0.42 * scale);
          tgt.add(nail);
        }
      }
    } else if (archetype === 'pielcambiante') {
      const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.035 * scale, 0.04 * scale, 1.15 * scale, 6), darkArmorMat);
      staff.rotation.x = Math.PI * 0.42;
      staff.position.set(0, 0.16 * scale, 0.34 * scale);
      baseWeaponGroup.add(staff);
      const bud = new THREE.Mesh(new THREE.SphereGeometry(0.1 * scale, 7, 7), trimMat);
      bud.position.set(0, 0.34 * scale, 0.72 * scale);
      baseWeaponGroup.add(bud);
    } else if (archetype === 'vigia') {
      const bow = new THREE.Mesh(new THREE.TorusGeometry(0.36 * scale, 0.036 * scale, 6, 14, Math.PI), darkArmorMat);
      bow.rotation.z = Math.PI / 2;
      bow.position.set(0, 0.12 * scale, 0.28 * scale);
      baseOffhandGroup.add(bow);
      const string = new THREE.Mesh(new THREE.BoxGeometry(0.02 * scale, 0.68 * scale, 0.02 * scale), trimMat);
      string.position.set(0, 0.12 * scale, 0.24 * scale);
      baseOffhandGroup.add(string);
      const arrow = new THREE.Mesh(new THREE.CylinderGeometry(0.02 * scale, 0.02 * scale, 0.65 * scale, 5), makeGlowMat(0xfef08a, 0xf97316, 0.8));
      arrow.rotation.x = Math.PI * 0.48;
      arrow.position.set(0, 0.08 * scale, 0.32 * scale);
      baseWeaponGroup.add(arrow);
    } else if (archetype === 'centinela') {
      const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.045 * scale, 0.05 * scale, 0.96 * scale, 6), darkArmorMat);
      haft.rotation.x = Math.PI * 0.42;
      haft.position.set(0, 0.14 * scale, 0.34 * scale);
      baseWeaponGroup.add(haft);
      const maceCore = new THREE.Mesh(new THREE.SphereGeometry(0.09 * scale, 10, 8), steelMat);
      maceCore.position.set(0, 0.28 * scale, 0.68 * scale);
      baseWeaponGroup.add(maceCore);
      for (let fl = 0; fl < 6; fl++) {
        const a = (fl / 6) * Math.PI * 2;
        const flange = new THREE.Mesh(new THREE.BoxGeometry(0.11 * scale, 0.028 * scale, 0.04 * scale), trimMat);
        flange.position.set(Math.cos(a) * 0.04 * scale, 0.28 * scale, 0.68 * scale);
        flange.rotation.y = a;
        baseWeaponGroup.add(flange);
      }
      const chevronMat = regMat(makeToonMat(0xffffff, { map: getShieldEmblemTex('chevron', '#596370', '#c99c42'), roughness: 0.7, metalness: 0.05, flatBrushless: true }));
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.34 * scale, 0.3 * scale, 0.78 * scale, 18, 1, false, -0.75, 1.5), steelMat);
      tower.position.set(-0.06 * scale, 0.08 * scale, 0.18 * scale);
      tower.castShadow = true;
      baseOffhandGroup.add(tower);
      const towerRim = new THREE.Mesh(new THREE.CylinderGeometry(0.36 * scale, 0.32 * scale, 0.8 * scale, 18, 1, true, -0.85, 1.7), trimMat);
      towerRim.position.copy(tower.position);
      baseOffhandGroup.add(towerRim);
      const emblem = new THREE.Mesh(new THREE.PlaneGeometry(0.28 * scale, 0.36 * scale), chevronMat);
      emblem.position.set(-0.1 * scale, 0.1 * scale, 0.2 * scale);
      emblem.rotation.y = -0.35;
      baseOffhandGroup.add(emblem);
    } else if (archetype === 'cantor') {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.05 * scale, 0.76 * scale, 0.08 * scale), makeGlowMat(0xf8fafc, 0xa855f7, 0.5));
      blade.rotation.x = Math.PI * 0.42;
      blade.position.set(0, 0.18 * scale, 0.38 * scale);
      baseWeaponGroup.add(blade);
      const bell = new THREE.Mesh(new THREE.ConeGeometry(0.13 * scale, 0.22 * scale, 6), trimMat);
      bell.position.set(0, 0.08 * scale, 0.18 * scale);
      baseOffhandGroup.add(bell);
    } else if (archetype === 'sin_maestro') {
      const shard = new THREE.Mesh(new THREE.ConeGeometry(0.075 * scale, 0.58 * scale, 4), makeGlowMat(0x94a3b8, 0xf97316, 0.45));
      shard.rotation.x = Math.PI * 0.46;
      shard.position.set(0, 0.08 * scale, 0.32 * scale);
      baseWeaponGroup.add(shard);
      const scrap = new THREE.Mesh(new THREE.BoxGeometry(0.24 * scale, 0.34 * scale, 0.06 * scale), darkArmorMat);
      scrap.position.set(-0.08 * scale, 0.04 * scale, 0.12 * scale);
      baseOffhandGroup.add(scrap);
    } else {
      // Procedural Stalker Weapons (variantSeed)
      const wepVar = Math.abs(variantSeed >> 2) % 3;
      const wEm = affix ? affix.color : 0x991b1b;
      if (wepVar === 1) {
        const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.04 * scale, 0.045 * scale, 1.15 * scale, 6), darkArmorMat);
        haft.rotation.x = Math.PI * 0.4;
        haft.position.set(0, 0.18 * scale, 0.38 * scale);
        baseWeaponGroup.add(haft);
        const axeHead = new THREE.Mesh(new THREE.TorusGeometry(0.15 * scale, 0.04 * scale, 6, 12, Math.PI), makeGlowMat(0xe2e8f0, wEm, 0.35));
        axeHead.rotation.y = Math.PI / 2;
        axeHead.position.set(0, 0.32 * scale, 0.74 * scale);
        axeHead.castShadow = true;
        baseWeaponGroup.add(axeHead);
      } else if (wepVar === 2) {
        const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.04 * scale, 0.045 * scale, 1.0 * scale, 6), darkArmorMat);
        haft.rotation.x = Math.PI * 0.4;
        haft.position.set(0, 0.16 * scale, 0.35 * scale);
        baseWeaponGroup.add(haft);
        const maceHead = new THREE.Mesh(new THREE.SphereGeometry(0.1 * scale, 10, 8), makeGlowMat(0x94a3b8, wEm, 0.35));
        maceHead.position.set(0, 0.28 * scale, 0.7 * scale);
        baseWeaponGroup.add(maceHead);
        for (let fl = 0; fl < 5; fl++) {
          const a = (fl / 5) * Math.PI * 2;
          const flange = new THREE.Mesh(new THREE.BoxGeometry(0.12 * scale, 0.03 * scale, 0.035 * scale), steelMat);
          flange.position.set(Math.cos(a) * 0.03 * scale, 0.28 * scale, 0.7 * scale);
          flange.rotation.y = a;
          baseWeaponGroup.add(flange);
        }
      } else {
        const blade = new THREE.Mesh(new THREE.ConeGeometry(0.14 * scale, 0.62 * scale, 4), makeGlowMat(0xcbd5e1, wEm, 0.3));
        blade.scale.set(1, 1, 0.32);
        blade.rotation.z = Math.PI / 2;
        blade.position.set(0.12 * scale, 0.28 * scale, 0.62 * scale);
        blade.castShadow = true;
        baseWeaponGroup.add(blade);
        const spine = new THREE.Mesh(new THREE.BoxGeometry(0.03 * scale, 0.5 * scale, 0.04 * scale), steelMat);
        spine.rotation.x = Math.PI * 0.42;
        spine.position.set(0, 0.22 * scale, 0.5 * scale);
        baseWeaponGroup.add(spine);
      }

      const buckler = new THREE.Mesh(new THREE.CylinderGeometry(0.28 * scale, 0.28 * scale, 0.08 * scale, 8), darkArmorMat);
      buckler.rotation.z = Math.PI / 2;
      buckler.position.set(-0.12 * scale, 0.05 * scale, 0.1 * scale);
      baseOffhandGroup.add(buckler);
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

    bodyPivot.rotation.x = silhouette.x;
    bodyPivot.rotation.z = silhouette.z;
    bodyPivot.scale.set(silhouette.bx, silhouette.by, silhouette.bx);
    if (silhouette.foot) {
      leftFoot.rotation.x = silhouette.foot;
      rightFoot.rotation.x = silhouette.foot;
    }

    const baseReach = (archetype === 'cenizero' || archetype === 'arquitecto' || archetype === 'boss4') ? 1.48 * scale
      : (archetype === 'boss1' || archetype === 'boss2' || archetype === 'boss3' || archetype === 'boss_spider' || archetype === 'boss_champion' || archetype === 'tor_tos' || archetype === 'tor_cobrador' || archetype === 'ghost' || archetype === 'brute') ? 1.4 * scale
      : (archetype === 'vampire') ? 1.25 * scale
      : (archetype === 'rastreacriptas' || archetype === 'sin_maestro' || archetype === 'werewolf' || archetype === 'bestia_ceniza') ? 0.92 * scale
      : 1.05 * scale;

    return {
      root,
      bodyPivot,
      head,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
      leftKnee,
      rightKnee,
      leftFoot,
      rightFoot,
      leftElbow,
      rightElbow,
      weaponPivot,
      offhandPivot,
      capePivot,
      capeMidPivot,
      capeLowPivot,
      baseWeaponGroup,
      equippedWeaponGroup,
      baseOffhandGroup,
      equippedOffhandGroup,
      equippedArmorGroup,
      equippedCloakGroup,
      equippedAmuletGroup,
      equippedRelicGroup,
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
      attackDur: 0.34,
      skillAnim: 0,
      dying: 0,
      swing: (archetype === 'vigia') ? 'bow'
        : (archetype === 'centinela' || archetype === 'arquitecto' || archetype === 'boss1' || archetype === 'boss_champion' || archetype === 'tor_tos' || archetype === 'brute') ? 'hammer'
        : (archetype === 'tejedor' || archetype === 'pielcambiante' || archetype === 'boticaria' || archetype === 'acolyte') ? 'staff'
        : (archetype === 'rastreacriptas' || archetype === 'cantor' || archetype === 'sin_maestro' || archetype === 'tor_techo' || archetype === 'goblin') ? 'dagger'
        : (archetype === 'bestia_ceniza' || archetype === 'tor_sed' || archetype === 'werewolf') ? 'beast'
        : (archetype === 'tejedora') ? 'fan'
        : 'cleave',
      rollPhase: 0,
      recoilX: 0,
      recoilZ: 0,
      recoilVX: 0,
      recoilVZ: 0,
      archetype,
      primaryColor: color,
      scale,
      baseWeaponReach: baseReach,
      weaponReach: baseReach,
      groundShadow: shadow,
      clothFolds,
      postureX: silhouette.x,
      postureZ: silhouette.z,
      footPitch: silhouette.foot,
      bulkX: silhouette.bx,
      bulkY: silhouette.by,
      hitZones: {
        head: { name: 'cabeza', y: 1.88 * scale, radius: 0.15 * scale },
        torso: { name: 'torso', y: 1.36 * scale, radius: 0.2 * scale },
        pelvis: { name: 'cintura', y: 0.98 * scale, radius: 0.15 * scale },
        arm: { name: 'brazo', y: 1.3 * scale, radius: 0.07 * scale },
        leg: { name: 'pierna', y: 0.5 * scale, radius: 0.08 * scale }
      }
    };
  }

  function buildGearPiece(item) {
    const col = (item && item.visualColor) || 0xd4b157;
    const mat = makeToonMat(col, {
      emissive: col,
      emissiveIntensity: 0.32
    });
    const dark = makeToonMat(0x262429);
    const g = new THREE.Group();
    const s = (item && item.silhouette) || 'saber';
    const put = (geo, material, x, y, z) => {
      const m = addInkOutline(new THREE.Mesh(geo, material), 1.07);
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

  function clearGroupChildren(grp) {
    if (!grp) return;
    while (grp.children.length > 0) {
      const ch = grp.children[0];
      grp.remove(ch);
      if (ch.isGroup) disposeGroup(ch);
    }
  }

  function buildEquippedWeaponMesh(item, scale = 1.0) {
    const col = (item && item.visualColor) || 0xd4b157;
    const mat = makeToonMat(0xe5e0d5, {
      emissive: col,
      emissiveIntensity: 0.36
    });
    const dark = makeToonMat(0x262429);
    const trim = makeToonMat(col);
    const g = new THREE.Group();
    const s = (item && item.silhouette) || 'saber';
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.042 * scale, 0.042 * scale, 0.3 * scale, 6), dark);
    grip.rotation.x = Math.PI * 0.44;
    grip.position.set(0, 0.02 * scale, 0.06 * scale);
    g.add(grip);
    if (s === 'axe') {
      const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.038 * scale, 0.042 * scale, 1.05 * scale, 6), dark);
      haft.rotation.x = Math.PI * 0.44;
      haft.position.set(0, 0.2 * scale, 0.44 * scale);
      g.add(haft);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.1 * scale, 0.46 * scale, 0.38 * scale), mat);
      blade.position.set(0, 0.34 * scale, 0.84 * scale);
      blade.castShadow = true;
      g.add(blade);
    } else if (s === 'dagger') {
      const hilt = new THREE.Mesh(new THREE.BoxGeometry(0.22 * scale, 0.05 * scale, 0.06 * scale), trim);
      hilt.position.set(0, 0.05 * scale, 0.16 * scale);
      g.add(hilt);
      const blade = new THREE.Mesh(new THREE.ConeGeometry(0.08 * scale, 0.72 * scale, 4), mat);
      blade.rotation.x = Math.PI * 0.46;
      blade.position.set(0, 0.14 * scale, 0.48 * scale);
      g.add(blade);
    } else if (s === 'staff') {
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.04 * scale, 0.048 * scale, 1.55 * scale, 7), dark);
      shaft.rotation.x = Math.PI * 0.42;
      shaft.position.set(0, 0.26 * scale, 0.48 * scale);
      g.add(shaft);
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.16 * scale, 0), mat);
      gem.position.set(0, 0.56 * scale, 1.18 * scale);
      g.add(gem);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.2 * scale, 0.026 * scale, 6, 12), trim);
      ring.position.copy(gem.position);
      g.add(ring);
    } else if (s === 'greatsword' || s === 'bloodblade') {
      const len = s === 'greatsword' ? 1.24 : 0.96;
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.44 * scale, 0.07 * scale, 0.09 * scale), trim);
      guard.rotation.x = Math.PI * 0.44;
      guard.position.set(0, 0.12 * scale, 0.18 * scale);
      g.add(guard);
      const blade = new THREE.Mesh(new THREE.BoxGeometry((s === 'greatsword' ? 0.2 : 0.14) * scale, len * scale, 0.07 * scale), mat);
      blade.rotation.x = Math.PI * 0.44;
      blade.position.set(0, (0.28 + (len - 0.96) * 0.14) * scale, (0.64 + (len - 0.96) * 0.45) * scale);
      blade.castShadow = true;
      g.add(blade);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.11 * scale, 0.3 * scale, 4), mat);
      tip.rotation.x = Math.PI * 0.44;
      tip.position.set(0, (0.4 + (len - 0.96) * 0.22) * scale, (1.18 + (len - 0.96) * 0.85) * scale);
      g.add(tip);
    } else {
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.32 * scale, 0.06 * scale, 0.08 * scale), trim);
      guard.rotation.x = Math.PI * 0.44;
      guard.position.set(0, 0.12 * scale, 0.18 * scale);
      g.add(guard);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.11 * scale, 0.94 * scale, 0.06 * scale), mat);
      blade.rotation.x = Math.PI * 0.44;
      blade.position.set(0, 0.25 * scale, 0.62 * scale);
      blade.castShadow = true;
      g.add(blade);
    }
    return g;
  }

  function applyGearVisuals(rig, equipment) {
    if (!rig || !equipment) return;
    clearGroupChildren(rig.equippedWeaponGroup);
    clearGroupChildren(rig.equippedOffhandGroup);
    clearGroupChildren(rig.equippedArmorGroup);
    clearGroupChildren(rig.equippedCloakGroup);
    clearGroupChildren(rig.equippedAmuletGroup);
    clearGroupChildren(rig.equippedRelicGroup);

    const sc = rig.scale || 1.0;

    if (equipment.weapon && rig.equippedWeaponGroup) {
      rig.equippedWeaponGroup.add(buildEquippedWeaponMesh(equipment.weapon, sc));
      if (rig.baseWeaponGroup) rig.baseWeaponGroup.visible = (rig.archetype === 'vigia');
      rig.weaponReach = Math.max(0.8, (equipment.weapon.reach || 2.3) * 0.56) * sc;
    } else {
      if (rig.baseWeaponGroup) rig.baseWeaponGroup.visible = true;
      rig.weaponReach = rig.baseWeaponReach || (1.05 * sc);
    }

    if (equipment.armor) {
      const sil = equipment.armor.silhouette;
      if (sil === 'aegis' && rig.equippedOffhandGroup) {
        const aegis = buildGearPiece(equipment.armor);
        aegis.position.set(-0.46 * sc, -0.32 * sc, 0.08 * sc);
        aegis.scale.setScalar(sc);
        rig.equippedOffhandGroup.add(aegis);
        if (rig.baseOffhandGroup) rig.baseOffhandGroup.visible = false;
      } else {
        if (rig.baseOffhandGroup) rig.baseOffhandGroup.visible = true;
        if (sil === 'cloak' && rig.equippedCloakGroup) {
          const ck = buildGearPiece(equipment.armor);
          ck.position.set(0, -0.42 * sc, 0.18 * sc);
          ck.scale.setScalar(sc);
          rig.equippedCloakGroup.add(ck);
        } else if (rig.equippedArmorGroup) {
          const ar = buildGearPiece(equipment.armor);
          ar.position.set(0, 0.72 * sc, 0.14 * sc);
          ar.scale.setScalar(0.95 * sc);
          rig.equippedArmorGroup.add(ar);
        }
      }
    } else if (rig.baseOffhandGroup) {
      rig.baseOffhandGroup.visible = true;
    }

    if (equipment.amulet && rig.equippedAmuletGroup) {
      const am = buildGearPiece(equipment.amulet);
      am.position.set(0, -0.24 * sc, -0.06 * sc);
      am.scale.setScalar(0.54 * sc);
      rig.equippedAmuletGroup.add(am);
    }

    if (equipment.relic && rig.equippedRelicGroup) {
      const r = buildGearPiece(equipment.relic);
      r.position.set(0, -0.38 * sc, 0);
      r.scale.setScalar(0.66 * sc);
      rig.equippedRelicGroup.add(r);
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

  function getWeaponWorldSegment(rig, reachOverride) {
    if (!rig || !rig.root) return null;
    rig.root.updateMatrixWorld(true);
    const piv = rig._useOffhandSwing && rig.offhandPivot ? rig.offhandPivot : rig.weaponPivot;
    const sc = rig.scale || 1.0;
    const reachLocal = reachOverride ? Math.max(0.85 * sc, reachOverride * 0.62) : (rig.weaponReach || (1.1 * sc));
    const a = new THREE.Vector3(0, 0.02 * sc, 0.06 * sc);
    const b = new THREE.Vector3(0, 0.28 * sc, reachLocal);
    if (piv) {
      piv.localToWorld(a);
      piv.localToWorld(b);
    } else {
      rig.root.localToWorld(a);
      rig.root.localToWorld(b);
    }
    return { a, b };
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
    rig.hitPulse = Math.max(rig.hitPulse || 0, 0.28);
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
    const isMoving = speedMag > 0.28;
    const stepLen = isMoving ? Math.min(1.02, 0.48 + speedMag * 0.09) : 0.2;
    const legAmp = isMoving ? Math.min(0.78, Math.asin(Math.min(0.9, stepLen / 1.68))) : 0.045;
    const gait = isMoving ? Math.min(16, Math.max(4.4, (speedMag * Math.PI) / Math.max(0.4, stepLen))) : 1.15;
    if (isMoving) rig.walkPhase += dt * gait;
    else rig.walkPhase += dt * gait;
    function easeTo(cur, target, rate) {
      return cur + (target - cur) * (1 - Math.exp(-rate * Math.max(0.001, dt)));
    }
    function easeRot(obj, axis, target, rate) {
      if (!obj) return;
      obj.rotation[axis] = easeTo(obj.rotation[axis], target, rate);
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
      const stepDur = Math.max(0.14, rig.attackDur || 0.34);
      rig.attackAnim = Math.max(0, rig.attackAnim - dt / stepDur);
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
      const lunge = rig.attackAnim > 0 ? Math.sin(rig.attackAnim * Math.PI) : 0;
      if (rig.dying > 0) {
        const p = Math.max(0, Math.min(1, rig.deathPose != null ? rig.deathPose : 1));
        rig.bodyPivot.rotation.x = p * 0.85;
        rig.bodyPivot.position.y = -0.18 * p;
      } else {
        rig.bodyPivot.position.y = (isMoving ? Math.abs(s) * 0.09 : Math.sin(rig.walkPhase) * 0.03) + lunge * 0.12;
        rig.bodyPivot.position.z = lunge * 0.32;
        rig.bodyPivot.rotation.x = rig.recoilX * 0.6 + lunge * 0.25;
        rig.bodyPivot.rotation.z = rig.recoilZ * 0.6;
      }
      rig.leftLeg.rotation.z = isMoving ? s * 0.28 : 0;
      rig.rightLeg.rotation.z = isMoving ? -s * 0.28 : 0;
      return;
    }

    if (rig.mixer) {
      driveSkinned(rig, speedMag, dt, state);
      return;
    }

    // Walk / Idle / Airborne / Forward Dodge-Roll 2-joint leg & flowing cape motion
    const air = !!(state && state.airborne);
    const isDash = !!(state && state.dashing);
    const landSq = (state && state.landSquash) ? Math.max(0, Math.min(1, state.landSquash)) : 0;
    const poseRate = (rig.attackAnim > 0 || (state && state.windupProgress > 0)) ? 14 : (isMoving ? 8 : 4.5);
    const kneeSoft = (v) => {
      const x = Math.max(0, v);
      return x * x * (3 - 2 * x);
    };

    if (isDash && !rig.dying) {
      rig.rollPhase = (rig.rollPhase || 0) + dt * 9.5;
      easeRot(rig.leftLeg, 'x', -1.05, 12);
      easeRot(rig.rightLeg, 'x', -0.95, 12);
      easeRot(rig.leftKnee, 'x', 1.45, 12);
      easeRot(rig.rightKnee, 'x', 1.45, 12);
    } else {
      rig.rollPhase = 0;
      if (air) {
        easeRot(rig.leftLeg, 'x', -0.48, 8);
        easeRot(rig.rightLeg, 'x', 0.22, 8);
        easeRot(rig.leftKnee, 'x', 0.72, 8);
        easeRot(rig.rightKnee, 'x', 0.38, 8);
      } else {
        easeRot(rig.leftLeg, 'x', s * legAmp, poseRate);
        easeRot(rig.rightLeg, 'x', -s * legAmp, poseRate);
        const idleKnee = 0.08 + Math.sin(rig.walkPhase * 0.5) * 0.03;
        easeRot(rig.leftKnee, 'x', isMoving ? 0.15 + kneeSoft((-s + 1) * 0.5) * 1.05 : idleKnee, poseRate);
        easeRot(rig.rightKnee, 'x', isMoving ? 0.15 + kneeSoft((s + 1) * 0.5) * 1.05 : idleKnee, poseRate);
      }
    }

    // 3-Segment Flowing Crimson Cape Wave (whips violently on slashes, dodge-rolls, & sprints)
    if (rig.capePivot) {
      const swingBoost = rig.attackAnim > 0 ? Math.sin(rig.attackAnim * Math.PI) * 0.42 : 0;
      const t = rig.walkPhase * 1.4;
      const targetCapeX = isDash ? 0.7 : (air ? 0.4 : (isMoving ? 0.22 + Math.abs(s) * 0.08 + swingBoost * 0.45 : 0.06 + Math.sin(t) * 0.025));
      rig.capePivot.rotation.x += (targetCapeX - rig.capePivot.rotation.x) * Math.min(1, dt * 8);
      if (rig.capeMidPivot) {
        const midX = targetCapeX * 0.62;
        rig.capeMidPivot.rotation.x += (midX - rig.capeMidPivot.rotation.x) * Math.min(1, dt * 8);
        rig.capeMidPivot.rotation.z += (0 - rig.capeMidPivot.rotation.z) * Math.min(1, dt * 8);
      }
      if (rig.capeLowPivot) {
        const lowX = targetCapeX * 0.4;
        rig.capeLowPivot.rotation.x += (lowX - rig.capeLowPivot.rotation.x) * Math.min(1, dt * 8);
      }
    }

    // Body bob, dodge-roll tuck spin, lean, landing squash + impact recoil
    const hipSway = isMoving ? s * Math.min(0.08, speedMag * 0.012) : Math.sin(rig.walkPhase * 0.45) * 0.025;
    if (isDash && !rig.dying) {
      rig.bodyPivot.rotation.x = Math.min(Math.PI * 2, rig.rollPhase * 1.18);
      rig.bodyPivot.position.y = -0.34 + Math.sin(Math.min(Math.PI, rig.rollPhase * 0.55)) * 0.24;
      rig.bodyPivot.scale.set(1.06 * (rig.bulkX || 1), 0.84 * (rig.bulkY || 1), 1.06 * (rig.bulkX || 1));
    } else {
      const breathe = Math.sin(rig.walkPhase * (isMoving ? 2 : 0.85)) * (isMoving ? 0.012 : 0.018);
      const targetLean = (isMoving ? Math.min(0.14, speedMag * 0.018) : 0) + rig.recoilX + (rig.postureX || 0);
      easeRot(rig.bodyPivot, 'x', targetLean, 8);
      easeRot(rig.bodyPivot, 'z', rig.recoilZ + hipSway + (rig.postureZ || 0), 7);
      rig.bodyPivot.rotation.y = easeTo(rig.bodyPivot.rotation.y, 0, 6);
      const bx = rig.bulkX || 1;
      const by = rig.bulkY || 1;
      rig.bodyPivot.scale.set((1 + landSq * 0.08) * bx, ((1 - landSq * 0.1) + breathe) * by, (1 + landSq * 0.08) * bx);
      const bob = (isMoving && !air ? Math.abs(Math.sin(rig.walkPhase * 2)) * Math.min(0.045, speedMag * 0.008) : breathe) - landSq * 0.06;
      rig.bodyPivot.position.y = easeTo(rig.bodyPivot.position.y, bob, 8);
    }
    if (rig.head && !(rig.dying > 0)) {
      easeRot(rig.head, 'x', rig.recoilX * 0.55 - (isMoving ? 0.04 : 0), 6);
      easeRot(rig.head, 'z', -hipSway * 0.6, 6);
    }

    // Arm swing + multi-phase biomechanical attack / windup override
    if (state && state.windupProgress > 0) {
      const wp = Math.min(1, state.windupProgress);
      const raise = wp * 1.5;
      rig.rightArm.rotation.x = -raise;
      rig.rightArm.rotation.y = -0.35 * wp;
      rig.leftArm.rotation.x = -raise * 0.45;
      rig.bodyPivot.rotation.y = -0.32 * wp;
      rig.weaponPivot.rotation.x = -0.38 * wp;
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
      rig.rightArm.rotation.x = -1.35 * k;
      rig.leftArm.rotation.x = -1.35 * k;
      rig.bodyPivot.position.y += 0.09 * k;
    } else if (rig.attackAnim > 0) {
      const p = 1 - rig.attackAnim; // 0 -> 1 through attack cycle
      const flip = (state && state.comboFlip) ? -1 : 1;
      const kind = rig.swing || 'cleave';
      rig._useOffhandSwing = (kind === 'dagger' && flip < 0);

      // 3-phase curve: windup (0..0.22), strike (0.22..0.66), recover (0.66..1.0)
      let strike = 0;
      if (p < 0.22) {
        const w = p / 0.22;
        strike = -0.35 * w;
      } else if (p < 0.66) {
        const t = (p - 0.22) / 0.44;
        strike = -0.35 + (1 - Math.pow(1 - t, 2)) * 1.35;
      } else {
        const r = (p - 0.66) / 0.34;
        strike = 1 - r;
      }

      if (kind === 'bow') {
        const draw = Math.sin(Math.min(1, p * 1.4) * Math.PI);
        rig.leftArm.rotation.x = -1.35;
        rig.leftArm.rotation.y = 0.2;
        rig.rightArm.rotation.x = -1.15 - draw * 0.3;
        rig.rightArm.rotation.y = -0.35 * draw;
        rig.bodyPivot.rotation.y = 0.32;
      } else if (kind === 'hammer') {
        rig.rightArm.rotation.x = -1.65 + strike * 2.25;
        rig.weaponPivot.rotation.x = Math.max(0, strike) * 0.45;
        rig.leftArm.rotation.x = -0.6 + Math.max(0, strike) * 0.8;
        easeRot(rig.bodyPivot, 'x', Math.max(0, strike) * 0.22, 12);
        rig.bodyPivot.rotation.y = flip * (-0.28 + Math.max(0, strike) * 0.56);
      } else if (kind === 'staff') {
        rig.rightArm.rotation.x = -0.45 - strike * 1.15;
        rig.rightArm.rotation.z = strike * 0.35;
        rig.weaponPivot.rotation.x = strike * 0.5;
        rig.bodyPivot.rotation.y = 0.28 * Math.max(0, strike);
      } else if (kind === 'dagger') {
        const fwd = Math.max(0, strike);
        if (flip > 0) {
          rig.rightArm.rotation.x = -0.4 - strike * 1.25;
          rig.rightArm.rotation.y = 0.55 - fwd * 1.35;
          rig.leftArm.rotation.x = -0.3;
        } else {
          rig.leftArm.rotation.x = -0.4 - strike * 1.25;
          rig.leftArm.rotation.y = -0.55 + fwd * 1.35;
          rig.rightArm.rotation.x = -0.3;
        }
        rig.bodyPivot.rotation.y = flip * (-0.3 + fwd * 0.72);
      } else if (kind === 'beast') {
        const fwd = Math.max(0, strike);
        rig.rightArm.rotation.x = -0.35 - strike * 1.3;
        rig.leftArm.rotation.x = -0.35 - strike * 1.3;
        rig.rightArm.rotation.y = 0.4 - fwd * 0.85;
        rig.leftArm.rotation.y = -0.4 + fwd * 0.85;
        easeRot(rig.bodyPivot, 'x', fwd * 0.32, 12);
      } else if (kind === 'fan') {
        const fwd = Math.max(0, strike);
        rig.rightArm.rotation.y = fwd * 1.25;
        rig.leftArm.rotation.y = -fwd * 1.25;
        rig.rightArm.rotation.x = -0.7;
        rig.leftArm.rotation.x = -0.7;
      } else {
        // Horizontal cleave alternating forehand & backhand
        const fwd = Math.max(0, strike);
        rig.rightArm.rotation.x = -0.75 - Math.abs(strike) * 0.45;
        rig.rightArm.rotation.y = flip * (-0.95 + fwd * 2.05);
        rig.weaponPivot.rotation.x = 0.25 + fwd * 0.45;
        rig.leftArm.rotation.x = -0.35 + fwd * 0.45;
        rig.bodyPivot.rotation.y = flip * (-0.42 + fwd * 0.88);
      }
    } else {
      rig._useOffhandSwing = false;
      const armAmp = air ? -0.4 : (-s * legAmp * 0.85);
      easeRot(rig.rightArm, 'x', armAmp, poseRate);
      easeRot(rig.rightArm, 'y', 0, poseRate);
      easeRot(rig.rightArm, 'z', (isMoving ? -s * 0.05 : 0) + 0.16, poseRate);
      easeRot(rig.weaponPivot, 'x', 0, poseRate);
      easeRot(rig.weaponPivot, 'z', 0, poseRate);
      easeRot(rig.leftArm, 'x', -armAmp, poseRate);
      easeRot(rig.leftArm, 'y', 0, poseRate);
      easeRot(rig.leftArm, 'z', (isMoving ? s * 0.05 : 0) - 0.16, poseRate);
    }
    if (rig.leftElbow) {
      const bend = (ax) => Math.min(1.2, 0.32 + Math.max(0, -ax) * 0.28 + Math.max(0, ax) * 0.65);
      easeRot(rig.leftElbow, 'x', bend(rig.leftArm.rotation.x), poseRate);
      easeRot(rig.rightElbow, 'x', bend(rig.rightArm.rotation.x), poseRate);
    }
    if (rig.leftFoot && !(isDash && !rig.dying)) {
      const pitch = rig.footPitch || 0;
      easeRot(rig.leftFoot, 'x', -rig.leftKnee.rotation.x * 0.55 - rig.leftLeg.rotation.x * 0.22 + pitch, 10);
      easeRot(rig.rightFoot, 'x', -rig.rightKnee.rotation.x * 0.55 - rig.rightLeg.rotation.x * 0.22 + pitch, 10);
    }
    if (rig.clothFolds && rig.clothFolds.length && !(rig.dying > 0)) {
      const sway = (isMoving ? s * 0.14 : Math.sin(rig.walkPhase * 1.2) * 0.035) + (rig.attackAnim > 0 ? Math.sin(rig.attackAnim * Math.PI) * 0.16 : 0);
      for (let i = 0; i < rig.clothFolds.length; i++) {
        const fold = rig.clothFolds[i];
        const sign = (i % 2 === 0) ? 1 : -1;
        fold.rotation.x = 0.16 + sway * sign;
        fold.rotation.z = (fold.userData.baseZ || 0) + sway * 0.35;
      }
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

  function spawnDustPuff(pos, count = 6) {
    if (!vfxGroup || !pos) return;
    const geo = new THREE.SphereGeometry(0.18, 6, 5);
    geo.userData.shared = true;
    for (let i = 0; i < count; i++) {
      const ang = (i / Math.max(1, count)) * Math.PI * 2 + Math.random() * 0.5;
      const spd = 1.6 + Math.random() * 2.1;
      const mat = new THREE.MeshBasicMaterial({ color: 0xb0a084, transparent: true, opacity: 0.44, depthWrite: false });
      const m = new THREE.Mesh(geo, mat);
      m.position.set(pos.x + (Math.random() - 0.5) * 0.35, 0.14 + Math.random() * 0.12, pos.z + (Math.random() - 0.5) * 0.35);
      vfxGroup.add(m);
      transientMeshes.push({
        mesh: m,
        life: 0.36,
        maxLife: 0.36,
        onUpdate: (dtStep, prog) => {
          m.position.x += Math.cos(ang) * spd * dtStep * (1 - prog * 0.6);
          m.position.z += Math.sin(ang) * spd * dtStep * (1 - prog * 0.6);
          m.position.y += dtStep * 0.75;
          m.scale.setScalar(0.85 + prog * 1.45);
          mat.opacity = (1 - prog) * 0.44;
        }
      });
    }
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
    const shades = [0x470609, 0x5c080d, 0x3b0406];
    const col = shades[Math.floor(Math.random() * shades.length)];
    const mesh = new THREE.Mesh(
      new THREE.CircleGeometry(size, 12),
      new THREE.MeshStandardMaterial({
        color: col,
        roughness: 0.16,
        metalness: 0.1,
        transparent: true,
        opacity: 0.78,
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
    const now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const adt = ambientClock ? Math.min(0.05, (now - ambientClock) / 1000) : 0.016;
    ambientClock = now;
    for (let i = 0; i < ambientRigs.length; i++) {
      const rig = ambientRigs[i];
      if (rig && rig.mixer && !rig._clipDriven) driveSkinned(rig, 0, adt, {});
    }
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
      roughness: 0.38,
      metalness: 0.18
    });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.62, metalness: 0.08 });
    if (id === 'polilla') {
      const body = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), mat);
      body.position.y = 0.7;
      g.add(body);
      const wingL = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 5), mat);
      wingL.scale.set(1.5, 0.12, 0.85);
      wingL.position.set(-0.26, 0.74, 0);
      const wingR = wingL.clone();
      wingR.position.x = 0.26;
      g.add(wingL);
      g.add(wingR);
      g.userData.wingL = wingL;
      g.userData.wingR = wingR;
    } else if (id === 'larva') {
      const segs = [];
      for (let i = 0; i < 4; i++) {
        const seg = new THREE.Mesh(new THREE.SphereGeometry(0.13 - i * 0.018, 8, 6), i === 0 ? mat : dark);
        seg.position.set(0, 0.16, -i * 0.16);
        g.add(seg);
        segs.push(seg);
      }
      g.userData.segments = segs;
    } else {
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), dark);
      body.scale.set(1.3, 0.85, 1.6);
      body.position.y = 0.2;
      g.add(body);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.34, 5), mat);
      flame.position.set(0, 0.44, -0.06);
      g.add(flame);
      g.userData.flame = flame;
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
    makeToonMat,
    makeMetalMat,
    addInkOutline,
    getMagmaTexture,
    getGlowSpriteTexture,
    createEntityRig,
    preloadModels,
    modelsReady,
    modelsStatus,
    trackAmbientRig,
    applyGearVisuals,
    getWeaponWorldSegment,
    updateBattleDamageVisuals,
    triggerImpactRecoil,
    triggerHitFlash,
    updateEntityAnimation,
    spawnBurst,
    spawnDustPuff,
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
