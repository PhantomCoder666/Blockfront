import * as THREE from 'three';
import { formatPrestigeBadge, getRankInfo } from '../shared/ranked';
import type { HubInteractPrompt, LeaderboardEntry, PlayerProfile } from '../shared/types';
import { getSkinById, getWeaponById, MAX_PLAYER_HP } from '../shared/weapons';
import { buildCharacterRig, buildWeaponModel, type CharacterRig } from './models';
import type { MaterialLibrary } from './textures';

export interface HubDuelPad {
  id: string;
  x: number;
  z: number;
  radius: number;
  ring: THREE.Mesh;
  prompt: HubInteractPrompt;
}

export interface HubJumpPad {
  x: number;
  z: number;
  radius: number;
  boostY: number;
  boostForward: number;
  ring: THREE.Mesh;
}

export interface HubDummy {
  id: string;
  baseX: number;
  baseZ: number;
  x: number;
  y: number;
  z: number;
  strafeAmp: number;
  strafeSpeed: number;
  phase: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnAt: number;
  hitFlashAt: number;
  rig: CharacterRig;
}

export interface HubSceneHandle {
  group: THREE.Group;
  duelPads: HubDuelPad[];
  jumpPads: HubJumpPad[];
  dummies: HubDummy[];
  showcasePivots: THREE.Group[];
  leaderboardCanvas: HTMLCanvasElement;
  leaderboardTex: THREE.CanvasTexture;
  zonePrompts: { x: number; z: number; radius: number; prompt: HubInteractPrompt }[];
  dispose: () => void;
}

function makeSignTexture(
  title: string,
  subtitle: string,
  accentHex: string,
  width = 512,
  height = 176
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
  ctx.fillRect(0, 0, width, height);

  // Crisp accent top bar & outer border
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, width, 10);
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, width - 8, height - 8);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 58px sans-serif';
  ctx.fillText(title, width / 2, 86);

  ctx.fillStyle = accentHex;
  ctx.font = '700 28px sans-serif';
  ctx.fillText(subtitle, width / 2, 134);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function drawLeaderboardCanvas(
  canvas: HTMLCanvasElement,
  profile: PlayerProfile | null,
  leaders?: LeaderboardEntry[]
) {
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, w, h);

  // Gold top accent stripe
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, 0, w, 16);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 52px sans-serif';
  ctx.fillText('BLOCKFRONT RANKED & CAREER WALL', w / 2, 80);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 22px sans-serif';
  ctx.fillText('GLOBAL TOP STANDINGS & YOUR OPERATOR RECORD', w / 2, 116);

  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(48, 138, w - 96, 3);

  const p = profile;
  const mmr = p?.mmr ?? 1000;
  const rank = getRankInfo(mmr);
  const prestigeLabel = formatPrestigeBadge(p?.prestige ?? 0);
  const wins = p?.stats.wins ?? 0;
  const losses = p?.stats.losses ?? 0;
  const elims = p?.stats.eliminations ?? 0;
  const deaths = p?.stats.deaths ?? 0;
  const kd = deaths > 0 ? (elims / deaths).toFixed(2) : elims.toFixed(2);

  // Left Column: Operator Card + Stat Grid
  const leftX = 48;
  const leftW = leaders && leaders.length > 0 ? 450 : w - 96;

  ctx.fillStyle = '#1e293b';
  ctx.fillRect(leftX, 160, leftW, 106);
  ctx.fillStyle = rank.color;
  ctx.fillRect(leftX, 160, 8, 106);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 34px sans-serif';
  ctx.fillText(`${prestigeLabel ? `${prestigeLabel} ` : ''}${p?.callsign ?? 'Operator'}`, leftX + 24, 206);

  ctx.fillStyle = rank.color;
  ctx.font = '700 22px sans-serif';
  ctx.fillText(`${rank.label.toUpperCase()} (${mmr} MMR) · LVL ${p?.level ?? 1}`, leftX + 24, 244);

  const cards = [
    { label: 'WINS / LOSSES', value: `${wins}/${losses}`, color: '#22c55e' },
    { label: 'ELIMS', value: `${elims}`, color: '#f8fafc' },
    { label: 'K/D', value: kd, color: '#38bdf8' },
    { label: 'KEYS', value: `${p?.keys ?? 0}`, color: '#f59e0b' },
  ];

  if (leaders && leaders.length > 0) {
    const cW = (leftW - 14) / 2;
    const cH = 96;
    cards.forEach((c, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const cx = leftX + col * (cW + 14);
      const cy = 282 + row * (cH + 14);
      ctx.fillStyle = '#111827';
      ctx.fillRect(cx, cy, cW, cH);
      ctx.fillStyle = c.color;
      ctx.fillRect(cx, cy, cW, 5);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#94a3b8';
      ctx.font = '700 17px sans-serif';
      ctx.fillText(c.label, cx + cW / 2, cy + 34);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 36px monospace';
      ctx.fillText(c.value, cx + cW / 2, cy + 78);
    });

    // Right Column: Global Top 5 Leaderboard
    const rightX = leftX + leftW + 28;
    const rightW = w - 48 - rightX;
    ctx.fillStyle = '#111827';
    ctx.fillRect(rightX, 160, rightW, 330);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(rightX, 160, rightW, 6);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#38bdf8';
    ctx.font = '800 20px sans-serif';
    ctx.fillText('GLOBAL TOP 5 RANKED', rightX + 18, 198);

    leaders.slice(0, 5).forEach((entry, idx) => {
      const ry = 216 + idx * 52;
      ctx.fillStyle = idx % 2 === 0 ? 'rgba(30, 41, 59, 0.72)' : 'rgba(15, 23, 42, 0.72)';
      ctx.fillRect(rightX + 14, ry, rightW - 28, 44);
      const eRank = getRankInfo(entry.mmr);
      const pTag = formatPrestigeBadge(entry.prestige);
      ctx.textAlign = 'left';
      ctx.fillStyle = idx === 0 ? '#fbbf24' : '#cbd5e1';
      ctx.font = '800 20px monospace';
      ctx.fillText(`#${idx + 1}`, rightX + 24, ry + 29);

      ctx.fillStyle = '#ffffff';
      ctx.font = '700 20px sans-serif';
      const label = `${pTag ? `${pTag} ` : ''}${entry.callsign}`.slice(0, 16);
      ctx.fillText(label, rightX + 74, ry + 29);

      ctx.textAlign = 'right';
      ctx.fillStyle = eRank.color;
      ctx.font = '800 20px monospace';
      ctx.fillText(`${entry.mmr}`, rightX + rightW - 24, ry + 29);
    });
  } else {
    const cardW = (leftW - 3 * 22) / 4;
    cards.forEach((c, idx) => {
      const cx = leftX + idx * (cardW + 22);
      ctx.fillStyle = '#111827';
      ctx.fillRect(cx, 300, cardW, 146);
      ctx.fillStyle = c.color;
      ctx.fillRect(cx, 300, cardW, 6);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#94a3b8';
      ctx.font = '700 20px sans-serif';
      ctx.fillText(c.label, cx + cardW / 2, 344);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 46px monospace';
      ctx.fillText(c.value, cx + cardW / 2, 410);
    });
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#fbbf24';
  ctx.font = '700 24px sans-serif';
  ctx.fillText('PRESS [E] HERE TO VIEW LEADERBOARD, PRESTIGE & CHALLENGES', w / 2, 542);
}

/**
 * Builds all signature interactive props inside the 3D Blockfront Hub Lobby:
 * - Animated Duel Pads with holographic floating signs
 * - Shooting Range target dummies (static + strafing)
 * - Armory Gallery spinning weapon pedestals
 * - Dynamic Career Leaderboard Wall
 * - High-impulse Jump / Launch Pads for practicing slide-jump tech
 */
export function buildHubProps(matLib: MaterialLibrary, profile: PlayerProfile | null): HubSceneHandle {
  const group = new THREE.Group();
  const textures: THREE.Texture[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // --- Helper: Floating 3D Sign ---
  const addSign = (
    title: string,
    subtitle: string,
    accentHex: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    rotY = 0
  ) => {
    const tex = makeSignTexture(title, subtitle, accentHex);
    textures.push(tex);
    const mesh = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(w, h)),
      trackMat(new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }))
    );
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotY;
    group.add(mesh);
  };

  // Quadrant Header Banners
  addSign('DUELS PLAZA', 'STEP ON A PAD OR PRESS [E]', '#38bdf8', 0, 7.6, -25.6, 12.2, 3.0, 0);
  addSign('SHOOTING RANGE', 'TEST ALL 14 WEAPONS  ·  LIVE DUMMIES', '#f59e0b', 16.2, 4.9, 0, 8.6, 2.3, -Math.PI / 2);
  addSign('ARMORY GALLERY', 'LOADOUT  ·  WRAPS  ·  FINISHERS', '#a855f7', -29.8, 5.4, 0, 8.6, 2.3, Math.PI / 2);

  // --- 4 INTERACTIVE DUEL PADS (North Quadrant) ---
  const padSpecs: { x: number; z: number; title: string; sub: string; color: string; prompt: HubInteractPrompt }[] = [
    {
      x: -10.5,
      z: -20.5,
      title: '1v1 DUEL',
      sub: 'FT5 RANKED FORMAT',
      color: '#38bdf8',
      prompt: { id: 'pad-1v1', label: 'Queue 1v1 Duel', sublabel: 'First to 5 rounds · Live matchmaking', action: 'queue-1v1', accentHex: '#38bdf8' },
    },
    {
      x: -3.5,
      z: -20.5,
      title: '2v2 DUEL',
      sub: 'TEAM COMPETITIVE',
      color: '#2563eb',
      prompt: { id: 'pad-2v2', label: 'Queue 2v2 Team Duel', sublabel: 'Squad up · Shared scoreboard', action: 'queue-2v2', accentHex: '#60a5fa' },
    },
    {
      x: 3.5,
      z: -20.5,
      title: 'TDM / FFA',
      sub: 'LARGE ARENAS',
      color: '#ef4444',
      prompt: { id: 'pad-tdm', label: 'Queue Team Deathmatch', sublabel: 'Fast respawns · Big maps', action: 'queue-tdm', accentHex: '#f87171' },
    },
    {
      x: 10.5,
      z: -20.5,
      title: 'BOT ARENA',
      sub: 'INSTANT WARMUP',
      color: '#f59e0b',
      prompt: { id: 'pad-bot', label: 'Start Bot Practice', sublabel: 'Instant 1v1 / 2v2 vs AI', action: 'practice', accentHex: '#fbbf24' },
    },
  ];

  const duelPads: HubDuelPad[] = [];
  for (const ps of padSpecs) {
    const ringGeo = trackGeo(new THREE.RingGeometry(1.45, 2.05, 32));
    const ringMat = trackMat(
      new THREE.MeshBasicMaterial({ color: ps.color, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
    );
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(ps.x, 0.25, ps.z);
    group.add(ring);

    const core = new THREE.Mesh(
      trackGeo(new THREE.CircleGeometry(1.38, 32)),
      trackMat(new THREE.MeshBasicMaterial({ color: ps.color, transparent: true, opacity: 0.22 }))
    );
    core.rotation.x = -Math.PI / 2;
    core.position.set(ps.x, 0.24, ps.z);
    group.add(core);

    addSign(ps.title, ps.sub, ps.color, ps.x, 2.85, ps.z - 2.1, 4.1, 1.35, 0);
    duelPads.push({ id: ps.prompt.id, x: ps.x, z: ps.z, radius: 2.5, ring, prompt: ps.prompt });
  }

  // --- 2 JUMP / LAUNCH PADS (Slide-jump & Superjump Tech Practice!) ---
  const jumpPadPositions = [
    { x: -6.2, z: -2.0, color: '#f59e0b', boostY: 14.2, boostForward: 6.5 },
    { x: 6.2, z: -2.0, color: '#38bdf8', boostY: 14.2, boostForward: 6.5 },
  ];
  const jumpPads: HubJumpPad[] = [];
  for (const jp of jumpPadPositions) {
    const base = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(1.4, 1.55, 0.2, 24)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.7 }))
    );
    base.position.set(jp.x, 0.1, jp.z);
    group.add(base);

    const ring = new THREE.Mesh(
      trackGeo(new THREE.RingGeometry(0.65, 1.25, 24)),
      trackMat(new THREE.MeshBasicMaterial({ color: jp.color, side: THREE.DoubleSide, transparent: true, opacity: 0.92 }))
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(jp.x, 0.22, jp.z);
    group.add(ring);

    jumpPads.push({ x: jp.x, z: jp.z, radius: 1.55, boostY: jp.boostY, boostForward: jp.boostForward, ring });
  }

  // --- 5 SHOOTING RANGE DUMMIES (East Quadrant — static + strafing!) ---
  const dummyDefs = [
    { id: 'dummy-1', x: 22.5, z: -7.5, amp: 0, speed: 0 },
    { id: 'dummy-2', x: 25.5, z: -3.2, amp: 2.2, speed: 1.9 },
    { id: 'dummy-3', x: 28.5, z: 0.0, amp: 0, speed: 0 },
    { id: 'dummy-4', x: 25.5, z: 3.4, amp: 2.5, speed: 2.4 },
    { id: 'dummy-5', x: 22.5, z: 7.5, amp: 0, speed: 0 },
  ];
  const dummyWeapon = getWeaponById('p14-sidearm');
  const dummies: HubDummy[] = [];
  for (let i = 0; i < dummyDefs.length; i++) {
    const d = dummyDefs[i];
    const rig = buildCharacterRig('red', dummyWeapon, matLib);
    rig.root.position.set(d.x, 0, d.z);
    rig.root.rotation.y = Math.PI / 2; // Facing west toward firing line
    group.add(rig.root);

    dummies.push({
      id: d.id,
      baseX: d.x,
      baseZ: d.z,
      x: d.x,
      y: 0,
      z: d.z,
      strafeAmp: d.amp,
      strafeSpeed: d.speed,
      phase: i * 1.4,
      hp: MAX_PLAYER_HP,
      maxHp: MAX_PLAYER_HP,
      alive: true,
      respawnAt: 0,
      hitFlashAt: 0,
      rig,
    });
  }

  // --- ARMORY GALLERY SPINNING WEAPONS (West Quadrant) ---
  const showcaseIds = [
    { id: 'longshot-m7', skin: 'arctic-ops', z: -7.2 },
    { id: 'vanguard-ar4', skin: 'anodized-gold', z: -2.4 },
    { id: 'pulse-3', skin: 'carbon-weave', z: 2.4 },
    { id: 'ironhorn-44', skin: 'crimson-alloy', z: 7.2 },
  ];
  const showcasePivots: THREE.Group[] = [];
  for (const sc of showcaseIds) {
    const glow = new THREE.Mesh(
      trackGeo(new THREE.RingGeometry(0.75, 0.98, 28)),
      trackMat(new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide, transparent: true, opacity: 0.78 }))
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.set(-25.5, 1.56, sc.z);
    group.add(glow);

    const pivot = new THREE.Group();
    pivot.position.set(-25.5, 2.25, sc.z);
    const built = buildWeaponModel(getWeaponById(sc.id), getSkinById(sc.skin), matLib);
    built.group.scale.setScalar(sc.id === 'longshot-m7' ? 1.15 : 1.45);
    pivot.add(built.group);
    group.add(pivot);
    showcasePivots.push(pivot);
  }

  // --- SOUTH QUADRANT: LIVE LEADERBOARD / CAREER MONOLITH ---
  const leaderboardCanvas = document.createElement('canvas');
  leaderboardCanvas.width = 1024;
  leaderboardCanvas.height = 580;
  drawLeaderboardCanvas(leaderboardCanvas, profile);
  const leaderboardTex = new THREE.CanvasTexture(leaderboardCanvas);
  leaderboardTex.colorSpace = THREE.SRGBColorSpace;
  textures.push(leaderboardTex);

  const boardMesh = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(13.6, 6.8)),
    trackMat(new THREE.MeshBasicMaterial({ map: leaderboardTex, side: THREE.DoubleSide }))
  );
  boardMesh.position.set(0, 4.0, 23.82);
  boardMesh.rotation.y = Math.PI; // Faces north into plaza
  group.add(boardMesh);

  // Interactive zone prompts (non-duel pad stations)
  const zonePrompts: { x: number; z: number; radius: number; prompt: HubInteractPrompt }[] = [
    {
      x: 15.2,
      z: 0,
      radius: 4.5,
      prompt: { id: 'zone-range', label: 'Cycle Test Weapon', sublabel: 'Try all 14 guns & locked wraps on dummies', action: 'range-rack', accentHex: '#f59e0b' },
    },
    {
      x: -22.5,
      z: 0,
      radius: 5.5,
      prompt: { id: 'zone-armory', label: 'Open Armory & Loadout', sublabel: 'Equip weapons, wraps & finishers', action: 'armory', accentHex: '#a855f7' },
    },
    {
      x: 0,
      z: 20.5,
      radius: 5.0,
      prompt: { id: 'zone-career', label: 'Open Career & Challenges', sublabel: 'Check win streak & claim Block Keys', action: 'career', accentHex: '#38bdf8' },
    },
  ];

  return {
    group,
    duelPads,
    jumpPads,
    dummies,
    showcasePivots,
    leaderboardCanvas,
    leaderboardTex,
    zonePrompts,
    dispose() {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
