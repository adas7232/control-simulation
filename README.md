# ControlLab — Interactive Control Systems Simulator

[![Live Demo](https://img.shields.io/badge/Live%20Demo-ControlLab-1d4ed8?style=for-the-badge)](https://abhijitdas.info/control-simulation/)
[![License: MIT](https://img.shields.io/badge/License-MIT-047857?style=for-the-badge)](LICENSE)
[![Zero Build](https://img.shields.io/badge/Runtime-Browser%20HTML%2FJS-6d28d9?style=for-the-badge)](#quick-start)

> **Write or tweak the differential equations / transfer function → watch Step Response, Bode (GM/PM), Nyquist, Root Locus, and animated physics update live.**

ControlLab is a zero-install, zero-build browser workbench for practicing classical and state-space control engineering. Every lesson pairs plain-English physical intuition and equations with editable JavaScript models, parameter sliders, stability-margin readouts (`GM`, `PM`, `Ms`, `ωgc`, `ωpc`), and animated physical systems.

---

## Screenshots

### 1. Closed-Loop PID Design & Stability Margins (`l3_pid_margins`)
![ControlLab PID and Bode Margins](docs/screenshots/01-pid-margins.png)

### 2. Parallel Gensets: Droop Load Sharing on an Island Bus (`l7_parallel`)
![Two Gensets in Parallel Droop Load Sharing](docs/screenshots/02-genset-parallel.png)

### 3. Nonlinear Inverted Pendulum on a Cart + State-Feedback Stabilization (`l8_pendulum`)
![Inverted Pendulum on a Cart](docs/screenshots/03-inverted-pendulum.png)

---

## Interactive Lessons Included

| # | Lesson | Core Control Concepts | Live Deep Link |
|---|---|---|---|
| 1 | **Second-Order System** | Damping ratio ($\zeta$), natural frequency ($\omega_n$), overshoot, settling time | [Open Lesson 1](https://abhijitdas.info/control-simulation/?ex=l1_second_order) |
| 2 | **State Space: Mass–Spring–Damper** | `ss(A,B,C,D)` linear model verified against RK4 ODE integration | [Open Lesson 2](https://abhijitdas.info/control-simulation/?ex=l2_state_space) |
| 3 | **Close the Loop: P / PI / PID & Margins** | Steady-state error, gain/phase margins, sensitivity peak $M_s$ | [Open Lesson 3](https://abhijitdas.info/control-simulation/?ex=l3_pid_margins) |
| 4 | **Time Delay: The Phase-Margin Killer** | Pure dead time $e^{-\theta s}$, Padé approximation, bandwidth ceiling | [Open Lesson 4](https://abhijitdas.info/control-simulation/?ex=l4_delay) |
| 5 | **Nyquist with an Unstable Plant** | Encirclements of $(-1, 0)$, RHP poles, conditional stability | [Open Lesson 5](https://abhijitdas.info/control-simulation/?ex=l5_nyquist) |
| 6 | **Genset Speed Governor** | Nonlinear diesel/generator ODE → numerical linearization → load step | [Open Lesson 6](https://abhijitdas.info/control-simulation/?ex=l6_genset) |
| 7 | **Two Gensets in Parallel** | Electrical coupling, $1/R_i$ speed droop load sharing, setpoint shift | [Open Lesson 7](https://abhijitdas.info/control-simulation/?ex=l7_parallel) |
| 8 | **Inverted Pendulum on a Cart** | Nonlinear Lagrangian dynamics, `place(A,B,poles)`, phase portrait | [Open Lesson 8](https://abhijitdas.info/control-simulation/?ex=l8_pendulum) |
| 9 | **Your Own Model (Template)** | Blank nonlinear ODE / transfer-function sandbox with animated canvas | [Open Lesson 9](https://abhijitdas.info/control-simulation/?ex=l7_blank) |

Also includes **`block-sandbox/`** — an interactive block-diagram simulation sandbox (parallel gensets, AVR, and multi-block solver experiments).

---

## Quick Start

### Run in Any Browser
1. Open the live site: **[abhijitdas.info/control-simulation/](https://abhijitdas.info/control-simulation/)**
2. Or clone and open locally (no build step required):
   ```bash
   git clone https://github.com/adas7232/control-simulation.git
   cd control-simulation
   python3 -m http.server 8080   # or open index.html directly
   ```

### Use the Control Math Core in Node.js
```js
const ctl = require('./js/control.js');
const G = ctl.tf('1 / ((s+1)*(0.5*s+1))');
console.log('Poles:', G.poles(), 'DC gain:', G.dcgain());
```

## Architecture

- `index.html`, `lab.css` — split-pane interactive UI shell
- `js/control.js` — transfer functions, state space, numerical linearization, pole placement (`place`), RK4 ODE solver, Bode / Nyquist / step / root-locus engines
- `js/plot.js`, `js/anim.js`, `js/app.js` — zoomable canvas plots, physics animation player, live script runner, `?ex=` deep-linking
- `js/examples.js` — all 9 interactive lessons

## Disclaimer

All models use textbook physics and synthetic parameters for educational and simulation practice only.

## License

MIT License — see [LICENSE](LICENSE).
