// Flight model: 60 Hz fixed step. Lift and drag from speed and angle of attack,
// thrust, wind, stall, gear/flap drag, ground roll, fuel burn, landing judgement.
// Orientation is yaw/pitch/roll (degrees); forward comes from that Euler set.

/* THREE is the global from the classic lib/three.min.js script tag. */
import { AIRPORTS, PLANES, SCORE, WORLD } from './config.js';
import { angDiff, clamp, deg2rad, lerp, rad2deg } from './random.js';
import { heightAt, runwayAt } from './terrain.js';

const G = 9.81;
const KT = 1.94384; // m/s -> knots

export function effectivePlane(book) {
  const base = PLANES[book.plane];
  const up = book.upgrades;
  return {
    ...base,
    thrust: base.thrust * (1 + 0.08 * up.engine),
    fuel: base.fuel * (1 + 0.15 * up.tank),
    hull: base.hull * (1 + 0.20 * up.hull),
    stall: base.stall,
  };
}

export class Flight {
  constructor(planeDef) {
    this.plane = planeDef;
    this.reset(new THREE.Vector3(0, 30, 0), 0);
  }

  reset(pos, headingDeg) {
    this.pos = pos.clone();
    this.heading = headingDeg; this.pitch = 0; this.roll = 0;
    this.speed = 0;           // airspeed along forward, m/s
    this.vspeed = 0;          // vertical speed, m/s
    this.throttle = 0;
    this.fuel = this.plane.fuel;
    this.fuelMax = this.plane.fuel;
    this.hull = this.plane.hull;
    this.hullMax = this.plane.hull;
    this.gearDown = true;
    this.flaps = 0;           // 0..1
    this.brake = false;
    this.onGround = true;
    this.stalled = false;
    this.engineOut = false;
    this.groundSpeed = 0;
    this.wind = { x: 0, z: 0 };
    this.touchdowns = 0;      // counts landings this flight (landing score is charged once)
    this.lastSink = 0;
    this.aoa = 0;
  }

  forward() {
    const h = deg2rad(this.heading), p = deg2rad(this.pitch), r = deg2rad(this.roll);
    // YXZ euler: yaw, then pitch, then roll. Heading is clockwise from north
    // (-z): east is 90, so forward = (sin h, sin p, -cos h) * cos p.
    const ch = Math.cos(h), sh = Math.sin(h), cp = Math.cos(p), sp = Math.sin(p);
    return {
      x: sh * cp,
      y: sp,
      z: -ch * cp,
      // right vector (starboard when facing along forward)
      rx: ch, rz: sh,
    };
  }

  terrainBelow() { return heightAt(this.pos.x, this.pos.z); }

  // One fixed step. ctrl: { pitch, roll, rudder } each -1..1, throttleDelta per second.
  step(dt, ctrl, weather, time) {
    const p = this.plane;
    const w = weather;
    // Wind: base direction slowly veers + gusts from a sine hash of time.
    const gust = 1 + w.gust * 0.12 * Math.sin(time * 0.9) * Math.sin(time * 0.37 + 1.7);
    const wSpeed = w.wind * gust;
    const wDir = deg2rad(40 + 18 * Math.sin(time * 0.05));
    const windX = Math.sin(wDir) * wSpeed, windZ = Math.cos(wDir) * wSpeed;
    this.wind = { x: windX, z: windZ };

    // Throttle.
    this.throttle = clamp(this.throttle + ctrl.throttleDelta * dt, 0, 1);

    // Fuel burn: ~0.055 L/s at full throttle, scaled by plane size; empty => engine out.
    if (!this.engineOut) {
      const burn = 0.02 + this.throttle * 0.05 * (p.thrust / 3600);
      this.fuel = Math.max(0, this.fuel - burn * dt);
      if (this.fuel <= 0) this.engineOut = true;
    }

    // Attitude control: sticks steer target pitch/roll; the plane eases toward them.
    // Auto-trim on liftoff: when leaving the ground the pitch target recentres, so the
    // nose does not snap up the instant the wheels unload.
    const targetRoll = ctrl.roll * 52;
    let targetPitch = ctrl.pitch * 16;
    if (this.onGround) targetPitch = Math.max(0, targetPitch);
    const rate = this.onGround ? 2.2 : 3.2;
    this.roll = lerp(this.roll, targetRoll, Math.min(1, rate * dt * 2.2));
    this.pitch = lerp(this.pitch, targetPitch, Math.min(1, rate * dt * 1.6));
    // Coordinated turn: banking right turns right (roll in degrees -> tan);
    // rudder is a gentle yaw aid, ~20 deg/s at full deflection.
    const turnRate = this.onGround ? 0 : Math.tan(deg2rad(this.roll)) * G / Math.max(18, this.speed) * 0.9 + ctrl.rudder * 0.35;
    this.heading = (this.heading + rad2deg(turnRate) * dt + 360) % 360;

    // Aerodynamics.
    const fwd = this.forward();
    const stallSpeed = p.stall * (1 - 0.22 * this.flaps);
    this.stalled = !this.onGround && this.speed < stallSpeed;
    if (this.stalled) {
      // Nose drops, sink grows, controls go mushy.
      this.pitch = lerp(this.pitch, -9, Math.min(1, 1.4 * dt));
      this.roll = lerp(this.roll, this.roll * 0.6, Math.min(1, 1.2 * dt));
    }
    const liftFactor = this.stalled ? 0.45 : 1;
    // Thrust vs drag: drag ~ v^2 plus gear/flap parasite drag.
    const mass = 620; // kg, light trainer class
    const thrust = this.engineOut ? 0 : this.throttle * p.thrust;
    const dragK = 0.012 + (this.gearDown ? 0.006 : 0) + this.flaps * 0.01;
    const drag = dragK * this.speed * this.speed + 26;
    const accel = (thrust - drag) / mass - G * Math.sin(deg2rad(this.pitch)) * 0.55;
    this.speed = Math.max(0, this.speed + accel * dt);
    if (this.speed > p.maxSpeed) this.speed = p.maxSpeed;

    // Vertical speed from pitch and lift; stall sinks, ground effect softens the last metres.
    const groundH = this.terrainBelow();
    const agl = this.pos.y - groundH;
    let vs = this.speed * Math.sin(deg2rad(this.pitch)) * liftFactor;
    if (this.stalled) vs -= 6;
    if (this.onGround) vs = 0;
    if (!this.onGround && agl < 8) vs *= 1 - 0.25 * (1 - agl / 8); // ground effect
    // Turbulence jolts the vertical speed a little.
    vs += w.turb * 0.5 * Math.sin(time * 7.3) * Math.sin(time * 3.1 + 2);
    this.vspeed = vs;
    this.aoa = this.pitch - rad2deg(Math.asin(clamp(vs / Math.max(1, this.speed), -1, 1)));

    // Integrate: air velocity along forward + wind drift (no wind drift on the
    // ground — the wheels hold her, she does not slide with the breeze).
    const wx = this.onGround ? 0 : windX;
    const wz = this.onGround ? 0 : windZ;
    const vx = fwd.x * this.speed + wx;
    const vy = vs;
    const vz = fwd.z * this.speed + wz;
    this.pos.x += vx * dt;
    this.pos.y += vy * dt;
    this.pos.z += vz * dt;
    this.groundSpeed = Math.hypot(vx, vz);

    // World edge: turn back gently instead of falling off the map.
    const r = Math.hypot(this.pos.x, this.pos.z);
    if (r > WORLD.half - 200) {
      const toCentre = (Math.atan2(-this.pos.x, this.pos.z) * 180) / Math.PI;
      this.heading = (this.heading + angDiff(toCentre, this.heading) * 0.5 * dt * 2 + 360) % 360;
    }

    // Ground contact (0.3 m tolerance: the terrain under a rolling plane is never
    // perfectly flat, so a hair above ground level still counts as on the ground).
    const gearH = 1.55;
    const groundY = groundH + gearH;
    if (this.pos.y <= groundY + 0.3) {
      const sink = -this.vspeed;
      const wasAirborne = !this.onGround;
      this.pos.y = groundY;
      if (wasAirborne) this._touchdown(sink);
      this.onGround = true;
      // Rolling: keep the speed, lose a little to friction, brake harder.
      this.speed = Math.max(0, this.speed - (this.brake ? 9 : 1.2) * dt - 0.4 * dt);
      this.pitch = lerp(this.pitch, 0, Math.min(1, 4 * dt));
      this.roll = lerp(this.roll, 0, Math.min(1, 4 * dt));
      // Liftoff, from the roll itself: fast enough and pulling up.
      if (this.speed > p.vr && this.pitch > 2) {
        this.onGround = false;
        this.pos.y = groundY + 0.5;
        // Auto-trim: recentre pitch so liftoff does not snap the nose.
        this.pitch = 3;
      }
    }
    // Sea level: below 0.4 m over water is a ditching (handled by caller via crash check).
    return this;
  }

  _touchdown(sink) {
    this.touchdowns += 1;
    this.lastSink = sink;
  }

  // Called by main.js right after a touchdown step. Returns 'landed' | 'crash:<why>' | 'bounce'.
  // Landing score is only charged on the first touchdown of a flight (no double counting).
  judgeTouchdown() {
    const p = this.plane;
    const groundH = this.terrainBelow();
    const rw = runwayAt(this.pos.x, this.pos.z);
    const overWater = groundH < 1.0;
    if (overWater && !rw) return { kind: 'crash', why: 'Ditched in the sea' };
    if (!rw) {
      // Rough-field contact: at flying speed a hillside is a crash, not a landing;
      // only a slow, gentle arrival in a field counts as an off-runway landing.
      if (this.groundSpeed > 30 || this.lastSink > p.gearLimit * 2.2 || Math.abs(this.roll) > 30) {
        return { kind: 'crash', why: 'Crashed into terrain' };
      }
      if (this.lastSink > p.gearLimit) return { kind: 'bounce', why: 'Hard landing off-runway' };
      return { kind: 'landed', why: 'Off-runway landing', rough: true };
    }
    if (!this.gearDown) return { kind: 'crash', why: 'Belly landing — gear was up' };
    if (this.pitch < -6) return { kind: 'crash', why: 'Nose-first touchdown' };
    if (Math.abs(this.roll) > 25) return { kind: 'crash', why: 'Wingtip struck the runway' };
    if (this.lastSink > p.gearLimit * 2.2) return { kind: 'crash', why: 'Landing gear collapsed — too hard' };
    if (Math.abs(rw.along) > rw.ap.length / 2 - 20 && this.groundSpeed > 15) {
      return { kind: 'crash', why: 'Ran off the end of the runway' };
    }
    const quality = this.lastSink < 1 ? 'butter' : this.lastSink < 2 ? 'smooth' : 'firm';
    return { kind: 'landed', why: quality, sink: this.lastSink, centre: Math.abs(rw.across), rw };
  }

  landingScore(j) {
    if (!j || j.kind !== 'landed') return 0;
    let s = SCORE.landBase;
    if (j.why === 'butter') s += SCORE.butter;
    else if (j.why === 'smooth') s += SCORE.smooth;
    if (j.centre !== undefined && j.centre < 6) s += SCORE.centreline;
    if (j.rw && Math.abs(j.rw.along) < j.rw.ap.length / 2 - 150) s += SCORE.touchdownZone;
    return s;
  }

  damage(amount) {
    this.hull = Math.max(0, this.hull - amount);
    return this.hull <= 0;
  }
}
