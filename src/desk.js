// Desk scene: tabletop, laptop, notebook, pen, mug. Units = metres, desk top at y = 0.
import * as THREE from "three";

function canvasTex(w, h, draw) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

function rrect(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

export function buildDesk(scene) {
  const out = {};
  const props = new THREE.Group(); scene.add(props); out.group = props;
  const shadowy = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };

  // laptop (open, facing +z where the user sits)
  const alu = new THREE.MeshStandardMaterial({ color: 0xd9dadf, roughness: 0.35, metalness: 0.6 });
  const laptop = new THREE.Group();
  const base = shadowy(new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.012, 0.215), alu));
  base.position.y = 0.006; laptop.add(base);
  const kbTex = canvasTex(512, 360, (g, w, h) => {
    g.fillStyle = "#cfd0d5"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#2b2b2e";
    for (let r = 0; r < 5; r++) for (let k = 0; k < 13; k++) { rrect(g, 30 + k * 35.5, 22 + r * 34, 30, 28, 4); g.fill(); }
    g.fillStyle = "#c4c5ca"; rrect(g, 150, 210, 212, 130, 10); g.fill();
  });
  const kb = new THREE.Mesh(new THREE.PlaneGeometry(0.29, 0.2), new THREE.MeshStandardMaterial({ map: kbTex, roughness: 0.6 }));
  kb.rotation.x = -Math.PI / 2; kb.position.y = 0.0122; laptop.add(kb);
  const hinge = new THREE.Group(); hinge.position.set(0, 0.012, -0.1075); laptop.add(hinge);
  const lid = shadowy(new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.21, 0.006), alu));
  lid.position.set(0, 0.105, -0.003); hinge.add(lid);
  const scrTex = canvasTex(1024, 680, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, "#1d2b52"); gr.addColorStop(1, "#3b5fc4");
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = "rgba(255,255,255,0.92)"; rrect(g, 70, 70, 560, 540, 24); g.fill();
    g.fillStyle = "#2856c8"; rrect(g, 110, 110, 220, 26, 8); g.fill();
    g.fillStyle = "#d2d2d7"; for (let i = 0; i < 9; i++) { rrect(g, 110, 170 + i * 44, 300 + (i * 67) % 160, 16, 6); g.fill(); }
    g.fillStyle = "rgba(255,255,255,0.18)"; rrect(g, 670, 70, 290, 250, 24); g.fill(); rrect(g, 670, 360, 290, 250, 24); g.fill();
    g.fillStyle = "#8fb0ff"; for (let i = 0; i < 6; i++) { const bh = 40 + ((i * 53) % 130); g.fillRect(700 + i * 42, 290 - bh, 26, bh); }
  });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.29, 0.19),
    new THREE.MeshStandardMaterial({ map: scrTex, emissive: 0xffffff, emissiveMap: scrTex, emissiveIntensity: 0.55, roughness: 0.25 }));
  screen.position.set(0, 0.105, 0.0005); hinge.add(screen);
  hinge.rotation.x = -0.32; // ~108° open
  laptop.position.set(-0.12, 0, 0.06); laptop.rotation.y = 0.18;
  props.add(laptop);
  out.laptop = laptop; out.laptopScreen = screen;

  // mug
  const mug = shadowy(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.036, 0.095, 32), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 })));
  mug.position.set(-0.42, 0.0475, -0.12); props.add(mug);
  const handle = shadowy(new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.006, 12, 24, Math.PI), mug.material));
  handle.rotation.z = -Math.PI / 2; handle.position.set(-0.38, 0.05, -0.12); props.add(handle);

  return out;
}

// glowing pulses travelling from the lamp head to the laptop (data link)
export function buildLink(scene) {
  const group = new THREE.Group(); scene.add(group);
  const mat = new THREE.MeshBasicMaterial({ color: 0x4f7dff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const lineMat = new THREE.LineBasicMaterial({ color: 0x4f7dff, transparent: true, opacity: 0 });
  const N = 18, dots = [];
  for (let i = 0; i < N; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 12, 8), mat); group.add(m); dots.push(m); }
  const lineGeo = new THREE.BufferGeometry().setFromPoints(new Array(48).fill(0).map(() => new THREE.Vector3()));
  const line = new THREE.Line(lineGeo, lineMat); group.add(line);
  const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3());
  const state = { on: 0 };
  function update(a, b, t) {
    curve.v0.copy(a); curve.v2.copy(b);
    curve.v1.copy(a).add(b).multiplyScalar(0.5); curve.v1.y = Math.max(a.y, b.y) + Math.min(0.3, a.distanceTo(b) * 0.4);
    const pts = curve.getPoints(47); lineGeo.setFromPoints(pts);
    dots.forEach((d, i) => {
      const u = ((t * 0.32 + i / N) % 1);
      d.position.copy(curve.getPoint(u));
      d.scale.setScalar(0.6 + 0.8 * Math.sin(u * Math.PI));
    });
    mat.opacity = 0.9 * state.on; lineMat.opacity = 0.25 * state.on;
    group.visible = state.on > 0.01;
  }
  return { state, update };
}
