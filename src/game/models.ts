import * as THREE from 'three';
import type { SkinSpec, TeamId, WeaponAttachmentSelection, WeaponSpec } from '../shared/types';
import { getSkinById } from '../shared/weapons';
import type { MaterialLibrary } from './textures';

/**
 * Helper to add a crisp box part onto a weapon or character group.
 */
function part(
  parent: THREE.Group,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  rx = 0,
  ry = 0,
  rz = 0
): THREE.Mesh {
  const geo = new THREE.BoxGeometry(w, h, d);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  if (rx || ry || rz) mesh.rotation.set(rx, ry, rz);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/**
 * Builds a hollow see-through reflex / holographic sight frame with a faint glass pane
 * and glowing center reticle dot aligned at (0, centerY, z), so ADS never occludes the target.
 */
function hollowOptic(
  parent: THREE.Group,
  width: number,
  height: number,
  depth: number,
  centerY: number,
  z: number,
  frameMat: THREE.Material,
  dotColor: string
) {
  const t = 0.008;
  const halfW = width / 2;
  const halfH = height / 2;

  // Bottom mount base
  part(parent, width + 0.008, 0.014, depth, 0, centerY - halfH - 0.006, z, frameMat);
  // Left & right side walls
  part(parent, t, height, depth * 0.72, -halfW, centerY, z, frameMat);
  part(parent, t, height, depth * 0.72, halfW, centerY, z, frameMat);
  // Top protective hood
  part(parent, width + t, t, depth * 0.72, 0, centerY + halfH, z, frameMat);

  // Subtle translucent glass pane
  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(width - t, height - t),
    new THREE.MeshBasicMaterial({
      color: dotColor,
      transparent: true,
      opacity: 0.09,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  glass.position.set(0, centerY, z);
  parent.add(glass);

  // Glowing center reticle dot
  const dot = new THREE.Mesh(
    new THREE.BoxGeometry(0.0065, 0.0065, 0.004),
    new THREE.MeshBasicMaterial({ color: dotColor })
  );
  dot.position.set(0, centerY, z + 0.002);
  parent.add(dot);
}

/**
 * Builds a distinctive 6–12 part composite procedural 3D model for any of the 14 Blockfront weapons.
 * Forward barrel points along -Z (standard Three.js FPS camera direction).
 */
export function buildWeaponModel(
  weapon: WeaponSpec,
  skin: SkinSpec | undefined,
  lib?: MaterialLibrary,
  attachments?: Partial<WeaponAttachmentSelection> | null
): { group: THREE.Group; muzzleOffset: THREE.Vector3; adsOffset: THREE.Vector3 } {
  const s = skin ?? getSkinById('standard-slate');
  const group = new THREE.Group();

  const bodyMat = lib
    ? lib.getSkinMaterial(s)
    : new THREE.MeshStandardMaterial({ color: s.primaryHex, metalness: s.metalness, roughness: s.roughness });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.72, roughness: 0.34 });
  const gripMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, metalness: 0.12, roughness: 0.82 });
  const accentMat = new THREE.MeshStandardMaterial({
    color: weapon.accentColor,
    metalness: 0.45,
    roughness: 0.32,
    emissive: weapon.slot === 'utility' ? weapon.accentColor : '#000000',
    emissiveIntensity: weapon.slot === 'utility' ? 0.5 : 0,
  });

  let muzzleOffset = new THREE.Vector3(0, 0.04, -0.62);
  let adsOffset = new THREE.Vector3(0, -0.105, -0.28);
  const hasCustomOptic = Boolean(
    attachments?.optic &&
      attachments.optic !== 'iron' &&
      (weapon.slot === 'primary' || weapon.slot === 'secondary')
  );

  switch (weapon.category) {
    case 'assault-rifle':
      part(group, 0.09, 0.11, 0.46, 0, 0.02, -0.05, bodyMat); // receiver
      part(group, 0.075, 0.085, 0.34, 0, 0.025, -0.4, darkMetal); // handguard
      part(group, 0.032, 0.032, 0.32, 0, 0.03, -0.62, darkMetal); // barrel
      part(group, 0.05, 0.05, 0.07, 0, 0.03, -0.78, accentMat); // muzzle brake
      part(group, 0.055, 0.18, 0.09, 0, -0.1, -0.12, darkMetal, 0.22); // angled mag
      part(group, 0.052, 0.14, 0.07, 0, -0.1, 0.09, gripMat, -0.25); // grip
      part(group, 0.075, 0.1, 0.24, 0, 0.01, 0.3, gripMat); // stock
      if (!hasCustomOptic) {
        hollowOptic(group, 0.064, 0.048, 0.07, 0.114, -0.03, darkMetal, '#ef4444'); // see-through holo sight
      }
      part(group, 0.098, 0.022, 0.22, 0, 0.03, -0.34, accentMat); // side stripe
      muzzleOffset = new THREE.Vector3(0, 0.03, -0.82);
      adsOffset = new THREE.Vector3(0, -0.114, -0.25);
      break;

    case 'smg':
      part(group, 0.085, 0.11, 0.34, 0, 0.02, -0.08, bodyMat);
      part(group, 0.036, 0.036, 0.19, 0, 0.03, -0.34, darkMetal); // stub barrel
      part(group, 0.054, 0.054, 0.11, 0, 0.03, -0.42, darkMetal); // suppressor
      part(group, 0.046, 0.2, 0.06, 0, -0.12, -0.14, darkMetal, 0.1); // tall stick mag
      part(group, 0.048, 0.12, 0.06, 0, -0.09, 0.03, gripMat, -0.18); // pistol grip
      part(group, 0.04, 0.04, 0.22, 0, 0.05, 0.18, darkMetal); // wire stock
      if (!hasCustomOptic) {
        hollowOptic(group, 0.056, 0.044, 0.06, 0.11, -0.07, darkMetal, '#38bdf8'); // compact reflex sight
      }
      muzzleOffset = new THREE.Vector3(0, 0.03, -0.48);
      adsOffset = new THREE.Vector3(0, -0.11, -0.24);
      break;

    case 'shotgun':
      part(group, 0.1, 0.12, 0.42, 0, 0.02, -0.02, bodyMat);
      part(group, 0.046, 0.046, 0.48, 0, 0.055, -0.44, darkMetal); // upper barrel
      part(group, 0.038, 0.038, 0.38, 0, -0.005, -0.38, darkMetal); // tube mag
      part(group, 0.086, 0.075, 0.18, 0, -0.025, -0.33, accentMat); // pump handle
      part(group, 0.06, 0.15, 0.08, 0, -0.09, 0.12, gripMat, -0.25); // grip
      part(group, 0.082, 0.12, 0.3, 0, -0.015, 0.32, gripMat, 0.1); // heavy stock
      part(group, 0.012, 0.018, 0.03, 0, 0.088, -0.64, accentMat); // front bead
      part(group, 0.012, 0.018, 0.025, -0.022, 0.09, 0.14, darkMetal); // rear ghost ring L
      part(group, 0.012, 0.018, 0.025, 0.022, 0.09, 0.14, darkMetal); // rear ghost ring R
      muzzleOffset = new THREE.Vector3(0, 0.055, -0.7);
      adsOffset = new THREE.Vector3(0, -0.095, -0.24);
      break;

    case 'sniper':
      part(group, 0.088, 0.11, 0.56, 0, 0.01, -0.04, bodyMat);
      part(group, 0.03, 0.03, 0.66, 0, 0.04, -0.64, darkMetal); // long barrel
      part(group, 0.056, 0.052, 0.1, 0, 0.04, -0.96, accentMat); // muzzle brake
      // Scope (3rd-person & Armory silhouette)
      if (!hasCustomOptic) {
        part(group, 0.03, 0.04, 0.05, 0, 0.08, -0.14, darkMetal);
        part(group, 0.03, 0.04, 0.05, 0, 0.08, 0.02, darkMetal);
        part(group, 0.064, 0.064, 0.32, 0, 0.12, -0.06, darkMetal);
        part(group, 0.076, 0.076, 0.06, 0, 0.12, -0.22, accentMat); // objective ring
        part(group, 0.058, 0.058, 0.01, 0, 0.12, -0.252, new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.4 })); // objective glass
      }
      part(group, 0.05, 0.11, 0.09, 0, -0.09, -0.14, darkMetal); // mag
      part(group, 0.072, 0.11, 0.34, 0, 0.0, 0.36, gripMat); // precision stock
      part(group, 0.09, 0.025, 0.025, 0.06, 0.03, 0.06, darkMetal); // bolt handle
      muzzleOffset = new THREE.Vector3(0, 0.04, -1.02);
      adsOffset = new THREE.Vector3(0, -0.12, -0.22);
      break;

    case 'burst-rifle':
      part(group, 0.092, 0.115, 0.5, 0, 0.02, -0.06, bodyMat);
      part(group, 0.062, 0.065, 0.3, 0, 0.03, -0.44, darkMetal);
      part(group, 0.028, 0.028, 0.24, 0, 0.035, -0.66, darkMetal);
      part(group, 0.052, 0.16, 0.085, 0, -0.1, -0.04, darkMetal, 0.12);
      part(group, 0.054, 0.13, 0.07, 0, -0.09, 0.14, gripMat, -0.24);
      part(group, 0.075, 0.1, 0.26, 0, 0.01, 0.33, bodyMat);
      // ACOG housing (overlay active when scoped in first-person)
      if (!hasCustomOptic) {
        part(group, 0.034, 0.032, 0.11, 0, 0.085, -0.04, darkMetal);
        part(group, 0.058, 0.052, 0.17, 0, 0.118, -0.05, darkMetal);
        part(group, 0.064, 0.058, 0.022, 0, 0.118, -0.135, accentMat);
        part(group, 0.046, 0.042, 0.008, 0, 0.118, -0.148, new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.38 }));
      }
      part(group, 0.098, 0.022, 0.28, 0, 0.05, -0.32, accentMat);
      muzzleOffset = new THREE.Vector3(0, 0.035, -0.8);
      adsOffset = new THREE.Vector3(0, -0.118, -0.22);
      break;

    case 'revolver':
      part(group, 0.065, 0.085, 0.26, 0, 0.03, -0.06, bodyMat);
      part(group, 0.046, 0.052, 0.26, 0, 0.055, -0.28, bodyMat); // heavy barrel
      part(group, 0.082, 0.082, 0.1, 0, 0.04, -0.06, darkMetal); // cylinder
      part(group, 0.052, 0.14, 0.07, 0, -0.08, 0.06, gripMat, -0.32); // curved grip
      part(group, 0.011, 0.02, 0.036, 0, 0.09, -0.38, accentMat); // crisp front blade
      part(group, 0.014, 0.016, 0.02, -0.022, 0.082, 0.04, darkMetal); // rear notch L
      part(group, 0.014, 0.016, 0.02, 0.022, 0.082, 0.04, darkMetal); // rear notch R
      muzzleOffset = new THREE.Vector3(0, 0.055, -0.44);
      adsOffset = new THREE.Vector3(0, -0.092, -0.26);
      break;

    case 'machine-pistol':
      part(group, 0.075, 0.095, 0.28, 0, 0.03, -0.06, bodyMat);
      part(group, 0.036, 0.036, 0.14, 0, 0.045, -0.24, darkMetal);
      part(group, 0.045, 0.22, 0.058, 0, -0.11, 0.04, darkMetal, -0.1); // extended mag
      part(group, 0.078, 0.022, 0.2, 0, 0.06, -0.08, accentMat);
      if (!hasCustomOptic) {
        hollowOptic(group, 0.048, 0.036, 0.045, 0.106, -0.03, darkMetal, '#f97316'); // micro red dot
      }
      muzzleOffset = new THREE.Vector3(0, 0.045, -0.34);
      adsOffset = new THREE.Vector3(0, -0.106, -0.23);
      break;

    case 'pistol':
      part(group, 0.068, 0.072, 0.28, 0, 0.045, -0.06, bodyMat); // slide
      part(group, 0.058, 0.045, 0.24, 0, 0.0, -0.04, darkMetal); // frame
      part(group, 0.048, 0.14, 0.068, 0, -0.08, 0.04, gripMat, -0.22); // grip
      part(group, 0.01, 0.016, 0.028, 0, 0.089, -0.18, accentMat); // front post
      part(group, 0.014, 0.016, 0.02, -0.02, 0.089, 0.05, accentMat); // rear sight L
      part(group, 0.014, 0.016, 0.02, 0.02, 0.089, 0.05, accentMat); // rear sight R
      muzzleOffset = new THREE.Vector3(0, 0.045, -0.25);
      adsOffset = new THREE.Vector3(0, -0.092, -0.25);
      break;

    case 'blade':
      part(group, 0.042, 0.048, 0.18, 0, -0.02, 0.08, gripMat, 0.22); // handle
      part(group, 0.09, 0.025, 0.03, 0, 0.01, -0.02, darkMetal, 0.22); // guard
      part(group, 0.018, 0.06, 0.28, 0, 0.05, -0.18, bodyMat, 0.22); // blade
      part(group, 0.022, 0.02, 0.24, 0, 0.07, -0.16, accentMat, 0.22); // edge stripe
      muzzleOffset = new THREE.Vector3(0, 0.05, -0.35);
      break;

    case 'baton':
      part(group, 0.048, 0.048, 0.22, 0, -0.02, 0.12, gripMat, 0.35);
      part(group, 0.08, 0.03, 0.035, 0, 0.02, 0.01, darkMetal, 0.35);
      part(group, 0.056, 0.056, 0.38, 0, 0.09, -0.18, bodyMat, 0.35);
      part(group, 0.062, 0.062, 0.09, 0, 0.15, -0.32, accentMat, 0.35); // shock head
      muzzleOffset = new THREE.Vector3(0, 0.14, -0.38);
      break;

    case 'axe':
      part(group, 0.046, 0.052, 0.56, 0, 0.02, -0.06, gripMat, 0.38);
      part(group, 0.06, 0.16, 0.16, 0, 0.14, -0.26, darkMetal, 0.38); // head
      part(group, 0.026, 0.22, 0.11, 0, 0.15, -0.35, bodyMat, 0.38); // blade edge
      part(group, 0.03, 0.22, 0.026, 0, 0.15, -0.4, accentMat, 0.38); // edge highlight
      muzzleOffset = new THREE.Vector3(0, 0.16, -0.42);
      break;

    case 'bow':
      part(group, 0.036, 0.18, 0.05, 0, 0, -0.08, gripMat); // riser grip
      part(group, 0.032, 0.28, 0.04, 0, 0.2, -0.06, bodyMat, 0.25); // upper limb
      part(group, 0.032, 0.28, 0.04, 0, -0.2, -0.06, bodyMat, -0.25); // lower limb
      part(group, 0.008, 0.62, 0.008, 0, 0, 0.02, accentMat); // bowstring
      part(group, 0.016, 0.016, 0.56, 0, 0.03, -0.26, darkMetal); // arrow shaft
      part(group, 0.036, 0.018, 0.06, 0, 0.03, -0.56, accentMat); // arrow tip
      muzzleOffset = new THREE.Vector3(0, 0.03, -0.58);
      adsOffset = new THREE.Vector3(0, -0.06, -0.22);
      break;

    case 'crossbow':
      part(group, 0.065, 0.08, 0.54, 0, 0.01, -0.1, bodyMat); // stock rail
      part(group, 0.52, 0.035, 0.05, 0, 0.03, -0.34, darkMetal); // prod arms
      part(group, 0.48, 0.01, 0.01, 0, 0.03, -0.22, accentMat); // taut string
      part(group, 0.02, 0.02, 0.42, 0, 0.05, -0.32, accentMat); // loaded bolt
      part(group, 0.05, 0.13, 0.065, 0, -0.08, 0.06, gripMat, -0.22);
      if (!hasCustomOptic) {
        hollowOptic(group, 0.054, 0.042, 0.06, 0.095, -0.04, darkMetal, '#a855f7');
      }
      muzzleOffset = new THREE.Vector3(0, 0.05, -0.56);
      adsOffset = new THREE.Vector3(0, -0.095, -0.24);
      break;

    case 'flamethrower':
      part(group, 0.1, 0.12, 0.48, 0, 0.01, -0.08, bodyMat);
      part(group, 0.048, 0.048, 0.42, 0, 0.03, -0.46, darkMetal); // nozzle pipe
      part(group, 0.072, 0.072, 0.1, 0, 0.03, -0.66, accentMat); // igniter shroud
      part(group, 0.11, 0.18, 0.24, 0, -0.12, -0.22, accentMat); // fuel tank
      part(group, 0.052, 0.14, 0.07, 0, -0.09, 0.1, gripMat, -0.22);
      part(group, 0.07, 0.1, 0.24, 0, 0, 0.28, gripMat);
      muzzleOffset = new THREE.Vector3(0, 0.03, -0.72);
      adsOffset = new THREE.Vector3(0, -0.09, -0.25);
      break;

    case 'grenade-launcher':
      part(group, 0.11, 0.11, 0.36, 0, 0.01, -0.04, bodyMat);
      part(group, 0.16, 0.16, 0.2, 0, 0.01, -0.14, darkMetal); // rotary drum
      part(group, 0.08, 0.08, 0.36, 0, 0.03, -0.4, darkMetal); // wide tube
      part(group, 0.092, 0.092, 0.06, 0, 0.03, -0.56, accentMat); // muzzle ring
      part(group, 0.056, 0.14, 0.075, 0, -0.1, 0.1, gripMat, -0.22);
      part(group, 0.075, 0.11, 0.26, 0, -0.01, 0.28, gripMat);
      muzzleOffset = new THREE.Vector3(0, 0.03, -0.6);
      adsOffset = new THREE.Vector3(0, -0.1, -0.24);
      break;

    case 'minigun':
      part(group, 0.16, 0.16, 0.38, 0, -0.01, -0.04, bodyMat); // motor block
      // Cluster of 4 rotary barrels
      part(group, 0.028, 0.028, 0.62, -0.035, 0.035, -0.5, darkMetal);
      part(group, 0.028, 0.028, 0.62, 0.035, 0.035, -0.5, darkMetal);
      part(group, 0.028, 0.028, 0.62, -0.035, -0.035, -0.5, darkMetal);
      part(group, 0.028, 0.028, 0.62, 0.035, -0.035, -0.5, darkMetal);
      part(group, 0.11, 0.11, 0.05, 0, 0, -0.74, accentMat); // barrel clamp
      part(group, 0.12, 0.16, 0.22, 0, -0.15, -0.1, accentMat); // ammo drum
      part(group, 0.11, 0.035, 0.14, 0, 0.11, -0.1, darkMetal); // top carry handle
      muzzleOffset = new THREE.Vector3(0, 0, -0.82);
      adsOffset = new THREE.Vector3(0, -0.08, -0.26);
      break;

    case 'paintball':
      part(group, 0.08, 0.1, 0.44, 0, 0.02, -0.08, bodyMat);
      part(group, 0.042, 0.042, 0.32, 0, 0.03, -0.44, darkMetal);
      // Side-offset feedneck + compact low-profile hopper clear of the ADS optic window
      part(group, 0.044, 0.034, 0.05, 0.068, 0.042, -0.09, darkMetal, 0, 0, -0.35);
      part(group, 0.072, 0.078, 0.145, 0.126, 0.058, -0.1, accentMat);
      part(group, 0.05, 0.14, 0.065, 0, -0.09, 0.04, gripMat, -0.22);
      part(group, 0.068, 0.068, 0.22, 0, -0.05, 0.22, darkMetal); // air tank stock
      if (!hasCustomOptic) {
        hollowOptic(group, 0.058, 0.044, 0.065, 0.105, -0.04, darkMetal, '#ec4899');
      }
      muzzleOffset = new THREE.Vector3(0, 0.03, -0.62);
      adsOffset = new THREE.Vector3(0, -0.105, -0.24);
      break;

    case 'rpg':
      part(group, 0.092, 0.092, 0.88, 0, 0.05, -0.1, bodyMat); // launch tube
      part(group, 0.125, 0.125, 0.12, 0, 0.05, 0.32, darkMetal); // exhaust bell
      part(group, 0.125, 0.125, 0.18, 0, 0.05, -0.58, accentMat); // warhead cone
      part(group, 0.06, 0.06, 0.12, 0, 0.05, -0.7, accentMat); // warhead tip
      part(group, 0.052, 0.15, 0.07, 0, -0.06, -0.05, gripMat, -0.2);
      part(group, 0.052, 0.13, 0.07, 0, -0.06, -0.28, gripMat);
      muzzleOffset = new THREE.Vector3(0, 0.05, -0.76);
      adsOffset = new THREE.Vector3(0, -0.08, -0.24);
      break;

    case 'energy-rifle':
      part(group, 0.088, 0.11, 0.5, 0, 0.02, -0.06, bodyMat);
      part(group, 0.07, 0.04, 0.42, 0, 0.05, -0.44, darkMetal); // upper rail
      part(group, 0.07, 0.03, 0.38, 0, -0.01, -0.42, darkMetal); // lower rail
      part(group, 0.032, 0.032, 0.4, 0, 0.02, -0.42, accentMat); // glowing core
      part(group, 0.05, 0.14, 0.065, 0, -0.09, 0.08, gripMat, -0.25);
      part(group, 0.072, 0.09, 0.24, 0, 0.01, 0.28, bodyMat);
      if (!hasCustomOptic) {
        hollowOptic(group, 0.06, 0.046, 0.065, 0.112, -0.04, darkMetal, weapon.accentColor);
      }
      muzzleOffset = new THREE.Vector3(0, 0.02, -0.68);
      adsOffset = new THREE.Vector3(0, -0.112, -0.24);
      break;

    case 'gunblade':
      part(group, 0.08, 0.1, 0.44, 0, 0.02, -0.06, bodyMat);
      part(group, 0.04, 0.04, 0.28, 0, 0.04, -0.38, darkMetal); // barrel
      part(group, 0.02, 0.055, 0.38, 0, -0.02, -0.44, accentMat); // under-mounted blade
      part(group, 0.05, 0.14, 0.065, 0, -0.09, 0.08, gripMat, -0.24);
      part(group, 0.07, 0.09, 0.22, 0, 0.01, 0.26, gripMat);
      muzzleOffset = new THREE.Vector3(0, 0.04, -0.58);
      adsOffset = new THREE.Vector3(0, -0.095, -0.25);
      break;

    case 'shorty':
      part(group, 0.096, 0.095, 0.22, 0, 0.02, -0.04, bodyMat);
      part(group, 0.04, 0.04, 0.26, -0.022, 0.04, -0.24, darkMetal); // left barrel
      part(group, 0.04, 0.04, 0.26, 0.022, 0.04, -0.24, darkMetal); // right barrel
      part(group, 0.092, 0.025, 0.12, 0, 0.01, -0.2, accentMat);
      part(group, 0.056, 0.13, 0.07, 0, -0.07, 0.08, gripMat, -0.36);
      muzzleOffset = new THREE.Vector3(0, 0.04, -0.4);
      adsOffset = new THREE.Vector3(0, -0.085, -0.25);
      break;

    case 'exogun':
      part(group, 0.078, 0.09, 0.32, 0, 0.035, -0.08, bodyMat);
      part(group, 0.056, 0.056, 0.16, 0, 0.035, -0.28, accentMat); // emitter cone
      part(group, 0.05, 0.14, 0.068, 0, -0.08, 0.05, gripMat, -0.24);
      if (!hasCustomOptic) {
        hollowOptic(group, 0.05, 0.038, 0.05, 0.105, -0.04, darkMetal, weapon.accentColor);
      }
      muzzleOffset = new THREE.Vector3(0, 0.035, -0.38);
      adsOffset = new THREE.Vector3(0, -0.105, -0.24);
      break;

    case 'flare':
      part(group, 0.074, 0.082, 0.24, 0, 0.04, -0.06, bodyMat);
      part(group, 0.062, 0.062, 0.2, 0, 0.045, -0.22, accentMat); // thick flare barrel
      part(group, 0.052, 0.14, 0.068, 0, -0.07, 0.04, gripMat, -0.25);
      muzzleOffset = new THREE.Vector3(0, 0.045, -0.34);
      adsOffset = new THREE.Vector3(0, -0.085, -0.25);
      break;

    case 'energy-pistol':
      part(group, 0.055, 0.068, 0.24, -0.09, 0.03, -0.06, bodyMat); // left pistol
      part(group, 0.055, 0.068, 0.24, 0.09, 0.03, -0.06, bodyMat); // right pistol
      part(group, 0.036, 0.03, 0.16, -0.09, 0.03, -0.22, accentMat);
      part(group, 0.036, 0.03, 0.16, 0.09, 0.03, -0.22, accentMat);
      part(group, 0.042, 0.12, 0.056, -0.09, -0.07, 0.04, gripMat, -0.22);
      part(group, 0.042, 0.12, 0.056, 0.09, -0.07, 0.04, gripMat, -0.22);
      muzzleOffset = new THREE.Vector3(0, 0.03, -0.32);
      adsOffset = new THREE.Vector3(0, -0.07, -0.24);
      break;

    case 'slingshot':
      part(group, 0.038, 0.14, 0.04, 0, -0.06, -0.02, bodyMat); // handle
      part(group, 0.032, 0.14, 0.035, -0.075, 0.05, -0.04, bodyMat, 0, 0, 0.3); // left fork
      part(group, 0.032, 0.14, 0.035, 0.075, 0.05, -0.04, bodyMat, 0, 0, -0.3); // right fork
      part(group, 0.16, 0.016, 0.016, 0, 0.09, -0.02, accentMat); // band
      muzzleOffset = new THREE.Vector3(0, 0.09, -0.18);
      adsOffset = new THREE.Vector3(0, -0.08, -0.24);
      break;

    case 'daggers':
      part(group, 0.028, 0.034, 0.14, -0.09, 0, 0.04, gripMat, 0.2);
      part(group, 0.016, 0.042, 0.22, -0.09, 0.03, -0.12, accentMat, 0.2);
      part(group, 0.028, 0.034, 0.14, 0.09, 0, 0.04, gripMat, 0.2);
      part(group, 0.016, 0.042, 0.22, 0.09, 0.03, -0.12, accentMat, 0.2);
      muzzleOffset = new THREE.Vector3(0, 0.03, -0.28);
      adsOffset = new THREE.Vector3(0, -0.05, -0.24);
      break;

    case 'fists':
      part(group, 0.1, 0.095, 0.11, -0.11, -0.02, -0.08, bodyMat);
      part(group, 0.1, 0.095, 0.11, 0.11, 0.0, -0.12, bodyMat);
      part(group, 0.106, 0.028, 0.116, -0.11, -0.02, -0.08, accentMat);
      part(group, 0.106, 0.028, 0.116, 0.11, 0.0, -0.12, accentMat);
      muzzleOffset = new THREE.Vector3(0, 0, -0.25);
      break;

    case 'katana':
      part(group, 0.036, 0.042, 0.24, 0, -0.04, 0.16, gripMat, 0.26); // wrapped hilt
      part(group, 0.095, 0.022, 0.095, 0, 0.0, 0.04, darkMetal, 0.26); // tsuba guard
      part(group, 0.014, 0.045, 0.62, 0, 0.1, -0.26, bodyMat, 0.26); // long blade
      part(group, 0.018, 0.016, 0.58, 0, 0.12, -0.25, accentMat, 0.26); // glowing edge
      muzzleOffset = new THREE.Vector3(0, 0.16, -0.58);
      break;

    case 'scythe':
      part(group, 0.036, 0.038, 0.72, 0, 0.04, -0.1, gripMat, 0.32); // pole
      part(group, 0.024, 0.07, 0.34, 0.14, 0.2, -0.34, bodyMat, 0.2, -0.8, 0); // sweeping blade
      part(group, 0.028, 0.025, 0.32, 0.14, 0.22, -0.36, accentMat, 0.2, -0.8, 0);
      muzzleOffset = new THREE.Vector3(0, 0.22, -0.5);
      break;

    case 'chainsaw':
      part(group, 0.13, 0.14, 0.26, 0, 0.0, 0.06, bodyMat); // motor housing
      part(group, 0.15, 0.028, 0.04, 0, 0.11, 0.02, darkMetal); // top handle bar
      part(group, 0.032, 0.11, 0.44, 0, 0.0, -0.28, darkMetal); // guide bar
      part(group, 0.042, 0.12, 0.42, 0, 0.0, -0.29, accentMat); // teeth rim
      muzzleOffset = new THREE.Vector3(0, 0, -0.52);
      break;

    case 'maul':
      part(group, 0.048, 0.048, 0.62, 0, 0.02, -0.06, gripMat, 0.36); // heavy shaft
      part(group, 0.22, 0.15, 0.15, 0, 0.15, -0.28, darkMetal, 0.36); // hammer head
      part(group, 0.235, 0.1, 0.165, 0, 0.15, -0.28, accentMat, 0.36); // impact band
      muzzleOffset = new THREE.Vector3(0, 0.16, -0.44);
      break;

    case 'spear':
      part(group, 0.032, 0.032, 0.86, 0, 0.02, -0.16, gripMat, 0.14); // long shaft
      part(group, 0.045, 0.065, 0.2, 0, 0.08, -0.62, bodyMat, 0.14); // spear head
      part(group, 0.024, 0.035, 0.18, 0, 0.09, -0.7, accentMat, 0.14);
      muzzleOffset = new THREE.Vector3(0, 0.1, -0.78);
      break;

    case 'trowel':
      part(group, 0.038, 0.038, 0.16, 0, -0.02, 0.08, bodyMat, 0.22); // wood grip
      part(group, 0.026, 0.026, 0.08, 0, 0.02, -0.02, darkMetal, 0.22); // neck
      part(group, 0.12, 0.016, 0.2, 0, 0.05, -0.15, accentMat, 0.22); // flat spade
      muzzleOffset = new THREE.Vector3(0, 0.05, -0.28);
      break;

    case 'frag':
    case 'flash':
    case 'satchel':
    case 'molotov':
    case 'freeze-ray':
    case 'tripmine':
    case 'medkit':
    case 'war-horn':
      part(group, 0.16, 0.16, 0.16, 0, 0, 0, bodyMat);
      part(group, 0.175, 0.042, 0.175, 0, 0, 0, accentMat);
      part(group, 0.042, 0.175, 0.175, 0, 0, 0, darkMetal);
      part(group, 0.08, 0.04, 0.08, 0, 0.095, 0, darkMetal);
      part(group, 0.03, 0.02, 0.03, 0, 0.12, 0, accentMat); // glowing fuse LED
      muzzleOffset = new THREE.Vector3(0, 0, -0.15);
      break;
  }

  // Gunsmith 3D attachment overlay for primary & secondary firearms
  if (attachments && (weapon.slot === 'primary' || weapon.slot === 'secondary')) {
    const isSidearm = weapon.slot === 'secondary';
    const railY = isSidearm ? 0.088 : weapon.category === 'sniper' ? 0.095 : 0.108;
    const railZ = isSidearm ? -0.04 : -0.05;

    if (attachments.optic && attachments.optic !== 'iron') {
      if (attachments.optic === 'reflex') {
        hollowOptic(group, 0.054, 0.042, 0.06, railY + 0.014, railZ, darkMetal, '#ef4444');
        adsOffset = new THREE.Vector3(0, -(railY + 0.014), -0.24);
      } else if (attachments.optic === 'acog') {
        part(group, 0.032, 0.028, 0.09, 0, railY - 0.008, railZ, darkMetal);
        part(group, 0.056, 0.052, 0.16, 0, railY + 0.02, railZ - 0.01, darkMetal);
        part(group, 0.062, 0.058, 0.022, 0, railY + 0.02, railZ - 0.095, accentMat);
        part(
          group,
          0.044,
          0.04,
          0.008,
          0,
          railY + 0.02,
          railZ - 0.108,
          new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.42 })
        );
        adsOffset = new THREE.Vector3(0, -(railY + 0.02), -0.22);
      } else if (attachments.optic === 'thermal') {
        hollowOptic(group, 0.064, 0.05, 0.085, railY + 0.016, railZ, darkMetal, '#f59e0b');
        part(group, 0.032, 0.008, 0.056, 0, railY + 0.044, railZ, darkMetal);
        part(group, 0.009, 0.005, 0.012, 0, railY + 0.049, railZ + 0.018, new THREE.MeshBasicMaterial({ color: 0xf59e0b }));
        adsOffset = new THREE.Vector3(0, -(railY + 0.016), -0.23);
      }
    }

    if (attachments.muzzle && attachments.muzzle !== 'standard') {
      const mx = muzzleOffset.x;
      const my = muzzleOffset.y;
      const mz = muzzleOffset.z;
      if (attachments.muzzle === 'suppressor') {
        const cyl = new THREE.Mesh(
          new THREE.CylinderGeometry(0.024, 0.024, 0.17, 12),
          darkMetal
        );
        cyl.rotation.x = Math.PI / 2;
        cyl.position.set(mx, my, mz - 0.065);
        cyl.castShadow = true;
        group.add(cyl);
        part(group, 0.052, 0.012, 0.018, mx, my, mz - 0.02, accentMat);
        muzzleOffset = new THREE.Vector3(mx, my, mz - 0.15);
      } else if (attachments.muzzle === 'compensator') {
        part(group, 0.054, 0.05, 0.075, mx, my, mz - 0.02, darkMetal);
        part(group, 0.058, 0.014, 0.055, mx, my + 0.02, mz - 0.02, accentMat);
        muzzleOffset = new THREE.Vector3(mx, my, mz - 0.065);
      } else if (attachments.muzzle === 'heavy-barrel') {
        const shroud = new THREE.Mesh(
          new THREE.CylinderGeometry(0.02, 0.022, 0.14, 10),
          darkMetal
        );
        shroud.rotation.x = Math.PI / 2;
        shroud.position.set(mx, my, mz - 0.055);
        shroud.castShadow = true;
        group.add(shroud);
        part(group, 0.044, 0.044, 0.025, mx, my, mz - 0.125, accentMat);
        muzzleOffset = new THREE.Vector3(mx, my, mz - 0.13);
      }
    }

    if (attachments.mag && attachments.mag !== 'standard') {
      const magZ = isSidearm ? 0.04 : -0.11;
      const magY = isSidearm ? -0.15 : -0.14;
      if (attachments.mag === 'extended') {
        if (isSidearm) {
          part(group, 0.042, 0.09, 0.054, 0, magY, magZ + 0.015, darkMetal, -0.2);
        } else {
          // Twin side-saddle drum cheeks
          part(group, 0.115, 0.095, 0.085, 0, magY, magZ, darkMetal);
          part(group, 0.122, 0.024, 0.04, 0, magY, magZ, accentMat);
        }
      } else if (attachments.mag === 'fast') {
        part(group, 0.062, 0.028, 0.096, 0, magY - 0.03, magZ, accentMat, 0.18);
      } else if (attachments.mag === 'ap') {
        part(group, 0.06, 0.022, 0.094, 0, magY + 0.02, magZ, new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.75, roughness: 0.25 }), 0.18);
      }
    }

    if (attachments.underbarrel && attachments.underbarrel !== 'standard') {
      const ubZ = isSidearm ? -0.14 : -0.34;
      const ubY = isSidearm ? -0.026 : -0.042;
      if (attachments.underbarrel === 'grip') {
        part(group, 0.036, 0.105, 0.042, 0, ubY - 0.05, ubZ, gripMat);
        part(group, 0.042, 0.022, 0.048, 0, ubY - 0.095, ubZ, accentMat);
      } else if (attachments.underbarrel === 'angled') {
        part(group, 0.042, 0.045, 0.12, 0, ubY - 0.018, ubZ, gripMat, -0.35);
        part(group, 0.046, 0.018, 0.04, 0, ubY - 0.032, ubZ - 0.04, accentMat);
      } else if (attachments.underbarrel === 'laser') {
        part(group, 0.036, 0.028, 0.085, 0.042, ubY + 0.02, ubZ + 0.04, darkMetal);
        part(group, 0.018, 0.018, 0.02, 0.042, ubY + 0.02, ubZ - 0.01, new THREE.MeshBasicMaterial({ color: 0x22d3ee }));
        const beam = new THREE.Mesh(
          new THREE.BoxGeometry(0.004, 0.004, 1.8),
          new THREE.MeshBasicMaterial({
            color: 0x22d3ee,
            transparent: true,
            opacity: 0.24,
            depthWrite: false,
          })
        );
        beam.position.set(0.042, ubY + 0.02, ubZ - 0.92);
        group.add(beam);
      }
    }
  }

  return { group, muzzleOffset, adsOffset };
}

export interface TurretRig {
  root: THREE.Group;
  head: THREE.Group;
  muzzlePoint: THREE.Vector3;
  beaconMat: THREE.MeshStandardMaterial;
}

/**
 * Builds an animated 3D Sentry Auto-Turret rig grounded at y = 0.
 */
export function buildTurretRig(team: TeamId): TurretRig {
  const root = new THREE.Group();
  const teamColor = team === 'blue' ? 0x38bdf8 : team === 'red' ? 0xef4444 : 0xf59e0b;
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.72, roughness: 0.35 });
  const armorMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.45, roughness: 0.45 });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: teamColor,
    emissive: teamColor,
    emissiveIntensity: 0.9,
    roughness: 0.2,
    metalness: 0.3,
  });

  // Tripod base legs
  part(root, 0.72, 0.1, 0.16, 0, 0.05, 0, darkMetal, 0, 0.65);
  part(root, 0.72, 0.1, 0.16, 0, 0.05, 0, darkMetal, 0, -0.65);
  part(root, 0.32, 0.56, 0.32, 0, 0.32, 0, armorMat); // pedestal column
  part(root, 0.38, 0.08, 0.38, 0, 0.62, 0, darkMetal); // turret ring

  // Rotating gun head
  const head = new THREE.Group();
  head.position.set(0, 0.78, 0);
  root.add(head);

  part(head, 0.44, 0.34, 0.52, 0, 0, 0, armorMat); // housing
  part(head, 0.46, 0.08, 0.48, 0, 0.08, 0, beaconMat); // team IFF band
  part(head, 0.12, 0.12, 0.66, -0.1, -0.02, -0.44, darkMetal); // left barrel
  part(head, 0.12, 0.12, 0.66, 0.1, -0.02, -0.44, darkMetal); // right barrel
  part(head, 0.18, 0.14, 0.12, 0, 0.22, -0.08, beaconMat); // optic sensor dome

  return {
    root,
    head,
    muzzlePoint: new THREE.Vector3(0, 0.78, -0.78),
    beaconMat,
  };
}

export interface CharacterRig {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Mesh;
  visor: THREE.Mesh;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  rightArm: THREE.Group;
  weaponMount: THREE.Group;
  currentWeaponId: string;
  bodyMat: THREE.MeshStandardMaterial;
  accentMat: THREE.MeshStandardMaterial;
  overheadBadge?: THREE.Sprite;
  overheadTeam?: TeamId;
}

/**
 * Attaches or updates a crisp camera-facing overhead team chevron + callsign badge above a character rig.
 */
export function attachOverheadBadge(rig: CharacterRig, callsign: string, team: TeamId, isEnemy: boolean): void {
  if (rig.overheadBadge) {
    rig.body.remove(rig.overheadBadge);
    const mat = rig.overheadBadge.material as THREE.SpriteMaterial;
    mat.map?.dispose();
    mat.dispose();
    rig.overheadBadge = undefined;
  }

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 68;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const primaryColor = isEnemy ? '#ef4444' : team === 'blue' ? '#38bdf8' : team === 'red' ? '#f87171' : '#fbbf24';
  const label = callsign.slice(0, 14).toUpperCase();

  // Translucent dark plate behind name
  ctx.font = 'bold 24px ui-sans-serif, system-ui, sans-serif';
  const textW = ctx.measureText(label).width;
  const padX = 16;
  const boxW = Math.min(244, textW + padX * 2);
  const boxX = (256 - boxW) / 2;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
  ctx.beginPath();
  ctx.roundRect(boxX, 6, boxW, 34, 6);
  ctx.fill();
  ctx.strokeStyle = primaryColor;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Callsign text
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 24);

  // Team chevron triangle pointing at head
  ctx.fillStyle = primaryColor;
  ctx.beginPath();
  ctx.moveTo(128, 62);
  ctx.lineTo(116, 46);
  ctx.lineTo(140, 46);
  ctx.closePath();
  ctx.fill();

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  const mat = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.position.set(0, 2.38, 0);
  sprite.scale.set(1.55, 0.41, 1);
  rig.body.add(sprite);
  rig.overheadBadge = sprite;
  rig.overheadTeam = team;
}

/**
 * Builds a stylized Blockfront tactical operator character grounded at y = 0 (bottom-center pivot).
 */
export function buildCharacterRig(team: TeamId, initialWeapon: WeaponSpec, lib: MaterialLibrary): CharacterRig {
  const root = new THREE.Group();
  const teamColor = team === 'blue' ? 0x2563eb : team === 'red' ? 0xef4444 : 0xf59e0b;
  const darkArmor = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.28 });
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6, metalness: 0.18 });
  const accentMat = new THREE.MeshStandardMaterial({
    color: teamColor,
    roughness: 0.35,
    metalness: 0.25,
    emissive: teamColor,
    emissiveIntensity: 0.2,
  });

  // Ground contact shadow disc
  const shadowGeo = new THREE.CircleGeometry(0.46, 16);
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  root.add(shadow);

  // Legs pivoted at hips (y = 0.72)
  const legGeo = new THREE.BoxGeometry(0.24, 0.72, 0.26);
  legGeo.translate(0, -0.36, 0);
  const leftLeg = new THREE.Mesh(legGeo, darkArmor);
  leftLeg.position.set(-0.15, 0.72, 0);
  leftLeg.castShadow = true;
  root.add(leftLeg);

  const rightLeg = new THREE.Mesh(legGeo, darkArmor);
  rightLeg.position.set(0.15, 0.72, 0);
  rightLeg.castShadow = true;
  root.add(rightLeg);

  // Upper body group (drops smoothly when crouching)
  const body = new THREE.Group();
  root.add(body);

  // Torso
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.68, 0.36), bodyMat);
  torso.position.set(0, 1.06, 0);
  torso.castShadow = true;
  torso.receiveShadow = true;
  body.add(torso);

  // Tactical vest chest plate with team color read
  const vest = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.44, 0.42), accentMat);
  vest.position.set(0, 1.1, 0);
  vest.castShadow = true;
  body.add(vest);

  // Left arm
  const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.56, 0.2), darkArmor);
  leftArm.position.set(-0.42, 1.08, -0.06);
  leftArm.rotation.x = 0.38;
  leftArm.castShadow = true;
  body.add(leftArm);

  // Right arm holding weapon
  const rightArm = new THREE.Group();
  rightArm.position.set(0.4, 1.24, -0.05);
  const armMesh = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.19, 0.52), darkArmor);
  armMesh.position.set(0, 0, -0.2);
  armMesh.castShadow = true;
  rightArm.add(armMesh);

  const weaponMount = new THREE.Group();
  weaponMount.position.set(-0.08, 0.02, -0.34);
  const built = buildWeaponModel(initialWeapon, undefined, lib);
  weaponMount.add(built.group);
  rightArm.add(weaponMount);
  body.add(rightArm);

  // Head + Helmet + Glowing Team Visor
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.44, 0.44), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.65, metalness: 0.05 }));
  head.position.set(0, 1.62, 0);
  head.castShadow = true;
  body.add(head);

  const helmet = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.24, 0.5), darkArmor);
  helmet.position.set(0, 1.75, 0.01);
  helmet.castShadow = true;
  body.add(helmet);

  const visor = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.11, 0.08),
    new THREE.MeshStandardMaterial({
      color: teamColor,
      emissive: teamColor,
      emissiveIntensity: 0.9,
      roughness: 0.15,
      metalness: 0.4,
    })
  );
  visor.position.set(0, 1.62, -0.22);
  body.add(visor);

  return {
    root,
    body,
    head,
    visor,
    leftLeg,
    rightLeg,
    rightArm,
    weaponMount,
    currentWeaponId: initialWeapon.id,
    bodyMat,
    accentMat,
  };
}
