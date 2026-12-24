import type { ArenaBlock, ArenaSpec, BlockMaterialType, GameMode } from './types';

function makeBox(
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  mat: BlockMaterialType,
  collidable = true,
  label?: string
): ArenaBlock {
  return { x, y, z, w, h, d, mat, collidable, label };
}

function makeCrate(
  x: number,
  y: number,
  z: number,
  w = 1.8,
  h = 1.5,
  d = 1.8,
  maxHp = 95
): ArenaBlock {
  return { x, y, z, w, h, d, mat: 'wood', collidable: true, destructible: true, maxHp };
}

/**
 * Generates an axis-aligned stepped staircase so players smoothly step up to elevated platforms.
 */
function makeStairs(
  x: number,
  yBottom: number,
  z: number,
  width: number,
  totalHeight: number,
  totalRun: number,
  dir: '+x' | '-x' | '+z' | '-z',
  mat: BlockMaterialType,
  steps = 6
): ArenaBlock[] {
  const blocks: ArenaBlock[] = [];
  const stepH = totalHeight / steps;
  const stepRun = totalRun / steps;
  for (let i = 0; i < steps; i++) {
    const curH = stepH * (i + 1);
    const offset = -totalRun / 2 + stepRun * (i + 0.5);
    if (dir === '+x') {
      blocks.push(makeBox(x + offset, yBottom, z, stepRun + 0.04, curH, width, mat));
    } else if (dir === '-x') {
      blocks.push(makeBox(x - offset, yBottom, z, stepRun + 0.04, curH, width, mat));
    } else if (dir === '+z') {
      blocks.push(makeBox(x, yBottom, z + offset, width, curH, stepRun + 0.04, mat));
    } else {
      blocks.push(makeBox(x, yBottom, z - offset, width, curH, stepRun + 0.04, mat));
    }
  }
  return blocks;
}

function makePerimeterWalls(
  halfW: number,
  halfD: number,
  wallH: number,
  mat: BlockMaterialType,
  trimMat?: BlockMaterialType
): ArenaBlock[] {
  const t = 1.6;
  const out: ArenaBlock[] = [
    makeBox(0, 0, -halfD - t / 2, halfW * 2 + t * 2, wallH, t, mat),
    makeBox(0, 0, halfD + t / 2, halfW * 2 + t * 2, wallH, t, mat),
    makeBox(-halfW - t / 2, 0, 0, t, wallH, halfD * 2, mat),
    makeBox(halfW + t / 2, 0, 0, t, wallH, halfD * 2, mat),
  ];
  if (trimMat) {
    out.push(
      makeBox(0, wallH, -halfD - t / 2, halfW * 2 + t * 2, 0.4, t + 0.25, trimMat, false),
      makeBox(0, wallH, halfD + t / 2, halfW * 2 + t * 2, 0.4, t + 0.25, trimMat, false),
      makeBox(-halfW - t / 2, wallH, 0, t + 0.25, 0.4, halfD * 2, trimMat, false),
      makeBox(halfW + t / 2, wallH, 0, t + 0.25, 0.4, halfD * 2, trimMat, false)
    );
  }
  return out;
}

/**
 * 1. CONTAINER YARD — Compact Rooftop Shipping Container Arena (1v1 / 2v2 / Practice / Custom)
 */
const containerYard: ArenaSpec = {
  id: 'container-yard',
  name: 'Container Yard',
  sizeClass: 'compact',
  supportedModes: ['1v1', '2v2', 'ranked-1v1', 'ranked-2v2', 'gun-game', 'koth', 'practice', 'custom'],
  tagline: 'Stacked cargo rooftop with vertical bridges and fast crossfire.',
  skyTop: '#3b82f6',
  skyHorizon: '#dbeafe',
  fogColor: '#cbd5e1',
  fogNear: 38,
  fogFar: 130,
  sunColor: '#fff5e1',
  sunIntensity: 1.9,
  sunPos: [28, 42, 22],
  hemiSky: '#bae6fd',
  hemiGround: '#64748b',
  hemiIntensity: 0.9,
  groundColor: '#475569',
  groundMat: 'concrete',
  halfW: 22,
  halfD: 26,
  suddenDeathRadius: 24,
  accentHex: '#f59e0b',
  blocks: [
    // Low rooftop parapet perimeter
    ...makePerimeterWalls(22, 26, 4.2, 'concrete', 'trim-amber'),
    // Center elevated container bridge (high ground battle)
    makeBox(0, 0, 0, 8.2, 2.8, 3.6, 'container-amber'),
    makeBox(0, 2.8, 0, 8.4, 0.22, 3.8, 'steel'),
    // Cover lips on center top
    makeBox(-3.6, 3.02, 1.5, 1.2, 1.0, 0.45, 'metal-dark'),
    makeBox(3.6, 3.02, -1.5, 1.2, 1.0, 0.45, 'metal-dark'),
    // Stairs up to center container from both sides
    ...makeStairs(-6.6, 0, 0, 3.0, 2.8, 5.0, '+x', 'steel', 6),
    ...makeStairs(6.6, 0, 0, 3.0, 2.8, 5.0, '-x', 'steel', 6),

    // Blue-side (negative Z) container stacks & spawn cover
    makeBox(-9.5, 0, -11.5, 7.6, 2.8, 3.0, 'container-blue'),
    makeBox(-9.5, 2.8, -11.5, 3.4, 2.4, 3.0, 'container-amber'),
    makeBox(10.0, 0, -11.0, 3.2, 2.8, 7.4, 'container-red'),
    makeBox(0, 0, -17.0, 5.2, 1.5, 1.5, 'concrete'),
    makeBox(0, 0, -17.0, 5.4, 0.16, 1.7, 'trim-blue', false),
    // Crate clusters for jump-ups & headglitches
    makeBox(-14.5, 0, -5.5, 2.2, 1.35, 2.2, 'wood'),
    makeBox(-14.5, 0, -3.2, 1.8, 2.2, 1.8, 'wood'),
    makeBox(15.0, 0, -3.5, 2.2, 1.35, 2.2, 'wood'),

    // Red-side (positive Z) symmetrical mirror
    makeBox(9.5, 0, 11.5, 7.6, 2.8, 3.0, 'container-red'),
    makeBox(9.5, 2.8, 11.5, 3.4, 2.4, 3.0, 'container-amber'),
    makeBox(-10.0, 0, 11.0, 3.2, 2.8, 7.4, 'container-blue'),
    makeBox(0, 0, 17.0, 5.2, 1.5, 1.5, 'concrete'),
    makeBox(0, 0, 17.0, 5.4, 0.16, 1.7, 'trim-red', false),
    makeBox(14.5, 0, 5.5, 2.2, 1.35, 2.2, 'wood'),
    makeBox(14.5, 0, 3.2, 1.8, 2.2, 1.8, 'wood'),
    makeBox(-15.0, 0, 3.5, 2.2, 1.35, 2.2, 'wood'),

    // Flank concrete low barriers
    makeBox(-14.2, 0, -18.5, 4.0, 1.6, 1.2, 'concrete'),
    makeBox(14.2, 0, 18.5, 4.0, 1.6, 1.2, 'concrete'),
    makeBox(14.2, 0, -18.5, 3.0, 1.2, 1.2, 'steel'),
    makeBox(-14.2, 0, 18.5, 3.0, 1.2, 1.2, 'steel'),

    // Distant skyline accents outside arena (non-collidable)
    makeBox(-42, -6, -34, 14, 34, 14, 'metal-dark', false),
    makeBox(44, -6, -30, 16, 42, 16, 'concrete', false),
    makeBox(-38, -6, 36, 18, 28, 14, 'concrete', false),
    makeBox(42, -6, 38, 14, 38, 14, 'metal-dark', false),
    makeBox(0, -6, -54, 24, 48, 14, 'concrete', false),
    makeBox(0, -6, 56, 22, 44, 14, 'metal-dark', false),
  ],
  spawnsBlue: [
    { x: -3.5, y: 0, z: -21.5, yaw: 0 },
    { x: 3.5, y: 0, z: -21.5, yaw: 0 },
    { x: -12.0, y: 0, z: -22.5, yaw: 0.25 },
    { x: 12.0, y: 0, z: -22.5, yaw: -0.25 },
  ],
  spawnsRed: [
    { x: 3.5, y: 0, z: 21.5, yaw: Math.PI },
    { x: -3.5, y: 0, z: 21.5, yaw: Math.PI },
    { x: 12.0, y: 0, z: 22.5, yaw: Math.PI + 0.25 },
    { x: -12.0, y: 0, z: 22.5, yaw: Math.PI - 0.25 },
  ],
  spawnsFfa: [
    { x: -16, y: 0, z: -20, yaw: 0.7 },
    { x: 16, y: 0, z: -20, yaw: -0.7 },
    { x: -16, y: 0, z: 20, yaw: Math.PI - 0.7 },
    { x: 16, y: 0, z: 20, yaw: Math.PI + 0.7 },
  ],
};

/**
 * 2. SUNLIT COURTYARD — Classic Symmetrical Duel Arena
 */
const sunlitCourtyard: ArenaSpec = {
  id: 'sunlit-courtyard',
  name: 'Sunlit Courtyard',
  sizeClass: 'compact',
  supportedModes: ['1v1', '2v2', 'ranked-1v1', 'ranked-2v2', 'gun-game', 'koth', 'practice', 'custom'],
  tagline: 'Crisp stone plaza with central pedestal and twin side balconies.',
  skyTop: '#2563eb',
  skyHorizon: '#fef3c7',
  fogColor: '#e2e8f0',
  fogNear: 42,
  fogFar: 135,
  sunColor: '#fffbeb',
  sunIntensity: 2.0,
  sunPos: [-26, 40, 20],
  hemiSky: '#e0f2fe',
  hemiGround: '#d6d3d1',
  hemiIntensity: 0.95,
  groundColor: '#e5e7eb',
  groundMat: 'tile-white',
  halfW: 20,
  halfD: 24,
  suddenDeathRadius: 22,
  accentHex: '#2563eb',
  blocks: [
    ...makePerimeterWalls(20, 24, 5.4, 'sandstone', 'tile-white'),
    // Center fountain / monument cover
    makeBox(0, 0, 0, 5.8, 0.85, 5.8, 'tile-white'),
    makeBox(0, 0.85, 0, 2.2, 2.3, 2.2, 'sandstone'),
    makeBox(0, 3.15, 0, 2.9, 0.35, 2.9, 'trim-amber', false),

    // Twin elevated flank balconies
    makeBox(-16.0, 0, 0, 7.6, 2.6, 10.0, 'sandstone'),
    makeBox(-16.0, 2.6, 0, 7.8, 0.2, 10.2, 'tile-white'),
    makeBox(-12.3, 2.8, 0, 0.5, 1.05, 5.6, 'tile-white'),
    ...makeStairs(-16.0, 0, -7.8, 3.4, 2.6, 5.6, '+z', 'sandstone', 6),
    ...makeStairs(-16.0, 0, 7.8, 3.4, 2.6, 5.6, '-z', 'sandstone', 6),

    makeBox(16.0, 0, 0, 7.6, 2.6, 10.0, 'sandstone'),
    makeBox(16.0, 2.6, 0, 7.8, 0.2, 10.2, 'tile-white'),
    makeBox(12.3, 2.8, 0, 0.5, 1.05, 5.6, 'tile-white'),
    ...makeStairs(16.0, 0, -7.8, 3.4, 2.6, 5.6, '+z', 'sandstone', 6),
    ...makeStairs(16.0, 0, 7.8, 3.4, 2.6, 5.6, '-z', 'sandstone', 6),

    // Symmetrical colonnade pillars
    makeBox(-6.5, 0, -10.5, 1.6, 4.6, 1.6, 'tile-white'),
    makeBox(6.5, 0, -10.5, 1.6, 4.6, 1.6, 'tile-white'),
    makeBox(-6.5, 0, 10.5, 1.6, 4.6, 1.6, 'tile-white'),
    makeBox(6.5, 0, 10.5, 1.6, 4.6, 1.6, 'tile-white'),

    // Waist-high planter boxes for headglitch & cover
    makeBox(-4.8, 0, -15.5, 3.4, 1.35, 1.4, 'sandstone'),
    makeBox(4.8, 0, -15.5, 3.4, 1.35, 1.4, 'sandstone'),
    makeBox(-4.8, 0, -15.5, 3.1, 0.35, 1.1, 'grass', false),
    makeBox(4.8, 0, -15.5, 3.1, 0.35, 1.1, 'grass', false),
    makeBox(0, 0, -17.5, 3.0, 1.25, 1.2, 'trim-blue'),

    makeBox(-4.8, 0, 15.5, 3.4, 1.35, 1.4, 'sandstone'),
    makeBox(4.8, 0, 15.5, 3.4, 1.35, 1.4, 'sandstone'),
    makeBox(-4.8, 0, 15.5, 3.1, 0.35, 1.1, 'grass', false),
    makeBox(4.8, 0, 15.5, 3.1, 0.35, 1.1, 'grass', false),
    makeBox(0, 0, 17.5, 3.0, 1.25, 1.2, 'trim-red'),

    // Destructible flank crates
    makeCrate(-8.8, 0, -5.2, 1.8, 1.5, 1.8, 95),
    makeCrate(8.8, 0, 5.2, 1.8, 1.5, 1.8, 95),
    makeCrate(8.8, 0, -5.2, 1.6, 1.4, 1.6, 90),
    makeCrate(-8.8, 0, 5.2, 1.6, 1.4, 1.6, 90),

    // Overhead pergola beams (visual elegance)
    makeBox(0, 5.2, -10.5, 15.0, 0.5, 1.2, 'wood', false),
    makeBox(0, 5.2, 10.5, 15.0, 0.5, 1.2, 'wood', false),

    // Background cypress towers
    makeBox(-30, 0, -24, 9, 18, 9, 'sandstone', false),
    makeBox(30, 0, 24, 9, 16, 9, 'sandstone', false),
    makeBox(28, 0, -26, 10, 22, 10, 'tile-white', false),
    makeBox(-28, 0, 26, 10, 20, 10, 'tile-white', false),
  ],
  spawnsBlue: [
    { x: -3.2, y: 0, z: -20.5, yaw: 0 },
    { x: 3.2, y: 0, z: -20.5, yaw: 0 },
    { x: -11, y: 0, z: -21, yaw: 0.2 },
    { x: 11, y: 0, z: -21, yaw: -0.2 },
  ],
  spawnsRed: [
    { x: 3.2, y: 0, z: 20.5, yaw: Math.PI },
    { x: -3.2, y: 0, z: 20.5, yaw: Math.PI },
    { x: 11, y: 0, z: 21, yaw: Math.PI + 0.2 },
    { x: -11, y: 0, z: 21, yaw: Math.PI - 0.2 },
  ],
  spawnsFfa: [
    { x: -14, y: 0, z: -18, yaw: 0.7 },
    { x: 14, y: 0, z: -18, yaw: -0.7 },
    { x: -14, y: 0, z: 18, yaw: Math.PI - 0.7 },
    { x: 14, y: 0, z: 18, yaw: Math.PI + 0.7 },
  ],
};

/**
 * 3. METRO STATION — Tight Underground Concourse (SMG / Shotgun Lanes)
 */
const metroStation: ArenaSpec = {
  id: 'metro-station',
  name: 'Metro Station',
  sizeClass: 'compact',
  supportedModes: ['1v1', '2v2', 'ranked-1v1', 'ranked-2v2', 'gun-game', 'koth', 'practice', 'custom'],
  tagline: 'Clean tiled transit hall with train cars and rapid close-quarters fights.',
  skyTop: '#0f172a',
  skyHorizon: '#1e293b',
  fogColor: '#1e293b',
  fogNear: 26,
  fogFar: 78,
  sunColor: '#e0f2fe',
  sunIntensity: 1.5,
  sunPos: [10, 32, 14],
  hemiSky: '#93c5fd',
  hemiGround: '#334155',
  hemiIntensity: 1.1,
  groundColor: '#334155',
  groundMat: 'tile-dark',
  halfW: 19,
  halfD: 24,
  suddenDeathRadius: 21,
  accentHex: '#38bdf8',
  blocks: [
    ...makePerimeterWalls(19, 24, 6.8, 'tile-white', 'metal-dark'),
    // Skylight roof beams
    makeBox(-12, 6.8, 0, 14, 0.5, 48, 'metal-dark', false),
    makeBox(12, 6.8, 0, 14, 0.5, 48, 'metal-dark', false),

    // Central commuter train car divider
    makeBox(0, 0, 0, 3.6, 2.8, 12.0, 'steel'),
    makeBox(0, 2.8, 0, 3.8, 0.25, 12.2, 'trim-blue'),
    makeBox(0, 1.35, 0, 3.72, 0.65, 10.6, 'glass', false),
    // Ramp crates to hop onto train roof
    makeBox(0, 0, -7.2, 2.6, 1.3, 2.0, 'trim-amber'),
    makeBox(0, 0, 7.2, 2.6, 1.3, 2.0, 'trim-amber'),

    // Raised station platforms left & right
    makeBox(-12.5, 0, 0, 11.0, 0.9, 44.0, 'concrete'),
    makeBox(-7.1, 0, 0, 0.4, 0.92, 44.0, 'trim-amber', false),
    makeBox(12.5, 0, 0, 11.0, 0.9, 44.0, 'concrete'),
    makeBox(7.1, 0, 0, 0.4, 0.92, 44.0, 'trim-amber', false),

    // Station structural pillars
    makeBox(-10.5, 0.9, -11.0, 1.8, 6.0, 1.8, 'metal-dark'),
    makeBox(-10.5, 0.9, 0.0, 1.8, 6.0, 1.8, 'metal-dark'),
    makeBox(-10.5, 0.9, 11.0, 1.8, 6.0, 1.8, 'metal-dark'),
    makeBox(10.5, 0.9, -11.0, 1.8, 6.0, 1.8, 'metal-dark'),
    makeBox(10.5, 0.9, 0.0, 1.8, 6.0, 1.8, 'metal-dark'),
    makeBox(10.5, 0.9, 11.0, 1.8, 6.0, 1.8, 'metal-dark'),

    // Ticket kiosks & turnstile covers
    makeBox(-13.8, 0.9, -5.5, 3.0, 1.5, 1.6, 'container-blue'),
    makeBox(13.8, 0.9, 5.5, 3.0, 1.5, 1.6, 'container-red'),
    makeBox(-13.8, 0.9, 15.5, 3.6, 1.35, 1.4, 'steel'),
    makeBox(13.8, 0.9, -15.5, 3.6, 1.35, 1.4, 'steel'),

    // Destructible transit cargo crates
    makeCrate(-4.8, 0, -8.8, 1.8, 1.5, 1.8, 95),
    makeCrate(4.8, 0, 8.8, 1.8, 1.5, 1.8, 95),
    makeCrate(4.8, 0, -8.8, 1.8, 1.5, 1.8, 95),
    makeCrate(-4.8, 0, 8.8, 1.8, 1.5, 1.8, 95),

    // Spawn divider barriers
    makeBox(0, 0, -17.5, 5.4, 1.45, 1.2, 'metal-dark'),
    makeBox(0, 0, 17.5, 5.4, 1.45, 1.2, 'metal-dark'),
  ],
  spawnsBlue: [
    { x: -3.2, y: 0, z: -21.0, yaw: 0 },
    { x: 3.2, y: 0, z: -21.0, yaw: 0 },
    { x: -13.0, y: 1.0, z: -20.5, yaw: 0.2 },
    { x: 13.0, y: 1.0, z: -20.5, yaw: -0.2 },
  ],
  spawnsRed: [
    { x: 3.2, y: 0, z: 21.0, yaw: Math.PI },
    { x: -3.2, y: 0, z: 21.0, yaw: Math.PI },
    { x: 13.0, y: 1.0, z: 20.5, yaw: Math.PI + 0.2 },
    { x: -13.0, y: 1.0, z: 20.5, yaw: Math.PI - 0.2 },
  ],
  spawnsFfa: [
    { x: -14, y: 1.0, z: -18, yaw: 0.5 },
    { x: 14, y: 1.0, z: 18, yaw: Math.PI + 0.5 },
    { x: 14, y: 1.0, z: -18, yaw: -0.5 },
    { x: -14, y: 1.0, z: 18, yaw: Math.PI - 0.5 },
  ],
};

/**
 * 4. DESERT OUTPOST — Long Sniper Sightlines & Sandstone Towers
 */
const desertOutpost: ArenaSpec = {
  id: 'desert-outpost',
  name: 'Desert Outpost',
  sizeClass: 'compact',
  supportedModes: ['1v1', '2v2', 'ranked-1v1', 'ranked-2v2', 'gun-game', 'koth', 'practice', 'custom'],
  tagline: 'Sun-baked sandstone fort built for sniper duels and flanking arcs.',
  skyTop: '#0284c7',
  skyHorizon: '#fde68a',
  fogColor: '#fed7aa',
  fogNear: 46,
  fogFar: 145,
  sunColor: '#ffedd5',
  sunIntensity: 2.1,
  sunPos: [36, 44, -22],
  hemiSky: '#bae6fd',
  hemiGround: '#d97706',
  hemiIntensity: 0.9,
  groundColor: '#d6a972',
  groundMat: 'sandstone',
  halfW: 24,
  halfD: 28,
  suddenDeathRadius: 26,
  accentHex: '#d97706',
  blocks: [
    ...makePerimeterWalls(24, 28, 4.6, 'sandstone', 'wood'),
    // Twin sniper watchtowers (Blue & Red)
    makeBox(-16.5, 0, -18.0, 6.5, 3.8, 6.5, 'sandstone'),
    makeBox(-13.4, 3.8, -18.0, 0.5, 1.1, 4.8, 'wood'),
    ...makeStairs(-16.5, 0, -11.5, 2.8, 3.8, 6.6, '-z', 'wood', 8),

    makeBox(16.5, 0, 18.0, 6.5, 3.8, 6.5, 'sandstone'),
    makeBox(13.4, 3.8, 18.0, 0.5, 1.1, 4.8, 'wood'),
    ...makeStairs(16.5, 0, 11.5, 2.8, 3.8, 6.6, '+z', 'wood', 8),

    // Center canyon arch & low trench walls
    makeBox(0, 0, 0, 10.0, 1.6, 2.2, 'sandstone'),
    makeBox(-7.2, 0, 0, 2.8, 4.2, 2.8, 'sandstone'),
    makeBox(7.2, 0, 0, 2.8, 4.2, 2.8, 'sandstone'),
    makeBox(0, 4.2, 0, 17.2, 0.9, 2.6, 'wood', false),

    // Mid-lane supply crates & walls
    makeBox(-10.5, 0, -8.5, 4.2, 1.8, 1.4, 'sandstone'),
    makeBox(10.5, 0, 8.5, 4.2, 1.8, 1.4, 'sandstone'),
    makeBox(12.0, 0, -11.0, 5.2, 2.5, 2.4, 'sandstone'),
    makeBox(-12.0, 0, 11.0, 5.2, 2.5, 2.4, 'sandstone'),
    makeBox(3.8, 0, -14.5, 2.2, 1.45, 2.2, 'wood'),
    makeBox(-3.8, 0, 14.5, 2.2, 1.45, 2.2, 'wood'),

    // Spawn peek cover
    makeBox(-2.8, 0, -21.5, 3.6, 1.45, 1.4, 'trim-blue'),
    makeBox(2.8, 0, 21.5, 3.6, 1.45, 1.4, 'trim-red'),

    // Desert mesas outside perimeter
    makeBox(-46, 0, -34, 22, 14, 18, 'sandstone', false),
    makeBox(46, 0, 32, 24, 18, 20, 'sandstone', false),
    makeBox(42, 0, -40, 20, 12, 16, 'sandstone', false),
    makeBox(-42, 0, 40, 18, 16, 18, 'sandstone', false),
  ],
  spawnsBlue: [
    { x: -3.0, y: 0, z: -24.5, yaw: 0 },
    { x: 3.0, y: 0, z: -24.5, yaw: 0 },
    { x: -11, y: 0, z: -25.0, yaw: 0.2 },
    { x: 11, y: 0, z: -25.0, yaw: -0.2 },
  ],
  spawnsRed: [
    { x: 3.0, y: 0, z: 24.5, yaw: Math.PI },
    { x: -3.0, y: 0, z: 24.5, yaw: Math.PI },
    { x: 11, y: 0, z: 25.0, yaw: Math.PI + 0.2 },
    { x: -11, y: 0, z: 25.0, yaw: Math.PI - 0.2 },
  ],
  spawnsFfa: [
    { x: -18, y: 0, z: -23, yaw: 0.6 },
    { x: 18, y: 0, z: 23, yaw: Math.PI + 0.6 },
    { x: 18, y: 0, z: -23, yaw: -0.6 },
    { x: -18, y: 0, z: 23, yaw: Math.PI - 0.6 },
  ],
};

/**
 * 5. NEON WAREHOUSE — Multi-Level Industrial Catwalks
 */
const neonWarehouse: ArenaSpec = {
  id: 'neon-warehouse',
  name: 'Neon Warehouse',
  sizeClass: 'compact',
  supportedModes: ['1v1', '2v2', 'ranked-1v1', 'ranked-2v2', 'gun-game', 'koth', 'practice', 'custom'],
  tagline: 'Industrial hangar with upper steel catwalks and bold amber/cobalt lighting.',
  skyTop: '#0f172a',
  skyHorizon: '#334155',
  fogColor: '#1e293b',
  fogNear: 30,
  fogFar: 92,
  sunColor: '#fef3c7',
  sunIntensity: 1.65,
  sunPos: [20, 38, 18],
  hemiSky: '#60a5fa',
  hemiGround: '#1e293b',
  hemiIntensity: 1.0,
  groundColor: '#1f2937',
  groundMat: 'asphalt',
  halfW: 21,
  halfD: 25,
  suddenDeathRadius: 23,
  accentHex: '#f59e0b',
  blocks: [
    ...makePerimeterWalls(21, 25, 8.2, 'metal-dark', 'trim-amber'),
    // Elevated side steel catwalks running full arena length
    makeBox(-16.5, 3.2, 0, 5.2, 0.35, 36.0, 'steel'),
    makeBox(16.5, 3.2, 0, 5.2, 0.35, 36.0, 'steel'),
    // Support legs under catwalks
    makeBox(-18.2, 0, -14, 0.7, 3.2, 0.7, 'metal-dark'),
    makeBox(-18.2, 0, 0, 0.7, 3.2, 0.7, 'metal-dark'),
    makeBox(-18.2, 0, 14, 0.7, 3.2, 0.7, 'metal-dark'),
    makeBox(18.2, 0, -14, 0.7, 3.2, 0.7, 'metal-dark'),
    makeBox(18.2, 0, 0, 0.7, 3.2, 0.7, 'metal-dark'),
    makeBox(18.2, 0, 14, 0.7, 3.2, 0.7, 'metal-dark'),
    // Guardrail segments with shooting gaps
    makeBox(-13.95, 3.55, -8.5, 0.25, 0.95, 7.0, 'trim-blue'),
    makeBox(-13.95, 3.55, 8.5, 0.25, 0.95, 7.0, 'trim-red'),
    makeBox(13.95, 3.55, -8.5, 0.25, 0.95, 7.0, 'trim-blue'),
    makeBox(13.95, 3.55, 8.5, 0.25, 0.95, 7.0, 'trim-red'),
    // Catwalk stairs on all 4 corners
    ...makeStairs(-16.5, 0, -21.0, 3.2, 3.2, 6.2, '+z', 'steel', 7),
    ...makeStairs(-16.5, 0, 21.0, 3.2, 3.2, 6.2, '-z', 'steel', 7),
    ...makeStairs(16.5, 0, -21.0, 3.2, 3.2, 6.2, '+z', 'steel', 7),
    ...makeStairs(16.5, 0, 21.0, 3.2, 3.2, 6.2, '-z', 'steel', 7),

    // Cross bridge across center
    makeBox(0, 3.2, 0, 28.0, 0.35, 3.6, 'steel'),
    // Ground floor industrial machinery & pallets
    makeBox(-6.0, 0, -6.5, 3.4, 2.2, 3.4, 'container-blue'),
    makeBox(6.0, 0, 6.5, 3.4, 2.2, 3.4, 'container-red'),
    makeBox(6.5, 0, -8.0, 2.4, 1.4, 4.4, 'wood'),
    makeBox(-6.5, 0, 8.0, 2.4, 1.4, 4.4, 'wood'),
    makeBox(0, 0, -15.5, 4.6, 1.5, 1.4, 'trim-amber'),
    makeBox(0, 0, 15.5, 4.6, 1.5, 1.4, 'trim-amber'),
    // Low center cover under bridge
    makeBox(0, 0, 0, 2.2, 1.25, 2.2, 'trim-amber'),
  ],
  spawnsBlue: [
    { x: -3.5, y: 0, z: -21.0, yaw: 0 },
    { x: 3.5, y: 0, z: -21.0, yaw: 0 },
    { x: -10.0, y: 0, z: -21.5, yaw: 0.2 },
    { x: 10.0, y: 0, z: -21.5, yaw: -0.2 },
  ],
  spawnsRed: [
    { x: 3.5, y: 0, z: 21.0, yaw: Math.PI },
    { x: -3.5, y: 0, z: 21.0, yaw: Math.PI },
    { x: 10.0, y: 0, z: 21.5, yaw: Math.PI + 0.2 },
    { x: -10.0, y: 0, z: 21.5, yaw: Math.PI - 0.2 },
  ],
  spawnsFfa: [
    { x: -16.5, y: 3.6, z: -12, yaw: 0.4 },
    { x: 16.5, y: 3.6, z: 12, yaw: Math.PI + 0.4 },
    { x: -6, y: 0, z: -20, yaw: 0.2 },
    { x: 6, y: 0, z: 20, yaw: Math.PI + 0.2 },
  ],
};

/**
 * 6. DOCKSIDE DISTRICT — Large Harbor Map (TDM / FFA / Custom)
 */
const docksideDistrict: ArenaSpec = {
  id: 'dockside-district',
  name: 'Dockside District',
  sizeClass: 'large',
  supportedModes: ['tdm', 'ffa', 'gun-game', 'koth', 'custom', '2v2', 'ranked-2v2'],
  tagline: 'Sprawling cargo harbor with twin warehouses, crane deck, and shipping alleys.',
  skyTop: '#0369a1',
  skyHorizon: '#bae6fd',
  fogColor: '#cbd5e1',
  fogNear: 52,
  fogFar: 170,
  sunColor: '#fffbeb',
  sunIntensity: 1.95,
  sunPos: [45, 55, 32],
  hemiSky: '#bae6fd',
  hemiGround: '#475569',
  hemiIntensity: 0.9,
  groundColor: '#334155',
  groundMat: 'asphalt',
  halfW: 36,
  halfD: 42,
  suddenDeathRadius: 38,
  accentHex: '#0ea5e9',
  blocks: [
    ...makePerimeterWalls(36, 42, 5.2, 'concrete', 'trim-blue'),
    // West warehouse building + rooftop walkway
    makeBox(-22, 0, 0, 14, 4.2, 22, 'concrete'),
    makeBox(-14.6, 4.2, 0, 0.6, 1.0, 16, 'trim-amber'),
    ...makeStairs(-22, 0, -14.8, 3.6, 4.2, 7.6, '+z', 'steel', 8),
    ...makeStairs(-22, 0, 14.8, 3.6, 4.2, 7.6, '-z', 'steel', 8),

    // East container terminal maze
    makeBox(18, 0, -14, 10, 3.0, 3.2, 'container-blue'),
    makeBox(18, 3.0, -14, 5.2, 2.6, 3.2, 'container-amber'),
    makeBox(22, 0, -2, 3.2, 3.0, 12.0, 'container-red'),
    makeBox(17, 0, 14, 10, 3.0, 3.2, 'container-amber'),
    makeBox(14, 0, 6, 3.2, 3.0, 8.0, 'container-blue'),

    // Center harbor crane base & bridge
    makeBox(0, 0, 0, 7.2, 3.4, 7.2, 'steel'),
    makeBox(0, 3.4, 0, 7.6, 0.3, 7.6, 'trim-amber'),
    ...makeStairs(0, 0, -6.8, 3.2, 3.4, 6.4, '+z', 'steel', 7),
    ...makeStairs(0, 0, 6.8, 3.2, 3.4, 6.4, '-z', 'steel', 7),
    // Elevated crane gantry visual
    makeBox(0, 3.7, 0, 1.6, 12.0, 1.6, 'trim-amber', false),
    makeBox(6, 14.5, 0, 18.0, 1.2, 1.8, 'trim-amber', false),

    // Mid-alley cover blocks & vans
    makeBox(-7, 0, -18, 5.2, 2.2, 2.4, 'container-blue'),
    makeBox(7, 0, -24, 4.2, 1.6, 2.0, 'concrete'),
    makeBox(7, 0, 18, 5.2, 2.2, 2.4, 'container-red'),
    makeBox(-7, 0, 24, 4.2, 1.6, 2.0, 'concrete'),
    makeBox(-4, 0, -32, 8.0, 2.0, 1.6, 'concrete'),
    makeBox(4, 0, 32, 8.0, 2.0, 1.6, 'concrete'),
    makeBox(26, 0, -28, 6.0, 2.8, 3.0, 'wood'),
    makeBox(-26, 0, 28, 6.0, 2.8, 3.0, 'wood'),

    // Distant harbor cranes & buildings
    makeBox(-58, 0, -35, 18, 38, 18, 'metal-dark', false),
    makeBox(60, 0, 25, 20, 44, 18, 'concrete', false),
    makeBox(56, 0, -42, 16, 32, 16, 'metal-dark', false),
    makeBox(-56, 0, 42, 18, 30, 16, 'concrete', false),
  ],
  spawnsBlue: [
    { x: -12, y: 0, z: -36, yaw: 0 },
    { x: -4, y: 0, z: -37, yaw: 0 },
    { x: 6, y: 0, z: -36, yaw: 0 },
    { x: 16, y: 0, z: -35, yaw: -0.2 },
  ],
  spawnsRed: [
    { x: 12, y: 0, z: 36, yaw: Math.PI },
    { x: 4, y: 0, z: 37, yaw: Math.PI },
    { x: -6, y: 0, z: 36, yaw: Math.PI },
    { x: -16, y: 0, z: 35, yaw: Math.PI + 0.2 },
  ],
  spawnsFfa: [
    { x: -30, y: 0, z: -34, yaw: 0.6 },
    { x: 30, y: 0, z: -34, yaw: -0.6 },
    { x: -30, y: 0, z: 34, yaw: Math.PI - 0.6 },
    { x: 30, y: 0, z: 34, yaw: Math.PI + 0.6 },
    { x: -22, y: 4.3, z: 0, yaw: Math.PI / 2 },
    { x: 26, y: 0, z: 0, yaw: -Math.PI / 2 },
    { x: 0, y: 0, z: -28, yaw: 0 },
    { x: 0, y: 0, z: 28, yaw: Math.PI },
  ],
};

/**
 * 7. SUMMIT COMPOUND — Large Alpine Facility (TDM / FFA / Custom)
 */
const summitCompound: ArenaSpec = {
  id: 'summit-compound',
  name: 'Summit Compound',
  sizeClass: 'large',
  supportedModes: ['tdm', 'ffa', 'gun-game', 'koth', 'custom', '2v2', 'ranked-2v2'],
  tagline: 'High-altitude tactical base with central radar court and sniper ridges.',
  skyTop: '#1d4ed8',
  skyHorizon: '#e0f2fe',
  fogColor: '#dbeafe',
  fogNear: 54,
  fogFar: 175,
  sunColor: '#f8fafc',
  sunIntensity: 2.0,
  sunPos: [-40, 52, -26],
  hemiSky: '#dbeafe',
  hemiGround: '#64748b',
  hemiIntensity: 1.0,
  groundColor: '#cbd5e1',
  groundMat: 'tile-white',
  halfW: 34,
  halfD: 40,
  suddenDeathRadius: 36,
  accentHex: '#ef4444',
  blocks: [
    ...makePerimeterWalls(34, 40, 4.8, 'concrete', 'trim-red'),
    // Central radar dish tower platform
    makeBox(0, 0, 0, 12.0, 2.2, 12.0, 'concrete'),
    makeBox(0, 2.2, 0, 12.4, 0.25, 12.4, 'metal-dark'),
    makeBox(0, 2.45, 0, 3.0, 3.0, 3.0, 'steel'),
    makeBox(0, 5.45, 0, 5.8, 0.6, 5.8, 'trim-amber', false),
    ...makeStairs(-9.2, 0, 0, 3.6, 2.2, 6.4, '+x', 'steel', 6),
    ...makeStairs(9.2, 0, 0, 3.6, 2.2, 6.4, '-x', 'steel', 6),
    ...makeStairs(0, 0, -9.2, 3.6, 2.2, 6.4, '+z', 'steel', 6),
    ...makeStairs(0, 0, 9.2, 3.6, 2.2, 6.4, '-z', 'steel', 6),

    // North-west & South-east alpine bunker wings
    makeBox(-20, 0, -18, 12, 3.8, 8, 'concrete'),
    makeBox(-20, 3.8, -18, 12.4, 0.3, 8.4, 'trim-blue'),
    ...makeStairs(-11.2, 0, -18, 3.0, 3.8, 5.8, '-x', 'concrete', 7),

    makeBox(20, 0, 18, 12, 3.8, 8, 'concrete'),
    makeBox(20, 3.8, 18, 12.4, 0.3, 8.4, 'trim-red'),
    ...makeStairs(11.2, 0, 18, 3.0, 3.8, 5.8, '+x', 'concrete', 7),

    // Opposite flank fuel depot & pine crates
    makeBox(19, 0, -16, 4.0, 2.6, 10.0, 'container-blue'),
    makeBox(-19, 0, 16, 4.0, 2.6, 10.0, 'container-red'),
    makeBox(14, 0, 0, 3.0, 1.5, 6.0, 'concrete'),
    makeBox(-14, 0, 0, 3.0, 1.5, 6.0, 'concrete'),
    makeBox(0, 0, -28, 7.0, 1.6, 1.8, 'trim-blue'),
    makeBox(0, 0, 28, 7.0, 1.6, 1.8, 'trim-red'),
    makeBox(-24, 0, -4, 3.2, 2.4, 3.2, 'wood'),
    makeBox(24, 0, 4, 3.2, 2.4, 3.2, 'wood'),

    // Alpine peaks backdrop
    makeBox(-60, 0, -46, 30, 36, 26, 'tile-white', false),
    makeBox(60, 0, -48, 32, 42, 28, 'tile-white', false),
    makeBox(-64, 0, 42, 28, 32, 26, 'concrete', false),
    makeBox(62, 0, 46, 34, 46, 26, 'tile-white', false),
  ],
  spawnsBlue: [
    { x: -10, y: 0, z: -34, yaw: 0 },
    { x: -3, y: 0, z: -35, yaw: 0 },
    { x: 5, y: 0, z: -34, yaw: 0 },
    { x: 14, y: 0, z: -33, yaw: -0.2 },
  ],
  spawnsRed: [
    { x: 10, y: 0, z: 34, yaw: Math.PI },
    { x: 3, y: 0, z: 35, yaw: Math.PI },
    { x: -5, y: 0, z: 34, yaw: Math.PI },
    { x: -14, y: 0, z: 33, yaw: Math.PI + 0.2 },
  ],
  spawnsFfa: [
    { x: -28, y: 0, z: -32, yaw: 0.7 },
    { x: 28, y: 0, z: -32, yaw: -0.7 },
    { x: -28, y: 0, z: 32, yaw: Math.PI - 0.7 },
    { x: 28, y: 0, z: 32, yaw: Math.PI + 0.7 },
    { x: -20, y: 4.1, z: -18, yaw: 0.4 },
    { x: 20, y: 4.1, z: 18, yaw: Math.PI + 0.4 },
    { x: -24, y: 0, z: 0, yaw: Math.PI / 2 },
    { x: 24, y: 0, z: 0, yaw: -Math.PI / 2 },
  ],
};

/**
 * HUB LOBBY — Signature Blockfront Central Plaza (Walkable social/warmup/queue hub)
 * Four iconic quadrants:
 *  - North (-Z): Duels Plaza with 4 glowing Duel Pads (1v1, 2v2, TDM/FFA, Bot Practice)
 *  - East (+X): Shooting Range with live static & strafing target dummies + weapon test rack
 *  - West (-X): Armory Gallery with illuminated glass weapon display pedestals
 *  - South (+Z): Leaderboard Monolith & Career terminal overlooking the sunlit courtyard
 */
export const HUB_LOBBY_ARENA: ArenaSpec = {
  id: 'hub-lobby',
  name: 'Blockfront Hub',
  sizeClass: 'large',
  supportedModes: ['practice'],
  tagline: 'Modern glass plaza with duel pads, shooting range, armory gallery, and jump pads.',
  skyTop: '#2563eb',
  skyHorizon: '#e0f2fe',
  fogColor: '#dbeafe',
  fogNear: 52,
  fogFar: 170,
  sunColor: '#fffdf5',
  sunIntensity: 2.15,
  sunPos: [30, 48, 24],
  hemiSky: '#e0f2fe',
  hemiGround: '#cbd5e1',
  hemiIntensity: 1.1,
  groundColor: '#f1f5f9',
  groundMat: 'tile-white',
  halfW: 34,
  halfD: 32,
  suddenDeathRadius: 34,
  accentHex: '#38bdf8',
  blocks: [
    // Low sleek perimeter base + panoramic glass walls + white architectural columns
    ...makePerimeterWalls(34, 32, 1.5, 'tile-white', 'metal-dark'),
    makeBox(0, 1.5, -32.8, 69, 4.2, 0.35, 'glass', false),
    makeBox(0, 1.5, 32.8, 69, 4.2, 0.35, 'glass', false),
    makeBox(-34.8, 1.5, 0, 0.35, 4.2, 65, 'glass', false),
    makeBox(34.8, 1.5, 0, 0.35, 4.2, 65, 'glass', false),
    // Sleek dark steel upper roofline fascia
    makeBox(0, 5.7, -32.8, 70, 0.55, 0.9, 'metal-dark', false),
    makeBox(0, 5.7, 32.8, 70, 0.55, 0.9, 'metal-dark', false),
    makeBox(-34.8, 5.7, 0, 0.9, 0.55, 66, 'metal-dark', false),
    makeBox(34.8, 5.7, 0, 0.9, 0.55, 66, 'metal-dark', false),

    // Corner architectural white structural towers
    makeBox(-33.2, 0, -31.2, 3.2, 9.5, 3.2, 'tile-white'),
    makeBox(33.2, 0, -31.2, 3.2, 9.5, 3.2, 'tile-white'),
    makeBox(-33.2, 0, 31.2, 3.2, 9.5, 3.2, 'tile-white'),
    makeBox(33.2, 0, 31.2, 3.2, 9.5, 3.2, 'tile-white'),
    makeBox(-33.2, 9.5, -31.2, 3.4, 0.4, 3.4, 'trim-blue', false),
    makeBox(33.2, 9.5, -31.2, 3.4, 0.4, 3.4, 'trim-amber', false),
    makeBox(-33.2, 9.5, 31.2, 3.4, 0.4, 3.4, 'trim-amber', false),
    makeBox(33.2, 9.5, 31.2, 3.4, 0.4, 3.4, 'trim-red', false),

    // --- NORTH QUADRANT (-Z): DUELS PLAZA ---
    makeBox(0, 0, -21, 30, 0.14, 12, 'tile-dark', false),
    makeBox(0, 0.14, -27.2, 30, 0.25, 0.35, 'trim-blue', false),
    // Sleek overhead matchmaking arch gantry
    makeBox(-14.5, 0, -26.5, 1.4, 7.6, 1.4, 'metal-dark'),
    makeBox(14.5, 0, -26.5, 1.4, 7.6, 1.4, 'metal-dark'),
    makeBox(0, 7.4, -26.5, 30.8, 1.35, 1.6, 'metal-dark', false),
    makeBox(0, 8.75, -26.5, 31, 0.24, 1.8, 'trim-blue', false),
    // Individual Duel Pad bases (interactive rings drawn in engine)
    makeBox(-10.5, 0, -20.5, 4.6, 0.22, 4.6, 'metal-dark'),
    makeBox(-3.5, 0, -20.5, 4.6, 0.22, 4.6, 'metal-dark'),
    makeBox(3.5, 0, -20.5, 4.6, 0.22, 4.6, 'metal-dark'),
    makeBox(10.5, 0, -20.5, 4.6, 0.22, 4.6, 'metal-dark'),

    // --- CENTER COURTYARD: Elevated feature deck + slide-jump stairs ---
    makeBox(0, 0, -2, 10.5, 0.16, 10.5, 'tile-dark', false),
    makeBox(0, 0.16, -2, 8.2, 0.12, 8.2, 'tile-white', false),
    // Symmetrical angled jump-tech platforms
    makeBox(-9.5, 0, 5.5, 6.2, 2.2, 4.2, 'tile-white'),
    makeBox(-9.5, 2.2, 5.5, 6.4, 0.18, 4.4, 'trim-amber', false),
    ...makeStairs(-14.6, 0, 5.5, 3.6, 2.2, 4.2, '+x', 'tile-white', 5),
    makeBox(9.5, 0, 5.5, 6.2, 2.2, 4.2, 'tile-white'),
    makeBox(9.5, 2.2, 5.5, 6.4, 0.18, 4.4, 'trim-blue', false),
    ...makeStairs(14.6, 0, 5.5, 3.6, 2.2, 4.2, '-x', 'tile-white', 5),

    // --- EAST QUADRANT (+X): SHOOTING RANGE ---
    makeBox(22.5, 0, 0, 18, 0.12, 24, 'tile-dark', false),
    // Range firing lane barrier table + glass side wall
    makeBox(16.2, 0, 0, 1.0, 1.05, 16, 'tile-white'),
    makeBox(16.2, 1.05, 0, 1.15, 0.12, 16.2, 'trim-amber', false),
    // Range lane backstop wall (stops tracers cleanly)
    makeBox(32.5, 0, 0, 1.4, 6.4, 24, 'concrete'),
    makeBox(32.5, 6.4, 0, 1.6, 0.35, 24.4, 'trim-red', false),
    // Overhead range canopy beams
    makeBox(16.2, 0, -11.5, 1.2, 6.4, 1.2, 'tile-white'),
    makeBox(16.2, 0, 11.5, 1.2, 6.4, 1.2, 'tile-white'),
    makeBox(24.5, 6.2, -11.5, 17.5, 0.6, 1.2, 'metal-dark', false),
    makeBox(24.5, 6.2, 11.5, 17.5, 0.6, 1.2, 'metal-dark', false),
    // Glass safety side dividers
    makeBox(24.5, 0, -12, 16, 4.8, 0.3, 'glass', false),
    makeBox(24.5, 0, 12, 16, 4.8, 0.3, 'glass', false),

    // --- WEST QUADRANT (-X): ARMORY GALLERY ---
    makeBox(-24, 0, 0, 13, 0.28, 22, 'tile-dark', false),
    makeBox(-24, 0.28, 0, 12.6, 0.1, 21.6, 'tile-white', false),
    // Glass showcase backing wall
    makeBox(-31.2, 0, 0, 1.2, 6.8, 22, 'metal-dark'),
    makeBox(-30.5, 0.35, 0, 0.25, 6.0, 20.5, 'glass', false),
    makeBox(-31.2, 6.8, 0, 1.5, 0.35, 22.4, 'trim-amber', false),
    // Weapon showcase pedestals (3D spinning guns mounted in engine)
    makeBox(-25.5, 0.38, -7.2, 2.2, 1.15, 2.2, 'metal-dark'),
    makeBox(-25.5, 0.38, -2.4, 2.2, 1.15, 2.2, 'metal-dark'),
    makeBox(-25.5, 0.38, 2.4, 2.2, 1.15, 2.2, 'metal-dark'),
    makeBox(-25.5, 0.38, 7.2, 2.2, 1.15, 2.2, 'metal-dark'),

    // --- SOUTH QUADRANT (+Z): LEADERBOARD MONOLITH ---
    makeBox(0, 0, 23, 18, 0.24, 5.5, 'tile-dark', false),
    makeBox(0, 0.24, 24.5, 14.5, 7.4, 1.2, 'metal-dark'),
    makeBox(0, 7.64, 24.5, 14.8, 0.35, 1.4, 'trim-amber', false),
    // Flank planter accents
    makeBox(-12.5, 0, 21.5, 3.6, 1.1, 2.2, 'tile-white'),
    makeBox(-12.5, 1.1, 21.5, 3.1, 0.22, 1.7, 'grass', false),
    makeBox(12.5, 0, 21.5, 3.6, 1.1, 2.2, 'tile-white'),
    makeBox(12.5, 1.1, 21.5, 3.1, 0.22, 1.7, 'grass', false),

    // Distant sunlit city skyline towers outside the glass lobby
    makeBox(-58, -8, -48, 20, 46, 18, 'tile-white', false),
    makeBox(-30, -8, -62, 24, 38, 16, 'concrete', false),
    makeBox(26, -8, -60, 22, 54, 18, 'tile-white', false),
    makeBox(60, -8, -36, 18, 42, 22, 'concrete', false),
    makeBox(-60, -8, 38, 22, 34, 18, 'concrete', false),
    makeBox(58, -8, 42, 20, 48, 20, 'tile-white', false),
  ],
  spawnsBlue: [
    { x: 0, y: 0, z: 10.5, yaw: 0 },
  ],
  spawnsRed: [
    { x: 0, y: 0, z: -10.5, yaw: Math.PI },
  ],
  spawnsFfa: [
    { x: 0, y: 0, z: 10.5, yaw: 0 },
  ],
};

function finalizeArena(arena: ArenaSpec): ArenaSpec {
  const blocks = arena.blocks.map((b, i) => {
    const id = b.id ?? `${arena.id}:b${i}`;
    const isDestructibleCrate =
      b.destructible ??
      (b.collidable !== false &&
        b.mat === 'wood' &&
        Math.max(b.w, b.d) <= 6.2 &&
        b.h <= 3.0);
    return {
      ...b,
      id,
      destructible: isDestructibleCrate,
      maxHp: isDestructibleCrate
        ? b.maxHp ?? Math.round(75 + Math.min(90, b.w * b.h * b.d * 5))
        : b.maxHp,
    };
  });
  return { ...arena, blocks };
}

export const ARENAS: ArenaSpec[] = [
  containerYard,
  sunlitCourtyard,
  metroStation,
  desertOutpost,
  neonWarehouse,
  docksideDistrict,
  summitCompound,
].map(finalizeArena);

export const ARENA_MAP = new Map<string, ArenaSpec>(ARENAS.map((a) => [a.id, a]));

export function getArenaById(id: string): ArenaSpec {
  if (id === 'hub-lobby') return HUB_LOBBY_ARENA;
  return ARENA_MAP.get(id) ?? containerYard;
}

export function getArenasForMode(mode: GameMode): ArenaSpec[] {
  if (mode === 'custom') return ARENAS;
  return ARENAS.filter((a) => a.supportedModes.includes(mode));
}

export function pickMapVoteOptions(mode: GameMode, count = 3): string[] {
  const pool = [...getArenasForMode(mode)];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, Math.min(count, pool.length)).map((a) => a.id);
}

export function getKothHillsForArena(arenaId: string): { x: number; y: number; z: number; radius: number }[] {
  const arena = getArenaById(arenaId);
  const w = Math.max(8, arena.halfW * 0.42);
  const d = Math.max(8, arena.halfD * 0.36);
  const r = arena.sizeClass === 'large' ? 5.6 : 4.4;
  return [
    { x: 0, y: 0, z: 0, radius: r },
    { x: -w, y: 0, z: -d * 0.25, radius: r },
    { x: w, y: 0, z: d * 0.25, radius: r },
  ];
}
