import * as THREE from 'three';

/**
 * Procedural PBR CanvasTexture generators (albedo, bump, roughness, signage).
 * Color/albedo maps use SRGBColorSpace; data maps (bump/roughness) stay linear.
 */

let maxAnisotropy = 8;

export function setTextureAnisotropy(val) {
  maxAnisotropy = Math.max(1, Math.min(16, val || 8));
}

function finalizeTexture(canvas, { isColor = true, repeatX = 1, repeatY = 1, clamp = false } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  if (!clamp) {
    tex.repeat.set(repeatX, repeatY);
  }
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function cloneTexRepeat(tex, rx, ry) {
  const cloned = tex.clone();
  cloned.wrapS = THREE.RepeatWrapping;
  cloned.wrapT = THREE.RepeatWrapping;
  cloned.repeat.set(rx, ry);
  cloned.colorSpace = tex.colorSpace;
  cloned.anisotropy = maxAnisotropy;
  cloned.needsUpdate = true;
  return cloned;
}

const pbrCache = {};

export function getPBRTextures() {
  if (pbrCache.initialized) return pbrCache;

  // 1. TROPICAL STUCCO / PAINTED CONCRETE
  {
    const cCol = document.createElement('canvas');
    const cBump = document.createElement('canvas');
    const cRough = document.createElement('canvas');
    cCol.width = cBump.width = cRough.width = 512;
    cCol.height = cBump.height = cRough.height = 512;
    const ctxC = cCol.getContext('2d');
    const ctxB = cBump.getContext('2d');
    const ctxR = cRough.getContext('2d');
    const rand = seededRand(101);

    ctxC.fillStyle = '#c8c5bc';
    ctxC.fillRect(0, 0, 512, 512);
    ctxB.fillStyle = '#808080';
    ctxB.fillRect(0, 0, 512, 512);
    ctxR.fillStyle = '#dcdcdc';
    ctxR.fillRect(0, 0, 512, 512);

    // Subtle monsoon streaking & panel joints
    for (let i = 0; i < 60; i++) {
      const x = rand() * 512;
      const w = 8 + rand() * 28;
      const grad = ctxC.createLinearGradient(0, 0, 0, 512);
      grad.addColorStop(0, `rgba(62, 66, 72, ${0.06 + rand() * 0.12})`);
      grad.addColorStop(0.5, 'rgba(90, 92, 95, 0.02)');
      grad.addColorStop(1, `rgba(45, 48, 42, ${0.08 + rand() * 0.12})`);
      ctxC.fillStyle = grad;
      ctxC.fillRect(x, 0, w, 512);
    }
    // Fine plaster grain
    for (let i = 0; i < 6500; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      const v = rand() > 0.5 ? 255 : 0;
      ctxC.fillStyle = `rgba(${v},${v},${v},0.035)`;
      ctxC.fillRect(x, y, 2, 2);
      const bv = Math.floor(110 + rand() * 35);
      ctxB.fillStyle = `rgb(${bv},${bv},${bv})`;
      ctxB.fillRect(x, y, 2, 2);
      const rv = Math.floor(200 + rand() * 48);
      ctxR.fillStyle = `rgb(${rv},${rv},${rv})`;
      ctxR.fillRect(x, y, 3, 3);
    }
    // Subtle architectural expansion seams
    ctxC.strokeStyle = 'rgba(70, 72, 78, 0.25)';
    ctxB.strokeStyle = 'rgba(40, 40, 40, 0.7)';
    ctxC.lineWidth = 2;
    ctxB.lineWidth = 3;
    for (let y = 128; y < 512; y += 128) {
      ctxC.beginPath(); ctxC.moveTo(0, y); ctxC.lineTo(512, y); ctxC.stroke();
      ctxB.beginPath(); ctxB.moveTo(0, y); ctxB.lineTo(512, y); ctxB.stroke();
    }
    for (let x = 256; x < 512; x += 256) {
      ctxC.beginPath(); ctxC.moveTo(x, 0); ctxC.lineTo(x, 512); ctxC.stroke();
      ctxB.beginPath(); ctxB.moveTo(x, 0); ctxB.lineTo(x, 512); ctxB.stroke();
    }

    pbrCache.concrete = {
      map: finalizeTexture(cCol, { isColor: true }),
      bumpMap: finalizeTexture(cBump, { isColor: false }),
      roughnessMap: finalizeTexture(cRough, { isColor: false }),
    };
  }

  // 2. MALAYSIAN CLAY BRICK (Library & Gate Piers)
  {
    const cCol = document.createElement('canvas');
    const cBump = document.createElement('canvas');
    cCol.width = cBump.width = 512;
    cCol.height = cBump.height = 512;
    const ctxC = cCol.getContext('2d');
    const ctxB = cBump.getContext('2d');
    const rand = seededRand(202);

    // Mortar bed
    ctxC.fillStyle = '#4e4842';
    ctxC.fillRect(0, 0, 512, 512);
    ctxB.fillStyle = '#383838';
    ctxB.fillRect(0, 0, 512, 512);

    const rows = 16;
    const cols = 8;
    const bh = 512 / rows;
    const bw = 512 / cols;
    const gap = 3;

    for (let r = 0; r < rows; r++) {
      const offset = r % 2 === 1 ? bw * 0.5 : 0;
      for (let c = -1; c <= cols; c++) {
        const bx = c * bw + offset + gap * 0.5;
        const by = r * bh + gap * 0.5;
        const tone = rand();
        const rr = Math.floor(118 + tone * 38);
        const gg = Math.floor(58 + tone * 24);
        const bb = Math.floor(42 + tone * 18);
        ctxC.fillStyle = `rgb(${rr},${gg},${bb})`;
        ctxC.fillRect(bx, by, bw - gap, bh - gap);

        // Subtle dark speckling
        for (let s = 0; s < 6; s++) {
          ctxC.fillStyle = `rgba(30, 18, 14, ${0.08 + rand() * 0.14})`;
          ctxC.fillRect(bx + rand() * (bw - gap - 4), by + rand() * (bh - gap - 4), 4, 3);
        }

        const bv = Math.floor(175 + rand() * 55);
        ctxB.fillStyle = `rgb(${bv},${bv},${bv})`;
        ctxB.fillRect(bx, by, bw - gap, bh - gap);
      }
    }

    pbrCache.brick = {
      map: finalizeTexture(cCol, { isColor: true }),
      bumpMap: finalizeTexture(cBump, { isColor: false }),
    };
  }

  // 3. TERRACOTTA ROOF TILES
  {
    const cCol = document.createElement('canvas');
    const cBump = document.createElement('canvas');
    cCol.width = cBump.width = 512;
    cCol.height = cBump.height = 512;
    const ctxC = cCol.getContext('2d');
    const ctxB = cBump.getContext('2d');
    const rand = seededRand(303);

    ctxC.fillStyle = '#5a2d20';
    ctxC.fillRect(0, 0, 512, 512);
    ctxB.fillStyle = '#404040';
    ctxB.fillRect(0, 0, 512, 512);

    const cols = 16;
    const rows = 12;
    const tw = 512 / cols;
    const th = 512 / rows;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * tw;
        const y = r * th;
        const v = (rand() - 0.5) * 24;
        const grad = ctxC.createLinearGradient(x, y, x + tw, y);
        grad.addColorStop(0, `rgb(${Math.max(40, 105 + v)}, ${Math.max(20, 48 + v * 0.5)}, ${Math.max(15, 36 + v * 0.4)})`);
        grad.addColorStop(0.5, `rgb(${Math.min(200, 152 + v)}, ${Math.min(120, 72 + v * 0.5)}, ${Math.min(90, 52 + v * 0.4)})`);
        grad.addColorStop(1, `rgb(${Math.max(40, 88 + v)}, ${Math.max(18, 40 + v * 0.5)}, ${Math.max(12, 28 + v * 0.4)})`);
        ctxC.fillStyle = grad;
        ctxC.fillRect(x, y, tw, th - 2);

        // Tile overlap shadow line
        ctxC.fillStyle = 'rgba(20, 8, 4, 0.48)';
        ctxC.fillRect(x, y + th - 4, tw, 4);

        const bg = ctxB.createLinearGradient(x, y, x + tw, y);
        bg.addColorStop(0, '#555');
        bg.addColorStop(0.5, '#e8e8e8');
        bg.addColorStop(1, '#444');
        ctxB.fillStyle = bg;
        ctxB.fillRect(x, y, tw, th - 2);
      }
    }

    pbrCache.terracotta = {
      map: finalizeTexture(cCol, { isColor: true }),
      bumpMap: finalizeTexture(cBump, { isColor: false }),
    };
  }

  // 4. DARK METAL / SLATE STANDING SEAM ROOF
  {
    const cCol = document.createElement('canvas');
    const cBump = document.createElement('canvas');
    cCol.width = cBump.width = 512;
    cCol.height = cBump.height = 512;
    const ctxC = cCol.getContext('2d');
    const ctxB = cBump.getContext('2d');

    ctxC.fillStyle = '#242f3e';
    ctxC.fillRect(0, 0, 512, 512);
    ctxB.fillStyle = '#7a7a7a';
    ctxB.fillRect(0, 0, 512, 512);

    for (let x = 0; x < 512; x += 32) {
      ctxC.fillStyle = '#334155';
      ctxC.fillRect(x, 0, 4, 512);
      ctxC.fillStyle = '#18202c';
      ctxC.fillRect(x + 4, 0, 3, 512);
      ctxB.fillStyle = '#f0f0f0';
      ctxB.fillRect(x, 0, 4, 512);
      ctxB.fillStyle = '#383838';
      ctxB.fillRect(x + 4, 0, 3, 512);
    }

    pbrCache.metalRoof = {
      map: finalizeTexture(cCol, { isColor: true }),
      bumpMap: finalizeTexture(cBump, { isColor: false }),
    };
  }

  // 5. WEATHERED DAMP ASPHALT (with roughness map for subtle moonlight puddles)
  {
    const cCol = document.createElement('canvas');
    const cBump = document.createElement('canvas');
    const cRough = document.createElement('canvas');
    cCol.width = cBump.width = cRough.width = 512;
    cCol.height = cBump.height = cRough.height = 512;
    const ctxC = cCol.getContext('2d');
    const ctxB = cBump.getContext('2d');
    const ctxR = cRough.getContext('2d');
    const rand = seededRand(404);

    ctxC.fillStyle = '#252a34';
    ctxC.fillRect(0, 0, 512, 512);
    ctxB.fillStyle = '#7f7f7f';
    ctxB.fillRect(0, 0, 512, 512);
    ctxR.fillStyle = '#d4d4d4';
    ctxR.fillRect(0, 0, 512, 512);

    // Subtle damp patches (lower roughness, slightly darker color)
    for (let i = 0; i < 16; i++) {
      const px = rand() * 512;
      const py = rand() * 512;
      const pr = 40 + rand() * 90;
      const rg = ctxR.createRadialGradient(px, py, 6, px, py, pr);
      rg.addColorStop(0, 'rgba(65,65,65,0.72)');
      rg.addColorStop(1, 'rgba(65,65,65,0)');
      ctxR.fillStyle = rg;
      ctxR.fillRect(0, 0, 512, 512);

      const cg = ctxC.createRadialGradient(px, py, 6, px, py, pr);
      cg.addColorStop(0, 'rgba(14,17,24,0.32)');
      cg.addColorStop(1, 'rgba(14,17,24,0)');
      ctxC.fillStyle = cg;
      ctxC.fillRect(0, 0, 512, 512);
    }

    // Aggregate speckle
    for (let i = 0; i < 9000; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      const v = Math.floor(24 + rand() * 44);
      ctxC.fillStyle = `rgba(${v},${v + 2},${v + 6},0.55)`;
      ctxC.fillRect(x, y, 2, 2);
      const bv = Math.floor(85 + rand() * 85);
      ctxB.fillStyle = `rgb(${bv},${bv},${bv})`;
      ctxB.fillRect(x, y, 2, 2);
    }

    pbrCache.asphalt = {
      map: finalizeTexture(cCol, { isColor: true }),
      bumpMap: finalizeTexture(cBump, { isColor: false }),
      roughnessMap: finalizeTexture(cRough, { isColor: false }),
    };
  }

  // 6. TROPICAL LAWN GRASS
  {
    const cCol = document.createElement('canvas');
    const cBump = document.createElement('canvas');
    cCol.width = cBump.width = 512;
    cCol.height = cBump.height = 512;
    const ctxC = cCol.getContext('2d');
    const ctxB = cBump.getContext('2d');
    const rand = seededRand(505);

    ctxC.fillStyle = '#1b3523';
    ctxC.fillRect(0, 0, 512, 512);
    ctxB.fillStyle = '#757575';
    ctxB.fillRect(0, 0, 512, 512);

    // Organic soil/moss blotches
    for (let i = 0; i < 45; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      const r = 24 + rand() * 72;
      const g = ctxC.createRadialGradient(x, y, 4, x, y, r);
      const dark = rand() > 0.5;
      g.addColorStop(0, dark ? 'rgba(16, 32, 20, 0.35)' : 'rgba(42, 78, 42, 0.28)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctxC.fillStyle = g;
      ctxC.fillRect(0, 0, 512, 512);
    }
    // Fine blades
    for (let i = 0; i < 12000; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      const gg = Math.floor(48 + rand() * 44);
      const rr = Math.floor(20 + rand() * 24);
      const bb = Math.floor(22 + rand() * 18);
      ctxC.fillStyle = `rgba(${rr},${gg},${bb},0.75)`;
      ctxC.fillRect(x, y, 2, 4);
      const bv = Math.floor(90 + rand() * 110);
      ctxB.fillStyle = `rgb(${bv},${bv},${bv})`;
      ctxB.fillRect(x, y, 2, 3);
    }

    pbrCache.grass = {
      map: finalizeTexture(cCol, { isColor: true }),
      bumpMap: finalizeTexture(cBump, { isColor: false }),
    };
  }

  // 7. SIDEWALK PAVING TILES
  {
    const cCol = document.createElement('canvas');
    const cBump = document.createElement('canvas');
    cCol.width = cBump.width = 512;
    cCol.height = cBump.height = 512;
    const ctxC = cCol.getContext('2d');
    const ctxB = cBump.getContext('2d');
    const rand = seededRand(606);

    ctxC.fillStyle = '#5c626d';
    ctxC.fillRect(0, 0, 512, 512);
    ctxB.fillStyle = '#383838';
    ctxB.fillRect(0, 0, 512, 512);

    const step = 64;
    for (let y = 0; y < 512; y += step) {
      for (let x = 0; x < 512; x += step) {
        const v = Math.floor(110 + (rand() - 0.5) * 20);
        ctxC.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
        ctxC.fillRect(x + 2, y + 2, step - 4, step - 4);
        ctxB.fillStyle = `rgb(${180 + Math.floor(rand() * 25)},${180},${180})`;
        ctxB.fillRect(x + 2, y + 2, step - 4, step - 4);
      }
    }

    pbrCache.paving = {
      map: finalizeTexture(cCol, { isColor: true }),
      bumpMap: finalizeTexture(cBump, { isColor: false }),
    };
  }

  // 8. LAB CERAMIC FLOOR TILES
  {
    const cCol = document.createElement('canvas');
    const cBump = document.createElement('canvas');
    cCol.width = cBump.width = 256;
    cCol.height = cBump.height = 256;
    const ctxC = cCol.getContext('2d');
    const ctxB = cBump.getContext('2d');

    ctxC.fillStyle = '#334155';
    ctxC.fillRect(0, 0, 256, 256);
    ctxB.fillStyle = '#404040';
    ctxB.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 64) {
      for (let x = 0; x < 256; x += 64) {
        const light = ((x / 64) + (y / 64)) % 2 === 0;
        ctxC.fillStyle = light ? '#64748b' : '#58677c';
        ctxC.fillRect(x + 2, y + 2, 60, 60);
        ctxB.fillStyle = '#d8d8d8';
        ctxB.fillRect(x + 2, y + 2, 60, 60);
      }
    }

    pbrCache.labTile = {
      map: finalizeTexture(cCol, { isColor: true }),
      bumpMap: finalizeTexture(cBump, { isColor: false }),
    };
  }

  // 9. DARK TIMBER PLANKS (Bridge, Benches, Cafeteria)
  {
    const cCol = document.createElement('canvas');
    const cBump = document.createElement('canvas');
    cCol.width = cBump.width = 512;
    cCol.height = cBump.height = 512;
    const ctxC = cCol.getContext('2d');
    const ctxB = cBump.getContext('2d');
    const rand = seededRand(707);

    ctxC.fillStyle = '#3e291c';
    ctxC.fillRect(0, 0, 512, 512);
    ctxB.fillStyle = '#353535';
    ctxB.fillRect(0, 0, 512, 512);

    const planks = 10;
    const ph = 512 / planks;
    for (let p = 0; p < planks; p++) {
      const y = p * ph;
      const v = (rand() - 0.5) * 26;
      ctxC.fillStyle = `rgb(${Math.floor(104 + v)}, ${Math.floor(68 + v * 0.7)}, ${Math.floor(42 + v * 0.4)})`;
      ctxC.fillRect(0, y + 2, 512, ph - 4);
      ctxB.fillStyle = '#c8c8c8';
      ctxB.fillRect(0, y + 2, 512, ph - 4);

      // Wood grain streaks
      for (let g = 0; g < 18; g++) {
        ctxC.fillStyle = `rgba(38, 22, 12, ${0.12 + rand() * 0.16})`;
        ctxC.fillRect(0, y + 4 + rand() * (ph - 8), 512, 1.5);
      }
      // Subtle seam bolts
      ctxC.fillStyle = '#2b2b2b';
      ctxC.beginPath(); ctxC.arc(24, y + ph / 2, 3, 0, Math.PI * 2); ctxC.fill();
      ctxC.beginPath(); ctxC.arc(488, y + ph / 2, 3, 0, Math.PI * 2); ctxC.fill();
    }

    pbrCache.timber = {
      map: finalizeTexture(cCol, { isColor: true }),
      bumpMap: finalizeTexture(cBump, { isColor: false }),
    };
  }

  // 10. FURROWED RAIN TREE BARK
  {
    const cCol = document.createElement('canvas');
    const cBump = document.createElement('canvas');
    cCol.width = cBump.width = 256;
    cCol.height = cBump.height = 512;
    const ctxC = cCol.getContext('2d');
    const ctxB = cBump.getContext('2d');
    const rand = seededRand(808);

    ctxC.fillStyle = '#3d3026';
    ctxC.fillRect(0, 0, 256, 512);
    ctxB.fillStyle = '#707070';
    ctxB.fillRect(0, 0, 256, 512);

    for (let i = 0; i < 160; i++) {
      const x = rand() * 256;
      const w = 2 + rand() * 6;
      const dark = rand() > 0.45;
      ctxC.fillStyle = dark ? 'rgba(28, 20, 15, 0.65)' : 'rgba(84, 70, 56, 0.45)';
      ctxC.fillRect(x, 0, w, 512);
      ctxB.fillStyle = dark ? 'rgba(40,40,40,0.8)' : 'rgba(200,200,200,0.6)';
      ctxB.fillRect(x, 0, w, 512);
    }

    pbrCache.bark = {
      map: finalizeTexture(cCol, { isColor: true }),
      bumpMap: finalizeTexture(cBump, { isColor: false }),
    };
  }

  // 11. PALM TRUNK RINGED BARK
  {
    const cCol = document.createElement('canvas');
    const cBump = document.createElement('canvas');
    cCol.width = cBump.width = 256;
    cCol.height = cBump.height = 512;
    const ctxC = cCol.getContext('2d');
    const ctxB = cBump.getContext('2d');
    const rand = seededRand(909);

    ctxC.fillStyle = '#5c4b3c';
    ctxC.fillRect(0, 0, 256, 512);
    ctxB.fillStyle = '#7f7f7f';
    ctxB.fillRect(0, 0, 256, 512);

    for (let y = 0; y < 512; y += 14) {
      ctxC.fillStyle = `rgba(38, 29, 22, ${0.4 + rand() * 0.3})`;
      ctxC.fillRect(0, y, 256, 4);
      ctxC.fillStyle = `rgba(120, 102, 84, ${0.25 + rand() * 0.2})`;
      ctxC.fillRect(0, y + 4, 256, 3);
      ctxB.fillStyle = '#383838';
      ctxB.fillRect(0, y, 256, 4);
      ctxB.fillStyle = '#d0d0d0';
      ctxB.fillRect(0, y + 4, 256, 4);
    }

    pbrCache.palmBark = {
      map: finalizeTexture(cCol, { isColor: true }),
      bumpMap: finalizeTexture(cBump, { isColor: false }),
    };
  }

  // 12. ILLUMINATED WINDOW PANEL (for subtle interior depth & night emissive)
  {
    const cCol = document.createElement('canvas');
    const cEmi = document.createElement('canvas');
    cCol.width = cEmi.width = 256;
    cCol.height = cEmi.height = 256;
    const ctxC = cCol.getContext('2d');
    const ctxE = cEmi.getContext('2d');
    const rand = seededRand(1111);

    ctxC.fillStyle = '#182436';
    ctxC.fillRect(0, 0, 256, 256);
    ctxE.fillStyle = '#000000';
    ctxE.fillRect(0, 0, 256, 256);

    // 4x2 panes inside each window texture
    const cols = 2;
    const rows = 2;
    const pw = 256 / cols;
    const ph = 256 / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const lit = rand() > 0.38;
        const warm = rand() > 0.35;
        const px = c * pw + 10;
        const py = r * ph + 10;
        const w = pw - 20;
        const h = ph - 20;

        if (lit) {
          const colA = warm ? '#fbd38d' : '#bae6fd';
          const colB = warm ? '#c07a2c' : '#3b82f6';
          const gradC = ctxC.createLinearGradient(px, py, px, py + h);
          gradC.addColorStop(0, colA);
          gradC.addColorStop(1, colB);
          ctxC.fillStyle = gradC;
          ctxC.fillRect(px, py, w, h);

          const gradE = ctxE.createLinearGradient(px, py, px, py + h);
          gradE.addColorStop(0, warm ? '#fbbf24' : '#7dd3fc');
          gradE.addColorStop(1, warm ? '#78350f' : '#1e3a8a');
          ctxE.fillStyle = gradE;
          ctxE.fillRect(px, py, w, h);

          // Venetian blind lines
          ctxC.fillStyle = 'rgba(15, 23, 42, 0.25)';
          ctxE.fillStyle = 'rgba(0, 0, 0, 0.28)';
          for (let ly = py + 8; ly < py + h * 0.45; ly += 8) {
            ctxC.fillRect(px, ly, w, 2);
            ctxE.fillRect(px, ly, w, 2);
          }
        } else {
          ctxC.fillStyle = '#111c2d';
          ctxC.fillRect(px, py, w, h);
        }

        // Aluminum mullion bars
        ctxC.strokeStyle = '#334155';
        ctxC.lineWidth = 5;
        ctxC.strokeRect(px, py, w, h);
      }
    }

    pbrCache.windowLit = {
      map: finalizeTexture(cCol, { isColor: true, clamp: true }),
      emissiveMap: finalizeTexture(cEmi, { isColor: true, clamp: true }),
    };
  }

  // 13. RADIAL CONTACT SHADOW SPRITE
  {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
    g.addColorStop(0, 'rgba(0, 0, 0, 0.62)');
    g.addColorStop(0.55, 'rgba(0, 0, 0, 0.28)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    pbrCache.contactShadow = finalizeTexture(c, { isColor: true, clamp: true });
  }

  // 14. SOFT GLOW / FIREFLY SPRITE
  {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
    g.addColorStop(0, 'rgba(255, 248, 210, 1)');
    g.addColorStop(0.35, 'rgba(255, 215, 110, 0.6)');
    g.addColorStop(1, 'rgba(255, 190, 60, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    pbrCache.glowSprite = finalizeTexture(c, { isColor: true, clamp: true });
  }

  // 15. FOLIAGE LEAF CLUSTER TEXTURE (subtle dappled variation)
  {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const ctx = c.getContext('2d');
    const rand = seededRand(1212);
    ctx.fillStyle = '#2d5a35';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 650; i++) {
      const x = rand() * 256;
      const y = rand() * 256;
      const r = 4 + rand() * 10;
      const bright = rand();
      ctx.fillStyle = bright > 0.6 ? '#417d45' : bright > 0.25 ? '#264d2d' : '#16331c';
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * 0.55, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    pbrCache.foliage = {
      map: finalizeTexture(c, { isColor: true }),
    };
  }

  pbrCache.initialized = true;
  return pbrCache;
}

export function createWhiteboardTexture({ labCode, lockNumber }) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#edf2f7';
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 502, 246);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 22px monospace';
  ctx.fillText('FSKTM COMPUTER LAB OVERRIDE', 32, 46);

  ctx.fillStyle = '#fef08a';
  ctx.fillRect(42, 76, 175, 110);
  ctx.fillStyle = '#713f12';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('1. Lab Code:', 54, 108);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 36px monospace';
  ctx.fillText(labCode, 54, 152);

  ctx.fillStyle = '#1e293b';
  ctx.font = 'bold 36px monospace';
  ctx.fillText('+', 238, 142);

  ctx.fillStyle = '#fecaca';
  ctx.fillRect(284, 76, 185, 110);
  ctx.fillStyle = '#7f1d1d';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('2. Lock Number:', 296, 108);
  ctx.fillStyle = '#991b1b';
  ctx.font = 'bold 36px monospace';
  ctx.fillText(lockNumber, 296, 152);

  ctx.fillStyle = '#475569';
  ctx.font = 'bold 16px monospace';
  ctx.fillText('Format: [CODE][NUMBER]', 142, 224);

  return finalizeTexture(canvas, { isColor: true, clamp: true });
}

export function createClockFaceTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#1e1b18';
  ctx.fillRect(0, 0, 512, 512);

  const grad = ctx.createRadialGradient(256, 256, 40, 256, 256, 225);
  grad.addColorStop(0, '#fffbeb');
  grad.addColorStop(0.85, '#fef3c7');
  grad.addColorStop(1, '#d6b475');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(256, 256, 224, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 18;
  ctx.stroke();

  // Inner dial ring
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(256, 256, 192, 0, Math.PI * 2);
  ctx.stroke();

  // Roman numerals & ticks
  const numerals = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  ctx.fillStyle = '#1c1917';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 34px Georgia, serif';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    ctx.fillText(numerals[i], 256 + Math.cos(a) * 158, 256 + Math.sin(a) * 158);
    ctx.strokeStyle = '#292524';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(256 + Math.cos(a) * 195, 256 + Math.sin(a) * 195);
    ctx.lineTo(256 + Math.cos(a) * 212, 256 + Math.sin(a) * 212);
    ctx.stroke();
  }

  // Clock hands at midnight (12:00)
  ctx.strokeStyle = '#0f172a';
  ctx.lineCap = 'round';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.moveTo(256, 256);
  ctx.lineTo(256, 118);
  ctx.stroke();

  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(256, 256);
  ctx.lineTo(256, 78);
  ctx.stroke();

  ctx.fillStyle = '#991b1b';
  ctx.beginPath();
  ctx.arc(256, 256, 14, 0, Math.PI * 2);
  ctx.fill();

  return finalizeTexture(canvas, { isColor: true, clamp: true });
}

export function createSportsPitchTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#184e2b';
  ctx.fillRect(0, 0, 512, 512);

  // Mow stripes
  ctx.fillStyle = '#1d5d33';
  for (let y = 0; y < 512; y += 64) {
    ctx.fillRect(0, y, 512, 32);
  }

  // Subtle grain
  const rand = seededRand(1313);
  for (let i = 0; i < 4000; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(rand() * 512, rand() * 512, 2, 3);
  }

  // Crisp field lines
  ctx.strokeStyle = 'rgba(241, 245, 249, 0.85)';
  ctx.lineWidth = 5;
  ctx.strokeRect(20, 20, 472, 472);
  ctx.beginPath();
  ctx.moveTo(20, 256);
  ctx.lineTo(492, 256);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(256, 256, 58, 0, Math.PI * 2);
  ctx.stroke();
  // Penalty boxes
  ctx.strokeRect(146, 20, 220, 74);
  ctx.strokeRect(146, 418, 220, 74);
  ctx.strokeRect(202, 20, 108, 30);
  ctx.strokeRect(202, 462, 108, 30);

  return finalizeTexture(canvas, { isColor: true, clamp: true });
}

export function createBusRouteTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 512, 192);
  ctx.fillStyle = '#b91c1c';
  ctx.fillRect(0, 0, 512, 54);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText('HENTIAN BAS UPM  ·  PUTRA SHUTTLE', 20, 36);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText('Route A: Main Gate → FSKTM → Library', 24, 96);
  ctx.fillStyle = '#334155';
  ctx.font = '20px sans-serif';
  ctx.fillText('Route B: Main Hall → Lake → Sports Field', 24, 134);
  ctx.fillStyle = '#0284c7';
  ctx.font = 'bold 18px monospace';
  ctx.fillText('Service Hours: 07:00 – 23:00', 24, 170);

  return finalizeTexture(canvas, { isColor: true, clamp: true });
}

export function createCampusSignTexture(lines, bgColor = '#1e293b', accent = '#f59e0b') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 492, 236);

  ctx.fillStyle = accent;
  ctx.fillRect(10, 10, 492, 48);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 26px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('UNIVERSITI PUTRA MALAYSIA', 256, 43);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#f8fafc';
  lines.forEach((line, i) => {
    ctx.font = i === 0 ? 'bold 28px sans-serif' : '24px monospace';
    ctx.fillText(line, 36, 108 + i * 44);
  });

  return finalizeTexture(canvas, { isColor: true, clamp: true });
}

export function createBuildingLabelTexture(title, subtitle = '', accentColor = '#38bdf8') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 144;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, 512, 144);

  const r = 20;
  ctx.fillStyle = 'rgba(7, 13, 29, 0.88)';
  ctx.beginPath();
  ctx.moveTo(r + 8, 8);
  ctx.lineTo(504 - r, 8);
  ctx.quadraticCurveTo(504, 8, 504, 8 + r);
  ctx.lineTo(504, 136 - r);
  ctx.quadraticCurveTo(504, 136, 504 - r, 136);
  ctx.lineTo(8 + r, 136);
  ctx.quadraticCurveTo(8, 136, 8, 136 - r);
  ctx.lineTo(8, 8 + r);
  ctx.quadraticCurveTo(8, 8, 8 + r, 8);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = accentColor;
  ctx.fillRect(26, 28, 8, 88);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 36px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 50, subtitle ? 56 : 74, 434);

  if (subtitle) {
    ctx.fillStyle = accentColor;
    ctx.font = 'bold 21px monospace';
    ctx.fillText(subtitle, 50, 100, 434);
  }

  return finalizeTexture(canvas, { isColor: true, clamp: true });
}

export function createLectureSlideTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 288;
  const ctx = canvas.getContext('2d');

  // Crisp academic projection slide
  const grad = ctx.createLinearGradient(0, 0, 512, 288);
  grad.addColorStop(0, '#0b1930');
  grad.addColorStop(1, '#102a4e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 288);

  // Header accent strip
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(0, 0, 512, 10);
  ctx.fillStyle = '#bae6fd';
  ctx.font = 'bold 16px monospace';
  ctx.fillText('CS301 · DIGITAL LOGIC & ARCHIVES (OCT 1998)', 28, 42);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText('8-Bit Rack Address Encoding', 28, 86);

  ctx.fillStyle = '#1e3a5f';
  ctx.fillRect(28, 108, 456, 86);
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2;
  ctx.strokeRect(28, 108, 456, 86);

  ctx.fillStyle = '#7dd3fc';
  ctx.font = 'bold 20px monospace';
  ctx.fillText('RACK A  =  10  →  1 0 1 0', 54, 144);
  ctx.fillStyle = '#fde68a';
  ctx.fillText('RACK B  =   5  →  0 1 0 1', 54, 178);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '15px monospace';
  ctx.fillText('NOTE: Project Nocturne backup stored at Cafeteria.', 28, 228);
  ctx.fillStyle = '#34d399';
  ctx.font = 'bold 14px monospace';
  ctx.fillText('STATUS: ONLINE · DR. FAIZAL', 28, 260);

  return finalizeTexture(canvas, { isColor: true, clamp: true });
}

export function createNoticeBoardTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const rand = seededRand(909);

  // Cork board surface
  ctx.fillStyle = '#8b5e3c';
  ctx.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 650; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(60,35,18,0.28)' : 'rgba(180,130,86,0.22)';
    ctx.fillRect(rand() * 512, rand() * 256, 3, 3);
  }

  // Pinned campus flyers
  const flyers = [
    { x: 24, y: 26, w: 120, h: 140, bg: '#fef08a', title: 'EXAM', sub: 'Week 14' },
    { x: 162, y: 20, w: 140, h: 112, bg: '#e0f2fe', title: 'NOCTURNE', sub: 'FYP 1998' },
    { x: 320, y: 28, w: 164, h: 142, bg: '#dcfce7', title: 'LIBRARY', sub: 'Open Till 12' },
    { x: 160, y: 146, w: 146, h: 86, bg: '#ffe4e6', title: 'CURFEW', sub: 'Main Gate 6AM' },
    { x: 28, y: 178, w: 112, h: 58, bg: '#f8fafc', title: 'LOST ID', sub: '#980417' },
  ];
  for (const f of flyers) {
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(f.x + 4, f.y + 4, f.w, f.h);
    ctx.fillStyle = f.bg;
    ctx.fillRect(f.x, f.y, f.w, f.h);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText(f.title, f.x + 12, f.y + 30);
    ctx.fillStyle = '#334155';
    ctx.font = '13px monospace';
    ctx.fillText(f.sub, f.x + 12, f.y + 52);
    // Red pushpin
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.arc(f.x + f.w / 2, f.y + 8, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  return finalizeTexture(canvas, { isColor: true, clamp: true });
}

export function createVendingFrontTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 256, 512);

  // Header sign
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(14, 14, 228, 66);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 26px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('COOL DRINKS', 128, 48);
  ctx.font = 'bold 13px monospace';
  ctx.fillStyle = '#bae6fd';
  ctx.fillText('24H CAMPUS VENDING', 128, 69);
  ctx.textAlign = 'left';

  // Lit drink showcase glass
  ctx.fillStyle = '#e0f2fe';
  ctx.fillRect(18, 96, 172, 272);
  const colors = ['#ef4444', '#10b981', '#3b82f6', '#f59e0b', '#8b5cf6'];
  for (let row = 0; row < 4; row++) {
    const sy = 108 + row * 64;
    ctx.fillStyle = '#334155';
    ctx.fillRect(18, sy + 46, 172, 8);
    for (let col = 0; col < 5; col++) {
      ctx.fillStyle = colors[(row + col) % colors.length];
      ctx.fillRect(28 + col * 32, sy + 8, 22, 38);
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.fillRect(32 + col * 32, sy + 12, 5, 28);
    }
  }

  // Keypad panel
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(198, 96, 44, 272);
  ctx.fillStyle = '#10b981';
  ctx.fillRect(206, 114, 28, 16);
  ctx.fillStyle = '#cbd5e1';
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 3; c++) {
      ctx.fillRect(205 + c * 11, 144 + r * 16, 7, 10);
    }
  }

  // Dispense chute
  ctx.fillStyle = '#020617';
  ctx.fillRect(24, 398, 208, 86);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 4;
  ctx.strokeRect(24, 398, 208, 86);

  return finalizeTexture(canvas, { isColor: true, clamp: true });
}

export function createWallClockFaceTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, 256, 256);
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(128, 128, 118, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 10;
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 24px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let n = 1; n <= 12; n++) {
    const a = (n / 12) * Math.PI * 2 - Math.PI / 2;
    ctx.fillText(String(n), 128 + Math.cos(a) * 86, 128 + Math.sin(a) * 86);
  }
  ctx.fillStyle = '#64748b';
  ctx.font = 'bold 14px monospace';
  ctx.fillText('UPM', 128, 174);

  return finalizeTexture(canvas, { isColor: true, clamp: true });
}

export function createWalkwayTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const rand = seededRand(404);

  ctx.fillStyle = '#64748b';
  ctx.fillRect(0, 0, 256, 256);

  // Clean concrete paving grid with gentle surface speckle
  for (let y = 0; y < 256; y += 64) {
    for (let x = 0; x < 256; x += 64) {
      const shade = 104 + Math.floor((rand() - 0.5) * 16);
      ctx.fillStyle = `rgb(${shade}, ${shade + 8}, ${shade + 18})`;
      ctx.fillRect(x + 2, y + 2, 60, 60);
    }
  }
  for (let i = 0; i < 420; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.09)';
    ctx.fillRect(rand() * 256, rand() * 256, 2, 2);
  }

  return finalizeTexture(canvas, { isColor: true, repeatX: 1, repeatY: 1 });
}

