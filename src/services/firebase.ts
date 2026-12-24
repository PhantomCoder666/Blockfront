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
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  BP_MAX_TIER,
  BP_MAX_XP,
  currentWeekKey,
  ensureBattlePassState,
} from '../shared/battlePass';
import {
  createDefaultProfile,
  DEFAULT_SETTINGS,
  generateDailyChallenges,
  MAX_UNLOCKED_SKINS,
  MAX_UNLOCKED_WEAPONS,
  sanitizeCallsign,
  todayKey,
} from '../shared/progression';
import type { MatchRecord, PlayerProfile, PlayerSettings } from '../shared/types';

const app = initializeApp(firebaseConfig);
// Explicitly pass firestoreDatabaseId from firebase-applet-config.json (Enterprise Edition requirement)
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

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

function clampProfilePayload(p: PlayerProfile) {
  return {
    uid: p.uid,
    callsign: sanitizeCallsign(p.callsign),
    level: Math.max(1, Math.min(200, Math.floor(p.level))),
    xp: Math.max(0, Math.min(1_000_000, Math.floor(p.xp))),
    keys: Math.max(0, Math.min(1_000_000, Math.floor(p.keys))),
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
    unlockedWeapons: Array.from(new Set(p.unlockedWeapons)).slice(0, MAX_UNLOCKED_WEAPONS),
    unlockedSkins: Array.from(new Set(p.unlockedSkins)).slice(0, MAX_UNLOCKED_SKINS),
    equippedFinisher: String(p.equippedFinisher ?? 'prism-shatter').slice(0, 40),
    unlockedFinishers: Array.from(new Set(p.unlockedFinishers ?? ['prism-shatter'])).slice(0, 30),
    equippedCharSkin: String(p.equippedCharSkin ?? 'slate-tactician').slice(0, 40),
    unlockedCharSkins: Array.from(new Set(p.unlockedCharSkins ?? ['slate-tactician'])).slice(0, 30),
    battlePass: (() => {
      const bp = ensureBattlePassState(p.battlePass);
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
        weeklyMissions: bp.weeklyMissions.slice(0, 8),
      };
    })(),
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

export async function loadOrCreateProfile(user: User, preferredCallsign?: string): Promise<PlayerProfile> {
  const path = `players/${user.uid}`;
  const ref = doc(db, 'players', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const raw = snap.data() as PlayerProfile;
      const day = todayKey();
      const wk = currentWeekKey();
      let profile: PlayerProfile = {
        ...createDefaultProfile(user.uid, raw.callsign || user.displayName || 'Operator'),
        ...raw,
        uid: user.uid,
        isGuest: false,
      };
      const patch: Record<string, unknown> = {};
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
        profile = {
          ...profile,
          battlePass: ensureBattlePassState(raw.battlePass),
        };
        patch.battlePass = profile.battlePass;
      }
      if (Object.keys(patch).length > 0) {
        await updateDoc(ref, {
          ...patch,
          updatedAt: serverTimestamp(),
        });
      }
      return profile;
    }

    const fresh = createDefaultProfile(
      user.uid,
      preferredCallsign || user.displayName || user.email?.split('@')[0] || 'Operator',
      false
    );
    await setDoc(ref, {
      ...clampProfilePayload(fresh),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Save private account settings in isolated subcollection
    const privRef = doc(db, 'players', user.uid, 'private', 'account');
    await setDoc(privRef, {
      uid: user.uid,
      email: (user.email ?? '').slice(0, 160),
      provider: user.providerData[0]?.providerId ?? 'password',
      settings: DEFAULT_SETTINGS,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return fresh;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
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
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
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
