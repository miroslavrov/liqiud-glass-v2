// Damped harmonic oscillator integrated with fixed sub-steps (stable for stiff springs).
export class Spring {
  constructor(value = 0, { stiffness = 300, damping = 22, mass = 1, precision = 0.0005 } = {}) {
    this.value = value;
    this.target = value;
    this.velocity = 0;
    this.stiffness = stiffness;
    this.damping = damping;
    this.mass = mass;
    this.precision = precision;
  }

  set(value) {
    this.value = this.target = value;
    this.velocity = 0;
  }

  step(dt) {
    const h = 1 / 240;
    let t = Math.min(dt, 0.064);
    while (t > 0) {
      const s = Math.min(h, t);
      const force = -this.stiffness * (this.value - this.target) - this.damping * this.velocity;
      this.velocity += (force / this.mass) * s;
      this.value += this.velocity * s;
      t -= s;
    }
    if (this.settled) {
      this.value = this.target;
      this.velocity = 0;
    }
    return this.value;
  }

  get settled() {
    return Math.abs(this.value - this.target) < this.precision && Math.abs(this.velocity) < this.precision * 10;
  }
}

// Apple-like spring parameterisation (response / dampingFraction, as in SwiftUI).
export function springFromResponse(response = 0.35, dampingFraction = 0.75, mass = 1) {
  const stiffness = Math.pow((2 * Math.PI) / response, 2) * mass;
  const damping = (4 * Math.PI * dampingFraction * mass) / response;
  return { stiffness, damping, mass };
}
