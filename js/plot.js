/* Minimal canvas plotter: linear/log axes, equal aspect, hover readout, wheel zoom, drag pan. */
(function (G) {
  'use strict';
  const DPR = () => window.devicePixelRatio || 1;
  const L10 = Math.log10;

  function niceStep(span, n) {
    const raw = span / n, p = Math.pow(10, Math.floor(L10(raw))), f = raw / p;
    return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p;
  }
  function linTicks(a, b, n) {
    if (!(b > a)) return [a];
    const st = niceStep(b - a, n), out = [];
    for (let v = Math.ceil(a / st) * st; v <= b + st * 1e-9; v += st) out.push(Math.abs(v) < st * 1e-9 ? 0 : v);
    return out;
  }
  function tickLabel(v, log) {
    if (log) { const e = Math.round(L10(v)); if (Math.abs(L10(v) - e) < 1e-9) return e >= -2 && e <= 3 ? String(Math.pow(10, e)) : '1e' + e; }
    const a = Math.abs(v);
    if (a !== 0 && (a >= 1e5 || a < 1e-3)) return v.toExponential(1);
    return String(parseFloat(v.toPrecision(4)));
  }

  class Plot {
    constructor(el, opts = {}) {
      this.el = el; this.o = opts;
      this.c = document.createElement('canvas'); el.appendChild(this.c);
      this.tip = document.createElement('div'); this.tip.className = 'plot-tip'; el.appendChild(this.tip);
      this.ctx = this.c.getContext('2d');
      this.data = { series: [] }; this.userView = null; this.mouse = null;
      new ResizeObserver(() => this.draw()).observe(el);
      this.c.addEventListener('mousemove', (e) => this.onMove(e));
      this.c.addEventListener('mouseleave', () => { this.mouse = null; this.tip.style.display = 'none'; this.draw(); });
      if (opts.zoom) {
        this.c.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
        this.c.addEventListener('dblclick', () => { this.userView = null; this.draw(); });
        this.c.addEventListener('mousedown', (e) => this.onDown(e));
        const bar = document.createElement('div'); bar.className = 'zbar';
        bar.innerHTML = '<button data-z="in" title="Zoom in (or scroll)">+</button><button data-z="out" title="Zoom out">−</button><button data-z="reset" title="Reset view (or double-click)">⟲</button>';
        bar.addEventListener('click', (e) => {
          const z = e.target.dataset && e.target.dataset.z; if (!z) return;
          if (z === 'reset') { this.userView = null; this.draw(); } else this.zoomAt(z === 'in' ? 1 / 1.3 : 1.3, null, null, true);
        });
        el.appendChild(bar);
      }
    }
    set(data) { this.data = data || { series: [] }; this.draw(); }
    // --- transforms ---
    X(v) { return this.o.xlog ? L10(v) : v; }
    Y(v) { return this.o.ylog ? L10(v) : v; }
    autoView() {
      const d = this.data;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const s of d.series) {
        if (s.noAuto) continue;
        for (let i = 0; i < s.x.length; i++) {
          const x = this.X(s.x[i]), y = this.Y(s.y[i]);
          if (!isFinite(x) || !isFinite(y)) continue;
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
      }
      for (const p of d.include || []) { const x = this.X(p[0]), y = this.Y(p[1]); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      if (!isFinite(x0)) { x0 = 0; x1 = 1; y0 = -1; y1 = 1; }
      if (d.xRange) { x0 = this.X(d.xRange[0]); x1 = this.X(d.xRange[1]); }
      if (d.yRange) { y0 = d.yRange[0]; y1 = d.yRange[1]; }
      if (x1 - x0 < 1e-12) { x0 -= 1; x1 += 1; }
      if (y1 - y0 < 1e-12) { const m = Math.abs(y0) * 0.1 || 1; y0 -= m; y1 += m; }
      const px = this.o.xlog ? 0 : (this.o.padX ?? 0.04), py = this.o.padY ?? 0.08;
      if (!d.xRange) { const dx = (x1 - x0) * px; x0 -= dx; x1 += dx; }
      if (!d.yRange) { const dy = (y1 - y0) * py; y0 -= dy; y1 += dy; }
      return { x0, x1, y0, y1 };
    }
    geom() {
      const w = this.el.clientWidth, h = this.el.clientHeight;
      const nLeg = this.data.series.filter((s) => s.label && !s.noLegend).length;
      const showLeg = nLeg > 1 || (nLeg === 1 && this.o.legend);
      const pad = { l: 52, r: 10, t: showLeg ? 20 : 8, b: this.o.xlabel ? 34 : 22 };
      let v = Object.assign({}, this.userView || this.autoView());
      const pw = w - pad.l - pad.r, ph = h - pad.t - pad.b;
      if (this.o.equal && pw > 0 && ph > 0) {
        const sx = (v.x1 - v.x0) / pw, sy = (v.y1 - v.y0) / ph, s = Math.max(sx, sy);
        const cx = (v.x0 + v.x1) / 2, cy = (v.y0 + v.y1) / 2;
        v = { x0: cx - s * pw / 2, x1: cx + s * pw / 2, y0: cy - s * ph / 2, y1: cy + s * ph / 2 };
      }
      return { w, h, pad, pw, ph, v, showLeg };
    }
    px(g, x) { return g.pad.l + (this.X(x) - g.v.x0) / (g.v.x1 - g.v.x0) * g.pw; }
    py(g, y) { return g.pad.t + (g.v.y1 - this.Y(y)) / (g.v.y1 - g.v.y0) * g.ph; }
    inv(g, mx, my) {
      const X = g.v.x0 + (mx - g.pad.l) / g.pw * (g.v.x1 - g.v.x0);
      const Y = g.v.y1 - (my - g.pad.t) / g.ph * (g.v.y1 - g.v.y0);
      return { x: this.o.xlog ? Math.pow(10, X) : X, y: this.o.ylog ? Math.pow(10, Y) : Y };
    }
    // --- drawing ---
    draw() {
      const g = this.geom(); if (g.w < 20 || g.h < 20) return;
      const dpr = DPR(), c = this.c, ctx = this.ctx;
      c.width = g.w * dpr; c.height = g.h * dpr; c.style.width = g.w + 'px'; c.style.height = g.h + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, g.w, g.h);
      this.g = g;
      const css = getComputedStyle(document.documentElement);
      const cGrid = css.getPropertyValue('--grid').trim() || '#e5e7eb', cAxis = css.getPropertyValue('--muted').trim() || '#6b7280';
      ctx.font = '11px system-ui, sans-serif';
      // regions
      ctx.save(); ctx.beginPath(); ctx.rect(g.pad.l, g.pad.t, g.pw, g.ph); ctx.clip();
      for (const r of this.data.regions || []) {
        const x0 = r.x0 === -Infinity ? g.pad.l : this.px(g, r.x0), x1 = r.x1 === Infinity ? g.pad.l + g.pw : this.px(g, r.x1);
        const y0 = r.y1 === Infinity ? g.pad.t : this.py(g, r.y1), y1 = r.y0 === -Infinity ? g.pad.t + g.ph : this.py(g, r.y0);
        ctx.fillStyle = r.fill; ctx.fillRect(Math.max(g.pad.l, Math.min(x0, x1)), y0, Math.abs(x1 - x0), y1 - y0);
      }
      ctx.restore();
      // grid + ticks
      ctx.strokeStyle = cGrid; ctx.fillStyle = cAxis; ctx.lineWidth = 1;
      const xt = this.o.xlog ? this.logTicks(g.v.x0, g.v.x1) : linTicks(g.v.x0, g.v.x1, Math.max(2, g.pw / 80));
      const yt = this.o.ylog ? this.logTicks(g.v.y0, g.v.y1) : linTicks(g.v.y0, g.v.y1, Math.max(2, g.ph / 40));
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      for (const t of xt) {
        const X = this.o.xlog ? t.v : t, x = g.pad.l + (X - g.v.x0) / (g.v.x1 - g.v.x0) * g.pw;
        ctx.globalAlpha = (t.minor ? 0.45 : 1); ctx.beginPath(); ctx.moveTo(x, g.pad.t); ctx.lineTo(x, g.pad.t + g.ph); ctx.stroke(); ctx.globalAlpha = 1;
        if (!t.minor) ctx.fillText(tickLabel(this.o.xlog ? Math.pow(10, X) : X, this.o.xlog), x, g.pad.t + g.ph + 4);
      }
      ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      for (const t of yt) {
        const Y = this.o.ylog ? t.v : t, y = g.pad.t + (g.v.y1 - Y) / (g.v.y1 - g.v.y0) * g.ph;
        ctx.globalAlpha = (t.minor ? 0.45 : 1); ctx.beginPath(); ctx.moveTo(g.pad.l, y); ctx.lineTo(g.pad.l + g.pw, y); ctx.stroke(); ctx.globalAlpha = 1;
        if (!t.minor) ctx.fillText(tickLabel(this.o.ylog ? Math.pow(10, Y) : Y, this.o.ylog), g.pad.l - 5, y);
      }
      ctx.strokeStyle = cAxis; ctx.strokeRect(g.pad.l + 0.5, g.pad.t + 0.5, g.pw, g.ph);
      if (this.o.xlabel) { ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillText(this.o.xlabel, g.pad.l + g.pw / 2, g.h - 2); }
      if (this.o.ylabel) { ctx.save(); ctx.translate(11, g.pad.t + g.ph / 2); ctx.rotate(-Math.PI / 2); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(this.o.ylabel, 0, 0); ctx.restore(); }
      // content
      ctx.save(); ctx.beginPath(); ctx.rect(g.pad.l, g.pad.t, g.pw, g.ph); ctx.clip();
      for (const h of this.data.hlines || []) this.line(ctx, g, [[g.v.x0, h.y], [g.v.x1, h.y]], h, true);
      for (const vl of this.data.vlines || []) this.line(ctx, g, [[vl.x, g.v.y0], [vl.x, g.v.y1]], vl, false, true);
      for (const s of this.data.series) this.drawSeries(ctx, g, s);
      for (const a of this.data.notes || []) {
        ctx.fillStyle = a.color || cAxis; ctx.font = (a.bold ? '600 ' : '') + '11px system-ui, sans-serif';
        ctx.textAlign = a.align || 'left'; ctx.textBaseline = 'bottom';
        ctx.fillText(a.text, this.px(g, a.x) + (a.dx || 0), this.py(g, a.y) + (a.dy || 0));
      }
      if (this.mouse && this.o.crosshair !== false && !this.o.equal) {
        ctx.strokeStyle = cAxis; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(this.mouse.x, g.pad.t); ctx.lineTo(this.mouse.x, g.pad.t + g.ph); ctx.stroke(); ctx.setLineDash([]);
      }
      ctx.restore();
      // legend: one row above the plot area, right-aligned
      if (g.showLeg) {
        const leg = this.data.series.filter((s) => s.label && !s.noLegend);
        ctx.font = '11px system-ui, sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
        let x = g.pad.l + g.pw; const y = 9;
        for (let i = leg.length - 1; i >= 0; i--) {
          const s = leg[i], tw = ctx.measureText(s.label).width; x -= tw + 30;
          const col = s.color || '#2563eb';
          ctx.strokeStyle = col; ctx.fillStyle = s.fill || col; ctx.lineWidth = 2;
          if (s.marker) {
            const X = x + 9, r = 4; ctx.beginPath();
            if (s.marker === 'x') { ctx.moveTo(X - r, y - r); ctx.lineTo(X + r, y + r); ctx.moveTo(X + r, y - r); ctx.lineTo(X - r, y + r); ctx.stroke(); }
            else if (s.marker === 'o') { ctx.arc(X, y, r, 0, 2 * Math.PI); ctx.stroke(); }
            else if (s.marker === 'sq') ctx.fillRect(X - r, y - r, 2 * r, 2 * r);
            else { ctx.arc(X, y, r, 0, 2 * Math.PI); ctx.fill(); }
          } else { ctx.setLineDash(s.dash || []); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 18, y); ctx.stroke(); ctx.setLineDash([]); }
          ctx.fillStyle = '#374151'; ctx.fillText(s.label, x + 22, y);
        }
      }
    }
    logTicks(a, b) {
      const out = [];
      for (let e = Math.floor(a); e <= Math.ceil(b); e++) {
        if (e >= a - 1e-9 && e <= b + 1e-9) out.push({ v: e });
        if (b - a < 6) for (let k = 2; k <= 9; k++) { const v = e + L10(k); if (v > a && v < b) out.push({ v, minor: true }); }
      }
      return out;
    }
    line(ctx, g, pts, st) {
      ctx.strokeStyle = st.color || '#9ca3af'; ctx.lineWidth = st.width || 1; ctx.setLineDash(st.dash || [4, 4]);
      ctx.beginPath(); ctx.moveTo(this.px(g, pts[0][0]), this.py(g, pts[0][1])); ctx.lineTo(this.px(g, pts[1][0]), this.py(g, pts[1][1])); ctx.stroke(); ctx.setLineDash([]);
      if (st.label) { ctx.fillStyle = st.color || '#6b7280'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom'; ctx.fillText(st.label, this.px(g, pts[0][0]) + 4, this.py(g, pts[0][1]) - 2); }
    }
    drawSeries(ctx, g, s) {
      const col = s.color || '#2563eb';
      const clampP = (v) => Math.max(-1e5, Math.min(1e5, v));
      if (!s.marker || s.line) {
        ctx.strokeStyle = col; ctx.lineWidth = s.width || 1.8; ctx.setLineDash(s.dash || []); ctx.globalAlpha = s.alpha ?? 1;
        ctx.beginPath(); let pen = false;
        for (let i = 0; i < s.x.length; i++) {
          const X = this.px(g, s.x[i]), Y = this.py(g, s.y[i]);
          if (!isFinite(X) || !isFinite(Y)) { pen = false; continue; }
          if (pen) ctx.lineTo(clampP(X), clampP(Y)); else { ctx.moveTo(clampP(X), clampP(Y)); pen = true; }
        }
        ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
      }
      if (s.marker) {
        const r = s.size || 5; ctx.lineWidth = 2; ctx.strokeStyle = col; ctx.fillStyle = s.fill || col; ctx.globalAlpha = s.alpha ?? 1;
        for (let i = 0; i < s.x.length; i++) {
          const X = this.px(g, s.x[i]), Y = this.py(g, s.y[i]); if (!isFinite(X) || !isFinite(Y)) continue;
          ctx.beginPath();
          if (s.marker === 'x') { ctx.moveTo(X - r, Y - r); ctx.lineTo(X + r, Y + r); ctx.moveTo(X + r, Y - r); ctx.lineTo(X - r, Y + r); ctx.stroke(); }
          else if (s.marker === 'o') { ctx.arc(X, Y, r, 0, 2 * Math.PI); ctx.fillStyle = '#fff'; ctx.fill(); ctx.stroke(); }
          else if (s.marker === 'sq') { ctx.rect(X - r, Y - r, 2 * r, 2 * r); ctx.fill(); }
          else { ctx.arc(X, Y, r, 0, 2 * Math.PI); ctx.fill(); }
        }
        ctx.globalAlpha = 1;
      }
    }
    // --- interaction ---
    onMove(e) {
      const rect = this.c.getBoundingClientRect(); const mx = e.clientX - rect.left, my = e.clientY - rect.top;
      if (this.drag) {
        const g = this.g, dx = (mx - this.drag.mx) / g.pw * (this.drag.v.x1 - this.drag.v.x0), dy = (my - this.drag.my) / g.ph * (this.drag.v.y1 - this.drag.v.y0);
        this.userView = { x0: this.drag.v.x0 - dx, x1: this.drag.v.x1 - dx, y0: this.drag.v.y0 + dy, y1: this.drag.v.y1 + dy };
        this.draw(); return;
      }
      const g = this.g; if (!g) return;
      if (mx < g.pad.l || mx > g.pad.l + g.pw || my < g.pad.t || my > g.pad.t + g.ph) { this.mouse = null; this.tip.style.display = 'none'; this.draw(); return; }
      this.mouse = { x: mx, y: my };
      const d = this.inv(g, mx, my);
      let html = this.o.hover ? this.o.hover(d, this, g, mx, my) : this.defaultHover(d);
      this.draw();
      if (html) {
        this.tip.innerHTML = html; this.tip.style.display = 'block';
        const tw = this.tip.offsetWidth; this.tip.style.left = (mx + 14 + tw > g.w ? mx - tw - 10 : mx + 14) + 'px'; this.tip.style.top = Math.max(0, my - 10) + 'px';
      } else this.tip.style.display = 'none';
    }
    defaultHover(d) {
      const f = (v) => tickLabel(v, false);
      const rows = [`<b>${this.o.xname || 'x'}</b> ${f(d.x)}`];
      for (const s of this.data.series) {
        if (s.marker || !s.label || s.noHover || !s.x.length) continue;
        let lo = 0, hi = s.x.length - 1;
        while (hi - lo > 1) { const m = (lo + hi) >> 1; if (s.x[m] < d.x) lo = m; else hi = m; }
        const i = Math.abs(s.x[lo] - d.x) < Math.abs(s.x[hi] - d.x) ? lo : hi;
        if (isFinite(s.y[i])) rows.push(`<span style="color:${s.color}">■</span> ${s.label}: ${f(s.y[i])}${this.o.yunit || ''}`);
      }
      return rows.join('<br>');
    }
    onWheel(e) {
      e.preventDefault();
      const rect = this.c.getBoundingClientRect();
      this.zoomAt(e.deltaY > 0 ? 1.2 : 1 / 1.2, e.clientX - rect.left, e.clientY - rect.top, e.shiftKey);
    }
    // k < 1 zooms in. (mx, my) in canvas pixels, null = centre. bothAxes also zooms y on x-only plots.
    zoomAt(k, mx, my, bothAxes) {
      const g = this.g; if (!g) return;
      const v = g.v;
      if (mx == null) { mx = g.pad.l + g.pw / 2; my = g.pad.t + g.ph / 2; }
      const X = v.x0 + (mx - g.pad.l) / g.pw * (v.x1 - v.x0), Y = v.y1 - (my - g.pad.t) / g.ph * (v.y1 - v.y0);
      const zy = this.o.zoom === 'xy' || bothAxes;
      this.userView = { x0: X - (X - v.x0) * k, x1: X + (v.x1 - X) * k, y0: zy ? Y - (Y - v.y0) * k : v.y0, y1: zy ? Y + (v.y1 - Y) * k : v.y1 };
      this.draw();
    }
    onDown(e) {
      const rect = this.c.getBoundingClientRect();
      this.drag = { mx: e.clientX - rect.left, my: e.clientY - rect.top, v: Object.assign({}, this.g.v) };
      const up = () => { this.drag = null; window.removeEventListener('mouseup', up); };
      window.addEventListener('mouseup', up);
    }
  }
  G.Plot = Plot;
})(window);
