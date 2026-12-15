import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

function makeSpriteTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function makeFloorTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(139,92,246,0.45)');
  grad.addColorStop(0.4, 'rgba(34,211,238,0.12)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export default function Viewer3D({
  modelUrl, textureUrl, clips, activeClip, effects, effectsOn, autoRotate, labels,
}) {
  const hostRef = useRef(null);
  const stateRef = useRef(null);
  const [status, setStatus] = useState('loading');
  const [progress, setProgress] = useState(0);

  // ---- init scene once
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(host.clientWidth, host.clientHeight, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = null;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;

    const camera = new THREE.PerspectiveCamera(34, host.clientWidth / host.clientHeight, 0.01, 200);
    camera.position.set(1.4, 1.0, -2.4);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 0.6;
    controls.maxDistance = 9;
    controls.minPolarAngle = 0.25;
    controls.maxPolarAngle = Math.PI / 2.05;

    const hemi = new THREE.HemisphereLight(0xc7d2ff, 0x0b0b14, 0.85);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xffffff, 2.4);
    key.position.set(2.4, 3.4, -2.2);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.bias = -0.0025;
    key.shadow.normalBias = 0.02;
    const cam = key.shadow.camera;
    cam.left = -2.2; cam.right = 2.2; cam.top = 2.2; cam.bottom = -2.2; cam.near = 0.1; cam.far = 12;
    scene.add(key);

    const rim = new THREE.DirectionalLight(0x8b5cf6, 2.2);
    rim.position.set(-2.6, 1.6, 2.4);
    scene.add(rim);

    const fill = new THREE.DirectionalLight(0x22d3ee, 1.1);
    fill.position.set(-1.6, 0.8, -2.8);
    scene.add(fill);

    const stage = new THREE.Group();
    scene.add(stage);

    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 3.4),
      new THREE.MeshBasicMaterial({
        map: makeFloorTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.9,
      }),
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = 0.001;
    scene.add(glow);

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(6, 64),
      new THREE.ShadowMaterial({ opacity: 0.42 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const sprite = makeSpriteTexture();
    const effectsGroup = new THREE.Group();
    stage.add(effectsGroup);

    const state = {
      renderer, scene, camera, controls, stage, effectsGroup, sprite, glow, floor, key,
      model: null, mixer: null, actions: new Map(), root: null, scale: 1, fit: null, size: null,
      points: [], procedural: 0, disposed: false, texture: null, loaderToken: 0,
      baseY: 0,
    };
    stateRef.current = state;

    const clock = new THREE.Clock();
    let raf = 0;
    let visible = true;
    const io = new IntersectionObserver((entries) => {
      visible = entries[0]?.isIntersecting ?? true;
    }, { threshold: 0.01 });
    io.observe(host);

    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (!visible || document.hidden) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;
      if (state.mixer) state.mixer.update(dt);

      if (state.procedural) {
        state.stage.position.y = state.baseY + Math.sin(t * 1.7) * 0.012;
        state.stage.rotation.z = Math.sin(t * 0.9) * 0.014;
        state.stage.rotation.y = Math.sin(t * 0.55) * 0.05;
        const s = 1 + Math.sin(t * 1.9) * 0.004;
        state.stage.scale.setScalar(s);
      } else if (autoRotate) {
        state.stage.rotation.y += dt * 0.28;
      }

      for (const sys of state.points) {
        const attr = sys.geometry.getAttribute('position');
        for (let i = 0; i < attr.count; i += 1) {
          let y = attr.getY(i) + sys.speed[i] * dt;
          if (y > sys.maxY) y = sys.minY;
          attr.setY(i, y);
          attr.setX(i, attr.getX(i) + Math.sin(t * 1.4 + sys.seed[i]) * 0.0006);
        }
        attr.needsUpdate = true;
        sys.material.opacity = sys.baseOpacity * (0.72 + Math.sin(t * 1.7 + sys.phase) * 0.28);
      }

      controls.update();
      renderer.render(scene, camera);
    };
    tick();

    const resize = () => {
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      if (state.fit) state.fit();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(host);

    return () => {
      state.disposed = true;
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      controls.dispose();
      state.points.forEach((p) => {
        p.geometry.dispose();
        p.material.dispose();
      });
      if (state.mixer) state.mixer.stopAllAction();
      if (state.root) {
        state.root.traverse((o) => {
          if (o.isMesh) {
            o.geometry?.dispose();
            const mats = Array.isArray(o.material) ? o.material : [o.material];
            mats.forEach((m) => m?.dispose());
          }
        });
      }
      envRT.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === host) host.removeChild(renderer.domElement);
      stateRef.current = null;
    };
  }, []);

  // ---- load model
  useEffect(() => {
    const state = stateRef.current;
    if (!state || !modelUrl) return undefined;
    const token = state.loaderToken + 1;
    state.loaderToken = token;
    setStatus('loading');
    setProgress(0);

    if (state.root) {
      state.stage.remove(state.root);
      state.root.traverse((o) => {
        if (o.isMesh) {
          o.geometry?.dispose();
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach((m) => m?.dispose());
        }
      });
      state.root = null;
      state.mixer = null;
      state.actions.clear();
    }

    const loader = new GLTFLoader();
    loader.load(
      modelUrl,
      (gltf) => {
        if (state.disposed || token !== state.loaderToken) return;
        const root = gltf.scene;
        root.traverse((o) => {
          if (o.isMesh || o.isSkinnedMesh) {
            o.castShadow = true;
            o.receiveShadow = false;
            o.frustumCulled = false;
            const mats = Array.isArray(o.material) ? o.material : [o.material];
            mats.forEach((m) => {
              if (!m) return;
              m.roughness = 0.62;
              m.metalness = 0.02;
              m.envMapIntensity = 1.15;
              m.map = state.texture || null;
              m.side = THREE.FrontSide;
              m.needsUpdate = true;
            });
          }
        });

        // fit & centre
        const box = new THREE.Box3().setFromObject(root);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);
        const height = Math.max(size.y, 0.001);
        const scale = 1.55 / height;
        state.scale = scale;

        root.position.sub(center);
        const holder = new THREE.Group();
        holder.add(root);
        holder.scale.setScalar(scale);
        holder.position.y = (size.y * scale) / 2;
        state.baseY = holder.position.y;
        state.stage.add(holder);
        state.root = holder;

        state.glow.scale.setScalar(Math.max(0.7, Math.min(1.8, (Math.max(size.x, size.z) * scale) / 1.1)));
        state.floor.position.y = 0.0005;

        // camera framing that adapts to the viewport aspect (portrait phones included)
        const radius = 0.5 * Math.sqrt(size.x * size.x + size.y * size.y + size.z * size.z) * scale;
        const targetY = holder.position.y * 0.98;
        const dir = new THREE.Vector3(0.58, 0.3, -0.76).normalize();
        state.fit = () => {
          const vFov = THREE.MathUtils.degToRad(state.camera.fov);
          const hFov = 2 * Math.atan(Math.tan(vFov / 2) * state.camera.aspect);
          const dist = Math.max(radius / Math.sin(vFov / 2), radius / Math.sin(hFov / 2)) * 1.12;
          state.camera.position.copy(dir).multiplyScalar(dist).add(new THREE.Vector3(0, targetY, 0));
          state.controls.target.set(0, targetY, 0);
          state.controls.minDistance = Math.max(0.5, radius * 0.9);
          state.controls.maxDistance = Math.max(3, radius * 7);
          state.camera.near = Math.max(0.02, radius * 0.02);
          state.camera.far = Math.max(20, radius * 40);
          state.camera.updateProjectionMatrix();
          state.controls.update();
        };
        state.fit();

        const mixer = new THREE.AnimationMixer(root);
        state.mixer = mixer;
        state.actions.clear();
        for (const clip of gltf.animations || []) {
          state.actions.set(clip.name, mixer.clipAction(clip));
        }
        state.clips = gltf.animations || [];
        setStatus('ready');
        window.dispatchEvent(new CustomEvent('petmod:model-ready'));
      },
      (evt) => {
        if (evt.total) setProgress(Math.round((evt.loaded / evt.total) * 100));
      },
      () => setStatus('error'),
    );
    return () => {
      state.loaderToken += 1;
    };
  }, [modelUrl]);

  // ---- texture swap
  useEffect(() => {
    const state = stateRef.current;
    if (!state) return undefined;
    if (!textureUrl) return undefined;
    let cancelled = false;
    const loader = new THREE.TextureLoader();
    loader.load(textureUrl, (tex) => {
      if (state.disposed || cancelled) { tex.dispose(); return; }
      tex.flipY = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = state.renderer.capabilities.getMaxAnisotropy();
      tex.needsUpdate = true;
      const old = state.texture;
      state.texture = tex;
      if (state.root) {
        state.root.traverse((o) => {
          if (o.isMesh || o.isSkinnedMesh) {
            const mats = Array.isArray(o.material) ? o.material : [o.material];
            mats.forEach((m) => { if (m) { m.map = tex; m.needsUpdate = true; } });
          }
        });
      }
      if (old) old.dispose();
    });
    return () => { cancelled = true; };
  }, [textureUrl]);

  // ---- animation selection
  useEffect(() => {
    const state = stateRef.current;
    if (!state) return;
    const apply = () => {
      if (!state.mixer) return;
      let action = state.actions.get(activeClip);
      if (!action && state.actions.size) {
        const entry = [...state.actions.entries()].find(([name]) => name === activeClip);
        action = entry?.[1];
      }
      state.mixer.stopAllAction();
      if (action) {
        state.procedural = 0;
        state.stage.rotation.set(0, 0, 0);
        state.stage.scale.setScalar(1);
        action.reset();
        action.setLoop(THREE.LoopRepeat, Infinity);
        action.play();
      } else {
        state.procedural = 1;
        state.stage.rotation.set(0, 0, 0);
        state.stage.scale.setScalar(1);
      }
    };
    apply();
    const onReady = () => apply();
    window.addEventListener('petmod:model-ready', onReady);
    return () => window.removeEventListener('petmod:model-ready', onReady);
  }, [activeClip, status]);

  // ---- effects
  useEffect(() => {
    const state = stateRef.current;
    if (!state) return;
    state.points.forEach((p) => {
      state.effectsGroup.remove(p);
      p.geometry.dispose();
      p.material.dispose();
    });
    state.points = [];
    if (!effectsOn || !effects || !effects.length) return;

    const scale = state.scale || 1;
    effects.slice(0, 6).forEach((fx, idx) => {
      const count = Math.max(8, Math.min(48, Math.round((fx.rate || 8) * 1.4)));
      const positions = new Float32Array(count * 3);
      const speed = new Float32Array(count);
      const seed = new Float32Array(count);
      const spread = Math.max(0.02, Math.min(0.22, (fx.scale?.[0] || 0.08) * 0.9));
      const baseY = (fx.pos?.[1] || 0) * scale;
      for (let i = 0; i < count; i += 1) {
        positions[i * 3] = ((fx.pos?.[0] || 0) * scale) + (Math.random() - 0.5) * spread;
        positions[i * 3 + 1] = baseY + Math.random() * 0.12 * scale;
        positions[i * 3 + 2] = (-(fx.pos?.[2] || 0) * scale) + (Math.random() - 0.5) * spread;
        speed[i] = (0.06 + Math.random() * 0.12) * Math.max(0.6, fx.speed || 1) * 0.6;
        seed[i] = Math.random() * 6.28;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const color = new THREE.Color(fx.color?.[0] ?? 1, fx.color?.[1] ?? 1, fx.color?.[2] ?? 1);
      const mat = new THREE.PointsMaterial({
        size: Math.max(0.012, Math.min(0.07, (fx.size || 0.05) * 0.55)),
        map: state.sprite,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        color,
        opacity: Math.min(0.9, Math.max(0.35, fx.color?.[3] || 0.7)),
        sizeAttenuation: true,
      });
      const points = new THREE.Points(geo, mat);
      points.frustumCulled = false;
      state.effectsGroup.add(points);
      state.points.push({
        geometry: geo, material: mat, speed, seed,
        phase: idx * 1.7,
        minY: baseY - 0.02,
        maxY: baseY + 0.46 * scale,
        baseOpacity: mat.opacity,
      });
    });
  }, [effects, effectsOn, status]);

  return (
    <div className="viewer">
      <div ref={hostRef} className="viewer-canvas" />
      {status !== 'ready' && (
        <div className="viewer-loader">
          {status === 'error' ? (
            <span>{labels.loadError}</span>
          ) : (
            <>
              <div className="spinner" />
              <span>{labels.loading} {progress ? `${progress}%` : ''}</span>
            </>
          )}
        </div>
      )}
    </div>
  );
}
