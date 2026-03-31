/**
 * キーボード入力（WASD / 矢印 / Space / R）
 */
export function createInput() {
  const keys = new Set();

  let pausePressed = false;

  function onDown(e) {
    keys.add(e.code);
    if (
      [
        "ArrowUp",
        "ArrowDown",
        "ArrowLeft",
        "ArrowRight",
        "Space",
      ].includes(e.code)
    ) {
      e.preventDefault();
    }
    if (e.code === "Escape" || e.code === "KeyP") {
      e.preventDefault();
      pausePressed = true;
    }
  }

  function onUp(e) {
    keys.delete(e.code);
  }

  window.addEventListener("keydown", onDown);
  window.addEventListener("keyup", onUp);

  function getState() {
    const pauseToggle = pausePressed;
    pausePressed = false;
    return {
      forward: keys.has("KeyW") || keys.has("ArrowUp"),
      backward: keys.has("KeyS") || keys.has("ArrowDown"),
      left: keys.has("KeyA") || keys.has("ArrowLeft"),
      right: keys.has("KeyD") || keys.has("ArrowRight"),
      handbrake: keys.has("Space"),
      restart: keys.has("KeyR"),
      pauseToggle,
    };
  }

  function dispose() {
    window.removeEventListener("keydown", onDown);
    window.removeEventListener("keyup", onUp);
  }

  return { getState, dispose, keys };
}
