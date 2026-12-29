import * as THREE from 'three';
import { isTouchDevice } from '../utils/touch.js';
import { isSceneAvailable } from '../game/dialogues.js';
import { COLLECTIBLE_DEFS, gameState } from '../game/state.js';
import {
  cloneTexRepeat,
  createBuildingLabelTexture,
  createClockFaceTexture,
  createSportsPitchTexture,
  createWhiteboardTexture,
  getPBRTextures,
  setTextureAnisotropy,
} from './textures.js';
import {
  addGroundShadow,
  buildBusStop,
  buildCampusLakeAndBridge,
  buildDetailedBicycle,
  buildDetailedCar,
  buildDirectionalSign,
  buildFireflies,
  buildNightSkyDome,
  buildOuterForest,
  buildPalmTreeBuilder,
  buildParkBench,
  buildRainTreeBuilder,
  buildStreetLamp,
  buildTrashBin,
} from './props.js';
import { batchStaticMeshes } from './staticBatch.js';
import { createInteriorSystem } from './interiors.js';
import { buildCampusLivingDetails } from './interiorProps.js';

const ITEM_LABEL_RANGE = 5; // metres
const PLACE_LABEL_RANGE = 45; // metres
const PLACE_LABEL_WIDTH = 10; // labels at least this wide are building names
const LABEL_FLOOR_RANGE = 2.8; // metres; hides item labels on another storey
const LABEL_POP_SPEED = 7; // higher = faster pop-up

/**
 * Builds the realistic 300m x 300m Campus Escape UPM tropical modern campus
 * with procedural PBR materials, swaying trees, rippling lake, bus stops,
 * kerbs, benches, architectural landmarks, and cinematic warm-vs-cool lighting.
 */
export function buildCampusWorld(scene, renderer = null) {
  if (renderer?.capabilities) {
    setTextureAnisotropy(renderer.capabilities.getMaxAnisotropy());
  }
  const pbr = getPBRTextures();

  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  const colliders = [];
  const interactables = [];
  const bikes = [];
  const collectibleMeshes = new Map();
  const flickeringLamps = [];
  const windowMaterials = [];
  const swayingTrees = [];
  const buildingsMeta = [];
  const walkSurfaces = [
    // Timber Lake Bridge elevated deck
    { minX: 67.0, maxX: 109.0, minZ: -6.5, maxZ: -1.5, y: 0.48, ceilingY: null },
    // FSKTM Computer Lab ceiling band for smooth interior camera clamping
    { minX: -52.0, maxX: -32.0, minZ: -50.0, maxZ: -34.0, y: 0, ceilingY: 4.35 },
    { minX: -64.0, maxX: -52.0, minZ: -48.0, maxZ: -36.0, y: 0, ceilingY: 4.35 },
  ];
  const doors = new Map();
  const hideSpots = new Map();
  const chargers = new Map();

  // Shared Architectural Material Helpers
  const concreteWallMat = new THREE.MeshStandardMaterial({
    map: cloneTexRepeat(pbr.concrete.map, 3, 1.6),
    bumpMap: cloneTexRepeat(pbr.concrete.bumpMap, 3, 1.6),
    bumpScale: 0.05,
    roughnessMap: cloneTexRepeat(pbr.concrete.roughnessMap, 3, 1.6),
    roughness: 0.88,
    color: '#a8a69e',
  });
  const concreteTrimMat = new THREE.MeshStandardMaterial({
    color: '#5f6773',
    roughness: 0.85,
  });
  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: '#283242',
    roughness: 0.72,
    metalness: 0.2,
  });
  const brickWallMat = new THREE.MeshStandardMaterial({
    map: cloneTexRepeat(pbr.brick.map, 4, 2),
    bumpMap: cloneTexRepeat(pbr.brick.bumpMap, 4, 2),
    bumpScale: 0.09,
    roughness: 0.92,
    color: '#b87662',
  });
  const terracottaRoofMat = new THREE.MeshStandardMaterial({
    map: cloneTexRepeat(pbr.terracotta.map, 5, 3),
    bumpMap: cloneTexRepeat(pbr.terracotta.bumpMap, 5, 3),
    bumpScale: 0.09,
    roughness: 0.78,
    color: '#c26e52',
  });
  const metalRoofMat = new THREE.MeshStandardMaterial({
    map: cloneTexRepeat(pbr.metalRoof.map, 6, 2),
    bumpMap: cloneTexRepeat(pbr.metalRoof.bumpMap, 6, 2),
    bumpScale: 0.05,
    roughness: 0.48,
    metalness: 0.52,
    color: '#3c4c63',
  });
  const pavingMat = new THREE.MeshStandardMaterial({
    map: cloneTexRepeat(pbr.paving.map, 1, 8),
    bumpMap: cloneTexRepeat(pbr.paving.bumpMap, 1, 8),
    bumpScale: 0.04,
    roughness: 0.86,
    color: '#8f96a2',
  });
  const kerbMat = new THREE.MeshStandardMaterial({
    color: '#6b7280',
    roughness: 0.88,
  });
  const timberMat = new THREE.MeshStandardMaterial({
    map: cloneTexRepeat(pbr.timber.map, 2, 1),
    bumpMap: cloneTexRepeat(pbr.timber.bumpMap, 2, 1),
    bumpScale: 0.05,
    roughness: 0.82,
    color: '#8f6544',
  });
  const ironFenceMat = new THREE.MeshStandardMaterial({
    color: '#1f2937',
    metalness: 0.72,
    roughness: 0.42,
  });

  function makeWindowMat(warmTint = '#fbd38d', baseIntensity = 0.65) {
    const mat = new THREE.MeshStandardMaterial({
      map: pbr.windowLit.map,
      emissive: warmTint,
      emissiveMap: pbr.windowLit.emissiveMap,
      emissiveIntensity: baseIntensity,
      roughness: 0.22,
      metalness: 0.38,
    });
    windowMaterials.push({ mat, baseIntensity });
    return mat;
  }

  function addBox(w, h, d, x, y, z, color, opts = {}) {
    const geo = new THREE.BoxGeometry(w, h, d);
    const mat =
      opts.material ||
      new THREE.MeshStandardMaterial({
        color,
        roughness: opts.roughness ?? 0.85,
        metalness: opts.metalness ?? 0.08,
        emissive: opts.emissive ?? 0x000000,
        emissiveIntensity: opts.emissiveIntensity ?? 0,
        transparent: opts.transparent ?? false,
        opacity: opts.opacity ?? 1,
      });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    if (opts.castShadow) mesh.castShadow = true;
    if (opts.receiveShadow !== false) mesh.receiveShadow = true;
    worldGroup.add(mesh);

    if (opts.collide) {
      colliders.push({
        minX: x - w / 2,
        maxX: x + w / 2,
        minZ: z - d / 2,
        maxZ: z + d / 2,
        enabled: true,
        tag: opts.tag || null,
        kind: opts.kind || 'wall',
      });
    }
    return mesh;
  }

  function addPitchedHipRoof(x, y, z, w, d, height, mat, overhang = 1.6) {
    const rw = w + overhang * 2;
    const rd = d + overhang * 2;
    // Deep monsoon eave fascia slab
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.38, rd), darkTrimMat);
    fascia.position.set(x, y + 0.19, z);
    fascia.castShadow = true;
    fascia.receiveShadow = true;
    worldGroup.add(fascia);

    // Pitched pyramidal / hipped roof cap
    const cone = new THREE.Mesh(new THREE.ConeGeometry(Math.SQRT1_2, height, 4), mat);
    cone.rotation.y = Math.PI / 4;
    cone.scale.set(rw, 1, rd);
    cone.position.set(x, y + 0.38 + height / 2, z);
    cone.castShadow = true;
    cone.receiveShadow = true;
    worldGroup.add(cone);

    // Subtle ridge cap beam along longer axis
    if (Math.abs(rw - rd) > 2) {
      const ridgeLen = Math.max(rw, rd) * 0.48;
      const ridge = new THREE.Mesh(
        new THREE.BoxGeometry(rw >= rd ? ridgeLen : 0.45, 0.35, rw >= rd ? 0.45 : ridgeLen),
        darkTrimMat
      );
      ridge.position.set(x, y + 0.38 + height * 0.68, z);
      worldGroup.add(ridge);
    }
  }

  function addWindowStrip(x, y, z, width, height, axis = 'z', count = 4, mat) {
    const winW = (width - 1.0) / count;
    for (let i = 0; i < count; i++) {
      const offset = -width / 2 + 0.5 + winW * (i + 0.5);
      const wx = axis === 'z' ? x + offset : x;
      const wz = axis === 'z' ? z : z + offset;
      const pane = new THREE.Mesh(
        new THREE.BoxGeometry(
          axis === 'z' ? winW * 0.84 : 0.12,
          height,
          axis === 'z' ? 0.12 : winW * 0.84
        ),
        mat
      );
      pane.position.set(wx, y, wz);
      worldGroup.add(pane);

      // Concrete sun-shade lintel eyebrow above each window
      const hood = new THREE.Mesh(
        new THREE.BoxGeometry(
          axis === 'z' ? winW * 0.94 : 0.48,
          0.16,
          axis === 'z' ? 0.48 : winW * 0.94
        ),
        concreteTrimMat
      );
      hood.position.set(wx, y + height / 2 + 0.08, wz);
      worldGroup.add(hood);
    }
  }

  function addColonnadePillars(x, z, span, height, count, axis = 'z', mat = concreteTrimMat, addCollider = true) {
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0 : i / (count - 1) - 0.5;
      const px = axis === 'z' ? x + t * span : x;
      const pz = axis === 'z' ? z : z + t * span;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, height, 10), mat);
      col.position.set(px, height / 2, pz);
      col.castShadow = true;
      col.receiveShadow = true;
      worldGroup.add(col);
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.28, 0.76), darkTrimMat);
      plinth.position.set(px, 0.14, pz);
      worldGroup.add(plinth);
      if (addCollider) {
        colliders.push({
          minX: px - 0.4,
          maxX: px + 0.4,
          minZ: pz - 0.4,
          maxZ: pz + 0.4,
          enabled: true,
          kind: 'prop',
        });
      }
    }
  }

  const worldLabels = [];
  function addWorldLabel(title, subtitle, x, y, z, accentColor = '#38bdf8', scaleW = 14, scaleH = 4) {
    const tex = createBuildingLabelTexture(title, subtitle, accentColor);
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(x, y, z);
    sprite.scale.set(scaleW, scaleH, 1);
    worldGroup.add(sprite);
    const isPlace = scaleW >= PLACE_LABEL_WIDTH;
    if (!isPlace) {
      // Item labels sit close to walls, so draw them on top instead of being cut off
      mat.depthTest = false;
      sprite.renderOrder = 10;
    }
    sprite.visible = false;
    worldLabels.push({ sprite, width: scaleW, height: scaleH, isPlace, shown: 0 });
    return sprite;
  }

  // Labels pop up when the player is near: every building name in range, but only the closest
  // item. playerPos is null outside a game, where only building names are shown.
  let lastLabelTime = 0;
  function updateLabels(elapsed, camera, playerPos) {
    const step = Math.min(0.05, elapsed - lastLabelTime) * LABEL_POP_SPEED;
    lastLabelTime = elapsed;

    const distanceTo = ({ sprite }) =>
      Math.hypot(sprite.position.x - playerPos.x, sprite.position.z - playerPos.z);
    let nearestItem = null;
    if (playerPos) {
      let nearestDist = ITEM_LABEL_RANGE;
      for (const label of worldLabels) {
        if (label.isPlace) continue;
        if (Math.abs(label.sprite.position.y - (playerPos.y + 2)) > LABEL_FLOOR_RANGE) continue;
        const dist = distanceTo(label);
        if (dist < nearestDist) {
          nearestDist = dist;
          nearestItem = label;
        }
      }
    }

    for (const label of worldLabels) {
      const { sprite, width, height, isPlace } = label;
      const wanted = isPlace
        ? !playerPos || distanceTo(label) < PLACE_LABEL_RANGE
        : label === nearestItem;
      label.shown = THREE.MathUtils.clamp(label.shown + (wanted ? step : -step), 0, 1);
      sprite.visible = label.shown > 0;
      if (!sprite.visible) continue;

      // Shrinks labels as the camera gets close, so a sign never fills the screen.
      const dist = camera.position.distanceTo(sprite.position);
      const k = Math.min(1, dist / (width * 3)) * (0.7 + 0.3 * label.shown);
      sprite.scale.set(width * k, height * k, 1);
      sprite.material.opacity = label.shown * THREE.MathUtils.smoothstep(dist, 1.5, 3);
    }
  }

  // 1. CINEMATIC NIGHT SKY, MOONLIGHT & HORIZON FOG
  const horizonColor = '#0c162b';
  scene.background = new THREE.Color(horizonColor);
  scene.fog = new THREE.FogExp2(horizonColor, 0.0085);

  buildNightSkyDome(worldGroup);

  // Cool blue-slate sky / dark moss ground hemisphere fill
  const hemi = new THREE.HemisphereLight('#5e8bd6', '#16241d', 0.55);
  scene.add(hemi);

  // Crisp cool moonlight directional key light
  const moonLight = new THREE.DirectionalLight('#b5d0f7', 1.12);
  moonLight.position.set(-85, 110, -70);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.setScalar(isTouchDevice ? 1024 : 2048);
  moonLight.shadow.camera.left = -105;
  moonLight.shadow.camera.right = 105;
  moonLight.shadow.camera.top = 105;
  moonLight.shadow.camera.bottom = -105;
  moonLight.shadow.camera.far = 260;
  moonLight.shadow.bias = -0.0005;
  moonLight.shadow.normalBias = 0.03;
  scene.add(moonLight);

  // Subtle warm opposite rim bounce for crisp architectural silhouettes
  const rimLight = new THREE.DirectionalLight('#f4c789', 0.22);
  rimLight.position.set(80, 35, 90);
  scene.add(rimLight);

  // 2. EXTENDED TROPICAL LAWN TERRAIN (520m x 520m)
  const grassTex = cloneTexRepeat(pbr.grass.map, 48, 48);
  const grassBump = cloneTexRepeat(pbr.grass.bumpMap, 48, 48);
  const groundMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(520, 520),
    new THREE.MeshStandardMaterial({
      map: grassTex,
      bumpMap: grassBump,
      bumpScale: 0.08,
      roughness: 0.95,
      color: '#6b9470',
    })
  );
  groundMesh.rotation.x = -Math.PI / 2;
  groundMesh.receiveShadow = true;
  worldGroup.add(groundMesh);

  // 3. BRICK-PILLARED WROUGHT-IRON PERIMETER FENCE (±146m)
  function addFenceSpan(x, z, len, axis = 'x', collide = true) {
    const lowWall = new THREE.Mesh(
      new THREE.BoxGeometry(axis === 'x' ? len : 0.45, 0.72, axis === 'x' ? 0.45 : len),
      concreteTrimMat
    );
    lowWall.position.set(x, 0.36, z);
    lowWall.receiveShadow = true;
    worldGroup.add(lowWall);

    const railTop = new THREE.Mesh(
      new THREE.BoxGeometry(axis === 'x' ? len : 0.14, 0.12, axis === 'x' ? 0.14 : len),
      ironFenceMat
    );
    railTop.position.set(x, 2.55, z);
    worldGroup.add(railTop);

    const railMid = new THREE.Mesh(
      new THREE.BoxGeometry(axis === 'x' ? len : 0.12, 0.08, axis === 'x' ? 0.12 : len),
      ironFenceMat
    );
    railMid.position.set(x, 1.6, z);
    worldGroup.add(railMid);

    // Brick piers every ~16m
    const pierCount = Math.max(2, Math.floor(len / 16) + 1);
    for (let i = 0; i < pierCount; i++) {
      const offset = -len / 2 + (len * i) / (pierCount - 1);
      const px = axis === 'x' ? x + offset : x;
      const pz = axis === 'x' ? z : z + offset;
      const pier = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.85, 0.95), brickWallMat);
      pier.position.set(px, 1.425, pz);
      pier.castShadow = true;
      worldGroup.add(pier);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.18, 1.15), concreteTrimMat);
      cap.position.set(px, 2.94, pz);
      worldGroup.add(cap);
    }

    if (collide) {
      colliders.push({
        minX: x - (axis === 'x' ? len / 2 : 0.55),
        maxX: x + (axis === 'x' ? len / 2 : 0.55),
        minZ: z - (axis === 'x' ? 0.55 : len / 2),
        maxZ: z + (axis === 'x' ? 0.55 : len / 2),
        enabled: true,
        kind: 'wall',
      });
    }
  }

  addFenceSpan(0, -146, 294, 'x');
  addFenceSpan(-80, 146, 132, 'x');
  addFenceSpan(80, 146, 132, 'x');
  addFenceSpan(146, 0, 294, 'z');
  // West perimeter damaged gap at z = 14
  addFenceSpan(-146, -70, 152, 'z');
  addFenceSpan(-146, 84, 124, 'z');

  // Climbable Back Fence Section (Cliffhanger Ending)
  const backFenceMesh = addBox(0.8, 1.9, 14, -146, 0.95, 14, '#7f1d1d', {
    collide: true,
    roughness: 0.65,
    metalness: 0.35,
  });
  interactables.push({
    id: 'back_fence',
    mesh: backFenceMesh,
    position: new THREE.Vector3(-145, 1.2, 14),
    range: 4.5,
    prompt: () => 'Climb over Back Fence (Escape)',
    type: 'back_fence',
  });
  addWorldLabel('Back Fence', 'Shortcut Exit (Press E)', -144, 4.4, 14, '#f87171', 10, 2.8);

  // 4. WEATHED DAMP ASPHALT ROADS, KERBS, ZEBRA CROSSINGS & WALKWAYS
  function addRoad(w, d, x, z, y = 0.03) {
    const mat = new THREE.MeshStandardMaterial({
      map: cloneTexRepeat(pbr.asphalt.map, Math.max(1, w / 8), Math.max(1, d / 8)),
      bumpMap: cloneTexRepeat(pbr.asphalt.bumpMap, Math.max(1, w / 8), Math.max(1, d / 8)),
      bumpScale: 0.04,
      roughnessMap: cloneTexRepeat(pbr.asphalt.roughnessMap, Math.max(1, w / 8), Math.max(1, d / 8)),
      roughness: 0.85,
      color: '#b0b8c5',
    });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), mat);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    worldGroup.add(mesh);

    // Raised concrete kerbs along outer edges
    if (d > w) {
      for (const sx of [-w / 2 - 0.35, w / 2 + 0.35]) {
        const kerb = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.16, d), kerbMat);
        kerb.position.set(x + sx, 0.08, z);
        kerb.receiveShadow = true;
        worldGroup.add(kerb);
      }
    } else {
      for (const sz of [-d / 2 - 0.35, d / 2 + 0.35]) {
        const kerb = new THREE.Mesh(new THREE.BoxGeometry(w, 0.16, 0.7), kerbMat);
        kerb.position.set(x, 0.08, z + sz);
        kerb.receiveShadow = true;
        worldGroup.add(kerb);
      }
    }
  }

  // Main N-S Boulevard & E-W Ring Road & North/South Loops
  addRoad(10, 276, 0, 0, 0.025);
  addRoad(268, 10, 0, 0, 0.032);
  addRoad(190, 8, 0, -75, 0.03);
  addRoad(190, 8, 0, 75, 0.03);

  // Crisp road edge & dashed lane markings
  const lineMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.78 });
  const yellowLineMat = new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.72 });
  for (let z = -125; z <= 125; z += 11) {
    if (Math.abs(z) < 7) continue;
    const dash = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.015, 4.6), yellowLineMat);
    dash.position.set(0, 0.068, z);
    worldGroup.add(dash);
  }
  for (let x = -124; x <= 124; x += 12) {
    if (Math.abs(x) < 7) continue;
    const dash = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.015, 0.24), lineMat);
    dash.position.set(x, 0.072, 0);
    worldGroup.add(dash);
  }

  // Pedestrian Zebra Crossings at main junction & Gate
  function addZebra(x, z, axis = 'x') {
    for (let i = -3.4; i <= 3.4; i += 1.1) {
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(axis === 'x' ? 0.55 : 2.8, 0.015, axis === 'x' ? 2.8 : 0.55),
        lineMat
      );
      stripe.position.set(axis === 'x' ? x + i : x, 0.075, axis === 'x' ? z : z + i);
      worldGroup.add(stripe);
    }
  }
  addZebra(0, -10, 'x');
  addZebra(0, 10, 'x');
  addZebra(0, 70, 'x');
  addZebra(0, 128, 'x');

  // Paved aprons (the path to each building's door is in interiorProps.js)
  function addWalkway(w, d, x, z) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), pavingMat);
    m.position.set(x, 0.03, z);
    m.receiveShadow = true;
    worldGroup.add(m);
  }
  // Central Main Hall plaza apron
  addWalkway(38, 12, 0, -56);

  // 5. FACULTY OF COMPUTER SCIENCE (FSKTM — Enterable Ground Floor + Tropical Modern Upper Block)
  const labFloorMat = new THREE.MeshStandardMaterial({
    map: cloneTexRepeat(pbr.labTile.map, 7, 5),
    bumpMap: cloneTexRepeat(pbr.labTile.bumpMap, 7, 5),
    bumpScale: 0.02,
    roughness: 0.42,
    metalness: 0.08,
  });
  const labFloor = addBox(20, 0.1, 16, -42, 0.05, -42, '#475569', { material: labFloorMat });
  labFloor.receiveShadow = true;

  // Ground-floor Lab walls
  const labWallMat = new THREE.MeshStandardMaterial({
    map: cloneTexRepeat(pbr.concrete.map, 4, 1.4),
    bumpMap: cloneTexRepeat(pbr.concrete.bumpMap, 4, 1.4),
    bumpScale: 0.04,
    roughness: 0.86,
    color: '#8e96a3',
  });
  addBox(20, 4.5, 0.6, -42, 2.25, -50, '#273449', { material: labWallMat, collide: true, castShadow: true });
  addBox(20, 4.5, 0.6, -42, 2.25, -34, '#273449', { material: labWallMat, collide: true, castShadow: true });
  // East wall with doorway at z=[-44..-40]
  addBox(0.6, 4.5, 6, -32, 2.25, -47, '#273449', { material: labWallMat, collide: true, castShadow: true });
  addBox(0.6, 4.5, 6, -32, 2.25, -37, '#273449', { material: labWallMat, collide: true, castShadow: true });
  addBox(0.6, 1.5, 4, -32, 3.75, -42, '#273449', { material: labWallMat });
  // Framed aluminum doorway lintel + cantilevered entrance canopy
  addBox(0.72, 0.25, 4.2, -32, 3.05, -42, '#1e293b', { metalness: 0.65, roughness: 0.35 });
  addBox(4.2, 0.26, 6.2, -29.8, 3.35, -42, '#334155', { castShadow: true });
  addColonnadePillars(-28.1, -42, 4.6, 3.25, 2, 'x');
  // West wall (Server Room doorway at z=[-44..-40])
  addBox(0.6, 4.5, 6, -52, 2.25, -47, '#273449', { material: labWallMat, collide: true });
  addBox(0.6, 4.5, 6, -52, 2.25, -37, '#273449', { material: labWallMat, collide: true });
  addBox(0.6, 1.5, 4, -52, 3.75, -42, '#273449', { material: labWallMat });

  // Upper Floor Block + Brise-soleil tropical louvers + Ribbon windows + Standing seam roof
  addBox(34, 4.6, 17, -48, 6.8, -42, '#64748b', { material: concreteWallMat, castShadow: true });
  // Horizontal overhang ledge between floors
  addBox(36.2, 0.42, 19.2, -48, 4.55, -42, '#475569', { material: concreteTrimMat, castShadow: true });

  const fcsWinMat = makeWindowMat('#7dd3fc', 0.55);
  addWindowStrip(-48, 6.9, -33.42, 30, 2.2, 'z', 7, fcsWinMat);
  addWindowStrip(-48, 6.9, -50.58, 30, 2.2, 'z', 7, fcsWinMat);
  addWindowStrip(-30.92, 6.9, -42, 14, 2.2, 'x', 3, fcsWinMat);

  // Vertical concrete sun-shading fins along South FSKTM facade
  for (let fx = -62; fx <= -34; fx += 4) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.28, 4.4, 0.9), concreteTrimMat);
    fin.position.set(fx, 6.8, -33.1);
    fin.castShadow = true;
    worldGroup.add(fin);
  }

  // Pitched dark metal roof & rooftop AC chiller units
  addPitchedHipRoof(-48, 9.1, -42, 34, 17, 3.4, metalRoofMat, 1.8);
  addBox(2.8, 1.2, 1.8, -38, 10.6, -42, '#64748b', { roughness: 0.6, metalness: 0.4 });
  addBox(2.2, 1.2, 1.8, -56, 10.6, -42, '#64748b', { roughness: 0.6, metalness: 0.4 });

  buildingsMeta.push({ name: 'FCS Lab', x: -48, z: -42, w: 34, d: 18, color: '#3b82f6' });
  addWorldLabel('Faculty of Computer Science', 'FSKTM · Lab & Server Room', -44, 15.2, -42, '#38bdf8', 17, 4.4);
  addGroundShadow(worldGroup, -48, -42, 42, 26, 0.35);

  // Server Room Enclosure (x [-64..-52], z [-48..-36])
  addBox(12, 0.1, 12, -58, 0.05, -42, '#334155', { material: labFloorMat }).receiveShadow = true;
  addBox(12, 4.5, 0.6, -58, 2.25, -48, '#161b26', { collide: true });
  addBox(12, 4.5, 0.6, -58, 2.25, -36, '#161b26', { collide: true });
  addBox(0.6, 4.5, 12, -64, 2.25, -42, '#161b26', { collide: true });
  for (let rz of [-45.5, -38.5]) {
    for (let rx of [-56, -60]) {
      addBox(1.4, 2.9, 1.4, rx, 1.45, rz, '#0f172a', { collide: true, metalness: 0.5, roughness: 0.4 });
      addBox(0.12, 0.14, 0.65, rx + 0.72, 2.25, rz, '#ef4444', {
        emissive: '#ef4444',
        emissiveIntensity: 1.5,
      });
      addBox(0.12, 0.1, 0.55, rx + 0.72, 1.85, rz, '#38bdf8', {
        emissive: '#0ea5e9',
        emissiveIntensity: 1.2,
      });
    }
  }

  // Lab interior ceiling fluorescent fixtures & ambient light
  const labLight = new THREE.PointLight('#bae6fd', 1.8, 22, 1.3);
  labLight.position.set(-42, 3.85, -42);
  worldGroup.add(labLight);
  for (const lx of [-46, -38]) {
    addBox(2.2, 0.1, 0.45, lx, 4.42, -42, '#f8fafc', {
      emissive: '#e0f2fe',
      emissiveIntensity: 1.1,
    });
  }

  // Lab Computer Workstations & Chairs
  for (const dz of [-46.5, -38.5]) {
    for (const dx of [-46, -40]) {
      addBox(2.2, 0.08, 1.05, dx, 0.80, dz, '#cbd5e1', { roughness: 0.55 });
      addBox(2.1, 0.76, 0.95, dx, 0.38, dz, '#334155', { collide: true, kind: 'prop', roughness: 0.8 });
      // Monitor + stand + glowing screen
      addBox(0.14, 0.2, 0.14, dx, 0.92, dz - 0.15, '#1e293b');
      addBox(0.68, 0.42, 0.06, dx, 1.16, dz - 0.15, '#0f172a', { metalness: 0.5, roughness: 0.35 });
      addBox(0.60, 0.34, 0.02, dx, 1.16, dz - 0.11, '#38bdf8', {
        emissive: '#0284c7',
        emissiveIntensity: 0.85,
      });
      // Keyboard
      addBox(0.46, 0.03, 0.18, dx, 0.85, dz + 0.18, '#1e293b');
    }
  }

  // Lab Whiteboard (Password Clues)
  let boardPuzzles = gameState.puzzles;
  const wbMesh = new THREE.Mesh(
    new THREE.BoxGeometry(4.4, 2.0, 0.14),
    new THREE.MeshStandardMaterial({ map: createWhiteboardTexture(boardPuzzles), roughness: 0.38 })
  );
  wbMesh.position.set(-42, 2.1, -49.55);
  worldGroup.add(wbMesh);
  interactables.push({
    id: 'whiteboard',
    mesh: wbMesh,
    position: wbMesh.position.clone(),
    range: 4.5,
    prompt: () => 'Inspect Whiteboard Clues',
    type: 'whiteboard',
  });

  // Instructor Lab PC Terminal
  const pcMesh = addBox(0.85, 0.65, 0.65, -35.5, 1.15, -45.5, '#38bdf8', {
    emissive: '#0284c7',
    emissiveIntensity: 0.95,
  });
  addBox(2.0, 0.85, 1.2, -35.5, 0.42, -45.5, '#334155', { collide: true, kind: 'prop' });
  interactables.push({
    id: 'lab_pc',
    mesh: pcMesh,
    position: pcMesh.position.clone(),
    range: 3.6,
    prompt: () =>
      gameState.labDoorUnlocked
        ? 'Lab PC Unlocked'
        : 'Unlock Lab PC (Password Puzzle)',
    type: 'lab_pc',
  });

  // Lab Exit Door (x = -32, z = -42)
  const labDoorMesh = addBox(0.28, 3.0, 3.9, -32, 1.5, -42, '#475569', {
    collide: true,
    tag: 'lab_door',
    metalness: 0.55,
    roughness: 0.38,
  });
  const labDoorCollider = colliders.find((c) => c.tag === 'lab_door');

  // Fuse Box outside Lab East wall
  const fuseBoxMesh = addBox(0.32, 1.1, 0.9, -31.55, 1.6, -37, '#991b1b', {
    emissive: '#dc2626',
    emissiveIntensity: 0.55,
    metalness: 0.45,
    roughness: 0.45,
  });
  interactables.push({
    id: 'fuse_box',
    mesh: fuseBoxMesh,
    position: fuseBoxMesh.position.clone(),
    range: 3.6,
    prompt: () =>
      gameState.powerRestored
        ? 'Fuse Box (Power On)'
        : 'Fix Fuse Box Wires (Restore Power)',
    type: 'fuse_box',
  });

  // Server Room Door & Binary Keypad (x = -52, z = -42)
  const serverDoorMesh = addBox(0.28, 3.0, 3.9, -52, 1.5, -42, '#1f2937', {
    collide: true,
    tag: 'server_door',
    metalness: 0.65,
    roughness: 0.35,
  });
  const serverDoorCollider = colliders.find((c) => c.tag === 'server_door');

  const keypadMesh = addBox(0.22, 0.68, 0.52, -51.6, 1.55, -39.4, '#dc2626', {
    emissive: '#ef4444',
    emissiveIntensity: 1.0,
  });
  addWorldLabel('Whiteboard Clues', 'Press E to Read', -42, 3.6, -49.2, '#fbbf24', 5.4, 1.6);
  addWorldLabel('Lab PC Terminal', 'Press E to Unlock Door', -35.5, 2.4, -45.5, '#38bdf8', 5.6, 1.6);
  addWorldLabel('Fuse Box', 'Press E to Restore Power', -30.5, 3.0, -37, '#f59e0b', 5.8, 1.7);
  addWorldLabel('Server Room', 'Binary Keypad (E)', -51.5, 3.2, -39.4, '#ef4444', 5.8, 1.7);
  interactables.push({
    id: 'server_keypad',
    mesh: keypadMesh,
    position: keypadMesh.position.clone(),
    range: 3.6,
    prompt: () =>
      gameState.serverDoorUnlocked
        ? 'Server Keypad (Unlocked)'
        : 'Use Server Binary Keypad',
    type: 'server_keypad',
  });

  // Keycard inside Server Room
  const keycardMesh = addBox(0.45, 0.08, 0.3, -58.5, 1.05, -42, '#38bdf8', {
    emissive: '#0ea5e9',
    emissiveIntensity: 1.35,
  });
  addBox(1.6, 0.95, 1.4, -58.5, 0.47, -42, '#1e293b', { collide: true, kind: 'prop' });
  interactables.push({
    id: 'keycard_pickup',
    mesh: keycardMesh,
    position: keycardMesh.position.clone(),
    range: 3.5,
    prompt: () => 'Pick Up Main Gate Keycard',
    type: 'keycard',
  });

  // Daniel's 1998 terminal on the Server Room back wall. It wakes up once the keycard is taken.
  addBox(0.2, 1.05, 1.3, -63.55, 1.55, -40, '#1f2937', { metalness: 0.4, roughness: 0.6 });
  const danielScreenMesh = addBox(0.04, 0.8, 1.05, -63.43, 1.55, -40, '#052e16', {
    emissive: '#10b981',
    emissiveIntensity: 1.4,
  });
  const danielLight = new THREE.PointLight('#34d399', 2.2, 8, 1.4);
  danielLight.position.set(-62.6, 1.7, -40);
  worldGroup.add(danielLight);
  interactables.push({
    id: 'daniel_terminal',
    mesh: danielScreenMesh,
    position: danielScreenMesh.position.clone(),
    range: 3.2,
    prompt: () => 'Read the Old Terminal',
    type: 'dialogue',
    sceneId: 'daniel_terminal',
  });

  // World Notice 1: Aina's Sticky Note on Lab Desk 4
  const ainaNoteMesh = addBox(0.36, 0.04, 0.28, -46, 0.87, -46.2, '#fde047', {
    emissive: '#ca8a04',
    emissiveIntensity: 0.55,
  });
  interactables.push({
    id: 'notice_aina_memo',
    mesh: ainaNoteMesh,
    position: ainaNoteMesh.position.clone(),
    range: 3.2,
    prompt: () => "Read Aina's Sticky Note",
    type: 'notice',
    noticeId: 'aina_memo',
  });
  addWorldLabel("Aina's Note", 'Press E to Read', -46, 2.05, -46.2, '#fde047', 4.4, 1.3);

  // 6. MAIN HALL (Dewan Besar / PKKSSAAS) & MULTI-TIERED CLOCK TOWER
  addBox(34, 8.8, 22, 0, 4.4, -78, '#94a3b8', { material: concreteWallMat, collide: true, castShadow: true });
  addBox(36, 0.5, 24, 0, 8.9, -78, '#475569', { material: concreteTrimMat });
  const hallWinMat = makeWindowMat('#ffd27d', 0.72);
  addWindowStrip(0, 5.2, -66.9, 28, 3.4, 'z', 6, hallWinMat);
  addWindowStrip(0, 5.2, -89.1, 28, 3.4, 'z', 6, hallWinMat);
  addPitchedHipRoof(0, 9.0, -78, 34, 22, 5.2, terracottaRoofMat, 2.6);
  // Ceremonial grand entrance portico steps & columns
  addBox(18, 0.45, 4.5, 0, 0.22, -65, '#64748b', { material: concreteTrimMat });
  addColonnadePillars(-11, -63.5, 8, 8.2, 3, 'x');
  addColonnadePillars(11, -63.5, 8, 8.2, 3, 'x');
  buildingsMeta.push({ name: 'Main Hall', x: 0, z: -78, w: 34, d: 22, color: '#6366f1' });
  addGroundShadow(worldGroup, 0, -78, 44, 32, 0.38);

  // Clock Tower Base, Shaft, Belfry & Spire (x=0, z=-64)
  addBox(7.8, 5.0, 7.8, 0, 2.5, -64, '#78716c', { material: concreteWallMat, collide: true, castShadow: true });
  addBox(8.6, 0.55, 8.6, 0, 5.1, -64, '#475569', { material: concreteTrimMat });
  addBox(6.8, 13.5, 6.8, 0, 11.8, -64, '#94a3b8', { material: concreteWallMat, castShadow: true });
  // Corner pilasters along tower shaft
  for (const sx of [-3.35, 3.35]) {
    for (const sz of [-67.35, -60.65]) {
      addBox(0.75, 19.2, 0.75, sx, 11.4, sz, '#4b5563', { material: concreteTrimMat });
    }
  }
  addBox(8.0, 0.65, 8.0, 0, 18.8, -64, '#374151', { material: darkTrimMat });
  addBox(6.4, 3.8, 6.4, 0, 20.9, -64, '#64748b', { material: concreteWallMat });
  addBox(8.2, 0.7, 8.2, 0, 23.0, -64, '#1e293b', { material: darkTrimMat });

  // Pyramidal terracotta Clock Tower spire + golden finial
  const spireCone = new THREE.Mesh(
    new THREE.ConeGeometry(5.6, 6.4, 4),
    terracottaRoofMat
  );
  spireCone.position.set(0, 26.4, -64);
  spireCone.rotation.y = Math.PI / 4;
  spireCone.castShadow = true;
  worldGroup.add(spireCone);

  const finial = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.2, 2.2, 8),
    new THREE.MeshStandardMaterial({ color: '#eab308', metalness: 0.85, roughness: 0.25 })
  );
  finial.position.set(0, 30.6, -64);
  worldGroup.add(finial);

  // Illuminated Clock Faces on ALL FOUR sides
  const clockTex = createClockFaceTexture();
  const clockFaceMat = new THREE.MeshStandardMaterial({
    map: clockTex,
    emissive: '#fde68a',
    emissiveMap: clockTex,
    emissiveIntensity: 0.75,
    roughness: 0.25,
  });
  const clockPositions = [
    [0, 16.5, -60.5, 0],
    [0, 16.5, -67.5, Math.PI],
    [3.5, 16.5, -64, Math.PI / 2],
    [-3.5, 16.5, -64, -Math.PI / 2],
  ];
  for (const [cx, cy, cz, ry] of clockPositions) {
    const face = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.4, 0.16), clockFaceMat);
    face.position.set(cx, cy, cz);
    face.rotation.y = ry;
    worldGroup.add(face);
  }

  // Ornate Secret Room Door under Clock Tower
  addBox(3.4, 3.4, 0.45, 0, 1.7, -60.15, '#334155', { material: concreteTrimMat });
  const secretDoorMesh = addBox(2.5, 2.75, 0.35, 0, 1.38, -60.05, '#78350f', {
    emissive: '#d97706',
    emissiveIntensity: 0.42,
    material: timberMat,
  });
  interactables.push({
    id: 'clock_secret',
    mesh: secretDoorMesh,
    position: new THREE.Vector3(0, 1.5, -59.5),
    range: 4.0,
    prompt: () =>
      gameState.clockSecretOpen
        ? 'Enter Hidden 1998 Room under Clock Tower'
        : `Sealed Clock Tower Door (${gameState.collectibles.length}/5 items needed)`,
    type: 'clock_secret',
  });

  addWorldLabel('Clock Tower & Main Hall', 'Dewan Besar · Secret Door (5 Items)', 0, 34.2, -64, '#fbbf24', 16.5, 4.4);
  addWorldLabel('Secret Chamber', 'Needs 5/5 Items (E)', 0, 3.7, -59.5, '#f59e0b', 6.4, 1.8);

  // World Notice 2: 1998 Memorial Plaque beside Clock Tower door
  const plaqueMesh = addBox(1.2, 0.9, 0.14, 2.8, 1.75, -60.1, '#92400e', {
    emissive: '#d97706',
    emissiveIntensity: 0.45,
    metalness: 0.65,
    roughness: 0.35,
  });
  interactables.push({
    id: 'notice_clock_plaque',
    mesh: plaqueMesh,
    position: new THREE.Vector3(2.8, 1.5, -59.6),
    range: 3.6,
    prompt: () => 'Read 1998 Memorial Plaque',
    type: 'notice',
    noticeId: 'clock_plaque',
  });
  addWorldLabel('1998 Plaque', 'Press E to Read', 2.8, 3.0, -59.6, '#fbbf24', 4.6, 1.3);

  // 7. SULTAN ABDUL SAMAD-INSPIRED LIBRARY (2-Storey Enterable Interior + Open West Porch!)
  const beforeInteriors = worldGroup.children.length;
  createInteriorSystem(worldGroup, {
    colliders,
    interactables,
    walkSurfaces,
    doors,
    hideSpots,
    chargers,
    addBox,
    addWorldLabel,
    concreteWallMat,
    concreteTrimMat,
    darkTrimMat,
    brickWallMat,
    timberMat,
  });
  const interiorObjects = worldGroup.children.slice(beforeInteriors);
  // Open covered porch slab + columns on west side (flush with road walkway)
  addBox(5.6, 0.06, 20.4, 42.6, 0.03, -45, '#64748b', { material: concreteTrimMat });
  addColonnadePillars(40.6, -45, 16, 4.8, 4, 'x', brickWallMat);
  // Second-floor porch soffit overhanging walkable porch
  addBox(5.6, 4.6, 20, 42.6, 7.1, -45, '#9f5240', { material: brickWallMat, castShadow: true });
  // Library reading windows glowing warm amber
  const libWinMat = makeWindowMat('#ffcf75', 0.85);
  addWindowStrip(52, 7.0, -34.62, 20, 2.5, 'z', 5, libWinMat);
  addWindowStrip(52, 7.0, -55.38, 20, 2.5, 'z', 5, libWinMat);
  addWindowStrip(54.5, 3.0, -34.62, 14, 2.2, 'z', 3, libWinMat);
  addWindowStrip(39.72, 7.0, -45, 17, 2.5, 'x', 4, libWinMat);
  addPitchedHipRoof(52, 9.4, -45, 24, 20, 4.6, terracottaRoofMat, 2.2);

  const libPorchLight = new THREE.PointLight('#ffcf75', 2.0, 18, 1.4);
  libPorchLight.position.set(42.8, 4.0, -45);
  worldGroup.add(libPorchLight);

  buildingsMeta.push({ name: 'Library', x: 52, z: -45, w: 24, d: 20, color: '#14b8a6' });
  addWorldLabel('University Library', '2 Storeys · Enter West Door (E)', 52, 16.5, -45, '#14b8a6', 17, 4.3);
  addGroundShadow(worldGroup, 52, -45, 32, 27, 0.36);

  // 8. LECTURE HALL (2-Storey Enterable Tropical Concrete Academic Block)
  // Exterior cornice overhang bands (hollow center so stairwell opens cleanly to 2nd floor!)
  addBox(30, 0.4, 1.2, -58, 4.2, 22.8, '#4b5563', { material: concreteTrimMat });
  addBox(30, 0.4, 1.2, -58, 4.2, 45.2, '#4b5563', { material: concreteTrimMat });
  addBox(1.2, 0.4, 24, -72.2, 4.2, 34, '#4b5563', { material: concreteTrimMat });
  addBox(1.2, 0.4, 24, -43.8, 4.2, 34, '#4b5563', { material: concreteTrimMat });
  const lecWinMat = makeWindowMat('#bae6fd', 0.5);
  addWindowStrip(-58, 5.9, 22.62, 24, 2.1, 'z', 6, lecWinMat);
  addWindowStrip(-58, 5.9, 45.38, 24, 2.1, 'z', 6, lecWinMat);
  addWindowStrip(-43.62, 5.9, 34, 18, 2.1, 'x', 4, lecWinMat);
  addPitchedHipRoof(-58, 7.8, 34, 28, 22, 4.2, metalRoofMat, 2.0);
  // Entrance canopy facing East road
  addBox(3.8, 0.28, 10, -42.5, 3.5, 34, '#334155');
  addColonnadePillars(-41.1, 34, 8, 3.4, 2, 'x');
  buildingsMeta.push({ name: 'Lecture Hall', x: -58, z: 34, w: 28, d: 22, color: '#a855f7' });
  addWorldLabel('Lecture Hall', '2 Storeys · Enter East Door (E)', -58, 14.5, 34, '#c084fc', 16, 4.2);
  addGroundShadow(worldGroup, -58, 34, 35, 29, 0.36);

  // 9. CAFETERIA PAVILION (Enterable Food Court + Outdoor Seating + Crates)
  const cafeWinMat = makeWindowMat('#ffd27d', 0.92);
  addWindowStrip(43.2, 2.7, 41.36, 7.5, 2.2, 'z', 2, cafeWinMat);
  addWindowStrip(56.8, 2.7, 41.36, 7.5, 2.2, 'z', 2, cafeWinMat);
  addPitchedHipRoof(50, 4.8, 32, 24, 18, 4.4, terracottaRoofMat, 2.8);
  // Outdoor covered terrace apron + wooden tables & benches (center lane kept open for doorway!)
  addWalkway(26, 10, 50, 44);
  for (const cx of [43, 57]) {
    const table = addBox(2.4, 0.1, 1.3, cx, 0.78, 45, '#7c5337', { material: timberMat, castShadow: true });
    table.receiveShadow = true;
    addBox(2.2, 0.72, 1.0, cx, 0.36, 45, '#334155', { collide: true, kind: 'prop' });
    buildParkBench(worldGroup, cx, 43.7, 0, colliders);
    buildParkBench(worldGroup, cx, 46.3, Math.PI, colliders);
  }
  // Maintenance crates inside southeast corner of Cafeteria near Old Floppy Disk ([56, 1.15, 39])
  addBox(1.4, 0.95, 1.4, 56, 0.475, 39.2, '#6d4c33', { material: timberMat, collide: true, kind: 'prop', castShadow: true });
  addBox(1.1, 0.85, 1.1, 57.5, 0.425, 39.5, '#5c3f2a', { material: timberMat, collide: true, kind: 'prop' });

  const cafeLight = new THREE.PointLight('#ffcf75', 2.6, 26, 1.35);
  cafeLight.position.set(50, 4.6, 42);
  worldGroup.add(cafeLight);
  buildingsMeta.push({ name: 'Cafeteria', x: 50, z: 32, w: 24, d: 18, color: '#f59e0b' });
  addWorldLabel('Cafeteria', 'Enter South Door (E) · Floppy Inside', 50, 11.8, 32, '#f59e0b', 16, 4.2);
  addGroundShadow(worldGroup, 50, 32, 32, 26, 0.35);

  // 10. RIPPLING REFLECTIVE LAKE & TIMBER BRIDGE
  const { waterUniforms } = buildCampusLakeAndBridge(worldGroup, buildingsMeta, colliders);
  addWorldLabel('Campus Lake & Bridge', 'Tasik · Walk Across Bridge', 88, 6.2, -4, '#38bdf8', 15, 4.0);

  // 11. SPORTS FIELD (Stadium Pitch, Goals with Net Backings, Floodlight Towers)
  const pitchTex = createSportsPitchTexture();
  const pitchMesh = new THREE.Mesh(
    new THREE.BoxGeometry(48, 0.08, 66),
    new THREE.MeshStandardMaterial({ map: pitchTex, roughness: 0.88 })
  );
  pitchMesh.position.set(-82, 0.04, 88);
  pitchMesh.receiveShadow = true;
  worldGroup.add(pitchMesh);

  // Subtle asphalt running-track apron border
  const trackMat = new THREE.MeshStandardMaterial({ color: '#5c2c2c', roughness: 0.9 });
  addBox(54, 0.05, 72, -82, 0.025, 88, '#5c2c2c', { material: trackMat });

  // Detailed steel goalposts
  const goalMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', metalness: 0.45, roughness: 0.35 });
  const netMat = new THREE.MeshBasicMaterial({ color: '#e2e8f0', wireframe: true, transparent: true, opacity: 0.35 });
  for (const gz of [56.5, 119.5]) {
    addBox(0.18, 2.5, 0.18, -85, 1.25, gz, '#f8fafc', { material: goalMat, collide: true, kind: 'prop' });
    addBox(0.18, 2.5, 0.18, -79, 1.25, gz, '#f8fafc', { material: goalMat, collide: true, kind: 'prop' });
    addBox(6.2, 0.18, 0.18, -82, 2.5, gz, '#f8fafc', { material: goalMat });
    const netDir = gz < 88 ? -0.9 : 0.9;
    const net = new THREE.Mesh(new THREE.BoxGeometry(6, 2.4, 1.6), netMat);
    net.position.set(-82, 1.2, gz + netDir);
    worldGroup.add(net);
  }
  for (const [fx, fz] of [[-106, 56], [-58, 56], [-106, 120], [-58, 120]]) {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.42, 12.2, 8), darkTrimMat);
    mast.position.set(fx, 6.1, fz);
    mast.castShadow = true;
    worldGroup.add(mast);
    addBox(2.2, 1.0, 0.65, fx, 12.4, fz, '#fef9c3', {
      emissive: '#fde047',
      emissiveIntensity: 1.2,
    });
    colliders.push({ minX: fx - 0.5, maxX: fx + 0.5, minZ: fz - 0.5, maxZ: fz + 0.5, enabled: true, kind: 'prop' });
  }
  const fieldLight = new THREE.PointLight('#fef3c7', 2.2, 55, 1.1);
  fieldLight.position.set(-82, 16, 88);
  worldGroup.add(fieldLight);

  buildingsMeta.push({ name: 'Sports Field', x: -82, z: 88, w: 48, d: 66, color: '#22c55e' });
  addWorldLabel('Sports Field', 'Padang · Floodlit Stadium', -82, 10.5, 88, '#22c55e', 15, 4.2);

  // 12. MAIN GATE (GRAND ARCH, GUARDHOUSE & BOOM BARRIER at z = 136)
  addBox(2.6, 6.8, 2.6, -7.8, 3.4, 136, '#9f5240', { material: brickWallMat, collide: true, castShadow: true });
  addBox(2.6, 6.8, 2.6, 7.8, 3.4, 136, '#9f5240', { material: brickWallMat, collide: true, castShadow: true });
  addBox(19.5, 1.6, 2.9, 0, 7.3, 136, '#1e293b', { material: darkTrimMat, castShadow: true });
  addPitchedHipRoof(0, 8.1, 136, 19, 3.4, 1.8, terracottaRoofMat, 1.0);
  // Security Guardhouse beside Main Gate (hollow enterable booth built in interiors.js)
  addPitchedHipRoof(-11.4, 3.1, 137.2, 4.4, 3.8, 1.4, terracottaRoofMat, 0.9);
  const gateBarrier = addBox(12.8, 2.4, 0.35, 0, 1.2, 136, '#dc2626', {
    collide: true,
    emissive: '#7f1d1d',
    emissiveIntensity: 0.45,
    metalness: 0.55,
    roughness: 0.35,
  });
  buildingsMeta.push({ name: 'Main Gate', x: 0, z: 136, w: 18, d: 5, color: '#ef4444' });
  addWorldLabel('Main Gate (Exit)', 'Pintu Utama · Swipe Keycard (E)', 0, 12.2, 136, '#ef4444', 16.5, 4.3);

  interactables.push({
    id: 'main_gate',
    mesh: gateBarrier,
    position: new THREE.Vector3(0, 1.5, 135.5),
    range: 5.0,
    prompt: () =>
      gameState.hasKeycard
        ? 'Swipe Keycard & Escape Main Gate'
        : 'Main Gate Locked (Find Keycard in FCS Server Room)',
    type: 'main_gate',
  });

  // World Notice 3: Pak Mat's Shift Log beside Main Gate Guardhouse
  const logMesh = addBox(0.55, 0.12, 0.42, -9.2, 1.05, 135.2, '#f59e0b', {
    emissive: '#b45309',
    emissiveIntensity: 0.55,
  });
  interactables.push({
    id: 'notice_guardhouse_log',
    mesh: logMesh,
    position: new THREE.Vector3(-9.2, 1.2, 134.8),
    range: 3.8,
    prompt: () => "Read Pak Mat's Shift Log",
    type: 'notice',
    noticeId: 'guardhouse_log',
  });
  addWorldLabel("Pak Mat's Log", 'Press E to Read', -9.2, 2.35, 134.8, '#fbbf24', 4.8, 1.3);

  // 13. COVERED BUS STOPS, BENCHES, TRASH BINS, SIGNBOARDS & STREETLAMPS
  buildBusStop(worldGroup, colliders, -8.5, 22, Math.PI / 2, flickeringLamps);
  buildBusStop(worldGroup, colliders, 8.5, -28, -Math.PI / 2, flickeringLamps);

  const benchCoords = [
    [-7.5, -48, Math.PI / 2],
    [7.5, -48, -Math.PI / 2],
    [66.2, -16, -Math.PI / 2],
    [66.2, 8, -Math.PI / 2],
    [-8.5, 62, Math.PI / 2],
    [8.5, 62, -Math.PI / 2],
    [35, -35, 0],
  ];
  benchCoords.forEach(([bx, bz, ry]) => buildParkBench(worldGroup, bx, bz, ry, colliders));

  buildTrashBin(worldGroup, -7.2, 18, colliders);
  buildTrashBin(worldGroup, 7.2, -24, colliders);
  buildTrashBin(worldGroup, 38, 42, colliders);
  buildTrashBin(worldGroup, 65.8, -12, colliders);

  buildDirectionalSign(worldGroup, -7.8, -12, Math.PI / 5, [
    '← FSKTM / Lecture Hall',
    '↑ Main Hall & Clock Tower',
    '→ Library & Lake Bridge',
  ], colliders);
  buildDirectionalSign(worldGroup, 7.8, 14, -Math.PI / 5, [
    '← Sports Field',
    '↓ Main Gate (Exit)',
    '→ Cafeteria',
  ], colliders);

  // Curved Cobra-Head Streetlamps
  const lampCoords = [
    [-6, -100, 1],
    [6, -60, -1],
    [-6, -20, 1],
    [6, 20, -1],
    [-6, 60, 1],
    [6, 105, -1],
    [-30, -5, 1],
    [30, 5, -1],
    [-70, -5, 1],
    [65, -5, -1],
  ];
  lampCoords.forEach(([lx, lz, dir], idx) => {
    buildStreetLamp(worldGroup, colliders, flickeringLamps, lx, lz, idx, dir);
  });

  // 14. SWAYING ORGANIC RAIN TREES, PALM TREES & INSTANCED OUTER FOREST
  const addRainTree = buildRainTreeBuilder(worldGroup, colliders, swayingTrees);
  const addPalmTree = buildPalmTreeBuilder(worldGroup, colliders, swayingTrees);

  const palmSpots = [
    [-12, -110, 1.08, 0.3], [-12, -85, 0.96, 1.9], [12, -85, 1.04, 4.1],
    [-12, 42, 1.02, 2.5], [12, 42, 0.95, 5.2], [66, -12, 1.1, 0.6],
    [66, 4, 0.98, 2.2], [110, -12, 1.05, 3.8], [110, 4, 1.12, 5.5],
    [-10, 118, 1.05, 1.1], [10, 118, 1.02, 4.6],
  ];
  palmSpots.forEach(([tx, tz, sc, ba]) => addPalmTree(tx, tz, sc, ba));

  const rainTreeSpots = [
    [-25, -70, 1.12], [25, -70, 1.08], [-25, 22, 1.0], [25, 22, 1.15],
    [-42, 62, 1.05], [35, 62, 1.1], [-95, -25, 1.2], [-95, 25, 1.1],
    [95, 42, 1.15], [95, -52, 1.12], [-115, -75, 1.25], [115, 92, 1.18],
  ];
  rainTreeSpots.forEach(([tx, tz, sc]) => addRainTree(tx, tz, sc));

  buildOuterForest(worldGroup);

  // 15. DETAILED PARKED CARS & RIDEABLE BICYCLES
  buildDetailedCar(worldGroup, colliders, -18, -56, 0, '#991b1b');
  buildDetailedCar(worldGroup, colliders, -23, -56, 0, '#1e3a8a');
  buildDetailedCar(worldGroup, colliders, 18, -58, Math.PI / 2, '#64748b');
  buildDetailedCar(worldGroup, colliders, 18, 54, 0, '#065f46');
  buildDetailedCar(worldGroup, colliders, -14, 112, Math.PI, '#b45309');

  buildDetailedBicycle(worldGroup, bikes, 'bike-fcs', -27, -42);
  buildDetailedBicycle(worldGroup, bikes, 'bike-lib', 38, -32);
  buildDetailedBicycle(worldGroup, bikes, 'bike-cafe', 38, 28);
  buildDetailedBicycle(worldGroup, bikes, 'bike-field', -54, 72);

  // 16. 5 GLOWING 1998 COLLECTIBLES
  COLLECTIBLE_DEFS.forEach((item) => {
    const group = new THREE.Group();
    group.position.set(item.position[0], item.position[1], item.position[2]);

    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.35, 0.14),
      new THREE.MeshStandardMaterial({
        color: '#fbbf24',
        emissive: '#f59e0b',
        emissiveIntensity: 1.5,
      })
    );
    group.add(box);
    group.add(new THREE.PointLight('#fbbf24', 1.4, 7));

    worldGroup.add(group);
    collectibleMeshes.set(item.id, group);

    interactables.push({
      id: item.id,
      mesh: group,
      position: group.position,
      range: 3.4,
      prompt: () => `Pick Up ${item.name}`,
      type: 'collectible',
      collectibleId: item.id,
    });
  });

  // 17. EMERGENCY POWER BANK (+4% Battery near Lecture Hall)
  const powerBankGroup = new THREE.Group();
  powerBankGroup.position.set(-42, 0.95, 24);
  const pbBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 0.24, 0.3),
    new THREE.MeshStandardMaterial({
      color: '#10b981',
      emissive: '#059669',
      emissiveIntensity: 1.4,
    })
  );
  powerBankGroup.add(pbBody);
  powerBankGroup.add(new THREE.PointLight('#10b981', 1.4, 7));
  worldGroup.add(powerBankGroup);
  addWorldLabel('Power Bank (+4%)', 'Press E to Recharge', -42, 2.3, 24, '#10b981', 5.4, 1.5);
  interactables.push({
    id: 'power_bank',
    mesh: powerBankGroup,
    position: powerBankGroup.position,
    range: 3.5,
    prompt: () => 'Pick Up Emergency Power Bank (+4% Battery)',
    type: 'power_bank',
  });

  // 18. DRIFTING NIGHT FIREFLIES / MOTHS
  const fireflyAnchors = [
    [-6, 5.2, -20], [6, 5.2, 20], [-6, 5.2, 60],
    [72, 1.8, -12], [104, 1.8, 4], [88, 2.1, -4],
    [48, 3.2, 42], [-8.5, 2.4, 22],
  ];
  const updateFireflies = buildFireflies(worldGroup, fireflyAnchors);

  // 19. FRIENDLY NPCs, REALISTIC ANIMATED INTERIOR PROPS & FLUSH DOOR-TO-ROAD WALKWAYS
  const beforeProps = worldGroup.children.length;
  const updateLivingDetails = buildCampusLivingDetails({
    worldGroup,
    colliders,
    interactables,
    addWorldLabel,
  });
  // Only the moon casts shadows, and it cannot reach furniture under a roof
  const indoorProps = worldGroup.children.slice(beforeProps);
  indoorProps.forEach((prop) => prop.traverse((part) => { part.castShadow = false; }));
  batchStaticMeshes(worldGroup, [...interiorObjects, ...indoorProps]);

  let lastElapsed = 0;

  // Per-frame world updates (doors, flickering lamps, power grid glow, water ripples, wind sway)
  function updateWorld(elapsed, camera, playerPos) {
    const dt = Math.min(0.05, Math.max(0.001, elapsed - lastElapsed));
    lastElapsed = elapsed;

    updateLabels(elapsed, camera, playerPos);

    // A new game has a new code, so the whiteboard is written again
    if (boardPuzzles !== gameState.puzzles) {
      boardPuzzles = gameState.puzzles;
      wbMesh.material.map.dispose();
      wbMesh.material.map = createWhiteboardTexture(boardPuzzles);
    }

    // Smoothly animate swinging hinged doors & sync closed collider state
    for (const door of doors.values()) {
      door.targetAngle = door.isOpen ? door.openAngle : 0;
      const diff = door.targetAngle - door.currentAngle;
      if (Math.abs(diff) > 0.015) {
        door.currentAngle += diff * Math.min(1, dt * 20.0);
        door.pivot.rotation.y = door.currentAngle;
      } else if (door.currentAngle !== door.targetAngle) {
        door.currentAngle = door.targetAngle;
        door.pivot.rotation.y = door.targetAngle;
      }
      door.collider.enabled = !door.isOpen;
    }

    // Update wall charger LEDs & glow lights
    for (const ch of chargers.values()) {
      const used = gameState.usedChargerIds.includes(ch.id);
      ch.ledMat.color.set(used ? '#475569' : '#10b981');
      ch.ledMat.emissive.set(used ? '#1e293b' : '#10b981');
      ch.ledMat.emissiveIntensity = used ? 0.15 : 1.35 + Math.sin(elapsed * 3.2) * 0.25;
      ch.light.intensity = used ? 0.08 : 0.9;
    }

    if (labDoorCollider) {
      labDoorCollider.enabled = !gameState.labDoorUnlocked;
      labDoorMesh.visible = !gameState.labDoorUnlocked;
    }
    if (serverDoorCollider) {
      serverDoorCollider.enabled = !gameState.serverDoorUnlocked;
      serverDoorMesh.visible = !gameState.serverDoorUnlocked;
    }

    keycardMesh.visible = !gameState.hasKeycard;

    const danielOnline = isSceneAvailable('daniel_terminal', gameState);
    danielScreenMesh.visible = danielOnline;
    danielLight.intensity = danielOnline ? 2.2 + Math.sin(elapsed * 9) * 0.4 : 0;

    powerBankGroup.visible = !gameState.powerBankCollected;
    if (!gameState.powerBankCollected) {
      powerBankGroup.rotation.y = elapsed * 2.0;
      powerBankGroup.position.y = 0.95 + Math.sin(elapsed * 2.8) * 0.1;
    }

    // Animate rippling lake water
    waterUniforms.uTime.value = elapsed;

    // Gentle breeze sway on rain trees & palm crowns
    for (let i = 0; i < swayingTrees.length; i++) {
      const st = swayingTrees[i];
      st.node.rotation.z = Math.sin(elapsed * st.speed + st.phase) * st.amp;
      st.node.rotation.x = Math.cos(elapsed * st.speed * 0.78 + st.phase) * (st.amp * 0.7);
    }

    updateFireflies(elapsed);
    updateLivingDetails(elapsed, dt);

    // Dynamic Fog balancing cinematic visibility vs horror intensity
    const baseFog = gameState.powerRestored ? 0.0072 : 0.0092;
    const horrorFogBoost = gameState.horrorIntensity * 0.007;
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.density = baseFog + horrorFogBoost;
    }

    const phantomBlackout =
      gameState.horrorIntensity > 0.65 && Math.sin(elapsed * 23) > 0.35;

    flickeringLamps.forEach((lamp) => {
      const base = gameState.powerRestored ? (lamp.baseIntensity ?? 2.8) : (lamp.baseIntensity ?? 2.8) * 0.45;
      if (phantomBlackout) {
        lamp.light.intensity = 0.12;
        lamp.bulbMat.emissiveIntensity = 0.12;
      } else if (lamp.flickers) {
        const w = Math.sin(elapsed * 8.2 + lamp.phase) * Math.sin(elapsed * 19.7 + lamp.phase);
        const dim = w > 0.65 ? 0.18 : base;
        lamp.light.intensity = dim;
        lamp.bulbMat.emissiveIntensity = dim > 0.35 ? 1.5 : 0.18;
      } else {
        lamp.light.intensity = base;
        lamp.bulbMat.emissiveIntensity = gameState.powerRestored ? 1.5 : 0.85;
      }
    });

    // Building windows brighten smoothly when campus power is restored
    const winMult = phantomBlackout ? 0.25 : gameState.powerRestored ? 1.15 : 0.6;
    for (let i = 0; i < windowMaterials.length; i++) {
      windowMaterials[i].mat.emissiveIntensity = windowMaterials[i].baseIntensity * winMult;
    }

    COLLECTIBLE_DEFS.forEach((item) => {
      const mesh = collectibleMeshes.get(item.id);
      if (!mesh) return;
      const picked = gameState.collectibles.includes(item.id);
      mesh.visible = !picked;
      if (!picked) {
        mesh.rotation.y = elapsed * 1.8;
        mesh.position.y = item.position[1] + Math.sin(elapsed * 2.6) * 0.12;
      }
    });
  }

  return {
    worldGroup,
    colliders,
    interactables,
    walkSurfaces,
    doors,
    hideSpots,
    chargers,
    bikes,
    buildingsMeta,
    updateWorld,
  };
}
