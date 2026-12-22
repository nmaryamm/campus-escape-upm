import * as THREE from 'three';
import { getPBRTextures } from './textures.js';

/**
 * Shared articulated, realistically proportioned rounded character builders
 * for the UPM student player, patrolling security guards, and 1998 Phantom.
 */

function addContactShadow(parent, radius = 0.55, opacity = 0.55) {
  const { contactShadow } = getPBRTextures();
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 2, radius * 2),
    new THREE.MeshBasicMaterial({
      map: contactShadow,
      transparent: true,
      opacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.025;
  parent.add(shadow);
  return shadow;
}

function makeShoe(color = '#1e293b', soleColor = '#cbd5e1') {
  const shoeGroup = new THREE.Group();
  const sole = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.045, 0.25),
    new THREE.MeshStandardMaterial({ color: soleColor, roughness: 0.78 })
  );
  sole.position.set(0, 0.022, 0.04);
  shoeGroup.add(sole);

  const upper = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.068, 0.11, 6, 10),
    new THREE.MeshStandardMaterial({ color, roughness: 0.65 })
  );
  upper.rotation.x = Math.PI / 2;
  upper.scale.set(1.0, 1.0, 0.78);
  upper.position.set(0, 0.075, 0.045);
  upper.castShadow = true;
  shoeGroup.add(upper);
  return shoeGroup;
}

/**
 * Builds the articulated student character (~1.72m tall) facing +Z.
 */
export function buildStudentRig() {
  const root = new THREE.Group();
  addContactShadow(root, 0.52, 0.55);

  const skinMat = new THREE.MeshStandardMaterial({ color: '#d7a474', roughness: 0.62 });
  const jacketMat = new THREE.MeshStandardMaterial({ color: '#0369a1', roughness: 0.78 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.85 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.88 });
  const hairMat = new THREE.MeshStandardMaterial({ color: '#16141a', roughness: 0.72 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.2 });
  const packMat = new THREE.MeshStandardMaterial({ color: '#374151', roughness: 0.82 });
  const strapMat = new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.9 });

  // Pelvis pivot for natural bounce
  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 0.86;
  root.add(bodyPivot);

  // Hips
  const hips = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.1, 6, 12), pantsMat);
  hips.rotation.z = Math.PI / 2;
  hips.scale.set(0.82, 1, 1);
  hips.castShadow = true;
  bodyPivot.add(hips);

  // Legs (hip pivot -> thigh -> knee pivot -> shin -> shoe)
  function buildLeg(side) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.115, -0.02, 0);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.29, 6, 12), pantsMat);
    thigh.position.y = -0.21;
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.y = -0.41;
    hip.add(knee);

    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.064, 0.28, 6, 12), pantsMat);
    shin.position.y = -0.19;
    shin.castShadow = true;
    knee.add(shin);

    const shoe = makeShoe('#0f172a', '#e2e8f0');
    shoe.position.set(0, -0.43, 0);
    knee.add(shoe);

    bodyPivot.add(hip);
    return { hip, knee };
  }

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // Torso (tapered athletic silhouette via LatheGeometry)
  const torsoPts = [
    new THREE.Vector2(0.135, 0.0),
    new THREE.Vector2(0.16, 0.14),
    new THREE.Vector2(0.195, 0.38),
    new THREE.Vector2(0.21, 0.50),
    new THREE.Vector2(0.115, 0.55),
    new THREE.Vector2(0.0, 0.56),
  ];
  const torsoGeo = new THREE.LatheGeometry(torsoPts, 16);
  const torso = new THREE.Mesh(torsoGeo, jacketMat);
  torso.scale.set(1.12, 1.0, 0.72);
  torso.position.y = 0.02;
  torso.castShadow = true;
  bodyPivot.add(torso);

  // Inner white t-shirt V-panel & collar
  const tee = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.38, 0.06), shirtMat);
  tee.position.set(0, 0.34, 0.128);
  bodyPivot.add(tee);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.024, 8, 16), jacketMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.545, 0.01);
  bodyPivot.add(collar);

  // Backpack with contoured body, front pocket & straps
  const packGroup = new THREE.Group();
  packGroup.position.set(0, 0.31, -0.185);
  const packBody = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.42, 0.14), packMat);
  packBody.castShadow = true;
  packGroup.add(packBody);
  const packTop = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.30, 12), packMat);
  packTop.rotation.z = Math.PI / 2;
  packTop.position.set(0, 0.21, 0);
  packGroup.add(packTop);
  const packPocket = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.20, 0.05),
    new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.78 })
  );
  packPocket.position.set(0, -0.07, -0.08);
  packGroup.add(packPocket);
  const reflector = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.02, 0.01),
    new THREE.MeshStandardMaterial({ color: '#f8fafc', emissive: '#94a3b8', emissiveIntensity: 0.25, roughness: 0.3 })
  );
  reflector.position.set(0, 0.06, -0.076);
  packGroup.add(reflector);
  bodyPivot.add(packGroup);

  for (const s of [-1, 1]) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.40, 0.03), strapMat);
    strap.position.set(s * 0.11, 0.36, 0.12);
    strap.rotation.x = -0.18;
    bodyPivot.add(strap);
  }

  // Arms (shoulder pivot -> upper arm -> elbow -> forearm -> hand)
  function buildArm(side) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.255, 0.47, 0);

    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.20, 6, 10), jacketMat);
    upper.position.y = -0.13;
    upper.castShadow = true;
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.y = -0.26;
    shoulder.add(elbow);

    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.19, 6, 10), jacketMat);
    forearm.position.y = -0.12;
    forearm.castShadow = true;
    elbow.add(forearm);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 10), skinMat);
    hand.scale.set(0.9, 1.1, 0.8);
    hand.position.y = -0.245;
    elbow.add(hand);

    bodyPivot.add(shoulder);
    return { shoulder, elbow, hand };
  }

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // Raise right forearm forward holding glowing smartphone
  rightArm.shoulder.rotation.x = -0.58;
  rightArm.elbow.rotation.x = -0.68;

  const phoneGroup = new THREE.Group();
  phoneGroup.position.set(0, -0.26, 0.04);
  phoneGroup.rotation.x = 0.85;
  const phoneBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.085, 0.16, 0.016),
    new THREE.MeshStandardMaterial({ color: '#0f172a', metalness: 0.7, roughness: 0.2 })
  );
  phoneGroup.add(phoneBody);
  const phoneScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.072, 0.142),
    new THREE.MeshStandardMaterial({
      color: '#e0f2fe',
      emissive: '#38bdf8',
      emissiveIntensity: 0.9,
      roughness: 0.15,
    })
  );
  phoneScreen.position.z = -0.009;
  phoneScreen.rotation.y = Math.PI;
  phoneGroup.add(phoneScreen);
  const torchLed = new THREE.Mesh(
    new THREE.CircleGeometry(0.012, 8),
    new THREE.MeshBasicMaterial({ color: '#fef9c3' })
  );
  torchLed.position.set(0.02, 0.055, 0.009);
  phoneGroup.add(torchLed);
  rightArm.elbow.add(phoneGroup);

  // Neck + Sculpted Head
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.068, 0.12, 12), skinMat);
  neck.position.set(0, 0.60, 0.01);
  bodyPivot.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.74, 0.02);
  bodyPivot.add(headGroup);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.135, 18, 16), skinMat);
  cranium.scale.set(0.92, 1.08, 0.96);
  cranium.castShadow = true;
  headGroup.add(cranium);

  // Subtle nose & ears
  const nose = new THREE.Mesh(new THREE.CapsuleGeometry(0.016, 0.028, 4, 6), skinMat);
  nose.position.set(0, -0.012, 0.13);
  nose.rotation.x = -0.25;
  headGroup.add(nose);

  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), skinMat);
    ear.scale.set(0.55, 1.0, 0.8);
    ear.position.set(s * 0.125, -0.005, -0.005);
    headGroup.add(ear);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 8), eyeMat);
    eye.position.set(s * 0.044, 0.018, 0.118);
    headGroup.add(eye);

    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.009, 0.01), hairMat);
    brow.position.set(s * 0.044, 0.044, 0.12);
    headGroup.add(brow);
  }

  // Layered realistic hair cap
  const hairBase = new THREE.Mesh(
    new THREE.SphereGeometry(0.142, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
    hairMat
  );
  hairBase.scale.set(0.95, 1.06, 1.0);
  hairBase.position.set(0, 0.018, -0.012);
  hairBase.rotation.x = -0.18;
  hairBase.castShadow = true;
  headGroup.add(hairBase);

  const fringe = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), hairMat);
  fringe.scale.set(1.25, 0.52, 0.7);
  fringe.position.set(0.01, 0.105, 0.085);
  fringe.rotation.x = 0.25;
  headGroup.add(fringe);

  return {
    root,
    bodyPivot,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    headGroup,
    phoneScreen,
  };
}

/**
 * Builds an articulated campus security guard (~1.80m tall) facing +Z.
 */
export function buildGuardRig(variantIdx = 0) {
  const root = new THREE.Group();
  addContactShadow(root, 0.58, 0.58);

  const skinTones = ['#c98f61', '#b47a50', '#d8a87e', '#b98259'];
  const skinMat = new THREE.MeshStandardMaterial({
    color: skinTones[variantIdx % skinTones.length],
    roughness: 0.65,
  });
  const uniformMat = new THREE.MeshStandardMaterial({ color: '#1b2c52', roughness: 0.78 });
  const vestMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.65 });
  const reflectiveMat = new THREE.MeshStandardMaterial({
    color: '#d9f99d',
    emissive: '#65a30d',
    emissiveIntensity: 0.28,
    roughness: 0.3,
    metalness: 0.2,
  });
  const pantsMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.85 });
  const leatherMat = new THREE.MeshStandardMaterial({ color: '#1c1917', roughness: 0.45, metalness: 0.15 });
  const brassMat = new THREE.MeshStandardMaterial({ color: '#eab308', metalness: 0.85, roughness: 0.25 });
  const capMat = new THREE.MeshStandardMaterial({ color: '#172554', roughness: 0.72 });

  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 0.90;
  root.add(bodyPivot);

  const hips = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.11, 6, 12), pantsMat);
  hips.rotation.z = Math.PI / 2;
  hips.scale.set(0.84, 1, 1);
  bodyPivot.add(hips);

  // Duty utility belt & brass buckle
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.185, 0.065, 16), leatherMat);
  belt.scale.set(1.06, 1, 0.78);
  belt.position.y = 0.06;
  bodyPivot.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.055, 0.025), brassMat);
  buckle.position.set(0, 0.06, 0.145);
  bodyPivot.add(buckle);
  // Radio pouch on belt
  const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.11, 0.06), leatherMat);
  pouch.position.set(-0.18, 0.05, 0.04);
  bodyPivot.add(pouch);

  function buildLeg(side) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.125, -0.02, 0);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.088, 0.30, 6, 12), pantsMat);
    thigh.position.y = -0.21;
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.y = -0.43;
    hip.add(knee);

    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.30, 6, 12), pantsMat);
    shin.position.y = -0.20;
    shin.castShadow = true;
    knee.add(shin);

    const boot = makeShoe('#18181b', '#09090b');
    boot.scale.set(1.08, 1.15, 1.08);
    boot.position.set(0, -0.45, 0);
    knee.add(boot);

    bodyPivot.add(hip);
    return { hip, knee };
  }

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // Broad guard torso
  const torsoPts = [
    new THREE.Vector2(0.15, 0.0),
    new THREE.Vector2(0.175, 0.15),
    new THREE.Vector2(0.215, 0.40),
    new THREE.Vector2(0.228, 0.52),
    new THREE.Vector2(0.125, 0.57),
    new THREE.Vector2(0.0, 0.58),
  ];
  const torso = new THREE.Mesh(new THREE.LatheGeometry(torsoPts, 16), uniformMat);
  torso.scale.set(1.14, 1.0, 0.74);
  torso.position.y = 0.02;
  torso.castShadow = true;
  bodyPivot.add(torso);

  // Tactical / reflective vest overlay
  const vest = new THREE.Mesh(new THREE.CylinderGeometry(0.215, 0.185, 0.38, 16), vestMat);
  vest.scale.set(1.14, 1.0, 0.76);
  vest.position.set(0, 0.31, 0);
  bodyPivot.add(vest);

  // High-vis stripes
  const stripeH = new THREE.Mesh(new THREE.CylinderGeometry(0.206, 0.20, 0.045, 16), reflectiveMat);
  stripeH.scale.set(1.16, 1.0, 0.78);
  stripeH.position.set(0, 0.22, 0);
  bodyPivot.add(stripeH);

  // Brass chest badge & epaulettes
  const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.014, 6), brassMat);
  badge.rotation.x = Math.PI / 2;
  badge.position.set(0.10, 0.42, 0.16);
  bodyPivot.add(badge);

  for (const s of [-1, 1]) {
    const ep = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.022, 0.06), brassMat);
    ep.position.set(s * 0.20, 0.535, 0);
    ep.rotation.z = -s * 0.18;
    bodyPivot.add(ep);
  }

  // Arms
  function buildArm(side) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.28, 0.49, 0);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.066, 0.21, 6, 10), uniformMat);
    upper.position.y = -0.14;
    upper.castShadow = true;
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.y = -0.27;
    shoulder.add(elbow);

    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.20, 6, 10), uniformMat);
    forearm.position.y = -0.13;
    forearm.castShadow = true;
    elbow.add(forearm);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.054, 10, 10), skinMat);
    hand.position.y = -0.255;
    elbow.add(hand);

    bodyPivot.add(shoulder);
    return { shoulder, elbow, hand };
  }

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // Guard holds heavy-duty flashlight forward
  rightArm.shoulder.rotation.x = -0.68;
  rightArm.elbow.rotation.x = -0.45;
  const flashBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.028, 0.024, 0.24, 10),
    new THREE.MeshStandardMaterial({ color: '#18181b', metalness: 0.75, roughness: 0.28 })
  );
  flashBody.rotation.x = Math.PI / 2;
  flashBody.position.set(0, -0.27, 0.09);
  rightArm.elbow.add(flashBody);

  const flashBezel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.03, 0.055, 10),
    new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.85, roughness: 0.2 })
  );
  flashBezel.rotation.x = Math.PI / 2;
  flashBezel.position.set(0, -0.27, 0.21);
  rightArm.elbow.add(flashBezel);

  const flashLens = new THREE.Mesh(
    new THREE.CircleGeometry(0.036, 10),
    new THREE.MeshBasicMaterial({ color: '#fef9c3' })
  );
  flashLens.position.set(0, -0.27, 0.24);
  rightArm.elbow.add(flashLens);

  // Neck & Head
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.12, 12), skinMat);
  neck.position.set(0, 0.62, 0.01);
  bodyPivot.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.76, 0.02);
  bodyPivot.add(headGroup);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 14), skinMat);
  cranium.scale.set(0.94, 1.08, 0.96);
  cranium.castShadow = true;
  headGroup.add(cranium);

  const eyeMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.25 });
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 8), eyeMat);
    eye.position.set(s * 0.045, 0.015, 0.124);
    headGroup.add(eye);
  }
  const mustache = new THREE.Mesh(
    new THREE.BoxGeometry(0.072, 0.016, 0.02),
    new THREE.MeshStandardMaterial({ color: '#1c1917', roughness: 0.9 })
  );
  mustache.position.set(0, -0.045, 0.128);
  if (variantIdx % 2 === 0) headGroup.add(mustache);

  // Peaked security cap
  const capCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.142, 0.132, 0.10, 16), capMat);
  capCrown.position.set(0, 0.10, -0.005);
  capCrown.castShadow = true;
  headGroup.add(capCrown);

  const capBand = new THREE.Mesh(new THREE.CylinderGeometry(0.136, 0.136, 0.028, 16), leatherMat);
  capBand.position.set(0, 0.06, -0.005);
  headGroup.add(capBand);

  const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.145, 0.016, 14, 1, false, -Math.PI * 0.45, Math.PI * 0.9), leatherMat);
  visor.position.set(0, 0.052, 0.055);
  visor.rotation.x = 0.14;
  headGroup.add(visor);

  const capEmblem = new THREE.Mesh(new THREE.CircleGeometry(0.022, 8), brassMat);
  capEmblem.position.set(0, 0.105, 0.138);
  headGroup.add(capEmblem);

  return {
    root,
    bodyPivot,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    headGroup,
    flashLens,
  };
}

/**
 * Builds the unsettling shrouded 1998 Phantom horror entity (~2.35m tall) facing +Z.
 */
export function buildPhantomRig() {
  const root = new THREE.Group();

  const robeMat = new THREE.MeshStandardMaterial({
    color: '#090b12',
    roughness: 0.92,
    metalness: 0.08,
    transparent: true,
    opacity: 0.92,
    side: THREE.DoubleSide,
  });
  const shroudMat = new THREE.MeshStandardMaterial({
    color: '#161926',
    roughness: 0.95,
    transparent: true,
    opacity: 0.62,
    side: THREE.DoubleSide,
  });

  // Flowing tattered gown built with flared LatheGeometry
  const robePts = [
    new THREE.Vector2(0.56, 0.08),
    new THREE.Vector2(0.42, 0.55),
    new THREE.Vector2(0.32, 1.15),
    new THREE.Vector2(0.36, 1.62),
    new THREE.Vector2(0.20, 1.92),
    new THREE.Vector2(0.0, 1.96),
  ];
  const robeGeo = new THREE.LatheGeometry(robePts, 18);
  // Perturb bottom hem for tattered look
  const pos = robeGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y < 0.65) {
      const a = Math.atan2(pos.getZ(i), pos.getX(i));
      pos.setY(i, y + Math.sin(a * 7) * 0.11 + Math.cos(a * 11) * 0.06);
      pos.setX(i, pos.getX(i) * (1 + Math.sin(a * 5) * 0.1));
      pos.setZ(i, pos.getZ(i) * (1 + Math.cos(a * 5) * 0.1));
    }
  }
  robeGeo.computeVertexNormals();
  const robe = new THREE.Mesh(robeGeo, robeMat);
  root.add(robe);

  // Outer translucent drifting mantle
  const mantle = new THREE.Mesh(new THREE.ConeGeometry(0.66, 1.85, 14, 1, true), shroudMat);
  mantle.position.y = 1.05;
  root.add(mantle);

  // Hunched shoulders & gaunt reaching arms
  const leftArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.68, 5, 8), robeMat);
  leftArm.position.set(-0.34, 1.48, 0.16);
  leftArm.rotation.set(-0.55, 0, -0.22);
  root.add(leftArm);

  const rightArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.68, 5, 8), robeMat);
  rightArm.position.set(0.34, 1.48, 0.16);
  rightArm.rotation.set(-0.55, 0, 0.22);
  root.add(rightArm);

  // Deep pointed hood + void interior
  const hood = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), robeMat);
  hood.scale.set(0.95, 1.22, 1.15);
  hood.position.set(0, 2.04, 0.02);
  root.add(hood);

  const voidFace = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 12, 10),
    new THREE.MeshBasicMaterial({ color: '#020205' })
  );
  voidFace.position.set(0, 2.02, 0.14);
  root.add(voidFace);

  // Glowing crimson eyes
  const eyeMat = new THREE.MeshBasicMaterial({ color: '#ff2e2e' });
  const leftEye = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), eyeMat);
  leftEye.scale.set(1.4, 0.65, 0.6);
  leftEye.position.set(-0.068, 2.06, 0.275);
  root.add(leftEye);

  const rightEye = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), eyeMat);
  rightEye.scale.set(1.4, 0.65, 0.6);
  rightEye.position.set(0.068, 2.06, 0.275);
  root.add(rightEye);

  const auraLight = new THREE.PointLight('#dc2626', 2.8, 12, 1.6);
  auraLight.position.set(0, 1.9, 0.45);
  root.add(auraLight);

  return {
    root,
    mantle,
    leftArm,
    rightArm,
    auraLight,
  };
}
