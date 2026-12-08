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
  function geoCone(r, h, seg) {
    return rigGeo('cn' + r + '_' + h + '_' + seg, () => new THREE.ConeGeometry(r, h, seg));
  }
  function geoBox(w, h, d) {
    return rigGeo('b' + w + '_' + h + '_' + d, () => new THREE.BoxGeometry(w, h, d));
  }
  function geoOct(r, det) {
    return rigGeo('o' + r + '_' + (det || 0), () => new THREE.OctahedronGeometry(r, det || 0));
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
  function geoBackArc(rt, rb, h, arc) {
    return rigGeo('ba' + rt + '_' + rb + '_' + h + '_' + arc, () => new THREE.CylinderGeometry(rt, rb, h, 12, 1, true, Math.PI - arc * 0.5, arc));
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

  function getSharedTorsoGeo(buildKind) {
    if (buildKind === 'heavy') {
      return geoLathe('torsoHeavy', [
        [0.05, -0.46], [0.145, -0.4], [0.162, -0.28], [0.128, -0.14],
        [0.15, 0.0], [0.195, 0.12], [0.215, 0.22], [0.175, 0.32],
        [0.105, 0.42], [0.066, 0.5]
      ], 16);
    }
    if (buildKind === 'hulk' || buildKind === 'beast') {
      return geoLathe('torsoHulk', [
        [0.06, -0.46], [0.17, -0.4], [0.188, -0.28], [0.158, -0.12],
        [0.185, 0.02], [0.225, 0.14], [0.242, 0.24], [0.205, 0.34],
        [0.125, 0.44], [0.078, 0.5]
      ], 16);
    }
    if (buildKind === 'slim') {
      return geoLathe('torsoSlim', [
        [0.036, -0.46], [0.108, -0.4], [0.122, -0.28], [0.088, -0.14],
        [0.102, 0.0], [0.142, 0.12], [0.155, 0.22], [0.126, 0.32],
        [0.076, 0.42], [0.05, 0.5]
      ], 16);
    }
    return geoLathe('torsoFlow2', [
      [0.04, -0.46], [0.125, -0.4], [0.145, -0.28], [0.1, -0.14],
      [0.12, 0.0], [0.168, 0.12], [0.188, 0.22], [0.15, 0.32],
      [0.09, 0.42], [0.058, 0.5]
    ], 16);
  }

  function getSharedSkirtGeo(kind) {
    if (kind === 'robeFull') {
      return geoLathe('robeFull', [
        [0.098, 0.0], [0.122, -0.12], [0.165, -0.32], [0.215, -0.58], [0.265, -0.82], [0.278, -0.92]
      ], 18);
    }
    if (kind === 'coatTail') {
      return geoLatheArc('coatTail', [
        [0.115, 0.0], [0.142, -0.14], [0.188, -0.36], [0.23, -0.56]
      ], 16, 0.32, Math.PI * 2 - 0.64);
    }
    if (kind === 'ghostTail') {
      return geoLathe('ghostTail', [
        [0.125, 0.0], [0.145, -0.18], [0.115, -0.42], [0.065, -0.68], [0.015, -0.86]
      ], 14);
    }
    return geoLathe('skirtShort', [
      [0.11, 0.0], [0.14, -0.12], [0.18, -0.28], [0.2, -0.38]
    ], 16);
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

  // ==================== ARTICULATED 3D CHARACTER RIGS ====================
  const RIG_PROFILES = {
    // --- Playable Hero Classes (9 + Beast Form) ---
    cenizero: {
      build: 'heavy', headScale: 1.0, showFace: true,
      armorStyle: 'bronze_ember_plate', shoulderStyle: 'ember_pauldron', legStyle: 'plate_greave',
      backStyle: 'war_cape', helmStyle: 'corinthian_plume', weaponStyle: 'ember_greatsword',
      posture: { x: 0.04, z: 0, bx: 1.08, by: 1.02, foot: 0, hover: 0 },
      idlePose: 'shield_guard', animStyle: 'paladin', swing: 'cleave', reach: 1.48,
      clothHex: 0x991b1b, leatherHex: 0x3b2618, metalHex: 0xb07c3c, skinHex: 0x9c765a
    },
    rastreacriptas: {
      build: 'slim', headScale: 1.0, showFace: true,
      armorStyle: 'rogue_harness', shoulderStyle: 'leather_cap', legStyle: 'leather_boot',
      backStyle: 'twin_scarf', helmStyle: 'assassin_cowl', weaponStyle: 'twin_daggers',
      posture: { x: 0.14, z: 0, bx: 0.88, by: 0.96, foot: 0, hover: 0 },
      idlePose: 'dual_rogue', animStyle: 'assassin', swing: 'dagger', reach: 0.95,
      clothHex: 0x162b36, leatherHex: 0x1e242b, metalHex: 0x7aa2b8, skinHex: 0x9b7c65
    },
    tejedor: {
      build: 'slim', headScale: 1.0, showFace: true,
      armorStyle: 'occult_stole', shoulderStyle: 'robe_sleeve', legStyle: 'robe_hidden',
      backStyle: 'mage_capelet', helmStyle: 'wizard_hat', weaponStyle: 'arcane_staff_tome',
      posture: { x: 0.0, z: 0, bx: 0.88, by: 1.07, foot: 0, hover: 0 },
      idlePose: 'caster', animStyle: 'loremaster', swing: 'staff', reach: 1.12,
      clothHex: 0x4c2473, leatherHex: 0x241736, metalHex: 0xd4a642, skinHex: 0xa68772
    },
    boticaria: {
      build: 'athletic', headScale: 1.0, showFace: false,
      armorStyle: 'alch_coat', shoulderStyle: 'coat_mantle', legStyle: 'coat_boot',
      backStyle: 'vial_pack', helmStyle: 'plague_hat', weaponStyle: 'flask_lantern',
      posture: { x: 0.04, z: 0, bx: 0.94, by: 0.98, foot: 0, hover: 0 },
      idlePose: 'alchemist', animStyle: 'alchemist', swing: 'throw', reach: 1.05,
      clothHex: 0x20382a, leatherHex: 0x261f1b, metalHex: 0xb58d3d, skinHex: 0x9a7b64
    },
    pielcambiante: {
      build: 'athletic', headScale: 1.0, showFace: true,
      armorStyle: 'druid_bark', shoulderStyle: 'moss_shawl', legStyle: 'leather_boot',
      backStyle: 'moss_mantle', helmStyle: 'antler_cowl', weaponStyle: 'root_staff',
      posture: { x: 0.05, z: 0, bx: 0.95, by: 0.99, foot: 0, hover: 0 },
      idlePose: 'caster', animStyle: 'loremaster', swing: 'staff', reach: 1.08,
      clothHex: 0x3b5e26, leatherHex: 0x4a3423, metalHex: 0xc29e59, skinHex: 0x99795f
    },
    bestia_ceniza: {
      build: 'beast', headScale: 1.28, showFace: false,
      armorStyle: 'fur_chest', shoulderStyle: 'fur_ruff', legStyle: 'fur_digitigrade',
      backStyle: 'ember_spines', helmStyle: 'bear_head', weaponStyle: 'bear_claws',
      posture: { x: 0.22, z: 0, bx: 1.30, by: 1.05, foot: -0.32, hover: 0 },
      idlePose: 'feral', animStyle: 'feral_beast', swing: 'beast', reach: 1.02,
      clothHex: 0x4a2c18, leatherHex: 0x6b4428, metalHex: 0x86efac, skinHex: 0x6b4428
    },
    vigia: {
      build: 'athletic', headScale: 1.0, showFace: true,
      armorStyle: 'ranger_coat', shoulderStyle: 'ranger_poncho', legStyle: 'leather_boot',
      backStyle: 'quiver_pack', helmStyle: 'scout_monocle', weaponStyle: 'longbow',
      posture: { x: 0.04, z: 0, bx: 0.92, by: 1.01, foot: 0, hover: 0 },
      idlePose: 'archer', animStyle: 'ranger', swing: 'bow', reach: 1.05,
      clothHex: 0x575049, leatherHex: 0x382d24, metalHex: 0xc9a04a, skinHex: 0x96755d
    },
    centinela: {
      build: 'heavy', headScale: 1.02, showFace: false,
      armorStyle: 'bastion_plate', shoulderStyle: 'bastion_pauldron', legStyle: 'plate_greave',
      backStyle: 'bastion_tabard', helmStyle: 'fortress_helm', weaponStyle: 'warhammer_tower',
      posture: { x: 0.0, z: 0, bx: 1.15, by: 1.02, foot: 0, hover: 0 },
      idlePose: 'shield_guard', animStyle: 'sentinel', swing: 'hammer', reach: 1.18,
      clothHex: 0x92400e, leatherHex: 0x292524, metalHex: 0x6b7785, skinHex: 0x8d6b52
    },
    cantor: {
      build: 'slim', headScale: 1.0, showFace: true,
      armorStyle: 'bone_ribcage', shoulderStyle: 'ossuary_mantle', legStyle: 'robe_hidden',
      backStyle: 'ossuary_stole', helmStyle: 'bone_shroud', weaponStyle: 'bone_pike_bell',
      posture: { x: 0.02, z: 0, bx: 0.87, by: 1.09, foot: 0, hover: 0 },
      idlePose: 'ossuary', animStyle: 'liturgical', swing: 'thrust', reach: 1.08,
      clothHex: 0x251e2e, leatherHex: 0x1c1724, metalHex: 0xc99c42, skinHex: 0xbcb3a4
    },
    sin_maestro: {
      build: 'slim', headScale: 1.0, showFace: true,
      armorStyle: 'tattered_apron', shoulderStyle: 'asym_scrap', legStyle: 'leather_boot',
      backStyle: 'rag_scarf', helmStyle: 'bandaged_shackle', weaponStyle: 'scrap_blade',
      posture: { x: 0.10, z: 0, bx: 0.91, by: 0.95, foot: 0, hover: 0 },
      idlePose: 'ragged', animStyle: 'executioner', swing: 'dagger', reach: 0.95,
      clothHex: 0x4a433d, leatherHex: 0x332c28, metalHex: 0x6e665f, skinHex: 0x8c6e58
    },

    // --- Enemy Archetypes ---
    stalker: {
      build: 'athletic', headScale: 1.0, showFace: true,
      armorStyle: 'raider_leather', shoulderStyle: 'asym_iron', legStyle: 'leather_boot',
      backStyle: 'stalker_var', helmStyle: 'stalker_var', weaponStyle: 'stalker_var',
      posture: { x: 0.18, z: 0, bx: 0.93, by: 0.96, foot: 0, hover: 0 },
      idlePose: 'dual_rogue', animStyle: 'assassin', swing: 'cleave', reach: 1.06,
      clothHex: 0x3d2224, leatherHex: 0x29221d, metalHex: 0x7b828a, skinHex: 0x7a6558
    },
    acolyte: {
      build: 'slim', headScale: 1.0, showFace: false,
      armorStyle: 'cultist_stole', shoulderStyle: 'robe_sleeve', legStyle: 'robe_hidden',
      backStyle: 'cult_ring', helmStyle: 'cultist_mask', weaponStyle: 'cult_staff',
      posture: { x: 0.04, z: 0, bx: 0.84, by: 1.08, foot: 0, hover: 0 },
      idlePose: 'caster', animStyle: 'loremaster', swing: 'staff', reach: 1.05,
      clothHex: 0x31194d, leatherHex: 0x1b1426, metalHex: 0xc29b4a, skinHex: 0x82788c
    },
    brute: {
      build: 'hulk', headScale: 1.06, showFace: false,
      armorStyle: 'butcher_plate', shoulderStyle: 'spiked_pauldron', legStyle: 'plate_greave',
      backStyle: 'chain_plate', helmStyle: 'executioner_hood', weaponStyle: 'butcher_cleaver',
      posture: { x: 0.22, z: 0, bx: 1.28, by: 0.96, foot: 0, hover: 0 },
      idlePose: 'brute', animStyle: 'troll_hulk', swing: 'hammer', reach: 1.40,
      clothHex: 0x3a1c17, leatherHex: 0x291d19, metalHex: 0x5c636b, skinHex: 0x6f5b52
    },
    pyre: {
      build: 'slim', headScale: 1.0, showFace: false,
      armorStyle: 'charred_wraps', shoulderStyle: 'ember_wraps', legStyle: 'leather_boot',
      backStyle: 'brazier_bomb', helmStyle: 'cinder_crown', weaponStyle: 'fire_brands',
      posture: { x: 0.34, z: 0, bx: 0.94, by: 0.90, foot: 0, hover: 0 },
      idlePose: 'pyre', animStyle: 'ghoul_undead', swing: 'beast', reach: 1.02,
      clothHex: 0x291a14, leatherHex: 0x1f1410, metalHex: 0xf97316, skinHex: 0x452b21
    },
    zombie: {
      build: 'slim', headScale: 1.0, showFace: true,
      armorStyle: 'corpse_ribs', shoulderStyle: 'bare_corpse', legStyle: 'bare_corpse',
      backStyle: 'spine_nodes', helmStyle: 'broken_jaw', weaponStyle: 'grave_shard',
      posture: { x: 0.24, z: 0.14, bx: 0.94, by: 0.92, foot: 0, hover: 0 },
      idlePose: 'zombie', animStyle: 'ghoul_undead', swing: 'cleave', reach: 1.0,
      clothHex: 0x363b2d, leatherHex: 0x2d3025, metalHex: 0x737d75, skinHex: 0x5c6947
    },
    vampire: {
      build: 'slim', headScale: 1.0, showFace: true,
      armorStyle: 'velvet_coat', shoulderStyle: 'vamp_lapel', legStyle: 'coat_boot',
      backStyle: 'swallowtail_cape', helmStyle: 'vamp_fangs', weaponStyle: 'blood_rapier',
      posture: { x: -0.04, z: 0, bx: 0.86, by: 1.15, foot: 0, hover: 0 },
      idlePose: 'duelist', animStyle: 'noble_lord', swing: 'thrust', reach: 1.25,
      clothHex: 0x7f1d1d, leatherHex: 0x19151c, metalHex: 0xd4a359, skinHex: 0xcbc2c9
    },
    werewolf: {
      build: 'beast', headScale: 1.24, showFace: false,
      armorStyle: 'fur_chest', shoulderStyle: 'fur_ruff', legStyle: 'fur_digitigrade',
      backStyle: 'wolf_mane_tail', helmStyle: 'wolf_snout', weaponStyle: 'wolf_claws',
      posture: { x: 0.36, z: 0, bx: 1.18, by: 1.02, foot: -0.78, hover: 0 },
      idlePose: 'feral', animStyle: 'feral_beast', swing: 'beast', reach: 0.96,
      clothHex: 0x2e2824, leatherHex: 0x453e38, metalHex: 0xe2e8f0, skinHex: 0x453e38
    },
    goblin: {
      build: 'squat', headScale: 1.24, showFace: true,
      armorStyle: 'patched_vest', shoulderStyle: 'bare_goblin', legStyle: 'goblin_leg',
      backStyle: 'gold_sack', helmStyle: 'goblin_ears', weaponStyle: 'scimitar_dirk',
      posture: { x: 0.28, z: 0, bx: 0.96, by: 0.80, foot: 0, hover: 0 },
      idlePose: 'dual_rogue', animStyle: 'assassin', swing: 'dagger', reach: 0.92,
      clothHex: 0x6b3a16, leatherHex: 0x45321e, metalHex: 0xa89f8d, skinHex: 0x4b7832
    },
    ghost: {
      build: 'slim', headScale: 1.0, showFace: true,
      armorStyle: 'spectral_shroud', shoulderStyle: 'robe_sleeve', legStyle: 'ghost_tail',
      backStyle: 'soul_ring', helmStyle: 'wraith_cowl', weaponStyle: 'spectral_scythe',
      posture: { x: 0.06, z: 0, bx: 0.86, by: 1.06, foot: 0, hover: 0.22 },
      idlePose: 'floating', animStyle: 'spectral_hover', swing: 'cleave', reach: 1.38,
      clothHex: 0x38bdf8, leatherHex: 0x163847, metalHex: 0xbae6fd, skinHex: 0x99d5e8
    },

    // --- Bosses ---
    boss1: {
      build: 'heavy', headScale: 1.06, showFace: false,
      armorStyle: 'warden_plate', shoulderStyle: 'chained_pauldron', legStyle: 'plate_greave',
      backStyle: 'war_cape', helmStyle: 'cage_helm', weaponStyle: 'brazier_maul',
      posture: { x: 0.06, z: 0, bx: 1.18, by: 1.03, foot: 0, hover: 0 },
      idlePose: 'shield_guard', animStyle: 'sentinel', swing: 'hammer', reach: 1.42,
      clothHex: 0x333740, leatherHex: 0x221f1c, metalHex: 0x7c8794, skinHex: 0x70655e
    },
    boss_spider: {
      build: 'athletic', headScale: 1.02, showFace: false,
      armorStyle: 'chitin_corset', shoulderStyle: 'chitin_ridge', legStyle: 'robe_hidden',
      backStyle: 'spider_abdomen', helmStyle: 'spider_crown', weaponStyle: 'silk_scythe',
      posture: { x: 0.05, z: 0, bx: 1.04, by: 1.06, foot: 0, hover: 0 },
      idlePose: 'caster', animStyle: 'noble_lord', swing: 'cleave', reach: 1.4,
      clothHex: 0x3b185f, leatherHex: 0x1b1224, metalHex: 0xc084fc, skinHex: 0x756682
    },
    boss_coloso: {
      build: 'hulk', headScale: 1.04, showFace: false,
      armorStyle: 'cracked_colossus', shoulderStyle: 'floating_blocks', legStyle: 'plate_greave',
      backStyle: 'colossus_shards', helmStyle: 'colossus_helm', weaponStyle: 'pillar_maul',
      posture: { x: 0.04, z: 0, bx: 1.30, by: 1.04, foot: 0, hover: 0 },
      idlePose: 'shield_guard', animStyle: 'sentinel', swing: 'hammer', reach: 1.46,
      clothHex: 0x78350f, leatherHex: 0x2b231d, metalHex: 0xb45309, skinHex: 0x5c534c
    },
    boss3: {
      build: 'slim', headScale: 1.02, showFace: false,
      armorStyle: 'oracle_stole', shoulderStyle: 'robe_sleeve', legStyle: 'robe_hidden',
      backStyle: 'oracle_halo', helmStyle: 'oracle_miter', weaponStyle: 'void_scythe',
      posture: { x: 0.0, z: 0, bx: 0.88, by: 1.18, foot: 0, hover: 0 },
      idlePose: 'caster', animStyle: 'spectral_hover', swing: 'cleave', reach: 1.4,
      clothHex: 0x115e59, leatherHex: 0x132a2c, metalHex: 0x5eead4, skinHex: 0xd6d3c9
    },
    boss4: {
      build: 'hulk', headScale: 1.06, showFace: false,
      armorStyle: 'furnace_grate', shoulderStyle: 'ember_pauldron', legStyle: 'plate_greave',
      backStyle: 'furnace_wings', helmStyle: 'horned_furnace', weaponStyle: 'ember_greatsword',
      posture: { x: 0.08, z: 0, bx: 1.24, by: 1.06, foot: 0, hover: 0 },
      idlePose: 'brute', animStyle: 'troll_hulk', swing: 'cleave', reach: 1.48,
      clothHex: 0x451a12, leatherHex: 0x261512, metalHex: 0x9a3412, skinHex: 0x3b1f1a
    },
    boss_enjambre_rey: {
      build: 'heavy', headScale: 1.04, showFace: false,
      armorStyle: 'chitin_corset', shoulderStyle: 'chitin_ridge', legStyle: 'plate_greave',
      backStyle: 'hive_wings', helmStyle: 'hive_crown', weaponStyle: 'mantis_scythes',
      posture: { x: 0.14, z: 0, bx: 1.06, by: 1.06, foot: 0, hover: 0 },
      idlePose: 'feral', animStyle: 'feral_beast', swing: 'beast', reach: 1.42,
      clothHex: 0x701a75, leatherHex: 0x27122b, metalHex: 0xe879f9, skinHex: 0x3d1e42
    },
    boss_duelo_sombra: {
      build: 'slim', headScale: 1.0, showFace: false,
      armorStyle: 'duel_shadow_plate', shoulderStyle: 'asym_blade_pauldron', legStyle: 'leather_boot',
      backStyle: 'twin_scarf', helmStyle: 'shadow_visor_helm', weaponStyle: 'twin_shadow_sabers',
      posture: { x: 0.06, z: 0, bx: 0.90, by: 1.15, foot: 0, hover: 0 },
      idlePose: 'dual_rogue', animStyle: 'assassin', swing: 'dagger', reach: 1.38,
      clothHex: 0x0f172a, leatherHex: 0x1e293b, metalHex: 0x38bdf8, skinHex: 0x334155
    },
    boss_tumba: {
      build: 'hulk', headScale: 1.06, showFace: false,
      armorStyle: 'tomb_chains', shoulderStyle: 'bastion_pauldron', legStyle: 'plate_greave',
      backStyle: 'sarcophagus_back', helmStyle: 'tomb_skull_crown', weaponStyle: 'grave_halberd_slab',
      posture: { x: 0.14, z: 0, bx: 1.22, by: 1.08, foot: 0, hover: 0 },
      idlePose: 'shield_guard', animStyle: 'sentinel', swing: 'hammer', reach: 1.44,
      clothHex: 0x3b2f45, leatherHex: 0x27232c, metalHex: 0x94a3b8, skinHex: 0xd6cfc4
    },
    boss2: {
      build: 'athletic', headScale: 1.0, showFace: false,
      armorStyle: 'druid_bark', shoulderStyle: 'moss_shawl', legStyle: 'robe_hidden',
      backStyle: 'moss_mantle', helmStyle: 'spore_cap', weaponStyle: 'void_scythe',
      posture: { x: 0.05, z: 0, bx: 1.02, by: 1.05, foot: 0, hover: 0 },
      idlePose: 'caster', animStyle: 'loremaster', swing: 'cleave', reach: 1.4,
      clothHex: 0x365314, leatherHex: 0x293618, metalHex: 0x4ade80, skinHex: 0x5c6e46
    },
    boss_champion: {
      build: 'heavy', headScale: 1.04, showFace: false,
      armorStyle: 'bronze_ember_plate', shoulderStyle: 'spiked_pauldron', legStyle: 'plate_greave',
      backStyle: 'war_cape', helmStyle: 'horned_champion', weaponStyle: 'champion_scythe_shield',
      posture: { x: 0.05, z: 0, bx: 1.18, by: 1.06, foot: 0, hover: 0 },
      idlePose: 'shield_guard', animStyle: 'paladin', swing: 'hammer', reach: 1.42,
      clothHex: 0x7f1d1d, leatherHex: 0x291515, metalHex: 0xd97706, skinHex: 0x573b35
    },

    // --- Tormentors ---
    tor_cobrador: {
      build: 'slim', headScale: 1.04, showFace: false,
      armorStyle: 'occult_stole', shoulderStyle: 'vamp_lapel', legStyle: 'robe_hidden',
      backStyle: 'swallowtail_cape', helmStyle: 'noble_skull_crown', weaponStyle: 'greed_scythe_scales',
      posture: { x: 0.0, z: 0, bx: 0.94, by: 1.12, foot: 0, hover: 0 },
      idlePose: 'caster', animStyle: 'noble_lord', swing: 'cleave', reach: 1.4,
      clothHex: 0x7d1920, leatherHex: 0x241d21, metalHex: 0xc99c42, skinHex: 0xe2dcd0
    },
    tor_sed: {
      build: 'slim', headScale: 1.0, showFace: true,
      armorStyle: 'cultist_stole', shoulderStyle: 'robe_sleeve', legStyle: 'robe_hidden',
      backStyle: 'eye_cloak', helmStyle: 'thirst_horns', weaponStyle: 'blood_claws',
      posture: { x: 0.12, z: 0, bx: 0.90, by: 1.08, foot: 0, hover: 0 },
      idlePose: 'floating', animStyle: 'spectral_hover', swing: 'beast', reach: 1.25,
      clothHex: 0x1e2b47, leatherHex: 0x151c2e, metalHex: 0xf43f5e, skinHex: 0x3b4254
    },
    tor_techo: {
      build: 'slim', headScale: 1.04, showFace: true,
      armorStyle: 'cultist_stole', shoulderStyle: 'ossuary_mantle', legStyle: 'robe_hidden',
      backStyle: 'ossuary_stole', helmStyle: 'twin_masks', weaponStyle: 'nightmare_claws',
      posture: { x: 0.06, z: 0.06, bx: 0.88, by: 1.10, foot: 0, hover: 0 },
      idlePose: 'floating', animStyle: 'spectral_hover', swing: 'dagger', reach: 1.25,
      clothHex: 0x3f273d, leatherHex: 0x241724, metalHex: 0x38bdf8, skinHex: 0xe6dfd3
    },
    tor_tos: {
      build: 'hulk', headScale: 1.06, showFace: false,
      armorStyle: 'blight_belly', shoulderStyle: 'bare_corpse', legStyle: 'bare_corpse',
      backStyle: 'spine_nodes', helmStyle: 'blight_hood', weaponStyle: 'plague_cleaver',
      posture: { x: 0.18, z: 0, bx: 1.32, by: 0.98, foot: 0, hover: 0 },
      idlePose: 'brute', animStyle: 'troll_hulk', swing: 'hammer', reach: 1.4,
      clothHex: 0x455436, leatherHex: 0x2f3825, metalHex: 0xa3e635, skinHex: 0x526140
    },

    // --- Overlord Avatars ---
    arquitecto: {
      build: 'hulk', headScale: 1.08, showFace: false,
      armorStyle: 'cracked_colossus', shoulderStyle: 'floating_blocks', legStyle: 'plate_greave',
      backStyle: 'colossus_shards', helmStyle: 'monolith_helm', weaponStyle: 'ember_greatsword',
      posture: { x: 0.04, z: 0, bx: 1.26, by: 1.05, foot: 0, hover: 0 },
      idlePose: 'hammer', animStyle: 'sentinel', swing: 'hammer', reach: 1.48,
      clothHex: 0x78350f, leatherHex: 0x2e2724, metalHex: 0xd97706, skinHex: 0x6b7280
    },
    tejedora: {
      build: 'slim', headScale: 1.0, showFace: false,
      armorStyle: 'occult_stole', shoulderStyle: 'robe_sleeve', legStyle: 'robe_hidden',
      backStyle: 'oracle_halo', helmStyle: 'weaver_crown', weaponStyle: 'twin_daggers',
      posture: { x: 0.0, z: 0, bx: 0.88, by: 1.14, foot: 0, hover: 0 },
      idlePose: 'dual_rogue', animStyle: 'spectral_hover', swing: 'fan', reach: 1.15,
      clothHex: 0x581c87, leatherHex: 0x24123b, metalHex: 0xe9d5ff, skinHex: 0x4b296b
    }
  };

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

    const prof = RIG_PROFILES[archetype] || RIG_PROFILES.stalker;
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
    const flatOpts = isGhost ? { transparent: true, opacity: 0.74, emissive: color, emissiveIntensity: 0.45 } : {};
    const ashRim = isGhost ? {} : { emissive: color, emissiveIntensity: 0.06, roughness: 0.60, metalness: 0.08 };
    const primaryMat = regMat(makeToonMat(color, Object.assign({}, flatOpts, ashRim)));
    const darkArmorMat = regMat(makeToonMat(isGhost ? 0x163847 : prof.leatherHex, Object.assign({ roughness: 0.76, metalness: 0.06 }, flatOpts)));
    const steelMat = regMat(makeMetalMat(prof.metalHex, Object.assign({ roughness: 0.50, metalness: 0.24 }, flatOpts)));
    const bronzeMat = regMat(makeMetalMat(archetype === 'cenizero' ? 0xb57c3c : prof.metalHex, Object.assign({ roughness: 0.52, metalness: 0.22 }, flatOpts)));
    const crimsonClothMat = regMat(makeToonMat(0x991b1b, { side: THREE.DoubleSide, roughness: 0.82 }));
    const trimMat = regMat(makeMetalMat(accent, Object.assign({ roughness: 0.36, metalness: 0.25 }, flatOpts)));
    const clothCol = prof.clothHex || (isBoss ? 0x3b181e : color);
    const clothMat = regMat(makeToonMat(clothCol, Object.assign({ side: THREE.DoubleSide, roughness: 0.84 }, flatOpts)));
    const boneMat = regMat(makeToonMat(0xe5ddd0, { roughness: 0.68 }));
    const skinMat = regMat(makeToonMat(prof.skinHex || 0x8d6b52, Object.assign({ roughness: 0.78, metalness: 0.02 }, flatOpts)));
    const eyeCol = affix ? affix.color : (isGhost ? 0xe0f2fe : (isBoss || kind === 'enemy' ? 0xff5a36 : 0xfbf0d4));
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

    const place = (parent, geo, mat, x, y, z, sx, sy, sz) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.scale.set((sx || 1) * scale, (sy || sx || 1) * scale, (sz || sx || 1) * scale);
      mesh.position.set((x || 0) * scale, (y || 0) * scale, (z || 0) * scale);
      parent.add(mesh);
      return mesh;
    };

    const makeGlowMat = (baseCol, emCol, emInt) => {
      const m = regMat(makeToonMat(baseCol, {
        emissive: emCol,
        emissiveIntensity: Math.min(0.75, emInt * 0.58)
      }));
      weaponGlowMats.push(m);
      return m;
    };

    // ==================== SWARM ARACHNID EARLY RETURN ====================
    if (archetype === 'swarm') {
      const thorax = place(bodyPivot, geoSph(1, 10, 8), primaryMat, 0, 0.42, 0.14, 0.27, 0.18, 0.30);
      thorax.castShadow = true;
      const abdomen = place(bodyPivot, geoSph(1, 10, 8), darkArmorMat, 0, 0.52, -0.42, 0.31, 0.23, 0.39);
      abdomen.castShadow = true;
      for (let sp = 0; sp < 3; sp++) {
        const spine = place(bodyPivot, geoCone(0.075, 0.26, 5), trimMat, 0, 0.76 - sp * 0.05, -0.24 - sp * 0.20, 1, 1, 1);
        spine.rotation.x = -0.45;
      }
      const crystalGrp = new THREE.Group();
      const crystalMat = regMat(makeToonMat(accent, { emissive: color, emissiveIntensity: 1.2, roughness: 0.18 }));
      const crystal = place(crystalGrp, geoOct(0.22, 0), crystalMat, 0, 0.82, -0.34, 0.85, 1.15, 0.85);
      crystal.castShadow = true;
      bodyPivot.add(crystalGrp);
      breakableArmor = crystalGrp;

      for (let side = -1; side <= 1; side += 2) {
        const legGroup = side < 0 ? leftLeg : rightLeg;
        legGroup.position.set(side * 0.30 * scale, 0.36 * scale, 0);
        for (let j = -1; j <= 1; j++) {
          const upper = place(legGroup, geoCyl(0.032, 0.022, 0.28, 6), primaryMat, side * 0.14, 0.03, j * 0.24);
          upper.rotation.z = Math.PI / 2 + side * 0.35;
          upper.rotation.y = side * j * 0.22;
          const lower = place(legGroup, geoCone(0.048, 0.36, 5), darkArmorMat, side * 0.31, -0.15, j * 0.27);
          lower.rotation.z = side * (Math.PI - 0.26);
          lower.castShadow = true;
        }
        bodyPivot.add(legGroup);

        const fang = place(bodyPivot, geoCone(0.055, 0.25, 5), steelMat, side * 0.15, 0.32, 0.48);
        fang.rotation.x = Math.PI * 0.46;
        fang.rotation.z = side * 0.28;
        for (let eIdx = 0; eIdx < 3; eIdx++) {
          place(bodyPivot, geoSph(0.052 - eIdx * 0.011, 6, 6), eyeMat, side * (0.09 + eIdx * 0.075), 0.46 + (eIdx === 1 ? 0.04 : 0), 0.42 - eIdx * 0.03);
        }
      }
      place(woundGroup, geoBox(0.22, 0.08, 0.30), woundMat, 0.14, 0.56, -0.15);
      bodyPivot.add(woundGroup);

      const swarmShadow = new THREE.Mesh(
        new THREE.CircleGeometry(0.48 * scale, 14),
        new THREE.MeshBasicMaterial({ color: 0x05060a, transparent: true, opacity: 0.42, depthWrite: false })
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
        idlePose: 'feral', animStyle: 'arachnid', hoverBase: 0,
        rollPhase: 0, recoilX: 0, recoilZ: 0, recoilVX: 0, recoilVZ: 0,
        recoilY: 0, recoilVY: 0, flinchTimer: 0, shieldBraceTimer: 0, impactSquash: 0,
        prevRotY: null, turnRate: 0, hasBaseShield: false,
        archetype, primaryColor: color, scale,
        baseWeaponReach: 1.35 * scale, weaponReach: 1.35 * scale,
        groundShadow: swarmShadow
      };
    }

    // ==================== HUMANOID / MONSTER / BOSS PROFILE-DRIVEN RIG ====================
    const build = prof.build || 'athletic';
    const armorToneMat = (archetype === 'cenizero') ? bronzeMat : steelMat;
    const limbScale = (build === 'hulk' || build === 'beast') ? 1.18 : (build === 'heavy' ? 1.08 : (build === 'slim' ? 0.86 : (build === 'squat' ? 0.84 : 0.96)));
    const hipX = (build === 'hulk' || build === 'beast') ? 0.125 : (build === 'heavy' ? 0.11 : (build === 'slim' ? 0.09 : 0.10));
    const shX = (build === 'hulk' || build === 'beast') ? 0.215 : (build === 'heavy' ? 0.195 : (build === 'slim' ? 0.155 : 0.178));

    // --- 1. LEGS ---
    const legStyle = prof.legStyle || 'leather_boot';
    const buildLeg = (legGrp, kneeGrp, footGrp, side) => {
      legGrp.position.set(side * hipX * scale, 0.92 * scale, 0);
      kneeGrp.position.set(0, -0.44 * scale, 0.01 * scale);
      footGrp.position.set(0, -0.40 * scale, 0.01 * scale);
      if (legStyle === 'ghost_tail') {
        kneeGrp.add(footGrp);
        legGrp.add(kneeGrp);
        bodyPivot.add(legGrp);
        return;
      }

      const lw = limbScale * (legStyle === 'robe_hidden' ? 0.72 : 1.0);
      const thighMat = (legStyle === 'bare_corpse' || legStyle === 'goblin_leg') ? skinMat
        : (legStyle === 'fur_digitigrade') ? darkArmorMat
        : clothMat;
      const calfMat = (legStyle === 'plate_greave') ? armorToneMat
        : (legStyle === 'bare_corpse' || legStyle === 'goblin_leg') ? skinMat
        : darkArmorMat;
      const bootMat = (legStyle === 'plate_greave') ? armorToneMat
        : (legStyle === 'bare_corpse') ? skinMat
        : darkArmorMat;

      const thigh = place(legGrp, geoLathe('thighMusc2', [
        [0.045, 0.06], [0.108, 0.0], [0.112, -0.1], [0.086, -0.24], [0.058, -0.38], [0.046, -0.46]
      ], 14), thighMat, 0, 0, 0.01, 0.84 * lw, 1.0, 1.18 * lw);
      thigh.castShadow = true;
      thigh.userData.hitZone = 'pierna';

      if (legStyle === 'plate_greave') {
        const cop = place(kneeGrp, geoSph(0.046, 10, 8), armorToneMat, side * 0.025, 0.0, 0.015, 0.62 * lw, 0.68, 0.50);
        cop.userData.hitZone = 'pierna';
      }

      const calf = place(kneeGrp, geoLathe('calfMusc2', [
        [0.042, 0.04], [0.05, 0.0], [0.082, -0.12], [0.07, -0.22], [0.042, -0.34], [0.034, -0.4]
      ], 14), calfMat, 0, -0.02, -0.01, lw, 1.0, 1.14 * lw);
      calf.castShadow = true;

      const ankle = place(footGrp, geoCyl(0.038, 0.030, 0.07, 10), bootMat, 0, 0.045, 0, lw, 1, lw);
      ankle.castShadow = true;
      const boot = place(footGrp, geoSph(0.048, 10, 8), bootMat, 0, 0.0, 0.028, 0.82 * lw, 0.46, 1.45);
      boot.castShadow = true;
      if (legStyle === 'fur_digitigrade') {
        for (let c = -1; c <= 1; c++) {
          const claw = place(footGrp, geoCone(0.014, 0.065, 4), boneMat, c * 0.018, -0.004, 0.095);
          claw.rotation.x = Math.PI * 0.48;
        }
      } else {
        place(footGrp, geoSph(0.03, 8, 6), bootMat, 0, -0.006, 0.092, 0.72 * lw, 0.42, 0.85);
      }
      place(footGrp, geoSph(0.028, 8, 6), darkArmorMat, 0, 0.004, -0.028, 0.72 * lw, 0.48, 0.62);
      kneeGrp.add(footGrp);
      legGrp.add(kneeGrp);
      bodyPivot.add(legGrp);
    };
    buildLeg(leftLeg, leftKnee, leftFoot, -1);
    buildLeg(rightLeg, rightKnee, rightFoot, 1);

    // --- 2. TORSO, CHEST ARMOR / CLOTHING & SKIRT ---
    const torsoBaseMat = (prof.armorStyle === 'corpse_ribs' || prof.armorStyle === 'bare_corpse') ? skinMat
      : (prof.armorStyle === 'fur_chest') ? darkArmorMat
      : (prof.armorStyle === 'occult_stole' || prof.armorStyle === 'cultist_stole' || prof.armorStyle === 'bone_ribcage' || prof.armorStyle === 'oracle_stole' || prof.armorStyle === 'spectral_shroud' || prof.armorStyle === 'alch_coat' || prof.armorStyle === 'druid_bark' || prof.armorStyle === 'ranger_coat' || prof.armorStyle === 'rogue_harness' || prof.armorStyle === 'bastion_plate' || prof.armorStyle === 'bronze_ember_plate') ? clothMat
      : (prof.armorStyle === 'butcher_plate' || prof.armorStyle === 'warden_plate' || prof.armorStyle === 'tomb_chains' || prof.armorStyle === 'cracked_colossus' || prof.armorStyle === 'duel_shadow_plate') ? darkArmorMat
      : primaryMat;
    const torso = place(bodyPivot, getSharedTorsoGeo(build), torsoBaseMat, 0, 1.3, 0);
    torso.castShadow = true;
    torso.userData.hitZone = 'torso';

    const trapMat = (prof.armorStyle === 'corpse_ribs' || prof.armorStyle === 'bare_corpse') ? skinMat
      : (prof.armorStyle === 'fur_chest' || prof.armorStyle === 'butcher_plate' || prof.armorStyle === 'warden_plate' || prof.armorStyle === 'tomb_chains' || prof.armorStyle === 'cracked_colossus' || prof.armorStyle === 'duel_shadow_plate') ? darkArmorMat
      : (prof.legStyle === 'robe_hidden' || prof.armorStyle === 'alch_coat' || prof.armorStyle === 'druid_bark' || prof.armorStyle === 'ranger_coat' || prof.armorStyle === 'rogue_harness' || prof.armorStyle === 'bastion_plate' || prof.armorStyle === 'bronze_ember_plate') ? clothMat
      : primaryMat;
    const trapW = (build === 'hulk' || build === 'beast') ? 0.30 : (build === 'heavy' ? 0.28 : (build === 'slim' ? 0.22 : 0.25));
    const trap = place(bodyPivot, geoSph(1, 14, 10), trapMat, 0, 1.56, -0.01, trapW, 0.068, 0.115);
    trap.castShadow = true;

    const chestZ = (build === 'hulk' || build === 'beast') ? 0.236 : (build === 'heavy' ? 0.208 : (build === 'slim' ? 0.150 : 0.182));
    const armorStyle = prof.armorStyle || 'raider_leather';

    if (armorStyle === 'bronze_ember_plate' || armorStyle === 'bastion_plate' || armorStyle === 'warden_plate' || armorStyle === 'butcher_plate' || armorStyle === 'cracked_colossus' || armorStyle === 'duel_shadow_plate' || armorStyle === 'tomb_chains') {
      const plateRad = (build === 'hulk') ? 0.236 : (build === 'heavy' ? 0.208 : (build === 'slim' ? 0.148 : 0.182));
      const plateMat = (armorStyle === 'duel_shadow_plate') ? darkArmorMat : (armorStyle === 'cracked_colossus' ? bronzeMat : armorToneMat);
      const breast = place(bodyPivot, geoArc(plateRad, plateRad * 0.80, 0.34, 1.75), plateMat, 0, 1.40, 0.022);
      breast.castShadow = true;
      for (let s = -1; s <= 1; s += 2) {
        const strap = place(bodyPivot, geoCyl(0.016, 0.016, 0.26, 6), darkArmorMat, s * (trapW * 0.30), 1.53, chestZ * 0.48);
        strap.rotation.z = s * -0.18;
        strap.rotation.x = 0.22;
      }
      if (armorStyle === 'bronze_ember_plate') {
        const emberMat = makeGlowMat(0xfdba74, 0xea580c, 1.35);
        place(bodyPivot, geoBox(0.18, 0.024, 0.025), emberMat, 0, 1.44, chestZ + 0.012);
      } else if (armorStyle === 'bastion_plate') {
        place(bodyPivot, geoBox(0.045, 0.24, 0.026), trimMat, 0, 1.42, chestZ + 0.012);
        place(bodyPivot, geoBox(0.18, 0.036, 0.026), trimMat, 0, 1.46, chestZ + 0.012);
      } else if (armorStyle === 'butcher_plate') {
        place(bodyPivot, geoBox(0.22, 0.035, 0.03), darkArmorMat, 0, 1.44, chestZ + 0.016);
        for (let rv = -1; rv <= 1; rv += 2) {
          place(bodyPivot, geoSph(0.020, 6, 5), trimMat, rv * 0.08, 1.44, chestZ + 0.026);
        }
      } else if (armorStyle === 'cracked_colossus') {
        const seamMat = makeGlowMat(0xfef08a, 0xd97706, 1.4);
        const s1 = place(bodyPivot, geoBox(0.20, 0.025, 0.025), seamMat, 0, 1.42, chestZ + 0.022);
        s1.rotation.z = 0.35;
        const s2 = place(bodyPivot, geoBox(0.16, 0.022, 0.025), seamMat, -0.02, 1.36, chestZ + 0.022);
        s2.rotation.z = -0.45;
      } else if (armorStyle === 'tomb_chains') {
        for (let ch = 0; ch < 2; ch++) {
          const chain = place(bodyPivot, geoTorus('tombChain' + ch, plateRad + 0.01, 0.018), steelMat, 0, 1.36 + ch * 0.14, 0.01);
          chain.rotation.x = Math.PI / 2;
          chain.rotation.y = (ch === 0 ? 0.22 : -0.22);
        }
      }
    } else if (armorStyle === 'furnace_grate') {
      const magmaMat = makeGlowMat(0xfef08a, 0xea580c, 1.65);
      const grateBox = place(bodyPivot, geoSph(1, 10, 8), magmaMat, 0, 1.38, chestZ - 0.015, 0.14, 0.18, 0.06);
      grateBox.castShadow = false;
      for (let b = -1; b <= 1; b++) {
        place(bodyPivot, geoBox(0.022, 0.30, 0.03), darkArmorMat, b * 0.055, 1.38, chestZ + 0.028);
      }
      place(bodyPivot, geoTorus('furnaceRim', 0.17, 0.024), darkArmorMat, 0, 1.38, chestZ - 0.008);
    } else if (armorStyle === 'occult_stole' || armorStyle === 'cultist_stole' || armorStyle === 'oracle_stole') {
      const stoleMat = (armorStyle === 'oracle_stole') ? trimMat : primaryMat;
      const stole = place(bodyPivot, geoBox(0.075, 0.50, 0.024), stoleMat, 0, 1.32, chestZ - 0.005);
      stole.rotation.x = -0.08;
      place(bodyPivot, geoBox(0.036, 0.44, 0.026), trimMat, 0, 1.32, chestZ + 0.002);
      const sash = place(bodyPivot, geoTorus('robeSash', 0.135, 0.024), trimMat, 0, 1.03, 0);
      sash.rotation.x = Math.PI / 2;
    } else if (armorStyle === 'bone_ribcage') {
      for (let r = 0; r < 4; r++) {
        const ry = 1.24 + r * 0.082;
        const ribR = 0.132 + r * 0.013;
        const rib = place(bodyPivot, geoArc(ribR, ribR, 0.024, 1.9), boneMat, 0, ry, 0.018);
        rib.rotation.x = 0.08;
      }
      place(bodyPivot, geoBox(0.028, 0.30, 0.024), boneMat, 0, 1.37, chestZ + 0.008);
    } else if (armorStyle === 'alch_coat') {
      const band = place(bodyPivot, geoCyl(0.024, 0.024, 0.44, 8), darkArmorMat, 0, 1.37, chestZ - 0.012);
      band.rotation.z = 0.62;
      const vCols = [0xef4444, 0x22c55e, 0x38bdf8];
      for (let v = 0; v < 3; v++) {
        const vm = makeGlowMat(vCols[v], vCols[v], 1.1);
        const vial = place(bodyPivot, geoCyl(0.018, 0.018, 0.068, 6), vm, -0.06 + v * 0.06, 1.33 + v * 0.045, chestZ + 0.006);
        vial.rotation.z = 0.62;
      }
    } else if (armorStyle === 'rogue_harness' || armorStyle === 'raider_leather' || armorStyle === 'ranger_coat' || armorStyle === 'druid_bark') {
      const harnessMat = darkArmorMat;
      for (let s = -1; s <= 1; s += 2) {
        const strap = place(bodyPivot, geoBox(0.028, 0.34, 0.024), harnessMat, 0, 1.39, chestZ - 0.005);
        strap.rotation.z = s * 0.56;
      }
      place(bodyPivot, geoOct(0.036, 0), trimMat, 0, 1.39, chestZ + 0.012, 1.0, 1.2, 0.5);
      if (armorStyle === 'druid_bark') {
        place(bodyPivot, geoOct(0.045, 0), makeGlowMat(0xf97316, 0xea580c, 1.1), 0, 1.01, 0.145, 0.9, 1.2, 0.55);
      }
    } else if (armorStyle === 'velvet_coat') {
      const vest = place(bodyPivot, geoArc(0.154, 0.126, 0.34, 1.35), crimsonClothMat, 0, 1.38, 0.016);
      vest.castShadow = true;
      for (let b = 0; b < 3; b++) {
        place(bodyPivot, geoSph(0.016, 6, 5), trimMat, 0, 1.26 + b * 0.08, chestZ + 0.018);
      }
    } else if (armorStyle === 'corpse_ribs') {
      for (let r = 0; r < 3; r++) {
        const rib = place(bodyPivot, geoArc(0.14, 0.14, 0.022, 1.45), boneMat, 0, 1.25 + r * 0.08, 0.015);
        rib.rotation.z = 0.12;
      }
    } else if (armorStyle === 'charred_wraps') {
      const magmaMat = makeGlowMat(0xfdba74, 0xf97316, 1.35);
      for (let w = 0; w < 3; w++) {
        const band = place(bodyPivot, geoTorus('pyreWrap' + w, 0.125 + w * 0.012, 0.018), w === 1 ? magmaMat : darkArmorMat, 0, 1.20 + w * 0.12, 0);
        band.rotation.x = Math.PI / 2 + (w % 2 ? 0.14 : -0.14);
      }
    } else if (armorStyle === 'tattered_apron' || armorStyle === 'patched_vest') {
      for (let s = -1; s <= 1; s += 2) {
        const wrap = place(bodyPivot, geoBox(0.032, 0.32, 0.022), darkArmorMat, s * 0.03, 1.38, chestZ - 0.004);
        wrap.rotation.z = s * 0.42;
      }
      if (armorStyle === 'tattered_apron') {
        place(bodyPivot, geoBox(0.16, 0.34, 0.022), darkArmorMat, 0, 0.94, 0.135);
      }
    } else if (armorStyle === 'chitin_corset') {
      for (let c = 0; c < 3; c++) {
        const chR = (build === 'heavy' ? 0.198 : 0.176) + c * 0.012;
        place(bodyPivot, geoArc(chR, chR - 0.010, 0.075, 1.7), darkArmorMat, 0, 1.24 + c * 0.11, 0.020);
      }
      place(bodyPivot, geoOct(0.055, 0), trimMat, 0, 1.44, chestZ + 0.018, 0.8, 1.1, 0.55);
    } else if (armorStyle === 'blight_belly') {
      const belly = place(bodyPivot, geoSph(1, 12, 10), skinMat, 0, 1.16, 0.06, 0.29, 0.25, 0.25);
      belly.castShadow = true;
      const mawCore = place(bodyPivot, geoCyl(0.13, 0.13, 0.04, 10), new THREE.MeshBasicMaterial({ color: 0x1a100e }), 0, 1.16, 0.28);
      mawCore.rotation.x = Math.PI / 2;
      for (let t = 0; t < 8; t++) {
        const a = (t / 8) * Math.PI * 2;
        const fang = place(bodyPivot, geoCone(0.024, 0.085, 4), boneMat, Math.cos(a) * 0.105, 1.16 + Math.sin(a) * 0.095, 0.295);
        fang.rotation.z = a + Math.PI / 2;
      }
      place(bodyPivot, geoOct(0.065, 0), boneMat, 0, 1.56, 0.205);
    }

    // Belt & Skirt / Robe / Coat / Ghost Shroud
    const clothFolds = [];
    const beltMat = (prof.legStyle === 'bare_corpse') ? clothMat : darkArmorMat;
    const beltR = (build === 'hulk' || build === 'beast') ? 0.18 : (build === 'slim' ? 0.125 : 0.15);
    const belt = place(bodyPivot, geoTorus('hipBelt_' + build, beltR, 0.020), beltMat, 0, 0.98, 0);
    belt.rotation.x = Math.PI / 2;
    belt.castShadow = true;

    if (legStyle === 'ghost_tail') {
      const shroud = place(bodyPivot, getSharedSkirtGeo('ghostTail'), clothMat, 0, 0.98, 0);
      shroud.castShadow = false;
    } else if (legStyle === 'robe_hidden') {
      const robe = place(bodyPivot, getSharedSkirtGeo('robeFull'), clothMat, 0, 0.98, 0);
      robe.castShadow = true;
      if (armorStyle === 'occult_stole' || armorStyle === 'oracle_stole' || archetype === 'tejedora') {
        const hemRing = place(bodyPivot, geoTorus('robeHemTrim', 0.265, 0.014), trimMat, 0, 0.08, 0);
        hemRing.rotation.x = Math.PI / 2;
      }
    } else if (legStyle === 'coat_boot') {
      const coat = place(bodyPivot, getSharedSkirtGeo('coatTail'), clothMat, 0, 0.98, 0);
      coat.castShadow = true;
    } else if (armorStyle === 'druid_bark') {
      const mossSkirt = place(bodyPivot, getSharedSkirtGeo('skirtShort'), clothMat, 0, 0.96, 0);
      mossSkirt.castShadow = true;
    } else if (armorStyle === 'bronze_ember_plate' || armorStyle === 'bastion_plate' || armorStyle === 'warden_plate' || armorStyle === 'tomb_chains' || armorStyle === 'butcher_plate' || armorStyle === 'cracked_colossus' || armorStyle === 'rogue_harness' || armorStyle === 'raider_leather' || armorStyle === 'tattered_apron' || armorStyle === 'patched_vest') {
      const isPlate = (build === 'heavy' || build === 'hulk');
      const stripMat = (archetype === 'cenizero' || archetype === 'boss_champion') ? crimsonClothMat : (isPlate ? armorToneMat : clothMat);
      const strips = isPlate ? 6 : 4;
      for (let i = 0; i < strips; i++) {
        const ang = (i / (strips - 1) - 0.5) * 1.65;
        const len = isPlate ? (0.22 + (i % 2) * 0.04) : (0.20 + (i % 2) * 0.05);
        const strip = place(bodyPivot, geoCyl(0.016, 0.026, len, 5), stripMat, Math.sin(ang) * (beltR * 0.86), 0.98 - len * 0.48, Math.cos(ang) * (beltR * 0.72));
        strip.rotation.z = -ang * 0.25;
        strip.rotation.x = -0.06;
        strip.userData.baseZ = strip.rotation.z;
        strip.castShadow = true;
        clothFolds.push(strip);
      }
    }

    // Neck & Gorget
    const neckMat = (legStyle === 'plate_greave') ? darkArmorMat : skinMat;
    place(bodyPivot, geoLathe('neck2', [
      [0.072, -0.04], [0.064, 0.04], [0.055, 0.12], [0.048, 0.18]
    ], 12), neckMat, 0, 1.68, 0.012);
    if (legStyle === 'plate_greave' && archetype !== 'sin_maestro') {
      const gorget = place(bodyPivot, geoTorus('gorget', 0.078, 0.016), armorToneMat, 0, 1.74, 0.01);
      gorget.rotation.x = Math.PI / 2;
    }

    // --- 3. BACK SILHOUETTES (CAPES, PACKS, QUIVER, SPINES, SARCOPHAGUS, WINGS, HALOS) ---
    const backZ = (build === 'hulk' || build === 'beast') ? -0.17 : (build === 'slim' ? -0.125 : -0.145);
    capePivot.position.set(0, 1.62 * scale, backZ * scale);
    const backStyle = prof.backStyle || 'war_cape';

    const attachFlowingCape = (cMat, widthArc, lenMul) => {
      const lm = lenMul || 1.0;
      const capeUpper = place(capePivot, geoBackArc(0.15, 0.21, 0.44 * lm, widthArc), cMat, 0, -0.22 * lm, 0.04);
      capeUpper.castShadow = true;
      for (let s = -1; s <= 1; s += 2) {
        const clasp = place(capePivot, geoCyl(0.032, 0.032, 0.024, 8), trimMat, s * (shX * 0.85), -0.02, 0.03);
        clasp.rotation.x = Math.PI / 2;
      }
      capeMidPivot.position.set(0, -0.40 * lm * scale, 0.0);
      const capeMid = place(capeMidPivot, geoBackArc(0.18, 0.24, 0.42 * lm, widthArc * 0.94), cMat, 0, -0.21 * lm, 0.03);
      capeMid.castShadow = true;
      capePivot.add(capeMidPivot);

      capeLowPivot.position.set(0, -0.38 * lm * scale, 0.0);
      const capeLow = place(capeLowPivot, geoBackArc(0.21, 0.26, 0.36 * lm, widthArc * 0.88), cMat, 0, -0.18 * lm, 0.02);
      capeLow.castShadow = true;
      capeMidPivot.add(capeLowPivot);
    };

    if (backStyle === 'war_cape') {
      attachFlowingCape(archetype === 'cenizero' || archetype === 'boss_champion' ? crimsonClothMat : clothMat, 1.65, 1.0);
    } else if (backStyle === 'bastion_tabard') {
      attachFlowingCape(clothMat, 1.35, 0.78);
    } else if (backStyle === 'mage_capelet') {
      attachFlowingCape(clothMat, 1.55, 0.72);
    } else if (backStyle === 'moss_mantle') {
      attachFlowingCape(clothMat, 1.6, 0.82);
      const leafCollar = place(capePivot, geoBackArc(0.18, 0.26, 0.24, 2.2), trimMat, 0, -0.08, 0.04);
      leafCollar.castShadow = true;
    } else if (backStyle === 'twin_scarf') {
      for (let s = -1; s <= 1; s += 2) {
        const scarf = place(capePivot, geoBox(0.065, 0.68, 0.018), clothMat, s * 0.11, -0.34, -0.02);
        scarf.rotation.z = s * 0.16;
        scarf.rotation.x = 0.16;
        scarf.castShadow = true;
        const trimTip = place(capePivot, geoBox(0.068, 0.14, 0.020), trimMat, s * 0.16, -0.62, -0.08);
        trimTip.rotation.z = s * 0.16;
        trimTip.rotation.x = 0.16;
      }
    } else if (backStyle === 'vial_pack') {
      const pack = place(capePivot, geoBox(0.24, 0.30, 0.14), darkArmorMat, 0, -0.25, -0.07);
      pack.castShadow = true;
      place(capePivot, geoBox(0.26, 0.04, 0.16), bronzeMat, 0, -0.13, -0.07);
      const vialCols = [0xef4444, 0x22c55e, 0x38bdf8];
      vialCols.forEach((vc, idx) => {
        const vMat = makeGlowMat(vc, vc, 1.25);
        place(capePivot, geoCyl(0.042, 0.042, 0.20, 8), vMat, -0.095 + idx * 0.095, -0.02, -0.085);
        place(capePivot, geoCyl(0.024, 0.032, 0.04, 6), bronzeMat, -0.095 + idx * 0.095, 0.09, -0.085);
      });
    } else if (backStyle === 'quiver_pack') {
      const quiver = place(capePivot, geoCyl(0.062, 0.048, 0.44, 8), darkArmorMat, 0.04, -0.18, -0.03);
      quiver.rotation.z = -0.38;
      quiver.castShadow = true;
      for (let a = -1; a <= 1; a++) {
        const shaft = place(capePivot, geoCyl(0.010, 0.010, 0.24, 5), boneMat, 0.12 + a * 0.026, 0.06 - a * 0.01, -0.03);
        shaft.rotation.z = -0.38;
        const fletch = place(capePivot, geoCone(0.022, 0.06, 4), trimMat, 0.16 + a * 0.028, 0.16 - a * 0.01, -0.03);
        fletch.rotation.z = -0.38 + Math.PI;
      }
    } else if (backStyle === 'ossuary_stole') {
      const stole = place(capePivot, geoBox(0.11, 0.92, 0.02), boneMat, 0, -0.48, -0.02);
      stole.rotation.x = 0.08;
      place(capePivot, geoOct(0.045, 0), trimMat, 0, -0.94, -0.06);
    } else if (backStyle === 'rag_scarf') {
      for (let r = -1; r <= 1; r++) {
        const shred = place(capePivot, geoBox(0.06, 0.34 - Math.abs(r) * 0.08, 0.016), clothMat, r * 0.06, -0.20, -0.02);
        shred.rotation.z = r * 0.18;
        shred.rotation.x = 0.18;
      }
    } else if (backStyle === 'ember_spines') {
      const eSpineMat = makeGlowMat(0xf97316, 0xea580c, 1.0);
      for (let sp = 0; sp < 4; sp++) {
        const spike = place(capePivot, geoCone(0.055 - sp * 0.008, 0.24 - sp * 0.02, 5), sp % 2 ? trimMat : eSpineMat, 0, -0.04 - sp * 0.14, -0.05);
        spike.rotation.x = -0.68;
      }
    } else if (backStyle === 'chain_plate') {
      const backPlate = place(capePivot, geoBox(0.28, 0.38, 0.055), darkArmorMat, 0, -0.24, -0.05);
      backPlate.castShadow = true;
      for (let s = -1; s <= 1; s += 2) {
        const ch = place(capePivot, geoBox(0.036, 0.46, 0.024), steelMat, 0, -0.24, -0.08);
        ch.rotation.z = s * 0.65;
        const hook = place(capePivot, geoCone(0.035, 0.18, 4), steelMat, s * 0.11, 0.04, -0.06);
        hook.rotation.x = -0.5;
      }
    } else if (backStyle === 'spine_nodes') {
      for (let i = 0; i < 4; i++) {
        const vSpine = place(capePivot, geoCone(0.048 - i * 0.004, 0.17, 5), boneMat, 0, -0.02 - i * 0.13, -0.05);
        vSpine.rotation.x = -0.78;
      }
    } else if (backStyle === 'wolf_mane_tail') {
      for (let sp = 0; sp < 3; sp++) {
        const mane = place(capePivot, geoCone(0.085, 0.24, 5), darkArmorMat, 0, 0.04 - sp * 0.13, -0.04);
        mane.rotation.x = -0.6;
      }
      const tail = place(bodyPivot, geoCone(0.075, 0.44, 6), darkArmorMat, 0, 0.84, -0.24);
      tail.rotation.x = -1.95;
      tail.castShadow = true;
    } else if (backStyle === 'gold_sack') {
      const sackMat = regMat(makeToonMat(0x73421c, { roughness: 0.9 }));
      const sack = place(capePivot, geoSph(1, 10, 8), sackMat, 0, -0.20, -0.07, 0.21, 0.25, 0.18);
      sack.castShadow = true;
      const goldMat = makeGlowMat(0xfacc15, 0xd97706, 0.85);
      for (let ng = -1; ng <= 1; ng++) {
        place(capePivot, geoOct(0.06, 0), goldMat, ng * 0.065, 0.07, -0.05);
      }
    } else if (backStyle === 'brazier_bomb') {
      const lavaMat = makeGlowMat(0xfef08a, 0xea580c, 1.7);
      const core = place(capePivot, geoOct(0.22, 1), lavaMat, 0, -0.18, -0.12);
      floatingParts.push({ mesh: core, axis: 'y', speed: 3.4 });
      const cage = place(capePivot, geoTorus('bombCage1', 0.24, 0.022), darkArmorMat, 0, -0.18, -0.12);
      const cage2 = place(capePivot, geoTorus('bombCage2', 0.24, 0.022), darkArmorMat, 0, -0.18, -0.12);
      cage2.rotation.y = Math.PI / 2;
    } else if (backStyle === 'cult_ring') {
      const ring = place(capePivot, geoTorus('cultRing', 0.28, 0.022), trimMat, 0, 0.06, -0.06);
      floatingParts.push({ mesh: ring, axis: 'z', speed: 1.5 });
    } else if (backStyle === 'soul_ring') {
      const sRing = place(bodyPivot, geoTorus('soulRing', 0.36, 0.024), trimMat, 0, 1.06, 0);
      sRing.rotation.x = Math.PI / 2;
      floatingParts.push({ mesh: sRing, axis: 'z', speed: 2.0 });
    } else if (backStyle === 'swallowtail_cape') {
      attachFlowingCape(darkArmorMat, 1.55, 0.96);
    } else if (backStyle === 'eye_cloak') {
      const eyeCloakMat = regMat(makeToonMat(0xffffff, { map: getShieldEmblemTex('eyes', '#232c42', '#e0d6c2'), side: THREE.DoubleSide }));
      attachFlowingCape(eyeCloakMat, 1.65, 0.95);
    } else if (backStyle === 'spider_abdomen') {
      const abd = place(bodyPivot, geoSph(1, 10, 8), darkArmorMat, 0, 0.88, -0.44, 0.34, 0.28, 0.44);
      abd.castShadow = true;
      place(bodyPivot, geoOct(0.14, 0), trimMat, 0, 1.18, -0.46);
      for (let side = -1; side <= 1; side += 2) {
        for (let legIdx = -1; legIdx <= 1; legIdx++) {
          const spLeg = place(bodyPivot, geoCyl(0.024, 0.014, 0.46, 6), primaryMat, side * 0.36, 0.92, -0.26 + legIdx * 0.20);
          spLeg.rotation.z = Math.PI / 2 + side * -0.28;
          spLeg.rotation.y = side * legIdx * 0.35;
        }
      }
    } else if (backStyle === 'hive_wings') {
      const wingMat = regMat(makeToonMat(accent, { transparent: true, opacity: 0.72, emissive: color, emissiveIntensity: 0.55, side: THREE.DoubleSide }));
      for (let side = -1; side <= 1; side += 2) {
        for (let w = 0; w < 2; w++) {
          const wing = place(capePivot, geoBackArc(0.08, 0.16, 0.65 - w * 0.18, 0.9), wingMat, side * (0.20 + w * 0.06), -0.05 - w * 0.16, -0.06);
          wing.rotation.z = side * -(0.52 + w * 0.32);
          wing.rotation.y = side * 0.42;
        }
      }
      place(capePivot, geoSph(1, 8, 6), makeGlowMat(color, accent, 0.55), 0, -0.22, -0.06, 0.16, 0.22, 0.12);
    } else if (backStyle === 'furnace_wings') {
      const fMat = makeGlowMat(0xf97316, 0xea580c, 1.1);
      for (let s = -1; s <= 1; s += 2) {
        const pipe = place(capePivot, geoCyl(0.055, 0.068, 0.42, 8), darkArmorMat, s * 0.16, 0.12, -0.06);
        pipe.rotation.z = s * -0.18;
        const wing = place(capePivot, geoBackArc(0.08, 0.18, 0.68, 0.85), fMat, s * 0.24, -0.14, -0.08);
        wing.rotation.z = s * -0.45;
        wing.rotation.y = s * 0.35;
      }
    } else if (backStyle === 'colossus_shards') {
      const shardMat = makeGlowMat(0xfbbf24, 0xd97706, 1.1);
      for (let k = 0; k < 3; k++) {
        const ang = (k / 3) * Math.PI * 2;
        const block = place(capePivot, geoBox(0.14, 0.24, 0.08), k === 0 ? shardMat : steelMat, Math.cos(ang) * 0.36, 0.08 + Math.sin(ang) * 0.10, -0.10);
        block.rotation.z = ang;
        floatingParts.push({ mesh: block, axis: 'y', speed: 1.8 });
      }
    } else if (backStyle === 'oracle_halo') {
      const haloMat = makeGlowMat(accent, color, 1.35);
      const halo = place(capePivot, geoTorus('bossHalo', 0.42, 0.032), haloMat, 0, 0.24, -0.08);
      floatingParts.push({ mesh: halo, axis: 'z', speed: 1.5 });
      attachFlowingCape(clothMat, 1.6, 0.92);
    } else if (backStyle === 'sarcophagus_back') {
      const stoneMat = regMat(makeToonMat(0x646b75, { roughness: 0.88 }));
      const coffin = place(capePivot, geoBox(0.38, 0.84, 0.20), stoneMat, 0, -0.26, -0.12);
      coffin.rotation.x = 0.08;
      coffin.castShadow = true;
      const lidTrim = place(capePivot, geoBox(0.30, 0.72, 0.03), trimMat, 0, -0.26, -0.22);
      lidTrim.rotation.x = 0.08;
      const crackMat = makeGlowMat(0xe9d5ff, 0xa855f7, 1.45);
      const crack = place(capePivot, geoBox(0.05, 0.56, 0.04), crackMat, 0, -0.26, -0.23);
      crack.rotation.x = 0.08;
    } else if (backStyle === 'stalker_var') {
      const backVar = Math.abs(variantSeed >> 4) % 3;
      if (backVar === 1) {
        place(capePivot, geoCyl(0.022, 0.024, 0.68, 6), steelMat, -0.14, 0.22, -0.05);
        place(capePivot, geoBox(0.22, 0.28, 0.025), clothMat, -0.14, 0.44, -0.06);
      } else if (backVar === 2) {
        for (let sp = -1; sp <= 1; sp += 2) {
          const bSpike = place(capePivot, geoCone(0.05, 0.24, 4), boneMat, sp * 0.11, 0.0, -0.05);
          bSpike.rotation.x = -0.58;
        }
      } else {
        attachFlowingCape(clothMat, 1.4, 0.72);
      }
      if (floorNum === 2) {
        const shroomMat = makeGlowMat(0x4ade80, 0x16a34a, 0.9);
        place(bodyPivot, geoCone(0.14, 0.12, 7), shroomMat, -0.18, 1.62, 0.02);
      } else if (floorNum === 3) {
        const bSp = place(bodyPivot, geoCone(0.055, 0.24, 5), boneMat, -0.19, 1.60, -0.08);
        bSp.rotation.x = -0.5;
      }
    }
    bodyPivot.add(capePivot);

    // Gear overlays seated flush against torso/back
    bodyPivot.add(equippedArmorGroup);
    capePivot.add(equippedCloakGroup);
    equippedAmuletGroup.position.set(0, 1.54 * scale, (chestZ - 0.03) * scale);
    bodyPivot.add(equippedAmuletGroup);

    for (let s = -1; s <= 1; s += 2) {
      const upgPaul = new THREE.Mesh(geoCap('paulPlate', Math.PI * 0.48), armorUpgradeMat);
      upgPaul.scale.set(0.14 * scale, 0.08 * scale, 0.12 * scale);
      upgPaul.position.set(s * (shX + 0.02) * scale, 1.56 * scale, 0.01 * scale);
      upgPaul.rotation.z = s * -0.82;
      armorUpgradeGroup.add(upgPaul);
    }
    const upgChest = new THREE.Mesh(geoSph(0.068, 8, 6), armorUpgradeMat);
    upgChest.scale.set(1.1 * scale, 0.65 * scale, 0.35 * scale);
    upgChest.position.set(0, 1.42 * scale, (chestZ + 0.012) * scale);
    armorUpgradeGroup.add(upgChest);
    bodyPivot.add(armorUpgradeGroup);

    const relicCrystal = new THREE.Mesh(geoOct(0.12, 0), relicMat);
    relicCrystal.scale.setScalar(scale);
    relicCrystal.position.set(0.45 * scale, 1.72 * scale, 0.12 * scale);
    relicOrbGroup.add(relicCrystal);
    const relicRing = new THREE.Mesh(geoTorus('relicOrb', 0.18, 0.02), relicMat);
    relicRing.scale.setScalar(scale);
    relicRing.position.copy(relicCrystal.position);
    relicOrbGroup.add(relicRing);
    equippedRelicGroup.position.set(0.45 * scale, 1.72 * scale, 0.12 * scale);
    relicOrbGroup.add(equippedRelicGroup);
    bodyPivot.add(relicOrbGroup);

    const woundSpecs = [
      [0.09, 1.44, chestZ + 0.005, 0.16, 0.045, 0.45],
      [-0.10, 1.24, chestZ - 0.015, 0.16, 0.045, -0.55],
      [shX + 0.02, 1.38, 0.05, 0.055, 0.16, 0.3]
    ];
    woundSpecs.forEach(([wx, wy, wz, sx, sy, rz]) => {
      const slash = place(woundGroup, geoBox(sx, sy, 0.045), woundMat, wx, wy, wz);
      slash.rotation.z = rz;
    });
    bodyPivot.add(woundGroup);

    // --- 4. HEAD, HOODS, MASKS, HELMS & CROWNS (all seated flush to skull r = 0.112 * hs) ---
    const hs = prof.headScale || 1.0;
    head.position.set(0, 1.86 * scale, 0);
    // Compensate extreme vertical torso scaling (e.g. squat goblin) so head stays natural
    const headCompY = (prof.posture.by < 0.88) ? (1.0 / prof.posture.by) * 0.92 : 1.0;
    const headBaseMat = (archetype === 'goblin' || archetype === 'zombie' || archetype === 'bestia_ceniza' || archetype === 'werewolf')
      ? (archetype === 'bestia_ceniza' || archetype === 'werewolf' ? darkArmorMat : skinMat)
      : (prof.showFace ? skinMat : darkArmorMat);

    const skull = place(head, geoSph(0.112, 14, 12), headBaseMat, 0, 0, 0, hs, hs * headCompY, hs);
    skull.castShadow = true;
    if (prof.showFace) {
      place(head, geoSph(0.056, 10, 8), headBaseMat, 0, -0.068 * hs, 0.04 * hs, 0.9 * hs, 0.48 * hs, 0.86 * hs);
    }

    const addEyes = (ex, ey, ez, er) => {
      for (let s = -1; s <= 1; s += 2) {
        place(head, geoSph(er || 0.015, 6, 5), eyeMat, s * ex * hs, ey * hs, ez * hs);
      }
    };
    const addCowl = (cloth, pointy) => {
      const cowlMat = regMat(makeToonMat(cloth.color.getHex(), Object.assign({
        side: THREE.DoubleSide, roughness: 0.86, metalness: 0.02, flatBrushless: true
      }, flatOpts)));
      const cowlGeo = pointy
        ? geoLatheArc('cowlPoint', [
          [0.01, 0.23], [0.068, 0.16], [0.118, 0.09], [0.138, 0.01],
          [0.130, -0.09], [0.142, -0.15], [0.172, -0.22]
        ], 16, 0.62, Math.PI * 2 - 1.24)
        : geoLatheArc('cowlFit', [
          [0.025, 0.148], [0.108, 0.122], [0.134, 0.04], [0.136, -0.05],
          [0.124, -0.12], [0.152, -0.18], [0.176, -0.23]
        ], 16, 0.58, Math.PI * 2 - 1.16);
      const cowl = place(head, cowlGeo, cowlMat, 0, 0.015 * hs, -0.015 * hs, hs, hs * headCompY, hs);
      cowl.castShadow = true;
      return cowlMat;
    };

    const helm = prof.helmStyle || 'corinthian_plume';
    if (helm === 'corinthian_plume') {
      addEyes(0.038, 0.010, 0.098, 0.015);
      const dome = place(head, geoCap('helmOpen', Math.PI * 0.48), bronzeMat, 0, 0.032, 0, 0.126, 0.128, 0.128);
      dome.castShadow = true;
      place(head, geoBox(0.145, 0.025, 0.032), bronzeMat, 0, 0.028, 0.092);
      for (let s = -1; s <= 1; s += 2) {
        const cheek = place(head, geoBox(0.016, 0.088, 0.052), bronzeMat, s * 0.082, -0.038, 0.044);
        cheek.rotation.y = s * -0.42;
        cheek.rotation.z = s * 0.12;
      }
      place(head, geoBox(0.016, 0.068, 0.022), bronzeMat, 0, -0.018, 0.106);
      // Prominent Corinthian crimson horsehair crest over bronze ridge
      place(head, geoBox(0.022, 0.055, 0.085), bronzeMat, 0, 0.138, -0.005);
      for (let p = 0; p < 5; p++) {
        const ang = -0.62 + p * 0.37;
        const tuft = place(head, geoCone(0.030, 0.118, 7), crimsonClothMat, 0, 0.168 + Math.cos(ang) * 0.022, Math.sin(ang) * 0.095);
        tuft.rotation.x = ang - 0.15;
        tuft.castShadow = true;
      }
    } else if (helm === 'assassin_cowl') {
      addEyes(0.038, 0.012, 0.10, 0.016);
      addCowl(clothMat, true);
      place(head, geoSph(0.052, 8, 6), darkArmorMat, 0, -0.032, 0.086, 1.35, 0.55, 0.55);
      const hoodTrim = place(head, geoTorus('hoodTrim', 0.114, 0.011), trimMat, 0, 0.012, 0.058);
      hoodTrim.rotation.y = 0;
    } else if (helm === 'wizard_hat') {
      addEyes(0.036, 0.008, 0.098, 0.014);
      const brim = place(head, geoCyl(0.23, 0.245, 0.022, 16), clothMat, 0, 0.092, -0.01);
      brim.rotation.x = -0.10;
      brim.castShadow = true;
      const band = place(head, geoTorus('wizBand', 0.126, 0.014), trimMat, 0, 0.108, -0.012);
      band.rotation.x = Math.PI / 2 - 0.10;
      const spire = place(head, geoCone(0.126, 0.34, 12), clothMat, 0, 0.255, -0.038);
      spire.rotation.x = -0.18;
      spire.rotation.z = 0.06;
      spire.castShadow = true;
      const beard = place(head, geoCone(0.065, 0.18, 7), boneMat, 0, -0.115, 0.072);
      beard.rotation.x = Math.PI - 0.12;
      const halo = place(head, geoTorus('wizHalo', 0.17, 0.014), trimMat, 0, 0.23, -0.03);
      halo.rotation.x = Math.PI / 2 - 0.14;
      floatingParts.push({ mesh: halo, axis: 'z', speed: 1.8 });
    } else if (helm === 'plague_hat') {
      const brim = place(head, geoCyl(0.22, 0.235, 0.020, 16), darkArmorMat, 0, 0.092, -0.008);
      brim.rotation.x = -0.08;
      brim.castShadow = true;
      const band = place(head, geoTorus('alchBand', 0.122, 0.012), primaryMat, 0, 0.106, -0.010);
      band.rotation.x = Math.PI / 2 - 0.08;
      const hatCone = place(head, geoCone(0.122, 0.22, 12), darkArmorMat, 0, 0.20, -0.018);
      hatCone.rotation.x = -0.08;
      hatCone.castShadow = true;
      const maskMat = regMat(makeToonMat(0xc9bfa8, { roughness: 0.72 }));
      place(head, geoSph(0.116, 12, 10), maskMat, 0, -0.01, 0.014);
      const beak = place(head, geoCone(0.046, 0.21, 6), maskMat, 0, -0.026, 0.155);
      beak.rotation.x = Math.PI * 0.48;
      const goggleMat = makeGlowMat(0x4ade80, 0x16a34a, 1.0);
      for (let s = -1; s <= 1; s += 2) {
        const gog = place(head, geoCyl(0.032, 0.032, 0.026, 10), goggleMat, s * 0.044, 0.020, 0.104);
        gog.rotation.x = Math.PI / 2;
        place(head, geoTorus('gogRim' + s, 0.038, 0.009), bronzeMat, s * 0.044, 0.020, 0.114);
      }
    } else if (helm === 'antler_cowl') {
      addEyes(0.038, 0.012, 0.098, 0.015);
      addCowl(clothMat, false);
      const antlerMat = regMat(makeToonMat(0xd6cbb8, { roughness: 0.72 }));
      for (let s = -1; s <= 1; s += 2) {
        const mainAntler = place(head, geoCone(0.034, 0.34, 6), antlerMat, s * 0.105, 0.21, 0.01);
        mainAntler.rotation.z = s * -0.52;
        const tine1 = place(head, geoCone(0.022, 0.17, 5), antlerMat, s * 0.155, 0.27, 0.05);
        tine1.rotation.z = s * -0.15;
        tine1.rotation.x = 0.35;
        const tine2 = place(head, geoCone(0.017, 0.13, 4), antlerMat, s * 0.185, 0.23, -0.02);
        tine2.rotation.z = s * -0.65;
      }
    } else if (helm === 'bear_head') {
      const bearMat = regMat(makeToonMat(0x6b4428, { roughness: 0.88 }));
      const runeMat = makeGlowMat(0x86efac, 0x22c55e, 1.15);
      place(head, geoSph(0.118, 12, 10), bearMat, 0, 0.01 * hs, 0, hs * 1.08, hs * 0.96, hs * 1.08);
      for (let s = -1; s <= 1; s += 2) {
        const ear = place(head, geoCyl(0.042, 0.042, 0.035, 8), bearMat, s * 0.105 * hs, 0.11 * hs, 0.01 * hs);
        ear.rotation.x = Math.PI / 2;
        place(head, geoBox(0.048, 0.026, 0.018), runeMat, s * 0.06 * hs, 0.048 * hs, 0.122 * hs);
      }
      place(head, geoSph(0.062, 10, 8), boneMat, 0, -0.032 * hs, 0.122 * hs, hs * 0.95, hs * 0.72, hs * 1.25);
      place(head, geoSph(0.022, 6, 5), darkArmorMat, 0, -0.016 * hs, 0.188 * hs);
      addEyes(0.055, 0.025, 0.116, 0.016);
    } else if (helm === 'scout_monocle') {
      addEyes(0.038, 0.012, 0.098, 0.014);
      addCowl(clothMat, false);
      place(head, geoCyl(0.116, 0.120, 0.056, 12), darkArmorMat, 0, -0.044, 0.008);
      const lens = place(head, geoCyl(0.028, 0.028, 0.026, 10), trimMat, 0.042, 0.014, 0.106);
      lens.rotation.x = Math.PI / 2;
      const lensGlass = place(head, geoCyl(0.019, 0.019, 0.030, 10), makeGlowMat(0xfef08a, 0xd97706, 1.0), 0.042, 0.014, 0.108);
      lensGlass.rotation.x = Math.PI / 2;
    } else if (helm === 'fortress_helm') {
      const bucket = place(head, geoCyl(0.118, 0.126, 0.22, 8), steelMat, 0, 0.015, 0);
      bucket.castShadow = true;
      place(head, geoCyl(0.122, 0.122, 0.028, 8), trimMat, 0, 0.118, 0);
      place(head, geoBox(0.022, 0.14, 0.024), trimMat, 0, -0.015, 0.112);
      place(head, geoBox(0.115, 0.018, 0.022), new THREE.MeshBasicMaterial({ color: 0x09090b }), 0, 0.015, 0.114);
      addEyes(0.036, 0.015, 0.116, 0.010);
      // Tall rigid golden upright crest fin
      const crest = place(head, geoBox(0.022, 0.13, 0.18), trimMat, 0, 0.185, -0.01);
      crest.castShadow = true;
    } else if (helm === 'bone_shroud') {
      addEyes(0.036, 0.012, 0.100, 0.016);
      addCowl(boneMat, false);
      place(head, geoSph(0.072, 10, 8), boneMat, 0, -0.015, 0.052, 0.92, 0.92, 0.72);
    } else if (helm === 'bandaged_shackle') {
      addEyes(0.038, 0.012, 0.098, 0.015);
      const wrap1 = place(head, geoCyl(0.116, 0.116, 0.052, 14), boneMat, 0, 0.045, 0.002);
      wrap1.rotation.z = 0.14;
      const wrap2 = place(head, geoCyl(0.114, 0.114, 0.038, 14), clothMat, 0, 0.018, 0.004);
      wrap2.rotation.z = -0.10;
      const shackle = place(bodyPivot, geoTorus('neckShackle', 0.076, 0.017), steelMat, 0, 1.71, 0.01);
      shackle.rotation.x = Math.PI / 2;
      const link1 = place(bodyPivot, geoTorus('shackleLink1', 0.026, 0.008), steelMat, 0.045, 1.65, 0.078);
      link1.rotation.y = 0.4;
      const link2 = place(bodyPivot, geoTorus('shackleLink2', 0.024, 0.008), steelMat, 0.055, 1.59, 0.095);
    } else if (helm === 'cultist_mask') {
      addCowl(primaryMat, true);
      place(head, geoSph(0.088, 10, 8), trimMat, 0, -0.005, 0.045, 0.88, 1.05, 0.76);
      place(head, geoBox(0.095, 0.016, 0.02), new THREE.MeshBasicMaterial({ color: 0x09090b }), 0, 0.015, 0.106);
      addEyes(0.032, 0.015, 0.108, 0.012);
    } else if (helm === 'executioner_hood') {
      const eHelm = place(head, geoCap('execDome', Math.PI * 0.54), steelMat, 0, 0.02, 0, 0.128, 0.132, 0.128);
      eHelm.castShadow = true;
      place(head, geoBox(0.155, 0.032, 0.035), darkArmorMat, 0, 0.026, 0.098);
      place(head, geoCyl(0.118, 0.122, 0.09, 10), darkArmorMat, 0, -0.038, 0.012);
      addEyes(0.038, 0.012, 0.106, 0.014);
    } else if (helm === 'cinder_crown') {
      const emberMat = makeGlowMat(0xfef08a, 0xea580c, 1.5);
      place(head, geoCyl(0.116, 0.116, 0.11, 12), darkArmorMat, 0, 0.01, 0);
      addEyes(0.036, 0.015, 0.108, 0.015);
      for (let sp = 0; sp < 5; sp++) {
        const a = (sp / 5) * Math.PI * 2;
        const cSp = place(head, geoCone(0.022, 0.10, 4), emberMat, Math.cos(a) * 0.095, 0.105, Math.sin(a) * 0.095);
        cSp.rotation.z = -Math.cos(a) * 0.35;
        cSp.rotation.x = Math.sin(a) * 0.35;
      }
    } else if (helm === 'broken_jaw') {
      eyeMat.color.setHex(0xa3e635);
      addEyes(0.038, 0.016, 0.100, 0.016);
      head.rotation.z = 0.26;
      head.rotation.x = 0.22;
      const jaw = place(head, geoSph(0.055, 8, 6), skinMat, 0, -0.095, 0.055, 0.92, 0.55, 0.90);
      jaw.rotation.x = 0.35;
    } else if (helm === 'vamp_fangs') {
      eyeMat.color.setHex(0xfb7185);
      addEyes(0.038, 0.014, 0.102, 0.015);
      place(head, geoCap('vampHair', Math.PI * 0.44), darkArmorMat, 0, 0.025, -0.008, 0.116, 0.116, 0.116);
      const fangMat = regMat(makeToonMat(0xf8fafc, { roughness: 0.25 }));
      for (let s = -1; s <= 1; s += 2) {
        const fang = place(head, geoCone(0.011, 0.048, 4), fangMat, s * 0.026, -0.042, 0.104);
        fang.rotation.x = Math.PI;
      }
      // Dramatic flared high crimson-lined Dracula collar wrapping back/sides
      const collar = place(bodyPivot, geoBackArc(0.22, 0.13, 0.24, Math.PI * 1.25), crimsonClothMat, 0, 1.76, -0.02);
      collar.castShadow = true;
    } else if (helm === 'wolf_snout') {
      eyeMat.color.setHex(0xf97316);
      const furHead = place(head, geoSph(0.112, 12, 10), darkArmorMat, 0, 0.01 * hs, 0, hs, hs * 0.96, hs * 1.08);
      furHead.castShadow = true;
      place(head, geoSph(0.068, 10, 8), darkArmorMat, 0, -0.025 * hs, 0.118 * hs, hs * 0.78, hs * 0.62, hs * 1.35);
      place(head, geoSph(0.048, 8, 6), boneMat, 0, -0.062 * hs, 0.115 * hs, hs * 0.72, hs * 0.38, hs * 1.15);
      for (let s = -1; s <= 1; s += 2) {
        const ear = place(head, geoCone(0.045, 0.18, 4), primaryMat, s * 0.088 * hs, 0.145 * hs, -0.01 * hs);
        ear.rotation.z = s * -0.22;
      }
      addEyes(0.044, 0.022, 0.106, 0.015);
    } else if (helm === 'goblin_ears') {
      eyeMat.color.setHex(0xfef08a);
      addEyes(0.040, 0.012, 0.102, 0.018);
      for (let s = -1; s <= 1; s += 2) {
        const gEar = place(head, geoCone(0.042, 0.24, 5), skinMat, s * 0.155 * hs, 0.018 * hs, -0.01 * hs, hs, hs * headCompY, hs);
        gEar.rotation.z = s * -1.32;
        gEar.rotation.y = s * -0.22;
      }
      place(head, geoCone(0.028, 0.095, 5), skinMat, 0, -0.012 * hs, 0.125 * hs).rotation.x = Math.PI * 0.45;
      const bandana = place(head, geoCap('gobBandana', Math.PI * 0.5), clothMat, 0, 0.028 * hs, -0.005 * hs, 0.118 * hs, 0.105 * hs * headCompY, 0.118 * hs);
      bandana.castShadow = true;
    } else if (helm === 'wraith_cowl') {
      addEyes(0.036, 0.012, 0.100, 0.018);
      addCowl(clothMat, true);
    } else if (helm === 'cage_helm') {
      const cage = place(head, geoCyl(0.142, 0.152, 0.24, 8), steelMat, 0, 0.02, 0);
      cage.castShadow = true;
      for (let b = -1; b <= 1; b++) {
        place(head, geoBox(0.022, 0.20, 0.024), darkArmorMat, b * 0.052, 0.015, 0.145);
      }
      addEyes(0.032, 0.018, 0.142, 0.014);
    } else if (helm === 'spider_crown') {
      place(head, geoCyl(0.132, 0.116, 0.14, 6), trimMat, 0, 0.105, 0);
      addEyes(0.036, 0.014, 0.106, 0.014);
      addEyes(0.068, 0.038, 0.092, 0.010);
    } else if (helm === 'colossus_helm') {
      const cHelm = place(head, geoBox(0.22, 0.24, 0.22), bronzeMat, 0, 0.02, 0);
      cHelm.castShadow = true;
      const visorGlow = makeGlowMat(0xfef08a, 0xd97706, 1.5);
      place(head, geoBox(0.15, 0.032, 0.025), visorGlow, 0, 0.02, 0.112);
    } else if (helm === 'oracle_miter') {
      const miter = place(head, geoCone(0.135, 0.36, 6), darkArmorMat, 0, 0.175, -0.01);
      miter.castShadow = true;
      place(head, geoSph(0.102, 10, 8), boneMat, 0, -0.005, 0.036, 0.90, 1.06, 0.80);
      addEyes(0.034, 0.012, 0.112, 0.014);
    } else if (helm === 'horned_furnace') {
      place(head, geoCyl(0.132, 0.142, 0.23, 10), darkArmorMat, 0, 0.015, 0);
      for (let s = -1; s <= 1; s += 2) {
        const horn = place(head, geoCone(0.048, 0.28, 6), trimMat, s * 0.125, 0.145, 0.015);
        horn.rotation.z = s * -0.58;
        horn.rotation.x = 0.22;
      }
      addEyes(0.042, 0.015, 0.132, 0.016);
    } else if (helm === 'hive_crown') {
      addEyes(0.038, 0.016, 0.106, 0.016);
      addEyes(0.068, 0.042, 0.092, 0.011);
      for (let k = -1; k <= 1; k++) {
        const sp = place(head, geoCone(0.032, 0.22 - Math.abs(k) * 0.04, 5), trimMat, k * 0.075, 0.155, 0.01);
        sp.rotation.z = k * -0.35;
      }
    } else if (helm === 'shadow_visor_helm') {
      const sHelm = place(head, geoCap('shadowHelm', Math.PI * 0.56), darkArmorMat, 0, 0.02, 0, 0.124, 0.13, 0.128);
      sHelm.castShadow = true;
      for (let s = -1; s <= 1; s += 2) {
        const horn = place(head, geoCone(0.026, 0.19, 5), trimMat, s * 0.095, 0.135, -0.01);
        horn.rotation.z = s * -0.45;
      }
      place(head, geoBox(0.13, 0.020, 0.022), makeGlowMat(0x7dd3fc, 0x38bdf8, 1.5), 0, 0.016, 0.114);
    } else if (helm === 'tomb_skull_crown') {
      place(head, geoSph(0.122, 10, 8), boneMat, 0, 0.01, 0.01);
      const crown = place(head, geoCyl(0.135, 0.122, 0.11, 6), steelMat, 0, 0.12, 0);
      crown.castShadow = true;
      addEyes(0.038, 0.012, 0.118, 0.016);
    } else if (helm === 'spore_cap') {
      const capMat = makeGlowMat(0x4ade80, 0x059669, 0.95);
      place(head, geoCone(0.32, 0.20, 10), capMat, 0, 0.145, 0);
      addEyes(0.038, 0.010, 0.105, 0.015);
    } else if (helm === 'horned_champion') {
      for (let s = -1; s <= 1; s += 2) {
        const cHorn = place(head, geoCone(0.044, 0.26, 5), trimMat, s * 0.115, 0.14, 0.015);
        cHorn.rotation.z = s * -0.58;
      }
      place(head, geoSph(0.068, 8, 6), trimMat, 0, -0.06, 0.068, 1.12, 0.52, 0.85);
      addEyes(0.038, 0.014, 0.106, 0.016);
    } else if (helm === 'noble_skull_crown') {
      place(head, geoOct(0.13, 1), boneMat, 0, 0.01, 0);
      place(head, geoCyl(0.125, 0.105, 0.14, 5), trimMat, 0, 0.135, 0);
      addEyes(0.038, 0.012, 0.115, 0.016);
    } else if (helm === 'thirst_horns') {
      addEyes(0.038, 0.014, 0.104, 0.016);
      for (let s = -1; s <= 1; s += 2) {
        const horn = place(head, geoCone(0.038, 0.28, 5), darkArmorMat, s * 0.098, 0.16, 0);
        horn.rotation.z = s * -0.35;
      }
    } else if (helm === 'twin_masks') {
      place(bodyPivot, geoCyl(0.24, 0.16, 0.24, 6), clothMat, 0, 1.78, -0.04);
      for (let m = 0; m < 2; m++) {
        place(head, geoSph(0.095, 8, 7), boneMat, m * 0.068, 0.015 - m * 0.04, 0.065 - m * 0.015);
      }
      addEyes(0.034, 0.015, 0.135, 0.013);
    } else if (helm === 'blight_hood') {
      addCowl(clothMat, false);
      addEyes(0.038, 0.014, 0.106, 0.016);
    } else if (helm === 'monolith_helm') {
      const mono = place(head, geoBox(0.22, 0.22, 0.22), steelMat, 0, 0.02, 0);
      mono.castShadow = true;
      const core = place(bodyPivot, geoOct(0.13, 0), makeGlowMat(0xfbbf24, 0xd97706, 1.4), 0, 1.42, chestZ + 0.03);
      floatingParts.push({ mesh: core, axis: 'y', speed: 2.2 });
    } else if (helm === 'weaver_crown') {
      addCowl(primaryMat, true);
      const shardMat = makeGlowMat(0xe9d5ff, 0xa855f7, 1.4);
      for (let k = 0; k < 4; k++) {
        const ang = (k / 4) * Math.PI * 2;
        const shard = place(bodyPivot, geoOct(0.078, 0), shardMat, Math.cos(ang) * 0.36, 1.72, -0.14 + Math.sin(ang) * 0.14);
        floatingParts.push({ mesh: shard, axis: 'y', speed: 2.5 });
      }
    } else if (helm === 'stalker_var') {
      addEyes(0.038, 0.012, 0.100, 0.015);
      const headVar = Math.abs(variantSeed) % 3;
      if (headVar === 0) {
        for (let s = -1; s <= 1; s += 2) {
          const horn = place(head, geoCone(0.032, 0.18, 5), trimMat, s * 0.095, 0.13, 0.02);
          horn.rotation.z = s * -0.45;
        }
      } else if (headVar === 1) {
        for (let s = -1; s <= 1; s += 2) {
          const ram = place(head, geoCone(0.036, 0.20, 5), steelMat, s * 0.088, 0.065, 0.09);
          ram.rotation.x = Math.PI * 0.35;
        }
      } else {
        place(head, geoCyl(0.128, 0.112, 0.11, 6), steelMat, 0, 0.10, 0);
      }
    }
    bodyPivot.add(head);

    // --- 5. ARMS, SHOULDERS & FORE-LIMBS (No universal knight armor!) ---
    const shStyle = prof.shoulderStyle || 'leather_cap';
    const buildArm = (armGrp, side) => {
      armGrp.position.set(side * shX * scale, 1.50 * scale, 0);
      armGrp.rotation.z = side * 0.16;

      const isArmored = (shStyle === 'ember_pauldron' || shStyle === 'bastion_pauldron' || shStyle === 'spiked_pauldron' || shStyle === 'chained_pauldron' || shStyle === 'floating_blocks')
        || ((shStyle === 'asym_iron' || shStyle === 'asym_scrap' || shStyle === 'asym_blade_pauldron') && side < 0);
      const isRobe = (shStyle === 'robe_sleeve' || shStyle === 'ossuary_mantle');
      const isBare = (shStyle === 'bare_corpse' || shStyle === 'bare_goblin');
      const isFur = (shStyle === 'fur_ruff');

      const deltoidMat = isBare ? skinMat : (isFur ? darkArmorMat : (isRobe ? clothMat : primaryMat));
      const deltoid = place(armGrp, geoSph(0.092, 12, 10), deltoidMat, side * -0.025, 0.02, 0, limbScale, 1.0, limbScale);
      deltoid.castShadow = true;
      place(armGrp, geoSph(0.05, 8, 6), deltoidMat, side * -0.04, -0.045, 0.01, limbScale, 1.0, limbScale);

      if (isArmored) {
        const pauldronGrp = new THREE.Group();
        const paulMat = isBoss ? trimMat : armorToneMat;
        const pScale = shStyle === 'bastion_pauldron' ? 1.24 : (shStyle === 'spiked_pauldron' ? 1.18 : 1.0);
        const shell = new THREE.Mesh(geoCap('paulHug', Math.PI * 0.82), paulMat);
        shell.scale.set(0.118 * pScale * scale, 0.095 * pScale * scale, 0.112 * pScale * scale);
        shell.position.set(side * 0.008 * scale, 0.015 * scale, 0);
        shell.rotation.z = side * -0.18;
        shell.rotation.x = -0.08;
        shell.castShadow = true;
        pauldronGrp.add(shell);

        if (shStyle === 'spiked_pauldron') {
          const sp = place(pauldronGrp, geoCone(0.028, 0.14, 4), trimMat, side * 0.03, 0.11, 0);
          sp.rotation.z = side * -0.35;
        } else if (shStyle === 'asym_blade_pauldron') {
          const fin = place(pauldronGrp, geoCone(0.038, 0.24, 4), trimMat, side * 0.04, 0.14, 0);
          fin.rotation.z = side * -0.45;
        } else if (shStyle === 'chained_pauldron') {
          place(pauldronGrp, geoTorus('pChain' + side, 0.08, 0.016), darkArmorMat, side * 0.01, -0.02, 0).rotation.x = Math.PI / 2;
        } else if (shStyle === 'floating_blocks') {
          const fl = place(pauldronGrp, geoBox(0.13, 0.10, 0.12), trimMat, side * 0.05, 0.11, 0);
          floatingParts.push({ mesh: fl, axis: 'y', speed: 2.0 });
        } else {
          const layer = new THREE.Mesh(geoCap('paulLayer', Math.PI * 0.55), trimMat);
          layer.scale.set(0.082 * pScale * scale, 0.055 * pScale * scale, 0.078 * pScale * scale);
          layer.position.set(side * 0.012 * scale, 0.048 * scale, 0.004 * scale);
          layer.rotation.z = side * -0.12;
          pauldronGrp.add(layer);
        }
        armGrp.add(pauldronGrp);
        if (side > 0 || (shStyle === 'asym_iron' && side < 0)) breakableArmor = pauldronGrp;
      } else if (shStyle === 'leather_cap' || shStyle === 'coat_mantle' || shStyle === 'vamp_lapel') {
        const cap = new THREE.Mesh(geoCap('paulHug', Math.PI * 0.65), darkArmorMat);
        cap.scale.set(0.095 * limbScale * scale, 0.068 * scale, 0.092 * limbScale * scale);
        cap.position.set(side * 0.004 * scale, 0.012 * scale, 0);
        cap.rotation.z = side * -0.18;
        armGrp.add(cap);
      } else if (shStyle === 'moss_shawl' || (shStyle === 'ranger_poncho' && side < 0)) {
        const shawl = new THREE.Mesh(geoCap('paulHug', Math.PI * 0.72), clothMat);
        shawl.scale.set(0.11 * scale, 0.085 * scale, 0.105 * scale);
        shawl.position.set(side * 0.005 * scale, 0.015 * scale, 0);
        shawl.rotation.z = side * -0.18;
        armGrp.add(shawl);
      } else if (shStyle === 'fur_ruff') {
        for (let f = 0; f < 2; f++) {
          const tuft = place(armGrp, geoCone(0.05, 0.13, 5), darkArmorMat, side * 0.02, 0.04 - f * 0.04, -0.02);
          tuft.rotation.z = side * -0.55;
        }
        if (archetype === 'bestia_ceniza') {
          const rMat = makeGlowMat(0x86efac, 0x22c55e, 1.15);
          place(armGrp, geoTorus('shRune' + side, 0.055, 0.014), rMat, side * 0.055, 0.02, 0.055).rotation.y = side * 0.8;
        }
      } else if (shStyle === 'chitin_ridge') {
        const ridge = place(armGrp, geoCone(0.055, 0.18, 4), trimMat, side * 0.02, 0.07, 0);
        ridge.rotation.z = side * -0.55;
      } else if (shStyle === 'ember_wraps') {
        const cap = new THREE.Mesh(geoCap('paulHug', Math.PI * 0.65), darkArmorMat);
        cap.scale.set(0.098 * limbScale * scale, 0.068 * scale, 0.094 * limbScale * scale);
        cap.position.set(side * 0.004 * scale, 0.012 * scale, 0);
        cap.rotation.z = side * -0.18;
        armGrp.add(cap);
        const emberRing = place(armGrp, geoTorus('pyreSh' + side, 0.072, 0.015), makeGlowMat(0xfdba74, 0xf97316, 1.3), side * -0.01, -0.04, 0);
        emberRing.rotation.x = Math.PI / 2;
      }

      const upperArmMat = isBare ? skinMat : (isFur ? darkArmorMat : (isRobe ? clothMat : primaryMat));
      const upperArm = place(armGrp, geoLathe('upperArm4', [
        [0.060, -0.02], [0.064, -0.1], [0.048, -0.2], [0.042, -0.3]
      ], 12), upperArmMat, 0, 0, 0, limbScale, 1, limbScale);
      upperArm.castShadow = true;
      upperArm.userData.hitZone = 'brazo';

      const elbowGrp = side < 0 ? leftElbow : rightElbow;
      elbowGrp.position.set(0, -0.30 * scale, 0);
      elbowGrp.rotation.x = 0.28;
      place(elbowGrp, geoSph(0.044, 10, 8), isBare ? skinMat : (isRobe ? clothMat : darkArmorMat), 0, 0, 0, limbScale, 1, limbScale);
      if (isArmored) {
        const couter = place(elbowGrp, geoTorus('couter', 0.046, 0.012), armorToneMat, 0, 0, 0, limbScale, limbScale, limbScale);
        couter.rotation.y = Math.PI / 2;
      }

      const foreMat = isArmored ? armorToneMat
        : isBare ? skinMat
        : isFur ? darkArmorMat
        : isRobe ? clothMat
        : darkArmorMat;
      const foreGeo = isRobe
        ? geoLathe('robeSleeve', [[0.042, -0.02], [0.055, -0.14], [0.072, -0.26], [0.048, -0.28]], 12)
        : geoLathe('forearm3', [[0.044, -0.02], [0.048, -0.1], [0.036, -0.2], [0.030, -0.28]], 12);
      const fore = place(elbowGrp, foreGeo, foreMat, 0, 0, 0, limbScale, 1, limbScale);
      fore.castShadow = true;

      const handMat = (isArmored) ? darkArmorMat : (isFur ? darkArmorMat : (isRobe || shStyle === 'coat_mantle' ? darkArmorMat : skinMat));
      const hand = place(elbowGrp, geoLathe('gauntlet', [
        [0.028, 0.02], [0.04, -0.01], [0.034, -0.06], [0.016, -0.1]
      ], 8), handMat, 0, -0.28, 0.01, limbScale, 1, limbScale);
      hand.castShadow = true;
      armGrp.add(elbowGrp);
      bodyPivot.add(armGrp);
    };
    buildArm(leftArm, -1);
    buildArm(rightArm, 1);
    if (archetype === 'zombie') {
      leftArm.position.y -= 0.10 * scale;
      leftArm.rotation.z = -0.35;
    }
    if (legStyle === 'fur_digitigrade') {
      leftFoot.position.y = -0.22 * scale;
      rightFoot.position.y = -0.22 * scale;
      leftFoot.position.z = 0.08 * scale;
      rightFoot.position.z = 0.08 * scale;
    }

    weaponPivot.position.set(0, -0.30 * scale, 0.04 * scale);
    weaponPivot.add(baseWeaponGroup);
    weaponPivot.add(equippedWeaponGroup);
    rightElbow.add(weaponPivot);
    offhandPivot.position.set(0, -0.30 * scale, 0.04 * scale);
    offhandPivot.add(baseOffhandGroup);
    offhandPivot.add(equippedOffhandGroup);
    leftElbow.add(offhandPivot);

    // --- 6. CLASS-UNIQUE WEAPONS & OFFHANDS ---
    const wStyle = prof.weaponStyle || 'stalker_var';
    if (wStyle === 'ember_greatsword') {
      const bladeMat = makeGlowMat(0xe2e8f0, archetype === 'boss4' ? 0xf97316 : color, 0.65);
      place(baseWeaponGroup, geoCyl(0.032, 0.036, 0.22, 8), darkArmorMat, 0, 0, 0.04).rotation.x = Math.PI * 0.44;
      place(baseWeaponGroup, geoSph(0.042, 8, 6), trimMat, 0, -0.04, -0.06, 1, 0.8, 1);
      const guard = place(baseWeaponGroup, geoCyl(0.022, 0.022, 0.24, 8), trimMat, 0, 0.10, 0.16);
      guard.rotation.z = Math.PI / 2;
      guard.rotation.x = Math.PI * 0.44;
      const blade = place(baseWeaponGroup, geoBox(0.088, 0.90, 0.022), bladeMat, 0, 0.26, 0.64);
      blade.rotation.x = Math.PI * 0.44;
      blade.castShadow = true;
      const ridge = place(baseWeaponGroup, geoBox(0.018, 0.78, 0.012), trimMat, 0, 0.26, 0.655);
      ridge.rotation.x = Math.PI * 0.44;
      const tip = place(baseWeaponGroup, geoCone(0.046, 0.17, 4), bladeMat, 0, 0.36, 1.18, 1, 1, 0.38);
      tip.rotation.x = Math.PI * 0.44;

      if (archetype === 'cenizero') {
        const hoplonDisc = place(baseOffhandGroup, geoCyl(0.42, 0.45, 0.052, 16), crimsonClothMat, -0.14, 0.08, 0.14);
        hoplonDisc.rotation.z = Math.PI / 2;
        hoplonDisc.castShadow = true;
        const hoplonRim = place(baseOffhandGroup, geoTorus('hoplonRim', 0.42, 0.036), bronzeMat, -0.17, 0.08, 0.14);
        hoplonRim.rotation.y = Math.PI / 2;
        place(baseOffhandGroup, geoSph(0.10, 8, 6), bronzeMat, -0.18, 0.08, 0.14, 0.55, 1, 1);
      }
    } else if (wStyle === 'warhammer_tower') {
      const haft = place(baseWeaponGroup, geoCyl(0.038, 0.044, 1.05, 8), darkArmorMat, 0, 0.16, 0.38);
      haft.rotation.x = Math.PI * 0.42;
      const hammerHead = place(baseWeaponGroup, geoBox(0.24, 0.19, 0.20), steelMat, 0, 0.30, 0.76);
      hammerHead.rotation.x = Math.PI * 0.42;
      hammerHead.castShadow = true;
      for (let s = -1; s <= 1; s += 2) {
        const cap = place(baseWeaponGroup, geoBox(0.036, 0.21, 0.22), trimMat, s * 0.125, 0.30, 0.76);
        cap.rotation.x = Math.PI * 0.42;
      }
      place(baseWeaponGroup, geoCone(0.045, 0.14, 4), trimMat, 0, 0.36, 0.88).rotation.x = Math.PI * 0.42;

      // Huge Fortress Tower Shield with gold chevron emblem
      const chevronMat = regMat(makeToonMat(0xffffff, { map: getShieldEmblemTex('chevron', '#596370', '#d97706'), roughness: 0.7, metalness: 0.05, flatBrushless: true }));
      const towerMat = regMat(makeMetalMat(prof.metalHex, { roughness: 0.48, metalness: 0.25, side: THREE.DoubleSide }));
      const towerRimMat = regMat(makeMetalMat(accent, { roughness: 0.36, metalness: 0.25, side: THREE.DoubleSide }));
      const tower = place(baseOffhandGroup, rigGeo('centTower', () => new THREE.CylinderGeometry(0.322, 0.282, 0.80, 18, 1, true, -0.75, 1.5)), towerMat, 0.0, 0.08, 0.06);
      tower.rotation.y = -0.45;
      tower.castShadow = true;
      const towerRim = place(baseOffhandGroup, rigGeo('centTowerRim', () => new THREE.CylinderGeometry(0.312, 0.272, 0.85, 18, 1, true, -0.83, 1.66)), towerRimMat, 0.0, 0.08, 0.056);
      towerRim.rotation.y = -0.45;
      const emblem = place(baseOffhandGroup, rigGeo('centEmblem', () => new THREE.PlaneGeometry(0.24, 0.34)), chevronMat, -0.148, 0.08, 0.364);
      emblem.rotation.y = -0.45;
    } else if (wStyle === 'twin_daggers' || wStyle === 'twin_shadow_sabers') {
      const isBossS = wStyle === 'twin_shadow_sabers';
      const dMat = makeGlowMat(0xe0f2fe, isBossS ? 0x38bdf8 : (archetype === 'tejedora' ? 0xa855f7 : 0x0284c7), 1.0);
      const len = isBossS ? 0.88 : 0.44;
      const addBlade = (piv, reverse) => {
        place(piv, geoCyl(0.016, 0.02, 0.12, 6), darkArmorMat, 0, 0, 0.04).rotation.x = Math.PI / 2;
        place(piv, geoTorus('dGuard' + len, 0.042, 0.008), trimMat, 0, 0, 0.11);
        const blade = place(piv, geoCone(isBossS ? 0.036 : 0.026, len, 4), dMat, 0, reverse ? -0.02 : 0, reverse ? -len * 0.44 : (0.11 + len * 0.5));
        blade.rotation.x = reverse ? -Math.PI * 0.5 : Math.PI * 0.5;
        blade.scale.x *= 0.45;
      };
      addBlade(baseWeaponGroup, false);
      addBlade(baseOffhandGroup, !isBossS);
    } else if (wStyle === 'arcane_staff_tome') {
      const staff = place(baseWeaponGroup, geoCyl(0.038, 0.046, 1.62, 7), darkArmorMat, 0, 0.24, 0.22);
      staff.rotation.x = 0.22;
      place(baseWeaponGroup, geoTorus('arcRing', 0.15, 0.024), trimMat, 0, 1.02, 0.40);
      const orb = place(baseWeaponGroup, geoOct(0.13, 0), makeGlowMat(accent, color, 1.4), 0, 1.02, 0.40);
      floatingParts.push({ mesh: orb, axis: 'y', speed: 3.0 });

      const tomeGrp = new THREE.Group();
      tomeGrp.position.set(-0.06 * scale, 0.16 * scale, 0.26 * scale);
      const pageMat = makeGlowMat(0xfef3c7, 0xa855f7, 0.75);
      const pL = place(tomeGrp, geoBox(0.20, 0.028, 0.26), pageMat, -0.09, 0, 0);
      pL.rotation.z = 0.26;
      const pR = place(tomeGrp, geoBox(0.20, 0.028, 0.26), pageMat, 0.09, 0, 0);
      pR.rotation.z = -0.26;
      baseOffhandGroup.add(tomeGrp);
    } else if (wStyle === 'flask_lantern') {
      const flaskMat = makeGlowMat(0x4ade80, 0x16a34a, 1.35);
      place(baseWeaponGroup, geoOct(0.15, 1), flaskMat, 0, 0.04, 0.18);
      place(baseWeaponGroup, geoCyl(0.042, 0.058, 0.10, 6), bronzeMat, 0, 0.18, 0.18);
      place(baseOffhandGroup, geoBox(0.18, 0.25, 0.18), bronzeMat, 0, -0.06, 0.20);
      place(baseOffhandGroup, geoOct(0.095, 0), new THREE.MeshBasicMaterial({ color: 0x86efac }), 0, -0.06, 0.20);
    } else if (wStyle === 'root_staff') {
      const staff = place(baseWeaponGroup, geoCyl(0.034, 0.042, 1.38, 6), darkArmorMat, 0, 0.20, 0.30);
      staff.rotation.x = Math.PI * 0.32;
      const budMat = makeGlowMat(0xf97316, 0x65a30d, 1.15);
      place(baseWeaponGroup, geoOct(0.11, 1), budMat, 0, 0.56, 0.68);
      const wisp = place(baseOffhandGroup, geoOct(0.085, 0), budMat, 0, 0.08, 0.22);
      floatingParts.push({ mesh: wisp, axis: 'y', speed: 2.6 });
    } else if (wStyle === 'bear_claws' || wStyle === 'wolf_claws') {
      const isBear = wStyle === 'bear_claws';
      const clawMat = isBear
        ? makeGlowMat(0xe2e8f0, 0x86efac, 0.75)
        : makeGlowMat(0xd6d3d1, affix ? affix.color : 0xb45309, 0.42);
      [baseWeaponGroup, baseOffhandGroup].forEach((piv) => {
        if (isBear) place(piv, geoBox(0.14, 0.09, 0.22), darkArmorMat, 0, 0.02, 0.18);
        [-0.055, 0, 0.055].forEach((cx) => {
          const cl = place(piv, geoCone(0.030, isBear ? 0.24 : 0.30, 4), clawMat, cx, 0.02, isBear ? 0.34 : 0.26);
          cl.rotation.x = Math.PI * 0.48;
        });
      });
    } else if (wStyle === 'longbow') {
      const bow = place(baseOffhandGroup, rigGeo('bowArc', () => new THREE.TorusGeometry(0.34, 0.030, 6, 14, Math.PI)), darkArmorMat, 0, 0.10, 0.24);
      bow.rotation.z = Math.PI / 2;
      place(baseOffhandGroup, geoBox(0.016, 0.66, 0.016), trimMat, 0, 0.10, 0.20);
      const arrow = place(baseWeaponGroup, geoCyl(0.018, 0.018, 0.62, 5), makeGlowMat(0xfef08a, 0xf97316, 0.9), 0, 0.08, 0.30);
      arrow.rotation.x = Math.PI * 0.48;
    } else if (wStyle === 'bone_pike_bell') {
      const pikeHaft = place(baseWeaponGroup, geoCyl(0.025, 0.030, 0.96, 6), darkArmorMat, 0, 0.16, 0.34);
      pikeHaft.rotation.x = Math.PI * 0.42;
      place(baseWeaponGroup, geoTorus('pikeFerrule', 0.042, 0.012), trimMat, 0, 0.28, 0.72);
      const blade = place(baseWeaponGroup, geoCone(0.050, 0.50, 5), makeGlowMat(0xf8fafc, 0xa855f7, 0.7), 0, 0.36, 0.96);
      blade.rotation.x = Math.PI * 0.42;
      blade.scale.x *= 0.55;
      place(baseOffhandGroup, geoCyl(0.015, 0.015, 0.14, 6), darkArmorMat, 0, 0.13, 0.16);
      place(baseOffhandGroup, geoCone(0.11, 0.18, 8), trimMat, 0, 0.06, 0.16);
      place(baseOffhandGroup, geoSph(0.04, 6, 5), makeGlowMat(0xe9d5ff, 0xa855f7, 1.3), 0, -0.02, 0.16);
    } else if (wStyle === 'scrap_blade') {
      const shard = place(baseWeaponGroup, geoCone(0.068, 0.56, 4), makeGlowMat(0x94a3b8, 0xf97316, 0.65), 0, 0.08, 0.32);
      shard.rotation.x = Math.PI * 0.46;
      shard.scale.x *= 0.45;
      place(baseOffhandGroup, geoBox(0.22, 0.30, 0.05), darkArmorMat, -0.08, 0.04, 0.12);
    } else if (wStyle === 'cult_staff') {
      const staff = place(baseWeaponGroup, geoCyl(0.04, 0.048, 1.62, 6), darkArmorMat, 0, 0.24, 0.22);
      staff.rotation.x = 0.25;
      const orb = place(baseWeaponGroup, geoOct(0.15, 0), makeGlowMat(accent, affix ? affix.color : 0xa855f7, 1.35), 0, 1.04, 0.42);
      floatingParts.push({ mesh: orb, axis: 'y', speed: 2.8 });
    } else if (wStyle === 'butcher_cleaver') {
      const haft = place(baseWeaponGroup, geoCyl(0.038, 0.046, 0.85, 8), darkArmorMat, 0, 0.16, 0.32);
      haft.rotation.x = Math.PI * 0.42;
      const cleaver = place(baseWeaponGroup, geoBox(0.038, 0.44, 0.32), steelMat, 0, 0.34, 0.78);
      cleaver.rotation.x = Math.PI * 0.42;
      cleaver.castShadow = true;
      const cleaverEdge = place(baseWeaponGroup, geoBox(0.022, 0.46, 0.075), trimMat, 0, 0.21, 0.81);
      cleaverEdge.rotation.x = Math.PI * 0.42;
      const door = place(baseOffhandGroup, geoBox(0.10, 0.70, 0.44), darkArmorMat, -0.10, 0.08, 0.16);
      door.castShadow = true;
      place(baseOffhandGroup, geoBox(0.12, 0.08, 0.48), steelMat, -0.10, 0.22, 0.16);
      place(baseOffhandGroup, geoBox(0.12, 0.08, 0.48), steelMat, -0.10, -0.06, 0.16);
    } else if (wStyle === 'fire_brands') {
      const fMat = makeGlowMat(0xfdba74, 0xf97316, 1.5);
      const t1 = place(baseWeaponGroup, geoCone(0.10, 0.52, 5), fMat, 0, 0.04, 0.32);
      t1.rotation.x = Math.PI * 0.45;
      const t2 = place(baseOffhandGroup, geoCone(0.10, 0.52, 5), fMat, 0, 0.04, 0.32);
      t2.rotation.x = Math.PI * 0.45;
    } else if (wStyle === 'grave_shard') {
      const shard = place(baseWeaponGroup, geoCone(0.065, 0.52, 5), makeGlowMat(0x94a3b8, affix ? affix.color : 0x65a30d, 0.4), 0, 0.10, 0.36, 1, 1, 0.4);
      shard.rotation.x = Math.PI * 0.48;
      place(baseOffhandGroup, geoCone(0.055, 0.34, 4), skinMat, 0, 0.04, 0.24).rotation.x = Math.PI * 0.48;
    } else if (wStyle === 'blood_rapier') {
      const rMat = makeGlowMat(0xfda4af, 0xe11d48, 1.15);
      place(baseWeaponGroup, geoTorus('rapGuard', 0.11, 0.022), trimMat, 0, 0.04, 0.15);
      const rapier = place(baseWeaponGroup, geoCyl(0.018, 0.032, 1.18, 6), rMat, 0, 0.16, 0.68);
      rapier.rotation.x = Math.PI * 0.48;
      const orb = place(baseOffhandGroup, geoOct(0.11, 0), rMat, 0, 0.12, 0.22);
      floatingParts.push({ mesh: orb, axis: 'y', speed: 3.2 });
    } else if (wStyle === 'scimitar_dirk') {
      const scimMat = makeGlowMat(0xe2e8f0, affix ? affix.color : 0xfacc15, 0.6);
      const scim = place(baseWeaponGroup, rigGeo('scimArc2', () => new THREE.TorusGeometry(0.22, 0.030, 6, 12, Math.PI * 0.9)), scimMat, 0.04, 0.08, 0.30);
      scim.rotation.y = Math.PI * 0.38;
      scim.rotation.z = 0.32;
      place(baseOffhandGroup, geoCone(0.05, 0.38, 4), steelMat, 0, 0.02, 0.24).rotation.x = Math.PI * 0.48;
    } else if (wStyle === 'plague_cleaver') {
      const haft = place(baseWeaponGroup, geoCyl(0.048, 0.054, 1.55, 7), darkArmorMat, 0, 0.24, 0.48);
      haft.rotation.x = Math.PI * 0.42;
      const pBlade = place(baseWeaponGroup, geoBox(0.055, 0.58, 0.42), steelMat, 0, 0.42, 1.08);
      pBlade.rotation.x = Math.PI * 0.42;
      pBlade.castShadow = true;
      const pEdge = place(baseWeaponGroup, geoBox(0.032, 0.60, 0.11), makeGlowMat(0xa3e635, 0x65a30d, 1.2), 0, 0.25, 1.12);
      pEdge.rotation.x = Math.PI * 0.42;
    } else if (wStyle === 'brazier_maul' || wStyle === 'pillar_maul' || wStyle === 'grave_halberd_slab') {
      const haft = place(baseWeaponGroup, geoCyl(0.048, 0.054, 1.65, 7), darkArmorMat, 0, 0.25, 0.50);
      haft.rotation.x = Math.PI * 0.42;
      place(baseWeaponGroup, geoBox(0.54, 0.30, 0.30), trimMat, 0, 0.44, 1.12);
      const coreCol = (wStyle === 'grave_halberd_slab' ? 0xc084fc : 0xfdba74);
      const coreEm = (wStyle === 'grave_halberd_slab' ? 0x9333ea : 0xea580c);
      place(baseWeaponGroup, geoBox(0.58, 0.13, 0.16), makeGlowMat(coreCol, coreEm, 1.3), 0, 0.44, 1.12);
      if (wStyle === 'grave_halberd_slab') {
        const slab = place(baseOffhandGroup, geoBox(0.12, 0.86, 0.48), steelMat, -0.10, 0.12, 0.16);
        slab.castShadow = true;
        place(baseOffhandGroup, geoBox(0.14, 0.42, 0.08), makeGlowMat(0xe9d5ff, 0xa855f7, 1.3), -0.10, 0.14, 0.16);
      }
    } else if (wStyle === 'mantis_scythes') {
      const mMat = makeGlowMat(0xf5d0fe, 0xc026d3, 1.15);
      [baseWeaponGroup, baseOffhandGroup].forEach((piv) => {
        const sc = place(piv, geoCone(0.095, 0.92, 4), mMat, 0, 0.16, 0.54, 0.45, 1, 1);
        sc.rotation.x = Math.PI * 0.46;
      });
    } else if (wStyle === 'silk_scythe' || wStyle === 'void_scythe' || wStyle === 'spectral_scythe' || wStyle === 'champion_scythe_shield' || wStyle === 'greed_scythe_scales') {
      const haft = place(baseWeaponGroup, geoCyl(0.042, 0.048, 1.82, 7), darkArmorMat, 0, 0.25, 0.52);
      haft.rotation.x = Math.PI * 0.4;
      const bCol = archetype === 'boss_champion' ? 0x84cc16 : (archetype === 'tor_cobrador' ? 0xfacc15 : color);
      const scMat = makeGlowMat(0xe2e8f0, bCol, 1.1);
      place(baseWeaponGroup, geoCyl(0.052, 0.052, 0.12, 8), trimMat, 0, 0.54, 1.34).rotation.x = Math.PI * 0.4;
      const scSpine = place(baseWeaponGroup, geoBox(0.36, 0.085, 0.022), scMat, 0.17, 0.53, 1.34);
      scSpine.rotation.z = -0.15;
      scSpine.castShadow = true;
      const scTip = place(baseWeaponGroup, geoCone(0.054, 0.50, 4), scMat, 0.46, 0.43, 1.26, 1.0, 1.0, 0.24);
      scTip.rotation.z = Math.PI * 0.68;
      if (wStyle === 'champion_scythe_shield') {
        place(baseOffhandGroup, geoCyl(0.36, 0.32, 0.09, 7), trimMat, -0.12, 0.08, 0.14).rotation.z = Math.PI / 2;
      } else if (wStyle === 'greed_scythe_scales') {
        place(baseOffhandGroup, geoBox(0.50, 0.045, 0.045), trimMat, 0, 0.14, 0.26);
        for (let s = -1; s <= 1; s += 2) {
          place(baseOffhandGroup, geoCyl(0.008, 0.008, 0.18, 5), trimMat, s * 0.22, 0.05, 0.26);
          place(baseOffhandGroup, geoCone(0.085, 0.048, 8), trimMat, s * 0.22, -0.04, 0.26).rotation.x = Math.PI;
        }
      }
    } else if (wStyle === 'blood_claws' || wStyle === 'nightmare_claws') {
      const cMat = makeGlowMat(0xe2e8f0, wStyle === 'blood_claws' ? 0xf43f5e : 0x38bdf8, 1.15);
      [baseWeaponGroup, baseOffhandGroup].forEach((piv) => {
        place(piv, geoCone(0.075, 0.86, 4), cMat, 0, 0.14, 0.48).rotation.x = Math.PI * 0.45;
      });
    } else {
      // Procedural Stalker Weapons (variantSeed)
      const wepVar = Math.abs(variantSeed >> 2) % 3;
      const wEm = affix ? affix.color : 0x991b1b;
      if (wepVar === 1) {
        place(baseWeaponGroup, geoCyl(0.038, 0.044, 1.10, 6), darkArmorMat, 0, 0.18, 0.36).rotation.x = Math.PI * 0.4;
        const axeH = place(baseWeaponGroup, rigGeo('stalkerAxe', () => new THREE.TorusGeometry(0.14, 0.036, 6, 12, Math.PI)), makeGlowMat(0xe2e8f0, wEm, 0.45), 0, 0.32, 0.72);
        axeH.rotation.y = Math.PI / 2;
      } else if (wepVar === 2) {
        place(baseWeaponGroup, geoCyl(0.038, 0.044, 0.98, 6), darkArmorMat, 0, 0.16, 0.34).rotation.x = Math.PI * 0.4;
        place(baseWeaponGroup, geoSph(0.095, 10, 8), makeGlowMat(0x94a3b8, wEm, 0.45), 0, 0.28, 0.68);
        for (let fl = 0; fl < 5; fl++) {
          const a = (fl / 5) * Math.PI * 2;
          place(baseWeaponGroup, geoBox(0.11, 0.028, 0.032), steelMat, Math.cos(a) * 0.03, 0.28, 0.68).rotation.y = a;
        }
      } else {
        const sBladeMat = makeGlowMat(0xcbd5e1, wEm, 0.4);
        place(baseWeaponGroup, geoCyl(0.022, 0.024, 0.18, 6), darkArmorMat, 0, 0.02, 0.04).rotation.x = Math.PI * 0.44;
        place(baseWeaponGroup, geoBox(0.18, 0.024, 0.028), trimMat, 0, 0.08, 0.16).rotation.x = Math.PI * 0.44;
        place(baseWeaponGroup, geoBox(0.068, 0.62, 0.022), sBladeMat, 0, 0.14, 0.47).rotation.x = Math.PI * 0.44;
        place(baseWeaponGroup, geoCone(0.036, 0.16, 4), sBladeMat, 0, 0.215, 0.858, 1, 1, 0.35).rotation.x = Math.PI * 0.44;
      }
      place(baseOffhandGroup, geoCyl(0.25, 0.25, 0.07, 8), darkArmorMat, -0.10, 0.05, 0.10).rotation.z = Math.PI / 2;
    }

    // --- 7. GROUND AURA, SHADOW & RETURN ---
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

    const post = prof.posture;
    bodyPivot.rotation.x = post.x;
    bodyPivot.rotation.z = post.z;
    bodyPivot.scale.set(post.bx, post.by, post.bx);
    if (post.foot) {
      leftFoot.rotation.x = post.foot;
      rightFoot.rotation.x = post.foot;
    }
    if (post.hover) {
      bodyPivot.position.y = post.hover * scale;
    }

    const baseReach = (prof.reach || 1.05) * scale;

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
      swing: prof.swing || 'cleave',
      idlePose: prof.idlePose || 'default',
      animStyle: prof.animStyle || 'paladin',
      robeLegScale: legStyle === 'robe_hidden' ? 0.38 : 1.0,
      hoverBase: (post.hover || 0) * scale,
      rollPhase: 0,
      recoilX: 0,
      recoilZ: 0,
      recoilVX: 0,
      recoilVZ: 0,
      recoilY: 0,
      recoilVY: 0,
      flinchTimer: 0,
      shieldBraceTimer: 0,
      impactSquash: 0,
      prevRotY: null,
      turnRate: 0,
      hasBaseShield: (archetype === 'cenizero' || wStyle === 'warhammer_tower' || wStyle === 'warden_halberd_shield'),
      archetype,
      primaryColor: color,
      scale,
      baseWeaponReach: baseReach,
      weaponReach: baseReach,
      groundShadow: shadow,
      clothFolds,
      postureX: post.x,
      postureZ: post.z,
      footPitch: post.foot || 0,
      bulkX: post.bx,
      bulkY: post.by,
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
          ck.position.set(0, -0.58 * sc, 0.24 * sc);
          ck.scale.setScalar(sc);
          rig.equippedCloakGroup.add(ck);
        } else if (rig.equippedArmorGroup) {
          const ar = buildGearPiece(equipment.armor);
          ar.position.set(0, 1.08 * sc, 0.02 * sc);
          ar.scale.setScalar(0.76 * sc);
          rig.equippedArmorGroup.add(ar);
        }
      }
    } else if (rig.baseOffhandGroup) {
      rig.baseOffhandGroup.visible = true;
    }

    if (equipment.amulet && rig.equippedAmuletGroup) {
      const am = buildGearPiece(equipment.amulet);
      am.position.set(0, -0.26 * sc, -0.02 * sc);
      am.scale.setScalar(0.45 * sc);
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

  function triggerImpactRecoil(rig, worldKnockDir, rotY, strength = 1.0, opts = null) {
    if (!rig || !worldKnockDir) return;
    // Transform world knockback direction into entity local space (local +Z = facing)
    const r = rotY || 0;
    const sinY = Math.sin(r);
    const cosY = Math.cos(r);
    const localVz = worldKnockDir.x * sinY + worldKnockDir.z * cosY;
    const localVx = worldKnockDir.x * cosY - worldKnockDir.z * sinY;
    rig.recoilVX = (rig.recoilVX || 0) + localVz * strength * 8.2;
    rig.recoilVZ = (rig.recoilVZ || 0) - localVx * strength * 8.2;
    const sweepSide = (opts && opts.sweepSide) || 0;
    rig.recoilVY = (rig.recoilVY || 0) + (sweepSide * 5.2 - localVx * 3.4) * strength;
    rig.flinchTimer = Math.max(rig.flinchTimer || 0, Math.min(0.28, 0.14 * strength));
    if (opts && opts.blockedOrArmored) {
      rig.shieldBraceTimer = Math.max(rig.shieldBraceTimer || 0, 0.28);
    }
    if (opts && opts.blunt) {
      rig.impactSquash = Math.min(1.0, (rig.impactSquash || 0) + 0.65 * Math.min(1.5, strength));
    }
  }

  function triggerHitFlash(rig, duration) {
    if (!rig) return;
    rig.hitFlashTimer = Math.max(rig.hitFlashTimer || 0, duration || 0.12);
  }

  const ANIM_STYLE_PROFILES = {
    paladin: {
      // Paladin / Squire / Bandit: shield angled protective front-left, sword low & angled outward right
      rx: -0.16, ry: 0.36, rz: 0.32, wp: 0.34,
      lx: -0.52, ly: 0.38, lz: -0.20, opZ: 0,
      spreadZ: 0.085, crouchKnee: 0.12, pelvisDrop: 0.015,
      bobMul: 0.9, gaitMul: 0.96, hipSwayMul: 1.0, rSwingMul: 0.68, lSwingMul: 0.22
    },
    sentinel: {
      // Sentinel / City Guard / King's Remains: tower shield square front-left, polearm/warhammer upright on right
      rx: -0.54, ry: 0.12, rz: 0.22, wp: -0.42,
      lx: -0.58, ly: 0.46, lz: -0.12, opZ: 0,
      spreadZ: 0.11, crouchKnee: 0.14, pelvisDrop: 0.02,
      bobMul: 0.75, gaitMul: 0.86, hipSwayMul: 0.85, rSwingMul: 0.42, lSwingMul: 0.14, heavyStep: true
    },
    assassin: {
      // Assassin / Criminal: wide low crouched predator, twin daggers flared low & wide outward
      rx: 0.14, ry: 0.34, rz: 0.46, wp: 0.10,
      lx: 0.08, ly: -0.34, lz: -0.46, opZ: 0,
      spreadZ: 0.15, crouchKnee: 0.24, pelvisDrop: 0.055,
      bobMul: 0.46, gaitMul: 1.15, hipSwayMul: 0.9, rSwingMul: 0.75, lSwingMul: 0.75, strafeBankMul: 1.3
    },
    alchemist: {
      // Plague Doctor / Witch / Alchemist: glowing green flask (right hand) held high, lantern (left hand) extended swinging
      rx: -0.92, ry: 0.14, rz: 0.26, wp: -0.12,
      lx: -0.46, ly: -0.10, lz: -0.22, opZ: 0,
      spreadZ: 0.07, crouchKnee: 0.10, pelvisDrop: 0.01,
      bobMul: 0.75, gaitMul: 0.98, hipSwayMul: 0.95, rSwingMul: 0.18, lSwingMul: 0.52, pendulumOffhand: true, vialSwirl: true
    },
    loremaster: {
      // Lore Master / Arcanist / Wizard / Necromancer: tall vertical staff on right, open grimoire/focus cradled front-left
      rx: -0.54, ry: 0.14, rz: 0.24, wp: 0.06,
      lx: -0.84, ly: 0.20, lz: -0.22, opZ: 0,
      spreadZ: 0.06, crouchKnee: 0.08, pelvisDrop: 0.0,
      bobMul: 0.65, gaitMul: 0.92, hipSwayMul: 0.8, rSwingMul: 0.45, lSwingMul: 0.20
    },
    liturgical: {
      // Cultist (censer) / Inquisitor / Priestess: upright bone pike on right, swinging ritual bell/censer on left
      rx: -0.52, ry: 0.10, rz: 0.18, wp: -0.34,
      lx: -0.66, ly: -0.14, lz: -0.24, opZ: 0,
      spreadZ: 0.06, crouchKnee: 0.08, pelvisDrop: 0.0,
      bobMul: 0.62, gaitMul: 0.90, hipSwayMul: 0.78, rSwingMul: 0.38, lSwingMul: 0.28, pendulumOffhand: true
    },
    ranger: {
      // Ranger / Skeleton Archer: 3/4 bladed scout stance, bow canted across chest, arrow hand ready
      rx: -0.48, ry: -0.18, rz: 0.26, wp: 0.08,
      lx: -0.72, ly: 0.28, lz: -0.28, opZ: 0.38,
      spreadZ: 0.12, crouchKnee: 0.16, pelvisDrop: 0.03,
      bobMul: 0.72, gaitMul: 1.05, hipSwayMul: 0.9, rSwingMul: 0.58, lSwingMul: 0.28, torsoYawBias: 0.22
    },
    executioner: {
      // The Executioner: gritty wide-planted brawler, low-slung blade on right, buckler guard left
      rx: -0.12, ry: 0.22, rz: 0.28, wp: 0.28,
      lx: -0.38, ly: 0.16, lz: -0.22, opZ: 0,
      spreadZ: 0.11, crouchKnee: 0.15, pelvisDrop: 0.025,
      bobMul: 0.95, gaitMul: 0.96, hipSwayMul: 1.35, rSwingMul: 0.75, lSwingMul: 0.55
    },
    feral_beast: {
      // Bear (Druid) & Dire Wolf: wide roaring beast idle + bounding 4-limbed predator gallop when charging forward
      rx: -0.46, ry: 0.20, rz: 0.44, wp: 0.0,
      lx: -0.46, ly: -0.20, lz: -0.44, opZ: 0,
      spreadZ: 0.15, crouchKnee: 0.24, pelvisDrop: 0.045,
      bobMul: 1.15, gaitMul: 1.08, hipSwayMul: 1.15, rSwingMul: 0.95, lSwingMul: 0.95, feralGallop: true
    },
    troll_hulk: {
      // The Troll / Liege of Pestilence / Barbarian / Orc Berserker: bow-legged wide arms, heavy side-to-side lumber
      rx: -0.22, ry: 0.18, rz: 0.38, wp: 0.24,
      lx: -0.28, ly: -0.14, lz: -0.36, opZ: 0,
      spreadZ: 0.16, crouchKnee: 0.20, pelvisDrop: 0.04,
      bobMul: 1.25, gaitMul: 0.82, hipSwayMul: 1.85, rSwingMul: 0.82, lSwingMul: 0.78, heavyStep: true
    },
    ghoul_undead: {
      // The Ghoul: crooked neck, splayed dangling claws, uneven asymmetric limping shamble
      rx: -0.58, ry: 0.16, rz: 0.34, wp: 0.12,
      lx: -0.46, ly: -0.16, lz: -0.36, opZ: 0,
      spreadZ: 0.11, crouchKnee: 0.20, pelvisDrop: 0.04,
      bobMul: 1.1, gaitMul: 0.92, hipSwayMul: 1.55, rSwingMul: 0.55, lSwingMul: 0.65, headTiltZ: 0.18, limpGait: true
    },
    spectral_hover: {
      // The Lich's Remains / The Avatar / Lady of Nightmares: levitating glide, wide symmetrical outspread arms
      rx: -0.36, ry: 0.28, rz: 0.48, wp: -0.18,
      lx: -0.36, ly: -0.28, lz: -0.48, opZ: 0,
      spreadZ: 0.06, crouchKnee: 0.18, pelvisDrop: 0.0,
      bobMul: 0.35, gaitMul: 0.85, hipSwayMul: 0.6, rSwingMul: 0.22, lSwingMul: 0.22, levitate: true, hoverMin: 0.16
    },
    noble_lord: {
      // Lord of Greed / Spider Queen / Vampire: tall aristocratic menace, open theatrical clawed/rapier presentation
      rx: -0.32, ry: 0.26, rz: 0.38, wp: 0.16,
      lx: -0.32, ly: -0.26, lz: -0.38, opZ: 0,
      spreadZ: 0.09, crouchKnee: 0.10, pelvisDrop: 0.0,
      bobMul: 0.58, gaitMul: 0.96, hipSwayMul: 0.85, rSwingMul: 0.58, lSwingMul: 0.48
    }
  };

  function updateEntityAnimation(rig, speedMag, dt, state) {
    if (!rig) return;
    if (rig.groundShadow) {
      const h = Math.max(0, rig.root.position.y);
      rig.groundShadow.position.y = -h + 0.03;
      const s = Math.max(0.42, 1 - h * 0.32);
      rig.groundShadow.scale.set(s, s, 1);
      rig.groundShadow.material.opacity = 0.16 + 0.26 * s;
    }

    function easeTo(cur, target, rate) {
      return cur + (target - cur) * (1 - Math.exp(-rate * Math.max(0.001, dt)));
    }
    function easeRot(obj, axis, target, rate) {
      if (!obj) return;
      obj.rotation[axis] = easeTo(obj.rotation[axis], target, rate);
    }

    const style = ANIM_STYLE_PROFILES[rig.animStyle] || ANIM_STYLE_PROFILES.paladin;

    const rotY = (state && state.rotY !== undefined) ? state.rotY : (rig.root ? rig.root.rotation.y : 0);
    if (rig.prevRotY === null || rig.prevRotY === undefined) rig.prevRotY = rotY;
    let rotDiff = ((rotY - rig.prevRotY + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (rotDiff < -Math.PI) rotDiff += Math.PI * 2;
    rig.prevRotY = rotY;
    rig.turnRate = easeTo(rig.turnRate || 0, rotDiff / Math.max(0.004, dt), 12);

    const hasVel = !!(state && (state.velX !== undefined || state.velZ !== undefined));
    const sinY = Math.sin(rotY);
    const cosY = Math.cos(rotY);
    const localVz = hasVel ? ((state.velX || 0) * sinY + (state.velZ || 0) * cosY) : speedMag;
    const localVx = hasVel ? ((state.velX || 0) * cosY - (state.velZ || 0) * sinY) : 0;

    const isMoving = speedMag > 0.24;
    const fwdNorm = isMoving ? Math.max(-1, Math.min(1, localVz / Math.max(0.001, speedMag))) : 0;
    const strafeNorm = isMoving ? Math.max(-1, Math.min(1, localVx / Math.max(0.001, speedMag))) : 0;
    const backBlend = isMoving ? Math.max(0, -fwdNorm) : 0;
    const knockSpeed = (state && state.knockSpeed) || 0;

    const stepLen = isMoving ? Math.min(1.02, 0.48 + speedMag * 0.09) * (1 - 0.16 * backBlend) : 0.2;
    const legAmp = isMoving ? Math.min(0.78, Math.asin(Math.min(0.9, stepLen / 1.68))) * (1 - 0.14 * backBlend) : 0.045;
    const baseGait = isMoving ? Math.min(17.5, Math.max(4.4, (speedMag * Math.PI) / Math.max(0.36, stepLen))) : 1.15;
    const gait = baseGait * (isMoving ? (style.gaitMul || 1.0) : 1.0);
    const phaseDir = (isMoving && fwdNorm < -0.18) ? -1 : 1;
    const gaitMul = isMoving ? (1 + backBlend * 0.14) : 1;
    const limpMod = (style.limpGait && isMoving) ? (1 + 0.38 * Math.sin(rig.walkPhase)) : 1.0;
    rig.walkPhase += dt * gait * phaseDir * gaitMul * limpMod;

    // Spring-damper physical recoil update (pitch X, roll Z, yaw Y)
    const kSpring = 135;
    const kDamp = 14;
    rig.recoilVX += (-kSpring * (rig.recoilX || 0) - kDamp * (rig.recoilVX || 0)) * dt;
    rig.recoilVZ += (-kSpring * (rig.recoilZ || 0) - kDamp * (rig.recoilVZ || 0)) * dt;
    rig.recoilVY = (rig.recoilVY || 0) + (-kSpring * (rig.recoilY || 0) - kDamp * (rig.recoilVY || 0)) * dt;
    rig.recoilX = Math.max(-0.55, Math.min(0.55, (rig.recoilX || 0) + rig.recoilVX * dt));
    rig.recoilZ = Math.max(-0.55, Math.min(0.55, (rig.recoilZ || 0) + rig.recoilVZ * dt));
    rig.recoilY = Math.max(-0.5, Math.min(0.5, (rig.recoilY || 0) + rig.recoilVY * dt));

    rig.flinchTimer = Math.max(0, (rig.flinchTimer || 0) - dt);
    rig.shieldBraceTimer = Math.max(0, (rig.shieldBraceTimer || 0) - dt);
    rig.impactSquash = Math.max(0, (rig.impactSquash || 0) - dt * 5.8);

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
        const idlePulse = isMoving ? 1.0 : (1 + Math.sin(rig.walkPhase * 1.8) * 0.025);
        rig.bodyPivot.scale.set(idlePulse, idlePulse, idlePulse);
        rig.bodyPivot.position.y = (isMoving ? Math.abs(s) * 0.09 : Math.sin(rig.walkPhase) * 0.03) + lunge * 0.12 - rig.impactSquash * 0.06;
        rig.bodyPivot.position.z = lunge * 0.32;
        rig.bodyPivot.rotation.x = easeTo(rig.bodyPivot.rotation.x, (isMoving ? fwdNorm * 0.18 : 0) + rig.recoilX * 0.6 + lunge * 0.25, 10);
        rig.bodyPivot.rotation.z = easeTo(rig.bodyPivot.rotation.z, (isMoving ? -strafeNorm * 0.16 : 0) + rig.recoilZ * 0.6, 10);
        rig.bodyPivot.rotation.y = easeTo(rig.bodyPivot.rotation.y, (rig.recoilY || 0) * 0.5 - (isMoving ? strafeNorm * 0.18 : 0), 10);
      }
      const rowY = isMoving ? s * (0.26 + Math.abs(strafeNorm) * 0.08) : Math.sin(rig.walkPhase * 0.8) * 0.04;
      const liftL = isMoving ? -Math.max(0, -c * phaseDir) * 0.26 : 0;
      const liftR = isMoving ? Math.max(0, c * phaseDir) * 0.26 : 0;
      if (rig.leftLeg) {
        rig.leftLeg.rotation.y = rowY;
        rig.leftLeg.rotation.z = liftL;
      }
      if (rig.rightLeg) {
        rig.rightLeg.rotation.y = rowY;
        rig.rightLeg.rotation.z = liftR;
      }
      return;
    }

    // Walk / Idle / Airborne / Directional Dodge-Roll / Reference Style Gaits
    const air = !!(state && state.airborne);
    const isDash = !!(state && state.dashing);
    const landSq = (state && state.landSquash) ? Math.max(0, Math.min(1, state.landSquash)) : 0;
    const isSwinging = rig.attackAnim > 0 || (state && state.windupProgress > 0);
    const poseRate = isSwinging ? 14 : (isMoving ? 9.5 : 5);
    const kneeSoft = (v) => {
      const x = Math.max(0, v);
      return x * x * (3 - 2 * x);
    };

    const speedRatio = Math.min(1.15, speedMag / 5.2);
    const gallopBlend = (style.feralGallop && isMoving && fwdNorm > 0.15)
      ? Math.min(1, (fwdNorm - 0.15) / 0.65) * speedRatio
      : 0;

    const hasDashVec = !!(state && (state.dashDirX !== undefined || state.dashDirZ !== undefined));
    const dashLX = isDash ? (hasDashVec ? ((state.dashDirX || 0) * cosY - (state.dashDirZ || 0) * sinY) : strafeNorm) : 0;
    const dashLZ = isDash ? (hasDashVec ? ((state.dashDirX || 0) * sinY + (state.dashDirZ || 0) * cosY) : (fwdNorm || 1)) : 1;

    const baseSpread = (style.spreadZ || 0.06) + (isMoving ? backBlend * 0.06 : 0) + Math.min(0.08, knockSpeed * 0.015);

    if (isDash && !rig.dying) {
      rig.rollPhase = (rig.rollPhase || 0) + dt * 9.5;
      easeRot(rig.leftLeg, 'x', -1.05, 12);
      easeRot(rig.rightLeg, 'x', -0.95, 12);
      easeRot(rig.leftLeg, 'z', 0, 12);
      easeRot(rig.rightLeg, 'z', 0, 12);
      easeRot(rig.leftKnee, 'x', 1.45, 12);
      easeRot(rig.rightKnee, 'x', 1.45, 12);
    } else if (air) {
      rig.rollPhase = 0;
      easeRot(rig.leftLeg, 'x', -0.48 + backBlend * 0.25, 8);
      easeRot(rig.rightLeg, 'x', 0.22 + backBlend * 0.25, 8);
      easeRot(rig.leftLeg, 'z', -baseSpread * 0.5 - strafeNorm * 0.12, 8);
      easeRot(rig.rightLeg, 'z', baseSpread * 0.5 - strafeNorm * 0.12, 8);
      easeRot(rig.leftKnee, 'x', 0.72, 8);
      easeRot(rig.rightKnee, 'x', 0.38, 8);
    } else if (style.levitate) {
      rig.rollPhase = 0;
      const legBase = rig.robeLegScale || 1.0;
      const trailX = isMoving ? (fwdNorm * 0.26) : 0;
      const floatWave = Math.sin(rig.walkPhase * 0.9) * 0.06;
      easeRot(rig.leftLeg, 'x', (trailX + floatWave) * legBase, 6);
      easeRot(rig.rightLeg, 'x', (trailX - floatWave + 0.06) * legBase, 6);
      easeRot(rig.leftLeg, 'z', -baseSpread - strafeNorm * 0.16, 6);
      easeRot(rig.rightLeg, 'z', baseSpread - strafeNorm * 0.16, 6);
      easeRot(rig.leftKnee, 'x', (style.crouchKnee || 0.22) + Math.max(0, fwdNorm) * 0.16, 6);
      easeRot(rig.rightKnee, 'x', (style.crouchKnee || 0.22) + 0.12 + Math.max(0, fwdNorm) * 0.14, 6);
    } else if (style.feralGallop && isMoving && fwdNorm > 0.18) {
      rig.rollPhase = 0;
      const gallopL = Math.sin(rig.walkPhase) * legAmp * 1.15;
      const gallopR = Math.sin(rig.walkPhase - 0.55) * legAmp * 1.15;
      easeRot(rig.leftLeg, 'x', gallopL, poseRate);
      easeRot(rig.rightLeg, 'x', gallopR, poseRate);
      easeRot(rig.leftLeg, 'z', -baseSpread, poseRate);
      easeRot(rig.rightLeg, 'z', baseSpread, poseRate);
      easeRot(rig.leftKnee, 'x', 0.26 + kneeSoft(Math.max(0, -c)) * 0.95, poseRate);
      easeRot(rig.rightKnee, 'x', 0.26 + kneeSoft(Math.max(0, -Math.cos(rig.walkPhase - 0.55))) * 0.95, poseRate);
    } else {
      rig.rollPhase = 0;
      const legBase = rig.robeLegScale || 1.0;
      const legScale = legBase * (1 - 0.22 * backBlend);
      const limpL = style.limpGait ? 1.16 : 1.0;
      const limpR = style.limpGait ? 0.58 : 1.0;
      const swingL = phaseDir > 0 ? Math.max(0, -c) : Math.max(0, c);
      const swingR = phaseDir > 0 ? Math.max(0, c) : Math.max(0, -c);
      const crouchBase = (style.crouchKnee || 0.12) + backBlend * 0.22 + Math.min(0.28, knockSpeed * 0.045);

      easeRot(rig.leftLeg, 'x', (s * legAmp * limpL + backBlend * 0.10) * legScale, poseRate);
      easeRot(rig.rightLeg, 'x', (-s * legAmp * limpR + backBlend * 0.10) * legScale, poseRate);

      const latStep = isMoving ? strafeNorm * Math.min(0.34, 0.15 + speedMag * 0.035) : 0;
      const limpSpreadR = style.limpGait ? 0.06 : 0;
      const lzTarget = isMoving ? Math.min(0.18, -baseSpread + c * latStep * 0.85 - Math.max(0, -strafeNorm) * 0.14) : -baseSpread;
      const rzTarget = isMoving ? Math.max(-0.18, baseSpread + limpSpreadR + c * latStep * 0.85 + Math.max(0, strafeNorm) * 0.14) : (baseSpread + limpSpreadR);
      easeRot(rig.leftLeg, 'z', lzTarget, poseRate);
      easeRot(rig.rightLeg, 'z', rzTarget, poseRate);

      const idleKnee = (style.crouchKnee || 0.08) + Math.sin(rig.walkPhase * 0.5) * 0.03 + Math.min(0.28, knockSpeed * 0.048);
      easeRot(rig.leftKnee, 'x', isMoving ? (crouchBase + kneeSoft(swingL) * (0.98 - backBlend * 0.18)) * legBase : idleKnee * legBase, poseRate);
      easeRot(rig.rightKnee, 'x', isMoving ? (crouchBase + kneeSoft(swingR) * (0.98 - backBlend * 0.18)) * legBase : idleKnee * legBase, poseRate);
    }

    // 3-Segment Directional Cape Wave (streams behind on sprint, flattens on retreat, whips laterally on strafe & turn)
    if (rig.capePivot) {
      const swingBoost = rig.attackAnim > 0 ? Math.sin(rig.attackAnim * Math.PI) * 0.42 : 0;
      const t = rig.walkPhase * 1.4;
      const capeFwdTrail = isMoving
        ? (fwdNorm >= 0 ? (0.20 + fwdNorm * 0.18 + Math.abs(s) * 0.08) : Math.max(0.01, 0.08 + fwdNorm * 0.06))
        : (0.06 + Math.sin(t) * 0.025);
      const targetCapeX = isDash ? (dashLZ < -0.25 ? -0.15 : 0.72) : (air ? 0.4 : (capeFwdTrail + swingBoost * 0.45));
      const targetCapeZ = isDash ? (-dashLX * 0.28) : (-(isMoving ? strafeNorm * 0.24 : 0) - Math.max(-0.22, Math.min(0.22, (rig.turnRate || 0) * 0.028)));
      rig.capePivot.rotation.x += (targetCapeX - rig.capePivot.rotation.x) * Math.min(1, dt * 8.5);
      rig.capePivot.rotation.z += (targetCapeZ - rig.capePivot.rotation.z) * Math.min(1, dt * 8.5);
      if (rig.capeMidPivot) {
        const midX = targetCapeX * 0.62;
        rig.capeMidPivot.rotation.x += (midX - rig.capeMidPivot.rotation.x) * Math.min(1, dt * 8);
        rig.capeMidPivot.rotation.z += (targetCapeZ * 0.75 - rig.capeMidPivot.rotation.z) * Math.min(1, dt * 8);
      }
      if (rig.capeLowPivot) {
        const lowX = targetCapeX * 0.4;
        rig.capeLowPivot.rotation.x += (lowX - rig.capeLowPivot.rotation.x) * Math.min(1, dt * 8);
      }
    }

    // Body bob, directional dodge-roll, directional lean, hip twist, landing/impact squash & recoil
    const hipSway = (isMoving ? s * Math.min(0.075, speedMag * 0.011) : Math.sin(rig.walkPhase * 0.45) * 0.025) * (style.hipSwayMul || 1.0)
      + (style.limpGait && isMoving ? Math.max(0, s) * 0.09 : 0);
    let walkTwistY = 0;
    let torsoYawBias = 0;
    if (isDash && !rig.dying) {
      const rollSpin = Math.min(Math.PI * 2, rig.rollPhase * 1.18);
      if (Math.abs(dashLX) > 0.68) {
        rig.bodyPivot.rotation.z = -Math.sign(dashLX) * rollSpin;
        rig.bodyPivot.rotation.x = 0.16;
      } else if (dashLZ < -0.25) {
        rig.bodyPivot.rotation.x = -rollSpin;
        rig.bodyPivot.rotation.z = 0;
      } else {
        rig.bodyPivot.rotation.x = rollSpin;
        rig.bodyPivot.rotation.z = 0;
      }
      rig.bodyPivot.position.y = -0.34 + Math.sin(Math.min(Math.PI, rig.rollPhase * 0.55)) * 0.24;
      rig.bodyPivot.scale.set(1.06 * (rig.bulkX || 1), 0.84 * (rig.bulkY || 1), 1.06 * (rig.bulkX || 1));
    } else {
      const breathe = Math.sin(rig.walkPhase * (isMoving ? 2 : 0.85)) * (isMoving ? 0.012 : 0.018);
      const dirLeanX = isMoving ? (fwdNorm >= 0 ? (fwdNorm * 0.21 * speedRatio + gallopBlend * 0.24) : fwdNorm * 0.19 * speedRatio) : 0;
      const turnBankZ = Math.max(-0.10, Math.min(0.10, -(rig.turnRate || 0) * 0.016 * (isMoving ? 1 : 0.35)));
      const dirBankZ = (isMoving ? -strafeNorm * 0.095 * speedRatio * (style.strafeBankMul || 1.0) : 0) + turnBankZ;
      walkTwistY = (isMoving && !isSwinging) ? (strafeNorm * (fwdNorm >= -0.15 ? 0.34 : -0.24)) : 0;
      torsoYawBias = !isSwinging ? ((style.torsoYawBias || 0) * (1 - 0.5 * backBlend)) : 0;

      const rawPostX = rig.postureX || 0;
      const effPostX = rawPostX > 0 ? rawPostX * (1 - 0.78 * backBlend) : rawPostX;
      const targetLean = dirLeanX + (rig.recoilX || 0) + effPostX;
      easeRot(rig.bodyPivot, 'x', targetLean, 9);
      easeRot(rig.bodyPivot, 'z', dirBankZ + (rig.recoilZ || 0) + hipSway + (rig.postureZ || 0), 8);
      if (!isSwinging) {
        rig.bodyPivot.rotation.y = easeTo(rig.bodyPivot.rotation.y, walkTwistY + torsoYawBias + (rig.recoilY || 0), 8);
      }

      const bx = rig.bulkX || 1;
      const by = rig.bulkY || 1;
      const totSquash = Math.min(1, landSq + (rig.impactSquash || 0) * 0.75);
      const crouchDrop = backBlend * 0.065 * speedRatio + Math.min(0.05, knockSpeed * 0.008);
      rig.bodyPivot.scale.set((1 + totSquash * 0.09) * bx, ((1 - totSquash * 0.11) + breathe) * by, (1 + totSquash * 0.09) * bx);
      const effHoverBase = Math.max(rig.hoverBase || 0, style.hoverMin || 0);
      const hover = effHoverBase ? (effHoverBase + Math.sin(rig.walkPhase * 1.15) * 0.06) : 0;
      const rawBob = (style.feralGallop && gallopBlend > 0.1)
        ? Math.max(0, s) * 0.085 * gallopBlend
        : (style.heavyStep
          ? (1 - Math.pow(Math.abs(c), 1.5)) * 0.048
          : Math.abs(Math.sin(rig.walkPhase * 2)) * Math.min(0.045, speedMag * 0.008));
      const bob = (isMoving && !air ? rawBob * (style.bobMul || 1.0) : breathe * (style.feralGallop ? 2.0 : 1.0))
        - totSquash * 0.06 - crouchDrop - (style.pelvisDrop || 0) - gallopBlend * 0.07 + hover;
      rig.bodyPivot.position.y = easeTo(rig.bodyPivot.position.y, bob, 9);
    }
    if (rig.head && !(rig.dying > 0)) {
      easeRot(rig.head, 'x', (rig.recoilX || 0) * 0.6 - (isMoving ? fwdNorm * 0.07 : 0) + backBlend * 0.08 - gallopBlend * 0.26, 8);
      easeRot(rig.head, 'z', (style.headTiltZ || 0) - hipSway * 0.55 - (rig.turnRate || 0) * 0.015, 7);
      easeRot(rig.head, 'y', -(walkTwistY + torsoYawBias) * 0.90 + (rig.recoilY || 0) * 0.45, 9);
    }

    // Arm swing + multi-phase biomechanical attack / windup / shield brace / flinch override
    let thrustStraighten = false;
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
      } else if (k === 'staff' || k === 'fan' || k === 'throw') {
        rig.bodyPivot.rotation.z = Math.sin(p * Math.PI) * 0.45;
        rig.bodyPivot.rotation.x = ease * 1.1;
        rig.bodyPivot.position.y = -0.4 * ease;
        rig.weaponPivot.rotation.z = ease * 1.1;
      } else if (k === 'dagger' || k === 'thrust') {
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
      const twistScale = isMoving ? 0.78 : 1.0;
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
        rig.bodyPivot.rotation.y = 0.32 * twistScale;
      } else if (kind === 'hammer') {
        rig.rightArm.rotation.x = -1.65 + strike * 2.25;
        rig.weaponPivot.rotation.x = Math.max(0, strike) * 0.45;
        rig.leftArm.rotation.x = -0.6 + Math.max(0, strike) * 0.8;
        easeRot(rig.bodyPivot, 'x', Math.max(0, strike) * 0.26, 12);
        rig.bodyPivot.rotation.y = flip * (-0.28 + Math.max(0, strike) * 0.56) * twistScale;
      } else if (kind === 'staff') {
        const fwd = Math.max(0, strike);
        rig.rightArm.rotation.x = -0.45 - strike * 1.15;
        rig.rightArm.rotation.z = strike * 0.35;
        rig.weaponPivot.rotation.x = strike * 0.5;
        rig.leftArm.rotation.x = -0.65 - fwd * 0.55;
        rig.leftArm.rotation.y = 0.15;
        easeRot(rig.bodyPivot, 'x', fwd * 0.14, 12);
        rig.bodyPivot.rotation.y = 0.28 * fwd * twistScale;
      } else if (kind === 'thrust') {
        const fwd = Math.max(0, strike);
        thrustStraighten = fwd > 0.25;
        rig.rightArm.rotation.x = -0.55 - strike * 0.85;
        rig.rightArm.rotation.y = -0.08 * fwd;
        rig.rightArm.rotation.z = 0.14;
        rig.weaponPivot.rotation.x = 0.22 + fwd * 0.36;
        rig.leftArm.rotation.x = -0.45 + fwd * 0.35;
        rig.leftArm.rotation.z = -0.28 - fwd * 0.24;
        easeRot(rig.bodyPivot, 'x', fwd * 0.22, 14);
        rig.bodyPivot.rotation.y = (0.34 * fwd - 0.14) * twistScale;
      } else if (kind === 'throw') {
        const fwd = Math.max(0, strike);
        rig.rightArm.rotation.x = -1.25 + strike * 0.95;
        rig.rightArm.rotation.y = 0.22 - fwd * 0.48;
        rig.leftArm.rotation.x = -0.58 + fwd * 0.25;
        easeRot(rig.bodyPivot, 'x', fwd * 0.18, 12);
        rig.bodyPivot.rotation.y = (-0.24 + fwd * 0.52) * twistScale;
      } else if (kind === 'dagger') {
        const fwd = Math.max(0, strike);
        if (flip > 0) {
          rig.rightArm.rotation.x = -0.4 - strike * 1.25;
          rig.rightArm.rotation.y = 0.55 - fwd * 1.35;
          rig.leftArm.rotation.x = -0.20 + fwd * 0.55;
          rig.leftArm.rotation.z = -0.35 - fwd * 0.18;
        } else {
          rig.leftArm.rotation.x = -0.4 - strike * 1.25;
          rig.leftArm.rotation.y = -0.55 + fwd * 1.35;
          rig.rightArm.rotation.x = -0.20 + fwd * 0.55;
          rig.rightArm.rotation.z = 0.35 + fwd * 0.18;
        }
        easeRot(rig.bodyPivot, 'x', fwd * 0.14, 12);
        rig.bodyPivot.rotation.y = flip * (-0.3 + fwd * 0.72) * twistScale;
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
        // Horizontal cleave alternating forehand & backhand (sweeps offhand shield clear)
        const fwd = Math.max(0, strike);
        rig.rightArm.rotation.x = -0.75 - Math.abs(strike) * 0.45;
        rig.rightArm.rotation.y = flip * (-0.95 + fwd * 2.05);
        rig.weaponPivot.rotation.x = 0.25 + fwd * 0.45;
        rig.leftArm.rotation.x = -0.45 + fwd * 0.25;
        rig.leftArm.rotation.y = 0.25 - fwd * 0.55;
        easeRot(rig.bodyPivot, 'x', fwd * 0.14, 12);
        rig.bodyPivot.rotation.y = flip * (-0.42 + fwd * 0.88) * twistScale;
      }
    } else {
      rig._useOffhandSwing = false;
      const armAmp = air ? -0.4 : (-s * legAmp * 0.85 * (1 - 0.52 * backBlend));
      const guardLift = -0.26 * backBlend;
      const flinchKick = rig.flinchTimer > 0 ? (rig.flinchTimer / 0.22) : 0;
      const flinchLift = -0.22 * flinchKick;

      const pyreShake = rig.archetype === 'pyre' ? Math.sin(rig.walkPhase * 5.5) * 0.06 : 0;
      const vialOsc = style.vialSwirl ? Math.sin(rig.walkPhase * 1.7) * 0.06 : 0;
      const pend = style.pendulumOffhand ? Math.sin(rig.walkPhase * (isMoving ? 1.0 : 1.5)) * (isMoving ? 0.24 : 0.14) : 0;

      if (style.feralGallop && gallopBlend > 0.15) {
        const foreReach = Math.sin(rig.walkPhase + 1.35) * 0.58 * gallopBlend;
        easeRot(rig.rightArm, 'x', style.rx * (1 - gallopBlend) + (-0.72 + foreReach) * gallopBlend + flinchLift, poseRate);
        easeRot(rig.leftArm, 'x', style.lx * (1 - gallopBlend) + (-0.72 + foreReach * 0.92) * gallopBlend + flinchLift, poseRate);
        easeRot(rig.rightArm, 'y', style.ry * (1 - gallopBlend), poseRate);
        easeRot(rig.leftArm, 'y', style.ly * (1 - gallopBlend), poseRate);
        easeRot(rig.rightArm, 'z', style.rz * (1 - 0.45 * gallopBlend) + flinchKick * 0.18, poseRate);
        easeRot(rig.leftArm, 'z', style.lz * (1 - 0.45 * gallopBlend) - flinchKick * 0.18, poseRate);
        easeRot(rig.weaponPivot, 'x', style.wp || 0, poseRate);
        easeRot(rig.weaponPivot, 'z', 0, poseRate);
      } else {
        const rCarry = 1 - 0.28 * (style.rSwingMul !== undefined ? style.rSwingMul : 0.6) * (isMoving ? 1 : 0);
        const lCarry = 1 - 0.28 * (style.lSwingMul !== undefined ? style.lSwingMul : 0.5) * (isMoving ? 1 : 0);
        const rSw = style.rSwingMul !== undefined ? style.rSwingMul : 0.85;
        const lSw = style.lSwingMul !== undefined ? style.lSwingMul : 0.85;

        easeRot(rig.rightArm, 'x', style.rx * rCarry + armAmp * rSw + guardLift + flinchLift + vialOsc + pyreShake, poseRate);
        easeRot(rig.rightArm, 'y', style.ry * rCarry - backBlend * 0.16, poseRate);
        easeRot(rig.rightArm, 'z', (isMoving ? -s * 0.05 * rSw : 0) + style.rz + flinchKick * 0.18, poseRate);
        easeRot(rig.weaponPivot, 'x', (style.wp || 0) * rCarry, poseRate);
        easeRot(rig.weaponPivot, 'z', 0, poseRate);

        const hasShield = !!(rig.hasBaseShield || (rig.equippedOffhandGroup && rig.equippedOffhandGroup.children.length > 0));
        if (rig.shieldBraceTimer > 0 && hasShield) {
          easeRot(rig.leftArm, 'x', -0.82, 16);
          easeRot(rig.leftArm, 'y', 0.56, 16);
          easeRot(rig.leftArm, 'z', -0.12, 16);
        } else {
          easeRot(rig.leftArm, 'x', style.lx * lCarry - armAmp * lSw + guardLift * 1.2 + flinchLift - pyreShake, poseRate);
          easeRot(rig.leftArm, 'y', style.ly * lCarry + backBlend * 0.20, poseRate);
          easeRot(rig.leftArm, 'z', (isMoving ? s * 0.05 * lSw : 0) + style.lz + pend - flinchKick * 0.18, poseRate);
        }
      }
      if (rig.offhandPivot) {
        easeRot(rig.offhandPivot, 'z', (style.opZ || 0) + (style.pendulumOffhand ? pend * 0.85 : 0), poseRate);
      }
    }
    if (rig.leftElbow) {
      const bend = (ax) => Math.min(1.2, 0.32 + Math.max(0, -ax) * 0.28 + Math.max(0, ax) * 0.65);
      easeRot(rig.leftElbow, 'x', bend(rig.leftArm.rotation.x), poseRate);
      easeRot(rig.rightElbow, 'x', thrustStraighten ? 0.12 : bend(rig.rightArm.rotation.x), poseRate);
    }
    if (rig.leftFoot && !(isDash && !rig.dying) && rig.leftKnee && rig.rightKnee) {
      const pitch = rig.footPitch || 0;
      const bkToe = isMoving ? backBlend * 0.16 : 0;
      easeRot(rig.leftFoot, 'x', -rig.leftKnee.rotation.x * 0.55 - rig.leftLeg.rotation.x * 0.22 + pitch - bkToe, 10);
      easeRot(rig.rightFoot, 'x', -rig.rightKnee.rotation.x * 0.55 - rig.rightLeg.rotation.x * 0.22 + pitch - bkToe, 10);
    }
    if (rig.clothFolds && rig.clothFolds.length && !(rig.dying > 0)) {
      const sway = (isMoving ? s * 0.14 : Math.sin(rig.walkPhase * 1.2) * 0.035) + (rig.attackAnim > 0 ? Math.sin(rig.attackAnim * Math.PI) * 0.16 : 0);
      const foldBias = 0.16 - backBlend * 0.18;
      for (let i = 0; i < rig.clothFolds.length; i++) {
        const fold = rig.clothFolds[i];
        const sign = (i % 2 === 0) ? 1 : -1;
        fold.rotation.x = foldBias + sway * sign;
        fold.rotation.z = (fold.userData.baseZ || 0) + sway * 0.35 - strafeNorm * 0.08;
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

  function spawnHitSpark(pos, color, scale = 1.0) {
    if (!vfxGroup || !pos) return;
    const tex = getGlowSpriteTexture();
    const mat = new THREE.SpriteMaterial({
      map: tex,
      color: color || 0xfde68a,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const py = (pos.y || 0) > 0.25 ? pos.y : ((pos.y || 0) + 1.0);
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(pos.x, py, pos.z);
    sprite.scale.set(0.82 * scale, 0.82 * scale, 1);
    vfxGroup.add(sprite);
    transientMeshes.push({
      mesh: sprite,
      life: 0.16,
      maxLife: 0.16,
      onUpdate: (t, prog) => {
        const k = (1 + prog * 1.55) * scale;
        sprite.scale.set(0.82 * k, 0.82 * k, 1);
        mat.opacity = 1 - prog;
      }
    });
  }

  function spawnWallSlamVFX(pos, normalDir, intensity = 1.0) {
    if (!vfxGroup || !pos) return;
    const n = normalDir ? normalDir.clone().setY(0) : new THREE.Vector3(0, 0, 1);
    if (n.lengthSq() < 0.0001) n.set(0, 0, 1);
    n.normalize();
    const px = -n.z;
    const pz = n.x;
    spawnDustPuff(pos, Math.max(3, Math.round(5 * intensity)));
    spawnShockwaveRing(pos, 1.15 * intensity, 0xcbd5e1, 0.2);
    const mat = new THREE.MeshBasicMaterial({ color: 0x94a3b8 });
    const count = Math.max(4, Math.round(6 * intensity));
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(sharedParticleGeo, mat);
      m.position.set(pos.x - n.x * 0.18, 0.72 + Math.random() * 0.35, pos.z - n.z * 0.18);
      m.scale.set(0.85, 0.65, 1.05);
      const lat = (Math.random() - 0.5) * 3.8;
      const fwd = 2.4 + Math.random() * 2.8;
      const vel = new THREE.Vector3(n.x * fwd + px * lat, 1.9 + Math.random() * 2.8, n.z * fwd + pz * lat);
      vfxGroup.add(m);
      particles.push({ mesh: m, vel, life: 0.34 + Math.random() * 0.22, sharedMat: i > 0 });
    }
  }

  function spawnImpactCollisionVFX(opts) {
    if (!vfxGroup || !opts || !opts.pos) return;
    const {
      pos,
      dir,
      sweepDir,
      material = 'flesh',
      weaponKind = 'slash',
      isCrit = false,
      isBlocked = false,
      color = 0xfbbf24,
      scale = 1.0
    } = opts;

    const py = (pos.y || 0) > 0.25 ? pos.y : ((pos.y || 0) + 0.95);
    const hitPos = new THREE.Vector3(pos.x, py, pos.z);

    const nDir = dir ? dir.clone().setY(0) : new THREE.Vector3(0, 0, 1);
    if (nDir.lengthSq() < 0.0001) nDir.set(0, 0, 1);
    nDir.normalize();

    const nSweep = sweepDir ? sweepDir.clone().setY(0) : new THREE.Vector3(-nDir.z, 0, nDir.x);
    if (nSweep.lengthSq() < 0.0001) nSweep.set(-nDir.z, 0, nDir.x);
    nSweep.normalize();

    const sparkCol = isBlocked ? 0xe2e8f0 : (isCrit ? 0xfde047 : color);
    spawnHitSpark(hitPos, sparkCol, (isCrit ? 0.95 : 0.72) * scale);

    if (weaponKind === 'slash' || weaponKind === 'pierce') {
      const lineDir = weaponKind === 'slash' ? nSweep : nDir;
      const streak = new THREE.Mesh(
        new THREE.BoxGeometry(0.055 * scale, 0.055 * scale, (isCrit ? 1.45 : 1.0) * scale),
        new THREE.MeshBasicMaterial({
          color: isBlocked ? 0xe2e8f0 : (isCrit ? 0xfef08a : color),
          transparent: true,
          opacity: 0.92,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      streak.position.copy(hitPos);
      streak.rotation.y = Math.atan2(lineDir.x, lineDir.z);
      if (weaponKind === 'slash') streak.rotation.x = 0.28;
      vfxGroup.add(streak);
      transientMeshes.push({
        mesh: streak,
        life: 0.14,
        maxLife: 0.14,
        onUpdate: (t, prog) => {
          streak.scale.set(1 - prog * 0.45, 1 - prog * 0.45, 0.68 + prog * 0.85);
          streak.material.opacity = (1 - prog) * 0.92;
        }
      });
    }

    if (material === 'metal' || material === 'stone' || isBlocked) {
      const mCol = isBlocked ? 0xe2e8f0 : (material === 'stone' ? 0xd6d3d1 : 0xfde047);
      const sMat = new THREE.MeshBasicMaterial({ color: mCol });
      const count = isCrit ? 11 : 7;
      for (let i = 0; i < count; i++) {
        const m = new THREE.Mesh(sharedParticleGeo, sMat);
        m.position.copy(hitPos);
        m.scale.set(0.45 * scale, 0.45 * scale, 1.95 * scale);
        const tangentBias = 1.6 + Math.random() * 4.4;
        const bounce = -1.2 - Math.random() * 2.8;
        const vel = new THREE.Vector3(
          nDir.x * bounce + nSweep.x * tangentBias + (Math.random() - 0.5) * 2.2,
          1.8 + Math.random() * 4.2,
          nDir.z * bounce + nSweep.z * tangentBias + (Math.random() - 0.5) * 2.2
        );
        m.rotation.y = Math.atan2(vel.x, vel.z);
        vfxGroup.add(m);
        particles.push({ mesh: m, vel, life: 0.22 + Math.random() * 0.16, sharedMat: i > 0 });
      }
    } else if (material === 'bone') {
      const bMat = new THREE.MeshBasicMaterial({ color: 0xe7e5e4 });
      const count = isCrit ? 9 : 5;
      for (let i = 0; i < count; i++) {
        const m = new THREE.Mesh(sharedParticleGeo, bMat);
        m.position.copy(hitPos);
        m.scale.set(0.75 * scale, 0.45 * scale, 1.15 * scale);
        const vel = new THREE.Vector3(
          nDir.x * (2.6 + Math.random() * 2.6) + nSweep.x * (Math.random() * 2.6) + (Math.random() - 0.5) * 2.2,
          2.0 + Math.random() * 3.0,
          nDir.z * (2.6 + Math.random() * 2.6) + nSweep.z * (Math.random() * 2.6) + (Math.random() - 0.5) * 2.2
        );
        vfxGroup.add(m);
        particles.push({ mesh: m, vel, life: 0.34 + Math.random() * 0.2, sharedMat: i > 0 });
      }
    } else if (material === 'ethereal') {
      const eMat = new THREE.MeshBasicMaterial({ color: color || 0x7dd3fc });
      const count = isCrit ? 9 : 5;
      for (let i = 0; i < count; i++) {
        const m = new THREE.Mesh(sharedParticleGeo, eMat);
        m.position.copy(hitPos);
        m.scale.setScalar(0.8 * scale);
        const vel = new THREE.Vector3(
          nDir.x * (1.2 + Math.random() * 2.0) + (Math.random() - 0.5) * 2.6,
          1.6 + Math.random() * 2.4,
          nDir.z * (1.2 + Math.random() * 2.0) + (Math.random() - 0.5) * 2.6
        );
        vfxGroup.add(m);
        particles.push({ mesh: m, vel, life: 0.34 + Math.random() * 0.18, sharedMat: i > 0 });
      }
    } else {
      const sprayDir = nDir.clone().addScaledVector(nSweep, 0.48).normalize();
      spawnBloodSpray(new THREE.Vector3(pos.x, 0, pos.z), sprayDir, isCrit ? 14 : 8, {
        yOffset: py,
        forward: isCrit ? 5.8 : 4.2,
        spread: 1.85
      });
    }

    if (weaponKind === 'blunt' || isCrit) {
      spawnDustPuff(new THREE.Vector3(pos.x, 0, pos.z), isCrit ? 6 : 4);
    }
    if (weaponKind === 'blunt') {
      spawnShockwaveRing(new THREE.Vector3(pos.x, 0.08, pos.z), (isCrit ? 1.8 : 1.25) * scale, isBlocked ? 0xcbd5e1 : (color || 0xf59e0b), 0.22);
    }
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
      if (tm.onUpdate) tm.onUpdate(dt, prog);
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
    applyGearVisuals,
    getWeaponWorldSegment,
    updateBattleDamageVisuals,
    triggerImpactRecoil,
    triggerHitFlash,
    updateEntityAnimation,
    spawnBurst,
    spawnDustPuff,
    spawnHitSpark,
    spawnImpactCollisionVFX,
    spawnWallSlamVFX,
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
