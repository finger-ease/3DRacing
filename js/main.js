import { createSceneSystem, updateChaseCamera, onResize } from "./scene.js";
import {
  createTrackCurve,
  buildTrackMesh,
  constrainToTrack,
  getTrackProjection,
  getMinimapPolylineData,
} from "./track.js";
import {
  createCar,
  updateCarPhysics,
  resetCar,
  getCarForward,
  formatGearHud,
} from "./car.js";
import { createInput } from "./input.js";
import { createUI } from "./ui.js";
import { createGameAudio } from "./audio.js";

function main() {
  const canvas = document.getElementById("game-canvas");
  if (!canvas) {
    throw new Error("#game-canvas が見つかりません");
  }

  const audio = createGameAudio();
  audio.bindUserGesture();
  const { scene, camera, renderer } = createSceneSystem(canvas);

  const curve = createTrackCurve();
  const { group: trackGroup } = buildTrackMesh(curve);
  scene.add(trackGroup);

  const { mesh: car, state: carState } = createCar();
  scene.add(car);

  const input = createInput();
  const ui = createUI();
  ui.initMinimap(getMinimapPolylineData(curve));

  function syncMinimap() {
    ui.updateMinimap({
      x: car.position.x,
      z: car.position.z,
      yaw: car.rotation.y,
    });
  }

  resetCar(car, carState, curve);

  let gameState = "countdown"; // countdown | racing | finished
  let countdownPhase = 3;
  let countdownTimer = 0;
  let prevT = 0;
  let midCrossed = false;
  let currentLap = 1;
  let lapStartMs = 0;
  const lapTimes = [];
  let bestLapMs = null;
  let raceStartMs = 0;
  let lastRestart = false;
  let paused = false;
  let pauseBegin = null;

  function formatTime(ms) {
    if (ms == null || !Number.isFinite(ms)) return "—";
    const s = ms / 1000;
    return s.toFixed(2);
  }

  function restartRace() {
    resetCar(car, carState, curve);
    gameState = "countdown";
    countdownPhase = 3;
    countdownTimer = 0;
    prevT = 0;
    midCrossed = false;
    currentLap = 1;
    lapTimes.length = 0;
    lapStartMs = 0;
    raceStartMs = 0;
    bestLapMs = null;
    ui.showCountdown("3", true);
    ui.hideFinish();
    paused = false;
    pauseBegin = null;
    ui.showPause(false);
    audio.resume();
    audio.playCountdownTick();
  }

  restartRace();

  window.addEventListener("resize", () => onResize(camera, renderer, canvas));

  let lastT = performance.now() / 1000;

  function tick(nowMs) {
    const now = nowMs / 1000;
    let dt = now - lastT;
    lastT = now;
    if (dt > 0.1) dt = 0.1;

    const inp = input.getState();
    let engineShiftPulse = 0;

    if (inp.restart && !lastRestart) {
      restartRace();
    }
    lastRestart = inp.restart;

    if (inp.pauseToggle && gameState === "racing") {
      if (!paused) {
        paused = true;
        pauseBegin = performance.now();
        ui.showPause(true);
      } else {
        const pauseDur = performance.now() - pauseBegin;
        lapStartMs += pauseDur;
        raceStartMs += pauseDur;
        paused = false;
        pauseBegin = null;
        ui.showPause(false);
      }
    }

    if (gameState === "countdown") {
      countdownTimer += dt;
      if (countdownPhase === 3 && countdownTimer >= 0.9) {
        countdownPhase = 2;
        countdownTimer = 0;
        ui.showCountdown("2", true);
        audio.playCountdownTick();
      } else if (countdownPhase === 2 && countdownTimer >= 0.9) {
        countdownPhase = 1;
        countdownTimer = 0;
        ui.showCountdown("1", true);
        audio.playCountdownTick();
      } else if (countdownPhase === 1 && countdownTimer >= 0.9) {
        countdownPhase = 0;
        countdownTimer = 0;
        ui.showCountdown("GO!", true);
        audio.playGo();
      } else if (countdownPhase === 0 && countdownTimer >= 0.55) {
        ui.showCountdown("", false);
        gameState = "racing";
        raceStartMs = performance.now();
        lapStartMs = raceStartMs;
        const proj = getTrackProjection(curve, car.position);
        prevT = proj.t;
      }
    }

    if (gameState === "racing" && !paused) {
      const phys = updateCarPhysics(car, carState, inp, dt, curve, constrainToTrack);
      engineShiftPulse = phys.shiftPulse ?? 0;
      if (phys.hitWall) {
        audio.playWallRub();
      }

      const proj = getTrackProjection(curve, car.position);
      const currT = proj.t;
      const tan = proj.tangent;
      const forward = getCarForward(car);
      const forwardDot = forward.dot(tan);

      if (currT > 0.42 && currT < 0.58) {
        midCrossed = true;
      }

      if (prevT > 0.88 && currT < 0.12 && midCrossed && forwardDot > 0.25) {
        const lapEnd = performance.now();
        const lapMs = lapEnd - lapStartMs;
        lapTimes.push(lapMs);
        if (bestLapMs == null || lapMs < bestLapMs) bestLapMs = lapMs;
        midCrossed = false;
        lapStartMs = lapEnd;
        currentLap += 1;
        if (currentLap > ui.TOTAL_LAPS) {
          gameState = "finished";
          paused = false;
          pauseBegin = null;
          ui.showPause(false);
          audio.playFinish();
          const totalMs = lapEnd - raceStartMs;
          ui.showFinish({
            totalStr: `総タイム: ${formatTime(totalMs)} 秒`,
            lapRows: lapTimes.map((m) => formatTime(m)),
            onRestart: () => restartRace(),
          });
        } else {
          audio.playLap();
        }
      }

      prevT = currT;
    } else if (gameState === "countdown") {
      audio.updateEngine({
        speedAbs: 0,
        throttle: inp.forward,
        mode: "idle",
        gear: 1,
      });
      updateChaseCamera(camera, car, dt);
      syncMinimap();
      renderer.render(scene, camera);
      requestAnimationFrame(tick);
      return;
    }

    if (paused && gameState === "racing") {
      audio.updateEngine({
        speedAbs: 0,
        throttle: false,
        mode: "off",
        gear: carState.gear,
      });
      updateChaseCamera(camera, car, dt);
      const lapMs =
        pauseBegin != null ? pauseBegin - lapStartMs : performance.now() - lapStartMs;
      ui.updateHud({
        speedKmh: Math.round(Math.abs(carState.speed) * 3.6),
        lapIndex: Math.min(currentLap, ui.TOTAL_LAPS),
        lapTimeStr: formatTime(lapMs),
        bestStr: bestLapMs != null ? formatTime(bestLapMs) : "—",
        gearLabel: formatGearHud(carState.gear),
      });
      syncMinimap();
      renderer.render(scene, camera);
      requestAnimationFrame(tick);
      return;
    }

    if (gameState === "racing") {
      audio.updateEngine({
        speedAbs: Math.abs(carState.speed),
        throttle: inp.forward,
        mode: "racing",
        gear: carState.gear,
        rpmNorm: carState.engineRpmNorm,
        shiftPulse: engineShiftPulse,
      });
      updateChaseCamera(camera, car, dt);
    } else if (gameState === "finished") {
      audio.updateEngine({
        speedAbs: 0,
        throttle: false,
        mode: "off",
        gear: carState.gear,
      });
      updateChaseCamera(camera, car, dt);
    }

    const speedKmh = Math.abs(carState.speed) * 3.6;
    let lapTimeMs;
    if (gameState === "racing") {
      lapTimeMs = performance.now() - lapStartMs;
    } else {
      lapTimeMs = lapTimes[lapTimes.length - 1] ?? 0;
    }
    ui.updateHud({
      speedKmh,
      lapIndex: Math.min(currentLap, ui.TOTAL_LAPS),
      lapTimeStr: formatTime(lapTimeMs),
      bestStr:
        bestLapMs != null ? formatTime(bestLapMs) : "—",
      gearLabel: formatGearHud(carState.gear),
    });
    syncMinimap();

    renderer.render(scene, camera);
    requestAnimationFrame(tick);
  }

  ui.hideLoad();
  requestAnimationFrame(tick);
}

try {
  main();
} catch (err) {
  console.error(err);
  const ls = document.getElementById("load-screen");
  if (ls) {
    ls.classList.remove("hidden");
    ls.innerHTML = [
      "<h1>Oval Sprint</h1>",
      "<p><strong>初期化に失敗しました。</strong></p>",
      "<p>HTML を <code>file://</code> で直接開いている場合は、ローカル HTTP サーバーで開いてください（例: <code>npx serve .</code> または VS Code の Live Server）。</p>",
      "<p>WebGL が無効な環境や、開発者ツールのコンソールに表示されるエラーも確認してください。</p>",
      `<p style="color:#f88;font-size:13px;margin-top:12px;">${String(err && err.message ? err.message : err)}</p>`,
    ].join("");
  }
}
