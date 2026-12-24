import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import { z } from 'zod';
import { getArenaById, pickMapVoteOptions } from './src/shared/maps.js';
import { raycastArena, raycastPlayerHitbox, stepProjectile } from './src/shared/physics.js';
import { calculateMatchRewards, sanitizeCallsign } from './src/shared/progression.js';
import type {
  ActiveProjectile,
  ArenaSpec,
  GameMode,
  KillFeedEvent,
  LobbySettings,
  LoadoutSelection,
  MatchPhase,
  NetPlayerState,
  RoomSnapshot,
  ServerMessage,
  SkinSelection,
  TeamId,
  WeaponSlot,
} from './src/shared/types.js';
import {
  computeWeaponDamage,
  DEFAULT_LOADOUT,
  DEFAULT_SKINS,
  getWeaponById,
  MAX_PLAYER_HP,
  PLAYER_EYE_HEIGHT,
  WEAPON_MAP,
} from './src/shared/weapons.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const TICK_MS = 50; // 20Hz authoritative tick
const RECONNECT_GRACE_MS = 45_000;

interface ConnectedClient {
  ws: WebSocket;
  playerId: string;
  callsign: string;
  loadout: LoadoutSelection;
  skins: SkinSelection;
  reconnectToken: string;
  roomCode: string | null;
  queueMode: Exclude<GameMode, 'practice' | 'custom'> | null;
  queuedAt: number;
  lastFireAt: Record<string, number>;
  lastMoveAt: number;
}

interface InternalPlayer extends NetPlayerState {
  lastFireAt: Record<string, number>;
  disconnectedAt: number | null;
  respawnAt: number | null;
  botTargetYaw?: number;
  botStrafeDir?: number;
  botStrafeTimer?: number;
  botFireTimer?: number;
}

interface ServerRoom {
  roomCode: string;
  mode: GameMode;
  isPrivate: boolean;
  hostId: string;
  phase: MatchPhase;
  phaseEndsAt: number;
  mapId: string;
  mapOptions: string[];
  mapVotes: Record<string, string>;
  settings: LobbySettings;
  players: Map<string, InternalPlayer>;
  roundNumber: number;
  scoreBlue: number;
  scoreRed: number;
  timeRemainingSec: number;
  suddenDeathRadius: number;
  winnerTeam: TeamId | 'draw' | null;
  winnerPlayerId: string | null;
  roundReason: string;
  killFeed: KillFeedEvent[];
  projectiles: ActiveProjectile[];
  lastTickAt: number;
  lastSnapshotAt: number;
  rewardsSent: boolean;
}

const LoadoutSchema = z.object({
  primary: z.string().max(40),
  secondary: z.string().max(40),
  melee: z.string().max(40),
  utility: z.string().max(40),
});

const SkinsSchema = z.object({
  primary: z.string().max(40),
  secondary: z.string().max(40),
  melee: z.string().max(40),
  utility: z.string().max(40),
});

const LobbySettingsSchema = z.object({
  roundsToWin: z.number().int().min(1).max(15).optional(),
  scoreLimit: z.number().int().min(5).max(50).optional(),
  roundTimeSec: z.number().int().min(30).max(180).optional(),
  allowSwaps: z.boolean().optional(),
  botFill: z.boolean().optional(),
  botDifficulty: z.enum(['rookie', 'skilled', 'veteran']).optional(),
  selectedMapId: z.string().max(40).nullable().optional(),
  bannedWeapons: z.array(z.string().max(40)).max(8).optional(),
});

const ClientMsgSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('auth:identify'),
    playerId: z.string().min(2).max(128),
    callsign: z.string().min(1).max(30),
    loadout: LoadoutSchema,
    skins: SkinsSchema,
    reconnectToken: z.string().max(128).optional(),
  }),
  z.object({
    type: z.literal('queue:join'),
    mode: z.enum(['1v1', '2v2', 'tdm', 'ffa']),
  }),
  z.object({ type: z.literal('queue:leave') }),
  z.object({
    type: z.literal('lobby:create'),
    mode: z.enum(['1v1', '2v2', 'practice', 'tdm', 'ffa', 'custom']),
    settings: LobbySettingsSchema.optional(),
  }),
  z.object({ type: z.literal('lobby:join'), roomCode: z.string().min(4).max(8) }),
  z.object({ type: z.literal('lobby:leave') }),
  z.object({ type: z.literal('lobby:ready'), ready: z.boolean() }),
  z.object({ type: z.literal('lobby:switchTeam'), team: z.enum(['blue', 'red', 'ffa']) }),
  z.object({ type: z.literal('lobby:updateSettings'), settings: LobbySettingsSchema }),
  z.object({ type: z.literal('lobby:voteMap'), mapId: z.string().min(1).max(40) }),
  z.object({ type: z.literal('lobby:start') }),
  z.object({ type: z.literal('lobby:loadout'), loadout: LoadoutSchema, skins: SkinsSchema }),
  z.object({
    type: z.literal('combat:move'),
    x: z.number().finite(),
    y: z.number().finite(),
    z: z.number().finite(),
    yaw: z.number().finite(),
    pitch: z.number().finite(),
    crouching: z.boolean(),
    sliding: z.boolean(),
    weaponId: z.string().max(40),
  }),
  z.object({
    type: z.literal('combat:fire'),
    origin: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]),
    dir: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]),
    slot: z.enum(['primary', 'secondary', 'melee', 'utility']),
    weaponId: z.string().max(40),
    ads: z.boolean(),
  }),
  z.object({
    type: z.literal('combat:melee'),
    origin: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]),
    dir: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]),
    weaponId: z.string().max(40),
  }),
  z.object({
    type: z.literal('combat:throw'),
    origin: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]),
    dir: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]),
    weaponId: z.string().max(40),
  }),
  z.object({ type: z.literal('combat:reload'), weaponId: z.string().max(40) }),
  z.object({ type: z.literal('match:rematch') }),
]);

const clientsByWs = new Map<WebSocket, ConnectedClient>();
const clientsByPlayerId = new Map<string, ConnectedClient>();
const tokenToPlayerId = new Map<string, string>();
const rooms = new Map<string, ServerRoom>();
const queues: Record<Exclude<GameMode, 'practice' | 'custom'>, string[]> = {
  '1v1': [],
  '2v2': [],
  tdm: [],
  ffa: [],
};

const QUEUE_REQUIRED: Record<Exclude<GameMode, 'practice' | 'custom'>, number> = {
  '1v1': 2,
  '2v2': 4,
  tdm: 4,
  ffa: 3,
};

function genRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  do {
    code = '';
    for (let i = 0; i < 6; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
  } while (rooms.has(code));
  return code;
}

function sendJson(ws: WebSocket | undefined, msg: ServerMessage): void {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function sendToPlayer(playerId: string, msg: ServerMessage): void {
  const c = clientsByPlayerId.get(playerId);
  if (c) sendJson(c.ws, msg);
}

function broadcastRoom(room: ServerRoom, msg: ServerMessage): void {
  for (const p of room.players.values()) {
    if (!p.isBot && p.connected) {
      sendToPlayer(p.id, msg);
    }
  }
}

function sanitizeLoadout(loadout: LoadoutSelection): LoadoutSelection {
  return {
    primary: WEAPON_MAP.get(loadout.primary)?.slot === 'primary' ? loadout.primary : DEFAULT_LOADOUT.primary,
    secondary: WEAPON_MAP.get(loadout.secondary)?.slot === 'secondary' ? loadout.secondary : DEFAULT_LOADOUT.secondary,
    melee: WEAPON_MAP.get(loadout.melee)?.slot === 'melee' ? loadout.melee : DEFAULT_LOADOUT.melee,
    utility: WEAPON_MAP.get(loadout.utility)?.slot === 'utility' ? loadout.utility : DEFAULT_LOADOUT.utility,
  };
}

function roomToSnapshot(room: ServerRoom): RoomSnapshot {
  const players: NetPlayerState[] = Array.from(room.players.values()).map((p) => ({
    id: p.id,
    callsign: p.callsign,
    team: p.team,
    x: Number(p.x.toFixed(3)),
    y: Number(p.y.toFixed(3)),
    z: Number(p.z.toFixed(3)),
    yaw: Number(p.yaw.toFixed(4)),
    pitch: Number(p.pitch.toFixed(4)),
    hp: p.hp,
    maxHp: p.maxHp,
    alive: p.alive,
    crouching: p.crouching,
    sliding: p.sliding,
    weaponId: p.weaponId,
    skinId: p.skinId,
    loadout: p.loadout,
    skins: p.skins,
    ready: p.ready,
    isBot: p.isBot,
    connected: p.connected,
    kills: p.kills,
    deaths: p.deaths,
    damage: p.damage,
    headshots: p.headshots,
  }));

  return {
    roomCode: room.roomCode,
    mode: room.mode,
    isPrivate: room.isPrivate,
    hostId: room.hostId,
    phase: room.phase,
    mapId: room.mapId,
    mapOptions: room.mapOptions,
    mapVotes: room.mapVotes,
    settings: room.settings,
    players,
    roundNumber: room.roundNumber,
    scoreBlue: room.scoreBlue,
    scoreRed: room.scoreRed,
    timeRemainingSec: Math.max(0, Number(room.timeRemainingSec.toFixed(1))),
    suddenDeathRadius: Number(room.suddenDeathRadius.toFixed(2)),
    winnerTeam: room.winnerTeam,
    winnerPlayerId: room.winnerPlayerId,
    roundReason: room.roundReason,
    bannedWeapons: room.settings.bannedWeapons,
    killFeed: room.killFeed.slice(-5),
    projectiles: room.projectiles,
    serverTime: Date.now(),
  };
}

function defaultSettingsForMode(mode: GameMode): LobbySettings {
  const isRespawn = mode === 'tdm' || mode === 'ffa';
  return {
    roundsToWin: 5, // RIVALS competitive standard
    scoreLimit: mode === 'tdm' ? 25 : 15,
    roundTimeSec: isRespawn ? 300 : 90,
    allowSwaps: true,
    botFill: false,
    botDifficulty: 'skilled',
    selectedMapId: null,
    bannedWeapons: [],
  };
}

function spawnPlayersForRound(room: ServerRoom): void {
  const arena = getArenaById(room.mapId);
  let blueIdx = 0;
  let redIdx = 0;
  let ffaIdx = 0;
  for (const p of room.players.values()) {
    let sp = arena.spawnsBlue[0];
    if (room.mode === 'ffa' || p.team === 'ffa') {
      sp = arena.spawnsFfa[ffaIdx % arena.spawnsFfa.length];
      ffaIdx++;
    } else if (p.team === 'blue') {
      sp = arena.spawnsBlue[blueIdx % arena.spawnsBlue.length];
      blueIdx++;
    } else {
      sp = arena.spawnsRed[redIdx % arena.spawnsRed.length];
      redIdx++;
    }
    p.x = sp.x;
    p.y = sp.y;
    p.z = sp.z;
    p.yaw = sp.yaw;
    p.pitch = 0;
    p.hp = MAX_PLAYER_HP;
    p.maxHp = MAX_PLAYER_HP;
    p.alive = true;
    p.crouching = false;
    p.sliding = false;
    p.respawnAt = null;
    p.weaponId = p.loadout.primary;
    p.skinId = p.skins.primary;
  }
}

function createRoom(mode: GameMode, hostClient: ConnectedClient, isPrivate: boolean, settingsOverride?: Partial<LobbySettings>): ServerRoom {
  const roomCode = genRoomCode();
  const mapOptions = pickMapVoteOptions(mode, 3);
  const settings: LobbySettings = {
    ...defaultSettingsForMode(mode),
    ...settingsOverride,
  };
  const initialMap = settings.selectedMapId ?? mapOptions[0] ?? 'container-yard';
  const arena = getArenaById(initialMap);

  const room: ServerRoom = {
    roomCode,
    mode,
    isPrivate,
    hostId: hostClient.playerId,
    phase: isPrivate ? 'lobby' : 'voting',
    phaseEndsAt: isPrivate ? 0 : Date.now() + 10_000,
    mapId: arena.id,
    mapOptions,
    mapVotes: {},
    settings,
    players: new Map(),
    roundNumber: 1,
    scoreBlue: 0,
    scoreRed: 0,
    timeRemainingSec: settings.roundTimeSec,
    suddenDeathRadius: arena.suddenDeathRadius,
    winnerTeam: null,
    winnerPlayerId: null,
    roundReason: '',
    killFeed: [],
    projectiles: [],
    lastTickAt: Date.now(),
    lastSnapshotAt: 0,
    rewardsSent: false,
  };

  rooms.set(roomCode, room);
  addClientToRoom(room, hostClient);
  return room;
}

function addClientToRoom(room: ServerRoom, client: ConnectedClient, forcedTeam?: TeamId): void {
  leaveQueue(client);
  if (client.roomCode && client.roomCode !== room.roomCode) {
    removePlayerFromRoom(client.playerId);
  }

  let team: TeamId = forcedTeam ?? 'blue';
  if (!forcedTeam) {
    if (room.mode === 'ffa') {
      team = 'ffa';
    } else {
      let blueCount = 0;
      let redCount = 0;
      for (const p of room.players.values()) {
        if (p.team === 'blue') blueCount++;
        if (p.team === 'red') redCount++;
      }
      team = blueCount <= redCount ? 'blue' : 'red';
    }
  }

  const arena = getArenaById(room.mapId);
  const sp = team === 'red' ? arena.spawnsRed[0] : arena.spawnsBlue[0];

  const player: InternalPlayer = {
    id: client.playerId,
    callsign: client.callsign,
    team,
    x: sp.x,
    y: sp.y,
    z: sp.z,
    yaw: sp.yaw,
    pitch: 0,
    hp: MAX_PLAYER_HP,
    maxHp: MAX_PLAYER_HP,
    alive: true,
    crouching: false,
    sliding: false,
    weaponId: client.loadout.primary,
    skinId: client.skins.primary,
    loadout: sanitizeLoadout(client.loadout),
    skins: { ...DEFAULT_SKINS, ...client.skins },
    ready: true,
    isBot: false,
    connected: true,
    kills: 0,
    deaths: 0,
    damage: 0,
    headshots: 0,
    lastFireAt: {},
    disconnectedAt: null,
    respawnAt: null,
  };

  room.players.set(client.playerId, player);
  client.roomCode = room.roomCode;
  broadcastRoom(room, { type: 'room:snapshot', room: roomToSnapshot(room) });
}

function removePlayerFromRoom(playerId: string): void {
  const client = clientsByPlayerId.get(playerId);
  if (!client || !client.roomCode) return;
  const room = rooms.get(client.roomCode);
  client.roomCode = null;
  if (!room) return;

  room.players.delete(playerId);
  delete room.mapVotes[playerId];

  const humans = Array.from(room.players.values()).filter((p) => !p.isBot && p.connected);
  if (humans.length === 0) {
    rooms.delete(room.roomCode);
    return;
  }

  if (room.hostId === playerId) {
    room.hostId = humans[0].id;
  }
  broadcastRoom(room, { type: 'room:snapshot', room: roomToSnapshot(room) });
}

function leaveQueue(client: ConnectedClient): void {
  if (!client.queueMode) return;
  const arr = queues[client.queueMode];
  const idx = arr.indexOf(client.playerId);
  if (idx >= 0) arr.splice(idx, 1);
  client.queueMode = null;
  sendJson(client.ws, {
    type: 'queue:status',
    mode: null,
    position: 0,
    needed: 0,
    elapsedSec: 0,
  });
}

function tryMatchmake(mode: Exclude<GameMode, 'practice' | 'custom'>): void {
  const q = queues[mode];
  const needed = QUEUE_REQUIRED[mode];
  // Clean stale disconnected ids
  for (let i = q.length - 1; i >= 0; i--) {
    const c = clientsByPlayerId.get(q[i]);
    if (!c || c.ws.readyState !== WebSocket.OPEN) {
      q.splice(i, 1);
    }
  }

  while (q.length >= needed) {
    const ids = q.splice(0, needed);
    const matched = ids
      .map((id) => clientsByPlayerId.get(id))
      .filter((c): c is ConnectedClient => Boolean(c));
    if (matched.length < needed) break;

    const room = createRoom(mode, matched[0], false);
    for (let i = 1; i < matched.length; i++) {
      const team: TeamId = mode === 'ffa' ? 'ffa' : i % 2 === 1 ? 'red' : 'blue';
      addClientToRoom(room, matched[i], team);
    }
    broadcastRoom(room, { type: 'room:snapshot', room: roomToSnapshot(room) });
  }
}

function fillBotsIfNeeded(room: ServerRoom): void {
  if (!room.settings.botFill) return;
  const desiredPerTeam = room.mode === '1v1' ? 1 : room.mode === '2v2' ? 2 : 2;
  if (room.mode === 'ffa') return;
  let blueCount = 0;
  let redCount = 0;
  for (const p of room.players.values()) {
    if (p.team === 'blue') blueCount++;
    if (p.team === 'red') redCount++;
  }
  const botNames = ['Unit-Vex', 'Unit-Koda', 'Unit-Nox', 'Unit-Pyre'];
  let bi = 0;
  while (blueCount < desiredPerTeam) {
    const id = `bot-b-${blueCount}-${Date.now()}`;
    room.players.set(id, makeBotPlayer(id, botNames[bi++ % botNames.length], 'blue'));
    blueCount++;
  }
  while (redCount < desiredPerTeam) {
    const id = `bot-r-${redCount}-${Date.now()}`;
    room.players.set(id, makeBotPlayer(id, botNames[bi++ % botNames.length], 'red'));
    redCount++;
  }
}

function makeBotPlayer(id: string, callsign: string, team: TeamId): InternalPlayer {
  return {
    id,
    callsign,
    team,
    x: 0,
    y: 0,
    z: team === 'blue' ? -18 : 18,
    yaw: team === 'blue' ? 0 : Math.PI,
    pitch: 0,
    hp: MAX_PLAYER_HP,
    maxHp: MAX_PLAYER_HP,
    alive: true,
    crouching: false,
    sliding: false,
    weaponId: 'vanguard-ar4',
    skinId: 'standard-slate',
    loadout: { ...DEFAULT_LOADOUT },
    skins: { ...DEFAULT_SKINS },
    ready: true,
    isBot: true,
    connected: true,
    kills: 0,
    deaths: 0,
    damage: 0,
    headshots: 0,
    lastFireAt: {},
    disconnectedAt: null,
    respawnAt: null,
    botStrafeDir: 1,
    botStrafeTimer: 1.5,
    botFireTimer: 0.6,
  };
}

function finalizeMapVote(room: ServerRoom): void {
  if (room.settings.selectedMapId) {
    room.mapId = getArenaById(room.settings.selectedMapId).id;
  } else {
    const counts: Record<string, number> = {};
    for (const id of room.mapOptions) counts[id] = 0;
    for (const v of Object.values(room.mapVotes)) {
      if (v in counts) counts[v]++;
    }
    let bestId = room.mapOptions[0] ?? 'container-yard';
    let bestVotes = -1;
    for (const [id, c] of Object.entries(counts)) {
      if (c > bestVotes) {
        bestVotes = c;
        bestId = id;
      }
    }
    room.mapId = bestId;
  }
  const arena = getArenaById(room.mapId);
  room.suddenDeathRadius = arena.suddenDeathRadius;
}

const WEAPON_PICK_DURATION_MS = 15000;

function startWeaponPick(room: ServerRoom): void {
  room.phase = 'weapon-pick';
  room.phaseEndsAt = Date.now() + WEAPON_PICK_DURATION_MS;
  room.timeRemainingSec = WEAPON_PICK_DURATION_MS / 1000;
  room.projectiles = [];
  room.roundReason = '';
  for (const p of room.players.values()) {
    p.ready = Boolean(p.isBot);
  }
  broadcastRoom(room, { type: 'room:snapshot', room: roomToSnapshot(room) });
}

function startCountdown(room: ServerRoom): void {
  room.phase = 'countdown';
  room.phaseEndsAt = Date.now() + 3000;
  room.projectiles = [];
  const arena = getArenaById(room.mapId);
  room.suddenDeathRadius = arena.suddenDeathRadius;
  room.timeRemainingSec = room.settings.roundTimeSec;
  room.roundReason = '';
  spawnPlayersForRound(room);
  broadcastRoom(room, { type: 'room:snapshot', room: roomToSnapshot(room) });
}

function applyDamage(
  room: ServerRoom,
  attacker: InternalPlayer,
  target: InternalPlayer,
  damage: number,
  headshot: boolean,
  weaponName: string,
  hitPoint: [number, number, number]
): void {
  if (!target.alive || (room.phase !== 'playing' && room.phase !== 'sudden-death')) return;
  if (room.mode !== 'ffa' && attacker.team === target.team && attacker.id !== target.id) return;

  const actualDmg = Math.min(target.hp, Math.max(1, Math.round(damage)));
  target.hp -= actualDmg;
  if (attacker.id !== target.id) {
    attacker.damage += actualDmg;
  }

  const fatal = target.hp <= 0;
  if (fatal) {
    target.hp = 0;
    target.alive = false;
    target.deaths += 1;
    if (attacker.id !== target.id) {
      attacker.kills += 1;
      if (headshot) attacker.headshots += 1;
    }

    const evt: KillFeedEvent = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      killerId: attacker.id,
      killerName: attacker.callsign,
      killerTeam: attacker.team,
      victimId: target.id,
      victimName: target.callsign,
      victimTeam: target.team,
      weaponName,
      headshot,
      timestamp: Date.now(),
    };
    room.killFeed.push(evt);
    if (room.killFeed.length > 8) room.killFeed.shift();
    broadcastRoom(room, { type: 'combat:kill', event: evt });

    // TDM / FFA scoring and respawn
    if (room.mode === 'tdm' || room.mode === 'ffa') {
      if (room.mode === 'tdm' && attacker.id !== target.id) {
        if (attacker.team === 'blue') room.scoreBlue++;
        else room.scoreRed++;
        if (room.scoreBlue >= room.settings.scoreLimit || room.scoreRed >= room.settings.scoreLimit) {
          finishMatch(room, room.scoreBlue >= room.scoreRed ? 'blue' : 'red', null, 'Score limit reached');
          return;
        }
      } else if (room.mode === 'ffa' && attacker.id !== target.id) {
        if (attacker.kills >= room.settings.scoreLimit) {
          finishMatch(room, 'ffa', attacker.id, `${attacker.callsign} hit the elimination limit`);
          return;
        }
      }
      target.respawnAt = Date.now() + 2600;
    } else {
      checkRoundWin(room);
    }
  }

  broadcastRoom(room, {
    type: 'combat:hit',
    shooterId: attacker.id,
    targetId: target.id,
    damage: actualDmg,
    headshot,
    remainingHp: target.hp,
    fatal,
    hitPoint,
  });
}

function checkRoundWin(room: ServerRoom): void {
  if (room.phase !== 'playing' && room.phase !== 'sudden-death') return;
  let blueAlive = 0;
  let redAlive = 0;
  for (const p of room.players.values()) {
    if (!p.alive) continue;
    if (p.team === 'blue') blueAlive++;
    else if (p.team === 'red') redAlive++;
  }

  if (blueAlive === 0 && redAlive === 0) {
    endRound(room, 'draw', 'Double elimination');
  } else if (redAlive === 0) {
    endRound(room, 'blue', 'All enemies eliminated');
  } else if (blueAlive === 0) {
    endRound(room, 'red', 'All enemies eliminated');
  }
}

function endRound(room: ServerRoom, winner: TeamId | 'draw', reason: string): void {
  if (winner === 'blue') room.scoreBlue++;
  if (winner === 'red') room.scoreRed++;
  room.winnerTeam = winner;
  room.roundReason = reason;
  room.phase = 'round-end';
  room.phaseEndsAt = Date.now() + 3400;

  if (room.scoreBlue >= room.settings.roundsToWin) {
    finishMatch(room, 'blue', null, `Blue reached ${room.settings.roundsToWin} round wins`);
    return;
  }
  if (room.scoreRed >= room.settings.roundsToWin) {
    finishMatch(room, 'red', null, `Red reached ${room.settings.roundsToWin} round wins`);
    return;
  }
  broadcastRoom(room, { type: 'room:snapshot', room: roomToSnapshot(room) });
}

function finishMatch(room: ServerRoom, winnerTeam: TeamId | 'draw', winnerPlayerId: string | null, reason: string): void {
  room.winnerTeam = winnerTeam;
  room.winnerPlayerId = winnerPlayerId;
  room.roundReason = reason;
  room.phase = 'match-end';
  room.phaseEndsAt = Date.now() + 60_000;

  if (!room.rewardsSent) {
    room.rewardsSent = true;
    for (const p of room.players.values()) {
      if (p.isBot || !p.connected) continue;
      let result: 'win' | 'loss' | 'draw' = 'draw';
      if (room.mode === 'ffa') {
        result = winnerPlayerId === p.id ? 'win' : 'loss';
      } else if (winnerTeam !== 'draw') {
        result = p.team === winnerTeam ? 'win' : 'loss';
      }
      const { xpEarned, keysEarned } = calculateMatchRewards(room.mode, result, p.kills, p.headshots, p.damage);
      const scoreFor = room.mode === 'ffa' ? p.kills : p.team === 'blue' ? room.scoreBlue : room.scoreRed;
      const scoreAgainst = room.mode === 'ffa' ? room.settings.scoreLimit : p.team === 'blue' ? room.scoreRed : room.scoreBlue;
      sendToPlayer(p.id, {
        type: 'match:reward',
        result,
        scoreFor,
        scoreAgainst,
        eliminations: p.kills,
        deaths: p.deaths,
        headshots: p.headshots,
        damage: p.damage,
        xpEarned,
        keysEarned,
        mapId: room.mapId,
        mode: room.mode,
      });
    }
  }

  broadcastRoom(room, { type: 'room:snapshot', room: roomToSnapshot(room) });
}

function detonateProjectile(room: ServerRoom, arena: ArenaSpec, proj: ActiveProjectile): void {
  const weapon = getWeaponById(proj.weaponId);
  const owner = room.players.get(proj.ownerId);
  const radius = weapon.blastRadius ?? 6.5;

  broadcastRoom(room, {
    type: 'combat:explosion',
    id: proj.id,
    weaponId: proj.weaponId,
    x: proj.x,
    y: proj.y,
    z: proj.z,
    radius,
    ownerId: proj.ownerId,
  });

  for (const target of room.players.values()) {
    if (!target.alive) continue;
    const dx = target.x - proj.x;
    const dy = target.y + 0.9 - proj.y;
    const dz = target.z - proj.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist > radius) continue;

    const falloff = 1 - dist / radius;
    const isSelf = target.id === proj.ownerId;
    const isEnemy = room.mode === 'ffa' || (owner && target.team !== owner.team);

    if (weapon.category === 'flash' && isEnemy) {
      sendToPlayer(target.id, { type: 'combat:blind', durationMs: Math.round((weapon.blindMs ?? 2000) * (0.45 + 0.55 * falloff)) });
    }

    if (weapon.category === 'satchel') {
      const inv = dist > 0.05 ? 1 / dist : 0;
      const boost = (weapon.selfBoost ?? 14) * (0.45 + 0.55 * falloff);
      if (isSelf || isEnemy) {
        sendToPlayer(target.id, {
          type: 'combat:impulse',
          vx: dx * inv * boost * 0.9,
          vy: Math.max(8, boost * 0.72),
          vz: dz * inv * boost * 0.9,
        });
      }
      if (isEnemy && owner && weapon.damage > 0) {
        applyDamage(room, owner, target, weapon.damage * (0.35 + 0.65 * falloff), false, weapon.name, [target.x, target.y + 1, target.z]);
      }
    } else if (isEnemy && owner && weapon.damage > 0) {
      applyDamage(room, owner, target, weapon.damage * (0.25 + 0.75 * falloff), false, weapon.name, [target.x, target.y + 1, target.z]);
    }
  }
  void arena;
}

function tickBots(room: ServerRoom, arena: ArenaSpec, dt: number): void {
  if (room.phase !== 'playing' && room.phase !== 'sudden-death') return;
  const diff = room.settings.botDifficulty;
  const moveSpeed = diff === 'veteran' ? 6.2 : diff === 'skilled' ? 4.8 : 3.6;
  const accuracySpread = diff === 'veteran' ? 0.05 : diff === 'skilled' ? 0.1 : 0.17;
  const fireInterval = diff === 'veteran' ? 0.24 : diff === 'skilled' ? 0.42 : 0.7;

  for (const bot of room.players.values()) {
    if (!bot.isBot || !bot.alive) continue;
    let target: InternalPlayer | null = null;
    let bestDist = Infinity;
    for (const p of room.players.values()) {
      if (!p.alive || p.team === bot.team) continue;
      const d = Math.hypot(p.x - bot.x, p.z - bot.z);
      if (d < bestDist) {
        bestDist = d;
        target = p;
      }
    }
    if (!target) continue;

    const dx = target.x - bot.x;
    const dz = target.z - bot.z;
    const dist = Math.hypot(dx, dz) || 1;
    bot.yaw = Math.atan2(-dx, -dz);

    bot.botStrafeTimer = (bot.botStrafeTimer ?? 1) - dt;
    if (bot.botStrafeTimer <= 0) {
      bot.botStrafeTimer = 0.8 + Math.random() * 1.4;
      bot.botStrafeDir = Math.random() > 0.5 ? 1 : -1;
    }

    const forward = dist > 10 ? 0.75 : dist < 5 ? -0.5 : 0;
    const strafe = (bot.botStrafeDir ?? 1) * 0.7;
    const nx = (dx / dist) * forward + (-dz / dist) * strafe;
    const nz = (dz / dist) * forward + (dx / dist) * strafe;
    const candX = Math.max(-arena.halfW + 1, Math.min(arena.halfW - 1, bot.x + nx * moveSpeed * dt));
    const candZ = Math.max(-arena.halfD + 1, Math.min(arena.halfD - 1, bot.z + nz * moveSpeed * dt));
    bot.x = candX;
    bot.z = candZ;

    bot.botFireTimer = (bot.botFireTimer ?? 0.5) - dt;
    if (bot.botFireTimer <= 0 && dist < 42) {
      const originY = bot.y + PLAYER_EYE_HEIGHT;
      const targetY = target.y + 1.25;
      const dirLen = Math.hypot(dx, targetY - originY, dz) || 1;
      const dirX = dx / dirLen;
      const dirY = (targetY - originY) / dirLen;
      const dirZ = dz / dirLen;
      const wallDist = raycastArena(arena, bot.x, originY, bot.z, dirX, dirY, dirZ, dist);
      if (wallDist === null) {
        bot.botFireTimer = fireInterval * (0.8 + Math.random() * 0.5);
        const sdx = dirX + (Math.random() - 0.5) * accuracySpread;
        const sdy = dirY + (Math.random() - 0.5) * accuracySpread;
        const sdz = dirZ + (Math.random() - 0.5) * accuracySpread;
        const sl = Math.hypot(sdx, sdy, sdz) || 1;
        const weapon = getWeaponById(bot.weaponId);
        const hit = raycastPlayerHitbox(
          bot.x, originY, bot.z,
          sdx / sl, sdy / sl, sdz / sl,
          target.x, target.y, target.z,
          target.crouching,
          weapon.range
        );
        const endPt: [number, number, number] = hit
          ? [bot.x + (sdx / sl) * hit.dist, originY + (sdy / sl) * hit.dist, bot.z + (sdz / sl) * hit.dist]
          : [bot.x + (sdx / sl) * Math.min(dist, 30), originY + (sdy / sl) * Math.min(dist, 30), bot.z + (sdz / sl) * Math.min(dist, 30)];

        broadcastRoom(room, {
          type: 'combat:shot',
          shooterId: bot.id,
          origin: [bot.x, originY, bot.z],
          endPoints: [endPt],
          weaponId: weapon.id,
        });
        if (hit) {
          applyDamage(room, bot, target, computeWeaponDamage(weapon, hit.dist, hit.headshot), hit.headshot, weapon.name, endPt);
        }
      } else {
        bot.botFireTimer = 0.2;
      }
    }
  }
}

function tickAllRooms(): void {
  const now = Date.now();

  // Broadcast live queue wait times
  for (const mode of ['1v1', '2v2', 'tdm', 'ffa'] as const) {
    const q = queues[mode];
    const needed = QUEUE_REQUIRED[mode];
    for (let i = 0; i < q.length; i++) {
      const c = clientsByPlayerId.get(q[i]);
      if (c) {
        sendJson(c.ws, {
          type: 'queue:status',
          mode,
          position: i + 1,
          needed,
          elapsedSec: Math.floor((now - c.queuedAt) / 1000),
        });
      }
    }
  }

  for (const room of rooms.values()) {
    const dt = Math.min(0.1, (now - room.lastTickAt) / 1000);
    room.lastTickAt = now;
    const arena = getArenaById(room.mapId);

    // Prune players past reconnect grace window
    for (const p of Array.from(room.players.values())) {
      if (!p.isBot && !p.connected && p.disconnectedAt && now - p.disconnectedAt > RECONNECT_GRACE_MS) {
        room.players.delete(p.id);
      }
    }

    if (room.phase === 'voting' && now >= room.phaseEndsAt) {
      finalizeMapVote(room);
      startWeaponPick(room);
    } else if (room.phase === 'weapon-pick') {
      room.timeRemainingSec = Math.max(0, (room.phaseEndsAt - now) / 1000);
      if (now >= room.phaseEndsAt) {
        startCountdown(room);
      }
    } else if (room.phase === 'countdown' && now >= room.phaseEndsAt) {
      room.phase = 'playing';
      room.timeRemainingSec = room.settings.roundTimeSec;
      broadcastRoom(room, { type: 'room:snapshot', room: roomToSnapshot(room) });
    } else if (room.phase === 'playing' || room.phase === 'sudden-death') {
      room.timeRemainingSec -= dt;

      // Respawn dead players in TDM / FFA
      if (room.mode === 'tdm' || room.mode === 'ffa') {
        for (const p of room.players.values()) {
          if (!p.alive && p.respawnAt && now >= p.respawnAt) {
            const list = room.mode === 'ffa' ? arena.spawnsFfa : p.team === 'blue' ? arena.spawnsBlue : arena.spawnsRed;
            const sp = list[Math.floor(Math.random() * list.length)];
            p.x = sp.x; p.y = sp.y; p.z = sp.z; p.yaw = sp.yaw; p.pitch = 0;
            p.hp = MAX_PLAYER_HP; p.alive = true; p.respawnAt = null;
          }
        }
      }

      // Sudden Death in duel modes when round timer hits 0
      if (room.timeRemainingSec <= 0) {
        if (room.mode === 'tdm' || room.mode === 'ffa') {
          finishMatch(room, room.scoreBlue >= room.scoreRed ? 'blue' : 'red', null, 'Match timer ended');
        } else if (room.phase === 'playing') {
          room.phase = 'sudden-death';
          room.timeRemainingSec = 15;
          room.roundReason = 'Sudden Death — zone shrinking';
          broadcastRoom(room, { type: 'room:snapshot', room: roomToSnapshot(room) });
        } else {
          // Sudden death ended: highest combined team HP wins
          let blueHp = 0;
          let redHp = 0;
          for (const p of room.players.values()) {
            if (!p.alive) continue;
            if (p.team === 'blue') blueHp += p.hp;
            if (p.team === 'red') redHp += p.hp;
          }
          if (blueHp > redHp) endRound(room, 'blue', `Sudden Death HP advantage (${blueHp} vs ${redHp})`);
          else if (redHp > blueHp) endRound(room, 'red', `Sudden Death HP advantage (${redHp} vs ${blueHp})`);
          else endRound(room, 'draw', 'Sudden Death tie');
        }
      }

      if (room.phase === 'sudden-death') {
        room.suddenDeathRadius = Math.max(4, (room.timeRemainingSec / 15) * arena.suddenDeathRadius);
        for (const p of room.players.values()) {
          if (!p.alive) continue;
          if (Math.hypot(p.x, p.z) > room.suddenDeathRadius) {
            p.hp -= Math.ceil(16 * dt);
            if (p.hp <= 0) {
              p.hp = 0; p.alive = false; p.deaths++;
              checkRoundWin(room);
            }
          }
        }
      }

      // Step projectiles
      for (let i = room.projectiles.length - 1; i >= 0; i--) {
        const proj = room.projectiles[i];
        const pos = { x: proj.x, y: proj.y, z: proj.z };
        const vel = { x: proj.vx, y: proj.vy, z: proj.vz };
        stepProjectile(arena, pos, vel, dt);
        proj.x = pos.x; proj.y = pos.y; proj.z = pos.z;
        proj.vx = vel.x; proj.vy = vel.y; proj.vz = vel.z;
        if (now >= proj.detonateAt) {
          room.projectiles.splice(i, 1);
          detonateProjectile(room, arena, proj);
        }
      }

      tickBots(room, arena, dt);
    } else if (room.phase === 'round-end' && now >= room.phaseEndsAt) {
      room.roundNumber++;
      startCountdown(room);
    }

    if (now - room.lastSnapshotAt >= TICK_MS) {
      room.lastSnapshotAt = now;
      broadcastRoom(room, { type: 'room:snapshot', room: roomToSnapshot(room) });
    }
  }
}

async function main() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/status', (_req, res) => {
    res.json({
      onlinePlayers: clientsByPlayerId.size,
      activeRooms: rooms.size,
      queues: {
        '1v1': queues['1v1'].length,
        '2v2': queues['2v2'].length,
        tdm: queues.tdm.length,
        ffa: queues.ffa.length,
      },
    });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    ws.on('message', (raw) => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(String(raw));
      } catch {
        sendJson(ws, { type: 'error', message: 'Invalid message format.' });
        return;
      }

      const result = ClientMsgSchema.safeParse(parsed);
      if (!result.success) {
        sendJson(ws, { type: 'error', message: 'Malformed request payload.' });
        return;
      }

      const msg = result.data;
      let client = clientsByWs.get(ws);

      if (msg.type === 'auth:identify') {
        const cleanName = sanitizeCallsign(msg.callsign);
        const cleanLoadout = sanitizeLoadout(msg.loadout);
        const cleanSkins: SkinSelection = { ...DEFAULT_SKINS, ...msg.skins };

        let activeRoomCode: string | undefined;
        let reconnectToken = crypto.randomBytes(18).toString('hex');
        if (msg.reconnectToken && tokenToPlayerId.get(msg.reconnectToken) === msg.playerId) {
          reconnectToken = msg.reconnectToken;
          // Restore player in active room if present
          for (const room of rooms.values()) {
            const p = room.players.get(msg.playerId);
            if (p) {
              p.connected = true;
              p.disconnectedAt = null;
              activeRoomCode = room.roomCode;
              break;
            }
          }
        }

        const existing = clientsByPlayerId.get(msg.playerId);
        if (existing && existing.ws !== ws) {
          clientsByWs.delete(existing.ws);
          existing.ws.close();
        }

        client = {
          ws,
          playerId: msg.playerId,
          callsign: cleanName,
          loadout: cleanLoadout,
          skins: cleanSkins,
          reconnectToken,
          roomCode: activeRoomCode ?? null,
          queueMode: null,
          queuedAt: 0,
          lastFireAt: {},
          lastMoveAt: 0,
        };
        clientsByWs.set(ws, client);
        clientsByPlayerId.set(msg.playerId, client);
        tokenToPlayerId.set(reconnectToken, msg.playerId);

        sendJson(ws, {
          type: 'auth:ok',
          playerId: client.playerId,
          reconnectToken,
          activeRoomCode,
        });

        if (activeRoomCode) {
          const room = rooms.get(activeRoomCode);
          if (room) sendJson(ws, { type: 'room:snapshot', room: roomToSnapshot(room) });
        }
        return;
      }

      if (!client) {
        sendJson(ws, { type: 'error', message: 'Identify before sending match actions.' });
        return;
      }

      switch (msg.type) {
        case 'queue:join': {
          removePlayerFromRoom(client.playerId);
          leaveQueue(client);
          client.queueMode = msg.mode;
          client.queuedAt = Date.now();
          queues[msg.mode].push(client.playerId);
          sendJson(ws, {
            type: 'queue:status',
            mode: msg.mode,
            position: queues[msg.mode].length,
            needed: QUEUE_REQUIRED[msg.mode],
            elapsedSec: 0,
          });
          tryMatchmake(msg.mode);
          break;
        }
        case 'queue:leave': {
          leaveQueue(client);
          break;
        }
        case 'lobby:create': {
          createRoom(msg.mode, client, true, msg.settings);
          break;
        }
        case 'lobby:join': {
          const code = msg.roomCode.toUpperCase().trim();
          const room = rooms.get(code);
          if (!room) {
            sendJson(ws, { type: 'error', message: `Lobby ${code} was not found.` });
            return;
          }
          if (room.players.size >= 8) {
            sendJson(ws, { type: 'error', message: 'That lobby is full.' });
            return;
          }
          addClientToRoom(room, client);
          break;
        }
        case 'lobby:leave': {
          removePlayerFromRoom(client.playerId);
          break;
        }
        case 'lobby:ready': {
          const room = client.roomCode ? rooms.get(client.roomCode) : undefined;
          const p = room?.players.get(client.playerId);
          if (room && p) {
            p.ready = msg.ready;
            if (room.phase === 'weapon-pick') {
              const humans = Array.from(room.players.values()).filter((pl) => !pl.isBot && pl.connected);
              if (humans.length > 0 && humans.every((h) => h.ready)) {
                startCountdown(room);
                break;
              }
            }
            broadcastRoom(room, { type: 'room:snapshot', room: roomToSnapshot(room) });
          }
          break;
        }
        case 'lobby:switchTeam': {
          const room = client.roomCode ? rooms.get(client.roomCode) : undefined;
          const p = room?.players.get(client.playerId);
          if (room && p && room.phase === 'lobby') {
            p.team = msg.team;
            broadcastRoom(room, { type: 'room:snapshot', room: roomToSnapshot(room) });
          }
          break;
        }
        case 'lobby:updateSettings': {
          const room = client.roomCode ? rooms.get(client.roomCode) : undefined;
          if (room && room.hostId === client.playerId && room.phase === 'lobby') {
            room.settings = { ...room.settings, ...msg.settings };
            if (msg.settings.selectedMapId) {
              room.mapId = getArenaById(msg.settings.selectedMapId).id;
            }
            broadcastRoom(room, { type: 'room:snapshot', room: roomToSnapshot(room) });
          }
          break;
        }
        case 'lobby:voteMap': {
          const room = client.roomCode ? rooms.get(client.roomCode) : undefined;
          if (room && room.phase === 'voting' && room.mapOptions.includes(msg.mapId)) {
            room.mapVotes[client.playerId] = msg.mapId;
            // Start early if all human players voted
            const humans = Array.from(room.players.values()).filter((p) => !p.isBot && p.connected);
            if (humans.every((h) => room.mapVotes[h.id])) {
              finalizeMapVote(room);
              startWeaponPick(room);
            } else {
              broadcastRoom(room, { type: 'room:snapshot', room: roomToSnapshot(room) });
            }
          }
          break;
        }
        case 'lobby:loadout': {
          client.loadout = sanitizeLoadout(msg.loadout);
          client.skins = { ...DEFAULT_SKINS, ...msg.skins };
          const room = client.roomCode ? rooms.get(client.roomCode) : undefined;
          const p = room?.players.get(client.playerId);
          if (room && p) {
            p.loadout = client.loadout;
            p.skins = client.skins;
            broadcastRoom(room, { type: 'room:snapshot', room: roomToSnapshot(room) });
          }
          break;
        }
        case 'lobby:start': {
          const room = client.roomCode ? rooms.get(client.roomCode) : undefined;
          if (!room || room.hostId !== client.playerId || room.phase !== 'lobby') return;
          fillBotsIfNeeded(room);
          if (room.settings.selectedMapId) {
            room.mapId = getArenaById(room.settings.selectedMapId).id;
            startWeaponPick(room);
          } else {
            room.phase = 'voting';
            room.phaseEndsAt = Date.now() + 9000;
            room.mapVotes = {};
            broadcastRoom(room, { type: 'room:snapshot', room: roomToSnapshot(room) });
          }
          break;
        }
        case 'combat:move': {
          const room = client.roomCode ? rooms.get(client.roomCode) : undefined;
          const p = room?.players.get(client.playerId);
          if (!room || !p || !p.alive) return;
          const arena = getArenaById(room.mapId);
          // Clamp within authoritative arena bounds
          p.x = Math.max(-arena.halfW + 0.35, Math.min(arena.halfW - 0.35, msg.x));
          p.y = Math.max(0, Math.min(18, msg.y));
          p.z = Math.max(-arena.halfD + 0.35, Math.min(arena.halfD - 0.35, msg.z));
          p.yaw = msg.yaw;
          p.pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, msg.pitch));
          p.crouching = msg.crouching;
          p.sliding = msg.sliding;
          if (WEAPON_MAP.has(msg.weaponId)) {
            p.weaponId = msg.weaponId;
            const slot = WEAPON_MAP.get(msg.weaponId)!.slot;
            p.skinId = p.skins[slot];
          }
          break;
        }
        case 'combat:fire': {
          const room = client.roomCode ? rooms.get(client.roomCode) : undefined;
          const shooter = room?.players.get(client.playerId);
          if (!room || !shooter || !shooter.alive) return;
          if (room.phase !== 'playing' && room.phase !== 'sudden-death') return;

          const weapon = getWeaponById(msg.weaponId);
          if (weapon.slot === 'melee' || weapon.slot === 'utility') return;
          if (room.settings.bannedWeapons.includes(weapon.id)) return;

          const now = Date.now();
          const last = shooter.lastFireAt[weapon.id] ?? 0;
          if (now - last < weapon.fireRateMs * 0.78) return; // fire-rate sanity check
          shooter.lastFireAt[weapon.id] = now;

          const arena = getArenaById(room.mapId);
          const ox = msg.origin[0];
          const oy = msg.origin[1];
          const oz = msg.origin[2];
          // Verify shooter origin is close to authoritative position
          if (Math.hypot(ox - shooter.x, oz - shooter.z) > 4.2) return;

          const len = Math.hypot(msg.dir[0], msg.dir[1], msg.dir[2]) || 1;
          const baseDx = msg.dir[0] / len;
          const baseDy = msg.dir[1] / len;
          const baseDz = msg.dir[2] / len;
          const spread = msg.ads ? weapon.spreadAds : weapon.spreadHip;

          if (weapon.explosiveProjectile) {
            const speed = weapon.category === 'rpg' ? 34 : weapon.category === 'exogun' ? 32 : weapon.category === 'flare' ? 28 : 24;
            room.projectiles.push({
              id: `p-${now}-${Math.random().toString(36).slice(2, 6)}`,
              ownerId: shooter.id,
              team: shooter.team,
              weaponId: weapon.id,
              x: ox + baseDx * 0.6,
              y: oy + baseDy * 0.4,
              z: oz + baseDz * 0.6,
              vx: baseDx * speed,
              vy: baseDy * speed + (weapon.category === 'grenade-launcher' ? 3.5 : 0.8),
              vz: baseDz * speed,
              detonateAt: now + (weapon.fuseMs ?? 900),
            });
            broadcastRoom(room, {
              type: 'combat:shot',
              shooterId: shooter.id,
              origin: [ox, oy, oz],
              endPoints: [[ox + baseDx * 12, oy + baseDy * 12, oz + baseDz * 12]],
              weaponId: weapon.id,
            });
            break;
          }

          const endPoints: [number, number, number][] = [];
          for (let pel = 0; pel < weapon.pellets; pel++) {
            const dx = baseDx + (Math.random() - 0.5) * spread * 2;
            const dy = baseDy + (Math.random() - 0.5) * spread * 2;
            const dz = baseDz + (Math.random() - 0.5) * spread * 2;
            const dl = Math.hypot(dx, dy, dz) || 1;
            const ndx = dx / dl;
            const ndy = dy / dl;
            const ndz = dz / dl;

            const wallHit = raycastArena(arena, ox, oy, oz, ndx, ndy, ndz, weapon.range);
            const maxDist = wallHit ?? weapon.range;

            let bestTarget: InternalPlayer | null = null;
            let bestDist = maxDist;
            let bestHead = false;

            for (const target of room.players.values()) {
              if (!target.alive || target.id === shooter.id) continue;
              if (room.mode !== 'ffa' && target.team === shooter.team) continue;
              const hit = raycastPlayerHitbox(
                ox, oy, oz, ndx, ndy, ndz,
                target.x, target.y, target.z, target.crouching, bestDist
              );
              if (hit && hit.dist < bestDist) {
                bestDist = hit.dist;
                bestTarget = target;
                bestHead = hit.headshot;
              }
            }

            const endPt: [number, number, number] = [ox + ndx * bestDist, oy + ndy * bestDist, oz + ndz * bestDist];
            endPoints.push(endPt);

            if (bestTarget) {
              const dmg = computeWeaponDamage(weapon, bestDist, bestHead);
              applyDamage(room, shooter, bestTarget, dmg, bestHead, weapon.name, endPt);
            }
          }

          broadcastRoom(room, {
            type: 'combat:shot',
            shooterId: shooter.id,
            origin: [ox, oy, oz],
            endPoints,
            weaponId: weapon.id,
          });
          break;
        }
        case 'combat:melee': {
          const room = client.roomCode ? rooms.get(client.roomCode) : undefined;
          const shooter = room?.players.get(client.playerId);
          if (!room || !shooter || !shooter.alive) return;
          if (room.phase !== 'playing' && room.phase !== 'sudden-death') return;

          const weapon = getWeaponById(msg.weaponId);
          if (weapon.slot !== 'melee') return;
          const now = Date.now();
          if (now - (shooter.lastFireAt[weapon.id] ?? 0) < weapon.fireRateMs * 0.78) return;
          shooter.lastFireAt[weapon.id] = now;

          const mRange = (weapon.meleeRange ?? 3.2) + 0.8;
          const dl = Math.hypot(msg.dir[0], msg.dir[1], msg.dir[2]) || 1;
          const ndx = msg.dir[0] / dl;
          const ndz = msg.dir[2] / dl;

          for (const target of room.players.values()) {
            if (!target.alive || target.id === shooter.id) continue;
            if (room.mode !== 'ffa' && target.team === shooter.team) continue;
            const tx = target.x - shooter.x;
            const tz = target.z - shooter.z;
            const d = Math.hypot(tx, tz);
            if (d <= mRange) {
              const dot = d > 0.01 ? (tx * ndx + tz * ndz) / d : 1;
              if (dot > 0.25) {
                applyDamage(room, shooter, target, weapon.damage, false, weapon.name, [target.x, target.y + 1.2, target.z]);
              }
            }
          }
          break;
        }
        case 'combat:throw': {
          const room = client.roomCode ? rooms.get(client.roomCode) : undefined;
          const shooter = room?.players.get(client.playerId);
          if (!room || !shooter || !shooter.alive) return;
          if (room.phase !== 'playing' && room.phase !== 'sudden-death') return;

          const weapon = getWeaponById(msg.weaponId);
          if (weapon.slot !== 'utility') return;
          const now = Date.now();
          if (now - (shooter.lastFireAt[weapon.id] ?? 0) < weapon.fireRateMs * 0.8) return;
          shooter.lastFireAt[weapon.id] = now;

          if (weapon.category === 'medkit') {
            shooter.hp = Math.min(MAX_PLAYER_HP, shooter.hp + (weapon.healAmount ?? 50));
            broadcastRoom(room, { type: 'room:snapshot', room: roomToSnapshot(room) });
            break;
          }
          if (weapon.category === 'war-horn') {
            break;
          }

          const dl = Math.hypot(msg.dir[0], msg.dir[1], msg.dir[2]) || 1;
          const speed = weapon.category === 'satchel' ? 14 : weapon.category === 'tripmine' ? 11 : 21;
          room.projectiles.push({
            id: `p-${now}-${Math.random().toString(36).slice(2, 6)}`,
            ownerId: shooter.id,
            team: shooter.team,
            weaponId: weapon.id,
            x: msg.origin[0],
            y: msg.origin[1],
            z: msg.origin[2],
            vx: (msg.dir[0] / dl) * speed,
            vy: (msg.dir[1] / dl) * speed + 4.2,
            vz: (msg.dir[2] / dl) * speed,
            detonateAt: now + (weapon.fuseMs ?? 1200),
          });
          break;
        }
        case 'combat:reload': {
          // Client-synced reload event hook (no state mutation required beyond keeping slot honest)
          break;
        }
        case 'match:rematch': {
          const room = client.roomCode ? rooms.get(client.roomCode) : undefined;
          if (!room || room.phase !== 'match-end') return;
          room.roundNumber = 1;
          room.scoreBlue = 0;
          room.scoreRed = 0;
          room.killFeed = [];
          room.winnerTeam = null;
          room.winnerPlayerId = null;
          room.rewardsSent = false;
          for (const p of room.players.values()) {
            p.kills = 0;
            p.deaths = 0;
            p.damage = 0;
            p.headshots = 0;
          }
          room.phase = 'voting';
          room.mapOptions = pickMapVoteOptions(room.mode, 3);
          room.mapVotes = {};
          room.phaseEndsAt = Date.now() + 9000;
          broadcastRoom(room, { type: 'room:snapshot', room: roomToSnapshot(room) });
          break;
        }
      }
    });

    ws.on('close', () => {
      const client = clientsByWs.get(ws);
      if (!client) return;
      clientsByWs.delete(ws);
      leaveQueue(client);
      if (client.roomCode) {
        const room = rooms.get(client.roomCode);
        const p = room?.players.get(client.playerId);
        if (room && p && room.phase !== 'lobby') {
          p.connected = false;
          p.disconnectedAt = Date.now();
          broadcastRoom(room, { type: 'room:snapshot', room: roomToSnapshot(room) });
        } else {
          removePlayerFromRoom(client.playerId);
        }
      }
    });
  });

  setInterval(tickAllRooms, TICK_MS);

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Blockfront server listening on http://localhost:${PORT}`);
  });
}

main().catch((err) => {
  console.error('Failed to start Blockfront server:', err);
  process.exit(1);
});
