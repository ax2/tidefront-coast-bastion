import * as THREE from 'three';

/**
 * Billboarded health bars for all enemies, drawn with two instanced meshes
 * (background + fill) plus one for shields. 3 draw calls total.
 */
export class HealthBars {
  private bg: THREE.InstancedMesh;
  private fill: THREE.InstancedMesh;
  private shield: THREE.InstancedMesh;
  private capacity = 160;
  private mat = new THREE.Matrix4();
  private quat = new THREE.Quaternion();
  private pos = new THREE.Vector3();
  private scale = new THREE.Vector3();
  private color = new THREE.Color();

  constructor(scene: THREE.Scene) {
    const geo = new THREE.PlaneGeometry(1, 1);
    const bgMat = new THREE.MeshBasicMaterial({
      color: 0x0a1218,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      depthTest: false,
    });
    this.bg = new THREE.InstancedMesh(geo, bgMat, this.capacity);
    this.bg.frustumCulled = false;
    this.bg.renderOrder = 20;
    this.bg.count = 0;

    const fillMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      depthTest: false,
      vertexColors: false,
    });
    this.fill = new THREE.InstancedMesh(geo, fillMat, this.capacity);
    this.fill.frustumCulled = false;
    this.fill.renderOrder = 21;
    this.fill.count = 0;
    this.fill.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.capacity * 3), 3);

    const shieldMat = new THREE.MeshBasicMaterial({
      color: 0x66d9ff,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      depthTest: false,
    });
    this.shield = new THREE.InstancedMesh(geo, shieldMat, this.capacity);
    this.shield.frustumCulled = false;
    this.shield.renderOrder = 22;
    this.shield.count = 0;

    scene.add(this.bg, this.fill, this.shield);
  }

  reset() {
    this.bg.count = 0;
    this.fill.count = 0;
    this.shield.count = 0;
  }

  update(
    enemies: { pos: THREE.Vector3; hp: number; maxHp: number; shield: number; maxShield: number; radius: number; def: { boss?: boolean; elite?: boolean } }[],
    camera: THREE.Camera,
    waterLevel: number
  ) {
    this.quat.copy(camera.quaternion);
    let n = 0;
    let ns = 0;
    for (const e of enemies) {
      if (n >= this.capacity) break;
      const show = e.def.boss || e.hp < e.maxHp - 0.01 || e.shield > 0;
      if (!show) continue;
      const isBoss = !!e.def.boss;
      const w = isBoss ? 5.2 : e.def.elite ? 2.4 : 1.7;
      const h = isBoss ? 0.30 : 0.13;
      const y = Math.max(e.pos.y + e.radius * 2.1 + (isBoss ? 2.2 : 1.05), waterLevel + 1.2);
      this.pos.set(e.pos.x, y, e.pos.z);

      // background
      this.scale.set(w * 1.08, h * 1.9, 1);
      this.mat.compose(this.pos, this.quat, this.scale);
      this.bg.setMatrixAt(n, this.mat);

      // fill (anchored left)
      const frac = Math.max(0, Math.min(1, e.hp / e.maxHp));
      const fw = w * frac;
      const offset = new THREE.Vector3((-w * 0.5 + fw * 0.5), 0, 0).applyQuaternion(this.quat);
      this.pos.set(e.pos.x + offset.x, y + offset.y, e.pos.z + offset.z);
      this.scale.set(Math.max(0.0001, fw), h, 1);
      this.mat.compose(this.pos, this.quat, this.scale);
      this.fill.setMatrixAt(n, this.mat);
      if (isBoss) this.color.setHex(0xff6b4a);
      else if (e.def.elite) this.color.setHex(0xffb347);
      else this.color.setHex(0x6bff9d);
      this.fill.setColorAt(n, this.color);

      n++;

      // shield bar
      if (e.shield > 0 && e.maxShield > 0) {
        const sf = Math.max(0, Math.min(1, e.shield / e.maxShield));
        const sw = w * sf;
        const so = new THREE.Vector3(-w * 0.5 + sw * 0.5, h * 1.55, 0).applyQuaternion(this.quat);
        this.pos.set(e.pos.x + so.x, y + so.y, e.pos.z + so.z);
        this.scale.set(Math.max(0.0001, sw), h * 0.7, 1);
        this.mat.compose(this.pos, this.quat, this.scale);
        this.shield.setMatrixAt(ns, this.mat);
        ns++;
      }
    }
    this.bg.count = n;
    this.fill.count = n;
    this.shield.count = ns;
    this.bg.instanceMatrix.needsUpdate = true;
    this.fill.instanceMatrix.needsUpdate = true;
    this.shield.instanceMatrix.needsUpdate = true;
    if (this.fill.instanceColor) this.fill.instanceColor.needsUpdate = true;
  }
}
