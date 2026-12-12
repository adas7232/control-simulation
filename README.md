# ControlLab — Interactive Control Systems Simulator

A browser-only control-engineering practice lab with zero install and zero build step. Open `index.html` directly in any modern browser (or enable GitHub Pages to host live at `https://abhijitdas.info/control-simulation/`).

## Interactive Lessons Included (`js/examples.js`)

1. **Second-order system:** what damping ratio ($\zeta$) and natural frequency ($\omega_n$) do
2. **State space:** mass–spring–damper (`ss` linear model + full RK4 ODE verification)
3. **Close the loop:** P / PI / PID control and stability margins (GM / PM)
4. **Time delay:** the phase-margin killer
5. **Nyquist:** stability analysis with an unstable plant
6. **Genset speed governor:** nonlinear ODE → linearize → stability margins + load-step simulation
7. **Two gensets in parallel:** droop load sharing & setpoint step
8. **Inverted pendulum on a cart:** nonlinear balancing robot + phase portrait ($\dot{\theta}$ vs. $\theta$)
9. **Custom model template:** write your own nonlinear ODEs, linearize, and design PID or state feedback (`place(A, B, poles)`)

Also includes `block-sandbox/` for interactive block-diagram simulation experiments (such as parallel gensets and AVR).

## Quick Start

- **Run in browser:** Double-click `index.html` (or serve locally with `python3 -m http.server 8080`).
- **Use the math core in Node.js:**
  ```js
  const ctrl = require('./js/control.js');
  ```

## Architecture

- `index.html`, `lab.css` — UI shell and layout
- `js/control.js` — transfer functions, state space, linearization, pole placement, RK4 ODE solver, step/Bode/Nyquist/root-locus math
- `js/plot.js`, `js/anim.js`, `js/app.js` — interactive canvas plots, physical animations, parameter sliders, and live script runner
- `js/examples.js` — interactive lessons and models

## Disclaimer

All models use standard textbook physics and synthetic parameters for educational and simulation practice only.

## License

MIT License — see [LICENSE](LICENSE).
