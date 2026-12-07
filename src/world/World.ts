import * as THREE from 'three';
import { heightAt, islandT, normalAt } from './heightfield';
import {
  BASE_POS,
  GROUND_ROUTE,
  PATHS,
  SLOTS,
  WATER_HIGH,
  WATER_LOW,
  slotGroundY,
  type SlotDef,
} from '../config/map';
import type { Tide } from '../config/types';

export type QualityLevel = 'low' | 'medium' | 'high';

const DEPTH_TEX_SIZE = 128;
const DEPTH_RANGE = 150;

const SAND_LIGHT = new THREE.Color(0xf7dcaa);
const SAND_MID = new THREE.Color(0xe8c084);
const SAND_WET = new THREE.Color(0xcfa46e);
const GRASS = new THREE.Color(0x6f9350);
const ROCK = new THREE.Color(0x9a8f80);
const DEEP_ROCK = new THREE.Color(0x4a4f52);

const GLOW_TEX = (() => {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.3, 'rgba(255,255,255,0.5)');
  g.addColorStop(0.65, 'rgba(255,255,255,0.12)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();

const FROND_GEO = (() => {
  const len = 2.9;
  const w = 0.66;
  const g = new THREE.PlaneGeometry(w, len, 1, 7);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const t = Math.min(1, Math.max(0, (y + len / 2) / len));
    p.setX(i, x * (1 - t * 0.82));
    p.setZ(i, -Math.pow(t, 1.7) * len * 0.46);
  }
  g.rotateX(-Math.PI / 2);
  const nrm = g.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < nrm.count; i++) nrm.setXYZ(i, 0, 1, 0);
  return g;
})();

export class World {
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  quality: QualityLevel = 'high';

  ocean!: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  terrain!: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;

  time = 0;
  private shakeAmt = 0;
  private shakeTime = 0;
  private baseShakeOffset = new THREE.Vector3();

  // camera rig
  camTarget = new THREE.Vector3(0, 0, 6);
  camDist = 120;
  camPitch = THREE.MathUtils.degToRad(50);
  camYaw = 0;
  private camVel = new THREE.Vector3();
  camDistTarget = 120;
  camTargetGoal = new THREE.Vector3(0, 0, 6);

  baseGroup = new THREE.Group();
  propGroup = new THREE.Group();
  fxGroup = new THREE.Group();
  pathGroup = new THREE.Group();
  slotGroup = new THREE.Group();
  radarDish?: THREE.Object3D;
  palmLeaves: THREE.Object3D[] = [];
  flags: { mesh: THREE.Mesh; phase: number }[] = [];
  shieldDome?: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private pathMarkers: Record<string, THREE.InstancedMesh> = {};
  private pathMarkerData: Record<string, { pts: THREE.Vector3[]; mesh: THREE.InstancedMesh }> = {};
  private ribbons: Record<string, THREE.Mesh> = {};
  waterLevel = WATER_HIGH;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
      stencil: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.camera = new THREE.PerspectiveCamera(46, 1, 0.5, 800);
    this.scene.fog = new THREE.Fog(0xa8e0ec, 240, 520);

    this.hemi = new THREE.HemisphereLight(0xc2ecff, 0x8a7a58, 1.12);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xfff0cf, 3.1);
    this.sun.position.set(60, 95, 45);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera as THREE.OrthographicCamera;
    sc.left = -95;
    sc.right = 95;
    sc.top = 95;
    sc.bottom = -95;
    sc.near = 10;
    sc.far = 300;
    this.sun.shadow.bias = -0.0007;
    this.sun.shadow.normalBias = 0.035;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    this.scene.add(new THREE.AmbientLight(0x9fd4e6, 0.40));

    this.buildSky();
    this.buildTerrain();
    this.buildOcean();
    this.buildProps();
    this.buildBase();
    this.buildSlots();
    this.buildPathMarkers();
    this.scene.add(this.propGroup, this.fxGroup, this.pathGroup, this.slotGroup, this.baseGroup);
  }

  // ---------------------------------------------------------------- sky
  private buildSky() {
    const geo = new THREE.SphereGeometry(420, 32, 20);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTop: { value: new THREE.Color(0x2a7fb8) },
        uMid: { value: new THREE.Color(0x8fd6e8) },
        uBot: { value: new THREE.Color(0xd8f0f2) },
        uSun: { value: new THREE.Vector3(0.45, 0.62, 0.34).normalize() },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main(){
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uBot; uniform vec3 uSun;
        varying vec3 vDir;
        void main(){
          float h = clamp(vDir.y*1.05+0.06, -1.0, 1.0);
          vec3 col = mix(uBot, uMid, smoothstep(-0.02, 0.32, h));
          col = mix(col, uTop, smoothstep(0.25, 0.85, h));
          float sun = max(dot(normalize(vDir), uSun), 0.0);
          col += vec3(1.0,0.86,0.62) * pow(sun, 42.0) * 0.85;
          col += vec3(1.0,0.8,0.55) * pow(sun, 6.0) * 0.10;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const sky = new THREE.Mesh(geo, mat);
    sky.frustumCulled = false;
    this.scene.add(sky);

    // ---- procedural environment map so metals have something to reflect ----
    const envScene = new THREE.Scene();
    const envSky = new THREE.Mesh(geo, mat);
    envScene.add(envSky);
    const envGround = new THREE.Mesh(
      new THREE.SphereGeometry(360, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xd8bb8c, side: THREE.BackSide })
    );
    envScene.add(envGround);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const rt = pmrem.fromScene(envScene, 0.035, 1, 500);
    this.scene.environment = rt.texture;
    this.scene.environmentIntensity = 0.92;
    pmrem.dispose();
    envGround.geometry.dispose();
    (envGround.material as THREE.Material).dispose();
  }

  // ---------------------------------------------------------------- terrain
  private buildTerrain() {
    const SIZE = 230;
    const SEG = 190;
    const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = heightAt(x, z);
      pos.setY(i, h);
      const n = normalAt(x, z);
      const slope = 1 - n[1];
      const t = islandT(x, z);

      if (h < -0.4) {
        c.copy(SAND_WET).lerp(DEEP_ROCK, THREE.MathUtils.clamp((-h - 0.4) / 7, 0, 1));
      } else if (h < 1.5) {
        c.copy(SAND_LIGHT).lerp(SAND_MID, THREE.MathUtils.clamp(h / 1.6, 0, 1));
      } else {
        const inland = THREE.MathUtils.clamp((h - 1.5) / 6.5, 0, 1);
        const mottle = 0.5 + 0.5 * Math.sin(x * 0.29 + Math.cos(z * 0.21) * 2.1) * Math.cos(z * 0.26 - 0.8);
        const g = THREE.MathUtils.smoothstep(inland * (0.55 + mottle * 0.85), 0.1, 0.85);
        c.copy(SAND_MID).lerp(GRASS, g);
        if (mottle > 0.72) c.lerp(new THREE.Color(0x8aa860), (mottle - 0.72) * 0.8);
      }
      // rocky cliffs
      c.lerp(ROCK, THREE.MathUtils.smoothstep(slope, 0.32, 0.72) * 0.85);
      // subtle noise variation
      const nz = (Math.sin(x * 1.7 + z * 2.3) * 0.5 + 0.5) * 0.06 - 0.03;
      c.offsetHSL(0, 0, nz);
      // darker wet band right at the shoreline
      const shore = Math.abs(t - 1);
      if (shore < 0.045) c.lerp(SAND_WET, (1 - shore / 0.045) * 0.75);

      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.02,
    });
    this.terrain = new THREE.Mesh(geo, mat);
    this.terrain.receiveShadow = true;
    this.terrain.castShadow = false;
    this.scene.add(this.terrain);
  }

  // ---------------------------------------------------------------- ocean
  private buildDepthTexture(): THREE.DataTexture {
    const N = DEPTH_TEX_SIZE;
    const data = new Uint8Array(N * N * 4);
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const x = (i / (N - 1)) * DEPTH_RANGE * 2 - DEPTH_RANGE;
        const z = (j / (N - 1)) * DEPTH_RANGE * 2 - DEPTH_RANGE;
        const h = heightAt(x, z);
        const v = THREE.MathUtils.clamp((h + 12) / 22, 0, 1);
        const o = (j * N + i) * 4;
        data[o] = Math.round(v * 255);
        data[o + 1] = 0;
        data[o + 2] = 0;
        data[o + 3] = 255;
      }
    }
    const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    return tex;
  }

  private buildOcean() {
    const depthTex = this.buildDepthTexture();
    const geo = new THREE.PlaneGeometry(760, 760, 190, 190);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: {
        uTime: { value: 0 },
        uWater: { value: WATER_HIGH },
        uDepth: { value: depthTex },
        uRange: { value: DEPTH_RANGE },
        uShallow: { value: new THREE.Color(0x63e6dd) },
        uMid: { value: new THREE.Color(0x1fb2c8) },
        uDeep: { value: new THREE.Color(0x0e5c85) },
        uFoam: { value: new THREE.Color(0xeafcff) },
        uSunDir: { value: new THREE.Vector3(0.45, 0.62, 0.34).normalize() },
        uDetail: { value: 1.0 },
        uHorizon: { value: new THREE.Color(0xa8e0ec) },
      },
      vertexShader: /* glsl */ `
        uniform float uTime;
        varying vec3 vWorld;
        varying float vWave;
        float wave(vec2 p, vec2 dir, float freq, float speed, float amp){
          return sin(dot(p, dir) * freq + uTime * speed) * amp;
        }
        void main(){
          vec3 p = position;
          vec4 wp = modelMatrix * vec4(p, 1.0);
          float w = 0.0;
          w += wave(wp.xz, normalize(vec2(1.0, 0.35)), 0.115, 1.05, 0.30);
          w += wave(wp.xz, normalize(vec2(-0.6, 1.0)), 0.185, 1.45, 0.20);
          w += wave(wp.xz, normalize(vec2(0.35, -1.0)), 0.32, 2.1, 0.10);
          w += wave(wp.xz, normalize(vec2(1.0, 0.9)), 0.62, 2.8, 0.055);
          p.y += w;
          vWave = w;
          vWorld = (modelMatrix * vec4(p, 1.0)).xyz;
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime; uniform float uWater; uniform sampler2D uDepth;
        uniform float uRange; uniform vec3 uShallow; uniform vec3 uMid; uniform vec3 uDeep;
        uniform vec3 uFoam; uniform vec3 uSunDir; uniform float uDetail; uniform vec3 uHorizon;
        varying vec3 vWorld; varying float vWave;

        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p){
          vec2 i = floor(p); vec2 f = fract(p);
          vec2 u = f*f*(3.0-2.0*f);
          return mix(mix(hash(i), hash(i+vec2(1,0)), u.x),
                     mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), u.x), u.y);
        }
        void main(){
          vec2 uv = (vWorld.xz + uRange) / (2.0 * uRange);
          float seabed = texture2D(uDepth, clamp(uv, 0.001, 0.999)).r * 22.0 - 12.0;
          float depth = max(uWater - seabed, 0.0);

          vec3 col = mix(uShallow, uMid, smoothstep(0.3, 3.0, depth));
          col = mix(col, uDeep, smoothstep(2.5, 9.0, depth));

          // wave normal approximation for sparkle
          float nx = cos(vWorld.x * 0.115 + uTime * 1.05) * 0.10
                   + cos(vWorld.x * 0.185 - uTime * 1.45) * 0.07;
          float nz = cos(vWorld.z * 0.115 * 0.35 + uTime * 1.05) * 0.10;
          vec3 nrm = normalize(vec3(-nx, 1.0, -nz));
          float spec = pow(max(dot(nrm, uSunDir), 0.0), 64.0);
          col += vec3(1.0, 0.95, 0.82) * spec * 0.30;
          float glint = pow(max(dot(nrm, uSunDir), 0.0), 8.0);
          col += vec3(0.55, 0.8, 0.85) * glint * 0.05;

          // shore foam bands
          float band = 1.0 - smoothstep(0.0, 1.35, depth);
          float n = noise(vWorld.xz * 1.15 + vec2(uTime * 0.25, uTime * 0.18));
          float foam = smoothstep(0.30, 0.98, band + n * 0.42);
          foam *= smoothstep(0.02, 0.25, depth);
          // moving surf lines
          float surf = sin(depth * 9.0 - uTime * 2.2 + n * 3.0) * 0.5 + 0.5;
          foam += smoothstep(0.86, 1.0, surf) * (1.0 - smoothstep(0.0, 2.4, depth)) * 0.55;
          // subtle sparkle on crests, only in very shallow water
          float crest = smoothstep(0.30, 0.52, vWave) * 0.12 * uDetail;
          foam += crest * (1.0 - smoothstep(0.4, 1.6, depth));
          foam = clamp(foam, 0.0, 1.0) * uDetail;

          col = mix(col, uFoam, foam * 0.9);
          float alpha = mix(0.72, 0.96, smoothstep(0.0, 2.5, depth));
          alpha = max(alpha, foam * 0.92);
          // distance fade into the horizon
          float camDist = length(vWorld - cameraPosition);
          float hz = smoothstep(120.0, 330.0, camDist);
          col = mix(col, uHorizon, hz * 0.92);
          alpha = mix(alpha, 1.0, hz);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    this.ocean = new THREE.Mesh(geo, mat);
    this.ocean.position.y = WATER_HIGH;
    this.ocean.renderOrder = 2;
    this.scene.add(this.ocean);
  }

  // ---------------------------------------------------------------- props
  private makePalm(scale = 1): THREE.Group {
    const g = new THREE.Group();
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x8a6544, roughness: 0.9 });
    const segs = 5;
    let prevY = 0;
    const lean = (Math.random() - 0.5) * 0.5;
    for (let i = 0; i < segs; i++) {
      const h = 1.15 * scale;
      const r0 = (0.28 - i * 0.028) * scale;
      const r1 = (0.28 - (i + 1) * 0.028) * scale;
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, h, 7, 1), trunkMat);
      seg.position.set(lean * i * 0.34 * scale, prevY + h / 2, 0);
      seg.castShadow = true;
      g.add(seg);
      prevY += h;
    }
    const leafMat = new THREE.MeshStandardMaterial({
      color: 0x4fa35c,
      roughness: 0.72,
      side: THREE.DoubleSide,
    });
    const leafMat2 = new THREE.MeshStandardMaterial({
      color: 0x77c47a,
      roughness: 0.68,
      side: THREE.DoubleSide,
    });
    const crown = new THREE.Group();
    crown.position.set(lean * segs * 0.34 * scale, prevY, 0);
    const leafCount = 9;
    for (let i = 0; i < leafCount; i++) {
      const a = (i / leafCount) * Math.PI * 2 + 0.22;
      const frond = new THREE.Mesh(FROND_GEO, i % 2 ? leafMat : leafMat2);
      frond.scale.setScalar(scale * (0.86 + (i % 3) * 0.1));
      frond.rotation.y = a;
      frond.rotation.x = -0.12 + (i % 2) * 0.1;
      frond.position.y = 0.06;
      frond.castShadow = false;
      crown.add(frond);
    }
    const cocoMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 0.9 });
    for (let i = 0; i < 3; i++) {
      const c = new THREE.Mesh(new THREE.SphereGeometry(0.18 * scale, 6, 5), cocoMat);
      const a = (i / 3) * Math.PI * 2;
      c.position.set(Math.cos(a) * 0.28 * scale, -0.12, Math.sin(a) * 0.28 * scale);
      crown.add(c);
    }
    g.add(crown);
    this.palmLeaves.push(crown);
    return g;
  }

  private makeRock(s = 1): THREE.Mesh {
    const geo = new THREE.IcosahedronGeometry(s, 1);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const f = 0.78 + Math.random() * 0.5;
      pos.setXYZ(i, pos.getX(i) * f, pos.getY(i) * f * 0.8, pos.getZ(i) * f);
    }
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: 0x8a8478, roughness: 0.95, flatShading: true });
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  private makeCrate(): THREE.Group {
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(1.2, 1.0, 1.2),
      new THREE.MeshStandardMaterial({ color: 0x3f5a6b, roughness: 0.7, metalness: 0.35 })
    );
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xff8a3c, emissive: 0x973f00, roughness: 0.5 });
    for (const y of [0.25, -0.25]) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.12, 1.24), stripeMat);
      s.position.y = y;
      g.add(s);
    }
    return g;
  }

  private makeFlag(): { group: THREE.Group; cloth: THREE.Mesh } {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.07, 0.09, 5.2, 6),
      new THREE.MeshStandardMaterial({ color: 0xb9c7cf, metalness: 0.7, roughness: 0.4 })
    );
    pole.position.y = 2.6;
    pole.castShadow = true;
    g.add(pole);
    const cloth = new THREE.Mesh(
      new THREE.PlaneGeometry(2.0, 1.15, 8, 3),
      new THREE.MeshStandardMaterial({ color: 0xff7a3c, side: THREE.DoubleSide, roughness: 0.8 })
    );
    cloth.position.set(1.05, 4.4, 0);
    cloth.castShadow = true;
    g.add(cloth);
    return { group: g, cloth };
  }

  private makeLamp(): THREE.Group {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.09, 3.0, 6),
      new THREE.MeshStandardMaterial({ color: 0x5a6b74, metalness: 0.6, roughness: 0.5 })
    );
    pole.position.y = 1.5;
    pole.castShadow = true;
    g.add(pole);
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xffe6a8, emissive: 0xffc46b, emissiveIntensity: 2.4 })
    );
    bulb.position.y = 3.05;
    g.add(bulb);
    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: GLOW_TEX,
        color: 0xffcf8a,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    halo.scale.set(2.2, 2.2, 1);
    halo.position.y = 3.05;
    g.add(halo);
    return g;
  }

  private buildProps() {
    const rng = mulberry32(20261207);

    // palm clusters on dry inland
    const palmSpots: [number, number][] = [
      [-36, -8], [-33, 2], [-28, 14], [-20, 22], [-8, 24],
      [30, -6], [33, 4], [27, 12], [16, 22], [8, 24],
      [-14, -20], [-2, -30], [12, -30], [22, -18], [-24, -26],
      [6, -8], [-8, 4], [14, 8],
    ];
    palmSpots.forEach(([x, z]) => {
      const h = heightAt(x, z);
      if (h < 0.7) return;
      const p = this.makePalm(0.62 + rng() * 0.34);
      p.position.set(x, h - 0.1, z);
      p.rotation.y = rng() * Math.PI * 2;
      this.propGroup.add(p);
    });

    // rocks along shoreline + inland
    for (let i = 0; i < 46; i++) {
      const a = rng() * Math.PI * 2;
      const r = 34 + rng() * 16;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const h = heightAt(x, z);
      if (h < -1.4 || h > 6) continue;
      const rock = this.makeRock(0.7 + rng() * 1.5);
      rock.position.set(x, h + 0.1, z);
      rock.rotation.set(rng() * 3, rng() * 3, rng() * 3);
      this.propGroup.add(rock);
    }

    // crates near base
    const crateSpots: [number, number][] = [
      [-8.5, 24.5], [-6.2, 26.4], [8.6, 24.8], [10.4, 22.4], [-4.5, 22.0], [5.5, 27.0],
    ];
    crateSpots.forEach(([x, z], i) => {
      const c = this.makeCrate();
      const h = heightAt(x, z);
      c.position.set(x, h + 0.5, z);
      c.rotation.y = i * 0.7;
      this.propGroup.add(c);
    });

    // flags at base corners
    const flagSpots: [number, number][] = [
      [-9, 27], [9, 27], [-9, 36], [9, 36],
    ];
    flagSpots.forEach(([x, z], i) => {
      const f = this.makeFlag();
      const h = heightAt(x, z);
      f.group.position.set(x, h + 0.4, z);
      this.propGroup.add(f.group);
      this.flags.push({ mesh: f.cloth, phase: i * 1.3 });
    });

    // coast lamps along the final approach
    const lampSpots: [number, number][] = [
      [-4.2, 24], [4.2, 24], [-6.5, 19], [6.5, 19], [-13, 26], [13, 26],
    ];
    lampSpots.forEach(([x, z]) => {
      const l = this.makeLamp();
      l.position.set(x, heightAt(x, z), z);
      this.propGroup.add(l);
    });

    // floating debris / buoys in the water
    for (let i = 0; i < 8; i++) {
      const a = rng() * Math.PI * 2;
      const r = 58 + rng() * 20;
      const buoy = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.35, 0.5, 1.1, 8),
        new THREE.MeshStandardMaterial({ color: 0xff8a3c, roughness: 0.6 })
      );
      const top = new THREE.Mesh(
        new THREE.SphereGeometry(0.22, 8, 6),
        new THREE.MeshStandardMaterial({ color: 0xffe9a8, emissive: 0xffb347, emissiveIntensity: 1.4 })
      );
      top.position.y = 0.7;
      buoy.add(body, top);
      buoy.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      buoy.userData.bobPhase = rng() * 10;
      this.propGroup.add(buoy);
    }
  }

  // ---------------------------------------------------------------- base
  private buildBase() {
    const g = this.baseGroup;
    const baseY = slotGroundY({ x: BASE_POS.x, z: BASE_POS.z } as SlotDef);
    g.position.set(BASE_POS.x, baseY, BASE_POS.z);

    const concrete = new THREE.MeshStandardMaterial({ color: 0x8b9aa4, roughness: 0.72, metalness: 0.1, envMapIntensity: 1.1 });
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x5a6b76, roughness: 0.45, metalness: 0.3, envMapIntensity: 1.2 });
    const accent = new THREE.MeshStandardMaterial({ color: 0xff7a3c, emissive: 0x8a2f00, emissiveIntensity: 0.8, roughness: 0.5 });

    // main hex platform
    const plat = new THREE.Mesh(new THREE.CylinderGeometry(7.4, 8.2, 1.5, 8), concrete);
    plat.position.y = 0.6;
    plat.castShadow = true;
    plat.receiveShadow = true;
    g.add(plat);

    const platTop = new THREE.Mesh(new THREE.CylinderGeometry(7.1, 7.1, 0.22, 8), new THREE.MeshStandardMaterial({ color: 0x7e8e99, roughness: 0.6, metalness: 0.14 }));
    platTop.position.y = 1.45;
    platTop.receiveShadow = true;
    g.add(platTop);

    // accent ring
    const ring = new THREE.Mesh(new THREE.TorusGeometry(7.15, 0.12, 6, 40), accent);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 1.5;
    g.add(ring);

    // bunker core
    const bunker = new THREE.Mesh(new THREE.BoxGeometry(5.6, 3.2, 4.6), concrete);
    bunker.position.set(0, 3.0, 1.2);
    bunker.castShadow = true;
    bunker.receiveShadow = true;
    g.add(bunker);

    const roof = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 0.5, 8), darkMetal);
    roof.position.set(0, 4.85, 1.2);
    roof.castShadow = true;
    g.add(roof);

    // command tower
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.9, 5.2, 8), darkMetal);
    tower.position.set(-2.2, 7.2, 2.2);
    tower.castShadow = true;
    g.add(tower);

    const cab = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 1.85, 1.1, 8), concrete);
    cab.position.set(-2.2, 10.1, 2.2);
    cab.castShadow = true;
    g.add(cab);

    const windowMat = new THREE.MeshStandardMaterial({
      color: 0x53e0ff,
      emissive: 0x1d7fa8,
      emissiveIntensity: 1.6,
      roughness: 0.2,
      metalness: 0.1,
    });
    const win = new THREE.Mesh(new THREE.CylinderGeometry(1.87, 1.87, 0.42, 8), windowMat);
    win.position.set(-2.2, 10.1, 2.2);
    g.add(win);

    // radar dish (animated)
    const radar = new THREE.Group();
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 1.5, 6), darkMetal);
    mast.position.y = 0.75;
    radar.add(mast);
    const dish = new THREE.Mesh(
      new THREE.SphereGeometry(1.35, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.42),
      new THREE.MeshStandardMaterial({ color: 0x9fb3bf, metalness: 0.7, roughness: 0.35, side: THREE.DoubleSide })
    );
    dish.rotation.x = Math.PI * 0.62;
    dish.position.y = 1.7;
    radar.add(dish);
    const feed = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), accent);
    feed.position.set(0, 2.1, 0.5);
    radar.add(feed);
    radar.position.set(2.6, 5.1, 1.0);
    g.add(radar);
    this.radarDish = radar;

    // antennae
    for (let i = 0; i < 3; i++) {
      const a = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6 + i * 0.5, 5), darkMetal);
      a.position.set(2.0 + i * 0.5, 6.6 + i * 0.2, -0.8 - i * 0.4);
      g.add(a);
    }

    // hazard vents + glowing strips on the deck
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.26;
      const vent = new THREE.Mesh(boxLocal(1.5, 0.12, 0.9), darkMetal);
      vent.position.set(Math.cos(a) * 5.4, 1.62, Math.sin(a) * 5.4);
      vent.rotation.y = -a;
      g.add(vent);
      const strip = new THREE.Mesh(boxLocal(1.1, 0.05, 0.16), new THREE.MeshStandardMaterial({
        color: 0x53e0ff, emissive: 0x2aa8d0, emissiveIntensity: 2.2, roughness: 0.3,
      }));
      strip.position.set(Math.cos(a) * 5.4, 1.70, Math.sin(a) * 5.4);
      strip.rotation.y = -a;
      g.add(strip);
    }
    // cyan window band around the bunker
    const bandMat = new THREE.MeshStandardMaterial({
      color: 0x53e0ff, emissive: 0x1f7fa8, emissiveIntensity: 1.5, roughness: 0.25, metalness: 0.1,
    });
    for (const [w, d, px, pz] of [[5.66, 0.22, 0, 1.2], [0.22, 4.66, 2.84, 1.2], [0.22, 4.66, -2.84, 1.2]] as [number, number, number, number][]) {
      const band = new THREE.Mesh(boxLocal(w, 0.2, d), bandMat);
      band.position.set(px, 3.6, pz + (d > 1 ? 0 : 0));
      if (d > 1) band.position.z = 3.52;
      g.add(band);
    }
    // beacon
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), new THREE.MeshStandardMaterial({
      color: 0xffb347, emissive: 0xff7a1a, emissiveIntensity: 2.6, roughness: 0.3,
    }));
    beacon.position.set(-2.2, 10.9, 2.2);
    g.add(beacon);
    const beaconGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: GLOW_TEX, color: 0xffb066, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    beaconGlow.scale.set(3, 3, 1);
    beaconGlow.position.set(-2.2, 10.9, 2.2);
    g.add(beaconGlow);

    // landing pad on the south side
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 0.16, 16), new THREE.MeshStandardMaterial({ color: 0x33424d, roughness: 0.7 }));
    pad.position.set(3.6, 1.55, -3.4);
    g.add(pad);
    const padMark = new THREE.Mesh(new THREE.RingGeometry(1.4, 1.75, 24), accent);
    padMark.rotation.x = -Math.PI / 2;
    padMark.position.set(3.6, 1.66, -3.4);
    g.add(padMark);

    // energy shield dome (damage feedback)
    const domeMat = new THREE.ShaderMaterial({
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uColor: { value: new THREE.Color(0x53e0ff) },
        uOpacity: { value: 0.16 },
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vN; varying vec3 vP; varying vec2 vUv;
        void main(){
          vUv = uv;
          vN = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position,1.0);
          vP = mv.xyz;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; uniform float uOpacity; uniform float uTime;
        varying vec3 vN; varying vec3 vP; varying vec2 vUv;
        void main(){
          float fres = pow(1.0 - abs(dot(normalize(vN), normalize(-vP))), 2.4);
          float scan = 0.5 + 0.5 * sin(vUv.y * 42.0 - uTime * 3.0);
          float a = (fres * 0.9 + 0.10) * uOpacity * (0.75 + scan * 0.35);
          gl_FragColor = vec4(uColor, a);
        }
      `,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(8.6, 28, 18, 0, Math.PI * 2, 0, Math.PI / 2), domeMat);
    dome.position.y = 1.5;
    dome.renderOrder = 5;
    g.add(dome);
    this.shieldDome = dome;
  }

  private buildSlots() {
    for (const slot of SLOTS) {
      const y = slotGroundY(slot);
      const g = new THREE.Group();
      g.position.set(slot.x, y, slot.z);
      g.userData.slotId = slot.id;

      const isWater = slot.tier === 'water';
      const legH = isWater ? Math.max(1.6, -heightAt(slot.x, slot.z) + 1.2) : 0.9;
      const padMat = new THREE.MeshStandardMaterial({
        color: isWater ? 0x6b7d86 : 0x8b9aa2,
        roughness: 0.72,
        metalness: 0.25,
      });
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.55, 0.42, 12), padMat);
      pad.position.y = legH;
      pad.castShadow = true;
      pad.receiveShadow = true;
      g.add(pad);

      if (isWater) {
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * Math.PI * 2 + 0.4;
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, legH + 1.6, 6), padMat);
          leg.position.set(Math.cos(a) * 1.7, legH / 2 - 0.5, Math.sin(a) * 1.7);
          leg.castShadow = true;
          g.add(leg);
        }
      }

      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(2.38, 0.075, 5, 24),
        new THREE.MeshStandardMaterial({
          color: 0xff8a3c,
          emissive: 0xff5a1a,
          emissiveIntensity: 1.9,
          roughness: 0.4,
        })
      );
      rim.rotation.x = Math.PI / 2;
      rim.position.y = legH + 0.22;
      g.add(rim);

      // faint build ghost marker
      const mark = new THREE.Mesh(
        new THREE.RingGeometry(1.0, 1.35, 20),
        new THREE.MeshBasicMaterial({
          color: 0xffa060,
          transparent: true,
          opacity: 0.30,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      mark.rotation.x = -Math.PI / 2;
      mark.position.y = legH + 0.24;
      g.add(mark);

      if (slot.tier === 'high') {
        const plinth = new THREE.Mesh(
          new THREE.CylinderGeometry(2.9, 3.5, 1.4, 10),
          new THREE.MeshStandardMaterial({ color: 0x6d6459, roughness: 0.95, flatShading: true })
        );
        plinth.position.y = legH - 0.85;
        plinth.castShadow = true;
        plinth.receiveShadow = true;
        g.add(plinth);
      }

      this.slotGroup.add(g);
    }
  }

  private buildPathMarkers() {
    const mk = (routeKey: string, color: number) => {
      const path = PATHS[routeKey as keyof typeof PATHS];
      const pts: THREE.Vector3[] = [];
      const step = 4.6;
      for (let d = 0; d < path.length; d += step) {
        const s = pathAtLocal(path, d);
        pts.push(new THREE.Vector3(s.x, s.y + 0.14, s.z));
      }
      const geo = makeChevronGeometry(2.3, 1.9);
      const mat = new THREE.MeshBasicMaterial({
        color: 0xd8f8ff,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, pts.length));
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const up = new THREE.Vector3(0, 1, 0);
      pts.forEach((p, i) => {
        const next = pts[Math.min(i + 1, pts.length - 1)];
        const dir = next.clone().sub(p);
        const yaw = Math.atan2(dir.x, dir.z);
        q.setFromAxisAngle(up, yaw);
        m.compose(p, q, new THREE.Vector3(1, 1, 1));
        mesh.setMatrixAt(i, m);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.renderOrder = 3;
      this.pathGroup.add(mesh);
      this.pathMarkers[routeKey] = mesh;
      this.pathMarkerData[routeKey] = { pts, mesh };
    };
    mk('reef', 0x53e0ff);
    mk('shallows', 0x9dff8f);
    mk('channel', 0xffd166);
    mk('air', 0xff7bd5);
    this.buildPathRibbon('reef', 0x8d6a44, 0.55);
    this.buildPathRibbon('shallows', 0x8f7a4a, 0.5);
    this.buildPathRibbon('channel', 0x5a7d8a, 0.4);
    this.pathGroup.visible = true;
  }

  private buildPathRibbon(routeKey: string, color: number, opacity: number) {
    const path = PATHS[routeKey as keyof typeof PATHS];
    if (!path) return;
    const half = 1.9;
    const verts: number[] = [];
    const idx: number[] = [];
    const samples = path.samples.filter((_, i) => i % 6 === 0);
    for (let i = 0; i < samples.length; i++) {
      const cur = samples[i];
      const next = samples[Math.min(i + 1, samples.length - 1)];
      const prev = samples[Math.max(0, i - 1)];
      const dx = next.x - prev.x;
      const dz = next.z - prev.z;
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len;
      const nz = dx / len;
      const y = heightAt(cur.x, cur.z) + 0.07;
      verts.push(cur.x + nx * half, y, cur.z + nz * half);
      verts.push(cur.x - nx * half, y, cur.z - nz * half);
      if (i > 0) {
        const a = (i - 1) * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 1;
    this.pathGroup.add(mesh);
    this.ribbons[routeKey] = mesh;
  }

  setActiveRoutes(groundRoute: string, showAir: boolean, showChannel: boolean) {
    for (const key of Object.keys(this.ribbons)) {
      const on = key === groundRoute || (key === 'channel' && showChannel);
      this.ribbons[key].visible = on;
    }
    for (const key of Object.keys(this.pathMarkers)) {
      const mesh = this.pathMarkers[key];
      const on =
        key === groundRoute ? true : key === 'air' ? showAir : key === 'channel' ? showChannel : false;
      mesh.visible = on;
      const mat = mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = on ? (key === groundRoute ? 0.62 : 0.34) : 0;
    }
  }

  // ---------------------------------------------------------------- quality
  setQuality(q: QualityLevel) {
    this.quality = q;
    const pr = q === 'low' ? 1 : q === 'medium' ? Math.min(1.5, window.devicePixelRatio) : Math.min(2, window.devicePixelRatio);
    this.renderer.setPixelRatio(pr);
    this.renderer.shadowMap.enabled = q !== 'low';
    this.sun.castShadow = q !== 'low';
    this.sun.shadow.mapSize.set(q === 'high' ? 2048 : 1024, q === 'high' ? 2048 : 1024);
    if (this.sun.shadow.map) {
      this.sun.shadow.map.dispose();
      this.sun.shadow.map = null as unknown as THREE.WebGLRenderTarget;
    }
    (this.ocean.material as THREE.ShaderMaterial).uniforms.uDetail.value = q === 'low' ? 0.45 : q === 'medium' ? 0.8 : 1.0;
    this.ocean.geometry = this.ocean.geometry; // keep
  }

  setWaterLevel(level: number) {
    this.waterLevel = level;
    this.ocean.position.y = level;
    (this.ocean.material as THREE.ShaderMaterial).uniforms.uWater.value = level;
  }

  resize(w: number, h: number) {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  // ---------------------------------------------------------------- camera
  fitCamera(aspect: number, animate = false) {
    const narrow = THREE.MathUtils.clamp((1.35 - aspect) / 0.9, 0, 1);
    const dist = 110 * Math.pow(1.55 / Math.max(0.45, aspect), 0.34);
    this.camDistTarget = THREE.MathUtils.clamp(dist, 104, 190);
    this.camPitch = THREE.MathUtils.degToRad(52 + narrow * 9);
    this.camera.fov = 46 + narrow * 12;
    this.camera.updateProjectionMatrix();
    this.camTargetGoal.set(0, 0, 6);
    if (!animate) {
      this.camDist = this.camDistTarget;
      this.camTarget.copy(this.camTargetGoal);
    }
  }

  resetView() {
    this.camYaw = 0;
    this.camDistTarget = this.camDist;
    this.fitCamera(this.camera.aspect, true);
    this.camTargetGoal.set(0, 0, 6);
  }

  zoomBy(factor: number) {
    this.camDistTarget = THREE.MathUtils.clamp(this.camDistTarget * factor, 62, 210);
  }

  panBy(dx: number, dz: number) {
    this.camTargetGoal.x = THREE.MathUtils.clamp(this.camTargetGoal.x + dx, -38, 38);
    this.camTargetGoal.z = THREE.MathUtils.clamp(this.camTargetGoal.z + dz, -46, 44);
  }

  shakeEnabled = true;

  shake(amount: number) {
    if (!this.shakeEnabled) return;
    this.shakeAmt = Math.min(1.6, this.shakeAmt + amount);
    this.shakeTime = 0;
  }

  updateCamera(dt: number) {
    const k = 1 - Math.pow(0.0015, dt);
    this.camDist += (this.camDistTarget - this.camDist) * k;
    this.camTarget.lerp(this.camTargetGoal, k * 0.9);

    this.shakeTime += dt;
    this.shakeAmt *= Math.pow(0.02, dt);
    const s = this.shakeAmt;
    const t = this.shakeTime * 42;
    this.baseShakeOffset.set(
      Math.sin(t * 1.7) * s * 0.55,
      Math.sin(t * 2.3 + 1.2) * s * 0.42,
      Math.cos(t * 1.3) * s * 0.35
    );

    const cy = Math.sin(this.camPitch) * this.camDist;
    const cz = Math.cos(this.camPitch) * this.camDist;
    const px = Math.sin(this.camYaw) * cz;
    const pz = Math.cos(this.camYaw) * cz;
    this.camera.position.set(
      this.camTarget.x + px + this.baseShakeOffset.x,
      this.camTarget.y + cy + this.baseShakeOffset.y,
      this.camTarget.z + pz + this.baseShakeOffset.z
    );
    this.camera.lookAt(this.camTarget.x, this.camTarget.y + 1.0, this.camTarget.z);
  }

  // ---------------------------------------------------------------- frame
  update(dt: number, tideTarget: number) {
    this.time += dt;
    const t = this.time;
    const mat = this.ocean.material as THREE.ShaderMaterial;
    mat.uniforms.uTime.value = t;

    // smooth tide
    const cur = this.waterLevel;
    const next = cur + (tideTarget - cur) * Math.min(1, dt * 0.9);
    if (Math.abs(next - cur) > 0.0005) this.setWaterLevel(next);

    // palms sway
    for (let i = 0; i < this.palmLeaves.length; i++) {
      const l = this.palmLeaves[i];
      l.rotation.z = Math.sin(t * 0.85 + i * 0.7) * 0.045;
      l.rotation.x = Math.cos(t * 0.66 + i * 1.1) * 0.035;
    }
    // flags wave
    for (const f of this.flags) {
      const g = f.mesh.geometry as THREE.PlaneGeometry;
      const pos = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const w = (x + 1) * 0.5;
        pos.setZ(i, Math.sin(t * 4.2 + x * 3.4 + f.phase) * 0.16 * w + Math.sin(t * 2.1 + y) * 0.05 * w);
      }
      pos.needsUpdate = true;
    }
    // radar spin
    if (this.radarDish) this.radarDish.rotation.y = t * 0.9;
    // buoys bob
    this.propGroup.children.forEach((c) => {
      if (c.userData.bobPhase !== undefined) {
        c.position.y = this.waterLevel + Math.sin(t * 1.4 + c.userData.bobPhase) * 0.16 - 0.2;
        c.rotation.z = Math.sin(t * 1.1 + c.userData.bobPhase) * 0.12;
      }
    });
    // path markers pulse
    for (const key of Object.keys(this.pathMarkers)) {
      const mesh = this.pathMarkers[key];
      if (!mesh.visible) continue;
      const m = mesh.material as THREE.MeshBasicMaterial;
      const base = key === 'air' ? 0.3 : 0.5;
      m.opacity = base + Math.sin(t * 2.6) * 0.10;
    }
    // shield dome pulse
    if (this.shieldDome) {
      const u = this.shieldDome.material.uniforms;
      u.uTime.value = t;
    }
    this.updateCamera(dt);
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  /** World-space raycast against terrain (used for skill targeting). */
  raycastGround(ndcX: number, ndcY: number): THREE.Vector3 | null {
    const rc = new THREE.Raycaster();
    rc.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const planeY = this.waterLevel + 0.6;
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -planeY);
    const hit = new THREE.Vector3();
    if (rc.ray.intersectPlane(plane, hit)) return hit;
    return null;
  }
}

function pathAtLocal(path: { samples: { x: number; y: number; z: number; d: number }[]; length: number }, dist: number) {
  const s = path.samples;
  if (dist <= 0) return s[0];
  if (dist >= path.length) return s[s.length - 1];
  let lo = 0;
  let hi = s.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (s[mid].d < dist) lo = mid;
    else hi = mid;
  }
  const a = s[lo];
  const b = s[hi];
  const span = b.d - a.d || 1;
  const t = (dist - a.d) / span;
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t, d: dist };
}

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeChevronGeometry(len: number, width: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const h = len * 0.5;
  const w = width * 0.5;
  shape.moveTo(0, h);
  shape.lineTo(w, -h * 0.35);
  shape.lineTo(w * 0.45, -h * 0.35);
  shape.lineTo(0, h * 0.35);
  shape.lineTo(-w * 0.45, -h * 0.35);
  shape.lineTo(-w, -h * 0.35);
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

function boxLocal(w: number, h: number, d: number) {
  return new THREE.BoxGeometry(w, h, d);
}
