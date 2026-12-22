import * as THREE from 'three';
import {
  cloneTexRepeat,
  createBusRouteTexture,
  createCampusSignTexture,
  getPBRTextures,
} from './textures.js';

/**
 * Reusable organic environment builders:
 * sky dome, swaying rain trees & palm trees, rippling reflective lake,
 * instanced outer forest, bus stops, benches, bollards, streetlamps, cars & bicycles.
 */

export function addGroundShadow(parent, x, z, w, d, opacity = 0.45, y = 0.025) {
  const { contactShadow } = getPBRTextures();
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d),
    new THREE.MeshBasicMaterial({
      map: contactShadow,
      transparent: true,
      opacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

export function buildNightSkyDome(worldGroup) {
  const skyGeo = new THREE.SphereGeometry(285, 28, 18);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenith: { value: new THREE.Color('#060c1d') },
      uMid: { value: new THREE.Color('#0e1c38') },
      uHorizon: { value: new THREE.Color('#1a2a47') },
      uMoonDir: { value: new THREE.Vector3(-100, 115, -90).normalize() },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec3 vWorldDir;
      uniform vec3 uZenith;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uMoonDir;
      void main() {
        float h = clamp(vWorldDir.y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.28, h));
        col = mix(col, uZenith, smoothstep(0.22, 0.85, h));
        float moonDot = max(dot(normalize(vWorldDir), uMoonDir), 0.0);
        float halo = pow(moonDot, 16.0) * 0.28 + pow(moonDot, 128.0) * 0.55;
        col += vec3(0.62, 0.78, 1.0) * halo;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  worldGroup.add(skyDome);

  // Glowing soft moon disc
  const moonMesh = new THREE.Mesh(
    new THREE.SphereGeometry(7.2, 20, 16),
    new THREE.MeshBasicMaterial({ color: '#eaf2ff', fog: false })
  );
  moonMesh.position.set(-130, 145, -115);
  worldGroup.add(moonMesh);

  // Multi-sized starfield
  const starGeo = new THREE.BufferGeometry();
  const starPos = [];
  for (let i = 0; i < 650; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(0.18 + Math.random() * 0.82);
    const r = 240 + Math.random() * 30;
    starPos.push(
      r * Math.sin(phi) * Math.cos(theta),
      r * Math.cos(phi),
      r * Math.sin(phi) * Math.sin(theta)
    );
  }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  const stars = new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({
      color: '#e2ecff',
      size: 1.05,
      sizeAttenuation: true,
      fog: false,
      transparent: true,
      opacity: 0.85,
    })
  );
  worldGroup.add(stars);
}

/**
 * Shared reusable material factory for organic foliage & bark
 */
function getFoliageMats() {
  const pbr = getPBRTextures();
  const barkMat = new THREE.MeshStandardMaterial({
    map: cloneTexRepeat(pbr.bark.map, 1, 2.2),
    bumpMap: cloneTexRepeat(pbr.bark.bumpMap, 1, 2.2),
    bumpScale: 0.08,
    roughness: 0.94,
    color: '#6b5748',
  });
  const palmBarkMat = new THREE.MeshStandardMaterial({
    map: cloneTexRepeat(pbr.palmBark.map, 1, 3.2),
    bumpMap: cloneTexRepeat(pbr.palmBark.bumpMap, 1, 3.2),
    bumpScale: 0.12,
    roughness: 0.92,
    color: '#7d6c5d',
  });
  const canopyDark = new THREE.MeshStandardMaterial({
    map: cloneTexRepeat(pbr.foliage.map, 2, 2),
    color: '#214a2d',
    roughness: 0.9,
  });
  const canopyMid = new THREE.MeshStandardMaterial({
    map: cloneTexRepeat(pbr.foliage.map, 2, 2),
    color: '#2c633b',
    roughness: 0.86,
  });
  const canopyLight = new THREE.MeshStandardMaterial({
    map: cloneTexRepeat(pbr.foliage.map, 2, 2),
    color: '#397848',
    roughness: 0.84,
  });
  const frondMat = new THREE.MeshStandardMaterial({
    map: cloneTexRepeat(pbr.foliage.map, 1, 2),
    color: '#2e6b3d',
    roughness: 0.8,
    side: THREE.DoubleSide,
  });
  return { barkMat, palmBarkMat, canopyDark, canopyMid, canopyLight, frondMat };
}

/**
 * Builds an organic swaying tropical Rain Tree (Hujan-hujan).
 */
export function buildRainTreeBuilder(worldGroup, colliders, swayingTrees) {
  const mats = getFoliageMats();
  const lobeGeo = new THREE.IcosahedronGeometry(1, 2);

  return function addRainTree(x, z, scale = 1.0, addCollider = true) {
    const tree = new THREE.Group();
    tree.position.set(x, 0, z);
    tree.scale.setScalar(scale);

    // Flared roots + tapered main trunk
    const rootBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.72, 1.1, 9),
      mats.barkMat
    );
    rootBase.position.y = 0.55;
    rootBase.castShadow = true;
    rootBase.receiveShadow = true;
    tree.add(rootBase);

    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.44, 3.2, 9),
      mats.barkMat
    );
    trunk.position.y = 2.4;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    tree.add(trunk);

    // Branching primary limbs
    const branchAngles = [0.2, 2.1, 3.9, 5.1];
    branchAngles.forEach((a, i) => {
      const len = 2.3 + (i % 2) * 0.6;
      const limb = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.21, len, 7),
        mats.barkMat
      );
      limb.position.set(Math.cos(a) * 0.85, 4.1 + (i % 2) * 0.3, Math.sin(a) * 0.85);
      limb.rotation.z = -Math.cos(a) * 0.72;
      limb.rotation.x = Math.sin(a) * 0.72;
      limb.castShadow = true;
      tree.add(limb);
    });

    // Layered umbrella canopy pivot that sways gently in wind
    const canopyPivot = new THREE.Group();
    canopyPivot.position.y = 4.6;
    const clusters = [
      [0, 1.3, 0, 3.2, 1.45, 3.1, mats.canopyMid],
      [-2.1, 0.5, 1.0, 2.3, 1.25, 2.2, mats.canopyDark],
      [2.1, 0.4, -0.9, 2.4, 1.2, 2.2, mats.canopyDark],
      [0.8, 0.6, 2.1, 2.2, 1.15, 2.1, mats.canopyMid],
      [-1.0, 0.7, -2.0, 2.1, 1.15, 2.0, mats.canopyDark],
      [0.3, 2.0, -0.2, 2.1, 1.05, 2.0, mats.canopyLight],
      [-1.4, 1.5, 0.6, 1.65, 0.9, 1.65, mats.canopyLight],
    ];
    clusters.forEach(([cx, cy, cz, sx, sy, sz, mat]) => {
      const lobe = new THREE.Mesh(lobeGeo, mat);
      lobe.position.set(cx, cy, cz);
      lobe.scale.set(sx, sy, sz);
      lobe.castShadow = true;
      lobe.receiveShadow = true;
      canopyPivot.add(lobe);
    });
    tree.add(canopyPivot);

    addGroundShadow(worldGroup, x, z, 8.2 * scale, 8.2 * scale, 0.42);
    worldGroup.add(tree);

    swayingTrees.push({
      node: canopyPivot,
      phase: (x * 0.13 + z * 0.17) % (Math.PI * 2),
      amp: 0.022,
      speed: 0.85,
    });

    if (addCollider) {
      colliders.push({
        minX: x - 0.52 * scale,
        maxX: x + 0.52 * scale,
        minZ: z - 0.52 * scale,
        maxZ: z + 0.52 * scale,
        enabled: true,
        kind: 'prop',
      });
    }
  };
}

/**
 * Builds an organic curved swaying Malaysian Palm Tree with feathered arched fronds.
 */
export function buildPalmTreeBuilder(worldGroup, colliders, swayingTrees) {
  const mats = getFoliageMats();

  // Build reusable arched palm frond geometry
  const frondGeo = new THREE.PlaneGeometry(0.95, 3.6, 3, 7);
  const fPos = frondGeo.attributes.position;
  for (let i = 0; i < fPos.count; i++) {
    const px = fPos.getX(i);
    const py = fPos.getY(i); // -1.8 .. +1.8
    const t = (py + 1.8) / 3.6; // 0 base -> 1 tip
    const taper = Math.sin(Math.pow(t, 0.72) * Math.PI);
    fPos.setX(i, px * (0.28 + taper * 0.88));
    // Arch upward then droop sharply at tip + subtle V-fold
    const archY = Math.sin(t * Math.PI * 0.85) * 0.75 - Math.pow(t, 2.2) * 1.15 - Math.abs(px) * 0.18;
    fPos.setZ(i, archY);
    fPos.setY(i, t * 3.6);
  }
  frondGeo.computeVertexNormals();

  return function addPalmTree(x, z, scale = 1.0, bendAngle = 0.4, addCollider = true) {
    const tree = new THREE.Group();
    tree.position.set(x, 0, z);
    tree.scale.setScalar(scale);

    const leanX = Math.cos(bendAngle) * 0.85;
    const leanZ = Math.sin(bendAngle) * 0.85;
    const height = 6.6;

    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(leanX * 0.28, height * 0.35, leanZ * 0.28),
      new THREE.Vector3(leanX * 0.72, height * 0.72, leanZ * 0.72),
      new THREE.Vector3(leanX, height, leanZ),
    ]);
    const trunkGeo = new THREE.TubeGeometry(curve, 12, 0.22, 8, false);
    // Taper trunk smoothly toward top
    const tPos = trunkGeo.attributes.position;
    for (let i = 0; i < tPos.count; i++) {
      const y = tPos.getY(i);
      const t = Math.max(0, Math.min(1, y / height));
      const cPt = curve.getPointAt(t);
      const s = THREE.MathUtils.lerp(1.28, 0.72, t);
      tPos.setX(i, cPt.x + (tPos.getX(i) - cPt.x) * s);
      tPos.setZ(i, cPt.z + (tPos.getZ(i) - cPt.z) * s);
    }
    trunkGeo.computeVertexNormals();
    const trunk = new THREE.Mesh(trunkGeo, mats.palmBarkMat);
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    tree.add(trunk);

    const crownPivot = new THREE.Group();
    crownPivot.position.set(leanX, height - 0.1, leanZ);
    const frondCount = 9;
    for (let i = 0; i < frondCount; i++) {
      const a = (i / frondCount) * Math.PI * 2 + (i % 2) * 0.18;
      const frond = new THREE.Mesh(frondGeo, mats.frondMat);
      frond.rotation.order = 'YXZ';
      frond.rotation.y = a;
      frond.rotation.x = Math.PI * 0.34 + (i % 3) * 0.08;
      frond.castShadow = true;
      crownPivot.add(frond);
    }
    // Small coconuts cluster at crown base
    const nutMat = new THREE.MeshStandardMaterial({ color: '#4a321f', roughness: 0.8 });
    for (let i = 0; i < 4; i++) {
      const na = (i / 4) * Math.PI * 2;
      const nut = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), nutMat);
      nut.position.set(Math.cos(na) * 0.22, -0.15, Math.sin(na) * 0.22);
      crownPivot.add(nut);
    }
    tree.add(crownPivot);

    addGroundShadow(worldGroup, x + leanX * 0.3, z + leanZ * 0.3, 4.8 * scale, 4.8 * scale, 0.38);
    worldGroup.add(tree);

    swayingTrees.push({
      node: crownPivot,
      phase: (x * 0.21 + z * 0.11) % (Math.PI * 2),
      amp: 0.048,
      speed: 1.15,
    });

    if (addCollider) {
      colliders.push({
        minX: x - 0.34 * scale,
        maxX: x + 0.34 * scale,
        minZ: z - 0.34 * scale,
        maxZ: z + 0.34 * scale,
        enabled: true,
        kind: 'prop',
      });
    }
  };
}

/**
 * Dense instanced outer forest ring beyond perimeter fence so outdoor world feels expansive.
 */
export function buildOuterForest(worldGroup) {
  const { foliage, bark } = getPBRTextures();
  const count = 130;
  const trunkGeo = new THREE.CylinderGeometry(0.45, 0.72, 6.2, 6);
  const crownGeo = new THREE.IcosahedronGeometry(4.4, 1);

  const trunkMat = new THREE.MeshStandardMaterial({
    map: bark.map,
    color: '#46372b',
    roughness: 0.95,
  });
  const crownMat = new THREE.MeshStandardMaterial({
    map: foliage.map,
    color: '#ffffff',
    roughness: 0.92,
  });

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
  const crowns = new THREE.InstancedMesh(crownGeo, crownMat, count);

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  for (let i = 0; i < count; i++) {
    // Distribute around perimeter beyond ±154m up to ±215m
    const side = i % 4;
    const spread = ((i / count) * 2 - 1) * 190 + Math.sin(i * 17.3) * 14;
    const depth = 154 + ((i * 29) % 52);
    let x = 0;
    let z = 0;
    if (side === 0) { x = spread; z = -depth; }
    else if (side === 1) { x = spread; z = depth; }
    else if (side === 2) { x = -depth; z = spread; }
    else { x = depth; z = spread; }

    // Leave Main Gate avenue slightly open
    if (z > 135 && Math.abs(x) < 18) x += x < 0 ? -24 : 24;

    const s = 0.85 + ((i * 37) % 100) / 160;
    dummy.position.set(x, 3.1 * s, z);
    dummy.scale.set(s, s, s);
    dummy.rotation.y = (i * 1.7) % (Math.PI * 2);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);

    dummy.position.set(x, 7.6 * s, z);
    dummy.scale.set(s * 1.12, s * 0.82, s * 1.08);
    dummy.updateMatrix();
    crowns.setMatrixAt(i, dummy.matrix);

    const tone = 0.14 + ((i * 19) % 10) * 0.015;
    color.setRGB(tone * 0.55, tone * 1.45, tone * 0.72);
    crowns.setColorAt(i, color);
  }
  trunks.instanceMatrix.needsUpdate = true;
  crowns.instanceMatrix.needsUpdate = true;
  if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
  trunks.computeBoundingSphere();
  crowns.computeBoundingSphere();

  worldGroup.add(trunks);
  worldGroup.add(crowns);
}

/**
 * Rippling reflective Campus Lake with shoreline rocks, reeds, and arched timber bridge.
 */
export function buildCampusLakeAndBridge(worldGroup, buildingsMeta, colliders = null) {
  const { timber, concrete } = getPBRTextures();
  const waterUniforms = { uTime: { value: 0 } };

  // Dark lake bed beneath water
  const bed = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 54),
    new THREE.MeshStandardMaterial({ color: '#071b26', roughness: 0.98 })
  );
  bed.rotation.x = -Math.PI / 2;
  bed.position.set(88, -0.02, -4);
  worldGroup.add(bed);

  // Rippling reflective water surface via onBeforeCompile
  const waterGeo = new THREE.PlaneGeometry(38, 52, 42, 54);
  const waterMat = new THREE.MeshStandardMaterial({
    color: '#0e3a59',
    roughness: 0.14,
    metalness: 0.78,
    envMapIntensity: 1.45,
    transparent: true,
    opacity: 0.9,
  });
  waterMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = waterUniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uTime;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float w1 = sin(position.x * 0.55 + uTime * 1.45) * 0.04;
         float w2 = cos(position.y * 0.42 - uTime * 1.15) * 0.035;
         float w3 = sin((position.x + position.y) * 0.9 + uTime * 2.2) * 0.018;
         transformed.z += (w1 + w2 + w3);`
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
         float nx = cos(position.x * 0.55 + uTime * 1.45) * 0.08 + cos((position.x + position.y) * 0.9 + uTime * 2.2) * 0.05;
         float ny = -sin(position.y * 0.42 - uTime * 1.15) * 0.07 + cos((position.x + position.y) * 0.9 + uTime * 2.2) * 0.05;
         objectNormal = normalize(vec3(-nx, -ny, 1.0));`
      );
  };
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.set(88, 0.08, -4);
  waterMesh.receiveShadow = true;
  worldGroup.add(waterMesh);

  // Concrete / stone embankment rim & smooth lakeside boulders
  const bankMat = new THREE.MeshStandardMaterial({
    map: cloneTexRepeat(concrete.map, 8, 1),
    bumpMap: cloneTexRepeat(concrete.bumpMap, 8, 1),
    bumpScale: 0.06,
    color: '#6b7280',
    roughness: 0.9,
  });
  const rimParts = [
    [40.4, 0.24, 1.2, 88, 0.12, -30.5],
    [40.4, 0.24, 1.2, 88, 0.12, 22.5],
    [1.2, 0.24, 52.8, 68.5, 0.12, -4],
    [1.2, 0.24, 52.8, 107.5, 0.12, -4],
  ];
  rimParts.forEach(([w, h, d, rx, ry, rz]) => {
    const rim = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bankMat);
    rim.position.set(rx, ry, rz);
    rim.receiveShadow = true;
    worldGroup.add(rim);
  });

  // Lakeside boulders & reeds (instanced)
  const rockGeo = new THREE.DodecahedronGeometry(0.65, 1);
  const rockMat = new THREE.MeshStandardMaterial({ color: '#505861', roughness: 0.88 });
  const rockCount = 26;
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  const reedGeo = new THREE.CylinderGeometry(0.025, 0.04, 1.15, 5);
  const reedMat = new THREE.MeshStandardMaterial({ color: '#355c38', roughness: 0.9 });
  const reedCount = 48;
  const reeds = new THREE.InstancedMesh(reedGeo, reedMat, reedCount);

  const dummy = new THREE.Object3D();
  for (let i = 0; i < rockCount; i++) {
    const edge = i % 2 === 0 ? 69.2 : 106.8;
    const rz = -28 + (i / rockCount) * 48;
    const s = 0.65 + (i % 4) * 0.28;
    dummy.position.set(edge + Math.sin(i * 3.1) * 0.9, 0.18, rz);
    dummy.scale.set(s * 1.2, s * 0.62, s);
    dummy.rotation.set(i * 0.3, i * 1.1, 0);
    dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);
  }
  rocks.instanceMatrix.needsUpdate = true;
  rocks.computeBoundingSphere();
  worldGroup.add(rocks);

  for (let i = 0; i < reedCount; i++) {
    const side = i % 2 === 0 ? 70.1 : 105.9;
    const rz = -27 + (i / reedCount) * 46;
    if (Math.abs(rz - -4) < 3.5) continue;
    dummy.position.set(side + Math.sin(i * 5.7) * 0.55, 0.55, rz);
    dummy.scale.set(1, 0.8 + (i % 3) * 0.25, 1);
    dummy.rotation.set(Math.sin(i) * 0.16, i, Math.cos(i) * 0.16);
    dummy.updateMatrix();
    reeds.setMatrixAt(i, dummy.matrix);
  }
  reeds.instanceMatrix.needsUpdate = true;
  reeds.computeBoundingSphere();
  worldGroup.add(reeds);

  // Detailed Timber Plank Bridge (x: 68..108, z: -4, height 0.42m)
  const plankMat = new THREE.MeshStandardMaterial({
    map: cloneTexRepeat(timber.map, 7, 1),
    bumpMap: cloneTexRepeat(timber.bumpMap, 7, 1),
    bumpScale: 0.06,
    roughness: 0.82,
    color: '#9c7150',
  });
  const postMat = new THREE.MeshStandardMaterial({ color: '#3b261b', roughness: 0.88 });
  const ironMat = new THREE.MeshStandardMaterial({ color: '#1f2937', metalness: 0.72, roughness: 0.42 });

  const deck = new THREE.Mesh(new THREE.BoxGeometry(41.5, 0.26, 4.6), plankMat);
  deck.position.set(88, 0.38, -4);
  deck.receiveShadow = true;
  deck.castShadow = true;
  worldGroup.add(deck);

  // Side timber fascia beams & concrete piers
  for (const sz of [-6.25, -1.75]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(41.6, 0.34, 0.26), postMat);
    beam.position.set(88, 0.32, sz);
    worldGroup.add(beam);

    // Top & mid railings
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(41.2, 0.12, 0.18), postMat);
    topRail.position.set(88, 1.32, sz);
    worldGroup.add(topRail);
    const midRail = new THREE.Mesh(new THREE.BoxGeometry(41.2, 0.08, 0.1), ironMat);
    midRail.position.set(88, 0.86, sz);
    worldGroup.add(midRail);
  }

  for (let bx = 70; bx <= 106; bx += 6) {
    for (const sz of [-6.25, -1.75]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.25, 0.24), postMat);
      post.position.set(bx, 0.82, sz);
      post.castShadow = true;
      worldGroup.add(post);

      // Bridge bollard warm cap light on alternate posts
      if ((bx - 70) % 12 === 0) {
        const cap = new THREE.Mesh(
          new THREE.BoxGeometry(0.18, 0.14, 0.18),
          new THREE.MeshStandardMaterial({
            color: '#fef3c7',
            emissive: '#f59e0b',
            emissiveIntensity: 1.4,
          })
        );
        cap.position.set(bx, 1.5, sz);
        worldGroup.add(cap);
      }
    }
    // Support pile into lake bed
    const pile = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 0.9, 8), postMat);
    pile.position.set(bx, -0.1, -4);
    worldGroup.add(pile);
  }

  const bridgeLight = new THREE.PointLight('#fbbf24', 1.8, 22, 1.6);
  bridgeLight.position.set(88, 3.2, -4);
  worldGroup.add(bridgeLight);

  if (colliders) {
    // Lake water basins (leaving bridge deck corridor x=[67..109], z=[-6.1..-1.9] open)
    colliders.push(
      { minX: 68.4, maxX: 107.6, minZ: -30.6, maxZ: -6.3, enabled: true, kind: 'water' },
      { minX: 68.4, maxX: 107.6, minZ: -1.7, maxZ: 22.6, enabled: true, kind: 'water' },
      // Timber bridge side railings keep player/bike/guards on the deck
      { minX: 67.4, maxX: 108.6, minZ: -6.42, maxZ: -6.08, enabled: true, kind: 'prop' },
      { minX: 67.4, maxX: 108.6, minZ: -1.92, maxZ: -1.58, enabled: true, kind: 'prop' }
    );
  }

  buildingsMeta.push({ name: 'Lake', x: 88, z: -4, w: 38, d: 52, color: '#0ea5e9' });
  return { waterUniforms, bridgeLight };
}

/**
 * Adds a covered Malaysian campus Bus Stop (Hentian Bas UPM).
 */
export function buildBusStop(worldGroup, colliders, x, z, rotY = 0, flickeringLamps) {
  const { metalRoof, concrete, timber } = getPBRTextures();
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = rotY;

  const steelMat = new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.72, roughness: 0.35 });
  const roofMat = new THREE.MeshStandardMaterial({
    map: cloneTexRepeat(metalRoof.map, 2, 1),
    bumpMap: cloneTexRepeat(metalRoof.bumpMap, 2, 1),
    bumpScale: 0.04,
    color: '#3b4f69',
    metalness: 0.55,
    roughness: 0.48,
  });
  const baseMat = new THREE.MeshStandardMaterial({
    map: concrete.map,
    color: '#737a84',
    roughness: 0.9,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    map: timber.map,
    color: '#8f6443',
    roughness: 0.82,
  });

  // Concrete pad
  const pad = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.16, 2.8), baseMat);
  pad.position.y = 0.08;
  pad.receiveShadow = true;
  group.add(pad);

  // Back glass windbreak frame & pillars
  for (const px of [-2.8, 0, 2.8]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 2.75, 10), steelMat);
    col.position.set(px, 1.45, -1.0);
    col.castShadow = true;
    group.add(col);
  }
  const glassBack = new THREE.Mesh(
    new THREE.BoxGeometry(5.5, 1.65, 0.06),
    new THREE.MeshPhysicalMaterial({
      color: '#a5d8ff',
      roughness: 0.1,
      metalness: 0.05,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    })
  );
  glassBack.position.set(0, 1.38, -1.0);
  group.add(glassBack);

  // Route map panel (UPM Putra Shuttle)
  const routeTex = createBusRouteTexture();
  const signPanel = new THREE.Mesh(
    new THREE.BoxGeometry(2.3, 0.9, 0.08),
    new THREE.MeshStandardMaterial({
      map: routeTex,
      emissive: '#ffffff',
      emissiveMap: routeTex,
      emissiveIntensity: 0.25,
      roughness: 0.4,
    })
  );
  signPanel.position.set(-1.35, 1.55, -0.92);
  group.add(signPanel);

  // Curved cantilevered roof
  const roof = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.16, 3.3), roofMat);
  roof.position.set(0, 2.88, 0.15);
  roof.rotation.x = 0.12;
  roof.castShadow = true;
  group.add(roof);

  // Crimson UPM bus stop trim fascia
  const fascia = new THREE.Mesh(
    new THREE.BoxGeometry(7.24, 0.22, 0.1),
    new THREE.MeshStandardMaterial({ color: '#991b1b', roughness: 0.55 })
  );
  fascia.position.set(0, 2.68, 1.78);
  group.add(fascia);

  // Bench inside shelter
  const seat = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.09, 0.52), woodMat);
  seat.position.set(0.65, 0.55, -0.45);
  group.add(seat);
  for (const lx of [-0.9, 2.2]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.44, 0.45), steelMat);
    leg.position.set(lx, 0.34, -0.45);
    group.add(leg);
  }

  // Overhead fluorescent light tube
  const tubeMat = new THREE.MeshStandardMaterial({
    color: '#fef9c3',
    emissive: '#fde68a',
    emissiveIntensity: 1.4,
  });
  const tube = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.08, 0.18), tubeMat);
  tube.position.set(0, 2.74, 0.1);
  group.add(tube);

  const shelterLight = new THREE.PointLight('#fde68a', 2.4, 15, 1.5);
  shelterLight.position.set(0, 2.45, 0.45);
  group.add(shelterLight);

  flickeringLamps.push({
    light: shelterLight,
    bulbMat: tubeMat,
    flickers: false,
    phase: 0,
    baseIntensity: 2.4,
  });

  worldGroup.add(group);
  addGroundShadow(worldGroup, x, z, 8.2, 4.2, 0.42);

  // Approximate collider box
  const halfW = Math.abs(Math.cos(rotY)) * 3.1 + Math.abs(Math.sin(rotY)) * 1.1;
  const halfD = Math.abs(Math.sin(rotY)) * 3.1 + Math.abs(Math.cos(rotY)) * 1.1;
  colliders.push({
    minX: x - halfW,
    maxX: x + halfW,
    minZ: z - halfD,
    maxZ: z + halfD,
    enabled: true,
    kind: 'prop',
  });
}

/**
 * Adds a steel-and-timber campus bench + optional trash bin.
 */
export function buildParkBench(worldGroup, x, z, rotY = 0, colliders = null) {
  const { timber } = getPBRTextures();
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = rotY;

  const woodMat = new THREE.MeshStandardMaterial({ map: timber.map, color: '#8a5d3b', roughness: 0.8 });
  const ironMat = new THREE.MeshStandardMaterial({ color: '#1f2937', metalness: 0.72, roughness: 0.4 });

  // 3 seat slats & 2 backrest slats
  for (let i = 0; i < 3; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.055, 0.14), woodMat);
    slat.position.set(0, 0.46, -0.14 + i * 0.16);
    slat.castShadow = true;
    group.add(slat);
  }
  for (let i = 0; i < 2; i++) {
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.14, 0.05), woodMat);
    back.position.set(0, 0.72 + i * 0.18, -0.26 - i * 0.04);
    back.rotation.x = -0.2;
    back.castShadow = true;
    group.add(back);
  }
  for (const lx of [-0.78, 0.78]) {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.46, 0.5), ironMat);
    frame.position.set(lx, 0.23, 0);
    group.add(frame);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.5), ironMat);
    arm.position.set(lx, 0.66, 0);
    group.add(arm);
  }

  worldGroup.add(group);
  addGroundShadow(worldGroup, x, z, 2.3, 1.1, 0.36);

  if (colliders) {
    const hw = Math.abs(Math.cos(rotY)) * 0.96 + Math.abs(Math.sin(rotY)) * 0.32;
    const hd = Math.abs(Math.sin(rotY)) * 0.96 + Math.abs(Math.cos(rotY)) * 0.32;
    colliders.push({
      minX: x - hw,
      maxX: x + hw,
      minZ: z - hd,
      maxZ: z + hd,
      enabled: true,
      kind: 'prop',
    });
  }
}

export function buildTrashBin(worldGroup, x, z, colliders = null) {
  const bin = new THREE.Group();
  bin.position.set(x, 0, z);
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.21, 0.74, 12),
    new THREE.MeshStandardMaterial({ color: '#1f3b2e', roughness: 0.62, metalness: 0.3 })
  );
  body.position.y = 0.37;
  body.castShadow = true;
  bin.add(body);
  const lid = new THREE.Mesh(
    new THREE.CylinderGeometry(0.26, 0.26, 0.1, 12),
    new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.45, metalness: 0.5 })
  );
  lid.position.y = 0.79;
  bin.add(lid);
  worldGroup.add(bin);

  if (colliders) {
    colliders.push({
      minX: x - 0.3,
      maxX: x + 0.3,
      minZ: z - 0.3,
      maxZ: z + 0.3,
      enabled: true,
      kind: 'prop',
    });
  }
}

export function buildDirectionalSign(worldGroup, x, z, rotY, lines, colliders = null) {
  const tex = createCampusSignTexture(lines);
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  const postMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.75, roughness: 0.35 });
  for (const px of [-0.9, 0.9]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 2.2, 8), postMat);
    p.position.set(px, 1.1, 0);
    p.castShadow = true;
    g.add(p);
  }
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 1.1, 0.09),
    new THREE.MeshStandardMaterial({
      map: tex,
      emissive: '#38bdf8',
      emissiveMap: tex,
      emissiveIntensity: 0.16,
      roughness: 0.42,
    })
  );
  board.position.set(0, 1.85, 0);
  board.castShadow = true;
  g.add(board);
  worldGroup.add(g);

  if (colliders) {
    const hw = Math.abs(Math.cos(rotY)) * 1.0 + Math.abs(Math.sin(rotY)) * 0.18;
    const hd = Math.abs(Math.sin(rotY)) * 1.0 + Math.abs(Math.cos(rotY)) * 0.18;
    colliders.push({
      minX: x - hw,
      maxX: x + hw,
      minZ: z - hd,
      maxZ: z + hd,
      enabled: true,
      kind: 'prop',
    });
  }
}

/**
 * Tapered curved cobra-head campus streetlamp with warm glowing housing.
 */
export function buildStreetLamp(worldGroup, colliders, flickeringLamps, lx, lz, idx, faceDir = 1) {
  const poleMat = new THREE.MeshStandardMaterial({ color: '#2d3748', metalness: 0.72, roughness: 0.38 });
  const g = new THREE.Group();
  g.position.set(lx, 0, lz);

  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.55, 8), poleMat);
  plinth.position.y = 0.275;
  g.add(plinth);

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.14, 5.4, 10), poleMat);
  pole.position.y = 3.0;
  pole.castShadow = true;
  g.add(pole);

  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 0.12), poleMat);
  arm.position.set(faceDir * 0.72, 5.65, 0);
  arm.rotation.z = faceDir * 0.18;
  g.add(arm);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.18, 0.34), poleMat);
  head.position.set(faceDir * 1.38, 5.75, 0);
  g.add(head);

  const bulbMat = new THREE.MeshStandardMaterial({
    color: '#fff6d6',
    emissive: '#f5b041',
    emissiveIntensity: 1.5,
  });
  const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.08, 0.24), bulbMat);
  bulb.position.set(faceDir * 1.38, 5.64, 0);
  g.add(bulb);

  worldGroup.add(g);

  // Subtle warm point light pooling across asphalt
  const pLight = new THREE.PointLight('#ffcf75', 2.8, 28, 1.35);
  pLight.position.set(lx + faceDir * 1.38, 5.3, lz);
  worldGroup.add(pLight);

  flickeringLamps.push({
    light: pLight,
    bulbMat,
    flickers: idx % 3 === 1,
    phase: idx * 2.1,
    baseIntensity: 2.8,
  });

  colliders.push({
    minX: lx - 0.28,
    maxX: lx + 0.28,
    minZ: lz - 0.28,
    maxZ: lz + 0.28,
    enabled: true,
    kind: 'prop',
  });
}

/**
 * Detailed Malaysian sedan car with sculpted body, glass cabin, wheels/rims, mirrors & lights.
 */
export function buildDetailedCar(worldGroup, colliders, x, z, rotY, paintColor) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: paintColor,
    roughness: 0.28,
    metalness: 0.65,
    clearcoat: 0.85,
    clearcoatRoughness: 0.14,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#0f172a',
    roughness: 0.1,
    metalness: 0.25,
    clearcoat: 1.0,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.88 });
  const rimMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.85, roughness: 0.22 });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.65 });

  // Lower chassis
  const lower = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.56, 4.32), paintMat);
  lower.position.y = 0.56;
  lower.castShadow = true;
  lower.receiveShadow = true;
  g.add(lower);

  // Tapered hood & trunk bevels
  const bumperF = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.28, 0.22), trimMat);
  bumperF.position.set(0, 0.34, 2.15);
  g.add(bumperF);
  const bumperR = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.28, 0.22), trimMat);
  bumperR.position.set(0, 0.34, -2.15);
  g.add(bumperR);

  // Cabin greenhouse
  const cabinRoof = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.52, 2.05), paintMat);
  cabinRoof.position.set(0, 1.08, -0.18);
  cabinRoof.castShadow = true;
  g.add(cabinRoof);

  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.44, 0.08), glassMat);
  windshield.position.set(0, 1.04, 0.92);
  windshield.rotation.x = -0.46;
  g.add(windshield);

  const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.44, 0.08), glassMat);
  rearGlass.position.set(0, 1.04, -1.28);
  rearGlass.rotation.x = 0.46;
  g.add(rearGlass);

  const sideWin = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.38, 1.75), glassMat);
  sideWin.position.set(0, 1.08, -0.18);
  g.add(sideWin);

  // Side mirrors
  for (const s of [-1, 1]) {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.12), paintMat);
    mirror.position.set(s * 1.02, 0.94, 0.72);
    g.add(mirror);
  }

  // Headlights & Taillights
  const headMat = new THREE.MeshStandardMaterial({ color: '#fef9c3', emissive: '#fde68a', emissiveIntensity: 0.45 });
  const tailMat = new THREE.MeshStandardMaterial({ color: '#dc2626', emissive: '#991b1b', emissiveIntensity: 0.5 });
  for (const s of [-0.66, 0.66]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.06), headMat);
    hl.position.set(s, 0.64, 2.16);
    g.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.06), tailMat);
    tl.position.set(s, 0.66, -2.16);
    g.add(tl);
  }

  // 4 Wheels with metallic rims
  const wheelCoords = [
    [-0.92, 0.34, 1.32], [0.92, 0.34, 1.32],
    [-0.92, 0.34, -1.32], [0.92, 0.34, -1.32],
  ];
  for (const [wx, wy, wz] of wheelCoords) {
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 16), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.position.set(wx, wy, wz);
    tire.castShadow = true;
    g.add(tire);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.26, 10), rimMat);
    rim.rotation.z = Math.PI / 2;
    rim.position.set(wx, wy, wz);
    g.add(rim);
  }

  worldGroup.add(g);
  addGroundShadow(worldGroup, x, z, 3.0, 5.2, 0.55);

  const halfW = Math.abs(Math.cos(rotY)) * 1.05 + Math.abs(Math.sin(rotY)) * 2.25;
  const halfD = Math.abs(Math.sin(rotY)) * 1.05 + Math.abs(Math.cos(rotY)) * 2.25;
  colliders.push({
    minX: x - halfW,
    maxX: x + halfW,
    minZ: z - halfD,
    maxZ: z + halfD,
    enabled: true,
    kind: 'prop',
  });
}

/**
 * Upgraded rideable campus bicycle with spoked torus tires, angled frame, saddle & headlight.
 */
export function buildDetailedBicycle(worldGroup, bikes, id, x, z) {
  const bikeGroup = new THREE.Group();
  bikeGroup.position.set(x, 0, z);

  const frameMat = new THREE.MeshStandardMaterial({
    color: '#eab308',
    roughness: 0.3,
    metalness: 0.72,
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.8 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.88, roughness: 0.2 });

  for (const wz of [0.64, -0.64]) {
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.045, 8, 20), darkMat);
    tire.rotation.y = Math.PI / 2;
    tire.position.set(0, 0.40, wz);
    tire.castShadow = true;
    bikeGroup.add(tire);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.30, 0.018, 6, 16), chromeMat);
    rim.rotation.y = Math.PI / 2;
    rim.position.set(0, 0.40, wz);
    bikeGroup.add(rim);

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.12, 8), chromeMat);
    hub.rotation.z = Math.PI / 2;
    hub.position.set(0, 0.40, wz);
    bikeGroup.add(hub);
  }

  // Diamond tubular frame
  const topTube = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.78, 8), frameMat);
  topTube.rotation.x = Math.PI / 2;
  topTube.position.set(0, 0.84, 0.10);
  bikeGroup.add(topTube);

  const downTube = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.85, 8), frameMat);
  downTube.rotation.x = -0.65;
  downTube.position.set(0, 0.62, 0.15);
  bikeGroup.add(downTube);

  const seatTube = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.68, 8), frameMat);
  seatTube.rotation.x = 0.25;
  seatTube.position.set(0, 0.72, -0.24);
  bikeGroup.add(seatTube);

  const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.78, 8), frameMat);
  fork.rotation.x = 0.22;
  fork.position.set(0, 0.78, 0.54);
  bikeGroup.add(fork);

  const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.68, 8), chromeMat);
  handlebar.rotation.z = Math.PI / 2;
  handlebar.position.set(0, 1.15, 0.48);
  bikeGroup.add(handlebar);

  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.075, 0.30), darkMat);
  seat.position.set(0, 1.02, -0.32);
  bikeGroup.add(seat);

  const headlight = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 8, 8),
    new THREE.MeshBasicMaterial({ color: '#fef9c3' })
  );
  headlight.position.set(0, 1.08, 0.58);
  bikeGroup.add(headlight);

  worldGroup.add(bikeGroup);
  bikes.push({
    id,
    mesh: bikeGroup,
    position: bikeGroup.position,
    home: new THREE.Vector3(x, 0, z),
  });
}

/**
 * Adds subtle drifting fireflies/moths around streetlamps and lakefront.
 */
export function buildFireflies(worldGroup, anchorCoords) {
  const { glowSprite } = getPBRTextures();
  const count = anchorCoords.length * 4;
  const positions = new Float32Array(count * 3);
  const seeds = [];

  for (let i = 0; i < anchorCoords.length; i++) {
    const [ax, ay, az] = anchorCoords[i];
    for (let j = 0; j < 4; j++) {
      const idx = i * 4 + j;
      const sx = ax + (Math.random() - 0.5) * 4.5;
      const sy = ay + (Math.random() - 0.5) * 1.4;
      const sz = az + (Math.random() - 0.5) * 4.5;
      positions[idx * 3] = sx;
      positions[idx * 3 + 1] = sy;
      positions[idx * 3 + 2] = sz;
      seeds.push({ x: sx, y: sy, z: sz, p: Math.random() * Math.PI * 2, r: 0.4 + Math.random() * 0.7 });
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    map: glowSprite,
    size: 0.28,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geo, mat);
  worldGroup.add(points);

  return function updateFireflies(elapsed) {
    const arr = geo.attributes.position.array;
    for (let i = 0; i < seeds.length; i++) {
      const s = seeds[i];
      arr[i * 3] = s.x + Math.cos(elapsed * 0.9 + s.p) * s.r;
      arr[i * 3 + 1] = s.y + Math.sin(elapsed * 1.3 + s.p * 1.5) * 0.35;
      arr[i * 3 + 2] = s.z + Math.sin(elapsed * 0.8 + s.p) * s.r;
    }
    geo.attributes.position.needsUpdate = true;
  };
}
