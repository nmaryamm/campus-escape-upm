import * as THREE from 'three';
import { gameState } from '../game/state.js';
import { cloneTexRepeat, getPBRTextures } from './textures.js';

/**
 * Modular interior builders for enterable UPM After Dark buildings:
 * - Hinged E-to-open/shut swinging doors
 * - Walkable multi-storey Library & Lecture Hall (stairs + railings + 2nd floor)
 * - Enterable Cafeteria & Main Gate Guardhouse
 * - Hiding booths/lockers, glowing green wall phone chargers & interior story notes
 */

function createStallSignTexture(title, subtitle, bg = '#7f1d1d', accent = '#fde047') {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 496, 112);
  ctx.fillStyle = accent;
  ctx.font = 'bold 42px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, 256, 62);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 22px monospace';
  ctx.fillText(subtitle, 256, 98);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCctvTexture(label) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 160;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#07131d';
  ctx.fillRect(0, 0, 256, 160);
  // Subtle scanlines
  ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
  for (let y = 0; y < 160; y += 6) ctx.fillRect(0, y, 256, 2);
  // Stylized campus corridor silhouette
  ctx.fillStyle = '#10283a';
  ctx.fillRect(20, 72, 216, 68);
  ctx.fillStyle = '#1e3a5f';
  ctx.fillRect(88, 48, 80, 54);
  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(120, 38, 16, 6);
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 14px monospace';
  ctx.fillText(label, 14, 24);
  ctx.fillStyle = '#ef4444';
  ctx.fillText('REC', 210, 24);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBookshelfGroup(w, h, d, timberMat) {
  const g = new THREE.Group();
  const alongX = w >= d;
  const span = alongX ? w : d;
  const depth = alongX ? d : w;

  // Deterministic pseudo-random helper so shelves stay crisp and stable
  let seed = Math.round((w * 137 + h * 73 + d * 41) * 100);
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Structural open bookcase frame: top crown, bottom plinth, center spine, side panels
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(alongX ? span : depth, 0.14, alongX ? depth : span),
    timberMat
  );
  base.position.y = 0.07;
  base.castShadow = true;
  base.receiveShadow = true;
  g.add(base);

  const crown = new THREE.Mesh(
    new THREE.BoxGeometry(alongX ? span + 0.06 : depth + 0.08, 0.12, alongX ? depth + 0.08 : span + 0.06),
    timberMat
  );
  crown.position.y = h - 0.06;
  crown.castShadow = true;
  g.add(crown);

  // Center thin divider board so books sit realistically on BOTH sides
  const divider = new THREE.Mesh(
    new THREE.BoxGeometry(alongX ? span - 0.08 : 0.05, h - 0.18, alongX ? 0.05 : span - 0.08),
    timberMat
  );
  divider.position.y = h / 2;
  g.add(divider);

  // End uprights & middle vertical support
  [-span / 2 + 0.04, 0, span / 2 - 0.04].forEach((offset, idx) => {
    const thick = idx === 1 ? 0.045 : 0.075;
    const post = new THREE.Mesh(
      new THREE.BoxGeometry(alongX ? thick : depth, h - 0.14, alongX ? depth : thick),
      timberMat
    );
    post.position.set(alongX ? offset : 0, h / 2, alongX ? 0 : offset);
    post.castShadow = true;
    post.receiveShadow = true;
    g.add(post);
  });

  const bookColors = [
    '#991b1b', '#7f1d1d', '#1e3a8a', '#1d4ed8', '#14532d',
    '#15803d', '#92400e', '#b45309', '#581c87', '#334155',
    '#0f766e', '#9a3412', '#1e293b', '#be123c',
  ];
  const coverMats = bookColors.map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.78 })
  );
  const pageMat = new THREE.MeshStandardMaterial({ color: '#fef3c7', roughness: 0.92 });
  const goldMat = new THREE.MeshStandardMaterial({ color: '#eab308', metalness: 0.65, roughness: 0.35 });

  const shelfCount = 5;
  const usableH = h - 0.28;
  const bayH = usableH / shelfCount;
  const bookDepth = Math.min(0.24, (depth - 0.1) * 0.48);

  for (let r = 0; r < shelfCount; r++) {
    const shelfTopY = 0.14 + r * bayH;
    const plank = new THREE.Mesh(
      new THREE.BoxGeometry(alongX ? span - 0.06 : depth, 0.04, alongX ? depth : span - 0.06),
      timberMat
    );
    plank.position.y = shelfTopY;
    plank.receiveShadow = true;
    g.add(plank);

    // Populate both sides of the double-sided aisle shelf
    for (const side of [-1, 1]) {
      const sideOffset = side * (bookDepth * 0.5 + 0.035);
      // Two bays split by the center vertical support
      for (const bayIdx of [-1, 1]) {
        const bayStart = bayIdx < 0 ? -span / 2 + 0.1 : 0.05;
        const bayEnd = bayIdx < 0 ? -0.05 : span / 2 - 0.1;
        let cursor = bayStart;
        while (cursor < bayEnd - 0.09) {
          // Occasional natural gap or horizontal stacked pile
          const roll = rand();
          if (roll < 0.08) {
            cursor += 0.12;
            continue;
          }
          if (roll < 0.18 && cursor + 0.28 < bayEnd) {
            const stackCount = 3 + Math.floor(rand() * 2);
            let stackY = shelfTopY + 0.02;
            for (let k = 0; k < stackCount; k++) {
              const bh = 0.042 + rand() * 0.018;
              const bl = 0.21 + rand() * 0.04;
              const mat = coverMats[Math.floor(rand() * coverMats.length)];
              const bMesh = new THREE.Mesh(
                new THREE.BoxGeometry(alongX ? bl : bookDepth * 0.92, bh, alongX ? bookDepth * 0.92 : bl),
                mat
              );
              const px = alongX ? cursor + bl / 2 : sideOffset;
              const pz = alongX ? sideOffset : cursor + bl / 2;
              bMesh.position.set(px, stackY + bh / 2, pz);
              bMesh.rotation.y = (rand() - 0.5) * 0.14;
              g.add(bMesh);
              stackY += bh;
            }
            cursor += 0.3;
            continue;
          }

          const thick = 0.042 + rand() * 0.032;
          const bh = Math.min(bayH - 0.09, 0.22 + rand() * 0.13);
          const tilt = rand() < 0.16 && cursor + thick + 0.1 < bayEnd ? (rand() > 0.5 ? 0.18 : -0.18) : 0;
          const mat = coverMats[Math.floor(rand() * coverMats.length)];
          const book = new THREE.Mesh(
            new THREE.BoxGeometry(alongX ? thick : bookDepth, bh, alongX ? bookDepth : thick),
            mat
          );
          const posAlong = cursor + thick / 2 + (tilt !== 0 ? 0.02 : 0);
          const px = alongX ? posAlong : sideOffset + (rand() - 0.5) * 0.02;
          const pz = alongX ? sideOffset + (rand() - 0.5) * 0.02 : posAlong;
          book.position.set(px, shelfTopY + 0.02 + bh / 2, pz);
          if (alongX) book.rotation.z = tilt;
          else book.rotation.x = tilt;
          g.add(book);

          // Tiny cream page-edge sliver on top so books look like real volumes
          const pages = new THREE.Mesh(
            new THREE.BoxGeometry(
              alongX ? thick * 0.72 : bookDepth - 0.025,
              0.015,
              alongX ? bookDepth - 0.025 : thick * 0.72
            ),
            pageMat
          );
          pages.position.set(px, shelfTopY + 0.02 + bh - 0.008, pz);
          g.add(pages);

          // Subtle gold spine strip on ~35% of hardcovers
          if (rand() < 0.35) {
            const band = new THREE.Mesh(
              new THREE.BoxGeometry(
                alongX ? thick * 0.8 : 0.012,
                0.022,
                alongX ? 0.012 : thick * 0.8
              ),
              goldMat
            );
            band.position.set(
              alongX ? px : sideOffset + side * (bookDepth * 0.5 + 0.003),
              shelfTopY + 0.02 + bh * 0.72,
              alongX ? sideOffset + side * (bookDepth * 0.5 + 0.003) : pz
            );
            g.add(band);
          }

          cursor += thick + (tilt !== 0 ? 0.05 : 0.006);
        }
      }
    }
  }
  return g;
}

export function createInteriorSystem(worldGroup, ctx) {
  const {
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
  } = ctx;

  const pbr = getPBRTextures();
  const libFloorMat = new THREE.MeshStandardMaterial({
    map: cloneTexRepeat(pbr.labTile.map, 6, 6),
    bumpMap: cloneTexRepeat(pbr.labTile.bumpMap, 6, 6),
    bumpScale: 0.02,
    roughness: 0.52,
    color: '#c9bba8',
  });
  const cafeFloorMat = new THREE.MeshStandardMaterial({
    map: cloneTexRepeat(pbr.labTile.map, 8, 6),
    roughness: 0.48,
    color: '#b5aa9c',
  });
  const lectureFloorMat = new THREE.MeshStandardMaterial({
    map: cloneTexRepeat(pbr.concrete.map, 5, 4),
    roughness: 0.78,
    color: '#7a828f',
  });
  const stairTimberMat = new THREE.MeshStandardMaterial({
    map: cloneTexRepeat(pbr.timber.map, 3, 1),
    color: '#8c6240',
    roughness: 0.74,
  });
  const glassPaneMat = new THREE.MeshPhysicalMaterial({
    color: '#bae6fd',
    roughness: 0.1,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
  });
  const handleMat = new THREE.MeshStandardMaterial({
    color: '#eab308',
    metalness: 0.85,
    roughness: 0.22,
  });
  const lockerMat = new THREE.MeshStandardMaterial({
    color: '#334155',
    metalness: 0.42,
    roughness: 0.52,
  });
  const woodBoothMat = new THREE.MeshStandardMaterial({
    map: cloneTexRepeat(pbr.timber.map, 1, 2),
    color: '#6b452c',
    roughness: 0.76,
  });

  /**
   * Builds a solid wall box with explicit vertical floor bounds.
   */
  function addWall(w, h, d, x, minY, z, mat, opts = {}) {
    const cy = minY + h / 2;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, cy, z);
    if (opts.castShadow) mesh.castShadow = true;
    mesh.receiveShadow = opts.receiveShadow !== false;
    worldGroup.add(mesh);

    if (opts.collide !== false) {
      colliders.push({
        minX: x - w / 2,
        maxX: x + w / 2,
        minZ: z - d / 2,
        maxZ: z + d / 2,
        minY,
        maxY: minY + h,
        enabled: true,
        kind: opts.kind || 'wall',
        tag: opts.tag || null,
      });
    }
    return mesh;
  }

  /**
   * Builds a hinged door that smoothly swings open/shut when pressing E.
   * axis = 'z': door leaf lies along Z at fixed X.
   * axis = 'x': door leaf lies along X at fixed Z.
   */
  function addSwingDoor({
    id,
    hingeX,
    hingeZ,
    baseY = 0,
    width = 2.6,
    height = 2.8,
    axis = 'z',
    openAngle = Math.PI * 0.52,
    label = 'Door',
    color = '#6e472d',
    isMetal = false,
  }) {
    const pivot = new THREE.Group();
    pivot.position.set(hingeX, baseY, hingeZ);
    pivot.userData.moving = true;
    worldGroup.add(pivot);

    const thickness = 0.14;
    const doorMat = new THREE.MeshStandardMaterial({
      color,
      roughness: isMetal ? 0.36 : 0.68,
      metalness: isMetal ? 0.55 : 0.08,
    });

    const leafW = axis === 'x' ? width : thickness;
    const leafD = axis === 'z' ? width : thickness;
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(leafW, height, leafD), doorMat);
    leaf.position.set(
      axis === 'x' ? width / 2 : 0,
      height / 2,
      axis === 'z' ? width / 2 : 0
    );
    leaf.castShadow = true;
    leaf.receiveShadow = true;
    pivot.add(leaf);

    // Subtle vision window pane
    const winW = axis === 'x' ? Math.min(0.9, width * 0.45) : thickness + 0.03;
    const winD = axis === 'z' ? Math.min(0.9, width * 0.45) : thickness + 0.03;
    const win = new THREE.Mesh(new THREE.BoxGeometry(winW, 0.72, winD), glassPaneMat);
    win.position.set(
      axis === 'x' ? width * 0.55 : 0,
      height * 0.66,
      axis === 'z' ? width * 0.55 : 0
    );
    pivot.add(win);

    // Door handles on both sides
    const handleOffset = width - 0.32;
    const hMesh = new THREE.Mesh(
      new THREE.BoxGeometry(axis === 'x' ? 0.14 : 0.32, 0.08, axis === 'z' ? 0.14 : 0.32),
      handleMat
    );
    hMesh.position.set(
      axis === 'x' ? handleOffset : 0,
      1.05,
      axis === 'z' ? handleOffset : 0
    );
    pivot.add(hMesh);

    const cx = axis === 'x' ? hingeX + width / 2 : hingeX;
    const cz = axis === 'z' ? hingeZ + width / 2 : hingeZ;

    // Frame trim jambs
    const jambMat = darkTrimMat;
    if (axis === 'z') {
      addWall(0.28, height + 0.16, 0.18, hingeX, baseY, hingeZ - 0.09, jambMat, { collide: false });
      addWall(0.28, height + 0.16, 0.18, hingeX, baseY, hingeZ + width + 0.09, jambMat, { collide: false });
      addWall(0.32, 0.18, width + 0.36, hingeX, baseY + height, cz, jambMat, { collide: false });
    } else {
      addWall(0.18, height + 0.16, 0.28, hingeX - 0.09, baseY, hingeZ, jambMat, { collide: false });
      addWall(0.18, height + 0.16, 0.28, hingeX + width + 0.09, baseY, hingeZ, jambMat, { collide: false });
      addWall(width + 0.36, 0.18, 0.32, cx, baseY + height, hingeZ, jambMat, { collide: false });
    }

    const collider = {
      minX: cx - (axis === 'x' ? width / 2 : 0.18),
      maxX: cx + (axis === 'x' ? width / 2 : 0.18),
      minZ: cz - (axis === 'z' ? width / 2 : 0.18),
      maxZ: cz + (axis === 'z' ? width / 2 : 0.18),
      minY: baseY,
      maxY: baseY + height,
      enabled: true,
      kind: 'wall',
      tag: `door_${id}`,
    };
    colliders.push(collider);

    const doorObj = {
      id,
      label,
      pivot,
      isOpen: false,
      currentAngle: 0,
      targetAngle: 0,
      openAngle,
      collider,
    };
    doors.set(id, doorObj);

    interactables.push({
      id: `door_int_${id}`,
      mesh: leaf,
      position: new THREE.Vector3(cx, baseY + 1.25, cz),
      range: 3.4,
      minY: baseY - 0.4,
      maxY: baseY + height,
      prompt: () => (doorObj.isOpen ? `Close ${label}` : `Open ${label}`),
      type: 'door',
      doorId: id,
    });
  }

  /**
   * Builds a hiding booth/locker where the student can duck inside safely from guards.
   */
  function addHideSpot({ id, x, z, baseY = 0, rotY = 0, label = 'Wooden Study Booth', isWood = true }) {
    const g = new THREE.Group();
    g.position.set(x, baseY, z);
    g.rotation.y = rotY;

    const mat = isWood ? woodBoothMat : lockerMat;
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.25, 0.95), mat);
    body.position.y = 1.125;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    // Recessed front door panel + vent slats
    const trim = new THREE.Mesh(new THREE.BoxGeometry(1.06, 1.98, 0.06), darkTrimMat);
    trim.position.set(0, 1.08, 0.48);
    g.add(trim);
    for (let i = 0; i < 4; i++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.05, 0.07), handleMat);
      slat.position.set(0, 1.48 + i * 0.1, 0.49);
      g.add(slat);
    }
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), handleMat);
    knob.position.set(0.36, 1.02, 0.54);
    g.add(knob);
    worldGroup.add(g);

    const hw = Math.abs(Math.cos(rotY)) * 0.68 + Math.abs(Math.sin(rotY)) * 0.5;
    const hd = Math.abs(Math.sin(rotY)) * 0.68 + Math.abs(Math.cos(rotY)) * 0.5;
    colliders.push({
      minX: x - hw,
      maxX: x + hw,
      minZ: z - hd,
      maxZ: z + hd,
      minY: baseY,
      maxY: baseY + 2.3,
      enabled: true,
      kind: 'prop',
    });

    const fwdX = Math.sin(rotY);
    const fwdZ = Math.cos(rotY);
    const spot = {
      id,
      label,
      camPos: new THREE.Vector3(x + fwdX * 0.42, baseY + 1.55, z + fwdZ * 0.42),
      lookAt: new THREE.Vector3(x + fwdX * 5.0, baseY + 1.4, z + fwdZ * 5.0),
      exitPos: new THREE.Vector3(x + fwdX * 1.25, baseY, z + fwdZ * 1.25),
    };
    hideSpots.set(id, spot);

    interactables.push({
      id: `hide_${id}`,
      mesh: body,
      position: new THREE.Vector3(x + fwdX * 0.6, baseY + 1.15, z + fwdZ * 0.6),
      range: 2.8,
      minY: baseY - 0.3,
      maxY: baseY + 2.4,
      prompt: () => `Hide inside ${label}`,
      type: 'hide_spot',
      hideSpotId: id,
    });
    addWorldLabel('Hide', 'Press E', x + fwdX * 0.55, baseY + 2.55, z + fwdZ * 0.55, '#38bdf8', 2.8, 0.9);
  }

  /**
   * Adds a one-time glowing emerald wall phone charger station (+3% battery, up to 15%).
   */
  function addWallCharger({ id, x, z, baseY = 0, rotY = 0, label = 'Wall Charger' }) {
    const g = new THREE.Group();
    g.position.set(x, baseY + 1.22, z);
    g.rotation.y = rotY;

    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.56, 0.12), darkTrimMat);
    g.add(plate);

    const ledMat = new THREE.MeshStandardMaterial({
      color: '#10b981',
      emissive: '#10b981',
      emissiveIntensity: 1.5,
      roughness: 0.3,
    });
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 0.15), ledMat);
    led.position.y = 0.12;
    g.add(led);

    const pLight = new THREE.PointLight('#34d399', 0.9, 4.5);
    pLight.position.set(0, 0.1, 0.35);
    g.add(pLight);

    worldGroup.add(g);
    ledMat.userData.live = true;
    chargers.set(id, { id, ledMat, light: pLight });

    const fwdX = Math.sin(rotY);
    const fwdZ = Math.cos(rotY);
    interactables.push({
      id: `charger_${id}`,
      mesh: plate,
      position: new THREE.Vector3(x + fwdX * 0.35, baseY + 1.2, z + fwdZ * 0.35),
      range: 3.1,
      minY: baseY - 0.3,
      maxY: baseY + 2.4,
      prompt: () =>
        gameState.usedChargerIds.includes(id)
          ? `${label} (Used)`
          : `Recharge Phone (+3% Battery)`,
      type: 'charger',
      chargerId: id,
    });
    addWorldLabel('Phone Charger', '+3% Battery (E)', x + fwdX * 0.45, baseY + 2.05, z + fwdZ * 0.45, '#10b981', 3.4, 1.0);
  }

  /**
   * Builds a solid interior staircase mesh + linear ramp walkSurface.
   */
  function addStaircase({ minX, maxX, minZ, maxZ, y0, y1, mat, steps = 15, ceilingY }) {
    const run = maxX - minX;
    const width = maxZ - minZ;
    const stepW = run / steps;
    const rising = y1 >= y0;

    for (let i = 0; i < steps; i++) {
      const t = (i + 0.5) / steps;
      const topY = y0 + (y1 - y0) * t;
      const treadH = Math.max(0.24, Math.abs(y1 - y0) / steps + 0.1);
      const sx = minX + (i + 0.5) * stepW;
      const sz = (minZ + maxZ) / 2;
      const step = new THREE.Mesh(
        new THREE.BoxGeometry(stepW + 0.04, treadH, width),
        mat
      );
      step.position.set(sx, topY - treadH / 2, sz);
      step.castShadow = true;
      step.receiveShadow = true;
      worldGroup.add(step);
    }

    // Sloped handrail on the interior open side
    const slopeLen = Math.hypot(run, y1 - y0);
    const angle = Math.atan2(y1 - y0, run);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.09, 0.09), darkTrimMat);
    rail.position.set((minX + maxX) / 2, (y0 + y1) / 2 + 0.95, rising ? maxZ - 0.1 : minZ + 0.1);
    rail.rotation.z = angle;
    worldGroup.add(rail);

    walkSurfaces.push({
      minX: minX - 0.45,
      maxX: maxX + 0.45,
      minZ,
      maxZ,
      slopeAxis: 'x',
      y0,
      y1,
      ceilingY,
    });
  }

  /**
   * Builds a readable interior story note prop.
   */
  function addNoteProp({ id, noticeId, x, y, z, label, color = '#fde047', minY = 0, maxY = 2.6 }) {
    const noteMesh = addBox(0.42, 0.04, 0.32, x, y, z, color, {
      emissive: color === '#fde047' ? '#ca8a04' : '#0284c7',
      emissiveIntensity: 0.65,
    });
    interactables.push({
      id,
      mesh: noteMesh,
      position: new THREE.Vector3(x, y, z),
      range: 3.1,
      minY,
      maxY,
      prompt: () => `Read ${label}`,
      type: 'notice',
      noticeId,
    });
    addWorldLabel(label, 'Press E to Read', x, y + 0.9, z, color, 4.0, 1.15);
  }

  // =========================================================================
  // 1. UNIVERSITY LIBRARY (2 STOREYS, ENTERABLE FROM WEST PORCH)
  // Interior bounds: x=[45.5..63.7], z=[-54.7..-35.3]
  // =========================================================================
  const libFloor = new THREE.Mesh(new THREE.BoxGeometry(18.8, 0.12, 20), libFloorMat);
  libFloor.position.set(54.6, 0.06, -45);
  libFloor.receiveShadow = true;
  worldGroup.add(libFloor);

  // Exterior perimeter walls (height 9.4m)
  addWall(18.8, 9.4, 0.6, 54.6, 0, -55, brickWallMat, { castShadow: true }); // North
  addWall(18.8, 9.4, 0.6, 54.6, 0, -35, brickWallMat, { castShadow: true }); // South
  addWall(0.6, 9.4, 20.0, 64.0, 0, -45, brickWallMat, { castShadow: true }); // East
  // West wall split around main doorway z=[-46.4..-43.6]
  addWall(0.6, 9.4, 8.6, 45.2, 0, -50.7, brickWallMat, { castShadow: true });
  addWall(0.6, 9.4, 8.6, 45.2, 0, -39.3, brickWallMat, { castShadow: true });
  addWall(0.6, 6.5, 2.8, 45.2, 2.9, -45.0, brickWallMat); // Header above door

  // Ground floor main swinging door (swings inward +East)
  addSwingDoor({
    id: 'lib_main',
    hingeX: 45.2,
    hingeZ: -46.4,
    baseY: 0,
    width: 2.8,
    height: 2.9,
    axis: 'z',
    openAngle: Math.PI * 0.54,
    label: 'Library Door',
    color: '#6b3e26',
  });

  // Walkable floor registration
  walkSurfaces.push({ minX: 45.4, maxX: 63.8, minZ: -54.8, maxZ: -35.2, y: 0, ceilingY: 4.45 });

  // Library Timber Staircase (North wall, rising Eastward y: 0 -> 4.6)
  addStaircase({
    minX: 49.0,
    maxX: 57.5,
    minZ: -54.5,
    maxZ: -51.2,
    y0: 0,
    y1: 4.6,
    mat: stairTimberMat,
    steps: 16,
    ceilingY: 9.2,
  });

  // Second Floor Mezzanine Slabs (leaving stairwell opening x:[48.8..57.5], z:[-54.7..-51.2])
  const lib2fMain = new THREE.Mesh(new THREE.BoxGeometry(18.4, 0.24, 15.9), libFloorMat);
  lib2fMain.position.set(54.6, 4.48, -43.25);
  lib2fMain.receiveShadow = true;
  worldGroup.add(lib2fMain);

  const lib2fWest = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.24, 3.6), libFloorMat);
  lib2fWest.position.set(47.15, 4.48, -53.0);
  worldGroup.add(lib2fWest);

  const lib2fEast = new THREE.Mesh(new THREE.BoxGeometry(6.3, 0.24, 3.6), libFloorMat);
  lib2fEast.position.set(60.65, 4.48, -53.0);
  worldGroup.add(lib2fEast);

  walkSurfaces.push(
    { minX: 45.4, maxX: 63.8, minZ: -51.2, maxZ: -35.2, y: 4.6, ceilingY: 9.2 },
    { minX: 45.4, maxX: 48.8, minZ: -54.8, maxZ: -51.2, y: 4.6, ceilingY: 9.2 },
    { minX: 57.5, maxX: 63.8, minZ: -54.8, maxZ: -51.2, y: 4.6, ceilingY: 9.2 }
  );

  // Upper floor mezzanine safety balustrade around stairwell opening
  addWall(8.7, 1.15, 0.2, 53.15, 4.6, -51.2, timberMat, { kind: 'prop' });
  addWall(0.2, 1.15, 3.6, 48.8, 4.6, -53.0, timberMat, { kind: 'prop' });

  // Ground floor furniture: Circulation Desk, Bookshelf Aisles, Study Booth & Charger
  addWall(1.4, 1.05, 3.6, 49.8, 0, -42.0, timberMat, { kind: 'prop' });
  addNoteProp({
    id: 'notice_lib_ledger',
    noticeId: 'lib_ledger',
    x: 49.8,
    y: 1.08,
    z: -41.4,
    label: 'Checkout Ledger',
    color: '#5eead4',
    minY: 0,
    maxY: 2.5,
  });

  for (const [bx, bz] of [[55.8, -46.2], [55.8, -40.8], [60.6, -46.2], [60.6, -40.8]]) {
    const shelf = createBookshelfGroup(0.7, 2.55, 4.0, timberMat);
    shelf.position.set(bx, 0, bz);
    worldGroup.add(shelf);
    colliders.push({
      minX: bx - 0.4,
      maxX: bx + 0.4,
      minZ: bz - 2.05,
      maxZ: bz + 2.05,
      minY: 0,
      maxY: 2.6,
      enabled: true,
      kind: 'prop',
    });
  }

  addHideSpot({ id: 'lib_gf', x: 47.6, z: -36.8, baseY: 0, rotY: Math.PI, label: 'Study Booth', isWood: true });
  addWallCharger({ id: 'lib_gf', x: 52.5, z: -35.42, baseY: 0, rotY: Math.PI, label: 'Library Charger' });

  const libGfLight = new THREE.PointLight('#ffcf75', 2.4, 20, 1.35);
  libGfLight.position.set(53.5, 4.0, -43.5);
  worldGroup.add(libGfLight);

  // Second floor: Restricted Stacks divider wall + swinging oak door
  addWall(0.32, 4.6, 6.8, 57.5, 4.6, -47.8, concreteWallMat);
  addWall(0.32, 4.6, 6.8, 57.5, 4.6, -38.4, concreteWallMat);
  addWall(0.32, 1.9, 2.6, 57.5, 7.3, -43.1, concreteWallMat);
  addSwingDoor({
    id: 'lib_upper',
    hingeX: 57.5,
    hingeZ: -44.4,
    baseY: 4.6,
    width: 2.6,
    height: 2.7,
    axis: 'z',
    openAngle: Math.PI * 0.54,
    label: 'Restricted Stacks Door',
    color: '#5b3420',
  });

  // 2F Reading tables & banker lamps
  for (const tz of [-46.2, -39.6]) {
    const tbl = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.1, 1.4), timberMat);
    tbl.position.set(51.4, 5.42, tz);
    worldGroup.add(tbl);
    addWall(2.6, 0.8, 1.2, 51.4, 4.6, tz, darkTrimMat, { kind: 'prop' });
    const lamp = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.28, 0.25),
      new THREE.MeshStandardMaterial({ color: '#10b981', emissive: '#059669', emissiveIntensity: 1.2 })
    );
    lamp.position.set(51.4, 5.65, tz);
    worldGroup.add(lamp);
  }

  // Restricted Stacks table + upper memo + upper hiding locker
  addWall(2.4, 0.82, 1.2, 60.8, 4.6, -44.2, timberMat, { kind: 'prop' });
  addNoteProp({
    id: 'notice_lib_upper_memo',
    noticeId: 'lib_upper_memo',
    x: 60.8,
    y: 5.46,
    z: -44.2,
    label: 'Librarian Memo',
    color: '#c084fc',
    minY: 4.5,
    maxY: 7.5,
  });
  addHideSpot({ id: 'lib_2f', x: 61.6, z: -36.8, baseY: 4.6, rotY: Math.PI, label: 'Archive Locker', isWood: false });

  const lib2fLight = new THREE.PointLight('#ffd89a', 2.2, 18, 1.35);
  lib2fLight.position.set(54.0, 8.6, -43.5);
  worldGroup.add(lib2fLight);

  addWorldLabel('2F Stairs ↑', 'Restricted Stacks', 49.4, 2.8, -51.4, '#fbbf24', 4.6, 1.25);

  // =========================================================================
  // 2. LECTURE HALL (2 STOREYS, ENTERABLE FROM EAST CANOPY)
  // Interior bounds: x=[-71.7..-44.3], z=[23.3..44.7]
  // =========================================================================
  const lecFloor = new THREE.Mesh(new THREE.BoxGeometry(28, 0.12, 22), lectureFloorMat);
  lecFloor.position.set(-58, 0.06, 34);
  lecFloor.receiveShadow = true;
  worldGroup.add(lecFloor);

  addWall(28, 7.8, 0.6, -58, 0, 23, concreteWallMat, { castShadow: true }); // North
  addWall(28, 7.8, 0.6, -58, 0, 45, concreteWallMat, { castShadow: true }); // South
  addWall(0.6, 7.8, 22, -72, 0, 34, concreteWallMat, { castShadow: true }); // West
  // East wall split around entrance doorway z=[32.6..35.4]
  addWall(0.6, 7.8, 9.6, -44, 0, 27.8, concreteWallMat, { castShadow: true });
  addWall(0.6, 7.8, 9.6, -44, 0, 40.2, concreteWallMat, { castShadow: true });
  addWall(0.6, 5.0, 2.8, -44, 2.8, 34.0, concreteWallMat); // Header

  addSwingDoor({
    id: 'lec_main',
    hingeX: -44.0,
    hingeZ: 32.6,
    baseY: 0,
    width: 2.8,
    height: 2.8,
    axis: 'z',
    openAngle: -Math.PI * 0.54,
    label: 'Lecture Hall Door',
    color: '#334155',
    isMetal: true,
  });

  walkSurfaces.push({ minX: -71.8, maxX: -44.2, minZ: 23.2, maxZ: 44.8, y: 0, ceilingY: 4.05 });

  // Lecture Hall Concrete Staircase (South wall, rising Westward y: 0 at -58 -> 4.2 at -66)
  addStaircase({
    minX: -66.0,
    maxX: -58.0,
    minZ: 41.2,
    maxZ: 44.4,
    y0: 4.2,
    y1: 0,
    mat: concreteTrimMat,
    steps: 14,
    ceilingY: 7.6,
  });

  // Lecture Hall Second Floor Gallery Slabs (cutout around stair x:[-66..-58], z:[41.2..44.4])
  const lec2fMain = new THREE.Mesh(new THREE.BoxGeometry(27.4, 0.24, 17.9), lectureFloorMat);
  lec2fMain.position.set(-58.0, 4.08, 32.25);
  lec2fMain.receiveShadow = true;
  worldGroup.add(lec2fMain);

  const lec2fWest = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.24, 3.6), lectureFloorMat);
  lec2fWest.position.set(-68.9, 4.08, 43.0);
  worldGroup.add(lec2fWest);

  const lec2fEast = new THREE.Mesh(new THREE.BoxGeometry(13.8, 0.24, 3.6), lectureFloorMat);
  lec2fEast.position.set(-51.1, 4.08, 43.0);
  worldGroup.add(lec2fEast);

  walkSurfaces.push(
    { minX: -71.8, maxX: -44.2, minZ: 23.2, maxZ: 41.2, y: 4.2, ceilingY: 7.6 },
    { minX: -71.8, maxX: -66.0, minZ: 41.2, maxZ: 44.8, y: 4.2, ceilingY: 7.6 },
    { minX: -58.0, maxX: -44.2, minZ: 41.2, maxZ: 44.8, y: 4.2, ceilingY: 7.6 }
  );

  // Upper floor balustrade around Lecture Hall stairwell
  addWall(8.0, 1.15, 0.2, -62.0, 4.2, 41.2, darkTrimMat, { kind: 'prop' });
  addWall(0.2, 1.15, 3.6, -58.0, 4.2, 43.0, darkTrimMat, { kind: 'prop' });

  // Ground floor: Chalkboard, Podium, Desk Rows, Hiding Locker & Charger
  addWall(0.18, 2.2, 8.5, -71.55, 1.2, 34, new THREE.MeshStandardMaterial({ color: '#1b382e', roughness: 0.85 }), { collide: false });
  addWall(1.4, 1.05, 2.6, -68.2, 0, 34, timberMat, { kind: 'prop' });
  for (const dx of [-61.5, -54.5]) {
    for (const dz of [28.2, 34.0, 38.4]) {
      addWall(1.1, 0.78, 3.2, dx, 0, dz, concreteTrimMat, { kind: 'prop' });
    }
  }
  addHideSpot({ id: 'lec_gf', x: -46.6, z: 25.4, baseY: 0, rotY: 0, label: 'Storage Locker', isWood: false });
  addWallCharger({ id: 'lec_gf', x: -44.42, z: 29.5, baseY: 0, rotY: -Math.PI / 2, label: 'Lecture Hall Charger' });

  const lecGfLight = new THREE.PointLight('#bae6fd', 2.2, 22, 1.35);
  lecGfLight.position.set(-58, 3.65, 34);
  worldGroup.add(lecGfLight);

  // Second floor Seminar Gallery divider + door
  addWall(0.32, 3.6, 8.8, -56.0, 4.2, 27.6, concreteWallMat);
  addWall(0.32, 3.6, 6.6, -56.0, 4.2, 37.9, concreteWallMat);
  addWall(0.32, 1.0, 2.6, -56.0, 6.8, 33.3, concreteWallMat);
  addSwingDoor({
    id: 'lec_upper',
    hingeX: -56.0,
    hingeZ: 32.0,
    baseY: 4.2,
    width: 2.6,
    height: 2.6,
    axis: 'z',
    openAngle: -Math.PI * 0.54,
    label: 'Seminar Room Door',
    color: '#334155',
    isMetal: true,
  });

  addWall(2.6, 0.82, 5.2, -50.2, 4.2, 32.6, timberMat, { kind: 'prop' });
  addNoteProp({
    id: 'notice_lecture_draft',
    noticeId: 'lecture_draft',
    x: -50.2,
    y: 5.06,
    z: 32.6,
    label: 'Nocturne Draft',
    color: '#7dd3fc',
    minY: 4.1,
    maxY: 7.0,
  });
  addHideSpot({ id: 'lec_2f', x: -69.5, z: 25.4, baseY: 4.2, rotY: 0, label: 'Emergency Cabinet', isWood: false });

  const lec2fLight = new THREE.PointLight('#e0f2fe', 2.0, 20, 1.35);
  lec2fLight.position.set(-57, 7.2, 33);
  worldGroup.add(lec2fLight);

  addWorldLabel('2F Stairs ↑', 'Seminar Gallery', -58.4, 2.7, 41.2, '#7dd3fc', 4.6, 1.25);

  // =========================================================================
  // 3. CAFETERIA (1 STOREY, ENTERABLE FROM SOUTH TERRACE)
  // Interior bounds: x=[38.3..61.7], z=[23.3..40.7]
  // =========================================================================
  const cafeFloor = new THREE.Mesh(new THREE.BoxGeometry(24, 0.12, 18), cafeFloorMat);
  cafeFloor.position.set(50, 0.06, 32);
  cafeFloor.receiveShadow = true;
  worldGroup.add(cafeFloor);

  addWall(24, 4.8, 0.6, 50, 0, 23, concreteWallMat, { castShadow: true }); // North
  addWall(0.6, 4.8, 18, 38, 0, 32, concreteWallMat, { castShadow: true }); // West
  addWall(0.6, 4.8, 18, 62, 0, 32, concreteWallMat, { castShadow: true }); // East
  // South wall split around doorway x=[48.6..51.4]
  addWall(10.6, 4.8, 0.6, 43.3, 0, 41, concreteWallMat, { castShadow: true });
  addWall(10.6, 4.8, 0.6, 56.7, 0, 41, concreteWallMat, { castShadow: true });
  addWall(2.8, 2.0, 0.6, 50.0, 2.8, 41, concreteWallMat); // Header

  addSwingDoor({
    id: 'cafe_main',
    hingeX: 48.6,
    hingeZ: 41.0,
    baseY: 0,
    width: 2.8,
    height: 2.8,
    axis: 'x',
    openAngle: Math.PI * 0.54,
    label: 'Cafeteria Door',
    color: '#7c4a2d',
  });

  walkSurfaces.push({ minX: 38.2, maxX: 61.8, minZ: 23.2, maxZ: 40.8, y: 0, ceilingY: 4.55 });

  // Warm food stall counters & backlit signboards
  addWall(7.8, 1.02, 1.8, 44.0, 0, 27.6, timberMat, { kind: 'prop' });
  addWall(7.8, 1.02, 1.8, 56.0, 0, 27.6, timberMat, { kind: 'prop' });
  const s1 = new THREE.Mesh(
    new THREE.BoxGeometry(7.2, 1.15, 0.16),
    new THREE.MeshStandardMaterial({
      map: createStallSignTexture('WARUNG TEH TARIK', 'OPEN 7AM – 11PM', '#7c2d12', '#fde047'),
      emissive: '#fbbf24',
      emissiveIntensity: 0.25,
    })
  );
  s1.position.set(44, 3.3, 27.2);
  worldGroup.add(s1);
  const s2 = new THREE.Mesh(
    new THREE.BoxGeometry(7.2, 1.15, 0.16),
    new THREE.MeshStandardMaterial({
      map: createStallSignTexture('NASI LEMAK CORNER', 'BATCH ’98 SPECIAL', '#14532d', '#fde68a'),
      emissive: '#fbbf24',
      emissiveIntensity: 0.22,
    })
  );
  s2.position.set(56, 3.3, 27.2);
  worldGroup.add(s2);

  // Indoor dining tables
  addWall(2.6, 0.78, 1.4, 44.0, 0, 35.0, timberMat, { kind: 'prop' });
  addWall(2.6, 0.78, 1.4, 56.0, 0, 34.4, timberMat, { kind: 'prop' });

  addNoteProp({
    id: 'notice_cafe_receipt',
    noticeId: 'cafe_receipt',
    x: 44.0,
    y: 1.06,
    z: 27.8,
    label: 'Old Receipt',
    color: '#fde047',
    minY: 0,
    maxY: 2.5,
  });
  addHideSpot({ id: 'cafe_pantry', x: 60.2, z: 31.8, baseY: 0, rotY: -Math.PI / 2, label: 'Pantry Cabinet', isWood: true });
  addWallCharger({ id: 'cafe_wall', x: 38.42, z: 35.8, baseY: 0, rotY: Math.PI / 2, label: 'Cafeteria Charger' });

  const cafeInLight = new THREE.PointLight('#ffd27d', 2.4, 20, 1.35);
  cafeInLight.position.set(50, 4.1, 32.5);
  worldGroup.add(cafeInLight);

  // =========================================================================
  // 4. MAIN GATE GUARDHOUSE (1 STOREY, ENTERABLE SECURITY BOOTH)
  // Interior bounds: x=[-13.6..-9.2], z=[135.3..139.1]
  // =========================================================================
  const ghFloor = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.12, 3.8), lectureFloorMat);
  ghFloor.position.set(-11.4, 0.06, 137.2);
  ghFloor.receiveShadow = true;
  worldGroup.add(ghFloor);

  addWall(0.35, 3.1, 3.8, -13.6, 0, 137.2, concreteWallMat, { castShadow: true }); // West
  addWall(0.35, 3.1, 3.8, -9.2, 0, 137.2, concreteWallMat, { castShadow: true });  // East
  addWall(4.4, 3.1, 0.35, -11.4, 0, 139.1, concreteWallMat, { castShadow: true }); // South
  // North wall split around door x=[-12.1..-10.6]
  addWall(1.5, 3.1, 0.35, -12.85, 0, 135.3, concreteWallMat);
  addWall(1.4, 3.1, 0.35, -9.9, 0, 135.3, concreteWallMat);
  addWall(1.5, 0.75, 0.35, -11.35, 2.35, 135.3, concreteWallMat);

  addSwingDoor({
    id: 'guardhouse',
    hingeX: -12.1,
    hingeZ: 135.3,
    baseY: 0,
    width: 1.5,
    height: 2.35,
    axis: 'x',
    openAngle: Math.PI * 0.52,
    label: 'Guardhouse Door',
    color: '#334155',
    isMetal: true,
  });

  walkSurfaces.push({ minX: -13.5, maxX: -9.3, minZ: 135.4, maxZ: 139.0, y: 0, ceilingY: 2.95 });

  // Security desk + CCTV monitors inside booth
  addWall(2.2, 0.82, 0.9, -11.3, 0, 138.35, darkTrimMat, { kind: 'prop' });
  const m1 = new THREE.Mesh(
    new THREE.BoxGeometry(0.82, 0.52, 0.08),
    new THREE.MeshStandardMaterial({
      map: createCctvTexture('CAM-01 FSKTM'),
      emissive: '#38bdf8',
      emissiveIntensity: 0.45,
    })
  );
  m1.position.set(-11.75, 1.18, 138.35);
  worldGroup.add(m1);
  const m2 = new THREE.Mesh(
    new THREE.BoxGeometry(0.82, 0.52, 0.08),
    new THREE.MeshStandardMaterial({
      map: createCctvTexture('CAM-02 CLOCK'),
      emissive: '#38bdf8',
      emissiveIntensity: 0.45,
    })
  );
  m2.position.set(-10.85, 1.18, 138.35);
  worldGroup.add(m2);

  addHideSpot({ id: 'guardhouse', x: -12.9, z: 137.4, baseY: 0, rotY: Math.PI / 2, label: 'Security Locker', isWood: false });
  addWallCharger({ id: 'guardhouse', x: -9.45, z: 137.2, baseY: 0, rotY: -Math.PI / 2, label: 'Guardhouse Charger' });

  const ghLight = new THREE.PointLight('#ffd27d', 1.8, 9, 1.4);
  ghLight.position.set(-11.4, 2.75, 137.0);
  worldGroup.add(ghLight);
}
