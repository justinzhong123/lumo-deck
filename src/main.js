// Lumo web deck: three.js lamp + GSAP slide transitions
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { gsap } from "gsap";
import { buildDesk, buildLink } from "./desk.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

const D2R = Math.PI / 180;

// ---------- poses (degrees), same joints as the proposal's 5 servos ----------
const POSES = {
  rest:     { base_yaw: 0, shoulder: 0, elbow: 0, head_pan: 0, head_tilt: 0 },
  sleep:    { base_yaw: 0, shoulder: -25, elbow: -14, head_pan: 0, head_tilt: -42 },
  look_up:  { base_yaw: 0, shoulder: 4, elbow: 14, head_pan: 0, head_tilt: 28 },
  work:     { base_yaw: 0, shoulder: 10, elbow: -4, head_pan: 0, head_tilt: -8 },
  near:     { base_yaw: 0, shoulder: 40, elbow: -52, head_pan: 0, head_tilt: -12 },
  face_cam: { base_yaw: 0, shoulder: 0, elbow: 12, head_pan: 0, head_tilt: 30 },
  hero:     { base_yaw: 0, shoulder: 2, elbow: 6, head_pan: 0, head_tilt: 12 },
  curious:  { base_yaw: 0, shoulder: 6, elbow: 10, head_pan: 18, head_tilt: 20 },
};
const AXES = { base_yaw: [0, 1, 0], shoulder: [1, 0, 0], elbow: [1, 0, 0], head_pan: [0, 1, 0], head_tilt: [1, 0, 0] };

// ---------- renderer / scene ----------
const canvas = document.getElementById("stage");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const BG = new THREE.Color("#ffffff");
const scene = new THREE.Scene();
scene.background = BG.clone();
scene.fog = new THREE.Fog(BG.clone(), 4.5, 11);

const camera = new THREE.PerspectiveCamera(28, 1, 0.01, 50);
// camera is driven by spherical params around a target; sx/sy = where the target sits on screen (0..1)
const cam = { tx: 0.1, ty: 0.1, tz: 0, az: 28, el: 30, d: 2.5, fov: 28, sx: 0.66, sy: 0.5, drift: 0 };
const camTarget = new THREE.Vector3();
let freeView = false;
function placeCamera() {
  if (freeView) return;
  const t = performance.now() / 1000;
  const az = (cam.az + cam.drift * Math.sin(t * 0.35)) * D2R, el = cam.el * D2R;
  camTarget.set(cam.tx, cam.ty, cam.tz);
  camera.position.set(
    cam.tx + cam.d * Math.cos(el) * Math.sin(az),
    cam.ty + cam.d * Math.sin(el),
    cam.tz + cam.d * Math.cos(el) * Math.cos(az));
  camera.up.set(0, 1, 0);
  if (cam.el > 85) camera.up.set(-Math.sin(az), 0, -Math.cos(az));
  camera.lookAt(camTarget);
  if (camera.fov !== cam.fov) { camera.fov = cam.fov; camera.updateProjectionMatrix(); }
}
function applyViewOffset() {
  const w = window.innerWidth, h = window.innerHeight;
  camera.setViewOffset(w, h, (0.5 - cam.sx) * w, (0.5 - cam.sy) * h, w, h);
}

const hemi = new THREE.HemisphereLight(0xffffff, 0xdedee6, 1.6);
scene.add(hemi);
const key = new THREE.DirectionalLight(0xffffff, 1.8);
key.position.set(-1.2, 2.4, 1.6);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.camera.left = -1; key.shadow.camera.right = 1; key.shadow.camera.top = 1; key.shadow.camera.bottom = -1;
key.shadow.radius = 6; key.shadow.bias = -0.0005;
scene.add(key);
const rimL = new THREE.DirectionalLight(0xdfe8ff, 0.8);
rimL.position.set(1.5, 1.2, -1.5);
scene.add(rimL);

const desk = buildDesk(scene);
let roomSet = null;
// studio floor for keynote-style product shots
const studioMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.38, metalness: 0.0 });
const studio = new THREE.Mesh(new THREE.CircleGeometry(12, 96), studioMat);
studio.rotation.x = -Math.PI / 2; studio.position.y = -0.0005; studio.receiveShadow = true;
scene.add(studio);
const link = buildLink(scene);

// lamp stands at the back right of the desk, facing the notebook
const LAMP_POS = new THREE.Vector3(0.36, 0, -0.2);
const holder = new THREE.Group();
holder.position.copy(LAMP_POS);
holder.rotation.y = 170 * D2R;
scene.add(holder);

const lamp = {
  ready: false, joints: {}, rest: {}, axisLocal: {},
  angles: { ...POSES.rest },      // current target angles (tweened)
  extra: { breathe: 0, follow: 0 },
  state: { light: 0.0, eyes: 0.0, warmth: 0.6, beam: 0.62 },
  spot: null, bulbMat: null, eyeMat: null,
};

function applyAngles() {
  if (!lamp.ready) return;
  const t = performance.now() / 1000;
  const breathe = Math.sin(t * 1.6) * 1.6 * lamp.extra.breathe;
  for (const name of Object.keys(AXES)) {
    const node = lamp.joints[name];
    let deg = lamp.angles[name];
    if (name === "head_tilt") deg += breathe;
    if (name === "elbow") deg += breathe * 0.4;
    const q = new THREE.Quaternion().setFromAxisAngle(lamp.axisLocal[name], deg * D2R);
    node.quaternion.copy(lamp.rest[name]).multiply(q);
  }
}

function applyLight() {
  if (!lamp.ready) return;
  const { light, eyes, warmth } = lamp.state;
  const c = new THREE.Color().setRGB(0.85 + 0.15 * warmth, 0.93 - 0.17 * warmth, 1.0 - 0.48 * warmth);
  lamp.spot.color.copy(c);
  lamp.spot.intensity = light * 26;
  lamp.spot.angle = lamp.state.beam;
  lamp.bulbMat.emissive.copy(c);
  lamp.bulbMat.emissiveIntensity = 0.15 + light * 2.2;
  lamp.eyeMat.emissiveIntensity = eyes * 2.5;
}

function b64ToBuffer(b64) {
  const bin = atob(b64); const n = bin.length; const u = new Uint8Array(n);
  for (let i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
  return u.buffer;
}

function loadLamp() {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  // scene set: computer desk, notebook, pen, study room (from the team's USDZ files)
  const onSet = (gltf) => {
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      let room = false; for (let p = o; p; p = p.parent) if (/^(Room_|Set_Room)/.test(p.name)) room = true;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      if (room) { roomMeshes.push(o); o.castShadow = false; o.receiveShadow = true; mats.forEach((m) => { m.side = THREE.FrontSide; }); }
      else { o.castShadow = true; o.receiveShadow = true; }
    });
    scene.add(gltf.scene); roomSet = gltf.scene; roomSet.visible = envName === "room";
    gltf.scene.updateMatrixWorld(true);
    for (const m of roomMeshes) {
      m.userData.box = new THREE.Box3().setFromObject(m);
      const sz = m.userData.box.getSize(new THREE.Vector3());
      // never hide the floor (big, thin, below the desk)
      m.userData.floor = sz.y < 0.08 && sz.x * sz.z > 2 && m.userData.box.max.y < -0.6;
    }
  };
  if (window.LUMO_SET_B64) loader.parse(b64ToBuffer(window.LUMO_SET_B64), "", onSet, console.error);
  else loader.load("assets/set.glb", onSet, undefined, console.error);
  const onLoad = (gltf) => {
    const root = gltf.scene;
    root.traverse((o) => {
      if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
    });
    holder.add(root);
    root.updateMatrixWorld(true);
    for (const name of Object.keys(AXES)) {
      const node = root.getObjectByName(name);
      lamp.joints[name] = node;
      lamp.rest[name] = node.quaternion.clone();
      const wq = node.getWorldQuaternion(new THREE.Quaternion());
      lamp.axisLocal[name] = new THREE.Vector3(...AXES[name]).applyQuaternion(wq.invert()).normalize();
    }
    // materials
    root.traverse((o) => {
      if (!o.isMesh) return;
      const m = o.material;
      if (m.name === "Material_001") { m.emissive = new THREE.Color(1, 0.9, 0.75); lamp.bulbMat = m; lamp.bulbMesh = o; }
      if (m.name === "Lumo_Eyes") { m.emissive = new THREE.Color(0.7, 0.86, 1.0); lamp.eyeMat = m; }
      if (m.name === "Plastic_Blue_16") { m.roughness = 0.42; m.metalness = 0.0; }
    });
    // spotlight inside the shade, aimed from the head pivot through the bulb
    const head = lamp.joints.head_tilt;
    const pivotW = head.getWorldPosition(new THREE.Vector3());
    const bulbBox = new THREE.Box3().setFromObject(lamp.bulbMesh);
    const bulbW = bulbBox.getCenter(new THREE.Vector3());
    const dirW = bulbW.clone().sub(pivotW).normalize();
    const spot = new THREE.SpotLight(0xffffff, 0, 3, 0.62, 0.45, 1.2);
    spot.castShadow = true; spot.shadow.mapSize.set(1024, 1024); spot.shadow.bias = -0.0008; spot.shadow.camera.near = 0.02;
    const spotPosW = bulbW.clone().add(dirW.clone().multiplyScalar(0.03));
    head.add(spot); head.add(spot.target);
    spot.position.copy(head.worldToLocal(spotPosW.clone()));
    spot.target.position.copy(head.worldToLocal(bulbW.clone().add(dirW.multiplyScalar(1.0))));
    lamp.spot = spot;
    lamp.ready = true;
    applyAngles(); applyLight();
    document.body.classList.add("lamp-ready");
    goTo(current, true);
  };
  if (window.LUMO_GLB_B64) loader.parse(b64ToBuffer(window.LUMO_GLB_B64), "", onLoad, console.error);
  else loader.load("assets/lumo.glb", onLoad, undefined, console.error);
}

// ---------- dollhouse: hide room parts between the camera and the desk ----------
const roomMeshes = [];
const OCC_PTS = [[-0.5, 0.02, -0.32], [0.7, 0.02, -0.32], [-0.5, 0.02, 0.32], [0.7, 0.02, 0.32], [0.1, 0.3, 0], [0.36, 0.5, -0.1]].map((a) => new THREE.Vector3(...a));
const ray = new THREE.Ray(), hit = new THREE.Vector3();
function updateOcclusion() {
  if (!roomMeshes.length) return;
  const cp = camera.position;
  const pts = [...OCC_PTS, camTarget];
  for (const m of roomMeshes) {
    if (m.userData.floor) { m.visible = true; continue; }
    const box = m.userData.box;
    if (box.containsPoint(cp)) { m.visible = false; continue; }
    let block = false;
    for (const p of pts) {
      ray.origin.copy(cp); ray.direction.copy(p).sub(cp);
      const len = ray.direction.length(); ray.direction.divideScalar(len);
      if (ray.intersectBox(box, hit) && hit.distanceTo(cp) < len - 0.02 && !box.containsPoint(p)) { block = true; break; }
    }
    m.visible = !block;
  }
}

// ---------- layout helpers ----------
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  applyViewOffset();
}
window.addEventListener("resize", resize);
const v3 = new THREE.Vector3();
function headPos() { return lamp.ready ? lamp.joints.head_tilt.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(0.3, 0.4, 0); }

// ---------- animations ----------
let loop = null; // active personality / demo timeline
function stopLoop() { if (loop) { loop.kill(); loop = null; } lamp.extra.follow = 0; }
function poseTo(name, dur = 1.1, extra = {}, ease = "power3.inOut") {
  const p = { ...POSES[name], ...extra };
  return gsap.to(lamp.angles, { ...p, duration: dur, ease, overwrite: "auto" });
}
function lightTo(s, dur = 0.8) { return gsap.to(lamp.state, { ...s, duration: dur, ease: "power2.out", overwrite: "auto" }); }

const ACTS = {
  wake() {
    stopLoop();
    gsap.set(lamp.angles, POSES.sleep); gsap.set(lamp.state, { light: 0, eyes: 0 });
    loop = gsap.timeline()
      .to(lamp.angles, { ...POSES.hero, head_tilt: 18, duration: 1.6, ease: "back.out(1.4)" }, 0.4)
      .to(lamp.state, { eyes: 1, duration: 0.4 }, 0.5)
      .to(lamp.state, { light: 1, duration: 1.2 }, 0.9);
  },
  nuzzle() { // 撒嬌
    stopLoop();
    loop = gsap.timeline({ onComplete: () => poseTo("curious", 1.2) })
      .to(lamp.angles, { ...POSES.near, duration: 1.1, ease: "power3.inOut" })
      .to(lamp.state, { light: 0.7, eyes: 1, warmth: 0.9, duration: 0.6 }, 0)
      .to(lamp.angles, { head_pan: 14, head_tilt: -16, duration: 0.35, ease: "sine.inOut", yoyo: true, repeat: 5 })
      .to(lamp.angles, { head_pan: -14, duration: 0.35, ease: "sine.inOut", yoyo: true, repeat: 3 })
      .to(lamp.state, { eyes: 0, duration: 0.08, yoyo: true, repeat: 3 }, 1.4);
  },
  playful() { // 頑皮
    stopLoop();
    const t = { a: 0 };
    loop = gsap.timeline({ onComplete: () => poseTo("work", 0.8) })
      .to(lamp.angles, { ...POSES.work, duration: 0.7 })
      .to(lamp.state, { light: 1, eyes: 1, warmth: 0.4, duration: 0.4 }, 0)
      .to(t, { a: Math.PI * 4, duration: 3.2, ease: "none", onUpdate: () => {
        lamp.angles.base_yaw = 16 * Math.cos(t.a) - 16 * 0; lamp.angles.head_tilt = -8 + 9 * Math.sin(t.a);
      } })
      .to(lamp.angles, { base_yaw: -30, head_pan: -20, duration: 0.25, ease: "power4.out" })
      .to(lamp.angles, { base_yaw: 25, head_pan: 15, duration: 0.3, ease: "power4.out" });
  },
  tsundere() { // 傲嬌
    stopLoop();
    loop = gsap.timeline()
      .to(lamp.angles, { ...POSES.face_cam, duration: 0.9 })
      .to(lamp.state, { light: 0.25, eyes: 1, warmth: 0.6, duration: 0.5 }, 0)
      .to(lamp.angles, { base_yaw: 30, head_pan: 60, head_tilt: 20, duration: 0.6, ease: "power4.out" }, "+=0.4")
      .to(lamp.state, { eyes: 0.4, duration: 0.3 }, "<")
      .to({}, { duration: 1.3 })
      .to(lamp.angles, { base_yaw: 16, head_pan: 22, head_tilt: 26, duration: 1.4, ease: "sine.inOut" })
      .to(lamp.state, { eyes: 1, duration: 0.3 }, "-=0.3")
      .to(lamp.angles, { base_yaw: 26, head_pan: 50, duration: 0.25, ease: "power3.out" }, "+=0.5");
  },
  mom() { // 媽媽
    stopLoop();
    loop = gsap.timeline()
      .to(lamp.angles, { ...POSES.look_up, duration: 0.9 })
      .to(lamp.state, { light: 1, eyes: 1, warmth: 1, duration: 0.6 }, 0)
      .to(lamp.angles, { head_tilt: 6, duration: 0.3, ease: "sine.inOut", yoyo: true, repeat: 3 })
      .to(lamp.state, { light: 0.25, duration: 2.0 }, "-=0.4")
      .to(lamp.angles, { ...POSES.hero, head_tilt: 16, duration: 1.2 }, "<");
  },
  joint(name) { // wiggle one servo
    stopLoop();
    const base = lamp.angles[name];
    const amp = name === "base_yaw" || name === "head_pan" ? 35 : 18;
    loop = gsap.timeline()
      .to(lamp.angles, { [name]: base + amp, duration: 0.5, ease: "power2.inOut" })
      .to(lamp.angles, { [name]: base - amp, duration: 0.9, ease: "power2.inOut" })
      .to(lamp.angles, { [name]: base, duration: 0.6, ease: "power2.inOut" });
  },
  focus() { // 助手：轉向筆記本、收束光束
    stopLoop();
    loop = gsap.timeline()
      .to(lamp.angles, { ...POSES.work, duration: 1.0, ease: "power3.inOut" })
      .to(lamp.state, { light: 0.7, eyes: 1, warmth: 0.5, beam: 0.62, duration: 0.6 }, 0)
      .to(lamp.angles, { head_pan: -10, head_tilt: -14, duration: 1.2, ease: "power2.inOut" }, 1.0)
      .to(lamp.state, { beam: 0.36, light: 1.25, duration: 1.2, ease: "power2.inOut" }, 1.2);
  },
  modes() { // 互動模式：光斑移動、縮放
    stopLoop();
    gsap.to(lamp.state, { light: 1, eyes: 1, duration: 0.6 });
    loop = gsap.timeline({ repeat: -1, delay: 0.6 })
      .to(lamp.angles, { ...POSES.work, head_pan: 0, duration: 1.2, ease: "power2.inOut" })
      .to(lamp.state, { beam: 0.62, warmth: 0.8, duration: 1.2 }, "<")
      .to(lamp.angles, { base_yaw: -18, head_pan: -12, duration: 1.6, ease: "sine.inOut" }, "+=0.6")
      .to(lamp.state, { beam: 0.38, warmth: 0.3, duration: 1.6 }, "<")
      .to(lamp.angles, { base_yaw: 16, head_pan: 10, head_tilt: -2, duration: 1.8, ease: "sine.inOut" }, "+=0.6")
      .to(lamp.state, { beam: 0.75, warmth: 0.6, duration: 1.8 }, "<")
      .to(lamp.angles, { base_yaw: 0, head_pan: 0, duration: 1.2, ease: "sine.inOut" }, "+=0.6");
  },
  wiggle() { // 寵物：側傾、輕晃、轉開再回頭
    stopLoop();
    gsap.to(lamp.state, { light: 0.6, eyes: 1, beam: 0.62, duration: 0.6 });
    loop = gsap.timeline({ repeat: -1, repeatDelay: 1.2, delay: 0.8 })
      .to(lamp.angles, { head_pan: 16, head_tilt: 24, duration: 0.5, ease: "sine.inOut" })
      .to(lamp.angles, { head_pan: -10, duration: 0.35, ease: "sine.inOut", yoyo: true, repeat: 3 })
      .to(lamp.angles, { base_yaw: 28, head_pan: 40, duration: 0.5, ease: "power3.out" }, "+=0.6")
      .to(lamp.angles, { base_yaw: 0, head_pan: 8, head_tilt: 20, duration: 1.0, ease: "sine.inOut" }, "+=0.8");
  },
  sleep() { // 結語：低頭、燈光漸暗
    stopLoop();
    loop = gsap.timeline({ delay: 0.8 })
      .to(lamp.angles, { ...POSES.sleep, duration: 3.2, ease: "sine.inOut" })
      .to(lamp.state, { light: 0, eyes: 0.15, duration: 3.0, ease: "sine.inOut" }, 0.3);
  },
  helper() { // 得力助手：挺直、轉向新物品、冷白光亮一下
    stopLoop();
    loop = gsap.timeline()
      .to(lamp.angles, { base_yaw: 0, shoulder: -6, elbow: 22, head_pan: 0, head_tilt: 34, duration: 0.5, ease: "back.out(2)" })
      .to(lamp.state, { light: 0.3, eyes: 1, warmth: 0, duration: 0.3 }, 0)
      .to(lamp.angles, { base_yaw: -28, shoulder: 10, elbow: -4, head_pan: -10, head_tilt: -10, duration: 0.9, ease: "power3.inOut" }, "+=0.3")
      .to(lamp.state, { light: 1.4, beam: 0.45, duration: 0.25 }, "-=0.2")
      .to(lamp.state, { light: 0.9, duration: 0.8 });
  },
  nod() {
    stopLoop();
    loop = gsap.timeline({ delay: 0.6 })
      .to(lamp.angles, { head_tilt: 2, duration: 0.35, ease: "sine.inOut", yoyo: true, repeat: 1 });
  },
  follow() { // 追光 demo: head follows the pointer
    stopLoop();
    lamp.extra.follow = 1;
    poseTo("work", 0.8);
    lightTo({ light: 1, eyes: 1, warmth: 0.7 });
  },
};

// pointer follow
const qYaw = gsap.quickTo(lamp.angles, "base_yaw", { duration: 0.5, ease: "power3" });
const qTilt = gsap.quickTo(lamp.angles, "head_tilt", { duration: 0.5, ease: "power3" });
const qShoulder = gsap.quickTo(lamp.angles, "shoulder", { duration: 0.6, ease: "power3" });
window.addEventListener("pointermove", (e) => {
  if (!lamp.extra.follow) return;
  const nx = e.clientX / window.innerWidth - 0.5, ny = e.clientY / window.innerHeight - 0.5;
  qYaw(-nx * 70); qTilt(-14 - ny * 26); qShoulder(10 + ny * 14);
});

// ---------- camera shots (from the team's 簡報鏡頭 script) ----------
const LAMP_MID = [LAMP_POS.x, 0.24, LAMP_POS.z];
const SHOTS = {
  // dark / light studio (lamp alone)
  hero:     { from: { t: LAMP_MID, az: 0, el: 2, d: 3.4 }, t: LAMP_MID, az: 18, el: 4, d: 2.9, sx: 0.5, sy: 0.78, dur: 3.2 },
  concept:  { from: { t: LAMP_MID, az: 85, el: 6, d: 1.9 }, t: LAMP_MID, az: 38, el: 6, d: 1.75, sx: 0.72, sy: 0.5, dur: 3.0 },
  lens:     { t: "head", az: 8, el: 6, d: 1.5, sx: 0.74, sy: 0.42, drift: 5, dur: 2.4 },
  cost:     { t: [LAMP_POS.x, 0.25, LAMP_POS.z], az: 62, el: -2, d: 1.45, sx: 0.76, sy: 0.5, drift: 7, dur: 2.2 },
  modes:    { t: LAMP_MID, az: 0, el: 6, d: 2.2, sx: 0.72, sy: 0.5, dur: 2.4 },
  pet1:     { t: LAMP_MID, az: 25, el: 4, d: 2.0, sx: 0.7, sy: 0.5, dur: 2.4 },
  pet2:     { t: LAMP_MID, az: -28, el: 5, d: 1.7, sx: 0.72, sy: 0.5, dur: 2.4 },
  outro:    { from: { t: LAMP_MID, az: 82, el: 6, d: 1.8 }, t: LAMP_MID, az: 70, el: 6, d: 3.7, sx: 0.5, sy: 0.72, dur: 4.0 },
  flat:     { t: LAMP_MID, az: 30, el: 8, d: 2.2, sx: 0.8, sy: 0.5, dur: 2.0 },
  // study room
  pain:     { t: [0.08, 0.08, 0.02], az: 24, el: 30, d: 2.7, sx: 0.68, sy: 0.52, dur: 2.4 },
  mqtt:     { t: [0.14, 0, 0.0], az: 0, el: 89.5, d: 3.3, sx: 0.68, sy: 0.5, dur: 2.4, link: 1 },
  flow:     { from: { t: [LAMP_POS.x, 0.05, LAMP_POS.z], az: 40, el: 6, d: 1.0 }, t: [0.12, 0.16, -0.06], az: 34, el: 10, d: 2.1, sx: 0.74, sy: 0.5, dur: 3.2, link: 1 },
  assist:   { t: "head", az: 70, el: 8, d: 1.15, sx: 0.72, sy: 0.4, dur: 2.4 },
  scenes:   { from: { t: [0.3, 0.05, 0.05], az: 10, el: 80, d: 2.4 }, t: [0.3, 0.16, 0.02], az: 22, el: 30, d: 1.75, sx: 0.72, sy: 0.52, dur: 3.0 },
  team:     { t: [0.08, 0.08, 0.02], az: 24, el: 30, d: 2.7, sx: 0.7, sy: 0.52, dur: 2.6, free: 1 },
};
function resolveT(t) { return t === "head" ? headPos().toArray() : t; }
let shotTl = null;
function runShot(sh, instant) {
  if (shotTl) shotTl.kill();
  const to = (o) => { const [tx, ty, tz] = resolveT(o.t); return { tx, ty, tz, az: o.az, el: o.el, d: o.d }; };
  const end = { ...to(sh), sx: sh.sx ?? 0.5, sy: sh.sy ?? 0.5, drift: sh.drift || 0, fov: sh.fov || 28 };
  // keep azimuth travel short
  const da = ((end.az - cam.az) % 360 + 540) % 360 - 180; end.az = cam.az + da;
  gsap.to(holder.rotation, { y: (sh.yaw ?? 170) * D2R, duration: instant ? 0 : (sh.dur || 2), ease: "power2.inOut" });
  if (instant) { Object.assign(cam, end); applyViewOffset(); if (sh.free) setFree(true); return; }
  shotTl = gsap.timeline({ onUpdate: applyViewOffset, onComplete: () => { if (sh.free) setFree(true); } });
  if (sh.from) {
    const f = to(sh.from);
    shotTl.to(cam, { ...f, sx: end.sx, sy: end.sy, drift: 0, duration: 1.0, ease: "power2.inOut" })
      .to(cam, { ...end, duration: sh.dur || 2, ease: "sine.inOut" });
  } else {
    shotTl.to(cam, { ...end, duration: sh.dur || 2, ease: "power2.inOut" });
  }
}
const controls = new OrbitControls(camera, canvas);
controls.enabled = false; controls.enableDamping = true; controls.minDistance = 0.5; controls.maxDistance = 4;
controls.maxPolarAngle = Math.PI * 0.49;
const freeHint = document.getElementById("freeHint");
function setFree(on) {
  if (on === freeView) return;
  if (on) placeCamera();
  freeView = on; controls.enabled = on;
  document.body.classList.toggle("free", on);
  if (on) { controls.target.copy(camTarget); controls.update(); }
  else {
    // hand the camera back to the shot system from wherever the user left it
    const off = camera.position.clone().sub(controls.target);
    const d = off.length();
    cam.tx = controls.target.x; cam.ty = controls.target.y; cam.tz = controls.target.z;
    cam.d = d; cam.el = Math.asin(off.y / d) / D2R; cam.az = Math.atan2(off.x, off.z) / D2R;
  }
}

// ---------- environments: dark studio / light studio / study room ----------
const ENVS = {
  dark:  { bg: "#ffffff", floor: "#ffffff", hemi: 1.5, key: 1.7, rim: 0.8, fogN: 3.5, fogF: 9 },
  light: { bg: "#ffffff", floor: "#ffffff", hemi: 1.5, key: 1.7, rim: 0.8, fogN: 3.5, fogF: 9 },
  room:  { bg: "#ffffff", floor: "#ffffff", hemi: 1.6, key: 1.8, rim: 0.8, fogN: 4.5, fogF: 11 },
};
let envName = "light";
function applyEnv(name, instant) {
  const e = ENVS[name] || ENVS.dark;
  const swap = () => {
    envName = name;
    if (roomSet) roomSet.visible = name === "room";
    desk.group.visible = name === "room";
    studio.visible = true;
    studio.position.y = name === "room" ? -0.745 : -0.0005;
    studioMat.color.set(e.floor);
    scene.background.set(e.bg); scene.fog.color.set(e.bg); scene.fog.near = e.fogN; scene.fog.far = e.fogF;
    hemi.intensity = e.hemi; key.intensity = e.key; rimL.intensity = e.rim;
    rimL.color.set(name === "dark" ? "#9db8ff" : "#dfe8ff");
  };
  document.body.dataset.env = name;
  if (instant || name === envName) { swap(); return; }
  gsap.timeline()
    .to(canvas, { opacity: 0, duration: 0.35, ease: "power2.in" })
    .add(swap)
    .to(canvas, { opacity: canvasOn ? 1 : 0, duration: 0.7, ease: "power2.out" }, "+=0.15");
}
let canvasOn = true;

// ---------- slides ----------
const slides = [...document.querySelectorAll(".slide")];
let current = Math.max(0, Math.min(slides.length - 1, (parseInt(location.hash.slice(1)) || 1) - 1));
const counter = document.getElementById("counter");
const bar = document.getElementById("bar");

function parseLamp(el) {
  // data-lamp="x:0.72 scale:1 yaw:200 pose:hero light:1 eyes:1 act:wake"
  const cfg = { x: 0.72, scale: 1, yaw: 205, pose: "hero", light: 0.6, eyes: 1, warmth: 0.6, show: 1, y: 0, act: "" };
  (el.dataset.lamp || "").split(/\s+/).filter(Boolean).forEach((kv) => {
    const [k, v] = kv.split(":"); cfg[k] = isNaN(+v) ? v : +v;
  });
  return cfg;
}

function goTo(i, instant = false) {
  i = Math.max(0, Math.min(slides.length - 1, i));
  const prev = slides[current];
  current = i;
  const el = slides[i];
  slides.forEach((s, k) => s.classList.toggle("active", k === i));
  history.replaceState(null, "", "#" + (i + 1));
  counter.textContent = `${i + 1} / ${slides.length}`;
  gsap.to(bar, { scaleX: (i + 1) / slides.length, duration: 0.6, ease: "power2.out" });
  // text entrance
  const items = el.querySelectorAll(".in");
  gsap.fromTo(items, { y: 36, opacity: 0, filter: "blur(6px)" }, { y: 0, opacity: 1, filter: "blur(0px)", duration: instant ? 0 : 1.0, stagger: 0.08, ease: "power3.out", delay: instant ? 0 : 0.25, clearProps: "filter" });
  el.querySelectorAll(".grow").forEach((b) => {
    gsap.fromTo(b, { scaleX: 0 }, { scaleX: 1, duration: 1.2, ease: "power3.out", delay: 0.4, transformOrigin: "left center" });
  });
  el.querySelectorAll("[data-count]").forEach((n) => {
    const to = parseFloat(n.dataset.count), dec = (n.dataset.count.split(".")[1] || "").length;
    const o = { v: 0 };
    gsap.to(o, { v: to, duration: 1.4, ease: "power2.out", delay: 0.3, onUpdate: () => (n.textContent = n.dataset.sep ? Math.round(o.v).toLocaleString("en-US") : o.v.toFixed(dec)) });
  });
  setFree(false);
  canvasOn = el.dataset.three !== "off";
  if ((el.dataset.env || "dark") === envName || instant) gsap.to(canvas, { opacity: canvasOn ? 1 : 0, duration: instant ? 0 : 0.6 });
  applyEnv(el.dataset.env || "dark", instant);
  const shot = SHOTS[el.dataset.shot] || SHOTS.flat;
  runShot(shot, instant);
  if (!lamp.ready) return;
  const c = parseLamp(el);
  stopLoop();
  const dur = instant ? 0 : 1.3;
  lamp.extra.breathe = c.act === "follow" ? 0 : 1;
  gsap.to(link.state, { on: shot.link ? 1 : 0, duration: instant ? 0 : 0.8 });
  gsap.to(lamp.state, { beam: 0.62, duration: dur || 0.01 });
  if (c.act && ACTS[c.act]) { ACTS[c.act](); }
  else { poseTo(c.pose, dur || 0.01); lightTo({ light: c.light, eyes: c.eyes, warmth: c.warmth }, dur || 0.01); }
  // video autoplay
  document.querySelectorAll("video").forEach((v) => { if (!el.contains(v)) v.pause(); });
}

function next() { goTo(current + 1); }
function prev() { goTo(current - 1); }
window.addEventListener("keydown", (e) => {
  if (document.getElementById("videoOverlay").classList.contains("open")) return;
  if (e.key === "v" || e.key === "V") { openVideo(); return; }
  if (["ArrowRight", "PageDown", " ", "Enter"].includes(e.key)) { e.preventDefault(); next(); }
  if (["ArrowLeft", "PageUp", "Backspace"].includes(e.key)) { e.preventDefault(); prev(); }
  if (e.key === "Home") goTo(0);
  if (e.key === "End") goTo(slides.length - 1);
  if (e.key === "f" || e.key === "F") { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); }
});
window.addEventListener("hashchange", () => { const n = (parseInt(location.hash.slice(1)) || 1) - 1; if (n !== current) goTo(n); });
document.getElementById("navNext").addEventListener("click", next);
document.getElementById("navPrev").addEventListener("click", prev);
document.querySelectorAll("[data-act]").forEach((b) => b.addEventListener("click", (e) => {
  e.stopPropagation();
  const [act, arg] = b.dataset.act.split(":");
  b.parentElement.querySelectorAll("[data-act]").forEach((x) => x.classList.remove("on"));
  b.classList.add("on");
  ACTS[act] && ACTS[act](arg);
}));

// ---------- render loop ----------
resize();
gsap.ticker.add(() => {
  applyAngles(); applyLight();
  if (freeView) controls.update(); else placeCamera();
  updateOcclusion();
  if (lamp.ready) link.update(headPos(), desk.laptopScreen.getWorldPosition(v3), performance.now() / 1000);
  renderer.render(scene, camera);
});
loadLamp();
goTo(current, true);
const overlay = document.getElementById("videoOverlay");
function openVideo() { overlay.classList.add("open"); const v = overlay.querySelector("video"); v.currentTime = 0; v.play().catch(() => {}); }
function closeVideo() { overlay.classList.remove("open"); overlay.querySelector("video").pause(); }
document.querySelectorAll("[data-video]").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); openVideo(); }));
overlay.addEventListener("click", (e) => { if (e.target === overlay) closeVideo(); });
window.addEventListener("keydown", (e) => { if (e.key === "Escape") closeVideo(); }, true);
window.__deck = { goTo, ACTS, lamp, slides, cam, setFree, holder, applyViewOffset, camPos: () => [camera.position.toArray(), controls.target.toArray(), freeView] };
