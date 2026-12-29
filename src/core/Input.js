// RALLYGON input: keyboard (WASD/arrows) + touch buttons, smoothed steering, edge-triggered shifts.

export class Input {
  constructor() {
    this.keys = new Set();
    this.pressed = new Set();
    this.steer = 0;
    this.sensitivity = 1;
    this.touch = { left: false, right: false, gas: false, brake: false, hand: false };

    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => { this.keys.delete(e.code); });
    window.addEventListener('blur', () => { this.keys.clear(); this.pressed.clear(); });
  }

  bindTouch() {
    const bind = (el) => {
      const action = el.getAttribute('data-touch');
      if (!action || !(action in this.touch)) return;
      const on = (e) => { e.preventDefault(); this.touch[action] = true; el.classList.add('active'); };
      const off = (e) => { e.preventDefault(); this.touch[action] = false; el.classList.remove('active'); };
      el.addEventListener('pointerdown', on);
      el.addEventListener('pointerup', off);
      el.addEventListener('pointerleave', off);
      el.addEventListener('pointercancel', off);
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    };
    document.querySelectorAll('[data-touch]').forEach(bind);
  }

  has(...codes) { return codes.some((c) => this.keys.has(c)); }

  getState(dt) {
    const left = this.has('KeyA', 'ArrowLeft') || this.touch.left;
    const right = this.has('KeyD', 'ArrowRight') || this.touch.right;
    const target = Math.max(-1, Math.min(1, ((right ? 1 : 0) - (left ? 1 : 0)) * (this.sensitivity || 1)));
    const rate = target !== 0 ? 4.6 : 7.0;
    if (this.steer < target) this.steer = Math.min(target, this.steer + rate * dt);
    else this.steer = Math.max(target, this.steer - rate * dt);

    return {
      steer: this.steer,
      throttle: (this.has('KeyW', 'ArrowUp') || this.touch.gas) ? 1 : 0,
      brake: (this.has('KeyS', 'ArrowDown') || this.touch.brake) ? 1 : 0,
      handbrake: this.has('Space') || this.touch.hand,
      shiftUp: this.pressed.has('KeyE'),
      shiftDown: this.pressed.has('KeyQ'),
    };
  }

  consumePressed() { this.pressed.clear(); }
}
