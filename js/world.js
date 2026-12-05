(function () {
  'use strict';
  window.Abismo = window.Abismo || {};

  const Cfg = window.Abismo.Config;
  const Gfx = window.Abismo.Graphics;

  let ashPoints = null;
  let ashPositions = null;
  let ashCount = 0;
  let torchLights = [];
  let torchVisuals = [];
  let grassTufts = [];
  let lavaMesh = null;

  function pointInRectList(x, z, rects) {
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i];
      if (x >= r.x - r.w * 0.5 && x <= r.x + r.w * 0.5 &&
          z >= r.z - r.h * 0.5 && z <= r.z + r.h * 0.5) {
        return true;
      }
    }
    return false;
  }

  function addSkirt(worldGroup, x, z, w, h, skirtMat) {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(w, 12, h), skirtMat);
    skirt.position.set(x, -6.5, z);
    worldGroup.add(skirt);

    const cliffCol = new THREE.MeshStandardMaterial({ color: 0x1b1d19, roughness: 0.94, flatShading: true });
    const buttressCount = Math.max(2, Math.floor((w + h) / 7));
    for (let i = 0; i < buttressCount; i++) {
      const ang = (i / buttressCount) * Math.PI * 2;
      const bw = 1.1 + ((i * 37) % 10) * 0.14;
      const bh = 5.5 + ((i * 53) % 7) * 0.7;
      const crag = new THREE.Mesh(new THREE.DodecahedronGeometry(bw, 0), cliffCol);
      crag.scale.set(1.0, bh / bw, 0.9);
      crag.position.set(
        x + Math.cos(ang) * (w * 0.46),
        -bh * 0.42,
        z + Math.sin(ang) * (h * 0.46)
      );
      crag.rotation.y = ang;
      worldGroup.add(crag);
    }
  }

  function createTorchAssembly(worldGroup, x, z, lightCol, wallMat, trimMat, glowTex) {
    const grp = new THREE.Group();
    grp.position.set(x, 0, z);

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.38, 0.5, 6), trimMat);
    base.position.y = 0.25;
    base.castShadow = true;
    grp.add(base);

    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 1.85, 6), wallMat);
    post.position.y = 1.2;
    post.castShadow = true;
    grp.add(post);

    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.18, 0.3, 8), trimMat);
    bowl.position.y = 2.15;
    grp.add(bowl);

    const flameOuter = new THREE.Mesh(
      new THREE.ConeGeometry(0.24, 0.58, 7),
      new THREE.MeshBasicMaterial({ color: lightCol, transparent: true, opacity: 0.9 })
    );
    flameOuter.position.y = 2.52;
    grp.add(flameOuter);

    const flameCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.14, 0),
      new THREE.MeshBasicMaterial({ color: 0xfff7ed })
    );
    flameCore.position.y = 2.45;
    grp.add(flameCore);

    const spriteMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: lightCol,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const sprite = new THREE.Sprite(spriteMat);
    sprite.position.y = 2.55;
    sprite.scale.set(2.3, 2.3, 1);
    grp.add(sprite);

    worldGroup.add(grp);
    torchVisuals.push({
      pos: new THREE.Vector3(x, 2.6, z),
      flameOuter,
      flameCore,
      sprite,
      phase: Math.random() * 10
    });
  }

  function createBiomeProps(worldGroup, layout, floorNum, wallMat, trimMat, fDef, rng, G) {
    const propMat = Gfx.makeToonMat(fDef.trimCol);
    const cliffRockMat = Gfx.makeToonMat(fDef.wallCol, { roughness: 0.92 });
    const grassBladeMat = new THREE.MeshStandardMaterial({
      color: floorNum === 3 ? 0x877346 : (floorNum === 4 ? 0x6b472b : 0x6f7a38),
      roughness: 0.85,
      side: THREE.DoubleSide
    });
    const shaftMat = new THREE.MeshBasicMaterial({
      color: fDef.lightCol,
      transparent: true,
      opacity: 0.055,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const glowMat = Gfx.makeToonMat(fDef.lightCol, {
      emissive: fDef.lightCol,
      emissiveIntensity: 0.72
    });
    const bannerMat = Gfx.makeToonMat(floorNum === 2 ? 0x355942 : (floorNum === 3 ? 0x5c3d32 : 0x7d191e), { side: THREE.DoubleSide });
    const rugMat = Gfx.makeToonMat(floorNum === 2 ? 0x2b4533 : (floorNum === 3 ? 0x453028 : 0x61171b));
    const sandRingMat = Gfx.makeToonMat(0x7d6b4b, { side: THREE.DoubleSide });

    layout.forEach((r) => {
      if (r.type === 'corridor') return;
      // Gladiatoria Arena Sand Ring or Crimson Runner Carpet in major rooms
      if (r.type === 'boss' || r.type === 'combat' || r.type === 'ambush') {
        const ring = new THREE.Mesh(new THREE.RingGeometry(Math.min(r.w, r.h) * 0.25, Math.min(r.w, r.h) * 0.31, 20), sandRingMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(r.x, 0.015, r.z);
        worldGroup.add(ring);
      } else if (r.type === 'start' || r.type === 'treasure' || r.type === 'chronicle') {
        const rug = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.03, r.h * 0.56), rugMat);
        rug.position.set(r.x, 0.016, r.z);
        worldGroup.add(rug);
      }

      // Volumetric sun/moon/torch light shaft slicing diagonally across key rooms
      if (r.type === 'start' || r.type === 'boss' || r.type === 'chronicle' || (r.type === 'combat' && rng.next() < 0.65)) {
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 2.35, 9.8, 10, 1, true), shaftMat);
        shaft.position.set(r.x + (rng.next() - 0.5) * 2.2, 4.4, r.z + (rng.next() - 0.5) * 2.2);
        shaft.rotation.z = -0.34;
        shaft.rotation.x = 0.22;
        worldGroup.add(shaft);
      }

      // Overgrown olive-gold / moss tall grass tufts hugging room edges & rock crevices
      const tuftCount = Math.min(14, Math.floor((r.w + r.h) * 0.42));
      for (let g = 0; g < tuftCount; g++) {
        const edge = g % 3;
        let gx = r.x + (rng.next() - 0.5) * (r.w - 1.5);
        let gz = r.z - r.h * 0.5 + 0.55 + rng.next() * 0.9;
        if (edge === 1) {
          gx = r.x - r.w * 0.5 + 0.55 + rng.next() * 0.85;
          gz = r.z + (rng.next() - 0.5) * (r.h - 1.6);
        } else if (edge === 2) {
          gx = r.x + r.w * 0.5 - 0.55 - rng.next() * 0.85;
          gz = r.z + (rng.next() - 0.5) * (r.h - 1.6);
        }
        const tGrp = new THREE.Group();
        tGrp.position.set(gx, 0, gz);
        for (let bl = 0; bl < 4; bl++) {
          const bH = 0.34 + rng.next() * 0.32;
          const blade = new THREE.Mesh(new THREE.ConeGeometry(0.055, bH, 3), grassBladeMat);
          blade.position.set((rng.next() - 0.5) * 0.22, bH * 0.48, (rng.next() - 0.5) * 0.22);
          blade.rotation.z = (rng.next() - 0.5) * 0.42;
          blade.rotation.x = (rng.next() - 0.5) * 0.36;
          tGrp.add(blade);
        }
        worldGroup.add(tGrp);
        grassTufts.push({ group: tGrp, phase: rng.next() * Math.PI * 2 });
      }

      // Hanging cloth banners on north wall flanking center
      for (let b = -1; b <= 1; b += 2) {
        const bx = r.x + b * Math.min(3.4, r.w * 0.24);
        const bz = r.z - r.h * 0.5 + 0.08;
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.15, 5), trimMat);
        rod.rotation.z = Math.PI / 2;
        rod.position.set(bx, 2.72, bz);
        worldGroup.add(rod);
        const ban = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.55, 0.05), bannerMat);
        ban.position.set(bx, 1.92, bz);
        worldGroup.add(ban);
      }

      // Craggy corner rock outcrops & weathered pillars near north corners
      const cx = r.w * 0.5 - 0.65;
      const cz = r.h * 0.5 - 0.65;
      const corners = [
        [r.x - cx, r.z - cz],
        [r.x + cx, r.z - cz]
      ];
      corners.forEach(([px, pz], ci) => {
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.68, 0), cliffRockMat);
        rock.scale.set(1.05, 2.55, 1.05);
        rock.position.set(px, 1.25, pz);
        rock.rotation.y = ci * 1.1 + 0.4;
        rock.castShadow = true;
        rock.receiveShadow = true;
        worldGroup.add(rock);

        const baseBoulder = new THREE.Mesh(new THREE.DodecahedronGeometry(0.48, 0), propMat);
        baseBoulder.position.set(px + (ci === 0 ? 0.45 : -0.45), 0.26, pz + 0.38);
        baseBoulder.rotation.set(0.3, ci * 0.8, 0.2);
        baseBoulder.castShadow = true;
        worldGroup.add(baseBoulder);
      });

      // Interior tactical cover pillars in large combat/ambush/boss rooms
      if ((r.type === 'combat' || r.type === 'ambush') && r.w >= 13 && r.h >= 13 && rng.next() < 0.65) {
        const qx = r.w * 0.26;
        const qz = r.h * 0.26;
        [[-qx, -qz], [qx, -qz], [-qx, qz], [qx, qz]].forEach(([ox, oz]) => {
          const px = r.x + ox;
          const pz = r.z + oz;
          const col = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, 3.2, 8), wallMat);
          col.position.set(px, 1.6, pz);
          col.castShadow = true;
          col.receiveShadow = true;
          worldGroup.add(col);
          const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.58, 0.24, 8), trimMat);
          cap.position.set(px, 3.25, pz);
          worldGroup.add(cap);
          G.walls.push({ x: px, z: pz, hw: 0.7, hh: 0.7, radius: 0.72 });
        });
      }

      if (floorNum === 1) {
        if (r.type === 'start' || r.type === 'combat' || r.type === 'treasure') {
          const side = rng.next() < 0.5 ? -1 : 1;
          const sarc = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.65, 2.1), trimMat);
          sarc.position.set(r.x + side * (r.w * 0.5 - 1.35), 0.32, r.z - r.h * 0.5 + 1.8);
          sarc.castShadow = true;
          sarc.receiveShadow = true;
          worldGroup.add(sarc);
        }
      } else if (floorNum === 2) {
        const count = rng.int(2, 4);
        for (let m = 0; m < count; m++) {
          const mx = r.x - r.w * 0.5 + 1.1 + m * 1.35;
          const mz = r.z - r.h * 0.5 + 0.9;
          const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.45 + (m % 2) * 0.25, 6), propMat);
          stem.position.set(mx, 0.25, mz);
          worldGroup.add(stem);
          const cap = new THREE.Mesh(new THREE.ConeGeometry(0.32 + (m % 2) * 0.12, 0.24, 8), glowMat);
          cap.position.set(mx, 0.52 + (m % 2) * 0.25, mz);
          worldGroup.add(cap);
        }
      } else if (floorNum === 3) {
        const side = rng.next() < 0.5 ? -1 : 1;
        const ob = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.36, 2.4, 4), propMat);
        ob.position.set(r.x + side * (r.w * 0.5 - 1.15), 1.2, r.z - r.h * 0.5 + 1.15);
        ob.castShadow = true;
        worldGroup.add(ob);
        const rune = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), glowMat);
        rune.position.set(ob.position.x, 2.65, ob.position.z);
        worldGroup.add(rune);
      }
    });
  }

  function buildArchways(worldGroup, corridors, wallMat, trimMat) {
    if (!corridors || !corridors.length) return;
    corridors.forEach((c) => {
      const horiz = c.w > c.h;
      const span = horiz ? c.h : c.w;
      const halfSpan = span * 0.5 + 0.16;
      const grp = new THREE.Group();
      grp.position.set(c.x, 0, c.z);
      if (horiz) grp.rotation.y = Math.PI / 2;
      for (let s = -1; s <= 1; s += 2) {
        const post = Gfx.addInkOutline(new THREE.Mesh(new THREE.BoxGeometry(0.55, 3.1, 0.68), wallMat), 1.04);
        post.position.set(s * halfSpan, 1.55, 0);
        post.castShadow = true;
        grp.add(post);
      }
      const lintel = Gfx.addInkOutline(new THREE.Mesh(new THREE.BoxGeometry(span + 0.95, 0.44, 0.76), trimMat), 1.04);
      lintel.position.set(0, 3.15, 0);
      lintel.castShadow = true;
      grp.add(lintel);
      const keystone = Gfx.addInkOutline(new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.56, 0.84), trimMat), 1.05);
      keystone.position.set(0, 3.22, 0);
      grp.add(keystone);
      worldGroup.add(grp);
    });
  }

  function buildPerimeterWalls(worldGroup, walkRects, texPack, fDef) {
    const wallMat = Gfx.makeToonMat(0xffffff, {
      map: texPack.wallMap,
      bumpMap: texPack.wallBump,
      bumpScale: 0.09,
      roughness: 0.88
    });
    const rockMat = new THREE.MeshStandardMaterial({
      color: fDef.wallCol,
      map: texPack.wallMap,
      bumpMap: texPack.wallBump,
      bumpScale: 0.08,
      roughness: 0.92,
      flatShading: true
    });
    const mossCapMat = Gfx.makeToonMat(fDef.floorCol, { roughness: 0.95 });

    const segSize = 2.0;
    let rockSeq = 0;
    const addSegment = (cx, cz, sx, sz, isSouthFront) => {
      rockSeq++;
      const seedJitter = Math.sin(cx * 3.1 + cz * 5.7) * 0.35;
      const h = isSouthFront ? 0.36 : (2.75 + seedJitter * 0.85);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, h, sz), wallMat);
      mesh.position.set(cx, h * 0.5 - 0.08, cz);
      mesh.castShadow = !isSouthFront;
      mesh.receiveShadow = true;
      worldGroup.add(mesh);

      // Organic craggy rock boulders sculpted onto perimeter faces & mossy ridge top
      const crag = new THREE.Mesh(new THREE.DodecahedronGeometry(isSouthFront ? 0.42 : 0.76, 0), rockMat);
      crag.scale.set(Math.max(0.7, sx * 0.58), isSouthFront ? 0.55 : (1.55 + seedJitter * 0.45), Math.max(0.7, sz * 0.68));
      crag.position.set(cx + Math.cos(rockSeq) * 0.08, isSouthFront ? 0.14 : h * 0.48, cz + Math.sin(rockSeq) * 0.08);
      crag.rotation.y = (rockSeq * 0.9) % Math.PI;
      crag.castShadow = !isSouthFront;
      crag.receiveShadow = true;
      worldGroup.add(crag);

      if (!isSouthFront) {
        const mossRidge = new THREE.Mesh(new THREE.DodecahedronGeometry(0.46, 0), mossCapMat);
        mossRidge.scale.set(Math.max(0.75, sx * 0.55), 0.38, Math.max(0.75, sz * 0.62));
        mossRidge.position.set(cx, h + 0.02, cz);
        mossRidge.rotation.y = (rockSeq * 1.3) % Math.PI;
        worldGroup.add(mossRidge);
      }
    };

    walkRects.forEach((r) => {
      const minX = r.x - r.w * 0.5;
      const maxX = r.x + r.w * 0.5;
      const minZ = r.z - r.h * 0.5;
      const maxZ = r.z + r.h * 0.5;

      // North (-Z) and South (+Z) edges
      const stepsX = Math.max(1, Math.round(r.w / segSize));
      const dx = r.w / stepsX;
      for (let i = 0; i < stepsX; i++) {
        const sx = minX + (i + 0.5) * dx;
        if (!pointInRectList(sx, minZ - 0.55, walkRects)) {
          addSegment(sx, minZ - 0.32, dx + 0.04, 0.64, false);
        }
        if (!pointInRectList(sx, maxZ + 0.55, walkRects)) {
          addSegment(sx, maxZ + 0.25, dx + 0.04, 0.5, true);
        }
      }

      // West (-X) and East (+X) edges
      const stepsZ = Math.max(1, Math.round(r.h / segSize));
      const dz = r.h / stepsZ;
      for (let i = 0; i < stepsZ; i++) {
        const sz = minZ + (i + 0.5) * dz;
        if (!pointInRectList(minX - 0.55, sz, walkRects)) {
          addSegment(minX - 0.32, sz, 0.64, dz + 0.04, false);
        }
        if (!pointInRectList(maxX + 0.55, sz, walkRects)) {
          addSegment(maxX + 0.32, sz, 0.64, dz + 0.04, false);
        }
      }
    });
  }

  function buildAshSystem(worldGroup, fDef, count) {
    const geo = new THREE.BufferGeometry();
    ashCount = Math.max(10, count || 80);
    ashPositions = new Float32Array(ashCount * 3);
    for (let i = 0; i < ashCount; i++) {
      ashPositions[i * 3] = (Math.random() - 0.5) * 36;
      ashPositions[i * 3 + 1] = 0.3 + Math.random() * 11;
      ashPositions[i * 3 + 2] = (Math.random() - 0.5) * 36;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(ashPositions, 3));
    const mat = new THREE.PointsMaterial({
      color: fDef.ashCol || fDef.lightCol,
      size: 0.16,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    ashPoints = new THREE.Points(geo, mat);
    worldGroup.add(ashPoints);
  }

  function buildTorchPool(worldGroup, fDef, maxLights) {
    torchLights = [];
    const n = Math.min(maxLights || 0, torchVisuals.length);
    for (let i = 0; i < n; i++) {
      const pl = new THREE.PointLight(fDef.lightCol, 1.5, 13, 1.6);
      pl.position.set(0, 3, 0);
      worldGroup.add(pl);
      torchLights.push(pl);
    }
  }

  function createTrapdoorMesh(pos) {
    const grp = new THREE.Group();
    grp.position.set(pos.x, 0.02, pos.z);

    // Dark pit backing
    const pitMat = new THREE.MeshBasicMaterial({ color: 0x020204 });
    const pit = new THREE.Mesh(new THREE.PlaneGeometry(2.35, 2.35), pitMat);
    pit.rotation.x = -Math.PI / 2;
    pit.position.y = 0.005;
    grp.add(pit);

    // Metallic frame
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6, metalness: 0.6 });
    const frameBars = [
      [0, 0.04, -1.25, 2.7, 0.08, 0.2],
      [0, 0.04, 1.25, 2.7, 0.08, 0.2],
      [-1.25, 0.04, 0, 0.2, 0.08, 2.3],
      [1.25, 0.04, 0, 0.2, 0.08, 2.3]
    ];
    frameBars.forEach(([bx, by, bz, sx, sy, sz]) => {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), frameMat);
      bar.position.set(bx, by, bz);
      grp.add(bar);
    });

    // Two hinged trapdoor flaps
    const flapMat = new THREE.MeshStandardMaterial({ color: 0x2d2a2e, roughness: 0.85, metalness: 0.25, emissive: 0x000000 });
    const leftPivot = new THREE.Group();
    leftPivot.position.set(-1.15, 0.05, 0);
    const leftFlap = new THREE.Mesh(new THREE.BoxGeometry(1.13, 0.07, 2.3), flapMat);
    leftFlap.position.set(0.565, 0, 0);
    leftFlap.receiveShadow = true;
    leftPivot.add(leftFlap);
    grp.add(leftPivot);

    const rightPivot = new THREE.Group();
    rightPivot.position.set(1.15, 0.05, 0);
    const rightFlap = new THREE.Mesh(new THREE.BoxGeometry(1.13, 0.07, 2.3), flapMat);
    rightFlap.position.set(-0.565, 0, 0);
    rightFlap.receiveShadow = true;
    rightPivot.add(rightFlap);
    grp.add(rightPivot);

    return { grp, leftPivot, rightPivot, flapMat, frameMat };
  }

  function createInteractableMesh(type, color, extra = null) {
    const grp = new THREE.Group();
    const glowMat = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 1.1,
      roughness: 0.25
    });
    const stoneMat = Gfx.makeToonMat(0x52565e);
    const boneMat = Gfx.makeToonMat(0xebe3d5);

    if (type === 'chronicle') {
      const ped = Gfx.addInkOutline(new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.74, 0.88, 6), stoneMat), 1.06);
      ped.position.y = 0.44;
      ped.castShadow = true;
      grp.add(ped);
      const book = Gfx.addInkOutline(new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.1, 0.48), boneMat), 1.06);
      book.position.set(0, 0.94, 0);
      book.rotation.x = 0.28;
      grp.add(book);
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), glowMat);
      crystal.position.y = 1.48;
      grp.add(crystal);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.04, 6, 18), glowMat);
      ring.position.y = 1.48;
      ring.rotation.x = Math.PI / 3;
      grp.add(ring);
      grp.userData.spinPart = crystal;
      grp.userData.spinRing = ring;
    } else if (type === 'campfire') {
      const woodMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.9, flatShading: true });
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), stoneMat);
        rock.position.set(Math.cos(a) * 0.65, 0.14, Math.sin(a) * 0.65);
        grp.add(rock);
      }
      for (let l = 0; l < 3; l++) {
        const log = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.85, 5), woodMat);
        log.position.y = 0.18;
        log.rotation.z = Math.PI / 2;
        log.rotation.y = (l / 3) * Math.PI;
        grp.add(log);
      }
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.98, 6), glowMat);
      flame.position.y = 0.62;
      grp.add(flame);
      grp.userData.spinPart = flame;
    } else if (type === 'stairs') {
      for (let s = 0; s < 4; s++) {
        const step = new THREE.Mesh(new THREE.BoxGeometry(1.8 - s * 0.2, 0.22, 1.8 - s * 0.2), s === 3 ? glowMat : stoneMat);
        step.position.y = 0.11 + s * 0.2;
        grp.add(step);
      }
      const portal = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.07, 8, 20), glowMat);
      portal.position.y = 1.45;
      grp.add(portal);
      grp.userData.spinPart = portal;
    } else if (type === 'chest' || type === 'event_chest') {
      const isEv = type === 'event_chest';
      const woodMat = Gfx.makeToonMat(isEv ? 0x322547 : 0x6b4528);
      const goldMat = Gfx.makeToonMat(0xd4b157, { emissive: isEv ? 0x6e3b9c : 0x8a5b14, emissiveIntensity: 0.42 });
      const base = Gfx.addInkOutline(new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.66, 0.88), woodMat), 1.05);
      base.position.y = 0.33;
      base.castShadow = true;
      grp.add(base);
      const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 1.34, 6, 1, false, 0, Math.PI), woodMat);
      lid.rotation.z = Math.PI / 2;
      lid.rotation.x = Math.PI / 2;
      lid.position.y = 0.66;
      grp.add(lid);
      for (let b = -1; b <= 1; b += 2) {
        const band = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.78, 0.94), goldMat);
        band.position.set(b * 0.42, 0.48, 0);
        grp.add(band);
      }
      const lock = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), glowMat);
      lock.position.set(0, 0.58, 0.48);
      grp.add(lock);
      grp.userData.spinPart = lock;
    } else if (type === 'rune_pedestal') {
      const colMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.56, 0.92, 8), stoneMat);
      colMesh.position.y = 0.46;
      colMesh.castShadow = true;
      grp.add(colMesh);
      const rimMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.3, metalness: 0.75 });
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.05, 6, 16), rimMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.92;
      grp.add(rim);
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), glowMat);
      crystal.position.y = 1.45;
      grp.add(crystal);
      const beamMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.52,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const beamMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 2.6, 8), beamMat);
      beamMesh.position.y = 2.2;
      beamMesh.visible = false;
      grp.add(beamMesh);
      grp.userData.spinPart = crystal;
      grp.userData.crystalMat = glowMat;
      grp.userData.beamMesh = beamMesh;
    } else if (type === 'obelisk_hint') {
      const darkStone = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8, metalness: 0.35 });
      const obelisk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.45, 2.3, 4), darkStone);
      obelisk.position.y = 1.15;
      obelisk.castShadow = true;
      grp.add(obelisk);
      const seqCols = (extra && extra.sequenceColors) ? extra.sequenceColors : [color, color, color];
      const yOffsets = [2.15, 1.65, 1.15];
      seqCols.forEach((sc, idx) => {
        const sMat = new THREE.MeshStandardMaterial({
          color: sc,
          emissive: sc,
          emissiveIntensity: 1.3,
          roughness: 0.2
        });
        const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.19 - idx * 0.015, 0), sMat);
        gem.position.set(0, yOffsets[idx] || 1.2, 0.36);
        grp.add(gem);
        if (idx === 0) grp.userData.spinPart = gem;
      });
    } else if (type === 'merchant') {
      const woodMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.62, metalness: 0.05 });
      const cloakMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.78, metalness: 0.04 });
      const leatherMat = new THREE.MeshStandardMaterial({ color: 0x3f2a22, roughness: 0.7, metalness: 0.08 });
      const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xb45309, emissiveIntensity: 0.45, metalness: 0.75, roughness: 0.28 });
      const counter = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.78, 0.7, 12), woodMat);
      counter.scale.z = 0.62;
      counter.position.set(0, 0.35, 0.22);
      counter.castShadow = true;
      grp.add(counter);
      if (Gfx.modelsReady && Gfx.modelsReady()) {
        const fig = Gfx.createEntityRig({
          kind: 'npc',
          archetype: 'merchant',
          color: 0x1e293b,
          accent: 0xfacc15,
          scale: 0.96
        });
        fig.root.position.set(0, 0, -0.42);
        grp.add(fig.root);
        if (fig.mixer) Gfx.trackAmbientRig(fig);
      } else {
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.7, 12), cloakMat);
        body.position.set(0, 0.72, -0.28);
        grp.add(body);
        const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), leatherMat);
        shoulder.scale.set(1.3, 0.6, 0.9);
        shoulder.position.set(0, 1.05, -0.28);
        grp.add(shoulder);
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), leatherMat);
        head.position.set(0, 1.28, -0.28);
        grp.add(head);
        const hood = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.65), cloakMat);
        hood.position.set(0, 1.32, -0.3);
        grp.add(hood);
      }
      const lantern = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), glowMat);
      lantern.position.set(0.48, 0.98, 0.32);
      grp.add(lantern);
      const coins = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.1, 8), goldMat);
      coins.position.set(-0.35, 0.83, 0.28);
      grp.add(coins);
      grp.userData.spinPart = lantern;
    } else if (type === 'shrine') {
      const plinth = Gfx.addInkOutline(new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.9, 0.25, 6), stoneMat), 1.05);
      plinth.position.y = 0.12;
      grp.add(plinth);
      const base = Gfx.addInkOutline(new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.64, 0.75, 6), stoneMat), 1.05);
      base.position.y = 0.52;
      base.castShadow = true;
      grp.add(base);
      for (let sk = -1; sk <= 1; sk += 2) {
        const skull = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), boneMat);
        skull.position.set(sk * 0.46, 0.32, 0.46);
        grp.add(skull);
      }
      const chalice = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.08, 0.42, 6), glowMat);
      chalice.position.y = 1.24;
      grp.add(chalice);
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.045, 6, 16), glowMat);
      halo.position.y = 1.38;
      halo.rotation.x = Math.PI / 4;
      grp.add(halo);
      grp.userData.spinPart = chalice;
      grp.userData.spinRing = halo;
    } else if (type === 'tomb') {
      const slab = Gfx.addInkOutline(new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.54, 1.92), stoneMat), 1.05);
      slab.position.y = 0.27;
      slab.castShadow = true;
      grp.add(slab);
      const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 1.15), boneMat);
      crossV.position.set(0, 0.56, 0.08);
      grp.add(crossV);
      const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.08, 0.16), boneMat);
      crossH.position.set(0, 0.56, -0.2);
      grp.add(crossH);
      const headstone = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.18, 0.24), stoneMat);
      headstone.position.set(0, 0.68, -0.82);
      headstone.castShadow = true;
      grp.add(headstone);
      const spirit = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), glowMat);
      spirit.position.set(0, 1.28, 0.15);
      grp.add(spirit);
      grp.userData.spinPart = spirit;
    } else if (type === 'class_seal') {
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.55, 0.7, 6), stoneMat);
      ped.position.y = 0.35;
      ped.castShadow = true;
      grp.add(ped);
      const crest = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), glowMat);
      crest.position.y = 1.05;
      grp.add(crest);
      const arch = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.05, 6, 16), glowMat);
      arch.rotation.x = Math.PI / 2;
      arch.position.y = 1.05;
      grp.add(arch);
      grp.userData.spinPart = crest;
    } else if (type === 'cache') {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.45, 0.55), stoneMat);
      crate.position.y = 0.28;
      crate.castShadow = true;
      grp.add(crate);
      const lid = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.1, 0.58), glowMat);
      lid.position.y = 0.54;
      grp.add(lid);
    } else if (type === 'eco' || type === 'peso') {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.05, 6, 14), glowMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.08;
      grp.add(ring);
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(type === 'peso' ? 0.2 : 0.14, 0), glowMat);
      gem.position.y = 0.62;
      grp.add(gem);
      grp.userData.spinPart = gem;
    } else if (type === 'site') {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.06, 6, 16), glowMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.08;
      grp.add(ring);
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), glowMat);
      gem.position.y = 0.55;
      grp.add(gem);
      grp.userData.spinPart = gem;
    } else if (type === 'rune_tablet') {
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.3, 0.5), stoneMat);
      plinth.position.y = 0.15;
      grp.add(plinth);
      const tablet = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.95, 0.2), stoneMat);
      tablet.position.set(0, 0.72, 0);
      tablet.rotation.x = -0.22;
      tablet.castShadow = true;
      grp.add(tablet);
      const glyph = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), glowMat);
      glyph.position.set(0, 0.85, 0.14);
      grp.add(glyph);
      grp.userData.spinPart = glyph;
    } else {
      // Extraction altar
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.95, 0.55, 8), stoneMat);
      base.position.y = 0.28;
      grp.add(base);
      const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.35, 2.2, 10), glowMat);
      beacon.position.y = 1.4;
      grp.add(beacon);
      grp.userData.spinPart = beacon;
    }
    return grp;
  }

  function createGateMesh(corridor, gateColor, lockColors) {
    const grp = new THREE.Group();
    const isHoriz = !!corridor.isHorizontal;
    grp.position.set(corridor.x, 0, corridor.z);
    grp.rotation.y = isHoriz ? Math.PI / 2 : 0;

    const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.65, metalness: 0.55 });
    const frameGrp = new THREE.Group();
    for (let s = -1; s <= 1; s += 2) {
      const pil = new THREE.Mesh(new THREE.BoxGeometry(0.52, 3.3, 0.62), frameMat);
      pil.position.set(s * 2.22, 1.65, 0);
      pil.castShadow = true;
      frameGrp.add(pil);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.42, 0.68), frameMat);
    lintel.position.set(0, 3.25, 0);
    lintel.castShadow = true;
    frameGrp.add(lintel);

    const lockCols = lockColors && lockColors.length === 3 ? lockColors : [0x334155, 0x334155, 0x334155];
    const lockMeshes = [-0.9, 0, 0.9].map((lx, idx) => {
      const lMat = new THREE.MeshStandardMaterial({
        color: lockCols[idx],
        emissive: 0x0f172a,
        emissiveIntensity: 0.35,
        roughness: 0.28
      });
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), lMat);
      gem.position.set(lx, 3.75, 0);
      gem.userData.baseColor = 0x334155;
      frameGrp.add(gem);
      return gem;
    });
    grp.add(frameGrp);

    const barsGrp = new THREE.Group();
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.45, metalness: 0.8 });
    [-1.6, -0.8, 0, 0.8, 1.6].forEach((bx) => {
      const spear = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3.1, 6), ironMat);
      spear.position.set(bx, 1.55, 0);
      spear.castShadow = true;
      barsGrp.add(spear);
    });
    const field = new THREE.Mesh(
      new THREE.PlaneGeometry(4.2, 3.0),
      new THREE.MeshBasicMaterial({
        color: gateColor,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide
      })
    );
    field.position.set(0, 1.55, 0);
    barsGrp.add(field);
    grp.add(barsGrp);

    return { grp, barsGrp, lockMeshes };
  }

  function createPressurePlateMesh(color) {
    const grp = new THREE.Group();
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8, metalness: 0.25 });
    const pad = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.1, 1.55), stoneMat);
    pad.position.y = 0.05;
    pad.receiveShadow = true;
    grp.add(pad);

    const ringMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.62, 16), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.065;
    grp.add(ring);

    const flameMat = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 1.4,
      roughness: 0.25
    });
    const flameMesh = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.78, 7), flameMat);
    flameMesh.position.y = 0.48;
    flameMesh.visible = false;
    grp.add(flameMesh);

    return { grp, ringMat, flameMesh };
  }

  function createEventFloorDecor(worldGroup, room, evId, hexCol) {
    const colNum = parseInt(String(hexCol || '#a855f7').replace('#', ''), 16) || 0xa855f7;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(2.2, 2.55, 24),
      new THREE.MeshBasicMaterial({
        color: colNum,
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
        depthWrite: false
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(room.x, 0.025, room.z);
    worldGroup.add(ring);

    if (evId === 'arcane_rift') {
      const rGrp = new THREE.Group();
      rGrp.position.set(room.x, 1.55, room.z);
      const rMat = new THREE.MeshStandardMaterial({
        color: colNum,
        emissive: colNum,
        emissiveIntensity: 1.35,
        roughness: 0.2
      });
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.52, 0), rMat);
      const torus = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.06, 6, 20), rMat);
      torus.rotation.x = Math.PI / 3;
      rGrp.add(core);
      rGrp.add(torus);
      worldGroup.add(rGrp);
      return rGrp;
    }
    return null;
  }

  function pickRoomKind(rng, floorNum, party, modules) {
    let all = (Cfg.ROOM_KINDS || []).filter((k) => (k.minFloor || 1) <= floorNum);
    const Lore = window.Abismo.Lore;
    if (Lore && (floorNum >= 3 || (modules && (modules.salas || modules.ladera)))) {
      Lore.placesAsRooms().forEach((p) => {
        if ((p.minFloor || 1) > floorNum) return;
        const copy = Object.assign({}, p);
        if (modules && modules.salas) copy.weight = Math.round((copy.weight || 4) * 2);
        all.push(copy);
      });
    }
    if (!all.length) return null;
    const weights = all.map((k) => {
      let w = k.weight || 1;
      if (k.encounter) w *= 1 + Math.max(0, (party || 1) - 1) * 0.35;
      return w;
    });
    const total = weights.reduce((a, b) => a + b, 0);
    let roll = rng.next() * total;
    for (let i = 0; i < all.length; i++) {
      roll -= weights[i];
      if (roll <= 0) return all[i];
    }
    return all[all.length - 1];
  }

  function createRoomScenery(worldGroup, room, kind) {
    const grp = new THREE.Group();
    grp.position.set(room.x, 0, room.z);
    const color = kind.color || 0xf97316;
    const mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.4, roughness: 0.4 });
    const stone = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.82 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.9 });
    const add = (geo, material, x, y, z) => {
      const m = new THREE.Mesh(geo, material || mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      grp.add(m);
      return m;
    };
    const p = kind.prop;
    if (p === 'pit' || p === 'fosa') {
      add(new THREE.CylinderGeometry(p === 'fosa' ? 1.8 : 1.25, 1.05, 0.18, 12), dark, 0, 0.06, 0);
      for (let i = 0; i < 5; i++) add(new THREE.ConeGeometry(0.08, 0.5, 4), mat, Math.cos(i) * 0.55, 0.28, Math.sin(i) * 0.55);
    } else if (p === 'chest' || p === 'cache') {
      add(new THREE.BoxGeometry(1.2, 0.6, 0.8), stone, 0, 0.35, 0);
      add(new THREE.BoxGeometry(1.25, 0.16, 0.84), mat, 0, 0.68, 0);
    } else if (p === 'crates') {
      add(new THREE.BoxGeometry(0.8, 0.7, 0.8), stone, -1.1, 0.35, 0.4);
      add(new THREE.BoxGeometry(0.6, 0.5, 0.6), mat, 1.0, 0.25, -0.3);
      add(new THREE.CylinderGeometry(0.06, 0.06, 1.6, 5), stone, 0, 0.8, -1.2);
    } else if (p === 'shards') {
      for (let i = 0; i < 6; i++) {
        const s = add(new THREE.OctahedronGeometry(0.22, 0), mat, Math.cos(i) * 1.3, 1.1, Math.sin(i) * 1.3);
        s.rotation.y = i;
      }
    } else if (p === 'posts') {
      add(new THREE.CylinderGeometry(0.1, 0.12, 1.6, 6), stone, -1.2, 0.8, 0);
      add(new THREE.CylinderGeometry(0.1, 0.12, 1.6, 6), stone, 1.2, 0.8, 0);
      add(new THREE.BoxGeometry(2.6, 0.08, 0.08), mat, 0, 1.35, 0);
    } else if (p === 'barricade') {
      add(new THREE.BoxGeometry(2.4, 0.9, 0.25), stone, 0, 0.45, 0);
      add(new THREE.BoxGeometry(0.12, 1.2, 0.12), mat, -0.8, 0.6, 0);
    } else if (p === 'pillar') {
      add(new THREE.CylinderGeometry(0.35, 0.45, 2.1, 7), stone, 0, 1.05, 0);
      add(new THREE.ConeGeometry(0.08, 0.45, 4), mat, 0.5, 1.4, 0.2);
    } else if (p === 'stall') {
      add(new THREE.BoxGeometry(1.8, 0.12, 1.0), stone, 0, 0.7, 0);
      add(new THREE.CylinderGeometry(0.06, 0.06, 0.7, 5), mat, -0.8, 0.35, -0.4);
      add(new THREE.CylinderGeometry(0.06, 0.06, 0.7, 5), mat, 0.8, 0.35, -0.4);
    } else if (p === 'anvil') {
      add(new THREE.BoxGeometry(0.9, 0.28, 0.45), mat, 0, 0.55, 0);
      add(new THREE.BoxGeometry(0.4, 0.4, 0.4), stone, 0, 0.22, 0);
    } else if (p === 'furnace') {
      add(new THREE.BoxGeometry(1.3, 1.1, 0.9), stone, 0, 0.55, 0);
      add(new THREE.BoxGeometry(0.5, 0.4, 0.1), mat, 0, 0.45, 0.46);
    } else if (p === 'rack') {
      add(new THREE.BoxGeometry(0.1, 1.5, 1.4), stone, 0, 0.75, 0);
      add(new THREE.BoxGeometry(0.08, 0.9, 0.08), mat, 0.2, 0.8, 0.3);
      add(new THREE.BoxGeometry(0.08, 0.9, 0.08), mat, 0.2, 0.7, -0.3);
    } else if (p === 'fire') {
      for (let i = 0; i < 6; i++) add(new THREE.DodecahedronGeometry(0.16, 0), stone, Math.cos(i) * 0.55, 0.1, Math.sin(i) * 0.55);
      add(new THREE.ConeGeometry(0.28, 0.7, 6), mat, 0, 0.45, 0);
    } else if (p === 'basin') {
      add(new THREE.CylinderGeometry(0.7, 0.55, 0.35, 10), stone, 0, 0.3, 0);
      add(new THREE.CylinderGeometry(0.45, 0.45, 0.08, 10), mat, 0, 0.48, 0);
    } else if (p === 'pedestal') {
      add(new THREE.CylinderGeometry(0.35, 0.5, 1.2, 7), stone, 0, 0.6, 0);
      add(new THREE.OctahedronGeometry(0.22, 0), mat, 0, 1.35, 0);
    } else if (p === 'columns') {
      add(new THREE.CylinderGeometry(0.22, 0.28, 2.2, 7), stone, -1.1, 1.1, 0);
      add(new THREE.CylinderGeometry(0.22, 0.28, 1.5, 7), stone, 1.1, 0.75, 0);
    } else if (p === 'shelves') {
      add(new THREE.BoxGeometry(1.6, 1.3, 0.28), stone, -0.9, 0.65, 0);
      add(new THREE.BoxGeometry(1.2, 1.0, 0.22), mat, 1.0, 0.5, 0.4);
    } else if (p === 'flasks') {
      add(new THREE.BoxGeometry(1.2, 0.12, 0.7), stone, 0, 0.45, 0);
      add(new THREE.CylinderGeometry(0.1, 0.12, 0.35, 6), mat, -0.3, 0.7, 0);
      add(new THREE.SphereGeometry(0.12, 6, 6), mat, 0.25, 0.7, 0.1);
    } else if (p === 'arch') {
      add(new THREE.TorusGeometry(0.9, 0.1, 6, 14, Math.PI), stone, 0, 0.9, 0);
    } else if (p === 'crack') {
      add(new THREE.BoxGeometry(2.2, 0.06, 0.18), mat, 0, 0.05, 0);
      add(new THREE.BoxGeometry(0.16, 0.06, 1.4), mat, 0.3, 0.05, 0.2);
    } else if (p === 'planks') {
      for (let i = -1; i <= 1; i++) add(new THREE.BoxGeometry(0.28, 0.08, 2.4), stone, i * 0.4, 0.2, 0);
      add(new THREE.BoxGeometry(2.2, 0.08, 1.6), dark, 0, 0.02, 0);
    } else if (p === 'coffin') {
      add(new THREE.BoxGeometry(0.8, 0.4, 2.0), stone, 0, 0.25, 0);
      add(new THREE.BoxGeometry(0.7, 0.1, 1.8), mat, 0, 0.48, 0);
    } else if (p === 'orb') {
      add(new THREE.OctahedronGeometry(0.35, 0), mat, 0, 1.15, 0);
      add(new THREE.TorusGeometry(0.55, 0.04, 6, 16), stone, 0, 1.15, 0).rotation.x = Math.PI / 2;
    } else if (p === 'hood') {
      add(new THREE.ConeGeometry(0.38, 0.7, 7), stone, 0, 1.15, 0);
      add(new THREE.CylinderGeometry(0.28, 0.4, 0.7, 7), dark, 0, 0.45, 0);
    } else if (p === 'bars') {
      for (let i = -2; i <= 2; i++) add(new THREE.CylinderGeometry(0.05, 0.05, 1.5, 5), mat, i * 0.28, 0.75, 0);
      add(new THREE.BoxGeometry(1.5, 0.08, 0.08), stone, 0, 1.45, 0);
    } else if (p === 'sleeper') {
      add(new THREE.BoxGeometry(1.6, 0.45, 0.8), stone, 0, 0.28, 0);
      add(new THREE.SphereGeometry(0.28, 8, 8), dark, 0.7, 0.45, 0);
    } else if (p === 'clock') {
      add(new THREE.TorusGeometry(0.7, 0.08, 6, 18), mat, 0, 1.2, 0);
      add(new THREE.BoxGeometry(0.08, 0.55, 0.08), stone, 0, 1.35, 0);
    } else if (p === 'tower') {
      add(new THREE.CylinderGeometry(0.35, 0.55, 2.4, 7), stone, 0, 1.2, 0);
      add(new THREE.ConeGeometry(0.4, 0.45, 7), mat, 0, 2.5, 0);
    } else if (p === 'moths') {
      for (let i = 0; i < 8; i++) add(new THREE.PlaneGeometry(0.28, 0.16), mat, Math.cos(i) * 1.1, 0.8 + (i % 3) * 0.25, Math.sin(i) * 1.1);
    } else if (p === 'huts') {
      add(new THREE.BoxGeometry(0.7, 0.45, 0.6), stone, -0.8, 0.25, 0);
      add(new THREE.BoxGeometry(0.55, 0.7, 0.5), stone, 0.7, 0.35, 0.2);
      add(new THREE.ConeGeometry(0.45, 0.35, 4), mat, -0.8, 0.62, 0);
      add(new THREE.ConeGeometry(0.38, 0.3, 4), mat, 0.7, 0.8, 0.2);
    } else if (p === 'puddle') {
      add(new THREE.CylinderGeometry(1.3, 1.3, 0.06, 12), dark, 0, 0.04, 0);
      for (let i = 0; i < 4; i++) add(new THREE.SphereGeometry(0.16, 6, 6), mat, Math.cos(i) * 0.5, 0.16, Math.sin(i) * 0.5);
    }
    worldGroup.add(grp);
    return grp;
  }

  function generateProceduralFloor(rng, floorNum, floorEvents = [], party = 1, modules = null) {
    const mapCfg = Cfg.MAP || {};
    const CELL = mapCfg.cell || 22;
    const targetRooms = (mapCfg.baseRooms || 9) + floorNum * (mapCfg.roomsPerFloor || 1);
    const grid = new Map();
    const roomsList = [];
    const edges = [];

    const keyOf = (gx, gz) => `${gx},${gz}`;
    const addRoomCell = (gx, gz) => {
      const rm = {
        idx: roomsList.length,
        gx,
        gz,
        x: gx * CELL,
        z: gz * CELL,
        w: mapCfg.roomW || 15,
        h: mapCfg.roomH || 15,
        type: 'combat',
        visited: gx === 0 && gz === 0,
        neighbors: []
      };
      grid.set(keyOf(gx, gz), rm);
      roomsList.push(rm);
      return rm;
    };

    const startRoom = addRoomCell(0, 0);
    startRoom.type = 'start';

    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    let safety = 0;
    while (roomsList.length < targetRooms && safety < 160) {
      safety++;
      const base = rng.pick(roomsList);
      const [dx, dz] = rng.pick(dirs);
      const nx = base.gx + dx;
      const nz = base.gz + dz;
      const reach = mapCfg.gridReach || 5;
      if (Math.abs(nx) > reach || Math.abs(nz) > reach) continue;
      if (!grid.has(keyOf(nx, nz))) {
        const nextRoom = addRoomCell(nx, nz);
        edges.push([base, nextRoom]);
        base.neighbors.push(nextRoom);
        nextRoom.neighbors.push(base);
      }
    }

    // BFS on the spanning tree FIRST so bossRoom has a single guaranteed entrance corridor
    const distMap = new Map([[startRoom.idx, 0]]);
    const parentMap = new Map();
    const queue = [startRoom];
    while (queue.length > 0) {
      const cur = queue.shift();
      const d = distMap.get(cur.idx);
      for (const nb of cur.neighbors) {
        if (!distMap.has(nb.idx)) {
          distMap.set(nb.idx, d + 1);
          parentMap.set(nb.idx, cur);
          queue.push(nb);
        }
      }
    }

    // Pick Boss room = farthest room (guaranteed leaf with 1 entrance corridor)
    let bossRoom = roomsList[roomsList.length - 1];
    let bestDist = -1;
    for (const r of roomsList) {
      const d = distMap.get(r.idx) || 0;
      if (d > bestDist) {
        bestDist = d;
        bossRoom = r;
      }
    }
    bossRoom.type = 'boss';
    bossRoom.w = 15;
    bossRoom.h = 15;

    // Add 1-2 loop connections between adjacent non-boss rooms
    const edgeSet = new Set(edges.map(([a, b]) => `${Math.min(a.idx, b.idx)}-${Math.max(a.idx, b.idx)}`));
    let loopsAdded = 0;
    for (let i = 0; i < roomsList.length && loopsAdded < 2; i++) {
      const a = roomsList[i];
      if (a.idx === bossRoom.idx) continue;
      for (const [dx, dz] of dirs) {
        const b = grid.get(keyOf(a.gx + dx, a.gz + dz));
        if (!b || b.idx <= a.idx || b.idx === bossRoom.idx) continue;
        const ek = `${a.idx}-${b.idx}`;
        if (!edgeSet.has(ek) && rng.next() < 0.32) {
          edgeSet.add(ek);
          edges.push([a, b]);
          a.neighbors.push(b);
          b.neighbors.push(a);
          loopsAdded++;
          break;
        }
      }
    }

    // Assign special rooms from remaining candidates
    let candidates = roomsList.filter((r) => r.idx !== startRoom.idx && r.idx !== bossRoom.idx);
    // Shuffle deterministically
    for (let i = candidates.length - 1; i > 0; i--) {
      const j = rng.int(0, i);
      const tmp = candidates[i];
      candidates[i] = candidates[j];
      candidates[j] = tmp;
    }

    const puzzleEvId = (floorEvents || []).find((id) => id.startsWith('puzzle_'));
    const combatEvIds = (floorEvents || []).filter((id) => !id.startsWith('puzzle_'));

    let puzzleRoom = null;
    const bossParent = parentMap.get(bossRoom.idx);
    if (puzzleEvId && bossParent && bossParent.idx !== startRoom.idx) {
      puzzleRoom = bossParent;
      candidates = candidates.filter((c) => c.idx !== puzzleRoom.idx);
      puzzleRoom.type = 'puzzle';
      puzzleRoom.eventId = puzzleEvId;
      puzzleRoom.w = 13.5;
      puzzleRoom.h = 13.5;
    }

    const assignRoom = (type, preferLeaf) => {
      if (candidates.length === 0) return null;
      let pickIdx = 0;
      if (preferLeaf) {
        const leafIdx = candidates.findIndex((c) => c.neighbors.length === 1);
        if (leafIdx !== -1) pickIdx = leafIdx;
      }
      const rm = candidates.splice(pickIdx, 1)[0];
      rm.type = type;
      rm.w = 12;
      rm.h = 12;
      return rm;
    };

    const treasureRoom = assignRoom('treasure', true);
    const chronicleRoom = assignRoom('chronicle', false);
    const campfireRoom = assignRoom('campfire', false);

    const eventRooms = [];
    combatEvIds.forEach((evId) => {
      const er = assignRoom('event', false);
      if (er) {
        er.eventId = evId;
        er.w = 13.5;
        er.h = 13.5;
        eventRooms.push(er);
      }
    });

    const combatQuota = Math.max(2, party);
    let combats = 0;
    candidates.forEach((r, idx) => {
      const wantFight = combats < combatQuota && (idx % 3 === 0 || rng.next() < 0.28);
      if (wantFight) {
        combats += 1;
        r.type = (idx % 2 === 1) ? 'ambush' : 'combat';
      } else {
        const kind = pickRoomKind(rng, floorNum, party, modules);
        r.type = 'site';
        r.siteId = kind ? kind.id : null;
      }
      r.w = rng.pick([11.5, 12.5, 14]);
      r.h = rng.pick([11.5, 12.5, 14]);
    });

    // Build corridors between connected rooms
    const visualCorridors = [];
    const logicalCorridors = [];
    const corridorBetween = (a, b) => {
      if (a.gz === b.gz) {
        const west = a.gx < b.gx ? a : b;
        const east = a.gx < b.gx ? b : a;
        const x1 = west.x + west.w * 0.5;
        const x2 = east.x - east.w * 0.5;
        const cw = x2 - x1;
        const cx = (x1 + x2) * 0.5;
        return { cx, cz: west.z, vw: cw, vh: 4.8, lw: cw + 4.4, lh: 4.8 };
      } else {
        const north = a.gz < b.gz ? a : b;
        const south = a.gz < b.gz ? b : a;
        const z1 = north.z + north.h * 0.5;
        const z2 = south.z - south.h * 0.5;
        const ch = z2 - z1;
        const cz = (z1 + z2) * 0.5;
        return { cx: north.x, cz, vw: 4.8, vh: ch, lw: 4.8, lh: ch + 4.4 };
      }
    };

    edges.forEach(([a, b]) => {
      const c = corridorBetween(a, b);
      visualCorridors.push({ x: c.cx, z: c.cz, w: c.vw, h: c.vh, isHorizontal: a.gz === b.gz, roomA: a, roomB: b });
      logicalCorridors.push({ x: c.cx, z: c.cz, w: c.lw, h: c.lh });
    });

    // Build BFS waypoint path from start -> boss for AI Hero in Overlord Tactical mode
    const roomChain = [];
    let cur = bossRoom;
    while (cur) {
      roomChain.unshift(cur);
      cur = parentMap.get(cur.idx);
    }
    const bfsWaypoints = [];
    for (let i = 0; i < roomChain.length; i++) {
      const r = roomChain[i];
      if (i > 0) {
        const c = corridorBetween(roomChain[i - 1], r);
        bfsWaypoints.push(new THREE.Vector3(c.cx, 0, c.cz));
      }
      bfsWaypoints.push(new THREE.Vector3(r.x, 0, r.z));
    }

    return {
      rooms: roomsList,
      edges,
      visualCorridors,
      logicalCorridors,
      bossRoom,
      treasureRoom,
      chronicleRoom,
      campfireRoom,
      puzzleRoom,
      eventRooms,
      bfsWaypoints
    };
  }

  function spawnBossExitInteractables(G) {
    if (!G.bossRoom) return;
    const br = G.bossRoom;
    addInteractable(G, 'stairs', new THREE.Vector3(br.x + 3.1, 0, br.z), 0x38bdf8, `Bajar al Piso ${G.floor + 1} (-1 Ración)`);
    addInteractable(G, 'extract', new THREE.Vector3(br.x - 3.1, 0, br.z), 0x22c55e, 'Altar de Extracción (Guardar Equipo)');
  }

  function buildFloorGeometry(G, floorNum, callbacks) {
    const worldGroup = Gfx.getWorldGroup();
    const scene = Gfx.getScene();
    const lights = Gfx.getLights();
    const quality = Gfx.getQuality();

    Gfx.disposeGroup(worldGroup);
    Gfx.clearVFX();
    torchVisuals = [];
    torchLights = [];
    grassTufts = [];
    ashPoints = null;
    lavaMesh = null;

    const baseSeed = (G.runSeedInt || 123456) ^ Math.imul(floorNum, 2654435761);
    const rng = Cfg.createRNG(baseSeed);

    G.floor = floorNum;
    G.rooms = [];
    G.walkRects = [];
    G.walls = [];
    G.enemies = [];
    G.traps = [];
    G.interactables = [];
    G.projectiles = [];
    G.hazards = [];
    G.telegraphs = [];
    G.lootDrops = [];
    G.activeLoot = null;
    G.boss = null;
    G.bossDefeated = false;
    G.activeTrap = null;
    G.fallTimer = 0;
    G.bossRoom = null;
    G.bfsWaypoints = [];
    G.bfsWaypointIdx = 0;
    G.dungeonEvents = [];
    G.gates = [];
    G.bannerOverrideTimer = 0;
    G.bannerOverrideData = null;

    const baseFDef = Cfg.FLOORS[floorNum - 1];
    const subPool = Cfg.BIOME_SUBTHEMES && Cfg.BIOME_SUBTHEMES[floorNum];
    const subTheme = subPool ? rng.pick(subPool) : null;
    const fDef = subTheme ? { ...baseFDef, ...subTheme } : { ...baseFDef };
    G.floorThemeName = fDef.name;

    scene.background = new THREE.Color(fDef.fogCol);
    scene.fog = new THREE.FogExp2(fDef.fogCol, fDef.fogDensity);
    if (lights.hemiLight) {
      lights.hemiLight.color.setHex(fDef.ambientSky);
      lights.hemiLight.groundColor.setHex(fDef.ambientGround);
    }
    if (lights.heroTorch) {
      lights.heroTorch.color.setHex(fDef.lightCol);
    }

    const texPack = Gfx.getBiomeTextures(floorNum, quality.texSize, subTheme);
    const glowTex = Gfx.getGlowSpriteTexture();

    const makeFloorMat = (rx, rz) => {
      const mMap = texPack.floorMap.clone();
      mMap.repeat.set(rx, rz);
      mMap.needsUpdate = true;
      const mBump = texPack.floorBump.clone();
      mBump.repeat.set(rx, rz);
      mBump.needsUpdate = true;
      const mRough = texPack.floorRough.clone();
      mRough.repeat.set(rx, rz);
      mRough.needsUpdate = true;
      return Gfx.makeToonMat(0xffffff, {
        map: mMap,
        bumpMap: mBump,
        bumpScale: 0.075,
        roughnessMap: mRough,
        roughness: 0.88
      });
    };

    const wallMat = Gfx.makeToonMat(0xffffff, {
      map: texPack.wallMap,
      bumpMap: texPack.wallBump,
      bumpScale: 0.06
    });
    const trimMat = Gfx.makeToonMat(fDef.trimCol);
    const skirtMat = Gfx.makeToonMat(0x161417);

    const isFinal = floorNum === 4;
    if (G.mode === 'overlord') {
      G.overlordPhase = isFinal ? 'avatar' : 'tactical';
    }

    if (isFinal) {
      // Floor 4: Procedural Pillar Sanctum over Animated Magma Abyss
      const arenaMat = makeFloorMat(6, 6);
      const arena = new THREE.Mesh(new THREE.CylinderGeometry(16, 16.5, 0.7, 36), arenaMat);
      arena.position.y = -0.35;
      arena.receiveShadow = true;
      worldGroup.add(arena);

      const trimRing = new THREE.Mesh(new THREE.TorusGeometry(16.05, 0.28, 8, 48), trimMat);
      trimRing.rotation.x = Math.PI / 2;
      trimRing.position.y = 0.02;
      worldGroup.add(trimRing);

      G.rooms.push({ x: 0, z: 0, w: 31, h: 31, type: 'boss', visited: true });

      const pillarCount = rng.pick([5, 6, 8]);
      const startAng = rng.range(0, Math.PI / pillarCount);
      const pRadius = rng.range(10.0, 11.8);
      for (let i = 0; i < pillarCount; i++) {
        const ang = startAng + (i / pillarCount) * Math.PI * 2;
        const px = Math.cos(ang) * pRadius;
        const pz = Math.sin(ang) * pRadius;
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.1, 5.4, 8), wallMat);
        pillar.position.set(px, 2.7, pz);
        pillar.castShadow = true;
        pillar.receiveShadow = true;
        worldGroup.add(pillar);

        const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 0.92, 0.35, 8), trimMat);
        cap.position.set(px, 5.4, pz);
        worldGroup.add(cap);

        G.walls.push({ x: px, z: pz, hw: 1.05, hh: 1.05, radius: 1.08 });
        createTorchAssembly(worldGroup, px * 0.84, pz * 0.84, fDef.lightCol, wallMat, trimMat, glowTex);
      }

      const mTex = Gfx.getMagmaTexture();
      mTex.repeat.set(5, 5);
      lavaMesh = new THREE.Mesh(
        new THREE.RingGeometry(15.6, 32, 48),
        new THREE.MeshBasicMaterial({ map: mTex, color: 0xff7b29, side: THREE.DoubleSide })
      );
      lavaMesh.rotation.x = -Math.PI / 2;
      lavaMesh.position.y = -0.85;
      worldGroup.add(lavaMesh);

      if (G.mode === 'overlord') {
        G.avatarMaxHp = G.overlordType.avatarHp;
        G.avatarHp = G.avatarMaxHp;
        callbacks.spawnPlayer(new THREE.Vector3(0, 0, -7), true);
        callbacks.spawnInvaderHeroes();
      } else {
        callbacks.spawnPlayer(new THREE.Vector3(0, 0, 10), false);
        callbacks.spawnBoss(new THREE.Vector3(0, 0, -5), fDef, rng);
      }
    } else {
      // Floors 1-3: Procedural Graph Dungeon
      const floorEvents = (G.floorEventPlan && G.floorEventPlan[floorNum]) ? G.floorEventPlan[floorNum] : [];
      const gen = generateProceduralFloor(rng, floorNum, floorEvents, G.partySize || 1, G.modules || null);
      G.bossRoom = gen.bossRoom;
      G.bfsWaypoints = gen.bfsWaypoints;
      G.bfsWaypointIdx = 1;

      gen.rooms.forEach((r) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(r.w, 0.5, r.h), makeFloorMat(r.w / 4, r.h / 4));
        m.position.set(r.x, -0.25, r.z);
        m.receiveShadow = true;
        worldGroup.add(m);
        addSkirt(worldGroup, r.x, r.z, r.w, r.h, skirtMat);
        if (!r.visited) {
          const fogMat = new THREE.MeshBasicMaterial({
            color: fDef.fogCol,
            transparent: true,
            opacity: 0.94,
            depthWrite: false
          });
          const fogMesh = new THREE.Mesh(new THREE.BoxGeometry(r.w + 0.8, 4.4, r.h + 0.8), fogMat);
          fogMesh.position.set(r.x, 2.0, r.z);
          worldGroup.add(fogMesh);
          r.fogMesh = fogMesh;
          r.fogOpacity = 0.94;
        }
        G.rooms.push(r);
        G.walkRects.push({ x: r.x, z: r.z, w: r.w, h: r.h });
      });

      gen.visualCorridors.forEach((c) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(c.w, 0.495, c.h), makeFloorMat(Math.max(1, c.w / 3), Math.max(1, c.h / 3)));
        m.position.set(c.x, -0.25, c.z);
        m.receiveShadow = true;
        worldGroup.add(m);
        addSkirt(worldGroup, c.x, c.z, c.w, c.h, skirtMat);
        G.rooms.push({ x: c.x, z: c.z, w: c.w, h: c.h, type: 'corridor', visited: false });
      });

      gen.logicalCorridors.forEach((lc) => G.walkRects.push(lc));

      buildPerimeterWalls(worldGroup, G.walkRects, texPack, fDef);
      buildArchways(worldGroup, gen.visualCorridors, wallMat, trimMat);
      createBiomeProps(worldGroup, gen.rooms, floorNum, wallMat, trimMat, fDef, rng, G);

      // Room torches
      gen.rooms.forEach((r) => {
        createTorchAssembly(
          worldGroup,
          r.x - r.w * 0.5 + 1.35,
          r.z - r.h * 0.5 + 1.35,
          fDef.lightCol,
          wallMat,
          trimMat,
          glowTex
        );
      });

      callbacks.spawnPlayer(new THREE.Vector3(0, 0, 0), false);

      // Interactables in procedural rooms
      if (gen.chronicleRoom) {
        const crRoll = rng.next();
        if (crRoll < 0.34) {
          addInteractable(G, 'shrine', new THREE.Vector3(gen.chronicleRoom.x, 0, gen.chronicleRoom.z), 0xfacc15, 'Santuario (Ofrenda / Bendición)');
        } else if (crRoll < 0.67) {
          addInteractable(G, 'tomb', new THREE.Vector3(gen.chronicleRoom.x, 0, gen.chronicleRoom.z), 0x818cf8, 'Tumba Antigua (Prueba [◎])');
        } else {
          addInteractable(G, 'chronicle', new THREE.Vector3(gen.chronicleRoom.x, 0, gen.chronicleRoom.z), 0xa855f7, 'Altar de Crónica');
        }
      }
      if (gen.campfireRoom) {
        addInteractable(G, 'campfire', new THREE.Vector3(gen.campfireRoom.x, 0, gen.campfireRoom.z), 0xf97316, 'Hoguera (Descansar / Reponer)');
        addInteractable(G, 'merchant', new THREE.Vector3(gen.campfireRoom.x + 3.0, 0, gen.campfireRoom.z + 2.8), 0xfacc15, 'Mercader del Concilio (Comprar / Vender)');
      }
      gen.rooms.forEach((r) => {
        if (r.type !== 'site' || !r.siteId) return;
        const Lore = window.Abismo.Lore;
        const kind = (Cfg.ROOM_KINDS || []).find((k) => k.id === r.siteId) || (Lore && Lore.placeById(r.siteId));
        if (!kind) return;
        createRoomScenery(worldGroup, r, kind);
        addInteractable(
          G,
          'site',
          new THREE.Vector3(r.x, 0, r.z + Math.min(1.6, r.h * 0.12)),
          kind.color || 0xf97316,
          kind.name,
          { siteId: kind.id }
        );
      });

      if (floorNum < 4 && window.Abismo.Lore) {
        const ecoN = (Cfg.LORE && Cfg.LORE.ecosPerFloor) || 2;
        const hosts = gen.rooms.filter((r) => r.type !== 'boss' && r.type !== 'start');
        for (let i = 0; i < ecoN && hosts.length; i++) {
          const r = hosts.splice(rng.int(0, hosts.length - 1), 1)[0];
          addInteractable(G, 'eco', new THREE.Vector3(r.x + 1.5, 0, r.z - 1.1), 0xe7e5e4, 'Eco', {});
        }
        addInteractable(G, 'eco', new THREE.Vector3(1.5, 0, 0.6), 0xe7e5e4, 'Eco del brocal', {});
      }
      if (G.modules && G.modules.ladera) {
        addInteractable(G, 'peso', new THREE.Vector3(-1.4, 0, 1.2), 0xf97316, 'Poste del peso', {});
      }
      if (floorNum >= 3 || (G.modules && G.modules.ladera)) {
        const ashMat = new THREE.MeshStandardMaterial({ color: 0x44403c, emissive: 0x7c2d12, emissiveIntensity: 0.25, roughness: 0.8 });
        gen.rooms.forEach((r) => {
          if (r.type === 'boss') return;
          const spire = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.6, 5), ashMat);
          spire.position.set(r.x + r.w * 0.28, 0.8, r.z - r.h * 0.28);
          spire.castShadow = true;
          worldGroup.add(spire);
        });
      }

      if (gen.treasureRoom) {
        addInteractable(G, 'chest', new THREE.Vector3(gen.treasureRoom.x, 0, gen.treasureRoom.z), 0xfbbf24, 'Cofre Rúnico (Botín)');
        const affixKeys = Object.keys(Cfg.ENEMY_AFFIXES);
        const eliteArch = rng.pick(['stalker', 'brute', 'acolyte']);
        callbacks.spawnEnemy(new THREE.Vector3(gen.treasureRoom.x + 2.5, 0, gen.treasureRoom.z + 1.8), floorNum, {
          archetype: eliteArch,
          affix: Cfg.ENEMY_AFFIXES[rng.pick(affixKeys)],
          variantSeed: rng.int(1, 9999)
        });
      }

      // Room-Advancement Puzzle Room & Sealed Boss Corridor Gate
      if (gen.puzzleRoom) {
        const pr = gen.puzzleRoom;
        const gateCorridor = gen.visualCorridors.find((c) =>
          (c.roomA === gen.bossRoom && c.roomB === pr) || (c.roomB === gen.bossRoom && c.roomA === pr)
        );
        if (gateCorridor) {
          const eventUid = `pz_${floorNum}_${pr.idx}`;
          const gateWall = {
            x: gateCorridor.x,
            z: gateCorridor.z,
            hw: gateCorridor.isHorizontal ? 0.42 : 2.45,
            hh: gateCorridor.isHorizontal ? 2.45 : 0.42,
            disabled: false,
            isGate: true
          };
          G.walls.push(gateWall);

          if (pr.eventId === 'puzzle_runes') {
            const sequence = [...Cfg.PUZZLE_RUNES];
            for (let i = sequence.length - 1; i > 0; i--) {
              const j = rng.int(0, i);
              const tmp = sequence[i];
              sequence[i] = sequence[j];
              sequence[j] = tmp;
            }
            const gateParts = createGateMesh(gateCorridor, 0x38bdf8, [0x334155, 0x334155, 0x334155]);
            worldGroup.add(gateParts.grp);
            const gateObj = {
              ...gateParts,
              x: gateCorridor.x,
              z: gateCorridor.z,
              isHorizontal: gateCorridor.isHorizontal,
              color: '#38bdf8',
              wall: gateWall,
              opened: false,
              aiUnlockTimer: 0
            };
            G.gates.push(gateObj);

            createEventFloorDecor(worldGroup, pr, 'puzzle_runes', '#38bdf8');

            // Hide cryptic clue tablet in a separate room on the floor
            const clueRoom = gen.campfireRoom || gen.treasureRoom || gen.rooms[0];
            if (clueRoom) {
              addInteractable(
                G,
                'rune_tablet',
                new THREE.Vector3(clueRoom.x - 3.2, 0, clueRoom.z - 2.6),
                0x38bdf8,
                'Inscripción Antigua',
                { clueText: `«Primero despierta ${sequence[0].clue}; después le sigue ${sequence[1].clue}...»` }
              );
            }

            const offsets = [[-3.4, -3.1], [3.4, -3.1], [0, 3.3]];
            for (let i = offsets.length - 1; i > 0; i--) {
              const j = rng.int(0, i);
              const tmp = offsets[i];
              offsets[i] = offsets[j];
              offsets[j] = tmp;
            }
            const pedestals = sequence.map((rDef, k) => {
              const [ox, oz] = offsets[k];
              return addInteractable(
                G,
                'rune_pedestal',
                new THREE.Vector3(pr.x + ox, 0, pr.z + oz),
                rDef.color,
                `Tocar Runa ${rDef.name}`,
                { runeId: rDef.id, runeName: rDef.name, runeHex: rDef.hex, eventUid }
              );
            });

            G.dungeonEvents.push({
              uid: eventUid,
              id: 'puzzle_runes',
              kind: 'puzzle',
              room: pr,
              gate: gateObj,
              sequence,
              pedestals,
              progress: 0,
              solved: false
            });
          } else {
            // puzzle_plates
            const gateParts = createGateMesh(gateCorridor, 0xf97316, [0xf97316, 0xf97316, 0xf97316]);
            worldGroup.add(gateParts.grp);
            const gateObj = {
              ...gateParts,
              x: gateCorridor.x,
              z: gateCorridor.z,
              isHorizontal: gateCorridor.isHorizontal,
              color: '#fb923c',
              wall: gateWall,
              opened: false,
              aiUnlockTimer: 0
            };
            G.gates.push(gateObj);

            createEventFloorDecor(worldGroup, pr, 'puzzle_plates', '#fb923c');
            const plateOffsets = [[-3.4, -2.8], [3.4, -2.8], [0, 3.2]];
            const plates = plateOffsets.map(([ox, oz]) => {
              const pPos = new THREE.Vector3(pr.x + ox, 0, pr.z + oz);
              const pMesh = createPressurePlateMesh(0xf97316);
              pMesh.grp.position.copy(pPos);
              worldGroup.add(pMesh.grp);
              return { pos: pPos, lit: false, ...pMesh };
            });

            G.dungeonEvents.push({
              uid: eventUid,
              id: 'puzzle_plates',
              kind: 'puzzle',
              room: pr,
              gate: gateObj,
              plates,
              timer: 0,
              maxTimer: 9.5,
              solved: false,
              guardiansSpawned: false
            });
          }
        }
      }

      // Dynamic Combat Event Rooms
      if (gen.eventRooms && gen.eventRooms.length > 0) {
        gen.eventRooms.forEach((er) => {
          const evDef = Cfg.DUNGEON_EVENTS[er.eventId] || Cfg.DUNGEON_EVENTS.zombie_horde;
          const riftMesh = createEventFloorDecor(worldGroup, er, er.eventId, evDef.hexCol);
          G.dungeonEvents.push({
            uid: `ev_${floorNum}_${er.idx}`,
            id: er.eventId,
            kind: 'combat',
            room: er,
            state: 'waiting',
            wavesLeft: er.eventId === 'zombie_horde' ? 1 : 0,
            riftMesh,
            pulseTimer: 3.0,
            seedBase: rng.int(1, 99999)
          });
        });
      }

      // Procedural Trapdoors placed in unlocked corridors
      const trapCorridors = gen.visualCorridors.filter((c) => !G.gates.some((g) => Math.hypot(g.x - c.x, g.z - c.z) < 1.0));
      const trapCount = Math.min(7, Math.max((Cfg.MAP && Cfg.MAP.trapMin) || 4, Math.floor(trapCorridors.length / 2)));
      for (let t = 0; t < trapCount && trapCorridors.length > 0; t++) {
        const idx = rng.int(0, trapCorridors.length - 1);
        const tc = trapCorridors.splice(idx, 1)[0];
        const ox = tc.isHorizontal ? 0 : rng.range(-0.7, 0.7);
        const oz = tc.isHorizontal ? rng.range(-0.7, 0.7) : 0;
        const kinds = ['pua', 'dardos', 'brasa', 'foso', 'pendulo', 'hollin', 'runa', 'red', 'rocas'];
        addTrapdoor(G, new THREE.Vector3(tc.x + ox, 0, tc.z + oz), rng.pick(kinds));
      }
      if (floorNum === 1) {
        addTrapdoor(G, new THREE.Vector3(5.6, 0, 0.15), 'pua');
        addTrapdoor(G, new THREE.Vector3(-5.4, 0, 0.8), 'brasa');
        addTrapdoor(G, new THREE.Vector3(0.4, 0, 5.2), 'dardos');
      }
      if (typeof location !== 'undefined' && /(?:^|[?&])debug=trampas(?:&|$)/.test(location.search)) {
        G.traps.forEach((tr) => { if (tr.mesh && tr.mesh.parent) tr.mesh.parent.remove(tr.mesh); });
        G.traps.length = 0;
        const row = ['pendulo', 'red', 'rocas', 'pua', 'dardos', 'brasa', 'hollin', 'runa', 'foso'];
        row.forEach((kindName, i) => {
          addTrapdoor(G, new THREE.Vector3(3.4 + i * 3.1, 0, 0), kindName);
          G.traps[G.traps.length - 1].revealed = true;
        });
        updateTrapVisuals(G);
      }

      // Procedural Enemy Encounters in standard Combat / Ambush rooms (excluding eventOnly creatures)
      const affixList = Object.values(Cfg.ENEMY_AFFIXES);
      const validArch = Object.values(Cfg.ENEMY_ARCHETYPES).filter((a) => a.minFloor <= floorNum && !a.eventOnly);
      gen.rooms.forEach((r) => {
        if (r.type !== 'combat' && r.type !== 'ambush') return;
        const packStyle = rng.pick(['mixed', 'swarm_pack', 'heavy_guard']);
        let specs = [];
        if (packStyle === 'swarm_pack') {
          const nSw = 3 + Math.min(2, floorNum);
          for (let k = 0; k < nSw; k++) specs.push('swarm');
          if (floorNum >= 2) specs.push('pyre');
        } else if (packStyle === 'heavy_guard') {
          specs.push('brute', 'acolyte', 'stalker');
          if (floorNum >= 2) specs.push(rng.pick(['stalker', 'acolyte']));
        } else {
          const count = 2 + floorNum;
          for (let k = 0; k < count; k++) specs.push(rng.pick(validArch).id);
        }
        const extraPlayers = Math.max(0, (G.partySize || 1) - 1);
        const extraN = extraPlayers * ((Cfg.MAP && Cfg.MAP.extraEnemiesPerExtraPlayer) || 1);
        for (let k = 0; k < extraN; k++) specs.push(rng.pick(validArch).id);

        const hasElite = rng.next() < (r.type === 'ambush' ? 0.65 : 0.4);
        const eliteIdx = hasElite ? rng.int(0, specs.length - 1) : -1;

        specs.forEach((archId, k) => {
          const ang = (k / specs.length) * Math.PI * 2 + rng.range(0, 0.8);
          const rad = rng.range(1.6, Math.min(r.w, r.h) * 0.28);
          const ex = r.x + Math.cos(ang) * rad;
          const ez = r.z + Math.sin(ang) * rad;
          const isSpecial = k === eliteIdx;
          callbacks.spawnEnemy(new THREE.Vector3(ex, 0, ez), floorNum, {
            archetype: archId,
            affix: isSpecial ? rng.pick(affixList) : null,
            eliteTable: isSpecial ? ((archId === 'goblin' || archId === 'brute') ? 'saqueador_abismo' : 'eco_vacio') : null,
            variantSeed: rng.int(1, 9999)
          });
        });
      });

      const sealHost = gen.rooms.find((r) => r.type === 'combat') || gen.rooms[0];
      if (sealHost && Cfg.CLASS && Cfg.CLASS.seals) {
        const sealIds = Object.keys(Cfg.CLASS.seals);
        const sealId = rng.pick(sealIds);
        const seal = Cfg.CLASS.seals[sealId];
        const heroDef = (Cfg.HERO_CLASSES || []).find((c) => c.id === sealId);
        addInteractable(
          G,
          'class_seal',
          new THREE.Vector3(sealHost.x - 3.4, 0, sealHost.z + 2.6),
          heroDef ? heroDef.color : 0xf97316,
          seal.label,
          { needClass: sealId, hint: seal.hint, sealName: seal.label }
        );
      }
      const cacheHost = gen.rooms.find((r) => r.type === 'ambush') || gen.rooms[0];
      if (cacheHost && cacheHost !== gen.bossRoom) {
        addInteractable(
          G,
          'cache',
          new THREE.Vector3(cacheHost.x + 3.1, 0, cacheHost.z - 2.4),
          0xfbbf24,
          'Alijo de paso (ración y oro)'
        );
      }

      // Procedural Boss in Boss Room
      callbacks.spawnBoss(new THREE.Vector3(gen.bossRoom.x, 0, gen.bossRoom.z), fDef, rng);
    }

    buildTorchPool(worldGroup, fDef, quality.maxRoomLights);
    buildAshSystem(worldGroup, fDef, quality.ashCount);
  }

  function addTrapdoor(G, pos, kind) {
    const worldGroup = Gfx.getWorldGroup();
    const k = kind || 'pua';
    const built = createTrapMesh(k);
    built.grp.position.set(pos.x, 0, pos.z);
    worldGroup.add(built.grp);
    const info = {
      pua: { name: 'Púas', base: 3, color: 0x94a3b8 },
      dardos: { name: 'Dardos', base: 2, color: 0xfbbf24 },
      brasa: { name: 'Chorro de brasa', base: 3, color: 0xf97316 },
      foso: { name: 'Foso', base: 3, color: 0x1c1917 },
      pendulo: { name: 'Péndulo', base: 4, color: 0xe2e8f0 },
      hollin: { name: 'Hollín venenoso', base: 2, color: 0x65a30d },
      runa: { name: 'Runa', base: 1, color: 0xa855f7 },
      red: { name: 'Red', base: 1, color: 0xd6d3d1 },
      rocas: { name: 'Rocas', base: 4, color: 0x78716c }
    }[k] || { name: 'Trampa', base: 2, color: 0xf97316 };
    G.traps.push({
      mesh: built.grp,
      hints: built.hints,
      kind: k,
      name: info.name,
      base: info.base,
      color: info.color,
      pos: pos.clone(),
      mover: built.mover || null,
      revealed: false,
      triggered: false,
      radius: k === 'pendulo' || k === 'rocas' ? 1.15 : 0.92
    });
    updateTrapVisuals(G);
  }

  function createTrapMesh(kind) {
    const grp = new THREE.Group();
    let mover = null;
    const stone = new THREE.MeshStandardMaterial({ color: 0x262b34, roughness: 0.96, metalness: 0.04, flatShading: true });
    const hintMat = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xf97316, emissiveIntensity: 0.12, transparent: true, opacity: 0.035 });
    const warnMat = new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0, side: THREE.DoubleSide });
    const warnRing = new THREE.Mesh(new THREE.RingGeometry(0.58, 0.76, 16), warnMat);
    warnRing.rotation.x = -Math.PI / 2;
    warnRing.position.y = 0.04;
    warnRing.visible = false;
    grp.add(warnRing);
    grp.userData.warnRing = warnRing;
    const hints = [];
    const mark = (mesh) => { hints.push(mesh); grp.add(mesh); return mesh; };
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.56, 0.022, 6), stone);
    plate.position.y = 0.025;
    grp.add(plate);
    if (kind === 'pua') {
      for (let i = 0; i < 5; i++) {
        const s = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.22, 4), hintMat);
        s.position.set(Math.cos(i) * 0.28, 0.08, Math.sin(i) * 0.28);
        mark(s);
      }
    } else if (kind === 'dardos') {
      const slit = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.03, 0.08), hintMat);
      slit.position.y = 0.05;
      mark(slit);
    } else if (kind === 'brasa') {
      const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.05, 8), hintMat);
      vent.position.y = 0.05;
      mark(vent);
    } else if (kind === 'foso') {
      const seam = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.55, 12), hintMat);
      seam.rotation.x = -Math.PI / 2;
      seam.position.y = 0.05;
      mark(seam);
    } else if (kind === 'pendulo') {
      const hanger = new THREE.Group();
      hanger.position.y = 2.15;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.15, 0.22), hintMat);
      blade.position.y = -0.7;
      hanger.add(blade);
      grp.add(hanger);
      hints.push(blade);
      mover = hanger;
    } else if (kind === 'hollin') {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.22, 6, 6), hintMat);
      puff.position.y = 0.2;
      mark(puff);
    } else if (kind === 'runa') {
      const rune = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), hintMat);
      rune.position.y = 0.08;
      mark(rune);
    } else if (kind === 'red') {
      const net = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.7), hintMat);
      net.position.set(0, 0.15, 0);
      net.scale.y = 0.2;
      grp.add(net);
      hints.push(net);
      mover = net;
    } else {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 0), hintMat);
      rock.position.set(0, 1.7, 0);
      grp.add(rock);
      hints.push(rock);
      mover = rock;
    }
    return { grp, hints, mover };
  }

  function updateTrapVisuals(G) {
    const cls = G.heroClass && G.heroClass.id;
    const keen = G.revealTraps || G.mode === 'overlord' || cls === 'rastreacriptas' || cls === 'vigia' || cls === 'centinela' || cls === 'pielcambiante';
    G.traps.forEach((tr) => {
      const isArming = (tr.arming || 0) > 0;
      const canSee = keen || tr.revealed || tr.triggered || isArming;
      if (tr.mesh && tr.mesh.userData && tr.mesh.userData.warnRing) {
        const wr = tr.mesh.userData.warnRing;
        wr.visible = isArming;
        if (isArming) wr.material.opacity = 0.78;
      }
      (tr.hints || []).forEach((h) => {
        if (!h.material) return;
        h.material.opacity = isArming ? 0.98 : (canSee ? (tr.triggered ? 1 : 0.82) : 0.035);
        h.material.emissiveIntensity = isArming ? 1.5 : (canSee ? 0.65 : 0.02);
        if (tr.triggered && tr.kind === 'pua') h.position.y = Math.max(h.position.y, 0.28);
      });
    });
  }

  function addInteractable(G, type, pos, color, label, extra = null) {
    const worldGroup = Gfx.getWorldGroup();
    const mesh = createInteractableMesh(type, color, extra);
    mesh.position.set(pos.x, 0, pos.z);
    worldGroup.add(mesh);
    const obj = { type, pos: pos.clone(), mesh, label, used: false, ...(extra || {}) };
    G.interactables.push(obj);
    return obj;
  }

  function updateWorldAnimations(G, dt, elapsed) {
    if (G.traps) {
      for (let i = 0; i < G.traps.length; i++) {
        const tr = G.traps[i];
        if (!tr.triggered || !tr.mover) continue;
        if (tr.kind === 'pendulo') tr.mover.rotation.z = Math.sin(elapsed * 7) * 1.05;
        else if (tr.kind === 'rocas') tr.mover.position.y += (0.28 - tr.mover.position.y) * Math.min(1, dt * 7);
        else if (tr.kind === 'red') tr.mover.scale.y += (1.35 - tr.mover.scale.y) * Math.min(1, dt * 8);
      }
    }

    // Animate interactables
    for (const it of G.interactables) {
      if (it.used && it.type !== 'rune_pedestal') continue;
      if (it.mesh.userData.spinPart) {
        it.mesh.userData.spinPart.rotation.y += dt * 1.6;
        it.mesh.userData.spinPart.position.y += Math.sin(elapsed * 3.0) * dt * 0.14;
      }
      if (it.mesh.userData.spinRing) {
        it.mesh.userData.spinRing.rotation.z += dt * 2.1;
      }
    }

    // Animate Dungeon Gates sliding open
    if (G.gates) {
      for (const g of G.gates) {
        if (g.opened && g.barsGrp && g.barsGrp.position.y > -3.3) {
          g.barsGrp.position.y = Math.max(-3.3, g.barsGrp.position.y - dt * 4.2);
        }
      }
    }

    // Animate active Arcane Rift Crystals
    if (G.dungeonEvents) {
      for (const ev of G.dungeonEvents) {
        if (ev.riftMesh && ev.state !== 'done') {
          ev.riftMesh.rotation.y += dt * 1.9;
          ev.riftMesh.position.y = 1.55 + Math.sin(elapsed * 2.8) * 0.14;
        }
      }
    }

    // 3D Fog of War shrouds & entity visibility on Floors 1-3
    if (G.floor < 4) {
      const fullReveal = (G.mode === 'overlord' && G.overlordPhase === 'tactical') || G.revealTraps;
      const roomVis = (px, pz) => {
        if (fullReveal) return true;
        for (let i = 0; i < G.rooms.length; i++) {
          const rm = G.rooms[i];
          if (rm.type === 'corridor') continue;
          if (Math.abs(px - rm.x) <= rm.w * 0.5 + 0.5 && Math.abs(pz - rm.z) <= rm.h * 0.5 + 0.5) {
            return !!rm.visited;
          }
        }
        return true;
      };
      for (let i = 0; i < G.rooms.length; i++) {
        const r = G.rooms[i];
        if (!r.fogMesh) continue;
        if (r.visited || fullReveal) {
          r.fogOpacity = Math.max(0, (r.fogOpacity || 0) - dt * 2.8);
          r.fogMesh.material.opacity = r.fogOpacity;
          if (r.fogOpacity <= 0.01) r.fogMesh.visible = false;
        } else {
          r.fogMesh.visible = true;
          r.fogOpacity = 0.94;
          r.fogMesh.material.opacity = 0.94;
        }
      }
      for (let i = 0; i < G.enemies.length; i++) {
        const e = G.enemies[i];
        if (e.rig) e.rig.root.visible = roomVis(e.pos.x, e.pos.z);
      }
      for (let i = 0; i < G.interactables.length; i++) {
        const it = G.interactables[i];
        if (!it.used && it.mesh) it.mesh.visible = roomVis(it.pos.x, it.pos.z);
      }
    }

    // Sway mossy olive grass tufts in gentle cavern wind
    for (let i = 0; i < grassTufts.length; i++) {
      const gt = grassTufts[i];
      if (!gt.group) continue;
      gt.group.rotation.z = Math.sin(elapsed * 2.1 + gt.phase) * 0.13;
      gt.group.rotation.x = Math.cos(elapsed * 1.6 + gt.phase) * 0.06;
    }

    // Animate torches & assign nearest PointLights
    for (let i = 0; i < torchVisuals.length; i++) {
      const tv = torchVisuals[i];
      const f = 0.88 + Math.sin(elapsed * 12 + tv.phase) * 0.16 + Math.sin(elapsed * 21 + tv.phase) * 0.08;
      tv.flameOuter.scale.set(f, 0.85 + f * 0.25, f);
      tv.flameCore.rotation.y += dt * 4;
      tv.sprite.material.opacity = 0.4 + (f - 0.8) * 0.45;
    }

    if (torchLights.length > 0 && G.playerPos) {
      const sorted = torchVisuals
        .map((tv) => ({ tv, d: tv.pos.distanceToSquared(G.playerPos) }))
        .sort((a, b) => a.d - b.d);
      for (let i = 0; i < torchLights.length; i++) {
        if (sorted[i]) {
          const tv = sorted[i].tv;
          torchLights[i].position.copy(tv.pos);
          torchLights[i].intensity = 1.4 + Math.sin(elapsed * 11 + tv.phase) * 0.25;
        }
      }
    }

    // Animate Floor 4 magma
    if (lavaMesh && lavaMesh.material.map) {
      lavaMesh.material.map.offset.x += dt * 0.035;
      lavaMesh.material.map.offset.y += dt * 0.022;
    }

    // Animate Ash / Spores around player
    if (ashPoints && ashPositions && G.playerPos) {
      const px = G.playerPos.x;
      const pz = G.playerPos.z;
      for (let i = 0; i < ashCount; i++) {
        const idx = i * 3;
        ashPositions[idx] += Math.sin(elapsed * 0.8 + i) * dt * 0.45;
        ashPositions[idx + 1] += dt * (0.45 + (i % 5) * 0.12);
        ashPositions[idx + 2] += Math.cos(elapsed * 0.7 + i * 1.3) * dt * 0.45;

        if (ashPositions[idx + 1] > 11.5) ashPositions[idx + 1] = 0.25;
        if (ashPositions[idx] - px > 18) ashPositions[idx] -= 36;
        if (ashPositions[idx] - px < -18) ashPositions[idx] += 36;
        if (ashPositions[idx + 2] - pz > 18) ashPositions[idx + 2] -= 36;
        if (ashPositions[idx + 2] - pz < -18) ashPositions[idx + 2] += 36;
      }
      ashPoints.geometry.attributes.position.needsUpdate = true;
    }
  }

  window.Abismo.World = {
    buildFloorGeometry,
    spawnBossExitInteractables,
    addTrapdoor,
    updateTrapVisuals,
    addInteractable,
    updateWorldAnimations
  };
})();
