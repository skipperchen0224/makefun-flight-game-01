// The aircraft: built from primitives — fuselage, wings, tail, propeller, canopy,
// gear — so each of the three planes looks built, with its own colours and size.

/* THREE is the global from the classic lib/three.min.js script tag. */

export function buildAircraft(planeDef) {
  const { colors, span, length } = planeDef;
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshLambertMaterial({ color: colors.body });
  const wingMat = new THREE.MeshLambertMaterial({ color: colors.wing });
  const trimMat = new THREE.MeshLambertMaterial({ color: colors.trim });
  const glassMat = new THREE.MeshLambertMaterial({ color: 0x18242f, emissive: 0x0e1a26 });
  const darkMat = new THREE.MeshLambertMaterial({ color: 0x1a1d22 });

  // Fuselage: cylinder along Z + nose cone + tail cone.
  const fus = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.55, length * 0.62, 12), bodyMat);
  fus.rotation.x = Math.PI / 2;
  fus.position.z = -length * 0.08;
  g.add(fus);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.85, length * 0.22, 12), trimMat);
  nose.rotation.x = -Math.PI / 2;
  nose.position.z = length * 0.34;
  g.add(nose);
  const tailCone = new THREE.Mesh(new THREE.ConeGeometry(0.55, length * 0.22, 12), bodyMat);
  tailCone.rotation.x = Math.PI / 2;
  tailCone.position.z = -length * 0.47;
  g.add(tailCone);

  // Main wing (slightly swept look via rotation) + tailplane + fin.
  const wing = new THREE.Mesh(new THREE.BoxGeometry(span, 0.22, 2.1), wingMat);
  wing.position.set(0, -0.1, length * 0.05);
  g.add(wing);
  const tipL = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff3b30 }));
  tipL.position.set(-span / 2, -0.1, length * 0.05);
  const tipR = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), new THREE.MeshBasicMaterial({ color: 0x37e07a }));
  tipR.position.set(span / 2, -0.1, length * 0.05);
  g.add(tipL); g.add(tipR);
  const tailplane = new THREE.Mesh(new THREE.BoxGeometry(span * 0.34, 0.16, 1.3), wingMat);
  tailplane.position.set(0, 0.15, -length * 0.44);
  g.add(tailplane);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.2, 1.6), trimMat);
  fin.position.set(0, 1.1, -length * 0.44);
  g.add(fin);

  // Canopy.
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.72, 12, 10), glassMat);
  canopy.scale.set(1, 0.62, 1.9);
  canopy.position.set(0, 0.72, length * 0.08);
  g.add(canopy);

  // Propeller: hub + two blades; spins with throttle (main.js rotates propGroup).
  const propGroup = new THREE.Group();
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.5, 10), darkMat);
  hub.rotation.x = Math.PI / 2;
  propGroup.add(hub);
  const bladeGeo = new THREE.BoxGeometry(0.28, 3.4, 0.12);
  const b1 = new THREE.Mesh(bladeGeo, darkMat);
  const b2 = new THREE.Mesh(bladeGeo, darkMat);
  b2.rotation.z = Math.PI / 2;
  propGroup.add(b1); propGroup.add(b2);
  propGroup.position.z = length * 0.48;
  g.add(propGroup);

  // Landing gear: three legs + wheels.
  const gearGroup = new THREE.Group();
  const legGeo = new THREE.CylinderGeometry(0.09, 0.09, 1.1, 6);
  const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.3, 10);
  wheelGeo.rotateZ(Math.PI / 2);
  const legPos = [[-0.9, 0.1], [0.9, 0.1], [0, -length * 0.42]];
  for (const [lx, lz] of legPos) {
    const leg = new THREE.Mesh(legGeo, darkMat);
    leg.position.set(lx, -1.0, lz);
    const wheel = new THREE.Mesh(wheelGeo, darkMat);
    wheel.position.set(lx, -1.55, lz);
    gearGroup.add(leg); gearGroup.add(wheel);
  }
  g.add(gearGroup);

  // Landing light under the nose (visible at night).
  const lamp = new THREE.PointLight(0xfff2cc, 0, 260, 1.6);
  lamp.position.set(0, -0.6, length * 0.4);
  g.add(lamp);

  g.userData = { propGroup, gearGroup, lamp };
  return g;
}
