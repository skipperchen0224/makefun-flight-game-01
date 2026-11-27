// Keyboard + mouse input. Keys are read as a held set; edges (just pressed) are
// consumed once per frame. Pointer lock turns the mouse into a virtual stick.

export class Input {
  constructor(canvas) {
    this.held = new Set();
    this.pressed = new Set();
    this.mouseDX = 0; this.mouseDY = 0;
    this.locked = false;
    this.onFirstGesture = null;
    this._gestured = false;
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.held.add(e.code);
      this.pressed.add(e.code);
      this._gesture();
      if (['ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => { this.held.delete(e.code); });
    window.addEventListener('blur', () => { this.held.clear(); });
    canvas.addEventListener('mousedown', () => {
      this._gesture();
      if (!this.locked) { try { canvas.requestPointerLock(); } catch { /* no pointer lock: mouse ignored */ } }
    });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
    });
    document.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.mouseDX += e.movementX; this.mouseDY += e.movementY;
    });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this._wheel = (this._wheel || 0) - Math.sign(e.deltaY);
    }, { passive: false });
  }

  _gesture() {
    if (!this._gestured) { this._gestured = true; if (this.onFirstGesture) this.onFirstGesture(); }
  }

  down(code) { return this.held.has(code); }
  hit(code) { return this.pressed.has(code); }
  // -1..1 pitch/roll sticks from keys, plus mouse stick when locked.
  stick() {
    let pitch = 0, roll = 0;
    if (this.down('KeyW') || this.down('ArrowUp')) pitch -= 1;
    if (this.down('KeyS') || this.down('ArrowDown')) pitch += 1;
    if (this.down('KeyA') || this.down('ArrowLeft')) roll -= 1;
    if (this.down('KeyD') || this.down('ArrowRight')) roll += 1;
    if (this.locked) {
      roll += Math.max(-1, Math.min(1, this.mouseDX / 160));
      pitch += Math.max(-1, Math.min(1, this.mouseDY / 160));
    }
    let rudder = 0;
    if (this.down('KeyQ')) rudder -= 1;
    if (this.down('KeyE')) rudder += 1;
    return { pitch, roll, rudder };
  }
  throttleDelta() {
    let d = 0;
    if (this.down('ShiftLeft') || this.down('ShiftRight')) d += 1;
    if (this.down('ControlLeft') || this.down('ControlRight')) d -= 1;
    if (this._wheel) { d += this._wheel * 0.06; this._wheel = 0; }
    return d;
  }
  // Call at the end of each frame: edges and mouse deltas reset.
  endFrame() {
    this.pressed.clear();
    this.mouseDX = 0; this.mouseDY = 0;
  }
}
