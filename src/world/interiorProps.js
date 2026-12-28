import * as THREE from 'three';
import { gameState } from '../game/state.js';
import { buildLecturerRig, buildLibrarianRig } from './characters.js';
import {
  createLectureSlideTexture,
  createNoticeBoardTexture,
  createVendingFrontTexture,
  createWalkwayTexture,
  createWallClockFaceTexture,
} from './textures.js';
import { createBookshelfGroup } from './interiors.js';

/**
 * Adds friendly articulated campus NPCs (Night Librarian & Senior Lecturer),
 * realistic animated interior props across Library, Lecture Hall, Lab & Cafeteria,
 * and level paved walkways linking every building's main door flush to the roads.
 */
export function buildCampusLivingDetails({
  worldGroup,
  colliders,
  interactables,
  addWorldLabel,
}) {
  const animatedFans = [];
  const animatedScreens = [];
  const npcs = [];
  let clockHands = null;

  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    roughness: 0.45,
    metalness: 0.55,
  });
  const whitePlasticMat = new THREE.MeshStandardMaterial({
    color: '#e2e8f0',
    roughness: 0.35,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: '#7c4a2d',
    roughness: 0.68,
  });
  const cushionMat = new THREE.MeshStandardMaterial({
    color: '#0f766e',
    roughness: 0.85,
  });
  const screenGlowMat = new THREE.MeshStandardMaterial({
    color: '#38bdf8',
    emissive: '#0284c7',
    emissiveIntensity: 0.85,
    roughness: 0.2,
  });

  function addPropCollider(cx, cz, w, d, minY, maxY) {
    colliders.push({
      minX: cx - w / 2,
      maxX: cx + w / 2,
      minZ: cz - d / 2,
      maxZ: cz + d / 2,
      minY,
      maxY,
      enabled: true,
      kind: 'prop',
    });
  }

  // ---- Reusable Interior Builders ----
  function addCeilingFan(x, y, z, radius = 0.85, speed = 4.2) {
    const fan = new THREE.Group();
    fan.position.set(x, y, z);

    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.32, 8), darkMetalMat);
    rod.position.y = 0.16;
    fan.add(rod);

    const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.1, 14), whitePlasticMat);
    fan.add(motor);

    const hub = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(radius, 0.02, 0.16), whitePlasticMat);
      blade.position.set(Math.cos(a) * (radius * 0.56), -0.02, Math.sin(a) * (radius * 0.56));
      blade.rotation.y = -a;
      blade.rotation.x = 0.08;
      hub.add(blade);
    }
    fan.add(hub);
    worldGroup.add(fan);
    hub.userData.moving = true;
    animatedFans.push({ hub, speed });
  }

  function addAcUnit(x, y, z, rotY = 0) {
    const unit = new THREE.Group();
    unit.position.set(x, y, z);
    unit.rotation.y = rotY;
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.42, 0.34), whitePlasticMat);
    unit.add(body);
    const vent = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.09, 0.06), darkMetalMat);
    vent.position.set(0, -0.14, 0.16);
    unit.add(vent);
    const led = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.04, 0.02),
      new THREE.MeshBasicMaterial({ color: '#10b981' })
    );
    led.position.set(0.55, 0.08, 0.175);
    unit.add(led);
    worldGroup.add(unit);
  }

  function addTrashBin(x, baseY, z, color = '#1d4ed8') {
    const bin = new THREE.Group();
    bin.position.set(x, baseY, z);
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.72, 0.42),
      new THREE.MeshStandardMaterial({ color, roughness: 0.55 })
    );
    body.position.y = 0.36;
    body.castShadow = true;
    bin.add(body);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.08, 0.44), darkMetalMat);
    lid.position.y = 0.74;
    bin.add(lid);
    worldGroup.add(bin);
    addPropCollider(x, z, 0.52, 0.48, baseY, baseY + 0.85);
  }

  function addArmchair(x, baseY, z, rotY = 0) {
    const ch = new THREE.Group();
    ch.position.set(x, baseY, z);
    ch.rotation.y = rotY;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.36, 0.82), cushionMat);
    seat.position.y = 0.24;
    seat.castShadow = true;
    ch.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.58, 0.18), cushionMat);
    back.position.set(0, 0.64, -0.32);
    back.castShadow = true;
    ch.add(back);
    [-0.38, 0.38].forEach((ax) => {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.42, 0.78), woodMat);
      arm.position.set(ax, 0.38, 0);
      ch.add(arm);
    });
    worldGroup.add(ch);
    addPropCollider(x, z, 0.92, 0.86, baseY, baseY + 1.0);
  }

  function addChair(x, baseY, z, rotY = 0, addCollider = true) {
    const ch = new THREE.Group();
    ch.position.set(x, baseY, z);
    ch.rotation.y = rotY;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 0.44), woodMat);
    seat.position.y = 0.46;
    seat.castShadow = true;
    ch.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.42, 0.05), woodMat);
    back.position.set(0, 0.69, -0.2);
    back.castShadow = true;
    ch.add(back);
    [[-0.18, -0.17], [0.18, -0.17], [-0.18, 0.17], [0.18, 0.17]].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.46, 0.04), darkMetalMat);
      leg.position.set(lx, 0.23, lz);
      ch.add(leg);
    });
    worldGroup.add(ch);
    if (addCollider) {
      addPropCollider(x, z, 0.5, 0.48, baseY, baseY + 0.92);
    }
  }

  const steelMat = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    metalness: 0.78,
    roughness: 0.24,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#bae6fd',
    transparent: true,
    opacity: 0.28,
    roughness: 0.08,
    metalness: 0.25,
  });
  const pagePaperMat = new THREE.MeshStandardMaterial({ color: '#fef9c3', roughness: 0.9 });
  const coverPalette = ['#991b1b', '#1e3a8a', '#166534', '#b45309', '#581c87', '#0f766e', '#334155'];

  function addBookStack(x, y, z, count = 3, rotY = 0) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    let cy = 0;
    for (let i = 0; i < count; i++) {
      const bw = 0.23 - i * 0.015;
      const bd = 0.30 - i * 0.012;
      const bh = 0.036 + (i % 2) * 0.01;
      const coverMat = new THREE.MeshStandardMaterial({
        color: coverPalette[(Math.round(x * 3 + z * 5) + i * 2 + coverPalette.length * 10) % coverPalette.length],
        roughness: 0.76,
      });
      const b = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), coverMat);
      b.position.y = cy + bh / 2;
      b.rotation.y = (i % 2 === 0 ? 1 : -1) * 0.09;
      b.castShadow = true;
      g.add(b);
      const pg = new THREE.Mesh(new THREE.BoxGeometry(bw - 0.015, bh * 0.72, bd - 0.015), pagePaperMat);
      pg.position.set(0.01, cy + bh / 2, 0);
      pg.rotation.y = b.rotation.y;
      g.add(pg);
      cy += bh;
    }
    worldGroup.add(g);
  }

  function addOpenBook(x, y, z, rotY = 0, coverColor = '#1e3a8a') {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    const cover = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.018, 0.3),
      new THREE.MeshStandardMaterial({ color: coverColor, roughness: 0.75 })
    );
    cover.position.y = 0.009;
    g.add(cover);
    [-0.105, 0.105].forEach((px, idx) => {
      const page = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.022, 0.27), pagePaperMat);
      page.position.set(px, 0.024, 0);
      page.rotation.z = idx === 0 ? 0.06 : -0.06;
      g.add(page);
    });
    worldGroup.add(g);
  }

  function addDrinkBottle(x, y, z, color = '#38bdf8') {
    const bottle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.038, 0.2, 10),
      new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.82, roughness: 0.18 })
    );
    bottle.position.set(x, y + 0.1, z);
    worldGroup.add(bottle);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.03, 8), whitePlasticMat);
    cap.position.set(x, y + 0.215, z);
    worldGroup.add(cap);
  }

  function addBackpack(x, baseY, z, color = '#1e293b', rotY = 0) {
    const bp = new THREE.Group();
    bp.position.set(x, baseY, z);
    bp.rotation.y = rotY;
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.44, 0.22),
      new THREE.MeshStandardMaterial({ color, roughness: 0.85 })
    );
    body.position.y = 0.22;
    body.castShadow = true;
    bp.add(body);
    const pocket = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 0.22, 0.08),
      new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.85 })
    );
    pocket.position.set(0, 0.16, 0.12);
    bp.add(pocket);
    worldGroup.add(bp);
    addPropCollider(x, z, 0.38, 0.32, baseY, baseY + 0.5);
  }

  function addGlassDrinkFridge(x, baseY, z, rotY = 0) {
    const fg = new THREE.Group();
    fg.position.set(x, baseY, z);
    fg.rotation.y = rotY;

    // Outer frame & insulated backing
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.56, 2.28, 0.18), darkMetalMat);
    back.position.set(0, 1.14, -0.34);
    fg.add(back);
    [-0.75, 0.75].forEach((sx) => {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.28, 0.84), steelMat);
      side.position.set(sx, 1.14, 0);
      side.castShadow = true;
      fg.add(side);
    });
    const topBox = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.26, 0.86), darkMetalMat);
    topBox.position.set(0, 2.15, 0);
    fg.add(topBox);
    const bottomBox = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.28, 0.86), darkMetalMat);
    bottomBox.position.set(0, 0.14, 0);
    fg.add(bottomBox);

    // Bright backlit interior panel
    const innerMat = new THREE.MeshStandardMaterial({
      color: '#e0f2fe',
      emissive: '#7dd3fc',
      emissiveIntensity: 0.65,
      roughness: 0.25,
    });
    const glowBack = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 1.72), innerMat);
    glowBack.position.set(0, 1.16, -0.24);
    fg.add(glowBack);
    innerMat.userData.live = true;
    animatedScreens.push({ mat: innerMat, base: 0.65, phase: x * 0.4 });

    // 4 chilled shelves stocked with drink cans & bottles
    const drinkColors = ['#dc2626', '#16a34a', '#2563eb', '#eab308', '#f97316', '#06b6d4'];
    for (let s = 0; s < 4; s++) {
      const sy = 0.42 + s * 0.42;
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.03, 0.56), steelMat);
      shelf.position.set(0, sy, 0.02);
      fg.add(shelf);
      for (let i = 0; i < 8; i++) {
        const dc = drinkColors[(s * 3 + i) % drinkColors.length];
        const can = new THREE.Mesh(
          new THREE.CylinderGeometry(0.052, 0.052, s < 2 ? 0.24 : 0.18, 10),
          new THREE.MeshStandardMaterial({ color: dc, roughness: 0.28, metalness: 0.35 })
        );
        can.position.set(-0.56 + i * 0.16, sy + (s < 2 ? 0.13 : 0.1), 0.14);
        fg.add(can);
      }
    }

    // Double glass doors + stainless divider + vertical pull handles
    const glassDoor = new THREE.Mesh(new THREE.BoxGeometry(1.42, 1.72, 0.04), glassMat);
    glassDoor.position.set(0, 1.16, 0.41);
    fg.add(glassDoor);
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.74, 0.07), steelMat);
    mullion.position.set(0, 1.16, 0.42);
    fg.add(mullion);
    [-0.08, 0.08].forEach((hx) => {
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.58, 8), steelMat);
      handle.position.set(hx, 1.2, 0.48);
      fg.add(handle);
    });

    worldGroup.add(fg);
    const rotated = Math.abs(Math.sin(rotY)) > 0.5;
    addPropCollider(x, z, rotated ? 0.96 : 1.66, rotated ? 1.66 : 0.96, baseY, baseY + 2.35);
  }

  function addBainMarieFoodWarmer(x, y, z, dishColors = ['#b45309', '#dc2626', '#15803d', '#f8fafc']) {
    const bm = new THREE.Group();
    bm.position.set(x, y, z);

    const trayCount = dishColors.length;
    const totalW = trayCount * 0.62 + 0.24;
    const base = new THREE.Mesh(new THREE.BoxGeometry(totalW, 0.22, 0.68), steelMat);
    base.position.y = 0.11;
    base.castShadow = true;
    bm.add(base);

    dishColors.forEach((color, idx) => {
      const tx = -((trayCount - 1) * 0.62) / 2 + idx * 0.62;
      const panRim = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.04, 0.52), steelMat);
      panRim.position.set(tx, 0.23, 0);
      bm.add(panRim);
      const food = new THREE.Mesh(
        new THREE.BoxGeometry(0.46, 0.05, 0.44),
        new THREE.MeshStandardMaterial({ color, roughness: 0.72 })
      );
      food.position.set(tx, 0.24, 0);
      bm.add(food);
      // Serving ladle resting along tray edge
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.015, 0.26), steelMat);
      handle.position.set(tx + 0.16, 0.29, 0.16);
      handle.rotation.x = -0.35;
      bm.add(handle);
    });

    // Clear tilted sneeze-guard hood above heated food pans
    [-totalW / 2 + 0.04, totalW / 2 - 0.04].forEach((px) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.44, 0.04), steelMat);
      post.position.set(px, 0.44, 0.3);
      bm.add(post);
      const backPost = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.52, 0.04), steelMat);
      backPost.position.set(px, 0.48, -0.3);
      bm.add(backPost);
    });
    const topGlass = new THREE.Mesh(new THREE.BoxGeometry(totalW, 0.03, 0.62), glassMat);
    topGlass.position.set(0, 0.72, 0);
    bm.add(topGlass);
    const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(totalW, 0.36, 0.03), glassMat);
    frontGlass.position.set(0, 0.56, 0.31);
    frontGlass.rotation.x = 0.28;
    bm.add(frontGlass);

    worldGroup.add(bm);
  }

  function addHandwashSinkStation(x, baseY, z, rotY = 0) {
    const sk = new THREE.Group();
    sk.position.set(x, baseY, z);
    sk.rotation.y = rotY;

    // Stainless base cabinet + backsplash wall panel
    const cabinet = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.88, 0.68), steelMat);
    cabinet.position.y = 0.44;
    cabinet.castShadow = true;
    sk.add(cabinet);
    const splash = new THREE.Mesh(
      new THREE.BoxGeometry(1.92, 1.15, 0.06),
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.35 })
    );
    splash.position.set(0, 1.44, -0.31);
    sk.add(splash);

    // Reflective mirror above sinks
    const mirror = new THREE.Mesh(
      new THREE.BoxGeometry(1.56, 0.62, 0.03),
      new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.92, roughness: 0.08 })
    );
    mirror.position.set(0, 1.56, -0.26);
    sk.add(mirror);

    // Twin recessed sink basins + drains + curved chrome faucets
    [-0.48, 0.48].forEach((bx) => {
      const basin = new THREE.Mesh(
        new THREE.BoxGeometry(0.62, 0.08, 0.42),
        new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.6, roughness: 0.32 })
      );
      basin.position.set(bx, 0.86, 0.02);
      sk.add(basin);
      const drain = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.02, 10), darkMetalMat);
      drain.position.set(bx, 0.895, -0.02);
      sk.add(drain);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.28, 8), steelMat);
      stem.position.set(bx, 1.02, -0.2);
      sk.add(stem);
      const spout = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, 0.16), steelMat);
      spout.position.set(bx, 1.15, -0.13);
      sk.add(spout);
    });

    // Wall soap dispenser & paper towel box
    const soap = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.2, 0.1),
      new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.4 })
    );
    soap.position.set(0, 1.24, -0.23);
    sk.add(soap);
    const towelBox = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.32, 0.12), whitePlasticMat);
    towelBox.position.set(0.8, 1.44, -0.22);
    sk.add(towelBox);

    worldGroup.add(sk);
    const rotated = Math.abs(Math.sin(rotY)) > 0.5;
    addPropCollider(x, z, rotated ? 0.78 : 1.98, rotated ? 1.98 : 0.78, baseY, baseY + 1.85);
  }

  function addPendantLamp(x, ceilingY, z) {
    const cordLen = 1.05;
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, cordLen, 6), darkMetalMat);
    cord.position.set(x, ceilingY - cordLen / 2, z);
    worldGroup.add(cord);
    const shade = new THREE.Mesh(
      new THREE.ConeGeometry(0.32, 0.22, 14, 1, true),
      new THREE.MeshStandardMaterial({ color: '#1e293b', side: THREE.DoubleSide, roughness: 0.5 })
    );
    shade.position.set(x, ceilingY - cordLen, z);
    worldGroup.add(shade);
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 10, 10),
      new THREE.MeshBasicMaterial({ color: '#fef08a' })
    );
    bulb.position.set(x, ceilingY - cordLen - 0.08, z);
    worldGroup.add(bulb);
  }

  function addWaterDispenser(x, baseY, z, rotY = 0) {
    const wd = new THREE.Group();
    wd.position.set(x, baseY, z);
    wd.rotation.y = rotY;
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.48, 1.02, 0.46), whitePlasticMat);
    base.position.y = 0.51;
    base.castShadow = true;
    wd.add(base);
    const bottle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.18, 0.52, 14),
      new THREE.MeshStandardMaterial({
        color: '#7dd3fc',
        emissive: '#0284c7',
        emissiveIntensity: 0.35,
        transparent: true,
        opacity: 0.78,
        roughness: 0.15,
      })
    );
    bottle.position.y = 1.28;
    wd.add(bottle);
    // Hot/cold tap markers
    const hot = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.06), new THREE.MeshBasicMaterial({ color: '#ef4444' }));
    hot.position.set(-0.08, 0.86, 0.24);
    wd.add(hot);
    const cold = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.06), new THREE.MeshBasicMaterial({ color: '#38bdf8' }));
    cold.position.set(0.08, 0.86, 0.24);
    wd.add(cold);
    worldGroup.add(wd);
    addPropCollider(x, z, 0.54, 0.52, baseY, baseY + 1.5);
  }

  function addOpacTerminal(x, y, z, rotY = 0) {
    const t = new THREE.Group();
    t.position.set(x, y, z);
    t.rotation.y = rotY;
    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.24, 0.1), darkMetalMat);
    stand.position.y = 0.12;
    t.add(stand);
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.36, 0.05), darkMetalMat);
    bezel.position.set(0, 0.36, 0);
    t.add(bezel);
    const mat = screenGlowMat.clone();
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.3), mat);
    scr.position.set(0, 0.36, 0.028);
    t.add(scr);
    const kb = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.03, 0.16), darkMetalMat);
    kb.position.set(0, 0.02, 0.2);
    t.add(kb);
    worldGroup.add(t);
    mat.userData.live = true;
    animatedScreens.push({ mat, base: 0.82, phase: x * 0.7 + z * 0.4 });
  }

  function addBookCart(x, baseY, z, rotY = 0) {
    const cart = new THREE.Group();
    cart.position.set(x, baseY, z);
    cart.rotation.y = rotY;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.92, 0.48), new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.65, roughness: 0.35 }));
    frame.position.y = 0.56;
    frame.castShadow = true;
    cart.add(frame);
    const bookColors = ['#b91c1c', '#1d4ed8', '#15803d', '#b45309', '#6d28d9'];
    for (let i = 0; i < 7; i++) {
      const book = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.28, 0.22),
        new THREE.MeshStandardMaterial({ color: bookColors[i % bookColors.length], roughness: 0.75 })
      );
      book.position.set(-0.34 + i * 0.11, 1.12, 0);
      book.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.08;
      cart.add(book);
    }
    worldGroup.add(cart);
    addPropCollider(x, z, 1.0, 0.56, baseY, baseY + 1.25);
  }

  function addTray(x, y, z, color = '#0284c7') {
    const tray = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.03, 0.34),
      new THREE.MeshStandardMaterial({ color, roughness: 0.45 })
    );
    tray.position.set(x, y, z);
    worldGroup.add(tray);
    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.038, 0.13, 10),
      whitePlasticMat
    );
    cup.position.set(x + 0.11, y + 0.08, z);
    worldGroup.add(cup);
  }

  // =========================================================================
  // 1. FRIENDLY ARTICULATED NPCs (Librarian & Lecture Hall Professor)
  // =========================================================================
  const libRig = buildLibrarianRig();
  libRig.root.position.set(51.1, 0, -42.0);
  libRig.root.rotation.y = -Math.PI / 2; // Facing West toward Library entrance
  libRig.root.userData.moving = true;
  worldGroup.add(libRig.root);
  npcs.push({
    rig: libRig,
    baseY: 0.86,
    phase: 0.4,
    baseYaw: -Math.PI / 2,
  });
  addPropCollider(51.1, -42.0, 0.7, 0.7, 0, 1.8);
  interactables.push({
    id: 'npc_librarian',
    mesh: libRig.root,
    position: new THREE.Vector3(50.3, 1.25, -42.0),
    range: 3.8,
    minY: 0,
    maxY: 2.5,
    prompt: () => 'Talk to Puan Rahmah (Librarian)',
    type: 'npc',
    npcId: 'librarian',
  });
  addWorldLabel('Puan Rahmah', 'Night Librarian · Press E', 51.1, 2.35, -42.0, '#5eead4', 3.8, 1.05);

  const lecRig = buildLecturerRig();
  lecRig.root.position.set(-69.5, 0, 34.0);
  lecRig.root.rotation.y = Math.PI / 2; // Facing East toward Lecture Hall rows
  lecRig.root.userData.moving = true;
  worldGroup.add(lecRig.root);
  npcs.push({
    rig: lecRig,
    baseY: 0.9,
    phase: 1.9,
    baseYaw: Math.PI / 2,
  });
  addPropCollider(-69.5, 34.0, 0.7, 0.7, 0, 1.85);
  interactables.push({
    id: 'npc_lecturer',
    mesh: lecRig.root,
    position: new THREE.Vector3(-68.3, 1.25, 34.0),
    range: 3.9,
    minY: 0,
    maxY: 2.5,
    prompt: () => 'Talk to Dr. Faizal (Lecturer)',
    type: 'npc',
    npcId: 'lecturer',
  });
  addWorldLabel('Dr. Faizal', 'Senior Lecturer · Press E', -69.5, 2.4, 34.0, '#7dd3fc', 3.8, 1.05);

  // =========================================================================
  // 2. UNIVERSITY LIBRARY REALISTIC PROPS & ANIMATIONS
  // =========================================================================
  // OPAC computer terminals on Circulation Desk + realistic stacked & open books
  addOpacTerminal(49.8, 1.05, -43.0, -Math.PI / 2);
  addOpacTerminal(49.8, 1.05, -40.7, -Math.PI / 2);
  addBookStack(49.7, 1.05, -42.1, 4, 0.22);
  addOpenBook(49.55, 1.05, -41.4, -Math.PI / 2, '#991b1b');
  // Book return cart beside desk
  addBookCart(52.4, 0, -48.6, 0.2);
  // Book drop / return box near entrance + magazine display stand
  const dropBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.72, 1.08, 0.68),
    new THREE.MeshStandardMaterial({ color: '#0f766e', roughness: 0.45, metalness: 0.2 })
  );
  dropBox.position.set(46.6, 0.54, -40.2);
  dropBox.castShadow = true;
  worldGroup.add(dropBox);
  const dropSlot = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.09, 0.06), darkMetalMat);
  dropSlot.position.set(46.6, 0.88, -40.55);
  worldGroup.add(dropSlot);
  addPropCollider(46.6, -40.2, 0.78, 0.74, 0, 1.15);

  const magStand = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 1.35, 0.42),
    woodMat
  );
  magStand.position.set(53.4, 0.675, -36.5);
  magStand.castShadow = true;
  worldGroup.add(magStand);
  for (let m = 0; m < 3; m++) {
    const cover = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.34, 0.04),
      new THREE.MeshStandardMaterial({ color: coverPalette[m * 2], roughness: 0.65 })
    );
    cover.position.set(53.08 + m * 0.32, 1.02, -36.73);
    worldGroup.add(cover);
  }
  addPropCollider(53.4, -36.5, 1.16, 0.48, 0, 1.4);

  // Reading armchairs tucked in south-west lounge corner + side table with books
  addArmchair(49.8, 0, -37.2, Math.PI * 0.75);
  addArmchair(51.4, 0, -37.2, Math.PI * 1.15);
  const sideTbl = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.52, 0.68), woodMat);
  sideTbl.position.set(50.6, 0.26, -38.45);
  sideTbl.castShadow = true;
  worldGroup.add(sideTbl);
  addBookStack(50.56, 0.52, -38.45, 3, -0.3);
  addPropCollider(50.6, -38.45, 0.74, 0.74, 0, 0.65);

  // 2F Library reading tables: books, open volumes, water bottles & solid chairs
  for (const tz of [-46.2, -39.6]) {
    addOpenBook(50.9, 5.47, tz + 0.15, 0.18, '#1e3a8a');
    addBookStack(52.1, 5.47, tz - 0.1, 4, -0.2);
    addDrinkBottle(51.75, 5.47, tz + 0.38, '#38bdf8');
    addChair(50.6, 4.6, tz + 0.98, Math.PI);
    addChair(52.2, 4.6, tz - 0.98, 0);
  }
  // 2F Restricted Stacks desk books
  addBookStack(60.2, 5.42, -44.2, 5, 0.12);
  addOpenBook(61.3, 5.42, -44.0, -0.25, '#581c87');

  // Water dispenser & recycling bin
  addWaterDispenser(62.8, 0, -53.2, 0);
  addTrashBin(46.2, 0, -48.2, '#15803d');
  // AC units & spinning ceiling fans (GF & 2F)
  addAcUnit(63.5, 3.6, -45.0, -Math.PI / 2);
  addCeilingFan(53.4, 4.18, -44.2, 1.0, 4.0);
  addCeilingFan(51.4, 8.78, -43.0, 0.95, 3.6);
  addCeilingFan(60.6, 8.78, -43.0, 0.95, -3.4);

  // Wall-mounted live analogue clock on Library East wall above stacks
  const clockGroup = new THREE.Group();
  clockGroup.position.set(63.6, 3.25, -40.8);
  clockGroup.rotation.y = -Math.PI / 2;
  const clockBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.55, 0.08, 24),
    darkMetalMat
  );
  clockBody.rotation.x = Math.PI / 2;
  clockGroup.add(clockBody);
  const dial = new THREE.Mesh(
    new THREE.CircleGeometry(0.51, 24),
    new THREE.MeshBasicMaterial({ map: createWallClockFaceTexture() })
  );
  dial.position.z = 0.045;
  clockGroup.add(dial);
  const hourHand = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.24, 0.02), new THREE.MeshBasicMaterial({ color: '#0f172a' }));
  hourHand.geometry.translate(0, 0.1, 0);
  hourHand.position.z = 0.056;
  const minHand = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.36, 0.02), new THREE.MeshBasicMaterial({ color: '#dc2626' }));
  minHand.geometry.translate(0, 0.15, 0);
  minHand.position.z = 0.064;
  clockGroup.add(hourHand, minHand);
  worldGroup.add(clockGroup);
  hourHand.userData.moving = true;
  minHand.userData.moving = true;
  clockHands = { hourHand, minHand };

  // =========================================================================
  // 3. LECTURE HALL / CLASSROOM REALISTIC PROPS & ANIMATIONS
  // =========================================================================
  // Illuminated retractable projector screen above west chalkboard
  const projMat = new THREE.MeshStandardMaterial({
    map: createLectureSlideTexture(),
    emissive: '#38bdf8',
    emissiveIntensity: 0.28,
    roughness: 0.3,
  });
  const projScreen = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.1, 3.7), projMat);
  projScreen.position.set(-71.48, 2.75, 29.0);
  worldGroup.add(projScreen);
  projMat.userData.live = true;
  animatedScreens.push({ mat: projMat, base: 0.28, phase: 2.1 });

  // Ceiling-mounted digital projector + subtle projection light beam cone
  const projBody = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.2, 0.42), whitePlasticMat);
  projBody.position.set(-64.2, 3.55, 29.0);
  worldGroup.add(projBody);
  const projMount = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.45, 8), darkMetalMat);
  projMount.position.set(-64.2, 3.82, 29.0);
  worldGroup.add(projMount);
  const beam = new THREE.Mesh(
    new THREE.ConeGeometry(1.45, 7.1, 16, 1, true),
    new THREE.MeshBasicMaterial({
      color: '#7dd3fc',
      transparent: true,
      opacity: 0.055,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  beam.rotation.z = -Math.PI / 2 - 0.11;
  beam.position.set(-67.8, 3.16, 29.0);
  worldGroup.add(beam);

  // Wall-mounted stereo speakers flanking the chalkboard
  [26.4, 39.2].forEach((sz) => {
    const spk = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.62, 0.34), darkMetalMat);
    spk.position.set(-71.42, 3.05, sz);
    worldGroup.add(spk);
  });

  // Lecture Hall wall clock above chalkboard
  const lecClock = new THREE.Mesh(
    new THREE.CircleGeometry(0.38, 20),
    new THREE.MeshBasicMaterial({ map: createWallClockFaceTexture() })
  );
  lecClock.position.set(-71.5, 3.55, 34.0);
  lecClock.rotation.y = Math.PI / 2;
  worldGroup.add(lecClock);

  // Glowing green Emergency EXIT sign above east door + red fire extinguisher
  const exitSign = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.24, 0.62),
    new THREE.MeshStandardMaterial({ color: '#10b981', emissive: '#059669', emissiveIntensity: 1.4 })
  );
  exitSign.position.set(-44.4, 3.08, 34.0);
  worldGroup.add(exitSign);
  const extTank = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.11, 0.62, 12),
    new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.35, metalness: 0.3 })
  );
  extTank.position.set(-44.62, 0.31, 31.6);
  extTank.castShadow = true;
  worldGroup.add(extTank);
  const extNoz = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.14), darkMetalMat);
  extNoz.position.set(-44.62, 0.68, 31.6);
  worldGroup.add(extNoz);
  addPropCollider(-44.62, 31.6, 0.34, 0.34, 0, 0.8);

  // Chalkboard marker tray & eraser
  const chalkTray = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 5.2), steelMat);
  chalkTray.position.set(-71.44, 1.18, 34.0);
  worldGroup.add(chalkTray);
  const eraser = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.06, 0.18), new THREE.MeshStandardMaterial({ color: '#f59e0b' }));
  eraser.position.set(-71.42, 1.24, 33.4);
  worldGroup.add(eraser);

  // Podium microphone + gooseneck on Dr. Faizal's lectern + rolling AV cart
  const micStem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.42, 8), darkMetalMat);
  micStem.position.set(-68.0, 1.26, 33.4);
  micStem.rotation.z = -0.25;
  worldGroup.add(micStem);
  const micHead = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), darkMetalMat);
  micHead.position.set(-67.92, 1.46, 33.4);
  worldGroup.add(micHead);
  addBookStack(-68.15, 1.05, 34.65, 3, 0.15);

  // Rolling AV / laptop cart near podium
  const avBase = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.92, 0.56), darkMetalMat);
  avBase.position.set(-67.5, 0.46, 37.8);
  avBase.castShadow = true;
  worldGroup.add(avBase);
  addOpacTerminal(-67.5, 0.92, 37.8, Math.PI / 2);
  addPropCollider(-67.5, 37.8, 0.74, 0.62, 0, 1.35);

  // Cork notice board mounted along Lecture Hall north wall
  const boardMesh = new THREE.Mesh(
    new THREE.BoxGeometry(3.4, 1.65, 0.08),
    new THREE.MeshStandardMaterial({ map: createNoticeBoardTexture(), roughness: 0.85 })
  );
  boardMesh.position.set(-53.0, 2.2, 23.4);
  worldGroup.add(boardMesh);

  // Molded classroom chairs (with solid colliders!) + student notebooks/books/bottles on desks
  for (const dx of [-60.3, -53.3]) {
    for (const dz of [27.3, 29.0, 33.2, 34.8, 37.6, 39.2]) {
      addChair(dx, 0, dz, -Math.PI / 2, true);
    }
  }
  [
    [-61.4, 27.6], [-61.4, 34.2], [-54.4, 28.4], [-54.4, 33.5], [-54.4, 38.6],
  ].forEach(([tx, tz], i) => {
    addOpenBook(tx, 0.78, tz, -Math.PI / 2 + (i % 2 ? 0.14 : -0.1), coverPalette[i % coverPalette.length]);
    if (i % 2 === 0) addDrinkBottle(tx + 0.25, 0.78, tz + 0.52, '#38bdf8');
  });
  addBackpack(-60.6, 0, 30.1, '#1e3a8a', 0.4);
  addBackpack(-53.6, 0, 35.8, '#991b1b', -0.2);

  // Upper seminar gallery chairs, books on seminar table, and rolling flipchart stand
  for (const dz of [30.8, 32.6, 34.4]) {
    addChair(-48.2, 4.2, dz, -Math.PI / 2, true);
  }
  addBookStack(-50.2, 5.02, 31.2, 3, 0.25);
  addOpenBook(-50.4, 5.02, 34.1, -Math.PI / 2, '#0f766e');
  addDrinkBottle(-49.6, 5.02, 33.5, '#10b981');

  const flipStand = new THREE.Group();
  flipStand.position.set(-54.2, 4.2, 28.2);
  flipStand.rotation.y = Math.PI * 0.28;
  const fBoard = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.25, 0.06), whitePlasticMat);
  fBoard.position.y = 1.25;
  flipStand.add(fBoard);
  const fPole = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.65, 0.06), darkMetalMat);
  fPole.position.y = 0.32;
  flipStand.add(fPole);
  worldGroup.add(flipStand);
  addPropCollider(-54.2, 28.2, 0.9, 0.6, 4.2, 6.1);

  // Ceiling fans, AC units & trash bin
  addCeilingFan(-58.0, 3.85, 31.0, 1.05, 4.6);
  addCeilingFan(-58.0, 3.85, 37.5, 1.05, -4.3);
  addCeilingFan(-50.2, 7.25, 32.6, 0.95, 3.9);
  addAcUnit(-58.0, 3.25, 23.4, 0);
  addTrashBin(-45.4, 0, 38.8, '#0284c7');

  // =========================================================================
  // 4. FSKTM COMPUTER LAB & CAFETERIA REALISTIC PROPS
  // =========================================================================
  // FSKTM Lab AC unit, recycling bin, water dispenser & textbooks on desks
  addAcUnit(-42.0, 3.2, -49.55, 0);
  addTrashBin(-33.4, 0, -47.4, '#1d4ed8');
  addWaterDispenser(-33.5, 0, -35.8, Math.PI);
  addBookStack(-46.8, 0.84, -38.5, 3, 0.2);
  addBookStack(-39.2, 0.84, -46.5, 2, -0.15);

  // Cafeteria glowing drink vending machine + double glass-door beverage fridge
  const vendMat = new THREE.MeshStandardMaterial({
    map: createVendingFrontTexture(),
    emissive: '#38bdf8',
    emissiveIntensity: 0.34,
    roughness: 0.25,
  });
  const vendBody = new THREE.Mesh(
    new THREE.BoxGeometry(1.15, 2.25, 0.85),
    [darkMetalMat, darkMetalMat, darkMetalMat, darkMetalMat, vendMat, darkMetalMat]
  );
  vendBody.position.set(39.2, 1.125, 29.8);
  vendBody.rotation.y = Math.PI / 2;
  vendBody.castShadow = true;
  worldGroup.add(vendBody);
  addPropCollider(39.2, 29.8, 0.95, 1.25, 0, 2.3);
  vendMat.userData.live = true;
  animatedScreens.push({ mat: vendMat, base: 0.34, phase: 0.8 });

  // Double glass-door beverage fridge beside vending machine (facing East)
  addGlassDrinkFridge(39.15, 0, 32.8, Math.PI / 2);

  // Tall stainless reach-in kitchen chiller behind food stalls (north wall)
  const kitchenFridge = new THREE.Group();
  kitchenFridge.position.set(50.0, 0, 24.3);
  const kfBody = new THREE.Mesh(new THREE.BoxGeometry(1.85, 2.38, 0.92), steelMat);
  kfBody.position.y = 1.19;
  kfBody.castShadow = true;
  kitchenFridge.add(kfBody);
  [-0.08, 0.08].forEach((hx) => {
    const hdl = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.65, 8), darkMetalMat);
    hdl.position.set(hx, 1.25, 0.5);
    kitchenFridge.add(hdl);
  });
  const kfSeam = new THREE.Mesh(new THREE.BoxGeometry(0.03, 2.1, 0.04), darkMetalMat);
  kfSeam.position.set(0, 1.18, 0.465);
  kitchenFridge.add(kfSeam);
  worldGroup.add(kitchenFridge);
  addPropCollider(50.0, 24.3, 1.92, 1.0, 0, 2.45);

  // Bain-marie hot food warmer containers (lauk-pauk trays) & teh tarik urn on both Warung counters
  addBainMarieFoodWarmer(45.8, 1.02, 27.6, ['#b45309', '#dc2626', '#15803d', '#f59e0b']);
  addBainMarieFoodWarmer(54.8, 1.02, 27.6, ['#f8fafc', '#dc2626', '#78350f', '#16a34a']);

  // Stainless teh tarik beverage urn dispenser on left counter
  const urn = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.52, 14), steelMat);
  urn.position.set(41.2, 1.28, 27.6);
  worldGroup.add(urn);
  const urnLid = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.05, 14), darkMetalMat);
  urnLid.position.set(41.2, 1.56, 27.6);
  worldGroup.add(urnLid);

  // Stacked white bowls & condiment bottles on right counter
  for (let b = 0; b < 4; b++) {
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.07, 0.06, 12), whitePlasticMat);
    bowl.position.set(58.4, 1.05 + b * 0.055, 27.6);
    worldGroup.add(bowl);
  }
  addDrinkBottle(57.8, 1.02, 27.85, '#dc2626'); // chili sauce
  addDrinkBottle(57.95, 1.02, 27.85, '#0f172a'); // soy sauce

  // Twin stainless handwash sink station flush along east wall (clear of pantry locker at z=31.8)
  addHandwashSinkStation(61.22, 0, 36.8, -Math.PI / 2);

  // Cafeteria indoor dining chairs (solid colliders!), warm pendant lamps & condiment station
  addChair(43.2, 0, 36.15, Math.PI, true);
  addChair(44.8, 0, 36.15, Math.PI, true);
  addChair(43.2, 0, 33.85, 0, true);
  addChair(55.2, 0, 35.55, Math.PI, true);
  addChair(56.8, 0, 35.55, Math.PI, true);
  addChair(56.0, 0, 33.25, 0, true);
  addPendantLamp(44.0, 4.55, 35.0);
  addPendantLamp(56.0, 4.55, 34.4);

  // Tray return & condiment cabinet near south exit (clear of doorway x=[48.6..51.4])
  const trayCab = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.92, 0.68), woodMat);
  trayCab.position.set(53.8, 0.46, 39.85);
  trayCab.castShadow = true;
  worldGroup.add(trayCab);
  addTray(53.5, 0.92, 39.85, '#0284c7');
  addTray(53.5, 0.96, 39.85, '#10b981');
  addTray(54.15, 0.92, 39.85, '#f59e0b');
  addPropCollider(53.8, 39.85, 1.48, 0.74, 0, 1.0);

  // Cafeteria food trays, recycling bins, AC unit & ceiling fan
  addTray(42.8, 1.04, 27.6, '#0284c7');
  addTray(56.95, 1.04, 27.6, '#f59e0b');
  addTray(44.2, 0.8, 35.0, '#10b981');
  addTray(55.8, 0.8, 34.4, '#ef4444');
  addTrashBin(46.8, 0, 40.0, '#15803d');
  addTrashBin(47.4, 0, 40.0, '#d97706');
  addAcUnit(50.0, 3.8, 23.45, 0);
  addCeilingFan(50.0, 4.35, 33.0, 1.1, 3.8);

  // =========================================================================
  // 4B. EXTRA FURNITURE: LIBRARY 2ND LEVEL, LIBRARY GF, LECTURE HALL 2F & 1F
  // =========================================================================
  function addLibraryBookshelf(x, baseY, z, w = 0.65, h = 2.5, d = 2.6) {
    const shelf = createBookshelfGroup(w, h, d, woodMat);
    shelf.position.set(x, baseY, z);
    worldGroup.add(shelf);
    addPropCollider(x, z, w + 0.08, d + 0.08, baseY, baseY + h + 0.05);
  }

  function addStudyDesk(x, baseY, z, w = 1.6, d = 0.82, h = 0.78) {
    const grp = new THREE.Group();
    grp.position.set(x, baseY, z);
    const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.07, d), woodMat);
    top.position.y = h;
    top.castShadow = true;
    top.receiveShadow = true;
    grp.add(top);
    const modesty = new THREE.Mesh(new THREE.BoxGeometry(w - 0.14, h * 0.56, 0.05), darkMetalMat);
    modesty.position.set(0, h * 0.62, 0);
    grp.add(modesty);
    [[-w / 2 + 0.08, -d / 2 + 0.08], [w / 2 - 0.08, -d / 2 + 0.08], [-w / 2 + 0.08, d / 2 - 0.08], [w / 2 - 0.08, d / 2 - 0.08]].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.055, h, 0.055), darkMetalMat);
      leg.position.set(lx, h / 2, lz);
      grp.add(leg);
    });
    worldGroup.add(grp);
    addPropCollider(x, z, w + 0.06, d + 0.06, baseY, baseY + h + 0.05);
  }

  function addFilingCabinet(x, baseY, z, rotY = 0, w = 0.62, d = 0.88, h = 1.38) {
    const cab = new THREE.Group();
    cab.position.set(x, baseY, z);
    cab.rotation.y = rotY;
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.55, roughness: 0.4 })
    );
    body.position.y = h / 2;
    body.castShadow = true;
    cab.add(body);
    // 4 drawer seams & pulls
    for (let i = 0; i < 4; i++) {
      const dy = 0.2 + i * 0.31;
      const pull = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.03, 0.04), steelMat);
      pull.position.set(0, dy + 0.04, d / 2 + 0.02);
      cab.add(pull);
      const seam = new THREE.Mesh(new THREE.BoxGeometry(w - 0.06, 0.015, 0.02), darkMetalMat);
      seam.position.set(0, dy - 0.1, d / 2 + 0.012);
      cab.add(seam);
    }
    worldGroup.add(cab);
    const rotated = Math.abs(Math.sin(rotY)) > 0.5;
    addPropCollider(x, z, rotated ? d + 0.06 : w + 0.06, rotated ? w + 0.06 : d + 0.06, baseY, baseY + h + 0.05);
  }

  function addSofa(x, baseY, z, width = 2.1, rotY = 0, color = '#0f766e') {
    const sMat = new THREE.MeshStandardMaterial({ color, roughness: 0.86 });
    const sofa = new THREE.Group();
    sofa.position.set(x, baseY, z);
    sofa.rotation.y = rotY;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(width, 0.42, 0.8), sMat);
    seat.position.y = 0.25;
    seat.castShadow = true;
    sofa.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(width, 0.56, 0.18), sMat);
    back.position.set(0, 0.62, -0.32);
    back.castShadow = true;
    sofa.add(back);
    [-width / 2 + 0.1, width / 2 - 0.1].forEach((ax) => {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.48, 0.82), woodMat);
      arm.position.set(ax, 0.42, 0);
      sofa.add(arm);
    });
    // Accent pillows
    [-width * 0.3, width * 0.3].forEach((px, i) => {
      const pillow = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.26, 0.1),
        new THREE.MeshStandardMaterial({ color: i === 0 ? '#f59e0b' : '#cbd5e1', roughness: 0.9 })
      );
      pillow.position.set(px, 0.54, -0.18);
      pillow.rotation.z = i === 0 ? 0.12 : -0.12;
      sofa.add(pillow);
    });
    worldGroup.add(sofa);
    const rotated = Math.abs(Math.sin(rotY)) > 0.5;
    addPropCollider(x, z, rotated ? 0.88 : width + 0.08, rotated ? width + 0.08 : 0.88, baseY, baseY + 0.95);
  }

  function addCoffeeTable(x, baseY, z, w = 1.15, d = 0.62) {
    const tbl = new THREE.Group();
    tbl.position.set(x, baseY, z);
    const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), woodMat);
    top.position.y = 0.44;
    top.castShadow = true;
    tbl.add(top);
    [[-w / 2 + 0.08, -d / 2 + 0.08], [w / 2 - 0.08, -d / 2 + 0.08], [-w / 2 + 0.08, d / 2 - 0.08], [w / 2 - 0.08, d / 2 - 0.08]].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.44, 0.055), darkMetalMat);
      leg.position.set(lx, 0.22, lz);
      tbl.add(leg);
    });
    worldGroup.add(tbl);
    addPropCollider(x, z, w + 0.06, d + 0.06, baseY, baseY + 0.52);
  }

  function addFloorLamp(x, baseY, z) {
    const lamp = new THREE.Group();
    lamp.position.set(x, baseY, z);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.06, 12), darkMetalMat);
    base.position.y = 0.03;
    lamp.add(base);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.62, 8), darkMetalMat);
    pole.position.y = 0.84;
    lamp.add(pole);
    const shade = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.26, 0.34, 14),
      new THREE.MeshStandardMaterial({ color: '#fef3c7', emissive: '#fbbf24', emissiveIntensity: 0.72, roughness: 0.6 })
    );
    shade.position.y = 1.65;
    lamp.add(shade);
    worldGroup.add(lamp);
    addPropCollider(x, z, 0.42, 0.42, baseY, baseY + 1.85);
  }

  function addIndoorPlant(x, baseY, z) {
    const plant = new THREE.Group();
    plant.position.set(x, baseY, z);
    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.18, 0.42, 12),
      new THREE.MeshStandardMaterial({ color: '#9a3412', roughness: 0.82 })
    );
    pot.position.y = 0.21;
    pot.castShadow = true;
    plant.add(pot);
    const soil = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.22, 0.04, 12),
      new THREE.MeshStandardMaterial({ color: '#3b2416', roughness: 0.95 })
    );
    soil.position.y = 0.41;
    plant.add(soil);
    const leafMat = new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.78 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const frond = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.62, 6), leafMat);
      frond.position.set(Math.cos(a) * 0.14, 0.72 + (i % 2) * 0.12, Math.sin(a) * 0.14);
      frond.rotation.z = -Math.cos(a) * 0.45;
      frond.rotation.x = Math.sin(a) * 0.45;
      plant.add(frond);
    }
    worldGroup.add(plant);
    addPropCollider(x, z, 0.5, 0.5, baseY, baseY + 1.15);
  }

  function addBenchSeat(x, baseY, z, w = 1.7, d = 0.52, rotY = 0) {
    const b = new THREE.Group();
    b.position.set(x, baseY, z);
    b.rotation.y = rotY;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(w, 0.09, d), woodMat);
    seat.position.y = 0.46;
    seat.castShadow = true;
    b.add(seat);
    [-w / 2 + 0.16, w / 2 - 0.16].forEach((lx) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.44, d - 0.08), darkMetalMat);
      leg.position.set(lx, 0.22, 0);
      b.add(leg);
    });
    worldGroup.add(b);
    const rotated = Math.abs(Math.sin(rotY)) > 0.5;
    addPropCollider(x, z, rotated ? d + 0.06 : w + 0.06, rotated ? w + 0.06 : d + 0.06, baseY, baseY + 0.58);
  }

  // ---- LIBRARY 2ND LEVEL (baseY = 4.6) ----
  // Tall double-sided bookshelves along west reading wall
  addLibraryBookshelf(46.05, 4.6, -46.2, 0.65, 2.55, 3.4);
  addLibraryBookshelf(46.05, 4.6, -39.6, 0.65, 2.55, 3.4);
  // 2F South-West reading lounge: armchairs, coffee table w/ books, floor lamp & plant
  addArmchair(47.4, 4.6, -36.4, Math.PI * 0.85);
  addArmchair(49.5, 4.6, -36.4, Math.PI * 1.15);
  addCoffeeTable(48.45, 4.6, -37.75, 1.15, 0.62);
  addBookStack(48.45, 5.07, -37.75, 3, 0.24);
  addFloorLamp(46.15, 4.6, -35.85);
  addIndoorPlant(56.25, 4.6, -36.15);
  // 2F North-West study landing carrel desk + chair + open book
  addStudyDesk(46.65, 4.6, -53.45, 1.65, 0.78, 0.78);
  addOpenBook(46.5, 5.42, -53.45, 0.1, '#991b1b');
  addChair(46.65, 4.6, -52.52, Math.PI, true);
  // 2F Restricted Stacks (East wing): archive bookshelves, filing cabinets, cart, bench, chair & lamp
  addLibraryBookshelf(59.8, 4.6, -53.85, 2.0, 2.55, 0.65);
  addLibraryBookshelf(62.2, 4.6, -53.85, 2.0, 2.55, 0.65);
  addFilingCabinet(63.05, 4.6, -49.2, -Math.PI / 2, 0.92, 0.62, 1.42);
  addFilingCabinet(63.05, 4.6, -47.6, -Math.PI / 2, 0.92, 0.62, 1.42);
  addBookCart(58.65, 4.6, -48.6, 0.15);
  addChair(60.8, 4.6, -45.45, 0, true);
  addBenchSeat(58.85, 4.6, -36.65, 1.7, 0.54, 0);
  addFloorLamp(62.95, 4.6, -41.4);

  // ---- LIBRARY GROUND FLOOR EXTRA ALCOVE (baseY = 0) ----
  addStudyDesk(60.8, 0, -36.8, 1.8, 0.9, 0.78);
  addOpenBook(60.55, 0.82, -36.8, 0.16, '#1e3a8a');
  addBookStack(61.35, 0.82, -36.75, 2, -0.2);
  addChair(60.2, 0, -37.72, 0, true);
  addChair(61.4, 0, -37.72, 0, true);
  addIndoorPlant(46.35, 0, -53.6);
  addFloorLamp(62.95, 0, -35.95);

  // ---- LECTURE HALL 2ND LEVEL SEMINAR GALLERY (baseY = 4.2) ----
  // East Seminar Room: full conference seating around seminar table
  for (const dz of [30.8, 32.6, 34.4]) {
    addChair(-52.2, 4.2, dz, Math.PI / 2, true);
  }
  addChair(-50.2, 4.2, 29.2, 0, true);
  addChair(-50.2, 4.2, 36.0, Math.PI, true);
  // Storage credenza sideboard along East wall with binders & bottles
  const credenza = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.92, 3.8), woodMat);
  credenza.position.set(-45.0, 4.66, 32.6);
  credenza.castShadow = true;
  worldGroup.add(credenza);
  addPropCollider(-45.0, 32.6, 0.78, 3.86, 4.2, 5.2);
  addBookStack(-45.0, 5.12, 31.3, 4, 0.12);
  addDrinkBottle(-45.0, 5.12, 33.4, '#38bdf8');
  addDrinkBottle(-45.0, 5.12, 33.7, '#10b981');
  // North-East corner reference bookshelf
  addLibraryBookshelf(-45.3, 4.2, 25.0, 0.65, 2.4, 2.4);
  // South-East break lounge: plush sofa, coffee table w/ books & plant
  addSofa(-47.4, 4.2, 43.2, 2.2, Math.PI, '#1e3a5f');
  addCoffeeTable(-47.4, 4.2, 41.55, 1.2, 0.6);
  addBookStack(-47.4, 4.67, 41.55, 2, -0.2);
  addIndoorPlant(-44.95, 4.2, 43.8);

  // West Gallery (x = [-71.7..-56.0]): study desks, chairs, books, bench sofa & cabinets
  const galleryDesks = [
    [-65.2, 30.8, Math.PI],
    [-65.2, 36.8, 0],
    [-60.4, 30.8, Math.PI],
    [-60.4, 36.8, 0],
  ];
  galleryDesks.forEach(([gx, gz, chairRot], idx) => {
    addStudyDesk(gx, 4.2, gz, 1.85, 0.85, 0.78);
    addChair(gx, 4.2, gz + (chairRot === Math.PI ? 0.92 : -0.92), chairRot, true);
    if (idx % 2 === 0) addOpenBook(gx - 0.35, 5.02, gz, chairRot, coverPalette[idx]);
    else addBookStack(gx + 0.35, 5.02, gz, 3, 0.18);
  });
  // West wall lounge sofa + coffee table + floor lamp
  addSofa(-70.55, 4.2, 34.0, 2.3, Math.PI / 2, '#0f766e');
  addCoffeeTable(-69.05, 4.2, 34.0, 0.62, 1.25);
  addBookStack(-69.05, 4.67, 34.0, 3, 0.3);
  addFloorLamp(-70.75, 4.2, 31.8);
  // North gallery wall bookshelf & filing cabinets (well clear of lec_2f cabinet at -69.5, 25.4)
  addLibraryBookshelf(-64.2, 4.2, 24.15, 2.4, 2.4, 0.65);
  addFilingCabinet(-61.2, 4.2, 24.15, 0, 0.88, 0.62, 1.42);
  addFilingCabinet(-59.8, 4.2, 24.15, 0, 0.88, 0.62, 1.42);
  addWaterDispenser(-57.3, 4.2, 24.25, 0);
  addTrashBin(-57.2, 4.2, 39.8, '#15803d');
  addIndoorPlant(-70.55, 4.2, 43.45);

  // ---- LECTURE HALL GROUND FLOOR EXTRA FURNITURE (baseY = 0) ----
  addLibraryBookshelf(-65.5, 0, 24.05, 2.4, 2.4, 0.65);
  addStudyDesk(-48.2, 0, 42.3, 1.8, 0.82, 0.78);
  addChair(-48.7, 0, 41.38, 0, true);
  addChair(-47.7, 0, 41.38, 0, true);
  addBookStack(-48.2, 0.82, 42.3, 3, 0.14);
  addBenchSeat(-53.5, 0, 43.6, 2.1, 0.54, 0);
  addIndoorPlant(-70.6, 0, 43.4);

  // =========================================================================
  // 5. LEVEL PAVED WALKWAYS (Every Building Main Door Flush with Road Edge)
  // =========================================================================
  const walkTex = createWalkwayTexture();
  function addFlushWalkway(x1, z1, x2, z2, width = 3.6) {
    const cx = (x1 + x2) / 2;
    const cz = (z1 + z2) / 2;
    const lenX = Math.abs(x2 - x1);
    const lenZ = Math.abs(z2 - z1);
    const w = lenX > 0.1 ? lenX : width;
    const d = lenZ > 0.1 ? lenZ : width;

    const tex = walkTex.clone();
    tex.needsUpdate = true;
    tex.repeat.set(Math.max(1, Math.round(w / 2.2)), Math.max(1, Math.round(d / 2.2)));

    const slabMat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.88,
      metalness: 0.04,
    });
    const slab = new THREE.Mesh(new THREE.BoxGeometry(w, 0.07, d), slabMat);
    slab.position.set(cx, 0.035, cz);
    slab.receiveShadow = true;
    worldGroup.add(slab);

    // Subtle flush border trim along both sides for realistic walkway definition
    const trimMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.78 });
    if (lenX > lenZ) {
      [-1, 1].forEach((s) => {
        const edge = new THREE.Mesh(new THREE.BoxGeometry(w, 0.078, 0.14), trimMat);
        edge.position.set(cx, 0.039, cz + s * (d / 2 - 0.07));
        worldGroup.add(edge);
      });
    } else {
      [-1, 1].forEach((s) => {
        const edge = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.078, d), trimMat);
        edge.position.set(cx + s * (w / 2 - 0.07), 0.039, cz);
        worldGroup.add(edge);
      });
    }
  }

  // 1) FSKTM Computer Lab East Door (-32, -42) -> N-S Boulevard (-5, -42)
  addFlushWalkway(-32.2, -42.0, -4.8, -42.0, 3.8);
  // 2) University Library West Door (45.2, -45) -> N-S Boulevard (5, -45)
  addFlushWalkway(4.8, -45.0, 45.4, -45.0, 4.2);
  // 3) Lecture Hall East Door (-44, 34) -> N-S Boulevard (-5, 34)
  addFlushWalkway(-44.2, 34.0, -4.8, 34.0, 4.0);
  // 4) Cafeteria South Door (50, 41) -> South Loop Road (50, 71)
  addFlushWalkway(50.0, 40.8, 50.0, 71.2, 4.0);
  // 5) Main Gate Guardhouse North Door (-11.35, 135.3) -> N-S Boulevard (-5, 135.3)
  addFlushWalkway(-11.8, 134.2, -4.8, 134.2, 2.8);

  // Return lightweight animation updater for updateWorld(elapsed, dt)
  return function updateLivingDetails(elapsed, dt) {
    // Spin overhead ceiling fans smoothly
    for (const f of animatedFans) {
      f.hub.rotation.y += f.speed * dt;
    }

    // Subtle screen shimmer on monitors, projector slide & vending machine
    for (const s of animatedScreens) {
      s.mat.emissiveIntensity = s.base + Math.sin(elapsed * 2.3 + s.phase) * 0.06;
    }

    // Library analogue wall clock synced to live game clock (12:00 AM -> 6:00 AM)
    if (clockHands) {
      const mins = gameState.minutesElapsed;
      const minAngle = -((mins % 60) / 60) * Math.PI * 2;
      const hrAngle = -((mins / 60) / 12) * Math.PI * 2;
      clockHands.minHand.rotation.z = minAngle;
      clockHands.hourHand.rotation.z = hrAngle;
    }

    // Gentle friendly breathing & ambient head look for NPCs
    for (const n of npcs) {
      n.rig.bodyPivot.position.y = n.baseY + Math.sin(elapsed * 2.1 + n.phase) * 0.012;
      n.rig.headGroup.rotation.y = Math.sin(elapsed * 0.7 + n.phase) * 0.16;
      n.rig.headGroup.rotation.x = Math.sin(elapsed * 1.1 + n.phase) * 0.04;
    }
  };
}
