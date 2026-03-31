const TOTAL_LAPS = 3;

const MINI_PAD = 10;
const MINI_LOGICAL_W = 200;
const MINI_LOGICAL_H = 160;

export function createUI() {
  const elSpeed = document.getElementById("hud-speed");
  const elGear = document.getElementById("hud-gear");
  const elLap = document.getElementById("hud-lap");
  const elLapTime = document.getElementById("hud-lap-time");
  const elBest = document.getElementById("hud-best");
  const loadScreen = document.getElementById("load-screen");
  const countdownOverlay = document.getElementById("countdown-overlay");
  const countdownText = document.getElementById("countdown-text");
  const finishModal = document.getElementById("finish-modal");
  const finishLaps = document.getElementById("finish-laps");
  const finishTotal = document.getElementById("finish-total");
  const btnRestart = document.getElementById("btn-restart");
  const pauseOverlay = document.getElementById("pause-overlay");
  const minimapCanvas = document.getElementById("minimap-canvas");

  /** @type {ReturnType<typeof import("./track.js").getMinimapPolylineData> | null} */
  let minimapData = null;
  let minimapBufW = 0;
  let minimapBufH = 0;

  function hideLoad() {
    if (loadScreen) loadScreen.classList.add("hidden");
  }

  function updateHud({ speedKmh, lapIndex, lapTimeStr, bestStr, gearLabel }) {
    elSpeed.textContent = String(Math.round(speedKmh));
    if (elGear && gearLabel != null) {
      elGear.textContent = gearLabel;
    }
    elLap.textContent = `${lapIndex} / ${TOTAL_LAPS}`;
    elLapTime.textContent = `ラップ: ${lapTimeStr}`;
    elBest.textContent = bestStr;
  }

  function showCountdown(text, visible) {
    countdownOverlay.style.display = visible ? "flex" : "none";
    countdownText.textContent = text;
  }

  function showFinish({ totalStr, lapRows, onRestart }) {
    finishTotal.textContent = totalStr;
    finishLaps.innerHTML = lapRows
      .map((t, i) => `<li>ラップ ${i + 1}: ${t} 秒</li>`)
      .join("");
    finishModal.classList.add("visible");
    btnRestart.onclick = () => {
      finishModal.classList.remove("visible");
      onRestart();
    };
  }

  function hideFinish() {
    finishModal.classList.remove("visible");
  }

  function showPause(visible) {
    if (!pauseOverlay) return;
    pauseOverlay.style.display = visible ? "flex" : "none";
  }

  function initMinimap(data) {
    minimapData = data;
  }

  function ensureMinimapBuffer() {
    if (!minimapCanvas) return null;
    const rect = minimapCanvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const bw = Math.max(1, Math.round(rect.width * dpr));
    const bh = Math.max(1, Math.round(rect.height * dpr));
    if (bw !== minimapBufW || bh !== minimapBufH) {
      minimapBufW = bw;
      minimapBufH = bh;
      minimapCanvas.width = bw;
      minimapCanvas.height = bh;
    }
    return minimapCanvas.getContext("2d");
  }

  function worldToMini(x, z, data) {
    const innerW = MINI_LOGICAL_W - MINI_PAD * 2;
    const innerH = MINI_LOGICAL_H - MINI_PAD * 2;
    const nx = (x - data.minX) / (data.maxX - data.minX);
    const nz = (z - data.minZ) / (data.maxZ - data.minZ);
    return {
      x: MINI_PAD + nx * innerW,
      y: MINI_PAD + nz * innerH,
    };
  }

  /**
   * @param {{ x: number; z: number; yaw: number }} p
   */
  function updateMinimap(p) {
    if (!minimapCanvas || !minimapData) return;
    const ctx = ensureMinimapBuffer();
    if (!ctx) return;

    const dpr = minimapBufW / MINI_LOGICAL_W;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = "#0a1018";
    ctx.fillRect(0, 0, MINI_LOGICAL_W, MINI_LOGICAL_H);

    const data = minimapData;

    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    const pts = data.points;
    if (pts.length > 0) {
      ctx.strokeStyle = "#374a62";
      ctx.lineWidth = 5;
      ctx.beginPath();
      const p0 = worldToMini(pts[0].x, pts[0].z, data);
      ctx.moveTo(p0.x, p0.y);
      for (let i = 1; i < pts.length; i++) {
        const q = worldToMini(pts[i].x, pts[i].z, data);
        ctx.lineTo(q.x, q.y);
      }
      ctx.closePath();
      ctx.stroke();

      ctx.strokeStyle = "#a8bddf";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      for (let i = 1; i < pts.length; i++) {
        const q = worldToMini(pts[i].x, pts[i].z, data);
        ctx.lineTo(q.x, q.y);
      }
      ctx.closePath();
      ctx.stroke();
    }

    const a1 = worldToMini(data.startLineX1, data.startLineZ1, data);
    const a2 = worldToMini(data.startLineX2, data.startLineZ2, data);
    ctx.strokeStyle = "rgba(100, 220, 170, 0.95)";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(a1.x, a1.y);
    ctx.lineTo(a2.x, a2.y);
    ctx.stroke();

    const cx = worldToMini(p.x, p.z, data);
    const sx = -Math.sin(p.yaw);
    const sz = -Math.cos(p.yaw);
    const spanX = data.maxX - data.minX;
    const spanZ = data.maxZ - data.minZ;
    const innerW = MINI_LOGICAL_W - MINI_PAD * 2;
    const innerH = MINI_LOGICAL_H - MINI_PAD * 2;
    const udx = (sx / spanX) * innerW;
    const udz = (sz / spanZ) * innerH;
    const mag = Math.hypot(udx, udz) || 1;
    const ndx = (udx / mag) * 9;
    const ndy = (udz / mag) * 9;

    ctx.fillStyle = "#ffcc44";
    ctx.strokeStyle = "#1a1a1a";
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(cx.x + ndx, cx.y + ndy);
    ctx.lineTo(cx.x - ndx * 0.55 + ndy * 0.45, cx.y - ndy * 0.55 - ndx * 0.45);
    ctx.lineTo(cx.x - ndx * 0.55 - ndy * 0.45, cx.y - ndy * 0.55 + ndx * 0.45);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  return {
    hideLoad,
    updateHud,
    showCountdown,
    showFinish,
    hideFinish,
    showPause,
    initMinimap,
    updateMinimap,
    TOTAL_LAPS,
  };
}
