import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { gameNetwork } from '../services/network';
import { getArenaById } from '../shared/maps';
import { hasLineOfSight, raycastArena, raycastPlayerHitbox, resolvePlayerPhysics, stepProjectile } from '../shared/physics';
import { calculateMatchRewards } from '../shared/progression';
import type {
  ActiveProjectile,
  ArenaSpec,
  BotDifficulty,
  GameMode,
  HubInteractPrompt,
  KillFeedEvent,
  LoadoutSelection,
  MatchPhase,
  NetPlayerState,
  PlayerProfile,
  PlayerSettings,
  RoomSnapshot,
  ServerMessage,
  SkinSelection,
  TeamId,
  WeaponSlot,
  WeaponSpec,
} from '../shared/types';
import {
  computeWeaponDamage,
  DEFAULT_LOADOUT,
  DEFAULT_SKINS,
  getFinisherById,
  getSkinById,
  getWeaponById,
  MAX_PLAYER_HP,
  PLAYER_CROUCH_EYE_HEIGHT,
  PLAYER_EYE_HEIGHT,
  WEAPONS,
} from '../shared/weapons';
import { soundEngine } from './audio';
import { buildHubProps, drawLeaderboardCanvas, type HubSceneHandle } from './hubProps';
import { buildCharacterRig, buildWeaponModel, type CharacterRig } from './models';
import { createMaterialLibrary, type MaterialLibrary } from './textures';

export interface FloatingDamage {
  id: number;
  amount: number;
  headshot: boolean;
  x: number; // % screen X
  y: number; // % screen Y
  createdAt: number;
}

export interface HudState {
  active: boolean;
  mode: GameMode | 'menu';
  phase: MatchPhase;
  pointerLocked: boolean;
  hp: number;
  maxHp: number;
  alive: boolean;
  scoreBlue: number;
  scoreRed: number;
  roundsToWin: number;
  roundNumber: number;
  timeRemainingSec: number;
  suddenDeath: boolean;
  winnerTeam: TeamId | 'draw' | null;
  roundReason: string;
  mapId: string;
  mapName: string;
  activeSlot: WeaponSlot;
  activeWeaponId: string;
  activeWeaponName: string;
  ammo: number;
  magSize: number;
  reserveAmmo: number;
  reloading: boolean;
  reloadProgress: number;
  ads: boolean;
  isScoped: boolean;
  opticType: 'sniper' | 'acog' | 'holo' | 'iron' | null;
  scopeZoom: number;
  canCycleZoom: boolean;
  sliding: boolean;
  sprinting: boolean;
  spreadPx: number;
  hitmarkerAt: number;
  hitmarkerHeadshot: boolean;
  hurtAt: number;
  hurtAngleRad: number;
  blindOpacity: number;
  killFeed: KillFeedEvent[];
  damageNumbers: FloatingDamage[];
  players: NetPlayerState[];
  localPlayerId: string;
  kills: number;
  deaths: number;
  headshots: number;
  damageDealt: number;
  loadout: LoadoutSelection;
  skins: SkinSelection;
  inHub: boolean;
  hubPrompt: HubInteractPrompt | null;
  killStreak: number;
  killStreakLabel: string;
  killStreakAt: number;
  inspecting: boolean;
  rangeWeaponId: string | null;
  rangeWeaponName: string | null;
  practiceResult: null | {
    result: 'win' | 'loss' | 'draw';
    scoreFor: number;
    scoreAgainst: number;
    eliminations: number;
    deaths: number;
    headshots: number;
    damage: number;
    xpEarned: number;
    keysEarned: number;
    mapId: string;
    mode: GameMode;
  };
}

interface TracerFX {
  line: THREE.Line;
  mat: THREE.LineBasicMaterial;
  expiresAt: number;
}

interface ParticleBurst {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  expiresAt: number;
  scaleRate: number;
}

interface LocalBot {
  id: string;
  callsign: string;
  team: TeamId;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  yaw: number;
  pitch: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  crouching: boolean;
  grounded: boolean;
  weaponId: string;
  skinId: string;
  kills: number;
  deaths: number;
  damage: number;
  headshots: number;
  strafeDir: number;
  strafeTimer: number;
  fireTimer: number;
  walkPhase: number;
  hitFlashAt: number;
  rig: CharacterRig;
}

// Pre-allocated math helpers (zero GC inside animation loop)
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _vec3C = new THREE.Vector3();
const _dirVec = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class BlockfrontEngine {
  private container: HTMLElement;
  private onHudUpdate: (state: HudState) => void;
  private onMatchComplete?: (payload: NonNullable<HudState['practiceResult']>) => void;
  private onHubAction?: (action: HubInteractPrompt['action']) => void;

  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private viewmodelGroup: THREE.Group;
  private currentWeaponObj: THREE.Group | null = null;
  private muzzleLocalOffset = new THREE.Vector3(0, 0.04, -0.6);
  private adsLocalOffset = new THREE.Vector3(0, -0.105, -0.25);
  private muzzleFlashMesh: THREE.Mesh;
  private muzzleFlashLight: THREE.PointLight;
  private arenaGroup: THREE.Group;
  private actorsGroup: THREE.Group;
  private fxGroup: THREE.Group;
  private hubHandle: HubSceneHandle | null = null;
  private zoneMesh: THREE.Mesh;
  private matLib: MaterialLibrary;

  private frameId = 0;
  private disposed = false;
  private lastTime = performance.now();
  private hudEmitAccum = 0;
  private menuOrbitAngle = 0;
  private speedBoostUntil = 0;

  // Game mode state
  private engineMode: 'menu' | 'hub' | 'practice' | 'online' = 'menu';
  private matchMode: GameMode = 'practice';
  private botDifficulty: BotDifficulty = 'skilled';
  private practiceTeamSize = 1;
  private arena: ArenaSpec = getArenaById('hub-lobby');
  private phase: MatchPhase = 'playing';
  private phaseTimer = 0;
  private roundNumber = 1;
  private scoreBlue = 0;
  private scoreRed = 0;
  private roundsToWin = 5;
  private roundTimeSec = 90;
  private timeRemainingSec = 90;
  private suddenDeathRadius = 24;
  private winnerTeam: TeamId | 'draw' | null = null;
  private roundReason = '';
  private lastCountdownSec = 4;

  // Local player identity & loadout
  private localPlayerId = 'guest';
  private localCallsign = 'Operator';
  private localTeam: TeamId = 'blue';
  private loadout: LoadoutSelection = { ...DEFAULT_LOADOUT };
  private skins: SkinSelection = { ...DEFAULT_SKINS };
  private settings: PlayerSettings = {
    sensitivity: 1.0,
    fov: 78,
    volume: 0.7,
    crosshairStyle: 'cross',
    crosshairColor: '#22c55e',
    invertY: false,
    showDamageNumbers: true,
  };

  // Local player kinematics
  private playerPos = new THREE.Vector3(0, 0, -18);
  private playerVel = new THREE.Vector3();
  private yaw = 0;
  private pitch = 0;
  private recoilPitch = 0;
  private recoilYaw = 0;
  private grounded = true;
  private crouching = false;
  private sliding = false;
  private slideTimer = 0;
  private slideCooldown = 0;
  private slideDir = new THREE.Vector3();
  private sprinting = false;
  private hp = MAX_PLAYER_HP;
  private alive = true;
  private eyeHeightCurrent = PLAYER_EYE_HEIGHT;
  private walkPhase = 0;
  private footstepTimer = 0;
  private cameraRoll = 0;
  private localKills = 0;
  private localDeaths = 0;
  private localHeadshots = 0;
  private localDamage = 0;

  // Weapon state
  private activeSlot: WeaponSlot = 'primary';
  private prevSlot: WeaponSlot = 'secondary';
  private slotAmmo: Record<WeaponSlot, number> = { primary: 28, secondary: 15, melee: 1, utility: 2 };
  private slotReserve: Record<WeaponSlot, number> = { primary: 140, secondary: 90, melee: -1, utility: 0 };
  private fireCooldown = 0;
  private reloading = false;
  private reloadElapsed = 0;
  private ads = false;
  private adsToggle = false;
  private scopeZoomIndex = 0;
  private scopeSwayPhase = 0;
  private lastEmittedAds = false;
  private lastEmittedScoped = false;
  private lastEmittedZoomIdx = 0;
  private weaponKick = 0;
  private weaponSwing = 0;
  private inspectTimer = 0;
  private inspectDuration = 1.65;
  private inspectSecret = false;
  private quickMeleeReturnTimer = 0;
  private quickMeleePrevSlot: WeaponSlot = 'primary';
  private jumpPadCooldown = 0;
  private muzzleFlashTimer = 0;
  private mouseDownLeft = false;
  private mouseDownRight = false;

  // Hub & Cosmetics state
  private profileSnapshot: PlayerProfile | null = null;
  private equippedFinisherId = 'prism-shatter';
  private hubPrompt: HubInteractPrompt | null = null;
  private hubTestWeaponId: string | null = null;
  private hubTestIdx = 0;

  // Feedback
  private hitmarkerAt = 0;
  private hitmarkerHeadshot = false;
  private hurtAt = 0;
  private hurtAngleRad = 0;
  private blindUntil = 0;
  private killStreak = 0;
  private killStreakLabel = '';
  private killStreakAt = 0;
  private killFeed: KillFeedEvent[] = [];
  private damageNumbers: FloatingDamage[] = [];
  private damageSeq = 0;
  private practiceResult: HudState['practiceResult'] = null;

  // Input state
  private keys = new Set<string>();
  private pointerLocked = false;
  private lastPointerLockExitAt = 0;
  private pointerLockRetryTimer: number | null = null;

  // Bots (practice) & Remote Players (online)
  private bots: LocalBot[] = [];
  private remoteRigs = new Map<string, { rig: CharacterRig; targetPos: THREE.Vector3; targetYaw: number; state: NetPlayerState; walkPhase: number; hitFlashAt: number }>();
  private projectileMeshes = new Map<string, THREE.Mesh>();
  private localProjectiles: ActiveProjectile[] = [];
  private tracers: TracerFX[] = [];
  private bursts: ParticleBurst[] = [];
  private lastOnlineSnapshot: RoomSnapshot | null = null;
  private lastNetMoveAt = 0;
  private unsubNet: (() => void) | null = null;

  constructor(
    container: HTMLElement,
    onHudUpdate: (state: HudState) => void,
    onMatchComplete?: (payload: NonNullable<HudState['practiceResult']>) => void,
    onHubAction?: (action: HubInteractPrompt['action']) => void
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.onMatchComplete = onMatchComplete;
    this.onHubAction = onHubAction;
    this.isSoftwareGl = detectSoftwareGl();

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      this.settings.fov,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.06,
      280
    );
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    container.appendChild(this.renderer.domElement);

    // Mandatory studio environment map for crisp metallic reflections on wraps & steel
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.matLib = createMaterialLibrary(this.renderer);
    this.arenaGroup = new THREE.Group();
    this.actorsGroup = new THREE.Group();
    this.fxGroup = new THREE.Group();
    this.scene.add(this.arenaGroup, this.actorsGroup, this.fxGroup);

    // Sudden Death shrinking cylinder indicator
    const zoneGeo = new THREE.CylinderGeometry(1, 1, 14, 32, 1, true);
    const zoneMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.zoneMesh = new THREE.Mesh(zoneGeo, zoneMat);
    this.zoneMesh.position.y = 7;
    this.zoneMesh.visible = false;
    this.scene.add(this.zoneMesh);

    // First-person weapon viewmodel attached to camera
    this.viewmodelGroup = new THREE.Group();
    this.viewmodelGroup.position.set(0.24, -0.22, -0.34);
    this.camera.add(this.viewmodelGroup);

    // Muzzle flash sprite + point light
    this.muzzleFlashMesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.08, 0),
      new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.92 })
    );
    this.muzzleFlashMesh.visible = false;
    this.viewmodelGroup.add(this.muzzleFlashMesh);

    this.muzzleFlashLight = new THREE.PointLight(0xfbbf24, 0, 8);
    this.viewmodelGroup.add(this.muzzleFlashLight);

    this.loadArena('hub-lobby');
    this.equipSlot('primary', true);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.lastTime = performance.now();
    this.tick();
  }

  public setIdentity(playerId: string, callsign: string, loadout: LoadoutSelection, skins: SkinSelection, profile?: PlayerProfile) {
    this.localPlayerId = playerId;
    this.localCallsign = callsign;
    this.loadout = { ...loadout };
    this.skins = { ...skins };
    if (profile) {
      this.profileSnapshot = profile;
      this.equippedFinisherId = profile.equippedFinisher ?? 'prism-shatter';
      if (this.hubHandle) {
        drawLeaderboardCanvas(this.hubHandle.leaderboardCanvas, profile);
        this.hubHandle.leaderboardTex.needsUpdate = true;
      }
    }
    this.rebuildViewmodel();
  }

  public setFinisher(finisherId: string) {
    this.equippedFinisherId = finisherId;
  }

  public setSettings(settings: PlayerSettings) {
    this.settings = { ...settings };
    soundEngine.volume = settings.volume;
  }

  public showMenuArena(mapId = 'hub-lobby') {
    this.engineMode = 'menu';
    this.hubPrompt = null;
    this.hubTestWeaponId = null;
    this.exitPointerLock();
    this.clearMatchEntities();
    this.loadArena(mapId);
    this.viewmodelGroup.visible = false;
    this.zoneMesh.visible = false;
    this.ads = false;
    this.adsToggle = false;
    this.mouseDownRight = false;
    this.scopeZoomIndex = 0;
    this.inspectTimer = 0;
    this.camera.fov = this.settings.fov;
    this.camera.updateProjectionMatrix();
    this.emitHud();
  }

  public enterHubLobby() {
    soundEngine.unlock();
    this.engineMode = 'hub';
    this.phase = 'playing';
    this.alive = true;
    this.hp = MAX_PLAYER_HP;
    this.killStreak = 0;
    this.hubPrompt = null;
    this.hubTestWeaponId = null;
    this.detachNetworkListener();
    this.clearMatchEntities();
    this.loadArena('hub-lobby');
    const sp = this.arena.spawnsBlue[0];
    this.playerPos.set(sp.x, sp.y, sp.z);
    this.playerVel.set(0, 0, 0);
    this.yaw = 0;
    this.pitch = 0;
    this.resetRoundAmmo();
    this.viewmodelGroup.visible = true;
    this.zoneMesh.visible = false;
    this.equipSlot('primary', true);
    this.requestPointerLock();
    this.emitHud();
  }

  public setHubTestWeapon(weaponId: string | null) {
    if (this.engineMode !== 'hub') return;
    this.hubTestWeaponId = weaponId;
    if (weaponId) {
      const idx = WEAPONS.findIndex((w) => w.id === weaponId);
      if (idx >= 0) this.hubTestIdx = idx;
      const w = getWeaponById(weaponId);
      this.activeSlot = w.slot;
      this.slotAmmo[w.slot] = w.magSize;
      this.slotReserve[w.slot] = w.slot === 'melee' ? -1 : Math.max(w.magSize * 4, 60);
    }
    this.reloading = false;
    this.ads = false;
    this.adsToggle = false;
    this.scopeZoomIndex = 0;
    this.inspectTimer = 0;
    soundEngine.playUiClick();
    this.rebuildViewmodel();
    this.emitHud();
  }

  public cycleHubTestWeapon(dir = 1) {
    if (this.engineMode !== 'hub') return;
    this.hubTestIdx = (this.hubTestIdx + dir + WEAPONS.length) % WEAPONS.length;
    this.setHubTestWeapon(WEAPONS[this.hubTestIdx].id);
  }

  public triggerInspect() {
    const w = this.getActiveWeapon();
    if (this.ads && w.isScoped) return;
    if (this.reloading || this.weaponSwing > 0.25) return;
    this.inspectSecret = Math.random() < 0.14;
    this.inspectDuration = this.inspectSecret ? 2.15 : 1.55;
    this.inspectTimer = this.inspectDuration;
    soundEngine.playInspect();
  }

  public startPractice(opts: {
    mapId: string;
    difficulty: BotDifficulty;
    teamSize: 1 | 2;
    loadout: LoadoutSelection;
    skins: SkinSelection;
  }) {
    soundEngine.unlock();
    this.engineMode = 'practice';
    this.matchMode = 'practice';
    this.botDifficulty = opts.difficulty;
    this.practiceTeamSize = opts.teamSize;
    this.loadout = { ...opts.loadout };
    this.skins = { ...opts.skins };
    this.localTeam = 'blue';
    this.roundsToWin = 5;
    this.roundTimeSec = 90;
    this.roundNumber = 1;
    this.scoreBlue = 0;
    this.scoreRed = 0;
    this.localKills = 0;
    this.localDeaths = 0;
    this.localHeadshots = 0;
    this.localDamage = 0;
    this.killFeed = [];
    this.damageNumbers = [];
    this.practiceResult = null;
    this.winnerTeam = null;
    this.roundReason = '';
    this.killStreak = 0;
    this.killStreakLabel = '';
    this.hubTestWeaponId = null;
    this.hubPrompt = null;

    this.detachNetworkListener();
    this.clearMatchEntities();
    this.loadArena(opts.mapId);
    this.viewmodelGroup.visible = true;
    this.spawnPracticeActors();
    this.resetRoundAmmo();
    this.equipSlot('primary', true);
    this.phase = 'weapon-pick';
    this.phaseTimer = 15.0;
    this.lastCountdownSec = 4;
    this.timeRemainingSec = 15.0;
    this.suddenDeathRadius = this.arena.suddenDeathRadius;
    this.exitPointerLock();
    this.emitHud();
  }

  public updateLoadout(loadout: LoadoutSelection, skins: SkinSelection) {
    this.loadout = { ...loadout };
    this.skins = { ...skins };
    this.resetRoundAmmo();
    this.equipSlot(this.activeSlot, true);
    this.emitHud();
  }

  public lockInWeaponPick() {
    if (this.engineMode !== 'practice' || this.phase !== 'weapon-pick') return;
    soundEngine.playCountdownTick(false);
    this.phase = 'countdown';
    this.phaseTimer = 3.0;
    this.lastCountdownSec = 4;
    this.timeRemainingSec = this.roundTimeSec;
    this.resetRoundAmmo();
    this.equipSlot('primary', true);
    this.requestPointerLock();
    this.emitHud();
  }

  public startOnlineMatch(snapshot: RoomSnapshot) {
    soundEngine.unlock();
    this.engineMode = 'online';
    this.matchMode = snapshot.mode;
    this.lastOnlineSnapshot = snapshot;
    this.loadArena(snapshot.mapId);
    this.viewmodelGroup.visible = true;
    this.clearMatchEntities();
    this.killFeed = [...snapshot.killFeed];
    this.damageNumbers = [];
    this.practiceResult = null;
    this.roundsToWin = snapshot.settings.roundsToWin;
    this.roundTimeSec = snapshot.settings.roundTimeSec;

    const me = snapshot.players.find((p) => p.id === this.localPlayerId);
    if (me) {
      this.localTeam = me.team;
      this.loadout = { ...me.loadout };
      this.skins = { ...me.skins };
      this.playerPos.set(me.x, me.y, me.z);
      this.yaw = me.yaw;
      this.pitch = me.pitch;
      this.hp = me.hp;
      this.alive = me.alive;
    }

    this.resetRoundAmmo();
    this.equipSlot('primary', true);
    this.attachNetworkListener();
    this.syncOnlineSnapshot(snapshot);
    this.requestPointerLock();
    this.emitHud();
  }

  private clearPointerLockRetry() {
    if (this.pointerLockRetryTimer !== null) {
      window.clearTimeout(this.pointerLockRetryTimer);
      this.pointerLockRetryTimer = null;
    }
  }

  public requestPointerLock(allowCooldownRetry = true) {
    if (this.disposed || this.engineMode === 'menu') return;
    if (document.pointerLockElement === this.renderer.domElement) return;
    this.clearPointerLockRetry();

    const tryAcquire = (canRetry: boolean) => {
      if (this.disposed || this.engineMode === 'menu' || this.pointerLocked) return;
      if ((this.engineMode === 'practice' || this.engineMode === 'online') && (this.phase === 'weapon-pick' || this.phase === 'match-end')) {
        return;
      }
      try {
        const res = this.renderer.domElement.requestPointerLock?.() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {
            const elapsed = performance.now() - this.lastPointerLockExitAt;
            if (canRetry && elapsed < 1400) {
              const waitMs = Math.max(180, Math.ceil(1350 - elapsed));
              this.clearPointerLockRetry();
              this.pointerLockRetryTimer = window.setTimeout(() => {
                this.pointerLockRetryTimer = null;
                tryAcquire(false);
              }, waitMs);
            }
          });
        }
      } catch {
        // iFrame / browser pointer lock cooldown fallback silently ignored
      }
    };

    tryAcquire(allowCooldownRetry);
  }

  public exitPointerLock() {
    this.clearPointerLockRetry();
    try {
      if (document.pointerLockElement) {
        this.lastPointerLockExitAt = performance.now();
        document.exitPointerLock?.();
      }
    } catch {
      // ignore
    }
  }

  private detachNetworkListener() {
    this.unsubNet?.();
    this.unsubNet = null;
  }

  private attachNetworkListener() {
    this.detachNetworkListener();
    this.unsubNet = gameNetwork.onMessage((msg: ServerMessage) => {
      if (this.engineMode !== 'online') return;
      if (msg.type === 'room:snapshot') {
        this.syncOnlineSnapshot(msg.room);
      } else if (msg.type === 'combat:shot') {
        if (msg.shooterId !== this.localPlayerId) {
          const w = getWeaponById(msg.weaponId);
          soundEngine.playShot(w.category, true);
          const origin = new THREE.Vector3(...msg.origin);
          msg.endPoints.forEach((ep) => this.spawnTracer(origin, new THREE.Vector3(...ep), 0xfbbf24));
        }
      } else if (msg.type === 'combat:hit') {
        if (msg.shooterId === this.localPlayerId) {
          this.hitmarkerAt = performance.now();
          this.hitmarkerHeadshot = msg.headshot;
          soundEngine.playHitmarker(msg.headshot);
          if (msg.fatal) {
            this.recordKillStreak();
            this.spawnFinisherEffect(new THREE.Vector3(...msg.hitPoint), this.equippedFinisherId);
            soundEngine.playElimination();
          }
          if (this.settings.showDamageNumbers) {
            this.spawnDamageNumber(msg.damage, msg.headshot, new THREE.Vector3(...msg.hitPoint));
          }
        }
        if (msg.targetId === this.localPlayerId) {
          this.hurtAt = performance.now();
          soundEngine.playHurt();
        }
        const remote = this.remoteRigs.get(msg.targetId);
        if (remote) remote.hitFlashAt = performance.now();
        this.spawnImpactSpark(new THREE.Vector3(...msg.hitPoint), msg.headshot ? 0xf59e0b : 0xef4444);
      } else if (msg.type === 'combat:explosion') {
        const w = getWeaponById(msg.weaponId);
        soundEngine.playExplosion(w.category === 'flash');
        this.spawnExplosionVisual(new THREE.Vector3(msg.x, msg.y, msg.z), msg.radius, w.category === 'flash' ? 0xffffff : 0xf97316);
      } else if (msg.type === 'combat:blind') {
        this.blindUntil = Math.max(this.blindUntil, performance.now() + msg.durationMs);
      } else if (msg.type === 'combat:impulse') {
        this.playerVel.x += msg.vx;
        this.playerVel.y = Math.max(this.playerVel.y, msg.vy);
        this.playerVel.z += msg.vz;
        this.grounded = false;
      } else if (msg.type === 'combat:kill') {
        this.killFeed = [...this.killFeed.slice(-4), msg.event];
      } else if (msg.type === 'match:reward') {
        this.practiceResult = {
          result: msg.result,
          scoreFor: msg.scoreFor,
          scoreAgainst: msg.scoreAgainst,
          eliminations: msg.eliminations,
          deaths: msg.deaths,
          headshots: msg.headshots,
          damage: msg.damage,
          xpEarned: msg.xpEarned,
          keysEarned: msg.keysEarned,
          mapId: msg.mapId,
          mode: msg.mode,
        };
        this.exitPointerLock();
        this.onMatchComplete?.(this.practiceResult);
        this.emitHud();
      }
    });
  }

  private syncOnlineSnapshot(snap: RoomSnapshot) {
    const prevPhase = this.phase;
    this.lastOnlineSnapshot = snap;
    if (snap.mapId !== this.arena.id) {
      this.loadArena(snap.mapId);
    }

    this.phase = snap.phase;
    this.roundNumber = snap.roundNumber;
    this.scoreBlue = snap.scoreBlue;
    this.scoreRed = snap.scoreRed;
    this.roundsToWin = snap.settings.roundsToWin;
    this.timeRemainingSec = snap.timeRemainingSec;
    this.suddenDeathRadius = snap.suddenDeathRadius;
    this.winnerTeam = snap.winnerTeam;
    this.roundReason = snap.roundReason;
    this.killFeed = snap.killFeed;

    const me = snap.players.find((p) => p.id === this.localPlayerId);
    if (me) {
      this.localTeam = me.team;
      this.hp = me.hp;
      this.localKills = me.kills;
      this.localDeaths = me.deaths;
      this.localHeadshots = me.headshots;
      this.localDamage = me.damage;

      const justRespawned = !this.alive && me.alive;
      this.alive = me.alive;

      // Snap to spawn on countdown or respawn
      if ((prevPhase !== 'countdown' && snap.phase === 'countdown') || justRespawned) {
        this.playerPos.set(me.x, me.y, me.z);
        this.playerVel.set(0, 0, 0);
        this.yaw = me.yaw;
        this.pitch = 0;
        this.ads = false;
        this.adsToggle = false;
        this.scopeZoomIndex = 0;
        this.resetRoundAmmo();
      }
    }

    if (prevPhase !== 'round-end' && snap.phase === 'round-end') {
      soundEngine.playRoundEnd(snap.winnerTeam === this.localTeam);
    }

    // Reconcile remote player rigs
    const seenIds = new Set<string>();
    for (const p of snap.players) {
      if (p.id === this.localPlayerId) continue;
      seenIds.add(p.id);
      let entry = this.remoteRigs.get(p.id);
      if (!entry) {
        const w = getWeaponById(p.weaponId);
        const rig = buildCharacterRig(p.team, w, this.matLib);
        this.actorsGroup.add(rig.root);
        entry = { rig, targetPos: new THREE.Vector3(p.x, p.y, p.z), targetYaw: p.yaw, state: p, walkPhase: 0, hitFlashAt: 0 };
        rig.root.position.set(p.x, p.y, p.z);
        this.remoteRigs.set(p.id, entry);
      } else {
        entry.targetPos.set(p.x, p.y, p.z);
        entry.targetYaw = p.yaw;
        entry.state = p;
        if (entry.rig.currentWeaponId !== p.weaponId) {
          this.swapRigWeapon(entry.rig, p.weaponId);
        }
      }
      entry.rig.root.visible = p.alive;
    }
    for (const [id, entry] of this.remoteRigs.entries()) {
      if (!seenIds.has(id)) {
        this.actorsGroup.remove(entry.rig.root);
        this.remoteRigs.delete(id);
      }
    }

    // Sync active projectiles
    const seenProj = new Set<string>();
    for (const pr of snap.projectiles) {
      seenProj.add(pr.id);
      let mesh = this.projectileMeshes.get(pr.id);
      if (!mesh) {
        const w = getWeaponById(pr.weaponId);
        mesh = new THREE.Mesh(
          new THREE.BoxGeometry(0.28, 0.28, 0.28),
          new THREE.MeshStandardMaterial({ color: w.accentColor, emissive: w.accentColor, emissiveIntensity: 0.55, roughness: 0.3 })
        );
        this.fxGroup.add(mesh);
        this.projectileMeshes.set(pr.id, mesh);
      }
      mesh.position.set(pr.x, pr.y, pr.z);
    }
    for (const [id, mesh] of this.projectileMeshes.entries()) {
      if (!seenProj.has(id)) {
        this.fxGroup.remove(mesh);
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
        this.projectileMeshes.delete(id);
      }
    }
  }

  private swapRigWeapon(rig: CharacterRig, weaponId: string) {
    while (rig.weaponMount.children.length > 0) {
      rig.weaponMount.remove(rig.weaponMount.children[0]);
    }
    const built = buildWeaponModel(getWeaponById(weaponId), undefined, this.matLib);
    rig.weaponMount.add(built.group);
    rig.currentWeaponId = weaponId;
  }

  private clearMatchEntities() {
    while (this.actorsGroup.children.length > 0) {
      this.actorsGroup.remove(this.actorsGroup.children[0]);
    }
    this.bots = [];
    this.remoteRigs.clear();
    this.localProjectiles = [];
    for (const m of this.projectileMeshes.values()) {
      this.fxGroup.remove(m);
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
    this.projectileMeshes.clear();
  }

  private loadArena(mapId: string) {
    if (this.hubHandle) {
      this.arenaGroup.remove(this.hubHandle.group);
      this.hubHandle.dispose();
      this.hubHandle = null;
    }
    this.arena = getArenaById(mapId);
    while (this.arenaGroup.children.length > 0) {
      const obj = this.arenaGroup.children[0];
      this.arenaGroup.remove(obj);
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
      }
    }

    // Atmosphere: sky background + matching horizon fog
    this.scene.background = new THREE.Color(this.arena.skyHorizon);
    this.scene.fog = new THREE.Fog(this.arena.fogColor, this.arena.fogNear, this.arena.fogFar);

    // Three-point warm/cool outdoor/indoor rig
    const hemi = new THREE.HemisphereLight(this.arena.hemiSky, this.arena.hemiGround, this.arena.hemiIntensity);
    this.arenaGroup.add(hemi);

    const sun = new THREE.DirectionalLight(this.arena.sunColor, this.arena.sunIntensity);
    sun.position.set(...this.arena.sunPos);
    if (!this.isSoftwareGl) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      const d = Math.max(this.arena.halfW, this.arena.halfD) + 8;
      sun.shadow.camera.left = -d;
      sun.shadow.camera.right = d;
      sun.shadow.camera.top = d;
      sun.shadow.camera.bottom = -d;
      sun.shadow.camera.near = 2;
      sun.shadow.camera.far = 140;
      sun.shadow.bias = -0.0005;
      sun.shadow.normalBias = 0.02;
    }
    this.arenaGroup.add(sun);

    const rim = new THREE.DirectionalLight(0x93c5fd, 0.45);
    rim.position.set(-this.arena.sunPos[0], 18, -this.arena.sunPos[2]);
    this.arenaGroup.add(rim);

    // Ground slab extending well past playable perimeter so world never floats in a void
    const groundSize = Math.max(this.arena.halfW, this.arena.halfD) * 6;
    const groundMat = this.matLib.getBlockMaterial(this.arena.groundMat).clone();
    if (groundMat.map) {
      groundMat.map = groundMat.map.clone();
      groundMat.map.repeat.set(groundSize / 6, groundSize / 6);
      groundMat.map.needsUpdate = true;
    }
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(groundSize, groundSize), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = 0;
    ground.receiveShadow = true;
    this.arenaGroup.add(ground);

    // Mount signature 3D interactive Hub props when viewing or walking the Hub Lobby
    if (this.arena.id === 'hub-lobby') {
      this.hubHandle = buildHubProps(this.matLib, this.profileSnapshot);
      this.arenaGroup.add(this.hubHandle.group);
    }

    // Center court tactical stripe decal (offset Y >= 0.02 to prevent Z-fighting)
    const centerLine = new THREE.Mesh(
      new THREE.PlaneGeometry(this.arena.halfW * 1.9, 0.28),
      new THREE.MeshBasicMaterial({ color: this.arena.accentHex, transparent: true, opacity: 0.45, polygonOffset: true, polygonOffsetFactor: -1 })
    );
    centerLine.rotation.x = -Math.PI / 2;
    centerLine.position.y = 0.025;
    this.arenaGroup.add(centerLine);

    // Build all parametric arena blocks
    for (const b of this.arena.blocks) {
      const geo = new THREE.BoxGeometry(b.w, b.h, b.d);
      const baseMat = this.matLib.getBlockMaterial(b.mat);
      const mesh = new THREE.Mesh(geo, baseMat);
      mesh.position.set(b.x, b.y + b.h / 2, b.z);
      mesh.castShadow = b.collidable !== false;
      mesh.receiveShadow = true;
      this.arenaGroup.add(mesh);
    }
  }

  private spawnPracticeActors() {
    this.clearMatchEntities();
    // Place local player
    const sp = this.arena.spawnsBlue[0];
    this.playerPos.set(sp.x, sp.y, sp.z);
    this.playerVel.set(0, 0, 0);
    this.yaw = sp.yaw;
    this.pitch = 0;
    this.hp = MAX_PLAYER_HP;
    this.alive = true;
    this.reloading = false;
    this.crouching = false;
    this.sliding = false;

    const enemyNames = this.practiceTeamSize === 2 ? ['Bot-Vex', 'Bot-Koda'] : ['Bot-Vex'];
    const allyNames = this.practiceTeamSize === 2 ? ['Ally-Nox'] : [];
    const enemyWeapons = ['vanguard-ar4', 'kestrel-smg9', 'pulse-3'];

    allyNames.forEach((name, idx) => {
      const asp = this.arena.spawnsBlue[(idx + 1) % this.arena.spawnsBlue.length];
      const wId = 'vanguard-ar4';
      const rig = buildCharacterRig('blue', getWeaponById(wId), this.matLib);
      rig.root.position.set(asp.x, asp.y, asp.z);
      this.actorsGroup.add(rig.root);
      this.bots.push({
        id: `ally-${idx}`,
        callsign: name,
        team: 'blue',
        pos: new THREE.Vector3(asp.x, asp.y, asp.z),
        vel: new THREE.Vector3(),
        yaw: asp.yaw,
        pitch: 0,
        hp: MAX_PLAYER_HP,
        maxHp: MAX_PLAYER_HP,
        alive: true,
        crouching: false,
        grounded: true,
        weaponId: wId,
        skinId: 'standard-slate',
        kills: 0,
        deaths: 0,
        damage: 0,
        headshots: 0,
        strafeDir: 1,
        strafeTimer: 1.4,
        fireTimer: 0.7,
        walkPhase: 0,
        hitFlashAt: 0,
        rig,
      });
    });

    enemyNames.forEach((name, idx) => {
      const esp = this.arena.spawnsRed[idx % this.arena.spawnsRed.length];
      const wId = enemyWeapons[idx % enemyWeapons.length];
      const rig = buildCharacterRig('red', getWeaponById(wId), this.matLib);
      rig.root.position.set(esp.x, esp.y, esp.z);
      this.actorsGroup.add(rig.root);
      this.bots.push({
        id: `bot-${idx}`,
        callsign: name,
        team: 'red',
        pos: new THREE.Vector3(esp.x, esp.y, esp.z),
        vel: new THREE.Vector3(),
        yaw: esp.yaw,
        pitch: 0,
        hp: MAX_PLAYER_HP,
        maxHp: MAX_PLAYER_HP,
        alive: true,
        crouching: false,
        grounded: true,
        weaponId: wId,
        skinId: 'standard-slate',
        kills: 0,
        deaths: 0,
        damage: 0,
        headshots: 0,
        strafeDir: idx % 2 === 0 ? 1 : -1,
        strafeTimer: 1.1,
        fireTimer: 0.8,
        walkPhase: 0,
        hitFlashAt: 0,
        rig,
      });
    });
  }

  private resetPracticeRound() {
    const sp = this.arena.spawnsBlue[0];
    this.playerPos.set(sp.x, sp.y, sp.z);
    this.playerVel.set(0, 0, 0);
    this.yaw = sp.yaw;
    this.pitch = 0;
    this.hp = MAX_PLAYER_HP;
    this.alive = true;
    this.reloading = false;
    this.sliding = false;
    this.ads = false;
    this.adsToggle = false;
    this.scopeZoomIndex = 0;
    this.resetRoundAmmo();
    this.localProjectiles = [];
    for (const m of this.projectileMeshes.values()) {
      this.fxGroup.remove(m);
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
    this.projectileMeshes.clear();

    let bIdx = 1;
    let rIdx = 0;
    for (const bot of this.bots) {
      const spawn = bot.team === 'blue'
        ? this.arena.spawnsBlue[bIdx++ % this.arena.spawnsBlue.length]
        : this.arena.spawnsRed[rIdx++ % this.arena.spawnsRed.length];
      bot.pos.set(spawn.x, spawn.y, spawn.z);
      bot.vel.set(0, 0, 0);
      bot.yaw = spawn.yaw;
      bot.hp = MAX_PLAYER_HP;
      bot.alive = true;
      bot.rig.root.visible = true;
      bot.fireTimer = 0.7;
    }

    this.phase = 'countdown';
    this.phaseTimer = 3.0;
    this.lastCountdownSec = 4;
    this.timeRemainingSec = this.roundTimeSec;
    this.suddenDeathRadius = this.arena.suddenDeathRadius;
    this.roundReason = '';
    this.emitHud();
  }

  private resetRoundAmmo() {
    (['primary', 'secondary', 'melee', 'utility'] as WeaponSlot[]).forEach((slot) => {
      const w = getWeaponById(this.loadout[slot]);
      this.slotAmmo[slot] = w.magSize;
      this.slotReserve[slot] = w.reserveAmmo;
    });
    this.reloading = false;
    this.reloadElapsed = 0;
  }

  private getActiveWeapon(): WeaponSpec {
    if (this.engineMode === 'hub' && this.hubTestWeaponId) {
      return getWeaponById(this.hubTestWeaponId);
    }
    return getWeaponById(this.loadout[this.activeSlot]);
  }

  public equipSlot(slot: WeaponSlot, instant = false) {
    if (slot !== this.activeSlot) {
      this.prevSlot = this.activeSlot;
    }
    if (this.engineMode === 'hub') {
      this.hubTestWeaponId = null;
    }
    this.activeSlot = slot;
    this.reloading = false;
    this.reloadElapsed = 0;
    this.ads = false;
    this.adsToggle = false;
    this.scopeZoomIndex = 0;
    this.inspectTimer = 0;
    if (!instant) soundEngine.playUiClick();
    this.rebuildViewmodel();
    this.emitHud();
  }

  private rebuildViewmodel() {
    if (this.currentWeaponObj) {
      this.viewmodelGroup.remove(this.currentWeaponObj);
      this.currentWeaponObj = null;
    }
    const w = this.getActiveWeapon();
    const s = getSkinById(this.skins[this.activeSlot]);
    const built = buildWeaponModel(w, s, this.matLib);
    this.currentWeaponObj = built.group;
    this.muzzleLocalOffset.copy(built.muzzleOffset);
    this.adsLocalOffset.copy(built.adsOffset);
    this.viewmodelGroup.add(built.group);
    this.muzzleFlashMesh.position.copy(built.muzzleOffset);
    this.muzzleFlashLight.position.copy(built.muzzleOffset);
  }

  private getTargetAdsFov(w: WeaponSpec): number {
    if (w.scopeZoomLevels && w.scopeZoomLevels.length > 0) {
      return w.scopeZoomLevels[Math.min(this.scopeZoomIndex, w.scopeZoomLevels.length - 1)];
    }
    return w.adsFov;
  }

  private cycleScopeZoom(dir = 1) {
    const w = this.getActiveWeapon();
    if (!this.ads || !w.isScoped || !w.scopeZoomLevels || w.scopeZoomLevels.length <= 1) return;
    this.scopeZoomIndex = (this.scopeZoomIndex + dir + w.scopeZoomLevels.length) % w.scopeZoomLevels.length;
    soundEngine.playUiClick();
    this.emitHud();
  }

  private startReload() {
    const w = this.getActiveWeapon();
    if (w.slot === 'melee' || w.slot === 'utility') return;
    if (this.reloading || this.slotAmmo[this.activeSlot] >= w.magSize) return;
    if (this.slotReserve[this.activeSlot] === 0) return;
    this.reloading = true;
    this.reloadElapsed = 0;
    this.ads = false;
    this.adsToggle = false;
    soundEngine.playReload();
    this.emitHud();
    if (this.engineMode === 'online') {
      gameNetwork.send({ type: 'combat:reload', weaponId: w.id });
    }
  }

  private triggerPrimaryAction() {
    if (!this.alive || (this.phase !== 'playing' && this.phase !== 'sudden-death')) return;
    if (this.fireCooldown > 0 || this.reloading) return;

    const w = this.getActiveWeapon();
    if (w.slot === 'melee') {
      this.performMelee(w);
      return;
    }
    if (w.slot === 'utility') {
      this.performThrow(w);
      return;
    }

    if (this.slotAmmo[this.activeSlot] <= 0) {
      soundEngine.playEmpty();
      this.startReload();
      return;
    }

    this.slotAmmo[this.activeSlot] -= 1;
    this.fireCooldown = w.fireRateMs / 1000;
    this.weaponKick = Math.min(1, this.weaponKick + (w.slot === 'primary' ? 0.55 : 0.42));
    this.muzzleFlashTimer = 0.055;
    this.muzzleFlashMesh.visible = true;
    this.muzzleFlashMesh.rotation.z = Math.random() * Math.PI;
    this.muzzleFlashLight.intensity = 4.2;

    // Recoil kick
    this.recoilPitch += w.recoilPitch * (this.ads ? 0.7 : 1.0);
    this.recoilYaw += (Math.random() - 0.5) * w.recoilYaw * 2 * (this.ads ? 0.65 : 1.0);

    soundEngine.playShot(w.category);

    // Compute world ray origin & dir from camera
    this.camera.getWorldDirection(_dirVec);
    const origin: [number, number, number] = [this.camera.position.x, this.camera.position.y, this.camera.position.z];
    const dir: [number, number, number] = [_dirVec.x, _dirVec.y, _dirVec.z];

    // Muzzle world position for tracers (offset cleanly below lens when scoped)
    if (this.ads && w.isScoped) {
      _vec3A.set(
        this.camera.position.x + _dirVec.x * 1.1,
        this.camera.position.y + _dirVec.y * 1.1 - 0.14,
        this.camera.position.z + _dirVec.z * 1.1
      );
    } else {
      _vec3A.copy(this.muzzleLocalOffset);
      this.viewmodelGroup.localToWorld(_vec3A);
    }

    if (w.explosiveProjectile) {
      if (this.engineMode === 'online') {
        gameNetwork.send({
          type: 'combat:fire',
          origin,
          dir,
          slot: this.activeSlot,
          weaponId: w.id,
          ads: this.ads,
        });
      } else if (this.engineMode === 'practice') {
        const speed = w.category === 'rpg' ? 34 : w.category === 'exogun' ? 32 : w.category === 'flare' ? 28 : 24;
        const id = `lp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        this.localProjectiles.push({
          id,
          ownerId: this.localPlayerId,
          team: this.localTeam,
          weaponId: w.id,
          x: origin[0] + dir[0] * 0.6,
          y: origin[1] + dir[1] * 0.4,
          z: origin[2] + dir[2] * 0.6,
          vx: dir[0] * speed,
          vy: dir[1] * speed + (w.category === 'grenade-launcher' ? 3.5 : 0.8),
          vz: dir[2] * speed,
          detonateAt: performance.now() + (w.fuseMs ?? 900),
        });
        const mesh = new THREE.Mesh(
          new THREE.BoxGeometry(0.24, 0.24, 0.34),
          new THREE.MeshStandardMaterial({ color: w.accentColor, emissive: w.accentColor, emissiveIntensity: 0.8, roughness: 0.25 })
        );
        mesh.position.set(origin[0], origin[1], origin[2]);
        this.fxGroup.add(mesh);
        this.projectileMeshes.set(id, mesh);
      } else if (this.engineMode === 'hub' && this.hubHandle) {
        // In hub shooting range, treat explosive shots as immediate splash tracers against dummies
        const wallDist = raycastArena(this.arena, origin[0], origin[1], origin[2], dir[0], dir[1], dir[2], w.range) ?? w.range;
        _vec3B.set(origin[0] + dir[0] * wallDist, origin[1] + dir[1] * wallDist, origin[2] + dir[2] * wallDist);
        this.spawnTracer(_vec3A, _vec3B, 0xf97316);
        this.spawnExplosionVisual(_vec3B, w.blastRadius ?? 5.5, 0xf97316);
        for (const d of this.hubHandle.dummies) {
          if (!d.alive) continue;
          const dist = Math.hypot(d.x - _vec3B.x, d.y + 0.9 - _vec3B.y, d.z - _vec3B.z);
          if (dist <= (w.blastRadius ?? 5.5)) {
            d.hp = Math.max(0, d.hp - w.damage);
            d.hitFlashAt = performance.now();
            this.hitmarkerAt = performance.now();
            this.hitmarkerHeadshot = false;
            soundEngine.playHitmarker(false);
            if (this.settings.showDamageNumbers) this.spawnDamageNumber(w.damage, false, new THREE.Vector3(d.x, d.y + 1.3, d.z));
            if (d.hp <= 0) {
              d.alive = false;
              d.respawnAt = performance.now() + 1250;
              d.rig.root.visible = false;
              this.spawnFinisherEffect(new THREE.Vector3(d.x, d.y + 1, d.z), this.equippedFinisherId);
            }
          }
        }
      }
      if (this.slotAmmo[this.activeSlot] === 0 && this.slotReserve[this.activeSlot] !== 0) {
        this.startReload();
      }
      return;
    }

    if (this.engineMode === 'online') {
      // Optimistic local tracer + server-authoritative hit check
      const wallDist = raycastArena(this.arena, origin[0], origin[1], origin[2], dir[0], dir[1], dir[2], w.range) ?? w.range;
      _vec3B.set(origin[0] + dir[0] * wallDist, origin[1] + dir[1] * wallDist, origin[2] + dir[2] * wallDist);
      this.spawnTracer(_vec3A, _vec3B, 0xfef08a);

      gameNetwork.send({
        type: 'combat:fire',
        origin,
        dir,
        slot: this.activeSlot,
        weaponId: w.id,
        ads: this.ads,
      });
    } else if (this.engineMode === 'practice') {
      const spread = this.ads ? w.spreadAds : w.spreadHip;
      for (let pel = 0; pel < w.pellets; pel++) {
        const sdx = dir[0] + (Math.random() - 0.5) * spread * 2;
        const sdy = dir[1] + (Math.random() - 0.5) * spread * 2;
        const sdz = dir[2] + (Math.random() - 0.5) * spread * 2;
        const sl = Math.hypot(sdx, sdy, sdz) || 1;
        const ndx = sdx / sl;
        const ndy = sdy / sl;
        const ndz = sdz / sl;

        const wallDist = raycastArena(this.arena, origin[0], origin[1], origin[2], ndx, ndy, ndz, w.range) ?? w.range;
        let bestBot: LocalBot | null = null;
        let bestDist = wallDist;
        let bestHead = false;

        for (const bot of this.bots) {
          if (!bot.alive || bot.team === this.localTeam) continue;
          const hit = raycastPlayerHitbox(
            origin[0], origin[1], origin[2], ndx, ndy, ndz,
            bot.pos.x, bot.pos.y, bot.pos.z, bot.crouching, bestDist
          );
          if (hit && hit.dist < bestDist) {
            bestDist = hit.dist;
            bestBot = bot;
            bestHead = hit.headshot;
          }
        }

        _vec3B.set(origin[0] + ndx * bestDist, origin[1] + ndy * bestDist, origin[2] + ndz * bestDist);
        this.spawnTracer(_vec3A, _vec3B, bestBot ? 0xf59e0b : 0xfef08a);

        if (bestBot) {
          const dmg = computeWeaponDamage(w, bestDist, bestHead);
          this.damagePracticeBot(bestBot, dmg, bestHead, w.name, _vec3B);
        } else {
          this.spawnImpactSpark(_vec3B, 0xe2e8f0);
        }
      }
    } else if (this.engineMode === 'hub' && this.hubHandle) {
      const spread = this.ads ? w.spreadAds : w.spreadHip;
      for (let pel = 0; pel < w.pellets; pel++) {
        const sdx = dir[0] + (Math.random() - 0.5) * spread * 2;
        const sdy = dir[1] + (Math.random() - 0.5) * spread * 2;
        const sdz = dir[2] + (Math.random() - 0.5) * spread * 2;
        const sl = Math.hypot(sdx, sdy, sdz) || 1;
        const ndx = sdx / sl;
        const ndy = sdy / sl;
        const ndz = sdz / sl;

        const wallDist = raycastArena(this.arena, origin[0], origin[1], origin[2], ndx, ndy, ndz, w.range) ?? w.range;
        let bestDummy = null;
        let bestDist = wallDist;
        let bestHead = false;

        for (const d of this.hubHandle.dummies) {
          if (!d.alive) continue;
          const hit = raycastPlayerHitbox(
            origin[0], origin[1], origin[2], ndx, ndy, ndz,
            d.x, d.y, d.z, false, bestDist
          );
          if (hit && hit.dist < bestDist) {
            bestDist = hit.dist;
            bestDummy = d;
            bestHead = hit.headshot;
          }
        }

        _vec3B.set(origin[0] + ndx * bestDist, origin[1] + ndy * bestDist, origin[2] + ndz * bestDist);
        this.spawnTracer(_vec3A, _vec3B, bestDummy ? 0xf59e0b : 0xfef08a);

        if (bestDummy) {
          const dmg = computeWeaponDamage(w, bestDist, bestHead);
          bestDummy.hp = Math.max(0, bestDummy.hp - dmg);
          bestDummy.hitFlashAt = performance.now();
          this.hitmarkerAt = performance.now();
          this.hitmarkerHeadshot = bestHead;
          soundEngine.playHitmarker(bestHead);
          if (this.settings.showDamageNumbers) {
            this.spawnDamageNumber(dmg, bestHead, _vec3B);
          }
          this.spawnImpactSpark(_vec3B, bestHead ? 0xf59e0b : 0xef4444);
          if (bestDummy.hp <= 0) {
            bestDummy.alive = false;
            bestDummy.respawnAt = performance.now() + 1250;
            bestDummy.rig.root.visible = false;
            this.spawnFinisherEffect(_vec3B, this.equippedFinisherId);
            soundEngine.playElimination();
          }
        } else {
          this.spawnImpactSpark(_vec3B, 0xe2e8f0);
        }
      }
      // Unlimited range ammo refill
      if (this.slotAmmo[this.activeSlot] === 0) {
        this.slotReserve[this.activeSlot] = Math.max(this.slotReserve[this.activeSlot], w.magSize * 2);
      }
    }

    if (this.slotAmmo[this.activeSlot] === 0 && this.slotReserve[this.activeSlot] !== 0) {
      this.startReload();
    }
  }

  private performMelee(w: WeaponSpec) {
    this.fireCooldown = w.fireRateMs / 1000;
    this.weaponSwing = 1.0;
    this.inspectTimer = 0;
    soundEngine.playShot(w.category);
    this.camera.getWorldDirection(_dirVec);

    // Optional forward lunge boost (Riot Baton shines here!)
    if (w.lungeSpeed) {
      this.playerVel.x += _dirVec.x * w.lungeSpeed;
      this.playerVel.z += _dirVec.z * w.lungeSpeed;
    }

    if (this.engineMode === 'online') {
      gameNetwork.send({
        type: 'combat:melee',
        origin: [this.camera.position.x, this.camera.position.y, this.camera.position.z],
        dir: [_dirVec.x, _dirVec.y, _dirVec.z],
        weaponId: w.id,
      });
    } else if (this.engineMode === 'practice') {
      const mRange = (w.meleeRange ?? 3.2) + 0.6;
      for (const bot of this.bots) {
        if (!bot.alive || bot.team === this.localTeam) continue;
        const tx = bot.pos.x - this.playerPos.x;
        const tz = bot.pos.z - this.playerPos.z;
        const d = Math.hypot(tx, tz);
        if (d <= mRange) {
          const dot = d > 0.01 ? (tx * _dirVec.x + tz * _dirVec.z) / d : 1;
          if (dot > 0.25) {
            _vec3B.set(bot.pos.x, bot.pos.y + 1.2, bot.pos.z);
            this.damagePracticeBot(bot, w.damage, false, w.name, _vec3B);
          }
        }
      }
    } else if (this.engineMode === 'hub' && this.hubHandle) {
      const mRange = (w.meleeRange ?? 3.2) + 0.8;
      for (const d of this.hubHandle.dummies) {
        if (!d.alive) continue;
        const dist = Math.hypot(d.x - this.playerPos.x, d.z - this.playerPos.z);
        if (dist <= mRange) {
          d.hp = Math.max(0, d.hp - w.damage);
          d.hitFlashAt = performance.now();
          this.hitmarkerAt = performance.now();
          this.hitmarkerHeadshot = false;
          soundEngine.playHitmarker(false);
          _vec3B.set(d.x, d.y + 1.2, d.z);
          this.spawnDamageNumber(w.damage, false, _vec3B);
          if (d.hp <= 0) {
            d.alive = false;
            d.respawnAt = performance.now() + 1250;
            d.rig.root.visible = false;
            this.spawnFinisherEffect(_vec3B, this.equippedFinisherId);
          }
        }
      }
    }
  }

  private performThrow(w: WeaponSpec) {
    if (this.slotAmmo[this.activeSlot] <= 0) {
      soundEngine.playEmpty();
      return;
    }
    this.slotAmmo[this.activeSlot] -= 1;
    this.fireCooldown = w.fireRateMs / 1000;
    this.weaponSwing = 0.8;

    // Instant self-utilities (Med Pack & Rush Horn)
    if (w.category === 'medkit') {
      soundEngine.playShot('medkit');
      if (this.engineMode === 'online') {
        gameNetwork.send({ type: 'combat:throw', origin: [0, 0, 0], dir: [0, 1, 0], weaponId: w.id });
      }
      this.hp = Math.min(MAX_PLAYER_HP, this.hp + (w.healAmount ?? 50));
      this.emitHud();
    } else if (w.category === 'war-horn') {
      soundEngine.playShot('war-horn');
      this.speedBoostUntil = performance.now() + (w.speedBoostMs ?? 5000);
      this.emitHud();
    } else {
      soundEngine.playThrow();
      this.camera.getWorldDirection(_dirVec);

      const origin: [number, number, number] = [
        this.camera.position.x + _dirVec.x * 0.5,
        this.camera.position.y + _dirVec.y * 0.4,
        this.camera.position.z + _dirVec.z * 0.5,
      ];
      const dir: [number, number, number] = [_dirVec.x, _dirVec.y, _dirVec.z];

      if (this.engineMode === 'online') {
        gameNetwork.send({ type: 'combat:throw', origin, dir, weaponId: w.id });
      } else if (this.engineMode === 'practice') {
        const speed = w.category === 'satchel' ? 14 : w.category === 'tripmine' ? 11 : 21;
      const id = `lp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      this.localProjectiles.push({
        id,
        ownerId: this.localPlayerId,
        team: this.localTeam,
        weaponId: w.id,
        x: origin[0], y: origin[1], z: origin[2],
        vx: dir[0] * speed, vy: dir[1] * speed + 4.2, vz: dir[2] * speed,
        detonateAt: performance.now() + (w.fuseMs ?? 1200),
      });
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.28, 0.28),
        new THREE.MeshStandardMaterial({ color: w.accentColor, emissive: w.accentColor, emissiveIntensity: 0.55, roughness: 0.3 })
      );
      mesh.position.set(origin[0], origin[1], origin[2]);
      this.fxGroup.add(mesh);
      this.projectileMeshes.set(id, mesh);
      }
    }

    if (this.slotAmmo[this.activeSlot] === 0) {
      window.setTimeout(() => {
        if (!this.disposed && this.activeSlot === 'utility') {
          this.equipSlot('primary', true);
        }
      }, 280);
    }
  }

  private damagePracticeBot(bot: LocalBot, dmg: number, headshot: boolean, weaponName: string, hitPt: THREE.Vector3) {
    if (!bot.alive || (this.phase !== 'playing' && this.phase !== 'sudden-death')) return;
    const actual = Math.min(bot.hp, Math.max(1, Math.round(dmg)));
    bot.hp -= actual;
    bot.hitFlashAt = performance.now();
    this.localDamage += actual;
    this.hitmarkerAt = performance.now();
    this.hitmarkerHeadshot = headshot;
    soundEngine.playHitmarker(headshot);
    if (this.settings.showDamageNumbers) {
      this.spawnDamageNumber(actual, headshot, hitPt);
    }
    this.spawnImpactSpark(hitPt, headshot ? 0xf59e0b : 0xef4444);

    if (bot.hp <= 0) {
      bot.hp = 0;
      bot.alive = false;
      bot.deaths += 1;
      bot.rig.root.visible = false;
      this.localKills += 1;
      if (headshot) this.localHeadshots += 1;
      this.recordKillStreak();
      this.spawnFinisherEffect(hitPt, this.equippedFinisherId);
      soundEngine.playElimination();
      this.killFeed = [
        ...this.killFeed.slice(-4),
        {
          id: `${Date.now()}-${Math.random()}`,
          killerId: this.localPlayerId,
          killerName: this.localCallsign,
          killerTeam: this.localTeam,
          victimId: bot.id,
          victimName: bot.callsign,
          victimTeam: bot.team,
          weaponName,
          headshot,
          timestamp: Date.now(),
        },
      ];
      this.checkPracticeRoundEnd();
    }
  }

  private damageLocalPracticePlayer(dmg: number, attackerPos: THREE.Vector3, attacker: LocalBot | null, weaponName: string, headshot: boolean) {
    if (!this.alive || (this.phase !== 'playing' && this.phase !== 'sudden-death')) return;
    const actual = Math.min(this.hp, Math.max(1, Math.round(dmg)));
    this.hp -= actual;
    this.hurtAt = performance.now();
    const dx = attackerPos.x - this.playerPos.x;
    const dz = attackerPos.z - this.playerPos.z;
    this.hurtAngleRad = Math.atan2(-dx, -dz) - this.yaw;
    soundEngine.playHurt();

    if (this.hp <= 0) {
      this.hp = 0;
      this.alive = false;
      this.killStreak = 0;
      this.localDeaths += 1;
      if (attacker) {
        attacker.kills += 1;
        this.killFeed = [
          ...this.killFeed.slice(-4),
          {
            id: `${Date.now()}-${Math.random()}`,
            killerId: attacker.id,
            killerName: attacker.callsign,
            killerTeam: attacker.team,
            victimId: this.localPlayerId,
            victimName: this.localCallsign,
            victimTeam: this.localTeam,
            weaponName,
            headshot,
            timestamp: Date.now(),
          },
        ];
      }
      this.checkPracticeRoundEnd();
    }
  }

  private recordKillStreak() {
    this.killStreak += 1;
    this.killStreakAt = performance.now();
    if (this.killStreak === 2) this.killStreakLabel = 'DOUBLE KILL';
    else if (this.killStreak === 3) this.killStreakLabel = 'TRIPLE KILL';
    else if (this.killStreak === 4) this.killStreakLabel = 'RAMPAGE';
    else if (this.killStreak >= 5) this.killStreakLabel = `${this.killStreak}× UNSTOPPABLE`;
    else this.killStreakLabel = '';
    if (this.killStreak >= 2) {
      soundEngine.playKillStreak(this.killStreak);
    }
  }

  private spawnFinisherEffect(pos: THREE.Vector3, finisherId: string) {
    const fin = getFinisherById(finisherId);
    soundEngine.playFinisher(fin.style);
    const c1 = new THREE.Color(fin.primaryHex).getHex();
    const c2 = new THREE.Color(fin.secondaryHex).getHex();
    const now = performance.now();

    // Expanding shockwave ring
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.35, 0.62, 24),
      new THREE.MeshBasicMaterial({ color: c1, side: THREE.DoubleSide, transparent: true, opacity: 0.95 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pos.x, Math.max(0.18, pos.y - 0.6), pos.z);
    this.fxGroup.add(ring);
    this.bursts.push({
      mesh: ring,
      vel: new THREE.Vector3(0, 0.5, 0),
      expiresAt: now + 480,
      scaleRate: 8.5,
    });

    // Multi-shard stylized cube burst
    const count = fin.style === 'confetti' || fin.style === 'fireworks' ? 16 : 12;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const spd = fin.style === 'implode' ? -3.2 : 3.2 + Math.random() * 4.5;
      const up = fin.style === 'fireworks' ? 6.5 + Math.random() * 4 : 2.5 + Math.random() * 4.5;
      const shard = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.22, 0.22),
        new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? c1 : c2, transparent: true, opacity: 0.96 })
      );
      if (fin.style === 'implode') {
        shard.position.set(pos.x + Math.cos(ang) * 1.4, pos.y + (Math.random() - 0.3) * 1.2, pos.z + Math.sin(ang) * 1.4);
      } else {
        shard.position.copy(pos);
      }
      this.fxGroup.add(shard);
      this.bursts.push({
        mesh: shard,
        vel: new THREE.Vector3(Math.cos(ang) * spd, up, Math.sin(ang) * spd),
        expiresAt: now + 580 + Math.random() * 200,
        scaleRate: -0.9,
      });
    }
  }

  private checkPracticeRoundEnd() {
    if (this.phase !== 'playing' && this.phase !== 'sudden-death') return;
    const blueAlive = (this.alive ? 1 : 0) + this.bots.filter((b) => b.team === 'blue' && b.alive).length;
    const redAlive = this.bots.filter((b) => b.team === 'red' && b.alive).length;
    if (redAlive === 0) {
      this.endPracticeRound('blue', 'All enemies eliminated');
    } else if (blueAlive === 0) {
      this.endPracticeRound('red', 'Your team was eliminated');
    }
  }

  private endPracticeRound(winner: TeamId | 'draw', reason: string) {
    if (winner === 'blue') this.scoreBlue += 1;
    if (winner === 'red') this.scoreRed += 1;
    this.winnerTeam = winner;
    this.roundReason = reason;
    this.phase = 'round-end';
    this.phaseTimer = 3.0;
    soundEngine.playRoundEnd(winner === 'blue');

    if (this.scoreBlue >= this.roundsToWin || this.scoreRed >= this.roundsToWin) {
      this.phase = 'match-end';
      const result: 'win' | 'loss' | 'draw' = this.scoreBlue > this.scoreRed ? 'win' : this.scoreRed > this.scoreBlue ? 'loss' : 'draw';
      const { xpEarned, keysEarned } = calculateMatchRewards('practice', result, this.localKills, this.localHeadshots, this.localDamage);
      this.practiceResult = {
        result,
        scoreFor: this.scoreBlue,
        scoreAgainst: this.scoreRed,
        eliminations: this.localKills,
        deaths: this.localDeaths,
        headshots: this.localHeadshots,
        damage: this.localDamage,
        xpEarned,
        keysEarned,
        mapId: this.arena.id,
        mode: 'practice',
      };
      this.exitPointerLock();
      this.onMatchComplete?.(this.practiceResult);
    }
    this.emitHud();
  }

  private spawnTracer(start: THREE.Vector3, end: THREE.Vector3, colorHex: number) {
    const geo = new THREE.BufferGeometry().setFromPoints([start.clone(), end.clone()]);
    const mat = new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity: 0.9 });
    const line = new THREE.Line(geo, mat);
    this.fxGroup.add(line);
    this.tracers.push({ line, mat, expiresAt: performance.now() + 90 });
  }

  private spawnImpactSpark(pos: THREE.Vector3, colorHex: number) {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.14, 0.14),
      new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.95 })
    );
    mesh.position.copy(pos);
    this.fxGroup.add(mesh);
    this.bursts.push({
      mesh,
      vel: new THREE.Vector3((Math.random() - 0.5) * 4, 2 + Math.random() * 2, (Math.random() - 0.5) * 4),
      expiresAt: performance.now() + 260,
      scaleRate: -3.2,
    });
  }

  private spawnExplosionVisual(pos: THREE.Vector3, radius: number, colorHex: number) {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.8, 12, 10),
      new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.72 })
    );
    mesh.position.copy(pos);
    this.fxGroup.add(mesh);
    this.bursts.push({
      mesh,
      vel: new THREE.Vector3(0, 0.6, 0),
      expiresAt: performance.now() + 340,
      scaleRate: radius * 3.8,
    });
  }

  private spawnDamageNumber(amount: number, headshot: boolean, worldPos: THREE.Vector3) {
    _vec3C.copy(worldPos).project(this.camera);
    if (_vec3C.z > 1) return;
    const x = ((_vec3C.x + 1) / 2) * 100;
    const y = ((-_vec3C.y + 1) / 2) * 100;
    this.damageNumbers = [
      ...this.damageNumbers.slice(-8),
      {
        id: ++this.damageSeq,
        amount,
        headshot,
        x: Math.max(8, Math.min(92, x + (Math.random() - 0.5) * 3)),
        y: Math.max(10, Math.min(90, y - 2)),
        createdAt: performance.now(),
      },
    ];
  }

  private updatePracticeBots(dt: number) {
    const speed = this.botDifficulty === 'veteran' ? 6.4 : this.botDifficulty === 'skilled' ? 4.9 : 3.4;
    const spread = this.botDifficulty === 'veteran' ? 0.055 : this.botDifficulty === 'skilled' ? 0.11 : 0.19;
    const fireInterval = this.botDifficulty === 'veteran' ? 0.25 : this.botDifficulty === 'skilled' ? 0.44 : 0.78;
    const dmgScale = this.botDifficulty === 'veteran' ? 0.92 : this.botDifficulty === 'skilled' ? 0.65 : 0.42;

    for (const bot of this.bots) {
      if (!bot.alive) continue;

      // Pick nearest opposing target
      let targetPos: THREE.Vector3 | null = null;
      let targetCrouch = false;
      let bestDist = Infinity;

      if (bot.team !== this.localTeam && this.alive) {
        const d = bot.pos.distanceTo(this.playerPos);
        if (d < bestDist) {
          bestDist = d;
          targetPos = this.playerPos;
          targetCrouch = this.crouching;
        }
      }
      for (const other of this.bots) {
        if (!other.alive || other.team === bot.team) continue;
        const d = bot.pos.distanceTo(other.pos);
        if (d < bestDist) {
          bestDist = d;
          targetPos = other.pos;
          targetCrouch = other.crouching;
        }
      }
      if (!targetPos) continue;

      const dx = targetPos.x - bot.pos.x;
      const dz = targetPos.z - bot.pos.z;
      const dist = Math.hypot(dx, dz) || 1;
      bot.yaw = Math.atan2(-dx, -dz);

      const hasLos = hasLineOfSight(
        this.arena,
        bot.pos.x, bot.pos.y + PLAYER_EYE_HEIGHT, bot.pos.z,
        targetPos.x, targetPos.y + 1.25, targetPos.z
      );

      bot.strafeTimer -= dt;
      if (bot.strafeTimer <= 0) {
        bot.strafeTimer = 0.8 + Math.random() * 1.3;
        bot.strafeDir = Math.random() > 0.5 ? 1 : -1;
        if (hasLos && this.botDifficulty !== 'rookie' && bot.grounded && Math.random() < 0.25) {
          bot.vel.y = 7.4;
          bot.grounded = false;
        }
      }

      const forwardFactor = !hasLos ? 1.0 : dist > 14 ? 0.65 : dist < 5.5 ? -0.45 : 0.05;
      const strafeFactor = bot.strafeDir * (hasLos ? 0.85 : 0.55);
      const nx = (dx / dist) * forwardFactor + (-dz / dist) * strafeFactor;
      const nz = (dz / dist) * forwardFactor + (dx / dist) * strafeFactor;
      const nl = Math.hypot(nx, nz) || 1;
      bot.vel.x = (nx / nl) * speed;
      bot.vel.z = (nz / nl) * speed;
      bot.vel.y -= 22 * dt;

      const res = resolvePlayerPhysics(this.arena, bot.pos, bot.vel, dt);
      bot.grounded = res.grounded;

      // Animate rig
      bot.rig.root.position.copy(bot.pos);
      bot.rig.root.rotation.y = bot.yaw;
      bot.walkPhase += dt * 10;
      const swing = Math.sin(bot.walkPhase) * 0.45;
      bot.rig.leftLeg.rotation.x = swing;
      bot.rig.rightLeg.rotation.x = -swing;

      // Hit flash feedback
      const flashed = performance.now() - bot.hitFlashAt < 110;
      bot.rig.bodyMat.emissive.setHex(flashed ? 0xffffff : 0x000000);
      bot.rig.bodyMat.emissiveIntensity = flashed ? 0.7 : 0;

      // Firing logic
      bot.fireTimer -= dt;
      if (hasLos && bot.fireTimer <= 0 && dist < 48) {
        bot.fireTimer = fireInterval * (0.85 + Math.random() * 0.45);
        const w = getWeaponById(bot.weaponId);
        const oy = bot.pos.y + PLAYER_EYE_HEIGHT;
        const ty = targetPos.y + (targetCrouch ? 0.95 : 1.25);
        const dl = Math.hypot(dx, ty - oy, dz) || 1;
        const sdx = dx / dl + (Math.random() - 0.5) * spread * 2;
        const sdy = (ty - oy) / dl + (Math.random() - 0.5) * spread * 2;
        const sdz = dz / dl + (Math.random() - 0.5) * spread * 2;
        const sl = Math.hypot(sdx, sdy, sdz) || 1;
        const ndx = sdx / sl;
        const ndy = sdy / sl;
        const ndz = sdz / sl;

        soundEngine.playShot(w.category, true);
        const startPt = new THREE.Vector3(bot.pos.x, oy - 0.15, bot.pos.z);

        // Check hit against local player
        const hitPlayer =
          bot.team !== this.localTeam && this.alive
            ? raycastPlayerHitbox(bot.pos.x, oy, bot.pos.z, ndx, ndy, ndz, this.playerPos.x, this.playerPos.y, this.playerPos.z, this.crouching, dist + 2)
            : null;
        if (hitPlayer) {
          const endPt = new THREE.Vector3(bot.pos.x + ndx * hitPlayer.dist, oy + ndy * hitPlayer.dist, bot.pos.z + ndz * hitPlayer.dist);
          this.spawnTracer(startPt, endPt, 0xef4444);
          this.damageLocalPracticePlayer(computeWeaponDamage(w, hitPlayer.dist, hitPlayer.headshot) * dmgScale, bot.pos, bot, w.name, hitPlayer.headshot);
        } else {
          const endPt = new THREE.Vector3(bot.pos.x + ndx * Math.min(dist, 28), oy + ndy * Math.min(dist, 28), bot.pos.z + ndz * Math.min(dist, 28));
          this.spawnTracer(startPt, endPt, 0xef4444);
        }
      }
    }
  }

  private updateLocalProjectiles(dt: number, now: number) {
    for (let i = this.localProjectiles.length - 1; i >= 0; i--) {
      const p = this.localProjectiles[i];
      const pos = { x: p.x, y: p.y, z: p.z };
      const vel = { x: p.vx, y: p.vy, z: p.vz };
      stepProjectile(this.arena, pos, vel, dt);
      p.x = pos.x; p.y = pos.y; p.z = pos.z;
      p.vx = vel.x; p.vy = vel.y; p.vz = vel.z;
      const mesh = this.projectileMeshes.get(p.id);
      if (mesh) {
        mesh.position.set(p.x, p.y, p.z);
        mesh.rotation.x += dt * 7;
        mesh.rotation.y += dt * 9;
      }

      if (now >= p.detonateAt) {
        this.localProjectiles.splice(i, 1);
        if (mesh) {
          this.fxGroup.remove(mesh);
          mesh.geometry.dispose();
          (mesh.material as THREE.Material).dispose();
          this.projectileMeshes.delete(p.id);
        }
        const w = getWeaponById(p.weaponId);
        const radius = w.blastRadius ?? 6.5;
        soundEngine.playExplosion(w.category === 'flash');
        this.spawnExplosionVisual(new THREE.Vector3(p.x, p.y, p.z), radius, w.category === 'flash' ? 0xffffff : 0xf97316);

        // Self satchel mobility boost
        if (w.category === 'satchel') {
          const dx = this.playerPos.x - p.x;
          const dy = this.playerPos.y + 0.9 - p.y;
          const dz = this.playerPos.z - p.z;
          const d = Math.hypot(dx, dy, dz);
          if (d <= radius) {
            const inv = d > 0.05 ? 1 / d : 0;
            const boost = (w.selfBoost ?? 15) * (0.45 + 0.55 * (1 - d / radius));
            this.playerVel.x += dx * inv * boost * 0.9;
            this.playerVel.y = Math.max(this.playerVel.y, boost * 0.72);
            this.playerVel.z += dz * inv * boost * 0.9;
            this.grounded = false;
          }
        }

        // Damage enemy bots (skip 0-damage freeze-ray)
        for (const bot of this.bots) {
          if (!bot.alive || bot.team === this.localTeam) continue;
          const d = Math.hypot(bot.pos.x - p.x, bot.pos.y + 0.9 - p.y, bot.pos.z - p.z);
          if (d <= radius) {
            const falloff = 1 - d / radius;
            if (w.damage > 0) {
              this.damagePracticeBot(bot, w.damage * (0.25 + 0.75 * falloff), false, w.name, bot.pos.clone().add(new THREE.Vector3(0, 1, 0)));
            }
            if (w.category === 'flash' || w.category === 'freeze-ray') {
              bot.fireTimer = Math.max(bot.fireTimer, (w.blindMs ?? 2400) / 1000);
            }
          }
        }
      }
    }
  }

  private updateMovement(dt: number) {
    if (!this.alive || this.phase === 'weapon-pick' || this.phase === 'countdown' || this.phase === 'voting' || this.phase === 'match-end' || this.phase === 'round-end') {
      this.playerVel.x *= 0.8;
      this.playerVel.z *= 0.8;
      this.camera.position.set(this.playerPos.x, this.playerPos.y + this.eyeHeightCurrent, this.playerPos.z);
      this.camera.rotation.set(this.pitch, this.yaw, 0);
      return;
    }

    const forwardInput = (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0);
    const strafeInput = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
    const wantsSprint = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && forwardInput > 0 && !this.ads;
    const wantsCrouch = this.keys.has('KeyC') || this.keys.has('ControlLeft');

    this.slideCooldown = Math.max(0, this.slideCooldown - dt);

    // Camera-basis horizontal forward & right
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    const wishX = -sinY * forwardInput + cosY * strafeInput;
    const wishZ = -cosY * forwardInput - sinY * strafeInput;
    const wishLen = Math.hypot(wishX, wishZ);
    const normX = wishLen > 0 ? wishX / wishLen : 0;
    const normZ = wishLen > 0 ? wishZ / wishLen : 0;

    // Trigger slide when pressing crouch while sprinting on ground
    if (wantsCrouch && wantsSprint && this.grounded && !this.sliding && this.slideCooldown <= 0 && wishLen > 0.1) {
      this.sliding = true;
      this.slideTimer = 0.56;
      this.slideCooldown = 0.72;
      this.slideDir.set(normX, 0, normZ);
      this.playerVel.x = normX * 14.2;
      this.playerVel.z = normZ * 14.2;
      soundEngine.playSlide();
    }

    if (this.sliding) {
      this.slideTimer -= dt;
      this.crouching = true;
      this.playerVel.x *= Math.pow(0.28, dt);
      this.playerVel.z *= Math.pow(0.28, dt);
      if (this.slideTimer <= 0 || !wantsCrouch) {
        this.sliding = false;
      }
    } else {
      this.crouching = wantsCrouch;
      this.sprinting = wantsSprint && !this.crouching;
      const w = this.getActiveWeapon();
      const boostMult = performance.now() < this.speedBoostUntil ? 1.32 : 1.0;
      const baseSpeed = 7.4 * w.moveSpeedMult * boostMult;
      const targetSpeed = this.crouching ? baseSpeed * 0.56 : this.sprinting ? baseSpeed * 1.32 : this.ads ? baseSpeed * 0.76 : baseSpeed;
      const accel = this.grounded ? 14 : 5.2;
      this.playerVel.x = THREE.MathUtils.damp(this.playerVel.x, normX * targetSpeed, accel, dt);
      this.playerVel.z = THREE.MathUtils.damp(this.playerVel.z, normZ * targetSpeed, accel, dt);
    }

    // Jump (including enhanced RIVALS slide-cancel superjump momentum boost!)
    if (this.keys.has('Space') && this.grounded) {
      this.playerVel.y = this.sliding ? 9.35 : 8.4;
      this.grounded = false;
      if (this.sliding) {
        this.playerVel.x = this.slideDir.x * 15.6;
        this.playerVel.z = this.slideDir.z * 15.6;
        this.sliding = false;
      }
      soundEngine.playJump();
    }

    // Gravity
    this.playerVel.y -= 22.5 * dt;
    const { grounded } = resolvePlayerPhysics(this.arena, this.playerPos, this.playerVel, dt);
    this.grounded = grounded;

    // Footstep cadence
    const hSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    if (this.grounded && hSpeed > 1.8 && !this.sliding) {
      this.walkPhase += dt * (this.sprinting ? 13 : 9.2);
      this.footstepTimer -= dt;
      if (this.footstepTimer <= 0) {
        this.footstepTimer = this.sprinting ? 0.28 : 0.4;
        soundEngine.playFootstep();
      }
    }

    // Recoil recovery
    this.recoilPitch = THREE.MathUtils.damp(this.recoilPitch, 0, 11, dt);
    this.recoilYaw = THREE.MathUtils.damp(this.recoilYaw, 0, 11, dt);

    // Smooth camera eye height & slide tilt
    const targetEye = this.crouching ? PLAYER_CROUCH_EYE_HEIGHT : PLAYER_EYE_HEIGHT;
    this.eyeHeightCurrent = THREE.MathUtils.damp(this.eyeHeightCurrent, targetEye, 16, dt);
    const targetRoll = this.sliding ? -0.065 : strafeInput * -0.018;
    this.cameraRoll = THREE.MathUtils.damp(this.cameraRoll, targetRoll, 12, dt);

    const w = this.getActiveWeapon();
    const isScopedNow = this.ads && Boolean(w.isScoped);

    // Subtle breathing micro-sway only at sniper scope zoom (steadier when crouched)
    let swayPitch = 0;
    let swayYaw = 0;
    if (isScopedNow && w.opticType === 'sniper') {
      this.scopeSwayPhase += dt * (this.crouching ? 1.15 : 1.55);
      const swayAmp = (this.crouching ? 0.0005 : 0.0014) * (this.scopeZoomIndex > 0 ? 1.35 : 1.0);
      swayPitch = Math.sin(this.scopeSwayPhase) * swayAmp;
      swayYaw = Math.cos(this.scopeSwayPhase * 0.67) * swayAmp * 0.8;
    }

    this.camera.position.set(this.playerPos.x, this.playerPos.y + this.eyeHeightCurrent, this.playerPos.z);
    this.camera.rotation.set(
      THREE.MathUtils.clamp(this.pitch + this.recoilPitch + swayPitch, -Math.PI / 2 + 0.05, Math.PI / 2 - 0.05),
      this.yaw + this.recoilYaw + swayYaw,
      isScopedNow ? 0 : this.cameraRoll
    );

    // Dynamic FOV (sprint/slide surge + crisp multi-stage ADS / scope zoom)
    const targetFov = this.ads
      ? this.getTargetAdsFov(w)
      : this.sliding
      ? this.settings.fov + 9
      : this.sprinting
      ? this.settings.fov + 5
      : this.settings.fov;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, this.ads ? 24 : 16, dt);
      this.camera.updateProjectionMatrix();
    } else if (this.camera.fov !== targetFov) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }

    // Viewmodel animation (exact per-weapon ADS alignment, weapon inspect flourish, walk bob, recoil kick)
    this.weaponKick = THREE.MathUtils.damp(this.weaponKick, 0, 15, dt);
    this.weaponSwing = THREE.MathUtils.damp(this.weaponSwing, 0, 12, dt);
    if (this.inspectTimer > 0) {
      if (this.ads || this.reloading) this.inspectTimer = 0;
      else this.inspectTimer = Math.max(0, this.inspectTimer - dt);
    }
    const inspectP = this.inspectTimer > 0 ? 1 - this.inspectTimer / this.inspectDuration : 0;
    const inspectWave = this.inspectTimer > 0 ? Math.sin(inspectP * Math.PI) : 0;
    const inspectSpin = this.inspectSecret && this.inspectTimer > 0 ? inspectP * Math.PI * 2 : 0;

    const bobX = this.grounded && hSpeed > 1.2 && !this.ads ? Math.cos(this.walkPhase) * 0.014 : 0;
    const bobY = this.grounded && hSpeed > 1.2 && !this.ads ? Math.abs(Math.sin(this.walkPhase)) * 0.016 : 0;
    const reloadDip = this.reloading ? Math.sin(Math.min(1, this.reloadElapsed / Math.max(0.2, w.reloadMs / 1000)) * Math.PI) * 0.24 : 0;

    const vmX = this.ads ? this.adsLocalOffset.x : 0.24 + bobX - inspectWave * 0.14;
    const vmY = this.ads ? this.adsLocalOffset.y : -0.22 - bobY - reloadDip + inspectWave * 0.09;
    const vmZ = this.ads ? this.adsLocalOffset.z + this.weaponKick * 0.04 : -0.34 + this.weaponKick * 0.08 - this.weaponSwing * 0.14 + inspectWave * 0.06;
    this.viewmodelGroup.position.set(
      THREE.MathUtils.damp(this.viewmodelGroup.position.x, vmX, 24, dt),
      THREE.MathUtils.damp(this.viewmodelGroup.position.y, vmY, 24, dt),
      THREE.MathUtils.damp(this.viewmodelGroup.position.z, vmZ, 24, dt)
    );
    this.viewmodelGroup.rotation.set(
      this.weaponKick * (this.ads ? 0.06 : 0.12) - this.weaponSwing * 0.65 + inspectWave * 0.28 + inspectSpin,
      this.weaponSwing * 0.55 + inspectWave * 0.72,
      this.reloading ? -0.38 : -inspectWave * 0.42
    );
    this.viewmodelGroup.visible = !isScopedNow;

    // Send throttled position updates to server in online mode (~20Hz)
    if (this.engineMode === 'online') {
      const now = performance.now();
      if (now - this.lastNetMoveAt >= 50) {
        this.lastNetMoveAt = now;
        gameNetwork.send({
          type: 'combat:move',
          x: this.playerPos.x,
          y: this.playerPos.y,
          z: this.playerPos.z,
          yaw: this.yaw,
          pitch: this.pitch,
          crouching: this.crouching,
          sliding: this.sliding,
          weaponId: w.id,
        });
      }
    }
  }

  private tick = () => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    if (this.engineMode === 'menu') {
      // Live animated 3D Hub Lobby / Arena orbital flyover behind main menus
      this.menuOrbitAngle += dt * 0.11;
      const dist = this.arena.id === 'hub-lobby' ? 27 : Math.max(this.arena.halfW, this.arena.halfD) * 0.92;
      const camY = this.arena.id === 'hub-lobby' ? 11.5 : 13.5;
      this.camera.position.set(Math.cos(this.menuOrbitAngle) * dist, camY, Math.sin(this.menuOrbitAngle) * dist);
      this.camera.lookAt(0, this.arena.id === 'hub-lobby' ? 2.4 : 2.2, this.arena.id === 'hub-lobby' ? -4 : 0);
      if (this.hubHandle) {
        this.animateHubProps(dt, now);
      }
      this.renderer.render(this.scene, this.camera);
    } else {
      // Combat timers
      this.fireCooldown = Math.max(0, this.fireCooldown - dt);
      this.jumpPadCooldown = Math.max(0, this.jumpPadCooldown - dt);
      if (this.quickMeleeReturnTimer > 0) {
        this.quickMeleeReturnTimer -= dt;
        if (this.quickMeleeReturnTimer <= 0 && this.activeSlot === 'melee') {
          this.equipSlot(this.quickMeleePrevSlot, true);
        }
      }
      if (this.muzzleFlashTimer > 0) {
        this.muzzleFlashTimer -= dt;
        if (this.muzzleFlashTimer <= 0) {
          this.muzzleFlashMesh.visible = false;
          this.muzzleFlashLight.intensity = 0;
        }
      }

      if (this.engineMode === 'hub' && this.hubHandle) {
        this.animateHubProps(dt, now);
        this.updateHubInteractions(now);
      }

      if (this.reloading) {
        const w = this.getActiveWeapon();
        this.reloadElapsed += dt;
        if (this.reloadElapsed >= w.reloadMs / 1000) {
          const need = w.magSize - this.slotAmmo[this.activeSlot];
          if (this.slotReserve[this.activeSlot] < 0) {
            this.slotAmmo[this.activeSlot] = w.magSize;
          } else {
            const take = Math.min(need, this.slotReserve[this.activeSlot]);
            this.slotAmmo[this.activeSlot] += take;
            this.slotReserve[this.activeSlot] -= take;
          }
          this.reloading = false;
          this.reloadElapsed = 0;
        }
      }

      // Automatic fire hold
      if (this.mouseDownLeft && this.getActiveWeapon().automatic && this.pointerLocked) {
        this.triggerPrimaryAction();
      }
      const activeW = this.getActiveWeapon();
      const canAim =
        this.alive &&
        (this.phase === 'playing' || this.phase === 'sudden-death') &&
        activeW.slot !== 'melee' &&
        activeW.slot !== 'utility' &&
        !this.reloading;
      if (!canAim) {
        this.adsToggle = false;
      }
      const nextAds = canAim && (this.mouseDownRight || this.adsToggle);
      const nextScoped = nextAds && Boolean(activeW.isScoped);
      this.ads = nextAds;
      if (
        nextAds !== this.lastEmittedAds ||
        nextScoped !== this.lastEmittedScoped ||
        this.scopeZoomIndex !== this.lastEmittedZoomIdx
      ) {
        this.lastEmittedAds = nextAds;
        this.lastEmittedScoped = nextScoped;
        this.lastEmittedZoomIdx = this.scopeZoomIndex;
        this.emitHud();
      }

      // Practice round state machine
      if (this.engineMode === 'practice') {
        if (this.phase === 'weapon-pick') {
          this.phaseTimer -= dt;
          this.timeRemainingSec = Math.max(0, this.phaseTimer);
          const sec = Math.ceil(this.phaseTimer);
          if (sec < this.lastCountdownSec && sec > 0 && sec <= 3) {
            this.lastCountdownSec = sec;
            soundEngine.playCountdownTick(false);
          }
          if (this.phaseTimer <= 0) {
            this.lockInWeaponPick();
          }
        } else if (this.phase === 'countdown') {
          this.phaseTimer -= dt;
          const sec = Math.ceil(this.phaseTimer);
          if (sec < this.lastCountdownSec && sec > 0) {
            this.lastCountdownSec = sec;
            soundEngine.playCountdownTick(false);
          }
          if (this.phaseTimer <= 0) {
            this.phase = 'playing';
            soundEngine.playCountdownTick(true);
          }
        } else if (this.phase === 'playing' || this.phase === 'sudden-death') {
          this.timeRemainingSec -= dt;
          if (this.timeRemainingSec <= 0) {
            if (this.phase === 'playing') {
              this.phase = 'sudden-death';
              this.timeRemainingSec = 15;
              this.roundReason = 'Sudden Death — zone shrinking';
            } else {
              const botHp = this.bots.filter((b) => b.team === 'red' && b.alive).reduce((s, b) => s + b.hp, 0);
              const myHp = (this.alive ? this.hp : 0) + this.bots.filter((b) => b.team === 'blue' && b.alive).reduce((s, b) => s + b.hp, 0);
              if (myHp >= botHp) this.endPracticeRound('blue', `Sudden Death HP (${myHp} vs ${botHp})`);
              else this.endPracticeRound('red', `Sudden Death HP (${botHp} vs ${myHp})`);
            }
          }
          if (this.phase === 'sudden-death') {
            this.suddenDeathRadius = Math.max(4, (this.timeRemainingSec / 15) * this.arena.suddenDeathRadius);
            if (Math.hypot(this.playerPos.x, this.playerPos.z) > this.suddenDeathRadius && this.alive) {
              this.hp -= Math.ceil(16 * dt);
              if (this.hp <= 0) {
                this.hp = 0; this.alive = false; this.localDeaths++;
                this.checkPracticeRoundEnd();
              }
            }
          }
          this.updatePracticeBots(dt);
          this.updateLocalProjectiles(dt, now);
        } else if (this.phase === 'round-end') {
          this.phaseTimer -= dt;
          if (this.phaseTimer <= 0) {
            this.roundNumber += 1;
            this.resetPracticeRound();
          }
        }
      }

      // Remote player interpolation (online)
      if (this.engineMode === 'online') {
        for (const entry of this.remoteRigs.values()) {
          const prevX = entry.rig.root.position.x;
          const prevZ = entry.rig.root.position.z;
          entry.rig.root.position.lerp(entry.targetPos, Math.min(1, dt * 14));
          entry.rig.root.rotation.y = entry.targetYaw;
          const moved = Math.hypot(entry.rig.root.position.x - prevX, entry.rig.root.position.z - prevZ);
          if (moved > 0.01) {
            entry.walkPhase += dt * 12;
            const swing = Math.sin(entry.walkPhase) * 0.45;
            entry.rig.leftLeg.rotation.x = swing;
            entry.rig.rightLeg.rotation.x = -swing;
          } else {
            entry.rig.leftLeg.rotation.x *= 0.85;
            entry.rig.rightLeg.rotation.x *= 0.85;
          }
          entry.rig.body.position.y = THREE.MathUtils.damp(entry.rig.body.position.y, entry.state.crouching ? -0.45 : 0, 14, dt);
          const flashed = now - entry.hitFlashAt < 110;
          entry.rig.bodyMat.emissive.setHex(flashed ? 0xffffff : 0x000000);
          entry.rig.bodyMat.emissiveIntensity = flashed ? 0.7 : 0;
        }
      }

      // Sudden death ring visual
      this.zoneMesh.visible = this.phase === 'sudden-death';
      if (this.zoneMesh.visible) {
        this.zoneMesh.scale.set(this.suddenDeathRadius, 1, this.suddenDeathRadius);
      }

      this.updateMovement(dt);

      // Update FX tracers & sparks
      for (let i = this.tracers.length - 1; i >= 0; i--) {
        const t = this.tracers[i];
        if (now >= t.expiresAt) {
          this.fxGroup.remove(t.line);
          t.line.geometry.dispose();
          t.mat.dispose();
          this.tracers.splice(i, 1);
        } else {
          t.mat.opacity = Math.max(0, (t.expiresAt - now) / 90);
        }
      }
      for (let i = this.bursts.length - 1; i >= 0; i--) {
        const b = this.bursts[i];
        if (now >= b.expiresAt) {
          this.fxGroup.remove(b.mesh);
          b.mesh.geometry.dispose();
          (b.mesh.material as THREE.Material).dispose();
          this.bursts.splice(i, 1);
        } else {
          b.mesh.position.addScaledVector(b.vel, dt);
          const s = Math.max(0.05, b.mesh.scale.x + b.scaleRate * dt);
          b.mesh.scale.setScalar(s);
          (b.mesh.material as THREE.MeshBasicMaterial).opacity *= Math.pow(0.08, dt);
        }
      }

      this.damageNumbers = this.damageNumbers.filter((d) => now - d.createdAt < 750);
      this.renderer.render(this.scene, this.camera);

      this.hudEmitAccum += dt;
      if (this.hudEmitAccum >= 0.05) {
        this.hudEmitAccum = 0;
        this.emitHud();
      }
    }

    if (this.isSoftwareGl) this.afterDraw(this.tick);
    else this.frameId = requestAnimationFrame(this.tick);
  };

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private emitHud() {
    const w = this.getActiveWeapon();
    const players: NetPlayerState[] =
      this.engineMode === 'online' && this.lastOnlineSnapshot
        ? this.lastOnlineSnapshot.players
        : [
            {
              id: this.localPlayerId,
              callsign: this.localCallsign,
              team: this.localTeam,
              x: this.playerPos.x,
              y: this.playerPos.y,
              z: this.playerPos.z,
              yaw: this.yaw,
              pitch: this.pitch,
              hp: this.hp,
              maxHp: MAX_PLAYER_HP,
              alive: this.alive,
              crouching: this.crouching,
              sliding: this.sliding,
              weaponId: w.id,
              skinId: this.skins[this.activeSlot],
              loadout: this.loadout,
              skins: this.skins,
              ready: true,
              connected: true,
              kills: this.localKills,
              deaths: this.localDeaths,
              damage: this.localDamage,
              headshots: this.localHeadshots,
            },
            ...this.bots.map((b) => ({
              id: b.id,
              callsign: b.callsign,
              team: b.team,
              x: b.pos.x,
              y: b.pos.y,
              z: b.pos.z,
              yaw: b.yaw,
              pitch: b.pitch,
              hp: b.hp,
              maxHp: b.maxHp,
              alive: b.alive,
              crouching: b.crouching,
              sliding: false,
              weaponId: b.weaponId,
              skinId: b.skinId,
              loadout: DEFAULT_LOADOUT,
              skins: DEFAULT_SKINS,
              ready: true,
              isBot: true,
              connected: true,
              kills: b.kills,
              deaths: b.deaths,
              damage: b.damage,
              headshots: b.headshots,
            })),
          ];

    const blindMsLeft = Math.max(0, this.blindUntil - performance.now());
    const spreadBase = this.ads ? 4 : this.sliding ? 22 : this.sprinting ? 18 : 11;
    const isScopedNow = Boolean(w.isScoped && this.ads);
    this.lastEmittedAds = this.ads;
    this.lastEmittedScoped = isScopedNow;
    this.lastEmittedZoomIdx = this.scopeZoomIndex;

    this.onHudUpdate({
      active: this.engineMode !== 'menu',
      mode: this.engineMode === 'menu' ? 'menu' : this.matchMode,
      phase: this.phase,
      pointerLocked: this.pointerLocked,
      hp: Math.max(0, Math.round(this.hp)),
      maxHp: MAX_PLAYER_HP,
      alive: this.alive,
      scoreBlue: this.scoreBlue,
      scoreRed: this.scoreRed,
      roundsToWin: this.roundsToWin,
      roundNumber: this.roundNumber,
      timeRemainingSec: Math.max(0, this.timeRemainingSec),
      suddenDeath: this.phase === 'sudden-death',
      winnerTeam: this.winnerTeam,
      roundReason: this.roundReason,
      mapId: this.arena.id,
      mapName: this.arena.name,
      activeSlot: this.activeSlot,
      activeWeaponId: w.id,
      activeWeaponName: w.name,
      ammo: this.slotAmmo[this.activeSlot],
      magSize: w.magSize,
      reserveAmmo: this.slotReserve[this.activeSlot],
      reloading: this.reloading,
      reloadProgress: this.reloading ? Math.min(1, this.reloadElapsed / Math.max(0.1, w.reloadMs / 1000)) : 0,
      ads: this.ads,
      isScoped: Boolean(w.isScoped && this.ads),
      opticType: w.opticType ?? null,
      scopeZoom:
        this.ads && w.slot !== 'melee' && w.slot !== 'utility'
          ? Math.tan(THREE.MathUtils.degToRad(this.settings.fov / 2)) /
            Math.tan(THREE.MathUtils.degToRad(this.getTargetAdsFov(w) / 2))
          : 1,
      canCycleZoom: Boolean(w.isScoped && w.scopeZoomLevels && w.scopeZoomLevels.length > 1),
      sliding: this.sliding,
      sprinting: this.sprinting,
      spreadPx: spreadBase + this.weaponKick * 12,
      hitmarkerAt: this.hitmarkerAt,
      hitmarkerHeadshot: this.hitmarkerHeadshot,
      hurtAt: this.hurtAt,
      hurtAngleRad: this.hurtAngleRad,
      blindOpacity: Math.min(0.95, blindMsLeft / 1200),
      killFeed: this.killFeed,
      damageNumbers: this.damageNumbers,
      players,
      localPlayerId: this.localPlayerId,
      kills: this.localKills,
      deaths: this.localDeaths,
      headshots: this.localHeadshots,
      damageDealt: this.localDamage,
      loadout: this.loadout,
      skins: this.skins,
      inHub: this.engineMode === 'hub',
      hubPrompt: this.engineMode === 'hub' ? this.hubPrompt : null,
      killStreak: this.killStreak,
      killStreakLabel: this.killStreakLabel,
      killStreakAt: this.killStreakAt,
      inspecting: this.inspectTimer > 0,
      rangeWeaponId: this.engineMode === 'hub' ? this.hubTestWeaponId : null,
      rangeWeaponName: this.engineMode === 'hub' && this.hubTestWeaponId ? getWeaponById(this.hubTestWeaponId).name : null,
      practiceResult: this.practiceResult,
    });
  }

  private animateHubProps(dt: number, now: number) {
    if (!this.hubHandle) return;
    const pulse = 0.94 + Math.sin(now * 0.004) * 0.06;
    for (const pad of this.hubHandle.duelPads) {
      pad.ring.scale.setScalar(pulse);
    }
    for (const jp of this.hubHandle.jumpPads) {
      jp.ring.scale.setScalar(0.92 + Math.sin(now * 0.007) * 0.1);
    }
    for (const p of this.hubHandle.showcasePivots) {
      p.rotation.y += dt * 0.8;
    }
    for (const d of this.hubHandle.dummies) {
      if (!d.alive && now >= d.respawnAt) {
        d.alive = true;
        d.hp = d.maxHp;
        d.rig.root.visible = true;
      }
      if (!d.alive) continue;
      if (d.strafeAmp > 0) {
        d.phase += dt * d.strafeSpeed;
        d.z = d.baseZ + Math.sin(d.phase) * d.strafeAmp;
        d.rig.root.position.set(d.x, 0, d.z);
        const swing = Math.sin(d.phase * 2.2) * 0.4;
        d.rig.leftLeg.rotation.x = swing;
        d.rig.rightLeg.rotation.x = -swing;
      }
      const flashed = now - d.hitFlashAt < 110;
      d.rig.bodyMat.emissive.setHex(flashed ? 0xffffff : 0x000000);
      d.rig.bodyMat.emissiveIntensity = flashed ? 0.75 : 0;
    }
  }

  private updateHubInteractions(_now: number) {
    if (!this.hubHandle) return;

    // Launch Pads (auto-boost when stepping on!)
    if (this.jumpPadCooldown <= 0) {
      for (const jp of this.hubHandle.jumpPads) {
        const dist = Math.hypot(this.playerPos.x - jp.x, this.playerPos.z - jp.z);
        if (dist <= jp.radius && this.playerPos.y < 0.8) {
          this.playerVel.y = jp.boostY;
          this.playerVel.x += -Math.sin(this.yaw) * jp.boostForward;
          this.playerVel.z += -Math.cos(this.yaw) * jp.boostForward;
          this.grounded = false;
          this.jumpPadCooldown = 0.65;
          soundEngine.playJumpPad();
          break;
        }
      }
    }

    // Closest Duel Pad or Station Prompt
    let nextPrompt: HubInteractPrompt | null = null;
    for (const pad of this.hubHandle.duelPads) {
      if (Math.hypot(this.playerPos.x - pad.x, this.playerPos.z - pad.z) <= pad.radius) {
        nextPrompt = pad.prompt;
        break;
      }
    }
    if (!nextPrompt) {
      for (const zp of this.hubHandle.zonePrompts) {
        if (Math.hypot(this.playerPos.x - zp.x, this.playerPos.z - zp.z) <= zp.radius) {
          nextPrompt = zp.prompt;
          break;
        }
      }
    }

    if (nextPrompt?.id !== this.hubPrompt?.id) {
      this.hubPrompt = nextPrompt;
      this.emitHud();
    }
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (this.engineMode === 'menu') return;
    if (['Space', 'Tab'].includes(e.code)) e.preventDefault();
    this.keys.add(e.code);

    if (e.code === 'Digit1') this.equipSlot('primary');
    else if (e.code === 'Digit2') this.equipSlot('secondary');
    else if (e.code === 'Digit3') this.equipSlot('melee');
    else if (e.code === 'Digit4') this.equipSlot('utility');
    else if (e.code === 'KeyQ') this.equipSlot(this.prevSlot);
    else if (e.code === 'KeyR') this.startReload();
    else if (e.code === 'KeyE' && !e.repeat) {
      if (this.engineMode === 'hub' && this.hubPrompt) {
        if (this.hubPrompt.action === 'range-rack') {
          this.cycleHubTestWeapon(1);
        } else {
          this.exitPointerLock();
          this.onHubAction?.(this.hubPrompt.action);
        }
        return;
      }
      const w = this.getActiveWeapon();
      if (w.slot !== 'melee' && w.slot !== 'utility' && this.alive && !this.reloading) {
        this.adsToggle = !this.adsToggle;
        if (!this.adsToggle) this.scopeZoomIndex = 0;
        soundEngine.playUiClick();
      }
    } else if (e.code === 'KeyV' && !e.repeat) {
      if (this.ads && this.getActiveWeapon().isScoped) {
        this.cycleScopeZoom(1);
      } else {
        this.triggerInspect();
      }
    } else if (e.code === 'KeyI' && !e.repeat) {
      this.triggerInspect();
    } else if (e.code === 'KeyZ' && !e.repeat) {
      this.cycleScopeZoom(1);
    } else if (e.code === 'KeyF' && !e.repeat) {
      if (this.activeSlot !== 'melee') {
        this.quickMeleePrevSlot = this.activeSlot;
        this.equipSlot('melee', true);
        this.quickMeleeReturnTimer = 0.42;
      }
      this.triggerPrimaryAction();
    } else if (e.code === 'KeyG') {
      this.equipSlot('utility', true);
      this.triggerPrimaryAction();
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private onMouseMove = (e: MouseEvent) => {
    if (!this.pointerLocked || this.engineMode === 'menu') return;
    const baseTan = Math.tan(THREE.MathUtils.degToRad(this.settings.fov / 2));
    const curTan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const zoomRatio = baseTan > 0 ? Math.min(1, curTan / baseTan) : 1;
    const sens = 0.0022 * this.settings.sensitivity * zoomRatio;
    this.yaw -= e.movementX * sens;
    const ySign = this.settings.invertY ? 1 : -1;
    this.pitch = THREE.MathUtils.clamp(this.pitch + e.movementY * sens * ySign, -Math.PI / 2 + 0.06, Math.PI / 2 - 0.06);
  };

  private onMouseDown = (e: MouseEvent) => {
    if (this.engineMode === 'menu') return;
    if (e.button === 2) {
      e.preventDefault();
    }
    if (!this.pointerLocked) {
      this.requestPointerLock();
      return;
    }
    if (e.button === 0) {
      this.mouseDownLeft = true;
      this.triggerPrimaryAction();
    } else if (e.button === 2) {
      this.mouseDownRight = true;
    }
  };

  private onMouseUp = (e: MouseEvent) => {
    if (e.button === 0) this.mouseDownLeft = false;
    if (e.button === 2) {
      this.mouseDownRight = false;
      this.adsToggle = false;
    }
  };

  private onWheel = (e: WheelEvent) => {
    if (this.engineMode === 'menu' || !this.pointerLocked) return;
    const w = this.getActiveWeapon();
    if (this.ads && w.isScoped && w.scopeZoomLevels && w.scopeZoomLevels.length > 1) {
      this.cycleScopeZoom(e.deltaY > 0 ? 1 : -1);
      return;
    }
    const order: WeaponSlot[] = ['primary', 'secondary', 'melee', 'utility'];
    const idx = order.indexOf(this.activeSlot);
    const next = (idx + (e.deltaY > 0 ? 1 : -1) + order.length) % order.length;
    this.equipSlot(order[next]);
  };

  private onContextMenu = (e: MouseEvent) => {
    if (this.engineMode !== 'menu') e.preventDefault();
  };

  private onWindowBlur = () => {
    this.keys.clear();
    this.mouseDownLeft = false;
    this.mouseDownRight = false;
    this.adsToggle = false;
  };

  private onPointerLockChange = () => {
    const wasLocked = this.pointerLocked;
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    if (!this.pointerLocked) {
      if (wasLocked) {
        this.lastPointerLockExitAt = performance.now();
      }
      this.mouseDownLeft = false;
      this.mouseDownRight = false;
      this.adsToggle = false;
    } else {
      this.clearPointerLockRetry();
    }
    this.emitHud();
  };

  private onPointerLockError = () => {
    this.pointerLocked = false;
    this.emitHud();
  };

  private onResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private onContextLost = (e: Event) => {
    e.preventDefault();
  };

  private bindEvents() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    this.renderer.domElement.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('wheel', this.onWheel, { passive: true });
    window.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    document.addEventListener('pointerlockerror', this.onPointerLockError);
    window.addEventListener('resize', this.onResize);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.clearPointerLockRetry();
    this.detachNetworkListener();
    this.exitPointerLock();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    this.renderer.domElement.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    document.removeEventListener('pointerlockerror', this.onPointerLockError);
    window.removeEventListener('resize', this.onResize);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.matLib.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
