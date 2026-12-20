// Stylized seated person on a rolling office chair for Slide 12 (自動開燈 / 自動關燈).
// Units = metres, floor at local y = 0 (placed at world y = -0.745), facing local -z (toward the desk).
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

function limbMesh(a, b, rA, rB, mat) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rB, rA, len, 18), mat);
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function buildPerson(scene) {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);

  const shadowy = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };

  // ---------- materials ----------
  const metalDark = new THREE.MeshStandardMaterial({ color: 0x26282e, roughness: 0.42, metalness: 0.55 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xcfd3da, roughness: 0.22, metalness: 0.85 });
  const fabric = new THREE.MeshStandardMaterial({ color: 0x2e3139, roughness: 0.86, metalness: 0.02 });
  const meshBack = new THREE.MeshStandardMaterial({ color: 0x3b3f4a, roughness: 0.8, metalness: 0.04 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1b1c20, roughness: 0.72 });

  const sweaterMat = new THREE.MeshStandardMaterial({ color: 0x677c73, roughness: 0.88, metalness: 0.0 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x2b2f38, roughness: 0.85, metalness: 0.02 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xe3b99a, roughness: 0.72, metalness: 0.0 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x2a2421, roughness: 0.78, metalness: 0.04 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0xebecee, roughness: 0.62, metalness: 0.02 });
  const soleMat = new THREE.MeshStandardMaterial({ color: 0x2c2e34, roughness: 0.82 });

  // ---------- rolling office chair ----------
  const baseGroup = new THREE.Group();
  group.add(baseGroup);
  const wheels = [];

  // 5-star caster base
  const hub = shadowy(new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.042, 0.055, 20), metalDark));
  hub.position.y = 0.095;
  baseGroup.add(hub);

  const legR = 0.275;
  for (let i = 0; i < 5; i++) {
    const ang = (i / 5) * Math.PI * 2 + 0.3;
    const cx = Math.sin(ang) * legR;
    const cz = Math.cos(ang) * legR;
    const leg = limbMesh(
      new THREE.Vector3(Math.sin(ang) * 0.03, 0.095, Math.cos(ang) * 0.03),
      new THREE.Vector3(cx, 0.056, cz),
      0.017, 0.012, metalDark
    );
    baseGroup.add(leg);

    // caster stem + dual wheels
    const stem = shadowy(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.028, 10), chrome));
    stem.position.set(cx, 0.044, cz);
    baseGroup.add(stem);

    const caster = new THREE.Group();
    caster.position.set(cx, 0.024, cz);
    caster.rotation.y = ang;
    const wGeo = new THREE.CylinderGeometry(0.024, 0.024, 0.012, 16);
    wGeo.rotateZ(Math.PI / 2);
    const w1 = shadowy(new THREE.Mesh(wGeo, wheelMat)); w1.position.x = -0.011; caster.add(w1);
    const w2 = shadowy(new THREE.Mesh(wGeo, wheelMat)); w2.position.x = 0.011; caster.add(w2);
    baseGroup.add(caster);
    wheels.push(w1, w2);
  }

  // pneumatic cylinder
  const liftOuter = shadowy(new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.027, 0.21, 18), metalDark));
  liftOuter.position.y = 0.21;
  baseGroup.add(liftOuter);
  const liftRod = shadowy(new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.15, 18), chrome));
  liftRod.position.y = 0.36;
  baseGroup.add(liftRod);

  // upper seat assembly (swivels slightly during slide)
  const seatGroup = new THREE.Group();
  group.add(seatGroup);

  const mech = shadowy(new THREE.Mesh(new RoundedBoxGeometry(0.18, 0.046, 0.22, 2, 0.008), metalDark));
  mech.position.set(0, 0.422, 0.02);
  seatGroup.add(mech);

  const seat = shadowy(new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.066, 0.44, 4, 0.028), fabric));
  seat.position.set(0, 0.465, 0.01);
  seatGroup.add(seat);

  // backrest spine + ergonomic back
  const spineLower = limbMesh(
    new THREE.Vector3(0, 0.44, 0.16),
    new THREE.Vector3(0, 0.48, 0.255),
    0.022, 0.02, metalDark
  );
  const spineUpper = limbMesh(
    new THREE.Vector3(0, 0.48, 0.255),
    new THREE.Vector3(0, 0.77, 0.255),
    0.02, 0.017, metalDark
  );
  seatGroup.add(spineLower, spineUpper);

  const backFrame = shadowy(new THREE.Mesh(new RoundedBoxGeometry(0.43, 0.44, 0.042, 4, 0.02), fabric));
  backFrame.position.set(0, 0.75, 0.225);
  backFrame.rotation.x = 0.12;
  seatGroup.add(backFrame);

  const backInset = shadowy(new THREE.Mesh(new RoundedBoxGeometry(0.37, 0.37, 0.046, 3, 0.016), meshBack));
  backInset.position.set(0, 0.75, 0.224);
  backInset.rotation.x = 0.12;
  seatGroup.add(backInset);

  // armrests
  for (const s of [-1, 1]) {
    const armBot = limbMesh(
      new THREE.Vector3(s * 0.19, 0.435, 0.02),
      new THREE.Vector3(s * 0.255, 0.45, 0.02),
      0.014, 0.014, metalDark
    );
    const armUp = limbMesh(
      new THREE.Vector3(s * 0.255, 0.45, 0.02),
      new THREE.Vector3(s * 0.255, 0.655, 0.01),
      0.014, 0.013, metalDark
    );
    const pad = shadowy(new THREE.Mesh(new RoundedBoxGeometry(0.056, 0.024, 0.24, 3, 0.01), fabric));
    pad.position.set(s * 0.255, 0.666, -0.02);
    seatGroup.add(armBot, armUp, pad);
  }

  // ---------- stylized seated person ----------
  const human = new THREE.Group();
  seatGroup.add(human);

  // pelvis / hips
  const pelvis = shadowy(new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.115, 0.22, 4, 0.048), pantsMat));
  pelvis.position.set(0, 0.545, 0.04);
  human.add(pelvis);

  // legs (left & right)
  for (const s of [-1, 1]) {
    const hip = new THREE.Vector3(s * 0.102, 0.548, 0.02);
    const knee = new THREE.Vector3(s * 0.115, 0.535, -0.315);
    const ankle = new THREE.Vector3(s * 0.115, 0.075, -0.295);

    human.add(limbMesh(hip, knee, 0.066, 0.058, pantsMat));
    const kneeCap = shadowy(new THREE.Mesh(new THREE.SphereGeometry(0.057, 16, 14), pantsMat));
    kneeCap.position.copy(knee);
    human.add(kneeCap);
    human.add(limbMesh(knee, ankle, 0.055, 0.04, pantsMat));

    // shoe
    const shoe = shadowy(new THREE.Mesh(new RoundedBoxGeometry(0.09, 0.056, 0.205, 3, 0.022), shoeMat));
    shoe.position.set(s * 0.115, 0.036, -0.35);
    human.add(shoe);
    const sole = shadowy(new THREE.Mesh(new RoundedBoxGeometry(0.094, 0.014, 0.212, 2, 0.005), soleMat));
    sole.position.set(s * 0.115, 0.007, -0.35);
    human.add(sole);
  }

  // torso (pivoted at hips so person breathes & leans naturally)
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.56, 0.05);
  torsoGroup.rotation.x = -0.06;
  human.add(torsoGroup);

  const torso = shadowy(new THREE.Mesh(new RoundedBoxGeometry(0.34, 0.43, 0.195, 5, 0.075), sweaterMat));
  torso.position.set(0, 0.215, 0);
  torsoGroup.add(torso);

  const collar = shadowy(new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.015, 12, 24), sweaterMat));
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.425, -0.005);
  torsoGroup.add(collar);

  // head & neck
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.42, -0.005);
  torsoGroup.add(headGroup);

  const neck = shadowy(new THREE.Mesh(new THREE.CylinderGeometry(0.041, 0.047, 0.09, 18), skinMat));
  neck.position.set(0, 0.045, 0);
  headGroup.add(neck);

  const head = shadowy(new THREE.Mesh(new THREE.SphereGeometry(0.096, 28, 22), skinMat));
  head.scale.set(0.92, 1.07, 0.98);
  head.position.set(0, 0.155, -0.006);
  headGroup.add(head);

  // ears (adds clean silhouette readability)
  for (const s of [-1, 1]) {
    const ear = shadowy(new THREE.Mesh(new THREE.SphereGeometry(0.02, 12, 10), skinMat));
    ear.scale.set(0.55, 1.05, 0.85);
    ear.position.set(s * 0.088, 0.15, 0.002);
    headGroup.add(ear);
  }

  // sculpted modern hair cap (smooth spherical dome hugging the head, zero boxy edges)
  const hairTop = shadowy(new THREE.Mesh(new THREE.SphereGeometry(0.101, 28, 22, 0, Math.PI * 2, 0, Math.PI * 0.58), hairMat));
  hairTop.scale.set(0.94, 1.06, 1.0);
  hairTop.position.set(0, 0.161, 0.004);
  hairTop.rotation.x = 0.28;
  headGroup.add(hairTop);

  const hairBack = shadowy(new THREE.Mesh(new THREE.SphereGeometry(0.098, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.52), hairMat));
  hairBack.scale.set(0.93, 1.0, 0.96);
  hairBack.position.set(0, 0.148, 0.014);
  hairBack.rotation.x = 1.28;
  headGroup.add(hairBack);

  // arms (pivoted at shoulders so they gently settle forward when seated)
  const arms = [];
  for (const s of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(s * 0.185, 0.375, 0.0);
    torsoGroup.add(arm);

    const shoulderBall = shadowy(new THREE.Mesh(new THREE.SphereGeometry(0.055, 16, 14), sweaterMat));
    arm.add(shoulderBall);

    const elbow = new THREE.Vector3(s * 0.045, -0.195, -0.065);
    const wrist = new THREE.Vector3(s * -0.015, -0.175, -0.275);
    arm.add(limbMesh(new THREE.Vector3(0, 0, 0), elbow, 0.051, 0.043, sweaterMat));
    const elbowBall = shadowy(new THREE.Mesh(new THREE.SphereGeometry(0.042, 14, 12), sweaterMat));
    elbowBall.position.copy(elbow);
    arm.add(elbowBall);
    arm.add(limbMesh(elbow, wrist, 0.042, 0.032, sweaterMat));

    const hand = shadowy(new THREE.Mesh(new RoundedBoxGeometry(0.05, 0.025, 0.082, 3, 0.012), skinMat));
    hand.position.copy(wrist).add(new THREE.Vector3(0, -0.004, -0.042));
    arm.add(hand);
    arms.push(arm);
  }

  // ---------- rolling slide path ----------
  // slide = 0: off-frame to the right; slide = 1: seated cleanly at the desk facing laptop & notebook
  const FLOOR_Y = -0.745;
  const pOut = new THREE.Vector3(1.75, FLOOR_Y, 0.66);
  const pCtrl = new THREE.Vector3(0.82, FLOOR_Y, 0.88);
  const pIn = new THREE.Vector3(0.08, FLOOR_Y, 0.64);
  const path = new THREE.QuadraticBezierCurve3(pOut, pCtrl, pIn);

  const state = {
    slide: 0,      // 0 = out, 1 = seated at desk
    look: 0,       // subtle head turn toward Lumo (0..1)
    work: 0,       // subtle lean/arms settling onto workspace (0..1)
  };
  let prevSlide = 0;
  let wheelAngle = 0;

  function update(t) {
    group.visible = state.slide > 0.005;
    if (!group.visible) { prevSlide = state.slide; return; }

    const u = THREE.MathUtils.clamp(state.slide, 0, 1);
    path.getPoint(u, group.position);

    // smoothly swivel chair from angled entry (0.56 rad) to squared-up desk pose (0.05 rad)
    const baseRot = THREE.MathUtils.lerp(0.58, 0.05, Math.pow(u, 0.72));
    // tiny inertial settle wiggle near arrival
    group.rotation.y = baseRot;

    // roll wheels proportionally to travel distance
    const du = u - prevSlide;
    if (Math.abs(du) > 1e-6) {
      wheelAngle += (du * 1.9) / 0.024;
      for (const w of wheels) w.rotation.x = wheelAngle;
      prevSlide = u;
    }

    // subtle alive breathing & head glance toward Lumo
    const breath = Math.sin(t * 1.8) * 0.012;
    torsoGroup.rotation.x = -0.04 - 0.05 * state.work + breath;
    headGroup.rotation.y = -0.28 * state.look + Math.sin(t * 0.7) * 0.02;
    headGroup.rotation.x = -0.06 * state.work + 0.08 * state.look + breath * 0.6;
    arms[0].rotation.x = 0.08 * (1 - state.work) - 0.02 * state.work;
    arms[1].rotation.x = 0.08 * (1 - state.work) - 0.03 * state.work;
  }

  return { group, state, update };
}
