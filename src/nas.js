// Home-lab mini NAS on the desk: runs Home Assistant + Mosquitto MQTT broker.
// Units = metres, desk top at y = 0, floor at y = -0.745. Front panel faces local +z.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

const W = 0.092, H = 0.13, D = 0.165;

function frontTexture() {
  const c = document.createElement("canvas"); c.width = 368; c.height = 520;
  const g = c.getContext("2d");
  g.fillStyle = "#1c1d21"; g.fillRect(0, 0, c.width, c.height);
  // two drive trays
  for (const x of [26, 190]) {
    g.fillStyle = "#2c2e34"; g.fillRect(x, 26, 152, 400);
    g.strokeStyle = "#3d4048"; g.lineWidth = 3; g.strokeRect(x + 1.5, 27.5, 149, 397);
    g.fillStyle = "#15161a";
    for (let i = 0; i < 18; i++) g.fillRect(x + 30, 60 + i * 17, 92, 7); // vent slots
    g.fillStyle = "#4a4d56"; g.fillRect(x + 46, 392, 60, 14); // tray latch
  }
  g.fillStyle = "#8a8d96"; g.font = "600 26px -apple-system, Helvetica, Arial, sans-serif";
  g.fillText("HOME LAB", 26, 482);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

export function buildNas(scene) {
  const group = new THREE.Group(); group.visible = false; scene.add(group);
  const body = new THREE.Group(); group.add(body);
  const shadowy = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };

  const shell = shadowy(new THREE.Mesh(new RoundedBoxGeometry(W, H, D, 4, 0.008),
    new THREE.MeshStandardMaterial({ color: 0x2a2b30, roughness: 0.45, metalness: 0.25 })));
  shell.position.y = H / 2; body.add(shell);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.01, H - 0.012),
    new THREE.MeshStandardMaterial({ map: frontTexture(), roughness: 0.6 }));
  face.position.set(0, H / 2, D / 2 + 0.0004); body.add(face);

  // status LEDs on the right edge of the face: power, LAN, disk 1, disk 2
  const leds = [];
  const ledGeo = new THREE.CircleGeometry(0.0021, 16);
  [0x43d17a, 0x4f8dff, 0x43d17a, 0x43d17a].forEach((col, i) => {
    const m = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: col, emissiveIntensity: 1.6 });
    const led = new THREE.Mesh(ledGeo, m);
    led.position.set(W / 2 - 0.0085, H - 0.022 - i * 0.011, D / 2 + 0.0008);
    body.add(led); leds.push(m);
  });
  // rubber feet so it sits on the desk, not in it
  const footGeo = new THREE.CylinderGeometry(0.007, 0.007, 0.003, 16);
  const footMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const f = new THREE.Mesh(footGeo, footMat); f.position.set(sx * (W / 2 - 0.014), 0.0015, sz * (D / 2 - 0.02)); group.add(f);
  }
  body.position.y = 0.003;

  // on the floor, away to the right of and behind the desk, angled towards the slide-10 camera
  group.position.set(1.12, -0.745, -0.3);
  group.rotation.y = 0.85;
  group.updateMatrixWorld(true);

  const port = new THREE.Vector3(0, H + 0.003, D * 0.18); // link lands on the top, near the front
  const anchor = new THREE.Vector3(0, H + 0.03, 0);

  function update(on, t) {
    group.visible = on > 0.01;
    if (!group.visible) return;
    body.scale.setScalar(0.85 + 0.15 * on);
    // LAN LED flickers with traffic, disk LEDs blink now and then
    leds[1].emissiveIntensity = 0.6 + 1.6 * (Math.sin(t * 23) > 0.2 ? 1 : 0.25);
    leds[2].emissiveIntensity = Math.sin(t * 5.3) > 0.85 ? 0.3 : 1.6;
    leds[3].emissiveIntensity = Math.sin(t * 4.1 + 1) > 0.9 ? 0.3 : 1.6;
  }

  return {
    group, update,
    portWorld: (v) => group.localToWorld(v.copy(port)),
    anchorWorld: (v) => group.localToWorld(v.copy(anchor)),
  };
}
