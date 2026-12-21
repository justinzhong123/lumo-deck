// Lumo web deck: three.js lamp + GSAP slide transitions
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { gsap } from "gsap";
import { buildDesk, buildLink } from "./desk.js";
import { buildRig } from "./rig.js";
import { buildNas } from "./nas.js";
import { buildPerson } from "./person.js";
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
const ASSIST_OFF_POSE = { base_yaw: 0, shoulder: 20, elbow: -42, head_pan: 0, head_tilt: 34 };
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
const rig = buildRig(scene);
const nas = buildNas(scene);
const person = buildPerson(scene);
const deskGlow = new THREE.PointLight(0xffeed8, 0, 0.85, 1.4);
scene.add(deskGlow);

// lamp stands at the back right of the desk, facing the notebook
const LAMP_POS = new THREE.Vector3(0.36, 0, -0.2);
const holder = new THREE.Group();
holder.position.copy(LAMP_POS);
holder.rotation.y = 170 * D2R;
scene.add(holder);

const lamp = {
  ready: false, joints: {}, rest: {}, axisLocal: {},
  angles: { ...POSES.rest },      // current target angles (tweened)
  extra: { breathe: 0, follow: 0, aimSpot: 0 },
  state: { light: 0.0, eyes: 0.0, warmth: 0.6, beam: 0.62, penumbra: 0.45 },
  fx: { rgb: 0, hue: 0, eyeR: 0.7, eyeG: 0.86, eyeB: 1.0 },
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

const followTarget = new THREE.Vector3(0.30, 0, 0.17);
const followTargetLocal = new THREE.Vector3();
const darkMix = { v: 0 };
const darkBgMix = { v: 0 };
const darkBg = new THREE.Color("#050508");
const darkFloor = new THREE.Color("#07070c");
const tmpColor = new THREE.Color();
const rgbColor = new THREE.Color();
const COOL_LIGHT = new THREE.Color(0.62, 0.84, 1.00);
const MID_LIGHT = new THREE.Color(0.98, 0.95, 0.90);
const WARM_LIGHT = new THREE.Color(1.00, 0.68, 0.32);
const lampColor = new THREE.Color();

const SCENE_AMBIENT_DEFAULT = 0.35; // 35%: dim room (darkMix ≈ 0.81), baseline lamp gain 1.0
const sceneAmbient = { v: SCENE_AMBIENT_DEFAULT, active: false };
function sceneAmbientDark(a) {
  return 1 - Math.pow(THREE.MathUtils.clamp(a, 0, 1), 1.6);
}
function sceneAmbientGain(a) {
  // Darker room -> stronger lamp compensation; brighter room -> dimmer lamp output
  return 0.06 + 1.49 * Math.pow(1 - THREE.MathUtils.clamp(a, 0, 1), 1.05);
}

function applyLight() {
  if (!lamp.ready) return;
  const { light, eyes, warmth } = lamp.state;
  const w = THREE.MathUtils.clamp(warmth, 0, 1);
  if (w <= 0.5) lampColor.copy(COOL_LIGHT).lerp(MID_LIGHT, w * 2);
  else lampColor.copy(MID_LIGHT).lerp(WARM_LIGHT, (w - 0.5) * 2);
  const c = lampColor;
  if (lamp.fx.rgb > 0.005) {
    rgbColor.setHSL(((lamp.fx.hue % 1) + 1) % 1, 1.0, 0.46);
    c.lerp(rgbColor, lamp.fx.rgb);
    lamp.eyeMat.emissive.setRGB(lamp.fx.eyeR, lamp.fx.eyeG, lamp.fx.eyeB).lerp(rgbColor, lamp.fx.rgb);
  } else {
    lamp.eyeMat.emissive.setRGB(lamp.fx.eyeR, lamp.fx.eyeG, lamp.fx.eyeB);
  }
  const dm = darkMix.v;
  const ambientScale = sceneAmbient.active ? sceneAmbientGain(sceneAmbient.v) : 1;
  const effectiveLight = light * ambientScale;
  lamp.spot.color.copy(c);
  lamp.spot.intensity = effectiveLight * THREE.MathUtils.lerp(26, 28, dm);
  lamp.spot.angle = lamp.state.beam;
  lamp.spot.penumbra = lamp.extra.follow > 0
    ? THREE.MathUtils.lerp(0.45, 0.78, dm)
    : (lamp.state.penumbra ?? 0.45);
  lamp.bulbMat.emissive.copy(c);
  const bulbFloor = sceneAmbient.active ? 0.15 * Math.min(1, ambientScale * 1.4) : 0.15;
  lamp.bulbMat.emissiveIntensity = bulbFloor + effectiveLight * THREE.MathUtils.lerp(2.2, 3.0, dm);
  lamp.eyeMat.emissiveIntensity = eyes * 2.5;
  if (lamp.extra.follow > 0 || lamp.extra.aimSpot > 0) {
    holder.updateMatrixWorld(true);
    lamp.spot.position.copy(lamp.followSpotPos);
    followTargetLocal.copy(followTarget);
    lamp.joints.head_tilt.worldToLocal(followTargetLocal);
    lamp.spot.target.position.copy(followTargetLocal);
    deskGlow.position.set(followTarget.x, 0.11, followTarget.z);
    deskGlow.color.copy(c);
    deskGlow.intensity = (lamp.extra.follow > 0 ? dm : Math.max(dm * 0.85, 0.22)) * effectiveLight * 0.16;
  } else {
    lamp.spot.position.copy(lamp.defaultSpotPos);
    lamp.spot.target.position.copy(lamp.defaultSpotTarget);
    deskGlow.intensity = 0;
  }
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
      if (m.name === "Material_001") { m.emissive = new THREE.Color(1, 0.9, 0.75); lamp.bulbMat = m; lamp.bulbMesh = o; o.castShadow = false; }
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
    spot.target.position.copy(head.worldToLocal(bulbW.clone().add(dirW.clone().multiplyScalar(1.0))));
    lamp.defaultSpotPos = spot.position.clone();
    lamp.defaultSpotTarget = spot.target.position.clone();
    lamp.followSpotPos = head.worldToLocal(bulbW.clone().add(dirW.clone().multiplyScalar(0.095)));
    lamp.baseWorldPos = lamp.joints.base_yaw.getWorldPosition(new THREE.Vector3());
    lamp.spot = spot;
    holder.updateMatrixWorld(true);
    rig.setBase(new THREE.Box3().setFromObject(root.getObjectByName("Lumo_Base")));
    lamp.ready = true;
    applyAngles(); applyLight();
    document.body.classList.add("lamp-ready");
    goTo(current, true);
  };
  if (window.RPI_GLB_B64) loader.parse(b64ToBuffer(window.RPI_GLB_B64), "", rig.onPi, console.error);
  else loader.load("assets/rpi4.glb", rig.onPi, undefined, console.error);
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
function resetLampFx(dur = 0.4) {
  gsap.to(lamp.fx, { rgb: 0, eyeR: 0.7, eyeG: 0.86, eyeB: 1.0, duration: dur, overwrite: "auto" });
}
function stopLoop() {
  if (loop) { loop.kill(); loop = null; }
  stopPomodoroTimer();
  lamp.extra.follow = 0;
  lamp.extra.aimSpot = 0;
  gsap.killTweensOf(lamp.fx);
  lamp.fx.rgb = 0;
  lamp.fx.eyeR = 0.7;
  lamp.fx.eyeG = 0.86;
  lamp.fx.eyeB = 1.0;
}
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
  nuzzle() { // 撒嬌：伸長靠近、左右輕蹭、暖橘色眨眼、「嗯～」
    stopLoop();
    setPetCard("nuzzle");
    setMoodTag("嗯～", "撒嬌 · 伸長輕蹭 · 暖橘色眨眼");
    gsap.to(lamp.fx, { rgb: 0, eyeR: 1.0, eyeG: 0.52, eyeB: 0.14, duration: 0.45, overwrite: "auto" });
    loop = gsap.timeline({ onComplete: () => poseTo("curious", 1.1) })
      .to(lamp.angles, { ...POSES.near, duration: 1.0, ease: "power3.inOut" })
      .to(lamp.state, { light: 0.95, eyes: 1, warmth: 0.94, beam: 0.65, penumbra: 0.55, duration: 0.55 }, 0)
      .to(lamp.angles, { head_pan: 18, head_tilt: -14, duration: 0.32, ease: "sine.inOut", yoyo: true, repeat: 5 })
      .to(lamp.angles, { head_pan: -16, head_tilt: -10, duration: 0.32, ease: "sine.inOut", yoyo: true, repeat: 3 })
      .to(lamp.state, { eyes: 0.05, duration: 0.09, yoyo: true, repeat: 5 }, 1.15);
  },
  playful() { // 頑皮：光斑畫圈、閃躲、彩色閃爍
    stopLoop();
    setPetCard("playful");
    setMoodTag("♪ ♫", "頑皮 · 光斑畫圈 · 彩色閃爍");
    const t = { a: 0 };
    gsap.set(lamp.fx, { hue: 0 });
    gsap.to(lamp.fx, { rgb: 1.0, duration: 0.3, overwrite: "auto" });
    loop = gsap.timeline({ onComplete: () => { resetLampFx(0.6); poseTo("work", 0.8); } })
      .to(lamp.angles, { ...POSES.work, duration: 0.55 })
      .to(lamp.state, { light: 1.05, eyes: 1, warmth: 0.35, beam: 0.48, penumbra: 0.35, duration: 0.35 }, 0)
      .to(lamp.fx, { hue: 3.6, duration: 3.9, ease: "none" }, 0.2)
      .to(t, { a: Math.PI * 4, duration: 3.0, ease: "none", onUpdate: () => {
        lamp.angles.base_yaw = 22 * Math.cos(t.a);
        lamp.angles.head_tilt = -8 + 11 * Math.sin(t.a);
        lamp.angles.head_pan = 12 * Math.sin(t.a);
      } }, 0.55)
      .to(lamp.angles, { base_yaw: -34, head_pan: -24, head_tilt: 6, duration: 0.24, ease: "power4.out" })
      .to(lamp.angles, { base_yaw: 30, head_pan: 22, head_tilt: -4, duration: 0.28, ease: "power4.out" })
      .to(lamp.angles, { base_yaw: -14, head_pan: -10, head_tilt: 12, duration: 0.35, ease: "back.out(2)" });
  },
  tsundere() { // 傲嬌：把頭轉開、眼睛半瞇、再偷偷轉回來看你、「哼」
    stopLoop();
    setPetCard("tsundere");
    setMoodTag("哼…", "傲嬌 · 轉頭偷瞄 · 眼睛半瞇");
    gsap.to(lamp.fx, { rgb: 0, eyeR: 0.66, eyeG: 0.72, eyeB: 1.0, duration: 0.4, overwrite: "auto" });
    loop = gsap.timeline()
      .to(lamp.angles, { ...POSES.face_cam, duration: 0.75 })
      .to(lamp.state, { light: 0.3, eyes: 1, warmth: 0.55, beam: 0.62, penumbra: 0.45, duration: 0.45 }, 0)
      .to(lamp.angles, { base_yaw: 34, head_pan: 62, head_tilt: 20, duration: 0.55, ease: "power4.out" }, "+=0.35")
      .to(lamp.state, { eyes: 0.32, duration: 0.25 }, "<")
      .to({}, { duration: 1.15 })
      .to(lamp.angles, { base_yaw: 14, head_pan: 18, head_tilt: 26, duration: 1.35, ease: "sine.inOut" })
      .to(lamp.state, { eyes: 1, duration: 0.3 }, "-=0.3")
      .to(lamp.angles, { base_yaw: 30, head_pan: 54, duration: 0.24, ease: "power3.out" }, "+=0.45")
      .to(lamp.state, { eyes: 0.38, duration: 0.2 }, "<");
  },
  mom() { // 媽媽：點頭催促、往後拉、柔和米白光漸暗、「該睡了」
    stopLoop();
    setPetCard("mom");
    setMoodTag("該睡了", "媽媽 · 點頭催促 · 柔和米白漸暗");
    gsap.to(lamp.fx, { rgb: 0, eyeR: 1.0, eyeG: 0.88, eyeB: 0.66, duration: 0.45, overwrite: "auto" });
    loop = gsap.timeline()
      .to(lamp.angles, { ...POSES.look_up, duration: 0.8 })
      .to(lamp.state, { light: 1.15, eyes: 1, warmth: 0.92, beam: 0.68, penumbra: 0.6, duration: 0.55 }, 0)
      .to(lamp.angles, { head_tilt: 4, duration: 0.28, ease: "sine.inOut", yoyo: true, repeat: 5 })
      .to(lamp.angles, { base_yaw: 0, shoulder: -10, elbow: 16, head_pan: 0, head_tilt: 18, duration: 1.2, ease: "power2.inOut" }, "-=0.2")
      .to(lamp.state, { light: 0.28, eyes: 0.65, warmth: 0.98, duration: 2.0, ease: "sine.inOut" }, "<");
  },
  joint(name) { // wiggle one servo
    stopLoop();
    gsap.timeline().to(rig.state, { speed: 0.8, pulse: 1, duration: 0.3 }).to(rig.state, { speed: 0.22, pulse: 0.55, duration: 0.8 }, "+=1.6");
    const rest = POSES.hero;
    const base = rest[name];
    const amp = name === "base_yaw" || name === "head_pan" ? 40 : 20;
    loop = gsap.timeline()
      .to(lamp.angles, { ...rest, duration: 0.3, ease: "power2.out" })
      .to(lamp.angles, { [name]: base + amp, duration: 0.5, ease: "power2.inOut" })
      .to(lamp.angles, { [name]: base - amp, duration: 0.9, ease: "power2.inOut" })
      .to(lamp.angles, { [name]: base, duration: 0.6, ease: "power2.inOut" });
  },
  sweep() { // 全軸巡檢：Pi 透過整合線依序驅動五顆舵機
    stopLoop();
    const rest = POSES.hero;
    loop = gsap.timeline({ onComplete: () => gsap.to(rig.state, { speed: 0.22, pulse: 0.55, duration: 0.6 }) })
      .to(rig.state, { speed: 0.9, pulse: 1, duration: 0.4 }, 0)
      .to(lamp.angles, { ...rest, duration: 0.4, ease: "power2.out" }, 0);
    for (const [name, amp] of [["base_yaw", 35], ["shoulder", 16], ["elbow", 18], ["head_tilt", 18], ["head_pan", 35]]) {
      loop.to(lamp.angles, { [name]: rest[name] + amp, duration: 0.42, ease: "power2.inOut" })
        .to(lamp.angles, { [name]: rest[name] - amp * 0.6, duration: 0.55, ease: "power2.inOut" })
        .to(lamp.angles, { [name]: rest[name], duration: 0.4, ease: "power2.inOut" });
    }
  },
  focus() { // 助手：轉向筆記本、收束光束
    stopLoop();
    lamp.extra.aimSpot = 1;
    gsap.to(followTarget, { x: 0.30, y: 0, z: 0.17, duration: 0.9, ease: "power2.out", overwrite: "auto" });
    loop = gsap.timeline()
      .to(lamp.angles, { ...POSES.work, duration: 1.0, ease: "power3.inOut" })
      .to(lamp.state, { light: 0.9, eyes: 1, warmth: 0.55, beam: 0.58, penumbra: 0.52, duration: 0.6 }, 0)
      .to(lamp.angles, { head_pan: -8, head_tilt: -14, duration: 1.1, ease: "power2.inOut" }, 0.9)
      .to(lamp.state, { beam: 0.44, light: 1.35, duration: 1.1, ease: "power2.inOut" }, 1.0);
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
  helper() { // 得力助手：挺直、轉向新物品、冷白光亮一下、「準備好了」
    stopLoop();
    setPetCard("helper");
    setMoodTag("準備好了", "得力助手 · 挺直轉向 · 冷白閃亮");
    gsap.to(lamp.fx, { rgb: 0, eyeR: 0.55, eyeG: 0.90, eyeB: 1.0, duration: 0.3, overwrite: "auto" });
    loop = gsap.timeline()
      .to(lamp.angles, { base_yaw: 0, shoulder: -6, elbow: 22, head_pan: 0, head_tilt: 34, duration: 0.5, ease: "back.out(2)" })
      .to(lamp.state, { light: 0.35, eyes: 1, warmth: 0, beam: 0.55, penumbra: 0.4, duration: 0.3 }, 0)
      .to(lamp.angles, { base_yaw: -28, shoulder: 10, elbow: -4, head_pan: -10, head_tilt: -10, duration: 0.85, ease: "power3.inOut" }, "+=0.28")
      .to(lamp.state, { light: 1.85, beam: 0.42, duration: 0.24 }, "-=0.2")
      .to(lamp.state, { light: 1.1, duration: 0.75 });
  },
  nod() {
    stopLoop();
    poseTo("hero", 0.9);
    lightTo({ light: 0.6, eyes: 1, warmth: 0.6, beam: 0.62, penumbra: 0.45 }, 0.8);
    loop = gsap.timeline({ delay: 0.95 })
      .to(lamp.angles, { head_tilt: 2, duration: 0.35, ease: "sine.inOut", yoyo: true, repeat: 1 });
  },
  assist_idle() { // #12 預設關燈待機（無人、燈光關閉、檯燈舉高不抬頭）
    stopLoop();
    setAssistCard("");
    lamp.extra.breathe = 0;
    gsap.killTweensOf(person.state);
    gsap.killTweensOf(lamp.angles);
    gsap.killTweensOf(lamp.state);
    gsap.set(person.state, { slide: 0, look: 0, work: 0 });
    gsap.set(lamp.angles, ASSIST_OFF_POSE);
    gsap.set(lamp.state, { light: 0, eyes: 0, warmth: 0.62, beam: 0.58, penumbra: 0.45 });
  },
  auto_on() { // 自動開燈：辦公椅上的人滑進來 -> 偵測入座 -> 漸亮到 500 lux
    stopLoop();
    setAssistCard("auto_on");
    setAssistDark(0.86, 0.7);
    runShot({ ...SHOTS.assist, dur: 1.1 }, false);
    lamp.extra.breathe = 1;
    gsap.killTweensOf(person.state);
    gsap.killTweensOf(lamp.angles);
    gsap.killTweensOf(lamp.state);
    gsap.set(person.state, { slide: 0, look: 0, work: 0 });
    gsap.set(lamp.angles, ASSIST_OFF_POSE);
    gsap.set(lamp.state, { light: 0, eyes: 0, warmth: 0.62, beam: 0.58, penumbra: 0.45 });
    loop = gsap.timeline()
      .to(person.state, { slide: 1, duration: 1.45, ease: "power3.out" }, 0.12)
      .to(lamp.angles, { base_yaw: -14, shoulder: 2, elbow: 14, head_pan: -8, head_tilt: 24, duration: 0.85, ease: "back.out(1.2)" }, 1.35)
      .to(lamp.state, { eyes: 1, duration: 0.35 }, 1.4)
      .to(person.state, { look: 1, duration: 0.45, ease: "power2.out" }, 1.5)
      .to(lamp.state, { light: 1.45, warmth: 0.62, beam: 0.56, duration: 1.15, ease: "power2.out" }, 2.1)
      .to(lamp.angles, { ...POSES.work, base_yaw: -6, head_pan: -8, head_tilt: -12, duration: 1.1, ease: "power2.inOut" }, 2.2)
      .to(person.state, { work: 1, look: 0.15, duration: 0.75, ease: "power2.inOut" }, 2.35);
  },
  auto_off() { // 自動關燈：辦公椅上的人滑出 -> 燈光慢慢暗下來 -> 檯燈舉高（不抬頭）
    stopLoop();
    setAssistCard("auto_off");
    setAssistDark(0.86, 0.7);
    runShot({ ...SHOTS.assist, dur: 1.1 }, false);
    lamp.extra.breathe = 1;
    gsap.killTweensOf(person.state);
    gsap.killTweensOf(lamp.angles);
    gsap.killTweensOf(lamp.state);
    if (person.state.slide < 0.85) {
      gsap.set(person.state, { slide: 1, look: 0.15, work: 1 });
      gsap.set(lamp.angles, { ...POSES.work, base_yaw: -6, head_pan: -8, head_tilt: -12 });
      gsap.set(lamp.state, { light: 1.45, eyes: 1, warmth: 0.62, beam: 0.56, penumbra: 0.45 });
    }
    loop = gsap.timeline({ onComplete: () => { lamp.extra.breathe = 0; } })
      .to(person.state, { work: 0, look: 0, duration: 0.3, ease: "power2.out" }, 0.05)
      .to(person.state, { slide: 0, duration: 1.35, ease: "power2.inOut" }, 0.25)
      .to(lamp.state, { light: 0.25, eyes: 0.55, duration: 1.0, ease: "sine.inOut" }, 1.25)
      .to(lamp.state, { light: 0, eyes: 0, duration: 1.0, ease: "sine.inOut" }, 2.25)
      .to(lamp.angles, { ...ASSIST_OFF_POSE, duration: 1.3, ease: "power3.inOut" }, 3.2);
  },
  follow() { // 書寫追光：俯視 + 畫面變暗 + 只留檯燈光跟隨滑鼠照亮桌面
    stopLoop();
    setAssistCard("follow");
    gsap.killTweensOf(person.state);
    gsap.to(person.state, { slide: 0, work: 0, look: 0, duration: 0.55, ease: "power2.in" });
    setFollowDark(true, 0.95);
    runShot(SHOTS.assist_top, false);
    lamp.extra.follow = 1;
    lamp.extra.breathe = 0;
    lightTo({ light: 1.25, eyes: 1, warmth: 0.62, beam: 0.36 }, 0.85);
    aimAtDeskPoint(0.30, 0.17, true);
  },
  assist_reset() { // 重設視角與預設關燈待機狀態（維持昏暗環境）
    stopLoop();
    setAssistCard("");
    setAssistDark(0.86, 0.7);
    gsap.killTweensOf(person.state);
    gsap.to(person.state, { slide: 0, work: 0, look: 0, duration: 0.65, ease: "power2.inOut" });
    runShot({ ...SHOTS.assist, dur: 1.0 }, false);
    lamp.extra.breathe = 0;
    gsap.to(lamp.angles, { ...ASSIST_OFF_POSE, duration: 0.95, ease: "power3.inOut", overwrite: "auto" });
    gsap.to(lamp.state, { light: 0, eyes: 0, warmth: 0.62, beam: 0.58, penumbra: 0.45, duration: 0.7, ease: "power2.out", overwrite: "auto" });
  },
  scene_book() { // 書本：柔和暖色光，舒適均勻照亮打開的書本
    stopLoop();
    resetSceneOrbit();
    setSceneCard("scene_book");
    setMoodTag("書本", "柔和暖色 · 護眼閱讀");
    laptopScreenKeep = false;
    applySceneAmbient(sceneAmbient.v, 0.6);
    runShot(SHOTS.scenes_book, false);
    lamp.extra.aimSpot = 1;
    lamp.extra.breathe = 0.5;
    gsap.to(followTarget, { x: 0.30, y: 0, z: 0.17, duration: 0.9, ease: "power2.inOut", overwrite: "auto" });
    loop = gsap.timeline()
      .to(lamp.angles, { base_yaw: 0, shoulder: 14, elbow: -10, head_pan: -4, head_tilt: -18, duration: 1.0, ease: "power3.inOut" }, 0)
      .to(lamp.state, { light: 1.32, eyes: 1, warmth: 0.98, beam: 0.66, penumbra: 0.86, duration: 0.95, ease: "power2.out" }, 0.1);
  },
  scene_laptop() { // 筆電：稍微冷色、降低亮度斜照鍵盤前緣，避免螢幕反光
    stopLoop();
    resetSceneOrbit();
    setSceneCard("scene_laptop");
    setMoodTag("筆電", "微冷柔光 · 斜照防反光");
    laptopScreenKeep = true;
    applySceneAmbient(sceneAmbient.v, 0.6);
    runShot(SHOTS.scenes_laptop, false);
    lamp.extra.aimSpot = 1;
    lamp.extra.breathe = 0.4;
    gsap.to(followTarget, { x: -0.06, y: 0, z: 0.19, duration: 1.0, ease: "power2.inOut", overwrite: "auto" });
    loop = gsap.timeline()
      .to(lamp.angles, { base_yaw: -38, shoulder: -4, elbow: 12, head_pan: -12, head_tilt: -16, duration: 1.05, ease: "power3.inOut" }, 0)
      .to(lamp.state, { light: 0.72, eyes: 0.85, warmth: 0.08, beam: 0.52, penumbra: 0.86, duration: 0.95, ease: "power2.out" }, 0.1);
  },
  scene_craft() { // 手工：低頭靠近桌面、冷暖中間色溫、高亮度緊縮聚光
    stopLoop();
    resetSceneOrbit();
    setSceneCard("scene_craft");
    setMoodTag("手工", "冷暖中間色溫 · 緊縮聚光");
    laptopScreenKeep = false;
    applySceneAmbient(sceneAmbient.v, 0.6);
    runShot(SHOTS.scenes_craft, false);
    lamp.extra.aimSpot = 1;
    lamp.extra.breathe = 0;
    gsap.to(followTarget, { x: 0.27, y: 0, z: 0.14, duration: 0.85, ease: "power2.inOut", overwrite: "auto" });
    loop = gsap.timeline()
      .to(lamp.angles, { base_yaw: -6, shoulder: 18, elbow: 14, head_pan: -4, head_tilt: -30, duration: 1.0, ease: "power3.inOut" }, 0)
      .to(lamp.state, { light: 2.60, eyes: 1, warmth: 0.50, beam: 0.24, penumbra: 0.16, duration: 0.9, ease: "power2.out" }, 0.15);
  },
  scene_pomodoro() { // 番茄鐘提醒：螢幕倒數 5 秒，時間到顯示「休息時間到」並由檯燈配合提醒
    stopLoop();
    resetSceneOrbit();
    setSceneCard("scene_pomodoro");
    setMoodTag("");
    laptopScreenKeep = false;
    applySceneAmbient(sceneAmbient.v, 0.6);
    runShot(SHOTS.scenes_pomodoro, false);
    lamp.extra.aimSpot = 1;
    lamp.extra.breathe = 0.25;
    gsap.to(followTarget, { x: 0.28, y: 0, z: 0.15, duration: 0.9, ease: "power2.inOut", overwrite: "auto" });
    loop = gsap.timeline()
      .to(lamp.angles, { base_yaw: -4, shoulder: 8, elbow: -2, head_pan: -4, head_tilt: -12, duration: 0.8, ease: "power2.out" }, 0)
      .to(lamp.state, { light: 1.6, eyes: 1, warmth: 0.54, beam: 0.56, penumbra: 0.56, duration: 0.75, ease: "power2.out" }, 0);
    startPomodoroCountdown(5, () => {
      lamp.extra.breathe = 0;
      setMoodTag("休息時間到", "燈光柔和呼吸 · 放鬆眼睛");
      if (loop) loop.kill();
      loop = gsap.timeline()
        .to(lamp.angles, { head_tilt: 8, elbow: 8, duration: 0.45, ease: "back.out(1.6)" }, 0)
        .to(lamp.state, { light: 1.85, warmth: 0.92, eyes: 1, beam: 0.64, penumbra: 0.65, duration: 0.55, ease: "power2.out" }, 0)
        .to(lamp.angles, { head_tilt: -4, duration: 0.28, ease: "sine.inOut", yoyo: true, repeat: 3 }, 0.45)
        .add(
          gsap.timeline({ repeat: -1, yoyo: true })
            .to(lamp.state, { light: 0.24, warmth: 0.98, eyes: 0.42, duration: 1.65, ease: "sine.inOut" }, 0)
            .to(lamp.angles, { head_tilt: 6, elbow: 6, duration: 1.65, ease: "sine.inOut" }, 0),
          1.6
        );
    });
  },
  scene_reset() { // 重設視角與預設狀態（維持目前環境亮度設定）
    stopLoop();
    resetSceneOrbit();
    setSceneCard("");
    setMoodTag("");
    laptopScreenKeep = false;
    applySceneAmbient(sceneAmbient.v, 0.6);
    runShot({ ...SHOTS.scenes, from: null, dur: 0.95 }, false);
    lamp.extra.breathe = 1;
    gsap.to(lamp.state, { beam: 0.62, penumbra: 0.45, duration: 0.7, overwrite: "auto" });
    ACTS.modes();
  },
  team_reveal(instant = false) { // #17：檯燈移到右下角同時變暗，開燈瞬間照亮左側文字
    stopLoop();
    gsap.killTweensOf(lamp.state);
    gsap.killTweensOf(teamState);
    const items = teamSlide ? teamSlide.querySelectorAll(".in") : [];
    gsap.killTweensOf(items);
    gsap.set(items, { y: 0, opacity: 0, filter: "brightness(0.35) blur(3px)" });
    teamState.active = true;
    teamState.beam = 0;
    if (teamBeam) teamBeam.style.opacity = 0;
    const targetPose = { base_yaw: -14, shoulder: -6, elbow: 12, head_pan: -4, head_tilt: -70 };
    const onAt = instant ? 0.35 : 1.28;
    if (instant) {
      gsap.set(lamp.angles, targetPose);
      gsap.set(lamp.state, { light: 0, eyes: 0.75, warmth: 0.76, beam: 0.86, penumbra: 0.72 });
    }
    loop = gsap.timeline();
    if (!instant) {
      loop
        .to(lamp.state, { light: 0, eyes: 0.75, warmth: 0.76, beam: 0.86, penumbra: 0.72, duration: 0.45, ease: "power2.out" }, 0)
        .to(lamp.angles, { ...targetPose, duration: 1.15, ease: "power2.inOut" }, 0);
    }
    loop
      .to(lamp.state, { light: 2.35, eyes: 1, warmth: 0.76, beam: 0.86, penumbra: 0.72, duration: 0.14, ease: "power3.out" }, onAt)
      .to(lamp.state, { light: 1.85, duration: 0.55, ease: "power2.out" }, onAt + 0.14)
      .to(lamp.angles, { head_tilt: -73, duration: 0.16, ease: "power2.out" }, onAt)
      .to(lamp.angles, { head_tilt: -70, duration: 0.5, ease: "sine.inOut" }, onAt + 0.16)
      .to(teamState, { beam: 1.12, duration: 0.14, ease: "power3.out" }, onAt)
      .to(teamState, { beam: 1.0, duration: 0.55, ease: "power2.out" }, onAt + 0.14)
      .to(items, { opacity: 1, filter: "brightness(1.16) blur(0px)", duration: 0.22, stagger: 0.03, ease: "power2.out" }, onAt)
      .to(items, { filter: "brightness(1) blur(0px)", duration: 0.55, ease: "power2.out", clearProps: "filter" }, onAt + 0.24);
  },
};

// Slide 12, 13, 14, 17 helpers: dark lighting, active card state, pomodoro HUD, mood tag & team spotlight
const assistSlide = document.querySelector("[data-assist]");
const scenesSlide = document.querySelector("[data-scenes]");
const teamSlide = document.querySelector("[data-team]");
const teamCol = teamSlide ? teamSlide.querySelector(".col") : null;
const teamBeam = document.getElementById("teamBeam");
const teamBeamOuter = document.getElementById("teamBeamOuter");
const teamBeamCore = document.getElementById("teamBeamCore");
const teamBeamHalo = document.getElementById("teamBeamHalo");
const teamBeamGrad = document.getElementById("teamBeamGrad");
const teamCoreGrad = document.getElementById("teamCoreGrad");
const teamHaloGrad = document.getElementById("teamHaloGrad");
const teamState = { beam: 0, active: false };
const pomoHud = document.getElementById("pomoHud");
const pomoLabel = pomoHud ? pomoHud.querySelector(".pomo-label") : null;
const pomoTime = pomoHud ? pomoHud.querySelector(".pomo-time") : null;
const pomoProg = pomoHud ? pomoHud.querySelector(".pomo-prog") : null;
const POMO_CIRC = 2 * Math.PI * 15;
let pomoTimer = null;
let pomoTween = null;
let laptopScreenKeep = false;
const moodState = { show: false, title: "", sub: "" };
function stopPomodoroTimer() {
  if (pomoTimer) { clearInterval(pomoTimer); pomoTimer = null; }
  if (pomoTween) { pomoTween.kill(); pomoTween = null; }
  if (pomoHud) pomoHud.classList.remove("show", "done");
}
function startPomodoroCountdown(seconds, onComplete) {
  stopPomodoroTimer();
  if (!pomoHud) { onComplete && onComplete(); return; }
  let left = seconds;
  if (pomoLabel) pomoLabel.textContent = "專注倒數";
  if (pomoTime) pomoTime.textContent = `00:${String(left).padStart(2, "0")}`;
  pomoHud.classList.remove("done");
  pomoHud.classList.add("show");
  if (pomoProg) {
    gsap.set(pomoProg, { strokeDasharray: POMO_CIRC, strokeDashoffset: 0 });
    pomoTween = gsap.to(pomoProg, { strokeDashoffset: POMO_CIRC, duration: seconds, ease: "none" });
  }
  pomoTimer = setInterval(() => {
    left -= 1;
    if (left > 0) {
      if (pomoTime) pomoTime.textContent = `00:${String(left).padStart(2, "0")}`;
    } else {
      clearInterval(pomoTimer);
      pomoTimer = null;
      if (pomoTween) { pomoTween.kill(); pomoTween = null; }
      if (pomoLabel) pomoLabel.textContent = "番茄鐘提醒";
      if (pomoTime) pomoTime.textContent = "休息時間到";
      pomoHud.classList.add("done");
      if (pomoProg) {
        pomoTween = gsap.to(pomoProg, { strokeDashoffset: 0, duration: 0.45, ease: "power2.out" });
      }
      onComplete && onComplete();
    }
  }, 1000);
}
function resetSceneOrbit() {
  controls.autoRotate = false;
  if (scenesSlide) scenesSlide.querySelectorAll("[data-orbit='toggle']").forEach((x) => x.classList.remove("on"));
  setFree(false);
}
function setAssistCard(name) {
  if (!assistSlide) return;
  assistSlide.querySelectorAll("[data-assist-card]").forEach((el) => {
    el.classList.toggle("hl-active", !!name && el.dataset.assistCard === name);
  });
}
function setSceneCard(name) {
  if (!scenesSlide) return;
  scenesSlide.querySelectorAll("[data-scene-card]").forEach((el) => {
    el.classList.toggle("hl-active", !!name && el.dataset.sceneCard === name);
  });
}
function setPetCard(name) {
  document.querySelectorAll("[data-pet-card]").forEach((el) => {
    el.classList.toggle("hl-active", !!name && el.dataset.petCard === name);
  });
}
function setMoodTag(title, sub = "") {
  moodState.show = !!title;
  moodState.title = title || "";
  moodState.sub = sub || "";
  document.querySelectorAll("[data-anchor='mood']").forEach((el) => {
    const b = el.querySelector("b"), s = el.querySelector("span");
    if (b) b.textContent = moodState.title;
    if (s) s.textContent = moodState.sub;
  });
}
const ambientControl = document.getElementById("ambientControl");
const ambientSlider = document.getElementById("ambientSlider");
function syncAmbientSliderUi(val) {
  if (!ambientSlider) return;
  const pct = Math.round(THREE.MathUtils.clamp(val, 0, 1) * 100);
  ambientSlider.value = String(pct);
  ambientSlider.style.setProperty("--val", `${pct}%`);
}
function applySceneAmbient(val, dur = 0) {
  const clamped = THREE.MathUtils.clamp(val, 0, 1);
  sceneAmbient.v = clamped;
  syncAmbientSliderUi(clamped);
  const dark = sceneAmbientDark(clamped);
  const darkUi = dark > 0.58;
  if (dur <= 0) {
    gsap.killTweensOf(darkMix);
    gsap.killTweensOf(darkBgMix);
    darkMix.v = dark;
    darkBgMix.v = dark;
    setSceneDarkUi(darkUi);
  } else {
    gsap.to(darkMix, { v: dark, duration: dur, ease: "power2.inOut", overwrite: "auto" });
    gsap.to(darkBgMix, { v: dark, duration: dur, ease: "power2.inOut", overwrite: "auto" });
    setSceneDarkUi(darkUi);
  }
}
if (ambientControl) {
  ["pointerdown", "mousedown", "touchstart", "click", "wheel"].forEach((ev) => {
    ambientControl.addEventListener(ev, (e) => e.stopPropagation());
  });
}
if (ambientSlider) {
  syncAmbientSliderUi(SCENE_AMBIENT_DEFAULT);
  ambientSlider.addEventListener("input", () => {
    applySceneAmbient(parseFloat(ambientSlider.value) / 100, 0);
  });
  ambientSlider.addEventListener("change", () => ambientSlider.blur());
  ambientSlider.addEventListener("pointerup", () => ambientSlider.blur());
}
function setSceneDarkUi(on) {
  document.body.classList.toggle("follow-dark", on);
  if (scenesSlide) scenesSlide.classList.toggle("dark", on);
}
function setSceneDark(amount, darkUi, dur = 0.85) {
  gsap.to(darkMix, { v: amount, duration: dur, ease: "power2.inOut", overwrite: "auto" });
  gsap.to(darkBgMix, { v: darkUi ? amount : 0, duration: dur, ease: "power2.inOut", overwrite: "auto" });
  setSceneDarkUi(darkUi);
}
function setAssistDark(amount, dur = 0.85) {
  gsap.to(darkMix, { v: amount, duration: dur, ease: "power2.inOut", overwrite: "auto" });
  gsap.to(darkBgMix, { v: amount, duration: dur, ease: "power2.inOut", overwrite: "auto" });
  const on = amount > 0.05;
  document.body.classList.toggle("follow-dark", on);
  if (assistSlide) assistSlide.classList.toggle("dark", on);
  if (scenesSlide && !scenesSlide.classList.contains("leaving")) scenesSlide.classList.remove("dark");
}
function setFollowDark(on, dur = 0.85) {
  gsap.to(darkMix, { v: on ? 1 : 0, duration: dur, ease: "power2.inOut", overwrite: "auto" });
  gsap.to(darkBgMix, { v: on ? 1 : 0, duration: dur, ease: "power2.inOut", overwrite: "auto" });
  document.body.classList.toggle("follow-dark", on);
  if (assistSlide && (on || !assistSlide.classList.contains("leaving"))) assistSlide.classList.toggle("dark", on);
  if (scenesSlide && !on && !scenesSlide.classList.contains("leaving")) scenesSlide.classList.remove("dark");
  if (teamSlide && !on && !teamSlide.classList.contains("leaving")) teamSlide.classList.remove("dark");
}
function setTeamDark(on, dur = 1.15) {
  gsap.to(darkMix, { v: on ? 0.90 : 0, duration: dur, ease: "power2.inOut", overwrite: "auto" });
  gsap.to(darkBgMix, { v: on ? 1.0 : 0, duration: dur, ease: on ? "power3.out" : "power2.inOut", overwrite: "auto" });
  document.body.classList.toggle("follow-dark", on);
  document.body.classList.toggle("team-active", on);
  if (teamSlide) teamSlide.classList.toggle("dark", on);
  if (assistSlide && on && !assistSlide.classList.contains("leaving")) assistSlide.classList.remove("dark");
  if (scenesSlide && on && !scenesSlide.classList.contains("leaving")) scenesSlide.classList.remove("dark");
}
const beamBulbV = new THREE.Vector3();
const beamMouthV = new THREE.Vector3();
function updateTeamBeam() {
  if (!teamBeam) return;
  if (!teamState.active || !lamp.ready || teamState.beam <= 0.001) {
    teamBeam.style.opacity = 0;
    return;
  }
  const w = window.innerWidth, h = window.innerHeight;
  lamp.joints.head_tilt.updateWorldMatrix(true, false);
  // Start slightly forward of the bulb right at the lampshade opening so no glow bleeds onto the back of the shade
  beamMouthV.copy(lamp.defaultSpotTarget).sub(lamp.defaultSpotPos).normalize().multiplyScalar(0.055).add(lamp.defaultSpotPos);
  beamBulbV.copy(beamMouthV).applyMatrix4(lamp.joints.head_tilt.matrixWorld);
  beamBulbV.project(camera);
  if (beamBulbV.z >= 1) { teamBeam.style.opacity = 0; return; }
  const bx = (beamBulbV.x * 0.5 + 0.5) * w;
  const by = (-beamBulbV.y * 0.5 + 0.5) * h;

  const rect = teamCol ? teamCol.getBoundingClientRect() : { left: w * 0.065, right: w * 0.44, top: h * 0.24, bottom: h * 0.76 };
  const padY = h * 0.14;
  const topY = Math.max(-h * 0.08, rect.top - padY);
  const botY = Math.min(h * 1.08, rect.bottom + padY);
  const farX = -w * 0.12;
  const targetX = rect.left;
  const dx = Math.max(40, bx - targetX);
  const tFar = (bx - farX) / dx;
  const farTopY = by + (topY - by) * tFar;
  const farBotY = by + (botY - by) * tFar;

  const ap = Math.max(16, Math.min(34, w * 0.022));
  const outerPts = `${bx.toFixed(1)},${(by - ap).toFixed(1)} ${farX.toFixed(1)},${farTopY.toFixed(1)} ${farX.toFixed(1)},${farBotY.toFixed(1)} ${bx.toFixed(1)},${(by + ap).toFixed(1)}`;
  teamBeamOuter.setAttribute("points", outerPts);

  const coreTopY = by + ((rect.top - h * 0.02) - by) * tFar;
  const coreBotY = by + ((rect.bottom + h * 0.02) - by) * tFar;
  const coreAp = ap * 0.52;
  const corePts = `${bx.toFixed(1)},${(by - coreAp).toFixed(1)} ${farX.toFixed(1)},${coreTopY.toFixed(1)} ${farX.toFixed(1)},${coreBotY.toFixed(1)} ${bx.toFixed(1)},${(by + coreAp).toFixed(1)}`;
  teamBeamCore.setAttribute("points", corePts);

  const rad = Math.hypot(bx - rect.left * 0.35, Math.max(by - topY, botY - by)) * 1.22;
  teamBeamGrad.setAttribute("cx", bx.toFixed(1));
  teamBeamGrad.setAttribute("cy", by.toFixed(1));
  teamBeamGrad.setAttribute("r", rad.toFixed(1));

  teamCoreGrad.setAttribute("cx", bx.toFixed(1));
  teamCoreGrad.setAttribute("cy", by.toFixed(1));
  teamCoreGrad.setAttribute("r", (rad * 0.88).toFixed(1));

  const haloR = Math.max(36, w * 0.036);
  const hx = bx - haloR * 0.25;
  teamHaloGrad.setAttribute("cx", hx.toFixed(1));
  teamHaloGrad.setAttribute("cy", by.toFixed(1));
  teamHaloGrad.setAttribute("r", haloR.toFixed(1));
  teamBeamHalo.setAttribute("cx", hx.toFixed(1));
  teamBeamHalo.setAttribute("cy", by.toFixed(1));
  teamBeamHalo.setAttribute("r", haloR.toFixed(1));

  teamBeam.setAttribute("viewBox", `0 0 ${w} ${h}`);
  teamBeam.style.opacity = Math.min(1, teamState.beam).toFixed(3);
}
function applyDarkMix() {
  const e = ENVS[envName] || ENVS.room;
  const dm = darkMix.v;
  const bgMix = darkBgMix.v;
  if (!sceneAmbient.active && dm <= 0.0005 && bgMix <= 0.0005 && !desk.laptopScreen) return;
  tmpColor.set(e.bg).lerp(darkBg, bgMix);
  scene.background.copy(tmpColor);
  scene.fog.color.copy(tmpColor);
  tmpColor.set(e.floor).lerp(darkFloor, bgMix);
  studioMat.color.copy(tmpColor);
  hemi.intensity = THREE.MathUtils.lerp(e.hemi, teamState.active ? 0.14 : 0.045, dm);
  key.intensity = THREE.MathUtils.lerp(e.key, 0.0, dm);
  rimL.intensity = THREE.MathUtils.lerp(e.rim, teamState.active ? 0.65 : 0.10, dm);
  if (desk.laptopScreen && desk.laptopScreen.material) {
    desk.laptopScreen.material.emissiveIntensity = laptopScreenKeep
      ? 0.65
      : THREE.MathUtils.lerp(0.55, 0.04, dm);
  }
}

// pointer follow: raycast cursor onto desktop plane y = 0 and steer both lamp joints and spotlight
const qYaw = gsap.quickTo(lamp.angles, "base_yaw", { duration: 0.42, ease: "power3" });
const qShoulder = gsap.quickTo(lamp.angles, "shoulder", { duration: 0.48, ease: "power3" });
const qElbow = gsap.quickTo(lamp.angles, "elbow", { duration: 0.48, ease: "power3" });
const qTilt = gsap.quickTo(lamp.angles, "head_tilt", { duration: 0.42, ease: "power3" });
const qPan = gsap.quickTo(lamp.angles, "head_pan", { duration: 0.42, ease: "power3" });
const qFollowX = gsap.quickTo(followTarget, "x", { duration: 0.22, ease: "power3" });
const qFollowZ = gsap.quickTo(followTarget, "z", { duration: 0.22, ease: "power3" });
const followRaycaster = new THREE.Raycaster();
const followNdc = new THREE.Vector2();
const deskPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const deskHit = new THREE.Vector3();

function aimAtDeskPoint(tx, tz, initial = false) {
  const cx = THREE.MathUtils.clamp(tx, -0.47, 0.67);
  const cz = THREE.MathUtils.clamp(tz, -0.29, 0.30);
  const bx = lamp.baseWorldPos ? lamp.baseWorldPos.x : 0.374;
  const bz = lamp.baseWorldPos ? lamp.baseWorldPos.z : -0.282;
  const dx = cx - bx;
  const dz = Math.max(0.08, cz - bz);
  const r = Math.hypot(dx, dz);
  const desiredYaw = Math.atan2(dx, dz) / D2R + 10;
  const baseYaw = THREE.MathUtils.clamp(desiredYaw, -76, 50);
  const headPan = THREE.MathUtils.clamp((desiredYaw - baseYaw) * 0.75, -35, 35);
  const u = THREE.MathUtils.clamp((r - 0.26) / 0.64, 0, 1);
  const shoulder = THREE.MathUtils.lerp(-6, 24, u);
  const elbow = THREE.MathUtils.lerp(-14, 10, u);
  const headTilt = THREE.MathUtils.lerp(-38, -8, u);
  if (initial) {
    gsap.to(followTarget, { x: cx, y: 0, z: cz, duration: 0.75, ease: "power2.out", overwrite: "auto" });
    gsap.to(lamp.angles, { base_yaw: baseYaw, shoulder, elbow, head_tilt: headTilt, head_pan: headPan, duration: 0.8, ease: "power2.out", overwrite: "auto" });
  } else {
    qFollowX(cx); qFollowZ(cz);
    qYaw(baseYaw); qShoulder(shoulder); qElbow(elbow); qTilt(headTilt); qPan(headPan);
  }
}

window.addEventListener("pointermove", (e) => {
  if (!lamp.extra.follow) return;
  followNdc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  followRaycaster.setFromCamera(followNdc, camera);
  if (followRaycaster.ray.intersectPlane(deskPlane, deskHit)) {
    aimAtDeskPoint(deskHit.x, deskHit.z, false);
  }
});

// ---------- camera shots (from the team's 簡報鏡頭 script) ----------
const LAMP_MID = [LAMP_POS.x, 0.24, LAMP_POS.z];
const SHOTS = {
  // dark / light studio (lamp alone)
  hero:     { from: { t: LAMP_MID, az: 0, el: 2, d: 3.4 }, t: LAMP_MID, az: 18, el: 4, d: 2.9, sx: 0.5, sy: 0.78, dur: 3.2, rig: "hero" },
  concept:  { from: { t: LAMP_MID, az: 85, el: 6, d: 1.9 }, t: LAMP_MID, az: 38, el: 6, d: 1.75, sx: 0.72, sy: 0.5, dur: 3.0 },
  lens:     { t: "head", az: 8, el: 6, d: 1.5, sx: 0.74, sy: 0.42, drift: 5, dur: 2.4, rig: "lens" },
  cost:     { t: [LAMP_POS.x, 0.25, LAMP_POS.z], az: 62, el: -2, d: 1.45, sx: 0.76, sy: 0.5, drift: 7, dur: 2.2, rig: "studio" },
  joints:   { t: [LAMP_POS.x - 0.17, 0.22, LAMP_POS.z + 0.09], az: 26, el: 14, d: 1.85, sx: 0.5, sy: 0.43, dur: 1.4, free: 1, orbit: 1, rig: 1 },
  modes:    { t: LAMP_MID, az: 0, el: 6, d: 2.2, sx: 0.72, sy: 0.5, dur: 2.4 },
  pet1:     { t: LAMP_MID, az: 25, el: 4, d: 2.0, sx: 0.7, sy: 0.5, dur: 2.4 },
  pet2:     { t: LAMP_MID, az: -28, el: 5, d: 1.7, sx: 0.72, sy: 0.5, dur: 2.4 },
  pet_showcase: { t: [LAMP_POS.x, 0.23, LAMP_POS.z], az: 20, el: 10, d: 2.05, sx: 0.5, sy: 0.53, dur: 1.4, free: 1, orbit: 1 },
  outro:    { from: { t: LAMP_MID, az: 82, el: 6, d: 1.8 }, t: LAMP_MID, az: 70, el: 6, d: 3.7, sx: 0.5, sy: 0.72, dur: 4.0 },
  flat:     { t: LAMP_MID, az: 30, el: 8, d: 2.2, sx: 0.8, sy: 0.5, dur: 2.0 },
  // study room
  pain:     { t: [0.08, 0.08, 0.02], az: 24, el: 30, d: 2.7, sx: 0.68, sy: 0.52, dur: 2.4 },
  mqtt:     { t: [0.32, 0, -0.04], az: 0, el: 89.5, d: 4.1, sx: 0.72, sy: 0.5, dur: 2.4, link: 1 },
  flow:     { from: { t: [LAMP_POS.x, 0.05, LAMP_POS.z], az: 40, el: 6, d: 1.0 }, t: [0.58, -0.2, -0.14], az: 48, el: 13, d: 3.7, sx: 0.7, sy: 0.52, dur: 3.2, link: 1 },
  assist:   { t: [0.16, -0.05, 0.22], az: 38, el: 20, d: 3.55, sx: 0.50, sy: 0.47, dur: 1.8 },
  assist_top: { t: [0.10, 0.0, 0.02], az: 0, el: 82, d: 2.15, sx: 0.50, sy: 0.50, dur: 1.35 },
  scenes:   { from: { t: [0.16, 0.05, 0.05], az: 12, el: 75, d: 2.6 }, t: [0.16, 0.14, 0.05], az: 24, el: 28, d: 2.40, sx: 0.50, sy: 0.56, dur: 2.2, free: 1, orbit: 1 },
  scenes_book:     { t: [0.24, 0.14, 0.08], az: 24, el: 30, d: 2.15, sx: 0.50, sy: 0.56, dur: 1.0, free: 1, orbit: 1 },
  scenes_laptop:   { t: [0.06, 0.14, 0.04], az: 16, el: 24, d: 2.35, sx: 0.50, sy: 0.56, dur: 1.05, free: 1, orbit: 1 },
  scenes_craft:    { t: [0.22, 0.14, 0.06], az: 24, el: 28, d: 2.15, sx: 0.50, sy: 0.56, dur: 1.0, free: 1, orbit: 1 },
  scenes_wide:     { t: [0.15, 0.14, 0.05], az: 24, el: 28, d: 2.45, sx: 0.50, sy: 0.56, dur: 1.0, free: 1, orbit: 1 },
  scenes_pomodoro: { t: [0.22, 0.18, 0.04], az: 22, el: 24, d: 2.40, sx: 0.50, sy: 0.60, dur: 1.0, free: 1, orbit: 1 },
  team:     { t: LAMP_MID, az: 58, el: 7, d: 2.6, sx: 0.82, sy: 0.78, dur: 1.25, free: 1 },
};
function resolveT(t) { return t === "head" ? headPos().toArray() : t; }
let shotTl = null;
let activeShot = null;
function runShot(sh, instant) {
  activeShot = sh;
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
controls.autoRotateSpeed = 2.0;
const freeHint = document.getElementById("freeHint");
function setFree(on) {
  if (on === freeView) return;
  if (on) placeCamera();
  freeView = on; controls.enabled = on;
  controls.enablePan = !(on && activeShot && activeShot.orbit);
  if (!on) controls.autoRotate = false;
  document.body.classList.toggle("free", on);
  if (on) { controls.target.copy(camTarget); controls.update(); }
  else {
    // hand the camera back to the shot system from wherever the user left it
    const off = camera.position.clone().sub(controls.target);
    const d = off.length();
    cam.tx = controls.target.x; cam.ty = controls.target.y; cam.tz = controls.target.z;
    cam.d = d; cam.el = Math.asin(THREE.MathUtils.clamp(off.y / d, -1, 1)) / D2R; cam.az = Math.atan2(off.x, off.z) / D2R;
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
  gsap.killTweensOf(canvas);
  const shown = gsap.getProperty(canvas, "opacity");
  if (!canvasOn) {
    // leaving 3D for a flat slide: just fade out, swap once hidden
    gsap.to(canvas, { opacity: 0, duration: 0.5, ease: "power2.out", onComplete: swap });
  } else if (shown < 0.05) {
    // coming back from a flat slide: nothing to blend from
    swap();
    gsap.to(canvas, { opacity: 1, duration: 0.7, ease: "power2.out" });
  } else {
    // true crossfade: freeze the last frame on top, switch the scene underneath, dissolve the freeze
    // (the renderer keeps its drawing buffer, so the canvas can be copied directly)
    if (fadeCanvas.width !== canvas.width || fadeCanvas.height !== canvas.height) {
      fadeCanvas.width = canvas.width; fadeCanvas.height = canvas.height;
    }
    fadeCtx.clearRect(0, 0, fadeCanvas.width, fadeCanvas.height);
    fadeCtx.drawImage(canvas, 0, 0);
    gsap.killTweensOf(fadeCanvas);
    gsap.set(fadeCanvas, { opacity: shown });
    gsap.set(canvas, { opacity: 1 });
    swap();
    gsap.to(fadeCanvas, { opacity: 0, duration: 0.75, ease: "power2.inOut" });
  }
}
const fadeCanvas = document.getElementById("stageFade");
const fadeCtx = fadeCanvas.getContext("2d");
let canvasOn = true;

// ---------- slides ----------
const slides = [...document.querySelectorAll(".slide")];
const slideIds = [];
let mainSlideCount = 0;
slides.forEach((s) => {
  if (s.dataset.id) {
    slideIds.push(s.dataset.id);
  } else {
    mainSlideCount += 1;
    slideIds.push(String(mainSlideCount));
  }
});
function indexFromHash(hash) {
  const key = (hash || "").replace(/^#/, "");
  if (!key) return 0;
  let idx = slideIds.indexOf(key);
  if (idx !== -1) return idx;
  idx = slideIds.indexOf(key.replace(/-/g, "_"));
  if (idx !== -1) return idx;
  const n = parseInt(key, 10);
  if (!isNaN(n)) return Math.max(0, Math.min(slides.length - 1, n - 1));
  return 0;
}
let current = indexFromHash(location.hash);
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
  // let the outgoing slide dissolve instead of vanishing, overlapping the new slide's entrance
  gsap.killTweensOf(el);
  gsap.set(el, { opacity: 1 });
  el.classList.remove("leaving");
  if (instant) {
    slides.forEach((s) => {
      if (s !== el && s.classList.contains("leaving")) {
        gsap.killTweensOf(s);
        s.classList.remove("leaving", "dark");
        gsap.set(s, { opacity: 0 });
      }
    });
  } else if (prev && prev !== el) {
    prev.classList.add("leaving");
    gsap.killTweensOf(prev);
    gsap.killTweensOf(prev.querySelectorAll(".in"));
    gsap.to(prev, { opacity: 0, duration: 0.35, ease: "power1.out", onComplete: () => {
      prev.classList.remove("leaving");
      if (!prev.classList.contains("active")) prev.classList.remove("dark");
    } });
  }
  document.body.classList.toggle("showcase-active", el.classList.contains("showcase"));
  history.replaceState(null, "", "#" + slideIds[i]);
  counter.textContent = `${slideIds[i]} / ${mainSlideCount}`;
  gsap.to(bar, { scaleX: (i + 1) / slides.length, duration: 0.6, ease: "power2.out" });
  document.querySelectorAll("[data-orbit='toggle']").forEach((b) => b.classList.remove("on"));
  if (el.classList.contains("showcase") || el.dataset.assist || el.dataset.scenes || el.dataset.pet) {
    const initAct = parseLamp(el).act;
    el.querySelectorAll("[data-act]").forEach((b) => {
      b.classList.toggle("on", !!el.dataset.pet && !el.classList.contains("showcase") && b.dataset.act === initAct);
    });
  }
  stopPomodoroTimer();
  if (!el.dataset.team) {
    document.body.classList.remove("team-active");
    teamState.active = false;
    gsap.killTweensOf(teamState);
    teamState.beam = 0;
    if (teamBeam) teamBeam.style.opacity = 0;
  }
  sceneAmbient.active = !!el.dataset.scenes;
  if (el.dataset.assist) {
    setAssistDark(0.86, instant ? 0 : 0.7);
  } else if (el.dataset.scenes) {
    if (assistSlide && !assistSlide.classList.contains("leaving")) assistSlide.classList.remove("dark");
    applySceneAmbient(SCENE_AMBIENT_DEFAULT, instant ? 0 : 0.7);
  } else if (el.dataset.team) {
    setTeamDark(true, instant ? 0 : 1.15);
  } else {
    setFollowDark(false, instant ? 0 : 0.45);
  }
  setAssistCard("");
  setSceneCard("");
  setPetCard("");
  setMoodTag("");
  laptopScreenKeep = false;
  gsap.killTweensOf(person.state);
  gsap.set(person.state, { slide: 0, look: 0, work: 0 });
  // text entrance
  const items = el.querySelectorAll(".in");
  if (el.dataset.team) {
    gsap.killTweensOf(items);
    gsap.set(items, { y: 0, opacity: 0, filter: "brightness(0.35) blur(3px)" });
  } else {
    gsap.fromTo(items, { y: 36, opacity: 0, filter: "blur(6px)" }, { y: 0, opacity: 1, filter: "blur(0px)", duration: instant ? 0 : 1.0, stagger: 0.08, ease: "power3.out", delay: instant ? 0 : 0.25, clearProps: "filter" });
  }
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
  resetLampFx(instant ? 0 : 0.35);
  const dur = instant ? 0 : 1.3;
  lamp.extra.breathe = c.act === "follow" ? 0 : 1;
  gsap.to(link.state, { on: shot.link ? 1 : 0, duration: instant ? 0 : 0.8 });
  gsap.killTweensOf(rig.state);
  if (shot.rig || shot.link) {
    rig.setLayout(typeof shot.rig === "string" ? shot.rig : shot.rig ? "studio" : "desk");
    gsap.timeline()
      .to(rig.state, { on: 1, duration: instant ? 0 : 0.9, ease: "back.out(1.6)" }, instant ? 0 : 0.35)
      .to(rig.state, { draw: 1, duration: instant ? 0 : 1.4, ease: "power2.inOut" }, instant ? 0 : 0.7)
      .to(rig.state, { pulse: 0.55, speed: 0.22, duration: instant ? 0 : 0.8 }, instant ? 0 : 1.8);
  } else {
    gsap.to(rig.state, { on: 0, draw: 0, pulse: 0, duration: instant ? 0 : 0.4, ease: "power2.in" });
  }
  gsap.to(lamp.state, { beam: 0.62, penumbra: 0.45, duration: dur || 0.01 });
  if (c.act && ACTS[c.act]) { ACTS[c.act](instant); }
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
window.addEventListener("hashchange", () => { const n = indexFromHash(location.hash); if (n !== current) goTo(n); });
document.getElementById("navNext").addEventListener("click", next);
document.getElementById("navPrev").addEventListener("click", prev);
document.querySelectorAll("[data-act]").forEach((b) => b.addEventListener("click", (e) => {
  e.stopPropagation();
  const [act, arg] = b.dataset.act.split(":");
  b.parentElement.querySelectorAll("[data-act]").forEach((x) => x.classList.remove("on"));
  if (act !== "assist_reset" && act !== "scene_reset") b.classList.add("on");
  ACTS[act] && ACTS[act](arg);
}));
document.querySelectorAll("[data-scene-card]").forEach((card) => card.addEventListener("click", (e) => {
  e.stopPropagation();
  const act = card.dataset.sceneCard;
  const slide = card.closest(".slide");
  const btn = slide && slide.querySelector(`[data-act="${act}"]`);
  if (btn) btn.click();
}));
document.querySelectorAll("[data-pet-card]").forEach((card) => card.addEventListener("click", (e) => {
  e.stopPropagation();
  const act = card.dataset.petCard;
  const slide = card.closest(".slide");
  const btn = slide && slide.querySelector(`[data-act="${act}"]`);
  if (btn) btn.click();
}));
document.querySelectorAll("[data-orbit]").forEach((b) => b.addEventListener("click", (e) => {
  e.stopPropagation();
  const mode = b.dataset.orbit;
  if (mode === "toggle") {
    if (!freeView && activeShot && activeShot.free) {
      if (shotTl) { shotTl.progress(1); shotTl.kill(); shotTl = null; }
      setFree(true);
    }
    controls.autoRotate = !controls.autoRotate;
    b.classList.toggle("on", controls.autoRotate);
  } else if (mode === "reset" && activeShot) {
    controls.autoRotate = false;
    b.parentElement.querySelectorAll("[data-orbit='toggle']").forEach((x) => x.classList.remove("on"));
    const slide = b.closest(".slide");
    if (slide && slide.dataset.pet) {
      b.parentElement.querySelectorAll("[data-act]").forEach((x) => x.classList.remove("on"));
      stopLoop();
      setPetCard("");
      setMoodTag("");
      resetLampFx(0.45);
      poseTo("hero", 0.8);
      lightTo({ light: 0.8, eyes: 1, warmth: 0.6, beam: 0.62, penumbra: 0.45 }, 0.6);
    }
    setFree(false);
    runShot({ ...activeShot, dur: 0.8 }, false);
  }
}));

// ---------- render loop ----------
resize();
const tags = [...document.querySelectorAll("[data-anchor]")];
const tagV = new THREE.Vector3();
function placeTags() {
  for (const el of tags) {
    const a = el.dataset.anchor;
    const show = a === "nas" ? link.state.on > 0.9 : a === "mood" ? (moodState.show && lamp.ready) : rig.state.draw > 0.95;
    const activeSlide = el.closest(".slide.active");
    if (!activeSlide || !show) { el.style.opacity = 0; continue; }
    if (a === "nas") nas.anchorWorld(tagV);
    else if (a === "mood") { tagV.copy(headPos()); tagV.y += 0.10; }
    else tagV.copy(rig.anchors[a]);
    tagV.project(camera);
    let x = (tagV.x * 0.5 + 0.5) * window.innerWidth;
    let y = (-tagV.y * 0.5 + 0.5) * window.innerHeight;
    if (a === "mood") {
      const minY = activeSlide.classList.contains("showcase") ? window.innerHeight * 0.28 : window.innerHeight * 0.16;
      y = Math.max(y, minY);
    }
    el.style.opacity = tagV.z < 1 ? 1 : 0;
    el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) ${el.dataset.below ? 'translate(-50%, 0)' : 'translate(-50%, -100%)'}`;
  }
}
gsap.ticker.add((time, deltaMs) => {
  applyAngles(); applyDarkMix(); applyLight();
  rig.update(Math.min(deltaMs, 50) / 1000);
  if (freeView) controls.update(); else placeCamera();
  updateOcclusion();
  const now = performance.now() / 1000;
  person.update(now);
  nas.update(link.state.on, now);
  if (lamp.ready) link.update(rig.anchors.link, nas.portWorld(v3), now);
  renderer.render(scene, camera);
  placeTags();
  updateTeamBeam();
});
loadLamp();
goTo(current, true);
const overlay = document.getElementById("videoOverlay");
function openVideo() { overlay.classList.add("open"); const v = overlay.querySelector("video"); v.currentTime = 0; v.play().catch(() => {}); }
function closeVideo() { overlay.classList.remove("open"); overlay.querySelector("video").pause(); }
document.querySelectorAll("[data-video]").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); openVideo(); }));
overlay.addEventListener("click", (e) => { if (e.target === overlay) closeVideo(); });
window.addEventListener("keydown", (e) => { if (e.key === "Escape") closeVideo(); }, true);
window.__deck = { rig, nas, link, person, followTarget, darkMix, sceneAmbient, applySceneAmbient, goTo, ACTS, lamp, slides, cam, setFree, holder, applyViewOffset, camPos: () => [camera.position.toArray(), controls.target.toArray(), freeView] };
