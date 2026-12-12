/* Block diagrams (Simulink-style) that live inside the script as plain data:

     const D = diagram({
       r: { type: 'step', at: 0, size: 1, pos: [60, 80] },
       e: { type: 'sum', signs: '+-', pos: [160, 80] },
       C: { type: 'pid', Kp: 'Kp', Ki: 'Ki', pos: [270, 80] },
       G: { type: 'tf', expr: '1/(s*(s+1))', pos: [400, 80] },
       y: { type: 'scope', pos: [520, 80] },
     }, ['r>e.1', 'e>C', 'C>G', 'G>y', 'G>e.2']);

   Wires are 'from>to' or 'from>to.port' (input ports count from 1).
   Field values are numbers or expressions using params() names ('Kp', '2*zeta*wn').
   Core (build / linear analysis / simulation) is Node-testable; the editor needs a browser. */
(function (G) {
  'use strict';
  const C = G.Ctl || (typeof require !== 'undefined' ? require('./control.js') : null);

  // ---------------- block library ----------------
  const TYPES = {
    step:       { name: 'Step', ins: 0, fields: { at: 0, size: 1 }, help: 'Source: jumps from 0 to <b>size</b> at t = <b>at</b>. In Bode / step analysis it is the input.' },
    sine:       { name: 'Sine', ins: 0, fields: { amp: 1, w: 1 }, help: 'Source: amp·sin(w·t), w in rad/s.' },
    sum:        { name: 'Sum', ins: (v) => String(v.signs || '+-').length, fields: { signs: '+-' }, help: 'Adds its inputs with the signs given: "+-" = in1 − in2, "++-" = in1 + in2 − in3.' },
    gain:       { name: 'Gain', ins: 1, fields: { k: 1 }, help: 'y = k·u' },
    tf:         { name: 'Transfer Fcn', ins: 1, fields: { expr: '1/(s+1)' }, help: 'Any proper G(s), written as text like tf("…"); params() names work, e.g. K/(tau*s+1).' },
    integrator: { name: 'Integrator', ins: 1, fields: { k: 1 }, help: 'y = k·∫u dt, i.e. k/s.' },
    pid:        { name: 'PID', ins: 1, fields: { Kp: 1, Ki: 0, Kd: 0, Tf: 0.01 }, help: 'Kp + Ki/s + Kd·s/(Tf·s+1). Tf filters the derivative.' },
    delay:      { name: 'Delay', ins: 1, fields: { T: 0.1, n: 3 }, help: 'Dead time e^(−sT), approximated by a Padé of order n.' },
    sat:        { name: 'Saturation', ins: 1, fields: { lo: -1, hi: 1 }, help: 'Clamps the signal to [lo, hi]. Nonlinear: the simulation uses it; Bode / Nyquist / poles treat it as gain 1 (small signals).' },
    scope:      { name: 'Scope', ins: 1, outs: 0, fields: {}, help: 'Records its input. Its name is the signal name in D.tf(…, name) and in D.simulate() plots.' },
  };
  const TEXT_FIELDS = { expr: 1, signs: 1 };
  const ID_RE = /^[A-Za-z_]\w*$/;

  function evalField(val, env, where) {
    if (typeof val === 'number') return val;
    const keys = Object.keys(env || {}).filter((k) => ID_RE.test(k));
    const mathKeys = Object.getOwnPropertyNames(Math);
    try {
      const fn = new Function(...mathKeys, ...keys, 'return (' + val + ');');
      const r = fn(...mathKeys.map((k) => Math[k]), ...keys.map((k) => env[k]));
      if (typeof r !== 'number' || !isFinite(r)) throw new Error('is not a finite number');
      return r;
    } catch (e) { throw new Error(where + ' = ' + JSON.stringify(val) + ': ' + e.message); }
  }

  function parseWire(w) {
    const m = /^\s*([A-Za-z_]\w*)\s*>\s*([A-Za-z_]\w*)(?:\.(\d+))?\s*$/.exec(w);
    if (!m) throw new Error('diagram(): wire ' + JSON.stringify(w) + ' must look like "from>to" or "from>to.2"');
    return { from: m[1], to: m[2], port: m[3] ? +m[3] : 1 };
  }
  function nIns(type, v) { const T = TYPES[type]; return typeof T.ins === 'function' ? T.ins(v) : T.ins; }

  // ---------------- build: blocks → numeric model ----------------
  function build(blocks, wires, env) {
    if (!blocks || typeof blocks !== 'object') throw new Error('diagram({ name: { type, … } }, [wires]) needs an object of blocks');
    wires = wires || [];
    const ids = Object.keys(blocks), idx = {};
    ids.forEach((id, i) => { if (!ID_RE.test(id)) throw new Error('diagram(): block name "' + id + '" must be a plain name (letters, digits, _)'); idx[id] = i; });
    const nodes = ids.map((id) => {
      const b = blocks[id], T = TYPES[b && b.type];
      if (!T) throw new Error('diagram(): block "' + id + '" has unknown type ' + JSON.stringify(b && b.type) + '. Known: ' + Object.keys(TYPES).join(', '));
      const v = {};
      for (const f in T.fields) { const raw = b[f] !== undefined ? b[f] : T.fields[f]; v[f] = TEXT_FIELDS[f] ? String(raw) : evalField(raw, env, 'block ' + id + ': ' + f); }
      const node = { id, type: b.type, v, nIn: nIns(b.type, v), src: T.ins === 0, inputs: [], n: 0, off: 0 };
      let sys = null;
      if (b.type === 'gain') node.D = v.k;
      else if (b.type === 'sum' || b.type === 'sat' || b.type === 'scope') node.D = 1;
      else if (b.type === 'tf') sys = C.toTF(v.expr, env);
      else if (b.type === 'integrator') sys = C.tf([v.k], [1, 0]);
      else if (b.type === 'pid') sys = C.pid(v.Kp, v.Ki, v.Kd, v.Tf);
      else if (b.type === 'delay') sys = C.pade(v.T, Math.round(v.n) || 3);
      if (b.type === 'sum' && !/^[+-]+$/.test(v.signs)) throw new Error('block ' + id + ': signs must be made of + and −, e.g. "+-"');
      if (sys) {
        let r; try { r = C.tf2ss(sys); } catch (e) { throw new Error('block ' + id + ': ' + e.message); }
        Object.assign(node, { A: r.A, B: r.B.map((row) => row[0]), Cr: r.C[0], D: r.D, n: r.n });
      }
      if (node.src) node.D = 0;
      return node;
    });
    let off = 0; nodes.forEach((nd) => { nd.off = off; off += nd.n; });
    const parsed = wires.map(parseWire);
    parsed.forEach((w) => {
      if (!(w.from in idx)) throw new Error('diagram(): wire "' + w.from + '>' + w.to + '": no block named ' + w.from);
      if (!(w.to in idx)) throw new Error('diagram(): wire "' + w.from + '>' + w.to + '": no block named ' + w.to);
      const src = nodes[idx[w.from]], dst = nodes[idx[w.to]];
      if (TYPES[src.type].outs === 0) throw new Error('diagram(): a scope has no output (wire from ' + w.from + ')');
      if (w.port < 1 || w.port > dst.nIn) throw new Error('diagram(): block ' + w.to + ' has ' + dst.nIn + ' input(s); wire goes to port ' + w.port);
      const sign = dst.type === 'sum' && dst.v.signs[w.port - 1] === '-' ? -1 : 1;
      dst.inputs.push({ s: idx[w.from], port: w.port, sign });
    });
    return makeD(blocks, wires, nodes, idx, off);
  }

  function makeD(blocks, wires, nodes, idx, nx) {
    const nb = nodes.length;
    const need = (id, what) => { if (!(id in idx)) throw new Error(what + ': no block named "' + id + '" (blocks: ' + Object.keys(idx).join(', ') + ')'); return idx[id]; };

    // Linear model with a signal injected at block `inj`'s output (that block's own equation is cut).
    // Output: block `out`'s output, or (cutOut) what block `inj` would have produced.
    function linear(inj, out, cutOut) {
      const M = Array.from({ length: nb }, () => new Array(nb).fill(0));
      nodes.forEach((nd, i) => nd.inputs.forEach((p) => (M[i][p.s] += p.sign)));
      const Dd = nodes.map((nd, i) => (i === inj || nd.src ? 0 : nd.D));
      const I_DM = M.map((row, i) => row.map((m, j) => (i === j ? 1 : 0) - Dd[i] * m));
      let K; try { K = C.matinv(I_DM); } catch (e) { throw new Error('diagram: algebraic loop with total gain 1 (e.g. a loop of only gains). Add dynamics to the loop.'); }
      if (K.some((r) => r.some((v) => !isFinite(v)))) throw new Error('diagram: algebraic loop with total gain 1. Add dynamics to the loop.');
      const Cc = nodes.map((nd, i) => { const r = new Array(nx).fill(0); if (nd.n && i !== inj && !nd.src) nd.Cr.forEach((c, k) => (r[nd.off + k] = c)); return r; });
      const Ytx = nx ? C.matmul(K, Cc) : nodes.map(() => []), Ytr = K.map((r) => r[inj]);
      const MYtx = nx ? C.matmul(M, Ytx) : nodes.map(() => []), MYtr = M.map((r) => r.reduce((a, m, j) => a + m * Ytr[j], 0));
      const A = Array.from({ length: nx }, () => new Array(nx).fill(0)), B = new Array(nx).fill(0);
      nodes.forEach((nd, i) => {
        for (let a = 0; a < nd.n; a++) {
          for (let b = 0; b < nd.n; b++) A[nd.off + a][nd.off + b] += nd.A[a][b];
          for (let c = 0; c < nx; c++) A[nd.off + a][c] += nd.B[a] * MYtx[i][c];
          B[nd.off + a] += nd.B[a] * MYtr[i];
        }
      });
      let row, d;
      if (cutOut) {
        const nd = nodes[inj]; row = new Array(nx).fill(0);
        if (nd.n) nd.Cr.forEach((c, k) => (row[nd.off + k] += c));
        for (let c = 0; c < nx; c++) row[c] += (nd.D || 0) * MYtx[inj][c];
        d = (nd.D || 0) * MYtr[inj];
      } else { row = nx ? Ytx[out].slice() : []; d = Ytr[out]; }
      if (!nx) return C.tf([d], [1]);
      return C.minreal(C.ss(A, B.map((v) => [v]), [row], d).toTF());
    }

    const D = {
      type: 'diagram', blocks, wires,
      names: Object.keys(idx),
      // transfer function from the output of block `from` (usually a step) to block `to` (a scope sees its input)
      tf(from, to) { return linear(need(from, 'D.tf()'), need(to, 'D.tf()'), false); },
      // open loop L(s) broken at the output of block `at` (default: the first sum with a minus sign)
      loop(at) {
        if (at === undefined) {
          const s = nodes.find((nd) => nd.type === 'sum' && nd.v.signs.includes('-'));
          if (!s) throw new Error('D.loop(): no sum with a "-" sign found. Name the block to break the loop at: D.loop("C")');
          at = s.id;
        }
        return linear(need(at, 'D.loop()'), 0, true).mul(-1);
      },
      ode() { return toODE(nodes, nx); },
      scopes: nodes.filter((nd) => nd.type === 'scope').map((nd) => nd.id),
      hasLoop: nodes.some((nd) => nd.type === 'sum' && nd.v.signs.includes('-') && nd.inputs.length > 1),
      nonlinear: nodes.some((nd) => nd.type === 'sat'),
      sources: nodes.filter((nd) => nd.src).map((nd) => nd.id),
    };
    return D;
  }

  // ---------------- nonlinear simulation (saturation, sources over time) ----------------
  function toODE(nodes, nx) {
    const nb = nodes.length;
    const feed = nodes.map((nd) => !nd.src && (nd.n === 0 || nd.D !== 0));
    // order the direct-feedthrough blocks so each is computed after its inputs
    const order = [], state = new Array(nb).fill(0);
    const visit = (i, path) => {
      if (state[i] === 2) return; if (state[i] === 1) throw new Error('diagram: algebraic loop (' + path.concat(nodes[i].id).join(' → ') + ') has no dynamics; the simulation cannot order it. Add a lag, e.g. a Transfer Fcn 1/(0.01s+1).');
      state[i] = 1; nodes[i].inputs.forEach((p) => { if (feed[p.s]) visit(p.s, path.concat(nodes[i].id)); }); state[i] = 2; order.push(i);
    };
    nodes.forEach((nd, i) => { if (feed[i]) visit(i, []); });
    const names = []; nodes.forEach((nd) => { for (let k = 0; k < nd.n; k++) names.push(nd.id + '_x' + (k + 1)); });
    const states = {}; names.forEach((nm) => (states[nm] = 0));
    const y = new Float64Array(nb);
    function outputs(t, xv) {
      nodes.forEach((nd, i) => {
        if (nd.src) y[i] = nd.type === 'step' ? (t >= nd.v.at ? nd.v.size : 0) : nd.v.amp * Math.sin(nd.v.w * t);
        else if (!feed[i]) { let s = 0; for (let k = 0; k < nd.n; k++) s += nd.Cr[k] * xv[nd.off + k]; y[i] = s; }
      });
      for (const i of order) {
        const nd = nodes[i]; let u = 0; for (const p of nd.inputs) u += p.sign * y[p.s];
        if (nd.type === 'sat') y[i] = Math.min(nd.v.hi, Math.max(nd.v.lo, u));
        else { let s = nd.D * u; for (let k = 0; k < nd.n; k++) s += nd.Cr[k] * xv[nd.off + k]; y[i] = s; }
      }
      return y;
    }
    const xv = new Float64Array(nx);
    const load = (x) => { for (let i = 0; i < nx; i++) xv[i] = x[names[i]]; };
    return C.ode({
      states,
      f(t, x) {
        load(x); outputs(t, xv);
        const d = {};
        nodes.forEach((nd) => {
          if (!nd.n) return;
          let u = 0; for (const p of nd.inputs) u += p.sign * y[p.s];
          for (let a = 0; a < nd.n; a++) { let s = nd.B[a] * u; for (let b = 0; b < nd.n; b++) s += nd.A[a][b] * xv[nd.off + b]; d[names[nd.off + a]] = s; }
        });
        return d;
      },
      outputs(t, x) {
        load(x); outputs(t, xv);
        const o = {};
        nodes.forEach((nd, i) => { o[nd.id] = nd.type === 'scope' ? nd.inputs.reduce((a, p) => a + p.sign * y[p.s], 0) : y[i]; });
        return o;
      },
    });
  }

  // ---------------- text form (what the editor writes into the script) ----------------
  function fmtVal(v) {
    if (typeof v === 'number') return String(+v.toPrecision(6));
    return "'" + String(v).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
  }
  function wireText(w, blocks) {
    const dst = blocks[w.to], n = dst ? nIns(dst.type, Object.assign({}, TYPES[dst.type].fields, dst)) : 1;
    return w.from + '>' + w.to + (n > 1 || w.port > 1 ? '.' + w.port : '');
  }
  function serialize(blocks, wires) {
    const lines = Object.keys(blocks).map((id) => {
      const b = blocks[id], T = TYPES[b.type] || { fields: {} };
      const parts = ["type: '" + b.type + "'"];
      for (const f in T.fields) if (b[f] !== undefined) parts.push(f + ': ' + fmtVal(b[f]));
      for (const f in b) if (f !== 'type' && f !== 'pos' && !(f in T.fields)) parts.push(f + ': ' + fmtVal(b[f]));
      if (b.pos) parts.push('pos: [' + Math.round(b.pos[0]) + ', ' + Math.round(b.pos[1]) + ']');
      return '  ' + id + ': { ' + parts.join(', ') + ' },';
    });
    const ws = wires.map((w) => "'" + (typeof w === 'string' ? w : wireText(w, blocks)) + "'");
    return 'diagram({\n' + lines.join('\n') + '\n}, [' + ws.join(', ') + '])';
  }
  // every call name( … ) in a script that is not commented out (and not obj.name( … )):
  // [{ start, end, args: [{ text, start, end }] }]
  function findCalls(code, name) {
    const re = new RegExp('(^|[^.\\w])' + name + '\\s*\\(', 'g'), out = []; let m;
    while ((m = re.exec(code))) {
      const start = m.index + m[1].length, lineStart = code.lastIndexOf('\n', start) + 1;
      if (/\/\//.test(code.slice(lineStart, start))) continue; // commented out
      let depth = 0, i = m.index + m[0].length - 1, q = null, argStart = i + 1; const args = [];
      for (; i < code.length; i++) {
        const ch = code[i];
        if (q) { if (ch === '\\') i++; else if (ch === q) q = null; continue; }
        if (ch === '"' || ch === "'" || ch === '`') q = ch;
        else if (ch === '(' || ch === '[' || ch === '{') depth++;
        else if (ch === ',' && depth === 1) { args.push({ text: code.slice(argStart, i).trim(), start: argStart, end: i }); argStart = i + 1; }
        else if (ch === ')' || ch === ']' || ch === '}') {
          depth--;
          if (depth === 0) { if (code.slice(argStart, i).trim()) args.push({ text: code.slice(argStart, i).trim(), start: argStart, end: i }); out.push({ start, end: i + 1, args }); break; }
        }
      }
    }
    return out;
  }
  function findCall(code, name) { const c = findCalls(code, name || 'diagram')[0]; return c ? [c.start, c.end] : null; }

  // ---------------- editor (browser) ----------------
  const SVGNS = 'http://www.w3.org/2000/svg';
  const AUTO_ID = { step: 'r', sine: 'w', sum: 'e', gain: 'gain', tf: 'G', integrator: 'I', pid: 'C', delay: 'dly', sat: 'u', scope: 'y' };
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  class Editor {
    constructor(host, opts) {
      this.host = host; this.opts = opts; this.blocks = null; this.wires = []; this.sel = null; this.sig = '';
      host.innerHTML = `<div class="dg-pal">${Object.keys(TYPES).map((t) => `<button data-add="${t}" title="${esc(TYPES[t].help.replace(/<[^>]+>/g, ''))}">${TYPES[t].name}</button>`).join('')}</div>
        <div class="dg-banner" hidden></div>
        <div class="dg-empty" hidden><p class="dg-msg"></p><button class="btn2 dg-addfirst">＋ New block-diagram model</button></div>
        <svg class="dgsvg" tabindex="0"><defs><marker id="dgArrow" markerWidth="9" markerHeight="7" refX="8" refY="3.5" orient="auto"><polygon points="0 0,9 3.5,0 7" fill="#334155"/></marker></defs><g class="dg-wires"></g><g class="dg-blocks"></g><path class="dg-temp" d=""/></svg>
        <div class="dg-props"></div>`;
      this.svg = host.querySelector('svg'); this.gW = host.querySelector('.dg-wires'); this.gB = host.querySelector('.dg-blocks'); this.temp = host.querySelector('.dg-temp');
      this.props = host.querySelector('.dg-props');
      host.querySelector('.dg-pal').addEventListener('click', (e) => { const t = e.target.dataset.add; if (t) this.addBlock(t); });
      host.querySelector('.dg-addfirst').addEventListener('click', () => opts.onAdd && opts.onAdd());
      this.svg.addEventListener('pointerdown', (e) => this.down(e));
      this.svg.addEventListener('keydown', (e) => { if ((e.key === 'Delete' || e.key === 'Backspace') && this.sel) { e.preventDefault(); this.removeSel(); } });
      this.props.addEventListener('change', (e) => this.propChange(e));
      this.props.addEventListener('click', (e) => { if (e.target.dataset.del) this.removeSel(); });
    }
    // spec = { blocks, wires } or null. opts: { labels: {name: text}, preview: 'html', message: 'html' }
    setSpec(spec, opts = {}) {
      this.labels = opts.labels || {};
      const ban = this.host.querySelector('.dg-banner'); ban.hidden = !opts.preview; ban.innerHTML = opts.preview || '';
      this.host.querySelector('.dg-msg').innerHTML = opts.message || '';
      const sig = spec ? JSON.stringify([spec.blocks, spec.wires, this.labels, !!opts.preview]) : '';
      this.host.querySelector('.dg-empty').hidden = !!spec;
      this.svg.style.display = spec ? '' : 'none'; this.host.querySelector('.dg-pal').style.display = spec ? '' : 'none';
      if (!spec) { this.blocks = null; this.props.innerHTML = ''; this.sig = ''; return; }
      if (sig === this.sig || this.drag) return;
      this.sig = sig;
      this.blocks = JSON.parse(JSON.stringify(spec.blocks || {}));
      this.wires = [];
      (spec.wires || []).forEach((w) => { try { this.wires.push(parseWire(w)); } catch (e) { /* shown by build */ } });
      let i = 0; for (const id in this.blocks) { const b = this.blocks[id]; if (!Array.isArray(b.pos)) b.pos = [70 + 120 * (i % 6), 70 + 110 * Math.floor(i / 6)]; i++; }
      if (this.sel && this.sel.kind === 'block' && !this.blocks[this.sel.id]) this.sel = null;
      if (this.sel && this.sel.kind === 'wire' && !this.wires[this.sel.i]) this.sel = null;
      this.render(true);
    }
    vals(b) { return Object.assign({}, (TYPES[b.type] || { fields: {} }).fields, b); }
    tfText(b) { const e = String(this.vals(b).expr); return this.labels[e] || e; } // a linked script system shows its formula
    geom(id) {
      const b = this.blocks[id], [cx, cy] = b.pos, t = b.type;
      if (t === 'sum') return { cx, cy, w: 30, h: 30, r: 15 };
      let w = 76;
      if (t === 'tf') w = Math.max(76, this.tfText(b).length * 7 + 16);
      if (t === 'scope') w = 52; if (t === 'gain') w = 60; if (t === 'pid') w = 70;
      return { cx, cy, w, h: 42 };
    }
    ins(id) {
      const b = this.blocks[id]; if (!TYPES[b.type]) return [];
      const n = nIns(b.type, this.vals(b)), g = this.geom(id), out = [];
      if (b.type === 'sum') {
        const sides = n === 1 ? ['left'] : n === 2 ? ['left', 'bottom'] : n === 3 ? ['left', 'top', 'bottom'] : null;
        for (let k = 0; k < n; k++) {
          const sd = sides ? sides[k] : 'left';
          if (sd === 'left') out.push({ x: g.cx - g.r, y: g.cy + (sides ? 0 : (k - (n - 1) / 2) * 9), side: 'left' });
          else out.push({ x: g.cx, y: g.cy + (sd === 'bottom' ? g.r : -g.r), side: sd });
        }
      } else for (let k = 0; k < n; k++) out.push({ x: g.cx - g.w / 2, y: g.cy + (k - (n - 1) / 2) * 14, side: 'left' });
      return out;
    }
    outPt(id) { const g = this.geom(id); return { x: g.cx + (g.r || g.w / 2), y: g.cy }; }
    route(a, p) {
      const x1 = a.x, y1 = a.y, x2 = p.x, y2 = p.y;
      if (p.side === 'left') {
        if (x2 >= x1 + 14) { const mx = Math.round((x1 + x2) / 2); return `M${x1},${y1} H${mx} V${y2} H${x2}`; }
        const low = Math.max(y1, y2) + 48; return `M${x1},${y1} H${x1 + 14} V${low} H${x2 - 16} V${y2} H${x2}`;
      }
      const down = p.side === 'bottom';
      if (down ? y1 > y2 + 10 : y1 < y2 - 10) return `M${x1},${y1} H${x2} V${y2}`;
      const lim = down ? Math.max(y1, y2) + 40 : Math.min(y1, y2) - 40;
      return `M${x1},${y1} H${x1 + 14} V${lim} H${x2} V${y2}`;
    }
    label(b, g) {
      const v = this.vals(b), t = b.type, x = g.cx, y = g.cy;
      const txt = (s, o = '') => `<text x="${x}" y="${y + 4}" text-anchor="middle" ${o}>${esc(s)}</text>`;
      switch (t) {
        case 'step': return `<polyline class="ico" points="${x - 20},${y + 9} ${x - 4},${y + 9} ${x - 4},${y - 9} ${x + 20},${y - 9}"/>`;
        case 'sine': { let p = ''; for (let k = 0; k <= 24; k++) p += `${x - 24 + 2 * k},${y - 10 * Math.sin(k / 24 * 2 * Math.PI)} `; return `<polyline class="ico" points="${p}"/>`; }
        case 'gain': return txt(v.k, 'class="mono"');
        case 'tf': return txt(this.tfText(b), 'class="mono"');
        case 'integrator': return txt((v.k === 1 ? '1' : v.k) + '/s', 'class="mono"');
        case 'pid': return txt('PID', 'class="b"');
        case 'delay': return txt('e⁻ˢᵀ', 'class="mono"');
        case 'sat': return `<polyline class="ico" points="${x - 22},${y + 10} ${x - 9},${y + 10} ${x + 9},${y - 10} ${x + 22},${y - 10}"/>`;
        case 'scope': return `<rect x="${x - 15}" y="${y - 11}" width="30" height="22" rx="2" class="scr"/><polyline class="ico2" points="${x - 12},${y + 6} ${x - 5},${y - 4} ${x + 2},${y + 3} ${x + 12},${y - 7}"/>`;
        default: return txt('?');
      }
    }
    render(fit) {
      if (!this.blocks) return;
      const B = this.blocks, ids = Object.keys(B);
      // wires
      this.gW.innerHTML = this.wires.map((w, i) => {
        if (!B[w.from] || !B[w.to]) return '';
        const p = this.ins(w.to)[w.port - 1]; if (!p) return '';
        const d = this.route(this.outPt(w.from), p), on = this.sel && this.sel.kind === 'wire' && this.sel.i === i;
        return `<g data-w="${i}"><path class="hit" d="${d}"/><path class="wire${on ? ' on' : ''}" d="${d}" marker-end="url(#dgArrow)"/></g>`;
      }).join('');
      // blocks
      this.gB.innerHTML = ids.map((id) => {
        const b = B[id], g = this.geom(id), on = this.sel && this.sel.kind === 'block' && this.sel.id === id, T = TYPES[b.type];
        const tip = esc((T ? T.name : b.type) + ' ' + id + ': ' + Object.keys(T ? T.fields : {}).map((f) => f + ' = ' + this.vals(b)[f] + (f === 'expr' && this.labels[this.vals(b)[f]] ? ' = ' + this.labels[this.vals(b)[f]] : '')).join(', '));
        let shape;
        if (b.type === 'sum') shape = `<circle cx="${g.cx}" cy="${g.cy}" r="${g.r}" class="blk${on ? ' on' : ''}"/>`;
        else if (b.type === 'gain') shape = `<polygon points="${g.cx - g.w / 2},${g.cy - g.h / 2} ${g.cx + g.w / 2},${g.cy} ${g.cx - g.w / 2},${g.cy + g.h / 2}" class="blk${on ? ' on' : ''}"/>`;
        else shape = `<rect x="${g.cx - g.w / 2}" y="${g.cy - g.h / 2}" width="${g.w}" height="${g.h}" rx="5" class="blk${on ? ' on' : ''}${T && T.ins === 0 ? ' src' : ''}"/>`;
        const lab = b.type === 'gain' ? this.label(b, Object.assign({}, g, { cx: g.cx - 8 })) : b.type === 'sum' ? '' : this.label(b, g);
        const signs = b.type === 'sum' ? this.ins(id).map((p, k) => {
          const sg = String(this.vals(b).signs)[k] === '-' ? '−' : '+';
          const dx = p.side === 'left' ? -8 : 9, dy = p.side === 'left' ? -6 : p.side === 'bottom' ? 4 : -2;
          return `<text x="${p.x + dx}" y="${p.y + dy}" text-anchor="middle" class="sg">${sg}</text>`;
        }).join('') : '';
        const ports = this.ins(id).map((p, k) => `<circle cx="${p.x}" cy="${p.y}" r="3" class="pin" data-in="${id}.${k + 1}"/>`).join('') +
          (T && T.outs === 0 ? '' : (() => { const o = this.outPt(id); return `<circle cx="${o.x}" cy="${o.y}" r="5" class="pout" data-out="${id}"><title>drag to an input to connect</title></circle>`; })());
        const nameY = b.type === 'sum' ? g.cy - g.r - 6 : g.cy + g.h / 2 + 13;
        return `<g data-b="${id}"><title>${tip}</title>${shape}${lab}${signs}<text x="${g.cx}" y="${nameY}" text-anchor="middle" class="nm">${esc(id)}</text>${ports}</g>`;
      }).join('');
      if (fit) this.fit();
      this.renderProps();
    }
    fit() {
      const ids = Object.keys(this.blocks);
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      ids.forEach((id) => { const g = this.geom(id); x0 = Math.min(x0, g.cx - g.w / 2 - 30); x1 = Math.max(x1, g.cx + g.w / 2 + 30); y0 = Math.min(y0, g.cy - g.h / 2 - 50); y1 = Math.max(y1, g.cy + g.h / 2 + 62); });
      if (!ids.length) { x0 = 0; x1 = 600; y0 = 0; y1 = 240; }
      const w = Math.max(x1 - x0, 420), h = Math.max(y1 - y0, 170), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      this.svg.setAttribute('viewBox', `${cx - w / 2} ${cy - h / 2} ${w} ${h}`);
    }
    pt(e) { const p = this.svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; return p.matrixTransform(this.svg.getScreenCTM().inverse()); }
    down(e) {
      if (!this.blocks) return;
      this.svg.focus();
      const t = e.target, out = t.closest('[data-out]'), blk = t.closest('[data-b]'), wire = t.closest('[data-w]');
      const p0 = this.pt(e);
      if (out) { // start a wire
        const from = out.dataset.out, a = this.outPt(from);
        const move = (ev) => { const p = this.pt(ev); this.temp.setAttribute('d', `M${a.x},${a.y} L${p.x},${p.y}`); };
        const up = (ev) => {
          window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); this.temp.setAttribute('d', '');
          const p = this.pt(ev); let best = null, bd = 18;
          for (const id in this.blocks) if (id !== from) this.ins(id).forEach((q, k) => { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd) { bd = d; best = { to: id, port: k + 1 }; } });
          if (!best) { // dropped on a block body: its first free input
            const g = ev.target.closest && ev.target.closest('[data-b]');
            if (g && g.dataset.b !== from) { const id = g.dataset.b, n = this.ins(id).length; for (let k = 1; k <= n && !best; k++) if (!this.wires.some((w) => w.to === id && w.port === k)) best = { to: id, port: k }; if (!best && n) best = { to: id, port: 1 }; }
          }
          if (best) { this.wires = this.wires.filter((w) => !(w.to === best.to && w.port === best.port)); this.wires.push({ from, to: best.to, port: best.port }); this.commit(); }
        };
        window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
        e.preventDefault(); return;
      }
      if (blk) {
        const id = blk.dataset.b, b = this.blocks[id], start = b.pos.slice(); let moved = false;
        this.sel = { kind: 'block', id }; this.drag = true; this.render(false);
        const move = (ev) => { const p = this.pt(ev), dx = p.x - p0.x, dy = p.y - p0.y; if (Math.hypot(dx, dy) > 3) moved = true; if (moved) { b.pos = [Math.round((start[0] + dx) / 10) * 10, Math.round((start[1] + dy) / 10) * 10]; this.render(false); } };
        const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); this.drag = false; if (moved) this.commit(); else this.render(false); };
        window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
        e.preventDefault(); return;
      }
      if (wire) { this.sel = { kind: 'wire', i: +wire.dataset.w }; this.render(false); return; }
      this.sel = null; this.render(false);
    }
    renderProps() {
      const s = this.sel;
      if (!s) { this.props.innerHTML = '<span class="hint">Click a block to edit it. Drag blocks to move them; drag from a block\'s right dot to another block to connect. <b>Select a wire, then click a block button above, to insert that block into the wire.</b> Values can be numbers or <code>params()</code> names like <code>Kp</code>.</span>'; return; }
      if (s.kind === 'wire') { const w = this.wires[s.i]; this.props.innerHTML = `<b>Wire</b> ${esc(w.from)} → ${esc(w.to)} (input ${w.port}) <button class="btn2" data-del="1">Delete wire</button> <span class="hint">Delete key also works. Click a block button above to insert it into this wire.</span>`; return; }
      const b = this.blocks[s.id], T = TYPES[b.type] || { name: b.type, fields: {}, help: '' }, v = this.vals(b);
      this.props.innerHTML = `<div class="dg-ph"><b>${esc(T.name)}</b> <span class="hint">${T.help}</span></div><div class="dg-fields">
        <label>name <input data-f="__name" value="${esc(s.id)}"></label>` +
        Object.keys(T.fields).map((f) => `<label>${f} <input data-f="${f}" value="${esc(v[f])}"${f === 'expr' ? ' class="wide"' : ''}></label>` +
          (f === 'expr' && this.labels[v[f]] ? `<span class="hint">= ${esc(this.labels[v[f]])} (defined in the script)</span>` : '')).join('') +
        `<button class="btn2 danger" data-del="1">Delete block</button></div>`;
    }
    propChange(e) {
      const f = e.target.dataset.f; if (!f || !this.sel || this.sel.kind !== 'block') return;
      const id = this.sel.id, raw = e.target.value.trim();
      if (f === '__name') {
        if (!ID_RE.test(raw) || (raw !== id && this.blocks[raw])) { alert('Use a new plain name: letters, digits and _ (not starting with a digit).'); e.target.value = id; return; }
        const nb = {}; for (const k in this.blocks) nb[k === id ? raw : k] = this.blocks[k];
        this.blocks = nb; this.wires.forEach((w) => { if (w.from === id) w.from = raw; if (w.to === id) w.to = raw; });
        this.sel.id = raw; this.commit(); return;
      }
      const b = this.blocks[id];
      b[f] = TEXT_FIELDS[f] ? raw : /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(raw) ? +raw : raw;
      if (f === 'signs') { const n = String(raw).length; this.wires = this.wires.filter((w) => !(w.to === id && w.port > n)); }
      this.commit();
    }
    addBlock(type) {
      if (!this.blocks) return;
      let base = AUTO_ID[type] || type, id = base, k = 2; while (this.blocks[id]) id = base + k++;
      const ids = Object.keys(this.blocks);
      let x = 70, y = 70;
      if (ids.length) { const xs = ids.map((i) => this.blocks[i].pos[0]), ys = ids.map((i) => this.blocks[i].pos[1]); x = Math.max(...xs) + 120; y = Math.min(...ys); }
      const b = { type }; for (const f in TYPES[type].fields) b[f] = TYPES[type].fields[f]; b.pos = [x, y];
      const sw = this.sel && this.sel.kind === 'wire' ? this.wires[this.sel.i] : null;
      if (sw && TYPES[type].ins !== 0 && TYPES[type].outs !== 0 && this.blocks[sw.from] && this.blocks[sw.to]) {
        // insert into the selected wire: from → new → to, and make room to the right
        const src = this.blocks[sw.from].pos, dst = this.blocks[sw.to].pos;
        if (dst[0] > src[0]) {
          this.blocks[id] = b; const wNew = this.geom(id).w; delete this.blocks[id];
          const left = dst[0] - this.geom(sw.to).w / 2, shift = Math.ceil((wNew + 50) / 10) * 10;
          for (const k in this.blocks) if (this.blocks[k].pos[0] >= dst[0]) this.blocks[k].pos[0] += shift;
          b.pos = [Math.round((left + 25 + wNew / 2) / 10) * 10, src[1]];
        } else b.pos = [Math.round((src[0] + dst[0]) / 20) * 10, Math.max(src[1], dst[1]) + 60];
        this.wires.splice(this.sel.i, 1, { from: sw.from, to: id, port: 1 }, { from: id, to: sw.to, port: sw.port });
      }
      this.blocks[id] = b; this.sel = { kind: 'block', id }; this.commit();
    }
    removeSel() {
      const s = this.sel; if (!s) return;
      if (s.kind === 'wire') this.wires.splice(s.i, 1);
      else { delete this.blocks[s.id]; this.wires = this.wires.filter((w) => w.from !== s.id && w.to !== s.id); }
      this.sel = null; this.commit();
    }
    commit() {
      const wires = this.wires.map((w) => wireText(w, this.blocks));
      this.sig = JSON.stringify([this.blocks, wires]);
      this.render(true);
      this.opts.onChange(serialize(this.blocks, wires));
    }
  }

  const Diagram = { TYPES, build, serialize, findCall, findCalls, parseWire, nIns, Editor };
  G.Diagram = Diagram;
  if (typeof module !== 'undefined') module.exports = Diagram;
})(typeof window !== 'undefined' ? window : globalThis);
