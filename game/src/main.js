// Kestrel Coast — wiring: renderer, state machine, fixed-step loop, cameras,
// touchdown/crash handling, menus, screenshot staging and the autopilot test hook.
// Everything else lives in its own module; this file only connects them.

import { AIRPORTS, MISSIONS, PLANES, STEP, WEATHER } from './config.js';
import { deg2rad } from './random.js';
import { buildWorld, heightAt, runwayAt } from './terrain.js';
import { buildAircraft } from './aircraft.js';
import { effectivePlane, Flight } from './physics.js';
import { Weather } from './weather.js';
import { MissionRunner, missionById } from './missions.js';
import { SoundBank } from './audio.js';
import { Input } from './input.js';
import { Hud } from './hud.js';
import { Ui } from './ui.js';
import { loadLogbook, recordResult, saveLogbook } from './progress.js';
import { Autopilot } from './autopilot.js';
import { flySim, stageShot } from './shots.js';

const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
});

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x6fb3e8);
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.5, 20000);
camera.position.set(0, 60, 120);

buildWorld(scene);
const weather = new Weather(scene);
const sound = new SoundBank();
const input = new Input(canvas);
const hud = new Hud();
const ui = new Ui(document.getElementById('menu'));
const book = loadLogbook();
const autopilot = new Autopilot();

let planeGroup = null;
let flight = null;
let runner = null;
let mission = null;
let state = 'title'; // title | flying | paused | debrief | crashed
let cameraMode = 'chase';
let frozen = false;
let prevTouchdowns = 0;
let landedMsgShown = false;
let debriefShown = false;
let pendingJudge = null; // judge of the latest touchdown, until the plane stops or flies on
let pendingJudgeUsed = false;
let crashTimer = -1;
let fireball = null;
let simTime = 0;
let camPos = new THREE.Vector3(0, 60, 120);
const params = new URLSearchParams(location.search);
const autoMode = params.get('auto') === '1';
const shotName = params.get('shot') || '';

const errors = [];
window.addEventListener('error', (e) => errors.push(String(e.message || e.error)));

function planeDef() { return effectivePlane(book); }

function rebuildPlane() {
  if (planeGroup) scene.remove(planeGroup);
  planeGroup = buildAircraft(planeDef());
  scene.add(planeGroup);
}

function runwayStart(ap) {
  const h = deg2rad(ap.heading);
  const dx = Math.sin(h), dz = -Math.cos(h);
  return {
    x: ap.x - dx * (ap.length / 2 - 70),
    z: ap.z - dz * (ap.length / 2 - 70),
    y: ap.elev + 1.55,
    heading: ap.heading,
  };
}

function startMission(m, opts = {}) {
  mission = m;
  rebuildPlane();
  weather.apply(m.weather);
  const from = AIRPORTS[m.from];
  const start = runwayStart(from);
  flight = new Flight(planeDef());
  flight.reset(new THREE.Vector3(start.x, start.y, start.z), start.heading);
  flight.fuel = flight.fuelMax * (m.fuel || 1);
  if (runner) runner.dispose();
  runner = new MissionRunner(scene, m, 1234);
  prevTouchdowns = 0;
  landedMsgShown = false;
  pendingJudge = null;
  pendingJudgeUsed = false;
  debriefShown = false;
  crashTimer = -1;
  state = 'flying';
  cameraMode = opts.camera || 'chase';
  hud.show(true);
  ui.hide();
  if (!opts.quiet) sound.ensure();
  updatePlaneMesh(0);
  updateCamera(1);
}

function updatePlaneMesh(dt) {
  if (!flight || !planeGroup) return;
  planeGroup.position.copy(flight.pos);
  // Model's nose is +z local: yaw 180-h points it along (sin h, -cos h);
  // nose-up is -rotation.x, bank-right is -rotation.z.
  planeGroup.rotation.set(
    deg2rad(-flight.pitch), deg2rad(180 - flight.heading), deg2rad(-flight.roll), 'YXZ',
  );
  const ud = planeGroup.userData;
  ud.propGroup.rotation.z += flight.throttle * 34 * dt + (flight.engineOut ? 0 : 2 * dt);
  ud.gearGroup.visible = flight.gearDown;
  // From the cockpit the spinning prop would fill the frame: hide its blades,
  // keep the hub. Chase view keeps the whole prop.
  ud.propGroup.visible = cameraMode !== 'cockpit';
  ud.lamp.intensity = weather.name === 'night' ? 2.4 : 0;
}

function updateCamera(dt) {
  if (!flight) return;
  const fwd = flight.forward();
  if (cameraMode === 'cockpit') {
    // Just ahead of the canopy, above the nose: the prop and the nose are in
    // frame, the fuselage itself stays out of the way.
    camera.position.set(
      flight.pos.x + fwd.x * 3.0,
      flight.pos.y + 1.25,
      flight.pos.z + fwd.z * 3.0,
    );
    camera.lookAt(
      flight.pos.x + fwd.x * 120,
      flight.pos.y + fwd.y * 120 + 2,
      flight.pos.z + fwd.z * 120,
    );
    camPos.copy(camera.position);
    return;
  }
  const desired = new THREE.Vector3(
    flight.pos.x - fwd.x * 16 + fwd.rx * 0,
    flight.pos.y - fwd.y * 16 + 5,
    flight.pos.z - fwd.z * 16,
  );
  const k = 1 - Math.exp(-dt * 5);
  camPos.lerp(desired, Math.min(1, k));
  camera.position.copy(camPos);
  camera.lookAt(
    flight.pos.x + fwd.x * 26,
    flight.pos.y + fwd.y * 26 + 1,
    flight.pos.z + fwd.z * 26,
  );
}

function objectivesDone() {
  if (!runner) return false;
  if (mission.kind === 'rings') return runner.nextRing >= runner.rings.length;
  if (mission.kind === 'haul') return runner.beaconsLit >= 3;
  return false;
}

function destinationAirport() {
  return mission.to ? AIRPORTS[mission.to] : AIRPORTS[mission.from];
}

function applyControl(ctrl) {
  if (ctrl.throttle !== undefined) flight.throttle = Math.max(0, Math.min(1, ctrl.throttle));
  if (ctrl.gearDown !== undefined) flight.gearDown = ctrl.gearDown;
  if (ctrl.flaps !== undefined) flight.flaps = ctrl.flaps;
  flight.brake = !!ctrl.brake;
}

function stepSim(dt, ctrl) {
  flight.step(dt, { ...ctrl, throttleDelta: ctrl.throttleDelta || 0 }, weather.preset, simTime);
  simTime += dt;
  runner.update(dt, flight, (ev) => {
    if (ev.type === 'ring') { sound.chime(); hud.flash(`RING +${ev.gained}`, 1.4); }
    if (ev.type === 'bullseye') { sound.bullseye(); hud.flash(`BULLSEYE +${ev.gained}`, 1.6); }
    if (ev.type === 'miss') hud.flash('RING MISSED −50', 1.6);
    if (ev.type === 'beacon') { sound.chime(); hud.flash(`BEACON LIT +${ev.gained}`, 1.6); }
    if (ev.type === 'drum') { sound.chime(); hud.flash(`FUEL DRUM +${ev.gained} · +28 L`, 1.6); }
    if (ev.type === 'allrings') hud.flash('ALL RINGS — BRING HER HOME', 2.5);
  });
  // Touchdown: judge once per touchdown, landing score charged once per flight.
  if (flight.touchdowns > prevTouchdowns) {
    prevTouchdowns = flight.touchdowns;
    const j = flight.judgeTouchdown();
    if (j.kind === 'crash') {
      doCrash(j.why);
    } else {
      sound.thud();
      if (j.why === 'butter') hud.flash('BUTTER LANDING', 2);
      else if (j.why === 'smooth') hud.flash('SMOOTH LANDING', 2);
      pendingJudge = j;
      pendingJudgeUsed = false;
    }
  }
  // Airborne again: the last landing is behind us.
  if (!flight.onGround) { pendingJudge = null; landedMsgShown = false; }
  // Stopped on the ground after a landing: settle the mission.
  if (state === 'flying' && flight.onGround && flight.groundSpeed < 3 && pendingJudge && !pendingJudgeUsed && !runner.finished) {
    const j = pendingJudge;
    if (j.kind === 'landed') {
      const rw = runwayAt(flight.pos.x, flight.pos.z);
      const dest = destinationAirport();
      const nearDest = Math.hypot(flight.pos.x - dest.x, flight.pos.z - dest.z) < 600;
      if (mission.kind === 'endless') {
        flight.fuel = flight.fuelMax;
        flight.hull = flight.hullMax;
        hud.flash('REFUELLED & REPAIRED — BACK TO THE RINGS', 2.5);
        pendingJudgeUsed = true;
      } else if (objectivesDone() && (rw || nearDest)) {
        const score = flight.landingScore(j);
        const result = runner.land(score, flight);
        result.fuelLeft = Math.round(flight.fuel);
        finishMission(result);
      } else if (!landedMsgShown) {
        landedMsgShown = true;
        pendingJudgeUsed = true;
        hud.flash(objectivesDone() ? 'WRONG AIRFIELD — FLY TO THE DESTINATION' : 'LANDED — THROTTLE UP TO GO AGAIN', 3);
      }
    }
  }
  if (runner.finished && !debriefShown && state === 'flying') {
    // Time-out (sprint) or any other runner-side finish.
    finishMission(runner.result);
  }
  if (flight.engineOut) sound.engineOff();
}

function finishMission(result) {
  debriefShown = true;
  state = 'debrief';
  const xp = Math.round(result.score / 10) + result.stars * 50;
  const credits = Math.round(result.score * 0.1);
  recordResult(book, mission.id, result.score, result.stars, xp, credits);
  hud.show(false);
  ui.showDebrief(result, mission, book, callbacks);
  if (document.pointerLockElement) document.exitPointerLock();
}

function doCrash(why) {
  if (state !== 'flying') return;
  state = 'crashed';
  sound.crash();
  sound.engineOff();
  // Small localised fireball at the wreck — never a fullscreen wash.
  if (!fireball) {
    fireball = new THREE.Mesh(
      new THREE.SphereGeometry(1, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0xff6a00, transparent: true, opacity: 0.9 }),
    );
    scene.add(fireball);
  }
  fireball.position.copy(flight.pos);
  fireball.scale.setScalar(1);
  fireball.material.opacity = 0.9;
  fireball.userData.t = 0;
  crashTimer = 1.4;
}

const callbacks = {
  click: () => sound.ensure() || sound.click(),
  board: () => ui.showBoard(book, callbacks),
  hangar: () => ui.showHangar(book, callbacks),
  briefing: (m) => ui.showBriefing(m, book, callbacks),
  start: (m) => startMission(m),
  selectPlane: (id) => {
    book.plane = id; saveLogbook(book); sound.click();
    ui.showHangar(book, callbacks);
  },
  buyUpgrade: (id) => {
    const lvl = book.upgrades[id];
    if (lvl >= 3) return;
    const cost = [400, 900, 1600][lvl];
    const table = { engine: [400, 900, 1600], tank: [300, 700, 1300], hull: [350, 800, 1400] };
    const price = table[id][lvl];
    if (book.credits < price) { hud.flash('NOT ENOUGH CREDITS', 1.5); return; }
    book.credits -= price;
    book.upgrades[id] = lvl + 1;
    saveLogbook(book);
    sound.chime();
    ui.showHangar(book, callbacks);
  },
  resume: () => { state = 'flying'; hud.show(true); ui.hide(); },
  quit: () => { state = 'title'; hud.show(false); ui.showTitle(book, callbacks); },
};

// ---- game object used by shots.js / the test hook ----
const game = {
  get flight() { return flight; },
  get runner() { return runner; },
  startMissionById(id, opts) { startMission(missionById(id), opts); },
  setCameraMode(m) { cameraMode = m; },
  updateCamera(dt) { updateCamera(dt); },
  applyControl,
  stepSim(dt, ctrl = { pitch: 0, roll: 0, rudder: 0, throttleDelta: 0 }) { stepSim(dt, ctrl); },
  freeze() { frozen = true; },
  placeBeforeTarget(dist, speed) {
    // Put the plane `dist` metres short of the current objective, on the line
    // from where it stands, heading straight at it.
    const target = runner && runner.currentTarget();
    if (!target) return;
    const dx = target.x - flight.pos.x, dz = target.z - flight.pos.z;
    const L = Math.hypot(dx, dz) || 1;
    const heading = (Math.atan2(dx, -dz) * 180) / Math.PI;
    flight.reset(new THREE.Vector3(target.x - (dx / L) * dist, target.y - 8, target.z - (dz / L) * dist), heading);
    flight.onGround = false;
    flight.speed = speed;
    flight.throttle = 0.75;
    flight.gearDown = false;
    updatePlaneMesh(0);
  },
  placeInAir(x, z, altAgl, speed) {
    const target = runner && runner.currentTarget();
    let heading = flight.heading;
    if (target) heading = (Math.atan2(target.x - flight.pos.x, -(target.z - flight.pos.z)) * 180) / Math.PI;
    const y = heightAt(x, z) + altAgl;
    flight.reset(new THREE.Vector3(x, y, z), heading);
    flight.onGround = false;
    flight.speed = speed;
    flight.throttle = 0.75;
    flight.gearDown = false;
    updatePlaneMesh(0);
  },
  flyTowardRing(seconds) {
    const ap = new Autopilot();
    const target = runner.currentTarget();
    if (target) ap.setTarget(target);
    flySim(game, seconds, ap);
  },
  takeoffAndClimb(seconds) {
    const ap = new Autopilot();
    ap.setTakeoff();
    flySim(game, seconds, ap);
    flight.gearDown = true;
  },
  flyLanding(ap, seconds) {
    const h = deg2rad(ap.heading);
    const dx = Math.sin(h), dz = -Math.cos(h);
    const x = ap.x - dx * (ap.length / 2 + 1800);
    const z = ap.z - dz * (ap.length / 2 + 1800);
    // Start on the 3-degree slope, a touch high, so the approach is a gentle descent.
    const startAlt = ap.elev + 1800 * Math.tan(deg2rad(3)) + 12;
    flight.reset(new THREE.Vector3(x, startAlt, z), ap.heading);
    flight.onGround = false;
    flight.speed = 46;
    flight.throttle = 0.55;
    flight.gearDown = true;
    flight.flaps = 1;
    updatePlaneMesh(0);
    const auto = new Autopilot();
    auto.setLanding(ap);
    flySim(game, seconds, auto);
  },
};

function driveAuto() {
  if (!flight || !runner || runner.finished) return;
  if (flight.onGround) {
    if (flight.speed < 2) {
      // Stopped: take off again unless we are already where the mission ends.
      const dest = destinationAirport();
      const nearDest = Math.hypot(flight.pos.x - dest.x, flight.pos.z - dest.z) < 600;
      if (!(objectivesDone() && nearDest)) autopilot.setTakeoff();
    }
    return;
  }
  if (objectivesDone()) {
    autopilot.setLanding(destinationAirport());
    return;
  }
  const target = runner.currentTarget();
  if (target) autopilot.setTarget(target);
}

let last = performance.now();
let acc = 0;
function loop(now) {
  requestAnimationFrame(loop);
  let dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (frozen) {
    renderer.render(scene, camera);
    return;
  }
  // Keys that act on press.
  if (state === 'flying') {
    if (input.hit('KeyG')) { flight.gearDown = !flight.gearDown; sound.click(); }
    if (input.hit('KeyF')) { flight.flaps = flight.flaps > 0 ? 0 : 1; sound.click(); }
    if (input.hit('KeyC')) { cameraMode = cameraMode === 'chase' ? 'cockpit' : 'chase'; }
    if (input.hit('KeyM')) { sound.setMuted(!sound.muted); }
    if (input.hit('KeyP') || input.hit('Escape')) {
      state = 'paused'; hud.show(false); ui.showPause(callbacks);
      if (document.pointerLockElement) document.exitPointerLock();
    }
    if (input.hit('KeyR')) startMission(mission);
  } else if (state === 'paused') {
    if (input.hit('KeyP')) callbacks.resume();
    if (input.hit('Escape')) callbacks.quit();
  } else if (state === 'debrief' || state === 'crashed') {
    if (input.hit('KeyR') || input.hit('Enter')) callbacks.briefing(mission);
    if (input.hit('Escape')) callbacks.quit();
  }
  if (state === 'flying') {
    acc += dt;
    let n = 0;
    while (acc >= STEP && n < 8) {
      let ctrl;
      if (autoMode) {
        driveAuto();
        ctrl = autopilot.control(flight, STEP);
        applyControl(ctrl);
        ctrl = { pitch: ctrl.pitch, roll: ctrl.roll, rudder: ctrl.rudder, throttleDelta: 0 };
      } else {
        const s = input.stick();
        flight.brake = input.down('KeyB') || input.down('Space');
        ctrl = { pitch: s.pitch, roll: s.roll, rudder: s.rudder, throttleDelta: input.throttleDelta() * 0.55 };
      }
      stepSim(STEP, ctrl);
      acc -= STEP; n += 1;
      if (state !== 'flying') { acc = 0; break; }
    }
    if (n === 8) acc = 0;
    sound.update(flight.throttle, flight.speed, flight.stalled, dt);
    weather.update(dt, camera.position);
    updatePlaneMesh(dt);
    updateCamera(dt);
    hud.update(dt, flight, runner, runner.timeLeft);
  }
  if (crashTimer > 0) {
    crashTimer -= dt;
    if (fireball) {
      fireball.userData.t += dt;
      const t = fireball.userData.t;
      fireball.scale.setScalar(1 + t * 9);
      fireball.material.opacity = Math.max(0, 0.9 - t * 0.4);
    }
    if (crashTimer <= 0) {
      hud.show(false);
      ui.showCrash(runner && runner.result ? runner.result.why : 'Crashed', mission, book, callbacks);
      if (document.pointerLockElement) document.exitPointerLock();
    }
  }
  renderer.render(scene, camera);
  input.endFrame();
}

// Boot.
ui.showTitle(book, callbacks);
input.onFirstGesture = () => sound.ensure();
if (shotName) {
  const shot = stageShot(shotName, game);
  if (shot) {
    hud.show(true);
    hud.update(0, flight, runner, runner.timeLeft);
    updatePlaneMesh(0);
    renderer.render(scene, camera);
    window.__kestrel = { ready: true, shot: shotName };
  }
} else if (autoMode) {
  const mid = params.get('mission') || 'first-light';
  startMission(missionById(mid));
}
requestAnimationFrame(loop);

window.__kestrel = window.__kestrel || {};
Object.assign(window.__kestrel, {
  ready: true,
  errors,
  state: () => state,
  mission: () => (mission ? mission.id : null),
  score: () => (runner ? runner.score : 0),
  result: () => (runner && runner.result ? runner.result : null),
  flight: () => (flight ? {
    x: flight.pos.x, y: flight.pos.y, z: flight.pos.z,
    heading: flight.heading, pitch: flight.pitch, roll: flight.roll,
    speed: flight.speed, fuel: flight.fuel, throttle: flight.throttle,
    onGround: flight.onGround, stalled: flight.stalled, engineOut: flight.engineOut,
    hull: flight.hull,
  } : null),
  rings: () => (runner ? { hit: runner.ringsHit, missed: runner.missed, next: runner.nextRing, total: runner.rings.length } : null),
  resources: () => performance.getEntriesByType('resource').map((r) => r.name),
  debug: {
    setFuel: (v) => { if (flight) flight.fuel = v; },
    teleport: (x, y, z) => { if (flight) flight.pos.set(x, y, z); },
    setSpeed: (v) => { if (flight) flight.speed = v; },
    setThrottle: (v) => { if (flight) flight.throttle = v; },
  },
});
