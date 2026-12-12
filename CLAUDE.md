# ControlLab — how to add a model

A browser-only control-engineering practice lab (no install, no build). Open `index.html`.
The user is relearning control engineering fast; they learn best from visuals and want to understand
each equation and parameter, not hand-tune.

## Files

- `index.html`, `lab.css` — page and style
- `js/control.js` — math core (tf, ss, roots, margins, step, root locus, ODE RK4, linearize, place). Node-testable: `require('./js/control.js')`
- `js/diagram.js` — block diagrams: `diagram()` → state space (`D.loop`, `D.tf`), simulation, and the SVG editor in the Diagram tab
- `js/plot.js` — canvas plots · `js/anim.js` — animation player · `js/app.js` — runs scripts, sliders, panels
- `js/examples.js` — **the lessons**. Adding a model = adding one object to `EXAMPLES`
- `block-sandbox/` — Gemini's older block-diagram version (parallel gensets, AVR). Reference only

## When the user says "add a model / lesson for X"

Append an object to `EXAMPLES` in `js/examples.js` (before the `l7_blank` template; renumber the template title to stay last). For block-diagram lessons use `diagram({...}, [wires])`, see `l9_diagram` and `js/diagram.js`:

```js
{ id: 'l10_short_name', title: 'N · Plain title', lesson: `HTML`, code: `script` }
```

**lesson (HTML)** must have, in this order:
1. One or two sentences: what the system is and why it matters.
2. A block diagram if it has a loop: `${loop([['C(s)','controller'],['G(s)','plant']], {dist, fb, r, y, d, bw})}`.
3. The differential equations in `<div class="math">…</div>` (plain Unicode: θ̇, ẍ, ², ·).
4. A parameter table: symbol, meaning, typical value, effect.
5. "What to notice" bullets linking the equations to the plots (poles, margins, Nyquist, step).
6. `<div class="try"><b>Try:</b> …</div>` with 4–6 exercises that ask for a prediction first.

**code (script)** pattern:
1. `params({ name: [default, min, max, 'meaning (unit)'] })` for every physical parameter and gain.
2. Nonlinear model as `ode({ states, inputs, f, outputs })`; `stepAt(t0, a, b)` for steps.
3. `simulate(sys, { T, dt, title, plots: [[...],[...]], animate: { world, draw } })`.
   Add an animation whenever the system is physical (masses, pendulums, vehicles, tanks, robots).
   Helpers: `g.line, g.rect(x,y,w,h), g.circle, g.poly, g.spring, g.damper, g.arrow, g.ground, g.wall, g.text`.
   Use `world: (s) => [...]` to follow a moving object.
4. `linearize(plant, { input, output })` → `ss`; print it next to the hand-derived TF when practical.
5. Controller: `pid(...)`, `tf("...")` or state feedback `K = place(A, B, poles)`.
6. `analyze(L)` with L = open loop (controller × plant). Use `{ loop:false }` for a system without a loop,
   `{ stepSys, stepLabel, stepMetrics: 'tracking'|'disturbance' }` to show a different step response.
7. Comment each equation line with what it is (one short phrase).

## Before saying it's done

- Sanity-check numbers against a hand formula (pole location, DC gain, steady-state value) and say which.
- Run every lesson in a headless browser (for example Playwright or Puppeteer): load `index.html`, loop `EXAMPLES` via the `exSelect` change event, read `#console` for errors and `#metrics` for values, and visually inspect the new lesson. Run `localStorage.clear()` first.
- Saved edits live in localStorage under `clab2.code.<id>` only when the user changed a lesson.
