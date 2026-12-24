import { initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  BP_MAX_TIER,
  BP_MAX_XP,
  currentWeekKey,
  ensureBattlePassState,
} from '../shared/battlePass';
import {
  loadLocalLoadoutPrefs,
  normalizeAttachmentsMap,
  normalizePerksSelection,
  saveLocalLoadoutPrefs,
} from './loadoutPrefs';
import {
  createDefaultProfile,
  DEFAULT_SETTINGS,
  generateDailyChallenges,
  MAX_UNLOCKED_SKINS,
  MAX_UNLOCKED_WEAPONS,
  sanitizeCallsign,
  todayKey,
} from '../shared/progression';
import { getRankInfo, MAX_PRESTIGE } from '../shared/ranked';
import type {
  FriendRelation,
  LeaderboardEntry,
  MatchRecord,
  PerkSelection,
  PlayerProfile,
  PlayerSettings,
  WeaponAttachmentSelection,
  WeaponMasteryEntry,
} from '../shared/types';

const app = initializeApp(firebaseConfig);
// Explicitly pass firestoreDatabaseId from firebase-applet-config.json (Enterprise Edition requirement)
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export function subscribeAuth(cb: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, cb);
}

export async function signInWithGoogle(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  return cred.user;
}

const USERNAME_REGEX = /^[a-zA-Z0-9_-]{3,20}$/;

function normalizeUsername(raw: string): string {
  const cleaned = raw.trim();
  if (!USERNAME_REGEX.test(cleaned)) {
    throw new Error('invalid-username');
  }
  return cleaned;
}

function usernameToEmail(username: string): string {
  return `${username.toLowerCase()}@accounts.blockfront.local`;
}

export async function signUpWithUsername(username: string, password: string): Promise<User> {
  const cleanUsername = normalizeUsername(username);
  const internalEmail = usernameToEmail(cleanUsername);
  const cred = await createUserWithEmailAndPassword(auth, internalEmail, password);
  await updateProfile(cred.user, { displayName: cleanUsername });
  await loadOrCreateProfile(cred.user, cleanUsername);
  return cred.user;
}

export async function signInWithUsername(username: string, password: string): Promise<User> {
  const cleanUsername = normalizeUsername(username);
  const internalEmail = usernameToEmail(cleanUsername);
  const cred = await signInWithEmailAndPassword(auth, internalEmail, password);
  return cred.user;
}

export async function signOutAccount(): Promise<void> {
  await signOut(auth);
}

function clampWeaponMastery(map?: Record<string, WeaponMasteryEntry>): Record<string, WeaponMasteryEntry> {
  if (!map) return {};
  const out: Record<string, WeaponMasteryEntry> = {};
  const entries = Object.entries(map)
    .sort((a, b) => (b[1]?.xp ?? 0) - (a[1]?.xp ?? 0))
    .slice(0, 48);
  for (const [k, v] of entries) {
    if (!k || !v) continue;
    out[String(k).slice(0, 40)] = {
      kills: Math.max(0, Math.floor(v.kills ?? 0)),
      headshots: Math.max(0, Math.floor(v.headshots ?? 0)),
      damage: Math.max(0, Math.floor(v.damage ?? 0)),
      xp: Math.max(0, Math.floor(v.xp ?? 0)),
    };
  }
  return out;
}

function clampBattlePass(raw?: PlayerProfile['battlePass']) {
  const bp = ensureBattlePassState(raw);
  return {
    seasonId: String(bp.seasonId).slice(0, 40),
    xp: Math.max(0, Math.min(BP_MAX_XP, Math.floor(bp.xp))),
    premium: Boolean(bp.premium),
    claimedFree: Array.from(new Set(bp.claimedFree))
      .map((n) => Math.floor(n))
      .filter((n) => n >= 1 && n <= BP_MAX_TIER)
      .slice(0, 30),
    claimedPremium: Array.from(new Set(bp.claimedPremium))
      .map((n) => Math.floor(n))
      .filter((n) => n >= 1 && n <= BP_MAX_TIER)
      .slice(0, 30),
    weekKey: String(bp.weekKey).slice(0, 16),
    weeklyMissions: (Array.isArray(bp.weeklyMissions) ? bp.weeklyMissions : []).slice(0, 8),
  };
}

function clampProfilePayload(p: PlayerProfile) {
  const mmr = Math.max(0, Math.min(10000, Math.round(p.mmr ?? 1000)));
  const peakMmr = Math.max(mmr, Math.min(10000, Math.round(p.rankedPeakMmr ?? mmr)));
  return {
    uid: p.uid,
    callsign: sanitizeCallsign(p.callsign),
    level: Math.max(1, Math.min(200, Math.floor(p.level))),
    xp: Math.max(0, Math.min(1_000_000, Math.floor(p.xp))),
    keys: Math.max(0, Math.min(1_000_000, Math.floor(p.keys))),
    prestige: Math.max(0, Math.min(MAX_PRESTIGE, Math.floor(p.prestige ?? 0))),
    mmr,
    rankedWins: Math.max(0, Math.floor(p.rankedWins ?? 0)),
    rankedMatches: Math.max(0, Math.floor(p.rankedMatches ?? 0)),
    rankedPeakMmr: peakMmr,
    weaponMastery: clampWeaponMastery(p.weaponMastery),
    loadout: {
      primary: String(p.loadout.primary).slice(0, 40),
      secondary: String(p.loadout.secondary).slice(0, 40),
      melee: String(p.loadout.melee).slice(0, 40),
      utility: String(p.loadout.utility).slice(0, 40),
    },
    skins: {
      primary: String(p.skins.primary).slice(0, 40),
      secondary: String(p.skins.secondary).slice(0, 40),
      melee: String(p.skins.melee).slice(0, 40),
      utility: String(p.skins.utility).slice(0, 40),
    },
    weaponAttachments: normalizeAttachmentsMap(p.weaponAttachments),
    unlockedAttachments: Array.from(new Set(p.unlockedAttachments ?? [])).slice(0, 32),
    perks: normalizePerksSelection(p.perks),
    unlockedPerks: Array.from(
      new Set(p.unlockedPerks ?? ['lightweight', 'sleight-of-hand', 'quick-fix'])
    ).slice(0, 24),
    unlockedWeapons: Array.from(new Set(p.unlockedWeapons)).slice(0, MAX_UNLOCKED_WEAPONS),
    unlockedSkins: Array.from(new Set(p.unlockedSkins)).slice(0, MAX_UNLOCKED_SKINS),
    equippedFinisher: String(p.equippedFinisher ?? 'prism-shatter').slice(0, 40),
    unlockedFinishers: Array.from(new Set(p.unlockedFinishers ?? ['prism-shatter'])).slice(0, 30),
    equippedCharSkin: String(p.equippedCharSkin ?? 'slate-tactician').slice(0, 40),
    unlockedCharSkins: Array.from(new Set(p.unlockedCharSkins ?? ['slate-tactician'])).slice(0, 30),
    battlePass: clampBattlePass(p.battlePass),
    stats: {
      wins: Math.max(0, Math.floor(p.stats.wins)),
      losses: Math.max(0, Math.floor(p.stats.losses)),
      eliminations: Math.max(0, Math.floor(p.stats.eliminations)),
      deaths: Math.max(0, Math.floor(p.stats.deaths)),
      headshots: Math.max(0, Math.floor(p.stats.headshots)),
      damageDealt: Math.max(0, Math.floor(p.stats.damageDealt)),
      matchesPlayed: Math.max(0, Math.floor(p.stats.matchesPlayed)),
      winStreak: Math.max(0, Math.floor(p.stats.winStreak)),
      bestStreak: Math.max(0, Math.floor(p.stats.bestStreak)),
    },
    challengeDay: p.challengeDay.slice(0, 12),
    challenges: p.challenges.slice(0, 5),
  };
}

const inFlightProfileLoads = new Map<string, Promise<PlayerProfile>>();

export function loadOrCreateProfile(user: User, preferredCallsign?: string): Promise<PlayerProfile> {
  const existing = inFlightProfileLoads.get(user.uid);
  if (existing) return existing;
  const task = loadOrCreateProfileInternal(user, preferredCallsign).finally(() => {
    inFlightProfileLoads.delete(user.uid);
  });
  inFlightProfileLoads.set(user.uid, task);
  return task;
}

async function loadOrCreateProfileInternal(user: User, preferredCallsign?: string): Promise<PlayerProfile> {
  let currentPath = `players/${user.uid}`;
  let currentOp: OperationType = OperationType.GET;
  const ref = doc(db, 'players', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const raw = snap.data() as PlayerProfile & { updatedAt?: { toMillis?: () => number } };
      const day = todayKey();
      const wk = currentWeekKey();
      const cloudAtts = normalizeAttachmentsMap(raw.weaponAttachments);
      const cloudPerks = normalizePerksSelection(raw.perks);
      const cloudUpdatedAtMs = typeof raw.updatedAt?.toMillis === 'function' ? raw.updatedAt.toMillis() : 0;
      const localPrefs = loadLocalLoadoutPrefs(user.uid);
      const useLocalPrefs = Boolean(localPrefs && localPrefs.updatedAtMs > cloudUpdatedAtMs);
      const resolvedAtts = useLocalPrefs && localPrefs
        ? normalizeAttachmentsMap({ ...cloudAtts, ...localPrefs.weaponAttachments })
        : cloudAtts;
      const resolvedPerks = useLocalPrefs && localPrefs ? localPrefs.perks : cloudPerks;
      const resolvedUnlockedPerks = Array.from(
        new Set(['lightweight', 'sleight-of-hand', 'quick-fix', ...(raw.unlockedPerks ?? [])])
      ).slice(0, 24);
      let profile: PlayerProfile = {
        ...createDefaultProfile(user.uid, raw.callsign || user.displayName || 'Operator'),
        ...raw,
        uid: user.uid,
        isGuest: false,
        weaponAttachments: resolvedAtts,
        unlockedAttachments: Array.from(new Set(raw.unlockedAttachments ?? [])).slice(0, 32),
        perks: resolvedPerks,
        unlockedPerks: resolvedUnlockedPerks,
      };
      const patch: Record<string, unknown> = {};
      const attKeys = new Set([...Object.keys(resolvedAtts), ...Object.keys(cloudAtts)]);
      let attsDiffer = false;
      for (const k of attKeys) {
        const a = resolvedAtts[k];
        const b = cloudAtts[k];
        if (!a || !b || a.optic !== b.optic || a.muzzle !== b.muzzle || a.mag !== b.mag || a.underbarrel !== b.underbarrel) {
          attsDiffer = true;
          break;
        }
      }
      const perksDiffer =
        resolvedPerks.mobility !== cloudPerks.mobility ||
        resolvedPerks.handling !== cloudPerks.handling ||
        resolvedPerks.survivor !== cloudPerks.survivor;
      if (useLocalPrefs && (attsDiffer || perksDiffer)) {
        patch.weaponAttachments = resolvedAtts;
        patch.perks = resolvedPerks;
      } else {
        saveLocalLoadoutPrefs(user.uid, resolvedAtts, resolvedPerks, cloudUpdatedAtMs || Date.now());
      }
      if (profile.challengeDay !== day) {
        profile = {
          ...profile,
          challengeDay: day,
          challenges: generateDailyChallenges(day),
        };
        patch.challengeDay = day;
        patch.challenges = profile.challenges;
      }
      if (!raw.battlePass || raw.battlePass.weekKey !== wk || raw.battlePass.seasonId !== 'season-1-neon-breach') {
        const clampedBp = clampBattlePass(raw.battlePass);
        profile = {
          ...profile,
          battlePass: clampedBp,
        };
        patch.battlePass = clampedBp;
      }
      if (Object.keys(patch).length > 0) {
        currentOp = OperationType.UPDATE;
        await updateDoc(ref, {
          ...patch,
          updatedAt: serverTimestamp(),
        });
      }
      void syncPublicDirectoryAndLeaderboard(profile).catch(() => {});
      return profile;
    }

    const fresh = createDefaultProfile(
      user.uid,
      preferredCallsign || user.displayName || user.email?.split('@')[0] || 'Operator',
      false
    );
    currentOp = OperationType.CREATE;
    await setDoc(ref, {
      ...clampProfilePayload(fresh),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Save private account settings in isolated subcollection
    currentPath = `players/${user.uid}/private/account`;
    const privRef = doc(db, 'players', user.uid, 'private', 'account');
    await setDoc(privRef, {
      uid: user.uid,
      email: (user.email ?? '').slice(0, 160),
      provider: user.providerData[0]?.providerId ?? 'password',
      settings: DEFAULT_SETTINGS,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    void syncPublicDirectoryAndLeaderboard(fresh).catch(() => {});
    return fresh;
  } catch (error) {
    handleFirestoreError(error, currentOp, currentPath);
  }
}

export async function saveProfileToCloud(profile: PlayerProfile): Promise<void> {
  const user = auth.currentUser;
  if (!user || profile.isGuest || user.uid !== profile.uid) return;
  const path = `players/${user.uid}`;
  try {
    const ref = doc(db, 'players', user.uid);
    await updateDoc(ref, {
      ...clampProfilePayload(profile),
      updatedAt: serverTimestamp(),
    });
    void syncPublicDirectoryAndLeaderboard(profile).catch(() => {});
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveLoadoutPreferencesToCloud(
  uid: string,
  weaponAttachments?: Record<string, WeaponAttachmentSelection> | null,
  perks?: Partial<PerkSelection> | null
): Promise<void> {
  const user = auth.currentUser;
  if (!user || user.uid !== uid) return;
  const path = `players/${user.uid}`;
  try {
    await updateDoc(doc(db, 'players', user.uid), {
      weaponAttachments: normalizeAttachmentsMap(weaponAttachments),
      perks: normalizePerksSelection(perks),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

function toCallsignKey(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 20);
}

export async function syncPublicDirectoryAndLeaderboard(profile: PlayerProfile): Promise<void> {
  const user = auth.currentUser;
  if (!user || profile.isGuest || user.uid !== profile.uid) return;

  const mmr = Math.max(0, Math.min(10000, Math.round(profile.mmr ?? 1000)));
  const rankInfo = getRankInfo(mmr);

  await setDoc(doc(db, 'leaderboard', user.uid), {
    uid: user.uid,
    callsign: sanitizeCallsign(profile.callsign),
    mmr,
    rankTier: rankInfo.label,
    prestige: Math.max(0, Math.min(MAX_PRESTIGE, Math.floor(profile.prestige ?? 0))),
    level: Math.max(1, Math.min(200, Math.floor(profile.level))),
    wins: Math.max(0, Math.floor(profile.stats.wins)),
    eliminations: Math.max(0, Math.floor(profile.stats.eliminations)),
    winStreak: Math.max(0, Math.floor(profile.stats.winStreak)),
    updatedAt: serverTimestamp(),
  });

  const cKey = toCallsignKey(profile.callsign);
  if (cKey.length >= 2) {
    const dirRef = doc(db, 'directory', cKey);
    const existingSnap = await getDoc(dirRef).catch(() => null);
    if (!existingSnap || !existingSnap.exists() || existingSnap.data()?.uid === user.uid) {
      await setDoc(dirRef, {
        uid: user.uid,
        callsign: sanitizeCallsign(profile.callsign),
        updatedAt: serverTimestamp(),
      });
    }
  }
}

export async function loadGlobalLeaderboard(topN = 50): Promise<LeaderboardEntry[]> {
  if (!auth.currentUser) return [];
  try {
    const q = query(
      collection(db, 'leaderboard'),
      where('mmr', '>=', 0),
      orderBy('mmr', 'desc'),
      limit(Math.max(1, Math.min(50, topN)))
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as LeaderboardEntry);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'leaderboard');
  }
}

export async function lookupPlayerByCallsign(callsign: string): Promise<{ uid: string; callsign: string } | null> {
  if (!auth.currentUser) return null;
  const cKey = toCallsignKey(callsign);
  if (cKey.length < 2) return null;
  try {
    const snap = await getDoc(doc(db, 'directory', cKey));
    if (!snap.exists()) return null;
    const data = snap.data() as { uid: string; callsign: string };
    return { uid: data.uid, callsign: data.callsign };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `directory/${cKey}`);
  }
}

export function friendshipEdgeId(uidA: string, uidB: string): string {
  return uidA < uidB ? `${uidA}_${uidB}` : `${uidB}_${uidA}`;
}

export async function loadFriendships(uid: string): Promise<FriendRelation[]> {
  if (!auth.currentUser || auth.currentUser.uid !== uid) return [];
  try {
    const q = query(collection(db, 'friendships'), where('users', 'array-contains', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as FriendRelation);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'friendships');
  }
}

export async function sendFriendRequest(
  me: { uid: string; callsign: string },
  targetUid: string,
  targetCallsign: string
): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== me.uid || me.uid === targetUid) return;
  const edgeId = friendshipEdgeId(me.uid, targetUid);
  const path = `friendships/${edgeId}`;
  try {
    const users = me.uid < targetUid ? [me.uid, targetUid] : [targetUid, me.uid];
    await setDoc(doc(db, 'friendships', edgeId), {
      id: edgeId,
      users,
      profiles: {
        [me.uid]: sanitizeCallsign(me.callsign),
        [targetUid]: sanitizeCallsign(targetCallsign),
      },
      requesterId: me.uid,
      addresseeId: targetUid,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function acceptFriendRequest(edgeId: string): Promise<void> {
  if (!auth.currentUser) return;
  const path = `friendships/${edgeId}`;
  try {
    await updateDoc(doc(db, 'friendships', edgeId), {
      status: 'accepted',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeFriendRelation(edgeId: string): Promise<void> {
  if (!auth.currentUser) return;
  const path = `friendships/${edgeId}`;
  try {
    await deleteDoc(doc(db, 'friendships', edgeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadAccountSettings(uid: string): Promise<PlayerSettings | null> {
  const path = `players/${uid}/private/account`;
  try {
    const snap = await getDoc(doc(db, 'players', uid, 'private', 'account'));
    if (!snap.exists()) return null;
    const data = snap.data() as { settings?: PlayerSettings };
    return data.settings ? { ...DEFAULT_SETTINGS, ...data.settings } : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveAccountSettings(uid: string, settings: PlayerSettings): Promise<void> {
  const user = auth.currentUser;
  if (!user || user.uid !== uid) return;
  const path = `players/${uid}/private/account`;
  try {
    await updateDoc(doc(db, 'players', uid, 'private', 'account'), {
      settings: {
        sensitivity: Math.max(0.1, Math.min(4, settings.sensitivity)),
        fov: Math.max(60, Math.min(105, Math.round(settings.fov))),
        volume: Math.max(0, Math.min(1, settings.volume)),
        crosshairStyle: settings.crosshairStyle,
        crosshairColor: String(settings.crosshairColor).slice(0, 12),
        invertY: Boolean(settings.invertY),
        showDamageNumbers: Boolean(settings.showDamageNumbers),
        touchControls: settings.touchControls ?? 'auto',
        autoFire: Boolean(settings.autoFire),
        aimAssist: settings.aimAssist === 'on' || settings.aimAssist === 'off' ? settings.aimAssist : 'auto',
      },
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveMatchRecord(uid: string, record: MatchRecord): Promise<void> {
  const user = auth.currentUser;
  if (!user || user.uid !== uid) return;
  const path = `players/${uid}/matches/${record.id}`;
  try {
    await setDoc(doc(db, 'players', uid, 'matches', record.id), {
      uid,
      mode: record.mode,
      mapId: record.mapId.slice(0, 40),
      mapName: record.mapName.slice(0, 40),
      result: record.result,
      scoreFor: Math.max(0, Math.floor(record.scoreFor)),
      scoreAgainst: Math.max(0, Math.floor(record.scoreAgainst)),
      eliminations: Math.max(0, Math.floor(record.eliminations)),
      deaths: Math.max(0, Math.floor(record.deaths)),
      headshots: Math.max(0, Math.floor(record.headshots)),
      damage: Math.max(0, Math.floor(record.damage)),
      xpEarned: Math.max(0, Math.floor(record.xpEarned)),
      keysEarned: Math.max(0, Math.floor(record.keysEarned)),
      playedAt: record.playedAt.slice(0, 40),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function loadRecentMatches(uid: string): Promise<MatchRecord[]> {
  const path = `players/${uid}/matches`;
  try {
    const q = query(collection(db, 'players', uid, 'matches'), orderBy('createdAt', 'desc'), limit(20));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Omit<MatchRecord, 'id'>;
      return { id: d.id, ...data };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
