/* ControlLab core math: polynomials, transfer functions, state space,
   frequency response, margins, step response, root locus, ODE solver, linearization.
   No dependencies. Works in the browser and in Node (for tests). */
(function (G) {
  'use strict';

  // ---------- complex numbers ----------
  const cx = (re, im = 0) => ({ re, im });
  const cAdd = (a, b) => cx(a.re + b.re, a.im + b.im);
  const cSub = (a, b) => cx(a.re - b.re, a.im - b.im);
  const cMul = (a, b) => cx(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
  const cDiv = (a, b) => { const d = b.re * b.re + b.im * b.im; return cx((a.re * b.re + a.im * b.im) / d, (a.im * b.re - a.re * b.im) / d); };
  const cAbs = (a) => Math.hypot(a.re, a.im);
  const cArg = (a) => Math.atan2(a.im, a.re);

  // ---------- formatting ----------
  function fmt(v, d = 4) {
    if (v === Infinity) return '∞';
    if (v === -Infinity) return '−∞';
    if (typeof v !== 'number' || !isFinite(v)) return '—';
    if (v === 0) return '0';
    const a = Math.abs(v);
    if (a >= 1e5 || a < 1e-3) return v.toExponential(2);
    return String(parseFloat(v.toPrecision(d)));
  }
  function fmtC(z, d = 4) {
    if (Math.abs(z.im) < 1e-12) return fmt(z.re, d);
    return fmt(z.re, d) + (z.im < 0 ? ' − ' : ' + ') + fmt(Math.abs(z.im), d) + 'j';
  }

  // ---------- polynomials (highest power first, like MATLAB) ----------
  function ptrim(p, rel = 1e-13) {
    p = Array.from(p, Number);
    if (!p.length) return [0];
    let mx = 0; for (const c of p) mx = Math.max(mx, Math.abs(c));
    let i = 0; while (i < p.length - 1 && Math.abs(p[i]) <= rel * mx) i++;
    return p.slice(i);
  }
  function padd(a, b) {
    const n = Math.max(a.length, b.length), r = new Array(n).fill(0);
    for (let i = 0; i < a.length; i++) r[n - a.length + i] += a[i];
    for (let i = 0; i < b.length; i++) r[n - b.length + i] += b[i];
    return ptrim(r);
  }
  function pmul(a, b) {
    const r = new Array(a.length + b.length - 1).fill(0);
    for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) r[i + j] += a[i] * b[j];
    return r;
  }
  const pscale = (a, k) => a.map((c) => c * k);
  function polyvalC(p, s) {
    let re = 0, im = 0;
    for (const c of p) { const nr = re * s.re - im * s.im + c; im = re * s.im + im * s.re; re = nr; }
    return cx(re, im);
  }
  const polyval = (p, x) => p.reduce((acc, c) => acc * x + c, 0);
  function poly(rootsArr) { // real polynomial from (complex-conjugate) roots
    let p = [cx(1)];
    for (const r0 of rootsArr) {
      const r = typeof r0 === 'number' ? cx(r0) : r0;
      const q = new Array(p.length + 1);
      q[0] = p[0];
      for (let i = 1; i < p.length; i++) q[i] = cSub(p[i], cMul(r, p[i - 1]));
      q[p.length] = cMul(cx(-r.re, -r.im), p[p.length - 1]);
      p = q;
    }
    return p.map((c) => c.re);
  }
  function polyStr(p, v = 's') {
    p = ptrim(p);
    const n = p.length - 1, parts = [];
    p.forEach((c, i) => {
      const pow = n - i;
      if (c === 0 && !(p.length === 1)) return;
      const a = Math.abs(c);
      let coef = (a === 1 && pow > 0) ? '' : fmt(a);
      let term = pow === 0 ? coef : (coef ? coef + ' ' : '') + v + (pow > 1 ? '^' + pow : '');
      parts.push({ neg: c < 0, term });
    });
    if (!parts.length) return '0';
    return parts.map((t, i) => (i === 0 ? (t.neg ? '−' : '') : (t.neg ? ' − ' : ' + ')) + t.term).join('');
  }

  function sortRoots(r) { return r.sort((a, b) => (b.re - a.re) || (b.im - a.im)); }
  function roots(pIn) {
    let p = ptrim(pIn);
    const out = [];
    if (p.length <= 1) return out;
    let mx = Math.max(...p.map(Math.abs));
    while (p.length > 1 && Math.abs(p[p.length - 1]) <= 1e-14 * mx) { out.push(cx(0, 0)); p = p.slice(0, -1); }
    const n = p.length - 1;
    if (n === 0) return sortRoots(out);
    const a = p.map((c) => c / p[0]);
    if (n === 1) { out.push(cx(-a[1])); return sortRoots(out); }
    if (n === 2) {
      const b = a[1], c = a[2], disc = b * b - 4 * c;
      if (disc >= 0) {
        const q = -0.5 * (b + (b >= 0 ? 1 : -1) * Math.sqrt(disc));
        out.push(cx(q)); out.push(cx(q !== 0 ? c / q : 0));
      } else { out.push(cx(-b / 2, Math.sqrt(-disc) / 2)); out.push(cx(-b / 2, -Math.sqrt(-disc) / 2)); }
      return sortRoots(out);
    }
    // Aberth–Ehrlich iteration
    let R = Math.pow(Math.abs(a[n]), 1 / n);
    if (!(R > 0) || !isFinite(R)) R = 1;
    const z = [];
    for (let k = 0; k < n; k++) { const th = 2 * Math.PI * k / n + 0.4; z.push(cx(R * Math.cos(th), R * Math.sin(th))); }
    for (let it = 0; it < 3000; it++) {
      let maxc = 0;
      for (let k = 0; k < n; k++) {
        let pr = 1, pi = 0, dr = 0, di = 0; const zr = z[k].re, zi = z[k].im;
        for (let j = 1; j <= n; j++) {
          const ndr = dr * zr - di * zi + pr, ndi = dr * zi + di * zr + pi; dr = ndr; di = ndi;
          const npr = pr * zr - pi * zi + a[j], npi = pr * zi + pi * zr; pr = npr; pi = npi;
        }
        if (pr === 0 && pi === 0) continue;
        const dv = cx(dr, di);
        const ratio = cAbs(dv) === 0 ? cx(1e-3 * (1 + cAbs(z[k]))) : cDiv(cx(pr, pi), dv);
        let sum = cx(0);
        for (let j = 0; j < n; j++) if (j !== k) { const d = cSub(z[k], z[j]); if (cAbs(d) > 0) sum = cAdd(sum, cDiv(cx(1), d)); }
        const den = cSub(cx(1), cMul(ratio, sum));
        const w = cAbs(den) > 0 ? cDiv(ratio, den) : ratio;
        z[k] = cSub(z[k], w);
        maxc = Math.max(maxc, cAbs(w) / (1 + cAbs(z[k])));
      }
      if (maxc < 1e-15) break;
    }
    for (const r of z) {
      if (Math.abs(r.im) < 2e-5 * (1 + Math.abs(r.re))) r.im = 0; // repeated roots leave tiny imaginary dust
      out.push(r);
    }
    return sortRoots(out);
  }

  // ---------- matrices ----------
  const zeros = (n, m) => Array.from({ length: n }, () => new Array(m).fill(0));
  const eye = (n) => { const I = zeros(n, n); for (let i = 0; i < n; i++) I[i][i] = 1; return I; };
  function matmul(A, B) {
    const n = A.length, m = B[0].length, k = B.length, C = zeros(n, m);
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { let s = 0; for (let l = 0; l < k; l++) s += A[i][l] * B[l][j]; C[i][j] = s; }
    return C;
  }
  const matadd = (A, B, kb = 1) => A.map((r, i) => r.map((v, j) => v + kb * B[i][j]));
  const matscale = (A, k) => A.map((r) => r.map((v) => v * k));
  function charpoly(A) { // Faddeev–LeVerrier, returns [1, c1, ..., cn]
    const n = A.length; const cs = [1];
    let M = zeros(n, n);
    for (let k = 1; k <= n; k++) {
      M = matadd(matmul(A, M), matscale(eye(n), cs[k - 1]));
      const AM = matmul(A, M);
      let tr = 0; for (let i = 0; i < n; i++) tr += AM[i][i];
      cs.push(-tr / k);
    }
    return cs;
  }
  function expm(A) {
    const n = A.length;
    let nrm = 0; for (const r of A) nrm = Math.max(nrm, r.reduce((s, v) => s + Math.abs(v), 0));
    const sq = Math.max(0, Math.ceil(Math.log2(nrm / 0.25 || 1e-300)));
    const As = matscale(A, Math.pow(2, -sq));
    let E = eye(n), term = eye(n);
    for (let k = 1; k <= 20; k++) { term = matscale(matmul(term, As), 1 / k); E = matadd(E, term); }
    for (let i = 0; i < sq; i++) E = matmul(E, E);
    return E;
  }

  // ---------- transfer function ----------
  class TF {
    constructor(num, den) {
      num = ptrim(Array.isArray(num) ? num : [num]);
      den = ptrim(Array.isArray(den) ? den : [den]);
      if (den.length === 1 && den[0] === 0) throw new Error('Transfer function denominator is zero');
      if (!num.concat(den).every(isFinite)) throw new Error('Transfer function has non-finite coefficients (check parameters)');
      const k = den[0];
      this.num = num.map((c) => c / k); this.den = den.map((c) => c / k);
      this.type = 'tf';
    }
    get order() { return this.den.length - 1; }
    isProper() { return this.num.length <= this.den.length; }
    isConst() { return this.num.length === 1 && this.den.length === 1; }
    poles() { return this._p || (this._p = roots(this.den)); }
    zeros() { return this._z || (this._z = (this.num.length === 1 && this.num[0] === 0) ? [] : roots(this.num)); }
    gain() { return this.num[0]; }
    evalAt(s) { return cDiv(polyvalC(this.num, s), polyvalC(this.den, s)); }
    dcgain() { const d = this.den[this.den.length - 1]; return d === 0 ? Infinity : this.num[this.num.length - 1] / d; }
    mul(o) { o = toTF(o); return new TF(pmul(this.num, o.num), pmul(this.den, o.den)); }
    div(o) { o = toTF(o); return new TF(pmul(this.num, o.den), pmul(this.den, o.num)); }
    neg() { return new TF(pscale(this.num, -1), this.den); }
    add(o) {
      o = toTF(o);
      if (sameP(this.den, o.den)) return new TF(padd(this.num, o.num), this.den);
      return new TF(padd(pmul(this.num, o.den), pmul(o.num, this.den)), pmul(this.den, o.den));
    }
    sub(o) { return this.add(toTF(o).neg()); }
    feedback(h = 1, sign = -1) { return feedback(this, h, sign); }
    minreal(tol = 1e-6) { return minreal(this, tol); }
    toString() { return '(' + polyStr(this.num) + ') / (' + polyStr(this.den) + ')'; }
  }
  function sameP(a, b) { return a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= 1e-12 * (1 + Math.abs(v))); }

  function minreal(sys, tol = 1e-6) {
    sys = toTF(sys);
    const z = sys.zeros().slice(), p = sys.poles().slice();
    const keepP = [];
    for (const pp of p) {
      const i = z.findIndex((zz) => cAbs(cSub(zz, pp)) <= tol * (1 + cAbs(pp)));
      if (i >= 0) z.splice(i, 1); else keepP.push(pp);
    }
    return new TF(pscale(poly(z), sys.gain()), poly(keepP));
  }

  // ---------- state space (SISO) ----------
  function asMatrix(M, kind) {
    if (typeof M === 'number') return [[M]];
    if (!Array.isArray(M)) throw new Error('ss(): ' + kind + ' must be a number or array');
    if (!M.length) return [];
    if (!Array.isArray(M[0])) return kind === 'B' ? M.map((v) => [v]) : [M.slice()];
    return M.map((r) => r.slice());
  }
  class SS {
    constructor(A, B, C, D = 0) {
      A = asMatrix(A, 'A'); B = asMatrix(B, 'B'); C = asMatrix(C, 'C');
      D = typeof D === 'number' ? D : asMatrix(D, 'D')[0][0];
      const n = A.length;
      if (A.some((r) => r.length !== n)) throw new Error('ss(): A must be square (n×n)');
      if (B.length !== n || B[0].length !== 1) throw new Error('ss(): B must be n×1 (one input). Got ' + B.length + '×' + (B[0] || []).length);
      if (C.length !== 1 || C[0].length !== n) throw new Error('ss(): C must be 1×n (one output). Got ' + C.length + '×' + (C[0] || []).length);
      this.A = A; this.B = B; this.C = C; this.D = D; this.type = 'ss';
    }
    toTF() {
      if (this._tf) return this._tf;
      const n = this.A.length;
      if (n === 0) return (this._tf = new TF([this.D], [1]));
      const pa = charpoly(this.A);
      const pbc = charpoly(matadd(this.A, matmul(this.B, this.C), -1));
      // G(s) = C(sI-A)^-1 B + D  =>  num = det(sI-A+BC) + (D-1) det(sI-A)
      let num = padd(pbc, pscale(pa, this.D - 1));
      const scale = Math.max(...pa.map(Math.abs), ...pbc.map(Math.abs));
      num = num.map((c) => (Math.abs(c) < 1e-12 * scale ? 0 : c));
      return (this._tf = new TF(num, pa));
    }
    poles() { return roots(charpoly(this.A)); }
    zeros() { return this.toTF().zeros(); }
    dcgain() { return this.toTF().dcgain(); }
    mul(o) { return this.toTF().mul(o); }
    add(o) { return this.toTF().add(o); }
    sub(o) { return this.toTF().sub(o); }
    div(o) { return this.toTF().div(o); }
    feedback(h, s) { return feedback(this, h, s); }
    toString() {
      const m = (M) => M.map((r) => '[' + r.map((v) => fmt(v)).join(', ') + ']').join('\n    ');
      return 'A = ' + m(this.A) + '\nB = ' + m(this.B) + '\nC = ' + m(this.C) + '\nD = ' + fmt(this.D);
    }
  }

  // ---------- tf string parser: tf("K*wn^2/(s^2+2*zeta*wn*s+wn^2)") ----------
  const FUNCS = { sqrt: Math.sqrt, exp: Math.exp, log: Math.log, ln: Math.log, log10: Math.log10, sin: Math.sin, cos: Math.cos, tan: Math.tan, abs: Math.abs, atan: Math.atan };
  function parseTF(str, env) {
    const re = /\s*(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?|[A-Za-z_]\w*|\*\*|[-+*/^()])/y;
    const toks = []; let m; re.lastIndex = 0;
    while (re.lastIndex < str.length) {
      const start = re.lastIndex;
      m = re.exec(str);
      if (!m) { if (/^\s*$/.test(str.slice(start))) break; throw new Error('tf(): cannot read "' + str.slice(start, start + 10) + '" in "' + str + '"'); }
      toks.push(m[1] === '**' ? '^' : m[1]);
    }
    let i = 0;
    const peek = () => toks[i], next = () => toks[i++];
    const isConstTF = (t) => t.isConst();
    function expr() {
      let v = term();
      while (peek() === '+' || peek() === '-') { const op = next(); const r = term(); v = op === '+' ? v.add(r) : v.sub(r); }
      return v;
    }
    function term() {
      let v = unary();
      for (;;) {
        const t = peek();
        if (t === '*' || t === '/') { next(); const r = unary(); v = t === '*' ? v.mul(r) : v.div(r); }
        else if (t !== undefined && (t === '(' || /^[\w.]/.test(t))) { v = v.mul(power()); } // implicit multiply: 2s, s(s+1)
        else break;
      }
      return v;
    }
    function unary() { if (peek() === '-') { next(); return unary().neg(); } if (peek() === '+') { next(); return unary(); } return power(); }
    function power() {
      const b = primary();
      if (peek() === '^') {
        next(); const e = unary();
        if (!isConstTF(e)) throw new Error('tf(): exponent must be a constant');
        const n = e.num[0];
        if (b.isConst()) return new TF([Math.pow(b.num[0], n)], [1]);
        if (!Number.isInteger(n)) throw new Error('tf(): power of s must be an integer');
        let r = new TF([1], [1]); const base = n < 0 ? new TF([1], [1]).div(b) : b;
        for (let k = 0; k < Math.abs(n); k++) r = r.mul(base);
        return r;
      }
      return b;
    }
    function primary() {
      const t = next();
      if (t === undefined) throw new Error('tf(): unexpected end of "' + str + '"');
      if (t === '(') { const v = expr(); if (next() !== ')') throw new Error('tf(): missing ")" in "' + str + '"'); return v; }
      if (/^[\d.]/.test(t)) return new TF([parseFloat(t)], [1]);
      if (/^[A-Za-z_]/.test(t)) {
        if (peek() === '(' && FUNCS[t]) {
          next(); const a = expr(); if (next() !== ')') throw new Error('tf(): missing ")" after ' + t);
          if (!a.isConst()) throw new Error('tf(): ' + t + '() needs a constant argument');
          return new TF([FUNCS[t](a.num[0])], [1]);
        }
        if (t === 's') return new TF([1, 0], [1]);
        if (env && t in env) return toTF(env[t]);
        if (t === 'pi') return new TF([Math.PI], [1]);
        throw new Error('tf(): unknown name "' + t + '". Declare it in params() or pass it: tf("...", {' + t + '})');
      }
      throw new Error('tf(): unexpected "' + t + '" in "' + str + '"');
    }
    const v = expr();
    if (i < toks.length) throw new Error('tf(): unexpected "' + toks[i] + '" in "' + str + '"');
    return v;
  }

  let defaultEnv = {};
  function toTF(x, env) {
    if (x instanceof TF) return x;
    if (x instanceof SS) return x.toTF();
    if (typeof x === 'number') { if (!isFinite(x)) throw new Error('Non-finite number used as a system'); return new TF([x], [1]); }
    if (typeof x === 'string') return parseTF(x, Object.assign({}, defaultEnv, env || {}));
    throw new Error('Expected a system (tf, ss, number or "s-expression"), got ' + (x && x.type ? x.type : typeof x));
  }
  function tf(num, den, env) {
    if (typeof num === 'string') return toTF(num, den);
    if (den === undefined) return toTF(num);
    return new TF(num, den);
  }
  const ss = (A, B, C, D) => new SS(A, B, C, D);
  function zpk(z, p, k) { return new TF(pscale(poly(z || []), k), poly(p || [])); }
  function pid(Kp, Ki = 0, Kd = 0, Tf) {
    let c = new TF([Kp], [1]);
    if (Ki) c = c.add(new TF([Ki], [1, 0]));
    if (Kd) { if (Tf === undefined) Tf = 0.01; c = c.add(new TF([Kd, 0], Tf ? [Tf, 1] : [1])); }
    return c;
  }
  function pade(T, n = 3) {
    if (!(T > 0)) return new TF([1], [1]);
    const fact = (k) => { let r = 1; for (let i = 2; i <= k; i++) r *= i; return r; };
    const num = [], den = [];
    for (let k = 0; k <= n; k++) {
      const c = fact(2 * n - k) * fact(n) / (fact(2 * n) * fact(k) * fact(n - k)) * Math.pow(T, k);
      num.push(c * Math.pow(-1, k)); den.push(c);
    }
    return new TF(num.reverse(), den.reverse());
  }
  const series = (...s) => s.map((x) => toTF(x)).reduce((a, b) => a.mul(b));
  const parallel = (...s) => s.map((x) => toTF(x)).reduce((a, b) => a.add(b));
  function feedback(g, h = 1, sign = -1) {
    g = toTF(g); h = toTF(h);
    return new TF(pmul(g.num, h.den), padd(pmul(g.den, h.den), pscale(pmul(g.num, h.num), -sign)));
  }

  // ---------- frequency domain ----------
  function logspace(a, b, n) { const r = []; for (let i = 0; i < n; i++) r.push(Math.pow(10, a + (b - a) * i / (n - 1))); return r; }
  function freqGrid(systems, n = 900) {
    let lo = Infinity, hi = 0;
    for (const s of systems) for (const r of toTF(s).poles().concat(toTF(s).zeros())) { const m = cAbs(r); if (m > 1e-8) { lo = Math.min(lo, m); hi = Math.max(hi, m); } }
    if (!isFinite(lo)) { lo = 1; hi = 1; }
    const a = Math.floor(Math.log10(lo)) - 1.5, b = Math.ceil(Math.log10(hi)) + 1.5;
    return logspace(Math.max(a, b - 9), b, n);
  }
  function phaseAt(sys, w) { // continuous-per-factor phase in degrees (not yet unwrapped)
    const s = cx(0, w); let ph = sys.gain() < 0 ? 180 : 0;
    for (const z of sys.zeros()) ph += cArg(cSub(s, z)) * 180 / Math.PI;
    for (const p of sys.poles()) ph -= cArg(cSub(s, p)) * 180 / Math.PI;
    return ph;
  }
  function freqresp(sysIn, w) {
    const sys = toTF(sysIn);
    const mag = [], db = [], phase = [], re = [], im = [];
    let prev = null;
    for (const wi of w) {
      const v = sys.evalAt(cx(0, wi)); const m = cAbs(v);
      let ph = phaseAt(sys, wi);
      if (prev !== null) { while (ph - prev > 180) ph -= 360; while (ph - prev < -180) ph += 360; }
      prev = ph;
      mag.push(m); db.push(20 * Math.log10(m)); phase.push(ph); re.push(v.re); im.push(v.im);
    }
    return { w, mag, db, phase, re, im };
  }
  function margins(sysIn, w, fr) {
    const L = toTF(sysIn); fr = fr || freqresp(L, w);
    const magAt = (x) => cAbs(L.evalAt(cx(0, x)));
    const phNear = (x, ref) => { let p = phaseAt(L, x); while (p - ref > 180) p -= 360; while (p - ref < -180) p += 360; return p; };
    const gcs = [], pcs = [];
    for (let i = 0; i < w.length - 1; i++) {
      const d1 = fr.db[i], d2 = fr.db[i + 1];
      if (isFinite(d1) && isFinite(d2) && ((d1 >= 0 && d2 < 0) || (d1 < 0 && d2 >= 0))) {
        let a = Math.log10(w[i]), b = Math.log10(w[i + 1]);
        for (let k = 0; k < 60; k++) { const m = (a + b) / 2; if ((20 * Math.log10(magAt(10 ** m)) >= 0) === (d1 >= 0)) a = m; else b = m; }
        const wc = 10 ** ((a + b) / 2), ph = phNear(wc, fr.phase[i]);
        const pm = ((ph + 180) % 360 + 540) % 360 - 180;
        gcs.push({ w: wc, pm, phase: ph });
      }
      const p1 = fr.phase[i], p2 = fr.phase[i + 1];
      const m1 = Math.floor((p1 + 180) / 360), m2 = Math.floor((p2 + 180) / 360);
      if (m1 !== m2) {
        const target = -180 + 360 * Math.max(m1, m2);
        let a = Math.log10(w[i]), b = Math.log10(w[i + 1]);
        const s1 = p1 - target >= 0;
        for (let k = 0; k < 60; k++) { const m = (a + b) / 2; const pm = phNear(10 ** m, p1 + (p2 - p1) * (m - Math.log10(w[i])) / (Math.log10(w[i + 1]) - Math.log10(w[i]))); if ((pm - target >= 0) === s1) a = m; else b = m; }
        const wp = 10 ** ((a + b) / 2), mg = magAt(wp);
        pcs.push({ w: wp, gm: 1 / mg, gmDb: -20 * Math.log10(mg), phase: target });
      }
    }
    // phase crossover exactly at ω = 0 (e.g. unstable open loop: L(0) real and negative)
    const L0 = L.evalAt(cx(0, 0));
    if (isFinite(L0.re) && L0.re < 0 && Math.abs(L0.im) < 1e-12 && Math.abs(fr.phase[0] - (-180 + 360 * Math.round((fr.phase[0] + 180) / 360))) < 5) {
      pcs.push({ w: 0, gm: 1 / Math.abs(L0.re), gmDb: -20 * Math.log10(Math.abs(L0.re)), phase: -180 });
    }
    const worstPM = gcs.length ? gcs.reduce((a, b) => (b.pm < a.pm ? b : a)) : null;
    const worstGM = pcs.length ? pcs.reduce((a, b) => (Math.abs(b.gmDb) < Math.abs(a.gmDb) ? b : a)) : null;
    return {
      pm: worstPM ? worstPM.pm : Infinity, wgc: worstPM ? worstPM.w : NaN, phaseAtGc: worstPM ? worstPM.phase : NaN,
      gm: worstGM ? worstGM.gm : Infinity, gmDb: worstGM ? worstGM.gmDb : Infinity, wpc: worstGM ? worstGM.w : NaN,
      allGc: gcs, allPc: pcs,
    };
  }

  // ---------- time domain (LTI) ----------
  function tf2ss(sysIn) { // controllable canonical form
    const sys = toTF(sysIn);
    if (!sys.isProper()) throw new Error('System is improper (more zeros than poles) — cannot simulate. Add a filter, e.g. pid(Kp,Ki,Kd,Tf).');
    const n = sys.order, den = sys.den;
    const num = new Array(n + 1 - sys.num.length).fill(0).concat(sys.num);
    const D = num[0];
    const A = zeros(n, n), B = zeros(n, 1), C = zeros(1, n);
    for (let j = 0; j < n; j++) { A[0][j] = -den[j + 1]; C[0][j] = num[j + 1] - den[j + 1] * D; }
    for (let i = 1; i < n; i++) A[i][i - 1] = 1;
    if (n) B[0][0] = 1;
    return { A, B, C, D, n };
  }
  function autoTEnd(polesArr) {
    let slow = Infinity, unst = 0, osc = 0;
    for (const p of polesArr) {
      if (p.re < -1e-9) slow = Math.min(slow, -p.re);
      else if (p.re > 1e-9) unst = Math.max(unst, p.re);
      else if (Math.abs(p.im) > 1e-9) osc = Math.max(osc, 2 * Math.PI / Math.abs(p.im));
    }
    let T = isFinite(slow) ? 6 / slow : 20;
    if (unst) T = Math.min(T, 8 / unst);
    if (osc) T = Math.max(T, 5 * osc);
    return Math.min(Math.max(T, 1e-3), 1e4);
  }
  function stepResponse(sysIn, tEnd, npts = 1500, amp = 1) {
    const sys = toTF(sysIn);
    const { A, B, C, D, n } = tf2ss(sys);
    tEnd = tEnd || autoTEnd(sys.poles());
    const dt = tEnd / npts, t = [], y = [];
    if (n === 0) { for (let k = 0; k <= npts; k++) { t.push(k * dt); y.push(D * amp); } return { t, y }; }
    const M = zeros(n + 1, n + 1);
    for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) M[i][j] = A[i][j] * dt; M[i][n] = B[i][0] * dt; }
    const E = expm(M);
    let x = new Array(n).fill(0), blown = false;
    for (let k = 0; k <= npts; k++) {
      t.push(k * dt);
      if (blown) { y.push(NaN); continue; }
      let yk = D * amp; for (let j = 0; j < n; j++) yk += C[0][j] * x[j];
      if (!isFinite(yk) || Math.abs(yk) > 1e8) { blown = true; y.push(NaN); continue; }
      y.push(yk);
      const xn = new Array(n).fill(0);
      for (let i = 0; i < n; i++) { let s = E[i][n] * amp; for (let j = 0; j < n; j++) s += E[i][j] * x[j]; xn[i] = s; }
      x = xn;
    }
    return { t, y };
  }
  function stepInfo(t, y, yf) {
    const info = { final: yf, overshoot: NaN, rise: NaN, settling: NaN, peak: NaN, tPeak: NaN };
    if (!isFinite(yf) || Math.abs(yf) < 1e-12) return info;
    let pk = -Infinity, ipk = 0;
    for (let i = 0; i < y.length; i++) { const v = y[i] / yf; if (v > pk) { pk = v; ipk = i; } }
    info.peak = pk * yf; info.tPeak = t[ipk]; info.overshoot = Math.max(0, (pk - 1) * 100);
    let mn = 0; for (const v of y) mn = Math.min(mn, v / yf); info.undershoot = -mn * 100;
    let t10 = NaN, t90 = NaN;
    for (let i = 0; i < y.length; i++) { const v = y[i] / yf; if (isNaN(t10) && v >= 0.1) t10 = t[i]; if (isNaN(t90) && v >= 0.9) { t90 = t[i]; break; } }
    info.rise = t90 - t10;
    let last = -1;
    for (let i = 0; i < y.length; i++) if (Math.abs(y[i] - yf) > 0.02 * Math.abs(yf)) last = i;
    info.settling = last < y.length - 1 ? t[Math.min(last + 1, y.length - 1)] : NaN;
    return info;
  }
  function rootLocus(Lin, kLo = 1e-3, kHi = 1e3, n = 260) {
    const L = toTF(Lin);
    if (!L.isProper()) return null;
    const N = new Array(L.den.length - L.num.length).fill(0).concat(L.num);
    const ks = [0].concat(logspace(Math.log10(kLo), Math.log10(kHi), n));
    let prev = null; const branches = [];
    for (const k of ks) {
      const r = roots(padd(L.den, pscale(N, k)));
      if (!prev) { r.forEach((z) => branches.push([{ re: z.re, im: z.im, k }])); prev = r; continue; }
      const used = new Array(r.length).fill(false), cur = [];
      for (let b = 0; b < prev.length; b++) {
        let best = -1, bd = Infinity;
        for (let j = 0; j < r.length; j++) if (!used[j]) { const d = cAbs(cSub(r[j], prev[b])); if (d < bd) { bd = d; best = j; } }
        if (best < 0) { cur.push(prev[b]); continue; }
        used[best] = true; cur.push(r[best]);
        if (branches[b]) branches[b].push({ re: r[best].re, im: r[best].im, k });
      }
      prev = cur;
    }
    return branches;
  }

  function matinv(M) {
    const n = M.length, A = M.map((r, i) => r.concat(eye(n)[i]));
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      if (Math.abs(A[p][c]) < 1e-12) throw new Error('Matrix is singular');
      [A[c], A[p]] = [A[p], A[c]];
      const d = A[c][c]; for (let j = 0; j < 2 * n; j++) A[c][j] /= d;
      for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c]; if (f) for (let j = 0; j < 2 * n; j++) A[r][j] -= f * A[c][j]; }
    }
    return A.map((r) => r.slice(n));
  }
  // Pole placement (Ackermann), single input: returns row K so that eig(A − B·K) = poles
  function place(A, B, polesArr) {
    A = asMatrix(A, 'A'); B = asMatrix(B, 'B');
    const n = A.length;
    if (polesArr.length !== n) throw new Error('place(): need ' + n + ' poles, got ' + polesArr.length);
    const cols = []; let v = B;
    for (let i = 0; i < n; i++) { cols.push(v.map((r) => r[0])); v = matmul(A, v); }
    const Wc = Array.from({ length: n }, (_, i) => cols.map((c) => c[i]));
    let Wi; try { Wi = matinv(Wc); } catch (e) { throw new Error('place(): system is not controllable from this input'); }
    const a = poly(polesArr); // [1, a1, ..., an]
    let phi = zeros(n, n), Ak = eye(n);
    for (let k = n; k >= 0; k--) { phi = matadd(phi, matscale(Ak, a[k])); Ak = matmul(Ak, A); }
    const K = matmul([Wi[n - 1]], phi)[0];
    return K.map((x) => (Math.abs(x) < 1e-12 ? 0 : x));
  }

  // ---------- nonlinear ODE ----------
  function stepAt(t0, before, after) { return (t) => (t >= t0 ? after : before); }
  function ode(def) {
    if (!def || typeof def.states !== 'object' || typeof def.f !== 'function') throw new Error('ode({ states: {x: x0, ...}, f: (t, x, u) => ({x: dx, ...}) }) needs states and f');
    return { type: 'ode', states: def.states, inputs: def.inputs || {}, f: def.f, outputs: def.outputs || null, names: Object.keys(def.states) };
  }
  function evalInputs(sys, t) { const u = {}; for (const k in sys.inputs) { const v = sys.inputs[k]; u[k] = typeof v === 'function' ? v(t) : v; } return u; }
  function derivVec(sys, t, xv, u) {
    const x = {}; sys.names.forEach((nm, i) => (x[nm] = xv[i]));
    const d = sys.f(t, x, u || evalInputs(sys, t));
    if (!d || typeof d !== 'object') throw new Error('ode f(t,x,u) must return an object like { ' + sys.names.join(': ..., ') + ': ... }');
    return sys.names.map((nm) => { const v = d[nm]; if (typeof v !== 'number') throw new Error('ode f() did not return a derivative for state "' + nm + '"'); return v; });
  }
  function integrate(sys, opts = {}) {
    if (!sys || sys.type !== 'ode') throw new Error('simulate() needs an ode({...}) system');
    const T = opts.T || 10, dt = opts.dt || T / 5000, nSteps = Math.ceil(T / dt);
    const stride = Math.max(1, Math.floor(nSteps / 3000));
    let x = sys.names.map((nm) => sys.states[nm]);
    const out = { t: [] }; let t = 0;
    Object.defineProperty(out, 'states', { value: {}, enumerable: false });
    const record = () => {
      const xo = {}; sys.names.forEach((nm, i) => { xo[nm] = x[i]; (out.states[nm] || (out.states[nm] = [])).push(x[i]); });
      const o = sys.outputs ? sys.outputs(t, xo, evalInputs(sys, t)) : xo;
      out.t.push(t);
      for (const k in o) (out[k] || (out[k] = [])).push(o[k]);
    };
    record();
    for (let s = 1; s <= nSteps; s++) {
      const k1 = derivVec(sys, t, x);
      const k2 = derivVec(sys, t + dt / 2, x.map((v, i) => v + dt / 2 * k1[i]));
      const k3 = derivVec(sys, t + dt / 2, x.map((v, i) => v + dt / 2 * k2[i]));
      const k4 = derivVec(sys, t + dt, x.map((v, i) => v + dt * k3[i]));
      x = x.map((v, i) => v + dt / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
      t = s * dt;
      if (!x.every(isFinite)) { out.blewUp = t; break; }
      if (s % stride === 0 || s === nSteps) record();
    }
    return out;
  }
  function linearize(sys, opts = {}) {
    if (!sys || sys.type !== 'ode') throw new Error('linearize() needs an ode({...}) system');
    const names = sys.names;
    const x0 = names.map((nm) => (opts.x0 && nm in opts.x0 ? opts.x0[nm] : sys.states[nm]));
    const u0 = Object.assign(evalInputs(sys, 0), opts.u0 || {});
    const inName = opts.input || Object.keys(sys.inputs)[0];
    if (!(inName in u0)) throw new Error('linearize(): input "' + inName + '" not found in inputs');
    let yfn = opts.output || names[0];
    if (typeof yfn === 'string') { const nm = yfn; yfn = (x) => x[nm]; }
    const toObj = (xv) => { const o = {}; names.forEach((nm, i) => (o[nm] = xv[i])); return o; };
    const n = names.length, A = zeros(n, n), B = zeros(n, 1), C = zeros(1, n);
    const f = (xv, u) => derivVec(sys, 0, xv, u);
    for (let j = 0; j < n; j++) {
      const h = 1e-6 * (1 + Math.abs(x0[j]));
      const xp = x0.slice(), xm = x0.slice(); xp[j] += h; xm[j] -= h;
      const fp = f(xp, u0), fm = f(xm, u0);
      for (let i = 0; i < n; i++) A[i][j] = (fp[i] - fm[i]) / (2 * h);
      C[0][j] = (yfn(toObj(xp), u0) - yfn(toObj(xm), u0)) / (2 * h);
    }
    const hu = 1e-6 * (1 + Math.abs(u0[inName]));
    const up = Object.assign({}, u0, { [inName]: u0[inName] + hu }), um = Object.assign({}, u0, { [inName]: u0[inName] - hu });
    const fp = f(x0, up), fm = f(x0, um);
    for (let i = 0; i < n; i++) B[i][0] = (fp[i] - fm[i]) / (2 * hu);
    const D = (yfn(toObj(x0), up) - yfn(toObj(x0), um)) / (2 * hu);
    const clean = (M) => M.map((r) => r.map((v) => (Math.abs(v) < 1e-9 ? 0 : v)));
    const res = new SS(clean(A), clean(B), clean(C), Math.abs(D) < 1e-9 ? 0 : D);
    const resid = f(x0, u0);
    res.equilibriumError = Math.max(...resid.map(Math.abs));
    return res;
  }

  const Ctl = {
    cx, cAbs, cArg, fmt, fmtC, ptrim, padd, pmul, pscale, poly, polyval, polyvalC, polyStr, roots, charpoly, expm, matmul,
    TF, SS, tf, ss, place, matinv, zpk, pid, pade, series, parallel, feedback, minreal, toTF, setEnv: (e) => (defaultEnv = e || {}),
    logspace, freqGrid, freqresp, margins, phaseAt, tf2ss, autoTEnd, stepResponse, stepInfo, rootLocus,
    ode, stepAt, integrate, linearize,
  };
  G.Ctl = Ctl;
  if (typeof module !== 'undefined') module.exports = Ctl;
})(typeof window !== 'undefined' ? window : globalThis);
