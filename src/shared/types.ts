export type WeaponSlot = 'primary' | 'secondary' | 'melee' | 'utility';

export type WeaponCategory =
  | 'assault-rifle'
  | 'smg'
  | 'shotgun'
  | 'sniper'
  | 'burst-rifle'
  | 'bow'
  | 'crossbow'
  | 'flamethrower'
  | 'grenade-launcher'
  | 'minigun'
  | 'paintball'
  | 'rpg'
  | 'energy-rifle'
  | 'gunblade'
  | 'pistol'
  | 'revolver'
  | 'machine-pistol'
  | 'shorty'
  | 'exogun'
  | 'flare'
  | 'energy-pistol'
  | 'slingshot'
  | 'daggers'
  | 'blade'
  | 'baton'
  | 'axe'
  | 'fists'
  | 'katana'
  | 'scythe'
  | 'chainsaw'
  | 'maul'
  | 'spear'
  | 'trowel'
  | 'frag'
  | 'flash'
  | 'satchel'
  | 'molotov'
  | 'freeze-ray'
  | 'tripmine'
  | 'medkit'
  | 'war-horn';

export type GameMode =
  | '1v1'
  | '2v2'
  | 'ranked-1v1'
  | 'ranked-2v2'
  | 'practice'
  | 'tdm'
  | 'ffa'
  | 'gun-game'
  | 'koth'
  | 'custom';
export type BotDifficulty = 'rookie' | 'skilled' | 'veteran';
export type TeamId = 'blue' | 'red' | 'ffa';

export type MatchPhase =
  | 'lobby'
  | 'voting'
  | 'weapon-pick'
  | 'countdown'
  | 'playing'
  | 'sudden-death'
  | 'round-end'
  | 'match-end';

export interface WeaponSpec {
  id: string;
  name: string;
  slot: WeaponSlot;
  category: WeaponCategory;
  description: string;
  unlockCost: number; // Block Keys (0 = starter unlocked)
  damage: number;
  headshotMult: number;
  fireRateMs: number; // ms between shots
  reloadMs: number;
  magSize: number;
  reserveAmmo: number; // -1 for infinite
  recoilPitch: number; // radians per shot
  recoilYaw: number;
  spreadHip: number; // radians
  spreadAds: number;
  range: number; // meters
  dropoffStart: number;
  pellets: number; // >1 for shotgun
  automatic: boolean;
  adsFov: number;
  moveSpeedMult: number;
  accentColor: string;
  bodyColor: string;
  isScoped?: boolean;
  opticType?: 'sniper' | 'acog' | 'holo' | 'iron';
  scopeZoomLevels?: number[];
  meleeRange?: number;
  meleeArc?: number;
  lungeSpeed?: number;
  fuseMs?: number;
  blastRadius?: number;
  selfBoost?: number;
  blindMs?: number;
  dropoffFloor?: number; // multiplier at max range (e.g. 0.5 for 12 -> 6)
  healAmount?: number;
  speedBoostMs?: number;
  explosiveProjectile?: boolean;
}

export type SkinRarity = 'common' | 'rare' | 'epic' | 'mythic';

export interface SkinSpec {
  id: string;
  name: string;
  unlockCost: number;
  primaryHex: string;
  secondaryHex: string;
  accentHex: string;
  metalness: number;
  roughness: number;
  pattern: 'solid' | 'stripe' | 'camo' | 'carbon' | 'hazard' | 'anodized';
  unlockNote: string;
  rarity?: SkinRarity;
  battlePassExclusive?: boolean;
  masteryExclusive?: boolean;
}

export interface CharacterSkinSpec {
  id: string;
  name: string;
  description: string;
  unlockCost: number;
  rarity: SkinRarity;
  bodyHex: string;
  armorHex: string;
  visorHex: string;
  accentHex: string;
}

export interface CaseSpec {
  id: string;
  name: string;
  description: string;
  cost: number;
  accentHex: string;
  bodyHex: string;
  odds: Record<SkinRarity, number>; // sums to 100
  poolIds: string[];
}

export interface FinisherSpec {
  id: string;
  name: string;
  description: string;
  unlockCost: number;
  primaryHex: string;
  secondaryHex: string;
  style: 'burst' | 'confetti' | 'lightning' | 'implode' | 'fireworks';
}

export interface HubInteractPrompt {
  id: string;
  label: string;
  sublabel: string;
  action: 'queue-1v1' | 'queue-2v2' | 'queue-tdm' | 'practice' | 'armory' | 'career' | 'range-rack' | 'shop';
  accentHex: string;
}

export interface LoadoutSelection {
  primary: string;
  secondary: string;
  melee: string;
  utility: string;
}

export interface SkinSelection {
  primary: string;
  secondary: string;
  melee: string;
  utility: string;
}

export type AttachmentSlot = 'optic' | 'muzzle' | 'mag' | 'underbarrel';

export interface WeaponAttachmentSelection {
  optic: string;
  muzzle: string;
  mag: string;
  underbarrel: string;
}

export type PerkSlot = 'mobility' | 'handling' | 'survivor';

export type PerkId =
  | 'lightweight'
  | 'ghost'
  | 'overdrive-hook'
  | 'sleight-of-hand'
  | 'steady-aim'
  | 'demolitionist'
  | 'quick-fix'
  | 'flak-jacket'
  | 'hardline';

export interface PerkSelection {
  mobility: PerkId;
  handling: PerkId;
  survivor: PerkId;
}

export type StreakId = 'uav' | 'turret' | 'orbital';

export interface TurretState {
  id: string;
  ownerId: string;
  team: TeamId;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  expiresAt: number;
}

export interface OrbitalStrikeState {
  id: string;
  ownerId: string;
  team: TeamId;
  x: number;
  y: number;
  z: number;
  impactAt: number;
  expiresAt: number;
}

export type BlockMaterialType =
  | 'concrete'
  | 'steel'
  | 'container-blue'
  | 'container-red'
  | 'container-amber'
  | 'sandstone'
  | 'tile-white'
  | 'tile-dark'
  | 'asphalt'
  | 'wood'
  | 'glass'
  | 'trim-amber'
  | 'trim-blue'
  | 'trim-red'
  | 'grass'
  | 'metal-dark';

export interface ArenaBlock {
  id?: string;
  x: number;
  y: number; // bottom Y
  z: number;
  w: number;
  h: number;
  d: number;
  mat: BlockMaterialType;
  collidable?: boolean;
  destructible?: boolean;
  maxHp?: number;
  rotY?: number;
  label?: string;
}

export interface SpawnPoint {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface ArenaSpec {
  id: string;
  name: string;
  sizeClass: 'compact' | 'large';
  supportedModes: GameMode[];
  tagline: string;
  skyTop: string;
  skyHorizon: string;
  fogColor: string;
  fogNear: number;
  fogFar: number;
  sunColor: string;
  sunIntensity: number;
  sunPos: [number, number, number];
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  groundColor: string;
  groundMat: BlockMaterialType;
  halfW: number;
  halfD: number;
  blocks: ArenaBlock[];
  spawnsBlue: SpawnPoint[];
  spawnsRed: SpawnPoint[];
  spawnsFfa: SpawnPoint[];
  suddenDeathRadius: number;
  accentHex: string;
}

export interface PlayerStats {
  wins: number;
  losses: number;
  eliminations: number;
  deaths: number;
  headshots: number;
  damageDealt: number;
  matchesPlayed: number;
  winStreak: number;
  bestStreak: number;
}

export interface DailyChallenge {
  id: string;
  title: string;
  description: string;
  metric: 'eliminations' | 'headshots' | 'wins' | 'matches' | 'damage' | 'rounds';
  target: number;
  progress: number;
  rewardKeys: number;
  rewardXp: number;
  claimed: boolean;
}

export interface WeeklyMission {
  id: string;
  title: string;
  description: string;
  metric: 'eliminations' | 'headshots' | 'wins' | 'matches' | 'damage' | 'rounds';
  target: number;
  progress: number;
  rewardBpXp: number;
  rewardKeys: number;
  claimed: boolean;
}

export interface BattlePassReward {
  kind: 'keys' | 'xp' | 'skin' | 'char-skin' | 'finisher';
  label: string;
  amount?: number;
  itemId?: string;
  rarity: SkinRarity;
}

export interface BattlePassTier {
  tier: number;
  xpRequired: number;
  free: BattlePassReward;
  premium: BattlePassReward;
}

export interface BattlePassState {
  seasonId: string;
  xp: number;
  premium: boolean;
  claimedFree: number[];
  claimedPremium: number[];
  weekKey: string;
  weeklyMissions: WeeklyMission[];
}

export interface WeaponMasteryEntry {
  kills: number;
  headshots: number;
  damage: number;
  xp: number;
}

export interface PlayerProfile {
  uid: string;
  callsign: string;
  level: number;
  xp: number;
  keys: number;
  prestige?: number;
  mmr?: number;
  rankedWins?: number;
  rankedMatches?: number;
  rankedPeakMmr?: number;
  weaponMastery?: Record<string, WeaponMasteryEntry>;
  loadout: LoadoutSelection;
  skins: SkinSelection;
  weaponAttachments?: Record<string, WeaponAttachmentSelection>;
  unlockedAttachments?: string[];
  perks?: PerkSelection;
  unlockedPerks?: string[];
  unlockedWeapons: string[];
  unlockedSkins: string[];
  equippedFinisher?: string;
  unlockedFinishers?: string[];
  equippedCharSkin?: string;
  unlockedCharSkins?: string[];
  battlePass?: BattlePassState;
  stats: PlayerStats;
  challengeDay: string;
  challenges: DailyChallenge[];
  isGuest?: boolean;
  updatedAt?: string;
}

export interface PlayerSettings {
  sensitivity: number;
  fov: number;
  volume: number;
  crosshairStyle: 'cross' | 'dot' | 't-shape' | 'bracket';
  crosshairColor: string;
  invertY: boolean;
  showDamageNumbers: boolean;
  touchControls?: 'auto' | 'on' | 'off';
  autoFire?: boolean;
  aimAssist?: 'auto' | 'on' | 'off';
}

export interface LeaderboardEntry {
  uid: string;
  callsign: string;
  mmr: number;
  rankTier: string;
  prestige: number;
  level: number;
  wins: number;
  eliminations: number;
  winStreak: number;
}

export interface FriendRelation {
  id: string;
  users: string[];
  profiles: Record<string, string>;
  requesterId: string;
  addresseeId: string;
  status: 'pending' | 'accepted';
}

export interface PartyMember {
  id: string;
  callsign: string;
  ready: boolean;
  mmr: number;
  prestige: number;
}

export interface PartyState {
  partyCode: string;
  leaderId: string;
  members: PartyMember[];
}

export interface MatchRecord {
  id: string;
  mode: GameMode;
  mapId: string;
  mapName: string;
  result: 'win' | 'loss' | 'draw';
  scoreFor: number;
  scoreAgainst: number;
  eliminations: number;
  deaths: number;
  headshots: number;
  damage: number;
  xpEarned: number;
  keysEarned: number;
  playedAt: string;
}

// --- Network & Match State Types ---

export interface NetPlayerState {
  id: string;
  callsign: string;
  team: TeamId;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  crouching: boolean;
  sliding: boolean;
  weaponId: string;
  skinId: string;
  loadout: LoadoutSelection;
  skins: SkinSelection;
  attachments?: Record<string, WeaponAttachmentSelection>;
  perks?: PerkSelection;
  ready: boolean;
  isBot?: boolean;
  connected: boolean;
  kills: number;
  deaths: number;
  damage: number;
  headshots: number;
  gunTier?: number;
  mmr?: number;
  prestige?: number;
}

export interface KothHillState {
  x: number;
  y: number;
  z: number;
  radius: number;
  owner: TeamId | 'neutral';
  contested: boolean;
  rotatesInSec: number;
  index: number;
}

export interface LobbySettings {
  roundsToWin: number;
  scoreLimit: number;
  roundTimeSec: number;
  allowSwaps: boolean;
  botFill: boolean;
  botDifficulty: BotDifficulty;
  selectedMapId: string | null;
  bannedWeapons: string[];
}

export interface KillFeedEvent {
  id: string;
  killerId: string;
  killerName: string;
  killerTeam: TeamId;
  victimId: string;
  victimName: string;
  victimTeam: TeamId;
  weaponName: string;
  headshot: boolean;
  timestamp: number;
}

export interface ActiveProjectile {
  id: string;
  ownerId: string;
  team: TeamId;
  weaponId: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  detonateAt: number;
}

export interface RoomSnapshot {
  roomCode: string;
  mode: GameMode;
  isPrivate: boolean;
  hostId: string;
  phase: MatchPhase;
  mapId: string;
  mapOptions: string[];
  mapVotes: Record<string, string>; // playerId -> mapId
  settings: LobbySettings;
  players: NetPlayerState[];
  roundNumber: number;
  scoreBlue: number;
  scoreRed: number;
  timeRemainingSec: number;
  suddenDeathRadius: number;
  winnerTeam: TeamId | 'draw' | null;
  winnerPlayerId: string | null;
  roundReason: string;
  bannedWeapons: string[];
  killFeed: KillFeedEvent[];
  projectiles: ActiveProjectile[];
  kothHill?: KothHillState | null;
  destroyedBlocks?: string[];
  turrets?: TurretState[];
  orbitalStrikes?: OrbitalStrikeState[];
  uavUntilBlue?: number;
  uavUntilRed?: number;
  uavUntilPlayers?: Record<string, number>;
  serverTime: number;
}

export type QueueMode = '1v1' | '2v2' | 'ranked-1v1' | 'ranked-2v2' | 'tdm' | 'ffa' | 'gun-game' | 'koth';

export type ClientMessage =
  | {
      type: 'auth:identify';
      playerId: string;
      callsign: string;
      loadout: LoadoutSelection;
      skins: SkinSelection;
      attachments?: Record<string, WeaponAttachmentSelection>;
      perks?: PerkSelection;
      mmr?: number;
      prestige?: number;
      reconnectToken?: string;
    }
  | { type: 'queue:join'; mode: QueueMode }
  | { type: 'queue:leave' }
  | { type: 'lobby:create'; mode: GameMode; settings?: Partial<LobbySettings> }
  | { type: 'lobby:join'; roomCode: string }
  | { type: 'lobby:leave' }
  | { type: 'lobby:ready'; ready: boolean }
  | { type: 'lobby:switchTeam'; team: TeamId }
  | { type: 'lobby:updateSettings'; settings: Partial<LobbySettings> }
  | { type: 'lobby:voteMap'; mapId: string }
  | { type: 'lobby:start' }
  | {
      type: 'lobby:loadout';
      loadout: LoadoutSelection;
      skins: SkinSelection;
      attachments?: Record<string, WeaponAttachmentSelection>;
      perks?: PerkSelection;
    }
  | { type: 'party:create' }
  | { type: 'party:join'; partyCode: string }
  | { type: 'party:leave' }
  | { type: 'party:ready'; ready: boolean }
  | { type: 'party:inviteFriend'; targetPlayerId: string }
  | { type: 'party:kick'; targetPlayerId: string }
  | { type: 'party:queue'; mode: QueueMode }
  | { type: 'party:createCustom'; mode: GameMode }
  | { type: 'friends:checkOnline'; ids: string[] }
  | { type: 'combat:move'; x: number; y: number; z: number; yaw: number; pitch: number; crouching: boolean; sliding: boolean; weaponId: string }
  | { type: 'combat:fire'; origin: [number, number, number]; dir: [number, number, number]; slot: WeaponSlot; weaponId: string; ads: boolean }
  | { type: 'combat:melee'; origin: [number, number, number]; dir: [number, number, number]; weaponId: string }
  | { type: 'combat:throw'; origin: [number, number, number]; dir: [number, number, number]; weaponId: string }
  | { type: 'combat:reload'; weaponId: string }
  | { type: 'combat:streak'; streak: StreakId; target?: [number, number, number] }
  | { type: 'match:rematch' };

export type ServerMessage =
  | { type: 'auth:ok'; playerId: string; reconnectToken: string; activeRoomCode?: string }
  | { type: 'queue:status'; mode: string | null; position: number; needed: number; elapsedSec: number }
  | { type: 'room:snapshot'; room: RoomSnapshot }
  | { type: 'room:closed'; reason: string }
  | { type: 'party:snapshot'; party: PartyState | null }
  | { type: 'party:inviteReceived'; partyCode: string; fromId: string; fromCallsign: string }
  | { type: 'friends:onlineList'; online: Record<string, 'online' | 'in-lobby' | 'in-match'> }
  | { type: 'combat:shot'; shooterId: string; origin: [number, number, number]; endPoints: [number, number, number][]; weaponId: string; suppressed?: boolean }
  | { type: 'combat:hit'; shooterId: string; targetId: string; damage: number; headshot: boolean; remainingHp: number; fatal: boolean; hitPoint: [number, number, number] }
  | { type: 'combat:blockDestroyed'; blockId: string; x: number; y: number; z: number }
  | { type: 'combat:streakTriggered'; playerId: string; callsign: string; team: TeamId; streak: StreakId; x: number; y: number; z: number }
  | { type: 'combat:explosion'; id: string; weaponId: string; x: number; y: number; z: number; radius: number; ownerId: string }
  | { type: 'combat:blind'; durationMs: number }
  | { type: 'combat:impulse'; vx: number; vy: number; vz: number }
  | { type: 'combat:kill'; event: KillFeedEvent }
  | { type: 'match:reward'; result: 'win' | 'loss' | 'draw'; scoreFor: number; scoreAgainst: number; eliminations: number; deaths: number; headshots: number; damage: number; xpEarned: number; keysEarned: number; mapId: string; mode: GameMode; mmrDelta?: number; newMmr?: number }
  | { type: 'error'; message: string };
