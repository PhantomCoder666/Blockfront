import type { ArenaBlock, ArenaSpec } from './types';
import { PLAYER_EYE_HEIGHT, PLAYER_HEAD_RADIUS, PLAYER_HEIGHT, PLAYER_RADIUS } from './weapons';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export function getCollidableBlocks(arena: ArenaSpec, destroyedBlockIds?: Set<string>): ArenaBlock[] {
  return arena.blocks.filter((b) => b.collidable !== false && !(b.id && destroyedBlockIds?.has(b.id)));
}

/**
 * Ray-AABB slab intersection returning hit distance >= 0 or null.
 */
export function rayIntersectBox(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
  maxDist: number
): number | null {
  let tmin = 0;
  let tmax = maxDist;

  if (Math.abs(dx) < 1e-8) {
    if (ox < minX || ox > maxX) return null;
  } else {
    const inv = 1 / dx;
    let t1 = (minX - ox) * inv;
    let t2 = (maxX - ox) * inv;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  if (Math.abs(dy) < 1e-8) {
    if (oy < minY || oy > maxY) return null;
  } else {
    const inv = 1 / dy;
    let t1 = (minY - oy) * inv;
    let t2 = (maxY - oy) * inv;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  if (Math.abs(dz) < 1e-8) {
    if (oz < minZ || oz > maxZ) return null;
  } else {
    const inv = 1 / dz;
    let t1 = (minZ - oz) * inv;
    let t2 = (maxZ - oz) * inv;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  return tmin >= 0 && tmin <= maxDist ? tmin : null;
}

export interface ArenaRaycastHit {
  dist: number;
  block: ArenaBlock | null;
  nx: number;
  ny: number;
  nz: number;
}

export function raycastArenaDetailed(
  arena: ArenaSpec,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDist: number,
  destroyedBlockIds?: Set<string>
): ArenaRaycastHit | null {
  let best: ArenaRaycastHit | null = null;

  if (dy < -1e-6 && oy > 0) {
    const tGround = -oy / dy;
    if (tGround >= 0 && tGround <= maxDist) {
      best = { dist: tGround, block: null, nx: 0, ny: 1, nz: 0 };
    }
  }

  for (let i = 0; i < arena.blocks.length; i++) {
    const b = arena.blocks[i];
    if (b.collidable === false) continue;
    if (b.id && destroyedBlockIds?.has(b.id)) continue;
    const hw = b.w / 2;
    const hd = b.d / 2;
    const hit = rayIntersectBox(
      ox, oy, oz, dx, dy, dz,
      b.x - hw, b.y, b.z - hd,
      b.x + hw, b.y + b.h, b.z + hd,
      best ? best.dist : maxDist
    );
    if (hit !== null && (!best || hit < best.dist)) {
      const hx = ox + dx * hit;
      const hy = oy + dy * hit;
      const hz = oz + dz * hit;
      const ex = Math.abs(Math.abs(hx - b.x) - hw);
      const eyTop = Math.abs(hy - (b.y + b.h));
      const eyBot = Math.abs(hy - b.y);
      const ez = Math.abs(Math.abs(hz - b.z) - hd);
      let nx = 0;
      let ny = 0;
      let nz = 0;
      if (eyTop <= ex && eyTop <= ez && eyTop <= eyBot) ny = 1;
      else if (eyBot <= ex && eyBot <= ez) ny = -1;
      else if (ex <= ez) nx = hx >= b.x ? 1 : -1;
      else nz = hz >= b.z ? 1 : -1;
      best = { dist: hit, block: b, nx, ny, nz };
    }
  }

  return best;
}

export function raycastArena(
  arena: ArenaSpec,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDist: number,
  destroyedBlockIds?: Set<string>
): number | null {
  let closest: number | null = null;

  // Ground plane y = 0
  if (dy < -1e-6 && oy > 0) {
    const tGround = -oy / dy;
    if (tGround >= 0 && tGround <= maxDist) {
      closest = tGround;
    }
  }

  const maxD = closest ?? maxDist;
  for (let i = 0; i < arena.blocks.length; i++) {
    const b = arena.blocks[i];
    if (b.collidable === false) continue;
    if (b.id && destroyedBlockIds?.has(b.id)) continue;
    const hw = b.w / 2;
    const hd = b.d / 2;
    const hit = rayIntersectBox(
      ox, oy, oz, dx, dy, dz,
      b.x - hw, b.y, b.z - hd,
      b.x + hw, b.y + b.h, b.z + hd,
      closest ?? maxD
    );
    if (hit !== null && (closest === null || hit < closest)) {
      closest = hit;
    }
  }
  return closest;
}

export function hasLineOfSight(
  arena: ArenaSpec,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  destroyedBlockIds?: Set<string>
): boolean {
  const vx = bx - ax;
  const vy = by - ay;
  const vz = bz - az;
  const dist = Math.hypot(vx, vy, vz);
  if (dist < 0.05) return true;
  const inv = 1 / dist;
  const hit = raycastArena(arena, ax, ay, az, vx * inv, vy * inv, vz * inv, dist - 0.12, destroyedBlockIds);
  return hit === null;
}

/**
 * Checks ray against a player's head sphere and body cylinder/box hitbox.
 * Returns { dist, headshot } or null.
 */
export function raycastPlayerHitbox(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  px: number,
  py: number,
  pz: number,
  crouching: boolean,
  maxDist: number
): { dist: number; headshot: boolean } | null {
  const totalH = crouching ? 1.32 : PLAYER_HEIGHT;
  const headCenterY = py + (crouching ? 1.05 : PLAYER_EYE_HEIGHT - 0.04);

  // 1. Head sphere check (slightly generous competitive hitbox)
  const hr = PLAYER_HEAD_RADIUS * 1.15;
  const ocx = ox - px;
  const ocy = oy - headCenterY;
  const ocz = oz - pz;
  const bCoef = ocx * dx + ocy * dy + ocz * dz;
  const cCoef = ocx * ocx + ocy * ocy + ocz * ocz - hr * hr;
  const disc = bCoef * bCoef - cCoef;
  let headDist: number | null = null;
  if (disc >= 0) {
    const t = -bCoef - Math.sqrt(disc);
    if (t >= 0 && t <= maxDist) {
      headDist = t;
    }
  }

  // 2. Torso + legs box check
  const halfR = PLAYER_RADIUS * 1.05;
  const bodyDist = rayIntersectBox(
    ox, oy, oz, dx, dy, dz,
    px - halfR, py, pz - halfR,
    px + halfR, py + totalH - 0.34, pz + halfR,
    maxDist
  );

  if (headDist !== null && (bodyDist === null || headDist <= bodyDist + 0.15)) {
    return { dist: headDist, headshot: true };
  }
  if (bodyDist !== null) {
    return { dist: bodyDist, headshot: false };
  }
  return null;
}

/**
 * Resolves horizontal + vertical movement with automatic stair step-up against arena AABBs.
 */
export function resolvePlayerPhysics(
  arena: ArenaSpec,
  pos: Vec3,
  vel: Vec3,
  dt: number,
  radius = PLAYER_RADIUS,
  height = PLAYER_HEIGHT,
  stepHeight = 0.62,
  destroyedBlockIds?: Set<string>
): { grounded: boolean } {
  const blocks = arena.blocks;

  // Horizontal X
  let nextX = pos.x + vel.x * dt;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.collidable === false) continue;
    if (b.id && destroyedBlockIds?.has(b.id)) continue;
    const minX = b.x - b.w / 2 - radius;
    const maxX = b.x + b.w / 2 + radius;
    const minZ = b.z - b.d / 2 - radius;
    const maxZ = b.z + b.d / 2 + radius;
    const topY = b.y + b.h;

    if (pos.z > minZ && pos.z < maxZ && pos.y < topY - 0.04 && pos.y + height > b.y + 0.04) {
      if (nextX > minX && nextX < maxX) {
        // Allow step-up if block top is low enough
        if (topY - pos.y <= stepHeight && vel.y <= 0.5) {
          pos.y = topY;
          continue;
        }
        if (pos.x <= minX + 0.05) {
          nextX = minX;
          vel.x = 0;
        } else if (pos.x >= maxX - 0.05) {
          nextX = maxX;
          vel.x = 0;
        } else {
          // Push to nearest edge
          if (Math.abs(nextX - minX) < Math.abs(maxX - nextX)) {
            nextX = minX;
          } else {
            nextX = maxX;
          }
          vel.x = 0;
        }
      }
    }
  }
  pos.x = Math.max(-arena.halfW + radius, Math.min(arena.halfW - radius, nextX));

  // Horizontal Z
  let nextZ = pos.z + vel.z * dt;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.collidable === false) continue;
    if (b.id && destroyedBlockIds?.has(b.id)) continue;
    const minX = b.x - b.w / 2 - radius;
    const maxX = b.x + b.w / 2 + radius;
    const minZ = b.z - b.d / 2 - radius;
    const maxZ = b.z + b.d / 2 + radius;
    const topY = b.y + b.h;

    if (pos.x > minX && pos.x < maxX && pos.y < topY - 0.04 && pos.y + height > b.y + 0.04) {
      if (nextZ > minZ && nextZ < maxZ) {
        if (topY - pos.y <= stepHeight && vel.y <= 0.5) {
          pos.y = topY;
          continue;
        }
        if (pos.z <= minZ + 0.05) {
          nextZ = minZ;
          vel.z = 0;
        } else if (pos.z >= maxZ - 0.05) {
          nextZ = maxZ;
          vel.z = 0;
        } else {
          if (Math.abs(nextZ - minZ) < Math.abs(maxZ - nextZ)) {
            nextZ = minZ;
          } else {
            nextZ = maxZ;
          }
          vel.z = 0;
        }
      }
    }
  }
  pos.z = Math.max(-arena.halfD + radius, Math.min(arena.halfD - radius, nextZ));

  // Vertical Y
  let grounded = false;
  let nextY = pos.y + vel.y * dt;

  // Ground plane
  if (nextY <= 0) {
    nextY = 0;
    if (vel.y < 0) vel.y = 0;
    grounded = true;
  }

  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.collidable === false) continue;
    if (b.id && destroyedBlockIds?.has(b.id)) continue;
    const minX = b.x - b.w / 2 - radius * 0.85;
    const maxX = b.x + b.w / 2 + radius * 0.85;
    const minZ = b.z - b.d / 2 - radius * 0.85;
    const maxZ = b.z + b.d / 2 + radius * 0.85;
    const topY = b.y + b.h;

    if (pos.x > minX && pos.x < maxX && pos.z > minZ && pos.z < maxZ) {
      // Landing on top
      if (vel.y <= 0 && pos.y >= topY - 0.25 && nextY <= topY) {
        nextY = topY;
        vel.y = 0;
        grounded = true;
      } else if (vel.y > 0 && pos.y + height <= b.y + 0.2 && nextY + height >= b.y) {
        // Hitting ceiling
        nextY = b.y - height;
        vel.y = 0;
      }
    }
  }

  pos.y = nextY;
  return { grounded };
}

/**
 * Simple bouncing projectile physics for grenades, flash prisms, and satchels.
 */
export function stepProjectile(
  arena: ArenaSpec,
  pos: Vec3,
  vel: Vec3,
  dt: number,
  radius = 0.22,
  destroyedBlockIds?: Set<string>
): void {
  vel.y -= 22 * dt;
  const nx = pos.x + vel.x * dt;
  const ny = pos.y + vel.y * dt;
  const nz = pos.z + vel.z * dt;

  let hitX = false;
  let hitY = false;
  let hitZ = false;

  if (nx < -arena.halfW + radius || nx > arena.halfW - radius) hitX = true;
  if (nz < -arena.halfD + radius || nz > arena.halfD - radius) hitZ = true;
  if (ny < radius) {
    pos.y = radius;
    vel.y = Math.abs(vel.y) * 0.42;
    vel.x *= 0.72;
    vel.z *= 0.72;
    hitY = true;
  }

  for (let i = 0; i < arena.blocks.length; i++) {
    const b = arena.blocks[i];
    if (b.collidable === false) continue;
    if (b.id && destroyedBlockIds?.has(b.id)) continue;
    const minX = b.x - b.w / 2 - radius;
    const maxX = b.x + b.w / 2 + radius;
    const minY = b.y - radius;
    const maxY = b.y + b.h + radius;
    const minZ = b.z - b.d / 2 - radius;
    const maxZ = b.z + b.d / 2 + radius;

    if (nx > minX && nx < maxX && ny > minY && ny < maxY && nz > minZ && nz < maxZ) {
      if (pos.y >= maxY - 0.1 || pos.y <= minY + 0.1) hitY = true;
      else if (pos.x <= minX + 0.1 || pos.x >= maxX - 0.1) hitX = true;
      else hitZ = true;
      break;
    }
  }

  if (hitX) vel.x *= -0.55;
  else pos.x = nx;

  if (hitZ) vel.z *= -0.55;
  else pos.z = nz;

  if (hitY) {
    if (ny >= radius) {
      vel.y *= -0.45;
      vel.x *= 0.75;
      vel.z *= 0.75;
    }
  } else {
    pos.y = ny;
  }
}

export function getFloorHeightAt(
  arena: ArenaSpec,
  x: number,
  z: number,
  maxFootY = 2.0,
  radius = 0,
  destroyedBlockIds?: Set<string>
): number {
  let best = 0;
  for (let i = 0; i < arena.blocks.length; i++) {
    const b = arena.blocks[i];
    if (b.collidable === false) continue;
    if (b.id && destroyedBlockIds?.has(b.id)) continue;
    const hw = b.w / 2 + radius;
    const hd = b.d / 2 + radius;
    if (x >= b.x - hw && x <= b.x + hw && z >= b.z - hd && z <= b.z + hd) {
      const top = b.y + b.h;
      if (top <= maxFootY && top > best) {
        best = top;
      }
    }
  }
  return best;
}
