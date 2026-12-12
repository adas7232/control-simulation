/* ControlLab app: runs the model script, builds sliders, draws all plots. */
(function () {
  'use strict';
  const C = window.Ctl, fmt = C.fmt, $ = (id) => document.getElementById(id);
  const COL = { main: '#2563eb', pin: '#9ca3af', gc: '#16a34a', pc: '#dc2626', ol: '#6b7280', extra: ['#d97706', '#7c3aed', '#0891b2', '#db2777', '#65a30d'] };
  const LS = { ex: 'clab.example', code: (id) => 'clab2.code.' + id, par: (id) => 'clab.params.' + id, my: 'clab.my.models', fs: 'clab.ed.font', theme: 'clab.ed.theme' };

  // ---------------- my models (user library, kept in this browser) ----------------
  function myModels() { try { return JSON.parse(localStorage.getItem(LS.my) || '[]'); } catch (e) { return []; } }
  function saveMyModels(list) { localStorage.setItem(LS.my, JSON.stringify(list)); }
  function findModel(id) {
    const ex = EXAMPLES.find((e) => e.id === id); if (ex) return ex;
    const m = myModels().find((e) => e.id === id); return m ? Object.assign({ mine: true }, m) : null;
  }
  function updateMyModel(id, patch) { const list = myModels(), m = list.find((e) => e.id === id); if (m) { Object.assign(m, patch); saveMyModels(list); } }
  function addMyModel(title, code, notes) {
    const list = myModels(), id = 'my_' + Date.now().toString(36);
    list.push({ id, title: title || 'My model ' + (list.length + 1), code, notes: notes || '' }); saveMyModels(list);
    fillSelect(); loadExample(id);
  }

  // ---------------- state ----------------
  const ui = { exId: null, values: {}, specSig: '', pzMode: 'locus', pinned: null, last: null, timer: null, raf: 0 };
  let run = null; // collected outputs of the current script run

  // ---------------- plots ----------------
  const P = {
    step: new Plot($('pStep'), { xlabel: 'time (s)', xname: 't', zoom: 'x' }),
    mag: new Plot($('pMag'), { xlog: true, ylabel: 'dB', xname: 'ω', yunit: ' dB', zoom: 'x' }),
    ph: new Plot($('pPh'), { xlog: true, ylabel: 'deg', xlabel: 'ω (rad/s)', xname: 'ω', yunit: '°', zoom: 'x' }),
    nyq: new Plot($('pNyq'), { equal: true, zoom: 'xy', xlabel: 'Re', ylabel: 'Im', hover: nyqHover }),
    pz: new Plot($('pPZ'), { equal: true, zoom: 'xy', xlabel: 'σ (Re s)', ylabel: 'jω', hover: pzHover }),
  };

  // ---------------- provenance: how a linear system was built (so the Diagram tab can draw it) ----------------
  // G.mul(H) remembers its factors; tf / pid / pade results remember their call.
  const tfMul = C.TF.prototype.mul;
  C.TF.prototype.mul = function (o) {
    const r = tfMul.call(this, o);
    r._chain = (this._chain || [this]).concat(o && o._chain ? o._chain : [o]);
    return r;
  };
  const NUM_RE = /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i;
  const polyText = (p) => p.map((c, i) => { const k = p.length - 1 - i; return '(' + c + ')' + (k ? '*s^' + k : ''); }).join(' + ');

  // ---------------- script API ----------------
  function buildApi() {
    const api = {
      params(spec) {
        const out = {};
        for (const name in spec) {
          let s = spec[name]; if (typeof s === 'number') s = [s, s === 0 ? -1 : Math.min(0, s * 2), s === 0 ? 1 : Math.max(0, s * 2)];
          const [def, min = Math.min(0, def * 2), max = Math.max(1, def * 2), step, desc] = s;
          const st = typeof step === 'number' ? step : niceSliderStep(min, max);
          run.specs.push({ name, def, min, max, step: st, desc: typeof step === 'string' ? step : desc });
          if (!(name in ui.values)) ui.values[name] = def;
          out[name] = ui.values[name];
        }
        Object.assign(run.env, out); C.setEnv(run.env);
        return out;
      },
      tf(a, b, c) {
        const r = C.tf(a, b, c);
        if (typeof a === 'string' && b === undefined) r._src = { kind: 'tf', text: a };
        else if (Array.isArray(a) && Array.isArray(b)) r._src = { kind: 'tf', text: '(' + polyText(a) + ') / (' + polyText(b) + ')' };
        return r;
      },
      pid(...a) { const r = C.pid(...a); r._src = { kind: 'pid', idx: run.calls.pid++, nums: a }; return r; },
      pade(...a) { const r = C.pade(...a); r._src = { kind: 'delay', idx: run.calls.pade++, nums: a }; return r; },
      ss: C.ss, zpk: C.zpk, series: C.series, parallel: C.parallel,
      feedback: C.feedback, minreal: C.minreal, place: C.place, ode: C.ode, stepAt: C.stepAt, linearize: C.linearize,
      poles: (s) => C.toTF(s).poles(), zeros: (s) => C.toTF(s).zeros(), dcgain: (s) => C.toTF(s).dcgain(),
      analyze(L, opts = {}) {
        run.nAnalyze++;
        run.analysis = Object.assign({ L: C.toTF(L), loop: true }, opts, { Lraw: L, userOpts: opts });
        if (opts.closedLoop) run.analysis.T = C.toTF(opts.closedLoop);
      },
      step(sys, label, opts = {}) { run.extraSteps.push({ sys: C.toTF(sys), label: label || 'step ' + (run.extraSteps.length + 1), opts }); },
      bode(sys, label) { run.extraBodes.push({ sys: C.toTF(sys), label: label || 'bode ' + (run.extraBodes.length + 1) }); },
      simulate(sys, opts = {}) { const r = C.integrate(sys, opts); run.sims.push({ r, opts }); return r; },
      solve(sys, opts = {}) { return C.integrate(sys, opts); },   // same as simulate, but no plot (for sweeps)
      diagram(blocks, wires, systems) {   // block diagram; the Diagram tab edits this call
        // systems: script variables a Transfer Fcn block may name, e.g. { G } with expr: 'G'
        if (!run.diagram) run.diagram = { blocks, wires: wires || [], labels: sysLabels(systems) };
        const D = Diagram.build(blocks, wires, Object.assign({}, run.env, systems || {}));
        D.analyze = (opts = {}) => {   // the analysis follows the drawing
          const src = D.sources[0], out = D.scopes[0];
          if (!src || !out) throw new Error('D.analyze(): the diagram needs a Step (input) and a Scope (output)');
          if (D.hasLoop) api.analyze(D.loop(), Object.assign({ stepSys: D.tf(src, out), stepLabel: src + ' → ' + out + ' (closed loop)', stepMetrics: 'tracking' }, opts));
          else api.analyze(D.tf(src, out), Object.assign({ loop: false, stepLabel: src + ' → ' + out }, opts));
          if (D.nonlinear || D.sources.length > 1) D.simulate();
        };
        D.simulate = (opts = {}) => api.simulate(D.ode(), Object.assign({ title: 'Block diagram — time simulation (saturation included)', plots: [D.sources.concat(D.scopes)] }, opts));
        D.solve = (opts = {}) => C.integrate(D.ode(), opts);
        return D;
      },
      print(...a) { run.log.push({ kind: 'out', text: a.map(show).join(' ') }); },
      fmt,
    };
    for (const k of Object.getOwnPropertyNames(Math)) api[k] = Math[k];
    api.pi = Math.PI;
    return api;
  }
  function niceSliderStep(min, max) { const r = (max - min) / 200; const p = Math.pow(10, Math.floor(Math.log10(r))); return +(p * (r / p < 2 ? 1 : r / p < 5 ? 2 : 5)).toPrecision(2); }
  function show(v) {
    if (v && (v.type === 'tf' || v.type === 'ss')) return '\n' + (v.type === 'ss' ? v.toString() + '\nG(s) = ' + v.toTF().toString() : v.toString());
    if (Array.isArray(v) && v.length && v[0] && typeof v[0] === 'object' && 're' in v[0]) return '[' + v.map((z) => C.fmtC(z)).join(', ') + ']';
    if (typeof v === 'number') return fmt(v, 6);
    if (Array.isArray(v) && v.every((x) => typeof x === 'number')) return '[' + v.map((x) => fmt(x, 5)).join(', ') + ']';
    if (typeof v === 'object') { try { return JSON.stringify(v); } catch (e) { return String(v); } }
    return String(v);
  }

  function execute() {
    const code = $('code').value;
    run = { specs: [], env: {}, diagram: null, calls: { pid: 0, pade: 0 }, nAnalyze: 0, analysis: null, extraSteps: [], extraBodes: [], sims: [], log: [], error: null };
    C.setEnv({});
    const t0 = performance.now();
    try {
      const fn = new Function('__api', 'with(__api){\n' + code + '\n}');
      fn(buildApi());
    } catch (e) {
      run.error = e;
      const m = /<anonymous>:(\d+):(\d+)/.exec(e.stack || '');
      run.log.push({ kind: 'err', text: (m ? 'Line ' + (m[1] - 3) + ': ' : '') + e.message });
    }
    run.ms = performance.now() - t0;
    if (run.nAnalyze > 1) run.log.push({ kind: 'warn', text: 'Note: analyze() ran ' + run.nAnalyze + ' times. The plots show only the LAST one.' });
    renderParams();
    if (run.analysis) { try { computeAnalysis(run.analysis); } catch (e) { run.log.push({ kind: 'err', text: 'Analysis: ' + e.message }); run.analysis = null; } }
    render();
    if (run.diagram) ui.editor.setSpec(run.diagram, { labels: run.diagram.labels });
    else if (!run.error) { const pv = modelToDiagram(code); ui.preview = pv && pv.spec ? pv : null; ui.editor.setSpec(pv && pv.spec, pv || {}); }
    // (while the script has an error the last drawing stays)
    const ex = findModel(ui.exId);
    if (ex && ex.mine) { if (code !== ex.code) updateMyModel(ex.id, { code }); }
    else if (ex && code.trim() !== ex.code.trim()) localStorage.setItem(LS.code(ui.exId), code); else localStorage.removeItem(LS.code(ui.exId));
    localStorage.setItem(LS.par(ui.exId), JSON.stringify(ui.values));
  }
  function scheduleRun(delay) {
    clearTimeout(ui.timer);
    if (delay) ui.timer = setTimeout(execute, delay);
    else { cancelAnimationFrame(ui.raf); ui.raf = requestAnimationFrame(execute); }
  }

  // ---------------- analysis ----------------
  function computeAnalysis(an) {
    const L = an.L, loop = an.loop !== false;
    const T = loop ? (an.T || L.feedback(1)) : L;
    const w = an.w ? C.logspace(Math.log10(an.w[0]), Math.log10(an.w[1]), 900) : C.freqGrid([L].concat(run.extraBodes.map((b) => b.sys)));
    const fr = C.freqresp(L, w);
    an.T = T; an.w = w; an.fr = fr;
    an.mg = loop ? C.margins(L, w, fr) : null;
    an.clp = T.poles(); an.clz = T.zeros(); an.olp = L.poles(); an.olz = L.zeros();
    an.stable = an.clp.every((p) => p.re < -1e-9);
    an.marginal = !an.stable && an.clp.every((p) => p.re < 1e-6);
    an.tEnd = an.tEnd || C.autoTEnd(an.clp);
    const stepSys = an.stepSys ? C.toTF(an.stepSys) : T;
    try { an.stepR = C.stepResponse(stepSys, an.tEnd); } catch (e) { an.stepErr = e.message; }
    const tracking = !an.stepSys || an.stepMetrics === 'tracking';
    if (an.stepR) an.info = tracking ? C.stepInfo(an.stepR.t, an.stepR.y, an.stable ? stepSys.dcgain() : NaN) : devInfo(an.stepR.t, an.stepR.y);
    if (loop) {
      let ms = 0; for (let i = 0; i < w.length; i++) { const v = L.evalAt(C.cx(0, w[i])); ms = Math.max(ms, 1 / Math.hypot(1 + v.re, v.im)); }
      an.ms = ms;
      an.locus = C.rootLocus(L);
      an.P = an.olp.filter((p) => p.re > 1e-9).length; an.Z = an.clp.filter((p) => p.re > 1e-9).length;
    }
  }

  function devInfo(t, y) { // for disturbance responses: peak deviation and recovery
    let ip = 0; for (let i = 0; i < y.length; i++) if (Math.abs(y[i]) > Math.abs(y[ip])) ip = i;
    const fin = y[y.length - 1], band = 0.02 * Math.abs(y[ip] - fin) + 1e-12;
    let last = -1; for (let i = 0; i < y.length; i++) if (Math.abs(y[i] - fin) > band) last = i;
    return { dev: true, peak: y[ip], tPeak: t[ip], final: fin, settling: last >= 0 && last < y.length - 1 ? t[last + 1] : NaN };
  }

  // ---------------- rendering ----------------
  function render() {
    renderConsole();
    const an = run.analysis;
    document.body.classList.toggle('no-analysis', !an);
    document.body.classList.toggle('open-only', !!an && an.loop === false);
    if (an) { renderMetrics(an); renderStep(an); renderBode(an); renderNyq(an); renderPZ(an); renderModel(an); }
    else { $('metrics').innerHTML = '<div class="metric wide">No <code>analyze(L)</code> call in the script — only simulations are shown.</div>'; $('model').innerHTML = '<p class="hint">No <code>analyze(…)</code> call in this script, so there is no transfer function to show. The simulation plots are on the right.</p>'; }
    renderSims();
    ui.last = an;
  }

  function renderConsole() {
    const el = $('console');
    const lines = run.log.map((l) => `<div class="${l.kind}">${esc(l.text)}</div>`);
    if (!run.error) lines.push(`<div class="ok">✓ ran in ${run.ms.toFixed(0)} ms</div>`);
    el.innerHTML = lines.join('');
    el.scrollTop = el.scrollHeight;
  }
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

  function badge(v, good, ok) { return v >= good ? 'good' : v >= ok ? 'warn' : 'bad'; }
  function renderMetrics(an) {
    const m = an.mg, i = an.info || {}, cards = [];
    const card = (label, val, cls, tip) => cards.push(`<div class="metric ${cls || ''}" title="${tip || ''}"><span>${label}</span><b>${val}</b></div>`);
    card(an.loop === false ? 'System' : 'Closed loop', an.stable ? 'STABLE' : an.marginal ? 'MARGINAL' : 'UNSTABLE', an.stable ? 'good' : an.marginal ? 'warn' : 'bad', 'All poles in the left half plane? MARGINAL = a pole on the jω axis (e.g. at the origin).');
    if (m) {
      card('Phase margin', isFinite(m.pm) ? fmt(m.pm, 3) + '°' : '∞', isFinite(m.pm) ? badge(m.pm, 45, 30) : 'good', 'Extra phase lag before |L|=1 point reaches −180°. Rule of thumb: 45–60°.');
      card('at ω<sub>gc</sub>', isFinite(m.wgc) ? fmt(m.wgc, 3) + ' rad/s' : '—', '', 'Gain crossover: |L(jω)| = 1 (0 dB). Roughly the closed-loop bandwidth.');
      card('Gain margin', isFinite(m.gmDb) ? fmt(m.gmDb, 3) + ' dB' : '∞', isFinite(m.gmDb) ? badge(m.gmDb, 6, 3) : 'good', 'How much loop gain can grow before instability. Rule of thumb: > 6 dB.');
      card('at ω<sub>pc</sub>', isFinite(m.wpc) ? fmt(m.wpc, 3) + ' rad/s' : '—', '', 'Phase crossover: phase of L = −180°.');
      card('Peak |S| (M<sub>s</sub>)', fmt(an.ms, 3), badge(-an.ms, -1.7, -2.2), 'Max sensitivity 1/|1+L|. 1/Ms is the closest distance from the Nyquist curve to −1. Good: < 1.7.');
    }
    if (i.dev) {
      card('Peak deviation', fmt(i.peak, 3), '', 'Largest excursion of the plotted response');
      card('at t', fmt(i.tPeak, 3) + ' s');
      card('Recovery 2%', isFinite(i.settling) ? fmt(i.settling, 3) + ' s' : '—', '', 'Time until it stays within 2 % of the peak deviation from its final value');
      card('Final value', fmt(i.final, 3));
      $('metrics').innerHTML = cards.join(''); return;
    }
    card('Overshoot', isFinite(i.overshoot) ? fmt(i.overshoot, 3) + ' %' : '—');
    if (i.undershoot > 0.5) card('Undershoot', fmt(i.undershoot, 3) + ' %', 'warn', 'Response first goes the WRONG way — sign of a right-half-plane zero (non-minimum phase).');
    card('Settling 2%', isFinite(i.settling) ? fmt(i.settling, 3) + ' s' : '—');
    card('Rise 10–90%', isFinite(i.rise) ? fmt(i.rise, 3) + ' s' : '—');
    card('Final value', isFinite(i.final) ? fmt(i.final, 4) : '—', '', 'DC gain of the closed loop T(0). Steady-state error = 1 − final value.');
    $('metrics').innerHTML = cards.join('');
  }

  function renderStep(an) {
    const series = [], hl = [];
    if (ui.pinned && ui.pinned.step) series.push({ x: ui.pinned.step.t, y: ui.pinned.step.y, color: COL.pin, dash: [5, 4], label: 'pinned', noAuto: false });
    run.extraSteps.forEach((e, k) => { try { const r = C.stepResponse(e.sys, e.opts.tEnd || an.tEnd); series.push({ x: r.t, y: r.y, color: COL.extra[k % 5], label: e.label }); } catch (err) { run.log.push({ kind: 'err', text: e.label + ': ' + err.message }); } });
    if (an.stepR) series.push({ x: an.stepR.t, y: an.stepR.y, color: COL.main, width: 2.2, label: an.stepLabel || (an.loop === false ? 'G(s)' : 'T(s) = L/(1+L)') });
    const i = an.info;
    if (i && i.dev) series.push({ x: [i.tPeak], y: [i.peak], marker: 'dot', size: 4, color: COL.pc, noHover: true });
    else if (i && isFinite(i.final)) {
      hl.push({ y: i.final, color: '#9ca3af', dash: [4, 4] });
      hl.push({ y: i.final * 1.02, color: '#d1d5db', dash: [2, 3] }, { y: i.final * 0.98, color: '#d1d5db', dash: [2, 3] });
      if (i.overshoot > 0.5) series.push({ x: [i.tPeak], y: [i.peak], marker: 'dot', size: 4, color: COL.pc, noHover: true });
    }
    P.step.set({ series, hlines: hl, vlines: i && isFinite(i.settling) ? [{ x: i.settling, color: '#16a34a', dash: [3, 3], label: 'ts' }] : [], include: [[0, 0]] });
    $('stepSub').textContent = an.stepLabel ? an.stepLabel : an.loop === false ? 'G(s), unit step input' : 'closed loop T(s) = L/(1+L), unit step on the reference';
    $('stepNote').textContent = an.stepErr ? an.stepErr : (an.stable ? '' : 'Closed loop is unstable — the response grows without bound.');
  }

  function renderBode(an) {
    const fr = an.fr, w = fr.w, s1 = [], s2 = [];
    if (ui.pinned && ui.pinned.fr) { s1.push({ x: ui.pinned.fr.w, y: ui.pinned.fr.db, color: COL.pin, dash: [5, 4], label: 'pinned' }); s2.push({ x: ui.pinned.fr.w, y: ui.pinned.fr.phase, color: COL.pin, dash: [5, 4], label: 'pinned' }); }
    run.extraBodes.forEach((b, k) => { const r = C.freqresp(b.sys, w); s1.push({ x: w, y: r.db, color: COL.extra[k % 5], label: b.label }); s2.push({ x: w, y: r.phase, color: COL.extra[k % 5], label: b.label }); });
    const lab = an.loop === false ? '|G|' : '|L|';
    s1.push({ x: w, y: fr.db, color: COL.main, width: 2.2, label: lab });
    s2.push({ x: w, y: fr.phase, color: COL.main, width: 2.2, label: an.loop === false ? '∠G' : '∠L' });
    const v1 = [], v2 = [], n1 = [], n2 = [];
    const m = an.mg;
    let phLo = Math.min(...fr.phase.filter(isFinite)), phHi = Math.max(...fr.phase.filter(isFinite));
    const h2 = [];
    if (m) {
      for (let k = -3; k <= 1; k++) { const y = -180 + 360 * k; if (y >= phLo - 30 && y <= phHi + 30) h2.push({ y, color: '#ef4444', dash: [6, 4], label: k === 0 ? '−180°' : '' }); }
      if (isFinite(m.wgc)) {
        v1.push({ x: m.wgc, color: COL.gc, dash: [3, 3] }); v2.push({ x: m.wgc, color: COL.gc, dash: [3, 3] });
        const base = m.phaseAtGc - m.pm;
        s2.push({ x: [m.wgc, m.wgc], y: [base, m.phaseAtGc], color: COL.gc, width: 3, noHover: true, noAuto: true });
        n2.push({ x: m.wgc, y: (base + m.phaseAtGc) / 2, text: 'PM ' + fmt(m.pm, 3) + '°', color: COL.gc, dx: 6, bold: true });
      }
      if (isFinite(m.wpc)) {
        v1.push({ x: m.wpc, color: COL.pc, dash: [3, 3] }); v2.push({ x: m.wpc, color: COL.pc, dash: [3, 3] });
        s1.push({ x: [m.wpc, m.wpc], y: [-m.gmDb, 0], color: COL.pc, width: 3, noHover: true, noAuto: true });
        n1.push({ x: m.wpc, y: -m.gmDb / 2, text: 'GM ' + fmt(m.gmDb, 3) + ' dB', color: COL.pc, dx: 6, bold: true });
      }
    }
    // keep dB axis readable: clip extreme values
    const finiteDb = fr.db.filter(isFinite); let lo = Math.min(...finiteDb), hi = Math.max(...finiteDb);
    lo = Math.max(lo, hi - 160);
    P.mag.set({ series: s1, hlines: [{ y: 0, color: '#6b7280', dash: [] }], vlines: v1, notes: n1, xRange: [w[0], w[w.length - 1]], yRange: [Math.min(lo, -10) - 5, Math.max(hi, 10) + 5] });
    P.ph.set({ series: s2, hlines: h2, vlines: v2, notes: n2, xRange: [w[0], w[w.length - 1]] });
  }

  function renderNyq(an) {
    const fr = an.fr, maxMag = Math.max(...fr.mag.filter(isFinite));
    const series = [];
    const neg = { x: fr.re.slice(), y: fr.im.map((v) => -v), color: '#93c5fd', dash: [5, 4], label: 'ω < 0' };
    if (ui.pinned && ui.pinned.fr) series.push({ x: ui.pinned.fr.re, y: ui.pinned.fr.im, color: COL.pin, dash: [5, 4], label: 'pinned', noAuto: true });
    series.push(neg, { x: fr.re, y: fr.im, color: COL.main, width: 2.2, label: 'ω > 0' });
    // unit circle
    const cxs = [], cys = []; for (let k = 0; k <= 120; k++) { cxs.push(Math.cos(k * Math.PI / 60)); cys.push(Math.sin(k * Math.PI / 60)); }
    series.push({ x: cxs, y: cys, color: '#d1d5db', dash: [3, 3], width: 1, noHover: true, noAuto: true });
    // direction arrows (dots marking increasing ω)
    const notes = [];
    const m = an.mg;
    if (m && isFinite(m.wgc)) { const v = an.L.evalAt(C.cx(0, m.wgc)); series.push({ x: [0, v.re], y: [0, v.im], color: COL.gc, width: 1.5, noAuto: true }, { x: [v.re], y: [v.im], marker: 'dot', size: 4, color: COL.gc, noAuto: true }); }
    if (m && isFinite(m.wpc)) { const v = an.L.evalAt(C.cx(0, m.wpc)); series.push({ x: [v.re], y: [v.im], marker: 'dot', size: 4, color: COL.pc, noAuto: true }); notes.push({ x: v.re, y: v.im, text: '−1/GM', color: COL.pc, dy: -6, align: 'center' }); }
    series.push({ x: [-1], y: [0], marker: 'x', size: 6, color: '#dc2626', noAuto: true });
    notes.push({ x: -1, y: 0, text: '−1', color: '#dc2626', dy: -8, align: 'center', bold: true });
    // view: whole curve if modest, else focus near −1
    const R = maxMag <= 8 ? null : 3;
    const include = [[-1.2, 0], [0, 0], [1, 0], [0, 1], [0, -1]];
    if (R) { series.forEach((s) => (s.noAuto = true)); for (let i = 0; i < fr.re.length; i++) if (fr.mag[i] <= R) include.push([fr.re[i], fr.im[i]], [fr.re[i], -fr.im[i]]); }
    P.nyq.set({ series, notes, include });
    const enc = an.Z - an.P;
    $('nyqNote').innerHTML = an.loop === false ? 'Nyquist of G(s) (no loop margins in open-loop-only mode).' :
      `P = ${an.P} open-loop RHP pole(s), Z = ${an.Z} closed-loop RHP pole(s) ⇒ the curve must encircle −1 <b>${Math.abs(enc)}×</b> ${enc > 0 ? 'clockwise' : enc < 0 ? 'counter-clockwise' : '(no net encirclement)'} (Z = N + P).` + (R ? ' View is zoomed near −1 (|L| up to ' + fmt(maxMag, 3) + '). Scroll to zoom, drag to pan, double-click to reset.' : ' Scroll to zoom, drag to pan.');
  }

  function renderPZ(an) {
    const series = [], include = [[0, 0]];
    const locus = ui.pzMode === 'locus' && an.locus && an.loop !== false;
    const pts = (arr) => ({ x: arr.map((p) => p.re), y: arr.map((p) => p.im) });
    const all = an.olp.concat(an.olz, an.clp, an.clz);
    all.forEach((p) => include.push([p.re, p.im]));
    if (locus) {
      an.locus.forEach((b) => series.push({ x: b.map((p) => p.re), y: b.map((p) => p.im), color: '#a5b4fc', width: 1.5, noAuto: true, noHover: true }));
    }
    if (ui.pinned && ui.pinned.clp) series.push(Object.assign(pts(ui.pinned.clp), { marker: 'sq', size: 4, color: COL.pin, label: 'pinned CL poles' }));
    if (an.loop !== false) {
      series.push(Object.assign(pts(an.olp), { marker: 'x', size: 5, color: COL.ol, label: 'open-loop poles' }));
      if (an.olz.length) series.push(Object.assign(pts(an.olz), { marker: 'o', size: 4, color: COL.ol, label: 'open-loop zeros' }));
    }
    series.push(Object.assign(pts(an.clp), { marker: an.loop === false ? 'x' : 'sq', size: an.loop === false ? 6 : 4.5, color: COL.main, label: an.loop === false ? 'poles' : 'closed-loop poles' }));
    if (an.clz.length && an.loop === false) series.push(Object.assign(pts(an.clz), { marker: 'o', size: 5, color: COL.main, label: 'zeros' }));
    let mx = 0; include.forEach((p) => (mx = Math.max(mx, Math.abs(p[0]), Math.abs(p[1]))));
    mx = mx || 1;
    include.push([-mx * 0.15, mx * 0.15], [mx * 0.15, -mx * 0.15]);
    // ζ = 0.707 guide lines
    const zl = mx * 1.5, ang = Math.acos(0.707);
    series.push({ x: [0, -zl * Math.cos(ang)], y: [0, zl * Math.sin(ang)], color: '#e5e7eb', dash: [2, 3], width: 1, noAuto: true, noHover: true });
    series.push({ x: [0, -zl * Math.cos(ang)], y: [0, -zl * Math.sin(ang)], color: '#e5e7eb', dash: [2, 3], width: 1, noAuto: true, noHover: true });
    P.pz.set({ series, include, regions: [{ x0: 0, x1: Infinity, y0: -Infinity, y1: Infinity, fill: 'rgba(239,68,68,0.07)' }], vlines: [{ x: 0, color: '#9ca3af', dash: [] }], hlines: [{ y: 0, color: '#9ca3af', dash: [] }] });
    $('pzNote').textContent = locus ? 'Lines: root locus — where the closed-loop poles move if the whole loop gain is scaled ×0.001 … ×1000. Squares: poles at the current gain. Red area = unstable. Dotted: ζ = 0.707.' : 'Red area = unstable (right half plane). Dotted: ζ = 0.707 damping line.';
    $('btnLocus').classList.toggle('on', ui.pzMode === 'locus'); $('btnPZ').classList.toggle('on', ui.pzMode !== 'locus');
  }

  function nyqHover(d, plot) {
    const an = ui.last; if (!an) return '';
    let best = -1, bd = Infinity; const fr = an.fr;
    for (let i = 0; i < fr.re.length; i++) { const dd = Math.hypot(fr.re[i] - d.x, fr.im[i] - d.y); if (dd < bd) { bd = dd; best = i; } }
    const g = plot.g, scale = (g.v.x1 - g.v.x0) / g.pw;
    let s = `Re ${fmt(d.x, 3)}, Im ${fmt(d.y, 3)}`;
    if (best >= 0 && bd / scale < 12) s += `<br><b>ω = ${fmt(fr.w[best], 3)} rad/s</b><br>|L| = ${fmt(fr.mag[best], 3)} (${fmt(fr.db[best], 3)} dB)<br>∠L = ${fmt(fr.phase[best], 4)}°`;
    return s;
  }
  function pzHover(d, plot) {
    const an = ui.last; if (!an) return '';
    const g = plot.g, scale = (g.v.x1 - g.v.x0) / g.pw;
    let best = null, bd = Infinity, kind = '';
    const test = (arr, k) => arr.forEach((p) => { const dd = Math.hypot(p.re - d.x, p.im - d.y); if (dd < bd) { bd = dd; best = p; kind = k; } });
    test(an.clp, an.loop === false ? 'pole' : 'closed-loop pole'); test(an.olp, 'open-loop pole'); test(an.olz, 'open-loop zero'); if (an.loop === false) test(an.clz, 'zero');
    let s = `s = ${fmt(d.x, 3)} ${d.y < 0 ? '−' : '+'} ${fmt(Math.abs(d.y), 3)}j`;
    if (best && bd / scale < 12) {
      const wn = Math.hypot(best.re, best.im), z = wn > 0 ? -best.re / wn : NaN;
      s = `<b>${kind}</b><br>s = ${C.fmtC(best, 4)}<br>ωn = ${fmt(wn, 3)} rad/s, ζ = ${fmt(z, 3)}` + (best.re < 0 ? `<br>τ = 1/σ = ${fmt(-1 / best.re, 3)} s` : '');
    }
    return s;
  }

  function polyHtml(p) { return C.polyStr(p).replace(/\^(\d+)/g, '<sup>$1</sup>'); }
  function frac(name, sys) { return `<div class="eq"><span class="lhs">${name} =</span><span class="frac"><span>${polyHtml(sys.num)}</span><span>${polyHtml(sys.den)}</span></span></div>`; }
  function renderModel(an) {
    const rows = (arr, ttl) => arr.length ? `<tr><th colspan="4">${ttl}</th></tr>` + arr.filter((p) => p.im >= 0).map((p) => {
      const wn = Math.hypot(p.re, p.im), z = wn > 0 ? -p.re / wn : NaN;
      return `<tr class="${p.re > 1e-9 ? 'rhp' : ''}"><td>${C.fmtC(p)}${p.im > 0 ? ' (pair)' : ''}</td><td>${fmt(wn, 3)}</td><td>${isFinite(z) ? fmt(z, 3) : '—'}</td><td>${p.re < -1e-9 ? fmt(-1 / p.re, 3) + ' s' : p.re > 1e-9 ? 'grows' : '∞'}</td></tr>`;
    }).join('') : '';
    const loop = an.loop !== false;
    $('model').innerHTML = `<div class="model-body">
      <div class="eqs">${loop ? frac('L(s)', an.L) + frac('T(s) = L/(1+L)', an.T) : frac('G(s)', an.L)}</div>
      <table class="ptab"><tr><th>root</th><th>ωn (rad/s)</th><th>ζ</th><th>time const.</th></tr>
      ${loop ? rows(an.olp, 'Open-loop poles of L') + rows(an.olz, 'Open-loop zeros of L') : ''}
      ${rows(an.clp, loop ? 'Closed-loop poles (these decide stability)' : 'Poles')}${rows(an.clz, loop ? 'Closed-loop zeros' : 'Zeros')}</table></div>`;
  }

  function renderSims() {
    const host = $('sims');
    (ui.players || []).forEach((p) => p.destroy()); ui.players = [];
    ui.animMem = ui.animMem || {};
    host.innerHTML = '';
    run.sims.forEach((sim, si) => {
      const r = sim.r, keys = Object.keys(r).filter((k) => k !== 't' && k !== 'blewUp' && Array.isArray(r[k]));
      const groups = sim.opts.plots || keys.map((k) => [k]);
      const card = document.createElement('div'); card.className = 'card sim';
      card.innerHTML = `<div class="card-h">${esc(sim.opts.title || 'Simulation ' + (si + 1))} <span class="sub">nonlinear ODE, RK4, T = ${fmt(sim.opts.T || 10)} s${r.blewUp ? ' — <b class="bad-t">blew up at t = ' + fmt(r.blewUp) + ' s</b>' : ''}</span><button class="xbtn" title="Full screen (Esc to close)">⛶</button></div>`;
      card.dataset.big = 'sim' + si; if (ui.big === card.dataset.big) card.classList.add('big');
      if (sim.opts.animate) {
        const a = document.createElement('div'); a.className = 'anim'; card.appendChild(a);
        const mem = ui.animMem[si] || (ui.animMem[si] = {});
        ui.players.push(new AnimPlayer(a, r, sim.opts.animate, mem));
      }
      const grid = document.createElement('div'); grid.className = 'sim-grid'; card.appendChild(grid);
      host.appendChild(card);
      const sig = (k) => r[k] || (r.states && r.states[k]);
      groups.forEach((grp) => {
        const box = document.createElement('div'); box.className = 'plot sim-plot'; grid.appendChild(box);
        if (!Array.isArray(grp)) { // phase portrait: { x: 'signal', y: 'signal' }
          const X = sig(grp.x), Y = sig(grp.y);
          if (!X || !Y) { box.textContent = 'phase plot: unknown signal ' + (!X ? grp.x : grp.y); return; }
          const pl = new Plot(box, { xlabel: grp.x, ylabel: grp.y, zoom: 'xy', crosshair: false,
            hover: (d) => `${esc(grp.x)} ${fmt(d.x, 3)}<br>${esc(grp.y)} ${fmt(d.y, 3)}` });
          const n = X.length - 1;
          pl.set({ series: [
            { x: X, y: Y, color: COL.main, label: grp.title || (grp.y + ' vs ' + grp.x) },
            { x: [X[0]], y: [Y[0]], marker: 'dot', size: 5, color: COL.gc, label: 'start' },
            { x: [X[n]], y: [Y[n]], marker: 'sq', size: 4, color: COL.pc, label: 'end' },
          ], include: [[0, 0]], hlines: [{ y: 0, color: '#9ca3af', dash: [] }], vlines: [{ x: 0, color: '#9ca3af', dash: [] }] });
          return;
        }
        const pl = new Plot(box, { xlabel: 'time (s)', xname: 't', zoom: 'x', legend: true });
        pl.set({ series: grp.filter((k) => r[k]).map((k, i) => ({ x: r.t, y: r[k], label: k, color: i === 0 ? COL.main : COL.extra[(i - 1) % 5] })) });
      });
    });
    if (ui.big && ui.big.startsWith('sim') && !document.querySelector('.card.big')) setBig(null);
  }

  // ---------------- params UI ----------------
  function renderParams() {
    const specs = run.specs, sig = specs.map((s) => [s.name, s.min, s.max, s.step].join(':')).join('|');
    const host = $('params');
    if (sig === ui.specSig) { specs.forEach((s) => { const r = host.querySelector(`[data-p="${s.name}"]`); if (r) r.querySelector('.desc').textContent = s.desc || ''; }); return; }
    ui.specSig = sig;
    host.innerHTML = specs.length ? '' : '<div class="hint">Declare sliders in the script with <code>params({ K: [default, min, max] })</code>.</div>';
    for (const s of specs) {
      const row = document.createElement('div'); row.className = 'prow'; row.dataset.p = s.name;
      row.innerHTML = `<label title="${esc(s.desc || '')}">${esc(s.name)}</label><input type="range" min="${s.min}" max="${s.max}" step="${s.step}"><input type="number" step="any"><button class="mini" title="Back to default ${s.def}">↺</button><div class="desc">${esc(s.desc || '')}</div>`;
      const [rng, num, rst] = row.querySelectorAll('input, button');
      const setV = (v, from) => { ui.values[s.name] = v; if (from !== 'r') rng.value = v; if (from !== 'n') num.value = +(+v).toPrecision(6); scheduleRun(); };
      rng.value = ui.values[s.name]; num.value = ui.values[s.name];
      rng.addEventListener('input', () => setV(+rng.value, 'r'));
      num.addEventListener('change', () => { const v = parseFloat(num.value); if (isFinite(v)) setV(v, 'n'); });
      rst.addEventListener('click', () => setV(s.def));
      host.appendChild(row);
    }
  }

  // ---------------- examples / editor ----------------
  function myLessonHtml(m) {
    const head = /^\s*\/\*([\s\S]*?)\*\//.exec(m.code);
    return `<p class="mine-tag"><b>Your model</b>, saved in this browser only. <b>Save</b> downloads a backup file.</p>` +
      (m.notes ? `<p>${esc(m.notes)}</p>` : '') +
      (head ? `<div class="math">${esc(head[1].replace(/^[ \t]*\* ?/gm, '').trim())}</div>` : '<p class="hint">Tip: a <code>/* … */</code> comment at the top of the script is shown here as the model notes (equations, parameters).</p>') +
      `<div class="mybar"><button data-act="rename">Rename</button><button data-act="notes">Edit description</button><button data-act="dup">Duplicate</button><button data-act="delete" class="danger">Delete</button></div>`;
  }
  function loadExample(id, fresh) {
    const ex = findModel(id) || EXAMPLES[0];
    ui.exId = ex.id; localStorage.setItem(LS.ex, ex.id);
    $('exSelect').value = ex.id;
    $('lesson').innerHTML = ex.mine ? myLessonHtml(ex) : ex.lesson;
    $('lessonTitle').textContent = ex.title;
    $('btnReset').style.display = ex.mine ? 'none' : '';
    const saved = !fresh && !ex.mine && localStorage.getItem(LS.code(ex.id));
    $('code').value = ex.mine ? ex.code : saved || ex.code.trim() + '\n';
    $('edited').style.display = saved && saved.trim() !== ex.code.trim() ? 'inline' : 'none';
    try { ui.values = (!fresh && JSON.parse(localStorage.getItem(LS.par(ex.id)) || '{}')) || {}; } catch (e) { ui.values = {}; }
    ui.specSig = ''; ui.pinned = null; ui.animMem = {}; $('btnPin').textContent = '📌 Pin';
    [P.step, P.mag, P.ph, P.nyq, P.pz].forEach((p) => (p.userView = null));
    updateGutter(); execute();
  }
  function updateGutter() {
    const n = $('code').value.split('\n').length;
    $('gutter').textContent = Array.from({ length: n }, (_, i) => i + 1).join('\n');
  }

  function init() {
    Object.keys(localStorage).filter((k) => k.startsWith('clab.code.')).forEach((k) => localStorage.removeItem(k)); // old format
    const sel = $('exSelect');
    fillSelect();
    sel.addEventListener('change', () => { if (sel.value === '__new') { sel.value = ui.exId; openNewModel(); } else loadExample(sel.value); });
    initEditorPrefs(); initBig(); initNewModel(); initMyBar(); initDiagram(); initTabs();
    const code = $('code');
    code.addEventListener('input', () => { updateGutter(); if (!(findModel(ui.exId) || {}).mine) $('edited').style.display = 'inline'; if ($('chkAuto').checked) scheduleRun(700); });
    code.addEventListener('scroll', () => ($('gutter').scrollTop = code.scrollTop));
    code.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); execute(); return; }
      if (e.key === 'Tab') { e.preventDefault(); const s = code.selectionStart; code.setRangeText('  ', s, code.selectionEnd, 'end'); updateGutter(); }
    });
    $('btnRun').addEventListener('click', execute);
    $('btnReset').addEventListener('click', () => { if (confirm('Reset this example to its original code and default parameters? Your edits to it will be lost.')) loadExample(ui.exId, true); });
    $('btnPin').addEventListener('click', () => {
      if (ui.pinned) { ui.pinned = null; $('btnPin').textContent = '📌 Pin'; }
      else if (ui.last) { ui.pinned = { step: ui.last.stepR, fr: ui.last.fr, clp: ui.last.clp }; $('btnPin').textContent = '✕ Unpin'; }
      execute();
    });
    $('btnLocus').addEventListener('click', () => { ui.pzMode = 'locus'; if (ui.last) renderPZ(ui.last); });
    $('btnPZ').addEventListener('click', () => { ui.pzMode = 'pz'; if (ui.last) renderPZ(ui.last); });
    $('btnSave').addEventListener('click', () => {
      const blob = new Blob([code.value], { type: 'text/javascript' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = ui.exId + '.js'; a.click();
    });
    $('btnOpen').addEventListener('click', () => $('fileOpen').click());
    $('fileOpen').addEventListener('change', (e) => { const f = e.target.files[0]; if (!f) return; f.text().then((t) => addMyModel(f.name.replace(/\.(js|txt)$/i, '').replace(/[_-]+/g, ' '), t)); e.target.value = ''; });
    $('btnHelp').addEventListener('click', () => $('help').classList.add('show'));
    document.querySelectorAll('.modal').forEach((m) => m.addEventListener('click', (e) => {
      if (e.target === m || e.target.classList.contains('close') || e.target.classList.contains('cancel')) m.classList.remove('show');
    }));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { document.querySelectorAll('.modal.show').forEach((m) => m.classList.remove('show')); setBig(null); } });
    const qEx = new URLSearchParams(location.search).get('ex');
    loadExample(qEx || localStorage.getItem(LS.ex) || EXAMPLES[0].id);
  }
  // ---------------- script model → block diagram ----------------
  function sysLabels(systems) {
    const out = {};
    for (const k in systems || {}) { const v = systems[k]; if (v && v._src && v._src.text) out[k] = v._src.text; else if (v && v.type) try { out[k] = C.toTF(v).toString(); } catch (e) { /* not a system */ } }
    return out;
  }
  // Draws the system given to analyze(...) as blocks. Returns { spec, preview, link, analyzeCall } or { message }.
  function modelToDiagram(code) {
    const an = run.analysis;
    if (!an) return { message: 'This script has no <code>analyze(…)</code> call yet, so there is no model to draw.' };
    const extra = Object.keys(an.userOpts || {}).filter((k) => k !== 'loop');
    const no = (why) => ({ message: 'This model ' + why + ', so it cannot be drawn as blocks here. Lesson 9 is a block-diagram model; <b>＋ New block-diagram model</b> starts your own.' });
    if (extra.length) return no('uses analyze options (' + extra.join(', ') + ')');
    const calls = Diagram.findCalls(code, 'analyze');
    if (!calls.length) return no('is analyzed from a helper');
    const texts = { pid: Diagram.findCalls(code, 'pid').map((c) => c.args.map((a) => a.text)), delay: Diagram.findCalls(code, 'pade').map((c) => c.args.map((a) => a.text)) };
    const argOf = (src, k, def) => {
      const t = texts[src.kind], v = t.length === run.calls[src.kind === 'delay' ? 'pade' : 'pid'] && t[src.idx] ? t[src.idx][k] : undefined;
      if (v !== undefined) return NUM_RE.test(v) ? +v : v;
      const n = src.nums[k]; if (n === undefined) return def;
      return nameFor(n);
    };
    const frozen = [];
    const nameFor = (n) => { const hits = Object.keys(run.env).filter((k) => run.env[k] === n); if (hits.length === 1) return hits[0]; frozen.push(n); return n; };
    const link = {};   // block id -> script variable it refers to
    const varOf = (obj) => { // the const in the script that holds this exact tf("…") text
      const m = new RegExp('(?:const|let|var)\\s+([A-Za-z_]\\w*)\\s*=\\s*tf\\(\\s*["\'`]' + obj._src.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '["\'`]\\s*\\)').exec(code);
      return m ? m[1] : null;
    };
    const L = an.Lraw, chain = (L && L._chain) || [L], items = [], systems = {};
    for (const el of chain) {
      if (typeof el === 'number') { items.push({ type: 'gain', k: nameFor(el) }); continue; }
      if (typeof el === 'string') { items.push({ type: 'tf', expr: el }); continue; }
      const src = el && el._src;
      if (!src) return no('is built from ss(), linearize(), feedback() or nonlinear equations');
      if (src.kind === 'tf') { const v = varOf(el); if (v) systems[v] = el; items.push(v ? { type: 'tf', expr: v, link: v } : { type: 'tf', expr: src.text }); }
      else if (src.kind === 'pid') { const Kd = argOf(src, 2, 0); items.push({ type: 'pid', Kp: argOf(src, 0, 1), Ki: argOf(src, 1, 0), Kd, Tf: argOf(src, 3, 0.01) }); }
      else if (src.kind === 'delay') items.push({ type: 'delay', T: argOf(src, 0, 0.1), n: argOf(src, 1, 3) });
    }
    // lay it out: r → (e) → blocks → y, feedback from the last block
    const loop = an.loop !== false, blocks = {}, wires = [], used = {};
    const idFor = (t, pref) => { let id = pref, k = 2; while (used[id] || blocks[id]) id = pref + k++; used[id] = 1; return id; };
    let x = 50; const Y = 80;
    blocks.r = { type: 'step', at: 0, size: 1, pos: [x, Y] }; let prev = 'r';
    if (loop) { x += 90; blocks.e = { type: 'sum', signs: '+-', pos: [x, Y] }; wires.push('r>e.1'); prev = 'e'; x -= 20; }
    let lastW = 0;
    items.forEach((it) => {
      const id = it.link || idFor(it.type, { pid: 'C', tf: 'G', gain: 'gain', delay: 'delay' }[it.type]);
      const w = it.type === 'tf' ? Math.max(76, String(it.link ? systems[it.link]._src.text : it.expr).length * 7 + 16) : 76;
      x += lastW / 2 + 50 + w / 2; lastW = w;
      const b = Object.assign({}, it); delete b.link; b.pos = [Math.round(x / 10) * 10, Y];
      if (it.link) link[id] = it.link;
      blocks[id] = b; wires.push(prev + '>' + id); prev = id;
    });
    x += lastW / 2 + 70; blocks.y = { type: 'scope', pos: [Math.round(x / 10) * 10, Y] };
    wires.push(prev + '>y'); if (loop) wires.push(prev + '>e.2');
    const call = calls[calls.length - 1], line = code.slice(0, call.start).split('\n').length;
    const linkNames = [...new Set(Object.values(link))];
    return {
      spec: { blocks, wires }, labels: sysLabels(systems), link: linkNames, analyzeCall: call,
      preview: `<b>This is the model the script runs</b> (<code>${esc(code.slice(call.start, call.end))}</code>, line ${line}). ` +
        `Change anything here, for example add a PID block, and the script switches to this diagram: a <code>diagram( … )</code> call replaces that analyze line.` +
        (frozen.length ? ` Note: ${frozen.map((n) => fmt(n)).join(', ')} could not be matched to a slider, so ${frozen.length > 1 ? 'they stay numbers' : 'it stays a number'}.` : ''),
    };
  }

  // ---------------- Diagram tab: two-way sync with the diagram( … ) call in the script ----------------
  const DIAGRAM_SNIPPET = `
// The model is this block diagram: edit it in the Diagram tab or here, both stay in sync.
const D = diagram({
  r: { type: 'step', at: 0, size: 1, pos: [60, 80] },
  e: { type: 'sum', signs: '+-', pos: [150, 80] },
  C: { type: 'pid', Kp: 2, Ki: 1, Kd: 0, Tf: 0.01, pos: [250, 80] },
  G: { type: 'tf', expr: '1/(s*(s+1))', pos: [370, 80] },
  y: { type: 'scope', pos: [480, 80] },
}, ['r>e.1', 'e>C', 'C>G', 'G>y', 'G>e.2']);
D.analyze();   // follows the drawing: closed loop when a sum has a − input, else just r → y
`;
  function setCode(text) {
    const code = $('code'), st = code.scrollTop;
    code.value = text; code.scrollTop = st; updateGutter();
    if (!(findModel(ui.exId) || {}).mine) $('edited').style.display = 'inline';
    execute();
  }
  function initDiagram() {
    ui.editor = new Diagram.Editor($('diagram'), {
      onChange(callText) {
        const code = $('code').value, call = Diagram.findCalls(code, 'diagram')[0];
        if (call) { // replace blocks + wires, keep any third argument ({ G } links)
          const keep = call.args.slice(2).map((a) => a.text);
          setCode(code.slice(0, call.start) + (keep.length ? callText.replace(/\)$/, ', ' + keep.join(', ') + ')') : callText) + code.slice(call.end));
          return;
        }
        const pv = ui.preview; if (!pv) return;
        // first edit of the preview: the diagram becomes the model and replaces the analyze(…) line
        const c = Diagram.findCalls(code, 'analyze').pop(); if (!c) return;
        let end = c.end; const rest = /^[ \t]*;?[ \t]*(\/\/[^\n]*)?/.exec(code.slice(end)); end += rest[0].length;
        const name = /\b(?:const|let|var)\s+(?:\{[^}]*\bD\b|D\b)/.test(code) ? 'BD' : 'D';
        const sys = pv.link.length ? callText.replace(/\)$/, ', { ' + pv.link.join(', ') + ' })') : callText;
        setCode(code.slice(0, c.start) + '// The model is now this block diagram: edit it in the Diagram tab or here, both stay in sync.\n' +
          'const ' + name + ' = ' + sys + ';\n' + name + '.analyze();   // follows the drawing: closed loop when a sum has a − input' + code.slice(end));
      },
      onAdd() { openNewModel('diagram'); },
    });
  }

  // left top panel: Model / Lesson tabs, remembered
  function setTab(t) {
    document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
    $('model').hidden = t !== 'model'; $('lesson').hidden = t !== 'lesson'; $('diagram').hidden = t !== 'diagram';
    if (t === 'diagram' && ui.editor.blocks) ui.editor.fit();
    localStorage.setItem('clab.tab', t);
  }
  function initTabs() {
    document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => { document.querySelector('.topcard').classList.remove('folded'); setTab(b.dataset.tab); }));
    $('btnFold').addEventListener('click', () => { const f = document.querySelector('.topcard').classList.toggle('folded'); $('btnFold').textContent = f ? '▾' : '▴'; });
    setTab(localStorage.getItem('clab.tab') || 'model');
  }

  function fillSelect() {
    const sel = $('exSelect'); sel.innerHTML = '';
    const group = (label, list) => { const g = document.createElement('optgroup'); g.label = label; list.forEach((e) => { const o = document.createElement('option'); o.value = e.id; o.textContent = e.title; g.appendChild(o); }); sel.appendChild(g); };
    group('Lessons', EXAMPLES);
    const mine = myModels(); if (mine.length) group('My models (this browser)', mine);
    const o = document.createElement('option'); o.value = '__new'; o.textContent = '＋ New model…'; sel.appendChild(o);
    if (ui.exId) sel.value = ui.exId;
  }

  // editor: font size and light/dark, remembered
  function initEditorPrefs() {
    let fs = +localStorage.getItem(LS.fs) || 14;
    const apply = () => { fs = Math.min(24, Math.max(10, fs)); $('editor').style.setProperty('--edfs', fs + 'px'); $('fsVal').textContent = fs + 'px'; localStorage.setItem(LS.fs, fs); };
    $('fsUp').addEventListener('click', () => { fs++; apply(); });
    $('fsDown').addEventListener('click', () => { fs--; apply(); });
    const theme = (t) => { $('editor').classList.toggle('dark', t === 'dark'); $('edTheme').textContent = t === 'dark' ? 'Light' : 'Dark'; localStorage.setItem(LS.theme, t); };
    $('edTheme').addEventListener('click', () => theme($('editor').classList.contains('dark') ? 'light' : 'dark'));
    apply(); theme(localStorage.getItem(LS.theme) || 'light');
  }

  // full-screen panels (⛶) and enlarged block diagrams
  function setBig(card) {
    document.querySelectorAll('.card.big').forEach((c) => { if (c !== card) c.classList.remove('big'); });
    if (card) card.classList.toggle('big');
    const b = document.querySelector('.card.big');
    ui.big = b ? b.dataset.big || 'fixed' : null;
    document.body.classList.toggle('has-big', !!b);
    document.querySelectorAll('.xbtn').forEach((x) => (x.textContent = x.closest('.card.big') ? '✕' : '⛶'));
  }
  function initBig() {
    document.addEventListener('click', (e) => { const x = e.target.closest('.xbtn'); if (x) setBig(x.closest('.card')); });
    $('lesson').addEventListener('click', (e) => {
      const svg = e.target.closest('svg'); if (!svg) return;
      $('figBody').innerHTML = ''; const c = svg.cloneNode(true); c.removeAttribute('width'); $('figBody').appendChild(c);
      $('figModal').classList.add('show');
    });
  }

  // ＋ New model dialog
  const AI_PROMPT = `Write a model script for ControlLab, a browser lab for control engineering. Reply with ONE plain JavaScript script and nothing else (no HTML, no imports, no markdown fences).

Start the script with a /* ... */ comment that explains: what the system is and why it matters, its differential equations (plain Unicode, e.g. ẋ, θ̈, ²), and a list of parameters (symbol, meaning, unit, typical value). End the comment with 4 "Try:" exercises that ask the user to predict first.

Built-in functions (no imports; Math functions like sqrt, sin, exp, PI are global):
- const { K, m } = params({ K: [default, min, max, 'meaning (unit)'], ... })  -> sliders. Declare EVERY physical parameter and gain this way.
- tf("K/(tau*s+1)")  transfer function as text using param names;  tf([num], [den])  coefficients, highest power first.
- ss(A, B, C, D)  one input, one output; B is a column like [0, 1], C a row like [1, 0].
- pid(Kp, Ki, Kd, Tf), pade(T, n), series(a, b), parallel(a, b), feedback(G, H), G.mul(H), G.add(H), minreal(G), poles(G), dcgain(G).
- analyze(L)  L = controller x plant OPEN loop -> margins, Bode, Nyquist, root locus, closed-loop step.
  analyze(G, { loop: false })  for a system without feedback.
  Options: { stepSys: T2, stepLabel: '...', stepMetrics: 'tracking' | 'disturbance' } to show another step response.
- Nonlinear ODEs:
  const sys = ode({ states: { x: 0, v: 0 }, inputs: { F: stepAt(1, 0, 5) },
                    f: (t, x, u) => ({ x: x.v, v: (u.F - k * x.x) / m }),
                    outputs: (t, x, u) => ({ pos: x.x }) });
  simulate(sys, { T: 10, dt: 0.001, title: '...', plots: [['pos'], ['v'], { x: 'pos', y: 'v' }],
                  animate: { world: [xmin, xmax, ymin, ymax], draw: (g, s, t) => { ... } } });
  stepAt(t0, before, after) makes a step input. world may also be (s, t) => [...] to follow a moving object.
  Drawing in world units, y up: g.line(x1, y1, x2, y2, o), g.rect(x, y, w, h, o), g.circle(x, y, r, o), g.poly([[x, y], ...], o),
  g.spring(x1, y1, x2, y2, o), g.damper(x1, y1, x2, y2, o), g.arrow(x1, y1, x2, y2, o), g.ground(x1, x2, y, o), g.wall(x, y1, y2, o),
  g.text(x, y, 'str', o); o = { color, fill, width, dash }. Add an animation whenever the system is physical.
- linearize(sys, { input: 'F', output: 'pos' })  -> ss at the operating point; then analyze it.
- Block diagram (alternative to writing equations): const D = diagram({ r: { type: 'step' }, e: { type: 'sum', signs: '+-' }, C: { type: 'pid', Kp: 'Kp', Ki: 'Ki' }, G: { type: 'tf', expr: '1/(s*(s+1))' }, y: { type: 'scope' } }, ['r>e.1', 'e>C', 'C>G', 'G>y', 'G>e.2']);
  Block types: step{at,size}, sine{amp,w}, sum{signs}, gain{k}, tf{expr}, integrator{k}, pid{Kp,Ki,Kd,Tf}, delay{T}, sat{lo,hi}, scope. Then analyze(D.loop(), { stepSys: D.tf('r', 'y') }) and D.simulate({ T: 10 }).
- const K = place(A, B, [p1, p2, ...])  state feedback poles.   print(...)  writes to the console.
Comment every equation line with what it is (one short phrase).

My system: <describe your system and controller here>`;
  function openNewModel(from) {
    $('nmName').value = ''; $('nmNotes').value = ''; $('nmPaste').value = '';
    document.querySelector('input[name=nmFrom][value=' + (from || 'blank') + ']').checked = true;
    $('newModel').classList.add('show'); $('nmName').focus();
  }
  function initNewModel() {
    $('aiPrompt').value = AI_PROMPT;
    $('btnNew').addEventListener('click', () => openNewModel());
    $('nmPaste').addEventListener('input', () => { document.querySelector('input[name=nmFrom][value=paste]').checked = true; });
    $('btnCopyPrompt').addEventListener('click', () => {
      const ta = $('aiPrompt'), done = () => { $('btnCopyPrompt').textContent = 'Copied ✓'; setTimeout(() => ($('btnCopyPrompt').textContent = 'Copy prompt'), 1500); };
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(ta.value).then(done, () => { ta.select(); document.execCommand('copy'); done(); });
      else { ta.select(); document.execCommand('copy'); done(); }
    });
    $('nmCreate').addEventListener('click', () => {
      const from = document.querySelector('input[name=nmFrom]:checked').value;
      let code = from === 'current' ? $('code').value : from === 'paste' ? $('nmPaste').value : from === 'diagram' ? '// MY BLOCK DIAGRAM — build it in the Diagram tab (top left). Values can be numbers or params() names.' + DIAGRAM_SNIPPET : EXAMPLES.find((e) => e.id === 'l7_blank').code;
      if (from === 'diagram') setTimeout(() => setTab('diagram'), 0);
      code = code.replace(/^\s*```[a-z]*\s*\n/i, '').replace(/\n```\s*$/, ''); // strip markdown fences an AI may add
      if (from === 'paste' && !code.trim()) { $('nmPaste').focus(); return; }
      $('newModel').classList.remove('show');
      addMyModel($('nmName').value.trim(), code.trim() + '\n', $('nmNotes').value.trim());
    });
  }
  function initMyBar() {
    $('lesson').addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const m = findModel(ui.exId); if (!m || !m.mine) return;
      const act = b.dataset.act;
      if (act === 'rename') { const t = prompt('New name for this model:', m.title); if (t && t.trim()) { updateMyModel(m.id, { title: t.trim() }); fillSelect(); $('lessonTitle').textContent = t.trim(); } }
      if (act === 'notes') { const t = prompt('Short description of this model:', m.notes || ''); if (t !== null) { updateMyModel(m.id, { notes: t.trim() }); $('lesson').innerHTML = myLessonHtml(findModel(m.id)); } }
      if (act === 'dup') addMyModel(m.title + ' (copy)', $('code').value, m.notes);
      if (act === 'delete' && confirm('Delete "' + m.title + '" from My models? This cannot be undone (use Save first if you want a backup file).')) {
        saveMyModels(myModels().filter((e) => e.id !== m.id)); localStorage.removeItem(LS.par(m.id));
        fillSelect(); loadExample(EXAMPLES[0].id);
      }
    });
  }

  init();
})();
