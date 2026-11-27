// Autopilot: flies the plane for the screenshot scenes and for the automated
// playthrough test. PD steering: bank toward the target heading, pitch toward the
// target altitude, throttle toward the target speed. Landing follows the 3-degree
// glide slope, flares, then brakes.

import { AIRPORTS } from './config.js';
import { angDiff, clamp, deg2rad } from './random.js';
import { heightAt } from './terrain.js';

export class Autopilot {
  constructor() {
    this.mode = 'fly'; // 'takeoff' | 'fly' | 'land'
    this.target = null; // THREE.Vector3 or null
    this.runway = null; // airport or null
    this.phase = 0;
  }

  setTarget(v) { this.target = v; this.mode = 'fly'; }
  setTakeoff() { this.mode = 'takeoff'; this.phase = 0; }
  setLanding(ap) {
    if (this.mode !== 'land' || this.runway !== ap) this.phase = 0;
    this.runway = ap; this.mode = 'land';
  }

  // Returns { pitch, roll, rudder, throttle, gearDown, flaps, brake }.
  // pitch/roll/rudder are -1..1 stick values; throttle is 0..1 absolute.
  control(f, dt) {
    const out = { pitch: 0, roll: 0, rudder: 0, throttle: f.throttle, gearDown: f.gearDown, flaps: f.flaps, brake: false };
    const agl = f.pos.y - heightAt(f.pos.x, f.pos.z);

    if (this.mode === 'takeoff') {
      out.throttle = 1;
      out.gearDown = true;
      if (f.onGround) {
        out.pitch = f.speed > f.plane.vr * 0.9 ? 0.55 : 0;
        out.roll = 0;
      } else {
        out.pitch = 0.35;
        if (agl > 60) { this.mode = 'fly'; }
      }
      return out;
    }

    if (this.mode === 'land' && this.runway) {
      const ap = this.runway;
      const h = deg2rad(ap.heading);
      const dx = Math.sin(h), dz = -Math.cos(h);
      // Vector from threshold to plane, in runway frame.
      const relX = f.pos.x - ap.x, relZ = f.pos.z - ap.z;
      const along = relX * dx + relZ * dz; // +ve past threshold along heading
      const across = relX * -dz + relZ * dx;
      const distToThreshold = -(along + ap.length / 2); // +ve while approaching the threshold
      out.gearDown = true;
      out.flaps = 1;
      if (this.phase === 0) {
        // Phase 0: get onto the extended centreline, 1800 m out, on the 3-degree
        // slope (elev + 100 m), slow to 45, and arrive with the GROUND TRACK
        // aligned with the runway. No distance-only bypass: an unaligned
        // arrival orbits the approach point and comes back aligned instead of
        // entering the glide while still turning (that used to float the plane
        // past the runway and into the terrain beyond).
        const ax = ap.x - dx * (ap.length / 2 + 1800);
        const az = ap.z - dz * (ap.length / 2 + 1800);
        const d = Math.hypot(f.pos.x - ax, f.pos.z - az);
        this._steerTo(f, ax, ap.elev + 100, az, 40, out);
        // Bleed speed by climbing: drag alone takes ~2 min to shed 62 -> 45,
        // and a fast plane orbits at 530 m radius, wider than the gate.
        if (f.speed > 48) out.pitch = Math.max(out.pitch, 0.25);
        const aligned = Math.abs(angDiff(ap.heading, this._track(f))) < 25;
        if (d < 600 && aligned) this.phase = 1;
        return out;
      }
      // Phase 1: glide slope. Desired altitude = threshold elev + 3° * distance.
      // Pitch feedforward -0.19 holds a 3-degree descent at any speed
      // (stick -0.19 -> pitch -3 deg -> vs = -speed * sin 3 deg); altitude
      // error adds a gentle correction. No speed-bleed pitch-up: in a descent
      // the plane gains speed anyway, and pitching up only floats it past the
      // runway. Touchdown speed is not judged; being on the runway is.
      const desiredAlt = ap.elev + Math.max(0, distToThreshold) * Math.tan(deg2rad(3));
      const altErr = desiredAlt - f.pos.y;
      const desiredTrack = ap.heading + clamp(-across * 0.5, -20, 20);
      const desiredHdg = this._headingForTrack(f, desiredTrack);
      const hdgErr = angDiff(desiredHdg, f.heading);
      out.roll = clamp(hdgErr * 0.06, -0.5, 0.5);
      out.rudder = clamp(hdgErr * 0.02, -0.3, 0.3);
      if (agl > 10) {
        out.pitch = clamp(-0.19 + altErr * 0.01, -0.5, 0.3);
        out.throttle = this._speedHold(f, 40, dt);
      } else {
        // Flare: ease the sink to ~1 m/s and let her settle; nose barely up.
        out.pitch = clamp(-0.05 - (agl - 4) * 0.005, -0.2, 0.1);
        out.throttle = 0;
      }
      if (f.onGround) {
        out.pitch = 0; out.roll = 0;
        out.throttle = 0; out.brake = true;
      }
      return out;
    }

    // Fly-to-target mode.
    if (this.target) {
      const t = this.target;
      const dist = Math.hypot(t.x - f.pos.x, t.z - f.pos.z);
      this._steerTo(f, t.x, t.y, t.z, dist < 300 ? 42 : 62, out);
      if (f.onGround) { this.mode = 'takeoff'; return this.control(f, dt); }
      return out;
    }
    // No target: hold straight and level.
    out.pitch = clamp((120 - agl) * 0.005, -0.4, 0.4);
    out.throttle = this._speedHold(f, 55, dt);
    return out;
  }

  // Ground track (deg, clockwise from north) from airspeed + wind.
  _track(f) {
    const h = deg2rad(f.heading);
    const vx = f.speed * Math.sin(h) + f.wind.x;
    const vz = -f.speed * Math.cos(h) + f.wind.z;
    return (Math.atan2(vx, -vz) * 180) / Math.PI;
  }

  // Heading (deg) that makes the ground track equal the given track, crabbing
  // into the wind: sin(T - h) = (Wx cos T + Wz sin T) / V.
  _headingForTrack(f, trackDeg) {
    const t = deg2rad(trackDeg);
    const cross = (f.wind.x * Math.cos(t) + f.wind.z * Math.sin(t)) / Math.max(20, f.speed);
    return trackDeg - (Math.asin(clamp(cross, -0.9, 0.9)) * 180) / Math.PI;
  }

  _steerTo(f, tx, ty, tz, targetSpeed, out) {
    const dx = tx - f.pos.x, dz = tz - f.pos.z;
    // Steer the ground TRACK at the target, crabbing into the wind, so a
    // crosswind does not push the flight path off the ring or the centreline.
    const desiredTrack = (Math.atan2(dx, -dz) * 180) / Math.PI;
    const desiredHdg = this._headingForTrack(f, desiredTrack);
    const hdgErr = angDiff(desiredHdg, f.heading);
    // Slow down for big turns: at 62 m/s the turn radius (~740 m) bulges the
    // flight path far off the direct line — into a hillside around a peak.
    // At 45 m/s the radius is ~390 m and the plane stays on the ring line.
    if (Math.abs(hdgErr) > 45) targetSpeed = Math.min(targetSpeed, 45);
    // Terrain clearance: stay 70 m above the ground until close to the target,
    // where the target's own altitude (a ring, a runway) takes over. Look 300 m
    // ahead as well as straight down, so a rising slope is climbed early
    // instead of flown into — but only in transit (>800 m out) and never more
    // than 40 m above the target altitude, or the plane climbs over the ring
    // it is trying to fly through. Never drop below 25 m AGL in fly mode.
    const distToTarget = Math.hypot(dx, dz);
    const targetAlt = ty;
    const aheadH = heightAt(
      f.pos.x + Math.sin(deg2rad(f.heading)) * 300,
      f.pos.z - Math.cos(deg2rad(f.heading)) * 300,
    );
    if (distToTarget > 800) {
      // Climb early over rising ground, but never more than 40 m above the
      // target altitude, or the plane climbs over the ring it must fly through.
      ty = Math.min(Math.max(ty, Math.max(heightAt(f.pos.x, f.pos.z), aheadH) + 70), targetAlt + 40);
    }
    ty = Math.max(ty, heightAt(f.pos.x, f.pos.z) + 25);
    const altErr = ty - f.pos.y;
    // Gentle bank (max ~28 deg) so the heading converges instead of oscillating.
    out.roll = clamp(hdgErr * 0.035, -0.55, 0.55);
    out.rudder = clamp(hdgErr * 0.005, -0.2, 0.2);
    out.pitch = clamp(altErr * 0.02, -0.7, 0.7);
    out.throttle = this._speedHold(f, targetSpeed, 0.016);
  }

  _speedHold(f, target, dt) {
    const err = target - f.speed;
    return clamp(f.throttle + err * 0.002, 0, 1);
  }
}
