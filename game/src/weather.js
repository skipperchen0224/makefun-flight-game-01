// Weather: applies a preset to the scene (sky, fog, sun, hemi) and owns the rain
// particle field. Night turns on runway-edge glow and the landing light.

/* THREE is the global from the classic lib/three.min.js script tag. */
import { WEATHER } from './config.js';

export class Weather {
  constructor(scene) {
    this.scene = scene;
    this.preset = WEATHER.noon;
    this.name = 'noon';
    this.sun = new THREE.DirectionalLight(0xfff2cc, 1.5);
    this.sun.position.set(300, 500, 200);
    scene.add(this.sun);
    this.hemi = new THREE.HemisphereLight(0xbfd8ff, 0x4a5a3a, 0.8);
    scene.add(this.hemi);
    scene.fog = new THREE.Fog(0xa8c8e0, 1200, 12000);
    // Rain: one Points cloud, recycled in a box around the camera.
    const count = 900;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      pos[i * 3] = (Math.random() - 0.5) * 240;
      pos[i * 3 + 1] = Math.random() * 120;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 240;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rain = new THREE.Points(geo, new THREE.PointsMaterial({
      color: 0xbcd2e8, size: 0.55, transparent: true, opacity: 0.55,
    }));
    this.rain.visible = false;
    this.rainCount = count;
    scene.add(this.rain);
  }

  apply(name) {
    const w = WEATHER[name] || WEATHER.noon;
    this.preset = w; this.name = name;
    this.scene.background = new THREE.Color(w.sky);
    this.scene.fog.color.setHex(w.fog);
    this.scene.fog.near = w.fogNear;
    this.scene.fog.far = w.fogFar;
    this.sun.color.setHex(w.sun);
    this.sun.intensity = w.sunI;
    this.hemi.intensity = w.hemi;
    // Low sun for dawn/sunset, high for noon, dim for storm/night.
    const el = name === 'dawn' ? 0.22 : name === 'sunset' ? 0.18 : name === 'night' ? 0.5 : 0.9;
    const az = name === 'sunset' ? 2.6 : name === 'dawn' ? 1.2 : 0.8;
    this.sun.position.set(Math.cos(az) * 600, el * 700 + 60, Math.sin(az) * 600);
    this.rain.visible = w.rain > 0;
    return w;
  }

  update(dt, cameraPos) {
    if (!this.rain.visible) return;
    const pos = this.rain.geometry.attributes.position;
    for (let i = 0; i < this.rainCount; i += 1) {
      let y = pos.getY(i) - 55 * dt;
      if (y < 0) y = 120;
      pos.setY(i, y);
    }
    pos.needsUpdate = true;
    this.rain.position.set(cameraPos.x, 0, cameraPos.z);
  }
}
