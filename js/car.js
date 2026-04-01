import * as THREE from "three";

const CAR_RADIUS = 1.08;
const WHEEL_RADIUS = 0.42;
const WHEEL_WIDTH = 0.34;
/** 最高速度（km/h）。内部は m/s = km/h / 3.6 */
export const MAX_SPEED_KMH = 250;
const MAX_SPEED = MAX_SPEED_KMH / 3.6;
/** 前進アクセル（低いほど立ち上がりが穏やか） */
const ACCEL = 27;
/** ブレーキ減速度（低いほど制動が穏やか） */
const BRAKE = 17;
/** 前進 1〜6 速のトルク倍率（低いギアほど立ち上がりが強い）。0 は後退 */
const GEAR_TORQUE = [0.88, 1.08, 0.96, 0.78, 0.62, 0.5, 0.4];
/** 速度 (m/s) がこれ以上なら一段アップ（インデックス = 現在ギア 1〜5） */
const GEAR_UPSHIFT_MS = [12.5, 24, 36, 48, 59.5];
/** 速度がこれ未満なら一段ダウン（インデックス = 落とす先がギア 1〜5） */
const GEAR_DOWNSHIFT_MS = [10.5, 21.5, 33.5, 45.5, 56.5];
/** アップシフト直後の駆動力係数（アクセル時のみ）。1 に近づくまで回復 */
const SHIFT_UP_TRACTION_MIN = 0.34;
const SHIFT_TRACTION_RECOVERY = 5.5;
/** ダウンシフト直後のトルク上乗せ（アクセル時のみ、0〜1 を減衰） */
const SHIFT_DOWN_BOOST_MUL = 0.22;
const SHIFT_BOOST_DECAY = 9;
/**
 * アクセルオフ時の速度保持（1 に近いほどエンジンブレーキ・空気抵抗が弱い）
 * pow(値, dt*60) を毎フレーム掛ける。0.993 は減速が強すぎるので 0.998 付近にする。
 */
const FRICTION = 0.9978;
/** ヨーレートの基準（低いほどハンドルが重い） */
const TURN_RATE = 1.72;
/**
 * アクセル中のハンドブレーキ（通常摩擦は掛からないので専用で弱く効かせる）
 * 1 に近いほど弱い
 */
const HANDBRAKE_THROTTLE_MUL = 0.997;
/**
 * コースティング中のハンドブレーキ（通常の FRICTION の代わりに適用。二重掛けしない）
 * FRICTION より少しだけ強い減衰＝「空転より少し効く」程度
 */
const HANDBRAKE_COAST_DRAG = 0.986;
const REVERSE_MAX = 12;
/** 壁接触時の速度保持（dt*60 ステップあたり。大きいほど減速が緩い） */
const WALL_SPEED_RETAIN_PER_STEP = 0.94;
/** 前進が -Z なので +Z 側が後輪軸（ヨー回転の瞬心に近い） */
const REAR_AXLE_Z = 1.38;
/** これ未満の速さでは旋回・ステア角を効かせない（完全停止相当） */
const MIN_SPEED_FOR_STEERING = 0.06;

const _fwd = new THREE.Vector3();
const _pivotW = new THREE.Vector3();

/**
 * 車体メッシュをゼロから構築（ランサー Evolution X 風セダンの低ポリ近似）
 * 進行方向: ローカル -Z
 */
export function createCar() {
  const group = new THREE.Group();

  const mPearl = new THREE.MeshStandardMaterial({
    color: 0xeef0f4,
    metalness: 0.48,
    roughness: 0.2,
  });
  const mPearlDeep = new THREE.MeshStandardMaterial({
    color: 0xd8dce4,
    metalness: 0.4,
    roughness: 0.3,
  });
  const mBlack = new THREE.MeshStandardMaterial({
    color: 0x08080a,
    metalness: 0.4,
    roughness: 0.75,
  });
  const mRubber = new THREE.MeshStandardMaterial({
    color: 0x121214,
    metalness: 0.08,
    roughness: 0.88,
  });
  const mGlass = new THREE.MeshStandardMaterial({
    color: 0x020408,
    metalness: 0.9,
    roughness: 0.06,
  });
  const mChrome = new THREE.MeshStandardMaterial({
    color: 0xd0d8e2,
    metalness: 0.92,
    roughness: 0.15,
  });
  const mTire = new THREE.MeshStandardMaterial({
    color: 0x0e0e10,
    roughness: 0.97,
    metalness: 0.02,
  });
  const mRim = new THREE.MeshStandardMaterial({
    color: 0xb8c2ce,
    metalness: 0.85,
    roughness: 0.2,
  });
  const mHead = new THREE.MeshStandardMaterial({
    color: 0xf2f6ff,
    emissive: 0xd8e8ff,
    emissiveIntensity: 0.45,
    metalness: 0.4,
    roughness: 0.18,
  });
  const mAmber = new THREE.MeshStandardMaterial({
    color: 0xff9a1a,
    emissive: 0xaa5500,
    emissiveIntensity: 0.4,
    metalness: 0.25,
    roughness: 0.42,
  });
  const mTail = new THREE.MeshStandardMaterial({
    color: 0xff2020,
    emissive: 0x550000,
    emissiveIntensity: 0.55,
    metalness: 0.22,
    roughness: 0.4,
  });

  function add(
    geo,
    mat,
    x,
    y,
    z,
    sx = 1,
    sy = 1,
    sz = 1,
    rx = 0,
    ry = 0,
    rz = 0
  ) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  }

  // ── 下回り・サイドシル ──
  add(new THREE.BoxGeometry(2.24, 0.15, 4.62), mRubber, 0, 0.09, 0);
  add(new THREE.BoxGeometry(2.18, 0.11, 2.48), mBlack, 0, 0.2, 0.02);

  // ── メインボディ（セダンシルエット） ──
  add(new THREE.BoxGeometry(2.08, 0.52, 4.22), mPearl, 0, 0.46, 0.02);

  // ── フロントクリップ ──
  add(new THREE.BoxGeometry(2.02, 0.4, 1.15), mPearlDeep, 0, 0.58, -1.48);
  add(new THREE.BoxGeometry(1.88, 0.23, 1.08), mPearl, 0, 0.76, -1.05, 1, 1, 1, -0.11, 0, 0);

  // ボンネット: 中央スクープ＋左右ヒートベント
  add(new THREE.BoxGeometry(0.46, 0.055, 0.52), mBlack, 0, 0.9, -1.22, 1, 1, 1, -0.09, 0, 0);
  add(new THREE.BoxGeometry(0.24, 0.038, 0.38), mBlack, -0.64, 0.88, -0.98, 1, 1, 1, -0.07, 0, 0);
  add(new THREE.BoxGeometry(0.24, 0.038, 0.38), mBlack, 0.64, 0.88, -0.98, 1, 1, 1, -0.07, 0, 0);

  // ── キャビン・ルーフ ──
  add(new THREE.BoxGeometry(1.78, 0.55, 2.12), mBlack, 0, 1.1, 0.06);
  add(new THREE.BoxGeometry(1.52, 0.26, 1.88), mPearl, 0, 1.32, 0.08);

  add(
    new THREE.BoxGeometry(1.54, 0.45, 0.09),
    mGlass,
    0,
    1.16,
    -0.68,
    1,
    1,
    1,
    -0.5,
    0,
    0
  );
  add(
    new THREE.BoxGeometry(1.46, 0.4, 0.09),
    mGlass,
    0,
    1.14,
    0.98,
    1,
    1,
    1,
    0.3,
    0,
    0
  );

  // ── トランク・クォーター ──
  add(new THREE.BoxGeometry(1.86, 0.3, 0.95), mPearlDeep, 0, 0.64, 1.36, 1, 1, 1, 0.07, 0, 0);

  // ── フロントバンパー: リップ＋スプリッター ──
  add(new THREE.BoxGeometry(2.16, 0.24, 0.42), mBlack, 0, 0.23, -2.16);
  add(new THREE.BoxGeometry(2.06, 0.1, 0.22), mPearl, 0, 0.35, -2.04);
  add(new THREE.BoxGeometry(2.04, 0.045, 0.14), mBlack, 0, 0.14, -2.28);

  // ── 「ジェットファイター」グリル＋ナンバー帯 ──
  add(new THREE.BoxGeometry(1.72, 0.34, 0.13), mBlack, 0, 0.39, -2.1, 1, 1, 1, 0.07, 0, 0);
  add(new THREE.BoxGeometry(1.5, 0.09, 0.07), mChrome, 0, 0.52, -2.05);

  // コーナー下部インテーク
  add(new THREE.BoxGeometry(0.38, 0.2, 0.16), mBlack, -0.9, 0.25, -2.08);
  add(new THREE.BoxGeometry(0.38, 0.2, 0.16), mBlack, 0.9, 0.25, -2.08);

  // ── ヘッドライト（上下2段のシャープな塊） ──
  add(new THREE.BoxGeometry(0.48, 0.1, 0.11), mHead, -0.66, 0.5, -2.16);
  add(new THREE.BoxGeometry(0.48, 0.08, 0.1), mHead, -0.66, 0.38, -2.14);
  add(new THREE.BoxGeometry(0.48, 0.1, 0.11), mHead, 0.66, 0.5, -2.16);
  add(new THREE.BoxGeometry(0.48, 0.08, 0.1), mHead, 0.66, 0.38, -2.14);
  add(new THREE.BoxGeometry(0.09, 0.055, 0.06), mAmber, -1.0, 0.42, -2.02);
  add(new THREE.BoxGeometry(0.09, 0.055, 0.06), mAmber, 1.0, 0.42, -2.02);

  // ── フェンダー後方ベント ──
  add(new THREE.BoxGeometry(0.07, 0.24, 0.38), mBlack, -1.06, 0.58, -0.52, 1, 1, 1, 0, 0, 0.1);
  add(new THREE.BoxGeometry(0.07, 0.24, 0.38), mBlack, 1.06, 0.58, -0.52, 1, 1, 1, 0, 0, -0.1);

  // ── サイドスカート ──
  add(new THREE.BoxGeometry(2.12, 0.13, 2.42), mBlack, 0, 0.21, 0.04);

  // ── ドア・ウェストライン ──
  add(new THREE.BoxGeometry(0.22, 0.05, 0.045), mBlack, -1.04, 0.8, 0.18);
  add(new THREE.BoxGeometry(0.22, 0.05, 0.045), mBlack, 1.04, 0.8, 0.18);
  add(new THREE.BoxGeometry(0.22, 0.05, 0.045), mBlack, -1.04, 0.8, -0.52);
  add(new THREE.BoxGeometry(0.22, 0.05, 0.045), mBlack, 1.04, 0.8, -0.52);
  add(new THREE.BoxGeometry(0.05, 0.11, 2.32), mChrome, -1.04, 0.76, 0.04);
  add(new THREE.BoxGeometry(0.05, 0.11, 2.32), mChrome, 1.04, 0.76, 0.04);

  // ── ドアミラー ──
  add(new THREE.BoxGeometry(0.17, 0.1, 0.15), mBlack, -1.18, 1.16, -0.38);
  add(new THREE.BoxGeometry(0.17, 0.1, 0.15), mBlack, 1.18, 1.16, -0.38);

  // ── リアバンパー・ディフューザー風 ──
  add(new THREE.BoxGeometry(2.14, 0.3, 0.46), mBlack, 0, 0.27, 2.12);
  add(new THREE.BoxGeometry(1.4, 0.06, 0.2), mBlack, 0, 0.12, 2.18);

  // ── テールランプ（左右＋ガーニッシュ） ──
  add(new THREE.BoxGeometry(0.58, 0.15, 0.1), mTail, -0.74, 0.54, 2.16);
  add(new THREE.BoxGeometry(0.58, 0.15, 0.1), mTail, 0.74, 0.54, 2.16);
  add(new THREE.BoxGeometry(0.4, 0.09, 0.08), mTail, 0, 0.5, 2.17);

  // ── 大型リアウイング（メイン・ガーニー・エンドプレート・支柱） ──
  add(new THREE.BoxGeometry(1.78, 0.045, 0.3), mBlack, 0, 1.14, 1.9);
  add(new THREE.BoxGeometry(1.7, 0.035, 0.2), mPearlDeep, 0, 1.24, 1.92);
  add(new THREE.BoxGeometry(0.11, 0.34, 0.28), mBlack, -0.84, 1.0, 1.88);
  add(new THREE.BoxGeometry(0.11, 0.34, 0.28), mBlack, 0.84, 1.0, 1.88);
  add(new THREE.BoxGeometry(0.09, 0.28, 0.09), mBlack, -0.8, 0.8, 1.84);
  add(new THREE.BoxGeometry(0.09, 0.28, 0.09), mBlack, 0.8, 0.8, 1.84);

  function createWheelMesh() {
    const w = new THREE.Group();
    const tg = new THREE.CylinderGeometry(
      WHEEL_RADIUS,
      WHEEL_RADIUS,
      WHEEL_WIDTH,
      28,
      1
    );
    tg.rotateZ(Math.PI / 2);
    const tire = new THREE.Mesh(tg, mTire);
    tire.castShadow = true;
    w.add(tire);

    const rg = new THREE.CylinderGeometry(
      WHEEL_RADIUS * 0.63,
      WHEEL_RADIUS * 0.63,
      WHEEL_WIDTH + 0.04,
      24,
      1
    );
    rg.rotateZ(Math.PI / 2);
    const rimDisk = new THREE.Mesh(rg, mRim);
    rimDisk.castShadow = true;
    w.add(rimDisk);

    const hubG = new THREE.CylinderGeometry(
      WHEEL_RADIUS * 0.2,
      WHEEL_RADIUS * 0.2,
      WHEEL_WIDTH + 0.14,
      16,
      1
    );
    hubG.rotateZ(Math.PI / 2);
    const hub = new THREE.Mesh(hubG, mBlack);
    hub.castShadow = true;
    w.add(hub);

    const ringOut = new THREE.TorusGeometry(WHEEL_RADIUS * 0.63, 0.024, 10, 44);
    ringOut.rotateY(Math.PI / 2);
    const r1 = new THREE.Mesh(ringOut, mRim);
    r1.castShadow = true;
    w.add(r1);

    const ringIn = new THREE.TorusGeometry(WHEEL_RADIUS * 0.4, 0.018, 8, 36);
    ringIn.rotateY(Math.PI / 2);
    const r2 = new THREE.Mesh(ringIn, mRim);
    r2.castShadow = true;
    w.add(r2);

    return w;
  }

  const wheelFL = createWheelMesh();
  const wheelFR = createWheelMesh();

  const steerL = new THREE.Group();
  steerL.position.set(1.06, WHEEL_RADIUS, -1.38);
  const steerR = new THREE.Group();
  steerR.position.set(-1.06, WHEEL_RADIUS, -1.38);
  steerL.add(wheelFL);
  steerR.add(wheelFR);

  const wheelRL = createWheelMesh();
  wheelRL.position.set(1.06, WHEEL_RADIUS, 1.38);
  const wheelRR = createWheelMesh();
  wheelRR.position.set(-1.06, WHEEL_RADIUS, 1.38);

  group.add(steerL, steerR, wheelRL, wheelRR);

  const wheels = [wheelFL, wheelFR, wheelRL, wheelRR];
  const steerGroups = [steerL, steerR];

  const dustCount = 48;
  const dustGeo = new THREE.BufferGeometry();
  const dustPos = new Float32Array(dustCount * 3);
  const dustLife = new Float32Array(dustCount);
  dustGeo.setAttribute("position", new THREE.Float32BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({
    color: 0xc4b8a8,
    size: 0.28,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const dust = new THREE.Points(dustGeo, dustMat);
  dust.frustumCulled = false;
  group.add(dust);

  const state = {
    speed: 0,
    /** 0=R、1〜6=前進（オートマ） */
    gear: 1,
    /** アップシフト後の駆動力（1=通常） */
    shiftTraction: 1,
    /** ダウンシフト後のトルクブースト残量 0〜1 */
    shiftBoost: 0,
    /** エンジン回転の正規化 0〜1（ギア比を反映、サウンド用） */
    engineRpmNorm: 0,
    steering: 0,
    wheelMeshes: wheels,
    steerGroups,
    dustPos,
    dustLife,
    dustGeo,
    dust,
  };

  return { mesh: group, state };
}

/**
 * 速度に応じてオートマのギアを更新（state.gear を書き換え）
 * @param {number} speed 前進正・後退負 (m/s)
 */
function updateAutomaticGear(state, speed) {
  let gear = state.gear;
  if (speed < 0) {
    state.gear = 0;
    return;
  }
  if (speed >= 0) {
    if (speed < 0.02) {
      gear = 1;
    } else if (gear === 0) {
      gear = 1;
    } else {
      while (gear < 6 && speed >= GEAR_UPSHIFT_MS[gear - 1]) {
        gear += 1;
      }
      while (gear > 1 && speed < GEAR_DOWNSHIFT_MS[gear - 2]) {
        gear -= 1;
      }
    }
    state.gear = gear;
  }
}

/**
 * HUD 用のギア表記（例: D3 / R）
 */
export function formatGearHud(gear) {
  if (gear === 0) return "R";
  return `D${gear}`;
}

/**
 * 車速とギアからエンジン回転の目安（0〜1）。同じ車速でもギアが違えば回転が変わる。
 */
export function computeEngineRpmNorm(speed, gear) {
  const s = Math.abs(speed);
  if (gear === 0) {
    return Math.min(1, s / REVERSE_MAX * 0.92);
  }
  if (gear < 1) return 0;
  const top = gear >= 6 ? MAX_SPEED : GEAR_UPSHIFT_MS[gear - 1];
  return Math.min(1, Math.max(0, speed) / top);
}

/**
 * 車の物理更新（トラック拘束は呼び出し側で curve に対して）
 * @returns {{ hitWall: boolean; shiftPulse: number }} shiftPulse: 前進ギアで 1=アップ -1=ダウン 0=なし
 */
export function updateCarPhysics(
  car,
  state,
  input,
  dt,
  curve,
  constrainToTrackFn
) {
  const g = car;
  let shiftPulse = 0;

  state.shiftTraction += (1 - state.shiftTraction) * Math.min(1, dt * SHIFT_TRACTION_RECOVERY);
  state.shiftBoost *= Math.exp(-dt * SHIFT_BOOST_DECAY);

  const gearAtFrameStart = state.gear;
  let { speed } = state;

  const accel = input.forward ? 1 : 0;
  const brake = input.backward ? 1 : 0;
  const steer =
    (input.left ? 1 : 0) - (input.right ? 1 : 0);
  const hb = input.handbrake;

  const driveGear =
    speed < 0 ? 0 : state.gear === 0 ? 1 : state.gear;
  const torqueMul = GEAR_TORQUE[driveGear];
  const tractionMul = accel > 0 ? state.shiftTraction : 1;
  const downBoostMul =
    accel > 0 ? 1 + SHIFT_DOWN_BOOST_MUL * state.shiftBoost : 1;

  if (accel > 0) {
    if (speed >= -0.5) {
      const drag = 1 - Math.min(1, speed / MAX_SPEED) * 0.42;
      speed +=
        ACCEL *
        torqueMul *
        tractionMul *
        downBoostMul *
        dt *
        drag;
      if (speed > MAX_SPEED) speed = MAX_SPEED;
    } else {
      speed += ACCEL * GEAR_TORQUE[0] * dt * 1.05;
    }
    if (hb) {
      speed *= Math.pow(HANDBRAKE_THROTTLE_MUL, dt * 60);
    }
  } else if (brake > 0) {
    if (speed > 0.5) {
      speed -= BRAKE * dt;
      if (speed < 0) speed = 0;
    } else {
      speed -= ACCEL * 0.55 * dt;
      if (speed < -REVERSE_MAX) speed = -REVERSE_MAX;
    }
  } else {
    speed *= Math.pow(hb ? HANDBRAKE_COAST_DRAG : FRICTION, dt * 60);
    if (Math.abs(speed) < 0.02) speed = 0;
  }

  const speedAbs = Math.abs(speed);
  const turnDir = speed >= 0 ? 1 : -1;
  const turnFactor =
    turnDir *
    (0.74 + 0.16 * (1 - Math.min(1, speedAbs / MAX_SPEED)));
  const speedSteerGain = 0.4 + 0.34 * Math.min(1, speedAbs / 19);
  const yawDelta = steer * TURN_RATE * dt * speedSteerGain;

  let dy = yawDelta * turnFactor;
  if (speedAbs < 12) {
    dy *= 1.04 + 0.06 * (1 - speedAbs / 12);
  }

  if (
    Math.abs(dy) > 1e-7 &&
    speedAbs > MIN_SPEED_FOR_STEERING
  ) {
    _pivotW.set(0, 0, REAR_AXLE_Z);
    _pivotW.applyQuaternion(g.quaternion).add(g.position);
    g.position.sub(_pivotW);
    g.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), dy);
    g.position.add(_pivotW);
    g.rotation.y += dy;
  }

  _fwd.set(0, 0, -1);
  _fwd.applyQuaternion(g.quaternion);

  g.position.addScaledVector(_fwd, speed * dt);

  let hitWall = false;
  if (constrainToTrackFn && curve) {
    hitWall = constrainToTrackFn(curve, g.position, CAR_RADIUS);
    if (hitWall) {
      speed *= Math.pow(WALL_SPEED_RETAIN_PER_STEP, dt * 60);
    }
  }

  state.speed = speed;
  updateAutomaticGear(state, speed);

  if (state.gear !== gearAtFrameStart) {
    if (gearAtFrameStart >= 1 && state.gear >= 1) {
      if (state.gear > gearAtFrameStart) {
        state.shiftTraction = Math.min(state.shiftTraction, SHIFT_UP_TRACTION_MIN);
        shiftPulse = 1;
      } else {
        state.shiftBoost = 1;
        shiftPulse = -1;
      }
    }
  }

  state.engineRpmNorm = computeEngineRpmNorm(state.speed, state.gear);
  state.steering = steer;

  const spin = (speed * dt) / WHEEL_RADIUS;
  for (const w of state.wheelMeshes) {
    w.rotation.x += spin;
  }
  const steerAngle =
    speedAbs > MIN_SPEED_FOR_STEERING
      ? steer *
        0.3 *
        Math.min(1, 0.48 + 0.32 * Math.min(1, speedAbs / 9))
      : 0;
  state.steerGroups[0].rotation.y = steerAngle;
  state.steerGroups[1].rotation.y = steerAngle;

  updateDust(g, state, input, dt, speedAbs);

  return { hitWall, shiftPulse };
}

function updateDust(group, state, input, dt, speedAbs) {
  const { dustPos, dustLife, dustGeo } = state;
  const n = dustLife.length;
  for (let i = 0; i < n; i++) {
    if (dustLife[i] > 0) {
      dustLife[i] -= dt * 2.2;
      dustPos[i * 3 + 1] += dt * 1.2;
      dustPos[i * 3] += (Math.random() - 0.5) * dt * 0.8;
      dustPos[i * 3 + 2] += (Math.random() - 0.5) * dt * 0.8;
    }
  }
  if (input.forward && speedAbs > 6 && Math.random() < dt * 14) {
    for (let k = 0; k < 3; k++) {
      let slot = -1;
      for (let i = 0; i < n; i++) {
        if (dustLife[i] <= 0) {
          slot = i;
          break;
        }
      }
      if (slot < 0) {
        slot = (Math.random() * n) | 0;
      }
      dustLife[slot] = 0.6 + Math.random() * 0.3;
      dustPos[slot * 3] = (Math.random() - 0.5) * 1.2;
      dustPos[slot * 3 + 1] = 0.1;
      dustPos[slot * 3 + 2] = 1.6 + Math.random() * 0.4;
    }
  }
  dustGeo.attributes.position.needsUpdate = true;
  state.dust.material.opacity = 0.5;
}

export function resetCar(car, state, curve) {
  const t = 0.015;
  const p = curve.getPointAt(t);
  const tan = curve.getTangentAt(t).normalize();
  const up = new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3().crossVectors(tan, up).normalize();
  car.position.copy(p);
  car.position.y = 0;
  car.position.addScaledVector(side, -2.2);
  const yaw = Math.atan2(-tan.x, -tan.z);
  car.rotation.set(0, yaw, 0);
  state.speed = 0;
  state.gear = 1;
  state.shiftTraction = 1;
  state.shiftBoost = 0;
  state.engineRpmNorm = 0;
  if (state.steerGroups) {
    state.steerGroups[0].rotation.y = 0;
    state.steerGroups[1].rotation.y = 0;
  }
}

export function getCarForward(car) {
  _fwd.set(0, 0, -1);
  _fwd.applyQuaternion(car.quaternion);
  return _fwd.clone();
}

export function getCarRadius() {
  return CAR_RADIUS;
}
