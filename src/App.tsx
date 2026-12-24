import { Component, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { type User } from 'firebase/auth';
import { Crown, Link2, Trophy, Users } from 'lucide-react';
import { AuthModal } from './components/AuthModal';
import { BattlePassView } from './components/BattlePassView';
import { CareerView } from './components/CareerView';
import { HubHud } from './components/HubHud';
import { LoadoutArmory } from './components/LoadoutArmory';
import { LobbyModal } from './components/LobbyModal';
import { MapsView } from './components/MapsView';
import { MatchHud } from './components/MatchHud';
import { MobileTouchHud } from './components/MobileTouchHud';
import { SettingsPanel } from './components/SettingsPanel';
import { ShopView } from './components/ShopView';
import { SocialDrawer } from './components/SocialDrawer';
import { WeaponPickModal } from './components/WeaponPickModal';
import { BlockfrontEngine, type HudState } from './game/engine';
import {
  acceptFriendRequest,
  auth,
  loadAccountSettings,
  loadFriendships,
  loadGlobalLeaderboard,
  loadOrCreateProfile,
  loadRecentMatches,
  lookupPlayerByCallsign,
  removeFriendRelation,
  saveAccountSettings,
  saveLoadoutPreferencesToCloud,
  saveMatchRecord,
  saveProfileToCloud,
  sendFriendRequest,
  signOutAccount,
  subscribeAuth,
  testFirestoreConnection,
} from './services/firebase';
import {
  loadLocalLoadoutPrefs,
  normalizeAttachmentsMap,
  normalizePerksSelection,
  saveLocalLoadoutPrefs,
} from './services/loadoutPrefs';
import { gameNetwork } from './services/network';
import { ARENAS, getArenaById } from './shared/maps';
import {
  attachmentUnlockKey,
  DEFAULT_PERKS,
  getPerkById,
  getWeaponAttachments,
} from './shared/gunsmith';
import { applyWeaponMasteryUpdates, GUN_GAME_LADDER } from './shared/mastery';
import {
  applyXpGain,
  createDefaultProfile,
  DEFAULT_SETTINGS,
  generateDailyChallenges,
  todayKey,
  updateChallengesAfterMatch,
} from './shared/progression';
import {
  computeRankedDelta,
  formatPrestigeBadge,
  getRankInfo,
  MAX_PRESTIGE,
  PRESTIGE_UNLOCK_LEVEL,
} from './shared/ranked';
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
  AttachmentSlot,
  BattlePassReward,
  BotDifficulty,
  CaseSpec,
  FriendRelation,
  GameMode,
  HubInteractPrompt,
  LeaderboardEntry,
  LobbySettings,
  MatchRecord,
  PartyState,
  PerkId,
  PerkSelection,
  PerkSlot,
  PlayerProfile,
  PlayerSettings,
  QueueMode,
  RoomSnapshot,
  ServerMessage,
  SkinSpec,
  TeamId,
  WeaponAttachmentSelection,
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
        const savedPrefs = loadLocalLoadoutPrefs(parsed.uid);
        const weaponAttachments = savedPrefs
          ? { ...normalizeAttachmentsMap(parsed.weaponAttachments), ...savedPrefs.weaponAttachments }
          : normalizeAttachmentsMap(parsed.weaponAttachments);
        const perks = savedPrefs ? savedPrefs.perks : normalizePerksSelection(parsed.perks);
        return {
          ...parsed,
          weaponAttachments,
          unlockedAttachments: Array.from(new Set(parsed.unlockedAttachments ?? [])),
          perks,
          unlockedPerks: Array.from(
            new Set(['lightweight', 'sleight-of-hand', 'quick-fix', ...(parsed.unlockedPerks ?? [])])
          ),
          isGuest: true,
        };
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
  kothHill: null,
  gunTier: 0,
  gunMaxTier: GUN_GAME_LADDER.length,
  grappleCooldownPct: 1,
  grappleActive: false,
  wallRunning: false,
  perks: DEFAULT_PERKS,
  streakKills: 0,
  streakCosts: { uav: 3, turret: 5, orbital: 7 },
  streaksReady: { uav: false, turret: false, orbital: false },
  uavActive: false,
  minimapBlips: [],
  killcam: null,
  spectating: null,
  weaponBreakdown: {},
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
  const [practiceMode, setPracticeMode] = useState<'duel' | 'gun-game' | 'koth'>('duel');
  const [customMode, setCustomMode] = useState<GameMode>('custom');

  // Ranked leaderboard, social, party & deep-link state
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [friendships, setFriendships] = useState<FriendRelation[]>([]);
  const [friendsOnline, setFriendsOnline] = useState<Record<string, 'online' | 'in-lobby' | 'in-match'>>({});
  const [party, setParty] = useState<PartyState | null>(null);
  const [partyInvite, setPartyInvite] = useState<{ partyCode: string; fromCallsign: string } | null>(null);
  const [showSocialDrawer, setShowSocialDrawer] = useState(false);

  // Mobile touch state
  const [hasCoarsePointer, setHasCoarsePointer] = useState(() =>
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(pointer: coarse)')?.matches || navigator.maxTouchPoints > 0)
  );
  const [mobileMatchPaused, setMobileMatchPaused] = useState(false);
  const [mobileHubMenuOpen, setMobileHubMenuOpen] = useState(false);
  const [mobileScoreboard, setMobileScoreboard] = useState(false);

  // Deep-link URL query parameters (?room=CODE, ?party=CODE)
  const initialQuery = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const pendingRoomJoinRef = useRef<string | null>(initialQuery?.get('room')?.trim().toUpperCase() || null);
  const pendingPartyJoinRef = useRef<string | null>(initialQuery?.get('party')?.trim().toUpperCase() || null);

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
  const friendshipsRef = useRef<FriendRelation[]>(friendships);
  friendshipsRef.current = friendships;

  const touchActive =
    settings.touchControls === 'on'
      ? true
      : settings.touchControls === 'off'
      ? false
      : hasCoarsePointer;

  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((cur) => (cur === msg ? '' : cur));
    }, 3200);
  }, []);

  const refreshLeaderboard = useCallback(async () => {
    try {
      const list = await loadGlobalLeaderboard(50);
      setLeaderboard(list);
      engineRef.current?.updateLeaderboardBoard(list);
    } catch {
      // ignore leaderboard fetch failures on guest/offline
    }
  }, []);

  const refreshFriendships = useCallback(async (uid: string) => {
    if (!uid || profileRef.current.isGuest) return;
    try {
      const list = await loadFriendships(uid);
      setFriendships(list);
    } catch {
      // ignore transient error
    }
  }, []);

  const pendingPrefsSyncRef = useRef<{
    timer: number | null;
    uid: string;
    attachments: Record<string, WeaponAttachmentSelection>;
    perks: PerkSelection;
  } | null>(null);

  const flushPendingPrefsSync = useCallback(() => {
    const pending = pendingPrefsSyncRef.current;
    if (!pending) return;
    if (pending.timer !== null) {
      window.clearTimeout(pending.timer);
    }
    pendingPrefsSyncRef.current = null;
    saveLoadoutPreferencesToCloud(pending.uid, pending.attachments, pending.perks).catch((err) => {
      console.error('Failed to save loadout preferences:', err);
      notify('Could not sync Gunsmith preferences to cloud. Saved locally.');
    });
  }, [notify]);

  useEffect(() => {
    const onHide = () => flushPendingPrefsSync();
    window.addEventListener('pagehide', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      flushPendingPrefsSync();
    };
  }, [flushPendingPrefsSync]);

  const scheduleCloudPrefsSync = useCallback(
    (uid: string, attachments: Record<string, WeaponAttachmentSelection>, perks: PerkSelection) => {
      const prev = pendingPrefsSyncRef.current;
      if (prev && prev.timer !== null) {
        window.clearTimeout(prev.timer);
      }
      const timer = window.setTimeout(() => {
        flushPendingPrefsSync();
      }, 1000);
      pendingPrefsSyncRef.current = { timer, uid, attachments, perks };
    },
    [flushPendingPrefsSync]
  );

  const persistProfile = useCallback((next: PlayerProfile, options?: { skipCloud?: boolean }) => {
    profileRef.current = next;
    setProfile(next);
    saveLocalLoadoutPrefs(next.uid, next.weaponAttachments, next.perks);
    if (next.isGuest) {
      try {
        localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
    } else if (!options?.skipCloud) {
      const pending = pendingPrefsSyncRef.current;
      if (pending && pending.uid === next.uid) {
        if (pending.timer !== null) {
          window.clearTimeout(pending.timer);
        }
        pendingPrefsSyncRef.current = null;
      }
      saveProfileToCloud(next).catch((err) => {
        console.error('Failed to sync profile:', err);
        notify('Could not sync profile to cloud. Saved locally.');
      });
    }
    gameNetwork.send({
      type: 'lobby:loadout',
      loadout: next.loadout,
      skins: next.skins,
      attachments: next.weaponAttachments,
      perks: next.perks,
    });
    engineRef.current?.setIdentity(next.uid, next.callsign, next.loadout, next.skins, next);
  }, [notify]);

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

      const masteryUpdate = applyWeaponMasteryUpdates(
        cur.weaponMastery,
        cur.unlockedSkins,
        res.weaponBreakdown
      );

      const isRanked = res.mode === 'ranked-1v1' || res.mode === 'ranked-2v2';
      const curMmr = cur.mmr ?? 1000;
      const mmrDelta = isRanked
        ? res.mmrDelta ??
          computeRankedDelta(
            curMmr,
            curMmr,
            res.result,
            res.eliminations,
            res.headshots,
            (cur.rankedMatches ?? 0) < 5
          )
        : 0;
      const nextMmr = isRanked ? Math.max(0, res.newMmr ?? curMmr + mmrDelta) : curMmr;

      const updated: PlayerProfile = {
        ...cur,
        level,
        xp,
        keys: cur.keys + res.keysEarned,
        mmr: nextMmr,
        rankedWins: (cur.rankedWins ?? 0) + (isRanked && res.result === 'win' ? 1 : 0),
        rankedMatches: (cur.rankedMatches ?? 0) + (isRanked ? 1 : 0),
        rankedPeakMmr: Math.max(cur.rankedPeakMmr ?? curMmr, nextMmr),
        weaponMastery: masteryUpdate.nextMastery,
        unlockedSkins: masteryUpdate.nextUnlockedSkins,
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
        if (isRanked) {
          window.setTimeout(() => {
            refreshLeaderboard().catch(() => {});
          }, 500);
        }
      }

      if (masteryUpdate.newlyUnlockedCamos.length > 0) {
        const first = masteryUpdate.newlyUnlockedCamos[0];
        notify(`Weapon Mastery Camo Unlocked: ${first.name}!`);
      } else if (isRanked && mmrDelta !== 0) {
        notify(`Ranked MMR ${mmrDelta >= 0 ? '+' : ''}${mmrDelta} (${getRankInfo(nextMmr).label})`);
      } else if (nextTier > prevTier) {
        notify(`Battle Pass Tier ${nextTier} unlocked! (+${gainedBpXp} BP XP)`);
      } else if (leveledUp) {
        notify(`Level Up! You reached Level ${level}.`);
      }
    },
    [notify, persistProfile, refreshLeaderboard]
  );

  // Detect coarse pointer changes dynamically
  useEffect(() => {
    const mq = window.matchMedia?.('(pointer: coarse)');
    if (!mq) return;
    const onChange = () => setHasCoarsePointer(mq.matches || navigator.maxTouchPoints > 0);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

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
        setMobileHubMenuOpen(false);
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
          setMobileMatchPaused(false);
          engine.startPractice({
            mapId: 'container-yard',
            difficulty: 'skilled',
            teamSize: 1,
            practiceMode: 'duel',
            loadout: profileRef.current.loadout,
            skins: profileRef.current.skins,
            attachments: profileRef.current.weaponAttachments,
            perks: profileRef.current.perks,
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

  const hydrateAuthenticatedUser = useCallback(async (user: User): Promise<boolean> => {
    try {
      const cloudProfile = await loadOrCreateProfile(user);
      profileRef.current = cloudProfile;
      setProfile(cloudProfile);
      setIsAuthenticated(true);
      setShowAuthModal(false);
      engineRef.current?.setIdentity(
        cloudProfile.uid,
        cloudProfile.callsign,
        cloudProfile.loadout,
        cloudProfile.skins,
        cloudProfile
      );
      gameNetwork.connect({
        playerId: cloudProfile.uid,
        callsign: cloudProfile.callsign,
        loadout: cloudProfile.loadout,
        skins: cloudProfile.skins,
        attachments: cloudProfile.weaponAttachments,
        perks: cloudProfile.perks,
        mmr: cloudProfile.mmr ?? 1000,
        prestige: cloudProfile.prestige ?? 0,
      });
      const [acctSettings, matches, leaders, friends] = await Promise.all([
        loadAccountSettings(user.uid).catch(() => null),
        loadRecentMatches(user.uid).catch(() => []),
        loadGlobalLeaderboard(50).catch(() => []),
        loadFriendships(user.uid).catch(() => []),
      ]);
      if (acctSettings) {
        setSettings(acctSettings);
        engineRef.current?.setSettings(acctSettings);
      }
      setMatchHistory(matches);
      setLeaderboard(leaders);
      engineRef.current?.updateLeaderboardBoard(leaders);
      setFriendships(friends);
      return true;
    } catch (err) {
      console.error('Failed to load Firebase profile:', err);
      notify('Could not sync cloud profile. Please try again.');
      return false;
    } finally {
      setAuthReady(true);
    }
  }, [notify]);

  // Firebase bootstrap & auth listener
  useEffect(() => {
    testFirestoreConnection().catch(() => {});
    const unsub = subscribeAuth(async (user) => {
      if (user) {
        setIsAuthenticated(true);
        setShowAuthModal(false);
        await hydrateAuthenticatedUser(user);
      } else {
        const pending = pendingPrefsSyncRef.current;
        if (pending && pending.timer !== null) {
          window.clearTimeout(pending.timer);
        }
        pendingPrefsSyncRef.current = null;
        setIsAuthenticated(false);
        setMatchHistory([]);
        setFriendships([]);
        setFriendsOnline({});
        setParty(null);
        gameNetwork.disconnect();
        const placeholder = loadGuestProfile();
        profileRef.current = placeholder;
        setProfile(placeholder);
        engineRef.current?.setIdentity(
          placeholder.uid,
          placeholder.callsign,
          placeholder.loadout,
          placeholder.skins,
          placeholder
        );
        setAuthReady(true);
      }
    });
    return unsub;
  }, [hydrateAuthenticatedUser]);

  useEffect(() => {
    if (authReady && (!isAuthenticated || showAuthModal)) {
      engineRef.current?.exitPointerLock();
    }
  }, [authReady, isAuthenticated, showAuthModal]);

  // Periodically check online status of accepted friends
  useEffect(() => {
    if (connStatus !== 'connected' || profile.isGuest) return;
    const pollOnline = () => {
      const ids = friendshipsRef.current
        .filter((f) => f.status === 'accepted')
        .map((f) => f.users.find((u) => u !== profileRef.current.uid))
        .filter((id): id is string => Boolean(id));
      if (ids.length > 0) {
        gameNetwork.send({ type: 'friends:checkOnline', ids });
      }
    };
    pollOnline();
    const timer = window.setInterval(pollOnline, 15000);
    return () => window.clearInterval(timer);
  }, [connStatus, profile.isGuest, friendships.length]);

  // WebSocket listeners
  useEffect(() => {
    const unsubStatus = gameNetwork.onStatus(setConnStatus);
    const unsubMsg = gameNetwork.onMessage((msg: ServerMessage) => {
      if (msg.type === 'auth:ok') {
        if (pendingPartyJoinRef.current) {
          const code = pendingPartyJoinRef.current;
          pendingPartyJoinRef.current = null;
          gameNetwork.send({ type: 'party:join', partyCode: code });
          window.history.replaceState({}, '', window.location.pathname);
          notify(`Joining party ${code}...`);
        } else if (pendingRoomJoinRef.current) {
          const code = pendingRoomJoinRef.current;
          pendingRoomJoinRef.current = null;
          gameNetwork.send({ type: 'lobby:join', roomCode: code });
          window.history.replaceState({}, '', window.location.pathname);
          notify(`Joining lobby ${code}...`);
        }
      } else if (msg.type === 'queue:status') {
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
          setMobileMatchPaused(false);
          engineRef.current?.startOnlineMatch(msg.room);
        }
      } else if (msg.type === 'party:snapshot') {
        setParty(msg.party);
      } else if (msg.type === 'party:inviteReceived') {
        setPartyInvite({ partyCode: msg.partyCode, fromCallsign: msg.fromCallsign });
      } else if (msg.type === 'friends:onlineList') {
        setFriendsOnline(msg.online);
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
    setMobileHubMenuOpen(false);
    engineRef.current?.enterHubLobby();
  };

  const handleHubAction = (action: HubInteractPrompt['action']) => {
    if (action === 'range-rack') {
      engineRef.current?.cycleHubTestWeapon(1);
      return;
    }
    setInHub(false);
    setMobileHubMenuOpen(false);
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
    setMobileMatchPaused(false);
    setMobileScoreboard(false);
    setActiveRoom(null);
    engineRef.current?.startPractice({
      mapId,
      difficulty: practiceDifficulty,
      teamSize: practiceTeamSize,
      practiceMode,
      loadout: profile.loadout,
      skins: profile.skins,
      attachments: profile.weaponAttachments,
      perks: profile.perks,
    });
  };

  const handleQueueMode = (mode: QueueMode) => {
    if (connStatus !== 'connected') {
      gameNetwork.connect({
        playerId: profile.uid,
        callsign: profile.callsign,
        loadout: profile.loadout,
        skins: profile.skins,
        attachments: profile.weaponAttachments,
        perks: profile.perks,
        mmr: profile.mmr ?? 1000,
        prestige: profile.prestige ?? 0,
      });
    }
    if (party && party.leaderId === profile.uid && party.members.length > 1) {
      gameNetwork.send({ type: 'party:queue', mode });
      notify(`Queuing squad (${party.members.length}) for ${mode.toUpperCase()}...`);
    } else {
      gameNetwork.send({ type: 'queue:join', mode });
      notify(`Searching for ${mode.toUpperCase()} match...`);
    }
  };

  const handleCreateCustom = (modeOverride?: GameMode) => {
    const mode = modeOverride ?? customMode;
    if (party && party.leaderId === profile.uid && party.members.length > 1) {
      gameNetwork.send({ type: 'party:createCustom', mode });
    } else {
      gameNetwork.send({ type: 'lobby:create', mode });
    }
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
    setMobileMatchPaused(false);
    setMobileHubMenuOpen(false);
    setMobileScoreboard(false);
    engineRef.current?.setTouchInput(0, 0, false);
    engineRef.current?.setVirtualFire(false);
    engineRef.current?.showMenuArena(previewMapId);
  };

  const handleRematch = () => {
    if (activeRoom) {
      gameNetwork.send({ type: 'match:rematch' });
    } else {
      handleStartPractice(hud.mapId);
    }
  };

  const handlePrestige = () => {
    const cur = profileRef.current;
    const prestige = cur.prestige ?? 0;
    if (cur.level < PRESTIGE_UNLOCK_LEVEL || prestige >= MAX_PRESTIGE) return;
    const nextPrestige = prestige + 1;
    persistProfile({
      ...cur,
      prestige: nextPrestige,
      level: 1,
      xp: 0,
      keys: cur.keys + 150,
    });
    if (!cur.isGuest) {
      window.setTimeout(() => refreshLeaderboard().catch(() => {}), 400);
    }
    notify(`Prestige ${formatPrestigeBadge(nextPrestige)} reached! +150 Block Keys awarded.`);
  };

  const handleAddFriend = async (callsign: string) => {
    if (profile.isGuest) return;
    const found = await lookupPlayerByCallsign(callsign);
    if (!found) {
      notify(`No operator found with callsign "${callsign}".`);
      return;
    }
    if (found.uid === profile.uid) {
      notify('You cannot add yourself as a friend.');
      return;
    }
    await sendFriendRequest({ uid: profile.uid, callsign: profile.callsign }, found.uid, found.callsign);
    await refreshFriendships(profile.uid);
    notify(`Friend request sent to ${found.callsign}.`);
  };

  const handleAcceptFriend = async (edgeId: string) => {
    await acceptFriendRequest(edgeId);
    await refreshFriendships(profile.uid);
    notify('Friend request accepted!');
  };

  const handleRemoveFriend = async (edgeId: string) => {
    await removeFriendRelation(edgeId);
    await refreshFriendships(profile.uid);
    notify('Friend removed.');
  };

  const handleEquipWeapon = (slot: WeaponSlot, weaponId: string) => {
    const cur = profileRef.current;
    const nextLoadout = { ...cur.loadout, [slot]: weaponId };
    engineRef.current?.updateLoadout(nextLoadout, cur.skins, cur.weaponAttachments, cur.perks);
    persistProfile({
      ...cur,
      loadout: nextLoadout,
    });
  };

  const handleUnlockWeapon = (weapon: WeaponSpec) => {
    const cur = profileRef.current;
    if (cur.keys < weapon.unlockCost) return;
    if (cur.unlockedWeapons.includes(weapon.id)) return;
    persistProfile({
      ...cur,
      keys: cur.keys - weapon.unlockCost,
      unlockedWeapons: [...cur.unlockedWeapons, weapon.id],
      loadout: { ...cur.loadout, [weapon.slot]: weapon.id },
    });
    notify(`Unlocked and equipped ${weapon.name}!`);
  };

  const handleEquipSkin = (slot: WeaponSlot, skinId: string) => {
    const cur = profileRef.current;
    persistProfile({
      ...cur,
      skins: { ...cur.skins, [slot]: skinId },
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

  const handleEquipAttachment = (weaponId: string, slot: AttachmentSlot, attachmentId: string) => {
    const cur = profileRef.current;
    const prevWeaponAtts = getWeaponAttachments(weaponId, cur.weaponAttachments);
    if (prevWeaponAtts[slot] === attachmentId) return;
    const nextMap = {
      ...normalizeAttachmentsMap(cur.weaponAttachments),
      [weaponId]: { ...prevWeaponAtts, [slot]: attachmentId },
    };
    const nextPerks = normalizePerksSelection(cur.perks);
    engineRef.current?.updateLoadout(cur.loadout, cur.skins, nextMap, nextPerks);
    persistProfile(
      {
        ...cur,
        weaponAttachments: nextMap,
        perks: nextPerks,
      },
      { skipCloud: true }
    );
    if (!cur.isGuest) {
      scheduleCloudPrefsSync(cur.uid, nextMap, nextPerks);
    }
  };

  const handleUnlockAttachment = (weaponId: string, slot: AttachmentSlot, attachmentId: string, cost: number) => {
    const cur = profileRef.current;
    const key = attachmentUnlockKey(slot, attachmentId);
    const unlocked = cur.unlockedAttachments ?? [];
    if (cur.keys < cost || unlocked.includes(key)) return;
    const prevWeaponAtts = getWeaponAttachments(weaponId, cur.weaponAttachments);
    const nextMap = {
      ...normalizeAttachmentsMap(cur.weaponAttachments),
      [weaponId]: { ...prevWeaponAtts, [slot]: attachmentId },
    };
    const nextPerks = normalizePerksSelection(cur.perks);
    engineRef.current?.updateLoadout(cur.loadout, cur.skins, nextMap, nextPerks);
    persistProfile({
      ...cur,
      keys: cur.keys - cost,
      unlockedAttachments: [...unlocked, key],
      weaponAttachments: nextMap,
      perks: nextPerks,
    });
    notify('Attachment unlocked and saved!');
  };

  const handleEquipPerk = (slot: PerkSlot, perkId: PerkId) => {
    const cur = profileRef.current;
    const prevPerks = normalizePerksSelection(cur.perks);
    if (prevPerks[slot] === perkId) return;
    const nextPerks = { ...prevPerks, [slot]: perkId };
    const nextMap = normalizeAttachmentsMap(cur.weaponAttachments);
    engineRef.current?.updateLoadout(cur.loadout, cur.skins, nextMap, nextPerks);
    persistProfile(
      {
        ...cur,
        weaponAttachments: nextMap,
        perks: nextPerks,
      },
      { skipCloud: true }
    );
    if (!cur.isGuest) {
      scheduleCloudPrefsSync(cur.uid, nextMap, nextPerks);
    }
    notify(`${getPerkById(perkId)?.name ?? 'Perk'} saved.`);
  };

  const handleUnlockPerk = (slot: PerkSlot, perkId: PerkId, cost: number) => {
    const cur = profileRef.current;
    const unlocked = cur.unlockedPerks ?? ['lightweight', 'sleight-of-hand', 'quick-fix'];
    if (cur.keys < cost || unlocked.includes(perkId)) return;
    const nextPerks = { ...normalizePerksSelection(cur.perks), [slot]: perkId };
    const nextMap = normalizeAttachmentsMap(cur.weaponAttachments);
    engineRef.current?.updateLoadout(cur.loadout, cur.skins, nextMap, nextPerks);
    persistProfile({
      ...cur,
      keys: cur.keys - cost,
      unlockedPerks: [...unlocked, perkId],
      weaponAttachments: nextMap,
      perks: nextPerks,
    });
    notify(`${getPerkById(perkId)?.name ?? 'Perk'} unlocked and saved!`);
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
    const pending = pendingPrefsSyncRef.current;
    if (pending) {
      if (pending.timer !== null) {
        window.clearTimeout(pending.timer);
      }
      pendingPrefsSyncRef.current = null;
      await saveLoadoutPreferencesToCloud(pending.uid, pending.attachments, pending.perks).catch(() => {});
    }
    await signOutAccount();
    notify('Signed out.');
  };

  const rankInfo = getRankInfo(profile.mmr ?? 1000);
  const prestigeBadge = formatPrestigeBadge(profile.prestige ?? 0);
  const pendingFriendCount = friendships.filter(
    (f) => f.status === 'pending' && f.addresseeId === profile.uid
  ).length;
  const showTouchControls =
    touchActive &&
    ((inMatch && hud.phase !== 'weapon-pick' && hud.phase !== 'match-end' && hud.phase !== 'voting' && !hud.killcam && !mobileMatchPaused) ||
      (inHub && !inMatch && !mobileHubMenuOpen));

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#0b1120] text-slate-100">
      {/* Isolated full-screen WebGL canvas mount (never unmounted by React UI updates) */}
      <div ref={canvasMountRef} className="fixed inset-0 z-0 h-full w-full" />

      {/* Active Match HUD */}
      {inMatch && hud.phase !== 'weapon-pick' && (
        <MatchHud
          hud={hud}
          settings={settings}
          touchActive={touchActive}
          mobilePaused={mobileMatchPaused}
          showScoreboardOverride={mobileScoreboard}
          onSetMobilePaused={(paused) => {
            setMobileMatchPaused(paused);
            if (paused) {
              engineRef.current?.setTouchInput(0, 0, false);
              engineRef.current?.setVirtualFire(false);
            }
          }}
          onUpdateSettings={handleUpdateSettings}
          onResumeLock={() => engineRef.current?.requestPointerLock()}
          onLeaveMatch={handleLeaveMatch}
          onRematch={handleRematch}
          onSkipKillcam={() => engineRef.current?.skipKillcam()}
          onCycleSpectator={(dir) => engineRef.current?.cycleSpectator(dir)}
          onToggleFreeCam={() => engineRef.current?.toggleFreeCam()}
          onTriggerStreak={(streak) => engineRef.current?.triggerStreak(streak)}
          connectionStatus={connStatus}
        />
      )}

      {/* RIVALS-style Pre-Match Weapon Pick Phase (Practice & Online) */}
      {inMatch && hud.phase === 'weapon-pick' && !activeRoom && (
        <WeaponPickModal
          mapName={hud.mapName}
          modeLabel={practiceMode === 'gun-game' ? 'Gun Game' : practiceMode === 'koth' ? 'King of the Hill' : 'Bot Practice'}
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
            gameNetwork.send({ type: 'lobby:ready', ready: true });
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
          touchActive={touchActive}
          mobileMenuOpen={mobileHubMenuOpen}
          onSetMobileMenuOpen={(open) => {
            setMobileHubMenuOpen(open);
            if (open) {
              engineRef.current?.setTouchInput(0, 0, false);
              engineRef.current?.setVirtualFire(false);
            }
          }}
          onExitHub={() => {
            setInHub(false);
            setMobileHubMenuOpen(false);
            engineRef.current?.showMenuArena('hub-lobby');
          }}
          onResumeLock={() => engineRef.current?.requestPointerLock()}
          onTriggerAction={handleHubAction}
          onSelectRangeWeapon={(id) => engineRef.current?.setHubTestWeapon(id)}
        />
      )}

      {/* Multi-Touch Mobile Controls Overlay (Playable Match or Hub) */}
      {showTouchControls && (
        <MobileTouchHud
          engine={engineRef.current}
          hud={hud}
          autoFire={Boolean(settings.autoFire)}
          onOpenPause={() => {
            engineRef.current?.setTouchInput(0, 0, false);
            engineRef.current?.setVirtualFire(false);
            if (inHub) setMobileHubMenuOpen(true);
            else setMobileMatchPaused(true);
          }}
          onToggleScoreboard={inMatch ? () => setMobileScoreboard((cur) => !cur) : undefined}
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
          <header className="relative z-10 flex items-center justify-between gap-6 border-b border-white/10 bg-[#0b1120]/88 px-6 py-4">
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

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                onClick={() => setShowSocialDrawer(true)}
                className="flex items-center gap-1.5 rounded border border-white/15 bg-[#111827] px-3 py-2 text-xs font-semibold text-white hover:border-sky-400 whitespace-nowrap shrink-0"
              >
                <Users className="h-3.5 w-3.5 text-sky-400" />
                <span>Squad</span>
                {(party?.members.length ?? 0) > 0 && (
                  <span className="rounded bg-sky-500/25 px-1.5 py-0.5 font-mono-nums text-[10px] font-bold text-sky-300">
                    {party?.members.length}/4
                  </span>
                )}
                {pendingFriendCount > 0 && (
                  <span className="rounded-full bg-amber-400 px-1.5 py-0.5 font-mono-nums text-[10px] font-black text-slate-950">
                    {pendingFriendCount}
                  </span>
                )}
              </button>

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
                  className="flex items-center gap-2 rounded border border-white/15 bg-[#111827] px-3.5 py-2 text-xs font-semibold text-white hover:border-amber-400 whitespace-nowrap shrink-0"
                >
                  {prestigeBadge && (
                    <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono-nums text-[10px] font-black text-amber-300">
                      {prestigeBadge}
                    </span>
                  )}
                  <span>{profile.callsign}</span>
                  <span className="font-mono-nums text-[11px]" style={{ color: rankInfo.color }}>
                    · {rankInfo.label}
                  </span>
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
                    <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-amber-400">
                      <span>Competitive Arena FPS · Ranked · Gun Game · KOTH</span>
                      <span
                        className="rounded border px-2 py-0.5 font-mono-nums text-[11px] font-bold"
                        style={{ color: rankInfo.color, borderColor: rankInfo.border, backgroundColor: rankInfo.bg }}
                      >
                        {rankInfo.label} · {profile.mmr ?? 1000} MMR
                      </span>
                    </div>
                    <h1
                      className="mt-2 font-display text-6xl font-extrabold leading-[0.95] tracking-tight text-white sm:text-7xl"
                      style={{ textWrap: 'balance' }}
                    >
                      Fast Duels. Sharp Aim. Zero Download.
                    </h1>
                    <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-300">
                      Drop into Ranked 1v1/2v2, Gun Game, or King of the Hill with sprint-slide movement,
                      weapon mastery camos, killcam replays, and mobile auto-fire support.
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
                        onClick={() => handleQueueMode('ranked-1v1')}
                        className="flex items-center gap-1.5 rounded border border-amber-400/50 bg-amber-500/15 px-5 py-3 text-sm font-bold text-amber-300 hover:bg-amber-500/25 whitespace-nowrap"
                      >
                        <Trophy className="h-4 w-4" /> Queue Ranked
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
                            Elapsed: {queueState.elapsedSec}s · Waiting for players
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

                    {/* Active Party Squad Strip */}
                    {party && (
                      <div className="mt-4 flex max-w-md items-center justify-between rounded border border-sky-400/35 bg-sky-950/35 px-4 py-2.5 text-xs">
                        <div className="flex items-center gap-2">
                          <Crown className="h-4 w-4 text-amber-400" />
                          <span className="font-bold text-white">Squad {party.partyCode}</span>
                          <span className="text-sky-300 font-mono-nums">{party.members.length}/4 Players</span>
                        </div>
                        <button
                          onClick={() => setShowSocialDrawer(true)}
                          className="font-bold text-sky-300 hover:text-white"
                        >
                          Manage Squad →
                        </button>
                      </div>
                    )}

                    <div className="mt-8 flex flex-wrap items-center gap-4 text-xs text-slate-300">
                      <span>
                        {prestigeBadge ? `${prestigeBadge} · ` : ''}Level {profile.level}
                      </span>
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
                      <h2 className="font-display text-2xl font-bold text-white">Online Modes</h2>
                      <span className="text-xs text-slate-400">
                        {connStatus === 'connected' ? 'Multiplayer Connected' : 'Offline Practice Ready'}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      {([
                        { mode: 'ranked-1v1', title: 'Ranked 1v1', desc: 'ELO Duel · Climb Bronze → Apex', ranked: true },
                        { mode: 'ranked-2v2', title: 'Ranked 2v2', desc: 'Competitive Duo · Shared MMR', ranked: true },
                        { mode: 'gun-game', title: 'Gun Game', desc: '12-weapon ladder · Melee demotes', ranked: false },
                        { mode: 'koth', title: 'King of the Hill', desc: 'Rotating capture hill · First to 100', ranked: false },
                        { mode: '1v1', title: '1v1 Casual', desc: 'First to 5 rounds · Compact arenas', ranked: false },
                        { mode: '2v2', title: '2v2 Team Duel', desc: 'Two squads · Best of 9 rounds', ranked: false },
                        { mode: 'tdm', title: 'Team Deathmatch', desc: 'Large maps · First to 25 elims', ranked: false },
                        { mode: 'ffa', title: 'Free-For-All', desc: 'Large maps · First to 15 elims', ranked: false },
                      ] as const).map((item) => (
                        <button
                          key={item.mode}
                          onClick={() => handleQueueMode(item.mode)}
                          className={`flex flex-col items-start rounded border p-3 text-left transition-colors ${
                            item.ranked
                              ? 'border-amber-400/35 bg-amber-500/10 hover:border-amber-400'
                              : 'border-white/10 bg-[#111827] hover:border-sky-400'
                          }`}
                        >
                          <div className="flex w-full items-center justify-between gap-1">
                            <span className="font-display text-lg font-bold text-white">{item.title}</span>
                            {item.ranked && (
                              <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-amber-300">
                                ELO
                              </span>
                            )}
                          </div>
                          <span className="mt-0.5 text-[11px] text-slate-400">{item.desc}</span>
                        </button>
                      ))}
                    </div>

                    {/* Bot Practice Quick Config */}
                    <div className="rounded border border-white/10 bg-[#111827] p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-white">Bot Practice Setup</span>
                        <div className="flex items-center gap-1 rounded bg-[#0b1120] p-0.5 text-[11px]">
                          {([
                            { id: 'duel', label: 'Duel' },
                            { id: 'gun-game', label: 'Gun Game' },
                            { id: 'koth', label: 'KOTH' },
                          ] as const).map((pm) => (
                            <button
                              key={pm.id}
                              onClick={() => setPracticeMode(pm.id)}
                              className={`rounded px-2.5 py-1 font-semibold whitespace-nowrap ${
                                practiceMode === pm.id ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                              }`}
                            >
                              {pm.label}
                            </button>
                          ))}
                        </div>
                        {practiceMode === 'duel' && (
                          <div className="flex items-center gap-1 rounded bg-[#0b1120] p-0.5 text-[11px]">
                            {([1, 2] as const).map((sz) => (
                              <button
                                key={sz}
                                onClick={() => setPracticeTeamSize(sz)}
                                className={`rounded px-2 py-1 font-semibold ${
                                  practiceTeamSize === sz ? 'bg-sky-400 text-slate-950' : 'text-slate-400'
                                }`}
                              >
                                {sz}v{sz}
                              </button>
                            ))}
                          </div>
                        )}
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
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-sm font-semibold text-white">Custom Private Lobby</span>
                        <span className="flex items-center gap-1 text-[11px] text-slate-400">
                          <Link2 className="h-3 w-3" /> Invite link inside lobby
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <select
                          value={customMode}
                          onChange={(e) => setCustomMode(e.target.value as GameMode)}
                          className="rounded border border-white/15 bg-[#0b1120] px-2.5 py-2 text-xs text-white outline-none focus:border-amber-400"
                        >
                          <option value="custom">Round Duel</option>
                          <option value="gun-game">Gun Game</option>
                          <option value="koth">King of the Hill</option>
                          <option value="tdm">Team Deathmatch</option>
                          <option value="ffa">Free-For-All</option>
                        </select>
                        <button
                          onClick={() => handleCreateCustom()}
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
                          className="flex-1 min-w-[96px] rounded border border-white/15 bg-[#0b1120] px-3 py-2 font-mono-nums text-xs uppercase text-white outline-none focus:border-amber-400"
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
                onEquipAttachment={handleEquipAttachment}
                onUnlockAttachment={handleUnlockAttachment}
                onEquipPerk={handleEquipPerk}
                onUnlockPerk={handleUnlockPerk}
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
                leaderboard={leaderboard}
                onPrestige={handlePrestige}
                onRefreshLeaderboard={() => {
                  refreshLeaderboard().catch(() => {});
                }}
                onClaimChallenge={handleClaimChallenge}
                onOpenAuth={() => setShowAuthModal(true)}
                onSignOut={handleSignOut}
              />
            )}
          </main>
        </div>
      )}

      {/* Friends & Party Squad Drawer */}
      {showSocialDrawer && (
        <SocialDrawer
          profile={profile}
          party={party}
          friends={friendships}
          friendsOnline={friendsOnline}
          onClose={() => setShowSocialDrawer(false)}
          onCreateParty={() => gameNetwork.send({ type: 'party:create' })}
          onJoinParty={(code) => gameNetwork.send({ type: 'party:join', partyCode: code })}
          onLeaveParty={() => gameNetwork.send({ type: 'party:leave' })}
          onTogglePartyReady={(ready) => gameNetwork.send({ type: 'party:ready', ready })}
          onKickPartyMember={(memberId) => gameNetwork.send({ type: 'party:kick', targetPlayerId: memberId })}
          onQueueAsParty={(mode) => gameNetwork.send({ type: 'party:queue', mode })}
          onCreateCustomAsParty={(mode) => gameNetwork.send({ type: 'party:createCustom', mode })}
          onInviteFriendToParty={(targetPlayerId) => {
            gameNetwork.send({ type: 'party:inviteFriend', targetPlayerId });
            notify('Party invite sent!');
          }}
          onAddFriend={handleAddFriend}
          onAcceptFriend={handleAcceptFriend}
          onRemoveFriend={handleRemoveFriend}
        />
      )}

      {/* Incoming Party Invite Banner */}
      {partyInvite && !inMatch && (
        <div className="fixed right-5 top-20 z-50 flex items-center gap-4 rounded-lg border border-sky-400/50 bg-[#0f172a]/96 px-4 py-3 shadow-2xl">
          <div>
            <div className="text-xs font-bold text-sky-300">Squad Invite</div>
            <div className="text-sm font-semibold text-white">
              {partyInvite.fromCallsign} invited you to party <span className="font-mono-nums text-amber-300">{partyInvite.partyCode}</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                gameNetwork.send({ type: 'party:join', partyCode: partyInvite.partyCode });
                setPartyInvite(null);
              }}
              className="rounded bg-sky-400 px-3 py-1.5 text-xs font-black text-slate-950 hover:bg-sky-300"
            >
              Join
            </button>
            <button
              onClick={() => setPartyInvite(null)}
              className="rounded border border-white/15 px-2.5 py-1.5 text-xs text-slate-300 hover:text-white"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Auth Gate: only Username + Password or Google sign-in */}
      {authReady && (!isAuthenticated || showAuthModal) && (
        <AuthModal
          dismissible={isAuthenticated && !profile.isGuest}
          onClose={() => setShowAuthModal(false)}
          onSuccess={() => {
            setShowAuthModal(false);
            if (auth.currentUser) {
              void hydrateAuthenticatedUser(auth.currentUser).then((ok) => {
                if (ok) notify('Signed in to Blockfront.');
              });
            } else {
              notify('Signed in to Blockfront.');
            }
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
