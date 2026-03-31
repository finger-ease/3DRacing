import * as THREE from "three";

/**
 * シーン・レンダラー・カメラ・ライト・地面を初期化する
 */
export function createSceneSystem(canvas) {
  const scene = new THREE.Scene();
  const bg = new THREE.Color(0x6eb8ff);
  const bg2 = new THREE.Color(0xd4e8ff);
  scene.background = bg;
  scene.fog = new THREE.Fog(0xb8d4f0, 120, 420);

  const camera = new THREE.PerspectiveCamera(
    55,
    canvas.clientWidth / Math.max(canvas.clientHeight, 1),
    0.1,
    800
  );
  camera.position.set(0, 12, 18);

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const hemi = new THREE.HemisphereLight(0x87ceeb, 0x3d5c2e, 0.55);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff5e6, 1.35);
  sun.position.set(40, 60, 25);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 0.5;
  sun.shadow.camera.far = 320;
  sun.shadow.camera.left = -200;
  sun.shadow.camera.right = 200;
  sun.shadow.camera.top = 200;
  sun.shadow.camera.bottom = -200;
  sun.shadow.bias = -0.0002;
  scene.add(sun);

  const ambient = new THREE.AmbientLight(0x404868, 0.35);
  scene.add(ambient);

  const groundGeo = new THREE.PlaneGeometry(960, 960);
  const groundMat = new THREE.MeshStandardMaterial({
    color: 0x3d6b3d,
    roughness: 0.95,
    metalness: 0,
  });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  ground.receiveShadow = true;
  scene.add(ground);

  return { scene, camera, renderer, ground };
}

/**
 * 3人称カメラ追従（位置のみ補間、注視は車両）
 */
export function updateChaseCamera(camera, carObject, dt, smooth = 10) {
  const carPos = carObject.position;
  const yaw = carObject.rotation.y;
  const offset = new THREE.Vector3(0, 5.5, 11);
  offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
  const targetPos = carPos.clone().add(offset);
  const alpha = 1 - Math.exp(-smooth * dt);
  camera.position.lerp(targetPos, alpha);
  const lookAt = new THREE.Vector3(carPos.x, carPos.y + 1.2, carPos.z);
  camera.lookAt(lookAt);
}

export function onResize(camera, renderer, canvas) {
  const w = canvas.clientWidth;
  const h = Math.max(canvas.clientHeight, 1);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
}
