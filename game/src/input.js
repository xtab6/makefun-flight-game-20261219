// Keyboard, mouse and touch input, normalised into one steer vector the flight loop reads.
// Keys bank and pitch the aircraft; holding the pointer over the canvas steers toward it;
// a touch drag does the same. Discrete actions (start, pause, mute, restart) are queued
// as events so the main loop can react once per press, never once per frame.

export function createInput(canvas) {
  const keys = new Set();
  const queue = [];
  const pointer = { active: false, x: 0, y: 0, down: false };

  const GAME_KEYS = new Set([
    'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space',
    'KeyA', 'KeyD', 'KeyW', 'KeyS', 'ShiftLeft', 'ShiftRight',
  ]);

  window.addEventListener('keydown', (event) => {
    if (GAME_KEYS.has(event.code)) event.preventDefault();
    if (event.repeat) return;
    keys.add(event.code);
    if (event.code === 'Enter') queue.push('start');
    if (event.code === 'KeyP' || event.code === 'Escape') queue.push('pause');
    if (event.code === 'KeyM') queue.push('mute');
    if (event.code === 'KeyR') queue.push('restart');
    if (event.code === 'Digit1') queue.push('course-0');
    if (event.code === 'Digit2') queue.push('course-1');
    if (event.code === 'Digit3') queue.push('course-2');
  });
  window.addEventListener('keyup', (event) => keys.delete(event.code));
  window.addEventListener('blur', () => keys.clear());

  const toCanvas = (event) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  };
  canvas.addEventListener('pointermove', (event) => {
    const p = toCanvas(event);
    pointer.x = p.x;
    pointer.y = p.y;
    pointer.active = event.pointerType === 'mouse' ? true : pointer.down;
  });
  canvas.addEventListener('pointerdown', (event) => {
    const p = toCanvas(event);
    pointer.x = p.x;
    pointer.y = p.y;
    pointer.active = true;
    pointer.down = true;
    queue.push('press');
  });
  window.addEventListener('pointerup', () => {
    pointer.down = false;
  });
  canvas.addEventListener('pointerleave', () => {
    if (!pointer.down) pointer.active = false;
  });

  return {
    /** Steer vector for this frame: bank -1..1 (left..right), pitch -1..1 (dive..climb). */
    steer(planeScreenX, planeScreenY) {
      let bank = 0;
      let pitch = 0;
      if (keys.has('ArrowLeft') || keys.has('KeyA')) bank -= 1;
      if (keys.has('ArrowRight') || keys.has('KeyD')) bank += 1;
      if (keys.has('ArrowUp') || keys.has('KeyW')) pitch += 1;
      if (keys.has('ArrowDown') || keys.has('KeyS')) pitch -= 1;
      if (bank === 0 && pitch === 0 && pointer.active) {
        bank = clamp((pointer.x - planeScreenX) / 260, -1, 1);
        pitch = clamp((planeScreenY - pointer.y) / 220, -1, 1);
        if (Math.abs(bank) < 0.08) bank = 0;
        if (Math.abs(pitch) < 0.08) pitch = 0;
      }
      return { bank, pitch };
    },
    get boost() {
      return keys.has('ShiftLeft') || keys.has('ShiftRight') || pointer.down;
    },
    get brake() {
      return keys.has('Space');
    },
    /** Drain queued one-shot actions (start, pause, mute, restart, press, course-N). */
    drain() {
      return queue.splice(0, queue.length);
    },
  };
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}
