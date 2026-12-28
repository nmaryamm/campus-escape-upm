/**
 * Shared 2D horizontal (XZ) collision & raycast engine with vertical floor bands
 * for multi-storey buildings and staircases in UPM After Dark.
 * Prevents tunneling via sub-stepping, eliminates inside-box zero-pushout dead zones
 * with exact minimum-translation-vector (MTV) escape, and separates full-height walls
 * from low props and water boundaries.
 */

export const CAMPUS_MIN_BOUND = -144.5;
export const CAMPUS_MAX_BOUND = 144.5;

function overlapsVerticalBand(c, y) {
  if (y === undefined || y === null) return true;
  const cMinY = c.minY ?? 0;
  const cMaxY = c.maxY ?? 12;
  const bodyMinY = y + 0.15;
  const bodyMaxY = y + 1.72;
  return bodyMinY < cMaxY && bodyMaxY > cMinY;
}

/**
 * Checks whether a single collider is treated as a full-height opaque wall
 * that blocks movement, guard sightlines, and the chase camera.
 */
export function isWallCollider(c, rayY = null) {
  if (!c.enabled) return false;
  if (c.kind !== 'wall' && c.kind !== undefined) return false;
  if (rayY !== null && rayY !== undefined) {
    const cMinY = c.minY ?? 0;
    const cMaxY = c.maxY ?? 12;
    if (rayY < cMinY || rayY > cMaxY) return false;
  }
  return true;
}

/**
 * Evaluates the walkable floor elevation and optional interior ceiling height
 * at (x, z) relative to an entity's current vertical position.
 */
export function getWalkableFloor(x, z, currentY, walkSurfaces = []) {
  let bestY = 0;
  let bestCeiling = null;

  for (let i = 0; i < walkSurfaces.length; i++) {
    const s = walkSurfaces[i];
    if (x < s.minX || x > s.maxX || z < s.minZ || z > s.maxZ) continue;

    let sy = s.y ?? 0;
    if (s.slopeAxis === 'x') {
      const t = (x - s.minX) / Math.max(0.0001, s.maxX - s.minX);
      sy = s.y0 + (s.y1 - s.y0) * t;
    } else if (s.slopeAxis === 'z') {
      const t = (z - s.minZ) / Math.max(0.0001, s.maxZ - s.minZ);
      sy = s.y0 + (s.y1 - s.y0) * t;
    }

    // Only step onto floors within reachable step-up height so ground players
    // never snap up onto an overhead second-floor slab.
    if (sy <= currentY + 1.05 && sy >= bestY - 0.001) {
      if (sy > bestY || (bestCeiling === null && s.ceilingY != null)) {
        bestY = sy;
        bestCeiling = s.ceilingY ?? bestCeiling;
      }
    }
  }

  // Also check if standing strictly inside any ceiling-only volume at current height
  if (bestCeiling === null) {
    for (let i = 0; i < walkSurfaces.length; i++) {
      const s = walkSurfaces[i];
      if (s.ceilingY == null) continue;
      if (x < s.minX || x > s.maxX || z < s.minZ || z > s.maxZ) continue;
      const base = s.y ?? 0;
      if (currentY >= base - 0.2 && currentY < s.ceilingY - 0.1) {
        bestCeiling = s.ceilingY;
        break;
      }
    }
  }

  return { floorY: bestY, ceilingY: bestCeiling };
}

/**
 * Resolves a circle (rx, rz, radius) against all enabled AABB colliders overlapping
 * the entity's vertical band using multiple iterative passes plus exact MTV pushout.
 */
export function resolveCircleCollisions(
  x,
  z,
  radius,
  colliders,
  { passes = 8, clampMin = CAMPUS_MIN_BOUND, clampMax = CAMPUS_MAX_BOUND, y = null } = {}
) {
  let rx = x;
  let rz = z;
  const eps = 0.004;

  for (let p = 0; p < passes; p++) {
    if (rx < clampMin) rx = clampMin;
    else if (rx > clampMax) rx = clampMax;
    if (rz < clampMin) rz = clampMin;
    else if (rz > clampMax) rz = clampMax;

    let moved = false;

    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (!c.enabled || !overlapsVerticalBand(c, y)) continue;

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
        if (minPen === penLeft) rx = c.minX - radius - eps;
        else if (minPen === penRight) rx = c.maxX + radius + eps;
        else if (minPen === penBack) rz = c.minZ - radius - eps;
        else rz = c.maxZ + radius + eps;
        moved = true;
      } else if (distSq < radius * radius) {
        const dist = Math.sqrt(distSq);
        const overlap = radius - dist + eps;
        rx += (dx / dist) * overlap;
        rz += (dz / dist) * overlap;
        moved = true;
      }
    }

    if (!moved) break;
  }

  if (rx < clampMin) rx = clampMin;
  else if (rx > clampMax) rx = clampMax;
  if (rz < clampMin) rz = clampMin;
  else if (rz > clampMax) rz = clampMax;

  return [rx, rz];
}

/**
 * Returns true if the circle strictly penetrates inside any enabled AABB
 * overlapping the entity's vertical band.
 */
export function isPointInsideCollider(x, z, colliders, margin = 0.02, y = null) {
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (!c.enabled || !overlapsVerticalBand(c, y)) continue;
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
 * Computes maximum penetration depth of circle (x, z, radius) across all
 * enabled AABBs overlapping the entity's vertical band.
 */
export function maxColliderPenetration(x, z, radius, colliders, y = null) {
  let maxPen = 0;
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (!c.enabled || !overlapsVerticalBand(c, y)) continue;
    const closestX = x < c.minX ? c.minX : x > c.maxX ? c.maxX : x;
    const closestZ = z < c.minZ ? c.minZ : z > c.maxZ ? c.maxZ : z;
    const dx = x - closestX;
    const dz = z - closestZ;
    const distSq = dx * dx + dz * dz;
    if (distSq === 0) {
      const penInside = Math.min(x - c.minX, c.maxX - x, z - c.minZ, c.maxZ - z) + radius;
      if (penInside > maxPen) maxPen = penInside;
    } else if (distSq < radius * radius) {
      const pen = radius - Math.sqrt(distSq);
      if (pen > maxPen) maxPen = pen;
    }
  }
  return maxPen;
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
  {
    maxStep = 0.12,
    passes = 8,
    clampMin = CAMPUS_MIN_BOUND,
    clampMax = CAMPUS_MAX_BOUND,
    y = null,
  } = {}
) {
  const totalDx = toX - fromX;
  const totalDz = toZ - fromZ;
  const totalDist = Math.hypot(totalDx, totalDz);

  if (totalDist < 1e-6) {
    return resolveCircleCollisions(fromX, fromZ, radius, colliders, {
      passes,
      clampMin,
      clampMax,
      y,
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
    const prevPen = maxColliderPenetration(prevX, prevZ, radius, colliders, y);
    const [nextX, nextZ] = resolveCircleCollisions(
      curX + stepX,
      curZ + stepZ,
      radius,
      colliders,
      { passes, clampMin, clampMax, y }
    );
    const nextPen = maxColliderPenetration(nextX, nextZ, radius, colliders, y);

    // Reject any step that ends up strictly embedded deeper in a collider or wall corner
    if (
      isPointInsideCollider(nextX, nextZ, colliders, 0.02, y) ||
      nextPen > Math.max(0.05, prevPen + 0.01)
    ) {
      // Try graceful single-axis slide along X or Z before halting completely
      const [sx, sz] = resolveCircleCollisions(prevX + stepX, prevZ, radius, colliders, {
        passes,
        clampMin,
        clampMax,
        y,
      });
      const [zx, zz] = resolveCircleCollisions(prevX, prevZ + stepZ, radius, colliders, {
        passes,
        clampMin,
        clampMax,
        y,
      });
      const penX = maxColliderPenetration(sx, sz, radius, colliders, y);
      const penZ = maxColliderPenetration(zx, zz, radius, colliders, y);
      const allowX = !isPointInsideCollider(sx, sz, colliders, 0.02, y) && penX <= Math.max(0.05, prevPen + 0.01);
      const allowZ = !isPointInsideCollider(zx, zz, colliders, 0.02, y) && penZ <= Math.max(0.05, prevPen + 0.01);
      if (allowX && (!allowZ || Math.abs(sx - prevX) >= Math.abs(zz - prevZ))) {
        curX = sx;
        curZ = sz;
      } else if (allowZ) {
        curX = zx;
        curZ = zz;
      } else {
        curX = prevX;
        curZ = prevZ;
        break;
      }
      continue;
    }

    curX = nextX;
    curZ = nextZ;
  }

  return [curX, curZ];
}

/**
 * Exact 2D slab-method ray vs AABB intersection on the XZ plane.
 * Returns parameter t in [0, 1] for the closest hit against full-height wall colliders
 * overlapping rayY, or null if unobstructed.
 */
export function raycastWalls(x1, z1, x2, z2, colliders, pad = 0, rayY = null) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  let closestT = null;

  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (!isWallCollider(c, rayY)) continue;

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
export function segmentBlockedByWalls(x1, z1, x2, z2, colliders, rayY = null) {
  return raycastWalls(x1, z1, x2, z2, colliders, 0, rayY) !== null;
}
