// Screenshot scenes (?shot=name). Each one stages the real game — a real mission,
// real weather, the autopilot flying the real flight model forward — then freezes
// the frame so the browser can photograph it. Same seed, same frame every time.

import { AIRPORTS } from './config.js';
import { deg2rad } from './random.js';
import { Autopilot } from './autopilot.js';

// name -> { mission, camera, setup(game) }
export const SHOTS = {
  'morning-ring': {
    mission: 'first-light', camera: 'chase',
    setup(game) {
      // Airborne over the coast, closing on the first ring at dawn.
      game.placeBeforeTarget(800, 60);
      game.flyTowardRing(6);
    },
  },
  'noon-takeoff': {
    mission: 'first-light', camera: 'chase',
    setup(game) {
      // Just off Gull's runway at noon, gear still down, climbing out.
      game.takeoffAndClimb(8.5);
    },
  },
  'storm-landing': {
    mission: 'storm-courier', camera: 'chase',
    setup(game) {
      // On final to Pine Ridge in the rain, runway lights ahead.
      game.flyLanding(AIRPORTS.pine, 30);
    },
  },
  'sunset-cockpit': {
    mission: 'sunset-sprint', camera: 'cockpit',
    setup(game) {
      // Cockpit view at sunset, a ring dead ahead, instruments lit.
      game.placeBeforeTarget(600, 60);
      game.flyTowardRing(5);
    },
  },
};

// Run the sim forward `seconds` with the autopilot steering at `target`.
export function flySim(game, seconds, ap) {
  const steps = Math.round(seconds * 60);
  for (let i = 0; i < steps; i += 1) {
    const ctrl = ap.control(game.flight, 1 / 60);
    game.applyControl(ctrl);
    game.stepSim(1 / 60, { pitch: ctrl.pitch, roll: ctrl.roll, rudder: ctrl.rudder, throttleDelta: 0 });
    // Stop staging once the plane has landed and rolled to a halt.
    if (game.flight.onGround && game.flight.speed < 1 && game.flight.touchdowns > 0) break;
  }
}

export function stageShot(name, game) {
  const shot = SHOTS[name];
  if (!shot) return null;
  game.startMissionById(shot.mission, { quiet: true });
  shot.setup(game);
  game.setCameraMode(shot.camera);
  game.updateCamera(1);
  game.freeze();
  return shot;
}
