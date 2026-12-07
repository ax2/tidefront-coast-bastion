import * as THREE from 'three';

interface Particle {
  alive: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  size: number;
  sizeEnd: number;
  color: THREE.Color;
  gravity: number;
  drag: number;
  spin: number;
}

const VERT = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;
  varying float vAlpha;
  varying vec3 vColor;
  void main(){
    vAlpha = aAlpha;
    vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * (320.0 / max(1.0, -mv.z));
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAG_ADD = /* glsl */ `
  varying float vAlpha;
  varying vec3 vColor;
  void main(){
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    if (d > 0.5) discard;
    float a = smoothstep(0.5, 0.06, d) * vAlpha;
    gl_FragColor = vec4(vColor, a);
  }
`;

const FRAG_NORM = /* glsl */ `
  varying float vAlpha;
  varying vec3 vColor;
  void main(){
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    if (d > 0.5) discard;
    float a = smoothstep(0.5, 0.15, d) * vAlpha;
    gl_FragColor = vec4(vColor, a);
  }
`;

class ParticleSystem {
  points: THREE.Points;
  private geo: THREE.BufferGeometry;
  private positions: Float32Array;
  private colors: Float32Array;
  private sizes: Float32Array;
  private alphas: Float32Array;
  private parts: Particle[] = [];
  private cursor = 0;

  constructor(public capacity: number, additive: boolean, scene: THREE.Scene) {
    this.positions = new Float32Array(capacity * 3);
    this.colors = new Float32Array(capacity * 3);
    this.sizes = new Float32Array(capacity);
    this.alphas = new Float32Array(capacity);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geo.setAttribute('aColor', new THREE.BufferAttribute(this.colors, 3));
    this.geo.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));
    this.geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1));
    this.geo.setDrawRange(0, capacity);
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: additive ? FRAG_ADD : FRAG_NORM,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(this.geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 8;
    scene.add(this.points);
    for (let i = 0; i < capacity; i++) {
      this.parts.push({
        alive: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 1,
        size: 1,
        sizeEnd: 0,
        color: new THREE.Color(),
        gravity: 0,
        drag: 1,
        spin: 0,
      });
    }
  }

  spawn(
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    color: number,
    size: number,
    sizeEnd: number,
    life: number,
    gravity = 0,
    drag = 1
  ) {
    let idx = -1;
    for (let i = 0; i < this.capacity; i++) {
      const c = (this.cursor + i) % this.capacity;
      if (!this.parts[c].alive) {
        idx = c;
        break;
      }
    }
    if (idx < 0) idx = this.cursor % this.capacity;
    this.cursor = (idx + 1) % this.capacity;
    const p = this.parts[idx];
    p.alive = true;
    p.pos.copy(pos);
    p.vel.copy(vel);
    p.color.setHex(color);
    p.size = size;
    p.sizeEnd = sizeEnd;
    p.life = life;
    p.maxLife = life;
    p.gravity = gravity;
    p.drag = drag;
    this.positions[idx * 3] = pos.x;
    this.positions[idx * 3 + 1] = pos.y;
    this.positions[idx * 3 + 2] = pos.z;
    this.colors[idx * 3] = p.color.r;
    this.colors[idx * 3 + 1] = p.color.g;
    this.colors[idx * 3 + 2] = p.color.b;
    this.sizes[idx] = size;
    this.alphas[idx] = 1;
  }

  update(dt: number) {
    const pos = this.positions;
    const col = this.colors;
    const sz = this.sizes;
    const al = this.alphas;
    for (let i = 0; i < this.capacity; i++) {
      const p = this.parts[i];
      if (!p.alive) {
        if (al[i] !== 0) al[i] = 0;
        continue;
      }
      p.life -= dt;
      if (p.life <= 0) {
        p.alive = false;
        al[i] = 0;
        sz[i] = 0;
        continue;
      }
      const t = 1 - p.life / p.maxLife;
      p.vel.y -= p.gravity * dt;
      const d = Math.pow(p.drag, dt * 60);
      p.vel.multiplyScalar(d);
      p.pos.addScaledVector(p.vel, dt);
      pos[i * 3] = p.pos.x;
      pos[i * 3 + 1] = p.pos.y;
      pos[i * 3 + 2] = p.pos.z;
      sz[i] = p.size + (p.sizeEnd - p.size) * t;
      al[i] = Math.pow(1 - t, 1.5);
      col[i * 3] = p.color.r;
      col[i * 3 + 1] = p.color.g;
      col[i * 3 + 2] = p.color.b;
    }
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
  }

  clear() {
    for (const p of this.parts) p.alive = false;
    this.alphas.fill(0);
    this.sizes.fill(0);
    (this.geo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
  }
}

interface Beam {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  mat: THREE.MeshBasicMaterial;
  width: number;
}

interface Ring {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  mat: THREE.MeshBasicMaterial;
  from: number;
  to: number;
}

interface Flash {
  sprite: THREE.Sprite;
  life: number;
  maxLife: number;
  mat: THREE.SpriteMaterial;
  scale: number;
}

interface DmgNumber {
  el: HTMLDivElement;
  pos: THREE.Vector3;
  life: number;
  maxLife: number;
  active: boolean;
  vy: number;
  offsetX: number;
}

export class Fx {
  sparks: ParticleSystem;
  smoke: ParticleSystem;
  private beams: Beam[] = [];
  private rings: Ring[] = [];
  private flashes: Flash[] = [];
  private numbers: DmgNumber[] = [];
  private numberLayer: HTMLDivElement;
  private ringGeo: THREE.RingGeometry;
  private flashTex: THREE.Texture;
  private beamGeo: THREE.BoxGeometry;
  private quality = 1;
  private numberBudget = 0;

  constructor(scene: THREE.Scene, numberLayer: HTMLDivElement) {
    this.sparks = new ParticleSystem(1600, true, scene);
    this.smoke = new ParticleSystem(900, false, scene);
    this.numberLayer = numberLayer;
    this.ringGeo = new THREE.RingGeometry(0.72, 1.0, 40);
    this.beamGeo = new THREE.BoxGeometry(1, 1, 1);
    this.flashTex = makeRadialTexture();

    for (let i = 0; i < 26; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(this.ringGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      mesh.renderOrder = 7;
      scene.add(mesh);
      this.rings.push({ mesh, life: 0, maxLife: 1, mat, from: 0, to: 1 });
    }

    for (let i = 0; i < 34; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.beamGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 7;
      scene.add(mesh);
      this.beams.push({ mesh, life: 0, maxLife: 1, mat, width: 1 });
    }

    for (let i = 0; i < 22; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.flashTex,
        color: 0xffffff,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      sp.visible = false;
      sp.renderOrder = 9;
      scene.add(sp);
      this.flashes.push({ sprite: sp, life: 0, maxLife: 1, mat, scale: 1 });
    }

    for (let i = 0; i < 34; i++) {
      const el = document.createElement('div');
      el.className = 'dmgnum';
      el.style.display = 'none';
      numberLayer.appendChild(el);
      this.numbers.push({ el, pos: new THREE.Vector3(), life: 0, maxLife: 1, active: false, vy: 0, offsetX: 0 });
    }
  }

  setQuality(q: 'low' | 'medium' | 'high') {
    this.quality = q === 'low' ? 0.4 : q === 'medium' ? 0.75 : 1;
    this.sparks.points.visible = true;
  }

  clear() {
    this.sparks.clear();
    this.smoke.clear();
    for (const b of this.beams) {
      b.life = 0;
      b.mesh.visible = false;
    }
    for (const r of this.rings) {
      r.life = 0;
      r.mesh.visible = false;
    }
    for (const f of this.flashes) {
      f.life = 0;
      f.sprite.visible = false;
    }
    for (const n of this.numbers) {
      n.active = false;
      n.el.style.display = 'none';
    }
  }

  // ------------------------------------------------------------- effects
  muzzle(pos: THREE.Vector3, color: number, scale = 1) {
    const n = Math.round(4 * this.quality) + 1;
    for (let i = 0; i < n; i++) {
      this.sparks.spawn(
        pos,
        new THREE.Vector3((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6),
        color,
        0.55 * scale,
        0.05,
        0.10 + Math.random() * 0.08,
        0,
        0.85
      );
    }
    this.flash(pos, color, 1.6 * scale, 0.09);
  }

  hit(pos: THREE.Vector3, color: number, strength = 1) {
    const n = Math.round((5 + strength * 4) * this.quality);
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3(
        (Math.random() - 0.5) * 9 * strength,
        Math.random() * 7 * strength,
        (Math.random() - 0.5) * 9 * strength
      );
      this.sparks.spawn(pos, v, color, 0.32 * strength, 0.02, 0.18 + Math.random() * 0.2, 9, 0.9);
    }
  }

  ice(pos: THREE.Vector3, strength = 1) {
    const n = Math.round(6 * this.quality * strength);
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3(
        (Math.random() - 0.5) * 5,
        Math.random() * 4 + 1,
        (Math.random() - 0.5) * 5
      );
      this.sparks.spawn(pos, v, 0xbff2ff, 0.3 * strength, 0.02, 0.4 + Math.random() * 0.3, 3.5, 0.94);
    }
    this.smoke.spawn(pos, new THREE.Vector3(0, 0.8, 0), 0xd8f4ff, 1.1 * strength, 2.0 * strength, 0.55, -0.4, 0.9);
  }

  splash(pos: THREE.Vector3, strength = 1) {
    const n = Math.round(4 * this.quality * strength) + 1;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = new THREE.Vector3(Math.cos(a) * (1 + Math.random() * 2), 2 + Math.random() * 3, Math.sin(a) * (1 + Math.random() * 2));
      this.sparks.spawn(pos, v, 0xd8f8ff, 0.28 * strength, 0.02, 0.3 + Math.random() * 0.2, 8, 0.94);
    }
    this.smoke.spawn(pos, new THREE.Vector3(0, 0.5, 0), 0xe8fbff, 0.5 * strength, 1.1 * strength, 0.4, -0.3, 0.92);
  }

  explosion(pos: THREE.Vector3, radius: number, color = 0xff8a3c, big = false) {
    const q = this.quality;
    // fireball core
    this.flash(pos, 0xffd9a0, radius * (big ? 3.4 : 2.4), big ? 0.34 : 0.22);
    this.flash(pos, color, radius * (big ? 4.2 : 3.0), big ? 0.42 : 0.28);
    const n = Math.round((big ? 34 : 20) * q);
    for (let i = 0; i < n; i++) {
      const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.9, Math.random() - 0.5).normalize();
      const sp = (3 + Math.random() * 7) * (big ? 1.5 : 1);
      this.sparks.spawn(
        pos,
        dir.multiplyScalar(sp),
        i % 3 === 0 ? 0xfff0b0 : color,
        0.9 * (big ? 1.6 : 1),
        0.05,
        0.3 + Math.random() * 0.4,
        5,
        0.9
      );
    }
    const sn = Math.round((big ? 14 : 8) * q);
    for (let i = 0; i < sn; i++) {
      const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.7 + 0.2, Math.random() - 0.5);
      this.smoke.spawn(
        pos.clone().add(dir.clone().multiplyScalar(radius * 0.4)),
        dir.multiplyScalar(1.6),
        0x6b5a4a,
        radius * 0.7,
        radius * 1.8,
        0.7 + Math.random() * 0.5,
        -0.6,
        0.94
      );
    }
    this.ring(pos.clone().setY(pos.y + 0.25), radius * 0.5, radius * (big ? 2.6 : 1.9), color, big ? 0.45 : 0.32);
    if (big) this.ring(pos.clone().setY(pos.y + 0.3), radius * 0.3, radius * 3.6, 0xfff2c0, 0.55);
    // sand/dust ring
    for (let i = 0; i < Math.round(10 * q); i++) {
      const a = (i / 10) * Math.PI * 2;
      this.smoke.spawn(
        new THREE.Vector3(pos.x + Math.cos(a) * 0.8, pos.y + 0.2, pos.z + Math.sin(a) * 0.8),
        new THREE.Vector3(Math.cos(a) * 5, 0.9, Math.sin(a) * 5),
        0xd9c08a,
        0.7,
        1.5,
        0.5,
        1.2,
        0.92
      );
    }
  }

  beam(from: THREE.Vector3, to: THREE.Vector3, color: number, width: number, life: number, glow = true) {
    const b = this.beams.find((x) => x.life <= 0);
    if (!b) return;
    const dir = to.clone().sub(from);
    const len = dir.length();
    if (len < 0.001) return;
    b.mesh.position.copy(from).addScaledVector(dir, 0.5);
    b.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.clone().normalize());
    b.mesh.scale.set(width, width, len);
    b.mat.color.setHex(color);
    b.mat.opacity = glow ? 1 : 0.7;
    b.mesh.visible = true;
    b.life = life;
    b.maxLife = life;
    b.width = width;
  }

  tracer(from: THREE.Vector3, to: THREE.Vector3, color: number, width = 0.12, life = 0.07) {
    this.beam(from, to, color, width, life);
  }

  ring(pos: THREE.Vector3, from: number, to: number, color: number, life: number) {
    const r = this.rings.find((x) => x.life <= 0);
    if (!r) return;
    r.mesh.position.copy(pos);
    r.mesh.visible = true;
    r.mat.color.setHex(color);
    r.mat.opacity = 0.9;
    r.from = from;
    r.to = to;
    r.life = life;
    r.maxLife = life;
    const s = from;
    r.mesh.scale.set(s, s, s);
  }

  flash(pos: THREE.Vector3, color: number, scale: number, life: number) {
    const f = this.flashes.find((x) => x.life <= 0);
    if (!f) return;
    f.sprite.position.copy(pos);
    f.sprite.visible = true;
    f.mat.color.setHex(color);
    f.mat.opacity = 1;
    f.scale = scale;
    f.sprite.scale.set(scale, scale, 1);
    f.life = life;
    f.maxLife = life;
  }

  /** Rising column of light for boss entrance / big skill. */
  pillar(pos: THREE.Vector3, color: number, height = 14) {
    this.beam(pos.clone().setY(pos.y), pos.clone().setY(pos.y + height), color, 2.4, 0.5);
    this.ring(pos, 1, 7, color, 0.6);
    for (let i = 0; i < Math.round(26 * this.quality); i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * 2.4;
      this.sparks.spawn(
        new THREE.Vector3(pos.x + Math.cos(a) * r, pos.y + Math.random() * 1.5, pos.z + Math.sin(a) * r),
        new THREE.Vector3(Math.cos(a) * 1.2, 6 + Math.random() * 6, Math.sin(a) * 1.2),
        color,
        0.5,
        0.05,
        0.6 + Math.random() * 0.5,
        -1,
        0.96
      );
    }
  }

  damageNumber(pos: THREE.Vector3, amount: number, kind: 'normal' | 'crit' | 'shatter' | 'heal' | 'shield' = 'normal') {
    if (this.numberBudget > 16) return;
    const n = this.numbers.find((x) => !x.active);
    if (!n) return;
    n.active = true;
    n.pos.copy(pos);
    n.life = 0.85;
    n.maxLife = 0.85;
    n.vy = 5.2;
    n.offsetX = (Math.random() - 0.5) * 22;
    n.el.style.display = 'block';
    n.el.className = 'dmgnum ' + kind;
    n.el.textContent =
      kind === 'heal' ? '+' + Math.round(amount) : kind === 'shield' ? Math.round(amount) + '⛊' : String(Math.round(amount));
    this.numberBudget++;
  }

  update(dt: number, camera: THREE.Camera, width: number, height: number) {
    this.sparks.update(dt);
    this.smoke.update(dt);

    for (const b of this.beams) {
      if (b.life <= 0) continue;
      b.life -= dt;
      const t = Math.max(0, b.life / b.maxLife);
      b.mat.opacity = t;
      b.mesh.scale.x = b.width * (0.4 + t * 0.8);
      b.mesh.scale.y = b.width * (0.4 + t * 0.8);
      if (b.life <= 0) b.mesh.visible = false;
    }
    for (const r of this.rings) {
      if (r.life <= 0) continue;
      r.life -= dt;
      const t = 1 - Math.max(0, r.life / r.maxLife);
      const s = r.from + (r.to - r.from) * t;
      r.mesh.scale.set(s, s, s);
      r.mat.opacity = (1 - t) * 0.85;
      if (r.life <= 0) r.mesh.visible = false;
    }
    for (const f of this.flashes) {
      if (f.life <= 0) continue;
      f.life -= dt;
      const t = 1 - Math.max(0, f.life / f.maxLife);
      const s = f.scale * (0.6 + t * 0.7);
      f.sprite.scale.set(s, s, 1);
      f.mat.opacity = (1 - t) * (1 - t);
      if (f.life <= 0) f.sprite.visible = false;
    }

    // damage numbers projection
    const v = new THREE.Vector3();
    for (const n of this.numbers) {
      if (!n.active) continue;
      n.life -= dt;
      if (n.life <= 0) {
        n.active = false;
        n.el.style.display = 'none';
        this.numberBudget = Math.max(0, this.numberBudget - 1);
        continue;
      }
      const t = 1 - n.life / n.maxLife;
      n.pos.y += n.vy * dt;
      n.vy -= 9 * dt;
      v.copy(n.pos).project(camera);
      const x = (v.x * 0.5 + 0.5) * width + n.offsetX;
      const y = (-v.y * 0.5 + 0.5) * height;
      const scale = 1 - Math.max(0, t - 0.55) * 1.4;
      n.el.style.transform = `translate(-50%,-50%) translate(${x.toFixed(1)}px,${y.toFixed(1)}px) scale(${scale.toFixed(2)})`;
      n.el.style.opacity = String(Math.min(1, (1 - t) * 2.2));
    }
  }
}

function makeRadialTexture(): THREE.Texture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.7, 'rgba(255,255,255,0.12)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
