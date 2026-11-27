// Missions: objectives, rings, beacons, fuel drums, scoring and stars.
// Ring layouts are built from the airports and the terrain so every ring sits
// in clear air above the ground (rings never hide inside a hill).

/* THREE is the global from the classic lib/three.min.js script tag. */
import { AIRPORTS, EMBER_PEAK, MISSIONS, SCORE } from './config.js';
import { clamp, makeRng } from './random.js';
import { heightAt } from './terrain.js';

const RING_R = 26;

function ringMesh(colour) {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(RING_R, 1.6, 10, 40),
    new THREE.MeshBasicMaterial({ color: colour }),
  );
  const hub = new THREE.Mesh(
    new THREE.SphereGeometry(3.2, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xffffff }),
  );
  const glow = new THREE.PointLight(colour, 1.2, 120, 1.8);
  g.add(ring); g.add(hub); g.add(glow);
  g.userData = { ring, hub, glow };
  return g;
}

function airPoint(x, z, minAgl, rng) {
  const h = heightAt(x, z);
  return new THREE.Vector3(x, h + minAgl + rng() * 40, z);
}

// A chain of rings from A to B, arcing over the terrain. When from == to the
// mission is a circuit: a wide loop around the home airport so the rings are
// far enough apart (600 m+) for the plane to turn between them.
function chainRings(from, to, count, rng, low) {
  if (from === to) {
    const pts = [];
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2 + rng() * 0.2;
      const x = from.x + Math.cos(a) * (2200 + rng() * 300);
      const z = from.z + Math.sin(a) * (2200 + rng() * 300);
      pts.push(airPoint(x, z, 120, rng));
    }
    return pts;
  }
  const pts = [];
  for (let i = 0; i < count; i += 1) {
    const t = (i + 1) / (count + 1);
    const x = from.x + (to.x - from.x) * t + (rng() - 0.5) * 500;
    const z = from.z + (to.z - from.z) * t + (rng() - 0.5) * 500;
    pts.push(airPoint(x, z, low ? 45 : 90, rng));
  }
  return pts;
}

export function missionRings(mission, rng) {
  const from = AIRPORTS[mission.from];
  const to = mission.to ? AIRPORTS[mission.to] : AIRPORTS.gull;
  if (mission.id === 'ember-run') {
    // Low rings hugging the slopes around Ember Peak.
    const pts = [];
    for (let i = 0; i < mission.rings; i += 1) {
      const a = (i / mission.rings) * Math.PI * 2;
      const x = EMBER_PEAK.x + Math.cos(a) * (1500 + rng() * 300);
      const z = EMBER_PEAK.z + Math.sin(a) * (1500 + rng() * 300);
      pts.push(airPoint(x, z, 120, rng));
    }
    return pts;
  }
  if (mission.id === 'night-mail') {
    return chainRings(AIRPORTS.harbor, AIRPORTS.pine, mission.rings, rng, false);
  }
  if (mission.id === 'storm-courier') {
    return chainRings(AIRPORTS.gull, AIRPORTS.pine, mission.rings, rng, false);
  }
  return chainRings(from, to, mission.rings, rng, false);
}

export class MissionRunner {
  constructor(scene, mission, rngSeed = 1234) {
    this.scene = scene;
    this.mission = mission;
    this.rng = makeRng(rngSeed + mission.id.length * 7919);
    this.group = new THREE.Group();
    scene.add(this.group);
    this.rings = [];
    this.ringMeshes = [];
    this.beacons = [];
    this.drums = [];
    this.nextRing = 0;
    this.ringsHit = 0;
    this.missed = 0;
    this.score = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.comboBest = 1;
    this.beaconsLit = 0;
    this.drumsGot = 0;
    this.timeLeft = mission.kind === 'sprint' ? 75 : mission.par || 0;
    this.elapsed = 0;
    this.finished = false;
    this.result = null;
    this._build();
  }

  _build() {
    const m = this.mission;
    if (m.kind !== 'haul') {
      const pts = m.kind === 'endless' || m.kind === 'sprint'
        ? [this._nextEndlessPoint(null)]
        : missionRings(m, this.rng);
      for (const p of pts) this._addRing(p);
    }
    if (m.kind === 'haul') {
      const spots = [
        [900, -1500], [-700, 900], [1500, 1800],
      ];
      for (const [x, z] of spots) {
        const p = airPoint(x, z, 70, this.rng);
        const mesh = new THREE.Mesh(
          new THREE.CylinderGeometry(4, 4, 26, 10),
          new THREE.MeshBasicMaterial({ color: 0xffd75e, transparent: true, opacity: 0.55 }),
        );
        mesh.position.copy(p);
        const light = new THREE.PointLight(0xffd75e, 1.5, 200, 1.6);
        light.position.copy(p);
        this.group.add(mesh); this.group.add(light);
        this.beacons.push({ pos: p, mesh, lit: false });
      }
      for (let i = 0; i < 4; i += 1) {
        const x = (this.rng() - 0.5) * 4200, z = (this.rng() - 0.5) * 4200;
        const p = airPoint(x, z, 60, this.rng);
        const drum = new THREE.Mesh(
          new THREE.CylinderGeometry(6, 6, 6, 12),
          new THREE.MeshLambertMaterial({ color: 0x37c978, emissive: 0x1a5c34 }),
        );
        drum.position.copy(p);
        this.group.add(drum);
        this.drums.push({ pos: p, mesh: drum, got: false });
      }
    }
  }

  _nextEndlessPoint(prev) {
    const x = (this.rng() - 0.5) * 5600;
    const z = (this.rng() - 0.5) * 5600;
    return airPoint(x, z, 100, this.rng);
  }

  _addRing(p) {
    const mesh = ringMesh(this.nextRing === 0 ? 0xffd75e : 0x37c978);
    mesh.position.copy(p);
    // Face the ring toward the plane's likely approach: keep it vertical, yaw random-ish.
    mesh.rotation.y = this.rng() * Math.PI;
    this.group.add(mesh);
    this.rings.push({ pos: p.clone(), mesh, passed: false });
    this.ringMeshes.push(mesh);
  }

  currentTarget() {
    if (this.mission.kind === 'haul') {
      const b = this.beacons.find((b2) => !b2.lit);
      return b ? b.pos : null;
    }
    const r = this.rings[this.nextRing];
    return r ? r.pos : null;
  }

  objectiveText() {
    const m = this.mission;
    if (m.kind === 'rings' || m.kind === 'endless' || m.kind === 'sprint') {
      return `RINGS ${this.ringsHit}/${m.kind === 'sprint' || m.kind === 'endless' ? '∞' : m.rings}`;
    }
    if (m.kind === 'haul') return `BEACONS ${this.beaconsLit}/3 · DRUMS ${this.drumsGot}/4`;
    return '';
  }

  // Called every physics step. Returns events for the main loop to announce.
  update(dt, flight, onEvent) {
    if (this.finished) return;
    this.elapsed += dt;
    if (this.mission.kind === 'sprint') {
      this.timeLeft -= dt;
      if (this.timeLeft <= 0) this._finish('time', onEvent);
    } else if (this.mission.par > 0) {
      this.timeLeft = Math.max(0, this.mission.par - this.elapsed);
    }
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 1;
    }
    // Ring pass: plane within the torus plane and inside the ring radius.
    const r = this.rings[this.nextRing];
    if (r && !r.passed) {
      const d = flight.pos.distanceTo(r.pos);
      if (d < 200) r.approached = true;
      if (d < RING_R) {
        r.passed = true;
        this.ringsHit += 1;
        const bull = d < 9;
        const gained = Math.round((SCORE.ring + (bull ? SCORE.bullseye : 0)) * this.combo);
        this.score += gained;
        // Combo: next ring within the window raises the multiplier.
        if (this.comboTimer > 0) this.combo = Math.min(SCORE.comboMax, this.combo + SCORE.comboStep);
        this.comboTimer = SCORE.comboWindow;
        this.comboBest = Math.max(this.comboBest, this.combo);
        r.mesh.visible = false;
        this.nextRing += 1;
        onEvent({ type: bull ? 'bullseye' : 'ring', gained, combo: this.combo });
        if (this.mission.kind === 'sprint') {
          this.timeLeft += 6;
          this._addRing(this._nextEndlessPoint(r.pos));
        } else if (this.mission.kind === 'endless') {
          this._addRing(this._nextEndlessPoint(r.pos));
        } else if (this.nextRing >= this.rings.length && this.mission.kind === 'rings') {
          onEvent({ type: 'allrings' });
        }
      }
    }
    // Missed ring: got close, then flew 250 m away from it.
    if (r && !r.passed && r.approached && flight.pos.distanceTo(r.pos) > 250) {
      r.passed = true;
      this.missed += 1;
      this.score = Math.max(0, this.score + SCORE.missRing);
      this.combo = 1; this.comboTimer = 0;
      r.mesh.visible = false;
      this.nextRing += 1;
      onEvent({ type: 'miss' });
    }
    // Beacons: fly through the light column.
    for (const b of this.beacons) {
      if (b.lit) continue;
      if (Math.hypot(flight.pos.x - b.pos.x, flight.pos.z - b.pos.z) < 30 && Math.abs(flight.pos.y - b.pos.y) < 40) {
        b.lit = true;
        this.beaconsLit += 1;
        this.score += SCORE.beacon;
        b.mesh.material.color.setHex(0x37c978);
        onEvent({ type: 'beacon', gained: SCORE.beacon });
      }
    }
    // Drums: collect, +fuel.
    for (const d of this.drums) {
      if (d.got) continue;
      if (flight.pos.distanceTo(d.pos) < 24) {
        d.got = true;
        this.drumsGot += 1;
        this.score += SCORE.drum;
        flight.fuel = Math.min(flight.fuelMax, flight.fuel + 28);
        d.mesh.visible = false;
        onEvent({ type: 'drum', gained: SCORE.drum });
      }
    }
    // Pulse the next ring so it reads from far away.
    const cur = this.rings[this.nextRing];
    if (cur) {
      const s = 1 + 0.08 * Math.sin(this.elapsed * 5);
      cur.mesh.scale.setScalar(s);
    }
  }

  // Called when the plane lands and stops (or the player lands anywhere in endless).
  land(landingScore, flight) {
    if (this.finished) return this.result;
    const m = this.mission;
    let bonus = landingScore;
    if (m.par > 0 && this.elapsed < m.par) bonus += Math.round((m.par - this.elapsed) * SCORE.timePerSec);
    bonus += Math.round(flight.fuel * SCORE.fuelPerLitre);
    bonus -= Math.round((flight.hullMax - flight.hull) * SCORE.hullPerPoint);
    this.score += bonus;
    this._finish('landed', null, { landingBonus: bonus, landingScore });
    return this.result;
  }

  crash(why) {
    if (this.finished) return this.result;
    this._finish('crash', null, { why });
    return this.result;
  }

  _finish(how, onEvent, extra = {}) {
    this.finished = true;
    const m = this.mission;
    let stars = 0;
    if (how === 'landed') {
      stars = this.score >= m.threeStar ? 3 : this.score >= m.twoStar ? 2 : 1;
    }
    this.result = {
      how, score: Math.max(0, Math.round(this.score)), stars,
      ringsHit: this.ringsHit, missed: this.missed, beacons: this.beaconsLit, drums: this.drumsGot,
      time: this.elapsed, fuelLeft: 0, comboBest: this.comboBest, ...extra,
    };
    if (onEvent) onEvent({ type: 'finish', result: this.result });
  }

  dispose() {
    this.scene.remove(this.group);
  }
}

export function missionById(id) {
  return MISSIONS.find((m) => m.id === id) || MISSIONS[0];
}
