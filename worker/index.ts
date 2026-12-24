import { DurableObject } from 'cloudflare:workers';
import { z } from 'zod';
import {
  DEFAULT_PERKS,
  getStreakCost,
  getWeaponAttachments,
  resolveWeaponWithAttachments,
} from '../src/shared/gunsmith';
import { getArenaById, getKothHillsForArena, pickMapVoteOptions } from '../src/shared/maps';
import { GUN_GAME_LADDER } from '../src/shared/mastery';
import {
  getFloorHeightAt,
  hasLineOfSight,
  raycastArena,
  raycastArenaDetailed,
  raycastPlayerHitbox,
  stepProjectile,
} from '../src/shared/physics';
import { calculateMatchRewards, sanitizeCallsign } from '../src/shared/progression';
import { computeRankedDelta } from '../src/shared/ranked';
import type {
  ActiveProjectile,
  ArenaBlock,
  ArenaSpec,
  GameMode,
  KillFeedEvent,
  KothHillState,
  LobbySettings,
  LoadoutSelection,
  MatchPhase,
  NetPlayerState,
  OrbitalStrikeState,
  PartyState,
  PerkId,
  PerkSelection,
  QueueMode,
  RoomSnapshot,
  ServerMessage,
  SkinSelection,
  StreakId,
  TeamId,
  TurretState,
  WeaponAttachmentSelection,
} from '../src/shared/types';
import {
  computeWeaponDamage,
  DEFAULT_LOADOUT,
  DEFAULT_SKINS,
  getWeaponById,
  MAX_PLAYER_HP,
  PLAYER_EYE_HEIGHT,
  WEAPON_MAP,
} from '../src/shared/weapons';

interface Env {
  BLOCKFRONT_SERVER: DurableObjectNamespace<BlockfrontServer>;
  ASSETS: Fetcher;
}

const TICK_MS = 50; // 20Hz authoritative tick
const RECONNECT_GRACE_MS = 45_000;
const WEAPON_PICK_DURATION_MS = 15_000;
const WS_OPEN = 1;

const QUEUE_MODES: QueueMode[] = ['1v1', '2v2', 'ranked-1v1', 'ranked-2v2', 'tdm', 'ffa', 'gun-game', 'koth'];

interface ConnectedClient {
  ws: WebSocket;
  playerId: string;
  callsign: string;
  loadout: LoadoutSelection;
  skins: SkinSelection;
  attachments: Record<string, WeaponAttachmentSelection>;
  perks: PerkSelection;
  mmr: number;
  prestige: number;
  reconnectToken: string;
  roomCode: string | null;
  partyCode: string | null;
  queueMode: QueueMode | null;
  queuedAt: number;
}

interface InternalParty {
  partyCode: string;
  leaderId: string;
  members: Map<string, { id: string; callsign: string; ready: boolean; mmr: number; prestige: number }>;
}

interface InternalPlayer extends NetPlayerState {
  lastFireAt: Record<string, number>;
  disconnectedAt: number | null;
  respawnAt: number | null;
  streakKills: number;
  unlockedStreaks: Set<StreakId>;
  botStrafeDir?: number;
  botStrafeTimer?: number;
  botFireTimer?: number;
}

interface InternalTurret extends TurretState {
  lastFireAt: number;
}

interface InternalOrbitalStrike extends OrbitalStrikeState {
  detonated: boolean;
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
  destroyedBlocks: Set<string>;
  blockHp: Map<string, number>;
  turrets: InternalTurret[];
  orbitalStrikes: InternalOrbitalStrike[];
  uavUntilBlue: number;
  uavUntilRed: number;
  uavUntilPlayers: Record<string, number>;
  kothHill: KothHillState | null;
  kothAccumBlue: number;
  kothAccumRed: number;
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

const AttachmentSelectionSchema = z.object({
  optic: z.string().max(32),
  muzzle: z.string().max(32),
  mag: z.string().max(32),
  underbarrel: z.string().max(32),
});

const AttachmentsMapSchema = z.record(z.string().max(40), AttachmentSelectionSchema).optional();

const PerksSchema = z
  .object({
    mobility: z.enum(['lightweight', 'ghost', 'overdrive-hook']),
    handling: z.enum(['sleight-of-hand', 'steady-aim', 'demolitionist']),
    survivor: z.enum(['quick-fix', 'flak-jacket', 'hardline']),
  })
  .optional();

const LobbySettingsSchema = z.object({
  roundsToWin: z.number().int().min(1).max(15).optional(),
  scoreLimit: z.number().int().min(5).max(100).optional(),
  roundTimeSec: z.number().int().min(30).max(300).optional(),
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
    attachments: AttachmentsMapSchema,
    perks: PerksSchema,
    mmr: z.number().finite().min(0).max(5000).optional(),
    prestige: z.number().int().min(0).max(20).optional(),
    reconnectToken: z.string().max(128).optional(),
  }),
  z.object({
    type: z.literal('queue:join'),
    mode: z.enum(['1v1', '2v2', 'ranked-1v1', 'ranked-2v2', 'tdm', 'ffa', 'gun-game', 'koth']),
  }),
  z.object({ type: z.literal('queue:leave') }),
  z.object({
    type: z.literal('lobby:create'),
    mode: z.enum(['1v1', '2v2', 'ranked-1v1', 'ranked-2v2', 'practice', 'tdm', 'ffa', 'gun-game', 'koth', 'custom']),
    settings: LobbySettingsSchema.optional(),
  }),
  z.object({ type: z.literal('lobby:join'), roomCode: z.string().min(4).max(8) }),
  z.object({ type: z.literal('lobby:leave') }),
  z.object({ type: z.literal('lobby:ready'), ready: z.boolean() }),
  z.object({ type: z.literal('lobby:switchTeam'), team: z.enum(['blue', 'red', 'ffa']) }),
  z.object({ type: z.literal('lobby:updateSettings'), settings: LobbySettingsSchema }),
  z.object({ type: z.literal('lobby:voteMap'), mapId: z.string().min(1).max(40) }),
  z.object({ type: z.literal('lobby:start') }),
  z.object({
    type: z.literal('lobby:loadout'),
    loadout: LoadoutSchema,
    skins: SkinsSchema,
    attachments: AttachmentsMapSchema,
    perks: PerksSchema,
  }),
  z.object({ type: z.literal('party:create') }),
  z.object({ type: z.literal('party:join'), partyCode: z.string().min(4).max(8) }),
  z.object({ type: z.literal('party:leave') }),
  z.object({ type: z.literal('party:ready'), ready: z.boolean() }),
  z.object({ type: z.literal('party:inviteFriend'), targetPlayerId: z.string().min(2).max(128) }),
  z.object({ type: z.literal('party:kick'), targetPlayerId: z.string().min(2).max(128) }),
  z.object({
    type: z.literal('party:queue'),
    mode: z.enum(['1v1', '2v2', 'ranked-1v1', 'ranked-2v2', 'tdm', 'ffa', 'gun-game', 'koth']),
  }),
  z.object({
    type: z.literal('party:createCustom'),
    mode: z.enum(['1v1', '2v2', 'ranked-1v1', 'ranked-2v2', 'practice', 'tdm', 'ffa', 'gun-game', 'koth', 'custom']),
  }),
  z.object({ type: z.literal('friends:checkOnline'), ids: z.array(z.string().max(128)).max(50) }),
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
  z.object({
    type: z.literal('combat:streak'),
    streak: z.enum(['uav', 'turret', 'orbital']),
    target: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]).optional(),
  }),
  z.object({ type: z.literal('match:rematch') }),
]);

const QUEUE_REQUIRED: Record<QueueMode, number> = {
  '1v1': 2,
  '2v2': 4,
  'ranked-1v1': 2,
  'ranked-2v2': 4,
  tdm: 4,
  ffa: 3,
  'gun-game': 3,
  koth: 4,
};

function randomHex(bytes = 16): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

function sanitizeLoadout(loadout: LoadoutSelection): LoadoutSelection {
  return {
    primary: WEAPON_MAP.get(loadout.primary)?.slot === 'primary' ? loadout.primary : DEFAULT_LOADOUT.primary,
    secondary: WEAPON_MAP.get(loadout.secondary)?.slot === 'secondary' ? loadout.secondary : DEFAULT_LOADOUT.secondary,
    melee: WEAPON_MAP.get(loadout.melee)?.slot === 'melee' ? loadout.melee : DEFAULT_LOADOUT.melee,
    utility: WEAPON_MAP.get(loadout.utility)?.slot === 'utility' ? loadout.utility : DEFAULT_LOADOUT.utility,
  };
}

function sanitizeAttachments(
  raw?: Record<string, WeaponAttachmentSelection>
): Record<string, WeaponAttachmentSelection> {
  if (!raw || typeof raw !== 'object') return {};
  const clean: Record<string, WeaponAttachmentSelection> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!WEAPON_MAP.has(k) || !v || typeof v !== 'object') continue;
    clean[k] = {
      optic: String(v.optic || 'iron').slice(0, 32),
      muzzle: String(v.muzzle || 'standard').slice(0, 32),
      mag: String(v.mag || 'standard').slice(0, 32),
      underbarrel: String(v.underbarrel || 'standard').slice(0, 32),
    };
  }
  return clean;
}

function sanitizePerks(raw?: PerkSelection): PerkSelection {
  return {
    mobility: (raw?.mobility ?? DEFAULT_PERKS.mobility) as PerkId,
    handling: (raw?.handling ?? DEFAULT_PERKS.handling) as PerkId,
    survivor: (raw?.survivor ?? DEFAULT_PERKS.survivor) as PerkId,
  };
}

function resetRoomCombatEntities(room: ServerRoom): void {
  room.destroyedBlocks.clear();
  room.blockHp.clear();
  const arena = getArenaById(room.mapId);
  for (const b of arena.blocks) {
    if (b.id && b.destructible) {
      room.blockHp.set(b.id, b.maxHp ?? 120);
    }
  }
  room.turrets = [];
  room.orbitalStrikes = [];
  room.uavUntilBlue = 0;
  room.uavUntilRed = 0;
  room.uavUntilPlayers = {};
}

function defaultSettingsForMode(mode: GameMode): LobbySettings {
  const isRespawn = mode === 'tdm' || mode === 'ffa' || mode === 'gun-game' || mode === 'koth';
  return {
    roundsToWin: 5,
    scoreLimit: mode === 'koth' ? 100 : mode === 'tdm' ? 25 : mode === 'gun-game' ? GUN_GAME_LADDER.length : 15,
    roundTimeSec: mode === 'koth' ? 240 : isRespawn ? 300 : 90,
    allowSwaps: mode !== 'gun-game',
    botFill: false,
    botDifficulty: 'skilled',
    selectedMapId: null,
    bannedWeapons: [],
  };
}

function createInitialKothHill(arenaId: string): KothHillState {
  const hills = getKothHillsForArena(arenaId);
  const first = hills[0];
  return {
    x: first.x,
    y: first.y,
    z: first.z,
    radius: first.radius,
    owner: 'neutral',
    contested: false,
    rotatesInSec: 45,
    index: 0,
  };
}

export class BlockfrontServer extends DurableObject<Env> {
  private clientsByWs = new Map<WebSocket, ConnectedClient>();
  private clientsByPlayerId = new Map<string, ConnectedClient>();
  private tokenToPlayerId = new Map<string, string>();
  private rooms = new Map<string, ServerRoom>();
  private parties = new Map<string, InternalParty>();
  private queues: Record<QueueMode, string[]> = {
    '1v1': [],
    '2v2': [],
    'ranked-1v1': [],
    'ranked-2v2': [],
    tdm: [],
    ffa: [],
    'gun-game': [],
    koth: [],
  };
  private tickTimer: ReturnType<typeof setInterval> | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
  }

  private ensureTickLoop(): void {
    const active = this.rooms.size > 0 || QUEUE_MODES.some((m) => this.queues[m].length > 0);
    if (active && this.tickTimer === null) {
      this.tickTimer = setInterval(() => this.tickAllRooms(), TICK_MS);
    } else if (!active && this.tickTimer !== null) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }

  private genCode(existing: { has(k: string): boolean }): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    do {
      code = '';
      for (let i = 0; i < 6; i++) {
        code += chars[Math.floor(Math.random() * chars.length)];
      }
    } while (existing.has(code));
    return code;
  }

  private sendJson(ws: WebSocket | undefined, msg: ServerMessage): void {
    if (!ws || ws.readyState !== WS_OPEN) return;
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // socket already closed
    }
  }

  private sendToPlayer(playerId: string, msg: ServerMessage): void {
    const c = this.clientsByPlayerId.get(playerId);
    if (c) this.sendJson(c.ws, msg);
  }

  private broadcastRoom(room: ServerRoom, msg: ServerMessage): void {
    for (const p of room.players.values()) {
      if (!p.isBot && p.connected) {
        this.sendToPlayer(p.id, msg);
      }
    }
  }

  private partyToState(party: InternalParty): PartyState {
    return {
      partyCode: party.partyCode,
      leaderId: party.leaderId,
      members: Array.from(party.members.values()),
    };
  }

  private broadcastParty(party: InternalParty): void {
    const snap = this.partyToState(party);
    for (const m of party.members.keys()) {
      this.sendToPlayer(m, { type: 'party:snapshot', party: snap });
    }
  }

  private removePlayerFromParty(playerId: string): void {
    const c = this.clientsByPlayerId.get(playerId);
    const code = c?.partyCode;
    if (c) c.partyCode = null;
    if (!code) return;
    const party = this.parties.get(code);
    if (!party) return;
    party.members.delete(playerId);
    this.sendToPlayer(playerId, { type: 'party:snapshot', party: null });
    if (party.members.size === 0) {
      this.parties.delete(code);
      return;
    }
    if (party.leaderId === playerId) {
      party.leaderId = Array.from(party.members.keys())[0];
    }
    this.broadcastParty(party);
  }

  private roomToSnapshot(room: ServerRoom): RoomSnapshot {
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
      attachments: p.attachments,
      perks: p.perks,
      ready: p.ready,
      isBot: p.isBot,
      connected: p.connected,
      kills: p.kills,
      deaths: p.deaths,
      damage: p.damage,
      headshots: p.headshots,
      gunTier: p.gunTier,
      mmr: p.mmr,
      prestige: p.prestige,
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
      kothHill: room.kothHill,
      destroyedBlocks: Array.from(room.destroyedBlocks),
      turrets: room.turrets.map((t) => ({
        id: t.id,
        ownerId: t.ownerId,
        team: t.team,
        x: t.x,
        y: t.y,
        z: t.z,
        yaw: Number(t.yaw.toFixed(4)),
        hp: t.hp,
        maxHp: t.maxHp,
        expiresAt: t.expiresAt,
      })),
      orbitalStrikes: room.orbitalStrikes.map((o) => ({
        id: o.id,
        ownerId: o.ownerId,
        team: o.team,
        x: o.x,
        y: o.y,
        z: o.z,
        impactAt: o.impactAt,
        expiresAt: o.expiresAt,
      })),
      uavUntilBlue: room.uavUntilBlue,
      uavUntilRed: room.uavUntilRed,
      uavUntilPlayers: room.uavUntilPlayers,
      serverTime: Date.now(),
    };
  }

  private spawnPlayersForRound(room: ServerRoom): void {
    const arena = getArenaById(room.mapId);
    let blueIdx = 0;
    let redIdx = 0;
    let ffaIdx = 0;
    for (const p of room.players.values()) {
      let sp = arena.spawnsBlue[0];
      if (room.mode === 'ffa' || room.mode === 'gun-game' || p.team === 'ffa') {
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
      if (room.mode === 'gun-game') {
        const tier = Math.max(0, Math.min(GUN_GAME_LADDER.length - 1, p.gunTier ?? 0));
        p.gunTier = tier;
        p.weaponId = GUN_GAME_LADDER[tier];
        const slot = WEAPON_MAP.get(p.weaponId)?.slot ?? 'primary';
        p.skinId = p.skins[slot];
      } else {
        p.weaponId = p.loadout.primary;
        p.skinId = p.skins.primary;
      }
    }
  }

  private createRoom(
    mode: GameMode,
    hostClient: ConnectedClient,
    isPrivate: boolean,
    settingsOverride?: Partial<LobbySettings>
  ): ServerRoom {
    const roomCode = this.genCode(this.rooms);
    const mapOptions = pickMapVoteOptions(mode, 3);
    const settings: LobbySettings = {
      ...defaultSettingsForMode(mode),
      ...settingsOverride,
    };
    if (mode.startsWith('ranked-')) {
      settings.botFill = false;
    }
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
      timeRemainingSec: isPrivate ? settings.roundTimeSec : 10,
      suddenDeathRadius: arena.suddenDeathRadius,
      winnerTeam: null,
      winnerPlayerId: null,
      roundReason: '',
      killFeed: [],
      projectiles: [],
      destroyedBlocks: new Set(),
      blockHp: new Map(),
      turrets: [],
      orbitalStrikes: [],
      uavUntilBlue: 0,
      uavUntilRed: 0,
      uavUntilPlayers: {},
      kothHill: mode === 'koth' ? createInitialKothHill(arena.id) : null,
      kothAccumBlue: 0,
      kothAccumRed: 0,
      lastTickAt: Date.now(),
      lastSnapshotAt: 0,
      rewardsSent: false,
    };
    resetRoomCombatEntities(room);

    this.rooms.set(roomCode, room);
    this.addClientToRoom(room, hostClient, (mode === '1v1' || mode === 'ranked-1v1') ? 'blue' : undefined);
    this.ensureTickLoop();
    return room;
  }

  private addClientToRoom(room: ServerRoom, client: ConnectedClient, forcedTeam?: TeamId): void {
    this.leaveQueue(client);
    if (client.roomCode && client.roomCode !== room.roomCode) {
      this.removePlayerFromRoom(client.playerId);
    }

    let team: TeamId = forcedTeam ?? 'blue';
    if (!forcedTeam) {
      if (room.mode === 'ffa' || room.mode === 'gun-game') {
        team = 'ffa';
      } else if (room.mode === '1v1' || room.mode === 'ranked-1v1') {
        let blueCount = 0;
        for (const p of room.players.values()) {
          if (p.team === 'blue') blueCount++;
        }
        team = blueCount === 0 ? 'blue' : 'red';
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
    const sp = team === 'ffa' ? arena.spawnsFfa[0] : team === 'red' ? arena.spawnsRed[0] : arena.spawnsBlue[0];
    const initWeapon = room.mode === 'gun-game' ? GUN_GAME_LADDER[0] : client.loadout.primary;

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
      weaponId: initWeapon,
      skinId: client.skins.primary,
      loadout: sanitizeLoadout(client.loadout),
      skins: { ...DEFAULT_SKINS, ...client.skins },
      attachments: client.attachments,
      perks: client.perks,
      ready: true,
      isBot: false,
      connected: true,
      kills: 0,
      deaths: 0,
      damage: 0,
      headshots: 0,
      gunTier: room.mode === 'gun-game' ? 0 : undefined,
      mmr: client.mmr,
      prestige: client.prestige,
      lastFireAt: {},
      disconnectedAt: null,
      respawnAt: null,
      streakKills: 0,
      unlockedStreaks: new Set(),
    };

    room.players.set(client.playerId, player);
    client.roomCode = room.roomCode;
    this.broadcastRoom(room, { type: 'room:snapshot', room: this.roomToSnapshot(room) });
  }

  private removePlayerFromRoom(playerId: string): void {
    const client = this.clientsByPlayerId.get(playerId);
    if (!client || !client.roomCode) return;
    const room = this.rooms.get(client.roomCode);
    client.roomCode = null;
    if (!room) return;

    room.players.delete(playerId);
    delete room.mapVotes[playerId];

    const humans = Array.from(room.players.values()).filter((p) => !p.isBot && p.connected);
    if (humans.length === 0) {
      this.rooms.delete(room.roomCode);
      this.ensureTickLoop();
      return;
    }

    if (room.hostId === playerId) {
      room.hostId = humans[0].id;
    }
    this.broadcastRoom(room, { type: 'room:snapshot', room: this.roomToSnapshot(room) });
  }

  private leaveQueue(client: ConnectedClient): void {
    if (!client.queueMode) return;
    const arr = this.queues[client.queueMode];
    const idx = arr.indexOf(client.playerId);
    if (idx >= 0) arr.splice(idx, 1);
    client.queueMode = null;
    this.sendJson(client.ws, {
      type: 'queue:status',
      mode: null,
      position: 0,
      needed: 0,
      elapsedSec: 0,
    });
    this.ensureTickLoop();
  }

  private tryMatchmake(mode: QueueMode): void {
    const q = this.queues[mode];
    const needed = QUEUE_REQUIRED[mode];
    for (let i = q.length - 1; i >= 0; i--) {
      const c = this.clientsByPlayerId.get(q[i]);
      if (!c || c.ws.readyState !== WS_OPEN) {
        q.splice(i, 1);
      }
    }

    if ((mode === 'ranked-1v1' || mode === 'ranked-2v2') && q.length >= needed) {
      q.sort((a, b) => (this.clientsByPlayerId.get(a)?.mmr ?? 1000) - (this.clientsByPlayerId.get(b)?.mmr ?? 1000));
    }

    while (q.length >= needed) {
      const ids = q.splice(0, needed);
      const matched = ids
        .map((id) => this.clientsByPlayerId.get(id))
        .filter((c): c is ConnectedClient => Boolean(c));
      if (matched.length < needed) break;

      if (mode === '1v1' || mode === 'ranked-1v1') {
        const room = this.createRoom(mode, matched[0], false);
        const p0 = room.players.get(matched[0].playerId);
        if (p0) p0.team = 'blue';
        this.addClientToRoom(room, matched[1], 'red');
        this.broadcastRoom(room, { type: 'room:snapshot', room: this.roomToSnapshot(room) });
      } else if (mode === '2v2' || mode === 'ranked-2v2') {
        const room = this.createRoom(mode, matched[0], false);
        const p0 = room.players.get(matched[0].playerId);
        if (p0) p0.team = 'blue';
        this.addClientToRoom(room, matched[1], 'red');
        if (matched[2]) this.addClientToRoom(room, matched[2], 'blue');
        if (matched[3]) this.addClientToRoom(room, matched[3], 'red');
        this.broadcastRoom(room, { type: 'room:snapshot', room: this.roomToSnapshot(room) });
      } else {
        const room = this.createRoom(mode, matched[0], false);
        for (let i = 1; i < matched.length; i++) {
          const team: TeamId = mode === 'ffa' || mode === 'gun-game' ? 'ffa' : i % 2 === 1 ? 'red' : 'blue';
          this.addClientToRoom(room, matched[i], team);
        }
        this.broadcastRoom(room, { type: 'room:snapshot', room: this.roomToSnapshot(room) });
      }
    }
  }

  private makeBotPlayer(id: string, callsign: string, team: TeamId): InternalPlayer {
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
      streakKills: 0,
      unlockedStreaks: new Set(),
      botStrafeDir: 1,
      botStrafeTimer: 1.5,
      botFireTimer: 0.6,
    };
  }

  private fillBotsIfNeeded(room: ServerRoom): void {
    // CRITICAL: Ranked modes never allow AI bot fill under any circumstance
    if (room.mode.startsWith('ranked-')) return;
    if (!room.settings.botFill) return;
    // If 1v1 already has 2 human players, never spawn bots
    if (room.mode === '1v1' && room.players.size >= 2) return;

    const botNames = ['Unit-Vex', 'Unit-Koda', 'Unit-Nox', 'Unit-Pyre'];
    let bi = 0;
    if (room.mode === 'ffa' || room.mode === 'gun-game') {
      while (room.players.size < 4) {
        const id = `bot-f-${room.players.size}-${Date.now()}`;
        room.players.set(id, this.makeBotPlayer(id, botNames[bi++ % botNames.length], 'ffa'));
      }
      return;
    }
    const desiredPerTeam = room.mode === '1v1' ? 1 : 2;
    let blueCount = 0;
    let redCount = 0;
    for (const p of room.players.values()) {
      if (p.team === 'blue') blueCount++;
      if (p.team === 'red') redCount++;
    }
    while (blueCount < desiredPerTeam) {
      const id = `bot-b-${blueCount}-${Date.now()}`;
      room.players.set(id, this.makeBotPlayer(id, botNames[bi++ % botNames.length], 'blue'));
      blueCount++;
    }
    while (redCount < desiredPerTeam) {
      const id = `bot-r-${redCount}-${Date.now()}`;
      room.players.set(id, this.makeBotPlayer(id, botNames[bi++ % botNames.length], 'red'));
      redCount++;
    }
  }

  private finalizeMapVote(room: ServerRoom): void {
    if (room.settings.selectedMapId) {
      room.mapId = getArenaById(room.settings.selectedMapId).id;
    } else {
      const counts: Record<string, number> = {};
      for (const id of room.mapOptions) counts[id] = 0;
      for (const v of Object.values(room.mapVotes)) {
        if (v in counts) counts[v]++;
      }
      let bestVotes = -1;
      let topOptions: string[] = [];
      for (const [id, c] of Object.entries(counts)) {
        if (c > bestVotes) {
          bestVotes = c;
          topOptions = [id];
        } else if (c === bestVotes) {
          topOptions.push(id);
        }
      }
      const bestId = topOptions.length > 0
        ? topOptions[Math.floor(Math.random() * topOptions.length)]
        : room.mapOptions[0] ?? 'container-yard';
      room.mapId = bestId;
    }
    room.suddenDeathRadius = getArenaById(room.mapId).suddenDeathRadius;
    if (room.mode === 'koth') {
      room.kothHill = createInitialKothHill(room.mapId);
    }
  }

  private startWeaponPick(room: ServerRoom): void {
    if (room.mode === 'gun-game') {
      this.startCountdown(room);
      return;
    }
    room.phase = 'weapon-pick';
    room.phaseEndsAt = Date.now() + WEAPON_PICK_DURATION_MS;
    room.timeRemainingSec = WEAPON_PICK_DURATION_MS / 1000;
    room.projectiles = [];
    room.roundReason = '';
    for (const p of room.players.values()) {
      p.ready = Boolean(p.isBot);
    }
    this.broadcastRoom(room, { type: 'room:snapshot', room: this.roomToSnapshot(room) });
  }

  private startCountdown(room: ServerRoom): void {
    room.phase = 'countdown';
    room.phaseEndsAt = Date.now() + 3000;
    room.projectiles = [];
    room.suddenDeathRadius = getArenaById(room.mapId).suddenDeathRadius;
    room.timeRemainingSec = room.settings.roundTimeSec;
    room.roundReason = '';
    resetRoomCombatEntities(room);
    this.spawnPlayersForRound(room);
    this.broadcastRoom(room, { type: 'room:snapshot', room: this.roomToSnapshot(room) });
  }

  private damageDestructibleBlock(room: ServerRoom, block: ArenaBlock, dmg: number, coverMult = 1): void {
    if (!block.id || !block.destructible || room.destroyedBlocks.has(block.id)) return;
    const cur = room.blockHp.get(block.id) ?? block.maxHp ?? 120;
    const next = cur - Math.max(1, dmg * coverMult);
    room.blockHp.set(block.id, next);
    if (next <= 0) {
      room.destroyedBlocks.add(block.id);
      this.broadcastRoom(room, {
        type: 'combat:blockDestroyed',
        blockId: block.id,
        x: block.x,
        y: block.y + block.h * 0.5,
        z: block.z,
      });
    }
  }

  private damageNearbyDestructibleBlocks(
    room: ServerRoom,
    arena: ArenaSpec,
    x: number,
    y: number,
    z: number,
    radius: number,
    baseDamage: number,
    coverMult = 1
  ): void {
    for (const b of arena.blocks) {
      if (!b.id || !b.destructible || room.destroyedBlocks.has(b.id)) continue;
      const d = Math.hypot(b.x - x, b.y + b.h * 0.5 - y, b.z - z);
      if (d <= radius) {
        const falloff = 1 - d / (radius + 0.5);
        this.damageDestructibleBlock(room, b, baseDamage * Math.max(0.25, falloff), coverMult);
      }
    }
  }

  private applyDamage(
    room: ServerRoom,
    attacker: InternalPlayer,
    target: InternalPlayer,
    damage: number,
    headshot: boolean,
    weaponName: string,
    hitPoint: [number, number, number],
    isMeleeKillCheck = false,
    isExplosive = false
  ): void {
    if (!target.alive || (room.phase !== 'playing' && room.phase !== 'sudden-death')) return;
    const isFfa = room.mode === 'ffa' || room.mode === 'gun-game';
    if (!isFfa && attacker.team === target.team && attacker.id !== target.id) return;

    let adjustedDamage = damage;
    if (isExplosive && target.perks?.survivor === 'flak-jacket') {
      adjustedDamage *= 0.65;
    }

    const actualDmg = Math.min(target.hp, Math.max(1, Math.round(adjustedDamage)));
    target.hp -= actualDmg;
    if (attacker.id !== target.id) attacker.damage += actualDmg;

    const fatal = target.hp <= 0;
    if (fatal) {
      target.hp = 0;
      target.alive = false;
      target.deaths += 1;
      target.streakKills = 0;
      target.unlockedStreaks.clear();
      if (attacker.id !== target.id) {
        attacker.kills += 1;
        if (headshot) attacker.headshots += 1;
        if (attacker.perks?.survivor === 'quick-fix' && attacker.alive) {
          attacker.hp = Math.min(attacker.maxHp, attacker.hp + 45);
        }
        attacker.streakKills += 1;
        for (const s of ['uav', 'turret', 'orbital'] as StreakId[]) {
          if (attacker.streakKills === getStreakCost(s, attacker.perks)) {
            attacker.unlockedStreaks.add(s);
          }
        }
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
      this.broadcastRoom(room, { type: 'combat:kill', event: evt });

      if (room.mode === 'gun-game') {
        if (attacker.id !== target.id) {
          if (isMeleeKillCheck && (attacker.gunTier ?? 0) < GUN_GAME_LADDER.length - 1) {
            target.gunTier = Math.max(0, (target.gunTier ?? 0) - 1);
            target.weaponId = GUN_GAME_LADDER[target.gunTier];
          }
          const nextTier = (attacker.gunTier ?? 0) + 1;
          if (nextTier >= GUN_GAME_LADDER.length) {
            attacker.gunTier = GUN_GAME_LADDER.length;
            this.finishMatch(room, 'ffa', attacker.id, `${attacker.callsign} completed all 12 Gun Game weapons!`);
            return;
          }
          attacker.gunTier = nextTier;
          attacker.weaponId = GUN_GAME_LADDER[nextTier];
          const nextSlot = WEAPON_MAP.get(attacker.weaponId)?.slot ?? 'primary';
          attacker.skinId = attacker.skins[nextSlot];
        }
        target.respawnAt = Date.now() + 2000;
      } else if (room.mode === 'tdm' || room.mode === 'ffa' || room.mode === 'koth') {
        if (room.mode === 'tdm' && attacker.id !== target.id) {
          if (attacker.team === 'blue') room.scoreBlue++;
          else room.scoreRed++;
          if (room.scoreBlue >= room.settings.scoreLimit || room.scoreRed >= room.settings.scoreLimit) {
            this.finishMatch(room, room.scoreBlue >= room.scoreRed ? 'blue' : 'red', null, 'Score limit reached');
            return;
          }
        } else if (room.mode === 'ffa' && attacker.id !== target.id) {
          if (attacker.kills >= room.settings.scoreLimit) {
            this.finishMatch(room, 'ffa', attacker.id, `${attacker.callsign} hit the elimination limit`);
            return;
          }
        }
        target.respawnAt = Date.now() + 2400;
      } else {
        this.checkRoundWin(room);
      }
    }

    this.broadcastRoom(room, {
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

  private checkRoundWin(room: ServerRoom): void {
    if (room.phase !== 'playing' && room.phase !== 'sudden-death') return;
    let blueAlive = 0;
    let redAlive = 0;
    for (const p of room.players.values()) {
      if (!p.alive) continue;
      if (p.team === 'blue') blueAlive++;
      else if (p.team === 'red') redAlive++;
    }
    if (blueAlive === 0 && redAlive === 0) this.endRound(room, 'draw', 'Double elimination');
    else if (redAlive === 0) this.endRound(room, 'blue', 'All enemies eliminated');
    else if (blueAlive === 0) this.endRound(room, 'red', 'All enemies eliminated');
  }

  private endRound(room: ServerRoom, winner: TeamId | 'draw', reason: string): void {
    if (winner === 'blue') room.scoreBlue++;
    if (winner === 'red') room.scoreRed++;
    room.winnerTeam = winner;
    room.roundReason = reason;
    room.phase = 'round-end';
    room.phaseEndsAt = Date.now() + 3400;

    if (room.scoreBlue >= room.settings.roundsToWin) {
      this.finishMatch(room, 'blue', null, `Blue reached ${room.settings.roundsToWin} round wins`);
      return;
    }
    if (room.scoreRed >= room.settings.roundsToWin) {
      this.finishMatch(room, 'red', null, `Red reached ${room.settings.roundsToWin} round wins`);
      return;
    }
    this.broadcastRoom(room, { type: 'room:snapshot', room: this.roomToSnapshot(room) });
  }

  private finishMatch(room: ServerRoom, winnerTeam: TeamId | 'draw', winnerPlayerId: string | null, reason: string): void {
    room.winnerTeam = winnerTeam;
    room.winnerPlayerId = winnerPlayerId;
    room.roundReason = reason;
    room.phase = 'match-end';
    room.phaseEndsAt = Date.now() + 60_000;

    const isRanked = room.mode === 'ranked-1v1' || room.mode === 'ranked-2v2';
    const bluePlayers = Array.from(room.players.values()).filter((pl) => pl.team === 'blue');
    const redPlayers = Array.from(room.players.values()).filter((pl) => pl.team === 'red');
    const avgBlueMmr = bluePlayers.length > 0 ? bluePlayers.reduce((s, p) => s + (p.mmr ?? 1000), 0) / bluePlayers.length : 1000;
    const avgRedMmr = redPlayers.length > 0 ? redPlayers.reduce((s, p) => s + (p.mmr ?? 1000), 0) / redPlayers.length : 1000;

    if (!room.rewardsSent) {
      room.rewardsSent = true;
      for (const p of room.players.values()) {
        if (p.isBot || !p.connected) continue;
        let result: 'win' | 'loss' | 'draw' = 'draw';
        if (room.mode === 'ffa' || room.mode === 'gun-game') {
          result = winnerPlayerId === p.id ? 'win' : 'loss';
        } else if (winnerTeam !== 'draw') {
          result = p.team === winnerTeam ? 'win' : 'loss';
        }

        const { xpEarned, keysEarned } = calculateMatchRewards(room.mode, result, p.kills, p.headshots, p.damage);
        const scoreFor = room.mode === 'ffa' ? p.kills : room.mode === 'gun-game' ? (p.gunTier ?? p.kills) : p.team === 'blue' ? room.scoreBlue : room.scoreRed;
        const scoreAgainst = room.mode === 'ffa' || room.mode === 'gun-game' ? room.settings.scoreLimit : p.team === 'blue' ? room.scoreRed : room.scoreBlue;

        let mmrDelta: number | undefined;
        let newMmr: number | undefined;
        if (isRanked) {
          const curMmr = p.mmr ?? 1000;
          const oppMmr = p.team === 'blue' ? avgRedMmr : avgBlueMmr;
          mmrDelta = computeRankedDelta(curMmr, oppMmr, result, p.kills, p.headshots);
          newMmr = Math.max(0, curMmr + mmrDelta);
          p.mmr = newMmr;
          const c = this.clientsByPlayerId.get(p.id);
          if (c) c.mmr = newMmr;
        }

        this.sendToPlayer(p.id, {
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
          mmrDelta,
          newMmr,
        });
      }
    }

    this.broadcastRoom(room, { type: 'room:snapshot', room: this.roomToSnapshot(room) });
  }

  private detonateProjectile(room: ServerRoom, arena: ArenaSpec, proj: ActiveProjectile): void {
    const weapon = getWeaponById(proj.weaponId);
    const owner = room.players.get(proj.ownerId);
    const demoMult = owner?.perks?.handling === 'demolitionist' ? 1.18 : 1;
    const coverMult = owner?.perks?.handling === 'demolitionist' ? 1.6 : 1;
    const radius = (weapon.blastRadius ?? 6.5) * demoMult;

    this.broadcastRoom(room, {
      type: 'combat:explosion',
      id: proj.id,
      weaponId: proj.weaponId,
      x: proj.x,
      y: proj.y,
      z: proj.z,
      radius,
      ownerId: proj.ownerId,
    });

    if (weapon.damage > 0) {
      this.damageNearbyDestructibleBlocks(room, arena, proj.x, proj.y, proj.z, radius, weapon.damage * 1.4, coverMult);
    }

    for (const target of room.players.values()) {
      if (!target.alive) continue;
      const dx = target.x - proj.x;
      const dy = target.y + 0.9 - proj.y;
      const dz = target.z - proj.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > radius) continue;

      const falloff = 1 - dist / radius;
      const isSelf = target.id === proj.ownerId;
      const isEnemy = room.mode === 'ffa' || room.mode === 'gun-game' || (owner && target.team !== owner.team);

      if (weapon.category === 'flash' && isEnemy) {
        this.sendToPlayer(target.id, {
          type: 'combat:blind',
          durationMs: Math.round((weapon.blindMs ?? 2000) * (0.45 + 0.55 * falloff)),
        });
      }

      if (weapon.category === 'satchel') {
        const inv = dist > 0.05 ? 1 / dist : 0;
        const boost = (weapon.selfBoost ?? 14) * (0.45 + 0.55 * falloff);
        if (isSelf || isEnemy) {
          this.sendToPlayer(target.id, {
            type: 'combat:impulse',
            vx: dx * inv * boost * 0.9,
            vy: Math.max(8, boost * 0.72),
            vz: dz * inv * boost * 0.9,
          });
        }
        if (isEnemy && owner && weapon.damage > 0) {
          this.applyDamage(room, owner, target, weapon.damage * (0.35 + 0.65 * falloff), false, weapon.name, [target.x, target.y + 1, target.z], false, true);
        }
      } else if (isEnemy && owner && weapon.damage > 0) {
        this.applyDamage(room, owner, target, weapon.damage * (0.25 + 0.75 * falloff), false, weapon.name, [target.x, target.y + 1, target.z], false, true);
      }
    }
  }

  private tickBots(room: ServerRoom, arena: ArenaSpec, dt: number): void {
    if (room.phase !== 'playing' && room.phase !== 'sudden-death') return;
    const diff = room.settings.botDifficulty;
    const moveSpeed = diff === 'veteran' ? 6.2 : diff === 'skilled' ? 4.8 : 3.6;
    const accuracySpread = diff === 'veteran' ? 0.05 : diff === 'skilled' ? 0.1 : 0.17;
    const fireInterval = diff === 'veteran' ? 0.24 : diff === 'skilled' ? 0.42 : 0.7;
    const isFfa = room.mode === 'ffa' || room.mode === 'gun-game';

    for (const bot of room.players.values()) {
      if (!bot.isBot || !bot.alive) continue;
      let target: InternalPlayer | null = null;
      let bestDist = Infinity;
      for (const p of room.players.values()) {
        if (!p.alive || p.id === bot.id) continue;
        if (!isFfa && p.team === bot.team) continue;
        const d = Math.hypot(p.x - bot.x, p.z - bot.z);
        if (d < bestDist) {
          bestDist = d;
          target = p;
        }
      }
      if (!target) continue;

      let moveTargetX = target.x;
      let moveTargetZ = target.z;
      let movingToHill = false;
      if (room.mode === 'koth' && room.kothHill && bestDist > 16) {
        moveTargetX = room.kothHill.x;
        moveTargetZ = room.kothHill.z;
        movingToHill = true;
      }

      const dx = target.x - bot.x;
      const dz = target.z - bot.z;
      const dist = Math.hypot(dx, dz) || 1;
      const mdx = moveTargetX - bot.x;
      const mdz = moveTargetZ - bot.z;
      const mdist = Math.hypot(mdx, mdz) || 1;
      bot.yaw = Math.atan2(-dx, -dz);

      bot.botStrafeTimer = (bot.botStrafeTimer ?? 1) - dt;
      if (bot.botStrafeTimer <= 0) {
        bot.botStrafeTimer = 0.8 + Math.random() * 1.4;
        bot.botStrafeDir = Math.random() > 0.5 ? 1 : -1;
      }

      const forward = movingToHill ? (mdist > 2.5 ? 0.9 : 0) : dist > 10 ? 0.75 : dist < 5 ? -0.5 : 0;
      const strafe = movingToHill ? 0.25 * (bot.botStrafeDir ?? 1) : (bot.botStrafeDir ?? 1) * 0.7;
      const nx = (mdx / mdist) * forward + (-mdz / mdist) * strafe;
      const nz = (mdz / mdist) * forward + (mdx / mdist) * strafe;
      bot.x = Math.max(-arena.halfW + 1, Math.min(arena.halfW - 1, bot.x + nx * moveSpeed * dt));
      bot.z = Math.max(-arena.halfD + 1, Math.min(arena.halfD - 1, bot.z + nz * moveSpeed * dt));

      bot.botFireTimer = (bot.botFireTimer ?? 0.5) - dt;
      if (bot.botFireTimer <= 0 && dist < 42) {
        const originY = bot.y + PLAYER_EYE_HEIGHT;
        const targetY = target.y + 1.25;
        const dirLen = Math.hypot(dx, targetY - originY, dz) || 1;
        const dirX = dx / dirLen;
        const dirY = (targetY - originY) / dirLen;
        const dirZ = dz / dirLen;
        const wallDist = raycastArena(arena, bot.x, originY, bot.z, dirX, dirY, dirZ, dist, room.destroyedBlocks);
        if (wallDist === null) {
          bot.botFireTimer = fireInterval * (0.8 + Math.random() * 0.5);
          const sdx = dirX + (Math.random() - 0.5) * accuracySpread;
          const sdy = dirY + (Math.random() - 0.5) * accuracySpread;
          const sdz = dirZ + (Math.random() - 0.5) * accuracySpread;
          const sl = Math.hypot(sdx, sdy, sdz) || 1;
          const weapon = getWeaponById(bot.weaponId);
          const hit = raycastPlayerHitbox(
            bot.x,
            originY,
            bot.z,
            sdx / sl,
            sdy / sl,
            sdz / sl,
            target.x,
            target.y,
            target.z,
            target.crouching,
            weapon.range
          );
          const endPt: [number, number, number] = hit
            ? [bot.x + (sdx / sl) * hit.dist, originY + (sdy / sl) * hit.dist, bot.z + (sdz / sl) * hit.dist]
            : [bot.x + (sdx / sl) * Math.min(dist, 30), originY + (sdy / sl) * Math.min(dist, 30), bot.z + (sdz / sl) * Math.min(dist, 30)];

          this.broadcastRoom(room, {
            type: 'combat:shot',
            shooterId: bot.id,
            origin: [bot.x, originY, bot.z],
            endPoints: [endPt],
            weaponId: weapon.id,
          });
          if (hit) {
            this.applyDamage(room, bot, target, computeWeaponDamage(weapon, hit.dist, hit.headshot), hit.headshot, weapon.name, endPt);
          }
        } else {
          bot.botFireTimer = 0.2;
        }
      }
    }
  }

  private tickAllRooms(): void {
    const now = Date.now();

    for (const mode of QUEUE_MODES) {
      const q = this.queues[mode];
      const needed = QUEUE_REQUIRED[mode];
      for (let i = 0; i < q.length; i++) {
        const c = this.clientsByPlayerId.get(q[i]);
        if (c) {
          this.sendJson(c.ws, {
            type: 'queue:status',
            mode,
            position: i + 1,
            needed,
            elapsedSec: Math.floor((now - c.queuedAt) / 1000),
          });
        }
      }
    }

    for (const room of Array.from(this.rooms.values())) {
      const dt = Math.min(0.1, (now - room.lastTickAt) / 1000);
      room.lastTickAt = now;
      const arena = getArenaById(room.mapId);

      for (const p of Array.from(room.players.values())) {
        if (!p.isBot && !p.connected && p.disconnectedAt && now - p.disconnectedAt > RECONNECT_GRACE_MS) {
          room.players.delete(p.id);
        }
      }

      if (room.phase === 'voting') {
        room.timeRemainingSec = Math.max(0, (room.phaseEndsAt - now) / 1000);
        if (now >= room.phaseEndsAt) {
          this.finalizeMapVote(room);
          this.startWeaponPick(room);
        }
      } else if (room.phase === 'weapon-pick') {
        room.timeRemainingSec = Math.max(0, (room.phaseEndsAt - now) / 1000);
        if (now >= room.phaseEndsAt) this.startCountdown(room);
      } else if (room.phase === 'countdown' && now >= room.phaseEndsAt) {
        room.phase = 'playing';
        room.timeRemainingSec = room.settings.roundTimeSec;
        this.broadcastRoom(room, { type: 'room:snapshot', room: this.roomToSnapshot(room) });
      } else if (room.phase === 'playing' || room.phase === 'sudden-death') {
        room.timeRemainingSec -= dt;

        if (room.mode === 'tdm' || room.mode === 'ffa' || room.mode === 'gun-game' || room.mode === 'koth') {
          for (const p of room.players.values()) {
            if (!p.alive && p.respawnAt && now >= p.respawnAt) {
              const list = room.mode === 'ffa' || room.mode === 'gun-game' ? arena.spawnsFfa : p.team === 'blue' ? arena.spawnsBlue : arena.spawnsRed;
              const sp = list[Math.floor(Math.random() * list.length)];
              p.x = sp.x;
              p.y = sp.y;
              p.z = sp.z;
              p.yaw = sp.yaw;
              p.pitch = 0;
              p.hp = MAX_PLAYER_HP;
              p.alive = true;
              p.respawnAt = null;
            }
          }
        }

        if (room.mode === 'koth' && room.kothHill) {
          const hills = getKothHillsForArena(room.mapId);
          room.kothHill.rotatesInSec -= dt;
          if (room.kothHill.rotatesInSec <= 0) {
            const nextIdx = (room.kothHill.index + 1) % hills.length;
            const nh = hills[nextIdx];
            room.kothHill = {
              x: nh.x,
              y: nh.y,
              z: nh.z,
              radius: nh.radius,
              owner: 'neutral',
              contested: false,
              rotatesInSec: 45,
              index: nextIdx,
            };
          }
          let blueIn = 0;
          let redIn = 0;
          for (const p of room.players.values()) {
            if (!p.alive) continue;
            const dist = Math.hypot(p.x - room.kothHill.x, p.z - room.kothHill.z);
            if (dist <= room.kothHill.radius && Math.abs(p.y - room.kothHill.y) < 3.5) {
              if (p.team === 'blue') blueIn++;
              else if (p.team === 'red') redIn++;
            }
          }
          room.kothHill.contested = blueIn > 0 && redIn > 0;
          room.kothHill.owner = room.kothHill.contested ? 'neutral' : blueIn > 0 ? 'blue' : redIn > 0 ? 'red' : 'neutral';
          if (room.kothHill.owner === 'blue') {
            room.kothAccumBlue += dt * (blueIn > 1 ? 1.5 : 1);
            while (room.kothAccumBlue >= 1) {
              room.scoreBlue++;
              room.kothAccumBlue -= 1;
            }
          } else if (room.kothHill.owner === 'red') {
            room.kothAccumRed += dt * (redIn > 1 ? 1.5 : 1);
            while (room.kothAccumRed >= 1) {
              room.scoreRed++;
              room.kothAccumRed -= 1;
            }
          }
          if (room.scoreBlue >= room.settings.scoreLimit || room.scoreRed >= room.settings.scoreLimit) {
            this.finishMatch(room, room.scoreBlue >= room.scoreRed ? 'blue' : 'red', null, 'Hill control limit reached');
          }
        }

        if (room.timeRemainingSec <= 0) {
          if (room.mode === 'tdm' || room.mode === 'ffa' || room.mode === 'gun-game' || room.mode === 'koth') {
            if (room.mode === 'gun-game' || room.mode === 'ffa') {
              const top = Array.from(room.players.values()).sort((a, b) => (b.gunTier ?? b.kills) - (a.gunTier ?? a.kills) || b.kills - a.kills)[0];
              this.finishMatch(room, 'ffa', top?.id ?? null, 'Match timer ended');
            } else {
              this.finishMatch(room, room.scoreBlue === room.scoreRed ? 'draw' : room.scoreBlue > room.scoreRed ? 'blue' : 'red', null, 'Match timer ended');
            }
          } else if (room.phase === 'playing') {
            room.phase = 'sudden-death';
            room.timeRemainingSec = 15;
            room.roundReason = 'Sudden Death — zone shrinking';
            this.broadcastRoom(room, { type: 'room:snapshot', room: this.roomToSnapshot(room) });
          } else {
            let blueHp = 0;
            let redHp = 0;
            for (const p of room.players.values()) {
              if (!p.alive) continue;
              if (p.team === 'blue') blueHp += p.hp;
              if (p.team === 'red') redHp += p.hp;
            }
            if (blueHp > redHp) this.endRound(room, 'blue', `Sudden Death HP advantage (${blueHp} vs ${redHp})`);
            else if (redHp > blueHp) this.endRound(room, 'red', `Sudden Death HP advantage (${redHp} vs ${blueHp})`);
            else this.endRound(room, 'draw', 'Sudden Death tie');
          }
        }

        if (room.phase === 'sudden-death') {
          room.suddenDeathRadius = Math.max(4, (room.timeRemainingSec / 15) * arena.suddenDeathRadius);
          for (const p of room.players.values()) {
            if (!p.alive) continue;
            if (Math.hypot(p.x, p.z) > room.suddenDeathRadius) {
              p.hp -= Math.ceil(16 * dt);
              if (p.hp <= 0) {
                p.hp = 0;
                p.alive = false;
                p.deaths++;
                this.checkRoundWin(room);
              }
            }
          }
        }

        for (let i = room.projectiles.length - 1; i >= 0; i--) {
          const proj = room.projectiles[i];
          const pos = { x: proj.x, y: proj.y, z: proj.z };
          const vel = { x: proj.vx, y: proj.vy, z: proj.vz };
          stepProjectile(arena, pos, vel, dt, 0.22, room.destroyedBlocks);
          proj.x = pos.x;
          proj.y = pos.y;
          proj.z = pos.z;
          proj.vx = vel.x;
          proj.vy = vel.y;
          proj.vz = vel.z;
          if (now >= proj.detonateAt) {
            room.projectiles.splice(i, 1);
            this.detonateProjectile(room, arena, proj);
          }
        }

        // Tick Sentry Turrets
        for (let i = room.turrets.length - 1; i >= 0; i--) {
          const t = room.turrets[i];
          if (t.hp <= 0 || now >= t.expiresAt) {
            room.turrets.splice(i, 1);
            continue;
          }
          const owner = room.players.get(t.ownerId);
          let bestTarget: InternalPlayer | null = null;
          let bestDist = 28;
          const isFfa = room.mode === 'ffa' || room.mode === 'gun-game';
          for (const p of room.players.values()) {
            if (!p.alive || p.id === t.ownerId) continue;
            if (!isFfa && p.team === t.team) continue;
            const d = Math.hypot(p.x - t.x, p.y + 1.0 - (t.y + 1.05), p.z - t.z);
            if (d < bestDist && hasLineOfSight(arena, t.x, t.y + 1.05, t.z, p.x, p.y + 1.15, p.z, room.destroyedBlocks)) {
              bestDist = d;
              bestTarget = p;
            }
          }
          if (bestTarget) {
            const dx = bestTarget.x - t.x;
            const dz = bestTarget.z - t.z;
            t.yaw = Math.atan2(-dx, -dz);
            if (now - t.lastFireAt >= 480) {
              t.lastFireAt = now;
              const endPt: [number, number, number] = [bestTarget.x, bestTarget.y + 1.1, bestTarget.z];
              this.broadcastRoom(room, {
                type: 'combat:shot',
                shooterId: t.id,
                origin: [t.x, t.y + 1.05, t.z],
                endPoints: [endPt],
                weaponId: 'pulse-smg9',
              });
              if (owner) {
                this.applyDamage(room, owner, bestTarget, 14, false, 'Sentry Turret', endPt);
              }
            }
          } else {
            t.yaw += dt * 0.9;
          }
        }

        // Tick Orbital Strikes
        for (let i = room.orbitalStrikes.length - 1; i >= 0; i--) {
          const s = room.orbitalStrikes[i];
          if (!s.detonated && now >= s.impactAt) {
            s.detonated = true;
            const owner = room.players.get(s.ownerId);
            const demoMult = owner?.perks?.handling === 'demolitionist' ? 1.18 : 1;
            const coverMult = owner?.perks?.handling === 'demolitionist' ? 1.6 : 1;
            const radius = 8.5 * demoMult;
            this.broadcastRoom(room, {
              type: 'combat:explosion',
              id: s.id,
              weaponId: 'rpg-7',
              x: s.x,
              y: s.y + 0.5,
              z: s.z,
              radius,
              ownerId: s.ownerId,
            });
            this.damageNearbyDestructibleBlocks(room, arena, s.x, s.y + 0.5, s.z, radius, 160, coverMult);
            const isFfa = room.mode === 'ffa' || room.mode === 'gun-game';
            for (const target of room.players.values()) {
              if (!target.alive) continue;
              const d = Math.hypot(target.x - s.x, target.z - s.z);
              if (d <= radius) {
                const isEnemy = target.id !== s.ownerId && (isFfa || target.team !== s.team);
                if (isEnemy && owner) {
                  const dmg = Math.max(35, 130 * (1 - d / (radius + 0.5)));
                  this.applyDamage(room, owner, target, dmg, false, 'Orbital Strike', [target.x, target.y + 1, target.z], false, true);
                }
              }
            }
          }
          if (now >= s.expiresAt) {
            room.orbitalStrikes.splice(i, 1);
          }
        }

        this.tickBots(room, arena, dt);
      } else if (room.phase === 'round-end' && now >= room.phaseEndsAt) {
        room.roundNumber++;
        this.startCountdown(room);
      }

      if (now - room.lastSnapshotAt >= TICK_MS) {
        room.lastSnapshotAt = now;
        this.broadcastRoom(room, { type: 'room:snapshot', room: this.roomToSnapshot(room) });
      }
    }

    this.ensureTickLoop();
  }

  private handleMessage(ws: WebSocket, raw: string): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      this.sendJson(ws, { type: 'error', message: 'Invalid message format.' });
      return;
    }

    const result = ClientMsgSchema.safeParse(parsed);
    if (!result.success) {
      this.sendJson(ws, { type: 'error', message: 'Malformed request payload.' });
      return;
    }

    const msg = result.data;
    let client = this.clientsByWs.get(ws);

    if (msg.type === 'auth:identify') {
      const cleanName = sanitizeCallsign(msg.callsign);
      const cleanLoadout = sanitizeLoadout(msg.loadout);
      const cleanSkins: SkinSelection = { ...DEFAULT_SKINS, ...msg.skins };
      const cleanAttachments = sanitizeAttachments(msg.attachments);
      const cleanPerks = sanitizePerks(msg.perks);

      let activeRoomCode: string | undefined;
      let reconnectToken = randomHex(18);
      if (msg.reconnectToken && this.tokenToPlayerId.get(msg.reconnectToken) === msg.playerId) {
        reconnectToken = msg.reconnectToken;
        for (const room of this.rooms.values()) {
          const p = room.players.get(msg.playerId);
          if (p) {
            p.connected = true;
            p.disconnectedAt = null;
            activeRoomCode = room.roomCode;
            break;
          }
        }
      }

      const existing = this.clientsByPlayerId.get(msg.playerId);
      if (existing && existing.ws !== ws) {
        this.clientsByWs.delete(existing.ws);
        try {
          existing.ws.close();
        } catch {
          // ignore
        }
      }

      client = {
        ws,
        playerId: msg.playerId,
        callsign: cleanName,
        loadout: cleanLoadout,
        skins: cleanSkins,
        attachments: cleanAttachments,
        perks: cleanPerks,
        mmr: msg.mmr ?? 1000,
        prestige: msg.prestige ?? 0,
        reconnectToken,
        roomCode: activeRoomCode ?? null,
        partyCode: existing?.partyCode ?? null,
        queueMode: null,
        queuedAt: 0,
      };
      this.clientsByWs.set(ws, client);
      this.clientsByPlayerId.set(msg.playerId, client);
      this.tokenToPlayerId.set(reconnectToken, msg.playerId);

      this.sendJson(ws, {
        type: 'auth:ok',
        playerId: client.playerId,
        reconnectToken,
        activeRoomCode,
      });

      if (client.partyCode) {
        const pty = this.parties.get(client.partyCode);
        if (pty) this.sendJson(ws, { type: 'party:snapshot', party: this.partyToState(pty) });
      }

      if (activeRoomCode) {
        const room = this.rooms.get(activeRoomCode);
        if (room) this.sendJson(ws, { type: 'room:snapshot', room: this.roomToSnapshot(room) });
      }
      return;
    }

    if (!client) {
      this.sendJson(ws, { type: 'error', message: 'Identify before sending match actions.' });
      return;
    }

    switch (msg.type) {
      case 'queue:join': {
        this.removePlayerFromRoom(client.playerId);
        this.leaveQueue(client);
        client.queueMode = msg.mode;
        client.queuedAt = Date.now();
        this.queues[msg.mode].push(client.playerId);
        this.sendJson(ws, {
          type: 'queue:status',
          mode: msg.mode,
          position: this.queues[msg.mode].length,
          needed: QUEUE_REQUIRED[msg.mode],
          elapsedSec: 0,
        });
        this.tryMatchmake(msg.mode);
        this.ensureTickLoop();
        break;
      }
      case 'queue:leave': {
        this.leaveQueue(client);
        break;
      }
      case 'lobby:create': {
        this.createRoom(msg.mode, client, true, msg.settings);
        break;
      }
      case 'lobby:join': {
        const code = msg.roomCode.toUpperCase().trim();
        const room = this.rooms.get(code);
        if (!room) {
          this.sendJson(ws, { type: 'error', message: `Lobby ${code} was not found.` });
          return;
        }
        if (room.players.size >= 8) {
          this.sendJson(ws, { type: 'error', message: 'That lobby is full.' });
          return;
        }
        this.addClientToRoom(room, client);
        break;
      }
      case 'lobby:leave': {
        this.removePlayerFromRoom(client.playerId);
        break;
      }
      case 'lobby:ready': {
        const room = client.roomCode ? this.rooms.get(client.roomCode) : undefined;
        const p = room?.players.get(client.playerId);
        if (room && p) {
          p.ready = msg.ready;
          if (room.phase === 'weapon-pick') {
            const humans = Array.from(room.players.values()).filter((pl) => !pl.isBot && pl.connected);
            if (humans.length > 0 && humans.every((h) => h.ready)) {
              this.startCountdown(room);
              break;
            }
          }
          this.broadcastRoom(room, { type: 'room:snapshot', room: this.roomToSnapshot(room) });
        }
        break;
      }
      case 'lobby:switchTeam': {
        const room = client.roomCode ? this.rooms.get(client.roomCode) : undefined;
        const p = room?.players.get(client.playerId);
        if (room && p && room.phase === 'lobby') {
          if (room.mode.startsWith('ranked-')) {
            this.sendJson(ws, { type: 'error', message: 'Team switching is disabled in ranked matches.' });
            return;
          }
          const cap = room.mode === '1v1' ? 1 : room.mode === '2v2' ? 2 : 4;
          const countInDest = Array.from(room.players.values()).filter((other) => other.id !== p.id && other.team === msg.team).length;
          if (countInDest >= cap) {
            this.sendJson(ws, { type: 'error', message: `Team is full (max ${cap} per team).` });
            return;
          }
          p.team = msg.team;
          this.broadcastRoom(room, { type: 'room:snapshot', room: this.roomToSnapshot(room) });
        }
        break;
      }
      case 'lobby:updateSettings': {
        const room = client.roomCode ? this.rooms.get(client.roomCode) : undefined;
        if (room && room.hostId === client.playerId && room.phase === 'lobby') {
          const next = { ...msg.settings };
          if (room.mode.startsWith('ranked-')) {
            next.botFill = false;
          }
          room.settings = { ...room.settings, ...next };
          if (msg.settings.selectedMapId) {
            room.mapId = getArenaById(msg.settings.selectedMapId).id;
          }
          this.broadcastRoom(room, { type: 'room:snapshot', room: this.roomToSnapshot(room) });
        }
        break;
      }
      case 'lobby:voteMap': {
        const room = client.roomCode ? this.rooms.get(client.roomCode) : undefined;
        if (room && room.phase === 'voting' && room.mapOptions.includes(msg.mapId)) {
          room.mapVotes[client.playerId] = msg.mapId;
          const humans = Array.from(room.players.values()).filter((p) => !p.isBot && p.connected);
          if (humans.every((h) => room.mapVotes[h.id])) {
            this.finalizeMapVote(room);
            this.startWeaponPick(room);
          } else {
            this.broadcastRoom(room, { type: 'room:snapshot', room: this.roomToSnapshot(room) });
          }
        }
        break;
      }
      case 'lobby:loadout': {
        client.loadout = sanitizeLoadout(msg.loadout);
        client.skins = { ...DEFAULT_SKINS, ...msg.skins };
        if (msg.attachments) client.attachments = sanitizeAttachments(msg.attachments);
        if (msg.perks) client.perks = sanitizePerks(msg.perks);
        const room = client.roomCode ? this.rooms.get(client.roomCode) : undefined;
        const p = room?.players.get(client.playerId);
        if (room && p) {
          p.loadout = client.loadout;
          p.skins = client.skins;
          p.attachments = client.attachments;
          p.perks = client.perks;
          this.broadcastRoom(room, { type: 'room:snapshot', room: this.roomToSnapshot(room) });
        }
        break;
      }
      case 'party:create': {
        if (client.partyCode) {
          const cur = this.parties.get(client.partyCode);
          if (cur) {
            this.sendJson(ws, { type: 'party:snapshot', party: this.partyToState(cur) });
            break;
          }
        }
        const partyCode = this.genCode(this.parties);
        const party: InternalParty = {
          partyCode,
          leaderId: client.playerId,
          members: new Map([[client.playerId, { id: client.playerId, callsign: client.callsign, ready: true, mmr: client.mmr, prestige: client.prestige }]]),
        };
        this.parties.set(partyCode, party);
        client.partyCode = partyCode;
        this.broadcastParty(party);
        break;
      }
      case 'party:join': {
        const code = msg.partyCode.toUpperCase().trim();
        const party = this.parties.get(code);
        if (!party) {
          this.sendJson(ws, { type: 'error', message: `Party ${code} was not found.` });
          return;
        }
        if (party.members.size >= 4) {
          this.sendJson(ws, { type: 'error', message: 'That party is full (max 4).' });
          return;
        }
        if (client.partyCode && client.partyCode !== code) this.removePlayerFromParty(client.playerId);
        party.members.set(client.playerId, { id: client.playerId, callsign: client.callsign, ready: true, mmr: client.mmr, prestige: client.prestige });
        client.partyCode = code;
        this.broadcastParty(party);
        break;
      }
      case 'party:leave': {
        this.removePlayerFromParty(client.playerId);
        break;
      }
      case 'party:ready': {
        const party = client.partyCode ? this.parties.get(client.partyCode) : undefined;
        const m = party?.members.get(client.playerId);
        if (party && m) {
          m.ready = msg.ready;
          this.broadcastParty(party);
        }
        break;
      }
      case 'party:inviteFriend': {
        if (!client.partyCode) {
          const partyCode = this.genCode(this.parties);
          const party: InternalParty = {
            partyCode,
            leaderId: client.playerId,
            members: new Map([[client.playerId, { id: client.playerId, callsign: client.callsign, ready: true, mmr: client.mmr, prestige: client.prestige }]]),
          };
          this.parties.set(partyCode, party);
          client.partyCode = partyCode;
          this.broadcastParty(party);
        }
        const target = this.clientsByPlayerId.get(msg.targetPlayerId);
        if (!target) {
          this.sendJson(ws, { type: 'error', message: 'Friend is currently offline.' });
          return;
        }
        this.sendJson(target.ws, {
          type: 'party:inviteReceived',
          partyCode: client.partyCode,
          fromId: client.playerId,
          fromCallsign: client.callsign,
        });
        break;
      }
      case 'party:kick': {
        const party = client.partyCode ? this.parties.get(client.partyCode) : undefined;
        if (party && party.leaderId === client.playerId && msg.targetPlayerId !== client.playerId) {
          this.removePlayerFromParty(msg.targetPlayerId);
        }
        break;
      }
      case 'party:queue': {
        const party = client.partyCode ? this.parties.get(client.partyCode) : undefined;
        if (!party || party.leaderId !== client.playerId) return;
        const members = Array.from(party.members.keys())
          .map((id) => this.clientsByPlayerId.get(id))
          .filter((c): c is ConnectedClient => Boolean(c));
        for (const mc of members) {
          this.removePlayerFromRoom(mc.playerId);
          this.leaveQueue(mc);
          mc.queueMode = msg.mode;
          mc.queuedAt = Date.now();
          this.queues[msg.mode].push(mc.playerId);
          this.sendJson(mc.ws, {
            type: 'queue:status',
            mode: msg.mode,
            position: this.queues[msg.mode].length,
            needed: QUEUE_REQUIRED[msg.mode],
            elapsedSec: 0,
          });
        }
        this.tryMatchmake(msg.mode);
        this.ensureTickLoop();
        break;
      }
      case 'party:createCustom': {
        const party = client.partyCode ? this.parties.get(client.partyCode) : undefined;
        const room = this.createRoom(msg.mode, client, true);
        if (party) {
          for (const id of party.members.keys()) {
            if (id === client.playerId) continue;
            const mc = this.clientsByPlayerId.get(id);
            if (mc) this.addClientToRoom(room, mc);
          }
        }
        break;
      }
      case 'friends:checkOnline': {
        const online: Record<string, 'online' | 'in-lobby' | 'in-match'> = {};
        for (const id of msg.ids) {
          const c = this.clientsByPlayerId.get(id);
          if (!c) continue;
          if (c.roomCode) {
            const r = this.rooms.get(c.roomCode);
            online[id] = r && r.phase !== 'lobby' ? 'in-match' : 'in-lobby';
          } else {
            online[id] = 'online';
          }
        }
        this.sendJson(ws, { type: 'friends:onlineList', online });
        break;
      }
      case 'lobby:start': {
        const room = client.roomCode ? this.rooms.get(client.roomCode) : undefined;
        if (!room || room.hostId !== client.playerId || room.phase !== 'lobby') return;
        this.fillBotsIfNeeded(room);
        if (room.settings.selectedMapId) {
          room.mapId = getArenaById(room.settings.selectedMapId).id;
          this.startWeaponPick(room);
        } else {
          room.phase = 'voting';
          room.phaseEndsAt = Date.now() + 10_000;
          room.timeRemainingSec = 10;
          room.mapVotes = {};
          this.broadcastRoom(room, { type: 'room:snapshot', room: this.roomToSnapshot(room) });
        }
        break;
      }
      case 'combat:move': {
        const room = client.roomCode ? this.rooms.get(client.roomCode) : undefined;
        const p = room?.players.get(client.playerId);
        if (!room || !p || !p.alive) return;
        const arena = getArenaById(room.mapId);
        p.x = Math.max(-arena.halfW + 0.35, Math.min(arena.halfW - 0.35, msg.x));
        p.y = Math.max(0, Math.min(18, msg.y));
        p.z = Math.max(-arena.halfD + 0.35, Math.min(arena.halfD - 0.35, msg.z));
        p.yaw = msg.yaw;
        p.pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, msg.pitch));
        p.crouching = msg.crouching;
        p.sliding = msg.sliding;
        if (room.mode !== 'gun-game' && WEAPON_MAP.has(msg.weaponId)) {
          p.weaponId = msg.weaponId;
          p.skinId = p.skins[WEAPON_MAP.get(msg.weaponId)!.slot];
        }
        break;
      }
      case 'combat:fire': {
        const room = client.roomCode ? this.rooms.get(client.roomCode) : undefined;
        const shooter = room?.players.get(client.playerId);
        if (!room || !shooter || !shooter.alive) return;
        if (room.phase !== 'playing' && room.phase !== 'sudden-death') return;

        const baseWeapon = getWeaponById(msg.weaponId);
        if (baseWeapon.slot === 'melee' || baseWeapon.slot === 'utility') return;
        if (room.settings.bannedWeapons.includes(baseWeapon.id)) return;
        const weapon = resolveWeaponWithAttachments(
          baseWeapon,
          getWeaponAttachments(baseWeapon.id, shooter.attachments),
          shooter.perks
        );

        const now = Date.now();
        if (now - (shooter.lastFireAt[weapon.id] ?? 0) < weapon.fireRateMs * 0.78) return;
        shooter.lastFireAt[weapon.id] = now;

        const arena = getArenaById(room.mapId);
        const [ox, oy, oz] = msg.origin;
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
          this.broadcastRoom(room, {
            type: 'combat:shot',
            shooterId: shooter.id,
            origin: [ox, oy, oz],
            endPoints: [[ox + baseDx * 12, oy + baseDy * 12, oz + baseDz * 12]],
            weaponId: weapon.id,
            suppressed: weapon.suppressed,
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

          const wallHit = raycastArenaDetailed(arena, ox, oy, oz, ndx, ndy, ndz, weapon.range, room.destroyedBlocks);
          let bestTarget: InternalPlayer | null = null;
          let bestDist = wallHit?.dist ?? weapon.range;
          let bestHead = false;

          for (const target of room.players.values()) {
            if (!target.alive || target.id === shooter.id) continue;
            if (room.mode !== 'ffa' && room.mode !== 'gun-game' && target.team === shooter.team) continue;
            const hit = raycastPlayerHitbox(ox, oy, oz, ndx, ndy, ndz, target.x, target.y, target.z, target.crouching, bestDist);
            if (hit && hit.dist < bestDist) {
              bestDist = hit.dist;
              bestTarget = target;
              bestHead = hit.headshot;
            }
          }

          let hitTurret: InternalTurret | null = null;
          for (const t of room.turrets) {
            if (t.hp <= 0) continue;
            if (room.mode !== 'ffa' && room.mode !== 'gun-game' && t.team === shooter.team) continue;
            const ocx = ox - t.x;
            const ocy = oy - (t.y + 0.8);
            const ocz = oz - t.z;
            const bCoef = ocx * ndx + ocy * ndy + ocz * ndz;
            const cCoef = ocx * ocx + ocy * ocy + ocz * ocz - 0.72 * 0.72;
            const disc = bCoef * bCoef - cCoef;
            if (disc >= 0) {
              const distT = -bCoef - Math.sqrt(disc);
              if (distT >= 0 && distT < bestDist) {
                bestDist = distT;
                bestTarget = null;
                hitTurret = t;
              }
            }
          }

          const endPt: [number, number, number] = [ox + ndx * bestDist, oy + ndy * bestDist, oz + ndz * bestDist];
          endPoints.push(endPt);

          if (bestTarget) {
            this.applyDamage(room, shooter, bestTarget, computeWeaponDamage(weapon, bestDist, bestHead), bestHead, weapon.name, endPt);
          } else if (hitTurret) {
            const dmg = computeWeaponDamage(weapon, bestDist, false) * weapon.coverDamageMult;
            hitTurret.hp = Math.max(0, hitTurret.hp - Math.round(dmg));
          } else if (wallHit?.block?.destructible && Math.abs(wallHit.dist - bestDist) < 0.05) {
            const dmg = computeWeaponDamage(weapon, bestDist, false);
            this.damageDestructibleBlock(room, wallHit.block, dmg, weapon.coverDamageMult);
          }
        }

        this.broadcastRoom(room, {
          type: 'combat:shot',
          shooterId: shooter.id,
          origin: [ox, oy, oz],
          endPoints,
          weaponId: weapon.id,
          suppressed: weapon.suppressed,
        });
        break;
      }
      case 'combat:melee': {
        const room = client.roomCode ? this.rooms.get(client.roomCode) : undefined;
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
        const ndy = msg.dir[1] / dl;
        const ndz = msg.dir[2] / dl;

        for (const target of room.players.values()) {
          if (!target.alive || target.id === shooter.id) continue;
          if (room.mode !== 'ffa' && room.mode !== 'gun-game' && target.team === shooter.team) continue;
          const tx = target.x - shooter.x;
          const tz = target.z - shooter.z;
          const d = Math.hypot(tx, tz);
          if (d <= mRange) {
            const dot = d > 0.01 ? (tx * ndx + tz * ndz) / d : 1;
            if (dot > 0.25) {
              this.applyDamage(room, shooter, target, weapon.damage, false, weapon.name, [target.x, target.y + 1.2, target.z], true);
            }
          }
        }

        const arena = getArenaById(room.mapId);
        const meleeBlockHit = raycastArenaDetailed(
          arena,
          msg.origin[0],
          msg.origin[1],
          msg.origin[2],
          ndx,
          ndy,
          ndz,
          mRange,
          room.destroyedBlocks
        );
        if (meleeBlockHit?.block?.destructible) {
          this.damageDestructibleBlock(room, meleeBlockHit.block, weapon.damage * 1.4, shooter.perks?.handling === 'demolitionist' ? 1.6 : 1);
        }
        break;
      }
      case 'combat:throw': {
        const room = client.roomCode ? this.rooms.get(client.roomCode) : undefined;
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
          this.broadcastRoom(room, { type: 'room:snapshot', room: this.roomToSnapshot(room) });
          break;
        }
        if (weapon.category === 'war-horn') break;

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
        break;
      }
      case 'combat:streak': {
        const room = client.roomCode ? this.rooms.get(client.roomCode) : undefined;
        const shooter = room?.players.get(client.playerId);
        if (!room || !shooter || !shooter.alive) return;
        if (room.phase !== 'playing' && room.phase !== 'sudden-death') return;
        if (!shooter.unlockedStreaks.has(msg.streak)) return;

        shooter.unlockedStreaks.delete(msg.streak);
        const now = Date.now();
        const arena = getArenaById(room.mapId);
        let sx = shooter.x;
        let sy = shooter.y;
        let sz = shooter.z;

        if (msg.streak === 'uav') {
          if (shooter.team === 'blue') room.uavUntilBlue = Math.max(room.uavUntilBlue, now + 12000);
          else if (shooter.team === 'red') room.uavUntilRed = Math.max(room.uavUntilRed, now + 12000);
          else room.uavUntilPlayers[shooter.id] = now + 12000;
        } else if (msg.streak === 'turret') {
          sx = Math.max(-arena.halfW + 1.2, Math.min(arena.halfW - 1.2, shooter.x + -Math.sin(shooter.yaw) * 1.9));
          sz = Math.max(-arena.halfD + 1.2, Math.min(arena.halfD - 1.2, shooter.z + -Math.cos(shooter.yaw) * 1.9));
          sy = getFloorHeightAt(arena, sx, sz, shooter.y + 1.0, 0.4, room.destroyedBlocks);
          room.turrets.push({
            id: `tur-${now}-${Math.random().toString(36).slice(2, 5)}`,
            ownerId: shooter.id,
            team: shooter.team,
            x: sx,
            y: sy,
            z: sz,
            yaw: shooter.yaw,
            hp: 180,
            maxHp: 180,
            expiresAt: now + 22000,
            lastFireAt: 0,
          });
        } else if (msg.streak === 'orbital') {
          const rawX = msg.target?.[0] ?? shooter.x + -Math.sin(shooter.yaw) * 14;
          const rawZ = msg.target?.[2] ?? shooter.z + -Math.cos(shooter.yaw) * 14;
          sx = Math.max(-arena.halfW + 1.5, Math.min(arena.halfW - 1.5, rawX));
          sz = Math.max(-arena.halfD + 1.5, Math.min(arena.halfD - 1.5, rawZ));
          sy = getFloorHeightAt(arena, sx, sz, 12, 0.3, room.destroyedBlocks);
          room.orbitalStrikes.push({
            id: `orb-${now}-${Math.random().toString(36).slice(2, 5)}`,
            ownerId: shooter.id,
            team: shooter.team,
            x: sx,
            y: sy,
            z: sz,
            impactAt: now + 1350,
            expiresAt: now + 2400,
            detonated: false,
          });
        }

        this.broadcastRoom(room, {
          type: 'combat:streakTriggered',
          playerId: shooter.id,
          callsign: shooter.callsign,
          team: shooter.team,
          streak: msg.streak,
          x: sx,
          y: sy,
          z: sz,
        });
        this.broadcastRoom(room, { type: 'room:snapshot', room: this.roomToSnapshot(room) });
        break;
      }
      case 'match:rematch': {
        const room = client.roomCode ? this.rooms.get(client.roomCode) : undefined;
        if (!room || room.phase !== 'match-end') return;
        room.roundNumber = 1;
        room.scoreBlue = 0;
        room.scoreRed = 0;
        room.killFeed = [];
        room.winnerTeam = null;
        room.winnerPlayerId = null;
        room.rewardsSent = false;
        resetRoomCombatEntities(room);
        for (const p of room.players.values()) {
          p.kills = 0;
          p.deaths = 0;
          p.damage = 0;
          p.headshots = 0;
          p.streakKills = 0;
          p.unlockedStreaks.clear();
          if (room.mode === 'gun-game') {
            p.gunTier = 0;
            p.weaponId = GUN_GAME_LADDER[0];
          }
        }
        if (room.mode === 'koth') {
          room.kothHill = createInitialKothHill(room.mapId);
          room.kothAccumBlue = 0;
          room.kothAccumRed = 0;
        }
        room.phase = 'voting';
        room.mapOptions = pickMapVoteOptions(room.mode, 3);
        room.mapVotes = {};
        room.phaseEndsAt = Date.now() + 10_000;
        room.timeRemainingSec = 10;
        this.broadcastRoom(room, { type: 'room:snapshot', room: this.roomToSnapshot(room) });
        break;
      }
    }
  }

  private handleClose(ws: WebSocket): void {
    const client = this.clientsByWs.get(ws);
    if (!client) return;
    this.clientsByWs.delete(ws);
    this.leaveQueue(client);
    this.removePlayerFromParty(client.playerId);
    if (client.roomCode) {
      const room = this.rooms.get(client.roomCode);
      const p = room?.players.get(client.playerId);
      if (room && p && room.phase !== 'lobby') {
        p.connected = false;
        p.disconnectedAt = Date.now();
        this.broadcastRoom(room, { type: 'room:snapshot', room: this.roomToSnapshot(room) });
      } else {
        this.removePlayerFromRoom(client.playerId);
      }
    }
    this.ensureTickLoop();
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/health') {
      return Response.json({ ok: true, runtime: 'durable-object' });
    }

    if (url.pathname === '/api/status') {
      return Response.json({
        onlinePlayers: this.clientsByPlayerId.size,
        activeRooms: this.rooms.size,
        queues: Object.fromEntries(QUEUE_MODES.map((m) => [m, this.queues[m].length])),
      });
    }

    if (url.pathname === '/ws') {
      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
        return new Response('Expected WebSocket upgrade', { status: 426 });
      }
      const pair = new WebSocketPair();
      const clientWs = pair[0];
      const serverWs = pair[1];
      serverWs.accept();

      serverWs.addEventListener('message', (event) => {
        if (typeof event.data === 'string') {
          this.handleMessage(serverWs, event.data);
        }
      });
      serverWs.addEventListener('close', () => this.handleClose(serverWs));
      serverWs.addEventListener('error', () => this.handleClose(serverWs));

      return new Response(null, { status: 101, webSocket: clientWs });
    }

    return new Response('Not found', { status: 404 });
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/ws' || url.pathname.startsWith('/api/')) {
      const id = env.BLOCKFRONT_SERVER.idFromName('global');
      const stub = env.BLOCKFRONT_SERVER.get(id);
      return stub.fetch(request);
    }
    return env.ASSETS.fetch(request);
  },
};
