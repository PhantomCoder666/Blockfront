import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { WeaponAttachmentSelection } from '../shared/types';
import { getSkinById, getWeaponById } from '../shared/weapons';
import { buildWeaponModel } from './models';
import { createMaterialLibrary } from './textures';

interface WeaponPreviewProps {
  weaponId: string;
  skinId: string;
  attachments?: WeaponAttachmentSelection;
}

export function WeaponPreview({ weaponId, skinId, attachments }: WeaponPreviewProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef({ weaponId, skinId, attachments, dirty: true });

  useEffect(() => {
    stateRef.current.weaponId = weaponId;
    stateRef.current.skinId = skinId;
    stateRef.current.attachments = attachments;
    stateRef.current.dirty = true;
  }, [weaponId, skinId, attachments]);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const isSoftwareGl = (() => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const renderer = new THREE.WebGLRenderer({ antialias: !isSoftwareGl, alpha: true, powerPreference: 'high-performance' });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(el.clientWidth || 420, el.clientHeight || 260);
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(36, Math.max(1, el.clientWidth) / Math.max(1, el.clientHeight), 0.1, 20);
    camera.position.set(0.7, 0.34, 0.95);
    camera.lookAt(0, 0.02, -0.08);

    scene.add(new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 1.1));
    const key = new THREE.DirectionalLight(0xfffbeb, 2.2);
    key.position.set(3, 5, 4);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x38bdf8, 0.9);
    rim.position.set(-4, 2, -3);
    scene.add(rim);

    const pivot = new THREE.Group();
    scene.add(pivot);
    const matLib = createMaterialLibrary(renderer);

    let disposed = false;
    let frameId = 0;
    let angle = -0.6;
    let last = performance.now();

    const rebuild = () => {
      while (pivot.children.length > 0) pivot.remove(pivot.children[0]);
      const weapon = getWeaponById(stateRef.current.weaponId);
      const built = buildWeaponModel(
        weapon,
        getSkinById(stateRef.current.skinId),
        matLib,
        stateRef.current.attachments
      );
      built.group.position.set(0, 0, 0.14);
      const scale = weapon.slot === 'utility' ? 1.85 : weapon.category === 'sniper' ? 0.92 : 1.15;
      built.group.scale.setScalar(scale);
      pivot.add(built.group);
      stateRef.current.dirty = false;
    };
    rebuild();

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (stateRef.current.dirty) rebuild();
      angle += dt * 0.65;
      pivot.rotation.y = angle;
      pivot.position.y = Math.sin(angle * 2) * 0.015;
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          if (sync && gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(tick, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };
    tick();

    const onResize = () => {
      const w = el.clientWidth || 420;
      const h = el.clientHeight || 260;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      matLib.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === el) el.removeChild(renderer.domElement);
    };
  }, []);

  return <div ref={mountRef} className="w-full h-full min-h-[240px]" />;
}
