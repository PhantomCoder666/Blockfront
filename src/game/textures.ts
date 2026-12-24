import * as THREE from 'three';
import type { BlockMaterialType, SkinSpec } from '../shared/types';

function makeCanvas(w = 256, h = 256): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function addGrain(ctx: CanvasRenderingContext2D, w: number, h: number, alpha = 0.08, step = 4) {
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const v = Math.random() > 0.5 ? 255 : 0;
      ctx.fillStyle = `rgba(${v},${v},${v},${Math.random() * alpha})`;
      ctx.fillRect(x, y, step, step);
    }
  }
}

function configureTexture(canvas: HTMLCanvasElement, maxAniso: number, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, maxAniso);
  tex.needsUpdate = true;
  return tex;
}

export interface MaterialLibrary {
  getBlockMaterial: (type: BlockMaterialType) => THREE.MeshStandardMaterial;
  getSkinMaterial: (skin: SkinSpec) => THREE.MeshStandardMaterial;
  dispose: () => void;
}

export function createMaterialLibrary(renderer: THREE.WebGLRenderer): MaterialLibrary {
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const blockCache = new Map<BlockMaterialType, THREE.MeshStandardMaterial>();
  const skinCache = new Map<string, THREE.MeshStandardMaterial>();
  const textures: THREE.Texture[] = [];

  function buildCorrugated(baseHex: string, darkHex: string): THREE.CanvasTexture {
    const [c, ctx] = makeCanvas(256, 256);
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 24) {
      ctx.fillStyle = darkHex;
      ctx.fillRect(x, 0, 8, 256);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(x + 8, 0, 4, 256);
    }
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, 250, 250);
    addGrain(ctx, 256, 256, 0.05, 4);
    const tex = configureTexture(c, maxAniso, 1, 1);
    textures.push(tex);
    return tex;
  }

  function buildTiles(bgHex: string, lineHex: string, grid = 4): THREE.CanvasTexture {
    const [c, ctx] = makeCanvas(256, 256);
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, 256, 256);
    addGrain(ctx, 256, 256, 0.055, 4);
    const cell = 256 / grid;
    ctx.strokeStyle = lineHex;
    ctx.lineWidth = 3;
    for (let i = 0; i <= grid; i++) {
      const p = i * cell;
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, 256); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(256, p); ctx.stroke();
    }
    const tex = configureTexture(c, maxAniso, 1, 1);
    textures.push(tex);
    return tex;
  }

  function buildWood(): THREE.CanvasTexture {
    const [c, ctx] = makeCanvas(256, 256);
    ctx.fillStyle = '#a47148';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#8b5e34';
    for (let y = 0; y < 256; y += 32) {
      ctx.fillRect(0, y, 256, 4);
    }
    ctx.strokeStyle = '#5c3d22';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 246, 246);
    ctx.beginPath();
    ctx.moveTo(14, 14); ctx.lineTo(242, 242);
    ctx.moveTo(242, 14); ctx.lineTo(14, 242);
    ctx.stroke();
    addGrain(ctx, 256, 256, 0.06, 4);
    const tex = configureTexture(c, maxAniso, 1, 1);
    textures.push(tex);
    return tex;
  }

  function buildSandstone(): THREE.CanvasTexture {
    const [c, ctx] = makeCanvas(256, 256);
    ctx.fillStyle = '#d6b287';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = 'rgba(146, 98, 52, 0.16)';
    for (let y = 0; y < 256; y += 42) {
      ctx.fillRect(0, y, 256, 3);
      const offset = (y / 42) % 2 === 0 ? 0 : 42;
      for (let x = offset; x < 256; x += 84) {
        ctx.fillRect(x, y, 3, 42);
      }
    }
    addGrain(ctx, 256, 256, 0.09, 4);
    const tex = configureTexture(c, maxAniso, 1, 1);
    textures.push(tex);
    return tex;
  }

  function buildConcrete(hex: string, lineAlpha = 0.18): THREE.CanvasTexture {
    const [c, ctx] = makeCanvas(256, 256);
    ctx.fillStyle = hex;
    ctx.fillRect(0, 0, 256, 256);
    addGrain(ctx, 256, 256, 0.075, 4);
    ctx.strokeStyle = `rgba(15,23,42,${lineAlpha})`;
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 252, 252);
    ctx.beginPath(); ctx.moveTo(0, 128); ctx.lineTo(256, 128); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(128, 0); ctx.lineTo(128, 256); ctx.stroke();
    const tex = configureTexture(c, maxAniso, 1, 1);
    textures.push(tex);
    return tex;
  }

  function getBlockMaterial(type: BlockMaterialType): THREE.MeshStandardMaterial {
    const existing = blockCache.get(type);
    if (existing) return existing;

    let mat: THREE.MeshStandardMaterial;
    switch (type) {
      case 'container-blue':
        mat = new THREE.MeshStandardMaterial({ map: buildCorrugated('#1d4ed8', '#1e40af'), roughness: 0.48, metalness: 0.42 });
        break;
      case 'container-red':
        mat = new THREE.MeshStandardMaterial({ map: buildCorrugated('#dc2626', '#991b1b'), roughness: 0.48, metalness: 0.42 });
        break;
      case 'container-amber':
        mat = new THREE.MeshStandardMaterial({ map: buildCorrugated('#d97706', '#b45309'), roughness: 0.46, metalness: 0.38 });
        break;
      case 'sandstone':
        mat = new THREE.MeshStandardMaterial({ map: buildSandstone(), roughness: 0.88, metalness: 0.04 });
        break;
      case 'tile-white':
        mat = new THREE.MeshStandardMaterial({ map: buildTiles('#e2e8f0', 'rgba(100,116,139,0.28)', 4), roughness: 0.62, metalness: 0.08 });
        break;
      case 'tile-dark':
        mat = new THREE.MeshStandardMaterial({ map: buildTiles('#334155', 'rgba(15,23,42,0.55)', 4), roughness: 0.45, metalness: 0.25 });
        break;
      case 'steel':
        mat = new THREE.MeshStandardMaterial({ map: buildConcrete('#64748b', 0.26), roughness: 0.36, metalness: 0.72 });
        break;
      case 'metal-dark':
        mat = new THREE.MeshStandardMaterial({ map: buildConcrete('#1e293b', 0.35), roughness: 0.42, metalness: 0.62 });
        break;
      case 'asphalt':
        mat = new THREE.MeshStandardMaterial({ map: buildConcrete('#273244', 0.22), roughness: 0.86, metalness: 0.05 });
        break;
      case 'wood':
        mat = new THREE.MeshStandardMaterial({ map: buildWood(), roughness: 0.78, metalness: 0.04 });
        break;
      case 'grass':
        mat = new THREE.MeshStandardMaterial({ map: buildConcrete('#22a05a', 0.08), roughness: 0.9, metalness: 0.02 });
        break;
      case 'glass':
        mat = new THREE.MeshStandardMaterial({
          color: 0x93c5fd,
          roughness: 0.08,
          metalness: 0.2,
          transparent: true,
          opacity: 0.38,
          depthWrite: false,
        });
        break;
      case 'trim-amber':
        mat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.38, metalness: 0.35 });
        break;
      case 'trim-blue':
        mat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.38, metalness: 0.32 });
        break;
      case 'trim-red':
        mat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.38, metalness: 0.32 });
        break;
      case 'concrete':
      default:
        mat = new THREE.MeshStandardMaterial({ map: buildConcrete('#94a3b8', 0.2), roughness: 0.82, metalness: 0.06 });
        break;
    }

    blockCache.set(type, mat);
    return mat;
  }

  function getSkinMaterial(skin: SkinSpec): THREE.MeshStandardMaterial {
    const cached = skinCache.get(skin.id);
    if (cached) return cached;

    const [c, ctx] = makeCanvas(128, 128);
    ctx.fillStyle = skin.primaryHex;
    ctx.fillRect(0, 0, 128, 128);

    if (skin.pattern === 'stripe') {
      ctx.fillStyle = skin.accentHex;
      ctx.beginPath();
      ctx.moveTo(0, 88); ctx.lineTo(128, 36); ctx.lineTo(128, 58); ctx.lineTo(0, 110); ctx.closePath();
      ctx.fill();
      ctx.fillStyle = skin.secondaryHex;
      ctx.fillRect(0, 108, 128, 20);
    } else if (skin.pattern === 'hazard') {
      ctx.fillStyle = skin.secondaryHex;
      for (let i = -128; i < 256; i += 28) {
        ctx.beginPath();
        ctx.moveTo(i, 0); ctx.lineTo(i + 14, 0); ctx.lineTo(i - 54, 128); ctx.lineTo(i - 68, 128); ctx.closePath();
        ctx.fill();
      }
    } else if (skin.pattern === 'carbon') {
      ctx.fillStyle = skin.secondaryHex;
      for (let y = 0; y < 128; y += 16) {
        for (let x = 0; x < 128; x += 16) {
          ctx.fillRect(x + ((y / 16) % 2) * 8, y, 8, 8);
        }
      }
      ctx.fillStyle = skin.accentHex;
      ctx.globalAlpha = 0.25;
      ctx.fillRect(0, 56, 128, 8);
      ctx.globalAlpha = 1;
    } else if (skin.pattern === 'camo') {
      ctx.fillStyle = skin.secondaryHex;
      ctx.fillRect(10, 14, 48, 26);
      ctx.fillRect(68, 66, 52, 34);
      ctx.fillStyle = skin.accentHex;
      ctx.fillRect(72, 18, 34, 24);
      ctx.fillRect(12, 82, 42, 22);
    } else if (skin.pattern === 'anodized') {
      const grad = ctx.createLinearGradient(0, 0, 128, 128);
      grad.addColorStop(0, skin.accentHex);
      grad.addColorStop(0.5, skin.primaryHex);
      grad.addColorStop(1, '#92400e');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 128, 128);
    }

    addGrain(ctx, 128, 128, 0.04, 2);
    const tex = configureTexture(c, maxAniso, 1, 1);
    textures.push(tex);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      metalness: skin.metalness,
      roughness: skin.roughness,
    });
    skinCache.set(skin.id, mat);
    return mat;
  }

  return {
    getBlockMaterial,
    getSkinMaterial,
    dispose() {
      blockCache.forEach((m) => m.dispose());
      skinCache.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      blockCache.clear();
      skinCache.clear();
      textures.length = 0;
    },
  };
}
