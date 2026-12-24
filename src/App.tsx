import { Component, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AuthModal } from './components/AuthModal';
import { BattlePassView } from './components/BattlePassView';
import { CareerView } from './components/CareerView';
import { HubHud } from './components/HubHud';
import { LoadoutArmory } from './components/LoadoutArmory';
import { LobbyModal } from './components/LobbyModal';
import { MapsView } from './components/MapsView';
import { MatchHud } from './components/MatchHud';
import { SettingsPanel } from './components/SettingsPanel';
import { ShopView } from './components/ShopView';
import { WeaponPickModal } from './components/WeaponPickModal';
import { BlockfrontEngine, type HudState } from './game/engine';
import {
  loadAccountSettings,
  loadOrCreateProfile,
  loadRecentMatches,
  saveAccountSettings,
  saveMatchRecord,
  saveProfileToCloud,
  signOutAccount,
  subscribeAuth,
  testFirestoreConnection,
} from './services/firebase';
import { gameNetwork } from './services/network';
import { ARENAS, getArenaById } from './shared/maps';
import {
  applyXpGain,
  createDefaultProfile,
  DEFAULT_SETTINGS,
  generateDailyChallenges,
  todayKey,
  updateChallengesAfterMatch,
} from './shared/progression';
import {
  BATTLE_PASS_TIERS,
  BP_MAX_XP,
  BP_PREMIUM_COST,
  calculateMatchBpXp,
  countClaimableBattlePassItems,
  ensureBattlePassState,
  getBattlePassTierInfo,
  updateWeeklyMissionsAfterMatch,
} from './shared/battlePass';
import { RARITY_META } from './shared/shop';
import type {
  BattlePassReward,
  BotDifficulty,
  CaseSpec,
  GameMode,
  HubInteractPrompt,
  LobbySettings,
  MatchRecord,
  PlayerProfile,
  PlayerSettings,
  RoomSnapshot,
  ServerMessage,
  SkinSpec,
  TeamId,
  WeaponSlot,
  WeaponSpec,
} from './shared/types';
import { DEFAULT_LOADOUT, DEFAULT_SKINS, MAX_PLAYER_HP } from './shared/weapons';

type TabId = 'play' | 'loadout' | 'shop' | 'pass' | 'maps' | 'career';

const GUEST_STORAGE_KEY = 'blockfront_guest_profile_v1';
const SETTINGS_STORAGE_KEY = 'blockfront_settings_v1';

function loadGuestProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(GUEST_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PlayerProfile;
      if (parsed && parsed.uid && parsed.loadout) {
        const day = todayKey();
        if (parsed.challengeDay !== day) {
          parsed.challengeDay = day;
          parsed.challenges = generateDailyChallenges(day);
        }
        parsed.battlePass = ensureBattlePassState(parsed.battlePass);
        return { ...parsed, isGuest: true };
      }
    }
  } catch {
    // ignore corrupted storage
  }
  const guest = createDefaultProfile(`guest-${Math.random().toString(36).slice(2, 9)}`, 'Guest_Operator', true);
  try {
    localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(guest));
  } catch {
    // ignore storage quota errors
  }
  return guest;
}

function loadLocalSettings(): PlayerSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<PlayerSettings>) };
  } catch {
    // ignore
  }
  return { ...DEFAULT_SETTINGS };
}

class ErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean; message: string }> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message || 'Unexpected error' };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-screen w-screen flex-col items-center justify-center bg-[#0b1120] p-6 text-center text-white">
          <h1 className="font-display text-4xl font-bold">Blockfront hit an error</h1>
          <p className="mt-2 max-w-md text-sm text-slate-400">Reload the page to rejoin your session.</p>
          <button
            onClick={() => window.location.reload()}
            className="mt-5 rounded bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400"
          >
            Reload Blockfront
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const INITIAL_HUD: HudState = {
  active: false,
  mode: 'menu',
  phase: 'lobby',
  pointerLocked: false,
  hp: MAX_PLAYER_HP,
  maxHp: MAX_PLAYER_HP,
  alive: true,
  scoreBlue: 0,
  scoreRed: 0,
  roundsToWin: 5,
  roundNumber: 1,
  timeRemainingSec: 90,
  suddenDeath: false,
  winnerTeam: null,
  roundReason: '',
  mapId: 'container-yard',
  mapName: 'Container Yard',
  activeSlot: 'primary',
  activeWeaponId: 'vanguard-ar4',
  activeWeaponName: 'Vanguard AR-4',
  ammo: 28,
  magSize: 28,
  reserveAmmo: 140,
  reloading: false,
  reloadProgress: 0,
  ads: false,
  isScoped: false,
  opticType: 'holo',
  scopeZoom: 1,
  canCycleZoom: false,
  sliding: false,
  sprinting: false,
  spreadPx: 11,
  hitmarkerAt: 0,
  hitmarkerHeadshot: false,
  hurtAt: 0,
  hurtAngleRad: 0,
  blindOpacity: 0,
  killFeed: [],
  damageNumbers: [],
  players: [],
  localPlayerId: 'guest',
  kills: 0,
  deaths: 0,
  headshots: 0,
  damageDealt: 0,
  loadout: DEFAULT_LOADOUT,
  skins: DEFAULT_SKINS,
  inHub: false,
  hubPrompt: null,
  killStreak: 0,
  killStreakLabel: '',
  killStreakAt: 0,
  inspecting: false,
  rangeWeaponId: null,
  rangeWeaponName: null,
  practiceResult: null,
};

function BlockfrontApp() {
  const canvasMountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<BlockfrontEngine | null>(null);

  const [tab, setTab] = useState<TabId>('play');
  const [profile, setProfile] = useState<PlayerProfile>(() => loadGuestProfile());
  const [settings, setSettings] = useState<PlayerSettings>(() => loadLocalSettings());
  const [matchHistory, setMatchHistory] = useState<MatchRecord[]>([]);
  const [hud, setHud] = useState<HudState>(INITIAL_HUD);
  const [inMatch, setInMatch] = useState(false);
  const [inHub, setInHub] = useState(false);

  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [toast, setToast] = useState<string>('');
  const [previewMapId, setPreviewMapId] = useState('hub-lobby');

  // Practice options
  const [practiceMapId, setPracticeMapId] = useState('container-yard');
  const [practiceDifficulty, setPracticeDifficulty] = useState<BotDifficulty>('skilled');
  const [practiceTeamSize, setPracticeTeamSize] = useState<1 | 2>(1);

  // Multiplayer state
  const [connStatus, setConnStatus] = useState<'connecting' | 'connected' | 'reconnecting' | 'disconnected'>('disconnected');
  const [queueState, setQueueState] = useState<{ mode: string | null; position: number; needed: number; elapsedSec: number }>({
    mode: null,
    position: 0,
    needed: 0,
    elapsedSec: 0,
  });
  const [activeRoom, setActiveRoom] = useState<RoomSnapshot | null>(null);
  const [joinCodeInput, setJoinCodeInput] = useState('');

  const profileRef = useRef(profile);
  profileRef.current = profile;
  const activeRoomRef = useRef<RoomSnapshot | null>(null);
  activeRoomRef.current = activeRoom;

  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((cur) => (cur === msg ? '' : cur));
    }, 3200);
  }, []);

  const persistProfile = useCallback((next: PlayerProfile) => {
    setProfile(next);
    if (next.isGuest) {
      try {
        localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
    } else {
      saveProfileToCloud(next).catch((err) => {
        console.error('Failed to sync profile:', err);
      });
    }
    gameNetwork.send({ type: 'lobby:loadout', loadout: next.loadout, skins: next.skins });
    engineRef.current?.setIdentity(next.uid, next.callsign, next.loadout, next.skins, next);
  }, []);

  const handleMatchCompleted = useCallback(
    (res: NonNullable<HudState['practiceResult']>) => {
      const cur = profileRef.current;
      const { level, xp, leveledUp } = applyXpGain(cur.level, cur.xp, res.xpEarned);
      const streak = res.result === 'win' ? cur.stats.winStreak + 1 : 0;
      const prevBp = ensureBattlePassState(cur.battlePass);
      const prevTier = getBattlePassTierInfo(prevBp.xp).unlockedTier;
      const gainedBpXp = calculateMatchBpXp(res.mode, res.result, res.eliminations, res.headshots, res.damage);
      const nextBpXp = Math.min(BP_MAX_XP, prevBp.xp + gainedBpXp);
      const nextTier = getBattlePassTierInfo(nextBpXp).unlockedTier;
      const nextBp = {
        ...prevBp,
        xp: nextBpXp,
        weeklyMissions: updateWeeklyMissionsAfterMatch(prevBp.weeklyMissions, {
          eliminations: res.eliminations,
          headshots: res.headshots,
          wins: res.result === 'win' ? 1 : 0,
          matches: 1,
          damage: res.damage,
          rounds: res.scoreFor,
        }),
      };

      const updated: PlayerProfile = {
        ...cur,
        level,
        xp,
        keys: cur.keys + res.keysEarned,
        stats: {
          wins: cur.stats.wins + (res.result === 'win' ? 1 : 0),
          losses: cur.stats.losses + (res.result === 'loss' ? 1 : 0),
          eliminations: cur.stats.eliminations + res.eliminations,
          deaths: cur.stats.deaths + res.deaths,
          headshots: cur.stats.headshots + res.headshots,
          damageDealt: cur.stats.damageDealt + res.damage,
          matchesPlayed: cur.stats.matchesPlayed + 1,
          winStreak: streak,
          bestStreak: Math.max(cur.stats.bestStreak, streak),
        },
        challenges: updateChallengesAfterMatch(cur.challenges, {
          eliminations: res.eliminations,
          headshots: res.headshots,
          wins: res.result === 'win' ? 1 : 0,
          matches: 1,
          damage: res.damage,
        }),
        battlePass: nextBp,
      };
      persistProfile(updated);

      const record: MatchRecord = {
        id: `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        mode: res.mode,
        mapId: res.mapId,
        mapName: getArenaById(res.mapId).name,
        result: res.result,
        scoreFor: res.scoreFor,
        scoreAgainst: res.scoreAgainst,
        eliminations: res.eliminations,
        deaths: res.deaths,
        headshots: res.headshots,
        damage: res.damage,
        xpEarned: res.xpEarned,
        keysEarned: res.keysEarned,
        playedAt: new Date().toISOString(),
      };
      setMatchHistory((prev) => [record, ...prev].slice(0, 20));
      if (!updated.isGuest) {
        saveMatchRecord(updated.uid, record).catch((err) => console.error('Match log error:', err));
      }
      if (nextTier > prevTier) {
        notify(`Battle Pass Tier ${nextTier} unlocked! (+${gainedBpXp} BP XP)`);
      } else if (leveledUp) {
        notify(`Level Up! You reached Level ${level}.`);
      }
    },
    [notify, persistProfile]
  );

  // Mount Three.js engine once
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;
    const engine = new BlockfrontEngine(
      mount,
      setHud,
      handleMatchCompleted,
      (action) => {
        setInHub(false);
        if (action === 'queue-1v1') {
          engine.showMenuArena('hub-lobby');
          setTab('play');
          gameNetwork.send({ type: 'queue:join', mode: '1v1' });
          notify('Searching for 1V1 match...');
        } else if (action === 'queue-2v2') {
          engine.showMenuArena('hub-lobby');
          setTab('play');
          gameNetwork.send({ type: 'queue:join', mode: '2v2' });
          notify('Searching for 2V2 match...');
        } else if (action === 'queue-tdm') {
          engine.showMenuArena('hub-lobby');
          setTab('play');
          gameNetwork.send({ type: 'queue:join', mode: 'tdm' });
          notify('Searching for TDM match...');
        } else if (action === 'practice') {
          setInMatch(true);
          engine.startPractice({
            mapId: 'container-yard',
            difficulty: 'skilled',
            teamSize: 1,
            loadout: profileRef.current.loadout,
            skins: profileRef.current.skins,
          });
        } else if (action === 'armory') {
          engine.showMenuArena('hub-lobby');
          setTab('loadout');
        } else if (action === 'shop') {
          engine.showMenuArena('hub-lobby');
          setTab('shop');
        } else if (action === 'career') {
          engine.showMenuArena('hub-lobby');
          setTab('career');
        }
      }
    );
    engineRef.current = engine;
    engine.setSettings(settings);
    engine.setIdentity(profile.uid, profile.callsign, profile.loadout, profile.skins, profile);
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Firebase bootstrap & auth listener
  useEffect(() => {
    testFirestoreConnection().catch(() => {});
    const unsub = subscribeAuth(async (user) => {
      if (user) {
        setIsAuthenticated(true);
        setShowAuthModal(false);
        try {
          const cloudProfile = await loadOrCreateProfile(user);
          setProfile(cloudProfile);
          engineRef.current?.setIdentity(cloudProfile.uid, cloudProfile.callsign, cloudProfile.loadout, cloudProfile.skins, cloudProfile);
          gameNetwork.connect({
            playerId: cloudProfile.uid,
            callsign: cloudProfile.callsign,
            loadout: cloudProfile.loadout,
            skins: cloudProfile.skins,
          });
          const [acctSettings, matches] = await Promise.all([
            loadAccountSettings(user.uid),
            loadRecentMatches(user.uid),
          ]);
          if (acctSettings) {
            setSettings(acctSettings);
            engineRef.current?.setSettings(acctSettings);
          }
          setMatchHistory(matches);
        } catch (err) {
          console.error('Failed to load Firebase profile:', err);
          notify('Could not sync cloud profile. Please try again.');
        } finally {
          setAuthReady(true);
        }
      } else {
        setIsAuthenticated(false);
        setMatchHistory([]);
        gameNetwork.disconnect();
        const placeholder = loadGuestProfile();
        setProfile(placeholder);
        setAuthReady(true);
      }
    });
    return unsub;
  }, [notify]);

  // WebSocket listeners
  useEffect(() => {
    const unsubStatus = gameNetwork.onStatus(setConnStatus);
    const unsubMsg = gameNetwork.onMessage((msg: ServerMessage) => {
      if (msg.type === 'queue:status') {
        setQueueState({
          mode: msg.mode,
          position: msg.position,
          needed: msg.needed,
          elapsedSec: msg.elapsedSec,
        });
      } else if (msg.type === 'room:snapshot') {
        const prev = activeRoomRef.current;
        setActiveRoom(msg.room);
        setQueueState({ mode: null, position: 0, needed: 0, elapsedSec: 0 });
        const enteredPlay =
          (msg.room.phase === 'countdown' || msg.room.phase === 'playing' || msg.room.phase === 'sudden-death') &&
          (!prev || prev.phase === 'lobby' || prev.phase === 'voting' || prev.phase === 'weapon-pick' || prev.phase === 'match-end');
        if (msg.room.phase === 'weapon-pick' && (!prev || prev.phase !== 'weapon-pick')) {
          setInHub(false);
          setInMatch(false);
          engineRef.current?.showMenuArena(msg.room.mapId);
        }
        if (enteredPlay) {
          setInHub(false);
          setInMatch(true);
          engineRef.current?.startOnlineMatch(msg.room);
        }
      } else if (msg.type === 'error') {
        notify(msg.message);
      }
    });
    return () => {
      unsubStatus();
      unsubMsg();
    };
  }, [notify]);

  const handleUpdateSettings = (next: PlayerSettings) => {
    setSettings(next);
    engineRef.current?.setSettings(next);
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    if (!profile.isGuest) {
      saveAccountSettings(profile.uid, next).catch(() => {});
    }
  };

  const handleEnterHub = () => {
    setInMatch(false);
    setInHub(true);
    engineRef.current?.enterHubLobby();
  };

  const handleHubAction = (action: HubInteractPrompt['action']) => {
    if (action === 'range-rack') {
      engineRef.current?.cycleHubTestWeapon(1);
      return;
    }
    setInHub(false);
    if (action === 'queue-1v1') {
      engineRef.current?.showMenuArena('hub-lobby');
      setTab('play');
      handleQueueMode('1v1');
    } else if (action === 'queue-2v2') {
      engineRef.current?.showMenuArena('hub-lobby');
      setTab('play');
      handleQueueMode('2v2');
    } else if (action === 'queue-tdm') {
      engineRef.current?.showMenuArena('hub-lobby');
      setTab('play');
      handleQueueMode('tdm');
    } else if (action === 'practice') {
      handleStartPractice(practiceMapId);
    } else if (action === 'armory') {
      engineRef.current?.showMenuArena('hub-lobby');
      setTab('loadout');
    } else if (action === 'shop') {
      engineRef.current?.showMenuArena('hub-lobby');
      setTab('shop');
    } else if (action === 'career') {
      engineRef.current?.showMenuArena('hub-lobby');
      setTab('career');
    }
  };

  const handleStartPractice = (mapId = practiceMapId) => {
    setInHub(false);
    setInMatch(true);
    setActiveRoom(null);
    engineRef.current?.startPractice({
      mapId,
      difficulty: practiceDifficulty,
      teamSize: practiceTeamSize,
      loadout: profile.loadout,
      skins: profile.skins,
    });
  };

  const handleQueueMode = (mode: Exclude<GameMode, 'practice' | 'custom'>) => {
    if (connStatus !== 'connected') {
      gameNetwork.connect({
        playerId: profile.uid,
        callsign: profile.callsign,
        loadout: profile.loadout,
        skins: profile.skins,
      });
    }
    gameNetwork.send({ type: 'queue:join', mode });
    notify(`Searching for ${mode.toUpperCase()} match...`);
  };

  const handleCreateCustom = () => {
    gameNetwork.send({
      type: 'lobby:create',
      mode: 'custom',
      settings: { roundsToWin: 5, roundTimeSec: 90, botFill: true, botDifficulty: 'skilled' },
    });
  };

  const handleJoinCustom = () => {
    const code = joinCodeInput.trim().toUpperCase();
    if (code.length < 4) {
      notify('Enter a 6-character lobby code.');
      return;
    }
    gameNetwork.send({ type: 'lobby:join', roomCode: code });
  };

  const handleLeaveMatch = () => {
    if (activeRoom) {
      gameNetwork.send({ type: 'lobby:leave' });
      setActiveRoom(null);
    }
    setInMatch(false);
    setInHub(false);
    engineRef.current?.showMenuArena(previewMapId);
  };

  const handleRematch = () => {
    if (activeRoom) {
      gameNetwork.send({ type: 'match:rematch' });
    } else {
      handleStartPractice(hud.mapId);
    }
  };

  const handleEquipWeapon = (slot: WeaponSlot, weaponId: string) => {
    const nextLoadout = { ...profile.loadout, [slot]: weaponId };
    engineRef.current?.updateLoadout(nextLoadout, profile.skins);
    persistProfile({
      ...profile,
      loadout: nextLoadout,
    });
  };

  const handleUnlockWeapon = (weapon: WeaponSpec) => {
    if (profile.keys < weapon.unlockCost) return;
    if (profile.unlockedWeapons.includes(weapon.id)) return;
    persistProfile({
      ...profile,
      keys: profile.keys - weapon.unlockCost,
      unlockedWeapons: [...profile.unlockedWeapons, weapon.id],
      loadout: { ...profile.loadout, [weapon.slot]: weapon.id },
    });
    notify(`Unlocked and equipped ${weapon.name}!`);
  };

  const handleEquipSkin = (slot: WeaponSlot, skinId: string) => {
    persistProfile({
      ...profile,
      skins: { ...profile.skins, [slot]: skinId },
    });
  };

  const handleUnlockSkin = (skinId: string, cost: number) => {
    const cur = profileRef.current;
    if (cur.keys < cost || cur.unlockedSkins.includes(skinId)) return;
    persistProfile({
      ...cur,
      keys: cur.keys - cost,
      unlockedSkins: [...cur.unlockedSkins, skinId],
    });
    notify('Wrap unlocked!');
  };

  const handleEquipSkinAllSlots = (skinId: string) => {
    const cur = profileRef.current;
    persistProfile({
      ...cur,
      skins: { primary: skinId, secondary: skinId, melee: skinId, utility: skinId },
    });
    notify('Wrap applied to all weapon slots.');
  };

  const applyBpReward = (base: PlayerProfile, reward: BattlePassReward): { next: PlayerProfile; note: string } => {
    const refund = RARITY_META[reward.rarity].refundKeys;
    if (reward.kind === 'keys') {
      const amt = reward.amount ?? 0;
      return { next: { ...base, keys: base.keys + amt }, note: `+${amt} Block Keys` };
    }
    if (reward.kind === 'xp') {
      const amt = reward.amount ?? 0;
      const { level, xp } = applyXpGain(base.level, base.xp, amt);
      return { next: { ...base, level, xp }, note: `+${amt} Player XP` };
    }
    if (reward.kind === 'skin' && reward.itemId) {
      if (base.unlockedSkins.includes(reward.itemId)) {
        return { next: { ...base, keys: base.keys + refund }, note: `${reward.label} owned (+${refund} Keys)` };
      }
      return {
        next: { ...base, unlockedSkins: [...base.unlockedSkins, reward.itemId] },
        note: `${reward.label} wrap unlocked`,
      };
    }
    if (reward.kind === 'char-skin' && reward.itemId) {
      const unlocked = base.unlockedCharSkins ?? ['slate-tactician'];
      if (unlocked.includes(reward.itemId)) {
        return { next: { ...base, keys: base.keys + refund }, note: `${reward.label} owned (+${refund} Keys)` };
      }
      return {
        next: { ...base, unlockedCharSkins: [...unlocked, reward.itemId] },
        note: `${reward.label} operator unlocked`,
      };
    }
    if (reward.kind === 'finisher' && reward.itemId) {
      const unlocked = base.unlockedFinishers ?? ['prism-shatter'];
      if (unlocked.includes(reward.itemId)) {
        return { next: { ...base, keys: base.keys + refund }, note: `${reward.label} owned (+${refund} Keys)` };
      }
      return {
        next: { ...base, unlockedFinishers: [...unlocked, reward.itemId] },
        note: `${reward.label} finisher unlocked`,
      };
    }
    return { next: base, note: reward.label };
  };

  const handleUnlockBattlePassPremium = () => {
    const cur = profileRef.current;
    const bp = ensureBattlePassState(cur.battlePass);
    if (bp.premium || cur.keys < BP_PREMIUM_COST) return;
    persistProfile({
      ...cur,
      keys: cur.keys - BP_PREMIUM_COST,
      battlePass: { ...bp, premium: true },
    });
    notify('Season 1 Premium Battle Pass unlocked!');
  };

  const handleClaimTierReward = (tierNum: number, track: 'free' | 'premium') => {
    const cur = profileRef.current;
    const bp = ensureBattlePassState(cur.battlePass);
    const { unlockedTier } = getBattlePassTierInfo(bp.xp);
    if (tierNum < 1 || tierNum > unlockedTier) return;
    const tierSpec = BATTLE_PASS_TIERS.find((t) => t.tier === tierNum);
    if (!tierSpec) return;

    if (track === 'free') {
      if (bp.claimedFree.includes(tierNum)) return;
      const applied = applyBpReward(cur, tierSpec.free);
      persistProfile({
        ...applied.next,
        battlePass: { ...bp, claimedFree: [...bp.claimedFree, tierNum] },
      });
      notify(`Tier ${tierNum} claimed: ${applied.note}!`);
    } else {
      if (!bp.premium || bp.claimedPremium.includes(tierNum)) return;
      const applied = applyBpReward(cur, tierSpec.premium);
      persistProfile({
        ...applied.next,
        battlePass: { ...bp, claimedPremium: [...bp.claimedPremium, tierNum] },
      });
      notify(`Premium Tier ${tierNum} claimed: ${applied.note}!`);
    }
  };

  const handleClaimAllBattlePassRewards = () => {
    const cur = profileRef.current;
    const bp = ensureBattlePassState(cur.battlePass);
    const { unlockedTier } = getBattlePassTierInfo(bp.xp);
    let nextProfile = cur;
    const nextClaimedFree = [...bp.claimedFree];
    const nextClaimedPremium = [...bp.claimedPremium];
    let claimedCount = 0;

    for (const tierSpec of BATTLE_PASS_TIERS) {
      if (tierSpec.tier > unlockedTier) break;
      if (!nextClaimedFree.includes(tierSpec.tier)) {
        nextProfile = applyBpReward(nextProfile, tierSpec.free).next;
        nextClaimedFree.push(tierSpec.tier);
        claimedCount += 1;
      }
      if (bp.premium && !nextClaimedPremium.includes(tierSpec.tier)) {
        nextProfile = applyBpReward(nextProfile, tierSpec.premium).next;
        nextClaimedPremium.push(tierSpec.tier);
        claimedCount += 1;
      }
    }

    if (claimedCount === 0) return;
    persistProfile({
      ...nextProfile,
      battlePass: { ...bp, claimedFree: nextClaimedFree, claimedPremium: nextClaimedPremium },
    });
    notify(`Claimed ${claimedCount} Battle Pass reward${claimedCount === 1 ? '' : 's'}!`);
  };

  const handleClaimWeeklyMission = (missionId: string) => {
    const cur = profileRef.current;
    const bp = ensureBattlePassState(cur.battlePass);
    const mission = bp.weeklyMissions.find((m) => m.id === missionId);
    if (!mission || mission.claimed || mission.progress < mission.target) return;

    const prevTier = getBattlePassTierInfo(bp.xp).unlockedTier;
    const nextXp = Math.min(BP_MAX_XP, bp.xp + mission.rewardBpXp);
    const nextTier = getBattlePassTierInfo(nextXp).unlockedTier;

    persistProfile({
      ...cur,
      keys: cur.keys + mission.rewardKeys,
      battlePass: {
        ...bp,
        xp: nextXp,
        weeklyMissions: bp.weeklyMissions.map((m) => (m.id === missionId ? { ...m, claimed: true } : m)),
      },
    });
    if (nextTier > prevTier) {
      notify(`Mission claimed! +${mission.rewardBpXp} BP XP, +${mission.rewardKeys} Keys — Reached Tier ${nextTier}!`);
    } else {
      notify(`Mission claimed! +${mission.rewardBpXp} BP XP and +${mission.rewardKeys} Block Keys.`);
    }
  };

  const handleEquipCharSkin = (charSkinId: string) => {
    const cur = profileRef.current;
    persistProfile({
      ...cur,
      equippedCharSkin: charSkinId,
    });
    notify('Operator skin equipped.');
  };

  const handleUnlockCharSkin = (charSkinId: string, cost: number) => {
    const cur = profileRef.current;
    const unlocked = cur.unlockedCharSkins ?? ['slate-tactician'];
    if (cur.keys < cost || unlocked.includes(charSkinId)) return;
    persistProfile({
      ...cur,
      keys: cur.keys - cost,
      unlockedCharSkins: [...unlocked, charSkinId],
      equippedCharSkin: charSkinId,
    });
    notify('Operator skin unlocked and equipped!');
  };

  const handleCaseOpened = (
    caseSpec: CaseSpec,
    wonSkin: SkinSpec,
    isDuplicate: boolean,
    refundKeys: number
  ) => {
    const cur = profileRef.current;
    const alreadyOwned = isDuplicate || cur.unlockedSkins.includes(wonSkin.id);
    const nextSkins = alreadyOwned ? cur.unlockedSkins : [...cur.unlockedSkins, wonSkin.id];
    const nextKeys = Math.max(0, cur.keys - caseSpec.cost + (alreadyOwned ? refundKeys : 0));
    persistProfile({
      ...cur,
      keys: nextKeys,
      unlockedSkins: nextSkins,
    });
    if (alreadyOwned) {
      notify(`Duplicate ${wonSkin.name} — refunded +${refundKeys} Block Keys.`);
    } else {
      notify(`Unboxed ${wonSkin.name}!`);
    }
  };

  const handleEquipFinisher = (finisherId: string) => {
    engineRef.current?.setFinisher(finisherId);
    persistProfile({
      ...profile,
      equippedFinisher: finisherId,
    });
  };

  const handleUnlockFinisher = (finisherId: string, cost: number) => {
    const cur = profile.unlockedFinishers ?? ['prism-shatter'];
    if (profile.keys < cost || cur.includes(finisherId)) return;
    engineRef.current?.setFinisher(finisherId);
    persistProfile({
      ...profile,
      keys: profile.keys - cost,
      unlockedFinishers: [...cur, finisherId],
      equippedFinisher: finisherId,
    });
    notify('Finisher unlocked and equipped!');
  };

  const handleClaimChallenge = (challengeId: string) => {
    const ch = profile.challenges.find((c) => c.id === challengeId);
    if (!ch || ch.claimed || ch.progress < ch.target) return;
    const { level, xp } = applyXpGain(profile.level, profile.xp, ch.rewardXp);
    persistProfile({
      ...profile,
      level,
      xp,
      keys: profile.keys + ch.rewardKeys,
      challenges: profile.challenges.map((c) => (c.id === challengeId ? { ...c, claimed: true } : c)),
    });
    notify(`Claimed +${ch.rewardKeys} Block Keys and +${ch.rewardXp} XP`);
  };

  const handlePreviewMap = (mapId: string) => {
    setPreviewMapId(mapId);
    setPracticeMapId(mapId);
    engineRef.current?.showMenuArena(mapId);
  };

  const handleSignOut = async () => {
    await signOutAccount();
    notify('Signed out.');
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#0b1120] text-slate-100">
      {/* Isolated full-screen WebGL canvas mount (never unmounted by React UI updates) */}
      <div ref={canvasMountRef} className="fixed inset-0 z-0 h-full w-full" />

      {/* Active Match HUD */}
      {inMatch && hud.phase !== 'weapon-pick' && (
        <MatchHud
          hud={hud}
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onResumeLock={() => engineRef.current?.requestPointerLock()}
          onLeaveMatch={handleLeaveMatch}
          onRematch={handleRematch}
          connectionStatus={connStatus}
        />
      )}

      {/* RIVALS-style Pre-Match Weapon Pick Phase (Practice & Online) */}
      {inMatch && hud.phase === 'weapon-pick' && !activeRoom && (
        <WeaponPickModal
          mapName={hud.mapName}
          modeLabel="Bot Practice"
          timeRemainingSec={hud.timeRemainingSec}
          totalSec={15}
          loadout={profile.loadout}
          unlockedWeapons={profile.unlockedWeapons}
          onSelectWeapon={handleEquipWeapon}
          onLockIn={() => engineRef.current?.lockInWeaponPick()}
          onCancel={handleLeaveMatch}
        />
      )}

      {!inMatch && !inHub && activeRoom && activeRoom.phase === 'weapon-pick' && (
        <WeaponPickModal
          mapName={getArenaById(activeRoom.mapId).name}
          modeLabel={activeRoom.mode}
          timeRemainingSec={activeRoom.timeRemainingSec}
          totalSec={15}
          loadout={profile.loadout}
          unlockedWeapons={profile.unlockedWeapons}
          players={activeRoom.players}
          localPlayerId={profile.uid}
          isReady={Boolean(activeRoom.players.find((p) => p.id === profile.uid)?.ready)}
          onSelectWeapon={handleEquipWeapon}
          onLockIn={() => {
            const cur = Boolean(activeRoom.players.find((p) => p.id === profile.uid)?.ready);
            gameNetwork.send({ type: 'lobby:ready', ready: !cur });
          }}
          onCancel={() => {
            gameNetwork.send({ type: 'lobby:leave' });
            setActiveRoom(null);
            engineRef.current?.showMenuArena('hub-lobby');
          }}
        />
      )}

      {/* Interactive 3D Hub Lobby HUD */}
      {inHub && !inMatch && (
        <HubHud
          hud={hud}
          winStreak={profile.stats.winStreak}
          onExitHub={() => {
            setInHub(false);
            engineRef.current?.showMenuArena('hub-lobby');
          }}
          onResumeLock={() => engineRef.current?.requestPointerLock()}
          onTriggerAction={handleHubAction}
          onSelectRangeWeapon={(id) => engineRef.current?.setHubTestWeapon(id)}
        />
      )}

      {/* Pre-Match Lobby / Map Voting Overlay */}
      {!inMatch && !inHub && activeRoom && (activeRoom.phase === 'lobby' || activeRoom.phase === 'voting') && (
        <LobbyModal
          room={activeRoom}
          localPlayerId={profile.uid}
          onLeave={() => {
            gameNetwork.send({ type: 'lobby:leave' });
            setActiveRoom(null);
          }}
          onSwitchTeam={(team: TeamId) => gameNetwork.send({ type: 'lobby:switchTeam', team })}
          onUpdateSettings={(s: Partial<LobbySettings>) => gameNetwork.send({ type: 'lobby:updateSettings', settings: s })}
          onVoteMap={(mapId: string) => gameNetwork.send({ type: 'lobby:voteMap', mapId })}
          onStartMatch={() => gameNetwork.send({ type: 'lobby:start' })}
        />
      )}

      {/* Shell Navigation & Views (Hidden during active match or walking Hub) */}
      {!inMatch && !inHub && (
        <div className="relative z-10 flex h-full w-full flex-col">
          {/* Contrast scrim over live 3D hub flyover */}
          <div
            className={`pointer-events-none fixed inset-0 z-0 transition-colors duration-200 ${
              tab === 'play'
                ? 'bg-gradient-to-r from-[#0b1120]/86 via-[#0b1120]/50 to-[#0b1120]/15'
                : 'bg-[#0b1120]/90'
            }`}
          />

          {/* Strict 3-Zone Top Bar Contract */}
          <header className="relative z-10 flex items-center justify-between gap-8 border-b border-white/10 bg-[#0b1120]/88 px-6 py-4">
            <button
              onClick={() => setTab('play')}
              className="font-display text-2xl font-extrabold tracking-tight text-white whitespace-nowrap shrink-0"
            >
              BLOCKFRONT
            </button>

            <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300">
              {([
                { id: 'play', label: 'Play' },
                { id: 'loadout', label: 'Loadout' },
                { id: 'shop', label: 'Shop' },
                { id: 'pass', label: 'Pass' },
                { id: 'maps', label: 'Maps' },
                { id: 'career', label: 'Career' },
              ] as const).map((item) => {
                const passBadge = item.id === 'pass' ? countClaimableBattlePassItems(profile.battlePass).total : 0;
                return (
                  <button
                    key={item.id}
                    onClick={() => setTab(item.id)}
                    className={`flex items-center gap-1.5 pb-0.5 transition-colors whitespace-nowrap shrink-0 ${
                      tab === item.id
                        ? 'text-white border-b-2 border-amber-400'
                        : 'hover:text-white'
                    }`}
                  >
                    {item.label}
                    {passBadge > 0 && (
                      <span className="rounded-full bg-amber-400 px-1.5 py-0.5 font-mono-nums text-[10px] leading-none font-black text-slate-950">
                        {passBadge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="flex items-center shrink-0">
              {profile.isGuest ? (
                <button
                  onClick={() => setShowAuthModal(true)}
                  className="rounded bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 whitespace-nowrap shrink-0"
                >
                  Sign In
                </button>
              ) : (
                <button
                  onClick={() => setTab('career')}
                  className="rounded border border-white/15 bg-[#111827] px-4 py-2 text-xs font-semibold text-white hover:border-amber-400 whitespace-nowrap shrink-0"
                >
                  {profile.callsign} · Lvl {profile.level}
                </button>
              )}
            </div>
          </header>

          {/* Mobile Nav */}
          <div className="relative z-10 flex md:hidden items-center justify-around border-b border-white/10 bg-[#0b1120]/95 px-2 py-2 text-xs font-medium">
            {(['play', 'loadout', 'shop', 'pass', 'maps', 'career'] as TabId[]).map((id) => {
              const passBadge = id === 'pass' ? countClaimableBattlePassItems(profile.battlePass).total : 0;
              return (
                <button
                  key={id}
                  onClick={() => setTab(id)}
                  className={`flex items-center gap-1 px-2 py-1 capitalize ${tab === id ? 'text-amber-400 font-bold' : 'text-slate-300'}`}
                >
                  {id}
                  {passBadge > 0 && (
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Main Content Area */}
          <main className="relative z-10 flex-1 overflow-hidden">
            {tab === 'play' && (
              <div className="mx-auto flex h-full max-w-[1280px] flex-col justify-center overflow-y-auto px-6 py-8 bf-scrollbar">
                <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
                  {/* Hero Left Column */}
                  <div className="lg:col-span-6">
                    <div className="text-xs font-medium text-amber-400">
                      Competitive Arena FPS · First to 5 Rounds · 150 HP
                    </div>
                    <h1
                      className="mt-2 font-display text-6xl font-extrabold leading-[0.95] tracking-tight text-white sm:text-7xl"
                      style={{ textWrap: 'balance' }}
                    >
                      Fast Duels. Sharp Aim. Zero Download.
                    </h1>
                    <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-300">
                      Drop into compact 1v1 and 2v2 arena duels with sprint-slide movement, responsive ADS,
                      14 original weapons, and real-time online matchmaking.
                    </p>

                    <div className="mt-6 flex flex-wrap items-center gap-3">
                      <button
                        onClick={handleEnterHub}
                        className="rounded bg-sky-400 px-7 py-3 text-sm font-black text-slate-950 hover:bg-sky-300 whitespace-nowrap"
                      >
                        Enter Hub Lobby
                      </button>
                      <button
                        onClick={() => handleStartPractice(practiceMapId)}
                        className="rounded bg-amber-500 px-6 py-3 text-sm font-bold text-slate-950 hover:bg-amber-400 whitespace-nowrap"
                      >
                        Play Bot Practice
                      </button>
                      <button
                        onClick={() => handleQueueMode('1v1')}
                        className="rounded border border-white/20 bg-[#111827] px-6 py-3 text-sm font-semibold text-white hover:border-amber-400 whitespace-nowrap"
                      >
                        Queue 1v1 Duel
                      </button>
                      <button
                        onClick={() => setShowSettingsModal(true)}
                        className="rounded px-4 py-3 text-sm font-medium text-slate-300 hover:text-white whitespace-nowrap"
                      >
                        Settings
                      </button>
                    </div>

                    {/* Queue Status Banner */}
                    {queueState.mode && (
                      <div className="mt-5 flex max-w-md items-center justify-between rounded border border-amber-400/40 bg-[#111827] px-4 py-3">
                        <div>
                          <div className="text-sm font-semibold text-white">
                            Searching {queueState.mode.toUpperCase()} ({queueState.position}/{queueState.needed})
                          </div>
                          <div className="font-mono-nums text-xs text-slate-400">
                            Elapsed: {queueState.elapsedSec}s · Waiting for real players
                          </div>
                        </div>
                        <button
                          onClick={() => gameNetwork.send({ type: 'queue:leave' })}
                          className="rounded border border-white/15 px-3 py-1 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
                        >
                          Cancel
                        </button>
                      </div>
                    )}

                    <div className="mt-8 flex flex-wrap items-center gap-4 text-xs text-slate-300">
                      <span>Level {profile.level}</span>
                      <span>·</span>
                      <span className="font-mono-nums text-amber-400">{profile.keys} Block Keys</span>
                      <span>·</span>
                      <span>{profile.stats.wins} Wins</span>
                      <span>·</span>
                      <span className="font-mono-nums text-sky-300">
                        Win Streak: {profile.stats.winStreak}
                      </span>
                    </div>
                  </div>

                  {/* Right Column: Mode Selector & Custom Lobby */}
                  <div className="space-y-4 rounded-lg border border-white/12 bg-[#0f172a]/92 p-5 lg:col-span-6">
                    <div className="flex items-center justify-between border-b border-white/10 pb-3">
                      <h2 className="font-display text-2xl font-bold text-white">Game Modes</h2>
                      <span className="text-xs text-slate-400">
                        {connStatus === 'connected' ? 'Multiplayer Connected' : 'Offline Practice Ready'}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      {([
                        { mode: '1v1', title: '1v1 Duel', desc: 'First to 5 rounds · Ranked format' },
                        { mode: '2v2', title: '2v2 Team Duel', desc: 'Two squads · Shared scoreboard' },
                        { mode: 'tdm', title: 'Team Deathmatch', desc: 'Large maps · First to 25 elims' },
                        { mode: 'ffa', title: 'Free-For-All', desc: 'Large maps · First to 15 elims' },
                      ] as const).map((item) => (
                        <button
                          key={item.mode}
                          onClick={() => handleQueueMode(item.mode)}
                          className="flex flex-col items-start rounded border border-white/10 bg-[#111827] p-3.5 text-left transition-colors hover:border-amber-400"
                        >
                          <span className="font-display text-xl font-bold text-white">{item.title}</span>
                          <span className="mt-0.5 text-[11px] text-slate-400">{item.desc}</span>
                        </button>
                      ))}
                    </div>

                    {/* Bot Practice Quick Config */}
                    <div className="rounded border border-white/10 bg-[#111827] p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-white">Bot Practice Setup</span>
                        <div className="flex items-center gap-1 rounded bg-[#0b1120] p-0.5 text-[11px]">
                          {([1, 2] as const).map((sz) => (
                            <button
                              key={sz}
                              onClick={() => setPracticeTeamSize(sz)}
                              className={`rounded px-2.5 py-1 font-semibold ${
                                practiceTeamSize === sz ? 'bg-amber-500 text-slate-950' : 'text-slate-400'
                              }`}
                            >
                              {sz}v{sz}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2.5">
                        <select
                          value={practiceMapId}
                          onChange={(e) => handlePreviewMap(e.target.value)}
                          className="rounded border border-white/15 bg-[#0b1120] px-2.5 py-1.5 text-xs text-white outline-none focus:border-amber-400"
                        >
                          {ARENAS.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.name}
                            </option>
                          ))}
                        </select>
                        <select
                          value={practiceDifficulty}
                          onChange={(e) => setPracticeDifficulty(e.target.value as BotDifficulty)}
                          className="rounded border border-white/15 bg-[#0b1120] px-2.5 py-1.5 text-xs text-white outline-none focus:border-amber-400"
                        >
                          <option value="rookie">Rookie Bots</option>
                          <option value="skilled">Skilled Bots</option>
                          <option value="veteran">Veteran Bots</option>
                        </select>
                      </div>
                    </div>

                    {/* Custom Private Lobby */}
                    <div className="rounded border border-white/10 bg-[#111827] p-4">
                      <div className="mb-2 text-sm font-semibold text-white">Custom Private Lobby</div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          onClick={handleCreateCustom}
                          className="rounded bg-slate-800 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-700 whitespace-nowrap"
                        >
                          Create Lobby
                        </button>
                        <input
                          type="text"
                          maxLength={6}
                          value={joinCodeInput}
                          onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                          placeholder="Room Code"
                          className="flex-1 min-w-[110px] rounded border border-white/15 bg-[#0b1120] px-3 py-2 font-mono-nums text-xs uppercase text-white outline-none focus:border-amber-400"
                        />
                        <button
                          onClick={handleJoinCustom}
                          className="rounded border border-amber-400/50 bg-amber-500/15 px-4 py-2 text-xs font-bold text-amber-300 hover:bg-amber-500/25 whitespace-nowrap"
                        >
                          Join
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {tab === 'loadout' && (
              <LoadoutArmory
                profile={profile}
                onEquipWeapon={handleEquipWeapon}
                onUnlockWeapon={handleUnlockWeapon}
                onEquipSkin={handleEquipSkin}
                onUnlockSkin={handleUnlockSkin}
                onEquipFinisher={handleEquipFinisher}
                onUnlockFinisher={handleUnlockFinisher}
              />
            )}

            {tab === 'shop' && (
              <ShopView
                profile={profile}
                onUnlockWeapon={handleUnlockWeapon}
                onEquipWeapon={handleEquipWeapon}
                onUnlockSkin={handleUnlockSkin}
                onEquipSkinAllSlots={handleEquipSkinAllSlots}
                onUnlockCharSkin={handleUnlockCharSkin}
                onEquipCharSkin={handleEquipCharSkin}
                onCaseOpened={handleCaseOpened}
              />
            )}

            {tab === 'pass' && (
              <BattlePassView
                profile={profile}
                onUnlockPremium={handleUnlockBattlePassPremium}
                onClaimTierReward={handleClaimTierReward}
                onClaimAllRewards={handleClaimAllBattlePassRewards}
                onClaimWeeklyMission={handleClaimWeeklyMission}
                onEquipSkinAllSlots={handleEquipSkinAllSlots}
              />
            )}

            {tab === 'maps' && (
              <MapsView
                activePreviewMapId={previewMapId}
                onPreviewMap={handlePreviewMap}
                onPracticeMap={(mapId) => handleStartPractice(mapId)}
              />
            )}

            {tab === 'career' && (
              <CareerView
                profile={profile}
                matchHistory={matchHistory}
                onClaimChallenge={handleClaimChallenge}
                onOpenAuth={() => setShowAuthModal(true)}
                onSignOut={handleSignOut}
              />
            )}
          </main>
        </div>
      )}

      {/* Auth Gate: only Username + Password or Google sign-in */}
      {authReady && (!isAuthenticated || showAuthModal) && (
        <AuthModal
          dismissible={isAuthenticated}
          onClose={() => setShowAuthModal(false)}
          onSuccess={() => {
            setShowAuthModal(false);
            notify('Signed in to Blockfront.');
          }}
        />
      )}

      {/* Settings Modal */}
      {showSettingsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
          <div className="w-full max-w-md rounded-lg border border-white/15 bg-[#0f172a] p-6">
            <h2 className="font-display text-3xl font-bold text-white mb-4">Controls & Settings</h2>
            <SettingsPanel settings={settings} onChange={handleUpdateSettings} />
            <button
              onClick={() => setShowSettingsModal(false)}
              className="mt-5 w-full rounded bg-amber-500 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded border border-amber-400/50 bg-[#0f172a] px-5 py-2.5 text-sm font-medium text-white shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <BlockfrontApp />
    </ErrorBoundary>
  );
}
