// The island: one deterministic heightfield, three airports with carved 3-degree
// approach corridors, and all the scenery (sea, trees, village, lighthouse, ships).
// heightAt(x, z) is the single source of truth for physics, rings and rendering.

/* THREE comes from the classic <script src="./lib/three.min.js"> in index.html. */
import { AIRPORTS, EMBER_PEAK, PALETTE, WORLD } from './config.js';
import { clamp, fbm, lerp, makeRng, smoothstep } from './random.js';

const SEED = 20261126;

function runwayFrame(ap) {
  const h = ((ap.heading * Math.PI) / 180);
  return { dx: Math.sin(h), dz: -Math.cos(h) }; // unit vector along runway, heading direction
}

function corridorCap(ap, x, z) {
  // 3-degree glide slope above each runway end, 260 m wide. Terrain must stay below it.
  // `along` is the distance outward from the threshold on the approach side.
  const f = runwayFrame(ap);
  const L = ap.length / 2;
  let cap = Infinity;
  for (const s of [-1, 1]) {
    const ex = ap.x + f.dx * L * s, ez = ap.z + f.dz * L * s;
    // Outward from this threshold on its approach side: s flips the sign.
    const along = s * ((x - ex) * f.dx + (z - ez) * f.dz);
    if (along <= 0 || along > 2600) continue;
    const across = Math.abs((x - ex) * -f.dz + (z - ez) * f.dx);
    if (across > 260) continue;
    // Terrain must stay 6 m BELOW the glide slope: the plane flies the slope
    // itself, so a cap at slope + 6 let the ground rise above the flight path
    // (Gull south: slope 47.6 m, terrain 53.6 m — the plane flew into it).
    // Inside 150 m of the threshold the airport flatten owns the ground.
    if (along > 150) cap = Math.min(cap, ap.elev + along * Math.tan((3 * Math.PI) / 180) - 6);
  }
  return cap;
}

function baseHeight(x, z) {
  const r = Math.hypot(x, z);
  // Rolling hills + a ridge line; Ember Peak dominates the north-east.
  let h = 34 + fbm(x + 400, z - 300, SEED) * 62;
  const dPeak = Math.hypot(x - EMBER_PEAK.x, z - EMBER_PEAK.z);
  h += EMBER_PEAK.height * Math.exp(-(dPeak * dPeak) / (950 * 950));
  const dPeak2 = Math.hypot(x + 3600, z + 3100);
  h += 210 * Math.exp(-(dPeak2 * dPeak2) / (1100 * 1100));
  // Coast: fall to the sea beyond ~5200 m, beach band in between.
  const coast = smoothstep(4300, 5600, r);
  h = lerp(h, -34, coast);
  // Flatten pads under each airport (whole strip + margin at runway elevation).
  for (const ap of Object.values(AIRPORTS)) {
    const d = Math.hypot(x - ap.x, z - ap.z);
    h = lerp(ap.elev, h, smoothstep(700, 1050, d));
  }
  // Carve the approach corridors so no ridge can block a landing.
  for (const ap of Object.values(AIRPORTS)) {
    const cap = corridorCap(ap, x, z);
    if (h > cap) h = cap;
  }
  return h;
}

export function heightAt(x, z) {
  const cx = clamp(x, -WORLD.half, WORLD.half);
  const cz = clamp(z, -WORLD.half, WORLD.half);
  return baseHeight(cx, cz);
}

// Is (x,z) on a runway strip (for landing checks)?
export function runwayAt(x, z) {
  for (const [id, ap] of Object.entries(AIRPORTS)) {
    const f = runwayFrame(ap);
    const along = (x - ap.x) * f.dx + (z - ap.z) * f.dz;
    const across = Math.abs((x - ap.x) * -f.dz + (z - ap.z) * f.dx);
    if (Math.abs(along) <= ap.length / 2 + 40 && across <= ap.width / 2 + 12) {
      return { id, ap, along, across, distFromCentre: across };
    }
  }
  return null;
}

function groundColor(h, slope, x, z, out) {
  if (h < 2.5) { out.setHex(PALETTE.sand); return out; }
  if (h > 300) { out.setHex(PALETTE.snow); return out; }
  if (slope > 0.55) { out.setHex(PALETTE.rock); return out; }
  const n = fbm(x * 0.7 + 99, z * 0.7 - 55, SEED + 7);
  out.setHex(n > 0.12 ? PALETTE.forest : PALETTE.grass);
  // subtle variation so the fields read as fields, not flat paint
  const v = 0.92 + 0.16 * ((Math.sin(x * 0.11) + Math.cos(z * 0.13)) * 0.5 + 0.5);
  out.multiplyScalar(v);
  return out;
}

export function buildWorld(scene) {
  const group = new THREE.Group();
  const N = WORLD.grid;
  const size = WORLD.size;
  const geo = new THREE.PlaneGeometry(size, size, N, N);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const heights = new Float32Array((N + 1) * (N + 1));
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = heightAt(x, z);
    pos.setY(i, h);
    heights[i] = h;
  }
  // Slope from neighbours for colouring.
  const w = N + 1;
  for (let i = 0; i < pos.count; i += 1) {
    const ix = i % w, iz = Math.floor(i / w);
    const hx = heights[Math.min(w - 1, ix + 1) + iz * w] - heights[Math.max(0, ix - 1) + iz * w];
    const hz = heights[ix + Math.min(N, iz + 1) * w] - heights[ix + Math.max(0, iz - 1) * w];
    const slope = Math.hypot(hx, hz) / (2 * (size / N));
    groundColor(heights[i], slope, pos.getX(i), pos.getZ(i), c);
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const terrain = new THREE.Mesh(
    geo,
    new THREE.MeshLambertMaterial({ vertexColors: true }),
  );
  terrain.receiveShadow = false;
  group.add(terrain);

  // Sea plane.
  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(size * 1.6, size * 1.6),
    new THREE.MeshLambertMaterial({ color: PALETTE.sea, transparent: true, opacity: 0.94 }),
  );
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = 0.4;
  group.add(sea);

  buildAirports(group);
  buildScenery(group);
  scene.add(group);
  return group;
}

function runwayStrip(ap) {
  const g = new THREE.Group();
  const f = runwayFrame(ap);
  const ang = Math.atan2(f.dx, -f.dz); // rotation so the strip lies along heading
  const strip = new THREE.Mesh(
    new THREE.BoxGeometry(ap.width, 0.6, ap.length),
    new THREE.MeshLambertMaterial({ color: PALETTE.runway }),
  );
  strip.position.set(ap.x, ap.elev + 0.3, ap.z);
  strip.rotation.y = ang;
  g.add(strip);
  // Centreline dashes + threshold bars.
  const dashMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const nDash = Math.floor(ap.length / 90);
  for (let i = -nDash; i <= nDash; i += 1) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 22), dashMat);
    dash.rotation.x = -Math.PI / 2; dash.rotation.z = ang;
    dash.position.set(ap.x + f.dx * i * 90, ap.elev + 0.7, ap.z + f.dz * i * 90);
    g.add(dash);
  }
  // Edge lights: small warm spheres, and PAPI (4 lights) beside each threshold.
  const lightGeo = new THREE.SphereGeometry(1.6, 6, 6);
  const lightMat = new THREE.MeshBasicMaterial({ color: 0xffc861 });
  for (const s of [-1, 1]) {
    for (let d = -ap.length / 2; d <= ap.length / 2; d += 90) {
      for (const side of [-1, 1]) {
        const l = new THREE.Mesh(lightGeo, lightMat);
        l.position.set(
          ap.x + f.dx * d + -f.dz * side * (ap.width / 2 + 6),
          ap.elev + 2, ap.z + f.dz * d + f.dx * side * (ap.width / 2 + 6),
        );
        g.add(l);
      }
    }
    const papiMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
    for (let k = 0; k < 4; k += 1) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(2, 1.2, 2), k < 2 ? papiMat : new THREE.MeshBasicMaterial({ color: 0xffffff }));
      p.position.set(
        ap.x + f.dx * (s * (ap.length / 2 - 90)) + -f.dz * (ap.width / 2 + 26 + k * 6),
        ap.elev + 1.5, ap.z + f.dz * (s * (ap.length / 2 - 90)) + f.dx * (ap.width / 2 + 26 + k * 6),
      );
      g.add(p);
    }
  }
  // Tower + hangar + windsock.
  const tower = new THREE.Mesh(
    new THREE.BoxGeometry(10, 26, 10),
    new THREE.MeshLambertMaterial({ color: 0xd8d2c0 }),
  );
  tower.position.set(ap.x - f.dz * 70, ap.elev + 13, ap.z + f.dx * 70);
  g.add(tower);
  const cab = new THREE.Mesh(
    new THREE.BoxGeometry(14, 6, 14),
    new THREE.MeshLambertMaterial({ color: 0x2a4a66, emissive: 0x1a3048 }),
  );
  cab.position.set(ap.x - f.dz * 70, ap.elev + 28, ap.z + f.dx * 70);
  g.add(cab);
  const hangar = new THREE.Mesh(
    new THREE.BoxGeometry(34, 12, 22),
    new THREE.MeshLambertMaterial({ color: 0x9aa4ae }),
  );
  hangar.position.set(ap.x + f.dz * 80, ap.elev + 6, ap.z - f.dx * 80);
  hangar.rotation.y = ang;
  g.add(hangar);
  const sockPole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.5, 0.5, 12, 6),
    new THREE.MeshLambertMaterial({ color: 0xdddddd }),
  );
  sockPole.position.set(ap.x + f.dz * 60, ap.elev + 6, ap.z - f.dx * 60);
  g.add(sockPole);
  const sock = new THREE.Mesh(
    new THREE.ConeGeometry(2.2, 7, 8),
    new THREE.MeshBasicMaterial({ color: 0xff7a2e }),
  );
  sock.rotation.z = Math.PI / 2;
  sock.position.set(ap.x + f.dz * 60 + 3, ap.elev + 12, ap.z - f.dx * 60);
  g.add(sock);
  return g;
}

function buildAirports(group) {
  for (const ap of Object.values(AIRPORTS)) group.add(runwayStrip(ap));
}

function buildScenery(group) {
  const rng = makeRng(77);
  // Forest: instanced cones + trunks, only on grass band, away from runways.
  const treeGeo = new THREE.ConeGeometry(4, 14, 6);
  const treeMat = new THREE.MeshLambertMaterial({ color: 0x2f5b2a });
  const spots = [];
  let guard = 0;
  while (spots.length < 700 && guard < 20000) {
    guard += 1;
    const x = (rng() * 2 - 1) * 5200, z = (rng() * 2 - 1) * 5200;
    const h = heightAt(x, z);
    if (h < 6 || h > 180) continue;
    if (runwayAt(x, z)) continue;
    let near = false;
    for (const ap of Object.values(AIRPORTS)) if (Math.hypot(x - ap.x, z - ap.z) < 700) { near = true; break; }
    if (near) continue;
    spots.push([x, h, z, 0.7 + rng() * 0.9]);
  }
  const trees = new THREE.InstancedMesh(treeGeo, treeMat, spots.length);
  const m = new THREE.Matrix4();
  spots.forEach(([x, h, z, s], i) => {
    m.makeScale(s, s, s);
    m.setPosition(x, h + 7 * s, z);
    trees.setMatrixAt(i, m);
  });
  trees.instanceMatrix.needsUpdate = true;
  group.add(trees);

  // Village near Gull Point: a dozen small houses with warm roofs.
  const houseMat = new THREE.MeshLambertMaterial({ color: 0xe8ddc4 });
  const roofMat = new THREE.MeshLambertMaterial({ color: 0xa34a2e });
  for (let i = 0; i < 14; i += 1) {
    const x = 260 + (rng() * 2 - 1) * 170, z = 420 + (rng() * 2 - 1) * 140;
    const h = heightAt(x, z);
    const house = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(12, 7, 10), houseMat);
    base.position.y = 3.5;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(9, 5, 4), roofMat);
    roof.position.y = 9.5; roof.rotation.y = Math.PI / 4;
    house.add(base); house.add(roof);
    house.position.set(x, h, z);
    house.rotation.y = rng() * Math.PI;
    group.add(house);
  }

  // Lighthouse on the south coast, and three fishing boats offshore.
  const lx = -900, lz = 4900;
  const lh = new THREE.Group();
  const lt = new THREE.Mesh(new THREE.CylinderGeometry(5, 7, 34, 10),
    new THREE.MeshLambertMaterial({ color: 0xf2ede2 }));
  lt.position.y = 17;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(5.4, 5.4, 5, 10),
    new THREE.MeshBasicMaterial({ color: 0xd8442e }));
  band.position.y = 26;
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(3, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xffe9a8 }));
  lamp.position.y = 36;
  lh.add(lt); lh.add(band); lh.add(lamp);
  lh.position.set(lx, heightAt(lx, lz), lz);
  group.add(lh);
  const boatMat = new THREE.MeshLambertMaterial({ color: 0x7a5a34 });
  for (let i = 0; i < 3; i += 1) {
    const bx = -1600 + i * 900, bz = 4800 + i * 260;
    const boat = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(16, 3, 5), boatMat);
    hull.position.y = 1;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 9, 6),
      new THREE.MeshLambertMaterial({ color: 0xdddddd }));
    mast.position.y = 6;
    boat.add(hull); boat.add(mast);
    boat.position.set(bx, 0.4, bz);
    boat.rotation.y = rng() * Math.PI;
    group.add(boat);
  }
}
