// Kestrel Coast — every tuning number, plane, mission and weather preset in one place.
// Units: metres, seconds, knots for display, litres for fuel. World is 12000 x 12000 m, sea at y=0.

export const STEP = 1 / 60;
export const WORLD = { size: 12000, half: 6000, grid: 240, sea: 0 };
export const SAVE_KEY = 'kestrel-coast-logbook-v1';

export const AIRPORTS = {
  gull:   { name: 'Gull Point',  code: 'GUL', x: 0,     z: 0,     elev: 24, heading: 360, length: 1300, width: 34 },
  pine:   { name: 'Pine Ridge',  code: 'PIN', x: 3200,  z: -2600, elev: 92, heading: 40,  length: 1100, width: 30 },
  harbor: { name: 'Harbor Key',  code: 'HRB', x: -2800, z: 2400,  elev: 12, heading: 290, length: 900,  width: 28 },
};
export const EMBER_PEAK = { x: -2000, z: -3200, height: 380 };

export const PLANES = {
  kestrel: {
    name: 'Kestrel T-2', role: 'Trainer', xp: 0, thrust: 3600, fuel: 140, hull: 100,
    stall: 26, vr: 28, maxSpeed: 92, rollRate: 1.5, pitchRate: 0.9, gearLimit: 3.2,
    colors: { body: 0xd8442e, wing: 0xf2ede2, trim: 0x22303e }, span: 11.4, length: 8.2,
  },
  swift: {
    name: 'Swift R-7', role: 'Racer', xp: 2500, thrust: 4600, fuel: 110, hull: 80,
    stall: 30, vr: 32, maxSpeed: 108, rollRate: 2.3, pitchRate: 1.1, gearLimit: 3.0,
    colors: { body: 0x2e6fd8, wing: 0x11161d, trim: 0xffd75e }, span: 9.2, length: 7.6,
  },
  albatross: {
    name: 'Albatross C-4', role: 'Hauler', xp: 6000, thrust: 4800, fuel: 240, hull: 140,
    stall: 24, vr: 26, maxSpeed: 82, rollRate: 1.0, pitchRate: 0.7, gearLimit: 3.6,
    colors: { body: 0x3f7a4e, wing: 0xd8d2c0, trim: 0xf2ede2 }, span: 15.2, length: 10.4,
  },
};

export const UPGRADES = {
  engine: { name: 'Engine', desc: 'Thrust +8% per level', costs: [400, 900, 1600] },
  tank:   { name: 'Fuel tank', desc: 'Fuel +15% per level', costs: [300, 700, 1300] },
  hull:   { name: 'Airframe', desc: 'Strength +20% per level', costs: [350, 800, 1400] },
};

export const RANKS = [
  { xp: 0, name: 'Cadet' },
  { xp: 1500, name: 'Flight Officer' },
  { xp: 4000, name: 'Captain' },
  { xp: 8000, name: 'Squadron Ace' },
  { xp: 15000, name: 'Sky Marshal' },
];

// weather: sky/fog colours, light, wind (m/s), gusts, turbulence, rain, night flag
export const WEATHER = {
  dawn:   { label: 'Dawn',   sky: 0x9db8d6, fog: 0xb9c8d8, sun: 0xffe0b0, sunI: 1.1, hemi: 0.55, wind: 4,  gust: 2, turb: 0.4, rain: 0, night: 0, fogNear: 900, fogFar: 9000 },
  noon:   { label: 'Noon',   sky: 0x6fb3e8, fog: 0xa8c8e0, sun: 0xfff2cc, sunI: 1.5, hemi: 0.8, wind: 6,  gust: 3, turb: 0.6, rain: 0, night: 0, fogNear: 1200, fogFar: 12000 },
  sunset: { label: 'Sunset', sky: 0xe8905a, fog: 0xd89a6a, sun: 0xff9a4d, sunI: 1.2, hemi: 0.5, wind: 5,  gust: 2, turb: 0.5, rain: 0, night: 0, fogNear: 800, fogFar: 8000 },
  storm:  { label: 'Storm',  sky: 0x3a4552, fog: 0x4a5563, sun: 0xcfd8e0, sunI: 0.7, hemi: 0.4, wind: 14, gust: 7, turb: 1.6, rain: 1, night: 0, fogNear: 250, fogFar: 2600 },
  fog:    { label: 'Sea fog', sky: 0xb8c4c8, fog: 0xc2ccce, sun: 0xe8e8e0, sunI: 0.8, hemi: 0.6, wind: 3,  gust: 1, turb: 0.3, rain: 0, night: 0, fogNear: 120, fogFar: 1400 },
  night:  { label: 'Night',  sky: 0x0a1226, fog: 0x101a30, sun: 0x8fa8d8, sunI: 0.35, hemi: 0.25, wind: 5, gust: 2, turb: 0.5, rain: 0, night: 1, fogNear: 400, fogFar: 5200 },
};

export const MISSIONS = [
  { id: 'first-light', name: 'First Light', weather: 'dawn', kind: 'rings', from: 'gull', to: 'gull',
    rings: 8, par: 240, twoStar: 1800, threeStar: 2600, fuel: 1.0, blurb: 'Morning circuit: thread 8 rings, then bring her home to Gull Point.' },
  { id: 'ember-run', name: 'Ember Run', weather: 'noon', kind: 'rings', from: 'gull', to: 'gull',
    rings: 12, par: 330, twoStar: 2600, threeStar: 3800, fuel: 1.0, low: true, blurb: 'Low over Ember Peak in the noon gusts — 12 rings, keep it tight and low.' },
  { id: 'storm-courier', name: 'Storm Courier', weather: 'storm', kind: 'rings', from: 'gull', to: 'pine',
    rings: 2, par: 210, twoStar: 1300, threeStar: 1900, fuel: 1.0, blurb: 'Two rings, then a crosswind landing at Pine Ridge in the rain. Freight does not wait.' },
  { id: 'sunset-sprint', name: 'Sunset Sprint', weather: 'sunset', kind: 'sprint', from: 'gull', to: 'gull',
    rings: 99, par: 75, twoStar: 2200, threeStar: 3600, fuel: 1.0, blurb: '75 seconds on the clock. Every ring buys 6 more seconds and spawns the next.' },
  { id: 'long-haul', name: 'Long Haul', weather: 'fog', kind: 'haul', from: 'gull', to: 'harbor',
    rings: 0, par: 600, twoStar: 1800, threeStar: 2700, fuel: 0.32, beacons: 3, drums: 4,
    blurb: 'Sea fog, 32% fuel. Light 3 beacons, scoop 4 fuel drums, land at Harbor Key.' },
  { id: 'night-mail', name: 'Night Mail', weather: 'night', kind: 'rings', from: 'harbor', to: 'pine',
    rings: 6, par: 300, twoStar: 2000, threeStar: 2900, fuel: 1.0, blurb: 'Six glowing rings through the dark, Harbor Key to Pine Ridge. Landing light on.' },
  { id: 'sky-circuit', name: 'Sky Circuit', weather: 'noon', kind: 'endless', from: 'gull', to: null,
    rings: 99, par: 0, twoStar: 3000, threeStar: 6000, fuel: 1.0, blurb: 'Endless rings, day turning to night. Land at any runway to refuel and repair.' },
];

export const SCORE = {
  ring: 100, bullseye: 60, missRing: -50, comboWindow: 22, comboStep: 0.25, comboMax: 3,
  landBase: 500, butter: 300, smooth: 150, centreline: 200, touchdownZone: 100,
  timePerSec: 10, fuelPerLitre: 4, hullPerPoint: 5, beacon: 250, drum: 75, creditRate: 0.10,
};

export const PALETTE = {
  grass: 0x5d8a4a, forest: 0x3d6b34, rock: 0x8a7f72, snow: 0xe8ecf0, sand: 0xd8c48f,
  sea: 0x2e6f9e, runway: 0x2c2f36, village: 0xc8b49a, text: '#eef1f5', muted: '#8fa3b8',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
