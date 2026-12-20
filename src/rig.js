// Demo rig: Raspberry Pi (from the team's STEP model) wired to the lamp base by one integrated cable.
// Units = metres. The Pi GLB is Y-up, board centred on the origin, 40-pin header along local -z.
import * as THREE from "three";

// studio: demo slide, Pi on the floor front-left of the lamp, enlarged so it reads at keynote distance
// desk:   slides 9-10, Pi tucked on the back edge of the desk behind the lamp; data link to the NAS on the floor
const LAYOUTS = {
  studio: { scale: 2.0, pos: (c) => [c.x - 0.36, c.z + 0.17], tag: [0, -0.01, 0.07] },
  hero:   { scale: 2.0, pos: (c) => [c.x - 0.3, c.z - 0.06], tag: [0, 0.07, 0] },   // slide 1
  lens:   { scale: 2.0, pos: (c) => [c.x - 0.3, c.z - 0.16], tag: [0, 0.07, 0] },   // slide 4
  desk:   { scale: 1.2, pos: () => [0.13, -0.255], tag: [0, 0.07, 0] },
};
// 40-pin GPIO header bounds in Pi-local metres (from the STEP model)
const HDR = { x0: -0.0354, x1: 0.0154, z0: -0.027, z1: -0.022, top: 0.0091 };

function stripeTexture() {
  const c = document.createElement("canvas"); c.width = 512; c.height = 8;
  const g = c.getContext("2d");
  g.clearRect(0, 0, 512, 8);
  // three soft pulses per repeat
  for (const cx of [60, 200, 280]) {
    const gr = g.createLinearGradient(cx - 26, 0, cx + 26, 0);
    gr.addColorStop(0, "rgba(255,255,255,0)"); gr.addColorStop(0.5, "rgba(255,255,255,1)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.fillRect(cx - 26, 0, 52, 8);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

export function buildRig(scene) {
  const group = new THREE.Group(); group.visible = false; scene.add(group);
  const pi = new THREE.Group(); group.add(pi);          // positioned once the lamp base is known
  const board = new THREE.Group(); pi.add(board);
  const shadowy = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };

  // GPIO connector housing that sits over the 40-pin header, cable boot exits on the -z edge
  const housingMat = new THREE.MeshStandardMaterial({ color: 0x1b1b1e, roughness: 0.55 });
  const hw = HDR.x1 - HDR.x0 + 0.0016, hd = HDR.z1 - HDR.z0 + 0.0034, hh = 0.0062;
  const housing = shadowy(new THREE.Mesh(new THREE.BoxGeometry(hw, hh, hd), housingMat));
  housing.position.set((HDR.x0 + HDR.x1) / 2, HDR.top - 0.0035 + hh / 2, (HDR.z0 + HDR.z1) / 2);
  board.add(housing);
  const bootGeo = new THREE.CylinderGeometry(0.0034, 0.0046, 0.009, 20); bootGeo.rotateX(Math.PI / 2);
  const boot = shadowy(new THREE.Mesh(bootGeo, housingMat));
  boot.position.set(housing.position.x, housing.position.y, HDR.z0 - 0.0017 - 0.0045);
  board.add(boot);
  const plugOut = new THREE.Vector3(housing.position.x, housing.position.y, HDR.z0 - 0.0017 - 0.009); // board-local

  // cable: braided core + travelling data pulses
  const cableMat = new THREE.MeshStandardMaterial({ color: 0x232326, roughness: 0.62, metalness: 0.05 });
  const pulseTex = stripeTexture();
  const pulseMat = new THREE.MeshBasicMaterial({ color: 0x5b8cff, alphaMap: pulseTex, transparent: true, opacity: 0, depthWrite: false });
  let cable = null, pulse = null, segTotal = 0;
  const RADIAL = 14, SEGS = 260, R = 0.0036;
  const grommet = shadowy(new THREE.Mesh(new THREE.CylinderGeometry(0.0062, 0.0062, 0.008, 24), housingMat));
  group.add(grommet);

  const state = { on: 0, draw: 0, pulse: 0, speed: 0.22 };
  const anchors = { pi: new THREE.Vector3(), cable: new THREE.Vector3(), link: new THREE.Vector3() };
  let baseBox = null, layout = "studio", builtFor = null;

  function setBase(box) { baseBox = box.clone(); tryBuild(); }
  function setLayout(name) { if (LAYOUTS[name] && name !== layout) { layout = name; tryBuild(); } }

  function onPi(gltf) {
    const root = gltf.scene;
    root.traverse((o) => {
      if (!o.isMesh) return;
      shadowy(o);
      const m = o.material;
      if (o.name.startsWith("PCB")) { m.color.set(0x1f7a3a); m.roughness = 0.5; m.metalness = 0.05; }
      else if (/USB|Ethernet|HDMI|Type_C|Wireless/.test(o.name)) { m.metalness = 0.85; m.roughness = 0.32; }
      else if (/PIN_HEADER/.test(o.name)) { m.metalness = 0.9; m.roughness = 0.3; }
      else { m.roughness = Math.max(m.roughness ?? 0.5, 0.4); }
    });
    root.rotation.x = Math.PI / 2; // GLB has the board in XY; lay it flat, components up
    root.position.y = 0.0032; // sit the through-hole leads on the floor
    board.add(root);
    tryBuild();
  }

  function tryBuild() {
    if (builtFor === layout || !baseBox || !board.children.length) return;
    builtFor = layout;
    const L = LAYOUTS[layout];
    if (cable) { group.remove(cable, pulse); cable.geometry.dispose(); pulse.geometry.dispose(); }
    board.scale.setScalar(L.scale);
    pi.scale.setScalar(1);
    const c = baseBox.getCenter(new THREE.Vector3());
    const size = baseBox.getSize(new THREE.Vector3());
    const rBase = Math.max(size.x, size.z) / 2;

    // header edge faces the lamp
    const [px, pz] = L.pos(c);
    pi.position.set(px, 0, pz);
    const toLamp = new THREE.Vector3(c.x - pi.position.x, 0, c.z - pi.position.z).normalize();
    pi.rotation.y = Math.atan2(-toLamp.x, -toLamp.z); // local -z -> towards the lamp
    pi.updateMatrixWorld(true);

    // endpoints
    const p0 = board.localToWorld(plugOut.clone());
    const out = toLamp.clone();
    const toPi = toLamp.clone().negate();
    const side = new THREE.Vector3(-toPi.z, 0, toPi.x); // perpendicular on the floor
    const exitDir = toPi.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.35).normalize();
    const exitH = Math.min(0.016, size.y * 0.35);
    const q0 = new THREE.Vector3(c.x, exitH, c.z).addScaledVector(exitDir, rBase * 0.96);
    grommet.position.copy(q0);
    grommet.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), exitDir);

    const span = p0.distanceTo(q0);
    const pts = [
      p0,
      p0.clone().addScaledVector(out, 0.022),
      p0.clone().addScaledVector(out, 0.05).setY(R + 0.002),
      p0.clone().lerp(q0, 0.38).addScaledVector(side, span * 0.12).setY(R),
      p0.clone().lerp(q0, 0.7).addScaledVector(side, -span * 0.08).setY(R),
      q0.clone().addScaledVector(exitDir, 0.05).setY(R + 0.001),
      q0.clone().addScaledVector(exitDir, 0.018).setY(exitH * 0.75),
      q0.clone().addScaledVector(exitDir, -0.004),
    ];
    const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal", 0.5);
    const geo = new THREE.TubeGeometry(curve, SEGS, R, RADIAL, false);
    cable = shadowy(new THREE.Mesh(geo, cableMat));
    const pgeo = new THREE.TubeGeometry(curve, SEGS, R * 1.12, RADIAL, false);
    pulse = new THREE.Mesh(pgeo, pulseMat);
    pulseTex.repeat.set(Math.max(2, Math.round(curve.getLength() / 0.12)), 1);
    group.add(cable, pulse);
    segTotal = geo.index.count;

    anchors.pi.copy(pi.position).add(new THREE.Vector3(...L.tag));
    anchors.link.copy(pi.position).setY(0.02 * L.scale);
    anchors.cable.copy(curve.getPoint(0.55)).add(new THREE.Vector3(0, 0.035, 0));
    applyDraw();
  }

  function applyDraw() {
    if (!cable) return;
    const segs = Math.floor(SEGS * state.draw);
    const n = segs * RADIAL * 6;
    cable.geometry.setDrawRange(0, n); pulse.geometry.setDrawRange(0, n);
    grommet.visible = state.draw > 0.98;
  }

  function update(dt) {
    group.visible = state.on > 0.001;
    if (!group.visible) return;
    const s = 0.6 + 0.4 * state.on;
    pi.scale.setScalar(s);
    applyDraw();
    pulseTex.offset.x -= dt * state.speed;   // pulses run Pi -> lamp
    pulseMat.opacity = state.pulse * state.draw;
  }

  return { group, state, anchors, onPi, setBase, setLayout, update };
}
