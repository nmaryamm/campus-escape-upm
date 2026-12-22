/**
 * Shared 2D horizontal (XZ) collision & raycast engine for Campus Escape UPM: After Dark.
 * Prevents tunneling via sub-stepping, eliminates inside-box zero-pushout dead zones
 * with exact minimum-translation-vector (MTV) escape, and separates full-height walls
 * from low props and water boundaries.
 */

export const CAMPUS_MIN_BOUND = -144.5;
export const CAMPUS_MAX_BOUND = 144.5;

/**
 * Checks whether a single collider is treated as a full-height opaque wall
 * that blocks movement, guard sightlines, and the chase camera.
 */
export function isWallCollider(c) {
  return c.enabled && (c.kind === 'wall' || c.kind === undefined);
}

/**
 * Resolves a circle (rx, rz, radius) against all enabled AABB colliders using
 * multiple iterative passes plus exact inside-box MTV pushout.
 */
export function resolveCircleCollisions(
  x,
  z,
  radius,
  colliders,
  { passes = 4, clampMin = CAMPUS_MIN_BOUND, clampMax = CAMPUS_MAX_BOUND } = {}
) {
  let rx = x;
  let rz = z;

  for (let p = 0; p < passes; p++) {
    if (rx < clampMin) rx = clampMin;
    else if (rx > clampMax) rx = clampMax;
    if (rz < clampMin) rz = clampMin;
    else if (rz > clampMax) rz = clampMax;

    let moved = false;

    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (!c.enabled) continue;

      const closestX = rx < c.minX ? c.minX : rx > c.maxX ? c.maxX : rx;
      const closestZ = rz < c.minZ ? c.minZ : rz > c.maxZ ? c.maxZ : rz;

      const dx = rx - closestX;
      const dz = rz - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq === 0) {
        // Center is strictly inside (or exactly on edge of) the AABB.
        // Push out along the shallowest axis using Minimum Translation Vector (MTV).
        const penLeft = rx - c.minX;
        const penRight = c.maxX - rx;
        const penBack = rz - c.minZ;
        const penFront = c.maxZ - rz;

        const minPen = Math.min(penLeft, penRight, penBack, penFront);
        if (minPen === penLeft) rx = c.minX - radius;
        else if (minPen === penRight) rx = c.maxX + radius;
        else if (minPen === penBack) rz = c.minZ - radius;
        else rz = c.maxZ + radius;
        moved = true;
      } else if (distSq < radius * radius) {
        const dist = Math.sqrt(distSq);
        const overlap = radius - dist;
        rx += (dx / dist) * overlap;
        rz += (dz / dist) * overlap;
        moved = true;
      }
    }

    if (!moved) break;
  }

  // Final campus bounds clamp after iterations
  if (rx < clampMin) rx = clampMin;
  else if (rx > clampMax) rx = clampMax;
  if (rz < clampMin) rz = clampMin;
  else if (rz > clampMax) rz = clampMax;

  return [rx, rz];
}

/**
 * Returns true if the circle strictly penetrates inside any enabled AABB
 * (used as a safety net against impossible corner traps).
 */
export function isPointInsideCollider(x, z, colliders, margin = 0.02) {
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (!c.enabled) continue;
    if (
      x > c.minX + margin &&
      x < c.maxX - margin &&
      z > c.minZ + margin &&
      z < c.maxZ - margin
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Sub-stepped swept movement from (fromX, fromZ) to (toX, toZ).
 * Breaks fast motion (sprinting, bicycle riding, frame dips) into steps no larger
 * than maxStep so entities cannot tunnel across thin walls or closed doors.
 */
export function moveWithCollisions(
  fromX,
  fromZ,
  toX,
  toZ,
  radius,
  colliders,
  { maxStep = 0.2, passes = 4, clampMin = CAMPUS_MIN_BOUND, clampMax = CAMPUS_MAX_BOUND } = {}
) {
  const totalDx = toX - fromX;
  const totalDz = toZ - fromZ;
  const totalDist = Math.hypot(totalDx, totalDz);

  if (totalDist < 1e-6) {
    return resolveCircleCollisions(fromX, fromZ, radius, colliders, {
      passes,
      clampMin,
      clampMax,
    });
  }

  const steps = Math.max(1, Math.ceil(totalDist / maxStep));
  const stepX = totalDx / steps;
  const stepZ = totalDz / steps;

  let curX = fromX;
  let curZ = fromZ;

  for (let s = 0; s < steps; s++) {
    const prevX = curX;
    const prevZ = curZ;
    const [nextX, nextZ] = resolveCircleCollisions(
      curX + stepX,
      curZ + stepZ,
      radius,
      colliders,
      { passes, clampMin, clampMax }
    );

    // If multi-pass corner resolution somehow left the center deep inside a wall,
    // revert this sub-step to the last safe position.
    if (isPointInsideCollider(nextX, nextZ, colliders, 0.04)) {
      curX = prevX;
      curZ = prevZ;
      break;
    }

    curX = nextX;
    curZ = nextZ;
  }

  return [curX, curZ];
}

/**
 * Exact 2D slab-method ray vs AABB intersection on the XZ plane.
 * Returns parameter t in [0, 1] for the closest hit against full-height wall colliders,
 * or null if unobstructed.
 */
export function raycastWalls(x1, z1, x2, z2, colliders, pad = 0) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  let closestT = null;

  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (!isWallCollider(c)) continue;

    const minX = c.minX - pad;
    const maxX = c.maxX + pad;
    const minZ = c.minZ - pad;
    const maxZ = c.maxZ + pad;

    let tMin = 0;
    let tMax = 1;

    if (Math.abs(dx) < 1e-8) {
      if (x1 < minX || x1 > maxX) continue;
    } else {
      const invDx = 1 / dx;
      let tx1 = (minX - x1) * invDx;
      let tx2 = (maxX - x1) * invDx;
      if (tx1 > tx2) {
        const tmp = tx1;
        tx1 = tx2;
        tx2 = tmp;
      }
      if (tx1 > tMin) tMin = tx1;
      if (tx2 < tMax) tMax = tx2;
      if (tMin > tMax) continue;
    }

    if (Math.abs(dz) < 1e-8) {
      if (z1 < minZ || z1 > maxZ) continue;
    } else {
      const invDz = 1 / dz;
      let tz1 = (minZ - z1) * invDz;
      let tz2 = (maxZ - z1) * invDz;
      if (tz1 > tz2) {
        const tmp = tz1;
        tz1 = tz2;
        tz2 = tmp;
      }
      if (tz1 > tMin) tMin = tz1;
      if (tz2 < tMax) tMax = tz2;
      if (tMin > tMax) continue;
    }

    if (closestT === null || tMin < closestT) {
      closestT = tMin;
    }
  }

  return closestT;
}

/**
 * Returns true if any full-height wall collider blocks the XZ segment from (x1, z1) to (x2, z2).
 */
export function segmentBlockedByWalls(x1, z1, x2, z2, colliders) {
  return raycastWalls(x1, z1, x2, z2, colliders, 0) !== null;
}
