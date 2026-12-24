import { DEFAULT_PERKS } from '../shared/gunsmith';
import type { PerkId, PerkSelection, WeaponAttachmentSelection } from '../shared/types';

export interface SavedLoadoutPrefs {
  weaponAttachments: Record<string, WeaponAttachmentSelection>;
  perks: PerkSelection;
  updatedAtMs: number;
}

const PREFS_KEY_PREFIX = 'blockfront_gunsmith_prefs_v1_';

export function normalizeAttachmentsMap(
  map?: Record<string, Partial<WeaponAttachmentSelection>> | null
): Record<string, WeaponAttachmentSelection> {
  if (!map || typeof map !== 'object') return {};
  const out: Record<string, WeaponAttachmentSelection> = {};
  const entries = Object.entries(map).slice(0, 48);
  for (const [k, v] of entries) {
    if (!k || !v || typeof v !== 'object') continue;
    out[String(k).slice(0, 40)] = {
      optic: String(v.optic ?? 'iron').slice(0, 24),
      muzzle: String(v.muzzle ?? 'standard').slice(0, 24),
      mag: String(v.mag ?? 'standard').slice(0, 24),
      underbarrel: String(v.underbarrel ?? 'standard').slice(0, 24),
    };
  }
  return out;
}

export function normalizePerksSelection(perks?: Partial<PerkSelection> | null): PerkSelection {
  return {
    mobility: String(perks?.mobility ?? DEFAULT_PERKS.mobility).slice(0, 24) as PerkId,
    handling: String(perks?.handling ?? DEFAULT_PERKS.handling).slice(0, 24) as PerkId,
    survivor: String(perks?.survivor ?? DEFAULT_PERKS.survivor).slice(0, 24) as PerkId,
  };
}

export function loadLocalLoadoutPrefs(uid: string): SavedLoadoutPrefs | null {
  if (!uid) return null;
  try {
    const raw = localStorage.getItem(`${PREFS_KEY_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedLoadoutPrefs>;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      weaponAttachments: normalizeAttachmentsMap(parsed.weaponAttachments),
      perks: normalizePerksSelection(parsed.perks),
      updatedAtMs: typeof parsed.updatedAtMs === 'number' && Number.isFinite(parsed.updatedAtMs)
        ? parsed.updatedAtMs
        : 0,
    };
  } catch {
    return null;
  }
}

export function saveLocalLoadoutPrefs(
  uid: string,
  weaponAttachments?: Record<string, WeaponAttachmentSelection> | null,
  perks?: Partial<PerkSelection> | null,
  updatedAtMs = Date.now()
): SavedLoadoutPrefs {
  const payload: SavedLoadoutPrefs = {
    weaponAttachments: normalizeAttachmentsMap(weaponAttachments),
    perks: normalizePerksSelection(perks),
    updatedAtMs,
  };
  if (uid) {
    try {
      localStorage.setItem(`${PREFS_KEY_PREFIX}${uid}`, JSON.stringify(payload));
    } catch {
      // ignore storage quota errors
    }
  }
  return payload;
}
