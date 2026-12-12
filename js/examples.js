/* Lessons. Each has: id, title, lesson (HTML shown above the editor), code (the script).
   To add a lesson, append an object to EXAMPLES. */
(function (G) {
  'use strict';

  // Small block-diagram drawer: blocks in the forward path, optional disturbance input, optional feedback block.
  function loop(blocks, o = {}) {
    const bw = o.bw || 92, bh = 34, gap = 26, y = 40, el = [];
    const ar = (x1, y1, x2, y2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="a"/>`;
    const sum = (cx, cy) => `<circle cx="${cx}" cy="${cy}" r="8" class="s"/>`;
    el.push(`<text x="0" y="${y + 4}">${o.r || 'r'}</text>`, ar(12, y, 26, y), sum(34, y));
    let cur = 42;
    blocks.forEach((b, i) => {
      if (o.dist === i) {
        const c = cur + gap; el.push(ar(cur, y, c - 8, y), sum(c, y), ar(c, y - 30, c, y - 8), `<text x="${c + 5}" y="${y - 22}">${o.d || 'd'}</text><text x="${c - 15}" y="${y - 9}">−</text>`); cur = c + 8;
      }
      const bx = cur + gap;
      el.push(ar(cur, y, bx, y), `<rect x="${bx}" y="${y - bh / 2}" width="${bw}" height="${bh}" rx="5"/>`,
        `<text x="${bx + bw / 2}" y="${y + 4}" text-anchor="middle" class="b">${b[0]}</text>`,
        b[1] ? `<text x="${bx + bw / 2}" y="${y + bh / 2 + 12}" text-anchor="middle" class="m">${b[1]}</text>` : '');
      cur = bx + bw;
    });
    const end = cur + gap + 18, fx = cur + gap / 2, fy = y + 62;
    el.push(ar(cur, y, end, y), `<text x="${end + 4}" y="${y + 4}">${o.y || 'y'}</text>`);
    if (o.fb) {
      const mx = (fx + 34) / 2;
      el.push(`<polyline points="${fx},${y} ${fx},${fy} ${mx + bw / 2},${fy}" class="l"/>`, `<rect x="${mx - bw / 2}" y="${fy - 14}" width="${bw}" height="28" rx="5"/>`,
        `<text x="${mx}" y="${fy + 4}" text-anchor="middle" class="b">${o.fb}</text>`, `<polyline points="${mx - bw / 2},${fy} 34,${fy} 34,${y + 9}" class="a l"/>`);
    } else el.push(`<polyline points="${fx},${y} ${fx},${fy} 34,${fy} 34,${y + 9}" class="a l"/>`);
    el.push(`<text x="40" y="${y + 22}">−</text>`);
    const W = end + 30;
    return `<svg viewBox="0 -6 ${W} ${fy + 22}" width="${W}"><defs><marker id="ah" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto"><polygon points="0 0,8 3,0 6" fill="#334155"/></marker></defs>
      <style>.a{stroke:#334155;stroke-width:1.4;fill:none;marker-end:url(#ah)}.l{stroke:#334155;stroke-width:1.4;fill:none}.s{fill:#fff;stroke:#334155;stroke-width:1.4}rect{fill:#eff6ff;stroke:#2563eb;stroke-width:1.3}text{font:12px system-ui,sans-serif;fill:#111827}.b{font:600 12px Cambria,serif}.m{font-size:10.5px;fill:#6b7280}</style>${el.join('')}</svg>`;
  }

  const EXAMPLES = [
    // ------------------------------------------------------------------
    {
      id: 'l1_second_order',
      title: '1 · Second-order system: what ζ and ωn do',
      lesson: `
<p>Almost every loop you tune ends up <i>dominated</i> by one pair of complex poles, so this is the system to know by heart.</p>
<div class="math">G(s) = K·ωn² / (s² + 2ζωn·s + ωn²)        poles:  s = −ζωn ± jωn√(1−ζ²)</div>
<table><tr><th>ζ (damping)</th><th>poles</th><th>step response</th><th>Bode</th></tr>
<tr><td>0</td><td>on the jω axis</td><td>oscillates forever</td><td>infinite peak at ωn</td></tr>
<tr><td>0.2–0.5</td><td>complex, near the axis</td><td>overshoot 50–16 %</td><td>resonance peak at ≈ωn</td></tr>
<tr><td>0.707</td><td>45° lines</td><td>4 % overshoot</td><td>flat, −3 dB at ωn</td></tr>
<tr><td>≥ 1</td><td>two real poles</td><td>no overshoot, slow</td><td>no peak</td></tr></table>
<h4>The links to remember</h4>
<ul><li><b>Distance from origin = ωn</b> → speed. <b>Angle from the negative real axis = acos ζ</b> → overshoot.</li>
<li><b>Real part σ = ζωn</b> → decay rate. Settling time (2 %) ≈ 4/σ.</li>
<li>Overshoot % = 100·exp(−πζ/√(1−ζ²)). The script prints this so you can check it against the plot.</li>
<li>Above ωn the magnitude falls at −40 dB/decade (two poles); phase goes 0° → −180°.</li></ul>
<div class="try"><b>Try:</b> (1) Drag ζ from 0.05 to 1.5 and watch the poles slide along a circle of radius ωn. (2) Keep ζ fixed, change ωn: the shape stays, only the time scale changes. (3) Press <b>📌 Pin</b>, then change ζ — compare against the grey curve. (4) Hover a pole on the s-plane to read its ζ and ωn.</div>
<p>Nyquist and margins are hidden here because there is no feedback loop yet — <code>analyze(G, {loop:false})</code>.</p>`,
      code: `// LESSON 1 — the standard 2nd-order system
// G(s) = K·ωn² / (s² + 2ζωn·s + ωn²)

const { K, wn, zeta } = params({
  K:    [1,   0.1, 5,  'DC gain'],
  wn:   [2,   0.2, 10, 'natural frequency ωn (rad/s)'],
  zeta: [0.3, 0,   2,  'damping ratio ζ'],
});

// A transfer function written as text. Names come from params().
const G = tf("K*wn^2 / (s^2 + 2*zeta*wn*s + wn^2)");

print('poles:', poles(G));
print('predicted overshoot % =', 100 * exp(-PI * zeta / sqrt(1 - zeta*zeta)));
print('predicted settling time (s) ≈', 4 / (zeta * wn));

analyze(G, { loop: false });   // study G by itself (no feedback loop)
`,
    },
    // ------------------------------------------------------------------
    {
      id: 'l2_state_space',
      title: '2 · State space: mass–spring–damper',
      lesson: `
<p>Any linear set of differential equations can be written as <b>ẋ = A·x + B·u,  y = C·x + D·u</b>. This is the bridge from physics to the transfer function.</p>
<div class="math">m·ẍ + c·ẋ + k·x = F

States: x₁ = position, x₂ = velocity
  ẋ₁ = x₂
  ẋ₂ = (F − k·x₁ − c·x₂)/m

A = [ 0      1   ]    B = [ 0  ]    C = [1  0]    D = 0
    [ −k/m  −c/m ]        [ 1/m ]</div>
<h4>What to notice</h4>
<ul><li><b>Eigenvalues of A = poles</b> of G(s) = C(sI−A)⁻¹B + D. The script prints both.</li>
<li>Matching with lesson 1: ωn = √(k/m), ζ = c / (2√(k·m)), DC gain = 1/k (a force of 1 N moves it 1/k m).</li>
<li>C picks what you measure. Change <code>C = [0, 1]</code> to measure velocity: a <b>zero at s = 0</b> appears (velocity is zero at steady state).</li>
<li>The bottom card animates the same equations solved as ODEs (RK4): spring, damper and force arrow. Its plots must match the step response exactly — that is how you check a state-space model.</li></ul>
<div class="try"><b>Try:</b> (1) Set c = 0 → poles on the jω axis, endless oscillation. (2) Find the c that gives ζ = 1 (critical damping): c = 2√(km) = 4 for m=1, k=4. (3) Change C to <code>[0, 1]</code> and watch the zero appear in the s-plane and the Bode start at +20 dB/dec.</div>`,
      code: `// LESSON 2 — state space: mass–spring–damper
//   m·x'' + c·x' + k·x = F      (F = input force, x = position)
// states: x1 = position, x2 = velocity

const { m, c, k } = params({
  m: [1,   0.1, 5,  'mass (kg)'],
  c: [0.5, 0,   10, 'damper (N·s/m)'],
  k: [4,   0.1, 20, 'spring (N/m)'],
});

const A = [[ 0,    1   ],
           [-k/m, -c/m ]];
const B = [0, 1/m];        // column: force enters the velocity equation
const C = [1, 0];          // row: we measure position
const D = 0;

const sys = ss(A, B, C, D);
print(sys);                          // A, B, C, D and the transfer function
print('eig(A) = poles:', poles(sys));
print('ωn =', sqrt(k/m), '  ζ =', c / (2*sqrt(k*m)), '  DC gain 1/k =', 1/k);

analyze(sys, { loop: false });

// The same physics written directly as differential equations — with an animation:
simulate(ode({
  states: { x: 0, v: 0 },
  inputs: { F: stepAt(0.5, 0, 1) },          // 1 N force from t = 0.5 s
  f: (t, s, u) => ({
    x: s.v,
    v: (u.F - k*s.x - c*s.v) / m,
  }),
  outputs: (t, s, u) => ({ x: s.x, v: s.v, F: u.F }),
}), {
  T: 20, title: 'Same model written as ODEs (RK4) — must match the step response',
  plots: [['x'], ['v']],
  animate: {
    world: [-0.6, 1.0, -0.06, 0.34],         // [xmin, xmax, ymin, ymax] in metres
    draw: (g, s) => {
      const w = 0.1 + 0.04*m;                 // block grows with the mass
      g.ground(-0.6, 1.0, 0);
      g.wall(-0.5, 0, 0.3);
      g.line(0, -0.04, 0, 0, { color: '#16a34a' }); g.text(0, -0.05, 'x = 0', { size: 10, color: '#16a34a' });
      g.spring(-0.5, 0.17, s.x, 0.17, { amp: 0.025, coils: 7 });
      g.damper(-0.5, 0.06, s.x, 0.06, { amp: 0.02 });
      g.rect(s.x, 0.01, w, 0.22);
      g.text(s.x + w/2, 0.12, 'm', { bold: true });
      g.arrow(s.x + w, 0.12, s.x + w + 0.15*s.F, 0.12);   // applied force
      g.text(0.75, 0.3, 'x = ' + s.x.toFixed(3) + ' m', { size: 12 });
    },
  },
});
`,
    },
    // ------------------------------------------------------------------
    {
      id: 'l3_pid_margins',
      title: '3 · Close the loop: P / PI / PID and stability margins',
      lesson: `
${loop([['C(s)', 'controller'], ['G(s)', 'plant']])}
<p>Everything on the right is computed from the <b>open loop L(s) = C(s)·G(s)</b>. The closed loop is T = L/(1+L); it goes unstable when L(jω) = −1, i.e. <b>|L| = 1 and ∠L = −180° at the same frequency</b>.</p>
<table><tr><th>Measure</th><th>Where to read it</th><th>Meaning</th></tr>
<tr><td><b>Phase margin</b> (green)</td><td>Bode: phase at the frequency where |L| = 0 dB</td><td>Extra lag (e.g. a delay) you can add before instability. 45–60° ⇒ ~5–20 % overshoot.</td></tr>
<tr><td><b>Gain margin</b> (red)</td><td>Bode: how far |L| is below 0 dB where phase = −180°</td><td>Factor the gain can grow before instability. Want &gt; 6 dB (×2).</td></tr>
<tr><td><b>Ms</b></td><td>Nyquist: 1/Ms = closest distance to −1</td><td>One number for robustness. Want &lt; 1.7.</td></tr>
<tr><td><b>ω<sub>gc</sub></b></td><td>Bode: 0 dB crossing</td><td>≈ closed-loop bandwidth ⇒ speed of response.</td></tr></table>
<h4>What each PID term does</h4>
<ul><li><b>Kp</b> lifts the whole magnitude curve ⇒ ω<sub>gc</sub> moves right, where the phase is worse ⇒ faster but less margin.</li>
<li><b>Ki</b> adds a pole at s = 0: infinite DC gain ⇒ <b>zero steady-state error</b>, but −90° of phase at low frequency.</li>
<li><b>Kd</b> adds a zero ⇒ phase <i>lead</i> near crossover ⇒ more margin, so you can push Kp higher. Cost: amplifies noise.</li></ul>
<div class="try"><b>Try:</b> (1) Raise Kp: watch the closed-loop squares travel along the root-locus lines toward the red region. (2) Read the gain margin GM (dB) at Kp = 2; predict the critical gain Kp·10^(GM/20) and test it — this is the Ziegler–Nichols "ultimate gain". (3) With Kp only, the final value ≠ 1 (steady-state error = 1/(1+Kp)). Add Ki = 1 and it goes away. (4) Add Kd ≈ 0.5 and see the phase bump at crossover.</div>`,
      code: `// LESSON 3 — close the loop: P, PI, PID and stability margins
// Plant: three first-order lags (e.g. process + actuator + sensor)

const { Kp, Ki, Kd } = params({
  Kp: [2, 0, 30, 'proportional gain'],
  Ki: [0, 0, 20, 'integral gain (1/s)'],
  Kd: [0, 0, 5,  'derivative gain (s)'],
});

const G  = tf("1 / ((s+1)*(0.5*s+1)*(0.1*s+1))");
const Cs = pid(Kp, Ki, Kd);        // Kp + Ki/s + Kd·s/(0.01s+1)
const L  = Cs.mul(G);              // open loop L = C·G

print('C(s) =', Cs);
analyze(L);                        // closed loop T = L/(1+L) is formed for you
`,
    },
    // ------------------------------------------------------------------
    {
      id: 'l4_delay',
      title: '4 · Time delay: the phase-margin killer',
      lesson: `
${loop([['PI', 'K(Ti·s+1)/(Ti·s)'], ['1/(τs+1)', 'plant'], ['e<sup>−s·Td</sup>', 'dead time']], { bw: 84 })}
<p>A dead time (transport, combustion, sampling, communication) does <b>not change |L|</b> but subtracts phase <b>ω·Td</b> (radians). The higher your crossover, the more it hurts.</p>
<div class="math">∠e^(−jωTd) = −ω·Td·(180/π) degrees        |e^(−jωTd)| = 1</div>
<ul><li>The orange Bode curve is the same loop without the delay: identical magnitude, phase drops away at high ω.</li>
<li>Delay margin: the loop tolerates an extra delay of PM(rad)/ω<sub>gc</sub> seconds.</li>
<li>Rule of thumb: keep ω<sub>gc</sub> &lt; ~1/(2·Td).</li>
<li>Exact delays are not rational, so the tool uses a <b>Padé approximation</b> <code>pade(Td, 4)</code>: zeros in the right half plane mirror the poles. You will see them in the s-plane.</li></ul>
<div class="try"><b>Try:</b> (1) Td = 0, push K high: still stable (first-order + PI never crosses −180°). (2) Now Td = 0.2 s: find the K where PM ≈ 45°. (3) Double Td and see how much K you have to give back. (4) Lower Ti (more integral action): extra phase lag at crossover.</div>`,
      code: `// LESSON 4 — time delay eats phase margin

const { K, Ti, tau, Td } = params({
  K:   [1,   0.1,  10, 'controller gain'],
  Ti:  [1,   0.05, 10, 'integral time Ti (s)'],
  tau: [1,   0.1,  5,  'plant time constant τ (s)'],
  Td:  [0.2, 0,    2,  'dead time Td (s)'],
});

const Cs = tf("K*(Ti*s+1)/(Ti*s)");          // PI in time-constant form
const G0 = tf("1/(tau*s+1)");
const G  = G0.mul(pade(Td, 4));              // add delay (Padé, order 4)

bode(Cs.mul(G0), 'same loop without delay');
analyze(Cs.mul(G));

const m = PI/180;  // just a helper: degrees → radians
print('Phase lost to the delay at ω = 1 rad/s:', Td * 1 / m, 'deg');
`,
    },
    // ------------------------------------------------------------------
    {
      id: 'l5_nyquist',
      title: '5 · Nyquist with an unstable plant',
      lesson: `
<p>Bode margins assume the open loop is stable. When the plant itself has a right-half-plane pole, only <b>Nyquist</b> gives the right answer:</p>
<div class="math">Z = N + P
Z = closed-loop poles in the RHP (want 0)
P = open-loop poles in the RHP (here 1)
N = clockwise encirclements of −1 by L(jω), ω from −∞ to +∞</div>
<p>So with P = 1 you <b>need N = −1</b>: one counter-clockwise loop around −1. Solid curve: ω &gt; 0, dashed: ω &lt; 0 (its mirror).</p>
<ul><li>Here the closed-loop characteristic equation is 0.2s² + (1 − 0.2a)s + (K − a) = 0 ⇒ stable only if <b>K &gt; a</b>. Too <i>little</i> gain is unstable.</li>
<li>That is why the gain margin is <b>negative in dB</b>: it tells you how far the gain may <i>drop</i>.</li>
<li>Root locus: one branch starts in the red region at s = +a and needs enough gain to cross into the left half plane.</li></ul>
<div class="try"><b>Try:</b> (1) Lower K below a and watch the Nyquist curve stop encircling −1 while a square crosses into the red area. (2) Increase a (more unstable plant): you need more gain, and the margins shrink.</div>`,
      code: `// LESSON 5 — Nyquist with an open-loop unstable plant
// G(s) = 1 / ((s − a)(0.2s + 1)),  P controller K

const { K, a } = params({
  K: [3, 0.1, 15, 'P gain'],
  a: [1, 0.1, 3,  'unstable pole at s = +a'],
});

const G = tf("1 / ((s - a)*(0.2*s + 1))");
analyze(G.mul(K));
`,
    },
    // ------------------------------------------------------------------
    {
      id: 'l6_genset',
      title: '6 · Genset speed governor (nonlinear ODE → linearize → margins)',
      lesson: `
<p>A single diesel genset feeding an island load. Everything is <b>per unit</b> (1 pu speed = 50 Hz, 1 pu power = rating).</p>
${loop([['PI gov.', 'Kp, Ki'], ['limit', '0 … umax'], ['1/(τa s+1)', 'actuator'], ['1/(τe s+1)', 'engine'], ['1/(2Hs+D)', 'rotor']], { r: 'ω<tspan font-size="9">ref</tspan>', y: 'ω', d: 'P<tspan font-size="9">load</tspan>', dist: 4, fb: '1 (+ R·Pm)', bw: 74 })}
<h4>The four differential equations</h4>
<div class="math">2H · dω/dt = Pm − P_load − D·(ω − 1)         rotor (swing equation)
τe · dPm/dt = Pa − Pm                          engine: combustion + turbo lag
τa · dPa/dt = fuel − Pa                         fuel actuator
dz/dt = Ki · e,   fuel = clamp(Kp·e + z, 0, umax)   PI governor
e = ω_ref − ω − R·Pm                            speed error (R = droop)</div>
<table><tr><th>Param</th><th>Meaning</th><th>Typical</th><th>Effect</th></tr>
<tr><td>H</td><td>Inertia constant = kinetic energy at rated speed ÷ rated power</td><td>0.5–2 s (diesel)</td><td>Bigger H ⇒ smaller, slower frequency dip</td></tr>
<tr><td>D</td><td>Load damping (motor loads draw less at low speed)</td><td>0–2 pu</td><td>Helps a little; only one that works without governor</td></tr>
<tr><td>τa</td><td>Fuel actuator / injection response</td><td>0.02–0.1 s</td><td>Small extra lag</td></tr>
<tr><td>τe</td><td>Torque build-up: combustion delay + turbocharger lag</td><td>0.2–1 s</td><td>The main limit on how fast you can tune</td></tr>
<tr><td>Kp, Ki</td><td>Governor gains (pu fuel per pu speed error)</td><td>—</td><td>Kp: speed of reaction. Ki: removes the steady-state error (isochronous)</td></tr>
<tr><td>R</td><td>Droop</td><td>0 or 3–5 %</td><td>Needed for load sharing between gensets; speed settles R·ΔP lower</td></tr>
<tr><td>umax</td><td>Fuel limit (smoke / torque limit)</td><td>1.0–1.1</td><td>Large steps saturate it ⇒ nonlinear, slow recovery</td></tr></table>
<h4>How the script connects the pieces</h4>
<ul><li><b>1)</b> The full nonlinear model (with fuel limit and anti-windup) is simulated with a load step at t = 2 s ⇒ bottom plots.</li>
<li><b>2)</b> The plant alone is <b>linearized</b> numerically at the operating point. By hand you get G(s) = 1/((τa s+1)(τe s+1)(2H s+D)) — compare with the printed result.</li>
<li><b>3)</b> L = PI · G goes to <code>analyze()</code> ⇒ margins, Bode, Nyquist, root locus.</li>
<li><b>4)</b> The step panel shows the <b>linearized closed loop</b> response of speed to the same load step. Compare its dip with the nonlinear simulation: they agree until the fuel limit is hit.</li></ul>
<div class="try"><b>Try:</b> (1) Raise Kp until PM &lt; 30°: the frequency rings. (2) Ki = 0: speed never comes back (error = ΔP/(D+Kp)). (3) R = 0.04: droop — speed settles R·ΔP lower <i>on purpose</i>. (4) H = 0.5: deeper dip; the rotor pole moves and the loop margins change. (5) τe = 1 s (slow turbo): margins drop, you must detune. (6) umax = 0.75 with ΔP = 0.4: the fuel saturates, the nonlinear dip becomes much worse than the linear prediction — the limit of linear analysis.</div>
<p><b>Next steps (week plan):</b> two gensets in parallel with droop sharing, then AVR + excitation for voltage/kVAR. Gemini's <a href="block-sandbox/index.html">block sandbox</a> already has those as block diagrams; ask Claude Code to add them here as script lessons.</p>`,
      code: `// LESSON 6 — Genset speed governor (single diesel genset, island load, per unit)
//
//  ω_ref → [PI governor] → fuel (limited 0…umax) → [actuator τa] → Pa
//        → [engine/turbo τe] → Pm → [rotor: 2H·dω/dt = Pm − Pload − D(ω−1)] → ω

const { H, D, ta, te, Kp, Ki, R, dP, umax } = params({
  H:    [1.5,  0.2,  5,    'inertia constant H (s)'],
  D:    [1,    0,    5,    'load damping D (pu power / pu speed)'],
  ta:   [0.05, 0.01, 0.5,  'fuel actuator time constant τa (s)'],
  te:   [0.3,  0.05, 2,    'engine: combustion + turbo lag τe (s)'],
  Kp:   [6,    0,    40,   'governor proportional gain'],
  Ki:   [3,    0,    40,   'governor integral gain (1/s)'],
  R:    [0,    0,    0.08, 'droop (0 = isochronous, 0.04 = 4 %)'],
  dP:   [0.3, -0.5,  0.6,  'load step at t = 2 s (pu)'],
  umax: [1.1,  0.6,  1.5,  'fuel limit (pu)'],
});
const fNom = 50;                 // Hz (use 60 for US)
const P0 = 0.5;                  // initial load (pu)
const wref = 1 + R*P0;           // set point so speed = 1 pu at the initial load

// ---------- 1) full nonlinear model: plant + governor ----------
const governor = (x) => {
  const e = wref - x.w - R*x.Pm;               // speed error (with droop)
  const raw = Kp*e + x.z;                      // PI output before the limit
  return { e, raw, fuel: min(max(raw, 0), umax) };
};
const genset = ode({
  states: { w: 1, Pm: P0, Pa: P0, z: P0 },     // z = PI integrator
  inputs: { PL: stepAt(2, P0, P0 + dP) },      // load step
  f: (t, x, u) => {
    const g = governor(x);
    const windup = (g.raw > umax && g.e > 0) || (g.raw < 0 && g.e < 0);
    return {
      w:  (x.Pm - u.PL - D*(x.w - 1)) / (2*H), // swing equation
      Pm: (x.Pa - x.Pm) / te,                  // torque build-up
      Pa: (g.fuel - x.Pa) / ta,                // actuator
      z:  windup ? 0 : Ki*g.e,                 // integrator with anti-windup
    };
  },
  outputs: (t, x, u) => ({
    'frequency (Hz)': fNom * x.w,
    'Pm (pu)': x.Pm, 'load (pu)': u.PL, 'fuel (pu)': governor(x).fuel,
  }),
});
simulate(genset, { T: 15, dt: 0.002, title: 'Load step — full nonlinear model',
  plots: [['frequency (Hz)'], ['Pm (pu)', 'load (pu)', 'fuel (pu)']] });

// ---------- 2) plant only, linearized at the operating point ----------
const plant = ode({
  states: { w: 1, Pm: P0, Pa: P0 },
  inputs: { fuel: P0, PL: P0 },
  f: (t, x, u) => ({
    w:  (x.Pm - u.PL - D*(x.w - 1)) / (2*H),
    Pm: (x.Pa - x.Pm) / te,
    Pa: (u.fuel - x.Pa) / ta,
  }),
});
// The governor "sees" ω + R·Pm, so that is the plant output for the loop.
const Gp = linearize(plant, { input: 'fuel', output: (x) => x.w + R*x.Pm });
print('Linearized plant, fuel → speed:', Gp);
print('By hand: 1/((τa s+1)(τe s+1)(2H s+D)) =', tf("1/((ta*s+1)*(te*s+1)*(2*H*s+D))"));

// ---------- 3) loop analysis and linear prediction of the load step ----------
const L = pid(Kp, Ki).mul(Gp);
const Tload = linearize(genset, { input: 'PL', output: 'w' });   // closed loop: load → speed
analyze(L, { stepSys: Tload.mul(dP * fNom), stepLabel: 'Δf (Hz) after the load step — linearized', tEnd: 13 });
`,
    },
    // ------------------------------------------------------------------
    {
      id: 'l7_parallel',
      title: '7 · Two gensets in parallel: droop load sharing',
      lesson: `
<p>Two identical gensets on one island bus. Each has its own PI governor (lesson 6). Now they are <b>electrically locked together</b>, so they must agree on one frequency — the question is how they split the load.</p>
<h4>What is new compared with lesson 6</h4>
<div class="math">Power pushed from machine 1 to 2:  P_ex = Ps·δ12 + Dsync·(ω1 − ω2)
P_e1 = P_load/2 + P_ex          P_e2 = P_load/2 − P_ex
dδ12/dt = ωb·(ω1 − ω2)          ωb = 2π·50 rad/s
each machine:  2H·dωi/dt = Pmi − Pei − D·(ωi − 1)   + actuator, engine, governor as before
governor error:  ei = ωref,i − ωi − Ri·Pmi</div>
<table><tr><th>Param</th><th>Meaning</th></tr>
<tr><td>R1, R2</td><td>Droop: speed falls Ri per pu of load. Steady state: ω = ωref,i − Ri·Pi for both ⇒ the split follows 1/Ri.</td></tr>
<tr><td>dref2</td><td>At t = 9 s the operator raises genset 2's speed set point by this many %. With droop this <b>moves load</b> between machines: with equal droop R, genset 2 picks up Δref/(2R) and genset 1 drops the same (0.5 % / 8 % = 0.0625 pu).</td></tr>
<tr><td>Ps</td><td>Synchronizing power coefficient ≈ E·V/X·cos δ (pu/rad): the electrical "spring" between the rotors.</td></tr>
<tr><td>Dsync</td><td>Damper-winding damping on the speed difference.</td></tr></table>
<h4>Two kinds of dynamics</h4>
<ul><li><b>Common mode</b> (both rotors together): the governor loop from lesson 6, ≈ 1 rad/s.</li>
<li><b>Inter-machine mode</b> (rotors swinging against each other through Ps): ω ≈ √(ωb·Ps·(1/2H1 + 1/2H2)) ≈ 20 rad/s ≈ 3 Hz, lightly damped. Hover the fast pole pair in the s-plane; the script also prints it. You see it in δ12 and P1/P2 right after the load step.</li></ul>
<h4>Why droop? (the classic trap)</h4>
<p>Set <b>R1 = R2 = 0</b> (both isochronous) and the integrators fight: any tiny set-point difference (dref2 = 0.2 %) makes one genset take everything up to its fuel limit while the other is pushed to zero or <b>reverse power</b>. In the s-plane you get a pole at the origin: the load split has no restoring force. Real sites use droop on all units, or one isochronous master + droop on the rest, or a load-sharing line.</p>
<div class="try"><b>Try:</b> (1) Default (4 % droop each): after the load step both settle at equal load and frequency drops R·ΔP/2. (2) R2 = 0.02: genset 2 (stiffer) takes the larger share — check P1/P2 = R2/R1. (3) R1 = R2 = 0, dref2 = 0.2: watch the fight. (4) Ps = 0.5 vs 5: inter-machine mode slows/speeds up. (5) Dsync = 0: the 3 Hz swing barely decays.</div>
<p>Next: voltage side (AVR, exciter, kVAR sharing / cross-current compensation). Gemini's <a href="block-sandbox/index.html">block sandbox</a> has it as blocks; ask Claude Code to add it as lesson 10.</p>`,
      code: `// LESSON 7 — two gensets in parallel on an island bus: droop load sharing

const { H, te, Kp, Ki, R1, R2, dref2, Ps, Dsync, dP } = params({
  H:     [1.5,  0.2, 5,    'inertia H of each genset (s)'],
  te:    [0.3,  0.05, 2,   'engine lag τe (s)'],
  Kp:    [6,    0,   40,   'governor Kp (both)'],
  Ki:    [3,    0,   40,   'governor Ki (both)'],
  R1:    [0.04, 0,   0.08, 'droop genset 1 (0.04 = 4 %)'],
  R2:    [0.04, 0,   0.08, 'droop genset 2'],
  dref2: [0.5, -1,   1,    'genset 2 speed set point raised by this % at t = 9 s'],
  Ps:    [2,    0.2, 5,    'synchronizing power coefficient (pu/rad)'],
  Dsync: [10,   0,   30,   'damper-winding damping (pu)'],
  dP:    [0.3, -0.5, 0.8,  'total load step at t = 2 s (pu of one genset)'],
});
const fNom = 50, wb = 2*PI*fNom, D = 1, ta = 0.05, umax = 1.1;
const P0 = 1.0;                                  // total initial load: 0.5 pu on each genset
const wref1 = 1 + R1*P0/2, wref2 = 1 + R2*P0/2;  // set points giving 50 Hz at the start

const gov = (w, Pm, z, wref, R) => {
  const e = wref - w - R*Pm, raw = Kp*e + z;
  return { e, raw, fuel: min(max(raw, 0), umax), windup: (raw > umax && e > 0) || (raw < 0 && e < 0) };
};
const elec = (x, u) => {
  const Pex = Ps*x.d12 + Dsync*(x.w1 - x.w2);    // power flowing from genset 1 to genset 2
  return { Pe1: u.PL/2 + Pex, Pe2: u.PL/2 - Pex };
};
const govs = (x, u) => [gov(x.w1, x.Pm1, x.z1, wref1, R1), gov(x.w2, x.Pm2, x.z2, wref2 + u.ref2, R2)];

const pair = ode({
  states: { w1: 1, Pm1: 0.5, Pa1: 0.5, z1: 0.5,
            w2: 1, Pm2: 0.5, Pa2: 0.5, z2: 0.5,  d12: 0 },
  inputs: { PL: stepAt(2, P0, P0 + dP), ref2: stepAt(9, 0, dref2/100) },
  f: (t, x, u) => {
    const [g1, g2] = govs(x, u), e = elec(x, u);
    return {
      w1: (x.Pm1 - e.Pe1 - D*(x.w1 - 1)) / (2*H),  Pm1: (x.Pa1 - x.Pm1)/te,  Pa1: (g1.fuel - x.Pa1)/ta,  z1: g1.windup ? 0 : Ki*g1.e,
      w2: (x.Pm2 - e.Pe2 - D*(x.w2 - 1)) / (2*H),  Pm2: (x.Pa2 - x.Pm2)/te,  Pa2: (g2.fuel - x.Pa2)/ta,  z2: g2.windup ? 0 : Ki*g2.e,
      d12: wb*(x.w1 - x.w2),
    };
  },
  outputs: (t, x, u) => {
    const [g1, g2] = govs(x, u), e = elec(x, u);
    return { 'f1 (Hz)': fNom*x.w1, 'f2 (Hz)': fNom*x.w2,
             'P1 (pu)': e.Pe1, 'P2 (pu)': e.Pe2, 'load/2 (pu)': u.PL/2,
             'fuel 1': g1.fuel, 'fuel 2': g2.fuel, 'δ12 (deg)': x.d12*180/PI };
  },
});
simulate(pair, { T: 18, dt: 0.001, title: 'Load step at 2 s, genset-2 set point change at 9 s',
  plots: [['f1 (Hz)', 'f2 (Hz)'], ['P1 (pu)', 'P2 (pu)', 'load/2 (pu)'], ['fuel 1', 'fuel 2'], ['δ12 (deg)']] });

// Linearized: load → speed of genset 1. Its poles are ALL the modes of the pair.
const Tl = linearize(pair, { input: 'PL', output: 'w1' });
const fast = poles(Tl).reduce((a, p) => (p.im > a.im ? p : a), { im: 0 });
print('Inter-machine mode:', fast.im/(2*PI), 'Hz, damping ζ =', -fast.re/hypot(fast.re, fast.im));
analyze(Tl, { loop: false, stepSys: Tl.mul(dP*fNom), stepLabel: 'Δf1 (Hz) after the load step — linearized', tEnd: 7 });
`,
    },
    // ------------------------------------------------------------------
    {
      id: 'l8_pendulum',
      title: '8 · Inverted pendulum on a cart (balance robot)',
      lesson: `
<p>The classic unstable plant — same physics as a two-wheel balancing robot (cart = wheels, F = motor torque / wheel radius). A pole in the right half plane means it falls by itself; feedback has to <b>move</b> that pole.</p>
<h4>Nonlinear equations (point mass m at the tip of a rod of length l; θ = 0 is upright)</h4>
<div class="math">ẍ = ( F − b·ẋ + m·l·θ̇²·sin θ − m·g·sin θ·cos θ ) / ( M + m·sin²θ )
θ̈ = ( g·sin θ − ẍ·cos θ ) / l
state  x = [x, ẋ, θ, θ̇]   — four numbers; ALL four are initial conditions
input  F (N)</div>
<h4>Why is it stable — and when is it not?</h4>
<table><tr><th>Case</th><th>What the math says</th><th>What you see</th></tr>
<tr><td><b>Controller OFF</b>, θ(0) ≠ 0</td><td>Linearized: θ̈ ≈ (M+m)g/(M·l)·θ ⇒ θ grows like e<sup>+4.8t</sup> (the RHP pole)</td><td>Falls, even from 0.01 rad. Phase portrait runs away from the origin.</td></tr>
<tr><td><b>Controller OFF</b>, θ(0) = 0 exactly</td><td>An equilibrium — but an <i>unstable</i> one</td><td>Stays up… until the smallest kick.</td></tr>
<tr><td><b>Controller ON</b>, small initial state</td><td>Closed-loop poles = the ones you placed (all in the left half plane) ⇒ every state decays like e<sup>−σt</sup></td><td>Recovers. Phase portrait spirals into the origin.</td></tr>
<tr><td><b>Controller ON</b>, large initial state</td><td>Linear theory still says "stable" — but it ignores the force limit and sin/cos</td><td>Falls. The script finds the largest angle it can recover and prints it.</td></tr></table>
<p>So "stable" here means <b>locally stable</b>: stable within a region around upright (the <i>region of attraction</i>). The linear analysis on the right cannot see that region; only the nonlinear simulation can.</p>
<h4>The controller: state feedback by pole placement</h4>
<div class="math">F = −K · [x − x_ref, ẋ, θ, θ̇]        K = place(A, B, desired poles)</div>
<ul><li>You choose <b>where the closed-loop poles go</b> (a ζ/ωn pair for the pendulum, two real poles at −pc for the cart) and <code>place()</code> returns the four gains.</li>
<li><b>Cart moves backward first</b> when you ask it to go forward: to move right it must first tip the pendulum right. That is a right-half-plane zero ⇒ <b>undershoot</b> in the step panel.</li>
<li><b>Margins:</b> the loop is broken at the motor force, L(s) = K(sI−A)⁻¹B. The plant has P = 1 unstable pole, so Nyquist must circle −1 once counter-clockwise (lesson 5). The gain margin is negative: less gain also makes it fall.</li></ul>
<div class="try"><b>Try:</b> (1) Set <b>on = 0</b>: it falls. Now set th0 = 0 too: it stays up — then add kick = 0.1. (2) on = 1: raise th0 step by step; compare with the printed "largest recoverable angle". Raise Fmax and watch that number grow. (3) th0 = 0 but om0 = 3 rad/s: a fast-moving pendulum is as hard as a tilted one — the state is all four numbers. (4) Start with x0 = −1 m: it drives back to x = 0 while balancing. (5) Faster poles (wn ↑): quicker recovery, more force, smaller margins. (6) Longer pendulum (l ↑): slower falling pole ⇒ easier (broom vs pencil).</div>`,
      code: `// LESSON 8 — inverted pendulum on a cart, balanced by state feedback

const { M, m, l, b, x0, v0, th0, om0, on, wn, zeta, pc, Fmax, xr, kick } = params({
  // ---- physical system
  M:    [1,    0.2,  5,   'cart mass M (kg)'],
  m:    [0.2,  0.02, 1,   'tip mass m (kg)'],
  l:    [0.5,  0.1,  2,   'pendulum length l (m)'],
  b:    [0.1,  0,    2,   'cart friction b (N·s/m)'],
  // ---- initial conditions = the state at t = 0
  x0:   [0,   -1,    1,   'initial cart position x(0) (m)'],
  v0:   [0,   -2,    2,   'initial cart velocity ẋ(0) (m/s)'],
  th0:  [0.15, -1.5, 1.5, 'initial angle θ(0) (rad): 0.15 ≈ 9°, + leans right'],
  om0:  [0,   -4,    4,   'initial angular velocity θ̇(0) (rad/s)'],
  // ---- controller
  on:   [1,    0,    1, 1, 'controller ON (1) / OFF (0)'],
  wn:   [6,    1,    20,  'desired ωn of the pendulum pole pair (rad/s)'],
  zeta: [0.7,  0.1,  1.5, 'desired damping ζ of that pair'],
  pc:   [1.5,  0.3,  6,   'desired cart poles at −pc (rad/s)'],
  Fmax: [20,   1,    60,  'motor force limit (N)'],
  // ---- events during the run
  xr:   [1,   -2,    2,   'move the cart to x = xr at t = 4 s (m)'],
  kick: [0,   -3,    3,   'kick the pendulum at t = 7 s: sudden change of θ̇ (rad/s)'],
});
const g0 = 9.81;

// Nonlinear equations of motion. θ = 0 is upright, positive = leaning toward +x.
// 'push' is an extra angular acceleration on the pendulum (used for the kick).
function dyn(s, F, push = 0) {
  const S = sin(s.th), Cs = cos(s.th);
  const acc = (F - b*s.v + m*l*s.om*s.om*S - m*g0*S*Cs) / (M + m*S*S);
  return { x: s.v, v: acc, th: s.om, om: (g0*S - acc*Cs) / l + push };
}

// 1) linearize the open-loop plant around upright
const plant = ode({ states: { x: 0, v: 0, th: 0, om: 0 }, inputs: { F: 0 }, f: (t, s, u) => dyn(s, u.F) });
const lin = linearize(plant, { input: 'F', output: 'x' });
print('Linearized plant:', lin);
print('Open-loop poles (the positive one = it falls):', poles(lin));

// 2) pick closed-loop poles, compute the state-feedback gains
const wd = wn*sqrt(max(1 - zeta*zeta, 0));
const K = place(lin.A, lin.B, [{ re: -zeta*wn, im: wd }, { re: -zeta*wn, im: -wd }, -pc, -1.3*pc]);
print('K = [k_x, k_v, k_θ, k_ω] =', K);

// 3) full nonlinear closed loop: force limit, initial conditions, kick
const force = (s, xref) => on ? min(max(-(K[0]*(s.x - xref) + K[1]*s.v + K[2]*s.th + K[3]*s.om), -Fmax), Fmax) : 0;
const kickPulse = (t) => (t >= 7 && t < 7.05) ? kick/0.05 : 0;      // 0.05 s pulse ⇒ Δθ̇ = kick
const robot = ode({
  states: { x: x0, v: v0, th: th0, om: om0 },                        // ← initial conditions
  inputs: { xr: stepAt(4, 0, xr) },
  f: (t, s, u) => dyn(s, force(s, u.xr), kickPulse(t)),
  outputs: (t, s, u) => ({ 'cart x (m)': s.x, 'x ref': u.xr, 'angle (deg)': s.th*180/PI,
                           'rate (deg/s)': s.om*180/PI, 'force (N)': force(s, u.xr) }),
});
simulate(robot, {
  T: 10, dt: 0.001, title: 'Balancing — full nonlinear model' + (on ? '' : ' — CONTROLLER OFF'),
  plots: [['cart x (m)', 'x ref'], ['angle (deg)'], ['force (N)'],
          { x: 'angle (deg)', y: 'rate (deg/s)', title: 'phase portrait θ̇ vs θ' }],
  animate: {
    world: (s) => [s.x - 1.6, s.x + 1.6, -0.2, l + 0.45],      // camera follows the cart
    draw: (g, s, t) => {
      const cw = 0.4, ch = 0.14, r = 0.05, top = 2*r + ch;
      g.ground(s.x - 4, s.x + 4, 0);
      for (let k = -8; k <= 8; k++) { g.line(k*0.5, 0, k*0.5, -0.04, { color: '#9ca3af', width: 1 }); g.text(k*0.5, -0.09, (k*0.5) + ' m', { size: 10, color: '#6b7280' }); }
      g.poly([[s['x ref'], 0.0], [s['x ref'] - 0.05, -0.06], [s['x ref'] + 0.05, -0.06]], { fill: '#16a34a', color: '#16a34a' });
      g.rect(s.x - cw/2, 2*r, cw, ch, { fill: on ? '#dbeafe' : '#e5e7eb' });
      g.circle(s.x - cw/3, r, r, { fill: '#374151' }); g.circle(s.x + cw/3, r, r, { fill: '#374151' });
      const tx = s.x + l*sin(s.th), ty = top + l*cos(s.th);
      g.line(s.x, top, tx, ty, { width: 4 });
      g.circle(tx, ty, 0.03 + 0.08*sqrt(m), { fill: abs(s.th) > PI/2 ? '#dc2626' : '#2563eb' });
      const F = s['force (N)'], dir = F >= 0 ? 1 : -1;
      g.arrow(s.x + dir*cw/2, 2*r + ch/2, s.x + dir*cw/2 + 0.5*F/Fmax, 2*r + ch/2);
      if (kick && t >= 7 && t < 7.4) g.arrow(tx - 0.35*sign(kick), ty, tx - 0.05*sign(kick), ty, { color: '#d97706' });
      if (!on) g.text(s.x, l + 0.38, 'controller OFF', { color: '#dc2626', bold: true });
    },
  },
});

// 4) region of attraction: largest starting angle (other states 0) it can still recover from
if (on) {
  const recovers = (a) => {
    const r = solve(ode({ states: { x: 0, v: 0, th: a, om: 0 }, f: (t, s) => dyn(s, force(s, 0)) }), { T: 6, dt: 0.004 });
    return r.th.every((v) => abs(v) < PI/2) && abs(r.th[r.th.length - 1]) < 0.05;
  };
  let lo = 0, hi = 1.5;
  for (let i = 0; i < 12; i++) { const mid = (lo + hi)/2; if (recovers(mid)) lo = mid; else hi = mid; }
  print('Largest recoverable starting angle with Fmax =', Fmax, 'N:', lo*180/PI, 'deg  (linear theory says: any angle)');
} else {
  print('Controller OFF: the unstable pole', poles(lin)[0].re, 'rad/s makes any non-zero start fall.');
}

// 5) linear loop analysis — loop broken at the motor force: L = K(sI − A)⁻¹B
const Lin = ss(lin.A, lin.B, K, 0);
const Acl = lin.A.map((row, i) => row.map((a, j) => a - lin.B[i][0]*K[j]));
const Txr = ss(Acl, lin.B.map((r) => r[0]*K[0]), [1, 0, 0, 0], 0);   // x_ref → cart position
analyze(Lin, { stepSys: Txr, stepLabel: 'cart position after a 1 m reference step (linear)', stepMetrics: 'tracking' });
`,
    },
    // ------------------------------------------------------------------
    {
      id: 'l9_diagram',
      title: '9 · Block diagram: PI speed loop, actuator limit, load step',
      lesson: `
<p>The same loop you can write as equations, built Simulink-style from blocks. Open the <b>Diagram</b> tab (top left): drag blocks, connect them, click one to change its values. The <code>diagram( … )</code> call in the script changes with it, and editing that text redraws the diagram.</p>
<p>The new thing here is the <b>Saturation</b> block, a real actuator limit (max motor current, max fuel). Bode, Nyquist and poles cannot see it; only the time simulation can.</p>
<h4>Equations (what the blocks compute)</h4>
<div class="math">e = r − y                          (sum e: speed error)
v = Kp·e + Ki·∫e dt + Kd·ė           (PID block C: controller demand)
u = min(umax, max(−umax, v))         (sat block u: actuator limit)
τ·ẏ = −y + K·(u + d)                 (tf block G = K/(τs+1): plant, d = load)</div>
<table><tr><th>Symbol</th><th>Meaning</th><th>Value</th><th>Effect</th></tr>
<tr><td>Kp, Ki</td><td>PI gains</td><td>2, 4</td><td>Zero of the PI at s = −Ki/Kp</td></tr>
<tr><td>umax</td><td>actuator limit</td><td>1.2</td><td>Kp·r = 2 is above it, so the controller saturates right after the step</td></tr>
<tr><td>K, τ</td><td>plant gain, time constant</td><td>1, 0.5 s</td><td>Plant pole at −1/τ = −2</td></tr>
<tr><td>dload</td><td>load step at t = 6 s</td><td>−0.15</td><td>Needs u = (r/K) − d = 1.15 to hold speed: just inside the limit</td></tr></table>
<h4>What to notice</h4>
<ul><li><b>Cancellation:</b> with Ki/Kp = 1/τ the PI zero sits on the plant pole, so L = K·Kp/(τs) and T = 4/(s+4): first order, no overshoot, 2 % settling ≈ 4 × 0.25 = 1 s (Model tab).</li>
<li><b>Linear vs real:</b> the step panel ignores the limit. The simulation plot below does not: when C (the demand) is above umax, u is flat and the integrator keeps growing. That is <b>windup</b>: about 7 % overshoot, where the linear analysis predicts none.</li>
<li><b>Disturbance:</b> the console prints d → y. It has a zero at s = 0, so a constant load gives zero steady error: that is the integrator's job.</li></ul>
<div class="try"><b>Try:</b> (1) Set umax = 5: predict the overshoot now, then check. (2) Set dload = −0.5: the actuator would need u = 1.5 > umax. Predict the final speed (hint: u is stuck at 1.2, so y = K·(1.2 − 0.5)). (3) Change Ki to 8: the cancellation breaks. Where do the closed-loop poles go? (4) In the Diagram tab, delete the sat block and wire C straight to s2: the simulation now matches the linear step. (5) Add a Delay block before G with T = 0.2 and watch the phase margin.</div>`,
      code: `// LESSON 9 — block diagram: PI speed loop with an actuator limit (windup) and a load step
const { Kp, Ki, Kd, umax, K, tau, rstep, dload } = params({
  Kp:    [2,    0,    10, 'proportional gain'],
  Ki:    [4,    0,    20, 'integral gain (1/s)'],
  Kd:    [0,    0,    1,  'derivative gain (s)'],
  umax:  [1.2,  0.5,  5,  'actuator limit ±umax'],
  K:     [1,    0.2,  5,  'plant DC gain'],
  tau:   [0.5,  0.05, 3,  'plant time constant τ (s)'],
  rstep: [1,    0,    3,  'speed reference step at t = 0.5 s'],
  dload: [-0.15, -1,  1,  'load disturbance step at t = 6 s'],
});

// The diagram IS the model. Edit it in the Diagram tab (top left) and this text updates — or edit here.
const D = diagram({
  r: { type: 'step', at: 0.5, size: 'rstep', pos: [50, 80] },
  e: { type: 'sum', signs: '+-', pos: [130, 80] },
  C: { type: 'pid', Kp: 'Kp', Ki: 'Ki', Kd: 'Kd', Tf: 0.01, pos: [220, 80] },
  u: { type: 'sat', lo: '-umax', hi: 'umax', pos: [310, 80] },
  d: { type: 'step', at: 6, size: 'dload', pos: [310, 170] },
  s2: { type: 'sum', signs: '++', pos: [390, 80] },
  G: { type: 'tf', expr: 'K/(tau*s+1)', pos: [490, 80] },
  y: { type: 'scope', pos: [590, 80] },
}, ['r>e.1', 'e>C', 'C>u', 'u>s2.1', 'd>s2.2', 's2>G', 'G>y', 'G>e.2']);

// Linear analysis: the saturation counts as gain 1 (small signals)
analyze(D.loop(), { stepSys: D.tf('r', 'y'), stepLabel: 'r → y (linear: saturation ignored)', stepMetrics: 'tracking' });
print('Disturbance path d → y:', D.tf('d', 'y'));

// Time simulation: here the saturation is real. C = controller demand, u = what the actuator delivers.
D.simulate({ T: 12, plots: [['r', 'y'], ['C', 'u']] });
`,
    },
    // ------------------------------------------------------------------
    {
      id: 'l7_blank',
      title: '10 · Your own model (template)',
      lesson: `
<p>Start here for anything new. Three ways to describe a system — mix them freely:</p>
<table><tr><th>You have…</th><th>Write</th></tr>
<tr><td>a transfer function</td><td><code>tf("10/(s*(s+2))")</code> or <code>tf([10],[1,2,0])</code></td></tr>
<tr><td>state-space matrices</td><td><code>ss(A, B, C, D)</code></td></tr>
<tr><td>nonlinear differential equations</td><td><code>ode({...})</code> → <code>simulate()</code>, and <code>linearize()</code> to get a transfer function</td></tr></table>
<p>Then <code>analyze(L)</code> with L = controller × plant. Open <b>API help</b> for the full list.</p>
<p><b>Faster:</b> ask an AI to generate a model to add here. Press <b>＋ New model</b>, copy the ready prompt into any AI chat, describe your system (e.g. <i>"buck converter voltage loop"</i>), paste back the script it writes, and it appears under <b>My models</b> in the list.</p>`,
      code: `// YOUR MODEL — edit freely. Ctrl+Enter runs; auto-run is on.

const { K } = params({ K: [1, 0, 10, 'loop gain'] });

const G = tf("1/(s*(s+1))");     // plant
const Cs = tf("K");              // controller
analyze(Cs.mul(G));
`,
    },
  ];

  G.EXAMPLES = EXAMPLES;
})(window);
